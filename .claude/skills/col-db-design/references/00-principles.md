# Principles

## Most schema bugs come from two habits

1. **Adding structure before the simplest thing that works**: a table for what is a column, a column for what is a query, a cron for a mess your own code made.
2. **Storing one fact in two places**: a counter beside the rows it counts, a boolean beside the nullable value it describes, a copied FK one join away.

## Name what you are optimizing for

Before arguing for a design, name the axis: drift, query latency, compute cost,
migration cost. "It feels cleaner" is not a reason.

Default tiebreaker: queries are cheap. If drift is the risk, **derive, don't
dual-write.** Copy data only when you can name query latency as the reason.

A concrete failure beats a principle. When two designs disagree, show the sequence of
events that corrupts data, or concede.

## Arguing well

- The existing design gets no home advantage. It is on trial like any new one.
- "N files would change" is sunk cost, not a reason to keep a wrong model.
- At small scale (hundreds of rows) performance arguments are a wash. Say so.
- When an argument is killed by a constraint, concede it and name what is left.

## Build only what is needed

- Cut a column nothing reads.
- One actor per flow until a real second one exists.
- A field every mature product in the category has from day one can ship early. Minimal, not ascetic.
- Deletion is part of the work: ship the removal of the dead services, enum values, and statuses a change obsoletes.

## Ground rules

1. **A row's existence never carries meaning**, and no permission or money rule is derived from a missing row. The one exception: a missing policy row may mean "the default policy".
2. **Prefer a constraint that makes a bug impossible over a rule someone must remember.** App-only rules break at the second writer, the backfill, or the 3am psql session.
3. **No stored counter without a way to recompute it.**
4. **Fewer tables is not the goal.** Removing bug classes is.
5. **Money lives in the ledger.** Balance and P&L are derived from append-only entries, never stored as a mutable number.
6. **Store facts once, keep history append-only, keep keys stable** so recomputes never overwrite history.
