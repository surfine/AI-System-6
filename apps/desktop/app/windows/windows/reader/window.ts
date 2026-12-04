// The Reader window, whole: its title and status/URL cells, the command
// buttons' availability, which state the pane is in (empty / loading /
// loaded), the source rail over the project's document tabs, the note that
// stands in for a page, the selection bar, the split handle and its remembered
// width, the drop zone, opening a document into the pane, and the commands
// that bring the window up (stack plan P3; method in
// internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// Reader is a boot window: its classic code rode features/reader.js, which is
// in appModulePaths, so this file is built into its own eager bundle
// (src/reader.ts -> app/windows/reader.js) that the boot bundle runs right
// after features/reader.js and installs these names at that point, plus the
// window's application registration and screen-wake lifecycle.
//
// What it does not own, and why it stays classic:
//   - the reading pipeline and the page it produces: fetchReaderPage,
//     readerRenderedArticle, openReaderFileDocumentTab, the page viewers
//     (reader-pages / iwork-reading), renderReaderDocumentView, the figure
//     readers and the video-transcript view. The article is the shared Markdown
//     renderer's output and the pipeline is the reading model DocMap, Scrapbook
//     and the page viewers share -- the window writes it, it does not rebuild
//     it as components (the same reason TeachText's preview is not a one);
//   - the cross-application commands: clipping to Scrapbook, Clip + Translate,
//     Ask this source, Send Copy to Manuscript and Find Related Sources. They
//     hand the writer's material to another application or the model;
//   - the ask-bar source contract (describeReaderAskScope) and the Markdown
//     front-matter check (readerHasMarpFrontmatter), which DocMap, Project CD
//     and the menus share;
//   - the page record and the desk's `let`s (currentReaderPage,
//     currentReaderClipCount, readerSelectionReceipt, readerPendingJump): other
//     modules read and write them, so the window reads them by bare name;
//   - the shared TDI rail (renderTdiTabStrip), the document-tab model and the
//     shared selection helpers (selection-services.js).

import { h } from "preact";
import { activeProjectId, assignCurrentReaderClipCount, assignCurrentReaderPage, currentReaderPage, readerAskForm, readerClipButton, readerClipTranslateButton, readerContentEl, readerDocMapButton, readerFetchButton, readerFindSourcesButton, readerOpenClioStageButton, readerQuestionInput, readerSendManuscriptButton, readerSplitHandleEl, readerStatusEl, readerTabsEl, readerTitleEl, readerUrlDisplayEl, readerUrlInput, readerWorkspaceEl } from "../../../../app.ts";
import { makeDocMapForRange } from "../../../core/actions.ts";
import { registerAskBarSource } from "../../../core/ask-bar.ts";
import { markGrayAffordance } from "../../../core/balloon-help.ts";
import { ensureDocMapModule, tr } from "../../../core/config.ts";
import {
  docMapReadinessForSurface,
  isExportedDocMapMarkdown,
  updateDocMapEntryButtons,
} from "../../../core/docmap-entry.ts";
import { eventIsTextComposition } from "../../../core/input-guard.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import {
  activeDocumentTabKey,
  documentTabInstanceOfRail,
  getActiveDocumentTab,
  getActiveProject,
  getDocumentTabs,
  getWindowDocumentTabs,
  moveDocumentTab,
  removeDocumentTab,
  renderTdiTabStrip,
  stampChanged,
} from "../../../features/project-disk.ts";
import { askReaderQuestion, clipReaderSelectionWithTranslation, closeReaderFileDocumentTabs, describeReaderAskScope, fetchReaderPage, handleReaderDrop, openCurrentReaderInClioStage, openReaderDocumentTab, promptReaderFileImport, readerCanAcceptDrop, readerDropEffect, readerHasMarpFrontmatter, readerIworkSources, readerVideoTranscriptSource, releaseReaderPages, sendReaderCopyToManuscript, syncReaderPagesView, assignReaderSelectionReceipt, readerSelectionReceipt } from "../../../features/reader.ts";
import { getReaderSelectionContext } from "../../../features/scrapbook.ts";
import { countSelectionWords, getReaderSelection, runReaderFindSources } from "../../../features/selection-services.ts";
import { drawInto } from "../../slot.ts";
import {
  extractReaderUrls,
  formatReaderTabSubtitle,
  getReaderSiteLabel,
  readerDocumentDisplaySource,
  readerDocumentSource,
  readerDocumentTitle,
  readerReadingLength,
} from "./model.ts";
import { rememberReaderSplitSize, storedReaderSplitSizes } from "./state.ts";
import { ReaderNote, ReaderTextCell } from "./view.tsx";

