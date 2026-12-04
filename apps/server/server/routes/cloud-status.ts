// POST /api/cloud/status
//
// Checks whether the configured cloud provider is reachable with the
// supplied API key, and (when reachable) reads the user balance. The
// balance lookup probes /v1/user/balance first and falls back to
// /user/balance for providers that expose the legacy path.
//
// Behavior parity with root server-cloud.js:
// - Missing API key short-circuits to a 400 with body
//   { error: "Missing API key", connected: false }.
// - Connectivity check uses GET /v1/models. Non-OK responses populate
//   `model_error` with the parsed error.message when the body is JSON,
//   else the raw text or the status code.
// - Balance check is only attempted when connectivity succeeds.
// - The balance shape is { currency, total, topped_up, granted,
//   is_available } pulled from balance_infos[0].
// - The outer catch returns 502 with { error, detail, connected: false }
//   and swallows AbortError.



import type { IncomingMessage, ServerResponse } from "node:http";
import { send, sendJson, readJsonBody, requestSignal, withTimeoutSignal } from "../lib/http.ts";
import { getTextOnceWithFallback } from "../lib/fetch.ts";
import {
  cloudAuthHeaders,
  DEEPSEEK_BASE_URL_DEFAULT,
  DEEPSEEK_PUBLIC_BASE_URL,
  resolveCloudTarget,
} from "../cloud.ts";
import { isPublicDeployment } from "../runtime-profile.ts";
import { resolveCloudCredential } from "../credential-vault.ts";
import { isAnthropicUrl } from "../anthropic-messages.ts";

// A thrown value as these handlers read it: an Error, maybe carrying HTTP fields.
type RouteError = Error & { statusCode?: number; code?: string; retryAfter?: number; warning?: string };

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleCloudStatus(req: IncomingMessage, res: ServerResponse) {
  const timeoutHandle = withTimeoutSignal(requestSignal(req, res), 30000);
  const signal = timeoutHandle.signal;

  try {
    const body = await readJsonBody(req, { limitBytes: 16 * 1024 });
    const usingSharedCloud = isPublicDeployment && !String(body.api_key || "").trim();
    const requestedBaseUrl = isPublicDeployment
      ? DEEPSEEK_PUBLIC_BASE_URL
      : body.base_url || DEEPSEEK_BASE_URL_DEFAULT;
    const cloudTarget = await resolveCloudTarget(requestedBaseUrl);
    const baseUrl = cloudTarget.baseUrl;
    const anthropic = isAnthropicUrl(baseUrl);
    const apiKey = String(await resolveCloudCredential({
      credentialId: body.credential_id,
      provider: anthropic ? "anthropic" : body.provider || "deepseek",
      targetBaseUrl: baseUrl,
      suppliedApiKey: body.api_key,
      allowSupplied: isPublicDeployment,
    })).trim();
    if (!apiKey) {
      sendJson(res, 400, { error: "Missing API key", connected: false });
      return;
    }

    // Anthropic takes its key in x-api-key and has no balance endpoint.
    const authHeaders = anthropic
      ? { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }
      : cloudAuthHeaders(apiKey);
    const fetchOptions = {
      maxBytes: 4 * 1024 * 1024,
      pinnedAddress: cloudTarget.address,
      pinnedFamily: cloudTarget.family,
    };

    let connected = false;
    let modelError: string | null = null;
    try {
      const modelResult = await getTextOnceWithFallback(
        `${baseUrl}/v1/models`,
        signal,
        {
          "Accept": "application/json",
          ...authHeaders,
        },
        fetchOptions
      );
      connected = modelResult.ok;
      if (!modelResult.ok) {
        try {
          const errObj = JSON.parse(modelResult.text);
          modelError = errObj?.error?.message || modelResult.text || `HTTP ${modelResult.status}`;
        } catch {
          modelError = modelResult.text || `HTTP ${modelResult.status}`;
        }
      }
    } catch (err) {
      modelError = (err as Error).message;
    }

    let balance: null | {
      currency: string,
      total: string,
      topped_up: string,
      granted: string,
      is_available: boolean,
    } = null;
    let balanceError: string | null = null;
    if (connected && !usingSharedCloud && !anthropic) {
      try {
        let balanceResult = await getTextOnceWithFallback(
          `${baseUrl}/v1/user/balance`,
          signal,
          {
            "Accept": "application/json",
            ...authHeaders,
          },
          fetchOptions
        );
        if (!balanceResult.ok && balanceResult.status === 404) {
          balanceResult = await getTextOnceWithFallback(
            `${baseUrl}/user/balance`,
            signal,
            {
              "Accept": "application/json",
              ...authHeaders,
            },
            fetchOptions
          );
        }
        if (balanceResult.ok) {
          try {
            const data = JSON.parse(balanceResult.text);
            const info = Array.isArray(data && data.balance_infos) ? data.balance_infos[0] : null;
            if (info) {
              balance = {
                currency: info.currency || "CNY",
                total: info.total_balance || "0",
                topped_up: info.topped_up_balance || "0",
                granted: info.granted_balance || "0",
                is_available: !!data.is_available,
              };
            }
          } catch {
            balanceError = "Could not parse balance response";
          }
        } else {
          balanceError = `HTTP ${balanceResult.status}`;
        }
      } catch (err) {
        balanceError = (err as Error).message;
      }
    }

    sendJson(res, 200, {
      connected,
      credential_mode: usingSharedCloud ? "shared" : "byok",
      model_error: modelError,
      balance,
      balance_error: balanceError,
    });
  } catch (error) {
    if ((error as RouteError)?.name === "AbortError") return;
    const status = Number((error as RouteError)?.statusCode) || 502;
    send(res, status, JSON.stringify({
      error: status < 500 ? (error as Error).message : "Cloud status check failed",
      code: String((error as RouteError)?.code || "cloud_status_failed"),
      connected: false,
    }), { "Content-Type": "application/json" });
  } finally {
    timeoutHandle.cleanup();
  }
}

export { handleCloudStatus };
