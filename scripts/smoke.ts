import { XaiSearchToolType } from "@/lib/enums/search";
import { unitsToDollars } from "@/lib/helpers/kalshi/price-units";
import { kalshi } from "@/server/kalshi/client";
import { xaiSearch } from "@/server/xai/search";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WINDOW_SECONDS = 2 * 3600;

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

// End-to-end check of Kalshi public and signed reads and one xAI X search. Places no order.
const now = Math.floor(Date.now() / 1000);
const { markets, complete } = await kalshi.sweepMarkets("open", now, now + WINDOW_SECONDS);
const liquid = [...markets].sort((a, b) => b.volume - a.volume)[0];
if (!liquid) throw new Error("Kalshi sweep returned no markets closing in 2h");
console.log(`Kalshi sweep: ${markets.length} markets closing in 2h (complete=${complete}); top: ${liquid.ticker}`);

const book = await kalshi.getOrderbook(liquid.ticker, 3);
console.log(`Kalshi orderbook: ${book.yesBids.length} yes levels, ${book.noBids.length} no levels`);
console.log(`Kalshi balance: $${unitsToDollars(await kalshi.getBalance()).toFixed(4)}`);

const search = await xaiSearch(`In one sentence, what are people on X saying about: ${liquid.title}`, {
  type: XaiSearchToolType.X,
});
console.log(`xAI X search ($${search.usage?.cost.total.toFixed(4)}): ${search.answer}`);
