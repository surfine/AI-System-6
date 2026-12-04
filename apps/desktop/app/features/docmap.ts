// @ts-check
import { activeProjectId, assignCurrentDocMap, assignSelectedChatFileId, assignSelectedDocMapNodeId, assignSelectedFolderId, chatFiles, currentDocMap, currentLanguage, docMapAskHkrrButton, docMapCommandSummary, docMapInsertOutlineButton, docMapLayoutButtons, docMapPrintPdfButton, docMapQuestionInput, docMapSaveButton, docMapSendQuestionButton, docMapTreeEl, getCurrentTheme, getLocalModelRequestName, openTransientFilePicker, outlineContentEl, questionSheetBodyInput, selectedDocMapNodeId, temporaryVideoDocMaps } from "../../app.ts";
import { markAskBarSent, refreshAskBar } from "../core/ask-bar.ts";
import { fetchModelPayload, ragGroundingInstruction, sideAskAnswerStyleInstruction, submitUserText } from "../core/chat-messages.ts";
import { clipContextContent } from "../core/context-retrieval.ts";
import { docMapHandoffStatus, docMapLayoutFor, docMapRangeLabel, isExportedDocMapMarkdown, resolveDocMapReadiness, setDocMapSourceStatus, stripDocMapMarkdownFence } from "../core/docmap-entry.ts";
import type { DocMapPreferredContext, DocMapReadiness } from "../core/docmap-entry.ts";
import { IMAGE_ATTACHMENT_ACCEPT, analyzeImageAttachment, attachImagesToModelMessages, buildImageAttachments, imageAttachmentById, saveImageAttachments } from "../core/image-attachments.ts";
import { showInputDialog, showSystemModal } from "../core/modal.ts";
import { buildQuestionSheetRewritePrompt, resolveWritingRoutePrompt } from "../core/question-sheet.ts";
import { getRebuildParagraphs } from "../core/review-sections.ts";
import { escapeHtml } from "../core/strings.ts";
import { arrangeDocMapAssistantSplit, registerEditHistory, updateMenuState } from "../core/window-manager.ts";
import { paintDeskIsland, tr, withMarkdownModelMessages } from "../core/config.ts";
import { ensureFolder } from "./scrapbook.ts";
import { beginLongTask, endLongTask, friendlyErrorDetail, getLongTaskSignal, isAbortError, markActiveLongTaskFailed, markDeskDirty, readChatJson, setStatus } from "../core/persistence-status.ts";
import { extractOutlineSections, getActiveProject, nextAvailableProjectFileName, serializeOutlineSections, setActiveDocumentTab, upsertDocumentTab } from "./project-disk.ts";
import { renderDocuments } from "../windows/windows/documents/window.ts";
import { showDocMap } from "../windows/windows/doc-map/window.ts";

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    askDocMapHkrrTheoryReview(): Promise<unknown>;
    buildDocMapWithModel(
      source: Record<string, unknown>,
    ): Promise<{ nodes?: unknown; edges?: unknown; [field: string]: unknown } | null>;
    describeDocMapAskScope(): { ready: boolean; object?: string; range?: string };
    docMapHasMinimumHierarchy(nodes: unknown, edges: unknown): boolean;
    docMapMarkmapInstance: { destroy?(): void; [field: string]: unknown } | null;
    docMapPictureProposal: { picture: unknown; text: string } | null;
    docMapZoomMode: string;
    fitDocMapCanvasToView(): void;
    flattenDocMapNodes(nodes?: unknown[]): DeskMapNode[];
    focusDocMapRootForCompactView(): Promise<void>;
    formatDocMapMarkdown(map?: unknown): string;
    makeDocMapFromCurrentSource(preferredContext?: unknown, options?: Record<string, unknown>): Promise<unknown>;
    pickedDocMapNode(): DeskMapNode | null;
    printCurrentDocMapPdf(): Promise<unknown>;
    renderDocMapTree(map: DeskMapNodeMap): string;
    restoreDocMapCanvasView(): void;
    saveCurrentDocMap(): Promise<unknown>;
    selectedDocMapNode(): DeskMapNode | null;
    sendDocMapNodeToQuestionSheet(): Promise<unknown>;
    zoomDocMapIn(): void;
    zoomDocMapOut(): void;
  }
}

(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  Object.defineProperty(window, "docMapZoomMode", { get: () => docMapZoomMode, set: (value) => { docMapZoomMode = value; }, configurable: true });
  Object.defineProperty(window, "docMapMarkmapInstance", { get: () => docMapMarkmapInstance, set: (value) => { docMapMarkmapInstance = value; }, configurable: true });
  Object.defineProperty(window, "docMapPictureProposal", { get: () => docMapPictureProposal, set: (value) => { docMapPictureProposal = value; }, configurable: true });
  (window as DocMapSeamGlobals).focusDocMapRootForCompactView = focusDocMapRootForCompactView;
  (window as DocMapSeamGlobals).docMapHasMinimumHierarchy = docMapHasMinimumHierarchy;
  (window as DocMapSeamGlobals).firstSentence = firstSentence;
  (window as DocMapSeamGlobals).buildDocMapWithModel = buildDocMapWithModel;
  (window as DocMapSeamGlobals).flattenDocMapNodes = flattenDocMapNodes;
  (window as DocMapSeamGlobals).selectedDocMapNode = selectedDocMapNode;
  (window as DocMapSeamGlobals).describeDocMapAskScope = describeDocMapAskScope;
  (window as DocMapSeamGlobals).formatDocMapMarkdown = formatDocMapMarkdown;
  (window as DocMapSeamGlobals).renderDocMapTree = renderDocMapTree;
  (window as DocMapSeamGlobals).renderDocMapMarkmap = renderDocMapMarkmap;
  (window as DocMapSeamGlobals).renderDocMapReadOnly = renderDocMapReadOnly;
  (window as DocMapSeamGlobals).pickedDocMapNode = pickedDocMapNode;
  (window as DocMapSeamGlobals).fitDocMapCanvasToView = fitDocMapCanvasToView;
  (window as DocMapSeamGlobals).restoreDocMapCanvasView = restoreDocMapCanvasView;
  (window as DocMapSeamGlobals).zoomDocMapIn = zoomDocMapIn;
  (window as DocMapSeamGlobals).zoomDocMapOut = zoomDocMapOut;
  (window as DocMapSeamGlobals).syncDocMapHandoffActions = syncDocMapHandoffActions;
  (window as DocMapSeamGlobals).syncDocMapEmptyMarker = syncDocMapEmptyMarker;
  (window as DocMapSeamGlobals).makeDocMapFromCurrentSource = makeDocMapFromCurrentSource;
  (window as DocMapSeamGlobals).sendDocMapNodeToQuestionSheet = sendDocMapNodeToQuestionSheet;
  (window as DocMapSeamGlobals).saveCurrentDocMap = saveCurrentDocMap;
  (window as DocMapSeamGlobals).printCurrentDocMapPdf = printCurrentDocMapPdf;
  (window as DocMapSeamGlobals).askDocMapHkrrTheoryReview = askDocMapHkrrTheoryReview;
// Feature module: docmap.
//
// Lazy: DocMap is a summoned tool, so the render/markmap/print/model code below
// loads on first use instead of at every boot. The synchronous entry layer that
// has to answer before the tool exists lives in app/core/docmap-entry.js.
//
// Callers outside this file must go through withDocMap() (see config.js), or
// guard on window.AISystem6DocMapLoaded for paths that can only be reached with
// the DocMap window already open.

// Loaded as a classic script; shares the AI System 6 global scope.

window.AISystem6DocMapLoaded = true;

// The window's names appear when this module loads, not when the islands bundle
// loads alone (template section 2): docmap.js is what the desk's `typeof` checks
// mean by "the tool is here". The islands bundle is the first entry of this
// module's lazy loader (core/config.js), so it is present by now.
if (window.AISystem6DeskIslands?.installDocMapWindow) {
  window.AISystem6DeskIslands.installDocMapWindow();
  wireDocMap();
}

let docMapZoomMode = "fit";
let docMapMarkmapInstance: MarkmapInstance | null = null;
let docMapFitFrame = 0;
let docMapFitTimer = 0;
// Balanced (two-sided) layout fits/centers itself only after the mirror + center
// pass runs. These let fit and print wait for that instead of framing the raw
// one-sided Markmap render.
let docMapBalancedPending = false;
let docMapBalancedReadyPromise: Promise<void> | null = null;
let docMapMarkmapLoadPromise: Promise<boolean> | null = null;
let docMapMarkmapLoadFailed = false;
// The pending-map source records moved with the window
// (apps/desktop/app/windows/windows/doc-map/window.ts). The picture proposal
// stays here: updateMenuState()/getActionAvailability() reads it to gate
// "Map This", so it is desk state, not the window's own.
let docMapPictureProposal: { picture: unknown; text: string; }|null = null;

// The window names this module hands to files that still read them bare
// (types/seam-exports.d.ts declares their shapes).
type DocMapSeamGlobals = Record<"focusDocMapRootForCompactView" | "docMapHasMinimumHierarchy" | "firstSentence" | "buildDocMapWithModel" | "flattenDocMapNodes" | "selectedDocMapNode" | "describeDocMapAskScope" | "formatDocMapMarkdown" | "renderDocMapTree" | "renderDocMapMarkmap" | "renderDocMapReadOnly" | "pickedDocMapNode" | "fitDocMapCanvasToView" | "restoreDocMapCanvasView" | "zoomDocMapIn" | "zoomDocMapOut" | "syncDocMapHandoffActions" | "syncDocMapEmptyMarker" | "makeDocMapFromCurrentSource" | "sendDocMapNodeToQuestionSheet" | "saveCurrentDocMap" | "printCurrentDocMapPdf" | "askDocMapHkrrTheoryReview", unknown>;

// The map as this module builds it. A map round-trips through saved files and
// the video builder (features/video-docmap.js), so the fields past the core
// node/edge graph stay optional.
type DocMapSourceMeta = { rangeMode?: string; sourceId?: string; fileName?: string; [field: string]: unknown; };
type DocMapSourceLike = { label?: string; scope?: string; kind?: string; text: string; meta?: DocMapSourceMeta | null; images?: string[]; rangeMode?: string; };
type VideoHkrrLabel = { type?: string; label?: string; reason?: string; facts?: unknown[]; };
type DocMapNode = {
  id: string;
  title: string;
  summary: string;
  kind: string;
  quote: string;
  cluster: string;
  importance: number;
  sourceLabel?: string;
  // A video DocMap node carries its transcript span and HKRR notes.
  timeStart?: string;
  timeEnd?: string;
  sourceId?: string;
  function?: string;
  claims?: string[];
  notableLines?: string[];
  hkrr?: VideoHkrrLabel[];
};
type DocMapEdge = { id: string; from: string; to: string; label: string; type: string; };
type DocMap = {
  id: string;
  title: string;
  central: DocMapNode;
  sourceLabel?: string;
  sourceScope?: string;
  sourceText?: string;
  sourceMeta?: DocMapSourceMeta | null;
  layout?: string;
  status?: string;
  traceability?: string;
  createdAt?: string;
  savedAt?: string;
  markdown?: string;
  nodes: DocMapNode[];
  edges: DocMapEdge[];
  clusters?: string[];
  kind?: string;
  hkrrOverlay?: { nodeId?: string; labels?: VideoHkrrLabel[]; }[];
};
// A Markdown heading or bullet before it becomes a node.
type DocMapMarkdownItem = { title: string; summary: string; quote: string; cluster?: string; children: DocMapMarkdownItem[]; };
// A project file that holds a saved map (chatFiles).
type DocMapFile = { id: string; name?: string; body?: string; docMap?: DocMap | null; updatedAt?: string; };

// What this module reads of a Markmap instance (app/vendor/markmap) and of the
// d3 data it binds to the drawn SVG.
type MarkmapRect = { x: number; y: number; width: number; height: number; };
type MarkmapNode = { children?: MarkmapNode[]; state: { rect: MarkmapRect; depth?: number; }; };
// d3 binds a datum to every node group and link path Markmap draws.
type MarkmapNodeElement = SVGGElement & { __data__: MarkmapNode; };
type MarkmapLinkElement = SVGPathElement & { __data__: { source: MarkmapNode; target: MarkmapNode; }; };
type MarkmapSvgHandle = { svg?: { node?: () => SVGSVGElement | null; }; };
type MarkmapTransformRoot = ReturnType<InstanceType<NonNullable<NonNullable<Window["markmap"]>["Transformer"]>>["transform"]>["root"];
type MarkmapInstance = {
  svg: { node: () => SVGSVGElement | null; };
  g?: { node?: () => SVGGElement | null; };
  state: { data?: MarkmapNode; rect?: { x1: number; y1: number; x2: number; y2: number; }; };
  options?: { spacingVertical?: number; };
  fit: () => Promise<void>;
  rescale: (scale: number) => Promise<void>;
  centerNode: (node: MarkmapNode, padding: { left: number; right: number; top: number; bottom: number; }) => Promise<void>;
  destroy: () => void;
  setData: (data?: MarkmapTransformRoot) => Promise<void>;
  renderData: (origin?: unknown) => Promise<unknown>;
};

// Markmap.create's declared return is a bag of functions; the instance also
// carries its d3 selections and layout state, which this module reads.
function isMarkmapInstance(value: unknown): value is MarkmapInstance {
  return typeof value === "object" && value !== null && "svg" in value && "state" in value && "fit" in value;
}

// A map handed over by another module (the video builder) as unchecked data.
function isDocMapLike(value: unknown): value is DocMap {
  return typeof value === "object" && value !== null;
}



function loadDocMapScript(src: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const existing = (document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null);
    if (existing?.dataset.loaded === "true") {
      resolve();
      return;
    }
    const script = existing || document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => {
      script.dataset.loaded = "true";
      resolve();
    };
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    if (!existing) document.body.append(script);
  });
}

function ensureDocMapMarkmap(): Promise<boolean> {
  docMapMarkmapLoadFailed = false;
  if (window.markmap?.Markmap && window.markmap?.Transformer) return Promise.resolve(true);
  if (!docMapMarkmapLoadPromise) {
    docMapMarkmapLoadPromise = loadDocMapScript("app/vendor/markmap/d3.min.js")
      .then(() => loadDocMapScript("app/vendor/markmap/markmap-view.js"))
      .then(() => loadDocMapScript("app/vendor/markmap/markmap-lib.js"))
      .then(() => true)
      .catch((error: unknown) => {
        console.warn("DocMap visual engine failed to load", error);
        docMapMarkmapLoadPromise = null;
        docMapMarkmapLoadFailed = true;
        return false;
      });
  }
  return docMapMarkmapLoadPromise;
}




function docMapUsesCompactViewport() {
  return (docMapTreeEl?.getBoundingClientRect().width || window.innerWidth) <= 520;
}

async function focusDocMapRootForCompactView() {
  const inst = docMapMarkmapInstance;
  const root = inst?.state?.data;
  const svg = inst?.svg?.node?.();
  if (!inst || !root || !svg) return;
  if (docMapLayoutFor() === "balanced" && docMapBalancedPending) return;

  syncDocMapSvgSizeAttributes(inst);
  await inst.fit();
  await inst.rescale(docMapLayoutFor() === "balanced" ? 1.5 : 1.75);

  const padding = { left: 18, right: 18, top: 36, bottom: 36 };
  await inst.centerNode(root, padding);
  docMapZoomMode = "focus";
}

// d3-zoom's default extent reads `svg.width.baseVal.value`; without explicit
// width/height attributes an SVG root defaults to a relative 100% length, and
// reading it throws "Could not resolve relative length" whenever the map is
// fitted while its window has no resolved layout (e.g. a staged demo window).
// Keep absolute pixel attributes in sync so fit/zoom never read a relative
// length, while CSS still owns the visual size.
function syncDocMapSvgSizeAttributes(inst: MarkmapSvgHandle | null): void {
  const svgNode = inst?.svg?.node?.();
  if (!svgNode) return;
  const rect = svgNode.getBoundingClientRect();
  const width = Number.isFinite(rect.width) && rect.width > 0 ? rect.width : 800;
  const height = Number.isFinite(rect.height) && rect.height > 0 ? rect.height : 600;
  svgNode.setAttribute("width", String(Math.round(width)));
  svgNode.setAttribute("height", String(Math.round(height)));
}

function queueDocMapFitToView(attempts = 6, { focusCompact = false } = {}) {
  docMapZoomMode = "fit";
  if (docMapFitFrame) cancelAnimationFrame(docMapFitFrame);
  if (docMapFitTimer) clearTimeout(docMapFitTimer);

  const fitNextFrame = (remaining: number) => {
    docMapFitFrame = requestAnimationFrame(() => {
      docMapFitFrame = 0;
      fitDocMapCanvasToView();
      if (remaining > 1) fitNextFrame(remaining - 1);
    });
  };

  fitNextFrame(Math.max(1, attempts));
  docMapFitTimer = setTimeout(async () => {
    docMapFitTimer = 0;
    fitDocMapCanvasToView();
    if (focusCompact && docMapUsesCompactViewport()) {
      await focusDocMapRootForCompactView();
    }
  }, 180);
}

function makeDocMapNodeId(indexPath: readonly number[]): string {
  return `node-${indexPath.join("-")}`;
}

