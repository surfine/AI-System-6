// POST /api/cmf/export-usdz



import type { IncomingMessage, ServerResponse } from "node:http";
import { send, sendJson, readJsonBody, requestSignal } from "../lib/http.ts";
import { runCmfJob } from "../cmf/worker-runner.ts";
import { sessionFromRequest } from "../security/public-session.ts";

const USDZ_MIME_TYPE = "model/vnd.usdz+zip";

async function handleCmfExportUsdz(req: IncomingMessage, res: ServerResponse) {
  try {
    const body = await readJsonBody(req, { limitBytes: 256 * 1024 });
    const signal = requestSignal(req, res);
    const result = await runCmfJob({
      operation: "export",
      recipe: body.recipe || body,
      renderOptions: body.render || body,
      sessionKey: sessionFromRequest(req)?.nonce || req.socket.remoteAddress || "local",
      signal,
      testControls: body._test,
    });
    if (signal.aborted) return;
    send(res, 200, result.buffer, {
      "Content-Type": result.contentType || USDZ_MIME_TYPE,
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "Cache-Control": "no-store",
      "X-CMF-Split-Count": String(result.stats.splitCount || 0),
      "X-CMF-Shared-Color-Count": String(result.stats.sharedColorCount || 0),
    });
  } catch (error) {
    if (res.destroyed) return;
    const status = error && typeof error === "object" && "statusCode" in error ? Number(error.statusCode) || 500 : 500;
    sendJson(res, status, {
      error: "CMF USDZ export failed",
      code: (error as { code?: string } | null)?.code || "cmf_export_failed",
      detail: error && typeof error === "object" && "message" in error ? String(error.message) : String(error),
    });
  }
}

export { handleCmfExportUsdz };
