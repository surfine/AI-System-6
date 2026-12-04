// HTTP fetch primitives and high-level fetch-with-fallback helpers.
//
// Behavior parity with root server.js:
// - nodePostJson / nodeGetText use shared keep-alive Agents and
//   propagate AbortSignal by calling request.destroy on abort.
// - proxyJsonStream pipes the upstream response into the caller's
//   res, defaulting content-type to text/event-stream and writing the
//   no-cache / keep-alive headers in the same order.
// - nodeGetText follows up to 5 redirects; redirect handling can be
//   disabled with options.followRedirects = false.
// - nodeGetTextViaProxy uses the cached HttpsProxyAgent and applies
//   the same redirect rules.
// - postJsonWithFallback short-circuits to nodePostJson for loopback
//   targets, otherwise tries global fetch and falls back to
//   nodePostJson on any error.
// - getTextWithFallback / getTextOnceWithFallback try the configured
//   proxy first, fall back to nodeGetText for pkg-loopback targets,
//   then try global fetch with a final nodeGetText fallback. Aborted
//   signals propagate without retry.



import { isSubscriptionCliUrl, subscriptionCliResponse } from "../subscription-cli.ts";
import { anthropicChatResponse, isAnthropicUrl } from "../anthropic-messages.ts";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import { once } from "node:events";
import { StringDecoder } from "node:string_decoder";

import { decodeResponseText } from "./charset.ts";
import {
  isLoopbackUrl,
  shouldAvoidNodeFetchForTarget,
  proxyUrlForTarget,
  httpProxyAgentFor,
} from "./proxy.ts";

const sharedAgentOptions = {
  keepAlive: true,
  maxSockets: 16,
  maxFreeSockets: 4,
  timeout: 120000,
};
const httpAgent = new http.Agent(sharedAgentOptions);
const httpsAgent = new https.Agent(sharedAgentOptions);

/** Address pinning: connect to this address instead of resolving the name again. */
interface PinOptions {
  pinnedAddress?: string;
  pinnedFamily?: number;
}

interface TextFetchOptions extends PinOptions {
  followRedirects?: boolean;
  maxBytes?: number;
  /** resolve with `buffer` and no decoded text */
  binary?: boolean;
}

/** Options of the direct node POST helpers. */
interface NodePostOptions extends PinOptions {
  maxBytes?: number;
  /** A proxy agent; when set, no address is pinned. */
  agent?: http.Agent;
  onRequest?: () => void;
}

/** Options of the streaming proxy helpers that write to a ServerResponse. */
interface StreamProxyOptions extends PinOptions {
  maxBytes?: number;
  /** Upstream chunks: the node stream has no encoding set, so they are Buffers. */
  onData?: (chunk: Buffer) => void;
  onRequest?: () => void;
  onBeforeEnd?: () => void;
}

/** The fetch-shaped answer of the buffered node POST helpers. */
interface NodeJsonResponse {
  ok: boolean;
  status: number;
  headers: { get: (name: string) => string };
  text: () => Promise<string>;
}

/** nodePostJsonStream: the same, with the upstream stream as `body`. */
interface NodeJsonStreamResponse extends NodeJsonResponse {
  body: http.IncomingMessage;
}

/** The answer of the node GET helpers. */
interface NodeTextResponse {
  ok: boolean;
  status: number;
  headers: http.IncomingHttpHeaders;
  text: string;
  buffer?: Buffer;
}

/** A fetch Response whose text() is read under a byte limit. */
interface BoundedFetchResponse {
  ok: boolean;
  status: number;
  headers: Headers;
  text: () => Promise<string>;
  body: Response["body"];
  clone?: () => BoundedFetchResponse;
}

/**
 * What postJsonWithFallback answers with, whichever transport ran: a fetch
 * Response, a byte-limited wrapper of one, a node-transport answer, or a
 * subscription-CLI / Anthropic adapter Response. Only the node transport lacks
 * `statusText`, `clone` and (unless streamed) `body`.
 */
interface UpstreamResponse {
  ok: boolean;
  status: number;
  statusText?: string;
  headers: { get: (name: string) => string | null };
  text: () => Promise<string>;
  body?: AsyncIterable<Uint8Array> | null;
  clone?: () => UpstreamResponse;
}

/**
 * Extra request headers. A caller may build them with optional keys
 * (`cloudAuthHeaders` leaves Authorization out when there is no key), so the
 * type admits undefined; at run time an absent key is absent, not undefined.
 */
type ExtraHeaders = Readonly<Record<string, string | undefined>>;

/** A header source: fetch Headers (with `.get`) or Node's IncomingHttpHeaders. */
type HeaderSource =
  | { get: (name: string) => string | null | undefined }
  | Record<string, string | string[] | undefined>
  | null
  | undefined;

/**
 * SNI name for an outgoing TLS request. Node refuses an IP address as the
 * server name, so an endpoint written as `https://10.0.0.4:8443` throws
 * before the socket opens unless the name is left out.
 *
 * @param {URL} parsed
 * @returns {string | undefined}
 */
function tlsServerName(parsed: URL): string | undefined {
  if (parsed.protocol !== "https:") return undefined;
  return net.isIP(parsed.hostname) ? undefined : parsed.hostname;
}

function pinnedLookup(options: PinOptions = {}): net.LookupFunction | undefined {
  const pinnedAddress = options.pinnedAddress;
  if (!pinnedAddress) return undefined;
  return (_hostname, lookupOptions, callback) => {
    const family = Number(options.pinnedFamily) || net.isIP(pinnedAddress);
    if (lookupOptions?.all) {
      callback(null, [{ address: pinnedAddress, family }]);
    } else {
      callback(null, pinnedAddress, family);
    }
  };
}

