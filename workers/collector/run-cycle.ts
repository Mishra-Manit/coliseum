import type { TransactionSql } from "postgres";
import { COLLECTOR_SETTINGS as cfg, AGED_OUT_RESULT } from "@/lib/constants/collector";
import type { Side } from "@/lib/enums/trading";
import { bandCandidates, planCycle, planObservations, refetchTickers, trackedKey } from "@/lib/helpers/collector/cycle-plan";
import type { CycleStats, NewMarket, Observation, Resolution, Tracked, TrackedMarket } from "@/lib/types/collector";
import type { KalshiEvent } from "@/lib/types/kalshi";
import { sqlClient } from "@/server/db/client";
import { kalshi } from "@/server/kalshi/client";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TrackedRow = {
  id: number;
  ticker: string;
  side: Side;
  close_time: Date | null;
  resolved_at: Date | null;
};

type LockRow = {
  locked: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Arbitrary but stable key naming the collector cycle lock across every host.
const CYCLE_LOCK_KEY = "7261195382041001";
const CHUNK_SIZE = 500;
const SECONDS_PER_HOUR = 3600;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function chunks<T>(rows: readonly T[]): T[][] {
  return Array.from({ length: Math.ceil(rows.length / CHUNK_SIZE) }, (_, i) =>
    rows.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
  );
}

async function loadTracked(tx: TransactionSql): Promise<Tracked> {
  const rows = await tx<TrackedRow[]>`SELECT id, ticker, side, close_time, resolved_at FROM collector_markets`;
  return new Map(
    rows.map((row): [string, TrackedMarket] => [
      trackedKey(row.ticker, row.side),
      { id: row.id, ticker: row.ticker, side: row.side, closeTime: row.close_time, resolved: row.resolved_at !== null },
    ]),
  );
}

async function fetchEvents(eventTickers: readonly string[]): Promise<Map<string, KalshiEvent>> {
  const events = new Map<string, KalshiEvent>();
  const queue = [...eventTickers];
  const worker = async () => {
    for (let ticker = queue.shift(); ticker; ticker = queue.shift()) {
      try {
        events.set(ticker, await kalshi.getEvent(ticker));
      } catch (error) {
        // Omitted, never blanked: a missing event defers its candidates to the next cycle.
        console.warn(`Event fetch failed for ${ticker}:`, error);
      }
    }
  };
  await Promise.all(Array.from({ length: cfg.eventFetchConcurrency }, worker));
  return events;
}

async function insertMarkets(tx: TransactionSql, rows: readonly NewMarket[]): Promise<number> {
  // A stable sort across hosts avoids deadlocks between concurrent multi-row inserts.
  const ordered = [...rows].sort((a, b) => trackedKey(a.ticker, a.side).localeCompare(trackedKey(b.ticker, b.side)));
  let inserted = 0;
  for (const chunk of chunks(ordered)) {
    const values = chunk.map((row) => ({
      ticker: row.ticker,
      side: row.side,
      entry_time: row.entryTime,
      close_time: row.closeTime,
      entry_price: row.entryPrice,
      entry_volume: row.entryVolume,
      entry_open_interest: row.entryOpenInterest,
      title: row.title,
      subtitle: row.subtitle,
      event_ticker: row.eventTicker,
      event_title: row.eventTitle,
      series_ticker: row.seriesTicker,
      category: row.category,
      rules_primary: row.rulesPrimary,
    }));
    const result = await tx`INSERT INTO collector_markets ${tx(values)} ON CONFLICT (ticker, side) DO NOTHING`;
    inserted += result.count;
  }
  return inserted;
}

async function insertChangedObservations(tx: TransactionSql, rows: readonly Observation[]): Promise<number> {
  let written = 0;
  for (const chunk of chunks(rows)) {
    const column = <K extends keyof Observation>(key: K) => chunk.map((row) => row[key]);
    // volume, open interest, last price and sizes are stored but excluded from the comparison:
    // they tick constantly, so including them would make change-only detection meaningless.
    const result = await tx`
      INSERT INTO collector_observations
        (ts, market_id, volume, open_interest, yes_bid, yes_ask, no_bid, no_ask, status,
         last_price, yes_bid_size, yes_ask_size)
      SELECT v.ts, v.market_id, v.volume, v.open_interest, v.yes_bid, v.yes_ask, v.no_bid, v.no_ask, v.status,
        v.last_price, v.yes_bid_size, v.yes_ask_size
      FROM unnest(
        ${column("ts").map((d) => d.toISOString())}::timestamptz[], ${column("marketId")}::int[],
        ${column("volume")}::int[], ${column("openInterest")}::int[],
        ${column("yesBid")}::smallint[], ${column("yesAsk")}::smallint[],
        ${column("noBid")}::smallint[], ${column("noAsk")}::smallint[], ${column("status")}::text[],
        ${column("lastPrice")}::smallint[], ${column("yesBidSize")}::int[], ${column("yesAskSize")}::int[]
      ) AS v(ts, market_id, volume, open_interest, yes_bid, yes_ask, no_bid, no_ask, status,
        last_price, yes_bid_size, yes_ask_size)
      LEFT JOIN LATERAL (
        SELECT o.yes_bid, o.yes_ask, o.no_bid, o.no_ask, o.status FROM collector_observations o
        WHERE o.market_id = v.market_id ORDER BY o.ts DESC LIMIT 1
      ) prev ON true
      WHERE (v.yes_bid, v.yes_ask, v.no_bid, v.no_ask, v.status)
        IS DISTINCT FROM (prev.yes_bid, prev.yes_ask, prev.no_bid, prev.no_ask, prev.status)
      ON CONFLICT (market_id, ts) DO NOTHING`;
    written += result.count;
  }
  return written;
}

async function applyResolutions(tx: TransactionSql, rows: readonly Resolution[]): Promise<number> {
  let updated = 0;
  for (const chunk of chunks(rows)) {
    const result = await tx`
      UPDATE collector_markets m
      SET resolved_at = v.resolved_at, close_price = v.close_price, result = v.result
      FROM unnest(
        ${chunk.map((r) => r.marketId)}::int[], ${chunk.map((r) => r.resolvedAt.toISOString())}::timestamptz[],
        ${chunk.map((r) => r.closePrice)}::smallint[], ${chunk.map((r) => r.result)}::text[]
      ) AS v(market_id, resolved_at, close_price, result)
      WHERE m.id = v.market_id AND m.resolved_at IS NULL`;
    updated += result.count;
  }
  return updated;
}

// /////////////////////////////////////////////
/* Worker */
// /////////////////////////////////////////////

/** One collector cycle: sweep Kalshi, plan, and write under a cross-host advisory lock. */
async function runCollectorCycle(): Promise<CycleStats | null> {
  // The open sweep needs nothing from Postgres, so it runs before the lock: holding the
  // lock across ~20s of HTTP would idle a connection in-transaction.
  const epoch = Math.floor(Date.now() / 1000);
  const sweep = await kalshi.sweepMarkets(
    "open",
    epoch + cfg.minCloseHours * SECONDS_PER_HOUR,
    epoch + cfg.maxCloseHours * SECONDS_PER_HOUR,
  );

  return sqlClient.begin(async (tx) => {
    const [lock] = await tx<LockRow[]>`SELECT pg_try_advisory_xact_lock(${CYCLE_LOCK_KEY}::bigint) AS locked`;
    if (!lock?.locked) return null;

    // Event and resolution fetches stay inside the lock: both derive from the tracked set.
    let tracked = await loadTracked(tx);
    const { candidates, eventTickers } = bandCandidates(sweep.markets, tracked, cfg);
    const events = await fetchEvents(eventTickers);
    const fetched = await kalshi.getMarketsByTickers(refetchTickers(tracked, sweep.markets));

    // Stamped after the fetches: `now` dates the data.
    const now = new Date();
    let plan = planCycle({
      openMarkets: sweep.markets,
      candidates,
      events,
      fetched,
      tracked,
      now,
      cfg,
    });

    const inserted = await insertMarkets(tx, plan.newMarkets);
    if (plan.newMarkets.length > 0) {
      // Re-read for the new surrogate ids so the new markets are observed this cycle too.
      tracked = await loadTracked(tx);
      plan = { ...plan, observations: planObservations([...sweep.markets, ...fetched], tracked, now) };
    }

    return {
      marketsSeen: sweep.markets.length,
      sweepComplete: sweep.complete,
      marketsInserted: inserted,
      observationsWritten: await insertChangedObservations(tx, plan.observations),
      resolutionsUpdated: await applyResolutions(tx, plan.resolutions),
      agedOut: plan.resolutions.filter((r) => r.result === AGED_OUT_RESULT).length,
      eventsFailed: eventTickers.length - events.size,
    };
  });
}

try {
  const stats = await runCollectorCycle();
  if (stats === null) {
    console.log("Collector cycle skipped: another host holds the lock");
  } else {
    console.log("Collector cycle:", stats);
  }
} finally {
  await sqlClient.end();
}
