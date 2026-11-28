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
const docMapLayouts = Object.freeze(["right", "balanced"]);

function docMapLayoutFor(map = currentDocMap) {
  return map?.layout === "balanced" ? "balanced" : "right";
}

// A short handle on the selection-services namespace (floppy budget).
const selD = window.AISystem6SelectionServices;

/** @param {any} [blocks] @param {any} [maxChars] */
function joinDocMapSourceBlocks(blocks, maxChars = 24000) {
  /** @type {any} */
  const parts = [];
  let total = 0;
  blocks.forEach((/** @type {any} */ { title, text }) => {
    const body = String(text || "").trim();
    if (!body) return;
    const block = [`## ${title || tr("untitled")}`, body].join("\n\n");
    if (parts.length && total + block.length > maxChars) return;
    parts.push(block);
    total += block.length;
  });
  return parts.join("\n\n---\n\n").trim();
}

function docMapSourceFromScrapbook() {
  const selected = getSelectedScraps();
  if (!selected.length) return null;
  return {
    text: joinDocMapSourceBlocks(selected.map((scrap, index) => ({
      title: `${index + 1}. ${scrap.title || tr("scrapbook")}`,
      text: scrap.body || scrap.selectedText || "",
    }))),
    label: `${tr("scrapbook")} · ${tr("scraps_count", selected.length)}`,
    scope: "scrapbook",
    threshold: docMapMinSelectionChars,
    meta: { scrapIds: selected.map((scrap) => scrap.id) },
  };
}

