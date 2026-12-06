import { describe, expect, it } from "vitest";
import { AGED_OUT_RESULT } from "@/lib/constants/collector";
import { Side } from "@/lib/enums/trading";
import { bandCandidates, planCycle, refetchTickers, trackedKey } from "@/lib/helpers/collector/cycle-plan";
import type { CollectorSettings, CycleInput, TrackedMarket } from "@/lib/types/collector";
import type { KalshiEvent, Market } from "@/lib/types/kalshi";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CFG: CollectorSettings = {
  minEntryPrice: 90,
  minVolume: 1000,
  minCloseHours: 0,
  maxCloseHours: 168,
  maxSpreadCents: 5,
  purgeAfterHours: 72,
  eventFetchConcurrency: 2,
  allowedCategories: [],
};
const NOW = new Date("2026-09-06T12:00:00Z");
const EVENT: KalshiEvent = { eventTicker: "KXTEST-26SEP06", title: "Test", category: "Crypto", seriesTicker: "KXTEST" };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function market(ticker: string, overrides: Partial<Market> = {}): Market {
  return {
    ticker,
    eventTicker: EVENT.eventTicker,
    title: "t",
    subtitle: "s",
    yesBid: 9300,
    yesAsk: 9500,
    noBid: 300,
    noAsk: 500,
    lastPrice: 9400,
    yesBidSize: 120,
    yesAskSize: 80,
    volume: 5000,
    openInterest: 4000,
    closeTime: null,
    status: "active",
    result: "",
    rulesPrimary: "Resolves Yes if the test passes.",
    ...overrides,
  };
}

function tracked(entries: TrackedMarket[]): Map<string, TrackedMarket> {
  return new Map(entries.map((entry) => [trackedKey(entry.ticker, entry.side), entry]));
}

function entry(id: number, ticker: string, side: Side, overrides: Partial<TrackedMarket> = {}): TrackedMarket {
  return { id, ticker, side, closeTime: null, resolved: false, ...overrides };
}

function hoursAgo(hours: number): Date {
  return new Date(NOW.getTime() - hours * 3_600_000);
}

