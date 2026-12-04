// GET /api/importer-status
//
// Returns the same JSON shape as the root server.js so client code
// that already polls the root endpoint can be repointed at apps/server/
// without changes.



import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson } from "../lib/http.ts";
import { getImporterStatus } from "../markitdown.ts";

/**
 * @param {import("node:http").IncomingMessage} _req
 * @param {import("node:http").ServerResponse} res
 */
async function handleImporterStatus(_req: IncomingMessage, res: ServerResponse) {
  const status = await getImporterStatus();
  sendJson(res, 200, status);
}

export { handleImporterStatus };
