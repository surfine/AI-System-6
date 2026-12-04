// GET  /api/device-model/status
// POST /api/device-model/chat
// GET  /api/device-model/catalog        the built-in pack: size, license, state, memory gate
// POST /api/device-model/download       { id, consentBytes } -> SSE progress of the one download
// GET  /api/device-model/download       attach to the running download (SSE), else { download }
// DELETE /api/device-model/download     cancel it (SIGTERM to the download process)
//
// On-device models behind the AISystem6Intelligence helper: Apple's model by
// default, the built-in MLX model with `engine: "mlx"` (status with
// ?engine=mlx). Status is cached for about ten seconds and reads
// "helperMissing" when no helper is installed. Chat is SSE in the OpenAI delta
// shape the page's readers already parse, written as each token arrives (no
// buffering, no compression): the MLX engine sends deltas, Apple's model
// cumulative snapshots whose new suffix is sent. Requests go to the persistent
// helper (device-model.js); a client abort sends it a cancel message (the
// one-shot fallback gets SIGTERM). Only the ask-only task kinds in
// device-model.js are accepted, guardrails are assembled by
// applyChatTaskContract, and a guardrail violation is reported once in plain
// words and never retried.



import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson, readJsonBody, requestSignal, respondIfClientError } from "../lib/http.ts";
import {
  builtInModelStatus,
  combinedDeviceStatus,
  deviceChatRefusal,
  deviceOutputCheck,
  validationMetrics,
  buildBuiltInChatRequest,
  buildDeviceRequest,
  builtInCatalog,
  builtInDownloadRunning,
  cancelBuiltInDownload,
  downloadSnapshot,
  startBuiltInDownload,
  subscribeBuiltInDownload,
  checkContextBudget,
  deviceModelHelperPath,
  deviceModelStatus,
  mapHelperError,
  persistentHelperEnabled,
  planDeviceChat,
  prewarmServeHelper,
  sendToServeHelper,
  serveHelperRunning,
  spawnHelper,
} from "../device-model.ts";

// A thrown value as these handlers read it: an Error, maybe carrying HTTP fields.
type RouteError = Error & { statusCode?: number; code?: string; retryAfter?: number; warning?: string };
// One JSON line from the helper, as this route reads it.
interface HelperEvent {
  type?: unknown;
  text?: unknown;
  usage?: { promptTokens?: unknown; completionTokens?: unknown };
  pid?: unknown;
  memory?: unknown;
  code?: unknown;
  message?: unknown;
  reason?: string;
  finish?: unknown;
}
// The end-of-answer check for structured built-in tasks (null when none applies).
type OutputCheck = (text: string) => ReturnType<typeof deviceOutputCheck>;

const CHAT_TIMEOUT_MS = 120000;
const MODEL_ID = "apple-foundation-models";

/**
 * @param {import("node:http").IncomingMessage} _req
 * @param {import("node:http").ServerResponse} res
 */
async function handleDeviceModelStatus(_req: IncomingMessage, res: ServerResponse) {
  const engine = new URL(_req.url || "/", "http://localhost").searchParams.get("engine");
  if (engine === "mlx") {
    sendJson(res, 200, await builtInModelStatus(), { "Cache-Control": "no-store" });
    return;
  }
  // Apple's model at the top level (unchanged shape), the built-in model beside it.
  const [apple, builtIn] = await Promise.all([deviceModelStatus(), builtInModelStatus()]);
  sendJson(res, 200, combinedDeviceStatus(apple, builtIn), { "Cache-Control": "no-store" });
}

/**
 * @param {import("node:http").IncomingMessage} _req
 * @param {import("node:http").ServerResponse} res
 */
async function handleDeviceModelCatalog(_req: IncomingMessage, res: ServerResponse) {
  const catalog = await builtInCatalog();
  sendJson(res, 200, { ...catalog, download: downloadSnapshot() }, { "Cache-Control": "no-store" });
}

