// POST /api/model-budget
//
// Computes the prompt-token cost and remaining output budget for a
// chat payload. Cloud models use a heuristic against the static
// context_length; LM Studio models use the SDK; on SDK failure the
// route falls back to the heuristic with several configurable
// context-length sources.
//
// Behavior parity with root server.js:
// - Same JSON shape and field order as calculateModelBudget.
// - AbortError swallowed silently.
// - Outer 502 carries { error: "Model budget failed", detail }.



import type { IncomingMessage, ServerResponse } from "node:http";
import { send, readJsonBody, respondIfClientError } from "../lib/http.ts";
import { calculateModelBudget } from "../lmstudio.ts";

/** Fields a caught failure may carry; anything thrown is read through this shape. */
type ErrorLike = {
  name?: string;
  message?: string;
  code?: string;
  statusCode?: number;
  status?: number;
  retryAfter?: number;
  [key: string]: unknown;
};

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleModelBudget(req: IncomingMessage, res: ServerResponse) {
  try {
    const body = await readJsonBody(req);
    send(res, 200, JSON.stringify(await calculateModelBudget(body)), {
      "Content-Type": "application/json",
    });
  } catch (error) {
    if ((error as ErrorLike)?.name === "AbortError") return;
    // No budget was calculated when the body itself was rejected, so the
    // caller must see the fault in its request, not a budget failure.
    if (respondIfClientError(res, error)) return;
    send(res, 502, JSON.stringify({
      error: "Model budget failed",
      detail: (error as Error).message,
    }), {
      "Content-Type": "application/json",
    });
  }
}

export { handleModelBudget };