// T is the event shape the caller expects; each event is parsed JSON, unchecked.
function createSseJsonParser<T = unknown>(onEvent: (event: T) => void): { push: (chunk: unknown) => void; end: () => void } {
  const decoder = new StringDecoder("utf8");
  let buffer = "";
  let dataLines: string[] = [];

  const dispatch = () => {
    if (!dataLines.length) return;
    const raw = dataLines.join("\n").trim();
    dataLines = [];
    if (!raw || raw === "[DONE]") return;
    try {
      onEvent(JSON.parse(raw));
    } catch {}
  };
  const consumeLine = (line: string) => {
    const normalized = line.endsWith("\r") ? line.slice(0, -1) : line;
    if (!normalized) {
      dispatch();
      return;
    }
    if (normalized.startsWith("data:")) dataLines.push(normalized.slice(5).trimStart());
  };
  const consume = (text: string) => {
    buffer += text;
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      consumeLine(buffer.slice(0, newline));
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf("\n");
    }
  };

  return {
    push(chunk: unknown) {
      consume(decoder.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk || ""))));
    },
    end() {
      consume(decoder.end());
      if (buffer) consumeLine(buffer);
      buffer = "";
      dispatch();
    },
  };
}

/**
 * @param {number | undefined} maxBytes
 * @returns {number | undefined}
 */
function normalizedMaxBytes(maxBytes: number | undefined): number | undefined {
  if (maxBytes === undefined) return undefined;
  if (!Number.isFinite(maxBytes) || maxBytes < 0) {
    throw new TypeError("maxBytes must be a non-negative finite number.");
  }
  return Math.floor(maxBytes);
}

/**
 * @param {number} maxBytes
 * @returns {Error & { code: string, statusCode: number, maxBytes: number }}
 */
type ResponseTooLargeError = Error & { code: string; statusCode: number; maxBytes: number | undefined };

// maxBytes is undefined only on the decode path below when no limit was set
// (zlib then has no output cap and cannot raise ERR_BUFFER_TOO_LARGE).
function responseTooLargeError(maxBytes: number | undefined): ResponseTooLargeError {
  const error = new Error(`Upstream response exceeded the ${maxBytes} byte limit.`) as ResponseTooLargeError;
  error.code = "ERR_RESPONSE_TOO_LARGE";
  error.statusCode = 413;
  error.maxBytes = maxBytes;
  return error;
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
function isResponseTooLargeError(error: unknown): boolean {
  return (error as { code?: unknown } | null | undefined)?.code === "ERR_RESPONSE_TOO_LARGE";
}

/**
 * Consume a fetch Response body while enforcing a byte limit during
 * download. The byte count is over the wire-decoded body bytes, before
 * decoding into a JavaScript string. The bytes are read rather than taken
 * from `response.text()` so the body can be decoded with the charset the
 * response declares — `Response.text()` always assumes UTF-8.
 *
 * @param {Response} response
 * @param {number | undefined} maxBytes
 * @returns {Promise<string>}
 */
async function readFetchText(response: Response, maxBytes: number | undefined): Promise<string> {
  const limit = normalizedMaxBytes(maxBytes);
  const contentType = headerValue(response.headers, "content-type");
  if (limit === undefined) {
    return decodeResponseText(Buffer.from(await response.arrayBuffer()), contentType);
  }

  const contentLength = Number(response.headers.get("content-length") || 0);
  if (Number.isFinite(contentLength) && contentLength > limit) {
    await response.body?.cancel().catch(() => {});
    throw responseTooLargeError(limit);
  }

  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > limit) {
        await reader.cancel().catch(() => {});
        throw responseTooLargeError(limit);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return decodeResponseText(Buffer.from(body.buffer, body.byteOffset, body.byteLength), contentType);
}

/**
 * Read a header value from either a fetch-style Headers-like object
 * (with `.get`) or a Node IncomingHttpHeaders dictionary. Mirrors the
 * root `headerValue`.
 *
 * @param {HeaderSource} headers
 * @param {string} name
 * @returns {string}
 */
function headerValue(headers: HeaderSource, name: string): string {
  if (!headers) return "";
  if (typeof headers.get === "function") return headers.get(name) || "";
  const record = headers as Record<string, string | string[] | undefined>;
  // Node keeps only set-cookie as an array; no caller asks this helper for it.
  return (record[String(name).toLowerCase()] || record[name] || "") as string;
}

/**
 * Decode response bytes from the direct Node HTTP path. Some old archive
 * snapshots contain a gzip body even when the replay response has lost its
 * Content-Encoding header, so the gzip magic bytes are also recognized.
 *
 * @param {Buffer} buffer
 * @param {HeaderSource} headers
 * @param {number | undefined} maxBytes
 * @returns {string}
 */
function decodeTextBuffer(buffer: Buffer, headers: HeaderSource, maxBytes: number | undefined): string {
  const encoding = String(headerValue(headers, "content-encoding") || "").toLowerCase();
  const decodeOptions = maxBytes === undefined
    ? undefined
    : { maxOutputLength: Math.max(1, maxBytes) };
  let decoded = buffer;
  try {
    if (encoding.includes("br")) {
      decoded = zlib.brotliDecompressSync(buffer, decodeOptions);
    } else if (encoding.includes("gzip") || (buffer[0] === 0x1f && buffer[1] === 0x8b)) {
      decoded = zlib.gunzipSync(buffer, decodeOptions);
    } else if (encoding.includes("deflate")) {
      decoded = zlib.inflateSync(buffer, decodeOptions);
    }
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === "ERR_BUFFER_TOO_LARGE") {
      throw responseTooLargeError(maxBytes);
    }
    throw error;
  }
  if (maxBytes !== undefined && decoded.byteLength > maxBytes) {
    throw responseTooLargeError(maxBytes);
  }
  return decodeResponseText(decoded, headerValue(headers, "content-type"));
}

