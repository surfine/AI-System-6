// Names that a desk module keeps off the global scope but another file still reads by bare name.
// The module exports each one explicitly (window accessor at the top of its wrapper), and the
// declaration is copied from the module's own signature so the type system keeps checking calls.

// apps/desktop/app/features/mingming-lens.js
declare function buildMingmingReviewPrompt({ language, sectionText, fullContext, }?: {
    fullContext?: string | undefined;
    language?: string | undefined;
    sectionText?: string | undefined;
}): string;


// apps/desktop/app/features/project-cd-print.js
declare function projectCdPaperMetrics(): {
    paperCss: "A4" | "Letter";
    widthMm: 210 | 215.9;
    heightMm: 279.4 | 297;
    orientation: string;
    densityClass: string;
    marginMm: 14 | 20;
    fontPt: 10.5 | 11.5;
    lineHeight: 1.42 | 1.58;
    cellPadding: "0.22em 0.35em" | "0.35em 0.5em";
    headingScale: Readonly<{
        1: 1.75;
        2: 1.25;
        3: 1.1;
    }>;
    fontFamilyCss: string;
    wordFontName: string;
    language: string;
};
/**
 * The pages of one document.
 *
 * `documentModel` lets a caller hand in a parse it already has. The Word
 * export does that: the pages the writer looks at and the .docx the button
 * writes must come from the same token stream, and the only way to be sure of
 * that is to parse once and pass the result.
 */
/** @param {any} item @param {{ wordExport?: boolean, documentModel?: any }} [options] @returns {any} */
declare function buildProjectCdPrintHtml(item: any, { wordExport, documentModel }?: {
    wordExport?: boolean;
    documentModel?: any;
}): any;
declare function printSelectedProjectCdPdf(): boolean;

// apps/desktop/app/core/persistence-status.js
/** @type {any} */
declare let nextstepFinderPreferences: any;
/** @type {Map<string, string>} */
declare const storageSnapshotCache: Map<string, string>;
/** @type {Map<string, Map<string, DeskFingerprintEntry>>} */
declare const storageRecordFingerprintCache: Map<string, Map<string, DeskFingerprintEntry>>;
declare let deskPersistenceWritable: boolean;
/** @returns {ControlStripState} */
declare function defaultControlStripState(): ControlStripState;
declare function getControlStripState(): ControlStripState;
/** @param {Partial<ControlStripState>} [patch] */
declare function setControlStripState(patch?: Partial<ControlStripState>): ControlStripState;
/** @param {...(string | null | undefined | (string | null | undefined)[])} tasks */
declare function scheduleRenderTasks(...tasks: (string | null | undefined | (string | null | undefined)[])[]): void;
/** @param {{ projectLabels?: boolean, projectReferences?: boolean, mountedTextDisk?: boolean, readerTabs?: boolean, menuState?: boolean }} [options] */
declare function scheduleWorkspaceRender(options?: {
    projectLabels?: boolean;
    projectReferences?: boolean;
    mountedTextDisk?: boolean;
    readerTabs?: boolean;
    menuState?: boolean;
}): void;
declare function scheduleStatusRender(): void;
/**
 * @param {string} [kind]
 * @param {unknown} [recordId]
 */
declare function markDeskDirty(kind?: string, recordId?: unknown): void;
/**
 * @param {string} kind
 * @param {unknown} recordId
 */
declare function markDeskDeleted(kind: string, recordId: unknown): void;
declare function markActiveProjectDirty(): void;
/**
 * A commit that could not put its own change back is not a lost edit: the
 * text is on screen and the disk does not have it. Keep it visible and keep
 * it refused rather than reporting a save that did not happen.
 * @param {{ target: any[], id: string, kind: string }[]} kept
 */
declare function noteUnwithdrawnDeskChanges(kept: {
    target: any[];
    id: string;
    kind: string;
}[]): void;
declare function settingsSnapshotPayload(): {
    nextstepFinder: any;
    endpoint: string;
    localProvider: string;
    localLmStudioConnectionEnabled: boolean;
    model: string;
    modelFieldInputMode: string;
    chatModel: string;
    localModelReady: boolean;
    searchProvider: string;
    timeMachineProvider: string;
    importerMode: string;
    ocrEngine: string;
    guestAgents: Record<string, unknown>;
    mcpServers: Record<string, unknown>;
    mcpDeskId: string;
    contextLength: string;
    contextLengthByModel: Record<string, unknown>;
    contextLengthUserOverrides: Record<string, unknown>;
    contextMaxByModel: Record<string, {
        max: number;
        source?: string;
    }>;
    compressedConversationMemory: any;
    embeddingModel: string;
    remember: boolean;
    modernFonts: boolean;
    classicLineIcons: boolean;
    theme: any;
    liquidTintLevel: number;
    soundEffects: boolean;
    menuClock: boolean;
    showUnmountedDisks: boolean;
    keepScreenAwake: boolean;
    pauseAudioInBackground: boolean;
    controlStrip: boolean;
    controlStripState: ControlStripState;
    controlStripCollapsed: boolean;
    performanceMeter: boolean;
    clioWebSearch: boolean;
    showResetSystemMenu: boolean;
    language: string;
    writerMode: boolean;
    projectMounted: boolean;
    clioOnboardingCompleted: boolean;
    aboutStartup: {
        [field: string]: any;
        show: boolean | null;
        shows: number;
    };
    clioProviderPreference: string;
    multiFinderSwitcherHintSeen: boolean;
    writingBell: {
        mode: string;
        durations: {
            work: number;
            break: number;
        };
        remaining: number;
        running: boolean;
        endsAt: number;
    };
    alarmClock: {
        mode: string;
        expanded: boolean;
        enabled: boolean;
        alarmTime: string;
        lastTriggered: string;
    } | null;
    puzzle: {
        tiles: number[];
        moves: number;
    };
    pageSetup: {
        paper: string;
        orientation: string;
        density: string;
    };
    notePadText: string;
    notePadPages: {
        text: string;
        from: null;
    }[];
    notePadPageIndex: number;
    notePadDestination: string;
    todoDaItems: {
        id?: string;
        text?: string;
        done?: boolean;
        doneAt?: string | null;
        createdAt?: string;
        projectId?: string;
        projectName?: string;
    }[];
    stickies: Record<string, unknown>[];
    stickiesMigrated: boolean;
    systemNotifications: {
        id: string;
        message: string;
        messageKey: string;
        messageArgs: unknown[];
        createdAt: string;
        state: string;
        windowName: string;
        actionId: string;
        actionLabel: string;
        actionLabelKey: string;
        actionLabelArgs: unknown[];
    }[];
    projectCdItems: any[];
    clipboardText: string;
    clipboardSource: string;
    clipboardUpdatedAt: string;
    clipboardTranslationText: string;
    clipboardTranslationSourceText: string;
    clipboardTranslationLanguage: string;
    clipboardTranslationCreatedAt: string;
    clipboardTranslationModel: string;
    activeProjectId: string | null;
    startupProjectId: string | null;
    startupProjectPinned: boolean;
    workspaceProfile: string;
    startupEnvironment: string;
    startupOpenMode: string;
    startupSelectedApplicationAction: string;
    startupSelectedApplicationName: string;
    startupOpenedWindowNames: any;
    windowViewModes: any;
    excludedContextKeys: any[];
};
declare function saveLocalApiTokenForSession(): void;
/** @param {readonly (DeskRecord | null | undefined)[]} [items] */
declare function collectionVersion(items?: readonly (DeskRecord | null | undefined)[]): string;
/**
 * @param {string} name
 * @param {unknown} signature
 */
declare function shouldSkipRender(name: string, signature: unknown): boolean;
declare function switchLanguage(): Promise<void>;
declare function noteWorkingProgress(): void;
declare function flushWorkingProgress(): void;
declare function scheduleSettingsSave(): void;
/** @param {string} [name] */
declare function setControlTab(name?: string): void;
declare function wireControlTabs(): void;
declare function refreshControlPanelModels(): Promise<void | null>;
/** @param {{ automatic?: boolean }} [options] */
declare function findLmStudioModels(options?: {
    automatic?: boolean;
}): Promise<void>;
declare function loadSelectedLmStudioModel(): Promise<void>;
declare function setupLocalLmStudioModel(): Promise<void>;
declare function deskCollectionDefinitions(): {
    key: string;
    storeName: any;
    items: any[];
}[];
/**
 * @param {string} kind
 * @param {DeskRecord} item
 * @param {number} index
 * @returns {IDBValidKey}
 */
declare function deskRecordIdentity(kind: string, item: DeskRecord, index: number): IDBValidKey;
/**
 * @param {unknown} item
 * @returns {string}
 */
declare function deskRecordFingerprint(item: unknown): string;
declare const trustedKeys: string[];
/**
 * @param {DeskCollectionDefinition} definition
 * @returns {DeskCollectionPlan}
 */
declare function deskCollectionPlan(definition: DeskCollectionDefinition): DeskCollectionPlan;
declare let standingDeskRecordConflict: boolean;
declare function isDeskRecordConflictStanding(): boolean;
declare function persistDeskState(): Promise<boolean>;
declare function updateClock(): void;
/** @param {() => void} listener @returns {() => void} */
declare function subscribeSystemClock(listener: () => void): () => void;
/** Start the clock: paint now, then once per displayed minute. */
declare function startSystemClock(): number;
declare function formatSystemClockTime(now?: Date): string;
declare function renderSystemClock(now?: Date): void;
declare function updateMenuStatus(): void;
declare function loadAppVersion(): Promise<void>;
declare function renderAboutMacintosh(): void;
declare function renderCloudStatePanel(): void;
declare function renderSystemStatus(): void;
/** @param {Date} [date] */
declare function formatNotificationTime(date?: Date): string;
/** @param {string} state */
declare function notificationStateLabel(state: string): any;
declare function updateNotificationIndicator(): void;
declare function syncNotificationClearControl(): void;
/** @param {SystemNotification | undefined} item */
declare function renderSystemNotificationText(item: SystemNotification | undefined): any;
/** @param {SystemNotification | undefined} item */
declare function renderSystemNotificationActionLabel(item: SystemNotification | undefined): any;
/**
 * @param {unknown} message
 * @param {SystemNotificationOptions} [options]
 * @returns {string}
 */
