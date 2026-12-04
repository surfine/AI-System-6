import { h } from "preact";
import { applyLanguage, cloudConfig, cloudCredentialReady, initSystemSelectControls } from "../../../../app.ts";
import { markGrayAffordance } from "../../../core/balloon-help.ts";
import { sendLocalModelTask } from "../../../core/chat-messages.ts";
import { ensureOutlineClaimModule, tr } from "../../../core/config.ts";
import {
  attachImagesToModelMessages,
  buildImageAttachments,
  imageAttachmentById,
  imageAttachmentsForProject,
  removeImageAttachment,
} from "../../../core/image-attachments.ts";
import { showSystemModal } from "../../../core/modal.ts";
import {
  friendlyErrorDetail,
  getLongTaskSignal,
  isAbortError,
  markDeskDirty,
  setStatus,
} from "../../../core/persistence-status.ts";
import { registerEditHistory, updateMenuState } from "../../../core/window-manager.ts";
import { getActiveEditableElement } from "../../../features/documents-chat.ts";
import { getActiveProject } from "../../../features/project-disk.ts";
import { drawInto } from "../../slot.ts";
import {
  CLIO_PAINT_BRUSHES,
  CLIO_PAINT_CANVAS_H,
  CLIO_PAINT_CANVAS_W,
  CLIO_PAINT_CHECK_GLYPH,
  CLIO_PAINT_DESK_MARGIN,
  CLIO_PAINT_FATBITS_ZOOM,
  CLIO_PAINT_GLYPHS,
  CLIO_PAINT_GRID,
  CLIO_PAINT_HISTORY_BUDGET,
  CLIO_PAINT_HISTORY_LIMIT,
  CLIO_PAINT_LINE_WIDTHS,
  CLIO_PAINT_MAX_SIDE,
  CLIO_PAINT_NUDGE_KEYS,
  CLIO_PAINT_PAPERS,
  CLIO_PAINT_SELECTION_COMMANDS,
  CLIO_PAINT_TOOLS,
  CLIO_PAINT_ZOOMS,
  type ClioPaintBitmap,
  type ClioPaintConstrainKind,
  type ClioPaintImageDataLike,
  type ClioPaintLayerKind,
  type ClioPaintLiveLayer,
  type ClioPaintPaperKey,
  type ClioPaintPoint,
  type ClioPaintRegionRect,
  type ClioPaintSelection,
  type ClioPaintSelectionMode,
  type ClioPaintSelectionSegment,
  type ClioPaintSnapshot,
  type ClioPaintTileMap,
  type ClioPaintTool,
  type ClioPaintWeightMode,
  clioPaintApplyPackedBits,
  clioPaintBitmap,
  clioPaintBitmapFromRows,
  clioPaintBitsEqual,
  clioPaintBrushShape,
  clioPaintChangedTileKeys,
  clioPaintCheckItem,
  clioPaintClearHole,
  clioPaintCombineSelection,
  clioPaintComposite,
  clioPaintConstrainPoint,
  clioPaintDeriveTiles,
  clioPaintExtractTile,
  clioPaintFreeGlyph,
  clioPaintGetBit,
  clioPaintInkBounds,
  clioPaintLassoSelection,
  clioPaintLayerRecord,
  clioPaintLinePixels,
  clioPaintLinkSnapshots,
  clioPaintPackImageData,
  clioPaintPaperItem,
  clioPaintPatternRows,
  clioPaintPointInPolygon,
  clioPaintPolygonGlyph,
  clioPaintRectSelection,
  clioPaintRemapSelection,
  clioPaintSelectionMode,
  clioPaintSelectionSegments,
  clioPaintSetBit,
  clioPaintShapeContains,
  clioPaintShapeGlyph,
  clioPaintSketchToOutlinePrompt,
  clioPaintSketchToPromptPrompt,
  clioPaintSnapshot,
  clioPaintSnapshotCost,
  clioPaintSnapshotDuplicateLayer,
  clioPaintSnapshotIndex,
  clioPaintSnapshotInsertLayer,
  clioPaintSnapshotMoveLayer,
  clioPaintSnapshotOfLayers,
  clioPaintSnapshotRemoveLayer,
  clioPaintSnapshotReplaceLayer,
  clioPaintSnapshotsEqual,
  clioPaintSnapshotWeight,
  clioPaintStampSelectionInto,
  clioPaintThreshold,
  clioPaintTileCoords,
  clioPaintTileKey,
  clioPaintTileSet,
  clioPaintTilesEqual,
  clioPaintTilesOfDoc,
  clioPaintToolKeySuffix,
  clioPaintToolLabelKey,
  clioPaintUnreadIsEmpty,
  clioPaintWriteTile,
  clioPaintZoomLabel,
  splitClioPaintUnreadNote,
} from "./model.ts";
import { ClioPaintToolButtonsView, ClioPaintWidthButtonsView, ClioPaintZoomOptionsView } from "./view.tsx";

// The staging half of window.AISystem6EditAssets this window calls.
type DeskEditAssetsStaging = { clearStagedAssets(options: { app: string }): unknown };

interface ClioPaintEditHistory {
  change(label: string, mutate: () => void, options?: { group?: string }): void;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  undoLabel(): string;
  redoLabel(): string;
  size(): { undo: number; redo: number; weight: number };
}

interface ClioPaintEditHistoryFactory {
  createEditHistory(options: {
    read: () => ClioPaintSnapshot | null;
    write: (snapshot: ClioPaintSnapshot) => void;
    equals?: (a: ClioPaintSnapshot | null, b: ClioPaintSnapshot | null) => boolean;
    limit?: number;
    weigh?: (snapshot: ClioPaintSnapshot) => number;
    budget?: number;
    onChange?: () => void;
  }): ClioPaintEditHistory;
}

interface ClioPaintSnapGuide {
  axis: "x" | "y";
  at: number;
}

