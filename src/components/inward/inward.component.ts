import { ChangeDetectionStrategy, Component, inject, signal, computed, OnDestroy, effect, WritableSignal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, FormArray, FormGroup } from '@angular/forms';
import { InwardService } from '../../services/inward.service';
import { AuthService } from '../../services/auth.service';
import { ExportService } from '../../services/export.service';
import { Category, StockItem } from '../../models/inward.model';
import { Supplier } from '../../models/supplier.model';
import { InwardSubmenu } from '../../models/role.model';
import { NotificationService } from '../../services/notification.service';
import { UiService } from '../../services/ui.service';
import { BackHandlerService, BackHandler } from '../../services/back-handler.service';

declare var XLSX: any;

@Component({
  selector: 'app-inward',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './inward.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InwardComponent implements OnDestroy {
  inwardService = inject(InwardService);
  authService = inject(AuthService);
  private exportService = inject(ExportService);
  private notificationService = inject(NotificationService);
  private uiService = inject(UiService);
  private backHandlerService = inject(BackHandlerService);
  private fb: FormBuilder = inject(FormBuilder);

  activeTab = signal<InwardSubmenu>('stock');

  // Modal states
  showCategoryModal = signal(false);
  showStockInvoiceModal = signal(false);
  showEditStockModal = signal(false);
  showStickerModal = signal(false);
  showSupplierModal = signal(false);
  showAddExistingStockModal = signal(false);
  showReverseStockByInvoiceModal = signal(false);
  showBulkUploadModal = signal(false);

  // Fix: Use WritableSignal<boolean> as the type for the map key instead of `signal<boolean>`.
  private modalHandlers = new Map<WritableSignal<boolean>, BackHandler>();

  // Editing states
  isEditingCategory = signal(false);
  isEditingSupplier = signal(false);

  // Selected items for editing and other actions
  selectedCategory = signal<Category | null>(null);
  selectedStockItem = signal<StockItem | null>(null);
  selectedSupplier = signal<Supplier | null>(null);
  reversalReason = signal('');
  currentDate = new Date();
  
  // Reversal Signals
  reverseInvoiceNo = signal('');
  itemsForReversal = computed(() => {
    const invoiceNo = this.reverseInvoiceNo().trim();
    if (!invoiceNo) return [];
    return this.inwardService.stockItems().filter(item => item.invoiceNo.toLowerCase() === invoiceNo.toLowerCase());
  });
  selectedItemsForReversal = signal<Set<number>>(new Set());

  // Sticker generation
  stickerStockFilter = signal('');
  stickerType = signal<'barcode' | 'qrcode'>('qrcode');
  selectedStickers = signal<Set<string>>(new Set());
  areAllStickersSelected = computed(() => {
    const data = this.stickerData();
    const selected = this.selectedStickers();
    return data.length > 0 && data.every(s => selected.has(s.uniqueId));
  });

  filteredStickerStockItems = computed(() => {
    const filter = this.stickerStockFilter().toLowerCase();
    if (!filter) {
        return this.inwardService.stockItems();
    }
    return this.inwardService.stockItems().filter(item => 
        item.materialNo.toLowerCase().includes(filter) ||
        item.productName.toLowerCase().includes(filter) ||
        item.productCategory.toLowerCase().includes(filter) ||
        item.supplierName.toLowerCase().includes(filter)
    );
  });

  stickerData = computed(() => {
    const item = this.selectedStockItem();
    if (!item || item.quantity < 1) return [];
    return Array.from({ length: item.quantity }, (_, i) => ({
      productName: item.productName, productModel: item.productModel, productCategory: item.productCategory,
      size: item.size, seater: item.seater, quantity: item.quantity, price: item.price,
      supplier: item.supplierName, uniqueId: `${item.materialNo}-${i + 1}`,
    }));
  });

  // --- FORMS ---
  categoryForm = this.fb.group({
    productCategory: [''], productName: [''], productModel: [''], size: [''],
    seater: [''], description: [''], otherDetails: [''],
  });

  supplierForm = this.fb.group({
    supplierName: [''], supplierAddress: [''], contactNo: [''],
    mailId: ['', [Validators.email]], agentNo: [''], gstNo: [''],
  });
  
  // Form for adding a new invoice with multiple new stock items
  stockInvoiceForm = this.fb.group({
    invoiceNo: ['', Validators.required],
    receivedDate: ['', Validators.required],
    supplierName: ['', Validators.required],
    items: this.fb.array([])
  });

  // Form for editing a single, existing stock item
  editStockForm = this.fb.group({
    invoiceNo: [{ value: '', disabled: true }, Validators.required],
    receivedDate: ['', Validators.required],
    supplierName: ['', Validators.required],
    price: [0, [Validators.required, Validators.min(0)]],
    quantity: [1, [Validators.required, Validators.min(1)]],
    minStockThreshold: [0, [Validators.min(0)]],
    materialNo: [{ value: '', disabled: true }],
    productName: [{ value: '', disabled: true }],
  });

  // Form for adding a new invoice with multiple existing stock items (new batches)
  addExistingStockInvoiceForm = this.fb.group({
    invoiceNo: ['', Validators.required],
    receivedDate: ['', Validators.required],
    supplierName: ['', Validators.required],
    items: this.fb.array([])
  });

  // --- Bulk Upload Signals ---
  bulkUploadPreview = signal<{data: any, status: 'valid' | 'invalid', error?: string}[]>([]);

  validPreviewItemsCount = computed(() => this.bulkUploadPreview().filter(p => p.status === 'valid').length);
  invalidPreviewItemsCount = computed(() => this.bulkUploadPreview().filter(p => p.status === 'invalid').length);
  hasNoValidItemsToImport = computed(() => this.validPreviewItemsCount() === 0);

  constructor() {
    this.initializeActiveTab();
    this.setupModalBackHandlers();
  }

  ngOnDestroy(): void {
    this.modalHandlers.forEach(handler => this.backHandlerService.remove(handler));
  }

  private setupModalBackHandlers() {
    // Fix: Use WritableSignal<boolean> as the type for the tuple array.
    const modals: [WritableSignal<boolean>, () => void][] = [
      [this.showCategoryModal, () => this.showCategoryModal.set(false)],
      [this.showStockInvoiceModal, () => this.closeModals()],
      [this.showEditStockModal, () => this.closeModals()],
      [this.showStickerModal, () => this.closeModals()],
      [this.showSupplierModal, () => this.closeModals()],
      [this.showAddExistingStockModal, () => this.closeModals()],
      [this.showReverseStockByInvoiceModal, () => this.closeReverseStockByInvoiceModal()],
      [this.showBulkUploadModal, () => this.closeBulkUploadModal()],
    ];

    modals.forEach(([modalSignal, closeFn]) => {
      this.createModalHandler(modalSignal, closeFn);
    });
  }

  // Fix: Use WritableSignal<boolean> as the type for the modalSignal parameter.
  private createModalHandler(modalSignal: WritableSignal<boolean>, closeFn: () => void) {
    const handler: BackHandler = () => {
      if (modalSignal()) {
        closeFn();
        return true;
      }
      return false;
    };
    this.modalHandlers.set(modalSignal, handler);
    effect(() => {
      if (modalSignal()) {
        this.backHandlerService.push(handler);
      } else {
        this.backHandlerService.remove(handler);
      }
    });
  }

  private initializeActiveTab() {
    const permittedSubmenus: InwardSubmenu[] = [];
    if (this.authService.hasSubmenuAccess('inward', 'stock')) permittedSubmenus.push('stock');
    if (this.authService.hasSubmenuAccess('inward', 'categories')) permittedSubmenus.push('categories');
    if (this.authService.hasSubmenuAccess('inward', 'suppliers')) permittedSubmenus.push('suppliers');
    if (this.authService.hasSubmenuAccess('inward', 'stickers')) permittedSubmenus.push('stickers');

    if (permittedSubmenus.length > 0) this.activeTab.set(permittedSubmenus[0]);
  }

  private formatDateForInput(date: Date): string {
    if (!date || !(date instanceof Date)) return '';
    return date.toISOString().split('T')[0];
  }

  closeModals() {
    this.showCategoryModal.set(false); this.showStockInvoiceModal.set(false); this.showEditStockModal.set(false);
    this.showStickerModal.set(false); this.showSupplierModal.set(false); this.showAddExistingStockModal.set(false);
    this.showReverseStockByInvoiceModal.set(false);
    this.showBulkUploadModal.set(false);
  }

  // --- NEW STOCK INVOICE METHODS (Multi-item add) ---
  get stockInvoiceItems() { return this.stockInvoiceForm.get('items') as FormArray; }

  createStockItemFormGroup(): FormGroup {
    const group = this.fb.group({
      categoryId: [null as number | null, Validators.required], price: [0, [Validators.required, Validators.min(0)]],
      quantity: [1, [Validators.required, Validators.min(1)]], minStockThreshold: [0, [Validators.min(0)]],
      materialNo: [{ value: '', disabled: true }], productName: [{ value: '', disabled: true }],
    });
    group.get('categoryId')?.valueChanges.subscribe(categoryId => {
      const category = this.inwardService.categories().find(c => c.id === Number(categoryId));
      group.patchValue({ materialNo: category?.materialNo, productName: category?.productName }, { emitEvent: false });
    });
    return group;
  }

  addStockItemToInvoice() { this.stockInvoiceItems.push(this.createStockItemFormGroup()); }
  removeStockItemFromInvoice(index: number) { this.stockInvoiceItems.removeAt(index); }
  
  // --- EXISTING STOCK INVOICE METHODS (Multi-item add) ---
  get existingStockInvoiceItems() { return this.addExistingStockInvoiceForm.get('items') as FormArray; }
  
  createExistingStockItemFormGroup(): FormGroup {
    const group = this.fb.group({
      materialNo: ['', Validators.required], price: [0, [Validators.required, Validators.min(0)]],
      quantityToAdd: [1, [Validators.required, Validators.min(1)]], minStockThreshold: [0, [Validators.min(0)]],
      productName: [{ value: '', disabled: true }], isDuplicate: [false]
    });
    const checkDuplicate = () => {
      const { materialNo, price } = group.value;
      const supplierName = this.addExistingStockInvoiceForm.get('supplierName')?.value;
      const isDuplicate = this.inwardService.stockItems().some(i =>
        i.materialNo.toLowerCase() === (materialNo || '').toLowerCase() &&
        i.supplierName.toLowerCase() === (supplierName || '').toLowerCase() && i.price === Number(price)
      );
      group.get('isDuplicate')?.setValue(isDuplicate, { emitEvent: false });
    };
    group.get('materialNo')?.valueChanges.subscribe(materialNo => {
      const foundItem = this.inwardService.stockItems().find(item => item.materialNo.toLowerCase() === materialNo?.toLowerCase());
      group.patchValue({ productName: foundItem?.productName ?? '' }, { emitEvent: false });
      checkDuplicate();
    });
    group.get('price')?.valueChanges.subscribe(checkDuplicate);
    this.addExistingStockInvoiceForm.get('supplierName')?.valueChanges.subscribe(checkDuplicate);
    return group;
  }

  addExistingStockItemToInvoice() { this.existingStockInvoiceItems.push(this.createExistingStockItemFormGroup()); }
  removeExistingStockItemFromInvoice(index: number) { this.existingStockInvoiceItems.removeAt(index); }


  // --- CRUD ACTIONS ---
  openAddStock() {
    const today = new Date().toISOString().split('T')[0];
    this.stockInvoiceForm.reset({ invoiceNo: '', receivedDate: today, supplierName: '' });
    this.stockInvoiceItems.clear();
    this.addStockItemToInvoice();
    this.showStockInvoiceModal.set(true);
  }
  
  saveStockInvoice() {
    if (this.stockInvoiceForm.invalid) { this.notificationService.showError('Please fill all required fields.'); return; }
    const formValue = this.stockInvoiceForm.getRawValue();
    if (formValue.items.length === 0) { this.notificationService.showError('Please add at least one product.'); return; }
    let successCount = 0;
    // Fix: Cast form array items to `any` to resolve property access errors on `unknown` type.
    for (const item of formValue.items as any[]) {
      const category = this.inwardService.categories().find(c => c.id === Number(item.categoryId));
      if (!category) continue;
      const success = this.inwardService.addStockItem({
        invoiceNo: formValue.invoiceNo, receivedDate: formValue.receivedDate, supplierName: formValue.supplierName,
        materialNo: category.materialNo, productName: category.productName, productModel: category.productModel,
        productCategory: category.productCategory, size: category.size, seater: category.seater, categoryId: category.id,
        price: Number(item.price), description: category.description, otherDetails: category.otherDetails,
        quantity: Number(item.quantity), minStockThreshold: Number(item.minStockThreshold),
        createdBy: this.authService.currentUser()?.username ?? 'System'
      });
      if (success) successCount++;
    }
    if (successCount > 0) this.notificationService.showSuccess(`${successCount} new stock item(s) added successfully.`);
    this.closeModals();
  }

  openEditStock(item: StockItem) {
    this.selectedStockItem.set(item);
    this.editStockForm.patchValue(item);
    this.showEditStockModal.set(true);
  }

  saveEditedStock() {
    if (this.editStockForm.invalid || !this.selectedStockItem()) return;
    const updatedItem = { ...this.selectedStockItem()!, ...this.editStockForm.getRawValue() };
    this.inwardService.updateStockItem(updatedItem);
    this.notificationService.showSuccess("Stock item updated.");
    this.showEditStockModal.set(false);
  }
  
  openAddExistingStockModal() {
    const today = new Date().toISOString().split('T')[0];
    this.addExistingStockInvoiceForm.reset({ invoiceNo: '', receivedDate: today, supplierName: '' });
    this.existingStockInvoiceItems.clear();
    this.addExistingStockItemToInvoice();
    this.showAddExistingStockModal.set(true);
  }

  saveExistingStockInvoice() {
    if (this.addExistingStockInvoiceForm.invalid) { this.notificationService.showError('Please fill all required fields.'); return; }
    const formValue = this.addExistingStockInvoiceForm.getRawValue();
    // Fix: Cast form array items to `any` to resolve property access errors on `unknown` type.
    const items = formValue.items as any[];
    if (items.some(item => item.isDuplicate)) {
      this.notificationService.showError('One or more items are duplicates of existing stock batches. Please adjust price or supplier.');
      return;
    }
    let successCount = 0;
    for (const item of items) {
      const baseItem = this.inwardService.stockItems().find(i => i.materialNo.toLowerCase() === item.materialNo.toLowerCase());
      if (!baseItem) continue;
      const success = this.inwardService.addStockItem({
        invoiceNo: formValue.invoiceNo, receivedDate: formValue.receivedDate, supplierName: formValue.supplierName,
        price: Number(item.price), quantity: Number(item.quantityToAdd), minStockThreshold: Number(item.minStockThreshold),
        materialNo: baseItem.materialNo, productName: baseItem.productName, productModel: baseItem.productModel,
        productCategory: baseItem.productCategory, categoryId: baseItem.categoryId, size: baseItem.size,
        seater: baseItem.seater, description: baseItem.description, otherDetails: baseItem.otherDetails,
        createdBy: this.authService.currentUser()?.fullName ?? 'Unknown',
      });
      if (success) successCount++;
    }
    if (successCount > 0) this.notificationService.showSuccess(`${successCount} new stock batch(es) added successfully.`);
    this.closeModals();
  }

  async deleteStock(id: number) {
    const confirmed = await this.uiService.confirmDelete(
      'Delete Stock Item',
      'Are you sure you want to delete this stock item? This action will be logged and cannot be undone.'
    );
    if (confirmed) {
      this.inwardService.deleteStockItem(id);
      this.notificationService.showSuccess('Stock item deleted successfully.');
    }
  }

  // --- Bulk Upload Methods ---
  openBulkUploadModal() {
    this.bulkUploadPreview.set([]);
    this.showBulkUploadModal.set(true);
  }

  closeBulkUploadModal() {
    this.showBulkUploadModal.set(false);
    this.bulkUploadPreview.set([]);
  }

  handleFileUpload(event: Event) {
    const target = event.target as HTMLInputElement;
    if (target.files && target.files.length > 0) {
      const file = target.files[0];
      const reader = new FileReader();
      reader.onload = (e: any) => {
        try {
            const bstr = e.target.result;
            const wb = XLSX.read(bstr, { type: 'binary', cellDates: true });
            const wsname = wb.SheetNames[0];
            const ws = wb.Sheets[wsname];
            const data = XLSX.utils.sheet_to_json(ws);
            this.processAndPreviewStockData(data);
        } catch(error) {
            this.notificationService.showError("Failed to read or parse the Excel file.");
        }
      };
      reader.readAsBinaryString(file);
      target.value = ''; // Reset file input
    }
  }

  private processAndPreviewStockData(data: any[]) {
    if (data.length === 0) {
      this.notificationService.showError('Excel file is empty.');
      return;
    }

    const firstRowInvoice = data[0]['Invoice No'];
    const firstRowSupplier = data[0]['Supplier Name'];

    const previewData = data.map(row => {
      const invoiceNo = row['Invoice No'];
      const supplierName = row['Supplier Name'];
      const productCategory = row['Product Category'];
      const productName = row['Product Name'];
      const price = row['Price'];
      const quantity = row['Quantity'];

      if (invoiceNo !== firstRowInvoice || supplierName !== firstRowSupplier) {
        return { data: row, status: 'invalid' as const, error: 'All rows must have the same Invoice No and Supplier Name.' };
      }

      if (!invoiceNo || !supplierName || !productCategory || !productName || price === undefined || quantity === undefined) {
        return { data: row, status: 'invalid' as const, error: 'Missing required fields.' };
      }
      
      if (!this.inwardService.suppliers().some(s => s.supplierName === supplierName)) {
        return { data: row, status: 'invalid' as const, error: `Supplier "${supplierName}" not found.` };
      }
      
      const productModel = row['Product Model'] || 'NA';
      const size = row['Size'] || 'NA';
      const seater = String(row['Seater'] || 'NA');

      const category = this.inwardService.categories().find(c =>
          c.productCategory.toLowerCase() === String(productCategory).toLowerCase() &&
          c.productName.toLowerCase() === String(productName).toLowerCase() &&
          c.productModel.toLowerCase() === String(productModel).toLowerCase() &&
          c.size.toLowerCase() === String(size).toLowerCase() &&
          c.seater.toLowerCase() === seater.toLowerCase()
      );

      if (!category) {
        return { data: row, status: 'invalid' as const, error: `Product definition not found.` };
      }

      return { data: row, status: 'valid' as const };
    });

    this.bulkUploadPreview.set(previewData);
  }

  importValidStockItems() {
    const validItems = this.bulkUploadPreview().filter(item => item.status === 'valid').map(item => item.data);
    if (validItems.length === 0) {
        this.notificationService.showError('No valid items to import.');
        return;
    }
    
    // Use the first valid row to populate common invoice details
    const firstRow = validItems[0];
    const invoiceNo = firstRow['Invoice No'];
    const supplierName = firstRow['Supplier Name'];

    this.stockInvoiceForm.reset({ invoiceNo, receivedDate: this.formatDateForInput(new Date()), supplierName });
    this.stockInvoiceItems.clear();

    for (const row of validItems) {
      const productCategory = row['Product Category'];
      const productName = row['Product Name'];
      const productModel = row['Product Model'] || 'NA';
      const size = row['Size'] || 'NA';
      const seater = String(row['Seater'] || 'NA');
      
      const category = this.inwardService.categories().find(c =>
          c.productCategory.toLowerCase() === String(productCategory).toLowerCase() &&
          c.productName.toLowerCase() === String(productName).toLowerCase() &&
          c.productModel.toLowerCase() === String(productModel).toLowerCase() &&
          c.size.toLowerCase() === String(size).toLowerCase() &&
          c.seater.toLowerCase() === seater.toLowerCase()
      )!;

      const itemGroup = this.createStockItemFormGroup();
      itemGroup.patchValue({
        categoryId: category.id,
        price: row['Price'] || 0,
        quantity: row['Quantity'] || 1,
        minStockThreshold: row['Min Stock Threshold'] || 0
      });
      this.stockInvoiceItems.push(itemGroup);
    }

    this.closeBulkUploadModal();
    this.showStockInvoiceModal.set(true);
  }

  downloadTemplate() {
    const templateData = [{
      'Invoice No': 'INV-BULK-001',
      'Supplier Name': 'Furniture Co.',
      'Product Category': 'Sofa',
      'Product Name': 'Chesterfield',
      'Product Model': 'Classic',
      'Size': '3-Seater',
      'Seater': '3',
      'Price': 1200,
      'Quantity': 10,
      'Min Stock Threshold': 2
    }];

    const suppliers = this.inwardService.suppliers().map(s => ({ 'Supplier Name': s.supplierName, 'Address': s.supplierAddress }));
    
    const categories = this.inwardService.categories().map(c => ({
        'Material No': c.materialNo,
        'Product Category': c.productCategory,
        'Product Name': c.productName,
        'Product Model': c.productModel,
        'Size': c.size,
        'Seater': c.seater
    }));

    const sheets = [
      { sheetName: 'Stock Upload', data: templateData },
      { sheetName: 'Product Lookup Guide', data: categories },
      { sheetName: 'Available Suppliers', data: suppliers }
    ];

    this.exportService.exportMultipleSheetsAsExcelFile(sheets, 'stock_upload_template');
  }

  // --- OTHER ACTIONS (Category, Supplier, Reversal, Sticker, Export) ---
  openAddCategory() { this.isEditingCategory.set(false); this.categoryForm.reset(); this.showCategoryModal.set(true); }
  openEditCategory(category: Category) { this.isEditingCategory.set(true); this.selectedCategory.set(category); this.categoryForm.patchValue(category); this.showCategoryModal.set(true); }
  saveCategory() {
    if (this.categoryForm.invalid) return; const formData = this.categoryForm.value;
    if (this.isEditingCategory() && this.selectedCategory()) {
      this.inwardService.updateCategory({ ...this.selectedCategory()!, ...formData as any }); this.closeModals();
    } else { if (this.inwardService.addCategory(formData as any)) this.closeModals(); }
  }
  async deleteCategory(id: number) {
    const confirmed = await this.uiService.confirmDelete(
      'Delete Category',
      'Are you sure you want to delete this category? This can only be done if no stock items are using it.'
    );
    if (confirmed) {
      const success = this.inwardService.deleteCategory(id);
      if (success) {
        this.notificationService.showSuccess('Category deleted successfully.');
      }
      // Error is handled by an alert in the service.
    }
  }
  openAddSupplier() { this.isEditingSupplier.set(false); this.supplierForm.reset(); this.showSupplierModal.set(true); }
  openEditSupplier(supplier: Supplier) { this.isEditingSupplier.set(true); this.selectedSupplier.set(supplier); this.supplierForm.patchValue(supplier); this.showSupplierModal.set(true); }
  saveSupplier() {
    if (this.supplierForm.invalid) return; const formData = this.supplierForm.value;
    if (this.isEditingSupplier() && this.selectedSupplier()) {
      this.inwardService.updateSupplier({ ...this.selectedSupplier()!, ...formData as any }); this.closeModals();
    } else { if (this.inwardService.addSupplier(formData as any)) this.closeModals(); }
  }
  async deleteSupplier(id: number) {
    const confirmed = await this.uiService.confirmDelete(
      'Delete Supplier',
      'Are you sure you want to delete this supplier? This can only be done if no stock items are using it.'
    );
    if (confirmed) {
      const success = this.inwardService.deleteSupplier(id);
      if (success) {
        this.notificationService.showSuccess('Supplier deleted successfully.');
      }
      // Error is handled by an alert in the service.
    }
  }
  openReverseStockByInvoiceModal() { this.reverseInvoiceNo.set(''); this.selectedItemsForReversal.set(new Set()); this.reversalReason.set(''); this.showReverseStockByInvoiceModal.set(true); }
  closeReverseStockByInvoiceModal() { this.showReverseStockByInvoiceModal.set(false); }
  toggleReversalSelection(id: number) { this.selectedItemsForReversal.update(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }); }
  confirmInvoiceReversal() {
    const reason = this.reversalReason().trim(); const ids = this.selectedItemsForReversal();
    if (ids.size === 0) { this.notificationService.showError('No items selected.'); return; }
    if (!reason) { this.notificationService.showError('Reason is required.'); return; }
    ids.forEach(id => this.inwardService.reverseStockItem(id, reason));
    this.notificationService.showSuccess(`${ids.size} item(s) reversed.`); this.closeReverseStockByInvoiceModal();
  }
  openStickerGenerator(item: StockItem) { this.selectedStockItem.set(item); this.stickerType.set('qrcode'); this.selectedStickers.set(new Set()); this.showStickerModal.set(true); }
  toggleStickerSelection(id: string) { this.selectedStickers.update(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }); }
  toggleSelectAllStickers() { if (this.areAllStickersSelected()) this.selectedStickers.set(new Set()); else this.selectedStickers.set(new Set(this.stickerData().map(s => s.uniqueId))); }
  printStickers() {
    const printContent = document.getElementById('sticker-print-area');
    if (printContent) {
      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(`
          <html>
            <head>
              <title>Print Stickers</title>
              <script src="https://cdn.tailwindcss.com"><\/script>
              <style>
                @media print {
                  body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                  .sticker-item { page-break-inside: avoid; }
                }
              </style>
            </head>
            <body>
              ${printContent.innerHTML}
            </body>
          </html>
        `);
        printWindow.document.close();
        setTimeout(() => {
          printWindow.focus();
          printWindow.print();
          printWindow.close();
        }, 250);
      }
    }
  }
  exportStockToCSV() { this.exportService.exportToCSV(this.inwardService.stockItems(), 'stock_items', ['materialNo', 'productName', 'productCategory', 'supplierName', 'price', 'quantity', 'createdBy', 'createdDate']); }
  exportCategoriesToCSV() { this.exportService.exportToCSV(this.inwardService.categories(), 'categories', ['materialNo', 'productCategory', 'productName', 'productModel', 'size', 'seater', 'description']); }
  exportSuppliersToCSV() { this.exportService.exportToCSV(this.inwardService.suppliers(), 'suppliers', ['supplierName', 'contactNo', 'mailId', 'gstNo', 'supplierAddress', 'agentNo']); }
}