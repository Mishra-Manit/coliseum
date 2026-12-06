import type { Side } from "@/lib/enums/trading";
import type { KalshiEvent, Market } from "@/lib/types/kalshi";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Collector band and fetch tunables. */
export type CollectorSettings = {
  minEntryPrice: number;
  minVolume: number;
  minCloseHours: number;
  maxCloseHours: number;
  maxSpreadCents: number;
  purgeAfterHours: number;
  eventFetchConcurrency: number;
  allowedCategories: string[];
};

/** A collector_markets row as the cycle needs it. */
export type TrackedMarket = {
  id: number;
  ticker: string;
  side: Side;
  closeTime: Date | null;
  resolved: boolean;
};

/** Tracked markets keyed by `trackedKey(ticker, side)`. */
export type Tracked = ReadonlyMap<string, TrackedMarket>;

/** A market side that passed the band gates, before its event is known. Prices in cents. */
export type Candidate = {
  ticker: string;
  side: Side;
  eventTicker: string;
  title: string;
  subtitle: string;
  entryPrice: number;
  entryVolume: number;
  entryOpenInterest: number;
  closeTime: Date | null;
  rulesPrimary: string;
};

/** Candidates plus their distinct event tickers. */
export type BandResult = {
  candidates: Candidate[];
  eventTickers: string[];
};

/** A (ticker, side) crossing the entry band for the first time. */
export type NewMarket = Candidate & {
  entryTime: Date;
  eventTitle: string;
  seriesTicker: string;
  category: string;
};

/** One top-of-book sample in cents bound to a collector_markets id; null means no quote. */
export type Observation = {
  marketId: number;
  ts: Date;
  yesBid: number | null;
  yesAsk: number | null;
  noBid: number | null;
  noAsk: number | null;
  lastPrice: number | null;
  yesBidSize: number;
  yesAskSize: number;
  volume: number;
  openInterest: number;
  status: string;
};

/** Terminal outcome for a tracked market id. */
export type Resolution = {
  marketId: number;
  resolvedAt: Date;
  closePrice: number | null;
  result: string;
};

/** Everything one cycle intends to write, computed without I/O. */
export type CyclePlan = {
  newMarkets: NewMarket[];
  observations: Observation[];
  resolutions: Resolution[];
};

/** Already-fetched data one cycle plans from. */
export type CycleInput = {
  openMarkets: readonly Market[];
  candidates: readonly Candidate[];
  events: ReadonlyMap<string, KalshiEvent>;
  fetched: readonly Market[];
  tracked: Tracked;
  now: Date;
  cfg: CollectorSettings;
};

/** Counters one collector cycle reports. */
export type CycleStats = {
  marketsSeen: number;
  sweepComplete: boolean;
  marketsInserted: number;
  observationsWritten: number;
  resolutionsUpdated: number;
  agedOut: number;
  eventsFailed: number;
};
