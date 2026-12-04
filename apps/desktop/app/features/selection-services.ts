// @ts-check
import { activeProjectId, activeTextFileId, assignSelectedFindPathIndex, chatFileBodyEl, chatFileTitleEl, claimResultsEl, clipboardSource, clipboardTextInput, clipboardTranslationTextInput, currentReaderPage, dictationCleanedInput, dictationRawInput, docMapTreeEl, draftBodyInput, findPathForm, findPathQueryInput, findPathResults, findPathSummaryEl, messagesEl, notePadTextInput, outlineContentEl, promptInput, questionSheetBodyInput, readerContentEl, readerUrlDisplayEl, scrapBodyInput, scrapTitleDisplay, searchProviderInput, styleSheetResultsEl, teachTextBodyInput, teachTextNameInput, teachTextStatusEl } from "../../app.ts";
import { exposeDeskGlobals } from "../core/desk-globals.ts";
import { openAssistantAvoidingWindow, sourceWindowForAssistantContext } from "../core/window-manager.ts";
import { makeClioChartForRange, makeClioStageDeckForRange } from "../core/actions.ts";
import { createScrap, getReaderSelectionContext } from "./scrapbook.ts";
import { withDocMap, tr } from "../core/config.ts";
import { setStatus } from "../core/persistence-status.ts";
import { withFinderObjects } from "./documents-chat.ts";
import { renderScraps } from "../windows/windows/scrapbook/window.ts";
import { getTeachTextDocumentName } from "../windows/windows/teachtext/window.ts";

// Feature module: selection-services.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.


type SeamHoist={ bind: (name: string,implementation: Function) => void; };

type SeamHoistWindow=Window&{ AISystem6SeamHoist?: SeamHoist; };

/**
 * A source a selection can be quoted back to.
 */
type SelectionSource={ title?: string; url?: string; site?: string; capturedAt?: string; fileId?: string; };

type TextSelectionControl={
tagName: string;
type?: unknown;
value?: unknown;
selectionStart?: number|null;
selectionEnd?: number|null;
closest?: (selector: string) => Element|null;
};

type SelectionServiceContext={
surface?: string;
text?: string;
label?: string;
before?: string;
after?: string;
start?: number;
end?: number;
selection?: Selection|null;
fullText?: string;
inputTarget?: TextSelectionControl;
source?: SelectionSource|null;
docMapEligible?: boolean;
projectId?: string;
isCurrent?: () => boolean;
[field: string]: unknown;
};

type SelectionSurfaceMeta={ root: Element; surface: string; label: string; };

type AssistantSelection={ text: string; before?: string; after?: string; time?: string; };

export var lastSelectionServiceContext: Record<string,unknown>|null = null;


// Split out of the lazy findpath.js module: startup and the provider-change
// listener refresh the selection popover's "Find Sources" label before the
// Searcher module loads, so these two must stay on the startup disk.
function getSearchProviderLabel() {
  const selected = searchProviderInput?.selectedOptions?.[0];
  return selected?.textContent?.trim() || tr("search_auto");
}

function updateSearchProviderLabels() {
  const provider = getSearchProviderLabel();
  document.querySelectorAll('[data-action="selection-find-sources"]').forEach((button) => {
    button.textContent = tr("find_sources", provider);
  });
}


export function getReaderSelection() {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) {
    return { selection: null, text: "" };
  }

  const anchor = selection.anchorNode?.nodeType === Node.ELEMENT_NODE
    ? selection.anchorNode
    : selection.anchorNode?.parentElement;
  const focus = selection.focusNode?.nodeType === Node.ELEMENT_NODE
    ? selection.focusNode
    : selection.focusNode?.parentElement;

  if (!anchor || !focus || !readerContentEl.contains(anchor) || !readerContentEl.contains(focus)) {
    return { selection: null, text: "" };
  }

  return { selection, text: selection.toString().trim() };
}

export function countSelectionWords(text: unknown) {
  const value = String(text || "").trim();
  if (!value) return 0;
  const cjk = value.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length || 0;
  const latin = value.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " ").match(/[\p{L}\p{N}]+/gu)?.length || 0;
  return cjk + latin;
}

