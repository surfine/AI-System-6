import { h } from "preact";
import { chatFiles, currentLanguage, importClioStageDroppedFiles, initSystemSelectControls, openTransientFilePicker, projects, refreshSystemSelectControls, docMapMinDocumentChars } from "../../../../app.ts";
import { shortcutUsesCommandKey } from "../../../core/actions.ts";
import { markAskBarSent, refreshAskBar, registerAskBarSource } from "../../../core/ask-bar.ts";
import { markGrayAffordance } from "../../../core/balloon-help.ts";
import { ragGroundingInstruction, sideAskAnswerStyleInstruction, submitUserText } from "../../../core/chat-messages.ts";
import {
  ensureClioStageAuditModule,
  ensureDocMapModule,
  paintDeskIsland,
  tr,
  withDocMap,
} from "../../../core/config.ts";
import { clipContextContent } from "../../../core/context-retrieval.ts";
import { type DocMapReadiness, docMapSourceWithRange, syncDocMapEntryButton } from "../../../core/docmap-entry.ts";
import { imageAttachmentById } from "../../../core/image-attachments.ts";
import { markdownToSystemHtml, normalizeMarkdownText } from "../../../core/markdown.ts";
import { showSystemModal } from "../../../core/modal.ts";
import {
  beginLongTask,
  endLongTask,
  isAbortError,
  markActiveLongTaskFailed,
  markDeskDirty,
  pushSystemNotification,
  setStatus,
} from "../../../core/persistence-status.ts";
import { resolveWritingRoutePrompt } from "../../../core/question-sheet.ts";
import { html } from "../../../core/strings.ts";
import { arrangeClioStageAssistantSplit, registerEditHistory, updateMenuState } from "../../../core/window-manager.ts";
import { getActiveEditableElement } from "../../../features/documents-chat.ts";
import { drawInto } from "../../slot.ts";
import {
  CLIO_STAGE_OPEN_TOLERATES,
  CLIO_STAGE_PAGE_CHROME_CSS,
  type ClioStageLayoutDescriptor,
  type ClioStageParsedDocument,
  clioStageLayoutLabel,
  clioStageNormalizeText,
  clioStageRenderableSlideMarkdown,
  clioStageSlideDirectiveInfo,
  clioStageSlideTitle,
  clioStageTableMarkdown,
  clioStageThumbTitle,
  extractClioStageSlideMeta,
  markdownFenceMarkerForSlides,
  parseClioStageMarpDocument,
  splitClioStageSlides,
} from "./model.ts";
import { ClioStageCueNext, ClioStageCueNotesLabel } from "./view.tsx";
import { renderDocuments } from "../documents/window.ts";
import { renderProjectDisks } from "../project-disk/window.ts";

// The ClioStage window (stack plan P3): the deck's state, the page on the
// stage, the rail, in-place page editing, the show and presenter console, the
// page overview, the export/print paths, embeds, one-line edits and the
// runtime commands, moved line for line from app/features/clio-stage.js.
// model.ts holds the Marp slides.md grammar this file builds on.
//
// Lazy: ensureClioStageModule() brings the islands bundle in and then
// features/clio-stage.js, which calls installClioStageWindow() when it loads,
// so AISystem6ClioStage appears exactly when the module did before the move
// (template §2). The window is imperative DOM, as it was: the printed page is
// mounted in a shadow root and edited in place, and no Preact view or signal
// was added.

type ClioStageCanvasSize = "16:9" | "4:3";
type ClioStageMode = "source" | "document" | "slide" | "cue" | "print" | "overview";
const CLIO_STAGE_MODES: readonly ClioStageMode[] = ["source", "document", "slide", "cue", "print", "overview"];

function isClioStageMode(mode: string): mode is ClioStageMode {
  return (CLIO_STAGE_MODES as readonly string[]).includes(mode);
}

interface ClioStageDeckSpec {
  mode: string;
  era: string;
  canvas: string;
  reading: string;
  _invalid?: string;
}

interface ClioStageEraTokens {
  bg?: string;
  ink?: string;
  muted?: string;
  rule?: string;
  ruleStrong?: string;
  tint?: string;
  accent?: string;
  display?: string;
  body?: string;
  mono?: string;
}

interface ClioStageEra {
  id: string;
  label: string;
  year: number;
  family: string;
  hint: string;
  hintEn: string;
  tokens: ClioStageEraTokens;
  delta?: string;
}

interface ClioStagePlacementEntry {
  x: number;
  y: number;
  w?: number | undefined;
}

type ClioStagePlacementMap = Record<string, ClioStagePlacementEntry>;

interface ClioStagePlacementCanvas {
  width: number;
  height: number;
}

interface ClioStageListItem {
  prefix: string;
  text: string;
  raw: string;
  gap: string;
  editable: boolean;
}

interface ClioStagePageBlock {
  type: "directive" | "heading" | "quote" | "list" | "table" | "image" | "paragraph" | "other";
  raw: string;
  text: string;
  gap: string;
  editable: boolean;
  level?: number;
  prefix?: string;
  suffix?: string;
  items?: ClioStageListItem[];
}

interface ClioStagePageBlockList extends Array<ClioStagePageBlock> {
  tail?: string;
}

interface ClioStageContentBlockEntry {
  block: ClioStagePageBlock;
  at: number;
}

interface ClioStageDeckModel {
  parseBlocks(pageMarkdown: string): ClioStagePageBlockList;
  serializeBlocks(blocks: ClioStagePageBlockList): string;
  contentBlocks(blocks: ClioStagePageBlockList): ClioStageContentBlockEntry[];
  editBlockText(
    blocks: ClioStagePageBlockList,
    contentIndex: number,
    plainText: string,
    itemIndex?: number,
  ): ClioStagePageBlockList | null;
  escapeText(text: string): string;
  withLayout(pageMarkdown: string, layoutId: string): string;
  parsePlacement(pageMarkdown: string, canvas?: ClioStageCanvasSize | string): ClioStagePlacementMap;
  cleanPlacement(data: unknown, canvas?: ClioStageCanvasSize | string): ClioStagePlacementMap;
  withPlacement(pageMarkdown: string, placement: ClioStagePlacementMap, canvas?: ClioStageCanvasSize | string): string;
  placementCanvas(canvas?: ClioStageCanvasSize | string): ClioStagePlacementCanvas;
  pageCount(markdown: string): number;
  page(markdown: string, index: number): string | null;
  withPage(markdown: string, index: number, pageText: string): string | null;
  movePage(markdown: string, from: number, to: number): string | null;
  addPage(markdown: string, afterIndex: number, title: string): string | null;
  duplicatePage(markdown: string, index: number): string | null;
  deletePage(markdown: string, index: number): string | null;
  completePages(markdown: string): string;
}

interface ClioStagePageSummary {
  index: number;
  page: string;
  layout: string;
  surface: string;
  extraClasses: string[];
  job: string;
  notes: string;
  header: string;
  images: string[];
  empty: boolean;
}

interface ClioStagePageDirectivesEntry {
  header: string;
  footer: string;
  paginate: boolean;
}

interface ClioStagePageDirectivesResult {
  deck: ClioStagePageDirectivesEntry;
  pages: ClioStagePageDirectivesEntry[];
  canvas: ClioStageCanvasSize;
  canvasDeclared: boolean;
}

interface ClioStagePageClasses {
  layout: string;
  surface: string;
  extra: string[];
}

interface ClioStageCarrierReceiptEntry {
  page: number;
  layout: string;
  surface: string;
  era: string;
  job: string;
  notes: string;
  images: string[];
  classes: string[];
}

interface ClioStageFontFloor {
  body: number;
  meta: number;
  id: string;
}

interface ClioStagePrintSize {
  css: string;
  width: number;
  height: number;
}

interface ClioStageSlideThemesRuntime {
  layoutList(): ClioStageLayoutDescriptor[];
  byId(id: string): ClioStageEra | null;
  defaultSpec(): ClioStageDeckSpec;
  parseSpec(markdown: string): ClioStageDeckSpec | null;
  cleanSpec(parsed: Partial<ClioStageDeckSpec> | null): ClioStageDeckSpec;
  restyle(markdown: string, spec: Partial<ClioStageDeckSpec>): string;
  pages(markdown: string): ClioStagePageSummary[];
  pageClasses(page: string): ClioStagePageClasses;
  pageCanvas(markdown: string, spec?: Partial<ClioStageDeckSpec> | null): ClioStageCanvasSize;
  pageDirectives(markdown: string): ClioStagePageDirectivesResult;
  pageCss(eraId: string): string;
  pageHtml(options: {
    page: string;
    index: number;
    count: number;
    era: string;
    canvas?: string;
    header?: string;
    footer?: string;
    paginate?: boolean;
  }): string;
  printHtml(options: { title?: string; markdown?: string; spec?: ClioStageDeckSpec | null }): string;
  printSizes: Record<string, ClioStagePrintSize>;
  fontFloor(spec?: Partial<ClioStageDeckSpec> | null): ClioStageFontFloor;
  receipt(markdown: string): ClioStageCarrierReceiptEntry[];
  model: ClioStageDeckModel;
}

interface ClioStageSaveTarget {
  name?: string | undefined;
  folder?: string | undefined;
  [field: string]: unknown;
}

interface ClioStageSource {
  markdown: string;
  title?: string | undefined;
  sourceKind?: string | undefined;
  sourceItemId?: string | undefined;
  sourceLabel?: string | undefined;
  sourceText?: string | undefined;
  saveTarget?: ClioStageSaveTarget | undefined;
  temporary?: boolean | undefined;
  streaming?: boolean | undefined;
  copyNoted?: boolean | undefined;
}

interface ClioStageSourceInput {
  markdown?: string | undefined;
  title?: string | undefined;
  sourceKind?: string | undefined;
  sourceItemId?: string | undefined;
  sourceLabel?: string | undefined;
  sourceText?: string | undefined;
  saveTarget?: ClioStageSaveTarget | undefined;
  temporary?: boolean | undefined;
  streaming?: boolean | undefined;
  copyNoted?: boolean | undefined;
}

interface ClioStagePending {
  label: string;
  retry: (() => unknown) | null;
  failed: string;
}

interface ClioStageEditHistory {
  record(label: string, before: string, options?: { group?: string; selection?: unknown }): boolean;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  undoLabel(): string;
  redoLabel(): string;
}

interface ClioStageState {
  source: ClioStageSource | null;
  parsed: ClioStageParsedDocument | null;
  deckSpec: ClioStageDeckSpec | null;
  mode: ClioStageMode;
  index: number;
  generation: number;
  editRevision: number;
  startedAt: number;
  timerId: number;
  pending: ClioStagePending | null;
  streaming: boolean;
  arrivedFrom: number;
  history: ClioStageEditHistory | null;
  selected: number;
}

interface ClioStageElements {
  title: HTMLElement | null;
  status: HTMLElement | null;
  meta: HTMLElement | null;
  viewport: HTMLElement | null;
  source: HTMLButtonElement | null;
  document: HTMLButtonElement | null;
  slide: HTMLButtonElement | null;
  cue: HTMLButtonElement | null;
  prev: HTMLButtonElement | null;
  page: HTMLElement | null;
  next: HTMLButtonElement | null;
  askForm: HTMLFormElement | null;
  docMap: HTMLButtonElement | null;
  question: HTMLInputElement | null;
}

interface ClioStageDeckHealth {
  spec: ClioStageDeckSpec;
  floor: ClioStageFontFloor;
  page: number;
  layout: string;
  overflow: number;
  whitespace: number;
  smallest: number;
  scale: number;
  receipt: ClioStageCarrierReceiptEntry[];
  pageEntry: ClioStageCarrierReceiptEntry | null;
}

interface ClioStageShowState {
  active: boolean;
  layout: "audience" | "presenter";
  index: number;
  fromIndex: number;
  startedAt: number;
  timerId: number;
  fullscreen: boolean;
  projected: boolean;
  root: HTMLElement | null;
  onFullscreenChange: (() => void) | null;
  onResize: (() => void) | null;
}

interface ClioStageShowController {
  state: ClioStageShowState;
  isPresenting(): boolean;
  start(options?: { index?: number | undefined }): Promise<boolean>;
  end(): boolean;
  step(delta: number): boolean;
  setLayout(layout: unknown): Promise<boolean>;
  render(): void;
  rescale(): void;
  keydown(event: KeyboardEvent): void;
  openOverview(): boolean;
}

interface ClioStageShowSource {
  count(): number;
  title(): string;
  currentAt(): number;
  mount(host: HTMLElement, at: number): HTMLElement | null;
  scale(host: HTMLElement): void;
  notes(at: number, el: HTMLElement): void;
  thumbTitle(at: number): string;
  openOverview(at: number): void;
  begin(): void;
  finish(fromIndex: number): void;
  status(key: string): void;
  holdWake(): void;
  releaseWake(): void;
  menuDirty(): void;
}

interface ClioStageOverviewSource {
  count(): number;
  title(at: number): string;
  currentAt(): number;
  aspect(): string;
  layoutLabel(at: number): string;
  editable(): boolean;
  open(at: number): void;
  presentFrom(at: number): Promise<boolean>;
  move(from: number, to: number): boolean;
  mount(host: HTMLElement, at: number): HTMLElement | null;
  scale(host: HTMLElement): void;
}

interface ClioStageOverviewHandle {
  root: HTMLOListElement;
  refresh(): void;
  mark(at: number): void;
  stop(): void;
}

interface ClioStageShowApi {
  create(source: ClioStageShowSource, state?: ClioStageShowState): ClioStageShowController;
  overview(container: HTMLElement, source: ClioStageOverviewSource): ClioStageOverviewHandle;
}

interface ClioStageDocMapSource {
  text: string;
  label?: string;
  scope: string;
  threshold?: number;
  [field: string]: unknown;
}

interface ClioStageSlideContext {
  content: ClioStageContentBlockEntry[];
  placement: ClioStagePlacementMap;
  box: ClioStagePlacementCanvas;
}

interface ClioStageEditSession {
  target: HTMLElement;
  block: number;
  item: number;
  original: string;
  before: string;
  changed: boolean;
  cancelled: boolean;
  composing: boolean;
  renderHeld: boolean;
  timer: number;
  onInput: () => void;
  onKeydown: (event: KeyboardEvent) => void;
  onPaste: (event: ClipboardEvent) => void;
  onBlur: () => void;
  onCompositionStart: () => void;
  onCompositionEnd: () => void;
}

interface ClioStageApplyMarkdownOptions {
  index?: number | undefined;
  record?: boolean | undefined;
  label?: string | undefined;
  render?: boolean | undefined;
  save?: ClioStageSaveMode | undefined;
}

/** How an applied edit reaches the deck's file: at once, or after the typing pause. */
type ClioStageSaveMode = "now" | "debounce";

/** One step of the deck's own history (app/core/edit-history.js). */
type ClioStageHistoryCommand = "undo" | "redo";

/** A page-list edit: the model and the whole deck's Markdown in, the next Markdown (or null) out. */
type ClioStageDeckChange = (model: ClioStageDeckModel, markdown: string) => string | null;

interface ClioStageClipboardSource {
  appId: string;
  fileId: string;
  fileName: string;
  range: string;
  copiedAt: string;
}

interface ClioStageChartCell {
  text?: unknown;
}

interface ClioStageWriteRun {
  t?: string;
  text?: string;
}

interface ClioStageWriteParagraph {
  runs?: ClioStageWriteRun[];
}

interface ClioStageWriteTableCell {
  blocks?: ClioStageWriteParagraph[];
}

interface ClioStageWriteTableRow {
  cells?: ClioStageWriteTableCell[];
}

interface ClioStageWriteBlock {
  t?: string;
  runs?: ClioStageWriteRun[];
  rows?: ClioStageWriteTableRow[];
}

type ClioStageClipboardEntry =
  | {
      kind: "chart-region";
      snapshot: { rows?: ClioStageChartCell[][] };
      source: ClioStageClipboardSource;
    }
  | {
      kind: "write-blocks";
      snapshot: { blocks?: ClioStageWriteBlock[]; plain?: string };
      source: ClioStageClipboardSource;
    }
  | {
      kind: "stage-text";
      snapshot: { lines?: string[]; page?: number };
      source: ClioStageClipboardSource;
    };

interface ClioStageDeskClipboardApi {
  put(
    kind: "stage-text",
    snapshot: { lines: string[]; page: number },
    source: { appId: string; fileId: string; fileName: string; range: string },
  ): ClioStageClipboardEntry | null;
  peek(): ClioStageClipboardEntry | null;
  plainOf(entry?: ClioStageClipboardEntry | null): string;
  htmlOf(entry?: ClioStageClipboardEntry | null): string;
  writeSystem(plain: string, html: string): Promise<boolean>;
}

interface ClioStageFrameMetrics {
  box: ClioStagePlacementCanvas;
  k: number;
  originX: number;
  originY: number;
  unitX: number;
  unitY: number;
}

