// @ts-check
// Core runtime module: working-session.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.


// Every Project Hard Disk owns its own desktop scene, stored under one scope
// key: the desktop (no disk mounted) or one project. The single
// v1 and per-project v2 records are migrated into their v3 scopes at boot.
import { activeChatFileId, activeProjectId, activeTextFileId, applyWritingToolsViewMode, assignActiveChatFileId, assignActiveProjectId, assignActiveTextFileId, assignCascadeOffset, assignCompressedConversationMemory, assignCurrentReaderClipCount, assignIsProjectMounted, assignLastAssistantText, assignLastUserText, assignReviewDeskDirty, assignRuntimeEnvironment, assignSelectedChatFileId, assignSelectedDocumentAnchorKey, assignSelectedDocumentFolderId, assignSelectedDraftIndex, assignSelectedFolderId, assignSelectedMountedFile, assignSelectedProjectCdItemId, assignSelectedProjectId, assignSelectedProjectReferenceId, assignSelectedScrapId, assignTeachTextDocumentRole, assignTeachTextFileLabel, assignTopZ, assignWritingToolsViewMode, cascadeOffset, compressedConversationMemory, conversation, currentReaderClipCount, currentReaderPage, draftBodyInput, draftSectionSelectEl, draftTitleInput, isProjectMounted, keyvalStoreName, lastAssistantText, lastUserText, messagesEl, mountedTextDisk, outlineContentEl, projects, promptInput, questionSheetBodyInput, readerContentEl, readerUrlInput, reviewDeskBodyInput, reviewDeskDirty, reviewDeskPreviewEl, reviewSectionSelectEl, runtimeEnvironment, selectedChatFileId, selectedDocumentAnchorKey, selectedDocumentFolderId, selectedDocumentItemKeys, selectedDraftIndex, selectedFolderId, selectedMountedFile, selectedMountedFileNames, selectedProjectCdItemId, selectedProjectCdItemIds, selectedProjectId, selectedProjectReferenceId, selectedScrapId, selectedScrapIds, sideAskEnabled, startupEnvironment, teachTextBodyInput, teachTextDocumentRole, teachTextFileLabel, teachTextFolderInput, teachTextNameInput, teachTextStatusEl, teachTextWorkflowState, topZ, updateFilePickerLabels, writerMode, writingToolsPanelEl, writingToolsViewMode } from "../../app.ts";
import { addMessage, assignClioTalkTemporaryMode, clioTalkTemporaryMode, isSideAskClioTalkActive, renderClioTalkRunAssembly, renderClioTalkWelcome, restoreClioImageInputsFromConversation, sideAskClioTalkSession } from "./chat-messages.ts";
import { activeAppId, assignActiveAppId, ensureRunningApp, getWindowAppId, hiddenAppIds, isMultiFinderMode, renderMultiFinderMenu } from "./multi-finder.ts";
import { arrangeWindowAssistantSplit, avoidWritingSpineOverlap, clearSideAskMode, invalidateWindowAutoLayout, isCenteredSystemWindow, isNarrowViewport, isPortraitDocumentFlow, isWindowPinned, placeCenteredSystemWindow, quietStartup, setWindowLayerZ, setWindowPinned, syncMobileAppForeground, updateMenuState, windowLayerMaxZ, windowLayoutGroup, writerModeCssOwnedWindows } from "./window-manager.ts";
import { retiredWindowNames } from "./window-registry.ts";
import { isWorkspaceWindowAllowed } from "./workspace-profile.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { openReaderDocumentTab } from "../features/reader.ts";
import { renderAttachedClips } from "../features/scrapbook.ts";
import { assignProjectScope, getActiveProject, getDocumentTabs, syncWritingFlowClosed, syncWritingToolsShadeToggle } from "../features/project-disk.ts";
import { scheduleStatusRender, scheduleWorkspaceRender } from "./persistence-status.ts";
import { normalizeFileLabel, setTeachTextWorkflowState, syncTeachTextLabelControl } from "../features/documents-chat.ts";
import { renderDocuments } from "../windows/windows/documents/window.ts";
import { renderProjectCd } from "../windows/windows/project-cd/window.ts";
import { renderProjectDisks } from "../windows/windows/project-disk/window.ts";
import { activeReaderTab, captureActiveReaderTabState, openReaderDocument, renderReaderTabs } from "../windows/windows/reader/window.ts";
import { selectClaimCheckSection, selectStyleCheckSection, syncReviewDeskPreview, updateReviewDeskStats } from "../windows/windows/review-desk/window.ts";
import { renderScraps } from "../windows/windows/scrapbook/window.ts";
import { markTeachTextTabLoaded, setTeachTextStatus, syncTeachTextPreview, updateTeachTextBoundaries, updateTeachTextDeskState } from "../windows/windows/teachtext/window.ts";
import { renderMountedTextDisk } from "../windows/windows/text-disk/window.ts";

export const workingSessionLegacyStorageKey = "workingSession:v1";
export const workingSessionV2KeyPrefix = "workingSession:v2:";
export const workingSessionKeyPrefix = "workingSession:v3:";
export const workingSessionDesktopKey = "workingSession:v3:desktop";
export const workingSessionProjectKeyPrefix = "workingSession:v3:project:";
export const workingSessionVersion = 3;

// A scene record as storage hands it back: checked for its envelope only.
// Fields beyond version and adapters are read as unknown and narrowed where used.
export interface WorkingSessionSnapshot {
  version: number;
  adapters: { [adapterId: string]: unknown };
  [field: string]: unknown;
}

// One participant in the scene. capture() feeds the snapshot; restore() and
// clear() receive that adapter's own stored payload back. They are methods so
// an adapter can name the payload shape it wrote.
export interface WorkingSessionAdapter {
  id: string;
  capture?(): unknown;
  restore?(state: unknown, snapshot: WorkingSessionSnapshot): unknown;
  clear?(state: unknown, options: { projectId: string }): unknown;
}

export type WorkingSessionMigrationResult =
  | { migrated: true; moved: number; reason: "moved" | "already-migrated" }
  | { migrated: false; reason: "absent" | "write-failed" }
  | { migrated: false; reason: "unverified"; key: string };

// The text-control slice of a scene record (selection, scroll, focus).
export interface TextControlWorkingSessionState {
  selectionStart?: number;
  selectionEnd?: number;
  selectionDirection?: string;
  scrollTop?: number;
  focused?: boolean;
}

type WorkingSessionTextControl = HTMLTextAreaElement | HTMLInputElement;

// Any element; HTML and SVG elements carry an inline style, others may not.
type InlineStyledElement = Element & Partial<ElementCSSInlineStyle>;

// A saved window frame: inline style values ("120px", "auto", ""), written
// by captureWindowWorkingSession and only ever handed back to style setters.
export type WindowSessionFrame = Partial<Record<"left" | "top" | "right" | "bottom" | "width" | "height" | "maxHeight" | "transform", unknown>>;

// One window in the "windows" adapter's record (captureWindowWorkingSession).
// Older records may lack any field but the name.
export interface WindowSessionRecord {
  name: string;
  instance?: string;
  appId?: string;
  visible?: boolean;
  appHidden?: boolean;
  active?: boolean;
  collapsed?: boolean;
  minimized?: boolean;
  pinned?: boolean;
  shadeWidth?: string;
  desklet?: boolean;
  zoomed?: boolean;
  userPositioned?: boolean;
  layoutGroup?: string;
  frameOwner?: string;
  zIndex?: number;
  frame?: WindowSessionFrame;
  restoreFrame?: { left?: string; top?: string; width?: string; height?: string };
  presentation?: { version?: number; shadeRestoreHeight?: unknown; shadeRestoreMaxHeight?: unknown };
}

// The "windows" adapter's record (captureWindowWorkingSession).
export interface WindowWorkingSessionState {
  activeAppId?: string;
  runtimeEnvironment?: string;
  sideAskEnabled?: boolean;
  topZ?: number;
  cascadeOffset?: number;
  activeWindowName?: string;
  windows?: WindowSessionRecord[];
}

// The other adapters' records, as their capture functions below write them.
// Every field may be missing from an older record.
export interface SelectionWorkingSessionState {
  activeProjectId?: string | null;
  selectedProjectId?: string | null;
  selectedFolderId?: string;
  selectedChatFileId?: string | null;
  selectedDocumentFolderId?: string | null;
  selectedDocumentItemKeys?: string[];
  selectedDocumentAnchorKey?: string;
  selectedMountedFile?: string | null;
  selectedMountedFileNames?: string[];
  selectedScrapId?: string | null;
  selectedScrapIds?: string[];
  selectedProjectReferenceId?: string | null;
  selectedProjectCdItemId?: string | null;
  selectedProjectCdItemIds?: string[];
  selectedDraftIndex?: number;
  activeTextFileId?: string | null;
}

export interface AssistantWorkingSessionState {
  projectId?: string | null;
  activeChatFileId?: string | null;
  prompt?: string;
  conversation?: ChatMessageRecord[];
  compressedConversationMemory?: { text?: string; sourceMessages?: number; updatedAt?: string };
  nextTaskInputFileIds?: string[];
  lastAssistantText?: string;
  lastUserText?: string;
  messagesScrollTop?: number;
}

