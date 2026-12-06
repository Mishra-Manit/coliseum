---
paths:
  - "**/*.{ts,tsx,mts,cts}"
---

# Code Style Rules

## Enums

- **Enums for every domain value.** A fixed set of values is a TypeScript enum in `src/lib/enums/<domain>.ts` (`Side.Yes`, not `"yes"`), in types, parameters, return types, comparisons and DB writes alike. A new value goes into the enum first.
- **Enums live in enum files, types in type files.** `src/lib/enums/<domain>.ts` holds enums only; `src/lib/types/<domain>.ts` holds types only.
- **DB-backed enums are declared once.** `src/server/db/schema.ts` derives the Postgres type from the TS enum: `pgEnum("side", pgEnumValues(Side))`. Append new values only: member order is the Postgres sort order, and reordering or removing is a destructive type swap.
- **External wire values get an enum too** when code branches on them or builds them (`XaiSearchToolType.Web` for `"web_search"`).
- **Result discriminants** (`reason`, `errorCode`, `status`) use enums.

## Types

- **`type` over `interface`.** Interfaces only for class contracts (`implements`).
- **Shared types live in `src/lib/types/<domain>.ts`.** A type used by one file stays unexported in that file's Types section; the moment a second file needs it, it moves to the lib home.
- **No inline object types for inputs or outputs.** Every object parameter and return type is a named type, including nested shapes and generic arguments.
- **No `any`.** Parse external JSON into named types at the boundary.

## Constants

- **Tunables live in `src/lib/constants/<domain>.ts`.** These files are the control panel: `collector.ts`, `models.ts`, and later `trading.ts` (mode and limits). Changing one is a code change plus a redeploy.
- **Only `src/lib/constants/` exports plain constants.** A file-local constant sits unexported in the file's Constants section.
- **Name magic values.** Counts, limits, keys and timeouts become named constants. `process.env` is read only through `requireEnv` in `src/server/env.ts`.

## Comments

Comments explain the why; names explain the what.

- **Every export gets a one-line JSDoc.** Three lines at most for a function; one paragraph at most anywhere.
- **Comment non-obvious invariants and surprising branches** (why a fetch runs outside the lock, why 0 means "no quote").
- **Never narrate code, reference the task or caller, restate a type, or leave a TODO or commented-out code.**

## Naming and Exports

- **Named exports, no barrel files.** Import directly from the source module through the `@/` alias (`@/lib/...`, `@/server/...`). Files under `workers/` and `scripts/` are entry points and import each other by relative path.
- **Export only what another module consumes.** Tests are not a reason to export; test through the public function that already consumes the internal one.
- **Descriptive names.** A reader understands a function, file or variable without opening the implementation.
- **A rename sweep ends at zero grep hits** across `src`, `workers`, `scripts` and `tests`.

## Services and Errors

- **Services throw typed errors.** Error classes live in `src/lib/errors/<domain>.ts` with an enum error code (`KalshiApiError` + `KalshiErrorCode`). Never return `{ success: false }`.
- **Input objects past three parameters.** A function taking more than three arguments takes one named input type.
- **Infra clients live in `src/server/`** (Postgres, Kalshi, xAI). `src/lib/` stays pure: no I/O, no env, no clients.

## Code Quality

- **Immutability.** Return new objects and arrays; never mutate inputs.
- **No ternaries.** Use `if`/`else` blocks; the lint config enforces it.
- **No simple wrappers.** Delete a function that only forwards a call or renames arguments.
- **A single expression stays at the call site.** A one-statement helper used in one file is inlined, not named.
- **Repeated logic joins the concept file that owns it.** When logic with a decision in it (parsing, ordering, money) appears in a second file, it moves into `src/lib/helpers/<domain>/<concept>.ts` and both import it.
- **No dead code.** No unused exports, imports, branches or types; `bun run knip` finds them.

## Helpers

A helper file is a concept, named for the noun its exports are about: `src/lib/helpers/kalshi/price-units.ts`, `src/lib/helpers/collector/cycle-plan.ts`. A new export joins the file that already names its concept. Pure helpers go to `src/lib/helpers/<domain>/`; anything needing I/O belongs to its client or service in `src/server/`. `utils.ts` and `helpers.ts` name nothing.

## File Structure

Every file is divided into named sections with this divider; imports never get one, and only present sections appear:

```typescript
// /////////////////////////////////////////////
/* Section Name */
// /////////////////////////////////////////////
```

| File | Section order |
|---|---|
| Enum, type, constant files | Enums / Types / Constants |
| Helpers (`src/lib/helpers/`) | Imports → Types → Constants → Helpers |
| Server clients and services (`src/server/`) | Imports → Types → Constants → Helpers → Client or Service |
| Workers and scripts | Imports → Types → Constants → Helpers → Worker or Script |
| Tests | Imports → Constants → Helpers → Tests |
