// @ts-check
(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  /** @type {any} */ (window).isStationeryCapableFile = isStationeryCapableFile;
  /** @type {any} */ (window).resolveAliasTarget = resolveAliasTarget;
  /** @type {any} */ (window).replaceAliasWithOriginal = replaceAliasWithOriginal;
// Lazy feature module: Clipping Files and Finder Alias.
//
// Clipping Files are small movable pieces of material saved as project files.
// They are not Scrapbook entries (curated collections) and not File Floppy
// context (temporary mounts) — they are durable objects on the Project Hard
// Disk that can be dragged back into TeachText, ClioTalk, Question Sheet, or
// ClioStage. Aliases are durable pointers to project files, resolved by id so
// moving or renaming the original inside the Project Hard Disk keeps the alias
// working; a deleted or trashed target makes the alias read as broken.
//
// Loaded on demand through ensureFinderObjectsModule(); the floppy budget only
// counts the startup bundle, so the heavy logic lives here.

// Stationery Pad: a project file flagged in Get Info opens as a fresh untitled
// copy instead of the original. The copy keeps the template content and folder,
// but gets a new identity, fresh timestamps, an untitled name, and no source
// relationships that would tie it to the template's provenance.
const stationeryResetFields = [
  "parentChatId",
  "sourceChatId",
  "sourceFileId",
  "sourceDocumentId",
  "claimCheckId",
  "referenceIds",
  "scrapIds",
  "sourceScrapId",
  "sourceReferenceId",
  "projectCdItemId",
  "promptId",
  "promptFolderKind",
];

// The one place that writes the user label. The Get Info picker and the
// suggestion accept button both route through here, so an AI suggestion can
// never write finderLabel directly — it lives in its own field and must be
// adopted by the user first.
/**
 * @param {any} [item]
 * @param {any} [labelId]
 * @returns {any}
 */
function applyFinderLabel(item, labelId) {
  const target = resolveLabelableRecord(item) || item;
  const value = labelId || "";
  target.finderLabel = value;
  if (item && item !== target) item.finderLabel = value;
  target.updatedAt = new Date().toISOString();
  if (item && item !== target && "updatedAt" in item) item.updatedAt = target.updatedAt;
  delete target.finderLabelSuggestion;
  if (item && item !== target && item.finderLabelSuggestion) delete item.finderLabelSuggestion;
  window.AISystem6DeskState.saveDeskState();
  renderDocuments();
  renderProjectDisks();
  renderFinderLabelInfo(item);
}

// Get Info receives live records for files but shallow copies for folders and
// Project Disk items; resolve the backing record so label writes persist.
/**
 * @param {any} [item]
 * @returns {any}
 */
function resolveLabelableRecord(item) {
  if (item?.type === "folder") {
    return chatFolders.find((/** @type {any} */ folder) => folder.id === item.id && isInActiveProject(folder)) || null;
  }
  return chatFiles.find((/** @type {any} */ file) => file.id === item.id && isInActiveProject(file)) || null;
}


// The File Info window is TypeScript:
// packages/desk-islands/src/windows/file-info/window.ts, in the lazy islands
// bundle. This module is lazy too, so the window installs here, when the module
// loads (template §2); its loader brings the islands bundle in first. What
// stays here is the record layer of Finder's objects: clippings, aliases,
// stationery, labels and drag-back insertion.
if (window.AISystem6DeskIslands?.installFileInfoWindow) {
  window.AISystem6DeskIslands.installFileInfoWindow();
}

// N4: an Office document can be a stationery pad too. Its copy duplicates the
// bytes row (below); a text/chat pad keeps the plain in-memory copy it always had.
/**
 * @param {any} [file]
 * @returns {any}
 */
function isStationeryCapableFile(file) {
  return !!file
    && (file.type === "text" || file.type === "chat" || file.type === "office")
    && file.readOnly !== true
    && !String(file.artifactKind || "").trim()
    && isInActiveProject(file);
}

// An Office pad's copy is a NEW document on the Project Hard Disk: its own
// bytes row (same bytes, new row), then its item through the store's commit —
// the N0 order, so a failure leaves neither bytes nor item behind — and its
// own linked text copy, exactly as N0 makes one for a saved document.
/**
 * @param {any} [file]
 * @returns {Promise<any>}
 */
async function createOfficeStationeryCopy(file) {
  if (typeof ensureNativeBinariesModule !== "function") return null;
  await ensureNativeBinariesModule();
  const store = window.AISystem6NativeBinaries;
  if (!store) return null;
  const row = await store.readDocumentBytes(file.nativeDocumentId);
  if (!row) {
    setStatus(tr("clioworks_native_missing", file.name));
    return null;
  }
  const copy = await store.createProjectDocument({
    projectId: file.projectId,
    name: tr("untitled"),
    folderId: file.folderId || null,
    format: file.format,
    bytes: row.bytes,
  });
  if (!copy) return null;
  try { await store.refreshLinkedReference(copy.id, row.bytes); } catch (error) { /* made again on its first save */ }
  return copy;
}

/**
 * @param {any} [file]
 * @returns {any}
 */
function createStationeryCopy(file) {
  if (!isStationeryCapableFile(file) || file.stationery !== true) return null;
  // An Office pad's copy is a real new document (bytes row + committed item),
  // so it is made asynchronously and the caller awaits it.
  if (file.type === "office") return createOfficeStationeryCopy(file);
  const now = new Date().toISOString();
  const copy = structuredClone(file);
  copy.id = crypto.randomUUID();
  copy.name = nextAvailableFileName(tr("untitled"), file.folderId);
  copy.createdAt = now;
  copy.updatedAt = now;
  copy.stationery = false;
  stationeryResetFields.forEach((/** @type {any} */ field) => {
    delete copy[field];
  });
  chatFiles.unshift(copy);
  return copy;
}

/**
 * @param {any} [copy]
 * @returns {any}
 */
function presentStationeryCopy(copy) {
  selectedChatFileId = copy.id;
  selectedDocumentFolderId = null;
  selectedProjectRootItemId = null;
  window.AISystem6DeskState.saveDeskState();
  renderDocuments();
  renderProjectDisks();
  if (copy.type === "text") openTextFile(copy.id);
  else if (copy.type === "chat") openChatFileWindow(copy.id);
  else return openOfficeStationeryCopy(copy);
  setStatus(tr("stationery_copy_created", copy.name));
  return copy;
}

// The pad's copy opens through the same native host the Finder's open uses,
// so it lands in its own editor with its own handle.
/**
 * @param {any} [copy]
 * @returns {Promise<any>}
 */
async function openOfficeStationeryCopy(copy) {
  if (typeof ensureClioWorksLedgerModule === "function") await ensureClioWorksLedgerModule().catch(() => {});
  const host = window.AISystem6ClioWorks;
  if (!host || typeof host.openNativeDocument !== "function") {
    setStatus(tr("clio_write_unavailable"));
    return null;
  }
  const opened = await host.openNativeDocument(copy);
  if (!opened || opened.ok === false) return null;
  setStatus(tr("stationery_copy_created", copy.name));
  return copy;
}

/**
 * @param {any} [file]
 * @returns {any}
 */
function openProjectFileWithStationery(file) {
  const copy = createStationeryCopy(file);
  if (!copy) return null;
  if (copy && typeof copy.then === "function") {
    return copy
      .then((/** @type {any} */ made) => (made ? presentStationeryCopy(made) : null))
      .catch(() => null);
  }
  return presentStationeryCopy(copy);
}

/**
 * @param {any} [text]
 * @returns {any}
 */
function clippingContentHash(text = "") {
  let hash = 2166136261;
  for (const char of String(text)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function createClippingFile(options = {}) {
  if (!getActiveProject()) {
    window.AISystem6WindowManager.openWindow("projects");
    setStatus(tr("no_project_mounted"));
    return null;
  }
  const text = String(options.text || "").trim();
  if (!text) {
    setStatus(tr("select_text_first"));
    return null;
  }
  const now = new Date().toISOString();
  const folderId = options.folderId || null;
  const baseName = String(options.sourceTitle || "").trim() || `${tr("untitled")} Clip`;
  const file = {
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    type: "text",
    artifactKind: "clipping",
    name: nextAvailableFileName(baseName, folderId),
    folderId,
    body: text,
    label: "",
    clipping: {
      sourceType: String(options.sourceType || "selection").trim(),
      sourceTitle: String(options.sourceTitle || "").trim(),
      sourceUrl: String(options.sourceUrl || "").trim(),
      capturedAt: String(options.capturedAt || now),
      before: String(options.before || "").trim(),
      after: String(options.after || "").trim(),
      contentHash: clippingContentHash(text),
      allowQuote: options.allowQuote !== false,
    },
    createdAt: now,
    updatedAt: now,
  };
  chatFiles.unshift(file);
  selectedChatFileId = file.id;
  selectedDocumentFolderId = null;
  selectedProjectRootItemId = null;
  window.AISystem6DeskState.saveDeskState();
  renderDocuments();
  renderProjectDisks();
  setStatus(tr("clipping_created", file.name));
  return file;
}

/**
 * @param {any} [context]
 * @returns {any}
 */
function createClippingFromSelectionContext(context = {}) {
  if (!context?.text) {
    setStatus(tr("select_text_first"));
    return null;
  }
  const folderId = typeof getCurrentFinderParentId === "function" ? getCurrentFinderParentId() : null;
  return createClippingFile({
    text: context.text,
    folderId,
    sourceType: context.surface || "selection",
    sourceTitle: (typeof window.AISystem6SelectionServices?.selectionLabelForContext === "function" ? window.AISystem6SelectionServices.selectionLabelForContext(context) : "") || context.source?.title || "",
    sourceUrl: context.source?.url || "",
    capturedAt: new Date().toISOString(),
    before: context.before || "",
    after: context.after || "",
  });
}

/**
 * @param {any} [target]
 * @param {any} [folderId]
 * @returns {any}
 */
function createAliasFile(target, folderId = null) {
  const source = chatFiles.find((/** @type {any} */ item) => item.id === target?.id && isInActiveProject(item));
  if (!source || (source.type !== "text" && source.type !== "chat")) return null;
  const now = new Date().toISOString();
  const alias = {
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    type: "alias",
    name: `${source.name} alias`,
    folderId: folderId !== null ? folderId : source.folderId || null,
    aliasTarget: { kind: "file", id: source.id },
    createdAt: now,
    updatedAt: now,
  };
  chatFiles.unshift(alias);
  return alias;
}

/**
 * @param {any} [file]
 * @param {any} [depth]
 * @returns {any}
 */
function resolveAliasTarget(file, depth = 0) {
  if (!file || file.type !== "alias" || depth > 6) return null;
  const alias = file.aliasTarget;
  if (!alias) return null;
  if (alias.kind === "scrap") {
    // Scrapbook entries are an endpoint: aliases never chain through them.
    return scraps.find((/** @type {any} */ item) => item.id === alias.id && isInActiveProject(item)) || null;
  }
  if (alias.kind === "reference") {
    // Project references are an endpoint too; the backup layer's alias
    // whitelist ("file" | "scrap" | "reference") matches these three kinds.
    return projectReferences.find((/** @type {any} */ item) => item.id === alias.id && item.projectId === activeProjectId) || null;
  }
  if (alias.kind !== "file") return null;
  const target = chatFiles.find((/** @type {any} */ item) => item.id === alias.id && isInActiveProject(item)) || null;
  if (!target) return null;
  return target.type === "alias" ? resolveAliasTarget(target, depth + 1) : target;
}

// Content-consumption resolution: Droplets, ClioTalk attachments, and other
// surfaces that read a document's body resolve an Alias to its original
// before consuming it. Finder operations (Rename, Get Info, Trash, moves)
// keep operating on the Alias record itself. Scrapbook and Project Reference
// aliases are still valid aliases, but they never masquerade as project
// documents, so content consumers get target === null with a
// "non-file-alias" reason. Stationery Pad files are read as templates here —
// no copy is created at this boundary.
/**
 * @param {any} [file]
 * @returns {any}
 */
function resolveProjectFileForUse(file) {
  if (!file) return { selected: null, target: null, reason: "missing" };
  if (file.type !== "alias") {
    return { selected: file, target: file, reason: "" };
  }
  const target = resolveAliasTarget(file);
  if (!target) {
    return { selected: file, target: null, reason: "broken-alias" };
  }
  const targetKind = file.aliasTarget?.kind || "file";
  if (targetKind === "scrap" || targetKind === "reference" || (target.type !== "text" && target.type !== "chat")) {
    return { selected: file, target: null, reason: "non-file-alias" };
  }
  return { selected: file, target, reason: "" };
}

/**
 * @param {any} [file]
 * @returns {any}
 */
function openAliasFile(file) {
  const target = resolveAliasTarget(file);
  if (!target) {
    setStatus(tr("alias_broken", file.name));
    return;
  }
  const targetKind = file.aliasTarget?.kind || "file";
  if (targetKind === "scrap") {
    selectedScrapId = target.id;
    selectedScrapIds.clear();
    selectedScrapIds.add(target.id);
    renderScraps();
    window.AISystem6WindowManager.openWindow("scrapbook");
    return;
  }
  if (targetKind === "reference") {
    selectedProjectReferenceId = target.id;
    if (typeof openProjectReferenceInReader === "function") openProjectReferenceInReader(target);
    return;
  }
  selectedChatFileId = file.id;
  if (typeof openProjectFileWithStationery === "function" && openProjectFileWithStationery(target)) return;
  // Through the shared entry: an alias target resolved a moment ago is still
  // re-checked where the open actually happens.
  if (typeof window.AISystem6ApplicationRegistry?.openProjectObject === "function") {
    window.AISystem6ApplicationRegistry.openProjectObject(target.id, "open");
    return;
  }
  if (target.type === "text") openTextFile(target.id);
  else openChatFileWindow(target.id);
}

// "Replace Original…" materializes the target into the alias record in place,
// so the alias's own id stays stable for anything pointing at it.
/**
 * @param {any} [file]
 * @returns {Promise<any>}
 */
async function replaceAliasWithOriginal(file) {
  const target = resolveAliasTarget(file);
  if (!target) {
    setStatus(tr("alias_broken", file.name));
    return;
  }
  const index = chatFiles.indexOf(file);
  if (index === -1) return;
  const now = new Date().toISOString();
  const copy = structuredClone(target);
  copy.id = file.id;
  copy.name = file.name;
  copy.folderId = file.folderId || null;
  copy.createdAt = file.createdAt;
  copy.updatedAt = now;
  copy.stationery = false;
  delete copy.aliasTarget;
  chatFiles[index] = copy;
  selectedChatFileId = copy.id;
  // The alias record above is only in memory until the desk save actually
  // lands - don't claim it was replaced over a refused write.
  const saved = await window.AISystem6DeskState.saveDeskState();
  renderDocuments();
  renderProjectDisks();
  setStatus(saved ? tr("alias_replaced", copy.name) : tr("alias_replaced_unsaved", copy.name));
}

async function makeAliasForFinderSelection() {
  const item = (typeof getCurrentFinderSelection === "function" ? getCurrentFinderSelection() : null)
    || (typeof getActiveItem === "function" ? getActiveItem() : null);
  if (!item || (item.type !== "text" && item.type !== "chat")) {
    setStatus(tr("make_alias_select_file"));
    return;
  }
  const alias = createAliasFile(item);
  if (!alias) {
    setStatus(tr("make_alias_select_file"));
    return;
  }
  selectedChatFileId = alias.id;
  selectedDocumentFolderId = null;
  selectedProjectRootItemId = null;
  // The alias above is only in memory until the desk save actually lands -
  // don't claim it was created over a refused write.
  const saved = await window.AISystem6DeskState.saveDeskState();
  renderDocuments();
  renderProjectDisks();
  setStatus(saved ? tr("alias_created", alias.name) : tr("alias_created_unsaved", alias.name));
}

/**
 * @param {any} [item]
 * @returns {any}
 */
// Clipping drag-back: dropping a clipping file onto an editable surface
// inserts its text at the drop point. The insertion target follows the drop
// point, not document.activeElement — during a drag the focus is usually still
// on the source window, and routing by focus would drop the material into the
// previous article. That is the mirror image of the writing-route bug recorded
// in .claude/rules/writing-route-internals.md, so it is written down here.
//
// Three surfaces, three insertion forms: TeachText gets the provenance comment,
// Question Sheet stays plain (a messy input area), ClioStage gets an explicit
// blockquote because external material in a deck must read as a citation.
/**
 * @param {any} [dropTarget]
 * @param {any} [dragData]
 * @param {any} [event]
 * @returns {any}
 */
function insertClippingIntoEditor(dropTarget, dragData, event) {
  if (!getActiveProject()) {
    window.AISystem6WindowManager.openWindow("projects");
    setStatus(tr("no_project_mounted"));
    return;
  }
  const surface = dropTarget.dataset.editorSurface || dropTarget.id || "";
  const clipping = findDroppedClipping(dragData);
  if (!clipping || !String(clipping.body || "").trim()) {
    setStatus(tr("clipping_drop_only_clipping"));
    return;
  }
  if (clipping.clipping?.allowQuote === false) {
    setStatus(tr("clipping_drop_no_quote"));
    return;
  }
  const body = String(clipping.body).trim();
  const title = clipping.clipping?.sourceTitle || clipping.name || tr("untitled");
  if (surface === "clioStage") return insertClippingIntoClioStage(body, title);
  if (surface === "questionSheet") return insertClippingIntoQuestionSheet(dropTarget, body, title);
  return insertClippingIntoTechText(dropTarget, clipping, body, title);
}

/**
 * @param {any} [dragData]
 * @returns {any}
 */
function findDroppedClipping(dragData) {
  /** @type {any[]} */
  const ids = [];
  if (Array.isArray(dragData?.items)) {
    dragData.items.filter((/** @type {any} */ item) => item.type === "file").forEach((/** @type {any} */ item) => ids.push(item.id));
  }
  if (dragData?.type === "file" && dragData.id) ids.push(dragData.id);
  for (const id of ids) {
    const file = chatFiles.find((/** @type {any} */ item) => item.id === id && isInActiveProject(item));
    if (file?.artifactKind === "clipping") return file;
  }
  return null;
}

/**
 * @param {any} [dropTarget]
 * @param {any} [clipping]
 * @param {any} [body]
 * @param {any} [title]
 * @returns {any}
 */
function insertClippingIntoTechText(dropTarget, clipping, body, title) {
  if (teachTextBodyInput.readOnly) {
    setStatus(tr("clipping_drop_readonly", tr("section_drafts")));
    return;
  }
  const offset = readDropCaretOffset(dropTarget, teachTextBodyInput);
  teachTextBodyInput.setSelectionRange(offset, offset);
  insertIntoTeachText(body, /** @type {any} */ ({
    title,
    url: clipping.clipping?.sourceUrl || "",
    capturedAt: clipping.clipping?.capturedAt || "",
  }));
  setStatus(tr("clipping_inserted", title));
}

/**
 * @param {any} [dropTarget]
 * @param {any} [body]
 * @param {any} [title]
 * @returns {any}
 */
function insertClippingIntoQuestionSheet(dropTarget, body, title) {
  const offset = readDropCaretOffset(dropTarget, questionSheetBodyInput);
  insertTextAtDropPoint(questionSheetBodyInput, offset, `${body}\n\n${tr("clipping_drop_source_line", title)}`);
  window.AISystem6WritingFlow?.savePipelineData?.();
  window.AISystem6WindowManager.openWindow("questionSheet");
  questionSheetBodyInput.focus();
  setStatus(tr("clipping_inserted", title));
}

/**
 * @param {any} [body]
 * @param {any} [title]
 * @returns {Promise<any>}
 */
async function insertClippingIntoClioStage(body, title) {
  // The deck's state is the window's own; the reader is its one door.
  const deckState = window.AISystem6ClioStage?.auditContext?.().state;
  if (!deckState?.source?.markdown) {
    setStatus(tr("clipping_drop_deck_readonly"));
    return;
  }
  const deckId = deckState.source.sourceItemId || "";
  const deckFile = chatFiles.find((/** @type {any} */ file) => file.id === deckId && file.type === "text" && isInActiveProject(file));
  if (!deckFile) {
    setStatus(tr("clipping_drop_deck_readonly"));
    return;
  }
  const quote = body.split("\n").map((/** @type {any} */ line) => `> ${line}`).join("\n");
  const insertion = `\n\n---\n\n${quote}\n\n${tr("clipping_drop_source_line", title)}`;
  deckFile.body = `${deckFile.body || ""}${insertion}`;
  deckFile.updatedAt = new Date().toISOString();
  deckState.source = { ...deckState.source, markdown: deckFile.body };
  deckState.parsed = parseClioStageMarpDocument(deckFile.body) || deckState.parsed;
  window.AISystem6ClioStage?.load?.(deckState.source);
  if (deckFile.id === activeTextFileId) {
    teachTextBodyInput.value = deckFile.body;
    markTeachTextModified();
    refreshTeachTextDocumentState();
  }
  // The deck file above is already mutated in memory; only claim it landed
  // once the desk save actually confirms it.
  const saved = await window.AISystem6DeskState.saveDeskState();
  renderDocuments();
  setStatus(saved ? tr("clipping_inserted", title) : tr("clipping_inserted_unsaved", title));
}

/**
 * @param {any} [textarea]
 * @param {any} [offset]
 * @param {any} [text]
 * @returns {any}
 */
function insertTextAtDropPoint(textarea, offset, text) {
  const value = textarea.value || "";
  const at = clampOffset(offset, value.length);
  const before = value.slice(0, at);
  const after = value.slice(at);
  const prefix = before && !before.endsWith("\n") ? "\n\n" : "";
  const suffix = after && !text.endsWith("\n") ? "\n\n" : "";
  const inserted = `${prefix}${text}${suffix}`;
  textarea.value = `${before}${inserted}${after}`;
  textarea.setSelectionRange(before.length + inserted.length, before.length + inserted.length);
}

/**
 * @param {any} [dropTarget]
 * @param {any} [textarea]
 * @returns {any}
 */
function readDropCaretOffset(dropTarget, textarea) {
  const stored = Number(dropTarget?.dataset?.dropCaretOffset);
  if (Number.isFinite(stored) && stored >= 0) return Math.floor(stored);
  return textarea?.selectionStart ?? 0;
}

// Dragover support: decide acceptance, place the blinking insertion caret, and
// set the drop effect. Chrome lets us read the payload here, so non-clipping
// drags show no caret; Firefox hides payload data until the drop, so without
// the payload we optimistically accept and validate precisely at the drop.
/**
 * @param {any} [dropTarget]
 * @param {any} [event]
 * @returns {any}
 */
function handleEditorInsertDragOver(dropTarget, event) {
  const surface = dropTarget.dataset.editorSurface || dropTarget.id || "";
  const textarea = surface === "teachtext"
    ? teachTextBodyInput
    : surface === "questionSheet"
      ? questionSheetBodyInput
      : null;
  if (!textarea) {
    if (surface === "clioStage" && event.dataTransfer.types.includes("application/json")) {
      event.dataTransfer.dropEffect = "copy";
    }
    return;
  }
  const dragData = readDragData(event);
  const internalDrag = event.dataTransfer.types.includes("application/json");
  if (dragData && !findDroppedClipping(dragData)) {
    event.dataTransfer.dropEffect = "none";
    clearEditorInsertCaret(dropTarget);
    return;
  }
  if (dragData === null && !internalDrag) {
    event.dataTransfer.dropEffect = "none";
    clearEditorInsertCaret(dropTarget);
    return;
  }
  const offset = textareaDropOffset(textarea, event);
  dropTarget.dataset.dropCaretOffset = String(offset);
  positionDropCaret(dropTarget, textarea, offset);
  event.dataTransfer.dropEffect = "copy";
}

/**
 * @param {any} [event]
 * @returns {any}
 */
function readDragData(event) {
  try {
    const raw = event.dataTransfer.getData("application/json");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * @param {any} [dropTarget]
 * @returns {any}
 */
function clearEditorInsertCaret(dropTarget) {
  const container = dropTarget.closest?.(".teachtext-editor-container") || dropTarget.parentElement;
  container?.querySelector?.(".drop-caret")?.remove();
}

/**
 * @param {any} [textarea]
 * @param {any} [event]
 * @returns {any}
 */
function textareaDropOffset(textarea, event) {
  const value = textarea.value || "";
  const position = typeof document.caretPositionFromPoint === "function"
    ? document.caretPositionFromPoint(event.clientX, event.clientY)
    : null;
  const range = !position && typeof document.caretRangeFromPoint === "function"
    ? document.caretRangeFromPoint(event.clientX, event.clientY)
    : null;
  const node = position?.offsetNode || range?.startContainer || null;
  if (node === textarea) {
    return clampOffset(position ? position.offset : (range?.startOffset || 0), value.length);
  }
  // No caret from the browser (drop over padding or the scrollbar): fall back
  // to the nearest edge of the text so the drop still lands somewhere sane.
  const rect = textarea.getBoundingClientRect();
  if (event.clientY < rect.top) return 0;
  if (event.clientY > rect.bottom) return value.length;
  return clampOffset(textarea.selectionStart ?? 0, value.length);
}

/**
 * @param {any} [offset]
 * @param {any} [length]
 * @returns {any}
 */
function clampOffset(offset, length) {
  const value = Number(offset);
  if (!Number.isFinite(value)) return length;
  return Math.max(0, Math.min(Math.floor(value), length));
}

const dropCaretMirrors = new WeakMap();
/**
 * @param {any} [textarea]
 * @param {any} [offset]
 * @returns {any}
 */
function measureTextareaPoint(textarea, offset) {
  const container = textarea.closest(".teachtext-editor-container") || textarea.parentElement;
  let mirror = dropCaretMirrors.get(textarea);
  if (!mirror) {
    mirror = document.createElement("div");
    mirror.className = "drop-caret-mirror";
    container.append(mirror);
    dropCaretMirrors.set(textarea, mirror);
  }
  const style = window.getComputedStyle(textarea);
  const paddingLeft = parseFloat(style.paddingLeft) || 0;
  const paddingRight = parseFloat(style.paddingRight) || 0;
  const lineHeight = parseFloat(style.lineHeight) || 16;
  mirror.style.fontFamily = style.fontFamily;
  mirror.style.fontSize = style.fontSize;
  mirror.style.lineHeight = style.lineHeight;
  mirror.style.letterSpacing = style.letterSpacing;
  mirror.style.wordSpacing = style.wordSpacing;
  mirror.style.wordBreak = style.wordBreak || "break-word";
  mirror.style.setProperty("--drop-mirror-padding", `${style.paddingTop} ${style.paddingRight} ${style.paddingBottom} ${style.paddingLeft}`);
  mirror.style.setProperty("--drop-mirror-width", `${Math.max(0, textarea.clientWidth - paddingLeft - paddingRight)}px`);
  const span = document.createElement("span");
  span.textContent = `${(textarea.value || "").slice(0, clampOffset(offset, (textarea.value || "").length))}\u200b`;
  mirror.replaceChildren(span);
  const rect = span.getBoundingClientRect();
  return { x: rect.right, y: rect.bottom - lineHeight, lineHeight };
}

/**
 * @param {any} [dropTarget]
 * @param {any} [textarea]
 * @param {any} [offset]
 * @returns {any}
 */
function positionDropCaret(dropTarget, textarea, offset) {
  const container = dropTarget.closest(".teachtext-editor-container") || dropTarget.parentElement;
  if (!container) return;
  let caret = container.querySelector(".drop-caret");
  if (!caret) {
    caret = document.createElement("i");
    caret.className = "drop-caret";
    caret.setAttribute("aria-hidden", "true");
    container.append(caret);
  }
  const point = measureTextareaPoint(textarea, offset);
  const containerRect = container.getBoundingClientRect();
  caret.style.setProperty("--drop-caret-top", `${point.y - containerRect.top}px`);
  caret.style.setProperty("--drop-caret-left", `${point.x - containerRect.left}px`);
  caret.style.setProperty("--drop-caret-height", `${point.lineHeight}px`);
}

window.AISystem6FinderObjects = {
  insertClippingIntoEditor,
  handleEditorInsertDragOver,
  clearEditorInsertCaret,
  resolveProjectFileForUse,
  createClippingFile,
  openProjectFileWithStationery,
  textareaDropOffset,
  positionDropCaret,
  applyFinderLabel,
  createClippingFromSelectionContext,
  openAliasFile,
  makeAliasForFinderSelection,
};

window.AISystem6FinderObjectsLoaded = true;
})();
