// The DocMap window, whole: its desk bar (count, handoff verbs), the layout
// switch, the empty / pending / failed states, the node strip under the canvas,
// the source rail over the project's map tabs, opening / showing / closing a
// map, the picture-reading proposal, the drop zone and the wiring (stack plan
// P3; method in internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// DocMap is a lazy window: its classic module (features/docmap.js) is summoned
// on first use, so this window installs when that module loads -- docmap.js
// calls window.AISystem6DeskIslands.installDocMapWindow() and wireDocMap() at
// its end, and the loader in core/config.js brings the islands bundle in first.
// None of these names may appear earlier than that: the desk tests for them to
// mean "the tool is here" (template section 2).
//
// What it does not own, and why it stays classic:
//   - the graph model and its Markdown: parsing, restoring, inferring, the
//     node/edge queries, the Markdown export and the IDs (features/docmap.js,
//     core/docmap-entry.js). They are what Reader, Scrapbook, Outline and the
//     model prompts read too;
//   - the markmap/d3 renderer and its canvas controls: renderDocMapTree,
//     renderDocMapMarkmap, renderDocMapReadOnly, the mirror pass, fit / focus /
//     zoom / canvas selection. That is a third-party renderer's own layer, like
//     the Reader's article -- this window decides when to draw and which map,
//     it does not rebuild the picture as components;
//   - the print pipeline, the model calls, the edit/rename/delete/move record
//     mutations and the handoff commands (Question Sheet, Outline, save, chart,
//     slides, HKRR): commands that write other applications' records;
//   - the desk's map state (`currentDocMap`, `selectedDocMapNodeId`,
//     `docMapZoomMode`) and the renderer instance: other modules and the
//     renderer read and write them, so the window reads them by bare name.

import { h } from "preact";
import { importDocMapDroppedFiles, makeDocMapFromMountedFileDrop, assignCurrentDocMap, assignSelectedDocMapNodeId, currentDocMap, docMapAskForm, docMapAskHkrrButton, docMapCommandMenu, docMapCommandSummary, docMapCountEl, docMapDropZoneEl, docMapFitViewButton, docMapFocusRootButton, docMapInsertOutlineButton, docMapLayoutButtons, docMapLayoutToggleButton, docMapPrintPdfButton, docMapSaveButton, docMapSendQuestionButton, docMapTabsEl, docMapTreeEl, docMapZoomInButton, docMapZoomOutButton, selectedDocMapNodeId } from "../../../../app.ts";
import { registerAskBarSource } from "../../../core/ask-bar.ts";
import { tr, withDocMap } from "../../../core/config.ts";
import { docMapLayoutFor, docMapRangeLabel, docMapSourceFromPicture } from "../../../core/docmap-entry.ts";
import { registerExternalFileDropSurface } from "../../../core/external-drop.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import {
  documentTabInstanceOfRail,
  getActiveDocumentTab,
  getActiveProject,
  getDocumentTabs,
  getWindowDocumentTabs,
  moveDocumentTab,
  removeDocumentTab,
  renderTdiTabStrip,
  setActiveDocumentTab,
  setupTdiRailResize,
  stampChanged,
  upsertDocumentTab,
} from "../../../features/project-disk.ts";
import { StatusCell } from "../../islands/status-cell.tsx";
import { drawInto } from "../../slot.ts";
import { DocMapEmptyNoteView, DocMapNodeStripView } from "./view.tsx";

// The tree element is reused; a serial makes every empty draw a fresh one, like
// the innerHTML replacement it replaces.
let docMapDrawSerial = 0;

interface DocMapTabState {
  map?: DeskMapNodeMap | null;
  selectedNodeId?: string;
  zoomMode?: string;
  pending?: DocMapPending | null;
  origin?: Record<string, unknown>;
}

interface DocMapPending {
  status: string;
  message: string;
  label: string;
  scope: string;
  rangeMode: string;
  chars: number;
  retryable: boolean;
}