interface ClioPaintSnapRect {
  id?: string | undefined;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ClioPaintSnapper {
  snap(
    moving: { x: number; y: number; w: number; h: number },
    options?: { disabled?: boolean },
  ): { x: number; y: number; guides: ClioPaintSnapGuide[] };
}

interface ClioPaintEditSnapApi {
  createSnapper?(options: {
    rects: ClioPaintSnapRect[];
    frame: { x: number; y: number; w: number; h: number };
    threshold?: number;
  }): ClioPaintSnapper;
}

interface ClioPaintLayerListItem {
  id: string;
  name: string;
  hidden: boolean;
  locked: boolean;
  tag: string;
}

interface ClioPaintLayersPanelHandle {
  render(): void;
}

interface ClioPaintEditLayersApi {
  createLayersPanel(options: {
    host: HTMLElement;
    label: string;
    items: () => ClioPaintLayerListItem[];
    selection: () => string[];
    onSelect: (ids: string[]) => void;
    onToggle: (id: string, flag: "hidden" | "locked") => void;
    onRename: (id: string, name: string) => void;
    onReorder: (id: string, toIndex: number) => void;
  }): ClioPaintLayersPanelHandle;
}

interface ClioPaintAttachmentLayerMeta {
  name?: string | undefined;
  kind?: string | undefined;
  visible?: boolean | undefined;
  locked?: boolean | undefined;
}

interface ClioPaintAttachmentRecord {
  id: string;
  name?: string | undefined;
  originalDataUrl?: string | undefined;
  previewDataUrl?: string | undefined;
  role?: string | undefined;
  layer?: ClioPaintAttachmentLayerMeta | undefined;
  /** The store keeps fields this window does not read. */
  [field: string]: unknown;
}

/** A record this window opens: one it built and staged, or one the store returned. */
type ClioPaintRecordInput = ClioPaintAttachmentRecord | DeskRecord | null | undefined;

interface ClioPaintEditAssetsApi {
  stageAsset(
    record: ClioPaintAttachmentRecord,
    meta: { app: string; fileId?: string; group: string; role: string; order?: number },
  ): ClioPaintAttachmentRecord;
  saveStaged(records: ClioPaintAttachmentRecord[]): void;
  keepAssetGroup(group: string, fileId?: string): ClioPaintAttachmentRecord[];
  groupOf(group: string): ClioPaintAttachmentRecord[];
  clearStagedAssets(filter?: { app?: string; fileId?: string; group?: string }): number;
}

interface ClioPaintClioStageApi {
  confirmDiscard?: () => Promise<boolean>;
  open?: (options: { title: string; sourceKind: string; temporary: boolean; markdown: string }) => Promise<unknown>;
}

interface ClioPaintRunReceiptsApi {
  createReceipt?: (input: {
    projectId: string;
    sourceAppId: string;
    intent: string;
    inputObjectIds: string[];
  }) => Promise<{ ok?: boolean; receiptId?: string }>;
  finishReceipt?: (
    receiptId: string,
    outcome: {
      status: "completed" | "failed";
      affectedObjectIds?: string[];
      publicErrorReason?: string;
    },
  ) => Promise<unknown>;
}

interface ClioPaintExportLayer {
  id: string;
  name: string;
  kind: ClioPaintLayerKind;
  visible: boolean;
  locked: boolean;
  width: number;
  height: number;
  bits: Uint8Array;
}

interface ClioPaintWindowHooks {
  clioPaintEventPoint?: (event: PointerEvent) => ClioPaintPoint;
  clioPaintDecodeLayerBits?: (dataUrl: string, width: number, height: number) => Promise<Uint8Array | null>;
  clioPaintCanvasBlob?: () => Promise<Blob>;
  clioPaintLayerBlob?: (layer: ClioPaintExportLayer) => Promise<Blob>;
  clioPaintPackImageData?: (imageData: ClioPaintImageDataLike) => Uint8Array;
}

interface ClioPaintElements {
  root: HTMLElement | null;
  pane: HTMLElement | null;
  toolbar: HTMLElement | null;
  widths: HTMLElement | null;
  patterns: HTMLElement | null;
  current: HTMLElement | null;
  touchSwatch: HTMLElement | null;
  touchWidth: HTMLElement | null;
  viewport: HTMLElement | null;
  sizer: HTMLElement | null;
  view: HTMLCanvasElement | null;
  canvas: HTMLCanvasElement | null;
  layersHost: HTMLElement | null;
  zoom: HTMLSelectElement | null;
  read: HTMLButtonElement | null;
  popover: HTMLElement | null;
  statusLabel: HTMLElement | null;
  savedLabel: HTMLElement | null;
  result: HTMLElement | null;
  resultSketchImg: HTMLImageElement | null;
  resultMarkdown: HTMLElement | null;
  resultUnread: HTMLElement | null;
  resultApply: HTMLButtonElement | null;
}

interface ClioPaintPending {
  layerId: string;
  width: number;
  height: number;
  bits: Uint8Array;
}

type ClioPaintShapeTool = "line" | "rect" | "rect-filled" | "rrect" | "rrect-filled" | "oval" | "oval-filled";
type ClioPaintStrokeTool = "pencil" | "eraser" | "brush";
type ClioPaintFreehandTool = "free" | "free-filled";
type ClioPaintPolygonTool = "poly" | "poly-filled";

/** A pencil, eraser or brush stroke: where it last was, and what it stamps there. */
type ClioPaintStrokeDrawing =
  | { tool: "pencil"; last: ClioPaintPoint; value: number }
  | { tool: "eraser"; last: ClioPaintPoint; shape: ClioPaintBitmap }
  | { tool: "brush"; last: ClioPaintPoint };

/** A shape dragged out from `start`, redrawn from the pending bitmap on every move. */
interface ClioPaintShapeDrawing {
  tool: ClioPaintShapeTool;
  kind: ClioPaintConstrainKind;
  filled: boolean;
  start: ClioPaintPoint;
  current: ClioPaintPoint;
  constrain: boolean;
}

/** A freehand outline; `filled` also paints the inside with the current pattern. */
interface ClioPaintFreehandDrawing {
  tool: ClioPaintFreehandTool;
  points: ClioPaintPoint[];
  filled: boolean;
}

interface ClioPaintMarqueeDrawing {
  tool: "marquee";
  start: ClioPaintPoint;
  current: ClioPaintPoint;
  constrain: boolean;
  mode: ClioPaintSelectionMode;
  base: ClioPaintSelection | null;
}

interface ClioPaintLassoDrawing {
  tool: "lasso";
  points: ClioPaintPoint[];
  mode: ClioPaintSelectionMode;
  base: ClioPaintSelection | null;
}

interface ClioPaintMoveDrawing {
  tool: "move";
  start: ClioPaintPoint;
  origin: ClioPaintPoint;
  duplicate: boolean;
  snapper: ClioPaintSnapper | null;
  guides: ClioPaintSnapGuide[];
}

/** The operation a press began: what the moves feed and what the lift ends. */
type ClioPaintDrawingState =
  | ClioPaintStrokeDrawing
  | ClioPaintShapeDrawing
  | ClioPaintFreehandDrawing
  | ClioPaintMarqueeDrawing
  | ClioPaintLassoDrawing
  | ClioPaintMoveDrawing
  | { tool: "spray"; at: ClioPaintPoint }
  | { tool: "pan"; scrollLeft: number; scrollTop: number; clientX: number; clientY: number }
  | { tool: "fill"; at: ClioPaintPoint };

function clioPaintIsStroke(drawing: ClioPaintDrawingState): drawing is ClioPaintStrokeDrawing {
  return drawing.tool === "pencil" || drawing.tool === "eraser" || drawing.tool === "brush";
}

function clioPaintIsShape(drawing: ClioPaintDrawingState): drawing is ClioPaintShapeDrawing {
  return (
    drawing.tool === "line" ||
    drawing.tool === "rect" ||
    drawing.tool === "rect-filled" ||
    drawing.tool === "rrect" ||
    drawing.tool === "rrect-filled" ||
    drawing.tool === "oval" ||
    drawing.tool === "oval-filled"
  );
}

function clioPaintIsFreehand(drawing: ClioPaintDrawingState): drawing is ClioPaintFreehandDrawing {
  return drawing.tool === "free" || drawing.tool === "free-filled";
}

function clioPaintIsMarquee(drawing: ClioPaintDrawingState): drawing is ClioPaintMarqueeDrawing {
  return drawing.tool === "marquee";
}

function clioPaintIsLasso(drawing: ClioPaintDrawingState): drawing is ClioPaintLassoDrawing {
  return drawing.tool === "lasso";
}

function clioPaintIsMove(drawing: ClioPaintDrawingState): drawing is ClioPaintMoveDrawing {
  return drawing.tool === "move";
}

interface ClioPaintPolygonState {
  tool: ClioPaintPolygonTool;
  points: ClioPaintPoint[];
  filled: boolean;
}

interface ClioPaintGestureState {
  distance: number;
  x: number;
  y: number;
}

/** The page's size at the current magnification. */
interface ClioPaintPage {
  width: number;
  height: number;
}

/** A region lifted off its layer: the float's own arrays and layer are all present. */
interface ClioPaintLiftedSelection extends ClioPaintSelection {
  lifted: true;
  layerId: string;
  bits: Uint8Array;
  mask: Uint8Array;
}

function clioPaintIsLifted(selection: ClioPaintSelection | null | undefined): selection is ClioPaintLiftedSelection {
  return Boolean(selection?.lifted && selection.bits && selection.mask && selection.layerId);
}

type ClioPaintResultKind = "outline" | "prompt";

export interface ClioPaintResult {
  kind: ClioPaintResultKind;
  markdown: string;
  promptText: string;
}

interface ClioPaintState {
  readonly doc: ClioPaintBitmap | null;
  projectId: string;
  attachmentId: string;
  dirty: boolean;
  tool: ClioPaintTool;
  pattern: number;
  lineWidth: number;
  brush: number;
  grid: boolean;
  zoom: number;
  layers: ClioPaintLiveLayer[];
  activeLayerId: string;
  snapshot: ClioPaintSnapshot | null;
  savedSnapshot: ClioPaintSnapshot | null;
  historyApi: ClioPaintEditHistory | null;
  pending: ClioPaintPending | null;
  selection: ClioPaintSelection | null;
  duplicateOnDrag: boolean;
  drawing: ClioPaintDrawingState | null;
  polygon: ClioPaintPolygonState | null;
  hover: ClioPaintPoint | null;
  last: ClioPaintPoint | null;
  pointers: Map<number, ClioPaintPoint>;
  gesture: ClioPaintGestureState | null;
  patterns: number[][];
  docStale: boolean;
  traceShown: boolean;
  ants: number;
  lastResult: ClioPaintResult | null;
  embedOwner: ((payload: { png: string }) => void) | null;
}

interface ClioPaintCursors {
  pencil: string;
  fill: string;
  spray: string;
  lasso: string;
  hand: string;
  [tool: string]: string | undefined;
}

export interface ClioPaintInstallLayerEntry {
  id?: string | undefined;
  name?: string | undefined;
  kind?: string | undefined;
  visible?: boolean | undefined;
  locked?: boolean | undefined;
  bits?: Uint8Array | undefined;
}

export interface ClioPaintPublicState {
  projectId: string;
  attachmentId: string;
  dirty: boolean;
  tool: ClioPaintTool;
  pattern: number;
  lineWidth: number;
  zoom: number;
  width: number;
  height: number;
  hasSelection: boolean;
  hasFloat: boolean;
  layerCount: number;
  activeLayer: string;
  undoDepth: number;
  redoDepth: number;
  hasResult: boolean;
}

export interface ClioPaintPublicLayer {
  id: string;
  name: string;
  kind: ClioPaintLayerKind;
  visible: boolean;
  locked: boolean;
}

export interface ClioPaintWindowApi {
  readonly open: () => Promise<void>;
  readonly attach: () => Promise<void>;
  readonly editEmbed: (
    data: { png?: string | undefined } | null | undefined,
    options?: { onChange?: ((payload: { png: string }) => void) | undefined },
  ) => Promise<boolean>;
  readonly trace: (record: ClioPaintRecordInput) => Promise<boolean>;
  readonly compositeDataUrl: () => string;
  readonly currentTool: () => ClioPaintTool;
  readonly menuChecked: (key: string) => boolean;
  readonly setTool: (tool: string) => void;
  readonly setPattern: (index: number) => void;
  readonly setLineWidth: (width: number | string) => void;
  readonly setZoom: (zoom: number | string) => void;
  readonly undo: () => boolean;
  readonly redo: () => boolean;
  readonly save: () => Promise<boolean>;
  readonly newPicture: (options?: { skipConfirm?: boolean; paper?: string }) => Promise<void>;
  readonly sketchToOutline: () => Promise<void>;
  readonly sketchToImagePrompt: () => Promise<void>;
  readonly dispose: () => ReturnType<DeskInstanceResources["dispose"]> | undefined;
  readonly resourceCount: () => number;
  readonly auditState: () => ClioPaintState;
  readonly state: () => ClioPaintPublicState;
  readonly layers: () => ClioPaintPublicLayer[];
  readonly pixel: (x: number | string, y: number | string) => number;
  readonly result: () => ClioPaintResult | null;
  readonly commandAvailability: (action?: unknown) => { available: boolean; reason: string };
}

declare global {
  interface Window {
    /**
     * This module's own functions, installed on `window` by
     * installClioPaintModule. They are read back by name on purpose: a page
     * and the instance contract replace them to stub the encoder, so the
     * installed function, not a local reference, is what runs.
     */
    clioPaintEventPoint: (event: PointerEvent) => ClioPaintPoint;
    clioPaintDecodeLayerBits: (dataUrl: string, width: number, height: number) => Promise<Uint8Array | null>;
    clioPaintCanvasBlob: () => Promise<Blob>;
    clioPaintLayerBlob: (layer: ClioPaintExportLayer) => Promise<Blob>;
    clioPaintPackImageData: (imageData: ClioPaintImageDataLike) => Uint8Array;
  }
}

function clioPaintHooks(): ClioPaintWindowHooks {
  return window as Window & ClioPaintWindowHooks;
}

function clioPaintEditHistoryFactory(): ClioPaintEditHistoryFactory {
  return window.AISystem6EditHistory as ClioPaintEditHistoryFactory;
}

function clioPaintEditSnap(): ClioPaintEditSnapApi | undefined {
  return window.AISystem6EditSnap as ClioPaintEditSnapApi | undefined;
}

function clioPaintEditLayersKit(): ClioPaintEditLayersApi | undefined {
  return window.AISystem6EditLayers as ClioPaintEditLayersApi | undefined;
}

function clioPaintEditAssets(): ClioPaintEditAssetsApi | undefined {
  return window.AISystem6EditAssets as ClioPaintEditAssetsApi | undefined;
}

function clioPaintClioStage(): ClioPaintClioStageApi | undefined {
  return window.AISystem6ClioStage as ClioPaintClioStageApi | undefined;
}

function clioPaintRunReceipts(): ClioPaintRunReceiptsApi | undefined {
  return window.AISystem6RunReceipts as ClioPaintRunReceiptsApi | undefined;
}

function clioPaintEventTargetClosest(target: EventTarget | null, selector: string): HTMLElement | null {
  const el = target as { closest?: (selectors: string) => Element | null } | null;
  const hit = el?.closest?.(selector);
  return hit ? (hit as HTMLElement) : null;
}

/** The fields of a loose record (a store record, an error), or null. */
function clioPaintRecordFields(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function clioPaintRecordString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** The picture a record carries: the original, else the preview. */
function clioPaintRecordDataUrl(record: ClioPaintRecordInput): string {
  const fields = clioPaintRecordFields(record);
  if (!fields) return "";
  return clioPaintRecordString(fields.originalDataUrl) || clioPaintRecordString(fields.previewDataUrl);
}

function clioPaintRecordName(record: ClioPaintRecordInput): string {
  const fields = clioPaintRecordFields(record);
  return fields ? clioPaintRecordString(fields.name) : "";
}

/** The message an error carries, for a run receipt and the status line. */
function clioPaintErrorMessage(error: unknown): string {
  const fields = clioPaintRecordFields(error);
  return (fields ? clioPaintRecordString(fields.message) : "") || String(error);
}

/** A record the attachment store handed back, as the record this window stages. */
function clioPaintStagedRecord(value: unknown): ClioPaintAttachmentRecord | null {
  const fields = clioPaintRecordFields(value);
  if (!fields || !clioPaintRecordString(fields.id)) return null;
  return fields as ClioPaintAttachmentRecord;
}

function installClioPaintWindow() {
  if (typeof document === "undefined") return;
  if (document.querySelector('[data-window="clioPaint"]')) return;
  window.AISystem6ApplicationShell.createWindow({
    windowName: "clioPaint",
    windowClass: "clio-paint-window",
    labelledBy: "clio-paint-title",
    // Naming law: a Clio- name marks an application (ClioTalk/ClioStage
    // precedent). Untranslated in both languages, so no titleKey.
    title: "ClioPaint",
    statusClass: "compact-status-bar clio-paint-status",
    statusHtml: `
          <span class="status-bar-leading clio-paint-info" id="clio-paint-status-label" aria-live="polite"></span>
          <span class="status-bar-trailing clio-paint-status-actions">
            <span class="clio-paint-saved" id="clio-paint-saved-label"></span>
            <label class="select-wrap clio-paint-zoom-wrap"><select id="clio-paint-zoom" data-i18n-aria-label="clio_paint_zoom_label" aria-label="Magnification"></select></label>
            <button class="btn mini-btn details-bar-button clio-paint-read-button" type="button" id="clio-paint-read" aria-haspopup="menu" aria-expanded="false" data-i18n="clio_paint_read_menu">Read Sketch</button>
          </span>`,
    beforePaneHtml: `
          <div class="clio-paint-patternbar" id="clio-paint-patternbar">
            <button class="clio-paint-current" type="button" id="clio-paint-current" data-i18n-aria-label="clio_paint_current_pattern" aria-label="Current pattern"><span class="clio-paint-swatch"></span></button>
            <div class="clio-paint-patterns" id="clio-paint-patterns" role="listbox" data-i18n-aria-label="clio_paint_patterns_label" aria-label="Patterns"></div>
          </div>`,
    paneClass: "clio-paint-pane",
    paneHtml: `
          <div class="clio-paint-body">
            <div class="clio-paint-palette">
              <div class="clio-paint-toolbar" id="clio-paint-toolbar" role="toolbar" data-i18n-aria-label="clio_paint_toolbar_label" aria-label="Paint tools"></div>
              <div class="clio-paint-widths" id="clio-paint-widths" role="radiogroup" data-i18n-aria-label="clio_paint_line_width_label" aria-label="Line width"></div>
              <div class="clio-paint-touchbar">
                <button class="clio-paint-touch-swatch" type="button" id="clio-paint-touch-swatch" aria-haspopup="true" data-i18n-aria-label="clio_paint_patterns_label" aria-label="Patterns"><span class="clio-paint-swatch"></span></button>
                <button class="clio-paint-touch-width" type="button" id="clio-paint-touch-width" aria-haspopup="true" data-clio-paint-width-shown="1" data-i18n-aria-label="clio_paint_line_width_label" aria-label="Line width"><i class="clio-paint-width-line" aria-hidden="true"></i></button>
                <span class="clio-paint-touch-spacer"></span>
                <button class="btn clio-paint-touch-history" type="button" data-action="clio-paint-undo" data-i18n-aria-label="undo" aria-label="Undo"><span class="clio-paint-glyph" data-clio-paint-glyph="undo" aria-hidden="true"></span></button>
                <button class="btn clio-paint-touch-history" type="button" data-action="clio-paint-redo" data-i18n-aria-label="redo" aria-label="Redo"><span class="clio-paint-glyph" data-clio-paint-glyph="redo" aria-hidden="true"></span></button>
              </div>
            </div>
            <div class="clio-paint-viewport window-frame-scroller" id="clio-paint-viewport" tabindex="0" data-clio-paint-tool="pencil" role="img" data-i18n-aria-label="clio_paint_canvas_label" aria-label="Painting canvas">
              <div class="clio-paint-sizer"><canvas class="clio-paint-view" id="clio-paint-view"></canvas></div>
            </div>
            <aside class="clio-paint-layers" id="clio-paint-layers" data-i18n-aria-label="clio_paint_layers_label" aria-label="Layers">
              <div class="clio-paint-layers-list" id="clio-paint-layers-list"></div>
              <div class="clio-paint-layers-actions">
                <button class="btn mini-btn" type="button" data-action="clio-paint-layer-new" data-i18n="clio_paint_layer_btn_new">New</button>
                <button class="btn mini-btn" type="button" data-action="clio-paint-layer-duplicate" data-i18n="clio_paint_layer_btn_duplicate">Copy</button>
                <button class="btn mini-btn" type="button" data-action="clio-paint-layer-merge-down" data-i18n="clio_paint_layer_btn_merge">Merge</button>
                <button class="btn mini-btn" type="button" data-action="clio-paint-layer-delete" data-i18n="clio_paint_layer_btn_delete">Delete</button>
              </div>
            </aside>
            <canvas id="clio-paint-canvas" class="clio-paint-canvas" width="${CLIO_PAINT_CANVAS_W}" height="${CLIO_PAINT_CANVAS_H}" hidden></canvas>
          </div>
          <div class="clio-paint-result" id="clio-paint-result" role="dialog" data-i18n-aria-label="clio_paint_read_menu" aria-label="Read Sketch" hidden>
            <div class="clio-paint-result-echo">
              <div class="clio-paint-result-sketch"><img id="clio-paint-result-sketch-img" alt=""></div>
              <div class="clio-paint-result-output">
                <pre class="clio-paint-result-markdown" id="clio-paint-result-markdown"></pre>
                <div class="clio-paint-result-unread" id="clio-paint-result-unread"></div>
              </div>
            </div>
            <div class="clio-paint-result-actions">
              <button class="btn" type="button" id="clio-paint-result-apply" data-action="clio-paint-result-apply" data-i18n="clio_paint_apply_outline" hidden>Apply to Outline</button>
              <button class="btn" type="button" id="clio-paint-result-copy" data-action="clio-paint-result-copy" data-i18n="copy">Copy</button>
              <button class="btn" type="button" id="clio-paint-result-dismiss" data-action="clio-paint-result-dismiss" data-i18n="close">Close</button>
            </div>
          </div>
          <div class="clio-paint-popover" id="clio-paint-popover" hidden></div>`,
  });
  // The palette's three lists are components (view.tsx), drawn into their
  // empty containers before the translation pass and the select chrome run.
  const root = document.querySelector('[data-window="clioPaint"]');
  const toolbar = root?.querySelector("#clio-paint-toolbar");
  if (toolbar) {
    drawInto(
      toolbar,
      "clio-paint:tools",
      h(ClioPaintToolButtonsView, { tools: CLIO_PAINT_TOOLS, pressed: "pencil", keySuffix: clioPaintToolKeySuffix }),
    );
  }
  const widths = root?.querySelector("#clio-paint-widths");
  if (widths)
    drawInto(widths, "clio-paint:widths", h(ClioPaintWidthButtonsView, { widths: CLIO_PAINT_LINE_WIDTHS, checked: 1 }));
  const zoom = root?.querySelector("#clio-paint-zoom");
  if (zoom) {
    drawInto(
      zoom,
      "clio-paint:zoom",
      h(ClioPaintZoomOptionsView, {
        options: CLIO_PAINT_ZOOMS.map((value: number) => ({ value, label: clioPaintZoomLabel(value) })),
        selected: 1,
      }),
    );
  }
  if (typeof applyLanguage === "function") applyLanguage();
  if (typeof initSystemSelectControls === "function") initSystemSelectControls();
}

const clioPaintState: ClioPaintState = {
  get doc() {
    return clioPaintActiveLayer()?.doc || null;
  },
  projectId: "",
  attachmentId: "",
  dirty: false,
  tool: "pencil",
  pattern: 1,
  lineWidth: 1,
  brush: 1,
  grid: false,
  zoom: 1,
  // The picture is a stack of 1-bit layers (bottom first); `doc` is the active
  // layer's packed bitmap, bit `x + y * width` set for ink, and what every
  // tool draws into. See the Layers and history section.
  layers: [],
  activeLayerId: "",
  // The last committed state of the stack, as tiles: what history snapshots,
  // and what "saved" is compared against (`savedSnapshot`).
  snapshot: null,
  savedSnapshot: null,
  historyApi: null,
  // The active layer as it was when the operation now in progress began.
  pending: null,
  // A marquee or lasso region (one coverage mask); once moved or transformed
  // it floats above its layer until it is dropped. See the Selection section.
  selection: null,
  duplicateOnDrag: false,
  drawing: null,
  polygon: null,
  hover: null,
  last: null,
  pointers: new Map(),
  gesture: null,
  patterns: [],
  docStale: true,
  // Whether any shown tracing layer was drawn on the guide canvas.
  traceShown: false,
  ants: 0,
  lastResult: null,
  embedOwner: null,
};

const EMPTY_CLIO_PAINT_ELEMENTS: ClioPaintElements = {
  root: null,
  pane: null,
  toolbar: null,
  widths: null,
  patterns: null,
  current: null,
  touchSwatch: null,
  touchWidth: null,
  viewport: null,
  sizer: null,
  view: null,
  canvas: null,
  layersHost: null,
  zoom: null,
  read: null,
  popover: null,
  statusLabel: null,
  savedLabel: null,
  result: null,
  resultSketchImg: null,
  resultMarkdown: null,
  resultUnread: null,
  resultApply: null,
};

function clioPaintElements(): ClioPaintElements {
  const root = document.querySelector<HTMLElement>('[data-window="clioPaint"]');
  // Controls are looked up inside the window's own root, never by a bare id:
  // a window that is rebuilt (or a second instance) must not be answered with
  // the first instance's nodes, and the ids stay in the markup for labels and
  // ARIA rather than as a global lookup path.
  if (!root) {
    clioPaintElementCache = null;
    return EMPTY_CLIO_PAINT_ELEMENTS;
  }
  if (clioPaintElementCache?.root === root) return clioPaintElementCache.elements;
  const elements: ClioPaintElements = {
    root,
    pane: root.querySelector<HTMLElement>(".clio-paint-pane"),
    toolbar: root.querySelector<HTMLElement>("#clio-paint-toolbar"),
    widths: root.querySelector<HTMLElement>("#clio-paint-widths"),
    patterns: root.querySelector<HTMLElement>("#clio-paint-patterns"),
    current: root.querySelector<HTMLElement>("#clio-paint-current"),
    touchSwatch: root.querySelector<HTMLElement>("#clio-paint-touch-swatch"),
    touchWidth: root.querySelector<HTMLElement>("#clio-paint-touch-width"),
    viewport: root.querySelector<HTMLElement>("#clio-paint-viewport"),
    sizer: root.querySelector<HTMLElement>(".clio-paint-sizer"),
    view: root.querySelector<HTMLCanvasElement>("#clio-paint-view"),
    canvas: root.querySelector<HTMLCanvasElement>("#clio-paint-canvas"),
    layersHost: root.querySelector<HTMLElement>("#clio-paint-layers-list"),
    zoom: root.querySelector<HTMLSelectElement>("#clio-paint-zoom"),
    read: root.querySelector<HTMLButtonElement>("#clio-paint-read"),
    popover: root.querySelector<HTMLElement>("#clio-paint-popover"),
    statusLabel: root.querySelector<HTMLElement>("#clio-paint-status-label"),
    savedLabel: root.querySelector<HTMLElement>("#clio-paint-saved-label"),
    result: root.querySelector<HTMLElement>("#clio-paint-result"),
    resultSketchImg: root.querySelector<HTMLImageElement>("#clio-paint-result-sketch-img"),
    resultMarkdown: root.querySelector<HTMLElement>("#clio-paint-result-markdown"),
    resultUnread: root.querySelector<HTMLElement>("#clio-paint-result-unread"),
    resultApply: root.querySelector<HTMLButtonElement>("#clio-paint-result-apply"),
  };
  clioPaintElementCache = { root, elements };
  return elements;
}

/** Cached control references; invalidated when the window root changes. */

let clioPaintElementCache: { root: HTMLElement; elements: ClioPaintElements } | null = null;

// Everything this window binds lives in one instance registry: listeners,
// timers and the like are released together when the window is really
// destroyed, and a hidden or WindowShade'd window keeps its picture, undo stack
// and unsaved edits because hiding is not destroying.
// Built when the window installs, where the classic file built it at load:
// the shared islands bundle is evaluated for every window, before ClioPaint
// is asked for, and must not need the instance registry then.
let clioPaintResources: DeskInstanceResources | null = null;

/**
 * The resource set for the CURRENT mount cycle. A destroyed window's set is
 * spent - a disposed registry refuses new registrations on purpose - so the
 * next mount gets its own, rather than quietly reusing a finished one.
 */
function clioPaintInstanceResources(): DeskInstanceResources {
  if (!clioPaintResources || clioPaintResources.disposed) {
    clioPaintResources = window.AISystem6InstanceResources.create("clioPaint");
  }
  return clioPaintResources;
}

function disposeClioPaint(): ReturnType<DeskInstanceResources["dispose"]> | undefined {
  clioPaintStopSpray();
  const outcome = clioPaintResources?.dispose("clio-paint-disposed");
  const root = document.querySelector<HTMLElement>('[data-window="clioPaint"]');
  // Written as "false" rather than deleted: a data-* attribute is a string, and
  // a destroyed-then-rebuilt window has to be able to bind again.
  if (root) root.dataset.clioPaintBound = "false";
  const viewport = root?.querySelector<HTMLElement>("#clio-paint-viewport");
  if (viewport) viewport.dataset.clioPaintWired = "false";
  clioPaintElementCache = null;
  return outcome;
}

/**
 * A bitmap as a PNG data URL: ink black, the rest white or transparent.
 * `scale` repeats each pixel so a glyph used as a CSS mask stays sharp at 1x,
 * 2x and 3x displays alike (96px divides evenly into 16, 32 and 48).
 */

function clioPaintBitmapDataUrl(
  bitmap: ClioPaintBitmap,
  { scale = 1, transparent = false }: { scale?: number; transparent?: boolean } = {},
): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width * scale;
  canvas.height = bitmap.height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  if (!transparent) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.fillStyle = "#000";
  for (let y = 0; y < bitmap.height; y += 1) {
    for (let x = 0; x < bitmap.width; x += 1) {
      if (bitmap.bits[y * bitmap.width + x]) ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  return canvas.toDataURL("image/png");
}

/**
 * A cursor keeps its black pixels and gets a one-pixel white halo, so it reads
 * on ink and on paper alike.
 */

function clioPaintCursorDataUrl(bitmap: ClioPaintBitmap, scale: number): string {
  const halo = clioPaintBitmap(bitmap.width, bitmap.height);
  const ink = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < bitmap.width && y < bitmap.height && bitmap.bits[y * bitmap.width + x] === 1;
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width * scale;
  canvas.height = bitmap.height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  for (let y = 0; y < bitmap.height; y += 1) {
    for (let x = 0; x < bitmap.width; x += 1) {
      let near = false;
      for (let j = -1; j <= 1 && !near; j += 1)
        for (let i = -1; i <= 1; i += 1)
          if (ink(x + i, y + j)) {
            near = true;
            break;
          }
      if (!near) continue;
      halo.bits[y * bitmap.width + x] = 1;
      ctx.fillStyle = ink(x, y) ? "#000" : "#fff";
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  return canvas.toDataURL("image/png");
}

function clioPaintPatternBit(index: number, x: number, y: number): number {
  const rows = clioPaintState.patterns[index] || clioPaintState.patterns[1];
  if (!rows) return 0;
  return ((rows[y & 7] ?? 0) >> (7 - (x & 7))) & 1;
}

function clioPaintPatternDataUrl(index: number): string {
  const rows = clioPaintState.patterns[index];
  if (!rows) return "";
  const bitmap = clioPaintBitmap(8, 8);
  for (let y = 0; y < 8; y += 1) {
    const row = rows[y] ?? 0;
    for (let x = 0; x < 8; x += 1) bitmap.bits[y * 8 + x] = (row >> (7 - x)) & 1;
  }
  return clioPaintBitmapDataUrl(bitmap);
}

function renderClioPaintPatterns(): void {
  const { patterns: container } = clioPaintElements();
  if (!container) return;
  if (container.dataset.clioPaintReady !== "true") {
    container.dataset.clioPaintReady = "true";
    clioPaintState.patterns.forEach((_pattern, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "clio-paint-pattern";
      button.dataset.clioPaintPattern = String(index);
      button.setAttribute("role", "option");
      button.setAttribute("aria-label", tr("clio_paint_pattern", index + 1));
      container.append(button);
    });
  }
  syncClioPaintPatterns();
}

function syncClioPaintPatterns(): void {
  const { root } = clioPaintElements();
  if (!root) return;
  root.querySelectorAll<HTMLElement>("[data-clio-paint-pattern]").forEach((button) => {
    const index = Number(button.dataset.clioPaintPattern);
    button.setAttribute("aria-selected", String(index === clioPaintState.pattern));
    button.style.setProperty("--clio-paint-pattern", `url(${clioPaintPatternDataUrl(index)})`);
  });
  const current = `url(${clioPaintPatternDataUrl(clioPaintState.pattern)})`;
  root.querySelectorAll<HTMLElement>(".clio-paint-swatch").forEach((swatch) => {
    swatch.style.setProperty("--clio-paint-pattern", current);
  });
}

function setClioPaintPattern(index: number): void {
  if (!clioPaintState.patterns[index]) return;
  clioPaintState.pattern = index;
  syncClioPaintPatterns();
}

function renderClioPaintGlyphs(): void {
  const { root } = clioPaintElements();
  if (!root) return;
  root.querySelectorAll<HTMLElement>("[data-clio-paint-glyph]").forEach((glyph) => {
    if (glyph.dataset.clioPaintGlyphReady === "true") return;
    const glyphName = glyph.dataset.clioPaintGlyph;
    const bitmap = glyphName ? CLIO_PAINT_GLYPHS[glyphName] : undefined;
    if (!bitmap) return;
    glyph.dataset.clioPaintGlyphReady = "true";
    glyph.style.setProperty(
      "--clio-paint-glyph",
      `url(${clioPaintBitmapDataUrl(bitmap, { scale: 6, transparent: true })})`,
    );
  });
  root.style.setProperty(
    "--clio-paint-check",
    `url(${clioPaintBitmapDataUrl(CLIO_PAINT_CHECK_GLYPH, { scale: 6, transparent: true })})`,
  );
}

// --- Tool selection ------------------------------------------------------

function setClioPaintTool(tool: string): void {
  if (!(CLIO_PAINT_TOOLS as readonly string[]).includes(tool)) return;
  const nextTool = tool as ClioPaintTool;
  if (nextTool !== clioPaintState.tool) {
    clioPaintCommitTextInput();
    if (clioPaintState.polygon) finishClioPaintPolygon();
    // Moving between the two selection tools keeps the region; any other tool
    // puts the floating pixels down where they are.
    const keepSelection =
      (nextTool === "marquee" || nextTool === "lasso") &&
      (clioPaintState.tool === "marquee" || clioPaintState.tool === "lasso");
    if (!keepSelection) clioPaintDropSelection();
  }
  clioPaintState.tool = nextTool;
  const { toolbar, viewport } = clioPaintElements();
  if (viewport) {
    viewport.dataset.clioPaintTool = nextTool;
    viewport.dataset.clioPaintSelection = "";
  }
  toolbar?.querySelectorAll<HTMLElement>("[data-clio-paint-tool]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.clioPaintTool === nextTool));
  });
  syncClioPaintCursor();
  showClioPaintInfo();
  requestClioPaintRender();
  if (typeof updateMenuState === "function") updateMenuState();
}

function setClioPaintLineWidth(width: number, { quiet = false }: { quiet?: boolean } = {}): void {
  if (!CLIO_PAINT_LINE_WIDTHS.includes(width)) return;
  clioPaintState.lineWidth = width;
  const { root, touchWidth } = clioPaintElements();
  root?.querySelectorAll<HTMLElement>("[data-clio-paint-width]").forEach((button) => {
    button.setAttribute("aria-checked", String(Number(button.dataset.clioPaintWidth) === width));
  });
  if (touchWidth) touchWidth.dataset.clioPaintWidthShown = String(width);
  if (!quiet) clioPaintFlash(width ? tr("clio_paint_width_set", width) : tr("clio_paint_width_none"));
}

/**
 * Double-clicking a tool is its shortcut, the way MacPaint's palette worked
 * and Photoshop kept for a tool's options: into FatBits from the pencil, the
 * whole page from the grabber, everything from the two selection tools, the
 * brush shapes from the brush, and the whole picture wiped from the eraser —
 * a step Undo takes back, like any other.
 */

function clioPaintDoubleClickTool(tool: string): void {
  if (tool === "pencil") toggleClioPaintFatBits();
  else if (tool === "hand") showClioPaintPage();
  else if (tool === "marquee") selectAllClioPaint();
  else if (tool === "lasso") selectAllClioPaint({ lasso: true });
  else if (tool === "brush") openClioPaintBrushShapes();
  else if (tool === "eraser") eraseAllClioPaint();
}

function clioPaintPut(x: number, y: number, value: number | boolean): void {
  if (clioPaintState.doc) clioPaintSetBit(clioPaintState.doc, x, y, value);
}

function clioPaintPixel(x: number, y: number): number {
  return clioPaintState.doc ? clioPaintGetBit(clioPaintState.doc, x, y) : 0;
}

function clioPaintPatternAt(x: number, y: number): number {
  return clioPaintPatternBit(clioPaintState.pattern, x, y);
}

function clioPaintMarkChanged(): void {
  clioPaintState.docStale = true;
  requestClioPaintRender();
}

/** Two tile maps laid over each other: ink wins. Tiles only one side has are shared as they are. */

function clioPaintMergeTiles(lower: ClioPaintTileMap, upper: ClioPaintTileMap): ClioPaintTileMap {
  const merged = new Map<string, Uint8Array>(lower);
  upper.forEach((tile, key) => {
    const base = merged.get(key);
    if (!base) {
      merged.set(key, tile);
      return;
    }
    const joined = new Uint8Array(tile.length);
    for (let i = 0; i < tile.length; i += 1) joined[i] = (base[i] ?? 0) | (tile[i] ?? 0);
    merged.set(key, joined);
  });
  return merged;
}

/** The layer folded into the one below it, or null when there is nothing to fold into. */

function clioPaintSnapshotMergeDown(snapshot: ClioPaintSnapshot, id: string): ClioPaintSnapshot | null {
  const index = clioPaintSnapshotIndex(snapshot, id);
  if (index < 1) return null;
  const upper = snapshot.layers[index];
  const lower = snapshot.layers[index - 1];
  if (!upper || !lower) return null;
  // A tracing layer is a guide, not ink: folding it into the picture (or the
  // picture into it) would make the guide part of what is saved.
  if (upper.kind === "tracing" || lower.kind === "tracing") return null;
  const layers = snapshot.layers.slice();
  layers.splice(index - 1, 2, clioPaintLayerRecord({ ...lower, tiles: clioPaintMergeTiles(lower.tiles, upper.tiles) }));
  return clioPaintSnapshot(snapshot.width, snapshot.height, layers);
}

/**
 * Bring a list of live layers in line with `next`, reusing every bitmap whose
 * tiles did not change and rewriting only the tiles that did. `previous` is
 * the snapshot the live layers currently show.
 */

function clioPaintLayersFromSnapshot(
  live: readonly ClioPaintLiveLayer[],
  previous: ClioPaintSnapshot | null | undefined,
  next: ClioPaintSnapshot,
): ClioPaintLiveLayer[] {
  const liveById = new Map<string, ClioPaintLiveLayer>(live.map((layer) => [layer.id, layer]));
  const previousById = new Map((previous?.layers || []).map((layer) => [layer.id, layer]));
  return next.layers.map((layer) => {
    const existing = liveById.get(layer.id);
    const before = previousById.get(layer.id);
    let doc: ClioPaintBitmap;
    if (existing && before && existing.doc.width === next.width && existing.doc.height === next.height) {
      doc = existing.doc;
      if (before.tiles !== layer.tiles) {
        const keys = new Set([...before.tiles.keys(), ...layer.tiles.keys()]);
        keys.forEach((key) => {
          if (before.tiles.get(key) === layer.tiles.get(key)) return;
          const { tx, ty } = clioPaintTileCoords(key);
          clioPaintWriteTile(doc, tx, ty, layer.tiles.get(key) ?? null);
        });
      }
    } else {
      doc = { width: next.width, height: next.height, bits: new Uint8Array(Math.ceil((next.width * next.height) / 8)) };
      layer.tiles.forEach((tile, key) => {
        const { tx, ty } = clioPaintTileCoords(key);
        clioPaintWriteTile(doc, tx, ty, tile);
      });
    }
    return { id: layer.id, name: layer.name, kind: layer.kind, visible: layer.visible, locked: layer.locked, doc };
  });
}

// ---- end of pure -------------------------------------------------------------

let clioPaintLayerCounter = 0;
// Which end of a step is being weighed: a recorded step weighs the state
// before it ("older"), an Undo pushes the state it leaves onto Redo ("newer").
let clioPaintWeighMode: ClioPaintWeightMode = "older";

function clioPaintNewLayerId(): string {
  clioPaintLayerCounter += 1;
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `layer-${Date.now().toString(36)}-${clioPaintLayerCounter}-${Math.random().toString(36).slice(2, 8)}`;
}

function clioPaintActiveLayer(): ClioPaintLiveLayer | null {
  const layers = clioPaintState.layers;
  return layers.find((layer) => layer.id === clioPaintState.activeLayerId) || layers[layers.length - 1] || null;
}

function clioPaintLayerById(id: string): ClioPaintLiveLayer | null {
  return clioPaintState.layers.find((layer) => layer.id === id) || null;
}

/**
 * The active layer's bitmap. Installing a picture (at load, on New, on open)
 * always leaves a layer in the stack, and deleting refuses the last one, so
 * this only fails where reading `doc` off the state used to throw.
 */
function clioPaintDoc(): ClioPaintBitmap {
  const doc = clioPaintState.doc;
  if (!doc) throw new Error("clio_paint_no_document");
  return doc;
}

/** The chosen brush's stamp. `brush` is an index into CLIO_PAINT_BRUSHES. */
function clioPaintBrush(): ClioPaintBitmap | null {
  return CLIO_PAINT_BRUSHES[clioPaintState.brush] ?? null;
}

function clioPaintDefaultLayerName(kind: ClioPaintLayerKind | string): string {
  const count = (clioPaintState.snapshot?.layers || []).filter((layer) => layer.kind === kind).length + 1;
  return tr(kind === "tracing" ? "clio_paint_tracing_name" : "clio_paint_layer_name", count);
}

/**
 * Lay a whole new picture down: layers are {id?, name?, kind?, visible?,
 * locked?, bits?}, bottom first. History starts empty and this is the state
 * "saved" is measured against.
 */

function clioPaintInstallPicture(width: number, height: number, entries: readonly ClioPaintInstallLayerEntry[]): void {
  const size = Math.ceil((width * height) / 8);
  const layers: ClioPaintLiveLayer[] = (entries.length ? entries : [{}]).map((entry, index) => {
    const kind: ClioPaintLayerKind = entry.kind === "tracing" ? "tracing" : "ink";
    return {
      id: entry.id || clioPaintNewLayerId(),
      name: entry.name || tr(kind === "tracing" ? "clio_paint_tracing_name" : "clio_paint_layer_name", index + 1),
      kind,
      visible: entry.visible !== false,
      locked: entry.locked === true,
      doc: { width, height, bits: entry.bits || new Uint8Array(size) },
    };
  });
  clioPaintState.layers = layers;
  const top =
    layers
      .slice()
      .reverse()
      .find((layer) => layer.kind !== "tracing") || layers[layers.length - 1];
  clioPaintState.activeLayerId = top?.id ?? "";
  clioPaintState.snapshot = clioPaintSnapshotOfLayers(layers, width, height);
  clioPaintResetHistory();
  clioPaintMarkChanged();
  renderClioPaintLayers();
}

function clioPaintHistory(): ClioPaintEditHistory {
  if (!clioPaintState.historyApi) {
    clioPaintState.historyApi = clioPaintEditHistoryFactory().createEditHistory({
      read: () => clioPaintState.snapshot,
      write: (snapshot) => clioPaintShowSnapshot(snapshot),
      equals: (a, b) => a === b,
      limit: CLIO_PAINT_HISTORY_LIMIT,
      weigh: (snapshot) => clioPaintSnapshotWeight(snapshot, clioPaintWeighMode),
      budget: CLIO_PAINT_HISTORY_BUDGET,
      onChange: () => clioPaintNotifyEmbed(),
    });
  }
  return clioPaintState.historyApi;
}

/** Make the live layers show `snapshot`. Never records anything. */

function clioPaintShowSnapshot(snapshot: ClioPaintSnapshot): void {
  const previous = clioPaintState.snapshot;
  clioPaintState.layers = clioPaintLayersFromSnapshot(clioPaintState.layers, previous, snapshot);
  clioPaintState.snapshot = snapshot;
  if (!clioPaintState.layers.some((layer) => layer.id === clioPaintState.activeLayerId)) {
    clioPaintState.activeLayerId = clioPaintState.layers[clioPaintState.layers.length - 1]?.id || "";
  }
  clioPaintState.selection = null;
  clioPaintState.drawing = null;
  clioPaintState.polygon = null;
  clioPaintState.pending = null;
  clioPaintMarkChanged();
  renderClioPaintLayers();
}

/**
 * Remember the active layer as it is now, before the tool about to run
 * changes it. Shape previews redraw from this, Escape puts it back, and the
 * commit compares against it to find the tiles that changed.
 */
function clioPaintSnapshotPending(): boolean {
  const layer = clioPaintActiveLayer();
  if (!layer) return false;
  clioPaintState.pending = {
    layerId: layer.id,
    width: layer.doc.width,
    height: layer.doc.height,
    bits: layer.doc.bits.slice(),
  };
  return true;
}

/** Put the layer back the way the operation found it. The pending copy stays. */
function clioPaintRestorePending(): boolean {
  const pending = clioPaintState.pending;
  if (!pending) return false;
  const layer = clioPaintLayerById(pending.layerId);
  if (layer) layer.doc.bits.set(pending.bits);
  // A floating region belongs to the operation being undone.
  clioPaintState.selection = null;
  clioPaintMarkChanged();
  return true;
}

/** Redraw a preview from the pending bitmap, leaving the snapshot in place. */
function clioPaintRepaintFromPending(): boolean {
  const pending = clioPaintState.pending;
  if (!pending) return false;
  const layer = clioPaintLayerById(pending.layerId);
  if (layer) layer.doc.bits.set(pending.bits);
  return true;
}

/**
 * Close the step a tool just finished: the tiles that differ from the pending
 * bitmap become the next snapshot, and the snapshot before it is what Undo
 * returns to, tagged with what the operation was. A click that changed
 * nothing — a fill on an area already that pattern — writes no step.
 */

function clioPaintCommitHistory(labelKey: string): boolean {
  const pending = clioPaintState.pending;
  if (!pending) return false;
  clioPaintState.pending = null;
  const layer = clioPaintLayerById(pending.layerId);
  if (!layer) return false;
  const keys = clioPaintChangedTileKeys(pending.bits, layer.doc.bits, layer.doc.width, layer.doc.height);
  if (!keys.size) return false;
  clioPaintHistory().change(labelKey, () => {
    const previous = clioPaintState.snapshot;
    if (!previous) return;
    const record = previous.layers.find((entry) => entry.id === layer.id);
    if (!record) return;
    const next = clioPaintSnapshotReplaceLayer(previous, layer.id, {
      tiles: clioPaintDeriveTiles(record.tiles, layer.doc, keys),
    });
    clioPaintLinkSnapshots(previous, next);
    clioPaintState.snapshot = next;
  });
  clioPaintAfterEdit();
  return true;
}

function clioPaintAfterEdit(): void {
  clioPaintSyncDirtyFromSaved();
  syncClioPaintStatus();
  renderClioPaintLayers();
}

function clioPaintHistoryDepth(): { past: number; future: number; weight: number } {
  const size = clioPaintHistory().size();
  return { past: size.undo, future: size.redo, weight: size.weight };
}

function clioPaintCanUndo(): boolean {
  return Boolean(clioPaintState.selection?.lifted) || clioPaintHistory().canUndo();
}

function clioPaintCanRedo(): boolean {
  return clioPaintHistory().canRedo();
}

// Edit > Undo / Redo reach the picture through the desk's Edit menu route:
// runEditCommand asks the window's registered history when no text field has
// the focus. The picture no longer claims ⌘Z in the capture phase.

/** Did Undo land back on the picture that is already saved? Say so. */
function clioPaintSyncDirtyFromSaved(): void {
  clioPaintState.dirty =
    Boolean(clioPaintState.selection?.lifted) ||
    !clioPaintSnapshotsEqual(clioPaintState.snapshot, clioPaintState.savedSnapshot);
}

function clioPaintResetHistory(): void {
  clioPaintState.historyApi = null;
  clioPaintState.selection = null;
  clioPaintState.drawing = null;
  clioPaintState.polygon = null;
  clioPaintState.pending = null;
  clioPaintState.savedSnapshot = clioPaintState.snapshot;
}

function clioPaintTravel(direction: "undo" | "redo"): boolean {
  cancelClioPaintOperation({ quiet: true });
  const history = clioPaintHistory();
  const label = direction === "undo" ? history.undoLabel() : history.redoLabel();
  clioPaintState.selection = null;
  // Undo hands the state it leaves to Redo, so that is the end that is weighed.
  clioPaintWeighMode = direction === "undo" ? "newer" : "older";
  let moved = false;
  try {
    moved = history[direction]();
  } finally {
    clioPaintWeighMode = "older";
  }
  if (!moved) return false;
  clioPaintAfterEdit();
  setStatus(tr(direction === "undo" ? "clio_paint_undid" : "clio_paint_redid", tr(label)));
  return true;
}

function undoClioPaint(): boolean {
  cancelClioPaintOperation({ quiet: true });
  // A region still floating has not been written yet, so Undo takes it back.
  if (clioPaintCancelFloat({ quiet: true })) {
    setStatus(tr("clio_paint_op_cancelled"));
    return true;
  }
  return clioPaintTravel("undo");
}

function redoClioPaint(): boolean {
  return clioPaintTravel("redo");
}

/**
 * Escape means "put it back", the way JS Paint's cancel() discards the state a
 * cancelled operation would have left behind: the pending bitmap returns and
 * no step is written, so a mis-drag costs nothing and leaves no trace in the
 * menu. An aborted move drops the marquee too — the pixels are back where they
 * started, so the selection that no longer describes anything goes with them.
 */
function cancelClioPaintOperation({ quiet = false }: { quiet?: boolean } = {}): boolean {
  const drawing = clioPaintState.drawing;
  const polygon = clioPaintState.polygon;
  if (!drawing && !polygon) return false;
  clioPaintStopSpray();
  const hadPixels = Boolean(clioPaintState.pending);
  const wasSelectionWork = drawing?.tool === "move" || drawing?.tool === "marquee" || drawing?.tool === "lasso";
  clioPaintRestorePending();
  clioPaintState.pending = null;
  clioPaintState.drawing = null;
  clioPaintState.polygon = null;
  if (wasSelectionWork) clioPaintState.selection = null;
  syncClioPaintStatus();
  requestClioPaintRender();
  // Only a cancelled operation that had pixels under it has anything to
  // report: a marquee that was still being dragged just vanishes.
  if (hadPixels && !quiet) setStatus(tr("clio_paint_op_cancelled"));
  return true;
}

// --- Drawing engine --------------------------------------------------------

function clioPaintStamp(bitmap: ClioPaintBitmap, cx: number, cy: number, value: number | "pattern"): void {
  const ox = cx - Math.floor(bitmap.width / 2);
  const oy = cy - Math.floor(bitmap.height / 2);
  for (let j = 0; j < bitmap.height; j += 1) {
    for (let i = 0; i < bitmap.width; i += 1) {
      if (!bitmap.bits[j * bitmap.width + i]) continue;
      const x = ox + i;
      const y = oy + j;
      clioPaintPut(x, y, value === "pattern" ? clioPaintPatternAt(x, y) : value);
    }
  }
}

function clioPaintPenLine(from: ClioPaintPoint, to: ClioPaintPoint, width: number): void {
  if (width <= 0) return;
  const offset = Math.floor((width - 1) / 2);
  clioPaintLinePixels(from.x, from.y, to.x, to.y, (x: number, y: number) => {
    for (let j = 0; j < width; j += 1)
      for (let i = 0; i < width; i += 1) clioPaintPut(x - offset + i, y - offset + j, 1);
  });
}

function clioPaintEraserSize(): number {
  // The eraser keeps its size on the screen, so it covers fewer pixels as the
  // picture is magnified — the square under the pointer is the one that erases.
  return Math.max(2, Math.round(16 / clioPaintState.zoom));
}

function clioPaintBeginStroke(tool: ClioPaintStrokeTool, point: ClioPaintPoint): void {
  clioPaintSnapshotPending();
  let drawing: ClioPaintStrokeDrawing;
  if (tool === "pencil") {
    // MacPaint's pencil draws white when it starts on a black pixel, so a
    // single wrong pixel is fixed without reaching for the eraser.
    const value = clioPaintPixel(point.x, point.y) ? 0 : 1;
    clioPaintPut(point.x, point.y, value);
    drawing = { tool, last: point, value };
  } else if (tool === "eraser") {
    const shape = clioPaintBrushShape("square", clioPaintEraserSize());
    clioPaintStamp(shape, point.x, point.y, 0);
    drawing = { tool, last: point, shape };
  } else {
    const brush = clioPaintBrush();
    if (brush) clioPaintStamp(brush, point.x, point.y, "pattern");
    drawing = { tool, last: point };
  }
  clioPaintState.drawing = drawing;
  clioPaintMarkChanged();
}

function clioPaintStrokeSegment(from: ClioPaintPoint, to: ClioPaintPoint): void {
  const drawing = clioPaintState.drawing;
  if (!drawing) return;
  if (drawing.tool === "pencil") {
    clioPaintLinePixels(from.x, from.y, to.x, to.y, (x: number, y: number) => clioPaintPut(x, y, drawing.value));
  } else if (drawing.tool === "eraser") {
    clioPaintLinePixels(from.x, from.y, to.x, to.y, (x: number, y: number) => clioPaintStamp(drawing.shape, x, y, 0));
  } else if (drawing.tool === "brush") {
    const brush = clioPaintBrush();
    clioPaintLinePixels(from.x, from.y, to.x, to.y, (x: number, y: number) => {
      if (brush) clioPaintStamp(brush, x, y, "pattern");
    });
  }
  if (clioPaintIsStroke(drawing)) drawing.last = to;
  clioPaintMarkChanged();
}

function clioPaintEndStroke() {
  const drawing = clioPaintState.drawing;
  if (!drawing) return;
  clioPaintState.drawing = null;
  clioPaintCommitHistory(clioPaintToolLabelKey(drawing.tool));
}

// The spray can keeps spraying while the button is held, even with the pointer
// still, the way an airbrush does: the density comes from how long you stay.
let clioPaintSprayTimer: ReturnType<typeof setInterval> | null = null;

function clioPaintSprayAt(point: ClioPaintPoint): void {
  for (let k = 0; k < 14; k += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * 9;
    const x = Math.round(point.x + Math.cos(angle) * radius);
    const y = Math.round(point.y + Math.sin(angle) * radius);
    clioPaintPut(x, y, clioPaintPatternAt(x, y));
  }
  clioPaintMarkChanged();
}

function clioPaintBeginSpray(point: ClioPaintPoint): void {
  clioPaintSnapshotPending();
  clioPaintState.drawing = { tool: "spray", at: point };
  clioPaintSprayAt(point);
  clioPaintStopSpray();
  clioPaintSprayTimer = setInterval(() => {
    if (clioPaintState.drawing?.tool === "spray") clioPaintSprayAt(clioPaintState.drawing.at);
    else clioPaintStopSpray();
  }, 40);
}

function clioPaintStopSpray() {
  if (clioPaintSprayTimer) clearInterval(clioPaintSprayTimer);
  clioPaintSprayTimer = null;
}

function clioPaintBeginShape(tool: ClioPaintShapeTool, point: ClioPaintPoint): void {
  clioPaintSnapshotPending();
  const filled = tool.endsWith("-filled");
  // The palette's shape tools are the only source of `tool` here, and each one
  // names its own outline once "-filled" comes off.
  const kind = tool.replace("-filled", "") as ClioPaintConstrainKind;
  clioPaintState.drawing = { tool, kind, filled, start: point, current: point, constrain: false };
  clioPaintDrawShape(kind, point, point, filled);
  clioPaintMarkChanged();
}

/**
 * A line in black at the chosen width; a box shape as a border exactly the
 * line width thick, and a filled one painted with the current pattern inside
 * it. A hollow shape never has "no border" — it would draw nothing — so the
 * dotted width only means something to the filled half of the palette.
 */

function clioPaintDrawShape(
  kind: ClioPaintConstrainKind,
  start: ClioPaintPoint,
  end: ClioPaintPoint,
  filled: boolean,
): void {
  const width = clioPaintState.lineWidth;
  if (kind === "line") {
    clioPaintPenLine(start, end, Math.max(1, width));
    return;
  }
  const border = filled ? width : Math.max(1, width);
  const x0 = Math.min(start.x, end.x);
  const x1 = Math.max(start.x, end.x);
  const y0 = Math.min(start.y, end.y);
  const y1 = Math.max(start.y, end.y);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      if (!clioPaintShapeContains(kind, x0, y0, x1, y1, x, y)) continue;
      const inner =
        border > 0 ? clioPaintShapeContains(kind, x0 + border, y0 + border, x1 - border, y1 - border, x, y) : true;
      if (!inner) clioPaintPut(x, y, 1);
      else if (filled) clioPaintPut(x, y, clioPaintPatternAt(x, y));
    }
  }
}

function clioPaintPreviewShape(point: ClioPaintPoint, constrain?: boolean): void {
  const drawing = clioPaintState.drawing;
  if (!drawing || !clioPaintState.pending || !clioPaintIsShape(drawing)) return;
  // Redraw from the state the shape started from, so the outline that follows
  // the pointer never leaves a trail of earlier outlines behind it.
  clioPaintRepaintFromPending();
  if (constrain !== undefined) drawing.constrain = constrain === true;
  drawing.current = clioPaintConstrainPoint(
    drawing.start,
    point,
    drawing.kind === "line" ? "line" : "rect",
    drawing.constrain,
  );
  clioPaintDrawShape(drawing.kind, drawing.start, drawing.current, drawing.filled);
  clioPaintMarkChanged();
  clioPaintShowDragSize(drawing.current.x - drawing.start.x, drawing.current.y - drawing.start.y);
}

function clioPaintEndShape(): void {
  const drawing = clioPaintState.drawing;
  if (!drawing) return;
  clioPaintState.drawing = null;
  clioPaintCommitHistory(clioPaintToolLabelKey(drawing.tool));
}

function clioPaintDrawOutline(points: readonly ClioPaintPoint[], filled: boolean, close: boolean): void {
  if (!points.length) return;
  if (filled && points.length > 2) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    points.forEach((point) => {
      x0 = Math.min(x0, point.x);
      x1 = Math.max(x1, point.x);
      y0 = Math.min(y0, point.y);
      y1 = Math.max(y1, point.y);
    });
    for (let y = y0; y <= y1; y += 1)
      for (let x = x0; x <= x1; x += 1) {
        if (clioPaintPointInPolygon(points, x + 0.5, y + 0.5)) clioPaintPut(x, y, clioPaintPatternAt(x, y));
      }
  }
  const width = filled ? clioPaintState.lineWidth : Math.max(1, clioPaintState.lineWidth);
  for (let i = 0; i < points.length - 1; i += 1) {
    const from = points[i];
    const to = points[i + 1];
    if (from && to) clioPaintPenLine(from, to, width);
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (close && points.length > 2 && first && last) clioPaintPenLine(last, first, width);
}

function clioPaintBeginFreehand(tool: ClioPaintFreehandTool, point: ClioPaintPoint): void {
  clioPaintSnapshotPending();
  clioPaintState.drawing = { tool, points: [point], filled: tool.endsWith("-filled") };
}

function clioPaintExtendFreehand(point: ClioPaintPoint): void {
  const drawing = clioPaintState.drawing;
  if (!drawing || !clioPaintIsFreehand(drawing)) return;
  const last = drawing.points[drawing.points.length - 1];
  if (!last) return;
  if (last.x === point.x && last.y === point.y) return;
  drawing.points.push(point);
  clioPaintRepaintFromPending();
  clioPaintDrawOutline(drawing.points, drawing.filled, false);
  clioPaintMarkChanged();
}

function clioPaintEndFreehand(): void {
  const drawing = clioPaintState.drawing;
  if (!drawing || !clioPaintIsFreehand(drawing)) return;
  clioPaintState.drawing = null;
  clioPaintRepaintFromPending();
  clioPaintDrawOutline(drawing.points, drawing.filled, true);
  clioPaintMarkChanged();
  clioPaintCommitHistory(clioPaintToolLabelKey(drawing.tool));
}

/**
 * A polygon is one click per corner. It closes on a double-click, on Return,
 * or on a click back at its first corner; Escape takes the whole of it back.
 */

function clioPaintPolygonClick(tool: ClioPaintPolygonTool, point: ClioPaintPoint): void {
  const polygon = clioPaintState.polygon;
  if (!polygon) {
    clioPaintSnapshotPending();
    clioPaintState.polygon = { tool, points: [point], filled: tool.endsWith("-filled") };
  } else {
    const first = polygon.points[0];
    const closeEnough = 6 / clioPaintState.zoom;
    if (
      first &&
      polygon.points.length > 2 &&
      Math.abs(first.x - point.x) <= closeEnough &&
      Math.abs(first.y - point.y) <= closeEnough
    ) {
      finishClioPaintPolygon();
      return;
    }
    polygon.points.push(point);
  }
  const next = clioPaintState.polygon;
  if (!next) return;
  clioPaintRepaintFromPending();
  clioPaintDrawOutline(next.points, next.filled, false);
  clioPaintMarkChanged();
}

function finishClioPaintPolygon() {
  const polygon = clioPaintState.polygon;
  if (!polygon) return false;
  clioPaintState.polygon = null;
  clioPaintRepaintFromPending();
  clioPaintDrawOutline(polygon.points, polygon.filled, true);
  clioPaintMarkChanged();
  clioPaintCommitHistory(clioPaintToolLabelKey(polygon.tool));
  return true;
}

function clioPaintFloodFill(point: ClioPaintPoint): void {
  const doc = clioPaintDoc();
  if (point.x < 0 || point.y < 0 || point.x >= doc.width || point.y >= doc.height) return;
  clioPaintSnapshotPending();
  const target = clioPaintPixel(point.x, point.y);
  const seen = new Uint8Array(doc.width * doc.height);
  const same = (x: number, y: number): boolean => !seen[y * doc.width + x] && clioPaintGetBit(doc, x, y) === target;
  const stack = [point.x, point.y];
  // Scanline fill over the region the pointer landed in, marked first and
  // painted after: a pattern puts white pixels into a white region, so the
  // region cannot be told apart by colour while it is being painted.
  while (stack.length) {
    const y = stack.pop();
    let x = stack.pop();
    if (y === undefined || x === undefined) break;
    while (x >= 0 && same(x, y)) x -= 1;
    x += 1;
    let spanUp = false;
    let spanDown = false;
    while (x < doc.width && same(x, y)) {
      seen[y * doc.width + x] = 1;
      if (y > 0) {
        const open = same(x, y - 1);
        if (open && !spanUp) {
          stack.push(x, y - 1);
          spanUp = true;
        } else if (!open) spanUp = false;
      }
      if (y < doc.height - 1) {
        const open = same(x, y + 1);
        if (open && !spanDown) {
          stack.push(x, y + 1);
          spanDown = true;
        } else if (!open) spanDown = false;
      }
      x += 1;
    }
  }
  for (let i = 0; i < seen.length; i += 1) {
    if (!seen[i]) continue;
    const x = i % doc.width;
    const y = (i - x) / doc.width;
    clioPaintSetBit(doc, x, y, clioPaintPatternAt(x, y));
  }
  clioPaintMarkChanged();
  clioPaintCommitHistory(clioPaintToolLabelKey("fill"));
}

function eraseAllClioPaint(): void {
  clioPaintDropSelection();
  if (!clioPaintEditable()) return;
  clioPaintSnapshotPending();
  clioPaintDoc().bits.fill(0);
  clioPaintMarkChanged();
  // With layers, "everything" is the layer being drawn on.
  const key = clioPaintState.layers.length > 1 ? "clio_paint_erased_layer" : "clio_paint_erased_all";
  if (clioPaintCommitHistory("clio_paint_op_erase_all")) clioPaintFlash(tr(key));
}

/**
 * While a box is being dragged, the window's own status line says how big it
 * is — JS Paint prints the same figure under the canvas as you size a shape,
 * and it is the difference between drawing a 40-pixel box and guessing.
 */

function clioPaintShowDragSize(width: number, height: number): void {
  const { statusLabel } = clioPaintElements();
  if (!statusLabel) return;
  statusLabel.textContent = `${tr(clioPaintToolLabelKey(clioPaintState.drawing?.tool || clioPaintState.tool))}  ${tr("clio_paint_size", String(Math.abs(Math.round(width)) + 1), String(Math.abs(Math.round(height)) + 1))}`;
}

// --- Selection -------------------------------------------------------------
//
// A selection is one coverage mask (see clioPaintCombineSelection): the
// Select tool covers a rectangle and carries everything inside it, white
// included; the Lasso covers the outline drawn around it and carries only the
// ink, so it passes over whatever lies beneath. A new region replaces the old
// one, or combines with it while a modifier is held as it is begun: Shift
// adds, Option subtracts, Shift+Option keeps only where both are.
//
// The first move, nudge or effect lifts the region off the layer into a
// FLOAT that hangs above it. Until the float is put down the layer's bitmap
// is not touched: the view shows the layer with the float's source cut out and
// the float laid on top, and nothing has been written to history. It is put
// down by clicking outside it, pressing Return, or choosing another tool —
// that is the one step ("Move", or whichever effect came last) — and Escape
// takes it back as though it had never been lifted. While it is dragged it
// snaps to the page edges and centre and to the content of the other layers;
// holding Option during the drag turns the snapping off.

function clioPaintPointInSelection(point: ClioPaintPoint): boolean {
  const selection = clioPaintState.selection;
  if (!selection || selection.w <= 0 || selection.h <= 0) return false;
  const i = point.x - selection.x;
  const j = point.y - selection.y;
  if (i < 0 || j < 0 || i >= selection.w || j >= selection.h) return false;
  return selection.cover[j * selection.w + i] === 1;
}

/** Whether the pointer may change the active layer; if not, say why. */
function clioPaintEditable({ quiet = false }: { quiet?: boolean } = {}): boolean {
  const layer = clioPaintActiveLayer();
  if (!layer) return false;
  if (layer.locked) {
    if (!quiet) clioPaintFlash(tr("clio_paint_layer_locked"));
    return false;
  }
  if (!layer.visible) {
    if (!quiet) clioPaintFlash(tr("clio_paint_layer_hidden"));
    return false;
  }
  return true;
}

/**
 * Take the region's pixels off the layer into the float. The layer itself is
 * left as it is: the hole where they came from is cut out at the end, with
 * the float's new place. With `copy` there is no hole — the Option-drag
 * duplicate. The first lift also takes the pending copy that Escape and the
 * step compare against; `keepPending` is for a lift made in the middle of a
 * float that already holds one.
 */
function clioPaintLiftSelection({
  copy = false,
  keepPending = false,
}: {
  copy?: boolean;
  keepPending?: boolean;
} = {}): ClioPaintSelection | null {
  const selection = clioPaintState.selection;
  if (!selection || selection.lifted) return selection;
  const layer = clioPaintActiveLayer();
  if (!layer) return selection;
  if (!keepPending || !clioPaintState.pending) clioPaintSnapshotPending();
  const { w, h } = selection;
  const bits = new Uint8Array(w * h);
  const mask = new Uint8Array(w * h);
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      const k = j * w + i;
      if (!selection.cover[k]) continue;
      const value = clioPaintGetBit(layer.doc, selection.x + i, selection.y + j);
      if (!selection.opaque[k] && !value) continue;
      mask[k] = 1;
      bits[k] = value;
    }
  }
  Object.assign(selection, {
    lifted: true,
    layerId: layer.id,
    bits,
    mask,
    hole: copy ? null : { x: selection.x, y: selection.y, w, h, mask: mask.slice() },
    label: selection.label || "clio_paint_op_move",
  });
  clioPaintMarkChanged();
  clioPaintSyncDirtyFromSaved();
  syncClioPaintStatus();
  return selection;
}

