import { sql } from 'drizzle-orm';
import { Executor } from '../database/database.module';

/** Next auto-generated document number, e.g. TRF-000012. */
export async function nextDocNo(
  ex: Executor,
  sequence: 'transfer_no_seq' | 'conversion_no_seq',
  prefix: string,
): Promise<string> {
  const res = await ex.execute<{ n: string }>(
    sql`select nextval(${sql.raw(`'${sequence}'`)}) as n`,
  );
  return `${prefix}-${String(res.rows[0].n).padStart(6, '0')}`;
}
