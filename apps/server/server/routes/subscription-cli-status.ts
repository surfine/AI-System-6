// GET /api/subscription-cli/status
//
// Whether this Mac has the `claude` and `codex` command-line tools the
// subscription CLI providers run, their versions, and whether each is signed
// in. It never runs a model turn. Local profile only: the public deployment
// has no writer's CLI and the router leaves this route out of its table.



import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson } from "../lib/http.ts";
import { subscriptionCliStatus } from "../subscription-cli.ts";

/**
 * @param {import("node:http").IncomingMessage} _req
 * @param {import("node:http").ServerResponse} res
 */
async function handleSubscriptionCliStatus(_req: IncomingMessage, res: ServerResponse) {
  const [claude, codex] = await Promise.all([subscriptionCliStatus("claude"), subscriptionCliStatus("codex")]);
  // The binary path stays on the server: the page only needs to know it was found.
  const strip = <T extends { path?: unknown }>({ path: _path, ...rest }: T) => rest;
  sendJson(res, 200, { providers: [strip(claude), strip(codex)] });
}

export { handleSubscriptionCliStatus };
