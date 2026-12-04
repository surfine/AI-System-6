/**
 * Ambient declarations for the shared classic-script globals that
 * state-stores.js reads. The bundle is concatenated classic scripts; these
 * names come from other modules and are intentionally global.
 */
interface StateStoreRecord extends DeskRecord {
  id?: string;
  projectId?: string;
  parentId?: string | null;
  folderId?: string | null;
  fileId?: string | null;
  sourceId?: string | null;
  referenceId?: string | null;
  aliasTarget?: { id?: string } | null;
  sourceIds?: string[];
  originalLocation?: string;
  title?: string;
  name?: string;
}

declare const projects: ProjectRecord[];
declare const chatFiles: StateStoreRecord[];
declare const chatFolders: StateStoreRecord[];
declare const scraps: StateStoreRecord[];
declare const projectReferences: StateStoreRecord[];
declare const projectCdItems: StateStoreRecord[];
declare const trashItems: StateStoreRecord[];
declare const ragChunks: StateStoreRecord[];
declare const lastContextBudget: DeskRecord | null;
declare const lastRetrievedContextItems: DeskRecord[];
declare const activeProjectId: string;
declare const activeTextFileId: string;
declare const questionSheetBodyInput: HTMLTextAreaElement | null;
declare const teachTextBodyInput: HTMLTextAreaElement | null;
declare let selectedChatFileId: string;
declare const teachTextWorkflowState: string;
declare const keyvalStoreName: string;
declare const modelCatalog: DeskRecord[];
declare let runtimeEnvironment: string;
declare const workspaceProfile: string;
declare const modalScrim: HTMLElement;
declare function getActiveProject(): ProjectRecord | null;
declare function getProjectFiles(): DeskRecord[];
declare function getLocalModelRequestName(): string;
declare function isManualLocalModelMode(): boolean;
declare function setSelectOptions(select: HTMLSelectElement | null, catalog: DeskRecord[], previous: string): void;
declare function setStatus(message: string): void;
declare function pushSystemNotification(message: string, options?: DeskRecord): string;
declare function renderDocuments(): void;
declare function renderProjectDisks(): void;
declare function renderScraps(): void;
declare function renderTrash(): void;
declare function renderProjectCd(): void;
declare function markTeachTextModified(): void;
declare function refreshTeachTextDocumentState(): void;
declare const teachTextStatusEl: HTMLElement | null;
declare function setTeachTextStatus(key: string): void;
declare function scheduleRenderTasks(kind: string): void;
declare function updateMenuState(): void;
// The menu bar caches its [data-action] rows. A feature that rebuilds rows
// inside a popover has to say so, or the next pass greys yesterday's buttons.
declare function invalidateMenuActionCache(): void;
declare function createDocumentRevision(options: DeskRecord): Promise<DeskRecord | null>;
declare const crypto: Crypto;
declare const structuredClone: typeof globalThis.structuredClone;
declare const localStorage: Storage;

interface Window {
  // Installed by installLazyFunctionStub in config.js; a lazy stub until the
  // project-cd-print module replaces it with the real function.
  openPageSetup?: () => void | Promise<unknown>;
  lastTaskRunManifest?: DeskRecord | null;
  lastContextManifest?: DeskRecord | null;
  AISystem6StorageTransactions?: Record<string, unknown>;
  /** core/storage-port.js — the desk's only storage boundary (P1a). */
  AISystem6StoragePort?: {
    get(store: string, key: IDBValidKey): Promise<unknown>;
    getAll(store: string): Promise<unknown[]>;
    put(store: string, value: unknown): Promise<void>;
    putKeyed(store: string, value: unknown, key: IDBValidKey): Promise<void>;
    delete(store: string, key: IDBValidKey): Promise<void>;
    keys(store: string): Promise<IDBValidKey[]>;
    readBatch(
      ops: Array<{ store: string; key: IDBValidKey }>,
    ): Promise<Array<{ op: { store: string; key: IDBValidKey }; ok: boolean; value?: unknown }>>;
    readAllBatch(stores: string[]): Promise<Record<string, unknown[]>>;
    readSnapshot(stores: string[]): Promise<Record<string, { values: unknown[]; keys: IDBValidKey[] }>>;
    writeBatch(ops: DeskRecord[], options?: { expectFence?: unknown; abortIf?: () => Error | null }): Promise<void>;
    mutateBatch(
      ops: DeskRecord[],
      options?: { expectFence?: unknown; abortIf?: () => Error | null },
    ): Promise<unknown[]>;
    schemaVersion?: number;
    available?(): boolean;
    appState?: {
      get(groupId: string, key: string): Promise<unknown>;
      getMany(groupId: string, keys: string[]): Promise<Record<string, unknown>>;
      keys(groupId: string): Promise<string[]>;
      put(groupId: string, key: string, value: unknown): Promise<void>;
      putMany(groupId: string, entries: Array<{ key: string; value: unknown }>): Promise<void>;
      delete(groupId: string, key: string): Promise<void>;
    };
    legacyAppRecord(source: { db: string; store: string; record: unknown }): Promise<unknown>;
    legacyAppDatabaseExists(name: string): Promise<boolean>;
  };
  AISystem6DerivedIndexQueue?: {
    getState?: () => {
      schemaVersion?: number;
      sources?: Record<string, { projectId?: string; products?: Record<string, { stale?: boolean }> }>;
    };
    enqueue?: (kind: string, options?: DeskRecord) => unknown;
    rebuildProject?: (projectId: string, options?: DeskRecord) => unknown;
    afterProjectCommit?: (options?: DeskRecord) => unknown;
    [key: string]: unknown;
  };
  AISystem6DesktopMaintenance?: Record<string, unknown>;
  AISystem6DesktopMaintenanceLoaded?: boolean;
  AISystem6ProjectDiskBackup?: Record<string, unknown>;
  AISystem6ModelRoles?: {
    roleForTaskKind?: (taskKind?: string) => string;
    readSettings?: () => DeskRecord;
    setRoleModel?: (role: string, modelId: string) => DeskRecord;
    resolveForTask?: (taskKind: string, options?: DeskRecord) => { model: string; role: string; fallbackReason: string };
    syncSelects?: (catalog?: DeskRecord[]) => void;
    roleNames?: readonly string[];
    require?: (...args: unknown[]) => unknown;
    [key: string]: unknown;
  };
  AISystem6ModelTaskRuntime?: {
    taskContractRegistry?: {
      require(kind: string): { modelRole?: string } | null;
    };
    require?: (...args: unknown[]) => unknown;
    [key: string]: unknown;
  };
  AISystem6DocumentRevisions?: Record<string, unknown>;
  AISystem6StateStores?: Record<string, unknown>;
  AISystem6ApplicationRegistry?: Record<string, unknown>;
  AISystem6RunReceipts?: Record<string, unknown>;
  AISystem6AssistantActivity?: Record<string, unknown>;
}
