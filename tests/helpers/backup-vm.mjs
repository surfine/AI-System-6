// VM builder for real Project Backup / Recovery integrity tests: loads the
// real project-disk-backup, project-backup-assembler and recovery-storage
// modules over one in-memory IndexedDB-shaped store map.

import vm from "node:vm";
import { installTrBridge } from "./i18n-bridge.mjs";
import { webcrypto } from "node:crypto";
import { read } from "./feature-test-harness.mjs";

const backupSource = read("app/core/project-disk-backup.js");
const assemblerSource = read("app/core/project-backup-assembler.js");
const recoverySource = read("app/core/recovery-storage.js");

export function createBackupVm(seed = {}) {
  const keyval = { ...(seed.keyval || {}) };
  const stores = {
    projects: seed.projects || [],
    scraps: seed.scraps || [],
    trashItems: seed.trash || [],
    chatFolders: seed.folders || [],
    chatFiles: seed.files || [],
    projectReferences: seed.references || [],
    imageAttachments: seed.imageAttachments || [],
  };
  const dbStub = {
    close() {},
    transaction(storeNames, mode) {
      return {
        objectStore(name) {
          return {
            getAll: () => Promise.resolve(stores[name] || []),
            getAllKeys: () => Promise.resolve(Object.keys(keyval)),
            get: (key) => Promise.resolve(keyval[key]),
          };
        },
      };
    },
  };
  const context = vm.createContext({
    console,
    crypto: webcrypto,
    TextEncoder,
    setTimeout,
    clearTimeout,
    openAppDb: async () => dbStub,
    idbRequest: (request) => Promise.resolve(request),
    keyvalStoreName: "keyval",
    projectsStoreName: "projects",
    scrapsStoreName: "scraps",
    trashStoreName: "trashItems",
    chatFoldersStoreName: "chatFolders",
    chatFilesStoreName: "chatFiles",
    referenceStoreName: "projectReferences",
    imageAttachmentsStoreName: "imageAttachments",
    indexedDbVersion: 3,
    storageVersion: 2,
    window: {
      AISystem6StorageTransactions: {
        runTransaction: async (db, storeNames, mode, operation) => operation({
          objectStore: (name) => ({
            getAll: () => Promise.resolve(stores[name] || []),
            get: (key) => Promise.resolve(keyval[key]),
          }),
        }),
      },
      AISystem6BuildInfo: { version: "1.0.36", build: "20260809.10" },
      AISystem6StoragePort: {
        schemaVersion: 1,
        get: async (_store, key) => keyval[key],
        getAll: async (store) => stores[store] || [],
        putKeyed: async (_store, value, key) => { keyval[key] = value; },
        keys: async () => Object.keys(keyval),
        readBatch: async (ops) => ops.map((op) => ({ op, ok: true, value: keyval[op.key] })),
        readAllBatch: async (names) => Object.fromEntries(names.map((name) => [name, stores[name] || []])),
      },
    },
  });
  installTrBridge(context);
  vm.runInContext(backupSource, context);
context.AISystem6LazyLoader = new Proxy({}, { get: (_, key) => (typeof context[key] === "function" ? context[key] : async () => undefined) });
context.window.AISystem6LazyLoader = context.AISystem6LazyLoader;
  vm.runInContext(assemblerSource, context);
  vm.runInContext(recoverySource, context);
  return {
    context,
    keyval,
    stores,
    backup: context.window.AISystem6ProjectDiskBackup,
    assembler: context.window.AISystem6ProjectBackupAssembler,
    recovery: context.window.AISystem6RecoveryStorage,
  };
}

