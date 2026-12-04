// POST /api/chat
//
// Proxies an OpenAI-compatible chat request to the local LM Studio /
// Ollama endpoint. Two response shapes:
//   - stream=true:  pipe upstream SSE directly via proxyJsonStream
//   - stream=false: buffer, parse, decorate with ai_system6_metrics,
//                   handle the "no model loaded" autoload-and-retry
//                   path transparently.
//
// Behavior parity with root server.js:
// - Strips _local_provider / _local_endpoint from the payload after
//   pulling them into locals. Default provider "lm-studio".
// - A registered task contract is applied before LM-Studio tuning,
//   so Markdown and structured-output tasks keep distinct envelopes.
// - tuneLmStudioChatPayload disables local thinking/reasoning by
//   default and applies known family-specific tuning.
// - Stream branch never sees autoload — root behaves the same.
// - Non-JSON upstream response: maps to 401 (heuristic auth) or
//   upstream status, with a provider-flavored error message
//   ("LM Studio" / "Ollama" / "Local Model").
// - JSON error response: merges upstream body and synthesizes detail
//   from data.detail / data.error / raw text / status. Adds a
//   provider-specific code via classifyLmStudioProxyError when
//   upstream did not provide one.
// - Success response decorated with ai_system6_metrics
//   { elapsed_ms, finish_reason, model, usage, auto_loaded_model,
//     auto_selected_model }.
// - Outer 502 carries { error: "Proxy failed", code, detail } where
//   code is classifyLmStudioProxyError(error.message, 502).
// - AbortError swallowed silently.
// - "[local-chat] model: ... provider: ... url: ..." log line
//   preserved verbatim.



import type { IncomingMessage, ServerResponse } from "node:http";
import { send, readJsonBody, requestSignal, respondIfClientError } from "../lib/http.ts";
import { proxyJsonStream } from "../lib/fetch.ts";
import { taskContractForPayload } from "../../../desktop/app/shared/model-task-runtime.ts";
import { sameModelName } from "../lib/lmstudio-models.ts";
import { getLocalUrls } from "../lib/local-urls.ts";
import {
  applyChatTaskContract,
  modelContentFromChatData,
  scrubVisibleModelOutput,
  tuneLmStudioChatPayload,
} from "../chat.ts";
import {
  findHumanizerOutputHits,
  findHumanizerStyleDiagnostics,
  isHumanizerRepairMetaResponse,
  shouldLintHumanizerOutput,
  shouldRepairHumanizerOutput,
} from "../humanizer.ts";
import {
  getLoadedLmStudioModelInfo,
  classifyLmStudioProxyError,
  postLocalChatWithModelAutoload,
} from "../lmstudio.ts";

// A thrown value as these handlers read it: an Error, maybe carrying HTTP fields.
type RouteError = Error & { statusCode?: number; status?: number; code?: string; retryAfter?: number; warning?: string; budget?: unknown };
// A chat-completions choice, as far as this route edits it.
interface ChatChoice { message?: { content?: unknown }; text?: unknown }
// What a stop is read from: a thrown error or an upstream failure.
interface BudgetStopInput { code?: unknown; status?: unknown; statusCode?: unknown; message?: unknown }
type ChatFollowupBudget = ReturnType<typeof createChatFollowupBudget>;

/**
 * @param {string} provider
 * @returns {string}
 */
function providerDisplayName(provider: string) {
  if (provider === "lm-studio") return "LM Studio";
  if (provider === "ollama") return "Ollama";
  return "Local Model";
}

/**
 * @param data
 * @param {string} content
 */
function setModelContent(data: unknown, content: string) {
  const choice = (data as { choices?: Array<ChatChoice | undefined> } | null | undefined)?.choices?.[0];
  if (choice?.message) {
    choice.message.content = content;
  } else if (choice) {
    choice.text = content;
  }
}

