// @ts-check
(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  const seamBind = /** @type {any} */ (window).AISystem6SeamHoist ? /** @type {any} */ (window).AISystem6SeamHoist.bind : (/** @type {string} */ name, /** @type {Function} */ fn) => { /** @type {any} */ (window)[name] = fn; };
  Object.defineProperty(window, "teachTextImageAttachmentLimit", { get: () => teachTextImageAttachmentLimit, configurable: true });
  seamBind("getReaderTabSite", getReaderTabSite);
  seamBind("stampChanged", stampChanged);
  Object.defineProperty(window, "documentTabMainInstance", { get: () => documentTabMainInstance, configurable: true });
  seamBind("activeDocumentTabKey", activeDocumentTabKey);
  seamBind("markProjectTabsDirty", markProjectTabsDirty);
  seamBind("getDocumentTabs", getDocumentTabs);
  seamBind("getWindowDocumentTabs", getWindowDocumentTabs);
  seamBind("documentTabInstanceOfRail", documentTabInstanceOfRail);
  seamBind("getActiveDocumentTab", getActiveDocumentTab);
  seamBind("setActiveDocumentTab", setActiveDocumentTab);
  seamBind("upsertDocumentTab", upsertDocumentTab);
  seamBind("removeDocumentTab", removeDocumentTab);
  seamBind("assignDocumentTabWindow", assignDocumentTabWindow);
  seamBind("moveDocumentTab", moveDocumentTab);
  seamBind("renderTdiTabStrip", renderTdiTabStrip);
  seamBind("setupTdiRailResize", setupTdiRailResize);
  seamBind("normalizeFinderViewMode", normalizeFinderViewMode);
  seamBind("isFinderListMode", isFinderListMode);
  seamBind("getFinderViewModeLabelKey", getFinderViewModeLabelKey);
  seamBind("getFinderItemName", getFinderItemName);
  seamBind("getFinderItemKindLabel", getFinderItemKindLabel);
  seamBind("getFinderItemModifiedAt", getFinderItemModifiedAt);
  seamBind("getFinderItemSizeLabel", getFinderItemSizeLabel);
  seamBind("byteLen", byteLen);
  seamBind("nameCell", nameCell);
  seamBind("sortFinderItemsForView", sortFinderItemsForView);
  seamBind("finderSortReversed", finderSortReversed);
  seamBind("toggleFinderSortReversed", toggleFinderSortReversed);
  seamBind("renderFinderListHeader", renderFinderListHeader);
  seamBind("setFinderViewClasses", setFinderViewClasses);
  seamBind("updateFinderViewButtons", updateFinderViewButtons);
  seamBind("isDefaultFolderName", isDefaultFolderName);
  seamBind("getSelectedFolder", getSelectedFolder);
  seamBind("getFolderPath", getFolderPath);
  seamBind("nextAvailableFolderName", nextAvailableFolderName);
  seamBind("createFinderFolder", createFinderFolder);
  seamBind("getStoredProjectReferences", getStoredProjectReferences);
  seamBind("putStoredProjectReference", putStoredProjectReference);
  seamBind("normalizeProjectReferenceForStorage", normalizeProjectReferenceForStorage);
  seamBind("deleteStoredProjectReference", deleteStoredProjectReference);
  seamBind("hashText", hashText);
  seamBind("extractOutlineSections", extractOutlineSections);
  seamBind("serializeOutlineSections", serializeOutlineSections);
  seamBind("outlineHkrrMetadataMarkdown", outlineHkrrMetadataMarkdown);
  seamBind("normalizeOutlineDraftBlocks", normalizeOutlineDraftBlocks);
  seamBind("replaceOutlineDraftBlockBody", replaceOutlineDraftBlockBody);
  seamBind("extractOutlineDraftBlocks", extractOutlineDraftBlocks);
  seamBind("getProjectOutlineSections", getProjectOutlineSections);
  seamBind("getProjectOutlineDraftBlocks", getProjectOutlineDraftBlocks);
  seamBind("createProjectRecord", createProjectRecord);
  seamBind("getActiveProject", getActiveProject);
  seamBind("getSelectedProject", getSelectedProject);
  seamBind("ensureActiveProject", ensureActiveProject);
  seamBind("isInActiveProject", isInActiveProject);
  seamBind("getProjectFolders", getProjectFolders);
  seamBind("getProjectFiles", getProjectFiles);
  seamBind("getProjectScraps", getProjectScraps);
  seamBind("getProjectTrashItems", getProjectTrashItems);
  seamBind("getMountedTextDiskChunks", getMountedTextDiskChunks);
  seamBind("hasMountedFileDiskContext", hasMountedFileDiskContext);
  seamBind("getProjectCdItems", getProjectCdItems);
  seamBind("syncWritingToolsShadeToggle", syncWritingToolsShadeToggle);
  seamBind("toggleWritingToolsShade", toggleWritingToolsShade);
  seamBind("syncWritingFlowClosed", syncWritingFlowClosed);
  seamBind("setWritingFlowClosed", setWritingFlowClosed);
  seamBind("closeComposeToolsMenu", closeComposeToolsMenu);
  seamBind("toggleComposeToolsMenu", toggleComposeToolsMenu);
  seamBind("removeProjectReferenceChunks", removeProjectReferenceChunks);
  seamBind("mountProjectReferenceChunks", mountProjectReferenceChunks);
  seamBind("assignProjectScope", assignProjectScope);
  seamBind("renderProjectSwitcher", renderProjectSwitcher);
  seamBind("openProjectSwitcherForStartup", openProjectSwitcherForStartup);
  seamBind("handleProjectSwitcherChoice", handleProjectSwitcherChoice);
  seamBind("updateProjectLabels", updateProjectLabels);
  seamBind("projectHandDateDay", projectHandDateDay);
  seamBind("projectTodayDay", projectTodayDay);
  seamBind("projectDiskAtRisk", projectDiskAtRisk);
  Object.defineProperty(window, "finderPlacementVersion", { get: () => finderPlacementVersion, set: (value) => { finderPlacementVersion = value; }, configurable: true });
  seamBind("restoreFinderWindowState", restoreFinderWindowState);
  seamBind("saveFinderWindowState", saveFinderWindowState);
  seamBind("syncFinderWindow", syncFinderWindow);
  seamBind("renderProjectDiskDesktopIcons", renderProjectDiskDesktopIcons);
  seamBind("getProjectNameConflict", getProjectNameConflict);
  seamBind("nextAvailableProjectFileName", nextAvailableProjectFileName);
  seamBind("getSelectedProjectFinderItem", getSelectedProjectFinderItem);
  seamBind("getCurrentFinderSelection", getCurrentFinderSelection);
  seamBind("getCurrentFinderParentId", getCurrentFinderParentId);
  seamBind("getTrashOriginalPath", getTrashOriginalPath);
  seamBind("attachCitationJumpHandler", attachCitationJumpHandler);
  seamBind("renderProjectReferences", renderProjectReferences);
  seamBind("getProjectReferenceText", getProjectReferenceText);
  seamBind("openProjectReferenceInReader", openProjectReferenceInReader);
  seamBind("openSelectedProjectReference", openSelectedProjectReference);
  seamBind("moveProjectReferencesToTrash", moveProjectReferencesToTrash);
  seamBind("closeProjectScopedWindows", closeProjectScopedWindows);
  seamBind("parkConversationInProject", parkConversationInProject);
  seamBind("resetAssistantForProject", resetAssistantForProject);
  seamBind("clearProjectTransientState", clearProjectTransientState);
// Feature module: project-disk.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.



const finderViewModeOrder = ["small-icon", "icon", "name", "date", "size", "kind"];
const teachTextImageAttachmentLimit = 48;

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

/**
 * @param {any} [url]
 * @returns {any}
 */
function getReaderTabSite(url) {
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
/**
 * @param {any} [record]
 * @param {any} [capture]
 * @returns {any}
 */
function stampChanged(record, capture) {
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
const documentTabMainInstance = "main";

/**
 * @param {any} [tab]
 * @returns {any}
 */
function documentTabInstanceOf(tab) {
  return tab?.instance || documentTabMainInstance;
}

/**
 * @param {any} [app]
 * @param {any} [instance]
 * @returns {any}
 */
function activeDocumentTabKey(app, instance = documentTabMainInstance) {
  const owner = instance || documentTabMainInstance;
  return owner === documentTabMainInstance ? app : `${app}:${owner}`;
}

/**
 * @param {any} [app]
 * @param {any} [role]
 * @param {any} [options]
 * @returns {any}
 */
function createDocumentTabRecord(app, role, options = {}) {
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

/**
 * @param {any} [tab]
 * @param {any} [index]
 * @returns {any}
 */
function normalizeDocumentTabRecord(tab, index = 0) {
  if (!tab || typeof tab !== "object") return null;
  const app = ["reader", "teachText", "docMap", "timeMachine"].includes(tab.app) ? tab.app : "reader";
  const fallbackRole = app === "teachText" ? "scratch_file" : app === "docMap" ? "docmap" : app === "timeMachine" ? "web_navigation" : "source_view";
  const validRoles = ["source_view", "export_preview", "manuscript", "scratch_file", "docmap", "web_navigation"];
  return {
    ...createDocumentTabRecord(app, validRoles.includes(tab.role) ? tab.role : fallbackRole, {
      ...tab,
      order: Number.isFinite(Number(tab.order)) ? Number(tab.order) : index,
    }),
    backing: tab.backing && typeof tab.backing === "object" ? tab.backing : {},
    state: tab.state && typeof tab.state === "object" ? tab.state : {},
  };
}

/**
 * @param {any} [project]
 * @returns {any}
 */
function activeDocumentTabIdsFallback(project) {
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
/**
 * @param {any} [project]
 * @returns {any}
 */
function markProjectTabsDirty(project) {
  if (!project?.id) return;
  if (typeof markDeskDirty === "function") markDeskDirty("projects", project.id);
}

/**
 * @param {any} [project]
 * @returns {any}
 */
function ensureProjectDocumentTabs(project) {
  if (!project) return [];
  // The projection runs on every render, for every disk on the desk, so
  // marking the record unconditionally made "one edit, one record written"
  // impossible: every save carried every project because a render had walked
  // past them. `changed` therefore has to mean a real change - see the active
  // tab below, where "not found, so I set it" used to count as one.
  let changed = false;
  const existing = Array.isArray(project.documentTabs) ? project.documentTabs : [];
  const tabs = existing.map(normalizeDocumentTabRecord).filter(Boolean);

  if (!tabs.some((/** @type {any} */ tab) => tab.app === "teachText" && tab.role === "manuscript")) {
    tabs.push(createDocumentTabRecord("teachText", "manuscript", {
      title: tr("document_role_manuscript"),
      backing: { type: "manuscript" },
      order: tabs.length,
    }));
    changed = true;
  }

  project.documentTabs = tabs.map((/** @type {any} */ tab, /** @type {any} */ index) => ({ ...tab, order: index }));
  project.activeDocumentTabIds = activeDocumentTabIdsFallback(project);
  ["reader", "teachText", "docMap", "timeMachine"].forEach((/** @type {any} */ app) => {
    const activeId = project.activeDocumentTabIds[app];
    if (project.documentTabs.some((/** @type {any} */ tab) => tab.app === app && tab.id === activeId)) return;
    // "It was not found, so I set it" is not a change when the value I set is
    // the one that was already there. Treating it as one marked every disk on
    // the desk unsaved on every save, because this projection runs whenever a
    // project is read - so every save wrote every project back out.
    const nextId = project.documentTabs.find((/** @type {any} */ tab) => tab.app === app && documentTabInstanceOf(tab) === documentTabMainInstance)?.id || null;
    if (activeId === nextId) return;
    project.activeDocumentTabIds[app] = nextId;
    changed = true;
  });
  if (changed) markProjectTabsDirty(project);
  return project.documentTabs;
}

/**
 * @param {any} [app]
 * @param {any} [project]
 * @returns {any}
 */
function getDocumentTabs(app = "", project = getActiveProject()) {
  const tabs = ensureProjectDocumentTabs(project);
  return app ? tabs.filter((/** @type {any} */ tab) => tab.app === app).sort((/** @type {any} */ a, /** @type {any} */ b) => (a.order || 0) - (b.order || 0)) : tabs;
}

// The tabs ONE WINDOW holds (§4.2): the second instance's rail renders its own
// set and nothing else, and a tab moved to a second window stops rendering in
// the main instance's rail. Without an instance this is the main set, which is
// every tab a project written before the dimension has.
/**
 * @param {any} [app]
 * @param {any} [project]
 * @param {any} [instance]
 * @returns {any}
 */
function getWindowDocumentTabs(app = "", project = getActiveProject(), instance = documentTabMainInstance) {
  const owner = instance || documentTabMainInstance;
  return getDocumentTabs(app, project).filter((/** @type {any} */ tab) => documentTabInstanceOf(tab) === owner);
}

// Which window a rail belongs to: the rail lives inside a window element, and a
// window without the attribute IS that kind's main instance (window-instances.js
// §2.1). Every rail on the desk is a main window's today — a shape (V) second
// window is a read-only view with no rail — so this reads "main" everywhere it
// is called, and a shape (I) instance would get its own set without a change.
/**
 * @param {any} [container]
 * @returns {any}
 */
function documentTabInstanceOfRail(container) {
  const win = container?.closest?.(".window");
  return win?.dataset?.windowInstance || documentTabMainInstance;
}

/**
 * @param {any} [app]
 * @param {any} [project]
 * @param {any} [instance]
 * @returns {any}
 */
function getActiveDocumentTab(app, project = getActiveProject(), instance = documentTabMainInstance) {
  if (!project) return null;
  const id = ensureProjectDocumentTabs(project) && project.activeDocumentTabIds?.[activeDocumentTabKey(app, instance)];
  return getWindowDocumentTabs(app, project, instance).find((/** @type {any} */ tab) => tab.id === id) || null;
}

/**
 * @param {any} [app]
 * @param {any} [tabId]
 * @param {any} [project]
 * @param {any} [instance]
 * @returns {any}
 */
function setActiveDocumentTab(app, tabId, project = getActiveProject(), instance = documentTabMainInstance) {
  if (!project) return null;
  // A window can only make one of ITS OWN tabs active: another window's tab is
  // not on this desk's rail to pick.
  const tab = getWindowDocumentTabs(app, project, instance).find((/** @type {any} */ item) => item.id === tabId) || null;
  // A restore that re-selects the tab already active is not a change, and it
  // happens on every launch; stamping here rewrote the project each time.
  stampChanged(project, () => {
    project.activeDocumentTabIds = activeDocumentTabIdsFallback(project);
    project.activeDocumentTabIds[activeDocumentTabKey(app, instance)] = tab?.id || null;
  });
  return tab;
}

/**
 * @param {any} [app]
 * @param {any} [role]
 * @param {any} [options]
 * @param {any} [project]
 * @returns {any}
 */
function upsertDocumentTab(app, role, options = {}, project = getActiveProject()) {
  if (!project) return null;
  const tabs = ensureProjectDocumentTabs(project);
  const backing = options.backing || {};
  const instance = options.instance || documentTabMainInstance;
  let tab = options.id ? tabs.find((/** @type {any} */ item) => item.id === options.id) : null;
  if (!tab && backing.type && options.forceNew !== true) {
    // The reuse search stays inside the window the caller is opening in: the
    // same document open in another window is that window's tab, not this one's.
    tab = tabs.find((/** @type {any} */ item) => item.app === app && documentTabInstanceOf(item) === instance && item.role === role && item.backing?.type === backing.type
      && (backing.id ? item.backing?.id === backing.id : true)
      && (backing.fileName ? item.backing?.fileName === backing.fileName : true)
      && (backing.url ? item.backing?.url === backing.url : true));
  }
  if (tab) {
    stampChanged(tab, () => {
      tab.title = options.title || tab.title;
      tab.backing = { ...(tab.backing || {}), ...backing };
      tab.state = { ...(tab.state || {}), ...(options.state || {}) };
    });
  } else {
    tab = createDocumentTabRecord(app, role, { ...options, instance, order: tabs.length });
    tabs.push(tab);
  }
  setActiveDocumentTab(app, tab.id, project, instance);
  return tab;
}

/**
 * @param {any} [app]
 * @param {any} [tabId]
 * @param {any} [project]
 * @returns {any}
 */
function removeDocumentTab(app, tabId, project = getActiveProject()) {
  if (!project || !tabId) return null;
  const tabs = getDocumentTabs(app, project);
  const index = tabs.findIndex((/** @type {any} */ tab) => tab.id === tabId);
  if (index < 0) return null;
  const removed = tabs[index];
  // The active slot the removal has to fix up is the one of the window that
  // held the tab, and the successor is that window's next tab.
  const instance = documentTabInstanceOf(removed);
  const key = activeDocumentTabKey(app, instance);
  const windowIndex = getWindowDocumentTabs(app, project, instance).findIndex((/** @type {any} */ tab) => tab.id === tabId);
  const wasActive = project.activeDocumentTabIds?.[key] === removed.id;
  project.documentTabs = (project.documentTabs || []).filter((/** @type {any} */ tab) => tab.id !== removed.id);
  const remaining = getWindowDocumentTabs(app, project, instance);
  const next = remaining[Math.max(0, windowIndex - 1)] || remaining[0] || null;
  project.activeDocumentTabIds = activeDocumentTabIdsFallback(project);
  if (wasActive) project.activeDocumentTabIds[key] = next?.id || null;
  project.updatedAt = documentTabNow();
  markProjectTabsDirty(project);
  return { removed, index, remaining, next, wasActive };
}

// Hand a tab to another window (§4.2). This is the write Move Tab to New Window
// and Merge All Windows are made of; the window itself is opened or closed by
// the verb that calls it. The window the tab leaves keeps a sensible active tab
// — the same repair a removal does, for the same reason: an active slot that
// points at a tab no longer in the window draws a rail with nothing picked.
/**
 * @param {any} [app]
 * @param {any} [tabId]
 * @param {any} [instance]
 * @param {any} [project]
 * @returns {any}
 */
function assignDocumentTabWindow(app, tabId, instance, project = getActiveProject()) {
  if (!project || !tabId) return null;
  const tab = ensureProjectDocumentTabs(project).find((/** @type {any} */ item) => item.id === tabId);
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

/**
 * @param {any} [app]
 * @param {any} [tabId]
 * @param {any} [targetTabId]
 * @param {any} [project]
 * @returns {any}
 */
function moveDocumentTab(app, tabId, targetTabId, project = getActiveProject()) {
  if (!project || !tabId || !targetTabId || tabId === targetTabId) return false;
  const appTabs = getDocumentTabs(app, project);
  const fromIndex = appTabs.findIndex((/** @type {any} */ tab) => tab.id === tabId);
  const toIndex = appTabs.findIndex((/** @type {any} */ tab) => tab.id === targetTabId);
  if (fromIndex < 0 || toIndex < 0) return false;
  const [moving] = appTabs.splice(fromIndex, 1);
  appTabs.splice(toIndex, 0, moving);
  const otherTabs = ensureProjectDocumentTabs(project).filter((/** @type {any} */ tab) => tab.app !== app);
  project.documentTabs = [...otherTabs, ...appTabs].map((/** @type {any} */ tab, /** @type {any} */ index) => ({ ...tab, order: index }));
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

/** @type {any} */
let tabDragOut = null;

function tabDragOutDesktop() {
  return document.querySelector(".desktop");
}

/**
 * @param {any} [tabId]
 * @param {any} [rail]
 * @returns {any}
 */
function beginTabDragOut(tabId, rail) {
  tabDragOut = { tabId, rail };
  const desktop = tabDragOutDesktop();
  if (!desktop) return;
  // Structure now; the highlight comes when the pointer leaves the rail.
  desktop.classList.add("drop-target");
  /** @type {any} */ (desktop).dataset.dropLabel = typeof tr === "function" ? tr("tabs_drop_new_window") : "";
  document.addEventListener("dragover", tabDragOutOver, true);
  document.addEventListener("drop", endTabDragOut, true);
  document.addEventListener("dragend", endTabDragOut, true);
}

// The overlay says "letting go here opens a window", so it may only show where
// that is true. Over the rail the landing is the sibling reorder, which the
// rail's own dragover answers.
/**
 * @param {any} [event]
 * @returns {any}
 */
function tabDragOutOver(event) {
  if (!tabDragOut) return;
  const outsideRail = !event.target?.closest?.(".tdi-tabs");
  tabDragOutDesktop()?.classList.toggle("is-dragging", outsideRail);
  if (!outsideRail) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
}

/**
 * @param {any} [event]
 * @returns {any}
 */
function endTabDragOut(event) {
  const dragging = tabDragOut;
  tabDragOut = null;
  const desktop = tabDragOutDesktop();
  if (desktop) {
    desktop.classList.remove("drop-target", "is-dragging");
    delete /** @type {any} */ (desktop).dataset.dropLabel;
  }
  document.removeEventListener("dragover", tabDragOutOver, true);
  document.removeEventListener("drop", endTabDragOut, true);
  document.removeEventListener("dragend", endTabDragOut, true);
  // A drop that landed outside the rail is the window landing (§4.2's action
  // half). The verb lives with the window tabs it belongs to, in the lazy
  // window-tabs.js, and this may be the first thing on the desk to need it.
  if (event?.type !== "drop" || !dragging?.tabId) return;
  if (event.target?.closest?.(".tdi-tabs")) return;
  Promise.resolve(ensureLazySystemModule("app/features/window-tabs.js", "AISystem6WinTabs"))
          .then(() => /** @type {any} */ (window.AISystem6WindowTabs)?.moveTabToNewWindow?.(dragging.tabId, { rail: dragging.rail }))
    .catch(() => {});
}

let tdiDocumentStackDismissalReady = false;
function ensureTdiDocumentStackDismissal() {
  if (tdiDocumentStackDismissalReady) return;
  tdiDocumentStackDismissalReady = true;
  document.addEventListener("pointerdown", (/** @type {any} */ event) => {
    document.querySelectorAll(".tdi-document-stack[open]").forEach((/** @type {any} */ details) => {
      if (!details.contains(event.target)) details.removeAttribute("open");
    });
  });
  document.addEventListener("keydown", (/** @type {any} */ event) => {
    if (event.key !== "Escape") return;
    document.querySelectorAll(".tdi-document-stack[open]").forEach((/** @type {any} */ details) => {
      details.removeAttribute("open");
      details.querySelector("summary")?.focus();
    });
  });
}

/**
 * @param {any} [container]
 * @returns {any}
 */
function tdiDocumentStackHost(container) {
  if (!container?.id) return null;
  return [...document.querySelectorAll(".tdi-stack-host")]
    .find((/** @type {any} */ host) => host.dataset.tdiStackFor === container.id) || null;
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
/**
 * @param {any} [handle]
 * @param {any} [tab]
 * @param {any} [visibleTabs]
 * @param {any} [onMove]
 * @returns {any}
 */
function bindTabReorderKeys(handle, tab, visibleTabs, onMove) {
  if (typeof onMove !== "function" || !handle) return;
  handle.setAttribute("aria-keyshortcuts", "Alt+ArrowLeft Alt+ArrowRight");
  handle.addEventListener("keydown", (/** @type {any} */ event) => tdiReorderKey(event, tab, visibleTabs, onMove));
}

// Alt+Left/Right moves a tab one place. Shared by the rail (whose rows are the
// tdiTabs Preact island) and the compact document stack.
/**
 * @param {any} event
 * @param {any} tab
 * @param {any[]} visibleTabs
 * @param {(fromId: any, toId: any) => void} onMove
 */
function tdiReorderKey(event, tab, visibleTabs, onMove) {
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
    const moved = document.querySelector(`[data-document-tab-id="${CSS.escape(tab.id)}"] .tdi-stack-open`)
      || document.querySelector(`button.tdi-tab[data-document-tab-id="${CSS.escape(tab.id)}"]`);
    // The popover closes when it is rebuilt, and a row inside a closed
    // <details> has no box, so a focus() there is silently dropped. Open the
    // rebuilt stack first: the person is mid-move, and a tab list that shut
    // itself between two presses would make the shortcut useless.
    const stack = moved?.closest("details.tdi-document-stack");
    if (stack && !/** @type {any} */ (stack).open) /** @type {any} */ (stack).open = true;
    /** @type {any} */ (moved)?.focus();
  });
}

/**
 * @param {any} [container]
 * @param {any} [tabs]
 * @param {any} [options]
 * @returns {any}
 */
function renderTdiDocumentStack(container, tabs, options = {}) {
  const host = tdiDocumentStackHost(container);
  if (!host) return;
  const visibleTabs = Array.isArray(tabs) ? tabs : [];
  const {
    activeId = "",
    labelFor = (/** @type {any} */ tab) => tab.title || tr("untitled"),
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
    window.AISystem6DeskIslands?.release?.(host);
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
  const drawnStack = /** @type {HTMLDetailsElement | null} */ (host.querySelector("details.tdi-document-stack"));
  if (drawnStack?.open) drawnStack.open = false;

  const items = visibleTabs.map((/** @type {any} */ tab, /** @type {any} */ index) => ({
    id: tab.id,
    label: String(labelFor(tab, index)),
    compactLabel: String(compactLabelFor(tab, index)),
    sublabel: String(sublabelFor(tab, index)),
    dirty: !!dirtyFor(tab),
    closable: !!closableFor(tab),
    active: tab.id === activeId,
  }));
  const byId = new Map(visibleTabs.map((/** @type {any} */ tab) => [tab.id, tab]));
  paintDeskIsland("tdiDocumentStack", host, {
    items,
    documentsLabel: String(tr("documents")),
    closeLabel: String(tr("reader_close_tab")),
    host: {
      open: (/** @type {any} */ id) => onOpen(byId.get(id)),
      close: (/** @type {any} */ id) => onClose(byId.get(id)),
      move: typeof onMove === "function" ? onMove : undefined,
      reorderKey: (/** @type {any} */ event, /** @type {any} */ id) => tdiReorderKey(event, byId.get(id), visibleTabs, /** @type {any} */ (onMove)),
      markClose: (/** @type {any} */ button, /** @type {boolean} */ unavailable) => {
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

/**
 * @param {any} container
 * @param {any[]} tabs
 * @param {{ activeId?: any, labelFor?: (tab: any, index: number) => string, compactLabelFor?: (tab: any) => string, iconFor?: (tab: any) => string, sublabelFor?: (tab: any) => string, groupFor?: (tab: any, index?: any) => unknown, groupLabelFor?: (group: any, tab?: any) => string, [member: string]: any }} [options]
 */
function renderTdiTabStrip(container, tabs, options = {}) {
  if (!container) return;
  const visibleTabs = Array.isArray(tabs) ? tabs : [];
  const {
    activeId = "",
    labelFor = (/** @type {any} */ tab) => tab.title || tr("untitled"),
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
  /** @type {any[]} */
  const rows = [];
  /** @type {any} */
  let lastGroup;
  visibleTabs.forEach((/** @type {any} */ tab, /** @type {any} */ index) => {
    if (typeof groupFor === "function") {
      const group = groupFor(tab, index);
      if (group && group !== lastGroup) rows.push({ kind: "heading", key: String(group), label: String(groupLabelFor(group, tab)) });
      lastGroup = group;
    }
    const label = labelFor(tab, index);
    const sublabel = /** @type {any} */ (sublabelFor)(tab, index);
    const dirtyMark = dirtyFor(tab) ? "• " : "";
    const iconId = /** @type {any} */ (iconFor)(tab, index);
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
  const byId = new Map(visibleTabs.map((/** @type {any} */ tab) => [tab.id, tab]));
  paintDeskIsland("tdiTabs", container, {
    rows,
    host: {
      open: (/** @type {any} */ id) => onOpen(byId.get(id)),
      close: (/** @type {any} */ id) => onClose(byId.get(id)),
      move: typeof onMove === "function" ? onMove : undefined,
      dragOut: (/** @type {any} */ id, /** @type {any} */ rail) => beginTabDragOut(id, rail),
      dragOutEnd: (/** @type {any} */ event) => endTabDragOut(event),
      reorderKey: (/** @type {any} */ event, /** @type {any} */ id) => tdiReorderKey(event, byId.get(id), visibleTabs, /** @type {any} */ (onMove)),
      markClose: (/** @type {any} */ button, /** @type {boolean} */ unavailable) => {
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
/**
 * @param {any} [shell]
 * @param {any} [options]
 * @returns {any}
 */
function setupTdiRailResize(shell, options = {}) {
  if (!shell || shell.dataset.railResizeReady === "true") return;
  const rail = shell.querySelector(":scope > .tdi-rail");
  const grabber = shell.querySelector(":scope > .tdi-grabber");
  if (!rail || !grabber) return;
  shell.dataset.railResizeReady = "true";
  const storageKey = options.storageKey || "";
  const minRail = 140;
  const minContent = 320;

  const clampRail = (/** @type {any} */ px) => {
    const total = shell.getBoundingClientRect().width;
    const max = total > 0 ? Math.max(minRail, total - minContent) : Number.POSITIVE_INFINITY;
    return Math.round(Math.min(Math.max(px, minRail), max));
  };
  const applyRail = (/** @type {any} */ px, /** @type {any} */ save) => {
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

  grabber.addEventListener("pointerdown", (/** @type {any} */ event) => {
    if (!isVertical()) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = rail.getBoundingClientRect().width;
    grabber.setPointerCapture?.(event.pointerId);
    document.body.classList.add("is-resizing-tdi");
    const onMove = (/** @type {any} */ moveEvent) => applyRail(startWidth + moveEvent.clientX - startX, true);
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

  grabber.addEventListener("keydown", (/** @type {any} */ event) => {
    if (!isVertical()) return;
  const delta = /** @type {Record<string, number>} */ ({ ArrowLeft: -16, ArrowRight: 16 })[event.key] || 0;
    if (!delta) return;
    event.preventDefault();
    applyRail(rail.getBoundingClientRect().width + delta, true);
  });
}

/**
 * @param {any} [mode]
 * @returns {any}
 */
function normalizeFinderViewMode(mode) {
  return finderViewModeOrder.includes(mode) ? mode : mode === "list" ? "name" : "icon";
}

/**
 * @param {any} [mode]
 * @returns {any}
 */
function isFinderListMode(mode) {
  return ["name", "date", "size", "kind", "list"].includes(mode);
}

/**
 * @param {any} [mode]
 * @returns {any}
 */
function isFinderIconMode(mode) {
  return ["small-icon", "icon"].includes(normalizeFinderViewMode(mode));
}

/**
 * @param {any} [mode]
 * @returns {any}
 */
function finderViewControlMode(mode) {
  return isFinderListMode(mode) ? "list" : "icon";
}

/**
 * @param {any} [mode]
 * @returns {any}
 */
function getFinderViewModeLabelKey(mode) {
  const labels = {
    "small-icon": "view_by_small_icon",
    icon: "view_by_icon",
    name: "view_by_name",
    date: "view_by_date",
    size: "view_by_size",
    kind: "view_by_kind",
    list: "view_by_name",
  };
    return /** @type {Record<string, string>} */ (labels)[mode] || "view_by_icon";
}

/**
 * @param {any} [item]
 * @returns {any}
 */
function getFinderItemName(item) {
  return item?.name || item?.title || tr("untitled");
}

/**
 * @param {any} [item]
 * @returns {any}
 */
function getFinderItemKindLabel(item) {
  if (item?.kindLabel) return item.kindLabel;
  if (item?.kind) return item.kind;
  if (item?.type === "folder") return tr("folder_kind");
  if (item?.type === "text") return tr("kind_teachtext");
  if (item?.type === "chat") return tr("kind_chat");
  if (item?.type === "finder-root") return tr("folder_kind");
  return tr("file_kind");
}

/**
 * @param {any} [item]
 * @returns {any}
 */
function getFinderItemModifiedAt(item) {
  return item?.modifiedAt || item?.updatedAt || item?.createdAt || "";
}

/**
 * @param {any} [item]
 * @returns {any}
 */
function getFinderItemSizeValue(item) {
  if (Number.isFinite(item?.sizeValue)) return item.sizeValue;
  if (Number.isFinite(item?.itemCount)) return item.itemCount;
  if (typeof item?.body === "string") return byteLen(item.body);
  if (Array.isArray(item?.messages)) return JSON.stringify(item.messages).length;
  return 0;
}

/**
 * @param {any} [item]
 * @returns {any}
 */
function getFinderItemSizeLabel(item) {
  if (item?.sizeLabel) return item.sizeLabel;
  if (item?.type === "folder" || item?.type === "finder-root") return tr("items_count", getFinderItemSizeValue(item));
  return tr("bytes_count", getFinderItemSizeValue(item));
}

// Sizes are UTF-8 bytes, the unit the window header's "K in disk" already counts.
/**
 * @param {any} [text]
 * @returns {any}
 */
function byteLen(text) {
  return new Blob([text || ""]).size;
}

// A file name that has to be cut is cut in the middle, so the tail (the
// version, the extension) stays: <i> is the head that gives way, <b> the tail.
/**
 * @param {any} [item]
 * @returns {any}
 */
function nameCell(item) {
  const n = getFinderItemName(item);
  return item.type?.[0] === "f" || n.length < 20 ? escapeHtml(n) : `<bdi>${escapeHtml(n.slice(0, -6))}</bdi><bdi>${escapeHtml(n.slice(-6))}</bdi>`;
}

/**
 * @param {any} [a]
 * @param {any} [b]
 * @param {any} [mode]
 * @returns {any}
 */
function compareFinderItemsByMode(a, b, mode) {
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

/**
 * @param {any} [items]
 * @param {any} [mode]
 * @param {any} [reversed]
 * @returns {any}
 */
function sortFinderItemsForView(items, mode, reversed = false) {
  const normalized = normalizeFinderViewMode(mode);
  if (normalized === "small-icon" || normalized === "icon") return items;
  const sorted = [...items].sort((/** @type {any} */ a, /** @type {any} */ b) => compareFinderItemsByMode(a, b, normalized));
  return reversed ? sorted.reverse() : sorted;
}

// Which column a list mode sorts by: name 0, kind 1, size 2, date 3; icon
// modes sort by nothing.
/**
 * @param {any} [mode]
 * @returns {any}
 */
function finderSortedColumn(mode) {
  const normalized = normalizeFinderViewMode(mode);
  if (!isFinderListMode(normalized)) return -1;
  return /** @type {Record<string, number>} */ ({ name: 0, kind: 1, size: 2, date: 3 })[normalized] ?? 0;
}

// The direction the sorted column reads in. compareFinderItemsByMode sorts
// name and kind ascending, size and date descending; reversal flips that.
/**
 * @param {any} [mode]
 * @param {any} [reversed]
 * @returns {any}
 */
function finderSortDirection(mode, reversed) {
  const descending = ["size", "date"].includes(normalizeFinderViewMode(mode));
  const isDescending = reversed ? !descending : descending;
  return isDescending ? "descending" : "ascending";
}

const finderSortReversedStorageKey = "ai-system-6-finder-sort-reversed";

function readFinderSortReversedStore() {
  try {
  const parsed = JSON.parse(String(localStorage.getItem(finderSortReversedStorageKey) || "null"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * @param {any} [windowName]
 * @returns {any}
 */
function finderSortReversed(windowName) {
  return readFinderSortReversedStore()[windowName] === true;
}

/**
 * @param {any} [windowName]
 * @returns {any}
 */
function toggleFinderSortReversed(windowName) {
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
/** @param {any} windowName @param {any} mode @param {{ interactive?: boolean, onChange?: any }} [options] */
function renderFinderListHeader(windowName, mode, { interactive = true, onChange = null } = {}) {
  const reversed = finderSortReversed(windowName);
  const direction = finderSortDirection(mode, reversed);
  const column = finderSortedColumn(mode);
  const header = document.createElement("div");
  header.className = "finder-list-header";
  header.innerHTML = [tr("file_name"), tr("kind"), tr("size"), tr("modified")]
    .map((/** @type {any} */ label, /** @type {any} */ index) => `<span${index === column ? ` aria-sort="${direction}"` : ""}>${escapeHtml(label)}</span>`)
    .join("");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "finder-sort-direction";
  button.dataset.direction = direction;
  button.setAttribute("aria-pressed", String(reversed));
  button.setAttribute("aria-label", tr("finder_sort_reverse"));
  button.title = tr("finder_sort_reverse");
  if (interactive) {
    button.addEventListener("click", (/** @type {any} */ event) => {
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

/**
 * @param {any} [grid]
 * @param {any} [mode]
 * @returns {any}
 */
function setFinderViewClasses(grid, mode) {
  const normalized = normalizeFinderViewMode(mode);
  grid.classList.toggle("finder-list", isFinderListMode(normalized));
  grid.classList.toggle("finder-grid", isFinderIconMode(normalized));
  grid.classList.toggle("finder-small-icons", normalized === "small-icon");
  if (isFinderListMode(normalized)) grid.dataset.sortedColumn = String(finderSortedColumn(normalized));
  else delete grid.dataset.sortedColumn;
}

/**
 * @param {any} [win]
 * @param {any} [mode]
 * @returns {any}
 */
function updateFinderViewButtons(win, mode) {
  const controlMode = finderViewControlMode(mode);
  win?.querySelectorAll(".view-btn").forEach((/** @type {any} */ btn) => {
    btn.classList.toggle("is-active", btn.dataset.view === controlMode);
  });
}

/**
 * @param {any} [name]
 * @returns {any}
 */
function isDefaultFolderName(name) {
  return ["General", "通用"].includes((name || "").trim());
}

/**
 * @param {any} [name]
 * @returns {any}
 */
function displayFolderName(name) {
  return isDefaultFolderName(name) ? tr("default_folder") : name;
}

function preferredFolderName() {
  const folder = getSelectedFolder() || getProjectFolders()[0];
  return folder ? displayFolderName(folder.name) : tr("default_folder");
}

function getSelectedFolder() {
  if (selectedFolderId === "all") return null;
  return getProjectFolders().find((/** @type {any} */ folder) => folder.id === selectedFolderId) || null;
}

/**
 * @param {any} [folderId]
 * @param {any} [projectId]
 * @returns {any}
 */
function getFolderPath(folderId, projectId = activeProjectId) {
  const folders = chatFolders.filter((/** @type {any} */ folder) => folder.projectId === projectId);
  const byId = new Map(folders.map((/** @type {any} */ folder) => [folder.id, folder]));
  /** @type {any[]} */
  const path = [];
  let folder = byId.get(folderId);
  const seen = new Set();

  while (folder && !seen.has(folder.id)) {
    seen.add(folder.id);
    path.unshift(displayFolderName(folder.name));
    folder = folder.parentId ? byId.get(folder.parentId) : null;
  }

  return path;
}

/**
 * @param {any} [baseName]
 * @param {any} [parentId]
 * @param {any} [projectId]
 * @returns {any}
 */
function nextAvailableFolderName(baseName, parentId = null, projectId = activeProjectId) {
  const base = (baseName || tr("new_folder")).trim() || tr("new_folder");
  const canonicalBase = isDefaultFolderName(base) ? "General" : base;
  const siblings = chatFolders
    .filter((/** @type {any} */ folder) => folder.projectId === projectId && (folder.parentId || null) === (parentId || null))
    .map((/** @type {any} */ folder) => displayFolderName(folder.name).trim().toLowerCase());

  const displayBase = displayFolderName(canonicalBase);
  if (!siblings.includes(displayBase.toLowerCase())) return canonicalBase;

  let index = 2;
  while (siblings.includes(`${displayBase} ${index}`.toLowerCase())) {
    index += 1;
  }
  return `${displayBase} ${index}`;
}

/**
 * @param {any} [name]
 * @param {any} [parentId]
 * @returns {any}
 */
function createFinderFolder(name = tr("new_folder"), parentId = selectedFolderId === "all" ? null : selectedFolderId) {
  ensureActiveProject();
  const normalizedParentId = parentId && getProjectFolders().some((/** @type {any} */ folder) => folder.id === parentId) ? parentId : null;
  const folderName = nextAvailableFolderName(name, normalizedParentId);
  const now = new Date().toISOString();
  const folder = {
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

/**
 * @param {any} [projectId]
 * @returns {Promise<any>}
 */
async function getStoredProjectReferences(projectId) {
  const references = await window.AISystem6StoragePort.referencesForProject(projectId);
  const normalized = references.map((/** @type {any} */ reference) => normalizeProjectReferenceForStorage(reference));
  const needsMigration = normalized.filter((/** @type {any} */ item, /** @type {any} */ index) => item !== references[index]);
  if (needsMigration.length) {
    await Promise.all(needsMigration.map((/** @type {any} */ item) => putStoredProjectReference(item)));
  }
  return normalized;
}

/**
 * @param {any} [reference]
 * @returns {Promise<any>}
 */
async function putStoredProjectReference(reference) {
  await window.AISystem6StoragePort.put(
    referenceStoreName,
    normalizeProjectReferenceForStorage(reference)
  );
}

/**
 * @param {any} [reference]
 * @returns {any}
 */
function normalizeProjectReferenceForStorage(reference) {
  if (!reference || typeof reference !== "object") return reference;
  if (reference.embeddingModel !== "deepseek-embed") return reference;
  return {
    ...reference,
    embeddingModel: "local-embedding",
  };
}

/**
 * @param {any} [referenceId]
 * @returns {Promise<any>}
 */
async function deleteStoredProjectReference(referenceId) {
  await window.AISystem6StoragePort.delete(referenceStoreName, referenceId);
}

// ----- the Basin's line-network plans (transitPlans, new schema) ------------
//
// A plan is written by Rootline when the planner saves one, and read by
// Bonsai City when the mayor lays it. A city with no id yet (nothing saved)
// has plans whose `cityId` is null; IndexedDB will not index a null key, so
// those are read through the store itself rather than the index.

/**
 * @param {any} [cityId]
 * @returns {Promise<any>}
 */
async function listStoredTransitPlans(cityId) {
  const key = typeof cityId === "string" && cityId ? cityId : null;
  const records = key
    ? await window.AISystem6StoragePort.transitPlansForCity(key)
    : await window.AISystem6StoragePort.getAll(transitPlansStoreName);
  return (records || []).filter((/** @type {any} */ record) => record && (key ? record.cityId === key : !record.cityId));
}

/**
 * @param {any} [record]
 * @returns {Promise<any>}
 */
async function putStoredTransitPlan(record) {
  if (!record || typeof record.id !== "string" || !record.id) throw new Error("transit-plan-required-id");
  await window.AISystem6StoragePort.put(transitPlansStoreName, record);
  return record;
}

/**
 * @param {any} [id]
 * @returns {Promise<any>}
 */
async function deleteStoredTransitPlan(id) {
  await window.AISystem6StoragePort.delete(transitPlansStoreName, id);
}

/**
 * @param {any} [text]
 * @returns {Promise<any>}
 */
async function hashText(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((/** @type {any} */ byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * @param {any} [sections]
 * @returns {any}
 */
function normalizeOutlineSections(sections) {
  const normalized = (sections || [])
    .map((/** @type {any} */ section) => String(section || "").replace(/\s+/g, " ").trim())
    .filter(Boolean);

  return normalized.length ? normalized : [defaultOutlineSection];
}

/**
 * @param {any} [value]
 * @returns {any}
 */
function plainOutlineBlocks(value) {
  const raw = String(value || "").replace(/\r\n?/g, "\n").trim();
  if (!raw) return [];
  const blocks = raw.split(/\n\s*\n+/).map((/** @type {any} */ block) => block.trim()).filter(Boolean);
  return blocks.length ? blocks : [raw];
}

/**
 * @param {any} [block]
 * @param {any} [index]
 * @returns {any}
 */
function plainOutlineBlockTitle(block, index = 0) {
  const line = String(block || "")
    .split("\n")
    .map((/** @type {any} */ part) => part
      .replace(/^[-*+]\s+/, "")
      .replace(/^\d+[.)、]\s*/, "")
      .replace(/^#{1,6}\s+/, "")
      .replace(/\s+/g, " ")
      .trim())
    .find(Boolean);
  if (!line) return index === 0 ? defaultOutlineSection : `${defaultOutlineSection} ${index + 1}`;
  return line.length > 48 ? `${line.slice(0, 48).trim()}...` : line;
}

/**
 * @param {any} [value]
 * @returns {any}
 */
function extractOutlineSections(value) {
  if (Array.isArray(value)) {
    return normalizeOutlineSections(value);
  }

  const raw = String(value || "").trim();
  if (!raw) return [defaultOutlineSection];

  const markdownSections = parseMarkdownDocument(raw).outlineItems;
  if (markdownSections.length) return normalizeOutlineSections(markdownSections);

  return normalizeOutlineSections(plainOutlineBlocks(raw).map((/** @type {any} */ block, /** @type {any} */ index) => plainOutlineBlockTitle(block, index)));
}

/**
 * @param {any} [sections]
 * @returns {any}
 */
function serializeOutlineSections(sections) {
  return normalizeOutlineSections(sections)
    .map((/** @type {any} */ section) => `## ${section}`)
    .join("\n");
}

/**
 * @param {any} [value]
 * @returns {any}
 */
function normalizeHkrrIntent(value) {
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

/**
 * @param {any} [body]
 * @returns {any}
 */
function parseOutlineHkrrMetadata(body = "") {
  const text = String(body || "");
  const intent = normalizeHkrrIntent((text.match(/^\s*HKRR\s+intent\s*[:：]\s*(.+)$/im) || [])[1]);
  const note = ((text.match(/^\s*(?:说明|Note)\s*[:：]\s*(.+)$/im) || [])[1] || "").trim();
  return { intent, note };
}

/**
 * @param {any} [body]
 * @returns {any}
 */
function stripOutlineHkrrMetadata(body = "") {
  return String(body || "")
    .split(/\r?\n/)
    .filter((/** @type {any} */ line) => !/^\s*(?:HKRR\s+intent|说明|Note)\s*[:：]/i.test(line))
    .join("\n")
    .trim();
}

/**
 * @param {any} [intent]
 * @param {any} [note]
 * @returns {any}
 */
function outlineHkrrMetadataMarkdown(intent = "", note = "") {
  /** @type {any[]} */
  const lines = [];
  if (intent) lines.push(`HKRR intent: ${intent}`);
  if (note) lines.push(`说明：${note}`);
  return lines.join("\n");
}

/**
 * @param {any} [blocks]
 * @returns {any}
 */
function normalizeOutlineDraftBlocks(blocks) {
  const normalized = (blocks || []).map((/** @type {any} */ block, /** @type {any} */ index) => {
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
      sourceOutlineIndex: Number.isFinite(Number(block?.index)) ? Number(block.index) : index,
    };
  }).filter(Boolean);

  return normalized.length
    ? normalized
    : [{ title: defaultOutlineSection, id: "", body: "", sourceMarkdown: "", sourceOutlineIndex: 0 }];
}

/**
 * @param {any} [sections]
 * @returns {any}
 */
function outlineDraftBlocksFromSections(sections) {
  return normalizeOutlineSections(sections).map((/** @type {any} */ section, /** @type {any} */ index) => ({
    title: stripMarkdownSectionId(section),
    id: markdownSectionId(section),
    body: "",
    sourceMarkdown: `## ${section}`,
    sourceOutlineIndex: index,
  }));
}

/**
 * @param {any} [value]
 * @returns {any}
 */
function plainOutlineDraftBlocks(value) {
  return plainOutlineBlocks(value).map((/** @type {any} */ block, /** @type {any} */ index) => {
    const title = plainOutlineBlockTitle(block, index);
    return {
      title,
      body: block,
      sourceMarkdown: `## ${title}\n\n${block}`,
      sourceOutlineIndex: index,
    };
  });
}

/**
 * @param {any} [value]
 * @param {any} [index]
 * @param {any} [nextBody]
 * @returns {any}
 */
function replacePlainOutlineBlock(value, index = 0, nextBody = "") {
  const blocks = plainOutlineBlocks(value);
  if (!blocks.length) return String(nextBody || "").trim();

  const targetIndex = Math.max(0, Math.min(blocks.length - 1, Number(index) || 0));
  blocks[targetIndex] = String(nextBody || "").trim();
  return blocks.filter(Boolean).join("\n\n");
}

/**
 * @param {any} [markdown]
 * @param {any} [index]
 * @param {any} [nextBody]
 * @returns {any}
 */
function replaceOutlineDraftBlockBody(markdown, index = 0, nextBody = "") {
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

/**
 * @param {any} [value]
 * @returns {any}
 */
function extractOutlineDraftBlocks(value) {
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

function createWritingSurfaceState() {
  return {
    questionSheet: { type: "questionSheet", upstream: [], downstream: ["outline"], compactTeachText: true },
    outline: { type: "outline", upstream: ["questionSheet"], downstream: ["sectionDrafts"], compactTeachText: true },
    sectionDrafts: { type: "sectionDrafts", upstream: ["outline"], downstream: ["teachText"], compactTeachText: true },
    teachText: { type: "teachText", upstream: ["questionSheet", "outline", "sectionDrafts"], downstream: ["claimCheck", "projectCd"], compactTeachText: false },
    claimCheck: { type: "claimCheck", upstream: ["teachText"], downstream: ["projectCd"], compactTeachText: false },
    projectCd: { type: "projectCd", upstream: ["teachText", "claimCheck"], downstream: [], compactTeachText: false },
  };
}

/**
 * @param {any} [project]
 * @returns {any}
 */
function normalizeWritingSurfaceState(project) {
  if (!project) return createWritingSurfaceState();

  const defaults = createWritingSurfaceState();
  const existing = project.writingSurfaces || {};
  project.writingSurfaces = writingSurfaceOrder.reduce((/** @type {any} */ surfaces, /** @type {any} */ key) => {
    surfaces[key] = {
      .../** @type {Record<string, any>} */ (defaults)[key],
      ...(existing[key] || {}),
      type: key,
    };
    return surfaces;
  }, {});
  return project.writingSurfaces;
}

/**
 * @param {any} [project]
 * @param {any} [markdown]
 * @returns {any}
 */
function setProjectOutlineMarkdown(project, markdown) {
  if (!project) return [defaultOutlineSection];

  const outline = String(markdown || "").trim();
  const sections = extractOutlineSections(outline);
  project.outline = outline;
  project.outlineSections = sections;
  return sections;
}

/**
 * @param {any} [project]
 * @returns {any}
 */
function getProjectOutlineSections(project) {
  if (!project) return [defaultOutlineSection];

  const sections = project.outline !== undefined
    ? extractOutlineSections(project.outline)
    : normalizeOutlineSections(project.outlineSections);

  project.outlineSections = sections;
  if (project.outline === undefined) project.outline = serializeOutlineSections(sections);
  return sections;
}

/**
 * @param {any} [project]
 * @returns {any}
 */
function getProjectOutlineDraftBlocks(project) {
  if (!project) return outlineDraftBlocksFromSections([defaultOutlineSection]);
  return extractOutlineDraftBlocks(project.outline !== undefined ? project.outline : project.outlineSections);
}

/**
 * @param {any} [name]
 * @returns {any}
 */
function createProjectRecord(name) {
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

/**
 * @param {any} [project]
 * @returns {any}
 */
function normalizeProjectDiskName(project) {
  if (!project) return false;
  const name = String(project.name || "").trim();
  if (!name) {
    project.name = getDefaultProjectName();
    project.updatedAt = project.updatedAt || new Date().toISOString();
    return true;
  }
  return false;
}

function getActiveProject() {
  if (!isProjectMounted) return null;
  return projects.find((/** @type {any} */ project) => project.id === activeProjectId) || projects[0] || null;
}

function getSelectedProject() {
  return projects.find((/** @type {any} */ project) => project.id === selectedProjectId)
    || projects.find((/** @type {any} */ project) => project.id === activeProjectId)
    || projects[0]
    || null;
}

function ensureActiveProject() {
  let changed = false;
  if (!projects.length) {
    projects.push(createProjectRecord(getDefaultProjectName()));
    isProjectMounted = true;
    changed = true;
  }

  if (startupProjectId && !projects.some((/** @type {any} */ project) => project.id === startupProjectId)) {
    startupProjectId = null;
    startupProjectPinned = false;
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
    && projects.some((/** @type {any} */ project) => project.id === activeProjectId)) {
    startupProjectId = activeProjectId;
    changed = true;
  }

  if (!startupProjectId) {
    startupProjectId = projects[0]?.id || "";
    changed = true;
  }

  if (!projects.some((/** @type {any} */ project) => project.id === activeProjectId)) {
  activeProjectId = startupProjectId || projects[0]?.id || "";
  }

  if (!selectedProjectId || !projects.some((/** @type {any} */ project) => project.id === selectedProjectId)) {
    selectedProjectId = activeProjectId;
  }

  const attachmentsByProjectId = new Map();
  chatFiles.forEach((/** @type {any} */ file) => {
    if (file?.type !== "text" || !Array.isArray(file.imageAttachments) || !file.imageAttachments.length) return;
    const projectId = file.projectId || activeProjectId || startupProjectId;
    if (!projectId) return;
    if (!attachmentsByProjectId.has(projectId)) attachmentsByProjectId.set(projectId, []);
    attachmentsByProjectId.get(projectId).push(...normalizeImageAttachments(file.imageAttachments));
  });

  // Migration: Ensure all projects have pipeline fields
  projects.forEach((/** @type {any} */ project) => {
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
    const byId = new Map();
    mergedAttachments.forEach((/** @type {any} */ attachment) => {
      if (!byId.has(attachment.id)) byId.set(attachment.id, attachment);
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
  chatFolders.forEach((/** @type {any} */ folder) => {
    if (folder.parentId === undefined) folder.parentId = null;
  });
  chatFiles.forEach((/** @type {any} */ file) => {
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

/**
 * @param {any} [item]
 * @returns {any}
 */
function isInActiveProject(item) {
  return isProjectMounted && item?.projectId === activeProjectId;
}

/** @returns {any[]} */
function getProjectFolders() {
  return chatFolders.filter(isInActiveProject);
}

/** @returns {any[]} */
function getProjectFiles() {
  return chatFiles.filter(isInActiveProject);
}

/** @returns {any[]} */
function getProjectScraps() {
  return scraps.filter(isInActiveProject);
}

/** @returns {any[]} */
function getProjectTrashItems() {
  return trashItems.filter(isInActiveProject);
}

/** @returns {any[]} */
function getProjectReferenceChunks() {
  if (!isProjectMounted || !activeProjectId) return [];
  return projectReferences
    .filter((/** @type {any} */ reference) => reference.projectId === activeProjectId)
    .filter((/** @type {any} */ reference) => reference.enabled !== false)
    .flatMap((/** @type {any} */ reference) =>
      (reference.chunks || []).map((/** @type {any} */ chunk, /** @type {any} */ index) => ({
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

function getMountedTextDiskChunks() {
  if (!isProjectMounted || mountedTextDisk.projectId !== activeProjectId) return [];
  return ragChunks.filter((/** @type {any} */ chunk) => chunk.projectId === activeProjectId && !chunk.fromProjectReference);
}

function hasMountedFileDiskContext() {
  return getMountedTextDiskChunks().length > 0;
}

/**
 * @param {any} [projectId]
 * @returns {any}
 */
/** @returns {any[]} */
function getProjectCdItems(projectId = activeProjectId) {
  if (!isProjectMounted || !projectId) return [];
  return projectCdItems.filter((/** @type {any} */ item) => item.projectId === projectId);
}

function syncWritingToolsShadeToggle() {
  if (!writingToolsPanelEl) return;
  const expanded = !writingToolsPanelEl.classList.contains("is-shaded");
  writingToolsPanelEl.setAttribute("aria-expanded", String(expanded));
  if (writingToolsShadeToggleEl) {
    writingToolsShadeToggleEl.setAttribute("aria-expanded", String(expanded));
    writingToolsShadeToggleEl.setAttribute("aria-label", tr(expanded ? "collapse_tools" : "expand_tools"));
  }
}

function toggleWritingToolsShade() {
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
function syncWritingFlowClosed() {
  const closed = Boolean(writingToolsPanelEl?.classList.contains("is-closed"));
  document.querySelector('[data-action="show-writing-flow"]')?.classList.toggle("is-hidden", !closed);
}

/**
 * @param {any} [closed]
 * @returns {any}
 */
function setWritingFlowClosed(closed) {
  if (!writingToolsPanelEl) return;
    if (closed && writingToolsPanelEl.contains(document.activeElement)) /** @type {any} */ (document.activeElement).blur();
  writingToolsPanelEl.classList.toggle("is-closed", Boolean(closed));
  syncWritingFlowClosed();
  window.AISystem6WorkingSession.scheduleWorkingSessionSave();
}

/**
 * @param {any} [open]
 * @returns {any}
 */
function setComposeToolsMenu(open) {
  if (!composeToolsMenuEl || !composeToolsToggleButton) return;
  composeToolsMenuEl.classList.toggle("is-hidden", !open);
  composeToolsToggleButton.setAttribute("aria-expanded", String(open));
}

function closeComposeToolsMenu() {
  setComposeToolsMenu(false);
}

function toggleComposeToolsMenu() {
  const isOpen = composeToolsMenuEl && !composeToolsMenuEl.classList.contains("is-hidden");
  setComposeToolsMenu(!isOpen);
  if (!isOpen) {
    requestAnimationFrame(() => {
  /** @type {any} */ (composeToolsMenuEl?.querySelector('button[role="menuitem"]:not(.is-hidden):not([hidden]):not(:disabled)'))?.focus();
    });
  }
}

function removeProjectReferenceChunks() {
  for (let index = ragChunks.length - 1; index >= 0; index -= 1) {
    if (ragChunks[index].fromProjectReference) {
      ragChunks.splice(index, 1);
    }
  }
}

function mountProjectReferenceChunks() {
  removeProjectReferenceChunks();
  ragChunks.push(...getProjectReferenceChunks());
}

/**
 * @param {any} [projectId]
 * @returns {any}
 */
function assignProjectScope(projectId) {
  chatFolders.forEach((/** @type {any} */ folder) => {
    if (!folder.projectId) folder.projectId = projectId;
  });
  chatFiles.forEach((/** @type {any} */ file) => {
    if (!file.projectId) file.projectId = projectId;
  });
  scraps.forEach((/** @type {any} */ scrap) => {
    if (!scrap.projectId) scrap.projectId = projectId;
  });
  trashItems.forEach((/** @type {any} */ item) => {
    if (!item.projectId) item.projectId = projectId;
    if (item.originalData && !item.originalData.projectId) {
      item.originalData.projectId = item.projectId;
    }
  });
  projectCdItems.forEach((/** @type {any} */ item) => {
    if (!item.projectId) item.projectId = projectId;
  });
}

/**
 * @param {any} [targetPopover]
 * @returns {any}
 */
function renderProjectSwitcher(targetPopover = projectSwitcherPopoverEl) {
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
    projects.forEach((/** @type {any} */ project) => {
      const isCurrent = isProjectMounted && project.id === activeProjectId;
      const fileCount = chatFiles.filter((/** @type {any} */ file) => file.projectId === project.id).length;
      const scrapCount = scraps.filter((/** @type {any} */ scrap) => scrap.projectId === project.id).length;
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

function openProjectSwitcherForStartup() {
  projectSwitcherStartupPickMode = true;
  renderProjectSwitcher();
  closeMenus();
  const menu = projectSwitcherButton?.closest(".menu");
  if (!menu) return;
  menu.classList.add("is-open");
  if (typeof positionOpenMenu === "function") positionOpenMenu(menu);
  setStatus(tr("choose_startup_disk"));
}

/**
 * @param {any} [projectId]
 * @returns {any}
 */
function handleProjectSwitcherChoice(projectId) {
  if (projectSwitcherStartupPickMode) {
    projectSwitcherStartupPickMode = false;
    setStartupProject(projectId);
    renderProjectSwitcher();
    return;
  }
  switchProject(projectId);
}

function updateProjectLabels() {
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
    const currentProjectIcon = /** @type {any} */ (currentProjectLabelEl.closest(".desktop-icon"));
    currentProjectIcon?.classList.remove("is-hidden");
    currentProjectIcon?.setAttribute("aria-hidden", "false");
    currentProjectIcon?.setAttribute("title", name);
    if (project && currentProjectIcon) {
      /** @type {any} */ (currentProjectIcon).dataset.projectId = project.id;
      currentProjectIcon.dataset.dropTarget = "project";
    } else if (currentProjectIcon) {
      delete /** @type {any} */ (currentProjectIcon).dataset.projectId;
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
/**
 * @param {any} [text]
 * @param {any} [now]
 * @returns {any}
 */
function projectHandDateDay(text, now = Date.now()) {
  const match = String(text || "").trim().match(/^(?:(\d{4})\s*[-/年]\s*)?(\d{1,2})\s*[-/月]\s*(\d{1,2})\s*日?$/);
  if (!match) return null;
  const month = Number(match[2] || 0) - 1;
  const at = new Date(Date.UTC(match[1] ? Number(match[1]) : new Date(now).getFullYear(), month, Number(match[3] || 0)));
  return at.getUTCMonth() === month && at.getUTCDate() === Number(match[3] || 0) ? Number(at) / 864e5 : null;
}

/**
 * @param {any} [now]
 * @returns {any}
 */
function projectTodayDay(now = Date.now()) {
  const today = new Date(now);
  return Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 864e5;
}

/**
 * @param {any} [project]
 * @param {any} [now]
 * @returns {any}
 */
function projectDiskAtRisk(project, now = Date.now()) {
  const plan = project?.clioProject;
  if (!plan) return false;
  const today = projectTodayDay(now);
  const tasks = plan.tasks || {};
  const handoff = projectHandDateDay(tasks.projectCd?.date, now);
  if (handoff !== null && !tasks.projectCd?.done && handoff - today <= PROJECT_DISK_HANDOFF_WARN_DAYS) return true;
  return [...Object.values(tasks), ...(plan.ownTasks || [])].some((/** @type {any} */ task) => {
    const due = task && !task.done ? projectHandDateDay(task.date, now) : null;
    return due !== null && due < today;
  });
}

// The mark itself: the diamond — the classic "this one has something in it"
// figure the Writing Flow palette already uses — put on when the fact holds
// and taken off when it stops holding. It goes at the front of the icon so
// `lastChild` stays the disk's name label. Balloon Help says it in words.
/**
 * @param {any} [icon]
 * @param {any} [project]
 * @returns {any}
 */
function applyProjectDiskRiskMark(icon, project) {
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
let finderPlacementVersion = 0;
/**
 * @param {any} [name]
 * @returns {any}
 */
function restoreFinderWindowState(name) { window.AISystem6FinderOps?.restoreWindowState(name); }
/**
 * @param {any} [name]
 * @returns {any}
 */
function saveFinderWindowState(name) { if (/^(projects|documents)$/.test(name)) finderCommand("window-state", { name }); }
/** @param {...any} args */
function syncFinderWindow(...args) { ensureFinderOpsModule().then(() => /** @type {any} */ (window.AISystem6FinderOps).syncWindow(...args), () => {}); }

function renderProjectDiskDesktopIcons() {
  const column = currentProjectLabelEl?.closest(".icon-column");
  const mountedIcon = currentProjectLabelEl?.closest(".desktop-icon");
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
    ? projects.filter((/** @type {any} */ project) => !project.archived && project.id !== mountedId)
    : [];
  const drawn = new Map(
    [...column.querySelectorAll("[data-ejected-project-id]")].map((/** @type {any} */ icon) => [icon.dataset.ejectedProjectId, icon]),
  );

  let previous = mountedIcon;
  ejected.forEach((/** @type {any} */ project) => {
    let icon = drawn.get(project.id);
    if (icon) {
      drawn.delete(project.id);
    } else {
      icon = document.createElement("button");
      icon.type = "button";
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
      icon.firstChild.setAttribute("data-system-icon", "projectDisk");
      icon.firstChild.setAttribute("aria-hidden", "true");
    }
    icon.lastChild.textContent = projectDisplayName(project);
    icon.setAttribute("title", tr("ejected_project_disk", projectDisplayName(project)));
    applyProjectDiskRiskMark(icon, project);
    previous.after(icon);
    previous = icon;
  });

  applyProjectDiskRiskMark(mountedIcon, mountedId ? projects.find((/** @type {any} */ project) => project.id === mountedId) : null);
  drawn.forEach((/** @type {any} */ icon) => icon.remove());
  if (typeof hydrateSystemIcons === "function") hydrateSystemIcons(/** @type {any} */ (column));
  if (!window.AISystem6FinderDesk && mountedId && [...chatFiles, ...chatFolders].some((/** @type {any} */ item) => item.placement?.desktop)) window.AISystem6LazyLoader.ensureFinderDeskModule().catch(() => {});
  window.AISystem6FinderDesk?.sync?.();
}

/**
 * @param {any} [button]
 * @param {any} [visible]
 * @returns {any}
 */
function setProjectDiskActionVisible(button, visible) {
  if (!button) return;
  button.hidden = !visible;
}

function updateProjectDiskActionVisibility() {
  const selectedProject = getSelectedProject();
  const rebuildArticleButton = document.querySelector('[data-action="open-rebuild-flow"]');
  const duplicateProjectButton = document.querySelector('[data-action="duplicate-project-disk"]');
  const archiveProjectButton = document.querySelector('[data-action="archive-project-disk"]');

  setProjectDiskActionVisible(rebuildArticleButton, !!getActiveProject());
  setProjectDiskActionVisible(duplicateProjectButton, !!selectedProject);
  setProjectDiskActionVisible(archiveProjectButton, !!selectedProject);
}

/**
 * @param {any} [name]
 * @param {any} [ignoreProjectId]
 * @returns {any}
 */
function getProjectNameConflict(name, ignoreProjectId = null) {
  const normalized = name.trim().toLowerCase();
  return projects.find((/** @type {any} */ project) => project.id !== ignoreProjectId && project.name.trim().toLowerCase() === normalized);
}

// Project-wide name dedupe. The folder-scoped twin lives in documents-chat.js
// under the plain name; keeping these apart matters because the concatenated
// bundle keeps only one definition per name, and the two scopes are different.
/**
 * @param {any} [baseName]
 * @param {any} [projectId]
 * @returns {any}
 */
function nextAvailableProjectFileName(baseName, projectId = activeProjectId) {
  const base = (baseName || tr("untitled")).trim() || tr("untitled");
  const names = new Set(
    chatFiles
      .filter((/** @type {any} */ file) => file.projectId === projectId)
      .map((/** @type {any} */ file) => file.name.trim().toLowerCase())
  );
  if (!names.has(base.toLowerCase())) return base;

  let index = 2;
  while (names.has(`${base} ${index}`.toLowerCase())) {
    index += 1;
  }
  return `${base} ${index}`;
}







function getSelectedProjectFinderItem() {
  return window.AISystem6FinderColumns?.selectedItem() || getSelectedProjectRootItem();
}

function getCurrentFinderSelection() {
  const activeWin = document.querySelector(".window.is-active:not(.is-hidden)");
  const activeName = /** @type {any} */ (activeWin)?.dataset.window || "";
  if (typeof getFinderVolumeDefinition === "function" && getFinderVolumeDefinition(activeName)) {
    return getFinderVolumeSelectedItem(activeName);
  }
  if (activeName === "documents") return window.AISystem6DocumentsChat.getSelectedDocumentItem();
  if (finderContainerWindowNames.includes(activeName)) return getSelectedStaticFinderItem(activeName);
  return null;
}

function getCurrentFinderParentId() {
  const activeWin = document.querySelector(".window.is-active:not(.is-hidden)");
  const activeName = /** @type {any} */ (activeWin)?.dataset.window || "";
  if (activeName === "projects" || activeName === "documents") {
    return selectedFolderId === "all" ? null : selectedFolderId;
  }
  return null;
}



/**
 * @param {any} [item]
 * @returns {any}
 */
function getTrashOriginalPath(item) {
  if (!item) return "";
  if (item.originalPath) return item.originalPath;
  if (item.originalType === "file" && item.originalData) return getProjectFolderPathLabel(item.originalData.folderId || null, item.projectId || activeProjectId);
  if (item.originalType === "folder" && item.originalData?.folder) {
    const folder = item.originalData.folder;
    return getProjectFolderPathLabel(folder.parentId || null, item.projectId || activeProjectId);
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









/**
 * @param {any} [root]
 * @returns {any}
 */
function attachCitationJumpHandler(root) {
  if (!root || typeof cycleCitationJump !== "function") return;
  root.querySelectorAll("[data-citation-jump-key]").forEach((/** @type {any} */ el) => {
    el.addEventListener("click", (/** @type {any} */ event) => {
      event.stopPropagation();
      event.preventDefault();
      cycleCitationJump(el.dataset.citationJumpKey);
    });
    el.addEventListener("keydown", (/** @type {any} */ event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.stopPropagation();
        event.preventDefault();
        cycleCitationJump(el.dataset.citationJumpKey);
      }
    });
  });
}




function renderProjectReferences() {
  window.AISystem6FinderColumns?.sync();
  updateProjectDiskActionVisibility();
}

/**
 * @param {any} [reference]
 * @returns {any}
 */
function getProjectReferenceText(reference) {
  if (!reference) return "";
  return reference.body || (reference.chunks || []).map((/** @type {any} */ chunk) => chunk.content).join("\n\n---\n\n");
}


/**
 * @param {any} [reference]
 * @returns {any}
 */
function openProjectReferenceInReader(reference) {
  if (!reference) return;
  const body = getProjectReferenceText(reference);
  if (!body.trim()) {
    setStatus(tr("reader_file_unavailable"));
    return;
  }
  selectedProjectReferenceId = reference.id;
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
      .map((/** @type {any} */ hit) => hit.sectionTitle || hit.surfaceLabel)
      .filter(Boolean);
    if (labels.length) setStatus(tr("reference_cited_in_list", labels.join("; ")));
  }
}

function openSelectedProjectReference() {
  const reference = projectReferences.find((/** @type {any} */ item) =>
    item.id === selectedProjectReferenceId && item.projectId === activeProjectId
  );
  if (!reference) {
    setStatus(tr("no_reference_selected"));
    return;
  }

  selectedChatFileId = null;
  openTeachTextStateInTab({
    title: reference.name,
        backing: /** @type {any} */ ({ type: "projectReference", id: /** @type {any} */ (reference).id }),
    state: {
      name: String(/** @type {any} */ (reference).name || "").replace(/\.(txt|md|csv|json|js|ts|html|css|xml|log)$/i, ""),
      folder: preferredFolderName(),
      body: getProjectReferenceText(reference),
      statusKey: "viewing_reference",
    },
  });
}

/**
 * @param {any} [referenceIds]
 * @returns {Promise<any>}
 */
async function moveProjectReferencesToTrash(referenceIds) {
  const ids = Array.from(new Set(referenceIds || []));
  if (!ids.length) return;

  const targets = ids
    .map((/** @type {any} */ id) => projectReferences.find((/** @type {any} */ reference) => reference.id === id && reference.projectId === activeProjectId))
    .filter(Boolean);
  if (!targets.length) return;

  /** @type {any[]} */
  const movedNames = [];
  for (const reference of targets) {
  const index = projectReferences.indexOf(/** @type {any} */ (reference));
    if (index === -1) continue;
    projectReferences.splice(index, 1);
    if (typeof purgeContextForTrashedItems === "function") {
  purgeContextForTrashedItems([{ type: "projectReference", id: /** @type {any} */ (reference).id, item: reference }]);
    }
    trashItems.unshift({
      projectId: activeProjectId,
    title: /** @type {any} */ (reference).name,
      body: getProjectReferenceText(reference),
      originalPath: [projectDisplayName(getActiveProject()), tr("project_sources")].filter(Boolean).join(" / "),
      originalType: "projectReference",
      originalData: reference,
    });
    try {
    await deleteStoredProjectReference(/** @type {any} */ (reference).id);
    } catch (error) {
      setStatus(tr("project_reference_error", friendlyErrorDetail(error)));
    }
    movedNames.push(/** @type {any} */ (reference).name);
  }
  AISystem6DeskUndo.trashed(trashItems.slice(0, movedNames.length));

  if (selectedProjectReferenceId && !projectReferences.some((/** @type {any} */ reference) => reference.id === selectedProjectReferenceId)) {
    selectedProjectReferenceId = projectReferences[0]?.id || null;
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
  selectedProjectReferenceId = null;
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
    .sort((/** @type {any} */ a, /** @type {any} */ b) => Number(new Date(b.updatedAt || b.createdAt || 0)) - Number(new Date(a.updatedAt || a.createdAt || 0)))
      .forEach((/** @type {any} */ reference) => projectReferences.push(reference));

    selectedProjectReferenceId = projectReferences[0]?.id || null;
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

function closeProjectScopedWindows() {
  [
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
  ].forEach(/** @type {any} */ (window.AISystem6WindowManager.closeWindow));
}

/**
 * @param {any} [projectId]
 * @returns {any}
 */
function parkConversationInProject(projectId) {
  if (!conversation.length || !projectId) return;

  if (projectId === activeProjectId && getActiveProject()) {
    window.AISystem6DocumentsChat.ensureCurrentConversationFile();
    window.AISystem6DocumentsChat.persistActiveChatFile();
  }
  conversation.length = 0;
  activeChatFileId = null;
  compressedConversationMemory = { text: "", sourceMessages: 0, updatedAt: "" };
  if (typeof renderClioTalkRunAssembly === "function") renderClioTalkRunAssembly();
}

/**
 * @param {any} [projectName]
 * @returns {any}
 */
function resetAssistantForProject(projectName) {
  messagesEl.replaceChildren();
  renderClioTalkWelcome();
  lastAssistantText = "";
  lastUserText = "";
  setStatus(tr("project_opened", projectName));
  if (typeof renderClioTalkRunAssembly === "function") renderClioTalkRunAssembly();
  updateMenuState();
}

function clearProjectTransientState() {
  activeTextFileId = null;
  teachTextFileLabel = "";
  setTeachTextWorkflowState("");
  selectedChatFileId = null;
  selectedScrapId = null;
  selectedScrapIds.clear();
  selectedProjectReferenceId = null;
  selectedProjectCdItemId = null;
  selectedProjectCdItemIds.clear();
  lastClipScrapId = null;
  lastRetrievedContextItems = [];
  claimCitationContextItems = [];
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
})();