/**
 * Read an upstream node response to the end as text, with the same
 * size limit as the buffered POST/GET helpers.
 *
 * @param {import("node:http").IncomingMessage} response
 * @param {number | undefined} maxBytes
 * @returns {Promise<string>}
 */
function readIncomingText(response: http.IncomingMessage, maxBytes: number | undefined): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;
    response.on("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buffer.length;
      if (maxBytes !== undefined && totalBytes > maxBytes) {
        settled = true;
        const error = responseTooLargeError(maxBytes);
        response.destroy(error);
        reject(error);
        return;
      }
      chunks.push(buffer);
    });
    response.on("error", (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
    response.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
  });
}

/**
 * Direct POST via the node http/https client. Resolves to a
 * fetch-like response with a `.headers.get(name)` accessor and an
 * async `.text()`. Mirrors `nodePostJson`.
 *
 * @param {string} targetUrl
 * @param {unknown} payload
 * @param {AbortSignal | null | undefined} signal
 * @param {Record<string, string>} [extraHeaders]
 * @returns {Promise<{
 *   ok: boolean,
 *   status: number,
 *   headers: { get: (name: string) => string },
 *   text: () => Promise<string>,
 * }>}
 */
function nodePostJson(
  targetUrl: string,
  payload: unknown,
  signal: AbortSignal | null | undefined,
  extraHeaders: ExtraHeaders = {},
  options: NodePostOptions = {}
): Promise<NodeJsonResponse> {
  const maxBytes = normalizedMaxBytes(options.maxBytes);
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const body = JSON.stringify(payload);
    const isHttps = parsed.protocol === "https:";
    const client = isHttps ? https : http;
    const request = client.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method: "POST",
        agent: options.agent || (isHttps ? httpsAgent : httpAgent),
        servername: tlsServerName(parsed),
        lookup: options.agent ? undefined : pinnedLookup(options),
        headers: {
          "Content-Type": "application/json",
          ...extraHeaders,
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (response) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        let settled = false;
        response.on("data", (chunk: Buffer | string) => {
          if (settled) return;
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buffer.length;
          if (maxBytes !== undefined && totalBytes > maxBytes) {
            settled = true;
            const error = responseTooLargeError(maxBytes);
            response.destroy(error);
            reject(error);
            return;
          }
          chunks.push(buffer);
        });
        response.on("error", (error) => {
          if (settled) return;
          settled = true;
          reject(error);
        });
        response.on("end", () => {
          if (settled) return;
          settled = true;
          const text = Buffer.concat(chunks).toString("utf8");
          const status = response.statusCode || 0;
          resolve({
            ok: status >= 200 && status < 300,
            status,
            headers: {
              get(name: string) {
                // Only set-cookie arrives as an array, and no caller reads it here.
                return (response.headers[String(name).toLowerCase()] || "") as string;
              },
            },
            text() {
              return Promise.resolve(text);
            },
          });
        });
      }
    );

    request.on("error", reject);
    if (typeof options.onRequest === "function") request.once("finish", options.onRequest);
    signal?.addEventListener("abort", () => request.destroy(new Error("Request aborted")), { once: true });
    request.end(body);
  });
}

/**
 * Direct POST via the node http/https client that resolves as soon as the
 * response headers arrive and exposes the upstream stream as `body`.
 *
 * `nodePostJson` buffers the whole response before it resolves, so an SSE
 * call routed through it loses every incremental event and hands the caller
 * a response with no `body` to iterate. Streaming callers use this instead;
 * `text()` still reads the rest of the stream for the error path.
 *
 * @param {string} targetUrl
 * @param {unknown} payload
 * @param {AbortSignal | null | undefined} signal
 * @param {Record<string, string>} [extraHeaders]
 * @returns {Promise<{
 *   ok: boolean,
 *   status: number,
 *   headers: { get: (name: string) => string },
 *   text: () => Promise<string>,
 *   body: import("node:http").IncomingMessage,
 * }>}
 */
function nodePostJsonStream(
  targetUrl: string,
  payload: unknown,
  signal: AbortSignal | null | undefined,
  extraHeaders: ExtraHeaders = {},
  options: NodePostOptions = {}
): Promise<NodeJsonStreamResponse> {
  const maxBytes = normalizedMaxBytes(options.maxBytes);
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const body = JSON.stringify(payload);
    const isHttps = parsed.protocol === "https:";
    const client = isHttps ? https : http;
    const request = client.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method: "POST",
        agent: options.agent || (isHttps ? httpsAgent : httpAgent),
        servername: tlsServerName(parsed),
        lookup: options.agent ? undefined : pinnedLookup(options),
        headers: {
          "Content-Type": "application/json",
          ...extraHeaders,
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (response) => {
        const status = response.statusCode || 0;
        resolve({
          ok: status >= 200 && status < 300,
          status,
          headers: {
            get(name: string) {
              // Only set-cookie arrives as an array, and no caller reads it here.
              return (response.headers[String(name).toLowerCase()] || "") as string;
            },
          },
          text() {
            return readIncomingText(response, maxBytes);
          },
          body: response,
        });
      }
    );

    request.on("error", reject);
    if (typeof options.onRequest === "function") request.once("finish", options.onRequest);
    signal?.addEventListener("abort", () => request.destroy(new Error("Request aborted")), { once: true });
    request.end(body);
  });
}

/**
 * @param {number} expectedBytes
 * @param {number} actualBytes
 * @returns {Error & { code: string, statusCode: number, expectedBytes: number, actualBytes: number }}
 */
type RequestLengthMismatchError = Error & { code: string; statusCode: number; expectedBytes: number; actualBytes: number };

