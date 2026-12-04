// @ts-check
// DocMap entry layer.
//
// DocMap itself (markmap render, tabs, print, model calls) is a lazy module:
// it is a summoned tool, and 121 KB of it should not be parsed at every boot.
// But a handful of things must stay eager, because they run *before* anyone
// asks for DocMap and would otherwise pull the tool in for nothing:
//
//   - updateDocMapEntryButtons() decides whether the DocMap buttons in Reader,
//     TeachText, Scrapbook, Documents and the clipboard are enabled. Six
//     modules call it on every render. If it were lazy the buttons could never
//     light up without first loading the very module they exist to summon.
//   - the docMapSourceFrom*() resolvers answer "is there enough text here?"
//     for those buttons, and app.js uses two of them to build source lists.
//   - isExportedDocMapMarkdown() is a synchronous branch in Reader's import
//     path; it has to answer before the tool exists.
//   - docMapLayoutFor() names the current map's layout. updateMenuState() ticks
//     the Layout rows with it on every redraw, so reading it must not summon
//     the tool.
//
// Everything here is cheap and depends only on already-eager state. Do not
// move rendering, markmap, print, or model code into this file — that is what
// the lazy module is for.

// The renderer supports exactly two layouts. Anything else normalizes to the
// one-sided default rather than silently becoming a third, unsupported mode.
import { activeProjectId, activeTextFileId, chatFileBodyEl, chatFileMetaEl, chatFileTitleEl, chatFiles, clipboardDocMapButton, clipboardMetaEl, clipboardSource, clipboardText, clipboardTextInput, clipboardTranslationTextInput, currentDocMap, currentReaderPage, docMapMinDocumentChars, docMapMinSelectionChars, draftBodyInput, isProjectMounted, mountedTextDisk, notePadTextInput, outlineContentEl, questionSheetBodyInput, readerDocMapButton, readerStatusEl, scrapBodyInput, scrapSelectionCountEl, selectedChatFileId, selectedMountedFile, selectedMountedFileNames, teachTextBodyInput, teachTextDocMapButton, teachTextSelectionStateEl } from "../../app.ts";
import { parseMarkdownDocument } from "./markdown.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { getSelectedScraps } from "../features/scrapbook.ts";
import { getSelectedProjectCdItem } from "../features/export-import.ts";
import { paintDeskIsland, tr } from "./config.ts";
import { getMountedTextDiskChunks, isInActiveProject } from "../features/project-disk.ts";
import { setStatus } from "./persistence-status.ts";
import { getTeachTextDocumentName } from "../windows/windows/teachtext/window.ts";

export const docMapLayouts = Object.freeze(["right", "balanced"]);

export function docMapLayoutFor(map = currentDocMap) {
  return map?.layout === "balanced" ? "balanced" : "right";
}

// A short handle on the selection-services namespace (floppy budget).
export const selD = window.AISystem6SelectionServices;

/** A document fragment to join into one source.
 */
export type DocMapSourceBlock={ title?: string; text?: string; };
/** One DocMap source candidate as this entry layer builds it.
 */
export type DocMapSource={ text: string; label?: string; scope?: string; threshold: number; kind?: string; meta?: Record<string,unknown>|null; rangeMode?: string; isSelection?: boolean; images?: string[]; context?: unknown; };
/** A source before docMapSourceWithRange attaches its range fields.
 */
export type DocMapSourceInput={ text: string; label?: string; scope?: string; threshold: number; kind?: string; meta?: Record<string,unknown>|null; context?: unknown; images?: string[]; };
/** A selection context before this file proves it carries text (features/selection-services.js).
 */
export type DocMapSelectionContextInput={ text?: string; surface?: string; docMapEligible?: boolean;[field: string]: unknown; };
/** A selection context whose text docMapCanUseSelectionContext has proven.
 */
export type DocMapSelectionContext={ text: string; surface?: string; docMapEligible?: boolean;[field: string]: unknown; };
/** The source-readiness answer chooseDocMapSourceCandidate returns.
 */
