---
paths:
  - "src/server/db/**/*.ts"
  - "src/lib/enums/**/*.ts"
  - "drizzle.config.ts"
  - "workers/**/*.ts"
---

# Database Rules

**Before editing `src/server/db/schema.ts` or a DB-backed enum in `src/lib/enums/`, invoke the `col-db-design` skill and follow it.** It decides grain, columns and enums; this file holds the conventions the result must satisfy.

## Schema conventions

- The whole schema is `src/server/db/schema.ts`, and every table's first JSDoc line states its grain ("One row per ...").
- Enums derive from the TS enum: `pgEnum("name", pgEnumValues(DomainEnum))`. Append values only.
- Money in trading tables is integer $0.0001 units; collector tables use integer cents.
- Money foreign keys are `ON DELETE RESTRICT`.
- `schema.ts` imports only from `drizzle-orm` and `src/lib/enums/`, so drizzle-kit can load it in isolation.

## Who runs what

**The user runs every database-changing command.** After a schema edit, tell the user to run:

| Command | What it does |
|---|---|
| `bun run db:generate` | drizzle-kit writes a migration into `drizzle/` from `schema.ts`. Review the SQL before applying |
| `bun run db:migrate` | drizzle-kit applies pending migrations to `DATABASE_URL` (goodboy Postgres, port 5433 over the SSH tunnel from a laptop) |

Agents never run either command or hand-write anything under `drizzle/`. A destructive change (a drop, a type swap) gets a `pg_dump` backup first.

## Access patterns

- `src/server/db/client.ts` owns the one pool, `sqlClient` (postgres.js). The collector writes raw SQL through it, such as its `unnest` bulk writes.
- A multi-statement write runs in one transaction (`sqlClient.begin`).
- Cross-host exclusion uses a transaction-scoped advisory lock (`pg_try_advisory_xact_lock`), as `workers/collector/run-cycle.ts` does.
- Idempotent ingest: unique key on the external id (`kalshi_trade_id`), `ON CONFLICT DO NOTHING`, and branch on rows inserted.
