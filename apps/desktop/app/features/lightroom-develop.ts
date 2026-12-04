// @ts-check
import { activeProjectId, activeTextFileId, chatFiles, currentLanguage, refreshSystemSelectControls, teachTextBodyInput } from "../../app.ts";
import { showInputDialog } from "../core/modal.ts";
import { normalizeQuickDraftRecord, titleFromBody } from "../core/quick-draft-workspace.ts";
import type { DarkroomPreset } from "../core/darkroom-develop.ts";
import { registerEditHistory, resolveMenuContextWindow, updateMenuState } from "../core/window-manager.ts";
import { saveTextDocument } from "./documents-chat.ts";
import { markDeskDirty } from "../core/persistence-status.ts";
import { getActiveProject, markProjectTabsDirty } from "./project-disk.ts";
import { tr } from "../core/config.ts";
import { renderDocuments } from "../windows/windows/documents/window.ts";
import { setLightroomStatus } from "../windows/windows/quick-draft-composition/window.ts";
import { quickDraftPreviewIsOpen, setQuickDraftDisplayMode } from "../windows/windows/quick-draft-editor/window.ts";
import { textExcerpt } from "../windows/windows/quick-draft-intake/model.ts";

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    lightroomActionState(record?: QuickDraftRecord | null): QuickDraftActionState;
    lightroomApplyBody(
      body: string,
      options?: { operation?: string; previousBody?: string | null; decision?: QuickDraftWriteDecision },
    ): Promise<{ ok: boolean; reason?: string }>;
    lightroomApplyPreset(id?: string): Promise<boolean>;
    lightroomCompare: QuickDraftDarkroomCompareState;
    lightroomCopySettingsTo(documentId?: string): Promise<boolean>;
    lightroomHistoryRead(): Record<string, unknown> | null;
    lightroomNameVersion(id?: string): Promise<boolean>;
    lightroomNegativeReport(record?: QuickDraftRecord | null): Record<string, unknown> | null;
    lightroomPaneSelection(): { ranges: QuickDraftLineRange[]; reason?: string; text?: string };
    lightroomPeekEnd(): void;
    lightroomPeeking: boolean;
    lightroomRecordStep(label: string, before: Record<string, unknown> | null): boolean;
    lightroomReshoot(): Promise<boolean>;
    lightroomSavePreset(): Promise<boolean>;
    lightroomSetBypass(on?: boolean): Promise<boolean>;
    lightroomSetCompare(next?: Partial<QuickDraftDarkroomCompareState>): void;
    lightroomSetSolo(kind?: string): Promise<void> | void;
    lightroomTouch(): void;
    noteLightroomRun(): void;
    renderLightroomOverlayPane(): boolean;
  }
}