type ReaderPaneState = "empty" | "loading" | "loaded";
type ReaderSplitAxis = "horizontal" | "vertical";

function drawCell(el: Element | null, cell: string, text: string): void {
  if (!el) return;
  drawInto(el, `reader:${cell}`, h(ReaderTextCell, { text }));
}

// One reason per grey Reader control: the shared shell explains a blocked tap
// once, so a pane with nothing open never leaves a silent dead button.
export function readerMarkGray(control: Element | null, unavailable: boolean, reasonKey?: string): void {
  if (!control) return;
  if (typeof markGrayAffordance === "function") {
    markGrayAffordance(control, unavailable, reasonKey || "");
    return;
  }
  (control as HTMLElement & { disabled: boolean }).disabled = unavailable;
  if (unavailable && reasonKey) (control as HTMLElement).dataset.balloonHelpDisabled = reasonKey;
  else delete (control as HTMLElement).dataset.balloonHelpDisabled;
}

export function updateReaderClioStageButton(): void {
  if (!readerOpenClioStageButton) return;
  const enabled = Boolean(currentReaderPage?.text && readerHasMarpFrontmatter(currentReaderPage.text));
  readerOpenClioStageButton.hidden = !enabled;
  readerOpenClioStageButton.disabled = !enabled;
}

// --- The pane's state ------------------------------------------------------------

// One owner for what the Reader pane is showing: "empty" (nothing open; the
// source-entry row is the way in), "loading", or "loaded". Layout reads this
// attribute. It used to infer "a document is open" from whether the DocMap
// handoff was enabled, so a source too short to map brought the entry row back
// over a document that was already on screen.
export function setReaderPaneState(state: ReaderPaneState): void {
  const pane = readerContentEl?.closest<HTMLElement>(".reader-pane");
  if (!pane) return;
  pane.dataset.readerState = state;
  if (state !== "loaded") delete pane.dataset.readerEntry;
  const another = document.getElementById("reader-open-another");
  if (another) readerMarkGray(another, state !== "loaded", "balloon_reader_needs_document");
}

// "Open Another Source..." over a loaded document: the entry row comes back
// for one address and folds away again on Escape or once the new source opens.
export function revealReaderSourceEntry(): void {
  const pane = readerContentEl?.closest<HTMLElement>(".reader-pane");
  if (pane?.dataset.readerState === "loaded") pane.dataset.readerEntry = "open";
  readerUrlInput?.focus();
  readerUrlInput?.select();
}

export function dismissReaderSourceEntry(): boolean {
  const pane = readerContentEl?.closest<HTMLElement>(".reader-pane");
  if (pane?.dataset.readerEntry !== "open") return false;
  delete pane.dataset.readerEntry;
  readerContentEl?.focus({ preventScroll: true });
  return true;
}

export function showReaderNote(message: string): void {
  releaseReaderPages();
  // The classic note was a wrapper the pane emptied the content area into, with
  // the note drawn inside it; keep that one extra slot so the markup does not
  // change under the stylesheets (parity with the classic window).
  const note = document.createElement("div");
  readerContentEl.replaceChildren(note);
  drawInto(note, "reader:note", h(ReaderNote, { message: String(message || "") }));
}

export function setReaderStatusText(text: string): void {
  if (!readerStatusEl) return;
  drawCell(readerStatusEl, "status", String(text ?? ""));
}

export function setReaderUrlDisplayText(text: string): void {
  if (!readerUrlDisplayEl) return;
  drawCell(readerUrlDisplayEl, "url", String(text ?? ""));
}

// Every way of leaving the pane without a readable document -- nothing open, a
// File Floppy file that has gone, a fetch in flight -- drops the same controls.
export function disableReaderDocumentControls(): void {
  for (const button of [readerDocMapButton, readerSendManuscriptButton, readerFindSourcesButton]) {
    readerMarkGray(button, true, "balloon_reader_needs_document");
  }
  updateReaderClioStageButton();
  updateReaderTranslationClipButton();
}

