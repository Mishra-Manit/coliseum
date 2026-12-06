// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A Kalshi market with prices in $0.0001 units; `result` is "" until settled. */
export type Market = {
  ticker: string;
  eventTicker: string;
  title: string;
  subtitle: string;
  yesBid: number;
  yesAsk: number;
  noBid: number;
  noAsk: number;
  lastPrice: number;
  yesBidSize: number;
  yesAskSize: number;
  volume: number;
  openInterest: number;
  closeTime: Date | null;
  status: string;
  result: string;
  rulesPrimary: string;
};

/** One resting price level, price in $0.0001 units. */
export type OrderBookLevel = {
  price: number;
  count: number;
};

/** Resting bids per outcome; the YES ask mirrors the best NO bid and vice versa. */
export type OrderBook = {
  yesBids: OrderBookLevel[];
  noBids: OrderBookLevel[];
};

/** The event facts the collector stamps onto a market. */
export type KalshiEvent = {
  eventTicker: string;
  title: string;
  category: string;
  seriesTicker: string;
};

/** A market list plus whether the fetch saw everything it asked for. */
export type MarketFetch = {
  markets: Market[];
  complete: boolean;
};

/** Signed-request headers Kalshi expects. */
export type KalshiAuthHeaders = Record<string, string>;
