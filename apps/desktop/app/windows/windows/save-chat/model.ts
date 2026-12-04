// What the Save Chat dialog says for each of its three modes (a chat, a
// temporary chat, a TeachText document): the title and the hint under the
// fields. Pure; the dialog's records and the two save operations stay in
// features/documents-chat.js and TeachText.

import { tr } from "../../../core/config.ts";

export function saveDialogTitle(mode: string): string {
  const isTeachText = mode === "teachtext";
  const isTemporaryChat = mode === "temporary-chat";
  return tr(isTeachText ? "save_text_title" : isTemporaryChat ? "clio_temporary_save_title" : "save_chat_title");
}

export function saveDialogHint(mode: string, messageCount: number, runCount: number): string {
  const isTeachText = mode === "teachtext";
  const isTemporaryChat = mode === "temporary-chat";
  return isTeachText
    ? tr("saved_text_hint")
    : isTemporaryChat
      ? tr("clio_temporary_save_preview", messageCount, runCount)
      : tr("saved_chats_hint");
}
