import { BadRequestException } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import type { Uom } from '../database/schema';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };

const WHOLE_UOMS: readonly string[] = ['DRUM', 'PACK', 'UNIT'];

export const D = (v: Decimal.Value): Decimal => new Decimal(v);

/** Value to store in a numeric(14,3) column. */
export const toDb = (d: Decimal): string => d.toFixed(3);

/** Human readable (no trailing zeros). */
export const fmt = (d: Decimal.Value): string => new Decimal(d).toFixed();

/**
 * Parse + validate a quantity coming from a client.
 * - must be > 0
 * - DRUM / PACK / UNIT must be whole numbers
 * - KG / L allow up to 3 decimals
 */
export function parseQty(raw: string | number, uom: Uom, label: string): Decimal {
  let q: Decimal;
  try {
    q = new Decimal(String(raw));
  } catch {
    throw new BadRequestException(`${label}: invalid quantity "${raw}"`);
  }
  if (!q.isFinite() || q.lte(0)) {
    throw new BadRequestException(`${label}: quantity must be greater than 0`);
  }
  if (WHOLE_UOMS.includes(uom)) {
    if (!q.isInteger()) {
      throw new BadRequestException(
        `${label}: ${uom} quantities must be whole numbers (got ${fmt(q)})`,
      );
    }
  } else if (q.decimalPlaces() > 3) {
    throw new BadRequestException(
      `${label}: ${uom} quantities allow at most 3 decimal places (got ${fmt(q)})`,
    );
  }
  return q;
}