export function resetReaderDocumentState(): void {
  releaseReaderPages();
  assignCurrentReaderPage(null);
  assignCurrentReaderClipCount(0);
  setReaderWindowTitle();
  setReaderPaneState("empty");
  setReaderUrlDisplayText("");
  setReaderStatusText(tr("ready"));
  showReaderNote(tr("reader_empty_hint"));
  disableReaderDocumentControls();
  updateMenuState();
}

export function renderReaderUnavailableTab(tab: ProjectDocumentTab | null | undefined): void {
  assignCurrentReaderPage(null);
  assignCurrentReaderClipCount(0);
  setReaderWindowTitle({ title: tab?.title || tr("reader") });
  setReaderPaneState("empty");
  setReaderUrlDisplayText(String(tab?.backing?.fileName || ""));
  setReaderStatusText(tr("reader_file_unavailable"));
  showReaderNote(tr("reader_file_unavailable"));
  disableReaderDocumentControls();
  updateMenuState();
}

export function setReaderLoadingState(message: string): void {
  document.body.classList.add("is-busy");
  assignCurrentReaderPage(null);
  assignCurrentReaderClipCount(0);
  setReaderWindowTitle();
  setReaderPaneState("loading");
  readerMarkGray(readerFetchButton, true, "balloon_disabled_working");
  setReaderStatusText(message);
  setReaderUrlDisplayText("");
  showReaderNote(message);
  disableReaderDocumentControls();
}

// --- The source rail ------------------------------------------------------------------

export function activeReaderTab(): ProjectDocumentTab | null {
  return typeof getActiveDocumentTab === "function" ? getActiveDocumentTab("reader") : null;
}

export function getReaderTabs(project: ProjectRecord | null = getActiveProject()): ProjectDocumentTab[] {
  return typeof getDocumentTabs === "function" ? getDocumentTabs("reader", project) : [];
}

export function renderReaderTabs(project: ProjectRecord | null = getActiveProject()): void {
  if (!readerTabsEl) return;
  // The rail shows the window it sits in (§4.2): a tab moved to another window
  // belongs to that window and stops rendering here.
  const instance = documentTabInstanceOfRail(readerTabsEl);
  const tabs = getWindowDocumentTabs("reader", project, instance);
  renderTdiTabStrip(readerTabsEl, tabs, {
    activeId: project?.activeDocumentTabIds?.[activeDocumentTabKey("reader", instance)],
    labelFor: (tab: ProjectDocumentTab, index: number) => `${index + 1}. ${tab.title || tab.url}`,
    compactLabelFor: (tab: ProjectDocumentTab & { url?: string }) => tab.title || tab.url || tr("reader"),
    sublabelFor: (tab: ProjectDocumentTab) => formatReaderTabSubtitle(tab),
    iconFor: () => "reader",
    closableFor: () => tabs.length > 1,
    onOpen: (tab: ProjectDocumentTab) => openReaderDocumentTab(tab.id),
    onClose: (tab: ProjectDocumentTab) => removeReaderTab(tab.id),
    onMove: (tabId: string, targetTabId: string) => {
      if (!moveDocumentTab("reader", tabId, targetTabId, project)) return;
      renderReaderTabs(project);
      window.AISystem6DeskState.saveDeskState();
    },
  });
}

export function removeReaderTab(tabId: string | null | undefined): void {
  const project = getActiveProject();
  const result = removeDocumentTab("reader", tabId, project);
  if (!result) return;
  renderReaderTabs(project);
  window.AISystem6DeskState.saveDeskState();
  if (!result.wasActive) return;

  if (result.next) {
    openReaderDocumentTab(result.next.id);
    return;
  }

  resetReaderDocumentState();
}

export function captureActiveReaderTabState(): void {
  const tab = activeReaderTab();
  if (!tab || !currentReaderPage) return;
  stampChanged(tab, () => {
    tab.title = currentReaderPage?.title || currentReaderPage?.fileName || tab.title || tr("reader");
    tab.backing = {
      ...(tab.backing || {}),
      type: currentReaderPage?.kind === "fileDisk" ? "fileDisk" : tab.backing?.type || "web",
      fileName: currentReaderPage?.fileName || tab.backing?.fileName || "",
      url: currentReaderPage?.url || tab.backing?.url || "",
    };
    tab.state = {
      ...(tab.state || {}),
      ...currentReaderPage,
      scrollTop: readerContentEl?.scrollTop || 0,
    };
  });
}

// --- Opening a page into the pane -------------------------------------------------------