declare function pushSystemNotification(message: unknown, options?: SystemNotificationOptions): string;
/** @param {string} id */
declare function openSystemNotification(id: string): void;
declare function clearSystemNotifications(): void;
/** @param {string} message */
declare function markActiveLongTaskFailed(message: string): string;
declare function syncStatusHost(): void;
declare function clearStatus(): void;
/**
 * @param {unknown} action
 * @param {string} reasonKey
 */
declare function announceRefusedCommand(action: unknown, reasonKey: string): any;
/**
 * @param {unknown} text
 * @param {{ notify?: boolean, state?: string, windowName?: string, actionLabel?: string, actionLabelKey?: string }} [options]
 */
declare function setStatus(text: unknown, options?: {
    notify?: boolean;
    state?: string;
    windowName?: string;
    actionLabel?: string;
    actionLabelKey?: string;
}): void;
/**
 * @param {unknown} content
 * @param {TeachTextInsertMeta} [meta]
 */
declare function insertIntoTeachText(content: unknown, meta?: TeachTextInsertMeta): boolean;
/**
 * @param {string} key
 * @param {string} [statusText]
 */
declare function beginLongTask(key: string, statusText?: string): boolean;
/** @param {string} key */
declare function endLongTask(key: string): boolean;
declare function getLongTaskSignal(): AbortSignal | undefined;
/** @param {unknown} error */
declare function isAbortError(error: unknown): boolean;
/** @param {unknown} error */
declare function friendlyErrorDetail(error: unknown): any;
/**
 * @param {unknown} error
 * @param {string} taskLabel
 */
declare function reportWritingRouteModelFailure(error: unknown, taskLabel: string): void;
/**
 * @param {unknown} error
 * @param {{ status?: number, statusText?: string } | null} [response]
 * @returns {string}
 */
declare function classifyLmStudioError(error: unknown, response?: {
    status?: number;
    statusText?: string;
} | null): string;
/** @param {Response} response */
declare function readChatJson(response: Response): Promise<any>;


// apps/desktop/app/core/config.js
/** @param {any[]} args @returns {any} */
declare function tr(...args: any[]): any;
/**
 * @param {any} [src]
 * @returns {any}
 */
declare function lazyScriptUrl(src?: any): any;
/**
 * @param {any} [src]
 * @returns {any}
 */
declare function loadClassicScriptOnce(src?: any): any;
/**
 * @param {any} [href]
 * @returns {any}
 */
declare function loadStylesheetOnce(href?: any): any;
/**
 * @param {any} [flag]
 * @param {any} [sources]
 * @param {any} [resolveData]
 * @param {any} [stylesheets]
 * @returns {any}
 */
declare function createLazyModuleLoader(flag?: any, sources?: any, resolveData?: any, stylesheets?: any): any;
declare const ensureOutlineClaimModule: any;
declare const ensureMarkdownParser: any;
declare const ensurePromptFilesData: any;
/**
 * @param {any} [language]
 * @returns {Promise<any>}
 */
declare function ensureLanguageFor(language?: any): Promise<any>;
declare const ensureWritingFlowHelpData: any;
declare const ensureSystemConceptsData: any;
declare const ensureOdf: any;
declare function clioTalkAgentModeActive(): boolean;
declare function restoreClioTalkAgentModeSelection(): boolean;
declare const ensureMingmingHandoffReviewModule: any;
declare const ensureCoverGlassModule: any;
declare const ensureLiquidCoverCutoutModule: any;
declare const ensureAppHost: any;
/**
 * @param {string} name
 * @param {Element | null | undefined} slot
 * @param {any} props
 */
declare function paintDeskIsland(name: string, slot: Element | null | undefined, props: any): void;
/**
 * @param {any} [route]
 * @returns {any}
 */
declare function ensureSharedProjectDiskModule(route?: any): any;
declare const failedLazyCommandActions: Map<any, any>;
/**
 * @param {any} [path]
 * @param {any} [loadedFlag]
 * @returns {any}
 */
declare function ensureLazySystemModule(path?: any, loadedFlag?: any): any;
declare function ensureFinderObjectsModule(): any;
declare function ensureFinderSpaceModule(): any;
declare function ensureFinderOpsModule(): any;
declare function ensureFinderMenusModule(): any;
declare function ensureFullscreenSpaceModule(): any;
declare function ensureNativeBinariesModule(): any;
declare function ensureClioWorksLedgerModule(): any;
declare function ensureOfficeNewModule(): any;
declare function ensureUnifiedSpecContractsModule(): any;
declare function ensureChatContextCapabilitiesModule(): any;
declare function ensureDeviceModelModule(): any;
declare function ensureChatCompactionModule(): any;
declare function ensureChatCachePolicyModule(): any;
declare function ensureChatRunDetailsModule(): any;
declare function ensureClioChartContextModule(): Promise<any>;
declare const ensureClioChartWorkbookToolsLoaded: any;
declare function ensureOpenQuestionsModule(): any;
declare function ensureClioStageAuditModule(): any;
declare function ensureDocMapModule(): any;
/**
 * @param {any} [label]
 * @param {any} [ensureModule]
 * @returns {Promise<any>}
 */
declare function ensureLazyModuleForUserAction(label?: any, ensureModule?: any): Promise<any>;
/**
 * @param {any} [callback]
 * @returns {any}
 */
declare function withDocMap(callback?: any): any;
declare function ensureScriptingModule(): any;
declare function ensureControlStripModulesModule(): any;
/**
 * @param {any} [options]
 * @returns {any}
 */
declare function applyControlStripState(options?: any): any;
/**
 * @param {any} [callback]
 * @returns {any}
 */
declare function withScripting(callback?: any): any;
/**
 * @param {any} [reason]
 * @returns {any}
 */
declare function scheduleDesktopMaintenance(reason?: any): any;
/**
 * @param {any} [messages]
 * @param {any} [options]
 * @returns {any}
 */
declare function withMarkdownModelMessages(messages?: any, options?: any): any;
declare const ensureProjectBackupExportData: any;
declare const ensureFileImportExtractors: any;

// apps/desktop/app/features/draft-desk.js
/** @type {Record<string, any>} */
declare const refs: Record<string, any>;
declare let bound: boolean;
/** @type {any} */
declare let saveTimer: any;
/** @type {{ projectId: string } | null} */
declare let pendingQuickDraftCommit: {
    projectId: string;
} | null;
declare function beginQuickDraftRequest(): AbortController & {
    quickDraftTimer?: ReturnType<typeof setTimeout> | null;
};
/**
 * @param {any} [controller]
 * @returns {any}
 */
declare function settleQuickDraftRequest(controller?: any): any;
/**
 * @param {any} [error]
 * @param {any} [controller]
 * @returns {any}
 */
declare function quickDraftRequestTimedOut(error?: any, controller?: any): any;
declare let quickDraftDisplayMode: string;
declare function $(...args: any[]): any; // no emitted declaration
declare function collectRefs(): void;
declare function projectQuickDraft(projectId?: string | null, { create }?: {
    create?: boolean | undefined;
}): {
    project: any;
    record: any;
} | null;
/**
 * @param {any} [scenario]
 * @returns {any}
 */
declare function activeDraftDeskPreset(scenario?: any): any;
declare function currentAnnotations(): any;
/**
 * @param {any} [record]
 * @returns {any}
 */
declare function quickDraftSetupSnapshot(record?: any): any;
declare function refreshQuickDraftSelectControls(): void;
/**
 * @param {any} [record]
 * @param {any} [projectId]
 * @returns {any}
 */
declare function darkroomTargetDocumentId(record?: any, projectId?: any): any;
/**
 * @param {any} [record]
 * @param {any} [projectId]
 * @returns {any}
 */
declare function darkroomLayersOf(record?: any, projectId?: any): any;
/**
 * @param {any} [projectId]
 * @param {any} [patch]
 * @param {any} [options]
 * @returns {Promise<any>}
 */
declare function commitQuickDraftForProject(projectId?: any, patch?: any, options?: any): Promise<any>;
declare function saveQuickDraft(patch?: {}, { announce }?: {
    announce?: boolean | undefined;
}): any;
/** @param {any} message @param {{ live?: boolean }} [options] */
declare function setQuickDraftStatus(message: any, { live }?: {
    live?: boolean;
}): void;
declare function quickDraftModelAvailable(): boolean;
declare function quickDraftConnectedModelName(): string;
/**
 * @param {any} [record]
 * @returns {any}
 */
declare function quickDraftInteractionState(record?: any): any;
declare function syncQuickDraftAiAvailability(): void;
/** @type {any} */
declare let lightroomSubject: any;
declare function lightroomSubjectFile(): any;
declare function lightroomSubjectIsOwnDraft(): boolean;
declare function lightroomIsReadOnly(): boolean;
declare function lightroomForeignSubject(): boolean;
/**
 * @param {any} [decision]
 * @returns {any}
 */
declare function lightroomWriteNotice(decision?: any): any;
/**
 * @param {any} [documentId]
 * @returns {Promise<any>}
 */
declare function developDocument(documentId?: any): Promise<any>;
declare function hasQuickDraftSelection(): any;
/**
 * @param {any} [kind]
 * @returns {any}
 */
declare function lightroomMenuRows(kind?: any): any;
declare function syncLightroomMenuState(): void;
declare function clearLightroomSubject(): void;
/** @param {any} labelKey @param {{ model?: string }} [options] */
declare function noteLightroomReceipt(labelKey: any, { model }?: {
    model?: string;
}): void;
declare function openLightroomWindow(): Promise<void>;
declare function renderLightroomSubject({ force }?: {
    force?: boolean | undefined;
}): void;
declare function closeLightroomWindow(): void;
/**
 * @param {any} [selector]
 * @returns {any}
 */
declare function quickDraftQuery(selector?: any): any;
/**
 * @param {any} [selector]
 * @returns {any}
 */
declare function quickDraftQueryAll(selector?: any): any;
/**
 * @param {any} [record]
 * @returns {any}
 */