// Request-local dispatch bounds. Counters report sends, never load probes or
// token/currency spend. Standalone APIs retain their existing two repairs.
/** @param raw */
function createChatFollowupBudget(raw: Record<string, unknown> = {}) {
  const parent = Object.hasOwn(raw, "ai_system6_max_followup_calls") || Object.hasOwn(raw, "ai_system6_max_repair_calls");
  const limit = (value: unknown, fallback: number, cap: number) => Number.isInteger(value) ? Math.max(0, Math.min(cap, value as number)) : fallback;
  let remaining = parent ? limit(raw.ai_system6_max_followup_calls, 0, 4) : Infinity;
  let remainingRepairs = parent ? limit(raw.ai_system6_max_repair_calls, 0, 1) : 2;
  delete raw.ai_system6_max_followup_calls;
  delete raw.ai_system6_max_repair_calls;
  let providerCalls = 0;
  let repairCalls = 0;
  let thinkingCalls = 0;
  let stopped: { code: string, status: number, message: string } | null = null;
  const stop = (thrown: unknown) => {
    const error = thrown as BudgetStopInput | null | undefined;
    const code = String(error?.code || "");
    const status = Number(error?.status || error?.statusCode || 0);
    if (code === "writing_call_budget_exhausted" || status === 429 || status === 402
        || /quota|insufficient.?balance|shared_cloud_(?:session_limit|daily_request_limit|daily_token_limit)/i.test(`${code} ${error?.message || ""}`)) {
      stopped = { code: code || (status === 429 ? "rate_limit" : "cloud_insufficient_balance"), status, message: String(error?.message || "") };
      return true;
    }
    return false;
  };
  return {
    get remaining() { return remaining; },
    get remainingRepairs() { return remainingRepairs; },
    reserve(kind: string) {
      if (stopped || remaining <= 0 || (kind === "repair" && remainingRepairs <= 0)) {
        const error = Object.assign(new Error("The parent writing call allowance is exhausted."), { code: "writing_call_budget_exhausted", status: 429 });
        stop(error);
        throw error;
      }
      remaining -= 1;
      if (kind === "repair") remainingRepairs -= 1;
    },
    sent(kind: string) {
      providerCalls += 1;
      if (kind === "repair") repairCalls += 1;
      if (kind === "thinking-fallback") thinkingCalls += 1;
    },
    stop,
    metrics: () => ({ provider_calls: providerCalls, repair_attempts: repairCalls, thinking_fallback_attempts: thinkingCalls, ...(stopped ? { call_stop: stopped } : {}) }),
  };
}

/**
 * @param {{
 *   data: unknown,
 *   payload: unknown,
 *   taskKind: string,
 *   taskContract?: unknown,
 *   chatUrl: string,
 *   provider: string,
 *   model: string,
 *   signal: AbortSignal | null | undefined,
 *   callBudget?: unknown,
 * }} options
 */
