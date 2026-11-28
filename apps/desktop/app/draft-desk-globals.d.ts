/** Narrow ambient contract for the classic-script Draft Desk lazy chain. */
declare const currentLanguage: string;
declare function tr(key: any, ...args: any[]): any;
declare const cloudConfig: any;
declare const modelInput: HTMLInputElement | null;
declare const endpointInput: HTMLInputElement | null;
declare const mountedTextDisk: any;

declare const AISystem6WindowManager: {
  getWindow(name: string): HTMLElement | null;
  getWindowInstance(name: string, instance?: string): HTMLElement | null;
  isOpen(name: string): boolean;
  list(): HTMLElement[];
  focusWindow(win: HTMLElement | null | undefined, reveal?: unknown): void;
  closeWindow(name: string, force?: boolean, instance?: string): Promise<boolean>;
  maximizeWindow(win: HTMLElement | null | undefined, options?: Record<string, unknown>): void;
  openWindow(name: string, options?: Record<string, unknown>): Promise<unknown>;
};
interface Window {
  AISystem6I18n: {
    t(key: any, ...args: any[]): any;
  };
}
interface Window {
  AISystem6WindowManager: typeof AISystem6WindowManager;
}
interface Window {
  /** features/lightroom-develop.js (lazy) — Lightroom develop coordination surface. */
  AISystem6LightroomDevelop: {
    subjectChanged(...args: any[]): any;
    isMenuContext(...args: any[]): any;
    preview(...args: any[]): any;
    develop(...args: any[]): any;
    leaveDocument(...args: any[]): any;
    hasPaneSelection(...args: any[]): any;
    refreshChrome(...args: any[]): any;
    presets(...args: any[]): any;
    compareSources(...args: any[]): any;
    [member: string]: any;
  };
}
interface Window {
  /** core/persistence-status.js — desk record save/load through one namespace (P4 pre-B). */
  AISystem6DeskState: {
    saveDeskState(): Promise<boolean>;
    loadDeskState(): Promise<{ status: string; projectId: string }>;
  };
}
interface Window {
  AISystem6ProjectDisk: {
    displayFolderName(...args: any[]): any;
    loadActiveProjectReferences(...args: any[]): any;
    preferredFolderName(...args: any[]): any;
    setProjectOutlineMarkdown(...args: any[]): any;
  };
}
interface Window {
  AISystem6DocumentsChat: {
    attachProjectFileToNextClioTalkRun(...args: any[]): any;
    beginClioTalkAttachmentPicker(...args: any[]): any;
    ensureCurrentConversationFile(...args: any[]): any;
    getRecentChatFiles(...args: any[]): any;
    getSelectedDocumentItem(...args: any[]): any;
    getSelectedDocumentItems(...args: any[]): any;
    openDocumentFolder(...args: any[]): any;
    persistActiveChatFile(...args: any[]): any;
  };
}
interface Window {
  AISystem6ExportImport: {
    arrayBufferToBase64(...args: any[]): any;
    countMarkdownWords(...args: any[]): any;
    downloadJsonFile(...args: any[]): any;
    formatInfoItemMarkdown(...args: any[]): any;
    getBrowserPdfJs(...args: any[]): any;
    getChatFileTitle(...args: any[]): any;
    getSelectedProjectCdItems(...args: any[]): any;
    pdfJsDocumentOptions(...args: any[]): any;
arrayBufferToBase64(...args: any[]): any;
copySelectedProjectCdMarkdown(...args: any[]): any;
countMarkdownWords(...args: any[]): any;
downloadJsonFile(...args: any[]): any;
downloadMarkdownAndBurnToProjectCd(...args: any[]): any;
downloadSelectedProjectCdItem(...args: any[]): any;
formatInfoItemMarkdown(...args: any[]): any;
getBrowserPdfJs(...args: any[]): any;
getChatFileTitle(...args: any[]): any;
getSelectedProjectCdItems(...args: any[]): any;
openProjectBackupPanel(...args: any[]): any;
pdfJsDocumentOptions(...args: any[]): any;
printSelectedProjectCdItem(...args: any[]): any;
projectCdBurnIsAvailable(...args: any[]): any;
shareSelectedProjectCdMarkdown(...args: any[]): any;
syncProjectCdBurnActionVisibility(...args: any[]): any;
  };
}
interface Window {
  AISystem6DictationPad: {
    render(): void;
    mount(): void;
    session(): unknown;
    cleanTranscript(...args: any[]): any;
    clearDictationTranscript(...args: any[]): any;
    dictationCleanOrCancel(...args: any[]): any;
    sendTranscript(...args: any[]): any;
    shapeDictationTranscript(...args: any[]): any;
    startDictation(...args: any[]): any;
    stopDictation(...args: any[]): any;
    updateDictationTranscriptButtons(...args: any[]): any;
  };
}
interface Window {
  AISystem6Dictation: {
    dictationTargetProblem(...args: any[]): any;
    getEditableTextTarget(...args: any[]): any;
    insertTextIntoInputTarget(...args: any[]): any;
    openDictationPad(...args: any[]): any;
    positionDictationFieldButton(...args: any[]): any;
    refreshDictationDestination(...args: any[]): any;
    rememberTextTarget(...args: any[]): any;
    scheduleDictationFieldButtonHide(...args: any[]): any;
    showDictationFieldButtonForTarget(...args: any[]): any;
  };
}
interface Window {
  AISystem6DocMap: {
    askDocMapQuestion(...args: any[]): any;
    ensureDocMapMarkmap(...args: any[]): any;
    insertDocMapNodeAsOutline(...args: any[]): any;
    makeDocMapFromPicture(...args: any[]): any;
    normalizeDocMapId(...args: any[]): any;
    openSavedDocMapFile(...args: any[]): any;
    parseDocMapMarkdown(...args: any[]): any;
    parseExportedDocMapMarkdown(...args: any[]): any;
    queueDocMapFitToView(...args: any[]): any;
    restoreDocMapFromMarkdown(...args: any[]): any;
  };
}
interface Window {
  AISystem6WritingFlow: {
    writingRouteTargetMatches(...args: any[]): any;
    sectionDraftTargetMatches(...args: any[]): any;
    renderPipeline(...args: any[]): any;
    savePipelineData(...args: any[]): any;
    noteWritingSurfaceEdit(...args: any[]): any;
    refreshTeachTextSurfacePreview(...args: any[]): any;
    updateFlowGuideChecklist(...args: any[]): any;
    syncOutlineDomFromProject(...args: any[]): any;
    currentOutlineMarkdown(...args: any[]): any;
    manuscriptPhase(...args: any[]): any;
  };
}
interface Window {
  AISystem6FinderObjects: {
    applyFinderLabel(...args: any[]): any;
    clearEditorInsertCaret(...args: any[]): any;
    createClippingFile(...args: any[]): any;
    createClippingFromSelectionContext(...args: any[]): any;
    insertClippingIntoEditor(...args: any[]): any;
    makeAliasForFinderSelection(...args: any[]): any;
    openAliasFile(...args: any[]): any;
    openProjectFileWithStationery(...args: any[]): any;
    positionDropCaret(...args: any[]): any;
    textareaDropOffset(...args: any[]): any;
    handleEditorInsertDragOver(...args: any[]): any;
    resolveProjectFileForUse(...args: any[]): any;
  };
}
interface Window {
  AISystem6DraftDesk: {
    activeProjectQuickDraft(...args: any[]): any;
    lightroomBodyText(...args: any[]): any;
    darkroomOf(...args: any[]): any;
    renderQuickDraft(...args: any[]): any;
    flushPendingQuickDraftCommit(...args: any[]): any;
    commitQuickDraft(...args: any[]): any;
    createQuickDraftAsyncTask(...args: any[]): any;
    lightroomSubjectDocumentId(...args: any[]): any;
    lightroomWriteDecision(...args: any[]): any;
  };
}
interface Window {
  AISystem6LazyLoader: {
    ensureAboutModule(): Promise<unknown>;
    ensureAboutThisMacModule(): Promise<unknown>;
    ensureAgentCloudModule(): Promise<unknown>;
    ensureAlarmClockAgentModule(): Promise<unknown>;
    ensureAlarmClockModule(): Promise<unknown>;
    ensureBuiltInModelDoorModule(): Promise<unknown>;
    ensureClioChartModule(): Promise<unknown>;
    ensureClioPaintModule(): Promise<unknown>;
    ensureClioProjectModule(): Promise<unknown>;
    ensureClioStageModule(): Promise<unknown>;
    ensureClioStageNativeModule(): Promise<unknown>;
    ensureClioTalkAgentModule(): Promise<unknown>;
    ensureClioTalkShellModule(): Promise<unknown>;
    ensureClioWorksFindModule(): Promise<unknown>;
    ensureClioWriteModule(): Promise<unknown>;
    ensureClioWriteReviewModule(): Promise<unknown>;
    ensureClioworksClipboardModule(): Promise<unknown>;
    ensureClioworksMailMergeModule(): Promise<unknown>;
    ensureCommandSheetModule(): Promise<unknown>;
    ensureContextGistModule(): Promise<unknown>;
    ensureControlStripModule(): Promise<unknown>;
    ensureDarkroomModule(): Promise<unknown>;
    ensureDeskFindModule(): Promise<unknown>;
    ensureDeskSmallWindowsModule(): Promise<unknown>;
    preloadDeskSmallWindows(): void;
    ensureDictationPadModule(): Promise<unknown>;
    ensureDictionaryHelpModule(): Promise<unknown>;
    ensureDiskPeekModule(): Promise<unknown>;
    ensureDocMapSourcePolicyModule(): Promise<unknown>;
    ensureDockMinimizeFxModule(): Promise<unknown>;
    ensureDocumentRolePolicyModule(): Promise<unknown>;
    ensureExtensionsModule(): Promise<unknown>;
    ensureFindChangeModule(): Promise<unknown>;
    ensureFindPathModule(): Promise<unknown>;
    ensureFinderDeskModule(): Promise<unknown>;
    ensureFinderDragModule(): Promise<unknown>;
    ensureGetMoreModule(): Promise<unknown>;
    ensureGuestToolsModule(): Promise<unknown>;
    ensureHkrrReviewModule(): Promise<unknown>;
    ensureImagePromptStudioModule(): Promise<unknown>;
    ensureIworkReadingModule(): Promise<unknown>;
    ensureLiquidCoverModule(): Promise<unknown>;
    ensureManuscriptRoundTripModule(): Promise<unknown>;
    ensureMcpServersModule(): Promise<unknown>;
    ensureMemoryCardsModule(): Promise<unknown>;
    ensureMingmingLensModule(): Promise<unknown>;
    ensurePocketDeskModule(): Promise<unknown>;
    ensureProjectCdPrintModule(): Promise<unknown>;
    ensureProjectDiskBackupModule(): Promise<unknown>;
    ensureProjectPeekModule(): Promise<unknown>;
    ensureQuickDraftModule(): Promise<unknown>;
    ensureReaderOrganizeModule(): Promise<unknown>;
    ensureReaderPagesModule(): Promise<unknown>;
    ensureRebuildPackModule(): Promise<unknown>;
    ensureReviewCommentsModule(): Promise<unknown>;
    ensureRoundtripReviewModule(): Promise<unknown>;
    ensureSharedProjectDisksIndexModule(): Promise<unknown>;
    ensureSideAskPadModule(): Promise<unknown>;
    ensureSlidesExportModule(): Promise<unknown>;
    ensureSoundscapeModule(): Promise<unknown>;
    ensureStoryboardAsciiModule(): Promise<unknown>;
    ensureTeachtextWritingModule(): Promise<unknown>;
    ensureThemeLabModule(): Promise<unknown>;
    ensureTimeMachineEngineModule(): Promise<unknown>;
    ensureTimeMachineModule(): Promise<unknown>;
    ensureTinyShellModule(): Promise<unknown>;
    ensureTodoDaModule(): Promise<unknown>;
    ensureTranslationPadModule(): Promise<unknown>;
    ensureUserAppsModule(): Promise<unknown>;
    ensureUserRecoveryMessagesModule(): Promise<unknown>;
    ensureVideoDocMapModule(): Promise<unknown>;
    ensureVideoTranscriptModule(): Promise<unknown>;
    ensureWensiQuanyongModule(): Promise<unknown>;
    ensureWindowPreviewModule(): Promise<unknown>;
    ensureWordExportModule(): Promise<unknown>;
    ensureWritingDemoModule(): Promise<unknown>;
    ensureWritingFlowModule(): Promise<unknown>;
    ensureWritingSafetyModule(): Promise<unknown>;
  };
  AISystem6WorkingSession: {
    scheduleWorkingSessionSave(delay?: number): void;
    listWorkingSessionScopeKeys(): Promise<string[]>;
  };
  AISystem6WindowRegistry: {
      getWindowRecord(name: string): Record<string, unknown> | null;
      currentWindowName(name: unknown): string;
      lazyWindowRecord(name: string): { ensure?: () => unknown; attach?: () => void; appearanceAttach?: () => unknown } | null;
      registeredWindowAppId(name: unknown): string;
      registeredWindowWidth(name: unknown): number | null | undefined;
      isMobileOverlayWindow(name: unknown): boolean;
      isCenteredWindow(name: unknown): boolean;
      windowPreviewCapability(name: unknown): string;
      runWindowHook(name: unknown, phase: unknown, context?: unknown): void;
      sidebarWindowNames(): string[];
    };
}
// core/chat-messages.js: a model is connected and ready (Quick Draft's
// storyboard row greys out until one is; the call site guards with typeof).
declare function modelReadyForRequests(): boolean;
// Declared by feature modules that load after core/. The concatenated bundle
// has them at runtime; every call site here still guards with `typeof`,
// because a lazy module may not have loaded yet.
declare function isTeachTextManuscriptRole(role?: any): boolean;
declare function formatReviewVoiceStats(text: string): string;
declare function initSystemSelectControls(): void;
declare function refreshSystemSelectControls(): void;
declare function syncRovingTabStops(group: any): void;
declare function setControlLoading(control: any, loading: boolean, label?: string): void;
declare function setControlIdleDisabled(control: any, disabled: boolean): void;
declare function setControlIdleLabel(control: any, text: string): void;
declare function runEditCommand(command: string): Promise<void>;
declare function captureTextControlWorkingSession(target: any): any;
declare function restoreTextControlWorkingSession(target: any, state: any, options?: any): void;
declare function updateQuickDraftFocusChrome(): void;
declare function cloudCredentialReady(): boolean;
declare function cloudCredentialTransportFields(): any;
declare function sendLocalModelTask(options: any): Promise<any>;
declare function fetchModelPayload(payload: any, signal?: AbortSignal): Promise<Response>;
declare function withMarkdownModelMessages(messages: any): any;
declare function serviceErrorDetail(status: any, body?: any): string;
// The lens loads on demand, so the flow awaits this before the builder below.
// Whether a local model is actually reachable, as opposed to merely named.
declare function isLocalModelIndicatorReady(): boolean;
declare function arrangeWindowAssistantSplit(name: string): Promise<boolean>;
declare function isMultiFinderMode(): boolean;
declare function addMessage(role: string, body: string): void;
declare function markdownToSystemHtml(markdown: string): string;
// Preview anchoring lives in app/core/markdown.js; Quick Draft's reading view
// calls it the same way the writing route's surfaces do.
declare function enterPreviewAtCaret(input: any, preview: any): boolean;
declare function leavePreviewToCaret(input: any, preview: any): boolean;
declare function escapeHtml(text: string): string;
declare function html(strings: TemplateStringsArray, ...values: unknown[]): string;
declare namespace html {
  function raw(markup: unknown): string;
}
declare const translations: Record<string, Record<string, any>>;
declare function titleFromBody(body?: string): string;
// Receipt bodies are hashed by documents-chat.js's classic-script helper;
// the Quick Draft chain calls it with a guard, so the typecheck needs the
// ambient name (documents-chat.js is outside this config's include list).
declare function contentHash(body?: string): string;
// Photographed material lives in app/core/image-attachments.js, one layer that
// every surface which can take a picture shares, so the Quick Draft chain
// reaches it the way it reaches the other classic-script globals.
declare function imageFilesFromList(files: any): File[];
declare function saveImageAttachments(records: any[]): void;
// The desk's "I changed this record" entry points. Declared here because every
// feature that edits a record it did not create calls them.
declare function markDeskDirty(kind?: string, recordId?: string): void;
declare function markDeskDeleted(kind: string, recordId: string): void;
// The identity rule and the base cache the save plan keeps. Read-only for
// everything except the plan itself.
declare function deskRecordIdentity(kind: string, item: any, index: number): string;
declare const storageRecordFingerprintCache: Map<string, Map<string, { id: any; fingerprint: string }>>;
declare const deskRecordFingerprint: (item: any) => string;
declare const persistDeskState: (...args: any[]) => Promise<any>;
declare const deskCollectionPlan: (...args: any[]) => any;
declare const trustedKeys: string[];
declare function imageAttachmentById(id: any): any;
declare function imageAttachmentVisionDataUrl(attachment: any): string;
declare function buildImageAttachments(files: any, options?: any): Promise<any[]>;
declare function attachImagesToModelMessages(messages: any, attachments: any, options?: any): any;
declare function attachMarkdownEditor(target: any): void;
declare function attachMarkdownHighlight(target: any): void;
declare function showSystemModal(message: string, kind?: string, options?: any): Promise<string>;
declare function showInputDialog(options?: { title?: string; message?: string; defaultValue?: string; placeholder?: string; multiline?: boolean }): Promise<string | null>;
declare function insertFilesIntoFileFloppy(files: File[], options?: { source?: string; openAfter?: string }): Promise<{ mountedFileNames: string[] } | null>;
declare function openTransientFilePicker(options: any): void;
declare function extractFileText(file: File, options?: any): Promise<any>;
declare function ensureFolder(name: string, parentId?: string | null): any;
declare function nextAvailableProjectFileName(title: string, projectId?: string): string;
declare function setFinderEnvironment(mode: string, options?: any): Promise<boolean>;
declare function ensureRunningApp(appId: string, windowName: string): void;
declare function registerWorkingSessionAdapter(adapter: any): void;
declare function createDefaultProjectForDraftDesk(): Promise<any>;
declare function openWritingStudio(): Promise<any>;
// Which route stop the writer is at. The handoff asks so it can tell 文字亮室
// who handed a document over; window-manager.js owns the answer.
declare function currentWritingRouteStop(): string;
declare function toggleQuickDraftSideAsk(): Promise<any>;
// Length measures for the canvas frame. countTextWords and estimateVoiceoverSeconds
// live in lazy chains that may not be loaded, so the call sites guard on typeof
// and fall back to estimateBilibiliVoiceoverSeconds, which is eager.
// Preview/caret helpers from app/core/markdown.js. The Writing Studio lane
// started calling them from this chain; the declaration was missing, so checkJs
// was already reporting them before this branch. Declared, not repaired.
declare function enterPreviewAtCaret(input: any, preview: any): void;
declare function leavePreviewToCaret(input: any, preview: any): void;
declare function countTextWords(text: string): number;
declare function estimateVoiceoverSeconds(text: string): number;
declare function estimateBilibiliVoiceoverSeconds(text: string): number;
// The grey-with-a-reason helper from app/core/balloon-help.js. The darkroom
// footer keys are the one place that greys a control itself, so the chain calls
// it here; the site guards on typeof for the same lazy-loading reason as every
// other declaration above, and checkJs was reporting the name before this
// branch. Declared, not repaired.
declare function markGrayAffordance(control: any, unavailable: boolean, reasonKey?: string): void;

