import { Injectable, signal, computed, inject } from '@angular/core';
import { Category, StockItem } from '../models/inward.model';
import { Supplier } from '../models/supplier.model';
import { CycleCountHistory } from '../models/inventory.model';
import { DeletionLog, ReversalLog } from '../models/report.model';
import { AuthService } from './auth.service';

@Injectable({
  providedIn: 'root',
})
export class InwardService {
  private authService = inject(AuthService);

  private categoriesSignal = signal<Category[]>([
    { id: 1, materialNo: 'CHE-101', productCategory: 'Sofa', productName: 'Chesterfield', productModel: 'Classic', size: '3-Seater', seater: '3', description: 'A classic leather sofa.', otherDetails: '' },
    { id: 2, materialNo: 'CHE-102', productCategory: 'Sofa', productName: 'Chesterfield', productModel: 'Modern', size: '3-Seater', seater: '3', description: 'A modern take on the classic.', otherDetails: '' },
    { id: 3, materialNo: 'SEC-101', productCategory: 'Sofa', productName: 'Sectional', productModel: 'L-Shape', size: '5-Seater', seater: '5', description: 'A large sofa for the whole family.', otherDetails: '' },
    { id: 4, materialNo: 'ARM-101', productCategory: 'Chair', productName: 'Armchair', productModel: 'Wingback', size: '1-Seater', seater: '1', description: 'A comfortable armchair.', otherDetails: '' },
    { id: 5, materialNo: 'DIN-101', productCategory: 'Chair', productName: 'Dining Chair', productModel: 'Wooden', size: 'NA', seater: '1', description: 'A sturdy wooden dining chair.', otherDetails: '' },
  ]);
  private stockItemsSignal = signal<StockItem[]>([
      { id: 101, invoiceNo: 'INV-001', receivedDate: '2024-05-01', supplierName: 'Furniture Co.', materialNo: 'CHE-101', productName: 'Chesterfield', productModel: 'Classic', productCategory: 'Sofa', categoryId: 1, size: '3-Seater', seater: '3', price: 1200, description: 'A classic leather sofa.', otherDetails: '', quantity: 10, minStockThreshold: 2, createdBy: 'admin', createdDate: '2024-05-01T10:00:00Z' },
      { id: 102, invoiceNo: 'INV-001', receivedDate: '2024-05-01', supplierName: 'Furniture Co.', materialNo: 'SEC-101', productName: 'Sectional', productModel: 'L-Shape', productCategory: 'Sofa', categoryId: 3, size: '5-Seater', seater: '5', price: 2500, description: 'A large sofa for the whole family.', otherDetails: '', quantity: 5, minStockThreshold: 1, createdBy: 'admin', createdDate: '2024-05-01T10:00:00Z' },
      { id: 103, invoiceNo: 'INV-002', receivedDate: '2024-05-02', supplierName: 'Luxury Loungers', materialNo: 'ARM-101', productName: 'Armchair', productModel: 'Wingback', productCategory: 'Chair', categoryId: 4, size: '1-Seater', seater: '1', price: 450, description: 'A comfortable armchair.', otherDetails: '', quantity: 15, minStockThreshold: 5, createdBy: 'manager', createdDate: '2024-05-02T11:00:00Z' },
  ]);
  private suppliersSignal = signal<Supplier[]>([
    { id: 1, supplierName: 'Furniture Co.', supplierAddress: '123 Main St', contactNo: '555-1234', mailId: 'contact@furniture.co', agentNo: 'A1', gstNo: '27AAAAA0000A1Z5' },
    { id: 2, supplierName: 'Luxury Loungers', supplierAddress: '456 Oak Ave', contactNo: '555-5678', mailId: 'sales@luxuryloungers.com', agentNo: 'B2', gstNo: '29BBBBB0000B1Z6' },
  ]);
  private cycleCountHistorySignal = signal<CycleCountHistory[]>([]);
  