function cycle(overrides: Partial<CycleInput>): CycleInput {
  return {
    openMarkets: [],
    candidates: [],
    events: new Map(),
    fetched: [],
    tracked: new Map(),
    now: NOW,
    cfg: CFG,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("bandCandidates", () => {
  it("keeps an in-band side at its ask in cents and drops thin markets", () => {
    const { candidates, eventTickers } = bandCandidates([market("A"), market("B", { volume: 10 })], new Map(), CFG);
    expect(candidates.map((c) => [c.ticker, c.side, c.entryPrice])).toEqual([["A", Side.Yes, 95]]);
    expect(eventTickers).toEqual([EVENT.eventTicker]);
  });

  it("rejects a wide spread, a sub-threshold price and an empty book", () => {
    const rejected = [
      market("W", { yesBid: 8000 }),
      market("L", { yesBid: 8400, yesAsk: 8500 }),
      market("E", { yesBid: 0, yesAsk: 0 }),
    ];
    expect(bandCandidates(rejected, new Map(), CFG).candidates).toEqual([]);
  });

  it("rounds sub-cent quotes half-up into cents", () => {
    const { candidates } = bandCandidates([market("H", { yesAsk: 9050, yesBid: 9000 })], new Map(), CFG);
    expect(candidates[0]?.entryPrice).toBe(91);
  });

  it("checks both sides and skips sides already tracked", () => {
    const both = market("D", { noBid: 9300, noAsk: 9500 });
    expect(bandCandidates([both], new Map(), CFG).candidates.map((c) => c.side)).toEqual([Side.Yes, Side.No]);
    expect(bandCandidates([both], tracked([entry(1, "D", Side.Yes)]), CFG).candidates.map((c) => c.side)).toEqual([
      Side.No,
    ]);
  });
});

describe("planCycle new markets", () => {
  const { candidates } = bandCandidates([market("A")], new Map(), CFG);

  it("stamps event facts onto a new market", () => {
    const plan = planCycle(cycle({ candidates, events: new Map([[EVENT.eventTicker, EVENT]]) }));
    expect(plan.newMarkets.map((m) => [m.category, m.seriesTicker, m.entryTime, m.rulesPrimary])).toEqual([
      ["Crypto", "KXTEST", NOW, "Resolves Yes if the test passes."],
    ]);
  });

  it("falls back to the ticker prefix when the event has no series", () => {
    const events = new Map([[EVENT.eventTicker, { ...EVENT, seriesTicker: "" }]]);
    expect(planCycle(cycle({ candidates, events })).newMarkets[0]?.seriesTicker).toBe("KXTEST");
  });

  it("defers a candidate whose event fetch failed instead of writing a blank category", () => {
    expect(planCycle(cycle({ candidates })).newMarkets).toEqual([]);
  });

  it("drops off-category markets when categories are allowlisted", () => {
    const events = new Map([[EVENT.eventTicker, EVENT]]);
    const politicsOnly = { ...CFG, allowedCategories: ["Politics"] };
    expect(planCycle(cycle({ candidates, events, cfg: politicsOnly })).newMarkets).toEqual([]);
  });
});

describe("planCycle observations and resolutions", () => {
  const book = tracked([entry(1, "A", Side.Yes), entry(2, "A", Side.No), entry(3, "Z", Side.Yes, { resolved: true })]);

  it("observes every unresolved tracked side in the sweep, in cents, with sizes and last price", () => {
    const plan = planCycle(cycle({ openMarkets: [market("A"), market("Z")], tracked: book }));
    expect(plan.observations.map((o) => [o.marketId, o.yesAsk, o.lastPrice, o.yesBidSize, o.yesAskSize])).toEqual([
      [1, 95, 94, 120, 80],
      [2, 95, 94, 120, 80],
    ]);
  });

  it("observes a refetched closed market so its final status and quotes are kept", () => {
    const plan = planCycle(cycle({ fetched: [market("A", { status: "closed" })], tracked: book }));
    expect(plan.observations.map((o) => [o.marketId, o.status])).toEqual([
      [1, "closed"],
      [2, "closed"],
    ]);
  });

  it("stores a missing last price as null, not 0", () => {
    const plan = planCycle(cycle({ openMarkets: [market("A", { lastPrice: 0 })], tracked: book }));
    expect(plan.observations[0]?.lastPrice).toBeNull();
  });

  it("pays 100 to the winning side and 0 to the loser", () => {
    const plan = planCycle(cycle({ fetched: [market("A", { result: "no" })], tracked: book }));
    expect(plan.resolutions.map((r) => [r.marketId, r.closePrice])).toEqual([
      [1, 0],
      [2, 100],
    ]);
  });

  it("records scalar results with no close price and leaves unsettled markets open", () => {
    expect(
      planCycle(cycle({ fetched: [market("A", { result: "scalar" })], tracked: book })).resolutions.map(
        (r) => r.closePrice,
      ),
    ).toEqual([null, null]);
    expect(planCycle(cycle({ fetched: [market("A")], tracked: book })).resolutions).toEqual([]);
  });
});

describe("planCycle age-outs", () => {
  const stale = entry(9, "P", Side.Yes, { closeTime: hoursAgo(80) });
  const book = tracked([entry(1, "A", Side.Yes), stale]);

  it("reaps a long-closed market missing from every fetch", () => {
    const plan = planCycle(cycle({ fetched: [market("A")], tracked: book }));
    expect(plan.resolutions.map((r) => r.result)).toEqual([AGED_OUT_RESULT]);
  });

  it("keeps a market inside the purge window or still in the sweep", () => {
    const fresh = tracked([entry(9, "P", Side.Yes, { closeTime: hoursAgo(10) })]);
    expect(planCycle(cycle({ tracked: fresh })).resolutions).toEqual([]);
    expect(planCycle(cycle({ openMarkets: [market("P")], tracked: book })).resolutions).toEqual([]);
  });

  it("reaps a purged market even when it is the only ticker refetched", () => {
    const plan = planCycle(cycle({ tracked: tracked([stale]) }));
    expect(plan.resolutions.map((r) => [r.marketId, r.result])).toEqual([[9, AGED_OUT_RESULT]]);
  });
});

describe("refetchTickers", () => {
  it("refetches only unresolved tracked tickers missing from the open sweep, once each", () => {
    const book = tracked([
      entry(1, "OPEN", Side.Yes),
      entry(2, "GONE", Side.Yes),
      entry(3, "GONE", Side.No),
      entry(4, "DONE", Side.Yes, { resolved: true }),
    ]);
    expect(refetchTickers(book, [market("OPEN")])).toEqual(["GONE"]);
  });
});