// Older TeachText records kept the editor's selection at the top level.
export interface TeachTextWorkingSessionState extends TextControlWorkingSessionState {
  projectId?: string | null;
  activeTextFileId?: string | null;
  activeTabId?: string;
  name?: string;
  folder?: string;
  body?: string;
  statusKey?: string;
  fileLabel?: string;
  workflowState?: string;
  documentRole?: string;
  editor?: TextControlWorkingSessionState;
}

export interface FileFloppyWorkingSessionState {
  projectId?: string | null;
  mountedTextDisk?: Partial<typeof mountedTextDisk> & { nativeFiles?: { [fileName: string]: unknown } };
  selectedMountedFile?: string | null;
  selectedMountedFileNames?: string[];
}

export interface ReaderWorkingSessionState {
  projectId?: string | null;
  currentReaderPage?: DeskRecord | null;
  currentReaderClipCount?: number;
  readerUrl?: string;
  scrollTop?: number;
}

export interface WritingFlowWorkingSessionState {
  projectId?: string | null;
  toolsShaded?: boolean;
  toolsClosed?: boolean;
  toolsViewMode?: string;
  selectedDraftIndex?: number;
  questionSheet?: string;
  outline?: string;
  draftTitle?: string;
  draftBody?: string;
  draftSection?: string;
  questionEditor?: TextControlWorkingSessionState;
  outlineEditor?: TextControlWorkingSessionState;
  draftEditor?: TextControlWorkingSessionState;
  questionScrollTop?: number;
  outlineScrollTop?: number;
  draftScrollTop?: number;
}

export interface ReviewDeskWorkingSessionState {
  projectId?: string | null;
  body?: string;
  dirty?: boolean;
  section?: string;
  editor?: TextControlWorkingSessionState;
  previewHidden?: boolean;
  scrollTop?: number;
}

// Storage hands back plain objects; anything else is not a record.
function isStoredRecord(value: unknown): value is { [field: string]: unknown } {
  return !!value && typeof value === "object";
}
// Above this many project scenes, the least recently saved one is dropped.
export const workingSessionScopeLimit = 24;
export const workingSessionAdapters = new Map<string, WorkingSessionAdapter>();
export let workingSessionSaveTimer: number | null = null;
export let workingSessionSavePromise: Promise<void | boolean> = Promise.resolve();
export let workingSessionRestoreInProgress = false;
// A scene may not be written before boot has read the one already on disk.
// Boot moves windows long before restoreWorkingSession() runs — applySettings()
// alone reflows them around the writing spine, and each move asks for a save —
// so without this gate the desk races its own 350 ms autosave debounce: when
// boot is slower than the debounce, the un-booted markup is captured as if it
// were a saved scene, overwrites the real one, and is then "restored" over the
// desk. Nothing before the restore attempt is the writer's work, so dropping
// those saves loses nothing; boot opens the gate with
// settleWorkingSessionRestore() once the attempt has been made (Writer Mode,
// which skips restore entirely, included). A boot that never gets that far
// leaves autosave off, which is what a failed boot should do to a saved scene.
export let workingSessionRestoreSettled = false;
export let workingSessionAutosaveInstalled = false;
export let workingSessionMigrationPromise: Promise<WorkingSessionMigrationResult> | null = null;
export const workingSessionExcludedWindowNames = new Set(["about", "saveChat"]);

export function registerWorkingSessionAdapter(adapter: WorkingSessionAdapter | null | undefined): boolean {
  if (!adapter || typeof adapter.id !== "string" || !adapter.id.trim()) return false;
  workingSessionAdapters.set(adapter.id, adapter);
  return true;
}

export function cloneWorkingSessionValue<T, F>(value: T, fallback: F): T | F {
  if (value === undefined) return fallback;
  try {
    if (typeof structuredClone === "function") return structuredClone(value);
  } catch {}
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return fallback;
  }
}

export function migrateLegacyWorkingSessionValue(value: { [field: string]: unknown }): { [field: string]: unknown } {
  const copy: { [field: string]: unknown } = cloneWorkingSessionValue(value, {});
  const adapters = copy?.adapters;
  const assistant = isStoredRecord(adapters) ? adapters.assistant : undefined;
  const conversation = isStoredRecord(assistant) ? assistant.conversation : undefined;
  if (Array.isArray(conversation) && isStoredRecord(assistant)) {
    assistant.conversation = conversation.map((message: { [field: string]: unknown }) => {
      const migrated = { ...message };
      // v1/v2 predate recoverable inline images. Treat unexpected image
      // fields as unsupported legacy data instead of blessing provider-shaped
      // material when the envelope moves to v3.
      delete migrated.imageInputIds;
      delete migrated.imageInputs;
      return migrated;
    });
  }
  return copy;
}

export function workingSessionNumber(value: unknown, fallback: number = 0): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function clampWorkingSessionNumber(value: unknown, min: number, max: number, fallback: number = min): number {
  const number = workingSessionNumber(value, fallback);
  return Math.max(min, Math.min(max, number));
}

export function captureTextControlWorkingSession(control: WorkingSessionTextControl | null | undefined): Required<TextControlWorkingSessionState> {
  return {
    selectionStart: control?.selectionStart ?? 0,
    selectionEnd: control?.selectionEnd ?? control?.selectionStart ?? 0,
    selectionDirection: control?.selectionDirection || "none",
    scrollTop: control?.scrollTop || 0,
    focused: document.activeElement === control,
  };
}

export function restoreTextControlWorkingSession(control: WorkingSessionTextControl | null | undefined, state: TextControlWorkingSessionState = {}, options: { windowName?: string } = {}): void {
  if (!control) return;
  const start = Math.min(Math.max(0, Number(state.selectionStart) || 0), control.value.length);
  const end = Math.min(Math.max(start, Number(state.selectionEnd) || start), control.value.length);
  const direction = state.selectionDirection;
  control.setSelectionRange(start, end, direction === "forward" || direction === "backward" ? direction : "none");
  control.scrollTop = Math.max(0, Number(state.scrollTop) || 0);
  if (state.focused && options.windowName) {
    const win = AISystem6WindowManager.getWindow(options.windowName);
    if (win && !win.classList.contains("is-hidden") && !control.classList.contains("is-hidden")) {
      control.focus({ preventScroll: true });
    }
  }
}

export function inlineStyleValue(el: InlineStyledElement | null | undefined, property: string): string {
  return el?.style?.getPropertyValue(property) || "";
}

export function setInlineStyleValue(el: InlineStyledElement | null | undefined, property: string, value: unknown): void {
  if (!el?.style) return;
  const normalized = String(value || "");
  if (normalized) el.style.setProperty(property, normalized);
  else el.style.removeProperty(property);
}

// Which disk owns the scene right now. With nothing mounted the desktop owns
// it, so an ejected disk's later scene never lands under a project key.
export function currentWorkingSessionProjectId() {
  if (typeof isProjectMounted !== "undefined" && !isProjectMounted) return "";
  return String(typeof activeProjectId === "undefined" ? "" : activeProjectId || "");
}

export function workingSessionScopeKey(projectId: unknown): string {
  const id = String(projectId || "").trim();
  return id ? `${workingSessionProjectKeyPrefix}${id}` : workingSessionDesktopKey;
}

export function currentWorkingSessionKey() {
  return workingSessionScopeKey(currentWorkingSessionProjectId());
}

export async function readWorkingSessionSnapshot(key: IDBValidKey = currentWorkingSessionKey()): Promise<unknown> {
  try {
    return (await window.AISystem6StoragePort.get(keyvalStoreName, key)) || null;
  } catch (error) {
    console.warn("Working Session storage failed.", error);
    return null;
  }
}

export async function writeWorkingSessionSnapshot(snapshot: unknown, key: IDBValidKey = currentWorkingSessionKey()): Promise<boolean> {
  try {
    await window.AISystem6StoragePort.putKeyed(keyvalStoreName, snapshot, key);
    return true;
  } catch (error) {
    console.warn("Working Session storage failed.", error);
    return false;
  }
}

export async function deleteWorkingSessionSnapshot(key: IDBValidKey = currentWorkingSessionKey()): Promise<boolean> {
  try {
    await window.AISystem6StoragePort.delete(keyvalStoreName, key);
    return true;
  } catch (error) {
    console.warn("Working Session storage failed.", error);
    return false;
  }
}

export async function workingSessionListScopeKeys() {
  try {
    const keys = await window.AISystem6StoragePort.keys(keyvalStoreName);
    return (Array.isArray(keys) ? keys : [])
      .filter((key): key is string => typeof key === "string" && key.startsWith(workingSessionKeyPrefix));
  } catch (error) {
    console.warn("Working Session storage failed.", error);
    return [];
  }
}


