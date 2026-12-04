// POST /api/cloud/chat
//
// Forwards an OpenAI-compatible chat request to the configured cloud
// provider, with two response shapes:
//   - stream=true:  pipe upstream SSE directly into res via proxyJsonStream
//   - stream=false: buffer, parse, decorate with ai_system6_metrics
//
// Behavior parity with root server-cloud.js, including:
// - Registered task-contract normalization keeps Markdown and structured
//   output requests separate.
// - Strips client-only underscore-prefixed fields (_cloud_*) from the
//   payload after pulling them into locals.
// - Applies DeepSeek V4's current controls (docs 2026-10): `thinking.type`
//   (enabled by default) and `reasoning_effort` (none|low|high|max, with
//   minimal→low and medium/xhigh→high). In thinking mode temperature has no
//   effect and top_p does (clamped to 0.95–1); frequency_penalty and
//   presence_penalty are deprecated on every V4 model. Non-thinking is the
//   explicit { thinking: { type: "disabled" } } switch.
// - Non-JSON upstream response: maps to 401 (heuristic auth) or
//   upstream status (or 502 if upstream was somehow OK).
// - JSON error response: merges upstream body and synthesizes detail
//   from data.detail / data.error.message / raw text / status.
// - Success response is decorated with ai_system6_metrics containing
//   elapsed_ms, finish_reason, model, usage.
// - AbortError is swallowed silently.
// - One console.log line ("[cloud-chat] model:") is preserved
//   verbatim for operator visibility.



import type { IncomingMessage, ServerResponse } from "node:http";
import { createChatFollowupBudget } from "./chat.ts";
import { send, readJsonBody, requestSignal, withTimeoutSignal } from "../lib/http.ts";
import { createSseJsonParser, postJsonWithFallback, proxyJsonStream } from "../lib/fetch.ts";
import { applyChatTaskContract, modelContentFromChatData, assertFinalChatPayloadBudget } from "../chat.ts";
import { taskContractForPayload } from "../../../desktop/app/shared/model-task-runtime.ts";
import {
  findHumanizerOutputHits,
  findHumanizerStyleDiagnostics,
  isHumanizerRepairMetaResponse,
  shouldLintHumanizerOutput,
  shouldRepairHumanizerOutput,
} from "../humanizer.ts";
import {
  DEEPSEEK_CLOUD_MODELS,
  cloudAuthHeaders,
  DEEPSEEK_BASE_URL_DEFAULT,
  DEEPSEEK_PUBLIC_BASE_URL,
  isDeepSeekCloudModelId,
  isTrustedDeepSeekCredentialTarget,
  normalizeCloudModelId,
  resolveCloudTarget,
  resolveCloudVisionModel,
  sharedAnthropicModel,
  sharedCloudProvider,
} from "../cloud.ts";
import { normalizeCloudVisionMessages } from "../cloud-vision.ts";
import { ANTHROPIC_BASE_URL, isAnthropicUrl } from "../anthropic-messages.ts";
import { handleCloudFileTokenMessages } from "../cloud-files.ts";
import { isPublicDeployment } from "../runtime-profile.ts";
import { resolveCloudCredential } from "../credential-vault.ts";
import { sharedSessionFromRequest } from "../security/public-session.ts";
import {
  pseudonymousCloudUserId,
  reserveSharedCloudRequest,
  sharedCloudBudgetConfig,
  usageTokenTotal,
} from "../shared-cloud-budget.ts";
import { cloudUpstreamWarning } from "../responses.ts";
import {
  autoModelForTask,
  cloudModelBudgetWeight,
  isAutoModelId,
  resolveTaskPolicy,
} from "../task-policy.ts";

// A thrown value as these handlers read it: an Error, maybe carrying HTTP fields.
type RouteError = Error & { statusCode?: number; status?: number; code?: string; retryAfter?: number; warning?: string; budget?: unknown };
// The forwarded request: the browser's OpenAI-shaped JSON, edited field by
// field below. The _cloud_* fields are the desk's own strings.
interface CloudChatPayload {
  model?: unknown;
  messages?: unknown;
  stream?: unknown;
  max_tokens?: unknown;
  thinking?: { type?: string };
  reasoning_effort?: unknown;
  _cloud_api_key?: string;
  _cloud_base_url?: string;
  _cloud_credential_id?: string;
  ai_system6_task_kind?: string;
  [key: string]: unknown;
}
// An upstream chat-completions body, as far as this route reads it.
type ChatData = Record<string, unknown> & { usage?: unknown };
// A shared-allowance reservation for one upstream call.
interface SharedCall { markUpstreamStarted(): void; addUsage(usage: unknown): void; settle(): void }
type FollowupBudget = ReturnType<typeof createChatFollowupBudget>;
type TransportOptions = { maxBytes?: number, pinnedAddress?: string, pinnedFamily?: number };

