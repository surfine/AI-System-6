// Records that cross files in the desk core. Fields are taken from the code
// that creates and persists them (named next to each type); a field the code
// treats as optional is optional here.

export {};

declare global {
  /** One `##` section or `###` subsection. Created by markdownOutlineNode (core/markdown-outline.js). */
  interface OutlineNode {
    level: number;
    id: string;
    /** What the writer typed, minus the `{#id}` anchor. */
    heading: string;
    /** Display form of the heading. */
    title: string;
    /** Body text before the first child (lines are collected, then joined by markdownOutlineTree). */
    lead: string;
    children: OutlineNode[];
  }

  /** markdownOutlineTree's result (core/markdown-outline.js). */
  interface OutlineTree {
    preamble: string;
    sections: OutlineNode[];
  }

  /** outlineTreeFind's answer (core/markdown.js). */
  interface OutlineTreeLocation {
    node: OutlineNode;
    parent: OutlineNode | null;
    siblings: OutlineNode[];
  }

  /** The subset of a marked lexer token the desk reads. */
  interface MarkedToken {
    type: string;
    raw?: string;
    text?: string;
    depth?: number;
    ordered?: boolean;
    href?: string;
    title?: string | null;
    tokens?: MarkedToken[];
    items?: MarkedToken[];
  }

  /** The subset of the marked global (app/vendor) the desk calls. */
  interface MarkedApi {
    Renderer: new () => MarkedRenderer;
    lexer(source: string, options?: Record<string, unknown>): MarkedToken[];
    parse(source: string, options?: Record<string, unknown>): string;
  }

  interface MarkedRenderer {
    parser: { parseInline(tokens: MarkedToken[] | undefined): string };
    [hook: string]: unknown;
  }

  /** parseMarkdownDocument's heading entry (core/markdown.js). */
  interface MarkdownHeading {
    level: number | undefined;
    text: string;
    raw: string | undefined;
    line: string | undefined;
  }

  interface MarkdownListItem {
    ordered: boolean;
    depth: number;
    text: string;
    line: string | undefined;
  }

  /** parseMarkdownDocument's result (core/markdown.js). */
  interface ParsedMarkdownDocument {
    source: string;
    tokens: MarkedToken[];
    html: string;
    headings: MarkdownHeading[];
    listItems: MarkdownListItem[];
    outlineItems: string[];
    blockLines: number[];
    title: string;
    plainText: string;
  }

  /** markdownDocumentSectionBlocks's entry (core/markdown.js). */
  interface MarkdownSectionBlock {
    level: number;
    title: string;
    id: string;
    heading: string;
    body: string;
    source: string;
    index: number;
  }
}

declare global {
  /**
   * A node while markdownOutlineTree is still collecting its body lines
   * (core/markdown-outline.js); `trim` turns it into an OutlineNode.
   */
  interface OutlineBuildNode extends Omit<OutlineNode, "lead" | "children"> {
    lead: string[];
    children: OutlineBuildNode[];
  }
}

declare global {
  /** The localStorage write lease (core/write-lease.js writeStoredLease). */
  interface StoredWriteLease {
    instanceId: string;
    claimedAt: number;
    heartbeatAt: number;
    epoch: number;
  }

  /** core/write-lease.js leaseState. */
  interface WriteLeaseState {
    writer: boolean;
    readOnly: boolean;
    claimedAt: number;
    mode: "writer" | "readonly" | "handoff";
    epoch: number;
  }

  /** The durable fence record in IndexedDB keyval (core/storage-transactions.js claimWriteFence). */
  interface WriteFence {
    ownerId: string;
    epoch: number;
    updatedAt?: number;
  }

  /** What acquire/reconcile/forceTakeOver answer (core/write-lease.js). */
  interface WriteLeaseResult {
    writer: boolean;
    readOnly: boolean;
    epoch?: number;
    owner?: string;
    error?: unknown;
    silent?: boolean;
    reason?: string;
  }

  /** requestSafeTakeover's answer (core/write-lease.js). */
  interface WriteLeaseTakeoverResult {
    ok: boolean;
    writer?: boolean;
    reason?: string;
  }

  /** An Error carrying the storage fence's machine code (READ_ONLY_INSTANCE, STALE_WRITE_FENCE). */
  interface CodedError extends Error {
    code?: string;
  }
}

