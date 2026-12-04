// POST /api/cmf/render-preview



import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson, readJsonBody, requestSignal } from "../lib/http.ts";
import { runCmfJob } from "../cmf/worker-runner.ts";
import { sessionFromRequest } from "../security/public-session.ts";

async function handleCmfRenderPreview(req: IncomingMessage, res: ServerResponse) {
  try {
    const body = await readJsonBody(req, { limitBytes: 256 * 1024 });
    const signal = requestSignal(req, res);
    const result = await runCmfJob({
      operation: "preview",
      recipe: body.recipe || body,
      viewName: body.viewName || body.view,
      renderOptions: body.render || body,
      sessionKey: sessionFromRequest(req)?.nonce || req.socket.remoteAddress || "local",
      signal,
      testControls: body._test,
    });
    if (signal.aborted) return;
    sendJson(res, 200, result, { "Cache-Control": "no-store" });
  } catch (error) {
    if (res.destroyed) return;
    const status = error && typeof error === "object" && "statusCode" in error ? Number(error.statusCode) || 500 : 500;
    sendJson(res, status, {
      error: "CMF preview rendering failed",
      code: (error as { code?: string } | null)?.code || "cmf_render_failed",
      detail: error && typeof error === "object" && "message" in error ? String(error.message) : String(error),
    });
  }
}

export { handleCmfRenderPreview };
