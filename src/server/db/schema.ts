/**
 * Coliseum schema: the research collector's tables, prices in integer cents.
 */
import { sql } from "drizzle-orm";
import { check, integer, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function ts(name: string) {
  return timestamp(name, { withTimezone: true });
}

// /////////////////////////////////////////////
/* Collector tables */
// /////////////////////////////////////////////

/** One row per (ticker, side) that ever entered the 90c+ research band. Integer cents. */
export const collectorMarkets = pgTable(
  "collector_markets",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    ticker: text("ticker").notNull(),
    side: text("side").notNull(),
    entryTime: ts("entry_time").notNull(),
    closeTime: ts("close_time"),
    entryPrice: smallint("entry_price").notNull(),
    entryVolume: integer("entry_volume").notNull().default(0),
    entryOpenInterest: integer("entry_open_interest").notNull().default(0),
    title: text("title").notNull().default(""),
    subtitle: text("subtitle").notNull().default(""),
    eventTicker: text("event_ticker").notNull().default(""),
    eventTitle: text("event_title").notNull().default(""),
    seriesTicker: text("series_ticker").notNull().default(""),
    category: text("category").notNull().default(""),
    rulesPrimary: text("rules_primary").notNull().default(""),
    resolvedAt: ts("resolved_at"),
    result: text("result"),
    closePrice: smallint("close_price"),
  },
  (t) => [
    uniqueIndex("uq_collector_markets_ticker_side").on(t.ticker, t.side),
    // Kalshi returns result='scalar' and voided results with no close price.
    check("ck_collector_markets_resolution_pair", sql`num_nonnulls(${t.resolvedAt}, ${t.result}) IN (0, 2)`),
    check("ck_collector_markets_close_price_resolved", sql`${t.closePrice} IS NULL OR ${t.resolvedAt} IS NOT NULL`),
  ],
);

/** One row per changed top-of-book sample of a collector market. Integer cents. */
export const collectorObservations = pgTable(
  "collector_observations",
  {
    ts: ts("ts").notNull(),
    marketId: integer("market_id")
      .notNull()
      .references(() => collectorMarkets.id, { onDelete: "cascade" }),
    volume: integer("volume").notNull().default(0),
    openInterest: integer("open_interest").notNull().default(0),
    yesBid: smallint("yes_bid"),
    yesAsk: smallint("yes_ask"),
    noBid: smallint("no_bid"),
    noAsk: smallint("no_ask"),
    status: text("status").notNull().default(""),
    lastPrice: smallint("last_price"),
    yesBidSize: integer("yes_bid_size").notNull().default(0),
    yesAskSize: integer("yes_ask_size").notNull().default(0),
  },
  (t) => [primaryKey({ name: "pk_collector_observations", columns: [t.marketId, t.ts] })],
);
