import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NotificationService } from '../../services/notification.service';

@Component({
  selector: 'app-notification-host',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './notification-host.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationHostComponent {
  notificationService = inject(NotificationService);
  notifications = this.notificationService.notifications;
}