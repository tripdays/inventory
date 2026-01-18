import { StockItem } from './inward.model';
import { InventorySubmenu } from './role.model';

export type Remark = 'Matched' | 'Excess' | 'Shortage' | '';
export { InventorySubmenu };

export interface CycleCountItem extends StockItem {
  actualQuantity: number | null;
  remarks: Remark;
}

export interface CycleCountHistory {
  id: number;
  userFullName: string;
  date: string;
  materialNo: string;
  productName: string;
  systemQuantity: number;
  actualQuantity: number;
  method: 'Manual' | 'Scan';
}