async function repairHumanizerOutputIfNeeded(options: { data: Record<string, unknown>, payload: Record<string, unknown>, taskKind: string, taskContract?: { humanizer?: unknown } | null, chatUrl: string, provider: string, model?: string, signal: AbortSignal | null | undefined, callBudget?: ChatFollowupBudget, }) {
  const { payload, taskKind, chatUrl, provider, model, signal } = options;
  let data = options.data;
  let content = modelContentFromChatData(data).trim();
  if (!content || options.taskContract?.humanizer === "off" || !shouldLintHumanizerOutput(taskKind)) return data;
  let hits = findHumanizerOutputHits(content);
  const explicitRewrite = shouldRepairHumanizerOutput(taskKind);

  let attempts = 0;
  let repaired = false;
  const callBudget = options.callBudget || createChatFollowupBudget({});
  const maxRepairs = Math.min(2, callBudget.remaining, callBudget.remainingRepairs);
  for (let round = 0; explicitRewrite && round < maxRepairs && hits.length; round += 1) {
    const repairPayload = tuneLmStudioChatPayload({
      ...payload,
      stream: false,
      temperature: 0.18,
      ai_system6_task_kind: taskKind,
      messages: [
        ...(Array.isArray(payload.messages) ? payload.messages : []),
        { role: "assistant", content },
        {
          role: "user",
          content: [
            "上一版有机械检查标出的候选问题，请按语义判断。",
            `候选片段或结构（不是禁词）：${hits.join("、")}`,
            "只在确有空话、错误联系或模板表达时修改上一版；保留普通词语的准确用法、来源原话、数字、限定条件与作者声音。不要添加新事实、加强无证据的推论或列禁词清单；没有真实问题就原样返回。",
            "不要用别急、当然啦、所以啊、那叫一个这类表演式口语来假装自然。",
            "如果原文太空，就写短一点，直接说明缺少具体信息。",
          ].join("\n"),
        },
      ],
    });
    let response: Awaited<ReturnType<typeof postLocalChatWithModelAutoload>>["response"];
    try {
      const result = await postLocalChatWithModelAutoload({
        chatUrl, payload: repairPayload, provider, model, signal,
        beforeRequest: () => callBudget.reserve("repair"),
        onRequest: () => { attempts += 1; callBudget.sent("repair"); },
      });
      response = result.response;
    } catch (error) {
      callBudget.stop(error);
      if ((error as RouteError | null)?.name === "AbortError") throw error;
      break;
    }
    const text = await response.text();
    if (!response.ok) {
      let failure; try { failure = JSON.parse(text); } catch { failure = {}; }
      callBudget.stop({ status: response.status, code: failure.code, message: failure.detail || failure.error || text });
      break;
    }
    let repairData: Record<string, unknown> = {};
    try {
      repairData = JSON.parse(text);
    } catch {
      break;
    }
    const nextContent = modelContentFromChatData(repairData).trim();
    if (!nextContent) break;
    if (isHumanizerRepairMetaResponse(nextContent)) break;
    if (nextContent === content) break;
    data = repairData;
    content = nextContent;
    repaired = true;
    hits = findHumanizerOutputHits(content);
  }

  data.ai_system6_humanizer = {
    mode: explicitRewrite ? "explicit-rewrite" : "lint",
    repaired,
    repair_attempts: attempts,
    remaining_hits: hits,
    diagnostics: findHumanizerStyleDiagnostics(content),
  };
  return data;
}

/**
 * @param data
 *
 */
