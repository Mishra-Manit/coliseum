# Grain and Shape

## Name the grain

> One row per ______.

Put this sentence on the first line of the table's JSDoc. A table without one drifts
into rows nobody can query correctly.

- **The grain follows what is audited.** If each decision is reviewed on its own, each decision is a row, not an item in a JSONB array.
- **Group at the level the decision is made at.** One row per market per wake when the agent decides per market; not one row per tool call.
- **Store the obligation, not the attempt.** One row per order intended. Retrying a submit four times is still one row; attempts live in existing telemetry.
- **Changing a grain: list every reader first.** Readers that assume one row per parent break all at once.

## Questions to answer before locking the grain

Ask the user when the code can't answer them.

1. **How many can one parent hold?** That is a business fact. A `unique(user_id, role)` key quietly answers "many".
2. **Is this fact already stored somewhere?** If yes, derive from there. Telltale signs: a join whose only job is checking two columns agree, or a "dual-written until…" comment.
3. **What reads this after the first run?** If only a backfill, seed, or one-time script (`scripts/`) does, it's a script argument, not a table.

## Table, column, or nothing

| It is really… | It belongs… |
|---|---|
| an audit fact | in the existing append-only ledger |
| current state of a row | as a column on that row |
| a variation of an existing table | in that table, renamed or generalized |
| derivable from existing rows | nowhere; derive it |
| genuinely new, at a new grain | in a new table |

- 1:1 with an existing row means columns on that row, not a table.
- Before adding a table, check whether an existing table's FK, CHECK, or name is the only thing stopping it from holding this data. Loosen that instead.
- No table per kind of event: add a nullable column and an enum value to the existing table.
- No table just to gate which Kalshi data the collector ingests, when existing rows already say which markets matter. Derive it by join.
- Keep status next to the thing it describes.

## One table with `kind`, or several

- **One table with a `kind` enum** when the kinds share a shape and differ only in payload.
- **Separate tables** when they update differently, or when merging would leave most columns NULL for most rows.
- When merging tables, check each partial unique index. Two that look alike usually guard two different rules.

## Relationships

| Shape | Model |
|---|---|
| one-to-many | child table with an FK (or JSONB if never queried per item) |
| many-to-one | FK to the shared row; never copy its string |
| many-to-many | junction table, two FKs, compound PK; never an array of ids |
| one of several parents | one nullable FK per parent + `num_nonnulls(...) = 1` (under ~4 parents) |

Use `owner_type` + `owner_id` only for audit rows that must outlive their subject.

## JSONB or columns

| JSONB when | Columns or a table when |
|---|---|
| the shape is still unknown | the shape is stable |
| read and written as a whole | you filter, join, or aggregate on a field |
| small and bounded | it grows with usage |
| no FK needed | you need a real FK |

- Name JSONB for its domain (`intake`, `qc`), never `data`.
- Keep who/when stamps beside the blob, not inside it.
- Promote a field to a column the moment a query filters on it.
- Partial updates use `jsonb_set` in SQL, never read-spread-write, or a concurrent edit to another key gets reverted.
- A marker column + blob pair stays in sync with `CHECK ((marker IS NULL) = (blob IS NULL))`.