// DeepSeek V4 limits and effort names, from the 2026-10 API reference. Both
// functions stay self-contained: the route's contract harness runs them in a
// VM that extracts functions, not module-level constants.
function normalizeDeepseekEffort(value: unknown) {
  const efforts: Record<string, string | undefined> = {
    none: "none", minimal: "low", low: "low", medium: "high", high: "high", max: "max", xhigh: "high",
  };
  return efforts[String(value || "").toLowerCase()] || "";
}

function clampDeepseekMaxTokens(payload: CloudChatPayload) {
  const maxOutputTokens = 393216;
  const value = Number(payload.max_tokens);
  if (!Number.isFinite(value)) {
    delete payload.max_tokens;
    return;
  }
  payload.max_tokens = Math.min(maxOutputTokens, Math.max(1, Math.floor(value)));
}

/**
 * @param payload
 */
function stripDeepseekV4LocalOnlyFields(payload: CloudChatPayload) {
  delete payload.reasoning_effort;
  delete payload.enable_thinking;
  delete payload.chat_template_kwargs;
  delete payload.top_k;
  delete payload.min_p;
}

/**
 * @param payload
 */
function stripCloudLocalOnlyFields(payload: CloudChatPayload) {
  if (String(payload.reasoning_effort || "").toLowerCase() === "none") {
    delete payload.reasoning_effort;
  }
  delete payload.enable_thinking;
  delete payload.chat_template_kwargs;
  delete payload.top_k;
  delete payload.min_p;
}

/**
 * @param {{
 *   data: unknown,
 *   payload: unknown,
 *   taskKind: string,
 *   taskContract?: unknown,
 *   budgetOptions?: unknown,
 *   targetUrl: string,
 *   signal: AbortSignal | null | undefined,
 *   authHeaders: Record<string, string>,
 *   transportOptions: { maxBytes?: number, pinnedAddress?: string, pinnedFamily?: number },
 *   reserveSharedCall?: (payload: unknown) => unknown,
 *   initialUsageTokens?: number,
 *   onUsage?: (usage: unknown) => void,
 *   callBudget?: unknown,
 * }} options
 */