declare global {
  /**
   * Fields every persisted desk record shares (projects, scraps, chat files,
   * folders, references, image attachments, trash entries). Records are
   * created across many features, so fields beyond these are read as
   * `unknown` and narrowed where they are used.
   */
  interface DeskRecord {
    id?: string;
    title?: string;
    name?: string;
    createdAt?: string;
    updatedAt?: string;
    [field: string]: unknown;
  }

  /** A trashed record: stored under its own `_storageId` (core/persistence-status.js deskRecordIdentity). */
  interface TrashRecord extends DeskRecord {
    _storageId?: string;
  }
}

declare global {
  /** core/persistence-status.js deskCollectionDefinitions(). */
  interface DeskCollectionDefinition {
    key: string;
    storeName: string;
    items: DeskRecord[];
  }

  /** What the fingerprint cache remembers per record (core/persistence-status.js). */
  interface DeskFingerprintEntry {
    id: IDBValidKey;
    fingerprint: string;
  }

  /** One collection's save plan (core/persistence-status.js deskCollectionPlan). */
  interface DeskCollectionPlan extends DeskCollectionDefinition {
    current: Map<string, DeskFingerprintEntry>;
    puts: { id: IDBValidKey; item: DeskRecord; base: string | undefined }[];
    deletes: { id: IDBValidKey; base: string | undefined }[];
    serials: { collection: number; puts: Map<string, number>; deletes: Map<string, number> };
  }

  /** A record the commit refused, keyed by collection (core/persistence-status.js). */
  interface DeskRecordConflict {
    key: string;
    id: string;
  }

  /** The record feed's announcement (core/persistence-status.js broadcastDeskRecordChanges). */
  interface DeskRecordChangeMessage {
    type?: string;
    from?: string;
    changes?: { key: string; id: unknown }[];
    deletes?: { key: string; id: unknown }[];
    settingsChanged?: boolean;
  }
}

declare global {
  /** One section draft (features/writing-flow.js addManualDraft and the generators). */
  interface DraftRecord {
    id?: string;
    title?: string;
    sectionTitle?: string;
    sourceType?: string;
    sourceOutlineSection?: string;
    usedClips?: unknown[];
    body?: string;
    createdAt?: string;
    updatedAt?: string;
    insertedAt?: string | null;
    insertedFileId?: string | null;
    insertedFileName?: string;
    /** The stable id of the `##` section this draft belongs to (writing-flow.js stampOutlineSectionIds). */
    sectionId?: string;
    [field: string]: unknown;
  }

  /** A document tab kept on a project (features/document-tabs.js). */
  interface ProjectDocumentTab {
    id?: string;
    /** "manuscript" or "scratch_file" for TeachText (the TeachText window reads it, stack plan P3). */
    role?: string | undefined;
    title?: string;
    /** What the tab is backed by: { type: "manuscript" } or a project file's id. */
    backing?: { type?: string; id?: string; [field: string]: unknown };
    state?: { body?: string; markdown?: string; statusKey?: string; [field: string]: unknown };
    [field: string]: unknown;
  }

  /** One writing surface's place on the route; a stored one may lack fields. */
  interface ProjectWritingSurface {
    type: string;
    upstream?: string[];
    downstream?: string[];
    compactTeachText?: boolean;
    [field: string]: unknown;
  }

  /** A Project Hard Disk record (features/project-disk.js createProjectRecord, ensureActiveProject). */
  interface ProjectRecord extends DeskRecord {
    id: string;
    name: string;
    archived?: boolean;
    questionSheet?: string;
    /** Section titles the Outline last committed (features/project-disk.js). */
    outlineSections?: string[];
    /** Each writing surface's place on the route (features/project-disk.js createWritingSurfaceState). */
    writingSurfaces?: Record<string, ProjectWritingSurface>;
    reviewComments?: unknown[];
    sourceRegistry?: { allocations: Record<string, unknown>; nextN: number };
    docMapCache?: unknown;
    imageAttachments?: unknown[];
    /** Which of the Question Sheet's two views shows (the window, stack plan P3). */
    questionSheetView?: "page" | "cards";
    outline?: string;
    drafts?: DraftRecord[];
    documentTabs?: ProjectDocumentTab[];
    /** [ISO day, character count] pairs (core/persistence-status.js noteProjectWritingDay). */
    writingDays?: [string, number][];
    manuscriptOwnsDraft?: boolean;
    /** Linked manuscript scroll position (features/writing-flow.ts saveLinkedManuscriptScrollRatio). */
    manuscriptViewState?: { scrollRatio?: number; scrollSource?: string; updatedAt?: string; [field: string]: unknown };
    flowState?: Record<string, boolean>;
    /** Where each card sits on the Outline's card board, by section id: view state only (Outline window). */
    outlineCardLayout?: Record<string, { x: number; y: number }>;
    /** Active TDI tab id per window/instance key (reader, timeMachine, teachtext, docMap). */
    activeDocumentTabIds?: Record<string, string | null>;
    /** Project dictionary entries (windows/dictionary). */
    dictionaryTerms?: Array<Record<string, unknown>>;
    /** ClioProject plan record (core/clio-project.js). */
    clioProject?: ClioProjectRecord;
    /** Quick Draft workspace state (features/quick-draft.js). */
    quickDraft?: Record<string, unknown>;
    /** Explanation lens state (core/explanation-lens.js). */
    explanationLens?: { enabled?: boolean; baselineKnowledge?: string; [field: string]: unknown };
  }

  /** One message inside a ClioTalk chat file (features/chat-files.js). */
  interface ChatMessageRecord {
    id?: string;
    role: string;
    content: string;
    createdAt?: string;
    citations?: unknown[];
    toolCalls?: unknown[];
    [field: string]: unknown;
  }

  /** A ClioTalk / TeachText document record in chatFiles (features/chat-files.js). */
  interface ChatFileRecord extends DeskRecord {
    body?: string;
    messages?: ChatMessageRecord[];
  }

  /** What readChatCompletionStream resolves to (core/chat-messages.js). */
  interface ChatCompletionResult {
    content: string;
    usage: unknown;
    finishReason: string;
    responseId: string;
    responseApi: string;
    servedModel: string;
    toolCalls: unknown[];
  }
}