interface DocMapSource {
  label?: string;
  scope?: string;
  rangeMode?: string;
  text?: string;
  [field: string]: unknown;
}

function drawCell(el: Element | null, cell: string, text: string): void {
  if (!el) return;
  drawInto(el, `docMap:${cell}`, h(StatusCell, { text }));
}

// --- The map state the window owns -------------------------------------------------

let docMapPendingSource: DocMapPending | null = null;
const docMapPendingSources = new Map<string, DocMapSource>();

function docMapPendingRecord(source: DocMapSource | null | undefined, status = "mapping", message = ""): DocMapPending {
  return {
    status,
    message,
    label: source?.label || tr("docmap"),
    scope: source?.scope || "",
    rangeMode: source?.rangeMode || "source",
    chars: source?.text?.length || 0,
    retryable: status === "error",
  };
}

// --- The layout switch --------------------------------------------------------------

export function syncDocMapLayoutControls(map: DeskMapNodeMap | null = currentDocMap): void {
  const layout = docMapLayoutFor(map);
  if (!docMapLayoutToggleButton) return;
  docMapLayoutToggleButton.dataset.docmapLayout = layout;
  docMapLayoutButtons?.forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.docmapLayoutOption === layout ? "true" : "false");
  });
}

export function setCurrentDocMapLayout(layout: unknown): void {
  const nextLayout = layout === "balanced" ? "balanced" : "right";
  window.docMapZoomMode = "fit";
  if (currentDocMap && currentDocMap.kind !== "videoDocMap") {
    currentDocMap.layout = nextLayout;
    const tab = activeDocMapTab();
    if (tab) {
      stampChanged(tab, () => {
        tab.state = {
          ...(tab.state || {}),
          map: structuredClone(currentDocMap),
          selectedNodeId: selectedDocMapNodeId || "central",
          zoomMode: "fit",
        };
      });
    }
    renderDocMap();
  }
  syncDocMapLayoutControls();
  window.AISystem6DeskState.saveDeskState();
  window.AISystem6DocMap.queueDocMapFitToView();
}

// --- The desk bar and the empty / pending note -----------------------------------------

// Handoff verbs act on a generated map. With none, they stay grey and Balloon
// Help says why — same pattern as Searcher / Find File, instead of a status
// scold after the click.
export function syncDocMapHandoffActions({ hasMap = false }: { hasMap?: boolean } = {}): void {
  const needsMap = "balloon_docmap_needs_map";
  if (docMapCommandSummary) {
    docMapCommandSummary.dataset.balloonHelpDisabled = needsMap;
    docMapCommandSummary.classList.toggle("is-disabled", !hasMap);
  }
  docMapLayoutButtons?.forEach((button) => {
    button.dataset.balloonHelpDisabled = needsMap;
  });
  const askButton = document.querySelector<HTMLElement>("#docmap-ask-button");
  if (askButton) askButton.dataset.balloonHelpDisabled = needsMap;
  const entries: Array<[Element | null | undefined, string]> = [
    [docMapSendQuestionButton, needsMap],
    [docMapAskHkrrButton, needsMap],
    [docMapInsertOutlineButton, needsMap],
    [docMapSaveButton, "balloon_docmap_save_disabled"],
    [docMapPrintPdfButton, needsMap],
  ];
  for (const [button, key] of entries) {
    if (!button) continue;
    (button as HTMLElement).dataset.balloonHelpDisabled = key;
  }
}

export function syncDocMapEmptyMarker(hasMap: boolean = false): void {
  const win =
    typeof window.AISystem6WindowManager?.getWindow === "function"
      ? window.AISystem6WindowManager.getWindow("docMap")
      : document.querySelector('[data-window="docMap"]');
  if (!win) return;
  // Goal #2: empty / pending DocMap marks data-empty so narrow CSS can calm
  // grey toolbar chrome and keep the idle note readable.
  if (hasMap) win.removeAttribute("data-empty");
  else win.setAttribute("data-empty", "");
}

