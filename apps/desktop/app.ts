// @ts-check
import type { ChatMessage, CompressedMemory, DocumentFile, DocumentFolder } from "./app/features/documents-chat.ts";
import type { ProjectReference, TrashEntry } from "./app/features/project-disk.ts";
import type { ScrapRecord } from "./app/features/scrapbook.ts";
import { refreshAskBars } from "./app/core/ask-bar.ts";
import { refreshBalloonHelpPlacement, syncBalloonHelpLanguage } from "./app/core/balloon-help.ts";
import { boot } from "./app/core/boot.ts";
import { clioTalkModelReady, isLocalModelIndicatorReady, refreshCloudUsageDisplay, refreshMessageTranslationButtons, renderClioTalkRunAssembly } from "./app/core/chat-messages.ts";
import { chunkRagEmbeddingText, chunkText, embedTexts } from "./app/core/context-retrieval.ts";
import { docMapSourceFromFileFloppy, docMapSourceFromVideoTranscript, joinDocMapSourceBlocks } from "./app/core/docmap-entry.ts";
import { getElements } from "./app/core/dom-handles.ts";
import { setDictationDestination } from "./app/features/dictation.ts";
import { updateTeachTextTranslateButton } from "./app/features/translation.ts";
import { watchControlWrites } from "./app/core/input-guard.ts";
import { renderLocalModelState, type LocalModelChoice } from "./app/core/local-model-connection.ts";
import { markdownToSystemHtml, parseMarkdownDocument } from "./app/core/markdown.ts";
import { isMultiFinderMode, renderMultiFinderMenu } from "./app/core/multi-finder.ts";
import { fitFinderWindowToContents, renderAllFinderNavigationBars, updateMenuState } from "./app/core/window-manager.ts";
import { syncAppearanceColorModeControl, syncLiquidTintVisibility, wireAppEvents } from "./app/core/wireup.ts";
import { activateWorkspaceProfile, filterWorkspaceItems, workspaceCapabilityStudio, workspaceProfile, workspaceProfileDesktop } from "./app/core/workspace-profile.ts";
import { exposeDeskGlobals } from "./app/core/desk-globals.ts";
import { syncKeyboardShortcutLabels, writeShortcutRowLabel } from "./app/core/actions.ts";
import { readerIworkSources, readerPdfSources } from "./app/features/reader.ts";
import { clioTalkAgentModeActive, ensureLazySystemModule, ensureNativeBinariesModule, ensureOdf, loadClassicScriptOnce, tr } from "./app/core/config.ts";
import { extractFileText, fileDiskAbortError, throwIfAborted } from "./app/features/export-import.ts";
import { isAbortError, pushSystemNotification, renderAboutMacintosh, renderSystemClock, setStatus, updateMenuStatus, updateNotificationIndicator } from "./app/core/persistence-status.ts";
import { getActiveProject, getFinderViewModeLabelKey, getMountedTextDiskChunks, isInActiveProject, normalizeFinderViewMode, renderProjectDiskDesktopIcons, saveFinderWindowState, syncWritingToolsShadeToggle, updateFinderViewButtons, updateProjectLabels } from "./app/features/project-disk.ts";
import { documentSelectionKey, syncTeachTextLabelControl } from "./app/features/documents-chat.ts";
import { renderDocuments } from "./app/windows/windows/documents/window.ts";
import { renderStaticFinderWindow, syncStartupSelectedItemsLabel } from "./app/windows/windows/finder/window.ts";
import { renderProjectCd } from "./app/windows/windows/project-cd/window.ts";
import { renderProjectDisks } from "./app/windows/windows/project-disk/window.ts";
import { updateReaderTranslationClipButton } from "./app/windows/windows/reader/window.ts";
import { syncReviewDeskLensCopy, updateReviewDeskStats } from "./app/windows/windows/review-desk/window.ts";
import { updateScrapTranslationControls } from "./app/windows/windows/scrapbook/window.ts";
import { renderTeachTextImageAttachments, syncTeachTextNameDisplay, updateTeachTextBilingualExportButton, updateTeachTextBoundaries, updateTeachTextDeskState } from "./app/windows/windows/teachtext/window.ts";
import { renderMountedTextDisk } from "./app/windows/windows/text-disk/window.ts";

/** A transcript a File Floppy import keeps beside its text (mountedTextDisk.fileSources). */
type MountedFileSource = { id: string; type: string; sourceName: string; blocks: unknown[]; paragraphs: unknown[] };
/** One System Folder directory (systemFolderPathDefinitions): named by a translation key or by an English product name. */
type SystemFolderPathDefinition = { parentPath: string; promptCategory?: string; folders?: { path: string; name: string }[] } & ({ labelKey: string } | { label: string });
/** One Applications directory (applicationsFolderPathDefinitions). */
type ApplicationsFolderPathDefinition = { labelKey?: string; label?: string; parentPath?: string };
/** A Finder row drawn from data rather than from a record. */
type StaticFinderSource = { [field: string]: unknown };
/** A static Finder row once withStaticFinderMetadata has filled in what every row carries. */
type StaticFinderItem = { virtual: boolean; canDuplicate: boolean; canTrash: boolean; canOpen: boolean; location: string; descriptionKey: string; description: string; [field: string]: unknown };
/** The marquee's view of what it can select. */
type FinderMarqueeContext = { win: string; items: HTMLElement[] };
/** A cloud provider record, as far as the credential checks read it. */
type CloudCredentialConfig = { provider?: unknown; credentialMode?: unknown; credentialId?: unknown; [field: string]: unknown };
/** The cloud record as browser storage hands it back. */
/** The cloud route as app.ts holds it: the shared CloudConfig plus the fields the cloud model feature stores on it. */
export type DeskCloudConfig = CloudConfig & { credentialId?: string; credentialMode?: string; credentialPersistence?: string; baseUrl?: string; modelInputMode?: string; modelContextLength?: number };
type PersistedCloudConfig = DeskCloudConfig & { apiKey?: unknown };
/** One file the File Floppy could not mount. */
type FileDiskFailure = { name: string; message: unknown };
/** One retrieval chunk (app/shared/retrieval-runtime.js chunkText). */
type TextChunk = { source: string; content: string; chunkIndex: number; start: number; end: number; chunkHash: string; chunkingVersion: unknown };
/** A chunk on the File Floppy: the chunk, the project it belongs to and its vector. */
type MountedChunk = TextChunk & { projectId: string | null; embedding: number[] | null };
/** What a File Floppy insert answers; open, because features/reader-organize.ts also reads `ok` off it. */
type FileFloppyInsertResult = { mountedFileNames: string[]; embeddedChunks: MountedChunk[]; failures: FileDiskFailure[]; embeddingFailed: boolean; [field: string]: unknown };
/** A control a busy state disables (setControlLoading and its siblings): a button, an input, or an element that only carries the flag. */
type LoadingControl = HTMLElement & { disabled?: boolean };
/** A theme the Appearance registry answers with, as far as the shell reads it. */
type AppliedThemeView = { id?: unknown; fontStrategy?: unknown; overlay?: unknown; [field: string]: unknown };
/** What applyTheme and its siblings accept. */
type ApplyThemeOptions = { experimental?: boolean; persist?: boolean; commit?: boolean; announce?: boolean; saveDesk?: boolean; source?: string; syncUi?: boolean };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// The duck test translateWithin always made: anything that can be queried.
function isQueryRoot(value: unknown): value is ParentNode {
  return isRecord(value) && typeof value.querySelectorAll === "function";
}

/** The `message` an error-like value carries, read the way `error?.message` reads it. */
function errorMessageOf(error: unknown): unknown {
  return typeof error === "object" && error !== null && "message" in error ? error.message : undefined;
}

export const {
  contextBudgetConfig,
  defaultWindowViewModes,
  docToolConfig,
  flowConfig,
  getAppBuildInfo,
  longTaskControlSelectors,
  memoryCardPairs,
  projectConfig,
  storageConfig,
  windowManagementConfig,
} = window.AISystem6Config || {};

if (!getAppBuildInfo) {
  throw new Error("app/core/config.js must load before app.js");
}

export const {
  maxCuratedContextItems,
  maxReferenceChunks,
  maxContextChars,
  maxContextItemChars,
  maxAttachedContextChars,
  maxPipelineReferenceChunks,
  maxPipelineContextChars,
  contextCharsPerToken,
  reservedOutputTokens,
  reservedSafetyTokens,
  ragBudgetShare,
} = contextBudgetConfig;
export const {
  docMapMinSelectionChars,
  docMapMinDocumentChars,
  clioChartMinSourceChars,
  clioStageMinSourceChars,
  dictionaryMaxSelectionChars,
  rebuildMinSourceChars,
  defaultOutlineSection,
} = docToolConfig;
export const {
  storageVersion,
  indexedDbName,
  indexedDbVersion,
  referenceStoreName,
  keyvalStoreName,
  projectsStoreName,
  scrapsStoreName,
  trashStoreName,
  chatFoldersStoreName,
  chatFilesStoreName,
  citiesStoreName,
  bonsaiCitiesStoreName,
  imageAttachmentsStoreName,
  transitPlansStoreName,
} = storageConfig;
export const {
  defaultProjectName,
  displayNameRewrites,
  appAuthoredDefaultProjectNames,
} = projectConfig;

// The name a fresh disk is born with follows the interface language; the frozen
// config value is the pre-translation fallback.
export function getDefaultProjectName() {
  const localized = typeof tr === "function" ? String(tr("default_project_name") || "").trim() : "";
  // Before the language table lands, t() answers with the key itself. That key
  // used to be stored as the first project's name and then shown on the menu
  // bar and the desk disk for good (seen 2026-10-08 on a slow Liquid Glass and
  // NeXTSTEP boot). The frozen fallback is an app-authored name, so
  // projectDisplayName still shows it in the writer's language.
  return localized && localized !== "default_project_name" ? localized : defaultProjectName;
}
export const {
  stepOrder: flowStepOrder,
} = flowConfig;
export const {
  tileableWindowNames: tileableWindowNameValues,
  resizableWindowNames: resizableWindowNameValues,
  assistantSidecarWindowNames: assistantSidecarWindowNameValues,
} = windowManagementConfig;
// Windows declared whole in the admission table add themselves by flag.
export const tileableWindowNames = new Set([...tileableWindowNameValues, ...window.AISystem6Admissions.framedWindows("tile")]);
export const resizableWindowNames = new Set([...resizableWindowNameValues, ...window.AISystem6Admissions.framedWindows("grow")]);
export const assistantSidecarWindowNames = new Set(assistantSidecarWindowNameValues);

export const {
  form,
  bootScreenEl,
  bootMessageEl,
  bootProgressFillEl,
  bootStartupDiskEl,
  bootProjectDiskEl,
  bootLocalModelEl,
  promptInput,
  composeToolsToggleButton,
  composeToolsMenuEl,
  messagesEl,
  clioScrollLatestButton,
  composerKeyHintEl,
  statusEl,
  assistantMeterButton,
  localProviderEl,
  endpointInput,
  localApiTokenInput,
  connectLocalModelButton,
  localConnectionStatusEl,
  localAuthStatusEl,
  localCorsStatusEl,
  localBrowserPermissionStatusEl,
  modelInput,
  setupLocalModelButton,
  findModelsButton,
  modelPickerStatusEl,
  modelStatePanelEl,
  modelStateNextEl,
  searchProviderInput,
  importerModeInput,
  ocrEngineInput,
  importerStatusEl,
  contextLengthInput,
  contextRamStatusEl,
  loadModelButton,
  loadModelStatusEl,
  rememberInput,
  clearButton,
  clipSelectionButton,
  retryButton,
  composerSubmitButton,
  clockEl,
  filesInput,
  filesSelectionEl,
  indexFilesButton,
  ragStatusEl,
  mountedTextDiskEl,
  textDiskCountEl,
  textDiskGridEl,
  currentProjectLabelEl,
  desktopProjectCdEl,
  projectSwitcherButton,
  projectSwitcherLabelEl,
  projectSwitcherPopoverEl,
  startupSettingsModal,
  startupModeInputs,
  startupOpenOptionInputs,
  startupSelectedItemsLabelEl,
  spineFileFloppyButtonEl,
  spineBurnProjectCdButtonEl,
  writingToolsPanelEl,
  writingToolsShadeToggleEl,
  assistantProjectStatusEl,
  activeProjectLabelEl,
  selectedProjectLabelEl,
  documentsProjectLabelEl,
  scrapbookProjectLabelEl,
  trashProjectLabelEl,
  projectDiskCountEl,
  projectDiskGridEl,
  projectDiskNameInput,
  newProjectDiskButton,
  projectDiskUpButton,
  projectDiskPathEl,
  embeddingModelInput,
  scrapTitleDisplay,
  scrapTagsEl,
  scrapStackSelect,
  scrapBodyInput,
  scrapSourceInfoEl,
  toggleScrapTranslationButton,
  insertScrapButton,
  deleteScrapButton,
  openScrapSourceButton,
  scrapSelectionCountEl,
  sendScrapsToQuestionButton,
  outlineScrapsButton,
  scrapbookDocMapButton,
  scrapbookAskForm,
  scrapbookQuestionInput,
  downloadScrapsBilingualButton,
  scrapListEl,
  scrapCountEl,
  scrapbookPagePreviousButton,
  scrapbookPageNextButton,
  scrapbookPageTrackEl,
  scrapbookPagePositionEl,
  trashListEl,
  trashCountEl,
  restoreTrashButton,
  emptyTrashButton,
  projectCdCountEl,
  projectCdGridEl,
  downloadProjectCdButton,
  printProjectCdPdfButton,
  clearProjectCdButton,
  pageSetupInputs,
  importFilesButton,
  importFilesSelectionEl,
  importStatusEl,
  importPreviewEl,
  importDocumentsButton,
  projectBackupFileButton,
  projectBackupSelectionEl,
  projectBackupPreviewEl,
  importProjectBackupButton,
  modalScrim,
  documentsCountEl,
  documentsFolderLabelEl,
  documentIconGridEl,
  documentsUpButton,
  chatFileTitleEl,
  chatFileMetaEl,
  chatFileBodyEl,
  newFolderNameInput,
  newFolderButton,
  saveChatTitleEl,
  saveChatForm,
  chatFileNameInput,
  chatFolderNameInput,
  saveChatHintEl,
  folderSuggestionsEl,
  teachTextForm,
  teachTextTitleEl,
  teachTextStatusEl,
  teachTextTabsEl,
  teachTextNameInput,
  teachTextFolderInput,
  teachTextLabelSelect,
  teachTextBodyInput,
  teachTextBoundaryEl,
  teachTextSeeAsChartButton,
  teachTextModeStateEl,
  teachTextSourceCountEl,
  teachTextSelectionStateEl,
  teachTextExportStateEl,
  teachTextPreviewEl,
  teachTextImageInput,
  teachTextAttachmentsCountEl,
  teachTextAttachmentDocumentEl,
  teachTextAttachmentsListEl,
  teachTextTogglePreviewButton,
  teachTextTranslateButton,
  teachTextDocMapButton,
  teachTextClipSelectionButton,
  teachTextSaveCopyButton,
  teachTextDownloadMarkdownButton,
  teachTextDownloadBilingualButton,
  styleSheetCountEl,
  styleSheetResultsEl,
  reviewStatusTitleEl,
  reviewDeskBodyInput,
  reviewDeskPreviewEl,
  reviewDeskEmptyNoteEl,
  reviewDeskSplitterEl,
  reviewSectionSelectEl,
  reviewSectionMetaEl,
  reviewSectionPreviousButton,
  reviewSectionNextButton,
  styleSectionSelectEl,
  styleSectionMetaEl,
  styleSectionPreviousButton,
  styleSectionNextButton,
  findPathForm,
  findPathQueryInput,
  findPathLimitInput,
  findPathResultsEl,
  findPathProviderEl,
  findPathCountEl,
  synthesizeFindPathButton,
  findPathSummaryEl,
  findFileForm,
  findFileQueryInput,
  findFileResultsEl,
  findFileCountEl,
  findFileScopeEl,
  copyFindPathButton,
  insertFindPathButton,
  notePadTextInput,
  notePadPrevButton,
  notePadNextButton,
  notePadPageLabelEl,
  clipboardTextInput,
  clipboardMetaEl,
  clipboardInsertButton,
  clipboardClearButton,
  clipboardTranslateButton,
  clipboardTranslationPanel,
  clipboardTranslationTextInput,
  clipboardTranslationTeachTextButton,
  clipboardTranslationScrapbookButton,
  clipboardTranslationAssistantButton,
  clipboardDocMapButton,
  calculatorDisplay,
  calculatorKeys,
  writingBellTimeEl,
  writingBellModeEl,
  writingBellPresetsEl,
  writingBellStartButton,
  writingBellPauseButton,
  writingBellResetButton,
  writingBellStatusEl,
  memoryCardsBoardEl,
  memoryCardsMovesEl,
  memoryCardsTimeEl,
  memoryCardsStatusEl,
  puzzleBoardEl,
  puzzleMovesEl,
  puzzleStatusEl,
  characterMapEl,
  readerTitleEl,
  readerUrlInput,
  readerWorkspaceEl,
  readerTabsEl,
  readerSplitHandleEl,
  readerFetchButton,
  readerClipButton,
  readerClipTranslateButton,
  readerDocMapButton,
  readerOpenClioStageButton,
  readerSendManuscriptButton,
  readerFindSourcesButton,
  readerAskForm,
  readerQuestionInput,
  readerContentEl,
  readerStatusEl,
  readerUrlDisplayEl,
  dictationRecordButton,
  dictationStopButton,
  dictationShapeButton,
  dictationCleanButton,
  dictationClearButton,
  dictationSendButton,
  dictationRawInput,
  dictationCleanedInput,
  dictationStatusEl,
  dictationIntentTargetEl,
  translationPadSourceInput,
  translationPadResultInput,
  translationPadStatusEl,
  translationPadTargetEl,
  translationPadClearButton,
  translationPadTranslateButton,
  translationPadSendButton,
  questionSheetBodyInput,
  questionSheetPreviewEl,
  questionCountEl,
  questionManuscriptTitleEl,
  outlineNotesEl,
  outlineContentEl,
  outlineTreeEl,
  outlinePreviewEl,
  outlineStatusEl,
  outlinePipelineLabelSelect,
  draftSectionSelectEl,
  draftCountEl,
  draftPipelineLabelSelect,
  draftSectionLabelEl,
  draftTitleInput,
  draftBodyInput,
  draftPreviewEl,
  claimSectionSelectEl,
  claimSectionMetaEl,
  claimSectionPreviousButton,
  claimSectionNextButton,
  claimResultsEl,
  docMapCountEl,
  docMapTabsEl,
  docMapTreeEl,
  docMapFitViewButton,
  docMapFocusRootButton,
  docMapZoomOutButton,
  docMapZoomInButton,
  docMapCommandMenu,
  docMapCommandSummary,
  docMapSendQuestionButton,
  docMapAskHkrrButton,
  docMapInsertOutlineButton,
  docMapSaveButton,
  docMapPrintPdfButton,
  docMapAskForm,
  docMapQuestionInput,
  docMapDropZoneEl,
  clioStageViewportEl,
  clioStageImportFilesButton,
  clioStageAskForm,
  clioStageQuestionInput,
  dictionaryTermEl,
  dictionarySourceEl,
  dictionaryForm,
  dictionaryQueryInput,
  dictionaryResultEl,
  dictionaryRecentEl,
  systemHelpQueryInput,
  systemHelpGroupSelect,
  systemHelpListEl,
  systemHelpDetailEl,
  systemHelpCountEl,
  systemHelpScopeEl,
  modernFontsInput,
  appearanceThemeInput,
  liquidTintLevelInput,
  liquidTintLevelOutput,
  soundEffectsInput,
  menuClockInput,
  showUnmountedDisksInput,
  classicLineIconsInput,
  controlStripInput,
  controlStripShowInput,
  controlStripHotkeyInput,
  controlStripHotkeyRecordButton,
  controlStripHotkeyClearButton,
  controlStripFontSelect,
  controlStripFontSizeSelect,
  controlStripModuleList,
  controlStripMoveUpButton,
  controlStripMoveDownButton,
  controlStripEnableButton,
  controlStripDisableButton,
  controlStripResetButton,
  docMapLayoutToggleButton,
  docMapLayoutButtons,
  performanceMeterInput,
  showResetSystemMenuInput,
  infoProjectNameEl,
  infoProjectCreatedEl,
  infoProjectModifiedEl,
  infoFileCountEl,
  infoScrapCountEl,
  infoRefCountEl,
  infoWordCountEl,
  exportProjectDiskButton,
  shareProjectDiskButton,
  systemModal,
  systemModalMessage,
  systemModalCancel,
  systemModalNo,
  systemModalYes,
  meterSpeedEl,
  meterTokensEl,
  meterElapsedEl,
  meterStopEl,
  statusClockTimeEl,
  statusClockDateEl,
  statusModelEl,
  statusModelStateEl,
  statusCurrentTaskEl,
  statusVersionEl,
  statusProjectEl,
  statusTextDiskEl,
  statusContextEl,
  statusModeEl,
  notificationCenterButton,
  notificationCenterCountEl,
  notificationCenterSummaryEl,
  notificationCenterListEl,
  attachedClipsShelfEl,
  attachedClipsToolbarEl,
  attachScrapButton,
  fileInfoNameEl,
  fileInfoKindEl,
  fileInfoSizeEl,
  fileInfoLocationEl,
  fileInfoFolderEl,
  fileInfoSourceEl,
  fileInfoDescriptionLabelEl,
  fileInfoDescriptionEl,
  fileInfoContextEl,
  fileInfoCreatedEl,
  fileInfoModifiedEl,
  fileInfoCommentsEl,
  fileInfoStationeryEl,
  infoFinderObjectsBlockEl,
  fileInfoIconEl,
  fileInfoDownloadMarkdownButton,
  printDirectorySourceEl,
  printDirectoryMetaEl,
  printDirectoryPreviewEl,
  printDirectoryDownloadButton,
} = getElements();

document.body.dataset.appReady = "booting";
window.AISystem6Theme?.syncBody();
export const bootThemeId = window.AISystem6Theme?.getCommittedTheme?.()
  || (typeof getCurrentTheme === "function" ? getCurrentTheme() : "classic");
document.addEventListener("ai-system6-appearanceerror", (event) => {
  const { detail } = (event as CustomEvent<{ themeId: string; error: Error }>);
  const message = tr("lazy_load_failed", window.AISystem6Theme.getTheme(detail.themeId)?.label, detail.error.message);
  if (typeof pushSystemNotification === "function") pushSystemNotification(message, { state: "failed" });
  setStatus(message);
});
window.AISystem6Theme?.registerPreparation((theme) => {
  const modules: Promise<unknown>[] = [];
  if (theme.id === "nextstep" && (!window.AISystem6NextstepShellLoaded || !window.AISystem6NextstepDock || !window.AISystem6NextstepMenus || !window.AISystem6FinderColumns)) {
    modules.push(
      ensureLazySystemModule("app/core/nextstep-shell.js", "AISystem6NextstepShellLoaded"),
      ensureLazySystemModule("app/core/nextstep-dock.js", "AISystem6NextstepDock"),
      ensureLazySystemModule("app/core/nextstep-menus.js", "AISystem6NextstepMenus"),
      ensureLazySystemModule("app/features/finder-columns.js", "AISystem6FinderColumns"),
    );
  }
  // The miniaturize state machine travels with the appearances that can draw
  // its control -- NeXTSTEP's own miniaturize button, and the yellow lamp of
  // an era whose Dock ships with it (none yet: owner decision 2026-09-25). An
  // era whose windows never had the button does not load it, and the boot
  // bundle only carries the guards window-manager.js keeps instead.
  if (!window.AISystem6WindowMinimizeLoaded
    && (theme.id === "nextstep" || window.AISystem6Theme.hasCapability("minimize-lamp", theme.id))) {
    modules.push(ensureLazySystemModule("app/core/window-minimize.js", "AISystem6WindowMinimizeLoaded"));
  }
  // A Mac OS X era's Dock renders after the miniaturize module it reads its
  // put-away windows from, so it chains rather than racing it.
  // Lion's title-bar arrows are real full screen (owner, 2026-09-25).
  if (!window.AISystem6WindowFullscreenLoaded && window.AISystem6Theme.hasCapability("full-screen", theme.id)) {
    modules.push(ensureLazySystemModule("app/core/window-fullscreen.js", "AISystem6WindowFullscreenLoaded"));
  }
  if (!window.AISystem6DeskDockLoaded && window.AISystem6Theme.hasCapability("dock", theme.id)) {
    modules.push(Promise.all(modules.slice()).then(() => ensureLazySystemModule("app/core/desk-dock.js", "AISystem6DeskDockLoaded")));
  }
  return modules.length ? Promise.all(modules) : null;
});

