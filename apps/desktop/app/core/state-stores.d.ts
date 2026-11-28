/**
 * Ambient declarations for the shared classic-script globals that
 * state-stores.js reads. The bundle is concatenated classic scripts; these
 * names come from other modules and are intentionally global.
 */
declare const projects: any[];
declare const chatFiles: any[];
declare const chatFolders: any[];
declare const scraps: any[];
declare const projectReferences: any[];
declare const projectCdItems: any[];
declare const trashItems: any[];
declare const ragChunks: any[];
declare const lastContextBudget: any;
declare const lastRetrievedContextItems: any[];
declare const activeProjectId: string;
declare const activeTextFileId: string;
declare const questionSheetBodyInput: HTMLTextAreaElement | null;
declare const teachTextBodyInput: HTMLTextAreaElement | null;
declare let selectedChatFileId: string;
declare const teachTextWorkflowState: string;
declare const keyvalStoreName: string;
declare const modelCatalog: any[];
declare let runtimeEnvironment: string;
declare const workspaceProfile: string;
declare const modalScrim: HTMLElement;
declare function getActiveProject(): any;
declare function getProjectFiles(): any[];
declare function getLocalModelRequestName(): string;
declare function isManualLocalModelMode(): boolean;
declare function setSelectOptions(select: any, catalog: any[], previous: string): void;
declare function setStatus(message: string): void;
declare function pushSystemNotification(message: string, options?: any): string;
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
declare function createDocumentRevision(options: any): Promise<any>;
declare const crypto: Crypto;
declare const structuredClone: typeof globalThis.structuredClone;
declare const localStorage: Storage;

interface Window {
  // Installed by installLazyFunctionStub in config.js; a lazy stub until the
  // project-cd-print module replaces it with the real function.
  openPageSetup?: () => void | Promise<any>;
  lastTaskRunManifest?: any;
  lastContextManifest?: any;
  AISystem6StorageTransactions?: any;
  /** core/storage-port.js — the desk's only storage boundary (P1a). */
  AISystem6StoragePort?: {
    get(store: string, key: IDBValidKey): Promise<any>;
    getAll(store: string): Promise<any[]>;
    put(store: string, value: any): Promise<void>;
    putKeyed(store: string, value: any, key: IDBValidKey): Promise<void>;
    delete(store: string, key: IDBValidKey): Promise<void>;
    keys(store: string): Promise<IDBValidKey[]>;
    readBatch(ops: Array<{ store: string, key: IDBValidKey }>): Promise<Array<{ op: any, ok: boolean, value?: any }>>;
    readAllBatch(stores: string[]): Promise<Record<string, any[]>>;
    readSnapshot(stores: string[]): Promise<Record<string, { values: any[], keys: IDBValidKey[] }>>;
    writeBatch(ops: any[], options?: { expectFence?: any, abortIf?: () => Error | null }): Promise<void>;
    mutateBatch(ops: any[], options?: { expectFence?: any, abortIf?: () => Error | null }): Promise<any[]>;
    schemaVersion?: number;
    available?(): boolean;
    appState?: {
      get(groupId: string, key: string): Promise<any>;
      getMany(groupId: string, keys: string[]): Promise<Record<string, any>>;
      keys(groupId: string): Promise<string[]>;
      put(groupId: string, key: string, value: any): Promise<void>;
      putMany(groupId: string, entries: Array<{ key: string, value: any }>): Promise<void>;
      delete(groupId: string, key: string): Promise<void>;
    };
    legacyAppRecord(source: { db: string, store: string, record: any }): Promise<any>;
    legacyAppDatabaseExists(name: string): Promise<boolean>;
  };
  AISystem6DerivedIndexQueue?: any;
  AISystem6DesktopMaintenance?: any;
  AISystem6DesktopMaintenanceLoaded?: boolean;
  AISystem6ProjectDiskBackup?: any;
  AISystem6ModelRoles?: any;
  AISystem6ModelTaskRuntime?: any;
  AISystem6DocumentRevisions?: any;
  AISystem6StateStores?: any;
  AISystem6ApplicationRegistry?: any;
  AISystem6RunReceipts?: any;
  AISystem6AssistantActivity?: any;
}