interface ClioStageSnapRect {
  id?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ClioStageSnapGuide {
  axis: "x" | "y";
  at: number;
  kind: string;
}

interface ClioStageSnapResult {
  x: number;
  y: number;
  guides: ClioStageSnapGuide[];
  spacing: unknown[];
}

interface ClioStageSnapper {
  snap(moving: ClioStageSnapRect, options?: { disabled?: boolean }): ClioStageSnapResult;
}

interface ClioStageEditSnapApi {
  createSnapper(options: {
    rects: ClioStageSnapRect[];
    frame?: { x?: number; y?: number; w: number; h: number };
    threshold?: number;
    maxTargets?: number;
  }): ClioStageSnapper;
}

interface ClioStageEmbedSource {
  app: string;
  fileId: string;
  ref?: string | undefined;
  rev?: string | null | undefined;
  kept?: string | null | undefined;
}

interface ClioStageEmbedImage {
  alt: string;
  start: number;
  end: number;
}

interface ClioStageEmbed {
  kind: string;
  data: unknown;
  source: ClioStageEmbedSource | null;
  legacy: boolean;
  start: number;
  end: number;
  image: ClioStageEmbedImage | null;
}

/**
 * core/edit-embeds.js. classic-desk.d.ts names `embedMarkdown` and `parseEmbeds`
 * on the window and leaves the rest of the record open, so the three members
 * this window calls are optional here and guarded where they are read.
 */
interface ClioStageEditEmbedsApi {
  parseEmbeds(page: string): ClioStageEmbed[];
  replaceEmbed?(
    page: string,
    index: number,
    next: {
      data: unknown;
      svg?: string | undefined;
      png?: string | undefined;
      source?: ClioStageEmbedSource | null | undefined;
    },
  ): string | null;
  sourceState?(embed: ClioStageEmbed, currentRev: string | null): "current" | "changed" | "missing";
  contentRev?(value: unknown): string;
}

interface ClioStageEmbedPicture {
  svg?: string | undefined;
  png?: string | undefined;
}

type ClioStageEmbedOnChange = (data: unknown, picture: ClioStageEmbedPicture) => void;

interface ClioStageEmbedContext {
  title: string;
  sourceText: string;
  hasHeading: boolean;
}

type ClioStageEmbedEditor = (
  embed: { data: unknown },
  onChange: ClioStageEmbedOnChange,
  context?: ClioStageEmbedContext,
) => Promise<boolean>;

type ClioStageEmbedSourceReader = (source: ClioStageEmbedSource) => Promise<unknown>;

interface ClioStageStaleEmbed {
  ordinal: number;
  embed: ClioStageEmbed;
  original: unknown;
  rev: string | null;
  state: "changed" | "missing";
}

interface ClioStageDiagramApi {
  onStatus?: ((message: string) => void) | null;
  load(
    diagram: unknown,
    options?: {
      temporary?: boolean;
      source?: { label: string; text: string };
      onChange?: (next: unknown) => void;
    },
  ): void;
  layout?(diagram: unknown): unknown;
  svg(diagram: unknown, palette?: Record<string, string>, options?: { fit?: boolean }): string;
}

interface ClioStageChartTableData {
  config?: { projection?: string };
  [field: string]: unknown;
}

interface ClioStageChartApi {
  showDiagramMode?(): void;
  setStatus?(message: string): void;
  editEmbed?(
    data: unknown,
    options?: { title?: string | undefined; onChange?: (data: unknown, table: ClioStageChartTableData) => void },
  ): Promise<boolean> | boolean;
  orientForChart(table: ClioStageChartTableData): ClioStageChartTableData;
  deckProjection(table: ClioStageChartTableData): string;
  projectionSvg(
    table: ClioStageChartTableData,
    projection: string,
    palette?: Record<string, string>,
    options?: { omitHeading?: boolean | undefined; fit?: boolean },
  ): string;
  requestEditJson(
    prompt: string,
    maxTokens?: number,
  ): Promise<{ reply?: string; pages?: unknown[]; [field: string]: unknown } | null | undefined>;
}

interface ClioStageCoverGlassApi {
  editEmbed?(data: unknown, options?: { onChange?: (data: unknown, png: string) => void }): Promise<boolean> | boolean;
  renderDataUrl?(maxLong?: number): Promise<string>;
}

interface ClioStageClioPaintApi {
  editEmbed?(data: unknown, options?: { onChange?: (data: { png?: string }) => void }): Promise<boolean> | boolean;
}

interface ClioStageDocMapEmbedsApi {
  branchDiagram?(docMap: unknown, ref?: string): unknown;
}

interface ClioStageClioProjectWindowApi {
  timelineDiagram?(project: ProjectRecord): unknown;
}

interface ClioStageNativeApi {
  current?(): { mountedName: string; dirty: boolean; slideId: string } | null;
  editHistory?(): ClioStageEditHistory | null;
  commandAvailable?(action: string): boolean;
  runCommand?(action: string): unknown;
}

interface ClioStageAuditApi {
  toggle?(): Promise<void> | void;
}

interface ClioStageProposalState {
  instruction: string;
  index: number;
  pending?: boolean;
  failed?: string;
  reply?: string;
  pages?: string[];
  next?: string;
  blocked?: string[];
}

interface ClioStagePublicApi {
  open(source?: ClioStageSourceInput | null): Promise<boolean>;
  openFile(file: ChatFileRecord | null | undefined): Promise<boolean>;
  attach(): void;
  load(source: ClioStageSourceInput | null): Promise<boolean>;
  setMode(mode: string): void;
  showSlide(index: number): void;
  previous(): void;
  next(): void;
  parse(markdown: unknown): ClioStageParsedDocument | null;
  splitSlides(lines: readonly unknown[]): string[][];
  handleKeydown(event: KeyboardEvent): void;
  setStatus(message: string): void;
  exportPdf(): boolean;
  showPending(options?: { label?: string | undefined; retry?: (() => unknown) | null | undefined }): void;
  showStreaming(markdownSoFar: string, options?: { label?: string | undefined }): boolean;
  showFailed(message?: string): void;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  startShow(options?: { index?: number | undefined }): Promise<boolean>;
  endShow(): boolean;
  setShowLayout(layout: unknown): Promise<boolean>;
  showStep(delta: number): boolean;
  showState(): {
    active: boolean;
    layout: "audience" | "presenter";
    index: number;
    projected: boolean;
  };
  clipboardCopy(): void;
  clipboardPaste(): void;
  addSlide(): boolean;
  duplicateSlide(): boolean;
  deleteSlide(): boolean;
  movePage(from: number, to: number): boolean;
  setLayout(layoutId: string): boolean;
  resetPlacement(): boolean;
  canEdit(): boolean;
  confirmDiscard(): Promise<boolean>;
  hasUnsavedDraft(): boolean;
  saveDraft(): Promise<ChatFileRecord | null>;
  proposeEdit(instruction: unknown): Promise<boolean>;
  editPageDrawing(imageOrdinal?: number): Promise<boolean>;
  sideAskContext(): { index: number; count: number; page: string; selected: string } | null;
  deckSpec(): ClioStageDeckSpec | null;
  health(): ClioStageDeckHealth | null;
  auditContext(): { state: ClioStageState; slideContext: ClioStageSlideContext | null };
  pageFrameElement(): HTMLElement | null;
}

let clioStageShowController: ClioStageShowController | null = null;

// --- deck identity ---------------------------------------------------------
// A slides.md may carry a `<!-- clio-deck: … -->` spec written by the slides
// export path. When it does, the deck's own era CSS renders the frames and each
// page's own `_class` decides its layout; when it does not, everything below
// behaves exactly as it always has.

function clioStageDeckRuntime(): ClioStageSlideThemesRuntime | null {
  return typeof window !== "undefined"
    ? (window.AISystem6SlideThemes as ClioStageSlideThemesRuntime | undefined) || null
    : null;
}

function clioStagePageLayout(markdown: unknown, index: number): { layout: string; surface: string } {
  const runtime = clioStageDeckRuntime();
  const text = typeof markdown === "string" ? markdown : String(markdown || "");
  if (!runtime || !text) return { layout: "", surface: "" };
  const page = runtime.pages(text)[index];
  if (!page) return { layout: "", surface: "" };
  let surface = page.surface;
  if (!surface && page.layout) {
    const layout = runtime.layoutList().find((entry) => entry.id === page.layout);
    if (layout) surface = layout.surface;
  }
  return { layout: page.layout, surface };
}

const clioStageState: ClioStageState = {
  source: null,
  parsed: null,
  deckSpec: null,
  mode: "document",
  index: 0,
  // ClioWorks v4.2 audit identity: generation bumps when a different deck is
  // attached; editRevision counts every applied markdown change (edits, undo,
  // redo — the history write path comes through applyMarkdown too).
  generation: 1,
  editRevision: 0,
  startedAt: 0,
  timerId: 0,
  // A deck being drafted from text: what it is drafted from, the way to run
  // it again, and the failure if it did not come back.
  pending: null,
  // The pages that have arrived while the draft is still being written, and the
  // first of the newest batch (the one the entrance animation starts from).
  streaming: false,
  arrivedFrom: -1,
  // The deck's own history (app/core/edit-history.js): whole-deck Markdown
  // snapshots, made when a deck opens.
  history: null,
  // The selected block of the current page, as its place among the page's blocks.
  selected: -1,
};

// A drafted deck is temporary until the writer saves it: it lives in this
// window only and is not restored after a reload.
function clioStageHasUnsavedDraft(): boolean {
  return !!clioStageState.source?.temporary && !!clioStageState.parsed;
}

async function confirmDiscardClioStageDraft(): Promise<boolean> {
  if (!clioStageHasUnsavedDraft()) return true;
  if (typeof showSystemModal !== "function") return true;
  const choice = await showSystemModal(
    tr("clio_stage_discard_draft", clioStageState.source?.title || tr("clio_stage_label")),
    "confirm",
    { defaultAction: "cancel" },
  );
  return choice === "yes";
}

function showClioStagePending({
  label = "",
  retry = null,
}: {
  label?: string | undefined;
  retry?: (() => unknown) | null | undefined;
} = {}): void {
  window.AISystem6WindowManager.openWindow("clioStage");
  clioStageState.pending = { label, retry: typeof retry === "function" ? retry : null, failed: "" };
  clioStageState.source = null;
  clioStageState.parsed = null;
  renderClioStagePending();
}

function showClioStageFailed(message?: string): void {
  if (!clioStageState.pending) return;
  clioStageState.pending.failed = message || tr("clio_stage_open_failed");
  // Half a deck is not a deck: the pages that arrived give way to the failure.
  if (clioStageState.streaming) {
    clioStageState.streaming = false;
    clioStageState.source = null;
    clioStageState.parsed = null;
  }
  renderClioStagePending();
}

function renderClioStagePending(): void {
  const els = clioStageElements();
  const pending = clioStageState.pending;
  if (!els.viewport || !pending) return;
  els.viewport.className = "clio-stage-viewport";
  els.viewport.replaceChildren();
  const note = document.createElement("div");
  note.className = "empty-folder-note clio-stage-empty-note";
  const text = document.createElement("p");
  text.textContent = pending.failed || tr("clio_stage_generating", pending.label || tr("untitled"));
  note.append(text);
  if (pending.failed && typeof pending.retry === "function") {
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "btn default";
    retry.textContent = tr("retry");
    const retryFn = pending.retry;
    retry.addEventListener("click", () => retryFn());
    note.append(retry);
  }
  els.viewport.append(note);
  syncClioStageControls();
}

async function saveClioStageDraft(): Promise<ChatFileRecord | null> {
  const source = clioStageState.source;
  if (!source || !clioStageHasUnsavedDraft()) return null;
  await window.AISystem6LazyLoader.ensureSlidesExportModule();
  const file = window.saveTemporaryClioStageDeck(
    source.markdown,
    source.saveTarget || { name: source.sourceLabel || source.title },
  ) as ChatFileRecord | null;
  if (!file) return null;
  clioStageState.source = {
    ...source,
    title: file.name,
    sourceKind: "teachText",
    sourceItemId: file.id,
    temporary: false,
  };
  clioStageState.generation = (clioStageState.generation || 1) + 1;
  clioStageState.editRevision = 0;
  syncClioStageControls();
  setStatus(tr("clio_stage_saved_as", file.name));
  if (typeof updateMenuState === "function") updateMenuState();
  return file;
}

function clioStageElements(): ClioStageElements {
  return {
    title: document.querySelector<HTMLElement>("#clio-stage-title"),
    status: document.querySelector<HTMLElement>("#clio-stage-status"),
    meta: document.querySelector<HTMLElement>("#clio-stage-meta"),
    viewport: document.querySelector<HTMLElement>("#clio-stage-viewport"),
    source: document.querySelector<HTMLButtonElement>("#clio-stage-source-view"),
    document: document.querySelector<HTMLButtonElement>("#clio-stage-document-view"),
    slide: document.querySelector<HTMLButtonElement>("#clio-stage-slide-view"),
    cue: document.querySelector<HTMLButtonElement>("#clio-stage-cue-view"),
    prev: document.querySelector<HTMLButtonElement>("#clio-stage-prev"),
    page: document.querySelector<HTMLElement>("#clio-stage-page"),
    next: document.querySelector<HTMLButtonElement>("#clio-stage-next"),
    askForm: document.querySelector<HTMLFormElement>("#clio-stage-ask-form"),
    docMap: document.querySelector<HTMLButtonElement>("#clio-stage-docmap"),
    question: document.querySelector<HTMLInputElement>("#clio-stage-question"),
  };
}

function clioStageSlideNotes(index: number): string {
  if (!clioStageState.parsed) return "";
  return clioStageState.parsed.slideMeta?.[index]?.notes || "";
}

async function ensureSlidesMarkdownValidForExport(
  markdown: unknown,
  name = "slides.md",
  sourceMarkdown = "",
  { open = false }: { open?: boolean | undefined } = {},
): Promise<boolean> {
  if (
    typeof window.validateMarpSlidesMarkdown !== "function" &&
    typeof window.AISystem6LazyLoader?.ensureSlidesExportModule === "function"
  ) {
    await window.AISystem6LazyLoader.ensureSlidesExportModule();
  }
  if (typeof window.validateMarpSlidesMarkdown !== "function") return true;
  const markdownText = String(markdown || "");
  const validation = window.validateMarpSlidesMarkdown(markdownText, sourceMarkdown || markdownText) as {
    errors: string[];
    [field: string]: unknown;
  };
  const errors = open ? validation.errors.filter((error) => !CLIO_STAGE_OPEN_TOLERATES.test(error)) : validation.errors;
  if (!errors.length) return true;
  const reported = { ...validation, errors };
  const message =
    typeof window.formatSlidesValidationError === "function"
      ? window.formatSlidesValidationError(reported)
      : `Slides Markdown failed validation: ${errors.join(", ")}`;
  setStatus(message);
  // A refused export says why in the status line and keeps the reason in the
  // notification list, so a second attempt can still read it.
  pushSystemNotification(`${name}: ${message}`, { state: "failed" });
  return false;
}

function updateClioStageTimer(): void {
  if (clioStageState.mode !== "cue" || !clioStageState.startedAt) return;
  const elapsed = Math.max(0, Date.now() - clioStageState.startedAt);
  const minutes = Math.floor(elapsed / 60000);
  const seconds = Math.floor((elapsed % 60000) / 1000);
  const { meta } = clioStageElements();
  if (meta && clioStageState.parsed) {
    const metaText = `${clioStageState.parsed.size} · ${clioStageState.parsed.theme} · ${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    if (typeof paintDeskIsland === "function") paintDeskIsland("statusCell", meta, { text: String(metaText) });
    else meta.textContent = metaText;
  }
}

function syncClioStageControls(): void {
  const els = clioStageElements();
  const parsed = clioStageState.parsed;
  const hasSlides = !!parsed;
  // A grey deck control says what ClioStage is waiting for: a deck, the slide
  // or cue view, or the other end of the deck. One reason per control.
  const markStage = (control: HTMLButtonElement | null, blocked: boolean, reasonKey: string): void => {
    if (!control) return;
    if (typeof markGrayAffordance === "function") markGrayAffordance(control, blocked, reasonKey);
    else {
      control.disabled = blocked;
      if (blocked && reasonKey) control.dataset.balloonHelpDisabled = reasonKey;
      else delete control.dataset.balloonHelpDisabled;
    }
  };
  const needsSlides = "balloon_clio_stage_needs_slides";
  const slideMode = ["document", "source"].includes(clioStageState.mode);
  [els.source, els.document, els.slide, els.cue].forEach((button) => {
    markStage(button, !hasSlides, needsSlides);
  });
  syncDocMapEntryButton(
    els.docMap,
    chooseDocMapSourceCandidate(null, clioStageDocMapSource()) as DocMapReadiness | null,
  );
  const modeButtons: ReadonlyArray<readonly [ClioStageMode, HTMLButtonElement | null]> = [
    ["source", els.source],
    ["document", els.document],
    ["slide", els.slide],
    ["cue", els.cue],
  ];
  for (const [mode, button] of modeButtons) {
    button?.setAttribute("aria-pressed", clioStageState.mode === mode ? "true" : "false");
  }
  const atStart = !hasSlides || slideMode || clioStageState.index <= 0;
  const atEnd = !hasSlides || slideMode || clioStageState.index >= (parsed?.slides.length || 1) - 1;
  markStage(
    els.prev,
    atStart,
    !hasSlides ? needsSlides : slideMode ? "balloon_clio_stage_slide_mode" : "balloon_clio_stage_first_slide",
  );
  markStage(
    els.next,
    atEnd,
    !hasSlides ? needsSlides : slideMode ? "balloon_clio_stage_slide_mode" : "balloon_clio_stage_last_slide",
  );
  if (els.page) {
    const pageText = parsed ? `${clioStageState.index + 1} / ${parsed.slides.length}` : "0 / 0";
    if (typeof paintDeskIsland === "function") paintDeskIsland("statusCell", els.page, { text: String(pageText) });
    else els.page.textContent = pageText;
  }
  if (els.status) {
    const statusText =
      parsed && clioStageState.streaming
        ? tr("clio_stage_streaming_status", parsed.slides.length)
        : parsed
          ? [
              clioStageState.source?.title || tr("clio_stage_label"),
              clioStageHasUnsavedDraft() ? tr("clio_stage_unsaved") : "",
            ]
              .filter(Boolean)
              .join(" · ")
          : clioStageState.pending
            ? clioStageState.pending.failed ||
              tr("clio_stage_generating", clioStageState.pending.label || tr("untitled"))
            : tr("clio_stage_empty");
    if (typeof paintDeskIsland === "function") paintDeskIsland("statusCell", els.status, { text: String(statusText) });
    else els.status.textContent = statusText;
  }
  const save = document.querySelector<HTMLButtonElement>("#clio-stage-save-draft");
  if (save) save.hidden = !clioStageHasUnsavedDraft();
  clioStageSyncEditControls();
  if (els.meta && parsed && clioStageState.mode !== "cue") {
    const metaText = `${parsed.size} · ${parsed.theme} · ${tr("clio_stage_slides_count", parsed.slides.length)}`;
    if (typeof paintDeskIsland === "function") paintDeskIsland("statusCell", els.meta, { text: String(metaText) });
    else els.meta.textContent = metaText;
  }
}

function renderClioStageEmpty(message = ""): void {
  const els = clioStageElements();
  if (!els.viewport) return;
  els.viewport.className = "clio-stage-viewport";
  els.viewport.replaceChildren();
  // Goal #2/#6: empty deck names Reader / TeachText in the hint — make those
  // steps tappable in-pane (Import Files stays in the details bar).
  paintDeskIsland("projectDiskEmpty", els.viewport, {
    message: String(message || tr("clio_stage_empty_hint")),
    actionLabel: String(tr("teachtext")),
    action: "open-teachtext",
    secondaryLabel: String(tr("reader")),
    secondaryAction: "open-reader",
    className: "empty-folder-note clio-stage-empty-note empty-next-note",
  });
  syncClioStageControls();
}

function renderClioStageDocument(): void {
  const els = clioStageElements();
  const parsed = clioStageState.parsed;
  if (!els.viewport || !parsed) {
    renderClioStageEmpty();
    return;
  }
  els.viewport.className = "clio-stage-viewport clio-stage-document";
  els.viewport.replaceChildren();
  const article = document.createElement("article");
  article.className = "reader-body-content clio-stage-document-body";
  article.innerHTML = markdownToSystemHtml(
    clioStageRenderableSlideMarkdown(parsed.body || clioStageState.source?.markdown || ""),
  );
  els.viewport.append(article);
  syncClioStageControls();
}

function renderClioStageSource(): void {
  const els = clioStageElements();
  if (!els.viewport || !clioStageState.source?.markdown) {
    renderClioStageEmpty();
    return;
  }
  els.viewport.className = "clio-stage-viewport clio-stage-source";
  els.viewport.replaceChildren();
  const source = document.createElement("pre");
  source.className = "clio-stage-source-code";
  source.textContent = clioStageState.source.markdown;
  els.viewport.append(source);
  syncClioStageControls();
}
const clioStagePageCssCache = new Map<string, string>();

function clioStagePageHost(): HTMLElement | null {
  return clioStageElements().viewport?.querySelector<HTMLElement>(".clio-stage-page-host") || null;
}

/** The page on the stage: the sheet's <section>, inside the host's shadow root. */
function clioStageFrameElement(): HTMLElement | null {
  return clioStagePageHost()?.shadowRoot?.querySelector<HTMLElement>("section.clio-print-page") || null;
}

function clioStageMountPage(host: HTMLElement | null, index: number): HTMLElement | null {
  const runtime = clioStageDeckRuntime();
  const model = clioStageModel();
  const markdown = clioStageState.source?.markdown || "";
  const page = model ? model.page(markdown, index) : null;
  if (!host || !runtime || !model || page === null || page === undefined) return null;
  const era = clioStageState.deckSpec?.era || runtime.defaultSpec().era;
  const canvas = runtime.pageCanvas(markdown, clioStageState.deckSpec);
  const directives = runtime.pageDirectives(markdown).pages[index] || {};
  const cachedCss = clioStagePageCssCache.get(era) ?? runtime.pageCss(era);
  if (!clioStagePageCssCache.has(era)) clioStagePageCssCache.set(era, cachedCss);
  const root = host.shadowRoot || host.attachShadow({ mode: "open" });
  root.innerHTML = html`<style>${html.raw(cachedCss)}${html.raw(CLIO_STAGE_PAGE_CHROME_CSS)}</style><div class="clio-stage-page-scale">${html.raw(
    runtime.pageHtml({
      page,
      index,
      count: clioStageState.parsed?.slides.length || 0,
      era,
      canvas,
      ...directives,
    }),
  )}</div>`;
  const box = model.placementCanvas(canvas);
  host.style.setProperty("--clio-page-w", `${box.width}px`);
  host.style.setProperty("--clio-page-h", `${box.height}px`);
  clioStageScalePage(host);
  return root.querySelector<HTMLElement>("section.clio-print-page");
}

// The whole page fits the room it is given; the type keeps its printed size.

function clioStageScalePage(host: HTMLElement | null): void {
  const room = host?.parentElement;
  if (!room) return;
  const width = parseFloat(host.style.getPropertyValue("--clio-page-w")) || 1280;
  const height = parseFloat(host.style.getPropertyValue("--clio-page-h")) || 720;
  // The room is measured with the page out of the way: a page at its last
  // scale can hold the room open and so decide its own size.
  host.style.setProperty("--clio-page-scale", "0.01");
  const across = room.clientWidth / width;
  const down = room.clientHeight / height;
  const scale = Math.max(0.1, (down > 0 ? Math.min(across, down) : across) || 1);
  host.style.setProperty("--clio-page-scale", scale.toFixed(4));
  host.dataset.clioFitScale = scale.toFixed(4);
}

function renderClioStageSlide(): void {
  const els = clioStageElements();
  if (!els.viewport || !clioStageState.parsed) {
    renderClioStageEmpty();
    return;
  }
  clioStageEndSession();
  els.viewport.className = "clio-stage-viewport clio-stage-slide-mode has-rail";
  els.viewport.replaceChildren();
  // The page rail sits beside the slide (above it in a narrow window); the
  // stage around the page is its own room, so the page scales against the
  // room the rail leaves, not the whole viewport.
  const shell = document.createElement("div");
  shell.className = "clio-stage-edit-shell";
  const room = document.createElement("div");
  room.className = "clio-stage-edit-stage";
  const host = document.createElement("div");
  host.className = "clio-stage-page-host";
  if (clioStageState.streaming && clioStageState.index >= clioStageState.arrivedFrom) host.classList.add("is-arriving");
  room.append(host);
  const rail = clioStageBuildRail();
  shell.append(rail, room);
  els.viewport.append(shell);
  clioStageRevealThumb(rail);
  const frame = clioStageMountPage(host, clioStageState.index);
  clioStageSlideContext = null;
  if (frame) clioStageBindSlideBlocks(frame, frame);
  observeClioStageFit();
  if (frame && clioStageState.selected >= 0) clioStageSelectBlock(frame, clioStageState.selected);
  syncClioStageControls();
  clioStageSyncDeckHealth();
  clioStageCheckEmbedSources();
}

function renderClioStageCue(): void {
  const els = clioStageElements();
  const parsed = clioStageState.parsed;
  if (!els.viewport || !parsed) {
    renderClioStageEmpty();
    return;
  }
  if (!clioStageState.startedAt) {
    clioStageState.startedAt = Date.now();
    window.clearInterval(clioStageState.timerId);
    clioStageState.timerId = window.setInterval(updateClioStageTimer, 1000);
  }
  els.viewport.className = "clio-stage-viewport clio-stage-cue-mode";
  els.viewport.replaceChildren();
  const current = document.createElement("section");
  current.className = "clio-stage-cue-current";
  // The prompter shows the page as it is printed, read-only.
  const currentHost = document.createElement("div");
  currentHost.className = "clio-stage-page-host";
  current.append(currentHost);
  const next = document.createElement("aside");
  next.className = "clio-stage-cue-next";
  const nextSlide = parsed.slides[clioStageState.index + 1] || "";
  drawInto(
    next,
    "clioStage:cueNext",
    h(ClioStageCueNext, {
      label: tr("next_slide"),
      title: nextSlide ? clioStageSlideTitle(nextSlide, "") : tr("end_of_deck"),
    }),
  );
  const notesText = clioStageSlideNotes(clioStageState.index);
  if (notesText) {
    const notes = document.createElement("aside");
    notes.className = "clio-stage-cue-next clio-stage-cue-notes";
    // Speaker notes are markdown too -- rendering them as escaped source
    // put literal ** marks on the prompter.
    drawInto(notes, "clioStage:cueNotes", h(ClioStageCueNotesLabel, { label: tr("clio_stage_notes") }));
    const notesBody = document.createElement("div");
    notesBody.className = "clio-stage-cue-notes-body";
    notesBody.innerHTML = markdownToSystemHtml(notesText);
    notes.append(notesBody);
    els.viewport.append(current, notes, next);
  } else {
    els.viewport.append(current, next);
  }
  clioStageMountPage(currentHost, clioStageState.index);
  observeClioStageFit();
  syncClioStageControls();
  updateClioStageTimer();
}

// --- the deck's own numbers, on the status line ----------------------------
// A page that overflows, or that the window had to shrink under the reading
// floor, says so where the writer is already looking. The overflow is measured
// with the fit transform lifted, because the fit is exactly what hides it.
function clioStageDeckHealth(): ClioStageDeckHealth | null {
  const runtime = clioStageDeckRuntime();
  const markdown = clioStageState.source?.markdown || "";
  const spec = clioStageState.deckSpec;
  if (!runtime || !spec) return null;
  const frame = clioStageFrameElement();
  const floor = runtime.fontFloor(spec);
  const page = clioStagePageLayout(markdown, clioStageState.index);
  // The carrier receipt: what every page actually declares, taken from the text
  // rather than from what a prompt intended. The viewer shows one page; the
  // receipt is what a reviewer reads.
  const receipt = runtime.receipt(markdown);
  const health: ClioStageDeckHealth = {
    spec,
    floor,
    page: clioStageState.index + 1,
    layout: page.layout,
    overflow: 0,
    whitespace: 0,
    smallest: 0,
    scale: 1,
    receipt,
    pageEntry: receipt[clioStageState.index] || null,
  };
  if (!frame) return health;
  // Measured on the page at its printed size: where its content ends against
  // the page's own box, and the smallest type it sets.
  const box = frame.getBoundingClientRect();
  const scale = box.width / (frame.offsetWidth || box.width || 1) || 1;
  const kids = Array.from(frame.children).filter(
    (element) => !element.matches(".slide-print-head, .slide-print-foot, .clio-stage-handles, .clio-stage-guides"),
  );
  const bottom = kids.length ? Math.max(...kids.map((element) => element.getBoundingClientRect().bottom)) : box.top;
  const inner = parseFloat(window.getComputedStyle(frame).paddingBottom) || 0;
  health.overflow = Math.max(0, Math.round((bottom - box.bottom) / scale + inner));
  health.whitespace = Math.max(0, Math.round((box.bottom - bottom) / scale - inner));
  let smallest = Infinity;
  frame.querySelectorAll("p, li, td, blockquote, h1, h2, h3, figcaption").forEach((node) => {
    const size = parseFloat(window.getComputedStyle(node).fontSize) || 0;
    if (size > 0) smallest = Math.min(smallest, size);
  });
  health.scale = scale;
  health.smallest = Number.isFinite(smallest) ? Math.round(smallest) : 0;
  return health;
}

// The restyle route: the same deck, another era. The body is untouched — this
// is the one action that changes a deck's identity without regenerating a word
// of it. When the window was opened on a project document the file is updated
// too; when it was handed a copy (Reader, a ClioChart page) the status line says
// the change is in this window only, because that is the truth.

async function clioStageRestyleEra(eraId: string): Promise<boolean> {
  const runtime = clioStageDeckRuntime();
  const source = clioStageState.source;
  if (!runtime || !source?.markdown || clioStageState.streaming) {
    setStatus(tr("clio_stage_no_slides"));
    return false;
  }
  // What the writer has typed reaches the deck before the new era is written over it.
  clioStageEndSession();
  clioStageFlushPersist();
  const spec = { ...(clioStageState.deckSpec || runtime.defaultSpec()), era: eraId };
  const next = runtime.restyle(source.markdown, spec);
  const file = clioStageSourceFile();
  if (file) clioStageWriteFileBody(file, next);
  const reloaded = await loadClioStageSource({ ...source, markdown: next });
  if (!reloaded) return false;
  const era = runtime.byId(eraId);
  setStatus(
    file
      ? tr("clio_stage_restyled_saved", era ? era.label : eraId, file.name)
      : tr("clio_stage_restyled_preview", era ? era.label : eraId),
  );
  return true;
}

function clioStageSyncDeckHealth(): void {
  const health = clioStageDeckHealth();
  const status = clioStageElements().status;
  if (!health || !status) return;
  if (clioStageState.mode !== "slide" || clioStageState.streaming) return;
  const zh = currentLanguage === "zh";
  const title = clioStageState.source?.title || tr("clio_stage_label");
  const parts = [title];
  if (health.pageEntry?.job) parts.push(health.pageEntry.job);
  else if (health.layout) parts.push(health.layout);
  if (health.smallest && health.smallest < health.floor.body) {
    parts.push(
      zh
        ? `正文 ${health.smallest}px，低于 ${health.floor.body}px`
        : `body ${health.smallest}px, under ${health.floor.body}px`,
    );
  }
  if (health.overflow > 0) {
    parts.push(zh ? `溢出 ${health.overflow}px` : `overflows ${health.overflow}px`);
  } else if (health.whitespace > 260) {
    parts.push(zh ? `底部空 ${health.whitespace}px` : `${health.whitespace}px empty below`);
  }
  parts.push(`${clioStageState.index + 1} / ${clioStageState.parsed?.slides.length || 1}`);
  const healthText = parts.join(" · ");
  if (typeof paintDeskIsland === "function") paintDeskIsland("statusCell", status, { text: String(healthText) });
  else status.textContent = healthText;
}

function refitClioStage(): void {
  const els = clioStageElements();
  if (!els.viewport) return;
  if (clioStageState.mode === "slide" || clioStageState.mode === "cue") clioStageScalePage(clioStagePageHost());
  clioStageRedrawSelection();
}

// The page follows the window: a resize re-scales it (clioStageScalePage).

let clioStageFitObserver: ResizeObserver | null = null;

function observeClioStageFit(): void {
  const els = clioStageElements();
  if (!els.viewport || typeof ResizeObserver !== "function") return;
  if (!clioStageFitObserver) clioStageFitObserver = new ResizeObserver(() => refitClioStage());
  clioStageFitObserver.disconnect();
  clioStageFitObserver.observe(els.viewport);
}

function renderClioStage(): void {
  // A page block being composed into by an input method is a typing surface:
  // the page is not drawn again under it (template §4). The repaint waits for
  // the composition to end, then runs as it would have.
  if (clioStageSession?.composing && clioStageSession.target.isConnected) {
    clioStageSession.renderHeld = true;
    return;
  }
  if (!clioStageState.parsed) {
    renderClioStageEmpty();
    return;
  }
  if (clioStageState.mode !== "overview") clioStageStopOverviewObserver();
  if (clioStageState.mode === "source") renderClioStageSource();
  else if (clioStageState.mode === "cue") renderClioStageCue();
  else if (clioStageState.mode === "print") renderClioStagePrint();
  else if (clioStageState.mode === "overview") renderClioStageOverview();
  else if (clioStageState.mode === "slide") renderClioStageSlide();
  else renderClioStageDocument();
}

function setClioStageMode(mode: string): void {
  if (!clioStageState.parsed) return;
  clioStageState.mode = isClioStageMode(mode) ? mode : "document";
  renderClioStage();
  // Reading the deck is not presenting it: the screen is only held for the
  // two modes a person actually stands in front of, and let go on the way out.
  if (clioStageIsPresenting()) window.AISystem6WebPlatform?.holdScreenWakeLock?.("clioStage");
  else window.AISystem6WebPlatform?.releaseScreenWakeLock?.("clioStage");
}

function showClioStageSlide(index: number): void {
  if (!clioStageState.parsed || ["document", "source"].includes(clioStageState.mode)) return;
  const next = Math.max(0, Math.min(clioStageState.parsed.slides.length - 1, Number(index) || 0));
  if (next !== clioStageState.index) clioStageState.selected = -1;
  clioStageState.index = next;
  renderClioStage();
}

// --- the show: full-screen pages, and the presenter's console (N6) ------------
// Presenting is a read-only projection of the deck, and the layer itself is
// shared machinery (features/clio-stage-show.js, must-fix 2): the native pptx
// surface drives the same overlay with its own slide source. This surface only
// feeds it the deck's own reading of a page.
const clioStageShow: ClioStageShowState = {
  active: false,
  layout: "audience", // "audience" | "presenter"
  index: 0,
  fromIndex: 0,
  startedAt: 0,
  timerId: 0,
  fullscreen: false, // this layer asked for the full screen and got it
  projected: false, // a second screen is showing the audience's page
  root: null,
  onFullscreenChange: null,
  onResize: null,
};

async function clioStageStartShow({ index }: { index?: number | undefined } = {}): Promise<boolean> {
  if (!clioStageState.parsed?.slides?.length || clioStageState.source?.streaming) return false;
  return (await clioStageShowController?.start({ index })) === true;
}

function clioStageEndShow(): boolean {
  return clioStageShowController?.end() === true;
}

function clioStageShowStep(delta: number): boolean {
  return clioStageShowController?.step(delta) === true;
}

async function clioStageShowSetLayout(layout: unknown): Promise<boolean> {
  if (!clioStageShowController) return false;
  return clioStageShowController.setLayout(layout);
}

// --- the page overview: the deck as a light table (N6) ------------------------
// Every page at once, at its printed size scaled into a thumbnail; a click
// goes back to editing that page, the 放映 button starts the show on it, and
// reordering is the deck model's own one named step (clioStageMovePage), so
// one Undo takes a drag back. Thumbs render as they come into view; without
// an IntersectionObserver they all render at once.
// The overview light table is shared machinery too (features/clio-stage-show.js);
// this surface only feeds it the deck's own reading of a page.

let clioStageOverview: ClioStageOverviewHandle | null = null;

function clioStageStopOverviewObserver(): void {
  clioStageOverview?.stop?.();
  clioStageOverview = null;
}

function renderClioStageOverview(): void {
  const els = clioStageElements();
  const parsed = clioStageState.parsed;
  if (!els.viewport || !parsed?.slides?.length) {
    renderClioStageEmpty();
    return;
  }
  clioStageEndSession();
  clioStageStopOverviewObserver();
  els.viewport.className = "clio-stage-viewport clio-stage-overview";
  els.viewport.replaceChildren();
  const runtime = clioStageDeckRuntime();
  const layouts = runtime ? runtime.layoutList() : [];
  const showApi = window.AISystem6ClioStageShow as ClioStageShowApi | undefined;
  clioStageOverview =
    showApi?.overview(els.viewport, {
      count: () => clioStageState.parsed?.slides?.length || 0,
      title: (at) => clioStageThumbTitle(clioStageState.parsed?.slides?.[at]) || "",
      currentAt: () => clioStageState.index,
      aspect: () => (clioStageState.parsed?.size === "4:3" ? "4 / 3" : "16 / 9"),
      layoutLabel: (at) => {
        const slide = clioStageState.parsed?.slides[at];
        if (!slide || !runtime) return "";
        const classes = runtime.pageClasses(slide);
        const layout = layouts.find((entry) => entry.id === classes.layout);
        return layout ? clioStageLayoutLabel(layout) : "";
      },
      editable: () => clioStageCanEdit(),
      open: (at) => {
        setClioStageMode("slide");
        showClioStageSlide(at);
      },
      presentFrom: (at) => clioStageStartShow({ index: at }),
      move: (from, to) => clioStageMovePage(from, to),
      mount: (host, at) => clioStageMountPage(host, at),
      scale: (host) => clioStageScalePage(host),
    }) || null;
  syncClioStageControls();
}

async function loadClioStageSource(source: ClioStageSourceInput | null): Promise<boolean> {
  // N11: the desk clipboard module rides along with the deck, so the first ⌘C
  // or ⌘V finds it present.
  if (typeof window.AISystem6EnsureClioworksClipboard === "function") {
    (window.AISystem6EnsureClioworksClipboard as () => Promise<unknown>)().catch(() => {});
  }
  const markdown = normalizeMarkdownText(String(source?.markdown || ""));
  const title = source?.title || tr("clio_stage_label");
  const parsed = parseClioStageMarpDocument(markdown);
  // Whatever the writer was typing reaches its file before another deck replaces it.
  clioStageEndShow();
  clioStageEndSession();
  clioStageFlushPersist();
  clioStageState.pending = null;
  clioStageState.streaming = false;
  clioStageState.arrivedFrom = -1;
  clioStageState.selected = -1;
  clioStageState.history = clioStageNewHistory();
  clioStageState.source = { ...(source || {}), title, markdown };
  clioStageState.generation = (clioStageState.generation || 1) + 1;
  clioStageState.editRevision = 0;
  clioStageState.parsed = null;
  const deckRuntime = clioStageDeckRuntime();
  // cleanSpec, not the raw reader: the era becomes a class name on every frame
  // and the print sheet's markup, and the file that named it may not be ours.
  const deckSpecLine = deckRuntime ? deckRuntime.parseSpec(markdown) : null;
  clioStageState.deckSpec = deckRuntime
    ? deckSpecLine
      ? deckRuntime.cleanSpec(deckSpecLine)
      : deckRuntime.defaultSpec()
    : null;
  clioStageState.index = 0;
  clioStageState.mode = "slide";
  clioStageState.startedAt = 0;
  window.clearInterval(clioStageState.timerId);

  if (!parsed) {
    const message =
      currentLanguage === "zh"
        ? `${title}: 这不是有效的 Marp-style slides.md。`
        : `${title}: This is not a valid Marp-style slides.md document.`;
    renderClioStageEmpty(message);
    setStatus(message);
    return false;
  }

  const valid = await ensureSlidesMarkdownValidForExport(markdown, title, markdown, { open: true });
  if (!valid) {
    renderClioStageEmpty(
      currentLanguage === "zh" ? "slides.md 未通过本地校验。" : "slides.md did not pass local validation.",
    );
    return false;
  }

  clioStageState.parsed = parsed;
  renderClioStage();
  // The ask bar reads the deck now, not at the next menu pass.
  if (typeof refreshAskBar === "function") refreshAskBar("clioStage");
  setStatus(tr("cliostage_opened", title));
  return true;
}

// A saved deck from a folder: the file is the deck, edits save back into it.

function openClioStageFile(file: ChatFileRecord | null | undefined): Promise<boolean> {
  if (!file?.body) return Promise.resolve(false);
  return openClioStage({
    markdown: file.body,
    title: file.name,
    sourceKind: "teachText",
    sourceItemId: file.id,
    temporary: false,
  });
}

async function openClioStage(source: ClioStageSourceInput | null = null): Promise<boolean> {
  window.AISystem6WindowManager.openWindow("clioStage");
  if (!source?.markdown) {
    if (clioStageState.pending) renderClioStagePending();
    else if (!clioStageState.parsed) renderClioStageEmpty();
    return false;
  }
  // A drafted deck asked before it started drafting; anything else replacing
  // an unsaved draft asks now.
  if (!source.temporary && !(await confirmDiscardClioStageDraft())) return false;
  return loadClioStageSource(source);
}

function handleClioStageKeydown(event: KeyboardEvent): void {
  if (!clioStageState.parsed || !["slide", "cue"].includes(clioStageState.mode)) return;
  // The show layer owns the keyboard while it is up: its own listener turns
  // the pages and ends the show, so the window route stands down (N6).
  if (clioStageShow.active) return;
  const win = window.AISystem6WindowManager.getWindow("clioStage");
  if (!win || win.classList.contains("is-hidden") || !win.classList.contains("is-active")) return;
  const nativeApi = window.AISystem6ClioStageNative as ClioStageNativeApi | undefined;
  if (getActiveEditableElement() || nativeApi?.current?.()) return;
  // N11: the desk's own clipboard — ⌘C copies the selected 文字条, ⌘V pastes a
  // ClioChart region or ClioWrite paragraphs onto the page. While an edit
  // session holds the caret (the guard above) both keys stay the browser's.
  if (clioStageSelectionKey(event) && !event.altKey && !event.shiftKey) {
    const key = String(event.key || "").toLowerCase();
    if (key === "c") {
      event.preventDefault();
      clioStageClipboardCopy();
      return;
    }
    if (key === "v") {
      event.preventDefault();
      clioStageClipboardPaste();
      return;
    }
  }
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    showClioStageSlide(clioStageState.index - 1);
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    showClioStageSlide(clioStageState.index + 1);
  }
}

async function askClioStageQuestion(event?: Event | null): Promise<void> {
  event?.preventDefault();
  const els = clioStageElements();
  const question = (els.question?.value || "").trim();
  if (!question) return;
  const parsed = clioStageState.parsed;
  const source = clioStageState.source;
  if (!parsed || !source?.markdown) {
    setStatus(tr("clio_stage_no_slides"));
    return;
  }

  const zh = currentLanguage === "zh";
  const currentSlide = clioStageRenderableSlideMarkdown(parsed.slides[clioStageState.index] || "");
  const prompt = [
    resolveWritingRoutePrompt("other-apps.clio-stage-source-question", zh ? "zh" : "en"),
    typeof sideAskAnswerStyleInstruction === "function"
      ? sideAskAnswerStyleInstruction()
      : zh
        ? "回答要短、自然，不要写审稿报告。"
        : "Be brief and natural; do not write a review report.",
    typeof ragGroundingInstruction === "function"
      ? ragGroundingInstruction(zh ? "幻灯片" : "The slide deck")
      : zh
        ? "幻灯片是主要依据，不是回答边界；请区分原文、推断和需要核对的部分。"
        : "The deck is primary grounding, not the answer boundary; distinguish source text, inference, and points to check.",
    "",
    `${zh ? "用户问题" : "Question"}:\n${question}`,
    "",
    `${zh ? "当前页" : "Current slide"}: ${clioStageState.index + 1} / ${parsed.slides.length}`,
    currentSlide ? `${zh ? "当前页内容" : "Current slide content"}:\n${currentSlide}` : "",
    "",
    `${zh ? "幻灯片文件" : "Deck"}: ${source.title || tr("clio_stage_label")}`,
    "完整 Marp slides.md（按预算裁剪）:",
    clipContextContent(source.markdown, 12000),
  ]
    .filter(Boolean)
    .join("\n");

  let paired: unknown;
  if (typeof arrangeClioStageAssistantSplit === "function") {
    paired = await arrangeClioStageAssistantSplit();
  } else {
    await window.AISystem6WindowManager.openWindow("assistant");
    paired = true;
  }
  if (!paired) return;
  if (els.question) els.question.value = "";
  markAskBarSent("clioStage");
  setStatus(tr("clio_stage_question_sent"));
  await submitUserText(prompt, {
    displayText: `${tr("clio_stage_label")}: ${question}`,
    skipContext: true,
    taskKind: "clio-stage",
  });
}

// The whole slides.md goes with every question, with the current slide called
// out (see askClioStageQuestion) — the scope row says both.
// The deck as a PDF: one page per slide, the deck's own era CSS inline, the
// deck title and page number in the footer. Same shape as DocMap's print sheet
// (a standalone document written into a popup, then the browser's own print).
// The print sheet: the one HTML both the PDF and Print Preview show, so what
// the writer previews is exactly what the PDF will be.
function clioStagePrintSheet(): {
  runtime: ClioStageSlideThemesRuntime;
  spec: ClioStageDeckSpec;
  html: string;
} | null {
  const runtime = clioStageDeckRuntime();
  const markdown = clioStageState.source?.markdown || "";
  if (!runtime || !markdown.trim() || !clioStageState.parsed?.slides?.length) return null;
  const spec = clioStageState.deckSpec || runtime.parseSpec(markdown) || runtime.defaultSpec();
  return {
    runtime,
    spec,
    html: runtime.printHtml({ title: clioStageState.source?.title || tr("clio_stage_label"), markdown, spec }),
  };
}

function renderClioStagePrint(): void {
  const els = clioStageElements();
  const sheet = clioStagePrintSheet();
  if (!els.viewport || !sheet) {
    renderClioStageEmpty();
    return;
  }
  clioStageEndSession();
  els.viewport.className = "clio-stage-viewport clio-stage-print-mode";
  const frame = document.createElement("iframe");
  frame.className = "clio-stage-print-preview";
  frame.title = tr("clio_stage_print_preview");
  // The sheet is shown, never run: no script in it executes here.
  frame.setAttribute("sandbox", "");
  els.viewport.replaceChildren(frame);
  // The sheet's pages are printed millimetres; on screen they are zoomed to
  // the window's width so a whole page shows. The zoom is screen-only.
  const size = sheet.runtime.printSizes[sheet.spec.canvas] ??
    sheet.runtime.printSizes["16:9"] ?? { css: "338.7mm 190.5mm", width: 338.7, height: 190.5 };
  const zoom = Math.max(0.2, Math.min(1, (frame.clientWidth - 32) / (size.width * 3.78)));
  frame.srcdoc = sheet.html.replace(
    /<\/head>/i,
    `<style>@media screen { html { zoom: ${zoom.toFixed(3)}; } }</style></head>`,
  );
  syncClioStageControls();
}

function clioStageExportPdf(): boolean {
  const sheet = clioStagePrintSheet();
  if (!sheet) {
    setStatus(tr("clio_stage_empty"));
    return false;
  }
  const { runtime, spec, html } = sheet;
  const sizes = runtime.printSizes[spec.canvas] ??
    runtime.printSizes["16:9"] ?? { css: "338.7mm 190.5mm", width: 338.7, height: 190.5 };
  const popup = window.open(
    "",
    "_blank",
    `width=${Math.round(sizes.width * 3.6)},height=${Math.round(sizes.height * 3.6)}`,
  );
  if (!popup) {
    const blocked = tr("clio_stage_pdf_blocked");
    setStatus(blocked);
    pushSystemNotification(blocked, { state: "failed" });
    return false;
  }
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  setStatus(tr("clio_stage_pdf_ready", clioStageState.parsed?.slides.length || 0, spec.canvas));
  setTimeout(() => {
    try {
      popup.focus();
      popup.print();
    } catch (_error) {
      setStatus(tr("clio_stage_pdf_blocked"));
    }
  }, 140);
  return true;
}

function describeClioStageAskScope(): { ready: boolean; object?: string; range?: string } {
  const slides = clioStageState.parsed?.slides;
  const source = clioStageState.source;
  if (!slides?.length || !source?.markdown || clioStageState.streaming) {
    return { ready: false };
  }
  return {
    ready: true,
    object: source.title || tr("clio_stage_label"),
    range: `${tr("ask_scope_whole_deck")} · ${clioStageState.index + 1} / ${slides.length}`,
  };
}

// The deck as a DocMap source. slides.md is Markdown, so the map is the deck's
// own structure — no conversion, and the handoff sits with the question the way
// Reader's and Time Machine's do.
function clioStageDocMapSource(): ClioStageDocMapSource | null {
  const markdown = clioStageState.source?.markdown || "";
  if (!markdown.trim()) return null;
  return docMapSourceWithRange({
    text: markdown,
    label: clioStageState.source?.title || tr("clio_stage_label"),
    scope: "clioStage",
    threshold: typeof docMapMinDocumentChars === "number" ? docMapMinDocumentChars : 0,
  }) as ClioStageDocMapSource | null;
}

function makeClioStageDocMap(): unknown {
  return withDocMap(() => window.makeDocMapFromCurrentSource(clioStageDocMapSource() || { text: "", scope: "clioStage" }));
}

// --- editing the deck on the page --------------------------------------------
// Slide View is where a deck is edited: text in place, the page list in the rail,
// the layout in the toolbar, blocks placed by hand. Every edit is a new Markdown
// text for the whole deck -- the page-block model in slide-themes.js does the
// rewriting -- so Source View, the saved file and the undo history all read one
// string. Cue View and a deck still arriving are for looking at, not editing.

const CLIO_STAGE_HISTORY_LIMIT = 100;
const CLIO_STAGE_TYPING_PAUSE_MS = 600;
let clioStageSaveTimer = 0;

/** The block or list item being typed in, with the listeners it was given. */
let clioStageSession: ClioStageEditSession | null = null;

/** The current page's blocks, their placement, and the canvas they sit on. */
let clioStageSlideContext: ClioStageSlideContext | null = null;
let clioStageDragFrom = -1;

function clioStageModel(): ClioStageDeckModel | null {
  return clioStageDeckRuntime()?.model || null;
}

function clioStageCanEdit(): boolean {
  const source = clioStageState.source;
  // The show is a read-only projection: while its layer is up, every edit
  // command is refused at this one door (N6). The overview edits the deck's
  // structure (the one-step reorder), so it is an editing view like Slide View.
  return !!(
    clioStageState.parsed &&
    source?.markdown &&
    ["slide", "overview"].includes(clioStageState.mode) &&
    !source.streaming &&
    !clioStageShow.active &&
    clioStageModel()
  );
}

function clioStageCurrentPage(): string | null {
  const source = clioStageState.source;
  const model = clioStageModel();
  return model && source?.markdown ? model.page(source.markdown, clioStageState.index) : null;
}

function clioStageCurrentPlacement(): ClioStagePlacementMap {
  const page = clioStageCurrentPage();
  const model = clioStageModel();
  if (page === null || !model) return {};
  return model.parsePlacement(page, clioStageState.parsed?.size);
}

// --- history: whole-deck snapshots (app/core/edit-history.js) -----------------
function clioStageNewHistory(): ClioStageEditHistory | null {
  return window.AISystem6EditHistory.createEditHistory({
    read: () => clioStageState.source?.markdown || "",
    write: (snapshot: string) => clioStageApplyMarkdown(snapshot, { record: false }),
    limit: CLIO_STAGE_HISTORY_LIMIT,
  });
}

function clioStagePushHistory(markdown: string, label = "edit_step_change"): void {
  if (markdown) clioStageState.history?.record(label, markdown);
}

function clioStageCanUndo(): boolean {
  return !!clioStageState.history?.canUndo() && !clioStageState.source?.streaming;
}

function clioStageCanRedo(): boolean {
  return !!clioStageState.history?.canRedo() && !clioStageState.source?.streaming;
}

function clioStageStepHistory(command: ClioStageHistoryCommand): boolean {
  const history = clioStageState.history;
  if (!history || !clioStageState.source?.markdown || clioStageState.source.streaming) return false;
  // Typing still open is committed first, so it is a step of its own.
  clioStageEndSession();
  if (!history[command]()) {
    setStatus(tr(command === "undo" ? "clio_stage_nothing_to_undo" : "clio_stage_nothing_to_redo"));
    return false;
  }
  if (typeof updateMenuState === "function") updateMenuState();
  return true;
}

const undoClioStage = () => clioStageStepHistory("undo");
const redoClioStage = () => clioStageStepHistory("redo");

// A mounted pptx (clio-stage-native.js) owns the window: Edit › Undo is its adapter's history.

// --- writing the deck back ------------------------------------------------------
function clioStageSourceFile(): ChatFileRecord | null {
  const id = clioStageState.source?.sourceItemId;
  return id && typeof chatFiles !== "undefined" ? chatFiles.find((entry) => entry.id === id) || null : null;
}

function clioStageWriteFileBody(file: ChatFileRecord, body: string): void {
  file.body = body;
  file.updatedAt = new Date().toISOString();
  if (typeof markDeskDirty === "function") markDeskDirty("chatFiles", file.id);
  if (typeof window.AISystem6DeskState?.saveDeskState === "function") window.AISystem6DeskState.saveDeskState();
  if (typeof renderDocuments === "function") renderDocuments();
  if (typeof renderProjectDisks === "function") renderProjectDisks();
}

// A temporary draft stays temporary and a copy (Reader, a chart) stays in this
// window; only a deck that is a project document is written to its file.

function clioStagePersist(mode: ClioStageSaveMode | undefined): void {
  const source = clioStageState.source;
  if (!source || source.temporary || source.streaming) return;
  if (!clioStageSourceFile()) {
    if (!source.copyNoted) {
      source.copyNoted = true;
      setStatus(tr("clio_stage_edit_copy_only"));
    }
    return;
  }
  window.clearTimeout(clioStageSaveTimer);
  if (mode === "debounce") {
    clioStageSaveTimer = window.setTimeout(clioStageFlushPersist, CLIO_STAGE_TYPING_PAUSE_MS);
    return;
  }
  clioStageFlushPersist();
}

function clioStageFlushPersist(): void {
  window.clearTimeout(clioStageSaveTimer);
  clioStageSaveTimer = 0;
  const source = clioStageState.source;
  const file = clioStageSourceFile();
  if (!file || !source || source.temporary || source.streaming || file.body === source.markdown) return;
  clioStageWriteFileBody(file, source.markdown);
}

// The one door every edit passes through. `render: false` is for typing, where
// the element the writer is in must not be replaced under them.

function clioStageApplyMarkdown(
  next: string,
  { index, record = true, label, render = true, save = "now" }: ClioStageApplyMarkdownOptions = {},
): boolean {
  const source = clioStageState.source;
  if (!source || !next || next === source.markdown) return false;
  const parsed = parseClioStageMarpDocument(next);
  if (!parsed) return false;
  if (record) clioStagePushHistory(source.markdown, label);
  const previousIndex = clioStageState.index;
  source.markdown = next;
  clioStageState.editRevision += 1;
  clioStageState.parsed = parsed;
  clioStageState.index = Math.max(0, Math.min(parsed.slides.length - 1, index === undefined ? previousIndex : index));
  if (clioStageState.index !== previousIndex) clioStageState.selected = -1;
  clioStagePersist(save);
  if (render) renderClioStage();
  else {
    syncClioStageControls();
    clioStageRefreshRail();
  }
  if (typeof updateMenuState === "function") updateMenuState();
  return true;
}

// One page's new text written through the deck model into the live deck: a page
// the model refuses (an index the deck no longer has) lands nothing.
function clioStageApplyPage(index: number, pageText: string, options?: ClioStageApplyMarkdownOptions): boolean {
  const markdown = clioStageState.source?.markdown;
  const model = clioStageModel();
  if (!markdown || !model) return false;
  const next = model.withPage(markdown, index, pageText);
  return next === null ? false : clioStageApplyMarkdown(next, options);
}

// --- the page list ----------------------------------------------------------------

function clioStageEditDeck(change: ClioStageDeckChange, options?: ClioStageApplyMarkdownOptions): boolean {
  const source = clioStageState.source;
  const model = clioStageModel();
  if (!clioStageCanEdit() || !model || !source) return false;
  clioStageEndSession();
  const next = change(model, source.markdown);
  return next ? clioStageApplyMarkdown(next, options) : false;
}

// --- N11: the desk's own clipboard (features/clioworks-clipboard.js) ------------
// A selected 文字条 copies as a stage-text snapshot (its lines, plus where they
// came from); a paste appends to the current page — a ClioChart region as one
// GFM 表格 block, ClioWrite paragraphs as one 文字条 each (一段一条). Both are
// one named step in the deck's own history; the status line says the source.
function clioStageDeskClipboard(): ClioStageDeskClipboardApi | null {
  return (window.AISystem6ClioworksClipboard as ClioStageDeskClipboardApi | undefined) || null;
}

function clioStageSelectionKey(event: KeyboardEvent): boolean {
  const useMeta =
    typeof shortcutUsesCommandKey === "function"
      ? shortcutUsesCommandKey()
      : /mac|iphone|ipad/i.test(String(typeof navigator !== "undefined" && (navigator.platform || "")));
  return useMeta ? !!event.metaKey && !event.ctrlKey : !!event.ctrlKey && !event.metaKey;
}
function clioStageClipboardCopy(): void {
  const clip = clioStageDeskClipboard();
  const source = clioStageState.source;
  if (!clip || !clioStageCanEdit() || clioStageState.selected < 0 || !source) return;
  const model = clioStageModel();
  const page = clioStageCurrentPage();
  if (!model || page === null) return;
  const content = model.contentBlocks(model.parseBlocks(page));
  const entry = content[clioStageState.selected];
  if (!entry) return;
  const block = entry.block;

  let lines: string[] = [];
  if (block.type === "list" && Array.isArray(block.items)) lines = block.items.map((item) => item.text);
  else if (block.type === "paragraph" || block.type === "heading" || block.type === "quote")
    lines = String(block.text || "").split("\n");
  lines = lines.map((line) => String(line || "").trim()).filter(Boolean);
  if (!lines.length) return;
  const pageAt = clioStageState.index + 1;
  clip.put(
    "stage-text",
    { lines, page: clioStageState.index },
    {
      appId: "clioStage",
      fileId: source.sourceItemId ? String(source.sourceItemId) : source.title || "",
      fileName: source.title || "",
      range: `p${pageAt}#${entry.at}`,
    },
  );
  // The system clipboard gets the two public flavours, so an outside paste still has the words.
  clip.writeSystem(clip.plainOf(clip.peek()), clip.htmlOf(clip.peek())).then(() => {});
  setStatus(tr("clioworks_clip_copied", lines.join(" ").slice(0, 40)));
}