// The projectDiskEmpty island's shell, written by the window: the idle note
// offers Reader as the one next source step; a failed pending map offers Retry.
// --- The renderer seam and the window's own drawing -------------------------------------

export function renderDocMap(): void {
  if (!docMapTreeEl) return;
  const map = currentDocMap;
  if (!map) {
    if (window.docMapMarkmapInstance) {
      window.docMapMarkmapInstance.destroy?.();
      window.docMapMarkmapInstance = null;
    }
    const pending = (activeDocMapTab()?.state as DocMapTabState | undefined)?.pending || docMapPendingSource;
    if (pending) {
      const failed = pending.status === "error";
      docMapTreeEl.setAttribute("aria-busy", failed ? "false" : "true");
      drawCell(
        docMapCountEl,
        "count",
        String(failed ? tr("docmap_failed_status") : tr("docmap_pending_status", docMapRangeLabel(pending.rangeMode))),
      );
      const note = failed
        ? tr("docmap_pending_failed", pending.message || tr("docmap_model_quality_failed"))
        : tr(
            "docmap_pending_note",
            pending.label || tr("docmap"),
            docMapRangeLabel(pending.rangeMode),
            pending.chars || 0,
          );
      docMapDrawSerial += 1;
      drawInto(
        docMapTreeEl,
        `docMap:empty:${docMapDrawSerial}`,
        h(DocMapEmptyNoteView, {
          message: String(note),
          actionLabel: pending.retryable ? String(tr("docmap_retry")) : "",
          action: pending.retryable ? "docmap-retry-pending" : "",
        }),
      );
      docMapTreeEl.dataset.docmapState = failed ? "failed" : "pending";
    } else {
      docMapTreeEl.removeAttribute("aria-busy");
      drawCell(docMapCountEl, "count", String(tr("docmap_nodes_count", 0)));
      // Goal #2/#6: idle DocMap offers Reader as the one next source step
      // (retry already owns the pending/failed empty). Map remains honest —
      // opening Reader never pretends a structure already exists.
      docMapDrawSerial += 1;
      drawInto(
        docMapTreeEl,
        `docMap:empty:${docMapDrawSerial}`,
        h(DocMapEmptyNoteView, {
          message: String(tr("docmap_empty")),
          actionLabel: String(tr("reader")),
          action: "open-reader",
        }),
      );
      docMapTreeEl.dataset.docmapState = "idle";
    }
    if (docMapCommandMenu) {
      docMapCommandMenu.classList.add("is-disabled");
      docMapCommandMenu.removeAttribute("open");
    }
    if (docMapCommandSummary) docMapCommandSummary.setAttribute("aria-disabled", "true");
    syncDocMapLayoutControls(null);
    docMapLayoutButtons?.forEach((button) => {
      (button as HTMLButtonElement).disabled = true;
    });
    for (const button of [
      docMapSendQuestionButton,
      docMapAskHkrrButton,
      docMapInsertOutlineButton,
      docMapSaveButton,
      docMapPrintPdfButton,
    ]) {
      if (button) (button as HTMLButtonElement).disabled = true;
    }
    syncDocMapHandoffActions({ hasMap: false });
    syncDocMapEmptyMarker(false);
    renderDocMapNodeStrip();
    return;
  }

  const nodes = window.flattenDocMapNodes(map.nodes);
  docMapTreeEl.removeAttribute("aria-busy");
  if (map.kind !== "videoDocMap") map.layout = docMapLayoutFor(map);
  if (!selectedDocMapNodeId) assignSelectedDocMapNodeId("central");
  const node = window.selectedDocMapNode();
  drawCell(
    docMapCountEl,
    "count",
    String(tr("docmap_nodes_scope", nodes.length, docMapRangeLabel(map.sourceMeta?.rangeMode))),
  );
  docMapTreeEl.innerHTML = window.renderDocMapTree(map);
  if (!window.markmap?.Markmap || !window.markmap?.Transformer) {
    window.AISystem6DocMap.ensureDocMapMarkmap().then(() => {
      if (currentDocMap !== map) return;
      renderDocMap();
    });
  }
  requestAnimationFrame(window.restoreDocMapCanvasView);
  if (docMapCommandMenu) docMapCommandMenu.classList.remove("is-disabled");
  if (docMapCommandSummary) docMapCommandSummary.setAttribute("aria-disabled", "false");
  syncDocMapLayoutControls(map);
  docMapLayoutButtons?.forEach((button) => {
    (button as HTMLButtonElement).disabled = map.kind === "videoDocMap";
  });
  for (const button of [
    docMapSendQuestionButton,
    docMapAskHkrrButton,
    docMapInsertOutlineButton,
    docMapSaveButton,
    docMapPrintPdfButton,
  ]) {
    if (button) {
      (button as HTMLButtonElement).disabled = !node && button !== docMapSaveButton && button !== docMapAskHkrrButton;
    }
  }
  if (docMapInsertOutlineButton && map.kind === "videoDocMap") {
    docMapInsertOutlineButton.disabled = true;
  }
  syncDocMapHandoffActions({ hasMap: true });
  syncDocMapEmptyMarker(true);
  renderDocMapNodeStrip();
}

