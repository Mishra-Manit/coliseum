# Naming

Lock names before the user runs `db:generate`. A rename is free until the first migration and costs a
destructive migration after.

**House rule:** long, clear, domain-scoped names beat short vague ones. Name a column
for what it is, not the mechanism that sets it or the UI that shows it.

## Tables

- `snake_case`, plural nouns, no abbreviations. In Drizzle the TS name is camelCase and the string is the DB name: `timestamp("created_at", ...)`.
- Domain-prefixed where several writers share the database (`collector_`, `trading_`). The prefix is how readers find the owning code.
- Junction tables name both parents (`market_series` (illustrative)).
- Keep table names to ~30 characters so index names fit in 63 bytes.

## Columns

| Kind | Convention | Not |
|---|---|---|
| FK | full parent name: `market_id` | `project_id` |
| actor FK | role + table: `created_by_user_id` | `user_id` |
| boolean | `is_` / `has_` / `can_`, positive | `is_disabled`, `not_deleted` |
| timestamp | past participle + `_at`, always `timestamptz` | `create_date` |
| date only | `_date` | `_at` |
| duration | unit in the name: `timeout_seconds` | `timeout` |
| count | `_count`, integer | `views` |
| ratio | `_rate` (0–1), `_percent` (0–100), or `_bps` | `discount` |
| soft delete | `deleted_at` | `is_deleted` |
| value frozen at an event | `_at` suffix: `fee_at_fill` | reads as live config |

- Same concept, same name, everywhere.
- Don't repeat the table name in a column (`ledger.amount`, not `ledger.ledger_amount`).
- No reserved words (`user`, `order`, `end`).
- Name the value, not the override: `estimated_completion_hours`, not `hours_override`.
- Before renaming toward a name, check nothing already uses it.
- Grep prompts and log strings too, not just identifiers.

## Enums

- Type: singular, names the domain (`order_status`). Values: lowercase `snake_case`, a state not an action (`refunded`, not `do_refund`).
- Values are near-permanent. Spend the extra minute on the name.
- Combine existing enums before adding a value: a limit buy is `side = yes` + `action = buy`, not a new order kind.

## Indexes and constraints

`<table>_<columns_or_rule>_<idx | uq | chk>`. Name a CHECK after its rule
(`ledger_fee_chk`), not `orders_check2`.

Name explicitly: partial indexes, uniques you upsert against, business-rule CHECKs, and
any `NOT VALID` constraint. Postgres can name the rest.

Postgres silently truncates names at 63 bytes, and two of your names sharing their
first 63 bytes collide. Shorten the table part, drop `_id` inside the index name, or
name the access pattern (`ledger_position_idx`).

## House vocabulary (locked; the glossary is `CONTEXT.md`)

| Word | Ruling |
|---|---|
| series / event / market | Kalshi's hierarchy. A market is the tradable unit; never call it a contract or a ticker row. |
| side | `yes` or `no`. |
| wake | One run of the agent loop. |
| decision | What the agent concluded for a market in a wake (trade or pass). |
| pass | A decision not to trade, stored as a decision, never as a missing row. |
| ledger | The append-only money record. Never "balance table". |
| fill | An executed quantity against an order. |
| settlement | A market's resolution payout. |
| units | Integer `$0.0001` in trading tables (95c = 9500). Collector tables use integer cents. |
| band | A collector price band. |
