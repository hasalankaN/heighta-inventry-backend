import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, getTableColumns, gte, lte, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { D, Decimal, fmt, parseQty, toDb } from '../common/decimal.util';
import { nextDocNo } from '../common/doc-no.util';
import { offsetOf, pageResult, resolveSort, searchAny } from '../common/pagination';
import { rethrowDbError } from '../common/pg-error.util';
import { ItemRow, loadActiveItems, requireActiveLocation } from '../common/reference.helpers';
import { DATABASE_CONNECTION, Db, Executor } from '../database/database.module';
import { conversions, items, locations } from '../database/schema';
import { StockService } from '../stock/stock.service';
import { CreateConversionDto, ListConversionsDto } from './dto/conversion.dto';

const fromItem = alias(items, 'from_item');
const toItem = alias(items, 'to_item');

interface ConversionPlan {
  from: ItemRow;
  to: ItemRow;
  fromQty: Decimal;
  toQty: Decimal;
  factor: Decimal;
}

@Injectable()
export class ConversionsService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: Db,
    private readonly stock: StockService,
  ) {}

  /**
   * All conversion rules + maths live here. The client only ever sends fromQty;
   * toQty is ALWAYS computed by the backend.
   */
  private async compute(ex: Executor, dto: CreateConversionDto): Promise<ConversionPlan> {
    if (dto.fromItemId === dto.toItemId) {
      throw new BadRequestException('From and to items must be different');
    }
    const map = await loadActiveItems(ex, [dto.fromItemId, dto.toItemId]);
    const from = map.get(dto.fromItemId)!;
    const to = map.get(dto.toItemId)!;

    if (!from.chemicalId || from.chemicalId !== to.chemicalId) {
      throw new BadRequestException(
        `Cannot convert "${from.itemName}" to "${to.itemName}": both items must belong to the same chemical`,
      );
    }
    if (from.isLoose === to.isLoose) {
      throw new BadRequestException('Exactly one of the two items must be loose');
    }

    let pack: ItemRow;
    let loose: ItemRow;
    if (dto.direction === 'PACK_TO_LOOSE') {
      if (from.isLoose) {
        throw new BadRequestException('For PACK_TO_LOOSE the "from" item must be the packed item and the "to" item must be loose');
      }
      pack = from;
      loose = to;
    } else {
      if (!from.isLoose) {
        throw new BadRequestException('For LOOSE_TO_PACK the "from" item must be loose and the "to" item must be the packed item');
      }
      pack = to;
      loose = from;
    }

    if (!pack.looseEquivalent || D(pack.looseEquivalent).lte(0)) {
      throw new BadRequestException(
        `Item "${pack.itemName}" (${pack.itemCode}) has no loose equivalent. Set it on the item before converting`,
      );
    }
    const factor = D(pack.looseEquivalent);
    const fromQty = parseQty(dto.fromQty, from.uom, 'From quantity');

    let toQty: Decimal;
    if (dto.direction === 'PACK_TO_LOOSE') {
      toQty = fromQty.times(factor);
    } else {
      const packs = fromQty.div(factor);
      if (!packs.isInteger()) {
        const lower = packs.floor();
        const upper = packs.ceil();
        const options: string[] = [];
        if (lower.gt(0)) {
          options.push(`${fmt(lower.times(factor))} ${loose.uom} (${fmt(lower)} x ${pack.itemName})`);
        }
        options.push(`${fmt(upper.times(factor))} ${loose.uom} (${fmt(upper)} x ${pack.itemName})`);
        throw new BadRequestException(
          `${fmt(fromQty)} ${loose.uom} is not a whole number of "${pack.itemName}" ` +
            `(1 = ${fmt(factor)} ${loose.uom}). Nearest valid quantities: ${options.join(' or ')}`,
        );
      }
      toQty = packs;
    }
    // validates decimals / whole-number rules for the item that receives stock
    toQty = parseQty(toQty.toFixed(), to.uom, 'Result quantity');

    return { from, to, fromQty, toQty, factor };
  }

  /** Calculates + checks stock. Saves nothing. */
  async preview(dto: CreateConversionDto) {
    await requireActiveLocation(this.db, dto.locationId);
    const plan = await this.compute(this.db, dto);
    const available = await this.stock.getAvailable(this.db, plan.from.id, dto.locationId);
    return {
      direction: dto.direction,
      fromItem: { id: plan.from.id, itemCode: plan.from.itemCode, itemName: plan.from.itemName, uom: plan.from.uom },
      toItem: { id: plan.to.id, itemCode: plan.to.itemCode, itemName: plan.to.itemName, uom: plan.to.uom },
      fromQty: fmt(plan.fromQty),
      toQty: fmt(plan.toQty),
      factorUsed: fmt(plan.factor),
      stock: {
        available: fmt(available),
        required: fmt(plan.fromQty),
        sufficient: available.gte(plan.fromQty),
      },
    };
  }

  async create(dto: CreateConversionDto, userId: string) {
    try {
      return await this.db.transaction(async (tx) => {
        await requireActiveLocation(tx, dto.locationId);
        const plan = await this.compute(tx, dto);
        const conversionNo = await nextDocNo(tx, 'conversion_no_seq', 'CNV');

        const [doc] = await tx
          .insert(conversions)
          .values({
            conversionNo,
            locationId: dto.locationId,
            date: dto.date,
            direction: dto.direction,
            fromItemId: plan.from.id,
            fromQty: toDb(plan.fromQty),
            toItemId: plan.to.id,
            toQty: toDb(plan.toQty),
            factorUsed: toDb(plan.factor), // keeps history correct if the item is edited later
            note: dto.note ?? null,
            status: 'ACTIVE',
          })
          .returning();

        const base = { locationId: dto.locationId, refType: 'conversion', refId: doc.id, userId, date: dto.date };
        await this.stock.applyMovements(tx, [
          { ...base, itemId: plan.from.id, qtyChange: plan.fromQty.neg(), type: 'CONVERT_OUT' },
          { ...base, itemId: plan.to.id, qtyChange: plan.toQty, type: 'CONVERT_IN' },
        ]);

        return this.getOne(tx, doc.id);
      });
    } catch (e) {
      rethrowDbError(e, 'Conversion number already exists');
    }
  }

  async list(q: ListConversionsDto) {
    const conds = [];
    if (q.locationId) conds.push(eq(conversions.locationId, q.locationId));
    if (q.direction) conds.push(eq(conversions.direction, q.direction));
    if (q.status) conds.push(eq(conversions.status, q.status));
    if (q.from) conds.push(gte(conversions.date, q.from));
    if (q.to) conds.push(lte(conversions.date, q.to));
    if (q.search) conds.push(searchAny([conversions.conversionNo, fromItem.itemName, toItem.itemName], q.search)!);
    const where = conds.length ? and(...conds) : undefined;

    const order = resolveSort(
      { date: conversions.date, conversionNo: conversions.conversionNo, createdAt: conversions.createdAt, status: conversions.status },
      q.sortBy, q.sortOrder, conversions.createdAt, 'desc',
    );

    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select({
          ...getTableColumns(conversions),
          locationCode: locations.code,
          fromItemName: fromItem.itemName,
          toItemName: toItem.itemName,
        })
        .from(conversions)
        .innerJoin(locations, eq(locations.id, conversions.locationId))
        .innerJoin(fromItem, eq(fromItem.id, conversions.fromItemId))
        .innerJoin(toItem, eq(toItem.id, conversions.toItemId))
        .where(where)
        .orderBy(order, conversions.id)
        .limit(q.limit)
        .offset(offsetOf(q)),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(conversions)
        .innerJoin(fromItem, eq(fromItem.id, conversions.fromItemId))
        .innerJoin(toItem, eq(toItem.id, conversions.toItemId))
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
        ...getTableColumns(conversions),
        locationCode: locations.code,
        locationName: locations.name,
        fromItemCode: fromItem.itemCode,
        fromItemName: fromItem.itemName,
        fromUom: fromItem.uom,
        toItemCode: toItem.itemCode,
        toItemName: toItem.itemName,
        toUom: toItem.uom,
      })
      .from(conversions)
      .innerJoin(locations, eq(locations.id, conversions.locationId))
      .innerJoin(fromItem, eq(fromItem.id, conversions.fromItemId))
      .innerJoin(toItem, eq(toItem.id, conversions.toItemId))
      .where(eq(conversions.id, id))
      .limit(1);
    if (!row) throw new NotFoundException('Conversion not found');
    return row;
  }

  async cancel(id: string, userId: string) {
    return this.db.transaction(async (tx) => {
      const [doc] = await tx.select().from(conversions).where(eq(conversions.id, id)).for('update');
      if (!doc) throw new NotFoundException('Conversion not found');
      if (doc.status === 'CANCELLED') throw new BadRequestException('Conversion is already cancelled');

      await this.stock.reverseDocument(tx, 'conversion', id, userId);
      await tx.update(conversions).set({ status: 'CANCELLED' }).where(eq(conversions.id, id));
      return this.getOne(tx, id);
    });
  }
}
