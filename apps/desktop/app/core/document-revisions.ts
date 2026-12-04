// @ts-check

// A local handle on the desk-state save (floppy budget).
import { activeProjectId, activeTextFileId, assignSelectedChatFileId, chatFiles, keyvalStoreName, modalScrim, projects, teachTextBodyInput, teachTextStatusEl, teachTextWorkflowState } from "../../app.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { markDeskDirty, setStatus } from "./persistence-status.ts";
import { getProjectFiles } from "../features/project-disk.ts";
import { renderDocuments } from "../windows/windows/documents/window.ts";
import { renderProjectDisks } from "../windows/windows/project-disk/window.ts";
import { isTeachTextManuscriptRole, markTeachTextModified, refreshTeachTextDocumentState, setTeachTextStatus } from "../windows/windows/teachtext/window.ts";
import { tr } from "./config.ts";

export const saveDR = () => window.AISystem6DeskState.saveDeskState();
// Document revisions: durable version history for key writing nodes.
//
// The rule that each writing phase has exactly one editable owner is
// unchanged; revisions are read-only snapshots. They are created at explicit
// save, before AI proposals, on proposal acceptance, at phase transitions, on
// Project CD burn, on backup import/restore, and before maintenance repairs —
// never on every keystroke.
//
// Storage is per-document inside the keyval store
// ("documentRevisions:<projectId>:<documentId>"), capped per document. AI
// output stays a proposal until the user accepts it; acceptance moves the
// revision head. The UI is the existing File menu ("Versions…"), not a new
// top-level application.

export const maxDocumentRevisions = 200;

/** One read-only snapshot of a document, as createDocumentRevision stores it. */
export type DocumentRevision={ id: string; revisionId?: string; projectId: string; documentId: string; parentRevisionId: string; phase: string; body: string; characters?: number; contentHash: string; origin: string; operation: string; reason?: string; trigger?: string; runRecordId: string; createdAt: string; };

export const documentRevisionCache = new Map<string, DocumentRevision[]>();

// The route manuscript is a document long before it is a file. Every entry
// point here keyed history on activeTextFileId, which stays empty until the
// writer saves — so createDocumentRevision returned null and Versions… listed
// nothing for exactly the person this history exists for: someone who has
// never saved and has just watched a command replace their words. The
// manuscript's durable identity is its project, so it gets one.
export const routeManuscriptDocumentPrefix = "manuscript:";

export function routeManuscriptDocumentId(projectId = activeProjectId) {
  return projectId ? `${routeManuscriptDocumentPrefix}${projectId}` : "";
}

export function isRouteManuscriptDocumentId(documentId: string|null|undefined) {
  return String(documentId || "").startsWith(routeManuscriptDocumentPrefix);
}

// Which document the writer is looking at, for history purposes. A saved file
// answers with its own id; an unsaved route manuscript answers with its
// project's. Anything else has no history to keep.
export function currentRevisionDocumentId() {
  if (activeTextFileId) return activeTextFileId;
  const isManuscript = typeof isTeachTextManuscriptRole === "function" && isTeachTextManuscriptRole();
  return isManuscript ? routeManuscriptDocumentId() : "";
}

export function documentRevisionStorageKey(projectId: string|null|undefined, documentId: string|null|undefined) {
  return `documentRevisions:${String(projectId || "")}:${String(documentId || "")}`;
}

