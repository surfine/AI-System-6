// The classic desk, as TypeScript sees it: every global a TypeScript window
// calls or reads, declared once, with its type. Nothing else in src/ may name
// a classic global without a line here, so this file is the whole seam
// between the two worlds and shrinks as more of the desk moves over.
//
// These are real globals at run time. Function declarations in the
// concatenated classic scripts are properties of window; the DOM handles are
// top-level `const`s in app.js (apps/desktop/app/core/dom-handles.js), which
// every classic script, and this bundle, sees by bare name. The bundle is
// loaded after the boot bundle, so all of them exist by the time any of this
// runs; nothing here is read at module load.
//
// Shared record shapes (ProjectRecord, OutlineNode, OutlineTree, ...) come
// from apps/desktop/types/desk-records.d.ts, the same file the desk's own
// checkJs reads (tsconfig.json includes it), so the two sides cannot drift.

export {};

declare global {
  // Read as globals by the windows; the desk's own ambient declarations of
  // these (core/state-stores.d.ts) are shadowed by core/state-stores.ts.

  // --- Project and status (core) -----------------------------------------

  function markdownOutlineTree(markdown: string): OutlineTree;
  function markdownOutlineHeading(node: OutlineNode): string;
  function markdownOutlineNodesFromPaste(text: string): OutlineNode[];
  function outlineTreeMoveTo(tree: OutlineTree, id: string, parentId: string, index: number): boolean;

  // --- Writing Flow (features/writing-flow.js) ---------------------------

  // --- The Question Sheet's grammar and photos (core/question-sheet.js) ---
  /** Image attachment records (core/image-attachments.js), loosely typed there. */

  // --- Image attachments (core/image-attachments.js) -----------------------

  // --- Shared text helpers (core/strings.js, core/markdown.js) ------------

  // --- Project records (features/project-disk.js) -------------------------

  // --- Desk state and chrome (app.js) ---------------------------------------
  /** The desk's current draft: read and set by the working session, the demo, ClioTalk and retrieval too. */

  // --- The TeachText window's seam (stack plan P3) ---------------------------
  // What the TeachText window (windows/teachtext) calls or reads in the classic
  // desk. Its eager bundle runs inside the boot bundle; every one of these is
  // read inside a function, never at load.

  // Desk state (app.js, core/workspace-profile.js, core/window-manager.js):
  // the `let`s a dozen modules read and set, written here by bare name.

  /** Resolves to the button the writer chose: "yes", "no" or "cancel". */

  // Document tabs and the tab rail (features/project-disk.js).

  // Document roles and files (core/document-role-policy.js, features/documents-chat.js).
  function documentRoleAllows(app: string, role: unknown, action: string): boolean;

  // Saving, conflicts, history and long tasks (core/persistence-status.js, core/document-revisions.js).

  // The page and its preview (core/markdown*.js).
  /** True when the editor followed the reader's place back to the caret. */

  // Image album (core/image-attachments.js; the shared Markdown helpers stay in
  // features/teachtext-accessories.js).

  // The writing route and Review Desk (features/writing-flow.js, core/actions.js);
  // the Question Sheet's title cell is that TypeScript window's, installed with the route.

  interface Window {
    AISystem6DraftDesk: {
      workspaceSnapshot(
        record?: QuickDraftRecord | Record<string, unknown> | null,
      ): Omit<QuickDraftWorkspace, "setup" | "versions"> & { setup?: QuickDraftSetup; versions?: QuickDraftVersion[] };
      open(options?: QuickDraftOpenOptions): Promise<void>;
      activeProjectQuickDraft(options?: { create?: boolean }): QuickDraftProjectSlot | null;
      createQuickDraftAsyncTask(options?: {
        create?: boolean;
        projectId?: string;
        [key: string]: unknown;
      }): QuickDraftAsyncTask | null;
      darkroomOf(record?: QuickDraftRecord | null, projectId?: string): QuickDraftDarkroomRecord;
      lightroomBodyText(): string;
      renderQuickDraft(record?: QuickDraftRecord): void;
      commitQuickDraft(
        patch?: QuickDraftWorkspacePatch,
        options?: QuickDraftCommitOptions,
      ): Promise<{ ok: boolean; record?: QuickDraftRecord; reason?: string; error?: string | Error }>;
      flushPendingQuickDraftCommit(): Promise<boolean>;
      lightroomSubjectDocumentId(): string;
      lightroomWriteDecision(): QuickDraftWriteDecision;
      captureWorkingSession(): unknown;
      restoreWorkingSession(state?: unknown): void;
    };
    webkitSpeechRecognition?: new () => DeskSpeechRecognition;
    SpeechRecognition?: new () => DeskSpeechRecognition;
    AISystem6QuickDraftIntake?: Record<string, unknown>;
    AISystem6QuickDraftHandoff?: {
      commitQuickDraftProjectDocument?(options?: Record<string, unknown>): Promise<unknown>;
      saveQuickDraftAsProjectDocument?(): Promise<unknown>;
      sendQuickDraftToReviewDesk?(): Promise<unknown>;
      switchToMultiFinder?(): Promise<unknown>;
      transferQuickDraftToTeachText?(): Promise<unknown>;
    };
    AISystem6QuickDraftEditor?: Record<string, unknown>;
    AISystem6QuickDraftAI?: {
      askClioTalk?(): Promise<unknown>;
      applyQuickDraftEli5Rewrite?(): Promise<unknown>;
      cancelQuickDraftEli5Rewrite?(): Promise<unknown>;
      collectVentOutline?(): Promise<unknown>;
      requestEli5Review?(): Promise<unknown>;
      requestEli5Rewrite?(): Promise<unknown>;
      requestMingmingQuickDraft?(): Promise<unknown>;
      requestQuickDraft?(stage?: string, options?: QuickDraftRequestOptions): Promise<unknown>;
      runClioTalkAction?(kind?: string, options?: QuickDraftRequestOptions): Promise<unknown>;
      runNextAction?(kind?: string): unknown;
      startWritingNow?(): unknown;
    };
    AISystem6ModelUserErrors?: {
      clearRetryable(owner: string): void;
      failure(
        error: unknown,
        context?: Record<string, unknown>,
      ): {
        messageKey: string;
        actionKey: string;
        actionId?: string;
        message?: string;
        retryable?: boolean;
        [key: string]: unknown;
      } | null;
      notify(error: unknown, context?: Record<string, unknown>): void;
      registerRetryable(options: { owner: string; [key: string]: unknown }): void;
      [member: string]: unknown;
    };
    AISystem6DraftDeskPresets?: {
      forScenario?(scenario?: string): Record<string, unknown> | null;
      commandLabel(preset: unknown, command: string, language?: string): string;
      // app/data/draft-desk-presets.js takes the preset, the text and the
      // excerpt as three arguments; the old declaration's options bag was a
      // guess, and the window that followed it stopped matching any detector.
      inferStrategySignals(
        preset?: unknown,
        text?: string,
        excerpt?: string,
      ): { editorial: string[]; materialLedger: string[]; adoptionRows: string[][] };
      lensNote(preset: unknown, scenario?: string, language?: string): string;
      [member: string]: unknown;
    };
    AISystem6QuickDraftListen?: QuickDraftListenApi;
    AISystem6AgentRoles?: {
      enabledTargets(): Array<{ id: string; [field: string]: unknown }>;
      [member: string]: unknown;
    };
    AISystem6AgentProjection?: object;
    AISystem6AgentCloud?: object;
    AISystem6WensiQuanyongPhotoDrop?: (files: FileList | File[]) => unknown;
    AISystem6MenuInternals: {
      renderAppMenuBar(appId?: string, options?: Record<string, unknown>): void;
      menu(id: string, labelKey: string, items: unknown[], extra?: Record<string, unknown>): unknown;
      submenu(labelKey: string, items: unknown[], extra?: Record<string, unknown>): unknown;
      windowMenu(): unknown;
      menuSetForApp(appId?: string): Array<{
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
        menuCondition?: string;
        [field: string]: unknown;
      }>;
      renderApplicationMenuItem(...args: unknown[]): Node;
      [member: string]: unknown;
    };
    /** windows/wensi-quanyong: the window's API, installed by features/wensi-quanyong.js. */
    AISystem6WensiQuanyong?: Record<string, unknown>;
    AISystem6CoverModel?: object;
    AISystem6LiquidCoverSDF?: object;
    AISystem6CoverCutout?: {
      status(): Promise<{ available?: boolean; missing?: string[] | undefined; [field: string]: unknown }>;
      cutout(image: unknown, options?: Record<string, unknown>): Promise<HTMLCanvasElement | null>;
      importFiles(
        files: FileList | File[],
      ): Promise<{ ok?: boolean; files?: unknown[]; missing?: string[] | undefined; [field: string]: unknown }>;
      [member: string]: unknown;
    };
    /** windows/liquid-cover: the window's API, installed by features/liquid-cover.js. */
    AISystem6LiquidCover?: Record<string, DeskMethod>;
    AISystem6EditLayers?: object;
    AISystem6EditSnap?: {
      createSnapper(options?: {
        rects?: Array<{ id?: string; x: number; y: number; w: number; h: number }>;
        frame?: { x?: number; y?: number; w: number; h: number };
        threshold?: number;
        maxTargets?: number;
      }): { snap(moving: { x: number; y: number; w: number; h: number }, options?: { disabled?: boolean }): unknown };
      boundsOf(rects: Array<{ id?: string; x: number; y: number; w: number; h: number }>): {
        x: number;
        y: number;
        w: number;
        h: number;
      };
      alignRects(
        rects: Array<{ id?: string; x: number; y: number; w: number; h: number }>,
        mode: string,
        keyId?: string,
      ): Array<{ id?: string; x: number; y: number }>;
      distributeRects(
        rects: Array<{ id?: string; x: number; y: number; w: number; h: number }>,
        axis: string,
        mode?: string,
      ): Array<{ id?: string; x: number; y: number } | undefined>;
    };
    /** core/edit-history.js: the one history implementation, loaded with the module. */
    AISystem6EditHistory: {
      createEditHistory<T = unknown, C = never>(options: {
        read?: () => T;
        write?: (value: T, meta: { kind: string; label: string }) => unknown;
        equals?: (a: T, b: T) => boolean;
        weigh?: (value: T) => number;
        limit?: number;
        budget?: number;
        readSelection?: () => unknown;
        writeSelection?: (selection: unknown) => void;
        onChange?: (change: C) => void;
        [member: string]: unknown;
      }): {
        record(label?: string, snapshot?: T, options?: { group?: string; selection?: unknown }): boolean;
        undo(): boolean;
        redo(): boolean;
        canUndo(): boolean;
        canRedo(): boolean;
        clear(): void;
        change<Result = unknown>(label: string, mutate: () => Result, options?: { group?: string }): Result;
        undoLabel(): string;
        redoLabel(): string;
        baseline?(snapshot?: T): void;
        markSaved?(): void;
        isDirty?(): boolean;
        size(): { undo: number; redo: number; weight: number };
        begin(label?: string): T;
        preview(fn: (before: T) => T | undefined): T | undefined;
        commit(label?: string): boolean;
        cancel(): boolean;
        endGroup(): void;
        inGesture(): boolean;
      };
    };
    AISystem6ClioChartContext?: {
      tableChanged(): unknown;
      attach(): unknown;
      applyLabels?(): void;
      [member: string]: unknown;
    };
    /** windows/clio-chart: the window's API, installed by features/clio-chart.js. */
    AISystem6ClioChart?: {
      hasOwnedBlock?(): boolean;
      canSendToStage?(): boolean;
      canReverseSort?(): boolean;
      canSaveDocument?(): boolean;
      importFiles?(files: File[]): unknown;
      open?(options?: unknown): unknown;
      attach?(): unknown;
      openSavedTable?(file: unknown): unknown;
      openSavedDiagram?(file: unknown): unknown;
      mode?(): string;
      currentProjection?(): string;
      showDiagramMode?(): void;
      setStatus?(message: unknown): void;
      sideAskContext?(): unknown;
      handBack?(): unknown;
      makeFromSource?(...args: unknown[]): unknown;
      save?(): unknown;
      saveDocument?(): unknown;
      ask?(command: string): unknown;
      newFromTemplate?(id: string): unknown;
      saveTemplate?(): unknown;
      togglePresentation?(): unknown;
      sendToStage?(): unknown;
      reverseSort?(): unknown;
      toggleColumnLower?(): unknown;
      insertRow?(row: number): unknown;
      deleteRow?(row: number): unknown;
      moveRow?(from: number, to: number): unknown;
      insertColumn?(col: number): unknown;
      insertColumn?(col: number): unknown;
      deleteColumn?(col?: unknown): unknown;
      setProjection?(mode: string): unknown;
      requestEditJson?(prompt: string, maxTokens?: number): Promise<{ pages?: unknown[]; reply?: string } | null>;
      numbersIn(text: unknown): number[];
      fold(text: unknown): string;
      findTables(markdown: unknown): Array<{ table: unknown; text: string }>;
      orientForChart(...args: unknown[]): unknown;
      deckProjection(...args: unknown[]): unknown;
      projectionSvg(...args: unknown[]): string;
      [member: string]: unknown;
    };
    /** The ClioCode controller and window (windows/clio-code), for the window registry and the contract. */
    AISystem6ClioCode?: { open(): Promise<unknown> | unknown; [member: string]: unknown };
    AISystem6TranslationsZh?: Record<string, unknown>;
    /** data/translations-*.js: the desk's tables, which the window adds its own keys to. */
    AISystem6TranslationsEn?: Record<string, unknown>;
    /** app/content/shared-disks-panel.js (lazy, appended to the index module). */
    AISystem6DemoDisksPanel?: DiskPeekDemoPanel | null;
    /** features/clio-project.js (lazy): the plan / evidence / next-step model. */
    AISystem6ClioProject?: {
      clioProjectPlan(projectData?: unknown, outline?: unknown): ClioProjectPlan;
      clioProjectEvidence(input?: unknown): Record<string, unknown>;
      clioProjectNextStep(
        plan?: unknown,
        evidence?: unknown,
      ):
        | { key: "unwritten" | "uninserted"; count: number; titles: string[]; [field: string]: unknown }
        | {
            key: "sheet" | "outline" | "review" | "burn" | "ready";
            count?: number;
            titles?: string[];
            [field: string]: unknown;
          };
      [member: string]: unknown;
    };
    /** features/alarm-clock-agent.js (lazy): the Agent panel behind the clock's extra tab. */
    AISystem6AlarmClockAgent?: {
      show?(visible: boolean): Promise<unknown>;
      start?(): unknown;
      manuscriptSaved?(projectId: string): unknown;
      fillCards?(container: Element): void;
    };
    /** core/feature capabilities: whether this Mac's engine host answers. */
    AISystem6PublicAccess?: {
      getCapabilities?(): Promise<{
        features?: { agent_harness?: boolean; agent_cloud?: boolean; cloud_shared?: boolean };
        [field: string]: unknown;
      } | null>;
      loadCapabilities?(): Promise<Record<string, unknown>>;
      hasSession?(): Promise<boolean> | boolean;
      ensureSession?(): Promise<boolean>;
      verifyExternalSession?(options?: {
        exchange?: (token: string) => unknown;
        sitekey?: string;
        action?: string;
      }): Promise<boolean>;
      nativeFetch?: typeof fetch;
    };
    AISystem6ProductContext?: {
      snapshot?(): {
        provider?: { route?: string; [field: string]: unknown };
        quota?: { state?: string; remainingSessionRequests?: number | null; [field: string]: unknown };
        [field: string]: unknown;
      };
    };
    /** core/local-bridge.js: the loopback bridge's origin and pairing-token key. */
    AISystem6LocalBridge?: { origin?: string; tokenKey?: string };
    /** core/window-frame-bars.js: the scroll bar a real window draws. */
    AISystem6WindowFrameBar?: {
      create(axis?: string): { bar: HTMLElement; thumb: HTMLElement } | null;
    };
    /** app/content/rebuild-samples.js: the sample article per language. */
    AISystem6Content?: { rebuildSampleArticles?: Record<string, string> };
    /** core/instance-resources.js: the shared per-instance cleanup registry. */
    AISystem6InstanceResources: { create(name?: string): DeskInstanceResources };
    AISystem6McpServers: {
      connectorsForRun?(servers: unknown): unknown[];
      serverNameFromProvider(provider: string): string;
      searchWithServer(serverName: string, query: string, limit: number): Promise<Array<Record<string, unknown>>>;
      putOnFileFloppy(
        name: string,
        body: string,
        options?: { source?: string },
      ): Promise<{ ok: true; mountedFileNames: string[]; chunks?: number } | { ok: false; reason?: string }>;
      /** The Chooser's server section; mcp-servers.js draws it into the window's markup. */
      renderChooserServers?(): void;
      syncSearchProviderOptions?(): void;
    };
    AISystem6ClioTalkShell?: {
      refresh?(): void;
      canSearch(): boolean;
      search?(): void;
      /** features/cliotalk-shell.js: the shell's parts ClioCode builds its window from. */
      parts?: ClioTalkShellParts;
      tasks?: {
        apply?(snapshot: unknown): void;
        notice?(text: string): void;
        connect?(transport: unknown): void;
        current?(): { task?: { id: string; state: string } } | null;
      };
    };
    AISystem6CommandSheet?: {
      rows?(): Array<{ label: string; action: string; [field: string]: unknown }>;
      renderShortcutGrid?(): void;
    };
    AISystem6TimeMachineView?: Readonly<{ render?(container: Element | null): boolean }>;
  }

  // --- DOM handles (core/dom-handles.js, destructured in app.js) ---------
  // TeachText's (types from apps/desktop/types/dom-handles.d.ts: static elements, always found).

  // --- The Review Desk window's seam (stack plan P3) --------------------------
  // What windows/review-desk calls or reads in the classic desk. Its own names
  // are installed on window when app/windows/review-desk.js runs; it calls
  // these, and the ones the classic desk kept (the section model, the check
  // engines, the shared record layer) by bare name, exactly as actions.js did.

  /** One section of the manuscript, as the review section model splits it. */
  interface ReviewSectionBlock {
    index: number;
    title: string;
    body: string;
    text: string;
    /** Character offset of `text` in the whole manuscript. */
    offset: number;
  }

  // Desk state (app.js, review-sections.js, translation.js): the `let`s other
  // modules read and set, so they stay classic.

  // The manuscript and its section model (writing-flow.js, review-sections.js).

  function runMingmingHandoffReview(options?: { mode?: string; sectionOnly?: boolean }): unknown;

  // Project CD: Review Desk's Export command burns a file into another
  // application, so it stays in actions.js like the route commands.

  // Window handles the Review Desk window reads (core/dom-handles.js).

  interface Window {}

  // --- The Reader window's seam (stack plan P3) -------------------------------
  // What windows/reader calls or reads in the classic desk. Its own names are
  // installed on window when app/windows/reader.js runs; it calls these by
  // bare name, and reads the desk state the reading model owns.

  /** The page open in the Reader (features/reader.js builds it; app.js holds it). */
  interface ReaderPage {
    kind?: string;
    title?: string;
    text?: string;
    source?: string;
    url?: string;
    site?: string;
    author?: string;
    date?: string;
    fileName?: string;
    videoTranscript?: { type?: string; id?: string; sourceName?: string; [field: string]: unknown } | null;
    [field: string]: unknown;
  }

  // Desk state the reading model owns and other modules read and write.

  // The reading pipeline (features/reader.js, the reading model shared with
  // DocMap, Scrapbook and the page viewers).

  // The lazy modules the pipeline and the commands ensure.

  // Drop/import helpers the window's drop zone calls.

  // The document-tab model the rail renders (features/project-disk.js).

  // Reader handles (core/dom-handles.js).

  interface Window {}

  // --- The DocMap window's seam (stack plan P3) --------------------------------
  // What windows/doc-map calls or reads in the classic desk. Its own names are
  // installed when the lazy docmap.js module loads; the map model, the
  // markmap/d3 renderer, the print pipeline and the record mutations stay here.

  /** One DocMap node as the renderer and the markdown export read it. */
  interface DeskMapNode {
    id?: string;
    title?: string;
    summary?: string;
    quote?: string;
    kind?: string;
    level?: number;
    [field: string]: unknown;
  }

  /** A DocMap record (features/docmap.js builds and stores it). */
  type DeskMapNodeMap = DocMap;

  // The desk's map state and the markmap instance the renderer owns.

  // The map model (core/docmap-entry.js, features/docmap.js).

  // The markmap/d3 renderer and its canvas controls.

  // The AI / command layer the window's commands call.

  // Shared desk services the window uses.

  // DocMap handles (core/dom-handles.js).

  interface Window {}

  // --- The Time Machine window's seam (stack plan P3) ---------------------------
  // What windows/time-machine calls or reads in the classic desk. Its own names
  // are installed when the lazy time-machine.js module loads; the navigation
  // pipeline, the preservation links and the cross-application commands stay
  // here, and the window reads the desk's visit state by bare name.

  interface TimeMachineArchiveRecord {
    provider?: string;
    capturedAt?: string;
    originalUrl?: string;
    snapshotUrl?: string;
    browseUrl?: string;
    [field: string]: unknown;
  }

  interface TimeMachinePageRecord {
    title?: string;
    url?: string;
    fetchedUrl?: string;
    reader?: { title?: string; text?: string; completeness?: string } | null;
    archive?: TimeMachineArchiveRecord | null;
    engine?: string;
    retrievedAt?: string;
    kind?: string;
    [field: string]: unknown;
  }

  // Desk state the navigation pipeline and other modules keep.
  let currentTimeMachinePage: TimeMachinePageRecord | null;
  let currentTimeMachineRequest: AbortController | null;
  let currentTimeMachineView: string;
  let currentTimeMachineClipCount: number;

  // The navigation pipeline and the live-engine layer (features/time-machine.js,
  // time-machine-engine.js).
  function timeMachineNavigate(url: string, options?: Record<string, unknown>): Promise<unknown>;
  function timeMachineFetchJson(route: string, params: URLSearchParams, signal: AbortSignal): Promise<unknown>;
  function timeMachineEngineActive(): boolean;
  function timeMachineRestoreLive(tab: ProjectDocumentTab): void;
  function timeMachineExtractLiveReader(tabId: string): Promise<unknown>;
  function timeMachineReaderSelection(): { selection: Selection | null; text: string; live?: unknown };
  interface TimeMachineEngineApi {
    close(tabId: unknown): void;
    has(tabId: unknown): boolean;
    state(tabId: unknown): Record<string, unknown> | null;
    show(tabId: unknown): void;
    hide(): void;
    kind(): string;
    adblockEnabled(): boolean;
    command(tabId: unknown, command: string): void;
    selection(tabId: unknown): { text?: string } | null;
  }
  var TimeMachineEngines: TimeMachineEngineApi;

  // The preservation links and the cross-application commands the window's
  // command table keeps classic.
  function preserveCurrentTimeMachinePage(provider: string): unknown;
  function clipTimeMachineSelection(): unknown;
  function clipTimeMachineSelectionWithTranslation(): Promise<unknown>;
  function makeTimeMachineDocMap(rangeMode?: string): unknown;
  function timeMachineDocMapReadiness(): { ready?: boolean; selectionReady?: boolean; wholeReady?: boolean } | null;
  function timeMachineDocMapSource(
    rangeMode?: string,
  ): ReturnType<typeof import("../features/time-machine.ts").timeMachineDocMapSource>;
  function askTimeMachineSource(): Promise<unknown>;
  function sendTimeMachineCopyToManuscript(): Promise<unknown>;
  function openTimeMachinePageInBrowser(): unknown;
  function clearTimeMachineBrowsingData(): Promise<unknown>;
  function setTimeMachineAdBlocking(enabled: boolean): unknown;
  function openTimeMachineSnapshotSource(source?: Record<string, unknown>): unknown;

  // Time Machine handles (declared in features/time-machine.js, visible by bare
  // name to the classic scripts and this bundle).
  const timeMachineTitleEl: HTMLElement | null;
  const timeMachineBackButton: HTMLButtonElement | null;
  const timeMachineForwardButton: HTMLButtonElement | null;
  const timeMachineStopButton: HTMLButtonElement | null;
  const timeMachineSourceSwitchButton: HTMLButtonElement | null;
  const timeMachineSourceLabelEl: HTMLElement | null;
  const timeMachineWebViewButton: HTMLButtonElement | null;
  const timeMachineReaderViewButton: HTMLButtonElement | null;
  const timeMachineEnabledInput: HTMLInputElement;
  const timeMachineDateInput: HTMLInputElement;
  const timeMachineDateRangeEl: HTMLElement | null;
  const timeMachineDateCountEl: HTMLElement | null;
  const timeMachineDateControlEl: HTMLElement | null;
  const timeMachineCalendarButton: HTMLButtonElement | null;
  const timeMachineDatePopover: HTMLElement | null;
  const timeMachineCalendarStatusEl: HTMLElement | null;
  const timeMachineYearStripEl: HTMLElement | null;
  const timeMachineCalendarPreviousButton: HTMLButtonElement | null;
  const timeMachineCalendarNextButton: HTMLButtonElement | null;
  const timeMachineCalendarMonthEl: HTMLElement | null;
  const timeMachineCalendarWeekdaysEl: HTMLElement | null;
  const timeMachineCalendarGridEl: HTMLElement | null;
  const timeMachineProviderInput: HTMLInputElement | null;
  const timeMachineTimeBandEl: HTMLElement;
  const timeMachineAddressForm: HTMLFormElement | null;
  const timeMachineAddressInput: HTMLInputElement;
  const timeMachineTabsEl: HTMLElement | null;
  const timeMachineFrameEl: HTMLIFrameElement | null;
  const timeMachineReaderEl: HTMLElement;
  const timeMachineHomeEl: HTMLElement | null;
  const timeMachineLoadingEl: HTMLElement | null;
  const timeMachineDocMapButton: HTMLButtonElement | null;
  const timeMachineAskForm: HTMLFormElement | null;
  const timeMachineProvenanceEl: HTMLElement | null;

  interface Window {}

  // --- The Scrapbook window's seam (stack plan P3) ------------------------------
  // What windows/scrapbook calls or reads in the classic desk. Its own names are
  // installed by app/windows/scrapbook.js at boot; the record store, the
  // shared selection, the transfer formats, the clip flows and the AI calls stay
  // here.

  interface DeskScrapSource {
    type?: string;
    title?: string;
    site?: string;
    author?: string;
    date?: string;
    url?: string;
    page?: unknown;
    [field: string]: unknown;
  }

  interface DeskScrapRecord {
    id?: string;
    projectId?: string;
    title?: string;
    body?: string;
    selectedText?: string;
    source?: DeskScrapSource;
    tags?: string[];
    noteKind?: string;
    status?: string;
    createdAt?: string;
    translatedText?: string;
    translationLanguage?: string;
    translationCreatedAt?: string;
    translationSource?: string;
    translationModel?: string;
    [field: string]: unknown;
  }

  // The record store and the selection live in app.js; other modules read them.

  // The record layer and the transfer formats.
  function isStationeryCapableFile(file: unknown): boolean;

  // The picture-reading proposal's record side and the clip / AI flows the
  // window's commands keep classic.

  // Scrapbook handles (core/dom-handles.js).

  interface Window {}

  // --- The Project Hard Disk window's seam (stack plan P3) ---------------------
  // What windows/project-disk calls or reads in the classic desk. Its own names
  // are installed by app/windows/project-disk.js at boot; the records, the
  // Finder vocabulary/engines and the other Finder-family windows stay here.

  // Desk state the Finder family keeps.

  // The record layer and the Finder vocabulary/engines.

  interface Window {}

  // --- The Trash window's seam (stack plan P3) ----------------------------------
  // Its own names are installed by app/windows/trash.js at boot; the
  // records and the restore / empty operations stay in features/scrapbook.js,
  // core/desktop-runtime.js and friends.

  interface Window {}

  // --- The static Finder windows' seam (stack plan P3) -------------------------
  // Finder / System Folder, Startup Disk, Help Folder, Applications and the
  // demonstration Project Disks draw through windows/finder/window.ts (installed
  // by app/windows/finder.js); their item data, the records and the
  // desk-wide view commands stay here.

  interface Window {}

  // --- The Documents window's seam (stack plan P3) -----------------------------
  // The selection model, folder tree, records, drop readers and the
  // open/duplicate/rename/trash commands stay in features/documents-chat.js and
  // the Finder engines; windows/documents draws the list, icon view and
  // gestures and is installed by app/windows/documents.js.

  // --- The Text Disk window's seam (stack plan P3) -----------------------------
  // The mounted disk, its diagnostic model, ejection, removal to Trash and the
  // add-to-project operation stay in features/file-disk.js and app.js;
  // windows/text-disk draws the grid, its row gestures, the Do Selected control
  // and the empty/status cells, and is installed by
  // app/windows/text-disk.js.

  // biome-ignore lint/style/noNamespace: merges with the html function above,
  // exactly as core/strings.js attaches html.raw to it.
  namespace html {
    function raw(markup: unknown): { safeHtml: string };
  }

  // --- The Import Utility window's seam (stack plan P3) -------------------------
  // The extraction pipeline, the backup validation / remap / commit operations,
  // the file pickers and the records stay in features/export-import.js and
  // app.js; windows/import-utility draws the importer status, the chosen-file
  // preview and the backup preview, and is installed by
  // app/windows/import-utility.js.

  // --- The Page Setup window's seam (stack plan P3) -----------------------------
  // windows/page-setup draws the three choosers and is installed by the lazy
  // islands bundle when features/project-cd-print.js loads; the settings and the
  // print pipeline that reads them stay in app.js and project-cd-print.js.

  // --- The Print Directory window's seam (stack plan P3) -----------------------
  // windows/print-directory reads the surface being printed and draws the
  // preview; the records it reads stay in app.js and the Finder engines, and
  // the lazy islands bundle installs it when features/print-directory.js loads.

  // --- The Find File window's seam (stack plan P3) -----------------------------
  // windows/find-file ranks and draws the desk-wide search; the records it
  // reads and the shared results/selection stay in app.js and the modules that
  // own them, and the lazy islands bundle installs it when features/desk-find.js
  // loads.

  // core/held-place.js declares it `let`: the migration and the settings
  // restore both replace the list outright, as the classic code did.
  interface Window {}

  // --- The File Info window's seam (stack plan P3) -----------------------------
  // windows/file-info draws Get Info, its per-kind verbs and the object blocks
  // (clipping provenance, alias target, user labels, run receipts); the
  // records, the icon renderer and the one label writer stay in the desk, and
  // the lazy islands bundle installs it when features/finder-objects.js loads.

  interface DeskActiveItem extends DeskRecord {
    title?: string;
    body?: string;
    messages?: ChatMessageRecord[];
    format?: string;
    byteLength?: number;
    itemCount?: number;
    sizeValue?: number;
    sizeLabel?: string;
    kindLabel?: string;
    iconClass?: string;
    iconId?: string;
    virtual?: boolean;
    kind?: string;
    icon?: string;
    location?: string;
    folderLabel?: string;
    description?: string;
    comments?: string;
    readOnly?: boolean;
    stationery?: boolean;
    artifactKind?: string;
    projectId?: string | null;
    folderId?: string | null;
    parentId?: string | null;
    clipping?: {
      sourceTitle?: string;
      sourceUrl?: string;
      capturedAt?: string;
      allowQuote?: boolean;
      [field: string]: unknown;
    };
    aliasTarget?: { kind?: string; id?: string; [field: string]: unknown } | null;
    finderLabel?: string | null;
    finderLabelSuggestion?: { id?: string; reason?: string; [field: string]: unknown } | null;
    runReceipt?: {
      status?: string;
      sourceAppId?: string;
      sourceChatId?: string;
      sourceMessageId?: string;
      replayContract?: unknown;
      [field: string]: unknown;
    };
    runRecord?: {
      status?: string;
      sourceAppId?: string;
      sourceChatId?: string;
      sourceMessageId?: string;
      replayContract?: unknown;
      [field: string]: unknown;
    };
  }

  interface Window {}

  // --- The Searcher window's seam (stack plan P3) ------------------------------
  // windows/find-path draws the online-answer summary, the result list and its
  // gestures, and owns the web-search calls and the handoff verbs; the results
  // and selection state other modules drive (findPathResults,
  // selectedFindPathIndex) stay in app.js, the "has searched" flag stays in
  // features/findpath.js, and the lazy islands bundle installs the window when
  // that module loads.

  interface Window {}

  // --- The Dictionary window's seam (stack plan P3) ----------------------------
  // windows/dictionary draws the term lookup, the writer's own word list, the
  // recent lookups, and System Help's grouped list and Get Info entry; the
  // system dictionary data (systemDictionaryEntries, ensureSystemDictionaryData)
  // stays in app.js because boot modules load and read it,
  // selectedSystemHelpGroup stays there because wireup.js writes it before the
  // module can load, and features/dictionary-help.js installs the window when
  // that lazy module loads.

  interface SystemDictionaryEntry {
    id?: string;
    term: string;
    termZh?: string;
    aliases?: string[];
    category: string;
    kind?: string;
    routeStop?: number;
    icon?: string;
    action?: string;
    actionLabel?: string;
    actionLabelZh?: string;
    definition?: string;
    definitionEn?: string;
    definitionZh?: string;
    chineseExplanation?: string;
    example?: string;
    exampleZh?: string;
    related?: string[];
    [field: string]: unknown;
  }

  interface ChatJsonResponse {
    choices?: Array<{
      message?: { content?: string; [field: string]: unknown };
      text?: string;
      [field: string]: unknown;
    }>;
    [field: string]: unknown;
  }

  // --- The Translation Pad window's seam (stack plan P3) ----------------------
  // windows/translation-pad is one component under a host seam: the desk is the
  // default host, and features/translation-pad.js installs the window when its
  // lazy module loads (its loader brings the islands bundle in first). These
  // are the classic handles and services that host forwards; the pad's two
  // textareas stay static index.html markup it never draws.

  /** core/instance-resources.js: one mount cycle's listeners, released together. */
  interface DeskInstanceResources {
    readonly name: string;
    readonly disposed: boolean;
    readonly size: number;
    add(dispose: () => void, label?: string): () => void;
    listen<E extends Event = Event>(
      target: EventTarget | null,
      type: string,
      handler: (event: E) => void,
      options?: AddEventListenerOptions,
    ): () => void;
    timeout(callback: () => void, delayMs: number): () => void;
    dispose(reason?: string): { disposed: boolean; reason: string; failures: Array<{ label: string; error: unknown }> };
  }

  interface Window {}

  // --- The Rebuild Flow window's seam (stack plan P3) ---------------------------
  // windows/rebuild-flow is the whole 「还原写作对象」 window. Its classic module
  // loaded with Writing Flow and built itself at module evaluation; the window
  // now installs when writing-flow.js calls installWritingRouteWindows(), and
  // its loader no longer names a rebuild-flow.js (template §2). These are the
  // classic handles and shared services it calls; the model transport, the
  // long-task receipts, the guest tools' rebuild record and validator, the
  // DocMap builder and the active project record stay classic.

  /** app.js (docToolConfig): the Split button and runRebuildFlow() share one floor. */
  /** app.js (dom-handles): the AI System 6 Clipboard textarea, a clipboard source. */
  /** core/context-retrieval.js: the clipped article the prompt carries. */
  /** core/markdown.js: the model's Markdown read as titled blocks. */
  /** app.js: the System 6 select harness's first pass over the window's select. */

  interface Window {}
}

