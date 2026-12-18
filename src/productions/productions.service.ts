import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, getTableColumns, gte, lte, sql } from 'drizzle-orm';
import { Decimal, fmt, parseQty, toDb } from '../common/decimal.util';
import { offsetOf, pageResult, resolveSort, searchAny } from '../common/pagination';
import { rethrowDbError } from '../common/pg-error.util';
import { ItemRow, loadActiveItems, requireActiveLocation } from '../common/reference.helpers';
import { DATABASE_CONNECTION, Db, Executor } from '../database/database.module';
import { items, locations, productionLines, productions } from '../database/schema';
import { StockService } from '../stock/stock.service';
import { CreateProductionDto, ListProductionsDto } from './dto/production.dto';

interface ProductionPlan {
  output: ItemRow;
  outputQty: Decimal;
  lines: { item: ItemRow; qtyPerUnit: Decimal; totalQty: Decimal }[];
}

@Injectable()
export class ProductionsService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: Db,
    private readonly stock: StockService,
  ) {}

  /** BOM rules + maths. total_qty = qty_per_unit * output_qty. */
  private async compute(ex: Executor, dto: CreateProductionDto): Promise<ProductionPlan> {
    const inputIds = dto.lines.map((l) => l.itemId);
    if (new Set(inputIds).size !== inputIds.length) {
      throw new BadRequestException('The same input item appears more than once in the lines');
    }
    if (inputIds.includes(dto.outputItemId)) {
      throw new BadRequestException('The output item cannot also be an input line');
    }

    const map = await loadActiveItems(ex, [dto.outputItemId, ...inputIds]);
    const output = map.get(dto.outputItemId)!;
    const outputQty = parseQty(dto.outputQty, output.uom, `Output quantity (${output.itemCode})`);

    const lines = dto.lines.map((l, i) => {
      const item = map.get(l.itemId)!;
      if (!item.isLoose) {
        throw new BadRequestException(
          `Input item "${item.itemName}" (${item.itemCode}) is not a loose item. Convert this item to loose first`,
        );
      }
      const qtyPerUnit = parseQty(l.qtyPerUnit, item.uom, `Line ${i + 1} (${item.itemCode}) quantity per unit`);
      const total = qtyPerUnit.times(outputQty);
      if (total.decimalPlaces() > 3) {
        throw new BadRequestException(
          `Line ${i + 1} (${item.itemCode}): total quantity ${fmt(total)} has more than 3 decimal places`,
        );
      }
      const totalQty = parseQty(total.toFixed(), item.uom, `Line ${i + 1} (${item.itemCode}) total quantity`);
      return { item, qtyPerUnit, totalQty };
    });

    return { output, outputQty, lines };
  }

  /** Calculates totals + checks stock for every input. Saves nothing. */
  async preview(dto: CreateProductionDto) {
    await requireActiveLocation(this.db, dto.locationId);
    const plan = await this.compute(this.db, dto);

    const lines = await Promise.all(
      plan.lines.map(async (l) => {
        const available = await this.stock.getAvailable(this.db, l.item.id, dto.locationId);
        return {
          itemId: l.item.id,
          itemCode: l.item.itemCode,
          itemName: l.item.itemName,
          uom: l.item.uom,
          qtyPerUnit: fmt(l.qtyPerUnit),
          totalQty: fmt(l.totalQty),
          available: fmt(available),
          sufficient: available.gte(l.totalQty),
          shortBy: available.gte(l.totalQty) ? '0' : fmt(l.totalQty.minus(available)),
        };
      }),
    );
    return {
      output: {
        itemId: plan.output.id,
        itemCode: plan.output.itemCode,
        itemName: plan.output.itemName,
        uom: plan.output.uom,
        qty: fmt(plan.outputQty),
      },
      lines,
      canProduce: lines.every((l) => l.sufficient),
    };
  }

  async create(dto: CreateProductionDto, userId: string) {
    try {
      return await this.db.transaction(async (tx) => {
        await requireActiveLocation(tx, dto.locationId);
        const plan = await this.compute(tx, dto);

        const [doc] = await tx
          .insert(productions)
          .values({
            jcNo: dto.jcNo,
            locationId: dto.locationId,
            date: dto.date,
            outputItemId: plan.output.id,
            outputQty: toDb(plan.outputQty),
            note: dto.note ?? null,
            status: 'ACTIVE',
          })
          .returning();

        await tx.insert(productionLines).values(
          plan.lines.map((l) => ({
            productionId: doc.id,
            itemId: l.item.id,
            qtyPerUnit: toDb(l.qtyPerUnit),
            totalQty: toDb(l.totalQty),
          })),
        );

        const base = { locationId: dto.locationId, refType: 'production', refId: doc.id, userId, date: dto.date };
        // all inputs out + output in, atomically; any shortage rolls everything back
        await this.stock.applyMovements(tx, [
          ...plan.lines.map((l) => ({
            ...base,
            itemId: l.item.id,
            qtyChange: l.totalQty.neg(),
            type: 'PRODUCTION_OUT' as const,
          })),
          { ...base, itemId: plan.output.id, qtyChange: plan.outputQty, type: 'PRODUCTION_IN' as const },
        ]);

        return this.getOne(tx, doc.id);
      });
    } catch (e) {
      rethrowDbError(e, `Job card number "${dto.jcNo}" already exists`);
    }
  }

  async list(q: ListProductionsDto) {
    const conds = [];
    if (q.locationId) conds.push(eq(productions.locationId, q.locationId));
    if (q.outputItemId) conds.push(eq(productions.outputItemId, q.outputItemId));
    if (q.status) conds.push(eq(productions.status, q.status));
    if (q.from) conds.push(gte(productions.date, q.from));
    if (q.to) conds.push(lte(productions.date, q.to));
    if (q.search) conds.push(searchAny([productions.jcNo, items.itemName], q.search)!);
    const where = conds.length ? and(...conds) : undefined;

    const order = resolveSort(
      { date: productions.date, jcNo: productions.jcNo, createdAt: productions.createdAt, status: productions.status },
      q.sortBy, q.sortOrder, productions.createdAt, 'desc',
    );

    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select({
          ...getTableColumns(productions),
          locationCode: locations.code,
          outputItemCode: items.itemCode,
          outputItemName: items.itemName,
        })
        .from(productions)
        .innerJoin(locations, eq(locations.id, productions.locationId))
        .innerJoin(items, eq(items.id, productions.outputItemId))
        .where(where)
        .orderBy(order, productions.id)
        .limit(q.limit)
        .offset(offsetOf(q)),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(productions)
        .innerJoin(items, eq(items.id, productions.outputItemId))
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
        doc: productions,
        locationCode: locations.code,
        locationName: locations.name,
        outputItemCode: items.itemCode,
        outputItemName: items.itemName,
        outputUom: items.uom,
      })
      .from(productions)
      .innerJoin(locations, eq(locations.id, productions.locationId))
      .innerJoin(items, eq(items.id, productions.outputItemId))
      .where(eq(productions.id, id))
      .limit(1);
    if (!row) throw new NotFoundException('Production not found');

    const lines = await ex
      .select({
        id: productionLines.id,
        itemId: productionLines.itemId,
        itemCode: items.itemCode,
        itemName: items.itemName,
        uom: items.uom,
        qtyPerUnit: productionLines.qtyPerUnit,
        totalQty: productionLines.totalQty,
      })
      .from(productionLines)
      .innerJoin(items, eq(items.id, productionLines.itemId))
      .where(eq(productionLines.productionId, id));

    return {
      ...row.doc,
      location: { id: row.doc.locationId, code: row.locationCode, name: row.locationName },
      outputItem: {
        id: row.doc.outputItemId,
        itemCode: row.outputItemCode,
        itemName: row.outputItemName,
        uom: row.outputUom,
      },
      lines,
    };
  }

  async cancel(id: string, userId: string) {
    return this.db.transaction(async (tx) => {
      const [doc] = await tx.select().from(productions).where(eq(productions.id, id)).for('update');
      if (!doc) throw new NotFoundException('Production not found');
      if (doc.status === 'CANCELLED') throw new BadRequestException('Production is already cancelled');

      await this.stock.reverseDocument(tx, 'production', id, userId);
      await tx.update(productions).set({ status: 'CANCELLED' }).where(eq(productions.id, id));
      return this.getOne(tx, id);
    });
  }
}
