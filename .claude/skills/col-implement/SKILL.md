---
name: col-implement
description: The default way code changes are made in Coliseum. Use for any change that adds, removes, or alters behavior — a feature, a refactor, a collector or agent change, a tool, a script, a schema change — whether the request is a spec or one sentence. Audits the existing logic from first principles (code grounds code claims, questions to the user settle product and trading-policy claims), writes one plan doc in plans/ with premises, failure modes, and checklists, then implements against it. Not for questions, explanations, debugging, or one-line fixes.
---

# Coliseum Implementation

## Overview

Implement a feature from spec to working code. Emphasizes reading before writing, planning before coding, and testing before shipping.

**Announce at start:** "Implementing [feature]. Reading the relevant code first."

## Process

### Phase 1: Audit from first principles (no code changes)

The existing implementation is the source of truth for **conventions** and the starting point for **understanding**. It is not the ground truth for **logic**: audit what the system must do from first principles, and use the code to learn what it does today. `legacy/` (the Python system) is reference only, never a premise.

1. **Read the spec** — plan file, or user description.
2. **Read all relevant existing code** — every file that will be touched or depended upon, plus 2+ examples of the same pattern. Note conventions: naming, file structure, imports, error handling, enums (`src/lib/enums/<domain>.ts`, never in type files, never string-literal unions), section dividers.
3. **Ground every claim.** A statement about what the code does is checked in the code and written with an anchor (`path/file.ts:symbol`). A statement about trading policy or an architectural choice that the code cannot settle is a question for the user. Questions are alignment, not friction: ask them now, in one batch, before designing.
   **A safety premise cites both participants.** "X can't happen because Y" describes an interaction — a race, a wake-vs-wake overlap, a caller-vs-contract. Ground it by reading both sides (the read AND the write, both racers, both transactions), and anchor each side. A premise grounded in one hop ("the lookup filters open orders") is an unverified conclusion wearing a verified clause.
4. **State the premises** — the invariants the finished system must hold, each grounded in code or in an answer from step 3.

Phase 1 is complete when every premise has a source and every open question has been asked.

### Phase 2: Plan doc (present before executing)

One markdown file per piece of work, `plans/<slug>.md`, and it is the only plan. Update it as phases complete; it is the record of what was decided and why. Plan docs are never committed unless the user asks.

```markdown
# <Feature>

**Goal:** one sentence

## Premises
- each invariant, with its source (`path/file.ts:symbol` or "answered by <user>, <date>")

## Current system
What exists today, grounded in anchors. Understanding, not ground truth.

## Target system
The cleanest design that holds every premise. Not the smallest diff. Say what it deliberately omits.

## Failure modes
| Failure | What catches it | Cost | Keep? |
Every guard earns its row: name the failure it catches and what it costs. A guard whose failure cannot be named, or whose cost outweighs the failure, is cut here.

## Phases
### Phase N: <name>
- [ ] concrete step with file path
Each phase ends on a checkable condition.

## Verification
How the finished system is shown to hold each premise.
```

**Decision ladder — run it for every step, stop at the first rung that holds:**
0. **State the premises, then the simplest design that holds all of them, and what it deliberately omits.** Write the omission down; it is usually the design.
1. **Does this need to exist?** A step that resets, clears, drops, or undoes state means the state outlived its purpose. Fix the lifetime of the resource — create it at the start of the run, destroy it at the end — and the undo step disappears.
2. **Does something here already do it?** Reuse the helper, script, or command that exists.
3. **Is there one entry point?** One command runs the whole lifecycle for a human.
4. **Only then write the cleanest design that holds the premises.** Fewest lines is not the measure: a smaller diff that leaves a premise unmet is a second bug.

When the reviewer proposes a different design, restate it in its strongest form, then choose one design and say why. Change position only for a reason you can name in the code.

