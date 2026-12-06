---
paths:
  - "tests/**/*"
  - "**/*.test.ts"
---

# Testing Rules

## Where tests live

- **Unit tests:** `tests/unit/<domain>/<concept>.test.ts`, mirroring the `src/lib/helpers/<domain>/<concept>.ts` they cover. Written against `vitest`, run with `bun run test`. Tests never live beside the code they test.
- **Pure logic is the unit-test target:** `src/lib/helpers/` (cycle planning, price units, later sizing and ledger math). Code that needs Kalshi, xAI or Postgres is proven by `bun run smoke` or a paper-mode run, not mocked into a unit test.
- **`scripts/smoke.ts`** makes real Kalshi and xAI calls (cheap reads, the balance and one X search). Run it after changing a client.
- **Never place a real order in a test or script.** Anything that trades runs in paper mode.

## Exports and unit tests

Only export a function another production module consumes; tests are not a reason to export. Test an internal function through the exported function that calls it (`planCycle` covers age-outs and resolutions).

## Pinning tests must be falsifiable

Name the one-line code change that would make the test fail, break it once, watch the test fail, and restore it. A test that compares a value to its own derivation source pins nothing.