async function repairCloudHumanizerOutputIfNeeded(options: { data: ChatData, payload: CloudChatPayload, taskKind: string, taskContract?: { humanizer?: unknown } | null, budgetOptions?: Parameters<typeof assertFinalChatPayloadBudget>[1], targetUrl: string, signal: AbortSignal | null | undefined, authHeaders: ReturnType<typeof cloudAuthHeaders>, transportOptions: TransportOptions, reserveSharedCall?: (payload: CloudChatPayload) => SharedCall | null, initialUsageTokens?: number, onUsage?: (usage: unknown) => void, callBudget?: FollowupBudget, }) {
  const { payload, taskKind, targetUrl, signal, authHeaders, transportOptions } = options;
  let data = options.data;
  let content = modelContentFromChatData(data).trim();
  if (!content || options.taskContract?.humanizer === "off" || !shouldLintHumanizerOutput(taskKind)) return data;
  let hits = findHumanizerOutputHits(content);
  const explicitRewrite = shouldRepairHumanizerOutput(taskKind);

  // What the run's ledger is told about each repair call. An attempt exists
  // from the moment the request is on the wire - not from the moment a
  // response happens to be readable - so a call that was sent and then cut off
  // is still one attempt the run owes an explanation for.
  let attempts = 0;
  let repaired = false;
  const callBudget = options.callBudget || createChatFollowupBudget({});
  const maxRepairs = Math.min(2, callBudget.remaining, callBudget.remainingRepairs);
  let totalUsageTokens = Math.max(0, Number(options.initialUsageTokens) || 0);
  // `round` bounds the loop the way `attempts < 2` used to: the counter itself
  // may only move when a request is really sent, and a loop bounded by it
  // could spin forever if a transport never reported the send.
  for (let round = 0; explicitRewrite && round < maxRepairs && hits.length; round += 1) {
    const repairPayload = {
      ...payload,
      stream: false,
      temperature: 0.18,
      messages: [
        ...(Array.isArray(payload.messages) ? payload.messages : []),
        { role: "assistant", content },
        {
          role: "user",
          content: [
            "上一版有机械检查标出的候选问题，请按语义判断。",
            `候选片段或结构（不是禁词）：${hits.join("、")}`,
            "只在确有空话、错误联系或模板表达时修改上一版；保留普通词语的准确用法、来源原话、数字、限定条件与作者声音。不要添加新事实、加强无证据的推论或列禁词清单；没有真实问题就原样返回。",
            "如果是在提修改建议，不要逐字引用源文里的套话；用“这类词”“这个判断”指代即可。",
            "如果原文太空，就写短一点，直接说明缺少具体信息。",
          ].join("\n"),
        },
      ],
    };
    let repairReservation: SharedCall | null = null;
    let requestSent = false;
    let usageBooked = false;
    try {
      assertFinalChatPayloadBudget(repairPayload, options.budgetOptions);
      repairReservation = options.reserveSharedCall?.(repairPayload) || null;
      callBudget.reserve("repair");
      const { response } = await postJsonWithFallback(
        targetUrl,
        repairPayload,
        signal,
        authHeaders,
        {
          ...transportOptions,
          // One callback per call, but a transport may report the send more
          // than once: the attempt is registered the first time and never
          // counted twice.
          onRequest: () => {
            if (!requestSent) {
              requestSent = true;
              attempts += 1;
              callBudget.sent("repair");
            }
            repairReservation?.markUpstreamStarted();
          },
        }
      );
      const text = await response.text();
      if (!response.ok) {
        let failure; try { failure = JSON.parse(text); } catch { failure = {}; }
        callBudget.stop({ status: response.status, code: failure.code, message: failure.detail || failure.error || text });
        break;
      }
      let repairData: ChatData = {};
      try {
        repairData = JSON.parse(text);
      } catch {
        break;
      }
      const repairUsage = usageTokenTotal(repairData?.usage);
      // Each repair call is its own upstream call: the run's ledger books it
      // whether or not its usage arrived, so a missing figure widens the
      // unknown instead of vanishing into the total.
      options.onUsage?.(repairData?.usage);
      usageBooked = true;
      if (repairUsage !== null) {
        repairReservation?.addUsage(repairData.usage);
        totalUsageTokens += repairUsage;
      }
      const nextContent = modelContentFromChatData(repairData).trim();
      if (!nextContent) break;
      if (isHumanizerRepairMetaResponse(nextContent)) break;
      if (nextContent === content) break;
      data = repairData;
      content = nextContent;
      repaired = true;
      hits = findHumanizerOutputHits(content);
    } catch (error) {
      callBudget.stop(error);
      if ((error as RouteError | null)?.name === "AbortError") throw error;
      console.error(JSON.stringify({
        level: "error",
        event: "cloud_humanizer_repair_failed",
        code: String((error as RouteError)?.code || "repair_failed"),
      }));
      break;
    } finally {
      // Sent, but the response never produced a usage figure - a broken body,
      // an unreadable stream, a cancelled call. The ledger learns that this
      // call cost something it cannot quantify, so the run reports a floor
      // marked unknown rather than a smaller, precise-looking total. A call
      // that was refused before it was sent is not booked at all.
      if (requestSent && !usageBooked) options.onUsage?.(undefined);
      repairReservation?.settle();
    }
  }

  data.ai_system6_humanizer = {
    mode: explicitRewrite ? "explicit-rewrite" : "lint",
    repaired,
    repair_attempts: attempts,
    total_usage_tokens: totalUsageTokens,
    remaining_hits: hits,
    diagnostics: findHumanizerStyleDiagnostics(content),
  };
  return data;
}

/**
 * A completion that spent its whole budget thinking: the upstream stops with
 * `finish_reason: "length"` and no message content at all. DeepSeek counts
 * reasoning tokens inside `max_tokens`, so this is a budget failure, and it
 * arrives as a silent blank rather than an error.
 *
 * @param data
 * @returns {boolean}
 */
function isBudgetStarvedCompletion(data: { choices?: unknown } | null | undefined) {
  const choice = data && Array.isArray(data.choices) ? data.choices[0] : null;
  if (!choice) return false;
  if (String(choice.finish_reason || "") !== "length") return false;
  return !String(choice.message?.content || "").trim();
}

/**
 * What the run cost, as opposed to what the answer says.
 *
 * `data.usage` describes the reply that survived; a run that answered twice
 * paid for two calls. The returned object keeps the answering call's own
 * prompt/completion numbers - callers show those - and carries the run total
 * the caller can add up. When any call never reported its usage the total is
 * marked as unknown rather than presented as an exact figure.
 *
 * @param finalUsage
 * @param {number} knownTokens
 * @param {boolean} unknown
 */
function cloudRunUsageMetrics(finalUsage: unknown, knownTokens: number, unknown: boolean) {
  if (!finalUsage && !knownTokens && !unknown) return null;
  const usage: Record<string, unknown> = { ...(finalUsage || {}) };
  if (unknown) {
    // A call that never reported its usage makes the total a floor, not a
    // measurement: say so, and do not print a precise-looking zero.
    usage.total_tokens_known = false;
    if (knownTokens > 0) usage.total_tokens = knownTokens;
  } else {
    usage.total_tokens = knownTokens;
  }
  return usage;
}

