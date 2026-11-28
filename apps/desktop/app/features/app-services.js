// @ts-check
// Desk adapters for bridge `service.request` (plan section 3.8).
//
// An extracted frame may name a service the manifest listed; the desk runs
// the same call the feature file makes today, with Control Panel settings
// read only on this side. Replies are JSON-plain and never carry a key,
// credential id, base URL or endpoint. Loaded lazily when the first
// service.request arrives (config.js ensureAppServices).
(function initAppServices() {
  "use strict";
  if (window.AISystem6AppServices) return;

  // Bureaucracy Meme downscales vision images to a 768-edge JPEG at 0.85.
  // Cap the data URL above any such payload; a frame that skipped the
  // downscale is refused.
  const BUREAUCRACY_IMAGE_DATA_URL_MAX = 1024 * 1024;
  // Keys that name provider settings: drop the field. Content URLs in
  // Endfield evidence (missionUrl) are not provider settings and stay.
  const SECRET_KEY = /^(credentialId|apiKey|baseUrl|endpoint|_cloud_credential_id|_cloud_api_key|_cloud_base_url|_local_endpoint|credential_id|api_key)$/i;
  const SECRET_VALUE = /(?:^sk-[A-Za-z0-9]{8,}|Bearer\s+[A-Za-z0-9._\-]+)/i;

  /**
   * @param {any} [value]
   * @returns {any}
   */
  function asString(value) {
    return value == null ? "" : String(value);
  }

  /**
   * @param {any} [value]
   * @param {any} [depth]
   * @returns {any}
   */
  function scrub(value, depth = 0) {
    if (value == null || depth > 12) return value;
    if (typeof value === "string") {
      if (SECRET_VALUE.test(value)) return "";
      return value;
    }
    if (typeof value !== "object") return value;
    if (ArrayBuffer.isView(value) || Object.prototype.toString.call(value) === "[object ArrayBuffer]") return value;
    if (Array.isArray(value)) return value.map((/** @type {any} */ entry) => scrub(entry, depth + 1));
    /** @type {Record<string, any>} */
    const out = {};
    Object.keys(value).forEach((/** @type {any} */ key) => {
      if (SECRET_KEY.test(key)) return;
      out[key] = scrub(value[key], depth + 1);
    });
    return out;
  }

  // Every reason passes softReason: a server's detail may name the endpoint
  // it could not reach.
  /**
   * @param {any} [reason]
   * @returns {any}
   */
  function fail(reason) {
    return { ok: false, reason: softReason(reason) };
  }

  /**
   * @param {any} [error]
   * @returns {any}
   */
  function softReason(error) {
    const raw = asString(error?.message || error?.reason || error || "unavailable");
    // Never surface a URL, key fragment or credential id to the frame.
    if (/https?:\/\//i.test(raw) || SECRET_VALUE.test(raw) || /credential/i.test(raw)) {
      return "unavailable";
    }
    return raw.slice(0, 200) || "unavailable";
  }

  function cloudConfigReady() {
    return typeof cloudConfig !== "undefined"
      && cloudConfig
      && cloudConfig.active
      && cloudConfig.provider
      && typeof cloudCredentialReady === "function"
      && cloudCredentialReady()
      && cloudConfig.model;
  }

  // Model route for the captions server call. Stays on the desk; never
  // returned to a frame.
  function bureaucracyModelRoute() {
    if (cloudConfigReady()) {
      return {
        cloud: {
          active: true,
          provider: cloudConfig.provider,
          credentialId: cloudConfig.credentialId || "",
          apiKey: typeof isPublicCloudCredentialMode === "function" && isPublicCloudCredentialMode()
            ? (typeof cloudRuntimeApiKey !== "undefined" ? cloudRuntimeApiKey : "")
            : "",
          baseUrl: cloudConfig.baseUrl || "https://api.deepseek.com",
          model: cloudConfig.model,
        },
      };
    }
    return {
      local: {
        provider: /** @type {any} */ (document.getElementById("local-provider"))?.value || "lm-studio",
        endpoint: typeof endpointInput !== "undefined" ? endpointInput?.value?.trim() || "" : "",
        model: typeof modelInput !== "undefined" ? modelInput?.value?.trim() || "" : "",
        ...(typeof currentContextRouteConfig === "function" ? currentContextRouteConfig() : {}),
      },
    };
  }

  function bureaucracyModelLabel() {
    if (typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudConfig?.model) {
      return asString(cloudConfig.model);
    }
    if (typeof getLocalModelDisplayName === "function") return asString(getLocalModelDisplayName());
    if (typeof modelInput !== "undefined" && modelInput?.value?.trim()) return modelInput.value.trim();
    return "local";
  }

  // endfield-terminal.js endfieldRoutePayload — desk-side only.
  function endfieldRoutePayload() {
    if (typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudConfig?.provider
      && typeof cloudCredentialReady === "function" && cloudCredentialReady()) {
      return {
        model: cloudConfig.model || "deepseek-flash",
        _cloud_active: true,
        ...(typeof cloudCredentialTransportFields === "function" ? cloudCredentialTransportFields() : {}),
        _cloud_base_url: cloudConfig.baseUrl || "https://api.deepseek.com",
        _cloud_model: cloudConfig.model || "deepseek-flash",
      };
    }
    return {
      model: typeof getLocalModelRequestName === "function"
        ? getLocalModelRequestName()
        : (typeof modelInput !== "undefined" ? modelInput?.value || "local-model" : "local-model"),
      _local_provider: /** @type {any} */ (document.querySelector("#local-provider"))?.value || "lm-studio",
      _local_endpoint: typeof endpointInput !== "undefined" ? endpointInput?.value?.trim() || "" : "",
      ...(typeof currentContextRouteConfig === "function" ? currentContextRouteConfig() : {}),
    };
  }

  function endfieldLoreSystemPrompt() {
    const lang = typeof currentLanguage !== "undefined"
      && String(currentLanguage).toLowerCase().startsWith("en")
      ? "en"
      : "zh";
    const runtime = window.AISystem6PromptFilesRuntime;
    const resolved = typeof runtime?.resolvePromptFile === "function"
      ? runtime.resolvePromptFile("other-apps.endfield-lore", null, lang)
      : null;
    if (resolved?.status === "ready" && String(resolved.body || "").trim()) {
      return String(resolved.body).trim();
    }
    const record = (window.AISystem6PromptFiles || []).find((/** @type {any} */ item) => item.id === "other-apps.endfield-lore");
    return String(record?.bodies?.[lang] || record?.bodies?.zh || "").trim();
  }

  /**
   * @param {any} [results]
   * @returns {any}
   */
  function endfieldLocalEvidenceBlock(results) {
    return (Array.isArray(results) ? results : []).slice(0, 14).map((/** @type {any} */ item, /** @type {any} */ index) => {
      const route = [item.missionTitle, item.section, item.chapter, item.process].filter(Boolean).join(" / ");
      const before = (Array.isArray(item.context) ? item.context : [])
        .filter((/** @type {any} */ line) => Number(line?.lineIndex) < Number(item.lineIndex))
        .map((/** @type {any} */ line) => `${line.speaker || ""}：${line.text || ""}`)
        .slice(-2)
        .join("\n");
      const after = (Array.isArray(item.context) ? item.context : [])
        .filter((/** @type {any} */ line) => Number(line?.lineIndex) > Number(item.lineIndex))
        .map((/** @type {any} */ line) => `${line.speaker || ""}：${line.text || ""}`)
        .slice(0, 2)
        .join("\n");
      return [
        `【${index + 1}】${route}`,
        item.missionId ? `任务ID: ${item.missionId}` : "",
        before ? `前文:\n${before}` : "",
        `命中台词:\n${item.speaker || "未知"}: ${item.text || ""}`,
        after ? `后文:\n${after}` : "",
      ].filter(Boolean).join("\n");
    }).join("\n\n---\n\n");
  }

  /**
   * @param {any} [header]
   * @param {any} [fallback]
   * @returns {any}
   */
  function dispositionFileName(header, fallback) {
    const raw = asString(header);
    const utf = /filename\*=(?:UTF-8''|utf-8'')([^;]+)/i.exec(raw);
    if (utf) {
      try { return decodeURIComponent(String(utf[1] || "").trim().replace(/["']/g, "")) || fallback; } catch (error) { /* fall through */ }
    }
    const plain = /filename="?([^";]+)"?/i.exec(raw);
    return (plain && String(plain[1] || "").trim()) || fallback;
  }

  /**
   * @param {any} [response]
   * @returns {Promise<any>}
   */
  async function readJsonResponse(response) {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return fail(data?.detail || data?.error || `HTTP ${response.status}`);
    }
    return scrub(data);
  }

  /**
   * @param {any} [params]
   * @param {any} [context]
   * @returns {Promise<any>}
   */
  async function bureaucracyCaptions(params, context) {
    const topic = asString(params?.topic).trim();
    const tone = asString(params?.tone);
    const templateId = asString(params?.templateId);
    const mood = asString(params?.mood);
    const imageDataUrl = params?.imageDataUrl == null ? "" : asString(params.imageDataUrl);
    if (!topic) context.refuse("invalid", "topic is required");
    if (typeof params?.topic !== "string" && params?.topic != null) context.refuse("invalid", "topic must be a string");
    if (params?.tone != null && typeof params.tone !== "string") context.refuse("invalid", "tone must be a string");
    if (params?.templateId != null && typeof params.templateId !== "string") context.refuse("invalid", "templateId must be a string");
    if (params?.mood != null && typeof params.mood !== "string") context.refuse("invalid", "mood must be a string");
    if (params?.imageDataUrl != null && typeof params.imageDataUrl !== "string") {
      context.refuse("invalid", "imageDataUrl must be a string");
    }
    if (imageDataUrl.length > BUREAUCRACY_IMAGE_DATA_URL_MAX) {
      context.refuse("invalid", "imageDataUrl exceeds the 768-edge JPEG cap");
    }

    const caps = window.AISystem6Capabilities;
    const cloudActive = typeof cloudConfig !== "undefined" && cloudConfig?.active
      && typeof cloudCredentialReady === "function" && cloudCredentialReady();
    try {
      if (cloudActive) {
        if (typeof caps?.requestService !== "function") return fail("unavailable");
        // Cloud captions: desk builds the model route; the frame never sees it.
        const response = await caps.requestService("bureaucracyMeme.captions", {
          init: {
            signal: context?.signal,
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              topic,
              tone,
              templateId,
              modelRoute: bureaucracyModelRoute(),
              imageDataUrl,
              requireLlm: true,
            }),
          },
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) return fail(data?.detail || data?.error || `HTTP ${response.status}`);
        const captions = (Array.isArray(data.captions) ? data.captions : [])
          .filter((/** @type {any} */ item) => item && asString(item.zh).trim() && asString(item.en).trim())
          .map((/** @type {any} */ item, /** @type {any} */ index) => ({
            id: asString(item.id || `llm-${index + 1}`),
            zh: asString(item.zh).trim(),
            en: asString(item.en).trim(),
            archetype: asString(item.archetype || "senior_civil_servant"),
          }));
        return scrub({
          captions,
          provider: asString(data.provider || "llm"),
          model: bureaucracyModelLabel(),
        });
      }

      const send = typeof window.AISystem6SendLocalModelTask === "function"
        ? window.AISystem6SendLocalModelTask
        : (typeof sendLocalModelTask === "function" ? sendLocalModelTask : null);
      if (typeof send !== "function") return fail("unavailable");
      if (typeof window.AISystem6ModelTaskRuntime?.buildBureaucracyMessages !== "function") {
        return fail("unavailable");
      }
      // Local captions: desk builds messages and parses the model reply.
      const result = await send({
        payload: {
          model: typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : "",
          messages: window.AISystem6ModelTaskRuntime.buildBureaucracyMessages({
            projectId: typeof activeProjectId !== "undefined" ? activeProjectId : "",
            topic,
            tone,
            mood,
            imageDataUrl,
          }),
          temperature: 0.55,
          max_tokens: 1200,
          stream: false,
          ai_system6_task_kind: "bureaucracy_meme_caption",
        },
        taskKind: "bureaucracy_meme_caption",
        streamPreference: "json",
        signal: context?.signal,
      });
      const parsed = window.AISystem6ModelTaskRuntime?.parseJsonText?.(result.text) || {};
      const captions = (Array.isArray(parsed?.captions) ? parsed.captions : [])
        .filter((/** @type {any} */ item) => item && asString(item.zh).trim() && asString(item.en).trim())
        .slice(0, 6)
        .map((/** @type {any} */ item, /** @type {any} */ index) => ({
          id: `llm-${index + 1}`,
          zh: asString(item.zh).trim(),
          en: asString(item.en).trim(),
          archetype: asString(item.archetype || "senior_civil_servant"),
        }));
      if (captions.length !== 6) return fail("too-few-captions");
      return scrub({
        captions,
        provider: "llm",
        model: bureaucracyModelLabel(),
      });
    } catch (error) {
      return fail(/** @type {any} */ (error)?.name === "AbortError" ? "cancelled" : softReason(error));
    }
  }

  /**
   * @param {any} [_params]
   * @param {any} [context]
   * @returns {Promise<any>}
   */
  async function cmfCapabilities(_params, context) {
    const caps = window.AISystem6Capabilities;
    if (typeof caps?.requestService !== "function") return fail("unavailable");
    try {
      // cmf-studio.js ~1494: GET capabilities JSON (canExport).
      const response = await caps.requestService("cmf.capabilities", {
        init: { cache: "no-store", signal: context?.signal },
      });
      return readJsonResponse(response);
    } catch (error) {
      return fail(/** @type {any} */ (error)?.name === "AbortError" ? "cancelled" : softReason(error));
    }
  }

  /**
   * @param {any} [params]
   * @param {any} [context]
   * @returns {Promise<any>}
   */
  async function cmfExportUsdz(params, context) {
    const caps = window.AISystem6Capabilities;
    if (typeof caps?.requestService !== "function") return fail("unavailable");
    const recipe = params?.recipe;
    if (recipe == null || typeof recipe !== "object" || Array.isArray(recipe)) {
      context.refuse("invalid", "recipe must be a plain object");
    }
    try {
      // cmf-studio.js ~1982 / ~2338: POST recipe, read bytes for save.
      const response = await caps.requestService("cmf.exportUsdz", {
        init: {
          signal: context?.signal,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ recipe }),
        },
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        return fail(data?.detail || data?.error || `HTTP ${response.status}`);
      }
      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const type = asString(response.headers?.get?.("Content-Type") || "model/vnd.usdz+zip");
      const name = dispositionFileName(
        response.headers?.get?.("Content-Disposition"),
        "model.usdz"
      );
      return { name, type, bytes };
    } catch (error) {
      return fail(/** @type {any} */ (error)?.name === "AbortError" ? "cancelled" : softReason(error));
    }
  }

  /**
   * @param {any} [params]
   * @param {any} [context]
   * @returns {Promise<any>}
   */
  async function endfieldSearch(params = {}, context) {
    const caps = window.AISystem6Capabilities;
    if (typeof caps?.requestService !== "function") return fail("unavailable");
    try {
      const hasBody = params
        && (params.query != null || params.limit != null || params.progress != null);
      // endfield-terminal.js ~605 (meta GET) and ~732 (POST search).
      const response = hasBody
        ? await caps.requestService("endfield.search", {
          init: {
            signal: context?.signal,
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              query: asString(params.query),
              limit: Number(params.limit) || 18,
              progress: params.progress || "all",
            }),
          },
        })
        : await caps.requestService("endfield.search", { init: { signal: context?.signal } });
      return readJsonResponse(response);
    } catch (error) {
      return fail(/** @type {any} */ (error)?.name === "AbortError" ? "cancelled" : softReason(error));
    }
  }

  // askEndfield's test (endfield-terminal.js ~716): the browser answers only
  // when cloud is off and the local model is ready.
  function endfieldBrowserLocalAvailable() {
    const cloudActive = typeof cloudConfig !== "undefined"
      && cloudConfig?.active
      && cloudConfig?.provider
      && typeof cloudCredentialReady === "function"
      && cloudCredentialReady();
    return !cloudActive && (
      (typeof isLocalModelIndicatorReady === "function" && isLocalModelIndicatorReady())
      || (typeof isLocalModelIndicatorReady !== "function"
        && typeof window.AISystem6SendLocalModelTask === "function")
    );
  }

  function endfieldLocalTask() {
    if (typeof window.AISystem6SendLocalModelTask === "function") return window.AISystem6SendLocalModelTask;
    return typeof sendLocalModelTask === "function" ? sendLocalModelTask : null;
  }

  function endfieldLocalModelName() {
    return typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : "";
  }

  // askEndfieldBrowserLocally (~670–700): "" when there is no local task.
  /**
   * @param {any} [query]
   * @param {any} [results]
   * @param {any} [signal]
   * @returns {Promise<any>}
   */
  async function endfieldLocalAnswerText(query, results, signal) {
    const localTask = endfieldLocalTask();
    if (!localTask) return "";
    const payload = {
      messages: [
        { role: "system", content: endfieldLoreSystemPrompt() },
        {
          role: "user",
          content: `用户问题：${query}\n\n【剧情证据】\n${endfieldLocalEvidenceBlock(results)}`,
        },
      ],
      temperature: 0.25,
      max_tokens: 1200,
      stream: false,
      ai_system6_task_kind: "endfield_rag",
    };
    const modelName = endfieldLocalModelName();
    if (modelName) /** @type {any} */ (payload).model = modelName;
    const result = await localTask({
      payload,
      taskKind: "endfield_rag",
      streamPreference: "json",
      signal,
    });
    return asString(result?.text || "").trim();
  }

  // The whole of askEndfield's data path (~712–800), so the frame makes one
  // call and the desk takes the same branch the feature took: with cloud off
  // and a ready local model, search on the server and answer locally (no
  // evidence → the feature's no-evidence answer; a failed or empty local
  // answer falls through); otherwise, or after a fall-through, the server ask.
  /**
   * @param {any} [params]
   * @param {any} [context]
   * @returns {Promise<any>}
   */
  async function endfieldAsk(params = {}, context) {
    const query = asString(params?.query).trim();
    if (!query) context.refuse("invalid", "query is required");
    const caps = window.AISystem6Capabilities;
    if (typeof caps?.requestService !== "function") return fail("unavailable");
    const limit = 18;
    const progress = asString(params.progress || "all");
    const reply = (/** @type {any} */ data) => scrub({
      ...data,
      query: asString(data.query || query),
      // The feature renders the whole reply with results cut to 14 (~802).
      results: Array.isArray(data.results) ? data.results.slice(0, 14) : [],
    });
    try {
      if (endfieldBrowserLocalAvailable()) {
        const searchResponse = await caps.requestService("endfield.search", {
          init: {
            signal: context?.signal,
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query, limit, progress }),
          },
        });
        const matches = await searchResponse.json().catch(() => ({}));
        if (!searchResponse.ok) return fail(matches.detail || matches.error || `HTTP ${searchResponse.status}`);
        const results = Array.isArray(matches.results) ? matches.results.slice(0, 14) : [];
        if (!results.length) {
          return reply({
            query,
            answer: typeof tr === "function" ? tr("endfield_no_evidence") : "",
            ...matches,
            results,
            ai_system6_metrics: { provider: "local", finish_reason: "no_evidence" },
          });
        }
        try {
          const answer = await endfieldLocalAnswerText(query, results, context?.signal);
          if (answer) {
            return reply({
              query,
              answer,
              ...matches,
              results,
              ai_system6_metrics: { provider: "lmstudio", model: endfieldLocalModelName(), finish_reason: "stop" },
            });
          }
        } catch (localError) {
          if (/** @type {any} */ (localError)?.name === "AbortError") throw localError;
          // A reachable-but-not-usable local model falls through to the
          // server ask, which owns autoload and provider routing.
        }
      }
      const response = await caps.requestService("endfield.ask", {
        init: {
          signal: context?.signal,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query, limit, progress, ...endfieldRoutePayload() }),
        },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return fail(data?.detail || data?.error || `HTTP ${response.status}`);
      return reply(data);
    } catch (error) {
      return fail(/** @type {any} */ (error)?.name === "AbortError" ? "cancelled" : softReason(error));
    }
  }

  // The local answer alone, for a frame that already holds the results.
  // Unavailable when the feature would not answer locally.
  /**
   * @param {any} [params]
   * @param {any} [context]
   * @returns {Promise<any>}
   */
  async function endfieldAnswer(params = {}, context) {
    const query = asString(params?.query).trim();
    if (!query) context.refuse("invalid", "query is required");
    const results = Array.isArray(params?.results) ? params.results : null;
    if (!results) context.refuse("invalid", "results must be an array");
    if (!endfieldBrowserLocalAvailable() || !endfieldLocalTask()) return fail("unavailable");
    try {
      const answer = await endfieldLocalAnswerText(query, results, context?.signal);
      return scrub({
        query,
        answer,
        results: results.slice(0, 14),
        provider: "lmstudio",
        model: endfieldLocalModelName() || bureaucracyModelLabel(),
      });
    } catch (error) {
      return fail(/** @type {any} */ (error)?.name === "AbortError" ? "cancelled" : softReason(error));
    }
  }

  // The name the desk would show for its current model, for a frame that
  // says "calling <model>" before it asks. A display name only: no provider,
  // route, key or address; "" when the desk has none to show.
  async function deskModelLabel() {
    if (typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudConfig?.model) {
      return { model: asString(cloudConfig.model) };
    }
    if (typeof getLocalModelDisplayName === "function") {
      return { model: asString(getLocalModelDisplayName()) };
    }
    if (typeof modelInput !== "undefined" && modelInput?.value?.trim()) return { model: modelInput.value.trim() };
    return { model: "" };
  }

  // Typecycle's sing-along rides to a song the Mac's Music app plays. The
  // frame may read the player's state, find a track in the library, start
  // it (or a song from the Apple Music catalogue), pause, resume and move the
  // position. Volume, shuffle, repeat and
  // skipping are not on the list: they stay the writer's.
  const TYPECYCLE_MUSIC = Object.freeze(["state", "search-library", "play-library-track", "play-catalog-track", "catalog-ready", "play", "pause", "set-position"]);
  /**
   * @param {any} [params]
   * @returns {Promise<any>}
   */
  async function typecycleMusic(params) {
    const action = asString(params?.action);
    if (!TYPECYCLE_MUSIC.includes(action)) return fail("invalid");
    const caps = window.AISystem6Capabilities;
    if (typeof caps?.requestService !== "function") return fail("unavailable");
    /** @type {Record<string, any>} */
    const payload = {};
    if (action === "search-library") payload.query = asString(params?.query).slice(0, 160);
    if (action === "play-library-track") payload.persistentId = asString(params?.persistentId).slice(0, 64);
    if (action === "set-position") payload.position = Math.max(0, Number(params?.position) || 0);
    if (action === "play-catalog-track") {
      // An Apple Music song link, and what the song is called there.
      payload.url = asString(params?.url).slice(0, 400);
      payload.title = asString(params?.title).slice(0, 200);
      payload.album = asString(params?.album).slice(0, 200);
      payload.trackNumber = Math.max(1, Math.min(200, Number(params?.trackNumber) || 1));
    }
    try {
      return readJsonResponse(await caps.requestService("system.music", { action, payload }));
    } catch (error) {
      return fail(softReason(error));
    }
  }

  window.AISystem6AppServices = Object.freeze({
    "desk.modelLabel": deskModelLabel,
    "bureaucracyMeme.captions": bureaucracyCaptions,
    "cmf.capabilities": cmfCapabilities,
    "cmf.exportUsdz": cmfExportUsdz,
    "endfield.search": endfieldSearch,
    "endfield.ask": endfieldAsk,
    "endfield.answer": endfieldAnswer,
    "typecycle.music": typecycleMusic,
  });
})();
