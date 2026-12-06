import type { Usage } from "@earendil-works/pi-ai";
import { SEARCH_MODEL } from "@/lib/constants/models";
import type { SearchResult, XaiSearchTool } from "@/lib/types/search";
import { requireEnv } from "@/server/env";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResponsesAnnotation = {
  url?: string;
};

type ResponsesContentPart = {
  type: string;
  text?: string;
  annotations?: ResponsesAnnotation[];
};

type ResponsesOutputItem = {
  type: string;
  content?: ResponsesContentPart[];
};

type ResponsesInputDetails = {
  cached_tokens?: number;
};

type ResponsesOutputDetails = {
  reasoning_tokens?: number;
};

type ResponsesUsage = {
  input_tokens?: number;
  input_tokens_details?: ResponsesInputDetails;
  output_tokens?: number;
  output_tokens_details?: ResponsesOutputDetails;
  cost_in_usd_ticks?: number;
};

type ResponsesBody = {
  output?: ResponsesOutputItem[];
  usage?: ResponsesUsage;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const XAI_RESPONSES_URL = "https://api.x.ai/v1/responses";
const XAI_TICKS_PER_USD = 10_000_000_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Mapped the way pi maps Responses usage: `input` excludes cached tokens. xAI bills one total that
// includes server-side search calls, so only `cost.total` is meaningful. No usage stays unknown, not free.
function toUsage(usage: ResponsesUsage | undefined): Usage | undefined {
  if (!usage) return undefined;
  const cacheRead = usage.input_tokens_details?.cached_tokens ?? 0;
  const input = Math.max(0, (usage.input_tokens ?? 0) - cacheRead);
  const output = usage.output_tokens ?? 0;
  return {
    input,
    output,
    cacheRead,
    cacheWrite: 0,
    reasoning: usage.output_tokens_details?.reasoning_tokens,
    totalTokens: input + cacheRead + output,
    cost: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      total: (usage.cost_in_usd_ticks ?? 0) / XAI_TICKS_PER_USD,
    },
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** One xAI Responses call with a server-side search tool; returns the answer, its source URLs and its usage. */
export async function xaiSearch(query: string, tool: XaiSearchTool, signal?: AbortSignal): Promise<SearchResult> {
  const response = await fetch(XAI_RESPONSES_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${requireEnv("XAI_API_KEY")}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: SEARCH_MODEL,
      reasoning: { effort: "low" },
      input: [{ role: "user", content: query }],
      tools: [tool],
    }),
    signal,
  });
  if (!response.ok) throw new Error(`xAI search ${response.status}: ${await response.text()}`);

  const data = (await response.json()) as ResponsesBody;
  const parts = (data.output ?? []).filter((item) => item.type === "message").flatMap((item) => item.content ?? []);
  const answer = parts
    .map((part) => part.text ?? "")
    .join("")
    .trim();
  const urls = parts.flatMap((part) => part.annotations ?? []).flatMap((annotation) => annotation.url ?? []);
  return { answer, citations: [...new Set(urls)], usage: toUsage(data.usage) };
}
