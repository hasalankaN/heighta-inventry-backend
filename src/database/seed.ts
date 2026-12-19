import * as dotenv from 'dotenv';
import * as bcrypt from 'bcrypt';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import { PRIVILEGES } from '../auth/privileges';

dotenv.config({ path: ['.env', '.env.local'] });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not defined');

  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });

  const username = process.env.ADMIN_USERNAME || 'admin';
  const password = process.env.ADMIN_PASSWORD || 'ChangeMe123!';
  if (!process.env.ADMIN_PASSWORD) {
    console.warn('ADMIN_PASSWORD not set - using the default. Change it!');
  }

  await db
    .insert(schema.users)
    .values({
      username,
      passwordHash: await bcrypt.hash(password, 10),
      isSuperAdmin: true,
      allPrivileges: true,
      privileges: [...PRIVILEGES],
    })
    .onConflictDoUpdate({
      target: schema.users.username,
      set: {
        isSuperAdmin: true,
        allPrivileges: true,
        privileges: [...PRIVILEGES],
        updatedAt: new Date(),
      },
    });

  await db
    .insert(schema.locations)
    .values([
      { code: 'WH1', name: 'Warehouse 1', address: 'To be updated' },
      { code: 'WH2', name: 'Warehouse 2', address: 'To be updated' },
    ])
    .onConflictDoNothing({ target: schema.locations.code });

  console.log(`Seed complete. Admin user: "${username}", warehouses: WH1, WH2`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