function selectionLabelForContext(context: { surface?: string; label?: string; }|null|undefined) {
  if (!context) return "";
  if (context.surface === "reader") return currentReaderPage?.title || tr("reader");
  if (context.surface === "teachtext") return getTeachTextDocumentName({ fallback: "TeachText" });
  if (context.surface === "fileDisk") return getTeachTextDocumentName({ fallback: tr("mounted_text_disk") });
  if (context.surface === "scrapbook") return scrapTitleDisplay?.textContent?.trim() || tr("scrapbook");
  if (context.surface === "questionSheet") return tr("question_sheet");
  if (context.surface === "outline") return tr("outline");
  if (context.surface === "sectionDrafts") return tr("section_drafts");
  if (context.surface === "assistant") return tr("assistant");
  if (context.surface === "documents") return chatFileTitleEl?.textContent?.trim() || tr("documents");
  if (context.surface === "clipboard") return clipboardSource || tr("clipboard");
  if (context.surface === "styleSheet") return tr("style_sheet");
  if (context.surface === "claimCheck") return tr("claim_check");
  if (context.surface === "docMap") return tr("docmap");
  if (context.surface === "systemHelp") return tr("system_help");
  if (context.surface === "notePad") return tr("note_pad");
  return context.label || "";
}

function selectionSourceAroundText(fullText: unknown, start: number, end: number, radius: number = 180) {
  return {
    before: String(fullText || "").slice(Math.max(0, start - radius), start).replace(/\s+/g, " ").trim(),
    after: String(fullText || "").slice(end, end + radius).replace(/\s+/g, " ").trim(),
  };
}

function selectionMetaFromElement(element: TextSelectionControl|null|undefined) {
  const win = (element?.closest?.(".window:not(.is-hidden)") as HTMLElement | null | undefined);
  const surface = win?.dataset.window || "selection";
  const title = win?.querySelector(".title-bar h1, .title-bar h2")?.textContent?.trim();
  return {
    root: win || document.body,
    surface,
    label: title || selectionLabelForContext({ surface }) || tr("selection_services"),
  };
}

function textControlSelectionContext(control: TextSelectionControl|null|undefined, surface: string, label: string|(() => string), extras: { source?: SelectionSource|null; docMapEligible?: boolean; } = {}) {
  if (!control || control.closest?.(".is-hidden")) return null;
  if (typeof control.selectionStart !== "number" || typeof control.selectionEnd !== "number") return null;
  const rawStart = control.selectionStart;
  const rawEnd = control.selectionEnd;
  if (rawEnd <= rawStart) return null;
  const fullText = String(control.value || "");
  const rawText = fullText.slice(rawStart, rawEnd);
  const leading = rawText.match(/^\s*/)?.[0]?.length || 0;
  const trailing = rawText.match(/\s*$/)?.[0]?.length || 0;
  const start = rawStart + leading;
  const end = Math.max(start, rawEnd - trailing);
  const text = fullText.slice(start, end).trim();
  if (!text) return null;
  const around = selectionSourceAroundText(fullText, start, end);
  return {
    surface,
    text,
    start,
    end,
    label: typeof label === "function" ? label() : label,
    inputTarget: control,
    fullText,
    before: around.before,
    after: around.after,
    source: extras.source || null,
    docMapEligible: extras.docMapEligible,
  };
}

function genericTextControlSelectionContext(element: TextSelectionControl|null|undefined) {
  if (!element || !["INPUT", "TEXTAREA"].includes(element.tagName)) return null;
  const inputType = String(element.type || "text").toLowerCase();
  if (/^(button|checkbox|file|hidden|image|password|radio|range|reset|submit)$/.test(inputType)) return null;
  const meta = selectionMetaFromElement(element);
  return textControlSelectionContext(element, meta.surface, meta.label, {
    docMapEligible: false,
  });
}

function teachTextSelectionSurface() {
  const statusKey = teachTextStatusEl?.dataset.statusKey || "";
  if (statusKey === "viewing_mounted_file") return "fileDisk";
  if (statusKey === "viewing_reference") return "teachtext";
  return "teachtext";
}