export function seedComplexProject() {
  const now = "2026-08-09T12:00:00.000Z";
  const project = {
    id: "p1",
    name: "Integrity Article",
    updatedAt: now,
    createdAt: now,
    quickDraft: {
      stage: "draft",
      workspace: {
        body: "工作稿正文",
        title: "Integrity Article",
        projectDocId: "file-1",
        versions: [],
        protectedRanges: [],
        composition: {},
        adjustmentLayers: [],
        materials: [],
        intake: { setup: { scenario: "bili-dynamic", targetDuration: "280w" } },
      },
    },
    // A tab keeps its file id twice -- under backing.id and under
    // state.activeTextFileId -- and neither key is a name the generic
    // relation table knows, so both once crossed an import untouched. The
    // fixture carries them, and a DocMap tab's two nested ids, so the
    // round-trip contract can see what it never saw before.
    documentTabs: [
      {
        id: "tab-manuscript",
        app: "teachText",
        role: "manuscript",
        title: "Integrity Article",
        backing: { type: "manuscript", id: "file-1" },
        state: { activeTextFileId: "file-1", documentRole: "manuscript", body: "正文\n\n![白板照片](aisystem6-image:img-1)\n" },
        order: 0,
      },
      {
        id: "tab-scratch",
        app: "teachText",
        role: "scratch_file",
        title: "notes.md",
        backing: { type: "projectText", id: "file-2" },
        state: { activeTextFileId: "file-2", body: "笔记" },
        order: 1,
      },
      {
        id: "tab-docmap",
        app: "docMap",
        role: "docmap",
        title: "map",
        backing: { type: "scratch", id: "file-1" },
        state: {
          origin: { documentId: "file-1" },
          map: { sourceMeta: { fileId: "file-1" } },
        },
        order: 2,
      },
      {
        // A backing type with no project-side referent must be left alone.
        id: "tab-web",
        app: "reader",
        role: "web_navigation",
        title: "source",
        backing: { type: "webNavigation", id: "not-a-record-id", url: "https://example.invalid/" },
        state: {},
        order: 3,
      },
    ],
    activeDocumentTabIds: { reader: null, teachText: "tab-manuscript", docMap: null, timeMachine: null },
  };
  const folders = [
    { id: "folder-1", projectId: "p1", name: "Documents", parentId: "" },
    { id: "folder-2", projectId: "p1", name: "Drafts", parentId: "folder-1" },
  ];
  const files = [
    { id: "file-1", projectId: "p1", type: "text", name: "manuscript.md", body: "正文\n\n![白板照片](aisystem6-image:img-1)\n", folderId: "folder-1", durable: true, updatedAt: now },
    { id: "file-2", projectId: "p1", type: "text", name: "notes.md", body: "笔记", folderId: "folder-2", durable: true, updatedAt: now },
    {
      id: "file-3",
      projectId: "p1",
      type: "alias",
      name: "alias-to-manuscript",
      folderId: "folder-1",
      aliasTarget: { kind: "file", id: "file-1" },
      updatedAt: now,
    },
  ];
  const reference = {
    id: "ref-1",
    projectId: "p1",
    name: "Primary Source",
    enabled: true,
    updatedAt: now,
    chunks: [{ id: "chunk-1", text: "来源片段" }],
  };
  const scraps = [
    { id: "scrap-1", projectId: "p1", text: "引用一段", sourceFileId: "file-1", updatedAt: now },
    { id: "scrap-2", projectId: "p1", text: "参考来源片段", sourceReferenceId: "ref-1", updatedAt: now },
  ];
  const trash = [{ id: "trash-1", projectId: "p1", name: "deleted.md", body: "删除的内容", updatedAt: now }];
  const projectCdItems = [{ id: "cd-1", projectId: "p1", title: "Export Deck", sourceFileId: "file-1", sourceKind: "markdown", updatedAt: now }];
  const revisions = [
    { id: "rev-1", projectId: "p1", documentId: "file-1", parentRevisionId: "", body: "第一版", createdAt: now, contentHash: "seed-hash-1", operation: "create", origin: "test" },
    { id: "rev-2", projectId: "p1", documentId: "file-1", parentRevisionId: "rev-1", body: "第二版", createdAt: now, contentHash: "seed-hash-2", operation: "update", origin: "test" },
  ];
  return {
    keyval: {
      settings: { projectCdItems },
      "documentRevisions:p1:file-1": revisions,
    },
    projects: [project],
    folders,
    files,
    scraps,
    trash,
    references: [reference],
    // A picture, and the two ways the project points at one: a scrap that
    // lists it by id, and a manuscript that cites it inside its own prose.
    // The prose pointer is the one no generic remapper can see.
    imageAttachments: [{
      id: "img-1",
      projectId: "p1",
      surface: "questionSheet",
      name: "whiteboard.png",
      alt: "A photographed whiteboard",
      type: "image/png",
      size: 2048,
      originalDataUrl: "data:image/png;base64,AAAAoriginal",
      previewDataUrl: "data:image/jpeg;base64,AAAApreview",
      width: 3024,
      height: 2016,
      previewWidth: 960,
      previewHeight: 640,
      previewSize: 512,
      createdAt: now,
    }],
  };
}
