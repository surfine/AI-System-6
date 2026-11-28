// @ts-check
(() => {
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  const seamBind = /** @type {any} */ (window).AISystem6SeamHoist ? /** @type {any} */ (window).AISystem6SeamHoist.bind : (/** @type {string} */ name, /** @type {Function} */ fn) => { /** @type {any} */ (window)[name] = fn; };
  Object.defineProperty(window, "clioTalkAttachmentPickerActive", { get: () => clioTalkAttachmentPickerActive, set: (value) => { clioTalkAttachmentPickerActive = value; }, configurable: true });
  seamBind("isClioTalkAttachableProjectFile", isClioTalkAttachableProjectFile);
  seamBind("openDocumentFileOrAttachToClioTalk", openDocumentFileOrAttachToClioTalk);
  seamBind("documentSelectionKey", documentSelectionKey);
  seamBind("clearDocumentSelection", clearDocumentSelection);
  seamBind("getDocumentFolderItem", getDocumentFolderItem);
  seamBind("selectDocumentItemFromEvent", selectDocumentItemFromEvent);
  seamBind("selectDocumentItem", selectDocumentItem);
  seamBind("openSelectedDocumentItem", openSelectedDocumentItem);
  seamBind("withFinderObjects", withFinderObjects);
  seamBind("getDocumentFolderTree", getDocumentFolderTree);
  seamBind("moveDocumentFolderToTrashById", moveDocumentFolderToTrashById);
  seamBind("moveItemsToTrash", moveItemsToTrash);
  seamBind("getDocumentDropFolderName", getDocumentDropFolderName);
  seamBind("isDocumentFolderDescendant", isDocumentFolderDescendant);
  seamBind("handleDropToDocumentFolder", handleDropToDocumentFolder);
  seamBind("getActiveConversationFile", getActiveConversationFile);
  seamBind("ensureProjectMemoryFolder", ensureProjectMemoryFolder);
  seamBind("getProjectMemoryFiles", getProjectMemoryFiles);
  seamBind("createProjectMemoryDraft", createProjectMemoryDraft);
  seamBind("toggleSelectedProjectMemory", toggleSelectedProjectMemory);
  seamBind("confirmDiscardTemporaryClioTalkConversation", confirmDiscardTemporaryClioTalkConversation);
  seamBind("startNewClioTalkConversation", startNewClioTalkConversation);
  seamBind("startTemporaryClioTalkConversation", startTemporaryClioTalkConversation);
  seamBind("discardTemporaryClioTalkConversation", discardTemporaryClioTalkConversation);
  seamBind("cloneClioRunManifest", cloneClioRunManifest);
  seamBind("formatClioTalkRunRecordBody", formatClioTalkRunRecordBody);
  seamBind("saveClioTalkRunRecord", saveClioTalkRunRecord);
  seamBind("editAndResendConversationMessage", editAndResendConversationMessage);
  seamBind("saveClioTalkHarness", saveClioTalkHarness);
  seamBind("runSelectedTaskConfig", runSelectedTaskConfig);
  seamBind("contentHash", contentHash);
  seamBind("viewSelectedTeachTextModificationSuggestionDiff", viewSelectedTeachTextModificationSuggestionDiff);
  seamBind("rejectSelectedTeachTextModificationSuggestion", rejectSelectedTeachTextModificationSuggestion);
  seamBind("acceptSelectedTeachTextModificationSuggestion", acceptSelectedTeachTextModificationSuggestion);
  seamBind("createTaskCheckpoint", createTaskCheckpoint);
  seamBind("restoreSelectedTaskCheckpoint", restoreSelectedTaskCheckpoint);
  seamBind("setTaskConfigLifecycle", setTaskConfigLifecycle);
  seamBind("resumeSelectedTaskConfig", resumeSelectedTaskConfig);
  seamBind("createTaskConfigFromSelectedDraft", createTaskConfigFromSelectedDraft);
  seamBind("saveClioTalkSkillDraft", saveClioTalkSkillDraft);
  seamBind("parseProjectSkillFile", parseProjectSkillFile);
  seamBind("getAutoCallableProjectSkills", getAutoCallableProjectSkills);
  seamBind("configureSkillAutoCall", configureSkillAutoCall);
  seamBind("saveSkillAutoCallReceipt", saveSkillAutoCallReceipt);
  seamBind("disableAutoCalledSkillFromSelectedReceipt", disableAutoCalledSkillFromSelectedReceipt);
  seamBind("selectProjectSkillForNextTask", selectProjectSkillForNextTask);
  seamBind("confirmSuggestedProjectSkill", confirmSuggestedProjectSkill);
  seamBind("createProjectSkillFromSelectedDraft", createProjectSkillFromSelectedDraft);
  seamBind("parseMountedSkillPackage", parseMountedSkillPackage);
  seamBind("installMountedSkillPackage", installMountedSkillPackage);
  seamBind("previewMountedSkillPackage", previewMountedSkillPackage);
  seamBind("toggleSelectedProjectSkill", toggleSelectedProjectSkill);
  seamBind("saveClioTalkRetrospective", saveClioTalkRetrospective);
  seamBind("attachSelectedRetrospectiveToNextTask", attachSelectedRetrospectiveToNextTask);
  seamBind("createSkillDraftFromSelectedRetrospective", createSkillDraftFromSelectedRetrospective);
  seamBind("openSaveChatDialog", openSaveChatDialog);
  seamBind("closeSaveChatDialog", closeSaveChatDialog);
  seamBind("saveCurrentChatAsFile", saveCurrentChatAsFile);
  seamBind("renameActiveClioTalkConversation", renameActiveClioTalkConversation);
  seamBind("currentClioTalkMarkdownFile", currentClioTalkMarkdownFile);
  seamBind("copyCurrentClioTalkMarkdown", copyCurrentClioTalkMarkdown);
  seamBind("downloadCurrentClioTalkMarkdown", downloadCurrentClioTalkMarkdown);
  seamBind("openChatFile", openChatFile);
  seamBind("syncChatFileActionControls", syncChatFileActionControls);
  seamBind("runChatFileMoreAction", runChatFileMoreAction);
  seamBind("openChatFileWindow", openChatFileWindow);
  seamBind("revealChatFileInFinder", revealChatFileInFinder);
  seamBind("getActiveFile", getActiveFile);
  seamBind("labelName", labelName);
  seamBind("normalizeFileLabel", normalizeFileLabel);
  seamBind("normalizeTeachTextWorkflowState", normalizeTeachTextWorkflowState);
  seamBind("teachTextPipelineLabel", teachTextPipelineLabel);
  seamBind("teachTextReviewLabel", teachTextReviewLabel);
  seamBind("canEnterTeachTextReviewState", canEnterTeachTextReviewState);
  seamBind("ensureTeachTextReviewState", ensureTeachTextReviewState);
  seamBind("setTeachTextWorkflowState", setTeachTextWorkflowState);
  seamBind("syncTeachTextLabelControl", syncTeachTextLabelControl);
  seamBind("syncPipelineLabelControls", syncPipelineLabelControls);
  seamBind("setTeachTextFileLabel", setTeachTextFileLabel);
  seamBind("duplicateActiveFile", duplicateActiveFile);
  seamBind("renameActiveFile", renameActiveFile);
  seamBind("moveActiveFileToTrash", moveActiveFileToTrash);
  seamBind("nextAvailableFileName", nextAvailableFileName);
  seamBind("newTextDocument", newTextDocument);
  seamBind("openTextFile", openTextFile);
  seamBind("openTeachTextDocument", openTeachTextDocument);
  seamBind("openMountedTextFile", openMountedTextFile);
  seamBind("saveTextDocument", saveTextDocument);
  seamBind("downloadSelectedScrapsBilingualMarkdown", downloadSelectedScrapsBilingualMarkdown);
  seamBind("copyActiveMarkdown", copyActiveMarkdown);
  seamBind("downloadActiveMarkdown", downloadActiveMarkdown);
  seamBind("shareActiveMarkdown", shareActiveMarkdown);
  seamBind("downloadActiveBilingualMarkdown", downloadActiveBilingualMarkdown);
  seamBind("getActiveEditableElement", getActiveEditableElement);
  seamBind("runEditCommand", runEditCommand);
  seamBind("saveCurrentWork", saveCurrentWork);
// Feature module: documents-chat.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.

// One module-level binding of the desk-state save keeps the many calls from
// spelling out the full namespace in the boot bundle (floppy budget); the
// namespace's arrow still resolves the live function on every call.
const saveD = window.AISystem6DeskState.saveDeskState;

let clioTalkAttachmentPickerActive = false;

/**
 * @param {any} [file]
 * @returns {any}
 */
function isClioTalkAttachableProjectFile(file) {
  if (!file || !isInActiveProject(file)) return false;
  if (file.type === "chat") return true;
  return file.type === "text" && (!String(file.artifactKind || "").trim() || file.artifactKind === "clipping");
}

// The write half of a ClioTalk attachment: records the resolved document in
// nextTaskInputFileIds, refreshes the run assembly, opens the assistant, and
// reports the attachment. Callers pass the final target — for an Alias that
// is the original document, so nextTaskInputFileIds never stores an Alias id.
/**
 * @param {any} [file]
 * @returns {any}
 */
function attachResolvedProjectFileToNextClioTalkRun(file) {
  if (!isClioTalkAttachableProjectFile(file)) {
    setStatus(tr("clio_attachment_not_supported"));
    return false;
  }
  if (!(window.nextTaskInputFileIds instanceof Set)) window.nextTaskInputFileIds = new Set();
  if (!window.nextTaskInputFileIds.has(file.id) && window.nextTaskInputFileIds.size >= 6) {
    setStatus(tr("clio_attachment_limit"));
    return false;
  }
  window.nextTaskInputFileIds.add(file.id);
  clioTalkAttachmentPickerActive = false;
  renderAttachedClips();
  renderClioTalkRunAssembly();
  if (typeof window.AISystem6WorkingSession?.scheduleWorkingSessionSave === "function") window.AISystem6WorkingSession.scheduleWorkingSessionSave();
  window.AISystem6WindowManager.openWindow("assistant");
  promptInput?.focus();
  setStatus(tr("clio_attachment_added", file.name));
  return true;
}

// Attach a selected Finder object. Ordinary documents go straight through;
// Aliases resolve to their original via the lazy finder-objects module, with
// the existing broken-alias and unsupported-object status messages.
/**
 * @param {any} [fileId]
 * @returns {any}
 */
function attachProjectFileToNextClioTalkRun(fileId = selectedChatFileId) {
  const file = getProjectFiles().find((/** @type {any} */ item) => item.id === fileId);
  if (!file) {
    setStatus(tr("clio_attachment_not_supported"));
    return false;
  }
  if (file.type !== "alias") {
    return attachResolvedProjectFileToNextClioTalkRun(file);
  }
  const pending = withFinderObjects(() => {
    const resolution = window.AISystem6FinderObjects?.resolveProjectFileForUse?.(file);
    if (!resolution || resolution.reason === "broken-alias") {
      setStatus(tr("alias_broken", file.name));
      return false;
    }
    if (!resolution.target) {
      setStatus(tr("clio_attachment_not_supported"));
      return false;
    }
    return attachResolvedProjectFileToNextClioTalkRun(resolution.target);
  });
  return pending === null ? true : pending;
}

function beginClioTalkAttachmentPicker() {
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return false;
  }
  clioTalkAttachmentPickerActive = true;
  selectedChatFileId = null;
  selectedDocumentFolderId = null;
  clearDocumentSelection();
  renderDocuments();
  window.AISystem6WindowManager.openWindow("documents");
  setStatus(tr("clio_choose_attachment"));
  return true;
}

/**
 * @param {any} [file]
 * @returns {any}
 */
function openDocumentFileOrAttachToClioTalk(file) {
  if (clioTalkAttachmentPickerActive) {
    attachProjectFileToNextClioTalkRun(file?.id || "");
    return;
  }
  if (!file) return;
  withFinderObjects(() => {
    if (file.type === "alias") return window.AISystem6FinderObjects?.openAliasFile(file);
    if (window.AISystem6FinderObjects?.openProjectFileWithStationery(file)) return;
    if (file.type === "text" || file.type === "chat" || file.type === "office") {
      // The system decides object routing: open intents resolve through the
      // Application Registry (teachText / docMap / clioTalk), never through
      // a second per-surface copy of "which app handles this object".
      window.AISystem6ApplicationRegistry?.dispatchApplicationIntent?.("", {
        intent: "open",
        items: [file],
        sourceAppId: "finder",
      });
      return;
    }
    if (file.type === "text") openTextFile(file.id);
    else openChatFileWindow(file.id);
  });
}


function getSelectedDocumentFolder() {
  return selectedDocumentFolderId
    ? getProjectFolders().find((/** @type {any} */ folder) => folder.id === selectedDocumentFolderId) || null
    : null;
}

/**
 * @param {any} [type]
 * @param {any} [id]
 * @returns {any}
 */
function documentSelectionKey(type, id) {
  return `${type}:${id}`;
}

/**
 * @param {any} [key]
 * @returns {any}
 */
function documentSelectionParts(key) {
  const [type, ...idParts] = String(key || "").split(":");
  return { type, id: idParts.join(":") };
}

function clearDocumentSelection() {
  selectedDocumentItemKeys.clear();
  selectedDocumentAnchorKey = "";
}

/**
 * @param {any} [folder]
 * @returns {any}
 */
function getDocumentFolderItem(folder) {
  if (!folder) return null;
  const childFiles = getProjectFiles().filter((/** @type {any} */ file) => file.folderId === folder.id).length;
  const childFolders = getProjectFolders().filter((/** @type {any} */ item) => item.parentId === folder.id).length;
  return {
    ...folder,
    type: "folder",
    kindLabel: tr("folder_kind"),
    iconClass: "folder-icon",
    iconId: "folder",
    itemCount: childFiles + childFolders,
    canDuplicate: true,
    canRename: true,
    canTrash: true,
    name: window.AISystem6ProjectDisk.displayFolderName(folder.name),
  };
}

function getSelectedDocumentItem() {
  const selectedFile = selectedChatFileId
    ? chatFiles.find((/** @type {any} */ file) => file.id === selectedChatFileId && isInActiveProject(file)) || null
    : null;
  if (selectedFile) return selectedFile;
  return getDocumentFolderItem(getSelectedDocumentFolder());
}

function getVisibleDocumentSelectionItems() {
  const activeWin = /** @type {any} */ (document.querySelector(".window.is-active:not(.is-hidden)"));
  const activeName = /** @type {any} */ (activeWin)?.dataset.window || "";
  if (activeName === "projects" && typeof getProjectRootFinderItems === "function") {
    return getProjectRootFinderItems().filter((/** @type {any} */ item) => item.type === "folder" || item.type === "text" || item.type === "chat");
  }

  const parentId = selectedFolderId === "all" ? null : selectedFolderId;
  const folders = getProjectFolders()
    .filter((/** @type {any} */ folder) => (folder.parentId || null) === parentId)
    .map(getDocumentFolderItem);
  const files = getProjectFiles().filter((/** @type {any} */ file) => (file.folderId || null) === parentId);
  return [...folders, ...files].filter(Boolean);
}

function getSelectedDocumentItems() {
  if (!selectedDocumentItemKeys.size) {
    if (selectedDocumentFolderId) selectedDocumentItemKeys.add(documentSelectionKey("folder", selectedDocumentFolderId));
    if (selectedChatFileId) selectedDocumentItemKeys.add(documentSelectionKey("file", selectedChatFileId));
  }

  /** @type {any[]} */
  const selected = [];
  selectedDocumentItemKeys.forEach((/** @type {any} */ key) => {
    const { type, id } = documentSelectionParts(key);
    if (type === "folder") {
      const folder = getProjectFolders().find((/** @type {any} */ item) => item.id === id);
      if (folder) selected.push({ type: "folder", id, item: getDocumentFolderItem(folder) });
    } else if (type === "file") {
      const file = getProjectFiles().find((/** @type {any} */ item) => item.id === id);
      if (file) selected.push({ type: "file", id, item: file });
    }
  });
  return selected;
}

/**
 * @param {any} [type]
 * @param {any} [id]
 * @param {any} [event]
 * @param {any} [orderedItems]
 * @returns {any}
 */
function selectDocumentItemFromEvent(type, id, event = {}, orderedItems = getVisibleDocumentSelectionItems()) {
  const key = documentSelectionKey(type, id);
  selectedProjectRootItemId = null;
  if (event.shiftKey && selectedDocumentAnchorKey) {
    const keys = orderedItems
      .filter((/** @type {any} */ item) => item.type === "folder" || item.type === "text" || item.type === "chat")
      .map((/** @type {any} */ item) => documentSelectionKey(item.type === "folder" ? "folder" : "file", item.id));
    const anchorIndex = keys.indexOf(selectedDocumentAnchorKey);
    const currentIndex = keys.indexOf(key);
    selectedDocumentItemKeys.clear();
    if (anchorIndex >= 0 && currentIndex >= 0) {
      const start = Math.min(anchorIndex, currentIndex);
      const end = Math.max(anchorIndex, currentIndex);
      keys.slice(start, end + 1).forEach((/** @type {any} */ entry) => selectedDocumentItemKeys.add(entry));
    } else {
      selectedDocumentItemKeys.add(key);
    }
  } else if (event.metaKey || event.ctrlKey) {
    if (selectedDocumentItemKeys.has(key) && selectedDocumentItemKeys.size > 1) {
      selectedDocumentItemKeys.delete(key);
    } else {
      selectedDocumentItemKeys.add(key);
    }
    selectedDocumentAnchorKey = key;
  } else {
    selectedDocumentItemKeys.clear();
    selectedDocumentItemKeys.add(key);
    selectedDocumentAnchorKey = key;
  }

  const primary = selectedDocumentItemKeys.has(key)
    ? { type, id }
    : documentSelectionParts(selectedDocumentItemKeys.values().next().value || "");
  if (primary.type === "folder") {
    selectedDocumentFolderId = primary.id;
    selectedChatFileId = null;
  } else {
    selectedChatFileId = primary.id || null;
    selectedDocumentFolderId = null;
  }
  updateDocumentSelectionView();
  updateMenuState();
}

function updateDocumentSelectionView() {
  documentIconGridEl?.querySelectorAll("[data-document-item-id]").forEach((/** @type {any} */ el) => {
    const key = documentSelectionKey(el.dataset.documentItemType, el.dataset.documentItemId);
    const isSelectedFile = el.dataset.documentItemType === "file" && el.dataset.documentItemId === selectedChatFileId;
    const isSelectedFolder = el.dataset.documentItemType === "folder" && el.dataset.documentItemId === selectedDocumentFolderId;
    el.classList.toggle("is-selected", selectedDocumentItemKeys.has(key) || isSelectedFile || isSelectedFolder);
  });
}

/**
 * @param {any} [type]
 * @param {any} [id]
 * @returns {any}
 */
function selectDocumentItem(type, id) {
  clearDocumentSelection();
  selectedDocumentItemKeys.add(documentSelectionKey(type, id));
  selectedDocumentAnchorKey = documentSelectionKey(type, id);
  if (type === "folder") {
    selectedDocumentFolderId = id;
    selectedChatFileId = null;
  } else {
    selectedChatFileId = id;
    selectedDocumentFolderId = null;
  }
  updateDocumentSelectionView();
  updateMenuState();
}

/**
 * @param {any} [folderId]
 * @returns {any}
 */
function openDocumentFolder(folderId) {
  if (!getProjectFolders().some((/** @type {any} */ folder) => folder.id === folderId)) return;
  selectedFolderId = folderId;
  selectedChatFileId = null;
  selectedDocumentFolderId = null;
  clearDocumentSelection();
  renderDocuments();
}

function openSelectedDocumentItem() {
  const folder = getSelectedDocumentFolder();
  if (folder) {
    openDocumentFolder(folder.id);
    return;
  }

  const file = chatFiles.find((/** @type {any} */ item) => item.id === selectedChatFileId && isInActiveProject(item));
  if (file) {
    openDocumentFileOrAttachToClioTalk(file);
  } else {
    setStatus(tr("select_finder_item_first"));
  }
}

function duplicateSelectedDocumentFile() {
  const file = chatFiles.find((/** @type {any} */ item) => item.id === selectedChatFileId && isInActiveProject(item));
  if (!file) {
    setStatus(tr("select_finder_item_first"));
    return;
  }

  const copy = {
    ...structuredClone(file),
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    name: `${file.name}${tr("project_name_copy_suffix")}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  chatFiles.unshift(copy);
  selectedChatFileId = copy.id;
  selectedDocumentFolderId = null;
  markDeskDirty("chatFiles", copy.id);
  saveD();
  renderDocuments();
  finderCommand("duplicated", { key: `file:${copy.id}` });
  setStatus(tr("file_duplicated", copy.name));
}

// Clipping Files, Alias, and Stationery logic lives in the lazy finder-objects
// module to stay inside the floppy budget.
/**
 * @param {any} [callback]
 * @returns {any}
 */
function withFinderObjects(callback) {
  if (window.AISystem6FinderObjectsLoaded) return callback();
  return ensureLazyModuleForUserAction(tr("finder_objects"), ensureFinderObjectsModule).then(callback);
}

function renameSelectedDocumentItem() {
  const folder = getSelectedDocumentFolder();
  const file = folder ? null : chatFiles.find((/** @type {any} */ item) => item.id === selectedChatFileId && isInActiveProject(item));
  const item = folder || file;
  if (!item) {
    setStatus(tr("select_finder_item_first"));
    return;
  }
  finderCommand("begin-rename", { key: `${folder ? "folder" : "file"}:${item.id}`, selectAll: true });
}

function moveSelectedDocumentFileToTrash() {
  if (!selectedChatFileId) {
    setStatus(tr("select_finder_item_first"));
    return;
  }
  const file = chatFiles.find((/** @type {any} */ item) => item.id === selectedChatFileId && isInActiveProject(item));
  if (!file) {
    setStatus(tr("select_finder_item_first"));
    return;
  }
  const name = file.name;
  moveChatFileToTrash();
  setStatus(tr("file_moved_trash", name));
}

/**
 * @param {any} [folderId]
 * @returns {any}
 */
function getDocumentFolderTree(folderId) {
  const folderIds = new Set([folderId]);
  let changed = true;
  while (changed) {
    changed = false;
    getProjectFolders().forEach((/** @type {any} */ folder) => {
      if (folder.parentId && folderIds.has(folder.parentId) && !folderIds.has(folder.id)) {
        folderIds.add(folder.id);
        changed = true;
      }
    });
  }

  return {
    folders: getProjectFolders().filter((/** @type {any} */ folder) => folderIds.has(folder.id)),
    files: getProjectFiles().filter((/** @type {any} */ file) => file.folderId && folderIds.has(file.folderId)),
  };
}

/**
 * @param {any} [folderId]
 * @returns {any}
 */
function moveDocumentFolderToTrashById(folderId) {
  const folder = getProjectFolders().find((/** @type {any} */ item) => item.id === folderId);
  if (!folder) {
    setStatus(tr("select_finder_item_first"));
    return false;
  }

  // What stands on the desktop stays there, filed one level up.
  for (const [list, field] of [["folders", "parentId"], ["files", "folderId"]]) {
    /** @type {any} */ (getDocumentFolderTree(folder.id))[String(list || "")].forEach((/** @type {any} */ item) => {
      if (item === folder || !item.placement?.desktop) return;
      item[String(field || "")] = folder.parentId || null;
      markDeskDirty(list === "files" ? "chatFiles" : "chatFolders", item.id);
    });
  }
  const tree = getDocumentFolderTree(folder.id);
  const folderIds = new Set(tree.folders.map((/** @type {any} */ item) => item.id));
  const fileIds = new Set(tree.files.map((/** @type {any} */ item) => item.id));
  trashItems.unshift({
    projectId: activeProjectId,
    title: `${window.AISystem6ProjectDisk.displayFolderName(folder.name)}.folder`,
    body: `Folder: ${getFolderPath(folder.id).join(" / ")}`,
    originalPath: getProjectFolderPathLabel(folder.parentId || null),
    originalType: "folder",
    originalData: {
      folder: structuredClone(folder),
      folders: tree.folders.filter((/** @type {any} */ item) => item.id !== folder.id).map((/** @type {any} */ item) => structuredClone(item)),
      files: tree.files.map((/** @type {any} */ item) => structuredClone(item)),
    },
  });
  AISystem6DeskUndo.trashed(trashItems.slice(0, 1));

  for (let index = chatFiles.length - 1; index >= 0; index -= 1) {
    if (fileIds.has(chatFiles[index].id)) {
      markDeskDeleted("chatFiles", chatFiles[index].id);
      chatFiles.splice(index, 1);
    }
  }
  window.AISystem6Floppy.removeMountedFilesByName(tree.files.map((/** @type {any} */ item) => item.name), folder.projectId);
  purgeContextForTrashedItems([{ type: "folder", id: folder.id, item: { ...folder, files: tree.files } }]);
  for (let index = chatFolders.length - 1; index >= 0; index -= 1) {
    if (folderIds.has(chatFolders[index].id)) {
      markDeskDeleted("chatFolders", chatFolders[index].id);
      chatFolders.splice(index, 1);
    }
  }

  if (fileIds.has(activeTextFileId)) {
    activeTextFileId = null;
    window.AISystem6WindowManager.closeWindow("teachText");
  }
  selectedDocumentFolderId = null;
  selectedChatFileId = null;
  saveD();
  renderDocuments();
  renderProjectDisks();
  renderTrash();
  playSystemSound("trash");
  setStatus(tr("folder_moved_trash", window.AISystem6ProjectDisk.displayFolderName(folder.name)));
  return true;
}

/**
 * @param {any} [items]
 * @returns {any}
 */
function moveItemsToTrash(items = []) {
  return AISystem6DeskUndo.together(() => moveItemsToTrashNow(items));
}

/**
 * @param {any} [items]
 * @returns {any}
 */
function moveItemsToTrashNow(items = []) {
  const normalized = Array.from(items || [])
    .map((/** @type {any} */ entry) => typeof entry === "string" ? documentSelectionParts(entry) : entry)
    .filter((/** @type {any} */ entry) => entry?.type && entry?.id);
  if (!normalized.length) return;

  const folderIds = new Set(normalized.filter((/** @type {any} */ entry) => entry.type === "folder").map((/** @type {any} */ entry) => entry.id));
  /** @type {any[]} */
  const moved = [];

  normalized.forEach((/** @type {any} */ entry) => {
    if (entry.type === "folder") {
      if (moveDocumentFolderToTrashById(entry.id)) moved.push(entry);
      return;
    }
    if (entry.type === "file") {
      const file = getProjectFiles().find((/** @type {any} */ item) => item.id === entry.id);
      if (!file) return;
      if (file.folderId && folderIds.has(file.folderId)) return;
      selectedChatFileId = entry.id;
      moveFileToTrashById(entry.id);
      moved.push(entry);
      return;
    }
    if (entry.type === "scrap") {
      if (scraps.some((/** @type {any} */ scrap) => scrap.id === entry.id && isInActiveProject(scrap))) {
        moveScrapToTrash(entry.id);
        moved.push(entry);
      }
      return;
    }
    if (entry.type === "projectCd") {
      moved.push(entry);
      return;
    }
    if (entry.type === "projectReference") {
      moved.push(entry);
    }
  });

  const projectCdIds = normalized.filter((/** @type {any} */ entry) => entry.type === "projectCd").map((/** @type {any} */ entry) => entry.id);
  if (projectCdIds.length) moveProjectCdItemsToTrash(projectCdIds);

  const referenceIds = normalized.filter((/** @type {any} */ entry) => entry.type === "projectReference").map((/** @type {any} */ entry) => entry.id);
  if (referenceIds.length && typeof moveProjectReferencesToTrash === "function") {
    moveProjectReferencesToTrash(referenceIds);
  }

  clearDocumentSelection();
  updateMenuState();
  if (moved.length > 1) setStatus(tr("items_moved_trash", moved.length));
}

function moveSelectedDocumentFolderToTrash() {
  const folder = getSelectedDocumentFolder();
  return moveDocumentFolderToTrashById(folder?.id);
}

/**
 * @param {any} [folderId]
 * @returns {any}
 */
function getDocumentDropFolderName(folderId) {
  if (!folderId) return tr("documents");
  const folder = getProjectFolders().find((/** @type {any} */ item) => item.id === folderId);
  return folder ? window.AISystem6ProjectDisk.displayFolderName(folder.name) : tr("documents");
}

/**
 * @param {any} [folderId]
 * @param {any} [possibleAncestorId]
 * @returns {any}
 */
function isDocumentFolderDescendant(folderId, possibleAncestorId) {
  const folders = new Map(getProjectFolders().map((/** @type {any} */ folder) => [folder.id, folder]));
  let current = folders.get(folderId);
  const seen = new Set();
  while (current && !seen.has(current.id)) {
    if (current.id === possibleAncestorId) return true;
    seen.add(current.id);
    current = current.parentId ? folders.get(current.parentId) : null;
  }
  return false;
}

/**
 * @param {any} [fileId]
 * @param {any} [targetFolderId]
 * @returns {any}
 */
function moveDocumentFileToFolder(fileId, targetFolderId = null) {
  const file = chatFiles.find((/** @type {any} */ item) => item.id === fileId && isInActiveProject(item));
  if (!file) return false;
  const normalizedTargetId = targetFolderId && getProjectFolders().some((/** @type {any} */ folder) => folder.id === targetFolderId)
    ? targetFolderId
    : null;
  if ((file.folderId || null) === normalizedTargetId) return false;

  const currentViewFolderId = selectedFolderId === "all" ? null : selectedFolderId;
  const targetVisibleInCurrentView = normalizedTargetId && getProjectFolders().some((/** @type {any} */ folder) =>
    folder.id === normalizedTargetId && (folder.parentId || null) === currentViewFolderId
  );
  file.folderId = normalizedTargetId;
  file.updatedAt = new Date().toISOString();
  markDeskDirty("chatFiles", file.id);
  selectedChatFileId = normalizedTargetId === currentViewFolderId ? file.id : null;
  selectedDocumentFolderId = targetVisibleInCurrentView ? normalizedTargetId : null;
  if (file.id === activeTextFileId) {
    teachTextFolderInput.value = getDocumentDropFolderName(normalizedTargetId);
  }
  saveD();
  renderDocuments();
  renderProjectDisks();
  setStatus(tr("file_moved_folder", file.name, getDocumentDropFolderName(normalizedTargetId)));
  return true;
}

/**
 * @param {any} [folderId]
 * @param {any} [targetFolderId]
 * @returns {any}
 */
function moveDocumentFolderToFolder(folderId, targetFolderId = null) {
  const folder = getProjectFolders().find((/** @type {any} */ item) => item.id === folderId);
  if (!folder) return false;
  const normalizedTargetId = targetFolderId && getProjectFolders().some((/** @type {any} */ item) => item.id === targetFolderId)
    ? targetFolderId
    : null;

  if (folder.id === normalizedTargetId || (normalizedTargetId && isDocumentFolderDescendant(normalizedTargetId, folder.id))) {
    setStatus(tr("cannot_move_folder_into_itself"));
    return false;
  }

  if ((folder.parentId || null) === normalizedTargetId) return false;

  const currentViewFolderId = selectedFolderId === "all" ? null : selectedFolderId;
  const targetVisibleInCurrentView = normalizedTargetId && getProjectFolders().some((/** @type {any} */ item) =>
    item.id === normalizedTargetId && (item.parentId || null) === currentViewFolderId
  );
  folder.parentId = normalizedTargetId;
  folder.updatedAt = new Date().toISOString();
  markDeskDirty("chatFolders", folder.id);
  selectedDocumentFolderId = normalizedTargetId === currentViewFolderId ? folder.id : targetVisibleInCurrentView ? normalizedTargetId : null;
  selectedChatFileId = null;
  saveD();
  renderDocuments();
  renderProjectDisks();
  setStatus(tr("folder_moved_folder", window.AISystem6ProjectDisk.displayFolderName(folder.name), getDocumentDropFolderName(normalizedTargetId)));
  return true;
}

/**
 * @param {any} [data]
 * @param {any} [targetFolderId]
 * @returns {any}
 */
function handleDropToDocumentFolder(data, targetFolderId = null) {
  if (!data || data.projectId !== activeProjectId) {
    setStatus(tr("no_project_drop_target"));
    return;
  }

  const normalizedTargetId = targetFolderId && getProjectFolders().some((/** @type {any} */ folder) => folder.id === targetFolderId)
    ? targetFolderId
    : null;

  if (data.type === "file") {
    moveDocumentFileToFolder(data.id, normalizedTargetId);
  } else if (data.type === "document-folder") {
    moveDocumentFolderToFolder(data.id, normalizedTargetId);
  } else if (data.type === "clipping-selection") {
    withFinderObjects(() => window.AISystem6FinderObjects?.createClippingFile({ ...data, folderId: normalizedTargetId }));
  } else {
    setStatus(tr("document_drop_unsupported"));
  }
}


/**
 * @param {any} [messages]
 * @returns {any}
 */
function renderChatTranscript(messages) {
  const imageOrigins = new Map();
  messages.forEach((/** @type {any} */ item) => {
    normalizeClioImageInputs(item?.imageInputs || []).forEach((/** @type {any} */ input) => {
      imageOrigins.set(input.clientId, input);
    });
  });
  return `<div class="chat-transcript">${messages
    .map((/** @type {any} */ item) => {
      const states = [];
      if (item.role === "assistant" && (item.stopped || item.incomplete)) {
        const stateKey = item.finishReason === "length"
          ? "clio_reply_output_limit"
          : ["content_filter", "insufficient_system_resource"].includes(item.finishReason)
            ? "clio_reply_provider_stopped"
            : item.finishReason === "interrupted"
              ? "clio_reply_interrupted"
              : "clio_reply_stopped";
        states.push(tr(stateKey));
      }
      if (item.role === "user" && item.deliveryState === "failed") states.push(tr("clio_message_not_sent"));
      const receiptState = clioTalkReplyReceiptState(item);
      if (item.role === "assistant" && receiptState !== "temporary") {
        states.push(tr(clioTalkReplyReceiptKey(receiptState)));
      }
      const stateLine = states.length
        ? `<small>${states.map((/** @type {any} */ state) => escapeHtml(state)).join(" · ")}</small>`
        : "";
      const imageIds = Array.isArray(item.imageInputIds)
        ? [...new Set(item.imageInputIds.map((/** @type {any} */ id) => String(id || "")).filter(Boolean))]
        : [];
      const imageNames = imageIds.map((/** @type {any} */ id, /** @type {any} */ index) => (
        imageOrigins.get(id)?.name || `${tr("image_attachment")} ${index + 1}`
      ));
      const imageLine = imageNames.length
        ? `<small>${escapeHtml(tr("clio_message_images", imageNames.join(" · ")))}</small>`
        : "";
      return `<article><b>${item.role === "user" ? tr("you") : tr("assistant")}</b><div>${markdownToSystemHtml(item.displayContent || item.content)}${imageLine}${stateLine}</div></article>`;
    })
    .join("")}</div>`;
}

/**
 * @param {any} [messages]
 * @returns {any}
 */
function normalizeChatMessageRecords(messages = []) {
  return messages.map((/** @type {any} */ item) => {
    const normalized = {
      ...item,
      id: String(item.id || crypto.randomUUID()),
      role: item.role === "assistant" ? "assistant" : "user",
      content: String(item.content || ""),
      imageInputIds: Array.isArray(item.imageInputIds)
        ? item.imageInputIds.map((/** @type {any} */ id) => String(id || "")).filter(Boolean).slice(0, IMAGE_ATTACHMENT_MODEL_LIMIT)
        : [],
      imageInputs: normalizeClioImageInputs(item.imageInputs || []),
      deliveryState: item.deliveryState === "sending" ? "failed" : String(item.deliveryState || ""),
      createdAt: String(item.createdAt || new Date().toISOString()),
    };
    for (const transientKey of ["fileToken", "file_id", "providerFileId", "objectUrl", "credentialScope", "file"]) {
      delete normalized[transientKey];
    }
    return normalized;
  });
}

/**
 * @param {any} [file]
 * @returns {any}
 */
function normalizeChatFileMetadata(file) {
  if (!file || file.type !== "chat") return file;
  const fallbackTime = String(file.createdAt || new Date().toISOString());
  file.messages = normalizeChatMessageRecords(file.messages || []);
  file.generation = Number.isFinite(Number(file.generation)) ? Number(file.generation) : 0;
  file.createdAt = fallbackTime;
  file.updatedAt = String(file.updatedAt || fallbackTime);
  file.titleMode = ["manual", "auto", "auto-summary"].includes(file.titleMode)
    ? file.titleMode
    : "auto";
  file.name = String(file.name || "Untitled Chat").trim() || "Untitled Chat";
  return file;
}

function getActiveConversationFile() {
  return activeChatFileId
    ? chatFiles.find((/** @type {any} */ file) => file.id === activeChatFileId && file.type === "chat" && isInActiveProject(file)) || null
    : null;
}

/**
 * @param {any} [limit]
 * @returns {any}
 */
function getRecentChatFiles(limit = 6) {
  return chatFiles
    .filter((/** @type {any} */ file) => file.type === "chat" && isInActiveProject(file))
    .sort((/** @type {any} */ left, /** @type {any} */ right) => Date.parse(right.updatedAt || right.createdAt || 0) - Date.parse(left.updatedAt || left.createdAt || 0))
    .slice(0, Math.max(0, Number(limit) || 0));
}

function ensureProjectMemoryFolder() {
  const clioTalk = ensureFolder("ClioTalk", null);
  return ensureFolder("项目记忆", clioTalk.id);
}

function getProjectMemoryFiles({ activeOnly = false } = {}) {
  return getProjectFiles().filter((/** @type {any} */ file) => (
    file.type === "text"
    && file.artifactKind === "project-memory"
    && (!activeOnly || file.memoryStatus === "active")
  ));
}

async function createProjectMemoryDraft() {
  const chat = getActiveConversationFile();
  if (!chat || !getActiveProject()) return null;
  const lastUser = [...chat.messages].reverse().find((/** @type {any} */ message) => message.role === "user");
  const lastAssistant = [...chat.messages].reverse().find((/** @type {any} */ message) => message.role === "assistant");
  const title = await showInputDialog({
    title: currentLanguage === "zh" ? "项目记忆标题" : "Project memory title",
    defaultValue: chat.name,
  });
  if (!title?.trim()) return null;
  const body = await showInputDialog({
    title: currentLanguage === "zh" ? "项目记忆内容" : "Project memory content",
    message: currentLanguage === "zh" ? "确认要保存的项目记忆内容（可稍后在项目硬盘中编辑）：" : "Confirm the project memory to save (you can edit it later on the Project Hard Disk):",
    defaultValue: [lastUser?.content, lastAssistant?.content].filter(Boolean).join("\n\n").slice(0, 4000),
    multiline: true,
  });
  if (!body?.trim()) return null;
  // The project's memory limit (Extensions): refused over it, never shortened.
  await window.AISystem6LazyLoader.ensureExtensionsModule();
  const room = window.AISystem6ExtensionsLibrary?.store.canAdd("project", body.trim().length);
  if (room && !room.ok) {
    setStatus(window.AISystem6ExtensionsLibrary.fullMessage(room.used, room.limit));
    return null;
  }
  // The two input dialogs above already showed exactly what would be saved and
  // let it be edited. A third "are you sure" adds nothing the writer has not
  // just typed, so the save goes through and the status line confirms it.
  const folder = ensureProjectMemoryFolder();
  const now = new Date().toISOString();
  const file = {
    id: crypto.randomUUID(), projectId: activeProjectId, type: "text", artifactKind: "project-memory",
    name: nextAvailableFileName(title.trim()), folderId: folder.id, body: body.trim(),
    memoryStatus: "active", sourceChatId: chat.id,
    sourceMessageIds: [lastUser?.id, lastAssistant?.id].filter(Boolean),
    createdAt: now, updatedAt: now,
  };
  chatFiles.unshift(file);
  saveD();
  renderDocuments();
  renderProjectDisks();
  setStatus(tr("project_memory_saved", file.name));
  return file;
}

function toggleSelectedProjectMemory() {
  const file = getProjectFiles().find((/** @type {any} */ item) => item.id === selectedChatFileId && item.artifactKind === "project-memory");
  if (!file) return false;
  file.memoryStatus = file.memoryStatus === "disabled" ? "active" : "disabled";
  file.updatedAt = new Date().toISOString();
  markDeskDirty("chatFiles", file.id);
  saveD();
  renderDocuments();
  return true;
}

/** @param {any} file @param {{ force?: boolean }} [options] @returns {Promise<any>} */
async function summarizeChatTitle(file, { force = false } = {}) {
  if (!file || file.type !== "chat" || file.titleMode === "manual") return false;
  if (!force && (file.titleSummaryAt || file.titleSummaryAttemptedAt || file.titleSummaryPending || (file.messages || []).length < 4)) return false;
  const excerpt = (file.messages || []).slice(0, 6)
    .map((/** @type {any} */ message) => `${message.role}: ${String(message.content || "").replace(/\s+/g, " ").slice(0, 360)}`)
    .join("\n")
    .slice(0, 1800);
  if (!excerpt || typeof fetchModelPayload !== "function") return false;
  file.titleSummaryAttemptedAt = new Date().toISOString();
  file.titleSummaryPending = true;
  try {
    const response = await /** @type {any} */ (fetchModelPayload)({
      model: getLocalModelRequestName(),
      messages: [
        { role: "system", content: "Write one concise 3-8 word chat title. Preserve the user's language. Return only the title; no punctuation decoration." },
        { role: "user", content: excerpt },
      ],
      temperature: 0.2,
      max_tokens: 24,
      ai_system6_task_kind: "chat-title",
    });
    const data = await readChatJson(response);
    const title = String(data?.choices?.[0]?.message?.content || "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!title || file.titleMode === "manual") return false;
    file.name = title;
    file.titleMode = "auto-summary";
    file.titleSummaryAt = new Date().toISOString();
    file.updatedAt = file.titleSummaryAt;
    markDeskDirty("chatFiles", file.id);
    saveD();
    renderDocuments();
    return true;
  } catch {
    return false;
  } finally {
    delete file.titleSummaryPending;
  }
}

function persistActiveChatFile() {
  const file = getActiveConversationFile();
  if (!file) {
    if (typeof renderClioTalkFileBar === "function") renderClioTalkFileBar();
    return null;
  }
  normalizeChatFileMetadata(file);
  file.messages = normalizeChatMessageRecords(conversation);
  file.compressedMemory = { ...compressedConversationMemory };
  file.updatedAt = new Date().toISOString();
  markDeskDirty("chatFiles", file.id);
  saveD();
  renderDocuments();
  if (typeof renderClioTalkFileBar === "function") renderClioTalkFileBar();
  void summarizeChatTitle(file);
  return file;
}

function ensureCurrentConversationFile() {
  const existing = persistActiveChatFile();
  if (existing) return existing;
  if (!conversation.length || !getActiveProject()) return null;

  const folder = (typeof getPendingClioTalkFolder === "function" ? getPendingClioTalkFolder() : null)
    || ensureFolder(window.AISystem6ProjectDisk.preferredFolderName());
  const now = new Date().toISOString();
  const file = {
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    type: "chat",
    name: typeof getPendingClioTalkFileName === "function" ? getPendingClioTalkFileName() : window.AISystem6ExportImport.getChatFileTitle(),
    folderId: folder.id,
    messages: normalizeChatMessageRecords(conversation),
    compressedMemory: { ...compressedConversationMemory },
    generation: 0,
    titleMode: "auto",
    titleAutoGeneratedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  chatFiles.unshift(file);
  activeChatFileId = file.id;
  if (typeof pendingClioTalkFileName !== "undefined") pendingClioTalkFileName = "";
  selectedChatFileId = file.id;
  saveD();
  renderDocuments();
  if (typeof renderClioTalkRunAssembly === "function") renderClioTalkRunAssembly();
  return file;
}

async function confirmDiscardTemporaryClioTalkConversation() {
  if (!clioTalkTemporaryMode || !conversation.length) return true;
  const result = await showSystemModal(tr("clio_temporary_chat_discard_confirm"), "confirm", {
    confirmKey: "clio_discard_conversation",
    defaultAction: "cancel",
    danger: true,
  });
  return result === "yes";
}

function resetNextClioTalkRunSelection() {
  window.nextTaskSkillIds = new Set();
  window.nextTaskRetrospectiveIds = new Set();
  window.nextTaskHarnessFileId = "";
  window.nextTaskInputFileIds = new Set();
}

async function startNewClioTalkConversation() {
  if (activeAbortController) {
    setStatus(tr("task_already_running", localModelState.task || tr("working_locally")));
    return false;
  }
  if (!await confirmDiscardTemporaryClioTalkConversation()) return false;
  if (typeof isQuickDraftClioTalkActive === "function" && isQuickDraftClioTalkActive()) {
    window.AISystem6QuickDraft?.clearVentLog?.({ silent: true });
  } else if (!clioTalkTemporaryMode) {
    persistActiveChatFile();
  }
  clioTalkTemporaryMode = false;
  resetClioTalkRuntimeState({ clearPrompt: true });
  resetNextClioTalkRunSelection();
  setStatus(tr("clio_new_chat_ready"));
  saveD();
  if (typeof window.AISystem6WorkingSession?.scheduleWorkingSessionSave === "function") window.AISystem6WorkingSession.scheduleWorkingSessionSave();
  return true;
}

async function startTemporaryClioTalkConversation() {
  if (activeAbortController) {
    setStatus(tr("task_already_running", localModelState.task || tr("working_locally")));
    return false;
  }
  if (!await confirmDiscardTemporaryClioTalkConversation()) return false;
  if (sideAskEnabled && typeof clearSideAskMode === "function") {
    clearSideAskMode();
    if (typeof resetAssistantForStandalonePlacement === "function") {
      resetAssistantForStandalonePlacement(AISystem6WindowManager.getWindow("assistant"));
    }
  }
  if (!clioTalkTemporaryMode) persistActiveChatFile();
  clioTalkTemporaryMode = true;
  resetClioTalkRuntimeState({ clearPrompt: true });
  resetNextClioTalkRunSelection();
  setStatus(tr("clio_temporary_chat_ready"));
  if (typeof window.AISystem6WorkingSession?.scheduleWorkingSessionSave === "function") window.AISystem6WorkingSession.scheduleWorkingSessionSave();
  return true;
}

function discardTemporaryClioTalkConversation() {
  if (!clioTalkTemporaryMode) return false;
  clioTalkTemporaryMode = false;
  resetClioTalkRuntimeState({ clearPrompt: true });
  resetNextClioTalkRunSelection();
  clearStatus();
  if (typeof window.AISystem6WorkingSession?.scheduleWorkingSessionSave === "function") window.AISystem6WorkingSession.scheduleWorkingSessionSave();
  return true;
}

function ensureClioTalkRunRecordsFolder() {
  const clioTalk = ensureFolder("ClioTalk", null);
  return ensureFolder("Run Records", clioTalk.id);
}

/**
 * @param {any} [manifest]
 * @returns {any}
 */
function cloneClioRunManifest(manifest) {
  try {
    return JSON.parse(JSON.stringify(manifest || {}));
  } catch {
    return {};
  }
}

/**
 * @param {any} [record]
 * @returns {any}
 */
function formatClioTalkRunRecordBody(record) {
  const manifest = record.manifest || {};
  const lines = [
    `# ${record.name}`,
    "",
    `- Status: ${record.status}`,
    `- Time: ${record.createdAt}`,
    `- Chat: ${record.chatName || "—"} [${record.sourceChatId || "—"}]`,
    `- Message: ${record.sourceMessageId || "—"}`,
    `- Scope: ${manifest.scope || "application-supplied"}`,
    `- Model: ${manifest.model || "—"}`,
    `- Task: ${manifest.taskKind || "chat"}`,
    `- Temperature: ${Number.isFinite(manifest.parameters?.temperature) ? manifest.parameters.temperature : "—"}`,
    `- Max tokens: ${manifest.parameters?.maxTokens || "—"}`,
    `- Stream: ${manifest.parameters?.stream ? "yes" : "no"}`,
    record.error ? `- Error: ${record.error}` : "",
    "",
    "## Prompt files",
    "",
    ...(manifest.promptFiles || []).flatMap((/** @type {any} */ file, /** @type {any} */ index) => [
      `### P${index + 1} · ${file.name}`,
      `- ID: ${file.id || "—"}`,
      `- Path: ${file.path || "—"}`,
      `- Source: ${file.source || "—"}`,
      `- Hash: ${file.hash || "—"}`,
      "",
      file.body || "",
      "",
    ]),
    "## Exact application message stack",
    "",
    ...(manifest.messageStack || []).flatMap((/** @type {any} */ message) => [
      `### ${Number(message.index) + 1} · ${message.role} · ${message.label}`,
      `- Hash: ${message.hash}`,
      "",
      message.body || "",
      "",
    ]),
    "## Skills",
    "",
    ...((manifest.skillFiles || []).length ? manifest.skillFiles : [{ name: "None" }]).flatMap((/** @type {any} */ file, /** @type {any} */ index) => [
      `### S${index + 1} · ${file.name}`,
      file.id ? `- ID: ${file.id}` : "",
      file.version ? `- Version: ${file.version}` : "",
      file.reason ? `- Reason: ${file.reason}` : "",
      file.hash ? `- Hash: ${file.hash}` : "",
      file.body ? `\n${file.body}\n` : "",
    ]),
    "## Harness",
    "",
    manifest.harnessFile
      ? [
          `- Name: ${manifest.harnessFile.name}`,
          `- ID: ${manifest.harnessFile.id}`,
          `- Path: ${manifest.harnessFile.path || "—"}`,
          `- Hash: ${manifest.harnessFile.hash}`,
          "",
          manifest.harnessFile.body || "",
        ].join("\n")
      : "Direct chat · no Harness file",
    "",
    "## Inputs",
    "",
    ...((manifest.inputFiles || []).length ? manifest.inputFiles : [{ name: "None" }]).flatMap((/** @type {any} */ file, /** @type {any} */ index) => [
      `### I${index + 1} · ${file.name}`,
      file.id ? `- ID: ${file.id}` : "",
      file.kind ? `- Kind: ${file.kind}` : "",
      file.path ? `- Path: ${file.path}` : "",
      file.hash ? `- Hash: ${file.hash}` : "",
      "",
    ]),
    "## Result use",
    "",
    record.resultUse
      ? [
          `- Status: ${record.resultUse.status || "applied"}`,
          `- Destination: ${record.resultUse.targetName || record.resultUse.targetType || "—"} [${record.resultUse.targetId || "—"}]`,
          `- Operation: ${record.resultUse.operation || "—"}`,
          `- Applied: ${record.resultUse.appliedAt || "—"}`,
          record.resultUse.undoneAt ? `- Undone: ${record.resultUse.undoneAt}` : "",
          `- Before hash: ${record.resultUse.beforeHash || "—"}`,
          `- After hash: ${record.resultUse.afterHash || "—"}`,
        ].filter(Boolean).join("\n")
      : "Reply remains temporary writing material.",
    "",
    "## Visibility boundary",
    "",
    manifest.scopeNote || "This record contains the exact application-supplied stack. Provider-side rules, if any, are outside the app.",
  ];
  return lines.filter((/** @type {any} */ line, /** @type {any} */ index) => line !== "" || lines[index - 1] !== "").join("\n").trim();
}

/** @param {{ chatFile?: any, messageRecord?: any, manifest?: any, status?: string, error?: any }} [options] @returns {any} */
function saveClioTalkRunRecord({ chatFile, messageRecord, manifest, status = "completed", error = "" } = {}) {
  const project = getActiveProject();
  const chat = chatFile || getActiveConversationFile();
  if (!project || !chat || !messageRecord) return null;
  const folder = ensureClioTalkRunRecordsFolder();
  const now = new Date().toISOString();
  const shortTime = now.replace("T", " ").replace(/\.\d{3}Z$/, "");
  const recordData = {
    schemaVersion: 1,
    name: `Run ${shortTime}`,
    status,
    createdAt: now,
    sourceChatId: chat.id,
    sourceMessageId: messageRecord.id,
    chatName: chat.name,
    error: String(error || ""),
    manifest: cloneClioRunManifest(manifest),
    resultUse: messageRecord.replyReceipt?.delivery
      ? cloneClioRunManifest(messageRecord.replyReceipt.delivery)
      : null,
  };
  const body = formatClioTalkRunRecordBody(recordData);
  const file = {
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    folderId: folder.id,
    type: "text",
    artifactKind: "clio-run-record",
    name: nextAvailableFileName(recordData.name, folder.id),
    body,
    hash: contentHash(body),
    runRecord: recordData,
    sourceChatId: chat.id,
    sourceMessageId: messageRecord.id,
    createdAt: now,
    updatedAt: now,
  };
  // One shared Run Receipt writer: the adapter keeps the ClioTalk-specific
  // record shape, while persistence, refresh, and listeners live in the
  // run-receipts module (single system, no second parallel store).
  const persisted = window.AISystem6RunReceipts?.persistReceiptFileSync?.(file);
  return persisted?.ok ? file : null;
}

/**
 * @param {any} [file]
 * @returns {any}
 */
function conversationLineage(file) {
  if (!file) return { parent: null, children: [] };
  return {
    parent: file.parentChatId
      ? chatFiles.find((/** @type {any} */ item) => item.id === file.parentChatId && item.type === "chat" && isInActiveProject(item)) || null
      : null,
    children: chatFiles.filter((/** @type {any} */ item) => item.type === "chat" && item.parentChatId === file.id && isInActiveProject(item)),
    missingParentId: file.parentChatId && !chatFiles.some((/** @type {any} */ item) => item.id === file.parentChatId && item.type === "chat" && isInActiveProject(item))
      ? file.parentChatId
      : "",
  };
}

/**
 * @param {any} [file]
 * @returns {any}
 */
function renderChatLineage(file) {
  const { parent, children, missingParentId } = conversationLineage(file);
  if (!parent && !children.length && !missingParentId) return null;

  const lineage = document.createElement("div");
  lineage.className = "button-row chat-lineage";
  const label = document.createElement("strong");
  label.textContent = tr("clio_genealogy");
  lineage.append(label);

  if (parent) {
    const parentButton = document.createElement("button");
    parentButton.type = "button";
    parentButton.className = "btn mini-btn";
    parentButton.textContent = tr("clio_open_parent", parent.name);
    parentButton.onclick = () => openChatFileWindow(parent.id);
    lineage.append(parentButton);
  } else if (missingParentId) {
    const missing = document.createElement("span");
    missing.textContent = tr("parent_chat_file_unavailable");
    lineage.append(missing);
  }
  children.forEach((/** @type {any} */ child) => {
    const childButton = document.createElement("button");
    childButton.type = "button";
    childButton.className = "btn mini-btn";
    childButton.textContent = tr("clio_open_branch", child.name);
    childButton.onclick = () => openChatFileWindow(child.id);
    lineage.append(childButton);
  });
  return lineage;
}

async function editAndResendConversationMessage({ messageId = "", messageIndex = -1, content = "" } = {}) {
  if (activeAbortController) {
    setStatus(tr("task_already_running", localModelState.task || tr("working_locally")));
    return null;
  }
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return null;
  }

  const index = conversation.findIndex((/** @type {any} */ item, /** @type {any} */ candidateIndex) => (
    (messageId && item.id === messageId)
    || (!messageId && candidateIndex === messageIndex)
  ));
  const fallbackIndex = index >= 0
    ? index
    : conversation.findIndex((/** @type {any} */ item) => item.role === "user" && item.content === content);
  if (fallbackIndex < 0) return null;

  const edited = await showInputDialog({
    message: tr("clio_edit_and_resend_prompt"),
    defaultValue: content,
    multiline: true,
  });
  if (!edited?.trim() || edited.trim() === content.trim()) return null;

  const parent = ensureCurrentConversationFile();
  if (!parent) return null;
  const now = new Date().toISOString();
  const siblingNumber = conversationLineage(parent).children.length + 1;
  const branch = {
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    type: "chat",
    name: `${parent.name} — ${tr("clio_branch_name", siblingNumber)}`,
    folderId: parent.folderId || null,
    messages: normalizeChatMessageRecords(conversation.slice(0, fallbackIndex)),
    compressedMemory: { text: "", sourceMessages: 0, updatedAt: "" },
    parentChatId: parent.id,
    forkMessageId: conversation[fallbackIndex]?.id || "",
    forkMessageIndex: fallbackIndex,
    generation: Number(parent.generation || 0) + 1,
    createdAt: now,
    updatedAt: now,
  };
  chatFiles.unshift(branch);
  activeChatFileId = branch.id;
  selectedChatFileId = branch.id;
  conversation.length = 0;
  conversation.push(...branch.messages.map((/** @type {any} */ item) => ({ ...item })));
  restoreClioImageInputsFromConversation?.();
  compressedConversationMemory = { ...branch.compressedMemory };
  messagesEl.replaceChildren();
  conversation.forEach((/** @type {any} */ item, /** @type {any} */ candidateIndex) => addMessage(item.role, item.content, {
    messageRecord: item,
    messageIndex: candidateIndex,
    grounding: item.grounding || null,
  }));
  renderClioTalkWelcome();
  saveD();
  renderDocuments();
  setStatus(tr("clio_branch_created", branch.name));
  await submitUserText(edited.trim(), { taskKind: "chat", branchChatId: branch.id });
  return branch;
}

