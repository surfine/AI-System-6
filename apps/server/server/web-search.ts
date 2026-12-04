// DeepSeek Responses API web_search client for Searcher's online-answer
// provider. The Responses API executes web_search server-side; the model then
// writes a cited answer grounded in those results. We pin the official
// DeepSeek endpoint (the Responses API has no alternate base URL) and the
// Flash model, which is currently the only Responses-capable model.



import { postJsonWithFallback } from "./lib/fetch.ts";
import { siteFromUrl } from "./lib/url.ts";
import { cloudAuthHeaders, DEEPSEEK_PUBLIC_BASE_URL, resolveCloudTarget } from "./cloud.ts";
import { cloudUpstreamWarning, responsesEffortForTask } from "./responses.ts";

const DEEPSEEK_RESPONSES_URL = `${DEEPSEEK_PUBLIC_BASE_URL}/responses`;

// Answer text stays tight so shared-cloud web searches cannot burn the whole
// daily budget in one request. Operators may raise or lower the cap.
const WEB_SEARCH_MAX_OUTPUT_TOKENS = Math.max(
  200,
  Math.min(4000, Number(process.env.AI_SYSTEM6_WEB_SEARCH_MAX_OUTPUT_TOKENS || 800))
);
const WEB_SEARCH_QUERY_MAX_LENGTH = 400;

const WEB_SEARCH_EFFORTS = new Set([
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
]);

// Searcher's plain answer mode, Review Desk's claim-verification mode, and
// ClioTalk's companion mode share one web_search call; only the system
// instructions differ. The mode list is whitelisted server-side so the
// browser can never inject arbitrary prompts.
const WEB_SEARCH_MODES = new Set(["answer", "claim", "clio"]);

// Claim mode asks the Responses API for schema-enforced JSON instead of a
// free-text verdict, so the browser never has to parse wording. DeepSeek
// accepts the OpenAI `text.format` json_schema shape.
const CLAIM_VERDICT_SCHEMA = {
  type: "object",
  required: ["conclusion", "basis", "sources"],
  properties: {
    conclusion: {
      type: "string",
      enum: [
        "supported",
        "possible_contradiction",
        "evidence_insufficient",
        "partially_supported",
        "needs_manual_review",
      ],
    },
    basis: { type: "string" },
    sources: { type: "array", items: { type: "string" } },
  },
};

/**
 * System instructions for each web-search mode. Claim mode mirrors the
 * json_schema fields so the model fills them faithfully.
 *
 * @param {string} mode
 * @returns {string}
 */
function webSearchInstructions(mode: string = "answer") {
  if (mode === "claim") {
    return [
      "你是 AI System 6 审校台的事实核验助手。",
      "基于本次 web_search 返回的真实结果，核实下面这条陈述是否与可查证的事实一致。",
      "只依据搜索结果，不凭记忆补证据；查不到就把 conclusion 设为 evidence_insufficient。",
      "conclusion 取值：supported（搜索结果支持）、possible_contradiction（搜索结果与陈述矛盾）、evidence_insufficient（证据不足）、partially_supported（部分支持）、needs_manual_review（无法自动判断）。",
      "basis 用与陈述相同的语言写 1-2 句，引用搜索到的具体信息。",
      "sources 给出你参考的 URL 数组；没有参考来源就返回空数组。",
    ].join("\n");
  }
  if (mode === "clio") {
    return [
      "你是 AI System 6 中 ClioTalk 的联网回答助手：一个平静的写作伙伴。",
      "基于本次 web_search 返回的真实结果，用用户使用的语言给出简洁、可核验的回答（3-6 句），语气低压力。",
      "只陈述搜索结果中的信息，不编造细节；提到关键事实时标注来源 URL。",
      "如果结果不足以回答，直接说明缺少什么；不要用套话填充，不要替用户做决定。",
    ].join("\n");
  }
  return [
    "你是 AI System 6 中 Searcher 的联网回答助手。",
    "基于本次 web_search 返回的真实结果，用用户使用的语言给出简洁、可核验的回答（3-6 句）。",
    "只陈述搜索结果中的信息，不编造细节；在提到关键事实时标注来源 URL。",
    "如果结果不足以回答，直接说明缺少什么，不要用套话填充。",
  ].join("\n");
}