function normalizeDocMapId(value: unknown, fallback?: string): string {
  return String(value || fallback || crypto.randomUUID())
    .trim()
    .replace(/[^\w-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || fallback || crypto.randomUUID();
}

// A model's nested node as it arrived: every field is unchecked JSON.
type RawDocMapNode = { id?: unknown; title?: unknown; label?: unknown; summary?: unknown; description?: unknown; kind?: unknown; quote?: unknown; sourceQuote?: unknown; cluster?: unknown; importance?: unknown; children?: unknown; };

function flattenNestedDocMapNodes(rawNodes: readonly RawDocMapNode[] = [], sourceLabel: string = "", parentId: string = "central", path: readonly number[] = []): Array<DocMapNode & { parentId: string; }> {
  return rawNodes.flatMap((raw, index) => {
    const indexPath = [...path, index + 1];
    const id = normalizeDocMapId(raw?.id, makeDocMapNodeId(indexPath));
    const node = {
      id,
      parentId,
      title: String(raw?.title || raw?.label || `Branch ${indexPath.join(".")}`).trim().slice(0, 120),
      summary: String(raw?.summary || raw?.description || "").trim().slice(0, 1000),
      kind: String(raw?.kind || "section").trim().slice(0, 40),
      quote: String(raw?.quote || raw?.sourceQuote || "").trim().slice(0, 700),
      cluster: String(raw?.cluster || "").trim().slice(0, 40),
      importance: Number.isFinite(Number(raw?.importance)) ? Math.max(1, Math.min(5, Number(raw.importance))) : 3,
      sourceLabel,
    };
    return [node, ...flattenNestedDocMapNodes(Array.isArray(raw?.children) ? raw.children : [], sourceLabel, id, indexPath)];
  });
}

function buildDocMapGraphFromNestedNodes(rawNodes: readonly RawDocMapNode[], sourceLabel: string): { nodes: DocMapNode[]; edges: DocMapEdge[]; } {
  const nodes = flattenNestedDocMapNodes(rawNodes, sourceLabel);
  const edges = nodes.map((node, index) => ({
    id: `edge-${index + 1}`,
    from: node.parentId || "central",
    to: node.id,
    label: node.parentId === "central" ? "topic" : "detail",
    type: node.parentId === "central" ? "topic" : "detail",
  }));
  return { nodes: nodes.map((nodeEntry) => { const { parentId, ...node } = nodeEntry; return node; }), edges };
}

function docMapChildCounts(nodes: readonly DocMapNode[], edges: readonly DocMapEdge[]): Map<string, number> {
  const ids = new Set(nodes.map((node) => node.id));
  const counts = new Map<string, number>();
  edges.forEach((edge) => {
    if (edge.from !== "central" && ids.has(edge.from) && ids.has(edge.to)) {
      counts.set(edge.from, (counts.get(edge.from) || 0) + 1);
    }
  });
  return counts;
}

function docMapNeedsSubBranches(nodes: readonly DocMapNode[], edges: readonly DocMapEdge[]): boolean {
  if (nodes.length < 4) return false;
  const rootIds = new Set(edges.filter((edge) => edge.from === "central").map((edge) => edge.to));
  if (rootIds.size < 3) return false;
  const counts = docMapChildCounts(nodes, edges);
  const rootsWithChildren = [...rootIds].filter((id) => (counts.get(id) || 0) > 0).length;
  return rootsWithChildren < Math.min(3, rootIds.size) || !docMapHasMinimumHierarchy(nodes, edges);
}

function docMapHasMinimumHierarchy(nodes: readonly DocMapNode[], edges: readonly DocMapEdge[]): boolean {
  const rootIds = new Set(edges.filter((edge) => edge.from === "central").map((edge) => edge.to));
  const childEdges = edges.filter((edge) => edge.from !== "central" && rootIds.has(edge.from));
  const rootsWithChildren = new Set(childEdges.map((edge) => edge.from)).size;
  const minimumChildEdges = Math.min(10, rootIds.size * 2);
  return rootIds.size >= 3
    && rootsWithChildren >= Math.min(3, rootIds.size)
    && childEdges.length >= minimumChildEdges;
}


function docMapCleanRebuildLine(line: string | null | undefined): string {
  return (line || "")
    .replace(/^\s{0,3}#{1,6}\s+/, "")
    .replace(/^\s*(?:[-*]|\d+[.)]|[一二三四五六七八九十]+[、.])\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function docMapShortRebuildText(text: string | null | undefined, max: number = 80): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1)).trim()}...`;
}

function docMapInferRebuildTitle(text: string | null | undefined): string {
  const lines = (text || "").split(/\n+/).map(docMapCleanRebuildLine).filter(Boolean);
  const title = lines.find((line) => line.length >= 4 && line.length <= 90) || lines[0] || tr("untitled_project");
  return docMapShortRebuildText(title, 72);
}

function isGenericDocMapTitle(title: unknown): boolean {
  const value = String(title || "")
    .replace(/[#*_[\]()（）【】「」『』"'“”‘’.,;:：。！？!?-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
  if (!value) return true;
  return [
    "central theme",
    "source specific central theme title",
    "short source title",
    "source title",
    "document title",
    "docmap",
    "reader",
    "untitled",
    "untitled project",
    "中心主题",
    "核心主题",
    "文档标题",
    "来源标题",
    "未命名",
    "未命名项目",
    "主题",
  ].includes(value);
}

function inferDocMapTitle(source: DocMapSourceLike | null | undefined, summary: string = ""): string {
  const sourceLabel = String(source?.label || "").trim();
  if (sourceLabel && !isGenericDocMapTitle(sourceLabel)) {
    return docMapShortRebuildText(sourceLabel, currentLanguage === "zh" ? 36 : 72);
  }
  const inferred = docMapInferRebuildTitle(source?.text || "");
  if (inferred && !isGenericDocMapTitle(inferred)) {
    return docMapShortRebuildText(inferred, currentLanguage === "zh" ? 36 : 72);
  }
  const summaryTitle = firstSentence(summary || source?.text || "", currentLanguage === "zh" ? 36 : 72);
  if (summaryTitle && !isGenericDocMapTitle(summaryTitle)) return summaryTitle;
  return currentLanguage === "zh" ? "来源主题" : "Source Theme";
}

function docMapInferRebuildSections(text: string | null | undefined, title: string): string[] {
  const rawLines = String(text || "").split(/\n+/);
  const headingPattern = /^\s{0,3}(?:#{1,3}\s+|第.{1,12}[章节]|[一二三四五六七八九十]+[、.]\s+|\d+[.)]\s+)/;
  const headings = rawLines
    .filter((line) => headingPattern.test(line))
    .map(docMapCleanRebuildLine)
    .filter((line) => line && line !== title && line.length <= 90);

  if (headings.length >= 3) return headings.slice(0, 7);

  const paragraphs = getRebuildParagraphs(text);
  const maxLabel = currentLanguage === "zh" ? 30 : 54;
  const sections = paragraphs.slice(0, 6).map((paragraph, index) => {
    const sentence = paragraph.split(/[。！？.!?]/)[0] || paragraph;
    const label = docMapShortRebuildText(sentence, maxLabel);
    return label || (currentLanguage === "zh" ? `段落 ${index + 1}` : `Section ${index + 1}`);
  });

  return sections.length ? sections : [title];
}

function cleanDocMapQuoteLine(line: string | null | undefined): string {
  return String(line || "")
    .replace(/^>\s*/, "")
    .replace(/^(?:来源摘录|source quote|quote|evidence)\s*[:：]\s*/i, "")
    .trim();
}

function splitDocMapMarkdownLabel(raw: string | undefined, labelLimit: number = currentLanguage === "zh" ? 24 : 44): { title: string; summary: string; } {
  const clean = docMapCleanRebuildLine(raw)
    .replace(/^#+\s*/, "")
    .replace(/^\*\*(.+)\*\*$/, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return { title: "", summary: "" };
  const colon = /^(.{2,48}?)[：:]\s*(.+)$/.exec(clean);
  if (colon) {
    return {
      title: docMapShortRebuildText(colon[1], labelLimit),
      summary: docMapShortRebuildText(colon[2], currentLanguage === "zh" ? 120 : 180),
    };
  }
  const dash = /^(.{2,48}?)\s+[—-]\s+(.+)$/.exec(clean);
  if (dash) {
    return {
      title: docMapShortRebuildText(dash[1], labelLimit),
      summary: docMapShortRebuildText(dash[2], currentLanguage === "zh" ? 120 : 180),
    };
  }
  const sentence = firstSentence(clean, labelLimit);
  return {
    title: sentence,
    summary: sentence === clean ? "" : docMapShortRebuildText(clean, currentLanguage === "zh" ? 120 : 180),
  };
}

function docMapNodeFromMarkdownItem(item: DocMapMarkdownItem, indexPath: readonly number[], sourceLabel: string | undefined): DocMapNode {
  return {
    id: makeDocMapNodeId(indexPath),
    title: docMapShortRebuildText(item.title, indexPath.length === 1 ? 70 : 58),
    summary: docMapShortRebuildText(item.summary || item.title, currentLanguage === "zh" ? 90 : 130),
    kind: indexPath.length === 1 ? "branch" : "detail",
    quote: docMapShortRebuildText(item.quote || "", 700),
    cluster: docMapShortRebuildText(item.cluster || item.title, 40),
    importance: Math.max(1, 6 - indexPath.length),
    sourceLabel,
  };
}

function parseDocMapMarkdown(markdown: string | null | undefined, source: DocMapSourceLike): DocMap {
  const clean = stripDocMapMarkdownFence(markdown);
  const lines = clean.split(/\r?\n/);
  const root: DocMapMarkdownItem = {
    title: "",
    summary: "",
    quote: "",
    children: [],
  };
  const stack: { level: number; item: DocMapMarkdownItem; }[] = [{ level: 0, item: root }];
  let lastItem = root;
  let activeHeadingLevel = 0;

  lines.forEach((rawLine) => {
    const line = rawLine.replace(/\t/g, "  ").trimEnd();
    const trimmed = line.trim();
    if (!trimmed) return;

    const heading = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (heading) {
      const level = String(heading[1] || "").length;
      const labelLimit = level === 1 ? (currentLanguage === "zh" ? 34 : 90) : level === 2 ? 34 : 24;
      const { title, summary } = splitDocMapMarkdownLabel(heading[2], labelLimit);
      if (level === 1 && !root.title) {
        root.title = title;
        root.summary = root.summary || summary;
        lastItem = root;
        activeHeadingLevel = 0;
        return;
      }
      const item: DocMapMarkdownItem = { title, summary, quote: "", children: [] };
      const itemLevel = Math.max(1, level - 1);
      while (stack.length && (stack[stack.length - 1]?.level ?? 0) >= itemLevel) stack.pop();
      const parent = stack[stack.length - 1]?.item || root;
      parent.children.push(item);
      stack.push({ level: itemLevel, item });
      lastItem = item;
      activeHeadingLevel = itemLevel;
      return;
    }

    const bullet = /^(\s*)[-*+]\s+(.+)$/.exec(rawLine.replace(/\t/g, "  "));
    if (bullet) {
      const indent = String(bullet[1] || "").length;
      const itemLevel = Math.max(1, activeHeadingLevel + Math.floor(indent / 2) + 1);
      const { title, summary } = splitDocMapMarkdownLabel(bullet[2], itemLevel === 1 ? 34 : 24);
      const item: DocMapMarkdownItem = { title, summary, quote: "", children: [] };
      while (stack.length && (stack[stack.length - 1]?.level ?? 0) >= itemLevel) stack.pop();
      const parent = stack[stack.length - 1]?.item || root;
      parent.children.push(item);
      stack.push({ level: itemLevel, item });
      lastItem = item;
      return;
    }

    if (/^>\s*/.test(trimmed)) {
      const quote = cleanDocMapQuoteLine(trimmed);
      if (quote && lastItem) {
        lastItem.quote = lastItem.quote ? `${lastItem.quote} ${quote}` : quote;
      }
      return;
    }

    if (/^(?:摘要|summary)\s*[:：]\s*/i.test(trimmed) && lastItem) {
      lastItem.summary = trimmed.replace(/^(?:摘要|summary)\s*[:：]\s*/i, "").trim();
      return;
    }

    if (!root.summary && root.children.length === 0) {
      root.summary = trimmed;
    } else if (lastItem && lastItem !== root && !lastItem.summary) {
      lastItem.summary = trimmed;
    }
  });

  const nodes: DocMapNode[] = [];
  const edges: DocMapEdge[] = [];
  const visit = (item: DocMapMarkdownItem, parentId: string, path: number[], cluster: string = ""): void => {
    const node = docMapNodeFromMarkdownItem({ ...item, cluster: cluster || item.title }, path, source.label);
    nodes.push(node);
    edges.push({
      id: `edge-${path.join("-")}`,
      from: parentId,
      to: node.id,
      label: parentId === "central" ? "topic" : "detail",
      type: parentId === "central" ? "topic" : "detail",
    });
    item.children.forEach((child, index) => visit(child, node.id, [...path, index + 1], cluster || item.title));
  };

  root.children.forEach((child, index) => visit(child, "central", [index + 1]));
  const title = isGenericDocMapTitle(root.title)
    ? inferDocMapTitle(source, root.summary)
    : docMapShortRebuildText(root.title, currentLanguage === "zh" ? 36 : 72);
  return {
    id: crypto.randomUUID(),
    title,
    central: {
      id: "central",
      title,
      summary: docMapShortRebuildText(root.summary || firstSentence(source.text, currentLanguage === "zh" ? 120 : 180), 1000),
      kind: "central",
      quote: "",
      cluster: "",
      importance: 5,
      sourceLabel: source.label,
    },
    sourceLabel: source.label,
    sourceScope: source.scope,
    sourceText: source.text,
    sourceMeta: source.meta || null,
    layout: "right",
    status: "temporary",
    traceability: source.scope === "clipboard" ? "partial" : "full",
    createdAt: new Date().toISOString(),
    markdown: clean,
    nodes,
    edges,
    clusters: [...new Set(nodes.filter((node) => node.kind === "branch").map((node) => node.cluster).filter(Boolean))].slice(0, 8),
  };
}


function parseExportedDocMapNodeLine(line: string | null | undefined): Omit<DocMapNode, "id"> | null {
  const match = /^-\s+(.+)$/.exec(String(line || "").trim());
  if (!match) return null;
  const { title, summary } = splitDocMapMarkdownLabel(match[1], currentLanguage === "zh" ? 34 : 72);
  if (!title) return null;
  return {
    title,
    summary: summary || title,
    kind: "point",
    quote: "",
    cluster: "",
    importance: 3,
  };
}

function parseExportedDocMapMarkdown(markdown: string | null | undefined, source: DocMapSourceLike): DocMap | null {
  const clean = stripDocMapMarkdownFence(markdown);
  const lines = clean.split(/\r?\n/);
  const relationStart = lines.findIndex((line) => /^##\s+Relations\s*$/i.test(line.trim()));
  if (relationStart < 0) return null;

  const head = lines.slice(0, relationStart);
  const relationLines = lines.slice(relationStart + 1);
  const titleLine = head.find((line) => /^#\s+DocMap\s*[:：]/i.test(line.trim())) || "";
  const title = docMapShortRebuildText(
    titleLine.replace(/^#\s+DocMap\s*[:：]\s*/i, "").trim() || source.label || tr("docmap"),
    currentLanguage === "zh" ? 36 : 72
  );
  const sourceLine = head.find((line) => /^Source\s*[:：]/i.test(line.trim())) || "";
  const rangeLine = head.find((line) => /^Range\s*[:：]/i.test(line.trim())) || "";
  const traceLine = head.find((line) => /^Trace\s*[:：]/i.test(line.trim())) || "";
  const layoutLine = head.find((line) => /^Layout\s*[:：]/i.test(line.trim())) || "";
  const centralLine = head.find((line) => /^Central\s*[:：]/i.test(line.trim())) || "";

  const relations = relationLines
    .map((line, index): DocMapEdge | null => {
      const match = /^-\s+([^\s]+)\s*->\s*([^\s:：]+)(?:\s*[:：]\s*(.+))?$/.exec(line.trim());
      if (!match) return null;
      return {
        id: `edge-import-${index + 1}`,
        from: normalizeDocMapId(match[1], ""),
        to: normalizeDocMapId(match[2], ""),
        label: String(match[3] || "").trim().slice(0, 48),
        type: String(match[3] || "relates").trim().slice(0, 40),
      };
    })
    .filter((edge): edge is DocMapEdge => !!(edge?.from && edge?.to && edge.from !== edge.to));
  if (!relations.length) return null;

  const nodeIdsInOrder: string[] = [];
  relations.forEach((edge) => {
    [edge.from, edge.to].forEach((id) => {
      if (id !== "central" && !nodeIdsInOrder.includes(id)) nodeIdsInOrder.push(id);
    });
  });

  const parsedNodes: Omit<DocMapNode, "id">[] = [];
  head.forEach((line) => {
    if (!/^\s{0,2}-\s+/.test(line)) return;
    const trimmed = line.trim();
    if (/^-\s+(?:Type|Cluster|Related|来源摘录|Source Quote)\s*[:：]/i.test(trimmed)) return;
    const node = parseExportedDocMapNodeLine(trimmed);
    if (node) parsedNodes.push(node);
  });
  if (!parsedNodes.length) return null;

  let activeNode: Omit<DocMapNode, "id"> | null = null;
  let parsedNodeCursor = 0;
  head.forEach((line) => {
    if (!/^\s{0,2}-\s+/.test(line)) return;
    const trimmed = line.trim();
    if (!/^-\s+(?:Type|Cluster|来源摘录|Source Quote)\s*[:：]/i.test(trimmed)) {
      activeNode = parsedNodes[parsedNodeCursor] || activeNode;
      parsedNodeCursor += activeNode ? 1 : 0;
      return;
    }
    if (!activeNode) return;
    const meta = /^-\s+([^:：]+)\s*[:：]\s*(.+)$/.exec(trimmed);
    if (!meta) return;
    const key = String(meta[1] || "").trim().toLowerCase();
    const value = String(meta[2] || "").trim();
    if (key === "type") activeNode.kind = value.slice(0, 40);
    if (key === "cluster") activeNode.cluster = value.slice(0, 40);
    if (key === "source quote" || key === "来源摘录") activeNode.quote = value.slice(0, 700);
  });

  const nodes = parsedNodes.slice(0, nodeIdsInOrder.length).map((node, index): DocMapNode => {
    return {
      id: nodeIdsInOrder[index] || `node-import-${index + 1}`,
      ...node,
      kind: node.kind || (relations.some((edge) => edge.from === "central" && edge.to === nodeIdsInOrder[index]) ? "branch" : "detail"),
      cluster: node.cluster || node.title,
      sourceLabel: source.label,
    };
  });
  const validIds = new Set(["central", ...nodes.map((node) => node.id)]);
  const edges = relations
    .filter((edge) => validIds.has(edge.from) && validIds.has(edge.to))
    .map((edge, index) => ({
      ...edge,
      id: `edge-${index + 1}`,
      type: edge.from === "central" ? "topic" : "detail",
      label: edge.label || (edge.from === "central" ? "topic" : "detail"),
    }));
  if (!nodes.length || !edges.length) return null;

  const traceText = traceLine.replace(/^Trace\s*[:：]\s*/i, "").trim();
  const sourceLabel = sourceLine.replace(/^Source\s*[:：]\s*/i, "").trim() || source.label;
  const rangeText = rangeLine.replace(/^Range\s*[:：]\s*/i, "").trim();
  const rangeMode = /selection|选区/i.test(rangeText)
    ? "selection"
    : /selected items|所选项目/i.test(rangeText)
      ? "selected-items"
      : source.meta?.rangeMode || "source";
  return {
    id: crypto.randomUUID(),
    title,
    central: {
      id: "central",
      title,
      summary: docMapShortRebuildText(centralLine.replace(/^Central\s*[:：]\s*/i, "").trim() || title, 1000),
      kind: "central",
      quote: "",
      cluster: "",
      importance: 5,
      sourceLabel,
    },
    sourceLabel,
    sourceScope: source.scope,
    sourceText: source.text,
    sourceMeta: { ...(source.meta || {}), rangeMode },
    layout: /balanced|左右/i.test(layoutLine) ? "balanced" : "right",
    status: "saved",
    traceability: /完整|full/i.test(traceText) ? "full" : /无|none/i.test(traceText) ? "none" : "partial",
    createdAt: new Date().toISOString(),
    nodes,
    edges,
    clusters: [...new Set(nodes.filter((node) => node.kind === "branch").map((node) => node.cluster).filter(Boolean))].slice(0, 8),
  };
}

type RestoreDocMapOptions = { label?: string; scope?: string; meta?: DocMapSourceMeta | null; allowGeneric?: boolean; };

function restoreDocMapFromMarkdown(markdown: string | null | undefined, options: RestoreDocMapOptions = {}): DocMap | null {
  const clean = stripDocMapMarkdownFence(markdown);
  if (!clean) return null;
  const source: DocMapSourceLike = {
    label: options.label || tr("docmap"),
    scope: options.scope || "documents",
    text: clean,
    meta: options.meta || null,
  };
  const exportedMap = isExportedDocMapMarkdown(clean) ? parseExportedDocMapMarkdown(clean, source) : null;
  if (exportedMap) return exportedMap;
  if (!options.allowGeneric) return null;
  if (!/^#\s+/.test(clean) || !/^##\s+/m.test(clean)) return null;
  const map = parseDocMapMarkdown(clean, source);
  if (!map?.nodes?.length || !map?.edges?.length) return null;
  return {
    ...map,
    status: "saved",
    traceability: "partial",
  };
}

function makeDocMapSupplementNode(parent: DocMapNode, index: number, quote: string, sourceLabel: string | undefined, depth: number = 2): DocMapNode {
  const titleLimit = depth <= 2 ? (currentLanguage === "zh" ? 24 : 42) : (currentLanguage === "zh" ? 18 : 34);
  const title = firstSentence(quote, titleLimit) || `${parent.title} detail ${index + 1}`;
  return {
    id: normalizeDocMapId(`${parent.id}-detail-${index + 1}`, `${parent.id}-detail-${index + 1}`),
    title,
    summary: firstSentence(quote, depth <= 2 ? (currentLanguage === "zh" ? 72 : 110) : (currentLanguage === "zh" ? 48 : 84)),
    kind: "detail",
    quote: docMapShortRebuildText(quote, currentLanguage === "zh" ? 150 : 220),
    cluster: parent.cluster || parent.title,
    importance: Math.max(1, Math.min(4, Number(parent.importance || 3) - 1)),
    sourceLabel,
  };
}

function docMapTemplateNode(id: string, title: string, summary: string, kind: string, cluster: string, quote: string, importance: number, sourceLabel: string | undefined): DocMapNode {
  return {
    id: normalizeDocMapId(id, id),
    title,
    summary,
    kind,
    quote: docMapShortRebuildText(quote, currentLanguage === "zh" ? 170 : 240),
    cluster,
    importance,
    sourceLabel,
  };
}

function classifyReaderDocMapSource(source: DocMapSourceLike): string {
  const text = `${source.label || ""}\n${source.text || ""}`.toLowerCase();
  if (/how to|guide|tutorial|步骤|指南|教程|操作|setup|install|configure/.test(text)) return "guide";
  if (/study|research|paper|report|survey|methodology|findings|研究|报告|调查|方法|数据/.test(text)) return "report";
  if (/interview|q&a|conversation|问答|采访|访谈/.test(text)) return "interview";
  if (/top\s+\d+|\d+\s+(?:ways|tips|things)|清单|列表|推荐|要点/.test(text)) return "list";
  if (/opinion|analysis|essay|commentary|观点|评论|分析|随笔/.test(text)) return "essay";
  if (/press release|unveils|announces|launches|previewed|new features|发布|宣布|推出|上线|更新/.test(text)) return "product";
  if (/breaking|reported|according to|said|news|报道|消息|新闻|表示/.test(text)) return "news";
  return "article";
}

function readerDocMapBranchLabels(kind: string): string[] {
  const zh = currentLanguage === "zh";
  const maps = {
    product: zh
      ? ["发布背景", "核心承诺", "功能/产品族", "用户场景", "平台与范围", "限制与可用性", "生态与后续"]
      : ["Announcement Context", "Core Promise", "Feature Families", "User Scenarios", "Platforms and Scope", "Limits and Availability", "Ecosystem and Next Steps"],
    guide: zh
      ? ["目标与适用人群", "前置条件", "核心步骤", "关键操作", "常见错误", "验证结果", "下一步"]
      : ["Goal and Audience", "Prerequisites", "Core Steps", "Key Operations", "Common Pitfalls", "Verify Result", "Next Steps"],
    report: zh
      ? ["研究问题", "背景与方法", "关键发现", "数据/证据", "解释与影响", "限制", "结论"]
      : ["Research Question", "Background and Method", "Key Findings", "Data and Evidence", "Interpretation and Impact", "Limitations", "Conclusion"],
    interview: zh
      ? ["人物与场景", "核心问题", "主要观点", "关键故事", "冲突/转折", "可引用句", "结尾意义"]
      : ["Person and Setting", "Core Questions", "Main Views", "Key Stories", "Tensions and Turns", "Quotable Lines", "Closing Meaning"],
    list: zh
      ? ["总主题", "筛选标准", "重点条目", "比较维度", "适用场景", "注意事项", "行动建议"]
      : ["Main Theme", "Selection Criteria", "Key Items", "Comparison Dimensions", "Use Cases", "Cautions", "Action Advice"],
    essay: zh
      ? ["中心论点", "问题背景", "论证路径", "例子/证据", "反方与张力", "风格动作", "结论含义"]
      : ["Central Claim", "Problem Context", "Argument Path", "Examples and Evidence", "Counterpoint and Tension", "Style Moves", "Implications"],
    news: zh
      ? ["新闻事实", "时间线", "相关人物/机构", "原因背景", "影响范围", "不确定点", "后续观察"]
      : ["News Facts", "Timeline", "People and Organizations", "Causes and Context", "Impact", "Uncertainties", "What to Watch"],
    article: zh
      ? ["主线", "背景", "关键论点", "证据与例子", "限制/反面", "意义", "可迁移结构"]
      : ["Through-line", "Background", "Key Points", "Evidence and Examples", "Limits and Counterpoints", "Meaning", "Reusable Structure"],
  };
  return (maps as Record<string, string[] | undefined>)[kind] || maps.article;
}

function ensureDocMapSubBranches(nodes: DocMapNode[], edges: DocMapEdge[], source: DocMapSourceLike): { nodes: DocMapNode[]; edges: DocMapEdge[]; } {
  if (!docMapNeedsSubBranches(nodes, edges)) return { nodes, edges };
  const paragraphs = getRebuildParagraphs(source.text);
  if (!paragraphs.length) return { nodes, edges };
  const rootIds = edges.filter((edge) => edge.from === "central").map((edge) => edge.to);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const nextNodes = [...nodes];
  const nextEdges = [...edges];
  let paragraphIndex = 0;
  let added = 0;
  const childrenByParent = new Map<string, DocMapNode[]>();
  const refreshChildren = () => {
    childrenByParent.clear();
    nextEdges.forEach((edge) => {
      if (!nodeById.has(edge.from) || !nodeById.has(edge.to)) return;
      const siblings = childrenByParent.get(edge.from) || [];
      const child = nodeById.get(edge.to);
      if (child) siblings.push(child);
      childrenByParent.set(edge.from, siblings);
    });
  };
  const addSupplementChild = (parent: DocMapNode | undefined, depth: number = 2) => {
    if (!parent) return null;
    const quote = paragraphs[paragraphIndex % paragraphs.length];
    paragraphIndex += 1;
    if (!quote) return null;
    let index = (childrenByParent.get(parent.id) || []).length;
    let child = makeDocMapSupplementNode(parent, index, quote, source.label, depth);
    while (nodeById.has(child.id)) {
      index += 1;
      child = makeDocMapSupplementNode(parent, index, quote, source.label, depth);
    }
    nodeById.set(child.id, child);
    nextNodes.push(child);
    nextEdges.push({
      id: `edge-${parent.id}-detail-${index + 1}`,
      from: parent.id,
      to: child.id,
      label: currentLanguage === "zh" ? "细节" : "detail",
      type: "detail",
    });
    const siblings = childrenByParent.get(parent.id) || [];
    siblings.push(child);
    childrenByParent.set(parent.id, siblings);
    added += 1;
    return child;
  };
  refreshChildren();

  rootIds.forEach((rootId) => {
    const parent = nodeById.get(rootId);
    if (!parent) return;
    while ((childrenByParent.get(rootId) || []).length < 2 && nextNodes.length < 36) {
      addSupplementChild(parent, 2);
    }
  });

  if (!docMapHasMinimumHierarchy(nextNodes, nextEdges)) {
    refreshChildren();
    rootIds.forEach((rootId) => {
      const parent = nodeById.get(rootId);
      while ((childrenByParent.get(rootId) || []).length < 3 && nextNodes.length < 42) {
        addSupplementChild(parent, 2);
      }
    });
  }

  if (!docMapHasMinimumHierarchy(nextNodes, nextEdges)) {
    const fallbackParents = nextNodes
      .filter((node) => node.id !== "central" && (childrenByParent.get(node.id) || []).length === 0)
      .slice(0, 8);
    fallbackParents.forEach((node) => {
      if (nextNodes.length < 48) {
        addSupplementChild(node, 2);
      }
    });
  }

  return added ? { nodes: nextNodes, edges: nextEdges } : { nodes, edges };
}

function firstSentence(text: unknown, limit: number = 160): string {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  // Up to and including the first ender + whitespace; the whole value when
  // no such boundary exists. Scanned, not split on a lookbehind: older WebKit
  // (macOS 12) rejects one at parse time and the module would not load.
  const end = value.search(/[。！？.!?]\s/);
  const sentence = end === -1 ? value : value.slice(0, end + 2).trim();
  return docMapShortRebuildText(sentence, limit);
}

function docMapOutputLanguageInstruction() {
  return currentLanguage === "zh"
    ? "Write labels and summaries in Simplified Chinese. Translate source ideas into natural Chinese when useful; keep names, products, quoted terms, and URLs as written."
    : "Write labels and summaries in English. Keep names, products, quoted terms, and URLs as written.";
}

function docMapChildGuidance() {
  return [
    "- Each top-level branch must have 2 to 3 second-level child nodes.",
    "- Add at most 1 nested detail under a child only when it clarifies a key source fact.",
    "- Do not create fourth-level bullets or standalone evidence/source nodes.",
    "- Keep every node short: first-level labels 6-12 Chinese characters, second-level 8-18, optional detail 8-16.",
    "- Maximum depth: # title, ## branch, - child, nested - detail.",
  ].join("\n");
}

function docMapMindMapPrompt(source: DocMapSourceLike, options: { previousMap?: DocMap | null; } = {}): string {
  const previousMap = options.previousMap
    ? `待修复的弱 DocMap（只作为问题参考，不要照抄错误结构）：\n${clipContextContent(formatDocMapMarkdown(options.previousMap), 3500)}\n\n`
    : "";
  const sourceLimit = options.previousMap ? 9000 : 7200;
  return `把来源材料压缩成 DocMap。DocMap 用来理解来源，不是写作大纲、计划、评价或建议。

只输出 Markdown，无代码围栏、无 JSON、无前言后记。格式必须适合一眼扫读：
# 具体中心标题
一句来源摘要。

## 具体分支名
- 子项标签：具体事实 + 含义
  - 可选细节：只放最关键的证据 / 例子 / 限制

硬性规则：
- 4 到 5 个 ## 分支；${docMapChildGuidance().replace(/^\s*-\s*/, "")}
- 所有分支和子项必须可从来源直接追溯。
- 标题短、具体、自然；不要写“中心主题”。
- 子项写信息和作用，不写空泛关键词；优先少节点、短节点、清楚分组，不要铺开所有证据。
- 如果来源混乱，保守提取最清楚的结构。
- 如果附了图片：图片只用来读懂上面这份来源文字（认字、看清表格和箭头）。不要把图片里有、来源文字里没有的东西写成分支。
- 静默自检格式，不输出检查过程。
- ${docMapOutputLanguageInstruction()}

${previousMap}来源材料：
${clipContextContent(source.text, sourceLimit)}`;
}

async function repairDocMapHierarchyWithModel(source: DocMapSourceLike, map: DocMap): Promise<string> {
  const prompt = docMapMindMapPrompt(source, { previousMap: map });

  const response = await fetchModelPayload({
    model: getLocalModelRequestName(),
    messages: withMarkdownModelMessages([
      { role: "system", content: resolveWritingRoutePrompt("source-apps.docmap-markdown") },
      { role: "user", content: prompt },
    ]),
    temperature: 0.15,
    max_tokens: 2600,
    ai_system6_task_kind: "docmap",
    stream: false,
  }, getLongTaskSignal());
  const data = await readChatJson(response);
  return data?.choices?.[0]?.message?.content || "";
}

function docMapSourceImages(source: DocMapSourceLike | null | undefined): ReturnType<typeof imageAttachmentById>[] {
  return (Array.isArray(source?.images) ? source.images : [])
    .map((id) => imageAttachmentById(id))
    .filter(Boolean);
}

async function buildDocMapWithModel(source: DocMapSourceLike): Promise<DocMap> {
  const prompt = docMapMindMapPrompt(source);

  const response = await fetchModelPayload({
    model: getLocalModelRequestName(),
    // The picture is context for reading the text, not a second source. Every
    // branch must still trace to source.text, which parseDocMapMarkdown anchors.
    messages: attachImagesToModelMessages(
      withMarkdownModelMessages([
        { role: "system", content: resolveWritingRoutePrompt("source-apps.docmap-markdown") },
        { role: "user", content: prompt },
      ]),
      docMapSourceImages(source)
    ),
    temperature: 0.2,
    max_tokens: 2600,
    ai_system6_task_kind: "docmap",
    stream: false,
  }, getLongTaskSignal());
  const data = await readChatJson(response);
  const markdown = data?.choices?.[0]?.message?.content || "";
  let map = parseDocMapMarkdown(markdown, source);
  if (!docMapHasMinimumHierarchy(map.nodes, map.edges)) {
    const repairedMarkdown = await repairDocMapHierarchyWithModel(source, map);
    const repairedMap = parseDocMapMarkdown(repairedMarkdown, source);
    if (repairedMap.nodes.length >= map.nodes.length) {
      map = repairedMap;
    }
    if (!map.nodes.length) {
      throw new Error("docmap_empty_model_output");
    }
    const supplemented = ensureDocMapSubBranches(map.nodes, map.edges, source);
    map = { ...map, nodes: supplemented.nodes, edges: supplemented.edges };
    if (!docMapHasMinimumHierarchy(map.nodes, map.edges) && map.nodes.length < 4) {
      throw new Error("docmap_hierarchy_quality_gate");
    }
  }
  return map;
}

function docMapModelFailureStatus(error: unknown): string {
  const message = typeof error === "object" && error !== null && "message" in error ? error.message || "" : "";
  if (message === "docmap_hierarchy_quality_gate" || message === "docmap_empty_model_output") {
    return tr("docmap_model_quality_failed");
  }
  return tr("docmap_model_failed", message);
}

function flattenDocMapNodes(nodes: DocMapNode[] | null | undefined = currentDocMap?.nodes || []): DocMapNode[] {
  return Array.isArray(nodes) ? nodes : [];
}

function selectedDocMapNode(): DocMapNode | null {
  if (selectedDocMapNodeId === "central" && currentDocMap?.central) return currentDocMap.central;
  const nodes = flattenDocMapNodes();
  return nodes.find((node) => node.id === selectedDocMapNodeId) || nodes[0] || null;
}

// The whole map always goes; a focused branch rides along when one is picked
// (see askDocMapQuestion), so the scope row names it.
function describeDocMapAskScope(): { ready: false; } | { ready: true; object: string; range: string; } {
  if (!currentDocMap) return { ready: false };
  const node = selectedDocMapNode();
  return {
    ready: true,
    object: currentDocMap.central?.title || currentDocMap.sourceLabel || tr("docmap"),
    range: node?.title
      ? `${tr("ask_scope_whole_map")} · ${tr("ask_scope_focus", node.title)}`
      : tr("ask_scope_whole_map"),
  };
}

function docMapEdgesForNode(nodeId: string | null | undefined, map: DocMap | null | undefined = currentDocMap): DocMapEdge[] {
  if (!nodeId || !map?.edges) return [];
  return map.edges.filter((edge) => edge.from === nodeId || edge.to === nodeId);
}

function docMapRelatedNodeTitles(nodeId: string, map: DocMap | null | undefined = currentDocMap): string[] {
  const lookup = new Map((map?.nodes || []).map((node) => [node.id, node]));
  return docMapEdgesForNode(nodeId, map)
    .filter((edge) => edge.from !== "central" && edge.to !== "central")
    .map((edge) => {
      const otherId = edge.from === nodeId ? edge.to : edge.from;
      const other = lookup.get(otherId);
      return other ? `${edge.label ? `${edge.label}: ` : ""}${other.title}` : "";
    })
    .filter(Boolean);
}

function docMapNodeSubtreeMarkdown(node: DocMapNode | null | undefined, map: DocMap | null | undefined = currentDocMap, depth: number = 0, seen: Set<string> = new Set()): string {
  if (!node || seen.has(node.id)) return "";
  seen.add(node.id);
  const indent = "  ".repeat(depth);
  const lines = [
    `${indent}- ${node.title}${node.summary && node.summary !== node.title ? `: ${node.summary}` : ""}`,
  ];
  (map?.edges || [])
    .filter((edge) => edge.from === node.id)
    .map((edge) => (map?.nodes || []).find((item) => item.id === edge.to))
    .filter((child): child is DocMapNode => Boolean(child))
    .forEach((child) => {
      const childMarkdown = docMapNodeSubtreeMarkdown(child, map, depth + 1, seen);
      if (childMarkdown) lines.push(childMarkdown);
    });
  return lines.join("\n");
}

function docMapChildNodes(parentId: string | null | undefined, map: DocMap | null | undefined = currentDocMap): DocMapNode[] {
  if (!parentId || !map) return [];
  const nodes = new Map((map.nodes || []).map((node) => [node.id, node]));
  return (map.edges || [])
    .filter((edge) => edge.from === parentId && edge.to !== "central")
    .map((edge) => nodes.get(edge.to))
    .filter((child): child is DocMapNode => Boolean(child));
}

function docMapOutlineBullets(node: DocMapNode | null | undefined, map: DocMap | null | undefined = currentDocMap, depth: number = 0, seen: Set<string> = new Set()): string[] {
  if (!node || seen.has(node.id)) return [];
  seen.add(node.id);
  const title = String(node.title || "").trim();
  const summary = String(node.summary || "").trim();
  const line = summary && summary !== title ? `${title}: ${summary}` : title;
  const lines = line ? [`${"  ".repeat(depth)}- ${line}`] : [];
  docMapChildNodes(node.id, map).forEach((child) => {
    lines.push(...docMapOutlineBullets(child, map, depth + 1, seen));
  });
  return lines;
}

function docMapSectionOutlineMarkdown(node: DocMapNode | null | undefined, map: DocMap | null | undefined = currentDocMap): string {
  if (!node) return "";
  const title = String(node.title || "").trim() || tr("new_outline_section");
  const summary = String(node.summary || "").trim();
  const lines = [`## ${title}`];
  if (summary && summary !== title) lines.push(`- ${summary}`);
  docMapChildNodes(node.id, map).forEach((child) => {
    lines.push(...docMapOutlineBullets(child, map, 0, new Set([node.id])));
  });
  return lines.join("\n").trim();
}