export async function openReaderDocument(
  readerDoc: ReaderPage | null | undefined,
  options: { status?: string } = {},
): Promise<void> {
  if (!readerDoc?.text?.trim()) {
    setStatus(tr("reader_no_page"));
    return;
  }

  const isDocMap =
    Boolean(readerDoc.fileName && /^DocMap\b/i.test(readerDoc.fileName)) ||
    (typeof isExportedDocMapMarkdown === "function" && isExportedDocMapMarkdown(readerDoc.text));

  // DocMap files open in the tool, which is lazy. Load it up front so the map
  // branch below actually runs; a load failure keeps the plain-text fallback.
  if (isDocMap) {
    try {
      await ensureDocMapModule();
    } catch {
      // The text fallback below is the recovery path.
    }
  }

  if (
    isDocMap &&
    typeof window.AISystem6DocMap?.restoreDocMapFromMarkdown === "function" &&
    typeof window.showDocMap === "function"
  ) {
    const restoredMap = window.AISystem6DocMap.restoreDocMapFromMarkdown(readerDoc.text, {
      label: readerDoc.fileName || readerDoc.title || tr("docmap"),
      scope: readerDoc.kind === "fileDisk" ? "fileDisk" : "web",
      allowGeneric: true,
    });
    if (restoredMap) {
      window.showDocMap(restoredMap, {
        focus: true,
        statusMessage: tr("docmap_reopened", readerDoc.fileName || readerDoc.title || tr("docmap")),
      });
      if (readerDoc.fileName) {
        setTimeout(() => {
          closeReaderFileDocumentTabs([readerDoc.fileName as string]);
        }, 0);
      }
      return;
    }
  }

  releaseReaderPages();
  assignCurrentReaderPage({
    kind: readerDoc.kind || "web",
    title: readerDocumentTitle(readerDoc),
    text: readerDoc.text,
    source: readerDoc.source || readerDoc.url || readerDoc.fileName || "",
    url: readerDoc.url || "",
    site: readerDoc.site || "",
    author: readerDoc.author || "",
    date: readerDoc.date || "",
    fileName: readerDoc.fileName || "",
    videoTranscript: readerDoc.videoTranscript || null,
  });
  assignCurrentReaderClipCount(0);
  // the page assigned above; read live, as another open may replace it across the await
  const shownPage = (): ReaderPage => currentReaderPage as ReaderPage;
  setReaderWindowTitle(currentReaderPage);

  let renderedVideoTranscript = false;
  if (shownPage().videoTranscript) {
    try {
      await window.AISystem6LazyLoader.ensureVideoTranscriptModule();
      shownPage().videoTranscript =
        readerVideoTranscriptSource(shownPage().fileName) || shownPage().videoTranscript;
      renderedVideoTranscript = Boolean(shownPage().videoTranscript);
    } catch {
      renderedVideoTranscript = false;
    }
  }
  window.AISystem6Reader.renderReaderDocumentView({ renderedVideoTranscript });

  setReaderStatusText(
    options.status || (renderedVideoTranscript ? tr("reader_video_transcript_view") : tr("reader_reading_mode")),
  );
  setReaderUrlDisplayText(readerDocumentDisplaySource(currentReaderPage));
  setReaderPaneState("loaded");
  if (readerUrlInput) readerUrlInput.value = "";
  for (const button of [readerDocMapButton, readerSendManuscriptButton, readerFindSourcesButton]) {
    readerMarkGray(button, false, "balloon_reader_needs_document");
  }
  updateReaderClioStageButton();
  updateReaderTranslationClipButton();
  updateMenuState();
  syncReaderPagesView(shownPage());
}

export function openReaderWindowWithTabs(): void {
  const project = getActiveProject();
  renderReaderTabs(project);
  const active = activeReaderTab();
  window.AISystem6WindowManager.openWindow("reader");
  if (!currentReaderPage && active) openReaderDocumentTab(active.id);
  if (!currentReaderPage && !active) readerUrlInput?.focus();
}

export function handleReaderOpenButton(): void {
  if (readerUrlInput?.value.trim()) {
    fetchReaderPage();
    return;
  }
  promptReaderFileImport();
}

// --- The window title and the selection bar ------------------------------------------------

export function setReaderWindowTitle(page: { title?: string; fileName?: string } | null = null): void {
  if (!readerTitleEl) return;
  const appTitle = tr("reader");
  const documentTitle = page?.title || page?.fileName || "";
  readerTitleEl.dataset.i18n = "reader";
  drawCell(readerTitleEl, "title", String(appTitle));
  readerTitleEl.title = documentTitle ? `${appTitle} — ${documentTitle}` : appTitle;
}