// The picked branch, under the canvas: its title, the source words it is
// anchored to (or its summary when it carries no quotation), and what can be
// done with that branch alone. Built by the window, so the strip loads with the
// lazy DocMap module instead of riding every boot.
export function ensureDocMapNodeStrip(): HTMLElement | null {
  const existing = document.getElementById("docmap-node-strip");
  if (existing) return existing;
  const layout = docMapTreeEl?.closest<HTMLElement>(".docmap-layout");
  if (!layout) return null;
  const strip = document.createElement("div");
  strip.id = "docmap-node-strip";
  strip.className = "docmap-node-strip";
  strip.hidden = true;
  strip.setAttribute("role", "region");
  drawInto(strip, "doc-map:node-strip", h(DocMapNodeStripView, {}));
  strip.addEventListener("click", (event) => {
    const command = (event.target as Element | null)?.closest<HTMLElement>("[data-docmap-node-command]")?.dataset
      .docmapNodeCommand;
    if (command === "question") window.sendDocMapNodeToQuestionSheet();
    else if (command === "outline") window.AISystem6DocMap.insertDocMapNodeAsOutline();
    else if (command === "ask") document.querySelector<HTMLElement>("#docmap-question")?.focus();
  });
  layout.append(strip);
  return strip;
}

export function renderDocMapNodeStrip(): void {
  const strip = ensureDocMapNodeStrip();
  if (!strip) return;
  const picked = window.pickedDocMapNode();
  strip.hidden = !picked;
  if (!picked) return;
  strip.setAttribute("aria-label", tr("docmap_node_strip"));
  const strong = strip.querySelector("strong");
  if (strong) strong.textContent = String(picked.title || "");
  const detail = picked.quote || (picked.summary && picked.summary !== picked.title ? picked.summary : "");
  const detailEl = strip.querySelector("span");
  if (detailEl) {
    detailEl.textContent = String(detail || "");
    detailEl.classList.toggle("is-quote", Boolean(picked.quote));
  }
  const labels: Record<string, string> = {
    ask: "docmap_ask_branch",
    outline: "insert_as_outline",
    question: "send_to_question_sheet",
  };
  strip.querySelectorAll<HTMLElement>("[data-docmap-node-command]").forEach((button) => {
    button.textContent = tr(labels[button.dataset.docmapNodeCommand || ""] || "");
  });
}

// --- The source rail ------------------------------------------------------------------

export function activeDocMapTab(): ProjectDocumentTab | null {
  return typeof getActiveDocumentTab === "function" ? getActiveDocumentTab("docMap") : null;
}

export function captureActiveDocMapTabState(): void {
  const tab = activeDocMapTab();
  if (!tab || !currentDocMap) return;
  if (currentDocMap.kind === "videoDocMap" && currentDocMap.status !== "saved") return;
  stampChanged(tab, () => {
    tab.title = currentDocMap?.title || tab.title || tr("docmap");
    tab.state = {
      ...(tab.state || {}),
      map: structuredClone(currentDocMap),
      selectedNodeId: selectedDocMapNodeId || "central",
      zoomMode: window.docMapZoomMode || "fit",
    };
  });
}

