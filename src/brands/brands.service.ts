import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { offsetOf, pageResult, PaginationDto, resolveSort } from '../common/pagination';
import { rethrowDbError } from '../common/pg-error.util';
import { DATABASE_CONNECTION, Db } from '../database/database.module';
import { brands, items } from '../database/schema';
import { CreateBrandDto, UpdateBrandDto } from './dto/brand.dto';
import { ilike } from 'drizzle-orm';

@Injectable()
export class BrandsService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Db) {}

  async list(q: PaginationDto) {
    const where = q.search ? ilike(brands.name, `%${q.search}%`) : undefined;
    const order = resolveSort({ name: brands.name, createdAt: brands.createdAt }, q.sortBy, q.sortOrder, brands.name);
    const [rows, [{ count }]] = await Promise.all([
      this.db.select().from(brands).where(where).orderBy(order).limit(q.limit).offset(offsetOf(q)),
      this.db.select({ count: sql<number>`count(*)::int` }).from(brands).where(where),
    ]);
    return pageResult(rows, count, q);
  }

  async findOne(id: string) {
    const [row] = await this.db.select().from(brands).where(eq(brands.id, id)).limit(1);
    if (!row) throw new NotFoundException('Brand not found');
    return row;
  }

  async create(dto: CreateBrandDto) {
    try {
      const [row] = await this.db.insert(brands).values(dto).returning();
      return row;
    } catch (e) {
      rethrowDbError(e, `Brand "${dto.name}" already exists`);
    }
  }

  async update(id: string, dto: UpdateBrandDto) {
    await this.findOne(id);
    try {
      const [row] = await this.db.update(brands).set({ ...dto, updatedAt: new Date() }).where(eq(brands.id, id)).returning();
      return row;
    } catch (e) {
      rethrowDbError(e, `Brand "${dto.name}" already exists`);
    }
  }

  /** A brand can be deleted only if no item uses it. */
  async remove(id: string) {
    const brand = await this.findOne(id);
    const [{ count }] = await this.db.select({ count: sql<number>`count(*)::int` }).from(items).where(eq(items.brandId, id));
    if (count > 0) {
      throw new BadRequestException(`Brand "${brand.name}" is used by ${count} item(s) and cannot be deleted`);
    }
    await this.db.delete(brands).where(eq(brands.id, id));
    return { id, deleted: true };
  }
}
