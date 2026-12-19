import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { and, eq, sql } from 'drizzle-orm';
import type { AuthUser } from '../auth/get-user.decorator';
import { ADMIN_SECTIONS, PRIVILEGES, Privilege } from '../auth/privileges';
import {
  ActivePaginationDto,
  offsetOf,
  pageResult,
  resolveSort,
  searchAny,
} from '../common/pagination';
import { rethrowDbError } from '../common/pg-error.util';
import { DATABASE_CONNECTION, Db } from '../database/database.module';
import { users } from '../database/schema';
import {
  CreateAdminDto,
  SetAdminPrivilegesDto,
  UpdateAdminDto,
} from './dto/admin.dto';

const SAFE_ADMIN_COLUMNS = {
  id: users.id,
  username: users.username,
  isActive: users.isActive,
  isSuperAdmin: users.isSuperAdmin,
  allPrivileges: users.allPrivileges,
  privileges: users.privileges,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

type AdminRow = {
  id: string;
  username: string;
  isActive: boolean;
  isSuperAdmin: boolean;
  allPrivileges: boolean;
  privileges: Privilege[];
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class AdminsService {
  constructor(@Inject(DATABASE_CONNECTION) private readonly db: Db) {}

  listSections() {
    return { sections: ADMIN_SECTIONS };
  }

  async list(q: ActivePaginationDto) {
    const conds = [];
    if (q.search) conds.push(searchAny([users.username], q.search)!);
    if (q.isActive !== undefined) conds.push(eq(users.isActive, q.isActive));
    const where = conds.length ? and(...conds) : undefined;
    const order = resolveSort(
      { username: users.username, createdAt: users.createdAt },
      q.sortBy,
      q.sortOrder,
      users.createdAt,
    );
    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select(SAFE_ADMIN_COLUMNS)
        .from(users)
        .where(where)
        .orderBy(order)
        .limit(q.limit)
        .offset(offsetOf(q)),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(where),
    ]);
    return pageResult(rows.map((r) => this.formatAdmin(r)), count, q);
  }

  async findOne(id: string) {
    const [row] = await this.db
      .select(SAFE_ADMIN_COLUMNS)
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!row) throw new NotFoundException('Admin not found');
    return this.formatAdmin(row);
  }

  async create(dto: CreateAdminDto) {
    const { allPrivileges, privileges } = this.resolvePrivileges(dto);
    const passwordHash = await bcrypt.hash(dto.password, 10);
    try {
      const [row] = await this.db
        .insert(users)
        .values({
          username: dto.username,
          passwordHash,
          isActive: dto.isActive ?? true,
          isSuperAdmin: false,
          allPrivileges,
          privileges,
        })
        .returning(SAFE_ADMIN_COLUMNS);
      return this.formatAdmin(row);
    } catch (e) {
      rethrowDbError(e, `Username "${dto.username}" already exists`);
    }
  }

  async update(id: string, dto: UpdateAdminDto, actor: AuthUser) {
    const target = await this.findOne(id);
    this.assertCanModify(target, actor, dto.isActive);

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (dto.username !== undefined) updates.username = dto.username;
    if (dto.password !== undefined) {
      updates.passwordHash = await bcrypt.hash(dto.password, 10);
    }
    if (dto.isActive !== undefined) updates.isActive = dto.isActive;
    if (dto.allPrivileges !== undefined || dto.privileges !== undefined) {
      Object.assign(updates, this.resolvePrivilegesForTarget(target, dto));
    }

    try {
      const [row] = await this.db
        .update(users)
        .set(updates)
        .where(eq(users.id, id))
        .returning(SAFE_ADMIN_COLUMNS);
      return this.formatAdmin(row);
    } catch (e) {
      rethrowDbError(e, `Username "${dto.username}" already exists`);
    }
  }

  async setPrivileges(id: string, dto: SetAdminPrivilegesDto, actor: AuthUser) {
    const target = await this.findOne(id);
    this.assertCanModify(target, actor);
    const resolved = this.resolvePrivilegesForTarget(target, dto);

    const [row] = await this.db
      .update(users)
      .set({ ...resolved, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning(SAFE_ADMIN_COLUMNS);
    return this.formatAdmin(row);
  }

  setStatus(id: string, isActive: boolean, actor: AuthUser) {
    return this.update(id, { isActive }, actor);
  }

  private formatAdmin(row: AdminRow): AdminRow {
    const allPrivileges = row.isSuperAdmin || row.allPrivileges;
    return {
      ...row,
      allPrivileges,
      privileges: allPrivileges ? [...PRIVILEGES] : row.privileges,
    };
  }

  private resolvePrivileges(dto: SetAdminPrivilegesDto): {
    allPrivileges: boolean;
    privileges: Privilege[];
  } {
    if (dto.allPrivileges === true) {
      return { allPrivileges: true, privileges: [...PRIVILEGES] };
    }
    if (dto.privileges !== undefined) {
      const unique = [...new Set(dto.privileges)];
      return {
        allPrivileges: unique.length === PRIVILEGES.length,
        privileges: unique,
      };
    }
    return { allPrivileges: false, privileges: [] };
  }

  private resolvePrivilegesForTarget(
    target: AdminRow,
    dto: SetAdminPrivilegesDto,
  ) {
    const resolved = this.resolvePrivileges(dto);
    if (target.isSuperAdmin && !resolved.allPrivileges) {
      throw new BadRequestException(
        'Cannot restrict privileges of a super admin account',
      );
    }
    return resolved;
  }

  private assertCanModify(
    target: AdminRow,
    actor: AuthUser,
    nextIsActive?: boolean,
  ) {
    if (target.isSuperAdmin && !actor.isSuperAdmin) {
      throw new ForbiddenException(
        'Only a super admin can modify a super admin account',
      );
    }
    if (target.id === actor.sub && nextIsActive === false) {
      throw new BadRequestException('You cannot deactivate your own account');
    }
    if (target.isSuperAdmin && nextIsActive === false) {
      throw new BadRequestException('Cannot deactivate a super admin account');
    }
  }
}
