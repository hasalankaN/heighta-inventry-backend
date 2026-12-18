import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, getTableColumns, gte, lte, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { parseQty, toDb } from '../common/decimal.util';
import { nextDocNo } from '../common/doc-no.util';
import { offsetOf, pageResult, resolveSort, searchAny } from '../common/pagination';
import { rethrowDbError } from '../common/pg-error.util';
import { loadActiveItems, requireActiveLocation } from '../common/reference.helpers';
import { DATABASE_CONNECTION, Db, Executor } from '../database/database.module';
import { items, locations, transferLines, transfers } from '../database/schema';
import { StockService } from '../stock/stock.service';
import { CreateTransferDto, ListTransfersDto } from './dto/transfer.dto';

const fromLoc = alias(locations, 'from_loc');
const toLoc = alias(locations, 'to_loc');

@Injectable()
export class TransfersService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: Db,
    private readonly stock: StockService,
  ) {}

  async create(dto: CreateTransferDto, userId: string) {
    if (dto.fromLocationId === dto.toLocationId) {
      throw new BadRequestException('From and to locations must be different');
    }
    try {
      return await this.db.transaction(async (tx) => {
        await requireActiveLocation(tx, dto.fromLocationId, 'From location');
        await requireActiveLocation(tx, dto.toLocationId, 'To location');
        const itemMap = await loadActiveItems(tx, dto.lines.map((l) => l.itemId));

        const lines = dto.lines.map((l, i) => {
          const item = itemMap.get(l.itemId)!;
          return {
            itemId: l.itemId,
            qty: parseQty(l.qty, item.uom, `Line ${i + 1} (${item.itemCode})`),
          };
        });

        const transferNo = await nextDocNo(tx, 'transfer_no_seq', 'TRF');
        const [doc] = await tx
          .insert(transfers)
          .values({
            transferNo,
            fromLocationId: dto.fromLocationId,
            toLocationId: dto.toLocationId,
            date: dto.date,
            note: dto.note ?? null,
            status: 'ACTIVE',
          })
          .returning();

        await tx.insert(transferLines).values(
          lines.map((l) => ({ transferId: doc.id, itemId: l.itemId, qty: toDb(l.qty) })),
        );

        const base = { refType: 'transfer', refId: doc.id, userId, date: dto.date };
        await this.stock.applyMovements(tx, [
          ...lines.map((l) => ({
            ...base,
            itemId: l.itemId,
            locationId: dto.fromLocationId,
            qtyChange: l.qty.neg(),
            type: 'TRANSFER_OUT' as const,
          })),
          ...lines.map((l) => ({
            ...base,
            itemId: l.itemId,
            locationId: dto.toLocationId,
            qtyChange: l.qty,
            type: 'TRANSFER_IN' as const,
          })),
        ]);

        return this.getOne(tx, doc.id);
      });
    } catch (e) {
      rethrowDbError(e, 'Transfer number already exists');
    }
  }

  async list(q: ListTransfersDto) {
    const conds = [];
    if (q.fromLocationId) conds.push(eq(transfers.fromLocationId, q.fromLocationId));
    if (q.toLocationId) conds.push(eq(transfers.toLocationId, q.toLocationId));
    if (q.status) conds.push(eq(transfers.status, q.status));
    if (q.from) conds.push(gte(transfers.date, q.from));
    if (q.to) conds.push(lte(transfers.date, q.to));
    if (q.search) conds.push(searchAny([transfers.transferNo], q.search)!);
    const where = conds.length ? and(...conds) : undefined;

    const order = resolveSort(
      { date: transfers.date, transferNo: transfers.transferNo, createdAt: transfers.createdAt, status: transfers.status },
      q.sortBy, q.sortOrder, transfers.createdAt, 'desc',
    );

    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select({
          ...getTableColumns(transfers),
          fromLocationCode: fromLoc.code,
          toLocationCode: toLoc.code,
        })
        .from(transfers)
        .innerJoin(fromLoc, eq(fromLoc.id, transfers.fromLocationId))
        .innerJoin(toLoc, eq(toLoc.id, transfers.toLocationId))
        .where(where)
        .orderBy(order, transfers.id)
        .limit(q.limit)
        .offset(offsetOf(q)),
      this.db.select({ count: sql<number>`count(*)::int` }).from(transfers).where(where),
    ]);
    return pageResult(rows, count, q);
  }

  findOne(id: string) {
    return this.getOne(this.db, id);
  }

  private async getOne(ex: Executor, id: string) {
    const [row] = await ex
      .select({
        doc: transfers,
        fromCode: fromLoc.code,
        fromName: fromLoc.name,
        toCode: toLoc.code,
        toName: toLoc.name,
      })
      .from(transfers)
      .innerJoin(fromLoc, eq(fromLoc.id, transfers.fromLocationId))
      .innerJoin(toLoc, eq(toLoc.id, transfers.toLocationId))
      .where(eq(transfers.id, id))
      .limit(1);
    if (!row) throw new NotFoundException('Transfer not found');

    const lines = await ex
      .select({
        id: transferLines.id,
        itemId: transferLines.itemId,
        itemCode: items.itemCode,
        itemName: items.itemName,
        uom: items.uom,
        qty: transferLines.qty,
      })
      .from(transferLines)
      .innerJoin(items, eq(items.id, transferLines.itemId))
      .where(eq(transferLines.transferId, id));

    return {
      ...row.doc,
      fromLocation: { id: row.doc.fromLocationId, code: row.fromCode, name: row.fromName },
      toLocation: { id: row.doc.toLocationId, code: row.toCode, name: row.toName },
      lines,
    };
  }

  async cancel(id: string, userId: string) {
    return this.db.transaction(async (tx) => {
      const [doc] = await tx.select().from(transfers).where(eq(transfers.id, id)).for('update');
      if (!doc) throw new NotFoundException('Transfer not found');
      if (doc.status === 'CANCELLED') throw new BadRequestException('Transfer is already cancelled');

      await this.stock.reverseDocument(tx, 'transfer', id, userId);
      await tx.update(transfers).set({ status: 'CANCELLED' }).where(eq(transfers.id, id));
      return this.getOne(tx, id);
    });
  }
}
