// @ts-check
import { assignSelectedScrapId, clipboardText, promptInput, teachTextBodyInput } from "../../app.ts";
import { exposeDeskGlobals } from "../core/desk-globals.ts";
import { createScrap } from "./scrapbook.ts";
import { withDocMap, tr } from "../core/config.ts";
import { newTextDocument } from "./documents-chat.ts";
import { renderScraps } from "../windows/windows/scrapbook/window.ts";

// Feature module: teachtext-accessories.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.


// The TeachText window itself (its status strip and title, document tabs,
// open/close, the Picture Album, the source / export / desk-state cells, the
// document's name, the preview, the chart action and the boundary cell) is
// TypeScript since stack plan P3: apps/desktop/app/windows/windows/teachtext/,
// built into app/windows/teachtext.js, which the boot bundle runs right
// after this file. What stays here is not that window's: the image Markdown
// helpers below (Scrapbook, Reader clipping, the Question Sheet and ClioTalk
// build image Markdown with them too), the desk's one word counter, and the
// Note Pad, Clipboard and Character map windows.

export function imageAttachmentAltText(attachment: Record<string,unknown>|null) {
  return String(attachment?.alt || attachment?.name || tr("image_attachment"))
    .replace(/[\[\]\n\r]/g, " ")
    .replace(/\s+/g, " ")
    .trim() || tr("image_attachment");
}

export function imageAttachmentMarkdown(attachment: Record<string,unknown>, options: { original?: boolean; preview?: boolean; } = {}) {
  const src = options.original
    ? attachment.originalDataUrl || attachment.previewDataUrl || attachment.dataUrl
    : options.preview
      ? attachment.previewDataUrl || attachment.dataUrl || attachment.originalDataUrl
      : `aisystem6-image:${attachment.id}`;
  return `![${imageAttachmentAltText(attachment)}](${src})`;
}

export function imageAttachmentVisionMarkdown(attachment: Record<string,unknown>|null, mode: string, text: unknown) {
  const name = attachment?.name || tr("image_attachment");
  const title = mode === "ocr"
    ? tr("image_vision_ocr_title", name)
    : tr("image_vision_notes_title", name);
  return `### ${title}\n\n${String(text || "").trim()}`;
}

export function countTextWords(text: string) {
  const cjk = text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length || 0;
  const latin = text
    .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " ")
    .match(/[\p{L}\p{N}]+/gu)?.length || 0;
  return cjk + latin;
}

function dictationDestinationLabel(dest: string) {
  const labels = {
    teachtext: tr("teachtext"),
    assistant: tr("assistant"),
    questionSheet: tr("question_sheet"),
    scrapbook: tr("scrapbook"),
    notepad: tr("note_pad"),
  };
  return (labels as Record<string, string>)[dest] || tr("assistant");
}

// ---- Note Pad slips ---------------------------------------------------------
//
// A Note Pad page is a slip you wrote on. It used to also carry where you were
// when an interruption arrived, because there was nowhere else to put that;
// there is now — Hold That Thought owns being interrupted, and it owns going
// back to the sentence. What is left here is the pad itself.
//
// Note Pad and its slips are TypeScript now:
// apps/desktop/app/windows/windows/note-pad/window.ts, built into the lazy
// bundle app/windows/small-windows.js. This module keeps the shared helpers the desk still reads by
// name (image attachments, word counting, the To Do normalizer, the send path).

// ---- To Do 待办 (eager half) -------------------------------------------------
//
// The To Do accessory's window is lazy (now Stickies, app/features/stickies.js); its items
// are not. They follow Note Pad's storage pattern — riding in the desk
// settings — and this normalizer stays eager so both the snapshot and the
// restore run on every boot whether or not the window is ever summoned. No
// cap, and nothing is auto-dropped: a finished action stays until the writer
// removes it, and an unfinished one stays, full stop.
function normalizeTodoDaItems(items: { id?: unknown; text?: unknown; done?: unknown; doneAt?: unknown; createdAt?: unknown; projectId?: unknown; projectName?: unknown; }[]): { id: string; text: string; done: boolean; doneAt: string; createdAt: string; projectId: string; projectName: string; }[] {
  return (Array.isArray(items) ? items : [])
    .map((item, index) => ({
      id: String(item?.id || `todo-${Date.now().toString(36)}-${index}`),
      text: String(item?.text ?? "").trim(),
      done: item?.done === true,
      doneAt: String(item?.doneAt || ""),
      createdAt: String(item?.createdAt || ""),
      projectId: String(item?.projectId || ""),
      projectName: String(item?.projectName || ""),
    }))
    .filter((item) => item.text);
}

// The Clipboard window is TypeScript too:
// apps/desktop/app/windows/windows/clipboard/window.ts, in the same lazy
// bundle as Note Pad (app/windows/small-windows.js). This module keeps the
// shared send path and the character-insert helpers below.