function activeChatArtifactContext() {
  const file = ensureCurrentConversationFile();
  if (!file) {
    setStatus(tr("no_chat_to_save"));
    return null;
  }
  const lineage = conversationLineage(file);
  return { file, lineage };
}

/**
 * @param {any} [kind]
 * @param {any} [name]
 * @param {any} [body]
 * @returns {Promise<any>}
 */
async function saveClioTalkArtifact(kind, name, body) {
  if (!getActiveProject()) return null;
  const folder = ensureFolder(tr("clio_records_folder"));
  const now = new Date().toISOString();
  const file = {
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    type: "text",
    artifactKind: kind,
    name: nextAvailableFileName(name, folder.id),
    folderId: folder.id,
    body,
    label: "",
    createdAt: now,
    updatedAt: now,
  };
  chatFiles.unshift(file);
  selectedChatFileId = file.id;
  const saved = await saveD();
  renderDocuments();
  openTextFile(file.id);
  // The record exists in this window either way, so it stays selected and
  // open. What must not be said either way is "saved": a refused desk write
  // -- no lease, desk never loaded -- is exactly what System Integrity
  // forbids reporting as a save.
  setStatus(saved ? tr("clio_artifact_saved", file.name) : tr("clio_artifact_saved_unsaved", file.name));
  return file;
}

