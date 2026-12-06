---
name: col-db-design
description: Design or change database storage in Coliseum — a new table, a new column, a `pgTable` or `pgEnum`, an index, a constraint, a DB-backed enum in `src/lib/enums/`, a ledger or money column, or a reshape of an existing table. Use before ANY edit to `src/server/db/schema.ts`, before the user runs `db:generate` or `db:migrate`, and whenever a feature needs to store something — including mid-implementation, when `col-implement` reaches the schema. Triggers: "add a field", "store X", "new table", "migration", "drizzle", "schema", "column", "enum value", "ledger".
---

# Database Design

Design the schema with the user, not for them. They know what the trading system needs; you know
the code. Ask, show options, and land on the simplest shape that works. The rules in
`references/` come last, to check a shape the user already agreed to.

Each step ends when the user agrees.

## 1. The job

Write one sentence on what this storage is for. If the user already said what they
want, quote them word for word. Check `src/server/db/schema.ts` for anything that already
stores something close, and `CONTEXT.md` for the right words (decision, ledger, fill,
settlement, memory, band).

## 2. The features

List every feature that could be included, each with where it came from: the user, the
code, `plans/coliseum-v2.md`, or you. Ask the user which are in, in one
`AskUserQuestion` with `multiSelect`. Only a yes puts a feature in.

Ask the facts the code can't answer: how many per parent, which writer owns a row
(collector or agent), what ends it, who reads it.

## 3. Options

Show 2–4 shapes that really differ: a new table, columns on an existing table, a
generalized existing table, or no storage at all (derive it). For each:

- its columns, one per bullet
- good at: one line
- costs: one line

Recommend one in a sentence and let the user pick or mix. For a hard fork, offer a
`council` run.

## 4. Columns

Show the chosen shape with a one-line purpose per column (`id`, timestamps and foreign
keys just say what they are). If you can't say why a column exists, ask or drop it. If
something reverses an earlier choice, say so.

## 5. Check it

Run the passes that apply, loading each file when you reach it:

```
references/
  00-principles.md   ground rules; name what you are optimizing for
  01-grain.md        one row per what; table vs column vs JSONB
  02-naming.md       names, the 63-byte limit, house vocabulary
  03-columns.md      derive vs store, nullability, enums, time
  04-constraints.md  CHECKs, NULL traps, uniques, FK on-delete, indexes
  05-concurrency.md  guarded writes, idempotency, no sweep crons
  06-money.md        only when a column holds money
  07-migrations.md   the checklist to hand the user
```

Fix technical issues yourself. Anything that changes trading behavior goes to the user.

## 6. Hand off

Write the plan to `plans/<slug>.md`: the job, features in and out, the options and the pick,
the tables with column purposes, and one sentence per relationship. Plan docs stay
uncommitted unless the user asks.

Then make the `schema.ts` edit and tell the user to run `bun run db:generate` and
`bun run db:migrate`, with the checklist from `references/07-migrations.md`. Agents never
run either command, and never write anything under `drizzle/` by hand.