function clioStageAppendBlocks(raw: string): string | null {
  const model = clioStageModel();
  const markdown = clioStageState.source?.markdown;
  const page = clioStageCurrentPage();
  if (!model || !markdown || page === null || !raw) return null;
  const head = page.replace(/\s*$/, "");
  return model.withPage(markdown, clioStageState.index, `${head}${head ? "\n\n" : ""}${raw}\n`);
}
function clioStageClipboardPaste(): void {
  const clip = clioStageDeskClipboard();
  if (!clip || !clioStageCanEdit()) return;
  const entry = clip.peek();
  if (!entry) return; // an empty desk board keeps today's behaviour
  const model = clioStageModel();
  if (!model) return;
  const from = entry.source;
  const note = () => setStatus(tr("clioworks_clip_pasted", from.fileName || from.fileId, from.range));
  if (entry.kind === "chart-region") {
    const rows = (entry.snapshot.rows || []).map((row) => row.map((cell) => cell?.text || ""));
    const table = clioStageTableMarkdown(rows);
    if (table && clioStageEditDeck(() => clioStageAppendBlocks(table), { label: "edit_step_paste_table" })) note();
    return;
  }
  if (entry.kind === "write-blocks") {
    // 一段一条: each paragraph a 文字条 of its own; a table in the copy lands
    // as one GFM 表格 block, the same shape a ClioChart region takes.

    const parts: string[] = [];
    for (const block of entry.snapshot.blocks || []) {
      if (!block) continue;
      if (block.t === "tbl") {
        const rows = (block.rows || []).map((row) =>
          (row.cells || []).map((cell) =>
            (cell.blocks || [])
              .map((paragraph) =>
                (paragraph.runs || []).map((run) => (run && run.t === "text" ? run.text : "")).join(""),
              )
              .join(" "),
          ),
        );
        const table = clioStageTableMarkdown(rows);
        if (table) parts.push(table);
        continue;
      }
      const text = (block.runs || [])
        .map((run) => (run && run.t === "text" ? run.text : ""))
        .join("")
        .trim();
      if (text) parts.push(model.escapeText(text));
    }
    if (
      parts.length &&
      clioStageEditDeck(() => clioStageAppendBlocks(parts.join("\n\n")), { label: "edit_step_paste_items" })
    )
      note();
  }
}

