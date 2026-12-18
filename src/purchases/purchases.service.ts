import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, getTableColumns, gte, lte, sql } from 'drizzle-orm';
import { parseQty, toDb } from '../common/decimal.util';
import { offsetOf, pageResult, resolveSort, searchAny } from '../common/pagination';
import { rethrowDbError } from '../common/pg-error.util';
import { loadActiveItems, requireActiveLocation, requireActiveSupplier } from '../common/reference.helpers';
import { DATABASE_CONNECTION, Db, Executor } from '../database/database.module';
import { items, locations, purchaseLines, purchases, suppliers } from '../database/schema';
import { StockService } from '../stock/stock.service';
import { CreatePurchaseDto, ListPurchasesDto } from './dto/purchase.dto';

@Injectable()
export class PurchasesService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: Db,
    private readonly stock: StockService,
  ) {}

  async create(dto: CreatePurchaseDto, userId: string) {
    try {
      return await this.db.transaction(async (tx) => {
        await requireActiveSupplier(tx, dto.supplierId);
        await requireActiveLocation(tx, dto.locationId);
        const itemMap = await loadActiveItems(tx, dto.lines.map((l) => l.itemId));

        const lines = dto.lines.map((l, i) => {
          const item = itemMap.get(l.itemId)!;
          return {
            itemId: l.itemId,
            qty: parseQty(l.qty, item.uom, `Line ${i + 1} (${item.itemCode})`),
          };
        });

        const [doc] = await tx
          .insert(purchases)
          .values({
            supplierId: dto.supplierId,
            locationId: dto.locationId,
            invNo: dto.invNo,
            date: dto.date,
            note: dto.note ?? null,
            status: 'ACTIVE',
          })
          .returning();

        await tx.insert(purchaseLines).values(
          lines.map((l) => ({ purchaseId: doc.id, itemId: l.itemId, qty: toDb(l.qty) })),
        );

        await this.stock.applyMovements(
          tx,
          lines.map((l) => ({
            itemId: l.itemId,
            locationId: dto.locationId,
            qtyChange: l.qty,
            type: 'PURCHASE' as const,
            refType: 'purchase',
            refId: doc.id,
            userId,
            date: dto.date,
          })),
        );

        return this.getOne(tx, doc.id);
      });
    } catch (e) {
      rethrowDbError(e, `Invoice number "${dto.invNo}" already exists for this supplier`);
    }
  }

  async list(q: ListPurchasesDto) {
    const conds = [];
    if (q.supplierId) conds.push(eq(purchases.supplierId, q.supplierId));
    if (q.locationId) conds.push(eq(purchases.locationId, q.locationId));
    if (q.status) conds.push(eq(purchases.status, q.status));
    if (q.from) conds.push(gte(purchases.date, q.from));
    if (q.to) conds.push(lte(purchases.date, q.to));
    if (q.search) conds.push(searchAny([purchases.invNo, suppliers.name], q.search)!);
    const where = conds.length ? and(...conds) : undefined;

    const order = resolveSort(
      { date: purchases.date, invNo: purchases.invNo, createdAt: purchases.createdAt, status: purchases.status },
      q.sortBy, q.sortOrder, purchases.createdAt, 'desc',
    );

    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select({
          ...getTableColumns(purchases),
          supplierCode: suppliers.code,
          supplierName: suppliers.name,
          locationCode: locations.code,
          locationName: locations.name,
        })
        .from(purchases)
        .innerJoin(suppliers, eq(suppliers.id, purchases.supplierId))
        .innerJoin(locations, eq(locations.id, purchases.locationId))
        .where(where)
        .orderBy(order, purchases.id)
        .limit(q.limit)
        .offset(offsetOf(q)),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(purchases)
        .innerJoin(suppliers, eq(suppliers.id, purchases.supplierId))
        .where(where),
    ]);
    return pageResult(rows, count, q);
  }

  findOne(id: string) {
    return this.getOne(this.db, id);
  }

  private async getOne(ex: Executor, id: string) {
    const [row] = await ex
      .select({
        doc: purchases,
        supplierCode: suppliers.code,
        supplierName: suppliers.name,
        locationCode: locations.code,
        locationName: locations.name,
      })
      .from(purchases)
      .innerJoin(suppliers, eq(suppliers.id, purchases.supplierId))
      .innerJoin(locations, eq(locations.id, purchases.locationId))
      .where(eq(purchases.id, id))
      .limit(1);
    if (!row) throw new NotFoundException('Purchase not found');

    const lines = await ex
      .select({
        id: purchaseLines.id,
        itemId: purchaseLines.itemId,
        itemCode: items.itemCode,
        itemName: items.itemName,
        uom: items.uom,
        qty: purchaseLines.qty,
      })
      .from(purchaseLines)
      .innerJoin(items, eq(items.id, purchaseLines.itemId))
      .where(eq(purchaseLines.purchaseId, id));

    return {
      ...row.doc,
      supplier: { id: row.doc.supplierId, code: row.supplierCode, name: row.supplierName },
      location: { id: row.doc.locationId, code: row.locationCode, name: row.locationName },
      lines,
    };
  }

  /** Cancel = write reversal movements + mark the document CANCELLED (never delete). */
  async cancel(id: string, userId: string) {
    return this.db.transaction(async (tx) => {
      const [doc] = await tx.select().from(purchases).where(eq(purchases.id, id)).for('update');
      if (!doc) throw new NotFoundException('Purchase not found');
      if (doc.status === 'CANCELLED') throw new BadRequestException('Purchase is already cancelled');

      await this.stock.reverseDocument(tx, 'purchase', id, userId);
      await tx.update(purchases).set({ status: 'CANCELLED' }).where(eq(purchases.id, id));
      return this.getOne(tx, id);
    });
  }
}