function teachTextSelectionContext() {
  return textControlSelectionContext(
    teachTextBodyInput,
    teachTextSelectionSurface(),
    () => selectionLabelForContext({ surface: teachTextSelectionSurface() }),
    {
      source: {
        title: getTeachTextDocumentName({ fallback: teachTextNameInput.value.trim() || "TeachText" }),
        fileId: activeTextFileId || "",
      },
    }
  );
}

function textControlContextFromElement(element: TextSelectionControl|null|undefined) {
  if (!element) return null;
  if (element === teachTextBodyInput) return teachTextSelectionContext();
  if (element === scrapBodyInput) return textControlSelectionContext(element, "scrapbook", () => selectionLabelForContext({ surface: "scrapbook" }));
  if (element === questionSheetBodyInput) return textControlSelectionContext(element, "questionSheet", () => tr("question_sheet"));
  if (element === draftBodyInput) return textControlSelectionContext(element, "sectionDrafts", () => tr("section_drafts"));
  if (element === promptInput) return textControlSelectionContext(element, "assistant", () => tr("assistant"));
  if (element === clipboardTextInput || element === clipboardTranslationTextInput) return textControlSelectionContext(element, "clipboard", () => clipboardSource || tr("clipboard"));
  if (element === notePadTextInput) return textControlSelectionContext(element, "notePad", () => tr("note_pad"));
  if (element === dictationRawInput || element === dictationCleanedInput) return textControlSelectionContext(element, "notePad", () => tr("dictation_pad"));
  return genericTextControlSelectionContext(element);
}

function activeWindowTextControlContext(activeName: string) {
  const controlsByWindow: Record<string,Array<TextSelectionControl|null>> = {
    teachText: [teachTextBodyInput],
    scrapbook: [scrapBodyInput],
    questionSheet: [questionSheetBodyInput],
    sectionDrafts: [draftBodyInput],
    assistant: [promptInput],
    clipboard: [clipboardTextInput, clipboardTranslationTextInput],
    notePad: [notePadTextInput],
    dictation: [dictationRawInput, dictationCleanedInput],
  };
  for (const control of controlsByWindow[activeName] || []) {
    const context = textControlContextFromElement(control);
    if (context) return context;
  }
  return null;
}

function elementSelectionContext(root: Element|null|undefined, surface: string, label: string|(() => string), extras: { source?: SelectionSource|null; docMapEligible?: boolean; } = {}) {
  if (!root || root.closest?.(".is-hidden")) return null;
  const selection = window.getSelection();
  const text = selection?.toString().trim() || "";
  if (!selection || !text || !selection.rangeCount) return null;

  const anchor = (selection.anchorNode?.nodeType === Node.ELEMENT_NODE
    ? selection.anchorNode
    : selection.anchorNode?.parentElement as Element | null | undefined);
  const focus = (selection.focusNode?.nodeType === Node.ELEMENT_NODE
    ? selection.focusNode
    : selection.focusNode?.parentElement as Element | null | undefined);
  if (!anchor || !focus || !root.contains(anchor) || !root.contains(focus)) return null;

  const sourceText = root.textContent.replace(/\s+/g, " ").trim();
  const normalizedSelection = text.replace(/\s+/g, " ").trim();
  const selectedIndex = sourceText.indexOf(normalizedSelection);
  const before = selectedIndex >= 0 ? sourceText.slice(Math.max(0, selectedIndex - 180), selectedIndex).trim() : "";
  const after = selectedIndex >= 0 ? sourceText.slice(selectedIndex + normalizedSelection.length, selectedIndex + normalizedSelection.length + 180).trim() : "";
  return {
    surface,
    text,
    selection,
    label: typeof label === "function" ? label() : label,
    before,
    after,
    source: extras.source || null,
    docMapEligible: extras.docMapEligible,
  };
}