// --- The Theme Lab window's seam (stack plan P3) ------------------------------
// windows/theme-lab is the whole appearance workbench. Its classic module
// (features/theme-lab.js) is lazy and used to build the window and publish
// these names at its own evaluation; it is now only the installer and the
// runtime application registration, and the window installs from its loader
// (template §2). The theme registry, the appearance pipeline, the authoring
// table, the icon painter and the window shell stay classic because the
// desktop, Control Panel and every other window own them.

declare global {
  /**
   * core/application-shell.js: the shell as this window uses it. It builds the
   * window and the title bars of its two specimen windows, exactly as it
   * builds every real window's chrome.
   */
  interface ThemeLabApplicationShell {
    createWindow(options: Record<string, unknown>): HTMLElement | null;
    createTitleBar(options: Record<string, unknown>): HTMLElement;
  }

  /** The era record the lab reads; core/theme-registry.js is its owner. */
  interface ThemeLabTheme {
    id: string;
    labelKey: string;
    label: string;
    year: number;
    systemFont: string;
    systemFontSize: number;
    family?: string;
    polishPending?: boolean;
    polishTodos?: string[];
  }

  /** core/theme-registry.js: the appearance registry the lab previews through. */
  interface ThemeLabThemeRegistry {
    DEFAULT_THEME_ID?: string;
    themes: ThemeLabTheme[];
    getTheme(themeId?: string): ThemeLabTheme | undefined;
    getCurrentTheme(): string;
    getCommittedTheme(): string;
    getRecipeChain(themeId?: string): ThemeLabTheme[];
    restoreColorMode?(): void;
  }

  /** app.js: the one appearance boundary (preview here, commit elsewhere). */
  /** core/system-icons.js: hydrate a container's data-system-icon placeholders. */

  interface Window {}
}