export type DocMapReadiness={ state: string; ready: boolean; source?: DocMapSource|null; selectionSource?: DocMapSource|null; wholeSource?: DocMapSource|null; selectionReady: boolean; wholeReady: boolean; requestedRange: string; fellBackToSource: boolean; };
/** The global object as this layer reads the source policy off it
 * (docmap-source-policy.ts exposes chooseDocMapSourceCandidate there).
 */
type DocMapPolicyGlobal=typeof globalThis&{ chooseDocMapSourceCandidate?: (selectionSource: DocMapSource|null, wholeSource: DocMapSource|null, rangeMode: unknown) => DocMapReadiness|null; };
/** A context a caller may prefer over the DOM selection.
 */
export type DocMapPreferredContext={ text?: string; label?: string; scope?: string; kind?: string; meta?: Record<string,unknown>|null; threshold?: number; rangeMode?: string; isSelection?: boolean; surface?: string; docMapEligible?: boolean;[field: string]: unknown; };
/** A video transcript paragraph as the DocMap reads it.
 */
export type VideoTranscriptParagraph={ timeStart?: number; start?: number; timeEnd?: number; end?: number; text?: string; blockIds?: string[]; };
/** A normalized video transcript.
 */
export type VideoTranscript={ id?: string; blocks?: unknown[]; paragraphs?: VideoTranscriptParagraph[]; };

export function joinDocMapSourceBlocks(blocks: DocMapSourceBlock[], maxChars: number = 24000) {
  const parts: string[] = [];
  let total = 0;
  blocks.forEach(({ title, text }) => {
    const body = String(text || "").trim();
    if (!body) return;
    const block = [`## ${title || tr("untitled")}`, body].join("\n\n");
    if (parts.length && total + block.length > maxChars) return;
    parts.push(block);
    total += block.length;
  });
  return parts.join("\n\n---\n\n").trim();
}

export function docMapSourceFromScrapbook(): DocMapSource|null {
  const selected = getSelectedScraps();
  if (!selected.length) return null;
  return {
    text: joinDocMapSourceBlocks(selected.map((scrap, index) => ({
      title: `${index + 1}. ${scrap.title || tr("scrapbook")}`,
      text: String(scrap.body || scrap.selectedText || ""),
    }))),
    label: `${tr("scrapbook")} · ${tr("scraps_count", selected.length)}`,
    scope: "scrapbook",
    threshold: docMapMinSelectionChars,
    meta: { scrapIds: selected.map((scrap) => scrap.id) },
  };
}

export function docMapSourceFromSelectedDocument(): DocMapSource|null {
  const file = chatFiles.find((item) => item.id === selectedChatFileId && isInActiveProject(item));
  if (!file?.body?.trim()) return null;
  return {
    text: file.body.trim(),
    label: file.name || tr("documents"),
    scope: "documents",
    threshold: docMapMinDocumentChars,
    meta: { fileId: file.id, fileType: file.type || "" },
  };
}

export function docMapSourceFromFileFloppy(): DocMapSource|null {
  if (!isProjectMounted || mountedTextDisk.projectId !== activeProjectId) return null;
  const selectedNames = Array.from(selectedMountedFileNames || [])
    .filter((name): name is string => typeof name === "string" && mountedTextDisk.files.includes(name));
  const fileNames = selectedNames.length
    ? selectedNames
    : selectedMountedFile && mountedTextDisk.files.includes(selectedMountedFile)
      ? [selectedMountedFile]
      : mountedTextDisk.files;
  const onlyFileName = fileNames.length === 1 ? fileNames[0] : undefined;
  if (onlyFileName !== undefined) {
    const videoSource = docMapSourceFromVideoTranscript(onlyFileName);
    if (videoSource) return videoSource;
  }
  const text = joinDocMapSourceBlocks(fileNames.map((name) => ({
    title: name,
    text: mountedTextDisk.fileBodies[name] || getMountedTextDiskChunks().filter((chunk) => chunk.source === name).map((chunk) => chunk.content).join("\n\n"),
  })));
  if (!text) return null;
  return {
    text,
    label: fileNames.length === 1 ? fileNames[0] : tr("mounted_text_disk"),
    scope: "fileDisk",
    threshold: docMapMinDocumentChars,
    meta: { fileName: fileNames.length === 1 ? fileNames[0] : "", fileNames },
  };
}