  // Logs for deleted/reversed items
  private deletedStockItemsLogSignal = signal<DeletionLog<StockItem>[]>([]);
  private reversedStockItemsLogSignal = signal<ReversalLog<StockItem>[]>([]);
  private deletedCategoriesLogSignal = signal<DeletionLog<Category>[]>([]);
  private deletedSuppliersLogSignal = signal<DeletionLog<Supplier>[]>([]);

  categories = this.categoriesSignal.asReadonly();
  stockItems = this.stockItemsSignal.asReadonly();
  suppliers = this.suppliersSignal.asReadonly();
  cycleCountHistory = this.cycleCountHistorySignal.asReadonly();
  deletedStockItemsLog = this.deletedStockItemsLogSignal.asReadonly();
  reversedStockItemsLog = this.reversedStockItemsLogSignal.asReadonly();
  deletedCategoriesLog = this.deletedCategoriesLogSignal.asReadonly();
  deletedSuppliersLog = this.deletedSuppliersLogSignal.asReadonly();

  lowStockItems = computed(() => {
    return this.stockItems().filter(item => 
      item.minStockThreshold !== undefined && item.minStockThreshold > 0 && item.quantity <= item.minStockThreshold
    );
  });

  private generateUniqueMaterialNoForCategory(productName: string): string {
    const prefix = productName.trim().substring(0, 3).toUpperCase();
    if (prefix.length === 0) {
      return `NA-${Date.now()}`;
    }
    const relatedCategories = this.categories().filter(c => c.materialNo.startsWith(prefix + '-'));
    let maxNum = 100;
    relatedCategories.forEach(c => {
        const numPart = c.materialNo.split('-')[1];
        if (numPart) {
            const num = parseInt(numPart, 10);
            if (num > maxNum) maxNum = num;
        }
    });
    return `${prefix}-${maxNum + 1}`;
  }

  // Category Management
  addCategory(category: Omit<Category, 'id' | 'materialNo'>): Category | null {
    const processedCategory = {
      productCategory: String(category.productCategory || 'NA').trim(),
      productName: String(category.productName || 'NA').trim(),
      productModel: String(category.productModel || 'NA').trim(),
      size: String(category.size || 'NA').trim(),
      seater: String(category.seater || 'NA').trim(),
      description: String(category.description || '').trim(),
      otherDetails: String(category.otherDetails || '').trim(),
    };
    
    const exists = this.categories().some(
      c =>
        c.productCategory.toLowerCase() === processedCategory.productCategory.toLowerCase() &&
        c.productName.toLowerCase() === processedCategory.productName.toLowerCase() &&
        c.productModel.toLowerCase() === processedCategory.productModel.toLowerCase() &&
        c.size.toLowerCase() === processedCategory.size.toLowerCase() &&
        c.seater.toLowerCase() === processedCategory.seater.toLowerCase()
    );
    if (exists) {
      return null;
    }
    const materialNo = this.generateUniqueMaterialNoForCategory(processedCategory.productName);
    const newCategory: Category = { ...processedCategory, id: Date.now(), materialNo };
    this.categoriesSignal.update(cats => [...cats, newCategory]);
    return newCategory;
  }

  updateCategory(updatedCategory: Category): void {
     const processedCategory = {
      ...updatedCategory,
      productCategory: String(updatedCategory.productCategory || 'NA').trim(),
      productName: String(updatedCategory.productName || 'NA').trim(),
      productModel: String(updatedCategory.productModel || 'NA').trim(),
      size: String(updatedCategory.size || 'NA').trim(),
      seater: String(updatedCategory.seater || 'NA').trim(),
      description: String(updatedCategory.description || '').trim(),
      otherDetails: String(updatedCategory.otherDetails || '').trim(),
    };

    const exists = this.categories().some(
      c =>
        c.id !== processedCategory.id &&
        c.productCategory.toLowerCase() === processedCategory.productCategory.toLowerCase() &&
        c.productName.toLowerCase() === processedCategory.productName.toLowerCase() &&
        c.productModel.toLowerCase() === processedCategory.productModel.toLowerCase() &&
        c.size.toLowerCase() === processedCategory.size.toLowerCase() &&
        c.seater.toLowerCase() === processedCategory.seater.toLowerCase()
    );
    if (exists) {
      alert('Another category with this combination already exists.');
      return;
    }

    this.categoriesSignal.update(cats =>
      cats.map(c => {
        if (c.id === processedCategory.id) {
          // Keep original material number, as it should be immutable
          return { ...processedCategory, materialNo: c.materialNo };
        }
        return c;
      })
    );
  }