export function renderDocMapTabs(): void {
  if (!docMapTabsEl || typeof getDocumentTabs !== "function") return;
  // The rail shows the window it sits in (§4.2): a tab moved to another window
  // belongs to that window and stops rendering here.
  const instance = documentTabInstanceOfRail(docMapTabsEl);
  const tabs = getWindowDocumentTabs("docMap", getActiveProject(), instance);
  const activeId = getActiveDocumentTab("docMap", getActiveProject(), instance)?.id;
  renderTdiTabStrip(docMapTabsEl, tabs, {
    activeId,
    labelFor: (tab: ProjectDocumentTab) => tab.title || tr("docmap"),
    compactLabelFor: (tab: ProjectDocumentTab) => tab.title || tr("docmap"),
    sublabelFor: () => tr("docmap"),
    iconFor: () => "docMap",
    onOpen: (tab: ProjectDocumentTab) => openDocMapTab(tab.id, { ensureWindow: false }),
    onClose: (tab: ProjectDocumentTab) => closeDocMapTab(tab.id),
    onMove: (tabId: string, targetTabId: string) => {
      captureActiveDocMapTabState();
      if (!moveDocumentTab("docMap", tabId, targetTabId)) return;
      renderDocMapTabs();
      window.AISystem6DeskState.saveDeskState();
    },
  });
  setupTdiRailResize(docMapTabsEl.closest(".tdi-shell"), { storageKey: "aiSystem6.tdiRail.docMap" });
}

export function openDocMapTab(
  tabId: string | null | undefined,
  { ensureWindow = true }: { ensureWindow?: boolean } = {},
): boolean {
  captureActiveDocMapTabState();
  const tab = typeof setActiveDocumentTab === "function" ? setActiveDocumentTab("docMap", tabId) : null;
  if (!tab) return false;
  assignCurrentDocMap(structuredClone((tab.state as DocMapTabState | undefined)?.map || null));
  if (currentDocMap && currentDocMap.kind !== "videoDocMap") currentDocMap.layout = docMapLayoutFor(currentDocMap);
  assignSelectedDocMapNodeId((tab.state as DocMapTabState | undefined)?.selectedNodeId || "central");
  window.docMapZoomMode = (tab.state as DocMapTabState | undefined)?.zoomMode || "fit";
  renderDocMapTabs();
  renderDocMap();
  const win = window.AISystem6WindowManager.getWindow("docMap");
  if (ensureWindow || win?.classList.contains("is-hidden")) window.AISystem6WindowManager.openWindow("docMap");
  window.AISystem6DeskState.saveDeskState();
  return true;
}

export function openDocMapWindowWithTabs(): void {
  renderDocMapTabs();
  const active = activeDocMapTab();
  if (active && !currentDocMap) {
    openDocMapTab(active.id);
    return;
  }
  window.AISystem6WindowManager.openWindow("docMap");
}

export function closeDocMapTab(tabId: string | null | undefined): boolean {
  const project = getActiveProject();
  if (!project) return false;
  docMapPendingSources.delete(String(tabId || ""));
  captureActiveDocMapTabState();
  const result = removeDocumentTab("docMap", tabId, project);
  if (!result) return false;
  if (result.wasActive) {
    if (result.next) {
      openDocMapTab(result.next.id);
    } else {
      assignCurrentDocMap(null);
      assignSelectedDocMapNodeId(null);
      renderDocMapTabs();
      renderDocMap();
    }
  } else {
    renderDocMapTabs();
  }
  window.AISystem6DeskState.saveDeskState();
  return true;
}

// --- Pending maps and showing one ---------------------------------------------------------

