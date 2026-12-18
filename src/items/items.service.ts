import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import { D } from '../common/decimal.util';
import { offsetOf, pageResult, resolveSort, searchAny } from '../common/pagination';
import { rethrowDbError } from '../common/pg-error.util';
import { DATABASE_CONNECTION, Db } from '../database/database.module';
import { brands, chemicals, items } from '../database/schema';
import { CreateItemDto, ListItemsDto, UpdateItemDto } from './dto/item.dto';

interface ItemShape {
  packSize?: string | null;
  packSizeUom?: string | null;
  isLoose?: boolean;
  looseEquivalent?: string | null;
}

@Injectable()
export class ItemsService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Db) {}

  private validateShape(s: ItemShape) {
    if ((s.packSize != null) !== (s.packSizeUom != null)) {
      throw new BadRequestException('packSize and packSizeUom must be provided together');
    }
    if (s.packSize != null && D(s.packSize).lte(0)) {
      throw new BadRequestException('packSize must be greater than 0');
    }
    if (s.looseEquivalent != null && D(s.looseEquivalent).lte(0)) {
      throw new BadRequestException('looseEquivalent must be greater than 0');
    }
    if (s.isLoose && s.looseEquivalent != null) {
      throw new BadRequestException('A loose item cannot have a looseEquivalent (it only applies to packed items)');
    }
  }

  private async assertRefs(chemicalId?: string | null, brandId?: string | null) {
    if (chemicalId) {
      const [c] = await this.db.select({ id: chemicals.id }).from(chemicals).where(eq(chemicals.id, chemicalId)).limit(1);
      if (!c) throw new BadRequestException('Chemical not found');
    }
    if (brandId) {
      const [b] = await this.db.select({ id: brands.id }).from(brands).where(eq(brands.id, brandId)).limit(1);
      if (!b) throw new BadRequestException('Brand not found');
    }
  }

  async list(q: ListItemsDto) {
    const conds = [];
    if (q.search) conds.push(searchAny([items.itemCode, items.itemName], q.search)!);
    if (q.isActive !== undefined) conds.push(eq(items.isActive, q.isActive));
    if (q.chemicalId) conds.push(eq(items.chemicalId, q.chemicalId));
    if (q.brandId) conds.push(eq(items.brandId, q.brandId));
    if (q.uom) conds.push(eq(items.uom, q.uom));
    if (q.isLoose !== undefined) conds.push(eq(items.isLoose, q.isLoose));
    const where = conds.length ? and(...conds) : undefined;

    const order = resolveSort(
      { itemCode: items.itemCode, itemName: items.itemName, uom: items.uom, createdAt: items.createdAt },
      q.sortBy, q.sortOrder, items.itemCode,
    );

    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select({ ...getTableColumns(items), brandName: brands.name, chemicalName: chemicals.name })
        .from(items)
        .leftJoin(brands, eq(items.brandId, brands.id))
        .leftJoin(chemicals, eq(items.chemicalId, chemicals.id))
        .where(where)
        .orderBy(order)
        .limit(q.limit)
        .offset(offsetOf(q)),
      this.db.select({ count: sql<number>`count(*)::int` }).from(items).where(where),
    ]);
    return pageResult(rows, count, q);
  }

  async findOne(id: string) {
    const [row] = await this.db
      .select({ ...getTableColumns(items), brandName: brands.name, chemicalName: chemicals.name })
      .from(items)
      .leftJoin(brands, eq(items.brandId, brands.id))
      .leftJoin(chemicals, eq(items.chemicalId, chemicals.id))
      .where(eq(items.id, id))
      .limit(1);
    if (!row) throw new NotFoundException('Item not found');
    return row;
  }

  async create(dto: CreateItemDto) {
    this.validateShape(dto);
    await this.assertRefs(dto.chemicalId, dto.brandId);
    try {
      const [row] = await this.db
        .insert(items)
        .values({ ...dto, isLoose: dto.isLoose ?? false })
        .returning({ id: items.id });
      return this.findOne(row.id);
    } catch (e) {
      rethrowDbError(e, `Item code "${dto.itemCode}" already exists`);
    }
  }

  async update(id: string, dto: UpdateItemDto) {
    const existing = await this.findOne(id);
    const pick = <K extends keyof ItemShape>(k: K) =>
      dto[k] !== undefined ? dto[k] : (existing as ItemShape)[k];
    this.validateShape({
      packSize: pick('packSize'),
      packSizeUom: pick('packSizeUom'),
      isLoose: pick('isLoose'),
      looseEquivalent: pick('looseEquivalent'),
    });
    await this.assertRefs(dto.chemicalId, dto.brandId);
    try {
      await this.db.update(items).set({ ...dto, updatedAt: new Date() }).where(eq(items.id, id));
      return this.findOne(id);
    } catch (e) {
      rethrowDbError(e, `Item code "${dto.itemCode}" already exists`);
    }
  }

  async setStatus(id: string, isActive: boolean) {
    await this.findOne(id);
    await this.db.update(items).set({ isActive, updatedAt: new Date() }).where(eq(items.id, id));
    return this.findOne(id);
  }
}