declare function quickDraftPhase(record?: any): any;
declare function applyQuickDraftPaperSurface(): any;
/**
 * @param {any} [record]
 * @param {any} [hasBody]
 * @returns {any}
 */
declare function syncQuickDraftPrimaryAction(record?: any, hasBody?: any): any;
/**
 * @param {any} [record]
 * @returns {any}
 */
declare function updateQuickDraftShellState(record?: any): any;
/**
 * @param {any} [source]
 * @returns {any}
 */
declare function syncQuickDraftEli5Ui(source?: any): any;
/**
 * @param {any} [nextLens]
 * @returns {Promise<any>}
 */
declare function updateQuickDraftEli5Lens(nextLens?: any): Promise<any>;
/**
 * @param {any} [isBusy]
 * @returns {any}
 */
declare function setBusy(isBusy?: any): any;
/**
 * @param {any} [options]
 * @returns {any}
 */
declare function closeQuickDraftDrawer(options?: any): any;
declare function quickDraftUsesDrawerLayout(): boolean;
/**
 * @param {any} [panel]
 * @returns {any}
 */
declare function quickDraftPanelActionable(panel?: any): any;
/**
 * @param {any} [panel]
 * @returns {any}
 */
declare function quickDraftPanelVisible(panel?: any): any;
/**
 * @param {any} [panel]
 * @returns {any}
 */
declare function toggleQuickDraftPanel(panel?: any): any;
declare function focusQuickDraftPaper(): void;
/** @type {any} */
declare let lightroomPeekFrame: any;
declare function bind(): void;
/**
 * @param {any} [projectId]
 * @returns {Promise<any>}
 */
declare function ensureDarkroomReady(projectId?: any): Promise<any>;

/**
 * @param {any} [file]
 * @param {any} [depth]
 * @returns {any}
 */
declare function resolveAliasTarget(file?: any, depth?: any): any;
/**
 * @param {any} [file]
 * @returns {Promise<any>}
 */
declare function replaceAliasWithOriginal(file?: any): Promise<any>;

// apps/desktop/app/features/reader.js
/**
 * @param {any} [markdown]
 * @returns {any}
 */
declare function readerHasMarpFrontmatter(markdown?: any): any;
declare function describeReaderAskScope(): {
    ready: boolean;
    object?: undefined;
    range?: undefined;
} | {
    ready: boolean;
    object: any;
    range: any;
};
declare function openCurrentReaderInClioStage(): Promise<void>;
/**
 * @param {any} [fileName]
 * @returns {any}
 */
declare function readerVideoTranscriptSource(fileName?: any): any;
declare const readerPdfSources: Map<any, any>;
declare const readerIworkSources: Map<any, any>;
/** @type {any} */
declare let readerPendingJump: any;
declare function releaseReaderPages(): void;
/**
 * @param {any} [page]
 * @returns {Promise<any>}
 */
declare function syncReaderPagesView(page?: any): Promise<any>;
/**
 * @param {any} [urlArg]
 * @returns {Promise<any>}
 */
declare function fetchReaderPage(urlArg?: any): Promise<any>;
/**
 * @param {any} [url]
 * @returns {Promise<any>}
 */
declare function readerRenderedArticle(url?: any): Promise<any>;
declare function promptReaderFileImport(): void;
/**
 * @param {any} [fileName]
 * @returns {any}
 */
declare function createReaderFileDocumentTab(fileName?: any): any;
/**
 * @param {any} [tabId]
 * @returns {Promise<any>}
 */
declare function openReaderFileDocumentTab(tabId?: any): Promise<any>;
/**
 * @param {any} [tabId]
 * @returns {any}
 */
declare function openReaderDocumentTab(tabId?: any): any;
/**
 * @param {any} [fileNames]
 * @returns {any}
 */
declare function closeReaderFileDocumentTabs(fileNames?: any): any;
/**
 * @param {any} [event]
 * @returns {any}
 */
declare function readerCanAcceptDrop(event?: any): any;
/**
 * @param {any} [event]
 * @returns {any}
 */
declare function readerDropEffect(event?: any): any;
/**
 * @param {any} [event]
 * @returns {any}
 */
declare function handleReaderDrop(event?: any): any;
/**
 * @param {any} [page]
 * @returns {any}
 */
declare let readerSelectionReceipt: string;
declare function clipReaderSelectionWithTranslation(): Promise<void>;
/**
 * @param {any} [event]
 * @returns {Promise<any>}
 */
declare function askReaderQuestion(event?: any): Promise<any>;
declare function sendReaderCopyToManuscript(): Promise<void>;


// apps/desktop/app/features/translation.js
declare let selectedStyleSectionIndex: number;
/**
 * @param {any} [language]
 * @returns {any}
 */
declare function languageDisplayName(language?: any): any;
declare function updateTeachTextTranslateButton(): void;
/** @param {any} text @param {any} targetLanguage @param {{ preserveMarkdown?: boolean, title?: string, chunk?: boolean, onProgress?: ((text: any) => void) | null }} [options] @returns {Promise<any>} */
declare function translateTextWithLocalModel(text: any, targetLanguage: any, { preserveMarkdown, title, chunk, onProgress }?: {
    preserveMarkdown?: boolean;
    title?: string;
    chunk?: boolean;
    onProgress?: ((text: any) => void) | null;
}): Promise<any>;
/**
 * @param {any} [index]
 * @returns {any}
 */
declare function jumpToStyleFinding(index?: any): any;
/**
 * @param {any} [index]
 * @returns {any}
 */
declare function copyStyleFinding(index?: any): any;
/**
 * @param {any} [text]
 * @param {any} [limit]
 * @returns {any}
 */
declare function clampPrintToAiText(text?: any, limit?: any): any;
/**
 * @param {any} [mode]
 * @returns {Promise<any>}
 */
declare function printTeachTextToAi(mode?: any): Promise<any>;
declare function praiseReviewDeskText(): Promise<void>;
declare function reviewSectionAsMingming(): Promise<void>;
/**
 * @param {any} [documentKey]
 * @returns {Promise<any>}
 */
declare function openSystemFolderDocument(documentKey?: any): Promise<any>;

// apps/desktop/app/features/scrapbook.js
/** @param {any} scrap @param {{ updateTitle?: boolean }} [options] @returns {any} */
declare function refreshScrapMetadata(scrap: any, { updateTitle }?: {
    updateTitle?: boolean;
}): any;
/**
 * @param {any} [scrap]
 * @returns {any}
 */
declare function scrapDocumentText(scrap?: any): any;
/**
 * @param {any} [list]
 * @returns {any}
 */
declare function migrateMachineClipBodies(list?: any): any;
/**
 * A scrap that is already on disk was just written to again.
 *
 * Scrapbook edits are in-place updates of an existing record, and a save plan
 * that trusts the writers instead of scanning every record only carries what
 * the writers named. Editing a scrap, appending a clip to one, and keeping a
 * model's reading all go through here so none of them depends on the scan.
 */
/**
 * @param {any} [scrap]
 * @returns {any}
 */
declare function noteScrapChanged(scrap?: any): any;
/**
 * @param {any} [scrap]
 * @returns {any}
 */
declare function getScrapStack(scrap?: any): any;
/**
 * @param {any} [stack]
 * @returns {any}
 */
declare function scrapStackLabel(stack?: any): any;
/**
 * @param {any} [title]
 * @param {any} [body]
 * @param {any} [options]
 * @returns {any}
 */
declare function createScrap(title?: any, body?: any, options?: any): any;
declare function renderAttachedClips(): void;
declare function toggleClipAttachment(): void;
declare function getSelectedScraps(): any[];
/** @param {{ title?: any, original?: any, translation?: any, language?: any, createdAt?: any, source?: any, model?: any, depth?: number }} args @returns {string} */
declare function bilingualMarkdownSection({ title, original, translation, language, createdAt, source, model, depth }: {
    title?: any;
    original?: any;
    translation?: any;
    language?: any;
    createdAt?: any;
    source?: any;
    model?: any;
    depth?: number;
}): string;
declare function selectedScrapDisplayBody(...args: any[]): any; // no emitted declaration
declare let scrapFilterQuery: string;
declare function scrapbookPageScraps(): any[];
/**
 * @param {any} [selection]
 * @param {any} [selectedText]
 * @param {any} [radius]
 * @returns {any}
 */
declare function getReaderSelectionContext(selection?: any, selectedText?: any, radius?: any): any;
/**
 * @param {any} [scrapId]
 * @returns {any}
 */
declare function moveScrapToTrash(scrapId?: any): any;
/**
 * @param {any} [fileId]
 * @returns {any}
 */
declare function moveFileToTrashById(fileId?: any): any;
/**
 * @param {any} [role]
 * @returns {any}
 */
declare function contextGistRoleLabel(role?: any): any;
/**
 * @param {any} [gist]
 * @param {any} [fallbackReason]
 * @returns {any}
 */
declare function contextGistBudgetText(gist?: any, fallbackReason?: any): any;
/**
 * @param {any} [name]
 * @param {any} [parentId]
 * @returns {any}
 */
declare function ensureFolder(name?: any, parentId?: any): any;
declare function insertScrapIntoPrompt(): void;
declare function runScrapMultiAction(): void;
/**
 * @param {any} [event]
 * @returns {Promise<any>}
 */
declare function askScrapbookQuestion(event?: any): Promise<any>;
declare function sendSelectedScrapsToQuestionSheet(): void;
declare function openSelectedScrapSourceInReader(): Promise<void>;
declare function outlineSelectedScraps(): Promise<void>;
declare function deleteSelectedScrap(): void;
/** @type {any} */
declare let scrapReadingProposal: any;
/**
 * @param {any} scrap
 * @returns {any[]}
 */
declare function scrapPictures(scrap: any): any[];
/**
 * A clip the writer can see but Searcher cannot.
 * @param {any} scrap
 * @returns {boolean}
 */
declare function scrapIsPictureOnly(scrap: any): boolean;
/**
 * @param {any} [files]
 * @returns {Promise<any>}
 */