function scrubVisibleOutputInData<T>(data: T): T {
  const content = modelContentFromChatData(data);
  if (!content) return data;
  const clean = scrubVisibleModelOutput(content);
  if (clean !== content) setModelContent(data, clean);
  return data;
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleChat(req: IncomingMessage, res: ServerResponse) {
  const signal = requestSignal(req, res);
  const startedAt = Date.now();
  let callBudget: ChatFollowupBudget | null = null;

  try {
    const rawPayload = await readJsonBody(req);
    callBudget = createChatFollowupBudget(rawPayload);
    const taskKind = rawPayload.ai_system6_task_kind || "chat";
    const provider = rawPayload._local_provider || "lm-studio";
    const endpoint = rawPayload._local_endpoint || "";
    delete rawPayload._local_provider;
    delete rawPayload._local_endpoint;

    const taskContract = taskContractForPayload(rawPayload);
    const loaded = getLoadedLmStudioModelInfo();
    const loadedContext = provider === "lm-studio" && sameModelName(rawPayload.model, loaded?.model) ? Number(loaded?.context_length || 0) : 0;
    const payload = tuneLmStudioChatPayload(applyChatTaskContract(rawPayload), { contextLimit: loadedContext });
    const { chatUrl } = getLocalUrls(provider, endpoint);

    console.log("[local-chat] model:", payload.model, "provider:", provider, "url:", chatUrl);
    if (payload.stream === true) {
      await proxyJsonStream(chatUrl, payload, signal, res);
      return;
    }

    let firstRequest = true;
    // The budget was created above, before any request can start.
    const budget = callBudget;
    // The client's model name, passed through unchanged.
    const payloadModel = payload.model as string | undefined;
    const autoload = await postLocalChatWithModelAutoload({
      chatUrl,
      payload,
      provider,
      model: payloadModel,
      signal,
      beforeRequest: () => { if (!firstRequest) budget.reserve("retry"); firstRequest = false; },
      onRequest: () => budget.sent("model"),
    });
    // Only the autoload branch reports these two; elsewhere they read undefined, as before.
    const { autoLoaded } = autoload;
    const { autoLoadedModel, autoSelectedModel } = autoload as { autoLoadedModel?: string, autoSelectedModel?: string };
    const upstream = autoload.response;

    const text = await upstream.text();
    const contentType = upstream.headers.get("content-type") || "application/json";
    const displayName = providerDisplayName(provider);

    if (!contentType.includes("application/json")) {
      const isAuthError = /auth|key|unauthorized|authentica/i.test(text);
      const status = isAuthError ? 401 : (upstream.ok ? 502 : upstream.status);
      send(res, status, JSON.stringify({
        error: isAuthError ? `${displayName} authentication failed` : `${displayName} request failed`,
        detail: text.substring(0, 1000) || `HTTP ${upstream.status}`,
      }), { "Content-Type": "application/json" });
      return;
    }

    let data = JSON.parse(text);
    if (!upstream.ok) {
      const detail = data.detail || data.error || text || `${displayName} returned ${upstream.status}`;
      send(res, upstream.status, JSON.stringify({
        ...data,
        error: data.error || `${displayName} request failed`,
        code: data.code || classifyLmStudioProxyError(detail, upstream.status),
        detail,
        ai_system6_metrics: budget.metrics(),
      }), {
        "Content-Type": "application/json",
      });
      return;
    }
    data = scrubVisibleOutputInData(data);
    data = await repairHumanizerOutputIfNeeded({
      data,
      payload,
      taskKind,
      taskContract,
      chatUrl,
      provider,
      model: payloadModel,
      signal,
      callBudget,
    });
    data = scrubVisibleOutputInData(data);
    const choice = data?.choices?.[0] || {};
    data.ai_system6_metrics = {
      elapsed_ms: Date.now() - startedAt,
      finish_reason: choice.finish_reason || data.stop_reason || "",
      model: data.model || payload.model || "",
      usage: data.usage || null,
      ...budget.metrics(),
      auto_loaded_model: autoLoaded ? autoLoadedModel || payload.model || "" : "",
      auto_selected_model: autoSelectedModel || "",
    };

    send(res, upstream.status, JSON.stringify(data), {
      "Content-Type": "application/json",
    });
  } catch (error) {
    if ((error as RouteError)?.name === "AbortError") return;
    // The classifier reads an upstream message and names a cause such as
    // "lmstudio_server_offline". A rejected body never reached the model
    // server, so the classifier would state a cause that is false: the user
    // read that the local model server was down when the JSON was bad.
    const clientError = (error as RouteError);
    if ((clientError?.status ?? 0) >= 400 && (clientError?.status ?? 0) < 500) {
      send(res, clientError.status as number, JSON.stringify({ error: clientError.message, code: clientError.code, budget: clientError.budget, ai_system6_metrics: callBudget?.metrics() }), { "Content-Type": "application/json" });
      return;
    }
    if (respondIfClientError(res, error)) return;
    const message = (error as Error).message;
    send(res, 502, JSON.stringify({
      error: "Proxy failed",
      code: classifyLmStudioProxyError(message, 502),
      detail: message,
    }), {
      "Content-Type": "application/json",
    });
  }
}

export { handleChat, createChatFollowupBudget, repairHumanizerOutputIfNeeded };
