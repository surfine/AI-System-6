/** Narrow ambient contract for the classic-script Draft Desk lazy chain. */
// Bivariant in its parameters (method syntax): see DeskMethod in types/desk-globals.d.ts.
type DraftDeskCallable = { method(...args: unknown[]): unknown }["method"];
type DraftDeskNamespace = Record<string, DraftDeskCallable>;

declare const currentLanguage: string;
declare function tr(key: string | null | undefined, ...args: unknown[]): string;
declare const cloudConfig: DeskRecord | null;
declare const modelInput: HTMLInputElement | null;
declare const endpointInput: HTMLInputElement | null;
declare const mountedTextDisk: DeskRecord | null;

declare const AISystem6WindowManager: {
  getWindow(name: string): HTMLElement | null;
  getWindowInstance(name: string, instance?: string): HTMLElement | null;
  isOpen(name: string): boolean;
  list(): HTMLElement[];
  focusWindow(win: HTMLElement | null | undefined, reveal?: unknown): void;
  closeWindow(name: string, force?: boolean, instance?: string): Promise<boolean>;
  /** Asks about modified work in the project's windows; false keeps the current project. */
  confirmLeavingProject(): Promise<boolean>;
  maximizeWindow(win: HTMLElement | null | undefined, options?: Record<string, unknown>): void;
  openWindow(name: string, options?: Record<string, unknown>): Promise<unknown>;
};
interface Window {
  AISystem6I18n: {
    t(key: string, ...args: unknown[]): string;
  };
}
interface Window {
  AISystem6WindowManager: typeof AISystem6WindowManager;
}
interface Window {
  /** features/lightroom-develop.js (lazy) — Lightroom develop coordination surface. */
  AISystem6LightroomDevelop: {
    subjectChanged: DraftDeskCallable;
    isMenuContext: () => boolean;
    preview: DraftDeskCallable;
    develop: DraftDeskCallable;
    leaveDocument: DraftDeskCallable;
    hasPaneSelection: () => boolean;
    refreshChrome: () => void;
    presets: DraftDeskCallable;
    compareSources: DraftDeskCallable;
    [member: string]: unknown;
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
  AISystem6DocumentsChat: {
    attachProjectFileToNextClioTalkRun: DraftDeskCallable;
    beginClioTalkAttachmentPicker: DraftDeskCallable;
    ensureCurrentConversationFile: DraftDeskCallable;
    getRecentChatFiles: () => DeskRecord[];
    getSelectedDocumentItem: () => DeskRecord | null;
    getSelectedDocumentItems: () => DeskRecord[];
    openDocumentFolder: DraftDeskCallable;
    persistActiveChatFile: DraftDeskCallable;
  };
}
interface Window {
  AISystem6DictationPad: {
    render(): void;
    mount(): void;
    session(): unknown;
    cleanTranscript: DraftDeskCallable;
    clearDictationTranscript: DraftDeskCallable;
    dictationCleanOrCancel: DraftDeskCallable;
    sendTranscript: DraftDeskCallable;
    shapeDictationTranscript: DraftDeskCallable;
    startDictation: DraftDeskCallable;
    stopDictation: DraftDeskCallable;
    updateDictationTranscriptButtons: DraftDeskCallable;
  };
}
interface Window {
  AISystem6Dictation: {
    dictationTargetProblem: DraftDeskCallable;
    getEditableTextTarget: () => HTMLElement | null;
    insertTextIntoInputTarget: DraftDeskCallable;
    openDictationPad: DraftDeskCallable;
    positionDictationFieldButton: DraftDeskCallable;
    refreshDictationDestination: DraftDeskCallable;
    rememberTextTarget: DraftDeskCallable;
    scheduleDictationFieldButtonHide: DraftDeskCallable;
    showDictationFieldButtonForTarget: DraftDeskCallable;
  };
}
interface Window {
  AISystem6FinderObjects: {
    applyFinderLabel: DraftDeskCallable;
    clearEditorInsertCaret: DraftDeskCallable;
    createClippingFile: DraftDeskCallable;
    createClippingFromSelectionContext: DraftDeskCallable;
    insertClippingIntoEditor: DraftDeskCallable;
    makeAliasForFinderSelection: DraftDeskCallable;
    openAliasFile: DraftDeskCallable;
    openProjectFileWithStationery: DraftDeskCallable;
    positionDropCaret: DraftDeskCallable;
    textareaDropOffset: DraftDeskCallable;
    handleEditorInsertDragOver: DraftDeskCallable;
    resolveProjectFileForUse: DraftDeskCallable;
  };
}
interface Window {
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
declare function isTeachTextManuscriptRole(role?: unknown): boolean;
declare function formatReviewVoiceStats(text: string): string;
declare function initSystemSelectControls(): void;
declare function refreshSystemSelectControls(): void;
declare function syncRovingTabStops(group: Element | null): void;
declare function setControlLoading(control: Element | null, loading: boolean, label?: string): void;
declare function setControlIdleDisabled(control: Element | null, disabled: boolean): void;
declare function setControlIdleLabel(control: Element | null, text: string): void;
declare function runEditCommand(command: string): Promise<void>;
declare function captureTextControlWorkingSession(target: unknown): unknown;
declare function restoreTextControlWorkingSession(target: unknown, state: unknown, options?: DeskRecord): void;
declare function updateQuickDraftFocusChrome(): void;
declare function cloudCredentialReady(): boolean;
declare function cloudCredentialTransportFields(): DeskRecord;
declare function sendLocalModelTask(options: DeskRecord): Promise<DeskRecord>;
declare function fetchModelPayload(payload: DeskRecord, signal?: AbortSignal | null): Promise<Response>;
declare function withMarkdownModelMessages<T>(messages: T[], options?: DeskRecord): T[];
declare function serviceErrorDetail(status: unknown, body?: unknown): string;
// The lens loads on demand, so the flow awaits this before the builder below.
// Whether a local model is actually reachable, as opposed to merely named.
declare function isLocalModelIndicatorReady(): boolean;
declare function arrangeWindowAssistantSplit(name: string): Promise<boolean>;
declare function updateSideAskSourceChrome(): void;
declare function isMultiFinderMode(): boolean;
declare function addMessage(role: string, body: string): void;
declare function markdownToSystemHtml(markdown: string): string;
// Preview anchoring lives in app/core/markdown.js; Quick Draft's reading view
// calls it the same way the writing route's surfaces do.
declare function enterPreviewAtCaret(input: unknown, preview: unknown): boolean;
declare function leavePreviewToCaret(input: unknown, preview: unknown): boolean;
declare function escapeHtml(text: string): string;
declare function html(strings: TemplateStringsArray, ...values: unknown[]): string;
declare namespace html {
  function raw(markup: unknown): string;
}
declare const translations: Record<string, Record<string, unknown>>;
// Receipt bodies are hashed by documents-chat.js's classic-script helper;
// the Quick Draft chain calls it with a guard, so the typecheck needs the
// ambient name (documents-chat.js is outside this config's include list).
declare function contentHash(body?: string): string;
// Photographed material lives in app/core/image-attachments.js, one layer that
// every surface which can take a picture shares, so the Quick Draft chain
// reaches it the way it reaches the other classic-script globals.
declare function imageFilesFromList(files: FileList | File[] | null | undefined): File[];
declare function saveImageAttachments(records: DeskRecord[]): void;
// The desk's "I changed this record" entry points. Declared here because every
// feature that edits a record it did not create calls them.
declare function markDeskDirty(kind?: string, recordId?: string): void;
declare function markDeskDeleted(kind: string, recordId: string): void;
// The identity rule and the base cache the save plan keeps. Read-only for
// everything except the plan itself.
declare function deskRecordIdentity(kind: string, item: unknown, index: number): string;
declare const storageRecordFingerprintCache: Map<string, Map<string, { id: string; fingerprint: string }>>;
declare const deskRecordFingerprint: (item: unknown) => string;
declare const deskCollectionPlan: (...args: unknown[]) => unknown;
declare const trustedKeys: string[];
declare function imageAttachmentById(id: unknown): DeskRecord | null;
declare function imageAttachmentVisionDataUrl(attachment: DeskRecord | null | undefined): string;
declare function buildImageAttachments(files: unknown, options?: DeskRecord): Promise<DeskRecord[]>;
declare function attachImagesToModelMessages(messages: unknown[], attachments: unknown, options?: DeskRecord): unknown[];
declare function attachMarkdownEditor(target: unknown): void;
declare function attachMarkdownHighlight(target: unknown): void;
declare function showSystemModal(message: string, kind?: string, options?: DeskRecord): Promise<string>;
declare function showInputDialog(options?: { title?: string; message?: string; defaultValue?: string; placeholder?: string; multiline?: boolean }): Promise<string | null>;
declare function insertFilesIntoFileFloppy(files: File[], options?: { source?: string; openAfter?: string }): Promise<{ mountedFileNames: string[] } | null>;
declare function openTransientFilePicker(options: DeskRecord): void;
declare function nextAvailableProjectFileName(title: string, projectId?: string): string;
declare function setFinderEnvironment(mode: string, options?: DeskRecord): Promise<boolean>;
declare function ensureRunningApp(appId: string, windowName: string): void;
declare function registerWorkingSessionAdapter(adapter: DeskRecord): void;
declare function createDefaultProjectForDraftDesk(): Promise<ProjectRecord | null>;
declare function openWritingStudio(): Promise<unknown>;
// Which route stop the writer is at. The handoff asks so it can tell 文字亮室
// who handed a document over; window-manager.js owns the answer.
declare function currentWritingRouteStop(): string;
declare function toggleQuickDraftSideAsk(): Promise<unknown>;
// Length measures for the canvas frame. countTextWords and estimateVoiceoverSeconds
// live in lazy chains that may not be loaded, so the call sites guard on typeof
// and fall back to estimateBilibiliVoiceoverSeconds, which is eager.
// Preview/caret helpers from app/core/markdown.js. The Writing Studio lane
// started calling them from this chain; the declaration was missing, so checkJs
// was already reporting them before this branch. Declared, not repaired.
declare function enterPreviewAtCaret(input: unknown, preview: unknown): void;
declare function leavePreviewToCaret(input: unknown, preview: unknown): void;
declare function countTextWords(text: string): number;
declare function estimateVoiceoverSeconds(text: string): number;
declare function estimateBilibiliVoiceoverSeconds(text: string): number;
// The grey-with-a-reason helper from app/core/balloon-help.js. The darkroom
// footer keys are the one place that greys a control itself, so the chain calls
// it here; the site guards on typeof for the same lazy-loading reason as every
// other declaration above, and checkJs was reporting the name before this
// branch. Declared, not repaired.
declare function markGrayAffordance(control: Element | null, unavailable: boolean, reasonKey?: string): void;

declare function shouldSyncProjectOutlineAsManuscript(project?: ProjectRecord | null): boolean;
declare function registerEditHistory(windowName: string, history: unknown): void;
declare function resolveMenuContextWindow(): HTMLElement | null;
declare function saveTextDocument(options?: DeskRecord): Promise<boolean>;
declare function markProjectTabsDirty(project: ProjectRecord | null | undefined): void;
declare function resolveWritingRoutePrompt(id: string, language?: string, options?: DeskRecord): string;
declare function readChatCompletionStream(response: Response, onToken?: ((snapshot: string) => void) | null, signal?: AbortSignal): Promise<{ content: string }>;

interface DraftDeskCompareResult {
  changed?: boolean;
  summary?: { added?: number; removed?: number; [key: string]: unknown };
  hunks?: unknown[];
  before?: unknown;
  after?: unknown;
  [key: string]: unknown;
}

interface Window {
  AISystem6LightroomDevelop?: DraftDeskNamespace;
  AISystem6Proactive?: DraftDeskNamespace;
  AISystem6WordDiff?: {
    [key: string]: (...args: unknown[]) => DraftDeskCompareResult;
  };
  AISystem6DraftDeskPresetsLoaded?: boolean;
  AISystem6TeachText?: DraftDeskNamespace;
  AISystem6ReviewDesk?: DraftDeskNamespace;
  AISystem6QuickDraftLoaded?: boolean;
  AISystem6QuickDraftRuntime?: {
    FIRST_DAY_FORMAT?: string;
    HANDS_ON_REVIEW_FORMAT?: string;
    BILI_DYNAMIC_FORMAT?: string;
    setQuickDraftStatus?: (message: string, opts?: { live?: boolean }) => void;
    setSaveState?: (state?: string) => void;
    [key: string]: unknown;
  };
  AISystem6QuickDraftComposition?: DraftDeskNamespace;
  AISystem6WalkTranscript: {
    parseWalkEnvelope(text?: string): { meta: string; body: string };
    findSpokenMarks(body?: string): Array<{ index: number; word: string; quote: string }>;
    walkMaterialText(options: { body: string; marks?: Array<{ quote: string }>; labels: { marksHeading: string; transcriptHeading: string } }): string;
    walkFileName(options: { meta?: string; now?: Date; prefix: string }): string;
  };
  // Set by app/core/project-disk-backup.js, which travels with an export or a
  // restore rather than with every boot: config.js waits for this flag before
  // handing the call to the module.
  AISystem6ProjectDiskBackupLoaded?: boolean;
  AISystem6ExplanationLens?: {
    blankExplanationLens?: (options?: DeskRecord) => DeskRecord;
    normalizeExplanationLens?: (lens?: unknown) => DeskRecord;
  };
  // The translation tables, by language. Read to tell a title the product
  // wrote from one the writer chose — see isDerivedQuickDraftTitle.
  AISystem6Data?: { translations?: Record<string, Record<string, unknown>> };
  // Boot installs this in app.js so lazily-built chrome can re-run the
  // language sweep over a subtree after the first paint.
  AISystem6TranslateWithin?: (root?: ParentNode | Element | null) => void;
}

// The quick-draft ELI5 UI toggles `hidden` on elements returned by
// querySelector, which is typed as Element (the DOM lib only declares the
// property on HTMLElement).
interface Element {
  hidden: boolean | "until-found";
}

// Hold-to-speak uses the Web Speech API where the browser has it; neither
// constructor is in TypeScript's DOM lib, and WebKit ships only the prefix.
interface DraftDeskSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: DeskSpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: DeskSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort?(): void;
}

interface Window {
}

// The Quick Draft modules are TypeScript now (stack plan P3). Their functions
// are installed on the window by the lazy islands bundle; these are the names
// the still-classic desk calls.
declare let adjustmentLayerCompositionInstruction: DraftDeskCallable;
declare let adjustmentLayerLabelKey: (...args: unknown[]) => string;
declare let adjustmentLayerState: (kind?: string, record?: DeskRecord) => { enabled?: boolean; strength?: number; mask?: unknown[] | null; [key: string]: unknown };
declare let applyAdjustmentLayers: (...args: unknown[]) => Promise<boolean>;
declare let attachQuickDraftMarkdownEditor: DraftDeskCallable;
declare let confirmHandsOnFromAnnotations: DraftDeskCallable;
declare let copyQuickDraftMarkdown: DraftDeskCallable;
declare let currentCompositeState: (record?: DeskRecord) => {
  proof?: { ready?: boolean; text?: string; [key: string]: unknown };
  ready?: boolean;
  text?: string;
  [key: string]: unknown;
};
declare let currentQuickDraftDisplayMode: DraftDeskCallable;
declare let currentQuickDraftGrainZoom: DraftDeskCallable;
declare let developAdjustmentLayers: (...args: unknown[]) => Promise<boolean>;
declare let developQuickDraftTraffic: DraftDeskCallable;
declare let enabledAdjustmentLayers: (record?: DeskRecord) => Array<{ kind?: string; enabled?: boolean; disabled?: boolean; [key: string]: unknown }>;
declare let exportQuickDraftMarkdown: DraftDeskCallable;
declare let generateQuickDraftTraffic: DraftDeskCallable;
declare let hasOrganizedCards: DraftDeskCallable;
declare let leaveQuickDraftPreview: DraftDeskCallable;
declare let lightroomNoteStep: (...args: unknown[]) => Promise<unknown>;
declare let lightroomRunPlan: (record?: DeskRecord) => {
  steps?: Array<{ input?: unknown; output?: unknown; kind?: string; [key: string]: unknown }>;
  [key: string]: unknown;
};
declare let lightroomStepBefore: (...args: unknown[]) => {
  input?: unknown;
  output?: unknown;
  kind?: string;
  changed?: boolean;
  summary?: { added?: number; removed?: number; [key: string]: unknown };
  after?: string;
  [key: string]: unknown;
} | null;
declare let markdownSlot: DraftDeskCallable;
declare let moveAdjustmentLayer: DraftDeskCallable;
declare let observeQuickDraftLayerLayout: DraftDeskCallable;
declare let protectSelectionFromTextarea: (...args: unknown[]) => { record?: DeskRecord; added?: boolean; [key: string]: unknown };
declare let quickDraftActiveLayerKind: string;
declare let quickDraftExpandedLayerKind: string;
declare let quickDraftLastComposite: string;
declare let quickDraftLastCompositeKey: string;
declare let quickDraftMarkdownPreview: (text?: string) => void;
declare let quickDraftPreviewHost: () => HTMLElement | null;
declare let quickDraftTrackBusy: boolean;
declare let quickDraftTrackShouldDevelop: DraftDeskCallable;
declare let refreshQuickDraftPreviewIfOpen: DraftDeskCallable;
declare let renderAdjustmentLayers: DraftDeskCallable;
declare let renderClassifySummaries: DraftDeskCallable;
declare let renderDecisionStatuses: DraftDeskCallable;
declare let renderIntake: DraftDeskCallable;
declare let renderProtectedRangeControls: DraftDeskCallable;
declare let renderQuickDraftPreviewPane: DraftDeskCallable;
declare let renderQuickDraftVersions: DraftDeskCallable;
declare let renderSourceMap: DraftDeskCallable;
declare let renderStrategyReport: DraftDeskCallable;
declare let restoreDumpToBody: DraftDeskCallable;
declare let runNextAction: DraftDeskCallable;
declare let saveQuickDraftAsProjectDocument: (...args: unknown[]) => Promise<unknown>;
declare let saveQuickDraftAsProjectDocumentFor: DraftDeskCallable;
declare let selectQuickDraftAdjustmentLayer: DraftDeskCallable;
declare let selectQuickDraftMaterial: DraftDeskCallable;
declare let sendQuickDraftToReviewDesk: DraftDeskCallable;
declare let setPostDraftChipsVisible: DraftDeskCallable;
declare let setQuickDraftTrack: DraftDeskCallable;
declare let stableId: DraftDeskCallable;
declare let switchToMultiFinder: DraftDeskCallable;
declare let syncQuickDraftDrawerButtons: DraftDeskCallable;
declare let syncQuickDraftLayerDetailPlacement: DraftDeskCallable;
declare let syncQuickDraftMobileAdjustmentActions: DraftDeskCallable;
declare let syncQuickDraftTrackToggle: DraftDeskCallable;
declare let toggleQuickDraftLayerDetail: DraftDeskCallable;
declare let toggleQuickDraftLayerDisclosure: DraftDeskCallable;
declare let transferQuickDraftToTeachText: DraftDeskCallable;
declare let useMountedSources: DraftDeskCallable;

declare let updateSourceCount: DraftDeskCallable;
interface Window {
  // features/draft-desk.js (lazy, one IIFE): the names it publishes with
  // window.x = x / Object.defineProperty, read as window properties by the
  // Quick Draft windows and the darkroom (they must not import the module).
  activeDraftDeskPreset(
    scenario?: string,
  ): { promptConstraints?: { zh?: string[]; en?: string[] }; [key: string]: unknown } | null | undefined;
  applyQuickDraftPaperSurface(): void;
  beginQuickDraftRequest(): QuickDraftRequestState;
  bind(driver?: string): void;
  clearLightroomSubject(): void;
  closeLightroomWindow(): void;
  closeQuickDraftDrawer(options?: Record<string, unknown>): unknown;
  collectRefs(): void;
  commitQuickDraftForProject(
    projectId: string,
    patch?: QuickDraftWorkspacePatch,
    options?: QuickDraftCommitOptions,
  ): Promise<{ ok: boolean; record?: QuickDraftRecord; reason?: string }>;
  currentAnnotations(): QuickDraftAnnotations;
  darkroomLayersOf(
    record?: QuickDraftRecord | null,
    projectId?: string | null,
  ): Array<{ kind: string; enabled: boolean; strength: number; mask: unknown[]; [key: string]: unknown }>;
  darkroomTargetDocumentId(record?: QuickDraftRecord | null, projectId?: string): string;
  developDocument(documentId?: string): Promise<boolean>;
  ensureDarkroomReady(projectId?: string | null): Promise<boolean>;
  focusQuickDraftPaper(): void;
  hasQuickDraftSelection(): boolean;
  lightroomForeignSubject(): boolean;
  lightroomIsReadOnly(): boolean;
  lightroomMenuRows(
    kind?: string,
  ): Array<{ action: string; label: string; checked?: boolean; disabled?: boolean }>;
  lightroomPeekFrame: QuickDraftVersion | null;
  lightroomSubject: QuickDraftLightroomSubject | null;
  lightroomSubjectIsOwnDraft(): boolean;
  lightroomWriteNotice(decision?: QuickDraftWriteDecision): string;
  noteLightroomReceipt(labelKey: string, options?: { model?: string }): void;
  openLightroomWindow(): Promise<void>;
  projectQuickDraft(projectId?: string | null, options?: { create?: boolean }): QuickDraftProjectSlot | null;
  quickDraftConnectedModelName(): string;
  quickDraftDisplayMode: string;
  quickDraftInteractionState(record?: QuickDraftRecord | null): {
    hasInput: boolean;
    hasOrganizableMaterial: boolean;
    [key: string]: unknown;
  };
  quickDraftModelAvailable(): boolean;
  quickDraftPanelActionable(panel?: string): boolean;
  quickDraftPanelVisible(panel?: string): boolean;
  quickDraftPhase(record?: QuickDraftRecord | null): string;
  quickDraftQuery<T extends HTMLElement = HTMLElement>(selector?: string): T | null;
  quickDraftQueryAll<T extends HTMLElement = HTMLElement>(selector?: string): T[];
  quickDraftRequestTimedOut(error: unknown, controller?: QuickDraftRequestState | null): boolean;
  quickDraftSetupSnapshot(record?: QuickDraftRecord | null): QuickDraftSetup;
  quickDraftUsesDrawerLayout(): boolean;
  refreshQuickDraftSelectControls(): void;
  refs: QuickDraftRefs;
  setBusy(isBusy: boolean): void;
  setQuickDraftStatus(message?: string, options?: { live?: boolean }): void;
  settleQuickDraftRequest(controller?: QuickDraftRequestState | null): void;
  syncLightroomMenuState(): void;
  syncQuickDraftAiAvailability(): void;
  syncQuickDraftEli5Ui(source?: QuickDraftRecord | null): void;
  syncQuickDraftPrimaryAction(record?: QuickDraftRecord | null, hasBody?: boolean): void;
  toggleQuickDraftPanel(panel?: string): boolean;
  updateQuickDraftEli5Lens(nextLens?: Partial<QuickDraftExplanationLens>): Promise<boolean>;
  updateQuickDraftShellState(record?: QuickDraftRecord | null): void;
}
