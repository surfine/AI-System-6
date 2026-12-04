// What the Chat File window says about a saved chat: one article per message
// (who spoke, and the body markup the reader sees). The records, the lineage
// lookup and the Open / Insert / Download / Trash operations stay in
// features/documents-chat.ts; this only reads their shape.

import { clioTalkReplyReceiptKey, clioTalkReplyReceiptState } from "../../../core/chat-messages.ts";
import { tr } from "../../../core/config.ts";
import { normalizeClioImageInputs } from "../../../core/image-attachments.ts";
import { markdownToSystemHtml } from "../../../core/markdown.ts";
import { escapeHtml } from "../../../core/strings.ts";
import type { ChatImageInput, ChatMessage } from "../../../features/documents-chat.ts";

export interface TranscriptArticle {
  who: string;
  /** The reply as the desk's markdown renderer wrote it, then the image and state lines. */
  bodyHtml: string;
}

export function chatTranscriptArticles(messages: ChatMessage[]): TranscriptArticle[] {
  const imageOrigins = new Map<string | undefined, ChatImageInput>();
  messages.forEach((item) => {
    normalizeClioImageInputs(item?.imageInputs || []).forEach((input: ChatImageInput) => {
      imageOrigins.set(input.clientId, input);
    });
  });
  return messages.map((item) => {
    const states: string[] = [];
    if (item.role === "assistant" && (item.stopped || item.incomplete)) {
      const stateKey =
        item.finishReason === "length"
          ? "clio_reply_output_limit"
          : ["content_filter", "insufficient_system_resource"].includes(item.finishReason ?? "")
            ? "clio_reply_provider_stopped"
            : item.finishReason === "interrupted"
              ? "clio_reply_interrupted"
              : "clio_reply_stopped";
      states.push(tr(stateKey));
    }
    if (item.role === "user" && item.deliveryState === "failed") states.push(tr("clio_message_not_sent"));
    const receiptState = clioTalkReplyReceiptState(item);
    if (item.role === "assistant" && receiptState !== "temporary") {
      states.push(tr(clioTalkReplyReceiptKey(receiptState)));
    }
    const stateLine = states.length ? `<small>${states.map((state) => escapeHtml(state)).join(" · ")}</small>` : "";
    const imageIds = Array.isArray(item.imageInputIds)
      ? [...new Set(item.imageInputIds.map((id) => String(id || "")).filter(Boolean))]
      : [];
    const imageNames = imageIds.map(
      (id, index) => imageOrigins.get(id)?.name || `${tr("image_attachment")} ${index + 1}`,
    );
    const imageLine = imageNames.length
      ? `<small>${escapeHtml(tr("clio_message_images", imageNames.join(" · ")))}</small>`
      : "";
    return {
      who: `${item.role === "user" ? tr("you") : tr("assistant")}`,
      bodyHtml: `${markdownToSystemHtml(item.displayContent || item.content)}${imageLine}${stateLine}`,
    };
  });
}
