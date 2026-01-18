import { StockItem } from './inward.model';
import { Customer } from './customer.model';

export type PaymentMethod = 'UPI' | 'Cash' | 'Card' | 'Net Banking' | 'To Pay';
export type DeliveryStatus = 'Pending' | 'Out for Delivery' | 'Delivered' | 'Cancelled';

export interface EstimateItem extends StockItem {
  sellingPriceDiscount: number; // Percentage
  finalPriceDiscount: number; // Percentage
  sellingPrice: number;
  finalPrice: number;
  quantityToSell: number | null;
}

export interface Estimate {
  id: string; // Estimate No
  createdOn: string;
  createdBy: string;
  items: EstimateItem[];
  subTotal: number;
  totalDiscount: number;
  grandTotal: number;
  status: 'Draft' | 'Pending Billing' | 'Billed';
  remarks: string;
  customerId?: number;
  customer?: Customer;
  editedBy?: string;
  editedOn?: string;
  finalizedBy?: string;
  finalizedOn?: string;
  gstBilledBy?: string;
  gstBilledOn?: string;
  // New fields for advance payment and delivery
  deliveryDate?: string;
  advanceAmount?: number;
  advancePaymentMethod?: PaymentMethod;
  balanceAmount?: number;
  deliveryStatus?: DeliveryStatus;
  // New fields for logistics
  eWayBillNo?: string;
  vehicleType?: string;
  freightAmount?: number;
}