/** The layer as the window draws it: with a float, its source cut out and the float on top. */

function clioPaintViewBits(layer: ClioPaintLiveLayer): Uint8Array {
  const selection = clioPaintState.selection;
  if (!selection?.lifted || selection.layerId !== layer.id) return layer.doc.bits;
  const view = { width: layer.doc.width, height: layer.doc.height, bits: layer.doc.bits.slice() };
  clioPaintClearHole(view, selection.hole);
  clioPaintStampSelectionInto(view, selection);
  return view.bits;
}

/**
 * Put the float down: cut the hole, lay the float over the layer, and write
 * the one step. A float put down exactly where it came from changes nothing
 * and writes nothing.
 */
function clioPaintDropSelection(): void {
  const selection = clioPaintState.selection;
  if (!selection) return;
  clioPaintState.selection = null;
  if (selection.lifted) {
    const layerId = selection.layerId;
    const layer = layerId ? clioPaintLayerById(layerId) : null;
    if (layer) {
      clioPaintClearHole(layer.doc, selection.hole);
      clioPaintStampSelectionInto(layer.doc, selection);
    }
    if (!clioPaintCommitHistory(selection.label || "clio_paint_op_move")) clioPaintSyncDirtyFromSaved();
  }
  const { viewport } = clioPaintElements();
  if (viewport) viewport.dataset.clioPaintSelection = "";
  clioPaintMarkChanged();
  syncClioPaintStatus();
  if (typeof updateMenuState === "function") updateMenuState();
}

/** Escape on a float: the layer goes back to what it was before the region was lifted. */
function clioPaintCancelFloat({ quiet = false }: { quiet?: boolean } = {}): boolean {
  const selection = clioPaintState.selection;
  if (!selection?.lifted) return false;
  clioPaintRestorePending();
  clioPaintState.pending = null;
  clioPaintState.selection = null;
  const { viewport } = clioPaintElements();
  if (viewport) viewport.dataset.clioPaintSelection = "";
  clioPaintSyncDirtyFromSaved();
  syncClioPaintStatus();
  requestClioPaintRender();
  if (typeof updateMenuState === "function") updateMenuState();
  if (!quiet) setStatus(tr("clio_paint_op_cancelled"));
  return true;
}

