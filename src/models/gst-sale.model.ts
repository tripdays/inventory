import { Customer } from './customer.model';
import { EstimateItem, PaymentMethod } from './estimate.model';

export interface GstSaleItem extends EstimateItem {
  priceBeforeGst: number;
  taxableValue: number;
  gstRate: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
}

export interface GstSale {
  id: string; // GST Invoice No
  estimateId: string;
  customer: Customer | null;
  items: GstSaleItem[];
  subTotal: number;
  totalDiscount: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalGst: number;
  grandTotal: number;
  billedOn: string;
  billedBy: string;
  isIgstSale: boolean;
  
  // Payment and Delivery Details
  deliveryDate?: string;
  advanceAmount?: number;
  advancePaymentMethod?: PaymentMethod;
  balanceAmountPaid?: number;
  balancePaymentMethod?: PaymentMethod;

  // Logistics Details
  eWayBillNo?: string;
  vehicleType?: string;
  freightAmount?: number;
}