function clioStageAddSlide(): boolean {
  return clioStageEditDeck(
    (model, markdown) => model.addPage(markdown, clioStageState.index, tr("clio_stage_new_slide_title")),
    { index: clioStageState.index + 1, label: "edit_step_add_page" },
  );
}

function clioStageDuplicateSlide(): boolean {
  return clioStageEditDeck((model, markdown) => model.duplicatePage(markdown, clioStageState.index), {
    index: clioStageState.index + 1,
    label: "edit_step_duplicate",
  });
}

function clioStageDeleteSlide(): boolean {
  const parsed = clioStageState.parsed;
  if (!parsed) return false;
  if (clioStageCanEdit() && parsed.slides.length < 2) {
    setStatus(tr("clio_stage_last_slide_kept"));
    return false;
  }
  return clioStageEditDeck((model, markdown) => model.deletePage(markdown, clioStageState.index), {
    index: Math.min(clioStageState.index, parsed.slides.length - 2),
    label: "edit_step_delete_page",
  });
}

function clioStageMovePage(from: number, to: number): boolean {
  const current = clioStageState.index;
  const following =
    from === current
      ? to
      : from < current && to >= current
        ? current - 1
        : from > current && to <= current
          ? current + 1
          : current;
  return clioStageEditDeck((model, markdown) => model.movePage(markdown, from, to), {
    index: following,
    label: "edit_step_move_page",
  });
}

