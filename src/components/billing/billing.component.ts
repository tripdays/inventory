import { ChangeDetectionStrategy, Component, inject, signal, computed, output, OnDestroy, effect, WritableSignal } from '@angular/core';
import { CommonModule, DatePipe, formatCurrency, formatNumber } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { AuthService } from '../../services/auth.service';
import { EstimateService } from '../../services/estimate.service';
import { GstSalesService } from '../../services/gst-sales.service';
import { Estimate, EstimateItem, PaymentMethod } from '../../models/estimate.model';
import { GstSale } from '../../models/gst-sale.model';
import { BackHandlerService, BackHandler } from '../../services/back-handler.service';

@Component({
  selector: 'app-billing', // This selector is kept for simplicity, but the component is now GST Sales
  standalone: true,
  imports: [CommonModule, DatePipe, ReactiveFormsModule],
  templateUrl: './billing.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillingComponent implements OnDestroy {
  authService = inject(AuthService);
  estimateService = inject(EstimateService);
  gstSalesService = inject(GstSalesService);
  private backHandlerService = inject(BackHandlerService);
  private fb = inject(FormBuilder);

  activeTab = signal<'create' | 'reports'>('create');
  
  // Modals and selections
  showCreateInvoiceModal = signal(false);
  showViewInvoiceModal = signal(false);
  selectedEstimate = signal<Estimate | null>(null);
  selectedInvoice = signal<GstSale | null>(null);
  itemsWithGst = signal<{ item: EstimateItem; gstRate: number }[]>([]);
  applyIgst = signal(false);
  paymentMethods: PaymentMethod[] = ['UPI', 'Cash', 'Card', 'Net Banking', 'To Pay'];

  // New signals for reversal modal
  showReverseConfirmModal = signal(false);
  invoiceToReverse = signal<GstSale | null>(null);
  reversalReason = signal('');

  // New signals for cancellation modal
  showCancelConfirmModal = signal(false);
  estimateToCancel = signal<Estimate | null>(null);
  cancellationReason = signal('');

  // Fix: Use WritableSignal<boolean> as the type for the map key instead of `signal<boolean>`.
  private modalHandlers = new Map<WritableSignal<boolean>, BackHandler>();

  // Form for balance payment
  balancePaymentForm = this.fb.group({
    receivedPayment: [null as number | null, [Validators.required, Validators.min(0)]],
    balancePaymentMethod: ['Cash' as PaymentMethod, Validators.required]
  });

  constructor() {
    this.setupModalBackHandlers();
  }

  ngOnDestroy(): void {
    this.modalHandlers.forEach(handler => this.backHandlerService.remove(handler));
  }

  private setupModalBackHandlers() {
    this.createModalHandler(this.showCreateInvoiceModal, () => this.closeCreateInvoiceModal());
    this.createModalHandler(this.showViewInvoiceModal, () => this.closeViewInvoiceModal());
    this.createModalHandler(this.showReverseConfirmModal, () => this.closeReverseConfirmModal());
    this.createModalHandler(this.showCancelConfirmModal, () => this.closeCancelConfirmModal());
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

  // Data signals
  estimatesToInvoice = computed(() => 
    this.estimateService.estimates().filter(e => e.status === 'Pending Billing')
  );
  
  invoiceReports = this.gstSalesService.gstSales;

  balanceDue = computed(() => this.selectedEstimate()?.balanceAmount ?? 0);

  isDeliveryDateDue(dateString?: string): boolean {
    if (!dateString) {
      return false;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0); // Set to start of today
    const deliveryDate = new Date(dateString);
    deliveryDate.setHours(0, 0, 0, 0); // Set to start of delivery date
    return deliveryDate <= today;
  }

  getDeliveryDateInfo(dateString: string | undefined): { class: string; label: string } {
    if (!dateString) return { class: '', label: '' };
    const date = new Date(dateString);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    date.setHours(0, 0, 0, 0);

    const diffTime = date.getTime() - today.getTime();
    
    if (diffTime < 0) {
      return { class: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300', label: 'Overdue' };
    }
    if (diffTime === 0) {
      return { class: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300', label: 'Today' };
    }
    return { class: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300', label: '' };
  }

  // Invoice Creation Flow
  openCreateInvoiceModal(estimate: Estimate) {
    if (!estimate.customer) {
        alert('GST Invoices can only be generated for registered customers.');
        return;
    }
    this.selectedEstimate.set(estimate);

    // Dynamically set validator for exact balance match
    const balanceDue = estimate.balanceAmount ?? 0;
    const receivedPaymentControl = this.balancePaymentForm.get('receivedPayment');
    receivedPaymentControl?.setValidators([
      Validators.required,
      (control: AbstractControl): ValidationErrors | null => {
        const receivedAmount = control.value;
        if (receivedAmount === null || receivedAmount === undefined) {
          return null; // Handled by 'required'
        }
        // Compare with 2 decimal places to handle floating point issues
        return parseFloat(receivedAmount).toFixed(2) === balanceDue.toFixed(2)
          ? null
          : { mismatch: true, expected: balanceDue };
      }
    ]);
    
    this.balancePaymentForm.reset({ 
      receivedPayment: null,
      balancePaymentMethod: 'Cash'
    });
    receivedPaymentControl?.updateValueAndValidity();
    
    // Initialize each item with the default GST rate
    const itemsForInvoice = estimate.items.map(item => ({
      item: item,
      gstRate: this.gstSalesService.gstRate()
    }));
    this.itemsWithGst.set(itemsForInvoice);

    // Default IGST to false. The user can enable it for inter-state sales.
    this.applyIgst.set(false);

    this.showCreateInvoiceModal.set(true);
  }

  updateItemGstRate(materialNo: string, event: Event) {
    const input = event.target as HTMLInputElement;
    const rate = parseFloat(input.value) || 0;

    this.itemsWithGst.update(items => 
      items.map(i => 
        i.item.materialNo === materialNo ? { ...i, gstRate: rate } : i
      )
    );
  }

  closeCreateInvoiceModal() {
    this.showCreateInvoiceModal.set(false);
    this.selectedEstimate.set(null);
    this.itemsWithGst.set([]);
    // Clear custom validators
    const receivedPaymentControl = this.balancePaymentForm.get('receivedPayment');
    receivedPaymentControl?.setValidators([Validators.required, Validators.min(0)]);
    receivedPaymentControl?.updateValueAndValidity();
  }

  confirmInvoiceCreation() {
    if (!this.selectedEstimate() || this.balancePaymentForm.invalid) {
      // Mark fields as touched to show validation errors
      this.balancePaymentForm.markAllAsTouched();
      return;
    }
    
    const itemGstRates = this.itemsWithGst().map(i => ({
      materialNo: i.item.materialNo,
      gstRate: i.gstRate
    }));

    const balanceInfo = {
        amount: this.balancePaymentForm.value.receivedPayment!,
        method: this.balancePaymentForm.value.balancePaymentMethod!,
    };

    const success = this.gstSalesService.createGstInvoice(
      this.selectedEstimate()!, 
      itemGstRates,
      this.applyIgst(),
      balanceInfo
    );

    if (success) {
      this.closeCreateInvoiceModal();
    }
  }

  // Invoice Reporting Flow
  viewInvoice(invoice: GstSale) {
    this.selectedInvoice.set(invoice);
    this.showViewInvoiceModal.set(true);
  }

  closeViewInvoiceModal() {
    this.showViewInvoiceModal.set(false);
    this.selectedInvoice.set(null);
  }

  // Invoice Reversal Flow
  promptReverseInvoice(invoice: GstSale) {
    this.invoiceToReverse.set(invoice);
    this.reversalReason.set(''); // Reset reason
    this.showReverseConfirmModal.set(true);
  }

  closeReverseConfirmModal() {
    this.showReverseConfirmModal.set(false);
    this.invoiceToReverse.set(null);
  }

  confirmReverseInvoice() {
    const invoice = this.invoiceToReverse();
    const reason = this.reversalReason().trim();
    if (!invoice || !reason) {
      alert('Please provide a reason for the reversal.');
      return;
    }

    const success = this.gstSalesService.reverseGstInvoice(invoice.id, reason);
    if (success) {
      alert(`GST Invoice ${invoice.id} has been reversed.\n\nThe original estimate (${invoice.estimateId}) is now back in the Estimate Reports tab with a 'Draft' status.`);
      this.closeReverseConfirmModal();
    }
    // Error alerts are handled in the service layers
  }

  // Pending Billing Cancellation Flow
  promptCancelPendingBilling(estimate: Estimate) {
    this.estimateToCancel.set(estimate);
    this.cancellationReason.set('');
    this.showCancelConfirmModal.set(true);
  }

  closeCancelConfirmModal() {
    this.showCancelConfirmModal.set(false);
    this.estimateToCancel.set(null);
  }

  confirmCancelPendingBilling() {
    const estimate = this.estimateToCancel();
    const reason = this.cancellationReason().trim();
    if (!estimate || !reason) {
      alert('Please provide a reason for the cancellation.');
      return;
    }

    const success = this.estimateService.cancelPendingBilling(estimate.id, reason);
    if (success) {
      alert(`Estimate ${estimate.id} has been cancelled and returned to drafts.`);
      this.closeCancelConfirmModal();
    }
  }

  printInvoice(invoice: GstSale) {
    const formattedDate = new Date(invoice.billedOn).toLocaleString();

    const itemsHtml = invoice.items.map((item, index) => `
      <tr class="border-t">
        <td class="p-2 align-top">${index + 1}</td>
        <td class="p-2 align-top">
          <p class="font-semibold">${item.productName} (${item.materialNo})</p>
          <p class="text-xs text-gray-500">${item.productCategory} / ${item.productModel}</p>
          <p class="text-xs text-gray-500">Size: ${item.size} / Seater: ${item.seater}</p>
        </td>
        <td class="p-2 align-top text-center">${item.quantityToSell}</td>
        <td class="p-2 align-top text-right">${formatCurrency(item.priceBeforeGst, 'en-IN', '₹')}</td>
        <td class="p-2 align-top text-center">${item.gstRate}%</td>
        <td class="p-2 align-top text-right font-semibold">${formatCurrency(item.finalPrice * (item.quantityToSell ?? 0), 'en-IN', '₹')}</td>
      </tr>
    `).join('');

    const customerHtml = invoice.customer ? `
      <h3 class="font-semibold text-gray-800">Bill To:</h3>
      <p class="font-bold">${invoice.customer.name}</p>
      <p>${invoice.customer.address}</p>
      <p>Contact: ${invoice.customer.contactNo}</p>
    ` : '<p>Walk-in Customer</p>';
    
    const taxBreakdownHtml = invoice.isIgstSale
      ? `<div class="flex justify-between"><span>IGST:</span> <span>${formatCurrency(invoice.igst, 'en-IN', '₹')}</span></div>`
      : `<div class="flex justify-between"><span>CGST:</span> <span>${formatCurrency(invoice.cgst, 'en-IN', '₹')}</span></div>
         <div class="flex justify-between"><span>SGST:</span> <span>${formatCurrency(invoice.sgst, 'en-IN', '₹')}</span></div>`;

    const printContent = `
      <html>
        <head>
          <title>Invoice ${invoice.id}</title>
          <script src="https://cdn.tailwindcss.com"><\/script>
          <style>
            @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
            .print-container { max-width: 800px; margin: auto; }
          </style>
        </head>
        <body class="bg-white">
          <div class="print-container p-8 font-sans">
            <header class="flex justify-between items-start border-b pb-4 mb-4">
              <div>
                <h1 class="text-3xl font-bold text-indigo-600">InvPro</h1>
                <p class="text-gray-500">123 Business Rd, Commerce City, Maharashtra</p>
                <p class="text-gray-500">GSTIN: 27AAAAA0000A1Z5</p>
              </div>
              <div class="text-right">
                <h2 class="text-3xl font-bold uppercase text-gray-800">Tax Invoice</h2>
                <p><strong>Invoice No:</strong> ${invoice.id}</p>
                <p><strong>Date:</strong> ${formattedDate}</p>
                <p><strong>Reference No:</strong> ${invoice.estimateId}</p>
              </div>
            </header>

            <section class="mb-8">${customerHtml}</section>

            <main>
              <table class="w-full text-sm">
                <thead class="bg-gray-100">
                  <tr>
                    <th class="p-2 text-left font-semibold">#</th>
                    <th class="p-2 text-left font-semibold">Product Details</th>
                    <th class="p-2 text-center font-semibold">Qty</th>
                    <th class="p-2 text-right font-semibold">Price (excl. tax)</th>
                    <th class="p-2 text-center font-semibold">GST Rate</th>
                    <th class="p-2 text-right font-semibold">Final Price</th>
                  </tr>
                </thead>
                <tbody>${itemsHtml}</tbody>
              </table>
            </main>

            <footer class="mt-8">
                <div class="flex justify-end">
                    <div class="w-full max-w-sm space-y-2 text-sm">
                         <div class="flex justify-between"><span>Taxable Amount:</span> <span>${formatCurrency(invoice.taxableAmount, 'en-IN', '₹')}</span></div>
                         ${taxBreakdownHtml}
                         <div class="flex justify-between font-bold text-lg border-t-2 mt-2 pt-2"><span>Grand Total:</span> <span>${formatCurrency(invoice.grandTotal, 'en-IN', '₹')}</span></div>
                    </div>
                </div>
                <div class="text-center text-xs text-gray-500 mt-8 border-t pt-4">
                    <p>Thank you for your business!</p>
                </div>
            </footer>
          </div>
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