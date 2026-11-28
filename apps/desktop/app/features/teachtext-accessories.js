// @ts-check
(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  const seamBind = /** @type {any} */ (window).AISystem6SeamHoist ? /** @type {any} */ (window).AISystem6SeamHoist.bind : (/** @type {string} */ name, /** @type {Function} */ fn) => { /** @type {any} */ (window)[name] = fn; };
  seamBind("imageAttachmentAltText", imageAttachmentAltText);
  seamBind("imageAttachmentMarkdown", imageAttachmentMarkdown);
  seamBind("imageAttachmentVisionMarkdown", imageAttachmentVisionMarkdown);
  seamBind("countTextWords", countTextWords);
  seamBind("sendTextToDestination", sendTextToDestination);
  seamBind("insertClipboardIntoTeachText", insertClipboardIntoTeachText);
  Object.defineProperty(window, "nav", { get: () => nav, configurable: true });
// Feature module: teachtext-accessories.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.


// The TeachText window itself (its status strip and title, document tabs,
// open/close, the Picture Album, the source / export / desk-state cells, the
// document's name, the preview, the chart action and the boundary cell) is
// TypeScript since stack plan P3: packages/desk-islands/src/windows/teachtext/,
// built into app/islands/desk-teachtext.js, which the boot bundle runs right
// after this file. What stays here is not that window's: the image Markdown
// helpers below (Scrapbook, Reader clipping, the Question Sheet and ClioTalk
// build image Markdown with them too), the desk's one word counter, and the
// Note Pad, Clipboard and Character map windows.

/**
 * @param {any} [attachment]
 * @returns {any}
 */
function imageAttachmentAltText(attachment) {
  return String(attachment?.alt || attachment?.name || tr("image_attachment"))
    .replace(/[\[\]\n\r]/g, " ")
    .replace(/\s+/g, " ")
    .trim() || tr("image_attachment");
}

/**
 * @param {any} [attachment]
 * @param {any} [options]
 * @returns {any}
 */
function imageAttachmentMarkdown(attachment, options = {}) {
  const src = options.original
    ? attachment.originalDataUrl || attachment.previewDataUrl || attachment.dataUrl
    : options.preview
      ? attachment.previewDataUrl || attachment.dataUrl || attachment.originalDataUrl
      : `aisystem6-image:${attachment.id}`;
  return `![${imageAttachmentAltText(attachment)}](${src})`;
}

/**
 * @param {any} [attachment]
 * @param {any} [mode]
 * @param {any} [text]
 * @returns {any}
 */
function imageAttachmentVisionMarkdown(attachment, mode, text) {
  const name = attachment?.name || tr("image_attachment");
  const title = mode === "ocr"
    ? tr("image_vision_ocr_title", name)
    : tr("image_vision_notes_title", name);
  return `### ${title}\n\n${String(text || "").trim()}`;
}

/**
 * @param {any} [text]
 * @returns {any}
 */
function countTextWords(text) {
  const cjk = text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length || 0;
  const latin = text
    .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " ")
    .match(/[\p{L}\p{N}]+/gu)?.length || 0;
  return cjk + latin;
}

/**
 * @param {any} [dest]
 * @returns {any}
 */
function dictationDestinationLabel(dest) {
  const labels = {
    teachtext: tr("teachtext"),
    assistant: tr("assistant"),
    questionSheet: tr("question_sheet"),
    scrapbook: tr("scrapbook"),
    notepad: tr("note_pad"),
  };
  return /** @type {Record<string, string>} */ (labels)[dest] || tr("assistant");
}

// ---- Note Pad slips ---------------------------------------------------------
//
// A Note Pad page is a slip you wrote on. It used to also carry where you were
// when an interruption arrived, because there was nowhere else to put that;
// there is now — Hold That Thought owns being interrupted, and it owns going
// back to the sentence. What is left here is the pad itself.
//
// Note Pad and its slips are TypeScript now:
// packages/desk-islands/src/windows/note-pad/window.ts, built into the lazy
// bundle app/islands/desk-small-windows.js. This module keeps the shared helpers the desk still reads by
// name (image attachments, word counting, the To Do normalizer, the send path).

// ---- To Do 待办 (eager half) -------------------------------------------------
//
// The To Do accessory's window is lazy (now Stickies, app/features/stickies.js); its items
// are not. They follow Note Pad's storage pattern — riding in the desk
// settings — and this normalizer stays eager so both the snapshot and the
// restore run on every boot whether or not the window is ever summoned. No
// cap, and nothing is auto-dropped: a finished action stays until the writer
// removes it, and an unfinished one stays, full stop.
/**
 * @param {any} [items]
 * @returns {any}
 */