function clioStageSetLayout(layoutId: string): boolean {
  return clioStageEditDeck(
    (model, markdown) => {
      const page = model.page(markdown, clioStageState.index);
      return page === null ? null : model.withPage(markdown, clioStageState.index, model.withLayout(page, layoutId));
    },
    { label: "edit_step_layout" },
  );
}

function clioStageSetPlacement(placement: ClioStagePlacementMap): boolean {
  return clioStageEditDeck(
    (model, markdown) => {
      const page = model.page(markdown, clioStageState.index);
      const parsed = clioStageState.parsed;
      if (page === null || !parsed) return null;
      return model.withPage(markdown, clioStageState.index, model.withPlacement(page, placement, parsed.size));
    },
    { label: "edit_step_move" },
  );
}

function clioStageResetPlacement(): boolean {
  if (!Object.keys(clioStageCurrentPlacement()).length) return false;
  clioStageState.selected = -1;
  return clioStageSetPlacement({});
}

function clioStageBuildRail(): HTMLElement {
  const parsed = clioStageState.parsed;
  const runtime = clioStageDeckRuntime();
  const editable = clioStageCanEdit();
  const layouts: ClioStageLayoutDescriptor[] = runtime ? runtime.layoutList() : [];
  const rail = document.createElement("nav");
  rail.className = "clio-stage-rail";
  rail.setAttribute("aria-label", tr("clio_stage_rail_label"));
  // No deck parsed, no page list: every caller draws the empty stage instead.
  if (!parsed) return rail;
  const tools = document.createElement("div");
  tools.className = "clio-stage-rail-tools";
  const actions: ReadonlyArray<readonly [string, string, string, () => boolean]> = [
    ["add", "clio_stage_rail_add", "clio_stage_slide_add", clioStageAddSlide],
    ["duplicate", "clio_stage_rail_duplicate", "clio_stage_slide_duplicate", clioStageDuplicateSlide],
    ["delete", "clio_stage_rail_delete", "clio_stage_slide_delete", clioStageDeleteSlide],
  ];
  actions.forEach(([id, label, title, run]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn mini-btn clio-stage-rail-button";
    button.dataset.clioStageRail = id;
    button.textContent = tr(String(label || ""));
    button.title = tr(String(title || ""));
    button.setAttribute("aria-label", tr(String(title || "")));
    button.disabled = !editable || (id === "delete" && parsed.slides.length < 2);
    button.addEventListener("click", run);
    tools.append(button);
  });
  const list = document.createElement("ol");
  list.className = "clio-stage-thumbs";
  parsed.slides.forEach((slide, index) => {
    const classes = runtime ? runtime.pageClasses(slide) : { layout: "", surface: "" };
    const layout = layouts.find((entry) => entry.id === classes.layout);
    const surface = classes.surface || layout?.surface || "";
    const title = clioStageThumbTitle(slide) || tr("untitled");
    const item = document.createElement("li");
    item.className = "clio-stage-thumb-item";
    if (clioStageState.streaming && index >= clioStageState.arrivedFrom) item.classList.add("is-arriving");
    const thumb = document.createElement("button");
    thumb.type = "button";
    thumb.className = "clio-stage-thumb";
    thumb.dataset.surface = surface;
    thumb.setAttribute("aria-label", tr("clio_stage_thumb_label", index + 1, title));
    if (index === clioStageState.index) thumb.setAttribute("aria-current", "true");
    const number = document.createElement("span");
    number.className = "clio-stage-thumb-number";
    number.textContent = String(index + 1);
    const name = document.createElement("span");
    name.className = "clio-stage-thumb-title";
    name.textContent = title;
    const kind = document.createElement("span");
    kind.className = "clio-stage-thumb-layout";
    kind.textContent = layout ? clioStageLayoutLabel(layout) : "";
    thumb.append(number, name, kind);
    thumb.addEventListener("click", () => showClioStageSlide(index));
    if (editable) {
      // Alt + arrow moves the page: the same reorder, for a keyboard.
      thumb.addEventListener("keydown", (event: KeyboardEvent) => {
        if (!event.altKey || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
        event.preventDefault();
        const to = index + (["ArrowUp", "ArrowLeft"].includes(event.key) ? -1 : 1);
        if (to >= 0 && to < parsed.slides.length) clioStageMovePage(index, to);
      });
      item.draggable = true;
      item.addEventListener("dragstart", (event: DragEvent) => {
        clioStageDragFrom = index;
        event.dataTransfer?.setData("text/plain", String(index));
        if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
      });
      item.addEventListener("dragend", () => {
        clioStageDragFrom = -1;
        list.querySelectorAll(".is-drop-before, .is-drop-after").forEach((node) => {
          node.classList.remove("is-drop-before", "is-drop-after");
        });
      });
      item.addEventListener("dragover", (event: DragEvent) => {
        if (clioStageDragFrom < 0) return;
        event.preventDefault();
        const box = item.getBoundingClientRect();
        const across = window.getComputedStyle(list).flexDirection === "row";
        const after = across ? event.clientX - box.left > box.width / 2 : event.clientY - box.top > box.height / 2;
        item.classList.toggle("is-drop-after", after);
        item.classList.toggle("is-drop-before", !after);
      });
      item.addEventListener("dragleave", () => item.classList.remove("is-drop-before", "is-drop-after"));
      item.addEventListener("drop", (event: DragEvent) => {
        if (clioStageDragFrom < 0) return;
        event.preventDefault();
        const from = clioStageDragFrom;
        const after = item.classList.contains("is-drop-after");
        clioStageDragFrom = -1;
        let to = index + (after ? 1 : 0);
        if (from < to) to -= 1;
        if (to !== from) clioStageMovePage(from, to);
        else item.classList.remove("is-drop-before", "is-drop-after");
      });
    }
    item.append(thumb);
    list.append(item);
  });
  rail.append(tools, list);
  return rail;
}

// Titles and counts change while the writer types; the rail follows without
// being rebuilt around the focused text.
function clioStageRefreshRail(): void {
  const viewport = clioStageElements().viewport;
  const old = viewport?.querySelector<HTMLElement>(".clio-stage-rail");
  if (!old || !clioStageState.parsed) return;
  const scroller = old.querySelector<HTMLElement>(".clio-stage-thumbs");
  const left = scroller?.scrollLeft || 0;
  const top = scroller?.scrollTop || 0;
  const fresh = clioStageBuildRail();
  old.replaceWith(fresh);
  const next = fresh.querySelector<HTMLElement>(".clio-stage-thumbs");
  if (next) {
    next.scrollLeft = left;
    next.scrollTop = top;
  }
  clioStageRevealThumb(fresh);
}

function clioStageRevealThumb(rail: HTMLElement | null): void {
  const list = rail?.querySelector<HTMLElement>(".clio-stage-thumbs");
  const current = list?.querySelector<HTMLElement>("[aria-current]")?.parentElement;
  if (!list || !current) return;
  if (current.offsetTop < list.scrollTop) list.scrollTop = current.offsetTop;
  else if (current.offsetTop + current.offsetHeight > list.scrollTop + list.clientHeight)
    list.scrollTop = current.offsetTop + current.offsetHeight - list.clientHeight;
  if (current.offsetLeft < list.scrollLeft) list.scrollLeft = current.offsetLeft;
  else if (current.offsetLeft + current.offsetWidth > list.scrollLeft + list.clientWidth)
    list.scrollLeft = current.offsetLeft + current.offsetWidth - list.clientWidth;
}

// --- layout select and Reset Layout, summoned with the module ----------------------
function clioStageEnsureEditControls(): void {
  if (document.querySelector("#clio-stage-layout")) return;
  const toolbar = document.querySelector(".clio-stage-toolbar");
  if (!toolbar) return;
  const field = document.createElement("span");
  field.className = "clio-stage-layout-field";
  field.setAttribute("role", "group");
  field.setAttribute("aria-labelledby", "clio-stage-layout-label");
  field.hidden = true;
  const label = document.createElement("span");
  label.id = "clio-stage-layout-label";
  label.className = "clio-stage-layout-label";
  const wrap = document.createElement("span");
  wrap.className = "select-wrap";
  const select = document.createElement("select");
  select.id = "clio-stage-layout";
  select.addEventListener("change", () => {
    if (select.value) clioStageSetLayout(select.value);
  });
  wrap.append(select);
  field.append(label, wrap);
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "btn clio-stage-reset-layout";
  reset.id = "clio-stage-reset-layout";
  reset.hidden = true;
  reset.addEventListener("click", clioStageResetPlacement);
  toolbar.append(field, reset);
}

function clioStageSyncEditControls(): void {
  const select = document.querySelector<HTMLSelectElement>("#clio-stage-layout");
  const reset = document.querySelector<HTMLButtonElement>("#clio-stage-reset-layout");
  if (!select || !reset) return;
  const field = select.closest<HTMLElement>(".clio-stage-layout-field");
  const show = clioStageCanEdit();
  if (field) field.hidden = !show;
  reset.hidden = !show || !Object.keys(clioStageCurrentPlacement()).length;
  if (!show) return;
  const runtime = clioStageDeckRuntime();
  const parsed = clioStageState.parsed;
  if (!runtime || !parsed) return;
  if (select.dataset.language !== currentLanguage) {
    select.dataset.language = currentLanguage;
    const none = document.createElement("option");
    none.value = "";
    none.textContent = tr("clio_stage_layout_none");
    select.replaceChildren(
      none,
      ...runtime.layoutList().map((layout) => {
        const option = document.createElement("option");
        option.value = layout.id;
        option.textContent = clioStageLayoutLabel(layout);
        return option;
      }),
    );
    const layoutLabel = document.querySelector<HTMLElement>("#clio-stage-layout-label");
    if (layoutLabel) layoutLabel.textContent = tr("clio_stage_layout_label");
    select.setAttribute("aria-label", tr("clio_stage_layout_label"));
    reset.textContent = tr("clio_stage_reset_layout");
    if (typeof initSystemSelectControls === "function") initSystemSelectControls();
  }
  const page = parsed.slides[clioStageState.index] || "";
  select.value = runtime.pageClasses(page).layout || "";
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
}

// --- the slide: blocks, selection, text in place -------------------------------------
const CLIO_STAGE_BLOCK_TAGS: Record<string, RegExp> = {
  heading: /^H[1-6]$/,
  paragraph: /^P$/,
  image: /^P$/,
  list: /^[UO]L$/,
  quote: /^BLOCKQUOTE$/,
  table: /^TABLE$/,
  fence: /^PRE$/,
};

// Rendered children and source blocks pair by position. A page whose rendering
// does not line up one for one (raw HTML, a setext heading) stays view-only
// rather than editing the wrong block.

function clioStageBindSlideBlocks(frame: HTMLElement, body: HTMLElement): void {
  clioStageSlideContext = null;
  const model = clioStageModel();
  const source = clioStageState.source;
  const parsed = clioStageState.parsed;
  const page = model && source?.markdown ? model.page(source.markdown, clioStageState.index) : null;
  if (!model || page === null || !parsed) return;
  const content = model.contentBlocks(model.parseBlocks(page));
  // The page's own header and footer are not blocks of its text.
  const kids = Array.from(body.children).filter((element) => !element.matches(".slide-print-head, .slide-print-foot"));
  const lines = (block: ClioStagePageBlock): string => block.raw.split("\n")[0] ?? "";
  const fits =
    kids.length === content.length &&
    kids.every((element, at) => {
      const entry = content[at];
      if (!entry) return false;
      const block = entry.block;
      const pattern =
        CLIO_STAGE_BLOCK_TAGS[block.type] ||
        (/^\s*(`{3,}|~{3,})/.test(lines(block)) ? CLIO_STAGE_BLOCK_TAGS.fence : null);
      return !pattern || pattern.test(element.tagName);
    });
  if (!fits) return;
  const size = parsed.size;
  const box = model.placementCanvas(size);
  const placement = model.parsePlacement(page, size);
  // A placed block already stands where the sheet prints it (the page markup
  // carries its position); only its number is added here.
  kids.forEach((element, at) => {
    if (element instanceof HTMLElement) element.dataset.clioBlock = String(at);
  });
  clioStageSlideContext = { content, placement, box };
  if (clioStageCanEdit()) {
    frame.classList.add("is-editable");
    frame.addEventListener("click", (event) => clioStageFrameClick(event, frame));
  }
}

// Inline, because the deck's own rules give a paragraph a footnote margin and a
// text measure, and a placed block means exactly the position and width it says.

function clioStageStylePlaced(
  element: HTMLElement,
  entry: ClioStagePlacementEntry,
  box: ClioStagePlacementCanvas,
): void {
  element.classList.add("clio-stage-placed");
  element.style.position = "absolute";
  element.style.margin = "0";
  element.style.maxWidth = "none";
  element.style.boxSizing = "border-box";
  element.style.left = `${(entry.x / box.width) * 100}%`;
  element.style.top = `${(entry.y / box.height) * 100}%`;
  if (typeof entry.w === "number") element.style.width = `${(entry.w / box.width) * 100}%`;
  else element.style.removeProperty("width");
}

// Where the frame is on the screen, and how many screen pixels one slide unit is.
// The frame itself is never scaled by the fit (that scales its body), but the
// window may be, so the measured box is compared with the layout box.

function clioStageFrameMetrics(frame: HTMLElement): ClioStageFrameMetrics | null {
  const model = clioStageModel();
  if (!model) return null;
  const box = model.placementCanvas(clioStageState.parsed?.size);
  const rect = frame.getBoundingClientRect();
  const k = frame.offsetWidth ? rect.width / frame.offsetWidth : 1;
  return {
    box,
    k,
    originX: rect.left + frame.clientLeft * k,
    originY: rect.top + frame.clientTop * k,
    unitX: (frame.clientWidth * k) / box.width,
    unitY: (frame.clientHeight * k) / box.height,
  };
}

function clioStageFrameClick(event: MouseEvent, frame: HTMLElement): void {
  const target = event.target;
  const clicked = target instanceof Element ? target : null;
  if (clicked?.closest(".clio-stage-handles") || !clioStageCanEdit()) return;
  const block = clicked?.closest<HTMLElement>("[data-clio-block]");
  if (!block || !frame.contains(block)) {
    clioStageEndSession();
    clioStageSelectBlock(frame, -1);
    return;
  }
  clioStageSelectBlock(frame, Number(block.dataset.clioBlock));
  clioStageBeginEdit(block, event);
}

function clioStageSelectBlock(frame: HTMLElement, index: number): void {
  clioStageState.selected = index;
  frame.querySelectorAll(".is-block-selected").forEach((element) => {
    element.classList.remove("is-block-selected");
  });
  const element = index >= 0 ? frame.querySelector<HTMLElement>(`[data-clio-block="${index}"]`) : null;
  element?.classList.add("is-block-selected");
  clioStageDrawHandles(frame, element);
}

function clioStageRedrawSelection(): void {
  const frame = clioStageFrameElement();
  if (!frame || clioStageState.selected < 0) return;
  clioStageDrawHandles(frame, frame.querySelector<HTMLElement>(`[data-clio-block="${clioStageState.selected}"]`));
}

/** The handles layer over the selected block: one to move it, one for its width. */
function clioStageBuildHandleLayer(frame: HTMLElement): HTMLElement {
  const layer = document.createElement("div");
  layer.className = "clio-stage-handles";
  const handles: ReadonlyArray<"move" | "width"> = ["move", "width"];
  handles.forEach((mode) => {
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = `clio-stage-handle clio-stage-handle-${mode}`;
    handle.setAttribute("aria-label", tr(mode === "move" ? "clio_stage_handle_move" : "clio_stage_handle_width"));
    handle.addEventListener("pointerdown", (event) => clioStageStartDrag(event, frame, mode));
    layer.append(handle);
  });
  frame.append(layer);
  return layer;
}

function clioStageDrawHandles(frame: HTMLElement, element: HTMLElement | null): void {
  const found = frame.querySelector<HTMLElement>(".clio-stage-handles");
  if (!element || !clioStageSlideContext || !clioStageCanEdit()) {
    found?.remove();
    return;
  }
  const layer = found ?? clioStageBuildHandleLayer(frame);
  const m = clioStageFrameMetrics(frame);
  if (!m) return;
  const rect = element.getBoundingClientRect();
  layer.style.setProperty("--handle-x", `${(rect.left - m.originX) / m.k}px`);
  layer.style.setProperty("--handle-y", `${(rect.top - m.originY) / m.k}px`);
  layer.style.setProperty("--handle-w", `${rect.width / m.k}px`);
  layer.style.setProperty("--handle-h", `${rect.height / m.k}px`);
}

// A block leaves the flow when its handle first moves, not when it is clicked, so
// selecting a block is free. Pointer deltas are screen pixels: dividing by the
// frame's measured unit turns them into slide units whatever the window size,
// the page zoom or the fit the body is currently under.

function clioStageStartDrag(event: PointerEvent, frame: HTMLElement, mode: "move" | "width"): void {
  const index = clioStageState.selected;
  const element = frame.querySelector<HTMLElement>(`[data-clio-block="${index}"]`);
  const context = clioStageSlideContext;
  const model = clioStageModel();
  const parsed = clioStageState.parsed;
  if (!element || !context || !model || !parsed || event.button > 0) return;
  event.preventDefault();
  event.stopPropagation();
  clioStageEndSession();
  const handle = event.currentTarget;
  if (!(handle instanceof HTMLElement)) return;
  handle.setPointerCapture?.(event.pointerId);
  const m = clioStageFrameMetrics(frame);
  if (!m) return;
  if (!m.unitX || !m.unitY) return;
  const rect = element.getBoundingClientRect();
  const existing = context.placement[String(index)];
  const start = existing
    ? { x: existing.x, y: existing.y, w: existing.w === undefined ? rect.width / m.unitX : existing.w }
    : { x: (rect.left - m.originX) / m.unitX, y: (rect.top - m.originY) / m.unitY, w: rect.width / m.unitX };

  let live: ClioStagePlacementEntry | null = null;
  const height = rect.height / m.unitY;
  // The block lines up with the page's edges and centre and with the other
  // blocks (app/core/edit-snap.js); Option held places it freely.
  const unitRect = (other: Element): ClioStageSnapRect => {
    const box = other.getBoundingClientRect();
    return {
      x: (box.left - m.originX) / m.unitX,
      y: (box.top - m.originY) / m.unitY,
      w: box.width / m.unitX,
      h: box.height / m.unitY,
    };
  };
  const snapApi = window.AISystem6EditSnap as ClioStageEditSnapApi | undefined;
  const snapper = snapApi?.createSnapper({
    rects: [...frame.querySelectorAll("[data-clio-block]")].filter((other) => other !== element).map(unitRect),
    frame: { w: m.box.width, h: m.box.height },
    threshold: 6 / m.unitX,
  });
  const onMove = (move: PointerEvent) => {
    const dx = (move.clientX - event.clientX) / m.unitX;
    const dy = (move.clientY - event.clientY) / m.unitY;
    if (!live && Math.hypot(move.clientX - event.clientX, move.clientY - event.clientY) < 3) return;
    let entry =
      mode === "move" ? { x: start.x + dx, y: start.y + dy, w: start.w } : { x: start.x, y: start.y, w: start.w + dx };

    let guides: ClioStageSnapResult | null = null;
    if (snapper && mode === "move") {
      guides = snapper.snap({ ...entry, h: height }, { disabled: move.altKey });
      entry = { ...entry, x: guides.x, y: guides.y };
    } else if (snapper) {
      // Resizing moves the right edge only: snap that edge alone.
      guides = snapper.snap({ x: entry.x + entry.w, y: entry.y, w: 0, h: height }, { disabled: move.altKey });
      guides.guides = guides.guides.filter((guide) => guide.axis === "x");
      guides.spacing = [];
      entry = { ...entry, w: guides.x - entry.x };
    }
    live = model.cleanPlacement({ [index]: entry }, parsed.size)[index] ?? null;
    if (!live) return;
    clioStageStylePlaced(element, live, m.box);
    clioStageDrawHandles(frame, element);
    clioStageDrawGuides(frame, guides?.guides || [], m.box);
  };
  const onEnd = () => {
    clioStageDrawGuides(frame, [], m.box);
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", onEnd);
    handle.removeEventListener("pointercancel", onEnd);
    if (live) clioStageSetPlacement({ ...context.placement, [index]: live });
  };
  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", onEnd);
  handle.addEventListener("pointercancel", onEnd);
}

// Guides across the page where a dragged block lined up, in page units.

function clioStageDrawGuides(
  frame: HTMLElement,
  guides: readonly ClioStageSnapGuide[],
  box: ClioStagePlacementCanvas,
): void {
  let layer = frame.querySelector(".clio-stage-guides");
  if (!guides.length) {
    layer?.remove();
    return;
  }
  if (!layer) {
    layer = document.createElement("div");
    layer.className = "clio-stage-guides";
    layer.setAttribute("aria-hidden", "true");
    frame.append(layer);
  }
  layer.replaceChildren(
    ...guides.map((guide) => {
      const line = document.createElement("div");
      line.className = `clio-stage-guide is-${guide.axis}`;
      line.style.setProperty("--at", `${(guide.at / (guide.axis === "x" ? box.width : box.height)) * 100}%`);
      return line;
    }),
  );
}

function clioStageBeginEdit(blockElement: HTMLElement, event: MouseEvent): void {
  const entry = clioStageSlideContext?.content[Number(blockElement.dataset.clioBlock)];
  const source = clioStageState.source;
  if (!entry?.block.editable || !source) return;
  let target = blockElement;
  let item = -1;
  if (entry.block.type === "list") {
    const clicked = event.target instanceof Element ? event.target : null;
    const row = clicked?.closest<HTMLElement>("li") ?? null;
    if (!row || row.parentElement !== blockElement) return;
    item = Array.from(blockElement.children).indexOf(row);
    if (!entry.block.items?.[item]?.editable || row.querySelector("ul, ol")) return;
    target = row;
  }
  if (clioStageSession?.target === target) return;
  clioStageEndSession();

  const session: ClioStageEditSession = {
    target,
    block: Number(blockElement.dataset.clioBlock),
    item,
    original: clioStageNormalizeText(target.textContent),
    before: source.markdown,
    changed: false,
    cancelled: false,
    composing: false,
    renderHeld: false,
    timer: 0,
    onInput: () => {
      window.clearTimeout(session.timer);
      session.timer = window.setTimeout(() => clioStageCommitSession(session), CLIO_STAGE_TYPING_PAUSE_MS);
    },
    onKeydown: (key) => {
      if (key.isComposing) return;
      if (key.key === "Enter") {
        key.preventDefault();
        target.blur();
      } else if (key.key === "Escape") {
        key.preventDefault();
        session.cancelled = true;
        target.blur();
      }
    },
    // Pasted text is text: one line, no markup, whatever the clipboard carried.
    onPaste: (paste) => {
      paste.preventDefault();
      // The paste event carries the clipboard everywhere the desk runs; the
      // window-level one is the older fallback, kept as it was.
      const legacy: unknown = Reflect.get(window, "clipboardData");
      const data = paste.clipboardData ?? (legacy instanceof DataTransfer ? legacy : null);
      const text = data?.getData("text/plain") || "";
      document.execCommand("insertText", false, clioStageNormalizeText(text));
    },
    onBlur: () => clioStageEndSession(),
    onCompositionStart: () => {
      session.composing = true;
    },
    onCompositionEnd: () => {
      session.composing = false;
      if (!session.renderHeld) return;
      session.renderHeld = false;
      // After the input method's own commit has landed in the block.
      window.setTimeout(() => {
        if (!session.composing) renderClioStage();
        else session.renderHeld = true;
      }, 0);
    },
  };
  clioStageSession = session;
  try {
    target.contentEditable = "plaintext-only";
  } catch {
    /* older engines: plain "true" below */
  }
  if (target.contentEditable !== "plaintext-only") target.contentEditable = "true";
  target.classList.add("is-editing");
  target.addEventListener("compositionstart", session.onCompositionStart);
  target.addEventListener("compositionend", session.onCompositionEnd);
  target.addEventListener("input", session.onInput);
  target.addEventListener("keydown", session.onKeydown);
  target.addEventListener("paste", session.onPaste);
  target.addEventListener("blur", session.onBlur);
  target.focus({ preventScroll: true });
  clioStagePlaceCaret(target, event.clientX, event.clientY);
}

function clioStagePlaceCaret(target: HTMLElement, x: number, y: number): void {
  let range: Range | null = null;
  // The page lives in a shadow root; the caret search is told to look inside it.
  const root = target.getRootNode();
  const shadowRoots = typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot ? [root] : [];
  // The standard call takes a third options bag the DOM types do not declare yet.
  const positionFromPoint:
    | ((x: number, y: number, options: { shadowRoots: ShadowRoot[] }) => CaretPosition | null)
    | undefined = document.caretPositionFromPoint;
  if (typeof positionFromPoint === "function") {
    // `this` is the document: calling the extracted method would be an
    // illegal invocation in Chrome, and the caret would never be placed.
    const position = positionFromPoint.call(document, x, y, { shadowRoots });
    if (position) {
      range = document.createRange();
      range.setStart(position.offsetNode, position.offset);
    }
  } else if (typeof document.caretRangeFromPoint === "function") {
    range = document.caretRangeFromPoint(x, y);
  }
  if (!range || !target.contains(range.startContainer)) {
    range = document.createRange();
    range.selectNodeContents(target);
    range.collapse(false);
  }
  range.collapse(true);
  const selection = window.getSelection();
  if (!selection) return;
  selection.removeAllRanges();
  selection.addRange(range);
}

// Typing is committed after a pause and once more on leaving, never per key, and
// the element being typed in is left alone: the deck text is rewritten behind it.

function clioStageCommitSession(session: ClioStageEditSession): boolean {
  window.clearTimeout(session.timer);
  if (!session.target.isConnected || !clioStageCanEdit()) return false;
  const text = clioStageNormalizeText(session.target.textContent);
  if (text === session.original) return false;
  const model = clioStageModel();
  const source = clioStageState.source;
  if (!model || !source) return false;
  const markdown = source.markdown;
  const page = model.page(markdown, clioStageState.index);
  const edited = page === null ? null : model.editBlockText(model.parseBlocks(page), session.block, text, session.item);
  if (!edited) return false;
  const next = model.withPage(markdown, clioStageState.index, model.serializeBlocks(edited));
  if (next === null || !clioStageApplyMarkdown(next, { record: false, render: false, save: "debounce" })) return false;
  session.original = text;
  session.changed = true;
  return true;
}

function clioStageEndSession(): void {
  const session = clioStageSession;
  if (!session) return;
  clioStageSession = null;
  session.target.removeEventListener("input", session.onInput);
  session.target.removeEventListener("keydown", session.onKeydown);
  session.target.removeEventListener("paste", session.onPaste);
  session.target.removeEventListener("blur", session.onBlur);
  session.target.removeEventListener("compositionstart", session.onCompositionStart);
  session.target.removeEventListener("compositionend", session.onCompositionEnd);
  window.clearTimeout(session.timer);
  if (session.target.isConnected) {
    session.target.removeAttribute("contenteditable");
    session.target.classList.remove("is-editing");
  }
  const source = clioStageState.source;
  if (session.cancelled) {
    if (source && source.markdown !== session.before)
      clioStageApplyMarkdown(session.before, { record: false, render: false, save: "now" });
    if (clioStageState.mode === "slide") renderClioStage();
    return;
  }
  const committed = clioStageCommitSession(session);
  // The text typed was refused (emptied, or the block no longer takes text):
  // put back what the deck says.
  if (
    !committed &&
    !session.changed &&
    clioStageNormalizeText(session.target.textContent) !== session.original &&
    clioStageState.mode === "slide"
  )
    renderClioStage();
  if (session.changed && source && source.markdown !== session.before) {
    clioStagePushHistory(session.before, "edit_step_typing");
    clioStagePersist("now");
    if (typeof updateMenuState === "function") updateMenuState();
  }
  refitClioStage();
}

// --- a deck still arriving ------------------------------------------------------------
// Generation writes the deck a page at a time. Whatever pages a following `---`
// has closed are drawn in the rail and on the stage as they come, read-only; the
// final open() replaces all of it with the finished, editable deck.

function showClioStageStreaming(markdownSoFar: string, { label = "" }: { label?: string | undefined } = {}): boolean {
  const model = clioStageModel();
  clioStageEndShow();
  const first = !clioStageState.streaming;
  if (first && !clioStageState.pending) window.AISystem6WindowManager.openWindow("clioStage");
  const pending = clioStageState.pending || { label, retry: null, failed: "" };
  pending.label = label || pending.label;
  pending.failed = "";
  clioStageState.pending = pending;
  clioStageState.streaming = true;
  const complete = model ? model.completePages(normalizeMarkdownText(markdownSoFar)) : "";
  const parsed = complete ? parseClioStageMarpDocument(complete) : null;
  if (!parsed) {
    clioStageState.source = null;
    clioStageState.parsed = null;
    renderClioStagePending();
    return false;
  }
  const previous = clioStageState.parsed?.slides.length || 0;
  const following = first || !clioStageState.parsed || clioStageState.index >= previous - 1;
  clioStageState.source = {
    markdown: complete,
    title: pending.label || tr("clio_stage_label"),
    streaming: true,
    temporary: false,
  };
  clioStageState.generation = (clioStageState.generation || 1) + 1;
  clioStageState.editRevision = 0;
  clioStageState.parsed = parsed;
  clioStageState.arrivedFrom = previous;
  const runtime = clioStageDeckRuntime();
  const deckSpecLine = runtime ? runtime.parseSpec(complete) : null;
  clioStageState.deckSpec = runtime ? (deckSpecLine ? runtime.cleanSpec(deckSpecLine) : runtime.defaultSpec()) : null;
  if (first) clioStageState.mode = "slide";
  clioStageState.index = following
    ? parsed.slides.length - 1
    : Math.min(clioStageState.index, parsed.slides.length - 1);
  clioStageState.selected = -1;
  renderClioStage();
  return true;
}

function bindClioStageControls(): void {
  const els = clioStageElements();
  if (!els.viewport || els.viewport.dataset.clioStageReady === "true") return;
  els.viewport.dataset.clioStageReady = "true";
  clioStageEnsureExportButton();
  clioStageEnsureEditControls();
  els.source?.addEventListener("click", () => setClioStageMode("source"));
  els.document?.addEventListener("click", () => setClioStageMode("document"));
  els.slide?.addEventListener("click", () => setClioStageMode("slide"));
  els.cue?.addEventListener("click", () => setClioStageMode("cue"));
  els.prev?.addEventListener("click", () => showClioStageSlide(clioStageState.index - 1));
  els.next?.addEventListener("click", () => showClioStageSlide(clioStageState.index + 1));
  els.askForm?.addEventListener("submit", askClioStageQuestion);
  // A drawing ClioChart made for this deck opens on its canvas from a
  // double-click; edits there redraw the picture on this page.
  els.viewport?.addEventListener("dblclick", (event: MouseEvent) => {
    // The page is in a shadow root: the real target is the first in the path.
    const path = event.composedPath();
    const image = path.find((node): node is HTMLImageElement => node instanceof HTMLImageElement);
    const frame = path.find(
      (node): node is HTMLElement => node instanceof HTMLElement && node.classList.contains("clio-print-page"),
    );
    if (!image || !frame) return;
    editClioStagePageEmbed([...frame.querySelectorAll("img")].indexOf(image));
  });
  registerAskBarSource("clioStage", describeClioStageAskScope);
  document.addEventListener("keydown", handleClioStageKeydown);
  syncClioStageControls();
}

// The deck's print button belongs to ClioStage, so it arrives with the module
// rather than sitting in the shell's permanent payload. It lands in the details
// bar the window already renders, beside the import button.
function clioStageEnsureExportButton(): void {
  if (document.querySelector("#clio-stage-export-pdf")) return;
  const bar = document.querySelector(".clio-stage-details-bar");
  if (!bar) return;
  const save = document.createElement("button");
  save.className = "btn details-bar-button default";
  save.type = "button";
  save.id = "clio-stage-save-draft";
  save.hidden = true;
  save.setAttribute("data-action", "clio-stage-save-draft");
  save.setAttribute("data-i18n", "clio_stage_save_draft");
  save.textContent = tr("clio_stage_save_draft");
  bar.insertBefore(save, bar.querySelector("#clio-stage-status"));
  const button = document.createElement("button");
  button.className = "btn details-bar-button";
  button.type = "button";
  button.id = "clio-stage-export-pdf";
  button.setAttribute("data-action", "clio-stage-export-pdf");
  button.setAttribute("data-i18n", "print_pdf");
  button.textContent = tr("print_pdf");
  bar.insertBefore(button, bar.querySelector("#clio-stage-status"));
  // ClioWorks v4.2 (D42-02): the current-page check. The entry lives with the
  // deck's other tools in the details bar; the rail is 132px and full.
  if (!document.querySelector("#clio-stage-audit")) {
    const audit = document.createElement("button");
    audit.className = "btn details-bar-button";
    audit.type = "button";
    audit.id = "clio-stage-audit";
    audit.setAttribute("data-action", "clio-stage-audit");
    audit.setAttribute("data-i18n", "clio_stage_audit_title");
    audit.textContent = tr("clio_stage_audit_title");
    bar.insertBefore(audit, bar.querySelector("#clio-stage-status"));
  }
}

// Called by window.AISystem6WindowManager.openWindow for every path that reveals the window, including
// session restore. Without it a restored ClioStage shows an empty viewport with
// no controls synced.
function attachClioStage(): void {
  if (clioStageState.parsed) renderClioStage();
  else if (clioStageState.pending) renderClioStagePending();
  else renderClioStageEmpty();
}

// Presenting is the one ClioStage mode that costs anything continuously (the
// cue clock) and the one that must not let the screen dim mid-sentence. The
// elapsed time is wall-clock from startedAt, so stopping the interval loses
// nothing: the returning presenter sees the true time, not a rewound one.
function clioStageIsPresenting(): boolean {
  return !!clioStageState.parsed && (clioStageState.mode === "cue" || clioStageState.mode === "slide");
}

// --- embeds on a page (app/core/edit-embeds.js) ------------------------------
// Whatever another editor drew on a page — a concept drawing, a chart, a
// cover, a sketch — is a copy that opens back in that editor from a
// double-click. Each change there redraws the picture here as one undoable
// deck edit; the editor never reaches past this page.
function clioStageEmbedPalette(): Record<string, string> {
  const runtime = clioStageDeckRuntime();
  const era = runtime?.byId(clioStageState.deckSpec?.era || runtime.defaultSpec().era);
  const tokens: ClioStageEraTokens = era?.tokens || {};
  return {
    ink: tokens.ink || "#111111",
    tint: tokens.tint || "#e8e8e8",
    muted: tokens.muted || "#555555",
    paper: "transparent",
    body: tokens.body || "",
  };
}

// The editor for each kind of embed: it opens a copy of embed.data and calls
// onChange(nextData, { svg } | { png }) whenever the copy changes.
const CLIO_STAGE_EMBED_EDITORS: Record<string, ClioStageEmbedEditor> = {
  diagram: async (embed, onChange, context) => {
    await window.AISystem6LazyLoader.ensureClioChartModule();
    await window.AISystem6WindowManager.openWindow("clioChart");
    const api = window.AISystem6ClioDiagram as ClioStageDiagramApi | undefined;
    const chart = window.AISystem6ClioChart as ClioStageChartApi | undefined;
    if (!api || !chart) return false;
    chart.showDiagramMode?.();
    api.onStatus = (message) => chart.setStatus?.(message);
    api.load(embed.data, {
      temporary: false,
      source: { label: context?.title ?? "", text: context?.sourceText ?? "" },
      onChange: (next) =>
        onChange(structuredClone(next), { svg: api.svg(next, clioStageEmbedPalette(), { fit: true }) }),
    });
    return true;
  },
  cover: async (embed, onChange) => {
    await window.AISystem6LazyLoader.ensureLiquidCoverModule();
    const glass = window.AISystem6CoverGlass as ClioStageCoverGlassApi | undefined;
    return !!glass?.editEmbed && glass.editEmbed(embed.data, { onChange: (data, png) => onChange(data, { png }) });
  },
  sketch: async (embed, onChange) => {
    await window.AISystem6LazyLoader.ensureClioPaintModule();
    const paint = window.AISystem6ClioPaint as ClioStageClioPaintApi | undefined;
    return !!paint?.editEmbed && paint.editEmbed(embed.data, { onChange: (data) => onChange(data, { png: data.png }) });
  },
  chart: async (embed, onChange, context) => {
    await window.AISystem6LazyLoader.ensureClioChartModule();
    const chart = window.AISystem6ClioChart as ClioStageChartApi | undefined;
    if (!chart?.editEmbed) return false;
    return chart.editEmbed(embed.data, {
      title: context?.title,
      onChange: (data, table) => {
        const projection =
          table.config?.projection && table.config.projection !== "source" ? table.config.projection : "";
        const shown = projection ? table : chart.orientForChart(table);
        const svg = chart.projectionSvg(shown, projection || chart.deckProjection(shown), clioStageEmbedPalette(), {
          omitHeading: context?.hasHeading,
          fit: true,
        });
        onChange(data, { svg });
      },
    });
  },
};

// The originals an embed can be copied from, by app. Each returns the
// original's data now — in the shape the copy was made from, so contentRev()
// compares like with like — or null when the original is gone.
const CLIO_STAGE_EMBED_SOURCES: Record<string, ClioStageEmbedSourceReader> = {
  clioChart: async (source) => {
    const file = chatFiles.find((item) => item.id === source.fileId);
    return file?.clioDiagram ? structuredClone(file.clioDiagram) : null;
  },
  docMap: async (source) => {
    const file = chatFiles.find((item) => item.id === source.fileId);
    if (!file?.docMap) return null;
    await ensureDocMapModule();
    const embeds = window.AISystem6DocMapEmbeds as ClioStageDocMapEmbedsApi | undefined;
    return embeds?.branchDiagram?.(file.docMap, source.ref || "central") || null;
  },
  liquidCover: async (source) => {
    const file = chatFiles.find((item) => item.id === source.fileId && item.artifactKind === "cover");
    return file?.cover ? structuredClone(file.cover) : null;
  },
  clioPaint: async (source) => {
    const record = typeof imageAttachmentById === "function" ? imageAttachmentById(source.fileId) : null;
    return record?.originalDataUrl || null;
  },
  clioProject: async (source) => {
    const project = typeof projects !== "undefined" ? projects.find((item) => item.id === source.fileId) : null;
    if (!project) return null;
    await window.AISystem6LazyLoader.ensureClioProjectModule();
    const projectWindow = window.AISystem6ClioProjectWindow as ClioStageClioProjectWindowApi | undefined;
    return projectWindow?.timelineDiagram?.(project) || null;
  },
};

// A copy whose original moved on says so under the page, with Sync (take the
// original, one undoable step) and Keep (stay as is until it changes again).
// Nothing here ever writes without the writer's click.
async function clioStageCheckEmbedSources(): Promise<void> {
  const kit = window.AISystem6EditEmbeds as ClioStageEditEmbedsApi | undefined;
  const model = clioStageModel();
  const source = clioStageState.source;
  if (!kit || !model || !source?.markdown || clioStageState.mode !== "slide") return;
  const index = clioStageState.index;
  const page = model.page(source.markdown, index) || "";
  const checks = await Promise.all(
    kit.parseEmbeds(page).map(async (embed, ordinal): Promise<ClioStageStaleEmbed | null> => {
      const from = embed.source;
      const read = from ? CLIO_STAGE_EMBED_SOURCES[from.app] : undefined;
      if (!from || !read) return null;
      const original = await read(from).catch(() => undefined);
      if (original === undefined) return null;
      const rev = original === null ? null : (kit.contentRev?.(original) ?? null);
      const state = kit.sourceState?.(embed, rev);
      return !state || state === "current" ? null : { ordinal, embed, original, rev, state };
    }),
  );
  const host = clioStageElements().viewport;
  host?.querySelector(".clio-stage-embed-sync")?.remove();
  const stale = checks.filter((entry): entry is ClioStageStaleEmbed => entry !== null);
  // The page may have changed while the originals were being read.
  if (!host || !stale.length || clioStageState.index !== index || clioStageState.source?.markdown !== source.markdown)
    return;
  const bar = document.createElement("div");
  bar.className = "clio-stage-embed-sync";
  bar.setAttribute("role", "status");
  stale.forEach((item) => {
    const row = document.createElement("p");
    row.textContent = tr(
      item.state === "missing" ? "clio_stage_embed_original_missing" : "clio_stage_embed_original_changed",
      tr(`clio_stage_embed_app_${item.embed.source?.app || ""}`),
    );
    if (item.state === "changed") {
      const sync = document.createElement("button");
      sync.type = "button";
      sync.className = "btn";
      sync.textContent = tr("clio_stage_embed_sync");
      sync.addEventListener("click", () => clioStageResolveEmbedSource(index, item, "sync"));
      const keep = document.createElement("button");
      keep.type = "button";
      keep.className = "btn";
      keep.textContent = tr("clio_stage_embed_keep");
      keep.addEventListener("click", () => clioStageResolveEmbedSource(index, item, "keep"));
      row.append(" ", sync, " ", keep);
    }
    bar.append(row);
  });
  host.append(bar);
}

function clioStageResolveEmbedSource(index: number, item: ClioStageStaleEmbed, choice: "sync" | "keep"): boolean {
  const kit = window.AISystem6EditEmbeds as ClioStageEditEmbedsApi;
  const model = clioStageModel();
  const embedSource = item.embed.source;
  const current = model?.page(clioStageState.source?.markdown || "", index);
  if (!kit || !model || !embedSource || current === null || current === undefined) return false;
  // The page and the deck as they are when a callback runs: the writer may have
  // moved on while an editor was open.
  const liveMarkdown = (): string | null => clioStageState.source?.markdown ?? null;
  const livePage = (): string | null => {
    const markdown = liveMarkdown();
    return markdown === null ? null : model.page(markdown, index);
  };
  let redrawn: string | null = null;
  if (choice === "sync" && item.embed.kind === "cover") {
    // A cover is drawn by Cover Glass: the original opens there as the
    // slide's copy, and its first picture is written back as the sync.
    const coverEditor = CLIO_STAGE_EMBED_EDITORS.cover;
    if (!coverEditor) return false;
    const nextSource: ClioStageEmbedSource = { ...embedSource, rev: item.rev, kept: undefined };
    coverEditor({ data: { doc: item.original } }, (data, picture) => {
      const page = livePage();
      const next =
        page === null
          ? null
          : (kit.replaceEmbed?.(page, item.ordinal, { data, ...picture, source: nextSource }) ?? null);
      if (next && next !== page) clioStageApplyPage(index, next, { index, label: "edit_step_sync" });
    }).then(async (opened) => {
      const glass = window.AISystem6CoverGlass as ClioStageCoverGlassApi | undefined;
      const png = opened ? await glass?.renderDataUrl?.() : "";
      const page = livePage();
      const next =
        png && page !== null
          ? (kit.replaceEmbed?.(page, item.ordinal, { data: { doc: item.original }, png, source: nextSource }) ?? null)
          : null;
      if (next) clioStageApplyPage(index, next, { index, label: "edit_step_sync" });
    });
    return true;
  }
  if (choice === "sync" && item.embed.kind === "sketch") {
    // A sketch's original is its saved picture.
    const original = typeof item.original === "string" ? item.original : "";
    redrawn =
      kit.replaceEmbed?.(current, item.ordinal, {
        data: { png: original },
        png: original,
        source: { ...embedSource, rev: item.rev, kept: undefined },
      }) ?? null;
  } else if (choice === "sync") {
    const diagram = window.AISystem6ClioDiagram as ClioStageDiagramApi | undefined;
    // A saved drawing keeps its own placement; a branch or a plan is laid out.
    const firstX = clioStageFirstNodeX(item.original);
    const placed = typeof firstX === "number" && Number.isFinite(firstX);
    const data =
      !placed && diagram?.layout ? diagram.layout(structuredClone(item.original)) : structuredClone(item.original);
    const svg = diagram?.svg ? diagram.svg(data, clioStageEmbedPalette(), { fit: true }) : "";
    redrawn =
      kit.replaceEmbed?.(current, item.ordinal, {
        data,
        ...(svg ? { svg } : {}),
        source: { ...embedSource, rev: item.rev, kept: undefined },
      }) ?? null;
  } else {
    redrawn =
      kit.replaceEmbed?.(current, item.ordinal, {
        data: item.embed.data,
        source: { ...embedSource, kept: item.rev },
      }) ?? null;
  }
  if (!redrawn) return false;
  return clioStageApplyPage(index, redrawn, {
    index,
    label: choice === "sync" ? "edit_step_sync" : "edit_step_change",
  });
}

// Which embed a double-clicked picture is: the nth picture on the page is the
// nth Markdown image, and an embed belongs to the picture just before it.

/** The first drawing node's x, when the value carries the nodes array a diagram has. */
function clioStageFirstNodeX(value: unknown): unknown {
  if (!value || typeof value !== "object" || !("nodes" in value)) return undefined;
  const nodes = value.nodes;
  if (!Array.isArray(nodes) || nodes.length === 0) return undefined;
  const first: unknown = nodes[0];
  if (!first || typeof first !== "object" || !("x" in first)) return undefined;
  return first.x;
}

function clioStageEmbedForImage(page: string | null, imageOrdinal: number): number {
  const text = String(page || "");
  const images = [...text.matchAll(/!\[[^\]]*\]\(/g)].map((match) => match.index);
  const at = images[imageOrdinal];
  if (at === undefined) return -1;
  const kit = window.AISystem6EditEmbeds as ClioStageEditEmbedsApi;
  return kit.parseEmbeds(text).findIndex((embed) => embed.image?.start === at);
}

async function editClioStagePageEmbed(imageOrdinal: number = 0): Promise<boolean> {
  const source = clioStageState.source;
  const model = clioStageModel();
  if (!source || !model || !clioStageCanEdit()) return false;
  const index = clioStageState.index;
  const page = model.page(source.markdown, index);
  if (page === null) return false;
  const kit = window.AISystem6EditEmbeds as ClioStageEditEmbedsApi;
  const ordinal = clioStageEmbedForImage(page, imageOrdinal);
  const embed = ordinal >= 0 ? kit.parseEmbeds(page)[ordinal] : undefined;
  const editor = embed ? CLIO_STAGE_EMBED_EDITORS[embed.kind] : undefined;
  if (!embed || !editor) return false;
  const opened = await editor(
    embed,
    (data, picture) => {
      const current = model.page(clioStageState.source?.markdown || "", index);
      const redrawn = current === null ? null : (kit.replaceEmbed?.(current, ordinal, { data, ...picture }) ?? null);
      if (redrawn && redrawn !== current) clioStageApplyPage(index, redrawn, { index, label: "edit_step_drawing" });
    },
    { title: source.title ?? "", sourceText: source.sourceText || "", hasHeading: /^#{1,3}\s/m.test(page) },
  );
  if (opened) setStatus(tr("clio_stage_drawing_opened", index + 1));
  return !!opened;
}

// --- one-line edits from SideAsk --------------------------------------------
// The writer says what to change about this page; the model returns the page
// (or the pages it should become); the deck's own gates run on the result;
// nothing lands until the writer accepts the side-by-side.

function clioStageProposalPrompt(page: string, instruction: string, selectedText: string): string {
  const zh = currentLanguage === "zh";
  return [
    `${zh ? "指令" : "Instruction"}: ${instruction}`,
    selectedText ? `${zh ? "选中的部分" : "Selected part"}: ${selectedText}` : "",
    `${zh ? "返回一行 JSON" : "Return one line of JSON"}: {"reply":"","pages":["<this page in Marp Markdown, keeping its <!-- _class --> and notes lines>"]}. ${zh ? "要拆成几页就给几项；只改这一页。" : "Give one item per resulting page; change only this page."}`,
    `${zh ? "这一页" : "This page"}:\n${page}`,
    clioStageState.source?.sourceText
      ? `${zh ? "来源文字" : "Source text"}:\n${String(clioStageState.source.sourceText).slice(0, 6000)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** The message a thrown value carries, or "" — what the desk's failure rows show. */
function clioStageErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    const message = error.message;
    if (typeof message === "string") return message;
  }
  return "";
}

async function proposeClioStageEdit(instruction: unknown): Promise<boolean> {
  const text = String(instruction || "").trim();
  const source = clioStageState.source;
  const model = clioStageModel();
  if (!text || !source?.markdown || !model || !clioStageCanEdit()) return false;
  const index = clioStageState.index;
  const page = model.page(source.markdown, index);
  if (page === null) return false;
  // A content block is an entry of { block, at } (slide-themes.js
  // clioStageContentBlocks); the classic window read `entry.raw` here, which was
  // always undefined, so the prompt has never carried a "selected part" line.
  // Kept value-identical; fixing it would change what the model is sent.
  const selectedText = "";
  await window.AISystem6LazyLoader.ensureClioChartModule();
  await window.AISystem6LazyLoader.ensureSlidesExportModule();
  if (!beginLongTask("clio-stage-edit", tr("clio_edit_working"))) return false;
  renderClioStageProposal({ pending: true, instruction: text, index });
  try {
    const chart = window.AISystem6ClioChart as ClioStageChartApi;
    const answer = await chart.requestEditJson(clioStageProposalPrompt(page, text, selectedText), 2000);
    const pages = (Array.isArray(answer?.pages) ? answer.pages : [])
      .map((item) => normalizeMarkdownText(String(item || "")).trim())
      .filter((item) => item && !/^---\s*$/m.test(item));
    if (!pages.length) throw new Error(answer?.reply || tr("clio_chart_prose_unreadable"));
    // `withPage` refuses an index the deck no longer has; the page as it stands is
    // then what the gates compare, and accepting it changes nothing.
    const next = model.withPage(source.markdown, index, pages.join("\n\n---\n\n")) ?? page;
    // Numbers and quotes are checked against the source and the deck as it is:
    // an edit may move what the deck already says, never add to it.
    const allowed = `${source.sourceText || ""}\n${source.markdown}`;
    const blocked = typeof window.marpDeckGroundingErrors === "function" ? window.marpDeckGroundingErrors(next, allowed) : [];
    renderClioStageProposal({
      instruction: text,
      index,
      reply: String(answer?.reply || "").slice(0, 160),
      pages,
      next,
      blocked,
    });
    endLongTask("clio-stage-edit");
    return true;
  } catch (error) {
    if (!isAbortError(error)) markActiveLongTaskFailed(clioStageErrorMessage(error));
    renderClioStageProposal({
      instruction: text,
      index,
      failed: isAbortError(error) ? tr("stopped") : clioStageErrorMessage(error) || tr("clio_chart_prose_unreadable"),
    });
    endLongTask("clio-stage-edit");
    return false;
  }
}

function renderClioStageProposal(state: ClioStageProposalState): void {
  const pane = clioStageElements().viewport?.parentElement;
  if (!pane) return;
  pane.querySelector(".clio-stage-proposal")?.remove();
  if (!state) return;
  const panel = document.createElement("section");
  panel.className = "clio-stage-proposal";
  panel.setAttribute("aria-live", "polite");
  const head = document.createElement("p");
  const title = document.createElement("b");
  title.textContent = tr("clio_edit_proposal_for", state.instruction);
  head.append(title);
  panel.append(head);
  const actions = document.createElement("div");
  actions.className = "clio-stage-proposal-actions";
  const discard = document.createElement("button");
  discard.type = "button";
  discard.className = "btn";
  discard.textContent = tr(state.next && !state.blocked?.length ? "clio_edit_discard" : "close");
  discard.addEventListener("click", () => panel.remove());
  if (state.pending || state.failed) {
    const line = document.createElement("p");
    line.textContent = state.failed || tr("clio_edit_working");
    panel.append(line);
    if (state.failed) {
      actions.append(discard);
      panel.append(actions);
    }
    pane.append(panel);
    return;
  }
  const model = clioStageModel();
  const pair = document.createElement("div");
  pair.className = "clio-stage-proposal-pair";
  const column = (key: string, pages: string[]): HTMLElement => {
    const figure = document.createElement("figure");
    pages.forEach((page) => {
      const sheet = document.createElement("div");
      sheet.className = "clio-stage-proposal-page reader-body-content";
      sheet.innerHTML = markdownToSystemHtml(clioStageRenderableSlideMarkdown(page));
      figure.append(sheet);
    });
    const caption = document.createElement("figcaption");
    caption.textContent = tr(key);
    figure.append(caption);
    return figure;
  };
  const currentSource = clioStageState.source;
  const currentPage = model && currentSource ? model.page(currentSource.markdown, state.index) : null;
  pair.append(column("clio_edit_now", [currentPage || ""]), column("clio_edit_proposed", state.pages || []));
  panel.append(pair);
  if (state.reply) {
    const reply = document.createElement("p");
    reply.textContent = state.reply;
    panel.append(reply);
  }
  if (state.blocked?.length) {
    const gate = document.createElement("p");
    gate.className = "clio-stage-proposal-refused";
    gate.textContent = tr(
      "clio_edit_blocked",
      state.blocked
        .map((error) =>
          typeof window.marpSkillValidationErrorLabel === "function" ? window.marpSkillValidationErrorLabel(error) : error,
        )
        .join("；"),
    );
    panel.append(gate);
    actions.append(discard);
  } else {
    const accept = document.createElement("button");
    accept.type = "button";
    accept.className = "btn default";
    accept.textContent = tr("clio_edit_accept");
    accept.addEventListener("click", () => {
      panel.remove();
      clioStageEndSession();
      if (state.next && clioStageApplyMarkdown(state.next, { index: state.index, label: "edit_step_accept" }))
        setStatus(tr("clio_edit_accepted"));
    });
    actions.append(discard, accept);
  }
  panel.append(actions);
  pane.append(panel);
}

// What SideAsk reads first: this page, and the part selected on it.
function clioStageSideAskContext(): { index: number; count: number; page: string; selected: string } | null {
  const source = clioStageState.source;
  const model = clioStageModel();
  if (!source?.markdown || !model) return null;
  const page = model.page(source.markdown, clioStageState.index) || "";
  return {
    index: clioStageState.index,
    count: model.pageCount(source.markdown),
    page,
    // As in proposeClioStageEdit: a content entry carries { block, at }, so the
    // classic `entry.raw` read was always empty. Same value, typed.
    selected: "",
  };
}

const CLIO_STAGE_COMMAND_NAMES = [
  "clio-stage-docmap",
  "clio-stage-save-draft",
  "clio-stage-import",
  "clio-stage-export-pdf",
  "clio-stage-audit",
  "clio-stage-print-preview",
  "clio-stage-restyle-classic",
  "clio-stage-restyle-platinum",
  "clio-stage-restyle-aqua",
  "clio-stage-restyle-snow-leopard",
  "clio-stage-restyle-yosemite",
  "clio-stage-restyle-big-sur",
  "clio-stage-restyle-liquid-glass",
  "clio-stage-restyle-nextstep",
  "clio-stage-add-slide",
  "clio-stage-duplicate-slide",
  "clio-stage-delete-slide",
  "clio-stage-reset-layout",
  "clio-stage-present",
  "clio-stage-overview",
  "clio-stage-previous",
  "clio-stage-next",
  "clio-stage-source",
  "clio-stage-document",
  "clio-stage-slide",
  "clio-stage-cue",
  "focus-clio-stage-question",
];

function clioStageCommandAvailable(action: string): boolean {
  if (action === "open-clio-stage") return true;
  const activeWindow = document.querySelector<HTMLElement>(".window.is-active");
  if (activeWindow?.dataset.window !== "clioStage") return false;
  // The native surface owns the window: no Markdown-deck command may act on the hidden deck.
  if (window.AISystem6ClioStageNative?.current?.()) {
    // 放映 and 页面总览 are the native surface's own show (must-fix 2) -- the
    // same ⇧⌘P the menu row already names; the rest of this chrome stays out.
    if (action === "clio-stage-present" || action === "clio-stage-overview") {
      return window.AISystem6ClioStageNative.commandAvailable?.(action) === true;
    }
    return false;
  }
  // "#clio-stage-docmap" also carries its own data-action, so the menu sweep in
  // window-manager.js toggles its "is-disabled" class from THIS return value
  // every cycle. Never read that class back here (it would loop on itself);
  // only the DOM-native .disabled/.hidden are inputs.
  const controlEnabled = (selector: string): boolean => {
    const control = document.querySelector<HTMLButtonElement | HTMLInputElement>(selector);
    return !!control && !control.disabled && !control.hidden;
  };
  switch (action) {
    case "clio-stage-docmap":
      return controlEnabled("#clio-stage-docmap");
    case "clio-stage-save-draft":
      return clioStageHasUnsavedDraft();
    case "clio-stage-add-slide":
    case "clio-stage-duplicate-slide":
      return clioStageCanEdit();
    case "clio-stage-print-preview":
      return !!clioStageState.parsed?.slides?.length;
    // N6: the show is a projection of a whole deck that has finished arriving;
    // the overview is the deck's own view, so it lives outside the show.
    case "clio-stage-present":
      return !clioStageShow.active && !clioStageState.source?.streaming && !!clioStageState.parsed?.slides?.length;
    case "clio-stage-overview":
      return !clioStageShow.active && !!clioStageState.parsed?.slides?.length;
    case "clio-stage-delete-slide":
      return clioStageCanEdit() && (clioStageState.parsed?.slides.length ?? 0) > 1;
    case "clio-stage-reset-layout":
      return clioStageCanEdit() && Object.keys(clioStageCurrentPlacement()).length > 0;
    case "clio-stage-previous":
      return controlEnabled("#clio-stage-prev");
    case "clio-stage-next":
      return controlEnabled("#clio-stage-next");
    case "clio-stage-source":
      return controlEnabled("#clio-stage-source-view");
    case "clio-stage-document":
      return controlEnabled("#clio-stage-document-view");
    case "clio-stage-slide":
      return controlEnabled("#clio-stage-slide-view");
    case "clio-stage-cue":
      return controlEnabled("#clio-stage-cue-view");
    case "focus-clio-stage-question":
      return controlEnabled("#clio-stage-question");
    default:
      return true;
  }
}

function runClioStageRuntimeCommand(action: string): unknown {
  if (action === "open-clio-stage") return openClioStage();
  if (action === "clio-stage-docmap") return makeClioStageDocMap();
  if (action === "focus-clio-stage-question") {
    return document.querySelector<HTMLInputElement>("#clio-stage-question")?.focus();
  }
  const command = action.slice("clio-stage-".length);
  // The native surface's own show (must-fix 2): the two commands the native
  // window answers by the same names the Markdown chrome registered.
  if ((command === "present" || command === "overview") && window.AISystem6ClioStageNative?.current?.()) {
    return window.AISystem6ClioStageNative.runCommand?.(action);
  }
  if (command === "import") {
    openTransientFilePicker({
      accept: ".md,.markdown,.txt,text/markdown,text/plain",
      multiple: true,
      onSelect: (files: File[]) => importClioStageDroppedFiles(files),
    });
    return;
  }
  if (command === "previous") return window.AISystem6ClioStage?.previous?.();
  if (command === "next") return window.AISystem6ClioStage?.next?.();
  if (command === "export-pdf") return clioStageExportPdf();
  if (command === "audit") {
    // Lazy: the check module and its styles load on first use only.
    if (typeof ensureClioStageAuditModule !== "function") return;
    return ensureClioStageAuditModule().then(() => {
      const audit: ClioStageAuditApi | undefined = window.AISystem6ClioStageAudit;
      return audit?.toggle?.();
    });
  }
  if (command === "print-preview") return window.AISystem6ClioStage?.setMode?.("print");
  if (command === "present") return clioStageStartShow();
  if (command === "overview") return clioStageShow.active ? false : window.AISystem6ClioStage?.setMode?.("overview");
  if (command === "save-draft") return saveClioStageDraft();
  if (command === "add-slide") return clioStageAddSlide();
  if (command === "duplicate-slide") return clioStageDuplicateSlide();
  if (command === "delete-slide") return clioStageDeleteSlide();
  if (command === "reset-layout") return clioStageResetPlacement();
  if (command.startsWith("restyle-")) return clioStageRestyleEra(command.slice("restyle-".length));
  if (["source", "document", "slide", "cue"].includes(command)) {
    return window.AISystem6ClioStage?.setMode?.(command);
  }
  return undefined;
}

export function installClioStageWindow(): void {
  // Every name the classic file put on window goes back on window (P3 step 10):
  // other desk scripts, adapters and the shell call them by name.
  Object.assign(window, {
    askClioStageQuestion,
    attachClioStage,
    bindClioStageControls,
    clioStageAddSlide,
    clioStageAppendBlocks,
    clioStageBeginEdit,
    clioStageBindSlideBlocks,
    clioStageBuildRail,
    clioStageCanEdit,
    clioStageCanRedo,
    clioStageCanUndo,
    clioStageCheckEmbedSources,
    clioStageClipboardCopy,
    clioStageClipboardPaste,
    clioStageCommandAvailable,
    clioStageCommitSession,
    clioStageCurrentPage,
    clioStageCurrentPlacement,
    clioStageDeckHealth,
    clioStageDeckRuntime,
    clioStageDeleteSlide,
    clioStageDeskClipboard,
    clioStageDrawGuides,
    clioStageDrawHandles,
    clioStageDuplicateSlide,
    clioStageEditDeck,
    clioStageElements,
    clioStageEmbedForImage,
    clioStageEmbedPalette,
    clioStageEndSession,
    clioStageEndShow,
    clioStageEnsureEditControls,
    clioStageEnsureExportButton,
    clioStageExportPdf,
    clioStageFlushPersist,
    clioStageFrameClick,
    clioStageFrameElement,
    clioStageFrameMetrics,
    clioStageHasUnsavedDraft,
    clioStageIsPresenting,
    clioStageLayoutLabel,
    clioStageMountPage,
    clioStageMovePage,
    clioStageNormalizeText,
    clioStagePageHost,
    clioStagePageLayout,
    clioStagePersist,
    clioStagePlaceCaret,
    clioStagePrintSheet,
    clioStageProposalPrompt,
    clioStagePushHistory,
    clioStageRedrawSelection,
    clioStageRefreshRail,
    clioStageResetPlacement,
    clioStageResolveEmbedSource,
    clioStageRevealThumb,
    clioStageSelectionKey,
    clioStageSetLayout,
    clioStageShowSetLayout,
    clioStageShowStep,
    clioStageSideAskContext,
    clioStageSlideDirectiveInfo,
    clioStageSlideTitle,
    clioStageSourceFile,
    clioStageStartDrag,
    clioStageStartShow,
    clioStageStepHistory,
    clioStageStopOverviewObserver,
    clioStageStylePlaced,
    clioStageSyncDeckHealth,
    clioStageSyncEditControls,
    clioStageTableMarkdown,
    clioStageThumbTitle,
    clioStageWriteFileBody,
    describeClioStageAskScope,
    editClioStagePageEmbed,
    ensureSlidesMarkdownValidForExport,
    handleClioStageKeydown,
    loadClioStageSource,
    makeClioStageDocMap,
    markdownFenceMarkerForSlides,
    observeClioStageFit,
    openClioStage,
    openClioStageFile,
    proposeClioStageEdit,
    renderClioStage,
    renderClioStageCue,
    renderClioStageDocument,
    renderClioStageEmpty,
    renderClioStageOverview,
    renderClioStagePending,
    renderClioStagePrint,
    renderClioStageProposal,
    renderClioStageSlide,
    renderClioStageSource,
    runClioStageRuntimeCommand,
    saveClioStageDraft,
    setClioStageMode,
    showClioStageFailed,
    showClioStagePending,
    showClioStageStreaming,
    syncClioStageControls,
    updateClioStageTimer,
  });
  // The functions other classic scripts call by name. Every one of these was a
  // top-level function declaration in the classic module, which made it a
  // property of window; the port keeps exactly those names and no others.
  Object.assign(window, {
    parseClioStageMarpDocument,
    splitClioStageSlides,
    extractClioStageSlideMeta,
    clioStageRenderableSlideMarkdown,
    clioStageSlideNotes,
    clioStageSelectBlock,
    clioStageSetPlacement,
    refitClioStage,
    showClioStageSlide,
    clioStageApplyMarkdown,
    clioStageDocMapSource,
    clioStageModel,
    clioStageNewHistory,
    clioStageRestyleEra,
    clioStageScalePage,
    confirmDiscardClioStageDraft,
  });
  window.AISystem6ClioStageLoaded = true;

  const showApi = window.AISystem6ClioStageShow as ClioStageShowApi | undefined;
  clioStageShowController =
    showApi?.create(
      {
        count: () => clioStageState.parsed?.slides?.length || 0,
        title: () => clioStageState.source?.title || tr("clio_stage_label"),
        currentAt: () => clioStageState.index,
        mount: (host, at) => clioStageMountPage(host, at),
        scale: (host) => clioStageScalePage(host),
        notes: (at, el) => {
          const notesText = clioStageSlideNotes(at);
          if (notesText) el.innerHTML = markdownToSystemHtml(notesText);
        },
        thumbTitle: (at) => clioStageThumbTitle(clioStageState.parsed?.slides?.[at]) || "",
        openOverview: (at) => {
          clioStageState.index = at;
          setClioStageMode("overview");
        },
        begin: () => {
          clioStageEndSession();
          clioStageFlushPersist();
        },
        finish: (fromIndex) => {
          clioStageState.index = Math.max(0, Math.min((clioStageState.parsed?.slides.length || 1) - 1, fromIndex));
          renderClioStage();
        },
        status: (key) => setStatus(tr(key)),
        holdWake: () => window.AISystem6WebPlatform?.holdScreenWakeLock?.("clioStage"),
        releaseWake: () => {
          if (!clioStageIsPresenting()) window.AISystem6WebPlatform?.releaseScreenWakeLock?.("clioStage");
        },
        menuDirty: () => {
          if (typeof updateMenuState === "function") updateMenuState();
        },
      },
      clioStageShow,
    ) || null;

  registerEditHistory("clioStage", () => {
    const native = window.AISystem6ClioStageNative as ClioStageNativeApi | undefined;
    const history = clioStageState.history;
    // A mounted pptx owns the window: Edit › Undo is its adapter's history.
    if (native?.current?.()) return native.editHistory?.() || null;
    if (clioStageState.source?.streaming || !history) return null;
    return {
      undo: undoClioStage,
      redo: redoClioStage,
      canUndo: clioStageCanUndo,
      canRedo: clioStageCanRedo,
      undoLabel: () => history.undoLabel(),
      redoLabel: () => history.redoLabel(),
    };
  });

  bindClioStageControls();

  window.AISystem6ApplicationRegistry?.registerApplicationLifecycle?.("clioStage", {
    onSuspend: () => {
      clioStageEndShow();
      clioStageEndSession();
      clioStageFlushPersist();
      window.AISystem6WebPlatform?.releaseScreenWakeLock?.("clioStage");
      window.clearInterval(clioStageState.timerId);
      clioStageState.timerId = 0;
    },
    onResume: () => {
      if (clioStageState.startedAt && clioStageState.mode === "cue" && !clioStageState.timerId) {
        clioStageState.timerId = window.setInterval(updateClioStageTimer, 1000);
        updateClioStageTimer();
      }
      if (clioStageIsPresenting()) window.AISystem6WebPlatform?.holdScreenWakeLock?.("clioStage");
    },
    onDispose: () => {
      clioStageEndShow();
      clioStageStopOverviewObserver();
      clioStageEndSession();
      clioStageFlushPersist();
      window.AISystem6WebPlatform?.releaseScreenWakeLock?.("clioStage");
      window.clearInterval(clioStageState.timerId);
      clioStageState.timerId = 0;
    },
  });

  window.AISystem6ClioStage = {
    open: openClioStage,
    openFile: openClioStageFile,
    attach: attachClioStage,
    load: loadClioStageSource,
    setMode: setClioStageMode,
    showSlide: showClioStageSlide,
    previous: () => showClioStageSlide(clioStageState.index - 1),
    next: () => showClioStageSlide(clioStageState.index + 1),
    parse: parseClioStageMarpDocument,
    splitSlides: splitClioStageSlides,
    handleKeydown: handleClioStageKeydown,
    setStatus: (message: string) => {
      const status = clioStageElements().status;
      if (status) status.textContent = message;
    },
    exportPdf: clioStageExportPdf,
    showPending: showClioStagePending,
    showStreaming: showClioStageStreaming,
    showFailed: showClioStageFailed,
    undo: undoClioStage,
    redo: redoClioStage,
    canUndo: clioStageCanUndo,
    canRedo: clioStageCanRedo,
    // N6: the show and the presenter console -- a read-only projection the
    // presenter drives; the snapshot is the contract's window onto the layer.
    startShow: clioStageStartShow,
    endShow: clioStageEndShow,
    setShowLayout: clioStageShowSetLayout,
    showStep: clioStageShowStep,
    showState: () => ({
      active: clioStageShow.active,
      layout: clioStageShow.layout,
      index: clioStageShow.index,
      projected: clioStageShow.projected,
    }),
    // N11: the desk clipboard's two ends, for the key route and the contract.
    clipboardCopy: clioStageClipboardCopy,
    clipboardPaste: clioStageClipboardPaste,
    addSlide: clioStageAddSlide,
    duplicateSlide: clioStageDuplicateSlide,
    deleteSlide: clioStageDeleteSlide,
    movePage: clioStageMovePage,
    setLayout: clioStageSetLayout,
    resetPlacement: clioStageResetPlacement,
    canEdit: clioStageCanEdit,
    confirmDiscard: confirmDiscardClioStageDraft,
    hasUnsavedDraft: clioStageHasUnsavedDraft,
    saveDraft: saveClioStageDraft,
    proposeEdit: proposeClioStageEdit,
    editPageDrawing: editClioStagePageEmbed,
    sideAskContext: clioStageSideAskContext,
    deckSpec: () => clioStageState.deckSpec,
    health: clioStageDeckHealth,
    // ClioWorks v4.2 audit (D42-02): read-only accessors for the lazily loaded
    // check panel. clioStageState and clioStageSlideContext are lexical — the
    // audit module must go through here, never through window guesses.
    auditContext: () => ({ state: clioStageState, slideContext: clioStageSlideContext }),
    pageFrameElement: () => clioStageFrameElement(),
  } satisfies ClioStagePublicApi;

  window.AISystem6Runtime?.registerApplication({
    id: "clioStage",
    windowName: "clioStage",
    mount: attachClioStage,
    restore: attachClioStage,
    commands: Object.fromEntries(
      ["open-clio-stage", ...CLIO_STAGE_COMMAND_NAMES].map((action) => [
        action,
        {
          handler: () => runClioStageRuntimeCommand(action),
          isAvailable: () => clioStageCommandAvailable(action),
        },
      ]),
    ),
  });
}