export function sendTextToDestination(text: unknown, dest: string) {
  const content = String(text || "").trim();
  if (!content) return;

  if (dest === "teachtext") {
    if ((AISystem6WindowManager.getWindow("teachText") as HTMLElement).classList.contains("is-hidden")) newTextDocument();
    const start = teachTextBodyInput.selectionStart ?? teachTextBodyInput.value.length;
    const end = teachTextBodyInput.selectionEnd ?? teachTextBodyInput.value.length;
    teachTextBodyInput.setRangeText(content, start, end, "end");
    teachTextBodyInput.dispatchEvent(new Event("input", { bubbles: true }));
    window.AISystem6WindowManager.openWindow("teachText");
    teachTextBodyInput.focus();
  } else if (dest === "assistant") {
    promptInput.value = content;
    promptInput.dispatchEvent(new Event("input", { bubbles: true }));
    window.AISystem6WindowManager.openWindow("assistant");
    promptInput.focus();
  } else if (dest === "scrapbook") {
    const scrap = createScrap(null, content);
    if (scrap) {
      assignSelectedScrapId( scrap.id);
      renderScraps();
      window.AISystem6WindowManager.openWindow("scrapbook");
    }
  }
}

function selectedEditableText() {
  const target = document.activeElement;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
    const start = target.selectionStart ?? 0;
    const end = target.selectionEnd ?? 0;
    return start === end ? "" : target.value.slice(start, end);
  }
  return window.getSelection()?.toString() || "";
}

function captureSelectionClipboard(source: string = tr("copy")) {
  const text = selectedEditableText().trim();
  if (text) setClipboard(text, source);
}

export function insertClipboardIntoTeachText() {
  if (!clipboardText) return;
  sendTextToDestination(clipboardText, "teachtext");
}

function nwin(){return (document.querySelector(".window.is-active") as HTMLElement | null)?.dataset.window==="notePad"}
const nav={"open-note-pad":()=>!0,"note-pad-new-slip":()=>nwin(),"note-pad-send":()=>nwin(),"note-pad-cycle-destination":()=>nwin()};
type NotePadCommand="open-note-pad"|"note-pad-new-slip"|"note-pad-send"|"note-pad-cycle-destination";
const nlist: [NotePadCommand,() => unknown][]=[["open-note-pad",()=>window.AISystem6LazyLoader.ensureTodoDaModule().then(()=>window.openStickies("notes"))],["note-pad-new-slip",()=>addNotePadPage()],["note-pad-send",()=>sendNotePadPage()],["note-pad-cycle-destination",()=>cycleNotePadDestination()]];
// The window installs from the lazy app/windows/small-windows.js, which
// its window record ensures before an open: the mount is resolved when the
// window opens, not when this registration is written. The slip verbs are
// available only while the pad is in front, so the bundle is there by then.
window.AISystem6Runtime?.registerApplication({id:"notePad",windowName:"notePad",mount:()=>mountNotePadRuntime(),restore:()=>mountNotePadRuntime(),commands:Object.fromEntries(nlist.map((entry)=>[entry[0],{handler:entry[1],isAvailable:()=>entry[0]==="open-note-pad"?!0:nav[entry[0]]()}]))});

// As with Note Pad, the names arrive with the lazy bundle: the window record
// paints the held text on open, and the verbs below are config.js stubs that
// load it first.
const clist=[["open-clipboard",()=>window.AISystem6WindowManager.openWindow("clipboard")],["clipboard-insert",insertClipboardIntoTeachText],["clipboard-clear",()=>clearClipboardWindow()],["clipboard-translate",()=>translateClipboardText()],["clipboard-docmap",()=>withDocMap(()=>window.makeDocMapFromCurrentSource())],["clipboard-translation-teachtext",()=>sendClipboardTranslation("teachtext")],["clipboard-translation-scrapbook",()=>sendClipboardTranslation("scrapbook")],["clipboard-translation-assistant",()=>sendClipboardTranslation("assistant")]];
window.AISystem6Runtime?.registerApplication({id:"clipboard",windowName:"clipboard",mount:()=>mountClipboardRuntime(),restore:()=>mountClipboardRuntime(),commands:Object.fromEntries(clist.map(([a,h])=>[a,{handler:h,isAvailable:()=>a==="open-clipboard"?!0:!0}]))});

// TeachText accessories' coordination surface (P4 pre-B/B6): the small
// shared helpers the dictation surfaces, desk restore and chat keep using.
window.AISystem6Accessories = Object.freeze({
  dictationDestinationLabel,
  normalizeTodoDaItems,
  captureSelectionClipboard,
});
exposeDeskGlobals({
  imageAttachmentAltText,
  imageAttachmentMarkdown,
  imageAttachmentVisionMarkdown,
  countTextWords,
  sendTextToDestination,
  insertClipboardIntoTeachText,
});