function clioPaintSetSelection(selection: ClioPaintSelection | null): void {
  clioPaintState.selection = selection ? { ...selection, lifted: false } : null;
  clioPaintState.ants = 0;
  requestClioPaintRender();
  if (typeof updateMenuState === "function") updateMenuState();
}

function clioPaintBeginMarquee(point: ClioPaintPoint, mode: ClioPaintSelectionMode = "replace"): void {
  const base =
    mode !== "replace" && clioPaintState.selection && !clioPaintState.selection.lifted
      ? clioPaintState.selection
      : null;
  clioPaintDropSelection();
  clioPaintState.drawing = { tool: "marquee", start: point, current: point, constrain: false, mode, base };
  clioPaintState.selection = base;
  requestClioPaintRender();
}

function clioPaintUpdateMarquee(point: ClioPaintPoint, constrain?: boolean): void {
  const drawing = clioPaintState.drawing;
  if (!drawing || !clioPaintIsMarquee(drawing)) return;
  // Shift at the press means "add", so it only squares the marquee when it is
  // pressed after the drag has begun.
  if (constrain !== undefined) drawing.constrain = constrain === true && drawing.mode === "replace";
  // Shift makes a square marquee, the same rule a rectangle is drawn under.
  drawing.current = clioPaintConstrainPoint(drawing.start, point, "rect", drawing.constrain);
  clioPaintShowDragSize(drawing.current.x - drawing.start.x, drawing.current.y - drawing.start.y);
  requestClioPaintRender();
}

function clioPaintEndMarquee(): void {
  const drawing = clioPaintState.drawing;
  clioPaintState.drawing = null;
  if (!drawing || !clioPaintIsMarquee(drawing)) return;
  const doc = clioPaintDoc();
  const x0 = Math.max(0, Math.min(drawing.start.x, drawing.current.x));
  const y0 = Math.max(0, Math.min(drawing.start.y, drawing.current.y));
  const x1 = Math.min(doc.width - 1, Math.max(drawing.start.x, drawing.current.x));
  const y1 = Math.min(doc.height - 1, Math.max(drawing.start.y, drawing.current.y));
  if (x1 - x0 < 1 && y1 - y0 < 1) {
    // A click with no drag selects nothing; with a modifier it leaves the old region alone.
    clioPaintSetSelection(drawing.mode === "replace" ? null : drawing.base);
    return;
  }
  clioPaintSetSelection(
    clioPaintCombineSelection(drawing.base, clioPaintRectSelection(x0, y0, x1 - x0 + 1, y1 - y0 + 1), drawing.mode),
  );
}

function clioPaintBeginLasso(point: ClioPaintPoint, mode: ClioPaintSelectionMode = "replace"): void {
  const base =
    mode !== "replace" && clioPaintState.selection && !clioPaintState.selection.lifted
      ? clioPaintState.selection
      : null;
  clioPaintDropSelection();
  clioPaintState.drawing = { tool: "lasso", points: [point], mode, base };
  clioPaintState.selection = base;
  requestClioPaintRender();
}

function clioPaintEndLasso(): void {
  const drawing = clioPaintState.drawing;
  clioPaintState.drawing = null;
  if (drawing && clioPaintIsLasso(drawing) && drawing.points.length >= 3) {
    clioPaintSetLassoSelection(drawing.points, drawing.mode, drawing.base);
    return;
  }
  clioPaintSetSelection(drawing && clioPaintIsLasso(drawing) && drawing.mode !== "replace" ? drawing.base : null);
}

function clioPaintSetLassoSelection(
  points: readonly ClioPaintPoint[],
  mode: ClioPaintSelectionMode = "replace",
  base: ClioPaintSelection | null = null,
): void {
  const doc = clioPaintDoc();
  const lasso = clioPaintLassoSelection(points, doc.width, doc.height);
  clioPaintSetSelection(clioPaintCombineSelection(base, lasso, mode));
}

/**
 * The snapper a float is dragged with: the page edges and centre, and the
 * content box of every other layer that has any ink.
 */
function clioPaintMoveSnapper(): ClioPaintSnapper | null {
  const create = clioPaintEditSnap()?.createSnapper;
  const doc = clioPaintState.doc;
  if (typeof create !== "function" || !doc) return null;
  const rects: ClioPaintSnapRect[] = [];
  clioPaintState.layers.forEach((layer) => {
    if (layer.id === clioPaintState.activeLayerId) return;
    const bounds = clioPaintInkBounds(layer.doc);
    if (bounds) rects.push({ id: layer.id, ...bounds });
  });
  return create({
    rects,
    frame: { x: 0, y: 0, w: doc.width, h: doc.height },
    threshold: Math.max(1, Math.round(6 / clioPaintState.zoom)),
  });
}

/**
 * Dragging from inside a selection moves those pixels instead of starting a
 * new one: the region is lifted into a float, follows the pointer, and stays
 * a float when the drag ends. JS Paint's selection is the same kind of object
 * — a floating canvas dragged from inside itself — and this is the half of it
 * that a sketch pad actually needs, since placing a box in the right spot is
 * most of sketching. With Option held the drag leaves a copy behind.
 */

function clioPaintBeginSelectionDrag(point: ClioPaintPoint): boolean {
  if (!clioPaintPointInSelection(point)) return false;
  // On a locked or hidden layer the press is still the selection's: it just
  // cannot pick it up, and must not start a second marquee over it.
  if (!clioPaintEditable()) return true;
  const duplicate = clioPaintState.duplicateOnDrag === true;
  const selection = clioPaintState.selection;
  // The press was inside the region, so a region is there to drag.
  if (!selection) return false;
  if (duplicate && selection.lifted) {
    // Leave a copy where the float is, then lift a fresh copy off it.
    const layerId = selection.layerId;
    const layer = layerId ? clioPaintLayerById(layerId) : null;
    if (layer) {
      clioPaintClearHole(layer.doc, selection.hole);
      clioPaintStampSelectionInto(layer.doc, selection);
    }
    selection.lifted = false;
    selection.hole = null;
  }
  clioPaintLiftSelection({ copy: duplicate, keepPending: true });
  selection.label = duplicate ? "clio_paint_op_duplicate" : "clio_paint_op_move";
  clioPaintState.drawing = {
    tool: "move",
    start: point,
    origin: { x: selection.x, y: selection.y },
    duplicate,
    snapper: clioPaintMoveSnapper(),
    guides: [],
  };
  return true;
}

function clioPaintDragSelection(point: ClioPaintPoint, snapOff = false): void {
  const drawing = clioPaintState.drawing;
  const selection = clioPaintState.selection;
  if (!drawing || !clioPaintIsMove(drawing) || !selection) return;
  let x = drawing.origin.x + (point.x - drawing.start.x);
  let y = drawing.origin.y + (point.y - drawing.start.y);
  drawing.guides = [];
  if (drawing.snapper) {
    const snapped = drawing.snapper.snap({ x, y, w: selection.w, h: selection.h }, { disabled: snapOff === true });
    x = Math.round(snapped.x);
    y = Math.round(snapped.y);
    drawing.guides = snapped.guides;
  }
  selection.x = x;
  selection.y = y;
  clioPaintMarkChanged();
  const { statusLabel } = clioPaintElements();
  if (statusLabel)
    statusLabel.textContent = `${tr("clio_paint_op_move")}  ${tr("clio_paint_offset", selection.x - drawing.origin.x, selection.y - drawing.origin.y)}`;
  requestClioPaintRender();
}

/** The drag ends; the float stays up until it is put down. */
function clioPaintEndSelectionDrag(): void {
  const drawing = clioPaintState.drawing;
  if (!drawing || !clioPaintIsMove(drawing)) return;
  clioPaintState.drawing = null;
  showClioPaintInfo();
  requestClioPaintRender();
}

/**
 * The same move one pixel at a time, for placing a box exactly. It is the
 * same float, so a run of arrows and the drop after it are one step.
 */

function clioPaintNudgeSelection(dx: number, dy: number): boolean {
  const selection = clioPaintState.selection;
  if (!selection || selection.w <= 0 || selection.h <= 0) return false;
  if (!clioPaintEditable()) return true;
  clioPaintLiftSelection();
  selection.x += dx;
  selection.y += dy;
  clioPaintMarkChanged();
  requestClioPaintRender();
  return true;
}

function clearClioPaintSelection(): void {
  const selection = clioPaintState.selection;
  if (!selection) return;
  if (!clioPaintEditable()) return;
  if (selection.lifted) {
    // The float is thrown away and the hole it left stays cut.
    const layerId = selection.layerId;
    const layer = layerId ? clioPaintLayerById(layerId) : null;
    if (layer) clioPaintClearHole(layer.doc, selection.hole);
  } else {
    clioPaintSnapshotPending();
    const doc = clioPaintDoc();
    for (let j = 0; j < selection.h; j += 1) {
      for (let i = 0; i < selection.w; i += 1) {
        if (selection.cover[j * selection.w + i]) clioPaintSetBit(doc, selection.x + i, selection.y + j, 0);
      }
    }
  }
  clioPaintState.selection = null;
  clioPaintMarkChanged();
  clioPaintCommitHistory("clio_paint_op_clear");
  if (typeof updateMenuState === "function") updateMenuState();
}

function selectAllClioPaint({ lasso = false }: { lasso?: boolean } = {}): void {
  clioPaintDropSelection();
  const doc = clioPaintDoc();
  if (lasso) {
    clioPaintSetLassoSelection([
      { x: 0, y: 0 },
      { x: doc.width, y: 0 },
      { x: doc.width, y: doc.height },
      { x: 0, y: doc.height },
    ]);
  } else {
    clioPaintSetSelection(clioPaintRectSelection(0, 0, doc.width, doc.height));
  }
  const tool = lasso ? "lasso" : "marquee";
  if (clioPaintState.tool !== tool) {
    const selection = clioPaintState.selection;
    setClioPaintTool(tool);
    clioPaintState.selection = selection;
  }
  requestClioPaintRender();
  if (typeof updateMenuState === "function") updateMenuState();
}

// The Edit menu's picture commands. Each works on the selection as it floats,
// so a region can be flipped and then moved, or inverted twice, and the whole
// float is one step that Undo takes back (or Escape never writes).

type ClioPaintSelectionEffectName = Exclude<
  (typeof CLIO_PAINT_SELECTION_COMMANDS)[keyof typeof CLIO_PAINT_SELECTION_COMMANDS],
  null
>;

/** One Edit-menu operation on the lifted region; it rewrites the float in place. */
interface ClioPaintSelectionEffect {
  labelKey: string;
  apply(selection: ClioPaintLiftedSelection): void;
}

const CLIO_PAINT_SELECTION_EFFECTS: Record<ClioPaintSelectionEffectName, ClioPaintSelectionEffect> = {
  invert: {
    labelKey: "clio_paint_op_invert",
    apply(selection) {
      for (let k = 0; k < selection.bits.length; k += 1)
        if (selection.mask[k]) selection.bits[k] = (selection.bits[k] ?? 0) ^ 1;
    },
  },
  "flip-horizontal": {
    labelKey: "clio_paint_op_flip_horizontal",
    apply(selection) {
      const { w, h } = selection;
      Object.assign(
        selection,
        clioPaintRemapSelection(selection, w, h, (i, j) => j * w + (w - 1 - i)),
      );
    },
  },
  "flip-vertical": {
    labelKey: "clio_paint_op_flip_vertical",
    apply(selection) {
      const { w, h } = selection;
      Object.assign(
        selection,
        clioPaintRemapSelection(selection, w, h, (i, j) => (h - 1 - j) * w + i),
      );
    },
  },
  // Trace Edges: every shape in the region becomes its own outline, drawn one
  // pixel outside it, so a solid blot turns into a hollow one.
  "trace-edges": {
    labelKey: "clio_paint_op_trace_edges",
    apply(selection) {
      const w = selection.w + 2;
      const h = selection.h + 2;
      const source = new Uint8Array(w * h);
      for (let j = 0; j < selection.h; j += 1)
        for (let i = 0; i < selection.w; i += 1) {
          const k = j * selection.w + i;
          source[(j + 1) * w + i + 1] = (selection.bits[k] ?? 0) & (selection.mask[k] ?? 0);
        }
      const grown = clioPaintRemapSelection(selection, w, h, (i, j) => (j + 1) * w + i + 1);
      const bits = new Uint8Array(w * h);
      const mask = new Uint8Array(w * h);
      for (let j = 0; j < h; j += 1)
        for (let i = 0; i < w; i += 1) {
          const k = j * w + i;
          if (source[k]) {
            // The blot itself is replaced by its outline; where the region
            // carried white, that white stays and hollows it out.
            if (grown.opaque[k]) mask[k] = 1;
            continue;
          }
          let edge = false;
          for (let b = -1; b <= 1 && !edge; b += 1)
            for (let a = -1; a <= 1; a += 1) {
              const x = i + a;
              const y = j + b;
              if (x >= 0 && y >= 0 && x < w && y < h && source[y * w + x]) {
                edge = true;
                break;
              }
            }
          if (edge) {
            bits[k] = 1;
            mask[k] = 1;
            grown.cover[k] = 1;
          } else if (grown.opaque[k]) mask[k] = 1;
        }
      Object.assign(selection, {
        x: selection.x - 1,
        y: selection.y - 1,
        w,
        h,
        cover: grown.cover,
        opaque: grown.opaque,
        bits,
        mask,
      });
    },
  },
  "fill-selection": {
    labelKey: "clio_paint_op_fill_selection",
    apply(selection) {
      for (let j = 0; j < selection.h; j += 1)
        for (let i = 0; i < selection.w; i += 1) {
          const k = j * selection.w + i;
          if (selection.cover[k]) selection.mask[k] = 1;
          if (selection.mask[k]) selection.bits[k] = clioPaintPatternAt(selection.x + i, selection.y + j);
        }
    },
  },
};

function applyClioPaintSelectionEffect(name: ClioPaintSelectionEffectName): boolean {
  const effect = CLIO_PAINT_SELECTION_EFFECTS[name];
  if (!clioPaintState.selection) return false;
  if (!clioPaintEditable()) return false;
  const selection = clioPaintLiftSelection();
  if (!clioPaintIsLifted(selection)) return false;
  effect.apply(selection);
  selection.label = effect.labelKey;
  clioPaintState.ants = 0;
  clioPaintMarkChanged();
  clioPaintSyncDirtyFromSaved();
  syncClioPaintStatus();
  return true;
}

// --- Text ------------------------------------------------------------------

function clioPaintBeginText(point: ClioPaintPoint, event: PointerEvent): void {
  const { viewport } = clioPaintElements();
  if (!viewport) return;
  const rect = viewport.getBoundingClientRect();
  const input = document.createElement("input");
  input.type = "text";
  input.className = "clio-paint-text-input";
  input.setAttribute("aria-label", tr("clio_paint_tool_text"));
  input.style.setProperty("--clio-paint-text-x", `${viewport.scrollLeft + event.clientX - rect.left}px`);
  input.style.setProperty("--clio-paint-text-y", `${viewport.scrollTop + event.clientY - rect.top - 9}px`);
  viewport.append(input);
  input.focus();
  let settled = false;
  const commit = () => {
    if (settled) return;
    settled = true;
    const value = input.value;
    input.remove();
    if (value.trim()) clioPaintStampText(point, value.trim());
  };
  const cancel = () => {
    if (settled) return;
    settled = true;
    input.remove();
  };
  input.addEventListener("keydown", (keyEvent: KeyboardEvent) => {
    if (keyEvent.key === "Enter") {
      // The Enter that confirms an input-method candidate is not the writer's Enter.
      if (keyEvent.isComposing || keyEvent.keyCode === 229) return;
      keyEvent.preventDefault();
      commit();
      viewport.focus({ preventScroll: true });
    } else if (keyEvent.key === "Escape") {
      keyEvent.preventDefault();
      cancel();
      viewport.focus({ preventScroll: true });
    }
  });
  input.addEventListener("blur", commit, { once: true });
}

function clioPaintCommitTextInput(): void {
  clioPaintElements().root?.querySelector<HTMLInputElement>(".clio-paint-text-input")?.blur();
}

function clioPaintStampText(point: ClioPaintPoint, text: string): void {
  if (typeof document === "undefined") return;
  const scratch = document.createElement("canvas");
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const font = `12px Chicago_12, Chicago, "Songti SC", "PingFang SC", sans-serif`;
  ctx.font = font;
  const width = Math.max(1, Math.ceil(ctx.measureText(text).width) + 4);
  const height = 20;
  scratch.width = width;
  scratch.height = height;
  ctx.font = font;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#000";
  ctx.textBaseline = "top";
  ctx.fillText(text, 2, 3);
  const ink = clioPaintThreshold(ctx.getImageData(0, 0, width, height));
  if (!clioPaintEditable()) return;
  clioPaintSnapshotPending();
  for (let j = 0; j < height; j += 1)
    for (let i = 0; i < width; i += 1) {
      if (ink[j * width + i]) clioPaintPut(point.x - 2 + i, point.y - 3 + j, 1);
    }
  clioPaintMarkChanged();
  clioPaintCommitHistory(clioPaintToolLabelKey("text"));
}

// --- View: magnification, scrolling, rendering ------------------------------
//
// The picture is drawn into a canvas the size of the visible area, which
// stays pinned while the viewport scrolls a sizer as large as the page at the
// current magnification. The window's own System 6 scroll bars scroll that
// viewport like any other document, and the page sits on the desk with its
// edge and shadow, centred when it is smaller than the window.

function clioPaintPageSize(): ClioPaintPage {
  const doc = clioPaintDoc();
  return { width: Math.round(doc.width * clioPaintState.zoom), height: Math.round(doc.height * clioPaintState.zoom) };
}

function clioPaintPageOrigin(): ClioPaintPoint {
  const { viewport } = clioPaintElements();
  const clientWidth = viewport?.clientWidth || 0;
  const clientHeight = viewport?.clientHeight || 0;
  const page = clioPaintPageSize();
  return {
    x: Math.round(Math.max(CLIO_PAINT_DESK_MARGIN, (clientWidth - page.width) / 2)) - (viewport?.scrollLeft || 0),
    y: Math.round(Math.max(CLIO_PAINT_DESK_MARGIN, (clientHeight - page.height) / 2)) - (viewport?.scrollTop || 0),
  };
}

function clioPaintSyncContentSize(): void {
  const { viewport, sizer } = clioPaintElements();
  if (!viewport || !sizer) return;
  const page = clioPaintPageSize();
  sizer.style.setProperty("--clio-paint-content-w", `${page.width + CLIO_PAINT_DESK_MARGIN * 2}px`);
  sizer.style.setProperty("--clio-paint-content-h", `${page.height + CLIO_PAINT_DESK_MARGIN * 2}px`);
}

function clioPaintEventPoint(event: PointerEvent): ClioPaintPoint {
  const { view } = clioPaintElements();
  const rect = view?.getBoundingClientRect() || { left: 0, top: 0 };
  const origin = clioPaintPageOrigin();
  const zoom = clioPaintState.zoom;
  return {
    x: Math.floor((event.clientX - rect.left - origin.x) / zoom),
    y: Math.floor((event.clientY - rect.top - origin.y) / zoom),
  };
}

function clioPaintPointOnPage(point: ClioPaintPoint | null | undefined): boolean {
  const doc = clioPaintDoc();
  return !!point && point.x >= 0 && point.y >= 0 && point.x < doc.width && point.y < doc.height;
}

function clioPaintSnapPoint(point: ClioPaintPoint): ClioPaintPoint {
  if (!clioPaintState.grid) return point;
  return {
    x: Math.round(point.x / CLIO_PAINT_GRID) * CLIO_PAINT_GRID,
    y: Math.round(point.y / CLIO_PAINT_GRID) * CLIO_PAINT_GRID,
  };
}

/**
 * Change magnification keeping the pixel under `anchor` (a client point, or the
 * centre of the view) where it is on the screen.
 */

function setClioPaintZoom(
  zoom: number,
  anchor: ClioPaintPoint | null = null,
  docPoint: ClioPaintPoint | null = null,
): void {
  if (!CLIO_PAINT_ZOOMS.includes(zoom)) return;
  const { viewport, view, zoom: zoomSelect } = clioPaintElements();
  const rect = view?.getBoundingClientRect() || { left: 0, top: 0 };
  const clientWidth = viewport?.clientWidth || 0;
  const clientHeight = viewport?.clientHeight || 0;
  const ax = anchor ? anchor.x - rect.left : clientWidth / 2;
  const ay = anchor ? anchor.y - rect.top : clientHeight / 2;
  const origin = clioPaintPageOrigin();
  const target = docPoint || { x: (ax - origin.x) / clioPaintState.zoom, y: (ay - origin.y) / clioPaintState.zoom };
  clioPaintState.zoom = zoom;
  clioPaintSyncContentSize();
  if (viewport) {
    viewport.scrollLeft = Math.max(0, CLIO_PAINT_DESK_MARGIN + target.x * zoom - ax);
    viewport.scrollTop = Math.max(0, CLIO_PAINT_DESK_MARGIN + target.y * zoom - ay);
  }
  if (zoomSelect && Number(zoomSelect.value) !== zoom) {
    zoomSelect.value = String(zoom);
    zoomSelect.dispatchEvent(new Event("system-select-sync"));
  }
  syncClioPaintCursor();
  requestClioPaintRender();
  if (typeof updateMenuState === "function") updateMenuState();
}

function stepClioPaintZoom(direction: number, anchor: ClioPaintPoint | null = null): void {
  const index = CLIO_PAINT_ZOOMS.indexOf(clioPaintState.zoom);
  const next = CLIO_PAINT_ZOOMS[Math.max(0, Math.min(CLIO_PAINT_ZOOMS.length - 1, index + direction))];
  if (next) setClioPaintZoom(next, anchor);
}

/** FatBits: eight to one around the last place the writer drew, and back. */
function toggleClioPaintFatBits(): void {
  if (clioPaintState.zoom >= 4) {
    setClioPaintZoom(1, null, clioPaintState.last);
    clioPaintFlash(tr("clio_paint_fatbits_off"));
    return;
  }
  const doc = clioPaintDoc();
  const focus = clioPaintState.last || { x: doc.width / 2, y: doc.height / 2 };
  setClioPaintZoom(CLIO_PAINT_FATBITS_ZOOM, null, { x: focus.x + 0.5, y: focus.y + 0.5 });
  clioPaintFlash(tr("clio_paint_fatbits_on"));
}

/** Show Page: the largest magnification at which the whole page fits. */
function showClioPaintPage(): void {
  const { viewport } = clioPaintElements();
  const doc = clioPaintDoc();
  const fit = Math.min(
    ((viewport?.clientWidth || 0) - CLIO_PAINT_DESK_MARGIN * 2) / doc.width,
    ((viewport?.clientHeight || 0) - CLIO_PAINT_DESK_MARGIN * 2) / doc.height,
  );
  const zoom = CLIO_PAINT_ZOOMS.filter((candidate) => candidate <= fit).pop() || CLIO_PAINT_ZOOMS[0];
  if (zoom) setClioPaintZoom(zoom);
  if (viewport) {
    viewport.scrollLeft = 0;
    viewport.scrollTop = 0;
  }
  requestClioPaintRender();
}

type ClioPaintFrameHandle = ReturnType<typeof setTimeout> | ReturnType<typeof requestAnimationFrame> | 0;

let clioPaintRenderFrame: ClioPaintFrameHandle = 0;

function requestClioPaintRender(): void {
  if (clioPaintRenderFrame) return;
  const schedule =
    typeof requestAnimationFrame === "function"
      ? requestAnimationFrame
      : (callback: () => void) => setTimeout(callback, 16);
  clioPaintRenderFrame =
    schedule(() => {
      clioPaintRenderFrame = 0;
      renderClioPaintView();
    }) || 0;
}

// The hidden canvas holds the PICTURE: every shown ink layer on white, nothing
// else, because that is the canvas a save, a read and an export all encode. The
// guides (tracing layers) are drawn on a second canvas that only the view uses.

let clioPaintTraceCanvas: HTMLCanvasElement | null = null;

function clioPaintRefreshDocumentCanvas(): boolean {
  const { canvas } = clioPaintElements();
  const ctx = canvas?.getContext?.("2d");
  const doc = clioPaintState.doc;
  if (!canvas || !ctx || !doc) return false;
  if (canvas.width !== doc.width) canvas.width = doc.width;
  if (canvas.height !== doc.height) canvas.height = doc.height;
  const { ink, trace } = clioPaintComposite(
    clioPaintState.layers.map((layer) => ({
      kind: layer.kind,
      visible: layer.visible,
      bits: clioPaintViewBits(layer),
    })),
  );
  const imageData = ctx.createImageData(doc.width, doc.height);
  clioPaintApplyPackedBits(imageData, ink || new Uint8Array(Math.ceil((doc.width * doc.height) / 8)));
  ctx.putImageData(imageData, 0, 0);
  clioPaintState.traceShown = false;
  if (trace && typeof document !== "undefined") {
    if (!clioPaintTraceCanvas) clioPaintTraceCanvas = document.createElement("canvas");
    clioPaintTraceCanvas.width = doc.width;
    clioPaintTraceCanvas.height = doc.height;
    const traceCtx = clioPaintTraceCanvas.getContext("2d");
    if (traceCtx) {
      const guide = traceCtx.createImageData(doc.width, doc.height);
      const total = doc.width * doc.height;
      // A guide is ink at about a third of its strength, on nothing.
      for (let pixel = 0; pixel < total; pixel += 1) {
        if ((trace[pixel >> 3] ?? 0) & (128 >> (pixel & 7))) guide.data[pixel * 4 + 3] = 90;
      }
      traceCtx.putImageData(guide, 0, 0);
      clioPaintState.traceShown = true;
    }
  }
  clioPaintState.docStale = false;
  return true;
}

