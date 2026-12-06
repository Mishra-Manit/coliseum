---
name: col-writing-for-agents
description: Write or edit any document an agent reads in Coliseum — CLAUDE.md, AGENTS.md, a .claude/rules/ file, a skill, CONTEXT.md, an agent prompt in workers/agent/. Use before adding a rule, writing a skill, or pruning documentation — including mid-implementation, when a code change invalidates a statement in one of these docs. Triggers: "add a rule", "update CLAUDE.md", "write a skill", "document this", "SKILL.md", ".claude/rules".
---

# Writing For Agents

Adapted from Matt Pocock's `writing-for-agents`. The packaging differs across CLAUDE.md,
a rules file, and a skill; the writing does not. Same levers make each one
predictable, because what you are fixing is the *process* the agent runs each time, not
the output it produces once.

## Context pointers

A **context pointer** names out-of-context material and encodes the condition for reaching it.
A skill's `description`, a `paths:` glob in `.claude/rules/`, and a CLAUDE.md line naming a doc
are all the same object. **The pointer's wording, not its target, decides whether the agent
reaches the material.** Excellent material behind a weak pointer is a variance bug — sharpen
the wording before you consider inlining.

A pointer does two jobs: say what the material is, and list the **branches** that should trigger it.

- Front-load the leading word — the pointer does its triggering work there.
- One trigger per branch. Synonyms renaming a single branch are one branch written twice.
- Cut identity the body already carries.

A `paths:` glob aimed at a directory that does not exist never loads. Check that every glob in
`.claude/rules/` matches at least one file (`workers/agent/` is future, so say so in the rule).

## The two loads

- **Context load** — always-loaded material spending tokens every turn whether or not it fires:
  CLAUDE.md, every skill `description`.
- **Cognitive load** — the cost on the human of knowing which document exists and when to reach
  for it. Not a cost to minimise; it is the price of human agency. Spend it where human judgement
  matters.

CLAUDE.md is pure context load. Keep it under ~200 lines and make it point, not explain.

## Information hierarchy

1. **In-file step** — what the agent does, in order.
2. **In-file reference** — consulted on demand. A flat peer-set (every rule of a review on one rung)
   is a fine arrangement, not a smell.
3. **Disclosed reference** — pushed behind a pointer, loaded only when it fires
   (`.claude/rules/`, a skill's `references/`).

**Progressive disclosure** is the move down that ladder so the top stays legible. The cleanest test
is branching: inline what every branch needs, disclose what only some branches reach.

**Sprawl** is the failure here — a document too long even when every line is live. Attention thins
across the excess. The cure is the ladder, not tighter prose.

## Prompt the positive

Steering by prohibition drags the forbidden thing into context and makes it *more* available.
Say the target behaviour; the banned one then never gets spoken.

```
weak    "never use string-literal unions"
strong  "fixed value sets are TS enums in src/lib/enums/<domain>.ts"

weak    "don't put clients in src/lib/"
strong  "DB and Kalshi clients live in src/server/"
```

A prohibition earns its place only as a hard guardrail you cannot phrase positively — and even
then, pair it with the positive target. (Live-money guardrails are the legitimate case.)

## The environment is a source of truth

`package.json` scripts, the directory layout, `--help` output, and `schema.ts` are all sources of
truth. **A document that restates one is a cache**, and it earns its load only when the lookup is
expensive. Cache what the agent cannot find by looking: the unwritten convention, the reason behind
a choice, the gotcha no config confesses.

## Leading words

A **leading word** is a compact concept already in the model's pretraining that the agent thinks
with while running the document. Repeated as a token, never re-explained as a sentence, it anchors
a whole region of behaviour cheaply, because it recruits priors the model already holds. Coining
your own costs you in definition tokens what an existing word gives free.

Our vocabulary lives in `CONTEXT.md` — **series**, **event**, **market**, **side**, **wake**,
**decision**, **pass**, **debate**, **ledger**, **fill**, **settlement**, **memory**, **mode**,
**units**, **collector**, **band**. Use those words in code, plans, and docs alike; shared
language makes the agent reach the right material more reliably.

## Pruning

Run this pass over anything you edit:

- **Single source of truth.** One authoritative place per meaning. Duplication costs maintenance,
  costs tokens, and inflates a meaning's rank on the ladder past its real importance.
- **Relevance.** Does the line still bear on what the document does? Lines die by never mattering,
  or by going stale as the world moves. Without this pass the default fate is **sediment**: stale
  layers that settle because adding feels safe and removing feels risky. Python-era claims about
  `legacy/` are the first sediment to look for.
- **No-ops.** An instruction the model already obeys by default pays load to say nothing. The test
  is model-relative: does it change behaviour versus the default? Settle disagreements by running
  the document, not by debate. When a sentence fails, delete the whole sentence.

## Completion criteria

Every step ends on a condition telling the agent it is done. A vague bound ("understanding reached")
invites **premature completion**. Sharpen the bound first — it is local and cheap.

The strongest criteria are checkable and exhaustive: "every modified table accounted for" forces
work that "produce a change list" does not.

## Before you finish

- The change updates the doc it invalidates, in the same change.
- Factual claims about code are written as anchors — backticked `path/file.ts` or `path/file.ts:symbol`; never line numbers. Confirm each path exists.
- Every `paths:` glob in a rules file matches at least one file, or is marked future.
- New docs stay uncommitted unless the user asks; CLAUDE.md edits follow its own versioning rules.
