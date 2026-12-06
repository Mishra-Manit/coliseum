# Money

**Balance is derived, never stored.** Cash is `SUM(ledger.amount)` per mode; a position is
`SUM(contracts_delta)` per `(mode, ticker, side)`. Most other rules follow from this.

- **Units:** trading tables hold bare integers in Kalshi's smallest unit, $0.0001 (95c = `9500`, $1 = `10000`); the unit is stated once, in the `src/server/db/schema.ts` header. Collector tables hold integer cents. Never `FLOAT`. Convert at the boundary through `src/lib/helpers/kalshi/price-units.ts`, never with inline `* 100` or `Math.round`.
- **The ledger is insert-only.** Corrections are new reversing rows. An `UPDATE ledger` means the model is wrong.
- **Store facts, derive the rest.** A fill stores `amount` (net of fee) and `fee`; its price is derived, so it cannot disagree with them.
- **Idempotency:** a live fill's `kalshi_trade_id` is unique and a settlement is unique per `(mode, ticker, side)`, so a re-synced fill or settlement inserts nothing. An order's key is its `decisions.id`, sent as `client_order_id`.
- **Cross-row invariants are runtime asserts, not CHECKs.** "A sell never exceeds the held position" lives in the trade tool's transaction with a typed error.
- **Money FKs are `ON DELETE RESTRICT`.**
- **The reconciler flags drift against Kalshi's reported balance; it never fixes it silently.**
- **Every money row carries `mode`,** so paper results can never be summed into the live balance.
- **Ship the reversal path with the forward path.** Every new condition that books money needs its reversal counterpart in the same change.