// Development surfaces are explicit only: an explicit capabilities flag, or
// loopback hosts. An UNRESOLVED deployment profile is never treated as
// development, so public hosted deployments cannot unlock research previews
// before /api/capabilities resolves.
export function isDevelopmentSurface() {
  if (window.AISystem6Capabilities?.development === true) return true;
  const hostname = String(window.location.hostname || "").toLowerCase();
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

export const bootSearch = String(window.location?.search || "");
export const bootDebugMatch = bootSearch.match(/[?&]debugTheme=([a-z0-9-]+)/i);
export const bootDebugId = bootDebugMatch ? String(bootDebugMatch[1] || "").toLowerCase() : "";
export const bootDebugTheme = bootDebugId ? window.AISystem6Theme?.getTheme?.(bootDebugId) : null;
// Research appearances preview only through ?debugTheme= on a development
// surface (explicit development capability or loopback). Public hosted
// deployments — including before capabilities resolve — ignore the parameter
// and always land on the saved release Appearance.
export const developmentPreviewAllowed = isDevelopmentSurface();
// The Appearance choices are the registry's release list, built here rather
// than written into index.html, so a new appearance is one declaration.
appearanceThemeInput?.append(...window.AISystem6Theme.getReleaseReadyThemes().map(({ id, label, labelKey, polishPending }) => {
  const option = document.createElement("option");
  option.value = id;
  option.textContent = String(label || "");
  option.dataset.i18n = labelKey;
  if (polishPending) {
    option.dataset.polishPending = "true";
    option.dataset.i18nTitle = "appearance_polish_pending";
    if (typeof tr === "function") option.title = tr("appearance_polish_pending");
  }
  return option;
}));
if (bootDebugTheme && developmentPreviewAllowed) {
  // Dev-only session preview, never persisted: the Appearance selector keeps
  // reflecting the release base, and a reload without the parameter restores
  // the saved theme. A release-ready era named here applies as a session
  // preview too -- its acceptance instruments (?debugTheme=nextstep) broke the
  // moment the era shipped (releaseReady:true, 2026-09-23) and the parameter
  // silently stopped selecting it.
  if (appearanceThemeInput) appearanceThemeInput.value = bootDebugTheme.releaseReady === false
    ? window.AISystem6Theme.normalizeReleaseThemeId(bootDebugTheme.id)
    : bootThemeId;
  window.AISystem6Theme.previewExperimentalTheme(bootDebugTheme.id);
} else {
  if (appearanceThemeInput) appearanceThemeInput.value = bootThemeId;
  applyTheme(bootThemeId, { persist: false, saveDesk: false, announce: false, syncUi: false });
}
export let appVersionInfo = { ...getAppBuildInfo() };
if (rememberInput) rememberInput.checked = true;

export const conversation: ChatMessage[] = [];
export let activeChatFileId: string|null = null;
export let compressedConversationMemory: CompressedMemory = {
  text: "",
  sourceMessages: 0,
  updatedAt: "",
}
export const systemNotifications: SystemNotification[] = [];
export let unreadSystemNotifications = 0;
export const activeLongTaskDetails: Map<string,LongTaskDetails> = new Map();

// File Info elements

export let fileInfoItem: DeskRecord | null = null;

// View Modes state
export const windowViewModes = { ...defaultWindowViewModes };
export let writingToolsViewMode = "icon";
export let systemFinderPath = "";
export let applicationsFinderPath = "";
export const finderContainerWindowNames = ["finder", "helpFolder", "applications", "disk", "projectDisks"];
export const viewWindowNames = [...finderContainerWindowNames, "projects", "documents", "imageManager"];
export const printableDirectoryWindowNames = new Set([
  ...finderContainerWindowNames,
  "projects",
  "documents",
  "textDisk",
  "projectCd",
  "trash",
]);

export function staticFinderBuildDate() {
  const match = String(appVersionInfo.build || "").match(/^(\d{4})(\d{2})(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}T00:00:00.000Z` : "";
}

export const applicationDescriptionKeys = Object.freeze({
  "open-writing-studio": "app_desc_writing_studio",
  "open-quick-draft": "app_desc_draft_desk",
  "open-assistant": "app_desc_cliotalk",
  "open-reader": "app_desc_reader",
  "open-find-path": "app_desc_searcher",
  "open-teachtext": "app_desc_teachtext",
  "open-scrapbook": "app_desc_scrapbook",
  "open-docmap": "app_desc_docmap",
  "open-clio-stage": "app_desc_clio_stage",
  "open-clio-chart": "app_desc_clio_chart",
  "open-liquid-cover": "app_desc_cover_glass",
  "open-cmf-studio": "app_desc_cmf_studio",
  "open-image-prompt-studio": "app_desc_image_prompt_studio",
  "open-soundscape": "app_desc_soundscape",
  "open-endfield-terminal": "app_desc_endfield",
  "open-bureaucracy-meme": "app_desc_bureaucracy",
  "open-one-more-tune": "app_desc_one_more_tune",
  "open-time-machine": "app_desc_time_machine",
  "open-rebuild-flow": "app_desc_rebuild",
  "play-writing-demo": "app_desc_live_demo",
  "play-teaser-demo": "app_desc_teaser_demo",
  "open-micropolis": "app_desc_micropolis",
  "open-openttd": "app_desc_openttd",
  "open-doom": "app_desc_doom",
  "open-bonsai-city": "app_desc_bonsai_city",
  ...window.AISystem6Admissions?.appDescriptionKeys?.(),
});

export function withStaticFinderMetadata(items: readonly StaticFinderSource[], location: string): StaticFinderItem[] {
  const buildDate = staticFinderBuildDate();
  return items.map((item) => {
    const descriptionKey = String(item.descriptionKey || (applicationDescriptionKeys as Record<string, string>)[String(item.action)] || "");
    return {
      virtual: true,
      canDuplicate: false,
      canTrash: false,
      canOpen: item.canOpen !== false,
      sizeLabel: item.sizeLabel || tr("built_in"),
      createdAt: item.createdAt || buildDate,
      updatedAt: item.updatedAt || buildDate,
      version: item.version || appVersionInfo.version,
      location,
      descriptionKey,
      description: descriptionKey ? tr(descriptionKey) : "",
      ...item,
    };
  });
}

export function getSystemFolderItems() {
  return withStaticFinderMetadata([
    { name: tr("ai_prompts_folder"), iconId: "folder", icon: "folder-icon", action: "open-system-folder-path:ai-prompts", kind: tr("folder_kind") },
    { name: "System", iconId: "systemFile", icon: "doc-icon", action: "open-system-file-system", kind: tr("system_component"), canOpen: false },
    { name: "Finder", iconId: "finderApp", icon: "app-icon", action: "open-system-file-finder", kind: tr("application"), canOpen: false },
    { name: "MultiFinder", iconId: "multiFinderApp", icon: "app-icon", action: "open-system-file-multifinder", kind: tr("application"), canOpen: false },
    { name: "DA Handler", iconId: "daHandler", icon: "doc-icon", action: "open-system-file-da-handler", kind: tr("system_component"), canOpen: false },
    { name: tr("chooser"), iconId: "chooser", icon: "panel-icon", action: "open-chooser", kind: tr("system_component") },
    { name: tr("control_panel"), iconId: "controlPanel", icon: "panel-icon", action: "open-control", kind: tr("system_component") },
    { name: tr("system_status"), iconId: "systemStatus", icon: "panel-icon", action: "open-system-status", kind: tr("system_component") },
    { name: tr("theme_lab"), iconId: "controlPanel", icon: "panel-icon", action: "open-theme-lab", kind: tr("system_component") },
    { name: tr("context_panel"), iconId: "contextPanel", icon: "panel-icon", action: "open-context-panel", kind: tr("system_component") },
  ], tr("system_folder"));
}

// The System Folder is a real directory tree, not a flat list behind a hidden
// mode flag. Every subfolder declares its own parent and folder name so the
// shared Finder path bar, the Back control, and Get Info all read the same
// current directory the user actually walked into.
export const systemFolderPathDefinitions = new Map<string, SystemFolderPathDefinition>([
  ["ai-prompts", {
    // The only System Folder directory with a localized name; the folders below
    // it are English product names in both languages.
    labelKey: "ai_prompts_folder",
    parentPath: "",
    folders: [
      { path: "writing-tools", name: "Writing Tools" },
      { path: "writing-route", name: "Writing Route" },
      { path: "source-apps", name: "Source Apps" },
      { path: "other-apps", name: "Other Apps" },
      { path: "cliotalk", name: "ClioTalk" },
      { path: "boundaries", name: "System Boundaries" },
    ],
  }],
  ["writing-tools", { label: "Writing Tools", parentPath: "ai-prompts", promptCategory: "Writing Tools" }],
  ["writing-route", { label: "Writing Route", parentPath: "ai-prompts", promptCategory: "Writing Route" }],
  ["source-apps", { label: "Source Apps", parentPath: "ai-prompts", promptCategory: "Source Apps" }],
  ["other-apps", { label: "Other Apps", parentPath: "ai-prompts", promptCategory: "Other Apps" }],
  ["cliotalk", { label: "ClioTalk", parentPath: "ai-prompts", promptCategory: "ClioTalk" }],
  ["boundaries", { label: "System Boundaries", parentPath: "ai-prompts", promptCategory: "System Boundaries" }],
]);

// Applications window hierarchy. The root keeps only the seven apps of the
// writing route (ClioTalk, TeachText, Reader, Scrapbook, DocMap, Searcher, Quick
// Draft); the rest live in two folders, Create and After Hours (the old Extras
// and Games folders, one place for what a writer opens when work is done).
// "extras" and "games" stay accepted as paths and land in After Hours. Everything
// below is one source of truth: the rendered items, the folder labels, the
// path bar, and the action handlers all read this map.
export const applicationsFolderPathDefinitions = new Map<string, ApplicationsFolderPathDefinition>([
  ["", { labelKey: "applications" }],
  ["create", { labelKey: "applications_create", parentPath: "" }],
  ["afterHours", { labelKey: "applications_after_hours", parentPath: "" }],
  // Get More (plan step 6): the installed/available store view, drawn inside
  // this same Applications window. Lazy: its module and sheet load here.
  ["getMore", { labelKey: "applications_get_more", parentPath: "" }],
]);
export const applicationsFolderPathAliases = { extras: "afterHours", games: "afterHours" };

export function applicationsFolderPathLabel(path: string = applicationsFinderPath): string {
  const definition = applicationsFolderPathDefinitions.get(path);
  return definition ? (definition.labelKey ? tr(definition.labelKey) : definition.label || tr("applications")) : tr("applications");
}

export function applicationsFolderLocationPath(path: string = applicationsFinderPath): string {
  const trail: string[] = [];
  const seen = new Set<string>();
  let current: string | undefined = path;
  while (current && applicationsFolderPathDefinitions.has(current) && !seen.has(current)) {
    seen.add(current);
    trail.unshift(applicationsFolderPathLabel(current));
    current = applicationsFolderPathDefinitions.get(current)?.parentPath;
  }
  return [tr("applications"), ...trail].join("/");
}

export function getApplicationsFolderPathDefinition(path: string = applicationsFinderPath): ApplicationsFolderPathDefinition | null {
  return applicationsFolderPathDefinitions.get(path) || null;
}

export function applicationsFolderPathTrail(path: string = applicationsFinderPath): { path: string; label: string }[] {
  const trail: { path: string; label: string }[] = [];
  const seen = new Set<string>();
  let current: string | undefined = path;
  while (current && applicationsFolderPathDefinitions.has(current) && !seen.has(current)) {
    seen.add(current);
    trail.unshift({ path: current, label: applicationsFolderPathLabel(current) });
    current = applicationsFolderPathDefinitions.get(current)?.parentPath;
  }
  return trail;
}

export function applicationsFolderCurrentLabel(path: string = applicationsFinderPath): string {
  return applicationsFolderPathLabel(path) || tr("applications");
}


export function getSystemFolderPathDefinition(path: string = systemFinderPath): SystemFolderPathDefinition | null {
  return systemFolderPathDefinitions.get(path) || null;
}

export function systemFolderPathLabel(path: string): string {
  const definition = systemFolderPathDefinitions.get(path);
  if (!definition) return "";
  return "labelKey" in definition ? tr(definition.labelKey) : definition.label;
}

export function systemFolderPathTrail(path: string = systemFinderPath): { path: string; label: string }[] {
  const trail: { path: string; label: string }[] = [];
  const seen = new Set<string>();
  let current: string | undefined = path;
  while (current && systemFolderPathDefinitions.has(current) && !seen.has(current)) {
    seen.add(current);
    trail.unshift({ path: current, label: systemFolderPathLabel(current) });
    current = systemFolderPathDefinitions.get(current)?.parentPath;
  }
  return trail;
}

export function systemFolderCurrentLabel(path: string = systemFinderPath): string {
  return systemFolderPathLabel(path) || tr("system_folder");
}

export function systemFolderLocationPath(path: string = systemFinderPath): string {
  return ["System Folder", ...systemFolderPathTrail(path).map((entry) => entry.label)].join("/");
}

// One entry point for every System Folder directory change, so the contents,
// the window title, and the shared path bar can never disagree about where the
// user is.

export function getSystemPromptFinderItems() {
  const definition = getSystemFolderPathDefinition();
  if (!definition) return getSystemFolderItems();
  const location = systemFolderLocationPath();

  if (definition.folders) {
    return withStaticFinderMetadata(definition.folders.map((folder) => ({
      name: folder.name,
      iconId: "folder",
      icon: "folder-icon",
      action: `open-system-folder-path:${folder.path}`,
      kind: tr("folder_kind"),
    })), location);
  }

  return withStaticFinderMetadata(
    (window.AISystem6PromptFiles || [])
      .filter((prompt) => prompt.category === definition.promptCategory)
      .map((prompt) => ({
        name: window.AISystem6PromptFilesRuntime?.promptDisplayName?.(prompt, currentLanguage) || prompt.name,
        iconId: "document",
        icon: "doc-icon",
        action: `open-system-prompt-file:${prompt.id}`,
        kind: prompt.editable === "project"
          ? tr("system_component")
          : (currentLanguage === "zh" ? "系统只读" : "System read-only"),
      })),
    location
  );
}

// The 说明 folder's documents: one label key, one opener command, one glyph.
// They are data because they are the same row four times — and because the
// folder is re-rendered from this list, so the demonstration-disk page appears
// by being here rather than by a second copy in index.html's first markup.
export const helpFolderDocuments = [
  ["read_me", "open-read-me", "document"],
  ["flow_readme", "open-flow-readme", "document"],
  ["memory_readme", "open-memory-readme", "document"],
  ["shared_readme", "open-demo-disks-readme", "projectDisk"],
];

export function getHelpFolderItems() {
  return withStaticFinderMetadata([
    ...helpFolderDocuments.map(([labelKey, action, iconId]) => ({ name: tr(String(labelKey || "")), iconId, icon: "doc-icon", action, kind: tr("system_component") })),
    { name: tr("concepts_docmap"), iconId: "docMap", icon: "doc-icon", action: "open-system-concepts-docmap", kind: tr("system_component") },
    { name: tr("concepts_clio_stage"), iconId: "clioStage", icon: "doc-icon", action: "open-system-concepts-clio-stage", kind: tr("system_component") },
  ], tr("help_folder"));
}

export function getApplicationsItems() {
  const location = applicationsFolderLocationPath();
  // Get More draws itself (app/features/get-more.js): it is a view of this
  // window, not a folder of application rows.
  if (applicationsFinderPath === "getMore") return [];
  if (applicationsFinderPath === "create") {
    return withStaticFinderMetadata([
      ...window.AISystem6Admissions?.applicationItems?.("create"),
    ], location);
  }
  if (applicationsFinderPath === "afterHours") {
    return withStaticFinderMetadata([
      ...window.AISystem6Admissions?.applicationItems?.("extras"),
      { name: tr("rebuild_article"), iconId: "rebuildArticle", icon: "tools-icon", action: "open-rebuild-flow", type: "application", kind: tr("application"), workspaceCapability: workspaceCapabilityStudio },
      { name: tr("guide_play_demo"), iconId: "writingDemo", icon: "teachtext-icon", action: "play-writing-demo", type: "application", kind: tr("application"), workspaceCapability: workspaceCapabilityStudio },
      { name: tr("guide_play_teaser_demo"), iconId: "writingDemo", icon: "teachtext-icon", action: "play-teaser-demo", type: "application", kind: tr("application") },
      ...window.AISystem6Admissions?.applicationItems?.("games"),
      // The two small games that used to sit in the Apple menu.
      { name: tr("puzzle"), iconId: window.AISystem6Admissions?.windowRecord?.("puzzle")?.appIcon, icon: "tools-icon", action: "open-puzzle", type: "application", kind: tr("application") },
      { name: tr("memory_cards"), iconId: window.AISystem6Admissions?.windowRecord?.("memoryCards")?.appIcon, icon: "tools-icon", action: "open-memory-cards", type: "application", kind: tr("application") },
    ], location);
  }
  // Root: the seven writing-route apps. Alias, Clipping,
  // Stationery Pad, Finder Label and Droplet stay file/menu/drop behaviors and
  // are not listed as top-level applications.
  return withStaticFinderMetadata([
    ...window.AISystem6Admissions?.applicationItems?.("root"),
    { name: tr("writing_studio"), iconId: "writingStudio", icon: "writing-studio-icon", action: "open-writing-studio", type: "application", kind: tr("application"), workspaceProfiles: [workspaceProfileDesktop] },
    { name: tr("assistant_label"), iconId: "assistant", icon: "app-icon", action: "open-assistant", type: "application", kind: tr("application") },
    { name: tr("reader_label"), iconId: "reader", icon: "reader-desk-icon", action: "open-reader", type: "application", kind: tr("application") },
    { name: tr("teachtext_label"), iconId: "teachText", icon: "teachtext-icon", action: "open-teachtext", type: "application", kind: tr("application") },
    { name: tr("scrapbook_label"), iconId: "scrapbook", icon: "folder-icon", action: "open-scrapbook", type: "application", kind: tr("application") },
    { name: tr("docmap_label"), iconId: "docMap", icon: "folder-icon", action: "open-docmap", type: "application", kind: tr("application") },
    { name: tr("applications_create"), iconId: "folder", icon: "folder-icon", action: "open-applications-folder-path:create", type: "folder", kind: tr("folder_kind") },
    { name: tr("applications_after_hours"), iconId: "folder", icon: "folder-icon", action: "open-applications-folder-path:afterHours", type: "folder", kind: tr("folder_kind") },
    // Get More is a view of Applications, not a new window or a new object.
    { name: tr("applications_get_more"), iconId: "applications", icon: "applications-icon", action: "open-applications-folder-path:getMore", type: "folder", kind: tr("folder_kind") },
  ], location);
}

export function getStartupDiskItems() {
  const fileFloppyMounted = typeof getMountedTextDiskChunks === "function"
    && getMountedTextDiskChunks().length > 0;
  return withStaticFinderMetadata([
    { name: tr("system_folder"), iconId: "systemFolder", icon: "system-icon", action: "open-finder", kind: tr("folder_kind") },
    { name: tr("help_folder"), iconId: "helpFolder", icon: "folder-icon", action: "open-help-folder", kind: tr("folder_kind") },
    { name: tr("applications"), iconId: "applications", icon: "applications-icon", action: "open-applications", kind: tr("folder_kind") },
    { name: tr("project_disk"), iconId: "projectDisk", icon: "project-disk-icon", action: "open-project-disks", type: "volume", kind: tr("project_disk"), virtual: false },
    // The disks that ship with the application, in the place a person looks
    // first. They are not a volume — nothing is mounted until one is opened and
    // becomes an ordinary project — so the row carries no type, only the
    // project-disk family's art and the same command the File menu row uses.
    { name: tr("demo_disks_title"), iconId: "projectDisk", icon: "project-disk-icon", action: "open-demo-disks" },
    { name: tr("project_cd"), iconId: "projectDisc", icon: "hard-disk-icon", action: "open-project-cd", type: "volume", kind: tr("project_cd"), virtual: false, workspaceCapability: workspaceCapabilityStudio },
    {
      name: tr("mounted_text_disk"),
      iconId: "fileFloppy",
      icon: "text-disk-icon",
      action: "open-text-disk",
      type: "volume",
      kind: tr("mounted_text_disk"),
      virtual: !fileFloppyMounted,
      workspaceCapability: workspaceCapabilityStudio,
    },
    { name: tr("trash"), iconId: "trash", icon: "trash-icon", action: "open-trash", kind: tr("folder_kind") },
  ], tr("startup_disk"));
}

export function getStaticFinderItems(winName: string) {
  if (winName === "helpFolder") return filterWorkspaceItems(getHelpFolderItems());
  if (winName === "applications") return filterWorkspaceItems(getApplicationsItems());
  if (winName === "disk") return filterWorkspaceItems(getStartupDiskItems());
  if (winName === "projectDisks") return filterWorkspaceItems(window.AISystem6DemonstrationDiskItems?.() || []);
  return filterWorkspaceItems(getSystemPromptFinderItems());
}






export function isStartupApplicationItem(item: { type?: unknown; [field: string]: unknown } | null | undefined): boolean {
  return item?.type === "application";
}

export function getApplicationItemByAction(action: string | undefined) {
  if (!action) return null;
  return getApplicationsItems().find((item) => item.action === action && isStartupApplicationItem(item)) || null;
}

export function getSelectedDesktopApplicationItem() {
  const action = selectedDesktopIconEl?.dataset.action;
  return getApplicationItemByAction(action);
}

export function setStartupSelectedApplication(item: { type?: unknown; action?: unknown; name?: unknown; [field: string]: unknown } | null | undefined): void {
  if (!item || !isStartupApplicationItem(item)) return;
  startupSelectedApplicationAction = String(item.action);
  startupSelectedApplicationName = String(item.name);
  syncStartupSelectedItemsLabel();
}

export function selectDesktopIcon(icon: HTMLElement | null | undefined): void {
  if (!icon) return;
  if (selectedDesktopIconEl && selectedDesktopIconEl !== icon) {
    selectedDesktopIconEl.classList.remove("is-selected");
  }
  selectedDesktopIconEl = icon;
  selectedDesktopIconEl.classList.add("is-selected");
  selectedDesktopIconEl.focus({ preventScroll: true });
}

export function openDesktopIcon(icon: HTMLElement | null | undefined): void {
  if (!icon || (icon as HTMLButtonElement).disabled || icon.classList.contains("is-disabled")) return;
  selectDesktopIcon(icon);
  if (icon.dataset.open) {
    window.AISystem6WindowManager.openWindow(icon.dataset.open);
    return;
  }
  if (icon.dataset.action) {
    window.AISystem6Actions.handleAction(icon.dataset.action);
  }
}

export function finderMarqueeContext(event: PointerEvent): FinderMarqueeContext | null {
  // A finger drag means scroll, not select: the marquee calls preventDefault on
  // pointerdown, which on a phone freezes the pane you were trying to scroll.
  // Mouse and pen keep the rubber band.
  if (event.pointerType === "touch") return null;
  const target = event.target;
  if (!(target instanceof Element)) return null;
  if (event.button || target.closest("button,input,textarea,select,label,a,summary,.title-bar,.menu-bar,.resize-handle,.grow-box")) return null;
  const pane = target.closest(".window-pane");
  if (pane?.querySelector(".finder-item")) return {
    win: pane.closest<HTMLElement>(".window")?.dataset.window || "",
    items: [...pane.querySelectorAll<HTMLElement>(".finder-item")].filter((item) => item.offsetParent),
  };
  if (target.closest(".window")) return null;
  return target.closest(".desktop")
    ? { win: "desktop", items: [...document.querySelectorAll<HTMLElement>(".icon-column .desktop-icon:not(.is-hidden)")].filter((item) => item.offsetParent) }
    : null;
}

export function commitFinderMarqueeSelection(context: FinderMarqueeContext, hits: HTMLElement[]): void {
  context.items.forEach((item) => item.classList.remove("is-selected"));
  const primary = hits[0] || null;
  if (context.win === "desktop") {
    hits.forEach((item) => item.classList.add("is-selected"));
    selectedDesktopIconEl = primary;
    updateMenuState();
    return;
  }
  if (!primary) {
    selectedStaticFinderWindowName = selectedStaticFinderAction = "";
    if (context.win === "projectDisk" || context.win === "documents") {
      selectedProjectRootItemId = selectedChatFileId = selectedDocumentFolderId = null;
      selectedDocumentItemKeys.clear();
      selectedDocumentAnchorKey = "";
    }
    if (context.win === "projectCd") {
      selectedProjectCdItemId = null;
      selectedProjectCdItemIds.clear();
    }
    if (context.win === "textDisk") {
      selectedMountedFile = null;
      selectedMountedFileNames.clear();
    }
    updateMenuState();
    return;
  }
  const data = primary.dataset;
  if (context.win === "projectCd" && data.projectCdItemId) {
    selectedProjectCdItemIds.clear();
    hits.forEach((item) => {
      if (item.dataset.projectCdItemId) selectedProjectCdItemIds.add(item.dataset.projectCdItemId);
    });
    selectedProjectCdItemId = data.projectCdItemId;
  } else if ((context.win === "projectDisk" || context.win === "documents") && data.documentItemId) {
    selectedProjectRootItemId = null;
    selectedDocumentItemKeys.clear();
    hits.forEach((item) => {
      if (item.dataset.documentItemType && item.dataset.documentItemId) {
        selectedDocumentItemKeys.add(documentSelectionKey(item.dataset.documentItemType, item.dataset.documentItemId));
      }
    });
    selectedDocumentAnchorKey = data.documentItemType && data.documentItemId
      ? documentSelectionKey(data.documentItemType, data.documentItemId)
      : "";
    if (data.documentItemType === "folder") {
      selectedDocumentFolderId = data.documentItemId;
      selectedChatFileId = null;
    } else {
      selectedChatFileId = data.documentItemId;
      selectedDocumentFolderId = null;
    }
  } else if (context.win === "textDisk" && data.mountedFile) {
    selectedMountedFileNames.clear();
    hits.forEach((item) => {
      if (item.dataset.mountedFile) selectedMountedFileNames.add(item.dataset.mountedFile);
    });
    selectedMountedFile = data.mountedFile;
  } else if (data.projectRootId) {
    selectedProjectRootItemId = data.projectRootId;
    selectedChatFileId = selectedDocumentFolderId = null;
  } else if (data.documentItemId) {
    selectedProjectRootItemId = null;
    if (data.documentItemType === "folder") {
      selectedDocumentFolderId = data.documentItemId;
      selectedChatFileId = null;
    } else {
      selectedChatFileId = data.documentItemId;
      selectedDocumentFolderId = null;
    }
  } else if (data.mountedFile) {
    selectedMountedFile = data.mountedFile;
  } else {
    selectedStaticFinderWindowName = context.win;
    selectedStaticFinderAction = data.staticFinderAction || data.action || "";
  }
  hits.forEach((item) => item.classList.add("is-selected"));
  updateMenuState();
}

export function startFinderMarquee(event: PointerEvent): void {
  const context = finderMarqueeContext(event);
  if (!context?.items.length) return;
  event.preventDefault();
  const box = document.createElement("div");
  box.className = "finder-marquee";
  box.hidden = true;
  document.body.append(box);
  const startX = event.clientX;
  const startY = event.clientY;
  let hits: HTMLElement[] = [];
  const move = (moveEvent: PointerEvent) => {
    const x = moveEvent.clientX;
    const y = moveEvent.clientY;
    const left = Math.min(startX, x);
    const top = Math.min(startY, y);
    const right = Math.max(startX, x);
    const bottom = Math.max(startY, y);
    box.hidden = Math.abs(x - startX) + Math.abs(y - startY) <= 4;
    Object.assign(box.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
    hits = box.hidden ? [] : context.items.filter((item) => {
      const rect = item.getBoundingClientRect();
      return left <= rect.right && right >= rect.left && top <= rect.bottom && bottom >= rect.top;
    });
    context.items.forEach((item) => item.classList.toggle("is-selected", hits.includes(item)));
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    box.remove();
    commitFinderMarqueeSelection(context, hits);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up, { once: true });
}





// A row that silently loses its icon is a bug the person sees and we do not:
// the Finder rebuilds these rows from data on every open, view change and
// language flip, and a state toggle that writes the wrong element takes the
// artwork with it. The two Play/Stop rows in Applications → Extras did exactly
// that, and the browser suite that used to sweep this could not see it either —
// it had no spec for those rows. The render itself can, in microseconds, and it
// names the row rather than leaving a screenshot to be interpreted.

// Rows in the Applications folder are rebuilt from data, so a demo that is
// still running has to paint its Stop state — and its pause glyph — onto the
// fresh markup. The demo module is lazy, so this stays a guarded no-op until
// someone actually plays it.

export function toggleViewMode(winName: string, mode: string): void {
  windowViewModes[winName] = normalizeFinderViewMode(mode);

  const win = window.AISystem6WindowManager.getWindow(winName === "projects" ? "projects" : winName);
  updateFinderViewButtons(win, windowViewModes[winName]);

  if (winName === "documents") renderDocuments();
  else if (winName === "projects") renderProjectDisks();
  else if (winName === "imageManager") renderTeachTextImageAttachments();
  else if (finderContainerWindowNames.includes(winName)) renderStaticFinderWindow(winName);
  saveFinderWindowState(winName);
  updateMenuState();
}

export function writingToolsAreViewTarget() {
  const active = (document.querySelector(".window.is-active:not(.is-hidden)") as HTMLElement | null);
  if (viewWindowNames.includes(String(active?.dataset.window || ""))) return false;
  const panel = document.querySelector(".writing-spine-panel");
  return !!panel && !panel.classList.contains("is-hidden");
}

export function applyWritingToolsViewMode() {
  const panel = document.querySelector(".writing-spine-panel");
  if (!panel) return;
  panel.classList.toggle("is-small-icons", writingToolsViewMode === "small-icon");
  panel.classList.toggle("is-icon-view", writingToolsViewMode !== "small-icon");
}

export function applyDesktopViewMode(mode: string): void {
  const desktop = document.querySelector(".desktop");
  if (!desktop) return;
  const small = normalizeFinderViewMode(mode) === "small-icon";
  desktop.classList.toggle("is-small-icons", small);
  desktop.classList.toggle("is-icon-view", !small);
}

export function setActiveViewMode(mode: string): void {
  const active = (document.querySelector(".window.is-active:not(.is-hidden)") as HTMLElement | null);
  let targetName = viewWindowNames.includes(String(active?.dataset.window || "")) ? active?.dataset.window : null;

  if (!targetName && writingToolsAreViewTarget()) {
    const normalized = normalizeFinderViewMode(mode);
    if (!["small-icon", "icon"].includes(normalized)) {
      setStatus(tr("fixed_order_view"));
      updateMenuState();
      return;
    }
    writingToolsViewMode = normalized;
    applyWritingToolsViewMode();
    window.AISystem6WorkingSession.scheduleWorkingSessionSave();
    updateMenuState();
    setStatus(tr("view_mode_active", tr(getFinderViewModeLabelKey(normalized))));
    return;
  }

  if (!targetName) {
    const visible = viewWindowNames
      .map((name) => window.AISystem6WindowManager.getWindow(name))
      .find((win) => win && !win.classList.contains("is-hidden"));
    targetName = visible?.dataset.window || "finder";
  }

  if (window.AISystem6WindowManager.getWindow(targetName)?.classList.contains("is-hidden")) {
    window.AISystem6WindowManager.openWindow(targetName);
  }

  if (finderContainerWindowNames.includes(targetName)) {
    finderContainerWindowNames.forEach((name) => toggleViewMode(name, mode));
    // On the desktop profile the icons on the desk ARE the Finder surface;
    // the View menu must resize them too, not only the finder windows.
    if (targetName === "finder") {
      applyDesktopViewMode(mode);
    }
    setStatus(tr("view_mode_active", tr(getFinderViewModeLabelKey(mode))));
    return;
  }

  toggleViewMode(targetName, mode);
  setStatus(tr("view_mode_active", tr(getFinderViewModeLabelKey(mode))));
}

export const attachedClipIds = new Set();
export const ragChunks: RagChunk[] = [];
export const mountedTextDisk: { files: string[]; fileBodies: Record<string,string>; fileDiagnostics: Record<string,unknown>; fileSources: Record<string,MountedFileSource>; chunks: number; projectId: string|null; } = {
  files: [],
  fileBodies: {},
  fileDiagnostics: {},
  fileSources: {},
  chunks: 0,
  projectId: null,
}
export let fileDiskImportController: AbortController | null = null;
export const projects: ProjectRecord[] = [];
export const projectReferences: ProjectReference[] = [];
export const scraps: ScrapRecord[] = [];
export const imageAttachments: DeskRecord[] = [];
export let lastRetrievedContextItems: DeskRecord[] = [];
export let lastContextBudget: Record<string, unknown> | null = null;
export const excludedContextKeys = new Set<string>();
export const trashItems: TrashEntry[] = [];
export const chatFolders: DocumentFolder[] = [];
export const chatFiles: DocumentFile[] = [];
export const temporaryVideoDocMaps = new Map();
/** Searcher's web results (features/findpath.ts renders them; open-selected-in-reader reads the url). */
export const findPathResults: Array<{ url?: string; title?: string; [field: string]: unknown }> = [];
export const findFileResults: DeskRecord[] = [];
export const projectCdItems: ProjectCdItem[] = [];
export const importCandidates: DeskRecord[] = [];
export let selectedImportFiles: File[] = [];
export let previewedProjectBackup: BackupBundle | null = null;
export let selectedProjectBackupFile: File | null = null;
export const importableFileAccept = ".txt,.text,.srt,.rtf,.md,.mdx,.markdown,.mdown,.mkd,.mkdn,.csv,.tsv,.json,.js,.ts,.htm,.html,.xhtml,.webarchive,.mht,.mhtml,.css,.xml,.log,.pdf,.docx,.doc,.pages,.numbers,.key,.epub,.pptx,.xlsx,.odt,.ods,.odp,.ipynb,.zip,.gz,.eml,.mbox,.svg,.bmp,.jpg,.jpeg,.png,.webp,.heic,.heif,.gif,.tif,.tiff,.aac,.aif,.aiff,.amr,.caf,.flac,.m4a,.mp3,.oga,.ogg,.opus,.wav,.webm,audio/*";
export let lastAssistantText = "";
export let lastSourceAnswer = "";
export let selectedScrapId: string|null = null;
export const selectedScrapIds = new Set();
export let selectedFolderId: string | null | undefined = "all";
export let selectedChatFileId: string|null = null;
export let selectedDocumentFolderId: string|null = null;
export const selectedDocumentItemKeys: Set<string> = new Set();
export let selectedDocumentAnchorKey = "";
export let selectedMountedFile: string|null = null;
export const selectedMountedFileNames = new Set();
export let selectedFindPathIndex: number|null = null;
export let selectedFindFileIndex: number|null = null;
export let selectedProjectCdItemId: string | null | undefined = null;
export const selectedProjectCdItemIds = new Set();
export let activeProjectId: string|null = null;
export let selectedProjectId: string|null = null;
export let selectedProjectRootItemId: string|null = null;
export let startupProjectId: string|null = null;
// Whether the writer chose that Startup Project Hard Disk or the desk adopted
// it for itself. The switch above the Finder marks either one the same way, but
// only a chosen pin outranks the project the writer was last working in.
export let startupProjectPinned = false;
// Unified spec W06 (product decision, spec §1.1): a NEW desk runs as
// MultiFinder. A user's explicitly saved environment (working-session
// runtimeEnvironment, including a chosen "finder") always wins over this
// default — the restore path reads it before anything consults these
// initial values.
// A fresh desk starts System 6 the way it shipped: one Finder. Only System 6
// offers the choice; System 7 onward is always MultiFinder (multi-finder.js).
export let startupEnvironment = "finder";
export let startupOpenMode = "cliotalk";
export let startupSelectedApplicationAction = "open-assistant";
export let startupSelectedApplicationName = "";
export let startupOpenedWindowNames: string[] = [];
export let runtimeEnvironment = "multifinder";
export let sideAskEnabled = false;
export let sideAskAnchorAppId = "teachText";
export let sideAskAnchorOwnerAppId = "teachText";
export let selectedDesktopIconEl: HTMLElement | null = null;
export let selectedStaticFinderWindowName = "";
export let selectedStaticFinderAction = "";
export let selectedProjectReferenceId: string|null = null;
export let isPreparingProjectDisk = false;
export let isProjectMounted = true;
export let activeTextFileId: string|null = null;
export let teachTextFileLabel = "";
export let teachTextWorkflowState = "";
export let teachTextDocumentRole = "manuscript";
export let saveDialogMode = "chat";
export let pendingTeachTextSaveOptions: Record<string, unknown> | null = null;
export let lastClipScrapId: string | null = null;
export let showingScrapTranslation = false;
export let scrapTranslationViewMode = "original";
export let selectedScrapStack = "all";
export let topZ = 10;
export let cascadeOffset = 0;
export let waitTimer: ReturnType<typeof setTimeout> | null = null;
// The app follows the host system language: a Chinese system defaults to
// Simplified Chinese, any other system defaults to English (international
// first-run). Saved settings override this later; the Apple menu can switch.
// A short handle on the File Floppy namespace (floppy budget).
export const fd = window.AISystem6Floppy;
// A local handle on the desk-state save (floppy budget).
export const saveApp = window.AISystem6DeskState.saveDeskState;
export var currentLanguage = String(navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en";
export let writerMode = false;
export let activeAbortController: AbortController|null = null;
export let lastUserText = "";
export let claimCitationContextItems: DeskRecord[] = [];
export let currentReaderPage: ReaderPage | null = null;
export let currentReaderClipCount = 0;
// `guideSeen` remains a one-release read-only migration source. New builds
// persist only the Clio-first completion flag below.
export let guideSeen = false;
export let clioOnboardingCompleted = false;
// About's "Show this window at startup": show is null until the writer (or a
// finished door) decides; shows counts startup appearances before that.
export let aboutStartup: { show: boolean|null; shows: number;[field: string]: unknown; } = { show: null, shows: 0 };
export let clioProviderPreference = "auto";
export let multiFinderSwitcherHintSeen = false;
export let writingBellMode: "work" | "break" = "work";
export let writingBellDurations: { work: number; break: number } = { work: 25 * 60, break: 5 * 60 };
export let writingBellRemaining: number = writingBellDurations.work;
export let writingBellRunning = false;
export let writingBellEndsAt = 0;
export let writingBellTimer: ReturnType<typeof setInterval> | null = null;
export let puzzleTiles: number[] = [];
export let puzzleMoves = 0;
export let pageSetupSettings = { paper: "a4", orientation: "portrait", density: "manuscript" };
export let saveDeskStatePromise: Promise<unknown> = Promise.resolve();
export let settingsSaveTimer: ReturnType<typeof setTimeout>|null = null;
export let teachTextTabSaveTimer: ReturnType<typeof setTimeout> | null = null;
export let lastModelMetrics: Record<string,unknown>|null = null;
export let activeChatModelIdentifier = "";
export let lastMigrationNote = "";
export let modelCatalog: LocalModelChoice[] = [];
export let embeddingModelCatalog: LocalModelChoice[] = [];
export let contextMaxByModel: Record<string,{ max: number; source?: string; }> = {};
export let contextLengthByModel: Record<string,unknown> = {};
export let contextLengthUserOverrides: Record<string,unknown> = {};
export let localLmStudioConnectionEnabled = false;
export let localModelState = {
  server: false,
  models: false,
  selected: false,
  loaded: false,
  ready: false,
  running: false,
  task: "",
  next: "model_next_start_lm",
}

export let cloudConfig: DeskCloudConfig | null = null;
export let cloudRuntimeApiKey = "";
export let publicSharedCloudAvailable = false;
// True for exactly one boot: the boot that finds a key an older build wrote
// into browser storage. The caller consumes it once to decide whether the
// owner's "never silently discard a working key" rule needs a notice this
// time, then it resets — later boots read a clean, keyless record and have
// nothing left to report.
export let cloudLegacyKeyMigrated = false;
export let tinyShellLegacyKeyPending = "";
export const CLOUD_STORAGE_KEY = "ai-system6-cloud-config";
export const CLOUD_SESSION_KEY = "ai-system6-cloud-api-key";

export function isPublicCloudCredentialMode() {
  return document.documentElement.dataset.deploymentProfile === "public";
}

// Claude / Codex subscription CLIs sign in on their own, on this Mac only
// (docs/SUBSCRIPTION-CLI.md); they need no key and never appear publicly.
export function isSubscriptionCloudProvider(provider: unknown = cloudConfig?.provider): boolean {
  return provider === "claude-subscription" || provider === "codex-subscription";
}

// Anthropic's key goes into this Mac's Keychain from a terminal
// (`node tooling/anthropic-key.mjs`); the server finds it there, so the page never
// holds the key or an id for it, and the provider never appears publicly.
export function isKeychainCloudProvider(provider: unknown = cloudConfig?.provider): boolean {
  return provider === "anthropic";
}

export function cloudCredentialReady(config: CloudCredentialConfig | null | undefined = cloudConfig): boolean {
  if (isSubscriptionCloudProvider(config?.provider) || isKeychainCloudProvider(config?.provider)) return !isPublicCloudCredentialMode();
  return !!(config?.credentialMode === "shared-remote" || config?.credentialId || cloudRuntimeApiKey || (
    isPublicCloudCredentialMode()
    && publicSharedCloudAvailable
    && config?.provider
  ));
}

export function cloudCredentialMode(config: CloudCredentialConfig | null | undefined = cloudConfig) {
  if (isSubscriptionCloudProvider(config?.provider)) return "subscription";
  if (isKeychainCloudProvider(config?.provider)) return "keychain";
  if (config?.credentialMode === "shared-remote") return "shared-remote";
  if (isPublicCloudCredentialMode()) {
    if (cloudRuntimeApiKey) return "byok";
    if (publicSharedCloudAvailable && config?.provider) return "shared";
  }
  return config?.credentialId ? "stored" : "none";
}

export function setPublicSharedCloudAvailable(value: unknown = false): void {
  publicSharedCloudAvailable = value === true;
  if (!publicSharedCloudAvailable && cloudConfig?.credentialMode === "shared") {
    cloudConfig.active = false;
  }
  if (typeof window.syncCloudCredentialUi === "function") window.syncCloudCredentialUi();
  if (typeof applyCloudActiveState === "function") applyCloudActiveState();
}

window.addEventListener?.("ai-system6:capabilities", (event) => {
  const capabilities = (event as CustomEvent<{ features?: { cloud_shared?: unknown } } | null | undefined>).detail;
  setPublicSharedCloudAvailable(capabilities?.features?.cloud_shared === true);
});

export function setCloudRuntimeApiKey(value: unknown = ""): void {
  cloudRuntimeApiKey = String(value || "").trim();
}

export function cloudCredentialTransportFields(style: string = "model") {
  if (cloudConfig?.credentialId && !isPublicCloudCredentialMode()) {
    return style === "status"
      ? { credential_id: cloudConfig.credentialId }
      : { _cloud_credential_id: cloudConfig.credentialId };
  }
  if (!cloudRuntimeApiKey) return {};
  return style === "status"
    ? { api_key: cloudRuntimeApiKey }
    : { _cloud_api_key: cloudRuntimeApiKey };
}

export function loadCloudConfig() {
  let persistedConfig: PersistedCloudConfig | null = null;
  let legacyApiKey = "";

  try {
    const raw = localStorage.getItem(CLOUD_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        persistedConfig = { ...parsed };
        legacyApiKey = typeof persistedConfig.apiKey === "string"
          ? persistedConfig.apiKey.trim()
          : "";
        if (window.tiny?.api && legacyApiKey) tinyShellLegacyKeyPending = legacyApiKey;
        delete persistedConfig.apiKey;
      }
    }
  } catch {
    persistedConfig = null;
  }

  let sessionApiKey = "";
  try {
    sessionApiKey = (sessionStorage.getItem(CLOUD_SESSION_KEY) || "").trim();
    if (!window.tiny?.api) sessionStorage.removeItem(CLOUD_SESSION_KEY);
    else if (sessionApiKey) tinyShellLegacyKeyPending = sessionApiKey;
  } catch {
    sessionApiKey = "";
  }

  setCloudRuntimeApiKey(sessionApiKey || legacyApiKey);
  cloudLegacyKeyMigrated = !!(sessionApiKey || legacyApiKey);
  if (!persistedConfig && cloudRuntimeApiKey) persistedConfig = {};
  if (
    persistedConfig
    && persistedConfig.active
    && !cloudCredentialReady(persistedConfig)
    && persistedConfig.credentialMode !== "shared"
  ) {
    persistedConfig.active = false;
  }

  // Native migration requires user confirmation and a verified Keychain write.
  if (window.tiny?.api && tinyShellLegacyKeyPending) {
    cloudConfig = persistedConfig;
    return cloudConfig;
  }

  // Remove credentials written by older builds. Only a local-service
  // credential ID and non-secret provider preferences remain in browser state.
  try {
    if (persistedConfig && Object.keys(persistedConfig).length) {
      const safeConfig = { ...persistedConfig };
      delete safeConfig.apiKey;
      localStorage.setItem(CLOUD_STORAGE_KEY, JSON.stringify(safeConfig));
    } else {
      localStorage.removeItem(CLOUD_STORAGE_KEY);
    }
  } catch {
    try { localStorage.removeItem(CLOUD_STORAGE_KEY); } catch {}
  }

  cloudConfig = persistedConfig;
  return cloudConfig;
}

// The Control Panel calls this once, right after loadCloudConfig(), to learn
// whether this boot just migrated a key out of browser storage. Reading it
// clears it, so a later call in the same tab reports nothing to migrate.
export function consumeCloudLegacyKeyMigration() {
  const migrated = cloudLegacyKeyMigrated;
  cloudLegacyKeyMigrated = false;
  return migrated;
}

export function saveCloudConfig() {
  // Keep original persisted key/config until native migration succeeds.
  if (window.tiny?.api && tinyShellLegacyKeyPending) return;
  try {
    if (cloudConfig) {
      const persistedConfig = { ...cloudConfig };
      delete persistedConfig.apiKey;
      if (Object.keys(persistedConfig).length) {
        localStorage.setItem(CLOUD_STORAGE_KEY, JSON.stringify(persistedConfig));
      } else {
        localStorage.removeItem(CLOUD_STORAGE_KEY);
      }
    } else {
      localStorage.removeItem(CLOUD_STORAGE_KEY);
    }
  } catch {
    // Runtime cloud use can continue even when browser persistence is blocked.
  }

  try { sessionStorage.removeItem(CLOUD_SESSION_KEY); } catch {}
}

export function getLocalModelRequestName() {
  if (typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active && cloudConfig.model) {
    return cloudConfig.model;
  }

  return activeChatModelIdentifier || modelInput.value.trim() || "local-model";
}

export function getLocalModelDisplayName() {
  if (typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active && cloudConfig.model) {
    return cloudConfig.model;
  }

  // The built-in local module's label is a model-name string (core/device-model-client.ts).
  return (window.AISystem6BuiltInLocal?.label as string | undefined) || modelInput.value.trim() || tr("local_lm_studio");
}

export let dictationIntentDestination = "assistant";
export let dictationInputTarget: HTMLElement|null = null;
export let lastEditableRange: Range | null = null;
export let teachTextPreviewState: { scrollTop: number; selectionStart: number; selectionEnd: number; editorScrollTop?: number } = {
  scrollTop: 0,
  selectionStart: 0,
  selectionEnd: 0,
}
export let teachTextLastExportKind = "";
export let teachTextLastExportAt = "";
export let teachTextLastExportSnapshot = "";
export let reviewDeskDirty = false;
export let reviewDeskScrollSyncing = false;
export const activeLongTasks: Set<string> = new Set();
// A slip holds the words and where the writer was: { text, from }.
export let notePadPages = [{ text: "", from: null }];
export let notePadPageIndex = 0;
export let notePadDestination = "teachtext";
// Cross-project next actions for the To Do 待办 accessory:
// { id, text, done, doneAt, createdAt, projectId, projectName }.
export let todoDaItems: { id?: string; text?: string; done?: boolean; doneAt?: string|null; createdAt?: string; projectId?: string; projectName?: string; }[] = [];
export let clipboardText = "";
export let clipboardSource = "";
export let clipboardUpdatedAt = "";
export let clipboardTranslationText = "";
export let clipboardTranslationSourceText = "";
export let clipboardTranslationLanguage = "";
export let clipboardTranslationCreatedAt = "";
export let clipboardTranslationModel = "";
// The Translation Pad's own transient state lives in the pad now
// (apps/desktop/app/windows/windows/translation-pad/window.ts, in the lazy
// islands bundle), beside the behaviour that owns it, so the component can run
// under another host — the development preview — without the desk's globals.
// The pad is a lazy window and every reader runs after it loads, which is the
// same arrangement dictation already uses.
export let currentDocMap: DocMap | null = null;
export let selectedDocMapNodeId: string | null = null;
export let selectedSystemHelpEntryId: string | null = null;
export let selectedSystemHelpGroup = "all";
export let lastTextTarget: HTMLElement | null = null;
export let styleSheetFindings: Array<{ quote?: string; [field: string]: unknown }> = [];
export const translationCache = new Map();
export let styleSheetSourceOffset = 0;
export function projectDisplayName(projectOrName: string | { name?: unknown; [field: string]: unknown } | null | undefined): string {
  const value = typeof projectOrName === "string" ? projectOrName : projectOrName?.name;
  const stored = String(value || "");
  // The first project is named by the app, in whatever language happened to be
  // on screen when the desk first opened. Read it through the current language
  // instead of showing a name the writer never typed. Anything they did type
  // falls straight through.
  if (appAuthoredDefaultProjectNames.includes(stored)) return tr("default_project_name");
  return displayNameRewrites.reduce((name, rule) => name.replace(rule.pattern, rule.replacement), stored);
}

export var translations = window.AISystem6Data?.translations || {};
export let systemDictionaryEntries = window.AISystem6DictionaryData?.systemDictionaryEntries || [];
export let systemDictionaryLoadPromise: Promise<ReturnType<typeof syncSystemDictionaryData>> | null = null;

export function syncSystemDictionaryData() {
  systemDictionaryEntries = window.AISystem6DictionaryData?.systemDictionaryEntries || systemDictionaryEntries || [];
  return systemDictionaryEntries;
}

export async function ensureSystemDictionaryData() {
  if (window.AISystem6DictionaryData?.systemDictionaryEntries) return syncSystemDictionaryData();
  systemDictionaryLoadPromise ||= loadClassicScriptOnce("app/data/system-dictionary.js")
    .then(syncSystemDictionaryData)
    .catch((error: unknown) => {
      systemDictionaryLoadPromise = null;
      throw error;
    });
  return systemDictionaryLoadPromise;
}

export let productHelpRuntimeLoadPromise: Promise<unknown> | null = null;

export async function ensureProductHelpRuntime() {
  if (window.AISystem6ProductContext && window.AISystem6ProductHelpRuntime) return true;
  productHelpRuntimeLoadPromise ||= loadClassicScriptOnce("app/core/product-context.js")
    .then(() => loadClassicScriptOnce("app/core/product-help-runtime.js"))
    .catch((error: unknown) => {
      productHelpRuntimeLoadPromise = null;
      throw error;
    });
  return productHelpRuntimeLoadPromise;
}

export let clioProviderResolverLoadPromise: Promise<unknown> | null = null;

export async function ensureClioProviderResolver() {
  if (window.AISystem6ClioProvider) return true;
  clioProviderResolverLoadPromise ||= loadClassicScriptOnce("app/core/clio-provider-resolver.js")
    .catch((error: unknown) => {
      clioProviderResolverLoadPromise = null;
      throw error;
    });
  return clioProviderResolverLoadPromise;
}

export let modelUserErrorsLoadPromise: Promise<unknown> | null = null;

export async function ensureModelUserErrors() {
  if (window.AISystem6ModelUserErrors) return true;
  modelUserErrorsLoadPromise ||= loadClassicScriptOnce("app/core/model-user-errors.js")
    .catch((error: unknown) => {
      modelUserErrorsLoadPromise = null;
      throw error;
    });
  return modelUserErrorsLoadPromise;
}

export let projectBackupAssemblerLoadPromise: Promise<unknown> | null = null;

// Exporting or restoring a disk needs two lazy pieces: the backup schema
// (validate / attach integrity / verify / remap) and the assembler that walks
// the durable collections. Neither is needed to read, write or save, so both
// travel with the export itself instead of costing every boot their bytes.
export async function ensureProjectBackupAssembler() {
  if (typeof window.AISystem6LazyLoader.ensureProjectDiskBackupModule === "function") await window.AISystem6LazyLoader.ensureProjectDiskBackupModule();
  if (window.AISystem6ProjectBackupAssembler) return true;
  projectBackupAssemblerLoadPromise ||= loadClassicScriptOnce("app/core/project-backup-assembler.js")
    .catch((error: unknown) => {
      projectBackupAssemblerLoadPromise = null;
      throw error;
    });
  return projectBackupAssemblerLoadPromise;
}

export let recoveryStorageLoadPromise: Promise<unknown> | null = null;

export async function ensureRecoveryStorage() {
  if (window.AISystem6RecoveryStorage) return true;
  recoveryStorageLoadPromise ||= ensureProjectBackupAssembler()
    .then(() => loadClassicScriptOnce("app/core/recovery-storage.js"))
    .catch((error: unknown) => {
      recoveryStorageLoadPromise = null;
      throw error;
    });
  return recoveryStorageLoadPromise;
}

export let applicationShellLoadPromise: Promise<unknown> | null = null;

export async function ensureApplicationShell() {
  if (window.AISystem6ApplicationShell) return true;
  applicationShellLoadPromise ||= loadClassicScriptOnce("app/core/application-shell.js")
    .catch((error: unknown) => {
      applicationShellLoadPromise = null;
      throw error;
    });
  return applicationShellLoadPromise;
}

// ---- When the writer's language is actually on the page --------------------
//
// Both translation tables are lazy, so at the moment this bundle evaluates,
// tables[currentLanguage] is an empty object and t() answers with the key it
// was handed. Everything the boot sequence paints is safe: boot fetches the
// table, then calls applyLanguage(). A surface that speaks on its own clock is
// not -- a lazy module that arrives on `load`, a service-worker event -- and a
// dialog reading "shell_update_ready" at the writer is the shape that takes.
//
// This is the one signal such a caller waits on. It answers after the language
// has been CHOSEN as well as loaded, because a saved setting can move it after
// the boot default: resolving on the table alone would trade a raw key for an
// English sentence in front of a Chinese desk.
export let languageIsReady = false;
export let announceLanguageReady = () => {};
export const languageReadyPromise = new Promise<void>((resolve) => { announceLanguageReady = resolve; });

export function whenLanguageReady() {
  return languageIsReady ? Promise.resolve() : languageReadyPromise;
}

export function updateFilePickerSelectionLabel(files: FileList | readonly File[] | null | undefined, labelEl: HTMLElement | null | undefined): void {
  if (!labelEl) return;
  const selectedFiles = Array.from(files || []);
  const emptyKey = labelEl.dataset.filePickerEmpty || "no_files_selected";
  labelEl.textContent = selectedFiles.length === 0
    ? tr(emptyKey)
    : selectedFiles.length === 1
      ? tr("selected_file", selectedFiles[0]?.name)
      : tr("selected_files_count", selectedFiles.length);
  labelEl.title = selectedFiles.map((file) => file.name).join("\n");
}

export function updateFilePickerLabel(input: HTMLInputElement | null | undefined, labelEl: HTMLElement | null | undefined): void {
  if (!input || !labelEl) return;
  updateFilePickerSelectionLabel(input.files, labelEl);
}

export function updateFilePickerLabels() {
  updateFilePickerLabel(filesInput, filesSelectionEl);
  updateFilePickerSelectionLabel(selectedImportFiles, importFilesSelectionEl);
  updateFilePickerSelectionLabel(selectedProjectBackupFile ? [selectedProjectBackupFile] : [], projectBackupSelectionEl);
}

export function openTransientFilePicker({ accept = "", multiple = false, onSelect }: { accept?: string; multiple?: boolean; onSelect?: (files: File[]) => void; } = {}) {
  const input = document.createElement("input");
  input.type = "file";
  input.hidden = true;
  if (accept) input.accept = accept;
  input.multiple = !!multiple;
  input.addEventListener("change", () => {
    const files = Array.from(input.files || []);
    input.remove();
    if (files.length) onSelect?.(files);
  }, { once: true });
  input.addEventListener("cancel", () => input.remove(), { once: true });
  document.body.append(input);
  input.click();
  // The OS file dialog that click() just opened is a native surface with no
  // DOM trace of its own -- a command that reaches this point and stops here
  // (the writer cancels, or picks nothing) otherwise left no sign it ever
  // ran. One shared receipt covers every caller of this picker.
  setStatus(tr("file_picker_opened"), { notify: false });
}

export function syncDocMapDropZoneLabel(message: string = tr("docmap_drop_files")): void {
  if (docMapDropZoneEl) docMapDropZoneEl.dataset.dropLabel = message;
}

export function applyModernFonts(options: { persist?: boolean } = {}): void {
  const useModern = modernFontsInput.checked;
  window.AISystem6Theme?.syncFontStrategy(useModern);
  if (options.persist !== false) saveApp();
}

export function getCurrentTheme() {
  return window.AISystem6Theme?.getCurrentTheme?.() || "classic";
}

// The Appearance the writer chose, which is not always the one on screen: Theme
// Lab, an `?appearance=` deep link and One More Tune's era visits all preview a
// release theme with `persist:false`, and a preview is this session's screen
// only. The desk record stores this one, so the next launch opens the
// Appearance its owner picked.
export function getCommittedTheme() {
  return window.AISystem6Theme?.getCommittedTheme?.() || getCurrentTheme();
}

export function themeHasCapability(capability: string): boolean {
  return window.AISystem6Theme?.hasCapability?.(capability) === true;
}

// Aqua-onward eras animate WindowShade and the Clio panel briefly; Classic
// family stays instant, and so does a reader who asked for less motion.
export function fluidMotion() {
  return themeHasCapability("fluid-motion") && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function syncThemeLabEvidence(theme: unknown): void {
  window.AISystem6ThemeLab?.sync?.(theme);
}

export function applyTheme(themeId: string, options: ApplyThemeOptions = {}) {
  const experimental = options.experimental === true;
  const persist = options.persist !== false;
  const commit = !experimental
    && (options.commit === true || (options.commit !== false && persist));
  const theme = window.AISystem6Theme?.applyTheme(themeId, {
    persist,
    announce: options.announce !== false,
    modernFontPreference: modernFontsInput?.checked === true,
    experimental,
    commit,
    saveDesk: options.saveDesk !== false,
    source: options.source || "application",
  });
  if (theme?.then) return theme.then((ready) => syncAppliedTheme(ready, options));
  return syncAppliedTheme(theme, options);
}

export function syncAppliedTheme(theme: unknown, options: ApplyThemeOptions = {}): string {
  const view: AppliedThemeView | null = isRecord(theme) ? theme : null;
  window.AISystem6NextstepShell?.sync();
  window.AISystem6NextstepMenus?.sync();
  window.AISystem6FinderColumns?.sync();
  const resolvedTheme = String(view?.id || "classic");
  syncThemeLabEvidence(theme);
  if (appearanceThemeInput && appearanceThemeInput.value !== resolvedTheme) {
    appearanceThemeInput.value = resolvedTheme;
    appearanceThemeInput.dispatchEvent(new Event("system-select-sync"));
  }
  const fontStrategy = view?.fontStrategy || "preference";
  if (modernFontsInput) modernFontsInput.disabled = fontStrategy === "theme" || fontStrategy === "modern";
  const liquidOverlayEnabled = view?.overlay === "liquid-glass";
  if (liquidOverlayEnabled) {
    ensureLazySystemModule("app/core/liquid-glass-overlay.js", "AISystem6LiquidGlassOverlayLoaded")
      .then(() => window.AISystem6LiquidGlassOverlay?.setEnabled(true))
      .catch((error: unknown) => console.warn("Liquid Glass overlay unavailable.", error));
  } else {
    window.AISystem6LiquidGlassOverlay?.setEnabled(false);
  }
  if (typeof syncLiquidTintVisibility === "function") syncLiquidTintVisibility();
  if (typeof syncAppearanceColorModeControl === "function") syncAppearanceColorModeControl();
  // Finder icon geometry changes between eras (80 px in Classic, 118 px in
  // Liquid Glass). Refit every currently visible auto-sized Finder window
  // after the new CSS wins, otherwise a live appearance switch can clip the
  // icon labels until the next reload.
  window.requestAnimationFrame(() => {
    document.querySelectorAll<HTMLElement>(".window.is-finder-content-fit:not(.is-hidden)").forEach((win) => {
      if (typeof fitFinderWindowToContents === "function") fitFinderWindowToContents(win);
    });
  });
  // Eras disagree about who owns the menu bar, so an appearance change is also
  // a menu-bar change: the right end becomes an indicator or a menu, and the
  // application verbs move between the Apple menu and the bold application
  // menu. A Theme Lab preview passes syncUi:false to stay cheap, but skipping
  // the rebuild there would show the previous era's menu bar in the one place
  // built for comparing eras. The boot call also passes syncUi:false and runs
  // before there is any bar to rebuild, so the condition is readiness rather
  // than the caller's chrome preference.
  if (typeof renderMultiFinderMenu === "function" && document.body.dataset.appReady === "ready") {
    renderMultiFinderMenu();
  }
  if (options.syncUi !== false) {
    if (typeof updateMenuState === "function") updateMenuState();
    if (typeof refreshStrip === "function") refreshStrip("appearance");
  }
  return resolvedTheme;
}

// Wired straight to the clock checkbox's "change" too, so the Event arrives here.
export function applyMenuClock(options: { persist?: boolean } | Event = {}): void {
  renderSystemClock();
  const persist = options instanceof Event ? undefined : options.persist;
  if (persist !== false) saveApp();
}

// The Finder's own setting: the desk redraws its disks and saves the choice.
export function applyShowUnmountedDisks(options: { persist?: boolean } = {}): void {
  if (typeof renderProjectDiskDesktopIcons === "function") renderProjectDiskDesktopIcons();
  if (typeof setStatus === "function") {
    setStatus(tr(showUnmountedDisksInput?.checked
      ? "unmounted_disks_shown"
      : "unmounted_disks_hidden"));
  }
  if (options.persist !== false) saveApp();
}

// The declarative half of applyLanguage(), scoped to one subtree.
//
// A window that its module builds arrives after boot, so it misses the boot
// sweep and opens with the English text baked into its template. It cannot
// call applyLanguage() to catch up: that function also re-renders Note Pad,
// TeachText, the ask bars, the alarm clock and the cloud panel, and running
// all of it as a side effect of opening an unrelated window moved 9-23% of
// the pixels in four Appearance cells.
//
// The loops below are deliberately a copy rather than an extraction: inside
// applyLanguage() they are interleaved with the Key Caps grid call (now the
// lazy module's renderShortcutGrid), which emits i18n attributes of its own, so
// the sweeps there cannot be reordered into one call without leaving that
// output untranslated.
export function translateWithin(root: unknown): void {
  if (!isQueryRoot(root)) return;
  root.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => {
    const value = tr(el.dataset.i18n ?? "");
    if (el.dataset.shortcut && typeof writeShortcutRowLabel === "function") writeShortcutRowLabel(el, value);
    else if (value.includes("<")) el.innerHTML = value;
    // A busy control's label must stay wrapped, or it prints under the
    // busy overlay.
    else if (el.dataset.loading === "true") setControlIdleLabel(el, value);
    else el.textContent = value;
  });
  root.querySelectorAll<HTMLElement>("[data-i18n-count]").forEach((el) => {
    el.textContent = tr(el.dataset.i18nCount ?? "", Number(el.dataset.i18nCountValue || 0));
  });
  root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = tr(el.dataset.i18nPlaceholder ?? "");
  });
  root.querySelectorAll<HTMLElement>("[data-i18n-aria-label]").forEach((el) => {
    el.setAttribute("aria-label", tr(el.dataset.i18nAriaLabel ?? ""));
  });
  root.querySelectorAll<HTMLElement>("[data-i18n-title]").forEach((el) => {
    el.title = tr(el.dataset.i18nTitle ?? "");
  });
  root.querySelectorAll<HTMLElement>("[data-i18n-drop-label]").forEach((el) => {
    el.dataset.dropLabel = tr(el.dataset.i18nDropLabel ?? "");
  });
  root.querySelectorAll<HTMLElement>("[data-status-key]").forEach((el) => {
    el.textContent = tr(el.dataset.statusKey ?? "");
  });
}
window.AISystem6TranslateWithin = translateWithin;

export function applyLanguage() {
  document.documentElement.lang = currentLanguage === "zh" ? "zh-Hans" : "en";
  // The desk is now speaking the language the writer will read. A failed table
  // fetch still arrives here (boot swallows that error deliberately), so a late
  // surface degrades to key fallbacks rather than waiting forever for a table
  // that is never coming.
  if (!languageIsReady) {
    languageIsReady = true;
    announceLanguageReady();
  }
  if (typeof syncKeyboardShortcutLabels === "function") syncKeyboardShortcutLabels();
  window.refreshFinderContinuationIndicators?.();
  window.AISystem6ClioChartContext?.applyLabels?.();

  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => {
    const value = tr(el.dataset.i18n ?? "");
    const shortcut = el.dataset.shortcut;

    if (shortcut && typeof writeShortcutRowLabel === "function") {
      writeShortcutRowLabel(el, value);
    } else if (value.includes("<")) {
      el.innerHTML = value;
    } else if (el.dataset.loading === "true") {
      // A busy control's label must stay wrapped, or it prints under the
      // busy overlay.
      setControlIdleLabel(el, value);
    } else {
      el.textContent = value;
    }
  });
  // Key Caps' shortcut grid belongs to the Key Caps surface (the lazy
  // app/features/command-sheet.js). A language switch while that window is
  // open re-renders it; if the module never loaded, the grid is not on screen
  // to relabel.
  window.AISystem6CommandSheet?.renderShortcutGrid?.();
  document.querySelectorAll<HTMLElement>("[data-i18n-count]").forEach((el) => {
    const count = Number(el.dataset.i18nCountValue || 0);
    el.textContent = tr(el.dataset.i18nCount ?? "", count);
  });

  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = tr(el.dataset.i18nPlaceholder ?? "");
  });
  syncPromptPlaceholder();

  document.querySelectorAll<HTMLElement>("[data-i18n-aria-label]").forEach((el) => {
    el.setAttribute("aria-label", tr(el.dataset.i18nAriaLabel ?? ""));
  });

  document.querySelectorAll<HTMLElement>("[data-i18n-title]").forEach((el) => {
    el.title = tr(el.dataset.i18nTitle ?? "");
  });

  document.querySelectorAll<HTMLElement>("[data-i18n-drop-label]").forEach((el) => {
    el.dataset.dropLabel = tr(el.dataset.i18nDropLabel ?? "");
  });

  if (typeof syncBalloonHelpLanguage === "function") syncBalloonHelpLanguage();
  document.querySelectorAll<HTMLElement>("[data-status-key]").forEach((el) => {
    el.textContent = tr(el.dataset.statusKey ?? "");
  });

  setDictationDestination(dictationIntentDestination);
  // The ask-bar scope rows are rendered from live state, not data-i18n.
  refreshAskBars();
  // The seven small windows are a lazy bundle (desk-small-windows.js): until it
  // loads none of them is on screen, and each paints itself when it opens.
  if (typeof renderNotePadPage === "function") {
    syncCurrentNotePadPage();
    renderNotePadPage();
  }
  updateTeachTextBoundaries();
  updateTeachTextTranslateButton();
  updateTeachTextBilingualExportButton();
  updateTeachTextDeskState();
  syncTeachTextLabelControl();
  syncTeachTextNameDisplay();
  syncWritingToolsShadeToggle();
  renderRebuildFlow();
  // System Help owns a sizeable lazy module. If it has already been opened,
  // refresh it for the new language; otherwise its first open renders it.
  window.renderSystemHelp?.();
  updateReaderTranslationClipButton();
  updateScrapTranslationControls(scraps.find((item) => item.id === selectedScrapId && isInActiveProject(item)));
  refreshMessageTranslationButtons();
  renderLocalModelState();
  if (typeof refreshCloudUsageDisplay === "function") refreshCloudUsageDisplay();
  if (typeof window.syncCloudCredentialUi === "function") window.syncCloudCredentialUi();
  if (typeof renderWritingBell === "function") renderWritingBell();
  // typeof: alarm-clock.js is lazy, and a language refresh can run long before
  // it loads -- a bare call threw right through applyLanguage and killed
  // whatever asked for it (a module-built window building its own chrome, for
  // one). The neighbours below already guard for exactly this reason.
  if (typeof renderAlarmClock === "function") renderAlarmClock();
  // 文字亮室 paints its subject from a record, not from data-i18n, so a language
  // switch left the old word on screen. typeof: draft-desk.js is lazy.
  if (typeof renderLightroomSubject === "function") renderLightroomSubject();
  if (typeof refreshBureaucracyMemeLanguage === "function") refreshBureaucracyMemeLanguage();
  window.AISystem6ThemeLab?.refreshLanguage?.();
  if (typeof renderPuzzle === "function") {
    refreshWritingBellStatusLanguage();
    renderPuzzle();
  }
  syncStartupSelectedItemsLabel();
  window.AISystem6SelectionServices.updateSearchProviderLabels();
  if (typeof renderNotificationCenter === "function" && !window.AISystem6WindowManager.getWindow("notificationCenter")?.classList.contains("is-hidden")) renderNotificationCenter();
  updateNotificationIndicator();
  updateMenuStatus();
  renderAboutMacintosh();
  updateMenuState();

  document.querySelectorAll<HTMLElement>("[data-mode-label]").forEach((el) => {
    const value = writerMode ? tr("desk_mode") : tr("writer_mode");
    if (typeof writeShortcutRowLabel !== "function" || !writeShortcutRowLabel(el, value)) {
      el.textContent = value;
    }
  });

  [teachTextFolderInput, chatFolderNameInput].forEach((input) => {
    if (input.value === "General" || input.value === "通用") {
      input.value = tr("default_folder");
    }
  });

  updateProjectLabels();
  renderProjectCd();
  // Re-render after the [data-i18n] sweep: it resets the Finder window title to
  // the root folder name, which is wrong while the user is inside a subfolder.
  finderContainerWindowNames.forEach((name) => renderStaticFinderWindow(name));
  if (typeof renderAllFinderNavigationBars === "function") renderAllFinderNavigationBars();
  updateFilePickerLabels();
  updateReviewDeskStats?.();
  // Review Desk lens chrome is painted from the active lens, not only static
  // data-i18n keys — refresh after the sweep so title/hint/empty follow language.
  if (typeof syncReviewDeskLensCopy === "function") syncReviewDeskLensCopy();
  // Quick Draft owns live receipts, layer descriptions, and generated object
  // labels that do not participate in the static [data-i18n] sweep.
  window.AISystem6QuickDraft?.render?.();
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
  renderClioTalkRunAssembly();
}

export function syncPromptPlaceholder() {
  if (!promptInput) return;
  // Written only when it changes: a same-value write is still an attribute
  // mutation on the composer, and this runs mid-composition (IME contract).
  const place = (key: string) => {
    const text = tr(key);
    if (promptInput.placeholder !== text) promptInput.placeholder = text;
  };
  // Agent mode (代理) speaks to the engine host, not to ClioTalk's own model.
  if (window.AISystem6ClioTalkAgent?.isActive()) {
    place(window.AISystem6ClioTalkAgent.placeholderKey());
    return;
  }
  // Boot may have restored 代理 while the agent module is still lazy.
  if (clioTalkAgentModeActive()) {
    place("agent_prompt_placeholder");
    return;
  }
  if (typeof clioTalkModelReady === "function" && !clioTalkModelReady()) {
    place("clio_model_required_placeholder");
    return;
  }
  if (typeof sideAskEnabled !== "undefined" && sideAskEnabled && typeof isMultiFinderMode === "function" && !isMultiFinderMode()) {
    place(
      sideAskAnchorAppId === "quickDraft"
        ? "quick_draft_cliotalk_placeholder"
        : "sideask_prompt_placeholder"
    );
    return;
  }
  const isCloudActive = typeof cloudConfig !== "undefined" && cloudConfig && cloudConfig.active && cloudConfig.provider
    && typeof cloudCredentialReady === "function" && cloudCredentialReady();
  place(isCloudActive ? "prompt_placeholder_cloud" : "prompt_placeholder");
}

export let selectedDraftIndex = 0;

export let speechRecognition = null;
export let systemSelectControlSequence = 0;
export const systemSelectTypeaheadState: WeakMap<Element, { query: string; time: number }> = new WeakMap();
export let sharedControlBehaviorsInstalled = false;

window.markdownToSystemHtml = markdownToSystemHtml;
window.parseMarkdownDocument = parseMarkdownDocument;

export const TRANSLATION_CHUNK_THRESHOLD = 5200;
export const TRANSLATION_CHUNK_MAX_LENGTH = 3600;

export function closeSystemSelectMenus(except: Element | null = null, options: { focusButton?: boolean; wrap?: Element } = {}): void {
  document.querySelectorAll(".select-wrap.is-system-select-open").forEach((wrap) => {
    if (wrap === except) return;
    wrap.classList.remove("is-system-select-open");
    const button = wrap.querySelector<HTMLElement>(":scope > .system-select-button");
    button?.setAttribute("aria-expanded", "false");
    if (options.focusButton && options.wrap === wrap) button?.focus();
  });
}

export function systemSelectOptionText(select: HTMLSelectElement | null | undefined): string {
  return select?.selectedOptions?.[0]?.textContent?.trim()
    || select?.options?.[select.selectedIndex]?.textContent?.trim()
    || "";
}

export function systemSelectAccessibleName(select: HTMLSelectElement | null | undefined): string {
  const labelledBy = (select?.getAttribute("aria-labelledby") || "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent?.trim())
    .filter(Boolean)
    .join(" ");
  return select?.getAttribute("aria-label")
    || labelledBy
    || select?.closest("label")?.querySelector(":scope > span:not([aria-hidden='true'])")?.textContent?.trim()
    || select?.closest(".control-section")?.querySelector(":scope > h3")?.textContent?.trim()
    || select?.name
    || systemSelectOptionText(select);
}

export function refreshSystemSelectControl(select: HTMLSelectElement | null | undefined): void {
  const wrap = select?.closest(".select-wrap");
  const button = wrap?.querySelector<HTMLButtonElement>(":scope > .system-select-button");
  const menu = wrap?.querySelector(":scope > .system-select-menu");
  if (!select || !wrap || !button || !menu) return;
  const hidden = select.hidden || select.closest("[hidden]");
  // The label goes in its own element rather than as bare text: the button is a
  // flex container, and text-overflow cannot truncate an anonymous flex item —
  // long model ids ran out under the dropdown arrow instead of ellipsing.
  let label = button.querySelector(":scope > .system-select-label");
  if (!label) {
    label = document.createElement("span");
    label.className = "system-select-label";
    button.replaceChildren(label);
  }
  label.textContent = systemSelectOptionText(select);
  button.disabled = select.disabled;
  button.setAttribute("aria-expanded", String(wrap.classList.contains("is-system-select-open")));
  const accessibleName = systemSelectAccessibleName(select);
  if (accessibleName) {
    button.setAttribute("aria-label", accessibleName);
    menu.setAttribute("aria-label", accessibleName);
  }
  button.title = select.title || select.getAttribute("aria-label") || "";
  // Balloon Help explains the control a person can point at, and that is now
  // the button: the native select is transparent and has pointer-events:none,
  // so its own data-balloon-help can never be reached by the pointer. Copying
  // the keys keeps the explanation attached to the visible control — and keeps
  // the balloon's own panel lookup able to see the listbox this button owns.
  for (const key of ["balloonHelp", "balloonHelpDisabled"]) {
    if (select.dataset[key]) button.dataset[key] = select.dataset[key];
    else delete button.dataset[key];
  }
  button.classList.toggle("is-hidden", !!hidden);
  menu.classList.toggle("is-hidden", !!hidden);
  if (hidden || select.disabled) wrap.classList.remove("is-system-select-open");
}

export function renderSystemSelectMenu(select: HTMLSelectElement | null | undefined): void {
  const wrap = select?.closest(".select-wrap");
  const menu = wrap?.querySelector(":scope > .system-select-menu");
  if (!select || !menu) return;
  menu.replaceChildren();
  [...select.options].forEach((option, optionIndex) => {
    if (option.hidden || option.disabled) return;
    const item = document.createElement("button");
    item.type = "button";
    item.className = "system-select-option";
    item.textContent = option.textContent;
    item.setAttribute("aria-label", option.textContent.trim());
    item.disabled = option.disabled;
    item.dataset.optionIndex = String(optionIndex);
    item.id = `${menu.id}-option-${optionIndex}`;
    item.setAttribute("role", "option");
    const selected = option.value === select.value;
    item.classList.toggle("is-selected", selected);
    item.setAttribute("aria-selected", String(selected));
    item.tabIndex = selected ? 0 : -1;
    item.addEventListener("click", () => {
      select.value = option.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      closeSystemSelectMenus();
      refreshSystemSelectControl(select);
      wrap?.querySelector<HTMLElement>(":scope > .system-select-button")?.focus();
    });
    menu.append(item);
  });
}

export function systemSelectEnabledOptions(menu: ParentNode): HTMLElement[] {
  return [...menu.querySelectorAll<HTMLElement>(".system-select-option:not(:disabled)")];
}

export function focusSystemSelectOption(menu: ParentNode, index: number): void {
  const options = systemSelectEnabledOptions(menu);
  if (!options.length) return;
  const next = options[(index + options.length) % options.length];
  options.forEach((item) => { item.tabIndex = item === next ? 0 : -1; });
  next?.focus();
}

export function openSystemSelect(select: HTMLSelectElement | null | undefined, direction: number = 0): void {
  const wrap = select?.closest(".select-wrap");
  const button = wrap?.querySelector(":scope > .system-select-button");
  const menu = wrap?.querySelector(":scope > .system-select-menu");
  if (!select || !wrap || !button || !menu || select.disabled || select.hidden) return;
  renderSystemSelectMenu(select);
  closeSystemSelectMenus(wrap);
  wrap.classList.add("is-system-select-open");
  button.setAttribute("aria-expanded", "true");
  const options = systemSelectEnabledOptions(menu);
  const selectedIndex = Math.max(0, options.findIndex((item) => item.classList.contains("is-selected")));
  const targetIndex = direction < 0 ? options.length - 1 : direction > 0 ? 0 : selectedIndex;
  queueMicrotask(() => focusSystemSelectOption(menu, targetIndex));
}

export function handleSystemSelectTypeahead(menu: Element, key: string): boolean {
  if (key.length !== 1 || /\s/.test(key)) return false;
  const previous = systemSelectTypeaheadState.get(menu);
  const now = performance.now();
  const query = `${previous && now - previous.time < 650 ? previous.query : ""}${key}`.toLocaleLowerCase();
  systemSelectTypeaheadState.set(menu, { query, time: now });
  const options = systemSelectEnabledOptions(menu);
  const focused = document.activeElement;
  const activeIndex = Math.max(-1, focused instanceof HTMLElement ? options.indexOf(focused) : -1);
  const ordered = [...options.slice(activeIndex + 1), ...options.slice(0, activeIndex + 1)];
  const match = ordered.find((item) => item.textContent.trim().toLocaleLowerCase().startsWith(query));
  if (!match) return true;
  options.forEach((item) => { item.tabIndex = item === match ? 0 : -1; });
  match.focus();
  return true;
}

export function initSystemSelectControls() {
  document.querySelectorAll<HTMLSelectElement>(".select-wrap > select").forEach((select) => {
    const wrap = select.closest(".select-wrap");
    if (!wrap || wrap.classList.contains("has-system-select")) return;
    wrap.classList.add("has-system-select");

    const button = document.createElement("button");
    button.type = "button";
    button.className = "system-select-button";
    button.setAttribute("aria-haspopup", "listbox");
    button.setAttribute("aria-expanded", "false");

    const menu = document.createElement("div");
    menu.className = "system-select-menu";
    menu.setAttribute("role", "listbox");
    const controlId = select.id || `system-select-${++systemSelectControlSequence}`;
    menu.id = `${controlId}-listbox`;
    button.setAttribute("aria-controls", menu.id);
    const accessibleName = systemSelectAccessibleName(select);
    if (accessibleName) {
      button.setAttribute("aria-label", accessibleName);
      menu.setAttribute("aria-label", accessibleName);
    }
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");

    select.insertAdjacentElement("afterend", button);
    button.insertAdjacentElement("afterend", menu);

    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (select.disabled || select.hidden) return;
      const willOpen = !wrap.classList.contains("is-system-select-open");
      if (willOpen) openSystemSelect(select);
      else {
        closeSystemSelectMenus();
        button.focus();
      }
    });
    button.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        openSystemSelect(select, event.key === "ArrowUp" ? -1 : 1);
      } else if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        openSystemSelect(select, event.key === "End" ? -1 : 1);
      }
    });
    menu.addEventListener("keydown", (event) => {
      const options = systemSelectEnabledOptions(menu);
      const focused = document.activeElement;
      const current = Math.max(0, focused instanceof HTMLElement ? options.indexOf(focused) : -1);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        focusSystemSelectOption(menu, current + 1);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        focusSystemSelectOption(menu, current - 1);
      } else if (event.key === "Home") {
        event.preventDefault();
        focusSystemSelectOption(menu, 0);
      } else if (event.key === "End") {
        event.preventDefault();
        focusSystemSelectOption(menu, options.length - 1);
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        (document.activeElement as HTMLElement | null)?.click();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeSystemSelectMenus(null, { focusButton: true, wrap });
      } else if (event.key === "Tab") {
        closeSystemSelectMenus();
      } else if (handleSystemSelectTypeahead(menu, event.key)) {
        event.preventDefault();
      }
    });
    select.addEventListener("change", () => refreshSystemSelectControl(select));
    // The button carries the only label a user can read, and the native select
    // it mirrors is hidden. A programmatic value write fires no "change", so
    // the harness used to keep printing the previous option while the control
    // already held the new one — the same drift that left the writing paper
    // blank.
    // The watcher hands back the control it wraps, which is this select.
    watchControlWrites(select, HTMLSelectElement.prototype, "value", refreshSystemSelectControl);
    refreshSystemSelectControl(select);
  });
}

export function refreshSystemSelectControls() {
  document.querySelectorAll<HTMLSelectElement>(".select-wrap.has-system-select > select").forEach((select) => refreshSystemSelectControl(select));
}

/* A busy control keeps its idle label inside the box so the button never
   changes width mid-run, but that label must stop painting. Ink colour cannot
   do it: the disabled and per-theme button rules load after the busy rule and
   re-ink the text, so both labels printed on top of each other. Bare text nodes
   get their own wrapper element instead — one wrapper per text node, so the
   flex item count and spacing stay identical — and the busy rule hides every
   element child with visibility, which no colour rule can undo. */
export const CONTROL_IDLE_LABEL_CLASS = "control-idle-label";

export function wrapControlIdleLabel(control: Element): void {
  [...control.childNodes].forEach((node) => {
    if (node.nodeType !== Node.TEXT_NODE || !node.nodeValue?.trim()) return;
    const wrapper = document.createElement("span");
    wrapper.className = CONTROL_IDLE_LABEL_CLASS;
    control.insertBefore(wrapper, node);
    wrapper.appendChild(node);
  });
}

export function unwrapControlIdleLabel(control: Element): void {
  control.querySelectorAll(`:scope > .${CONTROL_IDLE_LABEL_CLASS}`).forEach((wrapper) => {
    wrapper.replaceWith(...wrapper.childNodes);
  });
  control.normalize();
}

export function setControlLoading(element: Element | null | undefined, loading: unknown, loadingLabel: string = ""): void {
  if (!(element instanceof HTMLElement)) return;
  const control = element as LoadingControl;
  if (loading) {
    if (control.dataset.loading !== "true") wrapControlIdleLabel(control);
    control.dataset.wasDisabled = String(control.disabled);
    control.dataset.loading = "true";
    control.dataset.loadingLabel = loadingLabel || "…";
    control.setAttribute("aria-busy", "true");
    control.disabled = true;
    return;
  }
  const wasDisabled = control.dataset.wasDisabled === "true";
  unwrapControlIdleLabel(control);
  delete control.dataset.loading;
  delete control.dataset.loadingLabel;
  delete control.dataset.wasDisabled;
  control.removeAttribute("aria-busy");
  control.disabled = wasDisabled;
}

/* Render passes run while a control is busy. One that writes textContent
   replaces the wrapped idle label with a bare text node the busy rule cannot
   hide, so both labels print (the 2026-08-14 defect through a new door); one
   that writes .disabled re-arms a button mid-run and breaks the restore.
   Relabel and re-enable through these instead — they park the change where
   setControlLoading() will honour it. */
export function setControlIdleLabel(control: HTMLElement | null | undefined, text: string): void {
  if (!control) return;
  if (control.dataset.loading === "true") {
    const wrapper = document.createElement("span");
    wrapper.className = CONTROL_IDLE_LABEL_CLASS;
    wrapper.textContent = text;
    control.replaceChildren(wrapper);
    return;
  }
  control.textContent = text;
}

export function setControlIdleDisabled(element: Element | null | undefined, disabled: unknown): void {
  if (!element || typeof element !== "object") return;
  const control = element as LoadingControl;
  if (control.dataset.loading === "true") {
    control.dataset.wasDisabled = String(disabled === true);
    return;
  }
  control.disabled = disabled === true;
}

export function syncRovingTabStops(tablist: ParentNode): void {
  const tabs = [...tablist.querySelectorAll<HTMLElement>(':scope > [role="tab"]:not(:disabled):not([hidden])')];
  if (!tabs.length) return;
  const selected = tabs.find((tab) => tab.getAttribute("aria-selected") === "true") || tabs[0];
  tabs.forEach((tab) => { tab.tabIndex = tab === selected ? 0 : -1; });
}

export function initSharedControlBehaviors() {
  document.querySelectorAll('[role="tablist"]').forEach(syncRovingTabStops);
  if (sharedControlBehaviorsInstalled) return;
  sharedControlBehaviorsInstalled = true;
  document.addEventListener("click", (event) => {
    const tab = event.target instanceof Element ? event.target.closest('[role="tab"]') : null;
    const tablist = tab?.closest('[role="tablist"]');
    if (tablist) queueMicrotask(() => syncRovingTabStops(tablist));
  });
  document.addEventListener("keydown", (event) => {
    const tab = event.target instanceof Element ? event.target.closest<HTMLElement>('[role="tab"]') : null;
    const tablist = tab?.closest('[role="tablist"]');
    if (!tab || !tablist) return;
    const tabs = [...tablist.querySelectorAll<HTMLElement>(':scope > [role="tab"]:not(:disabled):not([hidden])')];
    const current = tabs.indexOf(tab);
    if (current < 0) return;
    let next = current;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (current + 1) % tabs.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    tabs[next]?.focus();
    tabs[next]?.click();
  });
}

export function toggleMenuSubItem(item: Element): void {
  const isOpen = item.classList.contains("is-open");
  item.parentElement?.querySelectorAll(".menu-item-with-sub.is-open").forEach((sibling) => {
    if (sibling !== item) sibling.classList.remove("is-open");
  });
  item.classList.toggle("is-open", !isOpen);
}

export function positionOpenMenu(menu: Element | null | undefined): void {
  if (!(menu instanceof HTMLElement)) return;
  const popover = menu.querySelector<HTMLElement>(":scope > .menu-popover");
  if (!popover) return;
  const margin = 4;
  const menuRect = menu.getBoundingClientRect();
  const popoverWidth = popover.getBoundingClientRect().width || popover.scrollWidth || 180;
  const maxLeft = Math.max(margin, window.innerWidth - popoverWidth - margin);
  const left = Math.min(Math.max(menuRect.left, margin), maxLeft);
  menu.style.setProperty("--menu-popover-left", `${Math.round(left)}px`);
  wireMenuScrollCue(popover);
  syncMenuScrollCue(popover);
  // A balloon that is already showing must step aside for the menu that just
  // appeared under it, and the open panel is the only chance to measure it.
  if (typeof refreshBalloonHelpPlacement === "function") refreshBalloonHelpPlacement();
}

// A menu taller than the screen shows an arrow at the end that still has
// commands, and resting the pointer on the arrow scrolls, the way a Mac menu
// does. The Apple menu ran past the bottom in System 7 and Liquid Glass with
// nothing to say there was more (2026-10-08 survey).
export function syncMenuScrollCue(popover: HTMLElement): void {
  const more = popover.scrollHeight - popover.clientHeight > 1;
  popover.toggleAttribute("data-scroll-up", more && popover.scrollTop > 1);
  popover.toggleAttribute("data-scroll-down", more && popover.scrollTop + popover.clientHeight < popover.scrollHeight - 1);
}

export let menuScrollCueTimer = 0;
export function wireMenuScrollCue(popover: HTMLElement): void {
  if (popover.dataset.scrollCueWired) return;
  popover.dataset.scrollCueWired = "true";
  const stop = () => { clearInterval(menuScrollCueTimer); menuScrollCueTimer = 0; };
  popover.addEventListener("scroll", () => syncMenuScrollCue(popover), { passive: true });
  popover.addEventListener("pointerleave", stop);
  popover.addEventListener("pointermove", (event) => {
    const rect = popover.getBoundingClientRect();
    const step = popover.hasAttribute("data-scroll-down") && event.clientY > rect.bottom - 18 ? 6
      : popover.hasAttribute("data-scroll-up") && event.clientY < rect.top + 18 ? -6 : 0;
    stop();
    if (!step) return;
    menuScrollCueTimer = setInterval(() => {
      popover.scrollTop += step;
      syncMenuScrollCue(popover);
      if (!popover.hasAttribute(step > 0 ? "data-scroll-down" : "data-scroll-up")) stop();
    }, 16);
  });
}

// What actually clips a pulled-down command menu is not always the screen. The
// window pane and the desktop each hide their overflow, so a menu anchored to a
// button near a window's right edge is cut by the window while still sitting
// inside the viewport. Collect every clipping ancestor and keep the narrowest
// box: that is the region the menu has to land in.
export function popoverClipBounds(element: Element): { left: number; top: number; right: number; bottom: number } {
  const bounds = {
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
  };
  for (let node = element.parentElement; node && node !== document.documentElement; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    bounds.left = Math.max(bounds.left, rect.left);
    bounds.top = Math.max(bounds.top, rect.top);
    bounds.right = Math.min(bounds.right, rect.right);
    bounds.bottom = Math.min(bounds.bottom, rect.bottom);
  }
  return bounds;
}

export function commandPopoverFor(details: Element | null | undefined): HTMLElement | null {
  // The document stack's switcher is a <details> in the same status bar and
  // anchors its own popover the same way, so it takes the same nudging: with
  // the stack host near the window's edge, a 340px menu anchored to it hangs
  // over the edge and the window's overflow cuts the left half of every row.
  return details?.querySelector<HTMLElement>(
    ":scope > .teachtext-command-popover, :scope > .teachtext-command-subpopover, :scope > .tdi-stack-popover"
  ) || null;
}

// The CSS anchors a command popover to its summary; this only nudges the
// anchored box back inside the clip region, so the pointer never has to chase a
// menu whose commands are off the edge. A shift, not a re-anchor: the popover
// keeps pointing at the button that opened it.
export function positionCommandPopover(details: Element): void {
  const popover = commandPopoverFor(details);
  if (!popover) return;
  popover.style.removeProperty("translate");
  const rect = popover.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const margin = 4;
  const bounds = popoverClipBounds(details);
  let shiftX = 0;
  let shiftY = 0;
  if (rect.right > bounds.right - margin) shiftX = bounds.right - margin - rect.right;
  if (rect.left + shiftX < bounds.left + margin) shiftX = bounds.left + margin - rect.left;
  if (rect.bottom > bounds.bottom - margin) shiftY = bounds.bottom - margin - rect.bottom;
  if (rect.top + shiftY < bounds.top + margin) shiftY = bounds.top + margin - rect.top;
  if (shiftX || shiftY) popover.style.translate = `${Math.round(shiftX)}px ${Math.round(shiftY)}px`;
}

export function clearCommandPopoverPlacement(details: Element | null | undefined): void {
  commandPopoverFor(details)?.style.removeProperty("translate");
}

// Every caller passes File objects; the ODF converter appends its copies to this same array.
export async function importFilesToMountedTextDisk(files: File[], options: { controller?: AbortController | null; statusEl?: HTMLElement | null; source?: string } = {}) {
  const controller = options.controller;
  const statusEl = options.statusEl || ragStatusEl;
  const source = options.source || "fileFloppy";
  const importProjectId = activeProjectId;
  const embeddingBatchTimeoutMs = 25000;

  function setImportStatus(message: string): void {
    if (statusEl) statusEl.textContent = message;
  }

  function assertImportProjectActive() {
    throwIfAborted(controller?.signal);
    if (!isProjectMounted || activeProjectId !== importProjectId) {
      throw fileDiskAbortError();
    }
  }

  function uniqueMountedFileName(name: string, usedNames: Set<string>): string {
    const raw = String(name || tr("untitled")).trim() || tr("untitled");
    if (!usedNames.has(raw.toLowerCase())) {
      usedNames.add(raw.toLowerCase());
      return raw;
    }

    const match = raw.match(/^(.*?)(\.[^.]+)?$/);
    const stem = (match?.[1] || raw).trim() || tr("untitled");
    const ext = match?.[2] || "";
    let index = 2;
    let candidate = `${stem} ${index}${ext}`;
    while (usedNames.has(candidate.toLowerCase())) {
      index += 1;
      candidate = `${stem} ${index}${ext}`;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  }

  const chunks: TextChunk[] = [];
  const mountedFileNames: string[] = [];
  const mountedFileTexts: { name: string; text: string }[] = [];
  const nextFileBodies: Record<string, string> = {};
  const nextFileDiagnostics: Record<string, Record<string, unknown>> = {};
  const nextFileSources: Record<string, MountedFileSource> = {};
  const failures: FileDiskFailure[] = [];
  if (mountedTextDisk.projectId && mountedTextDisk.projectId !== importProjectId) {
    fd.ejectTextDisk({ silent: true });
  }
  const usedMountedNames = new Set(mountedTextDisk.files.map((name) => name.toLowerCase()));

  // N15b (旧版 .doc/.xls/.ppt 明确说明): the whole batch gate lives in the lazy
  // import module (features/legacy-formats.js, riding the ODF import loader) —
  // ONE alert names every old-format file with what to do instead, the entries
  // land in `failures`, and the flagged files leave this very array.
  await ensureOdf().then(m=>m.gate(files,tr,failures));

  for (let fileIndex = 0; fileIndex < files.length; fileIndex += 1) {
    const file = files[fileIndex]!; // fileIndex < files.length
    assertImportProjectActive();
    setImportStatus(tr("file_disk_reading_file", fileIndex + 1, files.length, file.name));

    try {
      // OpenDocument → editable Office copy (2026-10-24 「ODF 导入成副本」):
      // the converter appends the copy to this import batch, so it mounts
      // through this same loop (text projection, then native registration)
      // while the .odt/… original below stays an ordinary imported file; what
      // the converter could not carry is listed for the writer, never dropped.
      if (/\.od[tps]$/i.test(file.name)) await (await ensureOdf()).copy(file, files, failures);
      const extracted = await extractFileText(file, { signal: controller?.signal });
      const text = extracted?.text || "";
      assertImportProjectActive();
      const mountedName = uniqueMountedFileName(file.name, usedMountedNames);
      if (/\.pdf$/i.test(file.name || "")) readerPdfSources.set(`${importProjectId}::${mountedName}`, file);
      // N9: a Pages/Numbers/Keynote original stays in-session for its
      // original-page PDF and the Office copy; only the File, never stored.
      if (/\.(pages|numbers|key)$/i.test(file.name || "")) readerIworkSources.set(`${importProjectId}::${mountedName}`, file);
      const fileChunks = chunkText(text, mountedName);
      if (!fileChunks.length) {
        failures.push({ name: file.name, message: tr("file_disk_warn_no_chunks") });
        continue;
      }

      mountedFileNames.push(mountedName);
      mountedFileTexts.push({ name: mountedName, text });
      (nextFileBodies as Record<string, string>)[mountedName] = text;
      nextFileDiagnostics[mountedName] = fd.buildMountedFileDiagnostic(
        { name: mountedName, size: file.size },
        text,
        fileChunks
      );
      if (extracted?.videoTranscript?.sourceType === "video_transcript") {
        nextFileSources[mountedName] = {
          id: `${importProjectId || "project"}::${mountedName}`,
          type: "video_transcript",
          sourceName: mountedName,
          blocks: Array.isArray(extracted.videoTranscript.blocks) ? extracted.videoTranscript.blocks : [],
          paragraphs: Array.isArray(extracted.videoTranscript.paragraphs) ? extracted.videoTranscript.paragraphs : [],
        };
      }
      chunks.push(...fileChunks);

      // ClioWorks v4 (V4-01 host): an OOXML package keeps its original bytes
      // beside the text projection. The projection above stays the reading
      // aid; the bytes below are what "edit the file" opens and what a
      // preserving save reads back. Never an extracted-text overwrite.
      // The store itself is lazy: make sure it is loaded BEFORE deciding the
      // file is a native package, otherwise the first import of a session
      // would silently skip byte registration.
      if (/\.(xlsx|docx|pptx)$/i.test(file.name || "") && !window.AISystem6NativeBinaries && typeof ensureNativeBinariesModule === "function") {
        try {
          await ensureNativeBinariesModule();
        } catch (nativeError) {
          failures.push({ name: file.name, message: tr("clioworks_native_register_failed", errorMessageOf(nativeError) || String(nativeError)) });
        }
      }
      if (window.AISystem6NativeBinaries && /\.(xlsx|docx|pptx)$/i.test(file.name || "")) {
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          // The native store keeps its byte records on the floppy beside the text (core/native-binaries.ts NativeDisk).
          const floppy: typeof mountedTextDisk & { nativeFiles?: Record<string, unknown> } = mountedTextDisk;
          if (!floppy.nativeFiles) floppy.nativeFiles = {};
          const record = window.AISystem6NativeBinaries.register({
            mountedName,
            fileName: file.name,
            format: window.AISystem6NativeBinaries.formatForName(file.name),
            bytes,
            projectId: importProjectId,
          });
          floppy.nativeFiles[mountedName] = record;
        } catch (nativeError) {
          // A package whose bytes cannot be read stays a plain text mount —
          // the failure is recorded, never a silent fallback to text editing.
          failures.push({ name: file.name, message: tr("clioworks_native_register_failed", errorMessageOf(nativeError) || String(nativeError)) });
        }
      }
    } catch (error) {
      if (isAbortError(error)) throw error;
      failures.push({ name: file.name, message: errorMessageOf(error) || String(error) });
    }
  }

  setImportStatus(tr("file_disk_extraction_done", mountedFileNames.length, chunks.length, failures.length));
  if (statusEl && failures.length) statusEl.title = fd.formatFileDiskFailureTitle(failures);

  if (!chunks.length) {
    setImportStatus(tr("file_disk_mount_failed_all", failures.length || files.length));
    if (failures.length) {
      const summary = fd.formatFileDiskFailureSummary(failures);
      if (summary) setImportStatus(`${statusEl?.textContent || ""} ${summary.replace(/\n/g, " ")}`.trim());
    }
    return { source, mountedFileNames, mountedFileTexts, embeddedChunks: [], failures, embeddingFailed: true };
  }

  setImportStatus(tr("embedding_chunks", chunks.length));
  const batchSize = 16;
  const embeddedChunks: MountedChunk[] = [];
  const isCloud = typeof cloudConfig !== "undefined" && cloudConfig?.active
    && typeof cloudCredentialReady === "function" && cloudCredentialReady();
  const selectedEmbeddingModel = embeddingModelInput?.value?.trim() || "";
  const hasEmbeddingModel = isCloud || !!selectedEmbeddingModel;
  let embeddingFailed = !hasEmbeddingModel;
  if (!isCloud && selectedEmbeddingModel) {
    setImportStatus(tr("embedding_model_loading", selectedEmbeddingModel));
    try {
      if (!localLmStudioConnectionEnabled) throw new Error(tr("local_connection_waiting"));
      if (!window.AISystem6LocalLMStudio) await window.AISystem6LazyLoader.ensureLocalLmStudioModule();
      await window.AISystem6LocalLMStudio.loadModel(selectedEmbeddingModel, {
        signal: controller?.signal,
      });
    } catch (error) {
      if (isAbortError(error)) throw error;
      embeddingFailed = true;
      setImportStatus(tr("keyword_indexed_chunks", chunks.length, mountedFileNames.length));
    }
  }

  for (let index = 0; index < chunks.length; index += batchSize) {
    assertImportProjectActive();
    const batch = chunks.slice(index, index + batchSize);
    try {
      let embeddings: number[][] = [];
      // Once the embedder has failed — it would not load, or a batch timed
      // out — the rest of the file is keyword-indexed at once. Asking again
      // per batch cost 25 s each: a long txt sat "frozen" for minutes.
      if (hasEmbeddingModel && !embeddingFailed) {
        const embeddingController = new AbortController();
        let embeddingTimedOut = false;
        const timeoutId = setTimeout(() => {
          embeddingTimedOut = true;
          embeddingController.abort();
        }, embeddingBatchTimeoutMs);
        const cancelEmbedding = () => embeddingController.abort();
        if (controller?.signal) {
          if (controller.signal.aborted) cancelEmbedding();
          else controller.signal.addEventListener("abort", cancelEmbedding, { once: true });
        }
        try {
          embeddings = await embedTexts(batch.map((chunk) => chunkRagEmbeddingText(chunk)), embeddingController.signal);
        } catch (error) {
          if (controller?.signal?.aborted) throw error;
          if (!embeddingTimedOut && !isAbortError(error)) throw error;
          throw new Error("Embedding request timed out.");
        } finally {
          clearTimeout(timeoutId);
          controller?.signal?.removeEventListener?.("abort", cancelEmbedding);
        }
      }
      assertImportProjectActive();
      batch.forEach((chunk, batchIndex) => {
        embeddedChunks.push({
          ...chunk,
          projectId: importProjectId,
          embedding: embeddings[batchIndex] || null,
        });
      });
    } catch (error) {
      if (isAbortError(error) && controller?.signal?.aborted) throw error;
      embeddingFailed = true;
      batch.forEach((chunk) => {
        embeddedChunks.push({
          ...chunk,
          projectId: importProjectId,
          embedding: null,
        });
      });
    }

    setImportStatus(tr("embedding_progress", Math.min(index + batchSize, chunks.length), chunks.length));
  }

  assertImportProjectActive();
  fd.removeMountedFileChunks(mountedFileNames, importProjectId);
  mountedTextDisk.projectId = importProjectId;
  Object.assign(mountedTextDisk.fileBodies, nextFileBodies);
  Object.assign(mountedTextDisk.fileDiagnostics, nextFileDiagnostics);
  Object.assign(mountedTextDisk.fileSources, nextFileSources);
  ragChunks.push(...embeddedChunks);
  const existingNames = new Set(mountedTextDisk.files);
  mountedFileNames.forEach((name) => {
    existingNames.add(name);
  });
  mountedTextDisk.files = [...existingNames];
  mountedTextDisk.chunks = getMountedTextDiskChunks().length;
  selectedMountedFile = selectedMountedFile || mountedFileNames[0] || null;
  renderMountedTextDisk();
  saveApp();

  return { source, mountedFileNames, mountedFileTexts, embeddedChunks, failures, embeddingFailed };
}

export async function insertFilesIntoFileFloppy(files: FileList | readonly File[] | null | undefined, { source = "fileFloppy", openAfter = "textDisk" }: { source?: string; openAfter?: string; } = {}): Promise<FileFloppyInsertResult | null> {
  if (fileDiskImportController) {
    fileDiskImportController.abort();
    ragStatusEl.textContent = tr("file_disk_canceling");
    return null;
  }

  if (!getActiveProject()) {
    ragStatusEl.textContent = tr("no_project_mounted");
    window.AISystem6WindowManager.openWindow("projects");
    return null;
  }

  const selectedFiles = Array.from(files || []).filter(Boolean);
  if (!selectedFiles.length) {
    ragStatusEl.textContent = tr("choose_files");
    return null;
  }

  const controller = new AbortController();
  fileDiskImportController = controller;
  indexFilesButton.disabled = false;
  indexFilesButton.textContent = tr("cancel");
  ragStatusEl.textContent = tr("reading_files");
  ragStatusEl.title = "";

  try {
    const { mountedFileNames, embeddedChunks, failures, embeddingFailed } = await importFilesToMountedTextDisk(selectedFiles, {
      controller,
      statusEl: ragStatusEl,
      source,
    });
    filesInput.value = "";
    updateFilePickerLabels();
    const baseStatus = embeddingFailed
      ? tr("keyword_indexed_chunks", embeddedChunks.length, mountedFileNames.length)
      : tr("indexed_chunks", embeddedChunks.length, mountedFileNames.length);
    ragStatusEl.textContent = failures.length
      ? `${baseStatus} ${tr("file_disk_failed_count", failures.length)} ${fd.formatFileDiskFailureSummary(failures).replace(/\n/g, " ")}`
      : baseStatus;
    if (failures.length) ragStatusEl.title = fd.formatFileDiskFailureTitle(failures);
    if (openAfter) window.AISystem6WindowManager.openWindow(openAfter);
    return { mountedFileNames, embeddedChunks, failures, embeddingFailed };
  } catch (error) {
    const message = isAbortError(error) ? tr("file_disk_canceled") : String(errorMessageOf(error) || tr("file_disk_mount_failed_all", selectedFiles.length));
    ragStatusEl.textContent = message;
    setStatus(message);
    return null;
  } finally {
    fileDiskImportController = null;
    indexFilesButton.disabled = false;
    renderMountedTextDisk();
  }
}

export function insertFileFloppyFromWindow() {
  openTransientFilePicker({
    accept: importableFileAccept,
    multiple: true,
    onSelect(files) {
      insertFilesIntoFileFloppy(files, { source: "fileFloppy", openAfter: "textDisk" });
    },
  });
}

export async function importDocMapDroppedFiles(files: FileList | readonly File[] | null | undefined): Promise<void> {
  const droppedFiles = Array.from(files || []).filter(Boolean);
  if (!droppedFiles.length) return;

  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  const controller = new AbortController();
  docMapDropZoneEl?.classList.add("is-importing");
  syncDocMapDropZoneLabel(tr("docmap_drop_importing"));
  pushSystemNotification(tr("docmap_drop_importing"), {
    state: "running",
    windowName: "docMap",
    actionLabel: tr("open"),
  });

  try {
    const result = await importFilesToMountedTextDisk(droppedFiles, {
      controller,
      statusEl: ragStatusEl,
      source: "docMapDrop",
    });
    const { mountedFileNames, embeddedChunks, failures, embeddingFailed } = result;
    const baseStatus = embeddingFailed
      ? tr("keyword_indexed_chunks", embeddedChunks.length, mountedFileNames.length)
      : tr("indexed_chunks", embeddedChunks.length, mountedFileNames.length);
    const failureSummary = failures.length ? fd.formatFileDiskFailureSummary(failures).replace(/\n/g, " ") : "";
    const statusMessage = failures.length
      ? `${baseStatus} ${tr("file_disk_failed_count", failures.length)} ${failureSummary}`.trim()
      : baseStatus;
    ragStatusEl.textContent = statusMessage;
    if (failures.length) ragStatusEl.title = fd.formatFileDiskFailureTitle(failures);

    if (!mountedFileNames.length) {
      pushSystemNotification(ragStatusEl.textContent || tr("file_disk_mount_failed_all", failures.length || droppedFiles.length), {
        state: "failed",
        windowName: "textDisk",
        actionLabel: tr("open"),
      });
      return;
    }

    const docMapMessage = tr("docmap_drop_inserted_floppy", mountedFileNames.length, embeddedChunks.length);
    setStatus(docMapMessage);
    pushSystemNotification(
      failures.length ? `${docMapMessage} ${tr("file_disk_failed_count", failures.length)} ${failureSummary}`.trim() : docMapMessage,
      { state: failures.length ? "failed" : "running", windowName: "docMap", actionLabel: tr("open") }
    );
    window.AISystem6WindowManager.openWindow("docMap");
    await makeDocMapFromMountedFileDrop(mountedFileNames);
  } catch (error) {
    const message = isAbortError(error) ? tr("file_disk_canceled") : errorMessageOf(error);
    // textContent treats null and undefined as empty and strings anything else.
    ragStatusEl.textContent = message == null ? null : String(message);
    setStatus(message);
    pushSystemNotification(message, { state: "failed", windowName: "docMap", actionLabel: tr("open") });
  } finally {
    docMapDropZoneEl?.classList.remove("is-importing", "is-dragging");
    syncDocMapDropZoneLabel();
    renderMountedTextDisk();
  }
}

export function mountedFileNamesFromDrop(event: DragEvent | null | undefined): string[] {
  const rawData = event?.dataTransfer?.getData("application/json") || event?.dataTransfer?.getData("text/plain");
  if (!rawData) return [];
  try {
    const data: unknown = JSON.parse(rawData);
    if (!isRecord(data) || data.type !== "mounted-file") return [];
    const names: unknown[] = Array.isArray(data.ids) && data.ids.length ? data.ids : [data.id];
    return names
      .map((name) => String(name || "").trim())
      .filter((name) => name && mountedTextDisk.files.includes(name));
  } catch {
    return [];
  }
}

export function dropHasFilesOrMountedFiles(event: DragEvent | null | undefined): boolean {
  const types = Array.from(event?.dataTransfer?.types || []);
  return types.includes("Files") || types.includes("application/json") || types.includes("text/plain");
}

export function dropEffectForFilesOrMountedFiles(event: DragEvent | null | undefined): "move" | "copy" {
  const types = Array.from(event?.dataTransfer?.types || []);
  return types.includes("application/json") || types.includes("text/plain") ? "move" : "copy";
}

export async function makeDocMapFromMountedFileDrop(fileNames: Iterable<string> = []): Promise<boolean> {
  const names = Array.from(new Set<string>(fileNames)).filter((name) => mountedTextDisk.files.includes(name));
  if (!names.length) return false;
  selectedMountedFileNames.clear();
  names.forEach((name) => selectedMountedFileNames.add(name));
  selectedMountedFile = names[0] || null;
  renderMountedTextDisk();
  window.AISystem6WindowManager.openWindow("docMap");
  const onlyName = names.length === 1 ? names[0] : undefined;
  const videoDocMapSource = onlyName ? docMapSourceFromVideoTranscript(onlyName) : null;
  await window.makeDocMapFromCurrentSource((videoDocMapSource || docMapSourceFromFileFloppy()));
  return true;
}

export async function importClioStageDroppedFiles(files: FileList | readonly File[] | null | undefined): Promise<void> {
  const droppedFiles = Array.from(files || []).filter(Boolean);
  if (!droppedFiles.length) return;

  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  const controller = new AbortController();
  clioStageViewportEl?.classList.add("is-importing");
  setStatus(tr("clio_stage_drop_importing"));
  pushSystemNotification(tr("clio_stage_drop_importing"), {
    state: "running",
    windowName: "clioStage",
    actionLabel: tr("open"),
  });

  try {
    const result = await importFilesToMountedTextDisk(droppedFiles, {
      controller,
      statusEl: ragStatusEl,
      source: "clioStageDrop",
    });
    const { mountedFileNames, mountedFileTexts, embeddedChunks, failures, embeddingFailed } = result;
    const baseStatus = embeddingFailed
      ? tr("keyword_indexed_chunks", embeddedChunks.length, mountedFileNames.length)
      : tr("indexed_chunks", embeddedChunks.length, mountedFileNames.length);
    const failureSummary = failures.length ? fd.formatFileDiskFailureSummary(failures).replace(/\n/g, " ") : "";
    ragStatusEl.textContent = failures.length
      ? `${baseStatus} ${tr("file_disk_failed_count", failures.length)} ${failureSummary}`.trim()
      : baseStatus;
    if (failures.length) ragStatusEl.title = fd.formatFileDiskFailureTitle(failures);

    if (!mountedFileTexts.length) {
      const message = ragStatusEl.textContent || tr("file_disk_mount_failed_all", failures.length || droppedFiles.length);
      setStatus(message);
      pushSystemNotification(message, { state: "failed", windowName: "textDisk", actionLabel: tr("open") });
      return;
    }

    const slidesMessage = tr("clio_stage_drop_inserted_floppy", mountedFileNames.length, embeddedChunks.length);
    setStatus(slidesMessage);
    pushSystemNotification(
      failures.length ? `${slidesMessage} ${tr("file_disk_failed_count", failures.length)} ${failureSummary}`.trim() : slidesMessage,
      { state: failures.length ? "failed" : "done", windowName: "clioStage", actionLabel: tr("open") }
    );
    window.AISystem6WindowManager.openWindow("clioStage");
    await window.AISystem6LazyLoader.ensureSlidesExportModule();
    await window.AISystem6SlidesExport?.generateMarpMarkdownAndOpenClioStage?.(({
      title: mountedFileNames.length === 1 ? mountedFileNames[0] : tr("mounted_text_disk"),
      markdown: joinDocMapSourceBlocks(mountedFileTexts),
      folder: window.AISystem6ProjectDisk.preferredFolderName(),
    }));
  } catch (error) {
    const message = isAbortError(error) ? tr("file_disk_canceled") : errorMessageOf(error);
    // textContent treats null and undefined as empty and strings anything else.
    ragStatusEl.textContent = message == null ? null : String(message);
    setStatus(message);
    pushSystemNotification(message, { state: "failed", windowName: "clioStage", actionLabel: tr("open") });
  } finally {
    clioStageViewportEl?.classList.remove("is-importing", "is-dragging");
    renderMountedTextDisk();
  }
}

// Assistant Activity derives model availability from the real runtime
// signals (cloud config / local LM Studio indicator) so its offline/idle
// states never invent a model.
window.AISystem6AssistantActivity?.setModelReadySource?.(() => {
  const cloudReady = typeof cloudConfig !== "undefined"
    && cloudConfig?.active
    && cloudConfig?.provider
    && typeof cloudCredentialReady === "function"
    && cloudCredentialReady();
  const localReady = typeof isLocalModelIndicatorReady === "function"
    && isLocalModelIndicatorReady();
  return cloudReady === true || localReady === true;
});

export function applyBootLaunchIntent() {
  const i = window.AISystem6LaunchIntent?.parse?.(bootSearch) || {};
  const linked = i.appearance && window.AISystem6Theme.getTheme(i.appearance);
  if (linked && linked.id !== getCurrentTheme()) {
    // A link to an appearance still in research previews it only where
    // ?debugTheme= would; anywhere else the saved appearance stays on screen.
    if (linked.releaseReady) applyTheme(linked.id, { persist: false, announce: false });
    else if (developmentPreviewAllowed) window.AISystem6Theme.previewExperimentalTheme(linked.id);
  }
  if (i.tour === "writing" && typeof window.AISystem6WriterGuide?.enterWriterMode === "function") {
    window.AISystem6WriterGuide.enterWriterMode();
  }
  const openCommand = i.open?.command;
  if (openCommand && typeof window.AISystem6Actions?.handleAction === "function") {
    setTimeout(() => window.AISystem6Actions.handleAction(openCommand), 0);
  }
  if (i.launch?.command) {
    setTimeout(() => runStandaloneLaunchIntent(i.launch), 0);
  }
  if (i.get) setTimeout(() => window.AISystem6LazyLoader.ensureGetMoreModule().then(() => window.AISystem6GetMore.openFromLink(i.get)).catch(() => {}), 0);
  if (i.data) loadClassicScriptOnce("app/dev/data-switch.js");
}

// Standalone launch links (1.0.52): open an external ?launch= route after the
// boot sequence. A route that belongs to the Writing view goes there; the rest
// name a desk app, so a session left in the Writing view moves to the desk for
// it. That move is the system's own call, not a question: the link is the
// visitor's click, nothing is closed, and the switch is transient, so the
// profile the writer chose still opens their manuscript next time. The window
// mode is applied afterwards.
export async function runStandaloneLaunchIntent(intent: { command?: string; profile?: unknown; fullscreen?: unknown; window?: unknown; [field: string]: unknown } | null | undefined): Promise<void> {
  if (!intent?.command || typeof window.AISystem6Actions?.handleAction !== "function") return;
  const inWritingView = typeof workspaceProfile !== "undefined" && workspaceProfile === "writing";
  if (intent.profile === "writing") {
    if (!inWritingView && typeof activateWorkspaceProfile === "function") {
      await activateWorkspaceProfile("writing", { openDefault: false, persist: false });
    }
  } else if (inWritingView && typeof activateWorkspaceProfile === "function") {
    await activateWorkspaceProfile("desktop", { openDefault: false, persist: false, transient: true });
    if (typeof setStatus === "function") setStatus(tr("launch_switched_to_desktop"));
  }
  await window.AISystem6Actions.handleAction(intent.command);
  if (!intent.fullscreen || typeof window.AISystem6WindowManager.maximizeWindow !== "function") return;
  // The command is lazily loaded: handleAction resolves once the module is
  // ready, but the window it opens can land one tick later. Poll briefly for
  // the launch route's own window so a modal that kept focus never lets us
  // zoom the wrong surface.
  const targetName = String(intent.window || "");
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const win = typeof window.AISystem6WindowManager?.getWindow === "function"
      ? window.AISystem6WindowManager.getWindow(targetName)
      : document.querySelector(`[data-window="${targetName}"]`);
    if (win && !win.classList.contains("is-hidden")) {
      window.AISystem6WindowManager.maximizeWindow((win as HTMLElement));
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

export function ensureLaunchIntentModule() {
  return window.AISystem6LaunchIntent
    ? Promise.resolve(true)
    : ensureLazySystemModule("app/core/launch-intent.js", "AISystem6LaunchIntentLoaded");
}

// The desk starts when this module is evaluated; the contracts' ESM host
// (tests/helpers/app-boot.mjs) sets AISystem6ViteEntry to start it itself,
// after it has published the modules' exports.
export function startDeskApp() {
  wireAppEvents();
  Promise.resolve(boot()).then(() => {
    if (document.body.dataset.appReady === "ready" && /[?&](?:open|launch|appearance|tour|data)=/i.test(bootSearch)) {
      ensureLaunchIntentModule().catch(() => {}).then(applyBootLaunchIntent);
    }
  });
}

if (!(window as Window & { AISystem6ViteEntry?: boolean }).AISystem6ViteEntry) {
  startDeskApp();
}


export function assignAboutStartup(value: typeof aboutStartup) {
  aboutStartup = value;
  return value;
}

export function assignActiveAbortController(value: typeof activeAbortController) {
  activeAbortController = value;
  return value;
}

export function assignActiveChatFileId(value: typeof activeChatFileId) {
  activeChatFileId = value;
  return value;
}

export function assignActiveChatModelIdentifier(value: typeof activeChatModelIdentifier) {
  activeChatModelIdentifier = value;
  return value;
}

export function assignActiveProjectId(value: typeof activeProjectId) {
  activeProjectId = value;
  return value;
}

export function assignActiveTextFileId(value: typeof activeTextFileId) {
  activeTextFileId = value;
  return value;
}

export function assignAppVersionInfo(value: typeof appVersionInfo) {
  appVersionInfo = value;
  return value;
}

export function assignCascadeOffset(value: typeof cascadeOffset) {
  cascadeOffset = value;
  return value;
}

export function assignClaimCitationContextItems(value: typeof claimCitationContextItems) {
  claimCitationContextItems = value;
  return value;
}

export function assignClioOnboardingCompleted(value: typeof clioOnboardingCompleted) {
  clioOnboardingCompleted = value;
  return value;
}

export function assignClioProviderPreference(value: typeof clioProviderPreference) {
  clioProviderPreference = value;
  return value;
}

export function assignClipboardSource(value: typeof clipboardSource) {
  clipboardSource = value;
  return value;
}

export function assignClipboardText(value: typeof clipboardText) {
  clipboardText = value;
  return value;
}

export function assignClipboardTranslationCreatedAt(value: typeof clipboardTranslationCreatedAt) {
  clipboardTranslationCreatedAt = value;
  return value;
}

export function assignClipboardTranslationLanguage(value: typeof clipboardTranslationLanguage) {
  clipboardTranslationLanguage = value;
  return value;
}

export function assignClipboardTranslationModel(value: typeof clipboardTranslationModel) {
  clipboardTranslationModel = value;
  return value;
}

export function assignClipboardTranslationSourceText(value: typeof clipboardTranslationSourceText) {
  clipboardTranslationSourceText = value;
  return value;
}

export function assignClipboardTranslationText(value: typeof clipboardTranslationText) {
  clipboardTranslationText = value;
  return value;
}

export function assignClipboardUpdatedAt(value: typeof clipboardUpdatedAt) {
  clipboardUpdatedAt = value;
  return value;
}

export function assignCloudConfig(value: typeof cloudConfig) {
  cloudConfig = value;
  return value;
}

export function assignCompressedConversationMemory(value: typeof compressedConversationMemory) {
  compressedConversationMemory = value;
  return value;
}

export function assignContextLengthByModel(value: typeof contextLengthByModel) {
  contextLengthByModel = value;
  return value;
}

export function assignContextLengthUserOverrides(value: typeof contextLengthUserOverrides) {
  contextLengthUserOverrides = value;
  return value;
}

export function assignContextMaxByModel(value: typeof contextMaxByModel) {
  contextMaxByModel = value;
  return value;
}

export function assignCurrentDocMap(value: typeof currentDocMap) {
  currentDocMap = value;
  return value;
}

export function assignCurrentLanguage(value: typeof currentLanguage) {
  currentLanguage = value;
  return value;
}

export function assignCurrentReaderClipCount(value: typeof currentReaderClipCount) {
  currentReaderClipCount = value;
  return value;
}

export function assignCurrentReaderPage(value: typeof currentReaderPage) {
  currentReaderPage = value;
  return value;
}

export function assignDictationInputTarget(value: typeof dictationInputTarget) {
  dictationInputTarget = value;
  return value;
}

export function assignDictationIntentDestination(value: typeof dictationIntentDestination) {
  dictationIntentDestination = value;
  return value;
}

export function assignEmbeddingModelCatalog(value: typeof embeddingModelCatalog) {
  embeddingModelCatalog = value;
  return value;
}

export function assignGuideSeen(value: typeof guideSeen) {
  guideSeen = value;
  return value;
}

export function assignIsPreparingProjectDisk(value: typeof isPreparingProjectDisk) {
  isPreparingProjectDisk = value;
  return value;
}

export function assignIsProjectMounted(value: typeof isProjectMounted) {
  isProjectMounted = value;
  return value;
}

export function assignLastAssistantText(value: typeof lastAssistantText) {
  lastAssistantText = value;
  return value;
}

export function assignLastClipScrapId(value: typeof lastClipScrapId) {
  lastClipScrapId = value;
  return value;
}

export function assignLastContextBudget(value: typeof lastContextBudget) {
  lastContextBudget = value;
  return value;
}

export function assignLastEditableRange(value: typeof lastEditableRange) {
  lastEditableRange = value;
  return value;
}

export function assignLastMigrationNote(value: typeof lastMigrationNote) {
  lastMigrationNote = value;
  return value;
}

export function assignLastModelMetrics(value: typeof lastModelMetrics) {
  lastModelMetrics = value;
  return value;
}

export function assignLastRetrievedContextItems(value: typeof lastRetrievedContextItems) {
  lastRetrievedContextItems = value;
  return value;
}

export function assignLastTextTarget(value: typeof lastTextTarget) {
  lastTextTarget = value;
  return value;
}

export function assignLastUserText(value: typeof lastUserText) {
  lastUserText = value;
  return value;
}

export function assignLocalLmStudioConnectionEnabled(value: typeof localLmStudioConnectionEnabled) {
  localLmStudioConnectionEnabled = value;
  return value;
}

export function assignLocalModelState(value: typeof localModelState) {
  localModelState = value;
  return value;
}

export function assignModelCatalog(value: typeof modelCatalog) {
  modelCatalog = value;
  return value;
}

export function assignMultiFinderSwitcherHintSeen(value: typeof multiFinderSwitcherHintSeen) {
  multiFinderSwitcherHintSeen = value;
  return value;
}

export function assignNotePadDestination(value: typeof notePadDestination) {
  notePadDestination = value;
  return value;
}

export function assignNotePadPageIndex(value: typeof notePadPageIndex) {
  notePadPageIndex = value;
  return value;
}

export function assignNotePadPages(value: typeof notePadPages) {
  notePadPages = value;
  return value;
}

export function assignPendingTeachTextSaveOptions(value: typeof pendingTeachTextSaveOptions) {
  pendingTeachTextSaveOptions = value;
  return value;
}

export function assignReviewDeskDirty(value: typeof reviewDeskDirty) {
  reviewDeskDirty = value;
  return value;
}

export function assignRuntimeEnvironment(value: typeof runtimeEnvironment) {
  runtimeEnvironment = value;
  return value;
}

export function assignSaveDeskStatePromise(value: typeof saveDeskStatePromise) {
  saveDeskStatePromise = value;
  return value;
}

export function assignSaveDialogMode(value: typeof saveDialogMode) {
  saveDialogMode = value;
  return value;
}

export function assignSelectedChatFileId(value: typeof selectedChatFileId) {
  selectedChatFileId = value;
  return value;
}

export function assignSelectedDesktopIconEl(value: typeof selectedDesktopIconEl) {
  selectedDesktopIconEl = value;
  return value;
}

export function assignSelectedDocMapNodeId(value: typeof selectedDocMapNodeId) {
  selectedDocMapNodeId = value;
  return value;
}

export function assignSelectedDocumentAnchorKey(value: typeof selectedDocumentAnchorKey) {
  selectedDocumentAnchorKey = value;
  return value;
}

export function assignSelectedDocumentFolderId(value: typeof selectedDocumentFolderId) {
  selectedDocumentFolderId = value;
  return value;
}

export function assignSelectedDraftIndex(value: typeof selectedDraftIndex) {
  selectedDraftIndex = value;
  return value;
}

export function assignSelectedFindPathIndex(value: typeof selectedFindPathIndex) {
  selectedFindPathIndex = value;
  return value;
}

export function assignSelectedFolderId(value: typeof selectedFolderId) {
  selectedFolderId = value;
  return value;
}

export function assignSelectedImportFiles(value: typeof selectedImportFiles) {
  selectedImportFiles = value;
  return value;
}

export function assignSelectedMountedFile(value: typeof selectedMountedFile) {
  selectedMountedFile = value;
  return value;
}

export function assignSelectedProjectBackupFile(value: typeof selectedProjectBackupFile) {
  selectedProjectBackupFile = value;
  return value;
}

export function assignSelectedProjectCdItemId(value: typeof selectedProjectCdItemId) {
  selectedProjectCdItemId = value;
  return value;
}

export function assignSelectedProjectId(value: typeof selectedProjectId) {
  selectedProjectId = value;
  return value;
}

export function assignSelectedProjectReferenceId(value: typeof selectedProjectReferenceId) {
  selectedProjectReferenceId = value;
  return value;
}

export function assignSelectedProjectRootItemId(value: typeof selectedProjectRootItemId) {
  selectedProjectRootItemId = value;
  return value;
}

export function assignSelectedScrapId(value: typeof selectedScrapId) {
  selectedScrapId = value;
  return value;
}

export function assignSelectedSystemHelpGroup(value: typeof selectedSystemHelpGroup) {
  selectedSystemHelpGroup = value;
  return value;
}

export function assignSettingsSaveTimer(value: typeof settingsSaveTimer) {
  settingsSaveTimer = value;
  return value;
}

export function assignSideAskAnchorAppId(value: typeof sideAskAnchorAppId) {
  sideAskAnchorAppId = value;
  return value;
}

export function assignSideAskAnchorOwnerAppId(value: typeof sideAskAnchorOwnerAppId) {
  sideAskAnchorOwnerAppId = value;
  return value;
}

export function assignSideAskEnabled(value: typeof sideAskEnabled) {
  sideAskEnabled = value;
  return value;
}

export function assignStartupEnvironment(value: typeof startupEnvironment) {
  startupEnvironment = value;
  return value;
}

export function assignStartupOpenMode(value: typeof startupOpenMode) {
  startupOpenMode = value;
  return value;
}

export function assignStartupOpenedWindowNames(value: typeof startupOpenedWindowNames) {
  startupOpenedWindowNames = value;
  return value;
}

export function assignStartupProjectId(value: typeof startupProjectId) {
  startupProjectId = value;
  return value;
}

export function assignStartupProjectPinned(value: typeof startupProjectPinned) {
  startupProjectPinned = value;
  return value;
}

export function assignStartupSelectedApplicationAction(value: typeof startupSelectedApplicationAction) {
  startupSelectedApplicationAction = value;
  return value;
}

export function assignStartupSelectedApplicationName(value: typeof startupSelectedApplicationName) {
  startupSelectedApplicationName = value;
  return value;
}

export function assignStyleSheetFindings(value: typeof styleSheetFindings) {
  styleSheetFindings = value;
  return value;
}

export function assignStyleSheetSourceOffset(value: typeof styleSheetSourceOffset) {
  styleSheetSourceOffset = value;
  return value;
}

export function assignTeachTextDocumentRole(value: typeof teachTextDocumentRole) {
  teachTextDocumentRole = value;
  return value;
}

export function assignTeachTextFileLabel(value: typeof teachTextFileLabel) {
  teachTextFileLabel = value;
  return value;
}

export function assignTeachTextWorkflowState(value: typeof teachTextWorkflowState) {
  teachTextWorkflowState = value;
  return value;
}

export function assignTinyShellLegacyKeyPending(value: typeof tinyShellLegacyKeyPending) {
  tinyShellLegacyKeyPending = value;
  return value;
}

export function assignTodoDaItems(value: typeof todoDaItems) {
  todoDaItems = value;
  return value;
}

export function assignTopZ(value: typeof topZ) {
  topZ = value;
  return value;
}

export function assignUnreadSystemNotifications(value: typeof unreadSystemNotifications) {
  unreadSystemNotifications = value;
  return value;
}

export function assignWaitTimer(value: typeof waitTimer) {
  waitTimer = value;
  return value;
}

export function assignWriterMode(value: typeof writerMode) {
  writerMode = value;
  return value;
}

export function assignWritingToolsViewMode(value: typeof writingToolsViewMode) {
  writingToolsViewMode = value;
  return value;
}

// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
export function assignSelectedSystemHelpEntryId(value: typeof selectedSystemHelpEntryId) {
  selectedSystemHelpEntryId = value;
  return value;
}

export function assignFileInfoItem(value: typeof fileInfoItem) {
  fileInfoItem = value;
  return value;
}

export function assignSelectedScrapStack(value: typeof selectedScrapStack) {
  selectedScrapStack = value;
  return value;
}

export function assignSelectedFindFileIndex(value: typeof selectedFindFileIndex) {
  selectedFindFileIndex = value;
  return value;
}

export function assignSelectedStaticFinderWindowName(value: typeof selectedStaticFinderWindowName) {
  selectedStaticFinderWindowName = value;
  return value;
}

export function assignSelectedStaticFinderAction(value: typeof selectedStaticFinderAction) {
  selectedStaticFinderAction = value;
  return value;
}

export function assignApplicationsFinderPath(value: typeof applicationsFinderPath) {
  applicationsFinderPath = value;
  return value;
}

export function assignSystemFinderPath(value: typeof systemFinderPath) {
  systemFinderPath = value;
  return value;
}

export function assignPreviewedProjectBackup(value: typeof previewedProjectBackup) {
  previewedProjectBackup = value;
  return value;
}

export function assignPageSetupSettings(value: typeof pageSetupSettings) {
  pageSetupSettings = value;
  return value;
}

export function assignPuzzleTiles(value: typeof puzzleTiles) {
  puzzleTiles = value;
  return value;
}

export function assignPuzzleMoves(value: typeof puzzleMoves) {
  puzzleMoves = value;
  return value;
}

export function assignReviewDeskScrollSyncing(value: typeof reviewDeskScrollSyncing) {
  reviewDeskScrollSyncing = value;
  return value;
}

export function assignScrapTranslationViewMode(value: typeof scrapTranslationViewMode) {
  scrapTranslationViewMode = value;
  return value;
}

export function assignShowingScrapTranslation(value: typeof showingScrapTranslation) {
  showingScrapTranslation = value;
  return value;
}

export function assignTeachTextLastExportKind(value: typeof teachTextLastExportKind) {
  teachTextLastExportKind = value;
  return value;
}

export function assignTeachTextLastExportAt(value: typeof teachTextLastExportAt) {
  teachTextLastExportAt = value;
  return value;
}

export function assignTeachTextLastExportSnapshot(value: typeof teachTextLastExportSnapshot) {
  teachTextLastExportSnapshot = value;
  return value;
}

export function assignTeachTextTabSaveTimer(value: typeof teachTextTabSaveTimer) {
  teachTextTabSaveTimer = value;
  return value;
}

export function assignTeachTextPreviewState(value: typeof teachTextPreviewState) {
  teachTextPreviewState = value;
  return value;
}

export function assignWritingBellMode(value: typeof writingBellMode) {
  writingBellMode = value;
  return value;
}

export function assignWritingBellRunning(value: typeof writingBellRunning) {
  writingBellRunning = value;
  return value;
}

export function assignWritingBellRemaining(value: typeof writingBellRemaining) {
  writingBellRemaining = value;
  return value;
}

export function assignWritingBellDurations(value: typeof writingBellDurations) {
  writingBellDurations = value;
  return value;
}

export function assignWritingBellEndsAt(value: typeof writingBellEndsAt) {
  writingBellEndsAt = value;
  return value;
}

export function assignWritingBellTimer(value: typeof writingBellTimer) {
  writingBellTimer = value;
  return value;
}

exposeDeskGlobals({
  get aboutStartup() { return aboutStartup; },
  set aboutStartup(value) { aboutStartup = value; },
  get activeAbortController() { return activeAbortController; },
  set activeAbortController(value) { activeAbortController = value; },
  get activeChatFileId() { return activeChatFileId; },
  set activeChatFileId(value) { activeChatFileId = value; },
  get activeChatModelIdentifier() { return activeChatModelIdentifier; },
  set activeChatModelIdentifier(value) { activeChatModelIdentifier = value; },
  get activeProjectId() { return activeProjectId; },
  set activeProjectId(value) { activeProjectId = value; },
  get activeTextFileId() { return activeTextFileId; },
  set activeTextFileId(value) { activeTextFileId = value; },
  get appVersionInfo() { return appVersionInfo; },
  set appVersionInfo(value) { appVersionInfo = value; },
  get applicationsFinderPath() { return applicationsFinderPath; },
  set applicationsFinderPath(value) { applicationsFinderPath = value; },
  get applicationsFolderCurrentLabel() { return applicationsFolderCurrentLabel; },
  get applyDesktopViewMode() { return applyDesktopViewMode; },
  get applyLanguage() { return applyLanguage; },
  get applyTheme() { return applyTheme; },
  get calculatorDisplay() { return calculatorDisplay; },
  get calculatorKeys() { return calculatorKeys; },
  get chatFiles() { return chatFiles; },
  get chatFolders() { return chatFolders; },
  get claimResultsEl() { return claimResultsEl; },
  get claimSectionMetaEl() { return claimSectionMetaEl; },
  get claimSectionNextButton() { return claimSectionNextButton; },
  get claimSectionPreviousButton() { return claimSectionPreviousButton; },
  get claimSectionSelectEl() { return claimSectionSelectEl; },
  get clearButton() { return clearButton; },
  get clioChartMinSourceChars() { return clioChartMinSourceChars; },
  get clioOnboardingCompleted() { return clioOnboardingCompleted; },
  set clioOnboardingCompleted(value) { clioOnboardingCompleted = value; },
  get clipboardClearButton() { return clipboardClearButton; },
  get clipboardDocMapButton() { return clipboardDocMapButton; },
  get clipboardInsertButton() { return clipboardInsertButton; },
  get clipboardMetaEl() { return clipboardMetaEl; },
  get clipboardSource() { return clipboardSource; },
  set clipboardSource(value) { clipboardSource = value; },
  get clipboardText() { return clipboardText; },
  set clipboardText(value) { clipboardText = value; },
  get clipboardTextInput() { return clipboardTextInput; },
  get clipboardTranslateButton() { return clipboardTranslateButton; },
  get clipboardTranslationAssistantButton() { return clipboardTranslationAssistantButton; },
  get clipboardTranslationCreatedAt() { return clipboardTranslationCreatedAt; },
  set clipboardTranslationCreatedAt(value) { clipboardTranslationCreatedAt = value; },
  get clipboardTranslationLanguage() { return clipboardTranslationLanguage; },
  set clipboardTranslationLanguage(value) { clipboardTranslationLanguage = value; },
  get clipboardTranslationModel() { return clipboardTranslationModel; },
  set clipboardTranslationModel(value) { clipboardTranslationModel = value; },
  get clipboardTranslationPanel() { return clipboardTranslationPanel; },
  get clipboardTranslationScrapbookButton() { return clipboardTranslationScrapbookButton; },
  get clipboardTranslationSourceText() { return clipboardTranslationSourceText; },
  set clipboardTranslationSourceText(value) { clipboardTranslationSourceText = value; },
  get clipboardTranslationTeachTextButton() { return clipboardTranslationTeachTextButton; },
  get clipboardTranslationText() { return clipboardTranslationText; },
  set clipboardTranslationText(value) { clipboardTranslationText = value; },
  get clipboardTranslationTextInput() { return clipboardTranslationTextInput; },
  get clipboardUpdatedAt() { return clipboardUpdatedAt; },
  set clipboardUpdatedAt(value) { clipboardUpdatedAt = value; },
  get cloudConfig() { return cloudConfig; },
  set cloudConfig(value) { cloudConfig = value; },
  get cloudCredentialMode() { return cloudCredentialMode; },
  get cloudCredentialReady() { return cloudCredentialReady; },
  get cloudCredentialTransportFields() { return cloudCredentialTransportFields; },
  get cloudRuntimeApiKey() { return cloudRuntimeApiKey; },
  set cloudRuntimeApiKey(value) { cloudRuntimeApiKey = value; },
  get contextLengthInput() { return contextLengthInput; },
  get controlStripDisableButton() { return controlStripDisableButton; },
  get controlStripEnableButton() { return controlStripEnableButton; },
  get controlStripHotkeyInput() { return controlStripHotkeyInput; },
  get controlStripModuleList() { return controlStripModuleList; },
  get controlStripMoveDownButton() { return controlStripMoveDownButton; },
  get controlStripMoveUpButton() { return controlStripMoveUpButton; },
  get controlStripShowInput() { return controlStripShowInput; },
  get conversation() { return conversation; },
  get currentDocMap() { return currentDocMap; },
  set currentDocMap(value) { currentDocMap = value; },
  get currentLanguage() { return currentLanguage; },
  set currentLanguage(value) { currentLanguage = value; },
  get currentReaderClipCount() { return currentReaderClipCount; },
  set currentReaderClipCount(value) { currentReaderClipCount = value; },
  get currentReaderPage() { return currentReaderPage; },
  set currentReaderPage(value) { currentReaderPage = value; },
  get defaultOutlineSection() { return defaultOutlineSection; },
  get deleteScrapButton() { return deleteScrapButton; },
  get dictionaryMaxSelectionChars() { return dictionaryMaxSelectionChars; },
  get dictionaryQueryInput() { return dictionaryQueryInput; },
  get dictionaryRecentEl() { return dictionaryRecentEl; },
  get dictionaryResultEl() { return dictionaryResultEl; },
  get dictionarySourceEl() { return dictionarySourceEl; },
  get dictionaryTermEl() { return dictionaryTermEl; },
  get docMapAskForm() { return docMapAskForm; },
  get docMapAskHkrrButton() { return docMapAskHkrrButton; },
  get docMapCommandMenu() { return docMapCommandMenu; },
  get docMapCommandSummary() { return docMapCommandSummary; },
  get docMapCountEl() { return docMapCountEl; },
  get docMapDropZoneEl() { return docMapDropZoneEl; },
  get docMapFitViewButton() { return docMapFitViewButton; },
  get docMapFocusRootButton() { return docMapFocusRootButton; },
  get docMapInsertOutlineButton() { return docMapInsertOutlineButton; },
  get docMapLayoutButtons() { return docMapLayoutButtons; },
  get docMapLayoutToggleButton() { return docMapLayoutToggleButton; },
  get docMapMinDocumentChars() { return docMapMinDocumentChars; },
  get docMapPrintPdfButton() { return docMapPrintPdfButton; },
  get docMapSaveButton() { return docMapSaveButton; },
  get docMapSendQuestionButton() { return docMapSendQuestionButton; },
  get docMapTabsEl() { return docMapTabsEl; },
  get docMapTreeEl() { return docMapTreeEl; },
  get docMapZoomInButton() { return docMapZoomInButton; },
  get docMapZoomOutButton() { return docMapZoomOutButton; },
  get documentIconGridEl() { return documentIconGridEl; },
  get documentsCountEl() { return documentsCountEl; },
  get documentsFolderLabelEl() { return documentsFolderLabelEl; },
  get documentsUpButton() { return documentsUpButton; },
  get draftBodyInput() { return draftBodyInput; },
  get draftCountEl() { return draftCountEl; },
  get draftSectionLabelEl() { return draftSectionLabelEl; },
  get draftSectionSelectEl() { return draftSectionSelectEl; },
  get endpointInput() { return endpointInput; },
  get ensureSystemDictionaryData() { return ensureSystemDictionaryData; },
  get excludedContextKeys() { return excludedContextKeys; },
  get fileDiskImportController() { return fileDiskImportController; },
  set fileDiskImportController(value) { fileDiskImportController = value; },
  get fileInfoCommentsEl() { return fileInfoCommentsEl; },
  get fileInfoContextEl() { return fileInfoContextEl; },
  get fileInfoCreatedEl() { return fileInfoCreatedEl; },
  get fileInfoDescriptionEl() { return fileInfoDescriptionEl; },
  get fileInfoDescriptionLabelEl() { return fileInfoDescriptionLabelEl; },
  get fileInfoDownloadMarkdownButton() { return fileInfoDownloadMarkdownButton; },
  get fileInfoFolderEl() { return fileInfoFolderEl; },
  get fileInfoIconEl() { return fileInfoIconEl; },
  get fileInfoItem() { return fileInfoItem; },
  set fileInfoItem(value) { fileInfoItem = value; },
  get fileInfoKindEl() { return fileInfoKindEl; },
  get fileInfoLocationEl() { return fileInfoLocationEl; },
  get fileInfoModifiedEl() { return fileInfoModifiedEl; },
  get fileInfoNameEl() { return fileInfoNameEl; },
  get fileInfoSizeEl() { return fileInfoSizeEl; },
  get fileInfoSourceEl() { return fileInfoSourceEl; },
  get fileInfoStationeryEl() { return fileInfoStationeryEl; },
  get findFileCountEl() { return findFileCountEl; },
  get findFileQueryInput() { return findFileQueryInput; },
  get findFileResults() { return findFileResults; },
  get findFileResultsEl() { return findFileResultsEl; },
  get findFileScopeEl() { return findFileScopeEl; },
  get findPathCountEl() { return findPathCountEl; },
  get findPathLimitInput() { return findPathLimitInput; },
  get findPathProviderEl() { return findPathProviderEl; },
  get findPathQueryInput() { return findPathQueryInput; },
  get findPathResults() { return findPathResults; },
  get findPathResultsEl() { return findPathResultsEl; },
  get findPathSummaryEl() { return findPathSummaryEl; },
  get finderContainerWindowNames() { return finderContainerWindowNames; },
  get fluidMotion() { return fluidMotion; },
  get folderSuggestionsEl() { return folderSuggestionsEl; },
  get getAppBuildInfo() { return getAppBuildInfo; },
  get getApplicationsFolderPathDefinition() { return getApplicationsFolderPathDefinition; },
  get getApplicationsItems() { return getApplicationsItems; },
  get getCurrentTheme() { return getCurrentTheme; },
  get getDefaultProjectName() { return getDefaultProjectName; },
  get getLocalModelDisplayName() { return getLocalModelDisplayName; },
  get getLocalModelRequestName() { return getLocalModelRequestName; },
  get getStartupDiskItems() { return getStartupDiskItems; },
  get getStaticFinderItems() { return getStaticFinderItems; },
  get getSystemFolderPathDefinition() { return getSystemFolderPathDefinition; },
  get guideSeen() { return guideSeen; },
  set guideSeen(value) { guideSeen = value; },
  get importCandidates() { return importCandidates; },
  get importClioStageDroppedFiles() { return importClioStageDroppedFiles; },
  get importDocMapDroppedFiles() { return importDocMapDroppedFiles; },
  get importDocumentsButton() { return importDocumentsButton; },
  get importFilesButton() { return importFilesButton; },
  get importPreviewEl() { return importPreviewEl; },
  get importProjectBackupButton() { return importProjectBackupButton; },
  get importerModeInput() { return importerModeInput; },
  get importerStatusEl() { return importerStatusEl; },
  get indexFilesButton() { return indexFilesButton; },
  get infoFileCountEl() { return infoFileCountEl; },
  get infoFinderObjectsBlockEl() { return infoFinderObjectsBlockEl; },
  get infoProjectCreatedEl() { return infoProjectCreatedEl; },
  get infoProjectModifiedEl() { return infoProjectModifiedEl; },
  get infoProjectNameEl() { return infoProjectNameEl; },
  get infoRefCountEl() { return infoRefCountEl; },
  get infoScrapCountEl() { return infoScrapCountEl; },
  get infoWordCountEl() { return infoWordCountEl; },
  get initSystemSelectControls() { return initSystemSelectControls; },
  get insertFilesIntoFileFloppy() { return insertFilesIntoFileFloppy; },
  get insertScrapButton() { return insertScrapButton; },
  get isProjectMounted() { return isProjectMounted; },
  set isProjectMounted(value) { isProjectMounted = value; },
  get isStartupApplicationItem() { return isStartupApplicationItem; },
  get isSubscriptionCloudProvider() { return isSubscriptionCloudProvider; },
  get lastContextBudget() { return lastContextBudget; },
  set lastContextBudget(value) { lastContextBudget = value; },
  get lastRetrievedContextItems() { return lastRetrievedContextItems; },
  set lastRetrievedContextItems(value) { lastRetrievedContextItems = value; },
  get lastTextTarget() { return lastTextTarget; },
  set lastTextTarget(value) { lastTextTarget = value; },
  get loadModelButton() { return loadModelButton; },
  get localModelState() { return localModelState; },
  set localModelState(value) { localModelState = value; },
  get makeDocMapFromMountedFileDrop() { return makeDocMapFromMountedFileDrop; },
  get memoryCardPairs() { return memoryCardPairs; },
  get memoryCardsBoardEl() { return memoryCardsBoardEl; },
  get memoryCardsMovesEl() { return memoryCardsMovesEl; },
  get memoryCardsStatusEl() { return memoryCardsStatusEl; },
  get memoryCardsTimeEl() { return memoryCardsTimeEl; },
  get messagesEl() { return messagesEl; },
  get modelInput() { return modelInput; },
  get mountedTextDisk() { return mountedTextDisk; },
  get mountedTextDiskEl() { return mountedTextDiskEl; },
  get notePadDestination() { return notePadDestination; },
  set notePadDestination(value) { notePadDestination = value; },
  get notePadNextButton() { return notePadNextButton; },
  get notePadPageIndex() { return notePadPageIndex; },
  set notePadPageIndex(value) { notePadPageIndex = value; },
  get notePadPageLabelEl() { return notePadPageLabelEl; },
  get notePadPages() { return notePadPages; },
  set notePadPages(value) { notePadPages = value; },
  get notePadPrevButton() { return notePadPrevButton; },
  get notePadTextInput() { return notePadTextInput; },
  get notificationCenterListEl() { return notificationCenterListEl; },
  get notificationCenterSummaryEl() { return notificationCenterSummaryEl; },
  get ocrEngineInput() { return ocrEngineInput; },
  get openScrapSourceButton() { return openScrapSourceButton; },
  get openTransientFilePicker() { return openTransientFilePicker; },
  get outlineContentEl() { return outlineContentEl; },
  get outlinePreviewEl() { return outlinePreviewEl; },
  get outlineTreeEl() { return outlineTreeEl; },
  get pageSetupInputs() { return pageSetupInputs; },
  get pageSetupSettings() { return pageSetupSettings; },
  set pageSetupSettings(value) { pageSetupSettings = value; },
  get previewedProjectBackup() { return previewedProjectBackup; },
  set previewedProjectBackup(value) { previewedProjectBackup = value; },
  get printDirectoryMetaEl() { return printDirectoryMetaEl; },
  get printDirectoryPreviewEl() { return printDirectoryPreviewEl; },
  get printDirectorySourceEl() { return printDirectorySourceEl; },
  get printableDirectoryWindowNames() { return printableDirectoryWindowNames; },
  get projectBackupPreviewEl() { return projectBackupPreviewEl; },
  get projectCdItems() { return projectCdItems; },
  get projectDiskCountEl() { return projectDiskCountEl; },
  get projectDiskGridEl() { return projectDiskGridEl; },
  get projectDiskNameInput() { return projectDiskNameInput; },
  get projectDiskPathEl() { return projectDiskPathEl; },
  get projectDiskUpButton() { return projectDiskUpButton; },
  get projectDisplayName() { return projectDisplayName; },
  get projectReferences() { return projectReferences; },
  get projects() { return projects; },
  get promptInput() { return promptInput; },
  get puzzleBoardEl() { return puzzleBoardEl; },
  get puzzleMoves() { return puzzleMoves; },
  set puzzleMoves(value) { puzzleMoves = value; },
  get puzzleMovesEl() { return puzzleMovesEl; },
  get puzzleStatusEl() { return puzzleStatusEl; },
  get puzzleTiles() { return puzzleTiles; },
  set puzzleTiles(value) { puzzleTiles = value; },
  get questionCountEl() { return questionCountEl; },
  get questionManuscriptTitleEl() { return questionManuscriptTitleEl; },
  get questionSheetBodyInput() { return questionSheetBodyInput; },
  get questionSheetPreviewEl() { return questionSheetPreviewEl; },
  get ragChunks() { return ragChunks; },
  get ragStatusEl() { return ragStatusEl; },
  get readerAskForm() { return readerAskForm; },
  get readerClipButton() { return readerClipButton; },
  get readerClipTranslateButton() { return readerClipTranslateButton; },
  get readerContentEl() { return readerContentEl; },
  get readerDocMapButton() { return readerDocMapButton; },
  get readerFetchButton() { return readerFetchButton; },
  get readerFindSourcesButton() { return readerFindSourcesButton; },
  get readerOpenClioStageButton() { return readerOpenClioStageButton; },
  get readerQuestionInput() { return readerQuestionInput; },
  get readerSendManuscriptButton() { return readerSendManuscriptButton; },
  get readerSplitHandleEl() { return readerSplitHandleEl; },
  get readerStatusEl() { return readerStatusEl; },
  get readerTabsEl() { return readerTabsEl; },
  get readerTitleEl() { return readerTitleEl; },
  get readerUrlDisplayEl() { return readerUrlDisplayEl; },
  get readerUrlInput() { return readerUrlInput; },
  get readerWorkspaceEl() { return readerWorkspaceEl; },
  get rebuildMinSourceChars() { return rebuildMinSourceChars; },
  get refreshSystemSelectControl() { return refreshSystemSelectControl; },
  get refreshSystemSelectControls() { return refreshSystemSelectControls; },
  get reviewDeskBodyInput() { return reviewDeskBodyInput; },
  get reviewDeskDirty() { return reviewDeskDirty; },
  set reviewDeskDirty(value) { reviewDeskDirty = value; },
  get reviewDeskEmptyNoteEl() { return reviewDeskEmptyNoteEl; },
  get reviewDeskPreviewEl() { return reviewDeskPreviewEl; },
  get reviewDeskScrollSyncing() { return reviewDeskScrollSyncing; },
  set reviewDeskScrollSyncing(value) { reviewDeskScrollSyncing = value; },
  get reviewDeskSplitterEl() { return reviewDeskSplitterEl; },
  get reviewSectionSelectEl() { return reviewSectionSelectEl; },
  get reviewStatusTitleEl() { return reviewStatusTitleEl; },
  get saveDialogMode() { return saveDialogMode; },
  set saveDialogMode(value) { saveDialogMode = value; },
  get scrapBodyInput() { return scrapBodyInput; },
  get scrapCountEl() { return scrapCountEl; },
  get scrapListEl() { return scrapListEl; },
  get scrapSelectionCountEl() { return scrapSelectionCountEl; },
  get scrapSourceInfoEl() { return scrapSourceInfoEl; },
  get scrapStackSelect() { return scrapStackSelect; },
  get scrapTagsEl() { return scrapTagsEl; },
  get scrapTitleDisplay() { return scrapTitleDisplay; },
  get scrapTranslationViewMode() { return scrapTranslationViewMode; },
  set scrapTranslationViewMode(value) { scrapTranslationViewMode = value; },
  get scrapbookAskForm() { return scrapbookAskForm; },
  get scrapbookPageNextButton() { return scrapbookPageNextButton; },
  get scrapbookPagePositionEl() { return scrapbookPagePositionEl; },
  get scrapbookPagePreviousButton() { return scrapbookPagePreviousButton; },
  get scrapbookPageTrackEl() { return scrapbookPageTrackEl; },
  get scrapbookQuestionInput() { return scrapbookQuestionInput; },
  get scraps() { return scraps; },
  get searchProviderInput() { return searchProviderInput; },
  get selectedChatFileId() { return selectedChatFileId; },
  set selectedChatFileId(value) { selectedChatFileId = value; },
  get selectedDocMapNodeId() { return selectedDocMapNodeId; },
  set selectedDocMapNodeId(value) { selectedDocMapNodeId = value; },
  get selectedDocumentFolderId() { return selectedDocumentFolderId; },
  set selectedDocumentFolderId(value) { selectedDocumentFolderId = value; },
  get selectedDocumentItemKeys() { return selectedDocumentItemKeys; },
  get selectedDraftIndex() { return selectedDraftIndex; },
  set selectedDraftIndex(value) { selectedDraftIndex = value; },
  get selectedFindFileIndex() { return selectedFindFileIndex; },
  set selectedFindFileIndex(value) { selectedFindFileIndex = value; },
  get selectedFindPathIndex() { return selectedFindPathIndex; },
  set selectedFindPathIndex(value) { selectedFindPathIndex = value; },
  get selectedFolderId() { return selectedFolderId; },
  set selectedFolderId(value) { selectedFolderId = value; },
  get selectedMountedFile() { return selectedMountedFile; },
  set selectedMountedFile(value) { selectedMountedFile = value; },
  get selectedMountedFileNames() { return selectedMountedFileNames; },
  get selectedProjectCdItemId() { return selectedProjectCdItemId; },
  set selectedProjectCdItemId(value) { selectedProjectCdItemId = value; },
  get selectedProjectId() { return selectedProjectId; },
  set selectedProjectId(value) { selectedProjectId = value; },
  get selectedProjectLabelEl() { return selectedProjectLabelEl; },
  get selectedProjectReferenceId() { return selectedProjectReferenceId; },
  set selectedProjectReferenceId(value) { selectedProjectReferenceId = value; },
  get selectedProjectRootItemId() { return selectedProjectRootItemId; },
  set selectedProjectRootItemId(value) { selectedProjectRootItemId = value; },
  get selectedScrapId() { return selectedScrapId; },
  set selectedScrapId(value) { selectedScrapId = value; },
  get selectedScrapIds() { return selectedScrapIds; },
  get selectedScrapStack() { return selectedScrapStack; },
  set selectedScrapStack(value) { selectedScrapStack = value; },
  get selectedStaticFinderAction() { return selectedStaticFinderAction; },
  set selectedStaticFinderAction(value) { selectedStaticFinderAction = value; },
  get selectedStaticFinderWindowName() { return selectedStaticFinderWindowName; },
  set selectedStaticFinderWindowName(value) { selectedStaticFinderWindowName = value; },
  get selectedSystemHelpEntryId() { return selectedSystemHelpEntryId; },
  set selectedSystemHelpEntryId(value) { selectedSystemHelpEntryId = value; },
  get selectedSystemHelpGroup() { return selectedSystemHelpGroup; },
  set selectedSystemHelpGroup(value) { selectedSystemHelpGroup = value; },
  get setControlLoading() { return setControlLoading; },
  get setStartupSelectedApplication() { return setStartupSelectedApplication; },
  get showingScrapTranslation() { return showingScrapTranslation; },
  set showingScrapTranslation(value) { showingScrapTranslation = value; },
  get sideAskEnabled() { return sideAskEnabled; },
  set sideAskEnabled(value) { sideAskEnabled = value; },
  get spineFileFloppyButtonEl() { return spineFileFloppyButtonEl; },
  get startupSelectedApplicationAction() { return startupSelectedApplicationAction; },
  set startupSelectedApplicationAction(value) { startupSelectedApplicationAction = value; },
  get startupSelectedApplicationName() { return startupSelectedApplicationName; },
  set startupSelectedApplicationName(value) { startupSelectedApplicationName = value; },
  get startupSelectedItemsLabelEl() { return startupSelectedItemsLabelEl; },
  get storageVersion() { return storageVersion; },
  get styleSectionMetaEl() { return styleSectionMetaEl; },
  get styleSectionNextButton() { return styleSectionNextButton; },
  get styleSectionPreviousButton() { return styleSectionPreviousButton; },
  get styleSectionSelectEl() { return styleSectionSelectEl; },
  get styleSheetCountEl() { return styleSheetCountEl; },
  get styleSheetResultsEl() { return styleSheetResultsEl; },
  get syncPromptPlaceholder() { return syncPromptPlaceholder; },
  get syncRovingTabStops() { return syncRovingTabStops; },
  get synthesizeFindPathButton() { return synthesizeFindPathButton; },
  get systemDictionaryEntries() { return systemDictionaryEntries; },
  set systemDictionaryEntries(value) { systemDictionaryEntries = value; },
  get systemFinderPath() { return systemFinderPath; },
  set systemFinderPath(value) { systemFinderPath = value; },
  get systemFolderCurrentLabel() { return systemFolderCurrentLabel; },
  get systemHelpCountEl() { return systemHelpCountEl; },
  get systemHelpDetailEl() { return systemHelpDetailEl; },
  get systemHelpGroupSelect() { return systemHelpGroupSelect; },
  get systemHelpListEl() { return systemHelpListEl; },
  get systemHelpQueryInput() { return systemHelpQueryInput; },
  get systemHelpScopeEl() { return systemHelpScopeEl; },
  get systemNotifications() { return systemNotifications; },
  get teachTextAttachmentDocumentEl() { return teachTextAttachmentDocumentEl; },
  get teachTextAttachmentsCountEl() { return teachTextAttachmentsCountEl; },
  get teachTextAttachmentsListEl() { return teachTextAttachmentsListEl; },
  get teachTextBodyInput() { return teachTextBodyInput; },
  get teachTextBoundaryEl() { return teachTextBoundaryEl; },
  get teachTextDocumentRole() { return teachTextDocumentRole; },
  set teachTextDocumentRole(value) { teachTextDocumentRole = value; },
  get teachTextDownloadBilingualButton() { return teachTextDownloadBilingualButton; },
  get teachTextExportStateEl() { return teachTextExportStateEl; },
  get teachTextFileLabel() { return teachTextFileLabel; },
  set teachTextFileLabel(value) { teachTextFileLabel = value; },
  get teachTextFolderInput() { return teachTextFolderInput; },
  get teachTextLastExportAt() { return teachTextLastExportAt; },
  set teachTextLastExportAt(value) { teachTextLastExportAt = value; },
  get teachTextLastExportKind() { return teachTextLastExportKind; },
  set teachTextLastExportKind(value) { teachTextLastExportKind = value; },
  get teachTextLastExportSnapshot() { return teachTextLastExportSnapshot; },
  set teachTextLastExportSnapshot(value) { teachTextLastExportSnapshot = value; },
  get teachTextModeStateEl() { return teachTextModeStateEl; },
  get teachTextNameInput() { return teachTextNameInput; },
  get teachTextPreviewEl() { return teachTextPreviewEl; },
  get teachTextPreviewState() { return teachTextPreviewState; },
  set teachTextPreviewState(value) { teachTextPreviewState = value; },
  get teachTextSeeAsChartButton() { return teachTextSeeAsChartButton; },
  get teachTextSelectionStateEl() { return teachTextSelectionStateEl; },
  get teachTextSourceCountEl() { return teachTextSourceCountEl; },
  get teachTextStatusEl() { return teachTextStatusEl; },
  get teachTextTabSaveTimer() { return teachTextTabSaveTimer; },
  set teachTextTabSaveTimer(value) { teachTextTabSaveTimer = value; },
  get teachTextTabsEl() { return teachTextTabsEl; },
  get teachTextTitleEl() { return teachTextTitleEl; },
  get teachTextTogglePreviewButton() { return teachTextTogglePreviewButton; },
  get teachTextWorkflowState() { return teachTextWorkflowState; },
  set teachTextWorkflowState(value) { teachTextWorkflowState = value; },
  get textDiskCountEl() { return textDiskCountEl; },
  get textDiskGridEl() { return textDiskGridEl; },
  get todoDaItems() { return todoDaItems; },
  set todoDaItems(value) { todoDaItems = value; },
  get toggleScrapTranslationButton() { return toggleScrapTranslationButton; },
  get translationPadClearButton() { return translationPadClearButton; },
  get translationPadResultInput() { return translationPadResultInput; },
  get translationPadSendButton() { return translationPadSendButton; },
  get translationPadSourceInput() { return translationPadSourceInput; },
  get translationPadStatusEl() { return translationPadStatusEl; },
  get translationPadTargetEl() { return translationPadTargetEl; },
  get translationPadTranslateButton() { return translationPadTranslateButton; },
  get translations() { return translations; },
  set translations(value) { translations = value; },
  get trashCountEl() { return trashCountEl; },
  get trashItems() { return trashItems; },
  get trashListEl() { return trashListEl; },
  get unreadSystemNotifications() { return unreadSystemNotifications; },
  set unreadSystemNotifications(value) { unreadSystemNotifications = value; },
  get whenLanguageReady() { return whenLanguageReady; },
  get windowViewModes() { return windowViewModes; },
  get withStaticFinderMetadata() { return withStaticFinderMetadata; },
  get writingBellDurations() { return writingBellDurations; },
  set writingBellDurations(value) { writingBellDurations = value; },
  get writingBellEndsAt() { return writingBellEndsAt; },
  set writingBellEndsAt(value) { writingBellEndsAt = value; },
  get writingBellMode() { return writingBellMode; },
  set writingBellMode(value) { writingBellMode = value; },
  get writingBellModeEl() { return writingBellModeEl; },
  get writingBellPauseButton() { return writingBellPauseButton; },
  get writingBellPresetsEl() { return writingBellPresetsEl; },
  get writingBellRemaining() { return writingBellRemaining; },
  set writingBellRemaining(value) { writingBellRemaining = value; },
  get writingBellResetButton() { return writingBellResetButton; },
  get writingBellRunning() { return writingBellRunning; },
  set writingBellRunning(value) { writingBellRunning = value; },
  get writingBellStartButton() { return writingBellStartButton; },
  get writingBellStatusEl() { return writingBellStatusEl; },
  get writingBellTimeEl() { return writingBellTimeEl; },
  get writingBellTimer() { return writingBellTimer; },
  set writingBellTimer(value) { writingBellTimer = value; },
});