(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  Object.defineProperty(window, "lightroomSoloKind", { get: () => lightroomSoloKind, set: (value) => { lightroomSoloKind = value; }, configurable: true });
  Object.defineProperty(window, "lightroomCompare", { get: () => lightroomCompare, set: (value) => { lightroomCompare = value; }, configurable: true });
  Object.defineProperty(window, "lightroomPeeking", { get: () => lightroomPeeking, set: (value) => { lightroomPeeking = value; }, configurable: true });
  (window as LightroomSeamGlobals).lightroomTouch = lightroomTouch;
  (window as LightroomSeamGlobals).lightroomApplyBody = lightroomApplyBody;
  (window as LightroomSeamGlobals).lightroomHistoryRead = lightroomHistoryRead;
  (window as LightroomSeamGlobals).lightroomRecordStep = lightroomRecordStep;
  (window as LightroomSeamGlobals).lightroomActionState = lightroomActionState;
  (window as LightroomSeamGlobals).lightroomNegativeReport = lightroomNegativeReport;
  (window as LightroomSeamGlobals).lightroomReshoot = lightroomReshoot;
  (window as LightroomSeamGlobals).lightroomNameVersion = lightroomNameVersion;
  (window as LightroomSeamGlobals).noteLightroomRun = noteLightroomRun;
  (window as LightroomSeamGlobals).lightroomSetSolo = lightroomSetSolo;
  (window as LightroomSeamGlobals).lightroomSetCompare = lightroomSetCompare;
  (window as LightroomSeamGlobals).renderLightroomOverlayPane = renderLightroomOverlayPane;
  (window as LightroomSeamGlobals).lightroomPeekEnd = lightroomPeekEnd;
  (window as LightroomSeamGlobals).lightroomSavePreset = lightroomSavePreset;
  (window as LightroomSeamGlobals).lightroomApplyPreset = lightroomApplyPreset;
  (window as LightroomSeamGlobals).lightroomCopySettingsTo = lightroomCopySettingsTo;
  (window as LightroomSeamGlobals).lightroomSetBypass = lightroomSetBypass;
  (window as LightroomSeamGlobals).lightroomPaneSelection = lightroomPaneSelection;
/**
 * The window names this file installs for other files to read as bare globals.
 * The values are opaque at the assignment site; types/seam-exports.d.ts carries
 * the signatures the rest of the desk reads.
 */
type LightroomSeamGlobals=Record<"lightroomTouch"|"lightroomApplyBody"|"lightroomHistoryRead"|"lightroomRecordStep"|"lightroomActionState"|"lightroomNegativeReport"|"lightroomReshoot"|"lightroomNameVersion"|"noteLightroomRun"|"lightroomSetSolo"|"lightroomSetCompare"|"renderLightroomOverlayPane"|"lightroomPeekEnd"|"lightroomSavePreset"|"lightroomApplyPreset"|"lightroomCopySettingsTo"|"lightroomSetBypass"|"lightroomPaneSelection",unknown>;

// 文字亮室 — the develop model, wired to the window.
//
// The pure parts (who may write, presets, what a layer changed) are in
// app/core/darkroom-develop.js and app/core/darkroom-record.js. This file is
// everything that needs a window around it:
//
//   - writing a developed text back through the window that holds the pen,
//   - the darkroom's own history (⌘Z), kept apart from the version list and
//     from the film strip that shows it,
//   - the stale-negative banner and the re-shoot,
//   - "just this layer", and the before/after compare with its held peek,
//   - presets, and settings carried to another document,
//   - the automatic version taken on leaving a document,
//   - and the one place Preview and Develop decide what they mean.
//
// It loads after quick-draft-composition.js and reads the globals the rest of
// the Quick Draft chain declares. Everything it needs from the page it asks for
// at call time, so it is inert in a context with no window.

/**
 * A write decision as DraftDesk reports it; the darkroom reads only these
 * three fields.
 */
interface LightroomWriteDecision {
canWrite: boolean;
path: string;
reason: string;
}

/**
 * The darkroom as history records it: the text a develop wrote, the layer
 * settings, and where the negative and the composite came from.
 */
interface LightroomSnapshot {
body?: string;
settings: Record<string,unknown>;
negative?: unknown;
negativeUpdatedAt?: unknown;
composite?: unknown;
currentKey?: unknown;
generatedAt?: unknown;
modelDelivered?: unknown;
modelDeliveredAt?: unknown;
chainBase?: unknown;
}

/**
 * One step of this sitting's darkroom history, as the compare picker and the
 * undo guard read it.
 */
interface LightroomHistoryStep {
label: string;
body?: string;
after?: string;
}

/**
 * A stored version of a document's darkroom text.
 */
interface LightroomVersion {
createdAt?: string;
name?: string;
}

/**
 * One source the compare picker offers: a version, the negative, or a step.
 */
type LightroomCompareSource=Record<string,unknown>&{ id: string; kind: string; label: string; body: string; version?: LightroomVersion; };

/**
 * What setCompare may change.
 */
interface LightroomComparePatch {
on?: boolean;
mode?: string;
sourceId?: string;
}

/**
 * One side of a word-diff hunk, in UTF-16 offsets.
 */
interface WordDiffSpan {
start: number;
end: number;
}

/**
 * One word-diff hunk with the replaced span on each side.
 */
type WordDiffHunk=Record<string,unknown>&{ before: WordDiffSpan; after: WordDiffSpan; };

let lightroomVisitTouched = false;
let lightroomSoloKind = "";
let lightroomCompare = { on: false, mode: "side", sourceId: "" };
let lightroomPeeking = false;
const lightroomHistories = new Map();
const LIGHTROOM_PRESETS_KEY = "ai-system6-darkroom-presets";

// ---- Which document, which history ---------------------------------------------
function lightroomDocumentKey() {
  return `${typeof activeProjectId === "string" ? activeProjectId : ""}:${window.AISystem6DraftDesk?.lightroomSubjectDocumentId() || "draft"}`;
}

// The darkroom did something with this document this visit, so leaving keeps a
// version of it.
function lightroomTouch() {
  lightroomVisitTouched = true;
}

function lightroomSubjectChanged() {
  lightroomVisitTouched = false;
  lightroomSoloKind = "";
  lightroomCompare = { on: false, mode: lightroomCompare.mode, sourceId: "" };
  if (typeof lightroomRefreshChrome === "function") lightroomRefreshChrome();
}

// Whether the darkroom is the window the writer is using, for the commands that
// read a selection or a key. Asking the front window directly mistakes a floating
// accessory for the darkroom; the menu context resolves that the way the menu
// bar does.
function lightroomIsMenuContext() {
  const win = typeof resolveMenuContextWindow === "function" ? resolveMenuContextWindow() : null;
  return win?.dataset?.window === "lightroom";
}

function lightroomWindow() {
  return typeof window.AISystem6WindowManager?.getWindow === "function" ? window.AISystem6WindowManager.getWindow("lightroom") : null;
}

// ---- Writing a text back through its owner -------------------------------------------
// Quick Draft's own draft is written through Quick Draft's commit. A document
// TeachText holds is written through TeachText -- the textarea the writer sees,
// then TeachText's own save, which keeps its own revision. A document nobody is
// editing is written to its record with a revision. Never any other way: a
// window that does not hold the pen does not get to write.
async function lightroomApplyBody(body: string, { operation = "darkroom-develop", previousBody = null, decision = window.AISystem6DraftDesk?.lightroomWriteDecision() }: { operation?: string; previousBody?: string|null; decision?: LightroomWriteDecision; } = {}) {
  const next = String(body ?? "");
  if (!decision.canWrite) return { ok: false, reason: decision.reason };
  const before = previousBody === null ? window.AISystem6DraftDesk?.lightroomBodyText() : String(previousBody);
  if (decision.path === "draft") {
    if (window.refs.draft) window.refs.draft.value = next;
    const committed = await window.AISystem6DraftDesk?.commitQuickDraft({ workspace: { body: next } }, { captureForm: false });
    if (!committed.ok) {
      if (window.refs.draft) window.refs.draft.value = before;
      return { ok: false, reason: "save-failed" };
    }
    return { ok: true };
  }
  const documentId = window.AISystem6DraftDesk?.lightroomSubjectDocumentId();
  const file = lightroomSubjectFile();
  if (!file || !documentId) return { ok: false, reason: "missing" };
  if (decision.path === "editor") {
    if (typeof teachTextBodyInput === "undefined" || !teachTextBodyInput || activeTextFileId !== documentId) {
      return { ok: false, reason: "open-in-owner" };
    }
    teachTextBodyInput.value = next;
    // The same event typing raises, so the manuscript's own sync (the outline,
    // the tab, the Modified mark) runs exactly as it would for the writer.
    teachTextBodyInput.dispatchEvent(new Event("input", { bubbles: true }));
    // TeachText's save brings TeachText forward, and with a single application
    // in front that sends the darkroom away. The writer is developing here, so
    // the darkroom is put back where it was once the owner has saved.
    const darkroomWindow = (lightroomWindow() as HTMLElement);
    const wasOpen = Boolean(darkroomWindow && !darkroomWindow.classList.contains("is-hidden"));
    const bringBack = async () => {
      if (wasOpen && darkroomWindow.classList.contains("is-hidden") && typeof window.AISystem6WindowManager?.openWindow === "function") {
        await window.AISystem6WindowManager.openWindow("lightroom", { skipQuickDraftEntrypoint: true });
        renderLightroomSubject({ force: true });
      }
    };
    try {
      const saved = typeof saveTextDocument === "function" ? await saveTextDocument({ promptForFolder: false }) : false;
      if (saved === false) {
        teachTextBodyInput.value = before;
        teachTextBodyInput.dispatchEvent(new Event("input", { bubbles: true }));
        await bringBack();
        return { ok: false, reason: "save-failed" };
      }
    } catch {
      await bringBack();
      return { ok: false, reason: "save-failed" };
    }
    await bringBack();
    return { ok: true };
  }
  // path "record": the file is nobody's editor at the moment.
  const now = new Date().toISOString();
  file.body = next;
  file.updatedAt = now;
  if (typeof markDeskDirty === "function") markDeskDirty("chatFiles", file.id);
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  (project?.documentTabs || []).forEach((tab: ProjectDocumentTab) => {
    if (tab?.app === "teachText" && (tab.state?.activeTextFileId === file.id || tab.backing?.id === file.id)) {
      tab.state = { ...(tab.state || {}), body: next };
      tab.updatedAt = now;
    }
  });
  if (project && typeof markProjectTabsDirty === "function") markProjectTabsDirty(project);
  let saved = false;
  try {
    saved = typeof window.AISystem6DeskState?.saveDeskState === "function" ? await window.AISystem6DeskState.saveDeskState() : true;
  } catch {
    saved = false;
  }
  if (!saved) {
    file.body = before;
    return { ok: false, reason: "save-failed" };
  }
  if (typeof renderDocuments === "function") renderDocuments();
  return { ok: true };
}

// ---- History (⌘Z) ---------------------------------------------------------------------
// A step is the darkroom as it was before a change: the layer settings, the
// negative and the proof, and the text itself, because a develop that wrote
// back has to take the text back with it. Versions are a different thing -- a
// list the writer keeps and names, on disk -- and the film strip is only how
// that list is shown. Undo does not touch either.
function lightroomReadSnapshot() {
  const record = window.AISystem6DraftDesk?.darkroomOf();
  return {
    body: window.AISystem6DraftDesk?.lightroomBodyText(),
    settings: window.AISystem6DarkroomRecord ? structuredClone(record.settings || {}) : {},
    negative: record.negative || "",
    negativeUpdatedAt: record.negativeUpdatedAt || "",
    composite: record.composite || "",
    currentKey: record.currentKey || "",
    generatedAt: record.generatedAt || "",
    modelDelivered: record.modelDelivered || "",
    modelDeliveredAt: record.modelDeliveredAt || "",
    chainBase: record.chainBase || "",
  };
}

function lightroomHistoryRead() {
  return window.AISystem6EditHistory ? lightroomReadSnapshot() : null;
}

function lightroomSnapshotsEqual(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function lightroomHistoryEntry() {
  const kernel = window.AISystem6EditHistory;
  if (!kernel || typeof kernel.createEditHistory !== "function") return null;
  const key = lightroomDocumentKey();
  let entry = lightroomHistories.get(key);
  if (entry) return entry;
  entry = { past: [], future: [], pending: null, history: null };
  entry.history = kernel.createEditHistory({
    read: lightroomReadSnapshot,
    write: (snapshot: LightroomSnapshot) => lightroomWriteSnapshot(snapshot),
    limit: 100,
    equals: lightroomSnapshotsEqual,
    weigh: (snapshot: LightroomSnapshot) => JSON.stringify(snapshot).length,
    budget: 6000000,
    onChange: (event: { kind: string; label: string; }) => {
      if (event.kind === "record" && entry.pending) {
        entry.past.push({ label: event.label, body: entry.pending.body, after: "" });
        entry.future = [];
      } else if (event.kind === "undo") {
        const step = entry.past.pop();
        if (step) entry.future.push(step);
      } else if (event.kind === "redo") {
        const step = entry.future.pop();
        if (step) entry.past.push(step);
      } else if (event.kind === "clear") {
        entry.past = [];
        entry.future = [];
      }
    },
  });
  lightroomHistories.set(key, entry);
  return entry;
}

// Record a step whose "before" the caller took. Nothing is recorded for a
// change that changed nothing, and nothing for a write that failed -- the
// callers only get here after their commit landed.
function lightroomRecordStep(label: string, before: LightroomSnapshot) {
  const entry = lightroomHistoryEntry();
  if (!entry || !before) return false;
  if (lightroomSnapshotsEqual(before, lightroomReadSnapshot())) return false;
  lightroomVisitTouched = true;
  entry.pending = before;
  try {
    return entry.history.record(label, before);
  } finally {
    entry.pending = null;
    if (typeof updateMenuState === "function") updateMenuState();
  }
}

// Restoring a step has to put the darkroom's record back and, if the text
// moved, the text. The record goes in at once; the text goes through its owner,
// which is asynchronous and may refuse -- the guard on undo/redo below checks
// that before the history moves, so a refused write leaves the step in place.
function lightroomWriteSnapshot(snapshot: LightroomSnapshot) {
  const slot = window.AISystem6DraftDesk?.activeProjectQuickDraft({ create: false });
  if (!slot || !snapshot) return;
  const { body, ...fields } = snapshot;
  const composition = { ...window.AISystem6DraftDesk.darkroomOf(slot.record), ...fields };
  // A develop that wrote the draft back also moved the draft; one that only
  // changed the stack did not, and must not rewrite a body the writer has since
  // edited.
  const bodyMoved = typeof body === "string" && body !== window.AISystem6DraftDesk?.lightroomBodyText();
  quickDraftLastComposite = "";
  quickDraftLastCompositeKey = "";
  const decision = window.AISystem6DraftDesk?.lightroomWriteDecision();
  const patch: { workspace: { composition: Record<string,unknown>; body?: string; title?: string; }; } = { workspace: { composition } };
  if (bodyMoved && decision.path === "draft") {
    if (window.refs.draft) window.refs.draft.value = body;
    patch.workspace.body = body;
    patch.workspace.title = titleFromBody(body);
  }
  void window.AISystem6DraftDesk?.commitQuickDraft(patch, { captureForm: false }).then((committed: { ok: boolean; record?: QuickDraftRecord; }) => {
    if (committed.ok) window.AISystem6DraftDesk?.renderQuickDraft(committed.record);
    else setLightroomStatus(tr("quick_draft_save_failed"));
  });
  if (bodyMoved && decision.path !== "draft") {
    void lightroomApplyBody(body, { operation: "darkroom-undo", decision }).then((result) => {
      if (result.ok) {
        window.AISystem6DraftDesk?.renderQuickDraft(window.AISystem6DraftDesk?.activeProjectQuickDraft({ create: false })?.record);
      } else {
        setLightroomStatus(tr("lightroom_write_failed"));
      }
    });
  }
}

// Undo and Redo as Edit > Undo sees them. The kernel moves its stacks before it
// writes, so a restore that would need the document's pen and cannot have it is
// refused here, before anything has moved.
function lightroomEditHistory() {
  const entry = lightroomHistoryEntry();
  if (!entry) return null;
  const refusedFor = (targetBody: unknown) => {
    if (typeof targetBody !== "string" || targetBody === window.AISystem6DraftDesk?.lightroomBodyText()) return false;
    const decision = window.AISystem6DraftDesk?.lightroomWriteDecision();
    if (decision.canWrite) return false;
    const message = window.lightroomWriteNotice(decision);
    setLightroomStatus(message);
    return true;
  };
  return {
    undo() {
      const step = entry.past[entry.past.length - 1];
      if (!step || refusedFor(step.body)) return false;
      step.after = window.AISystem6DraftDesk?.lightroomBodyText();
      const done = entry.history.undo();
      if (done) {
        quickDraftLastComposite = "";
        quickDraftLastCompositeKey = "";
        lightroomRefreshChrome();
      }
      return done;
    },
    redo() {
      const step = entry.future[entry.future.length - 1];
      if (!step || refusedFor(step.after)) return false;
      const done = entry.history.redo();
      if (done) lightroomRefreshChrome();
      return done;
    },
    canUndo: () => entry.history.canUndo(),
    canRedo: () => entry.history.canRedo(),
    undoLabel: () => entry.history.undoLabel(),
    redoLabel: () => entry.history.redoLabel(),
  };
}

// The steps of this sitting, oldest first, for the compare picker.
function lightroomHistorySteps() {
  const entry = lightroomHistories.get(lightroomDocumentKey());
  return entry ? entry.past.map((step: LightroomHistoryStep) => ({ label: tr(step.label), body: step.body })) : [];
}

if (typeof registerEditHistory === "function") {
  const lightroomHistoryApi = {
    undo: () => lightroomEditHistory()?.undo(),
    redo: () => lightroomEditHistory()?.redo(),
    canUndo: () => Boolean(lightroomEditHistory()?.canUndo()),
    canRedo: () => Boolean(lightroomEditHistory()?.canRedo()),
    undoLabel: () => lightroomEditHistory()?.undoLabel() || "",
    redoLabel: () => lightroomEditHistory()?.redoLabel() || "",
  };
  registerEditHistory("lightroom", () => lightroomHistoryApi);
}

// ---- Preview and Develop mean one thing ----------------------------------------------
// The footer keys and the menu rows used to disagree: under the Content track
// the keys ran that track's rewrite and the menu ran the layers. Both call
// these, and both ask lightroomActionState whether they may.
function lightroomPreview() {
  if (typeof window.quickDraftTrackOwnsPaper === "function" && window.quickDraftTrackOwnsPaper()) {
    return generateQuickDraftTraffic({ force: true });
  }
  return applyAdjustmentLayers();
}

function lightroomDevelop() {
  if (typeof quickDraftTrackShouldDevelop === "function" && quickDraftTrackShouldDevelop()) {
    return developQuickDraftTraffic();
  }
  return developAdjustmentLayers();
}

/**
 * Whether Preview and Develop are available, and why not. One answer for the
 * footer keys, the menu rows and the commands they fire.
 */
function lightroomActionState(record = window.AISystem6DraftDesk?.activeProjectQuickDraft({ create: false })?.record) {
  const normalized = normalizeQuickDraftRecord(record);
  const subjectBody = window.AISystem6DraftDesk?.lightroomBodyText();
  const hasBody = Boolean(String((window.lightroomSubject ? subjectBody : (subjectBody || normalized.workspace.body)) || "").trim());
  const enabled = enabledAdjustmentLayers(record).length > 0;
  const trackOwns = typeof window.quickDraftTrackOwnsPaper === "function" && window.quickDraftTrackOwnsPaper();
  const trackReady = typeof quickDraftTrackShouldDevelop === "function" && quickDraftTrackShouldDevelop();
  const trackBusy = Boolean(typeof quickDraftTrackBusy !== "undefined" && quickDraftTrackBusy);
  const decision = window.AISystem6DraftDesk?.lightroomWriteDecision();
  const modelAvailable = window.quickDraftModelAvailable();
  const composite = currentCompositeState(normalized);
  const proof = trackOwns ? trackReady : (enabled && composite.ready && composite.proof);
  const previewReason = !hasBody
    ? "balloon_qd_darkroom_needs_body"
    : !modelAvailable
      ? "balloon_disabled_menu_model"
      : !trackOwns && !enabled
        ? "balloon_qd_preview_needs_layer"
        : "";
  const stale = !trackOwns && window.AISystem6DarkroomRecord.darkroomNegativeState(window.AISystem6DarkroomRecord.migrateDarkroomRecord(window.AISystem6DraftDesk?.darkroomOf(record)), subjectBody).state === "stale";
  const developReason = !decision.canWrite
    ? "balloon_qd_darkroom_readonly"
    : !hasBody
      ? "balloon_qd_darkroom_needs_body"
      : !trackOwns && !enabled
        ? "balloon_qd_preview_needs_layer"
        : stale
          ? "lightroom_develop_stale"
          : !proof
            ? "balloon_qd_develop_needs_preview"
            : "";
  return {
    hasBody,
    enabled,
    trackOwns,
    proof,
    decision,
    preview: { available: !previewReason && !(trackOwns && trackBusy), reason: previewReason },
    develop: { available: !developReason && !(trackOwns && trackBusy), reason: developReason },
  };
}

// ---- Stale negative and re-shoot ----------------------------------------------------------
function lightroomNegativeReport(record = window.AISystem6DraftDesk?.activeProjectQuickDraft({ create: false })?.record) {
  return window.AISystem6DarkroomRecord.darkroomNegativeState(window.AISystem6DarkroomRecord.migrateDarkroomRecord(window.AISystem6DraftDesk?.darkroomOf(record)), window.AISystem6DraftDesk?.lightroomBodyText());
}

async function lightroomReshoot() {
  const slot = window.AISystem6DraftDesk?.activeProjectQuickDraft();
  const task = window.AISystem6DraftDesk?.createQuickDraftAsyncTask({ create: false });
  if (!slot || !task) {
    setLightroomStatus(tr("quick_draft_no_project"));
    return false;
  }
  const body = window.AISystem6DraftDesk?.lightroomBodyText();
  const before = lightroomReadSnapshot();
  const result = window.AISystem6DarkroomRecord.reshootDarkroomNegative(window.AISystem6DarkroomRecord.migrateDarkroomRecord(window.AISystem6DraftDesk?.darkroomOf(slot.record)), body, {
    id: String(stableId("version") || ""),
  });
  if (result.refused) {
    setLightroomStatus(tr("quick_draft_empty_body"));
    return false;
  }
  quickDraftLastComposite = "";
  quickDraftLastCompositeKey = "";
  const committed = await task.commit({ workspace: { composition: result.record } }, { captureForm: false });
  if (!committed.ok) {
    setLightroomStatus(tr("quick_draft_save_failed"));
    return false;
  }
  lightroomSoloKind = "";
  window.AISystem6DraftDesk?.renderQuickDraft(committed.record);
  lightroomRecordStep("edit_step_reshoot", before);
  setLightroomStatus(tr("lightroom_reshoot_done"));
  window.noteLightroomReceipt("lightroom_reshoot");
  return true;
}

// ---- Versions: named, kept, and left behind -------------------------------------------------
async function lightroomNameVersion(id = "") {
  const slot = window.AISystem6DraftDesk?.activeProjectQuickDraft();
  const task = window.AISystem6DraftDesk?.createQuickDraftAsyncTask({ create: false });
  if (!slot || !task) return false;
  const record = window.AISystem6DraftDesk?.darkroomOf(slot.record);
  const entry = (record.versions || []).find((item: Record<string,unknown>) => item.id === id);
  if (!entry) return false;
  const name = await showInputDialog({
    title: tr("lightroom_version_name_title"),
    message: tr("lightroom_version_name_message"),
    defaultValue: String(entry.name || ""),
    placeholder: tr("lightroom_version_name_placeholder"),
  });
  if (typeof name !== "string") return false;
  const next = window.AISystem6DarkroomRecord.nameDarkroomVersion(window.AISystem6DarkroomRecord.migrateDarkroomRecord(record), id, name);
  if (!next) return false;
  const committed = await task.commit({ workspace: { versions: next.versions } }, { captureForm: false });
  if (!committed.ok) {
    setLightroomStatus(tr("quick_draft_save_failed"));
    return false;
  }
  lightroomVisitTouched = true;
  window.AISystem6DraftDesk?.renderQuickDraft(committed.record);
  setLightroomStatus(tr(String(name).trim() ? "lightroom_version_named" : "lightroom_version_unnamed"));
  return true;
}

// Leaving a document keeps one automatic version of it. The darkroom's record
// is its own state, so this needs no pen on the document; it is skipped when the
// darkroom did nothing this visit, when there is nothing to keep, or when the
// text is already a version or the negative.
function lightroomLeaveDocument() {
  if (!lightroomVisitTouched) return false;
  lightroomVisitTouched = false;
  const slot = window.AISystem6DraftDesk?.activeProjectQuickDraft({ create: false });
  const documentId = window.AISystem6DraftDesk?.lightroomSubjectDocumentId();
  const store = window.AISystem6DarkroomStore;
  if (!slot || !slot.project || !documentId || !store?.darkroomIsLoaded?.(slot.project.id, documentId)) return false;
  const record = store.darkroomRecord(slot.project.id, documentId);
  const { record: next, added } = window.AISystem6DarkroomRecord.leaveDarkroomVersion(record ?? null, window.AISystem6DraftDesk?.lightroomBodyText(), {
    id: String(stableId("version") || ""),
  });
  if (!added) return false;
  store.setDarkroomRecord(slot.project.id, documentId, next);
  store.persistDarkroomRecord(slot.project.id, documentId).catch((error: unknown) => {
    console.warn("Could not keep the version taken on leaving.", error);
  });
  return true;
}

// ---- What the last run did, layer by layer ------------------------------------------------------
function noteLightroomRun() {
  lightroomVisitTouched = true;
}

// The steps of the stack as it now stands, rebuilt from the layer cache: every
// layer a run finished is in it, so "just this layer" works right after a run
// and after a reload alike, and never asks the model anything.
function lightroomCurrentSteps() {
  const record = window.AISystem6DraftDesk?.activeProjectQuickDraft({ create: false })?.record;
  if (!record) return [];
  return lightroomRunPlan(record).steps || [];
}

function lightroomSoloStep() {
  if (!lightroomSoloKind) return null;
  return lightroomCurrentSteps().find((step) => step.kind === lightroomSoloKind && !step.skipped) || null;
}

function lightroomSetSolo(kind = "") {
  const next = kind && kind !== lightroomSoloKind ? kind : "";
  if (next) {
    const step = lightroomCurrentSteps().find((item) => item.kind === next && !item.skipped);
    if (!step) {
      setLightroomStatus(tr("lightroom_solo_none", tr(adjustmentLayerLabelKey(next))));
      return false;
    }
    lightroomCompare = { ...lightroomCompare, on: false };
  }
  lightroomSoloKind = next;
  if (next && !quickDraftPreviewIsOpen()) setQuickDraftDisplayMode("read");
  lightroomRefreshChrome();
  if (typeof renderQuickDraftPreviewPane === "function" && quickDraftPreviewIsOpen()) renderQuickDraftPreviewPane();
  return Boolean(next);
}

function renderLightroomSolo() {
  const step = lightroomSoloStep();
  if (!step || !window.refs.preview) return false;
  const compare = window.AISystem6DarkroomDevelop.darkroomCompare(String(step.input ?? ""), String(step.output ?? ""));
  const label = tr(adjustmentLayerLabelKey(step.kind));
  const summary = compare.changed
    ? tr("lightroom_solo_summary", label, compare.summary.added, compare.summary.removed)
    : tr("lightroom_solo_unchanged", label);
  window.AISystem6LightroomWindow.drawSoloPaper(window.refs.preview, { summary, after: compare.after });
  return true;
}

// ---- Compare: peek, side by side, split ----------------------------------------------------------
function lightroomCompareSources() {
  const record = window.AISystem6DraftDesk?.darkroomOf();
  const stampOf = (value: string|undefined) => (value
    ? new Date(value).toLocaleTimeString(currentLanguage === "zh" ? "zh-CN" : "en-US", { hour: "2-digit", minute: "2-digit" })
    : "");
  const sources = (window.AISystem6DarkroomDevelop.darkroomCompareSources(record, lightroomHistorySteps(), {
    negative: tr("quick_draft_negative"),
    step: tr("lightroom_compare_step"),
  }) as LightroomCompareSource[]);
  return sources.map((source: LightroomCompareSource) => (source.kind === "version"
    ? {
      ...source,
      label: [stampOf(source.version?.createdAt), String(source.version?.name || "") || textExcerpt(source.body, 18) || tr("quick_draft_versions")]
        .filter(Boolean).join(" · "),
    }
    : source));
}

function lightroomCompareSource() {
  const sources = lightroomCompareSources();
  return sources.find((source: LightroomCompareSource) => source.id === lightroomCompare.sourceId) || sources[0] || null;
}

function lightroomCompareAfterText() {
  const state = currentCompositeState();
  return state.proof && state.ready ? state.text : window.AISystem6DraftDesk?.lightroomBodyText();
}

function lightroomSetCompare(next: LightroomComparePatch = {}) {
  const sources = lightroomCompareSources();
  if (next.on && !sources.length) {
    setLightroomStatus(tr("lightroom_compare_none"));
    return false;
  }
  lightroomCompare = { ...lightroomCompare, ...next };
  if (lightroomCompare.on) lightroomSoloKind = "";
  if (lightroomCompare.on && !sources.some((source: LightroomCompareSource) => source.id === lightroomCompare.sourceId)) {
    lightroomCompare.sourceId = (sources[0] as LightroomCompareSource).id;
  }
  if (lightroomCompare.on && !quickDraftPreviewIsOpen()) setQuickDraftDisplayMode("read");
  lightroomRefreshChrome();
  if (quickDraftPreviewIsOpen()) renderQuickDraftPreviewPane();
  return lightroomCompare.on;
}

function renderLightroomCompare() {
  if (!lightroomCompare.on || !window.refs.preview) return false;
  const source = lightroomCompareSource();
  if (!source) return false;
  const develop = window.AISystem6DarkroomDevelop;
  const after = lightroomCompareAfterText();
  const afterText = String(after || "");
  const compare = develop.darkroomCompare(source.body, afterText);
  const afterLabel = tr("lightroom_compare_current");
  const note = compare.changed
    ? tr("lightroom_compare_summary", compare.summary.added, compare.summary.removed)
    : tr("lightroom_compare_same");
  if (lightroomCompare.mode === "split") {
    const diff = (window.AISystem6WordDiff?.wordDiff?.(source.body, afterText) as { hunks: WordDiffHunk[] } | undefined) ?? { hunks: [] };
    window.AISystem6LightroomWindow.drawComparePaper(window.refs.preview, { mode: "split", note, sourceBody: source.body, afterText, hunks: diff.hunks });
    return true;
  }
  window.AISystem6LightroomWindow.drawComparePaper(window.refs.preview, {
    mode: "side",
    note,
    beforeLabel: source.label,
    afterLabel,
    before: compare.before,
    after: compare.after,
  });
  return true;
}

// The paper belongs to whichever of these is on: the changes of one layer, or a
// comparison. Called by the pane's renderer before it draws its own view.
function renderLightroomOverlayPane() {
  if (typeof window.quickDraftDisplayMode !== "undefined" && window.quickDraftDisplayMode === "listen") return false;
  if (lightroomCompare.on) return renderLightroomCompare();
  if (lightroomSoloKind) return renderLightroomSolo();
  return false;
}

// Hold \ to see the other side: the compare source while the key is down, the
// proof again when it comes up.
function lightroomPeekStart() {
  if (lightroomPeeking || !window.refs.preview) return false;
  const source = lightroomCompareSource();
  if (!source) {
    setLightroomStatus(tr("lightroom_compare_none"));
    return false;
  }
  lightroomPeeking = true;
  quickDraftPreviewHost()?.classList.add("is-peeking");
  setLightroomStatus(tr("lightroom_peek_showing", source.label));
  quickDraftMarkdownPreview(source.body);
  return true;
}

function lightroomPeekEnd() {
  if (!lightroomPeeking) return;
  lightroomPeeking = false;
  quickDraftPreviewHost()?.classList.remove("is-peeking");
  setLightroomStatus("");
  if (quickDraftPreviewIsOpen()) renderQuickDraftPreviewPane();
}

function lightroomKeyIsPeek(event: KeyboardEvent) {
  return event.key === "\\" || event.code === "Backslash";
}

function lightroomPeekTargetOk(event: KeyboardEvent) {
  const target = (event.target as HTMLElement | null);
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return false;
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  return lightroomIsMenuContext() && quickDraftPreviewIsOpen();
}

// ---- Presets and settings carried between documents -----------------------------------------------
function lightroomPresets() {
  try {
    const stored = JSON.parse(localStorage.getItem(LIGHTROOM_PRESETS_KEY) || "[]");
    return (Array.isArray(stored) ? stored : []).map(window.AISystem6DarkroomDevelop.normalizeDarkroomPreset).filter((preset): preset is DarkroomPreset => Boolean(preset));
  } catch {
    return [];
  }
}

function lightroomWritePresets(presets: unknown[]) {
  try {
    localStorage.setItem(LIGHTROOM_PRESETS_KEY, JSON.stringify(presets));
    return true;
  } catch {
    return false;
  }
}

function lightroomSettingsNow() {
  return structuredClone(window.AISystem6DraftDesk?.darkroomOf().settings || window.AISystem6DarkroomRecord.blankDarkroomSettings());
}

async function lightroomSavePreset() {
  const develop = window.AISystem6DarkroomDevelop;
  const name = await showInputDialog({
    title: tr("lightroom_preset_save_title"),
    message: tr("lightroom_preset_save_message"),
    placeholder: tr("lightroom_preset_name_placeholder"),
  });
  if (typeof name !== "string") return false;
  const preset = develop.darkroomPresetFromSettings(name, lightroomSettingsNow(), { id: String(stableId("preset") || ""), now: new Date().toISOString() });
  if (!preset) {
    setLightroomStatus(tr("lightroom_preset_save_empty"));
    return false;
  }
  if (!lightroomWritePresets(develop.darkroomPresetsWith(lightroomPresets(), preset))) {
    setLightroomStatus(tr("lightroom_preset_save_failed"));
    return false;
  }
  renderLightroomPresets(preset.id);
  setLightroomStatus(tr("lightroom_preset_saved", preset.name));
  return true;
}

async function lightroomApplyPreset(id = "") {
  const preset = lightroomPresets().find((item) => item.id === id);
  if (!preset) return false;
  const task = window.AISystem6DraftDesk?.createQuickDraftAsyncTask({ create: false });
  if (!task) return false;
  const before = lightroomReadSnapshot();
  const settings = window.AISystem6DarkroomDevelop.applyDarkroomPreset(lightroomSettingsNow(), preset);
  const committed = await task.commit({ workspace: { settings } }, { captureForm: false });
  if (!committed.ok) {
    setLightroomStatus(tr("quick_draft_save_failed"));
    return false;
  }
  lightroomRecordStep("edit_step_preset", before);
  window.AISystem6DraftDesk?.renderQuickDraft(committed.record);
  setLightroomStatus(tr("lightroom_preset_applied", preset.name));
  return true;
}

async function lightroomDeletePreset(id = "") {
  const develop = window.AISystem6DarkroomDevelop;
  lightroomWritePresets(develop.darkroomPresetsWithout(lightroomPresets(), id));
  renderLightroomPresets();
  return true;
}

// Carry this document's stack to another: the order, the switches and the stops,
// never the scopes or locks, which are line numbers of this text.
async function lightroomCopySettingsTo(documentId = "") {
  const id = String(documentId || "");
  const projectId = activeProjectId;
  const store = window.AISystem6DarkroomStore;
  const file = (typeof chatFiles !== "undefined" ? chatFiles : []).find((item) => item.id === id && item.type === "text");
  if (!id || !file || !store || id === window.AISystem6DraftDesk?.lightroomSubjectDocumentId()) return false;
  try {
    const target = await store.loadDarkroomRecord(projectId, id);
    // Same failure as before for a missing record: the catch below reports it.
    if (!target) throw new TypeError("No darkroom record for the target document.");
    const settings = window.AISystem6DarkroomDevelop.copyDarkroomSettings(lightroomSettingsNow(), target.settings);
    store.setDarkroomRecord(projectId, id, { ...target, settings });
    await store.persistDarkroomRecord(projectId, id);
  } catch {
    setLightroomStatus(tr("quick_draft_save_failed"));
    return false;
  }
  setLightroomStatus(tr("lightroom_settings_copied", String(file.name || "")));
  return true;
}

function lightroomPresetSelectValue() {
  return (document.querySelector("[data-lightroom-preset-select]") as HTMLSelectElement | null)?.value || "";
}

function renderLightroomPresets(selectedId = "") {
  const select = (document.querySelector("[data-lightroom-preset-select]") as HTMLSelectElement | null);
  if (!select) return;
  const presets = lightroomPresets();
  const chosen = selectedId || select.value;
  window.AISystem6LightroomWindow.drawPresetOptions(select, [
    { value: "", label: presets.length ? tr("lightroom_preset_choose") : tr("lightroom_preset_none") },
    ...presets.map((preset) => ({ value: String(preset.id || ""), label: String(preset.name || "") })),
  ]);
  select.value = presets.some((preset) => preset.id === chosen) ? chosen : "";
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
  document.querySelectorAll("[data-lightroom-preset-apply], [data-lightroom-preset-delete]").forEach((button) => {
    (button as HTMLButtonElement).disabled = !select.value;
  });
}

// Adjustments on / off: the stack stays, and nothing is asked of the model.
async function lightroomSetBypass(on = true) {
  const task = window.AISystem6DraftDesk?.createQuickDraftAsyncTask({ create: false });
  if (!task) return false;
  const before = lightroomReadSnapshot();
  const settings = { ...lightroomSettingsNow(), disabled: !on };
  const committed = await task.commit({ workspace: { settings } }, { captureForm: false });
  if (!committed.ok) {
    setLightroomStatus(tr("quick_draft_save_failed"));
    return false;
  }
  quickDraftLastComposite = "";
  quickDraftLastCompositeKey = "";
  lightroomRecordStep("edit_step_adjustments_switch", before);
  window.AISystem6DraftDesk?.renderQuickDraft(committed.record);
  return true;
}

// ---- Selection in the darkroom's own pane -------------------------------------------------------------
function lightroomPaneRange() {
  const selection = window.getSelection?.();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed || !window.refs.preview) return null;
  const range = selection.getRangeAt(0);
  return window.refs.preview.contains(range.commonAncestorContainer) ? { range, selection } : null;
}

function lightroomHasPaneSelection() {
  return Boolean(lightroomPaneRange());
}

// The lines of the darkroom's subject that the pane's selection means. The grain
// view draws one element per line and FatBits one per sentence-in-a-line, so
// those answer from the elements; the reading view has dropped the Markdown
// marks, so it answers from the words, and only when they are unambiguous.
function lightroomPaneSelection() {
  const held = lightroomPaneRange();
  if (!held || !window.refs.preview) return { ranges: [], reason: "empty" };
  const develop = window.AISystem6DarkroomDevelop;
  const { range, selection } = held;
  const lineElements = [...window.refs.preview.querySelectorAll(".quick-draft-grain-line")];
  if (lineElements.length) {
    const lines = lineElements.map((element, index) => (range.intersectsNode(element) ? index + 1 : 0)).filter(Boolean);
    if (lines.length) return { ranges: develop.darkroomRangesFromLines(lines), reason: "" };
  }
  const cells = [...window.refs.preview.querySelectorAll("[data-fatbit-line]")];
  if (cells.length) {
    const lines = cells.filter((element) => range.intersectsNode(element)).map((element) => Number((element as HTMLElement).dataset.fatbitLine)).filter(Boolean);
    if (lines.length) return { ranges: develop.darkroomRangesFromLines(lines), reason: "" };
  }
  return develop.lineRangesForSelectedText(window.AISystem6DraftDesk?.lightroomBodyText(), selection.toString());
}

// ---- Rendering: the notices above the paper -----------------------------------------------------------
function renderLightroomNotices() {
  const host = document.getElementById("lightroom-notices");
  if (!host) return;
  const record = window.AISystem6DraftDesk?.activeProjectQuickDraft({ create: false })?.record;
  if (!record || !window.AISystem6DarkroomRecord) {
    window.AISystem6LightroomWindow.drawNotices(host, null);
    return;
  }
  const solo = lightroomSoloStep();
  window.AISystem6LightroomWindow.drawNotices(host, {
    stale: lightroomNegativeReport(record).state === "stale"
      ? { text: tr("lightroom_stale_negative"), button: tr("lightroom_reshoot") }
      : null,
    solo: solo
      ? { text: tr("lightroom_solo_label", tr(adjustmentLayerLabelKey(solo.kind))), button: tr("lightroom_solo_all") }
      : null,
    compare: lightroomCompare.on ? lightroomCompareBar() : null,
  });
}

function lightroomCompareBar() {
  const sources = lightroomCompareSources();
  const current = lightroomCompareSource();
  return {
    label: tr("lightroom_compare_against"),
    options: sources.map((source: LightroomCompareSource) => ({ id: source.id, label: source.label, selected: source.id === current?.id })),
    mode: lightroomCompare.mode,
    modes: ([["side", "lightroom_compare_side"], ["split", "lightroom_compare_split"]] as Array<[string, string]>).map(([mode, key]) => ({ mode, label: tr(key) })),
    hint: tr("lightroom_compare_peek_hint"),
    close: tr("lightroom_compare_close"),
  };
}

// Everything the develop model draws outside the paper, redrawn from state.
function lightroomRefreshChrome() {
  if (!window.AISystem6DarkroomRecord) return;
  renderLightroomNotices();
  renderLightroomPresets();
  const bypass = (document.querySelector("[data-lightroom-bypass]") as HTMLInputElement | null);
  if (bypass) bypass.checked = window.AISystem6DraftDesk?.darkroomOf().settings?.disabled !== true;
  document.querySelectorAll("[data-lightroom-layer-solo]").forEach((button) => {
    const kind = button.getAttribute("data-lightroom-layer-solo");
    const pressed = kind === lightroomSoloKind;
    button.setAttribute("aria-pressed", pressed ? "true" : "false");
    button.classList.toggle("is-active", pressed);
  });
  const compareButton = document.querySelector("[data-lightroom-compare-toggle]");
  if (compareButton) {
    compareButton.setAttribute("aria-pressed", lightroomCompare.on ? "true" : "false");
    compareButton.classList.toggle("is-active", lightroomCompare.on);
  }
  // The film strip and the notices are rebuilt here, after the lease's sweep of
  // the write-gated controls last ran, so the sweep runs again over them.
  window.AISystem6WriteLease?.syncReadOnlySurface?.();
}

// ---- Events ---------------------------------------------------------------------------------------------
function bindLightroomDevelop() {
  const win = lightroomWindow();
  if (!win || win.dataset.developBound === "true") return;
  win.dataset.developBound = "true";
  win.addEventListener("click", async (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const reshoot = target.closest("[data-lightroom-reshoot]");
    if (reshoot) {
      await lightroomReshoot();
      return;
    }
    const solo = target.closest("[data-lightroom-layer-solo]");
    if (solo) {
      lightroomSetSolo(solo.getAttribute("data-lightroom-layer-solo") || "");
      return;
    }
    if (target.closest("[data-lightroom-solo-clear]")) {
      lightroomSetSolo("");
      return;
    }
    if (target.closest("[data-lightroom-compare-toggle]")) {
      lightroomSetCompare({ on: !lightroomCompare.on });
      return;
    }
    if (target.closest("[data-lightroom-compare-close]")) {
      lightroomSetCompare({ on: false });
      return;
    }
    const mode = target.closest("[data-lightroom-compare-mode]");
    if (mode) {
      lightroomSetCompare({ mode: mode.getAttribute("data-lightroom-compare-mode") === "split" ? "split" : "side" });
      return;
    }
    const compareVersion = target.closest("[data-lightroom-version-compare]");
    if (compareVersion) {
      const kind = compareVersion.getAttribute("data-lightroom-version-kind");
      const id = compareVersion.getAttribute("data-lightroom-version-compare") || "";
      lightroomSetCompare({ on: true, sourceId: kind === "negative" ? "negative" : `version:${id}` });
      return;
    }
    const nameVersion = target.closest("[data-lightroom-version-name]");
    if (nameVersion) {
      await lightroomNameVersion(nameVersion.getAttribute("data-lightroom-version-name") || "");
      return;
    }
    if (target.closest("[data-lightroom-preset-save]")) {
      await lightroomSavePreset();
      return;
    }
    if (target.closest("[data-lightroom-preset-apply]")) {
      await lightroomApplyPreset(lightroomPresetSelectValue());
      return;
    }
    if (target.closest("[data-lightroom-preset-delete]")) {
      await lightroomDeletePreset(lightroomPresetSelectValue());
    }
  });
  win.addEventListener("change", async (event) => {
    const target = ((event.target instanceof Element ? event.target : null) as HTMLInputElement | HTMLSelectElement | null);
    if (!target) return;
    const source = (target.closest("[data-lightroom-compare-source]") as HTMLSelectElement | null);
    if (source) {
      lightroomSetCompare({ sourceId: source.value });
      return;
    }
    if (target.closest("[data-lightroom-preset-select]")) {
      renderLightroomPresets(target.value);
      return;
    }
    const bypass = (target.closest("[data-lightroom-bypass]") as HTMLInputElement | null);
    if (bypass) await lightroomSetBypass(bypass.checked);
  });
}

if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("keydown", (event) => {
    if (event.repeat || !lightroomKeyIsPeek(event) || !lightroomPeekTargetOk(event)) return;
    if (lightroomPeekStart()) event.preventDefault();
  });
  document.addEventListener("keyup", (event) => {
    if (lightroomKeyIsPeek(event)) lightroomPeekEnd();
  });
  if (typeof window.addEventListener === "function") window.addEventListener("blur", lightroomPeekEnd);
  // The menu rows that need a selection follow it.
  let selectionTimer = 0;
  document.addEventListener("selectionchange", () => {
    if (!lightroomIsMenuContext()) return;
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => {
      if (typeof updateMenuState === "function") updateMenuState();
    }, 120);
  });
}

bindLightroomDevelop();

window.AISystem6LightroomDevelop = Object.freeze({
  actionState: lightroomActionState,
  applyBody: lightroomApplyBody,
  applyPreset: lightroomApplyPreset,
  compareSources: lightroomCompareSources,
  copySettingsTo: lightroomCopySettingsTo,
  currentSteps: lightroomCurrentSteps,
  develop: lightroomDevelop,
  historySteps: lightroomHistorySteps,
  leaveDocument: lightroomLeaveDocument,
  nameVersion: lightroomNameVersion,
  negativeReport: lightroomNegativeReport,
  preview: lightroomPreview,
  presets: lightroomPresets,
  reshoot: lightroomReshoot,
  savePreset: lightroomSavePreset,
  setBypass: lightroomSetBypass,
  setCompare: lightroomSetCompare,
  setSolo: lightroomSetSolo,
  subjectChanged: lightroomSubjectChanged,
  isMenuContext: lightroomIsMenuContext,
  hasPaneSelection: lightroomHasPaneSelection,
  refreshChrome: lightroomRefreshChrome,
});

})();
