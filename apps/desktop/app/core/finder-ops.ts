// @ts-check
// Finder operations (lazy): the drop matrix, the operation log and its
// rollback, undo, desktop placement and Put Away. Inline rename, New Folder,
// clean up of Finder windows and the Finder clipboard join in later lanes.
//
// Every write goes through stores.projects.commit, so a refused write puts the
// records back; the log also keeps each operation's `before` so the Finder can
// restore what it changed and say so. Undo is the same in every era: a 50-step
// stack, offered to the desk's Edit > Undo through core/desk-undo.js.
import { activeProjectId, activeTextFileId, assignSelectedChatFileId, assignSelectedDocumentFolderId, chatFiles, chatFolders, currentLanguage, documentIconGridEl, finderContainerWindowNames, openDesktopIcon, projectDiskGridEl, projects, selectDesktopIcon, selectedChatFileId, selectedFolderId, teachTextFolderInput, teachTextNameInput, trashItems, windowViewModes } from "../../app.ts";
import { restoreTrashItem } from "./desktop-runtime.ts";
import { dispatchInternalDrop } from "./drag-drop.ts";
import { activeAppId, isClassicFinderEra, isPhoneFinderViewport } from "./multi-finder.ts";
import { updateMenuState } from "./window-manager.ts";
import { leaseState } from "./write-lease.ts";
import type { FinderDragPayload } from "./drag-drop.ts";
import { ensureFinderSpaceModule, loadStylesheetOnce, tr } from "./config.ts";
import { markDeskDirty, setStatus } from "./persistence-status.ts";
import { getActiveEditableElement, getDocumentDropFolderName, isDocumentFolderDescendant } from "../features/documents-chat.ts";
import { assignFinderPlacementVersion, finderPlacementVersion, finderSortReversed, getActiveProject, getSelectedFolder, isDefaultFolderName, isFinderListMode, isInActiveProject, toggleFinderSortReversed } from "../features/project-disk.ts";
import { renderDocuments } from "../windows/windows/documents/window.ts";
import { renderProjectDisks } from "../windows/windows/project-disk/window.ts";
import { syncTeachTextNameDisplay } from "../windows/windows/teachtext/window.ts";
import { putAwayTrashItem } from "../windows/windows/trash/window.ts";

