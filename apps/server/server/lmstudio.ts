// LM Studio integration: SDK client, loaded-model state, and the
// model-budget calculator that backs POST /api/model-budget.
//
// Grows as more LM-Studio-facing routes migrate (/api/models,
// /api/models/load, /api/chat autoload, /api/lmstudio/setup).
//
// Cross-route shared state: `loadedLmStudioModelInfo` mirrors the
// same module-level let in root server.js. It is mutated by the
// model-load and model-list routes (not yet migrated) and read by
// the budget and chat-autoload paths. While only some routes live
// in apps/server/, the value stays null in this process — equivalent to a
// fresh root process where no model has been loaded. Once /api/models
// and /api/models/load migrate, the setter exported here will be the
// single source of truth for apps/server/.



import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
import path from "node:path";
import { LM_STUDIO_BASE_URL_DEFAULT } from "./lib/local-urls.ts";
import { repoRoot } from "./lib/build-info.ts";
import { DEEPSEEK_CLOUD_MODELS } from "./cloud.ts";
import { positiveInteger } from "./lib/numbers.ts";
import {
  autoLoadModelScore,
  knownModelMaxContext,
  loadedModelContext,
  loadedModelName,
  normalizeModelList,
  modelKindFromData,
  modelLoadStateFromData,
  modelVisionSupportFromData,
  sameModelName,
} from "./lib/lmstudio-models.ts";
import { getTextWithFallback, postJsonWithFallback, type UpstreamResponse } from "./lib/fetch.ts";
import { runLms } from "./lib/lms-cli.ts";

/**
 * Optional download target for /api/lmstudio/setup when the local
 * machine has no LLMs installed. Empty by default so setup does not
 * silently bind AI System 6 to one remote model id.
 */
const DEFAULT_LM_STUDIO_DOWNLOAD_MODEL = String(process.env.AI_SYSTEM6_SETUP_DOWNLOAD_MODEL || "").trim();

// The slice of the LM Studio SDK this module calls.
interface LmStudioModelHandle {
  getModelInfo(): Promise<unknown>;
  applyPromptTemplate(messages: unknown[]): Promise<string>;
  countTokens(text: string): Promise<number>;
  getContextLength(): Promise<number>;
}
interface LmStudioSdkClient {
  llm: {
    createDynamicHandle(modelKey: string): LmStudioModelHandle;
    model(): Promise<LmStudioModelHandle>;
  };
}
type LmStudioClientConstructor = new (options: {
  baseUrl: string,
  logger: { debug(): void, info(): void, warn(): void, error(): void },
}) => LmStudioSdkClient;

interface LoadedLmStudioModelInfo {
  model: string;
  context_length?: number;
  max_context_length?: number;
}

// One entry of LM Studio's /api/v1|v0/models inventory, read defensively.
interface LmStudioModelEntry {
  id?: unknown;
  key?: unknown;
  model?: unknown;
  loaded_instances?: unknown;
  [key: string]: unknown;
}

// The fields loadedModelSummary reads from a normalized model list.
interface ModelSummaryEntry {
  id: string;
  name?: string;
  kind?: string;
  loaded?: boolean;
  load_state_known?: boolean;
  loaded_context_length?: number;
  max_context_length?: number;
}

/**
 * The SDK ships only dist/index.cjs but declares main: dist/index.js,
 * so the explicit path is required. Mirrors root server.js. When apps/server/
 * eventually replaces root, pkg's asset list will need this path too.
 */
let LMStudioClient: LmStudioClientConstructor | null = null;
try {
  ({ LMStudioClient } = require(
    path.join(repoRoot, "node_modules", "@lmstudio", "sdk", "dist", "index.cjs")
  ) as { LMStudioClient: LmStudioClientConstructor });
} catch {
  LMStudioClient = null;
}

/**
 * Cached SDK client promise. Reset by tests if ever needed; not
 * exposed.
 */
let lmStudioSdkClientPromise: Promise<LmStudioSdkClient> | null = null;

let loadedLmStudioModelInfo: LoadedLmStudioModelInfo | null = null;

/**
 * Build the LM Studio WebSocket base URL from the configured HTTP
 * base URL. Mirrors `lmStudioWebSocketBaseUrl` from root.
 *
 * @returns {string}
 */
function lmStudioWebSocketBaseUrl() {
  return LM_STUDIO_BASE_URL_DEFAULT.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
}

/**
 * Return a singleton LM Studio SDK client. Throws if the SDK is not
 * installed.
 *
 *
 */
