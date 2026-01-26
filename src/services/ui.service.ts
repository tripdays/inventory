import { Injectable, signal, inject } from '@angular/core';
import { Subject } from 'rxjs';
import { BackHandlerService } from './back-handler.service';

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
  private backHandlerService = inject(BackHandlerService);

  confirm(
    title: string,
    message: string,
    options: Partial<ConfirmationOptions> = {}
  ): Promise<boolean> {
    const finalOptions = { ...DEFAULT_OPTIONS, ...options };
    this.confirmationState.set({ title, message, options: finalOptions });

    // The handler for the confirmation dialog.
    const handler = () => {
        this.resolveConfirmation(false); // Pressing back is like clicking "Cancel".
        return true; // We handled it.
    };
    
    this.backHandlerService.push(handler);

    return new Promise((resolve) => {
      this.confirmationResult.asObservable().subscribe((confirmed) => {
        this.backHandlerService.remove(handler); // Always remove handler when dialog is resolved.
        resolve(confirmed);
      });
    });
  }
  
  confirmDelete(title: string, message: string): Promise<boolean> {
      return this.confirm(title, message, DANGER_OPTIONS);
  }

  resolveConfirmation(confirmed: boolean): void {
    if (!this.confirmationState()) {
      return;
    }
    this.confirmationState.set(null);
    this.confirmationResult.next(confirmed);
    this.confirmationResult.complete();
    this.confirmationResult = new Subject<boolean>(); // Reset for next confirmation
  }
}