export function beginPendingDocMap(source: DocMapSource | null | undefined, existingTabId = ""): string {
  captureActiveDocMapTabState();
  const pending = docMapPendingRecord(source);
  const pendingId = existingTabId || crypto.randomUUID();
  const tab =
    typeof upsertDocumentTab === "function"
      ? upsertDocumentTab("docMap", "docmap", {
          id: existingTabId || undefined,
          title: source?.label || tr("docmap"),
          backing: { type: "docmapPending", id: pendingId },
          state: {
            map: null,
            selectedNodeId: "central",
            pending,
            origin: {
              app: source?.scope === "teachtext" ? "teachText" : source?.scope || "",
              scope: source?.scope || "",
              title: source?.label || tr("docmap"),
            },
          },
          forceNew: !existingTabId,
        })
      : null;
  const key = tab?.id || "__window__";
  if (source) docMapPendingSources.set(key, source);
  docMapPendingSource = pending;
  if (tab && typeof setActiveDocumentTab === "function") setActiveDocumentTab("docMap", tab.id);
  assignCurrentDocMap(null);
  assignSelectedDocMapNodeId(null);
  renderDocMapTabs();
  renderDocMap();
  window.AISystem6WindowManager.openWindow("docMap");
  window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("docMap"));
  return tab?.id || "";
}

export function failPendingDocMap(tabId: string, source: DocMapSource | null | undefined, message: string): void {
  const pending = docMapPendingRecord(source, "error", message);
  const tab =
    tabId && typeof getDocumentTabs === "function" ? getDocumentTabs("docMap").find((item) => item.id === tabId) : null;
  if (tab) tab.state = { ...(tab.state || {}), map: null, pending };
  docMapPendingSource = pending;
  if (source) docMapPendingSources.set(tab?.id || "__window__", source);
  assignCurrentDocMap(null);
  assignSelectedDocMapNodeId(null);
  renderDocMapTabs();
  renderDocMap();
  window.AISystem6WindowManager.openWindow("docMap");
}

export function retryPendingDocMap(): unknown {
  const tab = activeDocMapTab();
  const source = docMapPendingSources.get(tab?.id || "__window__");
  if (!source) {
    setStatus(tr("docmap_no_text"));
    return undefined;
  }
  return window.makeDocMapFromCurrentSource(source, {
    rangeMode: source.rangeMode || "auto",
    pendingTabId: tab?.id || "",
  });
}

export function ensureDocMapDocumentTab(
  map: DeskMapNodeMap | null | undefined,
  options: { tabId?: string } = {},
): ProjectDocumentTab | null {
  if (!map || typeof upsertDocumentTab !== "function") return null;
  if (map.kind !== "videoDocMap") map.layout = docMapLayoutFor(map);
  const sourceMeta = map.sourceMeta || {};
  return upsertDocumentTab("docMap", "docmap", {
    id: options.tabId || undefined,
    title: map.title || tr("docmap"),
    backing: {
      type: map.kind === "videoDocMap" ? "videoDocMap" : "docmap",
      id: map.id || sourceMeta.sourceId || sourceMeta.fileName || crypto.randomUUID(),
    },
    state: {
      map: structuredClone(map),
      selectedNodeId: selectedDocMapNodeId || "central",
      pending: null,
      origin: {
        app:
          map.sourceScope === "teachtext"
            ? "teachText"
            : map.sourceScope === "reader" || map.sourceScope === "fileDisk" || map.sourceScope === "videoTranscript"
              ? "reader"
              : map.sourceScope || "",
        scope: map.sourceScope || "",
        documentId: sourceMeta.fileId || "",
        fileName: sourceMeta.fileName || "",
        url: sourceMeta.url || "",
        scrapIds: Array.isArray(sourceMeta.scrapIds) ? sourceMeta.scrapIds : [],
        title: map.sourceLabel || map.title || "",
      },
    },
    forceNew: !options.tabId,
  });
}