async function saveClioTalkHarness() {
  const context = activeChatArtifactContext();
  if (!context) return null;
  const { file } = context;
  const assistantRuns = file.messages.filter((/** @type {any} */ item) => item.role === "assistant");
  const sourceNames = [...new Set(assistantRuns.flatMap((/** @type {any} */ item) => item.harness?.contextSources || []).map((/** @type {any} */ source) => source.label).filter(Boolean))];
  const models = [...new Set(assistantRuns.map((/** @type {any} */ item) => item.harness?.model).filter(Boolean))];
  const body = [
    `# ${file.name} — Harness`,
    "",
    `- Chat ID: ${file.id}`,
    `- Parent Chat ID: ${file.parentChatId || "root"}`,
    `- Generation: ${Number(file.generation || 0)}`,
    `- Model: ${models.join(", ") || tr("clio_not_recorded")}`,
    `- Sources: ${sourceNames.join(", ") || tr("clio_no_sources_recorded")}`,
    `- Compressed memory messages: ${Number(file.compressedMemory?.sourceMessages || 0)}`,
    "",
    "## Run records",
    "",
    ...assistantRuns.flatMap((/** @type {any} */ item, /** @type {any} */ index) => [
      `### Run ${index + 1}`,
      `- Task: ${item.harness?.taskKind || "chat"}`,
      `- Model: ${item.harness?.model || tr("clio_not_recorded")}`,
      `- Sources: ${(item.harness?.contextSources || []).map((/** @type {any} */ source) => source.label).filter(Boolean).join(", ") || tr("clio_no_sources_recorded")}`,
      "",
    ]),
  ].join("\n").trim();
  const draft = await saveClioTalkArtifact("task-config-draft", `${file.name} Task Config Draft`, body);
  if (draft) draft.taskConfigStatus = "draft";
  return draft;
}

