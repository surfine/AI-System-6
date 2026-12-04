// POST /api/cloud/embeddings
//
// Forwards an OpenAI-compatible embeddings request to the configured
// cloud provider (DeepSeek by default). When the cloud call fails and
// the client supplied local fallback hints in the body, the route
// retries against the local LM Studio / Ollama endpoint.
//
// Behavior parity with root server-cloud.js:
// - Strips client-only underscore-prefixed fields (_cloud_*, _local_*)
//   from the payload before forwarding, after pulling them into
//   locals.
// - Treats both a non-OK upstream status and a non-JSON content-type
//   as cloud failure.
// - Builds the local fallback payload as { model, input } only —
//   every other field from the original cloud payload is dropped.
// - The final 502 reports the CLOUD error message even when the
//   local fallback was attempted and also failed (the local error is
//   only logged).
// - AbortError is swallowed silently.
// - Two console.log / console.error lines are preserved verbatim:
//     "[cloud-embeddings] model:" / "has_key:"
//     "[cloud-embeddings] Cloud embedding failed, falling back to local. Error:"
//     "[cloud-embeddings] Local embedding fallback also failed:"
//   These show up in operator logs and are part of the contract.



import type { IncomingMessage, ServerResponse } from "node:http";
import { send, readJsonBody, requestSignal, withTimeoutSignal } from "../lib/http.ts";
import { postJsonWithFallback } from "../lib/fetch.ts";
import { getLocalUrls } from "../lib/local-urls.ts";
import {
  cloudAuthHeaders,
  DEEPSEEK_BASE_URL_DEFAULT,
  DEEPSEEK_PUBLIC_BASE_URL,
  isDeepSeekCloudModelId,
  resolveCloudTarget,
} from "../cloud.ts";
import { isPublicDeployment } from "../runtime-profile.ts";
import { resolveCloudCredential } from "../credential-vault.ts";
import { embeddingsRelayConfig } from "../embeddings-relay.ts";

// A thrown value as these handlers read it: an Error, maybe carrying HTTP fields.
type RouteError = Error & { statusCode?: number; code?: string; retryAfter?: number; warning?: string };

/**
 * Ask the Pages deployment's embeddings route, which owns the Workers AI binding
 * and the allowance that pays for it. Returns null when the relay is not
 * configured, or when it could not answer — the caller then keeps the old chain
 * (provider, then LM Studio), so a relay outage costs quality, not function.
 */
