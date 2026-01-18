export type Screen = 'dashboard' | 'inward' | 'inventory' | 'creation' | 'admin' | 'estimate' | 'gstSales' | 'reports' | 'logistics';
export type ScreenAction = 'read' | 'create' | 'edit' | 'delete' | 'reverse';
export type InwardSubmenu = 'stock' | 'categories' | 'suppliers' | 'stickers';
export type InventorySubmenu = 'details' | 'cycleCount' | 'reports';

export interface Role {
  name: string;
  screenPermissions: {
    [key in Screen]?: ScreenAction[];
  };
  submenuPermissions?: {
    inward?: InwardSubmenu[];
    inventory?: InventorySubmenu[];
  };
  isDeletable?: boolean;
}