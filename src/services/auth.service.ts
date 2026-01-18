import { Injectable, signal, inject, computed } from '@angular/core';
import { User } from '../models/user.model';
import { AdminService } from './admin.service';
import { Screen, ScreenAction, InwardSubmenu, InventorySubmenu } from '../models/role.model';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private adminService = inject(AdminService);
  private currentUserSignal = signal<User | null>(null);

  currentUser = this.currentUserSignal.asReadonly();
  isAuthenticated = computed(() => !!this.currentUserSignal());
  isAdmin = computed(() => this.currentUserSignal()?.role === 'Admin');

  login(username: string, password: string): boolean {
    const user = this.adminService.findUserByUsername(username);
    if (user && user.password === password) {
      const { password: _, ...userToStore } = user;
      this.currentUserSignal.set(userToStore);
      return true;
    }
    return false;
  }
  
  signup(user: Omit<User, 'id' | 'role' | 'joiningDate' | 'employeeNo'>): void {
      const newUser: Omit<User, 'id' | 'joiningDate' | 'employeeNo'> = {...user, role: 'User' };
      this.adminService.addUser(newUser);
  }

  logout() {
    this.currentUserSignal.set(null);
  }
  
  hasScreenAccess(screen: Screen): boolean {
    return this.hasScreenActionPermission(screen, 'read');
  }

  hasScreenActionPermission(screen: Screen, action: ScreenAction): boolean {
    const user = this.currentUser();
    if (!user) return false;

    const userRole = this.adminService.roles().find(r => r.name === user.role);
    if (!userRole || !userRole.screenPermissions || !userRole.screenPermissions[screen]) {
      return false;
    }
    
    return userRole.screenPermissions[screen]!.includes(action);
  }

  // Fix: Corrected a type error when checking submenu permissions.
  // The original code tried to call `.includes()` on a union of two different array types (`InwardSubmenu[] | InventorySubmenu[]`),
  // which is not type-safe. This change separates the logic for each screen type, allowing TypeScript to
  // correctly infer the types and ensuring the check is performed safely.
  hasSubmenuAccess(screen: 'inward' | 'inventory', submenu: InwardSubmenu | InventorySubmenu): boolean {
    const user = this.currentUser();
    if (!user) return false;

    const userRole = this.adminService.roles().find(r => r.name === user.role);
    if (!userRole || !userRole.submenuPermissions) {
      return false;
    }
    
    if (screen === 'inward') {
        const permissions = userRole.submenuPermissions.inward;
        return !!permissions && permissions.includes(submenu as InwardSubmenu);
    } else { // screen is 'inventory'
        const permissions = userRole.submenuPermissions.inventory;
        return !!permissions && permissions.includes(submenu as InventorySubmenu);
    }
  }
}
