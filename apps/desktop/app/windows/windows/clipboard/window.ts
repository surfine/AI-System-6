// The Clipboard desk accessory, whole: the held text and where it came from,
// its meta and destination cells, Insert / Clear, the translation panel and
// its three send verbs, the DocMap hand-off and the mount listeners.
//
// The window's static markup (the read-only textarea, the meta strip and the
// verbs) stays in index.html: this window only reads and writes its cells. What
// stays classic is what other surfaces also use: the clipboard state in app.js
// (the settings capture/restore and every copy path read it), the shared send
// path, the translation helpers, `withDocMap`, the desk handles and
// `saveDeskState`.
//
// Its classic module (features/teachtext-accessories.js) rides the boot bundle,
// so the window rides the same eager bundle as Note Pad
// (app/islands/desk-note-pad.js, template §5) and installs at evaluation.

import { paintDeskIsland, tr, withDocMap } from "../../../core/config.ts";
import { updateDocMapEntryButtons } from "../../../core/docmap-entry.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { insertClipboardIntoTeachText, sendTextToDestination } from "../../../features/teachtext-accessories.ts";
import { assignClipboardSource, assignClipboardText, assignClipboardTranslationCreatedAt, assignClipboardTranslationLanguage, assignClipboardTranslationModel, assignClipboardTranslationSourceText, assignClipboardTranslationText, assignClipboardUpdatedAt, clipboardClearButton, clipboardDocMapButton, clipboardInsertButton, clipboardMetaEl, clipboardSource, clipboardText, clipboardTextInput, clipboardTranslateButton, clipboardTranslationAssistantButton, clipboardTranslationCreatedAt, clipboardTranslationLanguage, clipboardTranslationModel, clipboardTranslationPanel, clipboardTranslationScrapbookButton, clipboardTranslationSourceText, clipboardTranslationTeachTextButton, clipboardTranslationText, clipboardTranslationTextInput, } from "../../../../app.ts";

function renderClipboard(): void {
  clipboardTextInput.value = clipboardText;
  paintDeskIsland("statusCell", clipboardMetaEl, {
    text: String(clipboardText ? tr("clipboard_meta", clipboardText.length, clipboardSource) : tr("clipboard_empty")),
  });
  clipboardInsertButton.disabled = !clipboardText;
  clipboardClearButton.disabled = !clipboardText;
  // Insert used to be the one verb on this desk that never said where it put
  // things. The right status slot answers that before it is pressed.
  const destination = document.querySelector<HTMLElement>("#clipboard-destination");
  if (destination) {
    paintDeskIsland("statusCell", destination, {
      text: String(tr("insert_into_teachtext")),
    });
  }
  renderClipboardTranslation();
  updateDocMapEntryButtons();
}

function renderClipboardTranslation(): void {
  const targetLanguage = clipboardText ? window.AISystem6Translation.getTranslationTargetForUi(clipboardText) : null;
  const hasCurrentTranslation =
    clipboardTranslationText &&
    clipboardTranslationSourceText === clipboardText &&
    clipboardTranslationLanguage === targetLanguage;
  const shouldShow = !!targetLanguage || !!hasCurrentTranslation;

  if (clipboardTranslationPanel) {
    clipboardTranslationPanel.classList.toggle("is-hidden", !shouldShow);
  }
  if (clipboardTranslateButton) {
    clipboardTranslateButton.hidden = !targetLanguage;
    clipboardTranslateButton.disabled = !targetLanguage;
  }
  if (clipboardTranslationTextInput) {
    (clipboardTranslationTextInput as HTMLTextAreaElement).value = hasCurrentTranslation
      ? `${window.AISystem6Translation.formatTranslationMeta(clipboardTranslationLanguage, clipboardTranslationCreatedAt, tr("clipboard"), clipboardTranslationModel)}\n\n${clipboardTranslationText}`
      : "";
  }

  const canSend = !!hasCurrentTranslation;
  for (const button of [
    clipboardTranslationTeachTextButton,
    clipboardTranslationScrapbookButton,
    clipboardTranslationAssistantButton,
  ]) {
    if (button) (button as HTMLButtonElement).disabled = !canSend;
  }
}

function setClipboard(text?: unknown, source = ""): void {
  const value = String(text || "");
  if (!value) return;
  assignClipboardText(value);
  assignClipboardSource(source);
  assignClipboardUpdatedAt(new Date().toISOString());
  assignClipboardTranslationText("");
  assignClipboardTranslationSourceText("");
  assignClipboardTranslationLanguage("");
  assignClipboardTranslationCreatedAt("");
  assignClipboardTranslationModel("");
  renderClipboard();
  window.AISystem6DeskState.saveDeskState();
}

function clearClipboardWindow(): void {
  assignClipboardText("");
  assignClipboardSource("");
  assignClipboardUpdatedAt("");
  assignClipboardTranslationText("");
  assignClipboardTranslationSourceText("");
  assignClipboardTranslationLanguage("");
  assignClipboardTranslationCreatedAt("");
  assignClipboardTranslationModel("");
  renderClipboard();
  window.AISystem6DeskState.saveDeskState();
  setStatus(tr("clipboard_cleared"));
}

async function translateClipboardText(): Promise<void> {
  const text = clipboardText.trim();
  const targetLanguage = text ? window.AISystem6Translation.getTranslationTargetForUi(text) : null;
  if (!targetLanguage) {
    renderClipboardTranslation();
    setStatus(tr("translation_already_interface_language"));
    return;
  }
  window.openTranslationPad({ source: text, sourceLabel: clipboardSource || tr("clipboard") });
}

function sendClipboardTranslation(dest: string): void {
  if (!clipboardTranslationText.trim()) return;
  sendTextToDestination(clipboardTranslationText, dest);
}

let clipboardMounted = false;

function mountClipboardRuntime(): boolean {
  if (clipboardMounted) return true;
  clipboardMounted = true;
  clipboardInsertButton.addEventListener("click", insertClipboardIntoTeachText);
  clipboardClearButton.addEventListener("click", clearClipboardWindow);
  clipboardTranslateButton?.addEventListener("click", translateClipboardText);
  clipboardDocMapButton?.addEventListener("click", () => withDocMap(() => window.makeDocMapFromCurrentSource()));
  clipboardTranslationTeachTextButton?.addEventListener("click", () => sendClipboardTranslation("teachtext"));
  clipboardTranslationScrapbookButton?.addEventListener("click", () => sendClipboardTranslation("scrapbook"));
  clipboardTranslationAssistantButton?.addEventListener("click", () => sendClipboardTranslation("assistant"));
  return true;
}

const clipboardWindow = {
  renderClipboard,
  renderClipboardTranslation,
  setClipboard,
  clearClipboardWindow,
  translateClipboardText,
  sendClipboardTranslation,
  mountClipboardRuntime,
} as const;

export function installClipboardWindow(): void {
  Object.assign(window, clipboardWindow);
}
