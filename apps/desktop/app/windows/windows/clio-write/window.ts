import { h as ph } from "preact";
import { keyboardShortcutRegistry, writeShortcutRowLabel } from "../../../core/actions.ts";
import { CLIO_IMAGE_ACCEPT } from "../../../core/image-attachments.ts";
import { registerEditHistory } from "../../../core/window-manager.ts";
import { StatusCell } from "../../islands/status-cell.tsx";
import { drawInto, releaseSlot } from "../../slot.ts";
import {
  baseId,
  type CaretDescription,
  type ClioWriteComment,
  commandKey,
  describe,
  gateInput,
  groupComments,
  type InputGateCaret,
  type InputGateKind,
  type PageGeometry,
  pageMetricsFrom,
  placeOf,
  type QuireBlock,
  type QuireDocument,
  type QuireModelReader,
  type QuireParagraph,
  type QuireParagraphProperties,
  type QuirePos,
  type QuireRun,
  type QuireRunProperties,
  type QuireTable,
  type QuireTableCell,
  type QuireTableCellProperties,
  type QuireTableRow,
  type QuireTableRowProperties,
  REFUSAL_KEYS,
  refusalKey,
  stepLabelArgs,
} from "./model.ts";
import {
  ClioWriteEmptyView,
  FirstSaveAlertView,
  type FirstSaveGroup,
  FontsListView,
  PageStripView,
  type PageStripViewProps,
  PanelEmptyView,
  type PopMenuItem,
  PopMenuItemsView,
} from "./view.tsx";

const tr = (key: string, ...args: unknown[]): string => {
  const globalTr = (globalThis as { tr?: (k: string, ...a: unknown[]) => string }).tr;
  return typeof globalTr === "function" ? globalTr(key, ...args) : key;
};

const fn = (target: unknown, name: string): boolean =>
  target != null &&
  (typeof target === "object" || typeof target === "function") &&
  typeof (target as Record<string, unknown>)[name] === "function";

const isBlocked = (
  out: unknown,
): out is { status?: string; code?: string; reason?: string; message?: string; ok?: boolean } =>
  !!out &&
  typeof out === "object" &&
  ((out as { status?: unknown }).status === "blocked" ||
    (out as { status?: unknown }).status === "failed" ||
    (out as { ok?: unknown }).ok === false);

const errorMessage = (error: unknown): string => {
  const msg =
    error && typeof error === "object" && "message" in error ? (error as { message?: unknown }).message : undefined;
  return String(msg || error);
};

const asElement = (target: unknown): HTMLElement | null =>
  target != null &&
  typeof target === "object" &&
  "closest" in target &&
  typeof (target as { closest?: unknown }).closest === "function"
    ? (target as HTMLElement)
    : null;

/* ----------------------------------------------------- structural contracts */

interface VendorSettings {
  get(k: string): string | null;
  set(k: string, v: unknown): boolean;
  remove(k: string): void;
}

interface VendorVO {
  settings?: VendorSettings;
}

interface QuireStore {
  get(key: string, fallback?: string): unknown;
  set(key: string, val: string): void;
}

interface QuireD extends QuireModelReader {
  doc: QuireDocument;
  firstPara(blocks: QuireBlock[]): QuireParagraph | null;
  pos(p: QuireParagraph, o: number): QuirePos;
  byId(doc: QuireDocument, id: number): QuireParagraph | null;
  cellOf(
    doc: QuireDocument,
    p: QuireParagraph,
  ): { tbl: QuireTable; row: QuireTableRow; ri: number; ci: number; cell: QuireTableCell } | null;
  touch(p: QuireParagraph): void;
  touchKey(obj: object, key: string): void;
  touchTbl(tbl: QuireTable): void;
  row(cells: QuireTableCell[], trPr?: QuireTableRowProperties): QuireTableRow;
  cell(blocks: QuireBlock[], tcPr?: QuireTableCellProperties): QuireTableCell;
  para(runs?: QuireRun[], pPr?: QuireParagraphProperties, rPr?: QuireRunProperties): QuireParagraph;
  text(text: string, rPr?: QuireRunProperties): QuireRun;
  pProps(doc: QuireDocument, p: QuireParagraph, ctx: unknown): QuireParagraphProperties;
  simpleTable(rows: number, cols: number, columnWidth: number): QuireTable;
}

interface QuireO {
  removeBlock(block: QuireBlock): QuirePos;
  insertItem(pos: QuirePos, item: QuireRun): unknown;
  insertBlockAt(pos: QuirePos, block: QuireBlock): unknown;
  insertBlocks(pos: QuirePos, blocks: unknown[]): unknown;
}

interface QuireObjSel {
  p: QuireParagraph;
  o: number;
  float?: boolean;
  it?: QuireRun;
  el?: Element;
}

interface QuireEditor {
  overtype: boolean;
  readOnly: boolean;
  composing: boolean;
  sel: { a?: QuirePos; f?: QuirePos } | null;
  objSel: QuireObjSel | null;
  init(): void;
  setSel(a: QuirePos, f?: QuirePos | null, opts?: { noScroll?: boolean; noDom?: boolean }): void;
  syncSel(): void;
  readDom(): { a?: QuirePos; f?: QuirePos } | null;
  range(): [QuirePos, QuirePos];
  restoreDom(keepScroll?: boolean): void;
  edit(label: string, fn: () => unknown): boolean;
  deleteSelection(): QuirePos;
  insertTextAt(text: string, label?: string): boolean;
  backspace(word?: boolean): void;
  copyData(): { blocks?: unknown[]; text?: string } | null;
}

interface QuireLayoutPage {
  el?: HTMLElement | null;
}

interface QuireLayout {
  mount(scroller: HTMLElement): void;
  render(): void;
  view: string;
  root: HTMLElement;
  pages?: Array<QuireLayoutPage | null>;
  zoom: number;
  zoomFor?(kind: string): number;
  multi?: number;
  setMultiPage?(n: number): void;
  hfEdit?: { page: number } | null;
  fitSizer?(): void;
}

interface QuireVendorL {
  ed: QuireEditor;
  layout: QuireLayout;
  D: QuireD;
  // The vendored ops.js sets L.O while the codec loads, and the codec is a
  // precondition of loadEditor(): every loaded editor has it.
  O: QuireO;
  bus: { on(event: string, fn: () => void): () => void; emit?(event: string, payload?: unknown): void };
  ui?: Record<string, unknown>;
  // ensureEditor() installs L.app before the surface mounts (its commands are
  // what the upstream editor calls back into), so it is present from here on.
  app: { editHeaderFooter?: (kind: string) => void; closeHeaderFooter?: () => void; [key: string]: unknown };
  media: { add(file: Blob, name: string): string; url(id: string): string };
  store?: QuireStore;
  clone<T>(value: T): T;
  round?(value: number, decimals: number): number;
  imageSize?(bytes: Uint8Array): { w: number; h: number; dpiX?: number; dpiY?: number } | null;
  loadImage?(url: string): Promise<HTMLImageElement>;
}

interface QuireEditorBundle {
  L: QuireVendorL;
  E: QuireEditor;
  LY: QuireLayout;
  D: QuireD;
  O: QuireO;
}

interface QuireAdapterParagraph {
  id: string;
  text: string;
  headingLevel?: number;
  list?: { kind: string } | null;
  runs?: unknown[];
  [key: string]: unknown;
}

interface QuireAdapterBlock {
  id?: string;
  kind: string;
  text?: string;
  rows?: Array<Array<{ text: string; [key: string]: unknown }>>;
  [key: string]: unknown;
}

interface AdapterCommandResult {
  status?: string;
  code?: string;
  reason?: string;
  message?: string;
  id?: string | number;
  [key: string]: unknown;
}

interface HistoryChangeResult {
  changed?: unknown[];
  [key: string]: unknown;
}

interface LossPlace {
  type?: string;
  n?: number;
  quote?: string;
  part?: string;
  [key: string]: unknown;
}

interface LossItem {
  kind?: string;
  what?: string;
  where?: string;
  detail?: string;
  id?: string;
  subject?: string;
  count?: number;
  place?: LossPlace | null;
  [key: string]: unknown;
}

interface ExportReport {
  converted: LossItem[];
  lost: LossItem[];
}

interface QuireAdapter {
  document(): QuireDocument;
  paragraphs?(): QuireAdapterParagraph[];
  blocks?(): QuireAdapterBlock[];
  isDirty?(): boolean;
  getEditRevision?(): number;
  syncExternal?(): unknown;
  setHeading?(paragraphId: string, level: number): AdapterCommandResult;
  toggleRunStyle?(
    paragraphId: string,
    style: "b" | "i" | "u",
    range?: { from: number; to: number },
  ): AdapterCommandResult;
  setList?(paragraphIds: string[], kind: string): AdapterCommandResult;
  comments?(): ClioWriteComment[];
  addComment?(
    paragraphId: string,
    range: { from: number; to: number } | undefined,
    options: { author: string; text: string; date: string },
  ): AdapterCommandResult;
  replyComment?(
    commentId: string | number,
    options: { author: string; text: string; date: string },
  ): AdapterCommandResult;
  setCommentDone?(commentId: string | number, done: boolean): AdapterCommandResult;
  modelCommand?(label: string, fn: () => void): unknown;
  ensureHeaderFooter?(kind: "hdr" | "ftr", type?: string): { id: string; created?: boolean };
  headerFooter?(
    kind: "hdr" | "ftr",
    type?: string,
  ): {
    id: string;
    kind: string;
    type: string;
    paragraphs: Array<{ id: string; text: string; fields?: string[] }>;
  } | null;
  insertHeaderFooterField?(kind: "hdr" | "ftr", type: string, field: "PAGE" | "NUMPAGES"): AdapterCommandResult;
  exportReport?(): Promise<Partial<ExportReport> | null | undefined>;
  canUndo?(): boolean;
  canRedo?(): boolean;
  undoLabel?(): string;
  redoLabel?(): string;
  undo?(): HistoryChangeResult | null | undefined;
  redo?(): HistoryChangeResult | null | undefined;
}

interface CaretMark {
  anchor: { id: string; o: number };
  focus: { id: string; o: number };
}

interface SessionCaret extends CaretDescription {
  revision?: number | undefined;
  anchor?: { id: string; o: number } | undefined;
  focus?: { id: string; o: number } | undefined;
}

type DocViewMode = "flow" | "pages";
type PageZoomMode = "whole" | "fit" | "actual";
type HeaderFooterKind = "hdr" | "ftr";

interface ReceiptState {
  key: string;
  args: unknown[];
  kind: string;
}

interface HostSaveResult {
  ok: boolean;
  reason?: string;
  message?: string;
  mode?: string;
  byteLength?: number;
  sha256?: string;
}

interface HostSaveAsResult {
  ok?: boolean;
  destination?: string;
  [key: string]: unknown;
}

interface HostRevertResult {
  ok: boolean;
  reason?: string;
  message?: string;
  adapter?: QuireAdapter;
}

interface SessionHost {
  save?: ((mountedName: string) => Promise<HostSaveResult>) | undefined;
  revert?: ((mountedName: string) => Promise<HostRevertResult>) | undefined;
}

interface SessionOptions {
  fileName?: string;
  mountedName?: string;
  host?: SessionHost | null;
  phone?: () => boolean;
  readAdapter?: () => QuireAdapter | null | undefined;
  confirmList?: (report: ExportReport) => Promise<string> | string;
  alertFailure?: (result: HostSaveResult | { ok: false; reason?: string }) => Promise<void> | void;
  onHistory?: (out: HistoryChangeResult) => void;
  onRebind?: (next: QuireAdapter) => void;
  dialogOpen?: () => boolean;
  askRevisionAuthor?: (remembered: string) => Promise<string | null | undefined>;
}

interface CommandStateResult {
  enabled: boolean;
  reason?: string;
}

interface SessionCommandEntry {
  separator?: boolean;
  id?: string;
  labelKey?: string;
  shortcut?: string;
  checked?: boolean;
  state: CommandStateResult;
}

interface EditHistoryApi {
  readonly undo: () => boolean;
  readonly redo: () => boolean;
  readonly canUndo: () => boolean;
  readonly canRedo: () => boolean;
  readonly undoLabel: () => string;
  readonly redoLabel: () => string;
  readonly undoLabelArgs: () => Array<number | boolean>;
  readonly redoLabelArgs: () => Array<number | boolean>;
}

type SessionResult =
  | {
      status: "ok";
      on?: boolean;
      id?: string | number;
      select?: { paragraphId: string; offset: number };
      mode?: string;
      byteLength?: number;
      sha256?: string;
    }
  | { status: "blocked"; code?: string; reason?: string }
  | { status: "failed"; reason?: string; message?: string }
  | { status: "cancelled" }
  | { status: "clean" };

interface ClioWriteSession {
  readonly adapter: QuireAdapter;
  readonly view: DocViewMode;
  readonly caret: SessionCaret | null;
  readonly receipt: ReceiptState;
  readonly saving: boolean;
  readonly confirming: boolean;
  composing: boolean;
  readonly closed: boolean;
  readonly phone: boolean;
  subscribe(listener: () => void): () => boolean;
  notify(): void;
  setReceipt(key: string, kind?: string, args?: unknown[]): void;
  receiptText(): string;
  setView(view: string): void;
  setCaret(caret: CaretDescription | SessionCaret | null): void;
  gate(kind: InputGateKind | (string & {}), caret?: InputGateCaret | null): { allow: boolean; code: string };
  refuse(code: string): { status: "blocked"; code: string };
  noteExternalEdit(): void;
  paragraph(id: string | number | null | undefined): QuireAdapterParagraph | null;
  headingLevel(): number;
  listKind(): string;
  format(id: string): SessionResult;
  addComment(text: unknown, caret?: SessionCaret | null): SessionResult;
  tableCommand(id: string): SessionResult;
  selectedPicture(): { p: QuireParagraph; item: QuireRun } | null;
  commentsAvailable(): boolean;
  revisionsAvailable(): boolean;
  trackingOn(): boolean;
  toggleTracking(): Promise<SessionResult>;
  wordCount(): number;
  pageGeometry(): PageGeometry;
  save(): Promise<SessionResult>;
  revert(): Promise<SessionResult>;
  rebind(next: QuireAdapter): void;
  isDirty(): boolean;
  revision(): number;
  commandState(id: string): CommandStateResult;
  commands(): SessionCommandEntry[];
  readonly editHistory: EditHistoryApi;
  close(): void;
}

interface WindoidOptions {
  title?: string;
  className?: string;
  onClose?: (() => void) | undefined;
}

interface WindoidHandle {
  root: HTMLElement;
  body: HTMLElement;
  setTitle(text: string): void;
  place(): void;
  close(): void;
}

interface ClioWorksRailPanelOptions {
  title?: string;
  className?: string;
  onClose?: (() => void) | undefined;
}

interface ClioWorksRailProvider {
  show(id: string): unknown;
  count(id: string): number;
  name(): string;
}

interface ClioWorksRailInstance {
  root: HTMLElement;
  panel(id: string, options?: ClioWorksRailPanelOptions): WindoidHandle | null;
  show(id: string): boolean;
  update(): void;
  isOpen(): boolean;
  current(): string;
  bind(next: ClioWorksRailProvider | null): void;
}

interface ClioWorksRailGlobal {
  create?(options: {
    doc: Document;
    appId: string;
    slot: HTMLElement;
    host: HTMLElement;
    before: HTMLElement;
    tabs: string[];
    onLayout: () => void;
  }): ClioWorksRailInstance;
}

interface ClioWriteChrome {
  win: HTMLElement;
  doc: Document;
  pane: HTMLElement;
  status: HTMLElement;
  ruler: HTMLElement;
  strip: HTMLDivElement;
  receiptEl: HTMLSpanElement;
  viewBtn: HTMLButtonElement;
  zoomBtn: HTMLButtonElement;
  railSlot: HTMLSpanElement;
  rail: ClioWorksRailInstance | null;
  fontNote: HTMLButtonElement;
  styleBtn: HTMLButtonElement;
  listBtn: HTMLButtonElement;
  emptyEl: HTMLDivElement;
  scroller: HTMLDivElement;
  pageStrip: HTMLDivElement;
  pageBar: PageStripViewProps;
  popLabels: Map<HTMLButtonElement, HTMLSpanElement>;
  captionEl: HTMLParagraphElement;
  captionText: HTMLSpanElement;
  layer: HTMLDivElement;
  titleEl: HTMLElement | null;
}

interface ReviewContext {
  session: ClioWriteSession;
  doc: Document;
  pane: HTMLElement;
  redraw(): void;
  syncCaret(): void;
  selectRange(paragraphId: string | number, from: number, to: number): boolean;
  afterHistory(): void;
  focus(): void;
  panel: ((id: string, options?: ClioWorksRailPanelOptions) => WindoidHandle | null) | undefined;
  pageOf(paragraphId: string | number): number;
}

interface ClioWriteReviewPanelApi {
  open?(ctx: ReviewContext): void;
  refresh?(ctx?: ReviewContext): void;
  close?(): void;
  count?(adapter: QuireAdapter): number;
}

interface FindMatch {
  readOnly?: boolean;
  locator?: {
    story?: string;
    path?: unknown[];
    paragraphId?: string | number;
    from: number;
    to: number;
  } | null;
}

interface FindContext {
  appId: string;
  kind: string;
  name: string | undefined;
  adapter: QuireAdapter;
  doc: Document;
  pane: HTMLElement;
  commitPending(): boolean;
  selection(): { paragraphId: string; from: number; to: number } | null;
  select(match: FindMatch | null | undefined): boolean;
  afterEdit(): void;
}

interface ClioWorksFindGlobal {
  open?(ctx: FindContext): unknown;
  next?(ctx: FindContext): unknown;
  close?(): void;
}

interface MailMergeContext {
  appId: string;
  name(): string;
  blocks(): QuireAdapterBlock[];
  pageGeometry(): PageGeometry;
  language(): "zh" | "en";
  insert(text: string): SessionResult;
}

interface ClioWorksMailMergeGlobal {
  open?(ctx: MailMergeContext): unknown;
}

interface FontsNote {
  count: number;
  summary: string;
  rows: Array<{ text?: unknown }>;
}

interface DeskClipboardEntry {
  kind: string;
  source: {
    fileId?: string;
    fileName?: string;
    range?: string;
  };
  snapshot: {
    rows?: Array<Array<{ text?: unknown } | null | undefined>>;
    blocks?: unknown[];
    [key: string]: unknown;
  };
}

interface DeskClipboardGlobal {
  peek(): DeskClipboardEntry | null;
  plainOf(entry: DeskClipboardEntry): string;
  writeBlocks(
    blocks: unknown[],
    plain: string | undefined,
    source: { fileId: string; fileName: string; range: string },
  ): unknown;
}

interface AgentDeliveryGlobal {
  onDocumentMounted?(opts: {
    docId: string;
    adapter: QuireAdapter;
    root: HTMLElement;
    scroller: HTMLDivElement;
    fileName: string;
    refresh: () => void;
    aiText: unknown;
    reread: boolean;
  }): void;
  onDocumentUnmounted?(docId: string): void;
  noteWriterEdit?(doc: QuireDocument): void;
  storedLedger?(recordId: string | number): unknown;
  forgetLedger?(recordId: string | number): void;
}

// The native host (vendor/clioworks-v3/native-host.js) freezes all three in its
// one published object; a host that lacks them is not a host, so the callers'
// fn() checks stay as the older builds' door, not as a type hole.
type ClioWorksNativeHost = typeof window.AISystem6ClioWorks & {
  saveNativeDocument(name: string): Promise<HostSaveResult>;
  saveNativeDocumentAs(name: string, options?: Record<string, unknown>): Promise<HostSaveAsResult>;
  revertNativeDocument(name: string): Promise<HostRevertResult>;
};

// Desk functions this window reaches through window, with the shapes it calls them by.
type ClioWriteDeskWindow = typeof window & {
  isNarrowViewport?: () => boolean;
  updateMenuState?: () => void;
  setInlineStyleValue?: (el: HTMLElement, property: string, value: unknown) => void;
  clampWindowToViewport?: (win: HTMLElement) => void;
};
const deskWindow = window as ClioWriteDeskWindow;

interface ClioWriteDocumentRecord {
  id?: string | number;
  mountedName?: string;
  fileName?: string;
  liveAdapter?: QuireAdapter | null;
  aiText?: unknown;
  source?: { kind?: string; [key: string]: unknown } | null;
  [key: string]: unknown;
}

interface ImageFileLike extends Blob {
  name?: string;
}

interface ClioWriteSurface {
  exec(name: string): void;
  runCommand(id: string, mark?: SessionCaret | null): unknown;
  runSave(): Promise<SessionResult>;
  syncCaret(): void;
  confirmList(report: ExportReport): Promise<string>;
  alertFailure(result?: HostSaveResult | { ok: false; reason?: string }): Promise<void>;
  render(): void;
  own(): boolean;
  composingNow(): boolean;
  menuOpen(): boolean;
  focus(): void;
  findContext(): FindContext;
  insertImageFile(
    file: ImageFileLike,
    label?: string,
  ): Promise<SessionResult & { media?: string; w?: number; h?: number }>;
  replaceImageFile(file: ImageFileLike): Promise<SessionResult & { media?: string; w?: number; h?: number }>;
  rebind(adapter: QuireAdapter): void;
  railLayout(): void;
  redraw(): void;
  afterHistory(): void;
  refreshReview(): void;
  refreshCompare(): void;
  unmount(): void;
}

interface ActiveDocumentEntry {
  record: ClioWriteDocumentRecord;
  mountedName: string;
  fileName: string;
  session: ClioWriteSession;
  surface: ClioWriteSurface;
}

/** While openNow() builds a document: the session's callbacks reach the surface
 * through `entry`, and the surface does not exist until it is mounted. */
interface PendingDocumentEntry {
  record: ClioWriteDocumentRecord;
  mountedName: string;
  fileName: string;
  session: ClioWriteSession | null;
  surface: ClioWriteSurface | null;
}

interface OpenDocumentMeta {
  fileName?: string;
  mountedName?: string;
}

/* ------------------------------------------ N13b: the revision author's name */
// The vendored codec stamps whatever it finds in its own settings store
// (L.store 'userName', backed by window.VO.settings in common/core.js — with
// no VO every stamp reads 'Quire User'). ClioWrite backs that one store with
// localStorage, so the name the writer gives at the 「记录修订」 toggle is the
// name O.revStamp() stamps into w:ins / w:del (and the package's
// cp:lastModifiedBy carries). Vendor code untouched.
function ensureVendorSettings(): void {
  // The same assignment ??= made, without an assignment inside an expression.
  if (window.VO == null) window.VO = {};
  const vo = window.VO as VendorVO;
  if (vo.settings) return;
  vo.settings = {
    get(k: string) {
      try {
        return localStorage.getItem(k);
      } catch (_error) {
        return null;
      }
    },
    set(k: string, v: unknown) {
      try {
        localStorage.setItem(k, String(v));
        return true;
      } catch (_error) {
        return false;
      }
    },
    remove(k: string) {
      try {
        localStorage.removeItem(k);
      } catch (_error) {
        /* gone */
      }
    },
  };
}

function revisionAuthor(): string {
  ensureVendorSettings();
  const L = window.L as QuireVendorL | undefined;
  const name = L?.store ? L.store.get("userName", "") : "";
  return name == null ? "" : String(name);
}

function rememberRevisionAuthor(name: string): void {
  ensureVendorSettings();
  const L = window.L as QuireVendorL | undefined;
  if (L?.store) L.store.set("userName", String(name));
}

/** N13b: the rename road — the 修订 windoid's 「署名…」 button. The same
 * System 6 input dialog the toggle's first question takes, prefilled with
 * the remembered name; a confirmed non-empty answer is remembered at once,
 * so the very next stamp carries it. Cancelling, or an empty answer, or no
 * dialog on this root leaves the name exactly as it was. */
async function renameRevisionAuthor(): Promise<string | null> {
  if (typeof window.showInputDialog !== "function") return null;
  const answer = await window.showInputDialog({
    title: tr("clio_write_track_menu"),
    message: tr("clio_write_track_author_message"),
    defaultValue: revisionAuthor(),
  });
  if (answer == null) return null;
  const name = String(answer).trim();
  if (name) rememberRevisionAuthor(name);
  return name;
}

/* -------------------------------------------------------- step names */
// The upstream model names its transactions in English ("Typing", "Heading 1").
// The Edit menu says them in the writer's language.

const STEP_KEYS: Readonly<Record<string, string>> = Object.freeze({
  Typing: "clio_write_step_typing",
  Delete: "clio_write_step_delete",
  Cut: "clio_write_step_cut",
  Paste: "clio_write_step_paste",
  Insert: "clio_write_step_typing",
  "Line Break": "clio_write_step_line_break",
  "Split Paragraph": "clio_write_step_split",
  "Join Paragraphs": "clio_write_step_join",
  "Heading 1": "clio_write_step_heading_1",
  "Heading 2": "clio_write_step_heading_2",
  "Heading 3": "clio_write_step_heading_3",
  "Body Text": "clio_write_step_body",
  "Apply Bold": "clio_write_step_bold",
  "Remove Bold": "clio_write_step_bold",
  "Apply Italic": "clio_write_step_italic",
  "Remove Italic": "clio_write_step_italic",
  "Apply Underline": "clio_write_step_underline",
  "Remove Underline": "clio_write_step_underline",
  Bullets: "clio_write_step_bullets",
  Numbering: "clio_write_step_numbering",
  "Remove List": "clio_write_step_remove_list",
  "Insert Comment": "clio_write_step_comment",
  "Reply to Comment": "clio_write_step_reply",
  "Resolve Comment": "clio_write_step_resolve",
  "Reopen Comment": "clio_write_step_reopen",
  // N13a: the review engine's steps (quire-review.js), named here like the upstream ones.
  "Accept Revision": "clio_write_step_accept_revision",
  "Reject Revision": "clio_write_step_reject_revision",
  "Accept All Changes": "clio_write_step_accept_all",
  "Reject All Changes": "clio_write_step_reject_all",
  // N13b: the 「记录修订」 toggle — one named model command. The label carries its
  // state as the translation's arg, the way 「全部替换 N 处」 carries its count.
  "记录修订：开": "clio_write_step_track",
  "记录修订：关": "clio_write_step_track",
  // N3: the find/replace engine's single replace (find-replace.js); its batch
  // step 「全部替换 N 处」 carries a count, so it is matched below, not listed.
  替换: "clio_write_step_replace",
  // N10: the picture commands. 插入图片 / 粘贴图片 are ours (the labels the
  // insert command hands the editor); Resize Picture / Resize Object are the
  // upstream resize steps (editor.js for an inline picture, drawing.js for a
  // floating one), reached by dragging a corner handle.
  插入图片: "clio_write_step_insert_image",
  粘贴图片: "clio_write_step_paste_image",
  // N11: the desk clipboard's pastes — a ClioChart region becomes a docx
  // table, another ClioWrite document's paragraphs come over as blocks.
  // One named step each, the way 「粘贴图片」 names the picture's.
  "粘贴：来自 ClioChart 的表格": "clio_write_step_paste_table",
  "粘贴：来自 ClioWrite 的段落": "clio_write_step_paste_paragraphs",
  // 邮件合并: one clicked column name becomes one «列名» at the caret —
  // one named step, the way 「插入图片」 names the picture's.
  插入邮件合并占位符: "clio_write_step_mail_merge_field",
  // N10 补缺: the selected picture's replace, and the table's own structure —
  // six commands the app side composes (the upstream model has no row or
  // column operations), one named model command each.
  换图: "clio_write_step_replace_image",
  插入行: "clio_write_step_insert_row",
  删除行: "clio_write_step_delete_row",
  插入列: "clio_write_step_insert_column",
  删除列: "clio_write_step_delete_column",
  // 比较→修订: adopting compare candidates writes revision marks as one
  // named step per batch (「比较：采用全部」 below; 第 N 条 matched by pattern).
  "比较：采用全部": "clio_write_step_compare_all",
  // B2: ClioTalk's delivered revisions and the errand batch (ruling D2) —
  // the delivery lane passes the canonical names, the menu says them in the
  // writer's language through clio_write_agent_round_label / _batch_step.
  收下跑腿件: "clio_write_agent_batch_step",
  // N2c: the header, footer and page-number commands (adapter.ensureHeaderFooter and friends).
  "Insert Header": "clio_write_step_insert_header",
  "Insert Footer": "clio_write_step_insert_footer",
  "Insert Page Number": "clio_write_step_insert_page_number",
  "Insert Page Count": "clio_write_step_insert_page_number",
  "Edit Header": "clio_write_step_insert_header",
  "Edit Footer": "clio_write_step_insert_footer",
  "Resize Picture": "clio_write_step_resize_picture",
  "Resize Object": "clio_write_step_resize_object",
});

