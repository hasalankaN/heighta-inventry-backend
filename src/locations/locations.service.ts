import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { offsetOf, pageResult, resolveSort, searchAny, ActivePaginationDto } from '../common/pagination';
import { rethrowDbError } from '../common/pg-error.util';
import { DATABASE_CONNECTION, Db } from '../database/database.module';
import { locations } from '../database/schema';
import { CreateLocationDto, UpdateLocationDto } from './dto/location.dto';

@Injectable()
export class LocationsService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Db) {}

  async list(q: ActivePaginationDto) {
    const conds = [];
    if (q.search) conds.push(searchAny([locations.code, locations.name], q.search)!);
    if (q.isActive !== undefined) conds.push(eq(locations.isActive, q.isActive));
    const where = conds.length ? and(...conds) : undefined;
    const order = resolveSort(
      { code: locations.code, name: locations.name, createdAt: locations.createdAt },
      q.sortBy, q.sortOrder, locations.code,
    );
    const [rows, [{ count }]] = await Promise.all([
      this.db.select().from(locations).where(where).orderBy(order).limit(q.limit).offset(offsetOf(q)),
      this.db.select({ count: sql<number>`count(*)::int` }).from(locations).where(where),
    ]);
    return pageResult(rows, count, q);
  }

  async findOne(id: string) {
    const [row] = await this.db.select().from(locations).where(eq(locations.id, id)).limit(1);
    if (!row) throw new NotFoundException('Location not found');
    return row;
  }

  async create(dto: CreateLocationDto) {
    try {
      const [row] = await this.db.insert(locations).values(dto).returning();
      return row;
    } catch (e) {
      rethrowDbError(e, `Location code "${dto.code}" already exists`);
    }
  }

  async update(id: string, dto: UpdateLocationDto) {
    await this.findOne(id);
    try {
      const [row] = await this.db.update(locations).set({ ...dto, updatedAt: new Date() }).where(eq(locations.id, id)).returning();
      return row;
    } catch (e) {
      rethrowDbError(e, `Location code "${dto.code}" already exists`);
    }
  }

  async setStatus(id: string, isActive: boolean) {
    await this.findOne(id);
    const [row] = await this.db.update(locations).set({ isActive, updatedAt: new Date() }).where(eq(locations.id, id)).returning();
    return row;
  }
}