declare function clipPictureToScrapbook(files?: any): Promise<any>;
declare function clipPictureToScrapbookFromPicker(): void;
declare function readSelectedScrapPicture(): Promise<void>;
declare function keepScrapReadingProposal(): void;
declare function discardScrapReadingProposal(): void;


// apps/desktop/app/features/writing-flow.js
declare function writingStudioExplanationLens(): any;
/**
 * @param {any} [language]
 * @returns {any}
 */
declare function writingStudioEli5Block(language?: any): any;
/**
 * @param {any} [project]
 * @param {any} [options]
 * @returns {any}
 */
declare function resolveWritingTaskGenre(project?: any, options?: any): any;
/**
 * @param {any} [project]
 * @param {any} [options]
 * @returns {any}
 */
declare function resolveWritingEditorialContract(project?: any, options?: any): any;
/**
 * @param {any} [contract]
 * @returns {any}
 */
declare function writingEditorialContractBlock(contract?: any): any;
/**
 * @param {any} [markdown]
 * @param {any} [contract]
 * @returns {any}
 */
declare function validateWritingEditorialLocks(markdown?: any, contract?: any): any;
/**
 * @param {any} [project]
 * @returns {any}
 */
declare function captureWritingRouteTarget(project?: any): any;
/**
 * @param {any} [context]
 * @returns {any}
 */
declare function captureSectionDraftTarget(context?: any): any;
/**
 * @param {any} [surface]
 * @returns {any}
 */
declare function getTeachTextSurface(surface?: any): any;
/**
 * @param {any} [surface]
 * @returns {any}
 */
declare function syncTeachTextSurfacePreviewToggle(surface?: any): any;
/**
 * @param {any} [surface]
 * @returns {any}
 */
declare function toggleTeachTextSurfacePreview(surface?: any): any;
/**
 * @param {any} [sections]
 * @returns {any}
 */
declare function getMeaningfulOutlineSections(sections?: any): any;
declare function manuscriptOwnsDocument(): boolean;
declare function sectionDraftsAreLockedProjection(): boolean;
declare function applyManuscriptEditability(): void;
/**
 * @param {any} [project]
 * @returns {any}
 */
declare function linkedManuscriptTitle(project?: any): any;
declare function getOutlineSelectionText(): string;
/**
 * @param {any} [project]
 * @returns {any}
 */
declare function selectedOutlineDraftBlock(project?: any): any;
/**
 * @param {any} [draft]
 * @param {any} [sectionTitle]
 * @param {any} [sectionIndex]
 * @returns {any}
 */
declare function draftMatchesSection(draft?: any, sectionTitle?: any, sectionIndex?: any): any;
/**
 * @param {any} [block]
 * @param {any} [options]
 * @returns {any}
 */
declare function ensureDraftForOutlineBlock(block?: any, options?: any): any;
/**
 * @param {any} [project]
 * @returns {any}
 */
declare function stampOutlineSectionIds(project?: any): any;
declare function syncDraftsFromProjectOutline(project?: any, { preserveCurrentDraft }?: {
    preserveCurrentDraft?: boolean | undefined;
}): {
    draft?: any;
}[];
/**
 * @param {any} [project]
 * @returns {any}
 */
declare function shouldSyncProjectOutlineAsManuscript(project?: any): any;
/**
 * @param {any} [project]
 * @returns {any}
 */
declare function syncLinkedTeachTextFromProject(project?: any): any;
declare function previewLinkedTeachTextManuscript({ focus }?: {
    focus?: boolean | undefined;
}): boolean;
/**
 * @param {any} [element]
 * @returns {any}
 */
declare function scrollRatioForElement(element?: any): any;
/**
 * @param {any} [element]
 * @param {any} [ratio]
 * @returns {any}
 */
declare function setElementScrollRatio(element?: any, ratio?: any): any;
/**
 * @param {any} [element]
 * @param {any} [source]
 * @returns {any}
 */
declare function syncLinkedManuscriptScrollFrom(element?: any, source?: any): any;
/**
 * @param {any} [project]
 * @returns {any}
 */
declare function syncDraftDomFromProject(project?: any): any;
declare function currentSectionDraftContext({ ensureDraft, seedBody }?: {
    ensureDraft?: boolean | undefined;
    seedBody?: boolean | undefined;
}): {
    project: any;
    block: any;
    draft: any;
    title: any;
    outlineMarkdown: any;
    outlineBody: any;
    body: string;
} | null;
/** @param {any} markdown @param {{ append?: boolean, ai?: boolean, statusKey?: string, targetSnapshot?: any }} [options] @returns {Promise<any>} */
declare function applySectionDraftMarkdown(markdown: any, { append, ai, statusKey, targetSnapshot }?: {
    append?: boolean;
    ai?: boolean;
    statusKey?: string;
    targetSnapshot?: any;
}): Promise<any>;
/**
 * @param {any} [markdown]
 * @param {any} [confirmKey]
 * @param {any} [statusKey]
 * @param {any} [targetSnapshot]
 * @returns {Promise<any>}
 */
declare function confirmAndApplySectionDraft(markdown?: any, confirmKey?: any, statusKey?: any, targetSnapshot?: any): Promise<any>;
declare function syncTeachTextToLinkedProjectMarkdown(): void;
declare function markTeachTextAiAssisted(): void;
/**
 * @param {any} [draftRefs]
 * @param {any} [preferredIndex]
 * @returns {any}
 */
declare function selectEnsuredDraftRef(draftRefs?: any, preferredIndex?: any): any;
declare function ensureTeachTextSurfaceProject(): any;
declare function openOutlineSurface(): void;
declare function advanceQuestionSheetToOutline(): Promise<void>;
declare function advanceOutlineToSectionDrafts(): Promise<void>;
declare function advanceDraftsToManuscript(): Promise<void>;
declare function advanceManuscriptToReview(): Promise<void>;
declare function returnDocumentToSectionDrafts(): Promise<void>;
declare function openWritingFlowWindows(): Promise<void>;
/**
 * @param {any} [outlineSections]
 * @returns {any}
 */
declare function updateOutlineSectionStatus(outlineSections?: any): any;
/**
 * @param {any} [text]
 * @returns {any}
 */
declare function estimateVoiceoverSeconds(text?: any): any;
/**
 * @param {any} [text]
 * @param {any} [max]
 * @returns {any}
 */
declare function shortRebuildText(text?: any, max?: any): any;
/**
 * @param {any} [text]
 * @returns {any}
 */
declare function inferRebuildTitle(text?: any): any;
/**
 * @param {any} [limit]
 * @returns {any}
 */
declare function getReaderClipOutlineContext(limit?: any): any;
/**
 * @param {any} [sectionTitle]
 * @returns {Promise<any>}
 */
declare function draftOutlineSection(sectionTitle?: any): Promise<any>;
declare function eli5RewriteSection(): Promise<any>;
declare function eli5ReviewSection(): Promise<boolean>;
declare function oneSentenceRewriteSection(): Promise<any>;
declare function oneSentenceCheckSection(): Promise<boolean>;
/**
 * @param {any} [project]
 * @param {(tree: any) => any} [mutate]
 * @returns {any}
 */
declare function applyOutlineTreeEdit(project?: any, mutate?: (tree: any) => any): any;
declare function addOutlineSection(): Promise<void>;
declare function draftSelectedOutlineSection(): void;
declare function createManualSectionDraft(): void;
declare function toggleWritingExplanationLens(): Promise<void>;
declare function insertQuestionTemplate(): void;

// apps/desktop/app/features/docmap.js
declare let docMapZoomMode: string;
/** @type {any} */
declare let docMapMarkmapInstance: any;
/** @type {{ picture: unknown, text: string } | null} */
declare let docMapPictureProposal: {
    picture: unknown;
    text: string;
} | null;
declare function focusDocMapRootForCompactView(): Promise<void>;
/**
 * @param {any} [nodes]
 * @param {any} [edges]
 * @returns {any}
 */
declare function docMapHasMinimumHierarchy(nodes?: any, edges?: any): any;
/**
 * @param {any} [text]
 * @param {any} [limit]
 * @returns {any}
 */
declare function firstSentence(text?: any, limit?: any): any;
/**
 * @param {any} [source]
 * @returns {Promise<any>}
 */
declare function buildDocMapWithModel(source?: any): Promise<any>;
/**
 * @param {any} [nodes]
 * @returns {any}
 */
declare function flattenDocMapNodes(nodes?: any): any;
declare function selectedDocMapNode(): any;
declare function describeDocMapAskScope(...args: any[]): any; // no emitted declaration
/**
 * @param {any} [map]
 * @returns {any}
 */
declare function formatDocMapMarkdown(map?: any): any;
/**
 * @param {any} [map]
 * @returns {any}
 */
declare function renderDocMapTree(map?: any): any;
/**
 * @param {any} [map]
 * @returns {any}
 */
declare function renderDocMapMarkmap(map?: any): any;
/**
 * @param {any} [container]
 * @returns {any}
 */
declare function renderDocMapReadOnly(container?: any): any;
declare function pickedDocMapNode(): any;
declare function fitDocMapCanvasToView(): void;
declare function restoreDocMapCanvasView(): void;
declare function zoomDocMapIn(): void;
declare function zoomDocMapOut(): void;
declare function syncDocMapHandoffActions(...args: any[]): any; // no emitted declaration
declare function syncDocMapEmptyMarker(...args: any[]): any; // no emitted declaration
/**
 * @param {any} [source]
 * @param {any} [status]
 * @param {any} [message]
 * @returns {any}
 */
/**
 * @param {any} [preferredContext]
 * @param {any} [options]
 * @returns {Promise<any>}
 */
declare function makeDocMapFromCurrentSource(preferredContext?: any, options?: any): Promise<any>;
declare function sendDocMapNodeToQuestionSheet(): Promise<void>;
declare function saveCurrentDocMap(): Promise<void>;
declare function printCurrentDocMapPdf(): Promise<void>;
declare function askDocMapHkrrTheoryReview(): Promise<void>;

// apps/desktop/app/features/dictation.js
/**
 * @param {any} [dest]
 * @returns {any}
 */