async function relayEmbeddings(
  relay: { url: string; token: string; instance: string },
  payload: { input?: unknown; model?: unknown },
  signal: AbortSignal,
) {
  try {
    const response = await fetch(relay.url, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        "x-ai-system6-embeddings-relay": relay.token,
        "x-ai-system6-embeddings-relay-instance": relay.instance,
      },
      body: JSON.stringify({ input: payload.input, model: payload.model || "" }),
    });
    if (!response.ok) {
      console.warn("[cloud-embeddings] Relay refused:", response.status, await response.text().catch(() => ""));
      return null;
    }
    const data = (await response.json()) as { data?: unknown[] } | null;
    if (!data || !Array.isArray(data.data) || !data.data.length) {
      console.warn("[cloud-embeddings] Relay answered without vectors.");
      return null;
    }
    return data;
  } catch (error) {
    console.warn("[cloud-embeddings] Relay unavailable:", String((error as Error | null)?.message || error));
    return null;
  }
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleCloudEmbeddings(req: IncomingMessage, res: ServerResponse) {
  const timeoutHandle = withTimeoutSignal(requestSignal(req, res), 120000);
  const signal = timeoutHandle.signal;

  try {
    const raw = await readJsonBody(req, { limitBytes: 512 * 1024 });
    // The public deployment has no provider that can embed; the relay is its own
    // backend. A local install keeps the provider and LM Studio path below.
    const relay = isPublicDeployment ? embeddingsRelayConfig() : null;
    if (relay) {
      const relayed = await relayEmbeddings(relay, raw, signal);
      if (relayed) {
        send(res, 200, JSON.stringify(relayed), { "Content-Type": "application/json" });
        return;
      }
    }
    const requestedBaseUrl = isPublicDeployment
      ? DEEPSEEK_PUBLIC_BASE_URL
      : raw._cloud_base_url || DEEPSEEK_BASE_URL_DEFAULT;
    const cloudTarget = await resolveCloudTarget(requestedBaseUrl);
    const baseUrl = cloudTarget.baseUrl;
    const apiKey = await resolveCloudCredential({
      credentialId: raw._cloud_credential_id,
      provider: "deepseek",
      targetBaseUrl: baseUrl,
      suppliedApiKey: raw._cloud_api_key,
      allowSupplied: isPublicDeployment,
    });
    const targetUrl = `${baseUrl}/v1/embeddings`;

    const localProvider = raw._local_provider;
    const localEndpoint = raw._local_endpoint;
    const localModel = raw._local_model;

    if (raw._cloud_model) raw.model = raw._cloud_model;
    delete raw._cloud_api_key;
    delete raw._cloud_credential_id;
    delete raw._cloud_model;
    delete raw._cloud_base_url;
    delete raw._local_provider;
    delete raw._local_endpoint;
    delete raw._local_model;

    const payload = raw;
    if (!apiKey) {
      send(res, 400, JSON.stringify({
        error: "Missing API key",
        code: "missing_byok_key",
      }), { "Content-Type": "application/json" });
      return;
    }
    if (
      isPublicDeployment
      && !isDeepSeekCloudModelId(payload.model)
    ) {
      send(res, 400, JSON.stringify({
        error: "Unsupported public cloud model",
        code: "unsupported_model",
      }), { "Content-Type": "application/json" });
      return;
    }
    console.log("[cloud-embeddings] model:", payload.model, "has_key:", !!apiKey);

    let useFallback = false;
    let fallbackError: Error | null = null;

    try {
      const authHeaders = cloudAuthHeaders(apiKey);
      const { response: upstream } = await postJsonWithFallback(
        targetUrl,
        payload,
        signal,
        authHeaders,
        {
          maxBytes: 16 * 1024 * 1024,
          pinnedAddress: cloudTarget.address,
          pinnedFamily: cloudTarget.family,
        }
      );
      const text = await upstream.text();
      const contentType = upstream.headers.get("content-type") || "application/json";

      if (!upstream.ok || !contentType.includes("application/json")) {
        useFallback = true;
        fallbackError = new Error(`Cloud API returned status ${upstream.status}.`);
      } else {
        send(res, upstream.status, text, {
          "Content-Type": "application/json",
        });
        return;
      }
    } catch (error) {
      if ((error as RouteError)?.name === "AbortError") return;
      useFallback = true;
      fallbackError = (error as Error);
    }

    if (useFallback) {
      if (localProvider && localModel) {
        console.log(
          "[cloud-embeddings] Cloud embedding failed, falling back to local. Error:",
          (fallbackError as Error).message
        );
        try {
          const localPayload = {
            model: localModel,
            input: payload.input,
          };
          const { embeddingsUrl } = getLocalUrls(localProvider, localEndpoint);
          const { response: localUpstream } = await postJsonWithFallback(embeddingsUrl, localPayload, signal);
          const localText = await localUpstream.text();
          send(res, localUpstream.status, localText, {
            "Content-Type": localUpstream.headers.get("content-type") || "application/json",
          });
          return;
        } catch (localError) {
          console.error(
            "[cloud-embeddings] Local embedding fallback also failed:",
            (localError as Error).message
          );
        }
      }

      send(res, 502, JSON.stringify({
        error: "Cloud embeddings proxy failed",
        detail: (fallbackError as Error).message,
      }), { "Content-Type": "application/json" });
    }
  } catch (error) {
    if ((error as RouteError)?.name === "AbortError") return;
    const status = Number((error as RouteError)?.statusCode) || 502;
    send(res, status, JSON.stringify({
      error: status < 500 ? (error as Error).message : "Cloud embeddings proxy failed",
      code: String((error as RouteError)?.code || "cloud_embeddings_failed"),
    }), { "Content-Type": "application/json" });
  } finally {
    timeoutHandle.cleanup();
  }
}

export { handleCloudEmbeddings };
