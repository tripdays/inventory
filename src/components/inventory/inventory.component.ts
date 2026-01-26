import { ChangeDetectionStrategy, Component, inject, signal, effect, ElementRef, viewChild, OnDestroy } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormArray, FormControl } from '@angular/forms';
import { InwardService } from '../../services/inward.service';
import { AuthService } from '../../services/auth.service';
import { ExportService } from '../../services/export.service';
import { CycleCountHistory, CycleCountItem, Remark, InventorySubmenu } from '../../models/inventory.model';
import { StockItem } from '../../models/inward.model';
import { UiService } from '../../services/ui.service';
import { BackHandlerService, BackHandler } from '../../services/back-handler.service';

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, DatePipe],
  templateUrl: './inventory.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryComponent implements OnDestroy {
  inwardService = inject(InwardService);
  authService = inject(AuthService);
  private exportService = inject(ExportService);
  private fb = inject(FormBuilder);
  private uiService = inject(UiService);
  private backHandlerService = inject(BackHandlerService);

  activeTab = signal<InventorySubmenu>('details');
  activeReportTab = signal<'overall' | 'cycleHistory'>('overall');

  // Cycle Count
  cycleCountItems = signal<CycleCountItem[]>([]);
  scanInput = signal<string>('');
  currentDate = new Date();
  
  private componentBackHandler!: BackHandler;
  
  // A reference to the input field for a scanned item to focus it
  private allActualQuantityInputs: ElementRef<HTMLInputElement>[] = [];

  constructor() {
    this.initializeActiveTab();
    // Initialize cycle count items when the component is created
    this.resetCycleCount();

    // Effect to react to changes in stock items and reset the cycle count form
    effect(() => {
        this.inwardService.stockItems(); // dependency
        this.resetCycleCount();
    });
    
    this.setupComponentBackHandler();
  }

  ngOnDestroy(): void {
    this.backHandlerService.remove(this.componentBackHandler);
  }

  private setupComponentBackHandler() {
    this.componentBackHandler = async () => {
      const hasUnsavedCount = this.cycleCountItems().some(item => item.actualQuantity !== null);

      if (this.activeTab() === 'cycleCount' && hasUnsavedCount) {
        const confirmed = await this.uiService.confirm(
          'Discard Count?',
          'You have an in-progress cycle count. Are you sure you want to go back and discard it?',
          { confirmButtonText: 'Discard', confirmButtonClass: 'bg-red-600 hover:bg-red-700' }
        );

        if (confirmed) {
          this.resetCycleCount();
          return false; // Allow back navigation
        } else {
          return true; // Prevent back navigation
        }
      }
      return false; // No unsaved work
    };
    this.backHandlerService.push(this.componentBackHandler);
  }

  private initializeActiveTab() {
    const permittedSubmenus: InventorySubmenu[] = [];
    if (this.authService.hasSubmenuAccess('inventory', 'details')) permittedSubmenus.push('details');
    if (this.authService.hasSubmenuAccess('inventory', 'cycleCount')) permittedSubmenus.push('cycleCount');
    if (this.authService.hasSubmenuAccess('inventory', 'reports')) permittedSubmenus.push('reports');

    if (permittedSubmenus.length > 0) {
      this.activeTab.set(permittedSubmenus[0]);
    }
  }
  
  resetCycleCount(): void {
    const stockItems = this.inwardService.stockItems();
    const cycleItems: CycleCountItem[] = stockItems.map(item => ({
      ...item,
      actualQuantity: null,
      remarks: '',
    }));
    this.cycleCountItems.set(cycleItems);
  }

  updateRemarks(item: CycleCountItem, event: Event): void {
    const input = event.target as HTMLInputElement;
    const actualQuantity = input.value === '' ? null : Number(input.value);
    
    item.actualQuantity = actualQuantity;

    let remark: Remark = '';
    if (actualQuantity !== null) {
        if (item.quantity === actualQuantity) {
            remark = 'Matched';
        } else if (item.quantity < actualQuantity) {
            remark = 'Excess';
        } else {
            remark = 'Shortage';
        }
    }
    item.remarks = remark;
  }

  handleScan(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      const materialNo = this.scanInput().trim().toLowerCase();
      if (!materialNo) return;

      const foundIndex = this.cycleCountItems().findIndex(
        item => item.materialNo.toLowerCase() === materialNo
      );

      if (foundIndex > -1) {
        // Find the corresponding input element and focus it
        const inputId = `actual-qty-${foundIndex}`;
        const inputElement = document.getElementById(inputId) as HTMLInputElement;
        if (inputElement) {
          inputElement.focus();
          inputElement.select();
        }
      } else {
        alert('Material No not found.');
      }
      this.scanInput.set('');
    }
  }

  completeCycleCount(): void {
    if (confirm('Are you sure you want to complete this cycle count? This will create a permanent record.')) {
        const countedItems = this.cycleCountItems().filter(item => item.actualQuantity !== null);
        
        if (countedItems.length === 0) {
            alert('No items have been counted.');
            return;
        }

        const historyRecords: Omit<CycleCountHistory, 'id'>[] = countedItems.map(item => ({
            userFullName: this.authService.currentUser()?.fullName ?? 'Unknown',
            date: new Date().toISOString(),
            materialNo: item.materialNo,
            productName: item.productName,
            systemQuantity: item.quantity,
            actualQuantity: item.actualQuantity!,
            method: 'Manual' // Simplified for now
        }));
        
        this.inwardService.addCycleCountHistory(historyRecords);
        alert('Cycle count has been recorded successfully.');
        this.resetCycleCount();
    }
  }

  exportCycleCount(): void {
    const dataToExport = this.cycleCountItems().map(item => ({
        materialNo: item.materialNo,
        productName: item.productName,
        category: item.productCategory,
        supplier: item.supplierName,
        physicalQuantity: item.quantity,
        actualQuantity: item.actualQuantity ?? 'N/A',
        remarks: item.remarks || 'Not Counted'
    }));
    const headers = ['materialNo', 'productName', 'category', 'supplier', 'physicalQuantity', 'actualQuantity', 'remarks'];
    this.exportService.exportToCSV(dataToExport, 'cycle_count_report', headers);
  }

  exportOverallStock(): void {
    const dataToExport = this.inwardService.stockItems().map(item => ({
      materialNo: item.materialNo,
      productName: item.productName,
      category: item.productCategory,
      supplier: item.supplierName,
      price: item.price,
      totalQuantity: item.quantity
    }));
     const headers = ['materialNo', 'productName', 'category', 'supplier', 'price', 'totalQuantity'];
    this.exportService.exportToCSV(dataToExport, 'overall_stock_report', headers);
  }

  exportCycleHistory(): void {
      const dataToExport = this.inwardService.cycleCountHistory().map(item => ({
        'Date & Time': new Date(item.date).toLocaleString(),
        'User': item.userFullName,
        'Material No': item.materialNo,
        'Product Name': item.productName,
        'System Qty': item.systemQuantity,
        'Actual Qty': item.actualQuantity,
        'Method': item.method
      }));
      const headers = ['Date & Time', 'User', 'Material No', 'Product Name', 'System Qty', 'Actual Qty', 'Method'];
      this.exportService.exportToCSV(dataToExport, 'cycle_count_history', headers);
  }
}