  deleteCategory(id: number): boolean {
    const categoryToDelete = this.categories().find(c => c.id === id);
    if (!categoryToDelete) return false;

    const isUsed = this.stockItems().some(item => item.categoryId === id);
    if (isUsed) {
      alert('This category is in use by one or more stock items and cannot be deleted.');
      return false;
    }

    const deletionRecord: DeletionLog<Category> = {
      item: categoryToDelete,
      deletedBy: this.authService.currentUser()?.fullName ?? 'Unknown',
      deletedOn: new Date().toISOString(),
    };
    this.deletedCategoriesLogSignal.update(log => [...log, deletionRecord]);

    this.categoriesSignal.update(cats => cats.filter(c => c.id !== id));
    return true;
  }
  
  // Supplier Management
  addSupplier(supplier: Omit<Supplier, 'id'>): boolean {
     const processedSupplier = {
      ...supplier,
      supplierName: String(supplier.supplierName || 'NA').trim(),
      supplierAddress: String(supplier.supplierAddress || 'NA').trim(),
      contactNo: String(supplier.contactNo || 'NA').trim(),
      mailId: String(supplier.mailId || 'NA').trim(),
      agentNo: String(supplier.agentNo || '').trim(),
      gstNo: String(supplier.gstNo || '').trim(),
    };

    const exists = this.suppliers().some(
      s => s.supplierName.toLowerCase() === processedSupplier.supplierName.toLowerCase()
    );
    if (exists) {
      return false;
    }
    const newSupplier: Supplier = { ...processedSupplier, id: Date.now() };
    this.suppliersSignal.update(s => [...s, newSupplier]);
    return true;
  }

  updateSupplier(updatedSupplier: Supplier): void {
    const processedSupplier = {
      ...updatedSupplier,
      supplierName: String(updatedSupplier.supplierName || 'NA').trim(),
      supplierAddress: String(updatedSupplier.supplierAddress || 'NA').trim(),
      contactNo: String(updatedSupplier.contactNo || 'NA').trim(),
      mailId: String(updatedSupplier.mailId || 'NA').trim(),
      agentNo: String(updatedSupplier.agentNo || '').trim(),
      gstNo: String(updatedSupplier.gstNo || '').trim(),
    };

    const exists = this.suppliers().some(
      s => s.id !== processedSupplier.id && s.supplierName.toLowerCase() === processedSupplier.supplierName.toLowerCase()
    );
    if (exists) {
      alert('Another supplier with this name already exists.');
      return;
    }
    
    this.suppliersSignal.update(s =>
      s.map(supplier => (supplier.id === processedSupplier.id ? processedSupplier : supplier))
    );
  }

  deleteSupplier(id: number): boolean {
    const supplierToDelete = this.suppliers().find(s => s.id === id);
    if (!supplierToDelete) return false;

    const isUsed = this.stockItems().some(item => item.supplierName.toLowerCase() === supplierToDelete.supplierName.toLowerCase());
    if (isUsed) {
      alert('This supplier is in use by one or more stock items and cannot be deleted.');
      return false;
    }

    const deletionRecord: DeletionLog<Supplier> = {
        item: supplierToDelete,
        deletedBy: this.authService.currentUser()?.fullName ?? 'Unknown',
        deletedOn: new Date().toISOString(),
    };
    this.deletedSuppliersLogSignal.update(log => [...log, deletionRecord]);
    
    this.suppliersSignal.update(s => s.filter(supplier => supplier.id !== id));
    return true;
  }