// --- The Soundscape window's seam (stack plan P3) -----------------------------
// windows/soundscape is the whole player: the media element, the queue, the
// style field, the saved moments and the host-Mac bridges. Its classic module
// (features/soundscape.js) is lazy and is now only the installer, the command
// names and the application registration; the window installs from its loader
// (template §2). The window's static markup stays in index.html, and the
// capability router, the host services and the shared window services stay
// classic because the desk owns them.

declare global {
  /** core/service-providers.js: the capability router both host bridges go through. */
  interface SoundscapeCapabilityRouter {
    requestService<T = unknown>(name: string, input?: unknown): Promise<T>;
  }

  interface Window {}

  // --- The About This Mac window's seam (stack plan P3) ------------------------
  // windows/about-this-mac reads the desk's runtime facts and the one read-only
  // status route; the shell, the theme registry, the product context and the
  // viewable flags stay in the desk, and the lazy islands bundle installs the
  // window when features/about-this-mac.js loads.

  interface Window {}

  // --- The About window's seam (stack plan P3) ---------------------------------
  // windows/about is the whole About window: the first-time doors, the book's
  // five chapters, the film and the credits, and the re-introduction path. The
  // shell, the guide content sources, the onboarding and startup records, and
  // the saved desk state stay in the desk; features/about-desk.js installs the
  // window when its lazy module loads.

  /** apps/desktop/app.js: the "Show this window at startup" preference. */
  interface Window {
    tiny?: { api?: unknown };
  }

  // --- The Memory Cards window's seam (stack plan P3) --------------------------
  // windows/memory-cards is the whole game; its static board and stat cells stay
  // in index.html, the pair vocabulary stays in the desk, and the lazy islands
  // bundle installs the game when features/memory-cards.js loads.

  // --- The Alarm Clock window's seam (stack plan P3) ---------------------------
  // windows/alarm-clock is the whole desk accessory; its static markup, its
  // cells and the alarm-agent panel script stay in the desk, and the lazy
  // islands bundle installs the window when features/alarm-clock.js loads.
  // The agent module loader, setStatus, playSystemSound, the persisted
  // settings calls and the runtime registration stay classic.

  interface Window {}

  // --- The Project Peek window's seam (stack plan P3) -------------------------
  // windows/project-peek is the whole window: both modes, its rows and cells,
  // its command and the open / select / mount / close paths. The project
  // records and their persistence, the Finder vocabulary, the desk's window and
  // record layer, ClioProject's model, its lazy module loader and the darkroom
  // records stay in the desk; features/project-peek.js installs the window when
  // its lazy module loads, and that loader brings the islands bundle in first.

  /** core/config.js: a lazy classic module the overview loads itself. */
  /** core/config.js: the lazy sheet loader (styles.project-disks.css). */

  interface Window {}

  // --- The Disk Peek window's seam (stack plan P3) ----------------------------
  // windows/disk-peek is the whole window: the shell it builds, the disk it is
  // reading, its rail (the stop tabs and the facts) and reading pane, the
  // previous/next walk, the zoom-rect / grow transition and the close / Open a
  // Copy paths. The demonstration disks and their generated index, the folder
  // panel and its readers, the Markdown renderer, the appearance, the desk's
  // window / record layer, the status line and the session's disk-module
  // loader stay in the desk; features/disk-peek.js installs the window when its
  // lazy module loads, and that loader brings the islands bundle in first.

  /** app.js: the one appearance boundary (preview here, commit elsewhere). */
  /** core/config.js: one shared disk's backup module, loaded on the first look. */

  /** One row of the generated demonstration-disk index (app/content/shared-project-disks-index.js). */
  interface DiskPeekIndexEntry {
    name?: string;
    label?: { zh?: string; en?: string };
    released?: string;
    words?: number;
    scraps?: number;
  }

  /** app/content/shared-disks-panel.js: the folder's own readers. */
  interface DiskPeekDemoPanel {
    orderedRoutes(): string[];
    diskLabel(disk: DiskPeekIndexEntry, route: string): string;
    releasedLabel(disk: DiskPeekIndexEntry): string;
    wordsLabel(disk: DiskPeekIndexEntry): string;
    step(route: string, delta: number): string;
    selectRoute(route: string): void;
  }

  interface Window {}
}

