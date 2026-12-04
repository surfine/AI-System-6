// @ts-check
// Startup-recovery storage access. This module reads project data through the
// storage port so the Recovery panel keeps working even when the normal desktop
// runtime never finished loading. It intentionally depends only on:
//   - the storage port and the desk's store names
//   - the project backup schema (AISystem6ProjectDiskBackup)
// It never touches the `projects` global, activeProjectId, the Finder, the
// desktop, or handleAction.

import { chatFilesStoreName, chatFoldersStoreName, imageAttachmentsStoreName, keyvalStoreName, projectsStoreName, referenceStoreName, scrapsStoreName, trashStoreName } from "../../app.ts";
import { readWorkingSessionForBackup } from "./working-session.ts";

window.AISystem6RecoveryStorage = ((() => {
  async function readKeys(prefix: string) {
    const keys = await window.AISystem6StoragePort.keys(keyvalStoreName);
    return (keys.filter((key) => typeof key === "string" && key.startsWith(prefix)) as string[]);
  }

  async function readKeyValues(keys: string[]) {
    if (!keys.length) return [];
    const results = await window.AISystem6StoragePort.readBatch(
      keys.map((key) => ({ store: keyvalStoreName, key }))
    );
    return results.map((result) => (result.ok ? result.value : undefined));
  }

  async function readProjectDocumentRevisions(projectId: string) {
    const revisions: unknown[] = [];
    const prefix = `documentRevisions:${String(projectId || "")}:`;
    const values = await readKeyValues(await readKeys(prefix));
    for (const value of values) {
      if (Array.isArray(value)) revisions.push(...value);
    }
    return revisions;
  }

  async function readProjectDarkroomRecords(projectId: string) {
    const records: Record<string,unknown>[] = [];
    const prefix = `darkroom:${String(projectId || "")}:`;
    const keys = await readKeys(prefix);
    const values = await readKeyValues(keys);
    keys.forEach((key, index) => {
      const documentId = key.slice(prefix.length);
      const value = values[index];
      if (!documentId || !value || typeof value !== "object" || Array.isArray(value)) return;
      records.push({ ...value, projectId: String(projectId || ""), documentId });
    });
    return records;
  }

  async function listRecoverableProjects() {
    const stored = await window.AISystem6StoragePort.getAll(projectsStoreName);
    return (Array.isArray(stored) ? stored : [])
      .filter((project): project is { id: string; name?: unknown; updatedAt?: unknown; createdAt?: unknown } => Boolean(project) && typeof (project as { id?: unknown }).id === "string")
      .map((project) => ({
        id: project.id,
        name: String(project.name || "Untitled Project"),
        updatedAt: String(project.updatedAt || project.createdAt || ""),
      }))
      .sort((left, right) => (right.updatedAt || "").localeCompare(left.updatedAt || ""));
  }

  async function exportRecoveryProjectBackup(projectId: string) {
    {
      const [snapshot, settings] = (await Promise.all([
        window.AISystem6StoragePort.readAllBatch([
          projectsStoreName, scrapsStoreName, trashStoreName,
          chatFoldersStoreName, chatFilesStoreName, referenceStoreName,
          imageAttachmentsStoreName,
        ]),
        window.AISystem6StoragePort.get(keyvalStoreName, "settings"),
      ]) as [Record<string, Record<string, unknown>[]>, { projectCdItems?: unknown } | null]);
      const storedProjects = snapshot[projectsStoreName] || [];
      const storedScraps = snapshot[scrapsStoreName] || [];
      const storedTrash = snapshot[trashStoreName] || [];
      const storedFolders = snapshot[chatFoldersStoreName] || [];
      const storedFiles = snapshot[chatFilesStoreName] || [];
      const storedReferences = snapshot[referenceStoreName] || [];
      const storedImageAttachments = snapshot[imageAttachmentsStoreName] || [];
      const result = await window.AISystem6ProjectBackupAssembler.assembleProjectBackup({
        projectId,
        source: {
          getProject: async () => (Array.isArray(storedProjects) ? storedProjects : [])
            .find((entry: Record<string,unknown>) => entry && entry.id === projectId) || null,
          getFolders: async () => (Array.isArray(storedFolders) ? storedFolders : []).filter((entry: Record<string,unknown>) => entry?.projectId === projectId),
          getFiles: async () => (Array.isArray(storedFiles) ? storedFiles : []).filter((entry: Record<string,unknown>) => entry?.projectId === projectId),
          getScraps: async () => (Array.isArray(storedScraps) ? storedScraps : []).filter((entry: Record<string,unknown>) => entry?.projectId === projectId),
          getTrash: async () => (Array.isArray(storedTrash) ? storedTrash : []).filter((entry: Record<string,unknown>) => entry?.projectId === projectId),
          getProjectCdItems: async () => (Array.isArray(settings?.projectCdItems) ? settings.projectCdItems : [])
            .filter((entry: Record<string,unknown>) => entry?.projectId === projectId),
          getReferences: async () => (Array.isArray(storedReferences) ? storedReferences : [])
            .filter((entry: Record<string,unknown>) => entry?.projectId === projectId),
          getDocumentRevisions: () => readProjectDocumentRevisions(projectId),
          getDarkroomRecords: () => readProjectDarkroomRecords(projectId),
          getImageAttachments: async () => (Array.isArray(storedImageAttachments) ? storedImageAttachments : [])
            .filter((entry: Record<string,unknown>) => entry?.projectId === projectId),
          getWorkingSession: () => readWorkingSessionForBackup(projectId),
        },
      });
      return result && result.ready ? result.bundle : null;
    }
  }

  async function recoveryStorageStatus() {
    try {
      const projects = await listRecoverableProjects();
      return { readable: true, projectCount: projects.length };
    } catch {
      return { readable: false, projectCount: 0 };
    }
  }

  return Object.freeze({
    listRecoverableProjects,
    exportRecoveryProjectBackup,
    recoveryStorageStatus,
  });
})() as typeof window.AISystem6RecoveryStorage);
