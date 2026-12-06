# Concurrency

A bare `db.transaction()` runs at Read Committed. It does not stop lost updates or two
writers breaking a rule together. Two writers exist here: the collector (systemd timer)
and the agent (wake loop). A slow wake can overlap the next one.

## Writes

- **Prefer one atomic statement** (`SET count = count + 1`) over read-then-write.
- **Read a row, then decide what to write? Lock it** with `.for("update")`.
- **Every status change is a guarded UPDATE**: `WHERE id = $id AND status = $expected`, checked by row count. Leaving out the status lets a replayed Kalshi fill event revive a cancelled order.
- **Zero rows matched usually means success**: someone else already moved it. Re-read and carry on.
- **Never decide "which is newer" by timestamp.** Model a state machine and guard each move.
- Writers that lock several rows take them in the same order every time, or they deadlock.

## Idempotency

Kalshi fills, collector sweeps, and wakes can be seen more than once. Make repeats harmless.

- Record "already processed" in the same transaction as the effect: Kalshi fill or settlement id as the unique key, `INSERT … ON CONFLICT DO NOTHING`, branch on rows inserted.
- `ON CONFLICT DO NOTHING` returns no row. Use `DO UPDATE … RETURNING` if you need it.
- Idempotency keys are `NOT NULL`, minted once per logical operation (one order intent), not per retry. A buy or sell `decisions.id` is that key and is sent as Kalshi's `client_order_id`.
- Write the `decisions` row before calling Kalshi, and never auto-retry a submit whose outcome is unknown; reconcile against Kalshi first.
- Wakes never overlap: one worker process runs one wake at a time. Order state is derived from `ledger` fills, so there is no status column to guard.

## No sweep crons

Find what creates the mess and fix that step. Instead of a timer:

- **fix on read**: flip a stale row when it's next read, guarded on its status
- **retry inside the run** with bounded backoff
- **a stored watermark**, never a fixed lookback window

If a retry fails, revert the state change in a guarded UPDATE so the row isn't stranded.
