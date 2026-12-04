// GET /api/cloud/models
//
// Returns the built-in cloud model registry. Same JSON shape as the
// root server-cloud.js handler: `{ models, source: "builtin" }`, plus
// `by_provider` for a provider whose list is not DeepSeek's (Anthropic, on
// the writer's own Mac only), so the page keeps no copy of it.



import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson } from "../lib/http.ts";
import { DEEPSEEK_CLOUD_MODELS } from "../cloud.ts";
import { ANTHROPIC_MODELS } from "../anthropic-messages.ts";
import { isPublicDeployment } from "../runtime-profile.ts";

/**
 * @param {import("node:http").IncomingMessage} _req
 * @param {import("node:http").ServerResponse} res
 */
function handleCloudModels(_req: IncomingMessage, res: ServerResponse) {
  sendJson(res, 200, {
    models: DEEPSEEK_CLOUD_MODELS,
    by_provider: isPublicDeployment ? {} : { anthropic: ANTHROPIC_MODELS },
    source: "builtin",
  });
}

export { handleCloudModels };
