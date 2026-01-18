import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

interface ConfirmationOptions {
  confirmButtonText: string;
  cancelButtonText: string;
  confirmButtonClass: string;
}

interface ConfirmationState {
  title: string;
  message: string;
  options: ConfirmationOptions;
}

const DEFAULT_OPTIONS: ConfirmationOptions = {
    confirmButtonText: 'Confirm',
    cancelButtonText: 'Cancel',
    confirmButtonClass: 'bg-blue-600 hover:bg-blue-700'
};

const DANGER_OPTIONS: ConfirmationOptions = {
    confirmButtonText: 'Delete',
    cancelButtonText: 'Cancel',
    confirmButtonClass: 'bg-red-600 hover:bg-red-700'
};

@Injectable({
  providedIn: 'root',
})
export class UiService {
  confirmationState = signal<ConfirmationState | null>(null);
  private confirmationResult = new Subject<boolean>();

  confirm(
    title: string,
    message: string,
    options: Partial<ConfirmationOptions> = {}
  ): Promise<boolean> {
    const finalOptions = { ...DEFAULT_OPTIONS, ...options };
    this.confirmationState.set({ title, message, options: finalOptions });

    return new Promise((resolve) => {
      this.confirmationResult.asObservable().subscribe((confirmed) => {
        resolve(confirmed);
      });
    });
  }
  
  confirmDelete(title: string, message: string): Promise<boolean> {
      return this.confirm(title, message, DANGER_OPTIONS);
  }

  resolveConfirmation(confirmed: boolean): void {
    this.confirmationState.set(null);
    this.confirmationResult.next(confirmed);
    this.confirmationResult.complete();
    this.confirmationResult = new Subject<boolean>(); // Reset for next confirmation
  }
}