// A route manuscript keeps its history when it becomes a file. Finalizing
// saves the manuscript to disk for the first time, which gives it a file id --
// and the pre-command revision, recorded moments earlier under the project's
// manuscript id, would then be listed under a document the writer can no
// longer reach. Versions… would be empty at the exact moment it is needed.
// Seen live: the 98 words were protected and the list showed nothing.
export async function adoptRouteManuscriptHistory(projectId: string|null|undefined, documentId: string|null|undefined) {
  if (!projectId || !documentId || isRouteManuscriptDocumentId(documentId)) return;
  // Only the manuscript the writer is looking at may adopt: another document's
  // file id must never inherit this project's manuscript history.
  if (documentId !== activeTextFileId) return;
  if (typeof isTeachTextManuscriptRole === "function" && !isTeachTextManuscriptRole()) return;
  const target = cachedRevisions(projectId, documentId);
  if (target.length) return;
  const manuscriptId = routeManuscriptDocumentId(projectId);
  if (!manuscriptId) return;
  await readStoredRevisions(projectId, manuscriptId);
  const source = cachedRevisions(projectId, manuscriptId);
  if (!source.length) return;
  target.push(...source.map((entry) => ({ ...entry, documentId })));
  documentRevisionCache.set(documentRevisionStorageKey(projectId, manuscriptId), []);
  try {
    await persistRevisions(projectId, documentId);
    await persistRevisions(projectId, manuscriptId);
  } catch (error) {
    // The move did not reach disk. The in-memory list still shows the whole
    // history, and the next write will try again.
    console.warn("Could not carry the manuscript's history onto its new file.", error);
  }
}