/**
 * @param {any} [file]
 * @returns {any}
 */
function parseTaskConfig(file) {
  if (!file || file.artifactKind !== "task-config") return { valid: false, reason: "not a task config" };
  let config = file.taskConfig || {};
  try { config = JSON.parse(String(file.body || "{}")); } catch { return { valid: false, reason: "invalid task config JSON" }; }
  file.taskConfig = config;
  const required = ["id", "title", "goal", "inputFileIds", "skillIds", "outputTarget", "outputFormat", "acceptance", "onFailure"];
  const missing = required.filter((/** @type {any} */ key) => config[key] === undefined || config[key] === "");
  if (missing.length) return { valid: false, reason: `missing ${missing.join(", ")}` };
  if (!Array.isArray(config.inputFileIds) || !Array.isArray(config.skillIds)) return { valid: false, reason: "inputs and skills must be arrays" };
  if (!["chat", "teachtext"].includes(config.outputTarget)) return { valid: false, reason: "invalid output target" };
  return { valid: true, config };
}

async function runSelectedTaskConfig() {
  const file = getProjectFiles().find((/** @type {any} */ item) => item.id === selectedChatFileId && item.artifactKind === "task-config");
  const parsed = parseTaskConfig(file);
  if (!parsed.valid) return null;
  const { config } = parsed;
  const taskFolder = ensureTaskFolderForConfig(file, config);
  const inputs = config.inputFileIds.map((/** @type {any} */ id) => getProjectFiles().find((/** @type {any} */ item) => item.id === id)).filter(Boolean);
  if (inputs.length !== config.inputFileIds.length) return null;
  const skills = config.skillIds.map((/** @type {any} */ id) => getProjectFiles().find((/** @type {any} */ item) => item.id === id && item.skillStatus === "enabled")).filter(Boolean);
  if (skills.length !== config.skillIds.length) return null;
  window.nextTaskSkillIds = new Set(skills.map((/** @type {any} */ skill) => skill.id));
  window.nextTaskHarnessFileId = file.id;
  window.nextTaskInputFileIds = new Set(inputs.map((/** @type {any} */ input) => input.id));
  if (typeof renderClioTalkRunAssembly === "function") renderClioTalkRunAssembly();
  const inputText = inputs.map((/** @type {any} */ input) => `# ${input.name}\n\n${input.body || formatChatFile(input)}`).join("\n\n");
  const request = `${config.goal}\n\n${inputText}\n\nAcceptance: ${config.acceptance}\nOn failure: ${config.onFailure}`;
  const teachTextTarget = config.outputTarget === "teachtext" ? getTeachTextFile() : null;
  if (config.outputTarget === "teachtext" && !teachTextTarget) return null;
  if (config.outputTarget === "teachtext") window.AISystem6WindowManager.openWindow("teachText"); else window.AISystem6WindowManager.openWindow("assistant");
  await submitUserText(request, { taskKind: "task-config", maxTokens: 4096 });
  const lastRunMessage = [...conversation].reverse().find((/** @type {any} */ message) => message.runRecordId);
  const receipt = lastRunMessage?.runRecordId
    ? getProjectFiles().find((/** @type {any} */ item) => item.id === lastRunMessage.runRecordId && item.artifactKind === "clio-run-record")
    : null;
  if (receipt) {
    receipt.taskFolderId = taskFolder.id;
    receipt.taskConfigId = config.id;
  }
  if (teachTextTarget && lastAssistantText) {
    await createTeachTextModificationSuggestion(teachTextTarget, lastAssistantText, { taskConfigId: config.id, runRecordId: receipt?.id || "" });
  }
  saveD();
  return file;
}

/**
 * @param {any} [body]
 * @returns {any}
 */
function contentHash(body = "") {
  return window.AISystem6PromptFilesRuntime?.hashPromptBody(String(body || "")) || String(body || "").length.toString(16);
}

/** @param {any} target @param {any} suggestedText @param {{ taskConfigId?: string, runRecordId?: string }} [options] @returns {Promise<any>} */
async function createTeachTextModificationSuggestion(target, suggestedText, { taskConfigId = "", runRecordId = "" } = {}) {
  if (!target || !String(suggestedText || "").trim()) return null;
  if (typeof createDocumentRevision === "function") {
    try {
      await createDocumentRevision({
        documentId: target.id,
        body: target.body,
        origin: "model",
        operation: "proposal-before",
        runRecordId,
      });
    } catch (error) {
      // The pre-proposal revision is the recovery point for an AI overwrite;
      // without it the suggestion must not proceed.
      setStatus(currentLanguage === "zh"
        ? "无法保存建议前的版本历史，AI 建议未生成。"
        : "Could not save the pre-proposal version history; the suggestion was not created.");
      return null;
    }
  }
  const folder = ensureFolder("Modification Suggestions", null);
  const now = new Date().toISOString();
  const originalHash = contentHash(target.body);
  const file = { id: crypto.randomUUID(), projectId: activeProjectId, folderId: folder.id, type: "text", artifactKind: "teachtext-modification-suggestion", name: `${target.name} ${currentLanguage === "zh" ? "修改建议" : "Modification Suggestion"}`, body: String(suggestedText).trim(), suggestion: { targetFileId: target.id, originalHash, targetRange: { start: 0, end: String(target.body || "").length }, suggestedText: String(suggestedText).trim(), reason: currentLanguage === "zh" ? "任务配置的 TeachText 输出先保存为待确认修改建议。" : "Task Config TeachText output is saved as a pending modification suggestion.", taskConfigId, runRecordId, status: "pending" }, createdAt: now, updatedAt: now };
  chatFiles.unshift(file); saveD(); renderDocuments(); renderProjectDisks(); return file;
}

function selectedTeachTextModificationSuggestion() {
  const file = getProjectFiles().find((/** @type {any} */ item) => item.id === selectedChatFileId && item.artifactKind === "teachtext-modification-suggestion");
  return file?.suggestion?.status === "pending" ? file : null;
}

async function viewSelectedTeachTextModificationSuggestionDiff() {
  const suggestionFile = selectedTeachTextModificationSuggestion();
  if (!suggestionFile) return false;
  const suggestion = suggestionFile.suggestion;
  const target = getProjectFiles().find((/** @type {any} */ item) => item.id === suggestion.targetFileId && item.type === "text");
  await showSystemModal([currentLanguage === "zh" ? "修改建议差异" : "Modification suggestion diff", `Target: ${target?.name || suggestion.targetFileId}`, `Original hash: ${suggestion.originalHash}`, "", "--- Original ---", target?.body || "(missing)", "", "--- Suggested ---", suggestion.suggestedText, "", suggestion.reason].join("\n"));
  return true;
}

function rejectSelectedTeachTextModificationSuggestion() {
  const file = selectedTeachTextModificationSuggestion();
  if (!file) return false;
  file.suggestion.status = "rejected"; file.suggestion.rejectedAt = new Date().toISOString(); file.updatedAt = file.suggestion.rejectedAt;
  if (file.suggestion.runRecordId) {
    window.AISystem6RunReceipts?.recordUserAction?.(file.suggestion.runRecordId, { action: "reject" });
  }
  saveD(); renderDocuments(); renderProjectDisks(); return true;
}

async function acceptSelectedTeachTextModificationSuggestion() {
  const file = selectedTeachTextModificationSuggestion();
  if (!file) return false;
  const suggestion = file.suggestion;
  const target = getProjectFiles().find((/** @type {any} */ item) => item.id === suggestion.targetFileId && item.type === "text");
  if (!target || contentHash(target.body) !== suggestion.originalHash) {
    setStatus(tr("the_manuscript_changed_do_not_apply"));
    return false;
  }
  const oldHash = contentHash(target.body);
  if (typeof createDocumentRevision === "function") {
    try {
      await createDocumentRevision({
        documentId: target.id,
        body: target.body,
        origin: "model",
        operation: "accept-proposal",
        runRecordId: suggestion.runRecordId || "",
      });
    } catch (error) {
      setStatus(currentLanguage === "zh"
        ? "无法保存接受建议前的版本历史，正文未被覆盖。"
        : "Could not save the pre-accept version history; the manuscript was not overwritten.");
      return false;
    }
  }
  target.body = suggestion.suggestedText; target.updatedAt = new Date().toISOString();
  const newHash = contentHash(target.body);
  suggestion.status = "accepted"; suggestion.acceptedAt = target.updatedAt; suggestion.oldHash = oldHash; suggestion.newHash = newHash;
  if (target.id === activeTextFileId) { teachTextBodyInput.value = target.body; markTeachTextModified(); refreshTeachTextDocumentState(); }
  if (suggestion.runRecordId) {
    window.AISystem6RunReceipts?.recordUserAction?.(suggestion.runRecordId, { action: "accept", finalBodyHash: newHash });
  }
  const receipt = await saveClioTalkArtifact("teachtext-modification-acceptance-receipt", `${target.name} ${currentLanguage === "zh" ? "修改接受记录" : "Modification Acceptance Receipt"}`, `Target file ID: ${target.id}\nOld hash: ${oldHash}\nNew hash: ${newHash}\nSuggestion ID: ${file.id}\nRun record ID: ${suggestion.runRecordId || ""}`);
  if (receipt) suggestion.acceptanceRunRecordId = receipt.id;
  saveD(); renderDocuments(); renderProjectDisks(); return true;
}

/**
 * @param {any} [file]
 * @param {any} [config]
 * @returns {any}
 */
function ensureTaskFolderForConfig(file, config) {
  const root = ensureFolder(config.title || file.name, null);
  ["Conversation", "Task Config", "Context", "Artifacts", "Run Records", "Retrospective", "Checkpoints"].forEach((/** @type {any} */ name) => ensureFolder(name, root.id));
  file.taskFolderId = root.id;
  return root;
}

function taskConfigForCheckpoint() {
  const file = getProjectFiles().find((/** @type {any} */ item) => item.id === selectedChatFileId && item.artifactKind === "task-config");
  const parsed = parseTaskConfig(file);
  return parsed.valid ? { file, config: parsed.config } : null;
}

/**
 * @param {any} [chat]
 * @returns {any}
 */
function taskCheckpointContextSources(chat) {
  const assistant = [...(chat?.messages || [])].reverse().find((/** @type {any} */ message) => message.role === "assistant");
  return (assistant?.grounding?.sources || []).map((/** @type {any} */ source) => ({ key: source.key || "", label: source.label || "", kind: source.kind || "" }));
}

function createTaskCheckpoint() {
  const task = taskConfigForCheckpoint();
  if (!task) return null;
  const root = ensureTaskFolderForConfig(task.file, task.config);
  const folder = ensureFolder("Checkpoints", root.id);
  const chatId = task.file.taskLifecycle?.chatId || activeChatFileId || "";
  const chat = getProjectFiles().find((/** @type {any} */ item) => item.id === chatId && item.type === "chat");
  const taskConfigHash = contentHash(JSON.stringify(task.config));
  const artifacts = getProjectFiles().filter((/** @type {any} */ item) => item.sourceChatId === chatId || item.taskConfigId === task.config.id).map((/** @type {any} */ item) => ({ id: item.id, name: item.name, version: contentHash(item.body), artifactKind: item.artifactKind || item.type }));
  const pendingSuggestions = getProjectFiles().filter((/** @type {any} */ item) => item.artifactKind === "teachtext-modification-suggestion" && item.suggestion?.status === "pending").map((/** @type {any} */ item) => item.id);
  const now = new Date().toISOString();
  const checkpoint = { schemaVersion: 1, taskConfigFileId: task.file.id, taskConfigId: task.config.id, taskConfigHash, chatId, contextSources: taskCheckpointContextSources(chat), artifacts, pendingSuggestionIds: pendingSuggestions, createdAt: now };
  const file = { id: crypto.randomUUID(), projectId: activeProjectId, folderId: folder.id, type: "text", artifactKind: "task-checkpoint", name: `${task.config.title || task.file.name} ${currentLanguage === "zh" ? "检查点" : "Checkpoint"} ${now}`, body: JSON.stringify(checkpoint, null, 2), checkpoint, createdAt: now, updatedAt: now };
  chatFiles.unshift(file); saveD(); renderDocuments(); renderProjectDisks(); return file;
}

/**
 * @param {any} [file]
 * @returns {any}
 */
function parseTaskCheckpoint(file) {
  if (!file || file.artifactKind !== "task-checkpoint") return null;
  try {
    const checkpoint = JSON.parse(String(file.body || "{}"));
    return checkpoint.schemaVersion === 1 && checkpoint.taskConfigFileId ? checkpoint : null;
  } catch { return null; }
}

/**
 * @param {any} [checkpoint]
 * @param {any} [taskFile]
 * @returns {any}
 */
function saveTaskCheckpointRestoreReceipt(checkpoint, taskFile) {
  const folder = ensureFolder(tr("clio_records_folder"));
  const now = new Date().toISOString();
  const file = { id: crypto.randomUUID(), projectId: activeProjectId, folderId: folder.id, type: "text", artifactKind: "task-checkpoint-restore-receipt", name: `${currentLanguage === "zh" ? "检查点恢复运行记录" : "Checkpoint Restore Run Receipt"} ${now}`, body: `Checkpoint task config ID: ${checkpoint.taskConfigId}\nTask config hash: ${checkpoint.taskConfigHash}\nChat ID: ${checkpoint.chatId}\nPending suggestion IDs: ${checkpoint.pendingSuggestionIds.join(", ") || "—"}\nRestored task config file: ${taskFile.id}\nNo later files were removed.`, createdAt: now, updatedAt: now };
  chatFiles.unshift(file); saveD(); renderDocuments(); renderProjectDisks(); return file;
}

async function restoreSelectedTaskCheckpoint() {
  const file = getProjectFiles().find((/** @type {any} */ item) => item.id === selectedChatFileId && item.artifactKind === "task-checkpoint");
  const checkpoint = parseTaskCheckpoint(file);
  const taskFile = checkpoint && getProjectFiles().find((/** @type {any} */ item) => item.id === checkpoint.taskConfigFileId && item.artifactKind === "task-config");
  if (!checkpoint || !taskFile) return false;
  const currentChatId = taskFile.taskLifecycle?.chatId || "";
  await showSystemModal([currentLanguage === "zh" ? "恢复检查点将切换以下任务引用：" : "Restoring this checkpoint will switch these task references:", `Chat: ${currentChatId || "—"} → ${checkpoint.chatId || "—"}`, `Task Config hash: ${contentHash(JSON.stringify(parseTaskConfig(taskFile).config || {}))} → ${checkpoint.taskConfigHash}`, `${currentLanguage === "zh" ? "待处理修改建议" : "Pending modification suggestions"}: ${checkpoint.pendingSuggestionIds.join(", ") || "—"}`, currentLanguage === "zh" ? "不会删除检查点之后创建的文件。" : "No files created after the checkpoint will be removed."].join("\n"));
  if ((await showSystemModal(
    currentLanguage === "zh" ? "确认恢复这些任务引用？" : "Restore these task references?",
    "confirm"
  )) !== "yes") return false;
  taskFile.taskLifecycle = { ...(taskFile.taskLifecycle || {}), state: "running", chatId: checkpoint.chatId, taskFolderId: taskFile.taskFolderId || "", restoredCheckpointId: file.id, updatedAt: new Date().toISOString() };
  selectedChatFileId = taskFile.id;
  if (checkpoint.chatId) openChatFileWindow(checkpoint.chatId);
  saveTaskCheckpointRestoreReceipt(checkpoint, taskFile);
  return true;
}

/**
 * @param {any} [state]
 * @returns {any}
 */
function setTaskConfigLifecycle(state) {
  const file = getProjectFiles().find((/** @type {any} */ item) => item.id === selectedChatFileId && item.artifactKind === "task-config");
  const parsed = parseTaskConfig(file);
  if (!parsed.valid) return false;
  file.taskLifecycle = { ...(file.taskLifecycle || {}), state, chatId: activeChatFileId || "", taskFolderId: file.taskFolderId || "", updatedAt: new Date().toISOString() };
  saveD();
  return true;
}

function resumeSelectedTaskConfig() {
  const file = getProjectFiles().find((/** @type {any} */ item) => item.id === selectedChatFileId && item.artifactKind === "task-config");
  const chatId = file?.taskLifecycle?.chatId;
  if (!file || !chatId) return false;
  openChatFileWindow(chatId);
  setTaskConfigLifecycle("running");
  return true;
}

function createTaskConfigFromSelectedDraft() {
  const draft = getProjectFiles().find((/** @type {any} */ item) => item.id === selectedChatFileId && item.artifactKind === "task-config-draft");
  if (!draft) return null;
  const now = new Date().toISOString();
  const folder = ensureFolder("Task Configs", null);
  const config = { id: crypto.randomUUID(), title: draft.name.replace(/ Task Config Draft$/, ""), goal: "", inputFileIds: [], skillIds: [], outputTarget: "chat", outputFormat: "markdown", acceptance: "", onFailure: "report failure" };
  const file = { id: crypto.randomUUID(), projectId: activeProjectId, folderId: folder.id, type: "text", artifactKind: "task-config", name: `${config.title} Task Config`, body: JSON.stringify(config, null, 2), taskConfig: config, sourceDraftId: draft.id, createdAt: now, updatedAt: now };
  chatFiles.unshift(file); saveD(); renderDocuments(); renderProjectDisks(); return file;
}