export function captureWorkingSessionSnapshot() {
  const adapters: WorkingSessionSnapshot["adapters"] = {};
  let failed = false;
  workingSessionAdapters.forEach((adapter, id) => {
    if (typeof adapter.capture !== "function") return;
    try {
      const value = adapter.capture();
      if (value !== undefined) adapters[id] = value;
    } catch (error) {
      // The windows adapter is the scene itself. If it cannot capture — a window
      // that is full screen without a restorable frame, say — the scene is
      // untrustworthy, so refuse the whole snapshot and keep the last good one.
      // Other adapters keep the older, isolated warn-and-continue so their
      // failure never cancels an unrelated document's save.
      if (id === "windows") failed = true;
      console.warn(`Failed to capture Working Session adapter "${id}".`, error);
    }
  });
  if (failed) return null;
  const ownerId = currentWorkingSessionProjectId();
  return {
    version: workingSessionVersion,
    savedAt: new Date().toISOString(),
    projectId: ownerId || null,
    viewport: {
      width: window.innerWidth || 0,
      height: window.innerHeight || 0,
    },
    adapters,
  };
}

export function workingSessionScheduleSave(delay: number = 350): void {
  if (workingSessionRestoreInProgress || !workingSessionRestoreSettled) return;
  clearTimeout(workingSessionSaveTimer ?? undefined);
  workingSessionSaveTimer = setTimeout(() => {
    flushWorkingSessionSave();
  }, delay);
}

export function flushWorkingSessionSave() {
  if (workingSessionRestoreInProgress || !workingSessionRestoreSettled) return workingSessionSavePromise;
  clearTimeout(workingSessionSaveTimer ?? undefined);
  workingSessionSaveTimer = null;
  const snapshot = captureWorkingSessionSnapshot();
  // A refused (incomplete) snapshot must not overwrite the saved scene.
  if (!snapshot) return workingSessionSavePromise;
  // Bind the scope key at capture time. The mounted disk can move before the
  // queued write runs, and one disk's scene must never land under another's.
  const key = workingSessionScopeKey(snapshot.projectId);
  workingSessionSavePromise = workingSessionSavePromise
    .catch(() => {})
    .then(() => writeWorkingSessionSnapshot(snapshot, key));
  return workingSessionSavePromise;
}

// Unified session-commit layer. High-frequency changes (movement, selection,
// scroll, focus, drawer/view toggles) call scheduleWorkingSessionCommit and
// are debounced; important boundaries (project switch, closing the active
// writing app, Continue, environment change, pagehide) call
// flushWorkingSessionCommit and wait for the durable write.
export function scheduleWorkingSessionCommit(delayMs: number = 350): void {
  return workingSessionScheduleSave(delayMs);
}

export async function flushWorkingSessionCommit() {
  return flushWorkingSessionSave();
}

// Read-only instances (another window owns the write lease) cancel pending
// autosaves instead of letting them fail into the UI.
export function cancelWorkingSessionAutosave() {
  clearTimeout(workingSessionSaveTimer ?? undefined);
  workingSessionSaveTimer = null;
}

// Boot calls this once, after it has decided whether a saved scene comes back,
// and it is the only thing that lets the desk write its scene again. A save
// queued before this point is dropped along with its timer: it can only hold
// the pre-restore desk, which is markup, not work.
export function settleWorkingSessionRestore() {
  if (workingSessionRestoreSettled) return false;
  cancelWorkingSessionAutosave();
  workingSessionRestoreSettled = true;
  return true;
}

// Scrub an erased project out of a scene that is not its own: an ejected disk
// can leave its File Floppy behind in the desktop scene.
export async function scrubWorkingSessionScope(key: string, projectId: string): Promise<boolean> {
  const snapshot = await readWorkingSessionSnapshot(key);
  if (!isStoredRecord(snapshot) || !isStoredRecord(snapshot.adapters)) return true;
  let changed = false;
  const adapters = { ...snapshot.adapters };
  for (const [id, adapter] of workingSessionAdapters.entries()) {
    if (typeof adapter.clear !== "function" || adapters[id] === undefined) continue;
    try {
      const nextValue = adapter.clear(adapters[id], { projectId });
      if (nextValue === undefined) delete adapters[id];
      else adapters[id] = nextValue;
      changed = true;
    } catch (error) {
      console.warn(`Failed to clear Working Session adapter "${id}".`, error);
    }
  }
  if (!changed) return true;
  return writeWorkingSessionSnapshot({ ...snapshot, savedAt: new Date().toISOString(), adapters }, key);
}

// No projectId: put the whole desk away (Restart, Shut Down, safe startup,
// Boot Recovery). With a projectId: that disk was erased, so drop its own
// scene and scrub it out of every other one.
export async function clearWorkingSession(options: { projectId?: string | null } = {}): Promise<boolean> {
  cancelWorkingSessionAutosave();
  const projectId = String(options.projectId || "").trim();
  const keys = await workingSessionListScopeKeys();
  if (!projectId) {
    for (const key of keys) await deleteWorkingSessionSnapshot(key);
    return deleteWorkingSessionSnapshot(workingSessionLegacyStorageKey);
  }
  const ownKey = workingSessionScopeKey(projectId);
  await deleteWorkingSessionSnapshot(ownKey);
  for (const key of keys) {
    if (key !== ownKey) await scrubWorkingSessionScope(key, projectId);
  }
  return true;
}

// Orphan scenes (the disk is gone) go first; then the least recently saved
// scenes above the cap. The desktop scene and the mounted disk always stay.
export async function pruneWorkingSessionScopes() {
  const known = new Set((Array.isArray(projects) ? projects : []).map((project: ProjectRecord | null | undefined) => project?.id).filter(Boolean));
  const activeKey = currentWorkingSessionKey();
  const live: Array<{ key: string; savedAt: string }> = [];
  for (const key of await workingSessionListScopeKeys()) {
    if (key === workingSessionDesktopKey || key === activeKey) continue;
    const projectId = String(key).startsWith(workingSessionProjectKeyPrefix)
      ? String(key).slice(workingSessionProjectKeyPrefix.length)
      : "";
    if (!projectId || !known.has(projectId)) {
      await deleteWorkingSessionSnapshot(key);
      continue;
    }
    const saved = await readWorkingSessionSnapshot(key);
    live.push({ key, savedAt: String((isStoredRecord(saved) ? saved.savedAt : undefined) || "") });
  }
  live.sort((left, right) => (right.savedAt || "").localeCompare(left.savedAt || ""));
  for (const entry of live.slice(Math.max(0, workingSessionScopeLimit - 1))) {
    await deleteWorkingSessionSnapshot(entry.key);
  }
  return true;
}

export function migratedWorkingSessionIsReadable(written: unknown, legacy: { projectId?: unknown; adapters?: unknown }): boolean {
  if (!isValidWorkingSessionSnapshot(written)) return false;
  if (String(written.projectId || "") !== String(legacy.projectId || "")) return false;
  try {
    return JSON.stringify(written.adapters) === JSON.stringify(legacy.adapters);
  } catch {
    return false;
  }
}

// One-way move of v1 and v2 scenes into v3 scopes. v3 is the first scene
// format allowed to carry bounded ClioTalk inline image copies; the adapter
// payload itself is retained byte-for-byte while the envelope version moves.
export async function migrateWorkingSessionStorage() {
  if (!workingSessionMigrationPromise) {
    workingSessionMigrationPromise = (async (): Promise<WorkingSessionMigrationResult> => {
      try {
        const keys = await window.AISystem6StoragePort.keys(keyvalStoreName);
        const legacyEntries: Array<{ key: string; value: { [field: string]: unknown }; version: number }> = [];
        const v2Keys = (Array.isArray(keys) ? keys : [])
          .filter((key): key is string => typeof key === "string" && key.startsWith(workingSessionV2KeyPrefix));
        const v2Values = v2Keys.length
          ? await window.AISystem6StoragePort.readBatch(v2Keys.map((key) => ({ store: keyvalStoreName, key })))
          : [];
        v2Keys.forEach((key, index) => {
          const value = v2Values[index]?.ok ? v2Values[index].value : undefined;
          if (isStoredRecord(value)) legacyEntries.push({ key, value, version: 2 });
        });
        const v1 = await window.AISystem6StoragePort.get(keyvalStoreName, workingSessionLegacyStorageKey);
        if (isStoredRecord(v1)) legacyEntries.push({ key: workingSessionLegacyStorageKey, value: v1, version: 1 });
        if (!legacyEntries.length) return { migrated: false, reason: "absent" };

        // Validate every migrated scene BEFORE any write. The writes and the
        // legacy deletes then share one port transaction: a failure stores
        // nothing and deletes nothing, so a half-migration cannot exist.
        const targets: Array<{ key: string; value: { [field: string]: unknown }; legacy: (typeof legacyEntries)[number] }> = [];
        for (const legacy of legacyEntries) {
          const migratedValue = migrateLegacyWorkingSessionValue(legacy.value);
          const value = {
            ...migratedValue,
            version: workingSessionVersion,
            migratedFrom: legacy.version,
          };
          if (!isValidWorkingSessionSnapshot(value)) {
            return { migrated: false, reason: "unverified", key: workingSessionScopeKey(migratedValue.projectId) };
          }
          targets.push({ key: workingSessionScopeKey(migratedValue.projectId), value, legacy });
        }
        const decisions = await window.AISystem6StoragePort.mutateBatch([
          ...targets.map((target): DeskStorageMutateOp => ({
            store: keyvalStoreName,
            key: target.key,
            decide: (existing) => (isValidWorkingSessionSnapshot(existing) ? null : { put: target.value }),
          })),
          ...legacyEntries.map((legacy): DeskStorageMutateOp => ({
            store: keyvalStoreName,
            key: legacy.key,
            decide: (existing) => (existing ? { delete: true } : null),
          })),
        ]);
        const moved = decisions.slice(0, targets.length).filter((decision) => decision && "put" in decision).length;
        return { migrated: true, moved, reason: moved ? "moved" : "already-migrated" };
      } catch (error) {
        console.warn("Working Session migration failed.", error);
        return { migrated: false, reason: "write-failed" };
      }
    })();
  }
  return workingSessionMigrationPromise;
}

