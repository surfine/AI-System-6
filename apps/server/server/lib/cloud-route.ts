

// Public-deployment cloud preflight shared by the server-side model routes
// (bureaucracy captions, Endfield ask). /api/cloud/chat keeps its own inline
// copy so the browser chat surface stays decoupled; this helper mirrors that
// contract for routes that call the model on the server: BYOK key when the
// browser supplied one, otherwise the shared allowance (server key plus the
// daily budget reservation), the public model allowlist, and the public base
// URL. Local deployments never call this helper.

import type { IncomingMessage } from "node:http";
import { isPublicDeployment } from "../runtime-profile.ts";
import { resolveCloudCredential } from "../credential-vault.ts";
import { sessionFromRequest } from "../security/public-session.ts";
import {
  pseudonymousCloudUserId,
  reserveSharedCloudRequest,
  sharedCloudBudgetConfig,
} from "../shared-cloud-budget.ts";
import {
  DEEPSEEK_PUBLIC_BASE_URL,
  cloudAuthHeaders,
  isDeepSeekCloudModelId,
  normalizeCloudModelId,
  resolveCloudTarget,
  sharedAnthropicModel,
  sharedCloudProvider,
} from "../cloud.ts";
import { ANTHROPIC_BASE_URL } from "../anthropic-messages.ts";

/**
 * Build a structured model-route error that carries the HTTP status, machine
 * code, retry hint, and a user-facing warning the route handler can forward.
 *
 * @param {number} status
 * @param {string} code
 * @param {number} retryAfter
 * @param {string} detail
 * @param {string} warning
 * @returns {Error & { statusCode?: number, code?: string, warning?: string, retryAfter?: number }}
 */
type CloudRouteError = Error & { statusCode?: number; code?: string; warning?: string; retryAfter?: number };

function cloudRouteError(status: number, code: string, retryAfter: number, detail: string, warning: string): CloudRouteError {
  const error: CloudRouteError = new Error(detail);
  error.statusCode = status;
  error.code = code;
  error.warning = warning;
  if (retryAfter > 0) error.retryAfter = retryAfter;
  return error;
}

/**
 * The model-call payload a route hands to the cloud. The helper meters the
 * shared allowance, so it reads and writes `max_tokens` and `user_id`. Every
 * other field stays as the caller built it.
 *
 */
// Only the metered fields are named; a caller's own payload type (with its
// messages, stream flag and so on) passes through as P.
interface CloudCallPayload {
  model?: string;
  max_tokens?: number;
  user_id?: string;
}

interface PublicCloudCallOptions<P extends CloudCallPayload> {
  reserve?: boolean;
  deepSeekOnly?: boolean;
  credentialId?: string;
  suppliedApiKey?: string;
  requestedBaseUrl?: string;
  model?: string;
  payload: P;
  req?: IncomingMessage;
}

/**
 * Resolve how a server-side model route should call the cloud on the public
 * deployment: the browser-supplied BYOK key when one is present, otherwise the
 * shared allowance with a budget reservation. Failures throw the structured
 * error from `cloudRouteError`, so callers forward `statusCode` / `code` /
 * `warning` straight from their existing catch blocks.
 *
 * @param {object} options
 * @param {boolean} [options.reserve]
 * @param {boolean} [options.deepSeekOnly] The route needs a DeepSeek-only API (web search), so the shared allowance answers on the DeepSeek track whatever the owner chose.
 * @param {string} [options.credentialId]
 * @param {string} [options.suppliedApiKey]
 * @param {string} [options.requestedBaseUrl] Ignored publicly; kept for caller compatibility.
 * @param {string} [options.model]
 * @param {CloudCallPayload} options.payload
 * @param {import("node:http").IncomingMessage} [options.req]
 * Resolves to the key, base URL, pinned address, model, the caller's payload
 * (with the metered fields set), auth headers, the track, and the shared
 * allowance reservation (null with a visitor's own key).
 */
