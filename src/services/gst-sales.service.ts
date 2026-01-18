import { Injectable, signal, inject } from '@angular/core';
import { GstSale, GstSaleItem } from '../models/gst-sale.model';
import { Estimate, PaymentMethod } from '../models/estimate.model';
import { ReversalLog } from '../models/report.model';
import { EstimateService } from './estimate.service';
import { AuthService } from './auth.service';
import { InwardService } from './inward.service';

@Injectable({
  providedIn: 'root',
})
export class GstSalesService {
  private estimateService = inject(EstimateService);
  private authService = inject(AuthService);
  private inwardService = inject(InwardService);

  private gstSalesSignal = signal<GstSale[]>([]);
  private reversedInvoicesLogSignal = signal<ReversalLog<GstSale>[]>([]);

  gstSales = this.gstSalesSignal.asReadonly();
  reversedInvoicesLog = this.reversedInvoicesLogSignal.asReadonly();

  // Configuration
  public readonly COMPANY_STATE = 'Maharashtra';
  gstRate = signal<number>(18);

  generateGstInvoiceNo(): string {
    const prefix = 'GST-';
    const date = new Date();
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    
    const count = this.gstSales().filter(s => s.id.startsWith(`${prefix}${year}${month}`)).length;
    const nextId = (count + 1).toString().padStart(4, '0');

    return `${prefix}${year}${month}-${nextId}`;
  }

  createGstInvoice(
    estimate: Estimate, 
    itemGstRates: { materialNo: string; gstRate: number }[], 
    applyIgst: boolean,
    balanceInfo: { amount: number; method: PaymentMethod }
  ): boolean {
    if (estimate.status !== 'Pending Billing') {
      alert(`Error: Estimate ${estimate.id} is not ready for invoicing.`);
      return false;
    }

    if (!estimate.customer) {
        alert('GST Invoices can only be generated for registered customers with a valid state.');
        return false;
    }

    const itemsWithInvalidQuantity = estimate.items.filter(item => !item.quantityToSell || item.quantityToSell <= 0);
    if (itemsWithInvalidQuantity.length > 0) {
        alert('Error: One or more items in the estimate have an invalid quantity.');
        return false;
    }

    // Stock is now deducted when moving estimate to billing, so we remove the deduction logic from here.
    
    const isIntraState = !applyIgst;
    
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    
    const gstItems: GstSaleItem[] = estimate.items.map(item => {
      const itemGstInfo = itemGstRates.find(r => r.materialNo === item.materialNo);
      const gstRate = itemGstInfo ? itemGstInfo.gstRate : this.gstRate(); // Fallback to default
      
      // Calculate pre-GST price from the final (inclusive) price
      const priceBeforeGst = item.finalPrice / (1 + gstRate / 100);
      const taxableValue = priceBeforeGst * item.quantityToSell!;
      
      let cgstRate = 0, sgstRate = 0, igstRate = 0;
      let cgstAmount = 0, sgstAmount = 0, igstAmount = 0;

      if (isIntraState) {
        cgstRate = gstRate / 2;
        sgstRate = gstRate / 2;
        cgstAmount = taxableValue * (cgstRate / 100);
        sgstAmount = taxableValue * (sgstRate / 100);
        totalCgst += cgstAmount;
        totalSgst += sgstAmount;
      } else {
        igstRate = gstRate;
        igstAmount = taxableValue * (igstRate / 100);
        totalIgst += igstAmount;
      }

      return {
        ...item,
        priceBeforeGst,
        taxableValue,
        gstRate,
        cgstRate,
        cgstAmount,
        sgstRate,
        sgstAmount,
        igstRate,
        igstAmount
      };
    });

    const taxableAmount = gstItems.reduce((acc, item) => acc + item.taxableValue, 0);
    const totalGst = totalCgst + totalSgst + totalIgst;
    // The grand total is derived directly from the estimate to avoid floating point inconsistencies
    const grandTotal = estimate.grandTotal;
    const gstBilledOn = new Date().toISOString();
    const gstBilledBy = this.authService.currentUser()?.fullName ?? 'Unknown';

    const newGstSale: GstSale = {
      id: this.generateGstInvoiceNo(),
      estimateId: estimate.id,
      customer: estimate.customer ?? null,
      items: gstItems,
      subTotal: estimate.subTotal,
      totalDiscount: estimate.totalDiscount,
      taxableAmount,
      cgst: totalCgst,
      sgst: totalSgst,
      igst: totalIgst,
      totalGst,
      grandTotal,
      billedOn: gstBilledOn,
      billedBy: gstBilledBy,
      isIgstSale: applyIgst,
      // Payment and delivery details from estimate and final payment
      deliveryDate: estimate.deliveryDate,
      advanceAmount: estimate.advanceAmount,
      advancePaymentMethod: estimate.advancePaymentMethod,
      balanceAmountPaid: balanceInfo.amount,
      balancePaymentMethod: balanceInfo.method,
      // Logistics details
      eWayBillNo: estimate.eWayBillNo,
      vehicleType: estimate.vehicleType,
      freightAmount: estimate.freightAmount,
    };
    
    // Update estimate status to 'Billed'
    this.estimateService.updateEstimate({ 
        ...estimate, 
        status: 'Billed',
        remarks: `Billed with GST invoice ${newGstSale.id}.`,
        gstBilledBy,
        gstBilledOn
    });
    this.gstSalesSignal.update(sales => [...sales, newGstSale]);
    
    alert(`GST Invoice ${newGstSale.id} created successfully. Stock was deducted when the estimate was finalized.`);
    return true;
  }

  private deleteGstInvoice(invoiceId: string): void {
    this.gstSalesSignal.update(sales => sales.filter(s => s.id !== invoiceId));
  }
  
  reverseGstInvoice(invoiceId: string, reason: string): boolean {
    const invoice = this.gstSales().find(s => s.id === invoiceId);
    if (!invoice) {
        alert(`Error: GST Invoice with ID ${invoiceId} not found.`);
        return false;
    }

    const estimateReversed = this.estimateService.reverseBilledEstimate(invoice.estimateId, reason);
    
    if (estimateReversed) {
      // Log the reversal before deleting
      const reversalRecord: ReversalLog<GstSale> = {
        item: invoice,
        reversedBy: this.authService.currentUser()?.fullName ?? 'Unknown',
        reversedOn: new Date().toISOString(),
        reason: reason,
      };
      this.reversedInvoicesLogSignal.update(log => [...log, reversalRecord]);

      // If the estimate was successfully reverted, delete the invoice.
      this.deleteGstInvoice(invoice.id);
      return true;
    }
    
    // If estimate reversal failed, an alert would have been shown by the EstimateService.
    return false;
  }
}