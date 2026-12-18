import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { eq, ilike, sql } from 'drizzle-orm';
import { offsetOf, pageResult, PaginationDto, resolveSort } from '../common/pagination';
import { rethrowDbError } from '../common/pg-error.util';
import { DATABASE_CONNECTION, Db } from '../database/database.module';
import { chemicals, items } from '../database/schema';
import { CreateChemicalDto, UpdateChemicalDto } from './dto/chemical.dto';

@Injectable()
export class ChemicalsService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Db) {}

  async list(q: PaginationDto) {
    const where = q.search ? ilike(chemicals.name, `%${q.search}%`) : undefined;
    const order = resolveSort({ name: chemicals.name, createdAt: chemicals.createdAt }, q.sortBy, q.sortOrder, chemicals.name);
    const [rows, [{ count }]] = await Promise.all([
      this.db.select().from(chemicals).where(where).orderBy(order).limit(q.limit).offset(offsetOf(q)),
      this.db.select({ count: sql<number>`count(*)::int` }).from(chemicals).where(where),
    ]);
    return pageResult(rows, count, q);
  }

  async findOne(id: string) {
    const [row] = await this.db.select().from(chemicals).where(eq(chemicals.id, id)).limit(1);
    if (!row) throw new NotFoundException('Chemical not found');
    return row;
  }

  async create(dto: CreateChemicalDto) {
    try {
      const [row] = await this.db.insert(chemicals).values(dto).returning();
      return row;
    } catch (e) {
      rethrowDbError(e, `Chemical "${dto.name}" already exists`);
    }
  }

  async update(id: string, dto: UpdateChemicalDto) {
    await this.findOne(id);
    try {
      const [row] = await this.db.update(chemicals).set({ ...dto, updatedAt: new Date() }).where(eq(chemicals.id, id)).returning();
      return row;
    } catch (e) {
      rethrowDbError(e, `Chemical "${dto.name}" already exists`);
    }
  }

  async remove(id: string) {
    const chem = await this.findOne(id);
    const [{ count }] = await this.db.select({ count: sql<number>`count(*)::int` }).from(items).where(eq(items.chemicalId, id));
    if (count > 0) {
      throw new BadRequestException(`Chemical "${chem.name}" is used by ${count} item(s) and cannot be deleted`);
    }
    await this.db.delete(chemicals).where(eq(chemicals.id, id));
    return { id, deleted: true };
  }
}