declare function setDictationDestination(dest?: any): any;
/** @type {any} */
declare let dictationTargetSnapshot: any;
declare let dictationTargetStale: boolean;
/**
 * @param {any} [target]
 * @returns {any}
 */
declare function getInputTargetLabel(target?: any): any;
/**
 * @param {any} [run]
 * @returns {Promise<any>}
 */
declare function withDictationPad(run?: any): Promise<any>;

// apps/desktop/app/features/export-import.js
/**
 * @param {any} [file]
 * @returns {any}
 */
declare function formatChatFile(file?: any): any;
/**
 * @param {any} [file]
 * @returns {any}
 */
declare function formatChatFileMarkdown(file?: any): any;
/**
 * @param {any} [name]
 * @returns {any}
 */
declare function sanitizeFilename(name?: any): any;
/**
 * @param {any} [markdown]
 * @returns {Promise<any>}
 */
declare function copyMarkdown(markdown?: any): Promise<any>;
/**
 * @param {any} [markdown]
 * @param {any} [name]
 * @returns {any}
 */
declare function downloadMarkdown(markdown?: any, name?: any): any;
/**
 * Burn Markdown to the Project CD. The pre-burn document revision is
 * persisted first; a failed revision write aborts the burn and nothing is
 * written. Returns the new Project CD item, or null when the burn failed.
 */
/**
 * @param {any} [markdown]
 * @param {any} [name]
 * @param {any} [options]
 * @returns {Promise<any>}
 */
declare function burnMarkdownToProjectCd(markdown?: any, name?: any, options?: any): Promise<any>;
/**
 * @param {any} [markdown]
 * @param {any} [name]
 * @param {any} [statusKey]
 * @returns {any}
 */
declare function downloadPlainMarkdown(markdown?: any, name?: any, statusKey?: any): any;
/** Raised when a backup's required data cannot be read completely. */
declare class ProjectBackupError extends Error {
    code: string;
    /** @param {any} message */
    constructor(message: any);
}
/** @param {...any} args @returns {Promise<any>} */
declare function buildProjectDiskExport(...args: any[]): Promise<any>;
/** @param {...any} args @returns {Promise<any>} */
declare function collectProjectDocumentRevisions(...args: any[]): Promise<any>;
/** @param {...any} args @returns {Promise<any>} */
declare function collectProjectDarkroomRecords(...args: any[]): Promise<any>;
/** @param {...any} args @returns {Promise<any>} */
declare function readyProjectDiskBackup(...args: any[]): Promise<any>;
/** @param {...any} args @returns {Promise<any>} */
declare function exportActiveProjectDisk(...args: any[]): Promise<any>;
/** @param {...any} args @returns {Promise<any>} */
declare function shareActiveProjectDisk(...args: any[]): Promise<any>;
/**
 * @param {any} [item]
 * @returns {any}
 */
declare function noteProjectCdExportReviewState(item?: any): any;
/**
 * @param {any} [markdown]
 * @param {any} [name]
 * @param {any} [options]
 * @returns {Promise<any>}
 */
declare function addProjectCdItem(markdown?: any, name?: any, options?: any): Promise<any>;
declare function renderProjectCd(): void;
/**
 * @param {any} [item]
 * @returns {any}
 */
declare function openProjectCdItemInReader(item?: any): any;
declare function getSelectedProjectCdItem(): any;
declare function attachSelectedProjectCdToAssistantContext(): any;
/**
 * @param {any} [ids]
 * @returns {any}
 */
declare function moveProjectCdItemsToTrash(ids?: any): any;
declare function clearProjectCd(): void;
declare function getDeploymentCapabilities(): Promise<any>;
declare function fileDiskAbortError(): Error;
/**
 * @param {any} [signal]
 * @returns {any}
 */
declare function throwIfAborted(signal?: any): any;
/**
 * @param {any} [src]
 * @returns {any}
 */
declare function loadBrowserVendorScriptOnce(src?: any): any;
/**
 * @param {any} [file]
 * @param {any} [options]
 * @returns {Promise<any>}
 */
declare function extractFileText(file?: any, options?: any): Promise<any>;
declare function previewImportFiles(): Promise<void>;
/**
 * @param {any} [backup]
 * @returns {Promise<any>}
 */
declare function importProjectBackupAsNewProject(backup?: any): Promise<any>;
declare const sharedProjectDiskMountKey = "aiSystem6SharedDisk:";
/**
 * @param {any} [route]
 * @returns {any}
 */
declare function rememberedSharedProjectDiskId(route?: any): any;
/**
 * @param {any} [route]
 * @returns {Promise<any>}
 */
declare function openSharedProjectDisk(route?: any): Promise<any>;
declare function previewProjectBackupFile(): Promise<void>;
declare function importReadyFilesToDocuments(): Promise<void>;

// apps/desktop/app/features/documents-chat.js
declare let clioTalkAttachmentPickerActive: boolean;
/**
 * @param {any} [file]
 * @returns {any}
 */
declare function isClioTalkAttachableProjectFile(file?: any): any;
/**
 * @param {any} [file]
 * @returns {any}
 */
declare function openDocumentFileOrAttachToClioTalk(file?: any): any;
/**
 * @param {any} [type]
 * @param {any} [id]
 * @returns {any}
 */
declare function documentSelectionKey(type?: any, id?: any): any;
declare function clearDocumentSelection(): void;
/**
 * @param {any} [folder]
 * @returns {any}
 */
declare function getDocumentFolderItem(folder?: any): any;
/**
 * @param {any} [type]
 * @param {any} [id]
 * @param {any} [event]
 * @param {any} [orderedItems]
 * @returns {any}
 */
declare function selectDocumentItemFromEvent(type?: any, id?: any, event?: any, orderedItems?: any): any;
/**
 * @param {any} [type]
 * @param {any} [id]
 * @returns {any}
 */
declare function selectDocumentItem(type?: any, id?: any): any;
declare function openSelectedDocumentItem(): void;
/**
 * @param {any} [callback]
 * @returns {any}
 */
declare function withFinderObjects(callback?: any): any;
/**
 * @param {any} [folderId]
 * @returns {any}
 */
declare function getDocumentFolderTree(folderId?: any): any;
/**
 * @param {any} [folderId]
 * @returns {any}
 */
declare function moveDocumentFolderToTrashById(folderId?: any): any;
/**
 * @param {any} [items]
 * @returns {any}
 */
declare function moveItemsToTrash(items?: any): any;
/**
 * @param {any} [folderId]
 * @returns {any}
 */
declare function getDocumentDropFolderName(folderId?: any): any;
/**
 * @param {any} [folderId]
 * @param {any} [possibleAncestorId]
 * @returns {any}
 */
declare function isDocumentFolderDescendant(folderId?: any, possibleAncestorId?: any): any;
/**
 * @param {any} [data]
 * @param {any} [targetFolderId]
 * @returns {any}
 */
declare function handleDropToDocumentFolder(data?: any, targetFolderId?: any): any;
declare function getActiveConversationFile(): any;
declare function ensureProjectMemoryFolder(): any;
declare function getProjectMemoryFiles({ activeOnly }?: {
    activeOnly?: boolean | undefined;
}): any[];
declare function createProjectMemoryDraft(): Promise<{
    id: `${string}-${string}-${string}-${string}-${string}`;
    projectId: string | null;
    type: string;
    artifactKind: string;
    name: any;
    folderId: any;
    body: any;
    memoryStatus: string;
    sourceChatId: any;
    sourceMessageIds: any[];
    createdAt: string;
    updatedAt: string;
} | null>;
declare function toggleSelectedProjectMemory(): boolean;
declare function confirmDiscardTemporaryClioTalkConversation(): Promise<boolean>;
declare function startNewClioTalkConversation(): Promise<boolean>;
declare function startTemporaryClioTalkConversation(): Promise<boolean>;
declare function discardTemporaryClioTalkConversation(): boolean;
/**
 * @param {any} [manifest]
 * @returns {any}
 */
declare function cloneClioRunManifest(manifest?: any): any;
/**
 * @param {any} [record]
 * @returns {any}
 */
declare function formatClioTalkRunRecordBody(record?: any): any;
/** @param {{ chatFile?: any, messageRecord?: any, manifest?: any, status?: string, error?: any }} [options] @returns {any} */
declare function saveClioTalkRunRecord({ chatFile, messageRecord, manifest, status, error }?: {
    chatFile?: any;
    messageRecord?: any;
    manifest?: any;
    status?: string;
    error?: any;
}): any;
declare function editAndResendConversationMessage({ messageId, messageIndex, content }?: {
    content?: string | undefined;
    messageId?: string | undefined;
    messageIndex?: number | undefined;
}): Promise<{
    id: `${string}-${string}-${string}-${string}-${string}`;
    projectId: string | null;
    type: string;
    name: string;
    folderId: any;
    messages: any;
    compressedMemory: {
        text: string;
        sourceMessages: number;
        updatedAt: string;
    };
    parentChatId: any;
    forkMessageId: any;
    forkMessageIndex: number;
    generation: number;
    createdAt: string;
    updatedAt: string;
} | null>;
declare function saveClioTalkHarness(): Promise<any>;
declare function runSelectedTaskConfig(): Promise<any>;
/**
 * @param {any} [body]
 * @returns {any}
 */
declare function contentHash(body?: any): any;
declare function viewSelectedTeachTextModificationSuggestionDiff(): Promise<boolean>;
declare function rejectSelectedTeachTextModificationSuggestion(): boolean;
declare function acceptSelectedTeachTextModificationSuggestion(): Promise<boolean>;
declare function createTaskCheckpoint(): {
    id: `${string}-${string}-${string}-${string}-${string}`;
    projectId: string | null;
    folderId: any;
    type: string;
    artifactKind: string;
    name: string;
    body: string;
    checkpoint: {
        schemaVersion: number;
        taskConfigFileId: any;
        taskConfigId: any;
        taskConfigHash: any;
        chatId: any;
        contextSources: any;
        artifacts: {
            id: any;
            name: any;
            version: any;
            artifactKind: any;
        }[];
        pendingSuggestionIds: any[];
        createdAt: string;
    };
    createdAt: string;
    updatedAt: string;
} | null;
declare function restoreSelectedTaskCheckpoint(): Promise<boolean>;
/**
 * @param {any} [state]
 * @returns {any}
 */
