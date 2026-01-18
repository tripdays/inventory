import { Injectable, signal } from '@angular/core';
import { Customer } from '../models/customer.model';

@Injectable({
  providedIn: 'root',
})
export class CustomerService {
  private customersSignal = signal<Customer[]>([
    { id: 1, name: 'John Doe', address: '123 Elm Street, Springfield', contactNo: '555-1234', gstin: '27ABCDE1234F1Z5', state: 'Maharashtra', otherDetails: 'Repeat customer, prefers modern style.' },
    { id: 2, name: 'Jane Smith', address: '456 Oak Avenue, Shelbyville', contactNo: '555-5678', gstin: '29ABCDE1234F1Z6', state: 'Karnataka', otherDetails: 'New client, interested in classic designs.' },
    { id: 3, name: 'Metro Interiors', address: '789 Pine Lane, Capital City', contactNo: '555-8765', gstin: '07ABCDE1234F1Z7', state: 'Delhi', otherDetails: 'Corporate client, bulk orders.' },
  ]);

  customers = this.customersSignal.asReadonly();

  private getNextId(): number {
    const ids = this.customers().map(c => c.id);
    return ids.length > 0 ? Math.max(...ids) + 1 : 1;
  }

  addCustomer(customer: Omit<Customer, 'id'>): void {
    const newCustomer: Customer = { ...customer, id: this.getNextId() };
    this.customersSignal.update(customers => [...customers, newCustomer]);
  }

  updateCustomer(updatedCustomer: Customer): void {
    this.customersSignal.update(customers =>
      customers.map(c => (c.id === updatedCustomer.id ? updatedCustomer : c))
    );
  }

  deleteCustomer(id: number): void {
    this.customersSignal.update(customers => customers.filter(c => c.id !== id));
  }
}