async function preparePublicCloudCall<P extends CloudCallPayload>({
  credentialId = "",
  suppliedApiKey = "",
  requestedBaseUrl: _requestedBaseUrl = "",
  model = "deepseek-flash",
  payload,
  req,
  reserve = true,
  deepSeekOnly = false,
}: PublicCloudCallOptions<P>) {
  // The helper writes only the metered fields; `payload` itself goes back to the caller as P.
  const metered: CloudCallPayload = payload;
  if (!isPublicDeployment) {
    throw new Error("preparePublicCloudCall is only for the public deployment");
  }

  const suppliedPublicApiKey = String(suppliedApiKey || "").trim();
  const usingSharedCloud = !suppliedPublicApiKey;
  // The shared allowance answers on the owner's chosen track; a visitor's own
  // key is a DeepSeek key and always goes to DeepSeek.
  const sharedAnthropic = usingSharedCloud && !deepSeekOnly && sharedCloudProvider() === "anthropic";
  const cloudTarget = await resolveCloudTarget(sharedAnthropic ? ANTHROPIC_BASE_URL : DEEPSEEK_PUBLIC_BASE_URL);
  const apiKey = String(await resolveCloudCredential({
    credentialId,
    provider: sharedAnthropic ? "anthropic" : "deepseek",
    targetBaseUrl: cloudTarget.baseUrl,
    suppliedApiKey: suppliedPublicApiKey,
    allowSupplied: true,
  })).trim();
  const modelName = sharedAnthropic ? sharedAnthropicModel() : normalizeCloudModelId(model || "deepseek-flash");

  if (!sharedAnthropic && !isDeepSeekCloudModelId(modelName)) {
    throw cloudRouteError(
      400,
      "unsupported_model",
      0,
      "Unsupported public cloud model",
      "该模型不在公网可用模型列表中，请在 Control Panel 选择 DeepSeek Flash 或 V4 Pro。"
    );
  }

  const publicSession = sessionFromRequest(req);
  const sessionNonce = publicSession?.nonce || "";
  const sessionUserId = pseudonymousCloudUserId(sessionNonce);

  if (!apiKey) {
    throw cloudRouteError(
      usingSharedCloud ? 503 : 400,
      usingSharedCloud ? "shared_cloud_budget_unavailable" : "missing_byok_key",
      0,
      usingSharedCloud
        ? "The site has no shared cloud key configured"
        : "Missing API key",
      "缺少云端 API 密钥，请在 Control Panel 的云端模型设置里填写。"
    );
  }

  // Every caller sends cloud.payload as built; on the Anthropic track it names the shared Claude model.
  if (sharedAnthropic) metered.model = modelName;

  let reservation: ReturnType<typeof reserveSharedCloudRequest> | null = null;
  if (usingSharedCloud) {
    metered.max_tokens = Math.min(
      Number.isFinite(Number(metered.max_tokens)) ? Number(metered.max_tokens) : 1800,
      sharedCloudBudgetConfig().maxOutputTokens
    );
    metered.user_id = sessionUserId;
    if (reserve) {
      try {
        reservation = reserveSharedCloudRequest({ sessionNonce, payload });
      } catch (error) {
        throw cloudRouteError(
          503,
          "shared_cloud_budget_unavailable",
          60,
          String((error as { message?: unknown } | null)?.message || "Shared cloud allowance is temporarily unavailable"),
          "共享云端额度暂时不可用，请稍后再试，或在 Control Panel 配置自己的密钥。"
        );
      }
      if (!reservation.ok) {
        throw cloudRouteError(
          reservation.code === "shared_cloud_input_too_large" ? 413 : 429,
          reservation.code,
          reservation.retryAfter || 0,
          reservation.detail,
          "共享云端额度已用完，请明天再试，或在 Control Panel 配置自己的密钥。"
        );
      }
    }
  } else {
    metered.user_id = sessionUserId;
  }

  const provider: "anthropic" | "deepseek" = sharedAnthropic ? "anthropic" : "deepseek";
  return {
    apiKey,
    baseUrl: cloudTarget.baseUrl,
    pinnedAddress: cloudTarget.address,
    pinnedFamily: cloudTarget.family,
    model: modelName,
    // user_id was set on every path above.
    payload: payload as P & { user_id: string },
    authHeaders: cloudAuthHeaders(apiKey),
    usingSharedCloud,
    provider,
    reservation: usingSharedCloud && reservation?.ok ? reservation : null,
  };
}

export type { CloudCallPayload, CloudRouteError };
export { preparePublicCloudCall };