declare global {
  /** A plan as it travels to the lease holder: records only, no bookkeeping (core/persistence-status.js). */
  interface DeskSerialisablePlan {
    key: string;
    storeName: string;
    puts: { id: IDBValidKey; item: DeskRecord; base: string | undefined }[];
    deletes: { id: IDBValidKey; base: string | undefined }[];
  }

  /** runDeskCommit's input (core/persistence-status.js). */
  interface DeskCommitPayload {
    changedPlans: DeskSerialisablePlan[];
    settingsPayload?: unknown;
    settingsBase?: string | undefined;
    shouldWriteSettings?: boolean;
  }

  /** The fingerprint a put actually wrote (core/persistence-status.js putDeskRecordAtBase). */
  interface DeskWrittenFingerprint {
    key: string;
    cacheKey: string;
    id: IDBValidKey;
    fingerprint: string;
  }

  /**
   * The desk settings record in IndexedDB keyval "settings", as read back:
   * the fields settingsSnapshotPayload() (core/persistence-status.js) writes,
   * any of them absent on an older desk, and legacy fields from earlier
   * builds as unknown.
   */
  type DeskSettings = Partial<ReturnType<typeof import("../app/core/persistence-status.ts").settingsSnapshotPayload>> & { [legacyField: string]: unknown };
}

declare global {
  /** Control Strip preferences in the desk settings (core/persistence-status.js defaultControlStripState). */
  interface ControlStripState {
    version: number;
    enabled: boolean;
    visible: boolean;
    collapsed: boolean;
    edge: "left" | "right";
    offsetRatio: number;
    expandedLength: number;
    moduleOrder: string[];
    disabledModules: string[];
    scrollOffset: number;
    hotkey: string;
  }
}

declare global {
  /** The error a refused desk commit throws (core/persistence-status.js deskRecordConflictError). */
  interface DeskCommitError extends CodedError {
    conflicts?: DeskRecordConflict[];
  }
}

declare global {
  /** A Notification Center message (core/persistence-status.js pushSystemNotification). */
  interface SystemNotification {
    id: string;
    message: string;
    messageKey: string;
    messageArgs: unknown[];
    createdAt: Date;
    state: string;
    windowName: string;
    actionId: string;
    actionLabel: string;
    actionLabelKey: string;
    actionLabelArgs: unknown[];
  }

  /** pushSystemNotification's options (core/persistence-status.js). */
  interface SystemNotificationOptions {
    messageKey?: string;
    messageArgs?: unknown[];
    actionLabel?: string;
    actionLabelKey?: string;
    actionLabelArgs?: unknown[];
    replaceId?: string;
    state?: string;
    windowName?: string;
    actionId?: string;
  }

  /** A long task's live record (core/persistence-status.js beginLongTask). */
  interface LongTaskDetails {
    failed?: boolean;
    failureMessage?: string;
    notificationId?: string;
    windowName?: string;
    [field: string]: unknown;
  }

  /** A run receipt file as queryReceipts lists it (core/run-receipts.js). */
  interface RunReceiptFile {
    id?: string;
    createdAt?: string;
    runReceipt?: { status?: string; sourceAppId?: string; [field: string]: unknown };
    [field: string]: unknown;
  }
}