function docMapOutlineMarkdownFromNode(node: DocMapNode | null | undefined, map: DocMap | null | undefined = currentDocMap): string {
  if (!node || !map) return "";
  const roots = node.id === "central" ? docMapChildNodes("central", map) : [node];
  const sections = roots.length ? roots : [node];
  return sections
    .map((section) => docMapSectionOutlineMarkdown(section, map))
    .filter(Boolean)
    .join("\n\n");
}

function videoHkrrLabelsForNode(node: DocMapNode | null | undefined, map: DocMap | null | undefined = currentDocMap): { type: string; reason: string; }[] {
  if (!node || map?.kind !== "videoDocMap") return [];
  const overlayItem = (map.hkrrOverlay || []).find((item) => item.nodeId === node.id);
  const rawLabels = overlayItem?.labels?.length ? overlayItem.labels : (node.hkrr || []);
  return rawLabels
    .map((item) => ({
      type: String(item?.type || item?.label || "").trim(),
      reason: String(item?.reason || (Array.isArray(item?.facts) ? item.facts[0] : "") || "").trim(),
    }))
    .filter((item) => item.type && item.reason);
}

function docMapNodeMarkdown(node: DocMapNode): string {
  if (currentDocMap?.kind === "videoDocMap") {
    const hkrr = videoHkrrLabelsForNode(node, currentDocMap);
    return [
      `- [${node.timeStart} -> ${node.timeEnd}] ${node.title}`,
      node.sourceId ? `  - Source ID: ${node.sourceId}` : "",
      node.summary ? `  - Summary: ${node.summary}` : "",
      node.function ? `  - Function: ${node.function}` : "",
      hkrr.length ? `  - HKRR: ${hkrr.map((item) => `${item.type} (${item.reason})`).join(" / ")}` : "",
      node.claims?.length ? `  - Claims: ${node.claims.join("; ")}` : "",
      node.notableLines?.length ? `  - Notable lines: ${node.notableLines.join(" / ")}` : "",
    ].filter(Boolean).join("\n");
  }
  const lines = [
    `- ${node.title}${node.summary ? `: ${node.summary}` : ""}`,
    node.kind ? `  - Type: ${node.kind}` : "",
    node.cluster ? `  - Cluster: ${node.cluster}` : "",
    node.quote ? `  - ${tr("source_quote")}: ${node.quote}` : "",
    ...docMapRelatedNodeTitles(node.id).slice(0, 5).map((title) => `  - Related: ${title}`),
  ].filter(Boolean);
  return lines.join("\n");
}

