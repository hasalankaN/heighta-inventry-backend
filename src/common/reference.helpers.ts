import { BadRequestException, NotFoundException } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import { Executor } from '../database/database.module';
import { customers, items, locations, suppliers } from '../database/schema';

export type ItemRow = typeof items.$inferSelect;

/** Loads items and ensures they all exist and are active (for NEW documents). */
export async function loadActiveItems(
  ex: Executor,
  ids: string[],
): Promise<Map<string, ItemRow>> {
  const unique = [...new Set(ids)];
  const rows = await ex.select().from(items).where(inArray(items.id, unique));
  const map = new Map(rows.map((r) => [r.id, r]));
  for (const id of unique) {
    const it = map.get(id);
    if (!it) throw new NotFoundException(`Item not found: ${id}`);
    if (!it.isActive) {
      throw new BadRequestException(
        `Item "${it.itemName}" (${it.itemCode}) is inactive and cannot be used in new documents`,
      );
    }
  }
  return map;
}

export async function requireActiveLocation(ex: Executor, id: string, label = 'Location') {
  const [row] = await ex.select().from(locations).where(eq(locations.id, id)).limit(1);
  if (!row) throw new NotFoundException(`${label} not found: ${id}`);
  if (!row.isActive) {
    throw new BadRequestException(`${label} "${row.name}" (${row.code}) is inactive and cannot be used in new documents`);
  }
  return row;
}

export async function requireActiveSupplier(ex: Executor, id: string) {
  const [row] = await ex.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
  if (!row) throw new NotFoundException(`Supplier not found: ${id}`);
  if (!row.isActive) {
    throw new BadRequestException(`Supplier "${row.name}" (${row.code}) is inactive and cannot be used in new documents`);
  }
  return row;
}

export async function requireActiveCustomer(ex: Executor, id: string) {
  const [row] = await ex.select().from(customers).where(eq(customers.id, id)).limit(1);
  if (!row) throw new NotFoundException(`Customer not found: ${id}`);
  if (!row.isActive) {
    throw new BadRequestException(`Customer "${row.name}" (${row.code}) is inactive and cannot be used in new documents`);
  }
  return row;
}
