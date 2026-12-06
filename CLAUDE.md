# Coliseum

A research collector that records the 90c+ Kalshi market universe every minute. A rules-based trading system that decides from this data comes later.

This file is the repo-wide briefing for coding agents. Only rules needed in almost every session belong here; detail lives in `.claude/rules/`, the vocabulary in `CONTEXT.md`, and the current plan in `plans/collector-v1.md`. The old Python system lives in `legacy/` for reference only (`legacy/README.md`).

---

## Environment

- **Runtime and package manager:** Bun. Always use `bun`, never `npm` or `yarn`.
- **Language:** TypeScript strict with `noUncheckedIndexedAccess`.
- **Data:** Drizzle on self-hosted Postgres 17 on the goodboy EC2 box.
- **Search:** web and X search reach xAI Grok through `src/server/xai/search.ts`.
- **Ops:** the collector runs on goodboy from a 1-minute systemd timer in `infra/`. The deployed tree is `~/coliseum` on goodboy, synced from the laptop (not a git checkout).

---

## Commands

```bash
bun run test             # vitest unit tests (tests/unit/)
bun run smoke            # real Kalshi reads + balance + one xAI X search
bun run collector        # one collector cycle against DATABASE_URL
bun run viz              # read-only collector viewer; runs on goodboy as coliseum-viz.service (127.0.0.1:9100)
bun run viz:open         # laptop: tunnel to the goodboy viewer and open http://localhost:9100
bun run lint             # eslint, only when the user asks
bun run knip             # unused files, exports and dependencies
```

### Critical warnings

- **Never typecheck locally.** `bun run typecheck:fast` exists for CI only. Reason about types by reading the code.
- **Database commands are the user's to run.** Edit `src/server/db/schema.ts`, then tell the user to run `bun run db:generate` and `bun run db:migrate`. Everything under `drizzle/` is generated, never hand-written. See `.claude/rules/database.md`.
- **Paper mode is the default.** Trading live is a deliberate change to the trading constants, made by the user. No test or script places a real order unless the user says so in that message.
- **Env vars** are read only through `requireEnv` in `src/server/env.ts`; a new one is added to `.env.example` in the same change.

---

## Git

- `main` is the only long-lived branch. Feature branches are `manit/<description>`.
- Commits are conventional (`feat:`, `fix:`, `refactor:`, `chore:`, `perf:`), under 72 characters. Stage paths explicitly; never `git add .`.
- Agents leave changes uncommitted for the user to review unless asked to commit. Push explicitly to the feature branch: `git push origin HEAD:manit/<description>`.
- Plan docs in `plans/` are never committed unless the user asks.

---

## Directory map

```text
src/lib/enums/          TS enums (DB-backed ones feed pgEnum)
src/lib/types/          types only
src/lib/constants/      tunables: collector.ts, models.ts, kalshi.ts
src/lib/helpers/        pure helpers by <domain>/<concept>.ts
src/lib/errors/         typed error classes
src/server/             I/O: env.ts, db/ (schema, client), kalshi/, xai/
workers/collector/      collector entry (systemd timer)
scripts/                one-off tooling (smoke.ts)
tests/unit/             vitest unit tests, mirroring src/lib/helpers/
infra/                  systemd units
legacy/                 retired Python system, reference only
```

---

## Non-negotiable rules

- **Money is integer $0.0001 units** in trading tables (95c = `9500`); convert only through `src/lib/helpers/kalshi/price-units.ts`. Collector tables use cents.
- **Every order is a limit order with a time-in-force** (`ioc` or `gtc`). Kalshi has no market orders.
- **`src/lib/` is pure.** I/O, env and clients live in `src/server/`; entry points live in `workers/` and `scripts/`.
- **Enums over string unions; `type` over `interface`; no `any`; no inline object types** for inputs or outputs.
- **No barrel files.** Import from the source module with the `@/` alias.
- **Named exports with one-line JSDoc.** Export only what another module consumes.
- **Services throw typed errors** from `src/lib/errors/`, never `{ success: false }`.
- **Immutability, no ternaries, no dead code or TODOs.**
- **Docs update with the change.** A change that invalidates a statement in this file, a `.claude/rules/` file or `CONTEXT.md` fixes it in the same change.

---

## File structure

Every code file uses named sections with this divider (imports never get one):

```typescript
// /////////////////////////////////////////////
/* Section Name */
// /////////////////////////////////////////////
```

The order is Imports → Enums → Types → Constants → Helpers → the file's entry (Client, Service, Worker, Script or Tests). `.claude/rules/code-style.md` has the full table.

---

## Detailed rules and skills

| File | Scope |
|---|---|
| `.claude/rules/code-style.md` | TypeScript style, naming, exports, helpers, sections |
| `.claude/rules/database.md` | Drizzle schema, migrations, access patterns |
| `.claude/rules/testing.md` | Unit tests, smoke test, paper-only rule |

Read the matching rule file and two nearby examples before changing a subsystem. Existing code sets conventions; its logic is audited from first principles.

- **Any change that adds, removes or alters behavior** starts with the `col-implement` skill: grounded premises, one plan doc in `plans/`, then code.
- **Any edit to `src/server/db/schema.ts` or a DB-backed enum** starts with the `col-db-design` skill.
- **Understanding questions** ("how does a collector cycle work") use `col-explain`.
- **Any document an agent reads** (this file, a rule, a skill, `CONTEXT.md`) is written with `col-writing-for-agents`.
