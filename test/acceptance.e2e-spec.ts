import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { Decimal } from 'decimal.js';
import { and, eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import * as path from 'path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DATABASE_CONNECTION, Db } from '../src/database/database.module';
import * as schema from '../src/database/schema';

const DATE = '2026-12-01';

describe('Chemical inventory - acceptance tests', () => {
  let app: INestApplication;
  let db: Db;
  let token: string;
  let wh1: string;
  let wh2: string;
  let supplierId: string;
  let customerId: string;
  let seq = 0;

  const uniq = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${++seq}`;

  const post = (url: string, body: object) =>
    request(app.getHttpServer())
      .post(`/api${url}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  // ---------- helpers ----------
  async function id(res: request.Response): Promise<string> {
    expect(res.status).toBe(201);
    return res.body.data.id;
  }

  const chemical = async (name: string) => id(await post('/chemicals', { name: uniq(name) }));

  const looseItem = async (name: string, chemicalId: string | null = null, uom = 'L') =>
    id(
      await post('/items', {
        itemCode: uniq('L'),
        itemName: name,
        ...(chemicalId ? { chemicalId } : {}),
        uom,
        isLoose: true,
      }),
    );

  const drumItem = async (name: string, chemicalId: string, packKg: string, equivalent = '200') =>
    id(
      await post('/items', {
        itemCode: uniq('D'),
        itemName: name,
        chemicalId,
        uom: 'DRUM',
        packSize: packKg,
        packSizeUom: 'KG',
        isLoose: false,
        looseEquivalent: equivalent,
      }),
    );

  const unitItem = async (name: string) =>
    id(await post('/items', { itemCode: uniq('U'), itemName: name, uom: 'UNIT', isLoose: false }));

  async function qtyOf(itemId: string, locationId: string): Promise<string> {
    const [row] = await db
      .select({ qty: schema.stock.qty })
      .from(schema.stock)
      .where(and(eq(schema.stock.itemId, itemId), eq(schema.stock.locationId, locationId)));
    return new Decimal(row?.qty ?? 0).toFixed();
  }

  async function receive(itemId: string, locationId: string, qty: string) {
    const res = await post('/purchases', {
      supplierId,
      locationId,
      invNo: uniq('P'),
      date: DATE,
      lines: [{ itemId, qty }],
    });
    expect(res.status).toBe(201);
    return res.body.data;
  }

  const sell = (itemId: string, locationId: string, qty: string) =>
    post('/sales', {
      customerId,
      locationId,
      invNo: uniq('S'),
      date: DATE,
      lines: [{ itemId, qty }],
    });

  const convert = (
    direction: 'PACK_TO_LOOSE' | 'LOOSE_TO_PACK',
    fromItemId: string,
    toItemId: string,
    fromQty: string,
  ) => post('/conversions', { locationId: wh1, date: DATE, direction, fromItemId, toItemId, fromQty });

  // ---------- setup ----------
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get(DATABASE_CONNECTION);

    await migrate(db, { migrationsFolder: path.join(__dirname, '..', 'drizzle') });
    await db.execute(sql`
      TRUNCATE TABLE stock_movements, production_lines, productions, conversions,
        transfer_lines, transfers, sale_lines, sales, purchase_lines, purchases, stock,
        items, chemicals, brands, customers, suppliers, locations, users
      RESTART IDENTITY CASCADE`);

    await db.insert(schema.users).values({
      username: 'admin',
      passwordHash: await bcrypt.hash('Test12345!', 4),
      isSuperAdmin: true,
      allPrivileges: true,
    });
    const locs = await db
      .insert(schema.locations)
      .values([
        { code: 'WH1', name: 'Warehouse 1', address: 'x' },
        { code: 'WH2', name: 'Warehouse 2', address: 'x' },
      ])
      .returning();
    wh1 = locs.find((l) => l.code === 'WH1')!.id;
    wh2 = locs.find((l) => l.code === 'WH2')!.id;

    const [sup] = await db
      .insert(schema.suppliers)
      .values({ code: 'SUP1', name: 'Supplier 1', address: 'x', contactNo: '0' })
      .returning();
    const [cus] = await db
      .insert(schema.customers)
      .values({ code: 'CUS1', name: 'Customer 1', address: 'x', contactNo: '0' })
      .returning();
    supplierId = sup.id;
    customerId = cus.id;

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'Test12345!' });
    expect(login.status).toBe(200);
    token = login.body.data.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  // ---------- 0. auth ----------
  it('rejects requests without a token', async () => {
    const res = await request(app.getHttpServer()).get('/api/stock');
    expect(res.status).toBe(401);
  });

  // ---------- 1-5 conversions ----------
  it('1. converts 2 x Methanol Ponpure 160kg (equiv 200) to Methanol Loose => drums -2, loose +400 L', async () => {
    const chem = await chemical('Methanol');
    const drum = await drumItem('Methanol Ponpure 160kg', chem, '160');
    const loose = await looseItem('Methanol Loose', chem);
    await receive(drum, wh1, '5');

    const res = await convert('PACK_TO_LOOSE', drum, loose, '2');
    expect(res.status).toBe(201);
    expect(Number(res.body.data.toQty)).toBe(400);
    expect(Number(res.body.data.factorUsed)).toBe(200);
    expect(await qtyOf(drum, wh1)).toBe('3');
    expect(await qtyOf(loose, wh1)).toBe('400');
  });

  it('2. converts 400 L SBP Loose to SBP 190kg (equiv 200) => loose -400, drums +2', async () => {
    const chem = await chemical('SBP');
    const loose = await looseItem('SBP Loose', chem);
    const drum = await drumItem('SBP 190kg', chem, '190');
    await receive(loose, wh1, '400');

    const res = await convert('LOOSE_TO_PACK', loose, drum, '400');
    expect(res.status).toBe(201);
    expect(await qtyOf(loose, wh1)).toBe('0');
    expect(await qtyOf(drum, wh1)).toBe('2');
  });

  it('3. converts 400 L SBP Loose to SBP 165kg (equiv 200) => loose -400, drums +2', async () => {
    const chem = await chemical('SBP');
    const loose = await looseItem('SBP Loose', chem);
    const drum = await drumItem('SBP 165kg', chem, '165');
    await receive(loose, wh1, '400');

    const res = await convert('LOOSE_TO_PACK', loose, drum, '400');
    expect(res.status).toBe(201);
    expect(await qtyOf(loose, wh1)).toBe('0');
    expect(await qtyOf(drum, wh1)).toBe('2');
  });

  it('4. rejects 350 L SBP Loose to SBP 190kg (not a whole drum) and suggests valid quantities', async () => {
    const chem = await chemical('SBP');
    const loose = await looseItem('SBP Loose', chem);
    const drum = await drumItem('SBP 190kg', chem, '190');
    await receive(loose, wh1, '400');

    const res = await convert('LOOSE_TO_PACK', loose, drum, '350');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/whole number/i);
    expect(res.body.message).toContain('200 L');
    expect(res.body.message).toContain('400 L');
    expect(await qtyOf(loose, wh1)).toBe('400');
    expect(await qtyOf(drum, wh1)).toBe('0');
  });

  it('5. converts a Methanol drum to SBP Loose even when chemical links differ', async () => {
    const methanol = await chemical('Methanol');
    const sbp = await chemical('SBP');
    const drum = await drumItem('Methanol Ponpure 160kg', methanol, '160');
    const loose = await looseItem('SBP Loose', sbp);
    await receive(drum, wh1, '2');

    const res = await convert('PACK_TO_LOOSE', drum, loose, '1');
    expect(res.status).toBe(201);
    expect(Number(res.body.data.toQty)).toBe(200);
    expect(await qtyOf(drum, wh1)).toBe('1');
    expect(await qtyOf(loose, wh1)).toBe('200');
  });

  // ---------- 6-8 productions ----------
  async function thinnerSetup(mxStock: string) {
    const ea = await looseItem('EA');
    const sbp = await looseItem('SBP');
    const mx = await looseItem('MX');
    const thinner = await unitItem('Thinner');
    await receive(ea, wh1, '150');
    await receive(sbp, wh1, '80');
    await receive(mx, wh1, mxStock);
    const body = {
      jcNo: uniq('JC'),
      locationId: wh1,
      date: DATE,
      outputItemId: thinner,
      outputQty: '5',
      lines: [
        { itemId: ea, qtyPerUnit: '20' },
        { itemId: sbp, qtyPerUnit: '10' },
        { itemId: mx, qtyPerUnit: '5' },
      ],
    };
    return { ea, sbp, mx, thinner, body };
  }

  it('6. produces 5 x Thinner (EA 20 L, SBP 10 L, MX 5 L per unit) => EA -100, SBP -50, MX -25, Thinner +5', async () => {
    const { ea, sbp, mx, thinner, body } = await thinnerSetup('40');

    const preview = await post('/productions/preview', body);
    expect(preview.status).toBe(200);
    expect(preview.body.data.canProduce).toBe(true);

    const res = await post('/productions', body);
    expect(res.status).toBe(201);
    expect(await qtyOf(ea, wh1)).toBe('50'); // 150 - 100
    expect(await qtyOf(sbp, wh1)).toBe('30'); // 80 - 50
    expect(await qtyOf(mx, wh1)).toBe('15'); // 40 - 25
    expect(await qtyOf(thinner, wh1)).toBe('5');
  });

  it('7. rejects the same production when MX stock is 24 L and changes NO stock', async () => {
    const { ea, sbp, mx, thinner, body } = await thinnerSetup('24');

    const preview = await post('/productions/preview', body);
    expect(preview.body.data.canProduce).toBe(false);

    const res = await post('/productions', body);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Insufficient stock/);
    expect(await qtyOf(ea, wh1)).toBe('150');
    expect(await qtyOf(sbp, wh1)).toBe('80');
    expect(await qtyOf(mx, wh1)).toBe('24');
    expect(await qtyOf(thinner, wh1)).toBe('0');
    const saved = await db.select().from(schema.productions).where(eq(schema.productions.jcNo, body.jcNo));
    expect(saved).toHaveLength(0);
  });

  it('8. rejects a production that uses a drum item as input', async () => {
    const chem = await chemical('Methanol');
    const drum = await drumItem('Methanol Ponpure 160kg', chem, '160');
    const thinner = await unitItem('Thinner');
    await receive(drum, wh1, '5');

    const res = await post('/productions', {
      jcNo: uniq('JC'),
      locationId: wh1,
      date: DATE,
      outputItemId: thinner,
      outputQty: '1',
      lines: [{ itemId: drum, qtyPerUnit: '1' }],
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Convert this item to loose first/);
    expect(await qtyOf(drum, wh1)).toBe('5');
  });

  // ---------- 9-13 purchases, transfers, sales ----------
  it('9. purchase of 10 at WH1 => WH1 +10, WH2 unchanged', async () => {
    const item = await unitItem('Widget');
    await receive(item, wh1, '10');
    expect(await qtyOf(item, wh1)).toBe('10');
    expect(await qtyOf(item, wh2)).toBe('0');
  });

  it('10. transfer of 4 from WH1 to WH2 => WH1 -4, WH2 +4', async () => {
    const item = await unitItem('Widget');
    await receive(item, wh1, '10');

    const res = await post('/transfers', {
      fromLocationId: wh1,
      toLocationId: wh2,
      date: DATE,
      lines: [{ itemId: item, qty: '4' }],
    });
    expect(res.status).toBe(201);
    expect(await qtyOf(item, wh1)).toBe('6');
    expect(await qtyOf(item, wh2)).toBe('4');
  });

  it('11. rejects selling more than available', async () => {
    const item = await unitItem('Widget');
    await receive(item, wh1, '5');

    const res = await sell(item, wh1, '6');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/available 5, required 6/);
    expect(await qtyOf(item, wh1)).toBe('5');
  });

  it('12. two concurrent sales of the last unit => only one succeeds', async () => {
    const item = await unitItem('Widget');
    await receive(item, wh1, '1');

    const results = await Promise.all([sell(item, wh1, '1'), sell(item, wh1, '1')]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 400]);
    expect(await qtyOf(item, wh1)).toBe('0');
  });

  it('13. cancelling a sale restores stock and writes a reversal row in the ledger', async () => {
    const item = await unitItem('Widget');
    await receive(item, wh1, '10');
    const sale = await sell(item, wh1, '4');
    expect(sale.status).toBe(201);
    expect(await qtyOf(item, wh1)).toBe('6');

    const cancel = await post(`/sales/${sale.body.data.id}/cancel`, {});
    expect(cancel.status).toBe(201);
    expect(cancel.body.data.status).toBe('CANCELLED');
    expect(await qtyOf(item, wh1)).toBe('10');

    const reversals = await db
      .select()
      .from(schema.stockMovements)
      .where(and(eq(schema.stockMovements.refId, sale.body.data.id), eq(schema.stockMovements.type, 'REVERSAL')));
    expect(reversals).toHaveLength(1);
    expect(Number(reversals[0].qtyChange)).toBe(4);

    const again = await post(`/sales/${sale.body.data.id}/cancel`, {});
    expect(again.status).toBe(400);
  });

  // ---------- extra rules from section 4 ----------
  it('blocks cancelling a purchase when the reversal would make stock negative', async () => {
    const item = await unitItem('Widget');
    const purchase = await receive(item, wh1, '10');
    expect((await sell(item, wh1, '4')).status).toBe(201);

    const res = await post(`/purchases/${purchase.id}/cancel`, {});
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Cannot cancel/);
    expect(await qtyOf(item, wh1)).toBe('6');
  });

  it('rejects fractional quantities for DRUM / UNIT items and inactive items', async () => {
    const item = await unitItem('Widget');
    const frac = await post('/purchases', {
      supplierId,
      locationId: wh1,
      invNo: uniq('P'),
      date: DATE,
      lines: [{ itemId: item, qty: '1.5' }],
    });
    expect(frac.status).toBe(400);

    const patch = await request(app.getHttpServer())
      .patch(`/api/items/${item}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isActive: false });
    expect(patch.status).toBe(200);
    const inactive = await post('/purchases', {
      supplierId,
      locationId: wh1,
      invNo: uniq('P'),
      date: DATE,
      lines: [{ itemId: item, qty: '1' }],
    });
    expect(inactive.status).toBe(400);
    expect(inactive.body.message).toMatch(/inactive/);
  });
});