function renderClioPaintView(): void {
  const { viewport, view, canvas, root } = clioPaintElements();
  if (!viewport || !view || !canvas || root?.classList.contains("is-hidden")) return;
  const ctx = view.getContext?.("2d");
  if (!ctx) return;
  if (clioPaintState.docStale) clioPaintRefreshDocumentCanvas();
  const width = viewport.clientWidth || 0;
  const height = viewport.clientHeight || 0;
  const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
  if (view.width !== width * dpr || view.height !== height * dpr) {
    view.width = width * dpr;
    view.height = height * dpr;
    view.style.setProperty("--clio-paint-view-w", `${width}px`);
    view.style.setProperty("--clio-paint-view-h", `${height}px`);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const zoom = clioPaintState.zoom;
  // Magnified, every bit stays a hard square. Reduced, dropping three pixels
  // in four turns a pattern into stripes that are not in the picture, so the
  // overview averages instead — the view only; the picture stays 1-bit.
  ctx.imageSmoothingEnabled = zoom < 1;
  const origin = clioPaintPageOrigin();
  const page = clioPaintPageSize();
  // The page: an edge and a two-pixel shadow, then the picture itself.
  ctx.fillStyle = "#000";
  ctx.fillRect(origin.x + 1, origin.y + 1, page.width + 2, page.height + 2);
  ctx.fillRect(origin.x - 1, origin.y - 1, page.width + 2, page.height + 2);
  const guides = clioPaintState.traceShown && clioPaintTraceCanvas;
  if (guides) {
    // Guides sit under the picture: paper, then the guides, then the ink
    // multiplied over both, so white lets a guide through and black stays black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(origin.x, origin.y, page.width, page.height);
    ctx.drawImage(guides, origin.x, origin.y, page.width, page.height);
    ctx.globalCompositeOperation = "multiply";
  }
  ctx.drawImage(canvas, origin.x, origin.y, page.width, page.height);
  ctx.globalCompositeOperation = "source-over";
  const selection = clioPaintState.selection;
  ctx.imageSmoothingEnabled = false;
  if (zoom >= 4) clioPaintDrawFatBitsGrid(ctx, origin, page, width, height);
  if (selection) clioPaintDrawAnts(ctx, origin, zoom, selection);
  const drawing = clioPaintState.drawing;
  if (drawing?.tool === "marquee") {
    const x0 = Math.min(drawing.start.x, drawing.current.x);
    const y0 = Math.min(drawing.start.y, drawing.current.y);
    clioPaintDrawAnts(ctx, origin, zoom, {
      kind: "rect",
      x: x0,
      y: y0,
      w: Math.abs(drawing.current.x - drawing.start.x) + 1,
      h: Math.abs(drawing.current.y - drawing.start.y) + 1,
    });
  }
  if (drawing?.tool === "lasso") clioPaintDrawPath(ctx, origin, zoom, drawing.points, false);
  if (drawing?.tool === "move" && drawing.guides?.length) clioPaintDrawGuides(ctx, origin, zoom, page, drawing.guides);
  const polygon = clioPaintState.polygon;
  const hover = clioPaintState.hover;
  if (polygon && hover) {
    const last = polygon.points[polygon.points.length - 1];
    if (last) clioPaintDrawPath(ctx, origin, zoom, [last, hover], false);
  }
  clioPaintDrawFootprint(ctx, origin, zoom);
  if (zoom >= 4) clioPaintDrawInset(ctx, origin, zoom, width, height);
}

function clioPaintDrawFatBitsGrid(
  ctx: CanvasRenderingContext2D,
  origin: ClioPaintPoint,
  page: ClioPaintPage,
  width: number,
  height: number,
): void {
  // FatBits: a one-pixel gutter between fat pixels, so each one can be aimed at.
  const zoom = clioPaintState.zoom;
  const x0 = Math.max(origin.x, 0);
  const y0 = Math.max(origin.y, 0);
  const x1 = Math.min(origin.x + page.width, width);
  const y1 = Math.min(origin.y + page.height, height);
  ctx.fillStyle = "#fff";
  const firstColumn = origin.x + zoom - 1 + Math.max(0, Math.floor((x0 - origin.x) / zoom)) * zoom;
  for (let x = firstColumn; x < x1; x += zoom) ctx.fillRect(x, y0, 1, y1 - y0);
  const firstRow = origin.y + zoom - 1 + Math.max(0, Math.floor((y0 - origin.y) / zoom)) * zoom;
  for (let y = firstRow; y < y1; y += zoom) ctx.fillRect(x0, y, x1 - x0, 1);
}

function clioPaintDrawPath(
  ctx: CanvasRenderingContext2D,
  origin: ClioPaintPoint,
  zoom: number,
  points: readonly ClioPaintPoint[],
  closed: boolean,
): void {
  if (!points.length) return;
  ctx.save();
  ctx.lineWidth = 1;
  const trace = () => {
    ctx.beginPath();
    points.forEach((point, index) => {
      const x = Math.round(origin.x + (point.x + 0.5) * zoom) + 0.5;
      const y = Math.round(origin.y + (point.y + 0.5) * zoom) + 0.5;
      if (index) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    if (closed) ctx.closePath();
  };
  trace();
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  trace();
  ctx.strokeStyle = "#000";
  ctx.setLineDash([2, 2]);
  ctx.stroke();
  ctx.restore();
}

function clioPaintDrawAnts(
  ctx: CanvasRenderingContext2D,
  origin: ClioPaintPoint,
  zoom: number,
  region: ClioPaintRegionRect | ClioPaintSelection,
): void {
  ctx.save();
  ctx.lineWidth = 1;
  const segments = clioPaintSelectionSegments(region);
  const trace = () => {
    ctx.beginPath();
    if (segments) {
      segments.forEach((segment) => {
        const [x0, y0, x1, y1] = segment;
        ctx.moveTo(
          Math.round(origin.x + (region.x + x0) * zoom) + 0.5,
          Math.round(origin.y + (region.y + y0) * zoom) + 0.5,
        );
        ctx.lineTo(
          Math.round(origin.x + (region.x + x1) * zoom) + 0.5,
          Math.round(origin.y + (region.y + y1) * zoom) + 0.5,
        );
      });
    } else {
      ctx.rect(
        Math.round(origin.x + region.x * zoom) + 0.5,
        Math.round(origin.y + region.y * zoom) + 0.5,
        Math.max(1, Math.round(region.w * zoom) - 1),
        Math.max(1, Math.round(region.h * zoom) - 1),
      );
    }
  };
  trace();
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  trace();
  ctx.strokeStyle = "#000";
  ctx.setLineDash([4, 4]);
  ctx.lineDashOffset = -clioPaintState.ants;
  ctx.stroke();
  ctx.restore();
}

/** The lines a float has snapped to while it is dragged: the page edges and centre, other layers' content. */

function clioPaintDrawGuides(
  ctx: CanvasRenderingContext2D,
  origin: ClioPaintPoint,
  zoom: number,
  page: ClioPaintPage,
  guides: readonly ClioPaintSnapGuide[],
): void {
  ctx.save();
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 2]);
  ctx.strokeStyle = "#000";
  guides.forEach((guide) => {
    ctx.beginPath();
    if (guide.axis === "x") {
      const x = Math.round(origin.x + guide.at * zoom) + 0.5;
      ctx.moveTo(x, origin.y);
      ctx.lineTo(x, origin.y + page.height);
    } else {
      const y = Math.round(origin.y + guide.at * zoom) + 0.5;
      ctx.moveTo(origin.x, y);
      ctx.lineTo(origin.x + page.width, y);
    }
    ctx.stroke();
  });
  ctx.restore();
}

/** Brush and eraser show the pixels they will touch, at the current size. */

function clioPaintDrawFootprint(ctx: CanvasRenderingContext2D, origin: ClioPaintPoint, zoom: number): void {
  const hover = clioPaintState.hover;
  if (!hover || clioPaintState.gesture) return;
  if (clioPaintState.tool === "eraser") {
    const size = clioPaintEraserSize();
    const half = Math.floor(size / 2);
    const x = Math.round(origin.x + (hover.x - half) * zoom);
    const y = Math.round(origin.y + (hover.y - half) * zoom);
    const side = Math.round(size * zoom);
    ctx.fillStyle = "#000";
    ctx.fillRect(x, y, side, side);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x + 1, y + 1, side - 2, side - 2);
  } else if (clioPaintState.tool === "brush") {
    const brush = clioPaintBrush();
    if (!brush) return;
    const bx = hover.x - Math.floor(brush.width / 2);
    const by = hover.y - Math.floor(brush.height / 2);
    const cell = Math.max(1, Math.round(zoom));
    ctx.fillStyle = "#000";
    for (let j = 0; j < brush.height; j += 1)
      for (let i = 0; i < brush.width; i += 1) {
        if (brush.bits[j * brush.width + i])
          ctx.fillRect(Math.round(origin.x + (bx + i) * zoom), Math.round(origin.y + (by + j) * zoom), cell, cell);
      }
  }
}

/** FatBits' small actual-size window, top left, showing the part being edited. */

function clioPaintDrawInset(
  ctx: CanvasRenderingContext2D,
  origin: ClioPaintPoint,
  zoom: number,
  width: number,
  height: number,
): void {
  const { canvas } = clioPaintElements();
  const doc = clioPaintDoc();
  if (!canvas) return;
  const w = Math.max(24, Math.floor(width / zoom));
  const h = Math.max(16, Math.floor(height / zoom));
  const sx = Math.floor(-origin.x / zoom);
  const sy = Math.floor(-origin.y / zoom);
  const x = 8;
  const y = 8;
  ctx.fillStyle = "#000";
  ctx.fillRect(x - 1, y - 1, w + 3, h + 3);
  ctx.fillStyle = "#fff";
  ctx.fillRect(x, y, w, h);
  const cx = Math.max(0, sx);
  const cy = Math.max(0, sy);
  const cw = Math.min(doc.width - cx, w - (cx - sx));
  const ch = Math.min(doc.height - cy, h - (cy - sy));
  if (cw > 0 && ch > 0) ctx.drawImage(canvas, cx, cy, cw, ch, x + (cx - sx), y + (cy - sy), cw, ch);
}

// --- Cursors ----------------------------------------------------------------

const CLIO_PAINT_SPRAY_CURSOR = clioPaintBitmapFromRows([
  "................",
  "................",
  "......#..#......",
  "...#........#...",
  ".....#..#.......",
  "..#..........#..",
  "....#.....#.....",
  ".......#........",
  "..#.....#....#..",
  "......#.........",
  "...#.......#....",
  ".....#..#.......",
  "........#..#....",
  "................",
  "................",
  "................",
]);

let clioPaintCursorCache: ClioPaintCursors | null = null;

function clioPaintCursors(): ClioPaintCursors {
  if (clioPaintCursorCache) return clioPaintCursorCache;
  const supportsImageSet =
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("cursor", 'image-set(url("data:,") 1x) 1 1, auto');
  const make = (bitmap: ClioPaintBitmap | undefined, hx: number, hy: number, fallback: string): string => {
    // The cursor table names glyphs the palette always defines; a missing one
    // falls back to the CSS cursor rather than a cursor with no image.
    if (!bitmap) return fallback;
    const one = clioPaintCursorDataUrl(bitmap, 1);
    if (!one) return fallback;
    return supportsImageSet
      ? `image-set(url("${one}") 1x, url("${clioPaintCursorDataUrl(bitmap, 2)}") 2x) ${hx} ${hy}, ${fallback}`
      : `url("${one}") ${hx} ${hy}, ${fallback}`;
  };
  clioPaintCursorCache = {
    pencil: make(CLIO_PAINT_GLYPHS.pencil, 1, 13, "crosshair"),
    fill: make(CLIO_PAINT_GLYPHS.fill, 14, 14, "crosshair"),
    spray: make(CLIO_PAINT_SPRAY_CURSOR, 8, 7, "crosshair"),
    lasso: make(CLIO_PAINT_GLYPHS.lasso, 10, 15, "crosshair"),
    hand: make(CLIO_PAINT_GLYPHS.hand, 8, 8, "grab"),
  };
  return clioPaintCursorCache;
}

function syncClioPaintCursor(): void {
  const { viewport } = clioPaintElements();
  if (!viewport) return;
  const cursor = clioPaintCursors()[clioPaintState.tool];
  if (cursor) viewport.style.setProperty("--clio-paint-cursor", cursor);
  else viewport.style.removeProperty("--clio-paint-cursor");
}

// --- Status line --------------------------------------------------------------

let clioPaintFlashUntil = 0;

/** Tool and pointer position, the reading a MacPaint 2.0 coordinates window gave. */

function showClioPaintInfo(point: ClioPaintPoint | null = null): void {
  const { statusLabel } = clioPaintElements();
  if (!statusLabel || Date.now() < clioPaintFlashUntil) return;
  const label = tr(clioPaintToolLabelKey(clioPaintState.tool));
  const doc = clioPaintDoc();
  statusLabel.textContent =
    point && clioPaintPointOnPage(point)
      ? `${label}  ${tr("clio_paint_coords", point.x, point.y)}`
      : `${label}  ${tr("clio_paint_size", String(doc.width), String(doc.height))}`;
}

/** A short answer in the window's own status line, held for a moment. */

function clioPaintFlash(message: string): void {
  const { statusLabel } = clioPaintElements();
  if (!statusLabel) return;
  statusLabel.textContent = message;
  clioPaintFlashUntil = Date.now() + 2400;
}

// --- Pointer ------------------------------------------------------------------

function clioPaintWindowIsInFront() {
  const win = document.querySelector('[data-window="clioPaint"]');
  return !!win && !win.classList.contains("is-hidden") && win.classList.contains("is-active");
}

function handleClioPaintPointerDown(event: PointerEvent): void {
  const { viewport } = clioPaintElements();
  if (!viewport) return;
  // `button` is only meaningful on a mouse, and a synthetic event may not carry it.
  const button: number | undefined = event.button;
  if (event.pointerType === "mouse" && button !== undefined && button !== 0) return;
  closeClioPaintPopover();
  clioPaintState.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (clioPaintState.pointers.size === 2) {
    clioPaintBeginGesture();
    return;
  }
  if (clioPaintState.pointers.size > 2) return;
  // preventDefault below blocks the browser's default focus-change action,
  // which is also what blurs (and so commits) an open text-tool input. Ask
  // it to commit itself first, synchronously, so a second click on the
  // picture cannot leave a typed label stranded.
  clioPaintCommitTextInput();
  event.preventDefault();
  // Capture can be refused — a pointer already gone by the time the handler
  // runs — and a refusal must not cost the press itself.
  try {
    viewport.setPointerCapture?.(event.pointerId);
  } catch {}
  // Focus follows the click: undo, Delete and the arrow keys belong to the
  // document the writer just put the pointer on.
  viewport.focus?.({ preventScroll: true });
  const point = window.clioPaintEventPoint(event);
  const snapped = clioPaintSnapPoint(point);
  const tool = clioPaintState.tool;
  if (clioPaintPointOnPage(point)) clioPaintState.last = point;
  clioPaintState.duplicateOnDrag = event.altKey === true;
  if (tool === "hand") {
    clioPaintState.drawing = {
      tool: "pan",
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
      clientX: event.clientX,
      clientY: event.clientY,
    };
    viewport.dataset.clioPaintGrabbing = "true";
    return;
  }
  if (tool === "marquee" || tool === "lasso") {
    // Pressing inside the selection moves those pixels; pressing anywhere else
    // starts a new one. Its own branch, and it returns: a move that began is
    // not a press any later branch may also answer.
    // Shift adds to the region, Option subtracts, both keep only the overlap;
    // Shift is a combine key here, so a press that wants to MOVE the region
    // carries no Shift (Option alone inside it is the copy-drag).
    const mode = clioPaintSelectionMode(event.shiftKey, event.altKey);
    const moves = !event.shiftKey && clioPaintBeginSelectionDrag(point);
    if (moves) return;
    if (tool === "marquee") clioPaintBeginMarquee(point, mode);
    else clioPaintBeginLasso(point, mode);
    return;
  }
  // Every other tool changes the active layer, so it has to be one that may be
  // changed: not locked, and not hidden where the ink would go unseen.
  if (tool !== "text" && !clioPaintEditable()) return;
  if (tool === "pencil" || tool === "eraser" || tool === "brush") clioPaintBeginStroke(tool, point);
  else if (tool === "spray") clioPaintBeginSpray(point);
  else if (tool === "fill") {
    // A mouse fills on the press; a finger waits for the lift, so a second
    // finger arriving for a pinch can still call the whole touch off.
    if (event.pointerType === "mouse") clioPaintFloodFill(point);
    else clioPaintState.drawing = { tool: "fill", at: point };
  } else if (tool === "text") clioPaintBeginText(point, event);
  else if (tool === "poly" || tool === "poly-filled") clioPaintPolygonClick(tool, snapped);
  else if (tool === "free" || tool === "free-filled") clioPaintBeginFreehand(tool, point);
  else if (/^(line|rect|rrect|oval)(-filled)?$/.test(tool))
    // The regex is the palette's shape-tool list, so the tool is one of them.
    clioPaintBeginShape(tool as ClioPaintShapeTool, snapped);
}

function handleClioPaintPointerMove(event: PointerEvent): void {
  const { viewport } = clioPaintElements();
  if (!viewport) return;
  if (clioPaintState.pointers.has(event.pointerId))
    clioPaintState.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (clioPaintState.gesture) {
    clioPaintMoveGesture();
    return;
  }
  const point = window.clioPaintEventPoint(event);
  clioPaintState.hover = point;
  const drawing = clioPaintState.drawing;
  if (!drawing) {
    // Report what the pointer is over, for the CSS that turns it into a
    // move cursor (96-clio-paint.css).
    viewport.dataset.clioPaintSelection =
      ["marquee", "lasso"].includes(clioPaintState.tool) && clioPaintPointInSelection(point) ? "inside" : "";
    showClioPaintInfo(point);
    requestClioPaintRender();
    return;
  }
  if (clioPaintPointOnPage(point)) clioPaintState.last = point;
  const tool = drawing.tool;
  if (tool === "pan") {
    viewport.scrollLeft = drawing.scrollLeft - (event.clientX - drawing.clientX);
    viewport.scrollTop = drawing.scrollTop - (event.clientY - drawing.clientY);
  } else if (tool === "pencil" || tool === "eraser" || tool === "brush") {
    clioPaintStrokeSegment(drawing.last, point);
    showClioPaintInfo(point);
  } else if (tool === "spray") {
    drawing.at = point;
    clioPaintSprayAt(point);
    showClioPaintInfo(point);
  } else if (tool === "move") {
    clioPaintDragSelection(point, event.altKey);
  } else if (tool === "marquee") {
    clioPaintUpdateMarquee(clioPaintSnapPoint(point), event.shiftKey);
  } else if (clioPaintIsLasso(drawing)) {
    const last = drawing.points[drawing.points.length - 1];
    if (!last || last.x !== point.x || last.y !== point.y) drawing.points.push(point);
    requestClioPaintRender();
  } else if (tool === "free" || tool === "free-filled") {
    clioPaintExtendFreehand(point);
  } else if (clioPaintIsShape(drawing)) {
    clioPaintPreviewShape(clioPaintSnapPoint(point), event.shiftKey);
  }
}

function handleClioPaintPointerUp(event: PointerEvent): void {
  const { viewport } = clioPaintElements();
  clioPaintState.pointers.delete(event.pointerId);
  if (clioPaintState.gesture) {
    if (clioPaintState.pointers.size === 0) clioPaintState.gesture = null;
    return;
  }
  try {
    if (viewport?.hasPointerCapture?.(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
  } catch {}
  const drawing = clioPaintState.drawing;
  if (!drawing) return;
  const tool = drawing.tool;
  if (tool === "pan") {
    clioPaintState.drawing = null;
    if (viewport) viewport.dataset.clioPaintGrabbing = "";
  } else if (tool === "move") clioPaintEndSelectionDrag();
  else if (tool === "marquee") clioPaintEndMarquee();
  else if (tool === "lasso") clioPaintEndLasso();
  else if (tool === "fill") {
    clioPaintState.drawing = null;
    clioPaintFloodFill(drawing.at);
  } else if (tool === "spray") {
    clioPaintStopSpray();
    clioPaintEndStroke();
  } else if (tool === "pencil" || tool === "eraser" || tool === "brush") clioPaintEndStroke();
  else if (tool === "free" || tool === "free-filled") clioPaintEndFreehand();
  else if (clioPaintIsShape(drawing)) clioPaintEndShape();
  requestClioPaintRender();
}

// Two fingers pan and pinch. The second finger arriving means the first one was
// never drawing: its stroke is put back, so a pinch leaves no stray line.
function clioPaintBeginGesture(): void {
  const drawing = clioPaintState.drawing;
  clioPaintStopSpray();
  if (drawing && !["pan", "move", "fill", "marquee", "lasso"].includes(drawing.tool)) {
    clioPaintRestorePending();
    clioPaintState.pending = null;
  }
  clioPaintState.drawing = null;
  const [a, b] = [...clioPaintState.pointers.values()];
  // Called when the second finger lands, so both points are there.
  if (!a || !b) return;
  clioPaintState.gesture = { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  requestClioPaintRender();
}

function clioPaintMoveGesture(): void {
  const { viewport } = clioPaintElements();
  const [a, b] = [...clioPaintState.pointers.values()];
  const gesture = clioPaintState.gesture;
  if (!a || !b || !gesture || !viewport) return;
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  const distance = Math.hypot(a.x - b.x, a.y - b.y);
  viewport.scrollLeft -= x - gesture.x;
  viewport.scrollTop -= y - gesture.y;
  gesture.x = x;
  gesture.y = y;
  // Magnification comes in steps, so a pinch moves one step at a time.
  if (distance / gesture.distance > 1.45) {
    stepClioPaintZoom(1, { x, y });
    gesture.distance = distance;
  } else if (distance / gesture.distance < 0.69) {
    stepClioPaintZoom(-1, { x, y });
    gesture.distance = distance;
  }
}

function wireClioPaintViewport(): void {
  const { viewport } = clioPaintElements();
  if (!viewport || viewport.dataset.clioPaintWired === "true") return;
  viewport.dataset.clioPaintWired = "true";
  const resources = clioPaintInstanceResources();
  resources.listen(viewport, "pointerdown", handleClioPaintPointerDown);
  resources.listen(viewport, "pointermove", handleClioPaintPointerMove);
  resources.listen(viewport, "pointerup", handleClioPaintPointerUp);
  resources.listen(viewport, "pointercancel", handleClioPaintPointerUp);
  resources.listen(viewport, "pointerleave", () => {
    if (clioPaintState.drawing) return;
    clioPaintState.hover = null;
    showClioPaintInfo();
    requestClioPaintRender();
  });
  resources.listen(viewport, "dblclick", () => {
    if (clioPaintState.polygon) finishClioPaintPolygon();
  });
  resources.listen(viewport, "scroll", requestClioPaintRender, { passive: true });
  resources.listen(
    viewport,
    "wheel",
    (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      // A trackpad pinch arrives as a wheel with Control held.
      event.preventDefault();
      stepClioPaintZoom(event.deltaY < 0 ? 1 : -1, { x: event.clientX, y: event.clientY });
    },
    { passive: false },
  );
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(() => {
      clioPaintSyncContentSize();
      requestClioPaintRender();
    });
    observer.observe(viewport);
    resources.add(() => observer.disconnect(), "resize-observer");
  }
  const ants = setInterval(() => {
    if (!clioPaintState.selection || clioPaintReducedMotion()) return;
    clioPaintState.ants = (clioPaintState.ants + 1) % 8;
    requestClioPaintRender();
  }, 120);
  resources.add(() => clearInterval(ants), "ants");
}

function clioPaintReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches === true;
}

function handleClioPaintKeydown(event: KeyboardEvent): void {
  // An event somebody nearer the writer has already answered — a menu being
  // walked with the arrow keys, a dialog taking Escape — is not this window's
  // to act on. Delete, Escape and the arrow keys all reach the document even
  // while a menu or a dialog is up.
  if (event.defaultPrevented) return;
  if (!clioPaintWindowIsInFront()) return;
  if (typeof getActiveEditableElement === "function" && getActiveEditableElement()) return;
  if (document.body.classList.contains("has-system-modal")) return;
  // Escape is "put it back": first the operation still under the pointer, then
  // an open popover, then a floating selection (the layer returns to what it
  // was before the region was lifted), then the selection itself.
  if (event.key === "Escape") {
    if (cancelClioPaintOperation()) event.preventDefault();
    else if (closeClioPaintPopover()) event.preventDefault();
    else if (clioPaintCancelFloat()) event.preventDefault();
    else if (clioPaintState.selection) {
      clioPaintDropSelection();
      event.preventDefault();
    }
    return;
  }
  if (event.key === "Enter" && clioPaintState.polygon) {
    event.preventDefault();
    finishClioPaintPolygon();
    return;
  }
  // Return puts a floating selection down where it is.
  if (event.key === "Enter" && clioPaintState.selection?.lifted) {
    event.preventDefault();
    clioPaintDropSelection();
    return;
  }
  if ((event.key === "Delete" || event.key === "Backspace") && clioPaintState.selection) {
    event.preventDefault();
    clearClioPaintSelection();
    return;
  }
  const nudge = CLIO_PAINT_NUDGE_KEYS[event.key];
  if (nudge && clioPaintState.selection && !event.metaKey && !event.ctrlKey) {
    const step = event.shiftKey ? 8 : 1;
    if (clioPaintNudgeSelection(Number(nudge[0] || 0) * step, Number(nudge[1] || 0) * step)) event.preventDefault();
  }
}

/**
 * ⌘S and ⌘A mean the picture while it is in front, so the window claims them
 * itself, in the capture phase: the desk's shortcut dispatcher is a
 * bubble-phase listener on this same document, and claiming the event
 * (preventDefault) is what stops it from also answering. ⌘Z / ⇧⌘Z are NOT
 * claimed here any more: Undo and Redo arrive through the desk's Edit menu
 * route, which asks the history this window registered (registerEditHistory),
 * and a text field being typed in (the Text tool's input) keeps its own undo.
 */

function handleClioPaintCommandKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
  const key = String(event.key).toLowerCase();
  if (key !== "s" && key !== "a") return;
  if (!clioPaintWindowIsInFront()) return;
  if (typeof getActiveEditableElement === "function" && getActiveEditableElement()) return;
  if (document.body.classList.contains("has-system-modal")) return;
  event.preventDefault();
  if (key === "s") saveClioPaintPicture();
  else selectAllClioPaint();
}