declare global {
  /** What a caller says about text it inserts into TeachText (core/persistence-status.js insertIntoTeachText). */
  interface TeachTextInsertMeta {
    source?: string;
    title?: string;
    outline?: string;
    clips?: string[];
    url?: string;
    plain?: boolean;
  }
}

declare global {
  /** One task's stored half (core/clio-project.js normalizeClioProjectTask). */
  interface ClioProjectTask {
    done: boolean;
    doneAt: string;
    date: string;
    note: string;
  }

  /** A task the writer hung off a section or a stop (core/clio-project.js normalizeClioProjectOwnTask). */
  interface ClioProjectOwnTask extends ClioProjectTask {
    id: string;
    title: string;
    parent: string;
    parentTitle: string;
    orphanedFrom: string;
  }

  /** The stored plan record (core/clio-project.js normalizeClioProjectRecord). */
  interface ClioProjectRecord {
    schemaVersion: number;
    tasks: Record<string, ClioProjectTask>;
    ownTasks: ClioProjectOwnTask[];
    firstLookAnswered: string;
    updatedAt: string;
  }

  /** One node of the derived plan (core/clio-project.js clioProjectPlan). */
  interface ClioProjectNode extends ClioProjectTask {
    id: string;
    kind: "stop" | "section" | "own";
    window: string;
    labelKey: string;
    title: string;
    sectionId: string;
    addressable: boolean;
    parent: string;
    parentTitle?: string;
    orphanedFrom?: string;
  }

  interface ClioProjectPlan {
    nodes: ClioProjectNode[];
    edges: { from: string; to: string; kind: "route" | "section" | "own" }[];
  }

  /** A fact the project record already knows about a node (core/clio-project.js clioProjectEvidence). */
  interface ClioProjectFact {
    key: string;
    count?: number;
    total?: number;
    at?: string;
  }

  type ClioProjectEvidence = Record<string, ClioProjectFact[]>;
}

declare global {
  /** A JSON object from a backup file: shape unknown until validateBackup has checked it. */
  type BackupRecord = Record<string, unknown>;

  /**
   * A Project Hard Disk backup bundle (core/project-disk-backup.js). Typed as
   * validateBackup leaves it: the collections are arrays of objects, every
   * field inside them still unknown.
   */
  interface BackupBundle {
    format?: unknown;
    formatVersion?: unknown;
    exportedAt?: unknown;
    project: BackupRecord;
    folders: BackupRecord[];
    files: BackupRecord[];
    scraps: BackupRecord[];
    trash: BackupRecord[];
    projectCdItems: BackupRecord[];
    references: BackupRecord[];
    documentRevisions: BackupRecord[];
    darkroomRecords: BackupRecord[];
    imageAttachments: BackupRecord[];
    nativeDocuments: BackupRecord[];
    workingSession?: unknown;
    integrity?: unknown;
    counts?: unknown;
    [field: string]: unknown;
  }

  /** validateBackup's answer (core/project-disk-backup.js). */
  interface BackupValidation {
    valid: boolean;
    errors: string[];
    warnings: string[];
    formatVersion: number;
  }

  /**
   * The id maps remapBackup builds, old id to new, one per record type
   * (core/project-disk-backup.js). Keys come from the backup file, so they are
   * looked up as whatever the file held.
   */
  type BackupIdMaps = Record<string, Map<unknown, string>> & {
    project: Map<unknown, string>;
    folder: Map<unknown, string>;
    file: Map<unknown, string>;
    imageAttachment: Map<unknown, string>;
    clioImageInput: Map<unknown, string>;
    revision: Map<unknown, string>;
    trash: Map<unknown, string>;
  };
}

declare global {
  /** A window's inline geometry as CSS strings (core/window-manager.js windowFrameFromInline / applyWindowFrame). */
  interface WindowFrame {
    left: string;
    top: string;
    right: string;
    width: string;
    height: string;
    maxHeight: string;
    transform: string;
  }
}

declare global {
  /** An edge rectangle, as getBoundingClientRect gives it (core/window-manager.js placement). */
  interface EdgeRect {
    left: number;
    top: number;
    right: number;
    bottom: number;
  }
}

declare global {
  /** A Finder volume (core/window-manager.js finderVolumeDefinitions). */
  interface FinderVolume {
    kind: string;
    labelKey: string;
    parentWindowName: string;
    writable: boolean;
    removable: boolean;
    supportsFolders: boolean;
  }

  /** One step of the Finder's path bar (core/window-manager.js finderNavigationSegments). */
  interface FinderSegment {
    windowName: string;
    folderId: string;
    label: string;
    systemFolderPath?: string;
    applicationsFolderPath?: string;
  }
}