// The window that took over a retired window name, if the name was retired.
function retiredWindowTarget(name: unknown): string | undefined {
  const retired: { readonly [windowName: string]: string | undefined } = retiredWindowNames;
  return typeof name === "string" ? retired[name] : undefined;
}

export function isValidWorkingSessionSnapshot(snapshot: unknown): snapshot is WorkingSessionSnapshot {
  return isStoredRecord(snapshot)
    && snapshot.version === workingSessionVersion
    && isStoredRecord(snapshot.adapters);
}

// options.projectId picks the scope (default: whatever is mounted now).
// options.mounted means the caller already mounted it, so ownership stays put.
export async function restoreWorkingSession(options: { projectId?: string | null; mounted?: boolean } = {}): Promise<boolean> {
  await migrateWorkingSessionStorage();
  const key = options.projectId === undefined
    ? currentWorkingSessionKey()
    : workingSessionScopeKey(options.projectId);
  const snapshot = await readWorkingSessionSnapshot(key);
  if (!isValidWorkingSessionSnapshot(snapshot)) return false;
  const ownerId = String(snapshot.projectId || "");
  if (ownerId) {
    const owner = projects.find((project: ProjectRecord) => project.id === ownerId);
    // The disk was erased: its scene has nothing left to open.
    if (!owner) {
      await deleteWorkingSessionSnapshot(key);
      return false;
    }
    // An archived disk is put away; it is remounted before its scene returns.
    if (owner.archived && !options.mounted) return false;
  }

  workingSessionRestoreInProgress = true;
  let restored = false;
  try {
    if (ownerId && !options.mounted) {
      assignActiveProjectId( ownerId);
      assignSelectedProjectId( ownerId);
      assignIsProjectMounted( true);
      assignProjectScope(activeProjectId);
    }

    for (const [id, adapter] of workingSessionAdapters.entries()) {
      if (typeof adapter.restore !== "function" || snapshot.adapters[id] === undefined) continue;
      try {
        const result = await adapter.restore(snapshot.adapters[id], snapshot);
        restored = result !== false || restored;
      } catch (error) {
        console.warn(`Failed to restore Working Session adapter "${id}".`, error);
      }
    }
  } finally {
    workingSessionRestoreInProgress = false;
  }

  if (restored) {
    if (typeof scheduleWorkspaceRender === "function") {
      scheduleWorkspaceRender({
        projectLabels: true,
        projectReferences: true,
        mountedTextDisk: true,
        menuState: true,
      });
    }
    if (typeof scheduleStatusRender === "function") scheduleStatusRender();
    if (typeof renderMultiFinderMenu === "function") renderMultiFinderMenu();
    if (typeof updateMenuState === "function") updateMenuState();
  }
  return restored;
}

export function installWorkingSessionAutosave() {
  if (workingSessionAutosaveInstalled) return;
  workingSessionAutosaveInstalled = true;
  // Boots that skip restore (Writer Mode, unfinished OOBE) still owe the
  // legacy record its move, and every boot pays the scene-count rent once.
  migrateWorkingSessionStorage()
    .then(() => pruneWorkingSessionScopes())
    .catch(() => {});

  document.addEventListener("input", (event) => {
    if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable='true']")) {
      scheduleWorkingSessionCommit();
    }
  }, true);
  document.addEventListener("change", () => scheduleWorkingSessionCommit(), true);
  document.addEventListener("selectionchange", () => scheduleWorkingSessionCommit(900));
  // These unload handlers are best effort only: a browser never guarantees an
  // arbitrary IndexedDB promise completes here. Normal typing is debounced
  // ahead of time and high-value actions flush explicitly; the app never
  // claims "saved" from beforeunload.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushWorkingSessionCommit();
  });
  window.addEventListener("pagehide", () => {
    flushWorkingSessionCommit();
  });
  window.addEventListener("beforeunload", () => {
    flushWorkingSessionCommit();
  });
}

export function captureWindowWorkingSession() {
  const windows = Array.from(document.querySelectorAll<HTMLElement>(".window[data-window]"))
    .filter((win) => {
      const name = win.dataset.window || "";
      return name && !workingSessionExcludedWindowNames.has(name);
    })
    .map((win) => {
      const sideAskRestore = win.dataset.sideaskRestoreActive === "true";
      // WM0: a full-screen window's own frame is 100vw/100dvh while it is up.
      // Read the module's read-only pre-full-screen projection instead of the
      // live inline style, and refuse the snapshot outright when that baseline
      // is gone rather than saving a transient full-screen-sized window.
      const fullscreenRestore = window.AISystem6WindowFullscreen?.frameForPersistence?.(win) ?? null;
      // The layer the window had before full screen, so a refresh restores its
      // z-order instead of the live priority band. Kept separate from the
      // geometry projection, which deliberately carries no z-index.
      const fullscreenLayer = window.AISystem6WindowFullscreen?.layerForPersistence?.(win) ?? null;
      if (win.classList.contains("is-fullscreen") && !fullscreenRestore && !sideAskRestore) {
        throw new Error(`Window "${win.dataset.window}" is full screen without a restorable frame.`);
      }
      const frameValue = (property: string, restoreKey: string): unknown => {
        if (sideAskRestore) return win.dataset[restoreKey] || "";
        if (fullscreenRestore) return isStoredRecord(fullscreenRestore) ? fullscreenRestore[property] ?? "" : "";
        return inlineStyleValue(win, property);
      };
      return {
        name: win.dataset.window,
        instance: win.dataset.windowInstance ?? "main",
        appId: getWindowAppId(win),
        visible: !win.classList.contains("is-hidden"),
        appHidden: win.classList.contains("is-app-hidden"),
        active: win.classList.contains("is-active"),
        collapsed: win.classList.contains("is-collapsed"),
        minimized: win.classList.contains("is-minimized"),
        // Pin is stack ownership, not geometry. Persist it with the same window
        // layout adapter so a refresh restores the pinned band without a second store.
        pinned: typeof isWindowPinned === "function"
          ? isWindowPinned(win)
          : win.dataset.windowPinned === "true",
        shadeWidth: inlineStyleValue(win, "--window-shade-width"),
        desklet: win.classList.contains("is-desklet"),
        zoomed: sideAskRestore ? win.dataset.sideaskRestoreZoomed === "true" : win.dataset.zoomed === "true",
        userPositioned: win.dataset.userPositioned === "true",
        layoutGroup: win.dataset.layoutGroup || "",
        frameOwner: sideAskRestore ? "sideask-restore" : "window",
        zIndex: workingSessionNumber(fullscreenLayer ?? win.style.zIndex, 0),
        frame: {
          left: frameValue("left", "sideaskRestoreLeft"),
          top: frameValue("top", "sideaskRestoreTop"),
          right: frameValue("right", "sideaskRestoreRight"),
          bottom: frameValue("bottom", "sideaskRestoreBottom"),
          width: frameValue("width", "sideaskRestoreWidth"),
          height: frameValue("height", "sideaskRestoreHeight"),
          maxHeight: frameValue("max-height", "sideaskRestoreMaxHeight"),
          transform: frameValue("transform", "sideaskRestoreTransform"),
        },
        restoreFrame: {
          left: win.dataset.restoreLeft || "",
          top: win.dataset.restoreTop || "",
          width: win.dataset.restoreWidth || "",
          height: win.dataset.restoreHeight || "",
        },
        // WM0 presentation extension (local version 1, global session stays v3).
        // A collapsed window's frame carries no height, so the height it had
        // before shading is kept here. An empty string means "let CSS decide",
        // not "missing"; the restore must not turn it into a measured value.
        presentation: {
          version: 1,
          shadeRestoreHeight: win.classList.contains("is-collapsed")
            ? win.dataset.shadeRestoreHeight ?? "" : "",
          shadeRestoreMaxHeight: win.classList.contains("is-collapsed")
            ? win.dataset.shadeRestoreMaxHeight ?? "" : "",
        },
      };
    });
  const activeWin = document.querySelector<HTMLElement>(".window.is-active:not(.is-hidden):not(.is-app-hidden)");
  return {
    activeAppId,
    runtimeEnvironment,
    sideAskEnabled,
    topZ,
    cascadeOffset,
    activeWindowName: activeWin?.dataset.window || "",
    windows,
  };
}