// --- Popovers ---------------------------------------------------------------
//
// One small panel inside the window for the few choices that need more room
// than a menu row: the Read Sketch commands, the brush shapes, the pattern
// editor, and — on a phone, where the pattern bar and the width box are not
// shown — the patterns in MacPaint 2.0's torn-off 5x8 arrangement and the
// widths. It wears the menu tokens, so every appearance dresses it the way it
// dresses its menus.

let clioPaintPopoverAnchor: HTMLElement | null = null;

function openClioPaintPopover(
  anchor: HTMLElement | null | undefined,
  build: (popover: HTMLElement) => void,
  { align = "start" }: { align?: "start" | "end" } = {},
): void {
  const { popover, pane } = clioPaintElements();
  if (!popover || !pane || !anchor) return;
  if (clioPaintPopoverAnchor === anchor && !popover.hidden) {
    closeClioPaintPopover();
    return;
  }
  closeClioPaintPopover();
  popover.replaceChildren();
  popover.className = "clio-paint-popover";
  build(popover);
  popover.hidden = false;
  clioPaintPopoverAnchor = anchor;
  anchor.setAttribute("aria-expanded", "true");
  const paneRect = pane.getBoundingClientRect();
  const anchorRect = anchor.getBoundingClientRect();
  const popRect = popover.getBoundingClientRect();
  const below = anchorRect.bottom - paneRect.top + 2;
  const above = anchorRect.top - paneRect.top - popRect.height - 2;
  // Measured against the pane's inside, not its box: the pane's right and
  // bottom borders are the reserve under the window's scroll bar lanes, and a
  // panel reaching into them would be drawn under the bars.
  const innerWidth = pane.clientWidth || paneRect.width;
  const innerHeight = pane.clientHeight || paneRect.height;
  const top = below + popRect.height <= innerHeight || above < 0 ? below : above;
  const leftEdge = align === "end" ? anchorRect.right - paneRect.left - popRect.width : anchorRect.left - paneRect.left;
  const left = Math.max(2, Math.min(leftEdge, innerWidth - popRect.width - 2));
  popover.style.setProperty("--clio-paint-pop-x", `${Math.round(left)}px`);
  popover.style.setProperty("--clio-paint-pop-y", `${Math.round(top)}px`);
  popover.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus({ preventScroll: true });
}

function closeClioPaintPopover(): boolean {
  const { popover } = clioPaintElements();
  if (!popover || popover.hidden) return false;
  popover.hidden = true;
  popover.replaceChildren();
  clioPaintPopoverAnchor?.setAttribute("aria-expanded", "false");
  clioPaintPopoverAnchor = null;
  return true;
}

function clioPaintPopoverButton(
  labelText: string,
  onChoose: () => unknown,
  { role = "menuitem" }: { role?: string } = {},
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "clio-paint-popover-item";
  button.setAttribute("role", role);
  button.textContent = labelText;
  button.addEventListener("click", () => {
    closeClioPaintPopover();
    onChoose();
  });
  return button;
}

function openClioPaintReadMenu(): void {
  const { read } = clioPaintElements();
  openClioPaintPopover(
    read,
    (popover) => {
      popover.setAttribute("role", "menu");
      popover.append(
        clioPaintPopoverButton(tr("clio_paint_sketch_to_outline"), runClioPaintSketchToOutline),
        clioPaintPopoverButton(tr("clio_paint_sketch_to_prompt"), runClioPaintSketchToImagePrompt),
      );
    },
    { align: "end" },
  );
}

function openClioPaintBrushShapes(): void {
  const { toolbar } = clioPaintElements();
  const anchor = toolbar?.querySelector<HTMLElement>('[data-clio-paint-tool="brush"]');
  openClioPaintPopover(anchor, (popover) => {
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-label", tr("clio_paint_brush_shape"));
    const grid = document.createElement("div");
    grid.className = "clio-paint-brush-grid";
    CLIO_PAINT_BRUSHES.forEach((brush, index) => {
      const cell = clioPaintBitmap(16, 16);
      const ox = Math.floor((16 - brush.width) / 2);
      const oy = Math.floor((16 - brush.height) / 2);
      for (let y = 0; y < brush.height; y += 1)
        for (let x = 0; x < brush.width; x += 1) {
          if (brush.bits[y * brush.width + x]) cell.bits[(oy + y) * 16 + ox + x] = 1;
        }
      const button = document.createElement("button");
      button.type = "button";
      button.className = "clio-paint-brush-choice";
      button.setAttribute("aria-pressed", String(index === clioPaintState.brush));
      button.setAttribute("aria-label", tr("clio_paint_brush", index + 1));
      const glyph = document.createElement("span");
      glyph.className = "clio-paint-glyph";
      glyph.style.setProperty(
        "--clio-paint-glyph",
        `url(${clioPaintBitmapDataUrl(cell, { scale: 6, transparent: true })})`,
      );
      button.append(glyph);
      button.addEventListener("click", () => {
        clioPaintState.brush = index;
        closeClioPaintPopover();
        if (clioPaintState.tool !== "brush") setClioPaintTool("brush");
        clioPaintFlash(tr("clio_paint_brush", index + 1));
      });
      grid.append(button);
    });
    popover.append(grid);
  });
}

/** Edit Pattern: the chosen pattern as eight-by-eight fat bits, and a preview. */

function openClioPaintPatternEditor(index: number = clioPaintState.pattern): void {
  const { current, touchSwatch } = clioPaintElements();
  const anchor = current?.offsetParent ? current : touchSwatch;
  const rows = [...(clioPaintState.patterns[index] || [])];
  if (rows.length !== 8) return;
  openClioPaintPopover(anchor, (popover) => {
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-label", tr("clio_paint_edit_pattern"));
    const editor = document.createElement("div");
    editor.className = "clio-paint-pattern-editor";
    const grid = document.createElement("div");
    grid.className = "clio-paint-pattern-cells";
    const preview = document.createElement("span");
    preview.className = "clio-paint-pattern-preview";
    const bitAt = (x: number, y: number): number => ((rows[y] ?? 0) >> (7 - x)) & 1;
    const sync = () => {
      grid.querySelectorAll("button").forEach((cell) => {
        cell.setAttribute("aria-pressed", String(bitAt(Number(cell.dataset.x), Number(cell.dataset.y)) === 1));
      });
      const bitmap = clioPaintBitmap(8, 8);
      for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) bitmap.bits[y * 8 + x] = bitAt(x, y);
      preview.style.setProperty("--clio-paint-pattern", `url(${clioPaintBitmapDataUrl(bitmap)})`);
    };
    let paintValue: number | null = null;
    const put = (cell: HTMLButtonElement): void => {
      const x = Number(cell.dataset.x);
      const y = Number(cell.dataset.y);
      if (paintValue) rows[y] = (rows[y] ?? 0) | (128 >> x);
      else rows[y] = (rows[y] ?? 0) & ~(128 >> x);
      sync();
    };
    for (let y = 0; y < 8; y += 1)
      for (let x = 0; x < 8; x += 1) {
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "clio-paint-pattern-cell";
        cell.dataset.x = String(x);
        cell.dataset.y = String(y);
        cell.setAttribute("aria-label", `${x + 1}, ${y + 1}`);
        cell.addEventListener("pointerdown", (event) => {
          event.preventDefault();
          paintValue = bitAt(x, y) ? 0 : 1;
          put(cell);
        });
        cell.addEventListener("pointerenter", () => {
          if (paintValue !== null) put(cell);
        });
        cell.addEventListener("keydown", (event) => {
          if (event.key !== " " && event.key !== "Enter") return;
          event.preventDefault();
          paintValue = bitAt(x, y) ? 0 : 1;
          put(cell);
          paintValue = null;
        });
        grid.append(cell);
      }
    grid.addEventListener("pointerup", () => {
      paintValue = null;
    });
    grid.addEventListener("pointerleave", () => {
      paintValue = null;
    });
    const actions = document.createElement("div");
    actions.className = "clio-paint-popover-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn";
    cancel.textContent = tr("cancel");
    cancel.addEventListener("click", closeClioPaintPopover);
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "btn";
    ok.textContent = tr("ok");
    ok.addEventListener("click", () => {
      clioPaintState.patterns[index] = rows;
      closeClioPaintPopover();
      setClioPaintPattern(index);
      clioPaintFlash(tr("clio_paint_pattern_edited", index + 1));
    });
    actions.append(cancel, ok);
    editor.append(grid, preview);
    popover.append(editor, actions);
    sync();
  });
}

function openClioPaintTouchPatterns() {
  const { touchSwatch } = clioPaintElements();
  openClioPaintPopover(touchSwatch, (popover) => {
    popover.setAttribute("role", "listbox");
    popover.setAttribute("aria-label", tr("clio_paint_patterns_label"));
    const grid = document.createElement("div");
    grid.className = "clio-paint-touch-patterns";
    const big = document.createElement("span");
    big.className = "clio-paint-swatch clio-paint-touch-current";
    grid.append(big);
    clioPaintState.patterns.forEach((_pattern, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "clio-paint-pattern";
      button.dataset.clioPaintPattern = String(index);
      button.setAttribute("role", "option");
      button.setAttribute("aria-label", tr("clio_paint_pattern", index + 1));
      button.addEventListener("click", () => {
        setClioPaintPattern(index);
        closeClioPaintPopover();
      });
      grid.append(button);
    });
    popover.append(grid);
    syncClioPaintPatterns();
  });
}

function openClioPaintTouchWidths() {
  const { touchWidth } = clioPaintElements();
  openClioPaintPopover(touchWidth, (popover) => {
    popover.setAttribute("role", "radiogroup");
    popover.setAttribute("aria-label", tr("clio_paint_line_width_label"));
    CLIO_PAINT_LINE_WIDTHS.forEach((width) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "clio-paint-width clio-paint-touch-width-choice";
      button.setAttribute("role", "radio");
      button.dataset.clioPaintWidth = String(width);
      button.setAttribute("aria-checked", String(width === clioPaintState.lineWidth));
      button.setAttribute("aria-label", width ? tr("clio_paint_width_set", width) : tr("clio_paint_width_none_label"));
      const line = document.createElement("i");
      line.className = "clio-paint-width-line";
      button.append(line);
      button.addEventListener("click", () => {
        setClioPaintLineWidth(width);
        closeClioPaintPopover();
      });
      popover.append(button);
    });
  });
}

// --- Layers: the panel and its commands --------------------------------------
//
// Every change to the stack goes through clioPaintEditLayers: it derives the
// next snapshot from the last, shows it, and records one step, so adding,
// deleting, duplicating, merging, restacking, renaming, showing and locking
// are all things Undo takes back. Choosing which layer is active is not an
// edit and records nothing.

/** What a layer command derives: the next stack, and the layer to make active. */
interface ClioPaintLayerEdit {
  snapshot: ClioPaintSnapshot;
  active?: string | undefined;
}

function clioPaintEditLayers(
  labelKey: string,
  derive: (snapshot: ClioPaintSnapshot) => ClioPaintLayerEdit | null,
): boolean {
  cancelClioPaintOperation({ quiet: true });
  clioPaintDropSelection();
  let changed = false;
  clioPaintHistory().change(labelKey, () => {
    const previous = clioPaintState.snapshot;
    // A picture is installed before any command can run.
    if (!previous) return;
    const result = derive(previous);
    if (!result?.snapshot || result.snapshot === previous) return;
    clioPaintLinkSnapshots(previous, result.snapshot);
    if (result.active) clioPaintState.activeLayerId = result.active;
    clioPaintShowSnapshot(result.snapshot);
    changed = true;
  });
  if (changed) clioPaintAfterEdit();
  return changed;
}

function selectClioPaintLayer(id: string): boolean {
  if (!clioPaintLayerById(id) || id === clioPaintState.activeLayerId) return false;
  // A floating region belongs to the layer it was lifted from.
  cancelClioPaintOperation({ quiet: true });
  clioPaintDropSelection();
  clioPaintState.activeLayerId = id;
  syncClioPaintStatus();
  renderClioPaintLayers();
  return true;
}

// ---- Round trips (app/core/edit-embeds.js) ----------------------------------
// A picture from the Picture Album becomes a tracing layer to draw over; the
// sketch goes to ClioStage as a picture that is also an editable copy; and a
// slide's sketch opens here as that copy, every step redrawing the slide.

async function traceClioPaintPicture(record: ClioPaintRecordInput): Promise<boolean> {
  const doc = clioPaintDoc();
  const source = clioPaintRecordDataUrl(record);
  const bits = source ? await window.clioPaintDecodeLayerBits(source, doc.width, doc.height) : null;
  if (!bits) {
    clioPaintFlash(tr("clio_paint_trace_failed"));
    return false;
  }
  const id = clioPaintNewLayerId();
  const name = String(clioPaintRecordName(record) || clioPaintDefaultLayerName("tracing"))
    .replace(/\.[^.]+$/, "")
    .slice(0, 40);
  const done = clioPaintEditLayers("clio_paint_op_layer_add_tracing", (snapshot) => ({
    snapshot: clioPaintSnapshotInsertLayer(
      snapshot,
      clioPaintLayerRecord({
        id,
        name,
        kind: "tracing",
        tiles: clioPaintTilesOfDoc({ width: doc.width, height: doc.height, bits }),
      }),
      0,
    ),
    active: clioPaintState.activeLayerId,
  }));
  if (done) setStatus(tr("clio_paint_traced", name));
  return done;
}

// The picture as other apps see it: the shown ink layers, black on white.
function clioPaintCompositeDataUrl(): string {
  const doc = clioPaintDoc();
  const { ink } = clioPaintComposite(
    clioPaintState.layers.map((layer) => ({
      kind: layer.kind,
      visible: layer.visible,
      bits: layer.doc.bits,
    })),
  );
  return clioPaintBitmapDataUrl({
    width: doc.width,
    height: doc.height,
    bits: ink || new Uint8Array(doc.width * doc.height),
  });
}

let clioPaintEmbedTimer = 0;
function clioPaintNotifyEmbed() {
  if (!clioPaintState.embedOwner) return;
  window.clearTimeout(clioPaintEmbedTimer);
  clioPaintEmbedTimer = window.setTimeout(() => {
    const owner = clioPaintState.embedOwner;
    if (owner) owner({ png: clioPaintCompositeDataUrl() });
  }, 250);
}

async function editClioPaintEmbed(
  data: { png?: string | undefined } | null | undefined,
  { onChange }: { onChange?: ((payload: { png: string }) => void) | undefined } = {},
): Promise<boolean> {
  await window.AISystem6WindowManager.openWindow("clioPaint");
  if (!data?.png || !(await loadClioPaintRecord({ id: "", originalDataUrl: data.png }))) return false;
  clioPaintState.attachmentId = "";
  clioPaintState.embedOwner = typeof onChange === "function" ? onChange : null;
  setStatus(tr("clio_paint_embed_opened"));
  return true;
}

async function sendClioPaintToStage(): Promise<boolean> {
  const embeds = window.AISystem6EditEmbeds;
  if (!embeds || typeof window.AISystem6LazyLoader?.ensureClioStageModule !== "function") return false;
  const png = clioPaintCompositeDataUrl();
  const record = clioPaintState.attachmentId ? imageAttachmentById(clioPaintState.attachmentId) : null;
  // A saved picture is the copy's original; an unsaved one has none.
  const source =
    record && !clioPaintState.dirty
      ? { app: "clioPaint", fileId: record.id, rev: embeds.contentRev(record.originalDataUrl || "") }
      : null;
  const title = record?.name ? String(record.name).replace(/\.[^.]+$/, "") : tr("clio_paint_label");
  await window.AISystem6LazyLoader.ensureClioStageModule();
  if (window.AISystem6ClioStage?.confirmDiscard && !(await window.AISystem6ClioStage.confirmDiscard())) return false;
  return !!(await window.AISystem6ClioStage?.open?.({
    title,
    sourceKind: "generated",
    temporary: true,
    markdown: [
      "---",
      "marp: true",
      "theme: default",
      "paginate: true",
      "size: 16:9",
      "---",
      "",
      "<!-- _class: evidence light -->",
      "",
      `## ${title}`,
      "",
      embeds.embedMarkdown({
        kind: "sketch",
        alt: title,
        png,
        data: { png: record && !clioPaintState.dirty ? record.originalDataUrl : png },
        source,
      }),
    ].join("\n"),
  }));
}

function addClioPaintLayer(kind: ClioPaintLayerKind = "ink"): boolean {
  const id = clioPaintNewLayerId();
  const name = clioPaintDefaultLayerName(kind);
  return clioPaintEditLayers(
    kind === "tracing" ? "clio_paint_op_layer_add_tracing" : "clio_paint_op_layer_add",
    (snapshot) => ({
      snapshot: clioPaintSnapshotInsertLayer(
        snapshot,
        clioPaintLayerRecord({ id, name, kind }),
        clioPaintSnapshotIndex(snapshot, clioPaintState.activeLayerId) + 1,
      ),
      active: id,
    }),
  );
}

function deleteClioPaintLayer(id: string = clioPaintState.activeLayerId): boolean {
  if (clioPaintState.layers.length < 2) {
    clioPaintFlash(tr("clio_paint_layer_last"));
    return false;
  }
  return clioPaintEditLayers("clio_paint_op_layer_delete", (snapshot) => {
    const next = clioPaintSnapshotRemoveLayer(snapshot, id);
    if (!next) return null;
    const index = clioPaintSnapshotIndex(snapshot, id);
    const active = next.layers[Math.max(0, index - 1)] || next.layers[0];
    if (!active) return null;
    return { snapshot: next, active: active.id };
  });
}

function duplicateClioPaintLayer(id: string = clioPaintState.activeLayerId): boolean {
  const copyId = clioPaintNewLayerId();
  return clioPaintEditLayers("clio_paint_op_layer_duplicate", (snapshot) => {
    const source = snapshot.layers.find((layer) => layer.id === id);
    if (!source) return null;
    const next = clioPaintSnapshotDuplicateLayer(snapshot, id, copyId, tr("clio_paint_layer_copy_name", source.name));
    return next ? { snapshot: next, active: copyId } : null;
  });
}

function mergeClioPaintLayerDown(id: string = clioPaintState.activeLayerId): boolean {
  const merged = clioPaintEditLayers("clio_paint_op_layer_merge", (snapshot) => {
    const next = clioPaintSnapshotMergeDown(snapshot, id);
    if (!next) return null;
    const index = clioPaintSnapshotIndex(snapshot, id);
    const below = snapshot.layers[index - 1];
    if (!below) return null;
    return { snapshot: next, active: below.id };
  });
  if (!merged) clioPaintFlash(tr("clio_paint_layer_cannot_merge"));
  return merged;
}

function moveClioPaintLayer(id: string, toIndex: number): boolean {
  return clioPaintEditLayers("clio_paint_op_layer_reorder", (snapshot) => ({
    snapshot: clioPaintSnapshotMoveLayer(snapshot, id, toIndex),
  }));
}

function stepClioPaintLayer(direction: number): boolean {
  const index = clioPaintState.layers.findIndex((layer) => layer.id === clioPaintState.activeLayerId);
  if (index < 0) return false;
  return moveClioPaintLayer(clioPaintState.activeLayerId, index + direction);
}

function renameClioPaintLayer(id: string, name: string): boolean {
  const clean = String(name || "").trim();
  if (!clean) return false;
  return clioPaintEditLayers("clio_paint_op_layer_rename", (snapshot) => ({
    snapshot: clioPaintSnapshotReplaceLayer(snapshot, id, { name: clean }),
  }));
}

function toggleClioPaintLayerFlag(id: string, flag: "hidden" | "locked"): boolean {
  const layer = clioPaintLayerById(id);
  if (!layer) return false;
  if (flag === "locked") {
    return clioPaintEditLayers(
      layer.locked ? "clio_paint_op_layer_unlock" : "clio_paint_op_layer_lock",
      (snapshot) => ({
        snapshot: clioPaintSnapshotReplaceLayer(snapshot, id, { locked: !layer.locked }),
      }),
    );
  }
  return clioPaintEditLayers(layer.visible ? "clio_paint_op_layer_hide" : "clio_paint_op_layer_show", (snapshot) => ({
    snapshot: clioPaintSnapshotReplaceLayer(snapshot, id, { visible: !layer.visible }),
  }));
}

/** Turn the active layer into a tracing guide, or back into ink. */

function toggleClioPaintLayerTracing(id: string = clioPaintState.activeLayerId): boolean {
  const layer = clioPaintLayerById(id);
  if (!layer) return false;
  return clioPaintEditLayers("clio_paint_op_layer_tracing", (snapshot) => ({
    snapshot: clioPaintSnapshotReplaceLayer(snapshot, id, { kind: layer.kind === "tracing" ? "ink" : "tracing" }),
  }));
}

let clioPaintLayersPanel: { host: HTMLElement; panel: ClioPaintLayersPanelHandle } | null = null;

/** The layers as the panel lists them: top of the stack first. */
function clioPaintLayerItems(): ClioPaintLayerListItem[] {
  return clioPaintState.layers
    .slice()
    .reverse()
    .map((layer) => ({
      id: layer.id,
      name: layer.name,
      hidden: !layer.visible,
      locked: layer.locked,
      tag: layer.kind === "tracing" ? "tracing" : "",
    }));
}

function renderClioPaintLayers(): void {
  if (typeof document === "undefined") return;
  const { layersHost } = clioPaintElements();
  const kit = clioPaintEditLayersKit();
  if (!layersHost || !kit) return;
  if (!clioPaintLayersPanel || clioPaintLayersPanel.host !== layersHost) {
    layersHost.replaceChildren();
    clioPaintLayersPanel = {
      host: layersHost,
      panel: kit.createLayersPanel({
        host: layersHost,
        label: tr("clio_paint_layers_label"),
        items: clioPaintLayerItems,
        selection: () => [clioPaintState.activeLayerId],
        onSelect: (ids) => {
          const last = ids[ids.length - 1];
          if (last) selectClioPaintLayer(last);
        },
        onToggle: (id, flag) => toggleClioPaintLayerFlag(id, flag),
        onRename: (id, name) => renameClioPaintLayer(id, name),
        // The panel counts from the top; the stack counts from the bottom.
        onReorder: (id, toIndex) => moveClioPaintLayer(id, clioPaintState.layers.length - 1 - toIndex),
      }),
    };
  } else {
    clioPaintLayersPanel.panel.render();
  }
  syncClioPaintLayerButtons();
}

function syncClioPaintLayerButtons(): void {
  const { root } = clioPaintElements();
  if (!root) return;
  root.querySelectorAll<HTMLButtonElement>(".clio-paint-layers-actions [data-action]").forEach((button) => {
    const availability = clioPaintCommandAvailability(clioPaintRecordString(button.dataset.action), {
      ignoreWindow: true,
    });
    button.disabled = !availability.available;
  });
}

// --- Save / load through the existing imageAttachments store ---------------
//
// One picture belongs to one project. Save reuses the same attachment id on
// every subsequent save (an update, not a growing pile of copies); New
// clears the id so the next Save starts a fresh record. Opening the window
// auto-loads the project's most recent clioPaint picture, so "reload and
// reopen" lands on the same picture without a separate Open dialog.

/**
 * The two history controls on the touch bar and what a step that cannot run
 * says about itself. A button that will do nothing because there is nothing
 * behind it is shown as unavailable, rather than left looking identical to one
 * that works and then doing nothing.
 */
const CLIO_PAINT_HISTORY_CONTROLS: Array<{ action: string; canRun: () => boolean; emptyKey: string }> = [
  { action: "clio-paint-undo", canRun: clioPaintCanUndo, emptyKey: "clio_paint_nothing_to_undo" },
  { action: "clio-paint-redo", canRun: clioPaintCanRedo, emptyKey: "clio_paint_nothing_to_redo" },
];

function syncClioPaintHistoryButtons() {
  const { root } = clioPaintElements();
  if (!root) return;
  CLIO_PAINT_HISTORY_CONTROLS.forEach((control) => {
    const button = root.querySelector<HTMLButtonElement>(`.clio-paint-touchbar [data-action="${control.action}"]`);
    if (!button) return;
    const canRun = control.canRun();
    // The empty-history grey already explains itself in title/copy; route the
    // same reason through the shared shell so a tap on touch answers too.
    if (typeof markGrayAffordance === "function") {
      markGrayAffordance(button, !canRun, control.emptyKey);
    } else {
      button.disabled = !canRun;
      if (!canRun) button.dataset.balloonHelpDisabled = control.emptyKey;
      else delete button.dataset.balloonHelpDisabled;
    }
    button.dataset.clioPaintUnavailable = canRun ? "" : control.emptyKey;
    button.title = canRun ? "" : tr(control.emptyKey);
  });
}