/**
 * A photographed page or whiteboard, turned into a DocMap source.
 *
 * DocMap anchors every node back into `source.text`, so a picture cannot be
 * mapped directly — there would be nothing to trace a branch to. Instead the
 * picture is read into text first; that reading is the source, the writer can
 * see it, and the picture rides along so the model can resolve its own
 * handwriting when the map is built.
 *
 */
export function docMapSourceFromPicture(attachment: { id: string; name?: string; }, reading: string): DocMapSource|null {
  const text = String(reading || "").trim();
  if (!attachment || !text) return null;
  return {
    text,
    label: attachment.name || tr("image_attachment"),
    scope: "picture",
    threshold: 0,
    images: [attachment.id],
    meta: { imageAttachmentId: attachment.id, imageName: attachment.name || "" },
  };
}

export function docMapSourceFromProjectCd(): DocMapSource|null {
  if (typeof getSelectedProjectCdItem !== "function") return null;
  const item = getSelectedProjectCdItem();
  const text = String(item?.body || "").trim();
  if (!text) return null;
  return {
    text,
    label: `Project CD: ${item!.title || tr("project_cd")}`,
    scope: "projectCd",
    threshold: docMapMinDocumentChars,
    meta: { projectCdItemId: item!.id || "", title: item!.title || "" },
  };
}

export function normalizeDocMapVideoSource(raw: unknown, fileName: string = ""): VideoTranscript {
  const normalizer = window.AISystem6VideoTranscript?.normalizeVideoTranscriptSource;
  return (typeof normalizer === "function" ? normalizer(raw, fileName) : raw as VideoTranscript);
}

export function docMapVideoTranscriptText(transcript: VideoTranscript|null|undefined): string {
  return (transcript?.paragraphs || [])
    .map((paragraph) => [
      `[${paragraph.timeStart || paragraph.start} --> ${paragraph.timeEnd || paragraph.end}]`,
      paragraph.text,
      `Blocks: ${(paragraph.blockIds || []).join(", ")}`,
    ].join("\n"))
    .join("\n\n")
    .trim();
}

export function docMapSourceFromVideoTranscript(fileName: string): DocMapSource|null {
  const raw = mountedTextDisk.fileSources?.[fileName];
  if (!raw || raw.type !== "video_transcript") return null;
  const transcript = normalizeDocMapVideoSource(raw, fileName);
  const text = docMapVideoTranscriptText(transcript);
  if (!text) return null;
  return {
    text,
    label: fileName,
    scope: "videoTranscript",
    threshold: Math.min(docMapMinDocumentChars, 240),
    kind: "videoTranscript",
    meta: {
      fileName,
      sourceId: transcript.id || "",
      blocks: transcript.blocks || [],
      paragraphs: transcript.paragraphs || [],
    },
  };
}

export function docMapCanUseSelectionContext(context: DocMapSelectionContextInput|null|undefined): context is DocMapSelectionContext {
  if (!context?.text || context.docMapEligible === false) return false;
  return [
    "reader",
    "teachtext",
    "fileDisk",
    "scrapbook",
    "documents",
    "questionSheet",
    "outline",
    "sectionDrafts",
    "clipboard",
    "notePad",
  ].includes((context.surface as string));
}

export function docMapSourceWithRange(source: DocMapSourceInput|null|undefined, rangeMode: unknown = "source", extraMeta: Record<string,unknown> = {}): DocMapSource|null {
  if (!source?.text) return null;
  const text = String(source.text || "").trim();
  if (!text) return null;
  const normalizedRange = ["selection", "selected-items"].includes((rangeMode as string)) ? (rangeMode as string) : "source";
  return {
    ...source,
    text,
    rangeMode: normalizedRange,
    isSelection: normalizedRange === "selection",
    meta: {
      ...(source.meta || {}),
      ...extraMeta,
      rangeMode: normalizedRange,
      selectedChars: normalizedRange === "selection" ? text.length : 0,
      sourceChars: Number(extraMeta.sourceChars) || Number(source.meta?.sourceChars) || text.length,
    },
  };
}