export const intrinsicSessionSizeWindowNames = new Set(["alarmClock"]);

export function applyWindowSessionFrame(win: HTMLElement | null | undefined, frame: WindowSessionFrame = {}): void {
  if (!win || isNarrowViewport()) return;
  if (typeof writerMode !== "undefined" && writerMode && win.dataset.window === "systemHelp") return;
  if (typeof writerMode !== "undefined" && writerMode
      && typeof writerModeCssOwnedWindows !== "undefined"
      && writerModeCssOwnedWindows.has(win.dataset.window)) return;
  const desktop = document.querySelector(".desktop");
  const desktopRect = desktop?.getBoundingClientRect();
  const maxWidth = Math.max(320, (desktopRect?.width || window.innerWidth) - 18);
  const maxHeight = Math.max(220, (desktopRect?.height || window.innerHeight) - 18);
  const parsePx = (value: unknown) => {
    const match = String(value || "").match(/^(-?\d+(?:\.\d+)?)px$/);
    return match ? Number(match[1]) : null;
  };
  const width = parsePx(frame.width);
  const height = parsePx(frame.height);
  const left = parsePx(frame.left);
  const top = parsePx(frame.top);
  const restoresIntrinsicSize = intrinsicSessionSizeWindowNames.has(win.dataset.window || "");

  setInlineStyleValue(
    win,
    "width",
    restoresIntrinsicSize
      ? ""
      : (width !== null ? `${clampWorkingSessionNumber(width, 180, maxWidth, 360)}px` : frame.width || ""),
  );
  setInlineStyleValue(
    win,
    "height",
    restoresIntrinsicSize
      ? ""
      : (height !== null ? `${clampWorkingSessionNumber(height, 120, maxHeight, 320)}px` : frame.height || ""),
  );
  setInlineStyleValue(win, "left", left !== null ? `${clampWorkingSessionNumber(left, 0, Math.max(0, maxWidth - 80), 18)}px` : frame.left || "");
  setInlineStyleValue(win, "top", top !== null ? `${clampWorkingSessionNumber(top, 0, Math.max(0, maxHeight - 40), 18)}px` : frame.top || "");
  setInlineStyleValue(win, "right", frame.right || "auto");
  setInlineStyleValue(win, "bottom", frame.bottom || "");
  setInlineStyleValue(win, "max-height", restoresIntrinsicSize ? "" : frame.maxHeight || "");
  setInlineStyleValue(win, "transform", frame.transform || "none");
}

// Restore a collapsed window's saved expanded size from the scene record.
// Older v3 records have no presentation object: fall back to the frame's own
// height so an upgraded record still expands to what it showed. An empty
// string stays empty -- CSS owns that height, it is not a missing value.
export function restoreWindowSessionPresentation(win: HTMLElement, entry: WindowSessionRecord): void {
  // Clear per-DOM leftovers even when switching to an older scene record.
  delete win.dataset.shadeRestoreHeight;
  delete win.dataset.shadeRestoreMaxHeight;
  if (!entry.collapsed) return;
  const presentation = entry.presentation?.version === 1 ? entry.presentation : null;
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  win.dataset.shadeRestoreHeight = text(presentation ? presentation.shadeRestoreHeight : entry.frame?.height);
  win.dataset.shadeRestoreMaxHeight = text(presentation ? presentation.shadeRestoreMaxHeight : entry.frame?.maxHeight);
}

export async function restoreWindowWorkingSession(state: WindowWorkingSessionState = {}): Promise<boolean> {
  // Instances re-mount by save order (§9B). At P0 every record is main and
  // "absent instance" IS main — the element stays bare. A record carrying a
  // real instance id is future multi-instance data; P1's restore calls the
  // lazy identity layer's save-order dedup (assignRestoreIds) before this loop.
  // A record that names a window since merged into another speaks for the
  // window that took over: that window's own record when it has one, else the
  // retired record renamed, and visible when any of them was.
  const savedWindows = Array.isArray(state.windows) ? state.windows : [];
  const windows = savedWindows.filter((entry) => !retiredWindowTarget(entry?.name));
  for (const entry of savedWindows) {
    const target = entry && retiredWindowTarget(entry.name);
    if (!target || !entry.visible) continue;
    const own = windows.findIndex((other) => other?.name === target && !(other.instance && other.instance !== "main"));
    const ownEntry = own >= 0 ? windows[own] : undefined;
    if (ownEntry) windows[own] = { ...ownEntry, visible: true };
    else windows.push({ ...entry, name: target });
  }
  // Moving to a new scene retires every pending title alignment: the delayed
  // callbacks were scheduled against the previous project's frames.
  document.querySelectorAll<HTMLElement>(".window[data-window]").forEach((win) => invalidateWindowAutoLayout(win));
  if (!windows.length) return false;

  // Unified spec W06: the saved environment is authoritative — including an
  // explicitly chosen "finder", which must survive the MultiFinder default
  // for new desks. Only a snapshot with no recorded environment falls back
  // to the startup default.
  assignRuntimeEnvironment( state.runtimeEnvironment === "multifinder" || state.runtimeEnvironment === "finder"
    ? state.runtimeEnvironment
    : startupEnvironment);
  assignTopZ( Math.min(windowLayerMaxZ, Math.max(topZ, workingSessionNumber(state.topZ, topZ))));
  assignCascadeOffset( workingSessionNumber(state.cascadeOffset, cascadeOffset));
  clearSideAskMode();
  quietStartup();

  const visibleWindows = windows
    .filter((entry) => (
      entry?.visible
      && !workingSessionExcludedWindowNames.has(entry.name)
      // A window its module builds has no markup until that module loads;
      // window.AISystem6WindowManager.openWindow() loads it through the registry, so the record counts as
      // the window. Without this every game and lab fell out of the restored
      // scene once its markup left index.html.
      && (AISystem6WindowManager.getWindow(entry.name) || window.AISystem6WindowRegistry.lazyWindowRecord(entry.name)
        // A whitelisted kind's instances are built by the identity layer (its
        // builder covers main too) — the record counts as the window, like the
        // lazy-record clause above.
        || window.AISystem6WindowInstances?.whitelist?.().includes(entry.name))
      && isWorkspaceWindowAllowed(entry.name)
    ))
    .sort((a, b) => workingSessionNumber(a.zIndex, 0) - workingSessionNumber(b.zIndex, 0));
  const shouldArrangeQuickDraftPair = visibleWindows.some((entry) => (
    entry.name === "quickDraft" && !entry.appHidden
  ));

  for (const entry of visibleWindows) {
    // A lazy window's module can fail to load (offline, a bad deploy); that
    // window stays closed and the rest of the scene still comes back. Second
    // instances go through the identity layer, then rejoin this restore.
    try {
      if (entry.instance && entry.instance !== "main") {
        await window.AISystem6WindowInstances?.open?.(entry.name, { instance: entry.instance });
      } else {
        await window.AISystem6WindowManager.openWindow(entry.name, {
          skipFinderMode: true,
          skipPlacement: true,
          skipFocus: true,
          skipSideAsk: entry.name === "quickDraft",
          // Keep a saved multi-DA desk intact; journey exclusivity is for summons.
          skipJourneyExclusive: true,
        });
      }
    } catch (error) {
      console.warn(`Working Session could not reopen "${entry.name}".`, error);
      continue;
    }
    // The record's OWN instance: the window that was just restored. This read
    // `instanceId` — a name this file never declares, so it resolved to the
    // write lease's boot-scope variable and asked for an instance that cannot
    // exist. Every restored window then skipped its saved app id, put-away state
    // and geometry below. Found by the contract that pins this line.
    const win = AISystem6WindowManager.getWindowInstance(entry.name, entry.instance || "main");
    if (!win) continue;
    win.dataset.app = entry.appId || getWindowAppId(win);
    ensureRunningApp(win.dataset.app, entry.name);
    win.classList.toggle("is-app-hidden", !!entry.appHidden);
    win.classList.toggle("is-minimized", !!entry.minimized);
    const shadeWidth = entry.shadeWidth
      || entry.frame?.width
      || `${Math.round(win.getBoundingClientRect().width)}px`;
    setInlineStyleValue(win, "--window-shade-width", entry.collapsed ? shadeWidth : "");
    win.classList.toggle("is-collapsed", !!entry.collapsed);
    win.classList.toggle("is-desklet", !!entry.desklet);
    win.dataset.zoomed = entry.zoomed ? "true" : "false";
    win.dataset.userPositioned = entry.userPositioned ? "true" : "false";
    win.dataset.layoutGroup = entry.layoutGroup || (typeof windowLayoutGroup === "function" ? windowLayoutGroup(win) : entry.appId || "");
    if (entry.restoreFrame) {
      win.dataset.restoreLeft = entry.restoreFrame.left || "";
      win.dataset.restoreTop = entry.restoreFrame.top || "";
      win.dataset.restoreWidth = entry.restoreFrame.width || "";
      win.dataset.restoreHeight = entry.restoreFrame.height || "";
    }
    applyWindowSessionFrame(win, entry.frame || {});
    // A collapsed window's height is CSS-owned (the title-bar stub). Clear any
    // inline height the frame pass just wrote, or the shade would open at a
    // pixel height instead of the stub, and remember the saved expanded size
    // for Expand to use.
    if (entry.collapsed) {
      setInlineStyleValue(win, "height", "");
      setInlineStyleValue(win, "max-height", "");
    }
    restoreWindowSessionPresentation(win, entry);
    if (
      !entry.collapsed && !entry.userPositioned
      && typeof isCenteredSystemWindow === "function"
      && isCenteredSystemWindow(win)
      && typeof placeCenteredSystemWindow === "function"
    ) {
      placeCenteredSystemWindow(win);
    } else if (typeof avoidWritingSpineOverlap === "function") {
      avoidWritingSpineOverlap(win);
    }
    const legacyQuickDraftSplit = entry.name === "quickDraft"
      && state.sideAskEnabled
      && entry.frameOwner !== "sideask-restore";
    if (legacyQuickDraftSplit) window.AISystem6WindowManager.maximizeWindow(win);
    const quickDraftWidth = Number(String(entry.frame?.width || "").match(/^(-?\d+(?:\.\d+)?)px$/)?.[1] || 0);
    if (entry.name === "quickDraft" && !shouldArrangeQuickDraftPair && (!entry.frame?.width || quickDraftWidth < 360)) {
      requestAnimationFrame(() => window.AISystem6WindowManager.maximizeWindow(win));
    }
    // Restore pin before the saved z-index so setWindowLayerZ clamps into the
    // pinned band. Unpinned peers and system-modal layers stay on their paths.
    if (typeof setWindowPinned === "function") {
      setWindowPinned(win, !!entry.pinned);
    } else if (entry.pinned) {
      win.dataset.windowPinned = "true";
    } else {
      delete win.dataset.windowPinned;
    }
    if (entry.zIndex) setWindowLayerZ(win, entry.zIndex);
  }

  const hiddenEntries = windows.filter((entry) => entry?.visible && entry.appHidden);
  hiddenEntries.forEach((entry) => {
    if (entry.appId) hiddenAppIds.add(entry.appId);
  });

  // Quick Draft opens beside the ordinary SideAsk window on desktop. During
  // resume, wait until every saved zoom/frame has been applied before laying
  // out that pair; otherwise the stale maximized frame can cover ClioTalk.
  const portrait = typeof isPortraitDocumentFlow === "function" && isPortraitDocumentFlow();
  if (shouldArrangeQuickDraftPair && !portrait && !isMultiFinderMode()) {
    await arrangeWindowAssistantSplit("quickDraft");
  }

  const foregroundEntries = visibleWindows.filter((entry) => !entry.minimized && !entry.appHidden);
  // Every entry here is a main instance (see the filter above), so the saved
  // key window resolves by name, with `entry.active` as the fallback — the
  // same read the desk has always made. P2 pairs this by instance again, once
  // a session can bring back more than one window per kind.
  const lastForegroundEntry = foregroundEntries.at(-1);
  const activeName = foregroundEntries.find((entry) => entry.name === state.activeWindowName || entry.active)?.name
    || lastForegroundEntry?.name;
  const activeWin = activeName ? AISystem6WindowManager.getWindow(activeName) : null;
  if (activeWin && !activeWin.classList.contains("is-hidden")) {
    window.AISystem6WindowManager.focusWindow(activeWin);
  } else if (lastForegroundEntry) {
    window.AISystem6WindowManager.focusWindow(AISystem6WindowManager.getWindow(lastForegroundEntry.name));
  } else {
    assignActiveAppId( "finder");
  }
  // Every restored window was opened without focus, so the portrait shell may
  // still reflect whichever saved frame happened to be visited last. Reconcile
  // it once, after the real foreground application has been restored.
  if (typeof syncMobileAppForeground === "function") syncMobileAppForeground();
  return true;
}

