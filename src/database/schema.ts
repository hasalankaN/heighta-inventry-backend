import { sql } from 'drizzle-orm';
import type { Privilege } from '../auth/privileges';
import {
  boolean,
  check,
  date,
  index,
  numeric,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// ---------- enums ----------
export const uomEnum = pgEnum('uom', ['KG', 'L', 'UNIT', 'PACK', 'DRUM']);
export const docStatusEnum = pgEnum('doc_status', ['ACTIVE', 'CANCELLED']);
export const conversionDirectionEnum = pgEnum('conversion_direction', [
  'PACK_TO_LOOSE',
  'LOOSE_TO_PACK',
]);
export const movementTypeEnum = pgEnum('movement_type', [
  'PURCHASE',
  'SALE',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'CONVERT_IN',
  'CONVERT_OUT',
  'PRODUCTION_IN',
  'PRODUCTION_OUT',
  'REVERSAL',
]);

export const UOMS = uomEnum.enumValues;
export const DOC_STATUSES = docStatusEnum.enumValues;
export const CONVERSION_DIRECTIONS = conversionDirectionEnum.enumValues;
export const MOVEMENT_TYPES = movementTypeEnum.enumValues;
export type Uom = (typeof uomEnum.enumValues)[number];
export type DocStatus = (typeof docStatusEnum.enumValues)[number];
export type ConversionDirection =
  (typeof conversionDirectionEnum.enumValues)[number];
export type MovementType = (typeof movementTypeEnum.enumValues)[number];

// ---------- sequences (auto document numbers) ----------
export const transferNoSeq = pgSequence('transfer_no_seq', { startWith: 1 });
export const conversionNoSeq = pgSequence('conversion_no_seq', {
  startWith: 1,
});

// ---------- helpers ----------
const id = () => uuid('id').primaryKey().defaultRandom();
const timestamps = () => ({
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
const qty = (name: string) => numeric(name, { precision: 14, scale: 3 });

// ---------- users ----------
export const users = pgTable('users', {
  id: id(),
  username: varchar('username', { length: 100 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  isSuperAdmin: boolean('is_super_admin').notNull().default(false),
  allPrivileges: boolean('all_privileges').notNull().default(false),
  privileges: text('privileges')
    .array()
    .$type<Privilege[]>()
    .notNull()
    .default(sql`'{}'::text[]`),
  ...timestamps(),
});

// ---------- master data ----------
export const locations = pgTable('locations', {
  id: id(),
  code: varchar('code', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 200 }).notNull(),
  address: text('address').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps(),
});

export const brands = pgTable('brands', {
  id: id(),
  name: varchar('name', { length: 200 }).notNull().unique(),
  ...timestamps(),
});

export const chemicals = pgTable('chemicals', {
  id: id(),
  name: varchar('name', { length: 200 }).notNull().unique(),
  ...timestamps(),
});

export const items = pgTable('items', {
  id: id(),
  itemCode: varchar('item_code', { length: 50 }).notNull().unique(),
  itemName: varchar('item_name', { length: 200 }).notNull(),
  chemicalId: uuid('chemical_id').references(() => chemicals.id),
  brandId: uuid('brand_id').references(() => brands.id),
  uom: uomEnum('uom').notNull(),
  packSize: qty('pack_size'),
  packSizeUom: uomEnum('pack_size_uom'),
  isLoose: boolean('is_loose').notNull().default(false),
  // How much loose stock ONE unit of this item equals (in the loose item's UOM).
  looseEquivalent: qty('loose_equivalent'),
  lowStockAlertLevel: qty('low_stock_alert_level'),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps(),
});

export const suppliers = pgTable('suppliers', {
  id: id(),
  code: varchar('code', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 200 }).notNull(),
  address: text('address').notNull(),
  contactNo: varchar('contact_no', { length: 50 }).notNull(),
  email: varchar('email', { length: 255 }),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps(),
});

export const customers = pgTable('customers', {
  id: id(),
  code: varchar('code', { length: 50 }).notNull().unique(),
  name: varchar('name', { length: 200 }).notNull(),
  address: text('address').notNull(),
  contactNo: varchar('contact_no', { length: 50 }).notNull(),
  email: varchar('email', { length: 255 }),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps(),
});

// ---------- stock ----------
export const stock = pgTable(
  'stock',
  {
    id: id(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id),
    qty: qty('qty').notNull().default('0'),
    ...timestamps(),
  },
  (t) => [
    unique('stock_item_location_unique').on(t.itemId, t.locationId),
    check('stock_qty_non_negative', sql`${t.qty} >= 0`),
  ],
);

// ---------- purchases ----------
export const purchases = pgTable(
  'purchases',
  {
    id: id(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id),
    invNo: varchar('inv_no', { length: 100 }).notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    note: text('note'),
    status: docStatusEnum('status').notNull().default('ACTIVE'),
    ...timestamps(),
  },
  (t) => [unique('purchases_supplier_inv_unique').on(t.supplierId, t.invNo)],
);

export const purchaseLines = pgTable(
  'purchase_lines',
  {
    id: id(),
    purchaseId: uuid('purchase_id')
      .notNull()
      .references(() => purchases.id),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id),
    qty: qty('qty').notNull(),
    ...timestamps(),
  },
  (t) => [check('purchase_lines_qty_positive', sql`${t.qty} > 0`)],
);

// ---------- sales ----------
export const sales = pgTable('sales', {
  id: id(),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id),
  locationId: uuid('location_id')
    .notNull()
    .references(() => locations.id),
  invNo: varchar('inv_no', { length: 100 }).notNull().unique(),
  date: date('date', { mode: 'string' }).notNull(),
  note: text('note'),
  status: docStatusEnum('status').notNull().default('ACTIVE'),
  ...timestamps(),
});

export const saleLines = pgTable(
  'sale_lines',
  {
    id: id(),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id),
    qty: qty('qty').notNull(),
    ...timestamps(),
  },
  (t) => [check('sale_lines_qty_positive', sql`${t.qty} > 0`)],
);

