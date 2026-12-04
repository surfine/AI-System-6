// Lightweight liveness and readiness probes. These handlers deliberately avoid
// importing model, OCR, document, or rendering dependencies.



import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson } from "../lib/http.ts";
import { deploymentProfile } from "../runtime-profile.ts";
import { publicReadiness } from "../security/public-session.ts";

const startedAt = Date.now();

/**
 * @param {import("node:http").IncomingMessage} _req
 * @param {import("node:http").ServerResponse} res
 */
function handleHealth(_req: IncomingMessage, res: ServerResponse) {
  sendJson(res, 200, {
    status: "ok",
    profile: deploymentProfile,
    uptime_seconds: Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
  }, {
    "Cache-Control": "no-store",
  });
}

/**
 * The current server has no mandatory database or model dependency. Reaching
 * the dispatcher means it is ready to serve its configured route surface.
 *
 * @param {import("node:http").IncomingMessage} _req
 * @param {import("node:http").ServerResponse} res
 */
function handleReady(_req: IncomingMessage, res: ServerResponse) {
  const readiness = publicReadiness();
  sendJson(res, readiness.ready ? 200 : 503, {
    status: readiness.ready ? "ready" : "not_ready",
    profile: deploymentProfile,
    missing_configuration: readiness.missing,
  }, {
    "Cache-Control": "no-store",
  });
}

export { handleHealth, handleReady };
