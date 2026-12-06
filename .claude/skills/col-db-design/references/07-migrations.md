# Migrations

The user runs `bun run db:generate` and `bun run db:migrate` (drizzle-kit). Agents never
run either. Migrations live in `drizzle/`; never write or edit one by hand. Hand the user
this checklist with the `schema.ts` edit. Conflicts and the local database lifecycle live
in `.claude/rules/database.md`.

## Old and new code run side by side

During a rollout, the old collector or agent process, new code, and old rows coexist (the
collector timer may fire mid-deploy).

- **Add columns nullable or with a default.** Never `NOT NULL` without a default on a populated table.
- **Rename or remove in stages:** add the new column, backfill, write both, switch reads, then drop the old one once nothing reads it. One `schema.ts` edit per stage.

## Checklist

- [ ] **Renames:** list every renamed column; the drizzle prompt must be answered **rename**, not drop-and-add, or the data is lost.
- [ ] **New `NOT NULL` on a populated table** has a real backfill default.
- [ ] **New CHECK or UNIQUE on a shipped table:** run a query proving zero existing rows violate it first.
- [ ] **New enum value used in the same migration** (in a predicate, CHECK, or generated column) fails with 55P04. Split into two migrations.
- [ ] **Composite FK to a unique index created in the same migration** fails with 42830. Split into two migrations.
- [ ] **Destructive ops** (`DROP … CASCADE`, precision changes): prove the table is empty everywhere, or stage it.
- [ ] **Backfills run as a script in `scripts/` with a dry run**, never raw SQL.
- [ ] **Batch it:** generate once when the domain's schema is done, not per change mid-domain.
- [ ] **Take a backup first** when the migration is destructive; the database is self-hosted on goodboy.

## Verification

Passing CI typecheck and unit tests is not verification of a migration. Say whether the
user applied it to a local or goodboy database and what was checked after.

A unit test that mocks the database proves little about a WHERE clause: assert on the
captured predicate, then delete the predicate and watch the test fail.
