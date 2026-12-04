

import type { IncomingMessage, ServerResponse } from "node:http";
import { readJsonBody, requestSignal, send } from "../lib/http.ts";
import {
  DEEPSEEK_BASE_URL_DEFAULT,
  normalizeCloudModelId,
  resolveCloudTarget,
} from "../cloud.ts";
import { resolveCloudCredential } from "../credential-vault.ts";
import { preparePublicCloudCall } from "../lib/cloud-route.ts";
import { isPublicDeployment } from "../runtime-profile.ts";
import { reserveSharedCloudRequest } from "../shared-cloud-budget.ts";
import { sessionFromRequest } from "../security/public-session.ts";
import {
  buildSrtFromBlocks,
  translateSubtitleBlocks,
} from "../importers/srt.ts";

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

/** A subtitle block as the page sends it; every field is optional. */
interface SubtitleBlockInput {
  number?: unknown;
  index?: unknown;
  start?: unknown;
  end?: unknown;
  timeline?: unknown;
  text?: unknown;
  textLines?: unknown;
  blockIndex?: unknown;
}

/**
 * @param {SubtitleBlockInput[]} blocks
 * @returns {Array<{
 *   blockIndex: number,
 *   number: string,
 *   timeline: string,
 *   start: string,
 *   end: string,
 *   textLines: string[],
 * }>}
 */
function normalizeSubtitleBlocks(blocks: SubtitleBlockInput[]) {
  return (Array.isArray(blocks) ? blocks : [])
    .map((block: SubtitleBlockInput, index) => {
      const number = String(block.number || block.index || index + 1);
      const start = String(block.start || "");
      const end = String(block.end || "");
      const timeline = String(block.timeline || (start && end ? `${start} --> ${end}` : ""));
      const text = String(block.text || "");
      const textLines = Array.isArray(block.textLines)
        ? block.textLines.map((line: unknown) => String(line || ""))
        : text.split(/\r?\n/);
      return {
        blockIndex: Number(block.blockIndex ?? index),
        number,
        timeline,
        start,
        end,
        textLines,
      };
    })
    .filter((block) => block.timeline && block.textLines.join("").trim());
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleSubtitlesTranslate(req: IncomingMessage, res: ServerResponse) {
  const signal = requestSignal(req, res);
  try {
    const body = await readJsonBody(req);
    const mode = String(body.mode || "").toLowerCase() === "tw" ? "tw" : "en";
    const blocks = normalizeSubtitleBlocks(body.blocks);
    if (!blocks.length) {
      send(res, 400, JSON.stringify({ error: "No subtitle blocks" }), { "Content-Type": "application/json" });
      return;
    }

    // Without the cloud route this translates through a local model. The
    // public host has none and never will, so the attempt reached LM Studio's
    // own answer and the visitor was told to run "lms load" -- an instruction
    // for a program on a machine that is not theirs. Say the real cause here,
    // before the connection is opened.
    if (isPublicDeployment && !body._cloud_active) {
      send(res, 400, JSON.stringify({
        error: "Subtitle translation on this site needs the cloud model",
        code: "cloud_model_required",
        detail: "This site runs no local model. Turn on the cloud model in Control Panel, then translate again.",
      }), { "Content-Type": "application/json" });
      return;
    }

    const options: {
      cloudActive: boolean;
      cloudApiKey: string;
      cloudBaseUrl: string;
      cloudModel: string;
      signal: AbortSignal;
      cloudPinnedAddress?: string;
      cloudPinnedFamily?: number;
      beforeCloudCall?: (batchPayload: unknown) => unknown;
    } = {
      cloudActive: !!body._cloud_active,
      cloudApiKey: "",
      cloudBaseUrl: "",
      cloudModel: "",
      signal,
    };
    if (body._cloud_active) {
      if (isPublicDeployment) {
        // Representative payload so the shared allowance can meter the whole
        // job; the per-batch calls reuse the resolved key / base URL / model.
        const texts = blocks.map((block) => block.textLines.join("\n").trim()).filter(Boolean);
        const payload = {
          model: String(body._cloud_model || "deepseek-flash"),
          max_tokens: 1800,
          messages: [
            { role: "system", content: "subtitle" },
            { role: "user", content: JSON.stringify(texts) },
          ],
        };
        const cloud = await preparePublicCloudCall({
          credentialId: body._cloud_credential_id,
          suppliedApiKey: body._cloud_api_key,
          requestedBaseUrl: body._cloud_base_url,
          model: payload.model,
          payload,
          req,
          reserve: false,
        });
        options.cloudApiKey = cloud.apiKey;
        options.cloudBaseUrl = cloud.baseUrl;
        options.cloudPinnedAddress = cloud.pinnedAddress;
        options.cloudPinnedFamily = cloud.pinnedFamily;
        options.cloudModel = cloud.model;
        if (cloud.usingSharedCloud) {
          const sessionNonce = sessionFromRequest(req)?.nonce || "";
          options.beforeCloudCall = (batchPayload: unknown) => {
            const reservation = reserveSharedCloudRequest({ sessionNonce, payload: batchPayload });
            if (!reservation.ok) {
              // `ok: false` is the refusal shape; both shapes type `ok` as boolean.
              const refusal = reservation as Extract<typeof reservation, { detail: string }>;
              const error = (new Error(refusal.detail) as Error & { statusCode?: number, code?: string, retryAfter?: number });
              error.statusCode = refusal.code === "shared_cloud_input_too_large" ? 413 : 429;
              error.code = refusal.code;
              error.retryAfter = refusal.retryAfter;
              throw error;
            }
            return reservation;
          };
        }
      } else {
        const cloudTarget = await resolveCloudTarget(body._cloud_base_url || DEEPSEEK_BASE_URL_DEFAULT);
        options.cloudBaseUrl = cloudTarget.baseUrl;
        options.cloudPinnedAddress = cloudTarget.address;
        options.cloudPinnedFamily = cloudTarget.family;
        options.cloudApiKey = String(await resolveCloudCredential({
          credentialId: body._cloud_credential_id,
          provider: "deepseek",
          targetBaseUrl: options.cloudBaseUrl,
          suppliedApiKey: body._cloud_api_key,
          allowSupplied: false,
        })).trim();
        options.cloudModel = normalizeCloudModelId(body._cloud_model);
      }
    }
    const translatedTexts = await translateSubtitleBlocks(blocks, mode, options);
    if (signal.aborted) return;
    send(res, 200, JSON.stringify({
      mode,
      blockCount: blocks.length,
      srt: buildSrtFromBlocks(blocks, translatedTexts),
    }), { "Content-Type": "application/json" });
  } catch (error) {
    if (signal.aborted) return;
    const status = (error as ErrorLike)?.statusCode || 422;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (Number((error as ErrorLike)?.retryAfter) > 0) {
      headers["Retry-After"] = String((error as ErrorLike).retryAfter);
    }
    send(res, status, JSON.stringify({
      error: (error as ErrorLike)?.statusCode
        ? String((error as Error).message)
        : "Subtitle translation failed",
      ...((error as ErrorLike)?.code ? { code: (error as ErrorLike).code } : {}),
      ...((error as ErrorLike)?.warning ? { warning: (error as ErrorLike).warning } : {}),
      detail: (error as Error).message,
    }), headers);
  }
}

export { handleSubtitlesTranslate };
