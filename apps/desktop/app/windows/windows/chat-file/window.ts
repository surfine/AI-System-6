// The Chat File window, whole: its title and message count, the transcript and
// the genealogy row, the empty note, the Open / Insert / DocMap / Download /
// Trash "Do Selected" controls and their two listeners (stack plan P3; method
// in internal/plans/P3-TS-WINDOW-TEMPLATE.md; M4 of
// internal/plans/DESK-TS-PREACT-MIGRATION-2026-12-02.md).
//
// Chat File is a boot window: its classic code rode features/documents-chat.js,
// so this entry (app/windows/chat-file.ts) is listed in the boot manifest right
// after the Documents window's. The listeners run from wireup.js through
// wireChatFileWindow().
//
// What it does not own, and why it stays classic:
//   - the records and the operations the controls run: openChatFile,
//     insertChatFileIntoPrompt, downloadChatFileMarkdown, moveChatFileToTrash,
//     normalizeChatFileMetadata and conversationLineage (features/
//     documents-chat.js): the Documents window, the menus and the rename
//     command call them too;
//   - Save Chat and Documents: windows of their own.

import { h } from "preact";
import {
  activeChatFileId,
  assignSelectedChatFileId,
  chatFileBodyEl,
  chatFileMetaEl,
  chatFiles,
  chatFileTitleEl,
  selectedChatFileId,
} from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import {
  type ChatDocumentFile,
  conversationLineage,
  downloadChatFileMarkdown,
  insertChatFileIntoPrompt,
  moveChatFileToTrash,
  normalizeChatFileMetadata,
  openChatFile,
  persistActiveChatFile,
} from "../../../features/documents-chat.ts";
import { isInActiveProject } from "../../../features/project-disk.ts";
import { StatusCell } from "../../islands/status-cell.tsx";
import { drawInto } from "../../slot.ts";
import { chatTranscriptArticles } from "./model.ts";
import { ChatFileBodyView, ChatFileEmptyView, type ChatLineageViewProps } from "./view.tsx";

export function paintChatFileTitle(text: string): void {
  if (chatFileTitleEl) drawInto(chatFileTitleEl, "chat-file:title", h(StatusCell, { text }));
}

function paintChatFileMeta(text: string): void {
  if (chatFileMetaEl) drawInto(chatFileMetaEl, "chat-file:meta", h(StatusCell, { text }));
}

export function syncChatFileActionControls() {
  const go = document.querySelector<HTMLButtonElement>("#chat-file-more-go");
  const select = document.querySelector<HTMLSelectElement>("#chat-file-more");
  const emptyNote = document.querySelector("#chat-file-empty-note");
  const hasFile = !!chatFiles.find(
    (item) => item.id === selectedChatFileId && item.type !== "text" && isInActiveProject(item),
  );
  const action = select?.value || "open";
  // Empty record is legal. Primary path without a file is still Open Chat → ClioTalk.
  const openChatOk = action === "open";
  if (go) {
    go.disabled = !hasFile && !openChatOk;
    if (!hasFile && openChatOk) {
      delete go.dataset.balloonHelpDisabled;
    } else {
      go.dataset.balloonHelpDisabled = "balloon_chat_file_empty_first";
    }
  }
  if (emptyNote) emptyNote.classList.toggle("is-hidden", hasFile);
}

export function runChatFileMoreAction() {
  const select = document.querySelector<HTMLSelectElement>("#chat-file-more");
  const action = select?.value || "open";
  const file = chatFiles.find(
    (item) => item.id === selectedChatFileId && item.type !== "text" && isInActiveProject(item),
  );
  if (!file) {
    if (action === "open") {
      window.AISystem6WindowManager.openWindow("assistant");
      setStatus(tr("open_chat"));
      return;
    }
    setStatus(tr("balloon_chat_file_empty_first"));
    return;
  }
  if (action === "open") return openChatFile();
  if (action === "insert") return insertChatFileIntoPrompt();
  if (action === "docmap") return window.AISystem6Actions.handleAction("make-docmap");
  if (action === "download") return downloadChatFileMarkdown();
  if (action === "trash") return moveChatFileToTrash();
}