async function rewriteDocMapNodeAsQuestionSheet(node: DocMapNode): Promise<string> {
  const existing = questionSheetBodyInput.value.trim();
  const branchMarkdown = docMapNodeSubtreeMarkdown(node, currentDocMap);
  const prompt = buildQuestionSheetRewritePrompt({
    sourceName: `DocMap: ${currentDocMap?.title || ""}`.trim(),
    sourceMarkdown: branchMarkdown,
    existing,
  });

  const response = await fetchModelPayload({
    model: getLocalModelRequestName(),
    messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
    temperature: 0.35,
  }, getLongTaskSignal());
  const data = await readChatJson(response);
  return stripDocMapMarkdownFence(data?.choices?.[0]?.message?.content || "").trim();
}

function formatDocMapMarkdown(map: DocMap | null | undefined = currentDocMap): string {
  if (!map) return "";
  return [
    `# DocMap: ${map.title}`,
    "",
    `Source: ${map.sourceLabel}`,
    `Range: ${docMapRangeLabel(map.sourceMeta?.rangeMode)}`,
    `Trace: ${tr(map.traceability === "full" ? "docmap_trace_full" : map.traceability === "none" ? "docmap_trace_none" : "docmap_trace_partial")}`,
    `Layout: ${docMapLayoutFor(map)}`,
    "",
    map.central?.summary ? `Central: ${map.central.summary}` : "",
    "",
    ...map.nodes.map((node) => docMapNodeMarkdown(node)),
    "",
    "## Relations",
    ...(map.edges || []).map((edge) => `- ${edge.from} -> ${edge.to}${edge.label ? `: ${edge.label}` : ""}`),

  ].join("\n");
}

