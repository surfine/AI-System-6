// POST /api/models/load
//
// Load a chat model into LM Studio with an explicit context length,
// optionally also loading an embedding model on the side. Updates the
// cross-route loadedLmStudioModelInfo so /api/chat autoload, the
// budget fallback, and subsequent /api/models calls can see the
// freshly-loaded model.
//
// Behavior parity with root server.js:
// - Reads provider from `_local_provider` (default "lm-studio").
// - "ollama" / "custom" provider returns 200 { loaded:true, model,
//   context_length: body.context_length || 8192 } WITHOUT contacting
//   any server.
// - Missing model returns 400 { error: "Missing model" }.
// - Context config errors (errorStatus 409/422) propagate as
//   { error, detail } at the indicated HTTP status. The `maxContext`
//   / `maxContextSource` fields that requestedContextConfig may
//   include on a 422 are dropped from the wire response (root does
//   the same).
// - LM Studio errors map to upstream status with
//   { error: "Model load failed", detail: data.detail || data.error
//   || text || `LM Studio returned ${status}` }.
// - On success: mutates loadedLmStudioModelInfo, then attempts to
//   load `embedding_model` or `embeddingModel` if present. Embedding
//   load failure does NOT fail the route; the error message goes
//   into the `embedding_warning` field.
// - A Qwen-family model (Qwen 3.5+, Bonsai) first gets its LM Studio
//   template override pinned to thinking off; the outcome is reported as
//   `thinking_override` and never fails the load.
// - AbortError swallowed silently.
// - Outer 502 carries { error: "Model load failed", detail }.



import type { IncomingMessage, ServerResponse } from "node:http";
import { send, readJsonBody, requestSignal, respondIfClientError } from "../lib/http.ts";
import { postJsonWithFallback, type UpstreamResponse } from "../lib/fetch.ts";
import { LM_STUDIO_BASE_URL_DEFAULT } from "../lib/local-urls.ts";
import {
  requestedContextConfig,
  loadedModelContext,
  loadedModelName,
} from "../lib/lmstudio-models.ts";
import { parseJsonOutput, runLms } from "../lib/lms-cli.ts";
import { ensureLmStudioThinkingOff, isQwenFamilyName } from "../lib/lmstudio-thinking-override.ts";
import {
  loadLmStudioAuxModel,
  setLoadedLmStudioModelInfo,
  unloadAllLoadedLmStudioModels,
  unloadLmStudioModel,
} from "../lmstudio.ts";

/** Fields a caught failure may carry; anything thrown is read through this shape. */
type ErrorLike = {
  name?: string;
  message?: string;
  code?: string;
  statusCode?: number;
  status?: number;
  retryAfter?: number;
  [key: string]: unknown;
};

function firstErrorText(...values: unknown[]): string {
  for (const value of values) {
    if (!value) continue;
    if (typeof value === "string") return value;
    if (typeof value === "object") {
      const fields = value as Record<string, unknown>;
      const nested = firstErrorText(fields.message, fields.detail, fields.error, fields.code, fields.type);
      if (nested) return nested;
      try {
        return JSON.stringify(value);
      } catch {
        return String(value);
      }
    }
    return String(value);
  }
  return "";
}

