// @ts-check
import { serviceErrorDetail } from "./strings.ts";

/** The fields of a thrown value this client reads; anything may be thrown. */
type ThrownLike = { name?: unknown; message?: unknown; reason?: unknown; code?: unknown; status?: unknown };

/** An Error this client throws with the HTTP status and a machine code attached. */
type ClientError = Error & { status?: number; code?: string };

/** Which local server the Control Panel names. */
type LocalProvider = "ollama" | "lm-studio";

/** currentConfig's answer. */
type LocalClientConfig = { baseUrl: string; provider: LocalProvider; token: string };

/** A fetch through localModelFetch: RequestInit plus the initial-response deadline. */
type LocalFetchOptions = RequestInit & { responseTimeoutMs?: number };

/** responseTimeoutGuard's answer. */
type ResponseTimeoutGuard = { signal: AbortSignal | null | undefined; readonly timedOut: boolean; clear(): void };

/** An error answer body (JSON from LM Studio, Ollama or the desk's own proxy). */
type LocalErrorBody = { detail?: unknown; error?: { message?: unknown } | null; message?: unknown; code?: unknown };

/** The parts of an Ollama JSON answer the client reads (/api/tags, /api/ps, /api/show). */
type OllamaJson = { models?: unknown; capabilities?: unknown; model_info?: { [key: string]: unknown }; [field: string]: unknown };

/** One model entry of Ollama's /api/tags or /api/ps. */
type OllamaModelEntry = { model?: string; name?: string; context_length?: number; [field: string]: unknown };

/** One model of LM Studio's GET /api/v1/models. */
type LmStudioRawModel = {
  key?: string;
  display_name?: string;
  type?: string;
  max_context_length?: number;
  loaded_instances?: Array<{ id?: string; config?: { context_length?: number } }>;
  capabilities?: { vision?: boolean };
  [field: string]: unknown;
};

/** A model as the desk sees it, from either server. */
type LocalModelInfo = {
  id: string;
  name: string;
  type: "embedding" | "llm";
  loaded: boolean;
  instance_id: string;
  loaded_context_length: number;
  max_context_length: number;
  max_context_source: string;
  vision: boolean;
  raw: { loaded_instances?: unknown; [field: string]: unknown };
};

/** listModels' answer. */
type LocalModelCatalog = {
  provider: LocalProvider;
  autoLoad: boolean;
  transport: string;
  models: LocalModelInfo[];
  chatModels: LocalModelInfo[];
  embeddingModels: LocalModelInfo[];
  loaded: boolean;
  loaded_model: string;
  loaded_context_length: number;
  browserPermission: string;
};

/** listModels' and loadModel's options. */
type LocalModelRequestOptions = { signal?: AbortSignal | null; timeoutMs?: number; contextLength?: number };

/** loadModel's answer. */
type LocalModelLoadAnswer = {
  loaded: boolean;
  autoLoad?: boolean;
  model: string;
  context_length: number;
  max_context_length?: number;
  max_context_source?: string;
  raw?: unknown;
};

/** A part of a message whose content is a list. */
type LocalChatContentPart = { type?: unknown; text?: unknown; [field: string]: unknown };

/** A tool call the model asked for (OpenAI chat shape). */
type LocalChatToolCall = { id?: string; type?: string; function?: { name?: string; arguments?: string } };

/** A chat message as the desk builds it: content is text or a list of parts. */
type LocalChatMessage = { role?: string; content?: unknown; id?: string; tool_call_id?: string; tool_calls?: LocalChatToolCall[]; [field: string]: unknown };

/** A tool the desk offers (OpenAI chat shape). */
type LocalChatTool = { type?: string; function?: { name?: string; description?: string; parameters?: unknown; strict?: unknown } };

/** The chat payload the desk sends (OpenAI chat shape plus the desk's client-only fields). */
export type LocalChatPayload = {
  model?: string;
  messages?: LocalChatMessage[];
  stream?: boolean;
  tools?: unknown;
  tool_choice?: unknown;
  response_format?: unknown;
  context_length?: number;
  max_output_tokens?: number;
  max_tokens?: number;
  ai_system6_enable_thinking?: boolean;
  _lmstudio_previous_response_id?: string;
  _lmstudio_previous_response_api?: string;
  [field: string]: unknown;
};

/** chat's and embed's options. */
export type LocalChatOptions = {
  signal?: AbortSignal | null;
  timeoutMs?: number;
  contextLength?: number;
  autoLoad?: boolean;
  beforeRequest?: (request: { api: string }) => void;
};

/** The sampling fields the native and Responses requests copy from the payload. */
type SamplingFields = { temperature?: number; top_p?: number; top_k?: number; min_p?: number; repeat_penalty?: number };

/** LM Studio's native POST /api/v1/chat request. */
type NativeChatRequest = SamplingFields & {
  model: string;
  input: string | Array<{ type: "text"; content: string }>;
  stream: boolean;
  store: boolean;
  previous_response_id?: string;
  system_prompt?: string;
  context_length?: number;
  max_output_tokens?: number;
  reasoning?: string;
};

/** One input item of the Responses API. */
type ResponsesInputItem =
  | { type: "function_call_output"; call_id: string; output: string }
  | { type?: undefined; role: string; content: string }
  | { type: "function_call"; call_id: string; name: string; arguments: string };

/** A tool in the Responses API shape. */
type ResponsesTool = { type: "function"; name: string; description: string; parameters: unknown; strict?: boolean };

/** LM Studio's POST /v1/responses request. */
type ResponsesRequest = SamplingFields & {
  model: string;
  input: ResponsesInputItem[];
  stream: boolean;
  store: boolean;
  previous_response_id?: string;
  tools?: ResponsesTool[];
  tool_choice?: unknown;
  max_output_tokens?: number;
};

/** The usage stats of a native v1 answer. */
type NativeChatStats = { input_tokens?: unknown; total_output_tokens?: unknown };

/** A native v1 chat answer (JSON body, or the stream's chat.end result). */
type NativeChatBody = { response_id?: unknown; model_instance_id?: unknown; output?: unknown; stats?: NativeChatStats; [field: string]: unknown };

/** One item of a native or Responses `output` list. */
type ModelOutputItem = { type?: unknown; content?: unknown; text?: unknown; call_id?: unknown; id?: unknown; name?: unknown; arguments?: unknown };

/** A Responses API answer (JSON body, or the stream's response.completed response). */
type ResponsesBody = { id?: unknown; model?: unknown; output?: unknown; status?: unknown; usage?: { input_tokens?: unknown; output_tokens?: unknown }; error?: { message?: unknown; code?: unknown }; [field: string]: unknown };

/** A tool call in the OpenAI chat shape the desk reads. */
type ChatToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

/** The OpenAI chat.completion envelope the adapters answer with. */
type ChatCompletionEnvelope = {
  id: string;
  object: "chat.completion";
  model: string;
  choices: [{
    index: number;
    message: { role: "assistant"; content: string | null; tool_calls?: ChatToolCall[] };
    finish_reason: string;
  }];
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number; input_tokens?: number; output_tokens?: number };
  ai_system6_lmstudio_api: string;
  ai_system6_lmstudio_response_id: string;
};

/** One server-sent event of the native v1 chat stream. */
type NativeStreamEvent = { type?: unknown; content?: unknown; error?: { message?: unknown; code?: unknown; type?: unknown }; result?: NativeChatBody };

/** One server-sent event of the Responses stream. */
type ResponsesStreamEvent = { type?: unknown; delta?: unknown; error?: { message?: unknown; code?: unknown }; response?: ResponsesBody };