// --- The Chooser window's seam (stack plan P3) -------------------------------
// windows/chooser is the whole book: the driver rail and its roving selection,
// the MCP corner switch, the guests / servers sections it builds, the tool
// permission groups and the recent-calls list. Its classic module
// (features/chooser-book.js) is lazy and is now only the installer; the guest
// executor, the MCP surface, the modules that fill the guest, server and
// shared-folder sections (they read those sections' ids), the writer's
// projects, the status line, the share sheet and the translation tables stay
// classic because other windows read them.

declare global {
  /** One approved guest, as core/guest-executor.js stores it. */
  interface ChooserGuestApproval {
    status?: string;
    privilege?: string;
    projects?: string[];
    tools?: Record<string, string>;
    [field: string]: unknown;
  }

  /** One call a guest made, as core/guest-executor.js keeps it in the audit ring. */
  interface ChooserActivityEntry {
    ok?: boolean;
    status?: string;
    error?: string;
    at?: string;
    guest?: string;
    tool?: string;
    argsSummary?: string;
    [field: string]: unknown;
  }

  /** One tool in core/mcp-surface.js's table. */
  interface ChooserMcpTool {
    name: string;
    title?: string;
    level: string;
    [field: string]: unknown;
  }

  /** The API object the desk calls the window by (window-registry, tests). */
  interface ChooserBookApi {
    ready(): Promise<unknown>;
    bind(driver?: string): void;
    show(id?: string): void;
    setToolRule(guest: string, toolName: string, rule: string): void;
    setMountedProjects(guest: string, ids: readonly unknown[]): void;
    isMcpActive(): boolean;
    setMcpActive(active?: boolean): void;
  }

  interface Window {}

  /** core/web-platform.js: hand one artifact (the calls CSV) to the system share sheet. */
}

// --- The SideAsk pad's seam (stack plan P3) ---------------------------------
// windows/side-ask-pad is the whole pad: the window it builds through the
// shared application shell, pairing with the front window, the exchange, the
// stop-in-place rule, the Question Sheet interview and the promotion to
// ClioTalk. features/sideask-pad.js installs it when its lazy module loads,
// and that loader brings the islands bundle in first (template §2). What stays
// classic is what other surfaces also run: the writing agent, the grounding
// strip, the grey-control rule and the paired SideAsk mode.

