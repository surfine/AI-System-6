// @ts-check
// One view of Project Hard Disk, using its existing IDs, descriptors and
// commands. Shelf entries are personal references, never project contents.
(() => {
  /** @type {any} */
  let root = null;
  let enabled = true;
  /** @type {any} */
  let selected = null;
  let projectSeen = "";
  let generation = 0;
  let switchQueue = Promise.resolve();
  let queued = false;
  const refKey = (/** @type {any} */ ref) => `${ref.kind}:${ref.projectId}:${ref.id}`;
  const active = () => enabled && window.AISystem6Theme.getCurrentTheme() === "nextstep";
  const validRef = (/** @type {any} */ ref) => ref && ["project", "folder", "file", "projectReference"].includes(ref.kind)
    && typeof ref.projectId === "string" && typeof ref.id === "string";
  const shelf = () => /** @type {any[]} */ ((Array.isArray(nextstepFinderPreferences.shelf) ? nextstepFinderPreferences.shelf : []).filter(validRef).slice(0, 128));
  const ref = (/** @type {any} */ kind, /** @type {any} */ item) => ({ kind, projectId: kind === "project" ? item.id : item.projectId, id: item.id });

  /**
   * @param {any} [reference]
   * @returns {any}
   */
  function resolve(reference) {
    if (!validRef(reference)) return null;
    if (reference.kind === "project") return projects.find((/** @type {any} */ item) => item.id === reference.id) || null;
    if (!projects.some((/** @type {any} */ item) => item.id === reference.projectId)) return null;
    const list = reference.kind === "folder" ? chatFolders : reference.kind === "file" ? chatFiles : projectReferences;
    return list.find((/** @type {any} */ item) => item.id === reference.id && item.projectId === reference.projectId) || null;
  }

  /**
   * @param {any} [reference]
   * @returns {any}
   */
  function descriptor(reference) {
    const item = resolve(reference);
    if (!item) return null;
    if (reference.kind === "folder") return getProjectFolderFinderItem(item);
    if (reference.kind === "file") return getProjectFileFinderItem(item);
    if (reference.kind === "projectReference") return getProjectReferenceFinderItem(item);
    return { ...item, type: "project", iconId: "projectDisk", canRename: false, canTrash: false, readOnly: true };
  }

  /**
   * @param {any} [parentId]
   * @returns {any}
   */
  function list(parentId) {
    return [
      ...getProjectFolders().filter((/** @type {any} */ item) => (item.parentId || null) === parentId).map((/** @type {any} */ item) => ref("folder", item)),
      ...getProjectFiles().filter((/** @type {any} */ item) => (item.folderId || null) === parentId).map((/** @type {any} */ item) => ref("file", item)),
      ...(parentId ? [] : projectReferences.filter((/** @type {any} */ item) => item.projectId === activeProjectId && !item.officeFileId).map((/** @type {any} */ item) => ref("projectReference", item))),
    ];
  }

  function path() {
    /** @type {any[]} */
    const result = []; const seen = new Set();
    let folder = getProjectFolders().find((/** @type {any} */ item) => item.id === selectedFolderId);
    while (folder && !seen.has(folder.id)) {
      seen.add(folder.id); result.unshift(ref("folder", folder));
      folder = getProjectFolders().find((/** @type {any} */ item) => item.id === folder.parentId);
    }
    return result;
  }

  /**
   * @param {any} [reference]
   * @returns {any}
   */
  function select(reference) {
    const item = resolve(reference);
    if (!item || reference.projectId !== activeProjectId) return;
    selected = reference;
    if (reference.kind === "folder") selectedFolderId = item.id;
    else selectedFolderId = item.folderId || "all";
    if (reference.kind === "projectReference") {
      selectDocumentItem("projectReference", item.id);
      selectedProjectReferenceId = item.id;
    } else if (reference.kind !== "project") selectDocumentItem(reference.kind, item.id);
    window.AISystem6WindowManager.focusWindow(AISystem6WindowManager.getWindow("projects"));
    if (reference.kind === "folder") schedule();
    else root?.querySelectorAll("[data-ref-key]").forEach((/** @type {any} */ node) => {
      const match = node.dataset.refKey === refKey(reference);
      node.classList.toggle("is-selected", match); node.setAttribute("aria-pressed", String(match));
    });
  }

  /**
   * @param {any} [reference]
   * @returns {Promise<any>}
   */
  async function open(reference) {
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
        clearDocumentSelection(); selectedChatFileId = null; selectedDocumentFolderId = null;
        selectedProjectReferenceId = null; selectedProjectRootItemId = null;
        selectedFolderId = "all"; selected = reference; updateMenuState();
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

  /**
   * @param {any} [reference]
   * @returns {any}
   */
  /** @param {any} reference @returns {any} */
  function pin(reference) {
    const item = descriptor(reference);
    if (!item) return;
    const items = shelf();
    if (!items.some((/** @type {any} */ entry) => refKey(entry) === refKey(reference))) items.push({ ...reference, label: item.name });
    nextstepFinderPreferences.shelf = items;
    scheduleSettingsSave(); schedule();
  }

  /**
   * @param {any} [reference]
   * @returns {any}
   */
  function unpin(reference) {
    nextstepFinderPreferences.shelf = shelf().filter((/** @type {any} */ entry) => refKey(entry) !== refKey(reference));
    scheduleSettingsSave(); schedule();
  }

  /**
   * @param {any} [label]
   * @param {any} [run]
   * @returns {any}
   */
  function button(label, run) {
    const node = document.createElement("button"); node.type = "button"; node.textContent = label;
    node.addEventListener("click", run); return node;
  }

  /** @param {any} reference @param {{ shelfItem?: boolean }} [options] @returns {any} */
  function objectButton(reference, { shelfItem = false } = {}) {
    const item = descriptor(reference);
    const label = item?.name || reference.label || reference.id;
    const node = button(label, (/** @type {any} */ event) => {
      if (shelfItem || reference.kind === "project" || reference.kind === "folder" || event.detail === 0 || event.pointerType === "touch") open(reference);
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
    node.addEventListener("dragstart", (/** @type {any} */ event) => event.dataTransfer.setData("application/x-system6-reference", JSON.stringify(reference)));
    return node;
  }

  /**
   * @param {any} [label]
   * @param {any} [items]
   * @returns {any}
   */
  function column(label, items) {
    const node = document.createElement("section"); node.className = "nextstep-finder-column";
    node.setAttribute("aria-label", label);
    items.forEach((/** @type {any} */ reference) => node.append(objectButton(reference)));
    node.addEventListener("focusin", () => window.refreshFinderContinuationIndicators?.());
    node.addEventListener("keydown", (/** @type {any} */ event) => {
      const choices = /** @type {any[]} */ (Array.from(node.querySelectorAll("button"))); const index = choices.indexOf(document.activeElement);
      const next = event.key === "ArrowDown" ? Math.min(index + 1, choices.length - 1) : event.key === "ArrowUp" ? Math.max(0, index - 1)
        : event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1 : -1;
      if (next >= 0) { event.preventDefault(); choices[next]?.focus(); }
      if (event.key === "ArrowRight") { event.preventDefault(); /** @type {any} */ (document.activeElement)?.click(); }
      if (event.key === "ArrowLeft") { event.preventDefault(); node.previousElementSibling?.querySelector("button")?.focus(); }
    });
    return node;
  }

  function mount() {
    const win = /** @type {any} */ (AISystem6WindowManager.getWindow("projects"));
    if (!win || root) return;
    root = document.createElement("section"); root.className = "nextstep-file-viewer";
    root.setAttribute("aria-label", tr("nextstep_file_viewer"));
    /** @type {any} */ (win.querySelector(".project-disk-content-grid")).append(root);
    const control = button(tr("nextstep_columns"), () => { enabled = true; schedule(); });
    control.className = "btn nextstep-columns-switch";
    control.dataset.i18n = "nextstep_columns";
    /** @type {any} */ (win.querySelector(".view-controls")).append(control);
    win.querySelectorAll(".view-btn").forEach((/** @type {any} */ node) => node.addEventListener("click", () => { const item = selected?.kind === "folder" ? resolve(selected) : null;
      if (item) selectedFolderId = item.parentId || "all";
      enabled = false; schedule(); }));
  }

  function sync() {
    queued = false;
    if (window.AISystem6Theme.getCurrentTheme() === "nextstep") mount();
    if (!root) return;
    const win = /** @type {any} */ (AISystem6WindowManager.getWindow("projects"));
    root.hidden = !active();
    /** @type {any} */ (win.querySelector(".nextstep-columns-switch")).textContent = tr("nextstep_columns");
    /** @type {any} */ (win.querySelector(".nextstep-columns-switch")).hidden = window.AISystem6Theme.getCurrentTheme() !== "nextstep";
    win.classList.toggle("has-nextstep-columns", active());
    if (!active()) return;
    if (projectSeen !== activeProjectId) { selected = null; projectSeen = activeProjectId || ""; }
    const focusedKey = root.contains(document.activeElement) ? /** @type {any} */ (document.activeElement).dataset.refKey : "";
    const oldScroll = root.querySelector(".nextstep-finder-columns")?.scrollLeft || 0;
    root.replaceChildren();
    const shelfNode = document.createElement("div"); shelfNode.className = "nextstep-shelf";
    shelfNode.setAttribute("aria-label", tr("nextstep_shelf"));
    let labelsChanged = false;
    shelf().forEach((/** @type {any} */ reference) => {
      const name = descriptor(reference)?.name;
      if (name && name !== reference.label) { reference.label = name; labelsChanged = true; }
      const entry = document.createElement("div"); entry.append(objectButton(reference, { shelfItem: true }),
        button(tr("nextstep_shelf_remove"), () => unpin(reference))); shelfNode.append(entry);
    });
    if (labelsChanged) scheduleSettingsSave();
    const add = button(tr("nextstep_shelf_add"), () => pin(selected || ref("project", getActiveProject())));
    const addUnavailable = !selected && !getActiveProject();
    // A shelf with nothing to pin is greyed, not silently inert: one reason.
    if (typeof markGrayAffordance === "function") {
      markGrayAffordance(add, addUnavailable, "balloon_nextstep_shelf_needs_item");
    } else {
      add.disabled = addUnavailable;
      if (addUnavailable) add.dataset.balloonHelpDisabled = "balloon_nextstep_shelf_needs_item";
    }
    shelfNode.append(add);
    shelfNode.addEventListener("dragover", (/** @type {any} */ event) => event.preventDefault());
    shelfNode.addEventListener("drop", (/** @type {any} */ event) => {
      event.preventDefault();
      try { const reference = JSON.parse(event.dataTransfer.getData("application/x-system6-reference")); if (validRef(reference)) pin(reference); } catch { /* Unrelated desktop payload. */ }
    });
    const trail = document.createElement("nav"); trail.className = "nextstep-finder-path";
    trail.setAttribute("aria-label", tr("nextstep_path"));
    const project = getActiveProject(); const folders = path();
    if (project) [ref("project", project), ...folders].forEach((/** @type {any} */ reference) => trail.append(objectButton(reference)));
    const columns = document.createElement("div"); columns.className = "nextstep-finder-columns";
    columns.append(column(tr("nextstep_projects"), projects.map((/** @type {any} */ item) => ref("project", item))));
    if (project && isProjectMounted) {
      columns.append(column(project.name, list(null)));
      folders.forEach((/** @type {any} */ reference) => columns.append(column(descriptor(reference)?.name || "", list(reference.id))));
    }
    root.append(shelfNode, trail, columns);
    columns.scrollLeft = oldScroll;
    if (focusedKey) Array.from(root.querySelectorAll("[data-ref-key]")).find((/** @type {any} */ node) => node.dataset.refKey === focusedKey)?.focus({ preventScroll: true });
  }

  function schedule() { if (!queued) { queued = true; queueMicrotask(sync); } }
  document.addEventListener("ai-system6-themechange", schedule);
  window.AISystem6FinderColumns = Object.freeze({ sync: schedule, open, pin, resolve,
    frameHost: (/** @type {any} */ win, /** @type {any} */ axis) => {
      if (!active() || win.dataset.window !== "projects") return null;
      const columns = root?.querySelector(".nextstep-finder-columns");
      return axis === "horizontal" ? columns : document.activeElement?.closest(".nextstep-finder-column") || columns?.lastElementChild;
    },
    selectedItem: () => active() && selected?.projectId === activeProjectId ? descriptor(selected) : null });
})();