function syncClioPaintStatus() {
  const { savedLabel } = clioPaintElements();
  syncClioPaintHistoryButtons();
  if (typeof updateMenuState === "function") updateMenuState();
  if (!savedLabel) return;
  savedLabel.textContent = clioPaintState.dirty
    ? tr("clio_paint_status_unsaved")
    : clioPaintState.attachmentId
      ? tr("clio_paint_status_saved")
      : tr("clio_paint_status_new");
}

function setClioPaintBusy(busy: boolean): void {
  const { pane } = clioPaintElements();
  if (pane) pane.dataset.clioPaintBusy = String(!!busy);
}

// The classic module's contract replaces these three through the global scope
// (they were classic function declarations). The port keeps that door: in a
// page the installed name is this same function, so a lookup is the classic
// lookup, not a new indirection.

function clioPaintCanvasBlob(): Promise<Blob> {
  const { canvas } = clioPaintElements();
  return new Promise<Blob>((resolve, reject) => {
    if (!canvas || typeof canvas.toBlob !== "function") {
      reject(new Error("clio_paint_encode_failed"));
      return;
    }
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("clio_paint_encode_failed"))), "image/png");
  });
}

/** The picture a save or a read should see: the selection put down, the canvas current. */
function clioPaintFlattenForExport(): void {
  cancelClioPaintOperation({ quiet: true });
  clioPaintDropSelection();
  clioPaintRefreshDocumentCanvas();
}

/** One layer as a transparent PNG: black where there is ink, nothing elsewhere. */

function clioPaintLayerBlob(layer: ClioPaintExportLayer): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    if (typeof document === "undefined") {
      reject(new Error("clio_paint_encode_failed"));
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = layer.width;
    canvas.height = layer.height;
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof canvas.toBlob !== "function") {
      reject(new Error("clio_paint_encode_failed"));
      return;
    }
    const image = ctx.createImageData(layer.width, layer.height);
    const total = layer.width * layer.height;
    for (let pixel = 0; pixel < total; pixel += 1) {
      if ((layer.bits[pixel >> 3] ?? 0) & (128 >> (pixel & 7))) image.data[pixel * 4 + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("clio_paint_encode_failed"))), "image/png");
  });
}

/**
 * Save the picture. The record the Picture Album and the other apps see is
 * the composite (the shown ink layers on white — never a tracing layer); each
 * layer is its own record beside it, in one group named for the picture. The
 * layers are written as staged working pictures first and kept once the
 * composite is in, so a save that fails halfway leaves nothing in the album.
 */
async function saveClioPaintPicture(): Promise<boolean> {
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return false;
  }
  clioPaintFlattenForExport();
  const assets = clioPaintEditAssets();
  if (!assets) return false;
  const snapshot = clioPaintState.snapshot;
  const layers = clioPaintState.layers.map((layer) => ({
    id: layer.id,
    name: layer.name,
    kind: layer.kind,
    visible: layer.visible,
    locked: layer.locked,
    width: layer.doc.width,
    height: layer.doc.height,
    bits: layer.doc.bits.slice(),
  }));
  let blob: Blob;
  let layerBlobs: Blob[];
  try {
    blob = await window.clioPaintCanvasBlob();
    layerBlobs = await Promise.all(layers.map((layer) => window.clioPaintLayerBlob(layer)));
  } catch {
    setStatus(tr("clio_paint_no_picture"));
    return false;
  }
  const file = new File([blob], "ClioPaint.png", { type: "image/png" });
  const built = await buildImageAttachments([file], { projectId: project.id, surface: "clioPaint", limit: 1 });
  const record = clioPaintStagedRecord(built[0]);
  if (!record) return false;
  if (clioPaintState.attachmentId) record.id = clioPaintState.attachmentId;
  const pictureId = record.id;
  const parts: ClioPaintAttachmentRecord[] = [];
  for (let index = 0; index < layers.length; index += 1) {
    const layer = layers[index];
    const layerBlob = layerBlobs[index];
    // The two lists are built from the same layers, so both have this index.
    if (!layer || !layerBlob) return false;
    const layerFile = new File([layerBlob], `${layer.name || "Layer"}.png`, { type: "image/png" });
    const layerBuilt = await buildImageAttachments([layerFile], {
      projectId: project.id,
      surface: "clioPaint",
      limit: 1,
    });
    const layerRecord = clioPaintStagedRecord(layerBuilt[0]);
    if (!layerRecord) return false;
    layerRecord.id = layer.id;
    layerRecord.layer = { name: layer.name, kind: layer.kind, visible: layer.visible, locked: layer.locked };
    parts.push(
      assets.stageAsset(layerRecord, {
        app: "clioPaint",
        fileId: pictureId,
        group: pictureId,
        role: layer.kind === "tracing" ? "sketch-tracing" : "sketch-layer",
        order: index,
      }),
    );
  }
  const composite = assets.stageAsset(record, {
    app: "clioPaint",
    fileId: pictureId,
    group: pictureId,
    role: "sketch-composite",
    order: layers.length,
  });
  // Everything is built; what follows is synchronous, so no half-saved picture
  // is ever visible to the rest of the desk.
  assets.saveStaged([...parts, composite]);
  assets.keepAssetGroup(pictureId, pictureId);
  const live = new Set(layers.map((layer) => layer.id));
  assets
    .groupOf(pictureId)
    .filter((entry) => (entry.role === "sketch-layer" || entry.role === "sketch-tracing") && !live.has(entry.id))
    .forEach((entry) => {
      removeImageAttachment(entry.id);
    });
  clioPaintState.attachmentId = pictureId;
  clioPaintState.projectId = project.id;
  // The picture on disk is now this picture, so undo can land back on it.
  clioPaintState.savedSnapshot = snapshot;
  clioPaintSyncDirtyFromSaved();
  project.updatedAt = new Date().toISOString();
  markDeskDirty("projects", project.id);
  // The picture is already attached in memory (usable by sketch-read etc.
  // regardless of persistence), but "Picture saved." is a durable claim -
  // only say it once the desk save actually lands.
  const persisted = await window.AISystem6DeskState.saveDeskState();
  syncClioPaintStatus();
  setStatus(persisted ? tr("clio_paint_saved") : tr("clio_paint_saved_unsaved"));
  return true;
}

/** A layer picture decoded back into packed bits at the picture's size, or null. */

function clioPaintDecodeLayerBits(dataUrl: string, width: number, height: number): Promise<Uint8Array | null> {
  return new Promise<Uint8Array | null>((resolve) => {
    if (!dataUrl || typeof document === "undefined") {
      resolve(null);
      return;
    }
    const image = new Image();
    image.onload = () => {
      const scratch = document.createElement("canvas");
      scratch.width = width;
      scratch.height = height;
      const ctx = scratch.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(image, 0, 0, width, height);
      resolve(clioPaintPackImageData(ctx.getImageData(0, 0, width, height)));
    };
    image.onerror = () => resolve(null);
    image.src = dataUrl;
  });
}

/**
 * Open a saved picture at the size it was saved at. Drawing it into whatever
 * size the canvas happened to be would stretch a 576x720 page into a 480x300
 * strip — so the canvas takes the picture's size, not the other way round.
 * A picture saved with layers opens as those layers; one saved before layers
 * existed (a single PNG, no group) opens as one layer holding all of it.
 */

function loadClioPaintRecord(record: ClioPaintRecordInput): Promise<boolean> {
  const { canvas } = clioPaintElements();
  const ctx = canvas?.getContext("2d", { willReadFrequently: true });
  if (!canvas || !ctx || !record) return Promise.resolve(false);
  const dataUrl = clioPaintRecordDataUrl(record);
  if (!dataUrl) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const image = new Image();
    image.onload = async () => {
      const naturalWidth = image.naturalWidth || image.width || CLIO_PAINT_CANVAS_W;
      const naturalHeight = image.naturalHeight || image.height || CLIO_PAINT_CANVAS_H;
      const scale = Math.min(1, CLIO_PAINT_MAX_SIDE / Math.max(naturalWidth, naturalHeight));
      const width = Math.max(1, Math.round(naturalWidth * scale));
      const height = Math.max(1, Math.round(naturalHeight * scale));
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(image, 0, 0, width, height);
      const flat = window.clioPaintPackImageData(ctx.getImageData(0, 0, width, height));
      let entries: ClioPaintInstallLayerEntry[] = [];
      const recordId = clioPaintRecordString(record.id);
      const parts = (clioPaintEditAssets()?.groupOf(recordId) || []).filter(
        (part) => part.role === "sketch-layer" || part.role === "sketch-tracing",
      );
      if (parts.length) {
        const decoded = await Promise.all(
          parts.map((part) => window.clioPaintDecodeLayerBits(clioPaintRecordDataUrl(part), width, height)),
        );
        const pairs = parts.map((part, index) => ({ part, bits: decoded[index] ?? null }));
        // A picture whose layers will not all decode still opens, as one layer.
        if (pairs.every((pair): pair is { part: ClioPaintAttachmentRecord; bits: Uint8Array } => pair.bits !== null)) {
          entries = pairs.map(({ part, bits }) => ({
            id: part.id,
            name: part.layer?.name,
            kind: part.role === "sketch-tracing" ? "tracing" : part.layer?.kind || "ink",
            visible: part.layer?.visible !== false,
            locked: part.layer?.locked === true,
            bits,
          }));
        }
      }
      // No layers on record (a picture from before layers), or a layer that
      // would not decode: the picture itself still opens, as one layer.
      if (!entries.length) entries = [{ bits: flat }];
      clioPaintInstallPicture(width, height, entries);
      clioPaintState.embedOwner = null;
      clioPaintState.attachmentId = clioPaintRecordString(record.id);
      clioPaintState.dirty = false;
      (window.AISystem6EditAssets as DeskEditAssetsStaging | undefined)?.clearStagedAssets({ app: "clioPaint" });
      clioPaintSyncContentSize();
      clioPaintMarkChanged();
      syncClioPaintStatus();
      showClioPaintInfo();
      resolve(true);
    };
    image.onerror = () => resolve(false);
    image.src = dataUrl;
  });
}

function clioPaintBlankCanvas(paper: ClioPaintPage | null = null): void {
  const size = paper || {
    width: clioPaintState.doc?.width || CLIO_PAINT_CANVAS_W,
    height: clioPaintState.doc?.height || CLIO_PAINT_CANVAS_H,
  };
  clioPaintInstallPicture(size.width, size.height, [{}]);
  clioPaintState.attachmentId = "";
  clioPaintState.dirty = false;
  (window.AISystem6EditAssets as DeskEditAssetsStaging | undefined)?.clearStagedAssets({ app: "clioPaint" });
  hideClioPaintResult();
  clioPaintSyncContentSize();
  clioPaintMarkChanged();
  syncClioPaintStatus();
  showClioPaintInfo();
}

async function newClioPaintPicture({
  skipConfirm = false,
  paper = "banner",
}: {
  skipConfirm?: boolean;
  paper?: ClioPaintPaperKey;
} = {}): Promise<void> {
  const size = CLIO_PAINT_PAPERS[paper] || CLIO_PAINT_PAPERS.banner;
  if (!skipConfirm && clioPaintState.dirty) {
    const answer = await showSystemModal(tr("clio_paint_new_confirm"), "confirm");
    if (answer !== "yes") return;
  }
  // The window says "New picture." from the moment it opens, and a blank
  // canvas cleared again is still blank, so New on an untouched picture
  // repainted nothing and repeated a sentence already on screen: the same
  // event as a command that is broken. Say what really happened instead.
  const alreadyNew = !clioPaintState.dirty && !clioPaintState.attachmentId;
  const doc = clioPaintDoc();
  const sameSize = doc.width === size.width && doc.height === size.height;
  clioPaintBlankCanvas(size);
  setClioPaintZoom(1);
  if (alreadyNew && sameSize) {
    const { statusLabel } = clioPaintElements();
    if (statusLabel) statusLabel.textContent = tr("clio_paint_status_already_new");
    clioPaintFlashUntil = Date.now() + 2400;
  }
}

async function autoLoadClioPaintForProject(): Promise<void> {
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  const projectId = project?.id || "";
  if (!projectId) return;
  if (clioPaintState.projectId === projectId && (clioPaintState.attachmentId || clioPaintState.dirty)) return;
  clioPaintState.projectId = projectId;
  const recent =
    typeof imageAttachmentsForProject === "function"
      ? imageAttachmentsForProject(projectId, { surface: "clioPaint", limit: 1 })
      : [];
  const first = recent[0];
  if (first) await loadClioPaintRecord(first);
  else clioPaintBlankCanvas();
}

// --- Sketch to Outline / Sketch to Image Prompt -----------------------------

function clioPaintReadGoesToCloud() {
  return (
    typeof cloudConfig !== "undefined" &&
    cloudConfig?.active === true &&
    typeof cloudCredentialReady === "function" &&
    cloudCredentialReady()
  );
}

async function confirmClioPaintCloudRead() {
  const answer = await showSystemModal(tr("clio_paint_cloud_confirm"), "confirm", {
    confirmKey: "send",
    defaultAction: "cancel",
  });
  return answer === "yes";
}

function renderClioPaintResult({
  kind,
  sketchDataUrl,
  markdown = "",
  promptText = "",
  unread = "",
}: {
  kind: ClioPaintResultKind;
  sketchDataUrl?: string | undefined;
  markdown?: string | undefined;
  promptText?: string | undefined;
  unread?: string | undefined;
}): void {
  const els = clioPaintElements();
  if (!els.result) return;
  clioPaintState.lastResult = { kind, markdown, promptText };
  if (els.resultSketchImg) els.resultSketchImg.src = sketchDataUrl || "";
  if (els.resultMarkdown) els.resultMarkdown.textContent = kind === "outline" ? markdown : promptText;
  if (els.resultUnread) {
    els.resultUnread.textContent = clioPaintUnreadIsEmpty(unread)
      ? tr("clio_paint_unread_empty")
      : `${tr("clio_paint_unread_label")}: ${unread}`;
  }
  if (els.resultApply) els.resultApply.hidden = kind !== "outline";
  els.result.hidden = false;
  if (typeof updateMenuState === "function") updateMenuState();
}

function hideClioPaintResult() {
  const { result } = clioPaintElements();
  if (result) result.hidden = true;
  if (typeof updateMenuState === "function") updateMenuState();
}

async function clioPaintRunSketchRead({
  intent,
  promptText,
  kind,
}: {
  intent: string;
  promptText: string;
  kind: ClioPaintResultKind;
}): Promise<void> {
  if (clioPaintState.dirty) {
    const saved = await saveClioPaintPicture();
    if (!saved) return;
  }
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  const { canvas } = clioPaintElements();
  if (!project || !canvas) {
    setStatus(tr("no_project_mounted"));
    return;
  }
  clioPaintFlattenForExport();
  const record = clioPaintState.attachmentId ? imageAttachmentById(clioPaintState.attachmentId) : null;
  const pngDataUrl = clioPaintRecordString(record?.originalDataUrl) || canvas.toDataURL("image/png");
  if (!pngDataUrl) {
    setStatus(tr("clio_paint_no_picture"));
    return;
  }
  // The model call is long, and the writer may switch projects or open another
  // picture while it runs. Remember which picture this answer is about and ask
  // again before anything is shown: a late answer must not land on whatever
  // the window happens to display now, and it must not be applied to it later
  // through the result panel.
  const requestTarget = { projectId: project.id, attachmentId: clioPaintState.attachmentId || "" };
  const answerStillBelongsToTheOpenPicture = () => {
    const active = typeof getActiveProject === "function" ? getActiveProject() : null;
    return (
      Boolean(active) &&
      active?.id === requestTarget.projectId &&
      (clioPaintState.attachmentId || "") === requestTarget.attachmentId
    );
  };

  if (clioPaintReadGoesToCloud() && !(await confirmClioPaintCloudRead())) {
    setStatus(tr("clio_paint_cloud_declined"));
    return;
  }

  setClioPaintBusy(true);
  setStatus(tr("clio_paint_reading"));
  let receiptId = "";
  const receipts = clioPaintRunReceipts();
  if (receipts?.createReceipt) {
    try {
      const created = await receipts.createReceipt({
        projectId: project.id,
        sourceAppId: "clioPaint",
        intent,
        inputObjectIds: record ? [clioPaintRecordString(record.id)] : [],
      });
      if (created?.ok) receiptId = created.receiptId ?? "";
    } catch (error) {
      console.warn("ClioPaint run receipt creation failed; the read continues.", error);
    }
  }

  try {
    const messages = [{ role: "user", content: promptText }];
    attachImagesToModelMessages(messages, [{ inlineDataUrl: pngDataUrl }], { limit: 1 });
    const result = await sendLocalModelTask({
      payload: {
        model: "",
        messages,
        temperature: kind === "outline" ? 0.2 : 0.4,
        max_tokens: 700,
        stream: false,
        ai_system6_task_kind: intent,
      },
      signal: typeof getLongTaskSignal === "function" ? getLongTaskSignal() : null,
      taskKind: intent,
      streamPreference: "json",
    });
    const raw = String(result?.text || "").trim();
    if (!raw) throw new Error(tr("clio_paint_read_empty"));

    if (!answerStillBelongsToTheOpenPicture()) {
      // The run really answered, so its receipt says completed; the answer is
      // simply not shown, because the sketch it describes is no longer the one
      // open. It stays recoverable from Run Records instead of overwriting the
      // panel of a picture it was never about.
      if (receiptId) {
        await receipts?.finishReceipt?.(receiptId, {
          status: "completed",
          affectedObjectIds: [],
          publicErrorReason: "",
        });
      }
      setStatus(tr("clio_paint_result_superseded"));
      return;
    }

    if (kind === "outline") {
      if (typeof ensureOutlineClaimModule === "function") await ensureOutlineClaimModule();
      const { markdown, unread } = splitClioPaintUnreadNote(raw);
      const validated = window.validateGeneratedWritingOutline(markdown);
      renderClioPaintResult({ kind, sketchDataUrl: pngDataUrl, markdown: validated, unread });
    } else {
      renderClioPaintResult({ kind, sketchDataUrl: pngDataUrl, promptText: raw, unread: "" });
    }
    if (receiptId) {
      await receipts?.finishReceipt?.(receiptId, {
        status: "completed",
        affectedObjectIds: record ? [clioPaintRecordString(record.id)] : [],
      });
    }
    setStatus(tr("clio_paint_read_done"));
  } catch (error) {
    if (typeof isAbortError === "function" && isAbortError(error)) return;
    // The receipt keeps the raw reason for diagnostics; the status line gets
    // the localized, actionable version so the writer never sees a bare code.
    const rawReason = clioPaintErrorMessage(error);
    if (receiptId) {
      try {
        await receipts?.finishReceipt?.(receiptId, {
          status: "failed",
          publicErrorReason: rawReason,
        });
      } catch (receiptError) {
        console.warn("ClioPaint run receipt failure recording failed.", receiptError);
      }
    }
    setStatus(tr("clio_paint_read_failed", friendlyErrorDetail(error)));
  } finally {
    setClioPaintBusy(false);
  }
}

function runClioPaintSketchToOutline() {
  return clioPaintRunSketchRead({
    intent: "clio-paint-sketch-to-outline",
    promptText: clioPaintSketchToOutlinePrompt(),
    kind: "outline",
  });
}

function runClioPaintSketchToImagePrompt() {
  return clioPaintRunSketchRead({
    intent: "clio-paint-sketch-to-image-prompt",
    promptText: clioPaintSketchToPromptPrompt(),
    kind: "prompt",
  });
}

async function applyClioPaintOutlineResult() {
  if (!clioPaintState.lastResult?.markdown || clioPaintState.lastResult.kind !== "outline") return;
  if (typeof ensureOutlineClaimModule === "function") await ensureOutlineClaimModule();
  const applied = await window.confirmAndApplyAiOutline(
    clioPaintState.lastResult.markdown,
    "clio_paint_outline_confirm",
    "clio_paint_outline_applied",
  );
  if (applied) hideClioPaintResult();
}

async function copyClioPaintResult(): Promise<void> {
  const last = clioPaintState.lastResult;
  if (!last) return;
  const text = last.kind === "outline" ? last.markdown : last.promptText;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    setStatus(tr(last.kind === "outline" ? "clio_paint_outline_copied" : "clio_paint_prompt_copied"));
  } catch {
    setStatus(tr("clio_paint_copy_failed"));
  }
}

// The Layer menu and the panel's buttons. Each runs on the active layer.
const CLIO_PAINT_LAYER_COMMANDS = {
  "clio-paint-layer-new": () => addClioPaintLayer("ink"),
  "clio-paint-layer-new-tracing": () => addClioPaintLayer("tracing"),
  "clio-paint-send-stage": () => sendClioPaintToStage(),
  "clio-paint-layer-duplicate": () => duplicateClioPaintLayer(),
  "clio-paint-layer-delete": () => deleteClioPaintLayer(),
  "clio-paint-layer-merge-down": () => mergeClioPaintLayerDown(),
  "clio-paint-layer-toggle-visible": () => toggleClioPaintLayerFlag(clioPaintState.activeLayerId, "hidden"),
  "clio-paint-layer-toggle-lock": () => toggleClioPaintLayerFlag(clioPaintState.activeLayerId, "locked"),
  "clio-paint-layer-toggle-tracing": () => toggleClioPaintLayerTracing(),
  "clio-paint-layer-move-up": () => stepClioPaintLayer(1),
  "clio-paint-layer-move-down": () => stepClioPaintLayer(-1),
};

const CLIO_PAINT_COMMAND_NAMES = [
  "clio-paint-new",
  "clio-paint-new-screen",
  "clio-paint-new-page",
  "clio-paint-save",
  "clio-paint-sketch-outline",
  "clio-paint-sketch-prompt",
  "clio-paint-undo",
  "clio-paint-redo",
  "clio-paint-select-all",
  ...Object.keys(CLIO_PAINT_SELECTION_COMMANDS),
  ...Object.keys(CLIO_PAINT_LAYER_COMMANDS),
  "clio-paint-fatbits",
  "clio-paint-show-page",
  "clio-paint-actual-size",
  "clio-paint-grid",
  "clio-paint-brush-shape",
  "clio-paint-edit-pattern",
  "clio-paint-result-apply",
  "clio-paint-result-copy",
  "clio-paint-result-dismiss",
  ...CLIO_PAINT_TOOLS.map((tool) => `clio-paint-tool-${tool}`),
];

function clioPaintCommandAvailable(action: string): boolean {
  return clioPaintCommandAvailability(action).available;
}

/**
 * The same question, answered with the reason a disabled row can show: which
 * precondition is missing, not merely "no". Cheap and side-effect free, so a
 * menu can ask while drawing, and the command asks the same thing where it
 * runs.
 *
 * @param {string} action
 * @returns {{ available: boolean, reason: string }}
 */
function clioPaintCommandAvailability(
  action: string,
  { ignoreWindow = false }: { ignoreWindow?: boolean } = {},
): { available: boolean; reason: string } {
  if (action === "open-clio-paint") return { available: true, reason: "" };
  const activeWindow = document.querySelector(".window.is-active");
  if (
    !ignoreWindow &&
    /** @type {HTMLElement | null} */ (activeWindow as HTMLElement | null)?.dataset.window !== "clioPaint"
  ) {
    return { available: false, reason: "clio_paint_needs_window" };
  }
  if (action in CLIO_PAINT_LAYER_COMMANDS) {
    const layers = clioPaintState.layers;
    const index = layers.findIndex((layer) => layer.id === clioPaintState.activeLayerId);
    const upper = layers[index];
    const lower = layers[index - 1];
    if (action === "clio-paint-layer-delete" && layers.length < 2)
      return { available: false, reason: "clio_paint_layer_last" };
    if (action === "clio-paint-layer-move-up" && index >= layers.length - 1)
      return { available: false, reason: "clio_paint_layer_edge" };
    if (action === "clio-paint-layer-move-down" && index <= 0)
      return { available: false, reason: "clio_paint_layer_edge" };
    if (
      action === "clio-paint-layer-merge-down" &&
      (index < 1 || !upper || !lower || upper.kind === "tracing" || lower.kind === "tracing")
    ) {
      return { available: false, reason: "clio_paint_layer_cannot_merge" };
    }
    return { available: true, reason: "" };
  }
  if (action === "clio-paint-undo" && !clioPaintCanUndo()) {
    return { available: false, reason: "clio_paint_nothing_to_undo" };
  }
  if (action === "clio-paint-redo" && !clioPaintCanRedo()) {
    return { available: false, reason: "clio_paint_nothing_to_redo" };
  }
  if (action in CLIO_PAINT_SELECTION_COMMANDS && !clioPaintState.selection) {
    return { available: false, reason: "clio_paint_no_selection" };
  }
  if (["clio-paint-result-apply", "clio-paint-result-copy", "clio-paint-result-dismiss"].includes(action)) {
    return clioPaintElements().result?.hidden
      ? { available: false, reason: "clio_paint_no_result" }
      : { available: true, reason: "" };
  }
  return { available: true, reason: "" };
}

/** The layer command an action names, if any. */
function clioPaintLayerCommand(action: string): (() => unknown) | null {
  if (!(action in CLIO_PAINT_LAYER_COMMANDS)) return null;
  return CLIO_PAINT_LAYER_COMMANDS[action as keyof typeof CLIO_PAINT_LAYER_COMMANDS];
}

/** The Select-menu effect an action names, if any. */
function clioPaintSelectionEffectName(action: string): ClioPaintSelectionEffectName | null {
  if (!(action in CLIO_PAINT_SELECTION_COMMANDS)) return null;
  return CLIO_PAINT_SELECTION_COMMANDS[action as keyof typeof CLIO_PAINT_SELECTION_COMMANDS];
}