function cleanVideoDocMapMindMapText(value: unknown, fallback: string = ""): string {
  return docMapShortRebuildText(String(value || fallback || "")
    .replace(/\[?\s*\d{1,2}:\d{2}(?::\d{2})?(?:[,.．]\d{1,3})?\s*(?:-->|->|→|—|–|-|至|到)\s*\d{1,2}:\d{2}(?::\d{2})?(?:[,.．]\d{1,3})?\s*\]?/g, "")
    .replace(/^\s*(?:hook|background|knowledge|experience|transition|callback|ending|other|钩子|开场|背景|知识|信息|体验|经验|转场|转折|过渡|呼应|回调|结尾|收束|其他)\s*[|｜·:：/-]\s*/i, "")
    .replace(/\s*[|｜·:：/-]\s*(?:hook|background|knowledge|experience|transition|callback|ending|other)\s*$/i, "")
    .replace(/\s*[|｜·:：/-]\s*(?:Happiness|Knowledge|Resonance|Rhythm)(?:\s*[|｜·,/]\s*(?:Happiness|Knowledge|Resonance|Rhythm))*\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim(), currentLanguage === "zh" ? 34 : 64);
}

function videoDocMapMindMapTitle(node: DocMapNode | null | undefined, index: number): string {
  const claim = Array.isArray(node?.claims) ? node.claims.find(Boolean) : "";
  const summary = firstSentence(String(node?.summary || ""), currentLanguage === "zh" ? 42 : 84);
  return cleanVideoDocMapMindMapText(node?.title, "")
    || cleanVideoDocMapMindMapText(claim, "")
    || cleanVideoDocMapMindMapText(summary, "")
    || (currentLanguage === "zh" ? `主题 ${index + 1}` : `Topic ${index + 1}`);
}

function videoDocMapMindMapChildren(node: DocMapNode | null | undefined, title: string): string[] {
  const candidates = [
    ...(Array.isArray(node?.claims) ? node.claims : []),
    firstSentence(String(node?.summary || ""), currentLanguage === "zh" ? 44 : 88),
    ...(Array.isArray(node?.notableLines) ? node.notableLines.slice(0, 2) : []),
  ];
  const seen = new Set([String(title || "").trim().toLocaleLowerCase()]);
  return candidates
    .map((item) => cleanVideoDocMapMindMapText(item, ""))
    .filter((item) => {
      const key = item.toLocaleLowerCase();
      if (!item || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 3);
}

function docMapSubtreeWeight(node: DocMapNode | null | undefined, childrenByParent: Map<string, DocMapNode[]>, visited: Set<string> = new Set()): number {
  if (!node || visited.has(node.id)) return 0;
  visited.add(node.id);
  const children = childrenByParent.get(node.id) || [];
  const weight = 1 + children.reduce((sum, child) => sum + docMapSubtreeWeight(child, childrenByParent, visited), 0);
  visited.delete(node.id);
  return weight;
}

function balanceDocMapRootOrder(roots: DocMapNode[], childrenByParent: Map<string, DocMapNode[]>): DocMapNode[] {
  type RankedRoot = { root: DocMapNode; index: number; weight: number; };
  const sides: [{ weight: number; roots: RankedRoot[]; }, { weight: number; roots: RankedRoot[]; }] = [
    { weight: 0, roots: [] },
    { weight: 0, roots: [] },
  ];
  roots
    .map((root, index) => ({ root, index, weight: docMapSubtreeWeight(root, childrenByParent) }))
    .sort((a, b) => b.weight - a.weight || a.index - b.index)
    .forEach((item) => {
      const side = Number(sides[0]?.weight) <= Number(sides[1]?.weight) ? sides[0] : sides[1];
      side.roots.push(item);
      side.weight += item.weight;
    });
  const ordered: RankedRoot[] = [];
  const max = Math.max(sides[0].roots.length, sides[1].roots.length);
  for (let index = 0; index < max; index += 1) {
    const fromFirst = sides[0].roots[index];
    const fromSecond = sides[1].roots[index];
    if (fromFirst) ordered.push(fromFirst);
    if (fromSecond) ordered.push(fromSecond);
  }
  return ordered.map((item) => item.root);
}

function docMapMarkdownForMarkmap(map: DocMap | null | undefined = currentDocMap): string {
  if (!map) return "";
  if (map.markdown) return stripDocMapMarkdownFence(map.markdown);
  if (map.kind === "videoDocMap") {
    const topics: { title: string; children: string[]; }[] = [];
    const topicIndexes = new Map<string, number>();
    (map.nodes || []).forEach((node, index) => {
      const title = videoDocMapMindMapTitle(node, index);
      const key = title.toLocaleLowerCase();
      if (!title) return;
      const children = videoDocMapMindMapChildren(node, title);
      const existingIndex = topicIndexes.get(key);
      const existing = existingIndex === undefined ? undefined : topics[existingIndex];
      if (existing) {
        const childKeys = new Set(existing.children.map((child) => child.toLocaleLowerCase()));
        children.forEach((child) => {
          const childKey = child.toLocaleLowerCase();
          if (!childKeys.has(childKey) && existing.children.length < 4) {
            existing.children.push(child);
            childKeys.add(childKey);
          }
        });
        return;
      }
      topicIndexes.set(key, topics.length);
      topics.push({ title, children });
    });
    const topicLines = topics.map((topic) => {
      const children = topic.children.map((child) => `- ${child}`);
      return [`## ${topic.title}`, ...children].join("\n");
    });
    const rootTitle = cleanVideoDocMapMindMapText(map.central?.title || map.title, currentLanguage === "zh" ? "视频主题" : "Video Themes");
    return [
      `# ${rootTitle}`,
      "",
      ...topicLines,
    ].join("\n\n").trim();
  }
  const childrenByParent = new Map<string, DocMapNode[]>();
  (map.edges || []).forEach((edge) => {
    if (edge.from === "central") return;
    const siblings = childrenByParent.get(edge.from) || [];
    const child = (map.nodes || []).find((node) => node.id === edge.to);
    if (child) siblings.push(child);
    childrenByParent.set(edge.from, siblings);
  });
  const roots = (map.edges || [])
    .filter((edge) => edge.from === "central")
    .map((edge) => (map.nodes || []).find((node) => node.id === edge.to))
    .filter((root): root is DocMapNode => Boolean(root));
  const orderedRoots = docMapLayoutFor(map) === "balanced"
    ? balanceDocMapRootOrder(roots, childrenByParent)
    : roots;
  const lines = [
    `# ${map.central?.title || map.title || tr("docmap")}`,
    map.central?.summary || "",
    "",
  ];
  const appendNodeBullets = (node: DocMapNode | null | undefined, depth: number = 0, visited: Set<string> = new Set()): void => {
    if (!node || visited.has(node.id)) return;
    visited.add(node.id);
    const indent = "  ".repeat(Math.max(0, depth));
    lines.push(`${indent}- ${node.title}${node.summary && node.summary !== node.title ? `: ${node.summary}` : ""}`);
    (childrenByParent.get(node.id) || []).forEach((child) => {
      appendNodeBullets(child, depth + 1, visited);
    });
    visited.delete(node.id);
  };
  orderedRoots.forEach((root) => {
    lines.push(`## ${root.title}`);
    if (root.summary && root.summary !== root.title) lines.push(root.summary);
    (childrenByParent.get(root.id) || []).forEach((child) => appendNodeBullets(child, 0));
    lines.push("");
  });
  return lines.join("\n").trim();
}

function renderDocMapTree(map: DocMap | null | undefined): string {
  if (!map?.nodes?.length) return "";
  if (map.kind === "videoDocMap") {
    const selectedId = selectedDocMapNodeId === "central" ? map.nodes[0]?.id : selectedDocMapNodeId;
    const selectedNode = (map.nodes || []).find((node) => node.id === selectedId) || map.nodes[0];
    return `
      <div class="video-docmap-workbench">
        <div class="video-docmap-map">
          ${window.markmap?.Markmap && window.markmap?.Transformer ? `
            <div class="docmap-markmap-frame video-docmap-markmap-frame">
              <svg class="docmap-markmap-svg video-docmap-markmap-svg" aria-label="${escapeHtml(tr("docmap"))}"></svg>
            </div>
          ` : docMapVisualFailedMarkup()}
        </div>
        <aside class="video-docmap-inspector">
          <div class="video-docmap-timeline">
            ${(map.nodes || []).map((node) => `
              <button type="button" class="${node.id === selectedNode?.id ? "is-selected" : ""}" data-docmap-node="${escapeHtml(node.id)}">
                <span>${escapeHtml(node.timeStart)} → ${escapeHtml(node.timeEnd)}</span>
                <b>${escapeHtml(node.title)}</b>
              </button>
            `).join("")}
          </div>
          ${selectedNode ? `
            <article class="video-docmap-node is-selected">
              <header>
                <span class="video-docmap-time">${escapeHtml(selectedNode.timeStart)} → ${escapeHtml(selectedNode.timeEnd)}</span>
                <b>${escapeHtml(selectedNode.title)}</b>
                <small>${escapeHtml(selectedNode.function || "other")}</small>
              </header>
              <p>${escapeHtml(selectedNode.summary || "")}</p>
              ${(selectedNode.claims || []).length ? `<div class="video-docmap-chip-row">${(selectedNode.claims || []).map((claim) => `<span>${escapeHtml(claim)}</span>`).join("")}</div>` : ""}
              ${(selectedNode.notableLines || []).length ? `<blockquote>${escapeHtml((selectedNode.notableLines || []).join(" / "))}</blockquote>` : ""}

              <button type="button" class="btn mini-btn" data-video-docmap-jump="${escapeHtml(selectedNode.id)}">${escapeHtml(tr("open_in_reader"))}</button>
            </article>
          ` : ""}
        </aside>
      </div>
    `;
  }
  if (!window.markmap?.Markmap || !window.markmap?.Transformer) {
    return docMapVisualFailedMarkup();
  }
  return `
    <div class="docmap-markmap-frame">
      <svg class="docmap-markmap-svg" aria-label="${escapeHtml(tr("docmap"))}"></svg>
    </div>
  `;
}

function docMapPalette() {
  return getCurrentTheme() === "liquid-glass"
    ? "#2f9db3 #78ad62 #6f95cf #c98f34 #e07c67 #6cae9c".split(" ")
    : "#167a8a #b45f16 #6b55b8 #bf2f35 #248a45 #c17b00".split(" ");
}

function mirrorMarkmapBalanced(inst: MarkmapInstance): void {
  // Markmap has no native two-sided layout: it lays the whole tree out to the
  // right. To read as a standard centered mind map we let Markmap render and
  // measure everything (so labels, colors and curves stay 100% Markmap), then
  // reflect half of the first-level branches to the left of the root.
  const svg = inst?.svg?.node?.();
  const root = inst?.state?.data;
  if (!svg || !root) return;
  const firstLevel = root.children || [];
  if (firstLevel.length < 2) {
    syncDocMapSvgSizeAttributes(inst);
    inst.fit();
    return;
  }
  const groups = Array.from(svg.querySelectorAll<MarkmapNodeElement>("g.markmap-node"));
  const spacingVertical = inst.options?.spacingVertical || 8;
  const branchGap = spacingVertical * 2 + 6;
  const lineHalf = 0.75;

  const subtreeWeight = (node: MarkmapNode): number => (!node.children || !node.children.length)
    ? 1
    : node.children.reduce((sum, child) => sum + subtreeWeight(child), 0);

  // Split first-level branches into two balanced groups, keep document order.
  type RankedBranch = { node: MarkmapNode; index: number; weight: number; };
  const ranked = firstLevel
    .map((node, index): RankedBranch => ({ node, index, weight: subtreeWeight(node) }))
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  const right: RankedBranch[] = [];
  const left: RankedBranch[] = [];
  let rightWeight = 0;
  let leftWeight = 0;
  ranked.forEach((item, position) => {
    if (position === 0 || rightWeight <= leftWeight) {
      right.push(item);
      rightWeight += item.weight;
    } else {
      left.push(item);
      leftWeight += item.weight;
    }
  });
  left.sort((a, b) => a.index - b.index);
  right.sort((a, b) => a.index - b.index);

  const sideOf = new Map<MarkmapNode, "left" | "right">();
  const markSide = (node: MarkmapNode, side: "left" | "right"): void => {
    sideOf.set(node, side);
    (node.children || []).forEach((child) => markSide(child, side));
  };
  left.forEach((item) => markSide(item.node, "left"));
  right.forEach((item) => markSide(item.node, "right"));

  const rootRect = root.state.rect;
  const mirrorAxis = rootRect.x + rootRect.width / 2;
  const rootMidY = rootRect.y + rootRect.height / 2;

  const subtreeYBounds = (node: MarkmapNode): [number, number] => {
    let min = Infinity;
    let max = -Infinity;
    const walk = (n: MarkmapNode): void => {
      const rect = n.state.rect;
      min = Math.min(min, rect.y);
      max = Math.max(max, rect.y + rect.height);
      (n.children || []).forEach(walk);
    };
    walk(node);
    return [min, max];
  };
  const shiftSubtreeY = (node: MarkmapNode, dy: number) => {
    const walk = (n: MarkmapNode): void => {
      n.state.rect.y += dy;
      (n.children || []).forEach(walk);
    };
    walk(node);
  };
  const mirrorSubtreeX = (node: MarkmapNode) => {
    const walk = (n: MarkmapNode): void => {
      const rect = n.state.rect;
      rect.x = 2 * mirrorAxis - rect.x - rect.width;
      (n.children || []).forEach(walk);
    };
    walk(node);
  };

  // Re-stack each side's branches so they pack tightly and stay centered on the
  // root instead of inheriting the gaps left by the branches sent to the
  // opposite side.
  const restackSide = (branches: RankedBranch[]) => {
    if (!branches.length) return;
    const bounds = branches.map((item) => subtreeYBounds(item.node));
    const total = bounds.reduce((sum, b) => sum + (b[1] - b[0]), 0)
      + branchGap * (branches.length - 1);
    let cursor = rootMidY - total / 2;
    branches.forEach((item, index) => {
      const span = bounds[index];
      if (!span) return;
      shiftSubtreeY(item.node, cursor - span[0]);
      cursor += (span[1] - span[0]) + branchGap;
    });
  };
  restackSide(right);
  restackSide(left);
  left.forEach((item) => mirrorSubtreeX(item.node));

  // Apply the new positions to the rendered groups and flip left-side ornaments.
  groups.forEach((group) => {
    const datum = group.__data__;
    const rect = datum?.state?.rect;
    if (!rect) return;
    group.setAttribute("transform", `translate(${rect.x},${rect.y})`);
    if (sideOf.get(datum) === "left") {
      group.classList.add("docmap-mm-left");
      const circle = group.querySelector("circle");
      if (circle) circle.setAttribute("cx", "0");
    }
  });

  // --- Promote the Markmap root into a real centered anchor ---------------
  // In a right-side tree the root only ever grows rightward, so Markmap draws it
  // as an ordinary node: left-aligned label, an underline, and a connector dot on
  // its right edge. A two-sided map needs the center to read as a stable anchor.
  // We keep Markmap's foreignObject (so the title still wraps correctly), hide the
  // dot + underline, draw a framing box behind the title, and connect the
  // first-level branches to the middle of the box's left/right edges.
  const rootGroup = groups.find((group) => group.__data__ === root);
  if (rootGroup) rootGroup.classList.add("docmap-mm-balanced-root");
  const boxPadX = 7;
  const boxPadY = 5;
  const box = {
    x: rootRect.x - boxPadX,
    y: rootRect.y - boxPadY,
    width: rootRect.width + boxPadX * 2,
    height: rootRect.height + boxPadY * 2,
  };
  const centerY = rootMidY;
  const center = {
    x: mirrorAxis,
    y: centerY,
    leftPort: { x: box.x, y: centerY },
    rightPort: { x: box.x + box.width, y: centerY },
  };
  // Draw / refresh the center box, kept behind the title (first child of the
  // zoomed group) so the label stays readable on top of it.
  const svgNS = "http://www.w3.org/2000/svg";
  const innerG = inst.g?.node?.() || rootGroup?.parentNode;
  if (innerG) {
    let centerGroup = svg.querySelector("g.docmap-balanced-center");
    if (!centerGroup) {
      centerGroup = document.createElementNS(svgNS, "g");
      centerGroup.setAttribute("class", "docmap-balanced-center");
    }
    if (centerGroup.parentNode !== innerG || innerG.firstChild !== centerGroup) {
      innerG.insertBefore(centerGroup, innerG.firstChild);
    }
    let boxEl = centerGroup.querySelector("rect.docmap-balanced-center-box");
    if (!boxEl) {
      boxEl = document.createElementNS(svgNS, "rect");
      boxEl.setAttribute("class", "docmap-balanced-center-box");
      boxEl.setAttribute("rx", "5");
      centerGroup.appendChild(boxEl);
    }
    boxEl.setAttribute("x", String(box.x));
    boxEl.setAttribute("y", String(box.y));
    boxEl.setAttribute("width", String(box.width));
    boxEl.setAttribute("height", String(box.height));
  }

  // Redraw links as side-aware horizontal beziers (Markmap's own link shape).
  // First-level branches leave from the center ports, not the raw root rect edge.
  svg.querySelectorAll<MarkmapLinkElement>("path.markmap-link").forEach((path) => {
    const datum = path.__data__;
    const source = datum?.source?.state?.rect;
    const target = datum?.target?.state?.rect;
    if (!source || !target) return;
    const isLeft = sideOf.get(datum.target) === "left";
    const isRootLink = datum.source === root;
    const ty = target.y + target.height + lineHalf;
    const tx = isLeft ? target.x + target.width : target.x;
    let sx;
    let sy;
    if (isRootLink) {
      const port = isLeft ? center.leftPort : center.rightPort;
      sx = port.x;
      sy = port.y;
    } else {
      sy = source.y + source.height + lineHalf;
      sx = isLeft ? source.x : source.x + source.width;
    }
    const mx = (sx + tx) / 2;
    path.setAttribute("d", `M${sx},${sy}C${mx},${sy} ${mx},${ty} ${tx},${ty}`);
  });

  // Recompute the bounding box so fit() and the PDF crop frame the mirrored map,
  // including the center box.
  let x1 = box.x;
  let y1 = box.y;
  let x2 = box.x + box.width;
  let y2 = box.y + box.height;
  groups.forEach((group) => {
    const rect = group.__data__?.state?.rect;
    if (!rect) return;
    x1 = Math.min(x1, rect.x);
    y1 = Math.min(y1, rect.y);
    x2 = Math.max(x2, rect.x + rect.width);
    y2 = Math.max(y2, rect.y + rect.height);
  });
  if (Number.isFinite(x1)) inst.state.rect = { x1, y1, x2, y2 };
  syncDocMapSvgSizeAttributes(inst);
  inst.fit();
}

function renderDocMapMarkmap(map: DocMap | null | undefined = currentDocMap): boolean {
  if (!docMapTreeEl || !map) return false;
  const svg = docMapTreeEl.querySelector<SVGSVGElement>(".docmap-markmap-svg");
  if (!svg) return false;
  if (docMapMarkmapInstance) {
    docMapMarkmapInstance.destroy();
    docMapMarkmapInstance = null;
  }
  if (!window.markmap?.Markmap || !window.markmap?.Transformer) return false;
  if (!svg.dataset.pickWired) {
    svg.dataset.pickWired = "true";
    svg.addEventListener("click", pickDocMapCanvasNode);
  }
  const balanced = map.kind !== "videoDocMap" && docMapLayoutFor(map) === "balanced";
  const transformer = new window.markmap.Transformer();
  const { root } = transformer.transform(docMapMarkdownForMarkmap(map));
  const palette = docMapPalette();
  const options = {
    // Balanced layout fits itself after mirroring; let Markmap fit the others.
    autoFit: !balanced,
    duration: 0,
    fitRatio: 0.94,
    // Fitting a three-branch map used to blow it up to twice its size, so the
    // labels outgrew the window's own type. A small map now stays near its
    // natural size and simply sits in the middle.
    maxInitialScale: 1.25,
    maxWidth: map.kind === "videoDocMap" ? 360 : 280,
    spacingHorizontal: map.kind === "videoDocMap" ? 70 : 84,
    spacingVertical: map.kind === "videoDocMap" ? 10 : 8,
    initialExpandLevel: -1,
    ...window.markmap.deriveOptions({ color: palette, colorFreezeLevel: 2 }),
  };
  if (!balanced) {
    syncDocMapSvgSizeAttributes({ svg: { node: () => svg } });
    const created: unknown = window.markmap.Markmap.create(svg, options, root);
    docMapMarkmapInstance = isMarkmapInstance(created) ? created : null;
    requestAnimationFrame(() => requestAnimationFrame(() => markDocMapCanvasSelection(svg)));
    return true;
  }
  // Render the full tree, then reflect half of it into a two-sided mind map.
  // Markmap re-runs renderData on its own (a debounced ResizeObserver, highlight,
  // refresh hook), each time resetting to a one-sided layout — so we re-apply the
  // mirror after every render, not just the first one.
  syncDocMapSvgSizeAttributes({ svg: { node: () => svg } });
  const created: unknown = window.markmap.Markmap.create(svg, options);
  if (!isMarkmapInstance(created)) return false;
  const inst = created;
  docMapMarkmapInstance = inst;
  const baseRenderData = inst.renderData.bind(inst);
  let renderToken = 0;
  inst.renderData = async (origin) => {
    const token = ++renderToken;
    await baseRenderData(origin);
    // renderData resolves before Markmap's zero-duration transitions flush; wait
    // two frames so the mirror's positions are not overwritten afterwards.
    await new Promise<DOMHighResTimeStamp>((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    // Only the latest render mirrors, so an overlapping re-render can't double it.
    if (docMapMarkmapInstance === inst && token === renderToken) {
      mirrorMarkmapBalanced(inst);
      docMapBalancedPending = false;
      markDocMapCanvasSelection(svg);
    }
  };
  // Mark the balanced layout as not-yet-centered so fit()/print wait for the
  // mirror + center pass. setData resolves only after the first mirror, because
  // the wrapped renderData above awaits it.
  docMapBalancedPending = true;
  docMapBalancedReadyPromise = inst.setData(root).catch(() => {});
  return true;
}

// The DocMap second window's view (§3.1, shape (V)): the same map, the same
// transform and the same Markmap the main window draws, painted once with no
// interaction and no write surface. The main window's own renderer cannot be
// reused for it — renderDocMap() writes the main tree (#docmap-tree), owns the
// one Markmap instance and the one zoom mode, so a second caller would repaint
// the main map underneath the view.
//
// The view is a snapshot: it reads the map that is on the desk when the second
// window opens and never re-reads it. It carries no [data-action], no control
// and no element id, so the desk-wide action delegate and the write-lease
// freeze both leave it alone. The balanced (two-sided) layout still applies —
// that is a property of the map, not of the interaction — so the view runs the
// module's own mirror pass and reads the same shape as the main window.
function renderDocMapReadOnly(container: HTMLElement | null | undefined): Promise<boolean> {
  if (!container) return Promise.resolve(false);
  const map = currentDocMap;
  if (!map) {
    // The idle note without the main window's buttons: a view that offers
    // Reader is an action surface, and this window has none.
    const note = document.createElement("div");
    note.dataset.docmapState = "idle";
    container.append(note);
    if (typeof paintDeskIsland === "function") {
      paintDeskIsland("projectDiskEmpty", note, {
        message: String(typeof tr === "function" ? tr("docmap_empty") : ""),
        className: "empty-folder-note docmap-empty-note",
      });
    } else {
      note.className = "empty-folder-note docmap-empty-note";
      note.textContent = typeof tr === "function" ? tr("docmap_empty") : "";
    }
    return Promise.resolve(false);
  }
  const balanced = docMapLayoutFor(map) === "balanced";
  const zone = document.createElement("div");
  zone.className = "docmap-drop-zone";
  const tree = document.createElement("div");
  tree.className = "docmap-tree window-frame-scroller";
  const frame = document.createElement("div");
  frame.className = "docmap-markmap-frame";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "docmap-markmap-svg");
  svg.setAttribute("aria-label", String(map.central?.title || map.title || ""));
  // A snapshot, not a canvas: the pointer never reaches the drawing, so
  // Markmap's fold circles and the node pick are the main window's alone.
  svg.style.pointerEvents = "none";
  frame.append(svg);
  tree.append(frame);
  zone.append(tree);
  container.append(zone);
  return ensureDocMapMarkmap().then((loaded) => {
    if (!loaded || !window.markmap?.Transformer || !window.markmap?.Markmap) return false;
    const { root } = new window.markmap.Transformer().transform(docMapMarkdownForMarkmap(map));
    const instance: unknown = window.markmap.Markmap.create(svg, {
      // Balanced fits itself after mirroring, exactly as the main window's
      // renderer does; let Markmap fit the others.
      autoFit: !balanced,
      duration: 0,
      fitRatio: 0.94,
      maxInitialScale: 1.25,
      maxWidth: 280,
      spacingHorizontal: 84,
      spacingVertical: 8,
      initialExpandLevel: -1,
      pan: false,
      zoom: false,
      ...window.markmap.deriveOptions({ color: docMapPalette(), colorFreezeLevel: 2 }),
    }, root);
    if (balanced && isMarkmapInstance(instance)) {
      requestAnimationFrame(() => requestAnimationFrame(() => mirrorMarkmapBalanced(instance)));
    }
    return true;
  });
}

// --- Picking a branch ------------------------------------------------------
//
// The canvas is Markmap's drawing of the map's Markdown, and Markmap only
// folds: its circle toggles a branch and its words did nothing. So every node
// command (Make Question Sheet, Draft Outline, the ask bar's focus) quietly
// acted on the root. Clicking a branch's words now picks it; the circle still
// folds it. The Markdown carries no ids, so the words are matched back to the
// map's own node by title, preferring a node at the same depth.

function docMapPlainLabel(value: string | null | undefined): string {
  return String(value || "").replace(/\s+/g, "").toLowerCase();
}

function docMapNodeForCanvasLabel(label: string | null, depth: number): DocMapNode | null {
  const text = docMapPlainLabel(label);
  if (!text || depth === 0) return null;
  // Assigned inside the forEach below, which control flow does not follow.
  let best = null as { node: DocMapNode; score: number; length: number; } | null;
  flattenDocMapNodes().forEach((node) => {
    const title = docMapPlainLabel(node.title);
    if (!title || !(text === title || text.startsWith(title) || title.startsWith(text))) return;
    const sameDepth = (depth === 1) === (node.kind === "branch");
    const score = (text === title ? 2 : 1) + (sameDepth ? 1 : 0);
    if (!best || score > best.score || (score === best.score && title.length > best.length)) {
      best = { node, score, length: title.length };
    }
  });
  return best?.node || null;
}

function pickedDocMapNode(): DocMapNode | null {
  if (!currentDocMap || currentDocMap.kind === "videoDocMap") return null;
  if (!selectedDocMapNodeId || selectedDocMapNodeId === "central") return null;
  return flattenDocMapNodes().find((node) => node.id === selectedDocMapNodeId) || null;
}

function markDocMapCanvasSelection(svg: Element | null | undefined = docMapTreeEl?.querySelector(".docmap-markmap-svg")): void {
  if (!svg) return;
  const picked = pickedDocMapNode();
  svg.querySelectorAll<MarkmapNodeElement>("g.markmap-node").forEach((group) => {
    const depth = group.__data__?.state?.depth ?? -1;
    const isPicked = !!picked && docMapNodeForCanvasLabel(group.textContent, depth)?.id === picked.id;
    group.classList.toggle("is-docmap-picked", isPicked);
  });
}

function pickDocMapCanvasNode(event: MouseEvent): void {
  // A click on the canvas always lands on an element of the SVG.
  if (!(event.target instanceof Element)) return;
  if (event.target.closest("circle")) return;
  const group = event.target.closest<MarkmapNodeElement>("g.markmap-node");
  const node = group ? docMapNodeForCanvasLabel(group.textContent, group.__data__?.state?.depth ?? -1) : null;
  assignSelectedDocMapNodeId( node?.id || "central");
  markDocMapCanvasSelection(event.currentTarget instanceof Element ? event.currentTarget : null);
  renderDocMapNodeStrip();
  if (typeof refreshAskBar === "function") refreshAskBar("docMap");
}

function fitDocMapCanvasToView() {
  // Don't fit a half-built balanced map: the mirror + center pass updates the
  // bbox and runs its own fit() when it finishes.
  if (docMapLayoutFor() === "balanced" && docMapBalancedPending) return;
  const r = docMapMarkmapInstance?.state?.rect;
  if (!docMapMarkmapInstance || !r || r.x2 <= r.x1 || r.y2 <= r.y1) return;
  docMapZoomMode = "fit";
  syncDocMapSvgSizeAttributes(docMapMarkmapInstance);
  docMapMarkmapInstance.fit();
}

function restoreDocMapCanvasView() {
  if (renderDocMapMarkmap()) {
    queueDocMapFitToView(8, { focusCompact: true });
  }
}

function syncDocMapZoomDom() {
  const win = document.querySelector<HTMLElement>('[data-window="docMap"]');
  if (!win) return;
  win.dataset.docmapZoom = docMapZoomMode || "fit";
  const host = docMapTreeEl || win.querySelector<HTMLElement>(".docmap-canvas, #docmap-tree");

  if (host) host.dataset.docmapZoom = docMapZoomMode || "fit";
}

function docMapVisualFailedMarkup() {
  return `<div class="empty-folder-note"${docMapMarkmapLoadFailed ? ' data-failed="1"' : ""}>${escapeHtml(tr(docMapMarkmapLoadFailed ? "docmap_visual_failed" : "docmap_mapping"))}</div>`;
}

function zoomDocMapIn() {
  docMapMarkmapInstance?.rescale(1.15);
  docMapZoomMode = "manual";
  syncDocMapZoomDom();
}

function zoomDocMapOut() {
  docMapMarkmapInstance?.rescale(1 / 1.15);
  docMapZoomMode = "manual";
  syncDocMapZoomDom();
}

// Handoff verbs act on a generated map. With none, they stay grey and Balloon
// Help says why — same pattern as Searcher / Find File, instead of a status
// scold after the click.
function syncDocMapHandoffActions({ hasMap = false } = {}) {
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
  ([
    [docMapSendQuestionButton, needsMap],
    [docMapAskHkrrButton, needsMap],
    [docMapInsertOutlineButton, needsMap],
    [docMapSaveButton, "balloon_docmap_save_disabled"],
    [docMapPrintPdfButton, needsMap],
  ] satisfies [HTMLElement | null | undefined, string][]).forEach((entry) => {
    const [button, key] = entry;
    if (!button) return;
    button.dataset.balloonHelpDisabled = key;
  });
}

function syncDocMapEmptyMarker(hasMap: boolean = false): void {
  const win = typeof window.AISystem6WindowManager?.getWindow === "function"
    ? AISystem6WindowManager.getWindow("docMap")
    : document.querySelector('[data-window="docMap"]');
  if (!win) return;
  // Goal #2: empty / pending DocMap marks data-empty so narrow CSS can calm
  // grey toolbar chrome and keep the idle note readable.
  if (hasMap) win.removeAttribute("data-empty");
  else win.setAttribute("data-empty", "");
}

type MakeDocMapOptions = { readiness?: DocMapReadiness | null; pendingTabId?: string; rangeMode?: string; minSelectionChars?: number; minDocumentChars?: number; };

async function makeDocMapFromCurrentSource(preferredContext: DocMapPreferredContext | null = null, options: MakeDocMapOptions = {}): Promise<boolean> {
  const readiness = options.readiness || resolveDocMapReadiness(preferredContext, options);
  const source = readiness?.source;
  if (!readiness || !source?.text) {
    setStatus(tr("docmap_no_text"));
    window.AISystem6WindowManager.openWindow("docMap");
    renderDocMap();
    return false;
  }
  if (!readiness.ready) {
    const message = tr("docmap_too_short");
    setDocMapSourceStatus(source, message);
    return false;
  }

  const handoffMessage = docMapHandoffStatus(readiness);
  if (!beginLongTask("docmap", handoffMessage)) return false;
  setDocMapSourceStatus(source, handoffMessage);
  const pendingTabId = beginPendingDocMap(source, options.pendingTabId || "");
  let map: DocMap | null = null;
  let statusMessage = tr("docmap_ready");
  try {
    if (source.kind === "videoTranscript" || source.scope === "videoTranscript") {
      await window.AISystem6LazyLoader.ensureVideoDocMapModule();
      const videoMap = await window.AISystem6VideoDocMap?.buildVideoDocMapWithModel?.(source);
      // The video builder's result arrives untyped; anything that is not a map
      // fails here, as reading its fields below used to.
      if (!isDocMapLike(videoMap)) throw new TypeError("docmap_video_builder_returned_no_map");
      map = videoMap;
      if (map.sourceMeta?.sourceId) temporaryVideoDocMaps.set(map.sourceMeta.sourceId, structuredClone(map));
    } else {
      map = await buildDocMapWithModel(source);
    }
  } catch (error) {
    if (isAbortError(error)) {
      setDocMapSourceStatus(source, tr("stopped"));
      failPendingDocMap(pendingTabId, source, tr("stopped"));
      endLongTask("docmap");
      return false;
    }
    console.warn("DocMap model pass failed", error);
    const message = docMapModelFailureStatus(error);
    markActiveLongTaskFailed(message);
    setDocMapSourceStatus(source, message);
    setStatus(message);
    endLongTask("docmap");
    failPendingDocMap(pendingTabId, source, message);
    return false;
  }
  const project = getActiveProject();
  if (project && map.kind !== "videoDocMap") {
    project.updatedAt = new Date().toISOString();
    window.AISystem6DeskState.saveDeskState();
  }
  endLongTask("docmap");
  if (map.kind !== "videoDocMap") await ensureDocMapMarkmap();
  setDocMapSourceStatus(source, tr("docmap_handoff_complete", docMapRangeLabel(source.rangeMode)));
  showDocMap(map, { statusMessage, tabId: pendingTabId });
  // Say whether a map was actually drawn. The caller that reports a run — the
  // application registry's map intent — used to answer "ok" whatever happened
  // here, so a request that never reached a model still wrote a receipt saying
  // the run completed.
  return true;
}


async function sendDocMapNodeToQuestionSheet() {
  const node = selectedDocMapNode();
  if (!node) {
    setStatus(tr("docmap_no_node_selected"));
    return;
  }
  const activeProject = typeof window.ensureTeachTextSurfaceProject === "function" ? window.ensureTeachTextSurfaceProject() : getActiveProject();
  if (!activeProject) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }
  const targetProjectId = activeProject.id || null;

  if (!beginLongTask("docmap-question-sheet", tr("docmap_rewriting_question_sheet"))) return;
  let sent = false;
  try {
    const rewritten = await rewriteDocMapNodeAsQuestionSheet(node);
    if (!rewritten) {
      setStatus(tr("docmap_model_failed", tr("model_response_had_no_usable_content")));
      return;
    }
    const nextQuestionSheet = rewritten.trim();
    if (!nextQuestionSheet) {
      setStatus(tr("docmap_model_failed", tr("model_response_had_no_usable_content")));
      return;
    }

    questionSheetBodyInput.value = nextQuestionSheet;
    activeProject.questionSheet = nextQuestionSheet;
    activeProject.updatedAt = new Date().toISOString();
    window.AISystem6WritingFlow?.savePipelineData?.();
    window.AISystem6WritingFlow?.renderPipeline?.();
    window.AISystem6WritingFlow?.refreshTeachTextSurfacePreview?.("questionSheet");

    await window.AISystem6WindowManager.openWindow("questionSheet");

    requestAnimationFrame(() => {
      const currentProject = getActiveProject();
      const shouldRestore = !targetProjectId || (currentProject && currentProject.id === targetProjectId);
      const finalValue = shouldRestore
        ? currentProject?.questionSheet?.trim() || nextQuestionSheet
        : nextQuestionSheet;

      if (questionSheetBodyInput.value !== finalValue) {
        questionSheetBodyInput.value = finalValue;
      }
      window.AISystem6WritingFlow?.refreshTeachTextSurfacePreview?.("questionSheet");
      requestAnimationFrame(() => {
        questionSheetBodyInput.focus();
      });
    });
    sent = true;
    setStatus(tr("docmap_sent_questions"));
  } catch (error) {
    if (!isAbortError(error)) {
      console.error("DocMap question sheet rewrite failed", error);
      setStatus(tr("docmap_model_failed", friendlyErrorDetail(error)));
    }
  } finally {
    if (!endLongTask("docmap-question-sheet") && !sent) setStatus(tr("docmap_model_failed", tr("rewrite_did_not_complete_please_retry")));
  }
}

async function insertDocMapNodeAsOutline() {
  if (currentDocMap?.kind === "videoDocMap") {
    setStatus(tr("video_docmap_is_source_analysis_send"));
    return;
  }
  const node = selectedDocMapNode();
  if (!node) {
    setStatus(tr("docmap_no_node_selected"));
    return;
  }
  const result = await showSystemModal(tr("replace_outline_confirm"), "confirm");
  if (result !== "yes") return;

  const outlineMarkdown = docMapOutlineMarkdownFromNode(node);
  const sections = extractOutlineSections(outlineMarkdown || node.title);
  const project = getActiveProject();
  if (project) {
    window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, outlineMarkdown || serializeOutlineSections(sections));
    window.syncDraftsFromProjectOutline(project);
    syncDraftDomFromProject(project);
    window.syncLinkedTeachTextFromProject(project);
    project.updatedAt = new Date().toISOString();
  } else {
    outlineContentEl.value = outlineMarkdown || serializeOutlineSections(sections);
  }
  window.AISystem6WritingFlow?.renderPipeline?.();
  // [lane-honesty] Don't claim the outline replacement landed unless the
  // save actually did — saveDeskState can refuse (write lease held
  // elsewhere, desk not writable).
  const saved = await window.AISystem6DeskState.saveDeskState();
  window.AISystem6WindowManager.openWindow("outline");
  setStatus(saved ? tr("docmap_inserted_outline") : tr("docmap_inserted_outline_unsaved"));
}

async function saveCurrentDocMap() {
  if (!currentDocMap) return;
  captureActiveDocMapTabState();
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }
  const folder = ensureFolder("DocMaps", null);
  const name = nextAvailableProjectFileName(`DocMap - ${currentDocMap.title}.md`, activeProjectId);
  const now = new Date().toISOString();
  const markdown = currentDocMap.kind === "videoDocMap"
    ? formatDocMapMarkdown(currentDocMap)
    : docMapMarkdownForMarkmap(currentDocMap);
  const savedMap = currentDocMap.kind === "videoDocMap" ? structuredClone(currentDocMap) : restoreDocMapFromMarkdown(markdown, {
    label: name,
    scope: "documents",
    meta: {
      savedFromDocMapId: currentDocMap.id || "",
      savedAt: now,
    },
    allowGeneric: true,
  }) || structuredClone(currentDocMap);
  if (savedMap.kind !== "videoDocMap") savedMap.layout = docMapLayoutFor(currentDocMap);
  Object.assign(savedMap, {
    status: "saved",
    savedAt: now,
    sourceLabel: name,
    sourceScope: currentDocMap.sourceScope || savedMap.sourceScope,
    sourceMeta: {
      ...(currentDocMap.sourceMeta || {}),
      savedFromDocMapId: currentDocMap.id || "",
      savedAt: now,
    },
  });
  chatFiles.unshift({
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    type: "text",
    name,
    folderId: folder.id,
    body: markdown,
    docMap: savedMap,
    source: "DocMap",
    durable: true,
    createdAt: now,
    updatedAt: now,
  });
  currentDocMap.status = "saved";
  if (currentDocMap.kind === "videoDocMap" && currentDocMap.sourceMeta?.sourceId) {
    temporaryVideoDocMaps.set(currentDocMap.sourceMeta.sourceId, structuredClone(currentDocMap));
  }
  const tab = activeDocMapTab();
  if (tab) {
    tab.title = currentDocMap.title || tab.title;
    tab.state = { ...(tab.state || {}), map: structuredClone(currentDocMap), selectedNodeId: selectedDocMapNodeId || "central" };
  }
  assignSelectedFolderId( String(folder.id || ""));
  renderDocuments();
  renderDocMap();
  // [lane-honesty] The DocMap file above is only in memory until the desk
  // save actually lands - don't claim "saved" over a refused write.
  const saved = await window.AISystem6DeskState.saveDeskState();
  setStatus(saved ? tr("docmap_saved_file", name) : tr("docmap_saved_file_unsaved", name));
}

function docMapPrintTitle(map: DocMap | null | undefined = currentDocMap): string {
  return `DocMap - ${map?.title || tr("untitled")}`.trim();
}

function docMapPrintRootVariables() {
  const styles = getComputedStyle(document.documentElement);
  const variables = ["--paper", "--ink", "--text-font", "--system-readable-min"]
    .map((name) => `${name}: ${styles.getPropertyValue(name).trim()};`)
    .join(" ");
  return `:root { ${variables} }`;
}

function docMapPrintMarkmapCss() {
  const selectors = [
    ".docmap-tree",
    ".docmap-markmap-frame",
    ".docmap-markmap-svg",
    ".markmap-node",
    ".markmap-link",
    ".docmap-balanced-center",
    ".docmap-balanced-center-box",
    ".docmap-mm-balanced-root",
    "foreignObject",
  ];
  const styleRuleType = window.CSSRule?.STYLE_RULE || 1;
  const rules: string[] = [];
  Array.from(document.styleSheets || []).forEach((sheet) => {
    let cssRules: CSSRule[] = [];
    try {
      cssRules = Array.from(sheet.cssRules || []);
    } catch {
      return;
    }
    cssRules.forEach((rule) => {
      if (rule.type !== styleRuleType) return;
      const cssText = rule.cssText || "";
      if (selectors.some((selector) => cssText.includes(selector))) rules.push(cssText);
    });
  });
  return [docMapPrintRootVariables(), ...rules].join("\n");
}

type DocMapViewBox = { x: number; y: number; width: number; height: number; };

function docMapSvgFallbackViewportBox(svg: SVGSVGElement | null | undefined): DocMapViewBox {
  const viewBox = svg?.viewBox?.baseVal;
  if (viewBox && viewBox.width > 0 && viewBox.height > 0) return viewBox;
  const rect = svg?.getBoundingClientRect?.();
  if (rect && rect.width > 0 && rect.height > 0) {
    return { x: 0, y: 0, width: rect.width, height: rect.height };
  }
  return { x: 0, y: 0, width: 1024, height: 768 };
}

function docMapSvgPointFromScreen(svg: SVGSVGElement | null | undefined, x: number, y: number, inverseMatrix: DOMMatrix | null): DOMPoint | null {
  if (!svg || !inverseMatrix) return null;
  if (typeof DOMPoint === "function") {
    return new DOMPoint(x, y).matrixTransform(inverseMatrix);
  }
  const point = svg.createSVGPoint?.();
  if (!point) return null;
  point.x = x;
  point.y = y;
  return point.matrixTransform(inverseMatrix);
}

function docMapSvgScreenRectToUserBox(svg: SVGSVGElement | null | undefined, rect: DOMRect | null | undefined, inverseMatrix: DOMMatrix | null): DocMapViewBox | null {
  if (!rect || rect.width <= 0 || rect.height <= 0) return null;
  const points = [
    docMapSvgPointFromScreen(svg, rect.left, rect.top, inverseMatrix),
    docMapSvgPointFromScreen(svg, rect.right, rect.top, inverseMatrix),
    docMapSvgPointFromScreen(svg, rect.right, rect.bottom, inverseMatrix),
    docMapSvgPointFromScreen(svg, rect.left, rect.bottom, inverseMatrix),
  ].filter((point): point is DOMPoint => Boolean(point));
  if (points.length < 4) return null;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    x,
    y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y,
  };
}

