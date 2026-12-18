import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { ActivePaginationDto, offsetOf, pageResult, resolveSort, searchAny } from '../common/pagination';
import { rethrowDbError } from '../common/pg-error.util';
import { DATABASE_CONNECTION, Db } from '../database/database.module';
import { customers } from '../database/schema';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';

@Injectable()
export class CustomersService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Db) {}

  async list(q: ActivePaginationDto) {
    const conds = [];
    if (q.search) conds.push(searchAny([customers.code, customers.name, customers.contactNo], q.search)!);
    if (q.isActive !== undefined) conds.push(eq(customers.isActive, q.isActive));
    const where = conds.length ? and(...conds) : undefined;
    const order = resolveSort(
      { code: customers.code, name: customers.name, createdAt: customers.createdAt },
      q.sortBy, q.sortOrder, customers.code,
    );
    const [rows, [{ count }]] = await Promise.all([
      this.db.select().from(customers).where(where).orderBy(order).limit(q.limit).offset(offsetOf(q)),
      this.db.select({ count: sql<number>`count(*)::int` }).from(customers).where(where),
    ]);
    return pageResult(rows, count, q);
  }

  async findOne(id: string) {
    const [row] = await this.db.select().from(customers).where(eq(customers.id, id)).limit(1);
    if (!row) throw new NotFoundException('Customer not found');
    return row;
  }

  async create(dto: CreateCustomerDto) {
    try {
      const [row] = await this.db.insert(customers).values(dto).returning();
      return row;
    } catch (e) {
      rethrowDbError(e, `Customer code "${dto.code}" already exists`);
    }
  }

  async update(id: string, dto: UpdateCustomerDto) {
    await this.findOne(id);
    try {
      const [row] = await this.db.update(customers).set({ ...dto, updatedAt: new Date() }).where(eq(customers.id, id)).returning();
      return row;
    } catch (e) {
      rethrowDbError(e, `Customer code "${dto.code}" already exists`);
    }
  }

  async setStatus(id: string, isActive: boolean) {
    await this.findOne(id);
    const [row] = await this.db.update(customers).set({ isActive, updatedAt: new Date() }).where(eq(customers.id, id)).returning();
    return row;
  }
}
