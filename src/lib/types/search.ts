import type { Usage } from "@earendil-works/pi-ai";
import type { XaiSearchToolType } from "@/lib/enums/search";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A short sourced answer from one xAI search call, with the call's tokens and cost. */
export type SearchResult = {
  answer: string;
  citations: string[];
  // Undefined when xAI reported none.
  usage: Usage | undefined;
};

/** The xAI server-side search tool one call enables, in its wire shape. */
export type XaiSearchTool =
  { type: XaiSearchToolType.Web } | { type: XaiSearchToolType.X; allowed_x_handles?: string[]; from_date?: string };
