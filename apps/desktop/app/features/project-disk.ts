// @ts-check
import type { DocumentFile, DocumentFolder } from "./documents-chat.ts";
import { activeProjectId, activeProjectLabelEl, assignActiveChatFileId, assignActiveProjectId, assignActiveTextFileId, assignClaimCitationContextItems, assignCompressedConversationMemory, assignIsProjectMounted, assignLastAssistantText, assignLastClipScrapId, assignLastRetrievedContextItems, assignLastUserText, assignSelectedChatFileId, assignSelectedProjectCdItemId, assignSelectedProjectId, assignSelectedProjectReferenceId, assignSelectedScrapId, assignStartupProjectId, assignStartupProjectPinned, assignTeachTextFileLabel, assistantProjectStatusEl, attachedClipIds, chatFiles, chatFolders, composeToolsMenuEl, composeToolsToggleButton, conversation, currentLanguage, currentProjectLabelEl, defaultOutlineSection, documentsProjectLabelEl, finderContainerWindowNames, getDefaultProjectName, isProjectMounted, messagesEl, mountedTextDisk, positionOpenMenu, projectCdItems, projectDisplayName, projectReferences, projectSwitcherButton, projectSwitcherLabelEl, projectSwitcherPopoverEl, projects, ragChunks, referenceStoreName, scrapbookProjectLabelEl, scraps, selectedFolderId, selectedProjectCdItemIds, selectedProjectId, selectedProjectLabelEl, selectedProjectReferenceId, selectedScrapIds, showUnmountedDisksInput, startupProjectId, startupProjectPinned, transitPlansStoreName, trashItems, trashProjectLabelEl, writingToolsPanelEl, writingToolsShadeToggleEl } from "../../app.ts";
import { markGrayAffordance } from "../core/balloon-help.ts";
import { renderClioTalkRunAssembly, renderClioTalkWelcome } from "../core/chat-messages.ts";
import { cycleCitationJump, getCitingDraftsForReference, purgeContextForTrashedItems } from "../core/context-retrieval.ts";
import { playSystemSound, setStartupProject, switchProject } from "../core/desktop-runtime.ts";
import { migrateLegacyProjectImageAttachments, normalizeImageAttachments } from "../core/image-attachments.ts";
import { markdownDocumentSectionBlocks, markdownSectionId, parseMarkdownDocument, replaceMarkdownDocumentSectionBody, stripMarkdownSectionId } from "../core/markdown.ts";
import { escapeHtml, html } from "../core/strings.ts";
import { hydrateSystemIcons, renderSystemIcon } from "../core/system-icons.ts";
import { getFinderVolumeDefinition, getFinderVolumeSelectedItem, shouldPromptForTeachTextFileSave, updateMenuState } from "../core/window-manager.ts";
import { closeMenus, finderCommand } from "../core/actions.ts";
import { openReaderDocumentTab } from "./reader.ts";
import { ensureFinderOpsModule, ensureLazySystemModule, paintDeskIsland, tr } from "../core/config.ts";
import { renderAttachedClips } from "./scrapbook.ts";
import { exposeDeskGlobals } from "../core/desk-globals.ts";
import { friendlyErrorDetail, markDeskDirty, renderAboutMacintosh, setStatus, updateMenuStatus } from "../core/persistence-status.ts";
import { setTeachTextWorkflowState } from "./documents-chat.ts";
import type { ScrapRecord } from "./scrapbook.ts";
import { getSelectedStaticFinderItem } from "../windows/windows/finder/window.ts";
import { getProjectFolderPathLabel, getSelectedProjectRootItem } from "../windows/windows/project-disk/model.ts";
import { renderProjectDisks } from "../windows/windows/project-disk/window.ts";
import { resetReaderDocumentState } from "../windows/windows/reader/window.ts";
import { openTeachTextStateInTab } from "../windows/windows/teachtext/window.ts";
import { renderMountedTextDisk } from "../windows/windows/text-disk/window.ts";
import { renderTrash } from "../windows/windows/trash/window.ts";

// Feature module: project-disk.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.



/** What a document tab is backed by, and the state its window keeps on it (ProjectDocumentTab). */
type DocumentTabBacking = NonNullable<ProjectDocumentTab["backing"]>;
type DocumentTabState = NonNullable<ProjectDocumentTab["state"]>;

/** A document tab as createDocumentTabRecord builds it and normalizeDocumentTabRecord repairs it. */
interface DocumentTab extends ProjectDocumentTab {
  id: string;
  app: string;
  role: string;
  instance: string;
  title: string;
  backing: DocumentTabBacking;
  state: DocumentTabState;
  order: number;
}

/** createDocumentTabRecord's options: a caller's request, or a stored tab being repaired (its fields unread until used). */
interface DocumentTabOptions {
  id?: string;
  instance?: unknown;
  title?: string;
  backing?: DocumentTabBacking;
  state?: DocumentTabState;
  createdAt?: unknown;
  updatedAt?: unknown;
  order?: unknown;
  forceNew?: boolean;
  [field: string]: unknown;
}

/** One writing surface's place on the route (createWritingSurfaceState). */
type WritingSurface = ProjectWritingSurface;

/** A Project Hard Disk record as this file creates and migrates it (createProjectRecord, ensureActiveProject). */
type DiskProject = ProjectRecord;

/** A Finder folder (chatFolders; createFinderFolder). */
type FolderRecord = DocumentFolder;

/** A Finder file (chatFiles). */
type FileRecord = DocumentFile;

/** Anything the Finder lists: a file, folder, chat, volume row or root item. */
interface FinderItem extends DeskRecord {
  type?: string;
  kind?: string;
  kindLabel?: string;
  modifiedAt?: string;
  sizeLabel?: string;
  sizeValue?: number;
  itemCount?: number;
  body?: unknown;
  messages?: unknown;
}

/** One chunk of a project reference (projectReferences[].chunks). */
interface ReferenceChunk {
  content?: string;
  [field: string]: unknown;
}

/** A project reference (Project Hard Disk sources, the references store). */
export interface ProjectReference extends DeskRecord {
  id: string;
  name?: string;
  projectId?: string | null;
  body?: string;
  enabled?: boolean;
  chunks?: ReferenceChunk[];
  embeddingModel?: string;
}

/** A Basin line-network plan (transitPlans store). */
interface TransitPlanRecord {
  id: string;
  cityId?: string | null;
  [field: string]: unknown;
}

/** What a trashed item remembers about where it came from (trashItems). */
export interface TrashEntry extends TrashRecord {
  projectId?: string | null;
  body?: string;
  originalPath?: string;
  originalType?: string;
  type?: string;
  originalData?: { id?: string; projectId?: string | null; folderId?: string | null; folder?: { parentId?: string | null; [field: string]: unknown }; [field: string]: unknown } | null;
}

/** What normalizeOutlineDraftBlocks reads from a section block (markdownDocumentSectionBlocks, a plain block, or a stored one). */
interface OutlineDraftBlockInput {
  title?: unknown;
  id?: unknown;
  body?: unknown;
  hkrrIntent?: unknown;
  hkrrNote?: unknown;
  source?: unknown;
  sourceMarkdown?: unknown;
  index?: unknown;
}

/** One outline section as Section Drafts reads it (normalizeOutlineDraftBlocks and its plain/section-list siblings). */
interface OutlineDraftBlock {
  title: string;
  id?: string;
  body: string;
  hkrrIntent?: string;
  hkrrNote?: string;
  sourceMarkdown: string;
  sourceOutlineIndex: number;
}

/** A row the TDI builders draw: a document tab of any TDI window (Reader, TeachText, DocMap, Time Machine). */

interface TdiTab {
  id: string;
  title?: string;
  [field: string]: unknown;
}

type TdiMove = (fromId: string, toId: string) => void;

/** renderTdiTabStrip / renderTdiDocumentStack options. */
interface TdiStripOptions {
  activeId?: string | null;
  labelFor?: (tab: TdiTab, index: number) => string;
  compactLabelFor?: (tab: TdiTab, index: number) => string;
  iconFor?: (tab: TdiTab, index: number) => string;
  sublabelFor?: (tab: TdiTab, index: number) => string;
  dirtyFor?: (tab: TdiTab) => boolean;
  closableFor?: (tab: TdiTab) => boolean;
  hideWhenEmpty?: boolean;
  groupFor?: ((tab: TdiTab, index: number) => unknown) | null;
  groupLabelFor?: (group: unknown, tab: TdiTab) => unknown;
  onOpen?: (tab: TdiTab) => void;
  onClose?: (tab: TdiTab) => void;
  onMove?: TdiMove | null;
}

/** True when `value` is one of `list` (Array.prototype.includes over unknown input). */
function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return (list as readonly unknown[]).includes(value);
}

const finderViewModeOrder = ["small-icon", "icon", "name", "date", "size", "kind"];

export const teachTextImageAttachmentLimit = 48;

// Every TDI surface shares one adaptive document model: a vertical side rail
// in wide windows and a compact document-stack menu in existing window chrome
// when space is constrained. CSS @container queries choose the presentation;
// state, switching, closing, and reordering remain identical.
//
// tdi-rail tier 2: this pair (renderTdiTabStrip for the wide rail,
// renderTdiDocumentStack for the compact stack) is the one builder every
// consumer -- Reader, TeachText, DocMap, Time Machine -- already calls; no
// consumer keeps a private copy of row markup. window.AISystem6TdiRail below
// names it a documented primitive the way window.AISystem6WindowFrameBar and
// window.AISystem6FinderList name theirs. Its base recipe lives in
// styles/20-reader-docmap.css (.tdi-rail / .tdi-tabs / .tdi-tab); every
// appearance sheet answers the rail's tokens, never a second selector.

export function getReaderTabSite(url: string | URL): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function documentTabNow() {
  return new Date().toISOString();
}

/**
 * Captures run on every select, scroll and restore, and they write what the
 * screen shows back into the record. Stamping updatedAt no matter what made a
 * launch that changed nothing rewrite the project anyway - the update health
 * check compares whole stores, so a boot that merely re-captured the same
 * values reported different data and the updater rolled the update back. The
 * stamp belongs to a change, so it is applied only when the record moved.
 */
export function stampChanged(record: { updatedAt?: unknown; [field: string]: unknown }, capture: () => void): void {

  const before = JSON.stringify(record);
  capture();
  if (JSON.stringify(record) !== before) record.updatedAt = documentTabNow();
}

// Which WINDOW holds a tab (§4.1). The store has always been keyed by project x
// kind; a tab now also carries the window instance that holds it, and an absent
// instance means the main instance — the rule the session's own window records
// follow (§9B), so a project written before this field maps onto the desk's
// first window with no migration at all. The active-tab map keeps the bare app
// key for main and a `kind:instance` key for every other window, the shape
// put-away already gives a second instance's cell.
export const documentTabMainInstance = "main";

function documentTabInstanceOf(tab: { instance?: unknown } | null | undefined): unknown {
  return tab?.instance || documentTabMainInstance;
}

export function activeDocumentTabKey(app: string, instance: unknown = documentTabMainInstance): string {
  const owner = instance || documentTabMainInstance;
  return owner === documentTabMainInstance ? app : `${app}:${owner}`;
}

function createDocumentTabRecord(app: string, role: string, options: DocumentTabOptions = {}): DocumentTab {
  const now = documentTabNow();
  return {
    id: options.id || crypto.randomUUID(),
    app,
    role,
    instance: typeof options.instance === "string" && options.instance ? options.instance : documentTabMainInstance,
    title: options.title || tr(app === "teachText" && role === "manuscript" ? "document_role_manuscript" : "untitled"),
    backing: options.backing || {},
    state: options.state || {},
    createdAt: options.createdAt || now,
    updatedAt: options.updatedAt || now,
    order: Number.isFinite(Number(options.order)) ? Number(options.order) : 0,
  };
}

function normalizeDocumentTabRecord(tab: ProjectDocumentTab | null | undefined, index: number = 0): DocumentTab | null {
  if (!tab || typeof tab !== "object") return null;
  const app = isOneOf(["reader", "teachText", "docMap", "timeMachine"], tab.app) ? tab.app : "reader";
  const fallbackRole = app === "teachText" ? "scratch_file" : app === "docMap" ? "docmap" : app === "timeMachine" ? "web_navigation" : "source_view";
  const validRoles = ["source_view", "export_preview", "manuscript", "scratch_file", "docmap", "web_navigation"];
  return {
    ...createDocumentTabRecord(app, isOneOf(validRoles, tab.role) ? tab.role : fallbackRole, {
      ...tab,
      order: Number.isFinite(Number(tab.order)) ? Number(tab.order) : index,
    }),
    backing: tab.backing && typeof tab.backing === "object" ? tab.backing : {},
    state: tab.state && typeof tab.state === "object" ? tab.state : {},
  };
}

