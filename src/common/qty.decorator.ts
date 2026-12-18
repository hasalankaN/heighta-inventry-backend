import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

/**
 * Quantity sent as a decimal string (or number) with max 3 decimals.
 * Kept as a string end-to-end so JS floats never touch stock maths.
 */
export function QtyField(opts: { optional?: boolean; example?: string; description?: string } = {}) {
  const decorators = [
    opts.optional
      ? ApiPropertyOptional({ type: String, example: opts.example ?? '10', description: opts.description, nullable: true })
      : ApiProperty({ type: String, example: opts.example ?? '10', description: opts.description }),
    Transform(({ value }) => (typeof value === 'number' ? String(value) : value)),
    IsString(),
    Matches(/^\d+(\.\d{1,3})?$/, {
      message: 'must be a positive number with at most 3 decimal places',
    }),
  ];
  if (opts.optional) decorators.unshift(IsOptional());
  return applyDecorators(...decorators);
}

/** Calendar date as YYYY-MM-DD. */
export function DateField() {
  return applyDecorators(
    ApiProperty({ example: '2026-12-18', description: 'YYYY-MM-DD' }),
    IsString(),
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' }),
    IsISO8601({ strict: true }),
  );
}
