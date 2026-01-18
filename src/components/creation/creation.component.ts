import { ChangeDetectionStrategy, Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { InwardService } from '../../services/inward.service';
import { AuthService } from '../../services/auth.service';
import { ExportService } from '../../services/export.service';
import { NotificationService } from '../../services/notification.service';

declare var XLSX: any;

type BulkUploadItem<T> = {
  data: T;
  status: 'valid' | 'invalid';
  error?: string;
};


@Component({
  selector: 'app-creation',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './creation.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreationComponent {
  inwardService = inject(InwardService);
  authService = inject(AuthService);
  private fb: FormBuilder = inject(FormBuilder);
  private exportService = inject(ExportService);
  private notificationService = inject(NotificationService);

  // Forms
  categoryForm = this.fb.group({
    productCategory: [''],
    productName: [''],
    productModel: [''],
    size: [''],
    seater: [''],
    description: [''],
    otherDetails: [''],
  });

  supplierForm = this.fb.group({
    supplierName: [''],
    supplierAddress: [''],
    contactNo: [''],
    mailId: ['', [Validators.email]],
    gstNo: [''],
    agentNo: [''],
  });

  // --- Bulk Upload Signals ---
  showSupplierBulkUploadModal = signal(false);
  supplierPreview = signal<BulkUploadItem<any>[]>([]);
  
  showCategoryBulkUploadModal = signal(false);
  categoryPreview = signal<BulkUploadItem<any>[]>([]);
  
  // Computed signals for supplier upload
  validSupplierPreviewCount = computed(() => this.supplierPreview().filter(p => p.status === 'valid').length);
  invalidSupplierPreviewCount = computed(() => this.supplierPreview().filter(p => p.status === 'invalid').length);
  hasNoValidSuppliersToImport = computed(() => this.validSupplierPreviewCount() === 0);

  // Computed signals for category upload
  validCategoryPreviewCount = computed(() => this.categoryPreview().filter(p => p.status === 'valid').length);
  invalidCategoryPreviewCount = computed(() => this.categoryPreview().filter(p => p.status === 'invalid').length);
  hasNoValidCategoriesToImport = computed(() => this.validCategoryPreviewCount() === 0);

  saveCategory() {
    if (this.categoryForm.invalid) return;
    const newCategory = this.inwardService.addCategory(this.categoryForm.value as any);
    if (newCategory) {
      this.notificationService.showSuccess('Category created successfully!');
      this.categoryForm.reset();
    } else {
      this.notificationService.showError('This category combination already exists.');
    }
  }

  saveSupplier() {
    if (this.supplierForm.invalid) return;
    const success = this.inwardService.addSupplier(this.supplierForm.value as any);
    if (success) {
      this.notificationService.showSuccess('Supplier created successfully!');
      this.supplierForm.reset();
    } else {
      this.notificationService.showError('A supplier with this name already exists.');
    }
  }

  // --- Supplier Bulk Upload ---
  openSupplierBulkUploadModal() {
    this.supplierPreview.set([]);
    this.showSupplierBulkUploadModal.set(true);
  }

  closeSupplierBulkUploadModal() {
    this.showSupplierBulkUploadModal.set(false);
  }

  handleSupplierFileUpload(event: Event) {
    this.handleFileUpload(event, 'supplier');
  }
  
  private processAndPreviewSupplierData(data: any[]) {
    const preview = data.map(row => {
      const name = row['Supplier Name'];
      if (!name) {
        return { data: row, status: 'invalid' as const, error: 'Supplier Name is required.' };
      }
      if (this.inwardService.suppliers().some(s => s.supplierName.toLowerCase() === String(name).toLowerCase())) {
        return { data: row, status: 'invalid' as const, error: 'Supplier already exists.' };
      }
      return { data: row, status: 'valid' as const };
    });
    this.supplierPreview.set(preview);
  }
  
  importValidSuppliers() {
    const validItems = this.supplierPreview().filter(item => item.status === 'valid').map(item => item.data);
    let successCount = 0;
    
    for (const row of validItems) {
      const success = this.inwardService.addSupplier({
        supplierName: row['Supplier Name'],
        supplierAddress: row['Address'] || '',
        contactNo: row['Contact No'] || '',
        mailId: row['Email ID'] || '',
        gstNo: row['GST NO'] || '',
        agentNo: ''
      });
      if (success) successCount++;
    }

    if (successCount > 0) {
      this.notificationService.showSuccess(`${successCount} supplier(s) imported successfully.`);
    }
    const errorCount = this.supplierPreview().length - successCount;
    if (errorCount > 0) {
      this.notificationService.showInfo(`${errorCount} item(s) were skipped due to errors.`);
    }
    this.closeSupplierBulkUploadModal();
  }
  
  downloadSupplierTemplate() {
    const templateData = [{
      'Supplier Name': 'Example Supplier Inc.',
      'Address': '123 Commerce St, Business City',
      'Contact No': '555-0101',
      'Email ID': 'contact@examplesupplier.com',
      'GST NO': '27ABCDE1234F1Z5'
    }];
    this.exportService.exportAsExcelFile(templateData, 'supplier_upload_template');
  }

  // --- Category Bulk Upload ---
  openCategoryBulkUploadModal() {
    this.categoryPreview.set([]);
    this.showCategoryBulkUploadModal.set(true);
  }

  closeCategoryBulkUploadModal() {
    this.showCategoryBulkUploadModal.set(false);
  }
  
  handleCategoryFileUpload(event: Event) {
    this.handleFileUpload(event, 'category');
  }
  
  private processAndPreviewCategoryData(data: any[]) {
    const preview = data.map(row => {
        const productCategory = row['Product Category'];
        const productName = row['Product Name'];

        if (!productCategory || !productName) {
            return { data: row, status: 'invalid' as const, error: 'Product Category and Product Name are required.' };
        }
        
        const exists = this.inwardService.categories().some(
          c =>
            c.productCategory.toLowerCase() === String(productCategory || '').trim().toLowerCase() &&
            c.productName.toLowerCase() === String(productName || '').trim().toLowerCase() &&
            c.productModel.toLowerCase() === String(row['Product Model'] || 'NA').trim().toLowerCase() &&
            c.size.toLowerCase() === String(row['Size'] || 'NA').trim().toLowerCase() &&
            c.seater.toLowerCase() === String(row['Seater'] || 'NA').trim().toLowerCase()
        );

        if (exists) {
            return { data: row, status: 'invalid' as const, error: 'This exact category combination already exists.' };
        }
      
        return { data: row, status: 'valid' as const };
    });
    this.categoryPreview.set(preview);
  }
  
  importValidCategories() {
    const validItems = this.categoryPreview().filter(item => item.status === 'valid').map(item => item.data);
    let successCount = 0;

    for (const row of validItems) {
      const newCategory = this.inwardService.addCategory({
        productCategory: row['Product Category'],
        productName: row['Product Name'],
        productModel: row['Product Model'] || '',
        size: row['Size'] || '',
        seater: String(row['Seater'] || ''),
        description: '',
        otherDetails: ''
      });
      if (newCategory) successCount++;
    }

    if (successCount > 0) {
      this.notificationService.showSuccess(`${successCount} categor(y/ies) imported successfully.`);
    }
    const errorCount = this.categoryPreview().length - successCount;
    if (errorCount > 0) {
      this.notificationService.showInfo(`${errorCount} item(s) were skipped due to errors.`);
    }
    this.closeCategoryBulkUploadModal();
  }
  
  downloadCategoryTemplate() {
    const templateData = [{
      'Product Category': 'Sofa',
      'Product Name': 'Loveseat',
      'Product Model': 'Modern',
      'Size': '2-Seater',
      'Seater': '2'
    }];
    this.exportService.exportAsExcelFile(templateData, 'category_upload_template');
  }
  
  // Generic File Handler
  private handleFileUpload(event: Event, type: 'supplier' | 'category') {
    const target = event.target as HTMLInputElement;
    if (!target.files || target.files.length === 0) return;

    const file = target.files[0];
    const reader = new FileReader();
    reader.onload = (e: any) => {
      try {
        const bstr = e.target.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws);
        
        if (type === 'supplier') {
          this.processAndPreviewSupplierData(data);
        } else {
          this.processAndPreviewCategoryData(data);
        }

      } catch (error) {
        this.notificationService.showError('Failed to read the Excel file.');
      }
    };
    reader.readAsBinaryString(file);
    target.value = ''; // Reset input
  }
}