declare global {
  /** openWindow's options (core/window-manager.js openWindowInner). */
  interface OpenWindowOptions {
    instance?: string;
    skipFinderMode?: boolean;
    skipPlacement?: boolean;
    skipFocus?: boolean;
    skipLiquidCoverEntrypoint?: boolean;
    skipQuickDraftEntrypoint?: boolean;
    skipSideAsk?: boolean;
    skipJourneyExclusive?: boolean;
    [option: string]: unknown;
  }

  /** The Finder fit and cascade options (core/window-manager.js fitFinderWindowToContents, placeFinderCascadeWindow). */
  interface FinderFitOptions {
    force?: boolean;
    preserveSize?: boolean;
    avoidance?: { top?: number; right?: number; bottom?: number; left?: number };
    baseTop?: number;
  }
}

declare global {
  /**
   * What a window resize reads from its events (core/window-manager.js startWindowResize).
   * The grow box's keyboard path passes a synthetic one with only these fields.
   */
  interface WindowResizeInput {
    clientX: number;
    clientY: number;
    type?: string;
    pointerId?: number;
    currentTarget?: EventTarget | null;
    preventDefault?: () => void;
    stopPropagation?: () => void;
  }
}

declare global {
  /** One collection's fingerprint cache, by record cache key (core/persistence-status.js). */
  type DeskFingerprints = Map<string, DeskFingerprintEntry>;
}

declare global {
  /**
   * A retrieval chunk in app.ts ragChunks: a File Floppy passage (app.ts
   * importFilesToMountedTextDisk), a Project Reference passage
   * (features/project-disk.ts getProjectReferenceChunks) or a derived-index
   * passage (core/derived-index-queue.ts). `embedding` is null where the
   * vector could not be made.
   */
  interface RagChunk {
    id?: string;
    projectId?: string | null;
    source?: string;
    content?: string;
    chunkIndex?: number;
    start?: number;
    end?: number;
    chunkHash?: string;
    chunkingVersion?: unknown;
    referenceId?: string;
    referenceName?: string;
    referenceChunkIndex?: number;
    fromProjectReference?: boolean;
    fromDerivedIndex?: boolean;
    derivedSourceKey?: string;
    embedding?: number[] | null;
    lastQueryScore?: number;
    [field: string]: unknown;
  }

  /** A Project CD item: addProjectCdItem and addProjectCdTextItem build one; app.ts projectCdItems holds them (features/export-import.ts). */
  interface ProjectCdItem extends DeskRecord {
    id: string;
    projectId?: string | null;
    format?: string;
    body?: string;
    sourceKind?: string;
    sourceDocumentId?: string | null;
    claimCheckId?: string;
    burnedAt?: string;
    metadata?: { reviewDeskComplete?: boolean; workflowState?: string; [field: string]: unknown };
  }

  /** The DocMap window's saved map as app.ts currentDocMap holds it (features/docmap.ts builds it). */
  interface DocMapSourceMeta {
    rangeMode?: string;
    sourceId?: string;
    fileName?: string;
    [field: string]: unknown;
  }
  interface DocMapVideoHkrrLabel {
    type?: string;
    label?: string;
    reason?: string;
    facts?: unknown[];
  }
  interface DocMapNode {
    id: string;
    title: string;
    summary: string;
    kind: string;
    quote: string;
    cluster: string;
    importance: number;
    sourceLabel?: string;
    timeStart?: string;
    timeEnd?: string;
    sourceId?: string;
    function?: string;
    claims?: string[];
    notableLines?: string[];
    hkrr?: DocMapVideoHkrrLabel[];
  }
  interface DocMapEdge {
    id: string;
    from: string;
    to: string;
    label: string;
    type: string;
  }
  interface DocMap {
    id: string;
    title: string;
    central: DocMapNode;
    sourceLabel?: string;
    sourceScope?: string;
    sourceText?: string;
    sourceMeta?: DocMapSourceMeta | null;
    layout?: string;
    status?: string;
    traceability?: string;
    createdAt?: string;
    savedAt?: string;
    markdown?: string;
    nodes: DocMapNode[];
    edges: DocMapEdge[];
    clusters?: string[];
    kind?: string;
    hkrrOverlay?: { nodeId?: string; labels?: DocMapVideoHkrrLabel[] }[];
  }
}