declare function shouldSyncProjectOutlineAsManuscript(project?: any): boolean;
declare function registerEditHistory(windowName: string, history: any): void;
declare function resolveMenuContextWindow(): HTMLElement | null;
declare function saveTextDocument(options?: any): Promise<boolean>;
declare function markProjectTabsDirty(project: any): void;
declare function resolveWritingRoutePrompt(id: string, language?: string, options?: any): string;
declare function readChatCompletionStream(response: Response, onToken?: ((snapshot: string) => void) | null, signal?: AbortSignal): Promise<{ content: string }>;

interface Window {
  AISystem6DarkroomDevelop?: any;
  AISystem6LightroomDevelop?: any;
  AISystem6EditHistory?: any;
  AISystem6Proactive?: any;
  AISystem6WordDiff?: any;
  AISystem6ApplicationShell?: any;
  AISystem6DarkroomRecord?: any;
  AISystem6DarkroomStore?: any;
  AISystem6ProtectedRanges?: any;
  AISystem6WriteLease?: any;
  AISystem6PasteMarkdown?: any;
  AISystem6DraftDeskPresetsLoaded?: boolean;
  AISystem6DraftDeskPresets?: any;
  AISystem6LocalLMStudio?: any;
  AISystem6TeachText?: any;
  AISystem6ReviewDesk?: any;
  AISystem6QuickDraftLoaded?: boolean;
  AISystem6QuickDraft?: any;
  AISystem6QuickDraftRuntime?: any;
  AISystem6QuickDraftIntake?: any;
  AISystem6QuickDraftEditor?: any;
  AISystem6QuickDraftComposition?: any;
  AISystem6QuickDraftAI?: any;
  AISystem6QuickDraftListen?: any;
  AISystem6WalkTranscript: {
    parseWalkEnvelope(text?: string): { meta: string; body: string };
    findSpokenMarks(body?: string): Array<{ index: number; word: string; quote: string }>;
    walkMaterialText(options: { body: string; marks?: Array<{ quote: string }>; labels: { marksHeading: string; transcriptHeading: string } }): string;
    walkFileName(options: { meta?: string; now?: Date; prefix: string }): string;
  };
  AISystem6QuickDraftHandoff?: any;
  AISystem6ModelUserErrors?: any;
  AISystem6WebPlatform?: any;
  AISystem6Capabilities?: any;
  AISystem6Runtime?: any;
  // Set by app/core/project-disk-backup.js, which travels with an export or a
  // restore rather than with every boot: config.js waits for this flag before
  // handing the call to the module.
  AISystem6ProjectDiskBackupLoaded?: boolean;
  AISystem6ExplanationLens?: {
    blankExplanationLens?: (options?: any) => any;
    normalizeExplanationLens?: (lens?: any) => any;
  };
  // The translation tables, by language. Read to tell a title the product
  // wrote from one the writer chose — see isDerivedQuickDraftTitle.
  AISystem6Data?: { translations?: Record<string, Record<string, any>> };
  AISystem6TranslationsEn?: Record<string, any>;
  AISystem6TranslationsZh?: Record<string, any>;
  // Boot installs this in app.js so lazily-built chrome can re-run the
  // language sweep over a subtree after the first paint.
  AISystem6TranslateWithin?: (root?: ParentNode | Element | null) => void;
  AISystem6PromptFilesRuntime?: {
    resolvePromptFile?: (id: string, args?: any, language?: string) => { body?: string } | undefined;
  };
}