function isAlreadyLoadedConflict(text = "") {
  return /(already loaded|model is loaded|duplicate instance|already exists|instance.*exists|409)/i.test(String(text || ""));
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleModelsLoad(req: IncomingMessage, res: ServerResponse) {
  const signal = requestSignal(req, res);

  try {
    const body = await readJsonBody(req);
    const provider = body._local_provider || "lm-studio";
    const model = String(body.model || "").trim();

    if (provider === "ollama" || provider === "custom") {
      send(res, 200, JSON.stringify({
        loaded: true,
        model,
        context_length: body.context_length || 8192,
      }), {
        "Content-Type": "application/json",
      });
      return;
    }

    if (!model) {
      send(res, 400, JSON.stringify({ error: "Missing model" }), {
        "Content-Type": "application/json",
      });
      return;
    }
    const contextConfig = requestedContextConfig(body, model);
    if ("errorStatus" in contextConfig) {
      send(res, contextConfig.errorStatus, JSON.stringify({
        error: contextConfig.error,
        detail: contextConfig.detail,
      }), { "Content-Type": "application/json" });
      return;
    }

    // LM Studio reads a model's template override when it loads the model,
    // and its MLX engine ignores the request-level thinking switch, so a
    // Qwen-family model gets its thinking pinned off before this load.
    /** @type {{ status: string, reason?: string } | null} */
    let thinkingOverride: { status: string, reason?: string } | null = null;
    if (isQwenFamilyName(model)) {
      try {
        const listed = parseJsonOutput((await runLms(["ls", "--llm", "--json"], { timeout: 15000, signal })).stdout);
        thinkingOverride = await ensureLmStudioThinkingOff({ modelKey: model, models: Array.isArray(listed) ? listed : [] });
      } catch (error) {
        if ((error as ErrorLike)?.name === "AbortError") throw error;
        thinkingOverride = { status: "skipped", reason: "lms_unavailable" };
      }
    }

    const payload = {
      model,
      context_length: contextConfig.contextLength,
      echo_load_config: true,
    };
    const unloadExisting = body.unload_existing !== false;
    if (unloadExisting) {
      await unloadAllLoadedLmStudioModels(signal);
    } else {
      await unloadLmStudioModel(model, signal);
    }
    const url = `${LM_STUDIO_BASE_URL_DEFAULT}/api/v1/models/load`;
    let response = null as UpstreamResponse | null;
    let text = "";
    let data: { detail?: unknown, error?: unknown, [key: string]: unknown } = {};
    const runLoad = async () => {
      const result = await postJsonWithFallback(url, payload, signal);
      response = result.response;
      // Every branch of postJsonWithFallback answers with a response or throws.
      text = await response!.text();
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text };
      }
    };

    await runLoad();
    if (response && !response.ok) {
      const firstDetail = firstErrorText(data.detail, data.error, text, response.statusText, `LM Studio returned ${response.status}`);
      if (isAlreadyLoadedConflict(firstDetail)) {
        await unloadLmStudioModel(model, signal);
        await runLoad();
      }
    }

    if (!response || !response.ok) {
      const detail = firstErrorText(data.detail, data.error, text, response?.statusText, response ? `LM Studio returned ${response.status}` : "LM Studio did not respond");
      send(res, response?.status || 502, JSON.stringify({
        error: "Model load failed",
        detail,
      }), {
        "Content-Type": "application/json",
      });
      return;
    }

    setLoadedLmStudioModelInfo({
      model: loadedModelName(data, model),
      context_length: loadedModelContext(data, contextConfig.contextLength),
      max_context_length: contextConfig.maxContext,
    });

    const embeddingModel = String(body.embedding_model || body.embeddingModel || "").trim();
    /** @type {{ model: string, raw: unknown } | null} */
    let embeddingLoaded: { model: string, raw: unknown } | null = null;
    let embeddingWarning = "";
    if (embeddingModel) {
      try {
        embeddingLoaded = await loadLmStudioAuxModel(embeddingModel, signal);
      } catch (error) {
        embeddingWarning = (error as Error).message || String(error);
      }
    }

    send(res, 200, JSON.stringify({
      model: loadedModelName(data, model),
      context_length: loadedModelContext(data, contextConfig.contextLength),
      max_context_length: contextConfig.maxContext,
      max_context_source: contextConfig.maxContextSource,
      embedding_model: embeddingLoaded?.model || "",
      embedding_warning: embeddingWarning,
      thinking_override: thinkingOverride,
      raw: data,
    }), {
      "Content-Type": "application/json",
    });
  } catch (error) {
    if ((error as ErrorLike)?.name === "AbortError") return;
    // No model load was tried when the body was rejected, so the caller must
    // not read a load failure that did not occur.
    if (respondIfClientError(res, error)) return;
    send(res, 502, JSON.stringify({
      error: "Model load failed",
      detail: (error as Error).message,
    }), {
      "Content-Type": "application/json",
    });
  }
}

export { handleModelsLoad };
