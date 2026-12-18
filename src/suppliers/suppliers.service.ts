import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { ActivePaginationDto, offsetOf, pageResult, resolveSort, searchAny } from '../common/pagination';
import { rethrowDbError } from '../common/pg-error.util';
import { DATABASE_CONNECTION, Db } from '../database/database.module';
import { suppliers } from '../database/schema';
import { CreateSupplierDto, UpdateSupplierDto } from './dto/supplier.dto';

@Injectable()
export class SuppliersService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Db) {}

  async list(q: ActivePaginationDto) {
    const conds = [];
    if (q.search) conds.push(searchAny([suppliers.code, suppliers.name, suppliers.contactNo], q.search)!);
    if (q.isActive !== undefined) conds.push(eq(suppliers.isActive, q.isActive));
    const where = conds.length ? and(...conds) : undefined;
    const order = resolveSort(
      { code: suppliers.code, name: suppliers.name, createdAt: suppliers.createdAt },
      q.sortBy, q.sortOrder, suppliers.code,
    );
    const [rows, [{ count }]] = await Promise.all([
      this.db.select().from(suppliers).where(where).orderBy(order).limit(q.limit).offset(offsetOf(q)),
      this.db.select({ count: sql<number>`count(*)::int` }).from(suppliers).where(where),
    ]);
    return pageResult(rows, count, q);
  }

  async findOne(id: string) {
    const [row] = await this.db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    if (!row) throw new NotFoundException('Supplier not found');
    return row;
  }

  async create(dto: CreateSupplierDto) {
    try {
      const [row] = await this.db.insert(suppliers).values(dto).returning();
      return row;
    } catch (e) {
      rethrowDbError(e, `Supplier code "${dto.code}" already exists`);
    }
  }

  async update(id: string, dto: UpdateSupplierDto) {
    await this.findOne(id);
    try {
      const [row] = await this.db.update(suppliers).set({ ...dto, updatedAt: new Date() }).where(eq(suppliers.id, id)).returning();
      return row;
    } catch (e) {
      rethrowDbError(e, `Supplier code "${dto.code}" already exists`);
    }
  }

  async setStatus(id: string, isActive: boolean) {
    await this.findOne(id);
    const [row] = await this.db.update(suppliers).set({ isActive, updatedAt: new Date() }).where(eq(suppliers.id, id)).returning();
    return row;
  }
}