declare global {
  /** core/writing-agent-coordinator.js: one run through the shared agent. */
  function runWritingTask(options: {
    taskKind: string;
    userInput: string;
    signal?: AbortSignal;
    disableAgentTools?: boolean;
    payload?: Record<string, unknown>;
    onToolActivity?: (calls: readonly { name?: unknown }[]) => void;
  }): Promise<unknown>;
  /** app.js: the boot language pass, run again for a window built after boot. */
  /** core/chat-messages.js: what a run read, drawn by ClioTalk's own strip. */
  /** core/chat-messages.js: capture the grounding safely (never throws). */
  /** core/window-manager.js: the paired SideAsk split the promotion hands to. */
  /** core/chat-messages.js: the reading-tool labels the activity status uses. */
}

// --- The Note Pad window's seam (stack plan P3) -----------------------------
// windows/note-pad is the whole accessory: the slips and their paging, the
// destination cycle and Send, the origin it records, and its mount listeners.
// It rides the lazy small-windows bundle (app/windows/small-windows.js,
// owner ruling 3, 2026-11-27) and installs when that loads. The slips and the destination live
// in app.js because the settings capture/restore and Stickies read them; the
// shared send path, the desk handles and Stickies stay classic.

declare global {
  // A slip holds the words and where the writer was: { text, from }.
}

// --- The Clipboard window's seam (stack plan P3) ----------------------------
// windows/clipboard is the whole accessory: the held text and its source, the
// meta / destination cells, Insert / Clear, the translation panel and its
// three send verbs, the DocMap hand-off and the mount listeners. It shares the
// lazy small-windows bundle with Note Pad (app/windows/small-windows.js). The
// clipboard state, the shared send path, the translation helpers, withDocMap
// and the desk handles stay classic because other surfaces use them.

declare global {
  /** features/teachtext-accessories.js: the shared Insert-into-TeachText verb. */
}

// --- The Key Caps window's seam (stack plan P3) -----------------------------
// windows/key-caps is the whole surface inside the Key Caps accessory: the
// command sheet read from the live menu bar, its search and row walking, the
// shortcut grid from the key-binding registry, and the character map's insert
// gesture. Its classic module (features/command-sheet.js) is lazy and is now
// only the installer; that loader brings the islands bundle in first
// (template §2). The registry, the menu text helpers and the shared text
// targets the insert reaches stay classic.

declare global {
  interface KeyboardShortcutEntry {
    keyCaps?: boolean;
    labelKey: string;
    display?: string;
    menuDisplay?: string;
    [field: string]: unknown;
  }
  /** app.js: the last field the writer typed in, which the character map targets. */
}

// --- The Calculator window's seam (stack plan P3) ---------------------------
// windows/calculator is the whole accessory: the expression (it moved with the
// window; nothing else read it), the shunting-yard evaluator, the display and
// the keypad's press rule, and its mount listener. It rides the lazy
// small-windows bundle (app/windows/small-windows.js) and installs when
// that loads; features/desktop-tools.js keeps only the registration.

declare global {
}

// --- The Writing Bell window's seam (stack plan P3) -------------------------
// windows/writing-bell is the whole accessory: the mode and durations, the
// countdown and status, start / pause / reset, the honest pause on window close,
// the ring and its knock-back notification, the persisted state's capture and
// restore, and its mount listeners. It rides the same lazy small-windows
// bundle as Calculator. The bell state in app.js, the status
// line, sounds, notifications, the Control Strip and the journey-gate probe
// stay classic because other surfaces read them.

declare global {
  interface Window {}
}

// --- The Puzzle window's seam (stack plan P3) -------------------------------
// windows/puzzle is the whole accessory: the solved board and shuffle, the
// adjacency rule, the move and solved check, the status and move counter, the
// persisted state's capture and restore, and its mount listener. It rides the
// same lazy small-windows bundle as Calculator and Writing Bell. The board state in app.js, the desk handles, the status line
// and sounds stay classic.

declare global {
}

// --- The Project Info window's seam (stack plan P3) -------------------------
// windows/project-info is the whole window: the mounted project's identity and
// dates, its document / scrap / reference counts and its total word count,
// painted into the static Info window and opened. It rides the lazy
// small-windows bundle; the record layer, the shared
// date formatter and the status line stay classic.

declare global {
}

// --- The Notification Center window's seam (stack plan P3) ----------------
// windows/notification-center is the whole window: its summary, its list of
// desk-wide messages, and the unread marker the title-bar button shows. It
// rides the lazy small-windows bundle. The channel, the
// persisted records, the action label and the way back stay classic because
// every window pushes through them.

declare global {
}

// --- The Finishing Receipt window's seam (stack plan P3) --------------------
// windows/finishing-receipt is the whole window: the receipt's arithmetic over
// the burned item and the stored revisions, the window it builds, the restore
// path, the reopen / burn entry points and the phone clamp. Its classic module
// (features/project-cd-print.js) is lazy and calls the installer when it
// loads; that loader brings the islands bundle and the application shell in
// first (template §2). The shared diff / revision readers, the word counter,
// the viewport helpers, the Project CD records and the status line stay
// classic.

declare global {}

// --- The Context Panel window's seam (stack plan P3) ------------------------
// windows/context-panel is the whole window: the run's estimate and folded
// details, the loadout entries and skipped ones, the boundary records, the
// project source registry and the Open / Enable / Disable / Forget verbs. It
// rides the desktop-accessories eager bundle (template §5). The retrieval
// model and the citation openers stay classic because ClioTalk and the
// retrieval pipeline own them.

declare global {
  interface Window {}
}

// --- The Stickies window's seam (stack plan P3) ------------------------------
// windows/stickies is the whole accessory: the sticky records' normalizer, the
// one-way copy of Note Pad / To Do / Hold That Thought, the views and the
// stale rule, the window it builds with the application shell, its fields,
// list, detail, commands and colours, the pinned stickies that float on the
// desk with their drag, the wiring, Hold That Thought's way back and the boot.
// Its classic module (features/stickies.js) is lazy and calls the installer
// when it loads; that loader brings the islands bundle in first (template §2).
// The records, `stickiesMigrated`, the writable flag and the three old piles
// stay classic because the desk saves and restores them with or without this
// window; already declared above and reused here: `deskStickies`, `trashItems`,
// `activeProjectId`, `notePadPages`, `getActiveProject`, `projectDisplayName`,
// `isProjectMounted`, `saveDeskState`, `openWindow`, `closeWindow`, `setStatus`,
// `t`, `paintDeskIsland`, `updateMenuState`, `isNarrowViewport`, `escapeHtml`,
// `html`, `eventIsTextComposition` and `applyLanguage`.

declare global {
  /** core/held-place.js: the legacy pile has been copied in, once per desk. */
  /** app.js: the old To Do list, kept as a migration input for one version. */
  /** core/held-place.js: the legacy held-thought pile as it was read at boot. */
  interface DeskHeldThought {
    where?: string;
    fieldId?: string;
    start?: number;
    end?: number;
    sentence?: string;
    held?: {
      where: string;
      fieldId?: string;
      start: number;
      end: number;
      sentence?: string;
    };
    [field: string]: unknown;
  }
  /** core/held-place.js: newest held thought still waiting to be picked up. */
  /** core/held-place.js: the window a thought came from, by its title bar. */
  /** core/held-place.js: how long ago the thought was caught. */
  /** core/held-place.js: the sentence around the caret that was left. */
}

// --- The Control Strip window's seam (stack plan P3) ------------------------
// windows/control-strip is the whole floating surface: the module registry and
// preference reconciliation, the shell, handle, module buttons, inline mini
// player, module menus, geometry, scroll, hot key, drag and drop, and the
// Control Panel tab's module list. Its classic module
// (features/control-strip.js) is lazy and calls the installer when it loads;
// that loader brings the islands bundle in first (template §2). What stays
// classic is the desk's own record and the modules' own runtimes: the persisted
// ControlStripState record and its normaliser (core/persistence-status.js), the
// first-party descriptors (features/control-strip-modules.js), the Control
// Panel's static markup and DOM handles, the shared sounds, status line and
// window opener, and the AISystem6ControlStrip API object.

declare global {
  /** features/control-strip-modules.js: what a module's state() answers. */
  interface ControlStripModuleState {
    state?: string;
    detail?: string;
    source?: string;
    disabled?: boolean;
    isPlaying?: boolean;
    playing?: boolean;
    level?: number;
    [field: string]: unknown;
  }

  /** features/control-strip-modules.js: one row of a module's menu() list. */
  interface ControlStripModuleMenuItem {
    type?: string;
    label?: string;
    checked?: boolean;
    disabled?: boolean;
    run?: () => void;
  }

  /** features/control-strip-modules.js: the descriptor shape the strip renders. */
  interface ControlStripModuleDescriptor {
    id: string;
    labelKey?: string;
    icon?: string | ((state: ControlStripModuleState) => string);
    renderIcon?: (state: ControlStripModuleState) => Node | null;
    finderIcon?: string;
    miniPlayer?: boolean;
    defaultOrder?: number;
    defaultEnabled?: boolean;
    openOwner?: string;
    ensureRuntime?: () => unknown;
    subscribe?: (listener: () => void) => (() => void) | null;
    state?: () => ControlStripModuleState | null | undefined;
    menu?: () => ControlStripModuleMenuItem[];
    renderMenu?: (popover: HTMLElement) => void;
    menuClass?: string;
    gauge?: (state: ControlStripModuleState) => { ratio?: number | null } | null | undefined;
    dispose?: () => void;
  }

  /** features/control-strip-modules.js, through the lazy system-module loader. */

  /** core/dom-handles.js: the Control Panel tab's controls. */

  /** core/window-manager.js: the Dock reserve the strip's geometry leaves clear. */
  /** core/actions.js: the strip owns the menu-bar extras while it is shown. */

  interface Window {
    AISystem6DancerPetLoaded?: boolean;
  }
}

declare global {
  // --- The ClioCode window's seam (stack plan P3) ------------------------------
  // windows/clio-code is the whole window and its controller; the lazy islands
  // bundle installs it when features/code.js loads (ensureClioTalkAgentModule).
  // It builds on the application shell and wears the ClioTalk shell's skins,
  // icons and plan / permission cards.

  interface ClioTalkShellParts {
    /** A fresh <svg class="cl-ico"> node of the shell's named icon (empty for an unknown name). */
    icon(name: string): SVGSVGElement;
    skinFor(theme: string | undefined): string;
    cards: {
      permission(record: object): void;
      plan(record: object): void;
    };
  }

  interface Window {
    /** data/menus.js: a lazy application's own File / Edit menus. */
    AISystem6RegisterApplicationMenuSet?: (appId: string, definitions?: unknown[]) => void;
  }
}

declare global {
  // --- The ClioChart window's seam (stack plan P3) ----------------------------
  // windows/clio-chart is the whole data comparison bench: model.ts holds the
  // table model, window.ts the grid, the projections, the gestures, the menu set
  // and the runtime commands. features/clio-chart.js installs it when its lazy
  // module loads (ensureClioChartModule), so the names appear exactly when they
  // did before the move.

  /** core/modal.js */
  /** core/window-manager.js: place ClioTalk beside the source window. */
  /** core/chat-messages.js: send a composed prompt to ClioTalk. */
  /** core/docmap-entry.js: the shared selection / document readiness rules. */
  /** core/window-manager.js: repaint the SideAsk source chrome. */
  /** features/scrapbook.js: the named folder, created when it is missing. */
  /** core/chat-messages.js: read a streamed chat completion, calling onToken. */
  /** core/desk-undo.js: a window's own undo stack for the Edit menu. */
  /** core/config.js: below this many characters a prose chart is not offered. */
  /** core/dom-handles.js: the Control Panel's local context length field. */

  interface Window {}
}

