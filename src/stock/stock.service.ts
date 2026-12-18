import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { and, eq, ne, sql } from 'drizzle-orm';
import { Decimal, fmt, toDb } from '../common/decimal.util';
import {
  offsetOf,
  pageResult,
  resolveSort,
  searchAny,
} from '../common/pagination';
import {
  DATABASE_CONNECTION,
  Db,
  Executor,
  Tx,
} from '../database/database.module';
import {
  items,
  locations,
  MovementType,
  stock,
  stockMovements,
} from '../database/schema';
import { ListStockDto } from './dto/list-stock.dto';

export interface MovementInput {
  itemId: string;
  locationId: string;
  /** Signed change: positive adds stock, negative removes it. */
  qtyChange: Decimal;
  type: MovementType;
  refType: string;
  refId: string;
  userId: string;
  /** YYYY-MM-DD */
  date: string;
}

@Injectable()
export class StockService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Db) {}

  /**
   * THE single entry point for every stock change.
   * Must be called inside a transaction (`tx`).
   *
   * 1. nets the movements per (location, item)
   * 2. locks the affected stock rows with SELECT ... FOR UPDATE in a stable (sorted) order
   * 3. rejects if any resulting balance would be negative (nothing is written)
   * 4. appends ledger rows (with balance_after) and updates the stock rows
   */
  async applyMovements(
    tx: Tx,
    movements: MovementInput[],
    opts: { reversal?: boolean } = {},
  ): Promise<void> {
    if (movements.length === 0) return;

    const net = new Map<string, { itemId: string; locationId: string; net: Decimal }>();
    for (const m of movements) {
      const key = `${m.locationId}:${m.itemId}`;
      const cur = net.get(key);
      if (cur) cur.net = cur.net.plus(m.qtyChange);
      else net.set(key, { itemId: m.itemId, locationId: m.locationId, net: m.qtyChange });
    }
    const keys = [...net.keys()].sort(); // stable lock order -> no deadlocks

    // make sure a row exists for every key, then lock them in order
    for (const key of keys) {
      const { itemId, locationId } = net.get(key)!;
      await tx
        .insert(stock)
        .values({ itemId, locationId, qty: '0' })
        .onConflictDoNothing({ target: [stock.itemId, stock.locationId] });
    }
    const balances = new Map<string, Decimal>();
    for (const key of keys) {
      const { itemId, locationId } = net.get(key)!;
      const [row] = await tx
        .select({ qty: stock.qty })
        .from(stock)
        .where(and(eq(stock.itemId, itemId), eq(stock.locationId, locationId)))
        .for('update');
      balances.set(key, new Decimal(row.qty));
    }

    // check everything BEFORE writing anything
    for (const key of keys) {
      const { itemId, locationId, net: change } = net.get(key)!;
      const available = balances.get(key)!;
      if (available.plus(change).lt(0)) {
        throw await this.insufficientError(tx, itemId, locationId, available, change.neg(), !!opts.reversal);
      }
    }

    // ledger + stock rows
    const running = new Map(balances);
    const ledgerRows = movements.map((m) => {
      const key = `${m.locationId}:${m.itemId}`;
      const balance = running.get(key)!.plus(m.qtyChange);
      running.set(key, balance);
      return {
        itemId: m.itemId,
        locationId: m.locationId,
        qtyChange: toDb(m.qtyChange),
        balanceAfter: toDb(balance),
        type: m.type,
        refType: m.refType,
        refId: m.refId,
        userId: m.userId,
        date: m.date,
      };
    });
    await tx.insert(stockMovements).values(ledgerRows);

    for (const key of keys) {
      const { itemId, locationId } = net.get(key)!;
      await tx
        .update(stock)
        .set({ qty: toDb(running.get(key)!) })
        .where(and(eq(stock.itemId, itemId), eq(stock.locationId, locationId)));
    }
  }

  /**
   * Cancels a posted document's stock effect by writing opposite REVERSAL movements.
   * Fails (and the caller's transaction rolls back) if stock would go negative.
   */
  async reverseDocument(tx: Tx, refType: string, refId: string, userId: string): Promise<void> {
    const original = await tx
      .select()
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.refType, refType),
          eq(stockMovements.refId, refId),
          ne(stockMovements.type, 'REVERSAL'),
        ),
      );
    const today = new Date().toISOString().slice(0, 10);
    await this.applyMovements(
      tx,
      original.map((o) => ({
        itemId: o.itemId,
        locationId: o.locationId,
        qtyChange: new Decimal(o.qtyChange).neg(),
        type: 'REVERSAL' as const,
        refType,
        refId,
        userId,
        date: today,
      })),
      { reversal: true },
    );
  }

  /** Current balance (0 if no row). Not locked - used for previews. */
  async getAvailable(ex: Executor, itemId: string, locationId: string): Promise<Decimal> {
    const [row] = await ex
      .select({ qty: stock.qty })
      .from(stock)
      .where(and(eq(stock.itemId, itemId), eq(stock.locationId, locationId)))
      .limit(1);
    return new Decimal(row?.qty ?? 0);
  }

  private async insufficientError(
    ex: Executor,
    itemId: string,
    locationId: string,
    available: Decimal,
    required: Decimal,
    reversal: boolean,
  ) {
    const [item] = await ex.select().from(items).where(eq(items.id, itemId)).limit(1);
    const [loc] = await ex.select().from(locations).where(eq(locations.id, locationId)).limit(1);
    const detail =
      `Insufficient stock for item "${item?.itemName}" (${item?.itemCode}) at location ` +
      `"${loc?.name}" (${loc?.code}): available ${fmt(available)}, required ${fmt(required)}`;
    return new BadRequestException(
      reversal
        ? `Cannot cancel: the reversal would make stock negative. ${detail}`
        : detail,
    );
  }

  // ---------- GET /stock ----------
  async list(q: ListStockDto) {
    const conds = [];
    if (q.itemId) conds.push(eq(stock.itemId, q.itemId));
    if (q.locationId) conds.push(eq(stock.locationId, q.locationId));
    if (q.search) conds.push(searchAny([items.itemCode, items.itemName], q.search)!);
    const where = conds.length ? and(...conds) : undefined;

    const order = resolveSort(
      {
        itemCode: items.itemCode,
        itemName: items.itemName,
        locationCode: locations.code,
        qty: stock.qty,
        updatedAt: stock.updatedAt,
      },
      q.sortBy,
      q.sortOrder,
      items.itemCode,
    );

    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select({
          itemId: stock.itemId,
          itemCode: items.itemCode,
          itemName: items.itemName,
          uom: items.uom,
          chemicalId: items.chemicalId,
          locationId: stock.locationId,
          locationCode: locations.code,
          locationName: locations.name,
          qty: stock.qty,
          updatedAt: stock.updatedAt,
        })
        .from(stock)
        .innerJoin(items, eq(items.id, stock.itemId))
        .innerJoin(locations, eq(locations.id, stock.locationId))
        .where(where)
        .orderBy(order, locations.code)
        .limit(q.limit)
        .offset(offsetOf(q)),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(stock)
        .innerJoin(items, eq(items.id, stock.itemId))
        .innerJoin(locations, eq(locations.id, stock.locationId))
        .where(where),
    ]);
    return pageResult(rows, count, q);
  }
}