async function getLmStudioSdkClient(): Promise<LmStudioSdkClient> {
  lmStudioSdkClientPromise ||= Promise.resolve().then(() => {
    if (!LMStudioClient) throw new Error("LM Studio SDK is unavailable");
    return new LMStudioClient({
      baseUrl: lmStudioWebSocketBaseUrl(),
      logger: { debug() {}, info() {}, warn() {}, error() {} },
    });
  });
  return lmStudioSdkClientPromise;
}

/**
 * Return a model handle for the named model if reachable, otherwise
 * fall through to whichever model is currently loaded in LM Studio.
 * Mirrors `getLmStudioBudgetModel`.
 *
 * @param {string} [modelName]
 *
 */
async function getLmStudioBudgetModel(modelName: string = ""): Promise<LmStudioModelHandle> {
  const client = await getLmStudioSdkClient();
  const modelKey = String(modelName || loadedLmStudioModelInfo?.model || "").trim();
  if (modelKey) {
    try {
      const handle = client.llm.createDynamicHandle(modelKey);
      const info = await handle.getModelInfo();
      if (info) return handle;
    } catch {
      // Fall through to any currently loaded model.
    }
  }
  return client.llm.model();
}

/**
 * Cheap heuristic token count: ~4 characters per token plus 6 tokens
 * of overhead per message. Mirrors `estimateModelBudgetTokens`.
 *
 * @param {Array<{ content?: unknown }>} [messages]
 * @returns {number}
 */
function estimateModelBudgetTokens(messages: Array<{ content?: unknown }> = []) {
  return messages.reduce((sum, message) =>
    sum + Math.max(1, Math.ceil(String(message?.content || "").length / 4)) + 6,
  0);
}

/**
 * @typedef {Object} ModelBudgetResult
 * @property {number} context_length
 * @property {number} prompt_tokens
 * @property {number} available_output_tokens
 * @property {boolean} fits
 * @property {"cloud_model" | "lmstudio_sdk" | "estimated_fallback"} budget_source
 * @property {string} [reason]
 */

/**
 * Compute the prompt-token cost and output budget for a chat payload.
 * Mirrors `calculateModelBudget` from root server.js.
 *
 * - Cloud models short-circuit to the heuristic estimate against the
 *   registry's context_length.
 * - LM Studio path uses the SDK's applyPromptTemplate + countTokens
 *   for an accurate count.
 * - On SDK failure (no LM Studio running, no model loaded, etc.),
 *   falls back to the same heuristic, sourcing context_length from
 *   the request, the loaded-model info, a known-model override, or
 *   the 8192 default.
 *
 * @param {{ model?: string, messages?: unknown[], requested_output_tokens?: number,
 *           max_tokens?: number, context_length?: number }} [body]
 * @returns {Promise<ModelBudgetResult>}
 */
async function calculateModelBudget(body: { model?: string, messages?: Array<{ content?: unknown }>, requested_output_tokens?: number, max_tokens?: number, context_length?: number } = {}) {
  const messages: Array<{ content?: unknown }> = Array.isArray(body.messages) ? body.messages : [];
  const requestedOutputTokens = positiveInteger(body.requested_output_tokens || body.max_tokens || 0);

  const cloudModel = Array.isArray(DEEPSEEK_CLOUD_MODELS)
    && DEEPSEEK_CLOUD_MODELS.find((m) => m.id === body.model);
  if (cloudModel) {
    const contextLength = cloudModel.context_length;
    const promptTokens = estimateModelBudgetTokens(messages);
    const availableOutputTokens = Math.max(0, contextLength - promptTokens);
    return {
      context_length: contextLength,
      prompt_tokens: promptTokens,
      available_output_tokens: availableOutputTokens,
      fits: promptTokens + requestedOutputTokens <= contextLength,
      budget_source: "cloud_model",
    };
  }

  try {
    const model = await getLmStudioBudgetModel(body.model);
    const formattedPrompt = await model.applyPromptTemplate(messages);
    const promptTokens = await model.countTokens(formattedPrompt);
    const contextLength = await model.getContextLength();
    const availableOutputTokens = Math.max(0, contextLength - promptTokens);
    return {
      context_length: contextLength,
      prompt_tokens: promptTokens,
      available_output_tokens: availableOutputTokens,
      fits: promptTokens + requestedOutputTokens <= contextLength,
      budget_source: "lmstudio_sdk",
    };
  } catch (error) {
    const contextLength = positiveInteger(
      body.context_length ||
      loadedLmStudioModelInfo?.context_length ||
      loadedLmStudioModelInfo?.max_context_length ||
      knownModelMaxContext(body.model) ||
      8192
    );
    const promptTokens = estimateModelBudgetTokens(messages);
    const availableOutputTokens = Math.max(0, contextLength - promptTokens);
    return {
      context_length: contextLength,
      prompt_tokens: promptTokens,
      available_output_tokens: availableOutputTokens,
      fits: promptTokens + requestedOutputTokens <= contextLength,
      budget_source: "estimated_fallback",
      reason: (error as Error).message,
    };
  }
}

