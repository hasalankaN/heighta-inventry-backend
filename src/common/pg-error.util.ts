import { BadRequestException, ConflictException } from '@nestjs/common';

type PgLike = { code?: string; cause?: { code?: string } };

/** drizzle-orm wraps driver errors, so look at both the error and its cause. */
export function pgErrorCode(e: unknown): string | undefined {
  const err = e as PgLike;
  return err?.code ?? err?.cause?.code;
}

/** Re-throws unique / foreign-key violations as friendly HTTP errors. */
export function rethrowDbError(e: unknown, duplicateMessage: string): never {
  const code = pgErrorCode(e);
  if (code === '23505') throw new ConflictException(duplicateMessage);
  if (code === '23503') {
    throw new BadRequestException('A referenced record does not exist or is still in use');
  }
  throw e;
}
