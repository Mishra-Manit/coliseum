---
name: col-explain
description: Explain how something in Coliseum works by tracing a real run end-to-end. Use whenever the ask is understanding, not change — "how does X work", "walk me through X", "explain the flow", "what happens on a wake", "how is X stored", "trace the lifecycle of X", or a question about the collector, the agent, a tool, the ledger, or a data model. Reads the actual code and persistence paths, then narrates one concrete example from entry point to outcome as an in-depth case study grounded in anchors. Not for making code changes (use col-implement) or one-line factual lookups.
---

# Coliseum Explain

Answer "how does it work" by following one real run all the way through the system, then narrate it as a case study. The value is the unbroken trace grounded in the actual code — not a summary of what each layer is called.

**Announce at start:** "Tracing [subject] end-to-end. Reading the real path first, then I'll walk you through it."

## When this fires vs. when it doesn't

- **Fires** on questions about how a flow, subsystem, boundary, or data model works — anything where the honest answer is a path through several files and layers.
- **A one-symbol lookup** ("what does this helper return", "where is X defined") gets a direct answer with an anchor, not a case study. Answer it and stop.
- **Calibrate depth to the subject, not to a fixed template.** A single helper is a short trace; a full wake — market in, research, debate, order, fill, ledger — is the deep case study. Match the reading effort to which one it is.

## Process

### Step 1: Pin the entry point and the concrete example

Understanding travels on a concrete example, never an abstraction. Before reading widely, fix two things:

1. **The entry point** — the exact place a run enters: `workers/collector/run-cycle.ts`, a wake in `workers/agent/` (phase 3, may not exist yet), a script in `scripts/`. Name the file.
2. **One concrete example** — a specific run doing a specific thing ("the collector sweeps an open market whose band changed", "the agent wakes and passes on a market"), so every later hop has a real value flowing through it, not a type.

Orient with the sources of truth before guessing: `CONTEXT.md` for what the domain words mean, `CLAUDE.md` for where each layer lives, `plans/coliseum-v2.md` for intent (a plan is intent, not proof of what is built), and `legacy/` only to see what the old Python system did.

Step 1 is done when the entry file and the concrete example are both named.

### Step 2: Trace every hop through the real code

Follow the example forward, reading each file as you reach it, until the trace runs unbroken from entry point to outcome. The hops that matter in this codebase:

- **The entry** — timer, wake trigger, or script; what config and env it reads (`src/server/env.ts`, `src/lib/constants/`).
- **The Kalshi edge** — `src/server/kalshi/auth.ts` and `client.ts`: signing, requests, and the unit conversion in `src/lib/helpers/kalshi/price-units.ts`.
- **The model edge** — the pi agent SDK on xAI Grok, and `src/server/xai/search.ts` for search calls. Tool parameter schemas are TypeBox in `src/lib/schemas.ts`.
- **Pure logic** — the helpers in `src/lib/helpers/<domain>/` (for example `collector/cycle-plan.ts`) that take `now` as a parameter.
- **Persistence** — the Drizzle tables and enums the example reads and writes, and the state it transitions. Pull the shape from `src/server/db/schema.ts` and the enum's source in `src/lib/enums/<domain>.ts`.
- **The way out** — what is written, logged, or placed on Kalshi, and in which mode (paper or live).

**For a wide trace, gather in parallel.** When the path plausibly spans many files across several layers, dispatch `Explore` subagents — one per layer — so the breadth stays out of the main context and you keep the conclusions, not the file dumps. For a narrow trace, read directly.

**Ground every hop in an anchor.** A claim about what the code does is written `path/file.ts:symbol`, never a line number and never from memory. A hop you cannot anchor is a hop you have not actually found yet — keep reading until you can.

Step 2 is done when the example flows unbroken from entry to outcome and every hop carries an anchor.

### Step 3: Cover the persistence design deliberately

Storage is where "how it works" usually hides, so give it its own pass rather than mentioning tables in passing:

- Which tables the example touches and how they relate (the foreign keys that actually matter to this flow).
- The lifecycle: the states a row moves through, driven by which enum, written by which code. Reordering or removing an enum value is a destructive type swap, so member order is the sort order — note it if the flow depends on ordering.
- What is stored versus derived on read (balance is derived from the ledger), and the units (`$0.0001` integers in trading tables, cents in collector tables).

### Step 4: Narrate the case study

Write it as flowing technical prose following the one concrete example from Step 1 through the whole lifecycle, in order, each hop naming its mechanism and its consequence together — not a layer-by-layer glossary. Use the repo's own vocabulary from `CONTEXT.md` (wake, decision, pass, ledger, fill, settlement, band, …) exactly.

Cover, woven into the narrative rather than as a checklist:
- **The why**, not only the what — the design decision behind a hop, the reason a boundary exists, the gotcha no config file confesses. This is the part a reader cannot get by grepping, so it earns the most space.
- **The failure modes** the path guards against, and what happens when the guard fires (which typed error, what is logged or rolled back).
- **Where it could bite** — the non-obvious edge, the ordering assumption, the unit mix-up, the thing that breaks if you change it naively.

### Step 5: Offer a diagram when the flow earns one

For a trace that crosses several layers or forks, a sequence or lifecycle diagram carries the shape better than prose. Draw it as ASCII in the reply; offer an artifact only when the flow is genuinely complex. A short trace ends in the terminal.

## Principles

- **The trace is the answer.** An unbroken path of anchored hops beats any amount of prose about what the layers are named.
- **Code grounds claims about code; the user settles trading intent.** If the "why" is a policy decision the code cannot reveal, say so rather than inventing a rationale.
- **Cache what can't be looked up.** Spend the words on the reason and the gotcha; point at `schema.ts`, `package.json` scripts, and `--help` for what the reader can look up themselves.
- **No changes.** This skill reads and explains. A change that emerges from the walkthrough is a separate `col-implement` run.
