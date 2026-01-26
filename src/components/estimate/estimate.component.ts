import { ChangeDetectionStrategy, Component, inject, signal, computed, output, OnDestroy, effect, WritableSignal } from '@angular/core';
import { CommonModule, DatePipe, formatNumber } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { AuthService } from '../../services/auth.service';
import { InwardService } from '../../services/inward.service';
import { EstimateService } from '../../services/estimate.service';
import { CustomerService } from '../../services/customer.service';
import { ExportService } from '../../services/export.service';
import { Estimate, EstimateItem, PaymentMethod } from '../../models/estimate.model';
import { StockItem } from '../../models/inward.model';
import { Customer } from '../../models/customer.model';
import { NotificationService } from '../../services/notification.service';
import { BackHandlerService, BackHandler } from '../../services/back-handler.service';
import { UiService } from '../../services/ui.service';

@Component({
  selector: 'app-estimate',
  standalone: true,
  imports: [CommonModule, DatePipe, ReactiveFormsModule],
  templateUrl: './estimate.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EstimateComponent implements OnDestroy {
  authService = inject(AuthService);
  inwardService = inject(InwardService);
  estimateService = inject(EstimateService);
  customerService = inject(CustomerService);
  notificationService = inject(NotificationService);
  exportService = inject(ExportService);
  private backHandlerService = inject(BackHandlerService);
  private fb: FormBuilder = inject(FormBuilder);
  private uiService = inject(UiService);

  navigateToGst = output<void>();

  activeTab = signal<'create' | 'reports' | 'customers'>('create');

  // Create Estimate State
  scanInput = signal('');
  stockFilter = signal('');
  currentEstimateItems = signal<EstimateItem[]>([]);
  newEstimateNo = signal(this.estimateService.generateEstimateNo());
  currentDate = new Date();
  errorMessage = signal<string | null>(null);
  editingEstimateId = signal<string | null>(null);
  
  // New modal for advance payment
  showAdvancePaymentModal = signal(false);
  estimateToMove = signal<Estimate | null>(null);
  paymentMethods: PaymentMethod[] = ['UPI', 'Cash', 'Card', 'Net Banking', 'To Pay'];

  // Customer State
  selectedCustomerId = signal<number | null>(null);
  showCustomerModal = signal(false);
  isEditingCustomer = signal(false);
  selectedCustomerForEdit = signal<Customer | null>(null);

  // Fix: Use WritableSignal<boolean> as the type for the map key instead of `signal<boolean>`.
  private modalHandlers = new Map<WritableSignal<boolean>, BackHandler>();
  private componentBackHandler!: BackHandler;

  // Report Filters
  estimateStatuses: Estimate['status'][] = ['Draft', 'Pending Billing', 'Billed'];
  filterForm = this.fb.group({
    customer: ['all'],
    status: ['all' as 'all' | Estimate['status']],
    startDate: [''],
    endDate: [''],
  });

  customerForm = this.fb.group({
    name: ['', Validators.required],
    address: ['', Validators.required],
    contactNo: ['', Validators.required],
    gstin: [''],
    state: ['', Validators.required],
    otherDetails: [''],
  });
  
  advancePaymentForm = this.fb.group({
      deliveryDate: [new Date().toISOString().split('T')[0], Validators.required],
      advanceAmount: [0, [Validators.required, Validators.min(0)]],
      advancePaymentMethod: ['Cash' as PaymentMethod, Validators.required]
  });

  constructor() {
    this.setupModalBackHandlers();
    this.setupComponentBackHandler();
  }

  ngOnDestroy(): void {
    this.modalHandlers.forEach(handler => this.backHandlerService.remove(handler));
    this.backHandlerService.remove(this.componentBackHandler);
  }

  private setupModalBackHandlers() {
    this.createModalHandler(this.showAdvancePaymentModal, () => this.closeAdvancePaymentModal());
    this.createModalHandler(this.showCustomerModal, () => this.closeCustomerModal());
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
  
  private setupComponentBackHandler() {
    this.componentBackHandler = async () => {
      if (this.activeTab() === 'create' && this.currentEstimateItems().length > 0) {
        const confirmed = await this.uiService.confirm(
          'Discard Changes?',
          'You have unsaved items in the current estimate. Are you sure you want to go back and discard them?',
          { confirmButtonText: 'Discard', confirmButtonClass: 'bg-red-600 hover:bg-red-700' }
        );

        if (confirmed) {
          this.resetEstimate();
          return false; // Allow default back navigation
        } else {
          return true; // Prevent back navigation
        }
      }
      return false; // No unsaved work, allow default back navigation
    };
    this.backHandlerService.push(this.componentBackHandler);
  }

  indianStates = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'];

  selectedCustomer = computed(() => {
    const id = this.selectedCustomerId();
    if (!id) return null;
    return this.customerService.customers().find(c => c.id === id) ?? null;
  });

  advancePaymentModalData = computed(() => {
    const fromReport = this.estimateToMove();
    if (fromReport) {
      return {
        id: fromReport.id,
        customerName: fromReport.customer?.name ?? 'Walk-in Customer',
        grandTotal: fromReport.grandTotal,
        balance: fromReport.grandTotal - (this.advancePaymentForm.value.advanceAmount ?? 0)
      };
    } else {
      // From create view
      return {
        id: this.editingEstimateId() ?? this.newEstimateNo(),
        customerName: this.selectedCustomer()?.name ?? 'Walk-in Customer',
        grandTotal: this.grandTotal(),
        balance: this.grandTotal() - (this.advancePaymentForm.value.advanceAmount ?? 0)
      };
    }
  });

  filteredEstimates = computed(() => {
    const estimates = this.estimateService.estimates();
    const { customer, status, startDate, endDate } = this.filterForm.value;

    return estimates.filter(est => {
      const customerMatch = customer === 'all' || est.customerId === Number(customer);
      const statusMatch = status === 'all' || est.status === status;
      
      const estDate = new Date(est.createdOn).getTime();
      const start = startDate ? new Date(startDate).getTime() : 0;
      const end = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : Infinity;
      const dateMatch = !startDate && !endDate ? true : estDate >= start && estDate <= end;
      
      return customerMatch && statusMatch && dateMatch;
    }).sort((a,b) => new Date(b.createdOn).getTime() - new Date(a.createdOn).getTime());
  });

  // Computed totals for the current estimate
  subTotal = computed(() => this.currentEstimateItems().reduce((acc, item) => acc + (item.price * (item.quantityToSell || 0)), 0));

  grandTotal = computed(() => {
    const items = this.currentEstimateItems();
    if (this.authService.currentUser()?.role !== 'User') {
      return items.reduce((acc, item) => acc + this.roundToNearestFifty(item.finalPrice * (item.quantityToSell || 0)), 0);
    }
    return items.reduce((acc, item) => acc + (item.finalPrice * (item.quantityToSell || 0)), 0);
  });
  
  totalDiscount = computed(() => this.subTotal() - this.grandTotal());

  itemsInCart = computed(() => new Set(this.currentEstimateItems().map(i => i.materialNo)));

  filteredStockItems = computed(() => {
    const filter = this.stockFilter().toLowerCase().trim();
    if (!filter) {
      return this.inwardService.stockItems();
    }
    return this.inwardService.stockItems().filter(item =>
      item.materialNo.toLowerCase().includes(filter) ||
      item.productName.toLowerCase().includes(filter) ||
      item.productCategory.toLowerCase().includes(filter)
    );
  });
  
  hasSufficientStock(items: EstimateItem[]): boolean {
    if (!items || items.length === 0) return false;
    
    return items.every(estItem => {
        if (!estItem.quantityToSell || estItem.quantityToSell <= 0) return false;
        const stockItem = this.inwardService.stockItems().find(s => s.materialNo === estItem.materialNo);
        return stockItem && stockItem.quantity >= estItem.quantityToSell;
    });
  }

  canMoveToBilling(estimate: Estimate): boolean {
    return this.hasSufficientStock(estimate.items as EstimateItem[]);
  }

  roundToNearestFifty(num: number): number {
    return Math.round(num / 50) * 50;
  }

  handleScan(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      const materialNo = this.scanInput().trim();
      if (!materialNo) return;

      const stockItem = this.inwardService.stockItems().find(item => item.materialNo.toLowerCase() === materialNo.toLowerCase());

      this.scanInput.set('');

      if (!stockItem) {
        this.errorMessage.set(`Material No "${materialNo}" not found.`);
        return;
      }
      this.addItem(stockItem);
    }
  }

  addItem(stockItem: StockItem) {
    this.errorMessage.set(null);

    if (this.itemsInCart().has(stockItem.materialNo)) {
      this.errorMessage.set(`"${stockItem.productName}" is already in the estimate.`);
      return;
    }

    const newItem: EstimateItem = {
      ...stockItem,
      sellingPriceDiscount: 0,
      finalPriceDiscount: 0,
      sellingPrice: stockItem.price,
      finalPrice: stockItem.price,
      quantityToSell: null,
    };

    this.currentEstimateItems.update(items => [...items, newItem]);
  }

  updateItemQuantity(item: EstimateItem, event: Event) {
    const input = event.target as HTMLInputElement;
    let quantity = parseInt(input.value, 10);

    if (isNaN(quantity) || quantity <= 0) {
      item.quantityToSell = null;
    } else {
      item.quantityToSell = quantity;
    }
    
    this.currentEstimateItems.update(items => [...items]);
  }

  updateItemDiscounts(item: EstimateItem, event: Event, discountType: 'selling' | 'final') {
    const input = event.target as HTMLInputElement;
    let value = parseFloat(input.value) || 0;
    value = Math.max(0, Math.min(100, value)); // Clamp between 0 and 100

    if (discountType === 'selling') {
      item.sellingPriceDiscount = value;
    } else {
      item.finalPriceDiscount = value;
    }

    item.sellingPrice = item.price * (1 - item.sellingPriceDiscount / 100);
    item.finalPrice = item.sellingPrice * (1 - item.finalPriceDiscount / 100);

    this.currentEstimateItems.update(items => [...items]);
  }

  removeItem(materialNo: string) {
    this.currentEstimateItems.update(items => items.filter(item => item.materialNo !== materialNo));
  }

  resetEstimate() {
    this.currentEstimateItems.set([]);
    this.scanInput.set('');
    this.stockFilter.set('');
    this.errorMessage.set(null);
    this.selectedCustomerId.set(null);
    this.newEstimateNo.set(this.estimateService.generateEstimateNo());
    this.editingEstimateId.set(null);
  }

  onCustomerSelect(event: Event) {
    const selectElement = event.target as HTMLSelectElement;
    const customerId = selectElement.value ? parseInt(selectElement.value, 10) : null;
    this.selectedCustomerId.set(customerId);
  }

  private createEstimateObject(status: 'Draft' | 'Pending Billing' | 'Billed', remarks: string): Omit<Estimate, 'createdOn' | 'createdBy'> & { createdOn?: string, createdBy?: string } {
    return {
      id: this.newEstimateNo(),
      items: this.currentEstimateItems(),
      subTotal: this.subTotal(),
      totalDiscount: this.totalDiscount(),
      grandTotal: this.grandTotal(),
      status,
      remarks,
      customerId: this.selectedCustomerId() ?? undefined,
      customer: this.selectedCustomer() ?? undefined,
    };
  }

  saveOrUpdateDraft() {
    if (this.currentEstimateItems().length === 0) {
      alert('Cannot save an empty estimate.');
      return;
    }
  
    const itemsWithInvalidQuantity = this.currentEstimateItems().filter(item => !item.quantityToSell || item.quantityToSell <= 0);
    if (itemsWithInvalidQuantity.length > 0) {
        alert('Please enter a valid quantity (greater than 0) for all items.');
        return;
    }

    if (this.editingEstimateId()) {
      const originalEstimate = this.estimateService.estimates().find(e => e.id === this.editingEstimateId());
      if (!originalEstimate) return;

      const updatedEstimate: Estimate = {
        ...originalEstimate,
        ...this.createEstimateObject('Draft', 'Updated draft.'),
        id: this.editingEstimateId()!,
        editedBy: this.authService.currentUser()?.fullName ?? 'Unknown',
        editedOn: new Date().toISOString(),
      };
      this.estimateService.updateEstimate(updatedEstimate);
      this.notificationService.showSuccess(`Estimate ${updatedEstimate.id} updated.`);
    } else {
      const newEstimate: Estimate = {
        ...this.createEstimateObject('Draft', 'Saved as draft.'),
        createdBy: this.authService.currentUser()?.fullName ?? 'Unknown',
        createdOn: new Date().toISOString(),
      };
      this.estimateService.addEstimate(newEstimate);
      this.notificationService.showSuccess(`Estimate ${newEstimate.id} saved as a draft.`);
    }
    this.resetEstimate();
  }

  promptMoveToBilling() {
    // Logic adjusted to handle calls from both 'create' and 'reports' tabs
    const itemsToCheck = this.estimateToMove() ? this.estimateToMove()!.items : this.currentEstimateItems();
  
    if (itemsToCheck.length === 0) {
      alert('Cannot process an empty estimate.');
      return;
    }
  
    const itemsWithInvalidQuantity = itemsToCheck.filter(item => !item.quantityToSell || item.quantityToSell <= 0);
    if (itemsWithInvalidQuantity.length > 0) {
      alert('Please enter a valid quantity (greater than 0) for all items before moving to billing.');
      return;
    }
    
    if (!this.hasSufficientStock(itemsToCheck as EstimateItem[])) {
        alert('Cannot move to billing. One or more items have insufficient stock.');
        return;
    }
  
    this.advancePaymentForm.reset({
      deliveryDate: new Date().toISOString().split('T')[0],
      advanceAmount: 0,
      advancePaymentMethod: 'Cash'
    });
  
    // If coming from reports, pre-fill with existing data if available
    if (this.estimateToMove() && this.estimateToMove()?.advanceAmount) {
      this.advancePaymentForm.patchValue({
        deliveryDate: this.estimateToMove()!.deliveryDate,
        advanceAmount: this.estimateToMove()!.advanceAmount,
        advancePaymentMethod: this.estimateToMove()!.advancePaymentMethod
      });
    }
  
    this.showAdvancePaymentModal.set(true);
  }

  closeAdvancePaymentModal() {
    this.showAdvancePaymentModal.set(false);
    this.estimateToMove.set(null);
  }
  
  confirmAdvancePayment() {
    if (this.advancePaymentForm.invalid) {
        alert('Please fill out all fields.');
        return;
    }

    const modalData = this.advancePaymentModalData();
    const { advanceAmount } = this.advancePaymentForm.value;

    if (advanceAmount! > modalData.grandTotal) {
        alert('Advance amount cannot be greater than the Grand Total.');
        return;
    }

    const { deliveryDate, advancePaymentMethod } = this.advancePaymentForm.value;
    const balanceAmount = modalData.grandTotal - advanceAmount!;
    
    let estimateToFinalize: Estimate;
    const wasFromReport = !!this.estimateToMove();
    const isNewEstimate = !this.editingEstimateId() && !this.estimateToMove();

    if (this.estimateToMove()) { // From reports page
      estimateToFinalize = this.estimateToMove()!;
    } else if (this.editingEstimateId()) { // From editing on create page
      const originalEstimate = this.estimateService.estimates().find(e => e.id === this.editingEstimateId());
      if (!originalEstimate) { this.closeAdvancePaymentModal(); return; }
      
      estimateToFinalize = {
        ...originalEstimate,
        ...this.createEstimateObject('Draft', ''),
        id: this.editingEstimateId()!,
        editedBy: this.authService.currentUser()?.fullName ?? 'Unknown',
        editedOn: new Date().toISOString(),
      };
    } else { // From new estimate on create page
       estimateToFinalize = {
        ...this.createEstimateObject('Draft', ''),
        createdBy: this.authService.currentUser()?.fullName ?? 'Unknown',
        createdOn: new Date().toISOString(),
      };
      // Add it first if it's new
      this.estimateService.addEstimate(estimateToFinalize);
    }
    
    // --- STOCK DEDUCTION LOGIC ---
    const itemsToSell = estimateToFinalize.items.map(item => ({
      materialNo: item.materialNo,
      quantity: item.quantityToSell!,
    }));

    try {
      this.inwardService.sellStockItems(itemsToSell);
    } catch (error: any) {
      this.notificationService.showError(`Failed to deduct stock: ${error.message}`);
      // If stock deduction fails, and it was a new estimate, remove it to avoid a dangling draft.
      if (isNewEstimate) {
          this.estimateService.deleteEstimate(estimateToFinalize.id);
      }
      this.closeAdvancePaymentModal();
      return;
    }

    // Update estimate with payment details and new remarks
    const finalizedEstimate: Estimate = {
        ...estimateToFinalize,
        deliveryDate: deliveryDate!,
        advanceAmount: advanceAmount!,
        advancePaymentMethod: advancePaymentMethod!,
        balanceAmount: balanceAmount,
        finalizedBy: this.authService.currentUser()?.fullName ?? 'Unknown',
        finalizedOn: new Date().toISOString(),
        remarks: 'Stock deducted. Moved to GST Sales queue.'
    };
    
    this.estimateService.updateEstimate(finalizedEstimate);
    this.estimateService.moveToPendingBilling(finalizedEstimate.id);
    this.notificationService.showSuccess(`Estimate ${finalizedEstimate.id} finalized and stock deducted.`);
    
    // Reset state
    this.resetEstimate();
    this.closeAdvancePaymentModal();
    
    if (wasFromReport) {
      this.navigateToGst.emit();
    }
  }

  // Report Actions
  editEstimate(estimate: Estimate) {
    if (estimate.status !== 'Draft') {
      alert('This estimate has already been processed and cannot be edited here.');
      return;
    }
    this.editingEstimateId.set(estimate.id);
    this.newEstimateNo.set(estimate.id);
    this.currentEstimateItems.set(JSON.parse(JSON.stringify(estimate.items))); // Deep copy
    this.selectedCustomerId.set(estimate.customerId ?? null);
    this.activeTab.set('create');
  }

  promptMoveToBillingFromReport(estimate: Estimate) {
    if (estimate.status !== 'Draft') {
      alert('This estimate has already been processed and cannot be moved.');
      return;
    }
    this.estimateToMove.set(estimate);
    this.promptMoveToBilling();
  }

  handleDeleteEstimate(estimate: Estimate) {
    if (estimate.status !== 'Draft') {
      alert('Cannot delete an estimate that has been processed.');
      return;
    }
    if (confirm(`Are you sure you want to delete estimate ${estimate.id}?`)) {
      this.estimateService.deleteEstimate(estimate.id);
    }
  }
  
  clearFilters() {
    this.filterForm.reset({
      customer: 'all',
      status: 'all',
      startDate: '',
      endDate: ''
    });
  }

  exportEstimates() {
    const dataToExport = this.filteredEstimates().map(est => ({
      estimateNo: est.id,
      customerName: est.customer?.name ?? 'Walk-in',
      grandTotal: est.grandTotal,
      advancePaid: est.advanceAmount ?? 0,
      balanceDue: est.balanceAmount ?? est.grandTotal,
      status: est.status,
      createdBy: est.createdBy,
      createdOn: new Date(est.createdOn).toLocaleDateString(),
      editedBy: est.editedBy ?? '',
      editedOn: est.editedOn ? new Date(est.editedOn).toLocaleDateString() : ''
    }));

    if (dataToExport.length === 0) {
      this.notificationService.showInfo('No data to export for the current filters.');
      return;
    }
    
    this.exportService.exportToCSV(dataToExport, 'estimate_report');
  }

  // Customer CRUD
  openAddCustomerModal() {
    this.isEditingCustomer.set(false);
    this.customerForm.reset();
    this.showCustomerModal.set(true);
  }

  openEditCustomerModal(customer: Customer) {
    this.isEditingCustomer.set(true);
    this.selectedCustomerForEdit.set(customer);
    this.customerForm.patchValue(customer);
    this.showCustomerModal.set(true);
  }
  
  closeCustomerModal() {
    this.showCustomerModal.set(false);
    this.selectedCustomerForEdit.set(null);
  }

  saveCustomer() {
    if (this.customerForm.invalid) return;
    
    if (this.isEditingCustomer() && this.selectedCustomerForEdit()) {
      const updatedCustomer: Customer = { ...this.selectedCustomerForEdit()!, ...this.customerForm.value as any };
      this.customerService.updateCustomer(updatedCustomer);
    } else {
      this.customerService.addCustomer(this.customerForm.value as Omit<Customer, 'id'>);
    }
    this.closeCustomerModal();
  }
  
  deleteCustomer(id: number) {
    if (confirm('Are you sure you want to delete this customer? This cannot be undone.')) {
      this.customerService.deleteCustomer(id);
    }
  }

  printEstimate(estimate: Estimate) {
    const formattedDate = new Date(estimate.createdOn).toLocaleDateString();
    const formattedGrandTotal = formatNumber(estimate.grandTotal, 'en-US', '1.2-2');

    const itemsHtml = estimate.items.map((item, index) => {
        const lineTotal = item.finalPrice * (item.quantityToSell || 0);
        return `
      <tr class="border-b">
        <td class="p-2">${index + 1}</td>
        <td class="p-2">
          <p class="font-semibold">${item.productName}</p>
          <p class="text-xs text-gray-600">${item.materialNo}</p>
        </td>
        <td class="p-2 text-center">${item.quantityToSell}</td>
        <td class="p-2 text-right">₹${formatNumber(item.price, 'en-US', '1.2-2')}</td>
        <td class="p-2 text-right font-semibold">₹${formatNumber(lineTotal, 'en-US', '1.2-2')}</td>
      </tr>
    `}).join('');
    
    const customerHtml = estimate.customer ? `
      <div>
        <p class="font-semibold text-gray-700">Bill To:</p>
        <p class="font-bold">${estimate.customer.name}</p>
        <p>${estimate.customer.address}</p>
        <p>${estimate.customer.contactNo}</p>
        ${estimate.customer.otherDetails ? `<p>Details: ${estimate.customer.otherDetails}</p>` : ''}
      </div>
    ` : '<div><p class="font-semibold text-gray-700">Bill To:</p><p>Walk-in Customer</p></div>';

    const printContent = `
      <html>
        <head>
          <title>Estimate ${estimate.id}</title>
          <script src="https://cdn.tailwindcss.com"><\/script>
          <style> @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } } </style>
        </head>
        <body class="p-8 font-sans">
          <header class="flex justify-between items-center border-b pb-4">
            <div>
              <h1 class="text-3xl font-bold text-indigo-600">InvPro</h1>
              <p class="text-gray-500">Inventory Management Solutions</p>
            </div>
            <div class="text-right">
              <h2 class="text-4xl font-bold uppercase text-gray-700">Estimate</h2>
              <p class="text-gray-600 font-mono">#${estimate.id}</p>
            </div>
          </header>
          <section class="grid grid-cols-2 gap-4 mt-8 text-sm">
            ${customerHtml}
            <div class="text-right">
              <p><span class="font-semibold text-gray-700">Date:</span> ${formattedDate}</p>
              <p><span class="font-semibold text-gray-700">Created By:</span> ${estimate.createdBy}</p>
            </div>
          </section>
          <main class="mt-8">
            <table class="w-full text-sm">
              <thead class="bg-gray-100">
                <tr>
                  <th class="p-2 text-left font-semibold">#</th>
                  <th class="p-2 text-left font-semibold">Product Details</th>
                  <th class="p-2 text-center font-semibold">Qty</th>
                  <th class="p-2 text-right font-semibold">Unit Price</th>
                  <th class="p-2 text-right font-semibold">Final Price</th>
                </tr>
              </thead>
              <tbody>${itemsHtml}</tbody>
            </table>
          </main>
          <footer class="flex justify-end mt-8">
            <div class="w-full max-w-xs space-y-2 text-sm">
              <div class="flex justify-between font-bold text-lg border-t mt-2 pt-2">
                <span>Grand Total:</span>
                <span>₹${formattedGrandTotal}</span>
              </div>
            </div>
          </footer>
        </body>
      </html>`;

    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(printContent);
      printWindow.document.close();
      setTimeout(() => {
        printWindow.focus();
        printWindow.print();
      }, 250);
    }
  }
}