export function captureSelectionWorkingSession() {
  return {
    activeProjectId,
    selectedProjectId,
    selectedFolderId,
    selectedChatFileId,
    selectedDocumentFolderId,
    selectedDocumentItemKeys: [...selectedDocumentItemKeys],
    selectedDocumentAnchorKey,
    selectedMountedFile,
    selectedMountedFileNames: [...selectedMountedFileNames],
    selectedScrapId,
    selectedScrapIds: [...selectedScrapIds],
    selectedProjectReferenceId,
    selectedProjectCdItemId,
    selectedProjectCdItemIds: [...selectedProjectCdItemIds],
    selectedDraftIndex,
    activeTextFileId,
  };
}

export function restoreSelectionWorkingSession(state: SelectionWorkingSessionState = {}): boolean {
  if (state.activeProjectId && projects.some((project: ProjectRecord) => project.id === state.activeProjectId && !project.archived)) {
    assignActiveProjectId( state.activeProjectId);
    assignSelectedProjectId( state.selectedProjectId || activeProjectId);
    assignProjectScope(activeProjectId);
  }
  assignSelectedFolderId( state.selectedFolderId || selectedFolderId || "all");
  assignSelectedChatFileId( state.selectedChatFileId || null);
  assignSelectedDocumentFolderId( state.selectedDocumentFolderId || null);
  selectedDocumentItemKeys.clear();
  (Array.isArray(state.selectedDocumentItemKeys) ? state.selectedDocumentItemKeys : []).forEach((key) => selectedDocumentItemKeys.add(key));
  assignSelectedDocumentAnchorKey( state.selectedDocumentAnchorKey || "");
  assignSelectedMountedFile( state.selectedMountedFile || null);
  selectedMountedFileNames.clear();
  (Array.isArray(state.selectedMountedFileNames) ? state.selectedMountedFileNames : []).forEach((name) => selectedMountedFileNames.add(name));
  assignSelectedScrapId( state.selectedScrapId || null);
  selectedScrapIds.clear();
  (Array.isArray(state.selectedScrapIds) ? state.selectedScrapIds : []).forEach((id) => selectedScrapIds.add(id));
  assignSelectedProjectReferenceId( state.selectedProjectReferenceId || null);
  assignSelectedProjectCdItemId( state.selectedProjectCdItemId || null);
  selectedProjectCdItemIds.clear();
  (Array.isArray(state.selectedProjectCdItemIds) ? state.selectedProjectCdItemIds : []).forEach((id) => selectedProjectCdItemIds.add(id));
  assignSelectedDraftIndex( typeof state.selectedDraftIndex === "number" && Number.isInteger(state.selectedDraftIndex) ? state.selectedDraftIndex : selectedDraftIndex);
  assignActiveTextFileId( state.activeTextFileId || null);
  if (typeof renderDocuments === "function") renderDocuments();
  if (typeof renderProjectDisks === "function") renderProjectDisks();
  if (typeof renderScraps === "function") renderScraps();
  if (typeof renderProjectCd === "function") renderProjectCd();
  if (typeof renderMountedTextDisk === "function") renderMountedTextDisk();
  if (typeof window.AISystem6WritingFlow?.renderPipeline === "function") window.AISystem6WritingFlow?.renderPipeline?.();
  return true;
}

export function captureAssistantWorkingSession() {
  if (clioTalkTemporaryMode) {
    return {
      projectId: activeProjectId,
      activeChatFileId: null,
      prompt: "",
      conversation: [],
      compressedConversationMemory: { text: "", sourceMessages: 0, updatedAt: "" },
      nextTaskInputFileIds: [],
      lastAssistantText: "",
      lastUserText: "",
      messagesScrollTop: 0,
    };
  }
  const suspendedState = (typeof isSideAskClioTalkActive === "function" && isSideAskClioTalkActive() && sideAskClioTalkSession)
    ? sideAskClioTalkSession
    : null;
  return {
    projectId: activeProjectId,
    activeChatFileId: suspendedState ? String(suspendedState.activeChatFileId || "") : activeChatFileId,
    prompt: suspendedState ? String(suspendedState.prompt || "") : promptInput?.value || "",
    conversation: suspendedState
      ? (Array.isArray(suspendedState.conversation) ? suspendedState.conversation : []).map((item: ChatMessageRecord) => ({ ...item }))
      : conversation.map((item: ChatMessageRecord) => ({ ...item })),
    compressedConversationMemory: suspendedState
      ? { ...suspendedState.compressedConversationMemory }
      : { ...compressedConversationMemory },
    nextTaskInputFileIds: suspendedState
      ? [...(suspendedState.nextTaskInputFileIds || [])]
      : [...(window.nextTaskInputFileIds || [])],
    lastAssistantText: suspendedState ? String(suspendedState.lastAssistantText || "") : lastAssistantText,
    lastUserText: suspendedState ? String(suspendedState.lastUserText || "") : lastUserText,
    messagesScrollTop: suspendedState ? Number(suspendedState.scrollTop) || 0 : messagesEl?.scrollTop || 0,
  };
}

