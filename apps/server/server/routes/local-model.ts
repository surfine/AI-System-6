// GET | POST /api/local-model
//
// The desk page's own transport to the local model server (LM Studio, Ollama).
//
// The local desk and the Mac shell are served by this server on loopback, so a
// same-origin request can reach the visitor's own LM Studio from Node, where
// CORS does not apply. That is why the desk asks its own server: LM Studio's
// CORS switch is off by default, and a page-to-127.0.0.1:1234 fetch is then
// blocked before the model is ever asked. The public web build must keep
// talking to the visitor's loopback directly — its visitor's LM Studio is not
// this host's — so this route is local-only (it is not in the router's public
// allowlist) and the handler refuses in the public profile as well.
//
// The route is a transport, not a task: it forwards one allowlisted path to a
// loopback base URL and streams the answer back unchanged, so the browser
// client keeps owning payload shapes, API versions and error classification.
//
// Query: ?path=<upstream path>&provider=<lm-studio|ollama>&endpoint=<base url>
// Body:  forwarded byte for byte (POST).
// Reply: the upstream status, content-type and body, plus
//        `X-AI-System6-Local-Model: proxy`.
//
// A failure to open the upstream connection is this route's own answer:
// 502 { error, code: "lmstudio_unreachable" | "ollama_unreachable", detail }.
// The page tells the writer LM Studio is not running; it must not name CORS,
// which a server-to-server request never needs.



import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { send, sendJson, requestSignal } from "../lib/http.ts";
import { getLocalUrls } from "../lib/local-urls.ts";
import { deploymentProfile } from "../runtime-profile.ts";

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

const MARKER_HEADER = "X-AI-System6-Local-Model";
// The browser client's paths only. A proxy that took any path would be a
// general loopback fetcher behind one route; this list keeps it a model API.
const ALLOWED_PATHS = new Set([
  "/api/v1/models",
  "/api/v1/models/load",
  "/api/v1/models/unload",
  "/api/v1/chat",
  "/v1/models",
  "/v1/chat/completions",
  "/v1/responses",
  "/v1/embeddings",
  "/api/tags",
  "/api/ps",
  "/api/show",
]);
// A local vision turn ships its image inline; the desk downscales it before it
// gets here, so this ceiling is generous rather than a working limit.
const MAX_BODY_BYTES = 24 * 1024 * 1024;

/**
 * @param {import("node:http").IncomingMessage} req
 * @returns {Promise<Buffer>}
 */
async function readRequestBody(req: IncomingMessage) {
  const contentLength = Number(req.headers["content-length"] || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    const error: Error & { statusCode?: number } = new Error("Local model request body is too large.");
    error.statusCode = 413;
    throw error;
  }
  /** @type {Buffer[]} */
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const error: Error & { statusCode?: number } = new Error("Local model request body is too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Only the headers a model request needs. The browser's own cookie, origin and
 * fetch-metadata headers stay on this side of the loopback.
 * @param {import("node:http").IncomingMessage} req
 */
function forwardedHeaders(req: IncomingMessage) {
  /** @type {Record<string, string>} */
  const headers: Record<string, string> = {};
  for (const name of ["content-type", "accept", "authorization"]) {
    const value = req.headers[name];
    if (typeof value === "string" && value) headers[name] = value;
  }
  return headers;
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleLocalModel(req: IncomingMessage, res: ServerResponse) {
  // Defense in depth beside the router's public allowlist: this route addresses
  // the host's own loopback, which is never the public visitor's model server.
  if (deploymentProfile === "public") {
    sendJson(res, 404, { error: "Not found" });
    return;
  }

  const parsed = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const path = String(parsed.searchParams.get("path") || "");
  if (!ALLOWED_PATHS.has(path)) {
    sendJson(res, 400, {
      error: "Local model path is not allowed",
      code: "local_model_path_not_allowed",
    });
    return;
  }
  const provider = parsed.searchParams.get("provider") === "ollama" ? "ollama" : "lm-studio";
  const endpoint = parsed.searchParams.get("endpoint") || "";

  /** @type {string} */
  let target: string;
  try {
    target = `${getLocalUrls(provider, endpoint).baseUrl}${path}`;
  } catch (error) {
    sendJson(res, 400, {
      error: "Local model endpoint must be loopback",
      code: "lmstudio_loopback_required",
      detail: (error as Error).message,
    });
    return;
  }

  const signal = requestSignal(req, res);
  const method = String(req.method || "GET").toUpperCase();

  try {
    const body = method === "POST" ? await readRequestBody(req) : undefined;
    let upstream;
    try {
      upstream = await fetch(target, {
        method,
        headers: forwardedHeaders(req),
        body,
        signal,
        redirect: "error",
        cache: "no-store",
      });
    } catch (error) {
      if (signal.aborted) return;
      sendJson(res, 502, {
        error: "Local model server is not reachable",
        code: provider === "ollama" ? "ollama_unreachable" : "lmstudio_unreachable",
        detail: (error as Error).message,
      });
      return;
    }

    if (res.destroyed || res.writableEnded) return;
    res.writeHead(upstream.status, {
      "Content-Type": upstream.headers.get("content-type") || "application/json",
      "Cache-Control": "no-store",
      [MARKER_HEADER]: "proxy",
    });
    if (!upstream.body) {
      res.end();
      return;
    }
    const stream = Readable.fromWeb(upstream.body);
    stream.on("error", () => {
      if (!res.writableEnded) res.end();
    });
    stream.pipe(res);
  } catch (error) {
    if (signal.aborted || res.destroyed || res.writableEnded) return;
    const status = Number((error as ErrorLike)?.statusCode);
    if (Number.isInteger(status) && status >= 400 && status <= 499) {
      sendJson(res, status, {
        error: (error as Error).message,
        code: "local_model_request_invalid",
      });
      return;
    }
    send(res, 502, JSON.stringify({
      error: "Local model proxy failed",
      code: "local_model_proxy_failed",
      detail: (error as Error).message,
    }), { "Content-Type": "application/json" });
  }
}

export { handleLocalModel, ALLOWED_PATHS as LOCAL_MODEL_ALLOWED_PATHS };