function requestLengthMismatchError(expectedBytes: number, actualBytes: number): RequestLengthMismatchError {
  const error = new Error("Request body length did not match the declared Content-Length.") as RequestLengthMismatchError;
  error.code = "ERR_REQUEST_LENGTH_MISMATCH";
  error.statusCode = 400;
  error.expectedBytes = expectedBytes;
  error.actualBytes = actualBytes;
  return error;
}

/**
 * Send an async iterable through the direct Node client without buffering or
 * replaying it. The caller supplies the exact body length; this helper checks
 * the bytes while they are written and does not call `request.end()` unless
 * the count matches. `request.write()` backpressure is observed before the
 * next source chunk is requested.
 *
 * This is intentionally a single-transport primitive. File uploads cannot be
 * retried through fetch after the provider may already have accepted bytes.
 *
 * @param {string} targetUrl
 * @param {AsyncIterable<Buffer | Uint8Array | string> | Iterable<Buffer | Uint8Array | string> | null} body
 * @param {AbortSignal | null | undefined} signal
 * @param {Record<string, string>} [extraHeaders]
 * @param {{
 *   method?: "POST" | "DELETE",
 *   contentLength?: number,
 *   maxBytes?: number,
 *   pinnedAddress?: string,
 *   pinnedFamily?: number,
 *   onRequest?: () => void,
 * }} [options]
 * @returns {Promise<{
 *   ok: boolean,
 *   status: number,
 *   headers: { get: (name: string) => string },
 *   text: () => Promise<string>,
 * }>}
 */
function nodeRequestWithStream(
  targetUrl: string,
  body: AsyncIterable<Buffer | Uint8Array | string> | Iterable<Buffer | Uint8Array | string> | null,
  signal: AbortSignal | null | undefined,
  extraHeaders: ExtraHeaders = {},
  options: {
    method?: "POST" | "DELETE";
    contentLength?: number;
    maxBytes?: number;
    pinnedAddress?: string;
    pinnedFamily?: number;
    onRequest?: () => void;
  } = {}
): Promise<NodeJsonResponse> {
  const maxBytes = normalizedMaxBytes(options.maxBytes);
  const method = String(options.method || "POST").toUpperCase();
  if (!new Set(["POST", "DELETE"]).has(method)) {
    throw new TypeError("nodeRequestWithStream supports POST and DELETE requests only.");
  }
  const contentLength = options.contentLength === undefined
    ? undefined
    : normalizedMaxBytes(options.contentLength);

  return new Promise<NodeJsonResponse>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Request aborted"));
      return;
    }

    const parsed = new URL(targetUrl);
    const isHttps = parsed.protocol === "https:";
    if (!isHttps && parsed.protocol !== "http:") {
      reject(new TypeError("Streaming requests require an HTTP or HTTPS URL."));
      return;
    }
    const client = isHttps ? https : http;
    let settled = false;
    let upstream: http.IncomingMessage | null = null;

    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
    };
    const finishReject = (error: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      upstream?.destroy();
      reject(error);
    };
    const onAbort = () => {
      const error: Error & { code?: string } = new Error("Request aborted");
      error.code = "ERR_REQUEST_ABORTED";
      request.destroy(error);
    };

    const request = client.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        agent: isHttps ? httpsAgent : httpAgent,
        servername: tlsServerName(parsed),
        lookup: pinnedLookup(options),
        headers: {
          ...extraHeaders,
          ...(contentLength === undefined ? {} : { "Content-Length": contentLength }),
        },
      },
      (response) => {
        upstream = response;
        readIncomingText(response, maxBytes).then((text) => {
          if (settled) return;
          settled = true;
          cleanup();
          // An upstream may reject from headers before consuming the upload.
          // Stop pulling the caller's source once that response is complete.
          if (!request.writableEnded) request.destroy();
          const status = response.statusCode || 0;
          resolve({
            ok: status >= 200 && status < 300,
            status,
            headers: {
              get(name: string) {
                const value = response.headers[String(name).toLowerCase()];
                return Array.isArray(value) ? value.join(", ") : String(value || "");
              },
            },
            text() {
              return Promise.resolve(text);
            },
          });
        }, finishReject);
      }
    );

    request.once("error", finishReject);
    if (typeof options.onRequest === "function") request.once("finish", options.onRequest);
    signal?.addEventListener("abort", onAbort, { once: true });

    (async () => {
      let writtenBytes = 0;
      try {
        if (body) {
          for await (const chunk of body) {
            if (settled) return;
            if (signal?.aborted) throw new Error("Request aborted");
            let buffer: Buffer;
            if (Buffer.isBuffer(chunk)) buffer = chunk;
            else if (typeof chunk === "string") buffer = Buffer.from(chunk);
            else buffer = Buffer.from(chunk.buffer, chunk.byteOffset || 0, chunk.byteLength);
            if (!buffer.byteLength) continue;
            const nextBytes = writtenBytes + buffer.byteLength;
            if (contentLength !== undefined && nextBytes > contentLength) {
              throw requestLengthMismatchError(contentLength, nextBytes);
            }
            writtenBytes = nextBytes;
            if (!request.write(buffer)) {
              if (signal) await once(request, "drain", { signal });
              else await once(request, "drain");
            }
          }
        }
        if (contentLength !== undefined && writtenBytes !== contentLength) {
          throw requestLengthMismatchError(contentLength, writtenBytes);
        }
        if (settled) return;
        request.end();
      } catch (error) {
        request.destroy(error as Error);
      }
    })();
  });
}

function boundedFetchResponse(response: Response, maxBytes: number | undefined): Response | BoundedFetchResponse {
  const limit = normalizedMaxBytes(maxBytes);
  if (limit === undefined) return response;
  let textPromise: Promise<string> | null = null;
  const text = () => {
    textPromise ||= readFetchText(response, limit);
    return textPromise;
  };
  const wrapped: BoundedFetchResponse = {
    ok: response.ok,
    status: response.status,
    headers: response.headers,
    text,
    body: response.body,
  };
  wrapped.clone = () => wrapped;
  return wrapped;
}