/**
 * Progress events for the one download, written as they arrive. A closed
 * connection stops the listening only: the download goes on and can be
 * re-attached to, because only the writer's Cancel stops it.
 *
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
function streamDownload(req: IncomingMessage, res: ServerResponse) {
  res.socket?.setNoDelay?.(true);
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders?.();
  const write = (event: unknown) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(event)}\n\n`); };
  const current = downloadSnapshot();
  write({ type: current?.state === "running" ? "progress" : current?.state || "idle", ...(current || {}) });
  if (!current || current.state !== "running") { res.end(); return; }
  const unsubscribe = subscribeBuiltInDownload((raw: unknown) => {
    const event = raw as { type?: unknown };
    write(event);
    if (event.type !== "progress") { unsubscribe(); res.end(); }
  });
  req.on("close", unsubscribe);
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleDeviceModelDownloadStart(req: IncomingMessage, res: ServerResponse) {
  try {
    const body = await readJsonBody(req);
    await startBuiltInDownload(body);
    streamDownload(req, res);
  } catch (error) {
    // The download's own refusals (consent, memory gate, no helper) are plain
    // answers, 4xx or 503, never a generic failure.
    const refused = error as (RouteError & { totalBytes?: unknown; reason?: unknown }) | null;
    const status = Number(refused?.statusCode);
    if (refused?.code && Number.isInteger(status) && status >= 400 && status < 600 && !res.headersSent) {
      sendJson(res, status, {
        code: String(refused.code),
        error: String(refused.message || "The model download was refused."),
        ...(refused.totalBytes ? { totalBytes: refused.totalBytes } : {}),
        ...(refused.reason ? { reason: String(refused.reason) } : {}),
      });
      return;
    }
    if (respondIfClientError(res, error)) return;
    if (!res.headersSent) sendJson(res, 502, { code: "device_failed", error: "The model download could not start." });
    else res.end();
  }
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
function handleDeviceModelDownloadAttach(req: IncomingMessage, res: ServerResponse) {
  if (builtInDownloadRunning()) { streamDownload(req, res); return; }
  sendJson(res, 200, { download: downloadSnapshot() }, { "Cache-Control": "no-store" });
}

/**
 * @param {import("node:http").IncomingMessage} _req
 * @param {import("node:http").ServerResponse} res
 */