// ---------- transfers ----------
export const transfers = pgTable(
  'transfers',
  {
    id: id(),
    transferNo: varchar('transfer_no', { length: 50 }).notNull().unique(),
    fromLocationId: uuid('from_location_id')
      .notNull()
      .references(() => locations.id),
    toLocationId: uuid('to_location_id')
      .notNull()
      .references(() => locations.id),
    date: date('date', { mode: 'string' }).notNull(),
    note: text('note'),
    status: docStatusEnum('status').notNull().default('ACTIVE'),
    ...timestamps(),
  },
  (t) => [check('transfers_locations_differ', sql`${t.fromLocationId} <> ${t.toLocationId}`)],
);

export const transferLines = pgTable(
  'transfer_lines',
  {
    id: id(),
    transferId: uuid('transfer_id')
      .notNull()
      .references(() => transfers.id),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id),
    qty: qty('qty').notNull(),
    ...timestamps(),
  },
  (t) => [check('transfer_lines_qty_positive', sql`${t.qty} > 0`)],
);

// ---------- conversions ----------
export const conversions = pgTable('conversions', {
  id: id(),
  conversionNo: varchar('conversion_no', { length: 50 }).notNull().unique(),
  locationId: uuid('location_id')
    .notNull()
    .references(() => locations.id),
  date: date('date', { mode: 'string' }).notNull(),
  direction: conversionDirectionEnum('direction').notNull(),
  fromItemId: uuid('from_item_id')
    .notNull()
    .references(() => items.id),
  fromQty: qty('from_qty').notNull(),
  toItemId: uuid('to_item_id')
    .notNull()
    .references(() => items.id),
  toQty: qty('to_qty').notNull(),
  // loose_equivalent of the packed item at the time of conversion
  factorUsed: qty('factor_used').notNull(),
  note: text('note'),
  status: docStatusEnum('status').notNull().default('ACTIVE'),
  ...timestamps(),
});

// ---------- productions (BOM) ----------
export const productions = pgTable('productions', {
  id: id(),
  jcNo: varchar('jc_no', { length: 100 }).notNull().unique(),
  locationId: uuid('location_id')
    .notNull()
    .references(() => locations.id),
  date: date('date', { mode: 'string' }).notNull(),
  outputItemId: uuid('output_item_id')
    .notNull()
    .references(() => items.id),
  outputQty: qty('output_qty').notNull(),
  note: text('note'),
  status: docStatusEnum('status').notNull().default('ACTIVE'),
  ...timestamps(),
});

export const productionLines = pgTable('production_lines', {
  id: id(),
  productionId: uuid('production_id')
    .notNull()
    .references(() => productions.id),
  itemId: uuid('item_id')
    .notNull()
    .references(() => items.id),
  qtyPerUnit: qty('qty_per_unit').notNull(),
  totalQty: qty('total_qty').notNull(),
  ...timestamps(),
});

// ---------- stock ledger (append-only) ----------
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: id(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id),
    qtyChange: qty('qty_change').notNull(),
    balanceAfter: qty('balance_after').notNull(),
    type: movementTypeEnum('type').notNull(),
    refType: varchar('ref_type', { length: 50 }).notNull(),
    refId: uuid('ref_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    date: date('date', { mode: 'string' }).notNull(),
    ...timestamps(),
  },
  (t) => [
    index('stock_movements_item_location_idx').on(t.itemId, t.locationId),
    index('stock_movements_ref_idx').on(t.refType, t.refId),
    index('stock_movements_date_idx').on(t.date),
  ],
);