export function docMapSelectionSourceFromContext(context: DocMapSelectionContextInput|null|undefined): DocMapSource|null {
  if (!docMapCanUseSelectionContext(context)) return null;
  const text = String(context.text || "").trim();
  if (!text) return null;
  return docMapSourceWithRange({
    text,
    label: selD.selectionLabelForContext(context) || tr("selection_services"),
    scope: context.surface,
    context,
    threshold: docMapMinSelectionChars,
    meta: {
      ...(context.source || {}),
      selectionStart: Number.isFinite(context.start) ? context.start : null,
      selectionEnd: Number.isFinite(context.end) ? context.end : null,
      before: context.before || "",
      after: context.after || "",
    },
  }, "selection", {
    sourceChars: String(context.fullText || "").trim().length || text.length,
  });
}

export function docMapSourceFromReaderPage(): DocMapSource|null {
  const text = String(currentReaderPage?.text || "").trim();
  if (!text) return null;
  // Non-empty text means the reader page is open, so the `!` below is safe.
  if (currentReaderPage!.videoTranscript?.type === "video_transcript") {
    return docMapSourceWithRange({
      text: docMapVideoTranscriptText(currentReaderPage!.videoTranscript),
      label: currentReaderPage!.title || currentReaderPage!.fileName || tr("reader"),
      scope: "videoTranscript",
      threshold: Math.min(docMapMinDocumentChars, 240),
      kind: "videoTranscript",
      meta: {
        fileName: currentReaderPage!.fileName || "",
        sourceId: currentReaderPage!.videoTranscript.id || "",
        url: currentReaderPage!.url || "",
        blocks: currentReaderPage!.videoTranscript.blocks || [],
        paragraphs: currentReaderPage!.videoTranscript.paragraphs || [],
      },
    });
  }
  return docMapSourceWithRange({
    text,
    label: currentReaderPage!.title || tr("reader"),
    scope: "reader",
    threshold: docMapMinDocumentChars,
    meta: { url: currentReaderPage!.url || "" },
  });
}

export function docMapWholeSourceForSurface(surface: string = ""): DocMapSource|null {
  if (surface === "reader" || surface === "videoTranscript") return docMapSourceFromReaderPage();
  if (surface === "timeMachine") return docMapSourceFromTimeMachine("source");
  if (surface === "teachtext" || surface === "fileDisk") {
    const text = String(teachTextBodyInput.value || "").trim();
    return text ? docMapSourceWithRange({
      text,
      label: getTeachTextDocumentName({ fallback: surface === "fileDisk" ? tr("mounted_text_disk") : "TeachText" }),
      scope: surface,
      threshold: docMapMinDocumentChars,
      meta: { fileId: activeTextFileId || "" },
    }) : null;
  }
  if (surface === "scrapbook") {
    const source = docMapSourceFromScrapbook();
    return source ? docMapSourceWithRange(source, "selected-items") : null;
  }
  if (surface === "documents") return docMapSourceWithRange(docMapSourceFromSelectedDocument());
  if (surface === "questionSheet") {
    const text = String(questionSheetBodyInput.value || "").trim();
    return text ? docMapSourceWithRange({
      text: parseMarkdownDocument(text).source.trim(),
      label: tr("question_sheet"),
      scope: "questionSheet",
      threshold: docMapMinDocumentChars,
    }) : null;
  }
  if (surface === "outline") {
    const text = String(outlineContentEl.value || "").trim();
    return text ? docMapSourceWithRange({
      text: parseMarkdownDocument(text).source.trim(),
      label: tr("outline"),
      scope: "outline",
      threshold: docMapMinDocumentChars,
    }) : null;
  }
  if (surface === "sectionDrafts") {
    const text = String(draftBodyInput.value || "").trim();
    return text ? docMapSourceWithRange({
      text: parseMarkdownDocument(text).source.trim(),
      label: tr("section_drafts"),
      scope: "sectionDrafts",
      threshold: docMapMinDocumentChars,
    }) : null;
  }
  if (surface === "clipboard") {
    const text = String(clipboardText || "").trim();
    return text ? docMapSourceWithRange({
      text,
      label: clipboardSource || tr("docmap_source_clipboard"),
      scope: "clipboard",
      threshold: docMapMinDocumentChars,
    }) : null;
  }
  if (surface === "notePad") {
    const text = String(notePadTextInput.value || "").trim();
    return text ? docMapSourceWithRange({
      text,
      label: tr("note_pad"),
      scope: "notePad",
      threshold: docMapMinDocumentChars,
    }) : null;
  }
  if (surface === "textDisk") return docMapSourceWithRange(docMapSourceFromFileFloppy());
  if (surface === "projectCd") return docMapSourceWithRange(docMapSourceFromProjectCd());
  return null;
}