// Harvest R17: one chrome default at a time. Open while empty / no selection;
// Clip while a passage is selected; Ask never competes as a second primary.
export function syncReaderSurfacePrimary({ hasSelection = false }: { hasSelection?: boolean } = {}): void {
  const openBtn = document.getElementById("reader-fetch-button");
  const clipBtn = readerClipButton || document.getElementById("reader-clip-button");
  const askBtn = document.getElementById("reader-ask-button");
  const pageReady = Boolean(currentReaderPage);
  openBtn?.classList.toggle("default", !hasSelection);
  clipBtn?.classList.toggle("default", hasSelection);
  askBtn?.classList.toggle("default", pageReady && !hasSelection && !(askBtn as HTMLButtonElement | null)?.disabled);
}

export function updateReaderTranslationClipButton(): void {
  const { text } = getReaderSelection();
  const active = Boolean(currentReaderPage) && Boolean(text);
  if (text !== readerSelectionReceipt) assignReaderSelectionReceipt("");
  const bar = document.getElementById("reader-selection-bar");
  if (bar) {
    // A class, not data-open: the desk's click dispatcher reads any
    // [data-open] ancestor as "open this window" and took the Clip click.
    bar.classList.toggle("is-open", active);
    (bar as HTMLElement & { inert: boolean }).inert = !active;
  }
  const count = document.getElementById("reader-selection-count");
  if (count) {
    count.textContent = !active
      ? ""
      : readerSelectionReceipt
        ? tr("reader_selection_clipped")
        : tr("reader_selection_count", countSelectionWords(text));
  }
  if (readerClipButton) readerClipButton.disabled = !active;

  const targetLanguage = active ? window.AISystem6Translation.getTranslationTargetForUi(text) : null;
  if (readerClipTranslateButton) {
    readerClipTranslateButton.hidden = !targetLanguage;
    readerClipTranslateButton.disabled = !targetLanguage;
    readerClipTranslateButton.textContent =
      targetLanguage === "zh"
        ? tr("clip_translate_to_chinese")
        : targetLanguage
          ? tr("clip_translate_to_english")
          : tr("clip_translate");
  }
  syncReaderSurfacePrimary({ hasSelection: active });
  updateDocMapEntryButtons();
}

// --- The split rail ---------------------------------------------------------------------------

export function readerSplitAxis(): ReaderSplitAxis {
  if (!readerWorkspaceEl) return "horizontal";
  return getComputedStyle(readerWorkspaceEl).flexDirection === "column" ? "vertical" : "horizontal";
}

export function clampReaderQueueSize(size: number, axis: ReaderSplitAxis = readerSplitAxis()): number {
  if (!readerWorkspaceEl) return size;
  const rect = readerWorkspaceEl.getBoundingClientRect();
  const total = axis === "vertical" ? rect.height : rect.width;
  if (total <= 0) return Math.round(size);
  const minQueue = axis === "vertical" ? 72 : 150;
  const minContent = axis === "vertical" ? 96 : 300;
  const handleSize =
    axis === "vertical"
      ? readerSplitHandleEl?.getBoundingClientRect().height || 8
      : readerSplitHandleEl?.getBoundingClientRect().width || 8;
  const availableMax = total - minContent - handleSize - 8;
  const maxQueue = Math.max(minQueue, availableMax);
  return Math.round(Math.min(Math.max(size, minQueue), maxQueue));
}

export function setReaderQueueSize(size: number, options: { axis?: ReaderSplitAxis; save?: boolean } = {}): void {
  if (!readerWorkspaceEl) return;
  const axis = options.axis || readerSplitAxis();
  const clamped = clampReaderQueueSize(size, axis);
  readerWorkspaceEl.style.setProperty("--reader-tabs-size", `${clamped}px`);
  readerSplitHandleEl?.setAttribute("aria-orientation", axis === "vertical" ? "horizontal" : "vertical");
  readerSplitHandleEl?.setAttribute("aria-valuenow", String(clamped));
  if (options.save) rememberReaderSplitSize(axis, clamped);
}