// The quick-draft ELI5 UI toggles `hidden` on elements returned by
// querySelector, which is typed as Element (the DOM lib only declares the
// property on HTMLElement).
interface Element {
  hidden: boolean;
}

// Hold-to-speak uses the Web Speech API where the browser has it; neither
// constructor is in TypeScript's DOM lib, and WebKit ships only the prefix.
interface Window {
  SpeechRecognition?: any;
  webkitSpeechRecognition?: any;
  // N15a: writing-safety.js (lazy) installs this; document-revisions.js's
  // restore bridge calls it guarded with optional chaining.
  AISystem6WritingSafety?: any;
}

// The Quick Draft modules are TypeScript now (stack plan P3). Their functions
// are installed on the window by the lazy islands bundle; these are the names
// the still-classic desk calls.
declare let adjustmentLayerCompositionInstruction: any;
declare let adjustmentLayerLabelKey: any;
declare let adjustmentLayerState: any;
declare let adoptFirstImpression: any;
declare let applyAdjustmentLayers: any;
declare let askClioTalk: any;
declare let attachQuickDraftMarkdownEditor: any;
declare let collectVentOutline: any;
declare let confirmHandsOnFromAnnotations: any;
declare let copyQuickDraftMarkdown: any;
declare let currentCompositeState: any;
declare let currentQuickDraftDisplayMode: any;
declare let currentQuickDraftGrainZoom: any;
declare let developAdjustmentLayers: any;
declare let developQuickDraftTraffic: any;
declare let enabledAdjustmentLayers: any;
declare let exportQuickDraftMarkdown: any;
declare let generateQuickDraftTraffic: any;
declare let hasOrganizedCards: any;
declare let importChatScreenshots: any;
declare let isVentIntakeActive: any;
declare let leaveQuickDraftPreview: any;
declare let lightroomNoteStep: any;
declare let lightroomRunPlan: any;
declare let lightroomStepBefore: any;
declare let markdownSlot: any;
declare let moveAdjustmentLayer: any;
declare let observeQuickDraftLayerLayout: any;
declare let protectSelectionFromTextarea: any;
declare let protectedSentinelBlock: any;
declare let quickDraftActiveLayerKind: any;
declare let quickDraftExpandedLayerKind: any;
declare let quickDraftLastComposite: any;
declare let quickDraftLastCompositeKey: any;
declare let quickDraftMarkdownPreview: any;
declare let quickDraftPreviewHost: any;
declare let quickDraftPreviewIsOpen: any;
declare let quickDraftTrackBusy: any;
declare let quickDraftTrackOwnsPaper: any;
declare let quickDraftTrackShouldDevelop: any;
declare let refreshQuickDraftPreviewIfOpen: any;
declare let renderAdjustmentLayers: any;
declare let renderClassifySummaries: any;
declare let renderDecisionStatuses: any;
declare let renderIntake: any;
declare let renderProtectedRangeControls: any;
declare let renderQuickDraftPreviewPane: any;
declare let renderQuickDraftVersions: any;
declare let renderSourceMap: any;
declare let renderStrategyReport: any;
declare let restoreDumpToBody: any;
declare let restoreQuickDraftVersion: any;
declare let returnFromWalk: any;
declare let runClioTalkAction: any;
declare let runNextAction: any;
declare let saveQuickDraftAsProjectDocument: any;
declare let saveQuickDraftAsProjectDocumentFor: any;
declare let scopeSelectionToLayer: any;
declare let selectQuickDraftAdjustmentLayer: any;
declare let selectQuickDraftMaterial: any;
declare let sendQuickDraftToReviewDesk: any;
declare let setLightroomStatus: any;
declare let setPostDraftChipsVisible: any;
declare let setQuickDraftDisplayMode: any;
declare let setQuickDraftGrainZoom: any;
declare let setQuickDraftTrack: any;
declare let shareQuickDraftMarkdown: any;
declare let sourceRecordsFromForm: any;
declare let stableId: any;
declare let startWritingNow: any;
declare let switchToMultiFinder: any;
declare let syncQuickDraftDrawerButtons: any;
declare let syncQuickDraftLayerDetailPlacement: any;
declare let syncQuickDraftMobileAdjustmentActions: any;
declare let syncQuickDraftTemplateUi: any;
declare let syncQuickDraftTrackToggle: any;
declare let textExcerpt: any;
declare let toggleQuickDraftComposite: any;
declare let toggleQuickDraftLayerDetail: any;
declare let toggleQuickDraftLayerDisclosure: any;
declare let transferQuickDraftToTeachText: any;
declare let updateAdjustmentLayer: any;
declare let useMountedSources: any;
declare let ventEntryCount: any;

// The Quick Draft installers ride app/islands/desk-quick-draft.js, which puts
// them on window.AISystem6DeskApps (packages/desk-islands/src/apps/quick-draft.ts).
interface Window {
  AISystem6DeskApps?: Partial<Record<
    | "installQuickDraftHandoffModule"
    | "installQuickDraftEditorModule"
    | "installQuickDraftAIModule"
    | "installQuickDraftIntakeModule"
    | "installQuickDraftListenModule"
    | "installQuickDraftCompositionModule"
    | "installQuickDraftTracksModule",
    () => void
  >>;
}
declare let updateSourceCount: any;