async function saveClioTalkSkillDraft() {
  const context = activeChatArtifactContext();
  if (!context) return null;
  const { file } = context;
  const userRequests = file.messages.filter((/** @type {any} */ item) => item.role === "user").map((/** @type {any} */ item) => `- ${item.content}`);
  const body = [
    `# ${file.name} Skill`,
    "",
    "## Purpose",
    "",
    userRequests[0] || `- ${file.name}`,
    "",
    "## When to use",
    "",
    "- Reuse this workflow when a new task has the same goal, inputs, and acceptance boundary.",
    "",
    "## Workflow",
    "",
    ...userRequests,
    "",
    "## Harness requirements",
    "",
    "- Record model, attached sources, constraints, outputs, and verification evidence.",
    "- Keep project facts in project files; keep transient reasoning out of durable memory.",
    "",
    "## Review checklist",
    "",
    "- [ ] Outcome matches the original request",
    "- [ ] Sources and assumptions are traceable",
    "- [ ] Help and product behavior still agree",
  ].join("\n").trim();
  return saveClioTalkArtifact("skill-draft", `${file.name} SKILL`, body);
}

/**
 * @param {any} [file]
 * @returns {any}
 */
function parseProjectSkillFile(file) {
  if (!file || file.artifactKind !== "ai-skill") return { valid: false, reason: "not a skill file" };
  const manifest = file.skillManifest || {};
  const capabilities = Array.isArray(manifest.capabilities) ? manifest.capabilities : [];
  if (!manifest.id || !manifest.name || !manifest.version) return { valid: false, reason: "missing id, name, or version" };
  if (!/^[a-z0-9][a-z0-9.-]*$/i.test(manifest.id) || /\.\.|[\\/]/.test(manifest.id)) return { valid: false, reason: "invalid skill id path" };
  if (capabilities.some((/** @type {any} */ capability) => !["prompt", "references"].includes(capability))) return { valid: false, reason: "unknown capability" };
  if (/\b(script|scripts|write|filesystem|shell)\b/i.test(JSON.stringify(manifest))) return { valid: false, reason: "scripts or write scope are not allowed" };
  if (!String(file.body || "").trim()) return { valid: false, reason: "missing SKILL.md prompt" };
  return { valid: true, manifest, references: Array.isArray(file.skillReferences) ? file.skillReferences : [] };
}

function getEnabledProjectSkills() {
  return getProjectFiles()
    .filter((/** @type {any} */ file) => file.artifactKind === "ai-skill" && file.skillStatus === "enabled")
    .map((/** @type {any} */ file) => ({ file, parsed: parseProjectSkillFile(file) }))
    .filter((/** @type {any} */ entry) => entry.parsed.valid);
}

function getSkillAutoCallSettingsFile({ create = false } = {}) {
  let file = getProjectFiles().find((/** @type {any} */ item) => item.artifactKind === "skill-auto-call-settings");
  if (file || !create || !activeProjectId) return file || null;
  const folder = ensureFolder("Project Settings", null);
  const now = new Date().toISOString();
  file = {
    id: crypto.randomUUID(), projectId: activeProjectId, folderId: folder.id, type: "text", artifactKind: "skill-auto-call-settings",
    name: currentLanguage === "zh" ? "技能自动调用状态.json" : "Skill Auto Call Status.json",
    body: JSON.stringify({ enabled: false, allowedSkillIds: [], readScopes: ["project"] }, null, 2),
    skillAutoCall: { enabled: false, allowedSkillIds: [], readScopes: ["project"] }, createdAt: now, updatedAt: now,
  };
  chatFiles.unshift(file); saveD(); renderDocuments(); renderProjectDisks();
  return file;
}

function readSkillAutoCallSettings() {
  const file = getSkillAutoCallSettingsFile();
  if (!file) return { enabled: false, allowedSkillIds: [], readScopes: ["project"] };
  try {
    const parsed = JSON.parse(String(file.body || "{}"));
    return {
      enabled: parsed.enabled === true,
      allowedSkillIds: Array.isArray(parsed.allowedSkillIds) ? parsed.allowedSkillIds : [],
      readScopes: Array.isArray(parsed.readScopes) ? parsed.readScopes : ["project"],
    };
  } catch {
    return { enabled: false, allowedSkillIds: [], readScopes: ["project"] };
  }
}

/**
 * @param {any} [userText]
 * @returns {any}
 */
function getAutoCallableProjectSkills(userText = "") {
  const settings = readSkillAutoCallSettings();
  if (!settings.enabled) return [];
  const allowed = new Set(settings.allowedSkillIds);
  return suggestProjectSkillsForTask(userText).filter((/** @type {any} */ entry) => { const { file, parsed } = entry; return (
    allowed.has(file.id)
    && parsed.manifest.capabilities.every((/** @type {any} */ capability) => ["prompt", "references"].includes(capability))
    && Array.isArray(parsed.manifest.readScopes)
    && parsed.manifest.readScopes.length > 0
    && parsed.manifest.readScopes.every((/** @type {any} */ scope) => scope === "project")
  ); });
}

async function configureSkillAutoCall() {
  const file = getSkillAutoCallSettingsFile({ create: true });
  if (!file) return false;
  const eligible = getEnabledProjectSkills().filter(({ parsed }) => (
    parsed.manifest.capabilities.every((/** @type {any} */ capability) => ["prompt", "references"].includes(capability))
    && Array.isArray(parsed.manifest.readScopes)
    && parsed.manifest.readScopes.length > 0
    && parsed.manifest.readScopes.every((/** @type {any} */ scope) => scope === "project")
  ));
  const current = readSkillAutoCallSettings();
  const enabled = await showSystemModal(
    currentLanguage === "zh" ? "开启项目的只读技能自动调用？仅已列入状态文件、且仅有 prompt/references 与 project 读取范围的技能可自动调用。" : "Enable project read-only Skill auto calls? Only Skills listed in this status file with prompt/references and project-only read scope can run automatically.",
    "confirm"
  ) === "yes";
  /** @type {any[]} */
  let allowedSkillIds = [];
  if (enabled && eligible.length) {
    const choice = await showInputDialog({
      message: [
        currentLanguage === "zh" ? "输入可自动调用的技能编号（例如 1,2）：" : "Enter Skill numbers allowed to auto-call (for example 1,2):",
        eligible.map((/** @type {any} */ entry, /** @type {any} */ index) => `${index + 1}. ${entry.parsed.manifest.name} v${entry.parsed.manifest.version}`).join("\n"),
      ].join("\n\n"),
      placeholder: currentLanguage === "zh" ? "例如 1,2" : "e.g. 1,2",
    });
    allowedSkillIds = String(choice || "").split(",").map((/** @type {any} */ value) => eligible[Number(value.trim()) - 1]?.file.id).filter(Boolean);
  }
  const settings = { enabled: enabled && allowedSkillIds.length > 0, allowedSkillIds, readScopes: ["project"] };
  file.body = JSON.stringify(settings, null, 2); file.skillAutoCall = settings; file.updatedAt = new Date().toISOString();
  markDeskDirty("chatFiles", file.id);
  saveD(); renderDocuments(); renderProjectDisks(); openTextFile(file.id);
  return true;
}

/**
 * @param {any} [skills]
 * @returns {any}
 */
function saveSkillAutoCallReceipt(skills) {
  if (!skills?.length || !getActiveProject()) return null;
  const folder = ensureFolder(tr("clio_records_folder"));
  const now = new Date().toISOString();
  const file = { id: crypto.randomUUID(), projectId: activeProjectId, folderId: folder.id, type: "text", artifactKind: "skill-auto-call-receipt", name: `${currentLanguage === "zh" ? "技能自动调用运行记录" : "Skill Auto Call Run Receipt"} ${now}`, autoSkillIds: skills.map((/** @type {any} */ entry) => entry.file.id), body: ["# Skill Auto Call Run Receipt", "", `- Time: ${now}`, `- Skills: ${skills.map((/** @type {any} */ entry) => `${entry.parsed.manifest.name} v${entry.parsed.manifest.version} [${entry.file.id}]`).join(", ")}`, "- Permission: read-only prompt/references; project read scope only"].join("\n"), createdAt: now, updatedAt: now };
  chatFiles.unshift(file); saveD(); renderDocuments(); renderProjectDisks(); return file;
}

async function disableAutoCalledSkillFromSelectedReceipt() {
  const receipt = getProjectFiles().find((/** @type {any} */ item) => item.id === selectedChatFileId && item.artifactKind === "skill-auto-call-receipt");
  if (!receipt?.autoSkillIds?.length) return false;
  const settingsFile = getSkillAutoCallSettingsFile({ create: true });
  const settings = readSkillAutoCallSettings();
  const skills = receipt.autoSkillIds.map((/** @type {any} */ id) => getProjectFiles().find((/** @type {any} */ file) => file.id === id)).filter(Boolean);
  const choice = await showInputDialog({
    message: [
      currentLanguage === "zh" ? "输入要停用自动调用的技能编号：" : "Enter the auto-called Skill number to disable:",
      skills.map((/** @type {any} */ skill, /** @type {any} */ index) => `${index + 1}. ${skill.skillManifest?.name || skill.name}`).join("\n"),
    ].join("\n\n"),
    placeholder: currentLanguage === "zh" ? "例如 1" : "e.g. 1",
  });
  const skill = skills[Number(choice) - 1];
  if (!skill) return false;
  const next = { ...settings, allowedSkillIds: settings.allowedSkillIds.filter((/** @type {any} */ id) => id !== skill.id) };
  if (!next.allowedSkillIds.length) next.enabled = false;
  settingsFile.body = JSON.stringify(next, null, 2); settingsFile.skillAutoCall = next; settingsFile.updatedAt = new Date().toISOString();
  saveD(); renderDocuments(); renderProjectDisks(); return true;
}

async function selectProjectSkillForNextTask() {
  const skills = getEnabledProjectSkills();
  if (!skills.length) return false;
  const choice = await showInputDialog({
    message: [
      currentLanguage === "zh" ? "按顺序输入本次使用的技能编号（例如 1,2）：" : "Enter skill numbers in order for this task (for example 1,2):",
      skills.map((/** @type {any} */ entry, /** @type {any} */ index) => `${index + 1}. ${entry.parsed.manifest.name} v${entry.parsed.manifest.version}`).join("\n"),
    ].join("\n\n"),
    placeholder: currentLanguage === "zh" ? "例如 1,2" : "e.g. 1,2",
  });
  const selected = String(choice || "").split(",").map((/** @type {any} */ value) => skills[Number(value.trim()) - 1]).filter(Boolean);
  if (!selected.length) return false;
  window.nextTaskSkillIds = new Set(selected.map((/** @type {any} */ entry) => entry.file.id));
  if (typeof renderClioTalkRunAssembly === "function") renderClioTalkRunAssembly();
  return true;
}

/**
 * @param {any} [text]
 * @returns {any}
 */
function suggestProjectSkillsForTask(text = "") {
  const query = String(text || "").toLowerCase();
  return getEnabledProjectSkills().filter(({ parsed }) => {
    const haystack = `${parsed.manifest.name} ${parsed.manifest.description} ${(parsed.manifest.capabilities || []).join(" ")}`.toLowerCase();
    return !query || query.split(/\s+/).some((/** @type {any} */ word) => word.length > 2 && haystack.includes(word));
  });
}

/**
 * @param {any} [text]
 * @returns {Promise<any>}
 */
async function confirmSuggestedProjectSkill(text = "") {
  const candidates = suggestProjectSkillsForTask(text);
  if (!candidates.length) return false;
  const first = candidates[0];
  const accepted = await showSystemModal(
    currentLanguage === "zh" ? `建议使用：${first.parsed.manifest.name}。是否用于本次任务？` : `Suggested: ${first.parsed.manifest.name}. Use it for this task?`,
    "confirm"
  ) === "yes";
  window.lastSkillSuggestion = { candidates: candidates.map((/** @type {any} */ entry) => entry.file.id), selected: accepted ? first.file.id : "", reason: "manifest description and capabilities" };
  if (accepted) window.nextTaskSkillIds = new Set([first.file.id]);
  if (typeof renderClioTalkRunAssembly === "function") renderClioTalkRunAssembly();
  return accepted;
}

async function createProjectSkillFromSelectedDraft() {
  const draft = getProjectFiles().find((/** @type {any} */ file) => file.id === selectedChatFileId && file.artifactKind === "skill-draft");
  if (!draft) return null;
  const name = await showInputDialog({
    title: currentLanguage === "zh" ? "技能名称" : "Skill name",
    defaultValue: draft.name.replace(/\s+SKILL$/i, ""),
  });
  if (!name?.trim()) return null;
  const id = String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!id) return null;
  const folder = ensureFolder("Skills", null);
  const now = new Date().toISOString();
  const file = {
    id: crypto.randomUUID(), projectId: activeProjectId, folderId: folder.id, type: "text", artifactKind: "ai-skill",
    name: `${name.trim()} SKILL.md`, body: String(draft.body || "").trim(), skillStatus: "enabled",
    skillManifest: { id, name: name.trim(), version: "0.1.0", description: "Project Skill draft", status: "enabled", source: { draftId: draft.id }, capabilities: ["prompt", "references"], readScopes: ["project"] },
    skillReferences: [], sourceDraftId: draft.id, createdAt: now, updatedAt: now,
  };
  const parsed = parseProjectSkillFile(file);
  if (!parsed.valid) return null;
  chatFiles.unshift(file);
  saveD(); renderDocuments(); renderProjectDisks();
  return file;
}

/**
 * @param {any} [name]
 * @returns {any}
 */
function parseMountedSkillPackage(name = selectedMountedFile) {
  const text = String(mountedTextDisk.fileBodies[name] || "").trim();
  if (!/\.skill\.json$/i.test(name || "")) return { valid: false, reason: "not a .skill.json package" };
  try {
    const pkg = JSON.parse(text);
    const candidate = { artifactKind: "ai-skill", skillManifest: pkg.manifest, body: pkg.skill || "", skillReferences: pkg.references || [] };
    const parsed = parseProjectSkillFile(candidate);
    return parsed.valid ? { ...parsed, package: pkg, name } : parsed;
  } catch {
    return { valid: false, reason: "invalid skill package JSON" };
  }
}

async function installMountedSkillPackage() {
  const parsed = parseMountedSkillPackage();
  if (!parsed.valid || !activeProjectId) return null;
  const existing = getProjectFiles().filter((/** @type {any} */ file) => file.artifactKind === "ai-skill" && file.skillManifest?.id === parsed.manifest.id);
  let mode = "install";
  if (existing.length) {
    mode = await showInputDialog({
      message: currentLanguage === "zh" ? "发现相同技能 ID：输入 replace 替换、keep 保留两者，或 cancel 取消。" : "Duplicate Skill ID: enter replace, keep, or cancel.",
      defaultValue: "cancel",
    }) || "cancel";
    if (!/^(replace|keep)$/i.test(mode)) return null;
    if (/^replace$/i.test(mode)) existing.forEach((/** @type {any} */ file) => chatFiles.splice(chatFiles.indexOf(file), 1));
  }
  const folder = ensureFolder("Disabled Skills", null);
  const now = new Date().toISOString();
  const suffix = /^keep$/i.test(mode) ? `-${crypto.randomUUID().slice(0, 6)}` : "";
  const file = {
    id: crypto.randomUUID(), projectId: activeProjectId, folderId: folder.id, type: "text", artifactKind: "ai-skill",
    name: `${parsed.manifest.name} SKILL.md`, body: parsed.package.skill, skillManifest: { ...parsed.manifest, id: `${parsed.manifest.id}${suffix}`, status: "disabled", source: { mountedFile: parsed.name, trusted: false } },
    skillReferences: parsed.package.references || [], skillStatus: "disabled", createdAt: now, updatedAt: now,
  };
  chatFiles.unshift(file); saveD(); renderDocuments(); renderProjectDisks(); return file;
}

async function previewMountedSkillPackage() {
  const parsed = parseMountedSkillPackage();
  if (!parsed.valid) return false;
  await showSystemModal([
    `${parsed.manifest.name} v${parsed.manifest.version}`,
    parsed.manifest.description || "",
    `Capabilities: ${(parsed.manifest.capabilities || []).join(", ")}`,
    `Source: ${parsed.name}`,
  ].filter(Boolean).join("\n"), "alert");
  return true;
}

function toggleSelectedProjectSkill() {
  const file = getProjectFiles().find((/** @type {any} */ item) => item.id === selectedChatFileId && item.artifactKind === "ai-skill");
  if (!file) return false;
  const enabled = file.skillStatus !== "enabled";
  file.skillStatus = enabled ? "enabled" : "disabled";
  file.skillManifest = { ...(file.skillManifest || {}), status: file.skillStatus };
  const folder = ensureFolder(enabled ? "Skills" : "Disabled Skills", null);
  file.folderId = folder.id; file.updatedAt = new Date().toISOString();
  markDeskDirty("chatFiles", file.id);
  saveD(); renderDocuments(); renderProjectDisks(); return true;
}

async function saveClioTalkRetrospective() {
  const context = activeChatArtifactContext();
  if (!context) return null;
  const { file, lineage } = context;
  const userMessages = file.messages.filter((/** @type {any} */ item) => item.role === "user");
  const assistantMessages = file.messages.filter((/** @type {any} */ item) => item.role === "assistant");
  const body = [
    `# ${file.name} — ${tr("clio_retrospective")}`,
    "",
    "## Outcome",
    "",
    assistantMessages.at(-1)?.content || tr("clio_not_recorded"),
    "",
    "## Intent trail",
    "",
    ...userMessages.map((/** @type {any} */ item) => `- ${item.content}`),
    "",
    "## Genealogy",
    "",
    `- Parent: ${lineage.parent?.name || "root"}`,
    `- Children: ${lineage.children.map((/** @type {any} */ item) => item.name).join(", ") || "none"}`,
    `- Generation: ${Number(file.generation || 0)}`,
    "",
    "## Review",
    "",
    "- What worked:",
    "- What failed or drifted:",
    "- What should become a reusable Skill:",
    "- Next action:",
  ].join("\n").trim();
  const retrospective = await saveClioTalkArtifact("retrospective", `${file.name} ${tr("clio_retrospective")}`, body);
  if (retrospective) {
    retrospective.sourceChatId = file.id;
    retrospective.sourceMessageIds = file.messages.map((/** @type {any} */ item) => item.id).filter(Boolean);
    retrospective.artifactIds = chatFiles.filter((/** @type {any} */ item) => item.sourceChatId === file.id).map((/** @type {any} */ item) => item.id);
    saveD();
  }
  return retrospective;
}

function attachSelectedRetrospectiveToNextTask() {
  const file = getProjectFiles().find((/** @type {any} */ item) => item.id === selectedChatFileId && item.artifactKind === "retrospective");
  if (!file) return false;
  window.nextTaskRetrospectiveIds = new Set([file.id]);
  if (typeof renderClioTalkRunAssembly === "function") renderClioTalkRunAssembly();
  return true;
}