function docMapSourceFromSelectedDocument() {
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

function docMapSourceFromFileFloppy() {
  if (!isProjectMounted || mountedTextDisk.projectId !== activeProjectId) return null;
  const selectedNames = Array.from(selectedMountedFileNames || [])
    .filter((name) => mountedTextDisk.files.includes(name));
  const fileNames = selectedNames.length
    ? selectedNames
    : selectedMountedFile && mountedTextDisk.files.includes(selectedMountedFile)
      ? [selectedMountedFile]
      : mountedTextDisk.files;
  if (fileNames.length === 1) {
    const videoSource = docMapSourceFromVideoTranscript(fileNames[0]);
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
 * @param {any} attachment
 * @param {string} reading
 * @returns {any|null}
 */
function docMapSourceFromPicture(attachment, reading) {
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

function docMapSourceFromProjectCd() {
  if (typeof getSelectedProjectCdItem !== "function") return null;
  const item = getSelectedProjectCdItem();
  const text = String(item?.body || "").trim();
  if (!text) return null;
  return {
    text,
    label: `Project CD: ${item.title || tr("project_cd")}`,
    scope: "projectCd",
    threshold: docMapMinDocumentChars,
    meta: { projectCdItemId: item.id || "", title: item.title || "" },
  };
}

/** @param {any} [raw] @param {any} [fileName] */
function normalizeDocMapVideoSource(raw, fileName = "") {
  const normalizer = window.AISystem6VideoTranscript?.normalizeVideoTranscriptSource;
  return typeof normalizer === "function" ? normalizer(raw, fileName) : raw;
}

/** @param {any} [transcript] */
function docMapVideoTranscriptText(transcript) {
  return (transcript?.paragraphs || [])
    .map((/** @type {any} */ paragraph) => [
      `[${paragraph.timeStart || paragraph.start} --> ${paragraph.timeEnd || paragraph.end}]`,
      paragraph.text,
      `Blocks: ${(paragraph.blockIds || []).join(", ")}`,
    ].join("\n"))
    .join("\n\n")
    .trim();
}

/** @param {any} [fileName] */
function docMapSourceFromVideoTranscript(fileName) {
  /** @type {any} */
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

/** @param {any} [context] */
function docMapCanUseSelectionContext(context) {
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
  ].includes(context.surface);
}

/** @param {any} [source] @param {any} [rangeMode] @param {any} [extraMeta] */
function docMapSourceWithRange(source, rangeMode = "source", extraMeta = {}) {
  if (!source?.text) return null;
  const text = String(source.text || "").trim();
  if (!text) return null;
  const normalizedRange = ["selection", "selected-items"].includes(rangeMode) ? rangeMode : "source";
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

/** @param {any} [context] */
function docMapSelectionSourceFromContext(context) {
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

function docMapSourceFromReaderPage() {
  const text = String(currentReaderPage?.text || "").trim();
  if (!text) return null;
  if (currentReaderPage.videoTranscript?.type === "video_transcript") {
    return docMapSourceWithRange({
      text: docMapVideoTranscriptText(currentReaderPage.videoTranscript),
      label: currentReaderPage.title || currentReaderPage.fileName || tr("reader"),
      scope: "videoTranscript",
      threshold: Math.min(docMapMinDocumentChars, 240),
      kind: "videoTranscript",
      meta: {
        fileName: currentReaderPage.fileName || "",
        sourceId: currentReaderPage.videoTranscript.id || "",
        url: currentReaderPage.url || "",
        blocks: currentReaderPage.videoTranscript.blocks || [],
        paragraphs: currentReaderPage.videoTranscript.paragraphs || [],
      },
    });
  }
  return docMapSourceWithRange({
    text,
    label: currentReaderPage.title || tr("reader"),
    scope: "reader",
    threshold: docMapMinDocumentChars,
    meta: { url: currentReaderPage.url || "" },
  });
}

function docMapWholeSourceForSurface(surface = "") {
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

function docMapSelectionContextForSurface(surface = "") {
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
function docMapSourceFromTimeMachine(rangeMode = "auto") {
  const source = window.AISystem6TimeMachine?.docMapSource?.(rangeMode);
  return source?.text?.trim() ? source : null;
}

/** @param {any} [preferredContext] */
function docMapSourceFromPreferredContext(preferredContext) {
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

/**
 * @param {Record<string, unknown> | null} [preferredContext]
 * @param {Record<string, unknown>} [options]
 */
function resolveDocMapReadiness(preferredContext = null, options = {}) {
  const rangeMode = options.rangeMode || "auto";
  const preferredSource = docMapSourceFromPreferredContext(preferredContext);
  /** @type {any} */
  const activeWin = document.querySelector(".window.is-active:not(.is-hidden)");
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

  if (!wholeSource && contextSurface) wholeSource = docMapWholeSourceForSurface(contextSurface);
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
  /** @param {any} [source] @param {any} [min] */
  const lower = (source, min) => (source && Number.isFinite(min) ? { ...source, threshold: Math.min(source.threshold, min) } : source);
  selectionSource = lower(selectionSource, options.minSelectionChars);
  wholeSource = lower(wholeSource, options.minDocumentChars);
  return typeof chooseDocMapSourceCandidate === "function" ? chooseDocMapSourceCandidate(selectionSource, wholeSource, rangeMode) : null;
}

/** @param {any} [surface] @param {any} [rangeMode] */
function docMapReadinessForSurface(surface, rangeMode = "auto") {
  const selectionSource = docMapSelectionSourceFromContext(docMapSelectionContextForSurface(surface));
  const wholeSource = docMapWholeSourceForSurface(surface);
  const enrichedSelection = selectionSource && wholeSource
    ? docMapSourceWithRange(selectionSource, "selection", { sourceChars: wholeSource.text.length })
    : selectionSource;
  return typeof chooseDocMapSourceCandidate === "function" ? chooseDocMapSourceCandidate(enrichedSelection, wholeSource, rangeMode) : null;
}


/** @param {any} [markdown] */
function stripDocMapMarkdownFence(markdown) {
  return String(markdown || "")
    .replace(/^```(?:markdown|md)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

/** @param {any} [markdown] */
function isExportedDocMapMarkdown(markdown) {
  const text = stripDocMapMarkdownFence(markdown);
  return /^#\s+DocMap\s*[:：]/im.test(text) && /^##\s+Relations\s*$/im.test(text);
}

function docMapRangeLabel(rangeMode = "source") {
  if (rangeMode === "selection") return tr("docmap_range_selection");
  if (rangeMode === "selected-items") return tr("docmap_range_selected_items");
  return tr("docmap_range_source");
}

/** @param {any} [button] @param {any} [readiness] */
function syncDocMapEntryButton(button, readiness) {
  if (!button) return;
  button.disabled = !readiness?.ready;
  const source = readiness?.source;
  const rangeMode = source?.rangeMode || "";
  button.dataset.docmapRange = rangeMode;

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
  button.dataset.balloonHelp = helpKey;
  button.dataset.balloonHelpDisabled = helpKey;
  button.setAttribute("aria-label", tr(ariaKey));
}

/** @param {any} [source] @param {any} [message] */
function setDocMapSourceStatus(source, message) {
  if (!source || !message) return;
  if (["reader", "videoTranscript"].includes(source.scope) && readerStatusEl) {
    readerStatusEl.textContent = message;
    readerStatusEl.dataset.docmapReceipt = "handoff";
  }
  // TeachText's selection cell is drawn by the statusCell island; write it there.
  if (source.scope === "teachtext" && teachTextSelectionStateEl) paintDeskIsland("statusCell", teachTextSelectionStateEl, { text: String(message) });
  if (source.scope === "clipboard" && clipboardMetaEl) clipboardMetaEl.textContent = message;
  if (source.scope === "documents" && chatFileMetaEl) chatFileMetaEl.textContent = message;
  if (source.scope === "scrapbook" && scrapSelectionCountEl) scrapSelectionCountEl.textContent = message;
  if (source.scope === "timeMachine") window.AISystem6TimeMachine?.setStatus?.(message);
  if (source.scope === "clioStage") window.AISystem6ClioStage?.setStatus?.(message);
  setStatus(message, { notify: false });
}

/** @param {any} [readiness] */
function docMapHandoffStatus(readiness) {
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

function updateDocMapEntryButtons() {
  const readerReadiness = docMapReadinessForSurface("reader");
  const readerSelectionReadiness = docMapReadinessForSurface("reader", "selection");
  const readerSourceReadiness = docMapReadinessForSurface("reader", "source");
  const teachTextReadiness = docMapReadinessForSurface("teachtext");
  const clipboardReadiness = docMapReadinessForSurface("clipboard");
  const scrapbookReadiness = docMapReadinessForSurface("scrapbook");
  const documentsReadiness = docMapReadinessForSurface("documents");

  syncDocMapEntryButton(readerDocMapButton, readerReadiness);
  syncDocMapEntryButton(document.querySelector("#reader-docmap-selection-command"), readerSelectionReadiness);
  syncDocMapEntryButton(document.querySelector("#reader-docmap-source-command"), readerSourceReadiness);
  syncDocMapEntryButton(teachTextDocMapButton, teachTextReadiness);
  syncDocMapEntryButton(clipboardDocMapButton, clipboardReadiness);

  const timeMachineButton = document.querySelector("#time-machine-docmap");
  const timeMachineReadiness = window.AISystem6TimeMachine?.docMapReadiness?.();
  if (timeMachineButton && timeMachineReadiness) syncDocMapEntryButton(timeMachineButton, timeMachineReadiness);

  return [readerReadiness, teachTextReadiness, clipboardReadiness, scrapbookReadiness, documentsReadiness, timeMachineReadiness]
    .some((readiness) => readiness?.ready);
}