function stepKey(label: unknown): string {
  const text = String(label || "");
  if (!text) return "";
  if (/^全部替换 \d+ 处$/.test(text)) return "clio_write_step_replace_all";
  if (/^比较：采用第 \d+ 条$/.test(text)) return "clio_write_step_compare_one";
  // B2: 「ClioTalk：第 N 轮的 M 条修订」 / 「ClioTalk：M 条修订」 — the round
  // and the count ride along as the translation's args.
  if (/^ClioTalk：第 \d+ 轮的 \d+ 条修订$/.test(text) || /^ClioTalk：\d+ 条修订$/.test(text))
    return "clio_write_agent_round_label";
  return (Object.hasOwn(STEP_KEYS, text) ? STEP_KEYS[text] : undefined) || "clio_write_step_change";
}

/* ---------------------------------------------------------------- session */

/**
 * Document-facing state for one mounted document.
 */
function createSession(initialAdapter: QuireAdapter, opts: SessionOptions = {}): ClioWriteSession {
  let adapter: QuireAdapter = initialAdapter;
  const listeners = new Set<() => void>();
  const host: SessionHost = opts.host || {};
  // S6: the desk's own phone predicate (window-manager.js isNarrowViewport), handed in.
  const phone = () => (typeof opts.phone === "function" ? !!opts.phone() : false);

  const s: {
    view: DocViewMode;
    caret: SessionCaret | null;
    receipt: ReceiptState;
    saving: boolean;
    confirming: boolean;
    confirmedLost: number;
    composing: boolean;
    closed: boolean;
    reverting: boolean;
  } = {
    view: "flow", // N2b: 'flow' (the document flows) | 'pages' (the read-only page view)
    caret: null, // describe() of the current selection
    receipt: { key: "", args: [], kind: "idle" },
    saving: false,
    confirming: false,
    confirmedLost: 0,
    composing: false,
    closed: false,
    reverting: false,
  };

  const notify = () => {
    for (const listener of listeners) {
      try {
        listener();
      } catch (error) {
        console.error(error);
      }
    }
  };
  const isDirty = () => (typeof adapter.isDirty === "function" ? !!adapter.isDirty() : false);
  const revision = () => (typeof adapter.getEditRevision === "function" ? Number(adapter.getEditRevision()) || 0 : 0);
  const restingReceipt = (): ReceiptState =>
    isDirty() ? { key: "clio_write_receipt_dirty", args: [], kind: "dirty" } : { key: "", args: [], kind: "idle" };
  const setReceipt = (key: string, kind = "info", args: unknown[] = []) => {
    s.receipt = { key, args, kind };
    notify();
  };
  const settleReceipt = () => {
    if (s.receipt.kind === "blocked" || s.receipt.kind === "info") s.receipt = restingReceipt();
  };
  const afterEdit = () => {
    if (!s.saving) s.receipt = restingReceipt();
    notify();
  };

  function refuse(code: string): { status: "blocked"; code: string } {
    setReceipt("clio_write_receipt_refused", "blocked", [tr(refusalKey(code, "clio_write_reason_not_in_subset"))]);
    return { status: "blocked", code };
  }

  /** The editing layer changed the model: count it once (the adapter decides) and redraw the chrome. */
  function noteExternalEdit(): void {
    if (typeof adapter.syncExternal === "function") adapter.syncExternal();
    afterEdit();
  }

  function paragraph(id: string | number | null | undefined): QuireAdapterParagraph | null {
    if (!id || typeof adapter.paragraphs !== "function") return null;
    return adapter.paragraphs().find((p) => p.id === String(id)) || null;
  }

  /* -- the selection as a bookmark (S11-C8): ids and offsets stamped with the document's
       revision, never DOM nodes. A command checks it before it runs; once the document has
       changed under it the command does nothing and asks for a new selection. -- */
  const stamp = (caret: CaretDescription | SessionCaret | null): SessionCaret | null =>
    caret ? { ...caret, revision: revision() } : null;
  const stale = (caret: SessionCaret | null | undefined): boolean =>
    !!caret && caret.revision !== undefined && caret.revision !== revision();
  // After our own command: the same paragraphs still stand, so the bookmark moves to the new revision.
  function restamp(caret: SessionCaret | null): SessionCaret | null {
    if (!caret) return null;
    const ids = caret.paragraphIds.length ? caret.paragraphIds : [caret.paragraphId];
    return ids.every((pid) => !!paragraph(pid)) ? stamp(caret) : null;
  }

  /* -- the S11-4 subset, through the adapter's narrow face -- */

  type FormatEntry =
    | readonly ["heading", number]
    | readonly ["style", "b" | "i" | "u"]
    | readonly ["list", "bullet" | "number" | "none"];

  const FORMAT: Readonly<Record<string, FormatEntry>> = Object.freeze({
    "format.heading.1": ["heading", 1],
    "format.heading.2": ["heading", 2],
    "format.heading.3": ["heading", 3],
    "format.heading.0": ["heading", 0],
    "format.bold": ["style", "b"],
    "format.italic": ["style", "i"],
    "format.underline": ["style", "u"],
    "format.list.bullet": ["list", "bullet"],
    "format.list.number": ["list", "number"],
    "format.list.none": ["list", "none"],
  });
  function format(id: string): SessionResult {
    const gate = commandState(id);
    if (!gate.enabled) {
      if (gate.reason) setReceipt("clio_write_receipt_refused", "blocked", [gate.reason]);
      return { status: "blocked", ...(gate.reason !== undefined ? { reason: gate.reason } : {}) };
    }
    const spec = Object.hasOwn(FORMAT, id) ? FORMAT[id] : undefined;
    const c = s.caret;
    if (!spec || !c || stale(c)) return refuse("RESELECT");

    let out: AdapterCommandResult | undefined;
    try {
      if (spec[0] === "heading") {
        const level = spec[1];
        // A missing capability is a failed command, as it always was: the old
        // direct call threw here and the catch below turned it into "failed".
        if (!fn(adapter, "setHeading")) throw new TypeError("clio_write_adapter_missing:setHeading");
        for (const pid of c.paragraphIds) {
          out = adapter.setHeading?.(pid, level);
          if (isBlocked(out)) break;
        }
      } else if (spec[0] === "style") {
        if (!fn(adapter, "toggleRunStyle")) throw new TypeError("clio_write_adapter_missing:toggleRunStyle");
        out = adapter.toggleRunStyle?.(c.paragraphId, spec[1], { from: c.from, to: c.to });
      } else {
        const arg = spec[1];
        // Choosing the list a paragraph already has takes it off again (Word does the same).
        const kinds = c.paragraphIds.map((pid) => {
          const p = paragraph(pid);
          return p?.list ? p.list.kind : "none";
        });
        const kind = arg !== "none" && kinds.every((k) => k === arg) ? "none" : arg;
        if (!fn(adapter, "setList")) throw new TypeError("clio_write_adapter_missing:setList");
        out = adapter.setList?.(c.paragraphIds, kind);
      }
    } catch (error) {
      out = { status: "failed", message: errorMessage(error) };
    }
    if (isBlocked(out)) return refuse(out.code || "NOT_IN_SUBSET");
    s.caret = restamp(c);
    afterEdit();
    return { status: "ok" };
  }

  /* -- comments -- */
  const commentsAvailable = () => fn(adapter, "comments") && fn(adapter, "addComment");
  // N13a: revisions resolve through the adapter's named-command hook.
  const revisionsAvailable = () => fn(adapter, "modelCommand") && fn(adapter, "document");
  // 邮件合并: the template is the body itself — a mounted document with at
  // least one non-empty paragraph has one; an empty one has nothing to merge.
  const hasBody = () =>
    typeof adapter.blocks === "function" &&
    adapter.blocks().some((block) => block && block.kind === "paragraph" && String(block.text || "").trim() !== "");
  // N13b: the tracking flag lives in the document itself (doc.settings.track,
  // round-tripped as settings.xml's w:trackRevisions), so a file that Word
  // recorded with opens already checked.
  const trackingOn = () => {
    const d = typeof adapter.document === "function" ? adapter.document() : null;
    return !!d?.settings?.track;
  };
  /** N13b: 「记录修订」 — set / clear doc.settings.track as ONE named model
   * command (one undo step, 「记录修订：开/关」). Only a first turn-on with
   * no remembered name asks for one (opts.askRevisionAuthor — the window
   * supplies the System 6 dialog, and the answer is remembered through
   * L.store); a remembered name turns tracking on without a question, and
   * the rename road is the 修订 windoid's 「署名…」 button. Cancelling the
   * question (or an empty answer) leaves tracking off; turning tracking off
   * never asks. */
  async function toggleTracking(): Promise<SessionResult> {
    if (s.composing) return { status: "blocked", code: "IME_COMPOSING" };
    const gate = commandState("revisions.track");
    if (!gate.enabled) {
      if (gate.reason) setReceipt("clio_write_receipt_refused", "blocked", [gate.reason]);
      return { status: "blocked", ...(gate.reason !== undefined ? { reason: gate.reason } : {}) };
    }
    const on = !trackingOn();
    if (on) {
      let name = revisionAuthor();
      // 只首次问：a remembered name opens recording without a question —
      // the name is changed through the 修订 windoid's 「署名…」 button.
      if (!name && typeof opts.askRevisionAuthor === "function") {
        const answer = await opts.askRevisionAuthor(name);
        if (answer == null) return { status: "cancelled" };
        name = String(answer).trim();
      }
      if (!name) return { status: "cancelled" };
      rememberRevisionAuthor(name);
    }
    try {
      if (typeof adapter.modelCommand !== "function") return { status: "failed", message: "unavailable" };
      adapter.modelCommand(on ? "记录修订：开" : "记录修订：关", () => {
        const d = adapter.document();
        const D = (window.L as QuireVendorL | undefined)?.D;
        if (D) D.touchKey(d, "settings"); // the flag rides the undo step with it
        if (d.settings) d.settings.track = on;
        else d.settings = { track: on };
      });
    } catch (error) {
      return { status: "failed", message: errorMessage(error) };
    }
    setReceipt("clio_write_step_track", "info", [on]);
    return { status: "ok", on };
  }
  function addComment(text: unknown, caret: SessionCaret | null = s.caret): SessionResult {
    if (s.confirming) return { status: "blocked", code: "CONFIRM_OPEN" };
    const c = caret;
    if (!c) return refuse("NO_CARET");
    if (stale(c)) return refuse("RESELECT");
    if (c.other) return refuse("OUTSIDE_BODY");
    if (c.table) return refuse("READ_ONLY_TABLE");
    const one = c.paragraphs === 1;
    // A caret comments the whole paragraph; a selection inside one paragraph comments that range.
    const range = one && !c.collapsed ? { from: c.from, to: c.to } : undefined;

    let out: AdapterCommandResult | undefined;
    try {
      if (!fn(adapter, "addComment")) throw new TypeError("clio_write_adapter_missing:addComment");
      out = adapter.addComment?.(c.paragraphIds[c.paragraphIds.length - 1] || c.paragraphId, range, {
        author: tr("clio_comments_author_default"),
        text: text as string,
        date: new Date().toISOString(),
      });
    } catch (error) {
      out = { status: "failed", message: errorMessage(error) };
    }
    if (isBlocked(out)) {
      if (out.code) return refuse(out.code);
      return {
        status: out.status === "blocked" ? "blocked" : "failed",
        ...(out.reason !== undefined ? { reason: out.reason } : {}),
        ...(out.message !== undefined ? { message: out.message } : {}),
      };
    }
    if (s.caret === c) s.caret = restamp(c);
    afterEdit();
    return { status: "ok", ...(out?.id !== undefined ? { id: out.id } : {}) };
  }

  /* -- save, revert and the first-save list: as the M1 workbook and M2 presentation -- */
  async function readReport(): Promise<ExportReport> {
    if (!isDirty() || typeof adapter.exportReport !== "function") return { converted: [], lost: [] };
    const report = (await adapter.exportReport()) || {};
    return {
      converted: Array.isArray(report.converted) ? report.converted : [],
      lost: Array.isArray(report.lost) ? report.lost : [],
    };
  }

  /** ⌘S. One candidate is never submitted twice; edits made while saving stay dirty. */
  async function save(): Promise<SessionResult> {
    if (s.closed) return { status: "blocked", code: "CLOSED" };
    if (s.reverting) return { status: "blocked", code: "REVERTING" };
    if (s.composing) return { status: "blocked", code: "IME_COMPOSING" };
    if (s.saving) return { status: "blocked", code: "SAVE_IN_FLIGHT" };
    if (s.confirming) return { status: "blocked", code: "CONFIRM_OPEN" };
    if (!isDirty()) {
      setReceipt("clio_write_receipt_nothing", "info");
      return { status: "clean" };
    }
    if (typeof host.save !== "function") {
      setReceipt("clio_write_receipt_unavailable", "error");
      return { status: "failed", reason: "unavailable" };
    }
    s.saving = true;
    setReceipt("clio_write_receipt_saving", "saving");

    let report: ExportReport;
    try {
      report = await readReport();
    } catch (_error) {
      s.saving = false;
      setReceipt("clio_write_receipt_failed", "error");
      if (typeof opts.alertFailure === "function") await opts.alertFailure({ ok: false, reason: "report-failed" });
      return { status: "failed", reason: "report-failed" };
    }
    const count = report.converted.length + report.lost.length;
    // Asked once per session, again only when more would change (S11-13).
    const needsList = count > 0 && count > s.confirmedLost;
    if (needsList) {
      s.saving = false;
      s.confirming = true;
      s.receipt = restingReceipt();
      notify();
      let choice = "cancel";
      try {
        choice = typeof opts.confirmList === "function" ? await opts.confirmList(report) : "cancel";
      } finally {
        s.confirming = false;
      }
      if (s.closed) return { status: "cancelled" };
      if (choice !== "save") {
        setReceipt("clio_write_receipt_not_saved", "kept");
        return { status: "cancelled" };
      }
      s.saving = true;
      setReceipt("clio_write_receipt_saving", "saving");
    }
    const rev = revision();

    let result: HostSaveResult;
    try {
      result = await host.save(opts.mountedName || "");
    } catch (error) {
      result = { ok: false, reason: "encode-failed", message: errorMessage(error) };
    }
    s.saving = false;
    if (!result || !result.ok) {
      setReceipt(
        result && result.reason === "unavailable" ? "clio_write_receipt_unavailable" : "clio_write_receipt_failed",
        "error",
      );
      if (typeof opts.alertFailure === "function") await opts.alertFailure(result || { ok: false });
      return { status: "failed", reason: result?.reason || "failed" };
    }
    if (needsList) s.confirmedLost = count;
    if (revision() > rev || isDirty()) setReceipt("clio_write_receipt_saved_older", "saved-older");
    else setReceipt("clio_write_receipt_saved", "saved", [opts.fileName || ""]);
    return {
      status: "ok",
      ...(result.mode !== undefined ? { mode: result.mode } : {}),
      ...(result.byteLength !== undefined ? { byteLength: result.byteLength } : {}),
      ...(result.sha256 !== undefined ? { sha256: result.sha256 } : {}),
    };
  }

  /* Edit › Undo / Redo: the adapter's own transactions, named in the writer's words.
       Every route (the keys, beforeinput, the desk's Edit menu) ends here, so a system dialog
       open over the window (the close box's three choices) stops all of them at once. */
  const dialogOpen = () => typeof opts.dialogOpen === "function" && !!opts.dialogOpen();
  const historyHeld = () => s.closed || s.confirming || s.composing || dialogOpen();
  const canUndo = () => !historyHeld() && typeof adapter.canUndo === "function" && !!adapter.canUndo();
  const canRedo = () => !historyHeld() && typeof adapter.canRedo === "function" && !!adapter.canRedo();
  function travel(direction: "undo" | "redo"): boolean {
    if (direction === "undo" ? !canUndo() : !canRedo()) return false;
    const out = adapter[direction]?.() || {};
    if (s.receipt.kind !== "saving" && s.receipt.kind !== "error") s.receipt = restingReceipt();
    if (typeof opts.onHistory === "function") opts.onHistory(out);
    notify();
    return true;
  }
  const editHistory: EditHistoryApi = Object.freeze({
    undo: () => travel("undo"),
    redo: () => travel("redo"),
    canUndo,
    canRedo,
    undoLabel: () => (canUndo() && typeof adapter.undoLabel === "function" ? stepKey(adapter.undoLabel()) : ""),
    redoLabel: () => (canRedo() && typeof adapter.redoLabel === "function" ? stepKey(adapter.redoLabel()) : ""),
    // 「全部替换 N 处」 keeps its count in the menu row (undoLabelArgs feeds it).
    undoLabelArgs: () =>
      canUndo() && typeof adapter.undoLabel === "function" ? stepLabelArgs(adapter.undoLabel()) : [],
    redoLabelArgs: () =>
      canRedo() && typeof adapter.redoLabel === "function" ? stepLabelArgs(adapter.redoLabel()) : [],
  });

  /** A command that is not wired is not listed; one that is wired but unavailable says why. */
  function commandState(id: string): CommandStateResult {
    if (s.closed) return { enabled: false, reason: "" };
    switch (id) {
      case "file.save":
        if (s.reverting || s.saving) return { enabled: false, reason: tr("clio_write_reason_saving") };
        if (s.confirming) return { enabled: false, reason: tr("clio_write_reason_confirming") };
        if (!isDirty()) return { enabled: false, reason: tr("clio_write_receipt_nothing") };
        return { enabled: true };
      case "file.revert":
        if (s.saving || s.confirming || s.reverting) return { enabled: false, reason: tr("clio_write_reason_saving") };
        if (!isDirty()) return { enabled: false, reason: tr("clio_write_receipt_nothing") };
        return { enabled: true };
      case "edit.undo":
      case "edit.redo":
        if (s.confirming) return { enabled: false, reason: tr("clio_write_reason_confirming") };
        if (dialogOpen()) return { enabled: false, reason: tr("clio_write_reason_dialog") };
        if (id === "edit.undo")
          return canUndo() ? { enabled: true } : { enabled: false, reason: tr("clio_write_nothing_to_undo") };
        return canRedo() ? { enabled: true } : { enabled: false, reason: tr("clio_write_nothing_to_redo") };
      // N10 门二: 插入 › 图片… needs a caret the picture can stand at — a body
      // paragraph or a table cell's words; the read-only places say so.
      case "insert.image":
        if (s.reverting || s.saving) return { enabled: false, reason: tr("clio_write_reason_saving") };
        if (s.confirming) return { enabled: false, reason: tr("clio_write_reason_confirming") };
        if (s.view === "pages") return { enabled: false, reason: tr("clio_write_reason_page_view") };
        if (!s.caret) return { enabled: false, reason: tr("clio_write_reason_no_caret") };
        if (s.caret.other) return { enabled: false, reason: tr("clio_write_reason_outside") };
        return { enabled: true };
      // N10 补缺: 换图… needs the picture itself selected (the .obj-handles
      // state, as the model sees it: one object run under the selection).
      case "image.replace":
        if (s.reverting || s.saving) return { enabled: false, reason: tr("clio_write_reason_saving") };
        if (s.confirming) return { enabled: false, reason: tr("clio_write_reason_confirming") };
        if (s.composing) return { enabled: false, reason: "" };
        if (s.view === "pages") return { enabled: false, reason: tr("clio_write_reason_page_view") };
        return selectedPicture() ? { enabled: true } : { enabled: false, reason: "" };
      // N2b: the page view is read-only, so the commands that would put a
      // caret or write into the document stand down while it is up; the
      // chrome commands (view, print, save, undo, word count) stay.
      // N2c: 插入 › 页眉 / 页脚 / 页码 open the story in the page view's own editing
      // mode; they need no caret, only a quiet session.
      case "insert.header":
      case "insert.footer":
      case "insert.page-number":
        if (s.reverting || s.saving) return { enabled: false, reason: tr("clio_write_reason_saving") };
        if (s.confirming) return { enabled: false, reason: tr("clio_write_reason_confirming") };
        if (s.composing) return { enabled: false, reason: "" };
        if (phone()) return { enabled: false, reason: tr(REFUSAL_KEYS.PHONE_FLOW) };
        return { enabled: true };
      case "comments.open":
      case "revisions.open":
      case "find.open":
      case "find.next":
        if (s.view === "pages") return { enabled: false, reason: tr("clio_write_reason_page_view") };
        return { enabled: true };
      case "view.pages":
        if (s.composing) return { enabled: false, reason: "" };
        if (phone()) return { enabled: false, reason: tr(REFUSAL_KEYS.PHONE_FLOW) };
        return { enabled: true };
      case "view.flow":
        if (s.composing) return { enabled: false, reason: "" };
        return { enabled: true };
      case "file.print":
      case "file.export-pdf":
        if (s.reverting || s.saving) return { enabled: false, reason: tr("clio_write_reason_saving") };
        if (s.confirming) return { enabled: false, reason: tr("clio_write_reason_confirming") };
        if (s.composing) return { enabled: false, reason: "" };
        return { enabled: true };
      // 邮件合并 needs a body to read the template from; the read-only page
      // view does not block it (the generation reads the model, only the
      // column insert needs a caret).
      case "file.mail-merge":
        if (s.reverting || s.saving) return { enabled: false, reason: tr("clio_write_reason_saving") };
        if (s.confirming) return { enabled: false, reason: tr("clio_write_reason_confirming") };
        if (s.composing) return { enabled: false, reason: "" };
        return hasBody() ? { enabled: true } : { enabled: false, reason: tr("clio_write_reason_no_document") };
      // N13b: 「记录修订」 needs the same model-command hook the revisions row does.
      case "revisions.track":
        if (s.reverting || s.saving) return { enabled: false, reason: tr("clio_write_reason_saving") };
        if (s.confirming) return { enabled: false, reason: tr("clio_write_reason_confirming") };
        if (s.composing) return { enabled: false, reason: "" };
        if (s.view === "pages") return { enabled: false, reason: tr("clio_write_reason_page_view") };
        return revisionsAvailable() ? { enabled: true } : { enabled: false, reason: "" };
      // 比较→修订: the windoid itself only reads, but adopting writes marks,
      // so it stands down in the same places the revisions rows do.
      case "compare.open":
        if (s.reverting || s.saving) return { enabled: false, reason: tr("clio_write_reason_saving") };
        if (s.confirming) return { enabled: false, reason: tr("clio_write_reason_confirming") };
        if (s.composing) return { enabled: false, reason: "" };
        if (s.view === "pages") return { enabled: false, reason: tr("clio_write_reason_page_view") };
        return revisionsAvailable() ? { enabled: true } : { enabled: false, reason: "" };
      default:
        break;
    }
    // N10 第二阶段: the table's structure commands need the caret inside a
    // table cell. This gate is their own; the words inside a cell keep theirs.
    if (id.startsWith("table.")) {
      if (s.reverting || s.saving) return { enabled: false, reason: tr("clio_write_reason_saving") };
      if (s.confirming) return { enabled: false, reason: tr("clio_write_reason_confirming") };
      if (s.composing) return { enabled: false, reason: "" };
      if (s.view === "pages") return { enabled: false, reason: tr("clio_write_reason_page_view") };
      const c = s.caret;
      if (!c) return { enabled: false, reason: tr("clio_write_reason_no_caret") };
      if (c.other) return { enabled: false, reason: tr("clio_write_reason_outside") };
      if (!c.table) return { enabled: false, reason: tr("clio_write_reason_not_in_table") };
      return { enabled: true };
    }
    if (id.startsWith("format.")) {
      if (s.reverting) return { enabled: false, reason: tr("clio_write_reason_saving") };
      if (s.view === "pages") return { enabled: false, reason: tr("clio_write_reason_page_view") };
      if (s.confirming) return { enabled: false, reason: tr("clio_write_reason_confirming") };
      const c = s.caret;
      if (!c) return { enabled: false, reason: tr("clio_write_reason_no_caret") };
      if (c.other) return { enabled: false, reason: tr("clio_write_reason_outside") };
      if (c.table) return { enabled: false, reason: tr("clio_write_reason_table") };
      const formatEntry = Object.hasOwn(FORMAT, id) ? FORMAT[id] : undefined;
      if (formatEntry && formatEntry[0] === "style") {
        if (c.collapsed) return { enabled: false, reason: tr("clio_write_reason_select_text") };
        if (c.paragraphs > 1) return { enabled: false, reason: tr("clio_write_reason_one_paragraph") };
        if (c.object) return { enabled: false, reason: tr("clio_write_reason_image") };
      }
      return formatEntry ? { enabled: true } : { enabled: false, reason: "" };
    }
    return { enabled: true };
  }
  function commands(): SessionCommandEntry[] {
    const wired = (name: keyof QuireAdapter) => fn(adapter, name);
    const list: Array<Omit<SessionCommandEntry, "state"> | null> = [
      { id: "file.save", labelKey: "clio_stage_native_cmd_save", shortcut: "⌘S" },
      fn(host, "revert") ? { id: "file.revert", labelKey: "clio_stage_native_cmd_revert", shortcut: "" } : null,
      // N2b: the read-only page view, and the one road out to paper — the
      // browser's own print dialog (Save as PDF there is the export).
      { id: "view.pages", labelKey: "clio_write_view_pages", shortcut: "", checked: s.view === "pages" },
      { id: "view.flow", labelKey: "clio_write_view_flow", shortcut: "", checked: s.view === "flow" },
      { id: "file.print", labelKey: "clio_write_menu_print", shortcut: "⌘P" },
      { id: "file.export-pdf", labelKey: "clio_write_menu_export_pdf", shortcut: "" },
      // 邮件合并: one row, the same list the File menu's own bar carries.
      { id: "file.mail-merge", labelKey: "clioworks_mail_merge_menu", shortcut: "" },
      commentsAvailable() ? { id: "comments.open", labelKey: "clio_stage_native_cmd_comment", shortcut: "⌘M" } : null,
      revisionsAvailable() ? { id: "revisions.open", labelKey: "clio_write_revisions_menu", shortcut: "" } : null,
      // N13b: the 「记录修订」 check row, beside 修订… — the checked state is the document's own flag.
      revisionsAvailable() ? { id: "revisions.track", labelKey: "clio_write_track_menu", checked: trackingOn() } : null,
      // 比较→修订: the compare windoid — same review-side path, same hook.
      revisionsAvailable() ? { id: "compare.open", labelKey: "clio_write_compare_menu", shortcut: "" } : null,
      fn(adapter, "paragraphs")
        ? { id: "word-count.open", labelKey: "clio_write_word_count_menu", shortcut: "" }
        : null,
      // N3: the shared 查找 / 替换 windoid (features/clioworks-find.js).
      { id: "find.open", labelKey: "clioworks_find_replace_menu", shortcut: "⌘F" },
      { id: "find.next", labelKey: "find_next", shortcut: "⌘G" },
      // N2c: 插入 › 页眉 / 页脚 / 页码 (listed where the adapter can write them).
      wired("ensureHeaderFooter") ? { id: "insert.header", labelKey: "clio_write_insert_header", shortcut: "" } : null,
      wired("ensureHeaderFooter") ? { id: "insert.footer", labelKey: "clio_write_insert_footer", shortcut: "" } : null,
      wired("insertHeaderFooterField")
        ? { id: "insert.page-number", labelKey: "clio_write_insert_page_number", shortcut: "" }
        : null,
      // N10: 插入 › 图片… (one named step; the same path a pasted screenshot takes).
      { id: "insert.image", labelKey: "clio_write_insert_image", shortcut: "" },
      // N10 补缺: the selected picture's own row — 换图… swaps the bytes under
      // the same position (one step; the size rule keeps the original width).
      commandState("image.replace").enabled
        ? { id: "image.replace", labelKey: "clio_write_replace_image", shortcut: "" }
        : null,
      // N10 第二阶段: the table's own structure, one group of its own — listed
      // only while the caret sits inside a table cell.
      ...(s.caret?.table
        ? [
            { separator: true },
            { id: "table.row-above", labelKey: "clio_write_table_insert_row_above", shortcut: "" },
            { id: "table.row-below", labelKey: "clio_write_table_insert_row_below", shortcut: "" },
            { id: "table.column-left", labelKey: "clio_write_table_insert_column_left", shortcut: "" },
            { id: "table.column-right", labelKey: "clio_write_table_insert_column_right", shortcut: "" },
            { id: "table.delete-row", labelKey: "clio_write_table_delete_row", shortcut: "" },
            { id: "table.delete-column", labelKey: "clio_write_table_delete_column", shortcut: "" },
          ]
        : []),
      ...(wired("setHeading")
        ? ["format.heading.1", "format.heading.2", "format.heading.3", "format.heading.0"]
        : []
      ).map((id) => ({
        id,
        labelKey: `clio_write_style_${id.slice(-1) === "0" ? "body" : `heading_${id.slice(-1)}`}`,
      })),
      ...(wired("toggleRunStyle")
        ? ([
            ["format.bold", "bold", "⌘B"],
            ["format.italic", "italic", "⌘I"],
            ["format.underline", "underline", "⌘U"],
          ] as const)
        : []
      ).map(([id, key, shortcut]) => ({ id, labelKey: `clio_write_${key}`, shortcut })),
      ...(wired("setList")
        ? ([
            ["format.list.bullet", "bullets"],
            ["format.list.number", "numbering"],
          ] as const)
        : []
      ).map(([id, key]) => ({ id, labelKey: `clio_write_${key}` })),
    ];
    return list
      .filter((command): command is Omit<SessionCommandEntry, "state"> => command !== null)
      .map((command) => ({
        ...command,
        state: command.id ? commandState(command.id) : { enabled: true },
      }));
  }

  /** 「复原到上次存储…」: the host re-opens the adapter from the stored bytes. Not undoable. */
  async function revert(): Promise<SessionResult> {
    if (typeof host.revert !== "function") return { status: "failed", reason: "unavailable" };
    const gate = commandState("file.revert");
    if (!gate.enabled) return { status: "blocked", ...(gate.reason !== undefined ? { reason: gate.reason } : {}) };

    let result: HostRevertResult;
    s.reverting = true;
    try {
      result = await host.revert(opts.mountedName || "");
    } catch (error) {
      result = { ok: false, message: errorMessage(error) };
    } finally {
      s.reverting = false;
    }

    let next: QuireAdapter | null = null;
    if (result && result.ok) {
      const onRecord = typeof opts.readAdapter === "function" ? opts.readAdapter() : null;
      next = (onRecord && onRecord !== adapter ? onRecord : result.adapter || onRecord) ?? null;
    }
    if (!next) {
      setReceipt("clio_write_receipt_revert_failed", "error");
      return { status: "failed", reason: result?.reason || "failed" };
    }
    rebind(next);
    setReceipt("clio_write_receipt_reverted", "info");
    return { status: "ok" };
  }
  function rebind(next: QuireAdapter): void {
    adapter = next;
    s.caret = null;
    if (typeof opts.onRebind === "function") opts.onRebind(next);
  }

  // Characters and words as a writer counts them: each CJK character is one, a Latin word is one.
  function wordCount(): number {
    if (typeof adapter.blocks !== "function") return 0;
    let n = 0;
    for (const b of adapter.blocks()) {
      const text =
        b.kind === "table" ? (b.rows || []).map((r) => r.map((c) => c.text).join(" ")).join(" ") : String(b.text || "");
      n +=
        (text.match(/[㐀-鿿豈-﫿]/g) || []).length +
        (text.replace(/[㐀-鿿豈-﫿]/g, " ").match(/[A-Za-z0-9]+(?:['’][A-Za-z]+)*/g) || []).length;
    }
    return n;
  }

  interface TableCommandSpec {
    axis: "row" | "col";
    where: -1 | 0 | 1;
    label: string;
  }
  const TABLE_SPECS: Readonly<Record<string, TableCommandSpec>> = Object.freeze({
    "table.row-above": { axis: "row", where: -1, label: "插入行" },
    "table.row-below": { axis: "row", where: 1, label: "插入行" },
    "table.column-left": { axis: "col", where: -1, label: "插入列" },
    "table.column-right": { axis: "col", where: 1, label: "插入列" },
    "table.delete-row": { axis: "row", where: 0, label: "删除行" },
    "table.delete-column": { axis: "col", where: 0, label: "删除列" },
  });
  interface RowGridEntry {
    cell: QuireTableCell;
    at: number;
    span: number;
  }
  const cellSpan = (cell: QuireTableCell) => cell.tcPr?.span || 1;
  const rowGap = (row: QuireTableRow) => row.trPr?.gridBefore || 0;
  /** the grid columns each cell of one row covers: [{cell, at, span}] */
  function rowGrid(row: QuireTableRow): { cells: RowGridEntry[]; end: number } {
    let at = rowGap(row);
    const cells = row.cells.map((cell) => {
      const span = cellSpan(cell);
      const entry: RowGridEntry = { cell, at, span };
      at += span;
      return entry;
    });
    return { cells, end: at };
  }
  /** the cell of one row whose columns cover grid column col */
  const cellCovering = (row: QuireTableRow, col: number): RowGridEntry | null =>
    rowGrid(row).cells.find((entry) => entry.at <= col && entry.at + entry.span > col) || null;
  /** a table's grid, healing a width-less one flat before column surgery (real files carry their own) */
  const gridOf = (tbl: QuireTable): number[] => {
    if (tbl.grid?.length) return tbl.grid;
    const n = Math.max(1, ...tbl.rows.map((row) => rowGrid(row).end));
    tbl.grid = Array.from({ length: n }, () => 72);
    return tbl.grid;
  };
  /** an empty cell shaped like `like` (span, width, paragraph formatting), with or without a vertical merge */
  function emptyCellLike(like: QuireTableCell, vMerge: string): QuireTableCell {
    const L = window.L as QuireVendorL;
    const first = like.blocks.find((block): block is QuireParagraph => block.t === "p");
    const para = L.D.para([], first ? L.clone(first.pPr) : {}, first ? L.clone(first.rPr) : {});
    const tcPr = L.clone(like.tcPr || {});
    if (vMerge) tcPr.vMerge = vMerge;
    else delete tcPr.vMerge;
    return L.D.cell([para], tcPr);
  }
  /** N10 补缺: the picture under a selection that covers exactly one object
   * run — the model's own picture of the editor's .obj-handles selection —
   * as { p, item }, or null. 换图 reads the bookmark, never the DOM. */
  function selectedPicture(): { p: QuireParagraph; item: QuireRun } | null {
    const c = s.caret;
    if (!c || !c.object || c.collapsed || c.paragraphs !== 1 || c.to - c.from !== 1) return null;
    const d = typeof adapter.document === "function" ? adapter.document() : null;
    const D = (window.L as QuireVendorL | undefined)?.D;
    if (!d || !D) return null;
    const p = D.byId(d, Number(c.paragraphId));
    if (!p) return null;
    let at = 0;
    for (const item of p.runs) {
      const n = D.ilen(item);
      if (at === c.from && at + n === c.to && item.t === "img") return { p, item };
      at += n;
    }
    return null;
  }
  /**
   * One named table-structure command (在上方插入行 … 删除列). Reads the caret's
   * cell, mutates the model inside adapter.modelCommand, and says where the
   * selection lands afterwards ({ paragraphId, offset }).
   */
  function tableCommand(id: string): SessionResult {
    const spec = Object.hasOwn(TABLE_SPECS, id) ? TABLE_SPECS[id] : undefined;
    if (!spec) return { status: "failed", reason: "unknown-command" };
    if (s.composing) return { status: "blocked", code: "IME_COMPOSING" };
    const gate = commandState(id);
    if (!gate.enabled) {
      if (gate.reason) setReceipt("clio_write_receipt_refused", "blocked", [gate.reason]);
      return { status: "blocked", ...(gate.reason !== undefined ? { reason: gate.reason } : {}) };
    }
    const L = window.L as QuireVendorL | undefined;
    if (!L || !L.D || typeof adapter.modelCommand !== "function") return { status: "failed", reason: "unavailable" };
    const D = L.D;
    const c = s.caret;
    if (!c || stale(c)) return refuse("RESELECT");
    const d = typeof adapter.document === "function" ? adapter.document() : null;
    const p = d ? D.byId(d, Number(c.paragraphId)) : null;
    const at = d && p ? D.cellOf(d, p) : null;
    if (!at) {
      setReceipt("clio_write_receipt_refused", "blocked", [tr("clio_write_reason_not_in_table")]);
      return { status: "blocked", reason: tr("clio_write_reason_not_in_table") };
    }
    const { tbl, row, ri } = at;
    const mine = rowGrid(row).cells[at.ci];
    if (!mine) return { status: "failed", reason: "unavailable" };
    const select = { paragraphId: c.paragraphId, offset: c.from };
    try {
      adapter.modelCommand(spec.label, () => {
        if (spec.axis === "row" && spec.where !== 0) {
          // The new row mirrors the caret row's cells (spans, widths, paragraph
          // formatting) with empty words. A vertical merge the new row lands
          // inside spans it too ('continue'); above a merge's first row the new
          // cells are plain. The caret's own paragraph moves with its row.
          D.touchTbl(tbl);
          const cells = row.cells.map((cell) => {
            const vm = cell.tcPr?.vMerge;
            return emptyCellLike(cell, vm === "continue" || (vm === "restart" && spec.where > 0) ? "continue" : "");
          });
          const trPr = L.clone(row.trPr || {});
          delete trPr.header; // a repeated heading row is the table's own property, not the new row's
          tbl.rows.splice(ri + (spec.where > 0 ? 1 : 0), 0, D.row(cells, trPr));
        } else if (spec.axis === "row") {
          if (tbl.rows.length === 1) {
            // Deleting the last row deletes the table itself (Word does the same).
            if (!L.O) throw new Error("ClioWrite: Quire ops unavailable");
            const pos = L.O.removeBlock(tbl);
            select.paragraphId = String(pos.p.id);
            select.offset = pos.o;
            return;
          }
          D.touchTbl(tbl);
          const dead = tbl.rows[ri];
          if (dead) {
            for (const entry of rowGrid(dead).cells) {
              if (entry.cell.tcPr?.vMerge !== "restart") continue;
              const belowRow = tbl.rows[ri + 1];
              const next = belowRow && cellCovering(belowRow, entry.at);
              if (next?.cell.tcPr?.vMerge === "continue") {
                // The merge keeps its words: the first continuation below takes the restart and the blocks.
                next.cell.tcPr.vMerge = "restart";
                next.cell.blocks = entry.cell.blocks;
              }
            }
          }
          tbl.rows.splice(ri, 1);
          const rest = tbl.rows[Math.min(ri, tbl.rows.length - 1)];
          const cover = (rest && (cellCovering(rest, mine.at) || rowGrid(rest).cells[0])) || null;
          const landed = cover?.cell.blocks.find((block): block is QuireParagraph => block.t === "p");
          if (landed) {
            select.paragraphId = String(landed.id);
            select.offset = 0;
          }
        } else if (spec.where !== 0) {
          // One new grid column at the caret cell's near or far edge. It takes
          // the caret column's width; a cell spanning the edge extends over it,
          // every other row gets an empty cell there shaped like its neighbour.
          const grid = gridOf(tbl);
          const g = mine.at + (spec.where > 0 ? mine.span : 0);
          const w = grid[mine.at] || 72;
          D.touchTbl(tbl);
          grid.splice(g, 0, w);
          for (const each of tbl.rows) {
            let spans = false;
            let insertAt = each.cells.length;
            let col = rowGap(each);
            for (let i = 0; i < each.cells.length; i++) {
              const cell = each.cells[i];
              if (!cell) continue;
              const span = cellSpan(cell);
              if (col >= g) {
                insertAt = i;
                break;
              }
              if (col + span > g) {
                cell.tcPr.span = span + 1;
                if (typeof cell.tcPr.w === "number" && Number.isFinite(cell.tcPr.w))
                  cell.tcPr.w = typeof L.round === "function" ? L.round(cell.tcPr.w + w, 2) : cell.tcPr.w + w;
                spans = true;
                break;
              }
              col += span;
            }
            if (!spans) {
              // an empty cell of the new column alone: one column wide, the new
              // column's width, the neighbour's paragraph formatting
              const like = each.cells[Math.min(insertAt, each.cells.length - 1)];
              const fresh = like ? emptyCellLike(like, "") : D.cell([D.para()], {});
              fresh.tcPr.span = 1;
              fresh.tcPr.w = w;
              each.cells.splice(insertAt, 0, fresh);
            }
          }
        } else {
          // The columns the caret cell covers leave every row. A cell that
          // reached past them keeps what remains of its span and its words; a
          // merge whose restart went with them hands the words to the
          // continuation below; the caret lands on the cell now beside them.
          const grid = gridOf(tbl);
          const g0 = mine.at;
          const n = mine.span;
          const g1 = g0 + n;
          const widthOf = (from: number, to: number) =>
            grid.slice(Math.max(0, from), Math.max(0, to)).reduce((sum, v) => sum + v, 0);
          const lastColumn = grid.length - n < 1;
          if (lastColumn) {
            // The last column (or the cell's every column) leaving: the table goes with it.
            if (!L.O) throw new Error("ClioWrite: Quire ops unavailable");
            const pos = L.O.removeBlock(tbl);
            select.paragraphId = String(pos.p.id);
            select.offset = pos.o;
            return;
          }
          D.touchTbl(tbl);
          grid.splice(g0, n);
          const dropped: Array<{ row: QuireTableRow; at: number; blocks: QuireBlock[] }> = [];
          for (const each of tbl.rows) {
            let col = rowGap(each);
            const kept: QuireTableCell[] = [];
            for (const cell of each.cells) {
              const span = cellSpan(cell);
              const end = col + span;
              const overlap = Math.min(end, g1) - Math.max(col, g0); // columns this cell loses
              if (overlap <= 0) kept.push(cell);
              else if (col < g0 || end > g1) {
                // reaches past the deleted columns on one side or both: it stays, narrower
                cell.tcPr.span = span - overlap;
                if (typeof cell.tcPr.w === "number" && Number.isFinite(cell.tcPr.w)) {
                  const delta = widthOf(Math.max(col, g0), Math.min(end, g1));
                  cell.tcPr.w = typeof L.round === "function" ? L.round(cell.tcPr.w - delta, 2) : cell.tcPr.w - delta;
                }
                kept.push(cell);
              } else if (cell.tcPr?.vMerge === "restart") dropped.push({ row: each, at: col, blocks: cell.blocks });
              col = end;
            }
            if (!kept.length) kept.push(D.cell([D.para()], { w: widthOf(g0, g1) || 72 }));
            each.cells = kept;
          }
          for (const gone of dropped) {
            const below = tbl.rows[tbl.rows.indexOf(gone.row) + 1];
            const next = below && cellCovering(below, gone.at);
            if (next?.cell.tcPr?.vMerge === "continue") {
              next.cell.tcPr.vMerge = "restart";
              next.cell.blocks = gone.blocks;
            }
          }
          const rest = tbl.rows[Math.min(ri, tbl.rows.length - 1)];
          const cover = (rest && (cellCovering(rest, Math.min(g0, grid.length - 1)) || rowGrid(rest).cells[0])) || null;
          const landed = cover?.cell.blocks.find((block): block is QuireParagraph => block.t === "p");
          if (landed) {
            select.paragraphId = String(landed.id);
            select.offset = 0;
          }
        }
      });
    } catch (error) {
      return { status: "failed", message: errorMessage(error) };
    }
    return { status: "ok", select };
  }

  const session: ClioWriteSession = {
    get adapter() {
      return adapter;
    },
    get view() {
      return s.view;
    },
    get caret() {
      return s.caret;
    },
    get receipt() {
      return s.receipt;
    },
    get saving() {
      return s.saving;
    },
    get confirming() {
      return s.confirming;
    },
    get composing() {
      return s.composing;
    },
    set composing(value: boolean) {
      s.composing = !!value;
    },
    get closed() {
      return s.closed;
    },
    get phone() {
      return phone();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    notify,
    setReceipt,
    receiptText: () => (s.receipt.key ? tr(s.receipt.key, ...s.receipt.args) : ""),
    // N2b: the page view. A view change is chrome, not a document
    // change — no save, no dirty change, no undo step — and it is never
    // remembered: a document always opens flowing.
    setView(view: string) {
      if (view !== "flow" && view !== "pages") throw new Error(`ClioWrite: unknown view ${view}`);
      if (view === s.view) return;
      s.view = view;
      settleReceipt();
      notify();
    },
    setCaret(caret: CaretDescription | SessionCaret | null) {
      const was = s.caret;
      // A bookmark keeps the revision it was taken at; a fresh reading is stamped now.
      s.caret = caret && "revision" in caret && caret.revision !== undefined ? caret : stamp(caret);
      // A refusal stays on screen until the caret really moves.
      const moved =
        !was ||
        !s.caret ||
        was.paragraphId !== s.caret.paragraphId ||
        was.from !== s.caret.from ||
        was.to !== s.caret.to;
      if (moved) settleReceipt();
      notify();
    },
    /** Gate one input at the caret; a refusal leaves a receipt and changes nothing. */
    gate(kind: InputGateKind | (string & {}), caret: InputGateCaret | null = s.caret) {
      const verdict = gateInput(kind, caret);
      if (!verdict.allow) refuse(verdict.code);
      return verdict;
    },
    refuse,
    noteExternalEdit,
    paragraph,
    headingLevel: () => {
      const p = s.caret && paragraph(s.caret.paragraphId);
      return p ? p.headingLevel || 0 : 0;
    },
    listKind: () => {
      const p = s.caret && paragraph(s.caret.paragraphId);
      return p?.list ? p.list.kind : "none";
    },
    format,
    addComment,
    tableCommand,
    selectedPicture,
    commentsAvailable,
    revisionsAvailable,
    trackingOn,
    toggleTracking,
    wordCount,
    // N2b: the paper the file's own section properties ask for (pure model read).
    pageGeometry() {
      return pageMetricsFrom(typeof adapter.document === "function" ? adapter.document() : null);
    },
    save,
    revert,
    rebind,
    isDirty,
    revision,
    commandState,
    commands,
    editHistory,
    close() {
      s.closed = true;
      listeners.clear();
    },
  };
  return session;
}

/* --------------------------------------------------------------- the window */

type ElementPropValue = string | number | boolean | Record<string, string | undefined> | null | undefined;
type ElementProps = Record<string, ElementPropValue>;
type ElementChild = Node | string | number | null | undefined;

function h<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  props: ElementProps = {},
  children: ElementChild | ElementChild[] = [],
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "text") node.textContent = String(value);
    else if (key === "class") node.className = String(value);
    else if (key === "dataset" && typeof value === "object") Object.assign(node.dataset, value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  const childList = Array.isArray(children) ? children : [children];
  for (const child of childList) {
    if (child != null) {
      node.append(
        typeof child === "object" && "nodeType" in child && child.nodeType ? child : doc.createTextNode(String(child)),
      );
    }
  }
  return node;
}

// A status cell's words (the receipt, the caption, a pop-up's label, the fonts
// note): the cell element, its hidden state and its title stay the window's.
const paintCell = (cell: Element, value: unknown): void =>
  drawInto(cell, "clio-write:cell", ph(StatusCell, { text: value == null ? "" : String(value) }));

// The page strip draws from the props the chrome keeps (c.pageBar): the page
// view's numbers (drawPageStrip), its two buttons' words (render) and the
// mounted surface's two verbs.
const paintPageStrip = (c: ClioWriteChrome): void =>
  drawInto(c.pageStrip, "clio-write:pagebar", ph(PageStripView, { ...c.pageBar }));

// The window is built once, by this module (S11-C4: it exists before its name is registered).
function installWindow(): HTMLElement | null {
  const doc = window.document;
  const shell = window.AISystem6ApplicationShell;
  if (!doc || !shell || typeof doc.querySelector !== "function") return null;
  const existing = doc.querySelector<HTMLElement>('[data-window="clioWrite"]');
  if (existing) return existing;
  return shell.createWindow({
    windowName: "clioWrite",
    windowClass: "clio-write-window",
    labelledBy: "clio-write-title",
    // A Clio- name is an application name, the same in both languages.
    title: "ClioWrite",
    statusClass: "app-status-bar cw-status",
    statusHtml: "",
    beforePaneHtml: '<div class="cw-ruler" hidden></div>',
    paneClass: "clio-write-pane",
    paneHtml: "",
  });
}

let chrome: ClioWriteChrome | null = null;

// the window's own parts, built once

function buildChrome(win: HTMLElement): ClioWriteChrome {
  if (chrome && chrome.win === win) return chrome;
  const doc = win.ownerDocument || window.document;
  const status =
    win.querySelector<HTMLElement>(":scope > .details-bar") || win.querySelector<HTMLElement>(".cw-status");
  const ruler = win.querySelector<HTMLElement>(".cw-ruler");
  const pane = win.querySelector<HTMLElement>(".clio-write-pane") || win.querySelector<HTMLElement>(".window-pane");
  if (!status || !ruler || !pane) throw new Error("ClioWrite: window chrome incomplete");
  // Each pop-up's label cell, kept by its button (render() paints the words into it).
  const popLabels = new Map<HTMLButtonElement, HTMLSpanElement>();
  const popButton = (): HTMLButtonElement => {
    const label = h(doc, "span", { class: "system-select-label" });
    const button = h(doc, "button", { type: "button", class: "system-select-button cw-pop", "aria-haspopup": "menu" }, [
      label,
    ]);
    popLabels.set(button, label);
    return button;
  };
  // S1: the one document bar under the title — view, zoom, the margin-notes
  // rail's slot, the save state. The file's name is the title; no mode, and
  // no in-window command pop-up (every command lives in the menu bar).
  const viewBtn = popButton();
  viewBtn.classList.add("cw-view-pop");
  const zoomBtn = popButton();
  zoomBtn.classList.add("cw-zoom-pop");
  // D2's margin-notes rail (修订 · 批注 · 比较 · 字数 · 字体): its toggle mounts
  // into this named slot (features/clioworks-rail.js, built below).
  const railSlot = h(doc, "span", { class: "doc-rail-slot", dataset: { marginRailSlot: "clioWrite" }, hidden: true });
  const receiptEl = h(doc, "span", { class: "cw-receipt", role: "status", "aria-live": "polite" });
  status.replaceChildren(
    h(doc, "span", { class: "status-bar-leading cw-context" }, [viewBtn, zoomBtn]),
    h(doc, "span", { class: "status-bar-context cw-rail" }, [railSlot]),
    h(doc, "span", { class: "status-bar-trailing cw-trailing" }, [receiptEl]),
  );
  // N12: the quiet substituted-fonts note; a real button so the list it opens is keyboard-reachable.
  const fontNote = h(doc, "button", { type: "button", class: "cw-font-note", hidden: true });
  const styleBtn = popButton();
  const listBtn = popButton();
  const strip = h(doc, "div", { class: "cw-ruler-strip", role: "img" });
  ruler.replaceChildren(h(doc, "span", { class: "cw-ruler-pops" }, [styleBtn, listBtn]), strip);
  const emptyEl = h(doc, "div", { class: "cw-empty" });
  const scroller = h(doc, "div", { class: "cw-scroller window-frame-scroller", hidden: true });
  // N2b: the page view's strip — page count, the paper with its 按本机排版
  // note, the substituted-fonts note (N12), 打印… and the ⌘. close (view.tsx
  // PageStripView, drawn from pageBar below).
  // N2c: the 文稿设置 display — the file's own margins and orientation.
  const pageStrip = h(doc, "div", { class: "cw-pagebar", hidden: true });
  const pageBar: PageStripViewProps = {
    count: "",
    paper: "",
    margins: "",
    orient: "",
    fonts: "",
    fontsHidden: true,
    printLabel: "",
    closeLabel: "",
  };
  // ⑤: the status bar at the foot reports state only — pages, words, the
  // substituted fonts. What the window can and cannot edit is its Balloon Help.
  const captionText = h(doc, "span", { class: "cw-caption-text" });
  const captionEl = h(doc, "p", { class: "cw-caption", dataset: { balloonHelp: "clio_write_balloon_status" } }, [
    captionText,
    fontNote,
  ]);
  const layer = h(doc, "div", { class: "cw-layer", hidden: true });
  pane.replaceChildren(emptyEl, pageStrip, scroller, captionEl, layer);
  // D2: one 旁注栏 on the window's right, built once with the window and bound
  // to whichever document is mounted (the surface's railProvider); in front of
  // the alert layer, which stays above it by DOM order.
  const Rail = window.AISystem6ClioWorksRail as ClioWorksRailGlobal | undefined;
  const rail =
    Rail && typeof Rail.create === "function"
      ? Rail.create({
          doc,
          appId: "clioWrite",
          slot: railSlot,
          host: pane,
          before: layer,
          tabs: ["revisions", "comments", "compare", "words", "fonts"],
          onLayout: () => {
            if (active && typeof active.surface.railLayout === "function") active.surface.railLayout();
          },
        })
      : null;
  chrome = {
    win,
    doc,
    pane,
    status,
    ruler,
    strip,
    receiptEl,
    viewBtn,
    zoomBtn,
    railSlot,
    rail,
    fontNote,
    styleBtn,
    listBtn,
    emptyEl,
    scroller,
    pageStrip,
    pageBar,
    popLabels,
    captionEl,
    captionText,
    layer,
    titleEl: win.querySelector<HTMLElement>("#clio-write-title"),
  };
  paintPageStrip(chrome);
  return chrome;
}

/* -- the upstream editor, mounted once into the window's scroller -- */
// S6 (board ⑤): a phone is the desk's own device class (window-manager.js
// isNarrowViewport, the query the stylesheets repeat), never a breakpoint of ours.
const phoneNow = () => typeof deskWindow.isNarrowViewport === "function" && !!deskWindow.isNarrowViewport();

/* S6: on a phone the text reflows to the screen, but a table keeps the
     column widths the file gives it. A table wider than the flow goes into its
     own frame that scrolls sideways, with one line under it saying so, so the
     page itself never scrolls sideways and no cell is cut off. The upstream
     layout centres a wide table with a negative margin; inside the frame that
     would put its first columns out of reach, so the frame starts at column 1.
     The flowing view is rebuilt whole on every layout, so the frame is too. */

function frameWideTables(LY: QuireLayout): void {
  const flow = LY.root && LY.view === "web" ? LY.root.querySelector<HTMLElement>(".flow") : null;
  const width = flow ? parseFloat(flow.style.getPropertyValue("width")) : 0; // read only: the upstream layout's own width
  if (!flow || !(width > 0)) return;
  const doc = flow.ownerDocument;
  for (const child of Array.from(flow.children)) {
    const table = child as HTMLElement;
    if (!table.classList.contains("tbl") || !(parseFloat(table.style.getPropertyValue("width")) > width + 1)) continue;
    table.style.removeProperty("margin-left");
    table.style.removeProperty("margin-right");
    const frame = h(doc, "div", { class: "cw-table-frame" });
    flow.insertBefore(frame, table);
    frame.append(table);
    flow.insertBefore(
      h(doc, "p", { class: "cw-table-hint", contenteditable: "false", text: tr("clio_write_table_scroll_hint") }),
      frame.nextSibling,
    );
  }
}

// The rebuilt frame starts at column 1 and the upstream caret scroll moves only
// the scroller, so the frame itself follows the caret after each edit or move.

function revealCaretInFrame(LY: QuireLayout): void {
  const sel = LY.root && typeof window.getSelection === "function" ? window.getSelection() : null;
  if (!sel || !sel.rangeCount) return;
  const rawNode = sel.focusNode ? (sel.focusNode.nodeType === 3 ? sel.focusNode.parentNode : sel.focusNode) : null;
  const node = asElement(rawNode);
  const frame = node ? node.closest<HTMLElement>(".cw-table-frame") : null;
  if (!frame || !node) return;
  const range = typeof sel.getRangeAt === "function" ? sel.getRangeAt(0) : null;
  const rect = (range && range.getClientRects()[0]) || node.getBoundingClientRect();
  const box = frame.getBoundingClientRect();
  if (rect.right > box.right) frame.scrollLeft += rect.right - box.right + 24;
  else if (rect.left < box.left) frame.scrollLeft -= box.left - rect.left + 24;
}

let editor: QuireEditorBundle | null = null;

async function ensureEditor(c: ClioWriteChrome): Promise<QuireEditorBundle> {
  if (editor) return editor;
  const quire = window.ClioWorksQuireAdapter as
    | { loadEditor?(): Promise<QuireVendorL>; dragHost?: Record<string, unknown> }
    | undefined;
  if (!quire || typeof quire.loadEditor !== "function")
    throw new Error("ClioWrite: the Quire editing layer is not loaded");
  const L = await quire.loadEditor();
  if (editor) return editor;
  L.layout.mount(c.scroller);
  L.layout.view = "web"; // the document flows; no pages, no page numbers
  const ed: QuireEditorBundle = { L, E: L.ed, LY: L.layout, D: L.D, O: L.O };
  // The upstream layer asks its host for commands, messages and whether a menu or dialog is up.
  L.ui = {
    exec: (name: string) => {
      if (active) active.surface.exec(name);
    },
    toast: () => {
      if (active) active.session.refuse("PROTECTED");
    },
    dialogOpen: () => !!(chrome && !chrome.layer.hidden),
    menuOpen: () => !!(active && active.surface.menuOpen()),
    ...quire.dragHost, // ui.drag in miniature (quire-adapter.js): pin 32ff53's editor starts every press with it
    // A link's address is shown nowhere here and never opened: the document stays protected text.
    linkDialog: () => {},
  };
  L.app = L.app || {};
  ed.LY.root.dataset.editHistory = "clioWrite";
  ed.LY.root.setAttribute("aria-label", tr("clio_write_document_label"));
  // The document is the scroller's one tab stop, so a long file scrolls from the keyboard (axe
  // scrollable-region-focusable) without a second stop on the scroller itself.
  ed.LY.root.tabIndex = 0;
  ed.E.init();
  // Count the change first, then read the caret, so the selection's bookmark carries the new revision.
  // N13b: while 记录修订 is on, the revisions windoid follows each edit — a typed
  // word is a new revision, and the list is the writer's way to see it land.
  // B2: the writer's own keystrokes end the AI-字 marks they rewrite (the
  // delivery module prunes the ledger by the words still standing).
  L.bus.on("doc-changed", () => {
    if (active && active.session.adapter.document() === ed.D.doc) {
      active.session.noteExternalEdit();
      active.surface.syncCaret();
      if (typeof active.surface.refreshReview === "function") active.surface.refreshReview();
      if (typeof active.surface.refreshCompare === "function") active.surface.refreshCompare();
      const agentDelivery = window.AISystem6ClioWriteAgentDelivery as AgentDeliveryGlobal | undefined;
      if (typeof agentDelivery?.noteWriterEdit === "function") agentDelivery.noteWriterEdit(ed.D.doc);
    }
    if (phoneNow()) revealCaretInFrame(ed.LY);
  });
  L.bus.on("sel", () => {
    if (active) active.surface.syncCaret();
    if (phoneNow()) revealCaretInFrame(ed.LY);
  });
  // N10: a table's cells are the upstream editor's to edit (its own layout marks
  // the structural filler cells); only the object parts stay inert here — a
  // picture or a shape is still selected by a press, never typed into. D1: that
  // limit is marked in place (Balloon Help on the object), not left to a mode.
  L.bus.on("layout-done", () => {
    if (!ed.LY.root) return;
    ed.LY.root.querySelectorAll<HTMLElement>("img, svg, .obj").forEach((node) => {
      node.setAttribute("contenteditable", "false");
    });
    ed.LY.root.querySelectorAll<HTMLElement>(".img, .obj").forEach((node) => {
      node.dataset.balloonHelp = node.classList.contains("img") ? "clio_write_lock_picture" : "clio_write_lock_object";
    });
    if (phoneNow()) frameWideTables(ed.LY);
  });
  editor = ed;
  return ed;
}

// M1's placement rule (features/clio-chart-comments.js), shared when loaded; the same as ClioStage's.
const DOCK_HEIGHT_PX = 188;

function windoidPlacement(width: number | undefined, mainHeight?: number | undefined): string {
  const windoidGlobal = window.AISystem6Windoid as
    | { placement?(width: number | undefined, mainHeight?: number | undefined): string }
    | undefined;
  const shared = windoidGlobal?.placement;
  if (typeof shared === "function") return shared(width, mainHeight);
  const w = Number(width);
  if (!Number.isFinite(w) || w < 640) return "swap";
  if (w >= 1040) return "float-right";
  if (mainHeight === undefined || mainHeight === null) return "dock-below";
  return Number(mainHeight) >= 200 ? "dock-below" : "swap";
}

// A windoid: a small tool window with a thin title bar and a close box (styles/84-windoid.css).

function createWindoid(
  doc: Document,
  hostEl: HTMLElement,
  { title = "", className = "", onClose }: WindoidOptions,
): WindoidHandle {
  const rootEl = h(doc, "div", { class: `windoid ${className}`, role: "dialog", "aria-label": title });
  const closeBox = h(doc, "button", {
    type: "button",
    class: "windoid-close",
    "aria-label": tr("clio_comments_close"),
  });
  const titleEl = h(doc, "span", { class: "windoid-title", text: title });
  const body = h(doc, "div", { class: "windoid-body" });
  rootEl.append(h(doc, "div", { class: "windoid-titlebar" }, [closeBox, titleEl]), body);
  hostEl.append(rootEl);
  hostEl.classList.add("has-windoid");
  let closed = false;
  const place = () => {
    const width = hostEl.clientWidth || 0;
    const main = hostEl.querySelector<HTMLElement>(".cw-scroller");
    const top = main && Number.isFinite(main.offsetTop) ? Math.max(0, main.offsetTop) : 0;
    // The main area left once a docked windoid has taken its rows (the M1 rule).
    const height = hostEl.clientHeight || 0;
    const placement = windoidPlacement(width, height ? height - top - DOCK_HEIGHT_PX : undefined);
    rootEl.style.setProperty("--windoid-main-top", `${top}px`);
    rootEl.dataset.windoidPlacement = placement;
    hostEl.dataset.windoidPlacement = placement;
  };
  const handle: WindoidHandle = {
    root: rootEl,
    body,
    setTitle(text: string) {
      titleEl.textContent = text;
      rootEl.setAttribute("aria-label", text);
    },
    place,
    close() {
      if (closed) return;
      closed = true;
      rootEl.remove();
      hostEl.classList.remove("has-windoid");
      delete hostEl.dataset.windoidPlacement;
      if (typeof onClose === "function") onClose();
    },
  };
  closeBox.addEventListener("click", () => handle.close());
  rootEl.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.isComposing) {
      event.stopPropagation();
      handle.close();
    }
  });
  place();
  return handle;
}

/**
 * Draw a session into the ClioWrite window around the mounted editor.
 * Returns { exec, runCommand, runSave, syncCaret, confirmList, alertFailure, focus, menuOpen, unmount }.
 */

interface SurfaceMenuSeparator {
  separator: true;
}

interface SurfaceMenuAction {
  separator?: false | undefined;
  id: string;
  label: string;
  checked?: boolean | undefined;
  enabled?: boolean | undefined;
  reason?: string | undefined;
  shortcut?: string | undefined;
  run?: (() => void) | undefined;
}

type SurfaceMenuItem = SurfaceMenuSeparator | SurfaceMenuAction;

function mountSurface(
  c: ClioWriteChrome,
  ed: QuireEditorBundle,
  session: ClioWriteSession,
  opts: { fileName?: string; mountedName?: string; record?: ClioWriteDocumentRecord } = {},
): ClioWriteSurface {
  const { doc, scroller } = c;
  const { E, LY, D, O } = ed;

  const cleanups: Array<() => void> = [];
  function on<K extends keyof HTMLElementEventMap>(
    target: EventTarget,
    type: K,
    listener: (event: HTMLElementEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): void {
    const handler = listener as EventListener;
    target.addEventListener(type, handler, options);
    cleanups.push(() => target.removeEventListener(type, handler, options));
  }

  let openedMenu: { menu: HTMLDivElement; away: (event: PointerEvent) => void } | null = null;

  let windoid: { handle: WindoidHandle; refresh: () => void } | null = null;

  let fontsWindoid: { handle: WindoidHandle; refresh: () => void } | null = null;
  let disposed = false;
  let blockedComposition: string | false = false;
  let orphanComposition = false; // a composition whose end must not reach the editor (blur, revert)
  let lastCompositionEnd = 0;

  let pendingEnd: { data: string; blurred: boolean; timer: ReturnType<typeof setTimeout> } | null = null; // a compositionend held until the task it came in is over
  let replayingEnd = false; // the held compositionend handed on to the upstream editor

  let pendingConfirm: { dialog: Element | null; done: (choice: string) => void } | null = null; // while the first-save list is open

  let resizeObserver: ResizeObserver | null = null;

  const refreshMenus = () => {
    if (typeof deskWindow.updateMenuState === "function") {
      try {
        deskWindow.updateMenuState();
      } catch (_error) {
        /* menus redraw next time */
      }
    }
  };
  const focusDocument = () => {
    try {
      LY.root.focus({ preventScroll: true });
    } catch (_error) {
      /* not focusable yet */
    }
  };

  /* -- the document in the editor -- */
  function bindDocument(adapter: QuireAdapter): void {
    // Any adapter call binds the model's global document and this document's own history.
    if (typeof adapter.canUndo === "function") adapter.canUndo();
    D.doc = adapter.document();
    E.overtype = false;
    LY.root.contentEditable = "true";
    LY.render();
    const first = D.firstPara(D.doc.main.blocks);
    E.sel = null;
    E.objSel = null;
    if (first) E.setSel(D.pos(first, 0), null, { noScroll: true, noDom: true });
    scroller.scrollTop = 0;
  }

  // The model's document and history are shared by every docx open in the page. Before the
  // upstream editor acts on anything, make them this window's own again (another file's
  // adapter may have bound them since, e.g. while a Cancel was pending).
  let pictureHeld = false; // a press on a picture was swallowed and the caret has not moved since
  function ownDoc(): boolean {
    const mine = session.adapter.document();
    if (D.doc === mine) return true;
    try {
      if (typeof session.adapter.canUndo === "function") session.adapter.canUndo();
    } catch (_error) {
      /* bound below */
    }
    if (D.doc !== mine) D.doc = mine;
    // Positions read while another file was bound mean nothing here: read the caret afresh.
    E.sel = null;
    E.objSel = null;
    return true;
  }
  // A redraw asked for while an input method composes in the document (the
  // find windoid's replace, the review lists, an edit settled from outside)
  // waits for the composition to settle: the layout root is never rebuilt
  // under it (template §4). settleEnd and abandonComposition release it.
  let redrawHeld = false;
  function redraw(): void {
    if (disposed) return;
    if (session.composing || E.composing) {
      // A composition left stale is abandoned by composingNow, which redraws.
      if (composingNow()) redrawHeld = true;
      return;
    }
    redrawHeld = false;
    ownDoc();
    LY.render();
    E.restoreDom(true);
  }
  function releaseHeldRedraw(): void {
    if (!redrawHeld || disposed || session.composing || E.composing) return;
    redraw();
    syncCaret();
  }

  function selectionNow(): SessionCaret | null {
    ownDoc();
    if (!E.objSel) E.syncSel();
    if (!E.sel) {
      const m = E.readDom();
      if (m) E.sel = m;
    }
    if (!E.sel || D.doc !== session.adapter.document()) return null;
    const [a, b] = E.range();
    // Stable paragraph ids and offsets, so a command can put the selection back (S11-C8).
    return {
      ...describe(D, D.doc, a, b),
      anchor: { id: String(a.p.id), o: a.o },
      focus: { id: String(b.p.id), o: b.o },
    };
  }
  // Put the editor's selection back on a bookmark; false when its paragraphs are gone.
  function restoreSelection(mark: CaretMark | SessionCaret | null | undefined): boolean {
    if (!mark || !mark.anchor || !mark.focus) return false;
    ownDoc();
    const a = D.byId(D.doc, Number(mark.anchor.id));
    const b = D.byId(D.doc, Number(mark.focus.id));
    if (!a || !b || mark.anchor.o > D.plen(a) || mark.focus.o > D.plen(b)) return false;
    E.objSel = null;
    E.setSel(D.pos(a, mark.anchor.o), D.pos(b, mark.focus.o), { noScroll: true });
    return true;
  }
  const systemModalOpen = () => !!doc.body?.classList?.contains("has-system-modal");
  function syncCaret(): void {
    if (disposed || session.composing) return;
    pictureHeld = false; // the selection really moved: the press no longer stands for the picture
    session.setCaret(selectionNow());
    // D2 (Write board ④): the 字数 panel says what the selection counts while it is showing.
    if (railVisible("words")) refreshWordCount();
  }
  // End any composition without a compositionend: focus left, the element went, a revert began.
  // The DOM the input method drew is thrown away and rebuilt from the model.
  function abandonComposition(): void {
    if (pendingEnd) {
      pendingEnd.blurred = true;
      settleEnd();
    }
    const was = session.composing || E.composing || blockedComposition;
    const code = blockedComposition;
    session.composing = false;
    E.composing = false;
    blockedComposition = false;
    if (!was) return;
    orphanComposition = true;
    if (!disposed) {
      redraw();
      if (code) session.refuse(code);
    }
  }
  // Still composing in a window the writer is in. A composition left over from a window that
  // lost focus or was taken out of the page is dropped here instead of blocking the close forever.
  function composingNow(): boolean {
    if (!(session.composing || E.composing)) return false;
    const host = LY.root;
    const activeEl = doc.activeElement;
    const stale =
      !host ||
      host.isConnected === false ||
      (activeEl && activeEl !== host && !(host.contains && host.contains(activeEl)));
    if (stale) {
      abandonComposition();
      return false;
    }
    return true;
  }
  function refuseEvent(event: Event, code: string): void {
    event.preventDefault();
    event.stopImmediatePropagation();
    session.refuse(code);
  }
  // Run one input past the gate. Returns true when it was refused (and stopped).
  function gated(event: Event, kind: InputGateKind): boolean {
    ownDoc();
    E.overtype = false; // overwrite mode would delete what follows the caret, pictures included
    // The first-save list or a system dialog is open: no input reaches the document under it.
    if (session.confirming || systemModalOpen()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return true;
    }
    // N2b: the page view is read-only; editing stays in the flow view.
    if (session.view === "pages" && !hfMode) {
      refuseEvent(event, "PAGE_VIEW");
      return true;
    }
    if (hfMode) return false; // N2c: the header or footer being edited is the writer's, whole
    if (E.objSel || pictureHeld) {
      refuseEvent(event, "READ_ONLY_IMAGE");
      return true;
    }
    const caret = selectionNow();
    const verdict = gateInput(kind, caret);
    if (verdict.allow) return false;
    refuseEvent(event, verdict.code);
    return true;
  }

  /* -- pop-up menus (the M1/M2 pattern: the desk's menu panel under its button) -- */
  function closeMenu(): void {
    if (!openedMenu) return;
    const { menu, away } = openedMenu;
    openedMenu = null;
    doc.removeEventListener("pointerdown", away, true);
    releaseSlot(menu);
    menu.remove();
  }
  function openMenu(anchor: HTMLElement, items: SurfaceMenuItem[], labelKey = ""): void {
    closeMenu();
    const menu = h(doc, "div", { class: "menu-popover cw-menu", role: "menu", "aria-label": tr(labelKey) });
    // The rows are view.tsx's PopMenuItemsView; a row's choice runs here.
    const rows: PopMenuItem[] = items.map((item) =>
      item.separator
        ? { separator: true }
        : {
            id: item.id,
            label: item.label,
            checked: item.checked,
            enabled: item.enabled,
            reason: item.reason,
            shortcut: item.shortcut,
          },
    );
    const choose = (index: number) => {
      const item = items[index];
      if (!item || item.separator || item.enabled === false) return;
      closeMenu();
      if (item.run) item.run();
    };
    drawInto(menu, "clio-write:menu", ph(PopMenuItemsView, { items: rows, onChoose: choose }));
    menu.addEventListener("keydown", (event: KeyboardEvent) => {
      const buttons = [...menu.querySelectorAll<HTMLButtonElement>("button")];
      const index = buttons.indexOf(doc.activeElement as HTMLButtonElement);
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeMenu();
        anchor.focus();
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        buttons[(index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
      } else if (event.key === "Tab") closeMenu();
    });
    const away = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node && menu.contains(target)) && target !== anchor) closeMenu();
    };
    doc.body.append(menu);
    const rect = anchor.getBoundingClientRect();
    const view = doc.defaultView;
    const vw = view ? view.innerWidth : window.innerWidth;
    const vh = view ? view.innerHeight : window.innerHeight;
    menu.style.setProperty("--cw-menu-x", `${Math.max(8, Math.min(rect.left, vw - menu.offsetWidth - 8))}px`);
    menu.style.setProperty("--cw-menu-y", `${Math.max(8, Math.min(rect.bottom + 2, vh - menu.offsetHeight - 8))}px`);
    doc.addEventListener("pointerdown", away, true);
    openedMenu = { menu, away };
    if (!anchor.matches || !anchor.matches(".cw-ruler-pops button"))
      (
        menu.querySelector<HTMLButtonElement>("button:not(.is-disabled)") ||
        menu.querySelector<HTMLButtonElement>("button")
      )?.focus();
  }

  /* -- commands -- */
  async function runSave(): Promise<SessionResult> {
    if (session.composing) return { status: "blocked", code: "IME_COMPOSING" };
    const out = await session.save();
    refreshMenus();
    return out;
  }

  /* -- N2b 页面视图: read-only pages over the one model. The upstream layer
       already owns the pagination — LY.view 'preview' runs its Print-Layout
       pass (page boxes at the file's own sect sizes, headers, footers, page
       numbers) — so this window only switches to it, keeps every input out,
       and draws the strip. No cursor lives in the page view and none is
       mapped: the flow's selection is bookmarked on the way in, and a plain
       click on the text is a one-way jump back to it. -- */

  let flowCaret: CaretMark | null = null; // the flow selection's bookmark while the pages are up
  // The document bar's zoom, page view only: 'whole' (整页, the default — Write
  // board ②: the first screen is a whole page, two side by side in a wide
  // window), 'fit' (页宽) or 'actual' (100%).
  let pageZoom: PageZoomMode = "whole";
  // Two pages side by side only when they stand as large as one would: a wide
  // window, more than one page. The layer's own presets measure the scroller.
  const twoUp = () => {
    if (pageZoom !== "whole" || typeof LY.zoomFor !== "function" || !(Array.isArray(LY.pages) && LY.pages.length > 1))
      return false;
    const one = LY.zoomFor("wholePage");
    const two = LY.zoomFor("twoPages");
    return Number.isFinite(one) && Number.isFinite(two) && two > 0 && two >= one * 0.98;
  };
  // The page view's scale: the whole page (or two) in the scroller, the page's width fitted to it, or true size.
  const pageScale = (multi = twoUp()) => {
    if (pageZoom === "actual") return 1;
    const kind = pageZoom === "whole" ? (multi ? "twoPages" : "wholePage") : "pageWidth";
    const fit = typeof LY.zoomFor === "function" ? LY.zoomFor(kind) : 1;
    return Number.isFinite(fit) && scroller.clientWidth > 80
      ? Math.max(pageZoom === "whole" ? 0.1 : 0.25, Math.min(fit, 2))
      : 1;
  };
  // One page per row, or two (the layer's own multi-page row); off outside the page view.
  function setMulti(n: number): boolean {
    if ((LY.multi || 0) === n || typeof LY.setMultiPage !== "function") return false;
    LY.setMultiPage(n);
    return true;
  }
  /** Fit the pages to the scroller at the current zoom; true when it changed anything. */
  function applyPageFit(): boolean {
    const multi = twoUp() ? 2 : 0;
    const next = pageScale(!!multi);
    let changed = setMulti(multi);
    if (Math.abs(next - LY.zoom) > 0.001) {
      LY.zoom = next;
      changed = true;
    }
    if (changed) LY.render();
    return changed;
  }
  function setPageZoom(next: PageZoomMode): void {
    if (next === pageZoom || session.view !== "pages" || disposed) return;
    pageZoom = next;
    if (!applyPageFit()) LY.render();
    scroller.scrollTop = 0;
    render();
  }

  let printCleanup: (() => void) | null = null; // the afterprint listener, while a print is out
  function drawPageStrip(): void {
    if (!c.pageStrip) return;
    const bar = c.pageBar;
    bar.count = tr("clio_write_pages_count", Array.isArray(LY.pages) ? LY.pages.length : 0);
    const geo = session.pageGeometry();
    bar.paper = geo.paper
      ? tr("clio_write_pages_paper_local", geo.paper)
      : tr("clio_write_pages_size_local", geo.widthCm, geo.heightCm);
    // N2c: the 文稿设置 display — the file's own margins and orientation.
    bar.margins = tr(
      "clio_write_pages_margins",
      geo.margins.top,
      geo.margins.bottom,
      geo.margins.left,
      geo.margins.right,
    );
    bar.marginsTitle = bar.margins;
    bar.orient = tr(geo.landscape ? "clio_write_pages_orient_landscape" : "clio_write_pages_orient_portrait");
    const note = fontsNoteNow();
    bar.fontsHidden = !note;
    bar.fonts = note ? note.summary : "";
    if (note) bar.fontsTitle = note.summary;
    paintPageStrip(c);
  }
  /* -- N2c 页眉页脚: the page view with one story open for editing. The upstream
       layer already does the work (LY.hfEdit makes the header and footer boxes
       editable and the body inert, and its editor keeps the caret inside); this
       window only starts it, lets the editor's input through while it is open,
       and closes it (Esc, ⌘., a double click on the body, or the flow view). -- */

  let hfMode: { kind: HeaderFooterKind } | null = null; // while a header or footer is open
  function openHeaderFooter(kind: HeaderFooterKind): SessionResult {
    const id = kind === "hdr" ? "insert.header" : "insert.footer";
    const gate = session.commandState(id);
    if (!gate.enabled) {
      if (gate.reason) session.setReceipt("clio_write_receipt_refused", "blocked", [gate.reason]);
      return { status: "blocked", ...(gate.reason !== undefined ? { reason: gate.reason } : {}) };
    }
    if (session.composing || composingNow()) return { status: "blocked", code: "IME_COMPOSING" };
    ownDoc();
    session.adapter.ensureHeaderFooter?.(kind, "default");
    if (session.view !== "pages") setDocView("pages");
    if (session.view !== "pages" || disposed) return { status: "blocked" };
    hfMode = { kind };
    LY.hfEdit = { page: 0 };
    E.readOnly = false;
    LY.render();
    const story = session.adapter.headerFooter?.(kind, "default");
    const firstParaId = story?.paragraphs[0]?.id;
    const first = firstParaId != null ? D.byId(D.doc, Number(firstParaId)) : null;
    if (first) E.setSel(D.pos(first, 0), null, { noScroll: true });
    render();
    refreshMenus();
    return { status: "ok" };
  }
  function closeHeaderFooter(): void {
    if (!hfMode || disposed) return;
    hfMode = null;
    LY.hfEdit = null;
    E.sel = null;
    E.readOnly = true;
    LY.render();
    drawPageStrip();
    render();
    refreshMenus();
  }
  function insertPageNumber(): SessionResult | AdapterCommandResult {
    const gate = session.commandState("insert.page-number");
    if (!gate.enabled) {
      if (gate.reason) session.setReceipt("clio_write_receipt_refused", "blocked", [gate.reason]);
      return { status: "blocked", ...(gate.reason !== undefined ? { reason: gate.reason } : {}) };
    }
    ownDoc();
    const done = session.adapter.insertHeaderFooterField?.("ftr", "default", "PAGE");
    if (done && done.status === "blocked") return done;
    session.adapter.syncExternal?.();
    return openHeaderFooter("ftr");
  }
  function applyView(): void {
    if (disposed) return;
    ownDoc();
    if (hfMode) {
      hfMode = null;
      LY.hfEdit = null;
    }
    if (session.view === "pages") {
      const mark = selectionNow();
      if (mark?.anchor && mark.focus) flowCaret = { anchor: mark.anchor, focus: mark.focus };
      LY.zoom = pageScale();
      LY.view = "preview";
      LY.root.contentEditable = "false";
      LY.root.setAttribute("contenteditable", "false");
      E.sel = null;
      E.objSel = null;
      E.readOnly = true;
      LY.render();
      drawPageStrip();
      focusDocument();
      fitPagesToScroller();
    } else {
      setMulti(0);
      LY.view = "web";
      LY.zoom = 1;
      E.readOnly = false;
      LY.root.contentEditable = "true";
      LY.root.setAttribute("contenteditable", "true");
      LY.render();
      // The bookmark goes back where it was; if its paragraphs are gone, the top.
      if (!restoreSelection(flowCaret)) {
        const first = D.firstPara(D.doc.main.blocks);
        if (first) E.setSel(D.pos(first, 0), null, { noScroll: true, noDom: true });
      }
      flowCaret = null;
      syncCaret();
      focusDocument();
    }
    render();
  }
  function setDocView(view: DocViewMode, forPrint?: boolean): void {
    if (session.composing || composingNow()) return;
    if (session.view === view) return;
    // S6: a phone keeps the flow; only printing still lays out the paper.
    if (view === "pages" && !forPrint && session.phone) {
      session.refuse("PHONE_FLOW");
      return;
    }
    session.setView(view);
    applyView();
    refreshMenus();
  }
  /* The page view's first screen: applyView can run while the window is still
       laying out — clientWidth answers 0, zoomFor fits nothing, and the writer
       meets a gray screen instead of a page. Compute the fit again once the
       scroller has its real size (a few frames cap the wait) and open at the
       top of page 1. */
  // S3: the same after-layout fit decides 整页's one or two pages, now that the
  // first pass has counted them, and runs again when the rail or the window
  // changes the scroller's width (keepScroll: the writer stays where they were).
  function fitPagesToScroller(tries = 0, keepScroll = false): void {
    if (disposed || session.view !== "pages") return;
    if (!(scroller.clientWidth > 80) && tries < 10) {
      requestAnimationFrame(() => fitPagesToScroller(tries + 1, keepScroll));
      return;
    }
    applyPageFit();
    if (!keepScroll) scroller.scrollTop = 0;
  }
  /* -- 打印 / 导出为 PDF (N2b): one road. The page view is laid out on its
       paper, only that paper is sent to the printer (styles/84-clio-write.css,
       body.is-cw-printing), and the browser's own dialog does the rest —
       「存储为 PDF」 there is this version's export. No second renderer. -- */
  function endPrint(): void {
    if (printCleanup) {
      window.removeEventListener("afterprint", printCleanup);
      printCleanup = null;
    }
    doc.body?.classList?.remove("is-cw-printing");
    LY.zoom = 1;
    if (typeof LY.fitSizer === "function") LY.fitSizer();
    if (!disposed && session.view === "pages") {
      if (!applyPageFit() && typeof LY.fitSizer === "function") LY.fitSizer();
    }
  }
  function runPrint(asExport?: boolean): SessionResult {
    if (session.composing || composingNow()) return { status: "blocked", code: "IME_COMPOSING" };
    if (typeof window.print !== "function") {
      session.setReceipt("clio_write_print_none", "blocked");
      return { status: "blocked", code: "NO_PRINT" };
    }
    // S6: a phone only borrows the page view for the paper; the flow returns after.
    // Read once: the closure below must not inherit the narrowing this comparison makes.
    const viewAtStart: DocViewMode = session.view;
    const forcedOnPhone = viewAtStart !== "pages" && session.phone;
    if (session.view !== "pages") setDocView("pages", true);
    if (session.view !== "pages" || disposed) return { status: "blocked" };
    endPrint(); // a previous print's listener never lingers into this one
    doc.body.classList.add("is-cw-printing");
    setMulti(0); // one page per sheet
    LY.zoom = 1; // true size on paper
    if (typeof LY.fitSizer === "function") LY.fitSizer();
    const finish = () => {
      endPrint();
      if (forcedOnPhone && !disposed && session.view === "pages") setDocView("flow");
    };
    printCleanup = finish;
    window.addEventListener("afterprint", printCleanup);
    if (asExport) session.setReceipt("clio_write_export_pdf_note", "info");
    try {
      window.print();
    } catch (_error) {
      finish();
    }
    return { status: "ok" };
  }
  /* -- 「记录修订」 (N13b): the named toggle lives in the session; this half only
       keeps the composer safe and settles the chrome. */
  async function runTracking(): Promise<SessionResult> {
    if (session.composing || composingNow()) return { status: "blocked" };
    const out = await session.toggleTracking();
    refreshMenus();
    if (out.status === "ok") focusDocument();
    return out;
  }
  async function runRevert(): Promise<void> {
    if (!session.commandState("file.revert").enabled || composingNow()) return;
    const answer =
      typeof window.showSystemModal === "function"
        ? await window.showSystemModal(tr("clio_stage_native_revert_confirm", opts.fileName || ""), "confirm", {
            defaultAction: "cancel",
            confirmKey: "clio_stage_native_revert_button",
            danger: true,
          })
        : "cancel";
    if (answer !== "yes") return;
    abandonComposition(); // the revert replaces the model under any open composition
    await session.revert();
    refreshWindoid();
    refreshMenus();
  }
  // mark: the selection a pop-up was opened on. A command from the menu bar reads the selection now.
  function runFormat(id: string, mark?: SessionCaret | null): SessionResult | null {
    if (session.composing) return null;
    if (mark) session.setCaret(mark);
    else syncCaret();
    const before = session.caret;
    const out = session.format(id);
    refreshMenus();
    if (out.status === "ok") {
      // Verify after: the command leaves the selection where it found it.
      if (!restoreSelection(before)) E.restoreDom(true);
      syncCaret();
      focusDocument();
    }
    return out;
  }
  function travel(direction: "undo" | "redo"): boolean {
    if (session.composing) return false;
    const moved = session.editHistory[direction]();
    // Under the first-save list the list itself is the answer; otherwise say there is nothing to take back.
    if (!moved && !session.confirming && !systemModalOpen())
      session.setReceipt(direction === "undo" ? "clio_write_nothing_to_undo" : "clio_write_nothing_to_redo", "info");
    refreshMenus();
    return moved;
  }
  function runCommand(id: string, mark?: SessionCaret | null): unknown {
    if (id === "file.save") return runSave();
    if (id === "file.revert") return runRevert();
    if (id === "view.pages") return setDocView("pages");
    if (id === "view.flow") return setDocView("flow");
    if (id === "file.print") return runPrint(false);
    if (id === "file.export-pdf") return runPrint(true);
    if (id === "file.mail-merge") return openMailMerge();
    if (id === "comments.open") return openComments();
    if (id === "revisions.open") return openRevisions();
    if (id === "revisions.track") return runTracking();
    if (id === "compare.open") return openCompare();
    if (id === "word-count.open") return openWordCount();
    if (id === "find.open") return openFind(false);
    if (id === "find.next") return openFind(true);
    if (id === "insert.header") return openHeaderFooter("hdr");
    if (id === "insert.footer") return openHeaderFooter("ftr");
    if (id === "insert.page-number") return insertPageNumber();
    if (id === "insert.image") return chooseImage();
    if (id === "image.replace") return chooseReplaceImage();
    if (id.startsWith("table.")) return runTableCommand(id);
    if (id === "edit.undo") return travel("undo");
    if (id === "edit.redo") return travel("redo");
    if (id.startsWith("format.")) return runFormat(id, mark);
    return null;
  }
  // The upstream layer's own command names (L.ui.exec), mapped onto ours.

  const EXEC: Readonly<Record<string, string>> = Object.freeze({
    undo: "edit.undo",
    redo: "edit.redo",
    bold: "format.bold",
    italic: "format.italic",
    underline: "format.underline",
    save: "file.save",
  });
  function exec(name: string): void {
    const id = Object.hasOwn(EXEC, name) ? EXEC[name] : undefined;
    if (id) runCommand(id);
  }

  /* -- 插入 › 图片… (N10 门二): one named command puts {t:'img', media, w, h}
       at the caret. The picture's bytes go into the model's own media store
       (L.media, the reader's mechanism), the size comes from the pixels (pt =
       px·72/dpi, never wider than the text column), and the write-back is the
       editor's single path: E.edit → D.tx → doc-changed → adapter.syncExternal()
       — the same road typing takes, one 「插入图片」 undo step. The native file
       input stays behind the menu's Choose (core/image-attachments.js's accept). */

  let imageInput: HTMLInputElement | null = null;
  function chooseImage(): SessionResult {
    const gate = session.commandState("insert.image");
    if (!gate.enabled) {
      if (gate.reason) session.setReceipt("clio_write_receipt_refused", "blocked", [gate.reason]);
      return { status: "blocked", ...(gate.reason !== undefined ? { reason: gate.reason } : {}) };
    }
    if (session.composing || composingNow()) return { status: "blocked", code: "IME_COMPOSING" };
    if (!imageInput) {
      const input = h(doc, "input", {
        type: "file",
        accept: typeof CLIO_IMAGE_ACCEPT === "string" ? CLIO_IMAGE_ACCEPT : "image/*",
      });
      input.hidden = true;
      input.addEventListener("change", () => {
        const file = input.files?.[0];
        input.value = "";
        if (file) insertImageFile(file, "插入图片");
      });
      c.pane.append(input);
      imageInput = input;
    }
    imageInput.click();
    return { status: "ok" };
  }
  async function insertImageFile(
    file: ImageFileLike,
    label = "插入图片",
  ): Promise<SessionResult & { media?: string; w?: number; h?: number }> {
    const fail = (): SessionResult => {
      session.setReceipt("clio_write_receipt_image_failed", "error");
      refreshMenus();
      return { status: "failed", reason: "image" };
    };
    const gate = session.commandState("insert.image");
    if (!gate.enabled) {
      if (gate.reason) session.setReceipt("clio_write_receipt_refused", "blocked", [gate.reason]);
      return { status: "blocked", ...(gate.reason !== undefined ? { reason: gate.reason } : {}) };
    }
    if (session.composing || composingNow()) return { status: "blocked", code: "IME_COMPOSING" };
    const L = ed.L;

    let bytes: Uint8Array | null = null;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch (_error) {
      bytes = null;
    }
    if (!bytes || !bytes.length) return fail();
    // The bytes first, then the size: the header sniffer needs no DOM (the
    // browser-only Image fallback covers what it cannot read).
    const media = L.media.add(file, file?.name ? String(file.name) : "image");
    let size = typeof L.imageSize === "function" ? L.imageSize(bytes) : null;
    if ((!size || !size.w || !size.h) && window.Image && typeof L.loadImage === "function") {
      try {
        const img = await L.loadImage(L.media.url(media));
        size = { w: img.naturalWidth || 0, h: img.naturalHeight || 0, dpiX: 96, dpiY: 96 };
      } catch (_error) {
        size = null;
      }
    }
    if (!size || !size.w || !size.h) return fail();
    let w = (size.w * 72) / (size.dpiX || 96);
    let imgH = (size.h * 72) / (size.dpiY || 96);
    const sect = D.doc?.sect ?? {};
    const column = Math.max(72, (Number(sect.pgW) || 612) - (Number(sect.ml) || 0) - (Number(sect.mr) || 0));
    if (w > column) {
      imgH = imgH * (column / w);
      w = column;
    }
    const round = (v: number) => (typeof L.round === "function" ? L.round(v, 2) : Math.round(v * 100) / 100);
    w = round(w);
    imgH = round(imgH);
    ownDoc();
    if (!E.objSel) E.syncSel();
    if (!E.sel) {
      const m = E.readDom();
      if (m) E.sel = m;
    }
    if (!E.sel) return session.refuse("NO_CARET");
    if (!O) return fail();
    let applied = false;
    try {
      applied = E.edit(label, () => O.insertItem(E.deleteSelection(), { t: "img", media, w, h: imgH }));
    } catch (_error) {
      applied = false;
    }
    if (!applied) return fail();
    refreshMenus();
    focusDocument();
    return { status: "ok", media, w, h: imgH };
  }

  /* -- N10 补缺 换图: the selected picture's own command. The selection
       bookmark (one object run) names the picture; the new file's bytes go into
       the media store and swap in under the same item at the same position —
       one 「换图」 step on the editor's own road (E.edit → D.tx → doc-changed →
       syncExternal). 保留原尺寸: the original width and place stand; a new
       aspect ratio scales the height from that width (h = w·px 高/px 宽), the
       rule this feature ships with. Position never moves: only media (and,
       with a new ratio, h) change on the item. */

  let replaceInput: HTMLInputElement | null = null;
  function chooseReplaceImage(): SessionResult {
    const gate = session.commandState("image.replace");
    if (!gate.enabled) {
      if (gate.reason) session.setReceipt("clio_write_receipt_refused", "blocked", [gate.reason]);
      return { status: "blocked", ...(gate.reason !== undefined ? { reason: gate.reason } : {}) };
    }
    if (session.composing || composingNow()) return { status: "blocked", code: "IME_COMPOSING" };
    if (!replaceInput) {
      const input = h(doc, "input", {
        type: "file",
        accept: typeof CLIO_IMAGE_ACCEPT === "string" ? CLIO_IMAGE_ACCEPT : "image/*",
      });
      input.hidden = true;
      input.addEventListener("change", () => {
        const file = input.files?.[0];
        input.value = "";
        if (file) replaceImageFile(file);
      });
      c.pane.append(input);
      replaceInput = input;
    }
    replaceInput.click();
    return { status: "ok" };
  }
  async function replaceImageFile(
    file: ImageFileLike,
  ): Promise<SessionResult & { media?: string; w?: number; h?: number }> {
    const fail = (): SessionResult => {
      session.setReceipt("clio_write_receipt_image_failed", "error");
      refreshMenus();
      return { status: "failed", reason: "image" };
    };
    const gate = session.commandState("image.replace");
    if (!gate.enabled) {
      if (gate.reason) session.setReceipt("clio_write_receipt_refused", "blocked", [gate.reason]);
      return { status: "blocked", ...(gate.reason !== undefined ? { reason: gate.reason } : {}) };
    }
    if (session.composing || composingNow()) return { status: "blocked", code: "IME_COMPOSING" };
    const L = ed.L;

    let bytes: Uint8Array | null = null;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch (_error) {
      bytes = null;
    }
    if (!bytes || !bytes.length) return fail();
    const media = L.media.add(file, file?.name ? String(file.name) : "image");
    let size = typeof L.imageSize === "function" ? L.imageSize(bytes) : null;
    if ((!size || !size.w || !size.h) && window.Image && typeof L.loadImage === "function") {
      try {
        const img = await L.loadImage(L.media.url(media));
        size = { w: img.naturalWidth || 0, h: img.naturalHeight || 0, dpiX: 96, dpiY: 96 };
      } catch (_error) {
        size = null;
      }
    }
    if (!size || !size.w || !size.h) return fail();
    const c = session.caret;
    if (!c || (c.revision !== undefined && c.revision !== session.revision())) return session.refuse("RESELECT");
    ownDoc();
    const picked = session.selectedPicture();
    const w0 = picked && typeof picked.item.w === "number" && Number.isFinite(picked.item.w) ? picked.item.w : null;
    if (picked == null || w0 == null) return session.refuse("RESELECT");
    const round = (v: number) => (typeof L.round === "function" ? L.round(v, 2) : Math.round(v * 100) / 100);
    const h1 = round((w0 * size.h) / size.w);
    const p = D.byId(D.doc, Number(c.paragraphId));
    if (!p) return session.refuse("RESELECT");
    let applied = false;
    try {
      applied = E.edit("换图", () => {
        D.touch(p);
        let at = 0;
        let found: QuireRun | null = null;
        for (const item of p.runs) {
          const n = D.ilen(item);
          if (at === c.from && at + n === c.to && item.t === "img") {
            found = item;
            break;
          }
          at += n;
        }
        if (found) {
          found.media = media;
          found.w = w0;
          found.h = h1;
        }
        return { a: D.pos(p, c.from), f: D.pos(p, c.to) };
      });
    } catch (_error) {
      applied = false;
    }
    if (!applied) return fail();
    refreshMenus();
    focusDocument();
    return { status: "ok", media, w: w0, h: h1 };
  }

  /* -- N10 第二阶段: one table-structure command from the 表格 menu. The
       session's own step names it; the upstream editor's doc-changed handler
       has re-laid the table out, so this only parks the caret where the step
       says it lands and re-reads the bookmark. */
  function runTableCommand(id: string): SessionResult | null {
    if (session.composing) return null;
    syncCaret();
    const out = session.tableCommand(id);
    refreshMenus();
    if (out.status === "ok" && out.select) {
      ownDoc();
      const p = D.byId(D.doc, Number(out.select.paragraphId));
      if (p && out.select.offset <= D.plen(p)) {
        E.objSel = null;
        E.setSel(D.pos(p, out.select.offset), D.pos(p, out.select.offset), { noScroll: true });
      }
    }
    syncCaret();
    focusDocument();
    return out;
  }

  /* -- comments (⌘M): read, add, reply, resolve — the 旁注栏's 批注 panel (D2),
       a floating windoid only where the rail module is absent -- */
  function openComments(): void {
    if (!session.commentsAvailable()) return;
    if (session.view === "pages") {
      session.refuse("PAGE_VIEW");
      return;
    } // N2b: the keys arrive here without the menu's gate
    syncCaret();
    focusPanel = true;
    if (c.rail) {
      c.rail.show("comments");
      return;
    }
    showComments();
  }
  function showComments(): void {
    const focusNow = focusPanel;
    focusPanel = false;
    if (!session.commentsAvailable()) {
      railUnavailable("comments");
      return;
    }
    if (windoid) {
      windoid.refresh();
      if (focusNow) windoid.handle.body.querySelector<HTMLTextAreaElement>("textarea")?.focus();
      return;
    }
    let draft = "";
    let replyingTo: string | number | null = null;
    let note = "";
    const onClose = () => {
      if (windoid && windoid.handle === handle) windoid = null;
    };
    const handle = c.rail
      ? c.rail.panel("comments", { title: tr("clio_comments_title"), className: "cw-comments-panel", onClose })
      : createWindoid(doc, c.pane, { title: tr("clio_comments_title"), className: "cw-comments-windoid", onClose });
    if (!handle) return;
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text: string) =>
      h(doc, tag, { class: className, text });
    function write(action: () => AdapterCommandResult | SessionResult | undefined): void {
      let out: AdapterCommandResult | SessionResult | undefined;
      if (session.confirming || systemModalOpen())
        out = { status: "blocked", code: session.confirming ? "CONFIRM_OPEN" : "DIALOG_OPEN" };
      else
        try {
          out = action();
        } catch (error) {
          out = { status: "failed", message: errorMessage(error) };
        }
      if (isBlocked(out))
        note = tr("clio_comments_failed", tr(refusalKey(out.code)) || String(out.message || out.code || ""));
      else {
        note = "";
        draft = "";
        replyingTo = null;
        session.noteExternalEdit();
      }
      refreshMenus();
      draw();
    }
    function composer(
      placeholder: string,
      submitLabel: string,
      onSubmit: (text: string) => void,
      onCancel?: () => void,
    ): HTMLDivElement {
      const field = h(doc, "textarea", { class: "windoid-input", rows: "2", placeholder, "aria-label": placeholder });
      field.value = draft;
      const send = h(doc, "button", { type: "button", class: "btn default", text: submitLabel });
      send.disabled = !draft.trim();
      field.addEventListener("input", () => {
        draft = field.value;
        send.disabled = !draft.trim();
      });
      const submit = () => {
        if (!send.disabled) onSubmit(draft.trim());
      };
      field.addEventListener("keydown", (event: KeyboardEvent) => {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          event.stopPropagation();
          submit();
        }
      });
      send.addEventListener("click", submit);
      const row = h(doc, "div", { class: "windoid-actions" }, [send]);
      if (onCancel) {
        const cancel = h(doc, "button", { type: "button", class: "btn", text: tr("clio_comments_cancel") });
        cancel.addEventListener("click", onCancel);
        row.append(cancel);
      }
      return h(doc, "div", { class: "windoid-composer" }, [field, row]);
    }
    function draw(): void {
      if (!handle) return; // the panel was refused (no rail and no windoid): draw() never runs without it
      const adapter = session.adapter;
      handle.body.textContent = "";

      let list: ClioWriteComment[] = [];
      try {
        list = adapter.comments?.() || [];
      } catch (error) {
        note = tr("clio_comments_failed", errorMessage(error));
      }
      handle.setTitle(list.length ? tr("clio_comments_title_count", list.length) : tr("clio_comments_title"));
      const caret = session.caret; // the bookmark a new comment is anchored to (checked again on submit)
      if (replyingTo == null) {
        let placeholder = tr("clio_write_comment_pick");
        if (caret && !caret.table && !caret.other) {
          const p = session.paragraph(caret.paragraphId);
          const quote = p && !caret.collapsed && caret.paragraphs === 1 ? p.text.slice(caret.from, caret.to) : "";
          placeholder = quote
            ? tr("clio_write_comment_on_range", quote.length > 16 ? `${quote.slice(0, 16)}…` : quote)
            : tr("clio_write_comment_on_paragraph");
        }
        handle.body.append(
          composer(placeholder, tr("clio_comments_add"), (text) => write(() => session.addComment(text, caret))),
        );
      }
      if (note) {
        const alert = el("p", "windoid-note", note);
        alert.setAttribute("role", "alert");
        handle.body.append(alert);
      }
      if (!list.length) handle.body.append(el("p", "windoid-empty", tr("clio_write_comments_empty")));
      const ul = h(doc, "ul", { class: "windoid-threads" });
      for (const { item, replies } of groupComments(list)) {
        const box = h(doc, "li", { class: "windoid-thread", dataset: { commentId: String(item.id) } });
        for (const entry of [item, ...replies]) {
          const head = h(doc, "div", { class: "windoid-comment-head" }, [
            el("span", "windoid-author", entry.author || tr("clio_comments_author_unknown")),
          ]);
          if (entry === item)
            head.append(
              el(
                "span",
                "windoid-anchor",
                entry.anchor?.quote ? `「${entry.anchor.quote}」` : tr("clio_comments_orphans"),
              ),
            );
          if (entry.date) head.append(el("span", "windoid-date", String(entry.date).slice(0, 10)));
          if (entry === item && entry.done) head.append(el("span", "windoid-done", tr("clio_comments_done")));
          box.append(
            h(doc, "div", { class: `windoid-comment${entry === item ? "" : " is-reply"}` }, [
              head,
              el("div", "windoid-text", entry.text || ""),
            ]),
          );
        }
        if (replyingTo === item.id) {
          box.append(
            composer(
              tr("clio_comments_reply_placeholder"),
              tr("clio_comments_reply_send"),
              (text) =>
                write(() =>
                  adapter.replyComment?.(item.id, {
                    author: tr("clio_comments_author_default"),
                    text,
                    date: new Date().toISOString(),
                  }),
                ),
              () => {
                replyingTo = null;
                draft = "";
                draw();
              },
            ),
          );
        } else {
          const actions = h(doc, "div", { class: "windoid-actions" });
          if (typeof adapter.replyComment === "function") {
            const reply = h(doc, "button", {
              type: "button",
              class: "btn windoid-reply",
              text: tr("clio_comments_reply"),
            });
            reply.addEventListener("click", () => {
              replyingTo = item.id;
              draft = "";
              draw();
            });
            actions.append(reply);
          }
          if (typeof adapter.setCommentDone === "function") {
            const done = h(doc, "button", {
              type: "button",
              class: "btn",
              text: tr(item.done ? "clio_write_comment_reopen" : "clio_write_comment_resolve"),
            });
            done.addEventListener("click", () => write(() => adapter.setCommentDone?.(item.id, !item.done)));
            actions.append(done);
          }
          if (actions.childNodes.length) box.append(actions);
        }
        ul.append(box);
      }
      if (list.length) handle.body.append(ul);
      if (list.some((item) => item.parentId == null && !item.anchor))
        handle.body.append(el("p", "windoid-hint", tr("clio_write_comments_orphans_hint")));
      handle.place();
    }
    windoid = {
      handle,
      refresh: () => {
        replyingTo = null;
        note = "";
        draw();
      },
    };
    draw();
    if (focusNow) handle.body.querySelector<HTMLTextAreaElement>("textarea")?.focus();
  }
  function refreshWindoid(): void {
    if (windoid) windoid.refresh();
  }

  /* -- D2: the 旁注栏 follows this document. The rail (built with the window,
       features/clioworks-rail.js) asks this surface to draw a tab and to count
       what is pending; the tabs' contents are the same lists the windoids drew. -- */
  let focusPanel = false; // a menu row or key asked for the panel: give it the focus
  function railUnavailable(id: string): void {
    if (!c.rail) return;
    const handle = c.rail.panel(id, {});
    if (!handle) return;
    handle.body.textContent = "";
    handle.body.append(h(doc, "p", { class: "windoid-empty", text: tr("clioworks_rail_unavailable") }));
  }
  function railVisible(id: string): boolean {
    return !!(c.rail && c.rail.isOpen() && c.rail.current() === id);
  }
  function showRail(id: string): unknown {
    if (disposed) return;
    if (id === "comments") return showComments();
    if (id === "revisions")
      return withReview("AISystem6ClioWriteReview", "revisions", () => session.revisionsAvailable());
    if (id === "compare") return withReview("AISystem6ClioWriteCompare", "compare", () => session.revisionsAvailable());
    if (id === "words")
      return withReview("AISystem6ClioWriteWordCount", "words", () => fn(session.adapter, "paragraphs"));
    if (id === "fonts") return showFonts();
    return null;
  }
  type ReviewApiKey = "AISystem6ClioWriteReview" | "AISystem6ClioWriteCompare" | "AISystem6ClioWriteWordCount";
  function getReviewApi(apiName: ReviewApiKey): ClioWriteReviewPanelApi | undefined {
    switch (apiName) {
      case "AISystem6ClioWriteReview":
        return window.AISystem6ClioWriteReview as ClioWriteReviewPanelApi | undefined;
      case "AISystem6ClioWriteCompare":
        return window.AISystem6ClioWriteCompare as ClioWriteReviewPanelApi | undefined;
      case "AISystem6ClioWriteWordCount":
        return window.AISystem6ClioWriteWordCount as ClioWriteReviewPanelApi | undefined;
    }
  }
  // The review side path's three lists ride one lazy loader; each opens on this document's handover.
  function withReview(apiName: ReviewApiKey, id: string, available: () => boolean): void {
    if (!available()) {
      railUnavailable(id);
      return;
    }
    if (id === "words") syncCaret();
    const api = getReviewApi(apiName);
    if (api && typeof api.open === "function") {
      api.open(reviewContext());
      return;
    }
    const ensure = window.AISystem6EnsureClioWriteReviewModule as (() => Promise<unknown>) | undefined;
    if (typeof ensure !== "function") return;
    ensure()
      .then(() => {
        if (disposed) return;
        const loaded = getReviewApi(apiName);
        if (loaded && typeof loaded.open === "function") loaded.open(reviewContext());
        if (c.rail) c.rail.update();
      })
      .catch((error: unknown) => console.warn("ClioWrite: review module", error));
  }
  function railCount(id: string): number {
    const adapter = session.adapter;
    if (id === "revisions") {
      const review = window.AISystem6ClioWriteReview as ClioWriteReviewPanelApi | undefined;
      return review && typeof review.count === "function" && session.revisionsAvailable() ? review.count(adapter) : 0;
    }
    if (id === "comments") {
      if (!session.commentsAvailable()) return 0;
      try {
        return (adapter.comments?.() || []).filter((item) => item.parentId == null && !item.done).length;
      } catch (_error) {
        return 0;
      }
    }
    if (id === "fonts") {
      const note = fontsNoteNow();
      return note ? note.count : 0;
    }
    return 0;
  }
  function updateRail(): void {
    if (c.rail && !disposed) c.rail.update();
  }
  const railProvider: ClioWorksRailProvider = {
    show: showRail,
    count: railCount,
    name: () => opts.fileName || "",
  };
  // The rail opened or folded: the scroller changed width. The flow follows
  // through the resize observer; the page view fits its pages again.
  function railLayout(): void {
    if (!disposed && session.view === "pages") fitPagesToScroller(0, true);
  }

  /* -- revisions windoid (N13a): the list itself lives in the lazy review module
       (features/clio-write-review.js, config.js ensureClioWriteReviewModule); this
       window only opens it and hands over the surface calls the list needs. -- */
  function reviewContext(): ReviewContext {
    // D2: the rail panels read in either view; acting on the document (a jump,
    // an accept, an adopted compare row) goes back to the flowing view first —
    // the same one-way road a click on the page view's text takes.
    const toFlow = () => {
      if (session.view === "pages") {
        setDocView("flow");
        return true;
      }
      return false;
    };
    // The rail this context hands over, read once: the panel closure keeps it.
    const rail = c.rail;
    return {
      session,
      doc,
      pane: c.pane,
      redraw: () => {
        if (!toFlow()) redraw();
      },
      syncCaret,
      // Put the document selection on one revision (上一处/下一处 and row taps).
      selectRange: (paragraphId: string | number, from: number, to: number) => {
        toFlow();
        return restoreSelection({
          anchor: { id: String(paragraphId), o: from },
          focus: { id: String(paragraphId), o: to },
        });
      },
      afterHistory,
      focus: focusDocument,
      // The 旁注栏 panel this list draws into (absent: a floating windoid).
      panel: rail ? (id: string, options?: ClioWorksRailPanelOptions) => rail.panel(id, options) : undefined,
      pageOf,
    };
  }
  // Which page a paragraph sits on, as the page view last laid it out. The flow
  // has no pages; an edit since that layout forgets the answer rather than guess.

  let pageIndex: Map<string, number> | null = null; // Map paragraph id → page number, from the last page layout
  function pageOf(paragraphId: string | number): number {
    if (session.view === "pages" && !pageIndex) pageIndex = readPageIndex();
    return pageIndex ? pageIndex.get(String(paragraphId)) || 0 : 0;
  }
  function readPageIndex(): Map<string, number> | null {
    const pages = Array.isArray(LY.pages) ? LY.pages : [];
    if (!pages.length) return null;
    const map = new Map<string, number>();
    pages.forEach((page, index) => {
      if (!page || !page.el || typeof page.el.querySelectorAll !== "function") return;
      for (const node of page.el.querySelectorAll<HTMLElement>(".p[data-pid]")) {
        const id = String(node.dataset.pid);
        if (!map.has(id)) map.set(id, index + 1);
      }
    });
    return map;
  }
  function openRevisions(): void {
    if (!session.revisionsAvailable()) return;
    if (session.view === "pages") {
      session.refuse("PAGE_VIEW");
      return;
    } // N2b
    syncCaret();
    if (c.rail) {
      c.rail.show("revisions");
      return;
    } // D2: the 旁注栏's 修订 tab
    const api = window.AISystem6ClioWriteReview as ClioWriteReviewPanelApi | undefined;
    if (api && typeof api.open === "function") {
      api.open(reviewContext());
      return;
    }
    const ensure = window.AISystem6EnsureClioWriteReviewModule as (() => Promise<unknown>) | undefined;
    if (typeof ensure !== "function") return;
    ensure()
      .then(() => {
        const review = window.AISystem6ClioWriteReview as ClioWriteReviewPanelApi | undefined;
        if (review && typeof review.open === "function") review.open(reviewContext());
      })
      .catch((error: unknown) => console.warn("ClioWrite: review module", error));
  }
  function refreshReview(): void {
    pageIndex = null; // an edit moved the text: the last page layout no longer answers
    const review = window.AISystem6ClioWriteReview as ClioWriteReviewPanelApi | undefined;
    if (review && typeof review.refresh === "function") review.refresh();
    // The 字数 panel counts the edit too while it is the one showing (D2).
    if (railVisible("words")) refreshWordCount();
    updateRail();
  }
  function closeReview(): void {
    const review = window.AISystem6ClioWriteReview as ClioWriteReviewPanelApi | undefined;
    if (review && typeof review.close === "function") review.close();
  }
  function closeCompare(): void {
    const compare = window.AISystem6ClioWriteCompare as ClioWriteReviewPanelApi | undefined;
    if (compare && typeof compare.close === "function") compare.close();
  }
  /* -- 比较→修订 windoid (GenOffice compare): the engine and the windoid live
       in the lazy compare module (features/clio-write-compare.js, riding the
       review loader with the word-diff core); this window opens it with the same
       surface calls the revisions windoid takes. -- */
  function openCompare(): void {
    if (!session.revisionsAvailable()) return;
    if (session.view === "pages") {
      session.refuse("PAGE_VIEW");
      return;
    } // N2b: adopting writes marks
    if (c.rail) {
      c.rail.show("compare");
      return;
    } // D2: the 旁注栏's 比较 tab
    const api = window.AISystem6ClioWriteCompare as ClioWriteReviewPanelApi | undefined;
    if (api && typeof api.open === "function") {
      api.open(reviewContext());
      return;
    }
    const ensure = window.AISystem6EnsureClioWriteReviewModule as (() => Promise<unknown>) | undefined;
    if (typeof ensure !== "function") return;
    ensure()
      .then(() => {
        const compare = window.AISystem6ClioWriteCompare as ClioWriteReviewPanelApi | undefined;
        if (compare && typeof compare.open === "function") compare.open(reviewContext());
      })
      .catch((error: unknown) => console.warn("ClioWrite: compare module", error));
  }
  function refreshCompare(): void {
    const compare = window.AISystem6ClioWriteCompare as ClioWriteReviewPanelApi | undefined;
    if (compare && typeof compare.refresh === "function") compare.refresh();
  }
  // 字数统计 windoid (N15b): on a document rebind it must say the new
  // document's numbers, not keep the old ones; closed, the refresh is a no-op.
  function refreshWordCount(): void {
    const counter = window.AISystem6ClioWriteWordCount as ClioWriteReviewPanelApi | undefined;
    if (counter && typeof counter.refresh === "function") counter.refresh(reviewContext());
  }
  // 字数统计… (N15b): the counting lives in the lazy module
  // (features/clio-write-word-count.js, riding the same config.js loader as
  // the review side path); this window only opens it and hands over the
  // same surface calls the revisions windoid takes.
  function openWordCount(): void {
    syncCaret();
    if (c.rail) {
      c.rail.show("words");
      return;
    } // D2: the 旁注栏's 字数 tab
    const api = window.AISystem6ClioWriteWordCount as ClioWriteReviewPanelApi | undefined;
    if (api && typeof api.open === "function") {
      api.open(reviewContext());
      return;
    }
    const ensure = window.AISystem6EnsureClioWriteReviewModule as (() => Promise<unknown>) | undefined;
    if (typeof ensure !== "function") return;
    ensure()
      .then(() => {
        const counter = window.AISystem6ClioWriteWordCount as ClioWriteReviewPanelApi | undefined;
        if (counter && typeof counter.open === "function") counter.open(reviewContext());
      })
      .catch((error: unknown) => console.warn("ClioWrite: word count module", error));
  }

  /* -- the shared 查找 / 替换 windoid (N3): the window itself lives in the lazy
       find module (features/clioworks-find.js, config.js
       ensureClioWorksFindModule); this surface only hands over what the windoid
       needs — the live adapter, this document's selection, a way to put the
       selection on one match, and the repaint + dirty path of a hand edit. -- */
  function findContext(): FindContext {
    return {
      appId: "clioWrite",
      kind: "docx",
      name: opts.fileName,
      adapter: session.adapter,
      doc,
      pane: c.pane,
      commitPending: () => true,
      // 选中文字's box: one body paragraph's range, or nothing — a caret, a
      // multi-paragraph selection, a table or an object searches the whole
      // document, the way MacWrite II did.
      selection: () => {
        syncCaret();
        const m = session.caret;
        return m && !m.collapsed && !m.table && !m.other && m.paragraphs === 1
          ? { paragraphId: m.paragraphId, from: m.from, to: m.to }
          : null;
      },
      // Put the document selection on a body-paragraph match (scroll to and
      // highlight the range); the read-only table, the notes and the comments
      // have nowhere to put a caret, so they are counted but not shown.
      select(match: FindMatch | null | undefined) {
        const loc = match?.locator;
        if (
          !loc ||
          match?.readOnly ||
          loc.story !== "main" ||
          (Array.isArray(loc.path) && loc.path.length > 1) ||
          loc.paragraphId == null
        )
          return false;
        return restoreSelection({
          anchor: { id: String(loc.paragraphId), o: loc.from },
          focus: { id: String(loc.paragraphId), o: loc.to },
        });
      },
      // After a replace the engine's own transaction already reached the
      // adapter; this is the chrome half: repaint the document, count the
      // edit once, re-read the selection, refresh the windoids and menus.
      afterEdit() {
        redraw();
        session.noteExternalEdit();
        syncCaret();
        afterHistory();
      },
    };
  }
  function openFind(next: boolean): void {
    if (session.view === "pages") {
      session.refuse("PAGE_VIEW");
      return;
    } // N2b: its matches would put a caret in the pages
    const ctx = findContext();
    const api = window.AISystem6ClioWorksFind as ClioWorksFindGlobal | undefined;
    if (api && typeof api.open === "function") {
      if (next && typeof api.next === "function") api.next(ctx);
      else api.open(ctx);
      return;
    }
    const ensure = window.AISystem6EnsureClioWorksFindModule as (() => Promise<unknown>) | undefined;
    if (typeof ensure !== "function") return;
    ensure()
      .then(() => {
        const found = window.AISystem6ClioWorksFind as ClioWorksFindGlobal | undefined;
        if (!found || typeof found.open !== "function") return;
        if (next && typeof found.next === "function") found.next(ctx);
        else found.open(ctx);
      })
      .catch((error: unknown) => console.warn("ClioWrite: find module", error));
  }
  function closeFind(): void {
    const found = window.AISystem6ClioWorksFind as ClioWorksFindGlobal | undefined;
    if (found && typeof found.close === "function") found.close();
  }
  /* -- 邮件合并 (features/clioworks-mailmerge.js, config.js's loader): this
       surface hands the lazy dialog the live document — the template is READ
       through the adapter's blocks, a clicked column name is INSERTED at the
       caret through the editor's own single path (E.edit → D.tx, one named
       undo step), and nothing the merge writes back ever reaches the model:
       its output is files and paper, not manuscript edits. -- */
  function insertMergeField(text: string): SessionResult {
    ownDoc();
    if (E.objSel) {
      session.refuse("READ_ONLY_IMAGE");
      return { status: "blocked" };
    }
    if (session.view === "pages") {
      session.refuse("PAGE_VIEW");
      return { status: "blocked" };
    }
    syncCaret();
    const caret = session.caret;
    if (!caret || caret.other || caret.table) {
      session.setReceipt("clioworks_mail_merge_need_caret", "blocked");
      return { status: "blocked" };
    }
    const verdict = session.gate("text", caret);
    if (!verdict.allow) return { status: "blocked" };
    const applied = E.insertTextAt(String(text || ""), "插入邮件合并占位符");
    if (!applied) return { status: "failed" };
    session.noteExternalEdit();
    syncCaret();
    refreshMenus();
    focusDocument();
    return { status: "ok" };
  }
  function mailMergeContext(): MailMergeContext {
    return {
      appId: "clioWrite",
      name: () => opts.fileName || active?.mountedName || "",
      blocks: () => (typeof session.adapter.blocks === "function" ? session.adapter.blocks() : []),
      pageGeometry: () => session.pageGeometry(),
      language: () => (typeof window.currentLanguage !== "undefined" && window.currentLanguage === "zh" ? "zh" : "en"),
      insert: insertMergeField,
    };
  }
  function openMailMerge(): SessionResult {
    if (session.composing || composingNow()) return { status: "blocked" };
    const ctx = mailMergeContext();
    const api = window.AISystem6ClioworksMailMerge as ClioWorksMailMergeGlobal | undefined;
    if (api && typeof api.open === "function") {
      api.open(ctx);
      return { status: "ok" };
    }
    const ensure = window.AISystem6EnsureClioworksMailMerge as (() => Promise<unknown>) | undefined;
    if (typeof ensure !== "function") return { status: "failed" };
    ensure()
      .then(() => {
        (window.AISystem6ClioworksMailMerge as ClioWorksMailMergeGlobal | undefined)?.open?.(ctx);
      })
      .catch((error: unknown) => console.warn("ClioWrite: mail merge module", error));
    return { status: "ok" };
  }
  /* -- substituted fonts (N12): the display words live in the lazy
       clio-write-fonts.js, which rides this window's loader; this window only
       shows the note and the list windoid. The named fonts cannot change
       through this window's own commands (no font picker; pastes insert plain
       text), so the note is read once per mounted document and again on a
       rebind; the windoid re-reads the live model when it opens. -- */
  function fontsNoteNow(): FontsNote | null {
    const fonts = window.AISystem6ClioWriteFonts;
    if (!fonts || typeof fonts.substitutions !== "function" || typeof fonts.note !== "function") return null;
    return fonts.note(fonts.substitutions(session.adapter.document(), null));
  }
  function mountFonts(): void {
    if (!c.fontNote) return;
    const note = fontsNoteNow();
    c.fontNote.hidden = !note;
    if (!note) {
      paintCell(c.fontNote, "");
      c.fontNote.title = "";
      return;
    }
    paintCell(c.fontNote, tr("clio_write_fonts_note", note.count));
    c.fontNote.title = note.summary;
  }
  // The list both the panel and the windoid show (view.tsx FontsListView).
  const fontsList = (note: FontsNote) =>
    ph(FontsListView, { summary: note.summary, rows: note.rows.map((row) => String(row.text ?? "")) });
  // D2: the 旁注栏's 字体 panel — the same rows the windoid listed, for this document.
  function showFonts(): void {
    if (!c.rail) return;
    const handle = c.rail.panel("fonts", { title: tr("clio_write_fonts_title"), className: "cw-fonts-panel" });
    if (!handle) return;
    const note = fontsNoteNow();
    drawInto(
      handle.body,
      "clio-write:fonts",
      note ? fontsList(note) : ph(PanelEmptyView, { text: tr("clio_write_fonts_none") }),
    );
  }
  function openFontsWindoid(): void {
    // A second click closes it again, the way a menu does.
    if (fontsWindoid) {
      fontsWindoid.handle.close();
      fontsWindoid = null;
      return;
    }
    const note = fontsNoteNow();
    if (!note) return;
    const handle = createWindoid(doc, c.pane, {
      title: tr("clio_write_fonts_title"),
      className: "cw-fonts-windoid",
      onClose: () => {
        releaseSlot(handle.body);
        if (fontsWindoid && fontsWindoid.handle === handle) fontsWindoid = null;
      },
    });
    drawInto(handle.body, "clio-write:fonts", fontsList(note));
    handle.place();
    fontsWindoid = { handle, refresh: openFontsWindoid };
  }
  on(c.fontNote, "click", () => {
    syncCaret();
    if (c.rail) c.rail.show("fonts");
    else openFontsWindoid();
  });
  // Undo/redo and every outside-the-editor edit land here: both windoids read the model again.
  function afterHistory(): void {
    refreshWindoid();
    refreshReview();
    refreshCompare();
    refreshMenus();
  }

  /* -- first-save list and failure alert -- */
  // The codec's kinds (quire-adapter lossKind) in the writer's words; its own detail is English.

  const LOSS_KINDS: Readonly<Record<string, string>> = Object.freeze({
    object: "clio_write_lost_kind_object",
    range: "clio_write_lost_kind_range",
    part: "clio_write_lost_kind_part",
    signature: "clio_write_lost_kind_signature",
    formatting: "clio_write_lost_kind_formatting",
    content: "clio_write_lost_kind_content",
  });

  const LOSS_SUBJECTS: Readonly<Record<string, (item: LossItem) => string>> = Object.freeze({
    "table-widths": () => tr("clio_write_loss_table_widths"),
    bookmark: () => tr("clio_write_loss_bookmark"),
    bookmarks: (item: LossItem) => tr("clio_write_loss_bookmarks", Number(item.count) || 0),
  });

  const PART_PLACES: Readonly<Record<string, string>> = Object.freeze({
    header: "clio_write_loss_at_header",
    footer: "clio_write_loss_at_footer",
    footnotes: "clio_write_loss_at_footnotes",
    endnotes: "clio_write_loss_at_endnotes",
    comments: "clio_write_loss_at_comments",
  });
  // Where in the file, in the writer's words: the paragraph's number and its first words, a table, a named part.
  function lossPlace(item: LossItem): string {
    const place = item.place;
    // An item the codec ties to no one place applies to the whole document, and says so.
    if (!place) return tr("clio_write_loss_at_document");
    if (place.type === "paragraph") return tr("clio_write_loss_at_paragraph", place.n, place.quote || "");
    if (place.type === "table") return tr("clio_write_loss_at_table");
    const partKey = place.type === "part" && place.part ? PART_PLACES[place.part] : undefined;
    if (partKey) return tr(partKey);
    return "";
  }
  function lossLine(item: LossItem): string {
    const what = lossName(item);
    const where = lossPlace(item);
    return where ? tr("clio_write_loss_line", where, what) : what;
  }
  function lossName(item: LossItem): string {
    const subject = item.subject ? LOSS_SUBJECTS[item.subject] : undefined;
    if (subject) return subject(item);
    const kind = String(item.kind || item.what || "");
    if (Object.hasOwn(LOSS_KINDS, kind)) return tr(LOSS_KINDS[kind] ?? "");
    const text = String(item.detail || item.what || "");
    // Any non-ASCII character marks a detail written for people; plain ASCII,
    // control characters included, is the codec talking (as the classic file read it).
    // biome-ignore lint/suspicious/noControlCharactersInRegex: the range starts at \x00 on purpose
    return text && /[^\x00-\x7f]/.test(text) ? text : tr("clio_write_lost_kind_other");
  }
  function confirmList(report: ExportReport): Promise<string> {
    return new Promise<string>((resolve) => {
      // view.tsx FirstSaveAlertView draws the list; the choice and the keys are handled here.
      const group = (list: LossItem[], headingKey: string): FirstSaveGroup | null => {
        if (!list.length) return null;
        const lines = list.slice(0, 6).map((item) => lossLine(item));
        if (list.length > 6) lines.push(tr("clio_stage_native_first_save_more", list.length - 6));
        return { heading: tr(headingKey, list.length), lines };
      };
      const titleId = `cw-first-save-${Date.now().toString(36)}`;
      let dialog: Element | null = null;
      let cancel: HTMLElement | null = null;
      let store: HTMLElement | null = null;
      const done = (choice: string): void => {
        if (pendingConfirm && pendingConfirm.dialog === dialog) pendingConfirm = null;
        if (dialog && dialog.parentNode === c.layer) releaseSlot(c.layer);
        if (dialog) dialog.remove();
        c.layer.hidden = true;
        if (!disposed) focusDocument();
        resolve(choice);
      };
      const onClick = (event: MouseEvent): void => {
        const button = asElement(event.target)?.closest<HTMLButtonElement>("button[data-choice]");
        if (button) done(button.dataset.choice || "cancel");
      };
      const onKeyDown = (event: KeyboardEvent): void => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          done("cancel");
          return;
        }
        if (event.key === "Tab") {
          event.preventDefault();
          if (cancel && store) (doc.activeElement === cancel ? store : cancel).focus();
        }
        if (event.metaKey || event.ctrlKey) {
          event.preventDefault();
          event.stopPropagation();
        }
      };
      releaseSlot(c.layer); // a list asked for again is a new dialog, as replaceChildren made it
      drawInto(
        c.layer,
        "clio-write:first-save",
        ph(FirstSaveAlertView, {
          titleId,
          title: tr("clio_stage_native_first_save_title", opts.fileName || ""),
          converted: group(report.converted, "clio_stage_native_first_save_converted"),
          lost: group(report.lost, "clio_stage_native_first_save_lost"),
          note: tr("clio_stage_native_first_save_note"),
          cancelLabel: tr("cancel"),
          saveLabel: tr("clio_stage_native_cmd_save"),
          onClick,
          onKeyDown,
        }),
      );
      dialog = c.layer.firstElementChild;
      const cancelButton = dialog ? dialog.querySelector<HTMLElement>('[data-choice="cancel"]') : null;
      const storeButton = dialog ? dialog.querySelector<HTMLElement>('[data-choice="save"]') : null;
      if (!cancelButton || !storeButton) {
        // FirstSaveAlertView always draws both choices; without them the list can only answer Cancel.
        done("cancel");
        return;
      }
      cancel = cancelButton;
      store = storeButton;
      c.layer.hidden = false;
      pendingConfirm = { dialog, done };
      // Something is converted or lost, so the default is Cancel.
      cancel.focus();
    });
  }
  async function alertFailure() {
    if (typeof window.showSystemModal === "function")
      await window.showSystemModal(tr("clio_stage_native_save_failed", opts.fileName || ""), "alert");
  }

  /* -- the ruler (full editing): the file's margins and this paragraph's indents, shown, not dragged -- */
  function drawRuler() {
    const sect = (D.doc && D.doc.sect) || {};
    const width = Number(sect.pgW) || 612;
    const left = Number(sect.ml) || 0;
    const right = Number(sect.mr) || 0;
    const pct = (pt: number) => `${Math.max(0, Math.min(100, (pt / width) * 100))}%`;
    let ind = { l: 0, fl: 0, r: 0 };
    const p = E.sel && E.sel.f && E.sel.f.p;
    if (p && placeOf(D, D.doc, p) === "body") {
      try {
        ind = Object.assign(ind, D.pProps(D.doc, p, null).ind || {});
      } catch (error) {
        /* body indents */
      }
    }
    const strip = c.strip;
    strip.style.setProperty("--cw-margin-left", pct(left));
    strip.style.setProperty("--cw-margin-right", pct(width - right));
    strip.style.setProperty("--cw-indent-left", pct(left + (Number(ind.l) || 0)));
    strip.style.setProperty("--cw-indent-first", pct(left + (Number(ind.l) || 0) + (Number(ind.fl) || 0)));
    strip.style.setProperty("--cw-indent-right", pct(width - right - (Number(ind.r) || 0)));
    const cm = (pt: number) => ((pt / 72) * 2.54).toFixed(1);
    strip.setAttribute("aria-label", tr("clio_write_ruler_label", cm(left), cm(right)));
    if (!strip.firstChild)
      strip.append(
        h(doc, "i", { class: "cw-mark is-margin-left" }),
        h(doc, "i", { class: "cw-mark is-margin-right" }),
        h(doc, "i", { class: "cw-mark is-indent-first" }),
        h(doc, "i", { class: "cw-mark is-indent-left" }),
        h(doc, "i", { class: "cw-mark is-indent-right" }),
      );
  }

  /* -- the chrome around the document -- */
  const setPopLabel = (button: HTMLButtonElement, text: string): void => {
    const cell = c.popLabels.get(button);
    if (cell) paintCell(cell, text); // a button made by popButton() always has its cell
  };
  function render() {
    if (disposed) return;
    const pages = session.view === "pages";
    c.win.dataset.view = session.view;
    c.win.dataset.receiptKind = session.receipt.kind;
    c.win.dataset.dirty = String(session.isDirty());
    paintCell(c.receiptEl, session.receiptText() || tr("clio_write_receipt_clean"));
    // S1: the document bar — view and zoom; the title is the file's name only.
    setPopLabel(c.viewBtn, tr(pages ? "clio_write_view_pages" : "clio_write_view_flow"));
    setPopLabel(
      c.zoomBtn,
      tr(
        !pages || pageZoom === "whole"
          ? "clio_write_zoom_whole"
          : pageZoom === "actual"
            ? "clio_write_zoom_actual"
            : "clio_write_zoom_fit",
      ),
    );
    // The flowing view follows the window's width: there is nothing to zoom.
    c.zoomBtn.setAttribute("aria-disabled", String(!pages));
    c.zoomBtn.dataset.balloonHelp = "clio_write_balloon_zoom_pages";
    c.zoomBtn.dataset.balloonHelpDisabled = "clio_write_balloon_zoom_flow";
    if (c.titleEl) c.titleEl.textContent = opts.fileName || "ClioWrite";
    // N2b: while the pages are up the ruler is a flow-view thing; the strip takes its place.
    c.ruler.hidden = pages;
    c.pageStrip.hidden = !pages;
    c.pageBar.printLabel = tr("clio_write_menu_print");
    c.pageBar.printHint = tr("clio_write_pagebar_print_hint");
    c.pageBar.closeLabel = tr("clio_write_pagebar_close");
    c.pageBar.closeHint = tr("clio_write_pagebar_close_hint");
    paintPageStrip(c);
    if (!pages) {
      const level = session.headingLevel();
      setPopLabel(c.styleBtn, tr(level ? `clio_write_style_heading_${level}` : "clio_write_style_body"));
      const list = session.listKind();
      setPopLabel(
        c.listBtn,
        tr(
          list === "bullet" ? "clio_write_bullets" : list === "number" ? "clio_write_numbering" : "clio_write_no_list",
        ),
      );
      const ready = session.commandState("format.heading.0").enabled;
      c.styleBtn.setAttribute("aria-disabled", String(!ready));
      c.listBtn.setAttribute("aria-disabled", String(!ready));
      drawRuler();
    }
    // ⑤: state only. The page view's how-to (click the text to edit, ⌘. closes)
    // is the status bar's Balloon Help while the pages are up.
    paintCell(
      c.captionText,
      [
        pages ? tr("clio_write_pages_count", Array.isArray(LY.pages) ? LY.pages.length : 0) : "",
        tr("clio_write_status_words", session.wordCount()),
      ]
        .filter(Boolean)
        .join(" · "),
    );
    c.captionEl.dataset.balloonHelp = pages ? "clio_write_caption_pageview" : "clio_write_balloon_status";
  }

  // A ruler pop-up's rows act on the selection the pop-up was opened on (S11-C8).
  const formatItem = (
    id: string,
    labelKey: string,
    extra: { checked?: boolean } = {},
    mark: SessionCaret | null = session.caret,
  ): SurfaceMenuAction => {
    const state = session.commandState(id);
    return {
      id,
      label: tr(labelKey),
      enabled: state.enabled,
      reason: state.reason,
      run: () => runCommand(id, mark),
      ...extra,
    };
  };

  /* -- wiring -- */
  // The view pop-up is the 查看 menu's two rows; the zoom pop-up is the page view's fit.
  on(c.viewBtn, "click", () =>
    openMenu(
      c.viewBtn,
      [
        {
          id: "view.flow",
          label: tr("clio_write_view_flow"),
          checked: session.view === "flow",
          run: () => setDocView("flow"),
        },
        {
          id: "view.pages",
          label: tr("clio_write_view_pages"),
          checked: session.view === "pages",
          enabled: session.commandState("view.pages").enabled,
          reason: session.commandState("view.pages").reason,
          run: () => setDocView("pages"),
        },
      ],
      "menu_view",
    ),
  );
  on(c.zoomBtn, "click", () => {
    if (session.view !== "pages") return;
    openMenu(
      c.zoomBtn,
      [
        {
          id: "zoom.whole",
          label: tr("clio_write_zoom_whole"),
          checked: pageZoom === "whole",
          run: () => setPageZoom("whole"),
        },
        {
          id: "zoom.fit",
          label: tr("clio_write_zoom_fit"),
          checked: pageZoom === "fit",
          run: () => setPageZoom("fit"),
        },
        {
          id: "zoom.actual",
          label: tr("clio_write_zoom_actual"),
          checked: pageZoom === "actual",
          run: () => setPageZoom("actual"),
        },
      ],
      "clio_write_zoom_menu",
    );
  });
  // N2b: the page view's own two verbs — the print road, and ⌘. as a button.
  // (PageStripView's buttons: this surface's verbs while it is mounted, none after.)
  c.pageBar.onPrint = () => runPrint(false);
  c.pageBar.onClose = () => setDocView("flow");
  paintPageStrip(c);
  cleanups.push(() => {
    c.pageBar.onPrint = undefined;
    c.pageBar.onClose = undefined;
    paintPageStrip(c);
  });
  // A re-layout (undo, a rebind, a resize) redraws the page count in the strip.
  // D2: the same pass tells the 修订 panel which page each revision is on.
  // N2c: the upstream editor asks its host to open or close a header or footer (a double click on one).
  ed.L.app.editHeaderFooter = (kind: string) => {
    openHeaderFooter(kind === "ftr" ? "ftr" : "hdr");
  };
  ed.L.app.closeHeaderFooter = () => {
    closeHeaderFooter();
  };
  cleanups.push(() => {
    LY.hfEdit = null;
    hfMode = null;
    delete ed.L.app.editHeaderFooter;
    delete ed.L.app.closeHeaderFooter;
  });
  if (ed.L.bus && typeof ed.L.bus.on === "function")
    cleanups.push(
      ed.L.bus.on("layout-done", () => {
        if (!disposed && session.view === "pages") {
          drawPageStrip();
          render();
          if (railVisible("revisions")) refreshReview();
        }
      }),
    );
  on(c.styleBtn, "mousedown", (event) => event.preventDefault());
  on(c.styleBtn, "click", () => {
    syncCaret();
    const level = session.headingLevel();
    openMenu(
      c.styleBtn,
      [1, 2, 3, 0].map((n) =>
        formatItem(`format.heading.${n}`, n ? `clio_write_style_heading_${n}` : "clio_write_style_body", {
          checked: level === n,
        }),
      ),
      "clio_write_menu_style",
    );
  });
  on(c.listBtn, "mousedown", (event) => event.preventDefault());
  on(c.listBtn, "click", () => {
    syncCaret();
    const kind = session.listKind();
    openMenu(
      c.listBtn,
      [
        formatItem("format.list.none", "clio_write_no_list", { checked: kind === "none" }),
        formatItem("format.list.bullet", "clio_write_bullets", { checked: kind === "bullet" }),
        formatItem("format.list.number", "clio_write_numbering", { checked: kind === "number" }),
      ],
      "clio_write_menu_list",
    );
  });

  // The gate, ahead of the upstream editor's own listeners on its host (capture phase).

  const INPUT_KINDS: Readonly<Record<string, InputGateKind>> = Object.freeze({
    insertText: "text",
    insertReplacementText: "text",
    insertParagraph: "split",
    insertLineBreak: "line",
    deleteContentBackward: "backward",
    deleteContentForward: "forward",
    deleteWordBackward: "word-backward",
    deleteWordForward: "word-forward",
    deleteSoftLineBackward: "delete",
    deleteHardLineBackward: "delete",
    deleteSoftLineForward: "delete",
    deleteHardLineForward: "delete",
    deleteContent: "delete",
    deleteByCut: "delete",
  });

  const FORMAT_INPUTS: Readonly<Record<string, string>> = Object.freeze({
    formatBold: "format.bold",
    formatItalic: "format.italic",
    formatUnderline: "format.underline",
  });
  // Menu Paste reaches the editor as beforeinput insertText (execCommand), not as a paste event.
  // Both go through here: lines become paragraphs, except inside a table
  // cell, whose own paragraphs are the table's structure — there the lines
  // join into the one cell paragraph and the receipt says so.
  function pastePlain(event: Event, raw: unknown, label: string): void {
    let text = String(raw || "").replace(/\r\n?/g, "\n");
    if (!text) return;
    let flattened = false;
    if (text.includes("\n")) {
      const here = selectionNow();
      if (here && here.table) {
        text = text.replace(/\s*\n+\s*/g, " ").trim();
        flattened = true;
      }
    }
    if (!text) return;
    if (gated(event, text.includes("\n") ? "split" : "text")) return;
    E.insertTextAt(text, label);
    if (flattened) session.setReceipt("clio_write_receipt_paste_flattened", "info");
  }
  const dataOf = (event: InputEvent): string => {
    if (event.data != null) return String(event.data);
    try {
      return event.dataTransfer ? event.dataTransfer.getData("text/plain") : "";
    } catch (error) {
      return "";
    }
  };
  /* -- N11: the desk's own clipboard (features/clioworks-clipboard.js) --------
       A copy with a real selection also writes the desk board (a frozen 带来源
       副本) while the system clipboard keeps its exact behaviour — the upstream
       editor's own copy handler still runs and still sets text/plain, text/html
       and its own private flavour. A paste reads the desk board FIRST; only an
       empty board walks the plain-text path below. */
  function deskClipboard(): DeskClipboardGlobal | null {
    return (window.AISystem6ClioworksClipboard as DeskClipboardGlobal | undefined) || null;
  }
  // A table or paragraphs land at a caret in the body — the 插入图片 gate's
  // places minus the inside of a table, where a block cannot be nested in.
  function gateStructuredPaste(event: Event): boolean {
    ownDoc();
    if (session.confirming || systemModalOpen()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return true;
    }
    if (E.objSel || pictureHeld) {
      refuseEvent(event, "READ_ONLY_IMAGE");
      return true;
    }
    const caret = selectionNow();
    if (caret && caret.table) {
      refuseEvent(event, "READ_ONLY_TABLE");
      return true;
    }
    const verdict = gateInput("text", caret);
    if (!verdict.allow) {
      refuseEvent(event, verdict.code);
      return true;
    }
    return false;
  }
  function pasteFromDeskBoard(event: Event): boolean {
    const clip = deskClipboard();
    if (!clip) return false;
    const entry = clip.peek();
    if (!entry) return false;
    const source = entry.source;
    const note = () =>
      session.setReceipt("clio_write_receipt_paste_from", "info", [source.fileName || source.fileId, source.range]);
    let applied = false;
    try {
      if (entry.kind === "chart-region") {
        // The region becomes one docx table in ClioWrite's own model
        // (D.simpleTable + O.insertBlockAt), one named step.
        const rows = Array.isArray(entry.snapshot.rows) ? entry.snapshot.rows : [];
        const cols = rows.reduce((n: number, row) => Math.max(n, Array.isArray(row) ? row.length : 0), 0);
        if (!rows.length || !cols) return false;
        if (gateStructuredPaste(event)) return true;
        applied = E.edit("粘贴：来自 ClioChart 的表格", () => {
          const sect = (D.doc && D.doc.sect) || {};
          // The text measure the model itself uses (fields.js textWidth).
          const column = Math.max(
            72,
            (Number(sect.pgW) || 612) - (Number(sect.ml) || 0) - (Number(sect.mr) || 0) - (Number(sect.gutter) || 0),
          );
          const table = D.simpleTable(rows.length, cols, column);
          table.rows.forEach((row, ri) => {
            row.cells.forEach((cell, ci) => {
              const sourceRow = rows[ri];
              const sourceCell = sourceRow ? sourceRow[ci] : undefined;
              const text = sourceCell ? sourceCell.text : undefined;
              if (text == null || text === "") return;
              const p = D.firstPara(cell.blocks);
              if (!p) return;
              p.runs = [D.text(String(text), {})];
            });
          });
          return O.insertBlockAt(E.deleteSelection(), table);
        });
      } else if (entry.kind === "write-blocks") {
        // Another document's paragraphs (tables included), one named step.
        if (gateStructuredPaste(event)) return true;
        const blocks = entry.snapshot.blocks;
        // A 写块 entry always carries blocks (writeBlocks stores them); without them nothing can land.
        if (!blocks) return true;
        applied = E.edit("粘贴：来自 ClioWrite 的段落", () => O.insertBlocks(E.deleteSelection(), blocks));
      } else {
        // Anything else the board holds pastes as its plain text — the same
        // words the system clipboard would have carried, one 「粘贴」 step.
        pastePlain(event, clip.plainOf(entry), "Paste");
        return true;
      }
    } catch (error) {
      applied = false;
    }
    if (applied) {
      note();
      refreshMenus();
      focusDocument();
    }
    return true;
  }
  // Every edit reaches the model through beforeinput. Chromium has one road
  // around it: text inserted while the document is not focused (focus taken
  // away in code, the caret still inside the document) focuses the document
  // and draws the text with an input event and no beforeinput, so the DOM
  // showed a character the model never got. Such an input is put back: the
  // DOM is redrawn from the model and the text is handed in again as the
  // beforeinput it should have been, through the same gates as any keystroke.
  let beforeInputSeen = false;
  let beforeInputTimer: ReturnType<typeof setTimeout> | undefined;
  on(
    scroller,
    "beforeinput",
    () => {
      beforeInputSeen = true;
      clearTimeout(beforeInputTimer);
      // The input event that follows a beforeinput comes in the same task.
      beforeInputTimer = setTimeout(() => {
        beforeInputSeen = false;
      }, 0);
    },
    true,
  );
  on(
    scroller,
    "input",
    (event) => {
      const type = String(event.inputType || "");
      if (beforeInputSeen) {
        beforeInputSeen = false;
        return;
      }
      if (pendingEnd && !/Composition/.test(type)) settleEnd();
      if (disposed || event.isComposing || session.composing || E.composing || /Composition/.test(type)) return;
      const data = type === "insertText" || type === "insertReplacementText" ? dataOf(event) : "";
      redraw();
      if (!data) return;
      const Ctor = (doc.defaultView && doc.defaultView.InputEvent) || window.InputEvent;
      if (typeof Ctor !== "function") return;
      LY.root.dispatchEvent(
        new Ctor("beforeinput", { inputType: "insertText", data, bubbles: true, cancelable: true }),
      );
      syncCaret();
    },
    true,
  );
  on(
    scroller,
    "beforeinput",
    (event) => {
      const type = event.inputType;
      // A held compositionend lands before the next input (it never waits behind a keystroke).
      if (pendingEnd && !/Composition/.test(type)) settleEnd();
      // Never during an input method's composition (S11-C8): the editor commits it at compositionend.
      if (session.composing || E.composing || /Composition/.test(type)) return;
      if (systemModalOpen()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      ownDoc();
      if (type === "historyUndo" || type === "historyRedo") {
        event.preventDefault();
        event.stopImmediatePropagation();
        travel(type === "historyUndo" ? "undo" : "redo");
        return;
      }
      if (FORMAT_INPUTS[type]) {
        event.preventDefault();
        event.stopImmediatePropagation();
        runCommand(FORMAT_INPUTS[type]);
        return;
      }
      const kind = INPUT_KINDS[type];
      if (!kind) return;
      if ((type === "insertText" || type === "insertReplacementText") && /[\r\n]/.test(dataOf(event))) {
        event.preventDefault();
        event.stopImmediatePropagation();
        pastePlain(event, dataOf(event), "Paste");
        return;
      }
      gated(event, kind);
    },
    true,
  );
  on(
    scroller,
    "keydown",
    (event) => {
      const k = event.key;
      // Safari ends a composition (compositionend) and THEN delivers the Enter that confirmed the
      // candidate: keyCode 229, isComposing already false. It confirmed text; it is not a new line.
      if (k === "Enter" && event.keyCode === 229 && !event.isComposing && Date.now() - lastCompositionEnd < 500) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (pendingEnd && !event.isComposing && event.keyCode !== 229) settleEnd();
      if (event.isComposing || event.keyCode === 229 || session.composing) return;
      // A system dialog (the close box's three choices) owns the keys: nothing here acts behind it.
      if (systemModalOpen()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      // N2b: the page view owns the keyboard. ⌘. closes it; the ⌘ rows that
      // still make sense (save, undo, print, the view rows) run; every key
      // that would edit is refused with the page-view words; the scroll keys
      // move the scroller, because the pages hold no caret to move.
      if (hfMode && (k === "Escape" || (commandKey(event) && event.key === "."))) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeHeaderFooter();
        return;
      }
      if (session.view === "pages" && !hfMode) {
        if (commandKey(event) && !event.altKey) {
          const cmdId = keyCommand(session, event);
          event.preventDefault();
          event.stopImmediatePropagation();
          if (cmdId && cmdId !== "view.flow") runCommand(cmdId);
          else if (cmdId === "view.flow" || event.key === ".") setDocView("flow");
          return;
        }
        if (event.ctrlKey || event.metaKey || event.altKey) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        if (/^(Shift|Control|Alt|Meta|CapsLock|Escape|Fn)$/.test(k)) {
          if (k === "Escape") event.stopImmediatePropagation();
          return;
        }
        const step =
          k === "PageDown" || k === "PageUp"
            ? Math.max(48, scroller.clientHeight - 48)
            : k === "Home" || k === "End"
              ? scroller.scrollHeight
              : 48;
        if (k === "ArrowDown" || k === "PageDown") {
          event.preventDefault();
          event.stopImmediatePropagation();
          scroller.scrollTop += step;
          return;
        }
        if (k === "ArrowUp" || k === "PageUp") {
          event.preventDefault();
          event.stopImmediatePropagation();
          scroller.scrollTop -= step;
          return;
        }
        if (k === "Home") {
          event.preventDefault();
          event.stopImmediatePropagation();
          scroller.scrollTop = 0;
          return;
        }
        if (k === "End") {
          event.preventDefault();
          event.stopImmediatePropagation();
          scroller.scrollTop = scroller.scrollHeight;
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        session.refuse("PAGE_VIEW");
        return;
      }
      ownDoc();
      if (commandKey(event) && !event.altKey) {
        const id = keyCommand(session, event);
        if (id) {
          event.preventDefault();
          event.stopImmediatePropagation();
          runCommand(id);
          return;
        }
      }
      const chord = event.ctrlKey || event.metaKey;
      if (k === "Tab") {
        event.stopImmediatePropagation();
        return;
      } // focus moves on; no tab characters, no indent
      // N10: a selected picture gives way to the caret — the arrow key puts the
      // caret before (ArrowLeft) or after it, which ends the object selection the
      // way any text selection does. A floating object is still never nudged.
      if (E.objSel && /^Arrow/.test(k)) {
        const os = E.objSel;
        if (!os.float && os.it && os.it.t === "img") {
          event.preventDefault();
          event.stopImmediatePropagation();
          E.setSel(D.pos(os.p, k === "ArrowLeft" ? os.o : os.o + 1));
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      // Overwrite mode would type over what follows the caret, a picture included.
      if (k === "Insert" && !chord && !event.shiftKey) {
        event.preventDefault();
        event.stopImmediatePropagation();
        E.overtype = false;
        return;
      }
      let kind: InputGateKind | "" = "";
      if (k === "Enter") kind = chord ? "break" : event.shiftKey ? "line" : "split";
      else if (k === " " && chord && event.shiftKey)
        kind = "text"; // upstream types a space straight into the model
      else if (k === "Backspace") {
        // Option+Backspace deletes the word before the caret on macOS; it is not Undo.
        if (event.altKey) {
          if (!gated(event, "word-backward")) {
            event.preventDefault();
            event.stopImmediatePropagation();
            E.backspace(true);
          }
          return;
        }
        kind = chord ? "word-backward" : "backward";
      } else if (k === "Delete") kind = chord ? "word-forward" : event.shiftKey ? "delete" : "forward";
      if (kind) gated(event, kind);
    },
    true,
  );
  // Paste is plain text into the model; lines become paragraphs (one cell paragraph in a table).
  // N10: a picture on the clipboard (a screenshot) is a file item — it goes in
  // through the same named command as 编辑 › 插入图片…, one 「粘贴图片」 step; text
  // paste keeps its behaviour exactly.
  on(
    scroller,
    "paste",
    (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (session.composing) return;
      // N11: the desk's own clipboard outranks the system one — a copy made in
      // ClioChart or another ClioWrite keeps its shape and its source here.
      if (pasteFromDeskBoard(event)) return;
      let text = "";
      try {
        text = event.clipboardData ? event.clipboardData.getData("text/plain") : "";
      } catch (error) {
        text = "";
      }
      if (!text) {
        const items = event.clipboardData ? event.clipboardData.items : null;
        const isImageFile = (item: DataTransferItem): boolean =>
          !!item && item.kind === "file" && String(item.type || "").startsWith("image/");
        const imageItem: DataTransferItem | null | undefined =
          items && typeof items.length === "number"
            ? Array.prototype.find.call(items, isImageFile)
            : items
              ? Array.from(items).find(isImageFile)
              : null;
        const file = imageItem && typeof imageItem.getAsFile === "function" ? imageItem.getAsFile() : null;
        if (file) {
          insertImageFile(file, "粘贴图片");
          return;
        }
      }
      pastePlain(event, text, "Paste");
    },
    true,
  );
  // N11: the copy side only observes. The upstream editor's own handler runs
  // after this and fills the system clipboard exactly as before; this capture
  // listener additionally puts the frozen 带来源副本 on the desk board.
  on(
    scroller,
    "copy",
    () => {
      const clip = deskClipboard();
      if (!clip || session.composing) return;
      ownDoc();

      let data: { blocks?: unknown[]; text?: string } | null = null;
      try {
        data = E.copyData();
      } catch (error) {
        data = null;
      }
      if (!data || !Array.isArray(data.blocks) || !data.blocks.length) return;
      // The live selection names the range; the synced caret is only the fallback.
      const caret = selectionNow() || session.caret;
      clip.writeBlocks(data.blocks, data.text, {
        fileId: opts.record && opts.record.id ? String(opts.record.id) : opts.mountedName || "",
        fileName: opts.fileName || "",
        range: caret && caret.paragraphs ? `paragraphs:${caret.paragraphs}` : "",
      });
    },
    true,
  );
  on(
    scroller,
    "cut",
    (event) => {
      ownDoc();
      gated(event, "delete");
    },
    true,
  );
  on(scroller, "drop", (event) => refuseEvent(event, "DROP"), true);
  on(
    scroller,
    "dragstart",
    (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
  // Shapes, floating objects and form check boxes are shown, never edited: a
  // press on one would select it, a click on a check box would tick it, both
  // straight into the model. N10 opened the picture's own door: a press on an
  // inline picture selects it (the upstream .obj-handles appear; dragging a
  // corner resizes it as one 「Resize Picture」 step), and the press reaches
  // the upstream editor, so a plain click never moves the caret.
  const OBJECT_PARTS = ".shp, .flt, .obj, .ffcb, [data-control]";
  const objectPress = (event: MouseEvent | PointerEvent): void => {
    const target = asElement(event.target);
    // N2b: no caret, no selection and no object press in the page view. One
    // exception, and it is one-way: a click on the text jumps back to the
    // flow view at that paragraph (the fragment names it; nothing is mapped
    // live). A click on the paper's margin keeps the pages up.
    if (session.view === "pages" && hfMode && target?.closest(".pg-hdr, .pg-ftr")) return; // N2c: a press inside the open header or footer reaches the editor
    if (session.view === "pages") {
      if (event.type !== "click") {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const frag = target ? target.closest<HTMLElement>(".p[data-pid]") : null;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!frag || !frag.dataset.pid) return;
      ownDoc();
      const pid = Number(frag.dataset.pid);
      const p = D.byId(D.doc, pid);
      if (!p) return;
      const at = Number(frag.dataset.from) || 0;
      flowCaret = { anchor: { id: String(pid), o: at }, focus: { id: String(pid), o: at } };
      setDocView("flow");
      return;
    }
    if (!target || !target.closest(OBJECT_PARTS)) {
      if (event.type === "mousedown" || event.type === "pointerdown") pictureHeld = false;
      return;
    }
    ownDoc();
    // The press is swallowed, so the caret stays where it was: what is typed
    // next was aimed at the object, and the refusal names it.
    pictureHeld = true;
    event.stopImmediatePropagation();
    if (target.closest(".ffcb, [data-control]")) event.preventDefault();
  };
  for (const type of ["mousedown", "pointerdown", "click", "dblclick"] as const) on(scroller, type, objectPress, true);
  // A caret key or a touch elsewhere ends the picture press even when the selection lands where it was.
  on(
    scroller,
    "keydown",
    (event) => {
      if (/^(Arrow|Home$|End$|Page)/.test(event.key)) pictureHeld = false;
    },
    true,
  );
  on(
    scroller,
    "touchstart",
    (event) => {
      if (!asElement(event.target)?.closest(OBJECT_PARTS)) pictureHeld = false;
    },
    true,
  );
  // A composition that starts somewhere it may not land is left to the browser and
  // discarded after it ends: nothing is rebuilt while the input method is open. The editor
  // is told it is composing either way, so a selectionchange cannot re-read the DOM the
  // input method is drawing into and move the caret.
  on(
    scroller,
    "compositionstart",
    (event) => {
      if (pendingEnd) settleEnd();
      ownDoc();
      orphanComposition = false;
      session.composing = true;
      const caret = selectionNow();
      const verdict: { allow: boolean; code?: string } = session.confirming
        ? { allow: false, code: "CONFIRM_OPEN" }
        : systemModalOpen()
          ? { allow: false, code: "DIALOG_OPEN" }
          : session.view === "pages" && !hfMode
            ? { allow: false, code: "PAGE_VIEW" }
            : hfMode
              ? { allow: true }
              : E.objSel
                ? { allow: false, code: "READ_ONLY_IMAGE" }
                : gateInput("text", caret);
      if (!verdict.allow) {
        blockedComposition = verdict.code ?? false;
        E.composing = true;
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  // Chrome ends a composition on blur by firing compositionend (with its data) and THEN
  // focusout, in the same task. So an allowed compositionend is held until that task is over
  // and handed on to the editor only if no blur came with it (S11-C8: a blur commits nothing).
  function settleEnd() {
    const held = pendingEnd;
    pendingEnd = null;
    if (!held || disposed) return;
    clearTimeout(held.timer);
    if (held.blurred) return; // abandonComposition already threw the drawn text away
    session.composing = false;
    const Ctor = (doc.defaultView && doc.defaultView.CompositionEvent) || window.CompositionEvent;
    const replay = typeof Ctor === "function" ? new Ctor("compositionend", { data: held.data, bubbles: true }) : null;
    if (!replay) {
      E.composing = false;
      redraw();
      return;
    }
    ownDoc();
    replayingEnd = true;
    try {
      LY.root.dispatchEvent(replay);
    } finally {
      replayingEnd = false;
    }
    releaseHeldRedraw();
  }
  on(
    scroller,
    "compositionend",
    (event) => {
      if (replayingEnd) return;
      lastCompositionEnd = Date.now();
      if (orphanComposition) {
        session.composing = false;
        orphanComposition = false;
        event.stopImmediatePropagation();
        return;
      }
      if (!blockedComposition) {
        // Still composing (session and editor) until it settles: nothing re-reads the drawn DOM meanwhile.
        event.stopImmediatePropagation();
        if (pendingEnd) settleEnd();
        // The timer is made with the record: nothing can read the held end before this task is over.
        pendingEnd = {
          data: event.data == null ? "" : String(event.data),
          blurred: false,
          timer: setTimeout(settleEnd, 0),
        };
        return;
      }
      session.composing = false;
      const code = blockedComposition;
      blockedComposition = false;
      E.composing = false;
      event.stopImmediatePropagation();
      setTimeout(() => {
        redraw();
        session.refuse(code);
      }, 0);
    },
    true,
  );
  on(scroller, "focusout", () => abandonComposition(), true);
  if (typeof ResizeObserver === "function") {
    let width = scroller.clientWidth;
    resizeObserver = new ResizeObserver(() => {
      if (windoid) windoid.handle.place();
      // The flow follows the window's width; never while an input method is composing.
      if (Math.abs(scroller.clientWidth - width) > 1 && !session.composing && !E.composing) {
        width = scroller.clientWidth;
        // S3: the page view fits its pages again (the rail opened, the window grew); the flow rewraps.
        // S6: a window that became a phone's (a rotation, a narrowed desk) returns to the flow.
        if (session.view === "pages" && session.phone && !printCleanup) setDocView("flow");
        else if (session.view === "pages") fitPagesToScroller(0, true);
        else redraw();
      }
    });
    resizeObserver.observe(scroller);
  }

  let offSession = () => {};
  function teardown() {
    if (disposed) return;
    disposed = true;
    closeMenu();
    // The upstream editor is shared by the next document: leave it with no composition and no list pending.
    session.composing = false;
    E.composing = false;
    blockedComposition = false;
    orphanComposition = false;
    if (pendingEnd) {
      clearTimeout(pendingEnd.timer);
      pendingEnd = null;
    }
    if (pendingConfirm) pendingConfirm.done("cancel");
    // N2b: leave the shared upstream layer as the next document expects it —
    // flowing, editable, unscaled — and take the print state down with us.
    if (printCleanup) {
      window.removeEventListener("afterprint", printCleanup);
      printCleanup = null;
    }
    if (doc.body && doc.body.classList) doc.body.classList.remove("is-cw-printing");
    if (session.view === "pages") session.setView("flow");
    setMulti(0);
    LY.view = "web";
    LY.zoom = 1;
    E.readOnly = false;
    c.layer.hidden = true;
    c.layer.replaceChildren();
    if (windoid) {
      try {
        windoid.handle.close();
      } catch (error) {
        /* already gone */
      }
      windoid = null;
    }
    if (fontsWindoid) {
      try {
        fontsWindoid.handle.close();
      } catch (error) {
        /* already gone */
      }
      fontsWindoid = null;
    }
    closeReview();
    closeCompare();
    closeFind();
    // D2: the rail stays with the window; this document's panels go with it.
    if (c.rail) c.rail.bind(null);
    // B2: this document's delivery binding and its AI-字 paint go with it.
    if (
      window.AISystem6ClioWriteAgentDelivery &&
      typeof window.AISystem6ClioWriteAgentDelivery.onDocumentUnmounted === "function"
    )
      window.AISystem6ClioWriteAgentDelivery.onDocumentUnmounted(agentDocId);
    if (resizeObserver) resizeObserver.disconnect();
    offSession();
    cleanups.splice(0).forEach((off) => {
      try {
        off();
      } catch (error) {
        /* gone */
      }
    });
    E.sel = null;
    E.objSel = null;
    LY.root.contentEditable = "false";
    LY.root.textContent = "";
    scroller.hidden = true;
    c.ruler.hidden = true;
    delete c.win.dataset.view;
    delete c.win.dataset.dirty;
    delete c.win.dataset.receiptKind;
  }

  c.emptyEl.hidden = true;
  scroller.hidden = false;
  c.fontNote.hidden = true;
  // B2: the docId the delivery lane keys this document by (the record's id
  // when it has one, the mounted name otherwise — the same fileId the
  // desk clipboard records).
  const agentDocId = opts.record && opts.record.id ? String(opts.record.id) : opts.mountedName || "";
  // reread: after a revert the ledger is the stored one again, on the new adapter.
  const bindAgentDelivery = (reread = false): void => {
    const agent = window.AISystem6ClioWriteAgentDelivery;
    if (agent && typeof agent.onDocumentMounted === "function") {
      agent.onDocumentMounted({
        docId: agentDocId,
        adapter: session.adapter,
        root: ed.LY.root,
        scroller,
        fileName: opts.fileName || "",
        refresh: updateRail,
        aiText: opts.record && opts.record.aiText,
        reread,
      });
    }
  };
  try {
    bindDocument(session.adapter);
    offSession = session.subscribe(render);
    syncCaret();
    render();
    mountFonts();
    applyView(); // N2b: a fresh mount always starts flowing; this is the idempotent guard
    // D2: the rail follows this document now; if it was left open, its tab draws this file.
    if (c.rail) c.rail.bind(railProvider);
    // The 修订 count on the toggle needs the review engine; it loads quietly beside the document.
    if (
      c.rail &&
      !window.AISystem6ClioWriteReview &&
      typeof window.AISystem6EnsureClioWriteReviewModule === "function"
    ) {
      window
        .AISystem6EnsureClioWriteReviewModule()
        .then(() => {
          updateRail();
          bindAgentDelivery();
        })
        .catch(() => {});
    } else {
      // B2: the review side path (the delivery lane rides it) is already here —
      // anything queued for this document is delivered now that the writer opened it.
      bindAgentDelivery();
    }
  } catch (error) {
    teardown();
    throw error;
  }

  return {
    exec,
    runCommand,
    runSave,
    syncCaret,
    confirmList,
    alertFailure,
    render,
    own: ownDoc,
    composingNow,
    menuOpen: () => !!openedMenu,
    focus: focusDocument,
    findContext,
    // N10: the insert the 插入 › 图片… row and a pasted picture take (the
    // contract drives it without a native file picker).
    insertImageFile,
    // N10 补缺: the replace the selected picture's 换图… row takes.
    replaceImageFile,
    // D2: a rebind swaps every rail panel to the new document (the word count's
    // refresh-on-rebind included), then the toggle's counts.
    rebind(adapter: QuireAdapter) {
      bindDocument(adapter);
      syncCaret();
      mountFonts();
      refreshWindoid();
      refreshReview();
      refreshCompare();
      // Not a duplicate of refreshReview()'s call: that one runs only while the rail
      // shows the 字数 tab, but the count can also sit in the floating windoid
      // (the fallback when no rail panel is handed over), which only this call re-reads.
      refreshWordCount();
      if (railVisible("fonts")) showFonts();
      updateRail();
      applyView();
      bindAgentDelivery(true);
    },
    railLayout,
    redraw,
    afterHistory,
    refreshReview,
    refreshCompare,
    unmount: teardown,
  };
}

function keyCommand(session: ClioWriteSession, event: KeyboardEvent): string {
  const key = String(event.key || "").toLowerCase();
  if (event.shiftKey) return key === "z" ? "edit.redo" : "";
  if (key === "s") return "file.save";
  // N2b: ⌘P prints through the page view, and ⌘. closes the page view (only
  // while it is up — the desk's panic key keeps its meaning everywhere else).
  if (key === "p") return "file.print";
  if (key === ".") return session.view === "pages" ? "view.flow" : "";
  if (key === "z") return "edit.undo";
  if (key === "y") return "edit.redo";
  if (key === "f") return "find.open";
  if (key === "g") return "find.next";
  if (key === "m" && session.commentsAvailable()) return "comments.open";
  if (key === "b") return "format.bold";
  if (key === "i") return "format.italic";
  if (key === "u") return "format.underline";
  return "";
}

/* ---------------------------------------------- empty window and the API */

let active: ActiveDocumentEntry | null = null;

// { record, mountedName, fileName, session, surface }

let opening: Promise<unknown> | null = null;

function drawEmpty(): void {
  const win = installWindow();
  if (!win) return;
  const c = buildChrome(win);
  if (active) return;
  win.dataset.cwf = "n"; // nothing mounted: 交给 Clio… greys (window-manager reads it)
  c.emptyEl.hidden = false;
  c.scroller.hidden = true;
  c.ruler.hidden = true;
  c.pageStrip.hidden = true;
  paintCell(c.receiptEl, "");
  c.fontNote.hidden = true;
  c.viewBtn.hidden = true;
  c.zoomBtn.hidden = true;
  if (c.titleEl) c.titleEl.textContent = "ClioWrite";
  labelEmpty(c);
  paintCell(c.captionText, tr("clio_write_empty_caption"));
}

function labelEmpty(c: ClioWriteChrome): void {
  drawInto(
    c.emptyEl,
    "clio-write:empty",
    ph(ClioWriteEmptyView, { title: tr("clio_write_empty_title"), body: tr("clio_write_empty_body") }),
  );
}

// The language switch (app-admissions.js repaint: "renderClioWriteLanguage"):
// the empty state is drawn from tr(), so it is drawn again — the whole empty
// window when nothing is open, the held-back empty state under a document.
function renderClioWriteLanguage(): void {
  if (!chrome) return;
  if (!active) drawEmpty();
  else labelEmpty(chrome);
}

const nativeHost = (): ClioWorksNativeHost => window.AISystem6ClioWorks as ClioWorksNativeHost;

// U3: the AI-字 ledger is saved with the document — onto the record the
// native store writes back (the project file item, or the floppy's record).
// record.aiText stays the last SAVED ledger, which is what a revert re-reads.

function ledgerOf(record: ClioWriteDocumentRecord): unknown {
  const agent = window.AISystem6ClioWriteAgentDelivery as AgentDeliveryGlobal | undefined;
  if (record.id == null || !agent || typeof agent.storedLedger !== "function") return null;
  return agent.storedLedger(record.id);
}

async function saveWithLedger(record: ClioWriteDocumentRecord, name: string): Promise<HostSaveResult> {
  const ledger = ledgerOf(record);
  const saved = record.aiText;
  if (ledger) record.aiText = ledger;
  const result = await nativeHost().saveNativeDocument(name);
  if (ledger && !(result && result.ok)) record.aiText = saved; // not saved: not stored either
  return result;
}

function hostCalls(record: ClioWriteDocumentRecord): SessionHost {
  return {
    save: fn(nativeHost(), "saveNativeDocument")
      ? (name: string) => saveWithLedger(record, name)
      : async () => ({ ok: false, reason: "unavailable" }),
    revert: fn(nativeHost(), "revertNativeDocument")
      ? (name: string) => nativeHost().revertNativeDocument(name)
      : undefined,
  };
}

async function openDocument(record: ClioWriteDocumentRecord | null | undefined, meta: OpenDocumentMeta = {}) {
  if (opening) await opening.catch(() => null);
  const run = openNow(record, meta);
  opening = run;
  try {
    return await run;
  } finally {
    if (opening === run) opening = null;
  }
}

async function openNow(record: ClioWriteDocumentRecord | null | undefined, meta: OpenDocumentMeta) {
  const adapter = record ? record.liveAdapter : null;
  if (!record || !adapter || !fn(adapter, "document") || !fn(adapter, "paragraphs"))
    return { ok: false, reason: "no-adapter" };
  // N13b: the codec's stamps (and cp:lastModifiedBy) read L.store 'userName'; give
  // that store its localStorage backing before any edit, so a file whose own
  // w:trackRevisions is already on stamps with the remembered name too.
  ensureVendorSettings();
  const mountedName = meta.mountedName || record.mountedName || "";
  const fileName = meta.fileName || record.fileName || mountedName;
  // One session per file (S11-18): a second open brings the first forward.
  if (active && active.mountedName === mountedName) {
    if (typeof window.AISystem6WindowManager?.openWindow === "function")
      await window.AISystem6WindowManager.openWindow("clioWrite");
    active.surface.focus();
    return { ok: true, reason: "focused" };
  }
  if (active) {
    const answer = await closeDocument();
    if (answer === "cancelled") {
      // The other file's adapter has bound the shared model since; this window's document is still the one on screen.
      if (active) active.surface.own();
      return { ok: false, reason: "cancelled" };
    }
  }
  if (typeof window.AISystem6WindowManager?.openWindow === "function")
    await window.AISystem6WindowManager.openWindow("clioWrite");
  const win = installWindow();
  if (!win) return { ok: false, reason: "no-window" };
  const c = buildChrome(win);

  let ed: QuireEditorBundle;
  try {
    ed = await ensureEditor(c);
  } catch (error) {
    console.warn("ClioWrite: editor", error);
    return { ok: false, reason: "editor-unavailable" };
  }

  const entry: PendingDocumentEntry = { record, mountedName, fileName, session: null, surface: null };
  const session = createSession(adapter, {
    fileName,
    mountedName,
    host: hostCalls(record),
    readAdapter: () => record.liveAdapter,
    // Both answers are only reachable once the surface is mounted; before that
    // the session has no command to answer, so the save keeps its Cancel default.
    confirmList: (report: ExportReport) =>
      entry.surface ? entry.surface.confirmList(report) : Promise.resolve("cancel"),
    alertFailure: (result: HostSaveResult | { ok: false; reason?: string }) => {
      if (entry.surface) return entry.surface.alertFailure(result);
      return Promise.resolve();
    },
    onHistory: () => {
      if (entry.surface) entry.surface.afterHistory();
    },
    onRebind: (next: QuireAdapter) => {
      if (entry.surface) entry.surface.rebind(next);
    },
    dialogOpen: () => !!(c.doc.body && c.doc.body.classList && c.doc.body.classList.contains("has-system-modal")),
    phone: phoneNow,
    // N13b: the first 修订署名 question — asked only when no name is
    // remembered yet, on System 6's own input dialog. Renaming afterwards
    // is the 修订 windoid's 「署名…」 button (renameRevisionAuthor below).
    askRevisionAuthor: async (remembered: string) => {
      if (typeof window.showInputDialog !== "function") return null;
      const answer = await window.showInputDialog({
        title: tr("clio_write_track_menu"),
        message: tr("clio_write_track_author_message"),
        defaultValue: remembered,
      });
      return answer == null ? null : String(answer).trim();
    },
  });
  entry.session = session;
  c.viewBtn.hidden = false;
  c.zoomBtn.hidden = false;
  let surface: ClioWriteSurface;
  try {
    surface = mountSurface(c, ed, session, { fileName, mountedName, record });
  } catch (error) {
    session.close();
    console.warn("ClioWrite: mount", error);
    drawEmpty();
    return { ok: false, reason: "mount-failed" };
  }
  entry.surface = surface;
  const mounted: ActiveDocumentEntry = { record, mountedName, fileName, session, surface };
  active = mounted;
  // 交给 Clio… greys while this document is not a project document yet (a
  // new or imported file); window-manager reads the window's cwf marker.
  if (record?.source?.kind === "project") delete win.dataset.cwf;
  else win.dataset.cwf = "n";
  session.subscribe(syncMenuMarks);
  sizeToPaper(c, session); // S3: the newly opened document's window opens at its paper's width
  surface.focus();
  // N11: the desk clipboard module rides along with the document, so the
  // first copy's capture listener finds it present.
  if (typeof window.AISystem6EnsureClioworksClipboard === "function")
    window.AISystem6EnsureClioworksClipboard().catch(() => {});
  if (typeof deskWindow.updateMenuState === "function") {
    try {
      deskWindow.updateMenuState();
    } catch (error) {
      /* next redraw */
    }
  }
  return { ok: true };
}

/* S3 (Window board ③): a newly opened document's window is as wide as its paper —
     an A4 file opens one A4 wide, so a table laid out on the page no longer runs
     past the right edge — plus the window's own frame, and the rail when it is
     open; never wider than the desk. A window the writer placed or sized keeps
     its frame, and so does a phone's full-screen page (its CSS owns the frame). */

function sizeToPaper(c: ClioWriteChrome, session: ClioWriteSession): void {
  const win = c.win;
  const desk =
    window.document && window.document.querySelector ? window.document.querySelector<HTMLElement>(".desktop") : null;
  if (!win || !win.classList || win.dataset.userPositioned === "true" || win.classList.contains("is-mobile-fullscreen"))
    return;
  const scrollerWidth = c.scroller.clientWidth;
  const winWidth = win.offsetWidth;
  if (!(scrollerWidth > 80) || !(winWidth > 0)) return;
  const geo = session.pageGeometry();
  // The page view's own 页宽 margin (layout.js zoomFor: the scroller less 36px) fits it at 100%.
  const paper = Math.ceil((Number(geo.widthPx) || 0) + 36);
  const rail = c.rail && c.rail.isOpen() ? c.rail.root.offsetWidth || 0 : 0;
  const deskWidth = (desk && desk.clientWidth) || window.innerWidth || 0;
  const target = Math.min(paper + (winWidth - scrollerWidth) + rail, deskWidth - 32);
  if (!(target > 0) || Math.abs(target - winWidth) < 2 || target < 320) return;
  if (typeof deskWindow.setInlineStyleValue === "function")
    deskWindow.setInlineStyleValue(win, "width", `${Math.round(target)}px`);
  else win.style.setProperty("width", `${Math.round(target)}px`);
  if (typeof deskWindow.clampWindowToViewport === "function") deskWindow.clampWindowToViewport(win);
}

function unmountActive() {
  const entry = active;
  if (!entry) return;
  active = null;
  entry.surface.unmount();
  entry.session.close();
  drawEmpty();
  if (typeof deskWindow.updateMenuState === "function") {
    try {
      deskWindow.updateMenuState();
    } catch (error) {
      /* next redraw */
    }
  }
}

/** Three choices, default Cancel, Esc = Cancel. Never closes silently over unsaved work. */
async function closeDocument() {
  const entry = active;
  if (!entry) return "clean";
  if (entry.surface.composingNow() || entry.session.saving) return "cancelled";
  if (!entry.session.isDirty()) {
    unmountActive();
    return "clean";
  }
  const answer =
    typeof window.showSystemModal === "function"
      ? await window.showSystemModal(tr("clio_stage_native_unsaved_close", entry.fileName), "confirm", {
          defaultAction: "cancel",
          confirmKey: "clio_stage_native_cmd_save",
          altKey: "clio_stage_native_dont_save",
        })
      : "cancel";
  if (active !== entry) return "cancelled";
  if (answer === "yes") {
    const out = await entry.surface.runSave();
    if (out.status !== "ok" || entry.session.isDirty()) return "cancelled";
    unmountActive();
    return "saved";
  }
  if (answer === "no") {
    // The edits live only in the in-memory model; dropping it is the discard.
    if (entry.record && entry.record.liveAdapter === entry.session.adapter) entry.record.liveAdapter = null;
    unmountActive();
    return "discarded";
  }
  return "cancelled";
}

/* ------------------------------------------------- the desk's menu bar */
// action -> [command id, key shown in the menu, label key]

const MENU_COMMANDS = Object.freeze({
  "clio-write-save": ["file.save", "s", "clio_stage_native_cmd_save"],
  "clio-write-revert": ["file.revert", "", "clio_stage_native_cmd_revert"],
  "clio-write-undo": ["edit.undo", "z", "undo"],
  "clio-write-redo": ["edit.redo", "y", "redo"],
  "clio-write-comment": ["comments.open", "m", "clio_stage_native_cmd_comment"],
  "clio-write-revisions": ["revisions.open", "", "clio_write_revisions_menu"],
  // N13b: the 「记录修订」 check row beside 修订….
  "clio-write-track": ["revisions.track", "", "clio_write_track_menu"],
  // 比较→修订: the compare windoid, beside the revisions rows it feeds.
  "clio-write-compare": ["compare.open", "", "clio_write_compare_menu"],
  "clio-write-word-count": ["word-count.open", "", "clio_write_word_count_menu"],
  "clio-write-find": ["find.open", "f", "clioworks_find_replace_menu"],
  "clio-write-find-next": ["find.next", "g", "find_next"],
  // N10: the picture insert, one named step; 换图… is the selected picture's own row.
  "clio-write-insert-image": ["insert.image", "", "clio_write_insert_image_menu"],
  // N2c: 插入 menu — the header, the footer and the page number.
  "clio-write-insert-header": ["insert.header", "", "clio_write_insert_header"],
  "clio-write-insert-footer": ["insert.footer", "", "clio_write_insert_footer"],
  "clio-write-insert-page-number": ["insert.page-number", "", "clio_write_insert_page_number"],
  "clio-write-replace-image": ["image.replace", "", "clio_write_replace_image"],
  // N10 第二阶段: the table's structure, the 表格 menu (D1: it lived only in the 命令… pop-up).
  "clio-write-table-row-above": ["table.row-above", "", "clio_write_table_insert_row_above"],
  "clio-write-table-row-below": ["table.row-below", "", "clio_write_table_insert_row_below"],
  "clio-write-table-column-left": ["table.column-left", "", "clio_write_table_insert_column_left"],
  "clio-write-table-column-right": ["table.column-right", "", "clio_write_table_insert_column_right"],
  "clio-write-table-delete-row": ["table.delete-row", "", "clio_write_table_delete_row"],
  "clio-write-table-delete-column": ["table.delete-column", "", "clio_write_table_delete_column"],
  // N2b: the read-only page view; printing and the PDF export ride the same road.
  "clio-write-view-pages": ["view.pages", "", "clio_write_view_pages"],
  "clio-write-view-flow": ["view.flow", "", "clio_write_view_flow"],
  "clio-write-print": ["file.print", "p", "clio_write_menu_print"],
  "clio-write-export-pdf": ["file.export-pdf", "", "clio_write_menu_export_pdf"],
  // 邮件合并: the File menu's one row; the lazy dialog rides config.js's loader.
  "clio-write-mail-merge": ["file.mail-merge", "", "clioworks_mail_merge_menu"],
  "clio-write-heading-1": ["format.heading.1", "", "clio_write_style_heading_1"],
  "clio-write-heading-2": ["format.heading.2", "", "clio_write_style_heading_2"],
  "clio-write-heading-3": ["format.heading.3", "", "clio_write_style_heading_3"],
  "clio-write-body": ["format.heading.0", "", "clio_write_style_body"],
  "clio-write-bold": ["format.bold", "b", "clio_write_bold"],
  "clio-write-italic": ["format.italic", "i", "clio_write_italic"],
  "clio-write-underline": ["format.underline", "u", "clio_write_underline"],
  "clio-write-bullets": ["format.list.bullet", "", "clio_write_bullets"],
  "clio-write-numbering": ["format.list.number", "", "clio_write_numbering"],
} as const);

// The table rows answer while the caret is outside a table too: greyed, with
// their own reason (先在表格里点一下), instead of vanishing from the 表格 menu.
const listed = (commandId: string): boolean =>
  !!active &&
  (commandId.startsWith("edit.") ||
    commandId.startsWith("table.") ||
    active.session.commands().some((command) => command.id === baseId(commandId)));

function syncMenuMarks() {
  if (!active || !window.document) return;
  const s = active.session;
  const level = s.headingLevel();
  const list = s.listKind();
  const marks = {
    "clio-write-view-pages": s.view === "pages",
    "clio-write-view-flow": s.view === "flow",
    "clio-write-heading-1": level === 1,
    "clio-write-heading-2": level === 2,
    "clio-write-heading-3": level === 3,
    "clio-write-body": level === 0,
    "clio-write-bullets": list === "bullet",
    "clio-write-numbering": list === "number",
    "clio-write-track": s.trackingOn(),
  };
  for (const [action, value] of Object.entries(marks)) {
    window.document.querySelectorAll(`[data-app-menu] [data-action="${action}"]`).forEach((button) => {
      button.classList.toggle("is-checked", !!value);
    });
  }
  // Edit › Undo names the step it takes back (「撤销键入」); a 「全部替换 N 处」
  // keeps its count (editHistory's undoLabelArgs feeds the translation).
  for (const [action, getter, plain] of [
    ["clio-write-undo", "undoLabel", "undo"],
    ["clio-write-redo", "redoLabel", "redo"],
  ] as const) {
    const step = s.editHistory[getter]();
    const argsGetter = s.editHistory[`${getter}Args`];
    const args = typeof argsGetter === "function" ? argsGetter() : [];
    const text = step ? tr(`${plain}_step`, tr(step, ...args)) : tr(plain);
    window.document.querySelectorAll<HTMLElement>(`[data-app-menu] [data-action="${action}"]`).forEach((row) => {
      if (!(typeof writeShortcutRowLabel === "function" && writeShortcutRowLabel(row, text))) row.textContent = text;
    });
  }
}

const menuCommand = (commandId: string) => ({
  handler: () => (active ? active.surface.runCommand(commandId) : null),
  isAvailable: () => {
    syncMenuMarks();
    if (!active || !listed(commandId)) return false;
    return active.session.commandState(commandId).enabled;
  },
  unavailableReason: () =>
    active ? active.session.commandState(baseId(commandId)).reason || "" : tr("clio_write_reason_no_document"),
});

const menuRow = (action: keyof typeof MENU_COMMANDS) => ({
  type: "item",
  action,
  labelKey: MENU_COMMANDS[action][2],
  conditionId: action,
  ...(MENU_COMMANDS[action][1] ? { shortcutId: action } : {}),
});

const sep = { type: "separator" };

const editRow = (action: string, labelKey: string, shortcutId?: string) => ({
  type: "item",
  action,
  labelKey,
  conditionId: action,
  ...(shortcutId ? { shortcutId } : {}),
});

function menuDefinitions() {
  return [
    // N4: 新建… (⌘N) makes a new Office document (a blank 文稿 by default
    // here); 存为文具… marks the open document a stationery pad. Both are
    // the desk's commands (actions.js), not this session's.
    {
      id: "file",
      labelKey: "menu_file",
      items: [
        editRow("new-office-document", "office_new_blank", "new-office-document"),
        menuRow("clio-write-save"),
        editRow("clio-write-save-as", "clioworks_save_as", "clio-write-save-as"),
        menuRow("clio-write-revert"),
        editRow("office-save-as-stationery", "office_save_as_stationery"),
        editRow("hand-to-clio", "hand_to_clio"),
        sep,
        menuRow("clio-write-mail-merge"),
        menuRow("clio-write-print"),
        menuRow("clio-write-export-pdf"),
        sep,
        editRow("close-active-window", "close", "close-window"),
      ],
    },
    // N10: 插入图片… sits with the clipboard verbs it shares a path with (a
    // pasted screenshot takes the same step); 换图… is the picture's own row.
    {
      id: "edit",
      labelKey: "menu_edit",
      items: [
        menuRow("clio-write-undo"),
        menuRow("clio-write-redo"),
        sep,
        editRow("cut", "cut", "cut"),
        editRow("copy", "copy", "copy"),
        editRow("paste", "paste", "paste"),
        editRow("select-all", "select_all", "select-all"),
        sep,
        menuRow("clio-write-insert-image"),
        menuRow("clio-write-replace-image"),
        sep,
        menuRow("clio-write-find"),
        menuRow("clio-write-find-next"),
      ],
    },
    {
      id: "insert",
      labelKey: "menu_insert",
      items: [
        menuRow("clio-write-insert-header"),
        menuRow("clio-write-insert-footer"),
        menuRow("clio-write-insert-page-number"),
      ],
    },
    { id: "view", labelKey: "menu_view", items: [menuRow("clio-write-view-flow"), menuRow("clio-write-view-pages")] },
    {
      id: "format",
      labelKey: "menu_format",
      items: [
        menuRow("clio-write-heading-1"),
        menuRow("clio-write-heading-2"),
        menuRow("clio-write-heading-3"),
        menuRow("clio-write-body"),
        sep,
        menuRow("clio-write-bold"),
        menuRow("clio-write-italic"),
        menuRow("clio-write-underline"),
        sep,
        menuRow("clio-write-bullets"),
        menuRow("clio-write-numbering"),
      ],
    },
    {
      id: "table",
      labelKey: "menu_table",
      items: [
        menuRow("clio-write-table-row-above"),
        menuRow("clio-write-table-row-below"),
        menuRow("clio-write-table-column-left"),
        menuRow("clio-write-table-column-right"),
        sep,
        menuRow("clio-write-table-delete-row"),
        menuRow("clio-write-table-delete-column"),
      ],
    },
    // S5: 审阅 — 修订 · 批注 · 比较 · 字数统计 in the order every ClioWorks window keeps.
    {
      id: "review",
      labelKey: "menu_review",
      items: [
        menuRow("clio-write-revisions"),
        menuRow("clio-write-comment"),
        menuRow("clio-write-compare"),
        menuRow("clio-write-word-count"),
        sep,
        menuRow("clio-write-track"),
      ],
    },
    ...(typeof window.windowMenu === "function" ? [window.windowMenu()] : []),
  ];
}

// Save As… (N0) is the host's, not the session's: the open document becomes
// a new Project Hard Disk file, or a download. ⇧⌘S reaches it through the
// desk's shortcut table while ClioWrite is in front (keyCommand leaves ⇧S alone).
// The copy carries the ledger: its words are the same AI words, so they stay
// marked until the writer rewrites them. The copy takes the live document
// (and its unsaved edits) with it, so the source's live ledger is let go and
// its next open reads what it stored.

async function saveAs(entry: ActiveDocumentEntry): Promise<HostSaveAsResult> {
  const ledger = ledgerOf(entry.record);
  const result = await nativeHost().saveNativeDocumentAs(entry.mountedName, ledger ? { aiText: ledger } : {});
  const agent = window.AISystem6ClioWriteAgentDelivery as AgentDeliveryGlobal | undefined;
  // forgetLedger keys by the record's id; without one there is nothing stored to forget.
  if (
    result &&
    result.ok &&
    result.destination === "project" &&
    entry.record.id != null &&
    agent &&
    typeof agent.forgetLedger === "function"
  )
    agent.forgetLedger(entry.record.id);
  return result;
}

const saveAsCommand = {
  handler: () => (active && fn(nativeHost(), "saveNativeDocumentAs") ? saveAs(active) : null),
  isAvailable: () =>
    !!active && !active.session.saving && !active.session.composing && fn(nativeHost(), "saveNativeDocumentAs"),
  unavailableReason: () => (active ? "" : tr("clio_write_reason_no_document")),
};

// Focus outside the document (the title bar, the status bar) still reaches the keys
// while ClioWrite is in front. Capture phase, so the desk's Minimize (⌘M) finds the
// event handled; never while an input method is composing.
const writeWindowInFront = () => {
  const win = window.document && window.document.querySelector(".window.is-active[data-window]");
  return !!win && (win as HTMLElement).dataset.window === "clioWrite";
};

export function installClioWriteModule(): void {
  if (window.AISystem6ClioWrite) return;

  if (window.document && fn(window.document, "addEventListener")) {
    window.document.addEventListener(
      "keydown",
      (event) => {
        if (!active || event.defaultPrevented || event.isComposing || event.keyCode === 229 || active.session.composing)
          return;
        if (!commandKey(event) || event.altKey) return;
        if (window.document.body && window.document.body.classList.contains("has-system-modal")) return;
        if (!writeWindowInFront()) return;
        const target = asElement(event.target);
        if (target?.closest(".cw-scroller, textarea, input")) return;
        const id = keyCommand(active.session, event);
        if (!id || id.startsWith("format.")) return;
        event.preventDefault();
        active.surface.runCommand(id);
      },
      true,
    );
  }

  window.renderClioWriteLanguage = renderClioWriteLanguage;
  window.AISystem6ClioWrite = Object.freeze({
    open: openDocument,
    close: closeDocument,
    attach: drawEmpty,
    current: () =>
      active ? { mountedName: active.mountedName, view: active.session.view, dirty: active.session.isDirty() } : null,
    hasUnsaved: () => !!active && active.session.isDirty(),
    // M2.6: ClioTalk's document panel resolved revisions on this adapter (through
    // the review module's take); the open window settles its chrome as the
    // 修订 list's own apply does. False when the adapter is not the mounted one.
    settleExternalEdit: (adapter: QuireAdapter) => {
      if (!active || !adapter || active.session.adapter !== adapter) return false;
      active.session.noteExternalEdit();
      active.surface.redraw();
      active.surface.syncCaret();
      active.surface.afterHistory();
      return true;
    },
    // The Edit menu's history while a document is mounted (registerEditHistory below).
    editHistory: () => (active ? active.session.editHistory : null),
    // N3: the surface the shared 查找 / 替换 windoid acts through, or null.
    findContext: () =>
      active && active.surface && typeof active.surface.findContext === "function"
        ? active.surface.findContext()
        : null,
    // N10: the picture insert the 插入 › 图片… row and a clipboard screenshot take.
    insertImage: (file: ImageFileLike, label?: string) =>
      active && active.surface && typeof active.surface.insertImageFile === "function"
        ? active.surface.insertImageFile(file, label)
        : { status: "failed", reason: "unavailable" },
    // N10 补缺: the picture replace the selected picture's 换图… row takes.
    replaceImage: (file: ImageFileLike) =>
      active && active.surface && typeof active.surface.replaceImageFile === "function"
        ? active.surface.replaceImageFile(file)
        : { status: "failed", reason: "unavailable" },
    listed,
    commandState: (commandId: string) => (active ? active.session.commandState(baseId(commandId)) : null),
    createSession,
    describe,
    gateInput,
    stepKey,
    groupComments,
    // N13b: the 修订 windoid's 「署名…」 button asks and remembers the
    // revision author's name (the toggle itself only asks the first time).
    renameRevisionAuthor,
    // 比较→修订: the compare windoid reads the remembered revision name the
    // same way (a first compare with none remembered asks once through the
    // same dialog), so its stamps carry the name the revisions list shows.
    revisionAuthor,
    // N2b: the paper metrics (pure sect read; the page view's strip draws them).
    pageMetrics: pageMetricsFrom,
    // N13b bridge: the lazy review (N13a) and word-count (N15b) windoids build
    // through this window's own windoid maker; without it on the API their
    // open() returned before ever drawing.
    createWindoid,
  });

  window.AISystem6ClioWriteLoaded = true;

  if (typeof registerEditHistory === "function")
    registerEditHistory(
      "clioWrite",
      () => (window.AISystem6ClioWrite as { editHistory(): EditHistoryApi | null } | undefined)?.editHistory() || null,
    );

  if (typeof keyboardShortcutRegistry !== "undefined" && Array.isArray(keyboardShortcutRegistry)) {
    for (const [action, [, key, labelKey]] of Object.entries(MENU_COMMANDS)) {
      if (!key || keyboardShortcutRegistry.some((entry) => entry.id === action)) continue;
      // Shown in the menus; the keys themselves are taken by the surface while ClioWrite is in front.
      keyboardShortcutRegistry.push({
        id: action,
        key,
        ...(key === "m" ? { code: "KeyM" } : {}),
        action,
        display: "⌘" + key.toUpperCase(),
        labelKey,
        dispatch: false,
        scope: ["clioWrite"],
      });
    }
    if (!keyboardShortcutRegistry.some((entry) => entry.id === "clio-write-save-as")) {
      keyboardShortcutRegistry.push({
        id: "clio-write-save-as",
        key: "s",
        shift: true,
        action: "clio-write-save-as",
        display: "⇧⌘S",
        labelKey: "clioworks_save_as",
        keyCaps: true,
        scope: ["clioWrite"],
      });
    }
  }

  if (window.AISystem6Runtime && fn(window.AISystem6Runtime, "registerApplication")) {
    try {
      window.AISystem6Runtime.registerApplication({
        id: "clioWrite",
        windowName: "clioWrite",
        mount: drawEmpty,
        restore: drawEmpty,
        commands: {
          "open-clio-write": {
            handler: () =>
              typeof window.AISystem6WindowManager?.openWindow === "function"
                ? window.AISystem6WindowManager.openWindow("clioWrite")
                : null,
            isAvailable: () => true,
          },
          ...Object.fromEntries(
            Object.entries(MENU_COMMANDS).map(([action, [commandId]]) => [action, menuCommand(commandId)]),
          ),
          "clio-write-save-as": saveAsCommand,
        },
      });
    } catch (error) {
      /* registered by an earlier load */
    }
  }

  if (fn(window, "AISystem6RegisterApplicationMenuSet"))
    window.AISystem6RegisterApplicationMenuSet?.("clioWrite", menuDefinitions());

  installWindow();
}