async function createSkillDraftFromSelectedRetrospective() {
  const file = getProjectFiles().find((/** @type {any} */ item) => item.id === selectedChatFileId && item.artifactKind === "retrospective");
  if (!file) return null;
  // A Skill draft is a new file beside the retrospective. It installs nothing
  // and enables nothing, and it is deleted like any other draft file, so the
  // menu command is the whole decision.
  const draft = await saveClioTalkArtifact("skill-draft", `${file.name} Skill Draft`, [
    `# ${file.name} Skill Draft`, "", "## Source retrospective", `- ${file.id}`, "", "## Reusable workflow", file.body || "",
  ].join("\n"));
  if (draft) {
    draft.sourceRetrospectiveId = file.id;
    draft.sourceChatId = file.sourceChatId || "";
    saveD();
    setStatus(tr("skill_draft_saved", draft.name));
  }
  return draft;
}

/**
 * @param {any} [mode]
 * @returns {any}
 */
function configureSaveDialog(mode) {
  saveDialogMode = mode;
  const isTeachText = mode === "teachtext";
  const isTemporaryChat = mode === "temporary-chat";
  const saveWindow = AISystem6WindowManager.getWindow("saveChat");
  if (saveWindow) saveWindow.dataset.app = isTeachText ? "teachText" : "clioTalk";
  if (saveChatTitleEl) {
    saveChatTitleEl.textContent = tr(
      isTeachText ? "save_text_title"
        : isTemporaryChat ? "clio_temporary_save_title"
          : "save_chat_title"
    );
  }
  if (saveChatHintEl) {
    const runCount = conversation.filter((/** @type {any} */ message) => message?.runManifest).length;
    saveChatHintEl.textContent = isTeachText
      ? tr("saved_text_hint")
      : isTemporaryChat
        ? tr("clio_temporary_save_preview", conversation.length, runCount)
        : tr("saved_chats_hint");
  }
  if (chatFileNameInput) {
    chatFileNameInput.readOnly = isTeachText;
    chatFileNameInput.classList.toggle("is-derived-name", isTeachText);
  }
}

function openSaveChatDialog() {
  if (!conversation.length) {
    setStatus(tr("no_chat_to_save"));
    return;
  }
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  const activeFile = getActiveConversationFile();
  configureSaveDialog(clioTalkTemporaryMode ? "temporary-chat" : "chat");
  chatFileNameInput.value = activeFile?.name || window.AISystem6ExportImport.getChatFileTitle();
  const activeFolder = activeFile?.folderId
    ? getProjectFolders().find((/** @type {any} */ folder) => folder.id === activeFile.folderId)
    : null;
  chatFolderNameInput.value = activeFolder?.name || window.AISystem6ProjectDisk.preferredFolderName();
  renderFolderSuggestions();
  window.AISystem6WindowManager.openWindow("saveChat");
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function openSaveTextDialog(options = {}) {
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  pendingTeachTextSaveOptions = options;
  configureSaveDialog("teachtext");
  chatFileNameInput.value = getTeachTextDocumentName();
  chatFolderNameInput.value = teachTextFolderInput.value.trim() || window.AISystem6ProjectDisk.preferredFolderName();
  renderFolderSuggestions();
  window.AISystem6WindowManager.openWindow("saveChat");
  chatFolderNameInput.focus({ preventScroll: true });
}

function closeSaveChatDialog() {
  const returnToTeachText = saveDialogMode === "teachtext";
  pendingTeachTextSaveOptions = null;
  window.AISystem6WindowManager.closeWindow("saveChat");
  saveDialogMode = "chat";
  const saveWindow = AISystem6WindowManager.getWindow("saveChat");
  if (saveWindow) saveWindow.dataset.app = "clioTalk";
  if (returnToTeachText) window.AISystem6WindowManager.openWindow("teachText");
}

/**
 * @param {any} [message]
 * @returns {any}
 */
function clioTalkRunStatusForMessage(message) {
  if (message?.deliveryState === "failed") return "failed";
  if (message?.stopped) return "stopped";
  if (message?.incomplete) return "incomplete";
  return "completed";
}

function renderCurrentClioTalkConversation() {
  messagesEl.replaceChildren();
  conversation.forEach((/** @type {any} */ item, /** @type {any} */ index) => addMessage(item.role, item.content, {
    messageRecord: item,
    messageIndex: index,
    grounding: item.grounding || null,
  }));
  renderClioTalkWelcome();
  renderClioTalkFileBar();
  renderClioTalkRunAssembly();
  scrollMessagesToLatest({ force: true });
}

/**
 * @param {any} [name]
 * @param {any} [folderName]
 * @returns {any}
 */
function saveCurrentChatAsFile(name, folderName) {
  if (!conversation.length) return null;
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return null;
  }

  const folder = ensureFolder(folderName);
  const convertingTemporaryChat = clioTalkTemporaryMode;
  const existing = convertingTemporaryChat ? null : getActiveConversationFile();
  const now = new Date().toISOString();
  const file = existing || {
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    type: "chat",
    messages: [],
    compressedMemory: { text: "", sourceMessages: 0, updatedAt: "" },
    generation: 0,
    titleMode: "manual",
    createdAt: now,
    updatedAt: now,
  };
  file.name = (name || "Untitled Chat").trim() || "Untitled Chat";
  file.folderId = folder.id;
  file.titleMode = "manual";
  file.messages = normalizeChatMessageRecords(conversation);
  file.compressedMemory = { ...compressedConversationMemory };
  file.updatedAt = now;
  if (!existing) chatFiles.unshift(file);
  // Saving over the conversation that is already filed changes a record the
  // desk holds; a new one needs no report.
  else markDeskDirty("chatFiles", file.id);
  activeChatFileId = file.id;
  selectedFolderId = folder.id;
  selectedChatFileId = file.id;

  if (convertingTemporaryChat) {
    clioTalkTemporaryMode = false;
    conversation.forEach((/** @type {any} */ message) => {
      message.temporaryChat = false;
      if (message.requestOptions) delete message.requestOptions.temporaryChat;
      if (!message.runManifest || message.runRecordId) return;
      const runRecord = saveClioTalkRunRecord({
        chatFile: file,
        messageRecord: message,
        manifest: message.runManifest,
        status: clioTalkRunStatusForMessage(message),
      });
      message.runRecordId = runRecord?.id || "";
    });
    file.messages = normalizeChatMessageRecords(conversation);
  }

  saveD();
  renderDocuments();
  window.AISystem6WindowManager.closeWindow("saveChat");
  renderCurrentClioTalkConversation();
  window.AISystem6WindowManager.openWindow("assistant");
  setStatus(tr(convertingTemporaryChat ? "clio_temporary_saved" : "clio_conversation_saved", file.name));
  if (typeof window.AISystem6WorkingSession?.scheduleWorkingSessionSave === "function") window.AISystem6WorkingSession.scheduleWorkingSessionSave();
  return file;
}

async function renameActiveClioTalkConversation() {
  const file = getActiveConversationFile();
  if (!file || clioTalkTemporaryMode) return false;
  const name = String(await showInputDialog({
    message: tr("rename_file_prompt"),
    defaultValue: file.name,
  }) || "").trim();
  if (!name || name === file.name) return false;
  file.name = name;
  file.titleMode = "manual";
  file.updatedAt = new Date().toISOString();
  markDeskDirty("chatFiles", file.id);
  saveD();
  renderDocuments();
  renderClioTalkFileBar();
  setStatus(tr("clio_conversation_renamed", file.name));
  return true;
}

function currentClioTalkMarkdownFile() {
  const active = getActiveConversationFile();
  return {
    id: active?.id || "temporary",
    name: active?.name || tr("clio_temporary_chat"),
    parentChatId: active?.parentChatId || "",
    forkMessageId: active?.forkMessageId || "",
    generation: Number(active?.generation || 0),
    messages: normalizeChatMessageRecords(conversation),
  };
}

function copyCurrentClioTalkMarkdown() {
  if (!conversation.length) return setStatus(tr("no_chat_to_save"));
  return copyMarkdown(formatChatFileMarkdown(currentClioTalkMarkdownFile()));
}

async function downloadCurrentClioTalkMarkdown() {
  if (!conversation.length) return setStatus(tr("no_chat_to_save"));
  const file = currentClioTalkMarkdownFile();
  const markdown = formatChatFileMarkdown(file);
  // Saved chats historically burned to the Project CD on download; keep that
  // combined meaning, but burn FIRST and only claim success when both land.
  if (!clioTalkTemporaryMode) {
    return window.AISystem6ExportImport.downloadMarkdownAndBurnToProjectCd(markdown, file.name, {
      sourceDocumentId: file.id,
      sourceKind: "markdown",
    });
  }
  return downloadMarkdown(markdown, file.name);
}

async function openChatFile() {
  const file = chatFiles.find((/** @type {any} */ item) => item.id === selectedChatFileId && item.type !== "text" && isInActiveProject(item));
  if (!file) return;
  if (!await confirmDiscardTemporaryClioTalkConversation()) return;
  if (activeChatFileId && activeChatFileId !== file.id) persistActiveChatFile();
  clioTalkTemporaryMode = false;
  if (typeof pendingClioTalkFileName !== "undefined") pendingClioTalkFileName = "";
  normalizeChatFileMetadata(file);

  conversation.length = 0;
  attachedClipIds.clear();
  window.nextTaskInputFileIds = new Set();
  clioTalkFindQuery = "";
  clioTalkFindMatchIndex = -1;
  compressedConversationMemory = {
    text: String(file.compressedMemory?.text || ""),
    sourceMessages: Number(file.compressedMemory?.sourceMessages || 0),
    updatedAt: String(file.compressedMemory?.updatedAt || ""),
  };
  file.messages = normalizeChatMessageRecords(file.messages);
  conversation.push(...file.messages.map((/** @type {any} */ item) => ({ ...item })));
  restoreClioImageInputsFromConversation?.();
  activeChatFileId = file.id;
  messagesEl.replaceChildren();
  file.messages.forEach((/** @type {any} */ item, /** @type {any} */ index) => addMessage(item.role, item.content, {
    messageRecord: item,
    messageIndex: index,
    grounding: item.grounding || null,
  }));
  renderClioTalkWelcome();
  renderAttachedClips();
  renderClioTalkFileBar();
  if (typeof renderClioTalkRunAssembly === "function") renderClioTalkRunAssembly();
  window.AISystem6WindowManager.openWindow("assistant");
}

function syncChatFileActionControls() {
  const go = document.querySelector("#chat-file-more-go");
  const select = document.querySelector("#chat-file-more");
  const emptyNote = document.querySelector("#chat-file-empty-note");
  const hasFile = !!chatFiles.find((/** @type {any} */ item) => item.id === selectedChatFileId && item.type !== "text" && isInActiveProject(item));
  const action = /** @type {any} */ (select)?.value || "open";
  // Empty record is legal. Primary path without a file is still Open Chat → ClioTalk.
  const openChatOk = action === "open";
  if (go) {
    /** @type {any} */ (go).disabled = !hasFile && !openChatOk;
    if (!hasFile && openChatOk) {
      delete /** @type {any} */ (go).dataset.balloonHelpDisabled;
    } else {
      /** @type {any} */ (go).dataset.balloonHelpDisabled = "balloon_chat_file_empty_first";
    }
  }
  if (emptyNote) emptyNote.classList.toggle("is-hidden", hasFile);
}

function runChatFileMoreAction() {
  const select = document.querySelector("#chat-file-more");
  const action = /** @type {any} */ (select)?.value || "open";
  const file = chatFiles.find((/** @type {any} */ item) => item.id === selectedChatFileId && item.type !== "text" && isInActiveProject(item));
  if (!file) {
    if (action === "open") {
      window.AISystem6WindowManager.openWindow("assistant");
      setStatus(tr("open_chat"));
      return;
    }
    setStatus(tr("balloon_chat_file_empty_first"));
    return;
  }
  if (action === "open") return openChatFile();
  if (action === "insert") return insertChatFileIntoPrompt();
  if (action === "docmap") return window.AISystem6Actions.handleAction("make-docmap");
  if (action === "download") return downloadChatFileMarkdown();
  if (action === "trash") return moveChatFileToTrash();
}

function renderChatFileEmptyState() {
  if (!chatFileBodyEl) return;
  chatFileBodyEl.replaceChildren();
  // Goal #2/#6: keep Open Chat as an in-note primary so empty records do not
  // force hunting the More+Go row (that path still works for Insert/DocMap).
  // Detail line folds into the message so one island owns the empty shell.
  const empty = document.createElement("div");
  chatFileBodyEl.append(empty);
  paintDeskIsland("projectDiskEmpty", empty, {
    message: String(`${tr("chat_file_empty")} — ${tr("chat_file_empty_detail")}`),
    actionLabel: String(tr("open_chat")),
    action: "open-assistant",
    className: "empty-folder-note empty-next-note",
    onAction: () => window.AISystem6Actions.handleAction("open-assistant"),
  });
  if (chatFileTitleEl) paintDeskIsland("statusCell", chatFileTitleEl, { text: String(tr("chat_file_title")) });
  if (chatFileMetaEl) paintDeskIsland("statusCell", chatFileMetaEl, { text: String(tr("messages_count", 0)) });
  const select = document.querySelector("#chat-file-more");
  if (select) /** @type {any} */ (select).value = "open";
  syncChatFileActionControls();
}

/**
 * @param {any} [fileId]
 * @returns {any}
 */
function openChatFileWindow(fileId) {
  const file = chatFiles.find((/** @type {any} */ item) => item.id === fileId && item.type !== "text" && isInActiveProject(item));
  if (!file) {
    selectedChatFileId = null;
    renderChatFileEmptyState();
    window.AISystem6WindowManager.openWindow("chatFile");
    return;
  }
  if (activeChatFileId && activeChatFileId !== file.id) persistActiveChatFile();
  normalizeChatFileMetadata(file);

  selectedChatFileId = file.id;
  paintDeskIsland("statusCell", chatFileTitleEl, { text: String(file.name) });
  const lastActivity = new Date(file.updatedAt || file.createdAt || Date.now()).toLocaleString();
  paintDeskIsland("statusCell", chatFileMetaEl, {
    text: String(`${tr("messages_count", file.messages.length)} · ${tr("clio_generation", Number(file.generation || 0))} · ${lastActivity}`),
  });
  chatFileBodyEl.replaceChildren();
  const lineage = renderChatLineage(file);
  if (lineage) chatFileBodyEl.append(lineage);
  const transcript = document.createElement("div");
  transcript.innerHTML = renderChatTranscript(file.messages);
  chatFileBodyEl.append(...transcript.childNodes);
  document.querySelector("#chat-file-empty-note")?.classList.add("is-hidden");
  syncChatFileActionControls();
  window.AISystem6WindowManager.openWindow("chatFile");
  // The Open Recent row for the transcript now on screen carries the mark
  // that says so; without this the mark stays where it was.
  if (typeof updateMenuState === "function") updateMenuState();
}

/**
 * @param {any} [fileId]
 * @returns {any}
 */
function revealChatFileInFinder(fileId) {
  const file = chatFiles.find((/** @type {any} */ item) => item.id === fileId && isInActiveProject(item));
  if (!file) return false;
  selectedFolderId = file.folderId && getProjectFolders().some((/** @type {any} */ folder) => folder.id === file.folderId)
    ? file.folderId
    : "all";
  selectedChatFileId = file.id;
  selectedDocumentItemKeys.clear();
  selectedDocumentItemKeys.add(documentSelectionKey("file", file.id));
  renderDocuments();
  window.AISystem6WindowManager.openWindow("documents");
  return true;
}

function insertChatFileIntoPrompt() {
  const file = chatFiles.find((/** @type {any} */ item) => item.id === selectedChatFileId && item.type !== "text" && isInActiveProject(item));
  if (!file) return;

  const text = `# ${file.name}\n\n${formatChatFile(file)}`;
  promptInput.value = promptInput.value.trim()
    ? `${promptInput.value.trim()}\n\n${text}`
    : text;
  promptInput.dispatchEvent(new Event("input", { bubbles: true }));
  window.AISystem6WindowManager.openWindow("assistant");
  promptInput.focus();
}

function moveChatFileToTrash() {
  const index = chatFiles.findIndex((/** @type {any} */ item) => item.id === selectedChatFileId && isInActiveProject(item));
  if (index === -1) return;

  const [file] = chatFiles.splice(index, 1);
  // The record is gone from the desk: name the deletion, or a save that trusts
  // the writers never learns this file left the drawer.
  markDeskDeleted("chatFiles", file.id);
  window.AISystem6Floppy.removeMountedFilesByName([file.name], file.projectId);
  purgeContextForTrashedItems([{ type: "file", id: file.id, item: file }]);
  trashItems.unshift({
    projectId: activeProjectId,
    // An Office document's name already carries its extension.
    title: file.format ? file.name : `${file.name}.${file.type === "text" ? "text" : "chat"}`,
    body: file.type === "text" ? file.body : formatChatFile(file),
    originalPath: getProjectFolderPathLabel(file.folderId || null),
    originalType: "file",
    originalData: file,
  });
  AISystem6DeskUndo.trashed(trashItems.slice(0, 1));
  selectedChatFileId = null;
  selectedDocumentFolderId = null;
  saveD();
  renderDocuments();
  renderProjectDisks();
  renderTrash();
  renderChatFileEmptyState();
  playSystemSound("trash");
}

function getActiveFile() {
  const teachTextVisible = !/** @type {any} */ (AISystem6WindowManager.getWindow("teachText")).classList.contains("is-hidden");
  if (teachTextVisible && activeTextFileId) {
    return chatFiles.find((/** @type {any} */ item) => item.id === activeTextFileId && item.type === "text" && isInActiveProject(item));
  }

  const chatFileVisible = !/** @type {any} */ (AISystem6WindowManager.getWindow("chatFile")).classList.contains("is-hidden");
  if (chatFileVisible && selectedChatFileId) {
    return chatFiles.find((/** @type {any} */ item) => item.id === selectedChatFileId && isInActiveProject(item));
  }

  return null;
}

/**
 * @param {any} [label]
 * @returns {any}
 */
function labelName(label) {
  const labels = {
    draft: tr("label_draft"),
    ai: tr("label_ai"),
    final: tr("label_final"),
  };
  return /** @type {Record<string, string>} */ (labels)[label] || tr("label_none");
}

/**
 * @param {any} [label]
 * @returns {any}
 */
function normalizeFileLabel(label) {
  return ["", "draft", "ai", "final"].includes(label) ? label : "";
}

/**
 * @param {any} [state]
 * @returns {any}
 */
function normalizeTeachTextWorkflowState(state) {
  return normalizeFileLabel(state) || "draft";
}

/**
 * @param {any} [label]
 * @returns {any}
 */
function teachTextPipelineLabel(label = teachTextWorkflowState) {
  if (typeof isTeachTextManuscriptRole === "function" && !isTeachTextManuscriptRole()) return false;
  return ["draft", "ai"].includes(normalizeFileLabel(label));
}

/**
 * @param {any} [label]
 * @returns {any}
 */
function teachTextReviewLabel(label = teachTextWorkflowState) {
  if (typeof isTeachTextManuscriptRole === "function" && !isTeachTextManuscriptRole()) return false;
  return normalizeFileLabel(label) === "final";
}

// The same question ensureTeachTextReviewState() answers, without the side
// effects. The menu asks it before the click so the row can grey; the command
// asks it again and then acts. One condition, two callers.
function canEnterTeachTextReviewState({ promoteSavedFinal = false } = {}) {
  if (teachTextReviewLabel()) return true;
  return promoteSavedFinal
    && normalizeFileLabel(teachTextFileLabel) === "final"
    && !!teachTextBodyInput?.value.trim();
}

/**
 * @param {any} [options]
 * @returns {any}
 */
