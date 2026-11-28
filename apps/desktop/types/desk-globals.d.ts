// Globals the desk's strict-checked core files read from other scripts.
// Each shape is read from its provider (named per entry); only what the
// checked files use is typed. A provider in the eager boot bundle
// (appRuntimePaths) is declared present: it has run before any caller can.
// A lazy provider is optional, and its callers must check for it.

export {};

declare global {
  /** app/vendor marked bundle (classic script, sets the global). */
  var marked: MarkedApi | undefined;

  /** core/config.js */
  interface DeskPerf {
    start(name: string, meta?: Record<string, unknown>): (extra?: Record<string, unknown>) => number;
    record(name: string, durationMs?: number, meta?: Record<string, unknown>): number;
  }

  /** core/storage-transactions.js — the fence, on the storage port. */
  interface DeskStorageTransactions {
    claimWriteFence(ownerId: unknown): Promise<WriteFence>;
    fenceKey: string;
    readWriteFence(): Promise<WriteFence | null>;
    releaseWriteFence(expectedFence: WriteFence | null | undefined): Promise<boolean>;
    transactionDone(transaction: IDBTransaction): Promise<void>;
  }

  /** core/storage-port.js — the desk's only storage boundary (P1a). */
  interface DeskStoragePort {
    kind: "web" | "apple";
    databaseName: string;
    schemaVersion: number;
    available(): boolean;
    open(): Promise<void>;
    close(): void;
    get(store: string, key: IDBValidKey): Promise<unknown>;
    getAll(store: string): Promise<unknown[]>;
    keys(store: string): Promise<IDBValidKey[]>;
    count(store: string): Promise<number>;
    put(store: string, value: unknown): Promise<void>;
    putKeyed(store: string, value: unknown, key: IDBValidKey): Promise<void>;
    delete(store: string, key: IDBValidKey): Promise<void>;
    clear(store: string): Promise<void>;
    readBatch(ops: ReadonlyArray<{ store: string, key?: IDBValidKey }>): Promise<Array<{ op: { store: string, key?: IDBValidKey }, ok: boolean, value?: unknown }>>;
    readAllBatch(stores: string[]): Promise<Record<string, unknown[]>>;
    keysBatch(stores: string[]): Promise<Record<string, IDBValidKey[]>>;
    readSnapshot(stores: string[]): Promise<Record<string, { values: unknown[], keys: IDBValidKey[] }>>;
    writeBatch(ops: ReadonlyArray<{ op: "put" | "delete" | "clear", store: string, value?: unknown, key?: IDBValidKey }>, options?: { expectFence?: WriteFence }): Promise<void>;
    mutate(store: string, key: IDBValidKey, decide: (current: unknown) => { put: unknown } | { delete: true } | null): Promise<{ put: unknown } | { delete: true } | null>;
    mutateBatch(ops: ReadonlyArray<any>, options?: { expectFence?: WriteFence, abortIf?: () => Error | null }): Promise<Array<{ put: unknown } | { delete: true } | null>>;
    stores(): Promise<string[]>;
    health(): Promise<{ ok: boolean, kind: string, name: string, version: number, stores: string[] }>;
    eraseAll(): Promise<void>;
    fenceKey: string;
    referencesForProject(projectId: string): Promise<unknown[]>;
    transitPlansForCity(cityId: string): Promise<unknown[]>;
    imageAttachmentsForProject(projectId: string): Promise<unknown[]>;
    appState: {
      get(groupId: string, key: string): Promise<unknown>;
      getMany(groupId: string, keys: string[]): Promise<Record<string, unknown>>;
      keys(groupId: string): Promise<string[]>;
      put(groupId: string, key: string, value: unknown): Promise<void>;
      putMany(groupId: string, entries: Array<{ key: string, value: unknown }>): Promise<void>;
      delete(groupId: string, key: string): Promise<void>;
    };
    legacyAppRecord(source: { db: string, store: string, record: IDBValidKey }): Promise<unknown>;
    legacyAppDatabaseExists(name: string): Promise<boolean>;
  }

  /** core/write-lease.js (the frozen object it publishes). */
  interface DeskWriteLease {
    instanceId: string;
    registerReadOnlyRule?: (rule: (element: any) => unknown) => () => void;
    acquire(): Promise<WriteLeaseResult>;
    acquireAtBoot(): Promise<WriteLeaseResult>;
    takeOver(): Promise<WriteLeaseResult>;
    requestTakeover(): Promise<WriteLeaseTakeoverResult>;
    cancelTakeover(): void;
    forceTakeOver(): Promise<WriteLeaseResult>;
    release(options?: { unload?: boolean }): Promise<void>;
    reconcile(): Promise<WriteLeaseResult>;
    reclaimOnFocus(): Promise<boolean>;
    isReadOnly(): boolean;
    isOwner(): boolean;
    canMutate(): boolean;
    isCurrentStoredWriter(): boolean;
    storedLeaseBelongsToMe(): boolean;
    assertCanWrite(): WriteFence;
    enterReadOnly(reason?: string): string;
    enterHandoff(reason?: string): string | false;
    restoreWriterAfterFailedHandoff(): void;
    showConflict(): boolean;
    showLost(): boolean;
    showDenied(): boolean;
    registerReadOnlyRule(rule: unknown): () => void;
    on(listener: (event: { type: string; owner?: string }) => void): () => boolean;
    initUi(): void;
    syncReadOnlySurface(): void;
    init(): void;
    keys: Readonly<{ storage: string; channel: string; heartbeatMs: number; staleMs: number; takeoverTimeoutMs: number }>;
  }

  /** core/local-lmstudio-client.js listModels()/loadModel() answers (fields the desk reads). */
  interface LocalModelEntry {
    id: string;
    name?: string;
    [field: string]: unknown;
  }
  interface LocalModelList {
    chatModels?: LocalModelEntry[];
    models?: LocalModelEntry[];
    embeddingModels?: LocalModelEntry[];
    autoLoad?: boolean;
    [field: string]: unknown;
  }
  interface LocalModelLoadResult {
    model?: string;
    context_length?: number;
    max_context_length?: number;
    max_context_source?: string;
    [field: string]: unknown;
  }

  /** app.js cloudConfig: the cloud model route the writer configured (fields the core reads). */
  interface CloudConfig {
    active?: boolean;
    provider?: string;
    model?: string;
    balance?: { currency?: string; total?: number | string };
    [field: string]: unknown;
  }

  /** The CodeMirror view behind a writing surface (features/writing-editor.js viewFor); only what the desk reads. */
  interface WritingEditorView {
    state: { selection: { main: { head: number } } };
    coordsAtPos(pos: number): { top: number; bottom: number } | null;
    scrollDOM: HTMLElement;
  }

  /** The assistant run state core/assistant-activity.js getState() reports (fields the desk reads). */
  interface AssistantActivityState {
    running?: boolean;
    state?: string;
    labelKey?: string;
    runId?: string;
    cancellable?: boolean;
    bringToFrontTarget?: unknown;
    ownerAppId?: string;
    [field: string]: unknown;
  }

  /**
   * The Control Strip's public face (features/control-strip.js); the window is
   * TypeScript. The module descriptor shape is typed in
   * packages/desk-islands/src/classic-desk.d.ts, where the window reads it;
   * the desk only passes descriptors through.
   */
  interface ControlStripApi {
    enable(): void;
    disable(): void;
    isEnabled(): boolean;
    registerModule(descriptor?: any): boolean;
    unregisterModule(id?: string): boolean;
    listModules(): any[];
    refreshStrip(moduleId?: string | null): void;
    refreshLanguage(): void;
    getMount(): HTMLElement | null;
    getState(): ControlStripState;
    handleModuleDrop(dragData?: { moduleId?: string } | null, event?: { clientX?: number } | null): void;
    renderSettings(): void;
    beginHotkeyRecording(): void;
    clearHotkey(): void;
    captureHotkey(event: KeyboardEvent): void;
    moveModuleInSettings(direction: number): void;
    setModuleEnabledFromSettings(enabled: boolean): void;
    selectModuleInSettings(moduleId: string): void;
    openModuleOwner(moduleId: string): void;
    resetToDefaults(): void;
    [member: string]: any;
  }

  /** The Quick Draft globals a classic sibling still calls (stack plan P3). */
  function notePasteLineShift(textarea: any, shift?: any): void;
  function updateSourceCount(): void;


  /** The Quick Draft globals the classic desk still calls (stack plan P3). */
  let adjustmentLayerCompositionInstruction: any;
  let adjustmentLayerLabelKey: any;
  let adjustmentLayerState: any;
  let adoptFirstImpression: any;
  let applyAdjustmentLayers: any;
  let askClioTalk: any;
  let attachQuickDraftMarkdownEditor: any;
  let collectVentOutline: any;
  let confirmHandsOnFromAnnotations: any;
  let copyQuickDraftMarkdown: any;
  let currentCompositeState: any;
  let currentQuickDraftDisplayMode: any;
  let currentQuickDraftGrainZoom: any;
  let developAdjustmentLayers: any;
  let developQuickDraftTraffic: any;
  let enabledAdjustmentLayers: any;
  let exportQuickDraftMarkdown: any;
  let generateQuickDraftTraffic: any;
  let hasOrganizedCards: any;
  let importChatScreenshots: any;
  let isVentIntakeActive: any;
  let leaveQuickDraftPreview: any;
  let lightroomNoteStep: any;
  let lightroomRunPlan: any;
  let lightroomStepBefore: any;
  let markdownSlot: any;
  let moveAdjustmentLayer: any;
  let observeQuickDraftLayerLayout: any;
  let protectSelectionFromTextarea: any;
  let protectedSentinelBlock: any;
  let quickDraftActiveLayerKind: any;
  let quickDraftExpandedLayerKind: any;
  let quickDraftLastComposite: any;
  let quickDraftLastCompositeKey: any;
  let quickDraftMarkdownPreview: any;
  let quickDraftPreviewHost: any;
  let quickDraftPreviewIsOpen: any;
  let quickDraftTrackBusy: any;
  let quickDraftTrackOwnsPaper: any;
  let quickDraftTrackShouldDevelop: any;
  let refreshQuickDraftPreviewIfOpen: any;
  let renderAdjustmentLayers: any;
  let renderClassifySummaries: any;
  let renderDecisionStatuses: any;
  let renderIntake: any;
  let renderProtectedRangeControls: any;
  let renderQuickDraftPreviewPane: any;
  let renderQuickDraftVersions: any;
  let renderSourceMap: any;
  let renderStrategyReport: any;
  let restoreDumpToBody: any;
  let restoreQuickDraftVersion: any;
  let returnFromWalk: any;
  let runClioTalkAction: any;
  let runNextAction: any;
  let saveQuickDraftAsProjectDocument: any;
  let saveQuickDraftAsProjectDocumentFor: any;
  let scopeSelectionToLayer: any;
  let selectQuickDraftAdjustmentLayer: any;
  let selectQuickDraftMaterial: any;
  let sendQuickDraftToReviewDesk: any;
  let setLightroomStatus: any;
  let setPostDraftChipsVisible: any;
  let setQuickDraftDisplayMode: any;
  let setQuickDraftGrainZoom: any;
  let setQuickDraftTrack: any;
  let shareQuickDraftMarkdown: any;
  let sourceRecordsFromForm: any;
  let stableId: any;
  let startWritingNow: any;
  let switchToMultiFinder: any;
  let syncQuickDraftDrawerButtons: any;
  let syncQuickDraftLayerDetailPlacement: any;
  let syncQuickDraftMobileAdjustmentActions: any;
  let syncQuickDraftTemplateUi: any;
  let syncQuickDraftTrackToggle: any;
  let textExcerpt: any;
  let toggleQuickDraftComposite: any;
  let toggleQuickDraftLayerDetail: any;
  let toggleQuickDraftLayerDisclosure: any;
  let transferQuickDraftToTeachText: any;
  let updateAdjustmentLayer: any;
  let useMountedSources: any;
  let ventEntryCount: any;

  interface Window {
    webkit?: any;
    /** features/control-strip.js (lazy) */
    AISystem6AppBridgeHost?: { publishedContext?: (appId: string) => { query?: unknown } | null | undefined };
    /** features/control-strip.js (lazy); the window is packages/desk-islands/src/windows/control-strip/window.ts. */
    AISystem6ControlStrip?: ControlStripApi;
    AISystem6ControlStripLoaded?: any;
    AISystem6ControlStripModules?: any;
    /** core/runtime.js */
    AISystem6Runtime: {
      renderTaskOwner?: (task: string) => string;
      deferRenderTask?: (...tasks: string[]) => void;
      scheduleRenderTask: (...tasks: string[]) => void;
      mountApplication?: (...args: unknown[]) => unknown;
      forEachCommand?: (visit: (command: { isAvailable: () => unknown; [field: string]: unknown }, action: string) => void) => void;
      flushDeferredRenderTasks?: (windowName: string) => void;
      [member: string]: any;
    };
    /** core/persistence-status.js */
    AISystem6DeskPersistence: {
      markDirty: (kind?: string, recordId?: unknown) => void;
      markDeleted: (kind: string, recordId: unknown) => void;
      noteRecordConflict: (key: string, id: string) => boolean;
      conflictCount: () => number;
      getLastStats: () => { storesTouched: string[]; puts: number; deletes: number; settingsWritten: boolean; durationMs: number };
    };
    /** core/guest-executor.js */
    AISystem6QuickDraftComposition?: any;
    AISystem6ProtectedRanges?: any;
    AISystem6TextQuote?: any;
    AISystem6DocumentRevisions?: any;
    AISystem6DarkroomStore?: any;
    AISystem6RebuildPack?: any;
    AISystem6GuestExecutor: {
      [member: string]: any;
      getApprovals?: () => Record<string, unknown>;
      getServers?: () => Record<string, unknown>;
      getDeskId?: () => string;
      setApprovals?: (value: unknown) => void;
      setServers?: (value: unknown) => void;
      setDeskId?: (value: unknown) => void;
    };
    /** core/app-admissions.js */
    AISystem6Admissions: any;
    /** core/state-stores.js */
    AISystem6DeskCommits: { enqueue?: <T>(task: () => T | Promise<T>) => Promise<T> };
    /** core/service-capabilities.js */
    AISystem6Capabilities: {
      [member: string]: any;
      capabilityAvailable: (name: string) => boolean;
      /** Throws synchronously when the service is unavailable; HTTP-backed providers answer a fetch Response. */
      requestService: <T = Response>(name: string, input?: unknown) => Promise<T>;
    };
    /** features/built-in-model-door.js (lazy) */
    AISystem6BuiltInModelDoor?: { show: () => void };
    /** features/ios-app-switches.js (lazy, iOS) */
    AISystem6IosAppSwitches?: { key: string; show: () => Promise<void>; refresh: () => Promise<void>; restart: () => void };
    /** features/cloud-model.js */
    syncAiSourceChoice: () => void;
    /** core/local-lmstudio-client.js */
    AISystem6LocalLMStudio: {
      [member: string]: any;
      defaultBaseUrl: (provider?: string) => string;
      listModels: (options?: Record<string, unknown>) => Promise<LocalModelList>;
      loadModel: (model: string, options?: Record<string, unknown>) => Promise<LocalModelLoadResult>;
    };
    /**
     * The About window (stack plan P3): TypeScript,
     * packages/desk-islands/src/windows/about/window.ts, in the lazy islands
     * bundle; features/about-desk.js installs it when that lazy module loads.
     */
    AISystem6About: Readonly<{
      open: (options?: { face?: string; play?: boolean; startup?: boolean }) => Promise<boolean>;
      render: () => void;
      closing: () => Promise<void>;
      playFilm: () => Promise<boolean>;
      openProjectSite: () => Promise<string>;
      openReleaseNotes: () => Promise<string>;
    }>;
    /** core/assistant-activity.js */
    AISystem6AssistantActivity: {
      [member: string]: any;
      getState: () => AssistantActivityState;
      cancelActiveRun: () => unknown;
      bringToFront: () => unknown;
    };
    /** core/derived-index-queue.js */
    AISystem6DerivedIndexQueue: any;
    /** core/journey-gates.js */
    AISystem6JourneyGates?: {
      syncDeskProbe?: () => void;
      isJourneyShellWindow?: (name: string) => boolean;
      markShellWindow?: (win: HTMLElement, name: string) => void;
      closeSiblingJourneyAccessories: (name: string) => Promise<unknown>;
    };
    /** core/run-receipts.js */
    AISystem6RunReceipts: { queryReceipts: (options?: { projectId?: string; limit?: number; includeRunning?: boolean }) => RunReceiptFile[]; recordUserAction?: (...args: any[]) => any; [member: string]: any };
    /** features/stickies.js (lazy installer); the window is packages/desk-islands/src/windows/stickies/window.ts. */
    AISystem6Stickies: { boot: () => unknown; attach?: (...args: unknown[]) => unknown; render?: (...args: unknown[]) => unknown; undo: (...args: any[]) => any; add: (...args: any[]) => any; [member: string]: any };
    /** core/tinyjs-shell.js (lazy; Mac shell only) */
    AISystem6TinyShell?: { isInstalling: () => boolean; notify: (...args: unknown[]) => unknown; [member: string]: any };
    /** core/web-platform.js */
    AISystem6WebPlatform: { renderProjectStorageStatus?: () => void; [member: string]: any };
  }

  // Read by core/window-manager.js. Generated from its uses, then refined where a
  // return value is dereferenced; a member typed (...args: unknown[]) => unknown
  // is one whose answer window-manager only tests or ignores.
  interface Window {
    /** app/features/extracted-apps.js (lazy) */
    AISystem6AppFrames?: { beforeClose: (...args: unknown[]) => unknown; checked: (...args: unknown[]) => unknown; [member: string]: any };
    /** app/core/application-registry.js */
    AISystem6ApplicationRegistry: {
      [member: string]: any;
      disposeApplication: (...args: unknown[]) => unknown;
      applicationObjectAvailability?: (fileId: unknown, action: string) => { available?: boolean };
      dispatchApplicationIntent?: (...args: any[]) => any;
      openProjectObject?: (...args: any[]) => any;
      applicationsForItemKind?: (...args: any[]) => any;
      itemKind?: (...args: any[]) => any;
    };
    /** app/features/cmf-studio.js (lazy) */
    AISystem6CMFStudio?: { currentView: (...args: unknown[]) => unknown; cancelRender: (...args: unknown[]) => unknown };
    /** app/features/clio-chart.js (lazy) */
    AISystem6ClioChart?: {
      [member: string]: any; mode: (...args: unknown[]) => unknown; currentProjection: (...args: unknown[]) => unknown; attach?: (...args: unknown[]) => unknown; [member: string]: any };
    /** app/features/clio-chart-workbook.js (lazy) */
    AISystem6ClioChartWorkbook?: { listed: (...args: unknown[]) => unknown; current: () => unknown; close: () => Promise<unknown>; [member: string]: any };
    /** app/features/clio-diagram.js (lazy) */
    AISystem6ClioDiagram?: { current: () => { title?: string; [field: string]: unknown } | null | undefined; proposeEdit?: (text: string) => unknown; [member: string]: any };
    /** app/features/clio-paint.js (lazy) */
    AISystem6ClioPaint?: { menuChecked: (...args: unknown[]) => unknown; [member: string]: any };
    /** app/features/clio-project-window.js (lazy) */
    AISystem6ClioProjectWindow?: { currentView: (...args: unknown[]) => unknown; attach?: (...args: unknown[]) => unknown; render?: (...args: unknown[]) => unknown; [member: string]: any };
    AISystem6ClioProjectWindowLoaded?: any;
    AISystem6DragDrop?: any;
    AISystem6FinderDragLoaded?: any;
    AISystem6CloudModel?: any;
    AISystem6Extensions?: any;
    AISystem6WritingDemoLoaded?: any;
    AISystem6ProjectBackupExportData?: any;
    AISystem6FileImportExtractors?: any;
    AISystem6AdoptImportedDeskBases?: any;
    AISystem6SharedProjectDisks?: any;
    AISystem6OpenQuestions?: any;
    AISystem6DeskDock?: any;
    AISystem6OutlineClaimLoaded?: any;
    PDFLib?: any;
    AISystem6ReaderOrganize?: any;
    AISystem6PdfOrganize?: any;
    AISystem6SlidesExportLoaded?: any;
    AISystem6WritingToolsPrompts?: any;
    SpeechRecognition?: any;
    webkitSpeechRecognition?: any;
    AISystem6QuickDraftListen?: any;
    AISystem6SystemSounds?: any;
    AISystem6BootProgress?: any;
    AISystem6ClioWriteFonts?: any;
    AISystem6StickiesLoaded?: any;
    AISystem6WindowBrowseLoaded?: any;
    AISystem6WindowPeekLoaded?: any;
    AISystem6SameOriginProviders?: any;
    AISystem6AboutLoaded?: boolean;
    AISystem6ReleaseNotes?: any;
    AISystem6AboutChapters?: any;
    AISystem6WordDiff?: any;
    AISystem6RoundtripReview?: any;
    AISystem6ReviewDeskPanelLoaded?: any;
    AISystem6BuildInfo?: any;
    AISystem6LazyScriptTimeoutMs?: any;
    AISystem6EnsureThemeLabModule?: any;
    AISystem6EnsureAppHost?: any;
    AISystem6EnsureClioWorksFindModule?: any;
    AISystem6EnsureManuscriptRoundTripModule?: any;
    AISystem6EnsureClioworksMailMerge?: any;
    AISystem6UnifiedSpecContracts?: any;
    AISystem6ChatCachePolicyLoader?: any;
    AISystem6DesktopMaintenance?: any;
    AISystem6LightroomDevelop?: any;
    AISystem6LiquidGlassOverlayLoaded?: any;
    AISystem6NextstepWritingFlow?: any;
    AISystem6WasmHostContract?: any;
    AISystem6DictionaryHelpLoaded?: any;
    AISystem6DockMinimizeFx?: any;
    AISystem6WritingAgent?: any;
    ClioWorksUnifiedContracts?: any;
    AISystem6VideoDocMapLoaded?: any;
    AISystem6VideoHKRR?: any;
    AISystem6FinderSpaceLoaded?: any;
    AISystem6WalkTranscript?: any;
    AISystem6QuickDraftIntake?: any;
    AISystem6ImagePromptStudioLoaded?: any;
    AISystem6Proactive?: any;
    AISystem6Native?: any;
    AISystem6TimeMachineNative?: any;
    AISystem6FinderDragPending?: any;
    AISystem6DeskFindLoaded?: any;
    AISystem6DemoDisksPanel?: any;
    AISystem6SharedProjectDisksIndex?: any;
    AISystem6DiskPeekLoaded?: any;
    AISystem6WordExport?: any;
    AISystem6StorageFingerprint?: any;
    AISystem6WinInst?: any;
    AISystem6DictationSession?: any;
    AISystem6DictationPadLoaded?: any;
    AISystem6DictationPad?: any;



    AISystem6AgentToolRegistry?: any;
    AISystem6AgentRoles?: any;

    AISystem6UserRecoveryMessages?: any;
    syncCloudModelControls?: any;
    migrateTinyShellCloudCredential?: any;

    AISystem6TimeMachineEngines?: any;
    AISystem6IworkReading?: any;
    AISystem6ReaderPages?: any;
    AISystem6VideoTranscript?: any;
    AISystem6EmbeddingRoute?: any;
    AISystem6RetrievalRuntime?: any;
    AISystem6EmbedInBrowser?: any;
    /** app/features/clio-stage.js (lazy) */
    AISystem6ClioStage?: { proposeEdit?: (text: string) => unknown; attach?: (...args: unknown[]) => unknown; [member: string]: any };
    /** app/features/clio-stage-native.js (lazy) */
    AISystem6ClioStageNative?: { current: () => unknown; close: () => Promise<unknown>; [member: string]: any };
    /** app/features/cliotalk-shell.js (lazy) */
    AISystem6ClioTalkShell?: { canSearch: (...args: unknown[]) => unknown; search?: (...args: any[]) => any; [member: string]: any };
    /** app/features/clio-write.js (lazy) */
    AISystem6ClioWrite?: { current: () => unknown; close: () => Promise<unknown>; [member: string]: unknown };
    /** app/core/desk-undo.js */
    AISystem6DeskUndo: any;
    /** app/features/docmap.js (lazy) */
    AISystem6DocMapLoaded: unknown;
    /** app/features/endfield-terminal.js (lazy) */
    AISystem6EndfieldSideAsk?: { query?: string; [field: string]: unknown } | null;
    /** app/core/finder-desk.js (lazy) */
    AISystem6FinderDesk?: { iconsRect: () => DOMRect | { left: number; top: number; right: number; bottom: number; width: number; height: number; x: number; y: number } | null | undefined; [member: string]: any };
    /** app/core/finder-ops.js (lazy) */
    AISystem6FinderOps: { cleanUpState: () => { ok?: boolean; label?: string }; [member: string]: any };
    /** app/core/window-instances.js (lazy) */
    AISystem6InstanceDocState?: { focus: (...args: unknown[]) => unknown };
    /** app/core/window-manager.js */
    AISystem6InvalidateWindowAutoLayout: unknown;
    /** app/features/liquid-cover.js (lazy) */
    AISystem6LiquidCover?: { open: (...args: unknown[]) => unknown; [member: string]: any };
    /** app/features/clio-chart-workbook.js (lazy) */
    AISystem6MenuMarks: (...args: unknown[]) => unknown;
    /** app/core/nextstep-menus.js (lazy) */
    AISystem6NextstepMenus?: { rootRect: () => DOMRect | null | undefined; sync: () => void; [member: string]: any };
    /** app/core/window-manager.js */
    AISystem6PocketDesk: unknown;
    /** app/features/duo-pocket-desk.js (lazy) */
    AISystem6PocketDeskSurface?: { sync: (...args: unknown[]) => unknown; screenBottom?: () => number | undefined };
    /** app/features/duo-pocket-desk.js sets this once loaded */
    AISystem6PocketDeskLoaded?: boolean;
    /** Viewport Segments API (foldables); absent where the browser has none */
    viewport?: { segments?: readonly DOMRect[] | null };
    /** app/core/prompt-file-runtime.js */
    AISystem6PromptFilesRuntime: { resolvePromptFile: (id: string, projectId?: string | null, language?: string) => { body?: string; status?: string } | null | undefined; [member: string]: any };
    /** app/features/quick-draft-handoff.js (lazy) */
    AISystem6QuickDraft: { syncMenuState: (...args: unknown[]) => unknown; open: (...args: unknown[]) => unknown; openLightroom: (...args: unknown[]) => unknown; noteLightroomClosed: (...args: unknown[]) => unknown; displayMode: () => unknown; panelVisible: (panel: unknown) => unknown; hasSubjectBody: () => unknown; hasBody: () => unknown; canPreviewAdjustments: () => unknown; canDevelop: () => unknown; lightroomMenuRows?: (rowKind: unknown) => Array<{ action: string, label: string }>; [member: string]: any };
    /** app/features/draft-desk.js (lazy) */
    AISystem6QuickDraftRuntime?: any;
    AISystem6Content?: any;
    /** app/core/aaron-blog-grounding.js (lazy) */
    AISystem6SideAskAnchors?: Record<string, { label: () => string; [field: string]: unknown } | undefined>;
    /**
     * The Soundscape window (stack plan P3): TypeScript,
     * packages/desk-islands/src/windows/soundscape/window.ts, in the lazy
     * islands bundle; features/soundscape.js installs the window when that lazy
     * module loads (its loader brings the islands bundle in first). The Control
     * Strip reads playback and volume through this API without opening the
     * window, the window manager's menus read the repeat/shuffle state, and the
     * menu's own availability gate reads the has-queue/can-save answers.
     */
    AISystem6Soundscape?: {
      attach: () => void;
      ensureRuntime: () => Promise<boolean>;
      runMenuCommand: (command: string) => unknown;
      hasQueue: () => boolean;
      canSaveMoment: () => boolean;
      canLinkProject: () => boolean;
      currentRepeatMode: () => string;
      currentShuffleMode: () => string;
      currentShuffleKind: () => string;
      getVolumeSnapshot: () => { volume: number; muted: boolean };
      setVolumeLevel: (level: unknown) => void;
      /**
       * playerState, isPlaying, source, currentIndex, currentTitle and the
       * queue; the Control Strip's menu reads the richer subscriber fields
       * (shuffle, repeat) from the same object, which answer undefined here,
       * so the shape stays loose exactly as it was before the window moved.
       */
      getPlayerSnapshot: () => any;
      subscribePlayer: (listener: (snapshot: Record<string, unknown>) => void) => () => void;
      playSceneIndex: (index: unknown) => Promise<boolean>;
      [member: string]: any;
    };
    AISystem6SoundscapeLoaded?: boolean;
    AISystem6LocalBridge?: any;
    /** app/core/api-origin.js: same-origin /api calls. On the desktop `fetch` is window.fetch; on iOS it dispatches in process. */
    AISystem6ApiOrigin: {
      kind: string;
      fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
      request(path: string, options?: any): Promise<{ ok: boolean; status: number; data?: any; error?: string }>;
      register(key: string, handler: (request: any) => any): () => boolean;
      has(key: string): boolean;
    };
    /** app/core/theme-registry.js (lazy) */
    AISystem6Theme: {
      [member: string]: any;
      hasCapability: (...args: unknown[]) => unknown;
      getCurrentTheme: (...args: unknown[]) => unknown;
      themes: Array<{ id: string, labelKey: string, label?: string, releaseReady?: boolean, polishPending?: boolean }>;
      getReleaseReadyThemes: () => Array<{ id: string, labelKey: string, label?: string, releaseReady?: boolean, polishPending?: boolean }>;
    };
    /**
     * The Theme Lab window (stack plan P3): TypeScript,
     * packages/desk-islands/src/windows/theme-lab/window.ts, in the lazy
     * islands bundle; features/theme-lab.js installs the window when that lazy
     * module loads (its loader brings the islands bundle in first). The window
     * manager's close path calls cleanup(), the working-session restore calls
     * restore(), and an appearance change resyncs an open Lab through sync().
     */
    AISystem6ThemeLab?: {
      attach: () => void;
      cleanup: () => void;
      restore: () => void;
      sync: (theme?: unknown) => void;
      refreshLanguage: () => void;
      showPanel: (name: string) => void;
      measurePolishBoards: (win?: unknown) => unknown;
      renderPolishBoards: (theme?: unknown) => unknown;
    };
    AISystem6ThemeAuthoring?: any;
    AISystem6DarkroomDevelop?: any;
    AISystem6DarkroomRecord?: any;
    AISystem6SystemIcons?: any;
    AISystem6WindowFrameBar?: any;
    AISystem6FinderList?: { create: (rows: any) => any; [member: string]: any };
    AISystem6ThemeLabLoaded?: any;
    /** windows/theme-lab (lazy bundle): the pure authoring kernel the contracts run. */
    AISystem6ThemeLabInternals?: any;
    /** app/core/window-fullscreen.js (lazy) */
    AISystem6WindowFullscreen?: { eligible: (...args: unknown[]) => unknown; exit: (...args: unknown[]) => unknown; [member: string]: any };
    /** app/core/window-instances.js (lazy) */
    AISystem6WindowInstances?: { dropTabs: (...args: unknown[]) => unknown; open?: (...args: any[]) => any; whitelist?: (...args: any[]) => any; [member: string]: any };
    /** app/core/window-minimize.js (lazy) */
    AISystem6WindowMinimize: { minimize: (...args: unknown[]) => unknown; restore: (...args: unknown[]) => unknown; restoreFocus: (...args: unknown[]) => unknown; syncLamp: (...args: unknown[]) => unknown; minimizeEnabled: (...args: unknown[]) => unknown; lampEnabled: (...args: unknown[]) => unknown; dockVisible: (...args: unknown[]) => unknown; releaseCapture: (...args: unknown[]) => unknown; [member: string]: any };
    /** app/core/window-peek.js (lazy) */
    AISystem6WindowPeek?: { endPeek: (...args: unknown[]) => unknown; shadePeekWindow: () => HTMLElement | null; isWindowPeeking: (win: HTMLElement | null) => boolean; beginPeek?: (...args: any[]) => any; [member: string]: any };
    /** app/core/window-pin-controls.js (lazy) */
    AISystem6WindowPinControls?: { changed: (...args: unknown[]) => unknown; isSuspended: (...args: unknown[]) => unknown; entries?: (...args: any[]) => any[]; [member: string]: any };
    /** app/core/window-preview.js (lazy) */
    AISystem6WindowPreview?: { release: (...args: unknown[]) => unknown; remember: (...args: unknown[]) => unknown; [member: string]: any };
    /** app/core/windowshade.js (lazy) */
    AISystem6WindowBrowse?: any;
    AISystem6StateStores?: any;
    AISystem6FinderDrag?: any;
    AISystem6FinderOpsLoaded?: any;
    AISystem6FinderObjectsLoaded?: any;
    AISystem6FinderSpace?: any;
    AISystem6AuthorThesis?: any;
    AISystem6BuiltInLocal?: any;
    AISystem6ChatCompaction?: any;
    AISystem6ChatContextCapabilities?: any;
    AISystem6ChatRunDetails?: any;
    AISystem6ChatVent?: any;
    AISystem6ClioProvider?: any;
    AISystem6EndfieldSource?: any;
    AISystem6Humanizer?: any;
    AISystem6ModelRoles?: any;
    AISystem6ModelTaskRuntime?: any;
    AISystem6ProductContext?: any;
    AISystem6ProductHelpRuntime?: any;
    AISystem6PromptFiles?: ReadonlyArray<{ category?: string; name?: string; id?: string; [member: string]: any }>;
    AISystem6SendLocalModelTask?: any;
    AISystem6SystemIntegrity?: any;
    AISystem6WritingAgentRuntime?: any;
    __compactionRoleLabel?: any;
    fetchCloudBalanceSilent?: any;
    lastAutoSkillCall?: any;
    lastClioBackupError?: any;
    lastClioTalkUsage?: any;
    lastContextLoadout?: any;
    lastContextManifest?: any;
    lastLocalModelResponseApi?: any;
    lastLocalModelResponseId?: any;
    lastSkillSuggestion?: any;
    lastTaskExplicitInputFiles?: any;
    lastTaskHarnessFile?: any;
    lastTaskImageInputs?: any;
    lastTaskInputFiles?: any;
    lastTaskInvocationId?: any;
    lastTaskPromptFiles?: any;
    lastTaskRetrospectiveIds?: any;
    lastTaskRunManifest?: any;
    lastTaskSkillFiles?: any;
    lastTaskSkillIds?: any;
    lastTaskSkillReceipt?: any;
    lastWritingAgentGenerated?: any;
    lastWritingAgentRun?: any;
    lastEditedWritingSurface?: any;
    nextTaskSkillIds?: any;
    nextTaskHarnessFileId?: any;
    nextTaskInputFileIds?: any;
    nextTaskRetrospectiveIds?: any;

    AISystem6WindowShadePreferences?: any;
    AISystem6WindowShade?: { slideVisibility: (...args: unknown[]) => unknown; available: (...args: unknown[]) => unknown; detach: (...args: unknown[]) => unknown; tile: (...args: unknown[]) => unknown; slideState: (win: HTMLElement | null) => { edge?: string, hidden?: boolean, [field: string]: unknown } | null; [member: string]: any };
    /** app/core/wireup.js */
    AISystem6WireWindowChrome: (...args: unknown[]) => unknown;
    /** app/vendor/writing-editor.js (lazy) */
    AISystem6WritingEditor?: { viewFor: (element: Element) => WritingEditorView | null | undefined; [member: string]: any };
    /** app/features/writing-safety.js (lazy) */
    AISystem6WritingSafety?: { canFollowLink: (...args: unknown[]) => unknown };

  }

  interface Window {
    /** core/clio-project.js (lazy): the pure plan model, read by the ClioProject window. */
    AISystem6ClioProject?: Readonly<Record<string, any>>;
    /** core/project-disk-backup.js (lazy): backup validation, integrity and id remapping, read by export-import. */
    AISystem6ProjectDiskBackup: Readonly<Record<string, any>>;
    /** core/project-disk-backup.js sets this once its API is installed (config.js waits for it). */
    AISystem6ProjectDiskBackupLoaded?: boolean;
    /** core/config.js */
    AISystem6Perf: DeskPerf;
    /** core/storage-port.js */
    AISystem6StoragePort: DeskStoragePort;
    /** core/window-registry.js — the registry read face moved to a namespace (P4 pre-B). */
      AISystem6WorkingSession: {
        scheduleWorkingSessionSave(delay?: number): void;
        listWorkingSessionScopeKeys(): Promise<string[]>;
      };
    /** features/project-cd-print.js (lazy) — Project CD/Word print entry points. */
    AISystem6CdPrint: {
      printCurrentTeachTextDocument(...args: any[]): any;
      exportActiveDocumentAsWord(...args: any[]): any;
      exportSelectedProjectCdItemAsWord(...args: any[]): any;
    };
    /** features/hkrr-review.js (lazy) — the Finder Label suggestion. */
    AISystem6HkrrReview: {
      suggestFinderLabelForClaimCheck(...args: any[]): any;
    };
    /** features/mingming-lens.js (lazy) — the Mingming rewrite prompt. */
    AISystem6MingmingLens: {
      buildMingmingRewritePrompt(...args: any[]): any;
    };
    /** features/video-docmap.js (lazy) — the model-backed video DocMap builder. */
    AISystem6VideoDocMap: {
      buildVideoDocMapWithModel(...args: any[]): any;
    };
    /** features/findpath.js (lazy) — the find-path searched marker. */
    AISystem6FindPath: {
      markFindPathSearched(...args: any[]): any;
    };
    /** features/teachtext-writing.js (lazy) — last-reply clip/insert helpers. */
    AISystem6TeachtextWriting: {
      clipLastReplyToScrapbook(...args: any[]): any;
      insertLastReplyIntoTeachText(...args: any[]): any;
    };
    /** features/file-disk.js — File Floppy mount/eject/remove coordination surface. */
    AISystem6Floppy: {
      fileDiskKindLabel(...args: any[]): any;
      buildMountedFileDiagnostic(...args: any[]): any;
      mountedFileDiagnostic(...args: any[]): any;
      formatFileDiskFailureSummary(...args: any[]): any;
      formatFileDiskFailureTitle(...args: any[]): any;
      ejectTextDisk(...args: any[]): any;
      removeMountedFileChunks(...args: any[]): any;
      removeMountedFilesByName(...args: any[]): any;
      removeSelectedMountedFile(...args: any[]): any;
      ejectSelectedMountedFile(...args: any[]): any;
      removeMountedFilesToTrash(...args: any[]): any;
      addMountedTextDiskToProject(...args: any[]): any;
    };
    /** features/teachtext-accessories.js — shared TeachText/dictation helpers (P4 pre-B/B6). */
    AISystem6Accessories: {
      dictationDestinationLabel(...args: any[]): any;
      normalizeTodoDaItems(...args: any[]): any;
      captureSelectionClipboard(...args: any[]): any;
    };
    /** features/slides-export.js (lazy) — Markdown to slides export entry points. */
    AISystem6SlidesExport: {
      generateMarpMarkdownAndOpenClioStage(...args: any[]): any;
      makeClioStageDeckFromSource(...args: any[]): any;
      printActiveMarkdownToSlidesAi(...args: any[]): any;
      printSlidesWithSetup(...args: any[]): any;
    };
    /** features/lightroom-develop.js (lazy) — the Lightroom develop coordination surface. */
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
    /** features/outline-claim.js (lazy) — the outline/claim route commands (P4 pre-B/B6). */
    AISystem6OutlineClaim: {
      generateOutline(...args: any[]): any;
      organizeQuestionSheet(...args: any[]): any;
      organizeQuestionSheetCore(...args: any[]): any;
      applyOrganizedQuestionSheet(...args: any[]): any;
      expandOutline(...args: any[]): any;
      runOutlineOperation(...args: any[]): any;
      polishDraft(...args: any[]): any;
      suggestDraft(...args: any[]): any;
      runClaimCheck(...args: any[]): any;
    };
    /** features/selection-services.js — shared selection context and commands (P4 pre-B/B6). */
    AISystem6SelectionServices: {
      getSearchProviderLabel(...args: any[]): any;
      updateSearchProviderLabels(...args: any[]): any;
      selectionLabelForContext(...args: any[]): any;
      textControlSelectionContext(...args: any[]): any;
      teachTextSelectionContext(...args: any[]): any;
      textControlContextFromElement(...args: any[]): any;
      elementSelectionContext(...args: any[]): any;
      readerSelectionContext(...args: any[]): any;
      getSelectionServiceContext(...args: any[]): any;
      rememberSelectionServiceContext(...args: any[]): any;
      runSelectionServiceCommand(...args: any[]): any;
    };
    /** features/writer-guide.js — onboarding and Writer Mode entry points (P4 pre-B/B6). */
    AISystem6WriterGuide: {
      enterWriterMode(...args: any[]): Promise<any>;
      leaveWriterMode(...args: any[]): Promise<any>;
      isClioIntroductionActive(...args: any[]): boolean;
      completeClioOnboarding(...args: any[]): Promise<any>;
      openAboutFirstTime(...args: any[]): Promise<any>;
      useThisWindowForClio(...args: any[]): Promise<any>;
      openModelSettings(...args: any[]): Promise<any>;
    };
    /** core/actions.js — the desk's one action-dispatch entry (P4 pre-B/B4). */
    AISystem6Actions: {
      handleAction(...args: any[]): any;
      getApplicationActionHandlers(...args: any[]): any;
    };
    /** core/persistence-status.js — the desk record's save/load entry points (P4 pre-B). */
    AISystem6DeskState: {
      saveDeskState(): Promise<boolean>;
      loadDeskState(): Promise<{ status: string; projectId: string }>;
    };
    AISystem6BalloonHelp: {
      balloonHelpElement(target: unknown): unknown;
      balloonHelpKeyFor(target: unknown): unknown;
      runtimeUnavailableReasonKey(reason: unknown): string;
      actionUnavailableReasonKey(reason: unknown): string;
      disabledMenuBalloonHelpKey(control: unknown): string;
      syncDisabledMenuBalloonHelp(): void;
      syncWindowBalloonHelpTargets(): void;
      describeBalloonHelpTarget(target: unknown): unknown;
    };
    /** core/config.js — the desk's i18n namespace and hoisted `tr` shorthand. */
    AISystem6I18n: {
      t(...args: any[]): any;
    };
    /** core/local-lmstudio-client.js (lazy) */
    AISystem6LocalLMStudioLoaded?: boolean;
    AISystem6LazyLoader: {
      ensureLocalLmStudioModule(): Promise<unknown>;
      ensureWritingAgentModule(): Promise<unknown>;
      ensureAboutModule(): Promise<unknown>;
      ensureAboutThisMacModule(): Promise<unknown>;
      ensureAgentCloudModule(): Promise<unknown>;
      ensureAlarmClockAgentModule(): Promise<unknown>;
      ensureAlarmClockModule(): Promise<unknown>;
      ensureBuiltInModelDoorModule(): Promise<unknown>;
      ensureIosAppSwitchesModule(): Promise<unknown>;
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
    // Classic Quick Draft records are untyped shapes in the desk's JS; this is
    // the existing globals convention, not a new adapter boundary.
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
    /** core/features/reader.js — the reading pipeline's coordination surface (P4 pre-B). */
    AISystem6Reader: {
      readerBodyMarkdown(...args: any[]): any;
      renderReaderDocumentView(...args: any[]): any;
      revealReaderVideoTranscriptRange(...args: any[]): any;
      clipReaderSelection(...args: any[]): any;
    };
    /** features/translation.js — translation and style-check entry points (P4 pre-B). */
    AISystem6Translation: {
      detectTextLanguage(...args: any[]): any;
      currentTranslationModel(...args: any[]): any;
      formatTranslationMeta(...args: any[]): any;
      getTeachTextTranslationTarget(...args: any[]): any;
      getTranslationTargetForUi(...args: any[]): any;
      getTeachTextSelectionInfo(...args: any[]): any;
      translateTeachTextDocument(...args: any[]): any;
      runTeachTextStyleCheck(...args: any[]): any;
    };
    /** features/scrapbook.js — clipping and transfer formatting (P4 pre-B). */
    AISystem6Scrapbook: {
      markSelectedScrapAsOpenQuestion(...args: any[]): any;
      migrateMachineClipBody(...args: any[]): any;
      getAssistantSelection(...args: any[]): any;
      clipAssistantSelection(...args: any[]): any;
      clipTeachTextSelectionToScrapbook(...args: any[]): any;
      formatScrapsForTransfer(...args: any[]): any;
      formatScrapBilingualMarkdown(...args: any[]): any;
      scrapHasTranslation(...args: any[]): any;
    };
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
    AISystem6ProjectDisk: {
      displayFolderName(...args: any[]): any;
      loadActiveProjectReferences(...args: any[]): any;
      preferredFolderName(...args: any[]): any;
      setProjectOutlineMarkdown(...args: any[]): any;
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
    /** core/window-manager.js — the read face moved to a namespace (P4 pre-B). */
    AISystem6WindowManager: {
      getWindow(name: string): HTMLElement | null;
      getWindowInstance(name: string, instance?: string): HTMLElement | null;
      isOpen(name: string): boolean;
      list(): HTMLElement[];
      focusWindow(win: HTMLElement | null | undefined, reveal?: unknown): void;
      closeWindow(name: string, force?: boolean, instance?: string): Promise<boolean>;
      maximizeWindow(win: HTMLElement | null | undefined, options?: Record<string, unknown>): void;
      openWindow(name: string, options?: Record<string, unknown>): Promise<unknown>;
    };
    /** data/translations-*.js: one string, or a template function. */
    AISystem6TranslationsEn: Record<string, string | ((...args: any[]) => string)>;
    AISystem6TranslationsZh: Record<string, string | ((...args: any[]) => string)>;
    /** Injected by the OS 26 shell before the desk bundle runs (P1b). */
    AISystem6NativeShell?: { platform?: string, storage?: { ready?: boolean, endpoint?: string }, excludedApps?: string[] };
    /** Optional apps (ruling S17): the ids, the ones got in this browser, and what this desk withholds. Set by app-admissions.js. */
    AISystem6OptionalApps?: Readonly<{ key: string, ids: readonly string[], got: readonly string[], withheld: readonly string[] }>;
    AISystem6ShellNative?: { storage?: { ready?: boolean, endpoint?: string }, excludedApps?: string[] };
    /** core/storage-transactions.js */
    AISystem6StorageTransactions: DeskStorageTransactions;
    /** core/write-lease.js */
    AISystem6WriteLease: DeskWriteLease;
    /** lazy core/feature modules referenced by window-registry/scripting/launch-intent */
    AISystem6AboutThisMac?: any;
    AISystem6ImagePromptStudio?: any;
    AISystem6DiskPeek?: DiskPeekWindowApi;
    AISystem6TimeMachine?: any;
    AISystem6UserWindowRecords?: any;
    AISystem6LaunchIntentLoaded?: unknown;
    AISystem6Scripting?: any;
    AISystem6GuestTools?: any;
    AISystem6ReviewDeskPanel?: any;
    AISystem6TeachText?: any;
    AISystem6ReviewDesk?: any;
    AISystem6WritingDemo?: any;
    AISystem6ManuscriptRoundTripUI?: any;
    AISystem6OfficeNew?: any;
    AISystem6QuickDraftAI?: any;
    AISystem6FindPath?: any;
    AISystem6ModelUserErrors?: { runRetryable?: (...args: any[]) => any; [member: string]: any };
    AISystem6ClioImages?: any;
    AISystem6LiquidCoverLoaded?: any;
    AISystem6LiquidCoverSDF?: any;
    AISystem6CoverModel?: any;
    AISystem6EditHistory?: any;
    AISystem6EditAssets?: any;
    AISystem6EditLayers?: {
      createLayersPanel: (options: {
        host: HTMLElement;
        label: string;
        items: any;
        selection: () => any[];
        onSelect: (ids: any[]) => any;
        onToggle: (id: any, flag: any) => any;
        onRename: (id: any, name: any) => any;
        [member: string]: any;
      }) => any;
      [member: string]: any;
    };
    AISystem6CoverCutout?: any;
    AISystem6EditEmbeds?: any;
    AISystem6EditSnap?: any;
    AISystem6ImagePromptRuntime?: any;
    AISystem6CoverGlass?: any;
    AISystem6WensiQuanyongLoaded?: any;
    AISystem6WensiQuanyong?: any;
    AISystem6WensiQuanyongPhotoDrop?: any;
    AISystem6PublicAccess?: any;
    AISystem6ClioPaintLoaded?: any;
    AISystem6ClioChartLoaded?: any;
    AISystem6ClioChartContext?: any;
    AISystem6ClioStageLoaded?: any;
    AISystem6SlideThemes?: any;
    AISystem6SlideThemesLoaded?: any;
    AISystem6ClioStageShow?: any;
    AISystem6EnsureClioworksClipboard?: any;
    AISystem6ClioworksClipboard?: any;
    AISystem6ClioStageAudit?: any;
    AISystem6ClioDiagramLoaded?: any;
    AISystem6AppBridgeHostLoaded?: any;
    AISystem6MicropolisCtyCodec?: any;
    AISystem6EnsureMicropolisCtyCodec?: any;
    AISystem6AppServices?: any;
    AISystem6EnsureAppServices?: any;
    AISystem6ProjectFilePicker?: any;
    AISystem6WritingFlowLoaded?: any;
    AISystem6ExplanationLens?: any;
    AISystem6WindowTabs?: any;
    AISystem6TdiRail?: any;
    AISystem6TimeMachineView?: any;
    AISystem6TimeMachineLoaded?: any;
    AISystem6AgentRoles?: any;
    AISystem6AgentToken?: any;
    AISystem6AgentCloud?: any;
    AISystem6AlarmClockAgent?: any;
    AISystem6McpSurface?: any;
    AISystem6McpServers: { approvalFor?: (...args: any[]) => any; [member: string]: any };
    AISystem6AgentProjection?: any;
    AISystem6ExtensionsLibrary?: any;
    AISystem6ClioCode?: any;
    ClioCodeLoaded?: any;
    AISystem6ReviewComments?: any;
    markmap?: any;
    AISystem6DocMapEmbeds?: any;
    AISystem6DocMapView?: any;
    ClioWorksQuireReview?: any;
    AISystem6ClioWriteAgentDelivery?: any;
    AISystem6ClioWriteReview?: any;
    AISystem6ClioWorks?: any;
    AISystem6EnsureClioWriteReviewModule?: any;
    AISystem6InstanceResources?: any;
    renderWensiQuanyongLanguage?: any;
    AISystem6ApplicationShell?: any;
    AISystem6Config?: any;
    AISystem6DemonstrationDiskItems?: any;
    AISystem6DeskDockLoaded?: any;
    AISystem6FinderColumns?: any;
    AISystem6FinderListHeads?: any;
    AISystem6GetMore?: any;
    AISystem6LiquidGlassOverlay?: any;
    AISystem6NextstepDock?: any;
    AISystem6NextstepShell?: any;
    AISystem6NextstepShellLoaded?: any;
    AISystem6ProjectBackupAssembler?: any;
    AISystem6RecoveryStorage?: any;
    AISystem6TranslateWithin?: any;
    AISystem6WindowFullscreenLoaded?: any;
    AISystem6WindowMinimizeLoaded?: any;

    AISystem6ListenBeats?: any;
    AISystem6StoryboardAscii?: any;
    AISystem6SideAskAnchors?: any;
    AISystem6CommandSheet?: any;
    AISystem6EndfieldGrounding?: any;
    AISystem6ClioTalkAgent?: any;
    AISystem6FindChange?: any;
    AISystem6WritingFocus?: any;
    AISystem6UserApps?: any;
    AISystem6ChooserBook: ChooserBookWindowApi;
    AISystem6ChooserBookLoaded?: boolean;
    AISystem6ScriptingLoaded?: unknown;
    AISystem6FinderObjects?: any;
    AISystem6LaunchIntent?: any;
    /** data/ payloads (P1c batch 2: data records, tightened as consumers are typed). */
    AISystem6Data: any;
    AISystem6DictionaryData: any;
    AISystem6StoryboardShots: any;
    AISystem6SystemConceptsData: any;
    AISystem6WritingFlowHelpData: any;
    AISystem6DraftDeskPresets: any;
    AISystem6DraftDeskPresetsLoaded: boolean;
    AISystem6MenuInternals: any;

  }
}

declare global {
  /** shared/model-task-runtime.js reads an optional generated JSON in Node. */
  function require(id: string): any;
  /** core/document-revisions.js (older non-strict gate) */
  function compareSelectedDocumentVersions(): Promise<void>;
  function openDocumentVersions(): Promise<void>;
  function cancelAllWindowPeeks(): void;
  function registerEditHistory(owner: string, api: { undo?: () => unknown; redo?: () => unknown; canUndo?: () => boolean; canRedo?: () => boolean; [member: string]: any }): void;
  function cleanText(text: string): string;
  function renderCloudModelPopover(popover?: any): void;
  var compactionRecordVersion1: any;
  var legacyCompactionIsRebuildable: any;
  var workingSessionContextEpoch: any;
  /** core/window-manager.js — the read face moved to a namespace (P4 pre-B). */
  var AISystem6WindowManager: {
    getWindow(name: string): HTMLElement | null;
    getWindowInstance(name: string, instance?: string): HTMLElement | null;
    isOpen(name: string): boolean;
    list(): HTMLElement[];
  };
  var AISystem6DeskUndo: any;
  function createDocumentRevision(...args: any[]): any;
  function normalizeAdjustmentLayers(...args: any[]): any;
  function normalizeAdjustmentLayerMask(...args: any[]): any;
  function adjustmentMaskSummary(...args: any[]): any;
  function adjustmentLayer(...args: any[]): any;
  function syncCloudModelControls(...args: any[]): any;
  function describeDocMapAskScope(...args: any[]): any;
  function selectOnly(...args: any[]): any;
  /** Read behind a typeof guard in core/model-user-errors.js; no desk script declares it (P1c finding). */
  var activeConversationFile: { id?: string } | undefined;
  function cachedRevisions(...args: any[]): any;
  function lcsLineDiff(...args: any[]): any;
  function refreshDisabled(...args: any[]): any;
  function compareDocumentRevisions(...args: any[]): any;
  var AISystem6PasteMarkdown: any;
  var AISystem6NativeBinaries: any;
  var message: any;
  var ADJUSTMENT_DEFAULT_STRENGTH: any;
  function adjustmentLayerMaskRanges(...args: any[]): any;
  function planLayerRun(...args: any[]): any;
  function composeCacheKey(...args: any[]): any;
  function composeDocument(...args: any[]): any;
  function grainAncestorSentence(...args: any[]): any;
  function grainBodyModel(...args: any[]): any;
  function grainCanvasFrame(...args: any[]): any;
  function grainChainFromRecordParts(...args: any[]): any;
  function grainGenerations(...args: any[]): any;
  function grainHistogram(...args: any[]): any;
  function grainHistogramForText(...args: any[]): any;
  function grainPresenceMask(...args: any[]): any;
  function grainRunsFromGenerations(...args: any[]): any;
  function grainSentenceCells(...args: any[]): any;
  function grainVisibleLength(...args: any[]): any;
  function textComposeHash(...args: any[]): any;
  function listDocumentRevisions(...args: any[]): any;
  function loadScriptOnce(...args: any[]): any;
  function reviewRecords(...args: any[]): any;
  var refreshFinderContinuationIndicators: any;
  var syncCloudCredentialUi: any;
  var tiny: any;
  var applyCloudActiveState: any;
  var refreshBureaucracyMemeLanguage: any;
  function restoreSelectedDocumentVersion(): Promise<void>;
  /** data/evergreen-demo-corpus.js attaches through globalThis. */
  var AISystem6EvergreenDemoCorpus: any;
  /** core/context-gist.js attaches through globalThis. */
  var AISystem6ContextGist: any;
  /** core/docmap-source-policy.js attaches through globalThis. */
  var AISystem6DocMapSourcePolicy: any;
  /** core/document-role-policy.js attaches through globalThis. */
  var AISystem6DocumentRolePolicy: any;
  /** features/teachtext-writing.js attaches through globalThis. */
  var AISystem6TeachtextWriting: any;
  /** data/menus.js: lazy applications register their menu set. */
  var AISystem6RegisterApplicationMenuSet: (appId: string, definitions?: any[]) => void;
  /**
   * The Outline window (stack plan P3): TypeScript, packages/desk-islands/src/windows/outline/window.ts,
   * installed on window when app/islands/desk-islands.js loads (ahead of writing-flow.js). These are
   * the names the classic desk calls it by; the source is the truth for what each does.
   */
  function renderOutlineTree(project?: ProjectRecord | null): void;
  function outlineTreeSelection(): string;
  function selectOutlineTreeRow(id: unknown): void;
  function restructureOutlineTree(operation: (tree: OutlineTree, id: string) => unknown): boolean;
  function outlineEditorShell(): HTMLElement | null;
  function outlineTreeIsOpen(): boolean;
  function storedOutlineView(): "text" | "tree";
  function setOutlineTreeOpen(open: boolean, options?: { remember?: boolean; focus?: boolean }): void;
  function toggleOutlineTreeView(): void;
  function revealOutlineSectionInText(id: string): void;
  function outlineTreeCommand(operation: (tree: OutlineTree, id: string) => unknown): void;
  function outlineCardsIsOpen(): boolean;
  function setOutlineCardsOpen(open: boolean, options?: { remember?: boolean; focus?: boolean }): void;
  function toggleOutlineCardsView(): void;
  function renderOutlineCards(project?: ProjectRecord | null): void;
  function selectOutlineCard(id: unknown): void;
  function openOutlineCard(id: string): void;
  function reorderOutlineCardOnto(draggedId: string, targetId: string): void;
  function pasteOutlineMarkdown(text: unknown): Promise<number>;
  function writeSelectedOutlineSection(): void;
  function wireOutlineTree(): void;
  function outlineNodeWordCount(node: OutlineNode): number;
  /**
   * The Section Drafts window (stack plan P3): TypeScript, packages/desk-islands/src/windows/section-drafts/window.ts,
   * installed with the Outline window when app/islands/desk-islands.js loads.
   */
  function markDraftSectionSelect(unavailable: boolean): void;
  function renderDraftSectionSource(outlineSections: readonly string[]): void;
  function syncDraftSectionSelection(project: ProjectRecord | null, outlineSections: readonly string[]): void;
  function updateDraftSectionLabel(project: ProjectRecord | null): void;
  function updateDraftVoiceStats(text?: string): void;
  function applySectionDraftEditability(): void;
  function canNavigateSectionDraft(direction: number): boolean;
  function selectSectionDraft(index: number): boolean;
  function showAdjacentSectionDraft(direction: number): boolean;
  function openSectionDrafts(): void;
  /**
   * The Question Sheet window (stack plan P3): TypeScript, packages/desk-islands/src/windows/question-sheet/window.ts.
   * The photo commands are also Writing Flow stubs in config.js until the bundle loads.
   */
  function questionSheetCellText(markdown: string): string;
  function updateQuestionSheetCount(project?: ProjectRecord | null): void;
  function updateQuestionSheetManuscriptTitle(project?: ProjectRecord | null): void;
  function questionSheetCardsEl(): HTMLElement | null;
  function questionSheetCardsIsOpen(): boolean;
  function applyQuestionSheetView(project?: ProjectRecord | null): void;
  function setQuestionSheetView(mode: unknown): void;
  function renderQuestionSheetCards(project?: ProjectRecord | null): void;
  function commitQuestionSheetCardEdit(): void;
  function wireQuestionSheetCards(): void;
  function renderQuestionSheetPhotos(): void;
  function addQuestionSheetPhotoFiles(files: ArrayLike<File>): Promise<void>;
  function addQuestionSheetPhotos(): void;
  function removeQuestionSheetPhoto(id: string): void;
  function openQuestionSheetSurface(): void;
  /**
   * The Rebuild Flow window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/rebuild-flow/window.ts. Its classic
   * module loaded with Writing Flow and built itself at module evaluation; the
   * window installs now when writing-flow.js calls
   * AISystem6DeskIslands.installWritingRouteWindows() (template §2), and
   * config.js no longer lists a rebuild-flow.js. These are the names the classic
   * desk and the contract call; the source is the truth for what each does.
   */
  function renderRebuildFlow(): void;
  function openRebuildFlow(): void;
  function runRebuildFlow(): Promise<void>;
  function handInRebuildFlow(): Promise<void>;
  function mergeRebuildSection(): void;
  function stopRebuildFlow(): void;
  /** The rules' split, the pack and its check lines: bare globals while the window was classic. */
  function splitRebuildFlowByRules(markdown?: unknown): Array<Record<string, any>>;
  function rebuildFlowManuscript(text?: unknown): string;
  function parseRebuildFlowDraft(
    markdown: unknown,
    sections: Array<Record<string, any>>,
    module: Record<string, any>,
  ): Record<string, any>;
  function buildRebuildFlowPack(snapshot?: Record<string, any> | null): Record<string, any>;
  function rebuildFlowCheckLines(): Array<[string, string]>;
  function rebuildFlowCanHandIn(): boolean;
  /** The window's own state (was the classic module's `rebuildFlow` object). */
  function rebuildFlowState(): Record<string, any>;
  interface Window {
    /** window-manager.js reads the two availability answers this window owns. */
    AISystem6RebuildFlow?: {
      canHandIn: () => boolean;
      canMerge: () => boolean;
    };
    /** The window installs with the writing route, not with the lazy bundle. */
    AISystem6RebuildFlowLoaded?: boolean;
  }
  /**
   * The TeachText window (stack plan P3): TypeScript, packages/desk-islands/src/windows/teachtext/window.ts,
   * built into app/islands/desk-teachtext.js, which the boot bundle runs right after
   * features/teachtext-accessories.js; it installs these names at that point. These are the names
   * the classic desk calls it by; the source is the truth for what each does.
   */
  function setTeachTextStatus(key: string): void;
  function refreshTeachTextConflictSurfaces(): void;
  function syncTeachTextWindowTitle(): void;
  function teachTextRoleLabel(role?: unknown): string;
  function getActiveTeachTextDocumentTab(): ProjectDocumentTab | null;
  function isTeachTextManuscriptRole(role?: unknown): boolean;
  /** Which tab the page was last loaded from (the window's own state; was the `let teachTextLoadedTabId`). */
  function loadedTeachTextTabId(): string;
  function markTeachTextTabLoaded(tabId?: string): void;
  function captureActiveTeachTextTabState(): void;
  function renderTeachTextTabs(): void;
  function openDesktopTeachTextWindow(): unknown;
  function openTeachTextForWorkspace(): unknown;
  function applyTeachTextRoleUi(): void;
  function ensureTeachTextManuscriptTab(project?: ProjectRecord | null): ProjectDocumentTab | null;
  function loadTeachTextTabState(tab: ProjectDocumentTab | null | undefined): void;
  function openTeachTextStateInTab(options?: {
    title?: string;
    role?: string;
    backing?: { type?: string; id?: string; [member: string]: unknown };
    state?: { [member: string]: any };
    forceNew?: boolean;
    helpDocument?: boolean;
    preview?: boolean;
    focus?: boolean;
    [member: string]: unknown;
  }): ProjectDocumentTab | null;
  function openTeachTextDocumentTab(tabId: unknown, options?: { focus?: boolean; ensureWindow?: boolean; revealWindow?: boolean }): boolean;
  function closeTeachTextDocumentTab(tabId: unknown): Promise<boolean>;
  function activateTeachTextManuscriptTab(options?: { focus?: boolean; ensureWindow?: boolean; revealWindow?: boolean }): boolean;
  function openTeachTextManuscriptWindow(options?: { focus?: boolean }): boolean;
  function updateTeachTextStructureClasses(): void;
  function getTeachTextImageAttachments(): any[];
  function getTeachTextImageAlbumProjectLabel(): string;
  function insertMarkdownAtTeachTextCursor(markdown: unknown): void;
  function getTeachTextVisionModelRequestName(): string;
  function teachTextImageReadGoesToCloud(): boolean;
  function confirmTeachTextImageCloudRead(name: unknown): Promise<boolean>;
  function analyzeTeachTextImageAttachment(attachment: any, mode?: string): Promise<void>;
  function renderTeachTextImageAttachments(): void;
  function addTeachTextImageAttachments(files: ArrayLike<File> | null | undefined): Promise<void>;
  function removeTeachTextImageAttachment(id: string): void;
  function resolveTeachTextImageMarkdown(markdown: unknown, options?: { original?: boolean; preview?: boolean }): string;
  function countTeachTextSourceBlocks(body: unknown): number;
  function teachTextSourceStateLabel(body: unknown): string;
  function formatTeachTextExportTime(isoString: unknown): string;
  function markTeachTextExported(kind: string): void;
  function resetTeachTextExportState(): void;
  function updateTeachTextDeskState(): void;
  function refreshTeachTextDocumentState(): void;
  function extractTeachTextMarkdownTitle(markdown: unknown): string;
  function getTeachTextDocumentName(options?: { fallback?: string }): string;
  function scheduleTeachTextTabSave(): void;
  function syncTeachTextNameDisplay(): void;
  function markTeachTextModified(): void;
  function syncTeachTextPreview(options?: { force?: boolean }): void;
  function teachTextParagraphBlocks(body: unknown): string[];
  function teachTextHasChartableMarkdownTable(markdown: unknown): boolean;
  function syncTeachTextChartAction(): void;
  function updateTeachTextBoundaries(): void;
  /** The album pictures a piece of writing actually cites, in the order the text cites them. */
  function teachTextFiguresReferencedIn(markdown: string): any[];
  function teachTextSplitActive(): boolean;
  function setTeachTextSplit(on: boolean): void;
  function toggleTeachTextPreview(): void;
  function showTeachTextEditor(options?: { focus?: boolean }): void;
  function showTeachTextPreview(options?: { focus?: boolean; preserveScroll?: boolean }): void;
  function getTeachTextMarkdown(options?: { originalImages?: boolean; bibliography?: boolean }): {
    markdown: string;
    rawMarkdown: string;
    name: string;
  };
  function updateTeachTextBilingualExportButton(): void;
  function copyTeachTextMarkdown(): void;
  function downloadTeachTextMarkdown(): void;
  function downloadTeachTextBilingualMarkdown(): Promise<void>;
  /**
   * The Documents window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/documents/window.ts, built into
   * app/islands/desk-documents.js, run right after documents-chat.js. The
   * selection model, the records and the open/duplicate/rename/trash commands
   * stay classic.
   */
  function renderDocuments(): void;
  function renderFolderSuggestions(): void;

  /**
   * The Text Disk window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/text-disk/window.ts, built into
   * app/islands/desk-text-disk.js, run right after the one Preact runtime; it
   * installs these names at that point. The mounted disk, its diagnostics and
   * the eject / remove / add operations stay classic.
   */
  function renderMountedTextDisk(): void;
  function syncTextDiskActionControls(): void;
  function runTextDiskMoreAction(): void;

  /**
   * The Import Utility window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/import-utility/window.ts, built into
   * app/islands/desk-import-utility.js, run right after features/export-import.js;
   * it installs these names at that point. The extraction pipeline, the backup
   * operations and the records stay classic.
   */
  function refreshImporterStatus(): Promise<void>;
  function syncImportEmptyChrome(isEmpty?: unknown): void;
  function paintImportEmptyNext(): void;
  function renderImportPreview(): void;
  function renderBackupPreview(
    bundle: Record<string, any> | null | undefined,
    fileName?: string,
    validation?: Record<string, any> | null,
  ): void;

  /**
   * The Page Setup window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/page-setup/window.ts, in the lazy islands
   * bundle; features/project-cd-print.js installs it when that lazy module
   * loads. The settings and the print pipeline stay classic.
   */
  function openPageSetup(): void;
  function restorePageSetupState(state?: Record<string, any>): void;
  function updatePageSetupFromControls(): void;

  /**
   * The Print Directory window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/print-directory/window.ts, in the lazy
   * islands bundle; features/print-directory.js installs it when that lazy
   * module loads. The records it reads stay classic.
   */
  function openPrintDirectoryPreview(): void;
  function downloadPrintedDirectoryMarkdown(): void;

  /**
   * The Find File window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/find-file/window.ts, in the lazy islands
   * bundle; features/desk-find.js installs it when that lazy module loads. The
   * shared results and selection stay classic.
   */
  function runFindFileSearch(): Promise<void>;
  function syncFindFileActions(): void;
  function getSelectedFindFileResult(): any;
  function openSelectedFindFileResult(): void;
  function revealSelectedFindFileResult(): void;
  function wireDeskFind(): void;

  /**
   * The Searcher window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/find-path/window.ts, in the lazy islands
   * bundle; features/findpath.js installs it when that lazy module loads (its
   * loader brings the islands bundle in first). The shared results, selection
   * and "has searched" state stays classic.
   */
  function renderFindPathResults(): void;
  function selectFindPathResult(index: number, options?: { focus?: boolean }): void;
  function syncFindPathActions(): void;
  function renderFindPathNotice(message: string, tone?: string): void;
  function updateFindPathStatusBar(): void;
  function normalizeFindPathErrorMessage(error: unknown): string;
  function runWebAnswerSearch(query: string): Promise<Array<{ title: string; url: string; snippet: string; site: string }>>;
  function searchFindPath(query: string, start?: number): Promise<Array<Record<string, any>>>;
  function synthesizeFindPath(): Promise<void>;
  function translateFindPathResult(index: number): Promise<void>;
  function insertFindPathIntoTeachText(): void;
  function copySelectedFindPath(): void;
  function clipSelectedFindPath(): void;
  function putFindPathOnFileFloppy(): Promise<void>;

  /**
   * The File Info window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/file-info/window.ts, in the lazy islands
   * bundle; features/finder-objects.js installs it when that lazy module loads
   * (the desk's lazy stub in config.js forwards Get Info's command to it). The
   * records, the icon renderer and the label writer stay in the desk.
   */
  function openFileInfo(): void;
  function renderFinderLabelInfo(item: any): void;

  /**
   * The About This Mac window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/about-this-mac/window.ts, in the lazy
   * islands bundle; features/about-this-mac.js installs it when that lazy
   * module loads. It reads the desk's runtime facts and one read-only route.
   */
  interface AISystem6AboutThisMacApi {
    open(): Promise<boolean>;
    render(): void;
    reveal(): void;
  }
  interface Window {
    AISystem6AboutThisMac?: Readonly<AISystem6AboutThisMacApi>;
    AISystem6AboutThisMacLoaded?: boolean;
  }
  function renderAboutThisMacLanguage(): void;

  /**
   * The Memory Cards accessory (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/memory-cards/window.ts, in the lazy
   * islands bundle; features/memory-cards.js installs the game when that module
   * loads. The desk's lazy stubs forward these names before then.
   */
  function memoryCardsHasGame(): boolean;
  function newMemoryCardsGame(): void;
  function pauseMemoryCardsGame(): void;
  function renderMemoryCards(): void;
  function flipMemoryCard(cardId: string): void;
  function mountMemoryCardsRuntime(): boolean;

  /**
   * The Alarm Clock accessory (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/alarm-clock/window.ts, in the lazy
   * islands bundle; features/alarm-clock.js installs it when that module
   * loads. The static #alarm-clock-* markup and cells, the agent module loader
   * (config.js) and the persisted settings capture/restore stay classic.
   */
  function alarmClockPad(value: unknown): string;
  function formatAlarmClockTime(date?: Date): string;
  function formatAlarmClockDate(date?: Date): string;
  function formatAlarmClockAlarm(value?: unknown): string;
  function parseAlarmClockAlarm(value: unknown): string;
  function alarmClockSegmentRanges(value: unknown): Record<string, [number, number]> | null;
  function selectAlarmClockSegment(input: HTMLInputElement | null, segment?: string): void;
  function alarmClockSegmentAtPosition(input: HTMLInputElement | null, position: number): string;
  function moveAlarmClockSegment(input: HTMLInputElement | null, direction: number): void;
  function alarmClockElements(): Record<string, any>;
  function syncAlarmClockRingingState(now?: Date): void;
  function renderAlarmClock(now?: Date): void;
  function setAlarmClockAgent(open: boolean): Promise<void>;
  function addAlarmClockAgentButton(): void;
  function startAlarmClockAgent(): Promise<void>;
  function setAlarmClockMode(mode: string): void;
  function toggleAlarmClockExpanded(): void;
  function toggleAlarmClockEnabled(): void;
  function commitAlarmClockValue(): void;
  function adjustAlarmClock(amount: number): void;
  function checkAlarmClock(now?: Date): void;
  function getAlarmClockState(): {
    mode: string,
    expanded: boolean,
    enabled: boolean,
    alarmTime: string,
    lastTriggered: string,
  };
  function restoreAlarmClockState(state?: any): void;
  function initializeAlarmClock(): void;

  /**
   * The static Finder windows (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/finder/window.ts, built into
   * app/islands/desk-finder.js, run right after the one Preact runtime. Their
   * item data, the records and the desk-wide view commands stay classic.
   */
  function renderFinder(): void;
  function renderStaticFinderWindow(winName: string): void;
  function getSelectedStaticFinderItem(winName?: string): any;
  function selectStaticFinderItem(winName: string, action: string): void;
  function syncStartupSelectedItemsLabel(): void;
  function getStartupSelectedApplicationItem(): any;
  function guardFinderRows(grid: any): void;
  function syncWritingDemoFinderToggles(): void;
  function navigateSystemFolderPath(path?: string): void;
  function navigateApplicationsFolderPath(path?: string): void;

  /**
   * The Trash window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/trash/window.ts, built into
   * app/islands/desk-trash.js, run right after features/scrapbook.js; it
   * installs these names at that point. The records and the restore / empty
   * operations stay classic.
   */
  function renderTrash(): void;
  function getSelectedTrashItem(): any;
  function finishTrashPutAway(item: any, restored: any): void;
  function putAwayTrashItem(item: any): boolean;
  function putAwaySelectedTrashItem(): void;
  function syncTrashActionControls(): void;
  function runTrashMoreAction(): void;
  function wireTrashWindow(): void;

  /**
   * The Project Hard Disk window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/project-disk/window.ts, built into
   * app/islands/desk-project-disk.js, which the boot bundle runs right after
   * features/project-disk.js; it installs these names at that point. The record
   * layers, the Finder vocabulary/engines and the other Finder-family windows
   * stay classic.
   */
  function renderProjectDisks(): void;
  function updateProjectRootSelectionView(): void;
  function selectProjectRootItem(itemId: string): void;
  function openProjectFinderFolder(folderId: string): void;
  function openProjectFinderParentFolder(): void;
  function openProjectRootItem(item?: any): void;
  function syncProjectDiskMoreActions(): void;
  function runProjectDiskMoreAction(): void;
  function wireProjectDiskWindow(): void;
  function getProjectRootFinderItems(): any[];
  function getSelectedProjectRootItem(): any;
  function getProjectFinderItemMeta(item: any): string;
  function getProjectFolderFinderItem(folder: any): any;
  function getProjectFileFinderItem(file: any): any;
  function getProjectReferenceFinderItem(reference: any): any;
  function getProjectFinderCurrentParentId(): string | null;
  function getProjectFolderDeepItemCount(folderId: string): number;
  function getProjectFolderPathLabel(folderId: string | null, projectId?: string): string;
  function getFinderItemPathLabel(item: any): string;

  /**
   * The Scrapbook window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/scrapbook/window.ts, built into
   * app/islands/desk-scrapbook.js, which the boot bundle runs right after
   * features/scrapbook.js; it installs these names at that point and registers
   * the window's commands. The record store, the shared selection, the transfer
   * formats, the clip flows and the AI calls stay classic.
   */
  function selectedScrapDisplayBody(scrap?: any): string;
  function syncScrapSelection(visibleScraps: any[]): void;
  function describeScrapbookAskScope(): { ready: boolean; object: string; range: string };
  function setScrapFilter(value: string): void;
  function canMoveScrapbookPage(direction: number): boolean;
  function moveScrapbookPage(direction: number): void;
  function showPreviousScrapbookPage(): void;
  function showNextScrapbookPage(): void;
  function renderScrapbookPager(visibleScraps: any[], selectedScrap?: any): void;
  function renderScraps(): void;
  function canOpenScrapSource(scrap?: any): boolean;
  function renderScrapTags(scrap?: any): void;
  function updateScrapTranslationControls(scrap?: any): void;
  function renderScrapSourceInfo(scrap?: any): void;
  function updateSelectedScrapMetadata(): void;
  function toggleScrapTranslationView(): void;
  function syncScrapMultiActionControls(): void;
  function renderScrapPictures(scrap?: any): void;
  function renderScrapReadingProposal(): void;
  function mountScrapbookRuntime(): boolean;
  function wireScrapbookWindow(): void;
  function scrapbookCommandAvailability(action: string): { available: boolean; reason: string };

  /**
   * The Time Machine window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/time-machine/window.ts, part of the lazy
   * islands bundle; time-machine.js installs it when the module loads (the
   * islands bundle is the first entry of that loader), so these names mean
   * "Time Machine is here". The navigation pipeline, live engines, preservation
   * links and cross-application commands stay classic.
   */
  function timeMachineMarkGray(control: Element | null, blocked: boolean, reasonKey?: string): void;
  function timeMachineEffectiveProvider(): string;
  function timeMachineUpdateSourceSwitch(provider?: unknown): void;
  function timeMachineCalendarDate(value: unknown): Date | null;
  function timeMachineCalendarDateKey(year: number, month: number, day: number): string;
  function timeMachineCalendarDateLabel(value: unknown): string;
  function timeMachineCalendarLocale(): string;
  function timeMachineCapturedDayLabel(value: unknown): string;
  function timeMachineCapturedLabel(value: unknown): string;
  function timeMachineProviderLabel(provider: unknown): string;
  function timeMachineToday(): string;
  function timeMachineNormalizeAddress(value: unknown): string;
  function timeMachineUnwrapArchiveUrl(value: string): string;
  function timeMachineCanonicalProvider(value: unknown): string;
  function timeMachineWaybackCapturedAt(value: string): string;
  function timeMachineRenderCalendarSummary(): void;
  function timeMachineUpdateDateRange(): void;
  function timeMachineSetCalendarStatus(message?: string, kind?: string): void;
  function timeMachineRenderCalendarWeekdays(): void;
  function timeMachineRenderYearStrip(): void;
  function timeMachineChooseCalendarDate(date: string, dayData?: any): void;
  function timeMachineRenderMonthCalendar(): void;
  function timeMachineRenderArchiveCalendar(): void;
  function timeMachineLoadArchiveCalendar(year?: number): Promise<boolean>;
  function timeMachineShiftCalendarMonth(delta: number): void;
  function timeMachineSetDatePopover(open: boolean): void;
  function timeMachineUpdateWindowTitle(page?: any, archive?: any, targetDate?: string, live?: boolean): void;
  function timeMachineSetStatus(message: string, options?: { error?: boolean } | string): void;
  function renderTimeMachineProvenance(): void;
  function timeMachineSetLoading(active: boolean, message?: string): void;
  function activeTimeMachineTab(project?: ProjectRecord | null): any;
  function getTimeMachineTabs(project?: ProjectRecord | null): any[];
  function createTimeMachineTab(options?: any): any;
  function captureActiveTimeMachineTabState(): void;
  function renderTimeMachineTabs(project?: ProjectRecord | null): void;
  function closeTimeMachineTab(tabId: unknown): boolean;
  function timeMachineApplyTabControls(tab?: any): void;
  function openTimeMachineTab(tabId: unknown): Promise<boolean>;
  function timeMachineHistoryState(): any;
  function timeMachinePushHistory(entry: any): void;
  function timeMachineUpdateNavigationButtons(): void;
  function timeMachineSetReaderActions(enabled: boolean): void;
  function timeMachineShowHome(): void;
  function timeMachineFrameRenderUrl(page: any): unknown;
  function timeMachineRenderReader(): void;
  function timeMachineReadOnlyMeta(state: any, page: any): string;
  function renderTimeMachineReadOnly(container: Element | null): boolean;
  function timeMachineSyncViewButtons(): void;
  function showTimeMachineWebView(): void;
  function showTimeMachineReaderView(): Promise<void>;
  function timeMachineApplyPage(page: any, archive?: any, restoreState?: any): Promise<void>;
  function prepareTimeMachineBlankLaunch(): any;
  function openTimeMachineWindow(): void;
  function newTimeMachineTab(): void;
  function stopTimeMachineNavigation(): void;
  function refreshTimeMachinePage(): void;
  function switchTimeMachineSource(): boolean;
  function goBackTimeMachine(): void;
  function goForwardTimeMachine(): void;
  function toggleTimeMachineArchiveMode(): void;
  function timeMachineHandleModeChange(): void;
  function timeMachineHandleDateChange(): void;
  function describeTimeMachineAskScope(): { ready: boolean; object?: string; range?: string };
  function wireTimeMachineWindow(): void;
  function attachTimeMachineWindow(): void;
  function timeMachineMenuState(): any;
  function captureTimeMachineSession(): { projectId: string | null; activeTabId: string };
  function restoreTimeMachineSession(): any;
  function runTimeMachineMenuCommand(command: string): unknown;
  function timeMachineCommandAvailable(action: string): boolean;

  /**
   * The DocMap window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/doc-map/window.ts, part of the lazy
   * islands bundle; docmap.js installs it when the DocMap module loads (the
   * islands bundle is the first entry of that loader), so these names mean
   * "the tool is here". The map model, markmap/d3 renderer, print pipeline and
   * record mutations stay classic.
   */
  function syncDocMapLayoutControls(map?: any): void;
  function setCurrentDocMapLayout(layout: unknown): void;
  function syncDocMapHandoffActions(options?: { hasMap?: boolean }): void;
  function syncDocMapEmptyMarker(hasMap?: boolean): void;
  function renderDocMap(): void;
  function ensureDocMapNodeStrip(): HTMLElement | null;
  function renderDocMapNodeStrip(): void;
  function activeDocMapTab(): any;
  function captureActiveDocMapTabState(): void;
  function renderDocMapTabs(): void;
  function openDocMapTab(tabId: unknown, options?: { ensureWindow?: boolean }): boolean;
  function openDocMapWindowWithTabs(): void;
  function closeDocMapTab(tabId: unknown): boolean;
  function beginPendingDocMap(source?: any, existingTabId?: string): string;
  function failPendingDocMap(tabId: string, source?: any, message?: string): void;
  function retryPendingDocMap(): unknown;
  function ensureDocMapDocumentTab(map: any, options?: { tabId?: string }): any;
  function showDocMap(map: any, options?: { tabId?: string; focus?: boolean; statusMessage?: string }): void;
  function showDocMapPictureReading(attachment?: any, reading?: string): void;
  function hideDocMapPictureReading(): void;
  function mapDocMapPictureReading(): Promise<void>;
  function discardDocMapPictureReading(): void;
  function wireDocMap(): void;

  /**
   * The Reader window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/reader/window.ts, built into
   * app/islands/desk-reader.js, which the boot bundle runs right after
   * features/reader.js; it installs these names at that point. These are the
   * names the classic desk calls it by; the source is the truth for what each
   * does.
   */
  function readerMarkGray(control: Element | null, unavailable: boolean, reasonKey?: string): void;
  function updateReaderClioStageButton(): void;
  function setReaderPaneState(state: "empty" | "loading" | "loaded"): void;
  function revealReaderSourceEntry(): void;
  function dismissReaderSourceEntry(): boolean;
  function showReaderNote(message: string): void;
  function setReaderStatusText(text: string): void;
  function setReaderUrlDisplayText(text: string): void;
  function disableReaderDocumentControls(): void;
  function resetReaderDocumentState(): void;
  function renderReaderUnavailableTab(tab?: any): void;
  function setReaderLoadingState(message: string): void;
  function activeReaderTab(): any;
  function getReaderTabs(project?: ProjectRecord | null): any[];
  function renderReaderTabs(project?: ProjectRecord | null): void;
  function removeReaderTab(tabId: unknown): void;
  function captureActiveReaderTabState(): void;
  function openReaderDocument(readerDoc: any, options?: { status?: string }): Promise<void>;
  function openReaderWindowWithTabs(): void;
  function handleReaderOpenButton(): void;
  function setReaderWindowTitle(page?: { title?: string; fileName?: string } | null): void;
  function syncReaderSurfacePrimary(options?: { hasSelection?: boolean }): void;
  function updateReaderTranslationClipButton(): void;
  function readerSplitAxis(): "horizontal" | "vertical";
  function clampReaderQueueSize(size: number, axis?: "horizontal" | "vertical"): number;
  function setReaderQueueSize(size: number, options?: { axis?: "horizontal" | "vertical"; save?: boolean }): void;
  function applyReaderQueueSize(): void;
  function initReaderSplitHandle(): void;
  function initReaderDropZone(): void;
  function mountReaderRuntime(): boolean;
  function readerOnReveal(): void;
  function readerDocumentTitle(page?: any): string;
  function readerDocumentSource(page?: any): string;
  function readerDocumentDisplaySource(page?: any): string;
  function getReaderSiteLabel(page?: any): string;
  function formatReaderTabSubtitle(tab?: any): string;
  function readerReadingLength(text?: string): { count: number; cjk: boolean; minutes: number };
  function extractReaderUrls(text: string): string[];

  /**
   * The Review Desk window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/review-desk/window.ts, built into
   * app/islands/desk-review-desk.js, which the boot bundle runs right after
   * core/actions.js; it installs these names at that point. These are the names
   * the classic desk calls it by; the source is the truth for what each does.
   */
  function normalizeReviewDeskLens(mode?: unknown): "style" | "facts" | "hkrr" | "mingming" | "luoluo" | "guests" | "comments";
  function getReviewDeskLens(): "style" | "facts" | "hkrr" | "mingming" | "luoluo" | "guests" | "comments";
  function reviewDeskLensCopyKeys(lens?: string): { title: string; hint: string; empty: string; balloon: string; panelEmpty: string };
  function reviewDeskResultPanelForLens(lens?: string): "style" | "facts" | "guests" | "comments";
  function syncReviewDeskLensCopy(lens?: string): void;
  function setReviewDeskMode(mode?: unknown): void;
  function clearReviewFeedbackSlot(mode?: string, message?: string): void;
  function updateReviewDeskStatusTitle(): void;
  function formatReviewVoiceStats(text?: string): string;
  function estimateBilibiliVoiceoverSeconds(text?: string): number;
  function updateReviewDeskStats(): void;
  function setReviewDeskSourceRatio(ratio?: number): void;
  function startReviewDeskSplitterDrag(event: any): void;
  function isReviewDeskLinkedToFinal(): boolean;
  function setReviewDeskBodyLocked(locked: unknown): void;
  function syncReviewDeskAvailability(): void;
  function syncReviewDeskFromTeachText(options?: { force?: boolean }): void;
  function appendReviewFeedbackToBody(markdown: string): void;
  function syncReviewDeskToTeachText(): boolean;
  function currentReviewDeskSectionIndex(sections?: readonly any[]): number;
  function currentReviewDeskSectionBlock(body?: string): any;
  function scrollTextareaToOffset(element: HTMLTextAreaElement | null, offset?: number): void;
  function syncReviewDeskScrollFrom(element: HTMLTextAreaElement): void;
  function syncReviewDeskPreview(options?: { force?: boolean }): void;
  function toggleReviewDeskPreview(): void;
  function openReviewDesk(mode?: string): Promise<void>;
  function openReviewComments(tab?: string): Promise<unknown>;
  function openReviewDeskDocument(options?: { documentId?: string; mode?: string }): Promise<boolean>;
  function getReviewDeskMode(): "style" | "hkrr" | "guests" | "facts";
  function runReviewDeskStyleSectionCheck(): unknown;
  function runReviewDeskFactSectionCheck(): unknown;
  function runReviewDeskHkrrSectionCheck(): void;
  function runReviewDeskMingmingHandoffReview(): void;
  function runReviewDeskMingmingHandoffBackstageReview(): void;
  function viewReviewDeskManuscript(options?: { edit?: boolean }): Promise<void>;
  function layoutReviewDeskWithManuscript(): void;
  function renderStyleCheckSections(): void;
  function selectedStyleCheckSection(): any;
  function selectStyleCheckSection(index?: number): void;
  function showAdjacentStyleCheckSection(direction: number): void;
  function renderClaimCheckSections(): void;
  function selectedClaimCheckSection(): any;
  function selectClaimCheckSection(index?: number): void;
  function showAdjacentClaimCheckSection(direction: number): void;
  function revealReviewDeskSection(index?: number): void;
  function setClaimCheckWaiting(message: string): void;
  function renderClaimCheckDraft(markdown: string): void;
  function wireReviewDesk(): void;

  /**
   * The Dictionary window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/dictionary/window.ts, in the lazy islands
   * bundle; features/dictionary-help.js installs it when that lazy module loads
   * (its loader brings the islands bundle in first). The system dictionary data,
   * ensureSystemDictionaryData and the selected System Help group stay classic
   * in app.js, and the writer's own words stay project records.
   */
  function renderDictionaryResult(result?: Record<string, any> | null, message?: string): void;
  function renderDictionaryWords(): void;
  function renderSystemHelp(): void;
  function lookupDictionaryInput(event?: Event): void;
  function lookupSelectionTerm(context?: Record<string, any> | null): Promise<void>;
  function keepDictionaryWord(): void;
  function deleteDictionaryWord(): void;
  function openSystemHelpEntry(termOrId?: unknown): Promise<void>;

  /**
   * The Translation Pad (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/translation-pad/window.ts, in the lazy
   * islands bundle; features/translation-pad.js installs the window when that
   * lazy module loads (its loader brings the islands bundle in first). The
   * window keeps its host seam, so the same component runs in the development
   * preview; the DOM handles and the desk services the host forwards stay
   * classic. Its two textareas are static index.html markup it never draws
   * (IME ruling 2026-11-17).
   */
  interface TranslationPadSelectionRange {
    start: number;
    end: number;
  }
  interface TranslationPadOpenOptions {
    source?: string;
    sourceLabel?: string;
    inputTarget?: HTMLTextAreaElement | HTMLInputElement | null;
    selectionRange?: TranslationPadSelectionRange | null;
  }
  interface AISystem6TranslationPadApi {
    open(options?: TranslationPadOpenOptions): boolean;
    mount(): boolean;
    dispose(): { disposed: boolean; reason: string; failures: Array<{ label: string; error: unknown }> };
    translate(): Promise<void>;
    useHost(host?: Record<string, any> | null): Record<string, any>;
    host(): Record<string, any>;
    clear(): void;
    syncFromInputs(): void;
    canWriteToSource(): boolean;
    send(): void;
    resourceCount(): number;
  }
  function openTranslationPad(options?: TranslationPadOpenOptions): boolean;
  function openTranslationPadFromSelection(context?: Record<string, any> | null): boolean;
  function mountTranslationPadRuntime(): boolean;
  function translationPadInputTargetElement(): HTMLTextAreaElement | HTMLInputElement | null;
  function updateTranslationPadButtons(): void;
  function translationPadSetStatus(keyOrText: string, ...args: unknown[]): void;
  function syncTranslationPadStateFromInputs(): void;
  function clearTranslationPad(): void;
  function translateTranslationPadSource(): Promise<void>;
  function sendTranslationPad(): void;

  /**
   * The Project Peek window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/project-peek/window.ts, in the lazy
   * islands bundle; features/project-peek.js installs it when that lazy module
   * loads (its loader brings the islands bundle in first). The project records,
   * the Finder vocabulary, ClioProject's model, the date readers and the
   * window / record layer stay classic.
   */
  function openProjectPeek(projectId?: unknown): Promise<void>;
  function openProjectOverview(): Promise<void>;
  function mountProjectPeekRuntime(): void;

  /**
   * The Disk Peek window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/disk-peek/window.ts, in the lazy islands
   * bundle; features/disk-peek.js installs it when that lazy module loads (its
   * loader brings the islands bundle in first). The demonstration disks and
   * their index, the folder panel and its readers, the Markdown renderer, the
   * appearance, the window / record layer and the status line stay classic.
   */
  interface DiskPeekWindowApi {
    open(route: string, options?: { from?: Element | null }): Promise<void>;
    close(): Promise<void>;
    render(): void;
    attach(): void;
  }

  /** The Chooser window (stack plan P3): packages/desk-islands/src/windows/chooser/window.ts,
   * installed by app/features/chooser-book.js when its lazy module loads. */
  interface ChooserBookWindowApi {
    ready(): Promise<unknown>;
    bind(driver?: string): void;
    show(id?: string): void;
    setToolRule(guest: string, toolName: string, rule: string): void;
    setMountedProjects(guest: string, ids: readonly unknown[]): void;
    isMcpActive(): boolean;
    setMcpActive(active?: boolean): void;
  }

  /** The SideAsk pad (stack plan P3): packages/desk-islands/src/windows/side-ask-pad/window.ts,
   * installed by app/features/sideask-pad.js when its lazy module loads. The pad
   * builds its own window through the shared application shell; the writing
   * agent, the grounding strip and the paired SideAsk mode stay classic. */
  interface SideAskPadParts {
    root: HTMLElement;
    subject: HTMLElement;
    origin: HTMLElement;
    status: HTMLElement;
    question: HTMLTextAreaElement;
    answer: HTMLElement;
    reply: HTMLElement;
    ask: HTMLButtonElement;
    clear: HTMLButtonElement;
    promote: HTMLButtonElement;
    interview: HTMLButtonElement;
  }
  interface SideAskPadSubject {
    name: string;
    title: string;
    text: string;
  }
  function sideAskPad(): SideAskPadParts | null;
  function sideAskFrontSubject(): SideAskPadSubject | null;
  function syncSideAskPad(): void;
  function sideAskPadStatus(key: string): void;
  function showSideAskReply(text: string): void;
  function openSideAskPad(): Promise<void>;
  function clearSideAskPad(): void;
  function askSideAskPad(): Promise<void>;
  function sideAskPadToolStatus(calls?: readonly { name?: unknown }[]): void;
  function showSideAskBasis(): void;
  function interviewQuestionSheet(): Promise<void>;
  function sideAskInterviewerBrief(): string;
  function appendToQuestionSheet(question: string, answer: string): void;
  function promoteSideAskPad(): Promise<void>;
  function sideAskPadAskAvailable(): boolean;
  function sideAskPadClearAvailable(): boolean;
  function sideAskPadPromoteAvailable(): boolean;
  function sideAskPadInterviewAvailable(): boolean;

  /**
   * The Note Pad accessory (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/note-pad/window.ts, built into the lazy
   * bundle app/islands/desk-small-windows.js; its names exist only once that
   * bundle has loaded, so boot callers guard on typeof. The slips live in app.js
   * because the settings capture/restore and Stickies read them.
   */
  function normalizeNotePadPages(pages?: unknown): Array<{ text: string; from: null }>;
  function currentNotePadSlip(): { text: string; from: null };
  function notePadFields(): { destination: HTMLElement; send: HTMLButtonElement } | null;
  function notePadDestinationLabel(dest?: string): string;
  function cycleNotePadDestination(): void;
  function syncCurrentNotePadPage(): void;
  function renderNotePadPage(): void;
  function goToNotePadPage(index: number): void;
  function addNotePadPage(): void;
  function goToNextNotePadPage(): void;
  function currentWritingPosition(): {
    window: string;
    title: string;
    caret: number | null;
    at: string;
  } | null;
  function appendToNotePad(text?: unknown): Promise<unknown>;
  function sendNotePadPage(dest?: string): void;
  function mountNotePadRuntime(): boolean;
  const notePadDestinations: readonly string[];

  /**
   * The Clipboard accessory (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/clipboard/window.ts, in the same lazy
   * bundle as Note Pad (app/islands/desk-small-windows.js). It installs when
   * that loads; the clipboard state lives in app.js because every copy path and
   * the settings capture/restore read it.
   */
  function renderClipboard(): void;
  function renderClipboardTranslation(): void;
  function setClipboard(text?: unknown, source?: string): void;
  function clearClipboardWindow(): void;
  function translateClipboardText(): Promise<void>;
  function sendClipboardTranslation(dest: string): void;
  function mountClipboardRuntime(): boolean;

  /**
   * The Key Caps window (stack plan P3): packages/desk-islands/src/windows/
   * key-caps/window.ts, in the lazy islands bundle; features/command-sheet.js
   * installs it when that lazy module loads (its loader brings the islands
   * bundle first). The installed API keeps the AISystem6CommandSheet name.
   */
  function insertCharacter(character: string): void;
  function getCharacterInsertTarget(): HTMLTextAreaElement | HTMLInputElement | null;

  /**
   * The Calculator accessory (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/calculator/window.ts, in the eager
   * bundle app/islands/desk-accessories.js that appModulePaths runs right
   * before desktop-tools.js.
   */
  function renderCalculator(): void;
  function applyArithmeticOperator(
    stack: number[],
    left: number,
    right: number,
    operator: string,
  ): boolean;
  function evaluateArithmetic(expression: string): number | null;
  function calculateExpression(): void;
  function pressCalculatorKey(key: string): void;
  function mountCalculatorRuntime(): boolean;

  /**
   * The Writing Bell accessory (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/writing-bell/window.ts, in the eager
   * bundle app/islands/desk-accessories.js. It installs at that point; the
   * bell state lives in app.js because the settings capture/restore reads it.
   */
  function normalizeWritingBellMode(mode?: unknown): string;
  function normalizeWritingBellDuration(value: unknown, fallback: number): number;
  function normalizeWritingBellRemaining(value: unknown, fallback: number): number;
  function formatWritingBellTime(seconds?: unknown): string;
  function formatWritingBellDisplay(seconds?: unknown): string;
  function writingBellModeLabel(mode?: string): string;
  function setWritingBellStatus(message: string): void;
  function refreshWritingBellStatusLanguage(): void;
  function renderWritingBell(): void;
  function tickWritingBell(): void;
  function clearWritingBellTimer(): void;
  function startWritingBell(): void;
  function pauseWritingBell(): void;
  function noteWritingBellClosed(): void;
  function resetWritingBell(): void;
  function setWritingBellMode(mode: unknown): void;
  function setWritingBellMinutes(minutes: unknown): void;
  function knockAfterWritingBell(): void;
  function completeWritingBell(): void;
  function getWritingBellState(): {
    mode: string;
    durations: { work: number; break: number };
    remaining: number;
    running: boolean;
    endsAt: number;
  };
  function restoreWritingBellState(state?: Record<string, any>): void;
  function mountWritingBellRuntime(): boolean;

  /**
   * The Puzzle accessory (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/puzzle/window.ts, in the eager bundle
   * app/islands/desk-accessories.js. It installs at that point; the board
   * state lives in app.js because the settings capture/restore reads it.
   */
  function puzzleHasGame(): boolean;
  function solvedPuzzleTiles(): number[];
  function puzzleTileIsSolved(): boolean;
  function puzzleAdjacentIndexes(index: number): number[];
  function shufflePuzzleTiles(): number[];
  function setPuzzleStatus(message: string): void;
  function renderPuzzle(): void;
  function newPuzzleGame(options?: { announce?: boolean }): void;
  function movePuzzleTile(index: number): void;
  function getPuzzleState(): { tiles: number[]; moves: number };
  function restorePuzzleState(state?: { tiles?: unknown; moves?: unknown }): void;
  function mountPuzzleRuntime(): boolean;

  /**
   * The Project Info window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/project-info/window.ts, in the eager
   * bundle app/islands/desk-accessories.js. It installs at that point.
   */
  function openProjectInfo(): void;

  /**
   * The Notification Center window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/notification-center/window.ts, in the
   * eager bundle app/islands/desk-accessories.js.
   */
  function renderNotificationCenter(): void;

  /**
   * The Finishing Receipt window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/finishing-receipt/window.ts, in the lazy
   * islands bundle; project-cd-print.js installs it when that lazy module
   * loads (its loader brings the islands bundle and the application shell
   * first). The receipt arithmetic is pure and exposed for its contract.
   */
  interface FinishingReceiptRevision {
    body?: string;
    createdAt?: string;
  }
  interface FinishingReceiptRecord {
    title: string;
    burnedAt: string;
    words: number;
    drafts: number;
    startedAt: string;
    elapsedDays: number;
    openingRewrites: number;
    keptLines: number;
    totalLines: number;
    keptQuote: string;
    keptQuoteTruncated: boolean;
  }
  function buildFinishingReceipt(item?: unknown, revisions?: FinishingReceiptRevision[]): FinishingReceiptRecord | null;
  function isReceiptQuotableLine(line?: unknown): boolean;
  function receiptOpeningLine(body?: unknown): string;
  function receiptContentLines(body?: unknown): string[];
  function receiptKeptLines(firstBody?: unknown, finalBody?: unknown): string[];
  function renderFinishingReceipt(receipt: FinishingReceiptRecord): boolean;
  function clearFinishingReceipt(): void;
  function renderFinishingReceiptForItem(item?: unknown): Promise<boolean>;
  function attachFinishingReceipt(): void;
  function openFinishingReceipt(item?: unknown): Promise<boolean>;
  function openFinishingReceiptForSelection(): boolean;
  function showFinishingReceiptForBurn(item?: unknown): Promise<boolean>;

  /**
   * The Context Panel window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/context-panel/window.ts, in the eager
   * bundle app/islands/desk-accessories.js. It installs at that point.
   */
  function renderContextPanel(): void;

  /**
   * The Control Strip (stack plan P3): the window is TypeScript,
   * packages/desk-islands/src/windows/control-strip/window.ts, installed by the
   * lazy features/control-strip.js when its loader brings the islands bundle
   * in first. These are the names that module and the desk call; the source is
   * the truth for what each does.
   */
  function enable(): void;
  function disable(): void;
  function isEnabled(): boolean;
  function registerModule(descriptor?: any): boolean;
  function unregisterModule(id?: string): boolean;
  function listModules(): any[];
  function refreshStrip(moduleId?: string | null): void;
  function refreshLanguage(): void;
  function getControlStripMount(): HTMLElement | null;
  function stripPrefs(): ControlStripState;
  function handleModuleDrop(dragData?: { moduleId?: string } | null, event?: { clientX?: number } | null): void;
  function renderSettings(): void;
  function beginHotkeyRecording(): void;
  function clearHotkey(): void;
  function captureHotkey(event: KeyboardEvent): void;
  function moveModuleInSettings(direction: number): void;
  function setModuleEnabledFromSettings(enabled: boolean): void;
  function selectModuleInSettings(moduleId: string): void;
  function openModuleOwner(moduleId: string): void;
  function resetToDefaults(): void;

  /** app/islands/desk-islands.js (lazy, generated from packages/desk-islands): Preact islands a window paints into its own slots. */
  interface DeskIslands {
    paint(name: "diskPeekDocs", container: Element, props: { docs: ReadonlyArray<{ id: string; label: string }>; selected: string }): void;
    paint(name: "diskPeekFacts", container: Element, props: { rows: ReadonlyArray<readonly [string, string]> }): void;
    mount(name: string, container: Element, props: unknown): { update(props: unknown): void; destroy(): void };
    paint(name: "statusCell", container: Element, props: { text: string }): void;
    paint(name: "tdiTabs", container: Element, props: { rows: readonly any[]; host: Record<string, any> }): void;
    release(container: Element): void;
    /** Called by writing-flow.js when the writing route loads (stack plan P3). */
    installWritingRouteWindows(): void;
    /** Called by docmap.js when the lazy DocMap module loads (stack plan P3). */
    installDocMapWindow(): void;
    /** Called by time-machine.js when the lazy Time Machine module loads (stack plan P3). */
    installTimeMachineWindow(): void;
    /** Called by project-cd-print.js when the lazy Page Setup module loads (stack plan P3). */
    installPageSetupWindow(): void;
    /** Called by print-directory.js when the lazy Print Directory module loads (stack plan P3). */
    installPrintDirectoryWindow(): void;
    /** Called by desk-find.js when the lazy Find File module loads (stack plan P3). */
    installFindFileWindow(): void;
    /** Called by findpath.js when the lazy Searcher module loads (stack plan P3). */
    installFindPathWindow(): void;
    /** Called by finder-objects.js when the lazy Finder-objects module loads (stack plan P3). */
    installFileInfoWindow(): void;
    /** Called by about-this-mac.js when the lazy About This Mac module loads (stack plan P3). */
    installAboutThisMacWindow(): void;
    /** Called by memory-cards.js when the lazy Memory Cards module loads (stack plan P3). */
    installMemoryCardsWindow(): void;
    /** Called by about-desk.js when the lazy About module loads (stack plan P3). */
    installAboutWindow(): void;
    /** Called by dictionary-help.js when the lazy Dictionary module loads (stack plan P3). */
    installDictionaryWindow(): void;
    /** Called by translation-pad.js when the lazy Translation Pad module loads (stack plan P3). */
    installTranslationPadWindow(): void;
    /** Called by theme-lab.js when the lazy Theme Lab module loads (stack plan P3). */
    installThemeLabWindow(): void;
    /** Called by soundscape.js when the lazy Soundscape module loads (stack plan P3). */
    installSoundscapeWindow(): void;
    /** Called by alarm-clock.js when the lazy Alarm Clock module loads (stack plan P3). */
    installAlarmClockWindow(): void;
    /** Called by project-peek.js when the lazy Project Peek module loads (stack plan P3). */
    installProjectPeekWindow(): void;
    /** Called by disk-peek.js when the lazy Disk Peek module loads (stack plan P3). */
    installDiskPeekWindow(): void;
    /** Called by chooser-book.js when the lazy Chooser module loads (stack plan P3). */
    installChooserWindow(): void;
    /** Called by sideask-pad.js when the lazy SideAsk pad module loads (stack plan P3). */
    installSideAskPadWindow(): void;
    /** Called by command-sheet.js when the lazy Key Caps module loads (stack plan P3). */
    installKeyCapsWindow(): void;
    /** Called by project-cd-print.js when the lazy Project CD module loads (stack plan P3). */
    installFinishingReceiptWindow(): void;
    /** Called by stickies.js when the lazy Stickies module loads (stack plan P3). */
    installStickiesWindow(): void;
    /** Called by code.js when the lazy ClioCode module loads (stack plan P3). */
    installClioCodeWindow(): void;
    /** Called by control-strip.js when the lazy Control Strip module loads (stack plan P3). */
    installControlStripWindow(): void;
    names: readonly string[];
  }
  /**
   * The lazy applications' installers (stack plan P3): each application is its
   * own bundle, app/islands/desk-<app>.js (packages/desk-islands/bundles.mjs),
   * which adds its installers here when its lazy loader brings it in.
   */
  interface DeskApps {
    /** Called by app-bridge-host.js when the lazy extracted-app host loads (P4 pre batch 10). */
    installAppBridgeHost(): void;
    /** Called by clio-chart.js when the lazy ClioChart module loads (stack plan P3). */
    installClioChartWindow(): void;
    /** Called by clio-stage.js when the lazy ClioStage module loads (stack plan P3). */
    installClioStageWindow(): void;
    /** Called by clio-paint.js when the lazy ClioPaint module loads (stack plan P3). */
    installClioPaintModule(): void;
    /** Called by liquid-cover.js when the lazy Cover Glass module loads (stack plan P3). */
    installLiquidCoverModule(): void;
    /** Called by wensi-quanyong.js when the lazy 文思泉涌 module loads (stack plan P3). */
    installWensiQuanyongModule(): void;
    /** Called by clio-write.js when the lazy ClioWrite module loads (stack plan P3). */
    installClioWriteModule(): void;
    /** Called by clio-project-window.js when the lazy ClioProject module loads (stack plan P3). */
    installClioProjectWindowModule(): void;
    /** Called by cliotalk-agent.js when the lazy ClioTalk agent loads (stack plan P3). */
    installClioTalkAgentModule(): void;
    /** Called by cliotalk-shell.js when the lazy ClioTalk window loads (stack plan P3). */
    installClioTalkShellModule(): void;
    /** Called by cliotalk-agent-cloud.js when the lazy cloud provider loads (stack plan P3). */
    installClioTalkCloudModule(): void;
    /** The Quick Draft installers (stack plan P3). */
    installQuickDraftHandoffModule(): void;
    installQuickDraftEditorModule(): void;
    installQuickDraftAIModule(): void;
    installQuickDraftIntakeModule(): void;
    installQuickDraftListenModule(): void;
    installQuickDraftCompositionModule(): void;
    installQuickDraftTracksModule(): void;
  }
  interface Window {
    /** Present once a window's lazy loader has brought app/islands/desk-islands.js in. */
    AISystem6DeskIslands: DeskIslands;
    /** Grows as the lazy applications' bundles load; see DeskApps. */
    AISystem6DeskApps?: Partial<DeskApps>;
    AISystem6DeskIslandsLoaded?: boolean;
    /** Set by app/islands/desk-small-windows.js once the seven small windows have installed. */
    AISystem6DeskSmallWindowsLoaded?: boolean;
    /** core/persistence-status.js: the bell's and the puzzle's saved records, held until that bundle loads. */
    AISystem6SmallWindowsPending?: { writingBell?: any; puzzle?: any };
  }
  interface Navigator {
    /** iOS Safari: true when launched from the Home Screen (core/web-platform.js). */
    standalone?: boolean;
  }
  interface HTMLElement {
    /** A WindowShade roll in flight (core/window-manager.js rollShade / endShadeRoll). */
    _shadeRoll?: { final: string; timer: ReturnType<typeof setTimeout>; done: () => void } | null;
  }
}

// From scripts that are type-checked by the older non-strict gate
// (app/tsconfig.check.json) and so are not part of this strict program.
declare global {
  /** core/model-roles.js */
  function actionNeedsModel(action: unknown): boolean;
  /** core/adjustment-layers.js */
  function defaultAdjustmentLayers(): any[];
  /** core/document-revisions.js */
  function revisionContentHash(body?: string): string;
}

// P1c: window globals provided by the files named.
declare global {
  interface Window {
    /** app/content/shared-disks/<route>.js (generated): marks one shared disk as loaded. */
    [sharedDiskLoaded: `AISystem6SharedProjectDisk:${string}`]: boolean | undefined;
    /** app/features/about-this-mac.js */
    AISystem6AboutThisMacLoaded?: any;
    /** app/core/persistence-adopt-bases.js */
    AISystem6AdoptImportedDeskBasesLoaded?: any;
    /** app/core/build-freshness.js */
    AISystem6BuildFreshness?: any;
    /** app/features/control-strip-modules.js */
    AISystem6ControlStripModulesLoaded?: any;
    /** app/features/liquid-cover-cutout.js */
    AISystem6CoverCutoutLoaded?: any;
    /** app/features/docmap-instances.js */
    AISystem6DocMapInstances?: any;
    /** app/features/docmap-instances.js */
    AISystem6DocMapInstancesLoaded?: any;
    /** app/core/embed-in-browser.js */
    AISystem6EmbedInBrowserLoaded?: any;
    /** app/core/finder-menus.js */
    AISystem6FinderMenusLoaded?: any;
    /** app/core/window-fullscreen-space.js */
    AISystem6FullscreenSpaceLoaded?: any;
    /** app/core/input-guard.js */
    AISystem6InputGuard?: any;
    /** app/features/mingming-lens.js */
    AISystem6MingmingLensLoaded?: any;
    /** app/features/project-peek.js */
    AISystem6ProjectPeekLoaded?: any;
    /** app/features/quick-draft-editor.js */
    AISystem6QuickDraftEditor?: any;
    /** app/features/quick-draft-handoff.js */
    AISystem6QuickDraftHandoff?: any;
    /** app/features/quick-draft-handoff.js */
    AISystem6QuickDraftLoaded?: any;
    /** app/features/reader-instances.js */
    AISystem6ReaderInstances?: any;
    /** app/features/reader-instances.js */
    AISystem6ReaderInstancesLoaded?: any;
    /** app/features/time-machine-instances.js */
    AISystem6TimeMachineInstances?: any;
    /** app/features/time-machine-instances.js */
    AISystem6TimeMachineInstancesLoaded?: any;
    /** app/features/video-transcript.js */
    AISystem6VideoTranscriptLoaded?: any;
    /** app/core/web-app-shell.js */
    AISystem6WebAppShell?: any;
    /** app/core/web-app-shell.js */
    AISystem6WebAppShellLoaded?: any;
    /** app/features/window-tabs.js */
    AISystem6WinTabs?: any;
    /** app/core/window-preview.js */
    AISystem6WindowPreviewLoaded?: any;
    /** app/dev/data-switch.js */
    DataSw?: any;
    /** app/core/streaming-markdown.js */
    StreamMarkdownParser?: any;
    /** app/features/about-this-mac.js */
    renderAboutThisMacLanguage?: any;
    /** app/features/built-in-model-door.js */
    AISystem6BuiltInModelDoorLoaded?: any;
    /** app/features/ios-app-switches.js */
    AISystem6IosAppSwitchesLoaded?: any;
    /** app/core/dock-minimize-fx.js */
    AISystem6DockMinimizeFxLoaded?: any;
    /** app/core/window-fullscreen.js */
    AISystem6FullscreenSpace?: any;
    /** app/features/micropolis-cty-codec.js */
    AISystem6MicropolisCtyCodecLoaded?: any;
    /** app/content/shared-project-disks-index.js */
    AISystem6SharedProjectDisksIndexLoaded?: any;
    /** app/core/window-pin-controls.js */
    AISystem6WindowPinControlsLoaded?: any;
    /** app/features/clio-chart-context.js */
    ClioWorksChart?: any;
    /** app/features/clio-chart-context.js */
    ClioWorksComponents?: any;
    /** app/features/clio-chart-context.js */
    ClioWorksContextStrip?: any;
    /** app/features/clio-chart-context.js */
    ClioWorksDOM?: any;
    /** app/features/clio-chart-context.js */
    ClioWorksUIModel?: any;
    /** app/features/file-import-extractors.js */
    paddlejs?: any;
    /** app/content/shared-project-disks-index.js */
    renderDemoDisksPanel?: any;
    /** app/core/public-access.js */
    turnstile?: any;
    /** app/core/device-model-client.js */
    AISystem6DeviceModel?: any;
    /** app/core/device-model-client.js */
    AISystem6DeviceModelLoaded?: any;
    /** app/features/find-change.js */
    AISystem6FindChangeLoaded?: any;
    /** app/core/finder-desk.js */
    AISystem6FinderDeskLoaded?: any;
    /** app/core/nextstep-shell.js */
    AISystem6NextstepWritingFlowLoaded?: any;
    /** app/features/translation-pad.js (installs the window from the islands bundle) */
    AISystem6TranslationPad?: AISystem6TranslationPadApi;
    /** app/core/windowshade-entry.js */
    AISystem6WindowShadeLoaded?: any;
    /** app/core/derived-index-queue.js */
    AISystem6DerivedIndexRuntime?: any;
    /** app/features/extensions-window.js */
    AISystem6ExtensionsLoaded?: any;
    /** app/features/findpath.js */
    AISystem6FindPathLoaded?: any;
    /** app/features/clio-stage-show.js */
    getScreenDetails?: any;
    /** app/features/extensions-window.js */
    renderExtensions?: any;
    /** app/features/clio-chart-comments.js */
    AISystem6ClioChartComments?: any;
    /** app/features/sideask-pad.js */
    AISystem6SideAskPadLoaded?: any;
    /** app/features/clio-chart-comments.js */
    AISystem6Windoid?: any;
  }
}

declare global {
  /**
   * The Stickies window (stack plan P3): TypeScript,
   * packages/desk-islands/src/windows/stickies/window.ts, in the lazy islands
   * bundle; features/stickies.js installs it when that module loads (template
   * §2). The sticky records, stickiesMigrated, the three old piles the
   * migration reads and the shared desk actions stay classic. These are the
   * names the classic desk calls the window by; the source is the truth for
   * what each does.
   */
  function normalizeSticky(raw?: any): Record<string, any> | null;
  function stickiesFromLegacy(args?: { pages?: any[]; todos?: any[]; held?: any[]; now?: string }): Array<Record<string, any>>;
  function mergeLegacyStickies(existing?: Array<Record<string, any>>, legacy?: Array<Record<string, any>>): Array<Record<string, any>>;
  function migrateLegacyStickies(): number;
  function stickyIsStale(sticky?: Record<string, any>, now?: number): boolean;
  function stickiesInView(view?: string, list?: Array<Record<string, any>>, now?: number): Array<Record<string, any>>;
  function touchSticky(sticky?: Record<string, any>): void;
  function findSticky(id?: any): Record<string, any> | null;
  function clarifySticky(sticky?: Record<string, any> | null, kind?: any): boolean;
  function clampStickyPosition(
    x?: number,
    y?: number,
    size?: { width: number; height: number },
    viewport?: { width: number; height: number; top: number },
  ): { x: number; y: number };
  function buildStickiesWindow(): HTMLElement | null;
  function stickiesFields(): Record<string, any> | null;
  function stickyTitle(sticky?: Record<string, any> | null): string;
  function selectedSticky(): Record<string, any> | null;
  function stickyMeta(sticky?: Record<string, any>, now?: number): string;
  function renderStickiesContext(sticky?: Record<string, any> | null): void;
  function renderStickies(): void;
  function openStickies(view?: string, id?: string, focusText?: boolean): Promise<void>;
  function setStickiesView(view?: any): void;
  function selectSticky(id?: any): void;
  function addStickyFromInput(): void;
  function addSticky(options?: { text?: string; kind?: string; inbox?: boolean }): Record<string, any>;
  function clarifySelectedSticky(kind?: any): void;
  function toggleStickyDone(sticky?: Record<string, any> | null, done?: boolean): void;
  function deleteSelectedSticky(): void;
  function undoStickyDelete(): boolean;
  function setStickyColour(sticky?: Record<string, any> | null, colour?: any): void;
  function stickiesFloat(): boolean;
  function pinSticky(sticky?: Record<string, any> | null): void;
  function deskStickiesHost(): HTMLElement;
  function renderDeskStickies(): void;
  function attachStickies(): void;
  function resumeMyPlace(): Promise<void>;
  function bootStickies(): void;
}

declare global {
  // --- The ClioChart window (stack plan P3) -----------------------------------
  // windows/clio-chart is TypeScript; features/clio-chart.js installs it and
  // then publishes these names, which is where the pre-move module's top-level
  // function declarations already put them. clio-diagram.js, chart-adapter.js
  // and clio-chart-context.js call them by name, so they keep their names here.

  function openClioChart(source?: Record<string, any> | null): boolean | Promise<boolean>;
  function serializeClioChartTable(table?: Record<string, any> | null): string;
  function parseClioChartTable(text?: string, offset?: number): Record<string, any> | null;
  function restoreClioChartText(text: string): boolean;
  function clioChartTableChange<T>(label: string, mutate: () => T): T;
  function undoClioChart(): boolean;
  function redoClioChart(): boolean;
  function setClioChartStatus(text: string): void;
  function clioChartBase64(text: string): string;
  function clioChartCleanText(value: unknown, max?: number): string;
  function clioChartFold(text?: unknown): string;
  function clioChartGroundingSource(sourceText: string): {
    folded: string;
    sentences: string[];
    values: Set<number>;
  };
  function clioChartNumbersIn(text?: unknown): number[];
  function clioChartNumbersStandInSource(text: string, source: { values: Set<number> }): boolean;
  function clioChartSourceSentences(sourceText: string): string[];
  function clioChartSvgEscape(value: unknown): string;
  function clioChartSvgPalette(): { ink: string; tint: string; paper: string; body?: string; muted?: string };
}

declare global {
  // --- The ClioStage window (stack plan P3) -----------------------------------
  // windows/clio-stage is TypeScript; features/clio-stage.js installs it and
  // publishes these names, which is where the pre-move module's top-level
  // function declarations already put them. finder-objects.js,
  // vendor/clioworks-v3/stage-adapter.js and the contracts call them by name.

  function parseClioStageMarpDocument(markdown?: unknown): Record<string, any> | null;
  function splitClioStageSlides(lines?: unknown[]): any[][];
  function extractClioStageSlideMeta(slideMarkdown?: string): Record<string, any>;
  function clioStageRenderableSlideMarkdown(slideMarkdown?: string): string;
  function clioStageSlideNotes(index: number): string;
  function clioStageSelectBlock(frame: any, index: number): void;
  function clioStageSetPlacement(placement: unknown): boolean;
  function refitClioStage(): void;
  function showClioStageSlide(index: number): void;
  function clioStageApplyMarkdown(next: string, options?: Record<string, any>): boolean;
  function clioStageDocMapSource(): Record<string, any> | null;
  function clioStageModel(): any;
  function clioStageNewHistory(): any;
  function clioStageRestyleEra(eraId: string): Promise<unknown>;
  function clioStageScalePage(host: any): void;
  function confirmDiscardClioStageDraft(): Promise<boolean>;
}

declare global {
  // --- The Cover Glass window (stack plan P3) --------------------------------
  // windows/liquid-cover is TypeScript; features/liquid-cover.js installs it and
  // publishes installLiquidCoverWindow, which the window registry calls to mount
  // the window for appearance verification.
  function installLiquidCoverWindow(): void;
}