declare global {
  // --- The ClioStage window's seam (stack plan P3) ---------------------------
  // windows/clio-stage is the whole Marp slides.md workspace: model.ts holds the
  // deck grammar, window.ts the stage, the rail, in-place editing, the show, the
  // overview, embeds and the commands. features/clio-stage.js installs it when
  // its lazy module loads (ensureClioStageModule), so the names appear exactly
  // when they did before the move. These are the classic services and records it
  // calls, and the lazy modules it asks for on first use.

  function chooseDocMapSourceCandidate(selectionSource: unknown, wholeSource: unknown, rangeMode?: string): unknown;

  interface Window {}
}

declare global {
  // --- The ClioPaint window's seam (stack plan P3) ----------------------------
  // windows/clio-paint: model.ts is the 1-bit picture, window.ts the paint
  // surface, its tools, gestures, layers and persistence. features/clio-paint.js
  // installs it when its lazy module loads (ensureClioPaintModule).

  /** core/image-attachments.js: the sketch a read sends. */
  /** core/chat-messages.js: one local model task. */
  /** core/config.js: the Outline guardrail's lazy module. */

  interface Window {}
}

declare global {
  // --- The Cover Glass window's seam (stack plan P3) -------------------------
  // windows/liquid-cover is the whole Liquid Glass lab: model.ts holds the GLSL
  // sources, the distance/smoothing arithmetic and the shader helpers;
  // window.ts the renderer, the panel, the state, gestures, export and install.
  // features/liquid-cover.js installs it when its lazy module loads
  // (ensureLiquidCoverModule).

  /** app.js / core/control-strip.js: the shared busy state for a control. */
  /** core/config.js: one lazy script URL with the build stamp. */
  /** core/image-attachments.js: decode a data URL into an image. */
  /** app.js: keep a tablist's roving tab stop in sync. */
  /** core/config.js: the cut-out module, asked for on first use. */

  interface Window {}
}

declare global {
  // --- The 文思泉涌 window's seam (stack plan P3) ------------------------------
  // windows/wensi-quanyong is the blog writing studio: model.ts holds the URL
  // preview and slug rules, the library's filter/sort and the timestamp
  // helpers; window.ts the library, the writing surface, the inspector, the
  // station client and the install. features/wensi-quanyong.js installs it.

  interface Window {
    menuOwnerAppId?: string;
    activeAppId?: string;
    renderClioWriteLanguage?: () => void;
  }
}

declare global {
  // --- The ClioProject window's seam (stack plan P3) --------------------------
  // windows/clio-project is the plan's two views over project.clioProject.
  // features/clio-project-window.js installs it when its lazy module loads.

  interface Window {}
}

declare global {
  // --- The ClioWrite window's seam (stack plan P3) ---------------------------
  // windows/clio-write is the docx flow editor, its ruler and windoids, the
  // save path and the review/word-count rails. features/clio-write.js installs
  // it when its lazy module loads (ensureClioWriteModule).

  interface Window {
    VO?: object;
    L?: object;
    AISystem6ClioWriteLoaded?: boolean;
    currentLanguage?: string;
    AISystem6ClioWorksFind?: Record<string, unknown>;
    AISystem6ClioWorksRail?: Record<string, unknown>;
    AISystem6ClioWriteCompare?: Record<string, unknown>;
    AISystem6ClioWriteWordCount?: Record<string, unknown>;
    AISystem6ClioworksMailMerge?: Record<string, unknown>;
    ClioWorksQuireAdapter?: Record<string, unknown>;
  }
}

declare global {
  interface Window {
    AISystem6NativeBinaries?: {
      readDocumentBytes?(
        id: string,
      ): Promise<{ sha256?: string; bytes?: Uint8Array; [field: string]: unknown } | null | undefined>;
      recordFor?(opened: unknown):
        | {
            source?: { kind?: string; fileId?: string; [field: string]: unknown };
            [field: string]: unknown;
          }
        | null
        | undefined;
      [member: string]: unknown;
    };
  }
}