export function showDocMap(
  map: DeskMapNodeMap | null | undefined,
  options: { tabId?: string; focus?: boolean; statusMessage?: string } = {},
): void {
  captureActiveDocMapTabState();
  if (map && map.kind !== "videoDocMap") map.layout = docMapLayoutFor(map);
  const tab = ensureDocMapDocumentTab(map, { tabId: options.tabId || "" });
  docMapPendingSources.delete(options.tabId || tab?.id || "__window__");
  docMapPendingSource = null;
  if (tab && typeof setActiveDocumentTab === "function") setActiveDocumentTab("docMap", tab.id);
  assignCurrentDocMap(map || null);
  assignSelectedDocMapNodeId("central");
  window.docMapZoomMode = "fit";
  renderDocMapTabs();
  renderDocMap();
  window.AISystem6WindowManager.openWindow("docMap");
  if (options.focus) window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("docMap"));
  window.AISystem6DocMap.queueDocMapFitToView(10);
  if (options.statusMessage) setStatus(options.statusMessage);
}

// --- A picture's reading, waiting for the writer ---------------------------------------------

export function showDocMapPictureReading(attachment: { name?: string } | null | undefined, reading: string): void {
  window.docMapPictureProposal = { picture: attachment, text: String(reading || "") };
  const field = document.getElementById("docmap-picture-reading-text") as HTMLInputElement | null;
  if (field) field.value = String(window.docMapPictureProposal.text || "");
  document.getElementById("docmap-picture-reading")?.classList.remove("is-hidden");
  setStatus(tr("docmap_picture_reading_ready", attachment?.name || ""));
  field?.focus();
}

export function hideDocMapPictureReading(): void {
  window.docMapPictureProposal = null;
  document.getElementById("docmap-picture-reading")?.classList.add("is-hidden");
  const field = document.getElementById("docmap-picture-reading-text") as HTMLInputElement | null;
  if (field) field.value = "";
}

export async function mapDocMapPictureReading(): Promise<void> {
  if (!window.docMapPictureProposal) return;
  const field = document.getElementById("docmap-picture-reading-text") as HTMLInputElement | null;
  // What the writer is looking at wins over what the model returned.
  const text = String(field?.value ?? window.docMapPictureProposal.text).trim();
  const source = text
    ? docMapSourceFromPicture(window.docMapPictureProposal.picture as { id: string; name?: string }, text)
    : null;
  if (!source) {
    setStatus(tr("docmap_picture_empty"));
    return;
  }
  hideDocMapPictureReading();
  await window.makeDocMapFromCurrentSource(null, {
    readiness: { source, ready: true, reason: "picture" },
  });
}

export function discardDocMapPictureReading(): void {
  if (!window.docMapPictureProposal) return;
  hideDocMapPictureReading();
  setStatus(tr("docmap_picture_reading_discarded"));
}

// --- Wiring ---------------------------------------------------------------------------------

let docMapWired = false;

