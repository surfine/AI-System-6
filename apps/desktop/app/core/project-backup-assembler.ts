// @ts-check
// Single Project Backup assembler.
//
// Normal Export and Recovery Export must produce byte-identical schema, so
// both go through this one assembler. A `source` adapter supplies the nine
// project-level durable collections; the caller decides whether they come
// from the desktop runtime's memory or straight from IndexedDB.
//
// The assembler attaches integrity AND verifies it before returning, so a
// bundle is never handed to the caller with a hash that its own structure
// contradicts. When a future Project-level durable object is added, it has to
// appear here — which is exactly the point.

import { storageVersion } from "../../app.ts";

window.AISystem6ProjectBackupAssembler = (() => {
  /** A project-level collection item, as the assembler reads it.
 */
type BackupRecord=DeskRecord;
  /** A native Office document row from the nativeDocuments store.
 */
type NativeDocumentRow={ id?: string; projectId?: string; format?: string; byteLength?: number; sha256?: string; updatedAt?: string; bytes?: ArrayBuffer|Uint8Array; };
  /** The adapter both exporters use to supply the durable collections.
 */
type ProjectBackupSource={
getProject: (id: string) => Promise<unknown>;
getFolders: (id: string) => Promise<unknown[]>;
getFiles: (id: string) => Promise<unknown[]>;
getScraps: (id: string) => Promise<unknown[]>;
getTrash: (id: string) => Promise<unknown[]>;
getProjectCdItems: (id: string) => Promise<unknown[]>;
getReferences: (id: string) => Promise<unknown[]>;
getDocumentRevisions: (id: string) => Promise<unknown[]>;
getDarkroomRecords: (id: string) => Promise<unknown[]>;
getWorkingSession?: (id: string) => Promise<unknown>;
getImageAttachments?: (id: string) => Promise<unknown[]>;
getNativeDocuments?: (ids: string[]) => Promise<unknown[]>;
};
  async function readCollection(getter: (id: string) => Promise<unknown[]>, projectId: string, fallback: BackupRecord[] = []): Promise<BackupRecord[]> {
    const value = await getter(projectId);
    return (Array.isArray(value) ? value as BackupRecord[] : fallback);
  }

  /** Every nativeDocumentId the project's files and Trash name (v8). */
  function officeDocumentIds(files: BackupRecord[], trash: BackupRecord[]): string[] {
    const ids: Set<string> = new Set();
    const visit = (file: BackupRecord) => {
      if (file && file.type === "office" && typeof file.nativeDocumentId === "string" && file.nativeDocumentId) ids.add(file.nativeDocumentId);
    };
    files.forEach(visit);
    trash.forEach((item) => {
      const original = (item && item.originalData as BackupRecord);
      if (!original) return;
      visit(original);
      (Array.isArray(original.files) ? original.files : []).forEach(visit);
    });
    return [...ids];
  }

  function bytesToBase64(bytes: ArrayBuffer|Uint8Array) {
    const view = new Uint8Array(bytes);
    let binary = "";
    for (let offset = 0; offset < view.length; offset += 0x8000) {
      binary += (String.fromCharCode as ({ apply: (thisArg: unknown, args: ArrayLike<number>) => string })).apply(null, view.subarray(offset, offset + 0x8000));
    }
    return btoa(binary);
  }

  /**
   * The Office documents' bytes, read from the nativeDocuments store for both
   * Normal and Recovery Export (the bytes never live in the desk's memory). A
   * row that cannot be read fails the export: a backup that silently lost a
   * document would restore an Office file with nothing in it.
   */
  async function readNativeDocuments(ids: string[], source: ProjectBackupSource) {
    if (!ids.length) return [];
    const rows = typeof source.getNativeDocuments === "function"
      ? await source.getNativeDocuments(ids)
      : await (async () => {
        const results = await window.AISystem6StoragePort.readBatch(
          ids.map((id) => ({ store: "nativeDocuments", key: id }))
        );
        return results.map((result) => (result.ok ? result.value : undefined));
      })();
    return ids.map((id, index) => {
      const row = ((rows || [])[index] as NativeDocumentRow | undefined);
      if (!row || !row.bytes) throw new Error(`An Office document's bytes are missing (${id}).`);
      return {
        id: row.id,
        projectId: row.projectId || "",
        format: row.format,
        byteLength: row.byteLength,
        sha256: row.sha256 || "",
        updatedAt: row.updatedAt || "",
        base64: bytesToBase64(row.bytes),
      };
    });
  }

  async function assembleProjectBackup({ projectId, source }: { projectId: string; source: ProjectBackupSource; }) {
    // The assembler needs the schema's format version, integrity and validator;
    // both are lazy now, and the assembler's own loader brings the schema too.
    if (typeof window.AISystem6LazyLoader.ensureProjectDiskBackupModule === "function") await window.AISystem6LazyLoader.ensureProjectDiskBackupModule();
    const project = (await source.getProject(projectId) as Record<string, unknown>);
    if (!project) return null;
    // The desktop scene is optional: a disk with no scene exports as before,
    // and a read failure never fails the backup of the durable data.
    const workingSession = await Promise.resolve()
      .then(() => source.getWorkingSession?.(projectId))
      .catch(() => null);
    const [folders, files, scraps, trash, projectCdItems, references, documentRevisions, darkroomRecords, imageAttachments] = await Promise.all([
      readCollection(source.getFolders, projectId),
      readCollection(source.getFiles, projectId),
      readCollection(source.getScraps, projectId),
      readCollection(source.getTrash, projectId),
      readCollection(source.getProjectCdItems, projectId),
      readCollection(source.getReferences, projectId),
      readCollection(source.getDocumentRevisions, projectId),
      readCollection(source.getDarkroomRecords, projectId),
      readCollection((source.getImageAttachments as ((id: string) => Promise<unknown[]>)), projectId),
    ]);
    const nativeDocuments = await readNativeDocuments(officeDocumentIds(files, trash), source);
    const bundle: Record<string,unknown> = {
      format: "ai-system-6-project-disk",
      formatVersion: window.AISystem6ProjectDiskBackup.currentFormatVersion,
      schemaVersion: window.AISystem6StoragePort.schemaVersion,
      appVersion: window.AISystem6BuildInfo?.version || "",
      appBuild: window.AISystem6BuildInfo?.build || "",
      storageVersion,
      exportedAt: new Date().toISOString(),
      projectRevision: project.updatedAt || "",
      project,
      folders,
      files,
      scraps,
      trash,
      projectCdItems,
      references,
      documentRevisions,
      darkroomRecords,
      imageAttachments,
      nativeDocuments,
    };
    if (workingSession && typeof workingSession === "object") bundle.workingSession = workingSession;
    const attached = await window.AISystem6ProjectDiskBackup.attachIntegrity(bundle);
    const verified = await window.AISystem6ProjectDiskBackup.verifyIntegrity(attached);
    const validation = window.AISystem6ProjectDiskBackup.validateBackup(attached);
    return {
      bundle: attached,
      verified,
      validation,
      ready: verified.valid === true && validation.valid === true,
    };
  }

  return Object.freeze({
    assembleProjectBackup,
  });
})();
