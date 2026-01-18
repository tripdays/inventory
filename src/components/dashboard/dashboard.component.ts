import { ChangeDetectionStrategy, Component, inject, computed, output, signal, ElementRef, viewChild, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../services/auth.service';
import { InwardService } from '../../services/inward.service';
import { EstimateService } from '../../services/estimate.service';
import { GstSalesService } from '../../services/gst-sales.service';
import { AdminService } from '../../services/admin.service';
import { ThemeService } from '../../services/theme.service';
import { GstSale } from '../../models/gst-sale.model';
import { StockItem } from '../../models/inward.model';
import { Estimate } from '../../models/estimate.model';
import { ReversalLog } from '../../models/report.model';

declare var d3: any;

interface ActivityItem {
  type: 'STOCK_IN' | 'ESTIMATE_DRAFT' | 'ESTIMATE_FINALIZE' | 'SALE_BILLED' | 'REVERSAL' | 'DELIVERY_UPDATE';
  timestamp: string;
  user: string;
  description: string;
  referenceId: string;
  icon: string;
  color: string;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent {
  authService = inject(AuthService);
  inwardService = inject(InwardService);
  estimateService = inject(EstimateService);
  gstSalesService = inject(GstSalesService);
  adminService = inject(AdminService);
  themeService = inject(ThemeService);

  navigate = output<string>();

  // Chart Elements
  salesChartRef = viewChild<ElementRef>('salesChart');

  currentUser = this.authService.currentUser;
  lowStockItems = this.inwardService.lowStockItems;
  lowStockItemsCount = computed(() => this.lowStockItems().length);

  // Key Metrics for Dashboard Cards
  totalInventoryValue = computed(() => 
    this.inwardService.stockItems().reduce((acc, item) => acc + (item.price * item.quantity), 0)
  );

  totalSalesValue = computed(() => 
    this.gstSalesService.gstSales().reduce((acc, sale) => acc + sale.grandTotal, 0)
  );
  
  pendingDeliveriesCount = computed(() =>
    this.estimateService.estimates().filter(e => e.deliveryStatus === 'Pending' || e.deliveryStatus === 'Out for Delivery').length
  );

  upcomingDeliveries = computed(() => {
    return this.estimateService.estimates()
      .filter(e => e.deliveryStatus === 'Pending' || e.deliveryStatus === 'Out for Delivery')
      .sort((a, b) => new Date(a.deliveryDate!).getTime() - new Date(b.deliveryDate!).getTime())
      .slice(0, 5); // Show top 5
  });

  // NEW: Upcoming Bills
  upcomingBills = computed(() => {
    return this.estimateService.estimates()
      .filter(e => e.status === 'Pending Billing')
      .sort((a, b) => new Date(a.deliveryDate!).getTime() - new Date(b.deliveryDate!).getTime())
      .slice(0, 5); // Show top 5
  });


  // Computed properties for charts
  salesByMonth = computed(() => {
    const sales = this.gstSalesService.gstSales();
    const monthlySales = new Map<string, number>();

    sales.forEach(sale => {
      // Format to 'Mon YY' e.g. 'Jul 24'
      const month = new Date(sale.billedOn).toLocaleString('default', { month: 'short', year: '2-digit' });
      const currentTotal = monthlySales.get(month) || 0;
      monthlySales.set(month, currentTotal + sale.grandTotal);
    });
    
    // Sort by date to ensure chronological order on the chart
    const sortedData = Array.from(monthlySales.entries())
        .map(([monthStr, total]) => {
            const [monthAbbr, yearAbbr] = monthStr.split(' ');
            const date = new Date(`${monthAbbr} 1, 20${yearAbbr}`);
            return { month: monthStr, total, date };
        })
        .sort((a, b) => a.date.getTime() - b.date.getTime());

    return sortedData.map(({ month, total }) => ({ month, total }));
  });
  
  recentActivity = computed<ActivityItem[]>(() => {
    const activities: ActivityItem[] = [];

    // Stock In
    this.inwardService.stockItems().forEach(item => {
      activities.push({
        type: 'STOCK_IN',
        timestamp: item.createdDate,
        user: item.createdBy,
        description: `added new stock for ${item.invoiceNo}.`,
        referenceId: item.materialNo,
        icon: 'fa-arrow-down',
        color: 'text-green-500'
      });
    });
    
    // Estimate Creations (Drafts)
    this.estimateService.estimates().forEach(item => {
      if (item.status === 'Draft' && !item.finalizedOn) {
         activities.push({
          type: 'ESTIMATE_DRAFT',
          timestamp: item.createdOn,
          user: item.createdBy,
          description: `created a new draft estimate.`,
          referenceId: item.id,
          icon: 'fa-file-alt',
          color: 'text-gray-500'
        });
      }
    });

    // Estimate Finalized
    this.estimateService.estimates().forEach(item => {
      if (item.finalizedOn) {
        activities.push({
          type: 'ESTIMATE_FINALIZE',
          timestamp: item.finalizedOn,
          user: item.finalizedBy!,
          description: `finalized an estimate for billing.`,
          referenceId: item.id,
          icon: 'fa-check-double',
          color: 'text-blue-500'
        });
      }
    });

    // GST Sales Billed
    this.gstSalesService.gstSales().forEach(item => {
      activities.push({
        type: 'SALE_BILLED',
        timestamp: item.billedOn,
        user: item.billedBy,
        description: `generated a GST invoice.`,
        referenceId: item.id,
        icon: 'fa-receipt',
        color: 'text-purple-500'
      });
    });
    
    // All Reversals (GST, Estimate, Stock)
    const gstReversals = this.gstSalesService.reversedInvoicesLog() as ReversalLog<GstSale>[];
    gstReversals.forEach(log => {
        activities.push({
            type: 'REVERSAL',
            timestamp: log.reversedOn,
            user: log.reversedBy,
            description: `reversed GST Invoice.`,
            referenceId: log.item.id,
            icon: 'fa-undo',
            color: 'text-red-500'
        });
    });

    const stockReversals = this.inwardService.reversedStockItemsLog() as ReversalLog<StockItem>[];
    stockReversals.forEach(log => {
        activities.push({
            type: 'REVERSAL',
            timestamp: log.reversedOn,
            user: log.reversedBy,
            description: `reversed stock from invoice ${log.item.invoiceNo}.`,
            referenceId: log.item.materialNo,
            icon: 'fa-undo',
            color: 'text-red-500'
        });
    });

    const estimateReversals = this.estimateService.reversedEstimatesLog() as ReversalLog<Estimate>[];
     estimateReversals.forEach(log => {
        // We only show one reversal message, either from GST or from Estimate if it's just a cancellation
        if(!gstReversals.some(gr => gr.item.estimateId === log.item.id)) {
            activities.push({
                type: 'REVERSAL',
                timestamp: log.reversedOn,
                user: log.reversedBy,
                description: `cancelled a pending bill.`,
                referenceId: log.item.id,
                icon: 'fa-times-circle',
                color: 'text-orange-500'
            });
        }
    });

    return activities
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 10); // Limit to latest 10 activities
  });

  constructor() {
    // Effect to draw/redraw the sales chart when its container, data, or theme changes
    effect(() => {
      const salesRef = this.salesChartRef();
      const salesData = this.salesByMonth();
      this.themeService.theme(); // Dependency on theme

      if (salesRef && salesData.length > 0) {
        this.drawSalesChart(salesRef, salesData);
      }
    });
  }

  onNavigate(view: string) {
    this.navigate.emit(view);
  }

  formatRelativeDate(dateString: string | undefined): string {
    if (!dateString) return '';
    const date = new Date(dateString);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    date.setHours(0, 0, 0, 0);

    const diffTime = date.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      return 'Today';
    } else if (diffDays === 1) {
      return 'Tomorrow';
    } else if (diffDays > 1) {
      return `in ${diffDays} days`;
    } else if (diffDays === -1) {
        return 'Yesterday';
    } else {
        return `${Math.abs(diffDays)} days ago`;
    }
  }

  formatTimeAgo(timestamp: string): string {
    const now = new Date();
    const past = new Date(timestamp);
    const seconds = Math.floor((now.getTime() - past.getTime()) / 1000);
    
    let interval = seconds / 31536000;
    if (interval > 1) return `${Math.floor(interval)} years ago`;
    
    interval = seconds / 2592000;
    if (interval > 1) return `${Math.floor(interval)} months ago`;
    
    interval = seconds / 86400;
    if (interval > 1) return `${Math.floor(interval)} days ago`;

    interval = seconds / 3600;
    if (interval > 1) return `${Math.floor(interval)} hours ago`;

    interval = seconds / 60;
    if (interval > 1) return `${Math.floor(interval)} minutes ago`;

    return 'just now';
  }
  
  getDateClass(dateString: string | undefined): string {
    if (!dateString) return '';
    const date = new Date(dateString);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    date.setHours(0, 0, 0, 0);
    const diffTime = date.getTime() - today.getTime();
    if (diffTime < 0) {
      return 'text-red-500 font-bold'; // Overdue
    }
    if (diffTime === 0) {
      return 'text-yellow-600 dark:text-yellow-400 font-bold'; // Today
    }
    return 'text-slate-600 dark:text-slate-400'; // Future
  }

  private drawSalesChart(elementRef: ElementRef, data: { month: string, total: number }[]) {
    const element = elementRef.nativeElement;
    d3.select(element).select('svg').remove(); // Clear previous chart

    const margin = { top: 20, right: 20, bottom: 50, left: 70 };
    const width = element.clientWidth - margin.left - margin.right;
    const height = 300 - margin.top - margin.bottom;

    const svg = d3.select(element).append('svg')
      .attr('width', '100%')
      .attr('height', '100%')
      .attr('viewBox', `0 0 ${element.clientWidth} 300`)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);
      
    const x = d3.scaleBand().range([0, width]).domain(data.map(d => d.month)).padding(0.4);
    const y = d3.scaleLinear().range([height, 0]).domain([0, d3.max(data, d => d.total) * 1.1]);

    const axisColor = this.themeService.theme() === 'dark' ? '#64748B' : '#475569'; // slate-500, slate-600

    svg.append('g')
      .attr('transform', `translate(0,${height})`)
      .call(d3.axisBottom(x))
      .selectAll('text')
      .style('fill', axisColor)
      .attr('transform', 'translate(-10,5)rotate(-45)')
      .style('text-anchor', 'end');

    svg.append('g')
      .call(d3.axisLeft(y).ticks(5).tickFormat(d => `₹${d3.format(".2s")(d)}`))
      .selectAll('text')
      .style('fill', axisColor);

    const tooltip = d3.select("body").append("div")
      .attr("class", "d3-tooltip absolute z-10 pointer-events-none p-2 text-xs bg-slate-900 text-white rounded-md opacity-0 transition-opacity duration-200");

    svg.selectAll('rect')
      .data(data)
      .enter()
      .append('rect')
      .attr('x', d => x(d.month))
      .attr('y', height)
      .attr('width', x.bandwidth())
      .attr('height', 0)
      .attr('fill', '#3B82F6') // blue-500
      .attr('rx', 4)
      .on('mouseover', (event, d) => tooltip.style('opacity', 0.9))
      .on('mousemove', (event, d) => {
        tooltip.html(`<strong>${d.month}</strong><br/>Total: ₹${d.total.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`)
          .style('left', `${event.pageX + 15}px`)
          .style('top', `${event.pageY - 28}px`);
      })
      .on('mouseout', () => tooltip.style('opacity', 0))
      .transition()
      .duration(800)
      .attr('y', d => y(d.total))
      .attr('height', d => height - y(d.total));
  }
}