function activeDocumentTabIdsFallback(project: DiskProject | null | undefined): Record<string, string | null> {
  return {
    reader: null,
    teachText: null,
    docMap: null,
    timeMachine: null,
    ...(project?.activeDocumentTabIds || {}),
  };
}

/**
 * Document tabs live ON the project record, so anything that opens, closes,
 * reorders or re-seeds them is a project write like any other - and it has to
 * say so. It did not, which the shadow scan caught: a save's report-only plan
 * would have skipped the project whose tabs had just moved.
 */
export function markProjectTabsDirty(project: DiskProject | null | undefined): void {
  if (!project?.id) return;
  if (typeof markDeskDirty === "function") markDeskDirty("projects", project.id);
}

function ensureProjectDocumentTabs(project: DiskProject | null | undefined): DocumentTab[] {
  if (!project) return [];
  // The projection runs on every render, for every disk on the desk, so
  // marking the record unconditionally made "one edit, one record written"
  // impossible: every save carried every project because a render had walked
  // past them. `changed` therefore has to mean a real change - see the active
  // tab below, where "not found, so I set it" used to count as one.
  let changed = false;
  const existing = Array.isArray(project.documentTabs) ? project.documentTabs : [];
  const tabs = existing.map(normalizeDocumentTabRecord).filter((tab): tab is DocumentTab => Boolean(tab));

  if (!tabs.some((tab) => tab.app === "teachText" && tab.role === "manuscript")) {
    tabs.push(createDocumentTabRecord("teachText", "manuscript", {
      title: tr("document_role_manuscript"),
      backing: { type: "manuscript" },
      order: tabs.length,
    }));
    changed = true;
  }

  const documentTabs: DocumentTab[] = tabs.map((tab, index) => ({ ...tab, order: index }));
  project.documentTabs = documentTabs;
  const activeDocumentTabIds = activeDocumentTabIdsFallback(project);
  project.activeDocumentTabIds = activeDocumentTabIds;
  ["reader", "teachText", "docMap", "timeMachine"].forEach((app) => {
    const activeId = activeDocumentTabIds[app];
    if (documentTabs.some((tab) => tab.app === app && tab.id === activeId)) return;
    // "It was not found, so I set it" is not a change when the value I set is
    // the one that was already there. Treating it as one marked every disk on
    // the desk unsaved on every save, because this projection runs whenever a
    // project is read - so every save wrote every project back out.
    const nextId = documentTabs.find((tab) => tab.app === app && documentTabInstanceOf(tab) === documentTabMainInstance)?.id || null;
    if (activeId === nextId) return;
    activeDocumentTabIds[app] = nextId;
    changed = true;
  });
  if (changed) markProjectTabsDirty(project);
  return documentTabs;
}

export function getDocumentTabs(app: string = "", project: DiskProject | null = getActiveProject()): DocumentTab[] {
  const tabs = ensureProjectDocumentTabs(project);
  return app ? tabs.filter((tab) => tab.app === app).sort((a, b) => (a.order || 0) - (b.order || 0)) : tabs;
}

// The tabs ONE WINDOW holds (§4.2): the second instance's rail renders its own
// set and nothing else, and a tab moved to a second window stops rendering in
// the main instance's rail. Without an instance this is the main set, which is
// every tab a project written before the dimension has.
export function getWindowDocumentTabs(app: string = "", project: DiskProject | null = getActiveProject(), instance: unknown = documentTabMainInstance): DocumentTab[] {
  const owner = instance || documentTabMainInstance;
  return getDocumentTabs(app, project).filter((tab) => documentTabInstanceOf(tab) === owner);
}

// Which window a rail belongs to: the rail lives inside a window element, and a
// window without the attribute IS that kind's main instance (window-instances.js
// §2.1). Every rail on the desk is a main window's today — a shape (V) second
// window is a read-only view with no rail — so this reads "main" everywhere it
// is called, and a shape (I) instance would get its own set without a change.
export function documentTabInstanceOfRail(container: Element | null | undefined): string {
  const win = container?.closest?.<HTMLElement>(".window");
  return win?.dataset?.windowInstance || documentTabMainInstance;
}

export function getActiveDocumentTab(app: string, project: DiskProject | null = getActiveProject(), instance: unknown = documentTabMainInstance): DocumentTab | null {
  if (!project) return null;
  const id = ensureProjectDocumentTabs(project) && project.activeDocumentTabIds?.[activeDocumentTabKey(app, instance)];
  return getWindowDocumentTabs(app, project, instance).find((tab) => tab.id === id) || null;
}

export function setActiveDocumentTab(app: string, tabId: string | null | undefined, project: DiskProject | null = getActiveProject(), instance: unknown = documentTabMainInstance): DocumentTab | null {
  if (!project) return null;
  // A window can only make one of ITS OWN tabs active: another window's tab is
  // not on this desk's rail to pick.
  const tab = getWindowDocumentTabs(app, project, instance).find((item) => item.id === tabId) || null;
  // A restore that re-selects the tab already active is not a change, and it
  // happens on every launch; stamping here rewrote the project each time.
  stampChanged(project, () => {
    const activeDocumentTabIds = activeDocumentTabIdsFallback(project);
    project.activeDocumentTabIds = activeDocumentTabIds;
    activeDocumentTabIds[activeDocumentTabKey(app, instance)] = tab?.id || null;
  });
  return tab;
}

export function upsertDocumentTab(app: string, role: string, options: DocumentTabOptions = {}, project: DiskProject | null = getActiveProject()): DocumentTab | null {
  if (!project) return null;
  const tabs = ensureProjectDocumentTabs(project);
  const backing: DocumentTabBacking = options.backing || {};
  const instance = options.instance || documentTabMainInstance;
  let tab = options.id ? tabs.find((item) => item.id === options.id) : null;
  if (!tab && backing.type && options.forceNew !== true) {
    // The reuse search stays inside the window the caller is opening in: the
    // same document open in another window is that window's tab, not this one's.
    tab = tabs.find((item) => item.app === app && documentTabInstanceOf(item) === instance && item.role === role && item.backing?.type === backing.type
      && (backing.id ? item.backing?.id === backing.id : true)
      && (backing.fileName ? item.backing?.fileName === backing.fileName : true)
      && (backing.url ? item.backing?.url === backing.url : true));
  }
  if (tab) {
    const found = tab;
    stampChanged(found, () => {
      found.title = options.title || found.title;
      found.backing = { ...(found.backing || {}), ...backing };
      found.state = { ...(found.state || {}), ...(options.state || {}) };
    });
  } else {

    tab = createDocumentTabRecord(app, role, { ...options, instance, order: tabs.length });
    tabs.push(tab);
  }
  setActiveDocumentTab(app, tab.id, project, instance);
  return tab;
}

export function removeDocumentTab(app: string, tabId: string | null | undefined, project: DiskProject | null = getActiveProject()): { removed: DocumentTab; index: number; remaining: DocumentTab[]; next: DocumentTab | null; wasActive: boolean } | null {
  if (!project || !tabId) return null;
  const tabs = getDocumentTabs(app, project);
  const index = tabs.findIndex((tab) => tab.id === tabId);
  const removed = tabs[index];
  if (index < 0 || !removed) return null;
  // The active slot the removal has to fix up is the one of the window that
  // held the tab, and the successor is that window's next tab.
  const instance = documentTabInstanceOf(removed);
  const key = activeDocumentTabKey(app, instance);
  const windowIndex = getWindowDocumentTabs(app, project, instance).findIndex((tab) => tab.id === tabId);
  const wasActive = project.activeDocumentTabIds?.[key] === removed.id;
  project.documentTabs = (project.documentTabs || []).filter((tab) => tab.id !== removed.id);
  const remaining = getWindowDocumentTabs(app, project, instance);
  const next = remaining[Math.max(0, windowIndex - 1)] || remaining[0] || null;
  const activeDocumentTabIds = activeDocumentTabIdsFallback(project);
  project.activeDocumentTabIds = activeDocumentTabIds;
  if (wasActive) activeDocumentTabIds[key] = next?.id || null;
  project.updatedAt = documentTabNow();
  markProjectTabsDirty(project);
  return { removed, index, remaining, next, wasActive };
}

// Hand a tab to another window (§4.2). This is the write Move Tab to New Window
// and Merge All Windows are made of; the window itself is opened or closed by
// the verb that calls it. The window the tab leaves keeps a sensible active tab
// — the same repair a removal does, for the same reason: an active slot that
// points at a tab no longer in the window draws a rail with nothing picked.
export function assignDocumentTabWindow(app: string, tabId: string | null | undefined, instance: string | null | undefined, project: DiskProject | null = getActiveProject()): DocumentTab | null {
  if (!project || !tabId) return null;
  const tab = ensureProjectDocumentTabs(project).find((item) => item.id === tabId);
  if (!tab) return null;
  const to = instance || documentTabMainInstance;
  const from = documentTabInstanceOf(tab);
  if (from === to) return tab;
  const wasActive = project.activeDocumentTabIds?.[activeDocumentTabKey(app, from)] === tab.id;
  stampChanged(tab, () => { tab.instance = to; });
  if (wasActive) {
    const remaining = getWindowDocumentTabs(app, project, from);
    setActiveDocumentTab(app, remaining[0]?.id || null, project, from);
  }
  markProjectTabsDirty(project);
  return tab;
}

export function moveDocumentTab(app: string, tabId: string | null | undefined, targetTabId: string | null | undefined, project: DiskProject | null = getActiveProject()): boolean {
  if (!project || !tabId || !targetTabId || tabId === targetTabId) return false;
  const appTabs = getDocumentTabs(app, project);
  const fromIndex = appTabs.findIndex((tab) => tab.id === tabId);
  const toIndex = appTabs.findIndex((tab) => tab.id === targetTabId);
  if (fromIndex < 0 || toIndex < 0) return false;
  const moved = appTabs.splice(fromIndex, 1);
  appTabs.splice(toIndex, 0, ...moved);
  const otherTabs = ensureProjectDocumentTabs(project).filter((tab) => tab.app !== app);
  project.documentTabs = [...otherTabs, ...appTabs].map((tab, index) => ({ ...tab, order: index }));
  project.updatedAt = documentTabNow();
  markProjectTabsDirty(project);
  return true;
}

// --- Dragging a tab OUT of the rail (§4.2) ----------------------------------
//
// A rail tab has two landings and they mean different things: a sibling tab
// (reorder — the gesture the rail always had) and anywhere OUTSIDE the rail
// (open this tab in a window of its own). The preview is what tells them apart:
// while a tab is in flight the desk wears the shared drop-target overlay
// (30-surfaces.css — the same one Reader and DocMap use), and that overlay
// appears the moment the pointer leaves the rail.
//
// The overlay is all this costs: no new style, no new layer, and no new state —
// this half of the gesture writes nothing.

let tabDragOut: { tabId: string; rail: Element } | null = null;

function tabDragOutDesktop() {
  return document.querySelector<HTMLElement>(".desktop");
}

function beginTabDragOut(tabId: string, rail: Element): void {
  tabDragOut = { tabId, rail };
  const desktop = tabDragOutDesktop();
  if (!desktop) return;
  // Structure now; the highlight comes when the pointer leaves the rail.
  desktop.classList.add("drop-target");
  desktop.dataset.dropLabel = typeof tr === "function" ? tr("tabs_drop_new_window") : "";
  document.addEventListener("dragover", tabDragOutOver, true);
  document.addEventListener("drop", endTabDragOut, true);
  document.addEventListener("dragend", endTabDragOut, true);
}

// The overlay says "letting go here opens a window", so it may only show where
// that is true. Over the rail the landing is the sibling reorder, which the
// rail's own dragover answers.
function tabDragOutOver(event: DragEvent): void {
  if (!tabDragOut) return;
  const outsideRail = !(event.target as Partial<Element> | null)?.closest?.(".tdi-tabs");
  tabDragOutDesktop()?.classList.toggle("is-dragging", outsideRail);
  if (!outsideRail) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
}

function endTabDragOut(event: DragEvent): void {
  const dragging = tabDragOut;
  tabDragOut = null;
  const desktop = tabDragOutDesktop();
  if (desktop) {
    desktop.classList.remove("drop-target", "is-dragging");
    delete desktop.dataset.dropLabel;
  }
  document.removeEventListener("dragover", tabDragOutOver, true);
  document.removeEventListener("drop", endTabDragOut, true);
  document.removeEventListener("dragend", endTabDragOut, true);
  // A drop that landed outside the rail is the window landing (§4.2's action
  // half). The verb lives with the window tabs it belongs to, in the lazy
  // window-tabs.js, and this may be the first thing on the desk to need it.
  if (event?.type !== "drop" || !dragging?.tabId) return;
  if ((event.target as Partial<Element> | null)?.closest?.(".tdi-tabs")) return;
  Promise.resolve(ensureLazySystemModule("app/features/window-tabs.js", "AISystem6WinTabs"))
          .then(() => window.AISystem6WindowTabs?.moveTabToNewWindow?.(dragging.tabId, { rail: dragging.rail }))
    .catch(() => {});
}