function handleDeviceModelDownloadCancel(_req: IncomingMessage, res: ServerResponse) {
  sendJson(res, 200, { cancelled: cancelBuiltInDownload(), download: downloadSnapshot() }, { "Cache-Control": "no-store" });
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleDeviceModelChat(req: IncomingMessage, res: ServerResponse) {
  const signal = requestSignal(req, res);
  try {
    const body = await readJsonBody(req);
    // The plan and the refusals are pure (device-model.js) and shared with the
    // iOS shell; this route adds only the helper process around them.
    const built = planDeviceChat(body);
    const status = built.engine === "mlx" ? await builtInModelStatus() : await deviceModelStatus();
    const refusal = deviceChatRefusal(built, status);
    if (refusal) {
      sendJson(res, refusal.status, refusal.body);
      return;
    }
    const helper = deviceModelHelperPath();
    if (!helper) {
      sendJson(res, 503, { code: "device_unavailable", reason: "helperMissing", error: "The on-device model is not available." });
      return;
    }
    const modelId = built.modelId;
    if (built.engine === "mlx" && persistentHelperEnabled() && !serveHelperRunning(helper)) {
      prewarmServeHelper(helper, String((built.request as { model?: unknown }).model));
    }
    // Structured tasks on the built-in model are checked when the answer ends.
    const check: OutputCheck = (text) => deviceOutputCheck(built, text);
    if (!built.stream) {
      await answerAsJson(helper, built.request, signal, res, modelId, check);
    } else if (persistentHelperEnabled()) {
      await streamFromServeHelper(helper, built.request, signal, res, modelId, check);
    } else {
      await streamFromHelper(helper, built.request, signal, res, modelId, check);
    }
  } catch (error) {
    if ((error as RouteError)?.name === "AbortError") return;
    if (respondIfClientError(res, error)) return;
    if (!res.headersSent) sendJson(res, 502, { code: "device_failed", error: "The on-device model stopped without an answer." });
    else res.end();
  }
}

const noCheck: OutputCheck = (_text) => null;

/**
 * The SSE side of one answer: helper events in, OpenAI-shaped chunks out,
 * each written as soon as it arrives.
 *
 * @param {import("node:http").ServerResponse} res
 * @param {string} modelId
 * @param {() => void} onFinish
 */
function sseWriter(res: import("node:http").ServerResponse, modelId: string, onFinish: () => void, check: OutputCheck = noCheck) {
  const id = `chatcmpl-device-${Date.now().toString(36)}`;
  const created = Math.floor(Date.now() / 1000);
  let sent = "";
  let started = false;
  let finished = false;
  let nonMonotonic = false;
  const chunk = (delta: Record<string, unknown>, finish: string | null, extra: Record<string, unknown> = {}) => `data: ${JSON.stringify({
    id, object: "chat.completion.chunk", created, model: modelId,
    choices: [{ index: 0, delta, finish_reason: finish }],
    ...extra,
  })}\n\n`;
  const begin = () => {
    if (started) return;
    started = true;
    res.socket?.setNoDelay?.(true);
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders?.();
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    onFinish();
  };
  /**
   * @param {string} code
   * @param {string} message
   * @param {string} [reason]
   */
  const fail = (code: string, message: string, reason?: string) => {
    if (finished) return;
    const mapped = mapHelperError(code, message, reason);
    if (!started) {
      sendJson(res, mapped.status, mapped.body);
    } else if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ error: mapped.body })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    }
    finish();
  };
  const handle = (raw: unknown) => {
    const event = raw as HelperEvent | null;
    if (finished || !event || typeof event !== "object") return;
    if (event.type === "delta" && typeof event.text === "string") {
      if (!event.text) return;
      begin();
      sent += event.text;
      res.write(chunk({ content: event.text }, null));
    } else if (event.type === "snapshot" && typeof event.text === "string") {
      let common = 0;
      const limit = Math.min(sent.length, event.text.length);
      while (common < limit && sent[common] === event.text[common]) common += 1;
      if (common < sent.length) {
        // The model revised text already sent: a suffix delta would splice
        // the new tail onto the old head, so say "replace" with the whole text.
        nonMonotonic = true;
        begin();
        res.write(chunk({}, null, { ai_system6_replace: event.text }));
      } else {
        const delta = event.text.slice(common);
        if (delta) {
          begin();
          res.write(chunk({ content: delta }, null));
        }
      }
      sent = event.text;
    } else if (event.type === "done") {
      begin();
      // A repaired structured answer replaces what was streamed, before the
      // stop chunk, so the page's final text is the one that parses.
      const verdict = check(sent);
      if (verdict?.repaired) res.write(chunk({}, null, { ai_system6_replace: verdict.text }));
      const metrics: Record<string, unknown> = { model: modelId, non_monotonic_snapshots: nonMonotonic };
      if (verdict) metrics.validation = validationMetrics(verdict);
      if (event.usage && typeof event.usage === "object") metrics.usage = event.usage;
      if (Number.isInteger(event.pid)) metrics.helper_pid = event.pid;
      if (event.memory && typeof event.memory === "object") metrics.memory = event.memory;
      res.write(chunk({}, "stop", { ai_system6_metrics: metrics }));
      res.write("data: [DONE]\n\n");
      res.end();
      finish();
    } else if (event.type === "error") {
      fail(String(event.code || "other"), String(event.message || ""), event.reason);
    }
  };
  return { handle, fail, abandon: finish, isFinished: () => finished };
}

/**
 * One request on the persistent helper; a client abort or the timeout sends
 * a cancel message, never a signal.
 *
 * @param {string} helper
 * @param request
 * @param {AbortSignal} signal
 * @param {import("node:http").ServerResponse} res
 * @param {string} modelId
 */
function streamFromServeHelper(helper: string, request: unknown, signal: AbortSignal, res: import("node:http").ServerResponse, modelId: string, check: OutputCheck = noCheck) {
  return new Promise((resolve) => {
    let handle: ReturnType<typeof sendToServeHelper> | null = null;
    const writer = sseWriter(res, modelId, () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      handle?.finish();
      resolve(undefined);
    }, check);
    const onAbort = () => {
      handle?.cancel();
      // The client is gone: nothing more is written, the helper's remaining lines are dropped.
      writer.abandon();
    };
    const timer = setTimeout(() => {
      handle?.cancel();
      writer.fail("other", "timeout");
    }, CHAT_TIMEOUT_MS);
    if (signal.aborted) { clearTimeout(timer); resolve(undefined); return; }
    signal.addEventListener("abort", onAbort, { once: true });
    handle = sendToServeHelper(helper, { op: "chat", request }, {
      onEvent: (raw: unknown) => {
        const event = raw as HelperEvent;
        if (event.type === "error" && event.code === "cancelled") {
          writer.fail("other", "cancelled");
          return;
        }
        writer.handle(event);
      },
      onExit: (code: number | null) => writer.fail(code === 3 ? "unavailable" : code === 2 ? "badRequest" : "other", "helper exited"),
    });
  });
}

