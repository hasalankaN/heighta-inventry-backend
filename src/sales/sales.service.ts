import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, getTableColumns, gte, lte, sql } from 'drizzle-orm';
import { parseQty, toDb } from '../common/decimal.util';
import { offsetOf, pageResult, resolveSort, searchAny } from '../common/pagination';
import { rethrowDbError } from '../common/pg-error.util';
import { loadActiveItems, requireActiveLocation, requireActiveCustomer } from '../common/reference.helpers';
import { DATABASE_CONNECTION, Db, Executor } from '../database/database.module';
import { items, locations, saleLines, sales, customers } from '../database/schema';
import { StockService } from '../stock/stock.service';
import { CreateSaleDto, ListSalesDto } from './dto/sale.dto';

@Injectable()
export class SalesService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: Db,
    private readonly stock: StockService,
  ) {}

  async create(dto: CreateSaleDto, userId: string) {
    try {
      return await this.db.transaction(async (tx) => {
        await requireActiveCustomer(tx, dto.customerId);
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
          .insert(sales)
          .values({
            customerId: dto.customerId,
            locationId: dto.locationId,
            invNo: dto.invNo,
            date: dto.date,
            note: dto.note ?? null,
            status: 'ACTIVE',
          })
          .returning();

        await tx.insert(saleLines).values(
          lines.map((l) => ({ saleId: doc.id, itemId: l.itemId, qty: toDb(l.qty) })),
        );

        await this.stock.applyMovements(
          tx,
          lines.map((l) => ({
            itemId: l.itemId,
            locationId: dto.locationId,
            qtyChange: l.qty.neg(),
            type: 'SALE' as const,
            refType: 'sale',
            refId: doc.id,
            userId,
            date: dto.date,
          })),
        );

        return this.getOne(tx, doc.id);
      });
    } catch (e) {
      rethrowDbError(e, `Invoice number "${dto.invNo}" already exists`);
    }
  }

  async list(q: ListSalesDto) {
    const conds = [];
    if (q.customerId) conds.push(eq(sales.customerId, q.customerId));
    if (q.locationId) conds.push(eq(sales.locationId, q.locationId));
    if (q.status) conds.push(eq(sales.status, q.status));
    if (q.from) conds.push(gte(sales.date, q.from));
    if (q.to) conds.push(lte(sales.date, q.to));
    if (q.search) conds.push(searchAny([sales.invNo, customers.name], q.search)!);
    const where = conds.length ? and(...conds) : undefined;

    const order = resolveSort(
      { date: sales.date, invNo: sales.invNo, createdAt: sales.createdAt, status: sales.status },
      q.sortBy, q.sortOrder, sales.createdAt, 'desc',
    );

    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select({
          ...getTableColumns(sales),
          customerCode: customers.code,
          customerName: customers.name,
          locationCode: locations.code,
          locationName: locations.name,
        })
        .from(sales)
        .innerJoin(customers, eq(customers.id, sales.customerId))
        .innerJoin(locations, eq(locations.id, sales.locationId))
        .where(where)
        .orderBy(order, sales.id)
        .limit(q.limit)
        .offset(offsetOf(q)),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(sales)
        .innerJoin(customers, eq(customers.id, sales.customerId))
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
        doc: sales,
        customerCode: customers.code,
        customerName: customers.name,
        locationCode: locations.code,
        locationName: locations.name,
      })
      .from(sales)
      .innerJoin(customers, eq(customers.id, sales.customerId))
      .innerJoin(locations, eq(locations.id, sales.locationId))
      .where(eq(sales.id, id))
      .limit(1);
    if (!row) throw new NotFoundException('Sale not found');

    const lines = await ex
      .select({
        id: saleLines.id,
        itemId: saleLines.itemId,
        itemCode: items.itemCode,
        itemName: items.itemName,
        uom: items.uom,
        qty: saleLines.qty,
      })
      .from(saleLines)
      .innerJoin(items, eq(items.id, saleLines.itemId))
      .where(eq(saleLines.saleId, id));

    return {
      ...row.doc,
      customer: { id: row.doc.customerId, code: row.customerCode, name: row.customerName },
      location: { id: row.doc.locationId, code: row.locationCode, name: row.locationName },
      lines,
    };
  }

  /** Cancel = write reversal movements + mark the document CANCELLED (never delete). */
  async cancel(id: string, userId: string) {
    return this.db.transaction(async (tx) => {
      const [doc] = await tx.select().from(sales).where(eq(sales.id, id)).for('update');
      if (!doc) throw new NotFoundException('Sale not found');
      if (doc.status === 'CANCELLED') throw new BadRequestException('Sale is already cancelled');

      await this.stock.reverseDocument(tx, 'sale', id, userId);
      await tx.update(sales).set({ status: 'CANCELLED' }).where(eq(sales.id, id));
      return this.getOne(tx, id);
    });
  }
}