function ensureTeachTextReviewState(options = {}) {
  if (canEnterTeachTextReviewState(options)) {
    // Already in review needs no promotion; a saved "final" file does.
    if (!teachTextReviewLabel()) {
      setTeachTextWorkflowState("final");
      syncTeachTextLabelControl();
    }
    return true;
  }
  setStatus(tr("teachtext_review_requires_final"));
  syncTeachTextLabelControl();
  if (options.openTeachText !== false) window.AISystem6WindowManager.openWindow("teachText");
  return false;
}

/**
 * @param {any} [state]
 * @returns {any}
 */
function setTeachTextWorkflowState(state) {
  teachTextWorkflowState = normalizeTeachTextWorkflowState(state);
  // Phase drives manuscript editability: drafting = read-only preview, review =
  // editable owner. Recompute whenever the workflow state moves between phases.
  if (typeof applyManuscriptEditability === "function") applyManuscriptEditability();
}

function getTeachTextFile() {
  return activeTextFileId
    ? chatFiles.find((/** @type {any} */ item) => item.id === activeTextFileId && item.type === "text" && isInActiveProject(item))
    : null;
}

function syncTeachTextLabelControl() {
  if (!teachTextLabelSelect) return;

  const statusKey = teachTextStatusEl?.dataset.statusKey || "";
  const canEditLabel = (typeof isTeachTextManuscriptRole !== "function" || isTeachTextManuscriptRole())
    && !["viewing_mounted_file", "viewing_reference", "viewing_help"].includes(statusKey);
  const file = getTeachTextFile();

  if (file) {
    teachTextFileLabel = normalizeFileLabel(file.label || "") || "draft";
  } else if (!canEditLabel) {
    teachTextFileLabel = "";
  } else {
    teachTextFileLabel = normalizeFileLabel(teachTextFileLabel) || "draft";
  }

  // The route's next step belongs to the route manuscript. An ordinary TeachText
  // document, a mounted file or a help page has no review phase to enter, so the
  // button is absent there rather than present and inert.
  const toReviewButton = document.querySelector("#teachtext-to-review");
  if (toReviewButton) {
    /** @type {any} */ (toReviewButton).hidden = !canEditLabel;
    // Visible chrome still greys with a one-tap why when the body is empty
    // (menu availability already gates advance-manuscript-to-review).
    const needsBody = canEditLabel && !String(teachTextBodyInput?.value || "").trim();
    if (typeof markGrayAffordance === "function") {
      markGrayAffordance(toReviewButton, needsBody, "balloon_manuscript_needs_body");
    } else if (needsBody) {
      /** @type {any} */ (toReviewButton).dataset.balloonHelpDisabled = "balloon_manuscript_needs_body";
    }
  }

  teachTextLabelSelect.value = normalizeTeachTextWorkflowState(teachTextWorkflowState);
  teachTextLabelSelect.disabled = !canEditLabel;
  teachTextLabelSelect.hidden = !canEditLabel;
  teachTextLabelSelect.title = canEditLabel ? tr("document_status_hint") : tr("document_status_readonly");
  syncPipelineLabelControls();
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
  if (typeof syncReviewDeskAvailability === "function") syncReviewDeskAvailability();
}

function syncPipelineLabelControls() {
  const pipelineLabel = teachTextWorkflowState === "ai" ? "ai" : "draft";
  [outlinePipelineLabelSelect, draftPipelineLabelSelect].forEach((/** @type {any} */ select) => {
    if (!select) return;
    select.value = pipelineLabel;
  });
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
}

function unlinkTeachTextPipeline({ clearUpstream = false } = {}) {
  const project = getActiveProject();
  if (!project) return;

  project.manuscriptLinkedToOutline = false;
  if (clearUpstream) {
    window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, "");
    project.outlineCritique = "";
    project.drafts = [];
    selectedDraftIndex = -1;
    if (outlineContentEl) outlineContentEl.value = "";
    if (draftBodyInput) draftBodyInput.value = "";
    if (draftTitleInput) draftTitleInput.value = "";
  }
  project.flowState = {
    ...(project.flowState || {}),
    outline: clearUpstream ? false : Boolean(project.outline?.trim()),
    drafting: clearUpstream ? false : (project.drafts || []).some((/** @type {any} */ draft) => (draft.body || draft.title || "").trim()),
  };
  project.updatedAt = new Date().toISOString();
  saveD();
  window.AISystem6WritingFlow?.renderPipeline?.();
}

function linkTeachTextToPipeline({ ai = false } = {}) {
  const project = getActiveProject();
  if (!project || !teachTextBodyInput?.value.trim()) return;

  setTeachTextWorkflowState(ai ? "ai" : "draft");
  teachTextFileLabel = ai ? "ai" : (teachTextFileLabel === "ai" ? "ai" : "draft");
  project.manuscriptLinkedToOutline = true;
  window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, teachTextBodyInput.value);
  syncDraftsFromProjectOutline(project);
  window.AISystem6WritingFlow?.syncOutlineDomFromProject?.(project);
  syncDraftDomFromProject(project);
  project.updatedAt = new Date().toISOString();
  saveD();
  window.AISystem6WritingFlow?.renderPipeline?.();
}

// `confirmed` says the caller already asked this exact question, in these
// words, and got a yes. The route's To Review has to ask BEFORE it writes
// anything, so a cancel can leave the document byte-identical; without this
// flag one command would put the same question to the writer twice.
/** @param {any} label @param {{ announce?: boolean, persist?: boolean, confirmed?: boolean }} [options] @returns {Promise<any>} */
async function setTeachTextFileLabel(label, { announce = false, persist = false, confirmed = false } = {}) {
  if (typeof isTeachTextManuscriptRole === "function" && !isTeachTextManuscriptRole()) {
    syncTeachTextLabelControl();
    setStatus(tr("teachtext_manuscript_required"));
    return;
  }
  const next = normalizeFileLabel(label);
  const previous = normalizeTeachTextWorkflowState(teachTextWorkflowState);
  const previousLabel = teachTextFileLabel;
  const projectId = activeProjectId;
  const targetTab = typeof getActiveDocumentTab === "function" ? getActiveDocumentTab("teachText") : null;
  let targetFile = getTeachTextFile();
  const previousFileLabel = targetFile?.label;
  const targetBody = teachTextBodyInput.value;
  const stillActive = () => activeProjectId === projectId
    && (activeTextFileId || "") === (targetFile?.id || "")
    && (targetTab ? getActiveDocumentTab("teachText")?.id === targetTab.id : getTeachTextFile() === targetFile);
  if (next === "final" && previous !== "final" && !confirmed) {
    const result = await showSystemModal(tr("final_label_confirm"), "confirm");
    if (result !== "yes") {
      syncTeachTextLabelControl();
      return;
    }
  }

  if (!stillActive() || teachTextBodyInput.value !== targetBody) return false;
  setTeachTextWorkflowState(next);
  teachTextFileLabel = next;

  if (next === "final") {
    let saved = false;
    try {
      const saving = saveTextDocument({ promptForFolder: false });
      // A first save creates its file synchronously before awaiting storage.
      targetFile = getTeachTextFile();
      saved = await saving;
    } catch (error) {
      console.warn("Manuscript finalization could not be saved.", error);
    }
    if (!saved) {
      if (targetFile?.label === next) {
        targetFile.label = previousFileLabel ?? previousLabel;
        markDeskDirty("chatFiles", targetFile.id);
      }
      const originalTab = projects.find((/** @type {any} */ project) => project.id === projectId)?.documentTabs?.find((/** @type {any} */ item) => item.id === targetTab?.id);
      if (originalTab?.state?.workflowState === next) {
        Object.assign(originalTab.state, { workflowState: previous, label: previousLabel, statusKey: "modified" });
      }
      if (stillActive()) {
        setTeachTextWorkflowState(previous);
        teachTextFileLabel = previousLabel;
        syncTeachTextLabelControl();
        setStatus(tr("writing_save_failed"));
      }
      if (typeof window.AISystem6WorkingSession?.scheduleWorkingSessionSave === "function") window.AISystem6WorkingSession.scheduleWorkingSessionSave();
      return false;
    }
    if (!stillActive()) return true;
  }

  const file = getTeachTextFile();
  if (file) {
    file.label = next;
    file.updatedAt = new Date().toISOString();
    markDeskDirty("chatFiles", file.id);
    renderDocuments();
    if (persist && next !== "final") saveD();
  }

  if (next === "draft" || next === "ai") {
    linkTeachTextToPipeline({ ai: next === "ai" });
  } else if (next === "final") {
    // Review phase: the finalized manuscript is the editable owner under review.
    // Keep it open and pair it beside the Review Desk (审校台 + 定稿正文 在一起)
    // instead of closing it.
    unlinkTeachTextPipeline({clearUpstream:true});
    syncReviewDeskFromTeachText({ force: true });
    await window.AISystem6WindowManager.openWindow("teachText");
    if (!stillActive()) return true;
    // openReviewDesk opens the Review Desk; its placement tail pairs it beside the
    // finalized manuscript (审校台 + 定稿正文 在一起).
    openReviewDesk("style");
  } else {
    unlinkTeachTextPipeline();
  }

  syncTeachTextLabelControl();
  if (announce) setStatus(tr("file_label_changed", labelName(next)));
}

function duplicateActiveFile() {
  const activeWin = document.querySelector(".window.is-active");
  if (/** @type {any} */ (activeWin)?.dataset.window === "projects") {
    const item = getSelectedProjectFinderItem();
    if (!item || item.canDuplicate === false || item.virtual) {
      setStatus(tr("finder_item_cannot_duplicate"));
      return;
    }
    if (item.type === "folder") {
      duplicateDocumentFolderById(item.id);
      return;
    }
    selectedChatFileId = item.id;
    duplicateSelectedDocumentFile();
    renderProjectDisks();
    return;
  }

  if (/** @type {any} */ (activeWin)?.dataset.window === "documents" && selectedDocumentFolderId) {
    duplicateDocumentFolderById(selectedDocumentFolderId);
    return;
  }

  if (/** @type {any} */ (activeWin)?.dataset.window === "documents" && selectedChatFileId) {
    duplicateSelectedDocumentFile();
    return;
  }

  const file = getActiveFile();
  if (!file) {
    setStatus(tr("open_file_first_duplicate"));
    return;
  }

  const copy = {
    ...structuredClone(file),
    id: crypto.randomUUID(),
    projectId: activeProjectId,
    name: `${file.name}${tr("project_name_copy_suffix")}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  chatFiles.unshift(copy);
  if (copy.type === "text") {
    activeTextFileId = copy.id;
    openTextFile(copy.id);
  } else {
    selectedChatFileId = copy.id;
    openChatFileWindow(copy.id);
  }
  selectedFolderId = copy.folderId;
  saveD();
  renderDocuments();
  window.AISystem6WindowManager.openWindow("documents");
}

async function renameActiveFile() {
  const activeWin = document.querySelector(".window.is-active");
  const desk = activeAppId === "finder" && !/^(projects|documents)$/.test(/** @type {any} */ (activeWin)?.dataset.window) && document.querySelector(".desktop-object.is-selected");
  if (desk) return finderCommand("begin-rename", { el: desk, selectAll: true });
  if (/** @type {any} */ (activeWin)?.dataset.window === "projects") {
    const item = getSelectedProjectFinderItem();
    if (!item || item.canRename === false || item.virtual) {
      setStatus(tr("select_finder_item_first"));
      return;
    }
    await renameSelectedDocumentItem();
    renderProjectDisks();
    return;
  }

  if (/** @type {any} */ (activeWin)?.dataset.window === "documents" && (selectedChatFileId || selectedDocumentFolderId)) {
    await renameSelectedDocumentItem();
    return;
  }

  const file = getActiveFile();
  if (!file) {
    setStatus(tr("open_file_first_rename"));
    return;
  }

  const name = await showInputDialog({
    message: tr("rename_file_prompt"),
    defaultValue: file.name,
  });
  if (!name?.trim()) return;

  file.name = name.trim();
  file.updatedAt = new Date().toISOString();
  markDeskDirty("chatFiles", file.id);
  if (file.type === "text") {
    teachTextNameInput.value = file.name;
    syncTeachTextNameDisplay();
  } else {
    paintDeskIsland("statusCell", chatFileTitleEl, { text: String(file.name) });
  }
  saveD();
  renderDocuments();
}

function moveActiveFileToTrash() {
  const activeWin = document.querySelector(".window.is-active");
  if (/** @type {any} */ (activeWin)?.dataset.window === "projects") {
    const selectedItems = getSelectedDocumentItems();
    if (selectedItems.length) {
      moveItemsToTrash(selectedItems);
      renderProjectDisks();
      return;
    }
    const item = getSelectedProjectFinderItem();
    if (!item || item.canTrash === false || item.virtual) {
      setStatus(tr("select_finder_item_first"));
      return;
    }
    if (item.type === "folder") moveDocumentFolderToTrashById(item.id);
    else {
      selectedChatFileId = item.id;
      moveSelectedDocumentFileToTrash();
    }
    renderProjectDisks();
    return;
  }

  if (/** @type {any} */ (activeWin)?.dataset.window === "documents" && getSelectedDocumentItems().length) {
    moveItemsToTrash(getSelectedDocumentItems());
    return;
  }
  if (/** @type {any} */ (activeWin)?.dataset.window === "documents" && selectedDocumentFolderId) {
    moveSelectedDocumentFolderToTrash();
    return;
  }
  if (/** @type {any} */ (activeWin)?.dataset.window === "documents" && selectedChatFileId) {
    moveSelectedDocumentFileToTrash();
    return;
  }
  if (/** @type {any} */ (activeWin)?.dataset.window === "projectCd") {
    moveProjectCdItemsToTrash(window.AISystem6ExportImport.getSelectedProjectCdItems().map((/** @type {any} */ item) => item.id));
    return;
  }
  if (/** @type {any} */ (activeWin)?.dataset.window === "textDisk") {
    window.AISystem6Floppy.removeSelectedMountedFile();
    return;
  }

  const file = getActiveFile();
  if (!file) {
    setStatus(tr("open_file_first_trash"));
    return;
  }

  selectedChatFileId = file.id;
  moveChatFileToTrash();
  if (file.type === "text") {
    activeTextFileId = null;
    window.AISystem6WindowManager.closeWindow("teachText");
  } else {
    window.AISystem6WindowManager.closeWindow("chatFile");
  }
}

/**
 * @param {any} [folderId]
 * @returns {any}
 */
function duplicateDocumentFolderById(folderId) {
  const source = getProjectFolders().find((/** @type {any} */ folder) => folder.id === folderId);
  if (!source) {
    setStatus(tr("select_finder_item_first"));
    return null;
  }

  const now = new Date().toISOString();
  const idMap = new Map();

  /**
   * @param {any} [folder]
   * @param {any} [targetParentId]
   * @param {any} [isRoot]
   * @returns {any}
   */
  function copyFolderTree(folder, targetParentId, isRoot = false) {
    const copy = {
      ...structuredClone(folder),
      id: crypto.randomUUID(),
      projectId: activeProjectId,
      parentId: targetParentId || null,
      name: isRoot ? nextAvailableFolderName(`${window.AISystem6ProjectDisk.displayFolderName(folder.name)}${tr("project_name_copy_suffix")}`, targetParentId || null) : folder.name,
      createdAt: now,
      updatedAt: now,
    };
    idMap.set(folder.id, copy.id);
    chatFolders.push(copy);

    getProjectFiles()
      .filter((/** @type {any} */ file) => file.folderId === folder.id)
      .forEach((/** @type {any} */ file) => {
        chatFiles.unshift({
          ...structuredClone(file),
          id: crypto.randomUUID(),
          projectId: activeProjectId,
          folderId: copy.id,
          createdAt: now,
          updatedAt: now,
        });
      });

    getProjectFolders()
      .filter((/** @type {any} */ child) => child.parentId === folder.id)
      .forEach((/** @type {any} */ child) => copyFolderTree(child, copy.id));

    return copy;
  }

  const copy = copyFolderTree(source, source.parentId || null, true);
  selectedDocumentFolderId = copy.id;
  selectedChatFileId = null;
  selectedProjectRootItemId = null;
  saveD();
  renderDocuments();
  renderProjectDisks();
  finderCommand("duplicated", { key: `folder:${copy.id}` });
  setStatus(tr("folder_duplicated", window.AISystem6ProjectDisk.displayFolderName(copy.name)));
  return copy;
}

/**
 * @param {any} [baseName]
 * @param {any} [folderId]
 * @returns {any}
 */
function nextAvailableFileName(baseName, folderId = null) {
  const base = (baseName || tr("untitled")).trim() || tr("untitled");
  const siblings = getProjectFiles()
    .filter((/** @type {any} */ file) => (file.folderId || null) === (folderId || null))
    .map((/** @type {any} */ file) => (file.name || "").trim().toLowerCase());
  if (!siblings.includes(base.toLowerCase())) return base;

  let index = 2;
  while (siblings.includes(`${base} ${index}`.toLowerCase())) {
    index += 1;
  }
  return `${base} ${index}`;
}

function newTextDocument() {
  openTeachTextStateInTab({
    title: tr("untitled"),
    backing: { type: "scratch" },
    state: { name: tr("untitled"), folder: window.AISystem6ProjectDisk.preferredFolderName(), body: "", statusKey: "unsaved" },
    forceNew: true,
  });
}

/**
 * @param {any} [fileId]
 * @returns {any}
 */
function openTextFile(fileId) {
  const file = chatFiles.find((/** @type {any} */ item) => item.id === fileId && item.type === "text" && isInActiveProject(item));
  if (!file) return;

  // A saved DocMap opens in the tool rather than TeachText, but the tool is
  // lazy: settle that with the eager predicate first, then re-enter once it
  // is loaded so the "not actually a DocMap" fallback still works.
  const openResolution = window.AISystem6ApplicationRegistry?.resolveApplicationForItem?.(file, "open");
  const isDocMapRoute = !!openResolution?.ok && openResolution.appId === "docMap";
  if (isDocMapRoute && !window.AISystem6DocMapLoaded) {
    ensureDocMapModule().then(() => openTextFile(fileId));
    return;
  }
  if (isDocMapRoute && window.AISystem6DocMapLoaded && window.AISystem6DocMap?.openSavedDocMapFile(file)) {
    return;
  }
  const openInTeachText = () => {
    const folder = getProjectFolders().find((/** @type {any} */ item) => item.id === file.folderId);
    openTeachTextStateInTab({
      title: file.name,
      backing: /** @type {any} */ ({ type: "projectText", id: file.id }),
      state: {
        activeTextFileId: file.id,
        name: file.name,
        folder: folder ? window.AISystem6ProjectDisk.displayFolderName(folder.name) : tr("default_folder"),
        body: file.body || "",
        label: normalizeFileLabel(file.label || ""),
        statusKey: "saved",
      },
    });
  };
  // A saved ClioChart drawing or table opens in ClioChart, a saved deck in
  // ClioStage — the same lazy two-step; the readable text still opens in
  // TeachText if the application will not take it.
  if (openResolution?.ok && openResolution.appId === "clioChart") {
    window.AISystem6LazyLoader.ensureClioChartModule().then(() => {
      const chart = window.AISystem6ClioChart;
      const opened = file.clioDiagram ? chart?.openSavedDiagram?.(file) : chart?.openSavedTable?.(file);
      if (!opened) openInTeachText();
    });
    return;
  }
  if (openResolution?.ok && openResolution.appId === "clioStage") {
    window.AISystem6LazyLoader.ensureClioStageModule().then(async () => {
      if (!(await window.AISystem6ClioStage?.openFile?.(file))) openInTeachText();
    });
    return;
  }
  // A saved Cover Glass cover opens in Cover Glass, the same lazy two-step.
  if (openResolution?.ok && openResolution.appId === "coverGlass") {
    ensureCoverGlassModule().then(() => window.AISystem6CoverGlass?.openSavedCover?.(file))
      .then((/** @type {any} */ opened) => { if (!opened) openInTeachText(); })
      .catch(() => openInTeachText());
    return;
  }
  openInTeachText();
}

/**
 * @param {any} [documentId]
 * @returns {any}
 */
function openTeachTextDocument(documentId) {
  const file = chatFiles.find((/** @type {any} */ item) => item.id === documentId && item.type === "text" && isInActiveProject(item));
  if (!file) return false;
  openTextFile(documentId);
  return true;
}

window.AISystem6TeachText = Object.freeze({
  openDocument: openTeachTextDocument,
});

/**
 * @param {any} [name]
 * @returns {any}
 */
function openMountedTextFile(name) {
  const body = mountedTextDisk.fileBodies[name];
  if (typeof body !== "string") return;

  // ClioWorks v4 (V4-01 host): a native Office package carries its original
  // bytes next to this text projection. Opening it asks the S01 intent once —
  // edit in place through the real adapter, or read the projection. The text
  // is never written back over the package.
  if (window.AISystem6NativeBinaries?.isNative?.(name)) {
    void openNativeFileIntent(name);
    return;
  }

  if (typeof createReaderFileDocumentTab === "function" && typeof openReaderDocumentTab === "function") {
    const tab = createReaderFileDocumentTab(name);
    openReaderDocumentTab(tab.id);
    window.AISystem6WindowManager.openWindow("reader");
    return;
  }

  selectedChatFileId = null;
  openTeachTextStateInTab({
    title: name,
    backing: /** @type {any} */ ({ type: "mountedText", fileName: name }),
    state: {
      name: name.replace(/\.(txt|md|csv|json|js|ts|html|css|xml|log)$/i, ""),
      folder: window.AISystem6ProjectDisk.preferredFolderName(),
      body,
      statusKey: "viewing_mounted_file",
    },
  });
}

/** S01: 原生檔案打開意圖——編輯檔案 / 作為資料閱讀 / 取消。 */
/**
 * @param {any} [name]
 * @returns {Promise<any>}
 */
async function openNativeFileIntent(name) {
  const record = window.AISystem6NativeBinaries?.recordFor?.(name);
  if (!record) return;
  const answer = await showSystemModal(tr("clioworks_open_native_message", record.fileName || name), "confirm", {
    confirmKey: "clioworks_open_native_edit",
    altKey: "clioworks_open_native_read",
    defaultAction: "cancel",
  });
  if (answer === "yes") {
    if (typeof ensureNativeBinariesModule !== "function" || typeof ensureClioWorksLedgerModule !== "function") return;
    await ensureNativeBinariesModule();
    await ensureClioWorksLedgerModule();
    await window.AISystem6ClioWorks?.openNativeDocument?.({ mountedName: name }, { intent: "edit" });
    return;
  }
  if (answer === "no") {
    if (typeof createReaderFileDocumentTab === "function" && typeof openReaderDocumentTab === "function") {
      const tab = createReaderFileDocumentTab(name);
      openReaderDocumentTab(tab.id);
      window.AISystem6WindowManager.openWindow("reader");
    }
  }
}

// The TeachText editor/preview switch (写 | 读, 并排) and the Markdown export
// (getTeachTextMarkdown, copy, download, bilingual download) are the TeachText
// window, TypeScript since stack plan P3: packages/desk-islands/src/windows/teachtext/.

async function saveTextDocument({ asCopy = false, revealInDocuments = false, promptForFolder = true } = {}) {
  if (typeof captureActiveTeachTextTabState === "function") captureActiveTeachTextTabState();
  const projectId = getActiveProject()?.id;
  if (!projectId) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return false;
  }

  let file = !asCopy && activeTextFileId
    ? chatFiles.find((/** @type {any} */ item) => item.id === activeTextFileId && item.type === "text" && item.projectId === projectId)
    : null;
  if (promptForFolder && (!file || asCopy)) {
    openSaveTextDialog({ asCopy, revealInDocuments });
    return false;
  }

  // Bind the save before any I/O. A history write can outlive a tab/project
  // switch; its continuation must never borrow the newly active editor.
  const tab = typeof getActiveDocumentTab === "function" ? getActiveDocumentTab("teachText") : null;
  const role = teachTextDocumentRole;
  const folder = ensureFolder(teachTextFolderInput.value || window.AISystem6ProjectDisk.preferredFolderName());
  const name = getTeachTextDocumentName();
  const body = teachTextBodyInput.value;
  const folderInput = teachTextFolderInput.value;
  const fileLabel = teachTextFileLabel;
  const tabFolder = tab?.state?.folder;
  const existing = !!file;
  teachTextNameInput.value = name;
  if (!file) {
    file = { id: crypto.randomUUID(), projectId, type: "text", createdAt: new Date().toISOString() };
    chatFiles.unshift(file);
    activeTextFileId = file.id;
  }
  Object.assign(file, { name, folderId: folder.id, body, label: normalizeFileLabel(teachTextFileLabel), updatedAt: new Date().toISOString() });
  markDeskDirty("chatFiles", file.id);
  if (tab) {
    tab.role = role === "manuscript" ? "manuscript" : "scratch_file";
    tab.title = name;
    tab.backing = { type: tab.role === "manuscript" ? "manuscript" : "projectText", id: file.id };
    tab.state = { ...(tab.state || {}), activeTextFileId: file.id, name, body, statusKey: "modified" };
    tab.updatedAt = file.updatedAt;
    markDeskDirty("projects", projectId);
  }
  const stillActive = () => activeProjectId === projectId && activeTextFileId === file.id
    && (!tab || getActiveDocumentTab("teachText")?.id === tab.id);
  let historyFailed = false;
  if (existing && typeof createDocumentRevision === "function") {
    try {
      await createDocumentRevision({ projectId, documentId: file.id, body, origin: "user", operation: "save" });
    } catch (error) {
      historyFailed = true;
      console.warn("Document version history could not be persisted.", error);
    }
  }

  let saved = false;
  try {
    saved = await saveD();
  } catch (error) {
    console.warn("Document could not be saved.", error);
  }
  if (!saved) {
    if (stillActive()) {
      setTeachTextStatus("modified");
      setStatus(tr("writing_save_failed"));
    }
    return false;
  }
  const originalTab = projects.find((/** @type {any} */ project) => project.id === projectId)?.documentTabs?.find((/** @type {any} */ item) => item.id === tab?.id);
  if (originalTab?.state?.body === body && originalTab.state.name === name
    && originalTab.state.folder === tabFolder && originalTab.state.label === normalizeFileLabel(fileLabel)) {
    originalTab.state.statusKey = "saved";
  }
  // A newer edit is still modified even though this snapshot reached disk.
  if (!stillActive() || teachTextBodyInput.value !== body || getTeachTextDocumentName() !== name
    || teachTextFolderInput.value !== folderInput || teachTextFileLabel !== fileLabel) return true;
  selectedFolderId = folder.id;
  selectedChatFileId = null;
  selectedDocumentFolderId = null;
  setTeachTextStatus("saved");
  refreshTeachTextDocumentState();
  setStatus(historyFailed ? tr("writing_history_failed") : tr("saved"));
  playSystemSound("save");
  renderDocuments();
  if (revealInDocuments) window.AISystem6WindowManager.openWindow("documents");
  window.AISystem6WindowManager.openWindow("teachText");
  return true;
}

function downloadSelectedScrapsBilingualMarkdown() {
  const selected = getSelectedScraps().filter((scrap) => window.AISystem6Scrapbook.scrapHasTranslation(scrap));
  if (!selected.length) return;

  const markdown = selected.length === 1
    ? window.AISystem6Scrapbook.formatScrapBilingualMarkdown(selected[0], 1)
    : [
        `# ${tr("scrapbook")} ${tr("download_bilingual_md")}`,
        "",
        selected.map((/** @type {any} */ scrap) => window.AISystem6Scrapbook.formatScrapBilingualMarkdown(scrap, 2)).join("\n\n---\n\n"),
      ].join("\n").trim();
  const name = selected.length === 1 ? `${selected[0].title} Bilingual` : `${tr("scrapbook")} Bilingual`;
  downloadMarkdown(markdown, name);
  setStatus(tr("bilingual_export_saved", `${sanitizeFilename(name)}.md`));
}

