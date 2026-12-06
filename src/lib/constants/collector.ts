import type { CollectorSettings } from "@/lib/types/collector";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Research collector band: every market side at >= minEntryPrice cents closing within the window. */
export const COLLECTOR_SETTINGS: CollectorSettings = {
  minEntryPrice: 90,
  minVolume: 100,
  minCloseHours: 0,
  maxCloseHours: 168,
  maxSpreadCents: 5,
  purgeAfterHours: 72,
  // Unauthenticated requests are rate-limited per IP.
  eventFetchConcurrency: 2,
  // Empty means every category.
  allowedCategories: [],
};

/** The reaper's result marker for a market purged from the V2 endpoint; Kalshi never returns it. */
export const AGED_OUT_RESULT = "unavailable";