(function () {
  const LOG_LIMIT = 50;
  const CLASSIC_ERAS = new Set(["classic", "system-6", "system-7", "platinum", "drawing-board", "nextstep"]);
  const UNDOABLE = new Set(["move", "copy", "alias", "place", "rename", "create", "trash", "clean-up"]);

  type Point = { x: number; y: number };
  type Size = { w: number; h: number };
  type Placement = { x?: number; y?: number; desktop?: Point | null };
  type WindowState = { view?: string; sort?: { key?: string; reversed?: boolean }; scroll?: { top?: number; left?: number } };
  /** A chat file, folder or project as the Finder reads and writes it. */
  interface FinderRecord extends DeskRecord {
    projectId?: string | null;
    folderId?: string | null;
    parentId?: string | null;
    aliasTarget?: { kind?: string; id?: string } | null;
    type?: string;
    placement?: Placement | null;
    windowState?: WindowState;
    rootWindowState?: WindowState;
    titleMode?: string;
    body?: string;
    messages?: ChatMessageRecord[];
  }
  type RecordLists = { chatFiles?: FinderRecord[]; chatFolders?: FinderRecord[]; projects?: FinderRecord[] };
  type Collections = Required<RecordLists>;
  /** A field's value as it was, or ABSENT when the record did not have it. */
  type FieldValues = Record<string, unknown>;
  type Snapshot = Record<string, FieldValues>;
  type DragData = FinderDragPayload & { mounted?: boolean; sourceVolume?: string; windowPositions?: Record<string, Point> | null; source?: string };
  /** The drop target finder-drag.js describes. */
  type DropDescriptor = { kind?: string; dropTarget?: string; projectId?: string | null; folderId?: string; window?: boolean; sameWindow?: boolean; listMode?: boolean };
  /** Modifier keys and desk facts for a drop. */
  type DropMods = { era?: string; altKey?: boolean; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; mountedDisk?: boolean; phone?: boolean; activeProjectId?: string | null; isDescendant?: (folderId: string, possibleAncestorId: string) => boolean };
  /** What classicEra and the snap rule read; a drag payload stands in for the modifiers on a window drop. */
  type EraMods = { era?: string; metaKey?: boolean; [field: string]: unknown };
  type LogEntry = {
    op: string;
    keys: string[];
    before: Snapshot;
    after: Snapshot;
    at: number;
    projectId: string | null;
    created?: string[];
    trashed?: TrashRecord[];
    stamps?: Record<string, string>;
  };
  type LogExtra = { created?: string[]; trashed?: TrashRecord[] };
  type CommitOptions = {
    before?: Snapshot;
    draft?: (collections: Collections) => void;
    rollback?: (collections: Collections) => void;
    quiet?: boolean;
    log?: boolean;
    extra?: LogExtra;
  };
  const opLog: LogEntry[] = [];
  const undoStack: LogEntry[] = [];

  function classicEra(mods: EraMods = {}): boolean {
    if (mods.era) return CLASSIC_ERAS.has(mods.era);
    return typeof isClassicFinderEra === "function" ? isClassicFinderEra() : true;
  }

  function status(key: string, ...args: unknown[]) {
    if (typeof setStatus === "function" && typeof tr === "function") setStatus(tr(key, ...args));
  }

  // ---------------------------------------------------------------------------
  // Drop matrix (pure). dragData is the drag payload; target describes the drop
  // target ({ kind, projectId, folderId }); mods carries the modifier keys plus
  // { era, mountedDisk, activeProjectId, isDescendant }.
  function sourceKind(dragData: DragData = {}, mods: DropMods = {}): string {
    if (mods.mountedDisk || dragData.mounted === true) return "disk-mounted";
    if (dragData.type === "project") return "disk-ejected";
    if (dragData.type === "file") return "file";
    if (dragData.type === "document-folder" || dragData.type === "folder") return "folder";
    if (!dragData.type || dragData.type === "system-icon") return "system-icon";
    return dragData.type;
  }

  function draggedFolderIds(dragData: DragData): string[] {
    const ids = Array.isArray(dragData.items)
      ? dragData.items.filter((item) => item.type === "folder" || item.type === "document-folder").map((item) => item.id)
      : [];
    if ((dragData.type === "document-folder" || dragData.type === "folder") && dragData.id) ids.push(dragData.id);
    return ids;
  }

  function decideDrop(dragData: DragData = {}, target: DropDescriptor = {}, mods: DropMods = {}): string {
    const kind = target.kind || "other";
    const source = sourceKind(dragData, mods);
    if (kind === "project-ejected") return "refuse:finder_refuse_ejected_readonly";
    // The File Floppy icon is a desk icon: it moves on the desk, and Trash ejects it.
    if (source === "mounted-disk") return kind === "desktop" ? "place" : kind === "trash" ? "dispatch" : "refuse:";
    if (source === "disk-mounted") {
      if (kind === "trash") return "refuse:finder_refuse_mounted_disk_trash";
      return kind === "desktop" ? "place" : "refuse:";
    }
    if (source === "disk-ejected") {
      if (kind === "trash") return "eject";
      return kind === "desktop" ? "place" : "dispatch";
    }
    if (source === "system-icon") return kind === "desktop" ? "place" : "refuse:";
    if (source !== "file" && source !== "folder") return "dispatch";
    // The background of the window the items came from: no modifier places
    // them where they were let go; a list view has no place to put them.
    if (target.window && target.sameWindow && !mods.altKey) return target.listMode || mods.phone ? "refuse:" : "place";
    if (kind === "folder" || kind === "project-mounted") {
      const into = target.folderId || "";
      const isDescendant = mods.isDescendant
        || (typeof isDocumentFolderDescendant === "function" ? isDocumentFolderDescendant : () => false);
      if (into && draggedFolderIds(dragData).some((id) => id === into || isDescendant(into, id))) {
        return "refuse:finder_refuse_into_itself";
      }
    }
    if (kind === "desktop") return "place";
    if (kind === "trash") return "dispatch";
    if (kind !== "folder" && kind !== "project-mounted") return "dispatch";
    const from = dragData.sourceVolume && dragData.sourceVolume !== "system" ? dragData.sourceVolume : dragData.projectId || "";
    const to = target.projectId || mods.activeProjectId || from;
    if (from && to && from !== to) return "copy";
    if (mods.altKey && mods.metaKey) return classicEra(mods) ? "copy" : "alias";
    if (mods.altKey) return "copy";
    return "move";
  }

  // ---------------------------------------------------------------------------
  // Records, commits and the log.
  function live(): Collections {
    return {
      chatFiles: typeof chatFiles !== "undefined" ? chatFiles : [],
      chatFolders: typeof chatFolders !== "undefined" ? chatFolders : [],
      projects: typeof projects !== "undefined" ? projects : [],
    };
  }

  const DIRTY_KIND: Record<string, string> = { folder: "chatFolders", file: "chatFiles", project: "projects" };

  function parseKey(key: string | undefined): { type: string; id: string } {
    const at = String(key).indexOf(":");
    const type = String(key).slice(0, at);
    return { type: type === "document-folder" ? "folder" : type, id: String(key).slice(at + 1) };
  }

  function recordOf(collections: RecordLists, key: string | undefined): FinderRecord | null {
    const { type, id } = parseKey(key);
    const list = type === "folder" ? collections.chatFolders : type === "file" ? collections.chatFiles : type === "project" ? collections.projects : null;
    return list?.find((record) => record.id === id) || null;
  }

  // The store's draft names its lists by key; the Finder's are always there.
  function collectionsOf(draft: RecordLists): Collections {
    return { chatFiles: draft.chatFiles || [], chatFolders: draft.chatFolders || [], projects: draft.projects || [] };
  }

  const ABSENT = { absent: true };

  function isAbsent(value: unknown): value is typeof ABSENT {
    return !!value && typeof value === "object" && "absent" in value && value.absent === true;
  }

  function pick(record: FinderRecord | null, fields: string[]): FieldValues {
    const out: FieldValues = {};
    fields.forEach((field) => {
      out[field] = record && Object.prototype.hasOwnProperty.call(record, field)
        ? structuredClone(record[field])
        : ABSENT;
    });
    return out;
  }

  function putBack(record: FinderRecord | null, values: FieldValues | undefined): void {
    if (!record || !values) return;
    Object.entries(values).forEach(([field, value]) => {
      if (isAbsent(value)) delete record[field];
      else record[field] = structuredClone(value);
    });
  }

  function bumpAndNotify(keys: string[], op: string): void {
    if (typeof finderPlacementVersion === "number") assignFinderPlacementVersion(finderPlacementVersion + 1);
    try {
      window.dispatchEvent(new CustomEvent("ais6:finder-changed", { detail: { keys, op } }));
    } catch {}
    if (typeof renderDocuments === "function") renderDocuments();
    if (typeof renderProjectDisks === "function") renderProjectDisks();
    if (typeof updateMenuState === "function") updateMenuState();
  }

  function failureKey() {
    return typeof leaseState !== "undefined" && leaseState?.readOnly ? "finder_read_only" : "finder_op_failed";
  }

  function activeProject(): string | null {
    return typeof activeProjectId !== "undefined" ? activeProjectId : "";
  }

  function log(op: string, keys: string[], before: Snapshot, after: Snapshot, extra: LogExtra = {}): LogEntry {
    const entry: LogEntry = { op, keys, before, after, at: Date.now(), projectId: activeProject(), ...extra };
    // What a created record looked like when it was made: Undo removes it only
    // while nothing has been written into it since.
    if (entry.created) entry.stamps = Object.fromEntries(entry.created.map((key) => [key, recordOf(live(), key)?.updatedAt || ""]));
    opLog.push(entry);
    if (opLog.length > LOG_LIMIT) opLog.shift();
    if (UNDOABLE.has(op)) {
      undoStack.push(entry);
      if (undoStack.length > LOG_LIMIT) undoStack.shift();
    }
    return entry;
  }

  // One write: mutate(record, key) runs on the commit draft (or on the live
  // records when the store is missing). A refused write restores `before`,
  // repaints and reports finder_op_failed; a desk that lost its write lease
  // reports finder_read_only. Returns the logged entry, or null.
  async function commitFields(op: string, keys: string[], fields: string[], mutate: (record: FinderRecord, key: string) => void, options: CommitOptions = {}): Promise<LogEntry | true | null> {
    const records = live();
    const before: Snapshot = options.before || Object.fromEntries(keys.map((key) => [key, pick(recordOf(records, key), fields)]));
    const store = window.AISystem6StateStores?.projects;
    try {
      if (typeof store?.commit === "function") {
        await store.commit((draft: RecordLists) => {
          keys.forEach((key) => {
            const record = recordOf(draft, key);
            if (record) mutate(record, key);
          });
          options.draft?.(collectionsOf(draft));
        });
      } else {
        keys.forEach((key) => {
          const record = recordOf(records, key);
          if (!record) return;
          mutate(record, key);
          const { type, id } = parseKey(key);
          if (typeof markDeskDirty === "function") markDeskDirty(DIRTY_KIND[type], id);
        });
        options.draft?.(records);
        const saved = typeof window.AISystem6DeskState?.saveDeskState === "function" ? await window.AISystem6DeskState.saveDeskState() : true;
        if (saved === false) status("finder_read_only");
      }
    } catch (error) {
      const failure = error;
      if (!(typeof failure === "object" && failure !== null && "code" in failure && failure.code === "STORE_PERSIST_FAILED")) throw failure;
      keys.forEach((key) => {
        putBack(recordOf(records, key), before[key]);
        const { type, id } = parseKey(key);
        if (typeof markDeskDirty === "function") markDeskDirty(DIRTY_KIND[type], id);
      });
      options.rollback?.(records);
      if (!options.quiet) bumpAndNotify(keys, op);
      status(failureKey());
      return null;
    }
    const after = Object.fromEntries(keys.map((key) => [key, pick(recordOf(records, key), fields)]));
    const entry = options.log === false ? null : log(op, keys, before, after, options.extra);
    if (!options.quiet) bumpAndNotify(keys, op);
    return entry || true;
  }

  // A pressed desktop object carries no item list: the selected desktop
  // objects travel with it.
  function selectedDesktopKeys(dragData: DragData): string[] {
    if (typeof document === "undefined" || !document.querySelectorAll) return [];
    const keys = [...document.querySelectorAll<HTMLElement>(".desktop-object.is-selected")].map((el) => el.dataset.finderKey).filter(isKey);
    const pressed = `${dragData.type === "file" ? "file" : "folder"}:${dragData.id}`;
    return keys.includes(pressed) ? keys : [];
  }

  function keysOf(dragData: DragData = {}): string[] {
    const desk = !dragData.items?.length ? selectedDesktopKeys(dragData) : [];
    if (desk.length) return desk;
    const items = Array.isArray(dragData.items) && dragData.items.length
      ? dragData.items
      : dragData.type && dragData.id ? [{ type: dragData.type, id: dragData.id }] : [];
    return [...new Set(items
      .filter((item) => !!item.type && ["file", "folder", "document-folder"].includes(item.type))
      .map((item) => `${item.type === "file" ? "file" : "folder"}:${item.id}`))];
  }

  // ---------------------------------------------------------------------------
  // Place on the desktop. positions: { "file:<id>" | "folder:<id>": {x, y} } in
  // desktop-layer px, already offset per item from the pressed one. A classic
  // era keeps the release point; Cmd, or any modern era, snaps to the grid.
  // Every desktop object carries data-finder-key (finder-desk.js sync).
  function isKey(key: string | undefined): key is string {
    return key !== undefined;
  }

  function isPoint(value: unknown): value is Point {
    return !!value && typeof value === "object" && "x" in value && "y" in value && typeof value.x === "number" && typeof value.y === "number";
  }

  function snapper(mods: EraMods): (point: Point) => Point {
    if (classicEra(mods) && !mods.metaKey) return (point) => point;
    const desk = window.AISystem6FinderDesk;
    const snapPoint = desk?.snapPoint;
    // finder-desk.js snapPoint answers the snapped point.
    if (typeof snapPoint === "function") return (point) => { const snapped = snapPoint(point); return isPoint(snapped) ? snapped : point; };
    const space = window.AISystem6FinderSpace;
    if (!space) return (point) => point;
    const grid = space.gridFor(classicEra(mods) ? "classic" : "modern", {});
    return (point) => space.snap(point, grid);
  }

  async function place(dragData: DragData = {}, options: { positions?: Record<string, Point>; target?: HTMLElement | null } = {}, mods: DropMods = {}): Promise<boolean> {
    const positions = options.positions || {};
    const placed = Object.entries(positions).filter(([key]) => /^(file|folder):/.test(key));
    const keys = placed.map(([key]) => key);
    if (!keys.length) return false;
    if (!window.AISystem6FinderSpace && typeof ensureFinderSpaceModule === "function") {
      await ensureFinderSpaceModule().catch(() => {});
    }
    const snap = snapper(mods);
    const points = Object.fromEntries(placed.map(([key, at]) => {
      const point = snap({ x: Math.round(at.x), y: Math.round(at.y) });
      return [key, { x: Math.round(point.x), y: Math.round(point.y) }];
    }));
    const entry = await commitFields("place", keys, ["placement"], (record, key) => {
      record.placement = { ...(record.placement || {}), desktop: points[key] };
    });
    if (entry && !window.AISystem6FinderDesk && typeof window.AISystem6LazyLoader.ensureFinderDeskModule === "function") {
      window.AISystem6LazyLoader.ensureFinderDeskModule().catch(() => {});
    }
    return !!entry;
  }

  // File > Put Away for desktop objects: back into the folder window they never
  // left. folderId/parentId are untouched.
async function putAwayDesktop(keys?: string[] | null): Promise<boolean> {
    const list = keys || [...document.querySelectorAll<HTMLElement>(".desktop-object.is-selected")].map((el) => el.dataset.finderKey).filter(isKey);
    const own = list.filter((key) => recordOf(live(), key)?.placement?.desktop);
    if (!own.length) return false;
    const entry = await commitFields("put-away", own, ["placement"], (record) => {
      record.placement = { ...(record.placement || {}), desktop: null };
    });
    if (entry) {
      const record = recordOf(live(), own[0]);
      const name = record ? (parseKey(own[0]).type === "folder" && typeof window.AISystem6ProjectDisk.displayFolderName === "function" ? window.AISystem6ProjectDisk.displayFolderName(record.name) : record.name) : "";
      status("put_away_desktop_done", name);
    }
    return !!entry;
  }

  // Rename. In a classic era it is the only step Undo can take back. Resolves
  // false when the record is gone, left the project, or the name is refused.
async function rename(key: string, name: string | undefined): Promise<boolean> {
    const value = String(name || "").trim();
    const { type, id } = parseKey(key);
    const current = recordOf(live(), key);
    if (!value || !current) return false;
    if (typeof isInActiveProject === "function" && !isInActiveProject(current)) return false;
    const folder = type === "folder";
    const stored = folder && typeof isDefaultFolderName === "function" && isDefaultFolderName(value) ? "General" : value;
    const entry = await commitFields("rename", [key], ["name", "titleMode", "updatedAt"], (record) => {
      record.name = stored;
      if (!folder && record.type === "chat") record.titleMode = "manual";
      record.updatedAt = new Date().toISOString();
    });
    if (!entry) return false;
    if (!folder && typeof activeTextFileId !== "undefined" && id === activeTextFileId && typeof teachTextNameInput !== "undefined") {
      teachTextNameInput.value = stored;
      if (typeof syncTeachTextNameDisplay === "function") syncTeachTextNameDisplay();
    }
    status(folder ? "folder_renamed" : "file_renamed", folder && typeof window.AISystem6ProjectDisk.displayFolderName === "function" ? window.AISystem6ProjectDisk.displayFolderName(stored) : stored);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Inline rename: the item's label becomes editable in place, no edit box.
  function itemKey(el: HTMLElement | null | undefined): string {
    if (el?.dataset?.finderKey) return el.dataset.finderKey;
    const type = el?.dataset?.documentItemType;
    return el && (type === "file" || type === "folder") && el.dataset.documentItemId ? `${type}:${el.dataset.documentItemId}` : "";
  }

  function itemLabel(el: HTMLElement): HTMLElement | null {
    return el?.querySelector<HTMLElement>(":scope > .finder-list-name-cell > span:not(.sys-icon), :scope > span:not(.sys-icon)") || null;
  }

  function itemFor(key: string | undefined): HTMLElement | null {
    const { type, id } = parseKey(key);
    const found = [...document.querySelectorAll<HTMLElement>(`[data-finder-key="${key}"], [data-document-item-type="${type}"][data-document-item-id="${id}"]`)];
    return found.find((el) => el.offsetParent !== null) || found[0] || null;
  }

  function placeCaret(label: HTMLElement, selectAll: boolean): void {
    const range = document.createRange();
    range.selectNodeContents(label);
    if (!selectAll) range.collapse(false);
    const selection = (window.getSelection() as Selection);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  type RenameOptions = { initialText?: string | null; selectAll?: boolean; created?: boolean };

  function beginInlineRename(el: HTMLElement, options: RenameOptions = {}): boolean {
    const found = itemLabel(el);
    const key = itemKey(el);
    if (!found || !key) return false;
    const label = found;
    if (label.classList.contains("is-renaming")) {
      // A second key typed while the module was loading lands on the open edit.
      if (typeof options.initialText === "string" && options.initialText) {
        label.textContent += options.initialText;
        placeCaret(label, false);
      }
      return true;
    }
    if (typeof loadStylesheetOnce === "function") loadStylesheetOnce("styles.finder-spatial.css");
    const original = label.textContent || "";
    let done = false;
    label.classList.add("is-renaming");
    label.contentEditable = "plaintext-only";
    if (label.contentEditable !== "plaintext-only") label.contentEditable = "true";
    label.spellcheck = false;
    label.textContent = typeof options.initialText === "string" ? options.initialText : original;
    label.focus();
    placeCaret(label, !!options.selectAll);
    if (options.created) record("create", [key], {}, {}, { created: [key] });

    function finish(save: boolean): void {
      if (done) return;
      done = true;
      label.removeEventListener("keydown", onKey);
      label.removeEventListener("blur", onBlur);
      label.removeEventListener("pointerdown", stop);
      label.removeEventListener("click", stop);
      label.removeEventListener("dblclick", stop);
      label.removeAttribute("contenteditable");
      label.classList.remove("is-renaming");
      const name = (label.textContent || "").replace(/\s+/g, " ").trim();
      label.textContent = original;
      if (!save) return;
      if (!name) {
        status("rename_refused_empty");
        return;
      }
      if (name === original.trim()) return;
      const { type, id } = parseKey(key);
      const target = recordOf(live(), key);
      if (type === "folder" && target) {
        const taken = live().chatFolders.some((folder) => folder.id !== id
          && folder.projectId === target.projectId
          && (folder.parentId || null) === (target.parentId || null)
          && (typeof window.AISystem6ProjectDisk.displayFolderName === "function" ? window.AISystem6ProjectDisk.displayFolderName(folder.name) : folder.name || "").toLowerCase() === name.toLowerCase());
        if (taken) {
          status("folder_name_taken", name);
          return;
        }
      }
      rename(key, name);
    }
    function onKey(event: KeyboardEvent): void {
      event.stopPropagation();
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Enter") {
        event.preventDefault();
        finish(true);
        el.focus?.();
      } else if (event.key === "Escape") {
        event.preventDefault();
        finish(false);
        el.focus?.();
      }
    }
    function onBlur() { finish(true); }
    function stop(event: Event): void { event.stopPropagation(); }
    label.addEventListener("keydown", onKey);
    label.addEventListener("blur", onBlur);
    label.addEventListener("pointerdown", stop);
    label.addEventListener("click", stop);
    label.addEventListener("dblclick", stop);
    return true;
  }

  type RenameContext = RenameOptions & { el?: HTMLElement | null; key?: string };
  /** What the desk's Finder commands pass to run(). */
  type RunContext = RenameContext & { option?: boolean; name?: string; keys?: string[] | null; point?: Point };

  function beginRename(ctx: RenameContext = {}): boolean {
    const el = ctx.el?.isConnected ? ctx.el : ctx.key ? itemFor(ctx.key) : null;
    if (!el) return false;
    return beginInlineRename(el, ctx);
  }

  // A copy made outside this module (Duplicate): log it for modern Undo and
  // step its placement +16/+16 so it does not hide under the original.
  async function duplicated(ctx: { key?: string } = {}): Promise<boolean> {
    const key = ctx.key;
    const copy = key && recordOf(live(), key);
    if (!key || !copy) return false;
    if (copy.placement) {
      await ensureFinderSpaceModule?.();
      const space = window.AISystem6FinderSpace;
      const step = (point: Point) => point && space ? space.duplicateOffset(point) : point;
      const { x, y, desktop } = copy.placement;
      await commitFields("copy", [key], ["placement"], (record) => {
        const moved = typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y) ? step({ x, y }) : { x, y };
        record.placement = { ...record.placement, x: moved.x, y: moved.y, desktop: desktop ? step(desktop) : desktop };
      }, { log: false });
    }
    record("copy", [key], {}, {}, { created: [key] });
    return true;
  }

  // Record an operation another module carried out (create, trash).
  function record(op: string, keys: string[] = [], before: Snapshot = {}, after: Snapshot = {}, extra: LogExtra = {}): LogEntry {
    return log(op, keys, before, after, extra);
  }

  // ---------------------------------------------------------------------------
  // Move, copy and alias by drop. The engine calls perform() for any decision
  // it does not place; a false answer leaves the drop to dispatchInternalDrop.
  function uuid() {
    return typeof crypto?.randomUUID === "function" ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function nameTaken(collections: Collections, type: string, name: string | undefined, projectId: string | null | undefined, parentId: string | null | undefined): boolean {
    const list = type === "folder" ? collections.chatFolders : collections.chatFiles;
    const field = type === "folder" ? "parentId" : "folderId";
    return list.some((item) => item.projectId === projectId && (item[field] || null) === (parentId || null) && item.name === name);
  }

  // One file record copied into targetFolderId of projectId, the product's own
  // copy suffix only when the name is already taken there.
  function duplicateFileRecord(collections: Collections, file: FinderRecord, targetFolderId: string | null | undefined, projectId: string | null | undefined, now: string = new Date().toISOString()): FinderRecord {
    const copy: FinderRecord = {
      ...structuredClone(file),
      id: uuid(),
      projectId,
      folderId: targetFolderId || null,
      createdAt: now,
      updatedAt: now,
    };
    delete copy.placement;
    if (nameTaken(collections, "file", copy.name, projectId, targetFolderId)) copy.name = `${file.name}${tr("project_name_copy_suffix")}`;
    collections.chatFiles.unshift(copy);
    return copy;
  }

  // The tree is read from a snapshot taken before the first copy lands, so a
  // copy made inside its own source is never copied again.
  function duplicateFolderTree(collections: Collections, folder: FinderRecord, targetParentId: string | null | undefined, projectId: string | null | undefined, created: string[], now: string = new Date().toISOString(), source: { files: FinderRecord[]; folders: FinderRecord[] } | null = null): FinderRecord {
    const tree = source || { files: collections.chatFiles.slice(), folders: collections.chatFolders.slice() };
    const copy: FinderRecord = {
      ...structuredClone(folder),
      id: uuid(),
      projectId,
      parentId: targetParentId || null,
      createdAt: now,
      updatedAt: now,
    };
    delete copy.placement;
    delete copy.windowState;
    if (!source && nameTaken(collections, "folder", copy.name, projectId, targetParentId)) copy.name = `${folder.name}${tr("project_name_copy_suffix")}`;
    collections.chatFolders.push(copy);
    created.push(`folder:${copy.id}`);
    tree.files
      .filter((file) => file.folderId === folder.id && file.projectId === folder.projectId)
      .forEach((file) => created.push(`file:${duplicateFileRecord(collections, file, copy.id, projectId, now).id}`));
    tree.folders
      .filter((child) => child.parentId === folder.id && child.projectId === folder.projectId)
      .forEach((child) => duplicateFolderTree(collections, child, copy.id, projectId, created, now, tree));
    return copy;
  }

  function targetOf(target: HTMLElement | null): { folderId: string | null; projectId: string | null } {
    const kind = target?.dataset?.dropTarget;
    const projectId = target?.id === "active-project-drop-target"
      ? (typeof activeProjectId !== "undefined" ? activeProjectId : "")
      : target?.dataset?.projectId && kind === "project" ? target.dataset.projectId : (typeof activeProjectId !== "undefined" ? activeProjectId : "");
    return { folderId: kind === "project" ? null : target?.dataset?.folderId || null, projectId };
  }

async function copyItems(keys: string[], folderId: string | null, projectId: string | null): Promise<LogEntry | true | null> {
    const created: string[] = [];
    const entry = await commitFields("copy", [], [], () => {}, {
      before: {},
      draft(collections) {
        keys.forEach((key) => {
          const source = recordOf(collections, key);
          if (!source) return;
          if (parseKey(key).type === "folder") duplicateFolderTree(collections, source, folderId, projectId, created);
          else created.push(`file:${duplicateFileRecord(collections, source, folderId, projectId).id}`);
        });
      },
      extra: { created },
    });
    return entry;
  }

  // The same alias record finder-objects.js makes, built on the commit draft so
  // the store owns the write.
async function aliasItems(keys: string[], folderId: string | null): Promise<LogEntry | true | null> {
    const records = live();
    const files = keys.map((key) => recordOf(records, key)).filter((file): file is FinderRecord => !!file && (file.type === "text" || file.type === "chat"));
    if (!files.length) {
      status("make_alias_select_file");
      return null;
    }
    const created: string[] = [];
    const now = new Date().toISOString();
    const entry = await commitFields("alias", [], [], () => {}, {
      before: {},
      draft(collections) {
        files.forEach((source) => {
          const alias: FinderRecord = {
            id: uuid(),
            projectId: source.projectId,
            type: "alias",
            name: `${source.name} alias`,
            folderId: folderId !== null ? folderId : source.folderId || null,
            aliasTarget: { kind: "file", id: source.id },
            createdAt: now,
            updatedAt: now,
          };
          collections.chatFiles.unshift(alias);
          created.push(`file:${alias.id}`);
        });
      },
      extra: { created },
    });
    if (entry && created.length) status("alias_created", recordOf(live(), created[0])?.name || "");
    return entry;
  }

  // One move is one write and one logged step: the new folder, the desk spot
  // cleared, and (on a window's background) the spot it was let go. A move to
  // another folder without a spot drops the old window coordinates, so the item
  // takes a free place there instead of covering an icon. Selection and status
  // follow only a write that landed.
async function moveItems(keys: string[], dragData: DragData, folderId: string | null, points: Record<string, Point> | null = null): Promise<LogEntry | true | null> {
    const records = live();
    const here = activeProject();
    if (dragData.projectId && dragData.projectId !== here) {
      status("no_project_drop_target");
      return null;
    }
    const into = folderId && records.chatFolders.some((folder) => folder.id === folderId && folder.projectId === here) ? folderId : null;
    const isDescendant = typeof isDocumentFolderDescendant === "function" ? isDocumentFolderDescendant : () => false;
    const field = (key: string | undefined) => (parseKey(key).type === "folder" ? "parentId" : "folderId");
    let refused = false;
    const moving = keys.filter((key) => {
      const item = recordOf(records, key);
      if (!item || item.projectId !== here) return false;
      if (field(key) === "parentId" && into && (parseKey(key).id === into || isDescendant(into, parseKey(key).id))) {
        refused = true;
        return false;
      }
      return (item[field(key)] || null) !== into || !!item.placement?.desktop || !!points?.[key];
    });
    if (!moving.length) {
      if (refused) status("cannot_move_folder_into_itself");
      return null;
    }
    const now = new Date().toISOString();
    const entry = await commitFields("move", moving, ["folderId", "parentId", "placement", "updatedAt"], (item, key) => {
      const changed = (item[field(key)] || null) !== into;
      item[field(key)] = into;
      if (changed) item.updatedAt = now;
      const point = points?.[key];
      if (!item.placement && !point) return;
      const next: Placement = { ...(item.placement || {}), desktop: null };
      if (point) Object.assign(next, point);
      else if (changed) {
        delete next.x;
        delete next.y;
      }
      item.placement = next;
    });
    if (!entry) return null;
    const first = recordOf(live(), moving[0]);
    const viewing = typeof selectedFolderId !== "undefined" && selectedFolderId !== "all" ? selectedFolderId : null;
    if (typeof selectedChatFileId !== "undefined") {
      assignSelectedChatFileId( field(moving[0]) === "folderId" && into === viewing ? first?.id || null : null);
      assignSelectedDocumentFolderId( field(moving[0]) === "parentId" && into === viewing ? first?.id || null : null);
    }
    moving.forEach((key) => {
      if (typeof activeTextFileId !== "undefined" && parseKey(key).id === activeTextFileId && typeof teachTextFolderInput !== "undefined" && typeof getDocumentDropFolderName === "function") {
        teachTextFolderInput.value = getDocumentDropFolderName(into);
      }
    });
    const where = typeof getDocumentDropFolderName === "function" ? getDocumentDropFolderName(into) : "";
    if (first) status(field(moving[0]) === "parentId" ? "folder_moved_folder" : "file_moved_folder",
      field(moving[0]) === "parentId" && typeof window.AISystem6ProjectDisk.displayFolderName === "function" ? window.AISystem6ProjectDisk.displayFolderName(first.name) : first.name, where);
    if (typeof renderDocuments === "function") renderDocuments();
    if (typeof renderProjectDisks === "function") renderProjectDisks();
    return entry;
  }

  function trashItemsNow(): TrashRecord[] {
    return typeof trashItems !== "undefined" ? trashItems : [];
  }

  function perform(decision: string, target: HTMLElement, dragData: DragData = {}, event: DragEvent | null = null): boolean {
    const kind = target?.dataset?.dropTarget;
    const keys = keysOf(dragData);
    if (decision === "dispatch" && kind === "trash" && keys.length) {
      const known = new Set(trashItemsNow());
      const data = keys.length > 1 && !dragData.items?.length
        ? { ...dragData, items: keys.map((key) => parseKey(key)) }
        : dragData;
      if (typeof dispatchInternalDrop === "function") { const drop = () => dispatchInternalDrop(target, data, event); if (window.AISystem6DeskUndo) window.AISystem6DeskUndo.silently(drop); else drop(); }
      const added = trashItemsNow().filter((item) => !known.has(item));
      if (added.length) log("trash", keys, {}, {}, { trashed: added });
      return true;
    }
    if (!keys.length || !["move", "copy", "alias"].includes(decision)) return false;
    const folderTarget = kind === "document-folder" || kind === "document-current-folder";
    const mountedTarget = kind === "project" && target?.dataset?.ejected !== "true";
    if (!folderTarget && !mountedTarget) return false;
    const { folderId, projectId } = targetOf(target);
    window.AISystem6FinderDrag?.endSpringFolderSession?.();
    const points = kind === "document-current-folder" ? dragData.windowPositions : null;
    const run = (decision === "copy"
      ? copyItems(keys, folderId, projectId)
      : decision === "alias"
        ? aliasItems(keys, folderId)
        : (points ? windowPoints(points, dragData, target) : Promise.resolve(null)).then((at) => moveItems(keys, dragData, folderId, at))
    ).then<LogEntry | boolean | null>((entry) => {
      // Dropped on a window's background: the copies stand where they were let
      // go, in the same undo step as the copy (a move placed them itself).
      if (!entry || !points || decision === "move") return entry;
      const created = entry === true ? undefined : entry.created;
      const arrived = created
        ? created.filter((key) => {
          const item = recordOf(live(), key);
          return item && ((parseKey(key).type === "folder" ? item.parentId : item.folderId) || null) === (folderId || null);
        })
        : keys;
      const sources = Object.keys(points);
      const at = Object.fromEntries(arrived.map((key, index) => [key, points[String(created ? sources[index] : key)]]).filter((pair): pair is [string, Point] => !!pair[1]));
      return placeInWindow(at, dragData, target, { log: false });
    });
    run.catch((error: unknown) => {
      console.error("Finder operation failed", error);
      status("finder_op_failed");
    });
    return true;
  }

  // ---------------------------------------------------------------------------
  // Finder windows: icon coordinates inside a folder window, the window's own
  // state (view, sort, scroll), Clean Up Window and the classic info bar.
  // placement.x/y are 1x CSS px inside the window's icon area; list views and
  // phones ignore them, and nothing rendered here is written back.
  type Box = Point & Size;
  type Grid = ReturnType<typeof window.AISystem6FinderSpace.gridFor>;
  /** A Finder window's icon grid; a hidden one waits here until it shows. */
  type GridElement = HTMLElement & { __finderWait?: ResizeObserver | null };
  const layouts: Record<string, Record<string, Box>> = {};
  const scrollHooked = new WeakSet<HTMLElement>();
  const scrollTimers: Record<string, ReturnType<typeof setTimeout>> = {};
  let available: number | null = null;
  let availableAsked = 0;
  let diskCache = { at: "", bytes: 0 };

  function windowGrid(name: string | undefined): HTMLElement | null {
    if (name === "projects") return document.querySelector<HTMLElement>("#project-disk-grid") || (typeof projectDiskGridEl !== "undefined" ? projectDiskGridEl : null);
    if (name === "documents") return typeof documentIconGridEl !== "undefined" ? documentIconGridEl : null;
    return null;
  }

  function elKey(el: HTMLElement): string {
    return el.dataset.finderKey
      || (el.dataset.documentItemType && el.dataset.documentItemId ? `${el.dataset.documentItemType}:${el.dataset.documentItemId}` : "")
      || (el.dataset.projectRootId ? `root:${el.dataset.projectRootId}` : "");
  }

  function phoneView() {
    return typeof isPhoneFinderViewport === "function" && isPhoneFinderViewport();
  }

  function eraName() {
    return classicEra() ? "classic" : "modern";
  }

  // The grid's own coordinate space: content-box origin, scroll included.
  function pointIn(grid: HTMLElement, clientX: number, clientY: number): Point {
    const box = grid.getBoundingClientRect();
    return { x: clientX - box.left - grid.clientLeft + grid.scrollLeft, y: clientY - box.top - grid.clientTop + grid.scrollTop };
  }

  function cellGrid(sizes: Size[]): Grid {
    const space = window.AISystem6FinderSpace;
    const base = space.gridFor(eraName(), {});
    const w = Math.max(base.cellW, ...sizes.map((size) => size.w));
    const h = Math.max(base.cellH, ...sizes.map((size) => size.h));
    return { ...base, cellW: w, cellH: h };
  }

  function scrollerOf(grid: HTMLElement): HTMLElement {
    for (let el: HTMLElement | null = grid; el && !el.classList?.contains("window"); el = el.parentElement) {
      const style = getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY + style.overflowX) && el.scrollHeight >= el.clientHeight) return el;
    }
    return grid;
  }

  function folderKeyFor(name: string): { key: string; field: "windowState" | "rootWindowState" } | null {
    const folder = typeof getSelectedFolder === "function" ? getSelectedFolder() : null;
    if (folder) return { key: `folder:${folder.id}`, field: "windowState" };
    const projectId = typeof activeProjectId !== "undefined" ? activeProjectId : "";
    return projectId ? { key: `project:${projectId}`, field: "rootWindowState" } : null;
  }

async function saveWindowState(name: string | undefined): Promise<boolean> {
    if (name !== "projects" && name !== "documents") return false;
    const where = folderKeyFor(name);
    const grid = windowGrid(name);
    if (!where || !grid) return false;
    const view = typeof windowViewModes !== "undefined" ? windowViewModes[name] : "icon";
    const scroller = scrollerOf(grid);
    const state: WindowState = {
      view,
      sort: { key: view, reversed: typeof finderSortReversed === "function" ? finderSortReversed(name) : false },
      scroll: { top: Math.round(scroller.scrollTop || 0), left: Math.round(scroller.scrollLeft || 0) },
    };
    const current = recordOf(live(), where.key)?.[where.field];
    if (current && JSON.stringify(current) === JSON.stringify(state)) return true;
    const entry = await commitFields("window-state", [where.key], [where.field], (record) => {
      record[where.field] = state;
    }, { log: false, quiet: true });
    return !!entry;
  }

  function hookScroll(name: string, grid: HTMLElement) {
    const scroller = scrollerOf(grid);
    if (scrollHooked.has(scroller)) return;
    scrollHooked.add(scroller);
    scroller.addEventListener("scroll", () => {
      clearTimeout(scrollTimers[name]);
      scrollTimers[name] = setTimeout(() => saveWindowState(name), 300);
    }, { passive: true });
  }

  // A folder's window state (view, sort, scroll) comes back on arrival. A
  // spring-loaded folder is a passing look, not an arrival: it neither restores
  // nor is remembered, so the window springs back to what it was. Returns true
  // when the view or the sort changed and the window must draw again.
  const finderWindowAt: Record<string, string> = {};
  const finderWindowScroll: Record<string, WindowState["scroll"]> = {};
  function rootStateOf(project: FinderRecord | null | undefined): WindowState | undefined {
    return project?.rootWindowState;
  }
  function restoreWindowState(name: string): boolean {
    if (window.AISystem6FinderDrag?.getSpringFolderState?.()) return false;
    const at = `${activeProject()}/${typeof selectedFolderId !== "undefined" ? selectedFolderId : ""}`;
    if (finderWindowAt[name] === at) return false;
    finderWindowAt[name] = at;
    const folder: FinderRecord | null = typeof getSelectedFolder === "function" ? getSelectedFolder() : null;
    const state = folder ? folder.windowState : typeof getActiveProject === "function" ? rootStateOf(getActiveProject()) : null;
    if (!state) return false;
    let changed = false;
    if (state.view && windowViewModes[name] !== state.view) {
      windowViewModes[name] = state.view;
      changed = true;
    }
    if (state.sort && !state.sort.reversed !== !finderSortReversed(name)) {
      toggleFinderSortReversed(name);
      changed = true;
    }
    finderWindowScroll[name] = state.scroll;
    return changed;
  }

  function restoreScroll(name: string, grid: HTMLElement): void {
    if (!finderWindowScroll[name]) return;
    const scroll = finderWindowScroll[name];
    delete finderWindowScroll[name];
    const scroller = scrollerOf(grid);
    scroller.scrollTop = Number(scroll.top) || 0;
    scroller.scrollLeft = Number(scroll.left) || 0;
  }

  // In disk: the project's own words, as UTF-8 bytes. Available: what the
  // browser says it may still keep for this desk.
  function diskBytes() {
    const projectId = typeof activeProjectId !== "undefined" ? activeProjectId : "";
    const files = live().chatFiles.filter((file) => file.projectId === projectId);
    const at = `${projectId}/${files.length}/${files.reduce((last, file) => (file.updatedAt || "") > last ? file.updatedAt || "" : last, "")}`;
    if (diskCache.at === at) return diskCache.bytes;
    const encoder = new TextEncoder();
    const bytes = files.reduce((sum, file) => {
      const messages = Array.isArray(file.messages) ? file.messages.map((message) => message?.content || "").join("") : "";
      return sum + encoder.encode(String(file.body || "") + messages).length;
    }, 0);
    diskCache = { at, bytes };
    return bytes;
  }

  function kilobytes(bytes: number): string {
    return Math.ceil(bytes / 1024).toLocaleString();
  }

  function infoText(count: number): string {
    return [
      tr("finder_info_items", count),
      tr("finder_info_in_disk", kilobytes(diskBytes())),
      tr("finder_info_available", available === null ? "—" : kilobytes(available)),
    ].join("   ");
  }

  function infoBar(name: string, count: number): void {
    const el = document.querySelector<HTMLElement>(name === "projects" ? "#project-disk-count" : "#documents-count");
    if (!el) return;
    if (!classicEra()) {
      el.classList.remove("finder-info-bar");
      return;
    }
    el.classList.add("finder-info-bar");
    el.textContent = infoText(count);
    if (Date.now() - availableAsked < 5000 || typeof navigator?.storage?.estimate !== "function") return;
    availableAsked = Date.now();
    navigator.storage.estimate().then((estimate) => {
      const { quota, usage } = estimate || {};
      const next = typeof quota === "number" && typeof usage === "number" && Number.isFinite(quota) && Number.isFinite(usage) ? Math.max(0, quota - usage) : null;
      if (next === available) return;
      available = next;
      if (el.isConnected && el.classList.contains("finder-info-bar")) el.textContent = infoText(count);
    }, () => {});
  }

  function clearSpatial(grid: HTMLElement): void {
    grid.classList.remove("is-spatial");
    grid.style.removeProperty("--finder-extent");
    grid.querySelectorAll<HTMLElement>(":scope > .finder-item").forEach((el) => {
      el.style.removeProperty("--x");
      el.style.removeProperty("--y");
    });
  }

  // Lay the window's icons out where they were put. Items without a placement
  // keep the spot the auto-flow gives them (or the next free cell), and none of
  // those spots is stored.
  function layout(name: string, grid: GridElement, items: FinderRecord[], extra: Record<string, Point> = {}): boolean {
    const placed = new Map<string, Point>();
    items.forEach((item) => {
      const type = item.type === "folder" ? "folder" : item.type === "projectReference" || item.type === "finder-root" ? "" : "file";
      if (type && isPoint(item.placement) && Number.isFinite(item.placement.x) && Number.isFinite(item.placement.y)) placed.set(`${type}:${item.id}`, item.placement);
    });
    Object.entries(extra).forEach(([key, point]) => placed.set(key, point));
    if (!placed.size) {
      clearSpatial(grid);
      delete layouts[name];
      return false;
    }
    if (!grid.offsetParent) {
      // A hidden window has no flow to measure; lay it out when it shows.
      if (typeof ResizeObserver === "function" && !grid.__finderWait) {
        grid.__finderWait = new ResizeObserver(() => {
          if (!grid.offsetParent) return;
          grid.__finderWait?.disconnect();
          grid.__finderWait = null;
          layout(name, grid, items, extra);
        });
        grid.__finderWait.observe(grid);
      }
      return false;
    }
    const space = window.AISystem6FinderSpace;
    clearSpatial(grid);
    const els = [...grid.querySelectorAll<HTMLElement>(":scope > .finder-item")];
    const flow = els.map((el) => {
      const rect = el.getBoundingClientRect();
      const origin = pointIn(grid, rect.left, rect.top);
      return { el, key: elKey(el), x: origin.x, y: origin.y, w: rect.width, h: rect.height };
    });
    const cells = cellGrid(flow);
    const bounds = { x: 0, y: 0, width: Math.max(grid.clientWidth, cells.cellW), height: Number.MAX_SAFE_INTEGER };
    const occupied: Box[] = [];
    const out: Record<string, Point> = {};
    flow.forEach((item) => {
      const point = placed.get(item.key);
      if (!point) return;
      const shown = space.clampIntoView({ x: point.x, y: point.y }, { width: item.w, height: item.h }, bounds);
      out[item.key] = shown;
      occupied.push({ ...shown, w: item.w, h: item.h });
    });
    flow.forEach((item) => {
      if (out[item.key]) return;
      const clash = (p: Point) => occupied.some((r) => p.x < r.x + r.w && r.x < p.x + item.w && p.y < r.y + r.h && r.y < p.y + item.h);
      const spot = clash(item) ? space.nearestFreeCell(item, occupied, cells, { ...bounds, height: (flow.length + 2) * cells.cellH + Math.max(...occupied.map((r) => r.y + r.h), 0) }) || item : item;
      const at = { x: spot.x, y: spot.y };
      out[item.key] = at;
      occupied.push({ ...at, w: item.w, h: item.h });
    });
    let extent = 0;
    const boxes: Record<string, Box> = {};
    flow.forEach((item) => {
      // Both passes above gave every item in the flow its spot.
      const p = out[item.key];
      if (!p) return;
      item.el.style.setProperty("--x", `${Math.round(p.x)}px`);
      item.el.style.setProperty("--y", `${Math.round(p.y)}px`);
      item.el.style.setProperty("--w", `${Math.round(item.w)}px`);
      extent = Math.max(extent, p.y + item.h);
      boxes[item.key] = { ...p, w: item.w, h: item.h };
    });
    grid.style.setProperty("--finder-extent", `${Math.ceil(extent + cells.originY)}px`);
    grid.classList.add("is-spatial");
    layouts[name] = boxes;
    return true;
  }

async function syncWindow(name: string, grid: GridElement | null, items: FinderRecord[] = [], mode: string = "icon") {
    if (!grid?.isConnected) return false;
    if ((name === "projects" || name === "documents") && restoreWindowState(name)) {
      // The module came in after this window drew: draw it again in its own view.
      if (name === "projects" && typeof renderProjectDisks === "function") renderProjectDisks();
      if (name === "documents" && typeof renderDocuments === "function") renderDocuments();
      return false;
    }
    if (name === "projects" || name === "documents") {
      infoBar(name, items.length);
      restoreScroll(name, grid);
      hookScroll(name, grid);
    }
    const iconMode = typeof isFinderListMode === "function" ? !isFinderListMode(mode) : mode === "icon" || mode === "small-icon";
    if (!iconMode || phoneView()) {
      clearSpatial(grid);
      delete layouts[name];
      return false;
    }
    if (!items.some((item) => Number.isFinite(item.placement?.x))) {
      clearSpatial(grid);
      delete layouts[name];
      return false;
    }
    if (typeof loadStylesheetOnce === "function") loadStylesheetOnce("styles.finder-spatial.css");
    if (!window.AISystem6FinderSpace && typeof ensureFinderSpaceModule === "function") await ensureFinderSpaceModule();
    return layout(name, grid, items);
  }

  // A drop inside a window: x/y only, the desktop spot cleared. Classic eras
  // keep the release point (Cmd snaps); modern eras snap to the window grid.
  async function windowPoints(positions: Record<string, Point> = {}, mods: EraMods = {}, target: HTMLElement | null = null): Promise<Record<string, Point>> {
    const placed = Object.entries(positions).filter(([key]) => /^(file|folder):/.test(key));
    if (!window.AISystem6FinderSpace && typeof ensureFinderSpaceModule === "function") await ensureFinderSpaceModule();
    const space = window.AISystem6FinderSpace;
    const name = target?.closest?.<HTMLElement>(".window")?.dataset.window;
    const sizes = Object.values((name && layouts[name]) || {});
    const cells = space ? cellGrid(sizes.length ? sizes : [{ w: 0, h: 0 }]) : null;
    const snap = !cells || (classicEra(mods) && !mods.metaKey) ? (point: Point) => point : (point: Point) => space.snap(point, cells);
    return Object.fromEntries(placed.map(([key, at]) => {
      const point = snap({ x: Math.max(0, Math.round(at.x)), y: Math.max(0, Math.round(at.y)) });
      return [key, { x: Math.max(0, Math.round(point.x)), y: Math.max(0, Math.round(point.y)) }];
    }));
  }

  async function placeInWindow(positions: Record<string, Point> = {}, mods: EraMods = {}, target: HTMLElement | null = null, options: CommitOptions = {}): Promise<boolean> {
    const points = await windowPoints(positions, mods, target);
    const keys = Object.keys(points);
    if (!keys.length) return false;
    const entry = await commitFields("place", keys, ["placement"], (record, key) => {
      record.placement = { ...(record.placement || {}), x: points[key]?.x, y: points[key]?.y, desktop: null };
    }, options);
    return !!entry;
  }

  // Special > Clean Up with a Finder window in front: each icon to its nearest
  // free cell in order; a selection moves alone; Option arranges by name.
async function cleanUpWindow(name: string, grid: HTMLElement, options: { byName?: boolean } = {}) {
    if (!window.AISystem6FinderSpace && typeof ensureFinderSpaceModule === "function") await ensureFinderSpaceModule();
    const space = window.AISystem6FinderSpace;
    const els = [...grid.querySelectorAll<HTMLElement>(":scope > .finder-item")];
    if (!els.length || grid.classList.contains("finder-list") || phoneView()) return false;
    const current = layouts[name] || {};
    const items = els.map((el) => {
      const key = elKey(el);
      const rect = el.getBoundingClientRect();
      const at = current[key] || { ...pointIn(grid, rect.left, rect.top), w: rect.width, h: rect.height };
      const record = recordOf(live(), key);
      const label = el.querySelector(":scope > span:not(.sys-icon)")?.textContent || record?.name || "";
      return { key, x: at.x, y: at.y, w: at.w || rect.width, h: at.h || rect.height, name: label };
    });
    const cells = cellGrid(items);
    const bounds = { x: 0, y: 0, width: Math.max(grid.clientWidth, cells.cellW), height: (items.length + 2) * cells.cellH + Math.max(...items.map((i) => i.y + i.h)) };
    const selected = els.filter((el) => el.classList.contains("is-selected")).map(elKey);
    const result = options.byName
      ? space.cleanUpByName(items, cells, bounds, typeof currentLanguage !== "undefined" ? currentLanguage : undefined)
      : space.cleanUp(items, cells, bounds, { selectionKeys: selected.length ? selected : null });
    const keys = Object.keys(result).filter((key) => /^(file|folder):/.test(key) && recordOf(live(), key));
    if (!keys.length) return false;
    const entry = await commitFields("clean-up", keys, ["placement"], (record, key) => {
      record.placement = { ...(record.placement || {}), x: Math.round(result[key]?.x ?? 0), y: Math.round(result[key]?.y ?? 0), desktop: record.placement?.desktop || null };
    });
    return !!entry;
  }

  // ---------------------------------------------------------------------------
  // Undo.
  // Only steps taken on the mounted project: a step from another disk waits
  // until that disk is mounted again.
  function undoEntry(mods: RunContext = {}): LogEntry | null {
    const here = activeProject();
    for (let i = undoStack.length - 1; i >= 0; i -= 1) {
      const entry = undoStack[i];
      if (entry && entry.projectId === here) return entry;
    }
    return null;
  }

  function canUndo(mods: RunContext = {}): boolean {
    return !!undoEntry(mods);
  }

  // A created record that was written into, or a created folder that now holds
  // something the step did not make, is not taken back.
  function changedSince(entry: LogEntry, created: string[]): boolean {
    const records = live();
    return created.some((key) => {
      const item = recordOf(records, key);
      if (!item) return false;
      if ((entry.stamps?.[key] ?? item.updatedAt) !== item.updatedAt) return true;
      const { type, id } = parseKey(key);
      return type === "folder" && (records.chatFiles.some((file) => file.folderId === id && !created.includes(`file:${file.id}`))
        || records.chatFolders.some((folder) => folder.parentId === id && !created.includes(`folder:${folder.id}`)));
    });
  }

  async function undo(mods: RunContext = {}): Promise<boolean> {
    const entry = undoEntry(mods);
    if (!entry) return false;
    const index = undoStack.lastIndexOf(entry);
    if (index !== -1) undoStack.splice(index, 1);
    if (entry.op === "trash") {
      (entry.trashed || []).forEach((item) => {
        if (!trashItemsNow().includes(item)) return;
        if (typeof putAwayTrashItem === "function") putAwayTrashItem(item);
        else if (typeof restoreTrashItem === "function") restoreTrashItem(item);
      });
      bumpAndNotify(entry.keys, "undo");
      return true;
    }
    if (entry.op === "copy" || entry.op === "alias" || entry.op === "create") {
      if (changedSince(entry, [...new Set(entry.created || entry.keys)])) {
        status("finder_undo_refused_changed");
        return false;
      }
      const created = new Set(entry.created || entry.keys);
      const result = await commitFields("undo", [], [], () => {}, {
        before: {},
        log: false,
        draft(collections) {
          (["chatFiles", "chatFolders"] as const).forEach((name) => {
            const type = name === "chatFiles" ? "file" : "folder";
            for (let i = collections[name].length - 1; i >= 0; i -= 1) {
              if (created.has(`${type}:${collections[name][i]?.id}`)) collections[name].splice(i, 1);
            }
          });
        },
      });
      return !!result;
    }
    const fields = Object.keys(Object.values(entry.before)[0] || {});
    const result = await commitFields("undo", entry.keys, fields, (record, key) => putBack(record, entry.before[key]), { log: false });
    return !!result;
  }

  // ---------------------------------------------------------------------------
  // P3: Open With, the modern contextual menu, and Finder copy / paste.
  const registry = () => window.AISystem6ApplicationRegistry;
  let clip: string[] = [];
  let popup: HTMLElement | null = null;

  function closePopup() {
    if (!popup) return;
    popup.remove();
    popup = null;
    document.removeEventListener("pointerdown", onPopupOutside, true);
    window.removeEventListener("blur", closePopup);
  }

  function onPopupOutside(event: Event): void {
    if (!(event.target instanceof Node && popup?.contains(event.target))) closePopup();
  }

  type MenuRow = { id?: string; label: string; disabled?: boolean; run: () => unknown };

  // One small menu, the markup the WindowShade menu already uses.
  function popupMenu(rows: MenuRow[], point: Partial<Point> = {}): HTMLElement {
    closePopup();
    const menu = document.createElement("div");
    menu.className = "menu is-open finder-context-menu";
    Object.assign(menu.style, { position: "fixed", zIndex: "var(--z-system-menu)", margin: "0" });
    const panel = document.createElement("div");
    panel.className = "menu-popover";
    panel.setAttribute("role", "menu");
    Object.assign(panel.style, { position: "relative", display: "block", left: "0", top: "0", minWidth: "180px" });
    rows.forEach((row) => {
      const button = document.createElement("button");
      button.type = "button";
      button.tabIndex = -1;
      button.setAttribute("role", "menuitem");
      button.textContent = row.label;
      button.disabled = row.disabled === true;
      button.addEventListener("click", () => { closePopup(); row.run(); });
      panel.append(button);
    });
    panel.addEventListener("keydown", (event) => {
      const buttons = [...panel.querySelectorAll("button:not(:disabled)")];
      const index = buttons.indexOf((document.activeElement as Element));
      const next = event.key === "ArrowDown" ? (index + 1) % buttons.length : event.key === "ArrowUp" ? (index - 1 + buttons.length) % buttons.length : -1;
      if (next >= 0) { event.preventDefault(); event.stopPropagation(); (buttons[next] as HTMLElement).focus(); }
      if (event.key === "Escape" || event.key === "Tab") { event.preventDefault(); event.stopPropagation(); closePopup(); }
    });
    menu.append(panel);
    document.body.append(menu);
    popup = menu;
    const box = panel.getBoundingClientRect();
    menu.style.setProperty("--finder-menu-x", `${Math.max(4, Math.min(point.x || 0, window.innerWidth - box.width - 4))}px`);
    menu.style.setProperty("--finder-menu-y", `${Math.max(4, Math.min(point.y || 0, window.innerHeight - box.height - 4))}px`);
    document.addEventListener("pointerdown", onPopupOutside, true);
    window.addEventListener("blur", closePopup);
    (panel.querySelector("button:not(:disabled)") as HTMLElement | null)?.focus();
    return menu;
  }

  function selectedKeys(): string[] {
    const els = [...document.querySelectorAll<HTMLElement>(".desktop-object.is-selected, .window.is-active:not(.is-hidden) :is(.finder-item, .finder-list-row).is-selected")];
    return [...new Set(els.map(itemKey).filter(Boolean))];
  }

  // Open With: a one-shot choice among the registered openers of the item's
  // kind. Nothing is remembered, so no storage field is involved.
  function openWith(ctx: RunContext = {}): Promise<boolean> {
    const key = ctx.key || selectedKeys().find((k) => parseKey(k).type === "file");
    const file = key && recordOf(live(), key);
    const reg = registry();
    const apps = (file && reg ? reg.applicationsForItemKind?.(reg.itemKind?.(file)) : null) || [];
    if (!apps.length) {
      status("open_with_none");
      return Promise.resolve(false);
    }
    const open = (app: Record<string, unknown>) => reg?.dispatchApplicationIntent?.(app.id, { intent: "open", items: [file], sourceAppId: "finder" });
    const [only] = apps;
    if (apps.length === 1 && only) return open(only).then((result) => !!result?.ok);
    const el = itemFor(key);
    const box = el?.getBoundingClientRect();
    popupMenu(apps.map((app) => ({ label: tr(app.labelKey as string), run: () => open(app) })), ctx.point || { x: box ? box.left : 80, y: box ? box.bottom : 80 });
    return Promise.resolve(true);
  }

  function ensureSelected(el: HTMLElement): void {
    if (el.classList.contains("is-selected")) return;
    if (el.matches(".icon-column .desktop-icon") && typeof selectDesktopIcon === "function") selectDesktopIcon(el);
    else el.click();
  }

  // Rows for one item: files and folders get the full set, a system icon only
  // opens and shows its info. Pure of side effects until a row runs.
  function contextRows(el: HTMLElement): MenuRow[] {
    const key = itemKey(el);
    const type = key ? parseKey(key).type : undefined;
    const object = el.classList.contains("desktop-object");
    const act = (fn: () => unknown) => () => { ensureSelected(el); fn(); };
    const action = (name: string) => act(() => window.AISystem6Actions.handleAction(name));
    const rows: MenuRow[] = [{ id: "open", label: tr("open"), run: act(() => (el.matches(".icon-column .desktop-icon") ? openDesktopIcon(el) : window.AISystem6Actions.handleAction("open-menu-selection"))) }];
    if (type === "file") rows.push({ id: "open-with", label: tr("open_with"), run: act(() => openWith({ key, point: { x: el.getBoundingClientRect().left, y: el.getBoundingClientRect().bottom } })) });
    rows.push({ id: "get-info", label: tr("get_info"), run: action("open-file-info") });
    if (key) {
      rows.push({ id: "rename", label: tr("rename"), run: act(() => beginRename({ el })) });
      rows.push({ id: "duplicate", label: tr("duplicate"), run: action("duplicate-selection") });
      if (type === "file") rows.push({ id: "make-alias", label: tr("make_alias"), run: action("make-alias") });
      rows.push({ id: "copy", label: tr("copy"), run: act(() => copySelection()) });
      rows.push({
        id: "trash",
        label: tr("move_to_trash"),
        run: act(() => {
          const trash = object && document.querySelector<HTMLElement>('[data-drop-target="trash"]');
          if (trash && typeof dispatchInternalDrop === "function") dispatchInternalDrop(trash, { type: type === "file" ? "file" : "document-folder", id: parseKey(key).id, projectId: typeof activeProjectId !== "undefined" ? activeProjectId : "" }, null);
          else window.AISystem6Actions.handleAction("move-file-trash");
        }),
      });
      if (object) rows.push({ id: "put-away", label: tr("put_away"), run: () => putAwayDesktop([key]) });
    }
    return rows;
  }

  // Modern eras only: a classic Finder has no contextual menus.
  function openContextMenu(el: HTMLElement | null, point: Point): boolean {
    if (classicEra() || !el) return false;
    popupMenu(contextRows(el), point);
    return true;
  }

  // Finder clipboard: module state, never persisted.
  function copySelection(): Promise<boolean> {
    clip = selectedKeys();
    if (clip.length) status("finder_copied_items", clip.length);
    return Promise.resolve(clip.length > 0);
  }

async function placeCopies(created: string[], folderId: string | null, front: string | undefined, grid: HTMLElement) {
    if (!created.length) return;
    if (!window.AISystem6FinderSpace && typeof ensureFinderSpaceModule === "function") await ensureFinderSpaceModule();
    const space = window.AISystem6FinderSpace;
    const records = live();
    const siblings = [
      ...records.chatFiles.filter((r) => (r.folderId || null) === (folderId || null)).map((r): [string, FinderRecord] => ["file", r]),
      ...records.chatFolders.filter((r) => (r.parentId || null) === (folderId || null)).map((r): [string, FinderRecord] => ["folder", r]),
    ];
    const sizes = Object.values((front && layouts[front]) || {});
    const cells = cellGrid(sizes.length ? sizes : [{ w: 0, h: 0 }]);
    const fresh = new Set(created);
    // A placement without a numeric y never overlaps a cell, so it is left out.
    const occupied = siblings.flatMap(([type, r]) => {
      const p = r.placement;
      return isPoint(p) && Number.isFinite(p.x) && !fresh.has(`${type}:${r.id}`) ? [{ x: p.x, y: p.y, w: cells.cellW, h: cells.cellH }] : [];
    });
    const bounds = { x: 0, y: 0, width: Math.max(grid.clientWidth, cells.cellW * 2), height: Math.max(grid.scrollHeight, grid.clientHeight) + cells.cellH * 4 };
    const at: Record<string, Point> = {};
    created.forEach((key) => {
      const item = recordOf(records, key);
      if (!item || !(((parseKey(key).type === "folder" ? item.parentId : item.folderId) || null) === (folderId || null))) return;
      const spot = space.nearestFreeCell({ x: 0, y: 0 }, occupied, cells, bounds);
      if (!spot) return;
      occupied.push({ x: spot.x, y: spot.y, w: cells.cellW, h: cells.cellH });
      at[key] = spot;
    });
    if (Object.keys(at).length) await commitFields("place", Object.keys(at), ["placement"], (record, key) => {
      record.placement = { ...(record.placement || {}), x: at[key]?.x, y: at[key]?.y, desktop: null };
    }, { log: false });
  }

  // Paste copies the clipboard into the front Finder window's folder: one
  // logged copy op (modern Undo removes it). Cross-project is a copy as well.
  async function pasteSelection() {
    const front = (document.querySelector(".window.is-active:not(.is-hidden)") as HTMLElement | null)?.dataset.window;
    const grid = windowGrid(front);
    if (!clip.length || !grid) {
      status("finder_command_unavailable");
      return false;
    }
    const folder = typeof getSelectedFolder === "function" ? getSelectedFolder() : null;
    const entry = await copyItems(clip, folder?.id || null, typeof activeProjectId !== "undefined" ? activeProjectId : "");
    if (!entry || entry === true) return false;
    status("finder_pasted_items", (entry.created || []).length);
    if (grid.classList.contains("is-spatial")) await placeCopies(entry.created || [], folder?.id || null, front, grid);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Special > Clean Up: one answer for the row's label, whether it is
  // available, and what it does. Any Finder window in front owns the command
  // (Clean Up Window, or Selection when icons in it are selected); it is dimmed
  // when that window has no icon grid to clean (a list view, a phone, or a
  // window of fixed system icons). With no Finder window in front it is the
  // desktop's. Option turns it into Clean Up by Name.
  let cleanUpOption = false;
  (["keydown", "keyup"] as const).forEach((type) => document.addEventListener?.(type, (event) => {
    if (event.key !== "Alt" || cleanUpOption === event.altKey) return;
    cleanUpOption = event.altKey;
    if (typeof updateMenuState === "function") updateMenuState();
  }));

  function frontFinderWindow(): { win: HTMLElement | null; name: string } | null {
    const win = (document.querySelector(".window.is-active:not(.is-hidden)") as HTMLElement | null);
    const name = win?.dataset.window || "";
    const finder = name === "projects" || name === "documents" || name === "finder"
      || (typeof finderContainerWindowNames !== "undefined" && finderContainerWindowNames.includes(name));
    return finder ? { win, name } : null;
  }

  type CleanUpState = { ok: boolean; label: string; grid?: HTMLElement | null; name?: string };

  function cleanUpState(option: boolean = cleanUpOption): CleanUpState {
    const front = frontFinderWindow();
    if (!front) {
      const selected = document.querySelector(".icon-column .desktop-icon.is-selected");
      return { ok: true, label: option ? "clean_up_by_name" : selected ? "clean_up_selection" : "clean_up_desktop" };
    }
    const grid = windowGrid(front.name);
    const list = !grid || grid.classList.contains("finder-list")
      || (typeof isFinderListMode === "function" && typeof windowViewModes !== "undefined" && isFinderListMode(windowViewModes[front.name]));
    const selected = (front.win?.querySelector(".finder-item.is-selected") || null as HTMLElement | null);
    return { ok: !list && !phoneView(), grid, name: front.name, label: option ? "clean_up_by_name" : selected ? "clean_up_selection" : "clean_up_window" };
  }

  function run(name: string, ctx: RunContext = {}): Promise<unknown> {
    if (name === "clean-up") {
      const state = cleanUpState(!!ctx.option);
      if (state.name) {
        // An available window Clean Up always has its grid (cleanUpState).
        if (state.ok && state.grid) return cleanUpWindow(state.name, state.grid, { byName: !!ctx.option });
        status("finder_command_unavailable");
        return Promise.resolve(false);
      }
      const selected = [...document.querySelectorAll(".icon-column .desktop-icon.is-selected")];
      return window.AISystem6LazyLoader.ensureFinderDeskModule().then(() => window.AISystem6FinderDesk?.cleanUpDesktop?.({
        selectionKeys: selected.length && !ctx.option ? selected.map((el) => window.AISystem6FinderDesk?.iconKey?.(el)) : null,
        byName: !!ctx.option,
      }));
    }
    if (name === "window-state") return saveWindowState(ctx.name);
    if (name === "undo") return undo(ctx);
    if (name === "put-away-desktop") return putAwayDesktop(ctx.keys);
    if (name === "rename" && ctx.key) return rename(ctx.key, ctx.name);
    if (name === "begin-rename") return Promise.resolve(beginRename(ctx));
    if (name === "duplicated") return duplicated(ctx);
    if (name === "open-with") return openWith(ctx);
    if (name === "copy-items") return copySelection();
    if (name === "paste-items") return pasteSelection();
    status("finder_command_unavailable");
    return Promise.resolve(false);
  }

  window.AISystem6FinderOps = {
    run,
    syncWindow,
    saveWindowState,
    placeInWindow,
    cleanUpWindow,
    windowLayout: (name: string) => ({ ...(layouts[name] || {}) }),
    restoreWindowState,
    cleanUpState,
    decideDrop,
    place,
    perform,
    putAwayDesktop,
    rename,
    beginInlineRename,
    record,
    canUndo,
    undo,
    duplicateFileRecord,
    openContextMenu,
    contextRows,
    closePopup,
    hasClipboard: () => clip.length > 0,
    clipReady: (paste?: unknown) => activeAppId === "finder" && !classicEra() && !getActiveEditableElement() && !window.getSelection()?.toString() && (paste ? clip.length > 0 : selectedKeys().length > 0),
    log: () => opLog.slice(),
  };
  const STEP_LABELS: Record<string, string> = { move: "undo_label_move", copy: "undo_label_copy", alias: "undo_label_alias", place: "undo_label_move", rename: "undo_label_rename", create: "undo_label_create", trash: "undo_label_trash", "clean-up": "undo_label_clean_up" };
  window.AISystem6DeskUndo?.provide({
    next: () => { const entry = undoEntry(); return entry && { at: entry.at, label: STEP_LABELS[entry.op] || "undo_label_move" }; },
    undo: () => undo(),
  });
  window.AISystem6FinderOpsLoaded = true;
})();