function getSelectedChatFile() {
  return chatFiles.find((/** @type {any} */ item) => item.id === selectedChatFileId && item.type !== "text" && isInActiveProject(item));
}

function copyChatFileMarkdown() {
  const file = getSelectedChatFile();
  if (!file) {
    setStatus(tr("no_document_export"));
    return;
  }

  copyMarkdown(formatChatFileMarkdown(file));
}

function downloadChatFileMarkdown() {
  const file = getSelectedChatFile();
  if (!file) {
    setStatus(tr("no_document_export"));
    return;
  }

  downloadMarkdown(formatChatFileMarkdown(file), file.name);
  // Download does not mutate the file, but the Chat File window still needs a
  // fresh paint so empty-state / selection chrome never looks stale after the
  // browser save sheet closes.
  renderDocuments();
  if (typeof renderChatFileEmptyState === "function") renderChatFileEmptyState();
}

function copyActiveMarkdown() {
  const textVisible = !/** @type {any} */ (AISystem6WindowManager.getWindow("teachText")).classList.contains("is-hidden");
  const chatVisible = !/** @type {any} */ (AISystem6WindowManager.getWindow("chatFile")).classList.contains("is-hidden");

  if (textVisible) {
    copyTeachTextMarkdown();
    return;
  }

  if (chatVisible) {
    copyChatFileMarkdown();
    return;
  }

  setStatus(tr("no_document_export"));
}

function downloadActiveMarkdown() {
  const textVisible = !/** @type {any} */ (AISystem6WindowManager.getWindow("teachText")).classList.contains("is-hidden");
  const chatVisible = !/** @type {any} */ (AISystem6WindowManager.getWindow("chatFile")).classList.contains("is-hidden");

  if (textVisible) {
    downloadTeachTextMarkdown();
    return;
  }

  if (chatVisible) {
    downloadChatFileMarkdown();
    return;
  }

  setStatus(tr("no_document_export"));
}

async function shareActiveMarkdown() {
  const textVisible = !/** @type {any} */ (AISystem6WindowManager.getWindow("teachText")).classList.contains("is-hidden");
  const chatVisible = !/** @type {any} */ (AISystem6WindowManager.getWindow("chatFile")).classList.contains("is-hidden");
  let markdown = "";
  let name = tr("untitled");

  if (textVisible) {
    ({ markdown, name } = getTeachTextMarkdown({ originalImages: true }));
  } else if (chatVisible) {
    const file = getSelectedChatFile();
    if (file) {
      markdown = formatChatFileMarkdown(file);
      name = file.name || name;
    }
  }

  if (!markdown.trim()) {
    setStatus(tr("no_document_export"));
    return false;
  }

  try {
    const shared = await window.AISystem6WebPlatform?.shareMarkdown?.({
      title: name,
      markdown,
      fileName: `${sanitizeFilename(name)}.md`,
    });
    if (shared) setStatus(tr("share_markdown_done"), { notify: false });
    // Chromium desktops (this repo's own test browser included) have no
    // navigator.share at all, so shareArtifact's "none" path returned false
    // with nothing thrown -- indistinguishable, until now, from a click that
    // did nothing.
    else setStatus(tr("share_markdown_cancelled"));
    return !!shared;
  } catch (error) {
    console.warn("Markdown share failed.", error);
    setStatus(tr("share_markdown_failed"));
    return false;
  }
}

function downloadActiveBilingualMarkdown() {
  const textVisible = !/** @type {any} */ (AISystem6WindowManager.getWindow("teachText")).classList.contains("is-hidden");
  if (textVisible) {
    downloadTeachTextBilingualMarkdown();
    return;
  }

  setStatus(tr("teachtext_empty"));
  window.AISystem6WindowManager.openWindow("teachText");
}

/** @returns {HTMLTextAreaElement | HTMLInputElement | HTMLElement | null} */
function getActiveEditableElement() {
  const active = /** @type {any} */ (document.activeElement);
  const tag = active?.tagName?.toLowerCase();
  if ((tag === "textarea" || (tag === "input" && !["button", "checkbox", "file", "radio"].includes(active.type))) && !active.disabled) {
    return active;
  }
  if (active?.isContentEditable) return active;

  // Same window the menu's own isAvailable() means by "TeachText"/"ClioTalk"
  // (window-manager.js's isTeachText/isAssistant) — not just the literal
  // .is-active window, which can be an accessory/system window sitting in
  // front of the document window that still owns the menu bar. Falling back
  // to the stricter literal check here made Cut/Copy/Clear look available
  // (the menu agreed) yet find nothing to act on.
  const activeWin = typeof resolveMenuContextWindow === "function"
    ? resolveMenuContextWindow()
    : document.querySelector(".window.is-active:not(.is-hidden)");
  if (/** @type {any} */ (activeWin)?.dataset.window === "teachText") return teachTextBodyInput;
  if (/** @type {any} */ (activeWin)?.dataset.window === "assistant") return promptInput;
  return null;
}

/**
 * @param {any} [target]
 * @returns {any}
 */
function selectEditableText(target) {
  if (!target) return false;
  if (typeof target.select === "function") {
    target.focus();
    target.select();
    return true;
  }
  const range = document.createRange();
  range.selectNodeContents(target);
  const selection = /** @type {Selection} */ (window.getSelection());
  selection.removeAllRanges();
  selection.addRange(range);
  target.focus();
  return true;
}

/**
 * @param {any} [target]
 * @param {any} [text]
 * @returns {any}
 */
function insertTextAtEditableSelection(target, text) {
  if (!target) return false;
  if (typeof target.setRangeText === "function") {
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? target.value.length;
    target.setRangeText(text, start, end, "end");
    target.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  return document.execCommand("insertText", false, text);
}

/**
 * @param {any} [command]
 * @returns {Promise<any>}
 */
async function runEditCommand(command) {
  const target = getActiveEditableElement();
  if (command === "select-all") {
    if (!target) {
      setStatus(tr("edit_command_no_target"));
      return;
    }
    selectEditableText(target);
    return;
  }
  if (command === "paste") {
    // Three different silences used to leave this one command: no field to
    // paste into, an empty clipboard, and a browser that refuses to hand the
    // clipboard to a script. All three looked exactly like a broken Paste.
    if (!target) {
      setStatus(tr("edit_command_no_target"));
      return;
    }
    target.focus();
    /** @type {any} */
    let text = null;
    let clipboardRefused = false;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      clipboardRefused = true;
    }
    if (text && insertTextAtEditableSelection(target, text)) {
      setStatus(tr("pasted_selection"));
      return;
    }
    if (!clipboardRefused) {
      setStatus(tr("clipboard_empty_nothing_to_paste"));
      return;
    }
    if (document.execCommand("paste")) {
      setStatus(tr("pasted_selection"));
      return;
    }
    setStatus(tr("paste_not_allowed"));
    return;
  }
  // Cut/Copy/Clear stay enabled whenever TeachText or ClioTalk owns the menu
  // bar (window-manager.js's isTeachText/isAssistant) — a broader condition
  // than "something is actually focused right now". A control the menu shows
  // as enabled must not silently do nothing when that gap is hit; say so
  // instead of calling execCommand against nothing.
  if (!target && (command === "copy" || command === "cut" || command === "delete")) {
    setStatus(tr("edit_command_no_target"));
    return;
  }
  if (command === "copy") {
    const copied = document.execCommand("copy");
    if (copied) {
      window.AISystem6Accessories.captureSelectionClipboard();
      setStatus(tr("copied_selection"));
    }
    return;
  }
  if (command === "cut") {
    target?.focus();
    const cut = document.execCommand("cut");
    if (cut) setStatus(tr("cut_selection"));
    return;
  }
  // No text field is the target: Undo and Redo belong to the window's own
  // editor history when it registered one (a focused field keeps its native one).
  const history = !target && (command === "undo" || command === "redo") ? editHistoryFor() : null;
  if (history) {
    if (!history[command]()) setStatus(tr(command === "undo" ? "nothing_to_undo_here" : "nothing_to_redo_here"));
    if (typeof updateMenuState === "function") updateMenuState();
    return;
  }
  if (!target && (command === "undo" || command === "redo")) {
    setStatus(tr("edit_command_no_target"));
    return;
  }
  target?.focus();
  if (command === "undo" || command === "redo") {
    // execCommand returns false at the end of a field's own undo stack. The
    // command stays enabled there, so without this the last Undo and a dead
    // Undo are the same event to the writer.
    if (!document.execCommand(command)) {
      setStatus(tr(command === "undo" ? "nothing_to_undo" : "nothing_to_redo"));
    }
    return;
  }
  if (command === "delete") {
    // Cut and Copy both receipt through setStatus; Clear silently ran
    // execCommand and said nothing, so a selection that vanished looked
    // identical to a Clear that never fired at all.
    const cleared = document.execCommand("delete");
    if (cleared) setStatus(tr("cleared_selection"));
    return;
  }
  document.execCommand(command);
}

function saveCurrentWork() {
  const activeWin = resolveMenuContextWindow();
  if (activeWin?.dataset.window === "quickDraft") {
    // Draft Desk saves through its public durable API; the fallback flush
    // covers a partially-loaded module so ⌘S never no-ops.
    if (typeof window.AISystem6QuickDraft?.save === "function") {
      window.AISystem6QuickDraft.save();
    } else {
      window.AISystem6QuickDraftRuntime?.flushPendingQuickDraftCommit?.();
    }
    return;
  }
  const teachTextVisible = !/** @type {any} */ (AISystem6WindowManager.getWindow("teachText")).classList.contains("is-hidden");
  if (/** @type {any} */ (activeWin)?.dataset.window === "teachText") {
    // The route's own Manuscript is not a free-standing document — it has no
    // name or folder to choose, because it persists as part of the project
    // record on every edit (saveDeskState(), the same path Section Drafts and
    // the Outline already use). saveTextDocument()'s "give this a name"
    // dialog is for a scratch TeachText file with nothing backing it yet;
    // routing the Manuscript through it opens that dialog over a document
    // that was already being saved, and Cmd+S never reaches the paper again
    // until it is dismissed.
    if (typeof isTeachTextManuscriptRole === "function" && isTeachTextManuscriptRole()) {
      saveD();
      if (typeof setTeachTextStatus === "function") setTeachTextStatus("saved");
      return;
    }
    saveTextDocument();
    return;
  }

  if (/** @type {any} */ (activeWin)?.dataset.window === "assistant" && conversation.length) {
    openSaveChatDialog();
    return;
  }

  if (conversation.length) {
    openSaveChatDialog();
    return;
  }

  if (teachTextVisible) {
    saveTextDocument();
    return;
  }

  setStatus(tr("teachtext_empty"));
  window.AISystem6WindowManager.openWindow("teachText");
}

// The documents/chat coordination surface (P4 pre-B/B6): the selection,
// folder, conversation-file and attachment names other modules call.
window.AISystem6DocumentsChat = Object.freeze({
  configureSaveDialog,
  attachProjectFileToNextClioTalkRun,
  getSelectedDocumentItem,
  getSelectedDocumentItems,
  openDocumentFolder,
  getRecentChatFiles,
  persistActiveChatFile,
  ensureCurrentConversationFile,
  beginClioTalkAttachmentPicker,
});
})();