export function renderChatFileEmptyState() {
  if (!chatFileBodyEl) return;
  // Goal #2/#6: keep Open Chat as an in-note primary so empty records do not
  // force hunting the More+Go row (that path still works for Insert/DocMap).
  // Detail line folds into the message so one view owns the empty shell.
  drawInto(
    chatFileBodyEl,
    "chat-file:body",
    h(ChatFileEmptyView, {
      message: String(`${tr("chat_file_empty")} — ${tr("chat_file_empty_detail")}`),
      actionLabel: String(tr("open_chat")),
      onAction: () => window.AISystem6Actions.handleAction("open-assistant"),
    }),
  );
  paintChatFileTitle(String(tr("chat_file_title")));
  paintChatFileMeta(String(tr("messages_count", 0)));
  const select = document.querySelector<HTMLSelectElement>("#chat-file-more");
  if (select) select.value = "open";
  syncChatFileActionControls();
}

function chatLineageProps(file: ChatDocumentFile): ChatLineageViewProps | null {
  const { parent, children, missingParentId } = conversationLineage(file);
  if (!parent && !children.length && !missingParentId) return null;
  return {
    label: tr("clio_genealogy"),
    parent: parent ? { text: tr("clio_open_parent", parent.name), open: () => openChatFileWindow(parent.id) } : null,
    missingParentText: !parent && missingParentId ? tr("parent_chat_file_unavailable") : null,
    branches: children.map((child) => ({
      text: tr("clio_open_branch", child.name),
      open: () => openChatFileWindow(child.id),
    })),
  };
}

export function openChatFileWindow(fileId: string | null | undefined): void {
  const file = chatFiles.find(
    (item): item is ChatDocumentFile => item.id === fileId && item.type !== "text" && isInActiveProject(item),
  );
  if (!file) {
    assignSelectedChatFileId(null);
    renderChatFileEmptyState();
    window.AISystem6WindowManager.openWindow("chatFile");
    return;
  }
  if (activeChatFileId && activeChatFileId !== file.id) persistActiveChatFile();
  normalizeChatFileMetadata(file);

  assignSelectedChatFileId(file.id);
  paintChatFileTitle(String(file.name));
  const lastActivity = new Date(file.updatedAt || file.createdAt || Date.now()).toLocaleString();
  paintChatFileMeta(
    String(
      `${tr("messages_count", file.messages.length)} · ${tr("clio_generation", Number(file.generation || 0))} · ${lastActivity}`,
    ),
  );
  drawInto(
    chatFileBodyEl,
    "chat-file:body",
    h(ChatFileBodyView, { lineage: chatLineageProps(file), articles: chatTranscriptArticles(file.messages) }),
  );
  document.querySelector("#chat-file-empty-note")?.classList.add("is-hidden");
  syncChatFileActionControls();
  window.AISystem6WindowManager.openWindow("chatFile");
  // The Open Recent row for the transcript now on screen carries the mark
  // that says so; without this the mark stays where it was.
  if (typeof updateMenuState === "function") updateMenuState();
}

let chatFileWired = false;

export function wireChatFileWindow(): void {
  if (chatFileWired) return;
  chatFileWired = true;
  document.querySelector("#chat-file-more-go")?.addEventListener("click", () => {
    runChatFileMoreAction();
  });
  document.querySelector("#chat-file-more")?.addEventListener("change", () => {
    syncChatFileActionControls();
  });
}

const chatFileWindow = {
  paintChatFileTitle,
  syncChatFileActionControls,
  runChatFileMoreAction,
  renderChatFileEmptyState,
  openChatFileWindow,
  wireChatFileWindow,
} as const;

export function installChatFileWindow(): void {
  Object.assign(window, chatFileWindow);
}