export function docMapSelectionContextForSurface(surface = "") {
  const current = selD.getSelectionServiceContext();
  if (current?.surface === surface) return current;
  if (surface === "reader") return selD.readerSelectionContext();
  if (surface === "teachtext" || surface === "fileDisk") return selD.teachTextSelectionContext();
  if (surface === "clipboard") {
    return selD.textControlSelectionContext(clipboardTextInput, "clipboard", () => clipboardSource || tr("clipboard"))
      || selD.textControlSelectionContext(clipboardTranslationTextInput, "clipboard", () => clipboardSource || tr("clipboard"));
  }
  if (surface === "scrapbook") return selD.textControlSelectionContext(scrapBodyInput, "scrapbook", () => selD.selectionLabelForContext({ surface: "scrapbook" }));
  if (surface === "documents") return selD.elementSelectionContext(chatFileBodyEl, "documents", () => chatFileTitleEl?.textContent?.trim() || tr("documents"));
  return null;
}

// Time Machine ships as a lazy module, so its loaded page is reached through
// the window's own accessor rather than a shared variable.
export function docMapSourceFromTimeMachine(rangeMode: string = "auto"): DocMapSource|null {
  const source = window.AISystem6TimeMachine?.docMapSource?.(rangeMode);
  return source?.text?.trim() ? (source as DocMapSource) : null;
}

export function docMapSourceFromPreferredContext(preferredContext: DocMapPreferredContext|null): DocMapSource|null {
  if (!preferredContext?.text) return null;
  const text = String(preferredContext.text || "").trim();
  if (!text) return null;

  if (docMapCanUseSelectionContext(preferredContext)) return docMapSelectionSourceFromContext(preferredContext);

  if (!preferredContext.scope && !preferredContext.kind && !preferredContext.meta && !preferredContext.threshold) {
    return null;
  }

  return docMapSourceWithRange({
    text,
    label: preferredContext.label || tr("docmap"),
    scope: preferredContext.scope || preferredContext.surface || "selection",
    threshold: preferredContext.threshold || docMapMinDocumentChars,
    kind: preferredContext.kind || "",
    meta: preferredContext.meta || null,
    context: preferredContext,
  }, preferredContext.rangeMode || (preferredContext.isSelection ? "selection" : "source"));
}

