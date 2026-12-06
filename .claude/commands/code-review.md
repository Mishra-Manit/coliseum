Review the changed files in the current branch against the Coliseum coding conventions. Output a structured list of issues grouped by file, with file:line references. Ignore `legacy/`.

## What to check

### Code Style
- Magic strings or string literals used instead of enums from `src/lib/enums/<domain>.ts`
- String-literal unions for domain values instead of TypeScript enums
- `interface` used instead of `type` for object shapes
- Inline `{ ... }` object types in function signatures instead of named types
- `any` types
- Constants defined inline instead of in `src/lib/constants/<domain>.ts`
- Missing one-line JSDoc on exported functions, types, enums, or constants
- Missing or malformed section dividers, or sections out of order (Imports → Enums → Types → Constants → Helpers → Entry)
- TODO comments or commented-out code
- Dead code or unused imports
- `{ success: false }` return patterns in services instead of thrown typed errors
- Barrel file (`index.ts`) re-exports
- Simple wrapper functions that only forward calls or rename arguments
- Duplicated helper logic that should be extracted to a shared helper file
- Mutation of objects or arrays instead of returning new ones

### Architecture
- DB, Kalshi, or xAI clients instantiated in `src/lib/` instead of `src/server/`
- Env read outside `src/server/env.ts`
- Pi tool parameter schemas written in Zod instead of TypeBox in `src/lib/schemas.ts`
- Types declared in `src/server/` instead of `src/lib/types/<domain>.ts`
- Functions with more than 3 positional parameters instead of an input object
- `@/` alias not used for `src/` imports

### Money and trading
- Inline price or unit arithmetic instead of `src/lib/helpers/kalshi/price-units.ts`
- Cents and `$0.0001` units mixed in one expression, or a money column without its unit in the name
- Market orders, or an order path that does not check mode and limits

### Database
- Raw SQL instead of the `drizzle-orm` query builder
- Multiple related DB writes without a transaction
- Hand-written or edited files under `drizzle/`
- A status change that is not a guarded UPDATE
- Updates to ledger or other insert-only tables

## Output format

For each issue:
```
[FILE:LINE] RULE: description of the violation
```

Group by file. At the end, include a summary count by category. If no issues are found in a category, omit it.
