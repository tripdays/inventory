import { Injectable, signal, computed } from '@angular/core';
import { User } from '../models/user.model';
import { Role, Screen, ScreenAction, InwardSubmenu, InventorySubmenu } from '../models/role.model';

@Injectable({
  providedIn: 'root',
})
export class AdminService {
  private usersSignal = signal<User[]>([
    { id: 1, fullName: 'Admin User', username: 'admin', password: 'password', contact: '111-222-3333', address: '123 Admin Way', role: 'Admin', joiningDate: '1/15/2023', employeeNo: 'ADM-101' },
    { id: 2, fullName: 'Manager User', username: 'manager', password: 'password', contact: '444-555-6666', address: '456 Manager Blvd', role: 'Manager', joiningDate: '3/22/2023', employeeNo: 'MGR-101' },
    { id: 3, fullName: 'Basic User', username: 'user', password: 'password', contact: '777-888-9999', address: '789 User St', role: 'User', joiningDate: '5/10/2024', employeeNo: 'USR-101' },
  ]);

  private rolesSignal = signal<Role[]>([
    { 
      name: 'Admin', 
      screenPermissions: {
        dashboard: ['read'],
        inward: ['read', 'create', 'edit', 'delete', 'reverse'],
        inventory: ['read', 'create', 'edit', 'delete'],
        admin: ['read', 'create', 'edit', 'delete'],
        creation: ['read', 'create', 'edit', 'delete'],
        estimate: ['read', 'create', 'edit', 'delete'],
        gstSales: ['read', 'create', 'edit', 'delete', 'reverse'],
        reports: ['read'],
        logistics: ['read', 'create', 'edit', 'delete', 'reverse'],
      },
      submenuPermissions: {
        inward: ['stock', 'categories', 'suppliers', 'stickers'],
        inventory: ['details', 'cycleCount', 'reports'],
      },
      isDeletable: false 
    },
    { 
      name: 'Manager', 
      screenPermissions: {
        dashboard: ['read'],
        inward: ['read', 'create', 'edit', 'delete', 'reverse'],
        inventory: ['read', 'create', 'edit', 'delete'],
        creation: ['read', 'create', 'edit', 'delete'],
        estimate: ['read', 'create', 'edit', 'delete'],
        gstSales: ['read', 'create', 'edit', 'delete', 'reverse'],
        reports: ['read'],
        logistics: ['read', 'create', 'edit', 'delete', 'reverse'],
      },
      submenuPermissions: {
        inward: ['stock', 'categories', 'suppliers', 'stickers'],
        inventory: ['details', 'cycleCount', 'reports'],
      },
      isDeletable: false 
    },
    { 
      name: 'User', 
      screenPermissions: {
        dashboard: ['read'],
        inward: ['read', 'create'],
        inventory: ['read'],
        estimate: ['read', 'create'],
        gstSales: ['read', 'create'],
        logistics: ['read'],
      },
      submenuPermissions: {
        inward: ['stock', 'stickers'],
        inventory: ['details', 'cycleCount', 'reports'],
      },
      isDeletable: false 
    },
  ]);

  users = this.usersSignal.asReadonly();
  roles = this.rolesSignal.asReadonly();

  private getNextId(): number {
    const ids = this.users().map(u => u.id);
    return ids.length > 0 ? Math.max(...ids) + 1 : 1;
  }

  private generateEmployeeNo(role: string): string {
    let prefix: string;
    switch (role.toLowerCase()) {
      case 'admin':
        prefix = 'ADM';
        break;
      case 'manager':
        prefix = 'MGR';
        break;
      default:
        prefix = 'USR';
        break;
    }

    const roleUsers = this.users().filter(u => u.role === role);
    if (roleUsers.length === 0) {
      return `${prefix}-101`;
    }

    const maxNumber = roleUsers.reduce((max, user) => {
      const num = parseInt(user.employeeNo.split('-')[1], 10);
      return num > max ? num : max;
    }, 100);

    return `${prefix}-${maxNumber + 1}`;
  }

  findUserByUsername(username: string): User | undefined {
    return this.users().find(u => u.username === username);
  }

  addUser(user: Omit<User, 'id' | 'joiningDate' | 'employeeNo'>) {
    const newUser: User = { 
      ...user, 
      id: this.getNextId(),
      joiningDate: new Date().toLocaleDateString(),
      employeeNo: this.generateEmployeeNo(user.role)
    };
    this.usersSignal.update(users => [...users, newUser]);
  }
  
  updateUser(updatedUser: User) {
     const originalUser = this.users().find(u => u.id === updatedUser.id);
    if (originalUser && originalUser.role !== updatedUser.role) {
      updatedUser.employeeNo = this.generateEmployeeNo(updatedUser.role);
    }
    this.usersSignal.update(users => users.map(user => user.id === updatedUser.id ? updatedUser : user));
  }
  
  deleteUser(id: number) {
    this.usersSignal.update(users => users.filter(user => user.id !== id));
  }
  
  addRole(roleName: string): boolean {
    if (this.roles().some(r => r.name.toLowerCase() === roleName.toLowerCase())) {
        return false;
    }
    const newRole: Role = { 
      name: roleName, 
      screenPermissions: { dashboard: ['read'] }, 
      submenuPermissions: {
        inward: ['stock'],
        inventory: ['details']
      },
      isDeletable: true 
    };
    this.rolesSignal.update(roles => [...roles, newRole]);
    return true;
  }
  
  updateRole(oldName: string, newName: string) {
    this.rolesSignal.update(roles => roles.map(r => r.name === oldName ? { ...r, name: newName } : r));
    this.usersSignal.update(users => users.map(u => u.role === oldName ? { ...u, role: newName } : u));
  }

  deleteRole(roleName: string) {
    // Reassign users to 'User' role before deleting
    this.usersSignal.update(users => users.map(u => u.role === roleName ? { ...u, role: 'User'} : u));
    this.rolesSignal.update(roles => roles.filter(r => r.name !== roleName));
  }

  updateRoleScreenPermissions(roleName: string, screen: Screen, actions: ScreenAction[]) {
    this.rolesSignal.update(roles =>
      roles.map(role => {
        if (role.name === roleName) {
          const newPermissions = { ...role.screenPermissions, [screen]: actions };
          // If a screen has no permissions, remove its key for cleanliness
          if (actions.length === 0) {
            delete newPermissions[screen];
          }
          return { ...role, screenPermissions: newPermissions };
        }
        return role;
      })
    );
  }

  updateRoleSubmenuPermissions(roleName: string, screen: 'inward' | 'inventory', submenus: (InwardSubmenu | InventorySubmenu)[]) {
    this.rolesSignal.update(roles =>
      roles.map(role => {
        if (role.name === roleName) {
          const newSubmenuPermissions = {
             ...(role.submenuPermissions ?? {}),
             [screen]: submenus
          };
          return { ...role, submenuPermissions: newSubmenuPermissions };
        }
        return role;
      })
    );
  }
}