function genericElementSelectionContext() {
  const selection = window.getSelection();
  const text = selection?.toString().trim() || "";
  if (!selection || !text || !selection.rangeCount) return null;

  // An ELEMENT_NODE is an Element.
  const anchor = (selection.anchorNode?.nodeType === Node.ELEMENT_NODE
    ? selection.anchorNode as Element
    : selection.anchorNode?.parentElement as Element | null | undefined);
  const focus = (selection.focusNode?.nodeType === Node.ELEMENT_NODE
    ? selection.focusNode as Element
    : selection.focusNode?.parentElement as Element | null | undefined);
  if (!anchor || !focus) return null;
  if (anchor.closest?.(".menu-popover") || focus.closest?.(".menu-popover")) return null;

  const meta = selectionMetaFromElement(anchor);
  if (!meta.root.contains(focus)) return null;
  return elementSelectionContext(meta.root, meta.surface, meta.label, {
    docMapEligible: false,
  });
}

function readerSelectionContext() {
  const readerSelection = getReaderSelection();
  if (!readerSelection.text) return null;
  return {
    surface: "reader",
    text: readerSelection.text,
    selection: readerSelection.selection,
    label: selectionLabelForContext({ surface: "reader" }),
    source: {
      title: currentReaderPage?.title || tr("reader"),
      url: currentReaderPage?.url || readerUrlDisplayEl.textContent || "",
      site: currentReaderPage?.site || "",
    },
  };
}

function assistantSelectionContext() {
  const selection = (window.AISystem6Scrapbook.getAssistantSelection() as AssistantSelection | null);
  if (!selection) return null;
  return {
    surface: "assistant",
    text: selection.text,
    label: tr("assistant"),
    before: selection.before,
    after: selection.after,
    source: { title: tr("assistant"), capturedAt: selection.time },
  };
}

function activeWindowElementSelectionContext(activeName: string) {
  const rootsByWindow: Record<string,Array<[Element,string,() => string]>> = {
    reader: [[readerContentEl, "reader", () => selectionLabelForContext({ surface: "reader" })]],
    assistant: [[messagesEl, "assistant", () => tr("assistant")]],
    chatFile: [[chatFileBodyEl, "documents", () => chatFileTitleEl?.textContent?.trim() || tr("documents")]],
    outline: [[outlineContentEl, "outline", () => tr("outline")]],
    styleSheet: [[styleSheetResultsEl, "styleSheet", () => tr("style_sheet")]],
    claimCheck: [[claimResultsEl, "claimCheck", () => tr("claim_check")]],
    docMap: [[docMapTreeEl, "docMap", () => tr("docmap")]],
  };
  for (const [root, surface, label] of rootsByWindow[activeName] || []) {
    if (surface === "reader") {
      const context = readerSelectionContext();
      if (context) return context;
      continue;
    }
    const context = elementSelectionContext(root, surface, label);
    if (context) return context;
  }
  return null;
}

function getSelectionServiceContext(): SelectionServiceContext|null {
  const activeWin = (document.querySelector(".window.is-active:not(.is-hidden)") as HTMLElement | null);
  const activeName = activeWin?.dataset.window || "";
  const focusedTextContext = textControlContextFromElement(document.activeElement);
  if (focusedTextContext) return focusedTextContext;

  const activeTextContext = activeWindowTextControlContext(activeName);
  if (activeTextContext) return activeTextContext;

  if (activeName === "reader") {
    const context = readerSelectionContext();
    if (context) return context;
  }

  if (activeName === "assistant") {
    const context = assistantSelectionContext();
    if (context) return context;
  }

  const activeElementContext = activeWindowElementSelectionContext(activeName);
  if (activeElementContext) return activeElementContext;

  return genericElementSelectionContext()
    || teachTextSelectionContext()
    || readerSelectionContext()
    || assistantSelectionContext()
    || elementSelectionContext(chatFileBodyEl, "documents", () => chatFileTitleEl?.textContent?.trim() || tr("documents"))
    || elementSelectionContext(outlineContentEl, "outline", () => tr("outline"));
}

function rememberSelectionServiceContext(context = getSelectionServiceContext(), { clearMissing = false } = {}) {
  if (context?.text) {
    lastSelectionServiceContext = context;
  } else if (clearMissing) {
    lastSelectionServiceContext = null;
  }
  return lastSelectionServiceContext;
}