type AddMessageRecord = NonNullable<NonNullable<Parameters<typeof addMessage>[2]>["messageRecord"]>;

export function restoreAssistantWorkingSession(state: AssistantWorkingSessionState = {}): boolean {
  if (state.projectId && state.projectId !== activeProjectId) return false;
  assignClioTalkTemporaryMode( false);
  promptInput.value = String(state.prompt || "");
  conversation.length = 0;
  assignActiveChatFileId( String(state.activeChatFileId || "") || null);
  if (Array.isArray(state.conversation)) {
    conversation.push(...state.conversation.map((item) => ({
      ...item,
      role: item.role === "assistant" ? "assistant" : "user",
      content: String(item.content || ""),
    })));
  }
  if (typeof restoreClioImageInputsFromConversation === "function") restoreClioImageInputsFromConversation();
  assignCompressedConversationMemory( {
    text: String(state.compressedConversationMemory?.text || ""),
    sourceMessages: Number(state.compressedConversationMemory?.sourceMessages || 0),
    updatedAt: String(state.compressedConversationMemory?.updatedAt || ""),
  });
  window.nextTaskInputFileIds = new Set(
    Array.isArray(state.nextTaskInputFileIds) ? state.nextTaskInputFileIds : []
  );
  assignLastAssistantText( String(state.lastAssistantText || ""));
  assignLastUserText( String(state.lastUserText || ""));
  messagesEl.replaceChildren();
  conversation.forEach((item: AddMessageRecord, index: number) => addMessage(item.role, item.content, {
    messageRecord: item,
    messageIndex: index,
    grounding: item.grounding || null,
  }));
  renderClioTalkWelcome();
  renderAttachedClips();
  renderClioTalkRunAssembly();
  requestAnimationFrame(() => {
    messagesEl.scrollTop = Number(state.messagesScrollTop) || messagesEl.scrollHeight;
  });
  if (typeof updateMenuState === "function") updateMenuState();
  return true;
}

export function captureTeachTextWorkingSession() {
  return {
    projectId: activeProjectId,
    activeTextFileId,
    name: teachTextNameInput?.value || "",
    folder: teachTextFolderInput?.value || "",
    body: teachTextBodyInput?.value || "",
    statusKey: teachTextStatusEl?.dataset.statusKey || "",
    fileLabel: teachTextFileLabel,
    workflowState: teachTextWorkflowState,
    documentRole: teachTextDocumentRole,
    editor: captureTextControlWorkingSession(teachTextBodyInput),
  };
}

export function restoreTeachTextWorkingSession(state: TeachTextWorkingSessionState = {}): boolean {
  if (state.projectId && state.projectId !== activeProjectId) return false;
  assignActiveTextFileId( state.activeTextFileId || null);
  assignTeachTextDocumentRole( state.documentRole || teachTextDocumentRole || "manuscript");
  teachTextNameInput.value = String(state.name || "");
  teachTextFolderInput.value = String(state.folder || "");
  teachTextBodyInput.value = String(state.body || "");
  // Restoring a scene fills the editor for whichever tab is active, so the
  // editor now speaks for that tab and capturing it is truthful. Without this
  // the TeachText window's capture guard (captureActiveTeachTextTabState) would treat a restored
  // session as "never loaded" and stop saving the writer's edits.
  if (typeof markTeachTextTabLoaded === "function") markTeachTextTabLoaded();
  assignTeachTextFileLabel( normalizeFileLabel(state.fileLabel || ""));
  setTeachTextWorkflowState(state.workflowState || teachTextFileLabel || "draft");
  // The document tab records what its own text actually is, so ask it before
  // guessing. A session restored without a status key used to be called
  // "modified" purely because it had text in it -- which meant a project
  // restored from a backup, whose disk says "saved" and whose content was
  // just written by the import, announced unsaved changes and then blocked
  // the next window behind a save prompt. Guessing stays as the last resort,
  // where there is genuinely nothing to ask.
  const restoredTabStatus = (() => {
    if (state.statusKey) return state.statusKey;
    if (typeof getDocumentTabs !== "function") return "";
    const project = typeof getActiveProject === "function" ? getActiveProject() : null;
    if (!project) return "";
    const tabs = getDocumentTabs("teachText", project) || [];
    const active = tabs.find((tab) => tab?.id === state.activeTabId) || tabs[0];
    return String(active?.state?.statusKey || "");
  })();
  setTeachTextStatus(restoredTabStatus || (teachTextBodyInput.value ? "modified" : "unsaved"));
  if (typeof syncTeachTextLabelControl === "function") syncTeachTextLabelControl();
  if (typeof syncTeachTextPreview === "function") syncTeachTextPreview();
  if (typeof updateTeachTextBoundaries === "function") updateTeachTextBoundaries();
  if (typeof updateTeachTextDeskState === "function") updateTeachTextDeskState();
  requestAnimationFrame(() => {
    restoreTextControlWorkingSession(teachTextBodyInput, state.editor || state, { windowName: "teachText" });
  });
  return true;
}

export function captureFileFloppyWorkingSession() {
  return {
    projectId: mountedTextDisk.projectId,
    mountedTextDisk: cloneWorkingSessionValue(mountedTextDisk, {
      files: [],
      fileBodies: {},
      fileDiagnostics: {},
      fileSources: {},
      chunks: 0,
      projectId: null,
    }),
    selectedMountedFile,
    selectedMountedFileNames: [...selectedMountedFileNames],
  };
}

export function restoreFileFloppyWorkingSession(state: FileFloppyWorkingSessionState = {}): boolean {
  if (state.projectId && state.projectId !== activeProjectId) return false;
  const disk = state.mountedTextDisk || {};
  mountedTextDisk.files = Array.isArray(disk.files) ? [...disk.files] : [];
  mountedTextDisk.fileBodies = { ...(disk.fileBodies || {}) };
  mountedTextDisk.fileDiagnostics = { ...(disk.fileDiagnostics || {}) };
  mountedTextDisk.fileSources = { ...(disk.fileSources || {}) };
  // ClioWorks v4: native Office packages ride the same session snapshot.
  // Restoring them reattaches original bytes; a missing/older snapshot simply
  // leaves the store empty (versioned field extension, no migration).
  Object.assign(mountedTextDisk, { nativeFiles: { ...(disk.nativeFiles || {}) } });
  mountedTextDisk.chunks = Number(disk.chunks || 0);
  mountedTextDisk.projectId = disk.projectId || state.projectId || null;
  assignSelectedMountedFile( state.selectedMountedFile || mountedTextDisk.files[0] || null);
  selectedMountedFileNames.clear();
  (Array.isArray(state.selectedMountedFileNames) ? state.selectedMountedFileNames : [selectedMountedFile])
    .filter(Boolean)
    .forEach((name) => selectedMountedFileNames.add(name));
  if (typeof updateFilePickerLabels === "function") updateFilePickerLabels();
  if (typeof renderMountedTextDisk === "function") renderMountedTextDisk();
  return true;
}

export function clearFileFloppyWorkingSession(state: FileFloppyWorkingSessionState = {}, options: { projectId?: string } = {}): FileFloppyWorkingSessionState | undefined {
  if (!options.projectId || state.projectId !== options.projectId) return state;
  return undefined;
}

export function captureReaderWorkingSession() {
  if (typeof captureActiveReaderTabState === "function") captureActiveReaderTabState();
  return {
    projectId: activeProjectId,
    currentReaderPage: cloneWorkingSessionValue(currentReaderPage, null),
    currentReaderClipCount,
    readerUrl: readerUrlInput?.value || "",
    scrollTop: readerContentEl?.scrollTop || 0,
  };
}

export async function restoreReaderWorkingSession(state: ReaderWorkingSessionState = {}): Promise<boolean> {
  if (state.projectId && state.projectId !== activeProjectId) return false;
  await window.AISystem6Runtime?.restoreApplication?.("reader", state);
  if (typeof renderReaderTabs === "function") renderReaderTabs();
  if (state.currentReaderPage?.text) {
    await openReaderDocument(state.currentReaderPage);
    requestAnimationFrame(() => {
      readerContentEl.scrollTop = Number(state.scrollTop) || 0;
    });
  } else if (
    typeof openReaderDocumentTab === "function"
    && typeof activeReaderTab === "function"
    && activeReaderTab()
  ) {
    openReaderDocumentTab(activeReaderTab()?.id);
  }
  if (readerUrlInput) readerUrlInput.value = String(state.readerUrl || "");
  assignCurrentReaderClipCount( Number(state.currentReaderClipCount || currentReaderClipCount || 0));
  return true;
}

export function captureTimeMachineWorkingSession() {
  return window.AISystem6TimeMachine?.captureSession?.() || {
    projectId: activeProjectId,
    activeTabId: "",
  };
}

