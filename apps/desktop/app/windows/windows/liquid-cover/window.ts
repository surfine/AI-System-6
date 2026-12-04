import {
  activeProjectId,
  chatFiles,
  getLocalModelRequestName,
  refreshSystemSelectControls,
  setControlLoading,
  syncRovingTabStops,
} from "../../../../app.ts";
import { fetchModelPayload } from "../../../core/chat-messages.ts";
import { ensureLiquidCoverCutoutModule, lazyScriptUrl } from "../../../core/config.ts";
import {
  buildImageAttachments,
  imageAttachmentById,
  imageAttachmentsForProject,
  loadImageFromDataUrl,
  removeImageAttachment,
  saveImageAttachments,
} from "../../../core/image-attachments.ts";
import { getLongTaskSignal, markDeskDirty, readChatJson } from "../../../core/persistence-status.ts";
import { registerEditHistory, updateMenuState } from "../../../core/window-manager.ts";
import { nextAvailableFileName } from "../../../features/documents-chat.ts";
import { getActiveProject } from "../../../features/project-disk.ts";
import { ensureFolder } from "../../../features/scrapbook.ts";
import {
  ADJUST_FALLBACK,
  ADJUST_FRAG,
  ADJUST_INDEX,
  ALBUM_DRAG_TYPE,
  ASPECTS,
  BACKDROP_ALIAS,
  BG_FRAG,
  BG_LAYER_ID,
  BG_URLS,
  BLEND_FALLBACK,
  BLEND_INDEX,
  BLUR_FRAG,
  type BuiltinShapeKind,
  COMP_FRAG,
  COVER_FONT,
  type CoverAdjustType,
  type CoverBlendMode,
  type CoverPictureRole,
  type CoverPlacementMode,
  type CoverPreset,
  type CoverPresetParams,
  DPR,
  FONT_DEFAULT,
  gaussianWeights,
  HISTORY_CONTROL_IDS,
  HISTORY_LIMIT,
  LAYER_FRAG,
  LIGHT_ANGLE,
  LIQUID_COVER_COMMAND_NAMES,
  LIQUID_DAMPING,
  LIQUID_HZ,
  LIQUID_SETTLE_STEPS,
  LIQUID_WATER_DEPTH,
  type LiquidCoverFBO,
  MAIN_FRAG,
  MASK_VERSION_LIMIT,
  MATERIAL_STOPS,
  MAX_FONT_FILE_BYTES,
  MAX_LAYERS,
  type MaterialStop,
  MOTION_PREVIEW_FPS,
  makeFBO,
  NEUTRAL_BASE,
  PLACE_INDEX,
  PRESETS,
  PREVIEW_SS,
  program,
  RECIPE_KEYS,
  RIPPLE_DROP_FRAG,
  RIPPLE_GRID,
  RIPPLE_STEP_FRAG,
  SDF_SETTLE_MS,
  SDF_WORKER_TIMEOUT_MS,
  THUMB_DPR,
  THUMB_FONT,
  THUMB_H,
  THUMB_W,
  TINT_STRENGTH,
  traceBuiltinShape,
  VERT,
} from "./model.ts";
import { renderDocuments } from "../documents/window.ts";
import { renderProjectDisks } from "../project-disk/window.ts";

interface LayerLocalBounds {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

type LayerRenderMode = "glass" | "solid";

interface GlassLayer {
  id: string;
  parentId: string | null;
  name: string;
  text: string;
  font: string;
  shape: HTMLImageElement | null;
  shapeKind: BuiltinShapeKind | null;
  shapeAssetId?: string | undefined;
  fontSize: number;
  fontWeight: number;
  letterSpacing: number;
  rotation: number;
  cx: number;
  cy: number;
  renderMode: LayerRenderMode;
  solidColor: string;
  refThickness: number;
  tintColor: string;
  tintAlpha: number;
  hidden: boolean;
  locked: boolean;
  _localBounds?: LayerLocalBounds | undefined;
  _strokeHalfPx?: number | undefined;
}

// The numeric fields a modifier vocabulary writes by name. Everything else on
// a glass layer is text, colour or state, so a typo becomes a type error.
type GlassNumericField =
  | "fontSize"
  | "fontWeight"
  | "letterSpacing"
  | "rotation"
  | "cx"
  | "cy"
  | "refThickness"
  | "tintAlpha";

// The model normalizes every adjustment to a flat record: only the fields its
// own type names are present, the rest stay absent.
interface CoverAdjust {
  type: CoverAdjustType;
  brightness?: number | undefined;
  contrast?: number | undefined;
  hue?: number | undefined;
  saturation?: number | undefined;
  lightness?: number | undefined;
  radius?: number | undefined;
}

type CoverAdjustField = "brightness" | "contrast" | "hue" | "saturation" | "lightness" | "radius";

interface CoverStackBase {
  id: string;
  name: string;
  hidden: boolean;
  locked: boolean;
  opacity: number;
  blend: CoverBlendMode;
  clip: boolean;
}

interface CoverAdjustLayer extends CoverStackBase {
  kind: "adjust";
  adjust: CoverAdjust;
}

interface CoverPictureLayer extends CoverStackBase {
  kind: "picture";
  role: CoverPictureRole;
  assetId: string;
  maskId: string;
  placement: CoverPlacementMode;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  builtinUrl?: string | undefined;
  sourceName?: string | undefined;
  /**
   * In-memory only: the mask revision the renderer has already loaded. The
   * cover model's normalizer does not carry it into a saved document.
   */
  maskRev?: number | undefined;
}

type CoverStackLayer = CoverAdjustLayer | CoverPictureLayer;

interface CoverPlacement {
  mode: CoverPlacementMode;
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

interface CoverClipTarget {
  id: string;
  placement: CoverPlacement;
  hasMask: boolean;
}

interface CoverPictureStep {
  op: "picture";
  id: string;
  role: CoverPictureRole;
  placement: CoverPlacement;
  blend: CoverBlendMode;
  opacity: number;
  hasMask: boolean;
  clipTo: CoverClipTarget | null;
  water?: boolean | undefined;
}

interface CoverAdjustStep {
  op: "adjust";
  id: string;
  adjust: CoverAdjust;
  opacity: number;
  clipTo: CoverClipTarget | null;
  hasMask: boolean;
  appliesTo: string[];
}

type CoverCompositingStep = CoverPictureStep | CoverAdjustStep;

interface CoverCompositingPlan {
  backdrop: CoverCompositingStep[];
  foreground: CoverCompositingStep[];
  issues: Array<{ id: string; reason: string }>;
  order: string[];
}

interface CoverLayerLayout {
  cx?: number | undefined;
  cy?: number | undefined;
  fontSize?: number | undefined;
  rotation?: number | undefined;
  x?: number | undefined;
  y?: number | undefined;
  scale?: number | undefined;
  placement?: CoverPlacementMode | undefined;
}

interface CoverVariant {
  w: number;
  h: number;
  layout: Record<string, CoverLayerLayout>;
}

interface CoverBgState {
  kind: "builtin" | "asset" | "none";
  url: string;
  assetId: string;
}

type CoverBackground =
  | { kind: "builtin"; url: string; assetId?: string | undefined }
  | { kind: "asset"; url?: string | undefined; assetId: string }
  | { kind: "none"; url?: string | undefined; assetId?: string | undefined };

type CoverDoc = {
  v: number;
  id: string;
  title: string;
  variant: string;
  variants: Record<string, CoverVariant>;
  glassSlot: number;
  background: CoverBackground | null;
  stack: CoverStackLayer[];
  layers: GlassLayer[];
  glass: {
    controls: Record<string, string | number | boolean>;
    body: number;
    preset: string;
  };
};

interface CoverSerializeInput {
  id: string;
  title: string;
  variant: string;
  w: number;
  h: number;
  variants: Record<string, CoverVariant>;
  glassSlot: number;
  background: CoverBackground;
  stack: CoverStackLayer[];
  layers: GlassLayer[];
  controls: Record<string, string | number | boolean>;
  body: number;
  preset: string;
}

interface CoverModelApi {
  readonly BLEND_MODES: readonly CoverBlendMode[];
  readonly ADJUST_TYPES: readonly CoverAdjustType[];
  readonly ADJUST_DEFAULTS: Record<CoverAdjustType, Record<string, number>>;
  readonly ADJUST_RANGES: Record<string, readonly [number, number]>;
  normalizeStackLayer(raw: unknown): CoverStackLayer | null;
  normalizeAdjust(raw: unknown): CoverAdjust;
  compositingPlan(input: {
    stack: CoverStackLayer[];
    glassSlot?: number;
    isReady?: (layer: CoverPictureLayer) => boolean;
  }): CoverCompositingPlan;
  applyLayout(items: ReadonlyArray<GlassLayer | CoverStackLayer>, layout: Record<string, CoverLayerLayout>): void;
  switchVariant(
    variants: Record<string, CoverVariant>,
    fromKey: string,
    toKey: string,
    items: ReadonlyArray<GlassLayer | CoverStackLayer>,
    dims: readonly [number, number],
  ): { created: boolean; w: number; h: number };
  serializeCover(state: CoverSerializeInput): CoverDoc;
  parseCover(value: unknown): { ok: true; doc: CoverDoc } | { ok: false; reason: string };
  coverAssetIds(doc: CoverDoc): string[];
  coverMarkdown(doc: CoverDoc, labels?: Record<string, string>): string;
}

interface LiquidCoverSDFApi {
  alphaToSignedDistance(alpha: Uint8Array, width: number, height: number, flipY?: boolean): Float32Array;
  smoothSDF(f: Float32Array, w: number, h: number, radiusHeight?: number): Float32Array;
}

interface CoverCutoutStatus {
  ready: boolean;
  source: "staged" | "imported" | "none";
  dtype?: string | undefined;
  missing?: string[] | undefined;
}

interface CoverCutoutImportResult {
  ok: boolean;
  stored: string[];
  missing: string[];
}

interface CoverCutoutApi {
  status(): Promise<CoverCutoutStatus>;
  importFiles(files: ArrayLike<File>): Promise<CoverCutoutImportResult>;
  cutout(
    image: CanvasImageSource & {
      naturalWidth?: number;
      naturalHeight?: number;
      videoWidth?: number;
      videoHeight?: number;
      width?: number;
      height?: number;
    },
    options?: { onStage?: (stage: "model" | "run") => void },
  ): Promise<HTMLCanvasElement>;
}

type ImagePromptContent =
  | string
  | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;

interface ImagePromptMessage {
  role: string;
  content: ImagePromptContent;
}

interface ImagePromptRuntimeApi {
  buildImagePromptMessages(options?: {
    idea?: string;
    title?: string;
    aspect?: string;
    background?: boolean;
    style?: string;
  }): ImagePromptMessage[];
}

interface EditLayersPanelHandle {
  render(): void;
}

interface EditInspectorOption {
  value: string;
  label: string;
}

interface EditInspectorField {
  id: string;
  label: string;
  type: "text" | "number" | "range" | "select" | "check" | "color";
  value: string | number | boolean;
  options?: EditInspectorOption[] | undefined;
  min?: number | undefined;
  max?: number | undefined;
  step?: number | undefined;
  disabled?: boolean | undefined;
  mixed?: boolean | undefined;
}

interface EditInspectorHandle {
  render(): void;
}

interface EditLayerPanelItem {
  id: string;
  name: string;
  hidden: boolean;
  locked: boolean;
  tag: string;
  depth: number;
}

interface EditLayersApi {
  createLayersPanel(options: {
    host: HTMLElement;
    label: string;
    items: () => EditLayerPanelItem[];
    selection: () => string[];
    onSelect: (ids: string[]) => void;
    onToggle?: (id: string, flag: "hidden" | "locked") => void;
    onRename?: (id: string, name: string) => void;
    onReorder?: (id: string, toIndex: number) => void;
  }): EditLayersPanelHandle;
  createInspector(options: {
    host: HTMLElement;
    label: string;
    fields: () => EditInspectorField[];
    onChange: (id: string, value: unknown, meta: { final: boolean }) => void;
  }): EditInspectorHandle;
}

interface SnapRect {
  id?: string | undefined;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SnapGuide {
  axis: "x" | "y";
  at: number;
  kind: string;
}

interface SnapSpacing {
  axis: "x" | "y";
  gap: number;
  side: string;
  neighbour?: string | undefined;
  pair: [string | undefined, string | undefined] | null;
}

interface SnapResult {
  x: number;
  y: number;
  guides: SnapGuide[];
  spacing: SnapSpacing[];
}

interface EditSnapper {
  snap(moving: SnapRect, options?: { disabled?: boolean }): SnapResult;
}

interface MovedSnapRect {
  id?: string | undefined;
  x: number;
  y: number;
}

interface EditSnapApi {
  createSnapper(options: {
    rects: SnapRect[];
    frame?: { x?: number; y?: number; w: number; h: number };
    threshold?: number;
    maxTargets?: number;
  }): EditSnapper;
  alignRects(rects: SnapRect[], mode: string, keyId?: string): MovedSnapRect[];
  distributeRects(rects: SnapRect[], axis: string, mode?: string): MovedSnapRect[];
}

interface CoverAssetRecord extends DeskRecord {
  id: string;
  status?: string | undefined;
  group?: string | undefined;
  role?: string | undefined;
  origin?: { app?: string; fileId?: string } | undefined;
  previewDataUrl?: string | undefined;
  originalDataUrl?: string | undefined;
  dataUrl?: string | undefined;
  surface?: string | undefined;
}

interface EditAssetsApi {
  stageAsset(
    record: DeskRecord,
    meta: { app: string; fileId?: string; group: string; role: string; order?: number },
  ): CoverAssetRecord;
  groupOf(group: string): CoverAssetRecord[];
  saveStaged(records: CoverAssetRecord[]): void;
  keepAssetGroup(group: string, fileId?: string): CoverAssetRecord[];
  clearStagedAssets(filter?: { app?: string; fileId?: string; group?: string }): number;
}

interface CoverHistorySnapshot {
  layers: GlassLayer[];
  selectedIds: string[];
  selectedId: string | null;
  stack: CoverStackLayer[];
  glassSlot: number;
  selectedStackIds: string[];
  selStack: string;
  bgState: CoverBgState;
  variants: Record<string, CoverVariant>;
  variantKey: string;
  glassFx: { bodyFactor: number };
  controls: Record<string, string | boolean>;
  aspect: string;
  activePresetKey: string;
  activeBg: number;
  currentBgUrl: string | null;
}

interface CoverHistoryChange {
  kind: string;
  label: string;
}

interface CoverEditHistory {
  begin(label: string): unknown;
  commit(): boolean;
  cancel(): boolean;
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  inGesture(): boolean;
  clear(): void;
}

interface PictureMediaEntry {
  /** Null when a saved cover names a picture the store no longer has. */
  image: HTMLImageElement | null;
  file: File | null;
  mask: HTMLCanvasElement | null;
  maskRev: number;
  maskDirty: boolean;
}

interface LocalBackgroundEntry {
  image: HTMLImageElement;
  file: File;
}

interface CoverMetaState {
  id: string;
  fileId: string;
  title: string;
  dirty: boolean;
}

interface CoverRenderParams {
  dpr: number;
  layerCount: number;
  offsets: Array<[number, number]>;
  layerModes: number[];
  mergeGroups: number[];
  mergeK: number;
  centers: Array<[number, number]>;
  magnify: number;
  postBlurWeights: number[] | null;
  tints: Array<[number, number, number, number]>;
  thicknesses: number[];
  plan?: CoverCompositingPlan | undefined;
  bgLayerId?: string | undefined;
  blurScale?: number | undefined;
  fgPos?: [number, number] | undefined;
  fgScale?: number | undefined;
  fgRegistered?: boolean | undefined;
  refraction: number;
  refDispersion: number;
  lightAngle: number;
  lightIntensity: number;
  splay: number;
  brightness: number;
  saturationFactor: number;
  bodyFactor: number;
  blurWeights: number[];
  shadowExpand: number;
  shadowFactor: number;
  shadowOffset: [number, number];
  bgZoom: number;
  bgPan: [number, number];
  liquidMode?: number | undefined;
  liquidGain?: number | undefined;
  waterDepth?: number | undefined;
}

interface Point2D {
  x: number;
  y: number;
}

interface MovableShape {
  id: string;
  bounds(): LayerLocalBounds;
  x(): number;
  y(): number;
  setPos(x: number, y: number): void;
}

/** One scale/rotate gesture on a glass layer and the text linked inside it. */
interface GlassTransformState {
  kind: "scale" | "rotate";
  root: GlassLayer;
  members: GlassLayer[];
  center: Point2D;
  startX: number;
  startY: number;
  startDistance: number;
  startAngle: number;
  moved: boolean;
  originals: Array<{
    L: GlassLayer;
    fontSize: number;
    rotation: number;
    cx: number;
    cy: number;
  }>;
}

/** A glass layer and a free picture move the same way; `glass` tells them apart. */
type MovableItem =
  | (MovableShape & { glass: true; ref: GlassLayer })
  | (MovableShape & { glass: false; ref: CoverPictureLayer });

/** The one gesture the canvas is following: moving layers, painting a mask, or
 *  dragging a selection box. */
type DragState =
  | {
      kind: "items";
      start: Point2D;
      originals: Array<{ item: MovableItem; x: number; y: number }>;
      bounds: LayerLocalBounds | null;
      snapper: EditSnapper;
    }
  | { kind: "mask"; S: CoverPictureLayer; last: Point2D }
  | { kind: "marquee"; start: Point2D; additive: boolean; baseIds: Set<string>; moved: boolean };

type PickHit = { kind: "stack"; id: string } | { kind: "glass"; index: number };

interface LayerSdfState {
  gen: number;
  shown: number;
  settle: ReturnType<typeof setTimeout> | null;
}

interface SdfWorkerJob {
  layer: GlassLayer;
  gen: number;
  bounds: LayerLocalBounds;
  exportW: number;
  exportH: number;
  message: {
    alpha: ArrayBuffer;
    width: number;
    height: number;
    unit: number;
    margin: number;
  };
}

interface SdfWorkerResult {
  id: number;
  width: number;
  height: number;
  sdf: Float32Array;
  strokeHalfPx: number;
}

interface DropPlanItem {
  step: number;
  x: number;
  y: number;
  r: number;
  s: number;
}

interface ScriptedRippleState {
  duration: number;
  step: number;
  next: number;
  plan: DropPlanItem[];
}

interface LiquidSurfaceState {
  frozen: boolean;
  energy: number;
  last: number;
  frameId: number;
  hold: boolean;
  seed: number;
  scripted: ScriptedRippleState | null;
}

interface CaptureableVideoElement extends HTMLVideoElement {
  captureStream?: () => MediaStream;
}

type CoverImageSource = HTMLImageElement | HTMLCanvasElement | CaptureableVideoElement;

/** The intrinsic size any background source reports: a video answers with the
 *  first two, a still with the last two. */
interface SizedImageSource {
  videoWidth?: number | undefined;
  naturalWidth?: number | undefined;
  width?: number | undefined;
  videoHeight?: number | undefined;
  naturalHeight?: number | undefined;
  height?: number | undefined;
}

interface AiLookSpec {
  recipe?: string | undefined;
  tintColor?: string | undefined;
  tintStrength?: string | undefined;
  light?: string | undefined;
  busyness?: string | undefined;
  backdrop?: string | undefined;
  modifiers?: string[] | undefined;
}

interface LiquidCoverPublicApi {
  open(options?: OpenWindowOptions): Promise<void>;
  runMenuCommand(command: string): unknown;
  openSavedCover(file: ChatFileRecord | null | undefined): Promise<boolean>;
  editEmbed(
    data: { doc?: unknown } | null | undefined,
    options?: { onChange?: ((payload: { doc: CoverDoc }, png: string) => void) | undefined },
  ): Promise<boolean>;
  sendToStage(): Promise<boolean>;
  renderDataUrl(maxLong?: number): Promise<string>;
}

type CoverControlElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

// The classic desk's live t, read through globalThis so the island does not
// depend on a Window declaration for it.
// Read at call time: the desk's translation shorthand is the global tr (P4 pre-B
// removed the global t), and a value captured at module load would miss it.
const deskT = (key: string, ...args: unknown[]): string => {
  const translate = (globalThis as { tr?: (k: string, ...a: unknown[]) => string }).tr;
  return typeof translate === "function" ? translate(key, ...args) : key;
};

// Cover Glass builds its own window. 29,014 bytes of markup for a creative lab
// most sessions never open sat in index.html, downloaded at every boot.
//
// The one judgement here: `liquid-cover-body` IS the pane. It was a private
// name for the same thing every other window calls a window-pane, so it takes
// the shared class rather than teaching the shell to skip a pane for one
// window. The toolbar above it is a real sibling and uses the shell's slot.
//
// This runs before the IIFE below, which reads these elements as it loads.
function installLiquidCoverWindow() {
  if (typeof document === "undefined") return;
  if (document.querySelector('[data-window="liquidCover"]')) return;
  const shell = window.AISystem6ApplicationShell;
  if (!shell) return;
  shell.createWindow({
    windowName: "liquidCover",
    windowClass: "liquid-cover-window",
    labelledBy: "liquid-cover-title",
    titleKey: "liquid_cover_title",
    title: "Cover Glass",
    statusClass: "lc-status-bar",
    statusHtml: `          <span class="lc-ask-status" id="lc-ai-status" role="status" aria-live="polite" data-i18n="ready">Ready</span>
          <span class="lc-status-meta" id="lc-status-meta">16:9 · 1 layer</span>`,
    beforePaneHtml: `<div class="lc-toolbar" role="toolbar" aria-label="Cover tools" data-i18n-aria-label="liquid_cover_tools">
          <div class="lc-toolbar-create">
            <button class="btn" type="button" id="lc-add-layer" data-i18n-aria-label="liquid_cover_add">
              <span class="mobile-control-long" data-i18n="liquid_cover_add">Add Text</span>
              <span class="mobile-control-short" data-i18n="liquid_cover_add_short">+ Text</span>
            </button>
            <button class="btn" type="button" id="lc-add-shape" data-i18n-aria-label="liquid_cover_add_shape">
              <span class="mobile-control-long" data-i18n="liquid_cover_add_shape">Add Shape</span>
              <span class="mobile-control-short" data-i18n="liquid_cover_add_shape_short">+ Shape</span>
            </button>
            <input type="file" id="lc-shape-file" accept="image/png,image/webp,image/svg+xml,image/jpeg" hidden>
          </div>
          <div class="lc-toolbar-history" role="group" aria-label="Edit history" data-i18n-aria-label="liquid_cover_history">
            <button class="btn lc-history-button" type="button" id="lc-undo" aria-label="Undo" data-i18n-aria-label="liquid_cover_undo" title="Undo" data-i18n-title="liquid_cover_undo" disabled>
              <span class="lc-control-icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M9 3 3 9l6 6"></path><path d="M3.5 9H15a6 6 0 0 1 0 12h-3"></path></svg></span>
            </button>
            <button class="btn lc-history-button is-redo" type="button" id="lc-redo" aria-label="Redo" data-i18n-aria-label="liquid_cover_redo" title="Redo" data-i18n-title="liquid_cover_redo" disabled>
              <span class="lc-control-icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M9 3 3 9l6 6"></path><path d="M3.5 9H15a6 6 0 0 1 0 12h-3"></path></svg></span>
            </button>
          </div>
          <div class="lc-toolbar-modes" role="tablist" aria-label="Inspector" data-i18n-aria-label="liquid_cover_inspector">
            <button class="lc-inspector-tab" type="button" id="lc-tab-media" data-lc-inspector-tab="media" role="tab" aria-selected="false" aria-controls="lc-panel-media" data-i18n-aria-label="liquid_cover_media">
              <span class="mobile-control-long" data-i18n="liquid_cover_media">Background</span>
              <span class="mobile-control-short" data-i18n="liquid_cover_media_short">BG</span>
            </button>
            <button class="lc-inspector-tab is-active" type="button" id="lc-tab-layers" data-lc-inspector-tab="layers" role="tab" aria-selected="true" aria-controls="lc-panel-layers" data-i18n-aria-label="liquid_cover_text">
              <span class="mobile-control-long" data-i18n="liquid_cover_text">Type</span>
              <span class="mobile-control-short" data-i18n="liquid_cover_text_short">Type</span>
            </button>
            <button class="lc-inspector-tab" type="button" id="lc-tab-stack" data-lc-inspector-tab="stack" role="tab" aria-selected="false" aria-controls="lc-panel-stack" data-i18n-aria-label="liquid_cover_tab_stack">
              <span class="mobile-control-long" data-i18n="liquid_cover_tab_stack">Picture</span>
              <span class="mobile-control-short" data-i18n="liquid_cover_tab_stack_short">Pic</span>
            </button>
            <button class="lc-inspector-tab" type="button" id="lc-tab-glass" data-lc-inspector-tab="glass" role="tab" aria-selected="false" aria-controls="lc-panel-glass" data-i18n-aria-label="liquid_cover_tab_glass">
              <span class="mobile-control-long" data-i18n="liquid_cover_tab_glass">Glass</span>
              <span class="mobile-control-short" data-i18n="liquid_cover_glass_short">Glass</span>
            </button>
          </div>
          <div class="lc-toolbar-aspect">
            <span data-i18n="liquid_cover_aspect">Aspect</span>
            <div class="lc-aspect" role="group" aria-label="Aspect ratio" data-i18n-aria-label="liquid_cover_aspect">
              <button type="button" data-k="16:9" aria-pressed="true">16:9</button>
              <button type="button" data-k="3:2" aria-pressed="false">3:2</button>
              <button type="button" data-k="4:3" aria-pressed="false">4:3</button>
              <button type="button" data-k="3:4" aria-pressed="false">3:4</button>
              <button type="button" data-k="1:1" aria-pressed="false">1:1</button>
            </div>
          </div>
          <button class="btn lc-toolbar-export" type="button" id="lc-tab-export" data-lc-inspector-tab="export" aria-pressed="false" aria-controls="lc-panel-export" data-i18n-aria-label="liquid_cover_tab_export">
            <span class="mobile-control-long" data-i18n="liquid_cover_tab_export">Export</span>
            <span class="mobile-control-short" data-i18n="liquid_cover_export_short">Export</span>
          </button>
        </div>`,
    paneClass: "liquid-cover-body",
    paneHtml: `
          <aside class="lc-sidebar" aria-label="Scene layers" data-i18n-aria-label="liquid_cover_scene">
            <div class="lc-sidebar-head">
              <span class="lc-panel-kicker" data-i18n="liquid_cover_scene">Scene</span>
              <strong data-i18n="liquid_cover_layers">Layers</strong>
            </div>
            <label class="lc-cover-name"><span class="visually-hidden" data-i18n="liquid_cover_name">Cover name</span>
              <input type="text" id="lc-cover-title" maxlength="80" autocomplete="off" data-i18n-placeholder="liquid_cover_name_hint" placeholder="Cover name">
            </label>
            <div class="lc-layer-list" id="lc-layer-list" aria-label="Cover layers" data-i18n-aria-label="liquid_cover_layers"></div>
            <p class="lc-selection-help" id="lc-selection-help" role="status" aria-live="polite" data-i18n="liquid_cover_selection_help">Shift-click or drag a box to select multiple layers. Drag layers to reorder.</p>
            <details class="lc-arrange-panel">
              <summary id="lc-arrange-title" data-i18n="liquid_cover_arrange">Arrange &amp; align</summary>
              <div class="lc-order-row" role="group" aria-label="Layer order" data-i18n-aria-label="liquid_cover_layer_order">
                <button class="btn" type="button" id="lc-layer-bottom" data-i18n="liquid_cover_send_bottom">Bottom</button>
                <button class="btn" type="button" id="lc-layer-down" data-i18n="liquid_cover_send_down">Down</button>
                <button class="btn" type="button" id="lc-layer-up" data-i18n="liquid_cover_bring_up">Up</button>
                <button class="btn" type="button" id="lc-layer-top" data-i18n="liquid_cover_bring_top">Top</button>
              </div>
              <div class="lc-align-grid" role="group" aria-label="Align to artboard" data-i18n-aria-label="liquid_cover_align_artboard">
                <button class="btn" type="button" id="lc-align-left" data-i18n="liquid_cover_align_left">Left</button>
                <button class="btn" type="button" id="lc-align-center" data-i18n="liquid_cover_align_center">Center</button>
                <button class="btn" type="button" id="lc-align-right" data-i18n="liquid_cover_align_right">Right</button>
                <button class="btn" type="button" id="lc-align-top" data-i18n="liquid_cover_align_top">Top</button>
                <button class="btn" type="button" id="lc-align-middle" data-i18n="liquid_cover_align_middle">Middle</button>
                <button class="btn" type="button" id="lc-align-bottom" data-i18n="liquid_cover_align_bottom">Bottom</button>
              </div>
              <div class="lc-align-grid lc-align-selection" role="group" aria-label="Align selection" data-i18n-aria-label="liquid_cover_align_selection">
                <button class="btn" type="button" data-align="left" data-i18n="liquid_cover_sel_left">Sel ⇤</button>
                <button class="btn" type="button" data-align="hcenter" data-i18n="liquid_cover_sel_hcenter">Sel ⇔</button>
                <button class="btn" type="button" data-align="right" data-i18n="liquid_cover_sel_right">Sel ⇥</button>
                <button class="btn" type="button" data-align="top" data-i18n="liquid_cover_sel_top">Sel ⤒</button>
                <button class="btn" type="button" data-align="vcenter" data-i18n="liquid_cover_sel_vcenter">Sel ⇕</button>
                <button class="btn" type="button" data-align="bottom" data-i18n="liquid_cover_sel_bottom">Sel ⤓</button>
              </div>
              <div class="lc-order-row lc-distribute-selection" role="group" aria-label="Distribute selection" data-i18n-aria-label="liquid_cover_distribute">
                <button class="btn" type="button" data-distribute="x" data-i18n="liquid_cover_distribute_h">Distribute across</button>
                <button class="btn" type="button" data-distribute="y" data-i18n="liquid_cover_distribute_v">Distribute down</button>
              </div>
            </details>
            <div class="lc-sidebar-actions">
              <button class="btn" type="button" id="lc-add-inside-text" data-i18n="liquid_cover_add_inside_text">Text in shape</button>
              <button class="btn" type="button" id="lc-duplicate-layer" data-i18n="liquid_cover_duplicate">Duplicate</button>
              <button class="btn" type="button" id="lc-del-layer" data-i18n="liquid_cover_del">Delete</button>
            </div>
            <details class="lc-picture-library">
              <summary data-i18n="liquid_cover_picture_library">Pictures &amp; adjustments</summary>
              <div class="lc-shape-tray">
                <button class="btn" type="button" id="lc-add-picture" data-i18n="liquid_cover_add_picture">Add Picture…</button>
                <button class="btn" type="button" id="lc-add-album" data-i18n="liquid_cover_add_from_album">From Picture Album…</button>
                <button class="btn" type="button" id="lc-add-adjust-bc" data-i18n="liquid_cover_adjust_brightnessContrast">Brightness / Contrast</button>
                <button class="btn" type="button" id="lc-add-adjust-hs" data-i18n="liquid_cover_adjust_hueSaturation">Hue / Saturation</button>
                <button class="btn" type="button" id="lc-add-adjust-blur" data-i18n="liquid_cover_adjust_blur">Blur</button>
              </div>
              <input type="file" id="lc-picture-file" accept="image/*" hidden>
              <div class="lc-album" id="lc-album" hidden>
                <div class="lc-order-row" id="lc-album-as" role="group" aria-label="Use as" data-i18n-aria-label="liquid_cover_album_as">
                  <button class="btn" type="button" data-as="subject" aria-pressed="true" data-i18n="liquid_cover_as_subject">As subject</button>
                  <button class="btn" type="button" data-as="background" aria-pressed="false" data-i18n="liquid_cover_as_background">As background</button>
                </div>
                <div class="lc-album-grid" id="lc-album-grid"></div>
                <p class="lc-note" id="lc-album-empty" hidden></p>
                <p class="lc-note" data-i18n="liquid_cover_album_hint">You can also drag a picture from the Picture Album onto the cover. Hold ⌥ to make it the background.</p>
              </div>
            </details>
            <details class="lc-shape-library">
              <summary data-i18n="liquid_cover_shape_library">Quick shapes</summary>
              <div class="lc-shape-tray">
                <button class="btn" type="button" id="lc-shape-circle" data-i18n="liquid_cover_shape_circle">Circle</button>
                <button class="btn" type="button" id="lc-shape-squircle" data-i18n="liquid_cover_shape_squircle">Rounded Rect</button>
                <button class="btn" type="button" id="lc-shape-capsule" data-i18n="liquid_cover_shape_capsule">Capsule</button>
              </div>
            </details>
          </aside>
          <div class="lc-stage">
            <div class="lc-stage-head">
              <span class="lc-stage-kicker" data-i18n="liquid_cover_artboard">Artboard</span>
              <output class="lc-stage-format" id="lc-stage-format">16:9 · 1280 × 720</output>
            </div>
            <div class="lc-canvas-shell">
              <canvas id="lc-canvas" class="lc-canvas" tabindex="0" role="application" aria-label="Select directly, Shift-click or box-select multiple layers, then drag to move and snap. Drag the handles to scale or rotate." data-i18n-aria-label="liquid_cover_canvas_label"></canvas>
              <div class="lc-selection-box" id="lc-selection-box">
                <button class="lc-transform-handle is-rotate" type="button" id="lc-transform-rotate" aria-label="Rotate layer" data-i18n-aria-label="liquid_cover_rotate_layer" title="Rotate layer" data-i18n-title="liquid_cover_rotate_layer">↻</button>
                <button class="lc-transform-handle is-scale" type="button" id="lc-transform-scale" aria-label="Scale layer" data-i18n-aria-label="liquid_cover_scale_layer" title="Scale layer" data-i18n-title="liquid_cover_scale_layer"></button>
              </div>
              <div class="lc-selection-marquee" id="lc-selection-marquee" aria-hidden="true"></div>
              <div class="lc-alignment-guides" id="lc-alignment-guides" aria-hidden="true">
                <span class="lc-alignment-guide is-vertical"></span>
                <span class="lc-alignment-guide is-horizontal"></span>
              </div>
            </div>
            <div class="lc-stage-foot">
              <span class="lc-stage-selection" id="lc-stage-selection">Liquid</span>
              <span class="lc-stage-hint" data-i18n="liquid_cover_stage_hint">Auto-snap · Shift multi-select · Drag handles to scale or rotate</span>
            </div>
            <button type="button" class="btn lc-stage-expand" id="lc-stage-expand" aria-label="Fullscreen preview" aria-pressed="false" data-i18n-aria-label="liquid_cover_stage_expand" title="Fullscreen preview" data-i18n-title="liquid_cover_stage_expand">⤢</button>
          </div>
          <div class="lc-panel window-frame-scroller" id="liquid-cover-app">
            <div class="lc-panel-intro">
              <span class="lc-panel-kicker" data-i18n="liquid_cover_inspector">Inspector</span>
              <strong id="lc-inspector-title" data-i18n="liquid_cover_type_properties">Type properties</strong>
              <span id="lc-inspector-hint" data-i18n="liquid_cover_type_hint">Select a layer, then change only what matters to it.</span>
            </div>

            <div class="lc-inspector-panel is-active" id="lc-panel-layers" data-lc-inspector-panel="layers" role="tabpanel" aria-labelledby="lc-tab-layers">
            <div class="lc-group lc-text-group">
              <div class="lc-group-title" data-i18n="liquid_cover_text">Text</div>
              <textarea id="lc-text" class="lc-textarea" rows="2">Liquid
Glass</textarea>
              <label class="lc-row"><span data-i18n="liquid_cover_font">Font</span>
                <div class="select-wrap"><select id="lc-font">
                  <optgroup label="Apple">
                    <option value='-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", system-ui, sans-serif' data-font-system="true">SF Pro · System</option>
                    <option value='"SF Pro Rounded", ui-rounded, -apple-system, sans-serif' data-font-family="SF Pro Rounded">SF Pro Rounded</option>
                    <option value='"SF Compact", "SF Compact Display", "SF Compact Text", -apple-system, sans-serif' data-font-family="SF Compact">SF Compact</option>
                    <option value='"SF Compact Rounded", "SF Compact", ui-rounded, -apple-system, sans-serif' data-font-family="SF Compact Rounded">SF Compact Rounded</option>
                    <option value='"SF Mono", ui-monospace, monospace' data-font-family="SF Mono">SF Mono</option>
                    <option value='"New York", "New York Small", "New York Medium", "New York Large", serif' data-font-family="New York">New York</option>
                    <option value='"Macintosh Skeletal Filled", sans-serif' data-font-bundled="true" data-font-static="true">Macintosh Skeletal Filled</option>
                  </optgroup>
                  <optgroup label="中文">
                    <option value='"PingFang SC", -apple-system, sans-serif' data-font-family="PingFang SC">苹方简体 · PingFang SC</option>
                    <option value='"PingFang TC", -apple-system, sans-serif' data-font-family="PingFang TC">蘋方繁體 · PingFang TC</option>
                    <option value='Georgia, "Songti SC", "Songti TC", STSong, "Times New Roman", serif' data-font-family="Songti SC" data-font-system="true" data-font-serif="true">宋体简体 · Georgia</option>
                    <option value='Georgia, "Songti TC", "Songti SC", STSong, "Times New Roman", serif' data-font-family="Songti TC" data-font-system="true" data-font-serif="true">宋體繁體 · Georgia</option>
                    <option value='"Smiley Sans", "PingFang SC", sans-serif' data-font-bundled="true">得意黑 · Smiley Sans</option>
                  </optgroup>
                </select></div>
              </label>
              <div class="lc-font-import-row">
                <button class="btn" type="button" id="lc-font-import" data-i18n="liquid_cover_import_font">Import Font…</button>
                <input hidden type="file" id="lc-font-file" tabindex="-1" aria-hidden="true" accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2">
                <span class="lc-font-status" id="lc-font-status" role="status" aria-live="polite" data-i18n="liquid_cover_font_import_hint">Uses installed Apple fonts · imports last for this page only</span>
                <a class="lc-font-source-link" href="https://developer.apple.com/fonts/" target="_blank" rel="noopener" data-i18n="liquid_cover_apple_fonts">Apple fonts</a>
              </div>
              <label class="lc-row"><span data-i18n="liquid_cover_size">Size</span><input type="range" id="lc-font-size" min="20" max="600" step="1" value="170"><span class="lc-val" id="lc-font-size-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_weight">Weight</span><input type="range" id="lc-font-weight" min="100" max="900" step="100" value="800"><span class="lc-val" id="lc-font-weight-v"></span></label>
              <details class="lc-object-advanced">
                <summary data-i18n="liquid_cover_more_type_controls">More type controls</summary>
                <div class="lc-layer-advanced">
                <label class="lc-row"><span data-i18n="liquid_cover_tracking">Tracking</span><input type="range" id="lc-letter-spacing" min="-10" max="40" step="1" value="0"><span class="lc-val" id="lc-letter-spacing-v"></span></label>
                <label class="lc-row"><span data-i18n="liquid_cover_rotation">Rotation</span><input type="range" id="lc-rotation" min="-180" max="180" step="1" value="0"><span class="lc-val" id="lc-rotation-v"></span></label>
                </div>
              </details>
            </div>
            </div>

            <div class="lc-inspector-panel" id="lc-panel-media" data-lc-inspector-panel="media" role="tabpanel" aria-labelledby="lc-tab-media" hidden>
            <details class="lc-media-ai">
              <summary data-i18n="liquid_cover_generate_background">Generate a background</summary>
            <div class="lc-group lc-t2i-group">
              <div class="lc-group-title" data-i18n="liquid_cover_t2i_title">Background Prompt</div>
              <div class="lc-note" data-i18n="liquid_cover_t2i_hint">Write a text-to-image prompt for the background (uses the mood box below).</div>
              <div class="lc-button-row">
                <button class="btn" type="button" id="lc-t2i-go" data-i18n="liquid_cover_t2i_go">Write Image Prompt</button>
              </div>
              <textarea id="lc-t2i-out" class="lc-textarea" rows="4" readonly hidden></textarea>
              <div class="lc-button-row">
                <button class="btn" type="button" id="lc-t2i-copy" data-i18n="liquid_cover_t2i_copy" hidden>Copy</button>
              </div>
            </div>

            </details>

            <div class="lc-group lc-bg-group">
              <div class="lc-group-title" data-i18n="liquid_cover_background">Background</div>
              <div class="lc-bg-row" id="lc-bg-row"></div>
              <div class="file-picker">
                <button class="btn file-picker-button" type="button" id="lc-bg-choose" data-i18n="liquid_cover_choose_bg">Choose Background…</button>
                <span class="file-picker-name" id="lc-bg-name" data-i18n="no_files_selected">No files selected</span>
              </div>
              <input id="lc-bg-input" class="visually-hidden" type="file" accept="image/*" />
            </div>

            <details class="lc-media-extras">
              <summary data-i18n="liquid_cover_media_extras">Motion and foreground</summary>
            <div class="lc-group lc-motion-group">
              <div class="lc-group-title" data-i18n="liquid_cover_motion">Motion Video</div>
              <div class="file-picker">
                <button class="btn file-picker-button" type="button" id="lc-motion-choose" data-i18n="liquid_cover_choose_motion">Choose Motion Video…</button>
                <button class="btn" type="button" id="lc-motion-clear" data-i18n="liquid_cover_clear" hidden>Clear</button>
                <span class="file-picker-name" id="lc-motion-name" data-i18n="no_files_selected">No files selected</span>
              </div>
              <input id="lc-motion-input" class="visually-hidden" type="file" accept="video/quicktime,video/mp4,video/*,.mov,.mp4,.m4v" />
              <p class="lc-note" data-i18n="liquid_cover_motion_note">Use the MOV/MP4 side of a Live Photo as the animated background.</p>
            </div>

            <div class="lc-group lc-fg-group">
              <div class="lc-group-title" data-i18n="liquid_cover_subject">Subject (Foreground)</div>
              <div class="file-picker">
                <button class="btn file-picker-button" type="button" id="lc-fg-choose" data-i18n="liquid_cover_choose_subject">Choose Subject…</button>
                <button class="btn" type="button" id="lc-fg-clear" data-i18n="liquid_cover_clear" hidden>Clear</button>
                <span class="file-picker-name" id="lc-fg-name" data-i18n="no_files_selected">No files selected</span>
              </div>
              <input id="lc-fg-input" class="visually-hidden" type="file" accept="image/*" />
              <label class="lc-row"><span data-i18n="liquid_cover_scale">Scale</span><input type="range" id="lc-fg-scale" min="10" max="200" step="1" value="100"><span class="lc-val" id="lc-fg-scale-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_subject_register">Align to Background</span><input type="checkbox" id="lc-fg-register" class="lc-check" checked></label>
              <label class="lc-row"><span data-i18n="liquid_cover_drag_subject">Drag Subject</span><input type="checkbox" id="lc-fg-drag" class="lc-check"></label>
              <p class="lc-note" data-i18n="liquid_cover_subject_register_note">A cut-out saved from this background photo (same size) lands exactly on it. Turn off for a subject cropped to its own edges.</p>
            </div>
            </details>
            </div>

            <div class="lc-inspector-panel" id="lc-panel-stack" data-lc-inspector-panel="stack" role="tabpanel" aria-labelledby="lc-tab-stack" hidden>
            <div class="lc-group lc-stack-group">
              <div class="lc-group-title" data-i18n="liquid_cover_layer_info">Layer</div>
              <div id="lc-stack-inspector" class="lc-stack-inspector"></div>
              <p class="lc-note" data-i18n="liquid_cover_stack_note">An adjustment changes every layer beneath it. Clip a layer to confine it to the layer below.</p>
            </div>
            <div class="lc-group lc-cutout-group">
              <div class="lc-group-title" data-i18n="liquid_cover_cutout">Cut-out</div>
              <div class="lc-button-row">
                <button class="btn" type="button" id="lc-cutout-go" data-i18n="liquid_cover_remove_background">Remove Background</button>
                <button class="btn" type="button" id="lc-cutout-clear" data-i18n="liquid_cover_remove_cutout" hidden>Restore Background</button>
                <button class="btn" type="button" id="lc-cutout-refine" aria-pressed="false" data-i18n="liquid_cover_refine_mask" hidden>Refine Cut-out</button>
              </div>
              <div class="lc-button-row" id="lc-cutout-brush" hidden>
                <button class="btn is-active" type="button" id="lc-brush-add" aria-pressed="true" data-i18n="liquid_cover_brush_add">Add</button>
                <button class="btn" type="button" id="lc-brush-subtract" aria-pressed="false" data-i18n="liquid_cover_brush_subtract">Subtract</button>
                <label class="lc-row"><span data-i18n="liquid_cover_brush_size">Brush</span><input type="range" id="lc-brush-size" min="6" max="200" step="1" value="40"><span class="lc-val" id="lc-brush-size-v"></span></label>
              </div>
              <p class="lc-note" id="lc-cutout-note"></p>
              <div class="lc-cutout-model" id="lc-cutout-model" hidden>
                <p class="lc-note" id="lc-cutout-model-note"></p>
                <div class="file-picker">
                  <button class="btn file-picker-button" type="button" id="lc-cutout-model-choose" data-i18n="liquid_cover_cutout_choose_model">Choose Model Files…</button>
                  <a class="lc-font-source-link" href="https://huggingface.co/Xenova/modnet/tree/main" target="_blank" rel="noopener" data-i18n="liquid_cover_cutout_model_page">Model page</a>
                </div>
                <input id="lc-cutout-model-file" class="visually-hidden" type="file" multiple accept=".json,.onnx" />
              </div>
            </div>
            </div>

            <div class="lc-inspector-panel" id="lc-panel-glass" data-lc-inspector-panel="glass" role="tabpanel" aria-labelledby="lc-tab-glass" hidden>
            <div class="lc-group lc-material-group">
              <div class="lc-group-title" data-i18n="liquid_cover_material">Glass Mix</div>
              <label class="lc-row"><span data-i18n="liquid_cover_material_scale">Clear / Tinted</span><input type="range" id="lc-material-mix" min="0" max="100" step="1" value="0"><span class="lc-val" id="lc-material-mix-v"></span></label>
            </div>
            <div class="lc-group lc-layer-glass-group">
              <div class="lc-group-title" data-i18n="liquid_cover_selected_layer">Selected layer</div>
              <label class="lc-row"><span data-i18n="liquid_cover_layer_solid">Solid Layer</span><input type="checkbox" id="lc-layer-solid" class="lc-check"></label>
              <label class="lc-row"><span data-i18n="liquid_cover_depth">Depth</span><input type="range" id="lc-thickness" min="0" max="100" step="any" value="20"><span class="lc-val" id="lc-thickness-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_tint">Tint</span><input type="color" id="lc-tint-color" class="lc-color" value="#ffffff"></label>
              <label class="lc-row"><span data-i18n="liquid_cover_tint_strength">Tint Strength</span><input type="range" id="lc-tint-alpha" min="0" max="100" step="any" value="0"><span class="lc-val" id="lc-tint-alpha-v"></span></label>
            </div>
            <div class="lc-group lc-presets-group">
              <div class="lc-group-title" data-i18n="liquid_cover_presets">Glass Presets</div>
              <div class="lc-preset-row" id="lc-preset-row"></div>
              <p class="lc-note" data-i18n="liquid_cover_presets_hint">Choose a proven material; the cover updates immediately.</p>
            </div>

            <div class="lc-group lc-liquid-group">
              <div class="lc-group-title" data-i18n="liquid_cover_liquid">Liquid Surface</div>
              <label class="lc-row"><span data-i18n="liquid_cover_liquid_mode">Ripples</span>
                <div class="select-wrap"><select id="lc-liquid-mode">
                  <option value="off" selected data-i18n="liquid_cover_liquid_off">Off</option>
                  <option value="glass" data-i18n="liquid_cover_liquid_glass">In the glass</option>
                  <option value="cover" data-i18n="liquid_cover_liquid_cover">Whole cover</option>
                </select></div>
              </label>
              <label class="lc-row"><span data-i18n="liquid_cover_liquid_strength">Strength</span><input type="range" id="lc-liquid-strength" min="0" max="100" step="1" value="50"><span class="lc-val" id="lc-liquid-strength-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_liquid_drop">Drop Size</span><input type="range" id="lc-liquid-drop" min="6" max="120" step="1" value="28"><span class="lc-val" id="lc-liquid-drop-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_liquid_pointer">Pointer Stirs</span><input type="checkbox" id="lc-liquid-pointer" class="lc-check" checked></label>
              <div class="lc-button-row">
                <button class="btn" type="button" id="lc-liquid-rain" data-i18n="liquid_cover_liquid_rain">Drop</button>
                <button class="btn" type="button" id="lc-liquid-freeze" aria-pressed="false" data-i18n="liquid_cover_liquid_freeze">Hold Frame</button>
                <button class="btn" type="button" id="lc-liquid-calm" data-i18n="liquid_cover_liquid_calm">Calm</button>
              </div>
              <p class="lc-note" id="lc-liquid-note" data-i18n="liquid_cover_liquid_note">Move or click over the cover to disturb it. The PNG keeps the frame on screen; Hold Frame stops the water so you can export it.</p>
            </div>

            <details class="lc-look-assistant">
              <summary data-i18n="liquid_cover_ai_director">AI art director</summary>
              <form id="lc-ask-form" class="lc-ask-bar">
                <label for="lc-ask-input" class="lc-ask-label" data-i18n="liquid_cover_ask_label">Describe a look</label>
                <div class="lc-ask-row">
                  <input id="lc-ask-input" type="text" data-i18n-placeholder="liquid_cover_ask_hint" placeholder="e.g. calm tech blue, cinematic…" />
                  <button class="btn" type="submit" id="lc-ask-go" data-i18n="liquid_cover_ask_go">Apply</button>
                </div>
                <label class="lc-row lc-ai-vision-setting"><span data-i18n="liquid_cover_ai_vision">Read background</span><input type="checkbox" id="lc-ask-vision" class="lc-check" checked></label>
              </form>
            </details>

            <details class="lc-finetune">
              <summary data-i18n="liquid_cover_finetune">Fine-tune (manual)</summary>
            <details class="lc-group lc-tune-group">
              <summary data-i18n="liquid_cover_light_group">Light</summary>
              <label class="lc-row"><span data-i18n="liquid_cover_light_angle">Light Angle</span><input type="range" id="lc-light-angle" min="-180" max="180" step="any" value="135"><span class="lc-val" id="lc-light-angle-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_light_intensity">Light Intensity</span><input type="range" id="lc-light-intensity" min="0" max="100" step="any" value="60"><span class="lc-val" id="lc-light-intensity-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_splay">Splay</span><input type="range" id="lc-splay" min="0" max="100" step="any" value="30"><span class="lc-val" id="lc-splay-v"></span></label>
            </details>

            <details class="lc-group lc-tune-group">
              <summary data-i18n="liquid_cover_optics_group">Optics</summary>
              <label class="lc-row"><span data-i18n="liquid_cover_refraction_amount">Refraction</span><input type="range" id="lc-refraction" min="0" max="100" step="any" value="50"><span class="lc-val" id="lc-refraction-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_magnification">Magnification</span><input type="range" id="lc-magnify" min="-4" max="4" step="0.01" value="1"><span class="lc-val" id="lc-magnify-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_dispersion">Spectral Split</span><input type="range" id="lc-dispersion" min="0" max="100" step="any" value="4"><span class="lc-val" id="lc-dispersion-v"></span></label>
            </details>

            <details class="lc-group lc-tune-group">
              <summary data-i18n="liquid_cover_surface_group">Surface</summary>
              <label class="lc-row"><span data-i18n="liquid_cover_bg_blur">Frost</span><input type="range" id="lc-blur-radius" min="0" max="80" step="any" value="8"><span class="lc-val" id="lc-blur-radius-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_brightness">Brightness</span><input type="range" id="lc-brightness" min="-50" max="50" step="any" value="6"><span class="lc-val" id="lc-brightness-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_saturation">Saturation</span><input type="range" id="lc-saturation" min="0" max="200" step="any" value="120"><span class="lc-val" id="lc-saturation-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_post_blur">Post Blur</span><input type="range" id="lc-post-blur" min="0" max="40" step="1" value="0"><span class="lc-val" id="lc-post-blur-v"></span></label>
            </details>

            <details class="lc-group lc-tune-group">
              <summary data-i18n="liquid_cover_merge_group">Liquid Merge</summary>
              <label class="lc-row"><span data-i18n="liquid_cover_merge">Merge Distance</span><input type="range" id="lc-merge" min="0" max="160" step="1" value="0"><span class="lc-val" id="lc-merge-v"></span></label>
              <p class="lc-note" data-i18n="liquid_cover_merge_note">Nearby glass layers flow into one piece of glass. Text placed inside a shape stays on top of it.</p>
            </details>

            <details class="lc-group lc-tune-group">
              <summary data-i18n="liquid_cover_shadow_group">Shadow</summary>
              <label class="lc-row"><span data-i18n="liquid_cover_shadow_strength">Shadow Strength</span><input type="range" id="lc-shadow-factor" min="0" max="100" step="any" value="12"><span class="lc-val" id="lc-shadow-factor-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_shadow_spread">Shadow Spread</span><input type="range" id="lc-shadow-expand" min="2" max="100" step="any" value="20"><span class="lc-val" id="lc-shadow-expand-v"></span></label>
            </details>
            </details>

            </div>

            <div class="lc-inspector-panel" id="lc-panel-export" data-lc-inspector-panel="export" role="tabpanel" aria-labelledby="lc-tab-export" hidden>
            <div class="lc-group lc-thumbnail-group">
              <div class="lc-group-title" data-i18n="liquid_cover_thumbnail_title">Small-size check</div>
              <canvas id="lc-thumbnail" class="lc-thumbnail" width="320" height="180" role="img" data-i18n-aria-label="liquid_cover_thumbnail_alt" aria-label="Current cover at thumbnail size"></canvas>
              <p class="lc-note" data-i18n="liquid_cover_thumbnail_hint">Check the promise at this size. Use solid text if glass is hard to read. This preview does not change the export.</p>
            </div>

            <div class="lc-group lc-export-group">
              <label class="lc-export-choice"><span data-i18n="liquid_cover_export_res">Export size</span>
                <div class="select-wrap"><select id="lc-export-res">
                  <option value="source" selected data-i18n="liquid_cover_res_source">Match photo</option>
                  <option value="4" data-i18n="liquid_cover_res_4x">4× preview</option>
                  <option value="2" data-i18n="liquid_cover_res_2x">2× preview</option>
                  <option value="1" data-i18n="liquid_cover_res_1x">1× preview</option>
                </select></div>
              </label>
              <p class="lc-note" id="lc-export-dim" data-i18n="liquid_cover_export_dim_note">PNG is rendered at full resolution — no downscaling.</p>
              <div class="lc-button-row">
                <button class="btn default" type="button" id="lc-export" data-i18n="liquid_cover_export">Export PNG</button>
              </div>
              <p class="lc-note" data-i18n="liquid_cover_aspect_note">Exported at the chosen aspect — never cropped.</p>
            </div>

            <div class="lc-group lc-animation-group">
              <div class="lc-group-title" data-i18n="liquid_cover_animation">Animation</div>
              <label class="lc-row"><span data-i18n="liquid_cover_motion_preset">Preset</span>
                <div class="select-wrap"><select id="lc-motion-preset">
                  <option value="none" data-i18n="liquid_cover_motion_none">None</option>
                  <option value="condense" data-i18n="liquid_cover_motion_condense">Glass Forming</option>
                  <option value="push" data-i18n="liquid_cover_motion_push">Live Push</option>
                  <option value="ripple" data-i18n="liquid_cover_motion_ripple">Ripple Settles</option>
                </select></div>
              </label>
              <label class="lc-row"><span data-i18n="liquid_cover_motion_duration">Duration</span><input type="range" id="lc-motion-duration" min="1" max="6" step="0.1" value="2"><span class="lc-val" id="lc-motion-duration-v"></span></label>
              <label class="lc-row"><span data-i18n="liquid_cover_motion_audio">Original Audio</span><input type="checkbox" id="lc-motion-audio" class="lc-check"></label>
              <div class="lc-button-row">
                <button class="btn" type="button" id="lc-motion-preview" aria-pressed="false" data-i18n="liquid_cover_preview_video">Preview Once</button>
                <button class="btn" type="button" id="lc-motion-export" data-i18n="liquid_cover_export_video">Export Video</button>
              </div>
              <p class="lc-note" data-i18n="liquid_cover_motion_export_note">Exports the current canvas as a browser-encoded video; MP4 is used when the browser supports it, otherwise WebM.</p>
            </div>
            </div>

          </div>`,
  });
}

// ------------------------------------------------------------------
// 1) Text -> exact signed distance field (Felzenszwalb EDT, tiny-sdf core)
//    The arithmetic lives in liquid-cover-sdf.js, shared with the worker.
// ------------------------------------------------------------------
let SDF!: LiquidCoverSDFApi;

let alphaToSignedDistance!: LiquidCoverSDFApi["alphaToSignedDistance"];
let smoothSDF!: LiquidCoverSDFApi["smoothSDF"];

interface RasterizeTextOptions {
  text: string;
  width: number;
  height: number;
  fontFamily?: string | undefined;
  fontWeight?: number | undefined;
  fontSize: number;
  lineHeight?: number | undefined;
  letterSpacing?: number | undefined;
  rotationDeg?: number | undefined;
}

interface RasterizeShapeOptions {
  image?: HTMLImageElement | null | undefined;
  kind?: BuiltinShapeKind | null | undefined;
  width: number;
  height: number;
  sizePx: number;
  rotationDeg?: number | undefined;
}

interface RasterizedAlpha {
  alpha: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}

function rasterizeText(opts: RasterizeTextOptions): RasterizedAlpha {
  const targetCanvas = document.createElement("canvas");
  targetCanvas.width = opts.width;
  targetCanvas.height = opts.height;
  const ctx = targetCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { alpha: new Uint8Array(opts.width * opts.height), width: opts.width, height: opts.height };
  ctx.clearRect(0, 0, opts.width, opts.height);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `${opts.fontWeight || 700} ${opts.fontSize}px ${opts.fontFamily || "sans-serif"}`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${opts.letterSpacing || 0}px`;
  const lines = String(opts.text).split("\n");
  const lh = opts.fontSize * (opts.lineHeight || 1.1);
  const startY = -(lh * lines.length) / 2 + lh / 2;
  ctx.save();
  ctx.translate(opts.width / 2, opts.height / 2);
  ctx.rotate(((opts.rotationDeg || 0) * Math.PI) / 180);
  lines.forEach((line: string, i: number) => {
    ctx.fillText(line, 0, startY + i * lh);
  });
  ctx.restore();
  const imgData = ctx.getImageData(0, 0, opts.width, opts.height).data;
  const alpha = new Uint8Array(opts.width * opts.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = imgData[i * 4 + 3] ?? 0;
  return { alpha, width: opts.width, height: opts.height };
}

function rasterizeShape(opts: RasterizeShapeOptions): RasterizedAlpha {
  const c = document.createElement("canvas");
  c.width = opts.width;
  c.height = opts.height;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { alpha: new Uint8Array(c.width * c.height), width: c.width, height: c.height };
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.save();
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(((opts.rotationDeg || 0) * Math.PI) / 180);
  if (opts.kind) {
    ctx.fillStyle = "#fff";
    traceBuiltinShape(ctx, opts.kind, opts.sizePx);
    ctx.fill();
  } else if (opts.image) {
    const iw = opts.image.naturalWidth || opts.image.width || 1;
    const ih = opts.image.naturalHeight || opts.image.height || 1;
    const s = opts.sizePx / Math.max(1, ih);
    ctx.drawImage(opts.image, (-iw * s) / 2, (-ih * s) / 2, iw * s, ih * s);
  }
  ctx.restore();
  const imgData = ctx.getImageData(0, 0, c.width, c.height).data;
  const alpha = new Uint8Array(c.width * c.height);
  let minDrawnAlpha = 255;
  for (let i = 0; i < alpha.length; i++) {
    const a = imgData[i * 4 + 3] ?? 0;
    alpha[i] = a;
    if (a > 0 && a < minDrawnAlpha) minDrawnAlpha = a;
  }
  if (!opts.kind && minDrawnAlpha >= 250) {
    // opaque rectangle — no alpha information; dark pixels are the shape,
    // with a soft luminance ramp so the EDT still sees an anti-aliased edge
    // (built-in shapes never take this path: their alpha IS the mask)
    for (let i = 0; i < alpha.length; i++) {
      if (alpha[i] === 0) continue;
      const lum =
        0.2126 * (imgData[i * 4] ?? 0) + 0.7152 * (imgData[i * 4 + 1] ?? 0) + 0.0722 * (imgData[i * 4 + 2] ?? 0);
      alpha[i] = lum <= 140 ? 255 : lum >= 200 ? 0 : Math.round(((200 - lum) / 60) * 255);
    }
  }
  return { alpha, width: c.width, height: c.height };
}

class Renderer {
  gl: WebGL2RenderingContext;
  canvas: HTMLCanvasElement;
  hdr: boolean;
  sdfLinear: boolean;
  progBg: WebGLProgram;
  progBlur: WebGLProgram;
  progMain: WebGLProgram;
  progComp: WebGLProgram;
  vao: WebGLVertexArrayObject | null;
  fboA: LiquidCoverFBO | null = null;
  fboB: LiquidCoverFBO | null = null;
  fboC: LiquidCoverFBO | null = null;
  fboD: LiquidCoverFBO | null = null;
  bgTex: WebGLTexture | null = null;
  bgAspect = 1;
  bgVideo: HTMLVideoElement | null = null;
  bgVideoFrameReady = false;
  bgVideoUploadError = false;
  pics = new Map<string, { tex: WebGLTexture; aspect: number }>();
  masks = new Map<string, WebGLTexture>(); // layer pictures and cut-out masks, by layer id
  progLayer: WebGLProgram | null = null;
  progAdjust: WebGLProgram | null = null;
  sdfTexs: Array<WebGLTexture | null> = new Array<WebGLTexture | null>(MAX_LAYERS).fill(null);
  w = 0;
  h = 0;
  // The wave field needs float render targets; without them ripples stay off.
  rippleOK: boolean;
  ripA: LiquidCoverFBO | null = null;
  ripB: LiquidCoverFBO | null = null;
  ripW = 0;
  ripH = 0;
  progRipStep: WebGLProgram | null = null;
  progRipDrop: WebGLProgram | null = null;

  constructor(targetCanvas: HTMLCanvasElement) {
    const gl = targetCanvas.getContext("webgl2", { preserveDrawingBuffer: true, premultipliedAlpha: false });
    if (!gl) throw new Error("WebGL2 not supported");
    this.gl = gl;
    this.canvas = targetCanvas;
    this.hdr = !!gl.getExtension("EXT_color_buffer_float"); // HDR float intermediate buffers
    this.sdfLinear = !!gl.getExtension("OES_texture_float_linear"); // smooth SDF sampling (no ribbed edges)
    this.progBg = program(gl, VERT, BG_FRAG);
    this.progBlur = program(gl, VERT, BLUR_FRAG);
    this.progMain = program(gl, VERT, MAIN_FRAG);
    this.progComp = program(gl, VERT, COMP_FRAG);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.rippleOK = this.hdr;
  }

  rippleSize(designW: number, designH: number): boolean {
    if (!this.rippleOK) return false;
    const gl = this.gl;
    const long = Math.max(designW, designH, 1);
    const gw = Math.max(8, Math.round((RIPPLE_GRID * designW) / long));
    const gh = Math.max(8, Math.round((RIPPLE_GRID * designH) / long));
    if (this.ripA && this.ripW === gw && this.ripH === gh) return true;
    if (!this.progRipStep) {
      this.progRipStep = program(gl, VERT, RIPPLE_STEP_FRAG);
      this.progRipDrop = program(gl, VERT, RIPPLE_DROP_FRAG);
    }
    for (const f of [this.ripA, this.ripB]) {
      if (f) {
        gl.deleteFramebuffer(f.fbo);
        gl.deleteTexture(f.tex);
      }
    }
    this.ripA = makeFBO(gl, gw, gh, true);
    this.ripB = makeFBO(gl, gw, gh, true);
    this.ripW = gw;
    this.ripH = gh;
    this.rippleReset();
    return true;
  }

  rippleReset(): void {
    if (!this.ripA || !this.ripB) return;
    const gl = this.gl;
    gl.clearColor(0, 0, 0, 0);
    for (const f of [this.ripA, this.ripB]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _ripplePass(prog: WebGLProgram, setup: (gl: WebGL2RenderingContext) => void): void {
    if (!this.ripA || !this.ripB) return;
    const gl = this.gl;
    gl.useProgram(prog);
    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, this.ripW, this.ripH);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ripB.fbo);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.ripA.tex);
    gl.uniform1i(this._u(prog, "u_state"), 0);
    setup(gl);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const a = this.ripA;
    this.ripA = this.ripB;
    this.ripB = a;
  }

  rippleDrop(x: number, y: number, radius: number, strength: number): void {
    const dropProg = this.progRipDrop;
    if (!this.ripA || !dropProg) return;
    const long = Math.max(this.ripW, this.ripH);
    this._ripplePass(dropProg, (gl: WebGL2RenderingContext) => {
      gl.uniform2f(this._u(dropProg, "u_center"), x, y);
      gl.uniform2f(this._u(dropProg, "u_scale"), this.ripW / long, this.ripH / long);
      gl.uniform1f(this._u(dropProg, "u_radius"), Math.max(radius, 1e-4));
      gl.uniform1f(this._u(dropProg, "u_strength"), strength);
    });
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
  }

  rippleStep(steps: number, damping: number): void {
    const stepProg = this.progRipStep;
    if (!this.ripA || !stepProg) return;
    for (let i = 0; i < steps; i++) {
      this._ripplePass(stepProg, (gl: WebGL2RenderingContext) => {
        gl.uniform2f(this._u(stepProg, "u_texel"), 1 / this.ripW, 1 / this.ripH);
        gl.uniform1f(this._u(stepProg, "u_damping"), damping);
      });
    }
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
  }

  _ensureFBOs(w: number, h: number): void {
    if (this.w === w && this.h === h && this.fboA) return;
    const gl = this.gl;
    for (const f of [this.fboA, this.fboB, this.fboC, this.fboD]) {
      if (f) {
        gl.deleteFramebuffer(f.fbo);
        gl.deleteTexture(f.tex);
      }
    }
    this.fboA = makeFBO(gl, w, h, this.hdr);
    this.fboB = makeFBO(gl, w, h, this.hdr);
    this.fboC = makeFBO(gl, w, h, this.hdr);
    this.fboD = null;
    this.w = w;
    this.h = h;
  }

  _ensurePostFBO(on: boolean): LiquidCoverFBO | null {
    const gl = this.gl;
    if (on && !this.fboD) this.fboD = makeFBO(gl, this.w, this.h, this.hdr);
    if (!on && this.fboD) {
      gl.deleteFramebuffer(this.fboD.fbo);
      gl.deleteTexture(this.fboD.tex);
      this.fboD = null;
    }
    return this.fboD;
  }

  setBackground(image: HTMLImageElement | HTMLCanvasElement): void {
    const gl = this.gl;
    if (this.bgTex) gl.deleteTexture(this.bgTex);
    this.bgVideo = null;
    this.bgVideoFrameReady = false;
    this.bgVideoUploadError = false;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.bgTex = tex;
    const w = ("naturalWidth" in image && image.naturalWidth) || image.width;
    const h = ("naturalHeight" in image && image.naturalHeight) || image.height;
    this.bgAspect = w / h;
  }

  setBackgroundVideo(video: HTMLVideoElement): void {
    const gl = this.gl;
    if (this.bgTex) gl.deleteTexture(this.bgTex);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([232, 238, 243, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.bgTex = tex;
    this.bgVideo = video;
    this.bgVideoFrameReady = false;
    this.bgVideoUploadError = false;
    this.bgAspect = (video.videoWidth || video.width || 1) / (video.videoHeight || video.height || 1);
    this.updateBackgroundVideoFrame();
  }

  updateBackgroundVideoFrame(): boolean {
    const gl = this.gl;
    const video = this.bgVideo;
    const minReady = (typeof HTMLMediaElement !== "undefined" && HTMLMediaElement.HAVE_CURRENT_DATA) || 2;
    if (!video || !this.bgTex || video.readyState < minReady || !video.videoWidth || !video.videoHeight) return false;
    gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    try {
      if (this.bgVideoFrameReady) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        this.bgVideoFrameReady = true;
      }
      this.bgAspect = video.videoWidth / video.videoHeight;
      this.bgVideoUploadError = false;
      return true;
    } catch {
      // A video frame can be temporarily unavailable during seek/play transitions.
      this.bgVideoUploadError = true;
      return false;
    } finally {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    }
  }

  setPicture(id: string, image: HTMLImageElement | null): void {
    const gl = this.gl;
    this.removePicture(id);
    if (!image) return;
    const tex = gl.createTexture();
    if (!tex) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.pics.set(id, { tex, aspect: (image.naturalWidth || image.width) / (image.naturalHeight || image.height) });
  }

  removePicture(id: string): void {
    const old = this.pics.get(id);
    if (old) {
      this.gl.deleteTexture(old.tex);
      this.pics.delete(id);
    }
    this.removeMask(id);
  }

  setMask(id: string, image: HTMLCanvasElement | HTMLImageElement | null): void {
    const gl = this.gl;
    this.removeMask(id);
    if (!image) return;
    const tex = gl.createTexture();
    if (!tex) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.masks.set(id, tex);
  }

  removeMask(id: string): void {
    const old = this.masks.get(id);
    if (old) {
      this.gl.deleteTexture(old);
      this.masks.delete(id);
    }
  }

  hasPicture(id: string): boolean {
    return this.pics.has(id);
  }

  setLayerSDF(i: number, sdf: Float32Array, w: number, h: number): void {
    const gl = this.gl;
    const prev = this.sdfTexs[i];
    if (prev) gl.deleteTexture(prev);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, sdf);
    // Linear filtering makes the distance field continuous between texels, so the
    // surface normal rotates smoothly along a curved edge instead of snapping to a
    // few angles (the ribbed/corrugated edge artifact). Falls back to NEAREST only
    // where float-linear is unsupported.
    const sdfFilter = this.sdfLinear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, sdfFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, sdfFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.sdfTexs[i] = tex;
  }

  removeLayer(i: number): void {
    const gl = this.gl;
    const prev = this.sdfTexs[i];
    if (prev) gl.deleteTexture(prev);
    this.sdfTexs.splice(i, 1);
    this.sdfTexs.push(null);
  }

  _u(p: WebGLProgram, n: string): WebGLUniformLocation | null {
    return this.gl.getUniformLocation(p, n);
  }

  _bindLayers(
    p: WebGLProgram,
    count: number,
    base: number,
    meta: { offsets: Float32Array; layerModes: Int32Array; mergeGroups: Int32Array; mergeK: number },
  ): void {
    const gl = this.gl;
    const fb = this.sdfTexs[0] ?? null;
    const units: number[] = [];
    for (let i = 0; i < MAX_LAYERS; i++) {
      gl.activeTexture(gl.TEXTURE0 + base + i);
      gl.bindTexture(gl.TEXTURE_2D, this.sdfTexs[i] || fb);
      units.push(base + i);
    }
    gl.uniform1iv(this._u(p, "u_sdf"), units);
    gl.uniform1i(this._u(p, "u_layerCount"), count);
    gl.uniform2fv(this._u(p, "u_sdfOffset"), meta.offsets);
    gl.uniform1iv(this._u(p, "u_layerMode"), meta.layerModes);
    gl.uniform1iv(this._u(p, "u_mergeGroup"), meta.mergeGroups);
    gl.uniform1f(this._u(p, "u_mergeK"), meta.mergeK);
  }

  _bindLiquid(p: WebGLProgram, unit: number, params: CoverRenderParams): void {
    const gl = this.gl;
    const mode = this.ripA ? (params.liquidMode ?? 0) | 0 : 0;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, mode && this.ripA ? this.ripA.tex : this.bgTex);
    gl.uniform1i(this._u(p, "u_ripple"), unit);
    gl.uniform1i(this._u(p, "u_liquidMode"), mode);
    gl.uniform1f(this._u(p, "u_ripGain"), params.liquidGain || 0);
    gl.uniform2f(this._u(p, "u_ripTexel"), 1 / Math.max(this.ripW, 1), 1 / Math.max(this.ripH, 1));
    gl.uniform1f(this._u(p, "u_waterDepth"), params.waterDepth || 0);
  }

  _layerPrograms(): void {
    if (!this.progLayer) {
      this.progLayer = program(this.gl, VERT, LAYER_FRAG);
      this.progAdjust = program(this.gl, VERT, ADJUST_FRAG);
    }
  }

  _pictureFor(id: string, params: CoverRenderParams): { tex: WebGLTexture; aspect: number } | null {
    if (id === params.bgLayerId) return this.bgTex ? { tex: this.bgTex, aspect: this.bgAspect } : null;
    return this.pics.get(id) || null;
  }

  _bindPlacement(p: WebGLProgram, prefix: string, placement: CoverPlacement, aspect: number): void {
    const gl = this.gl;
    const names = prefix
      ? { mode: "u_cMode", aspect: "u_cAspect", pos: "u_cPos", scale: "u_cScale", rot: "u_cRot" }
      : { mode: "u_mode", aspect: "u_aspect", pos: "u_pos", scale: "u_scale", rot: "u_rot" };
    gl.uniform1i(this._u(p, names.mode), PLACE_INDEX[placement.mode] || 0);
    gl.uniform1f(this._u(p, names.aspect), aspect || 1);
    gl.uniform2f(this._u(p, names.pos), placement.x, placement.y);
    gl.uniform1f(this._u(p, names.scale), placement.scale);
    gl.uniform1f(this._u(p, names.rot), ((placement.rotation || 0) * Math.PI) / 180);
  }

  _bindBackdropRef(p: WebGLProgram, params: CoverRenderParams): void {
    const gl = this.gl;
    gl.uniform2f(this._u(p, "u_resolution"), this.w, this.h);
    gl.uniform1f(this._u(p, "u_dpr"), params.dpr || 1);
    gl.uniform2f(this._u(p, "u_lightDir"), Math.cos(params.lightAngle || 0), Math.sin(params.lightAngle || 0));
    gl.uniform1f(this._u(p, "u_bgAspect"), this.bgAspect);
    gl.uniform1f(this._u(p, "u_bgZoom"), params.bgZoom || 1);
    gl.uniform2f(this._u(p, "u_bgPan"), params.bgPan?.[0] || 0, params.bgPan?.[1] || 0);
  }

  _bindClip(p: WebGLProgram, step: CoverCompositingStep, params: CoverRenderParams): void {
    const gl = this.gl;
    const clip = step.clipTo;
    const base = clip ? this._pictureFor(clip.id, params) : null;
    gl.uniform1i(this._u(p, "u_hasClip"), base ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0 + 3);
    gl.bindTexture(gl.TEXTURE_2D, base ? base.tex : this.bgTex);
    gl.uniform1i(this._u(p, "u_clipSrc"), 3);
    const clipMask = clip?.hasMask ? (this.masks.get(clip.id) ?? null) : null;
    gl.uniform1i(this._u(p, "u_clipHasMask"), clipMask ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0 + 4);
    gl.bindTexture(gl.TEXTURE_2D, clipMask || this.bgTex);
    gl.uniform1i(this._u(p, "u_clipMask"), 4);
    if (base && clip) this._bindPlacement(p, "c", clip.placement, base.aspect);
    else this._bindPlacement(p, "c", { mode: "cover", x: 0.5, y: 0.5, scale: 1, rotation: 0 }, 1);
  }

  _blurPass(
    srcTex: WebGLTexture,
    dstFbo: WebGLFramebuffer,
    dir: readonly [number, number],
    weights: readonly number[],
  ): void {
    const gl = this.gl;
    const radius = weights.length - 1;
    gl.useProgram(this.progBlur);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(this._u(this.progBlur, "u_tex"), 0);
    gl.uniform2f(this._u(this.progBlur, "u_resolution"), this.w, this.h);
    gl.uniform2f(this._u(this.progBlur, "u_dir"), dir[0], dir[1]);
    gl.uniform1i(this._u(this.progBlur, "u_radius"), radius);
    gl.uniform1fv(this._u(this.progBlur, "u_weights"), weights);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  _liveSteps(steps: CoverCompositingStep[] | undefined, params: CoverRenderParams): CoverCompositingStep[] {
    return (steps || []).filter((step) => step.op === "adjust" || this._pictureFor(step.id, params));
  }

  _runSteps(
    steps: CoverCompositingStep[],
    acc: LiquidCoverFBO,
    free: LiquidCoverFBO[],
    toScreen: boolean,
    params: CoverRenderParams,
  ): LiquidCoverFBO | null {
    const gl = this.gl;
    this._layerPrograms();
    const live = this._liveSteps(steps, params);
    live.forEach((step, index) => {
      const last = index === live.length - 1;
      const toCanvas = last && toScreen;
      gl.viewport(0, 0, this.w, this.h);
      if (step.op === "picture") {
        const pic = this._pictureFor(step.id, params);
        const p = this.progLayer;
        if (!pic || !p) return;
        const dst = toCanvas ? null : (free.pop() ?? null);
        gl.useProgram(p);
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, acc.tex);
        gl.uniform1i(this._u(p, "u_dst"), 0);
        gl.activeTexture(gl.TEXTURE0 + 1);
        gl.bindTexture(gl.TEXTURE_2D, pic.tex);
        gl.uniform1i(this._u(p, "u_src"), 1);
        const mask = step.hasMask ? (this.masks.get(step.id) ?? null) : null;
        gl.uniform1i(this._u(p, "u_hasMask"), mask ? 1 : 0);
        gl.activeTexture(gl.TEXTURE0 + 2);
        gl.bindTexture(gl.TEXTURE_2D, mask || this.bgTex);
        gl.uniform1i(this._u(p, "u_mask"), 2);
        gl.uniform1i(this._u(p, "u_blend"), BLEND_INDEX[step.blend] || 0);
        gl.uniform1f(this._u(p, "u_opacity"), step.opacity);
        gl.uniform1i(this._u(p, "u_water"), step.water ? 1 : 0);
        this._bindPlacement(p, "", step.placement, pic.aspect);
        this._bindClip(p, step, params);
        this._bindBackdropRef(p, params);
        this._bindLiquid(p, 5, params);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (dst) {
          free.push(acc);
          acc = dst;
        }
        return;
      }
      // adjustment
      const p = this.progAdjust;
      if (!p) return;
      const adjust = step.adjust;
      let blurred = acc;
      let spare: LiquidCoverFBO | null = null;
      if (adjust.type === "blur") {
        const radius = Math.max(1, Math.min(96, Math.round((adjust.radius ?? 0) * (params.blurScale || 1))));
        const weights = gaussianWeights(radius);
        const s1 = free.pop();
        const s2 = free.pop();
        if (!s1 || !s2) return;
        this._blurPass(acc.tex, s1.fbo, [0, 1], weights);
        this._blurPass(s1.tex, s2.fbo, [1, 0], weights);
        blurred = s2;
        spare = s1;
      }
      const dst = toCanvas ? null : (spare ?? free.pop() ?? null);
      gl.useProgram(p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, acc.tex);
      gl.uniform1i(this._u(p, "u_dst"), 0);
      gl.activeTexture(gl.TEXTURE0 + 1);
      gl.bindTexture(gl.TEXTURE_2D, blurred.tex);
      gl.uniform1i(this._u(p, "u_blur"), 1);
      gl.uniform1i(this._u(p, "u_type"), ADJUST_INDEX[adjust.type] || 0);
      gl.uniform4f(
        this._u(p, "u_params"),
        adjust.type === "hueSaturation"
          ? (adjust.hue ?? 0)
          : adjust.type === "brightnessContrast"
            ? (adjust.brightness || 0) / 100
            : 0,
        adjust.type === "hueSaturation"
          ? (adjust.saturation || 0) / 100
          : adjust.type === "brightnessContrast"
            ? (adjust.contrast || 0) / 100
            : 0,
        adjust.type === "hueSaturation" ? (adjust.lightness || 0) / 100 : 0,
        0,
      );
      gl.uniform1f(this._u(p, "u_opacity"), step.opacity);
      this._bindClip(p, step, params);
      this._bindBackdropRef(p, params);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (adjust.type === "blur") {
        // s2 (the blurred copy) and the old accumulator are free again.
        free.push(blurred);
        if (dst) {
          free.push(acc);
          acc = dst;
        } else {
          free.push(acc);
        }
      } else if (dst) {
        free.push(acc);
        acc = dst;
      }
    });
    return toScreen && live.length ? null : acc;
  }

  render(params: CoverRenderParams): void {
    const gl = this.gl;
    const w = this.canvas.width,
      h = this.canvas.height,
      dpr = params.dpr || 1;
    this._ensureFBOs(w, h);
    if (!this.bgTex || !this.sdfTexs[0] || !this.fboA || !this.fboB || !this.fboC) return;
    this.updateBackgroundVideoFrame();
    const count = Math.max(1, Math.min(MAX_LAYERS, params.layerCount || 1));
    const offsets = new Float32Array(MAX_LAYERS * 2);
    const tints = new Float32Array(MAX_LAYERS * 4);
    const thick = new Float32Array(MAX_LAYERS).fill(20);
    const layerModes = new Int32Array(MAX_LAYERS);
    const mergeGroups = new Int32Array(MAX_LAYERS).fill(-1);
    const centers = new Float32Array(MAX_LAYERS * 2).fill(0.5);
    for (let i = 0; i < count; i++) {
      const offset = params.offsets[i];
      if (offset) {
        offsets[i * 2] = offset[0];
        offsets[i * 2 + 1] = offset[1];
      }
      const t = params.tints[i];
      if (t) {
        tints[i * 4] = t[0];
        tints[i * 4 + 1] = t[1];
        tints[i * 4 + 2] = t[2];
        tints[i * 4 + 3] = t[3];
      }
      thick[i] = params.thicknesses[i] ?? 20;
      layerModes[i] = params.layerModes?.[i] ? 1 : 0;
      const mg = params.mergeGroups?.[i];
      if (mg != null) mergeGroups[i] = mg;
      const c = params.centers?.[i];
      if (c) {
        centers[i * 2] = c[0];
        centers[i * 2 + 1] = c[1];
      }
    }
    // merge distance is in design px; the SDF textures are in raster px
    const mergeK = Math.max(0, params.mergeK || 0) * dpr;
    if (!(mergeK > 0)) mergeGroups.fill(-1);
    const meta = { offsets, layerModes, mergeGroups, mergeK };
    const postWeights = params.postBlurWeights && params.postBlurWeights.length > 1 ? params.postBlurWeights : null;
    const postFbo = this._ensurePostFBO(!!postWeights);
    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, w, h);

    // The backdrop: every stack layer under the glass, drawn by the plan. The
    // common cover (one plain background photo) keeps its original single pass.
    const plan = params.plan || { backdrop: [], foreground: [] };
    const backdropSteps = this._liveSteps(plan.backdrop, params);
    const firstBackdrop = backdropSteps[0];
    const plainBackdrop =
      !params.plan ||
      (backdropSteps.length === 1 &&
        firstBackdrop?.op === "picture" &&
        firstBackdrop.id === params.bgLayerId &&
        firstBackdrop.blend === "normal" &&
        firstBackdrop.opacity >= 1 &&
        !firstBackdrop.hasMask &&
        !firstBackdrop.clipTo);
    if (plainBackdrop) {
      gl.useProgram(this.progBg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
      gl.uniform1i(this._u(this.progBg, "u_image"), 0);
      gl.uniform2f(this._u(this.progBg, "u_resolution"), w, h);
      gl.uniform1f(this._u(this.progBg, "u_imageAspect"), this.bgAspect);
      gl.uniform1f(this._u(this.progBg, "u_bgZoom"), params.bgZoom || 1);
      gl.uniform2f(this._u(this.progBg, "u_bgPan"), params.bgPan?.[0] || 0, params.bgPan?.[1] || 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA.fbo);
      gl.clearColor(NEUTRAL_BASE[0], NEUTRAL_BASE[1], NEUTRAL_BASE[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const acc = backdropSteps.length
        ? this._runSteps(backdropSteps, this.fboA, [this.fboB, this.fboC], false, params)
        : this.fboA;
      if (acc && acc !== this.fboA) {
        const rest = [this.fboA, this.fboB, this.fboC].filter((f) => f !== acc);
        if (rest[0] && rest[1]) {
          this.fboA = acc;
          this.fboB = rest[0];
          this.fboC = rest[1];
        }
      }
    }
    const foregroundSteps = this._liveSteps(plan.foreground, params);
    const hasForeground = foregroundSteps.length > 0;

    const drawBlur = (
      srcTex: WebGLTexture,
      dstFbo: WebGLFramebuffer,
      dir: readonly [number, number],
      weights: readonly number[],
    ): void => {
      const radius = weights.length - 1;
      gl.useProgram(this.progBlur);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.uniform1i(this._u(this.progBlur, "u_tex"), 0);
      gl.uniform2f(this._u(this.progBlur, "u_resolution"), w, h);
      gl.uniform2f(this._u(this.progBlur, "u_dir"), dir[0], dir[1]);
      gl.uniform1i(this._u(this.progBlur, "u_radius"), radius);
      gl.uniform1fv(this._u(this.progBlur, "u_weights"), weights);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    drawBlur(this.fboA.tex, this.fboB.fbo, [0, 1], params.blurWeights);
    drawBlur(this.fboB.tex, this.fboC.fbo, [1, 0], params.blurWeights);

    gl.useProgram(this.progMain);
    // Over-the-glass layers need the finished glass in a buffer of its own;
    // B is free once the frost blur has been taken from it.
    gl.bindFramebuffer(gl.FRAMEBUFFER, postWeights && postFbo ? postFbo.fbo : hasForeground ? this.fboB.fbo : null);
    this._bindLayers(this.progMain, count, 0, meta);
    const bgUnit = MAX_LAYERS;
    const blurUnit = MAX_LAYERS + 1;
    gl.activeTexture(gl.TEXTURE0 + bgUnit);
    gl.bindTexture(gl.TEXTURE_2D, this.fboA.tex);
    gl.uniform1i(this._u(this.progMain, "u_bg"), bgUnit);
    gl.activeTexture(gl.TEXTURE0 + blurUnit);
    gl.bindTexture(gl.TEXTURE_2D, this.fboC.tex);
    gl.uniform1i(this._u(this.progMain, "u_blurredBg"), blurUnit);
    gl.uniform2fv(this._u(this.progMain, "u_layerCenter"), centers);
    gl.uniform1f(this._u(this.progMain, "u_magnify"), params.magnify == null ? 1 : params.magnify);
    gl.uniform2f(this._u(this.progMain, "u_resolution"), w, h);
    gl.uniform1f(this._u(this.progMain, "u_dpr"), dpr);
    gl.uniform1fv(this._u(this.progMain, "u_refThickness"), thick);
    gl.uniform1f(this._u(this.progMain, "u_refraction"), params.refraction);
    gl.uniform1f(this._u(this.progMain, "u_refDispersion"), params.refDispersion);
    gl.uniform2f(this._u(this.progMain, "u_lightDir"), Math.cos(params.lightAngle), Math.sin(params.lightAngle));
    gl.uniform1f(this._u(this.progMain, "u_lightIntensity"), params.lightIntensity);
    gl.uniform1f(this._u(this.progMain, "u_splay"), params.splay);
    gl.uniform1f(this._u(this.progMain, "u_brightness"), params.brightness);
    gl.uniform1f(this._u(this.progMain, "u_saturationFactor"), params.saturationFactor);
    gl.uniform1f(this._u(this.progMain, "u_bodyFactor"), params.bodyFactor || 0);
    gl.uniform1f(this._u(this.progMain, "u_shadowExpand"), params.shadowExpand);
    gl.uniform1f(this._u(this.progMain, "u_shadowFactor"), params.shadowFactor);
    gl.uniform2f(this._u(this.progMain, "u_shadowOffset"), params.shadowOffset[0], params.shadowOffset[1]);
    gl.uniform4fv(this._u(this.progMain, "u_tint"), tints);
    this._bindLiquid(this.progMain, MAX_LAYERS + 3, params);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (postWeights && postFbo) {
      // A (the backdrop) is free once the main pass has read it: D → B → A.
      drawBlur(postFbo.tex, this.fboB.fbo, [0, 1], postWeights);
      drawBlur(this.fboB.tex, this.fboA.fbo, [1, 0], postWeights);
      gl.useProgram(this.progComp);
      gl.bindFramebuffer(gl.FRAMEBUFFER, hasForeground ? this.fboC.fbo : null);
      this._bindLayers(this.progComp, count, 0, meta);
      gl.activeTexture(gl.TEXTURE0 + bgUnit);
      gl.bindTexture(gl.TEXTURE_2D, postFbo.tex);
      gl.uniform1i(this._u(this.progComp, "u_sharp"), bgUnit);
      gl.activeTexture(gl.TEXTURE0 + blurUnit);
      gl.bindTexture(gl.TEXTURE_2D, this.fboA.tex);
      gl.uniform1i(this._u(this.progComp, "u_soft"), blurUnit);
      gl.uniform2f(this._u(this.progComp, "u_resolution"), w, h);
      gl.uniform1f(this._u(this.progComp, "u_dpr"), dpr);
      gl.uniform2f(this._u(this.progComp, "u_lightDir"), Math.cos(params.lightAngle), Math.sin(params.lightAngle));
      this._bindLiquid(this.progComp, MAX_LAYERS + 3, params);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (hasForeground) {
      // Over the finished glass: pictures and adjustments above it. The last
      // step goes straight to the canvas.
      const glassBuffer = postWeights ? this.fboC : this.fboB;
      const free = [this.fboA, postWeights ? this.fboB : this.fboC];
      if (postWeights && postFbo) free.push(postFbo);
      this._runSteps(
        foregroundSteps.map((step) => ({ ...step, ...(step.op === "picture" ? { water: true } : {}) })),
        glassBuffer,
        free,
        true,
        params,
      );
    }
    gl.bindVertexArray(null);
  }
}

// Multiplier applied to the whole render for high-resolution export. 1 during
// preview; raised on export so font/SDF/blur/thickness all scale together and
// the look is identical, just at full pixel resolution.
let renderScale = 1;

function currentDPR(): number {
  return DPR * renderScale;
}

let renderer: Renderer | null = null;

let inited = false;

let EXPORT_W = 1280,
  EXPORT_H = 720;

const layers: GlassLayer[] = [];

let sel = 0;

const selectedLayerIds = new Set<string>();

const glassFx: { bodyFactor: number } = { bodyFactor: 0 };

let dragFgMode = false;

// "Drag Subject": a canvas drag moves the picture layer, not glass

// The picture stack (see liquid-cover-model.js): every picture and
// adjustment layer, bottom first, with the glass band sitting after the first
// `picSlot` of them. Pixels live in `picMedia`, never in the layer records:
// a layer is plain data, so a snapshot, a saved document and a variant can
// all copy it freely. picMedia outlives a deleted layer, so undo can bring
// the picture back.
let COVER_MODEL!: CoverModelApi;

const picStack: CoverStackLayer[] = [];

let picSlot = 1;

const picMedia = new Map<string, PictureMediaEntry>();

// layer id -> { image, file, mask, maskRev, maskDirty }
const selectedStackIds = new Set<string>();

let selStack = "";

// the primary selected stack layer
let nextPicId = 1;

const bgState: CoverBgState = { kind: "builtin", url: "", assetId: "" };

const localBackgrounds = new Map<string, LocalBackgroundEntry>();

// a chosen photo not yet in the picture store

const variants: Record<string, CoverVariant> = {};

// canvas arrangements of this one cover, by size key
let variantKey = "16:9";

const cover: CoverMetaState = { id: "", fileId: "", title: "", dirty: false };

let activeBg = 0;

let rafPending = false;

let canvas!: HTMLCanvasElement;

let lastBgSource: CoverImageSource | null = null;

// Image or canvas of the current background (for vision)

let lastStillBgSource: HTMLImageElement | HTMLCanvasElement | null = null;

let activePresetKey = "clear";

let motionVideo: CaptureableVideoElement | null = null;

let motionVideoUrl = "";

let motionFrameId = 0;

let motionPreviewStart = 0;

let motionPreviewActive = false;

let motionPreviewDue = 0;

let motionExporting = false;

let motionExportProgress = 0;

let nextLayerId = 1;

let historyRestoring = false;

const $ = <T extends HTMLElement = HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const $input = (id: string): HTMLInputElement | null => $(id);
const $select = (id: string): HTMLSelectElement | null => $(id);
const $textarea = (id: string): HTMLTextAreaElement | null => $(id);
const $button = (id: string): HTMLButtonElement | null => $(id);
const $canvas = (id: string): HTMLCanvasElement | null => $(id);

/**
 * A required element: the markup shipped by `installLiquidCoverWindow` owns
 * every id this file dereferences directly. A miss is the same broken window
 * the original bare dereference reported, just with a readable message — the
 * guard exists so the type honestly says "this element is there".
 */
function $req<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`liquid-cover: missing #${id}`);
  return el as T;
}

function $control(id: string): CoverControlElement | null {
  const el = document.getElementById(id);
  if (!el) return null;
  const tag = el.tagName?.toUpperCase();
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return el as CoverControlElement;
  return null;
}

function isCheckboxControl(el: CoverControlElement): el is HTMLInputElement {
  return el.type === "checkbox";
}

// A control's value as a number. A missing element reads NaN, exactly like the
// original `+($(id) && $(id).value)`: callers pass their own fallback.
function controlNumber(id: string): number {
  return Number($control(id)?.value);
}

function eventTargetElement(target: EventTarget | null): HTMLElement | null {
  if (!target || typeof target !== "object") return null;
  if (typeof HTMLElement !== "undefined" && target instanceof HTMLElement) return target;
  return "tagName" in target && "closest" in target ? (target as HTMLElement) : null;
}

function eventTargetInput(target: EventTarget | null): HTMLInputElement | null {
  const el = eventTargetElement(target);
  return el && el.tagName.toUpperCase() === "INPUT" ? (el as HTMLInputElement) : null;
}

function isSolidLayer(L: GlassLayer | null | undefined): boolean {
  return !!L && L.renderMode === "solid";
}

function layerColor(L: GlassLayer): string {
  return isSolidLayer(L) ? L.solidColor || "#ffffff" : L.tintColor;
}

function setBusy(control: HTMLElement | null, busy: boolean, label?: string): void {
  if (typeof setControlLoading === "function") {
    setControlLoading(control, busy, label);
    return;
  }
  if (!control) return;
  if ("disabled" in control) (control as HTMLButtonElement).disabled = !!busy;
  control.toggleAttribute("aria-busy", !!busy);
}

let fontProbeCanvas: HTMLCanvasElement | null = null;

function systemFontAvailable(family: string | undefined): boolean {
  if (!family) return true;
  fontProbeCanvas ||= document.createElement("canvas");
  const ctx = fontProbeCanvas.getContext("2d");
  if (!ctx) return true;
  const sample = "mmmmmmmmmmWWWWWiiiil";
  return ["monospace", "serif", "sans-serif"].some((fallback: string) => {
    ctx.font = `72px ${fallback}`;
    const baseWidth = ctx.measureText(sample).width;
    const safeFamily = String(family).replace(/["\\]/g, "");
    ctx.font = `72px "${safeFamily}", ${fallback}`;
    return Math.abs(ctx.measureText(sample).width - baseWidth) > 0.1;
  });
}

function prepareFontOptions(): void {
  const select = $select("lc-font");
  if (!select) return;
  select.querySelectorAll<HTMLOptionElement>("option[data-font-family]").forEach((option) => {
    const available = option.dataset.fontSystem === "true" || systemFontAvailable(option.dataset.fontFamily);
    option.dataset.fontAvailable = available ? "true" : "false";
    option.dataset.baseLabel ||= option.textContent ?? "";
    option.textContent =
      option.dataset.baseLabel +
      (available ? "" : ` · ${tr("liquid_cover_font_not_installed_short", "Not installed")}`);
  });
  select
    .querySelectorAll<HTMLOptionElement>("option[data-font-system], option[data-font-bundled]")
    .forEach((option) => {
      option.dataset.fontAvailable = "true";
    });
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
}

function applyFontSelection(): boolean {
  const select = $select("lc-font");
  const L = layers[sel];
  if (!select || !L) return false;
  if (L.locked) {
    select.value = L.font;
    return false;
  }
  const option = select.options[select.selectedIndex];
  if (option?.dataset.fontAvailable === "false") {
    select.value = L.font;
    setFontStatus(
      "liquid_cover_font_not_installed",
      "This font is not installed. Install it from Apple Fonts or import a font file.",
    );
    if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
    return false;
  }
  if (L.font !== select.value || (option?.dataset.fontStatic === "true" && L.fontWeight !== 400))
    runHistoryAction("liquid_cover_edit_action", "Edit layer", () => {
      L.font = select.value;
      if (option?.dataset.fontStatic === "true") {
        L.fontWeight = 400;
        const weightInput = $input("lc-font-weight");
        if (weightInput) weightInput.value = "400";
      } else if (option?.dataset.fontSerif === "true") {
        L.fontWeight = 600;
      }
    });
  syncValueLabels();
  if (option?.dataset.fontStatic === "true") {
    document.fonts
      ?.load('400 72px "Macintosh Skeletal Filled"')
      .then(() => {
        if (layers.some((layer) => String(layer.font).includes("Macintosh Skeletal Filled"))) {
          rebuildAllSDF();
          scheduleRender();
        }
      })
      .catch(() => {});
  }
  setFontStatus("liquid_cover_font_active", "Using {0}.", option?.dataset.baseLabel || option?.textContent || "");
  return true;
}

function fontFamilyFromFileName(name: string | undefined): string {
  return String(name || "")
    .replace(/\.(?:ttf|otf|woff2?|ttc)$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/["'\\<>;{}]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function importedFontStack(family: string): string {
  return `"${String(family).replace(/["\\]/g, "")}", ${FONT_DEFAULT}`;
}

function setFontStatus(key: string, fallback: string, ...args: unknown[]): void {
  const status = $("lc-font-status");
  if (!status) return;
  status.removeAttribute("data-i18n");
  status.textContent = tr(key, fallback, ...args);
}

async function importFontFile(file: File | undefined): Promise<void> {
  const button = $button("lc-font-import");
  const input = $input("lc-font-file");
  const targetLayer = layers[sel];
  if (!file || !targetLayer) return;
  if (!/\.(?:ttf|otf|woff2?)$/i.test(file.name || "") || typeof FontFace !== "function") {
    setFontStatus("liquid_cover_font_import_error", "This font file could not be used.");
    if (input) input.value = "";
    return;
  }
  if (file.size > MAX_FONT_FILE_BYTES) {
    setFontStatus("liquid_cover_font_import_large", "Choose a font file smaller than 20 MB.");
    if (input) input.value = "";
    return;
  }
  const family = fontFamilyFromFileName(file.name) || "Imported Font";
  setBusy(button, true, tr("liquid_cover_font_importing", "Loading font…"));
  setFontStatus("liquid_cover_font_importing", "Loading font…");
  try {
    const face = new FontFace(family, await file.arrayBuffer());
    await face.load();
    document.fonts.add(face);
    const stack = importedFontStack(family);
    const select = $select("lc-font");
    if (select) {
      let option = [...select.options].find((item) => item.value === stack);
      if (!option) {
        option = document.createElement("option");
        option.value = stack;
        option.textContent = family;
        option.dataset.importedFont = "true";
        select.appendChild(option);
      }
      const targetIndex = layers.indexOf(targetLayer);
      if (targetIndex >= 0) {
        targetLayer.font = stack;
        selectOnly(targetIndex);
        select.value = stack;
        rebuildLayerSDF(targetIndex);
        loadLayerIntoPanel();
        scheduleRender();
      }
    }
    setFontStatus("liquid_cover_font_imported", `${family} imported and applied.`, family);
  } catch {
    setFontStatus("liquid_cover_font_import_error", "This font file could not be used.");
  } finally {
    setBusy(button, false);
    if (input) input.value = "";
  }
}

function wireFontControls(): void {
  const button = $button("lc-font-import");
  const input = $input("lc-font-file");
  prepareFontOptions();
  document.fonts
    ?.load('72px "Smiley Sans"')
    .then(() => {
      if (layers.some((L) => String(L.font).includes("Smiley Sans"))) {
        rebuildAllSDF();
        scheduleRender();
      }
    })
    .catch(() => {});
  if (!button || !input) return;
  button.addEventListener("click", () => input.click());
  input.addEventListener("change", () => importFontFile(input.files?.[0]));
}

function makeLayer(over?: Partial<GlassLayer>): GlassLayer {
  // The tool is CALLED Cover Glass: a fresh layer must show glass, or the
  // first open shows no glass anywhere. Solid (the 9to5Mac/B站 readable
  // title) is one checkbox away and is what the ninefive guard protects.
  return Object.assign(
    {
      id: `lc-layer-${nextLayerId++}`,
      parentId: null,
      name: "",
      text: "Liquid\nGlass",
      font: FONT_DEFAULT,
      shape: null,
      shapeKind: null,
      fontSize: 170,
      fontWeight: 800,
      letterSpacing: 0,
      rotation: 0,
      cx: 0.5,
      cy: 0.5,
      renderMode: "glass" as LayerRenderMode,
      solidColor: "#ffffff",
      refThickness: 20,
      tintColor: "#ffffff",
      tintAlpha: 0,
      hidden: false,
      locked: false,
    },
    over || {},
  );
}

// Quiet flat gradient shown only until the first photo decodes (or if one is
// missing) so the canvas is never blank. Not a fake "photo" — the old
// procedural scenes looked cheap and were removed.
function neutralBg() {
  const c = document.createElement("canvas");
  c.width = 1280;
  c.height = 720;
  const x = c.getContext("2d") as CanvasRenderingContext2D;
  const g = x.createLinearGradient(0, 0, 0, 720);
  g.addColorStop(0, "#e8edf3");
  g.addColorStop(1, "#cfd8e3");
  x.fillStyle = g;
  x.fillRect(0, 0, 1280, 720);
  return c;
}

let currentBgUrl: string | null = null;

function setBgFromUrl(url: string): void {
  clearMotionVideo(false);
  currentBgUrl = url;
  bgState.kind = "builtin";
  bgState.url = url;
  bgState.assetId = "";
  const img = new Image();
  img.onload = () => {
    if (currentBgUrl === url) {
      setBg(img);
    }
  };
  img.onerror = () => {
    if (currentBgUrl === url && (!renderer || !renderer.bgTex)) {
      setBg(neutralBg());
    }
  };
  img.src = url;
}

function recipeByKey(k: string | null | undefined): CoverPreset | null {
  return PRESETS.find((r) => r.key === String(k).toLowerCase()) || null;
}

function recipeLabel(k: string): string {
  return (typeof deskT === "function" && tr("liquid_cover_preset_" + k)) || k;
}

function recipeSummary(k: string): string {
  return tr("liquid_cover_preset_" + k + "_summary", "");
}

function lerp(a: number, b: number, x: number): number {
  return a + (b - a) * x;
}

function mixHex(a: string, b: string, x: number): string {
  const ar = hexToRgb(a),
    br = hexToRgb(b);
  const c = [
    Math.round(lerp(ar[0], br[0], x) * 255),
    Math.round(lerp(ar[1], br[1], x) * 255),
    Math.round(lerp(ar[2], br[2], x) * 255),
  ];
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}

function materialStopForKey(k: string | null | undefined): MaterialStop | null {
  return MATERIAL_STOPS.find((s) => s.key === k) || null;
}

function presetMixValue(k: string | null | undefined): number | null {
  const stop = materialStopForKey(k);
  if (stop) return stop.value;
  const recipe = recipeByKey(k);
  return recipe && recipe.mixValue != null ? recipe.mixValue : null;
}

function materialRecipeAt(value: number): CoverPresetParams {
  const v = clampNum(value, 0, 100, 55);
  let lo: MaterialStop = MATERIAL_STOPS[0],
    hi: MaterialStop = MATERIAL_STOPS[MATERIAL_STOPS.length - 1] ?? MATERIAL_STOPS[0];
  for (let i = 0; i < MATERIAL_STOPS.length - 1; i++) {
    const cur = MATERIAL_STOPS[i],
      next = MATERIAL_STOPS[i + 1];
    if (!cur || !next) continue;
    if (v >= cur.value && v <= next.value) {
      lo = cur;
      hi = next;
      break;
    }
  }
  const a = recipeByKey(lo.key),
    b = recipeByKey(hi.key);
  // Every MATERIAL_STOP key is a recipe key, so this branch is unreachable; it
  // stays loud instead of inventing a material the model never asked for.
  if (!a || !b) throw new Error(`material stop without a recipe: ${lo.key} / ${hi.key}`);
  const x = hi.value === lo.value ? 0 : (v - lo.value) / (hi.value - lo.value);

  return {
    refraction: lerp(a.p.refraction, b.p.refraction, x),
    dispersion: lerp(a.p.dispersion, b.p.dispersion, x),
    lightAngle: lerp(a.p.lightAngle, b.p.lightAngle, x),
    lightIntensity: lerp(a.p.lightIntensity, b.p.lightIntensity, x),
    splay: lerp(a.p.splay, b.p.splay, x),
    blurRadius: lerp(a.p.blurRadius, b.p.blurRadius, x),
    brightness: lerp(a.p.brightness, b.p.brightness, x),
    saturation: lerp(a.p.saturation, b.p.saturation, x),
    shadowFactor: lerp(a.p.shadowFactor, b.p.shadowFactor, x),
    shadowExpand: lerp(a.p.shadowExpand, b.p.shadowExpand, x),
    thickness: lerp(a.p.thickness, b.p.thickness, x),
    tintColor: mixHex(a.p.tintColor, b.p.tintColor, x),
    tintAlpha: lerp(a.p.tintAlpha, b.p.tintAlpha, x),
    bodyFactor: lerp(a.p.bodyFactor, b.p.bodyFactor, x),
  };
}

function setMaterialMixValue(value: number): void {
  const el = $input("lc-material-mix");
  if (el) el.value = String(clampNum(value, 0, 100, 55));
}

function materialKeyAtExactValue(value: number): string {
  const v = clampNum(value, 0, 100, 55);
  const hit = MATERIAL_STOPS.find((s) => Math.abs(s.value - v) < 0.001);
  return hit ? hit.key : "";
}

function syncMaterialMixToRecipe(k: string | null | undefined): void {
  const value = presetMixValue(k);
  if (value != null) setMaterialMixValue(value);
}

function applyMaterialMix(value: number): void {
  setMaterialMixValue(value);
  applyPreset(materialRecipeAt(value));
  setActivePreset(materialKeyAtExactValue(value));
}

function adjCtl(id: string, d: number, min: number, max: number) {
  const x = $input(id);
  if (x) x.value = String(clampNum(+x.value + d, min, max, +x.value));
}

function adjLayerField(f: GlassNumericField, d: number, min: number, max: number) {
  layers.forEach((L: GlassLayer) => {
    L[f] = clampNum((+L[f] || 0) + d, min, max, +L[f] || 0);
  });
}

// Bounded modifier vocabulary: each word maps to a deterministic delta. This is
// how the model nudges a recipe without ever touching a raw number.

const MODIFIER_FX: Record<string, () => void> = {
  brighter: () => {
    adjCtl("lc-light-intensity", 15, 0, 100);
    adjCtl("lc-brightness", 6, -50, 50);
  },
  softer: () => {
    adjCtl("lc-light-intensity", -15, 0, 100);
    adjCtl("lc-splay", 15, 0, 100);
    adjCtl("lc-blur-radius", 8, 0, 80);
  },
  thinner: () => {
    adjLayerField("refThickness", -10, 0, 100);
  },
  thicker: () => {
    adjLayerField("refThickness", 12, 0, 100);
  },
  "more-frosted": () => {
    adjCtl("lc-blur-radius", 16, 0, 80);
    adjCtl("lc-brightness", 4, -50, 50);
  },
  clearer: () => {
    adjCtl("lc-blur-radius", -12, 0, 80);
    adjLayerField("tintAlpha", -10, 0, 100);
  },
  "more-color": () => {
    adjLayerField("tintAlpha", 16, 0, 100);
  },
  "more-dispersion": () => {
    adjCtl("lc-dispersion", 6, 0, 100);
  },
};

// Background-adaptive geometry. The vision model only judges how BUSY the photo
// is (a real, groundable image property); the code decides what that means for
// the glass: a busy photo wants thinner + more frosted glass so the title stays
// readable; a clean photo can carry slightly thicker, clearer glass.
// The 9to5Mac milky body adapts with the photo (guarded: regular recipes
// keep bodyFactor 0 and are untouched). Reference covers show the pattern:
// dark / busy backdrops get MORE milk so the logo separates; bright clean
// ones go clearer and let the background hue flood the glass.

function adjBody(d: number): void {
  if (glassFx.bodyFactor > 0) glassFx.bodyFactor = clampNum(glassFx.bodyFactor + d, 10, 80, glassFx.bodyFactor);
}

const BUSYNESS_FX: Record<string, () => void> = {
  busy: () => {
    adjLayerField("refThickness", -8, 0, 100);
    adjCtl("lc-blur-radius", 12, 0, 80);
    adjLayerField("tintAlpha", 8, 0, 100);
    adjBody(8);
  },
  moderate: () => {
    /* leave the recipe as-is */
  },
  clean: () => {
    adjLayerField("refThickness", 6, 0, 100);
    adjCtl("lc-blur-radius", -6, 0, 80);
    adjBody(-8);
  },
};

// Background-adaptive shadow. The vision model judges the backdrop's TONE
// (another groundable image property); the code decides what that means for
// the contact shadow: on a dark photo a shadow can't ground anything — it only
// stains the image, so it nearly vanishes; on a bright photo the shadow is what
// makes the glass float (the Apple reference look), so it keeps its strength
// but spreads softer. Mid tones keep the recipe values.

const BACKDROP_FX: Record<string, () => void> = {
  // proportional, not a fixed delta: "nearly zero" must hold for heavy
  // recipes too (thick 30 → 9), not just clear (8 → 2)
  dark: () => {
    const x = $input("lc-shadow-factor");
    if (x) x.value = String(Math.round(+x.value * 0.3));
    adjCtl("lc-shadow-expand", -6, 2, 100);
    adjBody(10);
  },
  mid: () => {
    /* leave the recipe as-is */
  },
  light: () => {
    adjCtl("lc-shadow-expand", 6, 2, 100);
    adjBody(-8);
  },
};

function applyBackdrop(name: string | null | undefined): string | null {
  let k = String(name).toLowerCase();
  if (!BACKDROP_FX[k]) k = BACKDROP_ALIAS[k] || k;
  const fn = BACKDROP_FX[k];
  if (fn) {
    fn();
    return k;
  }
  return null;
}

function applyRecipeByName(k: string | null | undefined): CoverPreset | null {
  const r = recipeByKey(k);
  const active = layers[sel];
  if (r && !(r.p.layerScope === "active" && (!active || active.locked))) {
    syncMaterialMixToRecipe(r.key);
    applyPreset(r.p);
    setActivePreset(r.key);
  }
  return r;
}

// TINT_STRENGTH is a closed, fixed table; a word the model invents is simply
// not a strength, and the caller then leaves the tint alone.
function tintStrengthOf(name: unknown): number | null {
  const key = String(name ?? "").toLowerCase();
  switch (key) {
    case "none":
    case "subtle":
    case "medium":
    case "strong":
      return TINT_STRENGTH[key];
    default:
      return null;
  }
}

function applyTintStrength(s: string | null | undefined): boolean {
  const a = tintStrengthOf(s);
  if (a == null) return false;
  layers.forEach((L) => {
    L.tintAlpha = a;
  });
  return true;
}

// The vision tint is a COLOR-harmony call, not a material change: "none"
// keeps the recipe's own veil (a thick recipe's 30% white IS its body — the
// model declining a colour must not strip it), and a colorless recipe
// (clear, tintAlpha 0) never takes more than a subtle tint, so 通透 stays 通透.
// Returns the strength actually applied (possibly capped), so the status
// line reports what happened — never the model's uncapped wish.

function applyVisionTint(spec: AiLookSpec, recipe: CoverPreset | null): string | null {
  let strength = String(spec.tintStrength || "").toLowerCase();
  const level = tintStrengthOf(strength);
  const tintColor = validHex(spec.tintColor);
  if (!tintColor || level == null || strength === "none") return null;
  if (recipe && recipe.p.tintAlpha === 0 && level > TINT_STRENGTH.subtle) strength = "subtle";
  layers.forEach((L) => {
    L.tintColor = tintColor;
  });
  applyTintStrength(strength);
  return strength;
}

function lightToAngle(name: string | null | undefined): number | null {
  const a = LIGHT_ANGLE[String(name).toLowerCase()];
  return a == null ? null : a;
}

function applyModifiers(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const done: string[] = [];
  list.slice(0, 3).forEach((m: unknown) => {
    const word = String(m).toLowerCase();
    const fn = MODIFIER_FX[word];
    if (fn) {
      fn();
      done.push(word);
    }
  });
  return done;
}

function applyBusyness(name: string | null | undefined): string | null {
  const fn = BUSYNESS_FX[String(name).toLowerCase()];
  if (fn) {
    fn();
    return String(name).toLowerCase();
  }
  return null;
}

function setSlider(id: string, v: number | null | undefined, min: number, max: number): void {
  if (v == null) return;
  const x = $input(id);
  if (x) x.value = String(clampNum(v, min, max, +x.value));
}

function readableTitleTint(L: GlassLayer): string {
  const source = lastStillBgSource;
  if (!source) return "#f7f7f3";
  const w = sourceWidth(source),
    h = sourceHeight(source);
  if (!w || !h) return "#f7f7f3";
  try {
    const probe = document.createElement("canvas");
    probe.width = 48;
    probe.height = 48;
    const ctx = probe.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    if (!ctx) return "#f7f7f3";
    // Match the renderer's cover fit. Layer positions use bottom-origin UV.
    const cropW = Math.min(w, (h * DESIGN_W) / DESIGN_H);
    const cropH = Math.min(h, (w * DESIGN_H) / DESIGN_W);
    const sx = (w - cropW) / 2,
      sy = (h - cropH) / 2;
    const bounds = worldBounds(L);
    const sampleW = Math.max(cropW * (bounds.right - bounds.left), cropW * 0.04);
    const sampleH = Math.max(cropH * (bounds.top - bounds.bottom), cropH * 0.03);
    const x = clampNum(sx + cropW * L.cx - sampleW / 2, 0, w - sampleW, sx);
    const y = clampNum(sy + cropH * (1 - L.cy) - sampleH / 2, 0, h - sampleH, sy);
    ctx.drawImage(source, x, y, sampleW, sampleH, 0, 0, 48, 48);
    const pixels = ctx.getImageData(0, 0, 48, 48).data;
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4)
      sum += (0.2126 * (pixels[i] ?? 0) + 0.7152 * (pixels[i + 1] ?? 0) + 0.0722 * (pixels[i + 2] ?? 0)) / 255;
    return sum / (pixels.length / 4) > 0.5 ? "#202329" : "#f7f7f3";
  } catch (_) {
    // A cross-origin photo may be drawable but not readable; keep export usable.
    return "#f7f7f3";
  }
}

function applyPreset(p: CoverPresetParams): void {
  const activeLayer = layers[sel];
  const targets: GlassLayer[] =
    p.layerScope === "active" ? (activeLayer && !activeLayer.locked ? [activeLayer] : []) : layers;
  if (p.layerScope === "active" && !targets.length) return;
  if (p.bodyFactor != null) glassFx.bodyFactor = p.bodyFactor;
  setSlider("lc-refraction", p.refraction, 0, 100);
  setSlider("lc-dispersion", p.dispersion, 0, 100);
  setSlider("lc-light-angle", p.lightAngle, -180, 180);
  setSlider("lc-light-intensity", p.lightIntensity, 0, 100);
  setSlider("lc-splay", p.splay, 0, 100);
  setSlider("lc-blur-radius", p.blurRadius, 0, 80);
  setSlider("lc-brightness", p.brightness, -50, 50);
  setSlider("lc-saturation", p.saturation, 0, 200);
  // Magnification and Post Blur are material optics: a recipe that does not
  // name them returns them to neutral. Merge Distance is composition, not
  // material, so recipes leave it alone.
  setSlider("lc-magnify", p.magnify == null ? 1 : p.magnify, -4, 4);
  setSlider("lc-post-blur", p.postBlur == null ? 0 : p.postBlur, 0, 40);
  setSlider("lc-shadow-factor", p.shadowFactor, 0, 100);
  setSlider("lc-shadow-expand", p.shadowExpand, 2, 100);
  targets.forEach((L) => {
    // Only an explicitly scoped typography recipe converts the active text.
    if (p.layerScope === "active" && p.textLayerMode && !L.shape && !L.shapeKind) L.renderMode = p.textLayerMode;
    // layerMode only retargets shape/logo layers. Text layers keep their
    // solid/glass choice: in the 9to5Mac grammar the title is ALWAYS the
    // readable solid layer — a material preset must never strip that.
    if ((p.layerMode === "glass" || p.layerMode === "solid") && (L.shape || L.shapeKind)) L.renderMode = p.layerMode;
    if (p.thickness != null) L.refThickness = p.thickness;
    const titleTint = p.adaptiveTitleTint ? readableTitleTint(L) : p.tintColor;
    if (titleTint) L.tintColor = titleTint;
    if (p.adaptiveTitleTint && isSolidLayer(L)) L.solidColor = titleTint;
    if (p.tintAlpha != null) L.tintAlpha = p.tintAlpha;
  });
  // a recipe may name a title weight (aaron sets titles regular); text
  // layers only, and only this recipe path — Glass Mix never carries one
  let reshaped = false;
  const fontFamily = p.fontFamily;
  if (fontFamily)
    targets.forEach((L) => {
      if (!L.shape && !L.shapeKind && L.font !== fontFamily) {
        L.font = fontFamily;
        reshaped = true;
      }
    });
  const fontWeight = p.fontWeight;
  if (fontWeight)
    targets.forEach((L) => {
      if (!L.shape && !L.shapeKind && L.fontWeight !== fontWeight) {
        L.fontWeight = fontWeight;
        reshaped = true;
      }
    });
  if (reshaped) rebuildAllSDF();
  loadLayerIntoPanel();
  syncValueLabels();
  renderNow();
  scheduleRender();
}

function buildPresetRow() {
  const row = $("lc-preset-row");
  if (!row) return;
  row.replaceChildren();
  PRESETS.forEach((pr) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn";
    b.dataset.presetKey = pr.key;
    b.setAttribute("aria-pressed", "false");
    const label = recipeLabel(pr.key);
    const summary = recipeSummary(pr.key);
    b.setAttribute("aria-label", summary ? label + " — " + summary : label);
    const preview = document.createElement("span");
    preview.className = "lc-preset-preview";
    preview.setAttribute("aria-hidden", "true");
    const sample = document.createElement("span");
    sample.className = "lc-preset-sample";
    sample.textContent = thumbSampleText(pr.key);
    preview.appendChild(sample);
    const copy = document.createElement("span");
    copy.className = "lc-preset-copy";
    const name = document.createElement("strong");
    name.textContent = label;
    const detail = document.createElement("span");
    detail.textContent = summary;
    copy.appendChild(name);
    copy.appendChild(detail);
    b.appendChild(preview);
    b.appendChild(copy);
    b.addEventListener("click", () => onPresetClick(pr));
    row.appendChild(b);
  });
  syncPresetButtons();
}

let thumbRenderer: Renderer | null = null;

let thumbTimer: ReturnType<typeof setTimeout> | null = null;
let thumbRaf = 0;
let thumbGen = 0;

const thumbSdf = new Map<string, { sdf: Float32Array; halfPx: number }>();

function thumbSampleText(k: string): string {
  return recipeByKey(k)?.sampleText || (k === "ninefive" ? "9" : k === "ios27" ? "27" : "Aa");
}

function thumbSdfFor(text: string, weight: number, fontFamily: string = FONT_DEFAULT) {
  const key = JSON.stringify([text, weight, fontFamily]);
  const cached = thumbSdf.get(key);
  if (cached) return cached;
  const r = rasterizeText({
    text,
    width: THUMB_W,
    height: THUMB_H,
    fontFamily,
    fontWeight: weight,
    fontSize: THUMB_FONT * THUMB_DPR,
    letterSpacing: 0,
    rotationDeg: 0,
  });
  const sdf = alphaToSignedDistance(r.alpha, r.width, r.height, true);
  smoothSDF(sdf, r.width, r.height);
  let mn = 0;
  for (let i = 0; i < sdf.length; i++) {
    const value = sdf[i];
    if (value !== undefined && value < mn) mn = value;
  }
  const entry = { sdf, halfPx: -mn };
  thumbSdf.set(key, entry);
  return entry;
}

function recipeRenderParams(p: CoverPresetParams, halfPx: number): CoverRenderParams {
  const k = THUMB_FONT / COVER_FONT;
  const frac = clampNum(p.thickness, 0, 100, 60) / 100;
  const tint = hexToRgb(validHex(p.tintColor) || "#ffffff");
  const expand = clampNum(p.shadowExpand, 2, 100, 20);
  return {
    dpr: THUMB_DPR,
    layerCount: 1,
    offsets: [[0, 0]],
    layerModes: [0],
    mergeGroups: [-1],
    mergeK: 0,
    centers: [[0.5, 0.5]],
    magnify: p.magnify == null ? 1 : p.magnify,
    postBlurWeights: null,
    tints: [[tint[0], tint[1], tint[2], (p.tintAlpha || 0) / 100]],
    thicknesses: [Math.max(1, (halfPx / THUMB_DPR) * Math.min(frac, 0.96))],
    fgPos: [0.5, 0.5],
    fgScale: 1,
    fgRegistered: false,
    refraction: (p.refraction || 0) / 50,
    refDispersion: p.dispersion || 0,
    lightAngle: ((p.lightAngle == null ? 135 : p.lightAngle) * Math.PI) / 180,
    lightIntensity: (p.lightIntensity || 0) / 100,
    splay: (p.splay || 0) / 100,
    brightness: (p.brightness || 0) / 100,
    saturationFactor: (p.saturation == null ? 100 : p.saturation) / 100,
    bodyFactor: (p.bodyFactor || 0) / 100,
    blurWeights: gaussianWeights(
      Math.min(96, Math.round(((p.blurRadius || 0) * (1440 / 1080) * (THUMB_FONT * THUMB_DPR)) / (COVER_FONT * 2))),
    ),
    shadowExpand: expand * k,
    shadowFactor: (p.shadowFactor || 0) / 100,
    shadowOffset: [0, -(4 + 0.35 * expand) * k],
    bgZoom: 1,
    bgPan: [0, 0],
  };
}

function renderPresetThumbs() {
  thumbTimer = null;
  const src = lastStillBgSource;
  const row = $("lc-preset-row");
  if (!src || !row || !renderer) return;
  const gen = ++thumbGen;
  try {
    if (!thumbRenderer) {
      const c = document.createElement("canvas");
      c.width = THUMB_W;
      c.height = THUMB_H;
      thumbRenderer = new Renderer(c);
    }
    const painter = thumbRenderer;
    painter.setBackground(src);
    let current = "";
    let index = 0;
    const step = () => {
      if (gen !== thumbGen) return;
      const limit = Math.min(index + 2, PRESETS.length);
      try {
        for (; index < limit; index++) {
          const pr = PRESETS[index]!;
          const text = thumbSampleText(pr.key);
          const weight = pr.p.fontWeight || 800;
          const family = pr.p.fontFamily || FONT_DEFAULT;
          const sampleKey = JSON.stringify([text, weight, family]);
          const entry = thumbSdfFor(text, weight, family);
          if (sampleKey !== current) {
            painter.setLayerSDF(0, entry.sdf, THUMB_W, THUMB_H);
            current = sampleKey;
          }
          painter.render(recipeRenderParams(pr.p, entry.halfPx));
          const preview = row.querySelector<HTMLElement>(`[data-preset-key="${pr.key}"] .lc-preset-preview`);
          if (!preview) continue;
          // inline, so a card's own sketch background (tinted has one) can't
          // reset the size or position
          preview.style.backgroundImage = "url(" + painter.canvas.toDataURL("image/png") + ")";
          preview.style.backgroundSize = "cover";
          preview.style.backgroundPosition = "center";
          preview.classList.add("is-rendered");
        }
        if (index < PRESETS.length) {
          thumbRaf = requestAnimationFrame(step);
        }
      } catch (e) {
        thumbRenderer = null;
      }
    };
    step();
  } catch (e) {
    // keep the CSS sketches; the cover itself reports WebGL problems
    thumbRenderer = null;
  }
}

function schedulePresetThumbs() {
  if (thumbTimer) clearTimeout(thumbTimer);
  if (thumbRaf) { cancelAnimationFrame(thumbRaf); thumbRaf = 0; }
  thumbGen++;
  thumbTimer = setTimeout(renderPresetThumbs, 250);
}

function syncPresetButtons() {
  document.querySelectorAll<HTMLElement>("#liquid-cover-app [data-preset-key]").forEach((button) => {
    const active = button.dataset.presetKey === activePresetKey;
    button.classList.toggle("default", active);
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function setActivePreset(key: string | null | undefined): void {
  activePresetKey = key || "";
  syncPresetButtons();
}

// Click a preset: apply the verified recipe deterministically. Background-aware
// adaptation belongs to the bottom mood/config bar, otherwise the button label
// stops matching the final rendered result.

function onPresetClick(pr: CoverPreset): void {
  const active = layers[sel];
  if (pr.p.layerScope === "active" && (!active || active.locked)) return;
  runHistoryAction("liquid_cover_style_action", "Change style", () => {
    syncMaterialMixToRecipe(pr.key);
    applyPreset(pr.p);
    setActivePreset(pr.key);
    aiStatusText("");
  });
}

// A short, human-readable account of what the model decided — so the result is
// explainable, never "magic". e.g. "通透 · 微染 #88c0ff · 光：左上".

function describeChoice(c: AiLookSpec): string {
  const parts = [recipeLabel(String(c.recipe))];
  if (validHex(c.tintColor) && c.tintStrength && String(c.tintStrength).toLowerCase() !== "none") {
    const tw =
      (typeof deskT === "function" && tr("liquid_cover_tint_" + String(c.tintStrength).toLowerCase())) ||
      c.tintStrength;
    parts.push(tw + " " + c.tintColor);
  }
  if (c.light && LIGHT_ANGLE[String(c.light).toLowerCase()] != null) {
    const lw = (typeof deskT === "function" && tr("liquid_cover_light_" + String(c.light).toLowerCase())) || c.light;
    const ll = (typeof deskT === "function" && tr("liquid_cover_light_label")) || "light";
    parts.push(ll + ": " + lw);
  }
  if (c.busyness && BUSYNESS_FX[String(c.busyness).toLowerCase()]) {
    const bw =
      (typeof deskT === "function" && tr("liquid_cover_busy_" + String(c.busyness).toLowerCase())) || c.busyness;
    parts.push(bw);
  }
  if (c.backdrop && BACKDROP_FX[String(c.backdrop).toLowerCase()]) {
    const dw =
      (typeof deskT === "function" && tr("liquid_cover_backdrop_" + String(c.backdrop).toLowerCase())) || c.backdrop;
    parts.push(dw);
  }
  if (Array.isArray(c.modifiers) && c.modifiers.length) parts.push(c.modifiers.join(", "));
  return parts.join(" · ");
}

let DESIGN_W = 1280,
  DESIGN_H = 720;

// The artboard sizes are a closed table; an unknown key keeps the 16:9 default
// the original direct lookup fell back to.
const FALLBACK_ASPECT: readonly [number, number] = [1280, 720];

function aspectFor(key: string): readonly [number, number] {
  return ASPECTS[key] ?? FALLBACK_ASPECT;
}

function applyAspect(w: number, h: number): void {
  DESIGN_W = w;
  DESIGN_H = h;
  renderScale = PREVIEW_SS;
  EXPORT_W = w * PREVIEW_SS;
  EXPORT_H = h * PREVIEW_SS;
  canvas.width = EXPORT_W;
  canvas.height = EXPORT_H;
  canvas.style.aspectRatio = w + " / " + h;
  updateExportDimNote();
  syncWorkbenchReadout();
}

function selectedLayersInStack() {
  return layers.filter((L) => selectedLayerIds.has(L.id));
}

// `indexOf` on a missing layer answers -1, which is what the original direct
// call produced when an id outlived its layer.
function indexOfLayer(L: GlassLayer | undefined): number {
  return L ? layers.indexOf(L) : -1;
}

// The selected glass layer. Editing controls only run with a selection, so a
// miss is the same broken state the original bare property read reported.
function selectedLayer(): GlassLayer {
  const L = layers[sel];
  if (!L) throw new Error("liquid-cover: no selected layer");
  return L;
}

function ensureSelection() {
  selectedLayerIds.forEach((id) => {
    if (!layers.some((L) => L.id === id)) selectedLayerIds.delete(id);
  });
  if (!layers[sel]) sel = Math.max(0, layers.length - 1);
  selectedStackIds.forEach((id) => {
    if (!picStack.some((S) => S.id === id)) selectedStackIds.delete(id);
  });
  if (selStack && !selectedStackIds.has(selStack)) selStack = [...selectedStackIds].pop() || "";
  const current = layers[sel];
  if (current && !selectedLayerIds.size && !selectedStackIds.size) selectedLayerIds.add(current.id);
  if (current && !selectedLayerIds.has(current.id)) {
    const selected = selectedLayersInStack();
    sel = selected.length ? indexOfLayer(selected[selected.length - 1]) : sel;
  }
}

function selectOnly(index: number): void {
  if (!layers[index]) return;
  sel = index;
  selectedLayerIds.clear();
  selectedLayerIds.add(layers[index].id);
  selectedStackIds.clear();
  selStack = "";
}

function toggleLayerSelection(index: number): void {
  const L = layers[index];
  if (!L) return;
  if (selectedLayerIds.has(L.id) && selectedLayerIds.size > 1) {
    selectedLayerIds.delete(L.id);
    if (sel === index) {
      const selected = selectedLayersInStack();
      sel = indexOfLayer(selected[selected.length - 1]);
    }
    return;
  }
  selectedLayerIds.add(L.id);
  sel = index;
}

function selectAllLayers() {
  layers.forEach((L) => {
    selectedLayerIds.add(L.id);
  });
  if (layers.length) sel = layers.length - 1;
}

function cloneLayerForHistory(L: GlassLayer): GlassLayer {
  const copy: GlassLayer = { ...L };
  if (L._localBounds) copy._localBounds = { ...L._localBounds };
  return copy;
}

function cloneStackLayer(S: CoverStackLayer): CoverStackLayer {
  const copy: CoverStackLayer = S.kind === "adjust" ? { ...S, adjust: { ...S.adjust } } : { ...S };
  return copy;
}

function cloneVariants(source: Record<string, CoverVariant> | undefined): Record<string, CoverVariant> {
  return JSON.parse(JSON.stringify(source || {}));
}

function historyControlValues(): Record<string, string | boolean> {
  const values: Record<string, string | boolean> = {};
  HISTORY_CONTROL_IDS.forEach((id: string) => {
    const el = $control(id);
    if (!el) return;
    values[id] = isCheckboxControl(el) ? !!el.checked : el.value;
  });
  return values;
}

// One snapshot of everything a cover is: the glass layers, the picture stack,
// the background, the sizes, the global glass settings. The edit kernel's
// history keeps these and writes them back; nothing here knows how to invert
// an edit. Pictures and masks are not copied — they stay in `picMedia`, which
// outlives a deleted layer so undo can bring it back.
function captureHistoryState(): CoverHistorySnapshot {
  return {
    layers: layers.map(cloneLayerForHistory),
    selectedIds: [...selectedLayerIds],
    selectedId: layers[sel]?.id || null,
    stack: picStack.map(cloneStackLayer),
    glassSlot: picSlot,
    selectedStackIds: [...selectedStackIds],
    selStack,
    bgState: { ...bgState },
    variants: cloneVariants(variants),
    variantKey,
    glassFx: { ...glassFx },
    controls: historyControlValues(),
    aspect: activeAspectKey(),
    activePresetKey,
    activeBg,
    currentBgUrl,
  };
}

function snapshotSignature(state: CoverHistorySnapshot): string {
  return JSON.stringify({
    layers: state.layers.map((L: GlassLayer) => ({
      id: L.id,
      parentId: L.parentId,
      name: L.name,
      text: L.text,
      font: L.font,
      fontSize: L.fontSize,
      fontWeight: L.fontWeight,
      letterSpacing: L.letterSpacing,
      rotation: L.rotation,
      cx: L.cx,
      cy: L.cy,
      renderMode: L.renderMode,
      solidColor: L.solidColor,
      refThickness: L.refThickness,
      tintColor: L.tintColor,
      tintAlpha: L.tintAlpha,
      shapeKind: L.shapeKind,
      hasShape: !!L.shape,
      hidden: !!L.hidden,
      locked: !!L.locked,
    })),
    stack: state.stack,
    glassSlot: state.glassSlot,
    bg: state.bgState,
    variantKey: state.variantKey,
    variants: state.variants,
    glassFx: state.glassFx,
    controls: state.controls,
    aspect: state.aspect,
    activePresetKey: state.activePresetKey,
    activeBg: state.activeBg,
    currentBgUrl: state.currentBgUrl,
  });
}

function historySignature() {
  return snapshotSignature(captureHistoryState());
}

function updateHistoryButtons() {
  const undo = $button("lc-undo");
  const redo = $button("lc-redo");
  if (undo) undo.disabled = !coverHistory.canUndo();
  if (redo) redo.disabled = !coverHistory.canRedo();
  if (typeof updateMenuState === "function") updateMenuState();
}

// A gesture — one drag, one slider scrub, one text edit — is one step. A
// second begin while one is open is the same gesture arriving by another
// event (pointerdown then focusin), not a new step.

function beginHistory(labelKey: string, fallback: string): void {
  if (historyRestoring || coverHistory.inGesture()) return;
  coverHistory.begin(tr(labelKey, fallback));
}

function cancelHistory() {
  if (coverHistory.inGesture()) coverHistory.cancel();
}

function commitHistory() {
  if (historyRestoring) return;
  coverHistory.commit();
  updateHistoryButtons();
}

function runHistoryAction(labelKey: string, fallback: string, action: () => void): void {
  beginHistory(labelKey, fallback);
  action();
  commitHistory();
}

function restoreHistoryState(state: CoverHistorySnapshot): void {
  historyRestoring = true;
  try {
    layers.length = 0;
    state.layers.forEach((L: GlassLayer) => {
      layers.push(cloneLayerForHistory(L));
    });
    selectedLayerIds.clear();
    state.selectedIds.forEach((id) => {
      if (layers.some((L) => L.id === id)) selectedLayerIds.add(id);
    });
    sel = Math.max(
      0,
      layers.findIndex((L) => L.id === state.selectedId),
    );
    const restoredSel = layers[sel];
    if (!selectedLayerIds.size && restoredSel && !(state.selectedStackIds || []).length)
      selectedLayerIds.add(restoredSel.id);
    picStack.length = 0;
    (state.stack || []).forEach((S: CoverStackLayer) => {
      picStack.push(cloneStackLayer(S));
    });
    picSlot = Number.isInteger(state.glassSlot) ? state.glassSlot : picSlot;
    selectedStackIds.clear();
    state.selectedStackIds.forEach((id) => {
      if (picStack.some((S) => S.id === id)) selectedStackIds.add(id);
    });
    selStack = picStack.some((S) => S.id === state.selStack) ? state.selStack : "";
    Object.assign(glassFx, state.glassFx);
    Object.entries(state.controls).forEach(([id, value]) => {
      const el = $control(id);
      if (!el) return;
      if (isCheckboxControl(el)) el.checked = !!value;
      else el.value = String(value);
    });
    Object.keys(variants).forEach((key) => {
      delete variants[key];
    });
    Object.assign(variants, cloneVariants(state.variants));
    variantKey = state.variantKey || state.aspect || variantKey;
    const aspect = aspectFor(state.aspect);
    applyAspect(aspect[0], aspect[1]);
    document.querySelectorAll<HTMLElement>(".liquid-cover-window .lc-aspect button").forEach((button) => {
      const active = button.dataset.k === state.aspect;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    activePresetKey = state.activePresetKey || "";
    activeBg = Number.isInteger(state.activeBg) ? state.activeBg : activeBg;
    restoreBackgroundState(state);
    nextLayerId = layers.reduce((max: number, L: GlassLayer) => {
      const value = Number(String(L.id || "").replace(/^lc-layer-/, ""));
      return Number.isFinite(value) ? Math.max(max, value + 1) : max;
    }, nextLayerId);
    syncRendererPictures();
    rebuildAllSDF();
    renderLayerList();
    loadLayerIntoPanel();
    renderStackInspector();
    const focusStack = selStack && selectedStackIds.has(selStack) && !selectedLayerIds.size;
    setInspectorPanel(focusStack ? "stack" : isShapeLayer(layers[sel]) ? "glass" : "layers");
    syncValueLabels();
    syncLiquidControls();
    syncSubjectControls();
    setActivePreset(activePresetKey);
    scheduleRender();
  } finally {
    historyRestoring = false;
  }
}

let coverHistory: CoverEditHistory;

function undoEditor() {
  return coverHistory.undo();
}

function redoEditor() {
  return coverHistory.redo();
}

function syncWorkbenchReadout() {
  const aspect = activeAspectKey();
  const layer = layers[sel];
  const selectionCount = selectedLayersInStack().length;
  const stackSelected = selectedStackLayers();
  const firstStack = stackSelected[0];
  const layerName =
    selectionCount + stackSelected.length > 1
      ? tr("liquid_cover_layers_selected", "{0} layers selected", selectionCount + stackSelected.length)
      : stackFocus() && firstStack
        ? stackLayerName(firstStack).slice(0, 32)
        : layer
          ? (layer.name || (layer.text || "Layer").split("\n")[0] || "Layer").slice(0, 32)
          : "Layer";
  const format = $("lc-stage-format");
  if (format) format.textContent = aspect + " · " + DESIGN_W + " × " + DESIGN_H;
  const selection = $("lc-stage-selection");
  if (selection) selection.textContent = layerName;
  const help = $("lc-selection-help");
  if (help) {
    help.removeAttribute("data-i18n");
    help.textContent =
      selectionCount > 1
        ? tr(
            "liquid_cover_selection_count_help",
            "{0} layers selected · drag together · align to selection",
            selectionCount,
          )
        : tr(
            "liquid_cover_selection_help",
            "Shift-click or drag a box to select multiple layers. Drag layers to reorder.",
          );
  }
  syncCoverStatus();
}

function sourceWidth(src: SizedImageSource | null | undefined): number {
  return src ? src.videoWidth || src.naturalWidth || src.width || 0 : 0;
}

function sourceHeight(src: SizedImageSource | null | undefined): number {
  return src ? src.videoHeight || src.naturalHeight || src.height || 0 : 0;
}

function setBg(src: HTMLImageElement | HTMLCanvasElement): void {
  lastBgSource = src;
  lastStillBgSource = src;
  if (renderer) {
    renderer.setBackground(src);
    scheduleRender();
    schedulePresetThumbs();
  }
  updateExportDimNote();
}

function motionDurationSeconds() {
  const el = $input("lc-motion-duration");
  return clampNum(el ? +el.value : 2, 1, 6, 2);
}

function motionPresetKey() {
  const el = $select("lc-motion-preset");
  return el ? el.value : "none";
}

function motionProgress() {
  if (motionExporting) return motionExportProgress;
  if (!motionPreviewActive) return 1;
  const duration = motionDurationSeconds() * 1000;
  if (!duration) return 0;
  if (!motionPreviewStart) return 0;
  return clampNum((performance.now() - motionPreviewStart) / duration, 0, 1, 0);
}

function stopMotionPreview(renderFinal?: boolean): void {
  if (motionFrameId) {
    cancelAnimationFrame(motionFrameId);
    motionFrameId = 0;
  }
  motionPreviewActive = false;
  motionPreviewStart = 0;
  motionPreviewDue = 0;
  $("lc-motion-preview")?.setAttribute("aria-pressed", "false");
  if (motionVideo) {
    try {
      motionVideo.pause();
    } catch (e) {
      /* noop */
    }
  }
  if (renderFinal) renderNow();
}

// Frame pacing for the 30 fps preview. rAF stamps jitter around the display
// period, so "33.3 ms since the last render" missed every other frame at
// 60 Hz and the preview ran at 22-24 fps (measured 2026-10-29). Renders now
// follow a schedule that advances one frame period at a time, with 2 ms of
// slack, so 60 Hz and faster displays average 30 fps; a render more
// than half a period late (a stall) restarts the schedule from now instead
// of catching up in a burst.
// Returns the next due time when a render is due now, otherwise 0.

function nextMotionPreviewDue(now: number, due: number, frameMs: number): number {
  if (due && now < due - 2) return 0;
  return due && now - due < frameMs / 2 ? due + frameMs : now + frameMs;
}

function scheduleMotionPreview() {
  if (motionFrameId) {
    cancelAnimationFrame(motionFrameId);
    motionFrameId = 0;
  }
  if (motionExporting || !motionPreviewActive) return;
  const frameMs = 1000 / MOTION_PREVIEW_FPS;
  const tick = (now: number) => {
    const win = document.querySelector(".liquid-cover-window");
    if (win && win.classList.contains("is-hidden")) {
      motionFrameId = 0;
      stopMotionPreview(false);
      return;
    }
    const progress = motionProgress();
    const due = nextMotionPreviewDue(now, motionPreviewDue, frameMs);
    if (due || progress >= 1) {
      if (due) motionPreviewDue = due;
      renderNow();
    }
    if (progress >= 1) {
      motionFrameId = 0;
      stopMotionPreview(false);
      renderNow();
      aiStatusText(tr("liquid_cover_ai_motion_preview_done", "Preview complete."));
      return;
    }
    motionFrameId = requestAnimationFrame(tick);
  };
  motionFrameId = requestAnimationFrame(tick);
}

async function previewMotionOnce() {
  if (!renderer) return;
  stopMotionPreview(false);
  const duration = motionDurationSeconds();
  if (motionVideo) {
    await seekMotionVideo(0);
    motionVideo.loop = false;
    motionVideo.muted = true;
    motionVideo.playbackRate =
      motionVideo.duration && isFinite(motionVideo.duration)
        ? clampNum(motionVideo.duration / duration, 0.25, 4, 1)
        : 1;
    await motionVideo.play().catch(() => {});
  }
  motionPreviewActive = true;
  $("lc-motion-preview")?.setAttribute("aria-pressed", "true");
  motionPreviewStart = performance.now();
  motionPreviewDue = 0;
  aiStatusText(tr("liquid_cover_ai_motion_previewing", "Previewing animation…"));
  scheduleMotionPreview();
}

function clearMotionVideo(restoreStill: boolean): void {
  stopMotionPreview(false);
  if (motionVideo) {
    try {
      motionVideo.pause();
    } catch (e) {
      /* noop */
    }
  }
  if (motionVideoUrl) URL.revokeObjectURL(motionVideoUrl);
  motionVideo = null;
  motionVideoUrl = "";
  const clear = $("lc-motion-clear");
  if (clear) clear.hidden = true;
  const name = $("lc-motion-name");
  if (name) {
    name.setAttribute("data-i18n", "no_files_selected");
    name.textContent = tr("no_files_selected", "No files selected");
  }
  if (restoreStill !== false) setBg(lastStillBgSource || neutralBg());
}

function setMotionVideoFile(file: File): void {
  clearMotionVideo(false);
  const video = document.createElement("video");
  motionVideoUrl = URL.createObjectURL(file);
  motionVideo = video;
  video.preload = "auto";
  video.loop = false;
  video.muted = true;
  video.playsInline = true;
  const name = $("lc-motion-name");
  if (name) {
    name.removeAttribute("data-i18n");
    name.textContent = file.name || "Motion video";
  }
  const clear = $("lc-motion-clear");
  if (clear) clear.hidden = false;
  aiStatusText(tr("liquid_cover_ai_motion_loading", "Loading motion video…"));
  let firstFramePainted = false;
  const paintVideoFrame = () => {
    if (motionVideo !== video || !renderer || renderer.bgVideo !== video) return false;
    const painted = renderer.updateBackgroundVideoFrame();
    if (painted) {
      renderNow();
      if (!firstFramePainted) {
        firstFramePainted = true;
        aiStatusText(tr("liquid_cover_ai_motion_loaded", "Motion video loaded."));
      }
    }
    return painted;
  };
  const requestFirstFrame = () => {
    if (typeof video.requestVideoFrameCallback !== "function") return;
    video.requestVideoFrameCallback(() => {
      paintVideoFrame();
    });
  };
  video.addEventListener("loadedmetadata", () => {
    if (motionVideo !== video || !renderer) return;
    lastBgSource = video;
    renderer.setBackgroundVideo(video);
    updateExportDimNote();
    const dur = $input("lc-motion-duration");
    if (dur && isFinite(video.duration) && video.duration > 0) {
      dur.value = clampNum(video.duration, 1, 6, 2).toFixed(1);
      syncValueLabels();
    }
    paintVideoFrame();
    requestFirstFrame();
  });
  video.addEventListener("loadeddata", () => {
    paintVideoFrame();
    requestFirstFrame();
  });
  video.addEventListener("canplay", paintVideoFrame);
  video.addEventListener("playing", () => {
    paintVideoFrame();
    requestFirstFrame();
  });
  video.addEventListener("error", () => aiStatus("motion_load_error", "Motion video could not be loaded."));
  video.src = motionVideoUrl;
  video.load();
}

// --- production export: render at the SOURCE photo's full resolution ---
// Design dims define layout; export multiplies them up to the imported photo's
// native long edge (so a 6000×4000 import exports 6000×4000), clamped to the
// GPU's max texture size. Never downscales below the preview.
// MAX_TEXTURE_SIZE is not what a canvas can actually hold: browsers clamp the
// drawing buffer lower (7680x4320 on this Mac, with 16384 reported), and a
// clamped buffer renders a cropped, zoomed corner of the cover. Probe the
// real limit with a scratch canvas of the same shape.
const drawingFitCache = new Map<string, boolean>();

function drawingBufferFits(w: number, h: number): boolean {
  const key = w + "x" + h;
  if (drawingFitCache.has(key)) return drawingFitCache.get(key) ?? false;
  let ok = false;
  try {
    // context first, resize after: that is how the cover canvas grows
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2", { preserveDrawingBuffer: true, premultipliedAlpha: false });
    c.width = w;
    c.height = h;
    ok = !!gl && gl.drawingBufferWidth === w && gl.drawingBufferHeight === h;
    if (gl) {
      const lose = gl.getExtension("WEBGL_lose_context");
      if (lose) lose.loseContext();
    }
  } catch (e) {
    ok = false;
  }
  drawingFitCache.set(key, ok);
  return ok;
}

function exportTargetDims() {
  const a = ASPECTS[activeAspectKey()] ?? [DESIGN_W, DESIGN_H];
  const baseW = a[0],
    baseH = a[1],
    baseLong = Math.max(baseW, baseH);
  const resSelect = $select("lc-export-res");
  const mode = resSelect ? resSelect.value : "source";
  let scale: number;
  if (mode === "source") {
    const nw = sourceWidth(lastBgSource);
    const nh = sourceHeight(lastBgSource);
    const nativeLong = Math.max(nw, nh);
    scale = nativeLong ? nativeLong / baseLong : 4;
  } else {
    scale = +mode || 1;
  }
  scale = Math.max(1, scale);
  const maxTex = (renderer && renderer.gl && renderer.gl.getParameter(renderer.gl.MAX_TEXTURE_SIZE)) || 4096;
  if (baseLong * scale > maxTex) scale = maxTex / baseLong;
  // shrink until the canvas can really hold the render (binary search, whole px)
  if (!drawingBufferFits(Math.round(baseW * scale), Math.round(baseH * scale))) {
    let lo = 1,
      hi = scale;
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2;
      if (drawingBufferFits(Math.round(baseW * mid), Math.round(baseH * mid))) lo = mid;
      else hi = mid;
    }
    scale = lo;
  }
  return { scale, w: Math.round(baseW * scale), h: Math.round(baseH * scale) };
}

function updateExportDimNote() {
  const el = $("lc-export-dim");
  if (!el) return;
  const d = exportTargetDims();
  el.textContent =
    ((typeof deskT === "function" && tr("liquid_cover_export_dim_prefix")) || "PNG") + " " + d.w + " × " + d.h + " px";
}

let pngExportInFlight = false;

async function exportPng() {
  if (!renderer || pngExportInFlight) return;
  pngExportInFlight = true;
  const d = exportTargetDims();
  const exportButton = $("lc-export");
  liquid.hold = true;
  setBusy(exportButton, true, tr("liquid_cover_ai_exporting", "Rendering…"));
  try {
    aiStatusText(tr("liquid_cover_ai_exporting", "Rendering") + " " + d.w + "×" + d.h + "…");
    // Let the real busy state paint before the CPU-intensive SDF rebuild.
    await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    // Export supersampling keeps the promised output size, with smoother
    // letter edges. Respect the current GPU texture limit.
    const maxTex = (renderer.gl && renderer.gl.getParameter(renderer.gl.MAX_TEXTURE_SIZE)) || 4096;
    const ss = d.w * 2 <= maxTex && d.h * 2 <= maxTex && drawingBufferFits(d.w * 2, d.h * 2) ? 2 : 1;
    renderScale = d.scale * ss;
    EXPORT_W = d.w * ss;
    EXPORT_H = d.h * ss;
    canvas.width = EXPORT_W;
    canvas.height = EXPORT_H;
    rebuildAllSDF();
    renderer.render(readParams());
    let blobSource = canvas;
    if (ss > 1) {
      const down = document.createElement("canvas");
      down.width = d.w;
      down.height = d.h;
      const ctx = down.getContext("2d") as CanvasRenderingContext2D;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(canvas, 0, 0, d.w, d.h);
      blobSource = down;
    }
    const blob = await new Promise<Blob | null>((resolve) => blobSource.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("PNG encoding failed");
    await downloadBlob(blob, "liquid-glass-" + d.w + "x" + d.h + ".png");
    aiStatusText(tr("liquid_cover_ai_exported", "Exported") + " " + d.w + "×" + d.h + " PNG");
  } catch (e) {
    // aiStatus("error") would show its own key, the model-failure line; the
    // writer has to read what actually failed.
    aiStatusText(tr("liquid_cover_export_failed", "Could not export PNG. Try a smaller output size."));
  } finally {
    applyAspect(DESIGN_W, DESIGN_H);
    rebuildAllSDF();
    renderNow();
    pngExportInFlight = false;
    updateThumbnailPreview();
    setBusy(exportButton, false);
    liquid.hold = false;
    if (liquid.energy > 0) wakeLiquid();
  }
}

function pickVideoMime() {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return "";
  const candidates = [
    'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

function seekMotionVideo(time: number): Promise<void> {
  const video = motionVideo;
  if (!video) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const done = () => {
      video.removeEventListener("seeked", done);
      resolve();
    };
    video.addEventListener("seeked", done, { once: true });
    try {
      video.currentTime = Math.max(0, Math.min(time, video.duration || time || 0));
    } catch (e) {
      video.removeEventListener("seeked", done);
      resolve();
    }
    setTimeout(done, 600);
  });
}

// Stills and motion covers leave through the shared artifact exit.

function downloadBlob(blob: Blob, name: string): boolean | Promise<unknown> {
  const platform = window.AISystem6WebPlatform;
  const saveArtifact = platform && platform.saveArtifact;
  // The export controls only exist on the web desk, which installs this seam;
  // a missing seam is the same broken state the bare property read reported.
  if (!saveArtifact) throw new Error("liquid-cover: the platform has no saveArtifact");
  return saveArtifact({ blob, fileName: name, mimeType: blob.type || "" });
}

async function exportVideo() {
  if (!renderer) return;
  if (typeof MediaRecorder === "undefined" || !canvas.captureStream) {
    aiStatus("motion_unsupported", "Video export is not supported in this browser.");
    return;
  }
  const mimeType = pickVideoMime();
  const duration = motionDurationSeconds();
  const fps = 30;
  const prevMuted = motionVideo ? motionVideo.muted : true;
  const prevPlaybackRate = motionVideo ? motionVideo.playbackRate : 1;
  const prevExportW = EXPORT_W,
    prevExportH = EXPORT_H,
    prevScale = renderScale;
  const exportButton = $("lc-motion-export");
  stopMotionPreview();
  motionExporting = true;
  motionExportProgress = 0;
  setBusy(exportButton, true, tr("liquid_cover_ai_motion_exporting", "Recording video…"));
  try {
    renderScale = 1;
    EXPORT_W = DESIGN_W;
    EXPORT_H = DESIGN_H;
    canvas.width = EXPORT_W;
    canvas.height = EXPORT_H;
    rebuildAllSDF();
    if (motionVideo) {
      await seekMotionVideo(0);
      motionVideo.loop = false;
      motionVideo.playbackRate =
        motionVideo.duration && isFinite(motionVideo.duration)
          ? clampNum(motionVideo.duration / duration, 0.25, 4, 1)
          : 1;
      motionVideo.muted = !$input("lc-motion-audio")?.checked;
      await motionVideo.play().catch(() => {});
    }
    const stream = canvas.captureStream(fps);
    const sourceStream =
      motionVideo && $input("lc-motion-audio")?.checked && typeof motionVideo.captureStream === "function"
        ? motionVideo.captureStream()
        : null;
    if (sourceStream) {
      sourceStream.getAudioTracks().forEach((track) => {
        stream.addTrack(track);
      });
    }
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(
      stream,
      Object.assign({ videoBitsPerSecond: 9000000 }, mimeType ? { mimeType } : {}),
    );
    const stopped = new Promise<void>((resolve) => {
      recorder.ondataavailable = (e: BlobEvent) => {
        if (e.data && e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () => resolve();
    });
    aiStatusText(tr("liquid_cover_ai_motion_exporting", "Recording video…"));
    recorder.start(200);
    const started = performance.now();
    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        motionExportProgress = clampNum((now - started) / (duration * 1000), 0, 1, 0);
        renderNow();
        if (motionExportProgress < 1) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((track) => {
      track.stop();
    });
    const outType = mimeType || (chunks[0] && chunks[0].type) || "video/webm";
    const blob = new Blob(chunks, { type: outType });
    const ext = /mp4/i.test(outType) ? "mp4" : "webm";
    downloadBlob(blob, "liquid-glass-intro-" + DESIGN_W + "x" + DESIGN_H + "." + ext);
    aiStatusText(tr("liquid_cover_ai_motion_exported", "Video exported."));
  } catch (e) {
    aiStatus("motion_error", "Video export failed.");
  } finally {
    if (motionVideo) {
      motionVideo.muted = prevMuted;
      motionVideo.loop = false;
      motionVideo.playbackRate = prevPlaybackRate;
      try {
        motionVideo.pause();
      } catch (e) {
        /* noop */
      }
    }
    motionExporting = false;
    motionExportProgress = 0;
    renderScale = prevScale;
    EXPORT_W = prevExportW;
    EXPORT_H = prevExportH;
    canvas.width = EXPORT_W;
    canvas.height = EXPORT_H;
    rebuildAllSDF();
    renderNow();
    setBusy(exportButton, false);
  }
}

// Downscale the current background to a compact JPEG data URL so a
// vision-capable model can read it (complementary tint / light direction).

function currentBgDataUrl(maxEdge: number): string | null {
  if (!lastBgSource) return null;
  const w = sourceWidth(lastBgSource);
  const h = sourceHeight(lastBgSource);
  if (!w || !h) return null;
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d") as CanvasRenderingContext2D;
  ctx.drawImage(lastBgSource, 0, 0, cw, ch);
  try {
    return c.toDataURL("image/jpeg", 0.85);
  } catch (e) {
    return null;
  }
}

function measureAlphaBounds(alpha: Uint8Array, width: number, height: number): LayerLocalBounds {
  let minX = width,
    minY = height,
    maxX = -1,
    maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((alpha[y * width + x] ?? 0) < 8) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) {
    return { left: -0.05, right: 0.05, bottom: -0.05, top: 0.05 };
  }
  return {
    left: minX / width - 0.5,
    right: (maxX + 1) / width - 0.5,
    bottom: 0.5 - (maxY + 1) / height,
    top: 0.5 - minY / height,
  };
}

function rasterizeLayer(L: GlassLayer, scale: number): RasterizedAlpha {
  const width = Math.round(EXPORT_W * scale),
    height = Math.round(EXPORT_H * scale),
    px = renderScale * scale;
  return L.shape || L.shapeKind
    ? rasterizeShape({
        image: L.shape,
        kind: L.shapeKind,
        width,
        height,
        sizePx: L.fontSize * 2 * px,
        rotationDeg: L.rotation,
      })
    : rasterizeText({
        text: L.text || " ",
        width,
        height,
        fontFamily: L.font,
        fontWeight: L.fontWeight,
        fontSize: L.fontSize * px,
        letterSpacing: L.letterSpacing * px,
        rotationDeg: L.rotation,
      });
}

function rebuildLayerSDF(i: number) {
  if (!renderer) return;
  const L = layers[i];
  if (!L) return;
  supersedeLayerSDF(L);
  const r = rasterizeLayer(L, 1);
  L._localBounds = measureAlphaBounds(r.alpha, r.width, r.height);
  const sdf = alphaToSignedDistance(r.alpha, r.width, r.height, true);
  smoothSDF(sdf, r.width, r.height); // remove EDT facets → smooth, rounded glass edge
  let mn = 0;
  for (let k = 0; k < sdf.length; k++) {
    const value = sdf[k];
    if (value !== undefined && value < mn) mn = value;
  }
  L._strokeHalfPx = -mn; // measured letterform thickness (from the smoothed field), in export px
  renderer.setLayerSDF(i, sdf, r.width, r.height);
}

// a preview-size field takes well under 1 s
const sdfState = new WeakMap<GlassLayer, LayerSdfState>();

// layer -> { gen, shown, settle }
const sdfJobs = new Map<number, SdfWorkerJob>();

// job id -> what the result applies to
const sdfQueued = new Map<GlassLayer, SdfWorkerJob>();

// layer -> next job, posted when its current one returns
let sdfWorker: Worker | null = null,
  sdfWorkerFailed = false,
  sdfJobSeq = 0;

function sdfStateOf(L: GlassLayer) {
  let st = sdfState.get(L);
  if (!st) {
    st = { gen: 0, shown: 0, settle: null };
    sdfState.set(L, st);
  }
  return st;
}

function supersedeLayerSDF(L: GlassLayer) {
  const st = sdfStateOf(L);
  if (st.settle !== null) clearTimeout(st.settle);
  st.settle = null;
  sdfQueued.delete(L);
  st.gen++;
  st.shown = st.gen;
}

function sdfWorkerReady() {
  if (sdfWorker || sdfWorkerFailed) return sdfWorker;
  try {
    sdfWorker = new Worker(lazyScriptUrl("app/features/liquid-cover-sdf.js"));
    sdfWorker.onmessage = onLayerSDFResult;
    sdfWorker.onerror = (event: ErrorEvent) => {
      event.preventDefault();
      dropSdfWorker();
    };
  } catch (e) {
    dropSdfWorker();
  }
  return sdfWorker;
}

function dropSdfWorker() {
  sdfWorkerFailed = true;
  if (sdfWorker) sdfWorker.terminate();
  sdfWorker = null;
  const waiting = new Set([...[...sdfJobs.values()].map((job) => job.layer), ...sdfQueued.keys()]);
  sdfJobs.clear();
  sdfQueued.clear();
  waiting.forEach((L) => {
    const i = layers.indexOf(L);
    if (i >= 0) rebuildLayerSDF(i);
  });
  if (waiting.size) scheduleRender();
}

// How far past the mask the shader reads the field: shadow spread and merge
// distance, both in design px.
function draftMarginPx() {
  const spread = +($input("lc-shadow-expand")?.value || 0);
  const merge = +($input("lc-merge")?.value || 0);
  return (spread + merge) * currentDPR();
}

function requestLayerSDF(i: number, draft: boolean) {
  if (!renderer) return;
  const L = layers[i];
  if (!L) return;
  if (pngExportInFlight || motionExporting || !sdfWorkerReady()) {
    rebuildLayerSDF(i);
    return;
  }
  const st = sdfStateOf(L);
  if (st.settle !== null) clearTimeout(st.settle);
  st.settle = null;
  const scale = draft ? 0.5 : 1;
  const r = rasterizeLayer(L, scale);
  const job: SdfWorkerJob = {
    layer: L,
    gen: ++st.gen,
    bounds: measureAlphaBounds(r.alpha, r.width, r.height),
    exportW: EXPORT_W,
    exportH: EXPORT_H,
    message: {
      alpha: r.alpha.buffer,
      width: r.width,
      height: r.height,
      unit: 1 / scale,
      margin: draft ? Math.ceil(draftMarginPx() * scale) + 4 : -1,
    },
  };
  if ([...sdfJobs.values()].some((pending) => pending.layer === L)) sdfQueued.set(L, job);
  else postLayerSDF(job);
  if (draft) {
    st.settle = setTimeout(() => {
      const at = layers.indexOf(L);
      if (at >= 0) requestLayerSDF(at, false);
    }, SDF_SETTLE_MS);
  }
}

function postLayerSDF(job: SdfWorkerJob): void {
  const id = ++sdfJobSeq;
  sdfJobs.set(id, job);
  const worker = sdfWorker;
  // Every call site has just got a live worker from sdfWorkerReady(); losing it
  // here is the same broken state the bare postMessage reported.
  if (!worker) throw new Error("liquid-cover: the SDF worker is gone");
  worker.postMessage({ id, ...job.message }, [job.message.alpha]);
  setTimeout(() => {
    if (sdfJobs.has(id)) dropSdfWorker();
  }, SDF_WORKER_TIMEOUT_MS);
}

function onLayerSDFResult(event: MessageEvent<SdfWorkerResult>): void {
  const res = event.data;
  const job = sdfJobs.get(res.id);
  if (!job) return;
  sdfJobs.delete(res.id);
  const L = job.layer;
  const i = layers.indexOf(L),
    st = sdfStateOf(L);
  const next = sdfQueued.get(L);
  sdfQueued.delete(L);
  if (next && i >= 0) postLayerSDF(next);
  if (i < 0 || !renderer || job.gen <= st.shown || job.exportW !== EXPORT_W || job.exportH !== EXPORT_H) return;
  st.shown = job.gen;
  L._localBounds = job.bounds;
  L._strokeHalfPx = res.strokeHalfPx;
  renderer.setLayerSDF(i, res.sdf, res.width, res.height);
  scheduleRender();
}

function rebuildAllSDF() {
  layers.forEach((_, i) => {
    rebuildLayerSDF(i);
  });
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// Thickness is the most fragile control: the refraction band grows inward from
// every edge, so a fixed value that exceeds a stroke's half-width collapses the
// clear centre and makes the two edges fight. We keep the user's number as
// intent but never RENDER more than ~92% of the measured letterform half-width,
// so thin fonts and big export sizes can't blow it out.

function effectiveThickness(L: GlassLayer) {
  // Thickness is a PROPORTION of the letterform, not absolute pixels. The slider
  // is "% of the stroke half-width", so the same value gives the same glass on a
  // 100px or a 360px title, on a 1280 or a 6000px canvas — it no longer has to be
  // re-tuned per photo / per size. A fixed pixel thickness ignored font size and
  // the title's scale within the frame, which is exactly why it felt wrong.
  const halfCss = L._strokeHalfPx ? L._strokeHalfPx / currentDPR() : 0;
  const frac = clampNum(L.refThickness, 0, 100, 60) / 100;
  if (!halfCss) return Math.max(2, frac * 18); // pre-measure fallback
  return halfCss * Math.min(frac, 0.96); // never fully fill the stroke (keep a clear centre)
}

// Frost in resolution-independent terms: the slider is "frost at 1080p"; the
// pixel kernel scales with the actual export height (and is hard-capped at the
// shader's MAX_R) so the same value looks identical at 1080p and 4K.
function scaledBlurRadius() {
  const raw = +$req<HTMLInputElement>("lc-blur-radius").value || 0;
  if (raw <= 0) return 0;
  return Math.max(0, Math.min(96, Math.round(raw * (EXPORT_H / 1080))));
}

// Liquid merge groups: top-level glass layers merge with each other; text
// linked inside a shape merges only with its siblings in that shape, so it
// keeps stacking on top of the shape. Solid and hidden layers never merge.
// Value = index of the group's first layer (what the shader expects).

function mergeGroupsFor(list: GlassLayer[]): number[] {
  const firstByKey = new Map<string, number>();
  return list.map((L, i) => {
    if (L.hidden || isSolidLayer(L)) return -1;
    const key = L.parentId || "";
    if (!firstByKey.has(key)) firstByKey.set(key, i);
    return firstByKey.get(key) ?? -1;
  });
}

// Magnification centre per layer. Merged glass is one piece, so every member
// of a group gets the centre of the group's combined bounds — per-member
// centres would bend the magnified backdrop through the bridge.

function layerCenters(list: GlassLayer[], groups: number[]): Array<[number, number]> {
  const boxes = new Map<string, LayerLocalBounds>();
  const keyOf = (i: number) => ((groups[i] ?? -1) >= 0 ? "g" + groups[i] : "l" + i);
  list.forEach((L, i) => {
    const b = worldBounds(L);
    const u = boxes.get(keyOf(i));
    boxes.set(
      keyOf(i),
      u
        ? {
            left: Math.min(u.left, b.left),
            right: Math.max(u.right, b.right),
            bottom: Math.min(u.bottom, b.bottom),
            top: Math.max(u.top, b.top),
          }
        : b,
    );
  });
  return list.map((_L, i) => {
    const b = boxes.get(keyOf(i));
    // Every index above just wrote its box; a miss is a broken invariant, not a
    // centre to invent.
    if (!b) throw new Error("liquid-cover: no bounds for layer " + i);
    return [(b.left + b.right) / 2, (b.bottom + b.top) / 2];
  });
}

// Post Blur shares Frost's resolution-independent scale (value at 1080p).
function scaledPostBlurRadius() {
  const raw = +($input("lc-post-blur")?.value || 0);
  if (raw <= 0) return 0;
  return Math.max(1, Math.min(96, Math.round(raw * (EXPORT_H / 1080))));
}

function readParams(): CoverRenderParams {
  syncRendererPictures();
  const postRadius = scaledPostBlurRadius();
  const mergeK = +($input("lc-merge")?.value || 0);
  const mergeGroups = mergeK > 0 ? mergeGroupsFor(layers) : layers.map(() => -1);
  const magnifyEl = $input("lc-magnify");
  return {
    dpr: currentDPR(),
    layerCount: layers.length,
    offsets: layers.map((L) => (L.hidden ? [10, 10] : [L.cx - 0.5, L.cy - 0.5])),
    layerModes: layers.map((L) => (isSolidLayer(L) ? 1 : 0)),
    mergeGroups,
    mergeK,
    centers: layerCenters(layers, mergeGroups),
    magnify: magnifyEl ? +magnifyEl.value : 1,
    postBlurWeights: postRadius > 0 ? gaussianWeights(postRadius) : null,
    tints: layers.map((L) => {
      const c = hexToRgb(layerColor(L));
      return [c[0], c[1], c[2], L.tintAlpha / 100];
    }),
    thicknesses: layers.map((L) => effectiveThickness(L)),
    plan: COVER_MODEL.compositingPlan({ stack: picStack, glassSlot: picSlot, isReady: pictureReady }),
    bgLayerId: BG_LAYER_ID,
    blurScale: EXPORT_H / 1080,
    refraction: (+$req<HTMLInputElement>("lc-refraction").value || 0) / 50, // 50 = physical n 1.5 dome
    refDispersion: +$req<HTMLInputElement>("lc-dispersion").value,
    lightAngle: (+$req<HTMLInputElement>("lc-light-angle").value * Math.PI) / 180, // direction the light comes from
    lightIntensity: +$req<HTMLInputElement>("lc-light-intensity").value / 100,
    splay: +$req<HTMLInputElement>("lc-splay").value / 100,
    brightness: +$req<HTMLInputElement>("lc-brightness").value / 100,
    saturationFactor: +$req<HTMLInputElement>("lc-saturation").value / 100,
    bodyFactor: glassFx.bodyFactor / 100,
    blurWeights: gaussianWeights(scaledBlurRadius()),
    shadowExpand: +$req<HTMLInputElement>("lc-shadow-expand").value,
    shadowFactor: +$req<HTMLInputElement>("lc-shadow-factor").value / 100,
    // the glass floats: the shadow drops further the softer it spreads
    shadowOffset: [0, -(4 + 0.35 * +$req<HTMLInputElement>("lc-shadow-expand").value)],
    bgZoom: 1,
    bgPan: [0, 0],
    liquidMode: liquidModeValue(),
    liquidGain: liquidGain(),
    waterDepth: LIQUID_WATER_DEPTH,
  };
}

function easeOutCubic(x: number): number {
  return 1 - (1 - clampNum(x, 0, 1, 0)) ** 3;
}

function readParamsAt(progress: number): CoverRenderParams {
  const p = readParams();
  const preset = motionPresetKey();
  if (preset === "none") return p;
  const revealT = clampNum(progress, 0, 1, 0);
  const reveal = easeOutCubic(revealT);
  if (preset === "condense") {
    p.thicknesses = p.thicknesses.map((v) => v * (0.08 + 0.92 * reveal));
    p.refraction *= reveal;
    p.lightIntensity *= reveal;
    p.bodyFactor *= reveal;
    p.magnify = 1 + (p.magnify - 1) * reveal;
    p.shadowFactor *= reveal;
    p.blurWeights = gaussianWeights(Math.min(96, Math.round(scaledBlurRadius() * (1.9 - 0.9 * reveal))));
  } else if (preset === "push") {
    const z = 0.5 - Math.cos(revealT * Math.PI) * 0.5;
    p.bgZoom = 1 + 0.045 * z;
    p.bgPan = [-0.012 * z, 0.006 * z];
    p.lightAngle += (12 * Math.sin(revealT * Math.PI * 2) * Math.PI) / 180;
  } else if (preset === "ripple" && (motionPreviewActive || motionExporting)) {
    // Drops land on the title and the water settles: the last frame is the
    // still cover, so the video ends on exactly what the PNG exports.
    if (!p.liquidMode) {
      p.liquidMode = 1;
      p.liquidGain = liquidGain(0.5);
    }
    p.liquidGain = (p.liquidGain ?? 0) * (1 - smoothstep01(0.62, 1, revealT));
  }
  return p;
}

function smoothstep01(a: number, b: number, x: number): number {
  const k = clampNum((x - a) / (b - a), 0, 1, 0);
  return k * k * (3 - 2 * k);
}

function updateThumbnailPreview() {
  const panel = $("lc-panel-export");
  const preview = $canvas("lc-thumbnail");
  if (!renderer || !canvas || !preview || !panel || panel.hidden || pngExportInFlight) return;
  // Fixed 320px raster; CSS may shrink it in a narrow inspector. Never resize
  // the artboard, change renderScale or touch an export setting here.
  const width = 320;
  const height = Math.max(1, Math.round((width * DESIGN_H) / DESIGN_W));
  if (preview.width !== width || preview.height !== height) {
    preview.width = width;
    preview.height = height;
  }
  const ctx = preview.getContext("2d") as CanvasRenderingContext2D;
  if (!ctx) return;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(canvas, 0, 0, width, height);
}

const liquid: LiquidSurfaceState = {
  frozen: false,
  energy: 0,
  last: 0,
  frameId: 0,
  hold: false,
  seed: 1,
  scripted: null,
};

function liquidModeValue() {
  const modeSelect = $select("lc-liquid-mode");
  const v = modeSelect ? modeSelect.value : "off";
  return v === "glass" ? 1 : v === "cover" ? 2 : 0;
}

function liquidGain(strength?: number) {
  const s = strength == null ? clampNum(controlNumber("lc-liquid-strength"), 0, 100, 50) / 100 : strength;
  return 180 * s;
}

function liquidDropRadius(scale: number): number {
  const px = clampNum(controlNumber("lc-liquid-drop"), 6, 120, 28);
  return (px * (scale || 1)) / Math.max(DESIGN_W, DESIGN_H);
}

function liquidReady() {
  return !!(renderer && renderer.rippleSize(DESIGN_W, DESIGN_H));
}

function liquidLive() {
  return liquidModeValue() > 0 && !liquid.frozen && !motionPreviewActive && !motionExporting;
}

function wakeLiquid() {
  liquid.energy = LIQUID_SETTLE_STEPS;
  if (liquid.frameId || liquid.hold) return;
  liquid.last = performance.now();
  liquid.frameId = requestAnimationFrame(liquidTick);
}

// Runs only while the water still moves (about 15 s after the last drop),
// then stops: a calm cover costs nothing.

function liquidTick(now: number): void {
  liquid.frameId = 0;
  const win = document.querySelector(".liquid-cover-window");
  if (!renderer || liquid.hold || !liquidLive() || (win && win.classList.contains("is-hidden"))) return;
  const stepMs = 1000 / LIQUID_HZ;
  let steps = Math.floor((now - liquid.last) / stepMs);
  if (steps > 4) {
    steps = 4;
    liquid.last = now;
  } else liquid.last += steps * stepMs;
  if (steps > 0) {
    renderer.rippleStep(steps, LIQUID_DAMPING);
    liquid.energy -= steps;
    renderNow();
  }
  if (liquid.energy > 0) liquid.frameId = requestAnimationFrame(liquidTick);
}

function liquidDropAt(p: Point2D, big: boolean): void {
  if (!liquidLive() || !$input("lc-liquid-pointer")?.checked || !liquidReady()) return;
  const r = renderer;
  if (!r) return;
  r.rippleDrop(p.x, p.y, liquidDropRadius(big ? 1.5 : 1), big ? 0.14 : 0.012);
  wakeLiquid();
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function (this: void) {
    a = (a + 0x6d2b79f5) >>> 0;
    let seed = Math.imul(a ^ (a >>> 15), 1 | a);
    seed = (seed + Math.imul(seed ^ (seed >>> 7), 61 | seed)) ^ seed;
    return ((seed ^ (seed >>> 14)) >>> 0) / 4294967296;
  };
}

// A drop on each visible glass layer plus a few smaller ones around it.

function liquidDropPlan(seed: number, spanSteps: number): DropPlanItem[] {
  const rnd = mulberry32(seed);
  const long = Math.max(DESIGN_W, DESIGN_H);

  const drops: DropPlanItem[] = [];
  layers.forEach((L, i) => {
    if (L.hidden || isSolidLayer(L)) return;
    const b = worldBounds(L);
    const hPx = Math.abs(b.top - b.bottom) * DESIGN_H;
    drops.push({
      step: i * 5,
      x: (b.left + b.right) / 2,
      y: (b.bottom + b.top) / 2,
      r: clampNum(hPx * 0.55, 18, 140, 40) / long,
      s: 0.16,
    });
  });
  const extra = Math.max(3, Math.round(spanSteps / 40));
  for (let k = 0; k < extra; k++) {
    drops.push({
      step: 6 + Math.floor(rnd() * spanSteps),
      x: 0.08 + rnd() * 0.84,
      y: 0.1 + rnd() * 0.8,
      r: (10 + rnd() * 26) / long,
      s: 0.04 + rnd() * 0.06,
    });
  }
  return drops.sort((a, b) => a.step - b.step);
}

function liquidRain() {
  if (liquidModeValue() === 0) {
    $req<HTMLSelectElement>("lc-liquid-mode").value = "glass";
    syncLiquidControls();
  }
  if (liquid.frozen) setLiquidFrozen(false);
  if (!liquidReady()) return;
  // the plan's later drops are scheduled into the live loop
  const plan = liquidDropPlan(liquid.seed++, 36);
  const start = performance.now();
  plan.forEach((d) => {
    setTimeout(
      () => {
        if (!liquidLive() || !liquidReady()) return;
        const r = renderer;
        if (!r) return;
        r.rippleDrop(d.x, d.y, d.r, d.s);
        wakeLiquid();
      },
      Math.max(0, d.step * (1000 / LIQUID_HZ) - (performance.now() - start)),
    );
  });
}

function setLiquidFrozen(on: boolean): void {
  liquid.frozen = !!on;
  $("lc-liquid-freeze")?.setAttribute("aria-pressed", on ? "true" : "false");
  if (!on && liquid.energy > 0) wakeLiquid();
}

function liquidCalm() {
  if (renderer) renderer.rippleReset();
  liquid.energy = 0;
  renderNow();
}

function syncLiquidControls() {
  const supported = !renderer || renderer.rippleOK;
  const on = supported && liquidModeValue() > 0;
  const liquidControls: Array<[string, "input" | "button"]> = [
    ["lc-liquid-strength", "input"],
    ["lc-liquid-drop", "input"],
    ["lc-liquid-pointer", "input"],
    ["lc-liquid-freeze", "button"],
    ["lc-liquid-calm", "button"],
  ];
  liquidControls.forEach(([id, kind]) => {
    const el: HTMLButtonElement | HTMLInputElement | null = kind === "button" ? $button(id) : $input(id);
    if (el) el.disabled = !on;
  });
  const mode = $select("lc-liquid-mode");
  if (mode) mode.disabled = !supported;
  const rain = $button("lc-liquid-rain");
  if (rain) rain.disabled = !supported;
  const note = $("lc-liquid-note");
  if (note && !supported)
    note.textContent = tr(
      "liquid_cover_liquid_unsupported",
      "This browser cannot render the water (no float render targets).",
    );
}

// Video: the field is replayed from calm on every run, step by step from the
// motion progress, so preview and export see the same water.

function driveScriptedRipple(progress: number): void {
  if (!liquidReady()) return;
  const r = renderer;
  if (!r) return;
  const duration = motionDurationSeconds();
  const target = Math.round(clampNum(progress, 0, 1, 0) * duration * LIQUID_HZ);
  let s = liquid.scripted;
  if (!s || s.duration !== duration || target < s.step) {
    r.rippleReset();
    const fresh: ScriptedRippleState = {
      duration,
      step: 0,
      next: 0,
      plan: liquidDropPlan(0x5eed, Math.round(duration * LIQUID_HZ * 0.45)),
    };
    liquid.scripted = fresh;
    s = fresh;
  }
  while (s.step < target) {
    while (s.next < s.plan.length) {
      const d = s.plan[s.next];
      if (!d || d.step > s.step) break;
      s.next++;
      r.rippleDrop(d.x, d.y, d.r, d.s);
    }
    r.rippleStep(1, LIQUID_DAMPING);
    s.step++;
  }
}

function renderNow() {
  if (!renderer) return;
  const scripted = motionPresetKey() === "ripple" && (motionPreviewActive || motionExporting);
  if (scripted) driveScriptedRipple(motionProgress());
  else if (liquid.scripted) {
    liquid.scripted = null;
    renderer.rippleReset();
  }
  renderer.render(readParamsAt(motionProgress()));
  updateThumbnailPreview();
}

function scheduleRender() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    renderNow();
    updateSelectionOverlay();
  });
}

// Theme CSS draws each range as a filled track (Classic uses black-white
// System 6 chrome; Liquid Glass uses system-blue). CSS can't compute
// "percent of range filled", so we feed it as the --lc-fill custom property.

function updateSliderFill(el: HTMLInputElement): void {
  const min = el.min === "" ? 0 : +el.min;
  const max = el.max === "" ? 100 : +el.max;
  const pct = max > min ? ((+el.value - min) / (max - min)) * 100 : 0;
  el.style.setProperty("--lc-fill", clampNum(pct, 0, 100, 0) + "%");
}

function syncValueLabels() {
  document.querySelectorAll<HTMLInputElement>("#liquid-cover-app input[type=range]").forEach((el) => {
    const v = $(el.id + "-v");
    // step="any" sliders hold the exact design value (Glass Mix interpolates
    // between stops); the readout shows it to two decimals at most.
    if (v) v.textContent = el.step === "any" ? String(Math.round(+el.value * 100) / 100) : el.value;
    updateSliderFill(el);
  });
}

function loadLayerIntoPanel() {
  const L = selectedLayer();
  $req<HTMLTextAreaElement>("lc-text").value = L.text;
  $req<HTMLSelectElement>("lc-font").value = L.font;
  $req<HTMLInputElement>("lc-font-size").value = String(L.fontSize);
  $req<HTMLInputElement>("lc-font-weight").value = String(L.fontWeight);
  $req<HTMLInputElement>("lc-letter-spacing").value = String(L.letterSpacing);
  $req<HTMLInputElement>("lc-rotation").value = String(L.rotation);
  $req<HTMLInputElement>("lc-thickness").value = String(L.refThickness);
  $req<HTMLInputElement>("lc-layer-solid").checked = isSolidLayer(L);
  $req<HTMLInputElement>("lc-thickness").disabled = isSolidLayer(L) || L.locked;
  $req<HTMLInputElement>("lc-tint-color").value = layerColor(L);
  $req<HTMLInputElement>("lc-tint-alpha").value = String(L.tintAlpha);
  $req<HTMLInputElement>("lc-tint-alpha").disabled = isSolidLayer(L) || L.locked;
  [
    "lc-text",
    "lc-font",
    "lc-font-size",
    "lc-font-weight",
    "lc-letter-spacing",
    "lc-rotation",
    "lc-layer-solid",
    "lc-tint-color",
  ].forEach((id: string) => {
    const el = $control(id);
    if (el) el.disabled = !!L.locked;
  });
  // keep the custom System 6 dropdown's visible label in sync with the value
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
  syncValueLabels();
  syncWorkbenchReadout();
}

function isShapeLayer(L: GlassLayer | null | undefined): boolean {
  return !!(L && (L.shape || L.shapeKind));
}

function worldBounds(L: GlassLayer, cx?: number, cy?: number): LayerLocalBounds {
  const b = L?._localBounds || { left: -0.08, right: 0.08, bottom: -0.08, top: 0.08 };
  const x = cx == null ? L.cx : cx;
  const y = cy == null ? L.cy : cy;
  return {
    left: x + b.left,
    right: x + b.right,
    bottom: y + b.bottom,
    top: y + b.top,
  };
}

function linkedChildren(L: GlassLayer | null | undefined): GlassLayer[] {
  if (!L || !isShapeLayer(L)) return [];
  return layers.filter((item: GlassLayer) => item.parentId === L.id);
}

function linkedFamily(L: GlassLayer | null | undefined): GlassLayer[] {
  if (!L) return [];
  const parent = L.parentId ? layers.find((item: GlassLayer) => item.id === L.parentId) : L;
  if (!parent) return [L];
  return [parent, ...linkedChildren(parent)];
}

function uniqueLayers(items: ReadonlyArray<GlassLayer | null | undefined>): GlassLayer[] {
  return [...new Set(items.filter((item): item is GlassLayer => !!item))];
}

function selectedPositionRoots() {
  const selected = selectedLayersInStack();
  return selected.filter((L) => !L.hidden && !L.locked && (!L.parentId || !selectedLayerIds.has(L.parentId)));
}

function selectedPositionMembers() {
  return uniqueLayers(
    selectedPositionRoots().flatMap((L) => [L, ...linkedChildren(L).filter((child) => !child.hidden)]),
  );
}

function selectedReorderUnit(seed: GlassLayer | undefined) {
  const selected = seed && selectedLayerIds.has(seed.id) ? selectedLayersInStack() : seed ? [seed] : [];
  return uniqueLayers(selected.flatMap((L: GlassLayer) => linkedFamily(L))).sort(
    (a: GlassLayer, b: GlassLayer) => layers.indexOf(a) - layers.indexOf(b),
  );
}

function boundsUnion(items: ReadonlyArray<GlassLayer | LayerLocalBounds>): LayerLocalBounds | null {
  if (!items.length) return null;
  let acc: LayerLocalBounds | null = null;
  for (const item of items) {
    const b = "left" in item ? item : worldBounds(item);
    if (!acc) acc = { ...b };
    else {
      acc.left = Math.min(acc.left, b.left);
      acc.right = Math.max(acc.right, b.right);
      acc.bottom = Math.min(acc.bottom, b.bottom);
      acc.top = Math.max(acc.top, b.top);
    }
  }
  return acc;
}

function unitBoundsForLayer(L: GlassLayer): LayerLocalBounds {
  const bounds = boundsUnion([L, ...linkedChildren(L).filter((child) => !child.hidden)]);
  // The list always holds L itself, so a miss is a broken invariant.
  if (!bounds) throw new Error("liquid-cover: no bounds for layer " + L.id);
  return bounds;
}

function updateSelectionOverlay() {
  const box = $("lc-selection-box");
  if (!box || !canvas) return;
  const glassMembers = selectedPositionMembers();
  const pictureBounds = selectedStackLayers().filter(pictureMovable).map(pictureBoundsUV);
  const bounds = boundsUnion([...glassMembers, ...pictureBounds]);
  if (!bounds || !(glassMembers.length + pictureBounds.length)) {
    box.classList.remove("is-visible", "has-single-transform");
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const parentBox = box.parentElement;
  if (!parentBox) return;
  const shellRect = parentBox.getBoundingClientRect();
  const left = rect.left - shellRect.left + bounds.left * rect.width;
  const top = rect.top - shellRect.top + (1 - bounds.top) * rect.height;
  box.style.setProperty("--lc-selection-left", left + "px");
  box.style.setProperty("--lc-selection-top", top + "px");
  box.style.setProperty("--lc-selection-width", Math.max(1, (bounds.right - bounds.left) * rect.width) + "px");
  box.style.setProperty("--lc-selection-height", Math.max(1, (bounds.top - bounds.bottom) * rect.height) + "px");
  box.classList.add("is-visible");
  box.classList.toggle("has-single-transform", movableItems().length === 1);
}

function setLayerPosition(L: GlassLayer | null | undefined, x: number, y: number, moveChildren: boolean): void {
  if (!L) return;
  const nx = clampNum(x, -0.5, 1.5, L.cx);
  const ny = clampNum(y, -0.5, 1.5, L.cy);
  const dx = nx - L.cx;
  const dy = ny - L.cy;
  L.cx = nx;
  L.cy = ny;
  if (moveChildren && (dx || dy)) {
    linkedChildren(L).forEach((child) => {
      child.cx = clampNum(child.cx + dx, -0.5, 1.5, child.cx);
      child.cy = clampNum(child.cy + dy, -0.5, 1.5, child.cy);
    });
  }
}

function selectedMoveUnit() {
  return selectedReorderUnit(layers[sel]);
}

function canMoveSelected(direction: string): boolean {
  const unit = selectedMoveUnit();
  const indices = unit.map((L) => layers.indexOf(L));
  if (direction === "up") return Math.max(...indices) < layers.length - 1;
  return Math.min(...indices) > 0;
}

function moveSelectedLayer(where: string): void {
  if (stackFocus()) {
    moveSelectedStack(where);
    return;
  }
  const selected = layers[sel];
  if (!selected || selected.locked || layers.length < 2) return;
  const unit = selectedMoveUnit();
  const indices = unit.map((L) => layers.indexOf(L)).sort((a, b) => a - b);
  if (where === "up" && Math.max(...indices) >= layers.length - 1) return;
  if (where === "down" && Math.min(...indices) <= 0) return;
  beginHistory("liquid_cover_reorder_action", "Reorder layers");
  const first = Math.min(...indices);
  const rest = layers.filter((L) => !unit.includes(L));
  let insertAt = first;
  if (where === "top") insertAt = rest.length;
  if (where === "bottom") insertAt = 0;
  if (where === "up") insertAt = Math.min(rest.length, first + 1);
  if (where === "down") insertAt = Math.max(0, first - 1);
  layers.length = 0;
  rest.slice(0, insertAt).forEach((L) => {
    layers.push(L);
  });
  unit.forEach((L) => {
    layers.push(L);
  });
  rest.slice(insertAt).forEach((L) => {
    layers.push(L);
  });
  sel = layers.indexOf(selected);
  rebuildAllSDF();
  renderLayerList();
  loadLayerIntoPanel();
  scheduleRender();
  commitHistory();
}

function addTextInsideSelectedShape() {
  const shape = layers[sel];
  if (!shape || !isShapeLayer(shape) || layers.length >= MAX_LAYERS) return;
  beginHistory("liquid_cover_add_action", "Add layer");
  const textLayer = makeLayer({
    parentId: shape.id,
    text: tr("liquid_cover_inside_text_default", "Text"),
    fontSize: clampNum(shape.fontSize * 0.42, 48, 150, 72),
    cx: shape.cx,
    cy: shape.cy,
    renderMode: "solid",
    solidColor: "#ffffff",
    refThickness: shape.refThickness,
  });
  layers.splice(sel + 1, 0, textLayer);
  selectOnly(layers.indexOf(textLayer));
  rebuildAllSDF();
  loadLayerIntoPanel();
  renderLayerList();
  setInspectorPanel("layers");
  scheduleRender();
  commitHistory();
}

function removeSelectedLayer() {
  if (stackFocus()) {
    removeSelectedStack();
    return;
  }
  const removed = selectedLayersInStack().filter((L) => !L.locked);
  if (!removed.length || layers.length - removed.length < 1) return;
  beginHistory("liquid_cover_delete_action", "Delete layer");
  const removedIds = new Set(removed.map((L) => L.id));
  const remaining = layers.filter((L) => !removedIds.has(L.id));
  remaining.forEach((L: GlassLayer) => {
    if (L.parentId && removedIds.has(L.parentId)) L.parentId = null;
  });
  layers.length = 0;
  remaining.forEach((L) => {
    layers.push(L);
  });
  selectedLayerIds.clear();
  sel = Math.min(sel, layers.length - 1);
  const remainingSel = layers[sel];
  if (remainingSel) selectedLayerIds.add(remainingSel.id);
  rebuildAllSDF();
  loadLayerIntoPanel();
  renderLayerList();
  setInspectorPanel(isShapeLayer(layers[sel]) ? "glass" : "layers");
  scheduleRender();
  commitHistory();
}

function layerDisplayName(L: GlassLayer) {
  const fallback = isShapeLayer(L) ? tr("liquid_cover_layer_shape", "Shape") : tr("liquid_cover_layer_text", "Text");
  return (L.name || (L.text || "").split("\n")[0] || fallback).slice(0, 40);
}

function duplicateSelectedLayers() {
  if (stackFocus()) {
    duplicateSelectedStack();
    return;
  }
  if (layers.length >= MAX_LAYERS) return;
  const current = layers[sel];
  const source = selectedReorderUnit(current);
  const capacity = MAX_LAYERS - layers.length;
  const copiesFrom: GlassLayer[] = source.length <= capacity ? source : current ? [current] : [];
  if (!copiesFrom.length) return;
  beginHistory("liquid_cover_duplicate_action", "Duplicate layer");
  const idMap = new Map<string, string>();
  const copies = copiesFrom.map((L: GlassLayer) => {
    const sourceCopy: Partial<GlassLayer> = { ...cloneLayerForHistory(L) };
    delete sourceCopy.id;
    const copy = makeLayer({
      ...sourceCopy,
      name: L.name,
      cx: clampNum(L.cx + 16 / DESIGN_W, -0.5, 1.5, L.cx),
      cy: clampNum(L.cy - 16 / DESIGN_H, -0.5, 1.5, L.cy),
      hidden: false,
      locked: false,
    });
    idMap.set(L.id, copy.id);
    return copy;
  });
  copies.forEach((copy: GlassLayer, index: number) => {
    const originalParent = copiesFrom[index]?.parentId ?? null;
    copy.parentId = (originalParent && idMap.get(originalParent)) || null;
  });
  copies.forEach((copy: GlassLayer) => {
    layers.push(copy);
  });
  selectedLayerIds.clear();
  copies.forEach((copy: GlassLayer) => {
    selectedLayerIds.add(copy.id);
  });
  sel = indexOfLayer(copies[copies.length - 1]);
  rebuildAllSDF();
  renderLayerList();
  loadLayerIntoPanel();
  setInspectorPanel(isShapeLayer(layers[sel]) ? "glass" : "layers");
  scheduleRender();
  commitHistory();
}

// The stack is in focus when a picture or adjustment is selected and no glass layer is.
function stackFocus() {
  return !!selStack && selectedStackIds.has(selStack) && !selectedLayerIds.size;
}

function canMoveStack(direction: string): boolean {
  const S = primaryStackLayer();
  if (!S || S.locked || S.id === BG_LAYER_ID) return false;
  const i = picStack.indexOf(S);
  return direction === "up" ? i < picStack.length - 1 || i === picSlot - 1 : i > 1 || i === picSlot;
}

function renderLayerList() {
  ensureSelection();
  if (layersPanel) layersPanel.render();
  const stackMode = stackFocus();
  const removableGlass = selectedLayersInStack().filter((L) => !L.locked).length;
  const removableStack = selectedStackLayers().filter((S) => S.id !== BG_LAYER_ID && !S.locked).length;
  const layersFull = layers.length >= MAX_LAYERS;
  $req<HTMLButtonElement>("lc-del-layer").disabled = stackMode
    ? !removableStack
    : !removableGlass || layers.length - removableGlass < 1;
  $req<HTMLButtonElement>("lc-duplicate-layer").disabled = stackMode ? !removableStack : layersFull;
  $req<HTMLButtonElement>("lc-add-layer").disabled = layersFull;
  [
    "lc-add-layer",
    "lc-duplicate-layer",
    "lc-add-shape",
    "lc-shape-circle",
    "lc-shape-squircle",
    "lc-shape-capsule",
    "lc-add-inside-text",
  ].forEach((id) => {
    const b = $(id);
    if (!b) return;
    if (layersFull && !(stackMode && id === "lc-duplicate-layer"))
      b.dataset.balloonHelpDisabled = "balloon_cover_layers_full";
    else if (b.dataset.balloonHelpDisabled === "balloon_cover_layers_full") {
      delete b.dataset.balloonHelpDisabled;
    }
  });
  ["lc-add-shape", "lc-shape-circle", "lc-shape-squircle", "lc-shape-capsule"].forEach((id: string) => {
    const b = $button(id);
    if (b) b.disabled = layersFull;
  });
  $req<HTMLButtonElement>("lc-add-inside-text").disabled = stackMode || !isShapeLayer(layers[sel]) || layersFull;
  const primaryLocked = !!layers[sel]?.locked;
  $req<HTMLButtonElement>("lc-layer-bottom").disabled = stackMode
    ? !canMoveStack("down")
    : primaryLocked || !canMoveSelected("down");
  $req<HTMLButtonElement>("lc-layer-down").disabled = stackMode
    ? !canMoveStack("down")
    : primaryLocked || !canMoveSelected("down");
  $req<HTMLButtonElement>("lc-layer-up").disabled = stackMode
    ? !canMoveStack("up")
    : primaryLocked || !canMoveSelected("up");
  $req<HTMLButtonElement>("lc-layer-top").disabled = stackMode
    ? !canMoveStack("up")
    : primaryLocked || !canMoveSelected("up");
  const movable = movableItems().length;
  document.querySelectorAll<HTMLButtonElement>(".lc-align-selection .btn").forEach((b) => {
    b.disabled = movable < 2;
  });
  document.querySelectorAll<HTMLButtonElement>(".lc-distribute-selection .btn").forEach((b) => {
    b.disabled = movable < 3;
  });
  const exportBtn = $button("lc-export");
  if (exportBtn) {
    const hasScene = !!lastBgSource || layers.some((layer) => String(layer?.text || "").trim());
    exportBtn.disabled = !hasScene;
    exportBtn.dataset.balloonHelpDisabled = "balloon_cover_needs_image";
  }
  syncWorkbenchReadout();
  updateSelectionOverlay();
}

function addBuiltinShape(kind: BuiltinShapeKind, labelKey: string, fallback: string): void {
  if (layers.length >= MAX_LAYERS) return;
  beginHistory("liquid_cover_add_action", "Add layer");
  layers.push(
    makeLayer({
      shapeKind: kind,
      renderMode: "glass",
      text: tr(labelKey, fallback),
      cx: 0.5,
      cy: Math.max(0.15, 0.5 - (layers.length - 1) * 0.18),
    }),
  );
  selectOnly(layers.length - 1);
  rebuildLayerSDF(sel);
  loadLayerIntoPanel();
  renderLayerList();
  setInspectorPanel("glass");
  scheduleRender();
  commitHistory();
}

function buildBgRow() {
  const row = $("lc-bg-row");
  if (!row) return;
  row.replaceChildren();
  BG_URLS.forEach((url, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "lc-bg-item" + (i === activeBg ? " is-active" : "");
    b.style.backgroundImage = "url(" + url + ")";
    b.setAttribute("aria-label", tr("liquid_cover_background", "Background") + " " + (i + 1));
    b.setAttribute("aria-pressed", i === activeBg ? "true" : "false");
    // hide the swatch if that photo isn't present on disk
    const probe = new Image();
    probe.onerror = () => {
      b.style.display = "none";
    };
    probe.src = url;
    b.addEventListener("click", () => {
      activeBg = i;
      Array.from(row.children).forEach((x, j) => {
        const active = j === i;
        x.classList.toggle("is-active", active);
        x.setAttribute("aria-pressed", active ? "true" : "false");
      });
      setBgFromUrl(url);
    });
    row.appendChild(b);
  });
}

function loadImageFile(file: File, cb: (image: HTMLImageElement) => void): void {
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    URL.revokeObjectURL(url);
    cb(img);
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}

// A cut-out exported from the background photo keeps that photo's aspect
// ratio; that is the signal to register it to the backdrop. A subject
// cropped to its own bounds has some other aspect and is placed freely.

function subjectMatchesBackdrop(img: HTMLImageElement): boolean {
  const bg = lastStillBgSource;
  const bw = sourceWidth(bg),
    bh = sourceHeight(bg);
  const fw = img.naturalWidth || img.width,
    fh = img.naturalHeight || img.height;
  if (!bw || !bh || !fw || !fh) return false;
  return Math.abs(fw / fh / (bw / bh) - 1) < 0.015;
}

function pointerToUV(e: MouseEvent): Point2D {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width, y: 1 - (e.clientY - r.top) / r.height };
}

function layerAtPoint(point: Point2D): number {
  for (let i = layers.length - 1; i >= 0; i--) {
    const L = layers[i];
    if (!L || L.hidden || L.locked) continue;
    const b = worldBounds(L);
    if (point.x >= b.left && point.x <= b.right && point.y >= b.bottom && point.y <= b.top) return i;
  }
  return -1;
}

function marqueeBounds(start: Point2D, end: Point2D): LayerLocalBounds {
  return {
    left: Math.min(start.x, end.x),
    right: Math.max(start.x, end.x),
    bottom: Math.min(start.y, end.y),
    top: Math.max(start.y, end.y),
  };
}

function boundsIntersect(a: LayerLocalBounds, b: LayerLocalBounds): boolean {
  return a.left <= b.right && a.right >= b.left && a.bottom <= b.top && a.top >= b.bottom;
}

function showSelectionMarquee(bounds: LayerLocalBounds): void {
  const marquee = $("lc-selection-marquee");
  if (!marquee || !canvas) return;
  const rect = canvas.getBoundingClientRect();
  const parentBox = marquee.parentElement;
  if (!parentBox) return;
  const shellRect = parentBox.getBoundingClientRect();
  marquee.style.setProperty("--lc-marquee-left", rect.left - shellRect.left + bounds.left * rect.width + "px");
  marquee.style.setProperty("--lc-marquee-top", rect.top - shellRect.top + (1 - bounds.top) * rect.height + "px");
  marquee.style.setProperty("--lc-marquee-width", (bounds.right - bounds.left) * rect.width + "px");
  marquee.style.setProperty("--lc-marquee-height", (bounds.top - bounds.bottom) * rect.height + "px");
  marquee.classList.add("is-visible");
}

function clearSelectionMarquee() {
  $("lc-selection-marquee")?.classList.remove("is-visible");
}

function showAlignmentGuides(guideX: number | null, guideY: number | null): void {
  const guides = $("lc-alignment-guides");
  if (!guides || !canvas) return;
  const rect = canvas.getBoundingClientRect();
  const shellRect = guides.getBoundingClientRect();
  guides.classList.toggle("has-x", guideX != null);
  guides.classList.toggle("has-y", guideY != null);
  if (guideX != null) guides.style.setProperty("--lc-guide-x", rect.left - shellRect.left + guideX * rect.width + "px");
  if (guideY != null)
    guides.style.setProperty("--lc-guide-y", rect.top - shellRect.top + (1 - guideY) * rect.height + "px");
}

function clearAlignmentGuides() {
  const guides = $("lc-alignment-guides");
  if (!guides) return;
  guides.classList.remove("has-x", "has-y");
}

// ------------------------------------------------------------------
// 4) The cover as a document: a stack of pictures, saved to the desk
// ------------------------------------------------------------------
// The glass layers above keep their own list and their own renderer path.
// This section is everything else a cover holds: pictures (a background, a
// subject, anything the writer brings), adjustment layers, cut-out masks, the
// canvas variants, and the document that carries them to the desk and back.
// The compositing plan (liquid-cover-model.js) says in what order they are
// drawn; the renderer draws exactly that, for the preview and the export alike.
const maskVersions = new Map<string, Map<number, Uint8Array>>();

let coverSaving = false;

function pictureReady(layer: CoverStackLayer): boolean {
  if (layer.id === BG_LAYER_ID) return true;
  if (!renderer || !renderer.hasPicture(layer.id)) return false;
  // Only a picture carries a mask; an adjustment layer is ready once drawn.
  if (layer.kind !== "picture") return true;
  return !layer.maskId || renderer.masks.has(layer.id);
}

function stackLayerById(id: string): CoverStackLayer | null {
  return picStack.find((S: CoverStackLayer) => S.id === id) ?? null;
}

// The adjustment ranges are a closed table; the model's own fallback is
// [0, 1] for a key it does not know.
function adjustRange(key: CoverAdjustField): readonly [number, number] {
  return COVER_MODEL.ADJUST_RANGES[key] ?? [0, 1];
}

function selectedStackLayers() {
  return picStack.filter((S) => selectedStackIds.has(S.id));
}

function primaryStackLayer() {
  return stackLayerById(selStack);
}

function selectOnlyStack(id: string): void {
  selectedLayerIds.clear();
  selectedStackIds.clear();
  selectedStackIds.add(id);
  selStack = id;
}

function newPicId() {
  return "lc-pic-" + nextPicId++;
}

function makeBackgroundLayer(): CoverStackLayer {
  const layer = COVER_MODEL.normalizeStackLayer({
    id: BG_LAYER_ID,
    kind: "picture",
    role: "background",
    placement: "cover",
  });
  if (!layer) throw new Error("liquid-cover: the background layer could not be normalized");
  return layer;
}

function stackLayerName(S: CoverStackLayer) {
  if (S.name) return S.name;
  if (S.id === BG_LAYER_ID) return tr("liquid_cover_background", "Background");
  if (S.kind === "adjust") return tr("liquid_cover_adjust_" + S.adjust.type, ADJUST_FALLBACK[S.adjust.type]);
  return S.role === "subject"
    ? tr("liquid_cover_subject_layer", "Subject")
    : tr("liquid_cover_picture_layer", "Picture");
}

function coverAspectOf(image: SizedImageSource | null | undefined): number {
  return sourceWidth(image) / Math.max(1, sourceHeight(image));
}

// ---- masks: a cut-out is the picture, a mask and a transform, kept apart ----

function maskPlane(canvas: HTMLCanvasElement): Uint8Array {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  // The mask canvases in this window always have a 2d context; losing it is the
  // same broken read the bare property access reported.
  if (!context) throw new Error("liquid-cover: no 2d context for the mask");
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const plane = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < plane.length; i++) plane[i] = data[i * 4] ?? 0;
  return plane;
}

function writeMaskPlane(canvas: HTMLCanvasElement, plane: Uint8Array): void {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("liquid-cover: no 2d context for the mask");
  const pixels = context.createImageData(canvas.width, canvas.height);
  for (let i = 0; i < plane.length; i++) {
    const value = plane[i] ?? 0;
    pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = value;
    pixels.data[i * 4 + 3] = 255;
  }
  context.putImageData(pixels, 0, 0);
}

function rememberMaskVersion(id: string, rev: number, canvas: HTMLCanvasElement): void {
  let versions = maskVersions.get(id);
  if (!versions) {
    versions = new Map<number, Uint8Array>();
    maskVersions.set(id, versions);
  }
  versions.set(rev, maskPlane(canvas));
  while (versions.size > MASK_VERSION_LIMIT) {
    const oldest = versions.keys().next().value;
    if (oldest === undefined) break;
    versions.delete(oldest);
  }
}

function applyMaskVersion(id: string, rev: number): void {
  const media = picMedia.get(id);
  const plane = maskVersions.get(id)?.get(rev);
  if (!media || !media.mask || !plane || plane.length !== media.mask.width * media.mask.height) return;
  writeMaskPlane(media.mask, plane);
  media.maskRev = rev;
  media.maskDirty = true;
}

function maskCanvasFromImage(image: HTMLImageElement | HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = sourceWidth(image);
  c.height = sourceHeight(image);
  (c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D).drawImage(image, 0, 0);
  return c;
}

// Put every picture the stack names into the renderer, and bring each mask to
// the revision the layer says it is at. Cheap and idempotent: it runs before
// every render, after every restore and after the renderer is rebuilt.
function syncRendererPictures() {
  const r = renderer;
  if (!r) return;
  picStack.forEach((S: CoverStackLayer) => {
    if (S.kind !== "picture" || S.id === BG_LAYER_ID) return;
    const media = picMedia.get(S.id);
    if (!media) return;
    if (media.image && !r.hasPicture(S.id)) r.setPicture(S.id, media.image);
    if (media.mask) {
      const wanted = S.maskRev || 0;
      if ((media.maskRev || 0) !== wanted) applyMaskVersion(S.id, wanted);
      if (media.maskDirty || !r.masks.has(S.id)) {
        r.setMask(S.id, media.mask);
        media.maskDirty = false;
      }
    }
  });
}

// ---- assets: the pictures live in the one picture store ----
const editAssets = () => window.AISystem6EditAssets as EditAssetsApi | undefined;

function ensureCoverId() {
  if (!cover.id) cover.id = crypto.randomUUID();
  return cover.id;
}

function coverProject() {
  return typeof getActiveProject === "function" ? getActiveProject() : null;
}

function fileFromImage(image: HTMLImageElement, name: string): Promise<File> {
  return new Promise<File>((resolve, reject) => {
    const c = document.createElement("canvas");
    c.width = sourceWidth(image);
    c.height = sourceHeight(image);
    (c.getContext("2d") as CanvasRenderingContext2D).drawImage(image, 0, 0);
    c.toBlob(
      (blob) =>
        blob
          ? resolve(new File([blob], (name || "picture") + ".png", { type: "image/png" }))
          : reject(new Error("encode")),
      "image/png",
    );
  });
}

// A picture used by an unsaved cover is the editor's working material: staged
// under this cover, out of the Picture Album and out of a backup until the
// writer saves. A picture that already lives in the album is only referenced.

/** What the stagers need from a picture: its pixels, and its file if it has one. */
interface PictureSource {
  image: HTMLImageElement | null;
  file?: File | null | undefined;
}

// The shared image library owns the record shape and answers `unknown[]`; this
// window narrows the one field it relies on before handing it on.
function stagedDeskRecord(value: unknown): DeskRecord | null {
  if (!value || typeof value !== "object") return null;
  const id = "id" in value ? value.id : undefined;
  if (typeof id !== "string" || !id) return null;
  return { ...value, id };
}

async function stageCoverPicture(
  source: PictureSource,
  role: string,
  order: number,
  name: string,
  id: string | undefined,
): Promise<CoverAssetRecord | null> {
  const project = coverProject();
  const assets = editAssets();
  if (!project || !assets || typeof buildImageAttachments !== "function") return null;
  const sourceImage = source.image;
  // A picture whose bytes are gone has nothing to encode; the save reports the
  // failure the bare drawImage call used to raise.
  if (!sourceImage) throw new Error("liquid-cover: the picture has no image to stage");
  const file = source.file || (await fileFromImage(sourceImage, name));
  const built = await buildImageAttachments([file], { projectId: project.id, surface: "liquidCover", limit: 1 });
  const record = stagedDeskRecord(built[0]);
  if (!record) return null;
  // The layer named this id before the picture was stored, so the layer
  // never has to change when the picture is.
  if (id) record.id = id;
  const staged = assets.stageAsset(record, {
    app: "liquidCover",
    fileId: cover.fileId,
    group: ensureCoverId(),
    role,
    order,
  });
  assets.saveStaged([staged]);
  return staged;
}

async function ensureStaged(
  assetId: string,
  source: PictureSource | undefined,
  role: string,
  order: number,
  name: string,
): Promise<void> {
  if (!assetId || !source || (typeof imageAttachmentById === "function" && imageAttachmentById(assetId))) return;
  await stageCoverPicture(source, role, order, name, assetId);
}

async function stageMaskPicture(layer: CoverPictureLayer, canvas: HTMLCanvasElement): Promise<string> {
  const project = coverProject();
  if (!project || !editAssets()) return layer.maskId || "";
  const dataUrl = canvas.toDataURL("image/png");
  const existing = typeof imageAttachmentById === "function" ? imageAttachmentById(layer.maskId) : null;
  if (existing) {
    saveImageAttachments([
      {
        ...existing,
        originalDataUrl: dataUrl,
        previewDataUrl: dataUrl,
        width: canvas.width,
        height: canvas.height,
        size: Math.ceil(dataUrl.length * 0.75),
      },
    ]);
    return existing.id ?? "";
  }
  const record: DeskRecord = {
    id: layer.maskId || crypto.randomUUID(),
    projectId: project.id,
    surface: "liquidCover",
    name: (layer.name || "cut-out") + " mask",
    alt: "",
    type: "image/png",
    size: Math.ceil(dataUrl.length * 0.75),
    originalDataUrl: dataUrl,
    previewDataUrl: dataUrl,
    width: canvas.width,
    height: canvas.height,
    previewWidth: canvas.width,
    previewHeight: canvas.height,
    previewSize: Math.ceil(dataUrl.length * 0.75),
    createdAt: new Date().toISOString(),
  };
  const assets = editAssets();
  const staged = assets?.stageAsset(record, {
    app: "liquidCover",
    fileId: cover.fileId,
    group: ensureCoverId(),
    role: "cutout-mask",
    order: picStack.indexOf(layer),
  });
  if (!staged) return "";
  assets?.saveStaged([staged]);
  return staged.id;
}

async function imageFromAsset(assetId: string): Promise<HTMLImageElement> {
  const record = typeof imageAttachmentById === "function" ? imageAttachmentById(assetId) : null;
  const src = record && (record.originalDataUrl || record.previewDataUrl || record.dataUrl);
  if (!src) throw new Error("missing-asset");
  return loadImageFromDataUrl(String(src));
}

// ---- pictures and adjustments on the stack ----

interface AddPictureOptions {
  role?: string | undefined;
  name?: string | undefined;
  file?: File | null | undefined;
  assetId?: string | undefined;
}

function addPictureLayer(image: HTMLImageElement, options: AddPictureOptions = {}): CoverStackLayer | null {
  if (!renderer) return null;
  const role = options.role === "layer" ? "layer" : "subject";
  const registered = role === "subject" && subjectMatchesBackdrop(image);
  const layer = COVER_MODEL.normalizeStackLayer({
    id: newPicId(),
    kind: "picture",
    role,
    name: options.name || "",
    assetId: options.assetId || crypto.randomUUID(),
    placement: registered ? "registered" : "free",
    x: 0.5,
    y: 0.5,
    scale: registered ? 1 : Math.min(1, DESIGN_W / DESIGN_H / coverAspectOf(image)),
  });
  if (!layer || layer.kind !== "picture") return null;
  picMedia.set(layer.id, { image, file: options.file || null, mask: null, maskRev: 0, maskDirty: false });
  renderer.setPicture(layer.id, image);
  picStack.push(layer);
  selectOnlyStack(layer.id);
  if (!options.assetId && coverProject()) {
    ensureStaged(
      layer.assetId,
      picMedia.get(layer.id),
      role === "subject" ? "cover-subject" : "cover-layer",
      picStack.length,
      layer.name,
    ).catch(() => aiStatusText(tr("liquid_cover_stage_failed", "This picture could not be kept with the cover.")));
  }
  return layer;
}

function finishStackEdit(inspectorPanel: string = "stack"): void {
  renderLayerList();
  renderStackInspector();
  syncSubjectControls();
  setInspectorPanel(inspectorPanel);
  scheduleRender();
}

function addPictureFromFile(file: File, role: string = "subject"): void {
  loadImageFile(file, (image) => {
    runHistoryAction("liquid_cover_subject_action", "Place picture", () => {
      addPictureLayer(image, { role, name: (file.name || "").replace(/\.[^.]+$/, "").slice(0, 40), file });
      finishStackEdit();
    });
  });
}

async function addAlbumPicture(attachmentId: string, as: string = "subject"): Promise<boolean> {
  const record = typeof imageAttachmentById === "function" ? imageAttachmentById(attachmentId) : null;
  if (!record) {
    aiStatusText(tr("liquid_cover_album_missing", "That picture is no longer in the album."));
    return false;
  }
  let image: HTMLImageElement;
  try {
    image = await imageFromAsset(attachmentId);
  } catch {
    aiStatusText(tr("liquid_cover_album_unreadable", "That picture could not be read."));
    return false;
  }
  if (!renderer) return false;
  const name = String(record.name || "")
    .replace(/\.[^.]+$/, "")
    .slice(0, 40);
  if (as === "background") {
    runHistoryAction("liquid_cover_subject_action", "Place picture", () => {
      clearMotionVideo(false);
      activeBg = -1;
      setBackgroundPicture(image, { kind: "asset", assetId: attachmentId, name: record.name });
    });
  } else {
    runHistoryAction("liquid_cover_subject_action", "Place picture", () => {
      addPictureLayer(image, { role: "subject", name, assetId: attachmentId });
      finishStackEdit();
    });
  }
  aiStatusText(tr("liquid_cover_album_added", "Added from the Picture Album: {0}", name || record.name));
  return true;
}

// The base background. A built-in photo is a URL; a chosen one is a picture
// in the store (or, with no project mounted, held here until there is one).

interface BackgroundStateInput {
  kind: CoverBgState["kind"];
  url?: string | undefined;
  assetId?: string | undefined;
  name?: string | undefined;
}

function setBackgroundPicture(image: HTMLImageElement, state: BackgroundStateInput): void {
  bgState.kind = state.kind;
  bgState.url = state.url || "";
  bgState.assetId = state.assetId || "";
  currentBgUrl = null;
  document.querySelectorAll<HTMLElement>("#lc-bg-row .lc-bg-item").forEach((item) => {
    item.classList.remove("is-active");
    item.setAttribute("aria-pressed", "false");
  });
  setBg(image);
  const name = $("lc-bg-name");
  if (name && state.name) {
    name.removeAttribute("data-i18n");
    name.textContent = state.name;
  }
}

function restoreBackgroundState(state: CoverHistorySnapshot): void {
  const next = state.bgState || { kind: "builtin", url: state.currentBgUrl || "", assetId: "" };
  const same = next.kind === bgState.kind && next.url === bgState.url && next.assetId === bgState.assetId;
  if (same) {
    if (state.currentBgUrl && state.currentBgUrl !== currentBgUrl && next.kind === "builtin")
      setBgFromUrl(state.currentBgUrl);
    return;
  }
  if (next.kind === "builtin") {
    setBgFromUrl(next.url || state.currentBgUrl || "");
  } else if (next.kind === "asset") {
    const held = localBackgrounds.get(next.assetId);
    if (held) {
      setBackgroundPicture(held.image, next);
      return;
    }
    bgState.kind = "asset";
    bgState.url = "";
    bgState.assetId = next.assetId;
    currentBgUrl = null;
    imageFromAsset(next.assetId)
      .then((image) => {
        if (bgState.assetId === next.assetId) setBg(image);
      })
      .catch(() => {
        aiStatusText(tr("liquid_cover_album_unreadable", "That picture could not be read."));
      });
  }
}

function addAdjustmentLayer(type: CoverAdjustType) {
  if (!COVER_MODEL.ADJUST_TYPES.includes(type)) return;
  runHistoryAction("liquid_cover_add_action", "Add layer", () => {
    const base = primaryStackLayer();
    const defaults = COVER_MODEL.ADJUST_DEFAULTS[type];
    const layer = COVER_MODEL.normalizeStackLayer({
      id: newPicId(),
      kind: "adjust",
      adjust: { type, ...defaults, ...(type === "blur" ? { radius: 8 } : {}) },
    });
    if (!layer) return;
    // Above the selected layer, so it changes that layer and everything under
    // it; with nothing selected it goes on top and changes the whole cover.
    if (base) {
      const at = picStack.indexOf(base) + 1;
      picStack.splice(at, 0, layer);
      if (at <= picSlot) picSlot++;
    } else {
      picStack.push(layer);
    }
    selectOnlyStack(layer.id);
    finishStackEdit();
  });
  aiStatusText(tr("liquid_cover_adjust_added", "Adjustment added. It changes every layer beneath it."));
}

function removeSelectedStack() {
  const doomed = selectedStackLayers().filter((S) => S.id !== BG_LAYER_ID && !S.locked);
  if (!doomed.length) return false;
  runHistoryAction("liquid_cover_delete_action", "Delete layer", () => {
    doomed.forEach((S) => {
      const at = picStack.indexOf(S);
      if (at < picSlot) picSlot--;
      picStack.splice(at, 1);
      if (renderer) renderer.removePicture(S.id);
    });
    selectedStackIds.clear();
    selStack = "";
    selectOnly(Math.min(sel, layers.length - 1));
    renderLayerList();
    loadLayerIntoPanel();
    renderStackInspector();
    syncSubjectControls();
    setInspectorPanel(isShapeLayer(layers[sel]) ? "glass" : "layers");
    scheduleRender();
  });
  return true;
}

function duplicateSelectedStack() {
  const sources = selectedStackLayers().filter((S) => S.id !== BG_LAYER_ID);
  if (!sources.length) return false;
  runHistoryAction("liquid_cover_duplicate_action", "Duplicate layer", () => {
    selectedStackIds.clear();
    sources.forEach((S) => {
      const copy = cloneStackLayer(S);
      copy.id = newPicId();
      copy.name = S.name ? S.name + " 2" : "";
      copy.locked = false;
      if (copy.kind === "picture" && copy.placement === "free") {
        copy.x = clampNum(copy.x + 16 / DESIGN_W, -1, 2, copy.x);
        copy.y = clampNum(copy.y - 16 / DESIGN_H, -1, 2, copy.y);
      }
      const media = picMedia.get(S.id);
      if (media) {
        const mask = media.mask ? maskCanvasFromImage(media.mask) : null;
        picMedia.set(copy.id, { image: media.image, file: media.file, mask, maskRev: 0, maskDirty: !!mask });
        if (copy.kind === "picture") copy.maskRev = 0;
        if (mask) rememberMaskVersion(copy.id, 0, mask);
        if (renderer && media.image) renderer.setPicture(copy.id, media.image);
      }
      const at = picStack.indexOf(S) + 1;
      picStack.splice(at, 0, copy);
      if (at <= picSlot) picSlot++;
      selectedStackIds.add(copy.id);
      selStack = copy.id;
    });
    selectedLayerIds.clear();
    finishStackEdit();
  });
  return true;
}

// Up / down / top / bottom for stack layers. The glass band is one step: a
// picture passes over all the glass at once.

function moveSelectedStack(where: string): boolean {
  const S = primaryStackLayer();
  if (!S || S.locked || S.id === BG_LAYER_ID) return false;
  const i = picStack.indexOf(S);
  const top = picStack.length - 1;
  const slotBefore = picSlot;
  let moved = false;
  runHistoryAction("liquid_cover_reorder_action", "Reorder layers", () => {
    if (where === "up") {
      if (i === picSlot - 1) {
        picSlot--;
        moved = true;
      } else if (i < top) {
        picStack.splice(i, 1);
        picStack.splice(i + 1, 0, S);
        moved = true;
      }
    } else if (where === "down") {
      if (i === picSlot) {
        picSlot++;
        moved = true;
      } else if (i > 1) {
        picStack.splice(i, 1);
        picStack.splice(i - 1, 0, S);
        moved = true;
      }
    } else if (where === "top") {
      picStack.splice(i, 1);
      picStack.push(S);
      if (i < picSlot) picSlot--;
      moved = i !== top;
    } else if (where === "bottom") {
      picStack.splice(i, 1);
      picStack.splice(1, 0, S);
      if (i >= picSlot) picSlot++;
      moved = i !== 1;
    }
    renderLayerList();
    scheduleRender();
  });
  return moved || slotBefore !== picSlot;
}

// The layer panel lists the whole stack, top first: pictures over the glass,
// then the glass layers, then pictures under it.
function unifiedTopFirst() {
  const out: { kind: "stack" | "glass"; id: string }[] = [];
  for (let i = picStack.length - 1; i >= 0; i--) {
    const S = picStack[i];
    if (S && i >= picSlot) out.push({ kind: "stack", id: S.id });
  }
  for (let i = layers.length - 1; i >= 0; i--) {
    const L = layers[i];
    if (L) out.push({ kind: "glass", id: L.id });
  }
  for (let i = picSlot - 1; i >= 0; i--) {
    const S = picStack[i];
    if (S) out.push({ kind: "stack", id: S.id });
  }
  return out;
}

// Write an order given top first. The glass layers stay one band: a picture
// that lands inside it is moved to the nearer side, and the background stays
// at the bottom.

interface UnifiedOrderEntry {
  kind: "stack" | "glass";
  id: string;
}

function applyUnifiedOrder(list: UnifiedOrderEntry[]): void {
  const bottomUp = list.slice().reverse();
  const glassIds = bottomUp.filter((e) => e.kind === "glass").map((e) => e.id);
  if (glassIds.length) {
    const first = bottomUp.findIndex((e) => e.kind === "glass");
    const last =
      bottomUp.length -
      1 -
      bottomUp
        .slice()
        .reverse()
        .findIndex((e) => e.kind === "glass");
    const middle = (first + last) / 2;
    const under: string[] = [],
      over: string[] = [];
    bottomUp.forEach((e, index) => {
      if (e.kind !== "stack") return;
      if (index < first) under.push(e.id);
      else if (index > last) over.push(e.id);
      else (index <= middle ? under : over).push(e.id);
    });
    const order = [...under, ...over];
    const bgAt = order.indexOf(BG_LAYER_ID);
    let slot = under.length;
    if (bgAt > 0) {
      order.splice(bgAt, 1);
      order.unshift(BG_LAYER_ID);
      if (!under.includes(BG_LAYER_ID)) slot++;
    }
    const byId = new Map<string, CoverStackLayer>(picStack.map((S) => [S.id, S]));
    const glassById = new Map<string, GlassLayer>(layers.map((L) => [L.id, L]));
    picStack.splice(
      0,
      picStack.length,
      ...order.map((id: string) => byId.get(id)).filter((S): S is CoverStackLayer => !!S),
    );
    layers.splice(
      0,
      layers.length,
      ...glassIds.map((id: string) => glassById.get(id)).filter((L: GlassLayer | undefined): L is GlassLayer => !!L),
    );
    picSlot = Math.max(1, Math.min(picStack.length, slot));
  }
}

function reorderFromPanel(id: string, toIndex: number): void {
  const list = unifiedTopFirst();
  const glass = layers.find((L) => L.id === id);
  let movingIds: Set<string>;
  if (glass) movingIds = new Set(selectedReorderUnit(glass).map((L) => L.id));
  else movingIds = new Set(selectedStackIds.has(id) ? [...selectedStackIds] : [id]);
  if (movingIds.has(BG_LAYER_ID)) return;
  const moving = list.filter((e) => movingIds.has(e.id));
  const rest = list.filter((e) => !movingIds.has(e.id));
  const at = Math.max(0, Math.min(rest.length, toIndex));
  runHistoryAction("liquid_cover_reorder_action", "Reorder layers", () => {
    applyUnifiedOrder([...rest.slice(0, at), ...moving, ...rest.slice(at)]);
    sel = Math.max(
      0,
      layers.findIndex((L) => selectedLayerIds.has(L.id)),
    );
    rebuildAllSDF();
    renderLayerList();
    loadLayerIntoPanel();
    scheduleRender();
  });
}

// ---- the layers panel and the layer inspector (the edit kernel's) ----

let layersPanel: EditLayersPanelHandle | null = null;

let stackInspector: EditInspectorHandle | null = null;

function panelItems(): EditLayerPanelItem[] {
  const items: EditLayerPanelItem[] = [];
  unifiedTopFirst().forEach((entry: { kind: "stack" | "glass"; id: string }) => {
    if (entry.kind === "glass") {
      const L = layers.find((item: GlassLayer) => item.id === entry.id);
      if (!L) return;
      items.push({
        id: L.id,
        name: layerDisplayName(L),
        hidden: !!L.hidden,
        locked: !!L.locked,
        tag: isShapeLayer(L) ? "shape" : "text",
        depth: L.parentId ? 1 : 0,
      });
      return;
    }
    const S = stackLayerById(entry.id);
    if (!S) return;
    items.push({
      id: S.id,
      name: stackLayerName(S),
      hidden: !!S.hidden,
      locked: !!S.locked,
      tag: S.kind === "adjust" ? "adjust" : S.id === BG_LAYER_ID ? "background" : S.role,
      depth: 0,
    });
  });
  return items;
}

function panelSelection() {
  return [...selectedLayerIds, ...selectedStackIds];
}

function selectFromPanel(ids: string[]): void {
  const glassIds = ids.filter((id) => layers.some((L) => L.id === id));
  const stackIds = ids.filter((id) => picStack.some((S) => S.id === id));
  selectedLayerIds.clear();
  glassIds.forEach((id) => {
    selectedLayerIds.add(id);
  });
  selectedStackIds.clear();
  stackIds.forEach((id) => {
    selectedStackIds.add(id);
  });
  const lastId = ids[ids.length - 1] ?? "";
  if (glassIds.length) sel = layers.findIndex((L) => L.id === glassIds[glassIds.length - 1]);
  selStack = stackIds[stackIds.length - 1] || "";
  renderLayerList();
  renderStackInspector();
  syncSubjectControls();
  if (stackIds.includes(lastId)) {
    setInspectorPanel("stack");
  } else {
    loadLayerIntoPanel();
    setInspectorPanel(isShapeLayer(layers[sel]) ? "glass" : "layers");
  }
}

function buildLayersPanel() {
  const host = $("lc-layer-list");
  if (!host || layersPanel || !window.AISystem6EditLayers) return;
  host.textContent = "";
  // The desk declares this seam as `any` (classic-desk.d.ts); the window types
  // the options it hands over so the callbacks keep their own signatures.
  const options: Parameters<EditLayersApi["createLayersPanel"]>[0] = {
    host,
    label: tr("liquid_cover_layers", "Layers"),
    items: panelItems,
    selection: panelSelection,
    onSelect: selectFromPanel,
    onToggle: (id, flag) => {
      const item: GlassLayer | CoverStackLayer | null =
        layers.find((L: GlassLayer) => L.id === id) ?? stackLayerById(id);
      if (!item) return;
      runHistoryAction("liquid_cover_edit_action", "Edit layer", () => {
        item[flag] = !item[flag];
        renderLayerList();
        if (layers[sel] === item) loadLayerIntoPanel();
        scheduleRender();
      });
    },
    onRename: (id, name) => {
      const item = layers.find((L) => L.id === id) || stackLayerById(id);
      if (!item || item.locked) {
        renderLayerList();
        return;
      }
      runHistoryAction("liquid_cover_rename_action", "Rename layer", () => {
        item.name = String(name).trim().slice(0, 40);
        renderLayerList();
        renderStackInspector();
        loadLayerIntoPanel();
      });
    },
    onReorder: reorderFromPanel,
  };
  layersPanel = (window.AISystem6EditLayers as EditLayersApi | undefined)?.createLayersPanel(options) || null;
}

function stackFieldOptions(values: readonly string[], labelFor: (value: string) => string): EditInspectorOption[] {
  return values.map((value) => ({ value, label: labelFor(value) }));
}

function stackInspectorFields() {
  const S = primaryStackLayer();
  if (!S) return [];
  const locked = !!S.locked;
  const f = (field: EditInspectorField) => ({ disabled: locked, ...field });
  const fields: EditInspectorField[] = [
    f({
      id: "name",
      label: tr("liquid_cover_layer_name", "Layer name"),
      type: "text",
      value: S.name || stackLayerName(S),
    }),
  ];
  if (S.kind === "adjust") {
    fields.push(
      f({
        id: "adjust-type",
        label: tr("liquid_cover_adjust_type", "Adjustment"),
        type: "select",
        value: S.adjust.type,
        options: stackFieldOptions(COVER_MODEL.ADJUST_TYPES, (type) =>
          tr("liquid_cover_adjust_" + type, ADJUST_FALLBACK[type]),
        ),
      }),
    );
    const range = (key: CoverAdjustField, label: string, fallback: string) =>
      f({
        id: "adjust-" + key,
        label: tr(label, fallback),
        type: "range",
        value: S.adjust[key] ?? 0,
        min: adjustRange(key)[0],
        max: adjustRange(key)[1],
        step: 1,
      });
    if (S.adjust.type === "brightnessContrast")
      fields.push(
        range("brightness", "liquid_cover_brightness", "Brightness"),
        range("contrast", "liquid_cover_contrast", "Contrast"),
      );
    else if (S.adjust.type === "hueSaturation")
      fields.push(
        range("hue", "liquid_cover_hue", "Hue"),
        range("saturation", "liquid_cover_saturation", "Saturation"),
        range("lightness", "liquid_cover_lightness", "Lightness"),
      );
    else fields.push(range("radius", "liquid_cover_blur_radius", "Radius"));
  } else {
    if (S.id !== BG_LAYER_ID) {
      fields.push(
        f({
          id: "placement",
          label: tr("liquid_cover_placement", "Placement"),
          type: "select",
          value: S.placement === "registered" ? "registered" : "free",
          options: [
            { value: "free", label: tr("liquid_cover_placement_free", "Free") },
            { value: "registered", label: tr("liquid_cover_placement_registered", "On the background photo") },
          ],
        }),
      );
      fields.push(
        f({
          id: "x",
          label: tr("liquid_cover_position_x", "Position X %"),
          type: "number",
          value: Math.round(S.x * 100),
          min: -100,
          max: 200,
          step: 1,
        }),
      );
      fields.push(
        f({
          id: "y",
          label: tr("liquid_cover_position_y", "Position Y %"),
          type: "number",
          value: Math.round((1 - S.y) * 100),
          min: -100,
          max: 200,
          step: 1,
        }),
      );
      fields.push(
        f({
          id: "scale",
          label: tr("liquid_cover_scale", "Scale"),
          type: "range",
          value: Math.round(S.scale * 100),
          min: 5,
          max: 300,
          step: 1,
        }),
      );
      if (S.placement !== "registered")
        fields.push(
          f({
            id: "rotation",
            label: tr("liquid_cover_rotation", "Rotation"),
            type: "range",
            value: Math.round(S.rotation),
            min: -180,
            max: 180,
            step: 1,
          }),
        );
    }
    fields.push(
      f({
        id: "blend",
        label: tr("liquid_cover_blend", "Blend"),
        type: "select",
        value: S.blend,
        options: stackFieldOptions(COVER_MODEL.BLEND_MODES, (mode) =>
          tr("liquid_cover_blend_" + mode, String(BLEND_FALLBACK[mode] || "")),
        ),
      }),
    );
  }
  fields.push(
    f({
      id: "opacity",
      label: tr("liquid_cover_opacity", "Opacity"),
      type: "range",
      value: Math.round(S.opacity * 100),
      min: 0,
      max: 100,
      step: 1,
    }),
  );
  if (S.id !== BG_LAYER_ID)
    fields.push(f({ id: "clip", label: tr("liquid_cover_clip", "Clip to layer below"), type: "check", value: S.clip }));
  return fields;
}

function applyStackField(S: CoverStackLayer, id: string, value: unknown): void {
  const num = (v: number, min: number, max: number, fallback: number): number => clampNum(v, min, max, fallback);
  // The inspector only offers the fields a layer kind has, so the branches below
  // narrow by kind rather than writing a field the kind never carries.
  if (id === "name") S.name = String(value || "").slice(0, 40);
  else if (id === "blend") {
    const blend = COVER_MODEL.BLEND_MODES.find((mode) => mode === value);
    S.blend = blend ?? "normal";
  } else if (id === "opacity") S.opacity = num(Number(value) / 100, 0, 1, S.opacity);
  else if (id === "clip") S.clip = !!value;
  else if (id === "placement") {
    if (S.kind !== "picture") return;
    const registered = value === "registered";
    if (registered === (S.placement === "registered")) return;
    S.placement = registered ? "registered" : "free";
    S.x = 0.5;
    S.y = 0.5;
    S.rotation = 0;
    const media = picMedia.get(S.id);
    S.scale = registered || !media ? 1 : Math.min(1, DESIGN_W / DESIGN_H / coverAspectOf(media.image));
  } else if (id === "x") {
    if (S.kind !== "picture") return;
    S.x = num(Number(value) / 100, -1, 2, S.x);
  } else if (id === "y") {
    if (S.kind !== "picture") return;
    S.y = num(1 - Number(value) / 100, -1, 2, S.y);
  } else if (id === "scale") {
    if (S.kind !== "picture") return;
    S.scale = num(Number(value) / 100, 0.05, 3, S.scale);
  } else if (id === "rotation") {
    if (S.kind !== "picture") return;
    S.rotation = num(Number(value), -180, 180, S.rotation);
  } else if (id === "adjust-type") {
    if (S.kind !== "adjust") return;
    S.adjust = COVER_MODEL.normalizeAdjust({ type: value, ...(value === "blur" ? { radius: 8 } : {}) });
  } else if (id.startsWith("adjust-")) {
    if (S.kind !== "adjust") return;
    S.adjust = COVER_MODEL.normalizeAdjust({ ...S.adjust, [id.slice(7)]: value });
  }
}

function onStackField(id: string, value: unknown, meta: { final: boolean }): void {
  const S = primaryStackLayer();
  if (!S || S.locked) return;
  beginHistory("liquid_cover_edit_action", "Edit layer");
  applyStackField(S, id, value);
  if (id === "name") renderLayerList();
  scheduleRender();
  updateSelectionOverlay();
  syncSubjectControls();
  if (meta.final) {
    commitHistory();
    if (id === "adjust-type" || id === "placement") renderStackInspector();
    renderLayerList();
  }
}

function buildStackInspector() {
  const host = $("lc-stack-inspector");
  if (!host || stackInspector || !window.AISystem6EditLayers) return;
  host.textContent = "";
  const options: Parameters<EditLayersApi["createInspector"]>[0] = {
    host,
    label: tr("liquid_cover_layer_info", "Layer"),
    fields: stackInspectorFields,
    onChange: onStackField,
  };
  stackInspector = (window.AISystem6EditLayers as EditLayersApi | undefined)?.createInspector(options) || null;
}

function renderStackInspector() {
  if (!stackInspector) return;
  stackInspector.render();
  syncCutoutControls();
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
}

// ---- the subject panel works on the picture layer it names ----
function subjectLayer(): CoverPictureLayer | null {
  const selected = primaryStackLayer();
  if (selected && selected.kind === "picture" && selected.id !== BG_LAYER_ID) return selected;
  for (let i = picStack.length - 1; i >= 0; i--) {
    const S = picStack[i];
    if (S && S.kind === "picture" && S.role === "subject") return S;
  }
  return null;
}

function syncSubjectControls() {
  const S = subjectLayer();
  const reg = $input("lc-fg-register");
  if (reg) {
    reg.checked = S ? S.placement === "registered" : true;
    reg.disabled = !S;
  }
  const sc = $input("lc-fg-scale");
  if (sc) {
    sc.value = String(Math.round((S ? S.scale : 1) * 100));
    sc.disabled = !S;
  }
  const clear = $button("lc-fg-clear");
  if (clear) clear.hidden = !S;
  const name = $("lc-fg-name");
  if (name) {
    if (S) {
      name.removeAttribute("data-i18n");
      name.textContent = stackLayerName(S);
    } else {
      name.setAttribute("data-i18n", "no_files_selected");
      name.textContent = tr("no_files_selected", "No files selected");
    }
  }
  syncValueLabels();
}

// ---- canvas variants: one cover, several arrangements ----

function switchCoverVariant(key: string): void {
  const dims = ASPECTS[key];
  if (!dims || key === variantKey) return;
  runHistoryAction("liquid_cover_variant_action", "Change size", () => {
    COVER_MODEL.switchVariant(variants, variantKey, key, [...layers, ...picStack], dims);
    variantKey = key;
    applyAspect(dims[0], dims[1]);
    syncAspectButtons();
    syncWorkbenchReadout();
    rebuildAllSDF();
    renderLayerList();
    loadLayerIntoPanel();
    renderStackInspector();
    scheduleRender();
  });
}

function syncAspectButtons() {
  document.querySelectorAll<HTMLElement>(".liquid-cover-window .lc-aspect button").forEach((button) => {
    const key: string | undefined = button.dataset.k;
    const active = key === variantKey;
    button.classList.toggle("is-active", active);
    button.classList.toggle("has-variant", !!key && !!variants[key] && !active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

// ---- the document: save, save as, new, open ----
function coverTitle() {
  const typed = ($input("lc-cover-title")?.value || "").trim();
  const firstText = (
    (layers.find((L: GlassLayer) => !isShapeLayer(L) && (L.text || "").trim())?.text || "").split("\n")[0] ?? ""
  ).trim();
  return (typed || cover.title || firstText || tr("liquid_cover_untitled", "Cover")).slice(0, 80);
}

function markCoverDirty() {
  if (historyRestoring) return;
  cover.dirty = true;
  syncCoverStatus();
}

function syncCoverStatus() {
  const meta = $("lc-status-meta");
  if (!meta) return;
  const base = activeAspectKey() + " · " + layers.length + "/" + MAX_LAYERS;
  meta.textContent =
    cover.fileId || cover.dirty
      ? base +
        " · " +
        tr(cover.dirty ? "liquid_cover_unsaved" : "liquid_cover_saved", cover.dirty ? "Unsaved" : "Saved")
      : base;
}

function coverState(): CoverSerializeInput {
  const bg = picStack.find((S: CoverStackLayer) => S.kind === "picture" && S.id === BG_LAYER_ID);
  if (bg && bg.kind === "picture") bg.assetId = bgState.kind === "asset" ? bgState.assetId : "";
  return {
    id: ensureCoverId(),
    title: coverTitle(),
    variant: variantKey,
    w: DESIGN_W,
    h: DESIGN_H,
    variants,
    glassSlot: picSlot,
    background:
      bgState.kind === "builtin"
        ? { kind: "builtin", url: bgState.url }
        : bgState.kind === "asset"
          ? { kind: "asset", assetId: bgState.assetId }
          : { kind: "none" },
    stack: picStack,
    layers,
    controls: historyControlValues(),
    body: glassFx.bodyFactor,
    preset: activePresetKey,
  };
}

function markdownLabels() {
  const keys: Record<string, string> = {
    cover: "Cover",
    size: "Size",
    variants: "Sizes",
    layers: "Layers",
    top_first: "top first",
    shape: "Shape",
    text: "Text",
    hidden: "hidden",
    adjustment: "Adjustment",
    background: "Background",
    subject: "Subject",
    picture: "Picture",
    clipped: "clipped",
    cutout: "cut out",
  };

  const out: Record<string, string> = {};
  Object.entries(keys).forEach(([key, fallback]) => {
    out[key] = tr("liquid_cover_md_" + key, fallback);
  });
  return out;
}

// Pictures the store does not have yet are staged now, so the document can
// name them by id.
async function stageUnsavedMedia() {
  if (bgState.kind === "asset") {
    await ensureStaged(bgState.assetId, localBackgrounds.get(bgState.assetId), "cover-background", 0, "background");
  }
  for (const S of picStack) {
    if (S.kind !== "picture" || S.id === BG_LAYER_ID) continue;
    const media = picMedia.get(S.id);
    if (!media) continue;
    await ensureStaged(
      S.assetId,
      media,
      S.role === "subject" ? "cover-subject" : "cover-layer",
      picStack.indexOf(S),
      S.name,
    );
    if (media.mask && S.maskId && !imageAttachmentById(S.maskId)) await stageMaskPicture(S, media.mask);
  }
  for (const L of layers) {
    if (L.shape) {
      if (!L.shapeAssetId) L.shapeAssetId = crypto.randomUUID();
      await ensureStaged(L.shapeAssetId, { image: L.shape, file: null }, "cover-layer", 0, L.name || "shape");
    }
  }
}

async function saveCover({ asNew = false }: { asNew?: boolean } = {}): Promise<boolean> {
  const project = coverProject();
  if (!project) {
    if (typeof window.AISystem6WindowManager?.openWindow === "function")
      window.AISystem6WindowManager.openWindow("projects");
    aiStatusText(tr("no_project_mounted", "No project is mounted."));
    return false;
  }
  if (coverSaving || !renderer) return false;
  coverSaving = true;
  try {
    if (asNew) {
      cover.id = crypto.randomUUID();
      cover.fileId = "";
    }
    ensureCoverId();
    await stageUnsavedMedia();
    const doc = COVER_MODEL.serializeCover(coverState());
    doc.title = coverTitle();
    cover.title = doc.title;
    const body = COVER_MODEL.coverMarkdown(doc, markdownLabels());
    const now = new Date().toISOString();
    let file = cover.fileId
      ? chatFiles.find((item) => item.id === cover.fileId && item.artifactKind === "cover")
      : null;
    if (file) {
      file.cover = doc;
      file.body = body;
      file.updatedAt = now;
      if (typeof markDeskDirty === "function") markDeskDirty("chatFiles", file.id);
    } else {
      const folder = ensureFolder(tr("liquid_cover_folder", "Covers"));
      file = {
        id: crypto.randomUUID(),
        projectId: activeProjectId,
        type: "text",
        artifactKind: "cover",
        name: nextAvailableFileName(
          `${
            doc.title
              .replace(/[\\/:*?"<>|]+/g, " ")
              .trim()
              .slice(0, 48) || "Cover"
          }.cover.md`,
          folder.id,
        ),
        folderId: folder.id,
        body,
        cover: doc,
        source: "Cover Glass",
        durable: true,
        createdAt: now,
        updatedAt: now,
      };
      chatFiles.unshift(file);
    }
    cover.fileId = file.id || "";
    // The pictures this cover uses leave the working area and join the library;
    // staged ones it no longer uses are dropped.
    const wanted = new Set(COVER_MODEL.coverAssetIds(doc));
    const groups = new Set<string>();
    wanted.forEach((id) => {
      const record = imageAttachmentById(id);
      if (!record || record.status !== "staged") return;
      const group = record.group;
      if (typeof group === "string") groups.add(group);
    });
    const assets = editAssets();
    groups.forEach((group) => {
      assets?.groupOf(group).forEach((record: CoverAssetRecord) => {
        if (record.status === "staged" && !wanted.has(record.id)) removeImageAttachment(record.id);
      });
      assets?.keepAssetGroup(group, file.id);
    });
    window.AISystem6DeskState.saveDeskState();
    if (typeof renderDocuments === "function") renderDocuments();
    if (typeof renderProjectDisks === "function") renderProjectDisks();
    cover.dirty = false;
    syncCoverStatus();
    aiStatusText(tr("liquid_cover_saved_as", "Saved as {0}.", file.name));
    return true;
  } catch (error) {
    aiStatusText(tr("liquid_cover_save_failed", "The cover could not be saved."));
    return false;
  } finally {
    coverSaving = false;
  }
}

function resetStackToBlank() {
  picMedia.clear();
  maskVersions.clear();
  localBackgrounds.clear();
  const r = renderer;
  if (r)
    [...r.pics.keys()].forEach((id: string) => {
      r.removePicture(id);
    });
  picStack.length = 0;
  picStack.push(makeBackgroundLayer());
  picSlot = 1;
  selectedStackIds.clear();
  selStack = "";
}

function newCover() {
  if (!renderer) return;
  coverEmbedOwner = null;
  if (cover.id) editAssets()?.clearStagedAssets({ app: "liquidCover", group: cover.id });
  coverHistory.clear();
  historyRestoring = true;
  try {
    cover.id = "";
    cover.fileId = "";
    cover.title = "";
    cover.dirty = false;
    const title = $input("lc-cover-title");
    if (title) title.value = "";
    resetStackToBlank();
    layers.length = 0;
    layers.push(makeLayer());
    selectOnly(0);
    Object.keys(variants).forEach((key) => {
      delete variants[key];
    });
    variantKey = "16:9";
    const homeDims = aspectFor(variantKey);
    variants[variantKey] = { w: homeDims[0], h: homeDims[1], layout: {} };
    applyAspect(homeDims[0], homeDims[1]);
    syncAspectButtons();
    activeBg = 0;
    buildBgRow();
    setBgFromUrl(BG_URLS[0]);
    applyMaterialMix(0);
    rebuildAllSDF();
    renderLayerList();
    loadLayerIntoPanel();
    renderStackInspector();
    syncSubjectControls();
    setInspectorPanel("layers");
    scheduleRender();
  } finally {
    historyRestoring = false;
  }
  updateHistoryButtons();
  syncCoverStatus();
}

async function applyCoverDoc(doc: CoverDoc, file: ChatFileRecord | null | undefined): Promise<boolean> {
  // Every picture is read before anything on screen changes, so a cover that
  // cannot be fully read never leaves a half-replaced window behind.

  const missing: string[] = [];
  const read = async (assetId: string, label: string): Promise<HTMLImageElement | null> => {
    try {
      return await imageFromAsset(assetId);
    } catch {
      missing.push(label);
      return null;
    }
  };
  const media = new Map<string, PictureMediaEntry>();
  for (const S of doc.stack) {
    if (S.kind !== "picture" || S.id === BG_LAYER_ID) continue;
    const label = S.name || S.id;
    const entry: PictureMediaEntry = {
      image: S.assetId ? await read(S.assetId, label) : null,
      file: null,
      mask: null,
      maskRev: 0,
      maskDirty: false,
    };
    if (!S.assetId) missing.push(label);
    if (S.maskId) {
      const maskImage = await read(S.maskId, label + " (mask)");
      if (maskImage) entry.mask = maskCanvasFromImage(maskImage);
    }
    media.set(S.id, entry);
  }
  const shapes = new Map();
  for (const g of doc.layers) if (g.shapeAssetId) shapes.set(g.id, await read(g.shapeAssetId, g.name || g.id));

  let backgroundImage: HTMLImageElement | null = null;
  if (doc.background && doc.background.kind === "asset")
    backgroundImage = await read(doc.background.assetId, tr("liquid_cover_background", "Background"));

  if (cover.id && cover.id !== doc.id) editAssets()?.clearStagedAssets({ app: "liquidCover", group: cover.id });
  coverHistory.clear();
  historyRestoring = true;
  try {
    picMedia.clear();
    maskVersions.clear();
    localBackgrounds.clear();
    const r = renderer;
    if (r)
      [...r.pics.keys()].forEach((id: string) => {
        r.removePicture(id);
      });
    media.forEach((entry, id) => {
      picMedia.set(id, entry);
      if (entry.mask) rememberMaskVersion(id, 0, entry.mask);
    });
    layers.length = 0;
    doc.layers.forEach((g) => {
      layers.push(makeLayer({ ...g, shape: shapes.get(g.id) || null }));
    });
    picStack.length = 0;
    doc.stack.forEach((S: CoverStackLayer) => {
      picStack.push(S.kind === "picture" ? { ...S, maskRev: 0 } : { ...S });
    });
    picSlot = doc.glassSlot;
    if (!picStack.some((S) => S.id === BG_LAYER_ID)) {
      picStack.unshift(makeBackgroundLayer());
      picSlot++;
    }
    selectedStackIds.clear();
    selStack = "";
    Object.keys(variants).forEach((key) => {
      delete variants[key];
    });
    Object.assign(variants, JSON.parse(JSON.stringify(doc.variants)));
    variantKey = doc.variant;
    const variantEntry = variants[variantKey];
    const dims: readonly [number, number] =
      ASPECTS[variantKey] ?? (variantEntry ? [variantEntry.w, variantEntry.h] : FALLBACK_ASPECT);
    if (variantEntry) COVER_MODEL.applyLayout([...layers, ...picStack], variantEntry.layout);
    applyAspect(dims[0], dims[1]);
    syncAspectButtons();
    Object.entries(doc.glass.controls).forEach(([id, value]) => {
      const el = $control(id);
      if (!el) return;
      if (isCheckboxControl(el)) el.checked = !!value;
      else el.value = String(value);
    });
    glassFx.bodyFactor = doc.glass.body;
    activePresetKey = doc.glass.preset || "";
    nextLayerId = layers.reduce(
      (max: number, L: GlassLayer) => Math.max(max, Number(String(L.id).replace(/^lc-layer-/, "")) + 1 || 0),
      nextLayerId,
    );
    nextPicId = picStack.reduce(
      (max: number, S: CoverStackLayer) => Math.max(max, Number(String(S.id).replace(/^lc-pic-/, "")) + 1 || 0),
      nextPicId,
    );
    cover.id = doc.id || crypto.randomUUID();
    // An embedded cover's copy has no backing file yet (editCoverEmbed passes
    // null): the window opens as an unsaved document, not a crash.
    cover.fileId = file?.id || "";
    cover.title = doc.title;
    cover.dirty = false;
    const title = $input("lc-cover-title");
    if (title) title.value = doc.title;
    const bg = doc.background || { kind: "builtin", url: BG_URLS[0] };
    clearMotionVideo(false);
    if (bg.kind === "asset" && backgroundImage) {
      activeBg = -1;
      setBackgroundPicture(backgroundImage, { kind: "asset", assetId: bg.assetId });
    } else {
      const url = bg.kind === "builtin" && bg.url ? bg.url : BG_URLS[0];
      activeBg = Math.max(0, BG_URLS.indexOf(url));
      buildBgRow();
      setBgFromUrl(url);
    }
    syncRendererPictures();
    rebuildAllSDF();
    selectOnly(0);
    renderLayerList();
    loadLayerIntoPanel();
    renderStackInspector();
    syncSubjectControls();
    syncValueLabels();
    syncLiquidControls();
    setActivePreset(activePresetKey);
    setInspectorPanel("layers");
    syncWorkbenchReadout();
    scheduleRender();
  } finally {
    historyRestoring = false;
  }
  updateHistoryButtons();
  syncCoverStatus();
  if (missing.length) {
    aiStatusText(
      tr(
        "liquid_cover_open_missing",
        "Opened, but {0} picture(s) could not be found: {1}",
        missing.length,
        missing.slice(0, 3).join(", "),
      ),
    );
  } else {
    aiStatusText(tr("liquid_cover_opened", "Opened {0}.", file?.name || doc.title || ""));
  }
  return true;
}

// ---- Round trips (app/core/edit-embeds.js) ----
// A cover goes to ClioStage as a picture that is also an editable copy of the
// cover document; a slide's cover opens here as that copy, and every step
// (and its undo) redraws the slide.

async function renderCoverDataUrl(maxLong: number = 1600): Promise<string> {
  if (!renderer || pngExportInFlight) return "";
  pngExportInFlight = true;
  const a = ASPECTS[activeAspectKey()] ?? [DESIGN_W, DESIGN_H];
  const scale = Math.min(2, maxLong / Math.max(a[0], a[1]));
  try {
    renderScale = scale;
    EXPORT_W = Math.round(a[0] * scale);
    EXPORT_H = Math.round(a[1] * scale);
    canvas.width = EXPORT_W;
    canvas.height = EXPORT_H;
    rebuildAllSDF();
    renderer.render(readParams());
    return canvas.toDataURL("image/png");
  } catch {
    return "";
  } finally {
    applyAspect(DESIGN_W, DESIGN_H);
    rebuildAllSDF();
    renderNow();
    pngExportInFlight = false;
  }
}

type CoverEmbedOwner = (payload: { doc: CoverDoc }, png: string) => void;

let coverEmbedOwner: CoverEmbedOwner | null = null;

let coverEmbedTimer: ReturnType<typeof setTimeout> | null = null;

function notifyCoverEmbed(): void {
  if (!coverEmbedOwner) return;
  if (coverEmbedTimer !== null) clearTimeout(coverEmbedTimer);
  coverEmbedTimer = setTimeout(async () => {
    const owner = coverEmbedOwner;
    if (!owner) return;
    const png = await renderCoverDataUrl();
    if (png) owner({ doc: COVER_MODEL.serializeCover(coverState()) }, png);
  }, 400);
}

async function editCoverEmbed(
  data: { doc?: unknown } | null | undefined,
  { onChange }: { onChange?: CoverEmbedOwner | undefined } = {},
): Promise<boolean> {
  const parsed = COVER_MODEL.parseCover(data?.doc);
  if (!parsed.ok) {
    aiStatusText(tr("liquid_cover_open_failed", "This cover could not be opened ({0}).", parsed.reason));
    return false;
  }
  await open();
  if (!renderer || !(await applyCoverDoc(parsed.doc, null))) return false;
  // A copy: saving it from here makes a new cover document.
  cover.fileId = "";
  coverEmbedOwner = typeof onChange === "function" ? onChange : null;
  aiStatusText(tr("liquid_cover_embed_opened", "This is a copy of a cover on a slide. Edits here redraw that slide."));
  return true;
}

async function sendCoverToStage(): Promise<boolean> {
  const embeds = window.AISystem6EditEmbeds;
  if (!embeds || typeof window.AISystem6LazyLoader?.ensureClioStageModule !== "function") return false;
  // The pictures a slide's copy points at must outlive the working area, so
  // the cover is saved first.
  if (!(await saveCover())) return false;
  const file = chatFiles.find((item) => item.id === cover.fileId);
  const png = await renderCoverDataUrl();
  if (!file || !png) return false;
  await window.AISystem6LazyLoader.ensureClioStageModule();
  if (window.AISystem6ClioStage?.confirmDiscard && !(await window.AISystem6ClioStage.confirmDiscard())) return false;
  const title = coverTitleOf(file) || coverTitle();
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
      "<!-- _class: cover -->",
      "",
      embeds.embedMarkdown({
        kind: "cover",
        alt: title,
        png,
        data: { doc: structuredClone(file.cover) },
        source: { app: "liquidCover", fileId: file.id, rev: embeds.contentRev(file.cover) },
      }),
    ].join("\n"),
  }));
}

async function openSavedCover(file: ChatFileRecord | null | undefined): Promise<boolean> {
  if (!file || !file.cover) return false;
  const parsed = COVER_MODEL.parseCover(file.cover);
  if (!parsed.ok) {
    aiStatusText(tr("liquid_cover_open_failed", "This cover could not be opened ({0}).", parsed.reason));
    return false;
  }
  await open();
  if (!renderer) return false;
  coverEmbedOwner = null;
  return applyCoverDoc(parsed.doc, file);
}

// ---- Picture Album → Cover Glass ----
// The album hands back `DeskRecord`s; a picture is one that names its own id.
function albumPictureRecord(value: DeskRecord): CoverAssetRecord | null {
  const id = value.id;
  if (typeof id !== "string" || !id) return null;
  return { ...value, id };
}

function coverTitleOf(file: ChatFileRecord): string {
  const doc = file.cover;
  if (!doc || typeof doc !== "object") return "";
  const title = "title" in doc ? doc.title : undefined;
  return typeof title === "string" ? title : "";
}

function albumPictures(): CoverAssetRecord[] {
  const project = coverProject();
  if (!project || typeof imageAttachmentsForProject !== "function") return [];
  return imageAttachmentsForProject(project.id, { limit: 48 })
    .filter((record) => record.surface !== "liquidCover")
    .map(albumPictureRecord)
    .filter((record): record is CoverAssetRecord => !!record);
}

let albumAs = "subject";

function renderAlbumPanel() {
  const grid = $("lc-album-grid");
  if (!grid) return;
  grid.textContent = "";
  const pictures = albumPictures();
  const empty = $("lc-album-empty");
  if (empty) {
    empty.hidden = pictures.length > 0;
    empty.textContent = coverProject()
      ? tr("liquid_cover_album_empty", "The Picture Album has no pictures yet.")
      : tr("no_project_mounted", "No project is mounted.");
  }
  pictures.forEach((record) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lc-album-item";
    button.title = record.name || "";
    button.setAttribute("aria-label", tr("liquid_cover_album_use", "Use {0}", record.name || ""));
    const img = document.createElement("img");
    img.src = record.previewDataUrl || record.dataUrl || record.originalDataUrl || "";
    img.alt = "";
    img.loading = "lazy";
    button.append(img);
    button.addEventListener("click", () => addAlbumPicture(record.id, albumAs));
    grid.append(button);
  });
  document.querySelectorAll<HTMLElement>("#lc-album-as button").forEach((button) => {
    const active = button.dataset.as === albumAs;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function showAlbumPanel(as?: string): void {
  if (as) albumAs = as;
  const details = document.querySelector("#liquid-cover-app .lc-picture-library");
  if (details) (details as HTMLDetailsElement).open = true;
  const panel = $("lc-album");
  if (panel) panel.hidden = false;
  renderAlbumPanel();
  setInspectorPanel("media");
  $("lc-album")?.scrollIntoView?.({ block: "nearest" });
}

function wirePictureDrops() {
  const shell = document.querySelector<HTMLElement>(".liquid-cover-window .lc-canvas-shell");
  if (!shell) return;
  // A drag event always carries its data; a null here is the same broken state
  // the bare property read reported.
  const dragData = (event: DragEvent): DataTransfer => {
    const data = event.dataTransfer;
    if (!data) throw new Error("liquid-cover: the drag event carries no data");
    return data;
  };
  const accepts = (event: DragEvent): boolean => {
    const types = Array.from(dragData(event).types);
    return types.includes(ALBUM_DRAG_TYPE) || types.includes("Files");
  };
  shell.addEventListener("dragover", (event) => {
    if (!accepts(event)) return;
    event.preventDefault();
    dragData(event).dropEffect = "copy";
    shell.classList.add("is-drop-target");
  });
  shell.addEventListener("dragleave", () => shell.classList.remove("is-drop-target"));
  shell.addEventListener("drop", (event) => {
    shell.classList.remove("is-drop-target");
    if (!accepts(event)) return;
    event.preventDefault();
    const id = dragData(event).getData(ALBUM_DRAG_TYPE);
    // Dropping on the canvas places a subject; hold ⌥ to make it the background.
    if (id) {
      addAlbumPicture(id, event.altKey ? "background" : "subject");
      return;
    }
    const file = Array.from<File>(dragData(event).files ?? []).find((item) => /^image\//.test(item.type));
    if (file) addPictureFromFile(file, "subject");
  });
  const bgGroup = document.querySelector<HTMLElement>("#liquid-cover-app .lc-bg-group");
  if (bgGroup) {
    bgGroup.addEventListener("dragover", (event) => {
      if (!Array.from(dragData(event).types).includes(ALBUM_DRAG_TYPE)) return;
      event.preventDefault();
      bgGroup.classList.add("is-drop-target");
    });
    bgGroup.addEventListener("dragleave", () => bgGroup.classList.remove("is-drop-target"));
    bgGroup.addEventListener("drop", (event) => {
      bgGroup.classList.remove("is-drop-target");
      const id = dragData(event).getData(ALBUM_DRAG_TYPE);
      if (!id) return;
      event.preventDefault();
      addAlbumPicture(id, "background");
    });
  }
}

// ---- cut-out ----
interface MaskBrushState {
  on: boolean;
  mode: string;
  size: number;
}

const maskBrush: MaskBrushState = { on: false, mode: "add", size: 40 };

function cutoutTarget() {
  const S = primaryStackLayer();
  return S && S.kind === "picture" && S.id !== BG_LAYER_ID ? S : null;
}

function syncCutoutControls() {
  const S = cutoutTarget();
  const has = !!(S && S.maskId && picMedia.get(S.id)?.mask);
  const set = (id: string, fn: (el: HTMLElement) => void): void => {
    const el = $(id);
    if (el) fn(el);
  };
  const goButton = $button("lc-cutout-go");
  if (goButton) goButton.disabled = !S || S.locked;
  set("lc-cutout-clear", (el) => {
    el.hidden = !has;
  });
  set("lc-cutout-refine", (el) => {
    el.hidden = !has;
    el.setAttribute("aria-pressed", maskBrush.on ? "true" : "false");
    el.classList.toggle("is-active", maskBrush.on);
  });
  set("lc-cutout-brush", (el) => {
    el.hidden = !has || !maskBrush.on;
  });
  if (!has && maskBrush.on) {
    maskBrush.on = false;
    canvas?.classList.remove("is-mask-brush");
  }
  set("lc-cutout-note", (el) => {
    el.textContent = S
      ? has
        ? tr("liquid_cover_cutout_has", "Cut out. The original picture is kept; the mask can be refined.")
        : tr("liquid_cover_cutout_note", "Removes the background on this computer. Nothing is uploaded.")
      : tr("liquid_cover_cutout_select", "Select a picture layer to cut out.");
  });
}

function showCutoutModelNeed(status: { missing?: string[] | undefined }): void {
  const box = $("lc-cutout-model");
  if (box) box.hidden = false;
  const note = $("lc-cutout-model-note");
  if (note)
    note.textContent = tr(
      "liquid_cover_cutout_need_model",
      "Cut-out needs a background-removal model, which is not on this computer yet. Download these files from the model page and choose them here: config.json, preprocessor_config.json and onnx/model_quantized.onnx (about 7 MB). Missing: {0}.",
      (status.missing || []).join(", "),
    );
  aiStatusText(
    tr("liquid_cover_cutout_need_model_short", "Cut-out needs the model files. Choose them in the Picture tab."),
  );
}

async function removeBackground(): Promise<void> {
  const S = cutoutTarget();
  const media = S && picMedia.get(S.id);
  if (!S || !media || !media.image) return;
  const button = $("lc-cutout-go");
  try {
    await ensureLiquidCoverCutoutModule();
  } catch {
    aiStatusText(tr("liquid_cover_cutout_unavailable", "The cut-out module could not be loaded."));
    return;
  }
  const api = window.AISystem6CoverCutout;
  if (!api) return;
  const status = await api.status();
  if (!status.ready) {
    showCutoutModelNeed(status);
    return;
  }
  const hint = $("lc-cutout-model");
  if (hint) hint.hidden = true;
  setBusy(button, true, tr("liquid_cover_cutout_working", "Cutting out…"));
  aiStatusText(tr("liquid_cover_cutout_working", "Cutting out…"));
  try {
    const mask = await api.cutout(media.image, {
      onStage: (stage: "model" | "run") =>
        aiStatusText(
          tr(
            stage === "model" ? "liquid_cover_cutout_loading" : "liquid_cover_cutout_working",
            stage === "model" ? "Loading the model…" : "Cutting out…",
          ),
        ),
    });
    if (mask) applyCutoutMask(S, mask);
    aiStatusText(tr("liquid_cover_cutout_done", "Background removed. The original picture is kept."));
  } catch (error) {
    aiStatusText(
      tr(
        "liquid_cover_cutout_failed",
        "The cut-out failed: {0}",
        String(error && typeof error === "object" && "message" in error ? error.message : error).slice(0, 120),
      ),
    );
  } finally {
    setBusy(button, false);
  }
}

// The mask becomes the layer's own: picture, mask and transform stay apart.

function applyCutoutMask(S: CoverPictureLayer, mask: HTMLCanvasElement): void {
  const media = picMedia.get(S.id);
  if (!media) return;
  runHistoryAction("liquid_cover_cutout_action", "Remove background", () => {
    media.mask = mask;
    media.maskRev = 0;
    S.maskRev = 0;
    maskVersions.delete(S.id);
    rememberMaskVersion(S.id, 0, mask);
    S.maskId = crypto.randomUUID();
    media.maskDirty = true;
    const record = S.assetId && typeof imageAttachmentById === "function" ? imageAttachmentById(S.assetId) : null;
    if (record && record.status === "staged") {
      record.role = "cutout-source";
      saveImageAttachments([record]);
    }
    stageMaskPicture(S, mask).catch(() => {});
    renderer?.setMask(S.id, mask);
    media.maskDirty = false;
    renderLayerList();
    renderStackInspector();
    scheduleRender();
  });
}

function clearCutout() {
  const S = cutoutTarget();
  if (!S || !S.maskId) return;
  runHistoryAction("liquid_cover_cutout_action", "Remove background", () => {
    S.maskId = "";
    maskBrush.on = false;
    renderStackInspector();
    scheduleRender();
  });
}

// Where a canvas point falls on the picture, 0..1 in the picture's own space.

function layerLocalPoint(S: CoverPictureLayer, u: number, v: number): Point2D {
  const media = picMedia.get(S.id);
  const A = DESIGN_W / DESIGN_H;
  if (S.placement === "registered") {
    let qx = (u - S.x) / S.scale + 0.5,
      qy = (v - S.y) / S.scale + 0.5;
    const bgAspect = renderer ? renderer.bgAspect : A;
    if (A > bgAspect) {
      const k = bgAspect / A;
      qy = qy * k + 0.5 - 0.5 * k;
    } else {
      const k = A / bgAspect;
      qx = qx * k + 0.5 - 0.5 * k;
    }
    return { x: qx, y: qy };
  }
  const aspect = media ? coverAspectOf(media.image) : 1;
  const px = (u - S.x) * A,
    py = v - S.y;
  const th = ((S.rotation || 0) * Math.PI) / 180;
  const rx = Math.cos(th) * px - Math.sin(th) * py,
    ry = Math.sin(th) * px + Math.cos(th) * py;
  return { x: rx / (S.scale * aspect) + 0.5, y: ry / S.scale + 0.5 };
}

function paintMask(S: CoverPictureLayer, from: Point2D, to: Point2D): void {
  const media = picMedia.get(S.id);
  if (!media || !media.mask) return;
  const a = layerLocalPoint(S, from.x, from.y),
    b = layerLocalPoint(S, to.x, to.y);
  const w = media.mask.width,
    h = media.mask.height;
  // brush size is in cover design pixels: convert through the picture's scale
  const unit = layerLocalPoint(S, to.x + 1 / DESIGN_W, to.y);
  const perPx = Math.hypot((unit.x - b.x) * w, (unit.y - b.y) * h);
  const radius = Math.max(1, (maskBrush.size * perPx) / 2);
  const context = media.mask.getContext("2d");
  if (!context) return;
  context.save();
  context.strokeStyle = maskBrush.mode === "add" ? "#fff" : "#000";
  context.fillStyle = context.strokeStyle;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.lineWidth = radius * 2;
  context.beginPath();
  context.moveTo(a.x * w, (1 - a.y) * h);
  context.lineTo(b.x * w, (1 - b.y) * h);
  context.stroke();
  context.beginPath();
  context.arc(b.x * w, (1 - b.y) * h, radius, 0, Math.PI * 2);
  context.fill();
  context.restore();
  media.maskDirty = true;
}

function endMaskStroke(S: CoverPictureLayer) {
  const media = picMedia.get(S.id);
  if (!media || !media.mask) {
    cancelHistory();
    return;
  }
  const rev = (S.maskRev || 0) + 1;
  S.maskRev = rev;
  media.maskRev = rev;
  rememberMaskVersion(S.id, rev, media.mask);
  commitHistory();
  stageMaskPicture(S, media.mask).catch(() => {});
}

// ---- things the pointer can move: glass layers and free pictures ----
// One shape for both, so dragging, snapping, aligning and distributing do
// not care which kind of layer they are moving. Bounds are in canvas uv (y up).

function pictureAspect(S: CoverPictureLayer) {
  const media = picMedia.get(S.id);
  return media && media.image ? coverAspectOf(media.image) : 1;
}

function pictureBoundsUV(S: CoverPictureLayer) {
  if (S.placement === "cover") return { left: 0, right: 1, bottom: 0, top: 1 };
  if (S.placement === "registered") {
    const half = S.scale / 2;
    return { left: S.x - half, right: S.x + half, bottom: S.y - half, top: S.y + half };
  }
  const W = DESIGN_W,
    H = DESIGN_H;
  const w = S.scale * pictureAspect(S) * H,
    h = S.scale * H;
  const th = ((S.rotation || 0) * Math.PI) / 180;
  const boxW = Math.abs(w * Math.cos(th)) + Math.abs(h * Math.sin(th));
  const boxH = Math.abs(w * Math.sin(th)) + Math.abs(h * Math.cos(th));
  return { left: S.x - boxW / 2 / W, right: S.x + boxW / 2 / W, bottom: S.y - boxH / 2 / H, top: S.y + boxH / 2 / H };
}

function pictureMovable(S: CoverStackLayer | null | undefined): S is CoverPictureLayer {
  return !!S && S.kind === "picture" && S.id !== BG_LAYER_ID && !S.hidden && !S.locked && S.placement !== "cover";
}

function glassItem(L: GlassLayer): MovableItem {
  return {
    id: L.id,
    ref: L,
    glass: true,
    bounds: () => unitBoundsForLayer(L),
    x: () => L.cx,
    y: () => L.cy,
    setPos: (x, y) => setLayerPosition(L, x, y, true),
  };
}

function pictureItem(S: CoverPictureLayer): MovableItem {
  return {
    id: S.id,
    ref: S,
    glass: false,
    bounds: () => pictureBoundsUV(S),
    x: () => S.x,
    y: () => S.y,
    setPos: (x, y) => {
      S.x = clampNum(x, -1, 2, S.x);
      S.y = clampNum(y, -1, 2, S.y);
    },
  };
}

function movableItems() {
  const items = selectedPositionRoots().map(glassItem);
  selectedStackLayers().forEach((S) => {
    if (pictureMovable(S)) items.push(pictureItem(S));
  });
  return items;
}

function uvToRect(b: LayerLocalBounds, id?: string): SnapRect {
  return {
    id,
    x: b.left * DESIGN_W,
    y: (1 - b.top) * DESIGN_H,
    w: (b.right - b.left) * DESIGN_W,
    h: (b.top - b.bottom) * DESIGN_H,
  };
}

function pickAt(point: Point2D): PickHit | null {
  const inside = (b: LayerLocalBounds): boolean =>
    point.x >= b.left && point.x <= b.right && point.y >= b.bottom && point.y <= b.top;
  const pictureAt = (from: number, to: number): PickHit | null => {
    for (let i = from; i >= to; i--) {
      const S = picStack[i];
      if (!S || S.kind !== "picture") continue;
      if (pictureMovable(S) && S.placement === "free" && inside(pictureBoundsUV(S))) return { kind: "stack", id: S.id };
    }
    return null;
  };
  const over = pictureAt(picStack.length - 1, picSlot);
  if (over) return over;
  const glass = layerAtPoint(point);
  if (glass >= 0) return { kind: "glass", index: glass };
  return pictureAt(picSlot - 1, 1);
}

// Snapping is the edit kernel's: other layers' edges and centres, the frame,
// and equal gaps between neighbours. The targets are gathered once when the
// drag begins.

function makeDragSnapper(excludedIds: Set<string>, canvasRect: { width: number }): EditSnapper {
  const others: SnapRect[] = [];
  layers.forEach((L) => {
    if (L.hidden || excludedIds.has(L.id) || (L.parentId !== null && excludedIds.has(L.parentId))) return;
    others.push(uvToRect(worldBounds(L), L.id));
  });
  picStack.forEach((S) => {
    if (!pictureMovable(S) || excludedIds.has(S.id) || S.placement === "registered") return;
    others.push(uvToRect(pictureBoundsUV(S), S.id));
  });
  const snapper: EditSnapper = (window.AISystem6EditSnap as EditSnapApi).createSnapper({
    rects: others,
    frame: { x: 0, y: 0, w: DESIGN_W, h: DESIGN_H },
    threshold: (6 * DESIGN_W) / Math.max(1, canvasRect.width),
  });
  return snapper;
}

function snapDragDelta(snapper: EditSnapper, bounds: LayerLocalBounds, rawDx: number, rawDy: number, disable: boolean) {
  const moved = uvToRect({
    left: bounds.left + rawDx,
    right: bounds.right + rawDx,
    bottom: bounds.bottom + rawDy,
    top: bounds.top + rawDy,
  });
  const out = snapper.snap(moved, { disabled: disable });
  const gx = out.guides.find((g) => g.axis === "x");
  const gy = out.guides.find((g) => g.axis === "y");
  return {
    dx: rawDx + (out.x - moved.x) / DESIGN_W,
    dy: rawDy - (out.y - moved.y) / DESIGN_H,
    guideX: gx ? gx.at / DESIGN_W : null,
    guideY: gy ? 1 - gy.at / DESIGN_H : null,
    spacing: out.spacing,
  };
}

function showSpacingBadge(spacing: SnapSpacing[] | null, bounds?: LayerLocalBounds): void {
  const guides = $("lc-alignment-guides");
  if (!guides) return;
  let badge = guides.querySelector(".lc-spacing-badge");
  if (!spacing || !spacing.length) {
    badge?.classList.remove("is-visible");
    return;
  }
  if (!badge) {
    badge = document.createElement("span");
    badge.className = "lc-spacing-badge";
    guides.append(badge);
  }
  const nearest = spacing[0];
  if (!nearest) return;
  badge.textContent = tr("liquid_cover_equal_spacing", "Equal spacing {0}", Math.round(nearest.gap));
  badge.classList.add("is-visible");
}

function applyRectMoves(items: MovableItem[], rects: SnapRect[], moved: MovedSnapRect[]): void {
  items.forEach((item, index) => {
    const to = moved[index],
      from = rects[index];
    // The three lists are built from the same selection; a gap is a broken
    // invariant, not a rectangle to invent.
    if (!to || !from) return;
    const dx = (to.x - from.x) / DESIGN_W;
    const dy = -(to.y - from.y) / DESIGN_H;
    if (dx || dy) item.setPos(item.x() + dx, item.y() + dy);
  });
  syncWorkbenchReadout();
  updateSelectionOverlay();
  scheduleRender();
}

// Align several things to the one clicked last (it stays put), or to their
// common bounds when none is named.

function alignSelection(mode: string): void {
  const items = movableItems();
  if (items.length < 2) return;
  const activeLayerId = layers[sel]?.id;
  const keyId =
    activeLayerId && items.some((item) => item.id === activeLayerId) && selectedLayerIds.has(activeLayerId)
      ? activeLayerId
      : items.some((item) => item.id === selStack)
        ? selStack
        : "";
  runHistoryAction("liquid_cover_align_action", "Align layers", () => {
    const rects = items.map((item) => uvToRect(item.bounds(), item.id));
    const snapApi = window.AISystem6EditSnap as EditSnapApi | undefined;
    if (snapApi) applyRectMoves(items, rects, snapApi.alignRects(rects, mode, keyId));
  });
}

function distributeSelection(axis: string): void {
  const items = movableItems();
  if (items.length < 3) return;
  runHistoryAction("liquid_cover_align_action", "Align layers", () => {
    const rects = items.map((item) => uvToRect(item.bounds(), item.id));
    const snapApi = window.AISystem6EditSnap as EditSnapApi | undefined;
    if (snapApi) applyRectMoves(items, rects, snapApi.distributeRects(rects, axis, "spacing"));
  });
}

function alignSelectedToArtboard(where: string): void {
  const items = movableItems();
  if (!items.length) return;
  if (items.length > 1) {
    // The six buttons above are the only callers; a word outside the table
    // names no edge, the way the bare lookup named none.
    const modes: Record<string, string> = {
      left: "left",
      center: "hcenter",
      right: "right",
      top: "top",
      middle: "vcenter",
      bottom: "bottom",
    };
    const mode = modes[where];
    if (mode === undefined) return;
    alignSelection(mode);
    return;
  }
  runHistoryAction("liquid_cover_align_action", "Align layers", () => {
    const item = items[0];
    if (!item) return;
    const b = item.bounds();
    let dx = 0,
      dy = 0;
    if (where === "left") dx = 0 - b.left;
    if (where === "center") dx = 0.5 - (b.left + b.right) / 2;
    if (where === "right") dx = 1 - b.right;
    if (where === "top") dy = 1 - b.top;
    if (where === "middle") dy = 0.5 - (b.bottom + b.top) / 2;
    if (where === "bottom") dy = 0 - b.bottom;
    item.setPos(item.x() + dx, item.y() + dy);
    syncWorkbenchReadout();
    updateSelectionOverlay();
    scheduleRender();
  });
}

// ---- AI auto-style (reuses the app's local/cloud model plumbing) ----
// tr() echoes the key back when a string is missing, so a truthy result is not
// proof of a real translation — compare against the key to fall back correctly.

function tr(key: string, fallback?: string, ...args: unknown[]): string {
  if (fallback === undefined) return typeof deskT === "function" ? deskT(key, ...args) : key;
  const v = typeof deskT === "function" ? deskT(key, ...args) : key;
  return v && v !== key
    ? v
    : String(fallback || "").replace(/\{(\d+)\}/g, (match, index) => {
        const arg = args[Number(index)];
        return arg === undefined ? match : String(arg);
      });
}

function aiStatus(key: string, fallback: string): void {
  const el = $("lc-ai-status");
  if (!el) return;
  el.textContent = tr("liquid_cover_ai_" + key, fallback);
}

// For dynamic, already-localized messages (the explainable AI choice, export
// dimensions) — bypass the key table and show the text verbatim.

function aiStatusText(text: string): void {
  const el = $("lc-ai-status");
  if (el) el.textContent = text || "";
}

function clampNum(v: unknown, min: number, max: number, def: number): number {
  const n = Number(v);
  if (!isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

function validHex(s: unknown): string | null {
  return typeof s === "string" && /^#[0-9a-fA-F]{6}$/.test(s) ? s : null;
}

function parseJsonLoose(text: unknown): AiLookSpec | null {
  if (!text) return null;
  const s = String(text)
    .replace(/```json/gi, "```")
    .replace(/```/g, "")
    .trim();
  const a = s.indexOf("{"),
    b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(s.slice(a, b + 1));
  } catch (e) {
    return null;
  }
}

function coverPromptBody(id: string): string {
  const projectId = typeof activeProjectId === "undefined" ? null : activeProjectId;
  const resolved = window.AISystem6PromptFilesRuntime?.resolvePromptFile?.(id, projectId, "en");
  const record = window.AISystem6PromptFiles?.find?.((item) => item.id === id);
  const body = (resolved?.status === "ready" ? resolved.body : record?.en) as string | undefined;
  if (!body) throw new Error(`Liquid Cover prompt file unavailable: ${id}`);
  if (resolved?.status === "ready") window.AISystem6PromptFilesRuntime?.recordPromptRun?.(projectId, id, resolved);
  return body;
}

function activeAspectKey() {
  const b = document.querySelector(".liquid-cover-window .lc-aspect button.is-active");
  return (b && (b as HTMLElement).dataset.k) || "16:9";
}

// A model failure carries a short code the status line shows.
function codedError(message: string, code: string): Error & { code: string } {
  return Object.assign(new Error(message), { code });
}

function errorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = error.code;
    if (typeof code === "string" && code) return code;
  }
  return "error";
}

// Ask the model for a BACKGROUND text-to-image prompt (title is overlaid in
// glass later). Returns the prompt string with both GPT-Image and universal
// sections; throws Error with .code on failure.
async function requestBgPromptText() {
  if (typeof fetchModelPayload !== "function") throw codedError("no model", "unavailable");
  const brief = aiBrief();
  if (!brief) throw codedError("empty", "empty");
  const aspect = activeAspectKey();
  const imgUrl = aiVisionOn() ? currentBgDataUrl(640) : null;
  const titleText = layers.map((l) => l.text.replace(/\n/g, " ")).join(" / ");
  const messages = window.AISystem6ImagePromptRuntime
    ? window.AISystem6ImagePromptRuntime.buildImagePromptMessages({
        idea: brief,
        title: titleText,
        aspect,
        background: true,
      })
    : [];
  const userMessage = messages.find((message) => message.role === "user");
  // The runtime hands the prompt over as one text part; the picture joins it as
  // a second part of the same user message.
  if (imgUrl && userMessage && typeof userMessage.content === "string") {
    userMessage.content = [
      { type: "text", text: userMessage.content },
      { type: "image_url", image_url: { url: imgUrl } },
    ];
  }
  const response = await fetchModelPayload(
    {
      model: typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : undefined,
      messages: userMessage ? messages : [],
      temperature: 0.8,
      ai_system6_task_kind: "chat",
    },
    typeof getLongTaskSignal === "function" ? getLongTaskSignal() : null,
  );
  const data = await readChatJson(response);
  const content = (
    (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) ||
    ""
  ).trim();
  if (!content) throw codedError("empty response", "parse");
  return content;
}

function showBgPrompt(text: string): void {
  const out = $textarea("lc-t2i-out");
  if (!out) return;
  out.value = text;
  out.hidden = false;
  $req<HTMLButtonElement>("lc-t2i-copy").hidden = false;
}

async function writeBgPrompt() {
  aiStatus("thinking", "Thinking…");
  const button = $("lc-t2i-go");
  setBusy(button, true, tr("liquid_cover_ai_thinking", "Thinking…"));
  try {
    showBgPrompt(await requestBgPromptText());
    aiStatus("t2i_done", "Prompt ready — copy it");
  } catch (e) {
    aiStatus(errorCode(e), "Model request failed");
  } finally {
    setBusy(button, false);
  }
}

async function copyBgPrompt(): Promise<void> {
  const out = $textarea("lc-t2i-out");
  if (!out || !out.value) return;
  // Both paths can fail silently (a denied clipboard, an unsupported
  // execCommand). The prompt stays on screen either way, so say which
  // happened instead of claiming a copy that never occurred.
  let copied = false;
  try {
    await navigator.clipboard.writeText(out.value);
    copied = true;
  } catch (e) {
    out.removeAttribute("readonly");
    out.select();
    try {
      copied = document.execCommand("copy") === true;
    } catch (e2) {
      /* noop */
    }
    out.setAttribute("readonly", "");
  }
  if (copied) aiStatus("t2i_copied", "Copied");
  else aiStatus("t2i_copy_failed", "The clipboard is unavailable — select the prompt and copy it by hand.");
}

// The bottom ask bar is the primary control: the user only describes a mood,
// and the model configures (nearly) every parameter at once — optionally
// reading the current background image.
function aiBrief() {
  return (
    ($req<HTMLInputElement>("lc-ask-input").value || "").trim() ||
    layers.map((l) => l.text.replace(/\n/g, " ")).join(" / ")
  );
}

function aiVisionOn() {
  return !!$input("lc-ask-vision")?.checked;
}

// Deterministic keyword adjustments — no model, instant, predictable. Relative
// words ("通透一点 / 更厚 / 加点色散 / 阴影少一些") nudge the actual sliders
// so the common case never depends on an LLM (and never "feels magic").
// Returns null when no keyword matched (the caller falls through to the model);
// otherwise returns a list of localized "label before → after" strings so the
// status line reports exactly what changed — never a vague "adjusted".

function applyNudges(brief: string): string[] | null {
  const s = String(brief).toLowerCase();
  if (/9to5mac|9to5|ninefive|九五|logo glass|hero glass|徽标玻璃|玻璃徽标/.test(s)) {
    const r = applyRecipeByName("ninefive");
    return r ? [recipeLabel(r.key)] : null;
  }
  let mag = 1;
  if (/一点|一些|些许|稍|略|slightly|a bit|a little/.test(s)) mag = 0.5;
  if (/更|再|很|非常|强烈|大幅|more |very |much /.test(s)) mag = 1.8;
  // Reduction words flip the keyword's built-in direction, so "阴影少一些"
  // means LESS shadow even though the 阴影 entry's base delta is positive.
  // "低" must not match inside 低调 (its own keyword below); bare 淡/小 are
  // too ambiguous (淡蓝色 = a light-blue tint, not "less"), so only their
  // unambiguous compounds count.
  const flip =
    /少|减|降|低(?!调)|弱|去掉|取消|不要|别|淡一|淡些|变淡|调淡|小一|小些|变小|调小|less|weaker|lower|reduce|remove|fewer|decrease/.test(
      s,
    )
      ? -1
      : 1;
  let hit = false;

  const changes: string[] = [];
  const fmt = (n: number): number => Math.round(n * 100) / 100;
  const labelOf = (id: string) => {
    const el = $control(id);
    const box = el && el.closest ? el.closest("label") : null;
    const span = box ? box.querySelector("span") : null;
    return (span && span.textContent.trim()) || id;
  };
  const report = (id: string, before: number, after: number): void => {
    if (after !== before) changes.push(labelOf(id) + " " + fmt(before) + " → " + fmt(after));
  };
  const cur = (id: string) => controlNumber(id);
  const adj = (id: string, d: number, min: number, max: number) => {
    const x = $control(id);
    if (x) {
      const before = cur(id);
      x.value = String(clampNum(before + d * mag * flip, min, max, before));
      hit = true;
      report(id, before, cur(id));
    }
  };
  const adjLayer = (f: GlassNumericField, d: number, min: number, max: number, labelId: string) => {
    let before: number | null = null;
    layers.forEach((L: GlassLayer, i: number) => {
      const b = +L[f] || 0;
      L[f] = clampNum(b + d * mag * flip, min, max, b);
      if (i === sel) before = b;
    });
    hit = true;
    const selectedNow = layers[sel];
    if (before != null && selectedNow) report(labelId, before, +selectedNow[f]);
  };
  if (/通透|透明|清澈|clear|transparent/.test(s)) {
    adjLayer("tintAlpha", -15, 0, 100, "lc-tint-alpha");
    adj("lc-blur-radius", -8, 0, 80);
    adj("lc-brightness", -4, -50, 50);
  }
  if (/磨砂|朦胧|雾|frost/.test(s)) {
    adj("lc-blur-radius", 12, 0, 80);
  }
  if (/清晰|锐|sharp|crisp/.test(s)) {
    adj("lc-blur-radius", -10, 0, 80);
  }
  if (/厚|thick/.test(s)) {
    adjLayer("refThickness", 14, 1, 80, "lc-thickness");
  }
  if (/薄|thin/.test(s)) {
    adjLayer("refThickness", -12, 1, 80, "lc-thickness");
  }
  if (/亮|高光|发光|闪|bright|glow|shiny/.test(s)) {
    adj("lc-light-intensity", 16, 0, 100);
    adj("lc-brightness", 5, -50, 50);
  }
  if (/暗|柔|低调|dark|soft|subtle|dim/.test(s)) {
    adj("lc-light-intensity", -16, 0, 100);
    adj("lc-brightness", -5, -50, 50);
  }
  if (/眩光|glare|反光|specular/.test(s)) {
    adj("lc-light-intensity", 14, 0, 100);
    adj("lc-splay", 12, 0, 100);
  }
  if (/色散|彩虹|虹彩|dispersion|rainbow|chromatic/.test(s)) {
    adj("lc-dispersion", 8, 0, 100);
  }
  if (/染色|着色|彩色|tint/.test(s)) {
    adjLayer("tintAlpha", 18, 0, 100, "lc-tint-alpha");
  }
  if (/阴影|shadow/.test(s)) {
    adj("lc-shadow-factor", 12, 0, 100);
  }
  if (/折射|弯曲|refract|warp/.test(s)) {
    adj("lc-refraction", 14, 0, 100);
  }
  if (/放大|magnif/.test(s)) {
    adj("lc-magnify", 0.25, -4, 4);
  }
  if (hit) {
    loadLayerIntoPanel();
    syncValueLabels();
    renderNow();
    scheduleRender();
  }
  return hit ? changes : null;
}

async function aiSuggestStyle() {
  const brief = aiBrief();
  if (!brief) {
    aiStatus("empty", "Describe the cover first");
    return;
  }
  // Try deterministic adjustments first — instant and predictable, no model.
  beginHistory("liquid_cover_style_action", "Change style");
  const nudged = applyNudges(brief);
  if (nudged) {
    commitHistory();
    aiStatusText(
      nudged.length
        ? nudged.join(" · ")
        : tr("liquid_cover_ai_nudge_limit", "Already at the limit — values unchanged."),
    );
    return;
  }
  cancelHistory();
  if (typeof fetchModelPayload !== "function") {
    aiStatus("unavailable", "No model available");
    return;
  }
  aiStatus("thinking", "Thinking…");
  const button = $("lc-ask-go");
  setBusy(button, true, tr("liquid_cover_ai_thinking", "Thinking…"));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const imgUrl = aiVisionOn() ? currentBgDataUrl(640) : null;
    // The model is an ART DIRECTOR, not a shader. It never emits optics — it
    // picks ONE named material from the catalog and makes color/light calls a
    // person could make. The numbers are owned by the recipe table on our side.
    const sys = coverPromptBody("other-apps.liquid-cover-style");
    const catalog =
      'Glass materials (choose exactly one as "recipe"):\n' +
      PRESETS.map((r) => "- " + r.key + ": " + r.desc).join("\n");
    const decide =
      'Return exactly: {"recipe":"' +
      RECIPE_KEYS.join("|") +
      '",' +
      '"tintColor":"#rrggbb","tintStrength":"none|subtle|medium|strong",' +
      '"light":"top|top-left|left|bottom-left|bottom|bottom-right|right|top-right",' +
      '"modifiers":[]}. ' +
      'modifiers is 0-2 of: "brighter","softer","thinner","thicker","more-frosted","clearer","more-color","more-dispersion". ' +
      'Choose the recipe that best fits the mood. Use tintStrength "none" unless a colour clearly serves the mood. Do not add fields.';
    const visionNote = imgUrl
      ? '\nThe attached image is the background. Pick a tintColor that complements it with good contrast where the title sits, and set "light" to the direction the brightest light comes from in the image. Also add two fields: "busyness":"clean|moderate|busy" = how visually busy/detailed the area behind the title is (busy = lots of texture/contrast), and "backdrop":"light|mid|dark" = the overall tone of the area behind the title.'
      : '\nNo background image is attached; infer "light" and any tint from the mood alone.';
    const user =
      "Mood / brief: " +
      brief +
      "\nTitle text (do not change it): " +
      layers.map((l) => l.text).join(" / ") +
      "\n\n" +
      catalog +
      "\n\n" +
      decide +
      visionNote;
    const userMessage = imgUrl
      ? {
          role: "user",
          content: [
            { type: "text", text: user },
            { type: "image_url", image_url: { url: imgUrl } },
          ],
        }
      : { role: "user", content: user };
    const response = await fetchModelPayload(
      {
        model: typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : undefined,
        messages: [{ role: "system", content: sys }, userMessage],
        temperature: 0.4,
        ai_system6_task_kind: "chat",
      },
      ctrl.signal,
    );
    const data = await readChatJson(response);
    const content =
      data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    const spec = parseJsonLoose(content);
    if (!spec || !spec.recipe) {
      aiStatus("parse", "Model returned no usable choice");
      return;
    }
    // Map the model's semantic choice → physics, all on our side.
    beginHistory("liquid_cover_style_action", "Change style");
    if (!applyRecipeByName(spec.recipe)) applyRecipeByName("clear");
    const tintApplied = applyVisionTint(spec, recipeByKey(spec.recipe) || recipeByKey("clear"));
    const ang = lightToAngle(spec.light);
    if (ang != null) setSlider("lc-light-angle", ang, -180, 180);
    const applied = applyModifiers(spec.modifiers);
    const busy = imgUrl ? applyBusyness(spec.busyness) : null; // background-adaptive thickness/frost
    const tone = imgUrl ? applyBackdrop(spec.backdrop) : null; // background-adaptive shadow
    loadLayerIntoPanel();
    syncValueLabels();
    renderNow();
    scheduleRender();
    commitHistory();
    aiStatusText(
      describeChoice({
        recipe: recipeByKey(spec.recipe) ? spec.recipe : "clear",
        tintColor: spec.tintColor,
        tintStrength: tintApplied || "none",
        light: spec.light,
        busyness: busy ?? undefined,
        backdrop: tone ?? undefined,
        modifiers: applied,
      }),
    );
  } catch (e) {
    cancelHistory();
    aiStatus(ctrl.signal.aborted ? "timeout" : "error", "Model request failed");
  } finally {
    clearTimeout(timer);
    setBusy(button, false);
  }
}

function setInspectorPanel(name: string | null | undefined): void {
  const target = String(name || "layers");

  const layersCopy: readonly [string, string, string, string] = [
    "liquid_cover_type_properties",
    "Type properties",
    "liquid_cover_type_hint",
    "Select a layer, then change only what matters to it.",
  ];
  const inspectorCopy: Record<string, readonly [string, string, string, string]> = {
    layers: layersCopy,
    media: [
      "liquid_cover_background_properties",
      "Background",
      "liquid_cover_background_hint",
      "Use a built-in scene or bring in your own image.",
    ],
    stack: [
      "liquid_cover_stack_properties",
      "Picture layer",
      "liquid_cover_stack_hint",
      "Blend, opacity, clipping and cut-out for the selected picture or adjustment.",
    ],
    glass: [
      "liquid_cover_glass_properties",
      "Glass material",
      "liquid_cover_glass_hint",
      "Start with a proven look; open fine-tune only when you need it.",
    ],
    export: [
      "liquid_cover_export_properties",
      "Export",
      "liquid_cover_export_hint",
      "Choose the output once the composition is ready.",
    ],
  };
  document.querySelectorAll<HTMLElement>(".liquid-cover-window [data-lc-inspector-tab]").forEach((button) => {
    const active = button.dataset.lcInspectorTab === target;
    button.classList.toggle("is-active", active);
    if (button.getAttribute("role") === "tab") {
      button.setAttribute("aria-selected", active ? "true" : "false");
    } else {
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }
  });
  document.querySelectorAll<HTMLElement>("#liquid-cover-app [data-lc-inspector-panel]").forEach((panel) => {
    const active = panel.dataset.lcInspectorPanel === target;
    panel.classList.toggle("is-active", active);
    panel.hidden = !active;
  });
  const copy = inspectorCopy[target] ?? layersCopy;
  const title = $("lc-inspector-title");
  const hint = $("lc-inspector-hint");
  if (title) {
    title.dataset.i18n = copy[0];
    title.textContent = tr(copy[0], copy[1]);
  }
  if (hint) {
    hint.dataset.i18n = copy[2];
    hint.textContent = tr(copy[2], copy[3]);
  }
  if (target === "export") {
    renderNow();
  }
  if (target === "media") renderAlbumPanel();
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
  if (typeof syncRovingTabStops === "function") {
    const tablist = document.querySelector(".liquid-cover-window .lc-toolbar-modes");
    if (tablist) syncRovingTabStops(tablist);
  }
}

function wireInspectorTabs() {
  document.querySelectorAll<HTMLElement>(".liquid-cover-window [data-lc-inspector-tab]").forEach((button) => {
    button.addEventListener("click", () => setInspectorPanel(button.dataset.lcInspectorTab));
  });
  setInspectorPanel("layers");
}

function wireStageExpand() {
  const btn = $("lc-stage-expand");
  const win = document.querySelector(".liquid-cover-window");
  if (!btn || !win) return;
  btn.addEventListener("click", () => {
    const focused = win.classList.toggle("is-stage-focused");
    btn.setAttribute("aria-pressed", focused ? "true" : "false");
  });
}

function wrapDegrees(value: number): number {
  let result = value % 360;
  if (result > 180) result -= 360;
  if (result < -180) result += 360;
  return result;
}

// Scale and rotate a picture from the selection box's handles.

function startPictureTransform(event: PointerEvent, kind: "scale" | "rotate", S: CoverPictureLayer): void {
  event.preventDefault();
  event.stopPropagation();
  const rect = canvas.getBoundingClientRect();
  const center: Point2D = { x: rect.left + S.x * rect.width, y: rect.top + (1 - S.y) * rect.height };
  const startDx = event.clientX - center.x;
  const startDy = event.clientY - center.y;
  const startDistance = Math.max(8, Math.hypot(startDx, startDy));
  const startAngle = Math.atan2(startDy, startDx);
  const origin = { scale: S.scale, rotation: S.rotation };
  beginHistory("liquid_cover_transform_action", "Transform layer");
  const handle = event.currentTarget;
  if (!(handle instanceof HTMLElement)) return;
  handle.setPointerCapture(event.pointerId);
  let moved = false;
  const detach = (pointerId: number): void => {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", end);
    handle.removeEventListener("pointercancel", cancel);
    try {
      handle.releasePointerCapture(pointerId);
    } catch (error) {
      /* noop */
    }
  };
  function move(moveEvent: PointerEvent): void {
    moved = true;
    const dx = moveEvent.clientX - center.x;
    const dy = moveEvent.clientY - center.y;
    if (kind === "scale")
      S.scale = clampNum(origin.scale * clampNum(Math.hypot(dx, dy) / startDistance, 0.2, 5, 1), 0.05, 3, origin.scale);
    else if (S.placement !== "registered")
      S.rotation = wrapDegrees(origin.rotation + ((Math.atan2(dy, dx) - startAngle) * 180) / Math.PI);
    renderStackInspector();
    updateSelectionOverlay();
    scheduleRender();
  }
  function end(endEvent: PointerEvent): void {
    detach(endEvent.pointerId);
    if (moved) commitHistory();
    else cancelHistory();
  }
  function cancel(cancelEvent: PointerEvent): void {
    detach(cancelEvent.pointerId);
    S.scale = origin.scale;
    S.rotation = origin.rotation;
    cancelHistory();
    renderStackInspector();
    scheduleRender();
  }
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", cancel);
}

function wireTransformHandles() {
  const scaleHandle = $("lc-transform-scale");
  const rotateHandle = $("lc-transform-rotate");
  if (!scaleHandle || !rotateHandle || !canvas) return;

  const startTransform = (event: PointerEvent, kind: "scale" | "rotate"): void => {
    if (event.button !== 0) return;
    const movable = movableItems();
    if (movable.length !== 1) return;
    const item = movable[0];
    if (!item) return;
    if (!item.glass) {
      startPictureTransform(event, kind, item.ref);
      return;
    }
    const root = item.ref;
    event.preventDefault();
    event.stopPropagation();
    const members = uniqueLayers([root, ...linkedChildren(root).filter((child) => !child.hidden && !child.locked)]);
    const rect = canvas.getBoundingClientRect();
    const center: Point2D = {
      x: rect.left + root.cx * rect.width,
      y: rect.top + (1 - root.cy) * rect.height,
    };
    const startDx = event.clientX - center.x;
    const startDy = event.clientY - center.y;
    const state: GlassTransformState = {
      kind,
      root,
      members,
      center,
      startX: event.clientX,
      startY: event.clientY,
      startDistance: Math.max(8, Math.hypot(startDx, startDy)),
      startAngle: Math.atan2(startDy, startDx),
      moved: false,
      originals: members.map((L) => ({
        L,
        fontSize: L.fontSize,
        rotation: L.rotation,
        cx: L.cx,
        cy: L.cy,
      })),
    };
    beginHistory("liquid_cover_transform_action", "Transform layer");
    const handle = event.currentTarget;
    if (!(handle instanceof HTMLElement)) return;
    handle.setPointerCapture(event.pointerId);

    const move = (moveEvent: PointerEvent): void => {
      if (!state.moved && Math.hypot(moveEvent.clientX - state.startX, moveEvent.clientY - state.startY) < 2) return;
      state.moved = true;
      const dx = moveEvent.clientX - state.center.x;
      const dy = moveEvent.clientY - state.center.y;
      if (state.kind === "scale") {
        const ratio = clampNum(Math.hypot(dx, dy) / state.startDistance, 0.2, 5, 1);
        state.originals.forEach((origin) => {
          origin.L.fontSize = clampNum(origin.fontSize * ratio, 20, 600, origin.fontSize);
          if (origin.L !== state.root) {
            origin.L.cx = state.root.cx + (origin.cx - state.root.cx) * ratio;
            origin.L.cy = state.root.cy + (origin.cy - state.root.cy) * ratio;
          }
        });
      } else {
        const delta = Math.atan2(dy, dx) - state.startAngle;
        const cosine = Math.cos(-delta);
        const sine = Math.sin(-delta);
        state.originals.forEach((origin) => {
          origin.L.rotation = wrapDegrees(origin.rotation + (delta * 180) / Math.PI);
          if (origin.L !== state.root) {
            const ox = origin.cx - state.root.cx;
            const oy = origin.cy - state.root.cy;
            origin.L.cx = state.root.cx + ox * cosine - oy * sine;
            origin.L.cy = state.root.cy + ox * sine + oy * cosine;
          }
        });
      }
      rebuildAllSDF();
      loadLayerIntoPanel();
      updateSelectionOverlay();
      scheduleRender();
    };
    const end = (endEvent: PointerEvent): void => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", cancel);
      try {
        handle.releasePointerCapture(endEvent.pointerId);
      } catch (error) {
        /* noop */
      }
      if (state.moved) commitHistory();
      else cancelHistory();
    };
    const cancel = (cancelEvent: PointerEvent): void => {
      state.originals.forEach((origin) => {
        origin.L.fontSize = origin.fontSize;
        origin.L.rotation = origin.rotation;
        origin.L.cx = origin.cx;
        origin.L.cy = origin.cy;
      });
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", cancel);
      try {
        handle.releasePointerCapture(cancelEvent.pointerId);
      } catch (error) {
        /* noop */
      }
      cancelHistory();
      rebuildAllSDF();
      loadLayerIntoPanel();
      scheduleRender();
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", cancel);
  };

  scaleHandle.addEventListener("pointerdown", (event) => startTransform(event, "scale"));
  rotateHandle.addEventListener("pointerdown", (event) => startTransform(event, "rotate"));
}

function wireHistoryControls() {
  const ids = [
    "lc-text",
    "lc-font",
    "lc-font-size",
    "lc-font-weight",
    "lc-letter-spacing",
    "lc-rotation",
    "lc-thickness",
    "lc-tint-color",
    "lc-tint-alpha",
    "lc-layer-solid",
    ...HISTORY_CONTROL_IDS,
  ];
  ids.forEach((id) => {
    const control = $(id);
    if (!control) return;
    const begin = () => beginHistory("liquid_cover_edit_action", "Edit layer");
    control.addEventListener("pointerdown", begin);
    control.addEventListener("focusin", begin);
    control.addEventListener("change", commitHistory);
    control.addEventListener("blur", commitHistory);
    if (control.matches('input[type="range"]')) {
      control.addEventListener("pointerup", commitHistory);
      control.addEventListener("pointercancel", cancelHistory);
      control.addEventListener("keydown", (event) => {
        if (/^(Arrow|Page|Home|End)/.test(event.key)) begin();
      });
    }
  });
}

function wireStageKeyboard() {
  if (!canvas) return;
  canvas.addEventListener("keydown", (event) => {
    const command = event.metaKey || event.ctrlKey;
    // ⌘Z / ⇧⌘Z arrive through the desk's Edit menu route, which asks the
    // history registered below; answering them here as well undid twice.
    if (command && event.key.toLowerCase() === "y") {
      event.preventDefault();
      redoEditor();
      return;
    }
    if (command && event.key.toLowerCase() === "d") {
      event.preventDefault();
      duplicateSelectedLayers();
      return;
    }
    if (command && event.key.toLowerCase() === "a") {
      event.preventDefault();
      selectAllLayers();
      renderLayerList();
      loadLayerIntoPanel();
      return;
    }
    if (command && (event.key === "[" || event.key === "]")) {
      event.preventDefault();
      const forward = event.key === "]";
      moveSelectedLayer(event.shiftKey ? (forward ? "top" : "bottom") : forward ? "up" : "down");
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      selectOnly(sel);
      renderLayerList();
      return;
    }
    if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      removeSelectedLayer();
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const stepPx = event.shiftKey ? 10 : 1;
    const dx = (event.key === "ArrowLeft" ? -stepPx : event.key === "ArrowRight" ? stepPx : 0) / DESIGN_W;
    const dy = (event.key === "ArrowDown" ? -stepPx : event.key === "ArrowUp" ? stepPx : 0) / DESIGN_H;
    beginHistory("liquid_cover_move_action", "Move layer");
    const S = subjectLayer();
    if (dragFgMode && S && pictureMovable(S)) {
      pictureItem(S).setPos(S.x + dx, S.y + dy);
    } else {
      movableItems().forEach((item) => {
        item.setPos(item.x() + dx, item.y() + dy);
      });
    }
    syncWorkbenchReadout();
    updateSelectionOverlay();
    scheduleRender();
    commitHistory();
  });
}

function wireHistoryKeyboard() {
  document.addEventListener("keydown", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target === canvas || !target.closest(".liquid-cover-window")) return;
    const command = event.metaKey || event.ctrlKey;
    if (!command) return;
    const key = event.key.toLowerCase();
    if (key === "y") {
      event.preventDefault();
      redoEditor();
    } else if (key === "d" && !target.matches("input, textarea, select")) {
      event.preventDefault();
      duplicateSelectedLayers();
    }
  });
}

function wireFineTuneGroups() {
  const fineTune = document.querySelector("#liquid-cover-app .lc-finetune");
  if (!fineTune) return;
  fineTune.addEventListener("toggle", () => {
    if (!(fineTune as HTMLDetailsElement).open) return;
    document.querySelectorAll<HTMLDetailsElement>("#liquid-cover-app .lc-tune-group").forEach((group) => {
      group.open = true;
    });
  });
}

function wireCoverDocument() {
  const title = $input("lc-cover-title");
  if (title)
    title.addEventListener("input", () => {
      cover.title = title.value;
      markCoverDirty();
    });
  $req<HTMLButtonElement>("lc-add-picture").addEventListener("click", () =>
    $req<HTMLInputElement>("lc-picture-file").click(),
  );
  $req<HTMLInputElement>("lc-picture-file").addEventListener("change", (e) => {
    const input = eventTargetInput(e.target);
    if (!input) return;
    const f = input.files && input.files[0];
    input.value = "";
    if (f) addPictureFromFile(f, "layer");
  });
  $req<HTMLButtonElement>("lc-add-album").addEventListener("click", () => showAlbumPanel());
  document.querySelectorAll<HTMLElement>("#lc-album-as button").forEach((button) => {
    button.addEventListener("click", () => {
      const as = button.dataset.as;
      if (as) albumAs = as;
      renderAlbumPanel();
    });
  });
  $req<HTMLButtonElement>("lc-add-adjust-bc").addEventListener("click", () => addAdjustmentLayer("brightnessContrast"));
  $req<HTMLButtonElement>("lc-add-adjust-hs").addEventListener("click", () => addAdjustmentLayer("hueSaturation"));
  $req<HTMLButtonElement>("lc-add-adjust-blur").addEventListener("click", () => addAdjustmentLayer("blur"));
  document.querySelectorAll<HTMLElement>(".lc-align-selection [data-align]").forEach((button) => {
    button.addEventListener("click", () => {
      const mode = button.dataset.align;
      if (mode) alignSelection(mode);
    });
  });
  document.querySelectorAll<HTMLElement>(".lc-distribute-selection [data-distribute]").forEach((button) => {
    button.addEventListener("click", () => {
      const axis = button.dataset.distribute;
      if (axis) distributeSelection(axis);
    });
  });
  $req<HTMLButtonElement>("lc-cutout-go").addEventListener("click", removeBackground);
  $req<HTMLButtonElement>("lc-cutout-clear").addEventListener("click", clearCutout);
  $req<HTMLButtonElement>("lc-cutout-refine").addEventListener("click", () => {
    maskBrush.on = !maskBrush.on;
    canvas.classList.toggle("is-mask-brush", maskBrush.on);
    syncCutoutControls();
  });
  const brushModes: Array<[string, string]> = [
    ["lc-brush-add", "add"],
    ["lc-brush-subtract", "subtract"],
  ];
  brushModes.forEach(([id, mode]) => {
    $req(id).addEventListener("click", () => {
      maskBrush.mode = String(mode || "");
      ["lc-brush-add", "lc-brush-subtract"].forEach((other: string) => {
        const active = other === id;
        $req(other).classList.toggle("is-active", active);
        $req(other).setAttribute("aria-pressed", active ? "true" : "false");
      });
    });
  });
  $req<HTMLInputElement>("lc-brush-size").addEventListener("input", () => {
    maskBrush.size = +$req<HTMLInputElement>("lc-brush-size").value;
    syncValueLabels();
  });
  $req<HTMLButtonElement>("lc-cutout-model-choose").addEventListener("click", () =>
    $req<HTMLInputElement>("lc-cutout-model-file").click(),
  );
  $req<HTMLInputElement>("lc-cutout-model-file").addEventListener("change", async (e) => {
    const input = eventTargetInput(e.target);
    if (!input) return;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (!files.length) return;
    try {
      await ensureLiquidCoverCutoutModule();
      const cutout = window.AISystem6CoverCutout;
      if (!cutout) throw new Error("cutout module unavailable");
      const result = await cutout.importFiles(files);
      if (result.ok) {
        $req("lc-cutout-model").hidden = true;
        aiStatusText(
          tr("liquid_cover_cutout_model_kept", "Model files kept on this computer. Press Remove Background again."),
        );
      } else {
        showCutoutModelNeed({ missing: result.missing });
      }
    } catch {
      aiStatusText(tr("liquid_cover_cutout_unavailable", "The cut-out module could not be loaded."));
    }
  });
  wirePictureDrops();
}

function wire() {
  wireInspectorTabs();
  wireStageExpand();
  wireStageKeyboard();
  wireHistoryKeyboard();
  wireTransformHandles();
  wireFineTuneGroups();
  wireFontControls();
  wireHistoryControls();
  wireCoverDocument();
  $req<HTMLButtonElement>("lc-undo").addEventListener("click", undoEditor);
  $req<HTMLButtonElement>("lc-redo").addEventListener("click", redoEditor);

  // keep the blue track fill in sync while any slider is dragged
  const app = $("liquid-cover-app");
  if (app)
    app.addEventListener("input", (e) => {
      const t = e.target;
      if (t instanceof HTMLInputElement && t.matches('input[type="range"]')) updateSliderFill(t);
    });

  // aspect buttons: each size is a variant of this one cover
  document.querySelectorAll<HTMLElement>(".liquid-cover-window .lc-aspect button").forEach((b) => {
    b.addEventListener("click", () => {
      const key = b.dataset.k;
      if (key) switchCoverVariant(key);
    });
  });

  // per-layer text geometry → rebuild that layer's SDF
  ["lc-text", "lc-font", "lc-font-size", "lc-font-weight", "lc-letter-spacing", "lc-rotation"].forEach((id: string) => {
    $req(id).addEventListener("input", () => {
      const L = layers[sel];
      if (id === "lc-text") {
        if (L) L.text = $req<HTMLTextAreaElement>("lc-text").value;
      } else if (id === "lc-font") {
        if (!applyFontSelection()) return;
      } else {
        const fieldByControl: Record<string, GlassNumericField> = {
          "lc-font-size": "fontSize",
          "lc-font-weight": "fontWeight",
          "lc-letter-spacing": "letterSpacing",
          "lc-rotation": "rotation",
        };
        const field = fieldByControl[id];
        if (L && field) L[field] = +$req<HTMLInputElement>(id).value;
      }
      syncValueLabels();
      // dragging or typing: a draft now, the exact field when input settles
      requestLayerSDF(sel, id !== "lc-font");
      if (id === "lc-text") renderLayerList();
      scheduleRender();
    });
    // <select> also fires "change"; a range fires it on release
    $req(id).addEventListener("change", () => {
      if (id === "lc-font" && applyFontSelection()) {
        rebuildLayerSDF(sel);
        scheduleRender();
      } else if ($control(id)?.type === "range") {
        requestLayerSDF(sel, false);
      }
    });
  });

  // per-layer optics → re-render only
  const layerOptics: Array<[string, "refThickness" | "tintColor" | "tintAlpha"]> = [
    ["lc-thickness", "refThickness"],
    ["lc-tint-color", "tintColor"],
    ["lc-tint-alpha", "tintAlpha"],
  ];
  layerOptics.forEach(([controlId, field]) => {
    $req<HTMLInputElement>(controlId).addEventListener("input", () => {
      const L = layers[sel];
      setActivePreset("");
      if (field === "tintColor") {
        if (L) L[isSolidLayer(L) ? "solidColor" : "tintColor"] = $req<HTMLInputElement>(controlId).value;
      } else if (L) {
        L[field] = +$req<HTMLInputElement>(controlId).value;
      }
      syncValueLabels();
      scheduleRender();
    });
  });
  $req<HTMLInputElement>("lc-layer-solid").addEventListener("change", () => {
    const L = layers[sel];
    if (L) L.renderMode = $req<HTMLInputElement>("lc-layer-solid").checked ? "solid" : "glass";
    setActivePreset("");
    loadLayerIntoPanel();
    scheduleRender();
  });

  // global glass / shadow
  [
    "lc-light-angle",
    "lc-light-intensity",
    "lc-splay",
    "lc-refraction",
    "lc-dispersion",
    "lc-blur-radius",
    "lc-brightness",
    "lc-saturation",
    "lc-shadow-factor",
    "lc-shadow-expand",
    "lc-magnify",
    "lc-merge",
    "lc-post-blur",
  ].forEach((id: string) => {
    $req(id).addEventListener("input", () => {
      setActivePreset("");
      syncValueLabels();
      scheduleRender();
    });
  });
  $req<HTMLInputElement>("lc-material-mix").addEventListener("input", () => {
    applyMaterialMix(+$req<HTMLInputElement>("lc-material-mix").value);
  });

  const orderCommands: Array<[string, string]> = [
    ["lc-layer-bottom", "bottom"],
    ["lc-layer-down", "down"],
    ["lc-layer-up", "up"],
    ["lc-layer-top", "top"],
  ];
  orderCommands.forEach(([id, where]) => {
    $req(id).addEventListener("click", () => moveSelectedLayer(where));
  });
  const alignCommands: Array<[string, string]> = [
    ["lc-align-left", "left"],
    ["lc-align-center", "center"],
    ["lc-align-right", "right"],
    ["lc-align-top", "top"],
    ["lc-align-middle", "middle"],
    ["lc-align-bottom", "bottom"],
  ];
  alignCommands.forEach(([id, where]) => {
    $req(id).addEventListener("click", () => alignSelectedToArtboard(where));
  });
  $req<HTMLButtonElement>("lc-add-inside-text").addEventListener("click", addTextInsideSelectedShape);
  $req<HTMLButtonElement>("lc-duplicate-layer").addEventListener("click", duplicateSelectedLayers);

  // layers add/remove
  $req<HTMLButtonElement>("lc-add-layer").addEventListener("click", () => {
    if (layers.length >= MAX_LAYERS) return;
    beginHistory("liquid_cover_add_action", "Add layer");
    layers.push(makeLayer({ text: "Text", cx: 0.5, cy: Math.max(0.15, 0.5 - layers.length * 0.18) }));
    selectOnly(layers.length - 1);
    rebuildLayerSDF(sel);
    loadLayerIntoPanel();
    renderLayerList();
    setInspectorPanel("layers");
    scheduleRender();
    commitHistory();
  });
  $req<HTMLButtonElement>("lc-del-layer").addEventListener("click", removeSelectedLayer);
  // built-in preset shapes (circle / squircle / capsule) — one click, no upload
  $req<HTMLButtonElement>("lc-shape-circle").addEventListener("click", () =>
    addBuiltinShape("circle", "liquid_cover_shape_circle", "Circle"),
  );
  $req<HTMLButtonElement>("lc-shape-squircle").addEventListener("click", () =>
    addBuiltinShape("squircle", "liquid_cover_shape_squircle", "Rounded Rect"),
  );
  $req<HTMLButtonElement>("lc-shape-capsule").addEventListener("click", () =>
    addBuiltinShape("capsule", "liquid_cover_shape_capsule", "Capsule"),
  );
  // shape layers: any uploaded image becomes a glass shape via the same SDF path
  $req<HTMLButtonElement>("lc-add-shape").addEventListener("click", () => {
    if (layers.length >= MAX_LAYERS) return;
    $req<HTMLInputElement>("lc-shape-file").click();
  });
  $req<HTMLInputElement>("lc-shape-file").addEventListener("change", (e) => {
    const input = eventTargetInput(e.target);
    if (!input) return;
    const f = input.files && input.files[0];
    input.value = "";
    if (!f) return;
    loadImageFile(f, (img) => {
      if (layers.length >= MAX_LAYERS) return;
      beginHistory("liquid_cover_add_action", "Add layer");
      layers.push(
        makeLayer({
          shape: img,
          shapeAssetId: crypto.randomUUID(),
          renderMode: "glass",
          text: (f.name || "Shape").replace(/\.[^.]+$/, ""),
          cx: 0.5,
          cy: Math.max(0.15, 0.5 - (layers.length - 1) * 0.18),
        }),
      );
      selectOnly(layers.length - 1);
      rebuildLayerSDF(sel);
      loadLayerIntoPanel();
      renderLayerList();
      setInspectorPanel("glass");
      scheduleRender();
      commitHistory();
    });
  });

  // background upload: the chosen photo becomes a picture the cover can keep
  $req<HTMLButtonElement>("lc-bg-choose").addEventListener("click", () =>
    $req<HTMLInputElement>("lc-bg-input").click(),
  );
  $req<HTMLInputElement>("lc-bg-input").addEventListener("change", (e) => {
    const input = eventTargetInput(e.target);
    if (!input) return;
    const f = input.files && input.files[0];
    if (!f) return;
    clearMotionVideo(false);
    loadImageFile(f, (img) => {
      runHistoryAction("liquid_cover_subject_action", "Place picture", () => {
        const assetId = crypto.randomUUID();
        localBackgrounds.set(assetId, { image: img, file: f });
        activeBg = -1;
        setBackgroundPicture(img, { kind: "asset", assetId, name: f.name });
        if (coverProject())
          ensureStaged(assetId, localBackgrounds.get(assetId), "cover-background", 0, "background").catch(() => {});
      });
    });
  });

  // motion video background / animation export
  $req<HTMLButtonElement>("lc-motion-choose").addEventListener("click", () =>
    $req<HTMLInputElement>("lc-motion-input").click(),
  );
  $req<HTMLInputElement>("lc-motion-input").addEventListener("change", (e) => {
    const input = eventTargetInput(e.target);
    if (!input) return;
    const f = input.files && input.files[0];
    input.value = "";
    if (!f) return;
    setMotionVideoFile(f);
  });
  $req<HTMLButtonElement>("lc-motion-clear").addEventListener("click", () => clearMotionVideo(true));
  $req<HTMLSelectElement>("lc-motion-preset").addEventListener("change", () => {
    stopMotionPreview(false);
    scheduleRender();
  });
  $req<HTMLInputElement>("lc-motion-duration").addEventListener("input", () => {
    syncValueLabels();
    stopMotionPreview(false);
    scheduleRender();
  });
  $req<HTMLButtonElement>("lc-motion-preview").addEventListener("click", previewMotionOnce);
  $req<HTMLButtonElement>("lc-motion-export").addEventListener("click", exportVideo);

  // subject (the picture over the glass): every control works on a picture layer
  $req<HTMLButtonElement>("lc-fg-choose").addEventListener("click", () =>
    $req<HTMLInputElement>("lc-fg-input").click(),
  );
  $req<HTMLInputElement>("lc-fg-input").addEventListener("change", (e) => {
    const input = eventTargetInput(e.target);
    if (!input) return;
    const f = input.files && input.files[0];
    if (!f) return;
    input.value = "";
    addPictureFromFile(f, "subject");
  });
  $req<HTMLButtonElement>("lc-fg-clear").addEventListener("click", () => {
    const S = subjectLayer();
    if (!S) return;
    selectOnlyStack(S.id);
    removeSelectedStack();
  });
  $req<HTMLInputElement>("lc-fg-scale").addEventListener("input", () => {
    const S = subjectLayer();
    if (!S) return;
    beginHistory("liquid_cover_subject_action", "Place picture");
    S.scale = clampNum(+$req<HTMLInputElement>("lc-fg-scale").value / 100, 0.05, 3, S.scale);
    syncValueLabels();
    renderStackInspector();
    updateSelectionOverlay();
    scheduleRender();
  });
  $req<HTMLInputElement>("lc-fg-scale").addEventListener("change", commitHistory);
  $req<HTMLInputElement>("lc-fg-drag").addEventListener("change", () => {
    dragFgMode = $req<HTMLInputElement>("lc-fg-drag").checked;
  });
  $req<HTMLInputElement>("lc-fg-register").addEventListener("change", () => {
    const S = subjectLayer();
    if (!S) return;
    runHistoryAction("liquid_cover_subject_action", "Place picture", () => {
      applyStackField(S, "placement", $req<HTMLInputElement>("lc-fg-register").checked ? "registered" : "free");
      syncSubjectControls();
      renderStackInspector();
      scheduleRender();
    });
  });

  // Bottom ask bar: describe a mood → AI configures every parameter
  $req("lc-ask-form").addEventListener("submit", (e) => {
    e.preventDefault();
    aiSuggestStyle();
  });

  // AI write text-to-image prompt for the background
  $req<HTMLButtonElement>("lc-t2i-go").addEventListener("click", writeBgPrompt);
  $req<HTMLButtonElement>("lc-t2i-copy").addEventListener("click", copyBgPrompt);

  // drag positioning: glass layers and pictures move the same way

  let drag: DragState | null = null;
  const beginItemDrag = (e: PointerEvent, p: Point2D, items: MovableItem[]): void => {
    const ids = new Set<string>();
    items.forEach((item) => {
      ids.add(item.id);
      if (item.glass)
        linkedChildren(item.ref).forEach((child) => {
          ids.add(child.id);
        });
    });
    beginHistory("liquid_cover_move_action", "Move layer");
    const rect = canvas.getBoundingClientRect();
    drag = {
      kind: "items",
      start: p,
      originals: items.map((item) => ({ item, x: item.x(), y: item.y() })),
      bounds: boundsUnion(items.map((item) => item.bounds())),
      snapper: makeDragSnapper(ids, rect),
    };
  };
  canvas.addEventListener("pointerdown", (e) => {
    const p = pointerToUV(e);
    canvas.focus({ preventScroll: true });
    liquidDropAt(p, true);
    const brushTarget = maskBrush.on ? cutoutTarget() : null;
    const dragSubject = dragFgMode ? subjectLayer() : null;
    if (brushTarget && brushTarget.maskId && picMedia.get(brushTarget.id)?.mask) {
      // Refining the cut-out: the pointer paints the mask, it moves nothing.
      beginHistory("liquid_cover_mask_action", "Refine cut-out");
      const media = picMedia.get(brushTarget.id);
      if (media?.mask && !maskVersions.get(brushTarget.id)?.has(brushTarget.maskRev || 0))
        rememberMaskVersion(brushTarget.id, brushTarget.maskRev || 0, media.mask);
      drag = { kind: "mask", S: brushTarget, last: p };
      paintMask(brushTarget, p, p);
      scheduleRender();
    } else if (dragSubject && pictureMovable(dragSubject)) {
      const S = dragSubject;
      if (!selectedStackIds.has(S.id)) {
        selectOnlyStack(S.id);
        renderLayerList();
        renderStackInspector();
      }
      beginItemDrag(e, p, [pictureItem(S)]);
    } else {
      const hit = pickAt(p);
      if (!hit) {
        drag = {
          kind: "marquee",
          start: p,
          additive: e.shiftKey,
          baseIds: new Set(selectedLayerIds),
          moved: false,
        };
        showSelectionMarquee(marqueeBounds(p, p));
      } else if (hit.kind === "glass") {
        const hitLayer = layers[hit.index];
        if (e.shiftKey) toggleLayerSelection(hit.index);
        else if (hitLayer && !selectedLayerIds.has(hitLayer.id)) selectOnly(hit.index);
        renderLayerList();
        loadLayerIntoPanel();
        renderStackInspector();
        setInspectorPanel(isShapeLayer(layers[sel]) ? "glass" : "layers");
        if (!hitLayer || !selectedLayerIds.has(hitLayer.id)) return;
        beginItemDrag(e, p, movableItems());
      } else {
        if (e.shiftKey) {
          if (selectedStackIds.has(hit.id) && selectedStackIds.size + selectedLayerIds.size > 1)
            selectedStackIds.delete(hit.id);
          else {
            selectedStackIds.add(hit.id);
            selStack = hit.id;
          }
        } else if (!selectedStackIds.has(hit.id)) {
          selectOnlyStack(hit.id);
        } else {
          selStack = hit.id;
        }
        renderLayerList();
        renderStackInspector();
        syncSubjectControls();
        setInspectorPanel("stack");
        const items = movableItems();
        if (!items.some((item) => item.id === hit.id)) return;
        beginItemDrag(e, p, items);
      }
    }
    canvas.setPointerCapture(e.pointerId);
    if (drag && drag.kind !== "marquee") {
      canvas.classList.add("is-grabbing");
      canvas.dataset.dragging = "true";
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    // the pointer stirs the water whether it hovers or drags glass through it
    const p = pointerToUV(e);
    liquidDropAt(p, false);
    if (!drag) return;
    if (drag.kind === "mask") {
      paintMask(drag.S, drag.last, p);
      drag.last = p;
      scheduleRender();
      return;
    }
    const rawDx = p.x - drag.start.x;
    const rawDy = p.y - drag.start.y;
    if (drag.kind === "marquee") {
      const bounds = marqueeBounds(drag.start, p);
      drag.moved ||= Math.abs(rawDx * DESIGN_W) > 3 || Math.abs(rawDy * DESIGN_H) > 3;
      showSelectionMarquee(bounds);
      if (drag.moved) {
        const hitIds = layers.filter((L) => boundsIntersect(bounds, worldBounds(L))).map((L) => L.id);
        const next = drag.additive ? new Set<string>(drag.baseIds) : new Set<string>();
        hitIds.forEach((id) => {
          next.add(id);
        });
        if (next.size) {
          selectedLayerIds.clear();
          selectedStackIds.clear();
          selStack = "";
          next.forEach((id) => {
            selectedLayerIds.add(id);
          });
          for (let i = layers.length - 1; i >= 0; i--) {
            const L = layers[i];
            if (L && selectedLayerIds.has(L.id)) {
              sel = i;
              break;
            }
          }
          renderLayerList();
          loadLayerIntoPanel();
        }
      }
      return;
    }
    moveDraggedItems(e, rawDx, rawDy);
  });
  const moveDraggedItems = (e: PointerEvent, rawDx: number, rawDy: number): void => {
    const current = drag;
    if (current?.kind !== "items") return;
    const bounds = current.bounds;
    // A drag unit always has bounds; without them there is nothing to snap.
    if (!bounds) return;
    const snapped = snapDragDelta(current.snapper, bounds, rawDx, rawDy, e.altKey);
    current.originals.forEach((origin) => {
      origin.item.setPos(origin.x + snapped.dx, origin.y + snapped.dy);
    });
    showAlignmentGuides(snapped.guideX, snapped.guideY);
    showSpacingBadge(snapped.spacing, bounds);
    syncWorkbenchReadout();
    updateSelectionOverlay();
    scheduleRender();
  };
  const endDrag = (e: PointerEvent): void => {
    // the release is the last position of the drag
    if (drag && drag.kind === "items" && e.type === "pointerup") {
      const p = pointerToUV(e);
      moveDraggedItems(e, p.x - drag.start.x, p.y - drag.start.y);
    }
    const finished = drag;
    if (finished?.kind === "marquee") clearSelectionMarquee();
    drag = null;
    clearAlignmentGuides();
    showSpacingBadge(null);
    canvas.classList.remove("is-grabbing");
    delete canvas.dataset.dragging;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch (err) {
      /* noop */
    }
    if (finished?.kind === "mask") {
      paintMask(finished.S, finished.last, pointerToUV(e));
      endMaskStroke(finished.S);
      scheduleRender();
    } else if (finished && finished.kind !== "marquee") {
      if (e.type === "pointercancel") {
        finished.originals.forEach((origin) => {
          origin.item.setPos(origin.x, origin.y);
        });
        cancelHistory();
      } else {
        commitHistory();
      }
      renderStackInspector();
    }
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  // liquid surface
  $req<HTMLSelectElement>("lc-liquid-mode").addEventListener("change", () => {
    syncLiquidControls();
    if (liquidModeValue() > 0 && liquidReady() && liquid.energy <= 0) liquidRain();
    renderNow();
  });
  ["lc-liquid-strength", "lc-liquid-drop"].forEach((id: string) => {
    $req(id).addEventListener("input", () => {
      syncValueLabels();
      renderNow();
    });
  });
  $req<HTMLButtonElement>("lc-liquid-rain").addEventListener("click", liquidRain);
  $req<HTMLButtonElement>("lc-liquid-calm").addEventListener("click", liquidCalm);
  $req<HTMLButtonElement>("lc-liquid-freeze").addEventListener("click", () => setLiquidFrozen(!liquid.frozen));
  syncLiquidControls();

  // export at full source resolution
  $req<HTMLButtonElement>("lc-export").addEventListener("click", exportPng);
  const resSel = $select("lc-export-res");
  if (resSel) resSel.addEventListener("change", updateExportDimNote);
}

// Renderer creation can fail (WebGL2 context refused — e.g. too many GPU-heavy
// tabs, GPU reset). It must never take the UI down with it: the controls are
// built first, the failure is shown visibly, and reopening the window retries.
function initRenderer() {
  try {
    renderer = new Renderer(canvas);
    return true;
  } catch (e) {
    renderer = null;
    aiStatus("webgl", "WebGL unavailable — close other GPU-heavy tabs, then reopen this window.");
    return false;
  }
}

function startRendering() {
  if (!initRenderer()) return;
  // The water controls follow the float render targets of the renderer. Without
  // this call the Ripples select and the Rain button stayed enabled and the
  // unsupported note stayed hidden until the first mode change.
  syncLiquidControls();
  aiStatusText(""); // clear a stale WebGL warning from a failed earlier attempt
  setBg(neutralBg()); // neutral until the first photo decodes (avoids a blank first frame)
  setBgFromUrl(BG_URLS[0]); // then the real built-in photo
  syncRendererPictures();
  rebuildAllSDF();
  renderNow(); // paint the first frame immediately (don't wait for rAF)
  scheduleRender();
}

function init() {
  canvas = $req<HTMLCanvasElement>("lc-canvas");
  layers.length = 0;
  layers.push(makeLayer());
  selectOnly(0);
  // A new window is a new cover; working pictures left by an earlier session
  // that was never saved are cleared.
  if (window.AISystem6EditAssets)
    (window.AISystem6EditAssets as { clearStagedAssets(options: { app: string }): unknown }).clearStagedAssets({
      app: "liquidCover",
    });
  picStack.length = 0;
  picStack.push(makeBackgroundLayer());
  picSlot = 1;
  variantKey = "16:9";
  const homeDims = aspectFor(variantKey);
  variants[variantKey] = { w: homeDims[0], h: homeDims[1], layout: {} };
  applyAspect(DESIGN_W, DESIGN_H);
  // mark the default aspect button active
  document.querySelectorAll<HTMLElement>(".liquid-cover-window .lc-aspect button").forEach((b) => {
    const active = b.dataset.k === "16:9";
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-pressed", active ? "true" : "false");
  });
  // UI first — these must exist even if WebGL is unavailable right now
  buildLayersPanel();
  buildStackInspector();
  wire();
  buildBgRow();
  buildPresetRow();
  renderLayerList();
  loadLayerIntoPanel();
  renderStackInspector();
  syncSubjectControls();
  syncAspectButtons();
  applyMaterialMix(0); // open water-clear (the Apple Liquid Glass reference), not frosted
  updateHistoryButtons();
  startRendering();
}

async function open(options: OpenWindowOptions = {}): Promise<void> {
  if (!inited) {
    init();
    inited = true;
  } else if (!renderer) {
    startRendering();
  } // WebGL failed last time — retry now
  else {
    renderNow();
    scheduleRender();
  }
  if (typeof window.AISystem6WindowManager?.openWindow === "function")
    await window.AISystem6WindowManager.openWindow("liquidCover", { ...options, skipLiquidCoverEntrypoint: true });
  if (motionVideo) renderNow();
}

function runMenuCommand(command: string): unknown {
  if (!inited) {
    init();
    inited = true;
  }

  const commands: Record<string, () => unknown> = {
    "choose-background": () => $("lc-bg-input")?.click(),
    "choose-video": () => $("lc-motion-input")?.click(),
    "choose-subject": () => $("lc-fg-input")?.click(),
    "export-png": exportPng,
    "export-video": exportVideo,
    undo: undoEditor,
    redo: redoEditor,
    save: () => saveCover(),
    "save-as": () => saveCover({ asNew: true }),
    "send-stage": () => sendCoverToStage(),
    "new": newCover,
    "add-picture": () => $("lc-picture-file")?.click(),
    "from-album": () => showAlbumPanel(),
    "remove-background": removeBackground,
    "add-adjust-brightness": () => addAdjustmentLayer("brightnessContrast"),
    "add-adjust-hue": () => addAdjustmentLayer("hueSaturation"),
    "add-adjust-blur": () => addAdjustmentLayer("blur"),
    "distribute-h": () => distributeSelection("x"),
    "distribute-v": () => distributeSelection("y"),
    "add-layer": () => {
      if (layers.length >= MAX_LAYERS) return;
      beginHistory("liquid_cover_add_action", "Add layer");
      layers.push(makeLayer({ text: "Text", cx: 0.5, cy: Math.max(0.15, 0.5 - layers.length * 0.18) }));
      selectOnly(layers.length - 1);
      rebuildLayerSDF(sel);
      renderLayerList();
      loadLayerIntoPanel();
      setInspectorPanel("layers");
      scheduleRender();
      commitHistory();
    },
    "duplicate-layer": duplicateSelectedLayers,
    "delete-layer": removeSelectedLayer,
    "text-in-shape": addTextInsideSelectedShape,
    "layer-up": () => moveSelectedLayer("up"),
    "layer-down": () => moveSelectedLayer("down"),
    "layer-top": () => moveSelectedLayer("top"),
    "layer-bottom": () => moveSelectedLayer("bottom"),
    "align-left": () => alignSelectedToArtboard("left"),
    "align-center": () => alignSelectedToArtboard("center"),
    "align-right": () => alignSelectedToArtboard("right"),
    "align-top": () => alignSelectedToArtboard("top"),
    "align-middle": () => alignSelectedToArtboard("middle"),
    "align-bottom": () => alignSelectedToArtboard("bottom"),
    "shape-circle": () => addBuiltinShape("circle", "liquid_cover_shape_circle", "Circle"),
    "shape-squircle": () => addBuiltinShape("squircle", "liquid_cover_shape_squircle", "Rounded Rect"),
    "shape-capsule": () => addBuiltinShape("capsule", "liquid_cover_shape_capsule", "Capsule"),
    "toggle-focus": () => {
      const win =
        typeof window.AISystem6WindowManager?.getWindow === "function"
          ? window.AISystem6WindowManager.getWindow("liquidCover")
          : document.querySelector('.window[data-window="liquidCover"]');
      const focused = win?.classList.toggle("is-stage-focused");
      $("lc-stage-expand")?.setAttribute("aria-pressed", focused ? "true" : "false");
    },
    "preview-motion": previewMotionOnce,
    "ai-compose": aiSuggestStyle,
  };
  return commands[command]?.();
}

function liquidCoverCommandAvailable(action: string): boolean {
  if (action === "open-liquid-cover") return true;
  const activeWindow = document.querySelector(".window.is-active");
  if ((activeWindow as HTMLElement | null)?.dataset.window !== "liquidCover") return false;
  const controlEnabled = (selector: string): boolean => {
    // The four selectors below are toolbar buttons.
    const control = document.querySelector<HTMLButtonElement>(selector);
    return !!control && !control.disabled && !control.hidden && !control.classList.contains("is-disabled");
  };
  if (action === "cover-export-video") return controlEnabled("#lc-motion-export");
  if (action === "cover-delete-layer") return controlEnabled("#lc-del-layer");
  if (action === "cover-preview-motion") return controlEnabled("#lc-motion-preview");
  if (action === "cover-remove-background") return controlEnabled("#lc-cutout-go");
  if (action === "cover-distribute-h" || action === "cover-distribute-v") return movableItems().length >= 3;
  return true;
}
export function installLiquidCoverModule(): void {
  // The window registry mounts Cover Glass through this name (appearance
  // verification); it was a classic function declaration, so publishing it
  // restores the window property it always was.
  Object.assign(window, { installLiquidCoverWindow });
  window.AISystem6LiquidCoverLoaded = true;

  installLiquidCoverWindow();

  SDF = window.AISystem6LiquidCoverSDF as LiquidCoverSDFApi;

  ({ alphaToSignedDistance, smoothSDF } = SDF);

  Renderer.prototype.rippleSize = function (this: Renderer, designW: number, designH: number): boolean {
    if (!this.rippleOK) return false;
    const gl = this.gl;
    const long = Math.max(designW, designH, 1);
    const gw = Math.max(8, Math.round((RIPPLE_GRID * designW) / long));
    const gh = Math.max(8, Math.round((RIPPLE_GRID * designH) / long));
    if (this.ripA && this.ripW === gw && this.ripH === gh) return true;
    if (!this.progRipStep) {
      this.progRipStep = program(gl, VERT, RIPPLE_STEP_FRAG);
      this.progRipDrop = program(gl, VERT, RIPPLE_DROP_FRAG);
    }
    for (const f of [this.ripA, this.ripB]) {
      if (f) {
        gl.deleteFramebuffer(f.fbo);
        gl.deleteTexture(f.tex);
      }
    }
    this.ripA = makeFBO(gl, gw, gh, true);
    this.ripB = makeFBO(gl, gw, gh, true);
    this.ripW = gw;
    this.ripH = gh;
    this.rippleReset();
    return true;
  };

  Renderer.prototype.rippleReset = function (this: Renderer): void {
    if (!this.ripA) return;
    const gl = this.gl;
    gl.clearColor(0, 0, 0, 0);
    for (const f of [this.ripA, this.ripB]) {
      if (!f) continue;
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  Renderer.prototype._ripplePass = function (
    this: Renderer,
    prog: WebGLProgram,
    setup: (gl: WebGL2RenderingContext) => void,
  ): void {
    // Both fields are finished together in rippleSize; a call without them is
    // the miss the bare property read reported.
    if (!this.ripA || !this.ripB) return;
    const gl = this.gl;
    gl.useProgram(prog);
    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, this.ripW, this.ripH);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ripB.fbo);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.ripA.tex);
    gl.uniform1i(this._u(prog, "u_state"), 0);
    setup(gl);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const a = this.ripA;
    this.ripA = this.ripB;
    this.ripB = a;
  };

  Renderer.prototype.rippleDrop = function (
    this: Renderer,
    x: number,
    y: number,
    radius: number,
    strength: number,
  ): void {
    if (!this.ripA) return;
    const long = Math.max(this.ripW, this.ripH);
    const dropProg = this.progRipDrop;
    if (!dropProg) return;
    this._ripplePass(dropProg, (gl: WebGL2RenderingContext) => {
      gl.uniform2f(this._u(dropProg, "u_center"), x, y);
      gl.uniform2f(this._u(dropProg, "u_scale"), this.ripW / long, this.ripH / long);
      gl.uniform1f(this._u(dropProg, "u_radius"), Math.max(radius, 1e-4));
      gl.uniform1f(this._u(dropProg, "u_strength"), strength);
    });
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
  };

  Renderer.prototype.rippleStep = function (this: Renderer, steps: number, damping: number): void {
    if (!this.ripA) return;
    const stepProg = this.progRipStep;
    if (!stepProg) return;
    for (let i = 0; i < steps; i++) {
      this._ripplePass(stepProg, (gl: WebGL2RenderingContext) => {
        gl.uniform2f(this._u(stepProg, "u_texel"), 1 / this.ripW, 1 / this.ripH);
        gl.uniform1f(this._u(stepProg, "u_damping"), damping);
      });
    }
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
  };

  Renderer.prototype._ensureFBOs = function (this: Renderer, w: number, h: number): void {
    if (this.w === w && this.h === h && this.fboA) return;
    const gl = this.gl;
    for (const f of [this.fboA, this.fboB, this.fboC, this.fboD]) {
      if (f) {
        gl.deleteFramebuffer(f.fbo);
        gl.deleteTexture(f.tex);
      }
    }
    this.fboA = makeFBO(gl, w, h, this.hdr);
    this.fboB = makeFBO(gl, w, h, this.hdr);
    this.fboC = makeFBO(gl, w, h, this.hdr);
    this.fboD = null;
    this.w = w;
    this.h = h;
  };

  Renderer.prototype._ensurePostFBO = function (this: Renderer, on: boolean): LiquidCoverFBO | null {
    const gl = this.gl;
    if (on && !this.fboD) this.fboD = makeFBO(gl, this.w, this.h, this.hdr);
    if (!on && this.fboD) {
      gl.deleteFramebuffer(this.fboD.fbo);
      gl.deleteTexture(this.fboD.tex);
      this.fboD = null;
    }
    return this.fboD;
  };

  Renderer.prototype.setBackground = function (this: Renderer, image: HTMLImageElement | HTMLCanvasElement): void {
    const gl = this.gl;
    if (this.bgTex) gl.deleteTexture(this.bgTex);
    this.bgVideo = null;
    this.bgVideoFrameReady = false;
    this.bgVideoUploadError = false;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.bgTex = tex;
    this.bgAspect =
      (("naturalWidth" in image && image.naturalWidth) || image.width) /
      (("naturalHeight" in image && image.naturalHeight) || image.height);
  };

  Renderer.prototype.setBackgroundVideo = function (this: Renderer, video: HTMLVideoElement): void {
    const gl = this.gl;
    if (this.bgTex) gl.deleteTexture(this.bgTex);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([232, 238, 243, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.bgTex = tex;
    this.bgVideo = video;
    this.bgVideoFrameReady = false;
    this.bgVideoUploadError = false;
    this.bgAspect = (video.videoWidth || video.width || 1) / (video.videoHeight || video.height || 1);
    this.updateBackgroundVideoFrame();
  };

  Renderer.prototype.updateBackgroundVideoFrame = function (this: Renderer): boolean {
    const gl = this.gl;
    const video = this.bgVideo;
    const minReady = (typeof HTMLMediaElement !== "undefined" && HTMLMediaElement.HAVE_CURRENT_DATA) || 2;
    if (!video || !this.bgTex || video.readyState < minReady || !video.videoWidth || !video.videoHeight) return false;
    gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    try {
      if (this.bgVideoFrameReady) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        this.bgVideoFrameReady = true;
      }
      this.bgAspect = video.videoWidth / video.videoHeight;
      this.bgVideoUploadError = false;
      return true;
    } catch (e) {
      // A video frame can be temporarily unavailable during seek/play transitions.
      this.bgVideoUploadError = true;
      return false;
    } finally {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    }
  };

  Renderer.prototype.setPicture = function (this: Renderer, id: string, image: HTMLImageElement | null): void {
    const gl = this.gl;
    this.removePicture(id);
    if (!image) return;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.pics.set(id, { tex, aspect: (image.naturalWidth || image.width) / (image.naturalHeight || image.height) });
  };

  Renderer.prototype.removePicture = function (this: Renderer, id: string): void {
    const old = this.pics.get(id);
    if (old) {
      this.gl.deleteTexture(old.tex);
      this.pics.delete(id);
    }
    this.removeMask(id);
  };

  Renderer.prototype.setMask = function (
    this: Renderer,
    id: string,
    image: HTMLCanvasElement | HTMLImageElement | null,
  ): void {
    const gl = this.gl;
    this.removeMask(id);
    if (!image) return;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.masks.set(id, tex);
  };

  Renderer.prototype.removeMask = function (this: Renderer, id: string): void {
    const old = this.masks.get(id);
    if (old) {
      this.gl.deleteTexture(old);
      this.masks.delete(id);
    }
  };

  Renderer.prototype.hasPicture = function (this: Renderer, id: string): boolean {
    return this.pics.has(id);
  };

  Renderer.prototype.setLayerSDF = function (this: Renderer, i: number, sdf: Float32Array, w: number, h: number): void {
    const gl = this.gl;
    if (this.sdfTexs[i]) gl.deleteTexture(this.sdfTexs[i]);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, sdf);
    // Linear filtering makes the distance field continuous between texels, so the
    // surface normal rotates smoothly along a curved edge instead of snapping to a
    // few angles (the ribbed/corrugated edge artifact). Falls back to NEAREST only
    // where float-linear is unsupported.
    const sdfFilter = this.sdfLinear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, sdfFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, sdfFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.sdfTexs[i] = tex;
  };

  Renderer.prototype.removeLayer = function (this: Renderer, i: number): void {
    const gl = this.gl;
    if (this.sdfTexs[i]) gl.deleteTexture(this.sdfTexs[i]);
    this.sdfTexs.splice(i, 1);
    this.sdfTexs.push(null);
  };

  Renderer.prototype._u = function (this: Renderer, p: WebGLProgram, n: string): WebGLUniformLocation | null {
    return this.gl.getUniformLocation(p, n);
  };

  Renderer.prototype._bindLayers = function (
    this: Renderer,
    p: WebGLProgram,
    count: number,
    base: number,
    meta: { offsets: Float32Array; layerModes: Int32Array; mergeGroups: Int32Array; mergeK: number },
  ): void {
    const gl = this.gl;
    const fb = this.sdfTexs[0] ?? null;
    const units: number[] = [];
    for (let i = 0; i < MAX_LAYERS; i++) {
      gl.activeTexture(gl.TEXTURE0 + base + i);
      gl.bindTexture(gl.TEXTURE_2D, this.sdfTexs[i] || fb);
      units.push(base + i);
    }
    gl.uniform1iv(this._u(p, "u_sdf"), units);
    gl.uniform1i(this._u(p, "u_layerCount"), count);
    gl.uniform2fv(this._u(p, "u_sdfOffset"), meta.offsets);
    gl.uniform1iv(this._u(p, "u_layerMode"), meta.layerModes);
    gl.uniform1iv(this._u(p, "u_mergeGroup"), meta.mergeGroups);
    gl.uniform1f(this._u(p, "u_mergeK"), meta.mergeK);
  };

  Renderer.prototype._bindLiquid = function (
    this: Renderer,
    p: WebGLProgram,
    unit: number,
    params: CoverRenderParams,
  ): void {
    const gl = this.gl;
    const mode = this.ripA ? (params.liquidMode ?? 0) | 0 : 0;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, mode && this.ripA ? this.ripA.tex : this.bgTex);
    gl.uniform1i(this._u(p, "u_ripple"), unit);
    gl.uniform1i(this._u(p, "u_liquidMode"), mode);
    gl.uniform1f(this._u(p, "u_ripGain"), params.liquidGain || 0);
    gl.uniform2f(this._u(p, "u_ripTexel"), 1 / Math.max(this.ripW, 1), 1 / Math.max(this.ripH, 1));
    gl.uniform1f(this._u(p, "u_waterDepth"), params.waterDepth || 0);
  };

  Renderer.prototype._layerPrograms = function (this: Renderer): void {
    if (!this.progLayer) {
      this.progLayer = program(this.gl, VERT, LAYER_FRAG);
      this.progAdjust = program(this.gl, VERT, ADJUST_FRAG);
    }
  };

  Renderer.prototype._pictureFor = function (
    this: Renderer,
    id: string,
    params: CoverRenderParams,
  ): { tex: WebGLTexture; aspect: number } | null {
    if (id === params.bgLayerId) return this.bgTex ? { tex: this.bgTex, aspect: this.bgAspect } : null;
    return this.pics.get(id) || null;
  };

  Renderer.prototype._bindPlacement = function (
    this: Renderer,
    p: WebGLProgram,
    prefix: string,
    placement: CoverPlacement,
    aspect: number,
  ): void {
    const gl = this.gl;
    const names = prefix
      ? { mode: "u_cMode", aspect: "u_cAspect", pos: "u_cPos", scale: "u_cScale", rot: "u_cRot" }
      : { mode: "u_mode", aspect: "u_aspect", pos: "u_pos", scale: "u_scale", rot: "u_rot" };
    gl.uniform1i(this._u(p, names.mode), PLACE_INDEX[placement.mode] || 0);
    gl.uniform1f(this._u(p, names.aspect), aspect || 1);
    gl.uniform2f(this._u(p, names.pos), placement.x, placement.y);
    gl.uniform1f(this._u(p, names.scale), placement.scale);
    gl.uniform1f(this._u(p, names.rot), ((placement.rotation || 0) * Math.PI) / 180);
  };

  Renderer.prototype._bindBackdropRef = function (this: Renderer, p: WebGLProgram, params: CoverRenderParams): void {
    const gl = this.gl;
    gl.uniform2f(this._u(p, "u_resolution"), this.w, this.h);
    gl.uniform1f(this._u(p, "u_dpr"), params.dpr || 1);
    gl.uniform2f(this._u(p, "u_lightDir"), Math.cos(params.lightAngle || 0), Math.sin(params.lightAngle || 0));
    gl.uniform1f(this._u(p, "u_bgAspect"), this.bgAspect);
    gl.uniform1f(this._u(p, "u_bgZoom"), params.bgZoom || 1);
    gl.uniform2f(this._u(p, "u_bgPan"), (params.bgPan && params.bgPan[0]) || 0, (params.bgPan && params.bgPan[1]) || 0);
  };

  Renderer.prototype._bindClip = function (
    this: Renderer,
    p: WebGLProgram,
    step: CoverCompositingStep,
    params: CoverRenderParams,
  ): void {
    const gl = this.gl;
    const clip = step.clipTo;
    const base = clip ? this._pictureFor(clip.id, params) : null;
    gl.uniform1i(this._u(p, "u_hasClip"), base ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0 + 3);
    gl.bindTexture(gl.TEXTURE_2D, base ? base.tex : this.bgTex);
    gl.uniform1i(this._u(p, "u_clipSrc"), 3);
    const clipMask = clip && clip.hasMask ? (this.masks.get(clip.id) ?? null) : null;
    gl.uniform1i(this._u(p, "u_clipHasMask"), clipMask ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0 + 4);
    gl.bindTexture(gl.TEXTURE_2D, clipMask || this.bgTex);
    gl.uniform1i(this._u(p, "u_clipMask"), 4);
    if (base && clip) this._bindPlacement(p, "c", clip.placement, base.aspect);
    else this._bindPlacement(p, "c", { mode: "cover", x: 0.5, y: 0.5, scale: 1, rotation: 0 }, 1);
  };

  Renderer.prototype._blurPass = function (
    this: Renderer,
    srcTex: WebGLTexture,
    dstFbo: WebGLFramebuffer,
    dir: readonly [number, number],
    weights: readonly number[],
  ): void {
    const gl = this.gl;
    const radius = weights.length - 1;
    gl.useProgram(this.progBlur);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(this._u(this.progBlur, "u_tex"), 0);
    gl.uniform2f(this._u(this.progBlur, "u_resolution"), this.w, this.h);
    gl.uniform2f(this._u(this.progBlur, "u_dir"), dir[0], dir[1]);
    gl.uniform1i(this._u(this.progBlur, "u_radius"), radius);
    gl.uniform1fv(this._u(this.progBlur, "u_weights"), weights);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  Renderer.prototype._liveSteps = function (
    this: Renderer,
    steps: CoverCompositingStep[] | undefined,
    params: CoverRenderParams,
  ): CoverCompositingStep[] {
    return (steps || []).filter((step) => step.op === "adjust" || this._pictureFor(step.id, params));
  };

  Renderer.prototype._runSteps = function (
    this: Renderer,
    steps: CoverCompositingStep[],
    acc: LiquidCoverFBO,
    free: LiquidCoverFBO[],
    toScreen: boolean,
    params: CoverRenderParams,
  ): LiquidCoverFBO | null {
    const gl = this.gl;
    this._layerPrograms();
    const live = this._liveSteps(steps, params);
    live.forEach((step, index) => {
      const last = index === live.length - 1;
      const toCanvas = last && toScreen;
      gl.viewport(0, 0, this.w, this.h);
      if (step.op === "picture") {
        const pic = this._pictureFor(step.id, params);
        const p = this.progLayer;
        // _layerPrograms has just built both programs, and _liveSteps only keeps
        // steps whose picture resolves; a miss is a broken invariant.
        if (!pic || !p) return;
        const dst = toCanvas ? null : (free.pop() ?? null);
        gl.useProgram(p);
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, acc.tex);
        gl.uniform1i(this._u(p, "u_dst"), 0);
        gl.activeTexture(gl.TEXTURE0 + 1);
        gl.bindTexture(gl.TEXTURE_2D, pic.tex);
        gl.uniform1i(this._u(p, "u_src"), 1);
        const mask = step.hasMask ? this.masks.get(step.id) : null;
        gl.uniform1i(this._u(p, "u_hasMask"), mask ? 1 : 0);
        gl.activeTexture(gl.TEXTURE0 + 2);
        gl.bindTexture(gl.TEXTURE_2D, mask || this.bgTex);
        gl.uniform1i(this._u(p, "u_mask"), 2);
        gl.uniform1i(this._u(p, "u_blend"), BLEND_INDEX[step.blend] || 0);
        gl.uniform1f(this._u(p, "u_opacity"), step.opacity);
        gl.uniform1i(this._u(p, "u_water"), step.water ? 1 : 0);
        this._bindPlacement(p, "", step.placement, pic.aspect);
        this._bindClip(p, step, params);
        this._bindBackdropRef(p, params);
        this._bindLiquid(p, 5, params);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (dst) {
          free.push(acc);
          acc = dst;
        }
        return;
      }
      // adjustment
      const p = this.progAdjust;
      const adjust = step.adjust;
      let blurred = acc;
      let spare: LiquidCoverFBO | null = null;
      if (adjust.type === "blur") {
        const radius = Math.max(1, Math.min(96, Math.round((adjust.radius ?? 0) * (params.blurScale || 1))));
        const weights = gaussianWeights(radius);
        const s1 = free.pop(),
          s2 = free.pop();
        // The blur pair comes from the free list the frame seeded.
        if (!s1 || !s2 || !p) return;
        this._blurPass(acc.tex, s1.fbo, [0, 1], weights);
        this._blurPass(s1.tex, s2.fbo, [1, 0], weights);
        blurred = s2;
        spare = s1;
      }
      const dst = toCanvas ? null : (spare ?? free.pop() ?? null);
      if (!p) return;
      gl.useProgram(p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, acc.tex);
      gl.uniform1i(this._u(p, "u_dst"), 0);
      gl.activeTexture(gl.TEXTURE0 + 1);
      gl.bindTexture(gl.TEXTURE_2D, blurred.tex);
      gl.uniform1i(this._u(p, "u_blur"), 1);
      gl.uniform1i(this._u(p, "u_type"), ADJUST_INDEX[adjust.type] || 0);
      gl.uniform4f(
        this._u(p, "u_params"),
        adjust.type === "hueSaturation" ? (adjust.hue ?? 0) : (adjust.brightness || 0) / 100,
        adjust.type === "hueSaturation" ? (adjust.saturation || 0) / 100 : (adjust.contrast || 0) / 100,
        (adjust.lightness || 0) / 100,
        0,
      );
      gl.uniform1f(this._u(p, "u_opacity"), step.opacity);
      this._bindClip(p, step, params);
      this._bindBackdropRef(p, params);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (adjust.type === "blur") {
        // s2 (the blurred copy) and the old accumulator are free again.
        free.push(blurred);
        if (dst) {
          free.push(acc);
          acc = dst;
        } else {
          free.push(acc);
        }
      } else if (dst) {
        free.push(acc);
        acc = dst;
      }
    });
    return toScreen && live.length ? null : acc;
  };

  Renderer.prototype.render = function (this: Renderer, params: CoverRenderParams): void {
    const gl = this.gl;
    const w = this.canvas.width,
      h = this.canvas.height,
      dpr = params.dpr || 1;
    this._ensureFBOs(w, h);
    // _ensureFBOs has just built A, B and C.
    if (!this.bgTex || !this.sdfTexs[0] || !this.fboA || !this.fboB || !this.fboC) return;
    this.updateBackgroundVideoFrame();
    const count = Math.max(1, Math.min(MAX_LAYERS, params.layerCount || 1));
    const offsets = new Float32Array(MAX_LAYERS * 2);
    const tints = new Float32Array(MAX_LAYERS * 4);
    const thick = new Float32Array(MAX_LAYERS).fill(20);
    const layerModes = new Int32Array(MAX_LAYERS);
    const mergeGroups = new Int32Array(MAX_LAYERS).fill(-1);
    const centers = new Float32Array(MAX_LAYERS * 2).fill(0.5);
    for (let i = 0; i < count; i++) {
      const offset = params.offsets[i];
      if (offset) {
        offsets[i * 2] = offset[0];
        offsets[i * 2 + 1] = offset[1];
      }
      const t = params.tints[i];
      if (t) {
        tints[i * 4] = t[0];
        tints[i * 4 + 1] = t[1];
        tints[i * 4 + 2] = t[2];
        tints[i * 4 + 3] = t[3];
      }
      thick[i] = params.thicknesses[i] ?? 20;
      layerModes[i] = params.layerModes && params.layerModes[i] ? 1 : 0;
      const mg = params.mergeGroups && params.mergeGroups[i];
      if (mg != null) mergeGroups[i] = mg;
      const c = params.centers && params.centers[i];
      if (c) {
        centers[i * 2] = c[0];
        centers[i * 2 + 1] = c[1];
      }
    }
    // merge distance is in design px; the SDF textures are in raster px
    const mergeK = Math.max(0, params.mergeK || 0) * dpr;
    if (!(mergeK > 0)) mergeGroups.fill(-1);
    const meta = { offsets, layerModes, mergeGroups, mergeK };
    const postWeights = params.postBlurWeights && params.postBlurWeights.length > 1 ? params.postBlurWeights : null;
    const postFbo = this._ensurePostFBO(!!postWeights);
    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, w, h);

    // The backdrop: every stack layer under the glass, drawn by the plan. The
    // common cover (one plain background photo) keeps its original single pass.
    const plan = params.plan || { backdrop: [], foreground: [] };
    const backdropSteps = this._liveSteps(plan.backdrop, params);
    const firstBackdrop = backdropSteps[0];
    const plainBackdrop =
      !params.plan ||
      (backdropSteps.length === 1 &&
        firstBackdrop?.op === "picture" &&
        firstBackdrop.id === params.bgLayerId &&
        firstBackdrop.blend === "normal" &&
        firstBackdrop.opacity >= 1 &&
        !firstBackdrop.hasMask &&
        !firstBackdrop.clipTo);
    if (plainBackdrop) {
      gl.useProgram(this.progBg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
      gl.uniform1i(this._u(this.progBg, "u_image"), 0);
      gl.uniform2f(this._u(this.progBg, "u_resolution"), w, h);
      gl.uniform1f(this._u(this.progBg, "u_imageAspect"), this.bgAspect);
      gl.uniform1f(this._u(this.progBg, "u_bgZoom"), params.bgZoom || 1);
      gl.uniform2f(
        this._u(this.progBg, "u_bgPan"),
        (params.bgPan && params.bgPan[0]) || 0,
        (params.bgPan && params.bgPan[1]) || 0,
      );
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA.fbo);
      gl.clearColor(NEUTRAL_BASE[0], NEUTRAL_BASE[1], NEUTRAL_BASE[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const acc = backdropSteps.length
        ? this._runSteps(backdropSteps, this.fboA, [this.fboB, this.fboC], false, params)
        : this.fboA;
      if (acc && acc !== this.fboA) {
        const rest = [this.fboA, this.fboB, this.fboC].filter((f) => f !== acc);
        this.fboA = acc;
        // The three buffers are distinct and non-null here, so the pair is whole.
        if (rest[0] && rest[1]) {
          this.fboB = rest[0];
          this.fboC = rest[1];
        }
      }
    }
    const foregroundSteps = this._liveSteps(plan.foreground, params);
    const hasForeground = foregroundSteps.length > 0;
    const drawBlur = (
      srcTex: WebGLTexture,
      dstFbo: WebGLFramebuffer,
      dir: readonly [number, number],
      weights: readonly number[],
    ): void => {
      const radius = weights.length - 1;
      gl.useProgram(this.progBlur);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.uniform1i(this._u(this.progBlur, "u_tex"), 0);
      gl.uniform2f(this._u(this.progBlur, "u_resolution"), w, h);
      gl.uniform2f(this._u(this.progBlur, "u_dir"), dir[0], dir[1]);
      gl.uniform1i(this._u(this.progBlur, "u_radius"), radius);
      gl.uniform1fv(this._u(this.progBlur, "u_weights"), weights);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    drawBlur(this.fboA.tex, this.fboB.fbo, [0, 1], params.blurWeights);
    drawBlur(this.fboB.tex, this.fboC.fbo, [1, 0], params.blurWeights);

    gl.useProgram(this.progMain);
    // Over-the-glass layers need the finished glass in a buffer of its own;
    // B is free once the frost blur has been taken from it.
    gl.bindFramebuffer(gl.FRAMEBUFFER, postWeights && postFbo ? postFbo.fbo : hasForeground ? this.fboB.fbo : null);
    this._bindLayers(this.progMain, count, 0, meta);
    const bgUnit = MAX_LAYERS;
    const blurUnit = MAX_LAYERS + 1;
    gl.activeTexture(gl.TEXTURE0 + bgUnit);
    gl.bindTexture(gl.TEXTURE_2D, this.fboA.tex);
    gl.uniform1i(this._u(this.progMain, "u_bg"), bgUnit);
    gl.activeTexture(gl.TEXTURE0 + blurUnit);
    gl.bindTexture(gl.TEXTURE_2D, this.fboC.tex);
    gl.uniform1i(this._u(this.progMain, "u_blurredBg"), blurUnit);
    gl.uniform2fv(this._u(this.progMain, "u_layerCenter"), centers);
    gl.uniform1f(this._u(this.progMain, "u_magnify"), params.magnify == null ? 1 : params.magnify);
    gl.uniform2f(this._u(this.progMain, "u_resolution"), w, h);
    gl.uniform1f(this._u(this.progMain, "u_dpr"), dpr);
    gl.uniform1fv(this._u(this.progMain, "u_refThickness"), thick);
    gl.uniform1f(this._u(this.progMain, "u_refraction"), params.refraction);
    gl.uniform1f(this._u(this.progMain, "u_refDispersion"), params.refDispersion);
    gl.uniform2f(this._u(this.progMain, "u_lightDir"), Math.cos(params.lightAngle), Math.sin(params.lightAngle));
    gl.uniform1f(this._u(this.progMain, "u_lightIntensity"), params.lightIntensity);
    gl.uniform1f(this._u(this.progMain, "u_splay"), params.splay);
    gl.uniform1f(this._u(this.progMain, "u_brightness"), params.brightness);
    gl.uniform1f(this._u(this.progMain, "u_saturationFactor"), params.saturationFactor);
    gl.uniform1f(this._u(this.progMain, "u_bodyFactor"), params.bodyFactor || 0);
    gl.uniform1f(this._u(this.progMain, "u_shadowExpand"), params.shadowExpand);
    gl.uniform1f(this._u(this.progMain, "u_shadowFactor"), params.shadowFactor);
    gl.uniform2f(this._u(this.progMain, "u_shadowOffset"), params.shadowOffset[0], params.shadowOffset[1]);
    gl.uniform4fv(this._u(this.progMain, "u_tint"), tints);
    this._bindLiquid(this.progMain, MAX_LAYERS + 3, params);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (postWeights && postFbo) {
      // A (the backdrop) is free once the main pass has read it: D → B → A.
      drawBlur(postFbo.tex, this.fboB.fbo, [0, 1], postWeights);
      drawBlur(this.fboB.tex, this.fboA.fbo, [1, 0], postWeights);
      gl.useProgram(this.progComp);
      gl.bindFramebuffer(gl.FRAMEBUFFER, hasForeground ? this.fboC.fbo : null);
      this._bindLayers(this.progComp, count, 0, meta);
      gl.activeTexture(gl.TEXTURE0 + bgUnit);
      gl.bindTexture(gl.TEXTURE_2D, postFbo.tex);
      gl.uniform1i(this._u(this.progComp, "u_sharp"), bgUnit);
      gl.activeTexture(gl.TEXTURE0 + blurUnit);
      gl.bindTexture(gl.TEXTURE_2D, this.fboA.tex);
      gl.uniform1i(this._u(this.progComp, "u_soft"), blurUnit);
      gl.uniform2f(this._u(this.progComp, "u_resolution"), w, h);
      gl.uniform1f(this._u(this.progComp, "u_dpr"), dpr);
      gl.uniform2f(this._u(this.progComp, "u_lightDir"), Math.cos(params.lightAngle), Math.sin(params.lightAngle));
      this._bindLiquid(this.progComp, MAX_LAYERS + 3, params);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (hasForeground) {
      // Over the finished glass: pictures and adjustments above it. The last
      // step goes straight to the canvas.
      const glassBuffer = postWeights ? this.fboC : this.fboB;
      const free = [this.fboA, postWeights ? this.fboB : this.fboC];
      if (postWeights && postFbo) free.push(postFbo);
      this._runSteps(
        foregroundSteps.map((step) => ({ ...step, ...(step.op === "picture" ? { water: true } : {}) })),
        glassBuffer,
        free,
        true,
        params,
      );
    }
    gl.bindVertexArray(null);
  };

  COVER_MODEL = window.AISystem6CoverModel as CoverModelApi;

  coverHistory = window.AISystem6EditHistory.createEditHistory({
    read: captureHistoryState,
    write: (snapshot: CoverHistorySnapshot) => restoreHistoryState(snapshot),
    limit: HISTORY_LIMIT,
    equals: (a: CoverHistorySnapshot, b: CoverHistorySnapshot) => snapshotSignature(a) === snapshotSignature(b),
    onChange: (change: CoverHistoryChange) => {
      const { kind, label } = change;
      if (kind !== "clear" && typeof notifyCoverEmbed === "function") notifyCoverEmbed();
      if (kind === "record" || kind === "group") markCoverDirty();
      if (kind === "undo" || kind === "redo") {
        markCoverDirty();
        aiStatusText(
          tr(
            kind === "undo" ? "liquid_cover_undo_status" : "liquid_cover_redo_status",
            kind === "undo" ? "Change undone." : "Change redone.",
            label,
          ),
        );
      }
      updateHistoryButtons();
    },
  });

  registerEditHistory("liquidCover", coverHistory);

  window.AISystem6ApplicationRegistry?.registerApplicationLifecycle?.("liquidCover", {
    onSuspend: () => {
      if (motionExporting) return;
      if (motionPreviewActive) stopMotionPreview(false);
      if (motionVideo) {
        try {
          motionVideo.pause();
        } catch (e) {
          /* a detached element is fine */
        }
      }
    },
    onResume: () => {
      // Deliberately not restarting the preview: a 2–6 second animation the
      // user pressed play on does not silently re-run behind their back.
      if (renderer) renderNow();
    },
    onDispose: () => {
      if (motionPreviewActive) stopMotionPreview(false);
      if (motionVideo) {
        try {
          motionVideo.pause();
        } catch (e) {
          /* a detached element is fine */
        }
      }
      if (renderer) {
        renderer.gl?.getExtension("WEBGL_lose_context")?.loseContext();
        renderer = null;
      }
    },
  });

  window.AISystem6LiquidCover = {
    open,
    runMenuCommand,
    openSavedCover,
    editEmbed: editCoverEmbed,
    sendToStage: sendCoverToStage,
    renderDataUrl: renderCoverDataUrl,
  };
  window.AISystem6CoverGlass = window.AISystem6LiquidCover;

  window.AISystem6Runtime?.registerApplication({
    id: "liquidCover",
    windowName: "liquidCover",
    mount: open,
    restore: open,
    commands: Object.fromEntries(
      ["open-liquid-cover", ...LIQUID_COVER_COMMAND_NAMES].map((action) => {
        const handler =
          action === "open-liquid-cover" ? () => open() : () => runMenuCommand(action.slice("cover-".length));
        return [
          action,
          {
            handler,
            isAvailable: () => liquidCoverCommandAvailable(action),
          },
        ];
      }),
    ),
  });
}