/**
 * Run the same request once more with thinking off. The answer budget is
 * unchanged, so the tokens that went into the truncated thinking chain go to
 * the answer instead. Returns null when the retry is not usable.
 *
 * @param {{
 *   payload: unknown,
 *   targetUrl: string,
 *   signal: AbortSignal | null | undefined,
 *   authHeaders: Record<string, string>,
 *   transportOptions: { maxBytes?: number, pinnedAddress?: string, pinnedFamily?: number },
 *   reserveSharedCall?: (payload: unknown) => unknown,
 *   callBudget?: unknown,
 * }} options
 *
 */
async function retryWithoutThinking({ payload, targetUrl, signal, authHeaders, transportOptions, reserveSharedCall, callBudget }: {
  payload: CloudChatPayload,
  targetUrl: string,
  signal: AbortSignal | null | undefined,
  authHeaders: ReturnType<typeof cloudAuthHeaders>,
  transportOptions: TransportOptions,
  reserveSharedCall?: (payload: CloudChatPayload) => SharedCall | null,
  callBudget?: FollowupBudget,
}) {
  const retryPayload: CloudChatPayload = { ...payload, thinking: { type: "disabled" } };
  delete retryPayload.reasoning_effort;
  let reservation: SharedCall | null = null;
  try {
    if (reserveSharedCall) reservation = reserveSharedCall(retryPayload);
    callBudget?.reserve("thinking-fallback");
    // The retry is a request of its own, so it is marked the same way every
    // other send path marks one: from the moment the request is on the wire.
    // Waiting for the response means a request that was sent and then cut off
    // looks like one that was never sent, and its reservation is released
    // instead of retained for a call that really happened.
    const { response } = await postJsonWithFallback(
      targetUrl,
      retryPayload,
      signal,
      authHeaders,
      {
        ...transportOptions,
        onRequest: () => { callBudget?.sent("thinking-fallback"); reservation?.markUpstreamStarted(); },
      }
    );
    const text = await response.text();
    if (!response.ok) {
      let failure; try { failure = JSON.parse(text); } catch { failure = {}; }
      callBudget?.stop({ status: response.status, code: failure.code, message: failure.detail || failure.error || text });
      return null;
    }
    if (!(response.headers.get("content-type") || "").includes("application/json")) return null;
    const retried = JSON.parse(text);
    reservation?.addUsage(retried?.usage);
    if (isBudgetStarvedCompletion(retried)) return null;
    return retried;
  } catch (error) {
    callBudget?.stop(error);
    if ((error as RouteError | null)?.name === "AbortError") throw error;
    return null;
  } finally {
    reservation?.settle();
  }
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleCloudChat(req: IncomingMessage, res: ServerResponse) {
  const requestAbortSignal = requestSignal(req, res);
  let timeoutHandle: ReturnType<typeof withTimeoutSignal> | null = null;
  let sharedReservation: SharedCall | null = null;
  const startedAt = Date.now();

  try {
    const requestPayload = await readJsonBody(req, { limitBytes: 10 * 1024 * 1024 });
    const callBudget = createChatFollowupBudget(requestPayload);
    const taskContract = taskContractForPayload(requestPayload);
    const raw = applyChatTaskContract(requestPayload) as CloudChatPayload;
    const budgetOptions = { contextLimit: Math.min(...[raw.ai_system6_context_limit, raw.loaded_context_length, raw.context_length].map(Number).filter((value) => Number.isSafeInteger(value) && value > 0)), reservedOutputTokens: raw.ai_system6_reserved_output_tokens };
    timeoutHandle = withTimeoutSignal(
      requestAbortSignal,
      raw.stream === true ? 600000 : 120000
    );
    const signal = timeoutHandle.signal;
    const suppliedPublicApiKey = isPublicDeployment
      ? String(raw._cloud_api_key || "").trim()
      : "";
    const usingSharedCloud = isPublicDeployment && !suppliedPublicApiKey;
    // The shared allowance answers on the track the owner chose; a visitor's
    // own key is a DeepSeek key and always goes to DeepSeek.
    const sharedAnthropic = usingSharedCloud && sharedCloudProvider() === "anthropic";
    const requestedTargetBaseUrl = isPublicDeployment
      ? sharedAnthropic ? ANTHROPIC_BASE_URL : DEEPSEEK_PUBLIC_BASE_URL
      : raw._cloud_base_url || DEEPSEEK_BASE_URL_DEFAULT;
    const cloudTarget = await resolveCloudTarget(requestedTargetBaseUrl);
    const targetBaseUrl = cloudTarget.baseUrl;
    const provider = isAnthropicUrl(targetBaseUrl) ? "anthropic" : "deepseek";
    const apiKey = await resolveCloudCredential({
      credentialId: raw._cloud_credential_id,
      provider,
      targetBaseUrl,
      suppliedApiKey: raw._cloud_api_key,
      allowSupplied: isPublicDeployment,
    });
    const targetUrl = `${targetBaseUrl}/v1/chat/completions`;
    const transportOptions = {
      maxBytes: 16 * 1024 * 1024,
      pinnedAddress: cloudTarget.address,
      pinnedFamily: cloudTarget.family,
    };

    if (raw._cloud_model) raw.model = normalizeCloudModelId(raw._cloud_model);
    if (sharedAnthropic) raw.model = sharedAnthropicModel();
    delete raw._cloud_api_key;
    delete raw._cloud_credential_id;
    delete raw._cloud_model;
    delete raw._cloud_base_url;
    const taskKind = raw.ai_system6_task_kind || "chat";
    delete raw.ai_system6_task_kind;
    delete raw.ai_system6_enable_thinking;

    const payload = raw;
    if (!apiKey) {
      send(res, 400, JSON.stringify({
        error: "Missing API key",
        code: "missing_byok_key",
      }), { "Content-Type": "application/json" });
      return;
    }
    const policy = resolveTaskPolicy(taskKind);
    const deepSeekTarget = isTrustedDeepSeekCredentialTarget("deepseek", targetBaseUrl);
    const vision = normalizeCloudVisionMessages(payload.messages as Parameters<typeof normalizeCloudVisionMessages>[0]);
    payload.messages = vision.messages;
    if (vision.fileCount && usingSharedCloud) {
      send(res, 400, JSON.stringify({
        error: "DeepSeek Files API requires your own API key",
        code: "cloud_files_byok_required",
      }), { "Content-Type": "application/json" });
      return;
    }
    if (vision.fileCount) {
      const files = handleCloudFileTokenMessages(payload.messages, {
        apiKey,
        baseUrl: targetBaseUrl,
        sessionNonce: isPublicDeployment ? sharedSessionFromRequest(req)?.nonce || "" : "",
        isPublic: isPublicDeployment,
      });
      payload.messages = files.messages;
    }
    if (vision.hasVision) {
      if (!deepSeekTarget && !sharedAnthropic) {
        send(res, 400, JSON.stringify({
          error: "Cloud image input needs the DeepSeek vision endpoint",
          code: "cloud_vision_endpoint_required",
        }), { "Content-Type": "application/json" });
        return;
      }
      if (deepSeekTarget) payload.model = resolveCloudVisionModel(payload.model);
    }
    if (isAutoModelId(payload.model)) {
      if (!deepSeekTarget) {
        send(res, 400, JSON.stringify({
          error: "Automatic model choice needs the DeepSeek endpoint",
          code: "auto_model_unavailable",
          warning: "自动选择模型只在 DeepSeek 端点上可用，请在 Control Panel 选择一个具体模型。",
        }), { "Content-Type": "application/json" });
        return;
      }
      payload.model = autoModelForTask(taskKind);
    }
    if (
      isPublicDeployment
      && !sharedAnthropic
      && !isDeepSeekCloudModelId(payload.model)
    ) {
      send(res, 400, JSON.stringify({
        error: "Unsupported public cloud model",
        code: "unsupported_model",
      }), { "Content-Type": "application/json" });
      return;
    }

    // The browser's max_tokens is an *answer* budget. DeepSeek counts
    // reasoning tokens inside max_tokens, so the thinking headroom is added
    // here and every later clamp applies to the answer part alone. Without
    // this, a thinking task spends its whole allowance reasoning and returns
    // an empty message with finish_reason "length".
    const answerBudget = Number.isFinite(Number(payload.max_tokens))
      ? Math.max(1, Math.floor(Number(payload.max_tokens)))
      : policy.answerBudget;
    // Claude thinks adaptively and cannot switch it off, so its thinking
    // spends from max_tokens too: it gets the same headroom, at least 4000.
    const reasoningAllowance = isDeepSeekCloudModelId(payload.model)
      ? policy.reasoningAllowance
      : provider === "anthropic"
        ? Math.max(policy.reasoningAllowance, 4000)
        : 0;

    if (isPublicDeployment) {
      const publicAnswerBudget = Math.min(8192, answerBudget);
      payload.max_tokens = publicAnswerBudget + reasoningAllowance;
      const publicSession = sharedSessionFromRequest(req);
      payload.user_id = pseudonymousCloudUserId(publicSession?.nonce || "");
      if (usingSharedCloud) {
        payload.max_tokens = Math.min(
          publicAnswerBudget,
          sharedCloudBudgetConfig().maxOutputTokens
        ) + reasoningAllowance;
        let reservation;
        try {
          reservation = reserveSharedCloudRequest({
            sessionNonce: publicSession?.nonce || "",
            payload,
            reasoningAllowance,
            modelWeight: cloudModelBudgetWeight(payload.model),
          });
        } catch (error) {
          console.error("[cloud-chat] shared budget unavailable:", (error as Error).message);
          send(res, 503, JSON.stringify({
            error: "Shared cloud allowance is temporarily unavailable",
            code: "shared_cloud_budget_unavailable",
          }), { "Content-Type": "application/json", "Retry-After": "60" });
          return;
        }
        if (!reservation.ok) {
          const status = reservation.code === "shared_cloud_input_too_large" ? 413 : 429;
          const headers = reservation.retryAfter > 0
            ? {
                "Content-Type": "application/json",
                "Retry-After": String(reservation.retryAfter),
              }
            : { "Content-Type": "application/json" };
          send(res, status, JSON.stringify({
            error: reservation.detail,
            code: reservation.code,
          }), headers);
          return;
        }
        sharedReservation = reservation;
      }
    }
    stripCloudLocalOnlyFields(payload);
    delete payload.ai_system6_context_limit;
    delete payload.ai_system6_reserved_output_tokens;
    delete payload.loaded_context_length;
    delete payload.context_length;
    if (isDeepSeekCloudModelId(payload.model)) {
      payload.thinking = policy.thinking
        ? { type: "enabled" }
        : { type: "disabled" };
      stripDeepseekV4LocalOnlyFields(payload);
      // `reasoning_effort` stays a top-level field: measured 2026-08-14, the
      // nested `thinking.reasoning_effort` form has no effect on the spend.
      if (policy.thinking) payload.reasoning_effort = normalizeDeepseekEffort(policy.effort) || policy.effort;
      // A tool-carrying request has to echo every round's reasoning_content
      // back or DeepSeek answers 400, and thinking mode rejects a forced tool
      // choice. Tool rounds therefore run non-thinking with an automatic
      // choice; see the thinking-mode and tool-call guides.
      if (Array.isArray(payload.tools) && payload.tools.length) {
        payload.thinking = { type: "disabled" };
        delete payload.reasoning_effort;
        if (payload.tool_choice && payload.tool_choice !== "auto") delete payload.tool_choice;
      }
      if (!isPublicDeployment) {
        payload.max_tokens = answerBudget + reasoningAllowance;
      }
    }
    if (provider === "anthropic") {
      // Claude thinks adaptively and cannot switch it off; effort is the only
      // lever, and its thinking spends from max_tokens as DeepSeek's does.
      payload.reasoning_effort = policy.thinking ? policy.effort : "low";
      // The public deployment already clamped and reserved max_tokens above.
      if (!isPublicDeployment) payload.max_tokens = answerBudget + reasoningAllowance;
    }
    if (vision.hasVision) {
      payload.thinking = { type: "disabled" };
      delete payload.reasoning_effort;
    }
    if (isDeepSeekCloudModelId(payload.model)) {
      // Deprecated on every DeepSeek V4 model; local runtimes keep theirs.
      delete payload.presence_penalty;
      delete payload.frequency_penalty;
      if (payload.thinking?.type === "disabled") {
        // Without thinking top_p is fixed at 1.0, and temperature works.
        delete payload.top_p;
      } else {
        // Thinking ignores temperature; top_p is the sampling control, 0.95–1.
        delete payload.temperature;
        const topP = Number(payload.top_p);
        payload.top_p = Number.isFinite(topP) ? Math.min(1, Math.max(0.95, topP)) : 1;
      }
      clampDeepseekMaxTokens(payload);
    }
    console.log("[cloud-chat] model:", payload.model, "stream:", payload.stream, "has_key:", !!apiKey);

    const authHeaders = cloudAuthHeaders(apiKey);
    const registryLimit = deepSeekTarget ? DEEPSEEK_CLOUD_MODELS.find((entry) => entry.id === normalizeCloudModelId(payload.model))?.context_length : 0;
    if (registryLimit) budgetOptions.contextLimit = Math.min(budgetOptions.contextLimit, registryLimit);
    assertFinalChatPayloadBudget(payload, budgetOptions);

    if (payload.stream === true) {
      payload.stream_options = {
        ...(payload.stream_options && typeof payload.stream_options === "object" ? payload.stream_options : {}),
        include_usage: true,
      };
      const streamParser = createSseJsonParser((event: { usage?: unknown } | null | undefined) => {
        if (event?.usage) sharedReservation?.addUsage(event.usage);
      });
      await proxyJsonStream(targetUrl, payload, signal, res, authHeaders, {
        maxBytes: isPublicDeployment ? 32 * 1024 * 1024 : undefined,
        pinnedAddress: cloudTarget.address,
        pinnedFamily: cloudTarget.family,
        onRequest: () => sharedReservation?.markUpstreamStarted(),
        onData: (chunk: Buffer) => streamParser.push(chunk),
        onBeforeEnd: () => {
          streamParser.end();
          sharedReservation?.settle();
          sharedReservation = null;
        },
      });
      return;
    }

    const { response: upstream } = await postJsonWithFallback(
      targetUrl,
      payload,
      signal,
      authHeaders,
      {
        ...transportOptions,
        onRequest: () => { callBudget.sent("model"); sharedReservation?.markUpstreamStarted(); },
      }
    );
    const text = await upstream.text();
    const contentType = upstream.headers.get("content-type") || "application/json";

    if (!contentType.includes("application/json")) {
      const isAuthError = /auth|key|unauthorized|authentica/i.test(text);
      const status = isAuthError ? 401 : (upstream.ok ? 502 : upstream.status);
      send(res, status, JSON.stringify({
        error: isAuthError ? "Cloud API authentication failed" : "Cloud API request failed",
        detail: `Cloud API returned HTTP ${upstream.status}`,
      }), { "Content-Type": "application/json" });
      return;
    }

    let data = JSON.parse(text);
    if (!upstream.ok) {
      const warning = cloudUpstreamWarning(upstream.status);
      send(res, upstream.status, JSON.stringify({
        error: "Cloud API request failed",
        code: data.code || (upstream.status === 402 ? "cloud_insufficient_balance" : ""),
        ai_system6_metrics: callBudget.metrics(),
        ...(warning ? { warning } : {}),
        detail: `Cloud API returned HTTP ${upstream.status}`,
      }), { "Content-Type": "application/json" });
      return;
    }

    // The run's own ledger, one entry per upstream call.
    //
    // The answer that is RETURNED is not the sum of what the run cost: a
    // thinking fallback replaces the first answer, and a humanizer repair
    // replaces it again, so reading the total off the surviving `data` charges
    // the run for whichever call happened to be last. Each call books its own
    // usage here, and a call whose usage never arrived leaves the total marked
    // unknown instead of reporting a smaller, precise-looking number.
    let knownUsageTokens = 0;
    let usageIsUnknown = false;
    const noteRunUsage = (usage: unknown) => {
      const total = usageTokenTotal(usage);
      if (total === null) usageIsUnknown = true;
      else knownUsageTokens += total;
      return total;
    };
    // what the first answer reported
    let firstAnswerUsageTokens: number | null | undefined;
    // undefined = this run never retried
    let retriedUsageTokens: number | null | undefined;

    if (policy.thinking && provider !== "anthropic" && isBudgetStarvedCompletion(data)) {
      // The first request's usage is booked here, once, and before anything
      // decides to retry. Booking it afterwards is what charged the first
      // reservation for both calls: the answer the retry returned was added to
      // the request it replaced, on top of the retry's own settlement.
      firstAnswerUsageTokens = usageTokenTotal(data?.usage);
      if (firstAnswerUsageTokens !== null) sharedReservation?.addUsage(data.usage);
      const retried = await retryWithoutThinking({
        callBudget,
        payload,
        targetUrl,
        signal,
        authHeaders,
        transportOptions,
        reserveSharedCall: usingSharedCloud
          ? (retryPayload: CloudChatPayload) => {
              const publicSession = sharedSessionFromRequest(req);
              const reservation = reserveSharedCloudRequest({
                sessionNonce: publicSession?.nonce || "",
                payload: retryPayload,
                // One reservation per call, at the weight of the model that
                // will answer. This retry runs with thinking disabled, so the
                // headroom the first call reserved for reasoning is plain
                // answer budget here: no allowance is subtracted, which is
                // this payload's own budget rule rather than the first
                // call's.
                modelWeight: cloudModelBudgetWeight(retryPayload.model),
              });
              if (!reservation.ok) {
                const error: RouteError = new Error(reservation.detail);
                error.code = reservation.code;
                throw error;
              }
              return reservation;
            }
          : undefined,
      });
      if (!retried) {
        send(res, 502, JSON.stringify({
          error: "The reasoning chain used the whole answer budget",
          code: callBudget.metrics().call_stop?.code || "reasoning_budget_exhausted",
          ai_system6_metrics: callBudget.metrics(),
          warning: "这次思考用光了回答额度，没有正文返回。请缩短输入或稍后重试。",
        }), { "Content-Type": "application/json" });
        return;
      }
      // A second upstream call answered. It settles on its own reservation
      // (see retryWithoutThinking); this is the same figure booked once for
      // the run, or null when that call reported no usage at all - which the
      // total below must keep visible rather than quietly drop.
      retriedUsageTokens = usageTokenTotal(retried?.usage);
      retried.ai_system6_thinking_fallback = {
        reason: "reasoning_budget_exhausted",
        retried_without_thinking: true,
      };
      data = retried;
    }

    // No fallback: this is still the first answer, and its usage belongs to
    // the first reservation. After a fallback the answer in `data` is the
    // retry's own, already booked above - so this must not add it to the
    // first request a second time.
    if (!data?.ai_system6_thinking_fallback?.retried_without_thinking) {
      firstAnswerUsageTokens = usageTokenTotal(data?.usage);
      if (firstAnswerUsageTokens !== null) sharedReservation?.addUsage(data.usage);
    }

    // What the humanizer is repairing is the answer that will be returned.
    const initialUsageTokens = usageTokenTotal(data?.usage);

    data = await repairCloudHumanizerOutputIfNeeded({
      data,
      payload,
      taskKind,
      taskContract,
      callBudget,
      budgetOptions,
      targetUrl,
      signal,
      authHeaders,
      transportOptions,
      initialUsageTokens: initialUsageTokens || 0,
      onUsage: noteRunUsage,
      reserveSharedCall: usingSharedCloud
        ? (repairPayload: CloudChatPayload) => {
            const publicSession = sharedSessionFromRequest(req);
            const reservation = reserveSharedCloudRequest({
              sessionNonce: publicSession?.nonce || "",
              payload: repairPayload,
              reasoningAllowance,
              modelWeight: cloudModelBudgetWeight(repairPayload.model),
            });
            if (!reservation.ok) {
              const error: RouteError = new Error(reservation.detail);
              error.code = reservation.code;
              throw error;
            }
            return reservation;
          }
        : undefined,
    });

    // Assemble the run's ledger from the calls that actually happened: the
    // first answer, the retry that replaced it if there was one, and anything
    // the humanizer repaired. Each is booked once.
    [firstAnswerUsageTokens, retriedUsageTokens].forEach((tokens) => {
      if (tokens === null) usageIsUnknown = true;
      else if (typeof tokens === "number") knownUsageTokens += tokens;
    });

    const choice = data && data.choices ? data.choices[0] : {};
    // DeepSeek V4 can end a completion with no answer at all: the scheduler
    // ran out of capacity, or the generation was aborted. A 200 with empty
    // content would read as an empty answer, so it becomes a named refusal.
    const finishReason = String(choice.finish_reason || data.stop_reason || "");
    if (!modelContentFromChatData(data).trim()
      && (finishReason === "insufficient_system_resource" || finishReason === "aborted")) {
      const aborted = finishReason === "aborted";
      send(res, 503, JSON.stringify({
        error: aborted ? "服务已中止本次回答，请重试。" : "服务端资源不足，请稍后重试。",
        code: aborted ? "cloud_answer_aborted" : "cloud_insufficient_system_resource",
      }), { "Content-Type": "application/json" });
      return;
    }
    data.ai_system6_metrics = {
      elapsed_ms: Date.now() - startedAt,
      finish_reason: choice.finish_reason || data.stop_reason || "",
      model: data.model || payload.model || "",
      usage: cloudRunUsageMetrics(data.usage, knownUsageTokens, usageIsUnknown),
      ...callBudget.metrics(),
    };

    send(res, upstream.status, JSON.stringify(data), {
      "Content-Type": "application/json",
    });
  } catch (error) {
    if ((error as RouteError)?.name === "AbortError") return;
    const status = Number((error as RouteError)?.statusCode || (error as RouteError)?.status) || 502;
    const code = String((error as RouteError)?.code || "cloud_proxy_failed");
    send(res, status, JSON.stringify({
      error: status < 500 ? (error as Error).message : "Cloud proxy failed",
      code,
      budget: (error as RouteError)?.budget,
    }), { "Content-Type": "application/json" });
  } finally {
    sharedReservation?.settle();
    timeoutHandle?.cleanup();
  }
}

// `repairCloudHumanizerOutputIfNeeded` is exported for its own accounting
// contract: whether a sent repair call reaches the run's ledger is decided
// inside it, and the alternative - driving it only through the whole route -
// would need a public-deployment session to reach the same lines.
export { handleCloudChat, repairCloudHumanizerOutputIfNeeded };