/**
 * Normalize the reasoning effort for the Responses API. Anything unknown
 * falls back to "low" (a short thinking pass is useful when synthesizing a
 * grounded answer, without the cost of a long chain of thought).
 *
 * @param {unknown} value
 * @returns {string}
 */
function normalizeWebSearchEffort(value: unknown) {
  const candidate = String(value || "").toLowerCase();
  return WEB_SEARCH_EFFORTS.has(candidate) ? candidate : "low";
}

/**
 * @param {{
 *   query: string,
 *   instructions?: string,
 *   effort?: string,
 *   maxOutputTokens?: number,
 *   userId?: string,
 *   structured?: boolean,
 *   searchCalls?: Array<{ type?: string, id?: string, status?: string, action?: unknown }>,
 *   stream?: boolean,
 * }} options
 * @returns {Record<string, unknown>}
 */
interface SearchCall { type?: string, id?: string, status?: string, action?: unknown }
// A Responses API reply, read defensively.
interface ResponsesReply {
  output?: unknown;
  usage?: unknown;
  status?: unknown;
  incomplete_details?: { reason?: unknown } | null;
  error?: unknown;
}
interface ResponsesOutputItem { type?: string; id?: unknown; status?: unknown; action?: unknown; content?: unknown; output?: { results?: unknown } | null }
// What webSearchUpstreamError reads from an upstream error body.
interface UpstreamErrorData { error?: unknown; detail?: unknown; code?: unknown }

function buildWebSearchPayload({
  query,
  instructions = "",
  effort = "low",
  maxOutputTokens = WEB_SEARCH_MAX_OUTPUT_TOKENS,
  userId = "",
  structured = false,
  searchCalls = [],
  stream = false,
}: {
  query: unknown,
  instructions?: string,
  effort?: string,
  maxOutputTokens?: number,
  userId?: string,
  structured?: boolean,
  searchCalls?: SearchCall[],
  stream?: boolean,
}): Record<string, unknown> {
  const replayCalls = Array.isArray(searchCalls) ? searchCalls.filter((call) => call && call.type === "web_search_call") : [];
  const payload: Record<string, unknown> = {
    model: "deepseek-flash",
    instructions: instructions || webSearchInstructions(),
    input: replayCalls.length
      ? [
          ...replayCalls.map((call) => ({ ...call })),
          { type: "message", role: "user", content: String(query || "") },
        ]
      : String(query || ""),
    // Pin the dated tool so an upstream revision cannot silently change how
    // Searcher's sources are gathered.
    tools: [{ type: "web_search_2025_08_26" }],
    tool_choice: { type: "web_search" },
    reasoning: { effort: normalizeWebSearchEffort(effort) },
    text: structured
      ? {
          format: {
            type: "json_schema",
            name: "claim_verdict",
            schema: CLAIM_VERDICT_SCHEMA,
          },
        }
      : { format: { type: "text" } },
    stream,
    max_output_tokens: maxOutputTokens,
  };
  if (userId) payload.user = userId;
  return payload;
}

function normalizeUsage(raw: unknown) {
  const usage = raw as {
    input_tokens?: unknown, output_tokens?: unknown, total_tokens?: unknown,
    input_tokens_details?: { cached_tokens?: unknown } | null,
    output_tokens_details?: { reasoning_tokens?: unknown } | null,
  } | null | undefined;
  return {
    input_tokens: Number(usage?.input_tokens || 0),
    cached_tokens: Number(usage?.input_tokens_details?.cached_tokens || 0),
    output_tokens: Number(usage?.output_tokens || 0),
    reasoning_tokens: Number(usage?.output_tokens_details?.reasoning_tokens || 0),
    total_tokens: Number(usage?.total_tokens || 0),
  };
}