function docMapPrintPageMetrics(layout: string = docMapLayoutFor()) {
  const balanced = layout === "balanced";
  return balanced
    ? {
      page: "A4 landscape",
      widthMm: 297,
      heightMm: 210,
      sheetHeightMm: 209,
      aspect: 297 / 210,
      previewWidth: 1123,
      previewHeight: 794,
      popupWidth: 1120,
      popupHeight: 860,
    }
    : {
      page: "A4 portrait",
      widthMm: 210,
      heightMm: 297,
      sheetHeightMm: 296,
      aspect: 210 / 296,
      previewWidth: 794,
      previewHeight: 1123,
      popupWidth: 860,
      popupHeight: 1120,
    };
}

function docMapSvgVisibleElementBox(svg: SVGSVGElement, layout: string = docMapLayoutFor()): DocMapViewBox | null {
  let inverseMatrix: DOMMatrix | null = null;
  try {
    inverseMatrix = svg?.getScreenCTM?.()?.inverse?.() || null;
  } catch {
    inverseMatrix = null;
  }
  if (!inverseMatrix) return null;
  const contentBoxes = Array.from(svg.querySelectorAll(".markmap-node, .docmap-balanced-center-box, text, foreignObject, circle"))
    .map((el) => docMapSvgScreenRectToUserBox(svg, el.getBoundingClientRect?.(), inverseMatrix))
    .filter((box): box is DocMapViewBox => !!box && box.width > 0 && box.height > 0);
  if (!contentBoxes.length) return null;
  const left = Math.min(...contentBoxes.map((box) => box.x));
  const top = Math.min(...contentBoxes.map((box) => box.y));
  const right = Math.max(...contentBoxes.map((box) => box.x + box.width));
  const bottom = Math.max(...contentBoxes.map((box) => box.y + box.height));
  const base = Math.max(1, Math.min(right - left, bottom - top));
  const balancedLayout = layout === "balanced";
  const leftPad = balancedLayout ? Math.max(48, base * 0.05) : Math.max(8, base * 0.01);
  const rightPad = balancedLayout ? Math.max(48, base * 0.05) : Math.max(72, base * 0.075);
  const verticalPad = Math.max(24, base * 0.025);
  const paddedLeft = left - leftPad;
  const paddedRight = right + rightPad;
  const paddedTop = top - verticalPad;
  const paddedBottom = bottom + verticalPad;
  const contentWidth = paddedRight - paddedLeft;
  const contentHeight = paddedBottom - paddedTop;
  const pageAspect = docMapPrintPageMetrics(layout).aspect;
  const width = Math.max(contentWidth, contentHeight * pageAspect);
  const height = Math.max(contentHeight, width / pageAspect);
  const contentCenterY = (paddedTop + paddedBottom) / 2;
  const centerBox = balancedLayout
    ? docMapSvgScreenRectToUserBox(svg, svg.querySelector(".docmap-balanced-center-box")?.getBoundingClientRect?.(), inverseMatrix)
    : null;
  const balancedCenterX = centerBox && centerBox.width > 0
    ? centerBox.x + centerBox.width / 2
    : (left + right) / 2;
  const x = balancedLayout
    ? balancedCenterX - width / 2
    : paddedLeft;
  const y = contentCenterY - height / 2;
  return {
    x,
    y,
    width,
    height,
  };
}