**Plan quality checks — revise until all pass:**
- Does every premise trace to code or to an answer from the user?
- Does any step change a shared function's contract — its return shape, its WHERE, when it can return null? Then the plan lists **every caller** (the grep output, not a summary) with how each handles the new contract; callers that keep the old assumption are steps in the plan, not follow-ups.
- Does any step touch money or order flow? Then the plan names the units at every boundary (`$0.0001` integer units in trading tables, integer cents in collector tables, Kalshi's own price unit at the API edge) and the mode (paper or live) each path runs in.
- Is every step necessary, and does every guard have a named failure and an acceptable cost?
- Are potential bugs addressed in the plan, not after?
- Does it match conventions from the examples read in Phase 1?
- Could an agent that only writes code follow it without making a decision?

**Adversarial audit — structural plans only.** A plan that adds or reshapes a flow, data model, tool, persisted state, or pipeline is audited before the user sees it; a plan whose steps are all renames, constants, or copy skips this.
1. **Launch three independent auditors in parallel** — three subagents in one message, each given the plan doc path and told to break it: a premise the code contradicts, a failure mode with no row, a race, a caller left on the old contract. None sees another's output.
2. **Run the simplicity audit yourself** — every type, field, branch, helper, and guard in the Target system answers "what breaks if this didn't exist?"; a piece with no answer is cut.
3. **Verify each finding in the code** before acting on it; a finding the code refutes is rejected with its anchor.
4. **Revise the plan and record the audit** — add an `## Audit` section listing each accepted finding with the change it made, and each rejected finding with the reason.

The audit is complete when every finding is either reflected in the plan or rejected with a reason.

Present the plan doc. Wait for approval before proceeding.

### Handoffs — stop and invoke another skill

Some parts of a change are owned by a narrower skill. When Phase 2 or Phase 3 reaches one,
invoke it, follow it to completion, and come back — do not decide it inline.

| The change touches | Invoke | Instead of |
|---|---|---|
| `src/server/db/schema.ts`, a `pgTable`/`pgEnum`, a DB-backed enum in `src/lib/enums/`, or anything that will need a migration | `col-db-design` | picking a column type or table grain at the edit site |
| `CLAUDE.md`, a `.claude/rules/` file, a skill, `CONTEXT.md` | `col-writing-for-agents` | writing agent-facing prose by feel |

### Phase 3: Implementation

1. **Follow the plan doc exactly** — decisions were made in Phase 2; an implementer that finds a decision missing stops and adds it to the doc rather than improvising
2. **Match conventions religiously** — naming, ordering, section dividers, boilerplate must match existing code
3. **Write clean code** — small functions, clear names, no dead code, no TODOs, no simple wrapper functions, and shared logic living in the helper file that already names its concept
4. **Validate after each logical unit:**
   - Tests: `bun run test` for the relevant unit tests
   - Lint only when the user asks; **never run a typecheck locally** — CI runs `typecheck:fast`. Reason about types by reading the code.
5. **If something doesn't work** — stop, diagnose, fix before moving on. Don't accumulate broken state.

### Phase 4: Verification

1. Run the unit tests (`bun run test`); lint only if asked
2. Check that every new entity has all boilerplate its peers have
3. Verify the implementation matches the plan — flag any deviations
4. Mark every phase checklist complete in the plan doc and present a summary of what was done
5. **A fix closing review findings gets independent eyes.** When the session that found the bugs also wrote the fixes, the fix diff is reviewed by a fresh session or agent sharing none of the finding session's context before merge — the author's premises are exactly what needs adversarial reading

## Key Principles

- **Read before write** — never guess at patterns, always verify from the codebase; never guess at trading policy, ask
- **Simple > clever** — the best implementation is the one with the fewest moving parts
- **No simple wrappers** — delete functions that only forward calls or rename arguments without adding policy, validation, orchestration, or meaningful readability
- **Shared helpers over duplication** — if helper logic appears in a second file, move it into the helper file that already names its concept and import it from both; a single expression stays inline at each call site instead
- **Bug resistance** — think about edge cases during planning, not after shipping
- **Fix the class, not the instance** — a bug fix names the bug's class (a missing key-set in a union, an unguarded write, a unit mix-up between cents and `$0.0001`) and greps for siblings before the phase closes; siblings found become steps in the same plan
- **Conventions are law** — match existing code exactly, even if you'd prefer something different
- **Fail fast** — if a step breaks, fix it immediately rather than continuing with broken state
- **Paper before live** — new order-placing behavior is exercised in paper mode first
- **No autonomous DB changes** — never run `db:generate` or `db:migrate`; the user does

## What NOT to Do

- Don't start coding before the plan doc is approved
- Don't skip reading existing examples
- Don't introduce new patterns when existing ones work
- Don't commit the plan doc or any changes unless the user asks
- Don't add dependencies without mentioning them in the plan
