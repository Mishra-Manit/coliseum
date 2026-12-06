# Columns

## Derive, don't store

Don't store what an FK or other columns already know. A same-row derivation can be a
`GENERATED ALWAYS AS (...) STORED` column (no subqueries, no `now()`).

Store a derived value anyway only when:

1. **Recomputing would lose history**: the source rows keep changing.
2. **A human approved it**: freeze what they saw, or it changes under their approval.
3. **It is the record**: `order_line.unit_price` is what was charged, not a copy of today's price.

A value written once inside the creating transaction can't drift. A counter bumped by
a retrying writer will. Any other copy needs a recompute function and a query that
reports drift. If you can't write that query, don't store the copy.

## Nullability

- **A nullable value beats a boolean next to it.** `purchase_amount` NULL means "not for sale". Adding `is_purchasable` makes "not for sale" possible two ways.
- **A nullable timestamp beats a boolean**: `disabled_at` says whether and since when.
- Two mutually exclusive timestamps with `num_nonnulls(...) <= 1` can replace a status enum.
- Decide `.notNull()` at creation. In Drizzle it changes the TS type, and adding it later needs a backfill.
- Never a sentinel (`-1`, `''`, `'N/A'`) in place of NULL.

## Enums

- A fixed set of strings the code branches on is a `pgEnum`, derived from the TS enum in `src/lib/enums/` via `pgEnumValues()` (see `.claude/rules/database.md`).
- Append only. Removing or reordering a value means recreating the type.
- An enum never queried in SQL can stay TypeScript-only.
- Split a status that answers two questions.
- Use a lookup table instead when the set is edited at runtime or values need attributes (label, order, active flag).

## Normalization, practically

A design is normalized enough when no fact can be stored twice and disagree. Write down
"what determines what" before the columns, and put a `UNIQUE` on every natural key, not
just the `uuid` PK.

When a column must copy a fact from another table, make it unable to disagree: add
`UNIQUE (id, fact)` on the source and a composite FK `(source_id, fact)` on the copy.

## Time

- Every timestamp is `timestamptz` (`withTimezone: true`; Drizzle defaults to without).
- If a timestamp round-trips through a JS `Date`, use `{ precision: 3 }`, or keyset cursors skip rows.
- "When it happened" and "when we recorded it" are two columns.
- Which trading day a row belongs to gets its own `day_key` column; `created_at` can't do that job.
- Order by `(created_at, id)`, never `created_at` alone.
- A validity period is a `tstzrange` with an `EXCLUDE` constraint, not two loose timestamps; checking overlap in app code is always a race. Drizzle needs a `customType`, and the generated migration needs extending; the user reviews that.
- "At most one current row per parent" is a partial unique. "At least one" can't be a constraint; enforce it on write.

## Audit and immutable rows

- An audit row outlives its subject: `(subject_type, subject_id)` with no FK, plus snapshots of who/what it was.
- Ledgers, fills, settlements, decisions: insert only. Corrections are new rows. If you are writing `UPDATE ledger`, the model is wrong.