function normalizeTodoDaItems(items) {
  return (Array.isArray(items) ? items : [])
    .map((/** @type {any} */ item, /** @type {any} */ index) => ({
      id: String(item?.id || `todo-${Date.now().toString(36)}-${index}`),
      text: String(item?.text ?? "").trim(),
      done: item?.done === true,
      doneAt: String(item?.doneAt || ""),
      createdAt: String(item?.createdAt || ""),
      projectId: String(item?.projectId || ""),
      projectName: String(item?.projectName || ""),
    }))
    .filter((/** @type {any} */ item) => item.text);
}

// The Clipboard window is TypeScript too:
// packages/desk-islands/src/windows/clipboard/window.ts, in the same lazy
// bundle as Note Pad (app/islands/desk-small-windows.js). This module keeps the
// shared send path and the character-insert helpers below.

/**
 * @param {any} [text]
 * @param {any} [dest]
 * @returns {any}
 */
function sendTextToDestination(text, dest) {
  const content = String(text || "").trim();
  if (!content) return;

  if (dest === "teachtext") {
    if (/** @type {any} */ (AISystem6WindowManager.getWindow("teachText")).classList.contains("is-hidden")) newTextDocument();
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
      selectedScrapId = scrap.id;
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

/**
 * @param {any} [source]
 * @returns {any}
 */
function captureSelectionClipboard(source = tr("copy")) {
  const text = selectedEditableText().trim();
  if (text) setClipboard(text, source);
}

function insertClipboardIntoTeachText() {
  if (!clipboardText) return;
  sendTextToDestination(clipboardText, "teachtext");
}

function nwin(){return /** @type {any} */ (document.querySelector(".window.is-active"))?.dataset.window==="notePad"}
const nav={"open-note-pad":()=>!0,"note-pad-new-slip":()=>nwin(),"note-pad-send":()=>nwin(),"note-pad-cycle-destination":()=>nwin()};
const nlist=[["open-note-pad",()=>window.AISystem6LazyLoader.ensureTodoDaModule().then(()=>openStickies("notes"))],["note-pad-new-slip",()=>addNotePadPage()],["note-pad-send",()=>sendNotePadPage()],["note-pad-cycle-destination",()=>cycleNotePadDestination()]];
// The window installs from the lazy app/islands/desk-small-windows.js, which
// its window record ensures before an open: the mount is resolved when the
// window opens, not when this registration is written. The slip verbs are
// available only while the pad is in front, so the bundle is there by then.
window.AISystem6Runtime?.registerApplication({id:"notePad",windowName:"notePad",mount:()=>mountNotePadRuntime(),restore:()=>mountNotePadRuntime(),commands:Object.fromEntries(nlist.map((/** @type {any} */ entry)=>[entry[0],{handler:entry[1],isAvailable:()=>entry[0]==="open-note-pad"?!0:/** @type {any} */ (nav)[entry[0]]()}]))});

// As with Note Pad, the names arrive with the lazy bundle: the window record
// paints the held text on open, and the verbs below are config.js stubs that
// load it first.
const clist=[["open-clipboard",()=>window.AISystem6WindowManager.openWindow("clipboard")],["clipboard-insert",insertClipboardIntoTeachText],["clipboard-clear",()=>clearClipboardWindow()],["clipboard-translate",()=>translateClipboardText()],["clipboard-docmap",()=>withDocMap(()=>makeDocMapFromCurrentSource())],["clipboard-translation-teachtext",()=>sendClipboardTranslation("teachtext")],["clipboard-translation-scrapbook",()=>sendClipboardTranslation("scrapbook")],["clipboard-translation-assistant",()=>sendClipboardTranslation("assistant")]];
window.AISystem6Runtime?.registerApplication({id:"clipboard",windowName:"clipboard",mount:()=>mountClipboardRuntime(),restore:()=>mountClipboardRuntime(),commands:Object.fromEntries(clist.map(([a,h])=>[a,{handler:h,isAvailable:()=>a==="open-clipboard"?!0:!0}]))});

// TeachText accessories' coordination surface (P4 pre-B/B6): the small
// shared helpers the dictation surfaces, desk restore and chat keep using.
window.AISystem6Accessories = Object.freeze({
  dictationDestinationLabel,
  normalizeTodoDaItems,
  captureSelectionClipboard,
});
})();
