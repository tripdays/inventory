import { ChangeDetectionStrategy, Component, inject, signal, computed } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { ReactiveFormsModule, FormBuilder } from '@angular/forms';
import { InwardService } from '../../services/inward.service';
import { EstimateService } from '../../services/estimate.service';
import { GstSalesService } from '../../services/gst-sales.service';
import { CustomerService } from '../../services/customer.service';
import { ExportService } from '../../services/export.service';
import { Estimate, PaymentMethod } from '../../models/estimate.model';

type ReportCategory = 'stock' | 'estimate' | 'gst' | 'cycleCount' | 'payment' | 'logistics' | 'logisticsReversals' | 'customers' | 'suppliers';

interface PaymentRecord {
  date: string;
  referenceId: string;
  customerName: string;
  paymentType: 'Advance' | 'Balance';
  amount: number;
  method: PaymentMethod;
  handledBy: string;
}

interface LogisticsReportRecord {
    deliveryDate: string;
    invoiceId: string; // From GstSale
    customerName: string;
    eWayBillNo?: string;
    vehicleType?: string;
    freightAmount?: number;
    billedBy: string;
}

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, DatePipe],
  templateUrl: './reports.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportsComponent {
  inwardService = inject(InwardService);
  estimateService = inject(EstimateService);
  gstSalesService = inject(GstSalesService);
  customerService = inject(CustomerService);
  exportService = inject(ExportService);
  // Fix: Explicitly type the injected FormBuilder to resolve a type inference issue.
  private fb: FormBuilder = inject(FormBuilder);

  activeCategory = signal<ReportCategory>('payment');

  dateFilterForm = this.fb.group({
    startDate: [''],
    endDate: [''],
  });

  private dateFilteredData = computed(() => {
    const { startDate, endDate } = this.dateFilterForm.value;
    const start = startDate ? new Date(startDate).getTime() : 0;
    // Set end of day for endDate to include all items on that day
    const end = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : Infinity;

    const filterByDate = (dateStr: string) => {
        if (!dateStr) return false;
        const itemDate = new Date(dateStr).getTime();
        return itemDate >= start && itemDate <= end;
    };
    
    // Payment Report Data
     const advancePayments: PaymentRecord[] = this.estimateService.estimates()
      .filter(e => e.advanceAmount && e.advanceAmount > 0 && e.finalizedOn && filterByDate(e.finalizedOn))
      .map(e => ({
        date: e.finalizedOn!,
        referenceId: e.id,
        customerName: e.customer?.name ?? 'Walk-in',
        paymentType: 'Advance',
        amount: e.advanceAmount!,
        method: e.advancePaymentMethod!,
        handledBy: e.finalizedBy!
      }));

    const balancePayments: PaymentRecord[] = this.gstSalesService.gstSales()
      .filter(s => s.balanceAmountPaid && s.balanceAmountPaid > 0 && filterByDate(s.billedOn))
      .map(s => ({
        date: s.billedOn,
        referenceId: s.id,
        customerName: s.customer?.name ?? 'Walk-in',
        paymentType: 'Balance',
        amount: s.balanceAmountPaid!,
        method: s.balancePaymentMethod!,
        handledBy: s.billedBy
      }));

    // Logistics Report Data
    const billedSales = this.gstSalesService.gstSales().filter(s => filterByDate(s.billedOn));
    const deliveredEstimates = this.estimateService.estimates()
        .filter(e => e.deliveryStatus === 'Delivered' && billedSales.some(s => s.estimateId === e.id));
    
    const logisticsRecords: LogisticsReportRecord[] = deliveredEstimates.map(est => {
        const correspondingSale = billedSales.find(s => s.estimateId === est.id)!;
        return {
            deliveryDate: est.deliveryDate!,
            invoiceId: correspondingSale.id,
            customerName: est.customer?.name ?? 'N/A',
            eWayBillNo: est.eWayBillNo,
            vehicleType: est.vehicleType,
            freightAmount: est.freightAmount,
            billedBy: correspondingSale.billedBy
        };
    });

    return {
        stockIn: this.inwardService.stockItems().filter(i => filterByDate(i.createdDate)),
        stockDeleted: this.inwardService.deletedStockItemsLog().filter(l => filterByDate(l.deletedOn)),
        stockReversed: this.inwardService.reversedStockItemsLog().filter(l => filterByDate(l.reversedOn)),
        stockCategoryDeleted: this.inwardService.deletedCategoriesLog().filter(l => filterByDate(l.deletedOn)),
        stockSupplierDeleted: this.inwardService.deletedSuppliersLog().filter(l => filterByDate(l.deletedOn)),
        estimates: this.estimateService.estimates().filter(e => filterByDate(e.createdOn)),
        estimatesDeleted: this.estimateService.deletedEstimatesLog().filter(l => filterByDate(l.deletedOn)),
        estimatesReversed: this.estimateService.reversedEstimatesLog().filter(l => filterByDate(l.reversedOn)),
        gstSales: billedSales,
        gstSalesReversed: this.gstSalesService.reversedInvoicesLog().filter(l => filterByDate(l.reversedOn)),
        cycleCountHistory: this.inwardService.cycleCountHistory().filter(h => filterByDate(h.date)),
        payments: [...advancePayments, ...balancePayments].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
        logistics: logisticsRecords.sort((a,b) => new Date(b.deliveryDate).getTime() - new Date(a.deliveryDate).getTime()),
    };
  });
  
  // Expose computed signals for the template
  stockInReport = computed(() => this.dateFilteredData().stockIn);
  stockDeletedReport = computed(() => this.dateFilteredData().stockDeleted);
  stockReversedReport = computed(() => this.dateFilteredData().stockReversed);
  stockCategoryDeletedReport = computed(() => this.dateFilteredData().stockCategoryDeleted);
  stockSupplierDeletedReport = computed(() => this.dateFilteredData().stockSupplierDeleted);
  estimateReport = computed(() => this.dateFilteredData().estimates);
  estimateDeletedReport = computed(() => this.dateFilteredData().estimatesDeleted);
  estimateReversedReport = computed(() => this.dateFilteredData().estimatesReversed);
  gstSalesReport = computed(() => this.dateFilteredData().gstSales);
  gstSalesReversedReport = computed(() => this.dateFilteredData().gstSalesReversed);
  cycleCountHistoryReport = computed(() => this.dateFilteredData().cycleCountHistory);
  paymentReport = computed(() => this.dateFilteredData().payments);
  logisticsReport = computed(() => this.dateFilteredData().logistics);
  
  // New Reports
  logisticsReversalReport = computed(() => this.dateFilteredData().estimatesReversed);
  customerReport = this.customerService.customers;
  supplierReport = this.inwardService.suppliers;

  // Summary Cards
  gstReportSummary = computed(() => {
    const sales = this.gstSalesReport();
    return {
      totalSales: sales.reduce((acc, sale) => acc + sale.grandTotal, 0),
      totalTaxable: sales.reduce((acc, sale) => acc + sale.taxableAmount, 0),
      totalGst: sales.reduce((acc, sale) => acc + sale.totalGst, 0),
      count: sales.length
    };
  });

  paymentReportSummary = computed(() => {
    const payments = this.paymentReport();
    return {
      totalAdvance: payments.filter(p => p.paymentType === 'Advance').reduce((acc, p) => acc + p.amount, 0),
      totalBalance: payments.filter(p => p.paymentType === 'Balance').reduce((acc, p) => acc + p.amount, 0),
      totalPayments: payments.reduce((acc, p) => acc + p.amount, 0),
      count: payments.length
    };
  });
  
  logisticsReportSummary = computed(() => {
      const report = this.logisticsReport();
      return {
          totalDeliveries: report.length,
          totalFreight: report.reduce((acc, item) => acc + (item.freightAmount || 0), 0)
      };
  });

  setDateRange(period: 'today' | 'month' | '3month' | '6month' | '9month' | 'year') {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let startDate = new Date(today);
    const endDate = new Date();
    endDate.setHours(23, 59, 59, 999);

    switch (period) {
      case 'today':
        break;
      case 'month':
        startDate.setDate(1);
        break;
      case '3month':
        startDate.setMonth(today.getMonth() - 3);
        break;
      case '6month':
        startDate.setMonth(today.getMonth() - 6);
        break;
      case '9month':
         startDate.setMonth(today.getMonth() - 9);
        break;
      case 'year':
        startDate.setMonth(0);
        startDate.setDate(1);
        break;
    }
    
    this.dateFilterForm.setValue({
        startDate: this.formatDateForInput(startDate),
        endDate: this.formatDateForInput(endDate),
    });
  }

  clearDates() {
    this.dateFilterForm.reset();
  }

  private formatDateForInput(date: Date): string {
    return date.toISOString().split('T')[0];
  }

  // --- EXPORT METHODS ---
  exportStockInReport() {
    this.exportService.exportToCSV(this.stockInReport(), 'stock_in_report');
  }

  exportStockDeletedReport() {
    const data = this.stockDeletedReport().map(l => ({...l.item, deletedBy: l.deletedBy, deletedOn: l.deletedOn}));
    this.exportService.exportToCSV(data, 'stock_deleted_report');
  }
  
  exportStockReversedReport() {
    const data = this.stockReversedReport().map(l => ({...l.item, reversedBy: l.reversedBy, reversedOn: l.reversedOn, reason: l.reason}));
    this.exportService.exportToCSV(data, 'stock_reversed_report');
  }

  exportCategoryDeletedReport() {
    const data = this.stockCategoryDeletedReport().map(l => ({...l.item, deletedBy: l.deletedBy, deletedOn: l.deletedOn}));
    this.exportService.exportToCSV(data, 'category_deleted_report');
  }

  exportSupplierDeletedReport() {
    const data = this.stockSupplierDeletedReport().map(l => ({...l.item, deletedBy: l.deletedBy, deletedOn: l.deletedOn}));
    this.exportService.exportToCSV(data, 'supplier_deleted_report');
  }

  exportEstimateReport() {
    this.exportService.exportToCSV(this.estimateReport(), 'estimates_report');
  }

  exportEstimateDeletedReport() {
    const data = this.estimateDeletedReport().map(l => ({...l.item, deletedBy: l.deletedBy, deletedOn: l.deletedOn}));
    this.exportService.exportToCSV(data, 'estimates_deleted_report');
  }
  
  exportGstSalesReport() {
    this.exportService.exportToCSV(this.gstSalesReport(), 'gst_sales_report');
  }

  exportGstSalesReversedReport() {
    const data = this.gstSalesReversedReport().map(l => ({...l.item, reversedBy: l.reversedBy, reversedOn: l.reversedOn, reason: l.reason}));
    this.exportService.exportToCSV(data, 'gst_reversals_report');
  }

  exportCycleCountHistoryReport() {
    this.exportService.exportToCSV(this.cycleCountHistoryReport(), 'cycle_count_history');
  }

  exportPaymentReport() {
    const data = this.paymentReport().map(p => ({
        date: new Date(p.date).toLocaleString(),
        referenceId: p.referenceId,
        customerName: p.customerName,
        paymentType: p.paymentType,
        amount: p.amount,
        method: p.method,
        handledBy: p.handledBy
    }));
    const headers = ['date', 'referenceId', 'customerName', 'paymentType', 'amount', 'method', 'handledBy'];
    this.exportService.exportToCSV(data, 'payment_report', headers);
  }
  
  exportLogisticsReport() {
    this.exportService.exportToCSV(this.logisticsReport(), 'logistics_report');
  }
  
  exportLogisticsReversalReport() {
    const data = this.logisticsReversalReport().map(l => ({
        'Reversed On': new Date(l.reversedOn).toLocaleString(),
        'Reversed By': l.reversedBy,
        'Reason': l.reason,
        'Estimate No': l.item.id,
        'Customer': l.item.customer?.name ?? 'Walk-in',
        'Grand Total': l.item.grandTotal
    }));
    this.exportService.exportToCSV(data, 'logistics_reversals_report');
  }

  exportCustomerReport() {
    this.exportService.exportToCSV(this.customerReport(), 'customers_report');
  }

  exportSupplierReport() {
    this.exportService.exportToCSV(this.supplierReport(), 'suppliers_report');
  }
}