function dedupeByUrl<T extends { url?: unknown }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of items) {
    const key = String(item.url || "").replace(/#.*$/, "").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique;
}

/**
 * Extract markdown links from answer text. Live probes show DeepSeek returns
 * citations as inline `[title](url)` links rather than url_citation
 * annotations, so this is the primary citation source for answer/clio modes.
 *
 * @param {string} text
 * @returns {Array<{ url: string, title: string }>}
 */
function extractInlineCitations(text: string) {
  const citations = [];
  const seen = new Set();
  const pattern = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  let match = null;
  while ((match = pattern.exec(String(text || "")))) {
    const url = String(match[2] || "").replace(/#.*$/, "");
    const key = url.toLowerCase();
    if (!url || seen.has(key)) continue;
    seen.add(key);
    citations.push({
      url,
      title: String(match[1] || siteFromUrl(url) || url).trim(),
    });
  }
  return citations;
}

/**
 * Parse a non-streaming Responses API payload into the Searcher shape:
 * answer text, cited sources, and the raw search results. Claim mode also
 * decodes the schema-enforced verdict JSON when the model honors text.format.
 *
 * @param data
 * @param {string} [mode]
 * @returns {{
 *   answer: string,
 *   verdict: { conclusion: string, basis: string, sources: string[] } | null,
 *   citations: Array<{ url: string, title: string }>,
 *   results: Array<{ title: string, url: string, snippet: string, site: string }>,
 *   searchCalls: Array<{ type: string, id: string, status: string, action: unknown }>,
 *   usage: ReturnType<typeof normalizeUsage>,
 * }}
 */
function parseWebSearchResponse(raw: unknown, mode: string = "answer") {
  const data = raw as ResponsesReply | null | undefined;
  const output: Array<ResponsesOutputItem | null | undefined> = Array.isArray(data?.output) ? data.output : [];
  let rawAnswer = "";
  const citations: Array<{ url: string, title: string }> = [];
  const seenCitationUrls = new Set<string>();
  const results: Array<{ title: string, url: string, snippet: string, site: string }> = [];
  const searchCalls: Array<{ type: string, id: string, status: string, action: unknown }> = [];

  for (const item of output) {
    if (item?.type === "message" && Array.isArray(item.content)) {
      for (const block of item.content) {
        if (block?.type !== "output_text") continue;
        rawAnswer = String(block.text || "");
        for (const annotation of Array.isArray(block.annotations) ? block.annotations : []) {
          if (annotation?.type !== "url_citation" || !annotation.url) continue;
          const url = String(annotation.url || "");
          const key = url.replace(/#.*$/, "");
          if (seenCitationUrls.has(key)) continue;
          seenCitationUrls.add(key);
          citations.push({
            url,
            title: String(annotation.title || siteFromUrl(url) || url),
          });
        }
      }
    }
    if (item?.type !== "web_search_call") continue;
    searchCalls.push({
      type: item.type,
      id: String(item.id || ""),
      status: String(item.status || "completed"),
      action: item.action || null,
    });
    const callResults = item?.output?.results;
    if (!Array.isArray(callResults)) continue;
    for (const result of callResults) {
      const url = String(result?.url || "");
      if (!url) continue;
      results.push({
        title: String(result?.name || result?.title || siteFromUrl(url) || url),
        url,
        snippet: String(result?.snippet || result?.content || ""),
        site: String(result?.source || siteFromUrl(url) || ""),
      });
    }
  }

  const uniqueResults = dedupeByUrl(results).slice(0, 12);
  const citationUrls = new Set(citations.map((item) => item.url.replace(/#.*$/, "").toLowerCase()));
  // Cited sources stay first; the remaining search results follow behind them.
  const orderedResults = [
    ...citations.map((citation) => {
      const match = uniqueResults.find(
        (result) => result.url.replace(/#.*$/, "").toLowerCase() === citation.url.replace(/#.*$/, "").toLowerCase()
      );
      return match || { title: citation.title, url: citation.url, snippet: "", site: siteFromUrl(citation.url) || "" };
    }),
    ...uniqueResults.filter(
      (result) => !citationUrls.has(result.url.replace(/#.*$/, "").toLowerCase())
    ),
  ];

  const normalizedAnswer = String(rawAnswer || "").trim();
  let verdict: { conclusion: string, basis: string, sources: string[] } | null = null;
  if (mode === "claim") {
    let parsed: { conclusion?: unknown, basis?: unknown, sources?: unknown } | null = null;
    try {
      parsed = JSON.parse(normalizedAnswer);
    } catch {
      const match = normalizedAnswer.match(/\{[\s\S]*\}/);
      if (match) {
        try { parsed = JSON.parse(match[0]); } catch {}
      }
    }
    if (parsed && typeof parsed === "object") {
      const conclusion = String(parsed.conclusion || "");
      if (conclusion) {
        verdict = {
          conclusion,
          basis: String(parsed.basis || ""),
          sources: Array.isArray(parsed.sources)
            ? parsed.sources.map((url: unknown) => String(url || "")).filter(Boolean)
            : [],
        };
      }
    }
  }

  const displayAnswer = verdict ? verdict.basis || normalizedAnswer : normalizedAnswer;
  const mergedCitations = [...citations];
  const seenMerged = new Set(mergedCitations.map((item) => item.url.replace(/#.*$/, "").toLowerCase()));
  for (const inline of extractInlineCitations(displayAnswer)) {
    const key = inline.url.toLowerCase();
    if (seenMerged.has(key)) continue;
    seenMerged.add(key);
    mergedCitations.push(inline);
  }
  if (verdict) {
    for (const url of verdict.sources) {
      const key = url.replace(/#.*$/, "").toLowerCase();
      if (seenMerged.has(key)) continue;
      seenMerged.add(key);
      mergedCitations.push({ url, title: siteFromUrl(url) || url });
    }
  }

  return {
    answer: displayAnswer,
    verdict,
    citations: mergedCitations,
    results: orderedResults,
    searchCalls,
    usage: normalizeUsage(data?.usage),
  };
}

/**
 * The Responses API ran out of output budget before it wrote the answer. It
 * reports this as a successful `incomplete` response whose output array holds
 * reasoning and search calls but no message, which reads downstream as "the
 * search found nothing" — a different problem with a different fix.
 *
 * @param data
 * @returns {boolean}
 */
function isBudgetStarvedResponse(raw: unknown) {
  const data = raw as ResponsesReply | null | undefined;
  return String(data?.status || "") === "incomplete"
    && String(data?.incomplete_details?.reason || "") === "max_output_tokens";
}

/**
 * @returns {Error & { statusCode?: number, code?: string, warning?: string }}
 */
function webSearchBudgetError() {
  const error: Error & { statusCode?: number, code?: string, warning?: string } = new Error("Web search used its whole output budget before answering");
  error.statusCode = 502;
  error.code = "web_search_budget_exhausted";
  error.warning = "这次联网搜索的额度在写出答案前就用完了。请把问题问得更具体一些，或稍后重试。";
  return error;
}

function webSearchUpstreamError(status: number, text: unknown, data: UpstreamErrorData | null | undefined) {
  const errorObj = data?.error;
  const detail = data?.detail
    || (typeof errorObj === "string" ? errorObj : (errorObj as { message?: unknown } | null | undefined)?.message)
    || text
    || `HTTP ${status}`;
  const warning = cloudUpstreamWarning(status);
  // new Error() coerces a non-string detail with String(), as it always did.
  const error: Error & { statusCode?: number, code?: string, detail?: unknown, warning?: string } = new Error(warning ? `${warning}（${detail}）` : detail as string);
  error.statusCode = status || 502;
  error.code = String(data?.code || "web_search_upstream_error");
  error.detail = detail;
  if (warning) error.warning = warning;
  return error;
}

/**
 * POST a web-search payload and return the parsed JSON response, throwing
 * normalized errors on any upstream failure. Shared by the buffered and
 * streaming callers.
 *
 * @param {Record<string, unknown>} payload
 * @param {AbortSignal | null | undefined} signal
 * @param {string} apiKey
 * @param {number} [maxBytes]
 *
 */
async function postWebSearchRequest(payload: Record<string, unknown>, signal: AbortSignal | null | undefined, apiKey: string, maxBytes: number = 16 * 1024 * 1024, onRequest: (() => void) | undefined = undefined): Promise<ResponsesReply & UpstreamErrorData> {
  const cloudTarget = await resolveCloudTarget(DEEPSEEK_PUBLIC_BASE_URL);
  const { response } = await postJsonWithFallback(
    DEEPSEEK_RESPONSES_URL,
    payload,
    signal,
    cloudAuthHeaders(apiKey),
    {
      maxBytes,
      pinnedAddress: cloudTarget.address,
      pinnedFamily: cloudTarget.family,
      onRequest,
    }
  );
  const text = await response.text();
  const contentType = response.headers.get("content-type") || "application/json";

  if (!contentType.includes("application/json")) {
    const isAuthError = /auth|key|unauthorized|authentica/i.test(text);
    const status = isAuthError ? 401 : (response.ok ? 502 : response.status);
    throw webSearchUpstreamError(status, text, {
      code: isAuthError ? "cloud_auth_failed" : "web_search_upstream_failed",
      error: text.substring(0, 1000) || `HTTP ${response.status}`,
    });
  }

  let data: ResponsesReply & UpstreamErrorData = {};
  try {
    data = JSON.parse(text);
  } catch {
    throw webSearchUpstreamError(502, "Web search returned unreadable JSON", {});
  }

  if (!response.ok) throw webSearchUpstreamError(response.status, text, data);
  return data;
}

/**
 * Call the DeepSeek Responses API with the web_search tool and return a
 * normalized answer. Throws errors carrying `statusCode` / `code` / `detail`
 * so route handlers can forward them consistently.
 *
 * @param {{
 *   apiKey: string,
 *   query: string,
 *   signal?: AbortSignal | null,
 *   mode?: string,
 *   maxOutputTokens?: number,
 *   userId?: string,
 *   searchCalls?: Array<{ type?: string, id?: string, status?: string, action?: unknown }>,
 *   onRequest?: () => void,
 * }} options
 * @returns {Promise<{
 *   answer: string,
 *   verdict: { conclusion: string, basis: string, sources: string[] } | null,
 *   citations: Array<{ url: string, title: string }>,
 *   results: Array<{ title: string, url: string, snippet: string, site: string }>,
 *   searchCalls: Array<{ type: string, id: string, status: string, action: unknown }>,
 *   usage: ReturnType<typeof normalizeUsage>,
 * }>}
 */
interface WebSearchCallOptions {
  apiKey: string;
  query: unknown;
  signal?: AbortSignal | null;
  mode?: string;
  maxOutputTokens?: number;
  userId?: string;
  searchCalls?: SearchCall[];
  onRequest?: () => void;
}

async function callWebSearchAnswer({
  apiKey,
  query,
  signal,
  mode = "answer",
  maxOutputTokens = WEB_SEARCH_MAX_OUTPUT_TOKENS,
  userId = "",
  searchCalls = [],
  onRequest,
}: WebSearchCallOptions) {
  const normalizedMode = WEB_SEARCH_MODES.has(String(mode || "answer")) ? String(mode) : "answer";
  // Reasoning effort is a server-side policy keyed by task type; callers can
  // never pick it, so instant answers stay fast and claim checks get a light
  // thinking pass.
  const effort = responsesEffortForTask(
    normalizedMode === "claim" ? "claim" : normalizedMode === "clio" ? "clio" : "answer"
  );
  const payload = buildWebSearchPayload({
    query,
    instructions: webSearchInstructions(normalizedMode),
    effort,
    maxOutputTokens,
    userId,
    structured: normalizedMode === "claim",
    searchCalls,
  });
  const data = await postWebSearchRequest(payload, signal, apiKey, 16 * 1024 * 1024, onRequest);
  const parsed = parseWebSearchResponse(data, normalizedMode);
  if (isBudgetStarvedResponse(data) && !parsed.answer && !parsed.verdict) {
    throw webSearchBudgetError();
  }
  if (!parsed.answer && !parsed.verdict && !parsed.results.length) {
    throw webSearchUpstreamError(502, "Web search returned no readable answer", {
      code: "web_search_empty",
      error: "Web search returned no readable answer",
    });
  }
  return parsed;
}

/**
 * Stream a web-search answer from the Responses API. Calls `onStatus` for
 * search lifecycle states, `onDelta` with accumulated answer text, and
 * `onDone` with the normalized envelope parsed from the final response event.
 *
 * @param {{
 *   apiKey: string,
 *   query: string,
 *   signal?: AbortSignal | null,
 *   mode?: string,
 *   maxOutputTokens?: number,
 *   userId?: string,
 *   searchCalls?: Array<{ type?: string, id?: string, status?: string, action?: unknown }>,
 *   onStatus?: (status: string) => void,
 *   onDelta?: (content: string) => void,
 *   onDone?: (result: ReturnType<typeof parseWebSearchResponse>) => void,
 *   onRequest?: () => void,
 * }} options
 * @returns {Promise<ReturnType<typeof parseWebSearchResponse> | null>}
 */
async function callWebSearchAnswerStream({
  apiKey,
  query,
  signal,
  mode = "answer",
  maxOutputTokens = WEB_SEARCH_MAX_OUTPUT_TOKENS,
  userId = "",
  searchCalls = [],
  onStatus,
  onDelta,
  onDone,
  onRequest,
}: WebSearchCallOptions & {
  onStatus?: (status: string) => void,
  onDelta?: (content: string) => void,
  onDone?: (result: ReturnType<typeof parseWebSearchResponse>) => void,
}): Promise<ReturnType<typeof parseWebSearchResponse>> {
  const normalizedMode = WEB_SEARCH_MODES.has(String(mode || "answer")) ? String(mode) : "answer";
  const effort = responsesEffortForTask(
    normalizedMode === "claim" ? "claim" : normalizedMode === "clio" ? "clio" : "answer"
  );
  const payload = buildWebSearchPayload({
    query,
    instructions: webSearchInstructions(normalizedMode),
    effort,
    maxOutputTokens,
    userId,
    structured: normalizedMode === "claim",
    searchCalls,
    stream: true,
  });
  const cloudTarget = await resolveCloudTarget(DEEPSEEK_PUBLIC_BASE_URL);
  const { response } = await postJsonWithFallback(
    DEEPSEEK_RESPONSES_URL,
    payload,
    signal,
    cloudAuthHeaders(apiKey),
    {
      maxBytes: 32 * 1024 * 1024,
      streamResponse: true,
      pinnedAddress: cloudTarget.address,
      pinnedFamily: cloudTarget.family,
      onRequest,
    }
  );
  if (!response.ok) {
    const text = await response.text();
    const contentType = response.headers.get("content-type") || "text/event-stream";
    if (!contentType.includes("application/json")) {
      const isAuthError = /auth|key|unauthorized|authentica/i.test(text);
      throw webSearchUpstreamError(isAuthError ? 401 : response.status, text, {
        code: isAuthError ? "cloud_auth_failed" : "web_search_upstream_failed",
        error: text.substring(0, 1000) || `HTTP ${response.status}`,
      });
    }
    let data: UpstreamErrorData = {};
    try { data = JSON.parse(text); } catch {}
    throw webSearchUpstreamError(response.status, text, data);
  }

  if (!response.body) {
    throw webSearchUpstreamError(502, "Web search stream returned no body", {});
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult: ReturnType<typeof parseWebSearchResponse> | null = null;
  let totalBytes = 0;

  const consumeEvent = (eventText: string) => {
    const dataLine = String(eventText || "").split(/\r?\n/).find((line) => line.startsWith("data:"));
    if (!dataLine) return;
    const raw = String(dataLine).slice(5).trim();
    if (!raw) return;
    let event: { type?: unknown, delta?: unknown, response?: (ResponsesReply & { error?: unknown }) | null } | null = null;
    try { event = JSON.parse(raw); } catch { return; }
    const type = String(event?.type || "");
    if (/^response\.web_search_call\.(in_progress|searching)$/.test(type)) {
      onStatus?.("searching");
    } else if (type === "response.web_search_call.completed") {
      onStatus?.("completed");
    } else if (type === "response.output_text.delta") {
      const delta = String(event?.delta || "");
      if (delta) onDelta?.(delta);
    } else if (type === "response.completed" || type === "response.incomplete") {
      const parsed = parseWebSearchResponse(event?.response, normalizedMode);
      if (isBudgetStarvedResponse(event?.response) && !parsed.answer && !parsed.verdict) {
        throw webSearchBudgetError();
      }
      finalResult = parsed;
      onDone?.(finalResult);
    } else if (type === "response.failed") {
      const detail = (event?.response?.error as { message?: unknown } | null | undefined)?.message || event?.response?.error || "Web search stream failed";
      throw webSearchUpstreamError(502, detail, { code: "web_search_stream_failed", error: detail });
    }
  };

  try {
    for await (const chunk of response.body) {
      totalBytes += Buffer.isBuffer(chunk) ? chunk.byteLength : String(chunk || "").length;
      if (totalBytes > 32 * 1024 * 1024) {
        throw webSearchUpstreamError(502, "Web search stream exceeded the size limit", {
          code: "web_search_stream_too_large",
          error: "Web search stream exceeded the size limit",
        });
      }
      buffer += decoder.decode(chunk, { stream: true });
      let boundary = buffer.search(/\r?\n\r?\n/);
      while (boundary !== -1) {
        const eventText = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + (buffer[boundary] === "\r" ? 4 : 2));
        consumeEvent(eventText);
        boundary = buffer.search(/\r?\n\r?\n/);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) consumeEvent(buffer);
  } catch (error) {
    if (signal?.aborted) throw error;
    throw error;
  }

  if (!finalResult) {
    throw webSearchUpstreamError(502, "Web search stream ended without a completed response", {
      code: "web_search_stream_incomplete",
      error: "Web search stream ended without a completed response",
    });
  }
  return finalResult;
}

// DeepSeek's Tools API (2026-10): a plain search backend, separate from the
// Responses web_search tool above. It is an optional backend, off unless the
// deployment opts in, and it bills per successful request (~¥5 per 1,000), so
// the route that serves it is BYOK-only.
function deepseekToolsEnabled() {
  return process.env.AI_SYSTEM6_DEEPSEEK_TOOLS === "1";
}

/**
 * POST /v1/tools/search. Returns the result list the API sends, with the
 * fields the desk already understands (title, url, snippet, date, site,
 * score); no answer is synthesized here.
 *
 * @param {{ apiKey: string, query: string, count?: number, signal?: AbortSignal | null, onRequest?: () => void }} options
 */
async function callDeepseekToolsSearch({ apiKey, query, count = 10, signal, onRequest }: { apiKey: string, query: unknown, count?: unknown, signal?: AbortSignal | null, onRequest?: () => void }) {
  // Bounds from the API reference; kept inside the function because the
  // contract harness extracts functions, not module-level constants.
  const maxQueryChars = 128;
  const maxCount = 50;
  const q = String(query || "").trim();
  const chars = [...q].length;
  if (!chars) throw webSearchUpstreamError(400, "Missing query", { code: "missing_query", error: "Missing query" });
  if (chars > maxQueryChars) {
    throw webSearchUpstreamError(400, "Query too long", { code: "query_too_long", error: "Query too long" });
  }
  const requested = Math.floor(Number(count));
  const n = Math.min(maxCount, Math.max(1, Number.isFinite(requested) ? requested : 10));
  const target = `${DEEPSEEK_PUBLIC_BASE_URL}/v1/tools/search`;
  const cloudTarget = await resolveCloudTarget(DEEPSEEK_PUBLIC_BASE_URL);
  const { response } = await postJsonWithFallback(
    target,
    { query: q, count: n },
    signal,
    cloudAuthHeaders(apiKey),
    { maxBytes: 8 * 1024 * 1024, pinnedAddress: cloudTarget.address, pinnedFamily: cloudTarget.family, onRequest }
  );
  const text = await response.text();
  let data: { error?: { message?: unknown, code?: unknown } | null, message?: unknown, results?: unknown } | null = null;
  try {
    data = JSON.parse(text);
  } catch {}
  if (!response.ok) {
    const message = data?.error?.message || data?.message || text.slice(0, 500) || `HTTP ${response.status}`;
    throw webSearchUpstreamError(response.status, message, {
      code: data?.error?.code || "deepseek_tools_failed",
      error: message,
    });
  }
  const results = (Array.isArray(data?.results) ? data.results : [])
    .filter((item) => item && typeof item.url === "string" && item.url)
    .map((item) => ({
      title: String(item.title || item.url),
      url: String(item.url),
      snippet: String(item.snippet || item.summary || ""),
      summary: String(item.summary || ""),
      date: String(item.date || ""),
      siteName: String(item.site_name || siteFromUrl(item.url) || ""),
      authority: Number.isFinite(Number(item.authority)) ? Number(item.authority) : null,
      score: Number.isFinite(Number(item.rerank_score)) ? Number(item.rerank_score) : null,
    }));
  return {
    provider: "deepseek-tools",
    query: q,
    count: n,
    results,
    billing: "DeepSeek Tools search: about ¥5 per 1,000 successful requests",
  };
}

export {
  CLAIM_VERDICT_SCHEMA,
  WEB_SEARCH_EFFORTS,
  WEB_SEARCH_MAX_OUTPUT_TOKENS,
  WEB_SEARCH_MODES,
  WEB_SEARCH_QUERY_MAX_LENGTH,
  buildWebSearchPayload,
  callDeepseekToolsSearch,
  callWebSearchAnswer,
  deepseekToolsEnabled,
  callWebSearchAnswerStream,
  normalizeWebSearchEffort,
  parseWebSearchResponse,
};
