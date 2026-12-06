// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Path prefix every Trade API v2 endpoint shares; it is also part of the signed message. */
export const KALSHI_API_PATH_PREFIX = "/trade-api/v2";

/** Trade API v2 base URL. */
export const KALSHI_BASE_URL = `https://api.elections.kalshi.com${KALSHI_API_PATH_PREFIX}`;

/** $0.0001 units per dollar: Kalshi's smallest money unit, so 95c is 9500. */
export const UNITS_PER_DOLLAR = 10_000;