export async function restoreTimeMachineWorkingSession(state: { projectId?: string | null; [field: string]: unknown } = {}): Promise<boolean> {
  if (state.projectId && state.projectId !== activeProjectId) return false;
  await window.AISystem6LazyLoader.ensureTimeMachineModule();
  return !!window.AISystem6TimeMachine?.restoreSession?.(state);
}

export function captureWritingFlowWorkingSession() {
  return {
    projectId: activeProjectId,
    toolsShaded: writingToolsPanelEl?.classList.contains("is-shaded") || false,
    toolsClosed: writingToolsPanelEl?.classList.contains("is-closed") || false,
    toolsViewMode: writingToolsViewMode,
    selectedDraftIndex,
    questionSheet: questionSheetBodyInput?.value || "",
    outline: outlineContentEl?.value || "",
    draftTitle: draftTitleInput?.value || "",
    draftBody: draftBodyInput?.value || "",
    draftSection: draftSectionSelectEl?.value || "",
    questionEditor: captureTextControlWorkingSession(questionSheetBodyInput),
    outlineEditor: captureTextControlWorkingSession(outlineContentEl),
    draftEditor: captureTextControlWorkingSession(draftBodyInput),
  };
}

export function restoreWritingFlowWorkingSession(state: WritingFlowWorkingSessionState = {}): boolean {
  if (state.projectId && state.projectId !== activeProjectId) return false;
  writingToolsPanelEl?.classList.toggle("is-shaded", !!state.toolsShaded);
  writingToolsPanelEl?.classList.toggle("is-closed", !!state.toolsClosed);
  if (typeof syncWritingFlowClosed === "function") syncWritingFlowClosed();
  if (state.toolsViewMode === "small-icon" || state.toolsViewMode === "icon") assignWritingToolsViewMode( state.toolsViewMode);
  if (typeof applyWritingToolsViewMode === "function") applyWritingToolsViewMode();
  if (typeof syncWritingToolsShadeToggle === "function") syncWritingToolsShadeToggle();
  assignSelectedDraftIndex( typeof state.selectedDraftIndex === "number" && Number.isInteger(state.selectedDraftIndex) ? state.selectedDraftIndex : selectedDraftIndex);
  if (questionSheetBodyInput) questionSheetBodyInput.value = String(state.questionSheet || questionSheetBodyInput.value || "");
  if (outlineContentEl) outlineContentEl.value = String(state.outline || outlineContentEl.value || "");
  if (draftTitleInput) draftTitleInput.value = String(state.draftTitle || draftTitleInput.value || "");
  if (draftBodyInput) draftBodyInput.value = String(state.draftBody || draftBodyInput.value || "");
  if (draftSectionSelectEl && state.draftSection) draftSectionSelectEl.value = String(state.draftSection);
  if (typeof window.AISystem6WritingFlow?.savePipelineData === "function") window.AISystem6WritingFlow?.savePipelineData?.();
  if (typeof window.AISystem6WritingFlow?.renderPipeline === "function") window.AISystem6WritingFlow?.renderPipeline?.();
  requestAnimationFrame(() => {
    if (draftSectionSelectEl && state.draftSection) draftSectionSelectEl.value = String(state.draftSection);
    restoreTextControlWorkingSession(questionSheetBodyInput, state.questionEditor || { scrollTop: state.questionScrollTop }, { windowName: "questionSheet" });
    restoreTextControlWorkingSession(outlineContentEl, state.outlineEditor || { scrollTop: state.outlineScrollTop }, { windowName: "outline" });
    restoreTextControlWorkingSession(draftBodyInput, state.draftEditor || { scrollTop: state.draftScrollTop }, { windowName: "sectionDrafts" });
  });
  return true;
}

export function captureReviewDeskWorkingSession() {
  return {
    projectId: activeProjectId,
    body: reviewDeskBodyInput?.value || "",
    dirty: !!reviewDeskDirty,
    section: reviewSectionSelectEl?.value || "",
    editor: captureTextControlWorkingSession(reviewDeskBodyInput),
    previewHidden: reviewDeskPreviewEl?.classList.contains("is-hidden") ?? true,
  };
}

export function restoreReviewDeskWorkingSession(state: ReviewDeskWorkingSessionState = {}): boolean {
  if (state.projectId && state.projectId !== activeProjectId) return false;
  if (reviewDeskBodyInput) reviewDeskBodyInput.value = String(state.body || "");
  assignReviewDeskDirty( !!state.dirty);
  if (reviewSectionSelectEl && state.section) reviewSectionSelectEl.value = String(state.section);
  if (typeof syncReviewDeskPreview === "function") syncReviewDeskPreview({ force: true });
  reviewDeskPreviewEl?.classList.toggle("is-hidden", state.previewHidden !== false);
  reviewDeskBodyInput?.classList.toggle("is-hidden", state.previewHidden === false);
  if (typeof updateReviewDeskStats === "function") updateReviewDeskStats();
  requestAnimationFrame(() => {
    if (reviewSectionSelectEl && state.section) {
      reviewSectionSelectEl.value = String(state.section);
      const index = Number(reviewSectionSelectEl.value || 0);
      if (typeof selectStyleCheckSection === "function") selectStyleCheckSection(index);
      if (typeof selectClaimCheckSection === "function") selectClaimCheckSection(index);
    }
    restoreTextControlWorkingSession(reviewDeskBodyInput, state.editor || { scrollTop: state.scrollTop }, { windowName: "reviewDesk" });
  });
  return true;
}

export function registerDefaultWorkingSessionAdapters() {
  registerWorkingSessionAdapter({ id: "windows", capture: captureWindowWorkingSession, restore: restoreWindowWorkingSession });
  registerWorkingSessionAdapter({ id: "selection", capture: captureSelectionWorkingSession, restore: restoreSelectionWorkingSession });
  registerWorkingSessionAdapter({ id: "assistant", capture: captureAssistantWorkingSession, restore: restoreAssistantWorkingSession });
  registerWorkingSessionAdapter({ id: "teachText", capture: captureTeachTextWorkingSession, restore: restoreTeachTextWorkingSession });
  registerWorkingSessionAdapter({
    id: "fileFloppy",
    capture: captureFileFloppyWorkingSession,
    restore: restoreFileFloppyWorkingSession,
    clear: clearFileFloppyWorkingSession,
  });
  registerWorkingSessionAdapter({ id: "reader", capture: captureReaderWorkingSession, restore: restoreReaderWorkingSession });
  registerWorkingSessionAdapter({ id: "timeMachine", capture: captureTimeMachineWorkingSession, restore: restoreTimeMachineWorkingSession });
  registerWorkingSessionAdapter({ id: "writingFlow", capture: captureWritingFlowWorkingSession, restore: restoreWritingFlowWorkingSession });
  registerWorkingSessionAdapter({ id: "reviewDesk", capture: captureReviewDeskWorkingSession, restore: restoreReviewDeskWorkingSession });
}

registerDefaultWorkingSessionAdapters();

// What a Project Hard Disk backup may carry — an allow-list, so a future
// adapter joins a backup only when someone adds it here. File Floppy stays
// out: it is temporary context, not durable Project Hard Disk state.
// Credentials, model keys, and Control Panel settings never enter a scene at
// all; they live in localStorage and the separate "settings" record.
export const workingSessionBackupAdapterIds = Object.freeze([
  "windows",
  "selection",
  "assistant",
  "teachText",
  "reader",
  "timeMachine",
  "writingFlow",
  "reviewDesk",
]);

export async function readWorkingSessionForBackup(projectId: string | null | undefined): Promise<{ version: number; savedAt: unknown; projectId: string | null; adapters: WorkingSessionSnapshot["adapters"] } | null> {
  const snapshot = await readWorkingSessionSnapshot(workingSessionScopeKey(projectId));
  if (!isValidWorkingSessionSnapshot(snapshot)) return null;
  const adapters: WorkingSessionSnapshot["adapters"] = {};
  workingSessionBackupAdapterIds.forEach((id) => {
    if (snapshot.adapters[id] !== undefined) adapters[id] = snapshot.adapters[id];
  });
  return {
    version: workingSessionVersion,
    savedAt: snapshot.savedAt || "",
    projectId: projectId || null,
    adapters,
  };
}

// The working session's public surface (P4 pre-B): callers ask this object
// instead of the bare globals; the bare names stay beside it until every call
// site moves.
window.AISystem6WorkingSession = Object.freeze({
  registerWorkingSessionAdapter,
  readWorkingSessionSnapshot,
  writeWorkingSessionSnapshot,
  deleteWorkingSessionSnapshot,
  listWorkingSessionScopeKeys: workingSessionListScopeKeys,
  captureWorkingSessionSnapshot,
  scheduleWorkingSessionSave: workingSessionScheduleSave,
  flushWorkingSessionSave,
  scheduleWorkingSessionCommit,
  restoreWindowWorkingSession,
  captureTextControlWorkingSession,
  restoreTextControlWorkingSession,
  currentWorkingSessionKey,
  workingSessionScopeKey,
});


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get registerWorkingSessionAdapter() { return registerWorkingSessionAdapter; },
  get setInlineStyleValue() { return setInlineStyleValue; },
});
