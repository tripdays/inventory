import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-gst-sales',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './gst-sales.component.html',
  styleUrls: ['./gst-sales.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GstSalesComponent {
  // This component is no longer in active use. 
  // Its functionality has been merged into the BillingComponent, which now serves as the main GST Sales page.
}