# Constraints, Foreign Keys, Indexes

The constraint is the correctness; the app check is the friendly error. Keep both.

## CHECK shapes

| Intent | Shape |
|---|---|
| exactly one of N | `num_nonnulls(a, b, c) = 1` |
| both or neither | `(a IS NULL) = (b IS NULL)` |
| implication | `status = 'pending' OR decided_at IS NOT NULL` |
| bounded price | `price_units IS NULL OR (price_units > 0 AND price_units < 10000)` |
| never-zero ledger row | `amount <> 0` |

Use `num_nonnulls(...) = 1` over a two-way XOR when a third option is imaginable.

## Traps

1. **A CHECK that evaluates to NULL passes.** Write pairing checks with `IS NULL` on both sides.
2. **UNIQUE ignores NULLs.** A unique over a nullable column doesn't stop duplicates. Use `NULLS NOT DISTINCT` when NULL means one specific value.
3. **A CHECK can block a legal delete.** Don't require one of several `ON DELETE SET NULL` FKs to be set.
4. **Read the existing CHECK before writing math that feeds it** (e.g. `display_order - 1` against `>= 0`).
5. **Soft delete changes every unique.** Make them partial: `.where(sql\`deleted_at IS NULL\`)`.
6. **A partial unique can't use `now()`.** Key expiring rows off something stable.

## Partial uniques carry business rules

"Only one open X per Y" is a partial unique index, and it is what `onConflictDoUpdate`
upserts against.

```typescript
// at most one settlement per position (src/server/db/schema.ts:ledger)
uniqueIndex("ledger_settlement_uq").on(t.mode, t.ticker, t.side)
  .where(sql`${t.kind} = 'settlement'`)
```

## Where rules live

- Rules spanning tables go in the service, inside the transaction. Row-level CHECKs can't see other tables.
- Rules over many rows (`SUM(fill quantity) <= order quantity`) are asserted in the service in the same transaction, with a JSDoc saying why it isn't a constraint.

## Foreign keys

Decide `onDelete` when declaring every FK:

| ON DELETE | For |
|---|---|
| `cascade` | owned children: per-wake tool-call rows, memory notes |
| `set null` | optional links and actor attribution (`*_by_wake_id`) |
| `restrict` | every money, ledger, order, and fill FK |

- Junction tables get a compound PK over the two FKs, not an `id`.
- Don't drop an FK to undo unwanted coupling. Fix its delete rule.

## Indexes

- Every index slows every write. Add one for a real query, never on spec.
- Composite order: the column in every query first (usually the owner), equality before range. `(a, b)` does nothing for `b` alone.
- Postgres doesn't index the referencing side of an FK. Index FK columns you join or cascade on.
- Skip indexes on low-cardinality status columns of small tables.
- `LIKE '%x%'` can't use a B-tree: use `pg_trgm` or real search. JSONB and arrays use GIN.