/**
 * POST to `targetUrl` and pipe the upstream response into `res`.
 * Used for streaming chat / SSE proxies. Mirrors `proxyJsonStream`.
 *
 * @param {string} targetUrl
 * @param {unknown} payload
 * @param {AbortSignal | null | undefined} signal
 * @param {import("node:http").ServerResponse} res
 * @param {Record<string, string>} [extraHeaders]
 * @param {{ maxBytes?: number, onData?: (chunk: Buffer | string) => void, onRequest?: () => void, onBeforeEnd?: () => void, pinnedAddress?: string, pinnedFamily?: number }} [options]
 * @returns {Promise<boolean>}
 */
function proxyJsonStream(
  targetUrl: string,
  payload: unknown,
  signal: AbortSignal | null | undefined,
  res: http.ServerResponse,
  extraHeaders: ExtraHeaders = {},
  options: StreamProxyOptions = {}
): Promise<boolean> {
  if (isSubscriptionCliUrl(targetUrl)) return proxySubscriptionCliStream(targetUrl, payload, signal, res, options);
  if (isAnthropicUrl(targetUrl)) {
    return pipeResponseStream(() => anthropicChatResponse(targetUrl, payload, signal, {
      headers: extraHeaders as Record<string, string>, // see ExtraHeaders: no value is undefined at run time
      stream: true,
      postJson: anthropicTransport(options),
    }), res, options);
  }
  const maxBytes = normalizedMaxBytes(options.maxBytes);
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const body = JSON.stringify(payload);
    const isHttps = parsed.protocol === "https:";
    const client = isHttps ? https : http;
    const request = client.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method: "POST",
        agent: isHttps ? httpsAgent : httpAgent,
        servername: tlsServerName(parsed),
        lookup: pinnedLookup(options),
        headers: {
          "Content-Type": "application/json",
          ...extraHeaders,
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (upstream) => {
        let totalBytes = 0;
        let settled = false;
        const contentType = upstream.headers["content-type"] || "text/event-stream";
        res.writeHead(upstream.statusCode || 200, {
          "Content-Type": contentType,
          "Cache-Control": "no-cache",
          "Connection": "keep-alive",
        });
        upstream.on("data", (chunk: Buffer) => {
          if (settled) return;
          if (typeof options.onData === "function") {
            options.onData(chunk);
          }
          totalBytes += Buffer.isBuffer(chunk) ? chunk.byteLength : Buffer.byteLength(chunk);
          if (maxBytes !== undefined && totalBytes > maxBytes) {
            settled = true;
            upstream.destroy();
            res.destroy();
            resolve(false);
          }
        });
        upstream.pipe(res, { end: false });
        upstream.on("end", () => {
          if (settled) return;
          settled = true;
          try {
            if (typeof options.onBeforeEnd === "function") options.onBeforeEnd();
          } catch (error) {
            res.destroy();
            reject(error);
            return;
          }
          res.end();
          resolve(true);
        });
        upstream.on("error", (error) => {
          if (settled) return;
          settled = true;
          reject(error);
        });
      }
    );

    request.on("error", reject);
    if (typeof options.onRequest === "function") request.once("finish", options.onRequest);
    signal?.addEventListener("abort", () => request.destroy(new Error("Request aborted")), { once: true });
    request.end(body);
  });
}

/**
 * The streaming door for a subscription CLI: write the CLI's SSE answer to
 * `res` the way proxyJsonStream writes an upstream's, and resolve true once
 * it ended.
 *
 * @param {string} targetUrl
 * @param {unknown} payload
 * @param {AbortSignal | null | undefined} signal
 * @param {import("node:http").ServerResponse} res
 * @param {{ onRequest?: () => void, onData?: (chunk: Buffer) => void, onBeforeEnd?: () => void }} options
 */
function proxySubscriptionCliStream(
  targetUrl: string,
  payload: unknown,
  signal: AbortSignal | null | undefined,
  res: http.ServerResponse,
  options: StreamProxyOptions = {}
): Promise<boolean> {
  return pipeResponseStream(() => subscriptionCliResponse(targetUrl, payload, signal, { stream: true }), res, options);
}

/**
 * The OpenAI-shaped Messages adapter reaches Anthropic over the node
 * transport: through the Mac's proxy when one is set (resolveCloudTarget then
 * pinned nothing), otherwise at the address resolveCloudTarget pinned.
 *
 * @param {{ maxBytes?: number, pinnedAddress?: string, pinnedFamily?: number }} options
 */
function anthropicTransport(options: NodePostOptions = {}) {
  return async (
    url: string,
    body: unknown,
    signal: AbortSignal | null | undefined,
    headers: Record<string, string>,
    { streamResponse = false }: { streamResponse?: boolean } = {}
  ): Promise<{ response: NodeJsonResponse | NodeJsonStreamResponse }> => {
    const proxy = options.pinnedAddress ? null : proxyUrlForTarget(url);
    const transportOptions: NodePostOptions = {
      maxBytes: options.maxBytes,
      pinnedAddress: options.pinnedAddress,
      pinnedFamily: options.pinnedFamily,
      ...(proxy ? { agent: httpProxyAgentFor(proxy) } : {}),
    };
    return {
      response: streamResponse
        ? await nodePostJsonStream(url, body, signal, headers, transportOptions)
        : await nodePostJson(url, body, signal, headers, transportOptions),
    };
  };
}