  // StockItem Management
  addStockItem(item: Omit<StockItem, 'id' | 'createdDate'>): boolean {
    const exists = this.stockItems().some(i => 
        i.materialNo.toLowerCase() === item.materialNo.toLowerCase() &&
        i.supplierName.toLowerCase() === item.supplierName.toLowerCase() &&
        i.price === item.price
    );
    if (exists) {
        alert('A stock batch with this Material No, Supplier, and Price already exists. Please edit the existing item to update its quantity.');
        return false;
    }
    const newItem: StockItem = { ...item, id: Date.now(), createdDate: new Date().toISOString() };
    this.stockItemsSignal.update(items => [...items, newItem]);
    return true;
  }

  updateStockItem(updatedItem: StockItem): void {
    this.stockItemsSignal.update(items =>
      items.map(item => (item.id === updatedItem.id ? updatedItem : item))
    );
  }
  
  deleteStockItem(id: number): void {
    const itemToDelete = this.stockItems().find(item => item.id === id);
    if (itemToDelete) {
      const deletionRecord: DeletionLog<StockItem> = {
        item: itemToDelete,
        deletedBy: this.authService.currentUser()?.fullName ?? 'Unknown',
        deletedOn: new Date().toISOString(),
      };
      this.deletedStockItemsLogSignal.update(log => [...log, deletionRecord]);
      this.stockItemsSignal.update(items => items.filter(item => item.id !== id));
    }
  }

  reverseStockItem(id: number, reason: string): void {
    const itemToReverse = this.stockItems().find(item => item.id === id);
    if (itemToReverse) {
      const reversalRecord: ReversalLog<StockItem> = {
        item: itemToReverse,
        reversedBy: this.authService.currentUser()?.fullName ?? 'Unknown',
        reversedOn: new Date().toISOString(),
        reason: reason,
      };
      this.reversedStockItemsLogSignal.update(log => [...log, reversalRecord]);
      this.stockItemsSignal.update(items => items.filter(item => item.id !== id));
    }
  }
  
  returnStockItems(itemsToReturn: { materialNo: string; quantity: number }[]): void {
    this.stockItemsSignal.update(currentStock => {
      return currentStock.map(stockItem => {
        const itemToReturn = itemsToReturn.find(itr => itr.materialNo === stockItem.materialNo);
        if (itemToReturn) {
          return { ...stockItem, quantity: stockItem.quantity + itemToReturn.quantity };
        }
        return stockItem;
      });
    });
  }

  sellStockItems(itemsToSell: { materialNo: string; quantity: number }[]): void {
    // First, check if all items are in stock in sufficient quantity
    for (const itemToSell of itemsToSell) {
      const stockItem = this.stockItems().find(
        (si) => si.materialNo === itemToSell.materialNo
      );
      if (!stockItem || stockItem.quantity < itemToSell.quantity) {
        throw new Error(`Insufficient stock for ${itemToSell.materialNo}. Available: ${stockItem?.quantity ?? 0}, Required: ${itemToSell.quantity}.`);
      }
    }

    // If all checks pass, update the stock
    this.stockItemsSignal.update(currentStock => {
      return currentStock.map(stockItem => {
        const itemToSell = itemsToSell.find(its => its.materialNo === stockItem.materialNo);
        if (itemToSell) {
          return { ...stockItem, quantity: stockItem.quantity - itemToSell.quantity };
        }
        return stockItem;
      });
    });
  }

  // Cycle Count History
  addCycleCountHistory(records: Omit<CycleCountHistory, 'id'>[]): void {
    const newRecordsWithIds = records.map(record => ({...record, id: Date.now() + Math.random()}));
    this.cycleCountHistorySignal.update(history => [...history, ...newRecordsWithIds]);
  }
}