/**
 * @returns {LoadedLmStudioModelInfo | null}
 */
function getLoadedLmStudioModelInfo(): LoadedLmStudioModelInfo | null {
  return loadedLmStudioModelInfo;
}

/**
 * @param {LoadedLmStudioModelInfo | null} info
 */
function setLoadedLmStudioModelInfo(info: LoadedLmStudioModelInfo | null) {
  loadedLmStudioModelInfo = info;
}

/**
 * Pick the first non-empty value, stringifying objects via JSON when
 * they are not already strings. Used to extract a human-readable
 * error from an LM Studio response that may carry `detail`, `error`,
 * or just a raw text body. Mirrors `lmStudioErrorText` from root.
 *
 * @param {...unknown} values
 * @returns {string}
 */
function lmStudioErrorText(...values: unknown[]): string {
  for (const value of values) {
    if (!value) continue;
    if (typeof value === "string") return value;
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return "";
}

async function discoverLmStudioModels(baseUrl: string, signal: AbortSignal | null | undefined): Promise<LmStudioModelEntry[]> {
  const candidates = [`${baseUrl}/api/v1/models`, `${baseUrl}/api/v0/models`];
  for (const url of candidates) {
    try {
      const response = await getTextWithFallback(url, signal);
      if (!response.ok) continue;
      const parsed = JSON.parse(response.text);
      const discovered = Array.isArray(parsed?.data)
        ? parsed.data
        : Array.isArray(parsed?.models)
          ? parsed.models
          : Array.isArray(parsed)
            ? parsed
            : [];
      if (discovered.length) return discovered;
    } catch {
      // Best-effort only.
    }
  }
  return [];
}

async function unloadLmStudioModelExact(instanceId: string, signal: AbortSignal | null | undefined, baseUrl: string) {
  const id = String(instanceId || "").trim();
  if (!id) return;
  const urls = [`${baseUrl}/api/v1/models/unload`, `${baseUrl}/api/v0/models/unload`];
  const payloads = [
    { instance_id: id, model: id },
    { instance_id: id },
    { identifier: id },
    { id },
    { model: id },
  ];
  for (const url of urls) {
    for (const payload of payloads) {
      try {
        const { response } = await postJsonWithFallback(url, payload, signal);
        await response.text().catch(() => "");
        if (response.ok) return;
      } catch {
        // Continue trying fallback variants.
      }
    }
  }
}

/**
 * Best-effort unload of a named LM Studio model via the REST v1
 * endpoint. By default, unloads both the exact id and any sibling
 * instances with the same base id (`model`, `model:2`, `model:3`...).
 *
 * @param {string | null | undefined} model
 * @param {AbortSignal | null | undefined} signal
 * @param {{ baseUrl?: string, exactOnly?: boolean }} [options]
 * @returns {Promise<void>}
 */
async function unloadLmStudioModel(model: string | null | undefined, signal: AbortSignal | null | undefined, options: { baseUrl?: string, exactOnly?: boolean } = {}) {
  const instanceId = String(model || "").trim();
  if (!instanceId) return;
  const baseUrl = String(options.baseUrl || LM_STUDIO_BASE_URL_DEFAULT).replace(/\/$/, "");
  if (options.exactOnly) {
    await unloadLmStudioModelExact(instanceId, signal, baseUrl);
    return;
  }

  const discovered = await discoverLmStudioModels(baseUrl, signal);
  const unloadCandidates = new Set([instanceId]);
  discovered.forEach((item) => {
    const familyMatches = (value: unknown) => {
      const id = String(value || "").trim();
      return id === instanceId || id.startsWith(`${instanceId}:`);
    };
    if (Array.isArray(item?.loaded_instances)) {
      item.loaded_instances.forEach((instance) => {
        const id = String(instance?.id || "").trim();
        if (familyMatches(id)) unloadCandidates.add(id);
      });
      return;
    }
    const id = String(item?.id || item?.model || "").trim();
    if (familyMatches(id)) unloadCandidates.add(id);
  });

  for (const id of unloadCandidates) {
    await unloadLmStudioModelExact(id, signal, baseUrl);
  }
}

/**
 * Best-effort unload of all currently loaded LM Studio models.
 * Used to prevent instance stacking (`model`, `model:2`, ...) when
 * callers want a clean load cycle.
 *
 * @param {AbortSignal | null | undefined} signal
 * @param {{ baseUrl?: string }} [options]
 * @returns {Promise<string[]>}
 */
async function unloadAllLoadedLmStudioModels(signal: AbortSignal | null | undefined, options: { baseUrl?: string } = {}) {
  const baseUrl = String(options.baseUrl || LM_STUDIO_BASE_URL_DEFAULT).replace(/\/$/, "");
  const discovered = await discoverLmStudioModels(baseUrl, signal);

  const unloadCandidates = new Set<string>();
  discovered.forEach((item) => {
    const loadState = modelLoadStateFromData(item);
    if (!loadState.loaded) return;
    if (Array.isArray(item?.loaded_instances)) {
      item.loaded_instances.forEach((instance) => {
        const id = String(instance?.id || "").trim();
        if (id) unloadCandidates.add(id);
      });
      return;
    }
    const id = String(item?.id || item?.model || "").trim();
    if (id) unloadCandidates.add(id);
  });

  const unloaded: string[] = [];
  for (const modelName of unloadCandidates) {
    await unloadLmStudioModel(modelName, signal, { baseUrl, exactOnly: true });
    unloaded.push(modelName);
  }
  return unloaded;
}

/**
 * Ask LM Studio which of its models can read an image, and which one is
 * already resident.
 *
 * This replaces guessing from a hard-coded list of names: the server knows
 * the answer, reports it as `capabilities.vision` (v1) or `type: "vlm"` (v0),
 * and a model whose weights are already in memory is both the fastest and the
 * cheapest one to ask.
 *
 * @param {string} baseUrl
 * @param {AbortSignal | null | undefined} signal
 * @returns {Promise<{ id: string, loaded: boolean, visionKnown: boolean }[]>}
 */
async function discoverLmStudioVisionModels(baseUrl: string, signal: AbortSignal | null | undefined) {
  const discovered = await discoverLmStudioModels(baseUrl, signal);
  return discovered
    .map((item) => {
      const id = String(item?.id || item?.key || item?.model || "").trim();
      const vision = modelVisionSupportFromData(item);
      return {
        id,
        loaded: modelLoadStateFromData(item).loaded,
        vision: vision.vision,
        visionKnown: vision.known,
      };
    })
    .filter((item) => item.id && (item.vision || !item.visionKnown))
    .map(({ id, loaded, visionKnown }) => ({ id, loaded, visionKnown }));
}

/**
 * Whether a model is known to be unable to read images. Used to skip a
 * candidate before paying to load it, rather than after it fails.
 *
 * @param {string} model
 * @param {string} baseUrl
 * @param {AbortSignal | null | undefined} signal
 * @returns {Promise<boolean>}
 */
async function lmStudioModelRefusesImages(model: string, signal: AbortSignal | null | undefined, baseUrl: string) {
  const id = String(model || "").trim();
  if (!id) return false;
  const discovered = await discoverLmStudioModels(baseUrl, signal);
  const match = discovered.find((item) =>
    sameModelName(String(item?.id || item?.key || item?.model || ""), id));
  if (!match) return false;
  const vision = modelVisionSupportFromData(match);
  return vision.known && !vision.vision;
}

/**
 * Make room for one model by evicting every other resident model.
 *
 * A development machine does not have the memory to hold two vision models at
 * once, and the load path alone will not prevent it: `loadLmStudioAuxModel`
 * unloads only the *same* model's duplicate instances, so walking a candidate
 * list loads a second set of weights beside the first. Measured on this
 * machine: gemma-4-e4b-it (5.2 GB) and qwen3.5-4b-mlx (3.1 GB) both resident
 * after one fallback step.
 *
 * Set AI_SYSTEM6_VISION_KEEP_MODELS=1 on a machine with memory to spare.
 *
 * @param {string} model The model that should be the only one left.
 * @param {AbortSignal | null | undefined} signal
 * @param {{ baseUrl?: string }} [options]
 * @returns {Promise<string[]>} the models evicted
 */
async function evictOtherLmStudioModels(model: string, signal: AbortSignal | null | undefined, options: { baseUrl?: string } = {}) {
  if (process.env.AI_SYSTEM6_VISION_KEEP_MODELS === "1") return [];
  const keep = String(model || "").trim();
  const baseUrl = String(options.baseUrl || LM_STUDIO_BASE_URL_DEFAULT).replace(/\/$/, "");
  const discovered = await discoverLmStudioModels(baseUrl, signal);

  const evicted: string[] = [];
  for (const item of discovered) {
    if (!modelLoadStateFromData(item).loaded) continue;
    const id = String(item?.id || item?.key || item?.model || "").trim();
    if (!id || sameModelName(id, keep)) continue;
    // An embedding model is small and is needed by retrieval; evicting it
    // would cost a reload on the next search for almost no memory back.
    if (modelKindFromData(item, id, "") === "embedding") continue;
    await unloadLmStudioModel(id, signal, { baseUrl, exactOnly: true });
    evicted.push(id);
  }
  return evicted;
}

/**
 * Load an auxiliary LM Studio model (embedding or vision). Used both
 * by the dedicated /api/models/load-embedding route and as a side
 * effect of the chat-model load route. Mirrors `loadLmStudioAuxModel`
 * from root server.js.
 *
 * @param {string | null | undefined} model
 * @param {AbortSignal | null | undefined} signal
 * @param {{ baseUrl?: string, contextLength?: number }} [options]
 *
 */
async function loadLmStudioAuxModel(model: string | null | undefined, signal: AbortSignal | null | undefined, options: { baseUrl?: string, contextLength?: number } = {}) {
  const modelName = String(model || "").trim();
  if (!modelName) return null;
  const baseUrl = String(options.baseUrl || LM_STUDIO_BASE_URL_DEFAULT).replace(/\/$/, "");
  await unloadLmStudioModel(modelName, signal, { baseUrl });
  const url = `${baseUrl}/api/v1/models/load`;
  const payload: { model: string, echo_load_config: boolean, context_length?: number } = {
    model: modelName,
    echo_load_config: true,
  };
  const contextLength = positiveInteger(options.contextLength || 0);
  if (contextLength) payload.context_length = contextLength;
  const { response } = await postJsonWithFallback(url, payload, signal);
  const text = await response.text();
  let data: { detail?: unknown, error?: unknown, raw?: unknown, [key: string]: unknown } = {};
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!response.ok) {
    throw new Error(lmStudioErrorText(data.detail, data.error, text) || `LM Studio returned ${response.status}`);
  }
  return {
    model: loadedModelName(data, modelName),
    raw: data,
  };
}

