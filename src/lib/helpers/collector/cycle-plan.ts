import { AGED_OUT_RESULT } from "@/lib/constants/collector";
import { Side } from "@/lib/enums/trading";
import { unitsToCents } from "@/lib/helpers/kalshi/price-units";
import type {
  BandResult,
  Candidate,
  CollectorSettings,
  CycleInput,
  CyclePlan,
  NewMarket,
  Observation,
  Resolution,
  Tracked,
} from "@/lib/types/collector";
import type { KalshiEvent, Market } from "@/lib/types/kalshi";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SideQuote = {
  ask: number;
  bid: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SIDES: readonly Side[] = [Side.Yes, Side.No];
const MS_PER_HOUR = 3_600_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Key a tracked market by ticker and side. */
export function trackedKey(ticker: string, side: Side): string {
  return `${ticker}|${side}`;
}

function quote(market: Market, side: Side): SideQuote {
  if (side === Side.Yes) return { ask: unitsToCents(market.yesAsk), bid: unitsToCents(market.yesBid) };
  return { ask: unitsToCents(market.noAsk), bid: unitsToCents(market.noBid) };
}

function sideQualifies({ ask, bid }: SideQuote, cfg: CollectorSettings): boolean {
  // A 0 price is Kalshi's "no quote", not a real bid or ask.
  if (!ask || !bid) return false;
  if (ask < cfg.minEntryPrice) return false;
  return ask - bid <= cfg.maxSpreadCents;
}

/** Apply the volume, band and spread gates; return untracked candidates and their distinct events. */
export function bandCandidates(openMarkets: readonly Market[], tracked: Tracked, cfg: CollectorSettings): BandResult {
  const candidates = openMarkets
    .filter((market) => market.volume >= cfg.minVolume)
    // Both sides are checked: a ticker can cross the band on yes and no.
    .flatMap((market) =>
      SIDES.filter(
        (side) => sideQualifies(quote(market, side), cfg) && !tracked.has(trackedKey(market.ticker, side)),
      ).map((side): Candidate => ({
        ticker: market.ticker,
        side,
        eventTicker: market.eventTicker,
        title: market.title,
        subtitle: market.subtitle,
        entryPrice: quote(market, side).ask,
        entryVolume: market.volume,
        entryOpenInterest: market.openInterest,
        closeTime: market.closeTime,
        rulesPrimary: market.rulesPrimary,
      })),
    );
  const eventTickers = [...new Set(candidates.map((c) => c.eventTicker).filter(Boolean))];
  return { candidates, eventTickers };
}

function planNewMarkets(
  candidates: readonly Candidate[],
  events: ReadonlyMap<string, KalshiEvent>,
  now: Date,
  cfg: CollectorSettings,
): NewMarket[] {
  const allowed = new Set(cfg.allowedCategories.map((c) => c.toLowerCase()));
  return candidates.flatMap((candidate): NewMarket[] => {
    const event = events.get(candidate.eventTicker);
    // Entry facts are written once, so a failed event fetch defers the candidate to the
    // next cycle rather than writing a blank category that can never be repaired.
    if (!event) return [];
    if (allowed.size > 0 && !allowed.has(event.category.toLowerCase())) return [];
    return [
      {
        ...candidate,
        entryTime: now,
        eventTitle: event.title,
        // Series prefix of the event ticker: KXBTCD-26JUL0817 -> KXBTCD.
        seriesTicker: event.seriesTicker || (candidate.eventTicker.split("-")[0] ?? ""),
        category: event.category,
      },
    ];
  });
}

/** Unresolved tracked tickers missing from the open sweep; an open market has no result yet, so only these need a refetch. */
export function refetchTickers(tracked: Tracked, openMarkets: readonly Market[]): string[] {
  const swept = new Set(openMarkets.map((m) => m.ticker));
  const tickers = [...tracked.values()].filter((t) => !t.resolved && !swept.has(t.ticker)).map((t) => t.ticker);
  return [...new Set(tickers)].sort();
}

/** One observation per tracked unresolved market side present in the sweep or the refetch. */
export function planObservations(markets: readonly Market[], tracked: Tracked, now: Date): Observation[] {
  return markets.flatMap((market) =>
    SIDES.flatMap((side): Observation[] => {
      const entry = tracked.get(trackedKey(market.ticker, side));
      if (!entry || entry.resolved) return [];
      // 0 is Kalshi's "no quote"; NULL keeps one representation of absent for change detection.
      return [
        {
          marketId: entry.id,
          ts: now,
          yesBid: unitsToCents(market.yesBid) || null,
          yesAsk: unitsToCents(market.yesAsk) || null,
          noBid: unitsToCents(market.noBid) || null,
          noAsk: unitsToCents(market.noAsk) || null,
          lastPrice: unitsToCents(market.lastPrice) || null,
          yesBidSize: market.yesBidSize,
          yesAskSize: market.yesAskSize,
          volume: market.volume,
          openInterest: market.openInterest,
          status: market.status,
        },
      ];
    }),
  );
}

function planResolutions(fetched: readonly Market[], tracked: Tracked, now: Date): Resolution[] {
  return fetched
    .filter((market) => market.result)
    .flatMap((market) =>
      SIDES.flatMap((side): Resolution[] => {
        const entry = tracked.get(trackedKey(market.ticker, side));
        if (!entry || entry.resolved) return [];
        // Scalar and voided results are real outcomes with no binary payout.
        let closePrice: number | null = null;
        if (market.result === side) {
          closePrice = 100;
        } else if (market.result === Side.Yes || market.result === Side.No) {
          closePrice = 0;
        }
        return [{ marketId: entry.id, resolvedAt: now, closePrice, result: market.result }];
      }),
    );
}

function planAgeOuts(
  tracked: Tracked,
  seenTickers: ReadonlySet<string>,
  now: Date,
  cfg: CollectorSettings,
): Resolution[] {
  const cutoff = now.getTime() - cfg.purgeAfterHours * MS_PER_HOUR;
  return [...tracked.values()]
    .filter(
      (entry) =>
        !entry.resolved &&
        entry.closeTime !== null &&
        entry.closeTime.getTime() < cutoff &&
        !seenTickers.has(entry.ticker),
    )
    .map((entry) => ({ marketId: entry.id, resolvedAt: now, closePrice: null, result: AGED_OUT_RESULT }));
}

/** Compose one cycle's intended writes from already-fetched data. */
export function planCycle(input: CycleInput): CyclePlan {
  const { openMarkets, candidates, events, fetched, tracked, now, cfg } = input;
  const seen = new Set([...openMarkets, ...fetched].map((m) => m.ticker));

  // A failed refetch throws and aborts the cycle, so a ticker absent from a completed
  // refetch was purged by Kalshi; the age-out is permanent only for that case.
  return {
    newMarkets: planNewMarkets(candidates, events, now, cfg),
    // Refetched markets are closed or settling: observing them records the status change and the last quotes.
    observations: planObservations([...openMarkets, ...fetched], tracked, now),
    resolutions: [...planResolutions(fetched, tracked, now), ...planAgeOuts(tracked, seen, now, cfg)],
  };
}