declare function setTaskConfigLifecycle(state?: any): any;
declare function resumeSelectedTaskConfig(): boolean;
declare function createTaskConfigFromSelectedDraft(): {
    id: `${string}-${string}-${string}-${string}-${string}`;
    projectId: string | null;
    folderId: any;
    type: string;
    artifactKind: string;
    name: string;
    body: string;
    taskConfig: {
        id: `${string}-${string}-${string}-${string}-${string}`;
        title: any;
        goal: string;
        inputFileIds: never[];
        skillIds: never[];
        outputTarget: string;
        outputFormat: string;
        acceptance: string;
        onFailure: string;
    };
    sourceDraftId: any;
    createdAt: string;
    updatedAt: string;
} | null;
declare function saveClioTalkSkillDraft(): Promise<any>;
/**
 * @param {any} [file]
 * @returns {any}
 */
declare function parseProjectSkillFile(file?: any): any;
/**
 * @param {any} [userText]
 * @returns {any}
 */
declare function getAutoCallableProjectSkills(userText?: any): any;
declare function configureSkillAutoCall(): Promise<boolean>;
/**
 * @param {any} [skills]
 * @returns {any}
 */
declare function saveSkillAutoCallReceipt(skills?: any): any;
declare function disableAutoCalledSkillFromSelectedReceipt(): Promise<boolean>;
declare function selectProjectSkillForNextTask(): Promise<boolean>;
/**
 * @param {any} [text]
 * @returns {Promise<any>}
 */
declare function confirmSuggestedProjectSkill(text?: any): Promise<any>;
declare function createProjectSkillFromSelectedDraft(): Promise<{
    id: `${string}-${string}-${string}-${string}-${string}`;
    projectId: string | null;
    folderId: any;
    type: string;
    artifactKind: string;
    name: string;
    body: string;
    skillStatus: string;
    skillManifest: {
        id: string;
        name: any;
        version: string;
        description: string;
        status: string;
        source: {
            draftId: any;
        };
        capabilities: string[];
        readScopes: string[];
    };
    skillReferences: never[];
    sourceDraftId: any;
    createdAt: string;
    updatedAt: string;
} | null>;
/**
 * @param {any} [name]
 * @returns {any}
 */
declare function parseMountedSkillPackage(name?: any): any;
declare function installMountedSkillPackage(): Promise<{
    id: `${string}-${string}-${string}-${string}-${string}`;
    projectId: string;
    folderId: any;
    type: string;
    artifactKind: string;
    name: string;
    body: any;
    skillManifest: any;
    skillReferences: any;
    skillStatus: string;
    createdAt: string;
    updatedAt: string;
} | null>;
declare function previewMountedSkillPackage(): Promise<boolean>;
declare function toggleSelectedProjectSkill(): boolean;
declare function saveClioTalkRetrospective(): Promise<any>;
declare function attachSelectedRetrospectiveToNextTask(): boolean;
declare function createSkillDraftFromSelectedRetrospective(): Promise<any>;
declare function openSaveChatDialog(): void;
declare function closeSaveChatDialog(): void;
/**
 * @param {any} [name]
 * @param {any} [folderName]
 * @returns {any}
 */
declare function saveCurrentChatAsFile(name?: any, folderName?: any): any;
declare function renameActiveClioTalkConversation(): Promise<boolean>;
declare function currentClioTalkMarkdownFile(): {
    id: any;
    name: any;
    parentChatId: any;
    forkMessageId: any;
    generation: number;
    messages: any;
};
declare function copyCurrentClioTalkMarkdown(): void | Promise<any>;
declare function downloadCurrentClioTalkMarkdown(): Promise<any>;
declare function openChatFile(): Promise<void>;
declare function syncChatFileActionControls(): void;
declare function runChatFileMoreAction(): any;
/**
 * @param {any} [fileId]
 * @returns {any}
 */
declare function openChatFileWindow(fileId?: any): any;
/**
 * @param {any} [fileId]
 * @returns {any}
 */
declare function revealChatFileInFinder(fileId?: any): any;
declare function getActiveFile(): any;
/**
 * @param {any} [label]
 * @returns {any}
 */
declare function labelName(label?: any): any;
/**
 * @param {any} [label]
 * @returns {any}
 */
declare function normalizeFileLabel(label?: any): any;
/**
 * @param {any} [state]
 * @returns {any}
 */
declare function normalizeTeachTextWorkflowState(state?: any): any;
/**
 * @param {any} [label]
 * @returns {any}
 */
declare function teachTextPipelineLabel(label?: any): any;
/**
 * @param {any} [label]
 * @returns {any}
 */
declare function teachTextReviewLabel(label?: any): any;
declare function canEnterTeachTextReviewState({ promoteSavedFinal }?: {
    promoteSavedFinal?: boolean | undefined;
}): boolean;
/**
 * @param {any} [options]
 * @returns {any}
 */
declare function ensureTeachTextReviewState(options?: any): any;
/**
 * @param {any} [state]
 * @returns {any}
 */
declare function setTeachTextWorkflowState(state?: any): any;
declare function syncTeachTextLabelControl(): void;
declare function syncPipelineLabelControls(): void;
/** @param {any} label @param {{ announce?: boolean, persist?: boolean, confirmed?: boolean }} [options] @returns {Promise<any>} */
declare function setTeachTextFileLabel(label: any, { announce, persist, confirmed }?: {
    announce?: boolean;
    persist?: boolean;
    confirmed?: boolean;
}): Promise<any>;
declare function duplicateActiveFile(): void;
declare function renameActiveFile(): Promise<any>;
declare function moveActiveFileToTrash(): void;
/**
 * @param {any} [baseName]
 * @param {any} [folderId]
 * @returns {any}
 */
declare function nextAvailableFileName(baseName?: any, folderId?: any): any;
declare function newTextDocument(): void;
/**
 * @param {any} [fileId]
 * @returns {any}
 */
declare function openTextFile(fileId?: any): any;
/**
 * @param {any} [documentId]
 * @returns {any}
 */
declare function openTeachTextDocument(documentId?: any): any;
/**
 * @param {any} [name]
 * @returns {any}
 */
declare function openMountedTextFile(name?: any): any;
declare function saveTextDocument({ asCopy, revealInDocuments, promptForFolder }?: {
    asCopy?: boolean | undefined;
    promptForFolder?: boolean | undefined;
    revealInDocuments?: boolean | undefined;
}): Promise<boolean>;
declare function downloadSelectedScrapsBilingualMarkdown(): void;
declare function copyActiveMarkdown(): void;
declare function downloadActiveMarkdown(): void;
declare function shareActiveMarkdown(): Promise<boolean>;
declare function downloadActiveBilingualMarkdown(): void;
/** @returns {HTMLTextAreaElement | HTMLInputElement | HTMLElement | null} */
declare function getActiveEditableElement(): HTMLTextAreaElement | HTMLInputElement | HTMLElement | null;
/**
 * @param {any} [command]
 * @returns {Promise<any>}
 */
declare function runEditCommand(command?: any): Promise<any>;
declare function saveCurrentWork(): void;


// apps/desktop/app/features/project-disk.js
declare const teachTextImageAttachmentLimit = 48;
/**
 * @param {any} [url]
 * @returns {any}
 */
declare function getReaderTabSite(url?: any): any;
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
declare function stampChanged(record?: any, capture?: any): any;
declare const documentTabMainInstance = "main";
/**
 * @param {any} [app]
 * @param {any} [instance]
 * @returns {any}
 */
declare function activeDocumentTabKey(app?: any, instance?: any): any;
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
declare function markProjectTabsDirty(project?: any): any;
/**
 * @param {any} [app]
 * @param {any} [project]
 * @returns {any}
 */
declare function getDocumentTabs(app?: any, project?: any): any;
/**
 * @param {any} [app]
 * @param {any} [project]
 * @param {any} [instance]
 * @returns {any}
 */
declare function getWindowDocumentTabs(app?: any, project?: any, instance?: any): any;
/**
 * @param {any} [container]
 * @returns {any}
 */
declare function documentTabInstanceOfRail(container?: any): any;
/**
 * @param {any} [app]
 * @param {any} [project]
 * @param {any} [instance]
 * @returns {any}
 */
declare function getActiveDocumentTab(app?: any, project?: any, instance?: any): any;
/**
 * @param {any} [app]
 * @param {any} [tabId]
 * @param {any} [project]
 * @param {any} [instance]
 * @returns {any}
 */
declare function setActiveDocumentTab(app?: any, tabId?: any, project?: any, instance?: any): any;
/**
 * @param {any} [app]
 * @param {any} [role]
 * @param {any} [options]
 * @param {any} [project]
 * @returns {any}
 */
declare function upsertDocumentTab(app?: any, role?: any, options?: any, project?: any): any;
/**
 * @param {any} [app]
 * @param {any} [tabId]
 * @param {any} [project]
 * @returns {any}
 */
declare function removeDocumentTab(app?: any, tabId?: any, project?: any): any;
/**
 * @param {any} [app]
 * @param {any} [tabId]
 * @param {any} [instance]
 * @param {any} [project]
 * @returns {any}
 */
declare function assignDocumentTabWindow(app?: any, tabId?: any, instance?: any, project?: any): any;
/**
 * @param {any} [app]
 * @param {any} [tabId]
 * @param {any} [targetTabId]
 * @param {any} [project]
 * @returns {any}
 */
declare function moveDocumentTab(app?: any, tabId?: any, targetTabId?: any, project?: any): any;
/**
 * @param {any} container
 * @param {any[]} tabs
 * @param {{ activeId?: any, labelFor?: (tab: any, index: number) => string, compactLabelFor?: (tab: any) => string, iconFor?: (tab: any) => string, sublabelFor?: (tab: any) => string, groupFor?: (tab: any, index?: any) => unknown, groupLabelFor?: (group: any, tab?: any) => string, [member: string]: any }} [options]
 */