// The axis is a container query answer, and a container that is `display: none`
// has no size -- so this run at boot reads the media fallback and writes an
// inline `--reader-tabs-size` that outranks every stylesheet for the rest of
// the session. The window must re-answer the question once it is on screen,
// which is what readerOnReveal is for below.
export function applyReaderQueueSize(): void {
  const axis = readerSplitAxis();
  const sizes = storedReaderSplitSizes();
  const fallback = axis === "vertical" ? 150 : 190;
  setReaderQueueSize(Number(sizes[axis]) || fallback, { axis });
}

export function initReaderSplitHandle(): void {
  if (!readerWorkspaceEl || !readerSplitHandleEl) return;

  applyReaderQueueSize();
  window.addEventListener("resize", applyReaderQueueSize);
  initReaderDropZone();

  readerSplitHandleEl.addEventListener("pointerdown", (event) => {
    if (readerTabsEl?.classList.contains("is-hidden")) return;
    if (readerWorkspaceEl?.classList.contains("is-reader-tabs-horizontal")) return;
    event.preventDefault();
    const axis = readerSplitAxis();
    const startPoint = axis === "vertical" ? event.clientY : event.clientX;
    const startSize = readerTabsEl?.getBoundingClientRect()[axis === "vertical" ? "height" : "width"] || 0;
    readerSplitHandleEl?.setPointerCapture?.(event.pointerId);
    document.body.classList.add("is-resizing-reader");

    const onPointerMove = (moveEvent: PointerEvent): void => {
      const currentPoint = axis === "vertical" ? moveEvent.clientY : moveEvent.clientX;
      setReaderQueueSize(startSize + currentPoint - startPoint, { axis, save: true });
    };

    const finish = (): void => {
      document.body.classList.remove("is-resizing-reader");
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  });

  readerSplitHandleEl.addEventListener("keydown", (event) => {
    if (readerWorkspaceEl?.classList.contains("is-reader-tabs-horizontal")) return;
    const axis = readerSplitAxis();
    const keyDelta =
      {
        ArrowLeft: axis === "horizontal" ? -16 : 0,
        ArrowRight: axis === "horizontal" ? 16 : 0,
        ArrowUp: axis === "vertical" ? -16 : 0,
        ArrowDown: axis === "vertical" ? 16 : 0,
      }[event.key] || 0;
    if (!keyDelta) return;
    event.preventDefault();
    const current = readerTabsEl?.getBoundingClientRect()[axis === "vertical" ? "height" : "width"] || 0;
    setReaderQueueSize(current + keyDelta, { axis, save: true });
  });
}

export function initReaderDropZone(): void {
  if (!readerWorkspaceEl || readerWorkspaceEl.dataset.readerDropReady === "true") return;
  readerWorkspaceEl.dataset.readerDropReady = "true";
  const readerWindowEl = window.AISystem6WindowManager.getWindow("reader");
  const readerDropTargets = [readerWindowEl, readerWorkspaceEl, readerContentEl].filter(
    (target): target is HTMLElement => Boolean(target),
  );
  const isPointInReaderWindow = (event: DragEvent): boolean => {
    if (!readerWindowEl || typeof event.clientX !== "number" || typeof event.clientY !== "number") return false;
    const rect = readerWindowEl.getBoundingClientRect();
    return (
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom
    );
  };
  const isReaderDropEvent = (event: DragEvent): boolean =>
    Boolean((event.target as Element | null)?.closest?.('[data-window="reader"]')) || isPointInReaderWindow(event);

  // Dragging a Reader selection out creates a Clipping File on drop.
  readerContentEl?.addEventListener("dragstart", (event) => {
    const dragEvent = event as DragEvent;
    const { selection, text } = getReaderSelection();
    if (!text || !dragEvent.dataTransfer) return;
    const context = getReaderSelectionContext(selection, text);
    const payload = {
      type: "clipping-selection",
      text,
      projectId: activeProjectId,
      sourceType: currentReaderPage?.kind || "web",
      sourceTitle: currentReaderPage?.title || "",
      sourceUrl: currentReaderPage?.url || "",
      capturedAt: new Date().toISOString(),
      before: context?.before || "",
      after: context?.after || "",
    };
    dragEvent.dataTransfer.setData("application/json", JSON.stringify(payload));
    dragEvent.dataTransfer.setData("text/plain", text);
    dragEvent.dataTransfer.effectAllowed = "copy";
    (
      window.AISystem6DragDrop as { beginSpringFolderSession?(dragData: unknown): boolean } | undefined
    )?.beginSpringFolderSession?.(payload);
  });

  for (const target of readerDropTargets) {
    target.addEventListener(
      "dragenter",
      (event) => {
        const dragEvent = event as DragEvent;
        if (!readerCanAcceptDrop(dragEvent)) return;
        dragEvent.preventDefault();
        readerWorkspaceEl?.classList.add("is-dragging");
      },
      { capture: true },
    );

    target.addEventListener(
      "dragover",
      (event) => {
        const dragEvent = event as DragEvent;
        if (!readerCanAcceptDrop(dragEvent)) return;
        dragEvent.preventDefault();
        dragEvent.stopPropagation();
        if (dragEvent.dataTransfer)
          dragEvent.dataTransfer.dropEffect = readerDropEffect(dragEvent) as DataTransfer["dropEffect"];
        readerWorkspaceEl?.classList.add("is-dragging");
      },
      { capture: true },
    );

    target.addEventListener("drop", (event) => handleReaderDrop(event as DragEvent), { capture: true });
  }

  readerWorkspaceEl.addEventListener("dragleave", (event) => {
    if (!readerWorkspaceEl?.contains((event as DragEvent).relatedTarget as Node | null)) {
      readerWorkspaceEl?.classList.remove("is-dragging");
    }
  });

  document.addEventListener(
    "dragover",
    (event) => {
      const dragEvent = event as DragEvent;
      if (!isReaderDropEvent(dragEvent) || !readerCanAcceptDrop(dragEvent)) return;
      dragEvent.preventDefault();
      dragEvent.stopPropagation();
      if (dragEvent.dataTransfer)
        dragEvent.dataTransfer.dropEffect = readerDropEffect(dragEvent) as DataTransfer["dropEffect"];
      readerWorkspaceEl?.classList.add("is-dragging");
    },
    { capture: true },
  );

  document.addEventListener(
    "drop",
    (event) => {
      const dragEvent = event as DragEvent;
      if (!isReaderDropEvent(dragEvent)) return;
      handleReaderDrop(dragEvent);
    },
    { capture: true },
  );
}

// --- Mount and lifecycle -----------------------------------------------------------------------

let readerMounted = false;

export function mountReaderRuntime(): boolean {
  if (readerMounted) return true;
  readerMounted = true;
  readerAskForm?.addEventListener("submit", askReaderQuestion);
  registerAskBarSource("reader", describeReaderAskScope);
  initReaderSplitHandle();
  readerUrlInput?.addEventListener("keydown", (event) => {
    if (eventIsTextComposition(event)) return;
    if (event.key === "Enter") {
      event.preventDefault();
      fetchReaderPage();
    } else if (event.key === "Escape" && dismissReaderSourceEntry()) event.preventDefault();
  });
  return true;
}

// Called from the window registry's onReveal phase -- the only moment a window
// can be measured, because onOpen still runs while it is hidden.
export function readerOnReveal(): void {
  applyReaderQueueSize();
}

function readerIsFront(): boolean {
  return (document.querySelector<HTMLElement>(".window.is-active")?.dataset.window || "") === "reader";
}

function readerControlReady(selector: string): boolean {
  const control = document.querySelector<HTMLElement & { disabled?: boolean; hidden?: boolean }>(selector);
  return Boolean(control) && !control?.disabled && !control?.hidden;
}

function readerReadiness(): { selectionReady?: boolean; wholeReady?: boolean } | null {
  return readerIsFront() && typeof docMapReadinessForSurface === "function"
    ? docMapReadinessForSurface("reader")
    : null;
}

const readerCommandAvailability: Record<string, () => unknown> = {
  "open-reader": () => true,
  "reader-open-source": () => true,
  "reader-open-another": () => Boolean(currentReaderPage),
  "reader-clip": () => readerControlReady("#reader-clip-button"),
  "reader-clip-translate": () => readerControlReady("#reader-clip-translate-button"),
  "reader-send-manuscript": () => readerControlReady("#reader-send-manuscript"),
  "reader-make-docmap": () => readerControlReady("#reader-docmap-button"),
  "reader-docmap-selection": () => Boolean(readerReadiness()?.selectionReady),
  "reader-docmap-source": () => Boolean(readerReadiness()?.wholeReady),
  "reader-open-clio-stage": () => readerControlReady("#reader-open-clio-stage"),
  "reader-find-sources": () => readerControlReady("#reader-find-sources"),
  "reader-make-office-copy": () =>
    Boolean(currentReaderPage) &&
    /\.(pages|numbers|key)$/i.test(currentReaderPage?.fileName || "") &&
    readerIworkSources.has(`${activeProjectId}::${currentReaderPage?.fileName}`),
  "focus-reader-question": () => Boolean(currentReaderPage?.text),
};

const readerCommands: Array<[string, () => unknown]> = [
  [
    "open-reader",
    () => {
      if (typeof openReaderWindowWithTabs === "function") {
        openReaderWindowWithTabs();
        return;
      }
      window.AISystem6WindowManager.openWindow("reader");
      readerUrlInput?.focus();
    },
  ],
  ["reader-open-source", handleReaderOpenButton],
  ["reader-open-another", revealReaderSourceEntry],
  // read when the command runs: the window module is evaluated before features/reader.ts installs the surface
  ["reader-clip", () => window.AISystem6Reader.clipReaderSelection()],
  ["reader-clip-translate", clipReaderSelectionWithTranslation],
  ["reader-send-manuscript", sendReaderCopyToManuscript],
  ["reader-make-docmap", () => makeDocMapForRange("auto")],
  [
    "reader-docmap-selection",
    () => {
      const context = window.AISystem6SelectionServices.readerSelectionContext();
      if (!context) return setStatus(tr("select_text_first"));
      return makeDocMapForRange("selection", context);
    },
  ],
  ["reader-docmap-source", () => makeDocMapForRange("source")],
  ["reader-find-sources", runReaderFindSources],
  ["reader-open-clio-stage", openCurrentReaderInClioStage],
  [
    "reader-make-office-copy",
    () =>
      window.AISystem6LazyLoader.ensureIworkReadingModule()
        .then(() => window.AISystem6IworkReading?.makeOfficeCopy?.())
        .catch(() => setStatus(tr("iwork_copy_failed", ""))),
  ],
  ["focus-reader-question", () => readerQuestionInput?.focus()],
];

// --- The names the classic desk calls -------------------------------------------------------------

const readerWindow = {
  readerMarkGray,
  updateReaderClioStageButton,
  setReaderPaneState,
  revealReaderSourceEntry,
  dismissReaderSourceEntry,
  showReaderNote,
  setReaderStatusText,
  setReaderUrlDisplayText,
  disableReaderDocumentControls,
  resetReaderDocumentState,
  renderReaderUnavailableTab,
  setReaderLoadingState,
  activeReaderTab,
  getReaderTabs,
  renderReaderTabs,
  removeReaderTab,
  captureActiveReaderTabState,
  openReaderDocument,
  openReaderWindowWithTabs,
  handleReaderOpenButton,
  setReaderWindowTitle,
  syncReaderSurfacePrimary,
  updateReaderTranslationClipButton,
  readerSplitAxis,
  clampReaderQueueSize,
  setReaderQueueSize,
  applyReaderQueueSize,
  initReaderSplitHandle,
  initReaderDropZone,
  mountReaderRuntime,
  readerOnReveal,
  readerDocumentTitle,
  readerDocumentSource,
  readerDocumentDisplaySource,
  getReaderSiteLabel,
  formatReaderTabSubtitle,
  readerReadingLength,
  extractReaderUrls,
} as const;

export type ReaderWindowApi = typeof readerWindow;

export function installReaderWindow(): void {
  Object.assign(window, readerWindow);

  window.AISystem6Runtime?.registerApplication({
    id: "reader",
    windowName: "reader",
    mount: mountReaderRuntime,
    restore: () => mountReaderRuntime(),
    commands: Object.fromEntries(
      readerCommands.map(([action, handler]) => [
        action,
        {
          handler,
          isAvailable: () =>
            action === "open-reader" ? true : readerIsFront() && (readerCommandAvailability[action] || (() => true))(),
        },
      ]),
    ),
  } as never);

  // Reader runs no loop of its own; the one thing it wants from the lifecycle
  // is the screen. A long read on a tablet should not dim mid-paragraph, and
  // the hold ends the moment the reader leaves -- hiding the window, switching
  // apps, or backgrounding the whole Home Screen App all arrive here.
  window.AISystem6ApplicationRegistry?.registerApplicationLifecycle?.("reader", {
    onSuspend: () => window.AISystem6WebPlatform?.releaseScreenWakeLock?.("reader"),
    onResume: () => window.AISystem6WebPlatform?.holdScreenWakeLock?.("reader"),
    onDispose: () => window.AISystem6WebPlatform?.releaseScreenWakeLock?.("reader"),
  });
}
