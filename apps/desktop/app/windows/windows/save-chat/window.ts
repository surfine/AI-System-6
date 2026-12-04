// The Save Chat dialog, whole except for its two text fields: its title and
// hint, the Folder field's suggestions, and the three commands that open and
// close it (Save Chat, Save Text, Cancel). Stack plan P3; method in
// internal/plans/P3-TS-WINDOW-TEMPLATE.md; M4 of
// internal/plans/DESK-TS-PREACT-MIGRATION-2026-12-02.md.
//
// The File name and Folder inputs are typing surfaces (IME ruling 2026-11-17):
// they stay in the page's markup, are never drawn or replaced, and this file
// only reads and sets their value, readOnly and focus as the classic code did.
// What Preact draws sits beside them, never around them: the <h2> title, the
// <p> hint and the <datalist>'s options. The window has no IME test of its own
// (tests/e2e/ime-*.spec.mjs): converting those three parts changes no input.
// The form's submit listener stays in core/wireup.js, since it chooses between
// saving a chat and saving a TeachText document.
//
// Save Chat is a boot window: its classic code rode features/documents-chat.js,
// so this entry (app/windows/save-chat.ts) is listed in the boot manifest right
// after the Chat File window's, still before actions.js, which names
// openSaveChatDialog and closeSaveChatDialog.

import { h } from "preact";
import {
  assignPendingTeachTextSaveOptions,
  assignSaveDialogMode,
  chatFileNameInput,
  chatFolderNameInput,
  conversation,
  folderSuggestionsEl,
  saveChatHintEl,
  saveChatTitleEl,
  saveDialogMode,
  teachTextFolderInput,
} from "../../../../app.ts";
import { clioTalkTemporaryMode } from "../../../core/chat-messages.ts";
import { tr } from "../../../core/config.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { getActiveConversationFile } from "../../../features/documents-chat.ts";
import { getActiveProject, getProjectFolders } from "../../../features/project-disk.ts";
import { StatusCell } from "../../islands/status-cell.tsx";
import { drawInto } from "../../slot.ts";
import { saveDialogHint, saveDialogTitle } from "./model.ts";
import { FolderOptionsView } from "./view.tsx";
import { getTeachTextDocumentName } from "../teachtext/window.ts";

export function renderFolderSuggestions(): void {
  if (!folderSuggestionsEl) return;
  drawInto(
    folderSuggestionsEl,
    "save-chat:folders",
    h(FolderOptionsView, {
      folders: getProjectFolders().map((folder) => ({ id: folder.id, name: String(folder.name || "") })),
    }),
  );
}

export function configureSaveDialog(mode: string): void {
  assignSaveDialogMode(mode);
  const isTeachText = mode === "teachtext";
  const saveWindow = AISystem6WindowManager.getWindow("saveChat");
  if (saveWindow) saveWindow.dataset.app = isTeachText ? "teachText" : "clioTalk";
  if (saveChatTitleEl) {
    drawInto(saveChatTitleEl, "save-chat:title", h(StatusCell, { text: saveDialogTitle(mode) }));
  }
  if (saveChatHintEl) {
    const runCount = conversation.filter((message) => message?.runManifest).length;
    drawInto(
      saveChatHintEl,
      "save-chat:hint",
      h(StatusCell, { text: saveDialogHint(mode, conversation.length, runCount) }),
    );
  }
  if (chatFileNameInput) {
    chatFileNameInput.readOnly = isTeachText;
    chatFileNameInput.classList.toggle("is-derived-name", isTeachText);
  }
}

export function openSaveChatDialog() {
  if (!conversation.length) {
    setStatus(tr("no_chat_to_save"));
    return;
  }
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  const activeFile = getActiveConversationFile();
  configureSaveDialog(clioTalkTemporaryMode ? "temporary-chat" : "chat");
  chatFileNameInput.value = activeFile?.name || window.AISystem6ExportImport.getChatFileTitle();
  const activeFolder = activeFile?.folderId
    ? getProjectFolders().find((folder) => folder.id === activeFile.folderId)
    : null;
  chatFolderNameInput.value = activeFolder?.name || window.AISystem6ProjectDisk.preferredFolderName();
  renderFolderSuggestions();
  window.AISystem6WindowManager.openWindow("saveChat");
}

export function openSaveTextDialog(options: { asCopy?: boolean; revealInDocuments?: boolean } = {}): void {
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  assignPendingTeachTextSaveOptions(options);
  configureSaveDialog("teachtext");
  chatFileNameInput.value = getTeachTextDocumentName();
  chatFolderNameInput.value = teachTextFolderInput.value.trim() || window.AISystem6ProjectDisk.preferredFolderName();
  renderFolderSuggestions();
  window.AISystem6WindowManager.openWindow("saveChat");
  chatFolderNameInput.focus({ preventScroll: true });
}

export function closeSaveChatDialog() {
  const returnToTeachText = saveDialogMode === "teachtext";
  assignPendingTeachTextSaveOptions(null);
  window.AISystem6WindowManager.closeWindow("saveChat");
  assignSaveDialogMode("chat");
  const saveWindow = AISystem6WindowManager.getWindow("saveChat");
  if (saveWindow) saveWindow.dataset.app = "clioTalk";
  if (returnToTeachText) window.AISystem6WindowManager.openWindow("teachText");
}

const saveChatWindow = {
  renderFolderSuggestions,
  configureSaveDialog,
  openSaveChatDialog,
  openSaveTextDialog,
  closeSaveChatDialog,
} as const;

export function installSaveChatWindow(): void {
  Object.assign(window, saveChatWindow);
}