export function sourceContextText(context: SelectionServiceContext|null|undefined) {
  if (!context) return "";
  if (context.surface === "reader") {
    const readerContext = getReaderSelectionContext(context.selection, context.text, 180);
    return [
      context.source?.title || tr("reader"),
      context.source?.url || "",
      context.text ? `Selected: ${context.text}` : "",
      readerContext.before ? `Before: ${readerContext.before}` : "",
      readerContext.after ? `After: ${readerContext.after}` : "",
    ].filter(Boolean).join("\n");
  }
  const full = context.fullText || (context.surface === "teachtext" || context.surface === "fileDisk" ? teachTextBodyInput.value : "");
  const before = context.before || (full && Number.isFinite(context.start) ? full.slice(Math.max(0, (context.start as number) - 180), (context.start as number)).trim() : "");
  const after = context.after || (full && Number.isFinite(context.end) ? full.slice((context.end as number), (context.end as number) + 180).trim() : "");
  return [
    selectionLabelForContext(context),
    context.source?.url || "",
    context.text ? `Selected: ${context.text}` : "",
    before ? `Before: ${before}` : "",
    after ? `After: ${after}` : "",
  ].filter(Boolean).join("\n");
}

async function writeNativeClipboard(text: string) {
  try {
    await navigator.clipboard?.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function runSelectionCopy(context = getSelectionServiceContext()) {
  if (!context?.text) {
    setStatus(tr("select_text_first"));
    return;
  }
  setClipboard(context.text, selectionLabelForContext(context) || tr("selection_services"));
  writeNativeClipboard(context.text);
  renderClipboard();
  window.AISystem6WindowManager.openWindow("clipboard");
  setStatus(tr("selection_copied"));
}

function runSelectionClip(context = getSelectionServiceContext()) {
  if (!context?.text) {
    setStatus(tr("select_text_first"));
    return;
  }
  if (context.isCurrent && !context.isCurrent()) return;
  if (context.surface === "reader") {
    window.AISystem6Reader.clipReaderSelection();
    return;
  }
  if (context.surface === "teachtext") {
    window.AISystem6WindowManager.openWindow("teachText");
    window.AISystem6Scrapbook.clipTeachTextSelectionToScrapbook();
    return;
  }
  const label = selectionLabelForContext(context) || tr("selection_services");
  const body = context.text;
  const scrap = createScrap(`Clip: ${context.text.slice(0, 30)}...`, body, {
    source: {
      type: `${context.surface || "selection"}-clip`,
      title: label,
      url: context.source?.url || "",
      capturedAt: new Date().toISOString(),
    },
    selectedText: context.text,
    context: {
      before: context.before || "",
      after: context.after || "",
    },
  });
  if (scrap) {
    scrap.tags = [...new Set([`${context.surface || "selection"}-clip`, ...(scrap.tags || [])])];
    renderScraps();
    window.AISystem6DeskState.saveDeskState();
    setStatus(tr("document_selection_clipped"));
  }
}

function runSelectionClipFile(context = getSelectionServiceContext()) {
  if (!context?.text) return setStatus(tr("select_text_first"));
  return withFinderObjects(() => {
    if ((context.projectId && context.projectId !== activeProjectId) || (context.isCurrent && !context.isCurrent())) return;
    return window.AISystem6FinderObjects?.createClippingFromSelectionContext(context);
  });
}

async function runSelectionFindSources(context = getSelectionServiceContext()) {
  if (!context?.text) {
    setStatus(tr("select_text_first"));
    return;
  }
  if (context.text.length > 420) {
    setStatus(tr("selection_long_find_sources"));
    return;
  }
  await window.AISystem6LazyLoader.ensureFindPathModule();
  if (context.isCurrent && !context.isCurrent()) return;
  findPathQueryInput.value = context.text.replace(/\s+/g, " ").slice(0, 500);
  findPathResults.length = 0;
  assignSelectedFindPathIndex( null);
  findPathSummaryEl.classList.add("is-hidden");
  findPathSummaryEl.textContent = "";
  renderFindPathResults();
  window.AISystem6WindowManager.openWindow("findPath");
  findPathQueryInput.focus();
  findPathForm.requestSubmit();
}

/**
 * Build the query for Reader's "Find Related Sources" handoff: prefer the
 * current selection inside the Reader page, otherwise the source title.
 *
 */
function readerFindSourcesQuery(): string {
  const selection = window.getSelection?.()?.toString().trim();
  if (selection) return selection.replace(/\s+/g, " ").slice(0, 200);
  const title = String(currentReaderPage?.title || "").trim();
  if (title) return title.slice(0, 200);
  return "";
}

/**
 * Reader -> Searcher handoff: fill the Searcher query from the loaded source
 * and submit it, so the search surface (and its DeepSeek online-answer
 * provider) stays the only place that searches.
 */
export async function runReaderFindSources() {
  const query = readerFindSourcesQuery();
  if (!query) {
    setStatus(tr("select_text_first"));
    return;
  }
  await window.AISystem6LazyLoader.ensureFindPathModule();
  findPathQueryInput.value = query;
  findPathResults.length = 0;
  assignSelectedFindPathIndex( null);
  findPathSummaryEl.classList.add("is-hidden");
  findPathSummaryEl.textContent = "";
  renderFindPathResults();
  window.AISystem6WindowManager.openWindow("findPath");
  findPathQueryInput.focus();
  findPathForm.requestSubmit();
  setStatus(tr("find_related_sources_running"));
}

function runSelectionNewNote(context = getSelectionServiceContext()) {
  if (!context?.text) {
    setStatus(tr("select_text_first"));
    return;
  }
  appendToNotePad([
    context.text,
    "",
    "---",
    `Source: ${selectionLabelForContext(context) || tr("selection_services")}`,
    `Saved: ${new Date().toLocaleString()}`,
  ].join("\n"));
  setStatus(tr("selection_note_created"));
}

function runSelectionAskAssistant(context = getSelectionServiceContext()) {
  if (!context?.text) {
    setStatus(tr("select_text_first"));
    return;
  }
  promptInput.value = [
    `${tr("selection_services")}: ${selectionLabelForContext(context) || ""}`,
    "",
    "Selected text:",
    context.text,
    "",
    sourceContextText(context),
  ].filter(Boolean).join("\n");
  openAssistantAvoidingWindow(sourceWindowForAssistantContext(context));
  promptInput.focus();
  setStatus(tr("selection_sent_assistant"));
}

async function runSelectionServiceCommand(command: string, snapshot: SelectionServiceContext|null) {
  const context: SelectionServiceContext|null = snapshot || getSelectionServiceContext() || lastSelectionServiceContext;
  if (context?.isCurrent && !context.isCurrent()) return;
  if (command === "lookup") {
    await window.AISystem6LazyLoader.ensureDictionaryHelpModule();
    if (context?.isCurrent && !context.isCurrent()) return;
    return lookupSelectionTerm(context);
  }
  if (command === "find") return runSelectionFindSources(context);
  if (command === "copy") return runSelectionCopy(context);
  if (command === "clip") return runSelectionClip(context);
  if (command === "clip-file") return runSelectionClipFile(context);
  if (command === "translate") return openTranslationPadFromSelection(context);
  if (command === "note") return runSelectionNewNote(context);
  if (command === "ask") return runSelectionAskAssistant(context);
  if (command === "docmap") return withDocMap(() => window.makeDocMapFromCurrentSource(context));
  if (command === "chart") return makeClioChartForRange("selection", context);
  if (command === "slides") return makeClioStageDeckForRange("selection", context);
}

// Selection services' coordination surface (P4 pre-B/B6): the shared selection
// context the route, DocMap, menus and clipboard call into, and the commands
// they dispatch through it.
window.AISystem6SelectionServices = Object.freeze({
  getSearchProviderLabel,
  updateSearchProviderLabels,
  selectionLabelForContext,
  textControlSelectionContext,
  teachTextSelectionContext,
  textControlContextFromElement,
  elementSelectionContext,
  readerSelectionContext,
  getSelectionServiceContext,
  rememberSelectionServiceContext,
  runSelectionServiceCommand,
});
exposeDeskGlobals({
  getReaderSelection,
  countSelectionWords,
  sourceContextText,
  runReaderFindSources,
});