/**
 * Pick the "loaded model" summary for a normalized model list. When
 * the upstream reports explicit load state, that drives the decision
 * AND updates the cross-route loadedLmStudioModelInfo. When upstream
 * is silent, falls back to whatever model the last load route
 * remembered. Mirrors `loadedModelSummary` from root server.js.
 *
 * @param {import("./lib/lmstudio-models.ts").NormalizedModel[]} models
 * @returns {{
 *   loaded: boolean,
 *   loaded_model: string,
 *   loaded_model_name: string,
 *   loaded_context_length: number,
 *   load_state_known: boolean,
 * }}
 */
function loadedModelSummary(models: readonly ModelSummaryEntry[]) {
  const hasExplicitLoadState = models.some((model) => model.load_state_known);
  const active = models.find((model) => model.loaded && model.kind !== "embedding")
    || models.find((model) => model.loaded);
  const rememberedModel = loadedLmStudioModelInfo?.model;
  const remembered = !hasExplicitLoadState && rememberedModel
    ? models.find((model) =>
        sameModelName(model.id, rememberedModel) ||
        sameModelName(model.name, rememberedModel))
    : null;
  const selected = active || remembered || null;

  if (hasExplicitLoadState) {
    loadedLmStudioModelInfo = selected ? {
      model: selected.id,
      context_length: selected.loaded_context_length || loadedLmStudioModelInfo?.context_length || 8192,
      max_context_length: selected.max_context_length || loadedLmStudioModelInfo?.max_context_length || 0,
    } : null;
  }

  return {
    loaded: !!selected,
    loaded_model: selected?.id || "",
    loaded_model_name: selected?.name || "",
    loaded_context_length: selected?.loaded_context_length || loadedLmStudioModelInfo?.context_length || 0,
    load_state_known: hasExplicitLoadState,
  };
}