window.AISystem6LocalLMStudioLoaded = true;
// Browser-side client for local LM Studio and Ollama servers.
//
// Transport: a desk served by its own server on loopback (the local desk and
// the Mac shell) asks that server to reach LM Studio, the way the desk always
// has — server-to-server needs no CORS. A public Web build must talk to the
// visitor's loopback server directly and never fall back to the VPS-local
// proxy routes, because that host's loopback is not the visitor's.

window.AISystem6LocalLMStudio = (() => {
  const DEFAULT_BASE_URL = "http://127.0.0.1:1234";
  const DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  const API_VERSION = "v1";
  const REQUEST_TIMEOUT_MS = 10000;
  // Bounds silence, not total generation time. A healthy streaming server can
  // run for minutes as long as it keeps producing model-load, prompt, or token
  // events; a socket that never returns headers or stops producing bytes must
  // release the desk instead of leaving Busy stuck forever.
  const INFERENCE_TIMEOUT_MS = 45000;
  let connected = false;
  let lastModels: LocalModelInfo[] = [];
  // In-flight LM Studio loads keyed by model id. POST /api/v1/models/load is
  // not idempotent (see loadModel): it always spawns a fresh instance
  // (`model`, `model:2`, `model:3`, ...). Coalescing keeps concurrent callers
  // (parallel embed autoloads, retries) from each stacking a duplicate beside
  // the others.
  const loadModelInFlight = new Map<string, Promise<LocalModelLoadAnswer>>();
  // Models that answered `reasoning: "off"` with "does not expose reasoning
  // configuration". LM Studio's native chat lets each model choose its own
  // reasoning default, and a thinking-by-default model (a 35B-A3B, say)
  // spends the whole output budget thinking and returns an empty message —
  // the "translated nothing after four minutes" report. So every native call
  // asks for "off"; a model that refuses the setting is remembered here and
  // asked plainly from then on.
  const noReasoning = new Set<string>();

  function currentProvider(): LocalProvider {
    const value = (document.getElementById("local-provider") as HTMLSelectElement | null)?.value || "lm-studio";
    return value === "ollama" ? "ollama" : "lm-studio";
  }

  function defaultBaseUrl(provider: string = currentProvider()): string {
    return provider === "ollama" ? DEFAULT_OLLAMA_BASE_URL : DEFAULT_BASE_URL;
  }

  function normalizeBaseUrl(value: string = ""): string {
    const raw = String(value || DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      throw new Error("lmstudio_endpoint_invalid");
    }
    const hostname = parsed.hostname.toLowerCase();
    if (parsed.protocol !== "http:" || !["127.0.0.1", "localhost", "::1", "[::1]"].includes(hostname)) {
      throw new Error("lmstudio_loopback_required");
    }
    if (parsed.username || parsed.password || (parsed.pathname && parsed.pathname !== "/") || parsed.search || parsed.hash) {
      throw new Error("lmstudio_endpoint_invalid");
    }
    return parsed.origin;
  }

  function currentConfig(): LocalClientConfig {
    const provider = currentProvider();
    const endpoint = (document.getElementById("endpoint") as HTMLInputElement | null)?.value || defaultBaseUrl(provider);
    const token = (document.getElementById("local-api-token") as HTMLInputElement | null)?.value?.trim() || "";
    return {
      baseUrl: normalizeBaseUrl(endpoint),
      provider,
      token: provider === "lm-studio" ? token : "",
    };
  }

  function isPublicWebMode() {
    const hostname = String(window.location?.hostname || "").toLowerCase();
    return ["http:", "https:"].includes(window.location?.protocol)
      && !["127.0.0.1", "localhost", "::1", "[::1]"].includes(hostname);
  }

  // Where the desk itself is served from (set by the capabilities probe from
  // the server's own deployment profile). "public" is the VPS/web deployment;
  // "local" and "static" are this Mac.
  function deploymentProfile() {
    return String(document.documentElement?.dataset?.deploymentProfile || "");
  }

  // A desk served by its own loopback server can reach LM Studio from Node,
  // where the browser's CORS and local-network rules do not apply. The public
  // web build must not: its visitor's LM Studio is not this host's.
  function canUseDeskModelServer() {
    if (isPublicWebMode()) return false;
    if (!["http:", "https:"].includes(window.location?.protocol)) return false;
    return deploymentProfile() !== "public";
  }

  // Which transport answered the last request: "server" (the desk's own
  // server) or "direct" (the page to the visitor's loopback). Control Panel
  // reports the true cause from it — CORS and browser permission only apply
  // to a direct request.
  let lastTransport = "direct";

  function isSafariBrowser() {
    const userAgent = String(navigator.userAgent || "");
    const vendor = String(navigator.vendor || "");
    return /AppleWebKit/i.test(userAgent)
      && /Safari/i.test(userAgent)
      && /Apple/i.test(vendor)
      && !/(CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Chromium|Edg|OPR)/i.test(userAgent);
  }

  function isSafariPublicWebUnsupported() {
    return isPublicWebMode() && window.location?.protocol === "https:" && isSafariBrowser();
  }

  async function browserPermissionState(): Promise<string> {
    if (!navigator.permissions?.query) return "unsupported";
    try {
      const status = await navigator.permissions.query({ name: ("local-network-access" as PermissionName) });
      return status?.state || "unsupported";
    } catch {
      return "unsupported";
    }
  }

  function requestHeaders(extra: HeadersInit = {}): Headers {
    const { token } = currentConfig();
    const headers = new Headers(extra);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return headers;
  }

  function requestSignal(signal: AbortSignal | null | undefined, timeoutMs: number = REQUEST_TIMEOUT_MS): AbortSignal | null | undefined {
    const timeout = Number(timeoutMs);
    if (!Number.isFinite(timeout) || timeout <= 0) return signal;
    if (typeof AbortSignal?.timeout === "function") {
      const timeoutSignal = AbortSignal.timeout(timeout);
      if (!signal) return timeoutSignal;
      if (typeof AbortSignal.any === "function") return AbortSignal.any([signal, timeoutSignal]);
    }
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new DOMException("LM Studio request timed out.", "TimeoutError")),
      timeout
    );
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      controller.abort(signal?.reason);
    }, { once: true });
    return controller.signal;
  }

  function responseTimeoutGuard(signal: AbortSignal | null | undefined, timeoutMs: number = INFERENCE_TIMEOUT_MS): ResponseTimeoutGuard {
    const timeout = Number(timeoutMs);
    if (!Number.isFinite(timeout) || timeout <= 0) {
      return { signal, timedOut: false, clear() {} };
    }
    const controller = new AbortController();
    let timedOut = false;
    const abortFromParent = () => controller.abort(signal?.reason);
    if (signal?.aborted) abortFromParent();
    else signal?.addEventListener("abort", abortFromParent, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new DOMException("LM Studio did not begin responding in time.", "TimeoutError"));
    }, timeout);
    return {
      signal: controller.signal,
      get timedOut() {
        return timedOut;
      },
      clear() {
        clearTimeout(timer);
        // Keep the one-shot parent abort bridge alive for the response body.
        // Clearing only the initial-response deadline must not break the Stop
        // button after streaming headers have already arrived.
      },
    };
  }

  function networkError(error: unknown, signal: AbortSignal | null | undefined): unknown {
    const thrown = error as ThrownLike | null | undefined;
    if (thrown?.name === "TimeoutError" || /timed out|timeout/i.test(String(thrown?.message || ""))) {
      return new Error(`lmstudio_timeout: ${thrown?.message || error}`);
    }
    if (thrown?.name === "AbortError") {
      // WebKit reports a timed-out fetch as a plain AbortError; the actual
      // reason lives on the signal. Without this, a server that hangs is
      // silently treated as a user cancellation and no error is shown.
      const reason: ThrownLike | null | undefined = signal?.reason || thrown?.reason;
      if (reason?.name === "TimeoutError" || /timed out|timeout/i.test(String(reason?.message || ""))) {
        return new Error(`lmstudio_timeout: ${reason?.message || "request timed out"}`);
      }
      return error;
    }
    return new Error(`lmstudio_cors_or_offline: ${thrown?.message || error}`);
  }

  function responseWithIdleTimeout(response: Response, timeoutMs: number = INFERENCE_TIMEOUT_MS): Response {
    const timeout = Number(timeoutMs);
    const reader = response?.body?.getReader?.();
    if (!reader || !Number.isFinite(timeout) || timeout <= 0) return response;
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const result = await Promise.race([
            reader.read(),
            new Promise<never>((_, reject) => {
              timer = setTimeout(
                () => reject(new Error("lmstudio_timeout: LM Studio stopped responding.")),
                timeout
              );
            }),
          ]);
          if (result.done) controller.close();
          else controller.enqueue(result.value);
        } catch (error) {
          reader.cancel(error).catch(() => {});
          controller.error(error);
        } finally {
          clearTimeout(timer);
        }
      },
      cancel(reason) {
        return reader.cancel(reason);
      },
    });
    return new Response(stream, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  }

  function errorDetail(data: LocalErrorBody | string | null, fallback: string = ""): unknown {
    if (!data) return fallback;
    if (typeof data === "string") return data || fallback;
    return data.detail || data.error?.message || data.error || data.message || fallback;
  }

  const DESK_MODEL_ROUTE = "/api/local-model";
  const DESK_MODEL_MARKER = "x-ai-system6-local-model";

  function deskModelUrl(path: string, config: LocalClientConfig): string {
    const url = new URL(DESK_MODEL_ROUTE, window.location.origin);
    url.searchParams.set("path", path);
    url.searchParams.set("provider", config.provider);
    url.searchParams.set("endpoint", config.baseUrl);
    return url.toString();
  }

  // Ask the desk's own server for the same upstream path. Returns null when
  // this page cannot use that server (public web, or a plain static server
  // wrapping the build): the caller then sends the loopback request itself.
  async function deskModelFetch(path: string, config: LocalClientConfig, fetchOptions: RequestInit, signal: AbortSignal | null | undefined): Promise<Response | null> {
    if (!canUseDeskModelServer()) return null;
    const options: RequestInit = {
      method: fetchOptions.method || "GET",
      signal,
      cache: fetchOptions.cache || "no-store",
      credentials: "same-origin",
      referrerPolicy: "same-origin",
      headers: fetchOptions.headers,
    };
    if (fetchOptions.body !== undefined) options.body = fetchOptions.body;
    let response;
    try {
      response = await window.AISystem6ApiOrigin.fetch(deskModelUrl(path, config), (options as RequestInit));
    } catch {
      // The page's own server is no longer answering; a direct request is the
      // only remaining transport (and reports its own failure if it fails).
      return null;
    }
    if (response.status === 404 && !response.headers.get(DESK_MODEL_MARKER)) {
      // A static file server has no /api/local-model route. That is not
      // LM Studio answering 404: the proxy marks every answer it forwards.
      return null;
    }
    return response;
  }

  async function localModelFetch(path: string, options: LocalFetchOptions = {}): Promise<Response> {
    const config = currentConfig();
    const { responseTimeoutMs = 0, ...fetchOptions } = options;
    const guard = responseTimeoutGuard(fetchOptions.signal, responseTimeoutMs);
    const headers = requestHeaders(fetchOptions.headers);
    try {
      // The public web build goes straight to the loopback fetch below without
      // yielding first: a caller that aborts between the two would otherwise
      // register its listener on an already-aborted signal.
      const proxied = canUseDeskModelServer()
        ? await deskModelFetch(path, config, { ...fetchOptions, headers }, guard.signal)
        : null;
      if (proxied) {
        lastTransport = "server";
        return proxied;
      }
      lastTransport = "direct";
      const requestOptions: RequestInit & { targetAddressSpace?: string } = {
        ...fetchOptions,
        signal: guard.signal,
        mode: "cors",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        headers,
      };
      // Chromium's Local Network Access flow needs this hint. WebKit rejects
      // the non-standard option in affected Safari versions, including on the
      // HTTP local entry where the request itself is otherwise allowed.
      if (!isSafariBrowser()) requestOptions.targetAddressSpace = "loopback";
      return await fetch(`${config.baseUrl}${path}`, requestOptions);
    } catch (error) {
      if (guard.timedOut) throw networkError(error, guard.signal);
      throw error;
    } finally {
      guard.clear();
    }
  }

  async function readErrorResponse(response: Response, provider: string = currentProvider()): Promise<never> {
    const text = await response.text().catch(() => "");
    let data: LocalErrorBody | null = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    // This module also runs outside the app bundle (its own test harness), so
    // the shared body-is-not-a-message rule is used when it is present.
    const fallback = typeof serviceErrorDetail === "function"
      ? serviceErrorDetail(response.status, text)
      : (text || response.statusText || `HTTP ${response.status}`);
    const detail = String(errorDetail(data, fallback)).slice(0, 1200);
    if (response.status === 401 || response.status === 403) {
      throw new Error(`lmstudio_auth_failed: ${detail}`);
    }
    if (provider === "ollama" && response.status === 404) {
      throw new Error(`ollama_api_incompatible: ${detail}`);
    }
    if (provider === "lm-studio" && response.status === 404) {
      throw new Error(`lmstudio_v1_required: ${detail}`);
    }
    // The desk's own server names the two causes only it can see: it could not
    // open the upstream connection (LM Studio is not running), or the page
    // asked for a path it will not forward. Those are facts about this Mac,
    // not browser CORS, so they keep their own code.
    const transportCode = String(data?.code || "");
    const code = ["lmstudio_unreachable", "ollama_unreachable", "local_model_path_not_allowed"].includes(transportCode)
      ? transportCode
      : classifyError(detail, response.status, provider);
    const error: ClientError = new Error(`${code}: ${detail}`);
    error.status = response.status;
    error.code = String(data?.code || (response.status === 402 ? "cloud_insufficient_balance" : ""));
    throw error;
  }

  function ollamaContextLength(modelInfo: { [key: string]: unknown } = {}): number {
    return Object.entries(modelInfo).reduce((largest, [key, value]) => {
      if (!/\.context_length$/.test(key)) return largest;
      const length = Number(value || 0);
      return Number.isFinite(length) ? Math.max(largest, length) : largest;
    }, 0);
  }

  function normalizedOllamaModel(model: OllamaModelEntry = {}, detail: OllamaJson = {}, running: OllamaModelEntry | null = null): LocalModelInfo {
    const id = String(model.model || model.name || "");
    const capabilities = Array.isArray(detail.capabilities) ? detail.capabilities : [];
    const embedding = capabilities.includes("embedding")
      || (!capabilities.includes("completion") && /(^|[-_:])(embed|embedding)|all-minilm|bge-|e5-/i.test(id));
    return {
      id,
      name: String(model.name || id),
      type: embedding ? "embedding" : "llm",
      loaded: !!running,
      instance_id: running ? id : "",
      loaded_context_length: Number(running?.context_length || 0),
      max_context_length: ollamaContextLength(detail.model_info),
      max_context_source: "ollama-show",
      vision: capabilities.includes("vision"),
      raw: { ...model, detail, running },
    };
  }

  async function fetchOllamaJson(path: string, options: LocalFetchOptions = {}): Promise<OllamaJson> {
    const response = await localModelFetch(path, options);
    if (!response.ok) await readErrorResponse(response, "ollama");
    return response.json().catch(() => {
      throw new Error(`ollama_bad_response: ${path} did not return JSON`);
    });
  }

  async function listOllamaModels(options: LocalModelRequestOptions = {}): Promise<LocalModelCatalog> {
    const signal = requestSignal(options.signal, options.timeoutMs);
    const tags = await fetchOllamaJson("/api/tags", {
      method: "GET",
      signal,
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!Array.isArray(tags.models)) throw new Error("ollama_api_incompatible: /api/tags response is incompatible");
    const runningData = await fetchOllamaJson("/api/ps", {
      method: "GET",
      signal,
      cache: "no-store",
      headers: { Accept: "application/json" },
    }).catch((): OllamaJson => ({ models: [] }));
    const runningModels = Array.isArray(runningData.models) ? runningData.models : [];
    const details = await Promise.all(tags.models.map((model: OllamaModelEntry) => fetchOllamaJson("/api/show", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ model: model.model || model.name }),
    }).catch((): OllamaJson => ({}))));
    lastModels = tags.models.map((model: OllamaModelEntry, index: number) => {
      const id = String(model.model || model.name || "");
      const running = runningModels.find((item: OllamaModelEntry) => String(item.model || item.name || "") === id) || null;
      return normalizedOllamaModel(model, details[index], running);
    }).filter((model: LocalModelInfo) => model.id);
    connected = true;
    const chatModels = lastModels.filter((model: LocalModelInfo) => model.type === "llm");
    const embeddingModels = lastModels.filter((model: LocalModelInfo) => model.type === "embedding");
    const loadedChat = chatModels.find((model: LocalModelInfo) => model.loaded);
    return {
      provider: "ollama",
      autoLoad: true,
      transport: lastTransport,
      models: lastModels,
      chatModels,
      embeddingModels,
      loaded: !!loadedChat,
      loaded_model: loadedChat?.id || "",
      loaded_context_length: loadedChat?.loaded_context_length || 0,
      browserPermission: lastTransport === "server" ? "server" : await browserPermissionState(),
    };
  }

  function normalizedModel(model: LmStudioRawModel = {}): LocalModelInfo {
    const instances = Array.isArray(model.loaded_instances) ? model.loaded_instances : [];
    const loaded = instances.length > 0;
    const firstInstance = instances[0] || {};
    const type = model.type === "embedding" ? "embedding" : "llm";
    return {
      id: String(model.key || ""),
      name: String(model.display_name || model.key || ""),
      type,
      loaded,
      instance_id: String(firstInstance.id || ""),
      loaded_context_length: Number(firstInstance.config?.context_length || 0),
      max_context_length: Number(model.max_context_length || 0),
      max_context_source: "lmstudio-v1",
      vision: !!model.capabilities?.vision,
      raw: model,
    };
  }

  async function listModels(options: LocalModelRequestOptions = {}): Promise<LocalModelCatalog> {
    if (isSafariPublicWebUnsupported()) {
      connected = false;
      throw new Error("lmstudio_safari_unsupported");
    }
    const { provider } = currentConfig();
    let response;
    let signal;
    try {
      if (provider === "ollama") return await listOllamaModels(options);
      signal = requestSignal(options.signal, options.timeoutMs);
      response = await localModelFetch("/api/v1/models", {
        method: "GET",
        signal,
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
    } catch (error) {
      connected = false;
      // A request the desk's own server made never met the browser's local
      // network permission; reporting it here would name a cause that did not
      // occur (the observed "browser blocked loopback access" on a CORS-off
      // server). Only a direct page request can be blocked that way.
      if (lastTransport !== "server" && await browserPermissionState() === "denied") {
        throw new Error("lmstudio_browser_permission_denied");
      }
      if (provider === "ollama") {
        throw new Error(`ollama_cors_or_offline: ${(error as ThrownLike | null | undefined)?.message || error}`);
      }
      throw networkError(error, signal);
    }
    if (!response.ok) {
      connected = false;
      await readErrorResponse(response);
    }
    const data = await response.json().catch(() => {
      throw new Error("lmstudio_bad_response: /api/v1/models did not return JSON");
    });
    if (!Array.isArray(data.models)) {
      connected = false;
      throw new Error("lmstudio_v1_required: /api/v1/models response is incompatible");
    }
    connected = true;
    lastModels = data.models.map(normalizedModel).filter((model: LocalModelInfo) => model.id);
    return {
      provider: "lm-studio",
      autoLoad: false,
      transport: lastTransport,
      models: lastModels,
      chatModels: lastModels.filter((model: LocalModelInfo) => model.type === "llm"),
      embeddingModels: lastModels.filter((model: LocalModelInfo) => model.type === "embedding"),
      loaded: lastModels.some((model: LocalModelInfo) => model.type === "llm" && model.loaded),
      loaded_model: lastModels.find((model: LocalModelInfo) => model.type === "llm" && model.loaded)?.id || "",
      loaded_context_length: lastModels.find((model: LocalModelInfo) => model.type === "llm" && model.loaded)?.loaded_context_length || 0,
      browserPermission: lastTransport === "server" ? "server" : await browserPermissionState(),
    };
  }

  async function unloadInstance(instanceId: string, signal: AbortSignal | null | undefined): Promise<unknown> {
    if (currentProvider() === "ollama") return null;
    const id = String(instanceId || "").trim();
    if (!id) return null;
    const response = await localModelFetch("/api/v1/models/unload", {
      method: "POST",
      signal: requestSignal(signal, 60000),
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ instance_id: id }),
    });
    if (!response.ok) await readErrorResponse(response);
    return response.json().catch(() => ({ instance_id: id }));
  }

  /**
   * Unload every live instance that belongs to `model` — the base id and any
   * `:2`, `:3`, ... siblings LM Studio reports under `loaded_instances`.
   *
   * LM Studio's `/api/v1/models/load` never reuses a resident instance, so a
   * load without this pre-pass stacks duplicates (`model:2`, `model:3`, ...);
   * the server-side `loadLmStudioAuxModel` already does this before loading.
   *
   */
  async function unloadModelFamily(model: string, signal: AbortSignal|null|undefined): Promise<void> {
    const family = String(model || "").trim();
    if (!family) return;
    const catalog = await listModels({ signal });
    const ids = new Set<string>();
    for (const entry of catalog.models) {
      const rawInstances = Array.isArray(entry.raw?.loaded_instances)
        ? entry.raw.loaded_instances
        : [];
      for (const instance of rawInstances) {
        const id = String(instance?.id || "").trim();
        if (id === family || id.startsWith(`${family}:`)) ids.add(id);
      }
      const instanceId = String(entry.loaded ? entry.instance_id || "" : "").trim();
      if (instanceId === family || instanceId.startsWith(`${family}:`)) ids.add(instanceId);
    }
    for (const id of ids) {
      await unloadInstance(id, signal);
    }
  }

  async function loadModel(model: string, options: LocalModelRequestOptions = {}): Promise<LocalModelLoadAnswer> {
    const modelId = String(model || "").trim();
    if (!modelId) throw new Error("lmstudio_model_missing");
    if (currentProvider() === "ollama") {
      const catalog = lastModels.length ? lastModels : (await listModels(options)).models;
      if (!catalog.some((item: LocalModelInfo) => item.id === modelId || item.name === modelId)) {
        throw new Error(`ollama_model_missing: ${modelId}`);
      }
      return { loaded: false, autoLoad: true, model: modelId, context_length: 0 };
    }
    // Coalesce concurrent loads for the same model id so a burst of callers
    // (e.g. the embed autoload firing for several chunks at once) shares one
    // load instead of spawning `model:2`, `model:3`, ... beside each other.
    const inFlight = loadModelInFlight.get(modelId);
    if (inFlight) return inFlight;
    const pending = (async (): Promise<LocalModelLoadAnswer> => {
      // LM Studio's load endpoint is not idempotent, so clear this model's
      // existing instances first. This is what the server's
      // loadLmStudioAuxModel does and is why it never produces duplicates.
      await unloadModelFamily(modelId, options.signal);
      const payload: { model: string; context_length?: number } = { model: modelId };
      const contextLength = Number(options.contextLength || 0);
      if (Number.isFinite(contextLength) && contextLength > 0) payload.context_length = Math.round(contextLength);
      const response = await localModelFetch("/api/v1/models/load", {
        method: "POST",
        signal: requestSignal(options.signal, options.timeoutMs || 120000),
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) await readErrorResponse(response);
      const data = await response.json().catch(() => ({}));
      const refreshed = await listModels({ signal: options.signal });
      const loaded = refreshed.models.find((item: LocalModelInfo) => item.id === modelId && item.loaded)
        || refreshed.models.find((item: LocalModelInfo) => item.loaded && item.name === modelId)
        || null;
      return {
        loaded: true,
        model: loaded?.id || data.model || modelId,
        context_length: loaded?.loaded_context_length || contextLength || 0,
        max_context_length: loaded?.max_context_length || 0,
        max_context_source: "lmstudio-v1",
        raw: data,
      };
    })();
    loadModelInFlight.set(modelId, pending);
    try {
      return await pending;
    } finally {
      loadModelInFlight.delete(modelId);
    }
  }

  // A message's content may be a plain string, or a list of parts: the desk
  // builds captions, summaries and vision turns that way. The native v1
  // endpoint takes text, so a text-only part list is flattened; String(parts)
  // used to send "[object Object]" as the whole prompt. An image part cannot be
  // flattened without changing what the writer attached, so that turn stays on
  // the OpenAI-compatible endpoint, which takes the parts unchanged.
  function messageHasImageContent(content: unknown): boolean {
    return Array.isArray(content) && content.some((part: LocalChatContentPart | null | undefined) => {
      const type = String(part?.type || "");
      return type === "image_url" || type === "image" || type === "input_image";
    });
  }

  function messageTextContent(content: unknown): string {
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return "";
    return content
      .filter((part: LocalChatContentPart | null | undefined): part is LocalChatContentPart & { text: string } => part?.type === "text" && typeof part?.text === "string")
      .map((part: LocalChatContentPart & { text: string }) => part.text)
      .join("\n");
  }

  function stripClientOnlyFields(payload: LocalChatPayload = {}): LocalChatPayload {
    const next = { ...payload };
    [
      "_lmstudio_previous_response_id",
      "_lmstudio_previous_response_api",
      "_local_provider",
      "_local_endpoint",
      "_local_model",
      "context_length",
      "max_context_length",
      "max_context_source",
      "model_info",
      "ai_system6_task_kind",
      "ai_system6_enable_thinking",
      "ai_system6_max_repair_calls",
      "ai_system6_max_followup_calls",
    ].forEach((key: string) => delete next[key]);
    return next;
  }

  function nativeV1ChatRequest(payload: LocalChatPayload = {}, options: LocalChatOptions = {}): NativeChatRequest | null {
    if (currentProvider() !== "lm-studio") return null;
    if (payload.tools || payload.tool_choice || payload.response_format) return null;

    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    // An attached image is a part the native text input cannot carry; the
    // compatible endpoint receives the same parts unchanged.
    if (messages.some((message: LocalChatMessage) => messageHasImageContent(message?.content))) return null;
    const previousResponseId = String(payload._lmstudio_previous_response_id || "").trim();
    const previousResponseApi = String(payload._lmstudio_previous_response_api || "").trim();
    if (previousResponseId && previousResponseApi && previousResponseApi !== "lmstudio-native-v1") return null;
    const unsupportedHistory = messages.some((message: LocalChatMessage) => !["system", "user"].includes(String(message?.role || "")));
    if (unsupportedHistory && !previousResponseId) return null;

    const userMessages = messages.filter((message: LocalChatMessage) => message?.role === "user");
    const inputMessages = previousResponseId ? userMessages.slice(-1) : userMessages;
    if (!inputMessages.length) return null;

    const request: NativeChatRequest = {
      model: String(payload.model || "").trim(),
      input: inputMessages.length === 1
        ? messageTextContent(inputMessages[0]?.content)
        : inputMessages
          .map((message: LocalChatMessage) => ({ type: "text" as const, content: messageTextContent(message.content) }))
          .filter((item: { type: "text"; content: string }) => item.content.trim()),
      stream: payload.stream === true,
      store: true,
    };
    if (Array.isArray(request.input) && !request.input.length) return null;
    if (!request.model || (typeof request.input === "string" && !request.input.trim())) return null;

    if (previousResponseId) {
      request.previous_response_id = previousResponseId;
    } else {
      const systemPrompt = messages
        .filter((message: LocalChatMessage) => message?.role === "system")
        .map((message: LocalChatMessage) => messageTextContent(message.content).trim())
        .filter(Boolean)
        .join("\n\n");
      if (systemPrompt) request.system_prompt = systemPrompt;
    }

    // An instance LM Studio already holds is addressed at its own loaded
    // length; any other length reads as a different instance ("Model does
    // not exist." or a second `model:2`). Changing it is the Load button's job.
    const loadedInstance = lastModels.find((model: LocalModelInfo) => model.loaded && model.id === request.model);
    const contextLength = Number(loadedInstance?.loaded_context_length || options.contextLength || payload.context_length || 0);
    if (Number.isFinite(contextLength) && contextLength > 0) request.context_length = Math.round(contextLength);
    (["temperature", "top_p", "top_k", "min_p", "repeat_penalty"] as const).forEach((key: keyof SamplingFields) => {
      const value = Number(payload[key]);
      if (Number.isFinite(value)) request[key] = value;
    });
    const maxOutputTokens = Number(payload.max_output_tokens || payload.max_tokens || 0);
    if (Number.isFinite(maxOutputTokens) && maxOutputTokens > 0) {
      request.max_output_tokens = Math.round(maxOutputTokens);
    }
    if (payload.ai_system6_enable_thinking !== true && !noReasoning.has(request.model)) request.reasoning = "off";
    return request;
  }

  function nativeV1Usage(stats: NativeChatStats = {}): { prompt_tokens: number; completion_tokens: number; total_tokens: number } {
    const promptTokens = Number(stats.input_tokens || 0);
    const completionTokens = Number(stats.total_output_tokens || 0);
    return {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    };
  }

  function nativeV1MessageText(data: NativeChatBody = {}): string {
    return (Array.isArray(data.output) ? data.output : [])
      .filter((item: ModelOutputItem | null | undefined) => item?.type === "message")
      .map((item: ModelOutputItem) => String(item.content || ""))
      .join("");
  }

  function openAiChatEnvelope(data: NativeChatBody = {}, content: string = nativeV1MessageText(data)): ChatCompletionEnvelope {
    return {
      id: String(data.response_id || ""),
      object: "chat.completion",
      model: String(data.model_instance_id || ""),
      choices: [{
        index: 0,
        message: { role: "assistant", content },
        finish_reason: "stop",
      }],
      usage: nativeV1Usage(data.stats),
      ai_system6_lmstudio_api: "lmstudio-native-v1",
      ai_system6_lmstudio_response_id: String(data.response_id || ""),
    };
  }

  function responsesV1InputItems(messages: LocalChatMessage[] = []): ResponsesInputItem[] {
    const items: ResponsesInputItem[] = [];
    messages.forEach((message: LocalChatMessage) => {
      const role = String(message?.role || "");
      if (role === "tool") {
        items.push({
          type: "function_call_output",
          call_id: String(message.tool_call_id || message.id || ""),
          output: String(message.content || ""),
        });
        return;
      }
      const content = messageTextContent(message?.content);
      if (content && ["system", "user", "assistant"].includes(role)) {
        items.push({ role, content });
      }
      if (role === "assistant" && Array.isArray(message.tool_calls)) {
        message.tool_calls.forEach((call: LocalChatToolCall) => {
          items.push({
            type: "function_call",
            call_id: String(call?.id || ""),
            name: String(call?.function?.name || ""),
            arguments: String(call?.function?.arguments || "{}"),
          });
        });
      }
    });
    return items.filter((item: ResponsesInputItem) => item.type !== "function_call_output" || item.call_id);
  }

  function responsesV1Tools(tools: unknown = []): ResponsesTool[] {
    return (Array.isArray(tools) ? tools : []).map((tool: LocalChatTool | null | undefined): ResponsesTool | null => {
      if (tool?.type !== "function" || !tool.function?.name) return null;
      return {
        type: "function",
        name: String(tool.function.name),
        description: String(tool.function.description || ""),
        parameters: tool.function.parameters || { type: "object", properties: {} },
        ...(typeof tool.function.strict === "boolean" ? { strict: tool.function.strict } : {}),
      };
    }).filter((tool): tool is ResponsesTool => Boolean(tool));
  }

  function responsesV1Request(payload: LocalChatPayload = {}, options: LocalChatOptions = {}, forceFresh: boolean = false): ResponsesRequest | null {
    if (currentProvider() !== "lm-studio" || payload.response_format) return null;
    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    // An image part has no Responses-API shape here; the compatible endpoint
    // receives the same parts unchanged.
    if (messages.some((message: LocalChatMessage) => messageHasImageContent(message?.content))) return null;
    const model = String(payload.model || "").trim();
    if (!model || !messages.length) return null;
    const previousResponseId = forceFresh ? "" : String(payload._lmstudio_previous_response_id || "").trim();
    const previousResponseApi = String(payload._lmstudio_previous_response_api || "").trim();
    const canContinue = previousResponseId && previousResponseApi === "lmstudio-responses-v1";
    // With previous_response_id, LM Studio already owns every item through
    // the preceding response. Only return outputs for the most recent tool
    // calls; replaying older outputs on round three can duplicate a call_id
    // that is already committed in the server-side response chain.
    const latestAssistantIndex = messages.findLastIndex((message: LocalChatMessage) => message?.role === "assistant");
    const toolOutputs = messages
      .slice(latestAssistantIndex + 1)
      .filter((message: LocalChatMessage) => message?.role === "tool");
    const latestUser = [...messages].reverse().find((message: LocalChatMessage) => message?.role === "user");
    const input = canContinue
      ? (toolOutputs.length ? responsesV1InputItems(toolOutputs) : latestUser ? [{ role: "user", content: String(latestUser.content || "") }] : [])
      : responsesV1InputItems(messages);
    if (!input.length) return null;
    const request: ResponsesRequest = { model, input, stream: payload.stream === true, store: true };
    if (canContinue) request.previous_response_id = previousResponseId;
    const tools = responsesV1Tools(payload.tools);
    if (tools.length) {
      request.tools = tools;
      if (payload.tool_choice) request.tool_choice = payload.tool_choice;
    }
    (["temperature", "top_p"] as const).forEach((key: "temperature" | "top_p") => {
      const value = Number(payload[key]);
      if (Number.isFinite(value)) request[key] = value;
    });
    const maxOutputTokens = Number(payload.max_output_tokens || payload.max_tokens || 0);
    if (Number.isFinite(maxOutputTokens) && maxOutputTokens > 0) request.max_output_tokens = Math.round(maxOutputTokens);
    return request;
  }

  function responsesV1Message(data: ResponsesBody = {}): { content: string; toolCalls: ChatToolCall[] } {
    const output = Array.isArray(data.output) ? data.output : [];
    const content = output
      .filter((item: ModelOutputItem | null | undefined) => item?.type === "message")
      .flatMap((item: ModelOutputItem) => Array.isArray(item.content) ? item.content : [])
      .filter((item: ModelOutputItem | null | undefined) => ["output_text", "text"].includes(String(item?.type || "")))
      .map((item: ModelOutputItem) => String(item.text || item.content || ""))
      .join("");
    const toolCalls = output
      .filter((item: ModelOutputItem | null | undefined) => item?.type === "function_call")
      .map((item: ModelOutputItem): ChatToolCall => ({
        id: String(item.call_id || item.id || ""),
        type: "function",
        function: {
          name: String(item.name || ""),
          arguments: typeof item.arguments === "string" ? item.arguments : JSON.stringify(item.arguments || {}),
        },
      }));
    return { content, toolCalls };
  }

  function openAiResponsesEnvelope(data: ResponsesBody = {}): ChatCompletionEnvelope {
    const { content, toolCalls } = responsesV1Message(data);
    const inputTokens = Number(data?.usage?.input_tokens || 0);
    const outputTokens = Number(data?.usage?.output_tokens || 0);
    return {
      id: String(data.id || ""),
      object: "chat.completion",
      model: String(data.model || ""),
      choices: [{
        index: 0,
        message: {
          role: "assistant",
          content: content || null,
          ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
        },
        finish_reason: toolCalls.length ? "tool_calls" : data.status === "incomplete" ? "length" : "stop",
      }],
      usage: { input_tokens: inputTokens, output_tokens: outputTokens, prompt_tokens: inputTokens, completion_tokens: outputTokens, total_tokens: inputTokens + outputTokens },
      ai_system6_lmstudio_api: "lmstudio-responses-v1",
      ai_system6_lmstudio_response_id: String(data.id || ""),
    };
  }

  async function adaptResponsesV1JsonResponse(response: Response): Promise<Response> {
    const data = await response.json().catch(() => null);
    if (!data || typeof data !== "object") throw new Error("lmstudio_bad_response: /v1/responses did not return JSON");
    return new Response(JSON.stringify(openAiResponsesEnvelope(data)), {
      status: response.status,
      statusText: response.statusText,
      headers: { "Content-Type": "application/json" },
    });
  }

  async function adaptNativeV1JsonResponse(response: Response): Promise<Response> {
    const data = await response.json().catch(() => null);
    if (!data || typeof data !== "object") {
      throw new Error("lmstudio_bad_response: /api/v1/chat did not return JSON");
    }
    return new Response(JSON.stringify(openAiChatEnvelope(data)), {
      status: response.status,
      statusText: response.statusText,
      headers: { "Content-Type": "application/json" },
    });
  }

  function openAiStreamFrame(content: string = "", finishReason: string | null = null, usage: object | null = null, responseId: string = "", responseApi: string = "lmstudio-native-v1", toolCalls: ChatToolCall[] = []): string {
    // Tool calls have to ride the stream too. This adapter used to emit only
    // text, so a streamed Responses turn could report finish_reason
    // "tool_calls" while carrying no calls at all, and the loop would read the
    // turn as a finished reply that had quietly skipped the tool.
    const calls = Array.isArray(toolCalls) ? toolCalls : [];
    const delta = {
      ...(content ? { content } : {}),
      ...(calls.length ? { tool_calls: calls.map((call: ChatToolCall, index: number) => ({ index, ...call })) } : {}),
    };
    return `data: ${JSON.stringify({
      object: "chat.completion.chunk",
      choices: [{ index: 0, delta, finish_reason: finishReason }],
      ...(usage ? { usage } : {}),
      ...(responseId ? { ai_system6_lmstudio_response_id: responseId } : {}),
      ai_system6_lmstudio_api: responseApi,
    })}\n\n`;
  }

  function adaptNativeV1StreamResponse(response: Response): Response | Promise<Response> {
    const reader = response.body?.getReader?.();
    if (!reader) return adaptNativeV1JsonResponse(response);
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let buffer = "";
    let emittedContent = "";
    let ended = false;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const emitEvent = (eventText: string) => {
          const lines = String(eventText || "").split(/\r?\n/);
          const eventName = String(lines.find((line: string) => line.startsWith("event:")) || "").slice(6).trim();
          const raw = lines
            .filter((line: string) => line.startsWith("data:"))
            .map((line: string) => line.slice(5).trimStart())
            .join("\n");
          if (!raw) return;
          let data: NativeStreamEvent;
          try { data = JSON.parse(raw.trim()); } catch { return; }
          const type = String(data?.type || eventName || "");
          if (type === "message.delta") {
            const content = String(data.content || "");
            emittedContent += content;
            if (content) controller.enqueue(encoder.encode(openAiStreamFrame(content)));
            return;
          }
          if (type === "error") {
            const error: ClientError = new Error(String(data?.error?.message || "LM Studio native v1 stream failed."));
            error.code = String(data?.error?.code || data?.error?.type || "");
            controller.error(error);
            ended = true;
            return;
          }
          if (type !== "chat.end") return;
          const result = data.result || {};
          const fullContent = nativeV1MessageText(result);
          const remainder = fullContent.startsWith(emittedContent)
            ? fullContent.slice(emittedContent.length)
            : emittedContent ? "" : fullContent;
          if (remainder) {
            emittedContent += remainder;
            controller.enqueue(encoder.encode(openAiStreamFrame(remainder)));
          }
          controller.enqueue(encoder.encode(openAiStreamFrame(
            "",
            "stop",
            nativeV1Usage(result.stats),
            String(result.response_id || "")
          )));
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
          ended = true;
        };

        try {
          while (!ended) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const events = buffer.split(/\n\n|\r\n\r\n/);
            buffer = events.pop() || "";
            events.forEach((eventText: string) => {
              if (!ended) emitEvent(eventText);
            });
          }
          buffer += decoder.decode();
          if (!ended && buffer.trim()) emitEvent(buffer);
          if (!ended) controller.close();
        } catch (error) {
          if (!ended) controller.error(error);
        }
      },
      cancel(reason) {
        return reader.cancel(reason);
      },
    });
    return new Response(stream, {
      status: response.status,
      statusText: response.statusText,
      headers: { "Content-Type": "text/event-stream" },
    });
  }

  function adaptResponsesV1StreamResponse(response: Response): Response | Promise<Response> {
    const reader = response.body?.getReader?.();
    if (!reader) return adaptResponsesV1JsonResponse(response);
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let buffer = "";
    let emittedContent = "";
    let ended = false;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const emitEvent = (eventText: string) => {
          const raw = String(eventText || "").split(/\r?\n/).find((line: string) => line.startsWith("data:"));
          if (!raw) return;
          let data: ResponsesStreamEvent;
          try { data = JSON.parse(raw.slice(5).trim()); } catch { return; }
          const type = String(data?.type || "");
          if (type === "response.output_text.delta") {
            const content = String(data.delta || "");
            emittedContent += content;
            if (content) controller.enqueue(encoder.encode(openAiStreamFrame(content)));
            return;
          }
          if (["error", "response.failed"].includes(type)) {
            const error: ClientError = new Error(String(data?.error?.message || data?.response?.error?.message || "LM Studio Responses stream failed."));
            error.code = String(data?.error?.code || data?.response?.error?.code || "");
            controller.error(error);
            ended = true;
            return;
          }
          if (type !== "response.completed") return;
          const result = data.response || {};
          const fullContent = responsesV1Message(result).content;
          const remainder = fullContent.startsWith(emittedContent)
            ? fullContent.slice(emittedContent.length)
            : emittedContent ? "" : fullContent;
          if (remainder) {
            emittedContent += remainder;
            controller.enqueue(encoder.encode(openAiStreamFrame(remainder)));
          }
          const envelope = openAiResponsesEnvelope(result);
          controller.enqueue(encoder.encode(openAiStreamFrame(
            "",
            envelope.choices[0].finish_reason,
            envelope.usage,
            envelope.ai_system6_lmstudio_response_id,
            "lmstudio-responses-v1",
            envelope.choices[0].message.tool_calls || []
          )));
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
          ended = true;
        };

        try {
          while (!ended) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const events = buffer.split(/\n\n|\r\n\r\n/);
            buffer = events.pop() || "";
            events.forEach((eventText: string) => {
              if (!ended) emitEvent(eventText);
            });
          }
          buffer += decoder.decode();
          if (!ended && buffer.trim()) emitEvent(buffer);
          if (!ended) controller.close();
        } catch (error) {
          if (!ended) controller.error(error);
        }
      },
      cancel(reason) {
        return reader.cancel(reason);
      },
    });
    return new Response(stream, {
      status: response.status,
      statusText: response.statusText,
      headers: { "Content-Type": "text/event-stream" },
    });
  }

  function invalidNativeResponseChain(text: string = "", status: number = 0): boolean {
    return status === 404 || /previous_response_id|response[_ ]id|job not found|response.*not found/i.test(String(text || ""));
  }

  function nativeChatEndpointUnavailable(text: string = "", status: number = 0): boolean {
    if ([405, 501].includes(status)) return true;
    if (status !== 404) return false;
    return !/model|previous_response_id|response[_ ]id|job/i.test(String(text || ""));
  }

  function needsModelLoad(text: string = "", status: number = 0): boolean {
    const value = String(text || "");
    return /no models loaded|model .*not loaded|no model loaded|please load a model/i.test(value)
      || (status === 400 && /model/i.test(value) && /load/i.test(value));
  }

  async function chat(payload: LocalChatPayload, options: LocalChatOptions = {}): Promise<Response> {
    const nativeRequest = nativeV1ChatRequest(payload, options);
    let responsesRequest = nativeRequest ? null : responsesV1Request(payload, options);
    const requestPayload = stripClientOnlyFields(payload);
    const signal = options.signal;
    const inferenceTimeoutMs = options.timeoutMs || INFERENCE_TIMEOUT_MS;
    const postCompatible = async () => responseWithIdleTimeout(await localModelFetch("/v1/chat/completions", {
      method: "POST",
      signal,
      responseTimeoutMs: inferenceTimeoutMs,
      headers: {
        "Content-Type": "application/json",
        Accept: requestPayload.stream ? "text/event-stream, application/json" : "application/json",
      },
      body: JSON.stringify(requestPayload),
    }), inferenceTimeoutMs);
    const postNative = async () => responseWithIdleTimeout(await localModelFetch("/api/v1/chat", {
      method: "POST",
      signal,
      responseTimeoutMs: inferenceTimeoutMs,
      headers: {
        "Content-Type": "application/json",
        Accept: nativeRequest?.stream ? "text/event-stream, application/json" : "application/json",
      },
      body: JSON.stringify(nativeRequest),
    }), inferenceTimeoutMs);
    const postResponses = async () => responseWithIdleTimeout(await localModelFetch("/v1/responses", {
      method: "POST",
      signal,
      responseTimeoutMs: inferenceTimeoutMs,
      headers: {
        "Content-Type": "application/json",
        Accept: responsesRequest?.stream ? "text/event-stream, application/json" : "application/json",
      },
      body: JSON.stringify(responsesRequest),
    }), inferenceTimeoutMs);
    let apiMode = nativeRequest ? "native" : responsesRequest ? "responses" : "compatible";
    const post = async () => {
      const loaded = lastModels.find((entry: LocalModelInfo) => entry.loaded && entry.id === String(payload.model || ""));
      window.AISystem6ModelTaskRuntime?.assertFinalChatPayloadBudget?.(payload, { contextLimit: loaded?.loaded_context_length || options.contextLength, reservedOutputTokens: nativeRequest?.max_output_tokens || responsesRequest?.max_output_tokens });
      options.beforeRequest?.({ api: apiMode });
      const response = await (apiMode === "native" ? postNative() : apiMode === "responses" ? postResponses() : postCompatible());
      if ([402, 429].includes(response.status)) await readErrorResponse(response);
      return response;
    };
    let response;
    try {
      response = await post();
    } catch (error) {
      if ((error as ThrownLike | null | undefined)?.code === "context-budget-exceeded" || (error as ThrownLike | null | undefined)?.code === "writing_call_budget_exhausted"
          || ([402, 429] as readonly unknown[]).includes((error as ThrownLike | null | undefined)?.status)) throw error;
      connected = false;
      throw networkError(error, signal);
    }
    if (!response.ok && nativeRequest?.reasoning && /reasoning/i.test(await response.clone().text().catch(() => ""))) {
      noReasoning.add(nativeRequest.model);
      delete nativeRequest.reasoning;
      response = await post();
    }
    if (!response.ok && apiMode === "native") {
      const probeText = await response.clone().text().catch(() => "");
      const missingResponseChain = nativeRequest?.previous_response_id
        && invalidNativeResponseChain(probeText, response.status);
      const missingNativeEndpoint = !nativeRequest?.previous_response_id
        && nativeChatEndpointUnavailable(probeText, response.status);
      if (missingResponseChain || missingNativeEndpoint) {
        responsesRequest = responsesV1Request(payload, options, true);
        apiMode = responsesRequest ? "responses" : "compatible";
        response = await post();
      }
    }
    if (!response.ok && apiMode === "responses") {
      const probeText = await response.clone().text().catch(() => "");
      const staleChain = responsesRequest?.previous_response_id
        && invalidNativeResponseChain(probeText, response.status);
      const endpointUnavailable = nativeChatEndpointUnavailable(probeText, response.status);
      if (staleChain) {
        responsesRequest = responsesV1Request(payload, options, true);
        if (responsesRequest) response = await post();
        else {
          apiMode = "compatible";
          response = await post();
        }
      } else if (endpointUnavailable) {
        apiMode = "compatible";
        response = await post();
      }
    }
    if (!response.ok && currentProvider() === "lm-studio" && options.autoLoad !== false) {
      const probeText = await response.clone().text().catch(() => "");
      if (needsModelLoad(probeText, response.status) && requestPayload.model) {
        await loadModel(requestPayload.model, {
          signal: options.signal,
          contextLength: options.contextLength,
        });
        response = await post();
      }
    }
    // LM Studio answers a request whose context length matches no held
    // instance with "Model does not exist." — the model is there, the length
    // is not, so the writer is told that rather than "not loaded".
    if (!response.ok && apiMode === "native" && nativeRequest?.context_length) {
      const probeText = await response.clone().text().catch(() => "");
      if (/model does not exist/i.test(probeText)) {
        throw new Error(`lmstudio_context_mismatch: ${nativeRequest.model} has no instance at context ${nativeRequest.context_length}`);
      }
    }
    if (!response.ok) await readErrorResponse(response);
    connected = true;
    if (apiMode === "native") {
      const contentType = response.headers.get("content-type") || "";
      return /event-stream/i.test(contentType)
        ? adaptNativeV1StreamResponse(response)
        : adaptNativeV1JsonResponse(response);
    }
    if (apiMode === "responses") {
      const contentType = response.headers.get("content-type") || "";
      return /event-stream/i.test(contentType)
        ? adaptResponsesV1StreamResponse(response)
        : adaptResponsesV1JsonResponse(response);
    }
    return response;
  }

  async function embed(payload: LocalChatPayload, options: LocalChatOptions = {}): Promise<Response> {
    const requestPayload = stripClientOnlyFields(payload);
    const signal = options.signal;
    const inferenceTimeoutMs = options.timeoutMs || INFERENCE_TIMEOUT_MS;
    const post = async () => responseWithIdleTimeout(await localModelFetch("/v1/embeddings", {
      method: "POST",
      signal,
      responseTimeoutMs: inferenceTimeoutMs,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(requestPayload),
    }), inferenceTimeoutMs);
    let response;
    try {
      response = await post();
    } catch (error) {
      connected = false;
      throw networkError(error, signal);
    }
    if (!response.ok && currentProvider() === "lm-studio" && options.autoLoad !== false) {
      const probeText = await response.clone().text().catch(() => "");
      if (needsModelLoad(probeText, response.status) && requestPayload.model) {
        await loadModel(requestPayload.model, { signal: options.signal });
        response = await post();
      }
    }
    if (!response.ok) await readErrorResponse(response);
    connected = true;
    return response;
  }

  function classifyError(message: unknown = "", status: number = 0, provider: string = currentProvider()): string {
    const value = String(message || "").toLowerCase();
    if (status === 401 || status === 403 || /unauthorized|forbidden|api token|authentication/.test(value)) return "lmstudio_auth_failed";
    if (status === 404 || /api\/v1|not found/.test(value)) return provider === "ollama" ? "ollama_api_incompatible" : "lmstudio_v1_required";
    if (/cors|load failed|failed to fetch|networkerror|network request failed/.test(value)) return provider === "ollama" ? "ollama_cors_or_offline" : "lmstudio_cors_or_offline";
    if (/lmstudio_context_mismatch/.test(value)) return "lmstudio_context_mismatch";
    if (/context length|too many tokens|prompt.*too long/.test(value)) return "lmstudio_context_length";
    if (/no models loaded|model .*not loaded|please load a model/.test(value)) return "lmstudio_model_not_loaded";
    if (/timeout|timed out/.test(value)) return "lmstudio_timeout";
    return "lmstudio_request_failed";
  }

  function parseJsonText(text: unknown = ""): unknown {
    if (window.AISystem6ModelTaskRuntime?.parseJsonText) {
      return window.AISystem6ModelTaskRuntime.parseJsonText(text);
    }
    const clean = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    try {
      return JSON.parse(clean);
    } catch {
      const objectStart = clean.indexOf("{");
      const objectEnd = clean.lastIndexOf("}");
      if (objectStart >= 0 && objectEnd > objectStart) {
        try {
          return JSON.parse(clean.slice(objectStart, objectEnd + 1));
        } catch {}
      }
      const arrayStart = clean.indexOf("[");
      const arrayEnd = clean.lastIndexOf("]");
      if (arrayStart >= 0 && arrayEnd > arrayStart) {
        try {
          return JSON.parse(clean.slice(arrayStart, arrayEnd + 1));
        } catch {}
      }
      return null;
    }
  }

  function isConnected(): boolean {
    return connected;
  }

  function models(): LocalModelInfo[] {
    return [...lastModels];
  }

  return Object.freeze({
    API_VERSION,
    DEFAULT_BASE_URL,
    DEFAULT_OLLAMA_BASE_URL,
    REQUEST_TIMEOUT_MS,
    INFERENCE_TIMEOUT_MS,
    isPublicWebMode,
    isSafariBrowser,
    isSafariPublicWebUnsupported,
    browserPermissionState,
    normalizeBaseUrl,
    currentProvider,
    defaultBaseUrl,
    currentConfig,
    listModels,
    loadModel,
    unloadInstance,
    // types/desk-globals.d.ts still declares chat and embed as (...args: unknown[]);
    // every caller hands a chat payload and its options.
    chat: chat as (...args: unknown[]) => Promise<Response>,
    embed: embed as (...args: unknown[]) => Promise<Response>,
    classifyError,
    parseJsonText,
    isConnected,
    models,
  });
})();
