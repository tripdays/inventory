import { Component, ChangeDetectionStrategy, signal, inject, effect } from '@angular/core';
import { CommonModule } from '@angular/common';

import { AuthService } from './services/auth.service';
import { ThemeService } from './services/theme.service';
import { UiService } from './services/ui.service';
import { BackHandlerService } from './services/back-handler.service';
import { LoginComponent } from './components/login/login.component';
import { SignupComponent } from './components/signup/signup.component';
import { SidebarComponent } from './components/sidebar/sidebar.component';
import { DashboardComponent } from './components/dashboard/dashboard.component';
import { AdminComponent } from './components/admin/admin.component';
import { InwardComponent } from './components/inward/inward.component';
import { CreationComponent } from './components/creation/creation.component';
import { InventoryComponent } from './components/inventory/inventory.component';
import { EstimateComponent } from './components/estimate/estimate.component';
import { HeaderComponent } from './components/header/header.component';
import { BillingComponent } from './components/billing/billing.component';
import { ReportsComponent } from './components/reports/reports.component';
import { LogisticsComponent } from './components/logistics/logistics.component';
import { NotificationHostComponent } from './components/notification-host/notification-host.component';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    CommonModule,
    LoginComponent,
    SignupComponent,
    SidebarComponent,
    DashboardComponent,
    AdminComponent,
    InwardComponent,
    CreationComponent,
    InventoryComponent,
    EstimateComponent,
    HeaderComponent,
    BillingComponent,
    ReportsComponent,
    LogisticsComponent,
    NotificationHostComponent, // Add NotificationHostComponent
  ],
})
export class AppComponent {
  authService = inject(AuthService);
  uiService = inject(UiService);
  backHandlerService = inject(BackHandlerService);
  // Initialize ThemeService at the root
  private themeService = inject(ThemeService);
  
  isAuthenticated = this.authService.isAuthenticated;
  currentUser = this.authService.currentUser;
  isAdmin = this.authService.isAdmin;

  currentView = signal('dashboard');
  viewHistory = signal<string[]>(['dashboard']);
  authView = signal<'login' | 'signup'>('login');

  // Sidebar state management
  isSidebarExpanded = signal(true);
  isSidebarPinned = signal(true);

  constructor() {
    // Load sidebar pinned state from localStorage
    const pinned = localStorage.getItem('sidebarPinned');
    this.isSidebarPinned.set(pinned === null ? true : JSON.parse(pinned));
    this.isSidebarExpanded.set(this.isSidebarPinned());
  
    // Save pinned state to localStorage whenever it changes
    effect(() => {
      localStorage.setItem('sidebarPinned', JSON.stringify(this.isSidebarPinned()));
    });
  }

  toggleSidebarPin() {
    this.isSidebarPinned.update(pinned => !pinned);
    // If we are pinning it, it must be expanded.
    if (this.isSidebarPinned()) {
      this.isSidebarExpanded.set(true);
    }
  }

  sidebarMouseEnter() {
    if (!this.isSidebarPinned()) {
      this.isSidebarExpanded.set(true);
    }
  }

  sidebarMouseLeave() {
    if (!this.isSidebarPinned()) {
      this.isSidebarExpanded.set(false);
    }
  }

  handleNavigation(view: string) {
    if (view !== this.currentView()) {
      this.viewHistory.update(history => [...history, view]);
    }
    this.currentView.set(view);
  }

  // Fix: `handleBack` is now async to accommodate the change in BackHandlerService which can now have async handlers.
  async handleBack() {
    // First, try to let a component handle the back action (e.g., close a modal).
    const handledByComponent = await this.backHandlerService.handleBack();

    // If not handled by a component's modal, perform default navigation.
    if (!handledByComponent) {
      if (this.viewHistory().length > 1) {
        const newHistory = this.viewHistory().slice(0, -1);
        this.viewHistory.set(newHistory);
        this.currentView.set(newHistory[newHistory.length - 1]);
      }
    }
  }

  getPageTitle(view: string): string {
    switch (view) {
      case 'dashboard': return 'Dashboard';
      case 'inward': return 'Inward Inventory';
      case 'inventory': return 'Inventory Management';
      case 'estimate': return 'Estimate';
      case 'gst-sales': return 'GST Sales';
      case 'creation': return 'Creation Hub';
      case 'admin': return 'Admin Panel';
      case 'reports': return 'Reports';
      case 'logistics': return 'Logistics';
      default: return 'Dashboard';
    }
  }

  handleLogout() {
    this.authService.logout();
    this.currentView.set('dashboard');
    this.viewHistory.set(['dashboard']);
  }

  showLoginView() {
    this.authView.set('login');
  }

  showSignupView() {
    this.authView.set('signup');
  }
  
  handleConfirmation(confirmed: boolean) {
    this.uiService.resolveConfirmation(confirmed);
  }
}