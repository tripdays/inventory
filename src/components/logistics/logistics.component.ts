import { ChangeDetectionStrategy, Component, inject, signal, computed, OnDestroy, effect, WritableSignal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { EstimateService } from '../../services/estimate.service';
import { AuthService } from '../../services/auth.service';
import { Estimate, DeliveryStatus } from '../../models/estimate.model';
import { NotificationService } from '../../services/notification.service';
import { GstSalesService } from '../../services/gst-sales.service';
import { BackHandlerService, BackHandler } from '../../services/back-handler.service';

@Component({
  selector: 'app-logistics',
  standalone: true,
  imports: [CommonModule, DatePipe],
  templateUrl: './logistics.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogisticsComponent implements OnDestroy {
  estimateService = inject(EstimateService);
  authService = inject(AuthService);
  notificationService = inject(NotificationService);
  gstSalesService = inject(GstSalesService);
  private backHandlerService = inject(BackHandlerService);

  activeTab = signal<'pending' | 'completed'>('pending');
  showChallanModal = signal(false);
  selectedDelivery = signal<(Estimate & { invoiceId?: string}) | null>(null);
  searchTerm = signal('');

  // Reversal state
  showReverseModal = signal(false);
  deliveryToReverse = signal<(Estimate & { invoiceId?: string}) | null>(null);
  reversalReason = signal('');

  // Fix: Use WritableSignal<boolean> as the type for the map key instead of `signal<boolean>`.
  private modalHandlers = new Map<WritableSignal<boolean>, BackHandler>();

  allStatuses: DeliveryStatus[] = ['Pending', 'Out for Delivery', 'Delivered', 'Cancelled'];

  constructor() {
    this.setupModalBackHandlers();
  }

  ngOnDestroy(): void {
    this.modalHandlers.forEach(handler => this.backHandlerService.remove(handler));
  }

  private setupModalBackHandlers() {
    this.createModalHandler(this.showChallanModal, () => this.closeChallanModal());
    this.createModalHandler(this.showReverseModal, () => this.closeReverseModal());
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

  private deliveries = computed(() => {
    const estimates = this.estimateService.estimates().filter(e => e.finalizedOn);
    const sales = this.gstSalesService.gstSales();

    return estimates.map(estimate => {
        const sale = sales.find(s => s.estimateId === estimate.id);
        return {
            ...estimate,
            invoiceId: sale?.id
        };
    }).sort((a, b) => new Date(a.deliveryDate!).getTime() - new Date(b.deliveryDate!).getTime())
  });

  pendingDeliveries = computed(() => {
    const search = this.searchTerm().toLowerCase();
    const allPending = this.deliveries().filter(d => d.deliveryStatus === 'Pending' || d.deliveryStatus === 'Out for Delivery');
    
    if (!search) {
      return allPending;
    }

    return allPending.filter(d => 
      d.customer?.name.toLowerCase().includes(search) ||
      (d.invoiceId ?? d.id).toLowerCase().includes(search)
    );
  });

  completedDeliveries = computed(() =>
    this.deliveries().filter(d => d.deliveryStatus === 'Delivered' || d.deliveryStatus === 'Cancelled')
  );
  
  getStatusColor(status: DeliveryStatus | undefined): string {
    switch (status) {
      case 'Pending': return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300';
      case 'Out for Delivery': return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300';
      case 'Delivered': return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300';
      case 'Cancelled': return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300';
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300';
    }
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

  updateStatus(estimate: Estimate, event: Event) {
    if (!this.authService.hasScreenActionPermission('logistics', 'edit')) {
      this.notificationService.showError("You don't have permission to edit the status.");
      // Reset dropdown to original value
      (event.target as HTMLSelectElement).value = estimate.deliveryStatus!;
      return;
    }
    const newStatus = (event.target as HTMLSelectElement).value as DeliveryStatus;
    this.estimateService.updateDeliveryStatus(estimate.id, newStatus);
    this.notificationService.showSuccess(`Delivery ${estimate.id} status updated to ${newStatus}.`);
  }
  
  updateLogisticsDetail(estimateId: string, field: 'eWayBillNo' | 'vehicleType' | 'freightAmount', event: Event) {
    if (!this.authService.hasScreenActionPermission('logistics', 'edit')) {
      this.notificationService.showError("You don't have permission to edit details.");
      const originalEstimate = this.estimateService.estimates().find(e => e.id === estimateId);
      if (originalEstimate) {
        (event.target as HTMLInputElement).value = (originalEstimate as any)[field] || '';
      }
      return;
    }
    
    const value = (event.target as HTMLInputElement).value;
    const details: Partial<Pick<Estimate, 'eWayBillNo' | 'vehicleType' | 'freightAmount'>> = {};

    if (field === 'freightAmount') {
      const amount = parseFloat(value);
      details.freightAmount = isNaN(amount) ? undefined : amount;
    } else if (field === 'eWayBillNo') {
      details.eWayBillNo = value || undefined;
    } else { // vehicleType
      details.vehicleType = value || undefined;
    }

    this.estimateService.updateLogisticsDetails(estimateId, details);
    this.notificationService.showSuccess(`Updated ${field.replace('Amount', '').replace('No', ' No.')}.`);
  }

  openChallanModal(delivery: Estimate & { invoiceId?: string}) {
    this.selectedDelivery.set(delivery);
    this.showChallanModal.set(true);
  }

  closeChallanModal() {
    this.showChallanModal.set(false);
    this.selectedDelivery.set(null);
  }

  // --- Reversal Logic ---
  promptReverseDelivery(delivery: Estimate & { invoiceId?: string }) {
    this.deliveryToReverse.set(delivery);
    this.reversalReason.set('');
    this.showReverseModal.set(true);
  }

  closeReverseModal() {
    this.showReverseModal.set(false);
    this.deliveryToReverse.set(null);
  }

  confirmReverse() {
    const delivery = this.deliveryToReverse();
    const reason = this.reversalReason().trim();
    
    if (!delivery || !reason) {
      this.notificationService.showError("A reason is required for the reversal.");
      return;
    }

    let success = false;
    if (delivery.invoiceId) {
      // Case 1: Delivery has a GST Invoice. Reverse the invoice.
      success = this.gstSalesService.reverseGstInvoice(delivery.invoiceId, reason);
      if (success) {
        this.notificationService.showSuccess(`Delivery for invoice ${delivery.invoiceId} has been reversed.`);
      }
    } else if (delivery.status === 'Pending Billing') {
      // Case 2: No invoice, but it's a pending bill. Cancel the pending bill.
      success = this.estimateService.cancelPendingBilling(delivery.id, reason);
       if (success) {
        this.notificationService.showSuccess(`Delivery for estimate ${delivery.id} has been reversed and returned to drafts.`);
      }
    } else {
        // Fallback case, should not happen often.
        this.notificationService.showError("This delivery cannot be reversed as it is not associated with an invoice or a pending bill.");
        this.closeReverseModal();
        return;
    }

    if (success) {
      this.closeReverseModal();
    }
    // Errors are handled by the services and shown as alerts.
  }
  
  printChallan() {
    const printContent = document.getElementById('challan-print-area');
    if (printContent) {
      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(`
          <html>
            <head>
              <title>Delivery Challan</title>
              <script src="https://cdn.tailwindcss.com"><\/script>
               <style> @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } } </style>
            </head>
            <body>${printContent.innerHTML}</body>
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
}