/**
 * A non-streaming general chat: the same helper answer collected into one
 * OpenAI chat.completion object, as /api/chat returns for stream: false.
 *
 * @param {string} helper
 * @param request
 * @param {AbortSignal} signal
 * @param {import("node:http").ServerResponse} res
 * @param {string} modelId
 */
function answerAsJson(helper: string, request: unknown, signal: AbortSignal, res: import("node:http").ServerResponse, modelId: string, check: OutputCheck = noCheck) {
  return new Promise((resolve) => {
    let text = "";
    let settled = false;
    let handle: ReturnType<typeof sendToServeHelper> | null = null;
    const finish = (status: number, body: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      handle?.finish();
      if (status && !res.headersSent && !res.writableEnded) sendJson(res, status, body);
      resolve(undefined);
    };
    const onAbort = () => { handle?.cancel(); finish(0, null); };
    const timer = setTimeout(() => {
      handle?.cancel();
      const mapped = mapHelperError("other", "timeout");
      finish(mapped.status, mapped.body);
    }, CHAT_TIMEOUT_MS);
    if (signal.aborted) { onAbort(); return; }
    signal.addEventListener("abort", onAbort, { once: true });
    handle = sendToServeHelper(helper, { op: "chat", request }, {
      onEvent: (raw: unknown) => {
        const event = raw as HelperEvent;
        if (event.type === "delta") text += String(event.text || "");
        else if (event.type === "snapshot") text = String(event.text || "");
        else if (event.type === "done") {
          const usage = event.usage || {};
          const verdict = check(text);
          if (verdict) text = verdict.text;
          finish(200, {
            id: `chatcmpl-device-${Date.now().toString(36)}`,
            object: "chat.completion",
            created: Math.floor(Date.now() / 1000),
            model: modelId,
            choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: event.finish === "length" ? "length" : "stop" }],
            usage: {
              prompt_tokens: Number(usage.promptTokens || 0),
              completion_tokens: Number(usage.completionTokens || 0),
              total_tokens: Number(usage.promptTokens || 0) + Number(usage.completionTokens || 0),
            },
            ai_system6_metrics: { model: modelId, usage, ...(verdict ? { validation: validationMetrics(verdict) } : {}) },
          });
        } else if (event.type === "error") {
          const mapped = mapHelperError(String(event.code || "other"), String(event.message || ""), event.reason);
          finish(mapped.status, mapped.body);
        }
      },
      onExit: (code: number | null) => {
        const mapped = mapHelperError(code === 3 ? "unavailable" : "other", "helper exited");
        finish(mapped.status, mapped.body);
      },
    });
  });
}

/**
 * The one-shot fallback: one helper process per request, SIGTERM on abort.
 *
 * @param {string} helper
 * @param request
 * @param {AbortSignal} signal
 * @param {import("node:http").ServerResponse} res
 * @param {string} [modelId]
 */
function streamFromHelper(helper: string, request: unknown, signal: AbortSignal, res: import("node:http").ServerResponse, modelId: string = MODEL_ID, check: OutputCheck = noCheck) {
  return new Promise((resolve) => {
    const child = spawnHelper(helper, ["chat"]);
    let buffer = "";
    const writer = sseWriter(res, modelId, () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      resolve(undefined);
    }, check);
    const onAbort = () => {
      child.kill("SIGTERM");
      writer.abandon();
    };
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      writer.fail("other", "timeout");
    }, CHAT_TIMEOUT_MS);
    if (signal.aborted) { onAbort(); return; }
    signal.addEventListener("abort", onAbort, { once: true });

    const handleLine = (line: string) => {
      if (!line.trim()) return;
      let event;
      try { event = JSON.parse(line); } catch { return; }
      writer.handle(event);
    };
    child.stdout.on("data", (data: Buffer) => {
      buffer += data;
      let newline;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        handleLine(line);
      }
    });
    child.on("error", () => writer.fail("other", "spawn"));
    child.on("close", (code: number | null) => {
      if (buffer.trim()) handleLine(buffer);
      buffer = "";
      if (writer.isFinished()) return;
      writer.fail(code === 3 ? "unavailable" : code === 2 ? "badRequest" : "other", "helper exited");
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(request));
  });
}

export {
  handleDeviceModelStatus,
  handleDeviceModelChat,
  handleDeviceModelCatalog,
  handleDeviceModelDownloadStart,
  handleDeviceModelDownloadAttach,
  handleDeviceModelDownloadCancel,
  mapHelperError,
  sseWriter,
};