declare global {
  // --- The ClioTalk shell's seam (stack plan P3) ------------------------------
  // windows/cliotalk-shell is the conversation window: its sidebar, turns,
  // panel, tasks, documents and the work strip. features/cliotalk-shell.js
  // installs it when its lazy module loads.

  interface QuickDraftLineRange {
    start: number;
    end: number;
  }

  interface QuickDraftCitationRange extends QuickDraftLineRange {
    sourceId: string;
    label?: string;
    name?: string;
  }

  interface QuickDraftProtectedSentinel {
    id?: string;
    token: string;
    original?: string;
    text?: string;
    line?: number;
    start?: number;
    end?: number;
  }

  interface QuickDraftAdjustmentLayer {
    id: string;
    kind: string;
    enabled: boolean;
    bypassed?: boolean;
    strength: number;
    mask: QuickDraftLineRange[];
    prompt?: string;
    [key: string]: unknown;
  }

  interface QuickDraftVentEntry {
    id: string;
    text: string;
    createdAt: string;
    sourceKind: string;
    fileName?: string;
    lineCount?: number;
    spokenCount?: number;
    [key: string]: unknown;
  }

  interface QuickDraftChatMaterial {
    id: string;
    name: string;
    text: string;
    createdAt: string;
    addedToSources?: boolean;
    platform?: string;
    imageAttachmentId?: string;
    previewDataUrl?: string;
    sourceKind?: string;
    [key: string]: unknown;
  }

  interface QuickDraftAnnotations {
    firsthand: string;
    official: string;
    uncertainty: string;
    followup: string;
    [key: string]: unknown;
  }

  interface QuickDraftIntake {
    ventMode: boolean;
    ventLog: QuickDraftVentEntry[];
    chatMaterials: QuickDraftChatMaterial[];
    stanceCandidates: string[];
    outlineSeed: string;
    setup: QuickDraftSetup;
    annotations: QuickDraftAnnotations;
    [key: string]: unknown;
  }

  interface QuickDraftStrategy {
    editorial: string;
    materialLedger: string;
    adoptionTable: string;
    [key: string]: unknown;
  }

  interface QuickDraftExplanationLens {
    id?: string;
    enabled?: boolean;
    audience?: string;
    baselineKnowledge?: string;
    medium?: string;
    question?: string;
    stuckPointHint?: string;
    mustKeepTerms?: string[];
    [key: string]: unknown;
  }

  interface QuickDraftSetup {
    thesis: string;
    pastedSources: string;
    targetDuration: string;
    scenario?: string;
    firstDaySubject: string;
    handsOnNotes: string;
    officialMaterials: string;
    unavailableNotes: string;
    audienceConcerns: string;
    firstImpression: string;
    tone: string;
    mustInclude: string;
    mustAvoid: string;
    explanationLens: QuickDraftExplanationLens | null;
    [key: string]: unknown;
  }

  interface QuickDraftVersion {
    id: string;
    body: string;
    title: string;
    createdAt: string;
    reason: string;
    source: string;
    name?: string;
    steps?: Array<Record<string, unknown>>;
    [key: string]: unknown;
  }

  interface QuickDraftTrafficLedgerItem {
    standard: string;
    before: string;
    after: string;
  }

  interface QuickDraftTrafficState {
    sourceKey: string;
    body: string;
    cover: string;
    angle?: string;
    title?: string;
    ledger: QuickDraftTrafficLedgerItem[];
    createdAt?: string;
    [key: string]: unknown;
  }

  interface QuickDraftLayerCacheEntry {
    key: string;
    kind: string;
    text: string;
    createdAt?: string;
    [key: string]: unknown;
  }

  interface QuickDraftDarkroomLayerSetting {
    on?: boolean;
    enabled?: boolean;
    kind?: string;
    strength?: number;
    mask?: QuickDraftLineRange[];
    [key: string]: unknown;
  }

  interface QuickDraftDarkroomRecord {
    negative: string;
    negativeUpdatedAt: string;
    modelDelivered?: string;
    modelDeliveredAt?: string;
    composite?: string;
    currentKey?: string;
    generatedAt?: string;
    discardedKey?: string;
    sourceHash?: string;
    traffic?: QuickDraftTrafficState | null;
    layerCache: QuickDraftLayerCacheEntry[];
    layers: QuickDraftAdjustmentLayer[];
    versions: QuickDraftVersion[];
    settings?: {
      layers?: QuickDraftDarkroomLayerSetting[];
      protected?: QuickDraftLineRange[];
      disabled?: boolean;
      [key: string]: unknown;
    };
    steps?: Array<{
      id?: string;
      kind?: string;
      label?: string;
      action?: string;
      createdAt?: string;
      snapshot?: unknown;
      [key: string]: unknown;
    }>;
    [key: string]: unknown;
  }

  interface QuickDraftWorkspace {
    schemaVersion?: number;
    projectDocId?: string;
    title: string;
    body: string;
    selection?: string;
    scenario?: string;
    setup?: QuickDraftSetup;
    intake: QuickDraftIntake;
    strategy: QuickDraftStrategy;
    materials?: Array<{ id?: unknown; [key: string]: unknown }>;
    versions?: QuickDraftVersion[];
    adjustmentLayers?: QuickDraftAdjustmentLayer[];
    protectedRanges?: QuickDraftLineRange[];
    layerCache?: QuickDraftLayerCacheEntry[];
    composite?: string;
    currentKey?: string;
    generatedAt?: string;
    discardedKey?: string;
    negative?: string;
    negativeUpdatedAt?: string;
    modelDelivered?: string;
    modelDeliveredAt?: string;
    dumps?: string[];
    pendingDarkroom?: Partial<QuickDraftDarkroomRecord> | Record<string, unknown> | null;
    [key: string]: unknown;
  }

  interface QuickDraftRecord {
    workspace: QuickDraftWorkspace;
    updatedAt?: string;
    sourceMap?: QuickDraftSourceRecord[];
    risks?: unknown;
    brief?: {
      support?: unknown;
      counter?: unknown;
      uncertainty?: unknown;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  }

  interface QuickDraftProjectSlot {
    project: ProjectRecord;
    record: QuickDraftRecord;
  }

  interface QuickDraftWriteDecision {
    canWrite: boolean;
    owner: string;
    path: string;
    reason: string;
    documentId?: string;
  }

  interface QuickDraftActionAvailability {
    available: boolean;
    reason?: string;
  }

  interface QuickDraftActionState {
    preview: QuickDraftActionAvailability;
    develop: QuickDraftActionAvailability;
    [key: string]: unknown;
  }

  interface QuickDraftAsyncTask {
    projectId: string;
    stillOwnsActiveProject(): boolean;
    currentRecord(): QuickDraftRecord | null | undefined;
    commit(
      patch?: QuickDraftWorkspacePatch,
      options?: QuickDraftCommitOptions,
    ): Promise<{ ok: boolean; record?: QuickDraftRecord; reason?: string; error?: string | Error }>;
  }

  interface QuickDraftCommitOptions {
    captureForm?: boolean;
    reason?: string;
    source?: string;
    [key: string]: unknown;
  }

  interface QuickDraftWorkspacePatch {
    workspace?: Partial<Omit<QuickDraftWorkspace, "versions">> & { versions?: Array<Partial<QuickDraftVersion>> };
    darkroom?: Partial<QuickDraftDarkroomRecord>;
    [key: string]: unknown;
  }

  interface QuickDraftOpenOptions {
    focus?: string;
    surface?: string;
    mode?: string;
    displayMode?: string;
    [key: string]: unknown;
  }

  interface QuickDraftPublicApi {
    ensure?(): Promise<unknown>;
    developDocument?(documentId?: string): Promise<boolean>;
    open(options?: QuickDraftOpenOptions): Promise<void>;
    openLightroom?(options?: QuickDraftOpenOptions): Promise<unknown> | unknown;
    render(record?: QuickDraftRecord | null): void;
    request?(stage?: string, options?: QuickDraftRequestOptions): Promise<unknown>;
    askClioTalk?(): Promise<unknown>;
    captureVentText?(text?: string, options?: Record<string, unknown>): Promise<unknown>;
    setVentMode?(enabled?: boolean, options?: Record<string, unknown>): Promise<unknown>;
    clearVentLog?(options?: Record<string, unknown>): Promise<unknown>;
    ventEntryCount?(): number;
    isVentIntakeActive?(): boolean;
    importChatScreenshots?(): Promise<unknown>;
    returnFromWalk?(): Promise<unknown>;
    togglePreview?(): unknown;
    toggleComposite?(): unknown;
    previewMode?(): string;
    displayMode?(): string;
    setDisplayMode?(display?: string): unknown;
    panelVisible?(panel?: string): boolean;
    togglePanel?(panel?: string): unknown;
    isReadOnlySubject?(): boolean;
    isForeignSubject?(): boolean;
    writeDecision?(): QuickDraftWriteDecision;
    noteLightroomClosed?(): void;
    hasDraftSelection?(): boolean;
    hasVersions?(): boolean;
    hasComposite?(): boolean;
    hasNegative?(): boolean;
    hasEnabledLayers?(): boolean;
    lightroomMenuRows?(kind?: string): Array<{ action: string; label: string; checked?: boolean; disabled?: boolean }>;
    syncMenuState?(): void;
    hasInput?(): boolean;
    hasOrganizableMaterial?(): boolean;
    paperSurface?(): string;
    protectSelection?(): Promise<boolean>;
    applyAdjustments?(): Promise<unknown> | unknown;
    develop?(): Promise<unknown> | unknown;
    hasBody?(): boolean;
    hasSubjectBody?(): boolean;
    modelAvailable?(): boolean;
    canPreviewAdjustments?(): boolean;
    canDevelop?(): boolean;
    copyMarkdown?(): Promise<unknown>;
    shareMarkdown?(): Promise<unknown>;
    save?(): Promise<unknown>;
    newDocument?(): Promise<unknown>;
    close?(): unknown;
    share?(): Promise<unknown>;
    collectVentOutline?(): Promise<unknown>;
    adoptFirstImpression?(index?: number): Promise<unknown>;
    startWritingNow?(): unknown;
    runClioTalkAction?(kind?: string, options?: Record<string, unknown>): Promise<unknown>;
    sendToTeachText?(): Promise<unknown>;
    transferQuickDraftToTeachText?(): Promise<unknown>;
    sendQuickDraftToReviewDesk?(): Promise<unknown>;
    saveQuickDraftAsProjectDocument?(): Promise<unknown>;
    getContextSnapshot?(): Record<string, unknown>;
  }

  interface QuickDraftRuntimeApi {
    refs?: { draft?: { value?: string } };
    activeProjectQuickDraft?(options?: { create?: boolean }): QuickDraftProjectSlot | null;
    saveQuickDraft?(state?: Record<string, unknown>): unknown;
    flushPendingQuickDraftCommit?(): Promise<boolean>;
    setQuickDraftStatus?(message?: string, options?: { live?: boolean }): void;
    setSaveState?(state?: string): void;
  }

  interface QuickDraftListenBeat {
    index: number;
    id?: string;
    text: string;
    start: number;
    end: number;
    startOffset?: number;
    endOffset?: number;
    lineStart?: number;
    lineEnd?: number;
    seconds?: number;
    cue?: string;
    [key: string]: unknown;
  }

  interface QuickDraftFinding {
    id?: string;
    type?: string;
    quote: string;
    whyViewerGetsLost?: string;
    minimumChange?: string;
    reason?: string;
    note?: string;
    suggestion?: string;
    beat?: number;
    dismissed?: boolean;
    [key: string]: unknown;
  }

  interface QuickDraftListenApi {
    toggle?(): unknown;
    stopPlayback?(): unknown;
    stepBack?(): unknown;
    stepForward?(): unknown;
    markLost?(): unknown;
    togglePartner?(): unknown;
    isPartnerListening?(): boolean;
    exportSrt?(): unknown;
    exportShotList?(): unknown;
    isPlaying?(): boolean;
    isRehearsing?(): boolean;
    voiceRows?(): Array<{ label: string; action: string; checked?: boolean }>;
    renderQuickDraftListenView?(): void;
    renderQuickDraftFindings?(): void;
    setQuickDraftFindings?(findings: QuickDraftFinding[], keep?: string[]): boolean | number;
    jumpToQuickDraftFinding?(index: number): void;
    requestEli5FixOne?(index: number): Promise<unknown>;
    applyQuickDraftEli5Fix?(index?: number): Promise<unknown>;
    adoptSpokenRewording?(index: number): Promise<unknown>;
    startQuickDraftRehearse?(): boolean;
    stopQuickDraftRehearse?(options?: { silent?: boolean }): boolean;
    setQuickDraftListenVoice?(voiceName: string): boolean;
    stop?(): void;
  }

  interface QuickDraftRefs {
    form: HTMLFormElement | null;
    noProject: HTMLElement | null;
    workspace: HTMLElement | null;
    footer: HTMLElement | null;
    status: HTMLElement | null;
    windowTitle: HTMLElement | null;
    titleInput: HTMLInputElement | null;
    titleDisplay: HTMLElement | null;
    settingsSummary: HTMLElement | null;
    stats: HTMLElement | null;
    saveState: HTMLElement | null;
    sourceCount: HTMLElement | null;
    sourceSummary: HTMLElement | null;
    addMaterialMenu: HTMLElement | null;
    tools: HTMLDetailsElement | null;
    deliverMenu: HTMLElement | null;
    shareButton: HTMLButtonElement | null;
    aiCards: HTMLElement | null;
    lengthLabel: HTMLElement | null;
    ventLog: HTMLElement | null;
    chatMaterials: HTMLElement | null;
    stanceCandidates: HTMLElement | null;
    outlineSeed: HTMLElement | null;
    dump: HTMLElement | null;
    restoreDumpButton: HTMLButtonElement | null;
    editorialStrategy: HTMLElement | null;
    materialLedger: HTMLElement | null;
    adoptionTable: HTMLElement | null;
    collectVentButton: HTMLButtonElement | null;
    importChatButton: HTMLButtonElement | null;
    adoptImpressionButton: HTMLButtonElement | null;
    confirmHandsOnButton: HTMLButtonElement | null;
    startWritingButton: HTMLButtonElement | null;
    startState: HTMLElement | null;
    thesis: HTMLTextAreaElement | HTMLInputElement | null;
    sources: HTMLTextAreaElement | null;
    say: HTMLTextAreaElement | HTMLInputElement | null;
    format: HTMLSelectElement | null;
    duration: HTMLSelectElement | null;
    firstDaySubject: HTMLInputElement | null;
    handsOn: HTMLTextAreaElement | null;
    officialMaterials: HTMLTextAreaElement | null;
    officialSummary: HTMLElement | null;
    unavailableSummary: HTMLElement | null;
    audienceSummary: HTMLElement | null;
    firstImpressionStatus: HTMLElement | null;
    draft: HTMLTextAreaElement | null;
    preview: HTMLElement | null;
    lightroom: HTMLElement | null;
    toggleGrainButton: HTMLButtonElement | null;
    toggleCompositeButton: HTMLButtonElement | null;
    saveButton: HTMLButtonElement | null;
    saveProjectDocButton: HTMLButtonElement | null;
    sendTeachTextButton: HTMLButtonElement | null;
    sendReviewButton: HTMLButtonElement | null;
    switchMultiFinderButton: HTMLButtonElement | null;
    useMountedButton: HTMLButtonElement | null;
    support: HTMLElement | null;
    handsOnStatus: HTMLElement | null;
    handsOnCard: HTMLElement | null;
    counter: HTMLElement | null;
    uncertainty: HTMLElement | null;
    risks: HTMLElement | null;
    eli5Bar: HTMLElement | null;
    eli5Enabled: HTMLInputElement | null;
    eli5Baseline: HTMLSelectElement | null;
    eli5BaselineWrap: HTMLElement | null;
    eli5Actions: HTMLElement | null;
    eli5Candidate: HTMLElement | null;
    sourceMap: HTMLElement | null;
    shelfTitle: HTMLElement | null;
    versionsList: HTMLElement | null;
    protectState: HTMLElement | null;
    stackState: HTMLElement | null;
    intakeWell: HTMLElement | null;
    bodySurface: HTMLElement | null;
    displayButtons: NodeListOf<HTMLElement> | HTMLElement[] | null;
  }

  interface QuickDraftRequestOptions {
    taskKind?: string;
    announceUser?: boolean;
    [key: string]: unknown;
  }

  interface QuickDraftRequestState extends AbortController {
    quickDraftTimer?: ReturnType<typeof setTimeout> | null;
    aborted?: boolean;
  }

  interface QuickDraftSourceRecord {
    id: string;
    kind?: string;
    title?: string;
    label?: string;
    text: string;
    fileName?: string;
    sourceKind?: string;
    platform?: string;
    [key: string]: unknown;
  }

  interface QuickDraftCompositeState {
    text: string;
    ready: boolean;
    stale: boolean;
    proof: boolean;
    [key: string]: unknown;
  }

  interface QuickDraftGrainBlock {
    start: number;
    end: number;
    text: string;
    isContent: boolean;
    tokens: string[];
  }

  interface QuickDraftGrainBodyModel {
    tokens: string[];
    blocks: QuickDraftGrainBlock[];
  }

  interface QuickDraftGrainChain {
    versions: string[];
    indexes: number[];
    passes: number;
  }

  interface QuickDraftGrainRun {
    text: string;
    generation: number;
    source: "author" | "model";
  }

  interface QuickDraftGrainCell {
    text: string;
    source: "author" | "model";
    generation: number;
    start: number;
    end: number;
    line: number;
    index?: number;
    parts?: Array<{ generation: number; text: string }>;
  }

  interface QuickDraftGrainHistogramBucket {
    from: number;
    to: number;
    total: number;
    model: number;
  }

  interface QuickDraftGrainHistogram {
    buckets: QuickDraftGrainHistogramBucket[];
    count: number;
    peak: number;
    shortest: number;
    longest: number;
    median: number;
    spread?: number;
  }

  interface QuickDraftGrainFrame {
    marks: Array<{ fits: boolean; length: number; running: number }>;
    total: number;
    target: number;
    inside: number;
    over: number;
    edge: number;
  }

  interface QuickDraftLayerCacheInstance {
    entries(): QuickDraftLayerCacheEntry[];
    get?(key: string): string | undefined;
    set?(key: string, entry: QuickDraftLayerCacheEntry): void;
  }

  interface QuickDraftDarkroomCompareState {
    on: boolean;
    mode: string;
    sourceId: string;
    [key: string]: unknown;
  }

  interface QuickDraftLightroomSubject {
    projectId?: string;
    documentId?: string;
    name?: string;
    title?: string;
    file?: ProjectFileRecord;
    [key: string]: unknown;
  }

  interface DeskSpeechRecognitionResultEvent {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; [index: number]: { transcript: string } | undefined }>;
  }

  interface DeskSpeechRecognitionErrorEvent {
    error: string;
  }

  interface DeskSpeechRecognition {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    onstart: (() => void) | null;
    onresult: ((event: DeskSpeechRecognitionResultEvent) => void) | null;
    onerror: ((event: DeskSpeechRecognitionErrorEvent) => void) | null;
    onend: (() => void) | null;
    start(): void;
    stop(): void;
    abort?(): void;
  }

  interface Window {
    AISystem6QuickDraftDarkroom?: Record<string, unknown>;
  }
}