/**
 * Write a Response-shaped answer made on this server (a subscription CLI run,
 * the Anthropic adapter) to `res` the way proxyJsonStream writes an
 * upstream's, and resolve true once it ended.
 *
 * @param {() => Promise<Response>} makeResponse
 * @param {import("node:http").ServerResponse} res
 * @param {{ onRequest?: () => void, onData?: (chunk: Buffer) => void, onBeforeEnd?: () => void }} options
 */
async function pipeResponseStream(
  makeResponse: () => Promise<Response>,
  res: http.ServerResponse,
  options: StreamProxyOptions = {}
): Promise<boolean> {
  if (typeof options.onRequest === "function") options.onRequest();
  const response = await makeResponse();
  res.writeHead(response.status, {
    "Content-Type": response.headers.get("content-type") || "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
  });
  if (!response.body) {
    res.end();
    return true;
  }
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = Buffer.from(value);
    if (typeof options.onData === "function") options.onData(chunk);
    res.write(chunk);
  }
  if (typeof options.onBeforeEnd === "function") options.onBeforeEnd();
  res.end();
  return true;
}

/**
 * Direct GET via the node http/https client. Follows up to 5
 * redirects unless `options.followRedirects === false`.
 * Mirrors `nodeGetText`.
 *
 * @param {string} targetUrl
 * @param {AbortSignal | null | undefined} signal
 * @param {Record<string, string>} [headers]
 * @param {number} [redirectCount]
 * @param {TextFetchOptions} [options]
 * @returns {Promise<{ ok: boolean, status: number, headers: import("node:http").IncomingHttpHeaders, text: string, buffer?: Buffer }>}
 */
function nodeGetText(
  targetUrl: string,
  signal: AbortSignal | null | undefined,
  headers: http.OutgoingHttpHeaders = { "Accept": "application/json" },
  redirectCount = 0,
  options: TextFetchOptions = {}
): Promise<NodeTextResponse> {
  const maxBytes = normalizedMaxBytes(options.maxBytes);
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Request aborted"));
      return;
    }
    const parsed = new URL(targetUrl);
    const isHttps = parsed.protocol === "https:";
    const client = isHttps ? https : http;
    const request = client.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method: "GET",
        agent: isHttps ? httpsAgent : httpAgent,
        headers,
        servername: tlsServerName(parsed),
        lookup: pinnedLookup(options),
      },
      (response) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        let settled = false;
        const contentLength = Number(response.headers["content-length"] || 0);
        if (maxBytes !== undefined && Number.isFinite(contentLength) && contentLength > maxBytes) {
          settled = true;
          const error = responseTooLargeError(maxBytes);
          response.destroy();
          reject(error);
          return;
        }
        response.on("data", (chunk: Buffer | string) => {
          if (settled) return;
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buffer.byteLength;
          if (maxBytes !== undefined && totalBytes > maxBytes) {
            settled = true;
            const error = responseTooLargeError(maxBytes);
            response.destroy(error);
            reject(error);
            return;
          }
          chunks.push(buffer);
        });
        response.on("error", (error) => {
          if (settled) return;
          settled = true;
          reject(error);
        });
        response.on("end", () => {
          if (settled) return;
          settled = true;
          const location = response.headers.location;
          const status = response.statusCode || 0;
          if (
            options.followRedirects !== false &&
            [301, 302, 303, 307, 308].includes(status) &&
            location &&
            redirectCount < 5
          ) {
            resolve(nodeGetText(new URL(location, targetUrl).href, signal, headers, redirectCount + 1, options));
            return;
          }
          // A caller that may receive a document rather than a page (Reader
          // opening a PDF link) asks for the bytes and decodes them itself.
          if (options.binary) {
            resolve({
              ok: status >= 200 && status < 300,
              status,
              headers: response.headers,
              text: "",
              buffer: Buffer.concat(chunks),
            });
            return;
          }
          let text: string;
          try {
            text = decodeTextBuffer(Buffer.concat(chunks), response.headers, maxBytes);
          } catch (error) {
            reject(error);
            return;
          }
          resolve({
            ok: status >= 200 && status < 300,
            status,
            headers: response.headers,
            text,
          });
        });
      }
    );

    request.on("error", reject);
    signal?.addEventListener("abort", () => request.destroy(new Error("Request aborted")), { once: true });
    request.end();
  });
}

/**
 * GET via the system HTTP proxy. Rejects if no proxy is configured.
 * Uses the cached HttpsProxyAgent. Mirrors `nodeGetTextViaProxy`.
 *
 * @param {string} targetUrl
 * @param {AbortSignal | null | undefined} signal
 * @param {Record<string, string>} [headers]
 * @param {number} [redirectCount]
 * @param {TextFetchOptions} [options]
 * @returns {Promise<{ ok: boolean, status: number, headers: import("node:http").IncomingHttpHeaders, text: string, buffer?: Buffer }>}
 */
