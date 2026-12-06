import { setTimeout as sleep } from "node:timers/promises";
import { KALSHI_API_PATH_PREFIX, KALSHI_BASE_URL } from "@/lib/constants/kalshi";
import { KalshiErrorCode } from "@/lib/enums/kalshi";
import { KalshiApiError } from "@/lib/errors/kalshi";
import { toCount, toUnits } from "@/lib/helpers/kalshi/price-units";
import type {
  KalshiAuthHeaders,
  KalshiEvent,
  Market,
  MarketFetch,
  OrderBook,
  OrderBookLevel,
} from "@/lib/types/kalshi";
import { createKalshiSigner } from "@/server/kalshi/auth";
import { requireEnv } from "@/server/env";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type Json = Record<string, unknown>;

type QueryParams = Record<string, string | number>;

type RequestOptions = {
  params?: QueryParams;
  body?: Json;
  auth?: boolean;
  // Aborts the request and any retry wait; a caller that can't afford Kalshi's full backoff passes one.
  signal?: AbortSignal;
};

type PageWalk = {
  items: Json[];
  complete: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MAX_RETRIES = 3;
// Hard ceiling on any paginated walk so a server-side cursor loop cannot spin forever.
const MAX_PAGES = 250;
const SWEEP_PAGE_SIZE = 1000;
const SWEEP_LIMIT = 100_000;
const TICKER_BATCH_SIZE = 150;
const MAX_PRICE_UNITS = 10_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function parseMarket(raw: Json): Market {
  let closeTime: Date | null = null;
  if (raw.close_time) {
    closeTime = new Date(String(raw.close_time));
  }
  return {
    ticker: String(raw.ticker ?? ""),
    eventTicker: String(raw.event_ticker ?? ""),
    title: String(raw.title ?? ""),
    subtitle: String(raw.yes_sub_title ?? raw.subtitle ?? ""),
    yesBid: toUnits(raw.yes_bid_dollars),
    yesAsk: toUnits(raw.yes_ask_dollars),
    noBid: toUnits(raw.no_bid_dollars),
    noAsk: toUnits(raw.no_ask_dollars),
    lastPrice: toUnits(raw.last_price_dollars),
    yesBidSize: toCount(raw.yes_bid_size_fp),
    yesAskSize: toCount(raw.yes_ask_size_fp),
    volume: toCount(raw.volume_fp),
    openInterest: toCount(raw.open_interest_fp),
    closeTime,
    status: String(raw.status ?? ""),
    result: String(raw.result ?? ""),
    rulesPrimary: String(raw.rules_primary ?? ""),
  };
}

function parseLevels(levels: unknown): OrderBookLevel[] {
  if (!Array.isArray(levels)) return [];
  return levels
    .filter((level): level is [unknown, unknown] => Array.isArray(level) && level.length >= 2)
    .map(([price, count]) => ({ price: toUnits(price), count: toCount(count) }))
    .filter((level) => level.price > 0 && level.price < MAX_PRICE_UNITS);
}

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

/** Kalshi Trade API v2 client; prices come back in $0.0001 units. */
export class KalshiClient {
  private signer: ((method: string, path: string) => KalshiAuthHeaders) | null = null;

  private sign(method: string, path: string): KalshiAuthHeaders {
    this.signer ??= createKalshiSigner(requireEnv("KALSHI_API_KEY"), requireEnv("KALSHI_PRIVATE_KEY_PATH"));
    return this.signer(method, path);
  }

  private async request(method: string, endpoint: string, options: RequestOptions = {}): Promise<Json> {
    const query = new URLSearchParams(
      Object.entries(options.params ?? {}).map(([key, value]): [string, string] => [key, String(value)]),
    ).toString();
    let url = `${KALSHI_BASE_URL}/${endpoint}`;
    if (query) {
      url = `${url}?${query}`;
    }
    let body: string | undefined;
    if (options.body) {
      body = JSON.stringify(options.body);
    }

    let lastError = "";
    for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (options.auth) Object.assign(headers, this.sign(method, `${KALSHI_API_PATH_PREFIX}/${endpoint}`));

      const response = await fetch(url, { method, headers, body, signal: options.signal });
      if (response.status === 429 || response.status >= 500) {
        lastError = `${response.status} on ${method} ${endpoint}`;
        await sleep(2 ** attempt * 1000, undefined, { signal: options.signal });
        continue;
      }
      if (!response.ok) {
        throw new KalshiApiError(
          KalshiErrorCode.HttpError,
          `Kalshi ${response.status} on ${method} ${endpoint}: ${await response.text()}`,
          response.status,
        );
      }
      return (await response.json()) as Json;
    }
    throw new KalshiApiError(
      KalshiErrorCode.RetriesExhausted,
      `Kalshi request failed after ${MAX_RETRIES} attempts: ${lastError}`,
    );
  }

  private async paginate(endpoint: string, params: QueryParams, resultKey: string, limit: number): Promise<PageWalk> {
    const items: Json[] = [];
    let cursor = "";
    for (let page = 0; page < MAX_PAGES && items.length < limit; page += 1) {
      let pageParams = params;
      if (cursor) {
        pageParams = { ...params, cursor };
      }
      const data = await this.request("GET", endpoint, { params: pageParams });
      const batch = (data[resultKey] as Json[] | undefined) ?? [];
      items.push(...batch);
      // An empty page ends the walk whatever the cursor says.
      cursor = "";
      if (batch.length > 0) {
        cursor = String(data.cursor ?? "");
      }
      if (!cursor) return { items: items.slice(0, limit), complete: true };
    }
    return { items: items.slice(0, limit), complete: false };
  }

  /** Every market of one status closing inside the window; parlay series are excluded server-side. */
  async sweepMarkets(status: string, minCloseTs: number, maxCloseTs: number): Promise<MarketFetch> {
    const { items, complete } = await this.paginate(
      "markets",
      { status, min_close_ts: minCloseTs, max_close_ts: maxCloseTs, mve_filter: "exclude", limit: SWEEP_PAGE_SIZE },
      "markets",
      SWEEP_LIMIT,
    );
    return { markets: items.map(parseMarket), complete };
  }

  /** Look markets up by exact ticker; a purged ticker is absent from the result, and a failed request throws. */
  async getMarketsByTickers(tickers: readonly string[], signal?: AbortSignal): Promise<Market[]> {
    const markets: Market[] = [];
    for (let start = 0; start < tickers.length; start += TICKER_BATCH_SIZE) {
      const chunk = tickers.slice(start, start + TICKER_BATCH_SIZE);
      const data = await this.request("GET", "markets", { params: { tickers: chunk.join(","), limit: 1000 }, signal });
      markets.push(...((data.markets as Json[] | undefined) ?? []).map(parseMarket));
    }
    return markets;
  }

  /** The event facts the collector stamps onto its markets. */
  async getEvent(eventTicker: string): Promise<KalshiEvent> {
    const data = await this.request("GET", `events/${eventTicker}`);
    const event = (data.event as Json | undefined) ?? {};
    return {
      eventTicker,
      title: String(event.title ?? ""),
      category: String(event.category ?? ""),
      seriesTicker: String(event.series_ticker ?? ""),
    };
  }

  /** Resting bids per outcome, prices in $0.0001 units. */
  async getOrderbook(ticker: string, depth = 10): Promise<OrderBook> {
    const data = await this.request("GET", `markets/${ticker}/orderbook`, { params: { depth } });
    const book = (data.orderbook_fp as Json | undefined) ?? {};
    return { yesBids: parseLevels(book.yes_dollars), noBids: parseLevels(book.no_dollars) };
  }

  /** Cash balance in $0.0001 units. */
  async getBalance(): Promise<number> {
    const data = await this.request("GET", "portfolio/balance", { auth: true });
    // The integer `balance` field is cents and truncates sub-cent fee dust; prefer the dollar string.
    if (data.balance_dollars !== undefined) return toUnits(data.balance_dollars);
    return toCount(data.balance) * 100;
  }
}

/** Shared Kalshi client; signing keys load on the first authenticated call. */
export const kalshi = new KalshiClient();
