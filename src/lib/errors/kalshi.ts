import type { KalshiErrorCode } from "@/lib/enums/kalshi";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** A Kalshi API call that returned an error status or exhausted its retries. */
export class KalshiApiError extends Error {
  constructor(
    readonly code: KalshiErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "KalshiApiError";
  }
}
