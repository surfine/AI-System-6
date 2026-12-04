// Globals the desk's strict-checked core files read from other scripts.
// Each shape is read from its provider (named per entry); only what the
// checked files use is typed. A provider in the eager boot bundle
// (appRuntimePaths) is declared present: it has run before any caller can.
// A lazy provider is optional, and its callers must check for it.

export {};

declare global {
  /**
   * A member of a desk API object whose arguments the callers do not type.
   * Method syntax makes it bivariant in its parameters, so an implementation
   * with typed parameters can be assigned to it; a caller still passes
   * unknowns and gets unknown back.
   */
  type DeskMethod = { method(...args: unknown[]): unknown }["method"];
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

  /** One write operation accepted by DeskStoragePort.writeBatch (core/storage-port.js). */
  type DeskStorageWriteOp = {
    op: "put" | "delete" | "clear";
    store: string;
    value?: unknown;
    key?: IDBValidKey;
    expectBase?: unknown;
  };

  /** One compare-and-swap mutation accepted by DeskStoragePort.mutateBatch (core/storage-port.js). */
  type DeskStorageMutateOp = {
    store: string;
    key?: IDBValidKey;
    value?: unknown;
    decide?: (current: unknown) => { put: unknown } | { delete: true } | null;
    fn?: (current: unknown) => { put: unknown } | { delete: true } | null;
  };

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
    writeBatch(ops: ReadonlyArray<DeskStorageWriteOp>, options?: { expectFence?: WriteFence }): Promise<void>;
    mutate(store: string, key: IDBValidKey, decide: (current: unknown) => { put: unknown } | { delete: true } | null): Promise<{ put: unknown } | { delete: true } | null>;
    mutateBatch(ops: DeskStorageMutateOp[], options?: { expectFence?: WriteFence, abortIf?: () => Error | null }): Promise<Array<{ put: unknown } | { delete: true } | null>>;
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
    registerReadOnlyRule(rule: (element: Element) => unknown): () => void;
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
   * apps/desktop/app/windows/classic-desk.d.ts, where the window reads it;
   * the desk only passes descriptors through.
   */
  interface ControlStripApi {
    enable(): void;
    disable(): void;
    isEnabled(): boolean;
    registerModule(descriptor?: unknown): boolean;
    unregisterModule(id?: string): boolean;
    listModules(): unknown[];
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
    [member: string]: unknown;
  }

  /** The Quick Draft globals a classic sibling still calls (stack plan P3). */
  function notePasteLineShift(textarea: unknown, shift?: unknown): void;
  function updateSourceCount(): void;


  /** The Quick Draft globals the classic desk still calls (stack plan P3). */
  let adjustmentLayerCompositionInstruction: (...args: unknown[]) => unknown;
  let adjustmentLayerLabelKey: (...args: unknown[]) => string;
  let adjustmentLayerState: (...args: unknown[]) => { mask?: unknown[]; enabled?: boolean; [field: string]: unknown };
  let applyAdjustmentLayers: (...args: unknown[]) => Promise<unknown>;
  let attachQuickDraftMarkdownEditor: (...args: unknown[]) => unknown;
  let confirmHandsOnFromAnnotations: (...args: unknown[]) => unknown;
  let copyQuickDraftMarkdown: (...args: unknown[]) => unknown;
  let currentCompositeState: (...args: unknown[]) => { ready?: boolean; proof?: unknown; text?: string; [field: string]: unknown };
  let currentQuickDraftDisplayMode: (...args: unknown[]) => string;
  let currentQuickDraftGrainZoom: (...args: unknown[]) => string;
  let developAdjustmentLayers: (...args: unknown[]) => unknown;
  let developQuickDraftTraffic: (...args: unknown[]) => unknown;
  let enabledAdjustmentLayers: (...args: unknown[]) => Array<Record<string, unknown>>;
  let exportQuickDraftMarkdown: (...args: unknown[]) => unknown;
  let generateQuickDraftTraffic: (...args: unknown[]) => unknown;
  let hasOrganizedCards: (...args: unknown[]) => boolean;
  let leaveQuickDraftPreview: (...args: unknown[]) => unknown;
  let lightroomNoteStep: (...args: unknown[]) => unknown;
  let lightroomRunPlan: (...args: unknown[]) => { steps?: Array<Record<string, unknown>>; [field: string]: unknown };
  let lightroomStepBefore: (...args: unknown[]) => unknown;
  let markdownSlot: (...args: unknown[]) => unknown;
  let moveAdjustmentLayer: (...args: unknown[]) => unknown;
  let observeQuickDraftLayerLayout: (...args: unknown[]) => unknown;
  let protectSelectionFromTextarea: (...args: unknown[]) => unknown;
  let quickDraftActiveLayerKind: string;
  let quickDraftExpandedLayerKind: string;
  let quickDraftLastComposite: string | Record<string, unknown> | null;
  let quickDraftLastCompositeKey: string;
  let quickDraftMarkdownPreview: (...args: unknown[]) => unknown;
  let quickDraftPreviewHost: (...args: unknown[]) => HTMLElement | null;
  let quickDraftTrackBusy: (...args: unknown[]) => boolean;
  let quickDraftTrackShouldDevelop: (...args: unknown[]) => boolean;
  let refreshQuickDraftPreviewIfOpen: (...args: unknown[]) => unknown;
  let renderAdjustmentLayers: (...args: unknown[]) => unknown;
  let renderClassifySummaries: (...args: unknown[]) => unknown;
  let renderDecisionStatuses: (...args: unknown[]) => unknown;
  let renderIntake: (...args: unknown[]) => unknown;
  let renderProtectedRangeControls: (...args: unknown[]) => unknown;
  let renderQuickDraftPreviewPane: (...args: unknown[]) => unknown;
  let renderQuickDraftVersions: (...args: unknown[]) => unknown;
  let renderSourceMap: (...args: unknown[]) => unknown;
  let renderStrategyReport: (...args: unknown[]) => unknown;
  let restoreDumpToBody: (...args: unknown[]) => unknown;
  let runNextAction: (...args: unknown[]) => unknown;
  let saveQuickDraftAsProjectDocument: (...args: unknown[]) => unknown;
  let saveQuickDraftAsProjectDocumentFor: (...args: unknown[]) => unknown;
  let selectQuickDraftAdjustmentLayer: (...args: unknown[]) => unknown;
  let selectQuickDraftMaterial: (...args: unknown[]) => unknown;
  let sendQuickDraftToReviewDesk: (...args: unknown[]) => unknown;
  let setPostDraftChipsVisible: (...args: unknown[]) => unknown;
  let setQuickDraftTrack: (...args: unknown[]) => unknown;
  let stableId: (...args: unknown[]) => string;
  let switchToMultiFinder: (...args: unknown[]) => unknown;
  let syncQuickDraftDrawerButtons: (...args: unknown[]) => unknown;
  let syncQuickDraftLayerDetailPlacement: (...args: unknown[]) => unknown;
  let syncQuickDraftMobileAdjustmentActions: (...args: unknown[]) => unknown;
  let syncQuickDraftTrackToggle: (...args: unknown[]) => unknown;
  let toggleQuickDraftLayerDetail: (...args: unknown[]) => unknown;
  let toggleQuickDraftLayerDisclosure: (...args: unknown[]) => unknown;
  let transferQuickDraftToTeachText: (...args: unknown[]) => unknown;
  let useMountedSources: (...args: unknown[]) => unknown;

  interface Window {
    webkit?: {
      messageHandlers: {
        aisystem6Browser: { postMessage: (msg: unknown) => unknown };
        [member: string]: { postMessage?: (msg: unknown) => unknown };
      };
      [member: string]: unknown;
    };
    /** features/control-strip.js (lazy) */
    AISystem6AppBridgeHost?: {
      publishedContext?: (appId: string) => { query?: unknown; results?: unknown } | null | undefined;
      heldSnapshot?: (win: Element | null | undefined) => { bitmap: ImageBitmap; width: number; height: number; scale: number } | null;
      [member: string]: unknown;
    };
    /** features/control-strip.js (lazy); the window is apps/desktop/app/windows/windows/control-strip/window.ts. */
    AISystem6ControlStrip?: ControlStripApi;
    AISystem6ControlStripLoaded?: boolean;
    AISystem6ControlStripModules?: readonly unknown[];
    /** core/runtime.js */
    AISystem6Runtime: {
      renderTaskOwner?: (task: string) => string;
      deferRenderTask?: (...tasks: string[]) => void;
      scheduleRenderTask: (...tasks: string[]) => void;
      mountApplication?: (...args: unknown[]) => unknown;
      registerApplication: (...args: unknown[]) => unknown;
      registerCommand: (commandId: string, definition?: Record<string, unknown>) => unknown;
      getLazyCommand?: (action: string) => { ensure: () => Promise<unknown>; [field: string]: unknown } | null;
      commandAvailability?: (name: string) => { available?: boolean; reason?: string; [field: string]: unknown } | null;
      forEachCommand?: (visit: (command: { isAvailable: () => unknown; [field: string]: unknown }, action: string) => void) => void;
      flushDeferredRenderTasks?: (windowName: string) => void;
      commandCount?: () => number;
      dispatchCommand?: (...args: unknown[]) => unknown;
      registerLazyCommand?: (commandId: string, definition?: Record<string, unknown>) => unknown;
      registerRenderTask?: (task: string, handler: () => unknown, options?: { windowName?: string }) => void;
      restoreApplication?: (...args: unknown[]) => Promise<unknown>;
      getCommand?: (commandId: string) => unknown;
      [member: string]: unknown;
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
    AISystem6QuickDraftComposition?: {
      adjustmentLayersSnapshot: (...args: unknown[]) => Array<Record<string, unknown>>;
      modelProtectedRanges: (...args: unknown[]) => Array<Record<string, unknown>>;
      protectedRangesSnapshot: (...args: unknown[]) => Array<Record<string, unknown>>;
      [member: string]: DeskMethod;
    };
    AISystem6ProtectedRanges?: Readonly<Pick<typeof import("../app/core/protected-ranges.ts"), "PROTECTED_TOKEN_OPEN" | "PROTECTED_TOKEN_CLOSE" | "citationLineRanges" | "isProtectedToken" | "lassoLineRanges" | "protectTextWithSentinels" | "protectedToken" | "protectedTokenId" | "remapLineRangesAfterSentinels" | "restoreProtectedSentinels" | "verifyProtectedSentinels">>;
    AISystem6TextQuote: {
      resolveAnchor: (...args: unknown[]) => Record<string, unknown>;
      createAnchor: (...args: unknown[]) => Record<string, unknown>;
      [member: string]: (...args: unknown[]) => unknown;
    };
    AISystem6DocumentRevisions?: Readonly<{
      create: typeof import("../app/core/document-revisions.ts").createDocumentRevision;
      list: typeof import("../app/core/document-revisions.ts").listDocumentRevisions;
      compare: typeof import("../app/core/document-revisions.ts").compareDocumentRevisions;
      restore: typeof import("../app/core/document-revisions.ts").restoreDocumentRevision;
      open: typeof import("../app/core/document-revisions.ts").openDocumentVersions;
    }>;
    AISystem6DarkroomStore?: Readonly<Pick<typeof import("../app/core/darkroom-store.ts"), "darkroomIsLoaded" | "darkroomStorageAvailable" | "darkroomRecord" | "deleteDarkroomRecord" | "loadDarkroomRecord" | "persistDarkroomRecord" | "setDarkroomRecord">>;
    AISystem6RebuildPack?: {
      validateRebuildPack(...args: unknown[]): { ok: boolean; errors: unknown[] };
      applyRebuildPackToBackup(...args: unknown[]): { summary: { outputObjectIds?: unknown[]; [field: string]: unknown }; [field: string]: unknown };
      [member: string]: unknown;
    };
    AISystem6GuestExecutor: {
      [member: string]: ((...args: unknown[]) => unknown) | undefined;
      approvalFor?: (name: string) => { tools?: Record<string, unknown>; [field: string]: unknown } | null;
      getApprovals?: () => Record<string, Record<string, unknown>>;
      getServers?: () => Record<string, Record<string, unknown>>;
      getDeskId?: () => string;
      guests?: () => Array<Record<string, unknown>>;
      setApprovals?: (value: unknown) => void;
      setServers?: (value: unknown) => void;
      setDeskId?: (value: unknown) => void;
      ensureDeskId: () => string;
    };
    /** core/app-admissions.js */
    AISystem6Admissions: {
      framedWindows: (capability?: string) => string[];
      phoneApps: (level?: number | string) => string[];
      commands?: readonly string[];
      windowRecord?: (name: string) => { extracted?: boolean; [field: string]: unknown } | null;
      windowRecords: () => Record<string, Record<string, unknown>>;
      appDescriptionKeys: () => Record<string, string>;
      applicationItems: (group?: string) => Array<Record<string, unknown>>;
      windowForUserApp?: (...args: unknown[]) => string | null;
      multiFinderLabels?: () => Record<string, string>;
      repaintHooks?: () => string[];
      [member: string]: unknown;
    };
    /** core/state-stores.js */
    AISystem6DeskCommits: { enqueue?: <T>(task: () => T | Promise<T>) => Promise<T> };
    /** core/service-capabilities.js */
    AISystem6Capabilities: {
      [member: string]: ((...args: unknown[]) => unknown) | boolean | undefined;
      development?: boolean;
      capabilityAvailable: (name: string) => boolean;
      getCapability: (name: string) => { available: boolean; provider?: string; [field: string]: unknown };
      registerServiceProvider: (...args: unknown[]) => unknown;
      setCapability: (...args: unknown[]) => unknown;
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
      [member: string]: unknown;
      defaultBaseUrl: (provider?: string) => string;
      normalizeBaseUrl: (url?: string) => string;
      isPublicWebMode?: () => boolean;
      isSafariPublicWebUnsupported?: () => boolean;
      currentProvider?: () => string;
      currentConfig?: () => Record<string, unknown>;
      chat: (...args: unknown[]) => Promise<unknown>;
      embed: (...args: unknown[]) => Promise<unknown>;
      listModels: (options?: Record<string, unknown>) => Promise<LocalModelList>;
      loadModel: (model: string, options?: Record<string, unknown>) => Promise<LocalModelLoadResult>;
    };
    /**
     * The About window (stack plan P3): TypeScript,
     * apps/desktop/app/windows/windows/about/window.ts, in the lazy islands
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
      [member: string]: unknown;
      states?: readonly string[];
      staleRunMs?: number;
      getState: () => AssistantActivityState;
      cancelActiveRun: () => unknown;
      bringToFront: () => unknown;
      beginOperation: (...args: unknown[]) => unknown;
      endOperation: (handle: unknown, opts?: Record<string, unknown>) => unknown;
      reportRunTransition?: (...args: unknown[]) => unknown;
      setModelReadySource?: (...args: unknown[]) => unknown;
      resetForProject?: (...args: unknown[]) => unknown;
    };
    /** core/derived-index-queue.js */
    AISystem6DerivedIndexQueue: {
      afterProjectCommit: (...args: unknown[]) => unknown;
      restore: (...args: unknown[]) => unknown;
      [member: string]: (...args: unknown[]) => unknown;
    };
    /** core/journey-gates.js */
    AISystem6JourneyGates?: {
      syncDeskProbe?: () => void;
      isJourneyShellWindow?: (name: string) => boolean;
      markShellWindow?: (win: HTMLElement, name: string) => void;
      closeSiblingJourneyAccessories: (name: string) => Promise<unknown>;
    };
    /** core/run-receipts.js */
    AISystem6RunReceipts: {
      queryReceipts: (options?: { projectId?: string; limit?: number; includeRunning?: boolean }) => RunReceiptFile[];
      getReceipt: (id: unknown) => (RunReceiptFile & Record<string, unknown>) | null;
      createReceipt: (...args: unknown[]) => (RunReceiptFile & Record<string, unknown>) | Promise<RunReceiptFile & Record<string, unknown>>;
      updateReceipt: (...args: unknown[]) => (RunReceiptFile & Record<string, unknown>) | Promise<RunReceiptFile & Record<string, unknown>>;
      repeatReceipt: (...args: unknown[]) => Record<string, unknown> | Promise<Record<string, unknown>>;
      recordModelAnswer?: (opts?: Record<string, unknown>) => Promise<{ receiptId?: string; [field: string]: unknown } | null>;
      servedModelFromResponse?: (...args: unknown[]) => string;
      recordUserAction?: (receiptId: unknown, opts?: { action?: string; finalBodyHash?: string }) => Promise<{ receiptId?: string; [field: string]: unknown } | null> | { receiptId?: string; [field: string]: unknown } | null;
      finishReceipt: (receiptId: unknown, opts?: { status?: string; outputObjectIds?: unknown[]; affectedObjectIds?: unknown[] | null; destination?: string; publicErrorReason?: string }) => Promise<unknown>;
      persistReceiptFileSync?: (file: import("../app/core/run-receipts.ts").RunReceiptStoredFile | null | undefined) => { ok?: boolean; [field: string]: unknown };
      [member: string]: unknown;
    };
    /** features/stickies.js (lazy installer); the window is apps/desktop/app/windows/windows/stickies/window.ts. */
    AISystem6Stickies: { boot: () => unknown; attach?: (...args: unknown[]) => unknown; render?: (...args: unknown[]) => unknown; undo: (...args: unknown[]) => unknown; add: (options?: Record<string, unknown>) => unknown; [member: string]: unknown };
    /** core/tinyjs-shell.js (lazy; Mac shell only) */
    AISystem6TinyShell?: {
      isInstalling: () => boolean;
      notify: (...args: unknown[]) => unknown;
      beginFileActivity: (...args: unknown[]) => (() => void) | undefined;
      receiveNativeDownload: (...args: unknown[]) => unknown;
      [member: string]: unknown;
    };
    /** core/web-platform.js */
    AISystem6WebPlatform: {
      installWebApp?: () => Promise<boolean>;
      shareMarkdown?: (opts?: { title?: string; markdown?: string; fileName?: string }) => Promise<unknown>;
      holdScreenWakeLock?: (...args: unknown[]) => unknown;
      releaseScreenWakeLock?: (...args: unknown[]) => unknown;
      renderProjectStorageStatus?: () => void;
      projectStorageSnapshot?: () => Promise<{ supported?: boolean; [field: string]: unknown }>;
      saveArtifact: (...args: unknown[]) => boolean | Promise<unknown>;
      shareArtifact: (...args: unknown[]) => Promise<{ shared?: boolean; [field: string]: unknown }>;
      [member: string]: unknown;
    };
  }

  // Read by core/window-manager.js. Generated from its uses, then refined where a
  // return value is dereferenced; a member typed (...args: unknown[]) => unknown
  // is one whose answer window-manager only tests or ignores.
  interface Window {
    /** app/features/extracted-apps.js (lazy) */
    AISystem6AppFrames?: {
      beforeClose(...args: unknown[]): unknown;
      checked(...args: unknown[]): unknown;
      quit?(windowName: string): Promise<void>;
      [member: string]: unknown;
    };
    /** app/core/application-registry.js */
    AISystem6ApplicationRegistry: {
      [member: string]: unknown;
      intents?: readonly string[];
      disposeApplication: (...args: unknown[]) => unknown;
      applicationObjectAvailability?: (fileId: unknown, action: string) => { available?: boolean };
      dispatchApplicationIntent: (appId: unknown, opts?: Record<string, unknown>) => Promise<Record<string, unknown>>;
      getApplication: (...args: unknown[]) => Record<string, unknown> | null;
      resolveApplicationForItem: (...args: unknown[]) => { app?: Record<string, unknown>; [field: string]: unknown } | null;
      syncApplicationLifecycle?: (opts?: { foregroundAppIds?: unknown[]; documentHidden?: boolean; reason?: string }) => unknown;
      registerApplicationLifecycle?: (...args: unknown[]) => unknown;
      openProjectObject?: (...args: unknown[]) => unknown;
      applicationsForItemKind?: (...args: unknown[]) => Array<Record<string, unknown>>;
      itemKind?: (...args: unknown[]) => unknown;
    };
    /** app/features/cmf-studio.js (lazy) */
    AISystem6CMFStudio?: { currentView: (...args: unknown[]) => unknown; cancelRender: (...args: unknown[]) => unknown };
    /** app/features/clio-chart-workbook.js (lazy) */
    AISystem6ClioChartWorkbook?: { listed: (...args: unknown[]) => unknown; current: () => unknown; close: () => Promise<unknown>; [member: string]: (...args: unknown[]) => unknown };
    /** app/features/clio-diagram.js (lazy) */
    AISystem6ClioDiagram?: {
      current: () => { title?: string; [field: string]: unknown } | null | undefined;
      proposeEdit?: (text: string) => unknown;
      fromSlidePage(...args: unknown[]): unknown;
      svg(...args: unknown[]): string;
      load(...args: unknown[]): unknown;
      onSelect?: ((...args: unknown[]) => unknown) | null;
      onStatus?: ((...args: unknown[]) => unknown) | null;
      onSaved?: ((...args: unknown[]) => unknown) | null;
      [member: string]: unknown;
    };
    /** app/features/clio-paint.js (lazy) */
    AISystem6ClioPaint?: { menuChecked: DeskMethod; [member: string]: DeskMethod };
    /** windows/lightroom: 文字亮室's draw functions, offered when draft-desk.js installs the window (stack plan M4). */
    AISystem6LightroomWindow: import("../app/windows/windows/lightroom/window.ts").LightroomWindowApi;
    /** app/features/clio-project-window.js (lazy) */
    AISystem6ClioProjectWindow?: import("../app/windows/windows/clio-project/window.ts").ClioProjectWindowApi;
    AISystem6ClioProjectWindowLoaded?: boolean;
    AISystem6DragDrop?: Record<string, unknown>;
    AISystem6FinderDragLoaded?: boolean;
    AISystem6CloudModel?: Record<string, unknown>;
    AISystem6Extensions?: {
      render: (...args: unknown[]) => unknown;
      setCountProvider: (...args: unknown[]) => unknown;
      setPanelRenderer: (...args: unknown[]) => unknown;
      setFooterRenderer: (...args: unknown[]) => unknown;
      [member: string]: unknown;
    };
    AISystem6WritingDemoLoaded?: boolean;
    AISystem6ProjectBackupExportData: Record<string, unknown>;
    AISystem6FileImportExtractors?: Record<string, unknown>;
    AISystem6AdoptImportedDeskBases?: (...args: unknown[]) => unknown;
    AISystem6SharedProjectDisks: Record<string, DeskRecord>;
    AISystem6OpenQuestions?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6DeskDock?: { sync: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    AISystem6OutlineClaimLoaded?: boolean;
    PDFLib?: {
      PDFDocument?: { load: (...args: unknown[]) => Promise<Record<string, (...args: unknown[]) => unknown>>; [member: string]: unknown };
      [member: string]: unknown;
    };
    AISystem6ReaderOrganize: {
      beginTableExtraction(...args: unknown[]): unknown;
      show(opts: { host: HTMLElement; file: File; page: unknown; makeBar(...args: unknown[]): unknown; [member: string]: unknown }): unknown;
      teardown(...args: unknown[]): unknown;
      active?: { stop?: () => void; [field: string]: unknown } | null;
      extraction?: { stop?: () => void; [field: string]: unknown } | null;
      [member: string]: unknown;
    };
    AISystem6PdfOrganize: {
      assemblePdf: (...args: unknown[]) => Promise<unknown>;
      createPlan: (...args: unknown[]) => unknown;
      clonePlan: (...args: unknown[]) => unknown;
      deletePages: (...args: unknown[]) => unknown;
      inferTable: (...args: unknown[]) => unknown;
      movePage: (...args: unknown[]) => unknown;
      normalizeRotation: (...args: unknown[]) => number;
      planSummary: (...args: unknown[]) => Record<string, unknown>;
      rotatePages: (...args: unknown[]) => unknown;
      startsWithBytes: (...args: unknown[]) => boolean;
      tableToCsv: (...args: unknown[]) => string;
      tableToTabText: (...args: unknown[]) => string;
      [member: string]: (...args: unknown[]) => unknown;
    };
    AISystem6SlidesExportLoaded?: boolean;
    AISystem6WritingToolsPrompts?: {
      textServiceContract?: (opts?: { directWrite?: boolean; language?: string }) => string;
      languageRule?: (opts?: { language?: string }) => string;
      annotationOnly?: (instruction?: string) => boolean;
      changeRoutingNote?: (instruction?: string, opts?: { language?: string }) => string;
      [member: string]: unknown;
    };
    AISystem6SystemSounds?: Readonly<Pick<typeof import("../app/core/system-sounds.ts"), "SYSTEM_SOUND_MAX_QUEUE" | "SYSTEM_SOUND_TONES" | "createSystemSoundEngine" | "systemSoundDispatch" | "systemSoundTypeKnown">>;
    webkitAudioContext?: typeof AudioContext;
    AISystem6BootProgress?: ((step?: unknown) => unknown) & { __previous?: unknown };
    AISystem6BootProgressLog?: () => Array<{ step: string; at: number }>;
    /** app/core/desktop-runtime.js: the boot-failure screen; boot-safety-net.ts probes it. */
    showBootFailure?: (error?: unknown) => unknown;
    openBootRecovery?: () => unknown;
    AISystem6ClioWriteFonts?: Record<string, unknown>;
    AISystem6StickiesLoaded?: boolean;
    AISystem6WindowBrowseLoaded?: boolean;
    AISystem6WindowPeekLoaded?: boolean;
    AISystem6SameOriginProviders?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6AboutLoaded?: boolean;
    AISystem6ReleaseNotes?: Record<string, unknown>;
    AISystem6AboutChapters?: Record<string, unknown>;
    AISystem6WordDiff: { wordDiff: (...args: unknown[]) => { hunks: Array<Record<string, unknown>>; [field: string]: unknown }; wordDiffSummary: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    AISystem6RoundtripReview?: { show: (...args: unknown[]) => unknown; [member: string]: unknown };
    AISystem6ReviewDeskPanelLoaded?: boolean;
    AISystem6BuildInfo?: Record<string, unknown>;
    AISystem6LazyScriptTimeoutMs?: number;
    AISystem6EnsureThemeLabModule?: (...args: unknown[]) => Promise<unknown>;
    AISystem6EnsureAppHost?: (...args: unknown[]) => Promise<unknown>;
    AISystem6EnsureClioWorksFindModule?: (...args: unknown[]) => Promise<unknown>;
    AISystem6EnsureManuscriptRoundTripModule?: (...args: unknown[]) => Promise<unknown>;
    AISystem6EnsureClioworksMailMerge?: (...args: unknown[]) => Promise<unknown>;
    AISystem6UnifiedSpecContracts?: { createLifecycleLane?: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    AISystem6ChatCachePolicyLoader?: { ensure?: (...args: unknown[]) => Promise<unknown>; [member: string]: unknown };
    AISystem6DesktopMaintenance?: { schedule: (reason?: string) => void; [member: string]: unknown };
    AISystem6DesktopMaintenanceLoaded?: boolean;
    installWindowFrameBars?: typeof import("../app/core/window-frame-bars.ts")["installWindowFrameBars"];
    flushWorkingSessionCommit?: typeof import("../app/core/working-session.ts")["flushWorkingSessionCommit"];
    AISystem6LiquidGlassOverlayLoaded?: boolean;
    AISystem6NextstepWritingFlow?: { sync?: (...args: unknown[]) => unknown; [member: string]: unknown };
    AISystem6WasmHostContract?: Record<string, unknown>;
    AISystem6DictionaryHelpLoaded?: boolean;
    AISystem6DockMinimizeFx?: Record<string, unknown>;
    AISystem6WritingAgent?: Record<string, unknown>;
    ClioWorksUnifiedContracts?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6VideoDocMapLoaded?: boolean;
    AISystem6VideoHKRR?: Record<string, unknown>;
    AISystem6FinderSpaceLoaded?: boolean;
    AISystem6WalkTranscript?: Record<string, unknown>;
    AISystem6ImagePromptStudioLoaded?: boolean;
    AISystem6Proactive?: Record<string, unknown>;
    AISystem6Native?: { browser?: boolean; [field: string]: unknown };
    AISystem6TimeMachineNative?: Record<string, unknown>;
    AISystem6FinderDragPending?: Record<string, unknown>;
    AISystem6DeskFindLoaded?: boolean;
    AISystem6SharedProjectDisksIndex: Record<string, DeskRecord>;
    AISystem6DiskPeekLoaded?: boolean;
    AISystem6WordExport?: Record<string, unknown>;
    AISystem6StorageFingerprint: {
      arrivalKey?: string;
      readCurrent: (...args: unknown[]) => Promise<{ manifest?: unknown; fingerprint?: unknown; [field: string]: unknown } | null>;
      takeArrival: (...args: unknown[]) => { manifest?: unknown; fingerprint?: unknown; [field: string]: unknown } | null;
      lostRecords: (...args: unknown[]) => string[];
      counts: (...args: unknown[]) => Record<string, unknown>;
      [member: string]: unknown;
    };
    AISystem6WinInst?: boolean;
    AISystem6DictationSessionLoaded?: boolean;
    AISystem6DictationSession?: {
      LIMITS: { MAX_TERMS: number; [field: string]: unknown };
      validateTerm: (value: unknown, existing?: unknown[]) => { ok: boolean; reason?: string; term?: unknown; [field: string]: unknown };
      [member: string]: unknown;
    };
    AISystem6DictationPadLoaded?: boolean;



    AISystem6AgentToolRegistry?: typeof import("../app/core/agent-tool-registry.ts");

    AISystem6UserRecoveryMessages?: {
      keys?: Record<string, unknown>;
      text?: (...args: unknown[]) => string;
      [member: string]: unknown;
    };
    syncCloudModelControls?: (...args: unknown[]) => unknown;
    migrateTinyShellCloudCredential?: (...args: unknown[]) => unknown;

    AISystem6TimeMachineEngines?: { renderForReader: (...args: unknown[]) => Promise<{ html?: string; [field: string]: unknown } | null>; [member: string]: unknown };
    AISystem6IworkReading: { openPages: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    AISystem6ReaderPages: { selectionPage(...args: unknown[]): { page?: unknown; [field: string]: unknown } | null; show(...args: unknown[]): unknown; teardown(...args: unknown[]): unknown; [member: string]: unknown };
    AISystem6VideoTranscript?: {
      buildVideoTranscriptSource?: (...args: unknown[]) => { text?: string; [field: string]: unknown } | null;
      compactSrtTime?: (...args: unknown[]) => string;
      [member: string]: unknown;
    };
    AISystem6EmbeddingRoute?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6RetrievalRuntime: {
      buildRetrievalCacheVersion: (...args: unknown[]) => string;
      chunkText: (text: string, source: unknown, options?: unknown) => unknown[];
      cosineSimilarity: (a: number[], b: number[]) => number;
      evidenceBelongsToScope: (...args: unknown[]) => boolean;
      getQueryWords: (userText: string) => Set<string>;
      keywordScore: (text: string, queryWords: Set<string>) => number;
      normalizeEvidence: (...args: unknown[]) => unknown;
      normalizeSearchText: (...args: unknown[]) => string;
      [member: string]: unknown;
    };
    AISystem6EmbedInBrowser?: { embedQuery: (text?: string) => Promise<unknown[]>; preload: () => Promise<unknown>; model?: string; dims?: number; [member: string]: unknown };
    /** app/features/clio-stage.js (lazy) */
    AISystem6ClioStage?: {
      open: DeskMethod;
      proposeEdit?: (text: string) => unknown;
      attach?: DeskMethod;
      auditContext?: () => { state?: { source?: { markdown?: string; title?: string; sourceItemId?: string } | null; parsed?: unknown }; [field: string]: unknown };
      sideAskContext?: () => { index: number; count: number; page?: string; selected?: string; [field: string]: unknown } | null;
      [member: string]: (DeskMethod) | undefined;
    };
    /** app/features/clio-stage-native.js (lazy) */
    AISystem6ClioStageNative?: { current: () => unknown; close: () => Promise<unknown>; [member: string]: (...args: unknown[]) => unknown };
    /** app/features/clio-write.js (lazy) */
    AISystem6ClioWrite?: { current: () => unknown; close: () => Promise<unknown>; [member: string]: unknown };
    /** app/core/desk-undo.js */
    AISystem6DeskUndo: {
      trashed: (...args: unknown[]) => unknown;
      silently: (...args: unknown[]) => unknown;
      together: (...args: unknown[]) => unknown;
      replaceText: (...args: unknown[]) => unknown;
      provide: (...args: unknown[]) => unknown;
      [member: string]: (...args: unknown[]) => unknown;
    };
    /** app/features/docmap.js (lazy) */
    AISystem6DocMapLoaded: unknown;
    /** app/features/endfield-terminal.js (lazy) */
    AISystem6EndfieldSideAsk?: { query?: string; [field: string]: unknown } | null;
    /** app/core/finder-desk.js (lazy) */
    AISystem6FinderDesk?: { iconsRect: () => DOMRect | { left: number; top: number; right: number; bottom: number; width: number; height: number; x: number; y: number } | null | undefined; [member: string]: (...args: unknown[]) => unknown };
    /** app/core/finder-ops.js (lazy) */
    AISystem6FinderOps: {
      cleanUpState(): { ok?: boolean; label?: string };
      clipReady(...args: unknown[]): unknown;
      decideDrop?(...args: unknown[]): unknown;
      openContextMenu?(...args: unknown[]): unknown;
      perform?(...args: unknown[]): unknown;
      place(...args: unknown[]): unknown;
      restoreWindowState(name: string): boolean;
      run(...args: unknown[]): unknown;
      [member: string]: unknown;
    };
    /** app/core/window-instances.js (lazy) */
    AISystem6InstanceDocState?: {
      slots: readonly string[];
      snapshot(kind?: string): Record<string, unknown>;
      apply(values?: Record<string, unknown>): void;
      focus(win?: HTMLElement | null): void;
      forget(win: HTMLElement): void;
      bucketOf(win: HTMLElement): Record<string, unknown> | null;
      keyWindow(): HTMLElement | null;
      [member: string]: unknown;
    };
    /** app/core/window-manager.js */
    AISystem6InvalidateWindowAutoLayout: unknown;
    /** app/features/clio-chart-workbook.js (lazy) */
    AISystem6MenuMarks: (...args: unknown[]) => unknown;
    /** app/core/nextstep-menus.js (lazy) */
    AISystem6NextstepMenus?: { rootRect: () => DOMRect | null | undefined; sync: () => void; writingFamily?: Set<string>; arrangeInFront?: (...args: unknown[]) => unknown; windowWithinTier?: (...args: unknown[]) => unknown; [member: string]: unknown };
    /** app/core/window-manager.js */
    AISystem6PocketDesk: unknown;
    /** app/features/duo-pocket-desk.js (lazy) */
    AISystem6PocketDeskSurface?: { sync(...args: unknown[]): unknown; screenBottom?: () => number | null | undefined; [member: string]: unknown };
    /** app/features/duo-pocket-desk.js sets this once loaded */
    AISystem6PocketDeskLoaded?: boolean;
    /** Viewport Segments API (foldables); absent where the browser has none */
    viewport?: { segments?: readonly DOMRect[] | null };
    /** app/core/prompt-file-runtime.js */
    AISystem6PromptFilesRuntime: {
      resolvePromptFile: (id: string, projectId?: string | null, language?: string) => { body?: unknown; status?: string } | null | undefined;
      promptDocument?: (id: string, language?: string) => DeskRecord | null;
      hashPromptBody: (body?: string) => string;
      recordPromptRun: (...args: unknown[]) => unknown;
      ensureProjectPromptOverrideForEditing: (...args: unknown[]) => DeskRecord | null;
      promptDisplayName?: (...args: unknown[]) => string;
      [member: string]: unknown;
    };
    /** app/features/quick-draft-handoff.js (lazy) */
    AISystem6QuickDraft: { syncMenuState: DeskMethod; open: DeskMethod; openLightroom: DeskMethod; noteLightroomClosed: DeskMethod; displayMode(): unknown; panelVisible(panel: unknown): unknown; hasSubjectBody(): unknown; hasBody(): unknown; canPreviewAdjustments(): unknown; canDevelop(): unknown; captureVentText(...args: unknown[]): Promise<{ count?: number; strategyCaptured?: boolean; [field: string]: unknown } | false | null>; isVentIntakeActive?(): boolean; save?: DeskMethod; getContextSnapshot?(): { setup?: Record<string, unknown>; title?: string; body?: string; sourceRevision?: unknown; [field: string]: unknown }; lightroomMenuRows?(rowKind: unknown): Array<{ action: string, label: string }>; [member: string]: (DeskMethod) | undefined };
    /** app/features/draft-desk.js (lazy) */
    AISystem6QuickDraftRuntime?: {
      setQuickDraftStatus?: (message: unknown, opts?: { live?: boolean }) => unknown;
      setSaveState?: (...args: unknown[]) => unknown;
      flushPendingQuickDraftCommit?: (...args: unknown[]) => unknown;
      [member: string]: unknown;
    };
    /** app/core/aaron-blog-grounding.js (lazy) */
    AISystem6SideAskAnchors?: Record<string, { label: () => string; [field: string]: unknown } | undefined>;
    /** app/shared/blog-rag-runtime.ts (lazy, with 潮汐信笺's reader): the module's exports, frozen. */
    AISystem6BlogRagRuntime?: Readonly<typeof import("../app/shared/blog-rag-runtime.ts")>;
    AISystem6BlogRagRuntimeLoaded?: boolean;
    /** app/core/aaron-blog-grounding.ts (lazy): 潮汐信笺 → ClioTalk/SideAsk grounding adapter. */
    AISystem6AaronBlogGrounding: {
      prepare(query: string, options?: { signal?: AbortSignal }): Promise<unknown>;
      snapshot(): { grounding: unknown; [field: string]: unknown };
      anchorContext(language?: string): string;
      getScope(): { type: string; id: string; title: string; date: string };
      setScope(next?: { type?: string; id?: string; title?: string; date?: string }): unknown;
      reveal(source?: { url?: string; postId?: string; para?: number; quote?: string }): Promise<boolean>;
      [member: string]: unknown;
    };
    AISystem6AaronBlogGroundingLoaded?: boolean;
    /** app/shared/rule-packages.ts (Node and contracts; the desk does not load it yet) */
    AISystem6RulePackages?: Readonly<typeof import("../app/shared/rule-packages.ts")>;
    AISystem6RulePackagesLoaded?: boolean;
    /**
     * The Soundscape window (stack plan P3): TypeScript,
     * apps/desktop/app/windows/windows/soundscape/window.ts, in the lazy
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
      getPlayerSnapshot: () => Record<string, unknown>;
      subscribePlayer: (listener: (snapshot: Record<string, unknown>) => void) => () => void;
      playSceneIndex: (index: unknown) => Promise<boolean>;
      [member: string]: unknown;
    };
    AISystem6SoundscapeLoaded?: boolean;
    /** app/core/api-origin.js: same-origin /api calls. On the desktop `fetch` is window.fetch; on iOS it dispatches in process. */
    AISystem6ApiOrigin: {
      kind: string;
      fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
      request(path: string, options?: unknown): Promise<{ ok: boolean; status: number; data?: unknown; error?: string }>;
    };
    AISystem6Shell?: { platform?: string; apiOriginKind?: string; capabilities?: Record<string, unknown>; [member: string]: unknown };
    AISystem6ApiBaseUrl?: string;
    AISystem6InProcessRoutes?: { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
    /** app/core/theme-registry.js (lazy) */
    AISystem6Theme: {
      [member: string]: unknown;
      hasCapability: (...args: unknown[]) => unknown;
      getCurrentTheme: (...args: unknown[]) => string;
      getCommittedTheme: () => string;
      getColorMode?: () => string;
      getMenuBarModel?: () => string;
      applyColorMode?: (mode: string) => unknown;
      whenReady?: () => Promise<unknown>;
      loadAppearanceStylesheet?: (href: string) => Promise<unknown> | null;
      getTheme: (id?: string) => { id: string; releaseReady?: boolean; colorModes?: boolean; [field: string]: unknown } | null;
      normalizeReleaseThemeId: (id: string) => string;
      previewExperimentalTheme: (id: string) => void;
      registerPreparation: (fn: (theme: Record<string, unknown>) => void) => void;
      syncBody: () => void;
      syncFontStrategy: (useModern: boolean) => void;
      applyTheme: (id: string, options?: Record<string, unknown>) => { then?: (fn: (ready: unknown) => unknown) => unknown; [field: string]: unknown } | Promise<unknown>;
      themes: ReadonlyArray<{ id: string, labelKey: string, label?: string, releaseReady?: boolean, polishPending?: boolean }>;
      getReleaseReadyThemes: () => Array<{ id: string, labelKey: string, label?: string, releaseReady?: boolean, polishPending?: boolean }>;
    };
    /**
     * The Theme Lab window (stack plan P3): TypeScript,
     * apps/desktop/app/windows/windows/theme-lab/window.ts, in the lazy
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
    AISystem6ThemeAuthoring?: Record<string, unknown>;
    AISystem6DarkroomDevelop: Readonly<Omit<typeof import("../app/core/darkroom-develop.ts"), "DARKROOM_PRESET_NAME_LIMIT" | "darkroomClampStep">>;
    AISystem6DarkroomRecord: Readonly<Omit<typeof import("../app/core/darkroom-record.ts"), "DARKROOM_AUTO_REASONS" | "DARKROOM_STEP_STRENGTHS" | "DARKROOM_VERSION_NAME_LIMIT" | "darkroomClone" | "darkroomIsObject" | "darkroomList" | "darkroomSettingsLayerFromLegacy" | "darkroomText" | "darkroomTrimEnd">>;
    AISystem6SystemIcons?: { ids?: readonly string[]; refresh?: () => void; [member: string]: unknown };
    AISystem6FinderList?: { create: (rows: unknown) => unknown; [member: string]: (...args: unknown[]) => unknown };
    AISystem6ThemeLabLoaded?: boolean;
    /** windows/theme-lab (lazy bundle): the pure authoring kernel the contracts run. */
    AISystem6ThemeLabInternals?: Record<string, (...args: unknown[]) => unknown>;
    /** app/core/window-fullscreen.js (lazy) */
    AISystem6WindowFullscreen?: { eligible: (...args: unknown[]) => unknown; exit: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    /** app/core/window-instances.js (lazy) */
    AISystem6WindowInstances?: {
      main: string;
      whitelist(): string[];
      refusal(kind: string): string;
      build(kind: string, instanceId: string): Promise<HTMLElement | null>;
      open(kind: string, opts?: { instance?: string }): Promise<HTMLElement | null>;
      newId(): string;
      idOf(win?: HTMLElement | null): string;
      selector(kind: string, instance: string): string;
      assignRestoreIds(entries?: Array<{ name?: string; instance?: string; [field: string]: unknown }>): Array<{ name?: string; instance?: string; [field: string]: unknown }>;
      dropTabs(win?: HTMLElement | null): number;
      [member: string]: unknown;
    };
    /** app/core/window-minimize.js (lazy) */
    AISystem6WindowMinimize: { minimize: (...args: unknown[]) => unknown; restore: (...args: unknown[]) => unknown; restoreFocus: (...args: unknown[]) => unknown; syncLamp: (...args: unknown[]) => unknown; minimizeEnabled: (...args: unknown[]) => unknown; lampEnabled: (...args: unknown[]) => unknown; dockVisible: (...args: unknown[]) => unknown; releaseCapture: (...args: unknown[]) => unknown; captureDomWindowBitmap: (...args: unknown[]) => Promise<unknown>; windows?: () => HTMLElement[]; getMiniatureDataUrl?: (win: HTMLElement) => string; rows?: () => (Node | string)[]; [member: string]: ((...args: unknown[]) => unknown) | undefined };
    /** app/core/window-peek.js (lazy) */
    AISystem6WindowPeek?: { endPeek: (...args: unknown[]) => unknown; shadePeekWindow: () => HTMLElement | null; isWindowPeeking: (win: HTMLElement | null) => boolean; beginPeek?: (...args: unknown[]) => unknown; [member: string]: ((...args: unknown[]) => unknown) | undefined };
    /** app/core/window-pin-controls.js (lazy) */
    AISystem6WindowPinControls?: { changed: (...args: unknown[]) => unknown; isSuspended: (...args: unknown[]) => unknown; entries?: (...args: unknown[]) => unknown[]; [member: string]: ((...args: unknown[]) => unknown) | undefined };
    /** app/core/window-preview.js (lazy) */
    AISystem6WindowPreview?: { release: (...args: unknown[]) => unknown; remember: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    /** app/core/windowshade.js (lazy) */
    AISystem6WindowBrowse?: { open: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    AISystem6StateStores: typeof import("../app/core/state-stores.ts")["deskStateStores"];
    AISystem6FinderDrag: {
      adopt(...args: unknown[]): unknown;
      endSpringFolderSession(...args: unknown[]): unknown;
      getSpringFolderState(): Record<string, unknown> | null;
      prepareHtml5Drag?(...args: unknown[]): unknown;
      springHover(...args: unknown[]): unknown;
      springLeave(...args: unknown[]): unknown;
      [member: string]: unknown;
    };
    AISystem6FinderOpsLoaded?: boolean;
    AISystem6FinderObjectsLoaded?: boolean;
    AISystem6FinderSpace: {
      nearestInDirection(...args: unknown[]): Record<string, unknown> | null;
      gridFor(era: string, opts?: Record<string, unknown>): { cellW: number; cellH: number; originX: number; originY: number; [field: string]: unknown };
      nearestFreeCell(item: unknown, occupied: unknown[], cells: Record<string, unknown>, bounds: Record<string, unknown>, opts?: Record<string, unknown>): { x: number; y: number } | null;
      autoArrange(items: unknown[], bounds: Record<string, unknown>, grid: Record<string, unknown>, opts?: Record<string, unknown>): Record<string, { x: number; y: number }>;
      clampIntoView(point: Record<string, unknown>, size: Record<string, unknown>, bounds: Record<string, unknown>): { x: number; y: number };
      duplicateOffset(...args: unknown[]): { x: number; y: number };
      snap(...args: unknown[]): { x: number; y: number };
      cleanUpByName(...args: unknown[]): Record<string, { x: number; y: number }>;
      cleanUp(items: unknown, grid: unknown, bounds: unknown, opts?: Record<string, unknown>): Record<string, { x: number; y: number }>;
      [member: string]: unknown;
    };
    AISystem6AuthorThesis?: { marker?: string; instruction?: (options?: { language?: string }) => string; [member: string]: unknown };
    AISystem6BuiltInLocal?: { active?: boolean; contextSize?: number | null; canServe: (...args: unknown[]) => unknown; chat: (...args: unknown[]) => Promise<unknown>; [member: string]: unknown } | null;
    AISystem6ChatCompaction?: {
      compactionCoverage: (...args: unknown[]) => unknown;
      compactMessageForMemory: (...args: unknown[]) => unknown;
      prepareCandidate: (...args: unknown[]) => Record<string, unknown> | null;
      commitCompactionRecord: (...args: unknown[]) => unknown;
      memoryEnvelope: (...args: unknown[]) => string;
      [member: string]: (...args: unknown[]) => unknown;
    };
    AISystem6ChatContextCapabilities?: {
      resolveInputLimit: (...args: unknown[]) => { providerScope?: string; [field: string]: unknown };
      [member: string]: (...args: unknown[]) => unknown;
    };
    AISystem6ChatRunDetails?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6ChatVent?: { marker?: string; instruction?: (options?: { language?: string }) => string; [member: string]: unknown };
    AISystem6ClioProvider?: {
      canAttempt?: () => boolean;
      invalidate?: (reason?: string) => unknown;
      updateQuota?: (...args: unknown[]) => unknown;
      setPreference?: (pref: string, opts?: Record<string, unknown>) => unknown;
      snapshot?: () => { status: string; quota?: { state?: string; remainingSessionRequests?: number | null; resetAt?: string; [field: string]: unknown }; [field: string]: unknown };
      resolve?: (options?: Record<string, unknown>) => Promise<unknown>;
      [member: string]: unknown;
    };
    AISystem6EndfieldSource?: { enabled?: boolean; [member: string]: unknown };
    AISystem6Humanizer?: {
      hasHumanizerInstruction: (...args: unknown[]) => boolean;
      instruction: (opts?: { language?: string }) => string;
      [member: string]: unknown;
    };
    AISystem6ModelRoles?: { roleForTaskKind: (taskKind?: string) => string; readSettings: () => Record<string, unknown>; setRoleModel: (role: unknown, modelId: unknown) => Record<string, unknown>; resolveForTask?: (taskKind: string, options?: { roleModels?: Record<string, unknown>; fallback?: unknown; advanced?: boolean }) => { model: string; role: string; fallbackReason: string }; syncSelects?: (catalog?: unknown) => void; roleNames: readonly string[] };
    AISystem6ModelTaskRuntime: {
      assertFinalChatPayloadBudget?: (...args: unknown[]) => unknown;
      buildHumanizerRepairMessages: (...args: unknown[]) => unknown[];
      buildImportRepairMessages: (...args: unknown[]) => unknown[];
      buildSubtitleMessages: (...args: unknown[]) => unknown[];
      buildVisionMessages: (...args: unknown[]) => unknown[];
      cleanModelOutput: (...args: unknown[]) => string;
      eli5ReviewMarkdown: (...args: unknown[]) => unknown;
      findHumanizerOutputHits: (...args: unknown[]) => unknown[];
      localChatDefaults?: (...args: unknown[]) => Record<string, unknown>;
      parseJsonText: (...args: unknown[]) => Record<string, unknown> | null;
      scrubVisibleModelOutput: (...args: unknown[]) => string;
      shouldRepairHumanizerOutput?: (...args: unknown[]) => boolean;
      taskContractRegistry?: { require: (taskKind?: string) => { modelRole?: string; humanizer?: string; [field: string]: unknown }; forPayload: (...args: unknown[]) => { humanizer?: string; [field: string]: unknown } };
      [member: string]: unknown;
    };
    AISystem6ProductHelpRuntime?: { explicitlyRequestsWeb?: (...args: unknown[]) => boolean; resolveProductHelpRoute?: (...args: unknown[]) => { route: string; reason: string; topics: never[]; [field: string]: unknown }; [member: string]: unknown };
    AISystem6PromptFiles?: ReadonlyArray<{ category?: string; name?: string; id?: string; bodies?: Record<string, unknown>; [member: string]: unknown }>;
    AISystem6SendLocalModelTask?: typeof import("../app/core/chat-messages.ts")["sendLocalModelTask"];
    AISystem6SystemIntegrity?: {
      marker?: string;
      hasIntegrityInstruction: (...args: unknown[]) => boolean;
      instruction: (opts?: { language?: string }) => string;
      isCompactLocalGuardrailModel?: (model?: string) => boolean;
      [member: string]: unknown;
    };
    AISystem6WritingAgentRuntime: {
      createToolRegistry: (...args: unknown[]) => {
        register: (...args: unknown[]) => unknown;
        list: (...args: unknown[]) => unknown[];
        runToolLoop: (...args: unknown[]) => Promise<Record<string, unknown>>;
        [member: string]: (...args: unknown[]) => unknown;
      };
      createWritingAgentCoordinator: (...args: unknown[]) => { run: (...args: unknown[]) => Promise<{ run?: Record<string, unknown> | null; generated?: Record<string, unknown> | null; text?: unknown; steps?: unknown; citations?: unknown; usedTools?: unknown; toolCalls?: unknown; [field: string]: unknown }>; [member: string]: (...args: unknown[]) => unknown };
      createWritingCallBudget: (...args: unknown[]) => Record<string, unknown>;
      normalizeSourceScope: (...args: unknown[]) => Record<string, unknown>;
      proposeResearchNote: (...args: unknown[]) => Record<string, unknown>;
      providerToolDefinitions: (...args: unknown[]) => unknown[];
      normalizeProviderToolCalls: (...args: unknown[]) => unknown[];
      snapshotAgentRun: (...args: unknown[]) => Record<string, unknown>;
      snapshotWritingCallBudget: (...args: unknown[]) => { remainingRequests: number; remainingRepairs: number; [field: string]: unknown };
      stopWritingCallBudget: (...args: unknown[]) => Record<string, unknown>;
      [member: string]: (...args: unknown[]) => unknown;
    };
    __compactionRoleLabel?: (...args: unknown[]) => string;
    fetchCloudBalanceSilent?: (...args: unknown[]) => Promise<unknown>;
    lastAutoSkillCall?: import("../app/features/documents-chat.ts").EnabledSkill[] | null;
    lastClioBackupError?: unknown;
    lastClioTalkUsage?: Record<string, unknown> | null;
    lastContextLoadout?: Record<string, unknown> | null;
    lastContextManifest?: Record<string, unknown> | null;
    lastLocalModelResponseApi?: unknown;
    lastLocalModelResponseId?: unknown;
    lastSkillSuggestion?: { selected?: string; reason?: string; candidates: string[]; [field: string]: unknown } | null;
    lastTaskExplicitInputFiles?: unknown[];
    lastTaskHarnessFile?: Record<string, unknown> | null;
    lastTaskImageInputs?: unknown[];
    lastTaskInputFiles?: unknown[];
    lastTaskInvocationId?: unknown;
    lastTaskPromptFiles?: unknown[];
    lastTaskRetrospectiveIds?: unknown[];
    lastTaskRunManifest?: Record<string, unknown> | null;
    lastTaskSkillFiles?: unknown[];
    lastTaskSkillIds?: unknown[];
    lastTaskSkillReceipt?: Array<Record<string, unknown>> | null;
    lastWritingAgentGenerated?: Record<string, unknown> | null;
    lastWritingAgentRun?: Record<string, unknown> | null;
    lastEditedWritingSurface?: unknown;
    nextTaskSkillIds?: Set<string>;
    nextTaskHarnessFileId?: unknown;
    nextTaskInputFileIds?: Set<string>;
    nextTaskRetrospectiveIds?: Set<string>;

    AISystem6WindowShadePreferences?: { get: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    AISystem6WindowShade?: { slideVisibility: (...args: unknown[]) => unknown; available: (...args: unknown[]) => unknown; detach: (...args: unknown[]) => unknown; tile: (...args: unknown[]) => unknown; eligible: (...args: unknown[]) => boolean; cancelInteractions: (...args: unknown[]) => unknown; slideState: (win: HTMLElement | null) => { edge?: string, hidden?: boolean, [field: string]: unknown } | null; [member: string]: ((...args: unknown[]) => unknown) | undefined };
    /** app/core/wireup.js */
    AISystem6WireWindowChrome: (...args: unknown[]) => unknown;
    /** app/vendor/writing-editor.js (lazy) */
    AISystem6WritingEditor?: { viewFor: (element: Element) => WritingEditorView | null | undefined; centerCaret: (...args: unknown[]) => unknown; isMounted: (...args: unknown[]) => boolean; drawToggle: (...args: unknown[]) => unknown; chooseMode: (...args: unknown[]) => unknown; focusedTextarea?: () => HTMLTextAreaElement | null; [member: string]: ((...args: unknown[]) => unknown) | undefined };
    /** app/features/writing-safety.js (lazy) */
    AISystem6WritingSafety?: Readonly<Pick<typeof import("../app/features/writing-safety.ts"), "canFollowLink" | "openLinkAtCursor" | "followLinkAtPoint" | "applyRestoredBody">>;

  }

  interface Window {
    /** core/project-disk-backup.js (lazy): backup validation, integrity and id remapping, read by export-import. */
    AISystem6ProjectDiskBackup: {
      attachIntegrity: (...args: unknown[]) => unknown;
      currentFormatVersion: number;
      validateBackup: (...args: unknown[]) => BackupValidation | Record<string, unknown>;
      verifyIntegrity: (...args: unknown[]) => Promise<Record<string, unknown>>;
      maxBackupBytes: number;
      [member: string]: unknown;
    };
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
      printCurrentTeachTextDocument(...args: unknown[]): unknown;
      exportActiveDocumentAsWord(...args: unknown[]): unknown;
      exportSelectedProjectCdItemAsWord(...args: unknown[]): unknown;
    };
    /** features/hkrr-review.js (lazy) — the Finder Label suggestion. */
    AISystem6HkrrReview: {
      suggestFinderLabelForClaimCheck(...args: unknown[]): unknown;
    };
    /** features/mingming-lens.js (lazy) — the Mingming rewrite prompt. */
    AISystem6MingmingLens: {
      buildMingmingRewritePrompt(...args: unknown[]): unknown;
    };
    /** features/video-docmap.js (lazy) — the model-backed video DocMap builder. */
    AISystem6VideoDocMap: {
      buildVideoDocMapWithModel(...args: unknown[]): unknown;
    };
    /** features/findpath.js (lazy) — the find-path searched marker. */
    AISystem6FindPath: {
      markFindPathSearched(...args: unknown[]): unknown;
    };
    /** features/teachtext-writing.js (lazy) — last-reply clip/insert helpers. */
    AISystem6TeachtextWriting: {
      clipLastReplyToScrapbook(...args: unknown[]): unknown;
      insertLastReplyIntoTeachText(...args: unknown[]): unknown;
    };
    /** features/file-disk.js — File Floppy mount/eject/remove coordination surface. */
    AISystem6Floppy: {
      fileDiskKindLabel(...args: unknown[]): string;
      buildMountedFileDiagnostic(...args: unknown[]): Record<string, unknown>;
      mountedFileDiagnostic(...args: unknown[]): Record<string, unknown> | {} | null;
      formatFileDiskFailureSummary(...args: unknown[]): string;
      formatFileDiskFailureTitle(...args: unknown[]): string;
      ejectTextDisk(...args: unknown[]): unknown;
      removeMountedFileChunks(...args: unknown[]): unknown;
      removeMountedFilesByName(...args: unknown[]): unknown;
      removeSelectedMountedFile(...args: unknown[]): unknown;
      ejectSelectedMountedFile(...args: unknown[]): unknown;
      removeMountedFilesToTrash(...args: unknown[]): unknown;
      addMountedTextDiskToProject(...args: unknown[]): unknown;
    };
    /** features/teachtext-accessories.js — shared TeachText/dictation helpers (P4 pre-B/B6). */
    AISystem6Accessories: {
      dictationDestinationLabel(...args: unknown[]): string;
      normalizeTodoDaItems(...args: unknown[]): Array<{ id?: string; text?: string; done?: boolean; doneAt?: string | null; createdAt?: string; projectId?: string; projectName?: string }>;
      captureSelectionClipboard(...args: unknown[]): unknown;
    };
    /** features/slides-export.js (lazy) — Markdown to slides export entry points. */
    AISystem6SlidesExport: {
      generateMarpMarkdownAndOpenClioStage(...args: unknown[]): unknown;
      makeClioStageDeckFromSource(...args: unknown[]): unknown;
      printActiveMarkdownToSlidesAi(...args: unknown[]): unknown;
      printSlidesWithSetup(...args: unknown[]): unknown;
    };
    /** features/lightroom-develop.js (lazy) — the Lightroom develop coordination surface. */
    AISystem6LightroomDevelop: {
      subjectChanged(...args: unknown[]): unknown;
      isMenuContext(...args: unknown[]): boolean;
      preview(...args: unknown[]): unknown;
      develop(...args: unknown[]): unknown;
      leaveDocument(...args: unknown[]): unknown;
      hasPaneSelection(...args: unknown[]): boolean;
      refreshChrome(...args: unknown[]): unknown;
      presets(...args: unknown[]): unknown;
      compareSources(...args: unknown[]): unknown;
      darkroomWriteDecision?: (...args: unknown[]) => { canWrite: boolean; owner: string; path: string; reason: string };
      [member: string]: unknown;
    };
    /** features/outline-claim.js (lazy) — the outline/claim route commands (P4 pre-B/B6). */
    AISystem6OutlineClaim: {
      generateOutline(...args: unknown[]): unknown;
      organizeQuestionSheet(...args: unknown[]): unknown;
      organizeQuestionSheetCore(...args: unknown[]): Promise<string>;
      applyOrganizedQuestionSheet(...args: unknown[]): unknown;
      expandOutline(...args: unknown[]): unknown;
      runOutlineOperation(...args: unknown[]): unknown;
      polishDraft(...args: unknown[]): unknown;
      suggestDraft(...args: unknown[]): unknown;
      runClaimCheck(...args: unknown[]): unknown;
    };
    /** features/selection-services.js — shared selection context and commands (P4 pre-B/B6). */
    AISystem6SelectionServices: {
      getSearchProviderLabel(...args: unknown[]): string;
      updateSearchProviderLabels(...args: unknown[]): unknown;
      selectionLabelForContext(...args: unknown[]): string;
      textControlSelectionContext(...args: unknown[]): Record<string, unknown> | null;
      teachTextSelectionContext(...args: unknown[]): Record<string, unknown> | null;
      textControlContextFromElement(...args: unknown[]): Record<string, unknown> | null;
      elementSelectionContext(...args: unknown[]): Record<string, unknown> | null;
      readerSelectionContext(...args: unknown[]): Record<string, unknown> | null;
      getSelectionServiceContext(...args: unknown[]): Record<string, unknown> | null;
      rememberSelectionServiceContext(...args: unknown[]): unknown;
      runSelectionServiceCommand(...args: unknown[]): unknown;
    };
    /** features/writer-guide.js — onboarding and Writer Mode entry points (P4 pre-B/B6). */
    AISystem6WriterGuide: {
      enterWriterMode(...args: unknown[]): Promise<unknown>;
      leaveWriterMode(...args: unknown[]): Promise<unknown>;
      isClioIntroductionActive(...args: unknown[]): boolean;
      completeClioOnboarding(...args: unknown[]): Promise<unknown>;
      openAboutFirstTime(...args: unknown[]): Promise<unknown>;
      useThisWindowForClio(...args: unknown[]): Promise<unknown>;
      openModelSettings(...args: unknown[]): Promise<unknown>;
    };
    /** core/actions.js — the desk's one action-dispatch entry (P4 pre-B/B4). */
    AISystem6Actions: {
      handleAction(...args: unknown[]): unknown;
      getApplicationActionHandlers(...args: unknown[]): Record<string, (...args: unknown[]) => unknown>;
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
      t(...args: unknown[]): string;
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
    AISystem6FinderObjects: {
      applyFinderLabel(...args: unknown[]): unknown;
      clearEditorInsertCaret(...args: unknown[]): unknown;
      createClippingFile(...args: unknown[]): DeskRecord | null;
      createClippingFromSelectionContext(...args: unknown[]): unknown;
      insertClippingIntoEditor(...args: unknown[]): unknown;
      makeAliasForFinderSelection(...args: unknown[]): unknown;
      openAliasFile(...args: unknown[]): unknown;
      openProjectFileWithStationery(...args: unknown[]): unknown;
      positionDropCaret(...args: unknown[]): unknown;
      textareaDropOffset(...args: unknown[]): number;
      handleEditorInsertDragOver(...args: unknown[]): unknown;
      resolveProjectFileForUse(...args: unknown[]): { reason?: string; target?: Record<string, unknown>; [field: string]: unknown } | null;
    };
    AISystem6WritingFlow: {
      writingRouteTargetMatches(...args: unknown[]): boolean;
      sectionDraftTargetMatches(...args: unknown[]): boolean;
      renderPipeline(...args: unknown[]): unknown;
      savePipelineData(...args: unknown[]): unknown;
      noteWritingSurfaceEdit(...args: unknown[]): unknown;
      refreshTeachTextSurfacePreview(...args: unknown[]): unknown;
      updateFlowGuideChecklist(...args: unknown[]): unknown;
      syncOutlineDomFromProject(...args: unknown[]): unknown;
      currentOutlineMarkdown(...args: unknown[]): string;
      manuscriptPhase(...args: unknown[]): string;
      [member: string]: unknown;
    };
    /** core/features/reader.js — the reading pipeline's coordination surface (P4 pre-B). */
    AISystem6Reader: {
      readerBodyMarkdown(...args: unknown[]): string;
      renderReaderDocumentView(...args: unknown[]): unknown;
      revealReaderVideoTranscriptRange(...args: unknown[]): unknown;
      clipReaderSelection(...args: unknown[]): unknown;
    };
    /** features/translation.js — translation and style-check entry points (P4 pre-B). */
    AISystem6Translation: {
      detectTextLanguage(...args: unknown[]): string;
      currentTranslationModel(...args: unknown[]): string;
      formatTranslationMeta(...args: unknown[]): string;
      getTeachTextTranslationTarget(...args: unknown[]): string | null;
      getTranslationTargetForUi(...args: unknown[]): string | null;
      getTeachTextSelectionInfo(...args: unknown[]): Record<string, unknown> | null;
      translateTeachTextDocument(...args: unknown[]): unknown;
      runTeachTextStyleCheck(...args: unknown[]): unknown;
    };
    /** features/scrapbook.js — clipping and transfer formatting (P4 pre-B). */
    AISystem6Scrapbook: {
      markSelectedScrapAsOpenQuestion(...args: unknown[]): unknown;
      migrateMachineClipBody(...args: unknown[]): boolean;
      getAssistantSelection(...args: unknown[]): Record<string, unknown> | null;
      clipAssistantSelection(...args: unknown[]): unknown;
      clipTeachTextSelectionToScrapbook(...args: unknown[]): unknown;
      formatScrapsForTransfer(...args: unknown[]): string;
      formatScrapBilingualMarkdown(...args: unknown[]): string;
      scrapHasTranslation(...args: unknown[]): boolean;
    };
    AISystem6DocMap: {
      askDocMapQuestion(...args: unknown[]): unknown;
      ensureDocMapMarkmap(...args: unknown[]): Promise<unknown>;
      insertDocMapNodeAsOutline(...args: unknown[]): unknown;
      makeDocMapFromPicture(...args: unknown[]): unknown;
      normalizeDocMapId(...args: unknown[]): string;
      openSavedDocMapFile(...args: unknown[]): unknown;
      parseDocMapMarkdown(...args: unknown[]): Record<string, unknown> | null;
      parseExportedDocMapMarkdown(...args: unknown[]): Record<string, unknown> | null;
      queueDocMapFitToView(...args: unknown[]): unknown;
      restoreDocMapFromMarkdown(...args: unknown[]): DocMap | null;
      [member: string]: unknown;
    };
    AISystem6Dictation: {
      dictationTargetProblem(...args: unknown[]): string;
      getEditableTextTarget(...args: unknown[]): HTMLElement | null;
      insertTextIntoInputTarget(...args: unknown[]): unknown;
      openDictationPad(...args: unknown[]): unknown;
      positionDictationFieldButton(...args: unknown[]): unknown;
      refreshDictationDestination(...args: unknown[]): unknown;
      rememberTextTarget(...args: unknown[]): unknown;
      scheduleDictationFieldButtonHide(...args: unknown[]): unknown;
      showDictationFieldButtonForTarget(...args: unknown[]): unknown;
    };
    AISystem6DictationPad: {
      render(): void;
      mount(): void;
      session(): unknown;
      cleanTranscript(...args: unknown[]): unknown;
      clearDictationTranscript(...args: unknown[]): unknown;
      dictationCleanOrCancel(...args: unknown[]): unknown;
      sendTranscript(...args: unknown[]): unknown;
      shapeDictationTranscript(...args: unknown[]): unknown;
      startDictation(...args: unknown[]): unknown;
      stopDictation(...args: unknown[]): unknown;
      updateDictationTranscriptButtons(...args: unknown[]): unknown;
    };
    AISystem6ExportImport: {
      arrayBufferToBase64(...args: unknown[]): string;
      countMarkdownWords(...args: unknown[]): number;
      downloadJsonFile(...args: unknown[]): unknown;
      formatInfoItemMarkdown(...args: unknown[]): string;
      getBrowserPdfJs(...args: unknown[]): Promise<{ getDocument(...args: unknown[]): { promise: Promise<{ numPages: number; getPage(...args: unknown[]): Promise<{ getTextContent(...args: unknown[]): Promise<{ items?: unknown[]; [field: string]: unknown }>; getViewport(...args: unknown[]): { width: number; height: number; [field: string]: unknown }; render(...args: unknown[]): { promise: Promise<unknown> }; cleanup?(): unknown; [member: string]: unknown }>; destroy(...args: unknown[]): Promise<unknown>; [field: string]: unknown }> }; [member: string]: unknown }>;
      getChatFileTitle(...args: unknown[]): string;
      getSelectedProjectCdItems(...args: unknown[]): unknown[];
      pdfJsDocumentOptions(...args: unknown[]): Record<string, unknown>;
      copySelectedProjectCdMarkdown(...args: unknown[]): unknown;
      downloadMarkdownAndBurnToProjectCd(...args: unknown[]): unknown;
      downloadSelectedProjectCdItem(...args: unknown[]): unknown;
      openProjectBackupPanel(...args: unknown[]): unknown;
      printSelectedProjectCdItem(...args: unknown[]): unknown;
      projectCdBurnIsAvailable(...args: unknown[]): boolean;
      shareSelectedProjectCdMarkdown(...args: unknown[]): unknown;
      syncProjectCdBurnActionVisibility(...args: unknown[]): unknown;
      [member: string]: unknown;
    };
    AISystem6DocumentsChat: {
      attachProjectFileToNextClioTalkRun(...args: unknown[]): unknown;
      beginClioTalkAttachmentPicker(...args: unknown[]): unknown;
      ensureCurrentConversationFile(...args: unknown[]): ChatFileRecord | null;
      getRecentChatFiles(...args: unknown[]): ChatFileRecord[];
      getSelectedDocumentItem(...args: unknown[]): DeskRecord | null;
      getSelectedDocumentItems(...args: unknown[]): DeskRecord[];
      openDocumentFolder(...args: unknown[]): unknown;
      persistActiveChatFile(...args: unknown[]): unknown;
    };
    AISystem6ProjectDisk: {
      displayFolderName(...args: unknown[]): string;
      loadActiveProjectReferences(...args: unknown[]): Promise<void>;
      preferredFolderName(...args: unknown[]): string;
      setProjectOutlineMarkdown(...args: unknown[]): Array<string | Record<string, unknown>>;
      [member: string]: unknown;
    };
    AISystem6WindowRegistry: {
      getWindowRecord(name: string): { extracted?: boolean; userApp?: boolean; app?: string; instanceModule?: string; [field: string]: unknown } | null;
      currentWindowName(name: unknown): string;
      lazyWindowRecord(name: string): { ensure?: () => unknown; attach?: () => void; appearanceAttach?: () => unknown } | null;
      registeredWindowAppId(name: unknown): string;
      registeredWindowWidth(name: unknown): number | null | undefined;
      isMobileOverlayWindow(name: unknown): boolean;
      isCenteredWindow(name: unknown): boolean;
      windowPreviewCapability(name: unknown): string;
      runWindowHook(name: unknown, phase: unknown, context?: unknown): void;
      sidebarWindowNames(): string[];
      names(): string[];
    };
    /** core/window-manager.js — the read face moved to a namespace (P4 pre-B). */
    AISystem6WindowManager: {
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
    AISystem6ImagePromptStudio?: {
      render?: () => void;
      prefill?: (opts?: Record<string, unknown>) => void;
      setStatusText?: (...args: unknown[]) => unknown;
      [member: string]: unknown;
    };
    AISystem6DiskPeek?: DiskPeekWindowApi;
    AISystem6TimeMachine?: {
      docMapSource?(...args: unknown[]): { text?: string; [field: string]: unknown } | null | undefined;
      docMapReadiness?(...args: unknown[]): { ready?: boolean; [field: string]: unknown } | null;
      [member: string]: DeskMethod;
    };
    AISystem6UserWindowRecords?: Map<string, import("../app/core/window-registry.ts").WindowRegistryRecord>;
    AISystem6LaunchIntentLoaded?: boolean;
    AISystem6Scripting?: Record<string, unknown>;
    AISystem6GuestTools?: {
      adoptRebuildPack?: (...args: unknown[]) => Promise<unknown>;
      rejectGuestReview?: (...args: unknown[]) => Promise<unknown>;
      commitGuestIntent?: (...args: unknown[]) => Promise<unknown>;
      rejectGuestIntent?: (...args: unknown[]) => Promise<unknown>;
      adoptGuestReview?: (receiptId: unknown, options?: { confirm?: boolean }) => Promise<unknown>;
      renderGuestIndicator?: (...args: unknown[]) => unknown;
      renderGuestReviews?: (...args: unknown[]) => unknown;
      [member: string]: unknown;
    };
    AISystem6ReviewDeskPanel?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6TeachText?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6ReviewDesk?: Record<string, DeskMethod>;
    AISystem6WritingDemo?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6ManuscriptRoundTripUI?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6OfficeNew: { open: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    AISystem6ClioImages?: {
      chips?: () => Array<Record<string, unknown>>;
      clear?: () => void;
      invalidateCredentials?: (reason?: string) => void;
      [member: string]: unknown;
    };
    AISystem6LiquidCoverLoaded?: boolean;
    AISystem6EditAssets?: { groupOf?: (...args: unknown[]) => Array<Record<string, unknown>>; [member: string]: (...args: unknown[]) => unknown };
    AISystem6EditEmbeds: { contentRev: (...args: unknown[]) => unknown; embedMarkdown: (...args: unknown[]) => string; parseEmbeds: (...args: unknown[]) => unknown[]; [member: string]: (...args: unknown[]) => unknown };
    AISystem6ImagePromptRuntime: {
      buildImagePromptMessages: (...args: unknown[]) => Array<{ role?: string; content?: unknown; [field: string]: unknown }>;
      parseImagePromptResult: (...args: unknown[]) => Record<string, unknown>;
      [member: string]: (...args: unknown[]) => unknown;
    };
    AISystem6CoverGlass?: Record<string, DeskMethod>;
    AISystem6WensiQuanyongLoaded?: boolean;
    AISystem6ClioPaintLoaded?: boolean;
    AISystem6ClioChartLoaded?: boolean;
    AISystem6ClioStageLoaded?: boolean;
    AISystem6SlideThemes?: {
      index: () => {
        modes: Array<{ id: string; zh: string; en: string; titleRule: string; titleRuleEn: string; affinity: unknown[]; [field: string]: unknown }>;
        [field: string]: unknown;
      };
      byId: (id: unknown) => { tokens?: Record<string, string>; [field: string]: unknown } | null;
      chooseSetup: (...args: unknown[]) => Promise<Record<string, unknown> | null>;
      cssFor: (...args: unknown[]) => string;
      defaultSpec: (...args: unknown[]) => Record<string, unknown>;
      fontFloor: (spec: unknown) => Record<string, unknown>;
      frontmatter: (...args: unknown[]) => string;
      layoutList: () => Array<Record<string, unknown>>;
      markdownContract: (...args: unknown[]) => Record<string, unknown>;
      pages: (...args: unknown[]) => Array<Record<string, unknown>>;
      restyle: (...args: unknown[]) => string;
      specLine: (...args: unknown[]) => string;
      storedSetup: (...args: unknown[]) => Record<string, unknown>;
      validate: (...args: unknown[]) => { errors: unknown[]; warnings: unknown[]; [field: string]: unknown };
      parseBlocks?: (...args: unknown[]) => unknown[];
      slideThemeCss?: (opts: { title?: unknown; markdown?: unknown; spec?: unknown }) => string;
      renderSlidePage?: (opts: { page: string; index: number; count: number; era: string; canvas?: string; header?: string; footer?: string; paginate?: boolean }) => string;
      CANVASES?: Record<string, unknown>;
      verifyBuiltInDeck?: () => Promise<unknown>;
      [member: string]: unknown;
    };
    AISystem6SlideThemesLoaded?: boolean;
    AISystem6ClioStageShow?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6EnsureClioworksClipboard?: (...args: unknown[]) => Promise<unknown>;
    AISystem6ClioworksClipboard?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6ClioStageAudit?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6ClioDiagramLoaded?: boolean;
    AISystem6AppBridgeHostLoaded?: boolean;
    AISystem6MicropolisCtyCodec?: Record<string, unknown>;
    AISystem6EnsureMicropolisCtyCodec?: (...args: unknown[]) => Promise<unknown>;
    AISystem6AppServices?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6EnsureAppServices?: (...args: unknown[]) => Promise<unknown>;
    AISystem6ProjectFilePicker?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6WritingFlowLoaded?: boolean;
    AISystem6ExplanationLens?: {
      normalizeExplanationLens?: (value?: Record<string, unknown>) => { enabled?: boolean; baselineKnowledge?: string; mustKeepTerms?: string[]; [field: string]: unknown };
      blankExplanationLens?: () => { enabled?: boolean; baselineKnowledge?: string; mustKeepTerms?: string[]; [field: string]: unknown };
      [member: string]: unknown;
    };
    AISystem6WindowTabs?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6TdiRail?: Record<string, unknown>;
    AISystem6TimeMachineLoaded?: boolean;
    AISystem6AgentToken?: string;
    AISystem6McpSurface: typeof import("../app/core/mcp-surface.ts");
    AISystem6ExtensionsLibrary: {
      fullMessage: (...args: unknown[]) => unknown;
      store: { canAdd: (...args: unknown[]) => { ok?: boolean; used?: unknown; limit?: unknown; [field: string]: unknown }; [member: string]: (...args: unknown[]) => unknown };
      [member: string]: unknown;
    };
    ClioCodeLoaded?: boolean;
    AISystem6ReviewComments: {
      append: (...args: unknown[]) => Array<Record<string, unknown>>;
      buildThreads: (...args: unknown[]) => Array<Record<string, unknown>>;
      countThreads: (...args: unknown[]) => { total: number; open: number; accepted: number; [field: string]: unknown };
      createComment: (...args: unknown[]) => Record<string, unknown>;
      createReply: (...args: unknown[]) => Record<string, unknown>;
      createStateReply: (...args: unknown[]) => Record<string, unknown>;
      filterThreads: (...args: unknown[]) => Array<Record<string, unknown>>;
      refreshTracks: (...args: unknown[]) => unknown;
      sanitize: (list: unknown[]) => Array<Record<string, unknown>>;
      tick: (...args: unknown[]) => Array<Record<string, unknown>>;
      [member: string]: (...args: unknown[]) => unknown;
    };
    markmap?: {
      Transformer?: new (...args: unknown[]) => {
        transform: (...args: unknown[]) => { root: Record<string, unknown>; [field: string]: unknown };
        [member: string]: (...args: unknown[]) => unknown;
      };
      Markmap?: {
        create: (...args: unknown[]) => {
          renderData: (origin?: unknown) => Promise<unknown>;
          [member: string]: (...args: unknown[]) => unknown;
        };
        [member: string]: unknown;
      };
      deriveOptions: (...args: unknown[]) => Record<string, unknown>;
      [member: string]: unknown;
    };
    AISystem6DocMapEmbeds?: Record<string, unknown>;
    AISystem6DocMapView?: Record<string, unknown>;
    ClioWorksQuireReview?: {
      revisions: (...args: unknown[]) => unknown[];
      [member: string]: (...args: unknown[]) => unknown;
    };
    AISystem6ClioWriteAgentDelivery?: {
      reportFor?: (...args: unknown[]) => { items: unknown[]; unattached: unknown[]; [field: string]: unknown } | null;
      aiTextRanges?: (...args: unknown[]) => unknown[];
      [member: string]: (...args: unknown[]) => unknown;
    };
    AISystem6ClioWriteReview?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6ClioWorks: { dispatchIntent: (...args: unknown[]) => unknown; openNativeDocument?: (...args: unknown[]) => Promise<{ ok?: boolean; [field: string]: unknown }>; [member: string]: (...args: unknown[]) => unknown };
    AISystem6EnsureClioWriteReviewModule?: (...args: unknown[]) => Promise<unknown>;
    renderWensiQuanyongLanguage?: (...args: unknown[]) => unknown;
    AISystem6ApplicationShell: { createWindow: (...args: unknown[]) => HTMLElement; [member: string]: (...args: unknown[]) => unknown };
    AISystem6Config: {
      contextBudgetConfig: {
        maxCuratedContextItems: number;
        maxReferenceChunks: number;
        maxContextChars: number;
        maxContextItemChars: number;
        maxAttachedContextChars: number;
        maxPipelineReferenceChunks: number;
        maxPipelineContextChars: number;
        contextCharsPerToken: number;
        reservedOutputTokens: number;
        reservedSafetyTokens: number;
        ragBudgetShare: number;
        [field: string]: number;
      };
      defaultWindowViewModes: Record<string, string>;
      docToolConfig: {
        docMapMinSelectionChars: number;
        docMapMinDocumentChars: number;
        clioChartMinSourceChars: number;
        clioStageMinSourceChars: number;
        dictionaryMaxSelectionChars: number;
        rebuildMinSourceChars: number;
        defaultOutlineSection: string;
        [field: string]: unknown;
      };
      flowConfig: { stepOrder: readonly string[]; [field: string]: unknown };
      getAppBuildInfo: () => { build?: string; version?: string; [field: string]: unknown };
      longTaskControlSelectors: readonly string[];
      memoryCardPairs: ReadonlyArray<Record<string, unknown>>;
      projectConfig: {
        defaultProjectName: string;
        displayNameRewrites: ReadonlyArray<{ pattern: RegExp | string; replacement: string }>;
        appAuthoredDefaultProjectNames: readonly string[];
        [field: string]: unknown;
      };
      storageConfig: {
        storageVersion: number;
        indexedDbName: string;
        indexedDbVersion: number;
        referenceStoreName: string;
        keyvalStoreName: string;
        projectsStoreName: string;
        scrapsStoreName: string;
        trashStoreName: string;
        chatFoldersStoreName: string;
        chatFilesStoreName: string;
        citiesStoreName: string;
        bonsaiCitiesStoreName: string;
        imageAttachmentsStoreName: string;
        transitPlansStoreName: string;
        [field: string]: unknown;
      };
      windowManagementConfig: {
        tileableWindowNames: readonly string[];
        resizableWindowNames: readonly string[];
        assistantSidecarWindowNames: readonly string[];
        [field: string]: unknown;
      };
      [field: string]: unknown;
    };
    AISystem6DemonstrationDiskItems?: () => DeskRecord[];
    AISystem6DeskDockLoaded?: boolean;
    AISystem6FinderColumns?: { sync: (...args: unknown[]) => unknown; frameHost: (...args: unknown[]) => HTMLElement | null | undefined; selectedItem: (...args: unknown[]) => DeskRecord | null; [member: string]: (...args: unknown[]) => unknown };
    AISystem6FinderListHeads?: Record<string, (...args: unknown[]) => unknown>;
    AISystem6GetMore: { openFromLink: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    AISystem6LiquidGlassOverlay?: { setEnabled: (enabled: boolean) => unknown; [member: string]: (...args: unknown[]) => unknown };
    AISystem6NextstepDock?: { sync: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    AISystem6NextstepShell: { sync: (...args: unknown[]) => unknown; syncMain: (...args: unknown[]) => unknown; wire: (...args: unknown[]) => unknown; restore: (...args: unknown[]) => unknown; frameTrack: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    AISystem6NextstepShellLoaded?: boolean;
    AISystem6ProjectBackupAssembler: { assembleProjectBackup: (opts: { projectId: string; source: { getProject: (id: string) => Promise<unknown>; getFolders: (id: string) => Promise<unknown[]>; getFiles: (id: string) => Promise<unknown[]>; getScraps: (id: string) => Promise<unknown[]>; getTrash: (id: string) => Promise<unknown[]>; getProjectCdItems: (id: string) => Promise<unknown[]>; getReferences: (id: string) => Promise<unknown[]>; getDocumentRevisions: (id: string) => Promise<unknown[]>; getDarkroomRecords: (id: string) => Promise<unknown[]>; getDarkroom?: (id: string) => Promise<unknown>; getImageAttachments?: (id: string) => Promise<unknown[]>; [member: string]: unknown } }) => Promise<Record<string, unknown> | null>; [member: string]: unknown };
    AISystem6RecoveryStorage: {
      counts?: (...args: unknown[]) => Record<string, unknown>;
      lostRecords?: (...args: unknown[]) => unknown[];
      takeArrival?: (...args: unknown[]) => Record<string, unknown> | null;
      recoveryStorageStatus?: () => Promise<{ readable: boolean; projectCount: number; [field: string]: unknown }>;
      listRecoverableProjects?: () => Promise<Array<{ id: string; name: string; updatedAt: string }>>;
      exportRecoveryProjectBackup?: (...args: unknown[]) => Promise<unknown>;
      [member: string]: unknown;
    };
    AISystem6TranslateWithin?: (...args: unknown[]) => unknown;
    AISystem6WindowFullscreenLoaded?: boolean;
    AISystem6WindowMinimizeLoaded?: boolean;

    AISystem6ListenBeats: {
      buildStoryboardRows: (body?: string, opts?: Record<string, unknown>) => Array<{ seconds: number; start: number; end: number; text: string; anchor?: string; [field: string]: unknown }>;
      estimateListenBeatSeconds: (text?: string, rate?: number) => number;
      findListenQuoteRange: (body?: string, quote?: string) => { start: number; end: number; [field: string]: unknown } | null;
      formatStoryboardDuration: (totalSeconds?: number) => string;
      [member: string]: unknown;
    };
    AISystem6StoryboardAscii?: { syncTeachTextCommandRows?: (...args: unknown[]) => unknown; [member: string]: unknown };
    AISystem6EndfieldGrounding?: {
      isSourceEnabled: () => boolean;
      setSourceEnabled: (enabled: boolean) => unknown;
      snapshot?: () => { grounding?: { sources: unknown[]; [field: string]: unknown } | null; [field: string]: unknown };
      toSideAskContext(query: unknown, results: unknown, options?: { lang?: string }): string;
      prepare(query: string, options?: { signal?: AbortSignal }): Promise<unknown>;
      [member: string]: unknown;
    };
    AISystem6EndfieldGroundingLoaded?: boolean;
    AISystem6ClioTalkAgent: {
      isActive(...args: unknown[]): boolean;
      placeholderKey(): string;
      activate: DeskMethod;
      restoredMode: DeskMethod;
      submit: DeskMethod;
      indicatorLabel?: DeskMethod;
      openPutBack?: DeskMethod;
      renderChooserFolders?: DeskMethod;
      work?: DeskMethod;
      /** the agent pane's pure helpers (windows/cliotalk), for the contracts and ClioTalk shell */
      model?: Record<string, DeskMethod>;
      [member: string]: DeskMethod | Record<string, DeskMethod> | undefined;
    };
    AISystem6FindChange?: {
      open?: (...args: unknown[]) => unknown;
      next?: (opts?: { announce?: boolean }) => unknown;
      changeCurrent?: (...args: unknown[]) => unknown;
      changeAll?: (...args: unknown[]) => unknown;
      [member: string]: unknown;
    };
    AISystem6WritingFocus?: { syncButtons?: (mode: string) => void; [member: string]: unknown };
    AISystem6UserApps?: { load?: () => Promise<unknown>; [member: string]: unknown };
    AISystem6UserAppsLoaded?: boolean;
    parseMarkdownDocument?: typeof import("../app/core/markdown.ts").parseMarkdownDocument;
    showBalloonHelp?: typeof import("../app/core/balloon-help.ts").showBalloonHelp;
    AISystem6ChooserBook: ChooserBookWindowApi;
    AISystem6ChooserBookLoaded?: boolean;
    AISystem6ScriptingLoaded?: boolean;
    AISystem6LaunchIntent?: {
      deskIntent?: (search?: string) => Record<string, unknown> | null;
      parse?: (search?: string) => {
        appearance?: string;
        tour?: string;
        open?: { command?: string; [field: string]: unknown } | null;
        launch?: { command?: string; [field: string]: unknown } | null;
        get?: unknown;
        data?: unknown;
        [field: string]: unknown;
      } | null;
      [member: string]: unknown;
    };
    /** data/ payloads (P1c batch 2: data records, tightened as consumers are typed). */
    AISystem6Data: { translations?: Record<string, Record<string, unknown>>; [field: string]: unknown };
    AISystem6DictionaryData: Record<string, unknown>;
    AISystem6StoryboardShots: {
      markup: {
        zh: { footageValues: readonly string[]; [field: string]: unknown };
        en: { footageValues: readonly string[]; [field: string]: unknown };
        [field: string]: unknown;
      };
      size: readonly Record<string, unknown>[];
      angle: readonly Record<string, unknown>[];
      move: readonly Record<string, unknown>[];
      [member: string]: unknown;
    };
    AISystem6SystemConceptsData: Record<string, unknown>;
    AISystem6WritingFlowHelpData: Record<string, unknown>;
    AISystem6DraftDeskPresetsLoaded: boolean;

  }
}

declare global {
  /** shared/model-task-runtime.js reads an optional generated JSON in Node. */
  function require(id: string): unknown;
  /** core/document-revisions.js (older non-strict gate) */
  function compareSelectedDocumentVersions(): Promise<void>;
  function openDocumentVersions(): Promise<void>;
  function cancelAllWindowPeeks(): void;
  function registerEditHistory(owner: string, api: (() => unknown) | { undo?: () => unknown; redo?: () => unknown; canUndo?: () => boolean; canRedo?: () => boolean; [member: string]: unknown }): void;
  function cleanText(text: string): string;
  var compactionRecordVersion1: (...args: unknown[]) => Record<string, unknown>;
  var legacyCompactionIsRebuildable: (record: { sourceMessages?: unknown } | null | undefined, conversation?: readonly unknown[]) => boolean;
  var workingSessionContextEpoch: (...args: unknown[]) => unknown;
  /** core/window-manager.js — the read face moved to a namespace (P4 pre-B). */
  var AISystem6WindowManager: {
    getWindow(name: string): HTMLElement | null;
    getWindowInstance(name: string, instance?: string): HTMLElement | null;
    isOpen(name: string): boolean;
    list(): HTMLElement[];
  };
  var AISystem6DeskUndo: {
    trashed: (...args: unknown[]) => unknown;
    silently: (...args: unknown[]) => unknown;
    together: (...args: unknown[]) => unknown;
    replaceText: (...args: unknown[]) => unknown;
    [member: string]: (...args: unknown[]) => unknown;
  };
  function createDocumentRevision(...args: unknown[]): unknown;
  function syncCloudModelControls(...args: unknown[]): unknown;
  function selectOnly(...args: unknown[]): unknown;
  /** Read behind a typeof guard in core/model-user-errors.js; no desk script declares it (P1c finding). */
  var activeConversationFile: { id?: string } | undefined;
  function cachedRevisions(...args: unknown[]): unknown[];
  function lcsLineDiff(...args: unknown[]): unknown[];
  function refreshDisabled(...args: unknown[]): unknown;
  function compareDocumentRevisions(...args: unknown[]): unknown;
  var AISystem6PasteMarkdown: Readonly<Pick<typeof import("../app/core/paste-markdown.ts"), "PASTE_DEFAULT_HEADING_FLOOR" | "pasteContinueListMarkers" | "pasteHeadingFloor" | "pasteHtmlToMarkdown" | "pasteIsBareUrl" | "pasteLineShift" | "pasteShiftHeadings" | "pasteShiftLineRanges" | "pasteShiftOffset">>;
  var AISystem6NativeBinaries: {
    register: (...args: unknown[]) => unknown;
    formatForName: (...args: unknown[]) => string;
    readDocumentBytes: (...args: unknown[]) => Promise<{ bytes: Uint8Array; [field: string]: unknown } | null>;
    createProjectDocument: (...args: unknown[]) => Promise<DeskRecord | null>;
    refreshLinkedReference: (...args: unknown[]) => Promise<unknown>;
    sweepDocuments: (...args: unknown[]) => Promise<unknown>;
    keepFloppyDocuments: (...args: unknown[]) => Promise<unknown[]>;
    recordFor?: (...args: unknown[]) => Record<string, unknown> | null;
    openNativeDocument?: (...args: unknown[]) => Promise<{ ok?: boolean; [field: string]: unknown }>;
    [member: string]: (...args: unknown[]) => unknown;
  };
  var message: unknown;
  function listDocumentRevisions(...args: unknown[]): unknown[];
  function loadScriptOnce(...args: unknown[]): Promise<unknown>;
  function reviewRecords(...args: unknown[]): unknown[];
  var refreshFinderContinuationIndicators: (...args: unknown[]) => unknown;
  var syncCloudCredentialUi: (...args: unknown[]) => unknown;
  var tiny: {
    api?: ((...args: unknown[]) => unknown) & { on: (...args: unknown[]) => unknown; call: (...args: unknown[]) => Promise<unknown>; [member: string]: unknown };
    dialog: {
      confirm: (...args: unknown[]) => Promise<boolean>;
      prompt: (...args: unknown[]) => Promise<string | null>;
      alert: (...args: unknown[]) => Promise<void>;
      [member: string]: (...args: unknown[]) => unknown;
    };
    [member: string]: unknown;
  };
  var applyCloudActiveState: (...args: unknown[]) => unknown;
  var refreshBureaucracyMemeLanguage: (...args: unknown[]) => unknown;
  function restoreSelectedDocumentVersion(): Promise<void>;
  /** data/evergreen-demo-corpus.js attaches through globalThis. */
  var AISystem6EvergreenDemoCorpus: { artifacts?: { article?: Record<string, unknown>; clippings?: Record<string, readonly { text?: string; [field: string]: unknown }[]>; teaserManuscript?: unknown; [field: string]: unknown }; followupQuestions?: Record<string, readonly string[]>; [field: string]: unknown };
  /** core/context-gist.js attaches through globalThis. */
  var AISystem6ContextGist: Record<string, (...args: unknown[]) => unknown>;
  /** core/docmap-source-policy.js attaches through globalThis. */
  var AISystem6DocMapSourcePolicy: Record<string, (...args: unknown[]) => unknown>;
  /** core/document-role-policy.js attaches through globalThis. */
  var AISystem6DocumentRolePolicy: Record<string, (...args: unknown[]) => unknown>;
  /** features/teachtext-writing.js attaches through globalThis. */
  var AISystem6TeachtextWriting: Record<string, (...args: unknown[]) => unknown>;
  /** data/menus.js: lazy applications register their menu set. */
  var AISystem6RegisterApplicationMenuSet: (appId: string, definitions?: unknown[]) => void;
  /**
   * The Outline window (stack plan P3): TypeScript, apps/desktop/app/windows/windows/outline/window.ts,
   * installed on window when app/windows/index.js loads (ahead of writing-flow.js). These are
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
   * The Section Drafts window (stack plan P3): TypeScript, apps/desktop/app/windows/windows/section-drafts/window.ts,
   * installed with the Outline window when app/windows/index.js loads.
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
  /**
   * The Question Sheet window (stack plan P3): TypeScript, apps/desktop/app/windows/windows/question-sheet/window.ts.
   * The photo commands are also Writing Flow stubs in config.js until the bundle loads.
   */
  function questionSheetCellText(markdown: string): string;
  function updateQuestionSheetCount(project?: ProjectRecord | null): void;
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
   * apps/desktop/app/windows/windows/rebuild-flow/window.ts. Its classic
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
  function splitRebuildFlowByRules(markdown?: unknown): Array<Record<string, unknown>>;
  function rebuildFlowManuscript(text?: unknown): string;
  function parseRebuildFlowDraft(
    markdown: unknown,
    sections: Array<Record<string, unknown>>,
    module: Record<string, unknown>,
  ): Record<string, unknown>;
  function buildRebuildFlowPack(snapshot?: Record<string, unknown> | null): Record<string, unknown>;
  function rebuildFlowCheckLines(): Array<[string, string]>;
  function rebuildFlowCanHandIn(): boolean;
  /** The window's own state (was the classic module's `rebuildFlow` object). */
  function rebuildFlowState(): Record<string, unknown>;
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
   * The TeachText window (stack plan P3): TypeScript, apps/desktop/app/windows/windows/teachtext/window.ts,
   * built into app/windows/teachtext.js, which the boot bundle runs right after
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
    state?: { [member: string]: unknown };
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
  function getTeachTextImageAttachments(): Array<Record<string, unknown>>;
  function getTeachTextImageAlbumProjectLabel(): string;
  function insertMarkdownAtTeachTextCursor(markdown: unknown): void;
  function getTeachTextVisionModelRequestName(): string;
  function teachTextImageReadGoesToCloud(): boolean;
  function confirmTeachTextImageCloudRead(name: unknown): Promise<boolean>;
  function analyzeTeachTextImageAttachment(attachment: Record<string, unknown>, mode?: string): Promise<void>;
  function renderTeachTextImageAttachments(): void;
  function addTeachTextImageAttachments(files: ArrayLike<File> | null | undefined): Promise<void>;
  function removeTeachTextImageAttachment(id: string): void;
  function countTeachTextSourceBlocks(body: unknown): number;
  function teachTextSourceStateLabel(body: unknown): string;
  function formatTeachTextExportTime(isoString: unknown): string;
  function markTeachTextExported(kind: string): void;
  function resetTeachTextExportState(): void;
  function refreshTeachTextDocumentState(): void;
  function extractTeachTextMarkdownTitle(markdown: unknown): string;
  function syncTeachTextNameDisplay(): void;
  function markTeachTextModified(): void;
  function syncTeachTextPreview(options?: { force?: boolean }): void;
  function teachTextParagraphBlocks(body: unknown): string[];
  function teachTextHasChartableMarkdownTable(markdown: unknown): boolean;
  function syncTeachTextChartAction(): void;
  /** The album pictures a piece of writing actually cites, in the order the text cites them. */
  function teachTextFiguresReferencedIn(markdown: string): Array<Record<string, unknown>>;
  function teachTextSplitActive(): boolean;
  function setTeachTextSplit(on: boolean): void;
  function toggleTeachTextPreview(): void;
  function getTeachTextMarkdown(options?: { originalImages?: boolean; bibliography?: boolean }): {
    markdown: string;
    rawMarkdown: string;
    name: string;
  };
  function copyTeachTextMarkdown(): void;
  function downloadTeachTextMarkdown(): void;
  function downloadTeachTextBilingualMarkdown(): Promise<void>;
  /**
   * The Documents window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/documents/window.ts, built into
   * app/windows/documents.js, run right after documents-chat.js. The
   * selection model, the records and the open/duplicate/rename/trash commands
   * stay classic.
   */
  function renderDocuments(): void;

  /**
   * The Chat File window (M4): TypeScript,
   * apps/desktop/app/windows/windows/chat-file/window.ts, built into
   * app/windows/chat-file.js, run right after the Documents window; it
   * installs these names at that point (openChatFileWindow is declared with
   * the restored globals). The records and the Open / Insert / Download /
   * Trash operations stay in features/documents-chat.js.
   */
  function paintChatFileTitle(text: string): void;
  function syncChatFileActionControls(): void;
  function runChatFileMoreAction(): void;
  function renderChatFileEmptyState(): void;
  function wireChatFileWindow(): void;

  /**
   * The Save Chat window (M4): TypeScript,
   * apps/desktop/app/windows/windows/save-chat/window.ts, built into
   * app/windows/save-chat.js, run right after the Chat File window; it
   * installs these names at that point (renderFolderSuggestions is declared
   * with the restored globals). The File name and Folder inputs stay classic.
   */
  function configureSaveDialog(mode: string): void;
  function openSaveChatDialog(): void;
  function openSaveTextDialog(options?: { asCopy?: boolean; revealInDocuments?: boolean }): void;
  function closeSaveChatDialog(): void;

  /**
   * The Project CD window (M4): TypeScript,
   * apps/desktop/app/windows/windows/project-cd/window.ts, built into
   * app/windows/project-cd.js, run right after the Import Utility window; it
   * installs this name at that point. The records and the burn, export and
   * print operations stay in features/export-import.js.
   */
  function renderProjectCd(): void;

  /**
   * The Text Disk window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/text-disk/window.ts, built into
   * app/windows/text-disk.js, run right after the one Preact runtime; it
   * installs these names at that point. The mounted disk, its diagnostics and
   * the eject / remove / add operations stay classic.
   */
  function renderMountedTextDisk(): void;
  function syncTextDiskActionControls(): void;
  function runTextDiskMoreAction(): void;

  /**
   * The Import Utility window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/import-utility/window.ts, built into
   * app/windows/import-utility.js, run right after features/export-import.js;
   * it installs these names at that point. The extraction pipeline, the backup
   * operations and the records stay classic.
   */
  function refreshImporterStatus(): Promise<void>;
  function syncImportEmptyChrome(isEmpty?: unknown): void;
  function paintImportEmptyNext(): void;
  function renderImportPreview(): void;
  function renderBackupPreview(
    bundle: Record<string, unknown> | null | undefined,
    fileName?: string,
    validation?: Record<string, unknown> | null,
  ): void;

  /**
   * The Page Setup window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/page-setup/window.ts, in the lazy islands
   * bundle; features/project-cd-print.js installs it when that lazy module
   * loads. The settings and the print pipeline stay classic.
   */
  function openPageSetup(): void;
  function restorePageSetupState(state?: Record<string, unknown>): void;
  function updatePageSetupFromControls(): void;

  /**
   * The Print Directory window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/print-directory/window.ts, in the lazy
   * islands bundle; features/print-directory.js installs it when that lazy
   * module loads. The records it reads stay classic.
   */
  function openPrintDirectoryPreview(): void;
  function downloadPrintedDirectoryMarkdown(): void;

  /**
   * The Find File window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/find-file/window.ts, in the lazy islands
   * bundle; features/desk-find.js installs it when that lazy module loads. The
   * shared results and selection stay classic.
   */
  function runFindFileSearch(): Promise<void>;
  function syncFindFileActions(): void;
  function getSelectedFindFileResult(): DeskRecord | null;
  function openSelectedFindFileResult(): void;
  function revealSelectedFindFileResult(): void;
  function wireDeskFind(): void;

  /**
   * The Searcher window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/find-path/window.ts, in the lazy islands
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
  function searchFindPath(query: string, start?: number): Promise<Array<Record<string, unknown>>>;
  function synthesizeFindPath(): Promise<void>;
  function translateFindPathResult(index: number): Promise<void>;
  function insertFindPathIntoTeachText(): void;
  function copySelectedFindPath(): void;
  function clipSelectedFindPath(): void;
  function putFindPathOnFileFloppy(): Promise<void>;

  /**
   * The File Info window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/file-info/window.ts, in the lazy islands
   * bundle; features/finder-objects.js installs it when that lazy module loads
   * (the desk's lazy stub in config.js forwards Get Info's command to it). The
   * records, the icon renderer and the label writer stay in the desk.
   */
  function openFileInfo(): void;
  function renderFinderLabelInfo(item: DeskRecord | null | undefined): void;

  /**
   * The About This Mac window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/about-this-mac/window.ts, in the lazy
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
   * apps/desktop/app/windows/windows/memory-cards/window.ts, in the lazy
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
   * apps/desktop/app/windows/windows/alarm-clock/window.ts, in the lazy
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
  function alarmClockElements(): Record<string, HTMLElement | null>;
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
  function restoreAlarmClockState(state?: Record<string, unknown> | null): void;
  function initializeAlarmClock(): void;

  /**
   * The static Finder windows (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/finder/window.ts, built into
   * app/windows/finder.js, run right after the one Preact runtime. Their
   * item data, the records and the desk-wide view commands stay classic.
   */
  function renderFinder(): void;
  function getSelectedStaticFinderItem(winName?: string): DeskRecord | null;
  function selectStaticFinderItem(winName: string, action: string): void;
  function syncStartupSelectedItemsLabel(): void;
  function getStartupSelectedApplicationItem(): DeskRecord | null;
  function guardFinderRows(grid: HTMLElement | null): void;
  function syncWritingDemoFinderToggles(): void;
  function navigateSystemFolderPath(path?: string): void;
  function navigateApplicationsFolderPath(path?: string): void;

  /**
   * The Control Panel window (stack plan M4): TypeScript,
   * apps/desktop/app/windows/windows/control-panel/window.ts, run as
   * app/windows/control-panel.js right after core/persistence-status.js; it
   * installs these names at that point.
   */
  function setControlTab(name?: string): void;
  function wireControlTabs(): void;
  function refreshControlPanelModels(): Promise<void | null>;
  function findLmStudioModels(options?: { automatic?: boolean }): Promise<void>;
  function loadSelectedLmStudioModel(): Promise<void>;
  function setupLocalLmStudioModel(): Promise<void>;
  /**
   * The Trash window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/trash/window.ts, built into
   * app/windows/trash.js, run right after features/scrapbook.js; it
   * installs these names at that point. The records and the restore / empty
   * operations stay classic.
   */
  function renderTrash(): void;
  function getSelectedTrashItem(): TrashRecord | null;
  function finishTrashPutAway(item: TrashRecord | null | undefined, restored: unknown): void;
  function putAwayTrashItem(item: TrashRecord | null | undefined): boolean;
  function putAwaySelectedTrashItem(): void;
  function syncTrashActionControls(): void;
  function runTrashMoreAction(): void;
  function wireTrashWindow(): void;

  /**
   * The Project Hard Disk window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/project-disk/window.ts, built into
   * app/windows/project-disk.js, which the boot bundle runs right after
   * features/project-disk.js; it installs these names at that point. The record
   * layers, the Finder vocabulary/engines and the other Finder-family windows
   * stay classic.
   */
  function renderProjectDisks(): void;
  function updateProjectRootSelectionView(): void;
  function selectProjectRootItem(itemId: string): void;
  function openProjectFinderParentFolder(): void;
  function openProjectRootItem(item?: DeskRecord | null): void;
  function syncProjectDiskMoreActions(): void;
  function runProjectDiskMoreAction(): void;
  function wireProjectDiskWindow(): void;
  function getSelectedProjectRootItem(): DeskRecord | null;
  function getProjectFinderItemMeta(item: DeskRecord | null | undefined): string;
  function getProjectFolderFinderItem(folder: DeskRecord | null | undefined): DeskRecord | null;
  function getProjectReferenceFinderItem(reference: DeskRecord | null | undefined): DeskRecord | null;
  function getProjectFolderPathLabel(folderId: string | null, projectId?: string): string;
  function getFinderItemPathLabel(item: DeskRecord | null | undefined): string;

  /**
   * The Scrapbook window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/scrapbook/window.ts, built into
   * app/windows/scrapbook.js, which the boot bundle runs right after
   * features/scrapbook.js; it installs these names at that point and registers
   * the window's commands. The record store, the shared selection, the transfer
   * formats, the clip flows and the AI calls stay classic.
   */
  function selectedScrapDisplayBody(scrap?: DeskRecord | null): string;
  function syncScrapSelection(visibleScraps: DeskRecord[]): void;
  function describeScrapbookAskScope(): { ready: boolean; object: string; range: string };
  function setScrapFilter(value: string): void;
  function canMoveScrapbookPage(direction: number): boolean;
  function moveScrapbookPage(direction: number): void;
  function showPreviousScrapbookPage(): void;
  function showNextScrapbookPage(): void;
  function renderScrapbookPager(visibleScraps: DeskRecord[], selectedScrap?: DeskRecord | null): void;
  function renderScraps(): void;
  function canOpenScrapSource(scrap?: DeskRecord | null): boolean;
  function renderScrapTags(scrap?: DeskRecord | null): void;
  function updateScrapTranslationControls(scrap?: DeskRecord | null): void;
  function renderScrapSourceInfo(scrap?: DeskRecord | null): void;
  function updateSelectedScrapMetadata(): void;
  function toggleScrapTranslationView(): void;
  function syncScrapMultiActionControls(): void;
  function renderScrapPictures(scrap?: DeskRecord | null): void;
  function renderScrapReadingProposal(): void;
  function mountScrapbookRuntime(): boolean;
  function wireScrapbookWindow(): void;
  function scrapbookCommandAvailability(action: string): { available: boolean; reason: string };

  /**
   * The Time Machine window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/time-machine/window.ts, part of the lazy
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
  function timeMachineChooseCalendarDate(date: string, dayData?: Record<string, unknown> | null): void;
  function timeMachineRenderMonthCalendar(): void;
  function timeMachineRenderArchiveCalendar(): void;
  function timeMachineLoadArchiveCalendar(year?: number): Promise<boolean>;
  function timeMachineShiftCalendarMonth(delta: number): void;
  function timeMachineSetDatePopover(open: boolean): void;
  function timeMachineUpdateWindowTitle(page?: Record<string, unknown> | null, archive?: Record<string, unknown> | null, targetDate?: string, live?: boolean): void;
  function timeMachineSetStatus(message: string, options?: { error?: boolean } | string): void;
  function renderTimeMachineProvenance(): void;
  function timeMachineSetLoading(active: boolean, message?: string): void;
  function activeTimeMachineTab(project?: ProjectRecord | null): (DeskRecord & { state: Record<string, unknown> }) | null;
  function getTimeMachineTabs(project?: ProjectRecord | null): Array<DeskRecord & { state: Record<string, unknown> }>;
  function createTimeMachineTab(options?: Record<string, unknown>): DeskRecord & { state: Record<string, unknown> };
  function captureActiveTimeMachineTabState(): void;
  function renderTimeMachineTabs(project?: ProjectRecord | null): void;
  function closeTimeMachineTab(tabId: unknown): boolean;
  function timeMachineApplyTabControls(tab?: Record<string, unknown> | null): void;
  function openTimeMachineTab(tabId: unknown): Promise<boolean>;
  function timeMachineHistoryState(): Record<string, unknown>;
  function timeMachinePushHistory(entry: Record<string, unknown>): void;
  function timeMachineUpdateNavigationButtons(): void;
  function timeMachineSetReaderActions(enabled: boolean): void;
  function timeMachineShowHome(): void;
  function timeMachineFrameRenderUrl(page: Record<string, unknown> | null | undefined): unknown;
  function timeMachineRenderReader(): void;
  function timeMachineReadOnlyMeta(state: Record<string, unknown> | null | undefined, page: Record<string, unknown> | null | undefined): string;
  function renderTimeMachineReadOnly(container: Element | null): boolean;
  function timeMachineSyncViewButtons(): void;
  function showTimeMachineWebView(): void;
  function showTimeMachineReaderView(): Promise<void>;
  function timeMachineApplyPage(page: Record<string, unknown> | null | undefined, archive?: Record<string, unknown> | null, restoreState?: Record<string, unknown> | null): Promise<void>;
  function prepareTimeMachineBlankLaunch(): unknown;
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
  function timeMachineMenuState(): Record<string, unknown>;
  function captureTimeMachineSession(): { projectId: string | null; activeTabId: string };
  function restoreTimeMachineSession(): unknown;
  function runTimeMachineMenuCommand(command: string): unknown;
  function timeMachineCommandAvailable(action: string): boolean;

  /**
   * The DocMap window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/doc-map/window.ts, part of the lazy
   * islands bundle; docmap.js installs it when the DocMap module loads (the
   * islands bundle is the first entry of that loader), so these names mean
   * "the tool is here". The map model, markmap/d3 renderer, print pipeline and
   * record mutations stay classic.
   */
  function syncDocMapLayoutControls(map?: Record<string, unknown> | null): void;
  function setCurrentDocMapLayout(layout: unknown): void;
  function syncDocMapHandoffActions(options?: { hasMap?: boolean }): void;
  function syncDocMapEmptyMarker(hasMap?: boolean): void;
  function renderDocMap(): void;
  function ensureDocMapNodeStrip(): HTMLElement | null;
  function renderDocMapNodeStrip(): void;
  function activeDocMapTab(): { id?: string; backing?: { type?: string; id?: string; [field: string]: unknown }; state?: { pending?: { retryable?: boolean }; [field: string]: unknown }; [field: string]: unknown } | null;
  function captureActiveDocMapTabState(): void;
  function renderDocMapTabs(): void;
  function openDocMapTab(tabId: unknown, options?: { ensureWindow?: boolean }): boolean;
  function openDocMapWindowWithTabs(): void;
  function closeDocMapTab(tabId: unknown): boolean;
  function beginPendingDocMap(source?: Record<string, unknown> | null, existingTabId?: string): string;
  function failPendingDocMap(tabId: string, source?: Record<string, unknown> | null, message?: string): void;
  function retryPendingDocMap(): unknown;
  function ensureDocMapDocumentTab(map: Record<string, unknown>, options?: { tabId?: string }): Record<string, unknown> | null;
  function showDocMapPictureReading(attachment?: Record<string, unknown> | null, reading?: string): void;
  function hideDocMapPictureReading(): void;
  function mapDocMapPictureReading(): Promise<void>;
  function discardDocMapPictureReading(): void;
  function wireDocMap(): void;

  /**
   * The Reader window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/reader/window.ts, built into
   * app/windows/reader.js, which the boot bundle runs right after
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
  function renderReaderUnavailableTab(tab?: Record<string, unknown> | null): void;
  function setReaderLoadingState(message: string): void;
  function activeReaderTab(): (DeskRecord & { id?: string; scrollTop?: number; type?: string; markdown?: string; state: Record<string, unknown>; backing: Record<string, unknown>; translations?: Record<string, unknown> }) | null;
  function getReaderTabs(project?: ProjectRecord | null): Array<DeskRecord & { id?: string; scrollTop?: number; type?: string; markdown?: string; state: Record<string, unknown>; backing: Record<string, unknown>; translations?: Record<string, unknown> }>;
  function renderReaderTabs(project?: ProjectRecord | null): void;
  function removeReaderTab(tabId: unknown): void;
  function captureActiveReaderTabState(): void;
  function openReaderDocument(readerDoc: Record<string, unknown>, options?: { status?: string }): Promise<void>;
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
  function readerDocumentTitle(page?: Record<string, unknown> | null): string;
  function readerDocumentSource(page?: Record<string, unknown> | null): string;
  function readerDocumentDisplaySource(page?: Record<string, unknown> | null): string;
  function getReaderSiteLabel(page?: Record<string, unknown> | null): string;
  function formatReaderTabSubtitle(tab?: Record<string, unknown> | null): string;
  function readerReadingLength(text?: string): { count: number; cjk: boolean; minutes: number };
  function extractReaderUrls(text: string): string[];

  /**
   * The Review Desk window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/review-desk/window.ts, built into
   * app/windows/review-desk.js, which the boot bundle runs right after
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
  function formatReviewVoiceStats(text?: string): string;
  function estimateBilibiliVoiceoverSeconds(text?: string): number;
  function setReviewDeskSourceRatio(ratio?: number): void;
  function startReviewDeskSplitterDrag(event: PointerEvent | MouseEvent | Event): void;
  function isReviewDeskLinkedToFinal(): boolean;
  function syncReviewDeskAvailability(): void;
  function syncReviewDeskFromTeachText(options?: { force?: boolean }): void;
  function appendReviewFeedbackToBody(markdown: string): void;
  function syncReviewDeskToTeachText(): boolean;
  function currentReviewDeskSectionIndex(sections?: ReadonlyArray<Record<string, unknown>>): number;
  function currentReviewDeskSectionBlock(body?: string): { text?: string; title?: string; offset?: number; [field: string]: unknown };
  function syncReviewDeskScrollFrom(element: HTMLTextAreaElement): void;
  function syncReviewDeskPreview(options?: { force?: boolean }): void;
  function toggleReviewDeskPreview(): void;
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
  function selectedStyleCheckSection(): { text: string; title: string; index: number; [field: string]: unknown } | null;
  function selectStyleCheckSection(index?: number): void;
  function showAdjacentStyleCheckSection(direction: number): void;
  function renderClaimCheckSections(): void;
  function selectedClaimCheckSection(): { text: string; title: string; index: number; [field: string]: unknown } | null;
  function selectClaimCheckSection(index?: number): void;
  function showAdjacentClaimCheckSection(direction: number): void;
  function revealReviewDeskSection(index?: number): void;
  function setClaimCheckWaiting(message: string): void;
  function renderClaimCheckDraft(markdown: string): void;
  function wireReviewDesk(): void;

  /**
   * The Dictionary window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/dictionary/window.ts, in the lazy islands
   * bundle; features/dictionary-help.js installs it when that lazy module loads
   * (its loader brings the islands bundle in first). The system dictionary data,
   * ensureSystemDictionaryData and the selected System Help group stay classic
   * in app.js, and the writer's own words stay project records.
   */
  function renderDictionaryResult(result?: Record<string, unknown> | null, message?: string): void;
  function renderDictionaryWords(): void;
  function renderSystemHelp(): void;
  function lookupDictionaryInput(event?: Event): void;
  function lookupSelectionTerm(context?: Record<string, unknown> | null): Promise<void>;
  function keepDictionaryWord(): void;
  function deleteDictionaryWord(): void;
  function openSystemHelpEntry(termOrId?: unknown): Promise<void>;

  /**
   * The Translation Pad (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/translation-pad/window.ts, in the lazy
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
    useHost(host?: Record<string, unknown> | null): Record<string, unknown>;
    host(): Record<string, unknown>;
    clear(): void;
    syncFromInputs(): void;
    canWriteToSource(): boolean;
    send(): void;
    resourceCount(): number;
  }
  function openTranslationPadFromSelection(context?: Record<string, unknown> | null): boolean;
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
   * apps/desktop/app/windows/windows/project-peek/window.ts, in the lazy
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
   * apps/desktop/app/windows/windows/disk-peek/window.ts, in the lazy islands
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

  /** The Chooser window (stack plan P3): apps/desktop/app/windows/windows/chooser/window.ts,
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

  /** The SideAsk pad (stack plan P3): apps/desktop/app/windows/windows/side-ask-pad/window.ts,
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
   * apps/desktop/app/windows/windows/note-pad/window.ts, built into the lazy
   * bundle app/windows/small-windows.js; its names exist only once that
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
  function appendToNotePad(text?: unknown): Promise<unknown>;
  function sendNotePadPage(dest?: string): void;
  function mountNotePadRuntime(): boolean;
  const notePadDestinations: readonly string[];

  /**
   * The Clipboard accessory (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/clipboard/window.ts, in the same lazy
   * bundle as Note Pad (app/windows/small-windows.js). It installs when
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
   * The Key Caps window (stack plan P3): apps/desktop/app/windows/windows/
   * key-caps/window.ts, in the lazy islands bundle; features/command-sheet.js
   * installs it when that lazy module loads (its loader brings the islands
   * bundle first). The installed API keeps the AISystem6CommandSheet name.
   */
  function insertCharacter(character: string): void;
  function getCharacterInsertTarget(): HTMLTextAreaElement | HTMLInputElement | null;

  /**
   * The Calculator accessory (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/calculator/window.ts, in the eager
   * bundle app/windows/desktop-accessories.js that appModulePaths runs right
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
   * apps/desktop/app/windows/windows/writing-bell/window.ts, in the eager
   * bundle app/windows/desktop-accessories.js. It installs at that point; the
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
  function restoreWritingBellState(state?: Record<string, unknown> | null): void;
  function mountWritingBellRuntime(): boolean;

  /**
   * The Puzzle accessory (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/puzzle/window.ts, in the eager bundle
   * app/windows/desktop-accessories.js. It installs at that point; the board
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
  function restorePuzzleState(state?: { tiles?: unknown; moves?: unknown } | null): void;
  function mountPuzzleRuntime(): boolean;


  /**
   * The Notification Center window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/notification-center/window.ts, in the
   * eager bundle app/windows/desktop-accessories.js.
   */
  function renderNotificationCenter(): void;

  /**
   * The System Status window: TypeScript,
   * apps/desktop/app/windows/windows/system-status/window.ts, a boot window run
   * right after core/persistence-status.js.
   */
  function renderSystemStatus(): void;
  function renderCloudStatePanel(): void;

  /**
   * The Finishing Receipt window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/finishing-receipt/window.ts, in the lazy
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
   * apps/desktop/app/windows/windows/context-panel/window.ts, in the eager
   * bundle app/windows/desktop-accessories.js. It installs at that point.
   */
  function renderContextPanel(): void;

  /**
   * The Control Strip (stack plan P3): the window is TypeScript,
   * apps/desktop/app/windows/windows/control-strip/window.ts, installed by the
   * lazy features/control-strip.js when its loader brings the islands bundle
   * in first. These are the names that module and the desk call; the source is
   * the truth for what each does.
   */
  function enable(): void;
  function disable(): void;
  function isEnabled(): boolean;
  function registerModule(descriptor?: unknown): boolean;
  function unregisterModule(id?: string): boolean;
  function listModules(): unknown[];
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

  /** app/windows/index.js (lazy, generated from packages/desk-islands): Preact islands a window paints into its own slots. */
  /** The four windows boot itself opens, built apart from the islands bundle (desk-boot-windows.js). */
  interface DeskBootWindows {
    installAboutWindow(): void;
    installPageSetupWindow(): void;
    installAlarmClockWindow(): void;
    installFinishingReceiptWindow(): void;
  }
  /** The island mounts, in desk-boot-windows.js (R1): Preact islands a window paints into its own slots. */
  interface DeskIslandMounts {
    paint(name: "diskPeekDocs", container: Element, props: { docs: ReadonlyArray<{ id: string; label: string }>; selected: string }): void;
    paint(name: "diskPeekFacts", container: Element, props: { rows: ReadonlyArray<readonly [string, string]> }): void;
    mount(name: string, container: Element, props: unknown): { update(props: unknown): void; destroy(): void };
    paint(name: "statusCell", container: Element, props: { text: string }): void;
    paint(name: "tdiTabs", container: Element, props: { rows: readonly unknown[]; host: Record<string, unknown> }): void;
    release(container: Element): void;
  }
  interface DeskIslands {
    /** Called by writing-flow.js when the writing route loads (stack plan P3). */
    installWritingRouteWindows(): void;
    /** Called by docmap.js when the lazy DocMap module loads (stack plan P3). */
    installDocMapWindow(): void;
    /** Called by time-machine.js when the lazy Time Machine module loads (stack plan P3). */
    installTimeMachineWindow(): void;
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
    /** Called by dictionary-help.js when the lazy Dictionary module loads (stack plan P3). */
    installDictionaryWindow(): void;
    /** Called by translation-pad.js when the lazy Translation Pad module loads (stack plan P3). */
    installTranslationPadWindow(): void;
    /** Called by theme-lab.js when the lazy Theme Lab module loads (stack plan P3). */
    installThemeLabWindow(): void;
    /** Called by soundscape.js when the lazy Soundscape module loads (stack plan P3). */
    installSoundscapeWindow(): void;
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
    /** Called by draft-desk.js when the lazy Quick Draft module loads: 文字亮室's frame and draw functions (stack plan M4). */
    installLightroomWindow(): void;
    installClioPaintModule(): void;
    /** Called by image-prompt-studio.js when the lazy Image Prompt Studio module loads (M4). */
    installImagePromptStudioModule(): void;
    installClioProjectWindowModule(): void;
    installLiquidCoverModule(): void;
    installWensiQuanyongModule(): void;
  }
  interface Window {
    AISystem6DeskBootWindows?: DeskBootWindows;
    AISystem6DeskIslandMounts?: DeskIslandMounts;
    /** Stickies' one-time migration, run once the desk is ready (boot.js). */
    AISystem6StickiesAfterBoot?: () => Promise<unknown>;
    /** Grows as the lazy applications' bundles load; see DeskApps. */
    AISystem6DeskApps?: Partial<DeskApps>;
    AISystem6DeskIslandsLoaded?: boolean;
    /** Set by app/windows/small-windows.js once the seven small windows have installed. */
    AISystem6DeskSmallWindowsLoaded?: boolean;
    /** core/persistence-status.js: the bell's and the puzzle's saved records, held until that bundle loads. */
    AISystem6SmallWindowsPending?: { writingBell?: Record<string, unknown> | null; puzzle?: Record<string, unknown> | null };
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
  function defaultAdjustmentLayers(): Array<Record<string, unknown>>;
  /** core/document-revisions.js */
  function revisionContentHash(body?: string): string;
}

// P1c: window globals provided by the files named.
declare global {
  interface Window {
    /** app/content/shared-disks/<route>.js (generated): marks one shared disk as loaded. */
    [sharedDiskLoaded: `AISystem6SharedProjectDisk:${string}`]: boolean | undefined;
    /** app/features/about-this-mac.js */
    AISystem6AboutThisMacLoaded?: boolean;
    /** app/core/persistence-adopt-bases.js */
    AISystem6AdoptImportedDeskBasesLoaded?: boolean;
    /** app/core/build-freshness.js */
    AISystem6BuildFreshness?: Record<string, (...args: unknown[]) => unknown>;
    /** app/features/control-strip-modules.js */
    AISystem6ControlStripModulesLoaded?: boolean;
    /** app/features/liquid-cover-cutout.js */
    AISystem6CoverCutoutLoaded?: boolean;
    /** app/features/docmap-instances.js */
    AISystem6DocMapInstances?: Record<string, (...args: unknown[]) => unknown>;
    /** app/features/docmap-instances.js */
    AISystem6DocMapInstancesLoaded?: boolean;
    /** app/core/embed-in-browser.js */
    AISystem6EmbedInBrowserLoaded?: boolean;
    /** app/core/finder-menus.js */
    AISystem6FinderMenusLoaded?: boolean;
    /** app/core/window-fullscreen-space.js */
    AISystem6FullscreenSpaceLoaded?: boolean;
    /** app/core/input-guard.js */
    AISystem6InputGuard?: Record<string, (...args: unknown[]) => unknown>;
    /** app/features/mingming-lens.js */
    AISystem6MingmingLensLoaded?: boolean;
    /** app/features/project-peek.js */
    AISystem6ProjectPeekLoaded?: boolean;
    /** app/features/quick-draft-handoff.js */
    AISystem6QuickDraftLoaded?: boolean;
    /** app/features/reader-instances.js */
    AISystem6ReaderInstances?: Record<string, (...args: unknown[]) => unknown>;
    /** app/features/reader-instances.js */
    AISystem6ReaderInstancesLoaded?: boolean;
    /** app/features/time-machine-instances.js */
    AISystem6TimeMachineInstances?: { build: (kind?: string, instanceId?: string) => Promise<HTMLElement | null> };
    /** app/features/time-machine-instances.js */
    AISystem6TimeMachineInstancesLoaded?: boolean;
    /** app/features/video-transcript.js */
    AISystem6VideoTranscriptLoaded?: boolean;
    /** app/core/web-app-shell.js */
    AISystem6WebAppShell?: Record<string, (...args: unknown[]) => unknown>;
    /** app/core/web-app-shell.js */
    AISystem6WebAppShellLoaded?: boolean;
    /** app/features/window-tabs.js */
    AISystem6WinTabs?: boolean;
    /** app/core/window-preview.js */
    AISystem6WindowPreviewLoaded?: boolean;
    /** app/dev/data-switch.js */
    DataSw?: boolean;
    /** app/core/streaming-markdown.js */
    StreamMarkdownParser?: {
      getMarkdown?: (...args: unknown[]) => string;
      parseMarkdownToStructure?: (...args: unknown[]) => unknown[];
      [member: string]: unknown;
    };
    /** app/features/about-this-mac.js */
    renderAboutThisMacLanguage?: (...args: unknown[]) => unknown;
    /** app/features/built-in-model-door.js */
    AISystem6BuiltInModelDoorLoaded?: boolean;
    /** app/features/ios-app-switches.js */
    AISystem6IosAppSwitchesLoaded?: boolean;
    /** app/core/dock-minimize-fx.js */
    AISystem6DockMinimizeFxLoaded?: boolean;
    /** app/core/window-fullscreen.js */
    AISystem6FullscreenSpace?: { exited: (...args: unknown[]) => unknown; entered: (...args: unknown[]) => unknown; [member: string]: (...args: unknown[]) => unknown };
    /** app/features/micropolis-cty-codec.js */
    AISystem6MicropolisCtyCodecLoaded?: boolean;
    /** app/content/shared-project-disks-index.js */
    AISystem6SharedProjectDisksIndexLoaded?: boolean;
    /** app/core/window-pin-controls.js */
    AISystem6WindowPinControlsLoaded?: boolean;
    /** app/features/clio-chart-context.js */
    ClioWorksChart?: {
      create: (win: Window) => {
        adapter: {
          frame: {
            draftTable: (...args: unknown[]) => {
              labelColumn?: { text?: string; [field: string]: unknown };
              columns: Array<{ text?: string; [field: string]: unknown }>;
              rows: Array<{ label: string; cells: Array<{ text: string; [field: string]: unknown }>; [field: string]: unknown }>;
              [field: string]: unknown;
            } | null;
            edit: (...args: unknown[]) => unknown;
            adopt: (...args: unknown[]) => Promise<{ status?: string; code?: string; [field: string]: unknown }>;
            snapshot: () => { state?: string; [field: string]: unknown } | null;
            [field: string]: unknown;
          };
          getContext: (...args: unknown[]) => Record<string, unknown>;
          execute: (...args: unknown[]) => Promise<Record<string, unknown>>;
          [member: string]: unknown;
        };
        dispose: () => void;
        [field: string]: unknown;
      };
      [member: string]: (...args: unknown[]) => unknown;
    };
    /** app/features/clio-chart-context.js */
    ClioWorksComponents: {
      button: (...args: unknown[]) => HTMLButtonElement;
      [member: string]: (...args: unknown[]) => HTMLElement;
    };
    /** app/features/clio-chart-context.js */
    ClioWorksContextStrip?: {
      attachContextStrip: (...args: unknown[]) => { dispose: () => void; [member: string]: (...args: unknown[]) => unknown };
      [member: string]: (...args: unknown[]) => unknown;
    };
    /** app/features/clio-chart-context.js */
    ClioWorksDOM: {
      h(tag: "input" | "select" | "textarea", props?: Record<string, unknown>, ...children: unknown[]): HTMLInputElement;
      h(tag: string, props?: Record<string, unknown>, ...children: unknown[]): HTMLElement;
      [member: string]: (...args: unknown[]) => unknown;
    };
    /** app/features/clio-chart-context.js */
    ClioWorksUIModel: {
      setLabels?: (labels: Record<string, unknown>) => void;
      commandState: (...args: unknown[]) => Record<string, unknown>;
      [member: string]: ((...args: unknown[]) => unknown) | undefined;
    };
    /** app/features/file-import-extractors.js */
    paddlejs?: { ocr?: { init: (...args: unknown[]) => Promise<unknown>; recognize: (...args: unknown[]) => Promise<unknown>; [member: string]: unknown }; [member: string]: unknown };
    /** app/content/shared-project-disks-index.js */
    renderDemoDisksPanel?: (...args: unknown[]) => unknown;
    /** app/core/public-access.js */
    turnstile?: { render?: (...args: unknown[]) => unknown; reset?: (...args: unknown[]) => unknown; remove?: (...args: unknown[]) => unknown; getResponse?: (...args: unknown[]) => unknown; [member: string]: unknown };
    /** app/core/device-model-client.js */
    AISystem6DeviceModel?: {
      provider?: string;
      status?: (...args: unknown[]) => Promise<Record<string, unknown>>;
      activateBuiltInLocal?: (...args: unknown[]) => unknown;
      deactivateBuiltInLocal?: (...args: unknown[]) => unknown;
      [member: string]: unknown;
    };
    /** app/core/device-model-client.js */
    AISystem6DeviceModelLoaded?: boolean;
    /** app/features/find-change.js */
    AISystem6FindChangeLoaded?: boolean;
    /** app/core/finder-desk.js */
    AISystem6FinderDeskLoaded?: boolean;
    /** app/core/nextstep-shell.js */
    AISystem6NextstepWritingFlowLoaded?: boolean;
    /** app/features/translation-pad.js (installs the window from the islands bundle) */
    AISystem6TranslationPad?: AISystem6TranslationPadApi;
    /** app/core/windowshade-entry.js */
    AISystem6WindowShadeLoaded?: boolean;
    /** app/core/derived-index-queue.js */
    AISystem6DerivedIndexRuntime: {
      buildDerivedProduct: (...args: unknown[]) => Record<string, unknown>;
      claimNextDerivedJob: (...args: unknown[]) => {
        state: ReturnType<Window["AISystem6DerivedIndexRuntime"]["createDerivedIndexState"]>;
        job?: DeskRecord & { sourceKey: string; kind?: string };
        [field: string]: unknown;
      };
      completeDerivedJob: (...args: unknown[]) => ReturnType<Window["AISystem6DerivedIndexRuntime"]["createDerivedIndexState"]>;
      createDerivedIndexState: (...args: unknown[]) => {
        jobs: Array<{ status?: string; [field: string]: unknown }>;
        sources: Record<string, DeskRecord & {
          products?: {
            chunks?: DeskRecord & { data: Array<Record<string, unknown>>; status?: string; stale?: boolean };
            embeddings?: DeskRecord & { data: Array<Record<string, unknown>>; status?: string; stale?: boolean };
            [field: string]: DeskRecord | undefined;
          };
          sourceHash?: string;
          projectId?: string;
          sourceId?: string;
          sourceKind?: string;
          sourceVersion?: unknown;
        }>;
        products: Record<string, DeskRecord>;
        [field: string]: unknown;
      };
      failDerivedJob: (...args: unknown[]) => ReturnType<Window["AISystem6DerivedIndexRuntime"]["createDerivedIndexState"]>;
      nextClaimableDerivedJobKind: (...args: unknown[]) => string | null;
      sourceHash: (...args: unknown[]) => string;
      sourceKey: (...args: unknown[]) => string;
      synchronizeDerivedSources: (...args: unknown[]) => {
        state: ReturnType<Window["AISystem6DerivedIndexRuntime"]["createDerivedIndexState"]>;
        changedSourceKeys: string[];
        removedSourceKeys: string[];
        [field: string]: unknown;
      };
      [member: string]: (...args: unknown[]) => unknown;
    };
    /** app/features/extensions-window.js */
    AISystem6ExtensionsLoaded?: boolean;
    /** app/features/findpath.js */
    AISystem6FindPathLoaded?: boolean;
    /** app/features/clio-stage-show.js */
    getScreenDetails?: (...args: unknown[]) => Promise<Record<string, unknown>>;
    /** app/features/extensions-window.js */
    renderExtensions?: (...args: unknown[]) => unknown;
    /** app/features/clio-chart-comments.js */
    AISystem6ClioChartComments?: Record<string, (...args: unknown[]) => unknown>;
    /** app/features/sideask-pad.js */
    AISystem6SideAskPadLoaded?: boolean;
    /** app/features/clio-chart-comments.js */
    AISystem6Windoid?: Record<string, (...args: unknown[]) => unknown>;
  }
}

declare global {
  /**
   * The Stickies window (stack plan P3): TypeScript,
   * apps/desktop/app/windows/windows/stickies/window.ts, in the lazy islands
   * bundle; features/stickies.js installs it when that module loads (template
   * §2). The sticky records, stickiesMigrated, the three old piles the
   * migration reads and the shared desk actions stay classic. These are the
   * names the classic desk calls the window by; the source is the truth for
   * what each does.
   */
  function normalizeSticky(raw?: unknown): Record<string, unknown> | null;
  function stickiesFromLegacy(args?: { pages?: unknown[]; todos?: unknown[]; held?: unknown[]; now?: string }): Array<Record<string, unknown>>;
  function mergeLegacyStickies(existing?: Array<Record<string, unknown>>, legacy?: Array<Record<string, unknown>>): Array<Record<string, unknown>>;
  function migrateLegacyStickies(): number;
  function stickyIsStale(sticky?: Record<string, unknown>, now?: number): boolean;
  function stickiesInView(view?: string, list?: Array<Record<string, unknown>>, now?: number): Array<Record<string, unknown>>;
  function touchSticky(sticky?: Record<string, unknown>): void;
  function findSticky(id?: unknown): Record<string, unknown> | null;
  function clarifySticky(sticky?: Record<string, unknown> | null, kind?: unknown): boolean;
  function clampStickyPosition(
    x?: number,
    y?: number,
    size?: { width: number; height: number },
    viewport?: { width: number; height: number; top: number },
  ): { x: number; y: number };
  function buildStickiesWindow(): HTMLElement | null;
  function stickiesFields(): Record<string, HTMLElement | null> | null;
  function stickyTitle(sticky?: Record<string, unknown> | null): string;
  function selectedSticky(): Record<string, unknown> | null;
  function stickyMeta(sticky?: Record<string, unknown>, now?: number): string;
  function renderStickiesContext(sticky?: Record<string, unknown> | null): void;
  function renderStickies(): void;
  function setStickiesView(view?: unknown): void;
  function selectSticky(id?: unknown): void;
  function addStickyFromInput(): void;
  function addSticky(options?: { text?: string; kind?: string; inbox?: boolean }): Record<string, unknown>;
  function clarifySelectedSticky(kind?: unknown): void;
  function toggleStickyDone(sticky?: Record<string, unknown> | null, done?: boolean): void;
  function deleteSelectedSticky(): void;
  function undoStickyDelete(): boolean;
  function setStickyColour(sticky?: Record<string, unknown> | null, colour?: unknown): void;
  function stickiesFloat(): boolean;
  function pinSticky(sticky?: Record<string, unknown> | null): void;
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

  function openClioChart(source?: Record<string, unknown> | null): boolean | Promise<boolean>;
  function serializeClioChartTable(table?: Record<string, unknown> | null): string;
  function parseClioChartTable(text?: string, offset?: number): Record<string, unknown> | null;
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

  function parseClioStageMarpDocument(markdown?: unknown): Record<string, unknown> | null;
  function splitClioStageSlides(lines?: unknown[]): unknown[][];
  function extractClioStageSlideMeta(slideMarkdown?: string): Record<string, unknown>;
  function clioStageRenderableSlideMarkdown(slideMarkdown?: string): string;
  function clioStageSlideNotes(index: number): string;
  function clioStageSelectBlock(frame: HTMLElement | null, index: number): void;
  function clioStageSetPlacement(placement: unknown): boolean;
  function refitClioStage(): void;
  function showClioStageSlide(index: number): void;
  function clioStageApplyMarkdown(next: string, options?: Record<string, unknown>): boolean;
  function clioStageDocMapSource(): Record<string, unknown> | null;
  function clioStageModel(): Record<string, unknown>;
  function clioStageNewHistory(): Record<string, unknown>;
  function clioStageRestyleEra(eraId: string): Promise<unknown>;
  function clioStageScalePage(host: HTMLElement | null): void;
  function confirmDiscardClioStageDraft(): Promise<boolean>;
}

declare global {
  // --- The Cover Glass window (stack plan P3) --------------------------------
  // windows/liquid-cover is TypeScript; features/liquid-cover.js installs it and
  // publishes installLiquidCoverWindow, which the window registry calls to mount
  // the window for appearance verification.
  function installLiquidCoverWindow(): void;
}
