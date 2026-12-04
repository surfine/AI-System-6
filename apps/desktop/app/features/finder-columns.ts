// @ts-check
// One view of Project Hard Disk, using its existing IDs, descriptors and
// commands. Shelf entries are personal references, never project contents.
import { activeProjectId, assignSelectedChatFileId, assignSelectedDocumentFolderId, assignSelectedFolderId, assignSelectedProjectReferenceId, assignSelectedProjectRootItemId, chatFiles, chatFolders, isProjectMounted, projectReferences, projects, selectedFolderId, } from "../../app.ts";
import { markGrayAffordance } from "../core/balloon-help.ts";
import { switchProject } from "../core/desktop-runtime.ts";
import { renderSystemIcon } from "../core/system-icons.ts";
import { updateMenuState } from "../core/window-manager.ts";
import { nextstepFinderPreferences, scheduleSettingsSave, setStatus } from "../core/persistence-status.ts";
import { getActiveProject, getProjectFiles, getProjectFolders } from "./project-disk.ts";
import { clearDocumentSelection, selectDocumentItem } from "./documents-chat.ts";
import type { DocumentFile, DocumentFolder } from "./documents-chat.ts";
import type { ProjectReference } from "./project-disk.ts";
import { tr } from "../core/config.ts";
import { getProjectFileFinderItem, getProjectFolderFinderItem, getProjectReferenceFinderItem } from "../windows/windows/project-disk/model.ts";

/** A Project Hard Disk object a column row or shelf entry points at. */
type FinderRefKind = "project" | "folder" | "file" | "projectReference";
/** A column row's reference: identity only, plus the label last seen on the shelf. Built from a record, so its project may be missing. */
type FinderRowRef = { kind: FinderRefKind; projectId: string | null | undefined; id: string; label?: string };
/** A reference that passed validRef: what the shelf keeps and what open/pin act on. */
interface FinderRef extends FinderRowRef { projectId: string }
/** What resolve() finds: a project, folder, file or source record, keyed by a string id. */
type FinderRefRecord = (ProjectRecord | DocumentFolder | DocumentFile | ProjectReference) & { folderId?: string | null; parentId?: string | null; officeFileId?: unknown };
/** A Finder descriptor (project-disk.js getProject*FinderItem) or the project's own. */
type FinderRefDescriptor = DeskRecord & { iconId?: unknown; open?: () => unknown };