let tdiDocumentStackDismissalReady = false;
function ensureTdiDocumentStackDismissal() {
  if (tdiDocumentStackDismissalReady) return;
  tdiDocumentStackDismissalReady = true;
  document.addEventListener("pointerdown", (event: PointerEvent) => {
    document.querySelectorAll<HTMLDetailsElement>(".tdi-document-stack[open]").forEach((details) => {
      if (!details.contains(event.target as Node | null)) details.removeAttribute("open");
    });
  });
  document.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    document.querySelectorAll<HTMLDetailsElement>(".tdi-document-stack[open]").forEach((details) => {
      details.removeAttribute("open");
      details.querySelector("summary")?.focus();
    });
  });
}

function tdiDocumentStackHost(container: Element | null | undefined): HTMLElement | null {
  if (!container?.id) return null;
  return [...document.querySelectorAll<HTMLElement>(".tdi-stack-host")]
    .find((host) => host.dataset.tdiStackFor === container.id) || null;
}

/**
 * Keyboard alternative to dragging a tab.
 *
 * Reordering open documents was drag-only: the stack and the strip both bind
 * dragstart/drop and nothing else, so a person who cannot drag had no way to
 * put the tabs in the order they wanted. It was the one entry in the
 * interaction audit's drag queue with no alternative anywhere in the product.
 * Option-Left and Option-Right on the focused tab move it one place, which is
 * exactly what dropping it on its neighbour does.
 */
function bindTabReorderKeys(handle: HTMLElement | null | undefined, tab: TdiTab, visibleTabs: TdiTab[], onMove: TdiMove | null | undefined): void {
  if (typeof onMove !== "function" || !handle) return;
  handle.setAttribute("aria-keyshortcuts", "Alt+ArrowLeft Alt+ArrowRight");
  handle.addEventListener("keydown", (event: KeyboardEvent) => tdiReorderKey(event, tab, visibleTabs, onMove));
}

