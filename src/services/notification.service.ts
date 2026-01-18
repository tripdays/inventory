import { Injectable, signal } from '@angular/core';

export interface Notification {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

@Injectable({
  providedIn: 'root',
})
export class NotificationService {
  notifications = signal<Notification[]>([]);

  private show(message: string, type: 'success' | 'error' | 'info', duration: number = 3000) {
    const id = Date.now() + Math.random();
    const newNotification: Notification = { id, message, type };

    this.notifications.update(current => [...current, newNotification]);

    setTimeout(() => {
      this.dismiss(id);
    }, duration);
  }
  
  dismiss(id: number) {
     this.notifications.update(current => current.filter(n => n.id !== id));
  }

  showSuccess(message: string) {
    this.show(message, 'success');
  }

  showError(message: string) {
    this.show(message, 'error', 5000); // Errors stay longer
  }
  
  showInfo(message: string) {
    this.show(message, 'info');
  }
}