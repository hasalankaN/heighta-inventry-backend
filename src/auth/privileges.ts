import { SetMetadata } from '@nestjs/common';

export const ADMIN_SECTIONS = [
  { key: 'dashboard', label: 'Dashboard', description: 'View dashboard summary and metrics' },
  { key: 'locations', label: 'Locations', description: 'Manage warehouses and locations' },
  { key: 'brands', label: 'Brands', description: 'Manage chemical brands' },
  { key: 'chemicals', label: 'Chemicals', description: 'Manage chemical definitions' },
  { key: 'items', label: 'Items', description: 'Manage packed and loose items' },
  { key: 'suppliers', label: 'Suppliers', description: 'Manage suppliers' },
  { key: 'customers', label: 'Customers', description: 'Manage customers' },
  { key: 'stock', label: 'Stock', description: 'View current stock balances' },
  { key: 'stock_movements', label: 'Stock Movements', description: 'View stock ledger history' },
  { key: 'purchases', label: 'Purchases', description: 'Create, view, and cancel purchases' },
  { key: 'sales', label: 'Sales', description: 'Create, view, and cancel sales' },
  { key: 'transfers', label: 'Transfers', description: 'Create, view, and cancel transfers' },
  { key: 'conversions', label: 'Conversions', description: 'Create, view, and cancel pack/loose conversions' },
  { key: 'productions', label: 'Productions', description: 'Create, view, and cancel BOM productions' },
  { key: 'admins', label: 'Admin Management', description: 'Create admins and manage privileges' },
] as const;

export type Privilege = (typeof ADMIN_SECTIONS)[number]['key'];

export const PRIVILEGES = ADMIN_SECTIONS.map((s) => s.key) as [Privilege, ...Privilege[]];

export const REQUIRE_PRIVILEGE_KEY = 'requirePrivilege';

/** Restricts a controller or route to admins with the given section privilege (or all privileges). */
export const RequirePrivilege = (privilege: Privilege) =>
  SetMetadata(REQUIRE_PRIVILEGE_KEY, privilege);

export function hasPrivilege(
  user: { isSuperAdmin: boolean; allPrivileges: boolean; privileges: readonly string[] },
  required: Privilege,
): boolean {
  return user.isSuperAdmin || user.allPrivileges || user.privileges.includes(required);
}