declare global {
  // --- The Quick Draft tracks view's seam (stack plan P3) ---------------------
  // windows/quick-draft-tracks is the 兴趣／内容／并排 view inside 文字亮室; the
  // sibling Quick Draft modules (still classic) provide these globals.
  function normalizeQuickDraftVersion(entry?: unknown, index?: number): QuickDraftVersion;
  function quickDraftFailureMessage(error: unknown): string;
  function quickDraftMarkdownHtml(text?: string, record?: QuickDraftRecord | null): string;
  function syncQuickDraftPreviewButtons(active?: boolean): void;
}

declare global {
  // --- The remaining Quick Draft modules' seam (stack plan P3) ---------------
  const BILI_DYNAMIC_FORMAT: string;
  const FIRST_DAY_FORMAT: string;
  const HANDS_ON_REVIEW_FORMAT: string;
  function adjustmentLayersSnapshot(record?: QuickDraftRecord | null): QuickDraftAdjustmentLayer[];
  function adjustmentStrengthPromptLine(strength?: number, zh?: boolean): string;
  function blankQuickDraft(): QuickDraftRecord;
  function blankQuickDraftWorkspace(): QuickDraftWorkspace;
  function captureVentText(
    text?: string,
    options?: Record<string, unknown>,
  ): Promise<{ captured: boolean; strategyCaptured: boolean; count: number } | false>;
  function cleanMingmingQuickDraftBody(markdown?: string): string;
  function discardLightroomComposite(): Promise<boolean>;
  function durationLabel(value?: string, format?: string): string;
  function effectiveRouteFormat(format?: string): string;
  const emptyBrief: { support: string; counter: string; uncertainty: string; risks: string };
  function firstDaySeedValues(data?: Record<string, string>): string[];
  function firstDaySnapshot(): Record<string, string>;
  function firstDayThesisText(data?: Record<string, string>): string;
  function formatLabel(value?: string): string;
  function formatQuickDraftSourcesForMingming(sources?: QuickDraftSourceRecord[]): string;
  function hasMeaningfulDraftChange(previous?: string, next?: string): boolean;
  function hasRecordedNegative(record?: QuickDraftRecord | null): boolean;
  function hasStrategyReportValue(strategyReport?: Partial<QuickDraftStrategy> | null): boolean;
  function humanAnchorSnapshot(record?: QuickDraftRecord | null): string;
  function intakeSnapshot(record?: QuickDraftRecord | null): QuickDraftIntake;
  function isHandsOnReviewFormat(format?: string): boolean;
  function isLaunchDayFormat(format?: string): boolean;
  function lastLightroomDevelopVersion(record?: QuickDraftRecord | null): QuickDraftVersion | null;
  function launchDaySubtype(format?: string): string;
  function looksLikePlaceholderDraft(text?: string): boolean;
  function meaningfulFirstDayTitle(title?: string): string;
  function modelProtectedRanges(record?: QuickDraftRecord | null): QuickDraftLineRange[];
  function normalizeAnnotations(value?: unknown, legacy?: unknown): QuickDraftAnnotations;
  function normalizeChatMaterial(entry?: unknown, index?: number): QuickDraftChatMaterial;
  function normalizeDuration(value?: unknown, format?: string): string;
  function normalizeIntake(value?: unknown, legacy?: unknown): QuickDraftIntake;
  function normalizeQuickDraftRecord(value?: unknown): QuickDraftRecord;
  function normalizeQuickDraftWorkspace(value?: unknown, legacy?: unknown): QuickDraftWorkspace;
  function normalizeScenario(value?: unknown, fallback?: string): string;
  function normalizeStrategy(value?: unknown, legacy?: unknown): QuickDraftStrategy;
  function normalizeVentEntry(entry?: unknown, index?: number): QuickDraftVentEntry;
  function presentQuickDraftModelFailure(error: unknown, context?: Record<string, unknown>): void;
  function printLightroomComposite(): Promise<boolean>;
  function protectedRangesSnapshot(record?: QuickDraftRecord | null): QuickDraftLineRange[];
  function quickDraftContextSnapshot(record?: QuickDraftRecord | Record<string, unknown>): {
    title: string;
    body: string;
    setup: Record<string, unknown>;
    intake: Record<string, unknown>;
    annotations: Record<string, unknown>;
    materials: unknown[];
    strategy: Record<string, unknown>;
    projectDocId: string;
    [field: string]: unknown;
  };
  function quickDraftDocumentMarkdown(record?: QuickDraftRecord | null): string;
  function quickDraftEli5PromptBody(id?: string): string;
  function quickDraftGrainRuns(anchorText?: string, bodyText?: string): QuickDraftGrainRun[];
  function quickDraftMaterialsForModel(materials?: QuickDraftChatMaterial[]): Array<Record<string, unknown>>;
  function renderQuickDraftGrain(): void;
  function renderQuickDraftReadingView(): void;
  function renderQuickDraftTrackPaper(): void;
  function requestQuickDraft(stage?: string, options?: QuickDraftRequestOptions): Promise<boolean>;
  function resetQuickDraftTrack(): void;
  function saveLightroomVersion(): Promise<boolean>;
  function setVentMode(
    enabled?: boolean,
    options?: Record<string, unknown>,
  ): Promise<{ ok: boolean; active: boolean; count: number } | false>;
  function strategySnapshot(record?: QuickDraftRecord | null): QuickDraftStrategy;
  function toggleQuickDraftPreview(): void;
  function undoLightroomDevelop(): Promise<boolean>;
}

declare global {
  interface Window {
    AISystem6PasteMarkdown?: {
      pasteShiftLineRanges(
        ranges: QuickDraftLineRange[],
        shift: number | { delta?: number; [key: string]: unknown },
      ): QuickDraftLineRange[];
      [member: string]: unknown;
    };
    buildProjectCdPrintHtml?: (
      item: { title?: string; body?: unknown; [key: string]: unknown },
      options?: { wordExport?: boolean; documentModel?: ParsedMarkdownDocument | null },
    ) => string;
  }
}

declare global {
  function clearVentLog(options?: Record<string, unknown>): Promise<boolean>;
  function noteLightroomClosed(): void;
}

// The seam namespaces a TypeScript window reaches the classic desk through
// (P4 pre-B). Their bare globals are gone; each member keeps the signature the
// global function used to have.
declare global {
  interface Window {}

  // --- The App Bridge host's seam (P4 pre batch 10) ---------------------------
  // windows/app-bridge-host/host.ts reads these desk namespaces through one
  // cast of window (several are declared above with narrower shapes for other
  // windows). Values that cross the frame boundary are the app's JSON, so the
  // records stay loose; the calls are the ones the host makes.
  type AppBridgeLoose = Record<string, unknown>;
  interface AppBridgeHostDesk {
    AISystem6StoragePort: {
      appState: {
        get(groupId: string, key: string): Promise<unknown>;
        getMany(groupId: string, keys: string[]): Promise<Record<string, unknown>>;
        keys(groupId: string): Promise<string[]>;
        put(groupId: string, key: string, value: unknown): Promise<unknown>;
        putMany(groupId: string, entries: { key: string; value: unknown }[]): Promise<unknown>;
        delete(groupId: string, key: string): Promise<unknown>;
      };
      legacyAppRecord(source: unknown): unknown;
      legacyAppDatabaseExists(name: unknown): Promise<unknown>;
    };
    AISystem6WriteLease?: { isReadOnly?(): boolean; on?(listener: () => void): unknown };
    AISystem6Theme?: {
      getCommittedTheme?(): string;
      normalizeThemeId?(theme: unknown): unknown;
      hasCapability?(capability: string, themeId?: string): boolean;
    };
    AISystem6PublicAccess?: { hasSession?(): unknown; ensureSession?(): Promise<unknown> };
    AISystem6ApplicationRegistry?: {
      itemKind?(item: unknown): string;
      resolveApplicationForItem?(item: unknown, intent: string): AppBridgeLoose;
      dispatchApplicationIntent?(appId: string, request: Record<string, unknown>): Promise<AppBridgeLoose>;
      applicationObjectAvailability?(id: string, intent: string, appId: string): unknown;
    };
    AISystem6StateStores?: { projects?: { commit?(mutate: (draft: AppBridgeLoose) => void): Promise<unknown> } };
    AISystem6DeskState?: { saveDeskState?(): Promise<boolean> };
    AISystem6MicropolisCtyCodec?: {
      encodeCty(saveData: unknown): Uint8Array;
      decodeCty(bytes: unknown): AppBridgeLoose;
    };
    AISystem6EnsureMicropolisCtyCodec?: () => Promise<unknown>;
    AISystem6AppServices?: Record<string, (params: unknown, context: Record<string, unknown>) => Promise<unknown>>;
    AISystem6EnsureAppServices?: () => Promise<unknown>;
    AISystem6Admissions?: { windowRecord?(name: string): { extracted?: string } | null | undefined };
    AISystem6OptionalApps?: { withheld?: string[] };
    AISystem6NativeShell?: { excludedApps?: string[] };
    AISystem6RunReceipts?: Record<string, AppBridgeLoose>;
    AISystem6SideAskAnchors?: Record<
      string,
      { ask?(source: unknown, context: { windowName: string }): Promise<unknown> }
    >;
    AISystem6AppFrames?: { openWithLaunch?(windowName: string, launch: Record<string, unknown>): Promise<unknown> };
    AISystem6ProjectFilePicker?: {
      pick?(request: { kinds: string[]; multiple: boolean; appId: string }): Promise<unknown>;
    };
    AISystem6AppBridgeHostLoaded?: boolean;
  }

  interface Window {}
}