// Alt+Left/Right moves a tab one place. Shared by the rail (whose rows are the
// tdiTabs Preact island) and the compact document stack.
function tdiReorderKey(event: KeyboardEvent, tab: TdiTab, visibleTabs: TdiTab[], onMove: TdiMove): void {
  if (!event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
  const index = visibleTabs.indexOf(tab);
  const target = visibleTabs[event.key === "ArrowLeft" ? index - 1 : index + 1];
  if (!target) return;
  event.preventDefault();
  onMove(tab.id, target.id);
  // The stack and the strip both rebuild from the new order, so the node the
  // key was pressed on may be gone. Put focus back on the tab that moved, or
  // the second press goes nowhere.
  requestAnimationFrame(() => {
    const moved = document.querySelector<HTMLElement>(`[data-document-tab-id="${CSS.escape(tab.id)}"] .tdi-stack-open`)
      || document.querySelector<HTMLElement>(`button.tdi-tab[data-document-tab-id="${CSS.escape(tab.id)}"]`);
    // The popover closes when it is rebuilt, and a row inside a closed
    // <details> has no box, so a focus() there is silently dropped. Open the
    // rebuilt stack first: the person is mid-move, and a tab list that shut
    // itself between two presses would make the shortcut useless.
    const stack = moved?.closest<HTMLDetailsElement>("details.tdi-document-stack");
    if (stack && !stack.open) stack.open = true;
    moved?.focus();

  });
}

function renderTdiDocumentStack(container: Element | null | undefined, tabs: TdiTab[], options: TdiStripOptions = {}): void {
  const host = tdiDocumentStackHost(container);
  if (!host) return;
  const visibleTabs = Array.isArray(tabs) ? tabs : [];
  const {
    activeId = "",
    labelFor = (tab: TdiTab) => tab.title || tr("untitled"),
    compactLabelFor = labelFor,
    sublabelFor = () => "",
    dirtyFor = () => false,
    closableFor = () => true,
    onOpen = () => {},
    onClose = () => {},
    onMove = null,
  } = options;
  const shouldHide = !visibleTabs.length;
  host.classList.toggle("is-hidden", shouldHide);
  if (shouldHide) {
    // Empty host: release any island and clear classic leftovers.
    window.AISystem6DeskIslandMounts?.release?.(host);
    host.replaceChildren();
    return;
  }

  // Document-level outside click / Escape dismissal stays classic (one listener
  // for every stack on the desk); the rows are the tdiDocumentStack island.
  if (visibleTabs.length > 1) ensureTdiDocumentStackDismissal();
  // The classic builder drew a fresh, closed <details> on every paint, so any
  // repaint (closing a document from the menu, a dirty mark, a rename) shut
  // the menu. The island keeps its element; shut it here so that stays true.
  // tdiReorderKey reopens it after a keyboard move, as it always did.
  const drawnStack = (host.querySelector("details.tdi-document-stack") as HTMLDetailsElement | null);
  if (drawnStack?.open) drawnStack.open = false;

  const items = visibleTabs.map((tab, index) => ({
    id: tab.id,
    label: String(labelFor(tab, index)),
    compactLabel: String(compactLabelFor(tab, index)),
    sublabel: String(sublabelFor(tab, index)),
    dirty: !!dirtyFor(tab),
    closable: !!closableFor(tab),
    active: tab.id === activeId,
  }));
  const byId = new Map(visibleTabs.map((tab) => [tab.id, tab]));
  paintDeskIsland("tdiDocumentStack", host, {
    items,
    documentsLabel: String(tr("documents")),
    closeLabel: String(tr("reader_close_tab")),
    host: {
      open: (id: string) => onOpen(byId.get(id)!),
      close: (id: string) => onClose(byId.get(id)!),
      move: typeof onMove === "function" ? onMove : undefined,
      reorderKey: (event: KeyboardEvent, id: string) => {
        const tab = byId.get(id);
        if (tab && typeof onMove === "function") tdiReorderKey(event, tab, visibleTabs, onMove);
      },
      markClose: (button: HTMLButtonElement, unavailable: boolean) => {
        if (typeof markGrayAffordance === "function") {
          markGrayAffordance(button, unavailable, "balloon_last_tab_keeps_open");
        } else {
          button.disabled = unavailable;
          button.classList.toggle("is-disabled", unavailable);
        }
      },
    },
  });
}

export function renderTdiTabStrip(container: HTMLElement | null, tabs: TdiTab[], options: TdiStripOptions = {}) {
  if (!container) return;
  const visibleTabs = Array.isArray(tabs) ? tabs : [];
  const {
    activeId = "",
    labelFor = (tab: TdiTab) => tab.title || tr("untitled"),
    sublabelFor = () => "",
    iconFor = () => "",
    dirtyFor = () => false,
    closableFor = () => true,
    hideWhenEmpty = true,
    // Tier 2: an optional section heading between clusters of rows -- e.g.
    // TeachText's Manuscript above its Section Drafts. groupFor returns a
    // group key per tab (falsy = no heading); the caller is responsible for
    // ordering tabs so rows sharing a key are already adjacent. groupLabelFor
    // turns that key into the heading's visible text.
    groupFor = null,
    groupLabelFor = (group) => group,
    onOpen = () => {},
    onClose = () => {},
    onMove = null,
  } = options;
  container.dataset.tabCount = String(visibleTabs.length);
  // A single tab needs no strip — hide it until there are at least two documents.
  container.classList.toggle("is-hidden", hideWhenEmpty && visibleTabs.length <= 1);
  container.classList.toggle("is-overflowing", visibleTabs.length > 4);
  container.classList.toggle("is-crowded", visibleTabs.length > 7);
  renderTdiDocumentStack(container, visibleTabs, options);
  // The rows are drawn by the tdiTabs Preact island (packages/desk-islands);
  // this builder keeps the model: which rows, in what order, what each says,
  // and what each gesture does.
  const rows: Array<{ kind: "heading"; key: string; label: string } | { kind: "tab"; id: string; active: boolean; dirty: boolean; html: string; closable: boolean; closeLabel: string }> = [];
  let lastGroup: unknown;
  visibleTabs.forEach((tab, index) => {
    if (typeof groupFor === "function") {
      const group = groupFor(tab, index);
      if (group && group !== lastGroup) rows.push({ kind: "heading", key: String(group), label: String(groupLabelFor(group, tab)) });
      lastGroup = group;
    }
    const label = labelFor(tab, index);
    const sublabel = sublabelFor(tab, index);
    const dirtyMark = dirtyFor(tab) ? "• " : "";
    const iconId = iconFor(tab, index);
    const icon = iconId ? renderSystemIcon(iconId, { size: "mini", className: "tdi-tab-icon" }) : "";
    rows.push({
      kind: "tab",
      id: tab.id,
      active: tab.id === activeId,
      dirty: !!dirtyFor(tab),
      html: html`${html.raw(icon)}<span class="tdi-tab-copy"><span>${html.raw(html`${dirtyMark}${label}`)}</span><small>${sublabel}</small></span>`,
      closable: !!closableFor(tab),
      closeLabel: String(tr("reader_close_tab")),
    });
  });
  const byId = new Map(visibleTabs.map((tab) => [tab.id, tab]));
  paintDeskIsland("tdiTabs", container, {
    rows,
    host: {
      open: (id: string) => onOpen(byId.get(id)!),
      close: (id: string) => onClose(byId.get(id)!),
      move: typeof onMove === "function" ? onMove : undefined,
      dragOut: (id: string, rail: Element) => beginTabDragOut(id, rail),
      dragOutEnd: (event: DragEvent) => endTabDragOut(event),
      reorderKey: (event: KeyboardEvent, id: string) => {
        const tab = byId.get(id);
        if (tab && typeof onMove === "function") tdiReorderKey(event, tab, visibleTabs, onMove);
      },
      markClose: (button: HTMLButtonElement, unavailable: boolean) => {
        if (typeof markGrayAffordance === "function") {
          markGrayAffordance(button, unavailable, "balloon_last_tab_keeps_open");
        } else {
          button.disabled = unavailable;
          button.classList.toggle("is-disabled", unavailable);
        }
      },
    },
  });
}

// The documented primitive. render() is the vertical rail (with the tier-2
// section-heading option); renderCompactStack() is the narrow-window
// projection of the same tab state. Reader, TeachText, DocMap, and Time
// Machine call the bare functions above directly (classic-script global
// scope); this object exists so the primitive can be found and named the way
// window.AISystem6WindowFrameBar and window.AISystem6FinderList are found and
// named, without a second implementation for any consumer to keep in sync.
window.AISystem6TdiRail = Object.freeze({
  render: renderTdiTabStrip,
  renderCompactStack: renderTdiDocumentStack,
});

// Drag-to-resize the vertical tab rail (TeachText / DocMap), mirroring Reader's
// split handle. Drives the per-shell --tdi-rail-width custom property; no inline
// layout styles. Idempotent — safe to call on every tab render.
export function setupTdiRailResize(shell: HTMLElement | null | undefined, options: { storageKey?: string } = {}): void {
  if (!shell || shell.dataset.railResizeReady === "true") return;
  const rail = shell.querySelector<HTMLElement>(":scope > .tdi-rail");
  const grabber = shell.querySelector<HTMLElement>(":scope > .tdi-grabber");
  if (!rail || !grabber) return;
  shell.dataset.railResizeReady = "true";
  const storageKey = options.storageKey || "";
  const minRail = 140;
  const minContent = 320;

  const clampRail = (px: number) => {
    const total = shell.getBoundingClientRect().width;
    const max = total > 0 ? Math.max(minRail, total - minContent) : Number.POSITIVE_INFINITY;
    return Math.round(Math.min(Math.max(px, minRail), max));
  };
  const applyRail = (px: number, save: boolean) => {
    const value = clampRail(px);
    shell.style.setProperty("--tdi-rail-width", `${value}px`);
    grabber.setAttribute("aria-valuenow", String(value));
    if (save && storageKey) {
      try { localStorage.setItem(storageKey, String(value)); } catch { /* storage full / blocked */ }
    }
  };

  if (storageKey) {
    const saved = parseInt(localStorage.getItem(storageKey) || "", 10);
    if (Number.isFinite(saved)) shell.style.setProperty("--tdi-rail-width", `${clampRail(saved)}px`);
  }

  const isVertical = () => getComputedStyle(shell).flexDirection === "row";

  grabber.addEventListener("pointerdown", (event: PointerEvent) => {
    if (!isVertical()) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = rail.getBoundingClientRect().width;
    grabber.setPointerCapture?.(event.pointerId);
    document.body.classList.add("is-resizing-tdi");
    const onMove = (moveEvent: PointerEvent) => applyRail(startWidth + moveEvent.clientX - startX, true);
    const finish = () => {
      document.body.classList.remove("is-resizing-tdi");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  });

  grabber.addEventListener("keydown", (event: KeyboardEvent) => {

    if (!isVertical()) return;
  const delta = ({ ArrowLeft: -16, ArrowRight: 16 } as Record<string, number>)[event.key] || 0;
    if (!delta) return;
    event.preventDefault();
    applyRail(rail.getBoundingClientRect().width + delta, true);
  });
}

export function normalizeFinderViewMode(mode: unknown): string {
  return typeof mode === "string" && (finderViewModeOrder as readonly string[]).includes(mode) ? mode : mode === "list" ? "name" : "icon";
}

export function isFinderListMode(mode: unknown): boolean {
  return mode === "name" || mode === "date" || mode === "size" || mode === "kind" || mode === "list";
}

function isFinderIconMode(mode: unknown): boolean {
  return ["small-icon", "icon"].includes(normalizeFinderViewMode(mode));
}

function finderViewControlMode(mode: unknown): "list" | "icon" {
  return isFinderListMode(mode) ? "list" : "icon";
}

export function getFinderViewModeLabelKey(mode: string): string {
  const labels = {
    "small-icon": "view_by_small_icon",
    icon: "view_by_icon",
    name: "view_by_name",
    date: "view_by_date",
    size: "view_by_size",
    kind: "view_by_kind",
    list: "view_by_name",
  };
    return (labels as Record<string, string>)[mode] || "view_by_icon";
}

export function getFinderItemName(item: FinderItem | null | undefined): string {
  return item?.name || item?.title || tr("untitled");
}

export function getFinderItemKindLabel(item: FinderItem | null | undefined): string {
  if (item?.kindLabel) return item.kindLabel;
  if (item?.kind) return item.kind;
  if (item?.type === "folder") return tr("folder_kind");
  if (item?.type === "text") return tr("kind_teachtext");
  if (item?.type === "chat") return tr("kind_chat");
  if (item?.type === "finder-root") return tr("folder_kind");
  return tr("file_kind");
}

export function getFinderItemModifiedAt(item: FinderItem | null | undefined): string {
  return item?.modifiedAt || item?.updatedAt || item?.createdAt || "";
}

function getFinderItemSizeValue(item: FinderItem | null | undefined): number {
  if (typeof item?.sizeValue === "number" && Number.isFinite(item.sizeValue)) return item.sizeValue;
  if (typeof item?.itemCount === "number" && Number.isFinite(item.itemCount)) return item.itemCount;
  if (typeof item?.body === "string") return byteLen(item.body);
  if (Array.isArray(item?.messages)) return JSON.stringify(item.messages).length;
  return 0;
}

export function getFinderItemSizeLabel(item: FinderItem | null | undefined): string {
  if (item?.sizeLabel) return item.sizeLabel;
  if (item?.type === "folder" || item?.type === "finder-root") return tr("items_count", getFinderItemSizeValue(item));
  return tr("bytes_count", getFinderItemSizeValue(item));
}

// Sizes are UTF-8 bytes, the unit the window header's "K in disk" already counts.
export function byteLen(text: string | null | undefined): number {
  return new Blob([text || ""]).size;
}

// A file name that has to be cut is cut in the middle, so the tail (the
// version, the extension) stays: <i> is the head that gives way, <b> the tail.
export function nameCell(item: FinderItem): string {
  const n = getFinderItemName(item);
  return item.type?.[0] === "f" || n.length < 20 ? escapeHtml(n) : `<bdi>${escapeHtml(n.slice(0, -6))}</bdi><bdi>${escapeHtml(n.slice(-6))}</bdi>`;
}

function compareFinderItemsByMode(a: FinderItem, b: FinderItem, mode: unknown): number {
  const normalized = normalizeFinderViewMode(mode);
  if (normalized === "date") {
  const diff = Number(new Date(getFinderItemModifiedAt(b) || 0)) - Number(new Date(getFinderItemModifiedAt(a) || 0));
    if (diff) return diff;
  } else if (normalized === "size") {
    const diff = getFinderItemSizeValue(b) - getFinderItemSizeValue(a);
    if (diff) return diff;
  } else if (normalized === "kind") {
    const kindCompare = getFinderItemKindLabel(a).localeCompare(getFinderItemKindLabel(b), currentLanguage);
    if (kindCompare) return kindCompare;
  } else if (normalized === "small-icon" || normalized === "icon") {
    return 0;
  }
  return getFinderItemName(a).localeCompare(getFinderItemName(b), currentLanguage, { numeric: true });
}

export function sortFinderItemsForView<T extends FinderItem>(items: T[], mode: unknown, reversed: boolean = false): T[] {
  const normalized = normalizeFinderViewMode(mode);
  if (normalized === "small-icon" || normalized === "icon") return items;
  const sorted = [...items].sort((a, b) => compareFinderItemsByMode(a, b, normalized));
  return reversed ? sorted.reverse() : sorted;
}

// Which column a list mode sorts by: name 0, kind 1, size 2, date 3; icon
// modes sort by nothing.
function finderSortedColumn(mode: unknown): number {
  const normalized = normalizeFinderViewMode(mode);
  if (!isFinderListMode(normalized)) return -1;
  return ({ name: 0, kind: 1, size: 2, date: 3 } as Record<string, number>)[normalized] ?? 0;
}

// The direction the sorted column reads in. compareFinderItemsByMode sorts
// name and kind ascending, size and date descending; reversal flips that.
function finderSortDirection(mode: unknown, reversed: boolean): "ascending" | "descending" {
  const descending = ["size", "date"].includes(normalizeFinderViewMode(mode));
  const isDescending = reversed ? !descending : descending;
  return isDescending ? "descending" : "ascending";
}

const finderSortReversedStorageKey = "ai-system-6-finder-sort-reversed";

function readFinderSortReversedStore(): Record<string, unknown> {
  try {
  const parsed: unknown = JSON.parse(String(localStorage.getItem(finderSortReversedStorageKey) || "null"));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

export function finderSortReversed(windowName: string): boolean {
  return readFinderSortReversedStore()[windowName] === true;
}

export function toggleFinderSortReversed(windowName: string): void {
  try {
    const store = readFinderSortReversedStore();
    store[windowName] = !(store[windowName] === true);
    localStorage.setItem(finderSortReversedStorageKey, JSON.stringify(store));
  } catch {
    // A desk without storage keeps the current sort order.
  }
}

// One header for every Finder window's list view, so the sorted column and the
// reversal button stay in step.
export function renderFinderListHeader(windowName: string, mode: string, { interactive = true, onChange = null }: { interactive?: boolean; onChange?: (() => void) | null; } = {}) {
  const reversed = finderSortReversed(windowName);
  const direction = finderSortDirection(mode, reversed);
  const column = finderSortedColumn(mode);
  const header = document.createElement("div");
  header.className = "finder-list-header";
  header.innerHTML = [tr("file_name"), tr("kind"), tr("size"), tr("modified")]
    .map((label, index) => `<span${index === column ? ` aria-sort="${direction}"` : ""}>${escapeHtml(label)}</span>`)
    .join("");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "finder-sort-direction";
  button.dataset.direction = direction;
  button.setAttribute("aria-pressed", String(reversed));
  button.setAttribute("aria-label", tr("finder_sort_reverse"));
  button.title = tr("finder_sort_reverse");
  if (interactive) {
    button.addEventListener("click", (event: MouseEvent) => {
      event.stopPropagation();
      toggleFinderSortReversed(windowName);
      saveFinderWindowState(windowName);
  onChange?.();
    });
  } else {
    button.tabIndex = -1;
    button.setAttribute("aria-hidden", "true");
  }
  header.append(button);
  return header;
}

export function setFinderViewClasses(grid: HTMLElement, mode: unknown): void {
  const normalized = normalizeFinderViewMode(mode);
  grid.classList.toggle("finder-list", isFinderListMode(normalized));
  grid.classList.toggle("finder-grid", isFinderIconMode(normalized));
  grid.classList.toggle("finder-small-icons", normalized === "small-icon");
  if (isFinderListMode(normalized)) grid.dataset.sortedColumn = String(finderSortedColumn(normalized));
  else delete grid.dataset.sortedColumn;
}

export function updateFinderViewButtons(win: Element | null | undefined, mode: unknown): void {
  const controlMode = finderViewControlMode(mode);
  win?.querySelectorAll<HTMLElement>(".view-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.view === controlMode);
  });
}

export function isDefaultFolderName(name: string | null | undefined): boolean {
  return ["General", "通用"].includes((name || "").trim());
}

function displayFolderName(name: string): string;
function displayFolderName(name?: string): string | undefined;
function displayFolderName(name?: string): string | undefined {
  return isDefaultFolderName(name) ? tr("default_folder") : name;
}

function preferredFolderName(): string {
  const folder = getSelectedFolder() || getProjectFolders()[0];
  return folder ? displayFolderName(folder.name) : tr("default_folder");
}

export function getSelectedFolder(): FolderRecord | null {
  if (selectedFolderId === "all") return null;
  return getProjectFolders().find((folder) => folder.id === selectedFolderId) || null;
}

export function getFolderPath(folderId: string | null | undefined, projectId: string | null = activeProjectId): string[] {
  const folders: FolderRecord[] = chatFolders.filter((folder: FolderRecord) => folder.projectId === projectId);
  const byId = new Map<unknown, FolderRecord>(folders.map((folder) => [folder.id, folder]));
  const path: string[] = [];
  let folder: FolderRecord | null | undefined = byId.get(folderId);
  const seen = new Set();

  while (folder && !seen.has(folder.id)) {
    seen.add(folder.id);
    path.unshift(displayFolderName(folder.name));
    folder = folder.parentId ? byId.get(folder.parentId) : null;
  }

  return path;
}

export function nextAvailableFolderName(baseName: string | null | undefined, parentId: string | null = null, projectId: string | null = activeProjectId): string {
  const base = (baseName || tr("new_folder")).trim() || tr("new_folder");
  const canonicalBase = isDefaultFolderName(base) ? "General" : base;
  const siblings: string[] = chatFolders
    .filter((folder: FolderRecord) => folder.projectId === projectId && (folder.parentId || null) === (parentId || null))
    .map((folder: FolderRecord) => displayFolderName(folder.name).trim().toLowerCase());

  const displayBase = displayFolderName(canonicalBase);
  if (!siblings.includes(displayBase.toLowerCase())) return canonicalBase;

  let index = 2;
  while (siblings.includes(`${displayBase} ${index}`.toLowerCase())) {
    index += 1;
  }
  return `${displayBase} ${index}`;
}

export function createFinderFolder(name: string = tr("new_folder"), parentId: string | null | undefined = selectedFolderId === "all" ? null : selectedFolderId): FolderRecord {
  ensureActiveProject();
  const normalizedParentId = parentId && getProjectFolders().some((folder) => folder.id === parentId) ? parentId : null;
  const folderName = nextAvailableFolderName(name, normalizedParentId);
  const now = new Date().toISOString();
  const folder: FolderRecord = {
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    name: isDefaultFolderName(folderName) ? "General" : folderName,
    parentId: normalizedParentId,
    createdAt: now,
    updatedAt: now,
  };
  chatFolders.push(folder);
  return folder;
}

export async function getStoredProjectReferences(projectId: string): Promise<ProjectReference[]> {
  const references = (await window.AISystem6StoragePort.referencesForProject(projectId)) as ProjectReference[];
  const normalized = references.map((reference) => normalizeProjectReferenceForStorage(reference));
  const needsMigration = normalized.filter((item, index) => item !== references[index]);
  if (needsMigration.length) {
    await Promise.all(needsMigration.map((item) => putStoredProjectReference(item)));
  }
  return normalized;
}

export async function putStoredProjectReference(reference: ProjectReference): Promise<void> {
  await window.AISystem6StoragePort.put(
    referenceStoreName,
    normalizeProjectReferenceForStorage(reference)
  );
}

export function normalizeProjectReferenceForStorage(reference: ProjectReference): ProjectReference {
  if (!reference || typeof reference !== "object") return reference;
  if (reference.embeddingModel !== "deepseek-embed") return reference;
  return {
    ...reference,
    embeddingModel: "local-embedding",
  };
}

export async function deleteStoredProjectReference(referenceId: string): Promise<void> {
  await window.AISystem6StoragePort.delete(referenceStoreName, referenceId);
}

// ----- the Basin's line-network plans (transitPlans, new schema) ------------
//
// A plan is written by Rootline when the planner saves one, and read by
// Bonsai City when the mayor lays it. A city with no id yet (nothing saved)
// has plans whose `cityId` is null; IndexedDB will not index a null key, so
// those are read through the store itself rather than the index.

async function listStoredTransitPlans(cityId: unknown): Promise<TransitPlanRecord[]> {
  const key = typeof cityId === "string" && cityId ? cityId : null;
  const records = (key
    ? await window.AISystem6StoragePort.transitPlansForCity(key)
    : await window.AISystem6StoragePort.getAll(transitPlansStoreName)) as Array<TransitPlanRecord | null | undefined>;
  return (records || []).filter((record): record is TransitPlanRecord => Boolean(record && (key ? record.cityId === key : !record.cityId)));
}

async function putStoredTransitPlan(record: TransitPlanRecord | null | undefined): Promise<TransitPlanRecord> {
  if (!record || typeof record.id !== "string" || !record.id) throw new Error("transit-plan-required-id");
  await window.AISystem6StoragePort.put(transitPlansStoreName, record);
  return record;
}

async function deleteStoredTransitPlan(id: string): Promise<void> {
  await window.AISystem6StoragePort.delete(transitPlansStoreName, id);
}

export async function hashText(text: string | undefined): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeOutlineSections(sections: readonly unknown[] | null | undefined): string[] {
  const normalized = (sections || [])
    .map((section) => String(section || "").replace(/\s+/g, " ").trim())
    .filter(Boolean);

  return normalized.length ? normalized : [defaultOutlineSection];
}

function plainOutlineBlocks(value: unknown): string[] {
  const raw = String(value || "").replace(/\r\n?/g, "\n").trim();
  if (!raw) return [];
  const blocks = raw.split(/\n\s*\n+/).map((block) => block.trim()).filter(Boolean);
  return blocks.length ? blocks : [raw];
}

function plainOutlineBlockTitle(block: unknown, index: number = 0): string {
  const line = String(block || "")
    .split("\n")
    .map((part) => part
      .replace(/^[-*+]\s+/, "")
      .replace(/^\d+[.)、]\s*/, "")
      .replace(/^#{1,6}\s+/, "")
      .replace(/\s+/g, " ")
      .trim())
    .find(Boolean);
  if (!line) return index === 0 ? defaultOutlineSection : `${defaultOutlineSection} ${index + 1}`;
  return line.length > 48 ? `${line.slice(0, 48).trim()}...` : line;
}

export function extractOutlineSections(value: unknown): string[] {
  if (Array.isArray(value)) {
    return normalizeOutlineSections(value);
  }

  const raw = String(value || "").trim();
  if (!raw) return [defaultOutlineSection];

  const markdownSections = parseMarkdownDocument(raw).outlineItems;
  if (markdownSections.length) return normalizeOutlineSections(markdownSections);

  return normalizeOutlineSections(plainOutlineBlocks(raw).map((block, index) => plainOutlineBlockTitle(block, index)));
}

export function serializeOutlineSections(sections: readonly unknown[] | null | undefined): string {
  return normalizeOutlineSections(sections)
    .map((section) => `## ${section}`)
    .join("\n");
}

function normalizeHkrrIntent(value: unknown): string {
  const raw = String(value || "").replace(/\s*\+\s*/g, " + ").replace(/\s+/g, " ").trim();
  const aliases = new Map([
    ["h", "H"],
    ["k", "K"],
    ["r", "R"],
    ["rhythm", "Rhythm"],
    ["h + r", "H + R"],
    ["k + r", "K + R"],
    ["h + rhythm", "H + Rhythm"],
    ["k + rhythm", "K + Rhythm"],
    ["r + rhythm", "R + Rhythm"],
  ]);
  return aliases.get(raw.toLowerCase()) || "";
}

function parseOutlineHkrrMetadata(body: unknown = ""): { intent: string; note: string } {
  const text = String(body || "");
  const intent = normalizeHkrrIntent((text.match(/^\s*HKRR\s+intent\s*[:：]\s*(.+)$/im) || [])[1]);
  const note = ((text.match(/^\s*(?:说明|Note)\s*[:：]\s*(.+)$/im) || [])[1] || "").trim();
  return { intent, note };
}

function stripOutlineHkrrMetadata(body: unknown = ""): string {
  return String(body || "")
    .split(/\r?\n/)
    .filter((line) => !/^\s*(?:HKRR\s+intent|说明|Note)\s*[:：]/i.test(line))
    .join("\n")
    .trim();
}

export function outlineHkrrMetadataMarkdown(intent: string = "", note: string = ""): string {
  const lines: string[] = [];
  if (intent) lines.push(`HKRR intent: ${intent}`);
  if (note) lines.push(`说明：${note}`);
  return lines.join("\n");
}

export function normalizeOutlineDraftBlocks(blocks: readonly (OutlineDraftBlockInput | null | undefined)[] | null | undefined): OutlineDraftBlock[] {
  const normalized = (blocks || []).map((block, index): OutlineDraftBlock | null => {
    const title = String(block?.title || "").replace(/\s+/g, " ").trim();
    if (!title) return null;
    const body = String(block?.body || "").trim();
    const metadata = parseOutlineHkrrMetadata(body);

    return {
      title,
      // The section's own name for itself, carried in its heading. Empty only
      // until the text next becomes sections.
      id: String(block?.id || ""),
      body: stripOutlineHkrrMetadata(body),
      // Normalizing must be idempotent. The first pass lifts the intent out of
      // the prose and strips the line; a second pass over that result finds a
      // body with no metadata left in it, and used to answer "no intent" --
      // which is how a section's HKRR intent was wiped on every sync.
      hkrrIntent: metadata.intent || normalizeHkrrIntent(block?.hkrrIntent) || "",
      hkrrNote: metadata.note || String(block?.hkrrNote || "").trim(),
      sourceMarkdown: String(block?.source || block?.sourceMarkdown || "").trim(),
      sourceOutlineIndex: Number.isFinite(Number(block?.index)) ? Number(block?.index) : index,
    };
  }).filter((block): block is OutlineDraftBlock => Boolean(block));

  return normalized.length
    ? normalized
    : [{ title: defaultOutlineSection, id: "", body: "", sourceMarkdown: "", sourceOutlineIndex: 0 }];
}

function outlineDraftBlocksFromSections(sections: readonly unknown[]): OutlineDraftBlock[] {
  return normalizeOutlineSections(sections).map((section, index) => ({
    title: stripMarkdownSectionId(section),
    id: markdownSectionId(section),
    body: "",
    sourceMarkdown: `## ${section}`,
    sourceOutlineIndex: index,
  }));
}

function plainOutlineDraftBlocks(value: unknown): OutlineDraftBlock[] {
  return plainOutlineBlocks(value).map((block, index) => {
    const title = plainOutlineBlockTitle(block, index);
    return {
      title,
      body: block,
      sourceMarkdown: `## ${title}\n\n${block}`,
      sourceOutlineIndex: index,
    };
  });
}

function replacePlainOutlineBlock(value: unknown, index: unknown = 0, nextBody: unknown = ""): string {
  const blocks = plainOutlineBlocks(value);
  if (!blocks.length) return String(nextBody || "").trim();

  const targetIndex = Math.max(0, Math.min(blocks.length - 1, Number(index) || 0));
  blocks[targetIndex] = String(nextBody || "").trim();
  return blocks.filter(Boolean).join("\n\n");
}

export function replaceOutlineDraftBlockBody(markdown: unknown, index: number = 0, nextBody: unknown = ""): string {
  const raw = String(markdown || "").trim();
  if (!raw) return String(nextBody || "").trim();

  const levelTwoBlocks = markdownDocumentSectionBlocks(raw, 2);
  if (levelTwoBlocks.length) return replaceMarkdownDocumentSectionBody(raw, 2, index, nextBody);

  const levelOneBlocks = markdownDocumentSectionBlocks(raw, 1);
  if (levelOneBlocks.length) return replaceMarkdownDocumentSectionBody(raw, 1, index, nextBody);

  const levelThreeBlocks = markdownDocumentSectionBlocks(raw, 3);
  if (levelThreeBlocks.length) return replaceMarkdownDocumentSectionBody(raw, 3, index, nextBody);

  return replacePlainOutlineBlock(raw, index, nextBody);
}

export function extractOutlineDraftBlocks(value: unknown): OutlineDraftBlock[] {
  if (Array.isArray(value)) return outlineDraftBlocksFromSections(value);

  const raw = String(value || "").trim();
  if (!raw) return outlineDraftBlocksFromSections([defaultOutlineSection]);

  const levelTwoBlocks = markdownDocumentSectionBlocks(raw, 2);
  if (levelTwoBlocks.length) return normalizeOutlineDraftBlocks(levelTwoBlocks);

  const levelOneBlocks = markdownDocumentSectionBlocks(raw, 1);
  if (levelOneBlocks.length) return normalizeOutlineDraftBlocks(levelOneBlocks);

  const levelThreeBlocks = markdownDocumentSectionBlocks(raw, 3);
  if (levelThreeBlocks.length) return normalizeOutlineDraftBlocks(levelThreeBlocks);

  return normalizeOutlineDraftBlocks(plainOutlineDraftBlocks(raw));
}

const writingSurfaceOrder = ["questionSheet", "outline", "sectionDrafts", "teachText", "claimCheck", "projectCd"];

function createWritingSurfaceState(): Record<string, WritingSurface> {
  return {
    questionSheet: { type: "questionSheet", upstream: [], downstream: ["outline"], compactTeachText: true },
    outline: { type: "outline", upstream: ["questionSheet"], downstream: ["sectionDrafts"], compactTeachText: true },
    sectionDrafts: { type: "sectionDrafts", upstream: ["outline"], downstream: ["teachText"], compactTeachText: true },
    teachText: { type: "teachText", upstream: ["questionSheet", "outline", "sectionDrafts"], downstream: ["claimCheck", "projectCd"], compactTeachText: false },
    claimCheck: { type: "claimCheck", upstream: ["teachText"], downstream: ["projectCd"], compactTeachText: false },
    projectCd: { type: "projectCd", upstream: ["teachText", "claimCheck"], downstream: [], compactTeachText: false },
  };
}

function normalizeWritingSurfaceState(project: DiskProject | null | undefined): Record<string, WritingSurface> {
  if (!project) return createWritingSurfaceState();

  const defaults = createWritingSurfaceState();
  const existing = project.writingSurfaces || {};
  project.writingSurfaces = writingSurfaceOrder.reduce((surfaces: Record<string, WritingSurface>, key) => {
    surfaces[key] = {
      ...defaults[key],
      ...(existing[key] || {}),
      type: key,
    };
    return surfaces;
  }, {});
  return project.writingSurfaces;
}

function setProjectOutlineMarkdown(project: unknown, markdown: unknown): string[] {
  if (!isRecordObject(project)) return [defaultOutlineSection];

  const outline = String(markdown || "").trim();
  const sections = extractOutlineSections(outline);
  project.outline = outline;
  project.outlineSections = sections;
  return sections;
}

export function getProjectOutlineSections(project: Partial<DiskProject> | null | undefined): string[] {
  if (!project) return [defaultOutlineSection];

  const sections = project.outline !== undefined
    ? extractOutlineSections(project.outline)
    : normalizeOutlineSections(project.outlineSections);

  project.outlineSections = sections;
  if (project.outline === undefined) project.outline = serializeOutlineSections(sections);
  return sections;
}

export function getProjectOutlineDraftBlocks(project: DiskProject | null | undefined): OutlineDraftBlock[] {
  if (!project) return outlineDraftBlocksFromSections([defaultOutlineSection]);
  return extractOutlineDraftBlocks(project.outline !== undefined ? project.outline : project.outlineSections);
}

export function createProjectRecord(name: string | null | undefined): DiskProject {
  const now = new Date().toISOString();
  const outlineSections = [defaultOutlineSection];
  return {
    id: crypto.randomUUID(),
    name: (name || getDefaultProjectName()).trim() || getDefaultProjectName(),
    createdAt: now,
    updatedAt: now,
    archived: false,
    questionSheet: "",
    outline: serializeOutlineSections(outlineSections),
    outlineSections,
    drafts: [],
    writingSurfaces: createWritingSurfaceState(),
    documentTabs: [],
    activeDocumentTabIds: { reader: null, teachText: null, docMap: null, timeMachine: null },
    dictionaryTerms: [],
    // Review Desk's comment threads (app/core/review-comments.js). They live on
    // the record, so a backup, a restore and Recovery carry them with it.
    reviewComments: [],
    flowState: {
      topic: false,
      research: false,
      outline: false,
      drafting: false,
      check: false,
    },
    sourceRegistry: { allocations: {}, nextN: 1 },
  };
}

function normalizeProjectDiskName(project: DiskProject | null | undefined): boolean {
  if (!project) return false;
  const name = String(project.name || "").trim();
  if (!name) {
    project.name = getDefaultProjectName();
    project.updatedAt = project.updatedAt || new Date().toISOString();
    return true;
  }
  return false;
}

export function getActiveProject(): DiskProject | null {
  if (!isProjectMounted) return null;
  return projects.find((project: DiskProject) => project.id === activeProjectId) || projects[0] || null;
}

export function getSelectedProject(): DiskProject | null {
  return projects.find((project: DiskProject) => project.id === selectedProjectId)
    || projects.find((project: DiskProject) => project.id === activeProjectId)

    || projects[0]
    || null;
}

export function ensureActiveProject() {
  let changed = false;
  if (!projects.length) {
    projects.push(createProjectRecord(getDefaultProjectName()));
    assignIsProjectMounted( true);
    changed = true;
  }

  if (startupProjectId && !projects.some((project: DiskProject) => project.id === startupProjectId)) {
    assignStartupProjectId( null);
    assignStartupProjectPinned( false);
    changed = true;
  }

  // A pin the writer chose is authoritative: the desk boots to it, exactly as
  // the Startup Project Hard Disk always meant. A pin nobody chose is only the
  // desk's own default, and following it meant a writer who started a second
  // project came back to the first one after every reload - their work was on
  // the desk, just not in front of them. So an unchosen pin follows the project
  // being worked in, and an explicit "set as Startup Project Hard Disk" keeps
  // the old behaviour.
  if (!startupProjectPinned && activeProjectId
    && activeProjectId !== startupProjectId
    && projects.some((project: DiskProject) => project.id === activeProjectId)) {
    assignStartupProjectId( activeProjectId);
    changed = true;
  }

  if (!startupProjectId) {
    assignStartupProjectId( projects[0]?.id || "");
    changed = true;
  }

  if (!projects.some((project: DiskProject) => project.id === activeProjectId)) {
  assignActiveProjectId( startupProjectId || projects[0]?.id || "");
  }

  if (!selectedProjectId || !projects.some((project: DiskProject) => project.id === selectedProjectId)) {
    assignSelectedProjectId( activeProjectId);
  }

  const attachmentsByProjectId = new Map<string, unknown[]>();
  chatFiles.forEach((file: FileRecord) => {
    if (file?.type !== "text" || !Array.isArray(file.imageAttachments) || !file.imageAttachments.length) return;
    const projectId = file.projectId || activeProjectId || startupProjectId;
    if (!projectId) return;
    if (!attachmentsByProjectId.has(projectId)) attachmentsByProjectId.set(projectId, []);
    attachmentsByProjectId.get(projectId)?.push(...normalizeImageAttachments(file.imageAttachments));
  });

  // Migration: Ensure all projects have pipeline fields
  projects.forEach((project: DiskProject) => {
    changed = normalizeProjectDiskName(project) || changed;
    if (project.archived === undefined) project.archived = false;
    if (project.questionSheet === undefined) project.questionSheet = "";
    if (project.outline === undefined) project.outline = serializeOutlineSections([defaultOutlineSection]);
    getProjectOutlineSections(project);
    if (project.drafts === undefined) project.drafts = [];
    normalizeWritingSurfaceState(project);
    if (project.docMapCache !== undefined) {
      delete project.docMapCache;
      changed = true;
    }
    ensureProjectDocumentTabs(project);
    if (!Array.isArray(project.dictionaryTerms)) project.dictionaryTerms = [];
    if (project.flowState === undefined) project.flowState = { topic: false, research: false, outline: false, drafting: false, check: false };
    const mergedAttachments = [
      ...normalizeImageAttachments(project.imageAttachments),
      ...(attachmentsByProjectId.get(project.id) || []),
    ];
    const byId = new Map<unknown, unknown>();
    mergedAttachments.forEach((attachment) => {
      if (attachment && typeof attachment === "object" && "id" in attachment && !byId.has(attachment.id)) {
        byId.set(attachment.id, attachment);
      }
    });
    const normalizedAttachments = [...byId.values()].slice(0, teachTextImageAttachmentLimit);
    if (!Array.isArray(project.imageAttachments) || project.imageAttachments.length !== normalizedAttachments.length) {
      changed = true;
    }
    project.imageAttachments = normalizedAttachments;
    // DB v5: pictures live in the imageAttachments store, not inside the
    // project record. Idempotent, so a restored backup cannot duplicate one.
    if (migrateLegacyProjectImageAttachments(project)) changed = true;
  });
  chatFolders.forEach((folder: FolderRecord) => {
    if (folder.parentId === undefined) folder.parentId = null;
  });
  chatFiles.forEach((file: FileRecord) => {
    if (file?.artifactKind !== "project-memory") return;
    if (!file.memoryStatus) {
      file.memoryStatus = "active";
      changed = true;
    }
    if (!Array.isArray(file.sourceMessageIds)) {
      file.sourceMessageIds = [];
      changed = true;
    }
    if (file.sourceChatId === undefined) {
      file.sourceChatId = "";
      changed = true;
    }
  });
  return changed;
}

// DeskRecord is in the union so a shared record (index signature, no declared projectId) passes the weak-type check.
export function isInActiveProject(item: DeskRecord | { projectId?: unknown } | null | undefined): boolean {
  return isProjectMounted && item?.projectId === activeProjectId;
}

export function getProjectFolders(): FolderRecord[] {
  return chatFolders.filter(isInActiveProject);
}

export function getProjectFiles(): FileRecord[] {
  return chatFiles.filter(isInActiveProject);
}

export function getProjectScraps(): ScrapRecord[] {
  return scraps.filter(isInActiveProject);
}

export function getProjectTrashItems(): TrashEntry[] {
  return trashItems.filter(isInActiveProject);
}

function getProjectReferenceChunks(): RagChunk[] {
  if (!isProjectMounted || !activeProjectId) return [];
  return projectReferences
    .filter((reference: ProjectReference) => reference.projectId === activeProjectId)
    .filter((reference: ProjectReference) => reference.enabled !== false)
    .flatMap((reference: ProjectReference) =>
      (reference.chunks || []).map((chunk, index) => ({
        ...chunk,
        projectId: reference.projectId,
        referenceId: reference.id,
        source: reference.name,
        referenceName: reference.name,
        referenceChunkIndex: index + 1,
        fromProjectReference: true,
      }))
    );
}

export function getMountedTextDiskChunks(): RagChunk[] {
  if (!isProjectMounted || mountedTextDisk.projectId !== activeProjectId) return [];
  return ragChunks.filter((chunk: RagChunk) => chunk.projectId === activeProjectId && !chunk.fromProjectReference);
}

export function hasMountedFileDiskContext() {
  return getMountedTextDiskChunks().length > 0;
}

export function getProjectCdItems(projectId = activeProjectId): ProjectCdItem[] {
  if (!isProjectMounted || !projectId) return [];
  return projectCdItems.filter((item) => item.projectId === projectId);
}

export function syncWritingToolsShadeToggle() {
  if (!writingToolsPanelEl) return;
  const expanded = !writingToolsPanelEl.classList.contains("is-shaded");
  writingToolsPanelEl.setAttribute("aria-expanded", String(expanded));
  if (writingToolsShadeToggleEl) {
    writingToolsShadeToggleEl.setAttribute("aria-expanded", String(expanded));
    writingToolsShadeToggleEl.setAttribute("aria-label", tr(expanded ? "collapse_tools" : "expand_tools"));
  }
}

export function toggleWritingToolsShade() {
  if (!writingToolsPanelEl) return;
  writingToolsPanelEl.classList.toggle("is-shaded");
  syncWritingToolsShadeToggle();
  window.AISystem6WorkingSession.scheduleWorkingSessionSave();
}

// Closing the Writing Flow is a second verb beside its WindowShade (owner,
// 2026-09-25). Shade leaves the title bar where it stood; close puts the whole
// palette away, the way a NeXTSTEP panel's or a Mac OS 9 utility window's close
// box does. Only the eras that draw a close box can close it, but the state
// outlives a change of appearance, so the way back is a command in every era:
// this Apple menu row, or Tools > Writing Flow... under NeXTSTEP. The state
// travels in the working session like the shade.
export function syncWritingFlowClosed() {
  const closed = Boolean(writingToolsPanelEl?.classList.contains("is-closed"));
  document.querySelector('[data-action="show-writing-flow"]')?.classList.toggle("is-hidden", !closed);
}

export function setWritingFlowClosed(closed: boolean): void {
  if (!writingToolsPanelEl) return;
    if (closed && writingToolsPanelEl.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  writingToolsPanelEl.classList.toggle("is-closed", Boolean(closed));
  syncWritingFlowClosed();
  window.AISystem6WorkingSession.scheduleWorkingSessionSave();
}

function setComposeToolsMenu(open: boolean): void {
  if (!composeToolsMenuEl || !composeToolsToggleButton) return;
  composeToolsMenuEl.classList.toggle("is-hidden", !open);
  composeToolsToggleButton.setAttribute("aria-expanded", String(open));
}

export function closeComposeToolsMenu() {
  setComposeToolsMenu(false);
}

export function toggleComposeToolsMenu() {
  const isOpen = composeToolsMenuEl && !composeToolsMenuEl.classList.contains("is-hidden");
  setComposeToolsMenu(!isOpen);
  if (!isOpen) {
    requestAnimationFrame(() => {
  composeToolsMenuEl?.querySelector<HTMLButtonElement>('button[role="menuitem"]:not(.is-hidden):not([hidden]):not(:disabled)')?.focus();
    });
  }
}

export function removeProjectReferenceChunks() {
  for (let index = ragChunks.length - 1; index >= 0; index -= 1) {
    if (ragChunks[index]!.fromProjectReference) { // index runs over 0..length-1
      ragChunks.splice(index, 1);
    }
  }
}

export function mountProjectReferenceChunks() {
  removeProjectReferenceChunks();
  ragChunks.push(...getProjectReferenceChunks());
}

export function assignProjectScope(projectId: string | null): void {
  chatFolders.forEach((folder: FolderRecord) => {
    if (!folder.projectId) folder.projectId = projectId;
  });
  chatFiles.forEach((file: FileRecord) => {
    if (!file.projectId) file.projectId = projectId;
  });
  scraps.forEach((scrap: DeskRecord) => {
    if (!scrap.projectId) scrap.projectId = projectId;
  });
  trashItems.forEach((item: TrashEntry) => {
    if (!item.projectId) item.projectId = projectId;
    if (item.originalData && !item.originalData.projectId) {
      item.originalData.projectId = item.projectId;
    }
  });
  projectCdItems.forEach((item: DeskRecord) => {
    if (!item.projectId) item.projectId = projectId;
  });
}

export function renderProjectSwitcher(targetPopover: HTMLElement | null = projectSwitcherPopoverEl): void {
  if (!targetPopover) return;

  const activeProject = getActiveProject();
  const activeLabel = activeProject ? projectDisplayName(activeProject) : tr("no_project_mounted");
  if (targetPopover === projectSwitcherPopoverEl && projectSwitcherButton && projectSwitcherLabelEl) {
    paintDeskIsland("statusCell", projectSwitcherLabelEl, { text: String(activeLabel) });
    projectSwitcherButton.title = projectSwitcherStartupPickMode
      ? tr("set_startup")
      : (activeProject ? tr("mounted_project", activeLabel) : tr("no_project_mounted"));
    projectSwitcherButton.setAttribute("aria-label", tr("project_switcher_aria"));
    projectSwitcherButton.classList.toggle("is-unmounted", !activeProject);
    projectSwitcherButton.classList.toggle("is-startup-pick", projectSwitcherStartupPickMode);
  }
  targetPopover.replaceChildren();

  if (projectSwitcherStartupPickMode) {
    const heading = document.createElement("div");
    heading.className = "project-switcher-heading";
    heading.textContent = tr("choose_startup_disk");
    targetPopover.append(heading);
  }

  if (!projects.length) {
    const empty = document.createElement("button");
    empty.type = "button";
    empty.disabled = true;
    empty.className = "project-switcher-empty";
    empty.textContent = tr("project_switcher_empty");
    targetPopover.append(empty);
  } else {
    projects.forEach((project: DiskProject) => {
      const isCurrent = isProjectMounted && project.id === activeProjectId;
      const fileCount = chatFiles.filter((file: FileRecord) => file.projectId === project.id).length;
      const scrapCount = scraps.filter((scrap: DeskRecord) => scrap.projectId === project.id).length;
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.switchProject = project.id;
      button.draggable = true;
      button.dataset.dragType = "project";
      button.dataset.id = project.id;
      button.className = `project-switcher-item${isCurrent ? " is-current" : ""}${project.archived ? " is-archived" : ""}`;
      if (isCurrent) button.setAttribute("aria-current", "true");

      const mark = document.createElement("span");
      mark.className = "project-switcher-mark";
      mark.textContent = projectSwitcherStartupPickMode
        ? (project.id === startupProjectId ? "✓" : "")
        : (isCurrent ? "✓" : "");

      const copy = document.createElement("span");
      copy.className = "project-switcher-copy";
      const name = document.createElement("b");
      name.textContent = projectDisplayName(project);
      const meta = document.createElement("small");
      meta.textContent = [
        tr("project_switcher_counts", fileCount, scrapCount),
        isCurrent ? tr("project_switcher_current") : "",
        project.id === startupProjectId ? tr("project_switcher_startup") : "",
        project.archived ? tr("archived") : "",
      ].filter(Boolean).join(" · ");
      copy.append(name, meta);

      button.append(mark, copy);
      targetPopover.append(button);
    });
  }

  const divider = document.createElement("hr");
  targetPopover.append(divider);

  const newProject = document.createElement("button");
  newProject.type = "button";
  newProject.dataset.action = "new-project-disk";
  newProject.textContent = tr("new_project_disk");

  const openProjects = document.createElement("button");
  openProjects.type = "button";
  openProjects.dataset.action = "open-project-disks";
  openProjects.textContent = tr("open_project_disks");

  targetPopover.append(newProject, openProjects);
}

var projectSwitcherStartupPickMode = false;

export function openProjectSwitcherForStartup() {
  projectSwitcherStartupPickMode = true;
  renderProjectSwitcher();
  closeMenus();
  const menu = projectSwitcherButton?.closest(".menu");
  if (!menu) return;
  menu.classList.add("is-open");
  if (typeof positionOpenMenu === "function") positionOpenMenu(menu);
  setStatus(tr("choose_startup_disk"));
}

export function handleProjectSwitcherChoice(projectId: string): void {
  if (projectSwitcherStartupPickMode) {
    projectSwitcherStartupPickMode = false;
    setStartupProject(projectId);
    renderProjectSwitcher();
    return;
  }
  switchProject(projectId);
}

export function updateProjectLabels() {
  const project = getActiveProject();
  const selectedProject = getSelectedProject();
  const name = project ? projectDisplayName(project) : tr("no_project_mounted");
  const activeText = project ? tr("mounted_project", name) : tr("no_project_mounted");
  const selectedText = selectedProject ? tr("selected_project", projectDisplayName(selectedProject)) : tr("no_project_mounted");

  if (currentProjectLabelEl) {
    // The generic label was enough while exactly one disk could be on the desk.
    // With the others beside it, a row of identical names is a row of nothing:
    // the mounted disk says which project it is, like any other volume.
    paintDeskIsland("statusCell", currentProjectLabelEl, {
      text: String(project ? name : tr("current_project_desktop")),
    });
    const currentProjectIcon = currentProjectLabelEl.closest<HTMLElement>(".desktop-icon");
    currentProjectIcon?.classList.remove("is-hidden");
    currentProjectIcon?.setAttribute("aria-hidden", "false");
    currentProjectIcon?.setAttribute("title", name);
    if (project && currentProjectIcon) {
      currentProjectIcon.dataset.projectId = project.id;
      currentProjectIcon.dataset.dropTarget = "project";
    } else if (currentProjectIcon) {
      delete currentProjectIcon.dataset.projectId;
      delete currentProjectIcon.dataset.dropTarget;
    }
  }
  if (assistantProjectStatusEl) paintDeskIsland("statusCell", assistantProjectStatusEl, { text: String(activeText) });
  if (activeProjectLabelEl) paintDeskIsland("statusCell", activeProjectLabelEl, { text: String(activeText) });
  if (selectedProjectLabelEl) paintDeskIsland("statusCell", selectedProjectLabelEl, { text: String(selectedText) });
  if (documentsProjectLabelEl) paintDeskIsland("statusCell", documentsProjectLabelEl, { text: String(activeText) });
  if (scrapbookProjectLabelEl) paintDeskIsland("statusCell", scrapbookProjectLabelEl, { text: String(activeText) });
  if (trashProjectLabelEl) paintDeskIsland("statusCell", trashProjectLabelEl, { text: String(activeText) });
  renderProjectDiskDesktopIcons();
  renderProjectSwitcher();
  updateMenuStatus();
  updateProjectDiskActionVisibility();
  renderAboutMacintosh();
}

// A disk at risk, defined by the dates the writer set in ClioProject and
// nothing else (decided 2026-08-21, restored 2026-09-23): the handoff — the
// date on the Project CD stop — is past or within a week while the handoff
// is still unticked, or a date the writer gave any task has passed with the
// task unticked. No date is invented, and a date that cannot be read as one
// day is words, not a deadline: an unknown is never claimed as a risk.
// Pure, so the contract can execute it.
const PROJECT_DISK_HANDOFF_WARN_DAYS = 7;

// A hand-typed date read back as a day number — only the forms that cannot
// mean two things: 2026-09-30, 2026/9/30, 2026年9月30日, 9月30日, 9/30. The
// stored text is never rewritten; ClioProject shows it exactly as typed.
export function projectHandDateDay(text: unknown, now: number | Date = Date.now()): number | null {
  const match = String(text || "").trim().match(/^(?:(\d{4})\s*[-/年]\s*)?(\d{1,2})\s*[-/月]\s*(\d{1,2})\s*日?$/);
  if (!match) return null;
  const month = Number(match[2] || 0) - 1;
  const at = new Date(Date.UTC(match[1] ? Number(match[1]) : new Date(now).getFullYear(), month, Number(match[3] || 0)));
  return at.getUTCMonth() === month && at.getUTCDate() === Number(match[3] || 0) ? Number(at) / 864e5 : null;
}

export function projectTodayDay(now: number | Date = Date.now()): number {
  const today = new Date(now);
  return Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 864e5;
}

export function projectDiskAtRisk(project: DiskProject | null | undefined, now: number | Date = Date.now()): boolean {
  const plan = project?.clioProject;
  if (!plan) return false;
  const today = projectTodayDay(now);
  const tasks = plan.tasks || {};
  const handoff = projectHandDateDay(tasks.projectCd?.date, now);
  if (handoff !== null && !tasks.projectCd?.done && handoff - today <= PROJECT_DISK_HANDOFF_WARN_DAYS) return true;
  return [...Object.values(tasks), ...(plan.ownTasks || [])].some((task) => {
    const due = task && !task.done ? projectHandDateDay(task.date, now) : null;
    return due !== null && due < today;
  });
}

// The mark itself: the diamond — the classic "this one has something in it"
// figure the Writing Flow palette already uses — put on when the fact holds
// and taken off when it stops holding. It goes at the front of the icon so
// `lastChild` stays the disk's name label. Balloon Help says it in words.
function applyProjectDiskRiskMark(icon: HTMLElement | null | undefined, project: DiskProject | null | undefined): void {
  if (!icon) return;
  const atRisk = projectDiskAtRisk(project);
  icon.classList.toggle("has-disk-risk", atRisk);
  let mark = icon.querySelector(".disk-risk-mark");
  if (atRisk && !mark) {
    mark = document.createElement("span");
    mark.className = "disk-risk-mark";
    mark.setAttribute("aria-hidden", "true");
    icon.prepend(mark);
  } else if (!atRisk && mark) {
    mark.remove();
  }
  if (atRisk) {
    icon.dataset.balloonHelp = "balloon_project_disk_risk";
  } else if (icon.dataset.balloonHelp === "balloon_project_disk_risk") {
    delete icon.dataset.balloonHelp;
  }
}

// Every project is a disk, and the desktop is where disks live.
//
// One project could mount at a time and the rest lived in a menu-bar popover —
// a list of names reachable only by opening a menu, which is not how a Macintosh
// says "you have these". System 6 puts every volume on the desk and leaves an
// **ejected** disk behind as a dimmed icon: present, named, not currently
// readable. That is exactly the state a project needs when it is not the one you
// are in, so it is the state used here.
//
// The mounted disk keeps its static markup, because it is also the drop target
// for filing things into the current project. The ejected ones are drawn.
// finder-ops.js owns window state and spatial layout; the version makes a
// placement-only change redraw.
export let finderPlacementVersion = 0;
/**
 * finder-ops.js's window-state verbs as that module defines them. The shared
 * Window declaration types restoreWindowState with a mods record and leaves
 * syncWindow to its index signature; both take the window name.
 */
type FinderOpsWindowState = Window["AISystem6FinderOps"] & {
  restoreWindowState(name: string): boolean;
  syncWindow(name: string, grid: Element, items?: unknown[], mode?: string): Promise<void>;
};
export function restoreFinderWindowState(name: string): void { (window.AISystem6FinderOps as FinderOpsWindowState | undefined)?.restoreWindowState(name); }
export function saveFinderWindowState(name: string): void { if (/^(projects|documents)$/.test(name)) finderCommand("window-state", { name }); }
export function syncFinderWindow(...args: Parameters<FinderOpsWindowState["syncWindow"]>) { ensureFinderOpsModule().then(() => (window.AISystem6FinderOps as FinderOpsWindowState).syncWindow(...args), () => {}); }

export function renderProjectDiskDesktopIcons() {
  const column = currentProjectLabelEl?.closest(".icon-column");
  const mountedIcon = currentProjectLabelEl?.closest<HTMLElement>(".desktop-icon");
  if (!column || !mountedIcon) return;

  const mountedId = isProjectMounted ? activeProjectId : "";
  // Archived disks are put away: off the desk, still in the switcher. So are
  // the unmounted ones unless the writer asked for them — the Finder's own
  // default, and the reason the desk stops being a wall of "Untitled project"
  // ghosts the moment somebody keeps more than two projects. The menu-bar
  // switcher is the way back to every disk either way.
  const showUnmounted = typeof showUnmountedDisksInput !== "undefined"
    && showUnmountedDisksInput?.checked === true;
  const ejected = showUnmounted
    ? projects.filter((project: DiskProject) => !project.archived && project.id !== mountedId)
    : [];
  const drawn = new Map(
    [...column.querySelectorAll<HTMLElement>("[data-ejected-project-id]")].map((icon): [string | undefined, HTMLElement] => [icon.dataset.ejectedProjectId, icon]),
  );

  let previous = mountedIcon;
  ejected.forEach((project: DiskProject) => {
    let icon = drawn.get(project.id);
    if (icon) {
      drawn.delete(project.id);
    } else {
      const button = document.createElement("button");
      button.type = "button";
      icon = button;
      icon.className = "desktop-icon is-ejected-disk";

      icon.dataset.ejectedProjectId = project.id;
      icon.dataset.projectId = project.id;
      // The same drag type the switcher rows use: dragging a disk to the Trash
      // puts it away, which on a Macintosh is what dragging a disk there means.
      icon.dataset.dragType = "project";
      icon.dataset.id = project.id;
      // Double-clicking an ejected disk looks inside it. It does not mount it:
      // switching the disk you write on is a decision, not the by-product of
      // going to look for something.
      icon.dataset.action = `peek-project-disk:${project.id}`;
      icon.dataset.dropTarget = "project";
      icon.dataset.ejected = "true";
      icon.append(
        Object.assign(document.createElement("span"), { className: "sys-icon sys-icon-desktop" }),
        document.createElement("span"),
      );
      (icon.firstChild as Element).setAttribute("data-system-icon", "projectDisk");
      (icon.firstChild as Element).setAttribute("aria-hidden", "true");
    }
    (icon.lastChild as ChildNode).textContent = projectDisplayName(project);
    icon.setAttribute("title", tr("ejected_project_disk", projectDisplayName(project)));
    applyProjectDiskRiskMark(icon, project);
    previous.after(icon);
    previous = icon;
  });

  applyProjectDiskRiskMark(mountedIcon, mountedId ? projects.find((project: DiskProject) => project.id === mountedId) : null);
  drawn.forEach((icon) => icon.remove());
  if (typeof hydrateSystemIcons === "function") hydrateSystemIcons(column);
  if (!window.AISystem6FinderDesk && mountedId && [...chatFiles, ...chatFolders].some((item: { placement?: { desktop?: unknown } }) => item.placement?.desktop)) window.AISystem6LazyLoader.ensureFinderDeskModule().catch(() => {});
  window.AISystem6FinderDesk?.sync?.();
}

function setProjectDiskActionVisible(button: HTMLElement | null, visible: boolean): void {
  if (!button) return;
  button.hidden = !visible;
}

function updateProjectDiskActionVisibility() {
  const selectedProject = getSelectedProject();
  const rebuildArticleButton = document.querySelector<HTMLElement>('[data-action="open-rebuild-flow"]');
  const duplicateProjectButton = document.querySelector<HTMLElement>('[data-action="duplicate-project-disk"]');
  const archiveProjectButton = document.querySelector<HTMLElement>('[data-action="archive-project-disk"]');

  setProjectDiskActionVisible(rebuildArticleButton, !!getActiveProject());
  setProjectDiskActionVisible(duplicateProjectButton, !!selectedProject);
  setProjectDiskActionVisible(archiveProjectButton, !!selectedProject);
}

export function getProjectNameConflict(name: string, ignoreProjectId: string | null = null): DiskProject | undefined {
  const normalized = name.trim().toLowerCase();
  return projects.find((project: DiskProject) => project.id !== ignoreProjectId && project.name.trim().toLowerCase() === normalized);
}

// Project-wide name dedupe. The folder-scoped twin lives in documents-chat.js
// under the plain name; keeping these apart matters because the concatenated
// bundle keeps only one definition per name, and the two scopes are different.
export function nextAvailableProjectFileName(baseName: string | null | undefined, projectId: string | null = activeProjectId): string {
  const base = (baseName || tr("untitled")).trim() || tr("untitled");
  const names = new Set<string>(
    chatFiles
      .filter((file: FileRecord) => file.projectId === projectId)
      .map((file: FileRecord) => file.name!.trim().toLowerCase())
  );
  if (!names.has(base.toLowerCase())) return base;

  let index = 2;
  while (names.has(`${base} ${index}`.toLowerCase())) {
    index += 1;
  }
  return `${base} ${index}`;
}







export function getSelectedProjectFinderItem() {
  return window.AISystem6FinderColumns?.selectedItem() || getSelectedProjectRootItem();
}

export function getCurrentFinderSelection(): DeskActiveItem | null {
  const activeWin = document.querySelector<HTMLElement>(".window.is-active:not(.is-hidden)");
  const activeName = activeWin?.dataset.window || "";
  if (typeof getFinderVolumeDefinition === "function" && getFinderVolumeDefinition(activeName)) {
    return getFinderVolumeSelectedItem(activeName);
  }
  if (activeName === "documents") return window.AISystem6DocumentsChat.getSelectedDocumentItem();
  if (finderContainerWindowNames.includes(activeName)) return getSelectedStaticFinderItem(activeName);
  return null;
}

export function getCurrentFinderParentId() {
  const activeWin = document.querySelector<HTMLElement>(".window.is-active:not(.is-hidden)");
  const activeName = activeWin?.dataset.window || "";
  if (activeName === "projects" || activeName === "documents") {
    return selectedFolderId === "all" ? null : selectedFolderId;
  }
  return null;
}



export function getTrashOriginalPath(item: TrashEntry | null | undefined): string {
  if (!item) return "";
  if (item.originalPath) return item.originalPath;
  if (item.originalType === "file" && item.originalData) return getProjectFolderPathLabel(item.originalData.folderId || null, item.projectId || activeProjectId || undefined);
  if (item.originalType === "folder" && item.originalData?.folder) {
    const folder = item.originalData.folder;
    return getProjectFolderPathLabel(folder.parentId || null, item.projectId || activeProjectId || undefined);
  }
  if (item.originalType === "scrap") {
    const project = getActiveProject();
    return [project ? projectDisplayName(project) : tr("project_disk"), tr("scrapbook_label")].filter(Boolean).join(" / ");
  }
  if (item.originalType === "projectCd") {
    const project = getActiveProject();
    return [project ? projectDisplayName(project) : tr("project_disk"), tr("project_cd")].filter(Boolean).join(" / ");
  }
  if (item.originalType === "projectReference") {
    const project = getActiveProject();
    return [project ? projectDisplayName(project) : tr("project_disk"), tr("project_sources")].filter(Boolean).join(" / ");
  }
  if (item.originalType === "mountedFile") {
    const project = getActiveProject();
    return [project ? projectDisplayName(project) : tr("project_disk"), tr("mounted_text_disk")].filter(Boolean).join(" / ");
  }
  if (item.originalType === "project") return tr("project_disk");
  return tr("project_disk");
}









export function attachCitationJumpHandler(root: Element | null | undefined): void {
  if (!root || typeof cycleCitationJump !== "function") return;
  root.querySelectorAll<HTMLElement>("[data-citation-jump-key]").forEach((el) => {
    el.addEventListener("click", (event: MouseEvent) => {
      event.stopPropagation();
      event.preventDefault();
      cycleCitationJump(el.dataset.citationJumpKey);
    });
    el.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.stopPropagation();
        event.preventDefault();
        cycleCitationJump(el.dataset.citationJumpKey);
      }
    });
  });
}




export function renderProjectReferences() {
  window.AISystem6FinderColumns?.sync();
  updateProjectDiskActionVisibility();
}

export function getProjectReferenceText(reference: ProjectReference | null | undefined): string {
  if (!reference) return "";
  return reference.body || (reference.chunks || []).map((chunk) => chunk.content).join("\n\n---\n\n");
}


export function openProjectReferenceInReader(reference: ProjectReference | null | undefined): void {
  if (!reference) return;
  const body = getProjectReferenceText(reference);
  if (!body.trim()) {
    setStatus(tr("reader_file_unavailable"));
    return;
  }
  assignSelectedProjectReferenceId( reference.id);
  const tab = upsertDocumentTab("reader", "source_view", {
    title: reference.name,
    backing: { type: "projectReference", id: reference.id },
    state: {
      kind: "projectReference",
      title: reference.name,
      text: body,
      source: `${tr("project_disk")}: ${reference.name}`,
    },
  });
  if (tab) openReaderDocumentTab(tab.id);
  window.AISystem6WindowManager.openWindow("reader");

  const citations = typeof getCitingDraftsForReference === "function"
    ? getCitingDraftsForReference(reference.id)
    : [];
  if (citations.length) {
    const labels = citations
      .map((hit: { sectionTitle?: string; surfaceLabel?: string }) => hit.sectionTitle || hit.surfaceLabel)
      .filter(Boolean);
    if (labels.length) setStatus(tr("reference_cited_in_list", labels.join("; ")));
  }
}

export function openSelectedProjectReference() {
  const reference: ProjectReference | undefined = projectReferences.find((item: ProjectReference) =>
    item.id === selectedProjectReferenceId && item.projectId === activeProjectId
  );
  if (!reference) {
    setStatus(tr("no_reference_selected"));
    return;
  }

  assignSelectedChatFileId( null);
  openTeachTextStateInTab({
    title: reference.name,
        backing: { type: "projectReference", id: reference.id },
    state: {
      name: String(reference.name || "").replace(/\.(txt|md|csv|json|js|ts|html|css|xml|log)$/i, ""),
      folder: preferredFolderName(),
      body: getProjectReferenceText(reference),
      statusKey: "viewing_reference",
    },
  });
}

export async function moveProjectReferencesToTrash(referenceIds: Iterable<string> | null | undefined): Promise<void> {
  const ids = Array.from(new Set(referenceIds || []));
  if (!ids.length) return;

  const targets = ids
    .map((id): ProjectReference | undefined => projectReferences.find((reference: ProjectReference) => reference.id === id && reference.projectId === activeProjectId))
    .filter((reference): reference is ProjectReference => Boolean(reference));
  if (!targets.length) return;

  const movedNames: Array<string | undefined> = [];
  for (const reference of targets) {
  const index = projectReferences.indexOf(reference);
    if (index === -1) continue;
    projectReferences.splice(index, 1);
    if (typeof purgeContextForTrashedItems === "function") {
  purgeContextForTrashedItems([{ type: "projectReference", id: reference.id, item: reference }]);
    }
    trashItems.unshift({
      projectId: activeProjectId,
    title: reference.name,
      body: getProjectReferenceText(reference),
      originalPath: [projectDisplayName(getActiveProject()), tr("project_sources")].filter(Boolean).join(" / "),
      originalType: "projectReference",
      originalData: reference,
    });
    try {
    await deleteStoredProjectReference(reference.id);
    } catch (error) {
      setStatus(tr("project_reference_error", friendlyErrorDetail(error)));
    }
    movedNames.push(reference.name);
  }
  AISystem6DeskUndo.trashed(trashItems.slice(0, movedNames.length));

  if (selectedProjectReferenceId && !projectReferences.some((reference: ProjectReference) => reference.id === selectedProjectReferenceId)) {
    assignSelectedProjectReferenceId( projectReferences[0]?.id || null);
  }
  window.AISystem6DeskState.saveDeskState();
  renderProjectDisks();
  renderTrash();
  playSystemSound("trash");
  if (movedNames.length === 1) {
    setStatus(tr("project_reference_moved_trash", movedNames[0]));
  } else if (movedNames.length > 1) {
    setStatus(tr("project_references_moved_trash", movedNames.length));
  }
}

async function loadActiveProjectReferences() {
  const projectId = activeProjectId;
  removeProjectReferenceChunks();
  projectReferences.length = 0;
  assignSelectedProjectReferenceId( null);
  renderProjectReferences();

  if (!isProjectMounted || !projectId) {
    renderMountedTextDisk();
    updateMenuState();
    return;
  }

  try {
    const references = await getStoredProjectReferences(projectId);
    if (projectId !== activeProjectId) return;

    references
    .sort((a, b) => Number(new Date(b.updatedAt || b.createdAt || 0)) - Number(new Date(a.updatedAt || a.createdAt || 0)))
      .forEach((reference) => projectReferences.push(reference));

    assignSelectedProjectReferenceId( projectReferences[0]?.id || null);
    mountProjectReferenceChunks();
    renderProjectReferences();
    renderMountedTextDisk();
    updateMenuState();

    if (projectReferences.length) {
      setStatus(tr("project_reference_loaded", projectReferences.length));
    }
  } catch (error) {
    setStatus(tr("project_reference_error", friendlyErrorDetail(error)));
  }
}

export function closeProjectScopedWindows() {
  const projectScopedWindows = [
    "documents",
    "chatFile",
    "teachText",
    "scrapbook",
    "trash",
    "contextPanel",
    "textDisk",
    "reader",
    "questionSheet",
    "outline",
    "sectionDrafts",
    "reviewDesk",
    "projectCd",
    "imageManager",
    "findFile",
    "printDirectory",
    "pageSetup",
    "rebuildFlow",
    "docMap",
    "dictionary",
    "clioChart",
  ];
  // A project switch closes the old project's windows (D11c, 2026-12-02). The
  // old call, `forEach(closeWindow)`, passed the whole array as the instance
  // and closed nothing. Modified work was asked about before the switch
  // (AISystem6WindowManager.confirmLeavingProject); a flow that switches
  // without asking still never discards text: a TeachText that is still
  // modified stays open, and a mounted ClioChart asks through its own close.
  for (const name of projectScopedWindows) {
    const win = window.AISystem6WindowManager.getWindow(name);
    if (!win || win.classList.contains("is-hidden")) continue;
    if (name === "teachText" && shouldPromptForTeachTextFileSave()) continue;
    void window.AISystem6WindowManager.closeWindow(name, true);
  }
}

export function parkConversationInProject(projectId: string | null | undefined): void {
  if (!conversation.length || !projectId) return;

  if (projectId === activeProjectId && getActiveProject()) {
    window.AISystem6DocumentsChat.ensureCurrentConversationFile();
    window.AISystem6DocumentsChat.persistActiveChatFile();
  }
  conversation.length = 0;
  assignActiveChatFileId( null);
  assignCompressedConversationMemory( { text: "", sourceMessages: 0, updatedAt: "" });
  if (typeof renderClioTalkRunAssembly === "function") renderClioTalkRunAssembly();
}

export function resetAssistantForProject(projectName: string): void {

  messagesEl.replaceChildren();
  renderClioTalkWelcome();
  assignLastAssistantText( "");
  assignLastUserText( "");
  setStatus(tr("project_opened", projectName));
  if (typeof renderClioTalkRunAssembly === "function") renderClioTalkRunAssembly();
  updateMenuState();
}

export function clearProjectTransientState() {
  assignActiveTextFileId( null);
  assignTeachTextFileLabel( "");
  setTeachTextWorkflowState("");
  assignSelectedChatFileId( null);
  assignSelectedScrapId( null);
  selectedScrapIds.clear();
  assignSelectedProjectReferenceId( null);
  assignSelectedProjectCdItemId( null);
  selectedProjectCdItemIds.clear();
  assignLastClipScrapId( null);
  assignLastRetrievedContextItems( []);
  assignClaimCitationContextItems( []);
  // The Reader's own reset: this used to null the page record and leave the
  // previous project's document on screen under it.
  resetReaderDocumentState();
  attachedClipIds.clear();
  renderAttachedClips();
}

// The project disk's coordination surface (P4 pre-B/B6): the outline write,
// the references reload and the folder-name helpers other modules call.
window.AISystem6ProjectDisk = Object.freeze({
  setProjectOutlineMarkdown,
  loadActiveProjectReferences,
  displayFolderName,
  preferredFolderName,
});

export function assignFinderPlacementVersion(value: typeof finderPlacementVersion) {
  finderPlacementVersion = value;
  return value;
}

// Names read from outside the module graph (page scripts, classic scripts, the shells' tests).
exposeDeskGlobals({
  getActiveDocumentTab,
  renderTdiTabStrip,
  createFinderFolder,
  getStoredProjectReferences,
  putStoredProjectReference,
  getProjectOutlineSections,
  createProjectRecord,
  getActiveProject,
  ensureActiveProject,
  isInActiveProject,
  getProjectFolders,
  getProjectFiles,
  getProjectScraps,
  getProjectTrashItems,
  getProjectCdItems,
  renderProjectSwitcher,
});