(() => {
  let root: HTMLElement | null = null;
  let enabled = true;
  let selected: FinderRowRef | null = null;
  let projectSeen = "";
  let generation = 0;
  let switchQueue = Promise.resolve();
  let queued = false;
  const refKey = (ref: FinderRowRef) => `${ref.kind}:${ref.projectId}:${ref.id}`;
  const active = () => enabled && window.AISystem6Theme.getCurrentTheme() === "nextstep";
  const validRef = (ref: unknown): ref is FinderRef => !!ref && typeof ref === "object" && "kind" in ref && typeof ref.kind === "string" && ["project", "folder", "file", "projectReference"].includes(ref.kind)
    && "projectId" in ref && typeof ref.projectId === "string" && "id" in ref && typeof ref.id === "string";
  const shelf = () => ((Array.isArray(nextstepFinderPreferences.shelf) ? nextstepFinderPreferences.shelf : []).filter(validRef).slice(0, 128));
  const ref = (kind: FinderRefKind, item: { id: string; projectId?: string | null }): FinderRowRef => ({ kind, projectId: kind === "project" ? item.id : item.projectId, id: item.id });

  function resolve(reference: unknown): FinderRefRecord | null {
    if (!validRef(reference)) return null;
    if (reference.kind === "project") return projects.find((item: ProjectRecord) => item.id === reference.id) || null;
    if (!projects.some((item: ProjectRecord) => item.id === reference.projectId)) return null;
    const list = reference.kind === "folder" ? chatFolders : reference.kind === "file" ? chatFiles : projectReferences;
    return list.find((item: FinderRefRecord) => item.id === reference.id && item.projectId === reference.projectId) || null;
  }

  function descriptor(reference: FinderRowRef): FinderRefDescriptor | null {
    const item = resolve(reference);
    if (!item) return null;
    if (reference.kind === "folder") return getProjectFolderFinderItem(item);
    if (reference.kind === "file") return getProjectFileFinderItem(item);
    if (reference.kind === "projectReference") return getProjectReferenceFinderItem(item);
    return { ...item, type: "project", iconId: "projectDisk", canRename: false, canTrash: false, readOnly: true };
  }

  function list(parentId: string | null): FinderRowRef[] {
    return [
      ...getProjectFolders().filter((item) => (item.parentId || null) === parentId).map((item) => ref("folder", item)),
      ...getProjectFiles().filter((item) => (item.folderId || null) === parentId).map((item) => ref("file", item)),
      ...(parentId ? [] : projectReferences.filter((item: ProjectReference) => item.projectId === activeProjectId && !item.officeFileId).map((item: ProjectReference) => ref("projectReference", item))),
    ];
  }

  function path() {
    const result: FinderRowRef[] = []; const seen = new Set();
    let folder = getProjectFolders().find((item) => item.id === selectedFolderId);
    while (folder && !seen.has(folder.id)) {
      seen.add(folder.id); result.unshift(ref("folder", folder));
      const parentId = folder.parentId;
      folder = getProjectFolders().find((item) => item.id === parentId);
    }
    return result;
  }

  function select(reference: FinderRowRef): void {
    const item = resolve(reference);
    if (!item || reference.projectId !== activeProjectId) return;
    selected = reference;
    if (reference.kind === "folder") assignSelectedFolderId( item.id);
    else assignSelectedFolderId( item.folderId || "all");
    if (reference.kind === "projectReference") {
      selectDocumentItem("projectReference", item.id);
      assignSelectedProjectReferenceId( item.id);
    } else if (reference.kind !== "project") selectDocumentItem(reference.kind, item.id);
    window.AISystem6WindowManager.focusWindow(AISystem6WindowManager.getWindow("projects"));
    if (reference.kind === "folder") schedule();
    else root?.querySelectorAll<HTMLElement>("[data-ref-key]").forEach((node) => {
      const match = node.dataset.refKey === refKey(reference);
      node.classList.toggle("is-selected", match); node.setAttribute("aria-pressed", String(match));
    });
  }

  async function open(reference: unknown): Promise<void> {
    const request = ++generation;
    const execute = async () => {
      if (request !== generation || !validRef(reference)) return;
      if (reference.projectId !== activeProjectId || !isProjectMounted) {
        const result = await switchProject(reference.projectId);
        if (result === false || request !== generation || activeProjectId !== reference.projectId) return;
        await window.AISystem6WindowManager.openWindow("projects");
      }
      if (request !== generation || !active()) return;
      const item = descriptor(reference);
      if (!item) { setStatus(tr("nextstep_shelf_missing")); schedule(); return; }
      if (reference.kind === "project") {
        clearDocumentSelection(); assignSelectedChatFileId( null); assignSelectedDocumentFolderId( null);
        assignSelectedProjectReferenceId( null); assignSelectedProjectRootItemId( null);
        assignSelectedFolderId( "all"); selected = reference; updateMenuState();
      }
      else {
        select(reference);
        if (reference.kind !== "folder") await item.open?.();
      }
      if (request === generation && activeProjectId === reference.projectId) schedule();
    };
    switchQueue = switchQueue.then(execute, execute);
    return switchQueue;
  }

  function pin(reference: unknown): void {
    if (!validRef(reference)) return;
    const item = descriptor(reference);
    if (!item) return;
    const items = shelf();
    if (!items.some((entry) => refKey(entry) === refKey(reference))) items.push({ ...reference, label: item.name });
    nextstepFinderPreferences.shelf = items;
    scheduleSettingsSave(); schedule();
  }

  function unpin(reference: FinderRowRef): void {
    nextstepFinderPreferences.shelf = shelf().filter((entry) => refKey(entry) !== refKey(reference));
    scheduleSettingsSave(); schedule();
  }

  function button(label: string, run: (event: MouseEvent) => void): HTMLButtonElement {
    const node = document.createElement("button"); node.type = "button"; node.textContent = label;
    node.addEventListener("click", run); return node;
  }

  function objectButton(reference: FinderRowRef, { shelfItem = false }: { shelfItem?: boolean; } = {}): HTMLButtonElement {
    const item = descriptor(reference);
    const label = item?.name || reference.label || reference.id;
    const node = button(label, (event) => {
      if (shelfItem || reference.kind === "project" || reference.kind === "folder" || event.detail === 0 || (event instanceof PointerEvent && event.pointerType === "touch")) open(reference);
      else if (event.detail === 2) open(reference);
      else select(reference);
    });
    node.dataset.refKey = refKey(reference);
    node.dataset.objectId = reference.id;
    node.className = "nextstep-column-item";
    // A row that opens another column carries 3.3's branch mark (the style
    // sheet draws the triangle at its right end).
    node.classList.toggle("is-branch", reference.kind === "project" || reference.kind === "folder");
    node.classList.toggle("is-selected", !!selected && refKey(selected) === refKey(reference));
    node.setAttribute("aria-pressed", String(!!selected && refKey(selected) === refKey(reference)));
    if (!item) { node.classList.add("is-stale"); node.title = tr("nextstep_shelf_missing"); }
    const icon = document.createElement("span");
    icon.innerHTML = renderSystemIcon(item?.iconId || "document", { size: "small" });
    node.prepend(icon);
    node.draggable = !!item;
    node.addEventListener("dragstart", (event) => event.dataTransfer?.setData("application/x-system6-reference", JSON.stringify(reference)));
    return node;
  }

  function column(label: string, items: FinderRowRef[]): HTMLElement {
    const node = document.createElement("section"); node.className = "nextstep-finder-column";
    node.setAttribute("aria-label", label);
    items.forEach((reference) => node.append(objectButton(reference)));
    node.addEventListener("focusin", () => window.refreshFinderContinuationIndicators?.());
    node.addEventListener("keydown", (event) => {
      const choices = Array.from(node.querySelectorAll("button")); const index = choices.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === "ArrowDown" ? Math.min(index + 1, choices.length - 1) : event.key === "ArrowUp" ? Math.max(0, index - 1)
        : event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1 : -1;
      if (next >= 0) { event.preventDefault(); choices[next]?.focus(); }
      if (event.key === "ArrowRight") { event.preventDefault(); (document.activeElement as HTMLElement | null)?.click(); }
      if (event.key === "ArrowLeft") { event.preventDefault(); node.previousElementSibling?.querySelector("button")?.focus(); }
    });
    return node;
  }

  function mount() {
    const win = AISystem6WindowManager.getWindow("projects");
    if (!win || root) return;
    root = document.createElement("section"); root.className = "nextstep-file-viewer";
    root.setAttribute("aria-label", tr("nextstep_file_viewer"));
    (win.querySelector(".project-disk-content-grid") as HTMLElement).append(root);
    const control = button(tr("nextstep_columns"), () => { enabled = true; schedule(); });
    control.className = "btn nextstep-columns-switch";
    control.dataset.i18n = "nextstep_columns";
    (win.querySelector(".view-controls") as HTMLElement).append(control);
    win.querySelectorAll(".view-btn").forEach((node) => node.addEventListener("click", () => { const item = selected?.kind === "folder" ? resolve(selected) : null;
      if (item) assignSelectedFolderId( item.parentId || "all");
      enabled = false; schedule(); }));
  }

  function sync() {
    queued = false;
    if (window.AISystem6Theme.getCurrentTheme() === "nextstep") mount();
    if (!root) return;
    const win = AISystem6WindowManager.getWindow("projects") as HTMLElement;
    root.hidden = !active();
    (win.querySelector(".nextstep-columns-switch") as HTMLElement).textContent = tr("nextstep_columns");
    (win.querySelector(".nextstep-columns-switch") as HTMLElement).hidden = window.AISystem6Theme.getCurrentTheme() !== "nextstep";
    win.classList.toggle("has-nextstep-columns", active());
    if (!active()) return;
    if (projectSeen !== activeProjectId) { selected = null; projectSeen = activeProjectId || ""; }
    const focusedKey = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.refKey : "";
    const oldScroll = root.querySelector(".nextstep-finder-columns")?.scrollLeft || 0;
    root.replaceChildren();
    const shelfNode = document.createElement("div"); shelfNode.className = "nextstep-shelf";
    shelfNode.setAttribute("aria-label", tr("nextstep_shelf"));
    let labelsChanged = false;
    shelf().forEach((reference) => {
      const name = descriptor(reference)?.name;
      if (name && name !== reference.label) { reference.label = name; labelsChanged = true; }
      const entry = document.createElement("div"); entry.append(objectButton(reference, { shelfItem: true }),
        button(tr("nextstep_shelf_remove"), () => unpin(reference))); shelfNode.append(entry);
    });
    if (labelsChanged) scheduleSettingsSave();
    const add = button(tr("nextstep_shelf_add"), () => { const project = getActiveProject(); pin(selected || (project && ref("project", project))); });
    const addUnavailable = !selected && !getActiveProject();
    // A shelf with nothing to pin is greyed, not silently inert: one reason.
    if (typeof markGrayAffordance === "function") {
      markGrayAffordance(add, addUnavailable, "balloon_nextstep_shelf_needs_item");
    } else {
      add.disabled = addUnavailable;
      if (addUnavailable) add.dataset.balloonHelpDisabled = "balloon_nextstep_shelf_needs_item";
    }
    shelfNode.append(add);
    shelfNode.addEventListener("dragover", (event) => event.preventDefault());
    shelfNode.addEventListener("drop", (event) => {
      event.preventDefault();
      try { const reference = JSON.parse(event.dataTransfer?.getData("application/x-system6-reference") ?? ""); if (validRef(reference)) pin(reference); } catch { /* Unrelated desktop payload. */ }
    });
    const trail = document.createElement("nav"); trail.className = "nextstep-finder-path";
    trail.setAttribute("aria-label", tr("nextstep_path"));
    const project = getActiveProject(); const folders = path();
    if (project) [ref("project", project), ...folders].forEach((reference) => trail.append(objectButton(reference)));
    const columns = document.createElement("div"); columns.className = "nextstep-finder-columns";
    columns.append(column(tr("nextstep_projects"), projects.map((item: ProjectRecord) => ref("project", item))));
    if (project && isProjectMounted) {
      columns.append(column(String(project.name), list(null)));
      folders.forEach((reference) => columns.append(column(descriptor(reference)?.name || "", list(reference.id))));
    }
    root.append(shelfNode, trail, columns);
    columns.scrollLeft = oldScroll;
    if (focusedKey) Array.from(root.querySelectorAll<HTMLElement>("[data-ref-key]")).find((node) => node.dataset.refKey === focusedKey)?.focus({ preventScroll: true });
  }

  function schedule() { if (!queued) { queued = true; queueMicrotask(sync); } }
  document.addEventListener("ai-system6-themechange", schedule);
  window.AISystem6FinderColumns = Object.freeze({ sync: schedule, open, pin, resolve,
    frameHost: (win: unknown, axis: unknown) => {
      if (!active() || !(win instanceof HTMLElement) || win.dataset.window !== "projects") return null;
      const columns = root?.querySelector<HTMLElement>(".nextstep-finder-columns");
      return axis === "horizontal" ? columns : document.activeElement?.closest<HTMLElement>(".nextstep-finder-column") || columns?.lastElementChild as HTMLElement | null | undefined;
    },
    selectedItem: () => active() && selected?.projectId === activeProjectId ? descriptor(selected) : null });
})();