export function wireDocMap(): void {
  if (docMapWired) return;
  docMapWired = true;

  docMapTreeEl?.addEventListener("click", (event) => {
    const jumpButton = (event.target as Element | null)?.closest<HTMLElement>("[data-video-docmap-jump]");
    if (jumpButton) {
      const nodes = (currentDocMap?.nodes || []) as Array<{ id?: string; blockIds?: unknown[] }>;
      const node = nodes.find((item) => item.id === jumpButton.dataset.videoDocmapJump);
      assignSelectedDocMapNodeId(node?.id || selectedDocMapNodeId);
      const fileName = String(currentDocMap?.sourceMeta?.fileName || "");
      if (node && fileName && typeof window.AISystem6Reader?.revealReaderVideoTranscriptRange === "function") {
        window.AISystem6Reader.revealReaderVideoTranscriptRange(fileName, node.blockIds || []);
      }
      return;
    }
    const button = (event.target as Element | null)?.closest<HTMLElement>("[data-docmap-node]");
    if (!button) return;
    assignSelectedDocMapNodeId(button.dataset.docmapNode || null);
    renderDocMap();
  });

  docMapFitViewButton?.addEventListener("click", () => {
    const docMapWindow = window.AISystem6WindowManager.getWindow("docMap");
    // In a SideAsk split the DocMap window already owns its pane; maximizing
    // it would cover the paired assistant. Fit the canvas to the pane.
    if (docMapWindow?.dataset.sideaskRestoreActive !== "true") {
      window.AISystem6WindowManager.maximizeWindow(docMapWindow);
    }
    requestAnimationFrame(() => window.fitDocMapCanvasToView());
  });

  docMapFocusRootButton?.addEventListener("click", () => window.focusDocMapRootForCompactView());
  docMapZoomOutButton?.addEventListener("click", () => window.zoomDocMapOut());
  docMapZoomInButton?.addEventListener("click", () => window.zoomDocMapIn());

  docMapCommandSummary?.addEventListener("click", (event) => {
    if (!docMapCommandMenu?.classList.contains("is-disabled")) return;
    event.preventDefault();
  });

  docMapSendQuestionButton?.addEventListener("click", () => {
    docMapCommandMenu?.removeAttribute("open");
    window.sendDocMapNodeToQuestionSheet();
  });
  docMapAskHkrrButton?.addEventListener("click", () => {
    docMapCommandMenu?.removeAttribute("open");
    window.askDocMapHkrrTheoryReview();
  });
  docMapInsertOutlineButton?.addEventListener("click", () => {
    docMapCommandMenu?.removeAttribute("open");
    window.AISystem6DocMap.insertDocMapNodeAsOutline();
  });
  docMapSaveButton?.addEventListener("click", () => {
    docMapCommandMenu?.removeAttribute("open");
    window.saveCurrentDocMap();
  });
  docMapPrintPdfButton?.addEventListener("click", () => {
    docMapCommandMenu?.removeAttribute("open");
    window.printCurrentDocMapPdf();
  });

  docMapAskForm?.addEventListener("submit", (event) => window.AISystem6DocMap.askDocMapQuestion(event));
  registerAskBarSource("docMap", () => window.describeDocMapAskScope());

  window.addEventListener("resize", () => {
    if (currentDocMap && !document.querySelector('[data-window="docMap"]')?.classList.contains("is-hidden")) {
      requestAnimationFrame(() => window.restoreDocMapCanvasView());
    }
  });

  docMapLayoutButtons?.forEach((button) => {
    button.addEventListener("click", () => withDocMap(() => setCurrentDocMapLayout(button.dataset.docmapLayoutOption)));
  });

  // DocMap takes outside files through the shared external-drop surface, so the
  // drag feedback, the internal mounted-file passthrough, and the "this window
  // wants a file" refusal all come from one place.
  registerExternalFileDropSurface(docMapDropZoneEl, {
    onFiles: (files: File[]) => importDocMapDroppedFiles(files),
    onMountedFiles: (fileNames: string[]) => makeDocMapFromMountedFileDrop(fileNames),
  });
}

// --- The names the classic desk calls ---------------------------------------------------------

const docMapWindow = {
  syncDocMapLayoutControls,
  setCurrentDocMapLayout,
  syncDocMapHandoffActions,
  syncDocMapEmptyMarker,
  renderDocMap,
  ensureDocMapNodeStrip,
  renderDocMapNodeStrip,
  activeDocMapTab,
  captureActiveDocMapTabState,
  renderDocMapTabs,
  openDocMapTab,
  openDocMapWindowWithTabs,
  closeDocMapTab,
  beginPendingDocMap,
  failPendingDocMap,
  retryPendingDocMap,
  ensureDocMapDocumentTab,
  showDocMap,
  showDocMapPictureReading,
  hideDocMapPictureReading,
  mapDocMapPictureReading,
  discardDocMapPictureReading,
  wireDocMap,
} as const;

export type DocMapWindowApi = typeof docMapWindow;

export function installDocMapWindow(): void {
  Object.assign(window, docMapWindow);
}

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    showDocMap(
      map: unknown,
      options?: { focus?: boolean; statusMessage?: string; tabId?: string | null; [field: string]: unknown },
    ): void;
  }
}