/**
 * Probe whether the LM Studio HTTP server is reachable on the
 * configured base URL. Best-effort; returns false on any error.
 * Mirrors `isLmStudioServerOnline` from root server.js.
 *
 * @param {AbortSignal | null | undefined} signal
 * @returns {Promise<boolean>}
 */
async function isLmStudioServerOnline(signal: AbortSignal | null | undefined) {
  try {
    const response = await getTextWithFallback(`${LM_STUDIO_BASE_URL_DEFAULT}/api/v1/models`, signal);
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Poll isLmStudioServerOnline at 1 Hz until it returns true or the
 * timeout elapses. Mirrors `waitForLmStudioServer` from root.
 *
 * @param {AbortSignal | null | undefined} signal
 * @param {number} [timeoutMs]
 * @returns {Promise<boolean>}
 */
async function waitForLmStudioServer(signal: AbortSignal | null | undefined, timeoutMs: number = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await isLmStudioServerOnline(signal)) return true;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return false;
}

/**
 * Ensure the fixed loopback LM Studio server is ready without choosing,
 * loading, or downloading a model. The command and every argument are owned by
 * the application; callers cannot turn this into a general process launcher.
 *
 * @param {AbortSignal | null | undefined} signal
 * @param {{
 *   probe?: (signal: AbortSignal | null | undefined) => Promise<boolean>,
 *   runCommand?: (args: string[], options?: { timeout?: number, signal?: AbortSignal | null }) => Promise<unknown>,
 *   wait?: (signal: AbortSignal | null | undefined, timeoutMs?: number) => Promise<boolean>,
 *   timeoutMs?: number,
 * }} [options]
 * @returns {Promise<{ ready: true, started: boolean, endpoint: string }>}
 */
async function ensureLmStudioServer(signal: AbortSignal | null | undefined, options: { probe?: (signal: AbortSignal | null | undefined) => Promise<boolean>, runCommand?: (args: string[], options?: { timeout?: number, signal?: AbortSignal | null }) => Promise<unknown>, wait?: (signal: AbortSignal | null | undefined, timeoutMs?: number) => Promise<boolean>, timeoutMs?: number, } = {}) {
  const probe = options.probe || isLmStudioServerOnline;
  const runCommand = options.runCommand || runLms;
  const wait = options.wait || waitForLmStudioServer;
  const timeoutMs = Math.min(60000, Math.max(1000, Number(options.timeoutMs) || 30000));
  if (await probe(signal)) {
    return { ready: true, started: false, endpoint: LM_STUDIO_BASE_URL_DEFAULT };
  }

  try {
    await runCommand(
      ["server", "start", "--port", "1234", "--bind", "127.0.0.1"],
      { timeout: 60000, signal }
    );
  } catch (error) {
    // A second launch can win between the first probe and `lms server start`.
    // Treat a now-ready server as success; every other CLI failure remains an
    // error with its original structured diagnostics.
    if (!await probe(signal)) throw error;
    return { ready: true, started: false, endpoint: LM_STUDIO_BASE_URL_DEFAULT };
  }
  if (!await wait(signal, timeoutMs)) {
    const error: Error & { code?: string } = new Error("LM Studio server did not become ready.");
    error.code = "lmstudio_server_offline";
    throw error;
  }
  return { ready: true, started: true, endpoint: LM_STUDIO_BASE_URL_DEFAULT };
}

/**
 * Coarse classification of LM Studio proxy errors into a small set of
 * code strings the client can branch on (server offline, model not
 * loaded, context too long, etc). Empty string for unrecognized
 * shapes. Mirrors `classifyLmStudioProxyError`.
 *
 * @param {string | undefined | null} message
 * @param {number} [status]
 * @returns {string}
 */
function classifyLmStudioProxyError(message: string | undefined | null = "", status: number = 0) {
  const normalized = String(message || "").toLowerCase();
  if (/context length|tokens to keep|too many tokens|prompt.*too long|input.*too long|shorter input|larger context/.test(normalized)) return "lmstudio_context_length";
  if (/econnrefused|connection refused|fetch failed|socket hang up|enotfound|ehostunreach|network/.test(normalized)) return "lmstudio_server_offline";
  if (/timeout|timed out|aborted/.test(normalized)) return "lmstudio_timeout";
  if (/model .*not found|model_not_found|model does not exist|model .*not loaded|no model loaded/.test(normalized)) return "lmstudio_model_not_loaded";
  if (/unexpected token|invalid json|malformed|choices/.test(normalized)) return "lmstudio_bad_response";
  if (status === 404) return "lmstudio_endpoint_missing";
  if ([502, 503, 504].includes(status)) return "lmstudio_server_offline";
  return "";
}

/**
 * Heuristic detector for the "model not loaded" class of LM Studio
 * upstream errors. Looks at the raw error text (or stringified JSON
 * body) plus the HTTP status. Mirrors `lmStudioChatNeedsModelLoad`.
 *
 * @param {unknown} text
 * @param {number} [status]
 * @returns {boolean}
 */
function lmStudioChatNeedsModelLoad(text: unknown = "", status: number = 0) {
  const value = typeof text === "string" ? text : JSON.stringify(text || "");
  if (/no models loaded|model .*not loaded|no model loaded|please load a model/i.test(value)) return true;
  return status === 400 && /model/i.test(value) && /load/i.test(value);
}

/**
 * Remove the load-config fields that should never leak into a chat
 * payload. Mirrors `stripLmStudioLoadFields`.
 *
 * @param [payload]
 *
 */
function stripLmStudioLoadFields(payload: Record<string, unknown> = {}) {
  const nextPayload = { ...payload };
  delete nextPayload.context_length;
  delete nextPayload.max_context_length;
  delete nextPayload.max_context_source;
  delete nextPayload.model_info;
  return nextPayload;
}

/**
 * Resolve the context length to use when autoloading a model in
 * response to a chat request. Caps the requested length at the
 * known/declared maximum. Returns 0 when no length can be inferred.
 * Mirrors `lmStudioAutoloadContext`.
 *
 * @param [payload]
 * @param {string} [model]
 * @returns {number}
 */
function lmStudioAutoloadContext(payload: Record<string, unknown> = {}, model: string = "") {
  const contextLength = positiveInteger(
    payload.context_length || loadedLmStudioModelInfo?.context_length || 0
  );
  if (!contextLength) return 0;
  const maxContext = positiveInteger(
    payload.max_context_length
      || loadedLmStudioModelInfo?.max_context_length
      || knownModelMaxContext(model)
  );
  return maxContext ? Math.min(contextLength, maxContext) : contextLength;
}

/**
 * Discover the chat models LM Studio knows about. Uses the native v1 REST
 * inventory first and retains v0 only as a compatibility fallback for older
 * LM Studio installations.
 * Mirrors `discoverLmStudioChatModels`.
 *
 * @param {string} baseUrl
 * @param {AbortSignal | null | undefined} signal
 * @returns {Promise<import("./lib/lmstudio-models.ts").NormalizedModel[]>}
 */
async function discoverLmStudioChatModels(baseUrl: string, signal: AbortSignal | null | undefined) {
  const root = String(baseUrl || LM_STUDIO_BASE_URL_DEFAULT).replace(/\/$/, "");
  const candidates = [`${root}/api/v1/models`, `${root}/api/v0/models`];
  const errors: string[] = [];
  for (const url of candidates) {
    try {
      const response = await getTextWithFallback(url, signal);
      if (!response.ok) {
        errors.push(`${url} returned ${response.status}`);
        continue;
      }
      const models = normalizeModelList(JSON.parse(response.text))
        .filter((item) => item.kind !== "embedding");
      if (models.length) return models;
      errors.push(`${url} returned no chat models`);
    } catch (error) {
      if ((error as { name?: unknown } | null | undefined)?.name === "AbortError") throw error;
      errors.push(`${url}: ${(error as Error).message}`);
    }
  }
  throw new Error(errors.join("; ") || "No LM Studio chat models found.");
}

/**
 * Pick the best LM Studio chat model to autoload. Prefers a model
 * matching `preferredModel` by name; otherwise sorts by
 * autoLoadModelScore (lower is better). Returns null if discovery
 * returns no models. Mirrors `chooseLmStudioAutoloadModel`.
 *
 * @param {string} baseUrl
 * @param {AbortSignal | null | undefined} signal
 * @param {string} [preferredModel]
 * @returns {Promise<import("./lib/lmstudio-models.ts").NormalizedModel | null>}
 */
async function chooseLmStudioAutoloadModel(baseUrl: string, signal: AbortSignal | null | undefined, preferredModel: string = "") {
  const models = await discoverLmStudioChatModels(baseUrl, signal);
  const preferred = models.find((item) =>
    sameModelName(item.id, preferredModel) || sameModelName(item.name, preferredModel)
  );
  if (preferred) return preferred;
  return models
    .slice()
    .sort((a, b) => autoLoadModelScore(a) - autoLoadModelScore(b))[0] || null;
}

/** What postLocalChatWithModelAutoload answers. */
interface AutoloadChatResult {
  /** The fetch-like upstream response. */
  response: UpstreamResponse;
  /** Whether the request went through the node-http fallback path. */
  fallback: boolean;
  /** Set when the loopback short circuit fired. */
  directLoopback?: boolean;
  /** Original fetch error if any. */
  fetchError?: unknown;
  /** True when this call triggered a model load and retry. */
  autoLoaded: boolean;
  /** Model name as loaded. */
  autoLoadedModel?: string;
  /** Different from the request only when the requested model was unavailable and a fallback was picked. */
  autoSelectedModel?: string;
}

/**
 * POST the chat payload, and if LM Studio responds with a "no model
 * loaded" error, load the requested model (or a sensible fallback)
 * and retry once. Mirrors `postLocalChatWithModelAutoload`.
 *
 * Non-lm-studio providers skip the autoload step and return
 * `{ ...result, autoLoaded: false }`.
 *
 * @param {{ chatUrl: string, payload: unknown, provider: string,
 *           model?: string, signal?: AbortSignal | null,
 *           beforeRequest?: () => void, onRequest?: () => void }} input
 * @returns the AutoloadChatResult above
 */
interface AutoloadChatInput {
  chatUrl: string;
  payload: Record<string, unknown>;
  provider: string;
  model?: string;
  signal?: AbortSignal | null;
  beforeRequest?: () => void;
  onRequest?: () => void;
}

async function postLocalChatWithModelAutoload({ chatUrl, payload, provider, model, signal, beforeRequest, onRequest }: AutoloadChatInput): Promise<AutoloadChatResult> {
  const chatPayload = stripLmStudioLoadFields(payload);
  const post = () => {
    beforeRequest?.();
    return postJsonWithFallback(chatUrl, chatPayload, signal, {}, { onRequest });
  };
  let result = await post();
  if (provider !== "lm-studio") {
    return { ...result, autoLoaded: false };
  }

  let probeText = "";
  try {
    probeText = typeof result.response.clone === "function"
      ? await result.response.clone().text()
      : await result.response.text();
  } catch {
    probeText = "";
  }

  if (!result.response.ok && lmStudioChatNeedsModelLoad(probeText, result.response.status)) {
    const baseUrl = new URL(chatUrl).origin;
    // The payload's model is the id string the route forwarded.
    const requestedModel = (model || payload.model) as string;
    let selectedModel = requestedModel;
    let loaded: { model: string, raw: unknown } | null = null;
    try {
      loaded = await loadLmStudioAuxModel(selectedModel, signal, {
        baseUrl,
        contextLength: lmStudioAutoloadContext(payload, selectedModel),
      });
    } catch (error) {
      if (requestedModel) throw error;
      const fallback = await chooseLmStudioAutoloadModel(baseUrl, signal, requestedModel);
      if (!fallback || sameModelName(fallback.id, requestedModel)) throw error;
      selectedModel = fallback.id;
      loaded = await loadLmStudioAuxModel(selectedModel, signal, {
        baseUrl,
        contextLength: lmStudioAutoloadContext(payload, selectedModel),
      });
    }
    const loadedContext = loadedModelContext(
      loaded?.raw,
      loadedLmStudioModelInfo?.context_length || 0
    );
    loadedLmStudioModelInfo = {
      model: loaded?.model || selectedModel,
      context_length: loadedContext || loadedLmStudioModelInfo?.context_length || 8192,
      max_context_length: loadedLmStudioModelInfo?.max_context_length || 0,
    };
    chatPayload.model = loaded?.model || selectedModel;
    result = await post();
    return {
      ...result,
      autoLoaded: true,
      autoLoadedModel: loaded?.model || selectedModel,
      autoSelectedModel: !sameModelName(selectedModel, requestedModel) ? selectedModel : "",
    };
  }

  return { ...result, autoLoaded: false };
}

export {
  DEFAULT_LM_STUDIO_DOWNLOAD_MODEL,
  calculateModelBudget,
  classifyLmStudioProxyError,
  chooseLmStudioAutoloadModel,
  discoverLmStudioChatModels,
  ensureLmStudioServer,
  estimateModelBudgetTokens,
  getLmStudioBudgetModel,
  getLmStudioSdkClient,
  isLmStudioServerOnline,
  knownModelMaxContext,
  lmStudioAutoloadContext,
  lmStudioChatNeedsModelLoad,
  lmStudioErrorText,
  lmStudioWebSocketBaseUrl,
  loadedModelSummary,
  discoverLmStudioVisionModels,
  evictOtherLmStudioModels,
  lmStudioModelRefusesImages,
  loadLmStudioAuxModel,
  unloadAllLoadedLmStudioModels,
  unloadLmStudioModel,
  postLocalChatWithModelAutoload,
  stripLmStudioLoadFields,
  waitForLmStudioServer,
  getLoadedLmStudioModelInfo,
  setLoadedLmStudioModelInfo,
};
