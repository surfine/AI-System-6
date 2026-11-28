// @ts-check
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
  /** @type {any[]} */
  let lastModels = [];
  // In-flight LM Studio loads keyed by model id. POST /api/v1/models/load is
  // not idempotent (see loadModel): it always spawns a fresh instance
  // (`model`, `model:2`, `model:3`, ...). Coalescing keeps concurrent callers
  // (parallel embed autoloads, retries) from each stacking a duplicate beside
  // the others.
  const loadModelInFlight = new Map();
  // Models that answered `reasoning: "off"` with "does not expose reasoning
  // configuration". LM Studio's native chat lets each model choose its own
  // reasoning default, and a thinking-by-default model (a 35B-A3B, say)
  // spends the whole output budget thinking and returns an empty message —
  // the "translated nothing after four minutes" report. So every native call
  // asks for "off"; a model that refuses the setting is remembered here and
  // asked plainly from then on.
  const noReasoning = new Set();

  function currentProvider() {
    const value = /** @type {any} */ (document.getElementById("local-provider"))?.value || "lm-studio";
    return value === "ollama" ? "ollama" : "lm-studio";
  }

  /**
   * @param {any} [provider]
   * @returns {any}
   */
  function defaultBaseUrl(provider = currentProvider()) {
    return provider === "ollama" ? DEFAULT_OLLAMA_BASE_URL : DEFAULT_BASE_URL;
  }

  /**
   * @param {any} [value]
   * @returns {any}
   */
  function normalizeBaseUrl(value = "") {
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

  function currentConfig() {
    const provider = currentProvider();
    const endpoint = /** @type {any} */ (document.getElementById("endpoint"))?.value || defaultBaseUrl(provider);
    const token = /** @type {any} */ (document.getElementById("local-api-token"))?.value?.trim() || "";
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

  async function browserPermissionState() {
    if (!navigator.permissions?.query) return "unsupported";
    try {
      const status = await navigator.permissions.query({ name: /** @type {PermissionName} */ ("local-network-access") });
      return status?.state || "unsupported";
    } catch {
      return "unsupported";
    }
  }

  /**
   * @param {any} [extra]
   * @returns {any}
   */
  function requestHeaders(extra = {}) {
    const { token } = currentConfig();
    const headers = new Headers(extra);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return headers;
  }

  /**
   * @param {any} [signal]
   * @param {any} [timeoutMs]
   * @returns {any}
   */
  function requestSignal(signal, timeoutMs = REQUEST_TIMEOUT_MS) {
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
      controller.abort(signal.reason);
    }, { once: true });
    return controller.signal;
  }

  /**
   * @param {any} [signal]
   * @param {any} [timeoutMs]
   * @returns {any}
   */
  function responseTimeoutGuard(signal, timeoutMs = INFERENCE_TIMEOUT_MS) {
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

  /**
   * @param {any} [error]
   * @param {any} [signal]
   * @returns {any}
   */
  function networkError(error, signal) {
    if (error?.name === "TimeoutError" || /timed out|timeout/i.test(String(error?.message || ""))) {
      return new Error(`lmstudio_timeout: ${error?.message || error}`);
    }
    if (error?.name === "AbortError") {
      // WebKit reports a timed-out fetch as a plain AbortError; the actual
      // reason lives on the signal. Without this, a server that hangs is
      // silently treated as a user cancellation and no error is shown.
      const reason = signal?.reason || error?.reason;
      if (reason?.name === "TimeoutError" || /timed out|timeout/i.test(String(reason?.message || ""))) {
        return new Error(`lmstudio_timeout: ${reason?.message || "request timed out"}`);
      }
      return error;
    }
    return new Error(`lmstudio_cors_or_offline: ${error?.message || error}`);
  }

  /**
   * @param {any} [response]
   * @param {any} [timeoutMs]
   * @returns {any}
   */
  function responseWithIdleTimeout(response, timeoutMs = INFERENCE_TIMEOUT_MS) {
    const timeout = Number(timeoutMs);
    const reader = response?.body?.getReader?.();
    if (!reader || !Number.isFinite(timeout) || timeout <= 0) return response;
    const stream = new ReadableStream({
      async pull(controller) {
        let timer;
        try {
          const result = await Promise.race([
            reader.read(),
            new Promise((/** @type {any} */ _, /** @type {any} */ reject) => {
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

  /**
   * @param {any} [data]
   * @param {any} [fallback]
   * @returns {any}
   */
  function errorDetail(data, fallback = "") {
    if (!data) return fallback;
    if (typeof data === "string") return data || fallback;
    return data.detail || data.error?.message || data.error || data.message || fallback;
  }

  const DESK_MODEL_ROUTE = "/api/local-model";
  const DESK_MODEL_MARKER = "x-ai-system6-local-model";

  /**
   * @param {any} [path]
   * @param {any} [config]
   * @returns {any}
   */
  function deskModelUrl(path, config) {
    const url = new URL(DESK_MODEL_ROUTE, window.location.origin);
    url.searchParams.set("path", path);
    url.searchParams.set("provider", config.provider);
    url.searchParams.set("endpoint", config.baseUrl);
    return url.toString();
  }

  // Ask the desk's own server for the same upstream path. Returns null when
  // this page cannot use that server (public web, or a plain static server
  // wrapping the build): the caller then sends the loopback request itself.
  /**
   * @param {any} [path]
   * @param {any} [config]
   * @param {any} [fetchOptions]
   * @param {any} [signal]
   * @returns {Promise<any>}
   */
  async function deskModelFetch(path, config, fetchOptions, signal) {
    if (!canUseDeskModelServer()) return null;
    const options = {
      method: fetchOptions.method || "GET",
      signal,
      cache: fetchOptions.cache || "no-store",
      credentials: "same-origin",
      referrerPolicy: "same-origin",
      headers: fetchOptions.headers,
    };
    if (fetchOptions.body !== undefined) /** @type {any} */ (options).body = fetchOptions.body;
    let response;
    try {
      response = await window.AISystem6ApiOrigin.fetch(deskModelUrl(path, config), /** @type {RequestInit} */ (options));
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

  /**
   * @param {any} [path]
   * @param {any} [options]
   * @returns {Promise<any>}
   */
  async function localModelFetch(path, options = {}) {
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
      const requestOptions = {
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

  /**
   * @param {any} [response]
   * @param {any} [provider]
   * @returns {Promise<any>}
   */
  async function readErrorResponse(response, provider = currentProvider()) {
    const text = await response.text().catch(() => "");
    /** @type {any} */
    let data = null;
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
    const error = new Error(`${code}: ${detail}`);
    /** @type {any} */ (error).status = response.status;
    /** @type {any} */ (error).code = String(data?.code || (response.status === 402 ? "cloud_insufficient_balance" : ""));
    throw error;
  }

  /**
   * @param {any} [modelInfo]
   * @returns {any}
   */
  function ollamaContextLength(modelInfo = {}) {
    return Object.entries(modelInfo).reduce((largest, [key, value]) => {
      if (!/\.context_length$/.test(key)) return largest;
      const length = Number(value || 0);
      return Number.isFinite(length) ? Math.max(largest, length) : largest;
    }, 0);
  }

  /**
   * @param {any} [model]
   * @param {any} [detail]
   * @param {any} [running]
   * @returns {any}
   */
  function normalizedOllamaModel(model = {}, detail = {}, running = null) {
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

  /**
   * @param {any} [path]
   * @param {any} [options]
   * @returns {Promise<any>}
   */
  async function fetchOllamaJson(path, options = {}) {
    const response = await localModelFetch(path, options);
    if (!response.ok) await readErrorResponse(response, "ollama");
    return response.json().catch(() => {
      throw new Error(`ollama_bad_response: ${path} did not return JSON`);
    });
  }

  /**
   * @param {any} [options]
   * @returns {Promise<any>}
   */
  async function listOllamaModels(options = {}) {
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
    }).catch(() => ({ models: [] }));
    const runningModels = Array.isArray(runningData.models) ? runningData.models : [];
    const details = await Promise.all(tags.models.map((/** @type {any} */ model) => fetchOllamaJson("/api/show", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ model: model.model || model.name }),
    }).catch(() => ({}))));
    lastModels = tags.models.map((/** @type {any} */ model, /** @type {any} */ index) => {
      const id = String(model.model || model.name || "");
      const running = runningModels.find((/** @type {any} */ item) => String(item.model || item.name || "") === id) || null;
      return normalizedOllamaModel(model, details[index], running);
    }).filter((/** @type {any} */ model) => model.id);
    connected = true;
    const chatModels = lastModels.filter((/** @type {any} */ model) => model.type === "llm");
    const embeddingModels = lastModels.filter((/** @type {any} */ model) => model.type === "embedding");
    const loadedChat = chatModels.find((/** @type {any} */ model) => model.loaded);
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

  /**
   * @param {any} [model]
   * @returns {any}
   */
  function normalizedModel(model = {}) {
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

  /**
   * @param {any} [options]
   * @returns {Promise<any>}
   */
  async function listModels(options = {}) {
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
        throw new Error(`ollama_cors_or_offline: ${/** @type {any} */ (error)?.message || error}`);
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
    lastModels = data.models.map(normalizedModel).filter((/** @type {any} */ model) => model.id);
    return {
      provider: "lm-studio",
      autoLoad: false,
      transport: lastTransport,
      models: lastModels,
      chatModels: lastModels.filter((/** @type {any} */ model) => model.type === "llm"),
      embeddingModels: lastModels.filter((/** @type {any} */ model) => model.type === "embedding"),
      loaded: lastModels.some((/** @type {any} */ model) => model.type === "llm" && model.loaded),
      loaded_model: lastModels.find((/** @type {any} */ model) => model.type === "llm" && model.loaded)?.id || "",
      loaded_context_length: lastModels.find((/** @type {any} */ model) => model.type === "llm" && model.loaded)?.loaded_context_length || 0,
      browserPermission: lastTransport === "server" ? "server" : await browserPermissionState(),
    };
  }

  /**
   * @param {any} [instanceId]
   * @param {any} [signal]
   * @returns {Promise<any>}
   */
  async function unloadInstance(instanceId, signal) {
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
   * @param {string} model
   * @param {AbortSignal | null | undefined} signal
   * @returns {Promise<void>}
   */
  async function unloadModelFamily(model, signal) {
    const family = String(model || "").trim();
    if (!family) return;
    const catalog = await listModels({ signal });
    const ids = new Set();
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

  /**
   * @param {any} [model]
   * @param {any} [options]
   * @returns {Promise<any>}
   */
  async function loadModel(model, options = {}) {
    const modelId = String(model || "").trim();
    if (!modelId) throw new Error("lmstudio_model_missing");
    if (currentProvider() === "ollama") {
      const catalog = lastModels.length ? lastModels : (await listModels(options)).models;
      if (!catalog.some((/** @type {any} */ item) => item.id === modelId || item.name === modelId)) {
        throw new Error(`ollama_model_missing: ${modelId}`);
      }
      return { loaded: false, autoLoad: true, model: modelId, context_length: 0 };
    }
    // Coalesce concurrent loads for the same model id so a burst of callers
    // (e.g. the embed autoload firing for several chunks at once) shares one
    // load instead of spawning `model:2`, `model:3`, ... beside each other.
    const inFlight = loadModelInFlight.get(modelId);
    if (inFlight) return inFlight;
    const pending = (async () => {
      // LM Studio's load endpoint is not idempotent, so clear this model's
      // existing instances first. This is what the server's
      // loadLmStudioAuxModel does and is why it never produces duplicates.
      await unloadModelFamily(modelId, options.signal);
      const payload = { model: modelId };
      const contextLength = Number(options.contextLength || 0);
      if (Number.isFinite(contextLength) && contextLength > 0) /** @type {any} */ (payload).context_length = Math.round(contextLength);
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
      const loaded = refreshed.models.find((/** @type {any} */ item) => item.id === modelId && item.loaded)
        || refreshed.models.find((/** @type {any} */ item) => item.loaded && item.name === modelId)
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
  /**
   * @param {any} [content]
   * @returns {any}
   */
  function messageHasImageContent(content) {
    return Array.isArray(content) && content.some((/** @type {any} */ part) => {
      const type = String(part?.type || "");
      return type === "image_url" || type === "image" || type === "input_image";
    });
  }

  /**
   * @param {any} [content]
   * @returns {any}
   */
  function messageTextContent(content) {
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return "";
    return content
      .filter((/** @type {any} */ part) => part?.type === "text" && typeof part?.text === "string")
      .map((/** @type {any} */ part) => part.text)
      .join("\n");
  }

  /**
   * @param {any} [payload]
   * @returns {any}
   */
  function stripClientOnlyFields(payload = {}) {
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
    ].forEach((/** @type {any} */ key) => delete next[key]);
    return next;
  }

  /**
   * @param {any} [payload]
   * @param {any} [options]
   * @returns {any}
   */
  function nativeV1ChatRequest(payload = {}, options = {}) {
    if (currentProvider() !== "lm-studio") return null;
    if (payload.tools || payload.tool_choice || payload.response_format) return null;

    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    // An attached image is a part the native text input cannot carry; the
    // compatible endpoint receives the same parts unchanged.
    if (messages.some((/** @type {any} */ message) => messageHasImageContent(message?.content))) return null;
    const previousResponseId = String(payload._lmstudio_previous_response_id || "").trim();
    const previousResponseApi = String(payload._lmstudio_previous_response_api || "").trim();
    if (previousResponseId && previousResponseApi && previousResponseApi !== "lmstudio-native-v1") return null;
    const unsupportedHistory = messages.some((/** @type {any} */ message) => !["system", "user"].includes(String(message?.role || "")));
    if (unsupportedHistory && !previousResponseId) return null;

    const userMessages = messages.filter((/** @type {any} */ message) => message?.role === "user");
    const inputMessages = previousResponseId ? userMessages.slice(-1) : userMessages;
    if (!inputMessages.length) return null;

    const request = {
      model: String(payload.model || "").trim(),
      input: inputMessages.length === 1
        ? messageTextContent(inputMessages[0].content)
        : inputMessages
          .map((/** @type {any} */ message) => ({ type: "text", content: messageTextContent(message.content) }))
          .filter((/** @type {any} */ item) => item.content.trim()),
      stream: payload.stream === true,
      store: true,
    };
    if (Array.isArray(request.input) && !request.input.length) return null;
    if (!request.model || (typeof request.input === "string" && !request.input.trim())) return null;

    if (previousResponseId) {
      /** @type {any} */ (request).previous_response_id = previousResponseId;
    } else {
      const systemPrompt = messages
        .filter((/** @type {any} */ message) => message?.role === "system")
        .map((/** @type {any} */ message) => messageTextContent(message.content).trim())
        .filter(Boolean)
        .join("\n\n");
      if (systemPrompt) /** @type {any} */ (request).system_prompt = systemPrompt;
    }

    // An instance LM Studio already holds is addressed at its own loaded
    // length; any other length reads as a different instance ("Model does
    // not exist." or a second `model:2`). Changing it is the Load button's job.
    const loadedInstance = lastModels.find((/** @type {any} */ model) => model.loaded && model.id === request.model);
    const contextLength = Number(loadedInstance?.loaded_context_length || options.contextLength || payload.context_length || 0);
    if (Number.isFinite(contextLength) && contextLength > 0) /** @type {any} */ (request).context_length = Math.round(contextLength);
    ["temperature", "top_p", "top_k", "min_p", "repeat_penalty"].forEach((/** @type {any} */ key) => {
      const value = Number(payload[key]);
      if (Number.isFinite(value)) /** @type {any} */ (request)[key] = value;
    });
    const maxOutputTokens = Number(payload.max_output_tokens || payload.max_tokens || 0);
    if (Number.isFinite(maxOutputTokens) && maxOutputTokens > 0) {
      /** @type {any} */ (request).max_output_tokens = Math.round(maxOutputTokens);
    }
    if (payload.ai_system6_enable_thinking !== true && !noReasoning.has(request.model)) /** @type {any} */ (request).reasoning = "off";
    return request;
  }

  /**
   * @param {any} [stats]
   * @returns {any}
   */
  function nativeV1Usage(stats = {}) {
    const promptTokens = Number(stats.input_tokens || 0);
    const completionTokens = Number(stats.total_output_tokens || 0);
    return {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    };
  }

  /**
   * @param {any} [data]
   * @returns {any}
   */
  function nativeV1MessageText(data = {}) {
    return (Array.isArray(data.output) ? data.output : [])
      .filter((/** @type {any} */ item) => item?.type === "message")
      .map((/** @type {any} */ item) => String(item.content || ""))
      .join("");
  }

  /**
   * @param {any} [data]
   * @param {any} [content]
   * @returns {any}
   */
  function openAiChatEnvelope(data = {}, content = nativeV1MessageText(data)) {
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

  /**
   * @param {any} [messages]
   * @returns {any}
   */
  function responsesV1InputItems(messages = []) {
    /** @type {any[]} */
    const items = [];
    messages.forEach((/** @type {any} */ message) => {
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
        message.tool_calls.forEach((/** @type {any} */ call) => {
          items.push({
            type: "function_call",
            call_id: String(call?.id || ""),
            name: String(call?.function?.name || ""),
            arguments: String(call?.function?.arguments || "{}"),
          });
        });
      }
    });
    return items.filter((/** @type {any} */ item) => item.type !== "function_call_output" || item.call_id);
  }

  /**
   * @param {any} [tools]
   * @returns {any}
   */
  function responsesV1Tools(tools = []) {
    return (Array.isArray(tools) ? tools : []).map((/** @type {any} */ tool) => {
      if (tool?.type !== "function" || !tool.function?.name) return null;
      return {
        type: "function",
        name: String(tool.function.name),
        description: String(tool.function.description || ""),
        parameters: tool.function.parameters || { type: "object", properties: {} },
        ...(typeof tool.function.strict === "boolean" ? { strict: tool.function.strict } : {}),
      };
    }).filter(Boolean);
  }

  /**
   * @param {any} [payload]
   * @param {any} [options]
   * @param {any} [forceFresh]
   * @returns {any}
   */
  function responsesV1Request(payload = {}, options = {}, forceFresh = false) {
    if (currentProvider() !== "lm-studio" || payload.response_format) return null;
    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    // An image part has no Responses-API shape here; the compatible endpoint
    // receives the same parts unchanged.
    if (messages.some((/** @type {any} */ message) => messageHasImageContent(message?.content))) return null;
    const model = String(payload.model || "").trim();
    if (!model || !messages.length) return null;
    const previousResponseId = forceFresh ? "" : String(payload._lmstudio_previous_response_id || "").trim();
    const previousResponseApi = String(payload._lmstudio_previous_response_api || "").trim();
    const canContinue = previousResponseId && previousResponseApi === "lmstudio-responses-v1";
    // With previous_response_id, LM Studio already owns every item through
    // the preceding response. Only return outputs for the most recent tool
    // calls; replaying older outputs on round three can duplicate a call_id
    // that is already committed in the server-side response chain.
    const latestAssistantIndex = messages.findLastIndex((/** @type {any} */ message) => message?.role === "assistant");
    const toolOutputs = messages
      .slice(latestAssistantIndex + 1)
      .filter((/** @type {any} */ message) => message?.role === "tool");
    const latestUser = [...messages].reverse().find((/** @type {any} */ message) => message?.role === "user");
    const input = canContinue
      ? (toolOutputs.length ? responsesV1InputItems(toolOutputs) : latestUser ? [{ role: "user", content: String(latestUser.content || "") }] : [])
      : responsesV1InputItems(messages);
    if (!input.length) return null;
    const request = { model, input, stream: payload.stream === true, store: true };
    if (canContinue) /** @type {any} */ (request).previous_response_id = previousResponseId;
    const tools = responsesV1Tools(payload.tools);
    if (tools.length) {
      /** @type {any} */ (request).tools = tools;
      if (payload.tool_choice) /** @type {any} */ (request).tool_choice = payload.tool_choice;
    }
    ["temperature", "top_p"].forEach((/** @type {any} */ key) => {
      const value = Number(payload[key]);
      if (Number.isFinite(value)) /** @type {any} */ (request)[key] = value;
    });
    const maxOutputTokens = Number(payload.max_output_tokens || payload.max_tokens || 0);
    if (Number.isFinite(maxOutputTokens) && maxOutputTokens > 0) /** @type {any} */ (request).max_output_tokens = Math.round(maxOutputTokens);
    return request;
  }

  /**
   * @param {any} [data]
   * @returns {any}
   */
  function responsesV1Message(data = {}) {
    const output = Array.isArray(data.output) ? data.output : [];
    const content = output
      .filter((/** @type {any} */ item) => item?.type === "message")
      .flatMap((/** @type {any} */ item) => Array.isArray(item.content) ? item.content : [])
      .filter((/** @type {any} */ item) => ["output_text", "text"].includes(String(item?.type || "")))
      .map((/** @type {any} */ item) => String(item.text || item.content || ""))
      .join("");
    const toolCalls = output
      .filter((/** @type {any} */ item) => item?.type === "function_call")
      .map((/** @type {any} */ item) => ({
        id: String(item.call_id || item.id || ""),
        type: "function",
        function: {
          name: String(item.name || ""),
          arguments: typeof item.arguments === "string" ? item.arguments : JSON.stringify(item.arguments || {}),
        },
      }));
    return { content, toolCalls };
  }

  /**
   * @param {any} [data]
   * @returns {any}
   */
  function openAiResponsesEnvelope(data = {}) {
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

  /**
   * @param {any} [response]
   * @returns {Promise<any>}
   */
  async function adaptResponsesV1JsonResponse(response) {
    const data = await response.json().catch(() => null);
    if (!data || typeof data !== "object") throw new Error("lmstudio_bad_response: /v1/responses did not return JSON");
    return new Response(JSON.stringify(openAiResponsesEnvelope(data)), {
      status: response.status,
      statusText: response.statusText,
      headers: { "Content-Type": "application/json" },
    });
  }

  /**
   * @param {any} [response]
   * @returns {Promise<any>}
   */
  async function adaptNativeV1JsonResponse(response) {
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

  /**
   * @param {any} [content]
   * @param {any} [finishReason]
   * @param {any} [usage]
   * @param {any} [responseId]
   * @param {any} [responseApi]
   * @param {any} [toolCalls]
   * @returns {any}
   */
  function openAiStreamFrame(content = "", finishReason = null, usage = null, responseId = "", responseApi = "lmstudio-native-v1", toolCalls = []) {
    // Tool calls have to ride the stream too. This adapter used to emit only
    // text, so a streamed Responses turn could report finish_reason
    // "tool_calls" while carrying no calls at all, and the loop would read the
    // turn as a finished reply that had quietly skipped the tool.
    const calls = Array.isArray(toolCalls) ? toolCalls : [];
    const delta = {
      ...(content ? { content } : {}),
      ...(calls.length ? { tool_calls: calls.map((/** @type {any} */ call, /** @type {any} */ index) => ({ index, ...call })) } : {}),
    };
    return `data: ${JSON.stringify({
      object: "chat.completion.chunk",
      choices: [{ index: 0, delta, finish_reason: finishReason }],
      ...(usage ? { usage } : {}),
      ...(responseId ? { ai_system6_lmstudio_response_id: responseId } : {}),
      ai_system6_lmstudio_api: responseApi,
    })}\n\n`;
  }

  /**
   * @param {any} [response]
   * @returns {any}
   */
  function adaptNativeV1StreamResponse(response) {
    const reader = response.body?.getReader?.();
    if (!reader) return adaptNativeV1JsonResponse(response);
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let buffer = "";
    let emittedContent = "";
    let ended = false;

    const stream = new ReadableStream({
      async start(controller) {
        const emitEvent = (/** @type {any} */ eventText) => {
          const lines = String(eventText || "").split(/\r?\n/);
          const eventName = String(lines.find((/** @type {any} */ line) => line.startsWith("event:")) || "").slice(6).trim();
          const raw = lines
            .filter((/** @type {any} */ line) => line.startsWith("data:"))
            .map((/** @type {any} */ line) => line.slice(5).trimStart())
            .join("\n");
          if (!raw) return;
          let data;
          try { data = JSON.parse(raw.trim()); } catch { return; }
          const type = String(data?.type || eventName || "");
          if (type === "message.delta") {
            const content = String(data.content || "");
            emittedContent += content;
            if (content) controller.enqueue(encoder.encode(openAiStreamFrame(content)));
            return;
          }
          if (type === "error") {
            const error = new Error(String(data?.error?.message || "LM Studio native v1 stream failed."));
            /** @type {any} */ (error).code = String(data?.error?.code || data?.error?.type || "");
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
            events.forEach((/** @type {any} */ eventText) => {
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

  /**
   * @param {any} [response]
   * @returns {any}
   */
  function adaptResponsesV1StreamResponse(response) {
    const reader = response.body?.getReader?.();
    if (!reader) return adaptResponsesV1JsonResponse(response);
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let buffer = "";
    let emittedContent = "";
    let ended = false;

    const stream = new ReadableStream({
      async start(controller) {
        const emitEvent = (/** @type {any} */ eventText) => {
          const raw = String(eventText || "").split(/\r?\n/).find((/** @type {any} */ line) => line.startsWith("data:"));
          if (!raw) return;
          let data;
          try { data = JSON.parse(raw.slice(5).trim()); } catch { return; }
          const type = String(data?.type || "");
          if (type === "response.output_text.delta") {
            const content = String(data.delta || "");
            emittedContent += content;
            if (content) controller.enqueue(encoder.encode(openAiStreamFrame(content)));
            return;
          }
          if (["error", "response.failed"].includes(type)) {
            const error = new Error(String(data?.error?.message || data?.response?.error?.message || "LM Studio Responses stream failed."));
            /** @type {any} */ (error).code = String(data?.error?.code || data?.response?.error?.code || "");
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
            events.forEach((/** @type {any} */ eventText) => {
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

  /**
   * @param {any} [text]
   * @param {any} [status]
   * @returns {any}
   */
  function invalidNativeResponseChain(text = "", status = 0) {
    return status === 404 || /previous_response_id|response[_ ]id|job not found|response.*not found/i.test(String(text || ""));
  }

  /**
   * @param {any} [text]
   * @param {any} [status]
   * @returns {any}
   */
  function nativeChatEndpointUnavailable(text = "", status = 0) {
    if ([405, 501].includes(status)) return true;
    if (status !== 404) return false;
    return !/model|previous_response_id|response[_ ]id|job/i.test(String(text || ""));
  }

  /**
   * @param {any} [text]
   * @param {any} [status]
   * @returns {any}
   */
  function needsModelLoad(text = "", status = 0) {
    const value = String(text || "");
    return /no models loaded|model .*not loaded|no model loaded|please load a model/i.test(value)
      || (status === 400 && /model/i.test(value) && /load/i.test(value));
  }

  /**
   * @param {any} [payload]
   * @param {any} [options]
   * @returns {Promise<any>}
   */
  async function chat(payload, options = {}) {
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
      const loaded = lastModels.find((/** @type {any} */ entry) => entry.loaded && entry.id === String(payload.model || ""));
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
      if (/** @type {any} */ (error)?.code === "context-budget-exceeded" || /** @type {any} */ (error)?.code === "writing_call_budget_exhausted"
          || [402, 429].includes(/** @type {any} */ (error)?.status)) throw error;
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
      const missingResponseChain = nativeRequest.previous_response_id
        && invalidNativeResponseChain(probeText, response.status);
      const missingNativeEndpoint = !nativeRequest.previous_response_id
        && nativeChatEndpointUnavailable(probeText, response.status);
      if (missingResponseChain || missingNativeEndpoint) {
        responsesRequest = responsesV1Request(payload, options, true);
        apiMode = responsesRequest ? "responses" : "compatible";
        response = await post();
      }
    }
    if (!response.ok && apiMode === "responses") {
      const probeText = await response.clone().text().catch(() => "");
      const staleChain = responsesRequest.previous_response_id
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
    if (!response.ok && apiMode === "native" && nativeRequest.context_length) {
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

  /**
   * @param {any} [payload]
   * @param {any} [options]
   * @returns {Promise<any>}
   */
  async function embed(payload, options = {}) {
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

  /**
   * @param {any} [message]
   * @param {any} [status]
   * @param {any} [provider]
   * @returns {any}
   */
  function classifyError(message = "", status = 0, provider = currentProvider()) {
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

  /**
   * @param {any} [text]
   * @returns {any}
   */
  function parseJsonText(text = "") {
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

  function isConnected() {
    return connected;
  }

  function models() {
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
    chat,
    embed,
    classifyError,
    parseJsonText,
    isConnected,
    models,
  });
})();
