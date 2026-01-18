import { Injectable, signal, inject } from '@angular/core';
import { Estimate, DeliveryStatus } from '../models/estimate.model';
import { DeletionLog, ReversalLog } from '../models/report.model';
import { InwardService } from './inward.service';
import { AuthService } from './auth.service';

@Injectable({
  providedIn: 'root',
})
export class EstimateService {
  private inwardService = inject(InwardService);
  private authService = inject(AuthService);
  private estimatesSignal = signal<Estimate[]>([]);
  
  // Logs for reporting
  private deletedEstimatesLogSignal = signal<DeletionLog<Estimate>[]>([]);
  private reversedEstimatesLogSignal = signal<ReversalLog<Estimate>[]>([]);
  
  estimates = this.estimatesSignal.asReadonly();
  deletedEstimatesLog = this.deletedEstimatesLogSignal.asReadonly();
  reversedEstimatesLog = this.reversedEstimatesLogSignal.asReadonly();

  generateEstimateNo(): string {
    const prefix = 'EST-';
    const date = new Date();
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    
    const todayEstimates = this.estimates().filter(e => e.id.startsWith(`${prefix}${year}${month}${day}`)).length;
    const nextId = (todayEstimates + 1).toString().padStart(3, '0');

    return `${prefix}${year}${month}${day}-${nextId}`;
  }

  addEstimate(estimate: Estimate) {
    this.estimatesSignal.update(estimates => [...estimates, estimate]);
  }
  
  updateEstimate(updatedEstimate: Estimate) {
    this.estimatesSignal.update(estimates =>
      estimates.map(e => (e.id === updatedEstimate.id ? updatedEstimate : e))
    );
  }

  deleteEstimate(estimateId: string) {
    const estimateToDelete = this.estimates().find(e => e.id === estimateId);
    if (!estimateToDelete) {
        return; // Silently fail if not found, though this shouldn't happen in normal flow.
    }
     // Log the deletion
    const deletionRecord: DeletionLog<Estimate> = {
      item: estimateToDelete,
      deletedBy: this.authService.currentUser()?.fullName ?? 'Unknown',
      deletedOn: new Date().toISOString(),
    };
    this.deletedEstimatesLogSignal.update(log => [...log, deletionRecord]);

    this.estimatesSignal.update(estimates => estimates.filter(e => e.id !== estimateId));
  }

  moveToPendingBilling(estimateId: string) {
    this.estimatesSignal.update(estimates =>
      estimates.map(e =>
        e.id === estimateId ? { ...e, status: 'Pending Billing', deliveryStatus: 'Pending' } : e
      )
    );
  }
  
  updateDeliveryStatus(estimateId: string, status: DeliveryStatus) {
    this.estimatesSignal.update(estimates =>
      estimates.map(e => (e.id === estimateId ? { ...e, deliveryStatus: status } : e))
    );
  }
  
  updateLogisticsDetails(estimateId: string, details: Partial<Pick<Estimate, 'eWayBillNo' | 'vehicleType' | 'freightAmount'>>) {
    this.estimatesSignal.update(estimates =>
      estimates.map(e => (e.id === estimateId ? { ...e, ...details } : e))
    );
  }

  cancelPendingBilling(estimateId: string, reason: string): boolean {
    const estimate = this.estimates().find(e => e.id === estimateId);
    if (!estimate) {
      alert(`Error: Estimate with ID ${estimateId} not found.`);
      return false;
    }
    if (estimate.status !== 'Pending Billing') {
      alert(`Estimate ${estimateId} is not in a 'Pending Billing' state and cannot be cancelled here.`);
      return false;
    }

    const itemsToReturn = estimate.items.map(item => ({
      materialNo: item.materialNo,
      quantity: item.quantityToSell!,
    }));

    try {
      this.inwardService.returnStockItems(itemsToReturn);
      
      const cancellationUser = this.authService.currentUser()?.fullName ?? 'Unknown';
      const cancellationTimestamp = new Date().toISOString();

      // Log this as a reversal
      const reversalRecord: ReversalLog<Estimate> = {
        item: estimate,
        reversedBy: cancellationUser,
        reversedOn: cancellationTimestamp,
        reason: reason,
      };
      this.reversedEstimatesLogSignal.update(log => [...log, reversalRecord]);

      this.estimatesSignal.update(estimates =>
        estimates.map(e =>
          e.id === estimateId
            ? {
                ...e,
                status: 'Draft',
                remarks: `Pending invoice cancelled on ${new Date(cancellationTimestamp).toLocaleDateString()} by ${cancellationUser}. Reason: ${reason}. Stock returned.`,
                // Reset fields related to billing
                finalizedBy: undefined,
                finalizedOn: undefined,
                deliveryDate: undefined,
                advanceAmount: undefined,
                advancePaymentMethod: undefined,
                balanceAmount: undefined,
                deliveryStatus: undefined
              }
            : e
        )
      );
      return true;
    } catch (error: any) {
      alert(`Error cancelling pending invoice: ${error.message}`);
      return false;
    }
  }

  reverseBilledEstimate(estimateId: string, reason: string): boolean {
    const estimate = this.estimates().find(e => e.id === estimateId);
    if (!estimate) {
      alert(`Error: Estimate with ID ${estimateId} not found.`);
      return false;
    }
    if (estimate.status !== 'Billed') {
      alert(`Estimate ${estimateId} is not in a 'Billed' state and cannot be reversed.`);
      return false;
    }

    const itemsToReturn = estimate.items.map(item => ({
      materialNo: item.materialNo,
      quantity: item.quantityToSell!,
    }));

    try {
      this.inwardService.returnStockItems(itemsToReturn);
      
      const reversalUser = this.authService.currentUser()?.fullName ?? 'Unknown';
      const reversalTimestamp = new Date().toISOString();

      // Log the reversal
      const reversalRecord: ReversalLog<Estimate> = {
        item: estimate,
        reversedBy: reversalUser,
        reversedOn: reversalTimestamp,
        reason: reason,
      };
      this.reversedEstimatesLogSignal.update(log => [...log, reversalRecord]);

      this.estimatesSignal.update(estimates =>
        estimates.map(e =>
          e.id === estimateId
            ? {
                ...e,
                status: 'Draft',
                remarks: `Invoice reversed on ${new Date(reversalTimestamp).toLocaleDateString()} by ${reversalUser}. Reason: ${reason}. Stock returned to inventory.`,
                finalizedBy: undefined,
                finalizedOn: undefined,
                gstBilledBy: undefined,
                gstBilledOn: undefined,
                deliveryStatus: 'Cancelled'
              }
            : e
        )
      );
      return true;
    } catch (error: any) {
      alert(`Error reversing invoice: ${error.message}`);
      return false;
    }
  }
}