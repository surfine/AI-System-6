// GET /api/cmf/capabilities



import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson } from "../lib/http.ts";
import { getCapabilities } from "../cmf/service.ts";

function handleCmfCapabilities(req: IncomingMessage, res: ServerResponse) {
  sendJson(res, 200, getCapabilities(), { "Cache-Control": "no-store" });
}

export { handleCmfCapabilities };