function nodeGetTextViaProxy(
  targetUrl: string,
  signal: AbortSignal | null | undefined,
  headers: http.OutgoingHttpHeaders = { "Accept": "application/json" },
  redirectCount = 0,
  options: TextFetchOptions = {}
): Promise<NodeTextResponse> {
  if (signal?.aborted) return Promise.reject(new Error("Request aborted"));
  const maxBytes = normalizedMaxBytes(options.maxBytes);
  const proxy = proxyUrlForTarget(targetUrl);
  if (!proxy) return Promise.reject(new Error("No HTTP proxy configured."));
  const target = new URL(targetUrl);

  return new Promise<NodeTextResponse>((resolve, reject) => {
    const client = target.protocol === "https:" ? https : http;
    const requestOptions: http.RequestOptions = {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || (target.protocol === "https:" ? 443 : 80),
      path: `${target.pathname}${target.search}`,
      method: "GET",
      headers,
      agent: httpProxyAgentFor(proxy),
    };
    const request = client.request(
      requestOptions,
      (response) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        let settled = false;
        const contentLength = Number(response.headers["content-length"] || 0);
        if (maxBytes !== undefined && Number.isFinite(contentLength) && contentLength > maxBytes) {
          settled = true;
          const error = responseTooLargeError(maxBytes);
          response.destroy();
          reject(error);
          return;
        }
        response.on("data", (chunk: Buffer | string) => {
          if (settled) return;
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buffer.byteLength;
          if (maxBytes !== undefined && totalBytes > maxBytes) {
            settled = true;
            const error = responseTooLargeError(maxBytes);
            response.destroy(error);
            reject(error);
            return;
          }
          chunks.push(buffer);
        });
        response.on("error", (error) => {
          if (settled) return;
          settled = true;
          reject(error);
        });
        response.on("end", () => {
          if (settled) return;
          settled = true;
          const location = response.headers.location;
          const status = response.statusCode || 0;
          if (
            options.followRedirects !== false &&
            [301, 302, 303, 307, 308].includes(status) &&
            location &&
            redirectCount < 5
          ) {
            resolve(nodeGetTextViaProxy(new URL(location, targetUrl).href, signal, headers, redirectCount + 1, options));
            return;
          }
          if (options.binary) {
            resolve({
              ok: status >= 200 && status < 300,
              status,
              headers: response.headers,
              text: "",
              buffer: Buffer.concat(chunks),
            });
            return;
          }
          let text: string;
          try {
            text = decodeTextBuffer(Buffer.concat(chunks), response.headers, maxBytes);
          } catch (error) {
            reject(error);
            return;
          }
          resolve({
            ok: status >= 200 && status < 300,
            status,
            headers: response.headers,
            text,
          });
        });
      }
    );

    request.once("error", reject);
    signal?.addEventListener("abort", () => request.destroy(new Error("Request aborted")), { once: true });
    request.end();
  });
}

/**
 * POST JSON with one transport selected before bytes are written. A failed
 * POST is never replayed through a second transport because the first server
 * may already have processed it.
 *
 * Address pinning forces the node transport, which buffers by default. Set
 * `options.streamResponse` when the caller iterates `response.body` (SSE), or
 * the response arrives as one blob with no body.
 *
 * @param {string} targetUrl
 * @param {unknown} payload
 * @param {AbortSignal | null | undefined} signal
 * @param {Record<string, string>} [extraHeaders]
 * @param {{ maxBytes?: number, streamResponse?: boolean, pinnedAddress?: string, pinnedFamily?: number, onRequest?: () => void }} [options]
 * @returns {Promise<{
 *   response: UpstreamResponse,
 *   fallback: boolean,
 *   directLoopback?: boolean,
 *   transport: "fetch" | "node" | "subscription-cli" | "anthropic",
 * }>}
 */
async function postJsonWithFallback(
  targetUrl: string,
  payload: unknown,
  signal: AbortSignal | null | undefined,
  extraHeaders: ExtraHeaders = {},
  options: { maxBytes?: number; streamResponse?: boolean; pinnedAddress?: string; pinnedFamily?: number; onRequest?: () => void } = {}
): Promise<{
  response: UpstreamResponse;
  fallback: boolean;
  directLoopback?: boolean;
  transport: "fetch" | "node" | "subscription-cli" | "anthropic";
}> {
  // A subscription CLI provider has no HTTP server behind it: the sentinel
  // URL runs the CLI and answers in the same fetch shape (docs/SUBSCRIPTION-CLI.md).
  if (isSubscriptionCliUrl(targetUrl)) {
    if (typeof options.onRequest === "function") options.onRequest();
    return {
      response: await subscriptionCliResponse(targetUrl, payload, signal, { stream: Boolean(options.streamResponse || (payload as { stream?: unknown } | null)?.stream) }),
      fallback: false,
      transport: "subscription-cli" as const,
    };
  }
  if (isAnthropicUrl(targetUrl)) {
    if (typeof options.onRequest === "function") options.onRequest();
    return {
      response: await anthropicChatResponse(targetUrl, payload, signal, {
        headers: extraHeaders as Record<string, string>, // see ExtraHeaders: no value is undefined at run time
        stream: Boolean(options.streamResponse || (payload as { stream?: unknown } | null)?.stream),
        postJson: anthropicTransport(options),
      }),
      fallback: false,
      transport: "anthropic" as const,
    };
  }
  const forceNodeTransport =
    process.env.AI_SYSTEM6_HTTP_TRANSPORT === "node"
    || Boolean(options.pinnedAddress)
    || isLoopbackUrl(targetUrl)
    || shouldAvoidNodeFetchForTarget(targetUrl);
  if (forceNodeTransport) {
    return {
      response: options.streamResponse
        ? await nodePostJsonStream(targetUrl, payload, signal, extraHeaders, options)
        : await nodePostJson(targetUrl, payload, signal, extraHeaders, options),
      fallback: false,
      directLoopback: isLoopbackUrl(targetUrl),
      transport: "node" as const,
    };
  }

  const pending = fetch(targetUrl, {
    method: "POST",
    redirect: "error",
    signal: signal ?? undefined,
    headers: {
      "Content-Type": "application/json",
      ...(extraHeaders as Record<string, string>), // see ExtraHeaders
    },
    body: JSON.stringify(payload),
  });
  // The node transport reports "the request is on the wire" from the request's
  // own `finish` event. This transport has to report the same moment, or a
  // caller that keeps a shared-allowance reservation for a request that was
  // sent and then cut off would release it instead: the callback would never
  // run, and the call would look like one that never happened.
  if (typeof options.onRequest === "function") options.onRequest();
  return {
    response: boundedFetchResponse(await pending, options.maxBytes),
    fallback: false,
    transport: "fetch" as const,
  };
}