function prepareDocMapSvgForPrint() {
  if (!docMapMarkmapInstance) return Promise.resolve();
  // For balanced maps, wait until the mirror + center pass has run so the clone
  // captures the two-sided layout and a centered anchor, not the raw render.
  const ready = docMapLayoutFor() === "balanced" && docMapBalancedReadyPromise
    ? docMapBalancedReadyPromise
    : Promise.resolve();
  return ready.then(() => {
    docMapMarkmapInstance?.fit();
    return new Promise<DOMHighResTimeStamp>((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

function cloneDocMapSvgForPrint(map: DocMap | null | undefined = currentDocMap): string {
  const svg = docMapTreeEl?.querySelector<SVGSVGElement>(".docmap-markmap-svg");
  if (!svg) return "";
  const layout = docMapLayoutFor(map);
  const viewport = docMapSvgVisibleElementBox(svg, layout) || docMapSvgFallbackViewportBox(svg);
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.removeAttribute("style");
  clone.setAttribute("role", "img");
  clone.setAttribute("aria-label", docMapPrintTitle());
  clone.setAttribute("width", "100%");
  clone.setAttribute("height", "100%");
  clone.setAttribute("preserveAspectRatio", layout === "balanced" ? "xMidYMid meet" : "xMinYMid meet");
  clone.setAttribute("viewBox", `${viewport.x} ${viewport.y} ${viewport.width} ${viewport.height}`);
  return clone.outerHTML;
}

function buildDocMapPrintHtml(map: DocMap = currentDocMap!): string {
  const title = docMapPrintTitle(map);
  const svgHtml = cloneDocMapSvgForPrint(map);
  const markmapCss = docMapPrintMarkmapCss();
  // The print page copies DocMap's rules out of the live sheets; Liquid
  // Glass's select body[data-theme="liquid-glass"], and the class stays for
  // anything that still reads it.
  const bodyClass = getCurrentTheme() === "liquid-glass" ? "use-liquid-glass" : "";
  const markdownFallback = escapeHtml(formatDocMapMarkdown(map || {}));
  const lang = currentLanguage === "zh" ? "zh-Hans" : "en";
  const layout = docMapLayoutFor(map);
  const printMetrics = docMapPrintPageMetrics(layout);
  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: ${printMetrics.page}; margin: 0; }
    :root {
      color: #111;
      background: #fff;
      font-family: ${currentLanguage === "zh" ? '"Songti SC", "SimSun", "STSong", serif' : 'Georgia, "Times New Roman", serif'};
      font-size: 10pt;
      line-height: 1.35;
    }
    ${markmapCss}
    html, body { width: ${printMetrics.widthMm}mm; height: ${printMetrics.heightMm}mm; }
    body { display: grid; place-items: center; margin: 0; background: #fff; color: #111; overflow: hidden; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    main { box-sizing: border-box; width: ${printMetrics.widthMm}mm; height: ${printMetrics.sheetHeightMm}mm; padding: 0; overflow: hidden; break-inside: avoid; page-break-inside: avoid; background: #fff; }
    .docmap-print-tree { box-sizing: border-box; width: 100%; height: 100%; overflow: hidden; border: 0; scrollbar-gutter: auto; background: #fff; }
    .docmap-print-tree .docmap-markmap-frame { width: 100%; height: 100%; min-height: 0; background: #fff; }
    .docmap-print-tree .docmap-markmap-svg { width: 100%; height: 100%; min-height: 0; background: #fff; }
    .docmap-print-tree .docmap-balanced-center-box { fill: #fff; stroke: #111; stroke-width: 2px; }
    .docmap-print-tree .docmap-mm-balanced-root > circle,
    .docmap-print-tree .docmap-mm-balanced-root > line { opacity: 0; pointer-events: none; }
    .docmap-print-tree .docmap-markmap-svg .markmap-foreign,
    .docmap-print-tree .docmap-markmap-svg foreignObject { overflow: visible; }
    pre { white-space: pre-wrap; font-family: Menlo, Monaco, Consolas, monospace; font-size: 8.5pt; }
    @media screen {
      html, body { width: auto; height: auto; }
      body { display: block; padding: 24px; background: #d8d8d8; }
      main { width: ${printMetrics.previewWidth}px; max-width: calc(100vw - 48px); height: ${printMetrics.previewHeight}px; max-height: none; margin: 0 auto; background: #fff; box-shadow: 0 2px 18px rgba(0,0,0,0.24); box-sizing: border-box; }
    }
  </style>
</head>
<body class="${bodyClass}"${bodyClass ? ' data-theme="liquid-glass"' : ""} data-docmap-layout="${layout}">
  <main aria-label="${escapeHtml(title)}">
    <section class="docmap-tree docmap-print-tree">
      <div class="docmap-markmap-frame">${svgHtml || `<pre>${markdownFallback}</pre>`}</div>
    </section>
  </main>
</body>
</html>`;
}

async function printCurrentDocMapPdf() {
  if (!currentDocMap) return;
  await prepareDocMapSvgForPrint();
  const printMetrics = docMapPrintPageMetrics(docMapLayoutFor(currentDocMap));
  const printWindow = window.open("", "_blank", `width=${printMetrics.popupWidth},height=${printMetrics.popupHeight}`);
  if (!printWindow) {
    setStatus(tr("docmap_pdf_blocked"));
    return;
  }
  printWindow.document.open();
  printWindow.document.write(buildDocMapPrintHtml(currentDocMap));
  printWindow.document.close();
  setStatus(tr("docmap_pdf_printing", currentDocMap.title || tr("docmap")));
  setTimeout(() => {
    try {
      printWindow.focus();
      printWindow.print();
    } catch {
      setStatus(tr("docmap_pdf_blocked"));
    }
  }, 120);
}

function openSavedDocMapFile(file: DocMapFile | null | undefined): boolean {
  if (!file) return false;
  captureActiveDocMapTabState();
  const restoredMap = file.docMap || restoreDocMapFromMarkdown(file.body || "", {
    label: file.name || tr("docmap"),
    scope: "documents",
    meta: { fileId: file.id },
    allowGeneric: /^DocMap\b/i.test(file.name || ""),
  });
  if (!restoredMap) return false;
  if (!file.docMap) {
    file.docMap = structuredClone(restoredMap);
    file.updatedAt = new Date().toISOString();
    markDeskDirty("chatFiles", file.id);
    window.AISystem6DeskState.saveDeskState();
  }
  const map = structuredClone(restoredMap);
  if (map.kind !== "videoDocMap") map.layout = docMapLayoutFor(map);
  map.status = "saved";
  map.sourceLabel = map.sourceLabel || file.name || tr("docmap");
  const origin = map.kind === "videoDocMap" && map.sourceMeta?.fileName
    ? {
      app: "reader",
      scope: "videoTranscript",
      fileName: map.sourceMeta.fileName,
      title: map.sourceLabel || file.name || map.title || tr("docmap"),
    }
    : { app: "teachText", scope: "documents", documentId: file.id, title: file.name || map.title || tr("docmap") };
  const tab = typeof upsertDocumentTab === "function" ? upsertDocumentTab("docMap", "docmap", {
    title: file.name || map.title || tr("docmap"),
    backing: { type: "projectText", id: file.id },
    state: {
      map: structuredClone(map),
      selectedNodeId: "central",
      origin,
    },
  }) : null;
  if (tab && typeof setActiveDocumentTab === "function") setActiveDocumentTab("docMap", tab.id);
  assignCurrentDocMap( map);
  assignSelectedChatFileId( file.id);
  assignSelectedDocMapNodeId( "central");
  renderDocMapTabs();
  renderDocMap();
  window.AISystem6WindowManager.openWindow("docMap");
  setStatus(tr("docmap_reopened", file.name || tr("docmap")));
  return true;
}

async function askDocMapQuestion(event?: Event | null): Promise<void> {
  event?.preventDefault();
  const question = (docMapQuestionInput?.value || "").trim();
  if (!question) return;
  if (!currentDocMap) {
    setStatus(tr("docmap_no_text"));
    return;
  }

  const node = selectedDocMapNode();
  const zh=currentLanguage==="zh";
  const prompt = [
    resolveWritingRoutePrompt("other-apps.docmap-source-question", zh ? "zh" : "en"),
    typeof sideAskAnswerStyleInstruction === "function" ? sideAskAnswerStyleInstruction() : (zh ? "回答要短、自然，不要写审稿报告。" : "Be brief and natural; do not write a review report."),
    typeof ragGroundingInstruction === "function" ? ragGroundingInstruction(zh ? "DocMap" : "The DocMap") : (zh ? "DocMap 是主要依据，不是回答边界；请区分原文、推断和需要核对的部分。" : "The DocMap is primary grounding, not the answer boundary; distinguish source text, inference, and points to check."),
    "",
    `${zh?"用户问题":"Question"}:\n${question}`,
    "",
    node ? [
      zh?"当前聚焦节点:":"Focused node:",
      `${zh?"标题":"Title"}: ${node.title}`,
      node.summary ? `${zh?"摘要":"Summary"}: ${node.summary}` : "",
      node.quote ? `${zh?"原文摘录":"Source quote"}: ${node.quote}` : "",
    ].filter(Boolean).join("\n") : "",
    "",
    `${zh?"来源文件":"Source"}:\n${currentDocMap.sourceLabel || tr("docmap_no_source")}`,
    zh?"整张 DocMap（按预算裁剪）:":"Full Map (budget-clipped):",
    clipContextContent(formatDocMapMarkdown(currentDocMap), 9000),
  ].filter(Boolean).join("\n");

  const paired = await arrangeDocMapAssistantSplit();
  if (!paired) return;
  docMapQuestionInput.value = "";
  markAskBarSent("docMap");
  setStatus(tr("docmap_question_sent"));
  await submitUserText(prompt, { displayText: `${tr("docmap")}: ${question}`, skipContext: true, taskKind: "docmap-question" });
}

function docMapHkrrTheoryReviewPrompt(map: DocMap | null | undefined = currentDocMap): string {
  const zh = currentLanguage === "zh";
  const focusedNode = selectedDocMapNode();
  const focusedBranch = focusedNode ? docMapNodeSubtreeMarkdown(focusedNode, map) : "";
  const mapMarkdown = formatDocMapMarkdown(map);
  if (zh) {
    return [
      "用 HKRR 理论审视这张 DocMap。HKRR 指 Happiness（快乐/发现感）、Knowledge（知识/信息增量）、Resonance（共鸣/人的感受）、Rhythm（节奏/爆点与呼吸）。",
      "请判断这张图作为写作结构是否好看、有料、有共鸣、读得下去。不要事实核查，不要来源引用，不要重写整张图，不要打分，不要排名，不要追求爆款。",
      "返回 Markdown。请用简短报告，不要输出长表格。",
      "固定输出这些小节：",
      "1. 总判断：用 2-3 句话说明这张图目前最成立和最不成立的地方。",
      "2. HKRR 观察：分别写 Happiness / Knowledge / Resonance / Rhythm，每项最多 2 条，必须指向具体节点或分支。",
      "3. 结构风险：指出重复、断裂、概念空转、缺少例子/证据/场景、缺少回扣的地方；没有就写“暂未发现明显问题”。",
      "4. 先改这 3 个节点：列 3 条，每条包含节点名、为什么先改、一个可执行改法。",
      "方向要写创作动作，例如补一个反直觉切入、增加具体画面、把知识点消化成一句人话、补一个情绪落点、增加停顿或短句断行。",
      "不要把 HKRR 解释成事实准确性检查；不要把它变成营销建议。",
      "",
      `DocMap 标题：${map?.title || tr("docmap")}`,
      `来源文件：${map?.sourceLabel || tr("docmap_no_source")}`,
      focusedBranch ? `当前聚焦分支：\n${clipContextContent(focusedBranch, 2200)}` : "",
      "",
      `DocMap：\n${clipContextContent(mapMarkdown, 7000)}`,
    ].filter(Boolean).join("\n");
  }
  return [
    "Review this DocMap with HKRR theory. HKRR means Happiness (delight/discovery), Knowledge (information gain), Resonance (human feeling), and Rhythm (beats, turns, and breathing room).",
    "Judge whether this map can support writing that is interesting, substantive, resonant, and readable. Do not fact-check, cite sources, rewrite the whole map, score, rank, or chase virality.",
    "Return Markdown as a short report, not a long table.",
    "Use these fixed sections:",
    "1. Overall judgment: 2-3 sentences on what works and what does not.",
    "2. HKRR observations: Happiness / Knowledge / Resonance / Rhythm, at most 2 notes each, each tied to concrete nodes or branches.",
    "3. Structural risks: repetition, breaks, abstract nodes without examples/evidence/scenes, or missing callbacks. If none, say so.",
    "4. Fix these 3 nodes first: node name, why, and one actionable revision move.",
    "Directions must be creative moves: add a counterintuitive hook, add a concrete image, digest a knowledge point into plain language, add an emotional landing, or create breathing room with short sentences.",
    "Do not treat HKRR as fact-checking or marketing advice.",
    "",
    `DocMap title: ${map?.title || tr("docmap")}`,
    `Source file: ${map?.sourceLabel || tr("docmap_no_source")}`,
    focusedBranch ? `Focused branch:\n${clipContextContent(focusedBranch, 2200)}` : "",
    "",
    `DocMap:\n${clipContextContent(mapMarkdown, 7000)}`,
  ].filter(Boolean).join("\n");
}

async function askDocMapHkrrTheoryReview() {
  if (!currentDocMap) {
    setStatus(tr("docmap_no_text"));
    return;
  }
  const prompt = docMapHkrrTheoryReviewPrompt(currentDocMap);
  const paired = await arrangeDocMapAssistantSplit();
  if (!paired) return;
  setStatus(tr("asking_cliotalk_to_review_this_map"));
  await submitUserText(prompt, {
    displayText: currentLanguage === "zh" ? "用 HKRR 理论审视这张图" : "Review this map with HKRR theory",
    skipContext: true,
    taskKind: "docmap-hkrr",
  });
}

const DOCMAP_COMMAND_NAMES = [
  "docmap-rename-node",
  "docmap-delete-branch",
  "docmap-move-up",
  "docmap-move-down",
  "docmap-branch-to-chart",
  "docmap-map-to-slides",
  "docmap-save",
  "docmap-print-pdf",
  "docmap-send-question",
  "docmap-insert-outline",
  "docmap-hkrr",
  "docmap-layout-right",
  "docmap-layout-balanced",
  "docmap-fit-view",
  "docmap-zoom-out",
  "docmap-zoom-in",
  "docmap-retry-pending",
  "focus-docmap-question",
];

function docMapControlEnabled(selector: string): boolean {
  const control = document.querySelector<HTMLButtonElement>(selector);
  return !!control && !control.disabled && !control.hidden && !control.classList.contains("is-disabled");
}

// ---- Editing a map, and sending it on (the edit kernel) --------------------
// A map stays derived from its source. What the writer can change is the map
// document itself — a branch renamed, removed, or moved among its siblings —
// and every change is one step of the map's own history
// (app/core/edit-history.js). A saved map writes the change back into its
// file; a new map stays temporary until saved, edits and all.
// The part of the edit kernel's history (core/edit-history.js) this module
// and the Edit menu drive; its snapshots are the map's graph as a JSON string.
type DocMapEditHistory = {
  change: <Result>(label: string, mutate: () => Result) => Result;
  undo: () => boolean;
  redo: () => boolean;
  canUndo: () => boolean;
  canRedo: () => boolean;
};
const docMapHistories = new Map<string, DocMapEditHistory>();

function docMapHistory(): DocMapEditHistory | null | undefined {
  const key = activeDocMapTab()?.id || currentDocMap?.id || "";
  if (!key || !currentDocMap || !window.AISystem6EditHistory?.createEditHistory) return null;
  if (!docMapHistories.has(key)) {
    docMapHistories.set(key, window.AISystem6EditHistory.createEditHistory({
      read: () => JSON.stringify({ central: currentDocMap!.central, nodes: currentDocMap!.nodes, edges: currentDocMap!.edges }),
      write: (snapshot: string) => {
        Object.assign(currentDocMap!, JSON.parse(snapshot));
        docMapEdited();
      },
      limit: 100,
    }) as DocMapEditHistory);
  }
  return docMapHistories.get(key);
}
registerEditHistory("docMap", () => docMapHistory());

function docMapEdited() {
  // The model's original Markdown no longer describes the map: draw from the
  // nodes from now on.
  delete currentDocMap!.markdown;
  captureActiveDocMapTabState();
  const backing = activeDocMapTab()?.backing;
  const file = backing?.type === "projectText" ? chatFiles.find((item: DocMapFile) => item.id === backing.id) : null;
  if (file?.docMap) {
    file.docMap = { ...structuredClone(currentDocMap!), status: "saved" };
    file.body = docMapMarkdownForMarkmap(currentDocMap);
    file.updatedAt = new Date().toISOString();
    markDeskDirty("chatFiles", file.id);
    window.AISystem6DeskState.saveDeskState();
  }
  renderDocMap();
  if (typeof updateMenuState === "function") updateMenuState();
}

function docMapEdit(label: string, mutate: () => void): boolean {
  const history = docMapHistory();
  if (!history) return false;
  history.change(label, mutate);
  docMapEdited();
  return true;
}

function docMapIncomingEdge(nodeId: string): DocMapEdge | null {
  return (currentDocMap?.edges || []).find((edge: DocMapEdge) => edge.to === nodeId) || null;
}

function docMapCanMove(action: string): boolean {
  const node = selectedDocMapNode();
  if (!node || node.id === "central") return false;
  if (action === "docmap-delete-branch") return true;
  const incoming = docMapIncomingEdge(node.id);
  const siblings = incoming ? currentDocMap!.edges.filter((edge: DocMapEdge) => edge.from === incoming.from && edge.to !== "central") : [];
  const at = incoming ? siblings.indexOf(incoming) : -1;
  return action === "docmap-move-up" ? at > 0 : at >= 0 && at < siblings.length - 1;
}

async function renameDocMapNode() {
  const node = selectedDocMapNode();
  if (!node) return false;
  const value = await showInputDialog({ title: tr("docmap_rename_node"), defaultValue: node.title || "" });
  const title = String(value || "").replace(/\s+/g, " ").trim().slice(0, 90);
  if (!title || title === node.title) return false;
  return docMapEdit("edit_step_rename", () => {
    if (node.id === "central") {
      currentDocMap!.central.title = title;
      currentDocMap!.title = title;
    } else {
      const target = currentDocMap!.nodes.find((item: DocMapNode) => item.id === node.id);
      if (target) target.title = title;
    }
  });
}

function deleteDocMapBranch() {
  const node = selectedDocMapNode();
  if (!node || node.id === "central") return false;
  const doomed = new Set([node.id]);
  let grew = true;
  while (grew) {
    grew = false;
    currentDocMap!.edges.forEach((edge: DocMapEdge) => {
      if (doomed.has(edge.from) && !doomed.has(edge.to)) { doomed.add(edge.to); grew = true; }
    });
  }
  const parent = docMapIncomingEdge(node.id)?.from || "central";
  const done = docMapEdit("edit_step_delete", () => {
    currentDocMap!.nodes = currentDocMap!.nodes.filter((item: DocMapNode) => !doomed.has(item.id));
    currentDocMap!.edges = currentDocMap!.edges.filter((edge: DocMapEdge) => !doomed.has(edge.to) && !doomed.has(edge.from));
  });
  assignSelectedDocMapNodeId( parent);
  renderDocMap();
  return done;
}

// Siblings are drawn in the order of their incoming edges.
function moveDocMapBranch(step: number): boolean {
  const node = selectedDocMapNode();
  if (!node || !docMapCanMove(step < 0 ? "docmap-move-up" : "docmap-move-down")) return false;
  return docMapEdit("edit_step_move", () => {
    const edges = currentDocMap!.edges;
    const incoming = docMapIncomingEdge(node.id);
    // docMapCanMove above found this edge; the guard only states it.
    if (!incoming) return;
    const siblings = edges.filter((edge: DocMapEdge) => edge.from === incoming.from && edge.to !== "central");
    const other = siblings[siblings.indexOf(incoming) + step]!; // docMapCanMove checked the neighbour exists
    const a = edges.indexOf(incoming);
    const b = edges.indexOf(other);
    [edges[a]!, edges[b]!] = [edges[b]!, edges[a]!];
  });
}

// A branch as a ClioChart tree: each node a box carrying its source quote.
// Pure over the map, so ClioStage can ask again later whether the branch has
// changed since a slide copied it (the rev is computed over this output).
// A branch as ClioChart's diagram document (features/clio-diagram.js).
type DocMapBranchDiagram = {
  kind: "tree";
  title: string;
  nodes: { id: string; label: string; quote: string; head: boolean; }[];
  edges: { id: string; from: string; to: string; label: string; }[];
  groups: never[];
  origin?: { app: string; fileId: string; ref: string; rev: unknown; };
};

function docMapBranchDiagram(map: DocMap | null | undefined, rootId: string = "central", limit: number = 24): DocMapBranchDiagram | null {
  if (!map) return null;
  const byId = new Map((map.nodes || []).map((node) => [node.id, node]));
  const root = rootId === "central" ? map.central : byId.get(rootId);
  if (!root) return null;
  const nodes: DocMapBranchDiagram["nodes"] = [];
  const edges: DocMapBranchDiagram["edges"] = [];
  const visit = (node: DocMapNode, parentBox: string, depth: number): void => {
    if (nodes.length >= limit || depth > 3) return;
    const id = `d${nodes.length + 1}`;
    nodes.push({ id, label: String(node.title || "").slice(0, 40), quote: String(node.quote || "").slice(0, 240), head: depth === 0 });
    if (parentBox) edges.push({ id: `e${edges.length + 1}`, from: parentBox, to: id, label: "" });
    (map.edges || []).filter((edge) => edge.from === node.id && edge.to !== "central").forEach((edge) => {
      const child = byId.get(edge.to);
      if (child) visit(child, id, depth + 1);
    });
  };
  visit(root, "", 0);
  return { kind: "tree", title: String(root.title || map.title || ""), nodes, edges, groups: [] };
}

function docMapSavedFileId() {
  const backing = activeDocMapTab()?.backing;
  return backing?.type === "projectText" && chatFiles.some((file: DocMapFile) => file.id === backing.id && file.docMap) ? backing.id : "";
}

async function sendDocMapBranchToChart() {
  const node = selectedDocMapNode() || currentDocMap?.central;
  const diagram = docMapBranchDiagram(currentDocMap, node?.id || "central");
  if (!diagram?.nodes.length) return false;
  const fileId = docMapSavedFileId();
  // The drawing is a copy; it remembers the branch it came from so a slide
  // that carries it can later say when the map changed.
  if (fileId && window.AISystem6EditEmbeds) diagram.origin = { app: "docMap", fileId, ref: node?.id || "central", rev: window.AISystem6EditEmbeds.contentRev(diagram) };
  await window.AISystem6LazyLoader.ensureClioChartModule();
  window.AISystem6WindowManager.openWindow("clioChart");
  const chart = window.AISystem6ClioChart;
  const api = window.AISystem6ClioDiagram;
  if (!chart || !api) return false;
  chart.showDiagramMode?.();
  api.onStatus = (message: unknown) => chart.setStatus?.(message);
  api.load(diagram, { temporary: true, source: { label: currentDocMap!.title || tr("docmap"), text: currentDocMap!.sourceText || "" } });
  setStatus(tr("docmap_branch_sent_chart", diagram.title));
  return true;
}

// The map's structure as a deck, with no model call: a cover from the centre,
// then for each top-level branch a divider and a page of its children. The
// quotes ride along as speaker notes, so every line can be traced.
function docMapDeckMarkdown(map: DocMap): string {
  const zh = currentLanguage === "zh";
  const byId = new Map((map.nodes || []).map((node) => [node.id, node]));
  const children = (id: string) => (map.edges || []).filter((edge) => edge.from === id && edge.to !== "central").map((edge) => byId.get(edge.to)).filter((node): node is DocMapNode => Boolean(node));
  const clean = (text: string | null | undefined) => String(text || "").replace(/\s+/g, " ").replace(/-->/g, "—>").trim();
  const pages = [[
    "<!-- _class: cover -->", "", `# ${clean(map.central?.title || map.title)}`, "", clean(map.central?.summary), "", clean(map.sourceLabel),
  ].join("\n")];
  children("central").forEach((branch, index) => {
    pages.push(["<!-- _class: divider -->", "", String(index + 1).padStart(2, "0"), "", `## ${clean(branch.title)}`].join("\n"));
    const items = children(branch.id);
    if (!items.length && !branch.summary) return;
    const notes = [branch, ...items].filter((node) => node.quote).map((node) => (zh ? `出处：「${clean(node.quote)}」` : `Source: "${clean(node.quote)}"`));
    pages.push([
      `## ${clean(branch.title)}`, "",
      ...(items.length ? items.map((item) => `- ${clean(item.title)}`) : [clean(branch.summary)]),
      ...(notes.length ? ["", `<!-- ${notes.join(" / ")} -->`] : []),
    ].join("\n"));
  });
  return ["---", "marp: true", "theme: default", "paginate: true", "size: 16:9", "---", "", pages.join("\n\n---\n\n")].join("\n");
}

async function sendDocMapToSlides() {
  if (!currentDocMap) return false;
  await window.AISystem6LazyLoader.ensureClioStageModule();
  // An unsaved deck already in ClioStage is the writer's work: ask first.
  if (window.AISystem6ClioStage?.confirmDiscard && !(await window.AISystem6ClioStage.confirmDiscard())) return false;
  const opened = await window.AISystem6ClioStage?.open?.({
    title: currentDocMap.title || tr("docmap"),
    sourceKind: "generated",
    sourceText: currentDocMap.sourceText || "",
    temporary: true,
    markdown: docMapDeckMarkdown(currentDocMap),
  });
  if (opened) setStatus(tr("docmap_sent_slides", currentDocMap.title || tr("docmap")));
  return !!opened;
}

window.AISystem6DocMapEmbeds = Object.freeze({ branchDiagram: docMapBranchDiagram, deckMarkdown: docMapDeckMarkdown });
// The second window's read-only view (§3.1 shape (V)). Its own name, not
// AISystem6DocMapEmbeds: that one is a document-embedding helper, this one is a
// window surface — the lazy builder in docmap-instances.js renders through it.
window.AISystem6DocMapView = Object.freeze({ render: renderDocMapReadOnly });

function docMapCommandAvailable(action: string): boolean {
  if (action === "open-docmap") return true;
  const activeWindow = document.querySelector<HTMLElement>(".window.is-active");
  if (activeWindow?.dataset.window !== "docMap") return false;
  if (action === "docmap-retry-pending") {
    return !currentDocMap && !!activeDocMapTab()?.state?.pending?.retryable;
  }
  if (action === "docmap-rename-node") return !!currentDocMap && !!selectedDocMapNode() && currentDocMap.kind !== "videoDocMap";
  if (["docmap-delete-branch", "docmap-move-up", "docmap-move-down"].includes(action)) {
    return !!currentDocMap && currentDocMap.kind !== "videoDocMap" && docMapCanMove(action);
  }
  if (action === "docmap-send-question") return docMapControlEnabled("#docmap-send-question");
  if (action === "docmap-insert-outline") return docMapControlEnabled("#docmap-insert-outline");
  return !!currentDocMap;
}

function runDocMapRuntimeCommand(action: string) {
  if (action === "open-docmap") {
    if (typeof openDocMapWindowWithTabs === "function") {
      openDocMapWindowWithTabs();
      return;
    }
    window.AISystem6WindowManager.openWindow("docMap");
    return;
  }
  if (action === "docmap-rename-node") return renameDocMapNode();
  if (action === "docmap-delete-branch") return deleteDocMapBranch();
  if (action === "docmap-move-up") return moveDocMapBranch(-1);
  if (action === "docmap-move-down") return moveDocMapBranch(1);
  if (action === "docmap-branch-to-chart") return sendDocMapBranchToChart();
  if (action === "docmap-map-to-slides") return sendDocMapToSlides();
  if (action === "docmap-save") return saveCurrentDocMap();
  if (action === "docmap-print-pdf") return printCurrentDocMapPdf();
  if (action === "docmap-send-question") return sendDocMapNodeToQuestionSheet();
  if (action === "docmap-insert-outline") return insertDocMapNodeAsOutline();
  if (action === "docmap-hkrr") return askDocMapHkrrTheoryReview();
  if (action === "docmap-layout-right") return setCurrentDocMapLayout("right");
  if (action === "docmap-layout-balanced") return setCurrentDocMapLayout("balanced");
  if (action === "docmap-fit-view") {
    const docMapWindow = AISystem6WindowManager.getWindow("docMap");
    if (docMapWindow?.dataset.sideaskRestoreActive !== "true") window.AISystem6WindowManager.maximizeWindow((docMapWindow as HTMLElement));
    requestAnimationFrame(() => fitDocMapCanvasToView());
    return;
  }
  if (action === "docmap-zoom-out") return zoomDocMapOut();
  if (action === "docmap-zoom-in") return zoomDocMapIn();
  if (action === "docmap-retry-pending") return retryPendingDocMap();
  if (action === "focus-docmap-question") return docMapQuestionInput?.focus();
}

window.AISystem6Runtime?.registerApplication({
  id: "docMap",
  windowName: "docMap",
  commands: Object.fromEntries(
    ["open-docmap", ...DOCMAP_COMMAND_NAMES].map((action) => [action, {

      handler: () => runDocMapRuntimeCommand(action),
      isAvailable: () => docMapCommandAvailable(action),
    }])
  ),
});

/**
 * Map a photographed page or whiteboard.
 *
 * The picture is read into text first, and that reading becomes the source, so
 * every branch still traces to text the writer can see and correct. The picture
 * is then sent along with the map request so the model can resolve its own
 * reading — it never adds branches of its own.
 */
async function makeDocMapFromPicture() {
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }
  if (typeof openTransientFilePicker !== "function") return;

  openTransientFilePicker({
    accept: IMAGE_ATTACHMENT_ACCEPT,
    multiple: false,
    async onSelect(files) {
      const [attachment] = await buildImageAttachments(files, {
        projectId: project.id,
        surface: "docmap",
        limit: 1,
        maxEdge: 1600,
      });
      if (!attachment) return;
      saveImageAttachments([attachment]);

      window.AISystem6WindowManager.openWindow("docMap");
      setStatus(tr("docmap_picture_reading", attachment.name || ""));
      let reading = "";
      try {
        const result = await analyzeImageAttachment(attachment, {
          mode: "writing-context",
          modelName: typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : "",
          signal: typeof getLongTaskSignal === "function" ? getLongTaskSignal() : null,
        });
        reading = result.text;
      } catch (error) {
        if (typeof isAbortError === "function" && isAbortError(error)) return;
        setStatus(tr("docmap_picture_failed", friendlyErrorDetail(error)));
        return;
      }

      if (!String(reading || "").trim()) {
        setStatus(tr("docmap_picture_empty"));
        return;
      }
      // The map is not built yet. Every node anchors into this text, so a
      // misread word does not make one wrong branch — it makes a wrong map
      // that looks right, from a sentence the writer never saw. It stays a
      // proposal until they have read it and said so.
      showDocMapPictureReading(attachment, reading);
    },
  });
}

// The picture-reading proposal UI (show / hide / map / discard) and its state
// moved whole with the window into apps/desktop/app/windows/windows/doc-map/.
// This module keeps the model call that reads the picture (makeDocMapFromPicture)
// and hands the reading to the window.

// The proposal UI lives in the window module; nothing below this line builds it.

// The DocMap coordination surface (P4 pre-B/B6). The module is lazy, so
// callers reach it through the optional namespace.
window.AISystem6DocMap = Object.freeze({
  ensureDocMapMarkmap,
  queueDocMapFitToView,
  normalizeDocMapId,
  parseDocMapMarkdown,
  parseExportedDocMapMarkdown,
  restoreDocMapFromMarkdown,
  insertDocMapNodeAsOutline,
  openSavedDocMapFile,
  askDocMapQuestion,
  makeDocMapFromPicture,
});
})();