export function resolveDocMapReadiness(preferredContext: Record<string,unknown>|null = null, options: Record<string,unknown> = {}) {
  const rangeMode = options.rangeMode || "auto";
  const preferredSource = docMapSourceFromPreferredContext(preferredContext);
  const activeWin = (document.querySelector(".window.is-active:not(.is-hidden)") as HTMLElement | null);
  const activeName = activeWin?.dataset.window || "";
  const activeSurface = activeName === "teachText"
    ? "teachtext"
    : activeName === "chatFile"
      ? "documents"
      : activeName;
  const preferredIsSelection = preferredSource?.rangeMode === "selection";
  const context = preferredIsSelection
    ? preferredContext
    : (docMapCanUseSelectionContext(selD.getSelectionServiceContext()) ? selD.getSelectionServiceContext() : null);
  let selectionSource = preferredIsSelection ? preferredSource : docMapSelectionSourceFromContext(context);
  let wholeSource = preferredSource && !preferredIsSelection ? preferredSource : null;
  const contextSurface = preferredIsSelection ? preferredSource.scope : context?.surface;

  if (!wholeSource && contextSurface) wholeSource = docMapWholeSourceForSurface((contextSurface as string));
  if (!wholeSource) wholeSource = docMapWholeSourceForSurface(activeSurface);
  if (!wholeSource && activeName === "clioStage") wholeSource = docMapSourceFromPreferredContext(preferredContext);

  if (!wholeSource && !selectionSource) {
    wholeSource = docMapSourceFromReaderPage()
      || docMapSourceFromTimeMachine("source")
      || docMapWholeSourceForSurface("teachtext")
      || docMapWholeSourceForSurface("clipboard")
      || docMapWholeSourceForSurface("documents")
      || docMapWholeSourceForSurface("projectCd")
      || docMapWholeSourceForSurface("scrapbook")
      || docMapWholeSourceForSurface("textDisk");
  }

  if (selectionSource && wholeSource) {
    selectionSource = docMapSourceWithRange(selectionSource, "selection", {
      sourceChars: wholeSource.text.length,
    });
  }
  // ClioChart and ClioStage use these same rules with their own minimums. A
  // source that already asks for less (a picture, a transcript) keeps its own.
  const lower = (source: DocMapSource|null, min: unknown): DocMapSource|null => (source && Number.isFinite(min) ? { ...source, threshold: Math.min(source.threshold, (min as number)) } : source);
  selectionSource = lower(selectionSource, options.minSelectionChars);
  wholeSource = lower(wholeSource, options.minDocumentChars);
  return typeof (globalThis as DocMapPolicyGlobal).chooseDocMapSourceCandidate === "function" ? (globalThis as DocMapPolicyGlobal).chooseDocMapSourceCandidate!(selectionSource, wholeSource, rangeMode) : null;
}

export function docMapReadinessForSurface(surface: string, rangeMode: unknown = "auto"): DocMapReadiness|null {
  const selectionSource = docMapSelectionSourceFromContext(docMapSelectionContextForSurface(surface));
  const wholeSource = docMapWholeSourceForSurface(surface);
  const enrichedSelection = selectionSource && wholeSource
    ? docMapSourceWithRange(selectionSource, "selection", { sourceChars: wholeSource.text.length })
    : selectionSource;
  return typeof (globalThis as DocMapPolicyGlobal).chooseDocMapSourceCandidate === "function" ? (globalThis as DocMapPolicyGlobal).chooseDocMapSourceCandidate!(enrichedSelection, wholeSource, rangeMode) : null;
}


