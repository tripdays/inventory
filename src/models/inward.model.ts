export interface Category {
  id: number;
  materialNo: string;
  productCategory: string;
  productName: string;
  productModel: string;
  size: string;
  seater: string;
  description: string;
  otherDetails: string;
}

export interface StockItem {
  id: number;
  invoiceNo: string;
  receivedDate: string;
  supplierName: string;
  materialNo: string;
  productName: string;
  productModel: string;
  productCategory: string;
  categoryId: number;
  size: string;
  seater: string;
  price: number;
  description: string;
  otherDetails: string;
  quantity: number;
  minStockThreshold?: number;
  createdBy: string;
  createdDate: string;
}