/**
 * GET text with proxy → node-fetch-avoidance → global fetch → node
 * http fallback. Follows redirects. Mirrors `getTextWithFallback`.
 *
 * @param {string} targetUrl
 * @param {AbortSignal | null | undefined} signal
 * @param {Record<string, string>} [headers]
 * @param {{ maxBytes?: number, pinnedAddress?: string, pinnedFamily?: number }} [options]
 * @returns {Promise<{ ok: boolean, status: number, headers: Headers | IncomingHttpHeaders, text: string }>}
 */
/** The answer of the fetch branch of the GET fallbacks. */
interface FetchTextResponse {
  ok: boolean;
  status: number;
  headers: Headers;
  text: string;
}

async function getTextWithFallback(
  targetUrl: string,
  signal: AbortSignal | null | undefined,
  headers: ExtraHeaders = { "Accept": "application/json" },
  options: { maxBytes?: number; pinnedAddress?: string; pinnedFamily?: number } = {}
): Promise<NodeTextResponse | FetchTextResponse> {
  const fetchOptions: TextFetchOptions = {
    maxBytes: normalizedMaxBytes(options.maxBytes),
    pinnedAddress: options.pinnedAddress,
    pinnedFamily: options.pinnedFamily,
  };
  if (fetchOptions.pinnedAddress) {
    return await nodeGetText(targetUrl, signal, headers, 0, fetchOptions);
  }
  if (proxyUrlForTarget(targetUrl)) {
    try {
      return await nodeGetTextViaProxy(targetUrl, signal, headers, 0, fetchOptions);
    } catch (proxyError) {
      if (signal?.aborted || isResponseTooLargeError(proxyError)) throw proxyError;
    }
  }

  if (shouldAvoidNodeFetchForTarget(targetUrl)) {
    return await nodeGetText(targetUrl, signal, headers, 0, fetchOptions);
  }

  try {
    const response = await fetch(targetUrl, {
      method: "GET",
      signal: signal ?? undefined,
      headers: headers as Record<string, string>, // see ExtraHeaders
    });
    return {
      ok: response.ok,
      status: response.status,
      headers: response.headers,
      text: await readFetchText(response, fetchOptions.maxBytes),
    };
  } catch (fetchError) {
    if (signal?.aborted || isResponseTooLargeError(fetchError)) throw fetchError;
    try {
      return await nodeGetText(targetUrl, signal, headers, 0, fetchOptions);
    } catch (nodeError) {
      const failure = nodeError as { cause?: unknown };
      failure.cause = failure.cause || fetchError;
      throw nodeError;
    }
  }
}

/**
 * Same as getTextWithFallback but with `redirect: "manual"` so the
 * caller can inspect 3xx Location headers. Mirrors
 * `getTextOnceWithFallback`.
 *
 * @param {string} targetUrl
 * @param {AbortSignal | null | undefined} signal
 * @param {Record<string, string>} [headers]
 * @param {{ maxBytes?: number, pinnedAddress?: string, pinnedFamily?: number }} [options]
 * @returns {Promise<{ ok: boolean, status: number, headers: Headers | IncomingHttpHeaders, text: string }>}
 */
async function getTextOnceWithFallback(
  targetUrl: string,
  signal: AbortSignal | null | undefined,
  headers: ExtraHeaders = { "Accept": "application/json" },
  options: { maxBytes?: number; pinnedAddress?: string; pinnedFamily?: number } = {}
): Promise<NodeTextResponse | FetchTextResponse> {
  const fetchOptions: TextFetchOptions = {
    followRedirects: false,
    maxBytes: normalizedMaxBytes(options.maxBytes),
    pinnedAddress: options.pinnedAddress,
    pinnedFamily: options.pinnedFamily,
  };
  if (fetchOptions.pinnedAddress) {
    return await nodeGetText(targetUrl, signal, headers, 0, fetchOptions);
  }
  if (proxyUrlForTarget(targetUrl)) {
    try {
      return await nodeGetTextViaProxy(targetUrl, signal, headers, 0, fetchOptions);
    } catch (proxyError) {
      if (signal?.aborted || isResponseTooLargeError(proxyError)) throw proxyError;
    }
  }

  if (shouldAvoidNodeFetchForTarget(targetUrl)) {
    return await nodeGetText(targetUrl, signal, headers, 0, fetchOptions);
  }

  try {
    const response = await fetch(targetUrl, {
      method: "GET",
      redirect: "manual",
      signal: signal ?? undefined,
      headers: headers as Record<string, string>, // see ExtraHeaders
    });
    return {
      ok: response.ok,
      status: response.status,
      headers: response.headers,
      text: await readFetchText(response, fetchOptions.maxBytes),
    };
  } catch (fetchError) {
    if (signal?.aborted || isResponseTooLargeError(fetchError)) throw fetchError;
    try {
      return await nodeGetText(targetUrl, signal, headers, 0, fetchOptions);
    } catch (nodeError) {
      const failure = nodeError as { cause?: unknown };
      failure.cause = failure.cause || fetchError;
      throw nodeError;
    }
  }
}

export type {
  BoundedFetchResponse,
  ExtraHeaders,
  UpstreamResponse,
  FetchTextResponse,
  HeaderSource,
  NodeJsonResponse,
  NodeJsonStreamResponse,
  NodePostOptions,
  NodeTextResponse,
  StreamProxyOptions,
  TextFetchOptions,
};
export {
  headerValue,
  decodeTextBuffer,
  nodePostJson,
  nodeRequestWithStream,
  nodeGetText,
  nodeGetTextViaProxy,
  proxyJsonStream,
  postJsonWithFallback,
  getTextWithFallback,
  getTextOnceWithFallback,
  responseTooLargeError,
  isResponseTooLargeError,
  requestLengthMismatchError,
  createSseJsonParser,
};