declare function renderTdiTabStrip(container: any, tabs: any[], options?: {
    activeId?: any;
    labelFor?: (tab: any, index: number) => string;
    compactLabelFor?: (tab: any) => string;
    iconFor?: (tab: any) => string;
    sublabelFor?: (tab: any) => string;
    groupFor?: (tab: any, index?: any) => unknown;
    groupLabelFor?: (group: any, tab?: any) => string;
    [member: string]: any;
}): void;
/**
 * @param {any} [shell]
 * @param {any} [options]
 * @returns {any}
 */
declare function setupTdiRailResize(shell?: any, options?: any): any;
/**
 * @param {any} [mode]
 * @returns {any}
 */
declare function normalizeFinderViewMode(mode?: any): any;
/**
 * @param {any} [mode]
 * @returns {any}
 */
declare function isFinderListMode(mode?: any): any;
/**
 * @param {any} [mode]
 * @returns {any}
 */
declare function getFinderViewModeLabelKey(mode?: any): any;
/**
 * @param {any} [item]
 * @returns {any}
 */
declare function getFinderItemName(item?: any): any;
/**
 * @param {any} [item]
 * @returns {any}
 */
declare function getFinderItemKindLabel(item?: any): any;
/**
 * @param {any} [item]
 * @returns {any}
 */
declare function getFinderItemModifiedAt(item?: any): any;
/**
 * @param {any} [item]
 * @returns {any}
 */
declare function getFinderItemSizeLabel(item?: any): any;
/**
 * @param {any} [text]
 * @returns {any}
 */
declare function byteLen(text?: any): any;
/**
 * @param {any} [item]
 * @returns {any}
 */
declare function nameCell(item?: any): any;
/**
 * @param {any} [items]
 * @param {any} [mode]
 * @param {any} [reversed]
 * @returns {any}
 */
declare function sortFinderItemsForView(items?: any, mode?: any, reversed?: any): any;
/**
 * @param {any} [windowName]
 * @returns {any}
 */
declare function finderSortReversed(windowName?: any): any;
/**
 * @param {any} [windowName]
 * @returns {any}
 */
declare function toggleFinderSortReversed(windowName?: any): any;
/** @param {any} windowName @param {any} mode @param {{ interactive?: boolean, onChange?: any }} [options] */
declare function renderFinderListHeader(windowName: any, mode: any, { interactive, onChange }?: {
    interactive?: boolean;
    onChange?: any;
}): HTMLDivElement;
/**
 * @param {any} [grid]
 * @param {any} [mode]
 * @returns {any}
 */
declare function setFinderViewClasses(grid?: any, mode?: any): any;
/**
 * @param {any} [win]
 * @param {any} [mode]
 * @returns {any}
 */
declare function updateFinderViewButtons(win?: any, mode?: any): any;
/**
 * @param {any} [name]
 * @returns {any}
 */
declare function isDefaultFolderName(name?: any): any;
declare function getSelectedFolder(): any;
/**
 * @param {any} [folderId]
 * @param {any} [projectId]
 * @returns {any}
 */
declare function getFolderPath(folderId?: any, projectId?: any): any;
/**
 * @param {any} [baseName]
 * @param {any} [parentId]
 * @param {any} [projectId]
 * @returns {any}
 */
declare function nextAvailableFolderName(baseName?: any, parentId?: any, projectId?: any): any;
/**
 * @param {any} [name]
 * @param {any} [parentId]
 * @returns {any}
 */
declare function createFinderFolder(name?: any, parentId?: any): any;
/**
 * @param {any} [projectId]
 * @returns {Promise<any>}
 */
declare function getStoredProjectReferences(projectId?: any): Promise<any>;
/**
 * @param {any} [reference]
 * @returns {Promise<any>}
 */
declare function putStoredProjectReference(reference?: any): Promise<any>;
/**
 * @param {any} [reference]
 * @returns {any}
 */
declare function normalizeProjectReferenceForStorage(reference?: any): any;
/**
 * @param {any} [referenceId]
 * @returns {Promise<any>}
 */
declare function deleteStoredProjectReference(referenceId?: any): Promise<any>;
/**
 * @param {any} [text]
 * @returns {Promise<any>}
 */
declare function hashText(text?: any): Promise<any>;
/**
 * @param {any} [value]
 * @returns {any}
 */
declare function extractOutlineSections(value?: any): any;
/**
 * @param {any} [sections]
 * @returns {any}
 */
declare function serializeOutlineSections(sections?: any): any;
/**
 * @param {any} [intent]
 * @param {any} [note]
 * @returns {any}
 */
declare function outlineHkrrMetadataMarkdown(intent?: any, note?: any): any;
/**
 * @param {any} [blocks]
 * @returns {any}
 */
declare function normalizeOutlineDraftBlocks(blocks?: any): any;
/**
 * @param {any} [markdown]
 * @param {any} [index]
 * @param {any} [nextBody]
 * @returns {any}
 */
declare function replaceOutlineDraftBlockBody(markdown?: any, index?: any, nextBody?: any): any;
/**
 * @param {any} [value]
 * @returns {any}
 */
declare function extractOutlineDraftBlocks(value?: any): any;
/**
 * @param {any} [project]
 * @returns {any}
 */
declare function getProjectOutlineSections(project?: any): any;
/**
 * @param {any} [project]
 * @returns {any}
 */
declare function getProjectOutlineDraftBlocks(project?: any): any;
/**
 * @param {any} [name]
 * @returns {any}
 */
declare function createProjectRecord(name?: any): any;
declare function getActiveProject(): any;
declare function getSelectedProject(): any;
declare function ensureActiveProject(): boolean;
/**
 * @param {any} [item]
 * @returns {any}
 */
declare function isInActiveProject(item?: any): any;
/** @returns {any[]} */
declare function getProjectFolders(): any[];
/** @returns {any[]} */
declare function getProjectFiles(): any[];
/** @returns {any[]} */
declare function getProjectScraps(): any[];
/** @returns {any[]} */
declare function getProjectTrashItems(): any[];
declare function getMountedTextDiskChunks(): any[];
declare function hasMountedFileDiskContext(): boolean;
/**
 * @param {any} [projectId]
 * @returns {any}
 */
/** @returns {any[]} */
declare function getProjectCdItems(projectId?: string | null): any[];
declare function syncWritingToolsShadeToggle(): void;
declare function toggleWritingToolsShade(): void;
declare function syncWritingFlowClosed(): void;
/**
 * @param {any} [closed]
 * @returns {any}
 */
declare function setWritingFlowClosed(closed?: any): any;
declare function closeComposeToolsMenu(): void;
declare function toggleComposeToolsMenu(): void;
declare function removeProjectReferenceChunks(): void;
declare function mountProjectReferenceChunks(): void;
/**
 * @param {any} [projectId]
 * @returns {any}
 */
declare function assignProjectScope(projectId?: any): any;
/**
 * @param {any} [targetPopover]
 * @returns {any}
 */
declare function renderProjectSwitcher(targetPopover?: any): any;
declare function openProjectSwitcherForStartup(): void;
/**
 * @param {any} [projectId]
 * @returns {any}
 */
declare function handleProjectSwitcherChoice(projectId?: any): any;
declare function updateProjectLabels(): void;
/**
 * @param {any} [text]
 * @param {any} [now]
 * @returns {any}
 */
declare function projectHandDateDay(text?: any, now?: any): any;
/**
 * @param {any} [now]
 * @returns {any}
 */
declare function projectTodayDay(now?: any): any;
/**
 * @param {any} [project]
 * @param {any} [now]
 * @returns {any}
 */
declare function projectDiskAtRisk(project?: any, now?: any): any;
declare let finderPlacementVersion: number;
/**
 * @param {any} [name]
 * @returns {any}
 */
declare function restoreFinderWindowState(name?: any): any;
/**
 * @param {any} [name]
 * @returns {any}
 */
declare function saveFinderWindowState(name?: any): any;
/** @param {...any} args */
declare function syncFinderWindow(...args: any[]): void;
declare function renderProjectDiskDesktopIcons(): void;
/**
 * @param {any} [name]
 * @param {any} [ignoreProjectId]
 * @returns {any}
 */
declare function getProjectNameConflict(name?: any, ignoreProjectId?: any): any;
/**
 * @param {any} [baseName]
 * @param {any} [projectId]
 * @returns {any}
 */
declare function nextAvailableProjectFileName(baseName?: any, projectId?: any): any;
declare function getSelectedProjectFinderItem(): any;
declare function getCurrentFinderSelection(): any;
declare function getCurrentFinderParentId(): string | null;
/**
 * @param {any} [item]
 * @returns {any}
 */
declare function getTrashOriginalPath(item?: any): any;
/**
 * @param {any} [root]
 * @returns {any}
 */
declare function attachCitationJumpHandler(root?: any): any;
declare function renderProjectReferences(): void;
/**
 * @param {any} [reference]
 * @returns {any}
 */
declare function getProjectReferenceText(reference?: any): any;
/**
 * @param {any} [reference]
 * @returns {any}
 */
declare function openProjectReferenceInReader(reference?: any): any;
declare function openSelectedProjectReference(): void;
/**
 * @param {any} [referenceIds]
 * @returns {Promise<any>}
 */
declare function moveProjectReferencesToTrash(referenceIds?: any): Promise<any>;
declare function closeProjectScopedWindows(): void;
/**
 * @param {any} [projectId]
 * @returns {any}
 */
declare function parkConversationInProject(projectId?: any): any;
/**
 * @param {any} [projectName]
 * @returns {any}
 */
declare function resetAssistantForProject(projectName?: any): any;
declare function clearProjectTransientState(): void;