export function revisionContentHash(body = "") {
  let hash = 0x811c9dc5;
  const value = String(body || "");
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

export function cachedRevisions(projectId: string|null|undefined, documentId: string|null|undefined): DocumentRevision[] {
  const key = documentRevisionStorageKey(projectId, documentId);
  let revisions = documentRevisionCache.get(key);
  if (!revisions) {
    revisions = [];
    documentRevisionCache.set(key, revisions);
  }
  return revisions;
}

export async function readStoredRevisions(projectId: string|null|undefined, documentId: string|null|undefined) {
  try {
    const stored = await window.AISystem6StoragePort.get(
      keyvalStoreName,
      documentRevisionStorageKey(projectId, documentId)
    );
    if (Array.isArray(stored)) {
      documentRevisionCache.set(documentRevisionStorageKey(projectId, documentId), stored);
    }
  } catch (error) {
    console.warn("Could not read document revisions.", error);
  }
}

export async function persistRevisions(projectId: string|null|undefined, documentId: string|null|undefined) {
  try {
    await window.AISystem6StoragePort.putKeyed(
      keyvalStoreName,
      cachedRevisions(projectId, documentId),
      documentRevisionStorageKey(projectId, documentId)
    );
  } catch (error) {
    // Version history is user data: a failed write must reach the caller so
    // the destructive operation it protects can be aborted instead of
    // silently losing the recovery point.
    console.warn("Could not persist document revisions.", error);
    throw error;
  }
}

export async function createDocumentRevision({
  projectId = activeProjectId,
  documentId = currentRevisionDocumentId(),
  phase = typeof teachTextWorkflowState === "string" ? teachTextWorkflowState : "",
  body = typeof teachTextBodyInput !== "undefined" ? teachTextBodyInput?.value || "" : "",
  origin = "system",
  operation = "revision",
  runRecordId = "",
  parentRevisionId = "",
} = {}) {
  if (!projectId || !documentId) return null;
  await adoptRouteManuscriptHistory(projectId, documentId);
  const revisions = cachedRevisions(projectId, documentId);
  const contentHash = revisionContentHash(body);
  const latest = revisions[0];
  if (latest && latest.contentHash === contentHash && latest.origin === origin && latest.operation === operation) {
    return latest;
  }
  const revision: DocumentRevision = {
    id: crypto.randomUUID(),
    projectId,
    documentId,
    parentRevisionId: String(parentRevisionId || latest?.id || ""),
    phase: String(phase || ""),
    body: String(body || ""),
    contentHash,
    origin: String(origin || "system"),
    operation: String(operation || "revision"),
    runRecordId: String(runRecordId || ""),
    createdAt: new Date().toISOString(),
  };
  revisions.unshift(revision);
  if (revisions.length > maxDocumentRevisions) revisions.length = maxDocumentRevisions;
  try {
    await persistRevisions(projectId, documentId);
    window.AISystem6Proactive?.manuscriptSaved?.(projectId);
    return revision;
  } catch (error) {
    // Roll the in-memory entry back so a failed write never leaves a
    // revision that claims to be durable.
    const index = revisions.indexOf(revision);
    if (index >= 0) revisions.splice(index, 1);
    throw error;
  }
}

export async function listDocumentRevisions(documentId = currentRevisionDocumentId(), projectId = activeProjectId) {
  if (!documentId || !projectId) return [];
  await readStoredRevisions(projectId, documentId);
  await adoptRouteManuscriptHistory(projectId, documentId);
  return cachedRevisions(projectId, documentId);
}

/**
 * Longest-common-subsequence line diff. Correctly handles repeated lines and
 * moved paragraphs, which a set-based comparison cannot. For pathological
 * sizes the LCS table is capped and a prefix/suffix-trimmed set diff is used.
 */
export function lcsLineDiff(older: string[], newer: string[]) {
  const m = older.length;
  const n = newer.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  // Every row and column of the table exists; the fallback only satisfies the index type.
  const cell = (row: number, column: number) => dp[row]?.[column] ?? 0;
  for (let i = m - 1; i >= 0; i -= 1) {
    const row = dp[i];
    if (!row) continue;
    for (let j = n - 1; j >= 0; j -= 1) {
      row[j] = older[i] === newer[j]
        ? cell(i + 1, j + 1) + 1
        : Math.max(cell(i + 1, j), cell(i, j + 1));
    }
  }
  const addedLines: string[] = [];
  const removedLines: string[] = [];
  const unchangedLines: string[] = [];
  let i = 0;
  let j = 0;
  // i < m and j < n keep every read in range; the "" fallbacks only satisfy the index type.
  while (i < m && j < n) {
    const olderLine = older[i] ?? "";
    const newerLine = newer[j] ?? "";
    if (olderLine === newerLine) {
      unchangedLines.push(newerLine);
      i += 1;
      j += 1;
    } else if (cell(i + 1, j) >= cell(i, j + 1)) {
      removedLines.push(olderLine);
      i += 1;
    } else {
      addedLines.push(newerLine);
      j += 1;
    }
  }
  while (i < m) removedLines.push(older[i++] ?? "");
  while (j < n) addedLines.push(newer[j++] ?? "");
  return { addedLines, removedLines, unchangedLines };
}

export function compareDocumentRevisions(olderRevision: DocumentRevision|null|undefined, newerRevision: DocumentRevision|null|undefined) {
  const older = String(olderRevision?.body || "").split("\n");
  const newer = String(newerRevision?.body || "").split("\n");

  // Trim the common prefix and suffix first: the LCS table then only covers
  // the genuinely changed middle, which is both faster and keeps the diff
  // anchored for documents that mostly grew or shrank at the ends.
  let start = 0;
  while (start < older.length && start < newer.length && older[start] === newer[start]) start += 1;
  let olderEnd = older.length;
  let newerEnd = newer.length;
  while (olderEnd > start && newerEnd > start && older[olderEnd - 1] === newer[newerEnd - 1]) {
    olderEnd -= 1;
    newerEnd -= 1;
  }
  const olderCore = older.slice(start, olderEnd);
  const newerCore = newer.slice(start, newerEnd);

  const maxLcsCells = 1_000_000;
  let coreDiff;
  if (olderCore.length * newerCore.length <= maxLcsCells) {
    coreDiff = lcsLineDiff(olderCore, newerCore);
  } else {
    const olderSet = new Set(olderCore);
    const newerSet = new Set(newerCore);
    coreDiff = {
      addedLines: newerCore.filter((line) => !olderSet.has(line)),
      removedLines: olderCore.filter((line) => !newerSet.has(line)),
      unchangedLines: [],
    };
  }
  const unchangedLines = [
    ...older.slice(0, start),
    ...coreDiff.unchangedLines,
    ...older.slice(olderEnd),
  ];
  return {
    olderId: olderRevision?.id || "",
    newerId: newerRevision?.id || "",
    olderLines: older.length,
    newerLines: newer.length,
    addedLines: coreDiff.addedLines,
    removedLines: coreDiff.removedLines,
    unchangedLines,
    unchanged: unchangedLines.length,
  };
}

// N15a: 恢复把整篇正文换掉，必须是一个可撤销的编辑步（编辑器 mdeApply 的
// 全量替换），不许绕过撤销历史直接改值。实现在懒载的 writing-safety 模块；
// 这里只把模块带到——带不来（无头/加载失败）就直接写，恢复不能因此被挡住。
export async function applyRestoredPaperBody(paper: HTMLTextAreaElement|null, body: string|null|undefined) {
  const text = String(body ?? "");
  if (!paper) return;
  if (typeof window.AISystem6LazyLoader.ensureWritingSafetyModule === "function") {
    try {
      await window.AISystem6LazyLoader.ensureWritingSafetyModule();
    } catch {
      // fall through to the direct write
    }
  }
  if (window.AISystem6WritingSafety?.applyRestoredBody?.(paper, text) === true) return;
  paper.value = text;
}

// The route manuscript has no chatFiles record to write back into: it lives in
// the project's own document (project.outline), which the manuscript field
// shows as prose. Same promise as the file path — protect what is on the paper
// now BEFORE replacing it, and roll everything back if the write is refused.
export async function restoreRouteManuscriptRevision(revision: DocumentRevision) {
  const project = projects.find((item) => item.id === revision.projectId);
  if (!project) return false;
  const paper = typeof teachTextBodyInput !== "undefined" ? teachTextBodyInput : null;
  const previous = {
    outline: project.outline,
    updatedAt: project.updatedAt,
    body: paper ? paper.value : undefined,
    statusKey: typeof teachTextStatusEl !== "undefined" ? teachTextStatusEl?.dataset?.statusKey || "" : "",
  };
  try {
    await createDocumentRevision({
      projectId: revision.projectId,
      documentId: revision.documentId,
      phase: revision.phase,
      body: paper ? paper.value : String(project.outline || ""),
      origin: "system",
      operation: "restore-before",
      parentRevisionId: revision.id,
    });
  } catch (error) {
    setStatus?.(tr?.("versions_restore_failed") || "Could not save the pre-restore revision; the document was not changed.");
    return false;
  }
  const restored = String(revision.body || "");
  // window.AISystem6ProjectDisk.setProjectOutlineMarkdown is the one road into the record and it stamps
  // record ids on the way in; it lives in the lazy route module, so fall back
  // to a plain write when the route has not been loaded.
  if (typeof window.AISystem6ProjectDisk.setProjectOutlineMarkdown === "function") window.AISystem6ProjectDisk.setProjectOutlineMarkdown(project, restored);
  else project.outline = restored;
  project.updatedAt = new Date().toISOString();
  if (paper) {
    await applyRestoredPaperBody(paper, restored);
    if (typeof markTeachTextModified === "function") markTeachTextModified();
  }
  const saved = await saveDR();
  if (!saved) {
    project.outline = previous.outline;
    project.updatedAt = previous.updatedAt;
    if (paper && previous.body !== undefined) await applyRestoredPaperBody(paper, previous.body);
    if (previous.statusKey && typeof setTeachTextStatus === "function") setTeachTextStatus(previous.statusKey);
    setStatus?.(tr?.("versions_restore_persist_failed") || "Could not save the restored document; nothing was changed.");
    return false;
  }
  if (typeof window.AISystem6WritingFlow?.renderPipeline === "function") window.AISystem6WritingFlow?.renderPipeline?.();
  try {
    await createDocumentRevision({
      projectId: revision.projectId,
      documentId: revision.documentId,
      phase: revision.phase,
      body: restored,
      origin: "system",
      operation: "restore",
      parentRevisionId: revision.id,
    });
  } catch (error) {
    setStatus?.(tr?.("versions_restore_revision_failed") || "The document was restored, but the restore revision could not be saved.");
  }
  return true;
}

export async function restoreDocumentRevision(revision: DocumentRevision|null|undefined) {
  if (!revision?.id || !revision.projectId || !revision.documentId) return false;
  if (isRouteManuscriptDocumentId(revision.documentId)) {
    return restoreRouteManuscriptRevision(revision);
  }
  const target = chatFiles.find((file) => file.id === revision.documentId && file.projectId === revision.projectId && file.type === "text");
  if (!target) return false;
  try {
    await createDocumentRevision({
      projectId: revision.projectId,
      documentId: revision.documentId,
      phase: revision.phase,
      body: target.body,
      origin: "system",
      operation: "restore-before",
      parentRevisionId: revision.id,
    });
  } catch (error) {
    // The old state could not be protected; do not overwrite it.
    setStatus?.(tr?.("versions_restore_failed") || "Could not save the pre-restore revision; the document was not changed.");
    return false;
  }
  const previous = {
    body: target.body,
    updatedAt: target.updatedAt,
    textareaBody: target.id === activeTextFileId && typeof teachTextBodyInput !== "undefined" ? teachTextBodyInput?.value : undefined,
    statusKey: typeof teachTextStatusEl !== "undefined" ? teachTextStatusEl?.dataset?.statusKey || "" : "",
  };
  target.body = String(revision.body || "");
  target.updatedAt = new Date().toISOString();
  // Restoring a revision is a write to a record the desk already holds: say
  // so, or a save that trusts the writers leaves the old body on screen and
  // the new one on the disk.
  markDeskDirty("chatFiles", target.id);
  if (target.id === activeTextFileId) {
    await applyRestoredPaperBody(teachTextBodyInput, target.body);
    markTeachTextModified();
    refreshTeachTextDocumentState();
  }
  const saved = await saveDR();
  if (!saved) {
    // The new body never landed on disk: roll back the in-memory document,
    // the textarea, and the modified/status state so a reload shows the
    // pre-restore version.
    target.body = previous.body;
    target.updatedAt = previous.updatedAt;
    if (target.id === activeTextFileId) {
      if (previous.textareaBody !== undefined) await applyRestoredPaperBody(teachTextBodyInput, previous.textareaBody);
      if (previous.statusKey && typeof setTeachTextStatus === "function") setTeachTextStatus(previous.statusKey);
      if (typeof refreshTeachTextDocumentState === "function") refreshTeachTextDocumentState();
    }
    renderDocuments?.();
    renderProjectDisks?.();
    setStatus?.(tr?.("versions_restore_persist_failed") || "Could not save the restored document; nothing was changed.");
    return false;
  }
  try {
    await createDocumentRevision({
      projectId: revision.projectId,
      documentId: revision.documentId,
      phase: revision.phase,
      body: target.body,
      origin: "system",
      operation: "restore",
      parentRevisionId: revision.id,
    });
  } catch (error) {
    console.warn("Restore applied, but the restore revision could not be persisted.", error);
    setStatus?.(tr?.("versions_restore_revision_failed") || "The document was restored, but the restore revision could not be saved.");
  }
  renderDocuments?.();
  renderProjectDisks?.();
  return true;
}

export function renderDocumentVersionsList() {
  const listEl = document.querySelector("#document-versions-list");
  if (!listEl) return;
  const documentId = currentRevisionDocumentId();
  listDocumentRevisions(documentId).then((revisions) => {
    listEl.replaceChildren();
    if (!revisions.length) {
      const empty = document.createElement("p");
      empty.className = "empty-folder-note";
      empty.textContent = tr("versions_empty");
      listEl.append(empty);
      return;
    }
    revisions.slice(0, 40).forEach((revision) => {
      const label = document.createElement("label");
      label.className = "versions-row";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.name = "version-pick";
      checkbox.value = revision.id;
      const summary = document.createElement("span");
      const when = new Date(revision.createdAt).toLocaleString();
      // 自动存档的 operation 是稳定的机器值（"auto-archive"），列表里显示
      // t() 词条，与显式存储的修订一眼可分；存储不随语言变化。
      const operationLabel = revision.operation === "auto-archive" && typeof tr === "function"
        ? tr("auto_archive")
        : revision.operation;
      const parts = [when, operationLabel, revision.origin, revision.contentHash.slice(0, 8)];
      if (revision.runRecordId) {
        const run = getProjectFiles?.().find((file) => file.id === revision.runRecordId && file.artifactKind === "clio-run-record");
        parts.push(run ? `Run: ${run.name}` : `Run: ${revision.runRecordId.slice(0, 8)}`);
      }
      summary.textContent = parts.join(" · ");
      label.append(checkbox, summary);
      if (revision.runRecordId) {
        const run = getProjectFiles?.().find((file) => file.id === revision.runRecordId && file.artifactKind === "clio-run-record");
        if (run) {
          const openRun = document.createElement("button");
          openRun.type = "button";
          openRun.className = "btn mini-btn";
          openRun.textContent = tr("versions_open_run");
          openRun.addEventListener("click", () => {
            assignSelectedChatFileId( run.id);
            window.AISystem6WindowManager.openWindow("documents");
          });
          label.append(openRun);
        }
      }
      listEl.append(label);
    });
  });
}

export async function compareSelectedDocumentVersions() {
  const revisions = await listDocumentRevisions();
  let checked: { value: string }[] = [...document.querySelectorAll("#document-versions-list input:checked")] as HTMLInputElement[];
  if (checked.length !== 2 && revisions.length >= 2) {
    // Default to the two most recent revisions when fewer than two are picked.
    const latest = revisions.slice(0, 2);
    checked = latest.map((revision) => ({ value: revision.id }));
  }
  const selected = checked
    .map((input) => revisions.find((revision) => revision.id === input.value))
    .filter((revision): revision is DocumentRevision => Boolean(revision))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const [olderRevision, newerRevision] = selected;
  if (selected.length !== 2 || !olderRevision || !newerRevision) {
    setStatus(tr("versions_compare_need_two"));
    return;
  }
  const diff = compareDocumentRevisions(olderRevision, newerRevision);
  const lines = [
    tr("versions_compare_title"),
    `${olderRevision.createdAt} → ${newerRevision.createdAt}`,
    `+ ${diff.addedLines.length} / - ${diff.removedLines.length} / = ${diff.unchanged}`,
    ...(newerRevision.runRecordId ? [`Run record: ${newerRevision.runRecordId}`] : []),
    "",
    "--- added ---",
    ...diff.addedLines.slice(0, 40),
    "--- removed ---",
    ...diff.removedLines.slice(0, 40),
    "--- unchanged ---",
    ...diff.unchangedLines.slice(0, 20),
  ];
  const body = document.querySelector("#document-versions-diff");
  if (body) body.textContent = lines.join("\n");
}

export async function restoreSelectedDocumentVersion() {
  const checked = (document.querySelector("#document-versions-list input:checked") as HTMLInputElement | null);
  if (!checked) {
    setStatus(tr("versions_restore_none"));
    return;
  }
  const revisions = await listDocumentRevisions();
  const revision = revisions.find((entry) => entry.id === checked.value);
  if (revision && await restoreDocumentRevision(revision)) {
    setStatus(tr("versions_restored"));
  }
}

export async function openDocumentVersions() {
  const dialog = document.querySelector("#document-versions-modal");
  if (!dialog) {
    setStatus(tr("versions_unavailable"));
    return;
  }
  const diffEl = document.querySelector("#document-versions-diff");
  if (diffEl) diffEl.textContent = "";
  renderDocumentVersionsList();
  modalScrim.classList.remove("is-hidden");
  (dialog as HTMLDialogElement).showModal();
}

window.AISystem6DocumentRevisions = Object.freeze({
  create: createDocumentRevision,
  list: listDocumentRevisions,
  compare: compareDocumentRevisions,
  restore: restoreDocumentRevision,
  open: openDocumentVersions,
});


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get cachedRevisions() { return cachedRevisions; },
  get compareDocumentRevisions() { return compareDocumentRevisions; },
  get createDocumentRevision() { return createDocumentRevision; },
  get lcsLineDiff() { return lcsLineDiff; },
  get listDocumentRevisions() { return listDocumentRevisions; },
});
