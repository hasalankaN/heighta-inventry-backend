import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, lte, sql } from 'drizzle-orm';
import {
  offsetOf,
  pageResult,
  resolveSort,
  searchAny,
} from '../common/pagination';
import { DATABASE_CONNECTION, Db } from '../database/database.module';
import { items, locations, stockMovements } from '../database/schema';
import { ListStockMovementsDto } from './dto/list-stock-movements.dto';

@Injectable()
export class StockMovementsService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Db) {}

  async list(q: ListStockMovementsDto) {
    const conds = [];
    if (q.itemId) conds.push(eq(stockMovements.itemId, q.itemId));
    if (q.locationId) conds.push(eq(stockMovements.locationId, q.locationId));
    if (q.type) conds.push(eq(stockMovements.type, q.type));
    if (q.from) conds.push(gte(stockMovements.date, q.from));
    if (q.to) conds.push(lte(stockMovements.date, q.to));
    if (q.search) conds.push(searchAny([items.itemCode, items.itemName], q.search)!);
    const where = conds.length ? and(...conds) : undefined;

    const order = resolveSort(
      { date: stockMovements.date, createdAt: stockMovements.createdAt, qtyChange: stockMovements.qtyChange, type: stockMovements.type },
      q.sortBy,
      q.sortOrder,
      stockMovements.createdAt,
      'desc',
    );

    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select({
          id: stockMovements.id,
          itemId: stockMovements.itemId,
          itemCode: items.itemCode,
          itemName: items.itemName,
          uom: items.uom,
          locationId: stockMovements.locationId,
          locationCode: locations.code,
          qtyChange: stockMovements.qtyChange,
          balanceAfter: stockMovements.balanceAfter,
          type: stockMovements.type,
          refType: stockMovements.refType,
          refId: stockMovements.refId,
          userId: stockMovements.userId,
          date: stockMovements.date,
          createdAt: stockMovements.createdAt,
        })
        .from(stockMovements)
        .innerJoin(items, eq(items.id, stockMovements.itemId))
        .innerJoin(locations, eq(locations.id, stockMovements.locationId))
        .where(where)
        .orderBy(order, stockMovements.id)
        .limit(q.limit)
        .offset(offsetOf(q)),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(stockMovements)
        .innerJoin(items, eq(items.id, stockMovements.itemId))
        .where(where),
    ]);
    return pageResult(rows, count, q);
  }
}