export function stripDocMapMarkdownFence(markdown: string|null|undefined) {
  return String(markdown || "")
    .replace(/^```(?:markdown|md)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

export function isExportedDocMapMarkdown(markdown: string|null|undefined) {
  const text = stripDocMapMarkdownFence(markdown);
  return /^#\s+DocMap\s*[:：]/im.test(text) && /^##\s+Relations\s*$/im.test(text);
}

export function docMapRangeLabel(rangeMode = "source") {
  if (rangeMode === "selection") return tr("docmap_range_selection");
  if (rangeMode === "selected-items") return tr("docmap_range_selected_items");
  return tr("docmap_range_source");
}

export function syncDocMapEntryButton(button: HTMLButtonElement|null|undefined, readiness: DocMapReadiness|null|undefined) {
  if (!button) return;
  (button as HTMLButtonElement).disabled = !readiness?.ready;
  const source = readiness?.source;
  const rangeMode = source?.rangeMode || "";
  (button as HTMLButtonElement).dataset.docmapRange = rangeMode;

  let helpKey = "balloon_docmap_no_source";
  let ariaKey = "docmap_button_no_source";
  if (readiness?.state === "too-short") {
    helpKey = "balloon_docmap_too_short";
    ariaKey = "docmap_button_too_short";
  } else if (readiness?.ready && rangeMode === "selection") {
    helpKey = "balloon_docmap_selection";
    ariaKey = "docmap_button_selection";
  } else if (readiness?.ready && rangeMode === "selected-items") {
    helpKey = "balloon_docmap_selected_items";
    ariaKey = "docmap_button_selected_items";
  } else if (readiness?.ready) {
    helpKey = "balloon_docmap_source";
    ariaKey = "docmap_button_source";
  }
  (button as HTMLButtonElement).dataset.balloonHelp = helpKey;
  (button as HTMLButtonElement).dataset.balloonHelpDisabled = helpKey;
  button.setAttribute("aria-label", tr(ariaKey));
}

export function setDocMapSourceStatus(source: DocMapSource|null|undefined, message: string|null|undefined) {
  if (!source || !message) return;
  if (["reader", "videoTranscript"].includes((source.scope as string)) && readerStatusEl) {
    readerStatusEl.textContent = message;
    readerStatusEl.dataset.docmapReceipt = "handoff";
  }
  // TeachText's selection cell is drawn by the statusCell island; write it there.
  if (source.scope === "teachtext" && teachTextSelectionStateEl) paintDeskIsland("statusCell", teachTextSelectionStateEl as Element, { text: String(message) });
  if (source.scope === "clipboard" && clipboardMetaEl) clipboardMetaEl.textContent = message;
  if (source.scope === "documents" && chatFileMetaEl) chatFileMetaEl.textContent = message;
  if (source.scope === "scrapbook" && scrapSelectionCountEl) scrapSelectionCountEl.textContent = message;
  if (source.scope === "timeMachine") window.AISystem6TimeMachine?.setStatus?.(message);
  if (source.scope === "clioStage") window.AISystem6ClioStage?.setStatus?.(message);
  setStatus(message, { notify: false });
}

export function docMapHandoffStatus(readiness: DocMapReadiness|null|undefined): string {
  const source = readiness?.source;
  if (!source) return tr("docmap_no_text");
  if (readiness.fellBackToSource) {
    return tr("docmap_mapping_source_fallback", readiness.selectionSource?.text?.length || 0, readiness.selectionSource?.threshold || docMapMinSelectionChars);
  }
  return source.rangeMode === "selection"
    ? tr("docmap_mapping_selection", source.text.length)
    : source.rangeMode === "selected-items"
      ? tr("docmap_mapping_selected_items")
      : tr("docmap_mapping_source");
}

export function updateDocMapEntryButtons() {
  const readerReadiness = docMapReadinessForSurface("reader");
  const readerSelectionReadiness = docMapReadinessForSurface("reader", "selection");
  const readerSourceReadiness = docMapReadinessForSurface("reader", "source");
  const teachTextReadiness = docMapReadinessForSurface("teachtext");
  const clipboardReadiness = docMapReadinessForSurface("clipboard");
  const scrapbookReadiness = docMapReadinessForSurface("scrapbook");
  const documentsReadiness = docMapReadinessForSurface("documents");

  syncDocMapEntryButton(readerDocMapButton, readerReadiness);
  syncDocMapEntryButton(document.querySelector("#reader-docmap-selection-command") as HTMLButtonElement|null, readerSelectionReadiness);
  syncDocMapEntryButton(document.querySelector("#reader-docmap-source-command") as HTMLButtonElement|null, readerSourceReadiness);
  syncDocMapEntryButton(teachTextDocMapButton, teachTextReadiness);
  syncDocMapEntryButton(clipboardDocMapButton, clipboardReadiness);

  const timeMachineButton = document.querySelector("#time-machine-docmap");
  const timeMachineReadiness = window.AISystem6TimeMachine?.docMapReadiness?.();
  if (timeMachineButton && timeMachineReadiness) syncDocMapEntryButton((timeMachineButton as HTMLButtonElement), (timeMachineReadiness as DocMapReadiness));

  return [readerReadiness, teachTextReadiness, clipboardReadiness, scrapbookReadiness, documentsReadiness, timeMachineReadiness]
    .some((readiness) => readiness?.ready);
}


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get docMapLayoutFor() { return docMapLayoutFor; },
  get docMapRangeLabel() { return docMapRangeLabel; },
  get docMapReadinessForSurface() { return docMapReadinessForSurface; },
  get docMapSourceFromPicture() { return docMapSourceFromPicture; },
  get docMapSourceWithRange() { return docMapSourceWithRange; },
  get isExportedDocMapMarkdown() { return isExportedDocMapMarkdown; },
  get resolveDocMapReadiness() { return resolveDocMapReadiness; },
  get setDocMapSourceStatus() { return setDocMapSourceStatus; },
  get syncDocMapEntryButton() { return syncDocMapEntryButton; },
  get updateDocMapEntryButtons() { return updateDocMapEntryButtons; },
});