// apps/desktop/app/core/actions.js
declare const oc: {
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
declare const sel: {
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
declare const wg: {
    enterWriterMode(...args: any[]): Promise<any>;
    leaveWriterMode(...args: any[]): Promise<any>;
    isClioIntroductionActive(...args: any[]): boolean;
    completeClioOnboarding(...args: any[]): Promise<any>;
    openAboutFirstTime(...args: any[]): Promise<any>;
    useThisWindowForClio(...args: any[]): Promise<any>;
    openModelSettings(...args: any[]): Promise<any>;
};
/** @type {any[]} */
declare const keyboardShortcutRegistry: any[];
/** @param {string} name @param {any} [ctx] @returns {Promise<any>} */
declare function finderCommand(name: string, ctx?: any): Promise<any>;
/** @param {any} p @returns {any} */
/** @param {any} [p] @returns {any} */
declare const fclip: (p?: any) => any;
declare function shortcutUsesCommandKey(): boolean;
/** @param {any} shortcut @returns {string} */
declare function shortcutDisplayLabel(shortcut: any): string;
/** @param {any} element @param {string} text @returns {boolean} */
declare function writeShortcutRowLabel(element: any, text: string): boolean;
/** @param {any} element @returns {string} */
declare function shortcutRowText(element: any): string;
declare function syncKeyboardShortcutLabels(): void;
declare function toggleDockFromMenu(): Promise<boolean>;
declare function makeClioChartForRange(rangeMode?: string, preferredContext?: null): Promise<any>;
declare function makeClioStageDeckForRange(rangeMode?: string, preferredContext?: null): Promise<any>;
declare function makeDocMapForRange(rangeMode?: string, preferredContext?: null): any;
declare function reviewDeskReportMarkdown(): {
    markdown: string;
    name: string;
} | null;
declare function exportReviewDeskReport(): Promise<void>;
declare function openClioStageApp(source?: null): Promise<void>;
declare function getApplicationCommandRegistry(): any;
declare function closeMenus(): void;
declare function closeTeachTextCommandMenus(): void;
/** @param {any} event */
declare function runShortcut(event: any): void;

// apps/desktop/app/features/selection-services.js
/** @type {Record<string, unknown> | null} */
declare var lastSelectionServiceContext: Record<string, unknown> | null;
declare function getReaderSelection(): {
    selection: null;
    text: string;
} | {
    selection: Selection;
    text: string;
};
/** @param {any} [text] */
declare function countSelectionWords(text?: any): number;
/** @param {any} [context] */
declare function sourceContextText(context?: any): string;
/**
 * Reader -> Searcher handoff: fill the Searcher query from the loaded source
 * and submit it, so the search surface (and its DeepSeek online-answer
 * provider) stays the only place that searches.
 */
declare function runReaderFindSources(): Promise<void>;

// apps/desktop/app/features/outline-claim.js
/**
 * @param {any} [markdown]
 * @param {any} [editorialContract]
 * @returns {any}
 */
declare function validateGeneratedWritingOutline(markdown?: any, editorialContract?: any): any;
/**
 * @param {any} [response]
 * @param {any} [onProgress]
 * @returns {Promise<any>}
 */
declare function readRebuildMarkdownPackStream(response?: any, onProgress?: any): Promise<any>;
/**
 * @param {any} [markdown]
 * @param {any} [confirmKey]
 * @param {any} [statusKey]
 * @param {any} [expectedTarget]
 * @returns {Promise<any>}
 */
declare function confirmAndApplyAiOutline(markdown?: any, confirmKey?: any, statusKey?: any, expectedTarget?: any): Promise<any>;

// apps/desktop/app/features/lightroom-develop.js
declare let lightroomSoloKind: string;
declare let lightroomCompare: {
    on: boolean;
    mode: string;
    sourceId: string;
};
declare let lightroomPeeking: boolean;
declare function lightroomTouch(): void;
/** @param {any} [body] @param {any} [arg1] */
declare function lightroomApplyBody(body?: any, { operation, previousBody, decision }?: any): Promise<{
    ok: boolean;
    reason: any;
} | {
    reason?: undefined;
    ok: boolean;
}>;
declare function lightroomHistoryRead(): {
    body: any;
    settings: any;
    negative: any;
    negativeUpdatedAt: any;
    composite: any;
    currentKey: any;
    generatedAt: any;
    modelDelivered: any;
    modelDeliveredAt: any;
    chainBase: any;
} | null;
/** @param {any} [label] @param {any} [before] */
declare function lightroomRecordStep(label?: any, before?: any): any;
/**
 * Whether Preview and Develop are available, and why not. One answer for the
 * footer keys, the menu rows and the commands they fire.
 */
declare function lightroomActionState(record?: any): {
    hasBody: boolean;
    enabled: boolean;
    trackOwns: any;
    proof: any;
    decision: any;
    preview: {
        available: boolean;
        reason: string;
    };
    develop: {
        available: boolean;
        reason: string;
    };
};
declare function lightroomNegativeReport(record?: any): any;
declare function lightroomReshoot(): Promise<boolean>;
declare function lightroomNameVersion(id?: string): Promise<boolean>;
declare function noteLightroomRun(): void;
declare function lightroomSetSolo(kind?: string): boolean;
/** @param {any} [next] */
declare function lightroomSetCompare(next?: any): boolean;
declare function renderLightroomOverlayPane(): boolean;
declare function lightroomPeekEnd(): void;
declare function lightroomSavePreset(): Promise<boolean>;
declare function lightroomApplyPreset(id?: string): Promise<boolean>;
declare function lightroomCopySettingsTo(documentId?: string): Promise<boolean>;
declare function lightroomSetBypass(on?: boolean): Promise<boolean>;
declare function lightroomPaneSelection(): any;

// apps/desktop/app/features/teachtext-accessories.js
/**
 * @param {any} [attachment]
 * @returns {any}
 */
declare function imageAttachmentAltText(attachment?: any): any;
/**
 * @param {any} [attachment]
 * @param {any} [options]
 * @returns {any}
 */
declare function imageAttachmentMarkdown(attachment?: any, options?: any): any;
/**
 * @param {any} [attachment]
 * @param {any} [mode]
 * @param {any} [text]
 * @returns {any}
 */
declare function imageAttachmentVisionMarkdown(attachment?: any, mode?: any, text?: any): any;
/**
 * @param {any} [text]
 * @returns {any}
 */
declare function countTextWords(text?: any): any;
/**
 * @param {any} [text]
 * @param {any} [dest]
 * @returns {any}
 */
declare function sendTextToDestination(text?: any, dest?: any): any;
declare function insertClipboardIntoTeachText(): void;
declare const nav: {
    "open-note-pad": () => boolean;
    "note-pad-new-slip": () => boolean;
    "note-pad-send": () => boolean;
    "note-pad-cycle-destination": () => boolean;
};

// apps/desktop/app/features/findpath.js
declare let findPathHasSearched: boolean;

// apps/desktop/app/features/hkrr-review.js
declare function runHkrrReview(options?: {}): Promise<void>;

// apps/desktop/app/data/menus.js
/** @param {string} action @param {string} labelKey @param {string} [shortcutId] @param {Record<string, unknown>} [extra] */
declare const menuItem: (action: string, labelKey: string, shortcutId?: string, extra?: Record<string, unknown>) => {
    type: string;
    action: string;
    labelKey: string;
    shortcutId: string;
    conditionId: string;
};
declare const menuSeparator: Readonly<{
    type: "separator";
}>;
/** @param {string} labelKey @param {any[]} items @param {Record<string, unknown>} [extra] */
declare const submenu: (labelKey: string, items: any[], extra?: Record<string, unknown>) => {
    type: string;
    labelKey: string;
    items: any[];
};
declare const editBasics: (Readonly<{
    type: "separator";
}> | {
    type: string;
    action: string;
    labelKey: string;
    shortcutId: string;
    conditionId: string;
})[];
declare const selectionTools: {
    type: string;
    action: string;
    labelKey: string;
    shortcutId: string;
    conditionId: string;
}[];
declare const writingTools: {
    type: string;
    action: string;
    labelKey: string;
    shortcutId: string;
    conditionId: string;
}[];
declare const editWithSelection: (Readonly<{
    type: "separator";
}> | {
    type: string;
    action: string;
    labelKey: string;
    shortcutId: string;
    conditionId: string;
} | {
    type: string;
    labelKey: string;
    menuCondition: string;
})[];
declare const systemSpecialItems: (Readonly<{
    type: "separator";
}> | {
    type: string;
    action: string;
    labelKey: string;
    shortcutId: string;
    conditionId: string;
} | {
    type: string;
    labelKey: string;
    items: any[];
})[];
/** @param {string} id @param {string} labelKey @param {any[]} items @param {Record<string, unknown>} [extra] */
declare const menu: (id: string, labelKey: string, items: any[], extra?: Record<string, unknown>) => {
    id: string;
    labelKey: string;
    items: any[];
};
declare const windowMenu: () => {
    id: string;
    labelKey: string;
    items: any[];
};
declare const finderMenus: {
    id: string;
    labelKey: string;
    items: any[];
}[];
declare const clioStageMenus: {
    id: string;
    labelKey: string;
    items: any[];
}[];
declare const applicationMenuSets: Readonly<{
    finder: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
    lightroom: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
    quickDraft: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
    teachText: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
    clioTalk: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
    reader: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
    timeMachine: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
    docMap: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
    scrapbook: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
    searcher: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
    clioStage: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
    liquidCover: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
    soundscape: {
        id: string;
        labelKey: string;
        items: any[];
    }[];
}>;
declare const lazyApplicationMenuSets: Map<any, any>;

// apps/desktop/app/features/slides-export.js
/**
 * @param {any} [markdown]
 * @param {any} [sourceMarkdown]
 * @returns {any}
 */
declare function validateMarpSlidesMarkdown(markdown?: any, sourceMarkdown?: any): any;
/**
 * @param {any} [validation]
 * @returns {any}
 */
declare function formatSlidesValidationError(validation?: any): any;
/**
 * @param {any} [error]
 * @returns {any}
 */
declare function marpSkillValidationErrorLabel(error?: any): any;
/**
 * @param {any} [markdown]
 * @param {any} [sourceMarkdown]
 * @returns {any}
 */
declare function marpDeckGroundingErrors(markdown?: any, sourceMarkdown?: any): any;
/**
 * @param {any} [markdown]
 * @param {any} [target]
 * @returns {any}
 */
declare function saveTemporaryClioStageDeck(markdown?: any, target?: any): any;

// apps/desktop/app/core/seam-hoist.js
declare const AISystem6SeamHoist: { bind(name: string, implementation: Function): void };