function runClioPaintCommand(action: string): unknown {
  if (action === "open-clio-paint") return openClioPaint();
  if (action === "clio-paint-new") return newClioPaintPicture({ paper: "banner" });
  if (action === "clio-paint-new-screen") return newClioPaintPicture({ paper: "screen" });
  if (action === "clio-paint-new-page") return newClioPaintPicture({ paper: "page" });
  if (action === "clio-paint-save") return saveClioPaintPicture();
  if (action === "clio-paint-sketch-outline") return runClioPaintSketchToOutline();
  if (action === "clio-paint-sketch-prompt") return runClioPaintSketchToImagePrompt();
  if (action === "clio-paint-undo") return undoClioPaint();
  if (action === "clio-paint-redo") return redoClioPaint();
  if (action === "clio-paint-select-all") return selectAllClioPaint();
  if (action === "clio-paint-clear-selection") return clearClioPaintSelection();
  const effectName = clioPaintSelectionEffectName(action);
  if (effectName) return applyClioPaintSelectionEffect(effectName);
  const layerCommand = clioPaintLayerCommand(action);
  if (layerCommand) return layerCommand();
  if (action === "clio-paint-fatbits") return toggleClioPaintFatBits();
  if (action === "clio-paint-show-page") return showClioPaintPage();
  if (action === "clio-paint-actual-size") return setClioPaintZoom(1);
  if (action === "clio-paint-grid") {
    clioPaintState.grid = !clioPaintState.grid;
    clioPaintFlash(tr(clioPaintState.grid ? "clio_paint_grid_on" : "clio_paint_grid_off"));
    if (typeof updateMenuState === "function") updateMenuState();
    return clioPaintState.grid;
  }
  if (action === "clio-paint-brush-shape") return openClioPaintBrushShapes();
  if (action === "clio-paint-edit-pattern") return openClioPaintPatternEditor();
  if (action === "clio-paint-result-apply") return applyClioPaintOutlineResult();
  if (action === "clio-paint-result-copy") return copyClioPaintResult();
  if (action === "clio-paint-result-dismiss") return hideClioPaintResult();
  if (action.startsWith("clio-paint-tool-")) return setClioPaintTool(action.slice("clio-paint-tool-".length));
}

/** Which menu rows carry a check mark, asked by updateMenuState(). */

function clioPaintMenuChecked(key: string): boolean {
  if (key === "fatbits") return clioPaintState.zoom >= 4;
  if (key === "grid") return clioPaintState.grid === true;
  if (key === "actual-size") return clioPaintState.zoom === 1;
  return false;
}

function bindClioPaintControls() {
  const els = clioPaintElements();
  if (!els.root || els.root.dataset.clioPaintBound === "true") return;
  els.root.dataset.clioPaintBound = "true";
  const resources = clioPaintInstanceResources();
  // A tool is taken on the press, not the release, so the palette answers as
  // fast as the hand; the click that follows (and a keyboard click) lands on
  // the same choice.
  const chooseTool = (event: Event): void => {
    const toolButton = clioPaintEventTargetClosest(event.target, "[data-clio-paint-tool]");
    const tool = toolButton?.dataset.clioPaintTool;
    if (tool) setClioPaintTool(tool);
  };
  // A picture dragged from the Picture Album becomes a tracing layer.
  resources.listen(els.root, "dragover", (event: DragEvent) => {
    if ([...(event.dataTransfer?.types || [])].includes("application/x-ais6-picture")) event.preventDefault();
  });
  resources.listen(els.root, "drop", (event: DragEvent) => {
    const id = event.dataTransfer?.getData("application/x-ais6-picture");
    if (!id) return;
    event.preventDefault();
    traceClioPaintPicture(imageAttachmentById(id));
  });
  resources.listen(els.toolbar, "pointerdown", chooseTool);
  resources.listen(els.toolbar, "click", chooseTool);
  resources.listen(els.toolbar, "dblclick", (event: MouseEvent) => {
    const toolButton = clioPaintEventTargetClosest(event.target, "[data-clio-paint-tool]");
    const tool = toolButton?.dataset.clioPaintTool;
    if (tool) clioPaintDoubleClickTool(tool);
  });
  resources.listen(els.widths, "click", (event: MouseEvent) => {
    const button = clioPaintEventTargetClosest(event.target, "[data-clio-paint-width]");
    if (button) setClioPaintLineWidth(Number(button.dataset.clioPaintWidth));
  });
  resources.listen(els.patterns, "click", (event: MouseEvent) => {
    const button = clioPaintEventTargetClosest(event.target, "[data-clio-paint-pattern]");
    if (button) setClioPaintPattern(Number(button.dataset.clioPaintPattern));
  });
  resources.listen(els.patterns, "dblclick", (event: MouseEvent) => {
    const button = clioPaintEventTargetClosest(event.target, "[data-clio-paint-pattern]");
    if (button) openClioPaintPatternEditor(Number(button.dataset.clioPaintPattern));
  });
  resources.listen(els.current, "dblclick", () => openClioPaintPatternEditor());
  resources.listen(els.touchSwatch, "click", openClioPaintTouchPatterns);
  resources.listen(els.touchWidth, "click", openClioPaintTouchWidths);
  resources.listen(els.read, "click", openClioPaintReadMenu);
  const zoomSelect = els.zoom;
  if (zoomSelect) resources.listen(zoomSelect, "change", () => setClioPaintZoom(Number(zoomSelect.value)));
  resources.listen(document, "pointerdown", (event: PointerEvent) => {
    const { popover } = clioPaintElements();
    if (!popover || popover.hidden) return;
    const target = event.target instanceof Node ? event.target : null;
    if (popover.contains(target) || clioPaintPopoverAnchor?.contains(target)) return;
    closeClioPaintPopover();
  });
  wireClioPaintViewport();
  // The Paint menu's shortcuts are handled while the window is the active one,
  // so this listener follows the instance rather than the document's lifetime.
  resources.listen(document, "keydown", handleClioPaintKeydown);
  // Save and Select All have to get there before the desk's dispatcher (see
  // handleClioPaintCommandKeydown), so they are registered in the capture phase.
  clioPaintInstanceResources().listen(document, "keydown", handleClioPaintCommandKeydown, { capture: true });
}

async function openClioPaint() {
  await window.AISystem6WindowManager.openWindow("clioPaint");
}

async function attachClioPaint() {
  renderClioPaintGlyphs();
  renderClioPaintPatterns();
  bindClioPaintControls();
  setClioPaintLineWidth(clioPaintState.lineWidth, { quiet: true });
  syncClioPaintCursor();
  await autoLoadClioPaintForProject();
  clioPaintSyncContentSize();
  renderClioPaintLayers();
  syncClioPaintStatus();
  showClioPaintInfo();
  requestClioPaintRender();
}

// The module installs with a one-layer picture, so there is always a document.

export function installClioPaintModule(): void {
  clioPaintResources = window.AISystem6InstanceResources.create("clioPaint");
  // Every top-level function declaration of the classic module was a property
  // of window; the port restores exactly that surface, because the contracts
  // and the desk's own scripts call these by name.
  Object.assign(window, {
    clioPaintToolKeySuffix,
    clioPaintZoomLabel,
    installClioPaintWindow,
    clioPaintElements,
    clioPaintInstanceResources,
    disposeClioPaint,
    clioPaintBitmap,
    clioPaintBitmapFromRows,
    clioPaintLinePixels,
    clioPaintShapeContains,
    clioPaintPointInPolygon,
    clioPaintShapeGlyph,
    clioPaintPolygonGlyph,
    clioPaintFreeGlyph,
    clioPaintBitmapDataUrl,
    clioPaintCursorDataUrl,
    clioPaintPatternRows,
    clioPaintPatternBit,
    clioPaintPatternDataUrl,
    renderClioPaintPatterns,
    syncClioPaintPatterns,
    setClioPaintPattern,
    renderClioPaintGlyphs,
    setClioPaintTool,
    setClioPaintLineWidth,
    clioPaintDoubleClickTool,
    clioPaintGetBit,
    clioPaintSetBit,
    clioPaintPut,
    clioPaintPixel,
    clioPaintPatternAt,
    clioPaintMarkChanged,
    clioPaintPackImageData,
    clioPaintApplyPackedBits,
    clioPaintBitsEqual,
    clioPaintTileKey,
    clioPaintTileCoords,
    clioPaintExtractTile,
    clioPaintWriteTile,
    clioPaintChangedTileKeys,
    clioPaintTilesOfDoc,
    clioPaintDeriveTiles,
    clioPaintLayerRecord,
    clioPaintSnapshot,
    clioPaintSnapshotOfLayers,
    clioPaintSnapshotIndex,
    clioPaintSnapshotReplaceLayer,
    clioPaintSnapshotInsertLayer,
    clioPaintSnapshotRemoveLayer,
    clioPaintSnapshotMoveLayer,
    clioPaintSnapshotDuplicateLayer,
    clioPaintMergeTiles,
    clioPaintSnapshotMergeDown,
    clioPaintTilesEqual,
    clioPaintSnapshotsEqual,
    clioPaintTileSet,
    clioPaintSnapshotCost,
    clioPaintLinkSnapshots,
    clioPaintSnapshotWeight,
    clioPaintLayersFromSnapshot,
    clioPaintComposite,
    clioPaintInkBounds,
    clioPaintRectSelection,
    clioPaintCombineSelection,
    clioPaintSelectionMode,
    clioPaintNewLayerId,
    clioPaintActiveLayer,
    clioPaintLayerById,
    clioPaintDefaultLayerName,
    clioPaintInstallPicture,
    clioPaintHistory,
    clioPaintShowSnapshot,
    clioPaintSnapshotPending,
    clioPaintRestorePending,
    clioPaintRepaintFromPending,
    clioPaintCommitHistory,
    clioPaintAfterEdit,
    clioPaintHistoryDepth,
    clioPaintCanUndo,
    clioPaintCanRedo,
    clioPaintSyncDirtyFromSaved,
    clioPaintResetHistory,
    clioPaintToolLabelKey,
    clioPaintTravel,
    undoClioPaint,
    redoClioPaint,
    cancelClioPaintOperation,
    clioPaintThreshold,
    clioPaintStamp,
    clioPaintPenLine,
    clioPaintBrushShape,
    clioPaintEraserSize,
    clioPaintBeginStroke,
    clioPaintStrokeSegment,
    clioPaintEndStroke,
    clioPaintSprayAt,
    clioPaintBeginSpray,
    clioPaintStopSpray,
    clioPaintBeginShape,
    clioPaintConstrainPoint,
    clioPaintDrawShape,
    clioPaintPreviewShape,
    clioPaintEndShape,
    clioPaintDrawOutline,
    clioPaintBeginFreehand,
    clioPaintExtendFreehand,
    clioPaintEndFreehand,
    clioPaintPolygonClick,
    finishClioPaintPolygon,
    clioPaintFloodFill,
    eraseAllClioPaint,
    clioPaintShowDragSize,
    clioPaintPointInSelection,
    clioPaintLassoSelection,
    clioPaintEditable,
    clioPaintClearHole,
    clioPaintStampSelectionInto,
    clioPaintLiftSelection,
    clioPaintViewBits,
    clioPaintDropSelection,
    clioPaintCancelFloat,
    clioPaintSetSelection,
    clioPaintBeginMarquee,
    clioPaintUpdateMarquee,
    clioPaintEndMarquee,
    clioPaintBeginLasso,
    clioPaintEndLasso,
    clioPaintSetLassoSelection,
    clioPaintMoveSnapper,
    clioPaintBeginSelectionDrag,
    clioPaintDragSelection,
    clioPaintEndSelectionDrag,
    clioPaintNudgeSelection,
    clearClioPaintSelection,
    selectAllClioPaint,
    clioPaintRemapSelection,
    applyClioPaintSelectionEffect,
    clioPaintBeginText,
    clioPaintCommitTextInput,
    clioPaintStampText,
    clioPaintPageSize,
    clioPaintPageOrigin,
    clioPaintSyncContentSize,
    clioPaintEventPoint,
    clioPaintPointOnPage,
    clioPaintSnapPoint,
    setClioPaintZoom,
    stepClioPaintZoom,
    toggleClioPaintFatBits,
    showClioPaintPage,
    requestClioPaintRender,
    clioPaintRefreshDocumentCanvas,
    renderClioPaintView,
    clioPaintDrawFatBitsGrid,
    clioPaintDrawPath,
    clioPaintSelectionSegments,
    clioPaintDrawAnts,
    clioPaintDrawGuides,
    clioPaintDrawFootprint,
    clioPaintDrawInset,
    clioPaintCursors,
    syncClioPaintCursor,
    showClioPaintInfo,
    clioPaintFlash,
    clioPaintWindowIsInFront,
    handleClioPaintPointerDown,
    handleClioPaintPointerMove,
    handleClioPaintPointerUp,
    clioPaintBeginGesture,
    clioPaintMoveGesture,
    wireClioPaintViewport,
    clioPaintReducedMotion,
    handleClioPaintKeydown,
    handleClioPaintCommandKeydown,
    openClioPaintPopover,
    closeClioPaintPopover,
    clioPaintPopoverButton,
    openClioPaintReadMenu,
    openClioPaintBrushShapes,
    openClioPaintPatternEditor,
    openClioPaintTouchPatterns,
    openClioPaintTouchWidths,
    clioPaintEditLayers,
    selectClioPaintLayer,
    traceClioPaintPicture,
    clioPaintCompositeDataUrl,
    clioPaintNotifyEmbed,
    editClioPaintEmbed,
    sendClioPaintToStage,
    addClioPaintLayer,
    deleteClioPaintLayer,
    duplicateClioPaintLayer,
    mergeClioPaintLayerDown,
    moveClioPaintLayer,
    stepClioPaintLayer,
    renameClioPaintLayer,
    toggleClioPaintLayerFlag,
    toggleClioPaintLayerTracing,
    clioPaintLayerItems,
    renderClioPaintLayers,
    syncClioPaintLayerButtons,
    syncClioPaintHistoryButtons,
    syncClioPaintStatus,
    setClioPaintBusy,
    clioPaintCanvasBlob,
    clioPaintFlattenForExport,
    clioPaintLayerBlob,
    saveClioPaintPicture,
    clioPaintDecodeLayerBits,
    loadClioPaintRecord,
    clioPaintBlankCanvas,
    newClioPaintPicture,
    autoLoadClioPaintForProject,
    clioPaintReadGoesToCloud,
    confirmClioPaintCloudRead,
    clioPaintSketchToOutlinePrompt,
    clioPaintSketchToPromptPrompt,
    splitClioPaintUnreadNote,
    clioPaintUnreadIsEmpty,
    renderClioPaintResult,
    hideClioPaintResult,
    clioPaintRunSketchRead,
    runClioPaintSketchToOutline,
    runClioPaintSketchToImagePrompt,
    applyClioPaintOutlineResult,
    copyClioPaintResult,
    clioPaintCommandAvailable,
    clioPaintCommandAvailability,
    runClioPaintCommand,
    clioPaintMenuChecked,
    bindClioPaintControls,
    openClioPaint,
    attachClioPaint,
  });
  window.AISystem6ClioPaintLoaded = true;

  installClioPaintWindow();

  clioPaintState.patterns = clioPaintPatternRows();

  registerEditHistory("clioPaint", {
    undo: undoClioPaint,
    redo: redoClioPaint,
    canUndo: clioPaintCanUndo,
    canRedo: clioPaintCanRedo,
    undoLabel: () =>
      clioPaintState.selection?.lifted
        ? clioPaintState.selection.label || "clio_paint_op_move"
        : clioPaintHistory().undoLabel(),
    redoLabel: () => clioPaintHistory().redoLabel(),
  });

  window.AISystem6RegisterApplicationMenuSet?.("clioPaint", [
    {
      id: "file",
      labelKey: "menu_file",
      items: [
        {
          type: "submenu",
          labelKey: "clio_paint_new",
          items: [
            clioPaintPaperItem("banner", "clio-paint-new"),
            clioPaintPaperItem("screen", "clio-paint-new-screen"),
            clioPaintPaperItem("page", "clio-paint-new-page"),
          ],
        },
        {
          type: "item",
          action: "clio-paint-save",
          labelKey: "save",
          shortcutId: "save",
          conditionId: "clio-paint-save",
        },
        {
          type: "item",
          action: "clio-paint-send-stage",
          labelKey: "clio_paint_send_stage",
          conditionId: "clio-paint-send-stage",
        },
        { type: "separator" },
        {
          type: "item",
          action: "clio-paint-sketch-outline",
          labelKey: "clio_paint_sketch_to_outline",
          conditionId: "clio-paint-sketch-outline",
        },
        {
          type: "item",
          action: "clio-paint-sketch-prompt",
          labelKey: "clio_paint_sketch_to_prompt",
          conditionId: "clio-paint-sketch-prompt",
        },
        { type: "separator" },
        {
          type: "item",
          action: "close-active-window",
          labelKey: "close",
          shortcutId: "close-window",
          conditionId: "close-active-window",
        },
      ],
    },
    {
      id: "edit",
      labelKey: "menu_edit",
      items: [
        // shortcutId is display only (the key itself arrives through the desk's
        // Edit menu route and the history registered above); the row still
        // dispatches its own Paint command.
        {
          type: "item",
          action: "clio-paint-undo",
          labelKey: "undo",
          shortcutId: "undo",
          conditionId: "clio-paint-undo",
          dataset: { editStep: "undo" },
        },
        {
          type: "item",
          action: "clio-paint-redo",
          labelKey: "redo",
          shortcutId: "redo",
          conditionId: "clio-paint-redo",
          dataset: { editStep: "redo" },
        },
        { type: "separator" },
        {
          type: "item",
          action: "clio-paint-clear-selection",
          labelKey: "clear",
          conditionId: "clio-paint-clear-selection",
        },
        {
          type: "item",
          action: "clio-paint-select-all",
          labelKey: "select_all",
          shortcutId: "select-all",
          conditionId: "clio-paint-select-all",
        },
        { type: "separator" },
        {
          type: "item",
          action: "clio-paint-fill-selection",
          labelKey: "clio_paint_op_fill_selection",
          conditionId: "clio-paint-fill-selection",
        },
        {
          type: "item",
          action: "clio-paint-invert",
          labelKey: "clio_paint_op_invert",
          conditionId: "clio-paint-invert",
        },
        {
          type: "item",
          action: "clio-paint-trace-edges",
          labelKey: "clio_paint_op_trace_edges",
          conditionId: "clio-paint-trace-edges",
        },
        {
          type: "item",
          action: "clio-paint-flip-horizontal",
          labelKey: "clio_paint_op_flip_horizontal",
          conditionId: "clio-paint-flip-horizontal",
        },
        {
          type: "item",
          action: "clio-paint-flip-vertical",
          labelKey: "clio_paint_op_flip_vertical",
          conditionId: "clio-paint-flip-vertical",
        },
      ],
    },
    {
      id: "layer",
      labelKey: "clio_paint_menu_layer",
      items: [
        {
          type: "item",
          action: "clio-paint-layer-new",
          labelKey: "clio_paint_layer_new",
          conditionId: "clio-paint-layer-new",
        },
        {
          type: "item",
          action: "clio-paint-layer-new-tracing",
          labelKey: "clio_paint_layer_new_tracing",
          conditionId: "clio-paint-layer-new-tracing",
        },
        {
          type: "item",
          action: "clio-paint-layer-duplicate",
          labelKey: "clio_paint_layer_duplicate",
          conditionId: "clio-paint-layer-duplicate",
        },
        {
          type: "item",
          action: "clio-paint-layer-delete",
          labelKey: "clio_paint_layer_delete",
          conditionId: "clio-paint-layer-delete",
        },
        { type: "separator" },
        {
          type: "item",
          action: "clio-paint-layer-merge-down",
          labelKey: "clio_paint_layer_merge_down",
          conditionId: "clio-paint-layer-merge-down",
        },
        {
          type: "item",
          action: "clio-paint-layer-toggle-tracing",
          labelKey: "clio_paint_layer_toggle_tracing",
          conditionId: "clio-paint-layer-toggle-tracing",
        },
        { type: "separator" },
        {
          type: "item",
          action: "clio-paint-layer-toggle-visible",
          labelKey: "clio_paint_layer_toggle_visible",
          conditionId: "clio-paint-layer-toggle-visible",
        },
        {
          type: "item",
          action: "clio-paint-layer-toggle-lock",
          labelKey: "clio_paint_layer_toggle_lock",
          conditionId: "clio-paint-layer-toggle-lock",
        },
        { type: "separator" },
        {
          type: "item",
          action: "clio-paint-layer-move-up",
          labelKey: "clio_paint_layer_move_up",
          conditionId: "clio-paint-layer-move-up",
        },
        {
          type: "item",
          action: "clio-paint-layer-move-down",
          labelKey: "clio_paint_layer_move_down",
          conditionId: "clio-paint-layer-move-down",
        },
      ],
    },
    {
      id: "paint",
      labelKey: "menu_paint",
      items: [
        clioPaintCheckItem("clio-paint-fatbits", "clio_paint_fatbits", "fatbits"),
        {
          type: "item",
          action: "clio-paint-show-page",
          labelKey: "clio_paint_show_page",
          conditionId: "clio-paint-show-page",
        },
        clioPaintCheckItem("clio-paint-actual-size", "clio_paint_actual_size", "actual-size"),
        clioPaintCheckItem("clio-paint-grid", "clio_paint_grid", "grid"),
        { type: "separator" },
        {
          type: "item",
          action: "clio-paint-brush-shape",
          labelKey: "clio_paint_brush_shape",
          conditionId: "clio-paint-brush-shape",
        },
        {
          type: "item",
          action: "clio-paint-edit-pattern",
          labelKey: "clio_paint_edit_pattern",
          conditionId: "clio-paint-edit-pattern",
        },
      ],
    },
  ]);

  clioPaintInstallPicture(CLIO_PAINT_CANVAS_W, CLIO_PAINT_CANVAS_H, [{}]);

  window.AISystem6ClioPaint = Object.freeze({
    open: openClioPaint,
    attach: attachClioPaint,
    editEmbed: editClioPaintEmbed,
    trace: traceClioPaintPicture,
    compositeDataUrl: clioPaintCompositeDataUrl,
    currentTool: () => clioPaintState.tool,
    menuChecked: clioPaintMenuChecked,
    setTool: setClioPaintTool,
    setPattern: setClioPaintPattern,
    setLineWidth: (width: number | string) => setClioPaintLineWidth(Number(width), { quiet: true }),
    setZoom: (zoom: number | string) => setClioPaintZoom(Number(zoom)),
    undo: undoClioPaint,
    redo: redoClioPaint,
    save: saveClioPaintPicture,
    newPicture: newClioPaintPicture,
    sketchToOutline: runClioPaintSketchToOutline,
    sketchToImagePrompt: runClioPaintSketchToImagePrompt,
    /**
     * Release everything this window bound (listeners, timers, cached nodes).
     * Hiding or WindowShade'ing the window is NOT a reason to call this: the
     * picture, undo stack and unsaved edits belong to the open window. It is for
     * a real destroy, and it is safe to call twice.
     */
    dispose: disposeClioPaint,
    /** Diagnostics: how many resources this instance still holds. */
    resourceCount: () => {
      const resources = clioPaintResources;
      if (!resources) return 0;
      return resources.disposed ? 0 : resources.size;
    },
    /** A read-only snapshot of what this window currently holds. */
    auditState: () => clioPaintState,
    state: () => {
      // How many steps the two stacks hold — counts, never the packed bits: a
      // step is not an object anyone outside this window can act on.
      const depth = clioPaintHistoryDepth();
      const doc = clioPaintDoc();
      return {
        projectId: clioPaintState.projectId,
        attachmentId: clioPaintState.attachmentId,
        dirty: clioPaintState.dirty === true,
        tool: clioPaintState.tool,
        pattern: clioPaintState.pattern,
        lineWidth: clioPaintState.lineWidth,
        zoom: clioPaintState.zoom,
        width: doc.width,
        height: doc.height,
        hasSelection: Boolean(clioPaintState.selection),
        hasFloat: Boolean(clioPaintState.selection?.lifted),
        layerCount: clioPaintState.layers.length,
        activeLayer: clioPaintState.activeLayerId,
        undoDepth: depth.past,
        redoDepth: depth.future,
        hasResult: Boolean(clioPaintState.lastResult),
      };
    },
    /** The layers, bottom first, without their bitmaps. */
    layers: () =>
      clioPaintState.layers.map((layer) => ({
        id: layer.id,
        name: layer.name,
        kind: layer.kind,
        visible: layer.visible,
        locked: layer.locked,
      })),
    /** Whether a bit of the active layer is ink: the picture can be read back headless. */
    pixel: (x: number | string, y: number | string) => clioPaintPixel(Number(x), Number(y)),
    /** The current result as a copy, never the live record. */
    result: () => (clioPaintState.lastResult ? { ...clioPaintState.lastResult } : null),
    /** Whether a Paint command can run now, and what it is waiting for. */
    commandAvailability: (action?: unknown) => clioPaintCommandAvailability(String(action || "")),
  });

  window.AISystem6Runtime?.registerApplication({
    id: "clioPaint",
    windowName: "clioPaint",
    mount: attachClioPaint,
    restore: attachClioPaint,
    commands: Object.fromEntries(
      ["open-clio-paint", ...CLIO_PAINT_COMMAND_NAMES].map((action): [string, unknown] => [
        action,
        {
          handler: () => runClioPaintCommand(action),
          isAvailable: () => clioPaintCommandAvailable(action),
          unavailableReason: () => clioPaintCommandAvailability(action).reason,
        },
      ]),
    ),
  });
}
