// POST /api/models/load-embedding
//
// Loads an auxiliary embedding model into LM Studio. The shorter
// sibling of /api/models/load: no context-config validation, no
// embedding-chained side-effect, no cross-route loadedLmStudioModelInfo
// update.
//
// Behavior parity with root server.js:
// - Accepts model name from any of `model`, `embedding_model`,
//   `embeddingModel`.
// - Missing model returns 400 with { error: "Missing embedding model" }.
// - Non-LM-Studio providers ("ollama", "custom") return 200 with
//   { loaded: true, model } WITHOUT actually contacting any server.
// - LM Studio path delegates to loadLmStudioAuxModel and returns
//   { loaded: true, model, raw }.
// - AbortError swallowed silently.
// - Outer 502 carries { error: "Embedding model load failed", detail }.



import type { IncomingMessage, ServerResponse } from "node:http";
import { send, readJsonBody, requestSignal, respondIfClientError } from "../lib/http.ts";
import { loadLmStudioAuxModel } from "../lmstudio.ts";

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

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleModelsLoadEmbedding(req: IncomingMessage, res: ServerResponse) {
  const signal = requestSignal(req, res);

  try {
    const body = await readJsonBody(req);
    const provider = body._local_provider || "lm-studio";
    const model = String(body.model || body.embedding_model || body.embeddingModel || "").trim();

    if (!model) {
      send(res, 400, JSON.stringify({ error: "Missing embedding model" }), {
        "Content-Type": "application/json",
      });
      return;
    }

    if (provider === "ollama" || provider === "custom") {
      send(res, 200, JSON.stringify({ loaded: true, model }), {
        "Content-Type": "application/json",
      });
      return;
    }

    const loaded = await loadLmStudioAuxModel(model, signal);
    send(res, 200, JSON.stringify({
      loaded: true,
      model: loaded?.model || model,
      raw: loaded?.raw || null,
    }), {
      "Content-Type": "application/json",
    });
  } catch (error) {
    if ((error as ErrorLike)?.name === "AbortError") return;
    // No model load was tried when the body was rejected, so the caller must
    // not read a load failure that did not occur.
    if (respondIfClientError(res, error)) return;
    send(res, 502, JSON.stringify({
      error: "Embedding model load failed",
      detail: (error as Error).message,
    }), {
      "Content-Type": "application/json",
    });
  }
}

export { handleModelsLoadEmbedding };
