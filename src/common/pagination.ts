import { BadRequestException } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  AnyColumn,
  asc,
  desc,
  ilike,
  or,
  SQL,
} from 'drizzle-orm';

export class PaginationDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Column to sort by (endpoint specific)' })
  @IsOptional()
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
}

export class DateRangePaginationDto extends PaginationDto {
  @ApiPropertyOptional({ example: '2026-01-01', description: 'From date (inclusive)' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must be YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'To date (inclusive)' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to must be YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  to?: string;
}

export class ActivePaginationDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Filter by active flag' })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  isActive?: boolean;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function pageResult<T>(
  items: T[],
  total: number,
  q: { page: number; limit: number },
): Page<T> {
  return {
    items,
    total,
    page: q.page,
    limit: q.limit,
    totalPages: Math.max(1, Math.ceil(total / q.limit)),
  };
}

export const offsetOf = (q: { page: number; limit: number }) =>
  (q.page - 1) * q.limit;

/** Pick an ORDER BY from a whitelist of sortable columns. */
export function resolveSort(
  allowed: Record<string, AnyColumn>,
  sortBy: string | undefined,
  sortOrder: 'asc' | 'desc' | undefined,
  fallback: AnyColumn,
  fallbackOrder: 'asc' | 'desc' = 'asc',
): SQL {
  let column = fallback;
  if (sortBy) {
    const found = allowed[sortBy];
    if (!found) {
      throw new BadRequestException(
        `Invalid sortBy "${sortBy}". Allowed: ${Object.keys(allowed).join(', ')}`,
      );
    }
    column = found;
  }
  const order = sortBy || sortOrder ? (sortOrder ?? 'asc') : fallbackOrder;
  return order === 'desc' ? desc(column) : asc(column);
}

export function searchAny(columns: AnyColumn[], term: string): SQL | undefined {
  return or(...columns.map((c) => ilike(c, `%${term}%`)));
}
