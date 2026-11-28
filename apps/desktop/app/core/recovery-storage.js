// @ts-check
// Startup-recovery storage access. This module reads project data through the
// storage port so the Recovery panel keeps working even when the normal desktop
// runtime never finished loading. It intentionally depends only on:
//   - the storage port and the desk's store names
//   - the project backup schema (AISystem6ProjectDiskBackup)
// It never touches the `projects` global, activeProjectId, the Finder, the
// desktop, or handleAction.

window.AISystem6RecoveryStorage = (() => {
  /** @param {any} [prefix] */
  async function readKeys(prefix) {
    const keys = await window.AISystem6StoragePort.keys(keyvalStoreName);
    return keys.filter((key) => typeof key === "string" && key.startsWith(prefix));
  }

  /** @param {any} [keys] */
  async function readKeyValues(keys) {
    if (!keys.length) return [];
    const results = await window.AISystem6StoragePort.readBatch(
      keys.map((/** @type {any} */ key) => ({ store: keyvalStoreName, key }))
    );
    return results.map((result) => (result.ok ? result.value : undefined));
  }

  /** @param {any} [projectId] */
  async function readProjectDocumentRevisions(projectId) {
    const revisions = [];
    const prefix = `documentRevisions:${String(projectId || "")}:`;
    const values = await readKeyValues(await readKeys(prefix));
    for (const value of values) {
      if (Array.isArray(value)) revisions.push(...value);
    }
    return revisions;
  }

  /** @param {any} [projectId] */
  async function readProjectDarkroomRecords(projectId) {
    /** @type {any} */
    const records = [];
    const prefix = `darkroom:${String(projectId || "")}:`;
    const keys = await readKeys(prefix);
    const values = await readKeyValues(keys);
    keys.forEach((/** @type {any} */ key, index) => {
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
      .filter((/** @type {any} */ project) => project && typeof project.id === "string")
      .map((/** @type {any} */ project) => ({
        id: project.id,
        name: String(project.name || "Untitled Project"),
        updatedAt: String(project.updatedAt || project.createdAt || ""),
      }))
      .sort((left, right) => (right.updatedAt || "").localeCompare(left.updatedAt || ""));
  }

  /** @param {any} [projectId] */
  async function exportRecoveryProjectBackup(projectId) {
    {
      /** @type {[any, any]} */
      const [snapshot, settings] = await Promise.all([
        window.AISystem6StoragePort.readAllBatch([
          projectsStoreName, scrapsStoreName, trashStoreName,
          chatFoldersStoreName, chatFilesStoreName, referenceStoreName,
          imageAttachmentsStoreName,
        ]),
        window.AISystem6StoragePort.get(keyvalStoreName, "settings"),
      ]);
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
            .find((/** @type {any} */ entry) => entry && entry.id === projectId) || null,
          getFolders: async () => (Array.isArray(storedFolders) ? storedFolders : []).filter((/** @type {any} */ entry) => entry?.projectId === projectId),
          getFiles: async () => (Array.isArray(storedFiles) ? storedFiles : []).filter((/** @type {any} */ entry) => entry?.projectId === projectId),
          getScraps: async () => (Array.isArray(storedScraps) ? storedScraps : []).filter((/** @type {any} */ entry) => entry?.projectId === projectId),
          getTrash: async () => (Array.isArray(storedTrash) ? storedTrash : []).filter((/** @type {any} */ entry) => entry?.projectId === projectId),
          getProjectCdItems: async () => (Array.isArray(settings?.projectCdItems) ? settings.projectCdItems : [])
            .filter((/** @type {any} */ entry) => entry?.projectId === projectId),
          getReferences: async () => (Array.isArray(storedReferences) ? storedReferences : [])
            .filter((/** @type {any} */ entry) => entry?.projectId === projectId),
          getDocumentRevisions: () => readProjectDocumentRevisions(projectId),
          getDarkroomRecords: () => readProjectDarkroomRecords(projectId),
          getImageAttachments: async () => (Array.isArray(storedImageAttachments) ? storedImageAttachments : [])
            .filter((/** @type {any} */ entry) => entry?.projectId === projectId),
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
})();
