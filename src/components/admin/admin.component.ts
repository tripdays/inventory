import { ChangeDetectionStrategy, Component, inject, signal, OnDestroy, effect, WritableSignal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { AdminService } from '../../services/admin.service';
import { AuthService } from '../../services/auth.service';
import { ExportService } from '../../services/export.service';
import { User } from '../../models/user.model';
import { Role, Screen, ScreenAction, InwardSubmenu, InventorySubmenu } from '../../models/role.model';
import { UiService } from '../../services/ui.service';
import { NotificationService } from '../../services/notification.service';
import { BackHandlerService, BackHandler } from '../../services/back-handler.service';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './admin.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminComponent implements OnDestroy {
  adminService = inject(AdminService);
  authService = inject(AuthService);
  private exportService = inject(ExportService);
  private uiService = inject(UiService);
  private notificationService = inject(NotificationService);
  private backHandlerService = inject(BackHandlerService);
  private fb: FormBuilder = inject(FormBuilder);
  
  users = this.adminService.users;
  roles = this.adminService.roles;
  allScreens: Screen[] = ['dashboard', 'inward', 'inventory', 'estimate', 'gstSales', 'reports', 'creation', 'admin', 'logistics'];
  allScreenActions: ScreenAction[] = ['read', 'create', 'edit', 'delete', 'reverse'];
  allInwardSubmenus: InwardSubmenu[] = ['stock', 'categories', 'suppliers', 'stickers'];
  allInventorySubmenus: InventorySubmenu[] = ['details', 'cycleCount', 'reports'];

  // User Modal Signals
  showUserModal = signal(false);
  isEditingUser = signal(false);
  selectedUser = signal<User | null>(null);
  currentDateForNewUser = '';

  // Role Modal Signals
  showRoleModal = signal(false);
  isEditingRole = signal(false);
  selectedRole = signal<Role | null>(null);

  // Fix: Use WritableSignal<boolean> as the type for the map key instead of `signal<boolean>`.
  private modalHandlers = new Map<WritableSignal<boolean>, BackHandler>();

  userForm = this.fb.group({
    fullName: ['', Validators.required],
    username: ['', Validators.required],
    password: [''],
    role: ['User', Validators.required],
    contact: [''],
    address: [''],
  });
  
  roleForm = this.fb.group({
      name: ['', Validators.required]
  });

  constructor() {
    this.setupModalBackHandlers();
  }

  ngOnDestroy(): void {
    this.modalHandlers.forEach(handler => this.backHandlerService.remove(handler));
  }

  private setupModalBackHandlers() {
    this.createModalHandler(this.showUserModal, () => this.closeUserModal());
    this.createModalHandler(this.showRoleModal, () => this.closeRoleModal());
  }

  // Fix: Use WritableSignal<boolean> as the type for the modalSignal parameter.
  private createModalHandler(modalSignal: WritableSignal<boolean>, closeFn: () => void) {
    const handler: BackHandler = () => {
      if (modalSignal()) {
        closeFn();
        return true;
      }
      return false;
    };
    this.modalHandlers.set(modalSignal, handler);
    effect(() => {
      if (modalSignal()) {
        this.backHandlerService.push(handler);
      } else {
        this.backHandlerService.remove(handler);
      }
    });
  }

  // User Actions
  openAddUserModal() {
    this.isEditingUser.set(false);
    this.selectedUser.set(null);
    this.userForm.reset({ role: 'User' });
    this.userForm.get('password')?.setValidators([Validators.required, Validators.minLength(6)]);
    this.userForm.updateValueAndValidity();
    this.currentDateForNewUser = new Date().toLocaleDateString();
    this.showUserModal.set(true);
  }

  openEditUserModal(user: User) {
    this.isEditingUser.set(true);
    this.selectedUser.set(user);
    this.userForm.patchValue(user);
    this.userForm.get('password')?.clearValidators();
    this.userForm.get('password')?.setValue('');
    this.userForm.get('password')?.updateValueAndValidity();
    this.showUserModal.set(true);
  }

  closeUserModal() {
    this.showUserModal.set(false);
  }

  onUserSubmit() {
    if (this.userForm.invalid) return;

    if (this.isEditingUser() && this.selectedUser()) {
       const formValue = this.userForm.value;
       const updatedData: Partial<User> = {
        fullName: formValue.fullName!,
        username: formValue.username!,
        role: formValue.role!,
        contact: formValue.contact!,
        address: formValue.address!,
       };

       if (formValue.password) {
        updatedData.password = formValue.password;
       }
       
       const updatedUser = { ...this.selectedUser()!, ...updatedData };
       this.adminService.updateUser(updatedUser);
       this.notificationService.showSuccess('User updated successfully.');

    } else {
      const newUser: Omit<User, 'id' | 'joiningDate' | 'employeeNo'> = {
        fullName: this.userForm.value.fullName!,
        username: this.userForm.value.username!,
        password: this.userForm.value.password!,
        role: this.userForm.value.role!,
        contact: this.userForm.value.contact!,
        address: this.userForm.value.address!,
      };
      this.adminService.addUser(newUser);
      this.notificationService.showSuccess('User added successfully.');
    }
    this.closeUserModal();
  }

  async deleteUser(id: number) {
    const confirmed = await this.uiService.confirmDelete(
      'Delete User',
      'Are you sure you want to delete this user? This action cannot be undone.'
    );
    if (confirmed) {
      this.adminService.deleteUser(id);
      this.notificationService.showSuccess('User deleted successfully.');
    }
  }

  // Role Actions
  openAddRoleModal() {
      this.isEditingRole.set(false);
      this.selectedRole.set(null);
      this.roleForm.reset();
      this.showRoleModal.set(true);
  }

  openEditRoleModal(role: Role) {
      this.isEditingRole.set(true);
      this.selectedRole.set(role);
      this.roleForm.setValue({ name: role.name });
      this.showRoleModal.set(true);
  }
  
  closeRoleModal() {
      this.showRoleModal.set(false);
  }
  
  onRoleSubmit() {
      if (this.roleForm.invalid) return;
      const roleName = this.roleForm.value.name!;
      
      if(this.isEditingRole() && this.selectedRole()) {
          this.adminService.updateRole(this.selectedRole()!.name, roleName);
          this.notificationService.showSuccess(`Role updated to "${roleName}".`);
      } else {
          const success = this.adminService.addRole(roleName);
           if (success) {
            this.notificationService.showSuccess(`Role "${roleName}" created.`);
          } else {
            this.notificationService.showError(`Role "${roleName}" already exists.`);
          }
      }
      this.closeRoleModal();
  }
  
  async deleteRole(role: Role) {
      const confirmed = await this.uiService.confirmDelete(
        `Delete Role: ${role.name}`,
        `Are you sure you want to delete the "${role.name}" role? All users with this role will be reassigned to the "User" role.`
      );
      if (confirmed) {
          this.adminService.deleteRole(role.name);
          this.notificationService.showSuccess(`Role "${role.name}" deleted.`);
      }
  }

  onPermissionChange(role: Role, screen: Screen, action: ScreenAction, event: Event) {
    const isChecked = (event.target as HTMLInputElement).checked;
    const currentActions = role.screenPermissions[screen] ?? [];
    let newActions: ScreenAction[];

    if (isChecked) {
      newActions = [...currentActions, action];
      // If create, edit, delete, or reverse is checked, ensure read is also checked.
      if (action !== 'read' && !newActions.includes('read')) {
        newActions.push('read');
      }
    } else {
      newActions = currentActions.filter(a => a !== action);
      // If read is unchecked, uncheck everything else.
      if (action === 'read') {
        newActions = [];
      }
    }
    this.adminService.updateRoleScreenPermissions(role.name, screen, newActions);
  }

  onSubmenuPermissionChange(role: Role, screen: 'inward' | 'inventory', submenu: InwardSubmenu | InventorySubmenu, event: Event) {
    const isChecked = (event.target as HTMLInputElement).checked;
    const currentSubmenus = role.submenuPermissions?.[screen] ?? [];
    let newSubmenus: (InwardSubmenu | InventorySubmenu)[];

    if (isChecked) {
      newSubmenus = [...currentSubmenus, submenu];
    } else {
      newSubmenus = currentSubmenus.filter(s => s !== submenu);
    }
    this.adminService.updateRoleSubmenuPermissions(role.name, screen, newSubmenus);
  }

  exportUsersToCSV() {
    // Exclude password from export for security
    const usersToExport = this.adminService.users().map(({ password, ...user }) => user);
    const headers = ['employeeNo', 'fullName', 'username', 'role', 'contact', 'address', 'joiningDate'];
    this.exportService.exportToCSV(usersToExport, 'users', headers);
  }

  formatActionLabel(action: ScreenAction): string {
    switch (action) {
      case 'read': return 'Read Only';
      case 'create': return 'Create';
      case 'edit': return 'Edit';
      case 'delete': return 'Delete';
      case 'reverse': return 'Reverse';
    }
  }

  formatInwardSubmenuLabel(submenu: InwardSubmenu): string {
    switch (submenu) {
      case 'stock': return 'Stock In';
      case 'categories': return 'Categories';
      case 'suppliers': return 'Suppliers';
      case 'stickers': return 'Stickers';
    }
  }

  formatInventorySubmenuLabel(submenu: InventorySubmenu): string {
    switch (submenu) {
      case 'details': return 'Stock Details';
      case 'cycleCount': return 'Cycle Count';
      case 'reports': return 'Reports';
    }
  }
}