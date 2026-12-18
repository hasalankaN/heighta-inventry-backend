# Chemical Inventory System - Backend

NestJS + TypeScript (strict) + Drizzle ORM + PostgreSQL. Built from `BACKEND_PLAN.md`,
using the same file structure / architecture as the court-booking backend
(feature folders with `module / controller / service / dto`, a global `DatabaseModule`
exposing `DATABASE_CONNECTION`, `common/` response interceptor + exception filter,
`EmailModule` (Brevo)).

## Quick start

```bash
cp .env.example .env            # set JWT_SECRET, ADMIN_PASSWORD
docker compose up -d            # Postgres 16 (+ a chemical_inventory_test database)
yarn install
yarn db:generate                # creates ./drizzle migration files from src/database/schema.ts
yarn db:migrate                 # applies them
yarn seed                       # admin user + warehouses WH1, WH2
yarn dev                        # http://localhost:3000/api   Swagger: /api/docs
```

> `yarn db:generate` must be run once (and again after every schema change) - the migration
> SQL files are produced by drizzle-kit from `src/database/schema.ts`.

## Tests (acceptance tests 1-13 from the plan, plus a few extra rules)

```bash
yarn db:generate                # if not done yet
yarn test:e2e                   # uses TEST_DATABASE_URL (name must contain "test"), runs migrations, truncates tables
```

## Structure

```
src/
  main.ts, app.setup.ts, app.module.ts
  common/        response interceptor, exception filter, pagination, decimal.js helpers, DTO decorators
  database/      schema.ts (all tables), database.module.ts, seed.ts
  auth/          login, /auth/me, global JwtAuthGuard (+ @Public(), @GetUser())
  email/         EmailModule / EmailService (Brevo, same as court-booking) - not used by any feature yet
  locations/ brands/ chemicals/ items/ suppliers/ customers/      master data
  stock/         StockService.applyMovements() (the ONLY place stock changes) + GET /stock
  stock-movements/   append-only ledger
  purchases/ sales/ transfers/ conversions/ productions/         documents
  dashboard/     GET /dashboard/summary
test/            acceptance.e2e-spec.ts
```

## How the rules are enforced

- **One stock gateway:** every document calls `StockService.applyMovements(tx, ...)`. It nets the
  movements per (location, item), locks the stock rows with `SELECT ... FOR UPDATE` in sorted order,
  rejects if any balance would go below 0 (message names item, location, available, required),
  then writes the ledger rows (with `balance_after`) and updates stock. DB also has `CHECK (qty >= 0)`.
- **One transaction per document:** any failing line rolls back everything.
- **Cancel, never edit/delete:** `POST /:id/cancel` writes `REVERSAL` movements (blocked if stock would go negative).
- **Decimals:** `decimal.js` everywhere; quantities travel as strings (`"2"`, `"12.5"`), stored as `numeric(14,3)`.
  DRUM / PACK / UNIT must be whole numbers, KG / L max 3 decimals.
- **Conversions:** client sends only `fromQty`. Backend computes the result from the pack's `looseEquivalent`,
  stores `factor_used`. LOOSE_TO_PACK must give a whole number of packs, otherwise the error lists the nearest valid quantities.
- **Productions:** inputs must be loose (`Convert this item to loose first`), output cannot be an input,
  `total_qty = qty_per_unit * output_qty`.

## Decisions where the plan was silent

- `transfer_no` and `conversion_no` are auto-generated (`TRF-000001`, `CNV-000001`) from DB sequences. `inv_no` and `jc_no` are entered by the user.
- All routes require a JWT except `POST /api/auth/login` and `GET /api/health` (global guard + `@Public()`).
- Responses use the same envelope as the court-booking backend: `{ status, message, data }`; lists return `data: { items, total, page, limit, totalPages }`.
- `POST /conversions/preview` and `POST /productions/preview` return 200 and report stock shortages in the body (`sufficient` / `canProduce`) instead of failing.
- Item `looseEquivalent` is only enforced when a conversion needs it, and is rejected on loose items.
- Chemicals can be deleted only when no item uses them (same rule as brands).
- No email is sent by any feature yet (the plan has none); `EmailService.sendCustomEmail()` is ready to use.
