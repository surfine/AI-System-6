// GET /api/version
//
// Returns version / build / sourceCommit from the generated identity plus the
// runtime-resolved snapshotCommit and generatedAt. The runtime fields are
// never baked into git-tracked generated files.



import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson } from "../lib/http.ts";
import {
  appName,
  appVersion,
  appBuild,
  appSourceCommit,
  appSnapshotCommit,
  appGeneratedAt,
} from "../lib/build-info.ts";

/**
 * @param {import("node:http").IncomingMessage} _req
 * @param {import("node:http").ServerResponse} res
 */
function handleVersion(_req: IncomingMessage, res: ServerResponse) {
  sendJson(res, 200, {
    name: appName,
    version: appVersion,
    build: appBuild,
    sourceCommit: appSourceCommit,
    snapshotCommit: appSnapshotCommit,
    generatedAt: appGeneratedAt,
  });
}

export { handleVersion };
