// @ts-check
import { activeProjectId, activeTextFileId, assignActiveProjectId, assignIsProjectMounted, assignSelectedFolderId, assignSelectedImportFiles, assignSelectedProjectCdItemId, assignSelectedProjectId, assignStartupProjectId, assignStartupProjectPinned, attachedClipIds, chatFiles, chatFilesStoreName, chatFolders, chatFoldersStoreName, cloudConfig, cloudCredentialReady, cloudCredentialTransportFields, conversation, currentLanguage, ensureClioProviderResolver, getLocalModelRequestName, imageAttachments, imageAttachmentsStoreName, importCandidates, importPreviewEl, importProjectBackupButton, importStatusEl, importerModeInput, isProjectMounted, keyvalStoreName, localLmStudioConnectionEnabled, ocrEngineInput, previewedProjectBackup, projectBackupFileButton, projectCdItems, projectDisplayName, projectReferences, projects, projectsStoreName, referenceStoreName, scraps, scrapsStoreName, selectedImportFiles, selectedProjectBackupFile, selectedProjectCdItemId, selectedProjectCdItemIds, setControlLoading, spineBurnProjectCdButtonEl, storageVersion, teachTextBodyInput, teachTextPreviewEl, teachTextWorkflowState, trashItems, trashStoreName, updateFilePickerLabels } from "../../app.ts";
import { exposeDeskGlobals } from "../core/desk-globals.ts";
import { markGrayAffordance } from "../core/balloon-help.ts";
import { sendLocalModelTask } from "../core/chat-messages.ts";
import { purgeContextForTrashedItems } from "../core/context-retrieval.ts";
import { mountProject, playSystemSound, uniqueProjectName } from "../core/desktop-runtime.ts";
import { isExportedDocMapMarkdown } from "../core/docmap-entry.ts";
import { createDocumentRevision } from "../core/document-revisions.ts";
import { prepareClioImageInline } from "../core/image-attachments.ts";
import { restoreWorkingSession, workingSessionScopeKey } from "../core/working-session.ts";
import type { StateStoreRecord } from "../core/state-stores.ts";
import type { FileImportExtractors } from "./file-import-extractors.ts";
import { openReaderDocumentTab, readerHasMarpFrontmatter } from "./reader.ts";
import type { ChatMessage, DocumentFile, DocumentFolder } from "./documents-chat.ts";
import type { ScrapRecord } from "./scrapbook.ts";
import type { ProjectReference } from "./project-disk.ts";
import { openClioStageApp } from "../core/actions.ts";
import { ensureDocMapModule, ensureFileImportExtractors, ensureLazySystemModule, ensureProjectBackupExportData, ensureSharedProjectDiskModule, paintDeskIsland, scheduleDesktopMaintenance, tr } from "../core/config.ts";
import { createScrap, ensureFolder, migrateMachineClipBodies, renderAttachedClips, scrapDocumentText } from "./scrapbook.ts";
import { deskCollectionDefinitions, deskCollectionPlan, pushSystemNotification, scheduleWorkspaceRender, setStatus, settingsSnapshotPayload, storageRecordFingerprintCache, storageSnapshotCache } from "../core/persistence-status.ts";
import { clearProjectTransientState, closeProjectScopedWindows, getActiveProject, getProjectCdItems, getProjectNameConflict, isInActiveProject, normalizeProjectReferenceForStorage, resetAssistantForProject, upsertDocumentTab } from "./project-disk.ts";
import { renderDocuments } from "../windows/windows/documents/window.ts";
import { paintImportEmptyNext, renderBackupPreview, renderImportPreview } from "../windows/windows/import-utility/window.ts";
import { renderProjectCd } from "../windows/windows/project-cd/window.ts";
import { openReaderDocument } from "../windows/windows/reader/window.ts";
import { renderScraps } from "../windows/windows/scrapbook/window.ts";
import { showTeachTextPreview } from "../windows/windows/teachtext/window.ts";
import { renderTrash } from "../windows/windows/trash/window.ts";

type SeamHoist = { bind: (name: string, implementation: Function) => void };
type SeamHoistWindow = Window & typeof globalThis & { AISystem6SeamHoist?: SeamHoist };

/** PDF.js as the desk drives it (app/vendor/pdf.min.js; getBrowserPdfJs loads it, file-import-extractors.js reads pages). */
export type PdfJsViewport = { width: number; height: number };
export type PdfJsPage = {
  getTextContent(): Promise<{ items?: { str?: unknown }[] }>;
  getViewport(options: { scale: number }): PdfJsViewport;
  render(options: { canvasContext: CanvasRenderingContext2D | null; viewport: PdfJsViewport; background?: string }): { promise: Promise<unknown> };
  cleanup?(): unknown;
};
export type PdfJsDocument = { numPages: number; getPage(pageNumber: number): Promise<PdfJsPage>; destroy(): Promise<unknown> };
/** What pdfJsDocumentOptions hands getDocument: the bytes plus the served wasm, cmap and font folders. */
export type PdfJsDocumentOptions = { data: Uint8Array; wasmUrl: string; cMapUrl: string; cMapPacked: boolean; standardFontDataUrl: string };
export type PdfJsLib = { getDocument(options: PdfJsDocumentOptions): { promise: Promise<PdfJsDocument> }; GlobalWorkerOptions: { workerSrc: string } };

/** The project-state draft a projects.commit updater edits (core/state-stores.js snapshotProjectState). */
type ProjectStateDraft = Record<string, StateStoreRecord[]> & { projects: StateStoreRecord[]; projectCdItems: ProjectCdItem[] };
/** What a burn may name for the record it writes (addProjectCdItem). */
type ProjectCdBurnOptions = {
  sourceDocumentId?: string | null;
  sourceKind?: string;
  format?: string;
  claimCheckId?: string;
  validateBeforeCommit?: () => void;
  updateDraft?: (draft: ProjectStateDraft, stored: ProjectCdItem) => void;
};
/** A ClioTalk chat file with its messages (formatChatFileMarkdown reads them all). */
type ChatDocument = DocumentFile & { messages: ChatMessage[]; };
/** The activeTeachTextAllows gate document-tabs.js sets on the global scope (callers check typeof first: it may not have loaded). */
type TeachTextAllowsGlobal = typeof globalThis & { activeTeachTextAllows: (capability: string) => boolean };
/** A file as the import gates read it: a File, or a record that carries its name and type. */
type ImportFileGateInput = { name?: string; type?: string };
/** The two subtitle tracks the importer may hand back with an .srt. */
type SubtitleTranslations = { enSrt?: string; twSrt?: string; blockCount?: unknown };
/** features/video-transcript.js buildVideoTranscriptSource. */
type VideoTranscriptSource = { text?: string; [field: string]: unknown };
/** What extractFileText reads out of one file. */
type ExtractedFileText = { text: string; subtitleTranslations: SubtitleTranslations | null; videoTranscript: VideoTranscriptSource | null };
/** One chosen file in the Import Utility preview (importCandidates). */
type ImportCandidate = {
  id: string;
  name: string;
  supported: boolean;
  size: number;
  body: string;
  subtitleTranslations: SubtitleTranslations | null;
  videoTranscript: VideoTranscriptSource | null;
};
/** The body POSTed to artifact.import.text. */
type ImportFilePayload = {
  name: string;
  type: string;
  model_execution: string;
  language?: string;
  importerMode: string;
  ocrEngine: string;
  data: string;
  _cloud_active?: boolean;
  _cloud_base_url?: string;
  _cloud_model?: string;
};
/** artifact.import.text's answer (apps/server importers). */
type ImportTextResponse = {
  text?: string;
  detail?: string;
  error?: string;
  modelPostprocessRequired?: boolean;
  ocrReadBy?: string;
  subtitleTranslations?: SubtitleTranslations | null;
  videoTranscript?: VideoTranscriptSource | null;
};
/** What remapBackup hands back (core/project-disk-backup.js): the backup's records under new ids. */
type ImportedProject = {
  project: ProjectRecord;
  folders: DocumentFolder[];
  files: DocumentFile[];
  scraps: ScrapRecord[];
  trash: TrashRecord[];
  projectCdItems: ProjectCdItem[];
  references: ProjectReference[];
  documentRevisions?: DeskRecord[];
  darkroomRecords?: DeskRecord[];
  imageAttachments?: DeskRecord[];
  nativeDocuments?: DeskRecord[];
  workingSession?: unknown;
};
/** core/project-disk-backup.js with the remap this module calls. */
type ProjectDiskBackupApi = Window["AISystem6ProjectDiskBackup"] & {
  remapBackup(bundle: unknown, options: { projectName?: (baseName: string) => string }): ImportedProject;
};
/** What addProjectCdTextItem may name for the record it writes. */
type ProjectCdTextOptions = { format?: string; sourceKind?: string; languageMode?: string; metadata?: Record<string, unknown> };

// Feature module: export-import.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.

// A local handle on the desk-state save (floppy budget).
const saveEI = window.AISystem6DeskState.saveDeskState;

function getChatFileTitle(): string {
  const firstUserMessage = conversation.find((item: ChatMessageRecord) => item.role === "user")?.content;
  if (!firstUserMessage) {
    // "Chat" is the object name and stays untranslated, as it does in "Chat
    // file" everywhere else; the clock is not, and an empty locale list gave the
    // Chinese desktop a browser-supplied "04:12 AM".
    const clock = new Date().toLocaleTimeString(currentLanguage === "zh" ? "zh-CN" : "en-US", {
      hour: "2-digit",
      minute: "2-digit",
    });
    return `Chat ${clock}`;
  }

  return firstUserMessage.replace(/\s+/g, " ").slice(0, 42);
}

export function formatChatFile(file: Partial<Pick<DocumentFile, "messages">>): string {
  // An Office document has no messages (and no text body to show).
  return (file.messages || []).map((item) => `${item.role}: ${item.content}`).join("\n\n");
}

// A chat file always carries its messages; a record without them throws, as before.
export function formatChatFileMarkdown(file: Partial<Pick<DocumentFile, "id" | "name" | "messages" | "parentChatId" | "forkMessageId" | "generation">>): string {
  return [
    `# ${file.name}`,
    "",
    `- Chat ID: ${file.id}`,
    `- Parent Chat ID: ${file.parentChatId || "root"}`,
    `- Fork Message ID: ${file.forkMessageId || "none"}`,
    `- Generation: ${Number(file.generation || 0)}`,
    "",
    ...file.messages!.flatMap((item) => [
      `## ${item.role === "user" ? tr("you") : tr("assistant")}`,
      "",
      item.content,
      "",
    ]),
  ].join("\n").trim();
}

export function sanitizeFilename(name: string | null | undefined): string {
  const cleaned = (name || "Untitled").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim();
  return cleaned || "Untitled";
}

export async function copyMarkdown(markdown: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(markdown);
    setClipboard(markdown, tr("copy_markdown"));
    setStatus(tr("copied_markdown"));
  } catch {
    const helper = document.createElement("textarea");
    helper.value = markdown;
    helper.setAttribute("readonly", "");
    helper.className = "visually-hidden";
    document.body.append(helper);
    helper.select();
    const copied = document.execCommand("copy");
    helper.remove();

    if (!copied) {
      setStatus(tr("copy_failed"));
      return;
    }

    setClipboard(markdown, tr("copy_markdown"));
    setStatus(tr("copied_markdown"));
  }
}

/**
 * Download Markdown only — this never writes to the Project CD. Burning is a
 * separate, awaited operation (burnMarkdownToProjectCd / the Export to
 * Project CD action) so a download can never claim a CD write that did not
 * happen.
 */
function saveMarkdownArtifact(markdown: string, name: string | undefined) {
  return window.AISystem6WebPlatform.saveArtifact({
    text: String(markdown || ""),
    fileName: `${sanitizeFilename(name)}.md`,
    mimeType: "text/markdown;charset=utf-8",
  });
}

export function downloadMarkdown(markdown: string, name?: string | null) {
  // [lane-honesty] saveArtifact returns false when it could not build a file
  // (e.g. empty content) — the status must not claim "downloaded" over that.
  // The answer is returned as well, because a caller that records a run has to
  // report what happened rather than that it asked.
  const saved = saveMarkdownArtifact(markdown, name || undefined);
  setStatus(saved ? tr("downloaded_markdown_only") : tr("markdown_download_failed"));
  return saved;
}

/**
 * Burn Markdown to the Project CD. The pre-burn document revision is
 * persisted first; a failed revision write aborts the burn and nothing is
 * written. Returns the new Project CD item, or null when the burn failed.
 */
export async function burnMarkdownToProjectCd(markdown: string, name: string, options: ProjectCdBurnOptions = {}): Promise<ProjectCdItem | null> {
  return addProjectCdItem(markdown, name, options);
}

/**
 * Compatibility helper for flows whose menu item historically meant both
 * "download" and "write to Project CD". The burn happens FIRST and must
 * succeed; only then is the file downloaded and the combined success status
 * shown. A failed burn reports the failure and produces no download.
 */
async function downloadMarkdownAndBurnToProjectCd(markdown: string, name: string, options: ProjectCdBurnOptions = {}) {
  const item = await addProjectCdItem(markdown, name, options);
  if (!item) return false;
  // [lane-honesty] The burn already landed; if the download step itself
  // fails, say so distinctly rather than claiming a download that did not
  // happen.
  const saved = saveMarkdownArtifact(markdown, name || undefined);
  setStatus(saved ? tr("downloaded_markdown_exported", item.title) : tr("burned_markdown_download_failed", item.title));
  return saved;
}

export function downloadPlainMarkdown(markdown: string, name: string, statusKey: string = "downloaded_plain_markdown"): void {
  const saved = saveMarkdownArtifact(markdown, name || undefined);
  setStatus(saved ? tr(statusKey) : tr("markdown_download_failed"));
}

function projectCdItemArtifact(item: ProjectCdItem | null | undefined) {
  const type = item?.format || "text/markdown";
  const title = item?.title || "Project CD Item.md";
  return {
    text: item?.body || "",
    fileName: sanitizeFilename(title).replace(/\.md$/i, type === "text/html" ? ".html" : ".md"),
    mimeType: `${type};charset=utf-8`,
  };
}

function downloadProjectCdItem(item: ProjectCdItem | null | undefined): void {
  if (!item) return;
  // [lane-honesty] Same guard as the other download helpers above.
  const saved = window.AISystem6WebPlatform.saveArtifact(projectCdItemArtifact(item));
  if (!saved) {
    setStatus(tr("markdown_download_failed"));
    return;
  }
  setStatus((item.format || "text/markdown") === "text/html" ? tr("downloaded_html_file") : tr("downloaded_plain_markdown"));
}

function downloadJsonFile(data: unknown, name: string) {
  return window.AISystem6WebPlatform.saveArtifact({
    text: JSON.stringify(data, null, 2),
    fileName: `${sanitizeFilename(name)}.json`,
    mimeType: "application/json;charset=utf-8",
  });
}

function countMarkdownWords(text: string | null | undefined): number {
  const source = String(text || "");
  const cjk = source.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length || 0;
  const latin = source
    .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " ")
    .match(/[\p{L}\p{N}]+/gu)?.length || 0;
  return cjk + latin;
}

/** Raised when a backup's required data cannot be read completely. */
export class ProjectBackupError extends Error {
  declare code: string;
  constructor(message: string) {
    super(message);
    this.code = "BACKUP_READ_FAILED";
    this.name = "ProjectBackupError";
  }
}

async function runProjectBackupExport(name: string, args: unknown[]): Promise<unknown> {
  const finish = (window.AISystem6TinyShell?.beginFileActivity?.() as ((() => void) | undefined));
  try {
    if (!window.AISystem6ProjectBackupExportData) await ensureProjectBackupExportData();
    return await ((window.AISystem6ProjectBackupExportData[name] as ((...args: unknown[]) => Promise<unknown>)))?.(...args);
  } finally { finish?.(); }
}
/** A Project Hard Disk backup bundle as the backup module builds it. */
export type ProjectDiskExportBundle = Record<string, unknown> & { integrity?: { contentHash?: string; [key: string]: unknown } };
export async function buildProjectDiskExport(...args: unknown[]): Promise<ProjectDiskExportBundle> { return runProjectBackupExport("buildProjectDiskExport", args) as Promise<ProjectDiskExportBundle>; }
export async function collectProjectDocumentRevisions(...args: unknown[]): Promise<unknown> { return runProjectBackupExport("collectProjectDocumentRevisions", args); }
export async function collectProjectDarkroomRecords(...args: unknown[]): Promise<unknown> { return runProjectBackupExport("collectProjectDarkroomRecords", args); }
export async function readyProjectDiskBackup(...args: unknown[]): Promise<unknown> { return runProjectBackupExport("readyProjectDiskBackup", args); }
export async function exportActiveProjectDisk(...args: unknown[]): Promise<unknown> { return runProjectBackupExport("exportActiveProjectDisk", args); }
export async function shareActiveProjectDisk(...args: unknown[]): Promise<unknown> { return runProjectBackupExport("shareActiveProjectDisk", args); }

function openProjectBackupPanel() {
  window.AISystem6WindowManager.openWindow("importUtility");
  const backupSection = document.querySelector<HTMLDetailsElement>(".backup-preview-section");
  if (backupSection) {
    backupSection.open = true;
    // The rows, not the backups: choosing a backup file is when the ready-made
    // disks are worth showing, and that list is ~20 KB rather than 3.7 MB.
    window.AISystem6LazyLoader.ensureSharedProjectDisksIndexModule?.();
  }
  projectBackupFileButton?.focus();
}

function projectCdItemReviewRecorded(item: ProjectCdItem | null | undefined): boolean {
  return item?.metadata?.reviewDeskComplete === true || item?.metadata?.workflowState === "final";
}

// Exporting an item whose review never reached the desk is not a loss: the
// manuscript stays where it is and the Project CD stays editable. The note is
// worth keeping, so it rides the notification list instead of stopping the
// export the writer just asked for.
export function noteProjectCdExportReviewState(item: ProjectCdItem | null | undefined): void {
  if (!item) return;
  if (item.sourceKind !== "markdown" || projectCdItemReviewRecorded(item)) return;
  pushSystemNotification(tr("project_cd_review_reminder", item.title), { state: "running" });
}

async function downloadSelectedProjectCdItem() {
  const item = getSelectedProjectCdItem();
  if (!item) {
    setStatus(tr("select_find_path_first"));
    return false;
  }
  noteProjectCdExportReviewState(item);
  downloadProjectCdItem(item);
  return true;
}

function copySelectedProjectCdMarkdown() {
  const item = getSelectedProjectCdItem();
  if (!item) {
    setStatus(tr("select_find_path_first"));
    return false;
  }
  copyMarkdown(item.body || "");
  return true;
}

async function shareSelectedProjectCdMarkdown() {
  const item = getSelectedProjectCdItem();
  if (!item) {
    setStatus(tr("select_find_path_first"));
    return false;
  }
  try {
    // The Project CD holds Markdown and HTML; both leave through the one
    // artifact exit, which shares the real file when the platform can.
    const result = await window.AISystem6WebPlatform.shareArtifact({
      title: item.title || tr("project_cd"),
      ...projectCdItemArtifact(item),
      fallback: "text",
    });
    if (result.shared) setStatus(tr("share_markdown_done"), { notify: false });
    return result.shared;
  } catch (error) {
    console.warn("Project CD share failed.", error);
    setStatus(tr("share_markdown_failed"));
    return false;
  }
}

async function printSelectedProjectCdItem() {
  const item = getSelectedProjectCdItem();
  if (!item) {
    setStatus(tr("select_find_path_first"));
    return false;
  }
  noteProjectCdExportReviewState(item);
  return printSelectedProjectCdPdf();
}

export async function addProjectCdItem(markdown: string, name?: string | null, options: ProjectCdBurnOptions & { [field: string]: unknown } = {}): Promise<ProjectCdItem | null> {
  const mountedProject = getActiveProject();
  if (!mountedProject) {
    setStatus(tr("no_project_mounted"));
    return null;
  }

  // Everything this burn needs is named now, before anything is awaited: the
  // project it belongs to, the document it protects, and the CD item it means
  // to replace. The burn waits for the pre-burn version history - a real write
  // with a real delay - and the desk is free to move under it while it waits.
  const projectId = String(mountedProject.id);
  const title = `${sanitizeFilename(name)}.md`;
  // The full record is assembled ONCE from the explicit options; callers must
  // not patch sourceDocumentId etc. onto the result afterwards.
  const sourceDocumentId = String(options.sourceDocumentId ?? activeTextFileId ?? "");
  const sourceKind = String(options.sourceKind || "markdown");
  // The overwrite is a request against ONE record as it stood when the request
  // was made — its id, its name, and the content the writer meant to replace.
  // An id alone is not enough: the record can be edited while this burn waits,
  // and a file name alone is not enough: that name can be taken by a different
  // file in the meantime. Neither is an array position, which another burn can
  // move out from under this one. All three are captured now and re-checked
  // inside the commit queue, where the draft is the desk as it really is.
  const targetAtRequest = projectCdItems.find(
    (entry: ProjectCdItem) => String(entry?.projectId) === projectId && entry?.title === title
  ) || null;
  const requestedId = String(targetAtRequest?.id || "");
  const requestedBody = String(targetAtRequest?.body ?? "");
  const now = new Date().toISOString();
  const item = {
    id: requestedId || crypto.randomUUID(),
    projectId,
    title,
    format: String(options.format || "text/markdown"),
    body: markdown,
    sourceDocumentId,
    sourceKind,
    claimCheckId: String(options.claimCheckId || ""),
    burnedAt: now,
    updatedAt: now,
    languageMode: /Bilingual/i.test(String(name || "")) ? "bilingual" : "original",
    metadata: {
      sourceName: name,
      wordCount: countMarkdownWords(markdown),
      workflowState: typeof teachTextWorkflowState === "string" ? teachTextWorkflowState : "",
      reviewDeskComplete: typeof teachTextWorkflowState === "string" && teachTextWorkflowState === "final",
    },
  };

  // The burn overwrites the CD deliverable; protect the source first. If the
  // revision cannot be persisted, nothing is burned.
  if (typeof createDocumentRevision === "function") {
    try {
      await createDocumentRevision({
        projectId,
        documentId: sourceDocumentId || activeTextFileId || "",
        body: markdown,
        origin: "system",
        operation: "project-cd",
      });
    } catch (error) {
      setStatus(currentLanguage === "zh"
        ? "无法保存烧录前的版本历史，未写入项目光盘。"
        : "Could not save the pre-burn version history; nothing was written to the Project CD.");
      return null;
    }
  }

  let stored = null as ProjectCdItem | null;
  let refused = "";
  await window.AISystem6StateStores?.projects.commit((snapshot) => {
    // snapshotProjectState names every project-state binding, these two among them.
    const draft = snapshot as ProjectStateDraft;
    options.validateBeforeCommit?.();
    if (!draft.projects.some((project) => String(project?.id) === projectId)) {
      // The project this burn belonged to is gone. Writing its CD item anyway
      // would file a deliverable under a disk the writer no longer has.
      refused = tr("no_project_mounted");
      return;
    }
    const holdsName = draft.projectCdItems.find(
      (entry) => String(entry?.projectId) === projectId && entry?.title === title
    ) || null;

    if (requestedId) {
      // The burn named one file. It is that file only while it is still the same
      // record — same project, same name, same body — and still the one holding
      // the name. A name is not an identity, and an id whose body changed is a
      // different deliverable than the writer chose; either way the burn is
      // cancelled rather than written onto something it never named.
      const target = draft.projectCdItems.find((entry) => String(entry?.id) === requestedId) || null;
      if (
        !target
        || String(target.projectId) !== projectId
        || String(target.title || "") !== title
        || String(target.body ?? "") !== requestedBody
        || (holdsName && holdsName !== target)
      ) {
        refused = tr("project_cd_burn_conflict");
        return;
      }
      stored = { ...item, id: target.id, burnedAt: target.burnedAt || item.burnedAt };
      draft.projectCdItems.splice(draft.projectCdItems.indexOf(target), 1);
    } else {
      // Nothing held this name when the burn started. A file that holds it now
      // arrived while the burn waited: a conflict, not an invitation to write.
      if (holdsName) {
        refused = tr("project_cd_burn_conflict");
        return;
      }
      // The reserved id may only be used while nothing has taken it.
      const reservedIsFree = !draft.projectCdItems.some((entry) => entry?.id === item.id);
      stored = reservedIsFree ? item : { ...item, id: crypto.randomUUID() };
    }
    draft.projectCdItems.unshift(stored);
    options.updateDraft?.(draft, stored);
  });
  if (refused || !stored) {
    // A refusal is not a burn: the caller must not report one, and the caller
    // that also downloads checks this null before it does. The version history
    // already written stands; the CD still holds what it held.
    setStatus(refused || tr("no_project_mounted"));
    return null;
  }
  assignSelectedProjectCdItemId( stored.id);
  selectedProjectCdItemIds.clear();
  selectedProjectCdItemIds.add(stored.id);
  renderProjectCd();
  return stored;
}

function activeTeachTextCanBurn() {
  if (typeof (globalThis as TeachTextAllowsGlobal).activeTeachTextAllows === "function" && (globalThis as TeachTextAllowsGlobal).activeTeachTextAllows("projectCdExport")) return true;
  // The drafts-to-review transition lands on the FINALIZED manuscript. On a
  // phone the tab/role bookkeeping can lag behind the workflow state, so a
  // Final workflow with a non-empty body is still the burn source — the
  // export must not be locked out of the very surface the route just opened.
  return typeof teachTextWorkflowState !== "undefined"
    && teachTextWorkflowState === "final"
    && String(teachTextBodyInput?.value || "").trim().length > 0;
}

function projectCdBurnIsAvailable() {
  if (!getActiveProject()) return false;
  const body = String(teachTextBodyInput?.value || "").trim();
  if (!body) return false;
  const isSlidesMarkdown = typeof readerHasMarpFrontmatter === "function"
    && readerHasMarpFrontmatter(body);
  const isManuscript = activeTeachTextCanBurn();
  return isManuscript || isSlidesMarkdown;
}

export function syncProjectCdBurnActionVisibility(visibleItems: readonly DeskRecord[] = getProjectCdItems()): void {
  if (!spineBurnProjectCdButtonEl) return;
  const burned = visibleItems.length > 0;
  const ready = !burned && projectCdBurnIsAvailable();
  // Grey stop: the writer is told to mark the manuscript final first, not told
  // the piece is ready. The hover copy above describes ready/burned; the
  // one-tap reason is the locked sentence only while the stop is actually grey.
  const stopBlocked = !burned && !ready;
  if (typeof markGrayAffordance === "function") {
    markGrayAffordance(spineBurnProjectCdButtonEl, stopBlocked, "balloon_project_cd_stop_locked");
  } else {
    spineBurnProjectCdButtonEl.disabled = stopBlocked;
    if (stopBlocked) spineBurnProjectCdButtonEl.dataset.balloonHelpDisabled = "balloon_project_cd_stop_locked";
    else delete spineBurnProjectCdButtonEl.dataset.balloonHelpDisabled;
  }
  spineBurnProjectCdButtonEl.dataset.action = burned ? "open-project-cd" : "export-teachtext-project-cd";
  spineBurnProjectCdButtonEl.dataset.balloonHelp = burned
    ? "balloon_project_cd_stop_burned"
    : "balloon_project_cd_stop_ready";
  const label = spineBurnProjectCdButtonEl.querySelector<HTMLElement>("#spine-project-cd-label");
  if (label) {
    // The stop carries the object name; only the ready state shows the verb.
    // dataset.i18n moves with the text so a language switch keeps the state.
    const labelKey = ready ? "burn_project_cd" : "project_cd";
    label.dataset.i18n = labelKey;
    label.textContent = tr(labelKey);
  }
}

// The Project CD window (apps/desktop/app/windows/windows/project-cd/): its grid, count, empty card and selection controls live there now.

function createProjectCdReaderDocumentTab(item: ProjectCdItem | null | undefined) {
  if (!item) return null;
  return upsertDocumentTab("reader", "export_preview", {
    title: item.title || "Project CD Item.md",
    backing: { type: "projectCd", id: item.id },
    state: {
      kind: "projectCd",
      title: item.title || "Project CD Item.md",
      text: item.body || "",
      source: tr("project_cd"),
      fileName: item.title || "",
    },
  });
}

export function openProjectCdItemInReader(item: ProjectCdItem | null | undefined): void {
  if (!item?.body?.trim()) return;
  const tab = createProjectCdReaderDocumentTab(item);
  if (tab && typeof openReaderDocumentTab === "function") {
    openReaderDocumentTab(tab.id);
  } else {
    openReaderDocument({
      kind: "projectCd",
      title: item.title || "Project CD Item.md",
      text: item.body || "",
      source: tr("project_cd"),
      fileName: item.title || "",
    });
  }
  window.AISystem6WindowManager.openWindow("reader");
}

function getSelectedProjectCdItems() {
  const visibleItems: ProjectCdItem[] = getProjectCdItems();
  if (!selectedProjectCdItemIds.size && selectedProjectCdItemId) selectedProjectCdItemIds.add(selectedProjectCdItemId);
  const selected = visibleItems.filter((item) => selectedProjectCdItemIds.has(item.id));
  return selected.length ? selected : visibleItems.filter((item) => item.id === selectedProjectCdItemId);
}

export function selectedProjectCdItemIsSlidesMarkdown() {
  const item = getSelectedProjectCdItem();
  return !!item && item.format !== "text/html" && typeof readerHasMarpFrontmatter === "function" && readerHasMarpFrontmatter(item.body || "");
}

export async function openSelectedProjectCdInClioStage() {
  const item = getSelectedProjectCdItem();
  if (!item || !selectedProjectCdItemIsSlidesMarkdown()) return;
  await openClioStageApp(({
    title: item.title || "slides.md",
    markdown: item.body || "",
    sourceKind: "projectCd",
    sourceItemId: item.id,
  }));
}

export function getSelectedProjectCdItem() {
  const visibleItems: ProjectCdItem[] = getProjectCdItems();
  return visibleItems.find((item) => item.id === selectedProjectCdItemId) || visibleItems[0] || null;
}

export function attachSelectedProjectCdToAssistantContext() {
  const item = getSelectedProjectCdItem();
  const body = String(item?.body || "").trim();
  if (!item || !body) {
    setStatus(tr("select_find_path_first"));
    return null;
  }

  let scrap: ScrapRecord | null | undefined = scraps.find((entry: ScrapRecord) =>
    entry.projectId === activeProjectId
    && entry.source?.type === "project-cd"
    && entry.source?.projectCdItemId === item.id
  );
  if (!scrap) {
    scrap = createScrap(`Project CD Context: ${item.title || tr("project_cd")}`, [
      `Project CD item: ${item.title || tr("project_cd")}`,
      "",
      body,
      "",
      "---",
      `Source: ${tr("project_cd")}`,
      `Project CD item id: ${item.id || ""}`,
      `Time: ${new Date().toLocaleString()}`,
    ].join("\n"), {
      reveal: false,
      source: {
        type: "project-cd",
        title: item.title || tr("project_cd"),
        projectCdItemId: item.id || "",
      },
    });
    if (scrap) {
      scrap.tags = [...new Set(["project-cd", "final-manuscript", ...(scrap.tags || [])])];
      renderScraps();
      saveEI();
    }
  }
  if (!scrap) return null;

  attachedClipIds.add(scrap.id);
  renderAttachedClips();
  window.AISystem6WindowManager.openWindow("assistant");
  return scrap;
}

export function moveProjectCdItemsToTrash(ids: string[] = []): void {
  const idSet = new Set<string | undefined>(ids.filter(Boolean));
  if (!idSet.size && selectedProjectCdItemId) idSet.add(selectedProjectCdItemId);
  const moved: ProjectCdItem[] = [];
  for (let index = projectCdItems.length - 1; index >= 0; index -= 1) {
    const item = projectCdItems[index]!; // index is inside the array
    if (!isInActiveProject(item) || !idSet.has(item.id)) continue;
    projectCdItems.splice(index, 1);
    moved.unshift(item);
    trashItems.unshift({
      id: crypto.randomUUID(),
      projectId: activeProjectId,
      title: item.title,
      body: item.body || "",
      deletedAt: new Date().toISOString(),
      originalType: "projectCd",
      originalData: structuredClone(item),
      originalPath: [projectDisplayName(getActiveProject()), tr("project_cd")].filter(Boolean).join(" / "),
    });
  }
  AISystem6DeskUndo.trashed(trashItems.slice(0, moved.length));
  selectedProjectCdItemIds.clear();
  assignSelectedProjectCdItemId( getProjectCdItems()[0]?.id || null);
  if (selectedProjectCdItemId) selectedProjectCdItemIds.add(selectedProjectCdItemId);
  purgeContextForTrashedItems(moved.map((item) => ({ type: "projectCd", id: item.id, item })));
  renderProjectCd();
  renderTrash();
  saveEI();
  if (moved.length) {
    playSystemSound("trash");
    setStatus(tr("project_cd_trashed", moved.length));
  }
}

export function clearProjectCd() {
  for (let index = projectCdItems.length - 1; index >= 0; index -= 1) {
    if (isInActiveProject(projectCdItems[index])) {
      projectCdItems.splice(index, 1);
    }
  }
  assignSelectedProjectCdItemId( null);
  selectedProjectCdItemIds.clear();
  renderProjectCd();
  setStatus(tr("project_cd_cleared"));
  saveEI();
}

function isSupportedImportFile(file: ImportFileGateInput): boolean {
  return /\.(txt|text|srt|rtf|md|mdx|markdown|mdown|mkd|mkdn|csv|tsv|json|js|ts|htm|html|xhtml|webarchive|css|xml|log|pdf|docx|doc|pages|numbers|key|epub|pptx|xlsx|odt|ods|odp|ipynb|zip|gz|eml|mbox|mht|mhtml|svg|bmp|jpe?g|png|webp|heic|heif|gif|tiff?)$/i.test(file.name || "")
    || isAudioImportFile(file);
}

function isPlainTextImportFile(file: ImportFileGateInput): boolean {
  return /\.(txt|text|srt|md|mdx|markdown|mdown|mkd|mkdn|csv|tsv|json|js|ts|htm|html|xhtml|css|xml|log)$/i.test(file.name || "");
}

function isAudioImportFile(file: ImportFileGateInput): boolean {
  return /\.(aac|aif|aiff|amr|caf|flac|m4a|mp3|oga|ogg|opus|wav|webm)$/i.test(file.name || "")
    || /^audio\//i.test(file.type || "");
}

function importTranscriptionLanguage() {
  return currentLanguage === "zh" ? "zh-CN" : "en-US";
}

const importPayloadMaxRawBytes = 60 * 1024 * 1024;
const pdfJsBrowserPath = "/app/vendor/pdf.min.js";
const pdfJsWorkerPath = "/app/vendor/pdf.worker.min.js";
let pdfJsBrowserPromise: Promise<PdfJsLib> | null = null;

export async function getDeploymentCapabilities() {
  if (window.AISystem6PublicAccess?.getCapabilities) {
    return window.AISystem6PublicAccess.getCapabilities();
  }
  return {
    deployment_profile: "local",
    public_deployment: false,
    features: {},
  };
}

function stripLeadingBom(value: unknown): string {
  return String(value || "").replace(/^\uFEFF/, "");
}

function decodeUtf16BEBytes(bytes: Uint8Array): string {
  const chars: string[] = [];
  const length = bytes.length - (bytes.length % 2);
  for (let index = 0; index < length; index += 2) {
    chars.push(String.fromCharCode(((bytes[index] ?? 0) << 8) | (bytes[index + 1] ?? 0)));
  }
  return chars.join("");
}

function decodeBytesWithLabel(bytes: Uint8Array, label: string, options: TextDecoderOptions = {}): string {
  try {
    return new TextDecoder(label, options).decode(bytes);
  } catch {
    if (label === "utf-16be") return decodeUtf16BEBytes(bytes);
    if (label === "utf-16le") {
      const even = bytes.length - (bytes.length % 2);
      let text = "";
      for (let index = 0; index < even; index += 2) {
        text += String.fromCharCode((bytes[index] ?? 0) | ((bytes[index + 1] ?? 0) << 8));
      }
      return text;
    }
    return "";
  }
}

function decodePlainTextArrayBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return stripLeadingBom(decodeBytesWithLabel(bytes.subarray(3), "utf-8"));
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return stripLeadingBom(decodeBytesWithLabel(bytes.subarray(2), "utf-16le"));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return stripLeadingBom(decodeBytesWithLabel(bytes.subarray(2), "utf-16be"));
  }

  try {
    return stripLeadingBom(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    const gb18030 = decodeBytesWithLabel(bytes, "gb18030");
    return stripLeadingBom(gb18030 || new TextDecoder("utf-8").decode(bytes));
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const batchSize = 0x8000;
  for (let index = 0; index < bytes.length; index += batchSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + batchSize));
  }
  return btoa(binary);
}

export function fileDiskAbortError() {
  const error = new Error("File Floppy insertion was canceled.");
  error.name = "AbortError";
  return error;
}

export function throwIfAborted(signal: AbortSignal | null | undefined): void {
  if (signal?.aborted) throw fileDiskAbortError();
}

// Browser-vendor scripts (PaddleOCR, PDF.js) load through their own small
// loader on purpose: they are node_modules copies served at app/vendor/*
// URLs, so they must NOT go through the shared system lazy loader (which adds
// the build cache-buster). The name deliberately differs from the canonical
// loadClassicScriptOnce in app/core/config.js so the concatenated bundle keeps
// exactly one definition of that shared loader.
export function loadBrowserVendorScriptOnce(src: string): Promise<unknown> {
  const existing = document.querySelector<HTMLScriptElement>(`script[data-ai-system6-src="${CSS.escape(src)}"]`);
  if (existing) {
    return existing.dataset.loaded === "true"
      ? Promise.resolve()
      : new Promise<unknown>((resolve, reject) => {
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", () => reject(new Error(`Could not load ${src}.`)), { once: true });
      });
  }

  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset.aiSystem6Src = src;
    script.addEventListener("load", () => {
      script.dataset.loaded = "true";
      resolve();
    }, { once: true });
    script.addEventListener("error", () => reject(new Error(`Could not load ${src}.`)), { once: true });
    document.head.append(script);
  });
}

// wasm decoders, packed CJK cmaps and standard fonts: fetched one file at a time.
function pdfJsDocumentOptions(data: Uint8Array): PdfJsDocumentOptions {
  return {
    data,
    wasmUrl: "/app/vendor/pdfjs-wasm/",
    cMapUrl: "/app/vendor/pdfjs-cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/app/vendor/pdfjs-standard-fonts/",
  };
}

async function getBrowserPdfJs(): Promise<PdfJsLib> {
  if (!pdfJsBrowserPromise) {
    pdfJsBrowserPromise = import(pdfJsBrowserPath)
      .then((pdfjs: PdfJsLib | null | undefined) => {
        if (!pdfjs || typeof pdfjs.getDocument !== "function") {
          throw new Error("PDF.js did not expose its browser PDF API.");
        }
        pdfjs.GlobalWorkerOptions.workerSrc = pdfJsWorkerPath;
        return pdfjs;
      });
  }
  return pdfJsBrowserPromise;
}

async function buildImportFilePayload(file: File, options: { signal?: AbortSignal } = {}): Promise<ImportFilePayload> {
  const signal = options.signal;
  throwIfAborted(signal);

  if ((file.size || 0) > importPayloadMaxRawBytes) {
    throw new Error("This file is too large for direct import. Split it or import a smaller file.");
  }

  // The canvas normalizer rides the lazy import-extractors module with the
  // OCR readers (app/features/file-import-extractors.js); ensure it before
  // reading its gates.
  await ensureFileImportExtractors();
  if ((window.AISystem6FileImportExtractors as FileImportExtractors).canBrowserNormalizeImageFile(file)) {
    try {
      throwIfAborted(signal);
      const pngBuffer = await (window.AISystem6FileImportExtractors as FileImportExtractors).convertImageFileToPngArrayBuffer(file);
      throwIfAborted(signal);
      return {
        name: file.name,
        type: "image/png",
        model_execution: "client",
        importerMode: importerModeInput?.value || "auto",
        ocrEngine: ocrEngineInput?.value || "auto",
        data: arrayBufferToBase64(pngBuffer),
      };
    } catch {
      // Server-side native conversion or vision OCR can still try the original file.
    }
  }

  throwIfAborted(signal);
  const fileBuffer = await file.arrayBuffer();
  throwIfAborted(signal);
  return {
    name: file.name,
    type: file.type,
    model_execution: "client",
    language: isAudioImportFile(file) ? importTranscriptionLanguage() : undefined,
    importerMode: importerModeInput?.value || "auto",
    ocrEngine: ocrEngineInput?.value || "auto",
    data: arrayBufferToBase64(fileBuffer),
  };
}

async function repairImportedTextWithLocalModel(text: string, file: File | null | undefined, signal: AbortSignal | undefined): Promise<string> {
  if (!localLmStudioConnectionEnabled || !String(text || "").trim()) return text;
  const source = String(text).trim();
  const chunkSize = 12000;
  const repaired: string[] = [];
  for (let offset = 0; offset < source.length; offset += chunkSize) {
    const chunk = source.slice(offset, offset + chunkSize);
    const result = await sendLocalModelTask({
      payload: {
        model: getLocalModelRequestName(),
        messages: window.AISystem6ModelTaskRuntime.buildImportRepairMessages(chunk, file?.name, activeProjectId),
        temperature: 0.1,
        max_tokens: 2600,
        stream: false,
        ai_system6_task_kind: "import-text-repair",
      },
      signal,
      taskKind: "import-text-repair",
      streamPreference: "json",
    });
    repaired.push(window.AISystem6ModelTaskRuntime.cleanModelOutput(result.text || chunk));
  }
  return repaired.join("\n\n").trim() || source;
}

// Second reading for a picture the browser could not transcribe.
//
// PaddleOCR runs in the browser and never sends the file anywhere, so it stays
// first. When it finds nothing readable, the cloud vision model can still say
// what is in the picture — but that is a different act: OCR transcribes, a
// vision model describes. The copy says so, and it says the image leaves the
// browser, because on the public web it does.
async function extractImageTextWithCloudVision(file: File, options: { signal?: AbortSignal } = {}): Promise<string> {
  throwIfAborted(options.signal);
  const prepared = await prepareClioImageInline(file, { detail: "original" });
  throwIfAborted(options.signal);
  if (typeof ensureClioProviderResolver === "function") {
    await ensureClioProviderResolver().catch(() => {});
  }
  if (!(typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady())) {
    await window.AISystem6ClioProvider?.resolve?.({ reason: "vision-import" });
  }
  throwIfAborted(options.signal);
  const result = await sendLocalModelTask({
    payload: {
      model: getLocalModelRequestName(),
      messages: window.AISystem6ModelTaskRuntime.buildVisionMessages({
        projectId: activeProjectId,
        mode: "ocr",
        name: file.name || "",
        dataUrl: prepared.inlineDataUrl,
        detail: "original",
      }),
      temperature: 0.2,
      max_tokens: 1400,
      stream: false,
      ai_system6_task_kind: "extract-vision-ocr",
    },
    signal: options.signal,
    taskKind: "extract-vision-ocr",
    streamPreference: "json",
  });
  const text = String(result?.text || "").trim();
  if (!text) throw new Error(tr("import_vision_failed"));
  return text;
}

export async function extractFileText(file: File, options: { signal?: AbortSignal } = {}): Promise<ExtractedFileText> {
  const signal = options.signal;
  throwIfAborted(signal);
  // The route only reaches here with a capabilities answer; the fields read below are named.
  const capabilities = (await getDeploymentCapabilities() as { public_deployment?: boolean, features?: { cloud_vision?: boolean }, [field: string]: unknown });

  if ((file.size || 0) > importPayloadMaxRawBytes) {
    throw new Error("This file is too large for direct import. Split it or import a smaller file.");
  }

  // A saved web page is read for its article, not kept as tag soup: the
  // server's Reader extractor takes the HTML (text in, text out, on the
  // public site too). If it finds no article, the file's text is kept as is.
  if (/\.(htm|html|xhtml)$/i.test(file.name || "")) {
    const html = decodePlainTextArrayBuffer(await file.arrayBuffer());
    throwIfAborted(signal);
    try {
      const response = await window.AISystem6Capabilities.requestService("reader.extract", { url: "", html, signal });
      const article: { title?: string; text?: string } | null = response.ok ? await response.json() : null;
      if (article?.text) {
        const heading = article.title ? `# ${article.title}\n\n` : "";
        return { text: heading + article.text, subtitleTranslations: null, videoTranscript: null };
      }
    } catch (error) {
      if ((error as { name?: unknown } | null | undefined)?.name === "AbortError") throw error;
    }
    return { text: html, subtitleTranslations: null, videoTranscript: null };
  }

  if (isPlainTextImportFile(file)) {
    const buffer = await file.arrayBuffer();
    throwIfAborted(signal);
    const text = decodePlainTextArrayBuffer(buffer);
    if (/\.srt$/i.test(file.name || "")) {
      await window.AISystem6LazyLoader.ensureVideoTranscriptModule();
      throwIfAborted(signal);
      const videoTranscript = window.AISystem6VideoTranscript?.buildVideoTranscriptSource?.(text, file.name) || null;
      return {
        text: videoTranscript?.text || text,
        subtitleTranslations: null,
        videoTranscript,
      };
    }
    return { text, subtitleTranslations: null, videoTranscript: null };
  }

  if (capabilities?.public_deployment && /\.pdf$/i.test(file.name || "")) {
    await ensureFileImportExtractors();
    const text = await (window.AISystem6FileImportExtractors as FileImportExtractors).extractPdfTextInBrowser(file, { signal });
    return { text, subtitleTranslations: null, videoTranscript: null };
  }

  const browserPaddleRequired =
    capabilities?.public_deployment || ocrEngineInput?.value === "paddle";
  if (browserPaddleRequired) await ensureFileImportExtractors();
  const extractors = (window.AISystem6FileImportExtractors as FileImportExtractors);
  if (browserPaddleRequired && extractors.isBrowserPaddleOcrFile(file)) {
    if (extractors.isImageImportFile(file)) {
      let text = "";
      try {
        text = await extractors.extractImageTextWithBrowserPaddle(file, { signal });
      } catch (paddleError) {
        throwIfAborted(signal);
        if (!capabilities.features?.cloud_vision) throw paddleError;
        if (importStatusEl) {
          paintDeskIsland("statusCell", importStatusEl, {
            text: String(tr("import_vision_reading", file.name)),
          });
        }
        text = await extractImageTextWithCloudVision(file, { signal });
        if (importStatusEl) {
          paintDeskIsland("statusCell", importStatusEl, {
            text: String(tr("import_vision_described", file.name)),
          });
        }
      }
      return { text, subtitleTranslations: null, videoTranscript: null };
    }
    const text = capabilities.public_deployment
      ? (() => { throw new Error(tr("public_import_unsupported", file.name)); })()
      : await extractors.extractRenderedPagesWithBrowserPaddle(file, { signal });
    return { text, subtitleTranslations: null, videoTranscript: null };
  }

  if (capabilities?.public_deployment) {
    throw new Error(tr("public_import_unsupported", file.name));
  }

  const payload = await buildImportFilePayload(file, { signal });
  const isCloud = typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady();
  if (isCloud) {
    payload._cloud_active = true;
    Object.assign(payload, cloudCredentialTransportFields());
    payload._cloud_base_url = cloudConfig!.baseUrl;
    payload._cloud_model = cloudConfig!.model;
  }
  throwIfAborted(signal);
  const response = await window.AISystem6Capabilities.requestService("artifact.import.text", {
    init: {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  });
  const data: ImportTextResponse = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || data.error || response.statusText);
  }
  let extractedText = data.text || "";
  if (data.modelPostprocessRequired && !isCloud) {
    extractedText = await repairImportedTextWithLocalModel(extractedText, file, signal);
  }
  // Local OCR runs three engines deep before an image can reach the cloud, and
  // it only can when the writer's own cloud switch is on. Say so anyway: the
  // rule against claiming work that never happened reads the same in reverse,
  // and a picture that went to a third party in silence is the worse half.
  if (data.ocrReadBy === "cloud-vision") {
    setStatus(tr("import_read_by_cloud_vision", file?.name || ""));
  }
  return {
    text: extractedText,
    subtitleTranslations: data.subtitleTranslations || null,
    videoTranscript: data.videoTranscript || null,
  };
}

export async function previewImportFiles() {
  const finishNativeActivity = typeof window !== "undefined" ? window.AISystem6TinyShell?.beginFileActivity() : null;
  try {

  const files = Array.from<File>(selectedImportFiles || []);
  importCandidates.splice(0, importCandidates.length);
  importPreviewEl.replaceChildren();

  if (!files.length) {
    paintImportEmptyNext();
    paintDeskIsland("statusCell", importStatusEl, { text: String(tr("import_ready")) });
    return;
  }

  let ready = 0;
  let skipped = 0;
  for (const file of files) {
    const supported = isSupportedImportFile(file);
    const record: ImportCandidate = {
      id: crypto.randomUUID(),
      name: file.name,
      supported,
      size: file.size || 0,
      body: "",
      subtitleTranslations: null,
      videoTranscript: null,
    };

    if (supported) {
      try {
        const extracted = await extractFileText(file);
        record.body = extracted.text || "";
        record.subtitleTranslations = extracted.subtitleTranslations || null;
        record.videoTranscript = extracted.videoTranscript || null;
        record.supported = !!record.body.trim();
        if (record.supported) {
          ready += 1;
        } else {
          skipped += 1;
        }
      } catch (error) {
        record.supported = false;
        record.body = (error as Error).message;
        skipped += 1;
      }
    } else {
      skipped += 1;
    }
    importCandidates.push(record);
  }

  paintDeskIsland("statusCell", importStatusEl, {
    text: String(tr("import_preview_status", ready, skipped)),
  });
  renderImportPreview();

  } finally { finishNativeActivity?.(); }
}

// The Import Utility window (the importer status, the chosen-file preview and
// its empty next step, the Write button's availability, the Project backup
// preview) is TypeScript:
// apps/desktop/app/windows/windows/import-utility/window.ts, built into
// app/windows/import-utility.js and installed right after this module.
// What stays here is the pipeline and the operations: the extraction, the
// backup validation / remap / commit, the file pickers and the records.

async function remapProjectDiskBackup(bundle: unknown): Promise<ImportedProject> {
  if (typeof window.AISystem6LazyLoader?.ensureProjectDiskBackupModule === "function") await window.AISystem6LazyLoader.ensureProjectDiskBackupModule();
  return (window.AISystem6ProjectDiskBackup as ProjectDiskBackupApi).remapBackup(bundle, {
    projectName(name: string) {
      // The disk keeps its own name; the suffix marks a copy only when the desk already has that name.
      const base = name || tr("untitled_project");
      return getProjectNameConflict(base) ? uniqueProjectName(`${base}${tr("project_name_restored_suffix")}`) : base;
    },
  });
}

async function commitImportedProjectAtomically(imported: ImportedProject) {
  imported.trash.forEach((item) => {
    if (item._storageId === undefined || item._storageId === null || item._storageId === "") {
      item._storageId = crypto.randomUUID();
    }
  });
  const importedProjectCdItems = [
    ...imported.projectCdItems,
    ...projectCdItems,
  ];
  const importedSettings = {
    ...settingsSnapshotPayload(),
    activeProjectId: imported.project.id,
    // loadDeskState() re-asserts activeProjectId = startupProjectId on every
    // boot whenever that project still exists (the "resume into the project
    // you started up with" contract for MultiFinder-style startup). Without
    // also updating startupProjectId here, the settings snapshot above still
    // carries the PRE-import value, so the very next boot silently switched
    // back to the old project -- the freshly restored/created one stayed on
    // disk but was never seen again until the user re-selected it by hand.
    startupProjectId: imported.project.id,
    startupProjectPinned: true,
    projectMounted: true,
    projectCdItems: importedProjectCdItems,
  };

  const ops: Array<{ store: string; key?: IDBValidKey; value?: unknown; decide?: (current: unknown) => { put: unknown; }|null; }> = [];
  const putAll = <T extends DeskRecord>(storeName: string, items: readonly T[], normalize: (item: T) => unknown = (item) => item) => {
    items.forEach((item) => ops.push({ store: storeName, value: normalize(item) }));
  };
  putAll(projectsStoreName, [imported.project]);
  putAll(scrapsStoreName, imported.scraps);
  // Pictures land in the same transaction as the manuscripts that cite them: a
  // disk that restored its figures but not its pictures would show raw
  // `![](aisystem6-image:...)` markdown and look corrupt.
  putAll(imageAttachmentsStoreName, imported.imageAttachments || []);
  // An Office document's bytes land with the item that names them.
  putAll("nativeDocuments", imported.nativeDocuments || []);
  imported.trash.forEach((item) => {
    ops.push({ store: trashStoreName, key: item._storageId, value: item });
  });
  putAll(chatFoldersStoreName, imported.folders);
  putAll(chatFilesStoreName, imported.files);
  putAll(referenceStoreName, imported.references, normalizeProjectReferenceForStorage);
  ops.push({ store: keyvalStoreName, key: "settings", value: importedSettings });
  ops.push({ store: keyvalStoreName, key: "storageVersion", value: storageVersion });
  // A v4 backup can carry the disk's desktop scene. It lands under the
  // imported project's own scope key, in the same transaction as its files, so
  // the desk and the data can never disagree.
  if (imported.workingSession) {
    ops.push({
      store: keyvalStoreName,
      key: workingSessionScopeKey(imported.project.id),
      value: imported.workingSession,
    });
  }
  const revisionsByDocument = new Map<string, DeskRecord[]>();
  (imported.documentRevisions || []).forEach((revision) => {
    if (!revision?.id || !revision.documentId) return;
    const key = `documentRevisions:${String(revision.projectId || imported.project.id)}:${String(revision.documentId)}`;
    if (!revisionsByDocument.has(key)) revisionsByDocument.set(key, []);
    revisionsByDocument.get(key)?.push(revision);
  });
  for (const [key, items] of revisionsByDocument) {
    ops.push({
      store: keyvalStoreName,
      key,
      // Merge with any revisions the import already created (e.g. the
      // backup-import markers) instead of replacing them.
      decide: (existing: unknown) => ({ put: Array.isArray(existing) ? [...existing, ...items] : items }),
    });
  }
  // A v5 backup carries the darkroom of every developed document. One record
  // per document, so it is a put and not a merge - and the documentId is
  // already remapped to the imported file, which is why this lands in the same
  // transaction as the files themselves.
  (imported.darkroomRecords || []).forEach((record) => {
    if (!record?.documentId) return;
    const { projectId: _projectId, documentId, ...stored } = record;
    ops.push({
      store: keyvalStoreName,
      key: `darkroom:${String(imported.project.id)}:${String(documentId)}`,
      value: stored,
    });
  });

  const expectedFence = window.AISystem6WriteLease?.assertCanWrite?.();
  if (!expectedFence?.ownerId) {
    const error = (new Error("This window has no persistent write fence.") as Error & { code?: string });
    error.code = "READ_ONLY_INSTANCE";
    throw error;
  }
  await window.AISystem6StoragePort.mutateBatch(ops, { expectFence: expectedFence });

  // This transaction wrote settings and every affected collection directly,
  // outside the desk bookkeeping saveDeskState compares against, so the
  // records it wrote have to become the base the next save tests itself
  // against -- otherwise that save reads its own prior write as a foreign
  // edit and refuses, permanently. The body is lazy; a restore is the only
  // thing that needs it.
  if (typeof ensureLazySystemModule === "function") {
    await ensureLazySystemModule("app/core/persistence-adopt-bases.js", "AISystem6AdoptImportedDeskBasesLoaded").catch(() => {});
  }
  window.AISystem6AdoptImportedDeskBases?.({ imported, settings: importedSettings });
  return importedSettings;
}

export async function importProjectBackupAsNewProject(backup: unknown = previewedProjectBackup): Promise<void> {
  const finishNativeActivity = typeof window !== "undefined" ? window.AISystem6TinyShell?.beginFileActivity() : null;
  try {

  if (typeof window.AISystem6LazyLoader?.ensureProjectDiskBackupModule === "function") await window.AISystem6LazyLoader.ensureProjectDiskBackupModule();
  const backupTools = window.AISystem6ProjectDiskBackup;
  const validation = backupTools.validateBackup(backup);
  const integrity = validation.valid
    ? await backupTools.verifyIntegrity(backup)
    : { valid: false };
  if (!backup || !validation.valid || !integrity.valid) {
    setStatus(tr("backup_import_invalid"));
    return;
  }
  // The imported disk is mounted in place of the current one.
  if (isProjectMounted && !await window.AISystem6WindowManager.confirmLeavingProject()) return;

  setControlLoading(importProjectBackupButton, true, tr("backup_importing"));
  try {
    const imported = await remapProjectDiskBackup(backup);
    // Protect the imported documents' version history BEFORE any mutation:
    // if a revision cannot be persisted, the import aborts cleanly instead
    // of importing content with no recovery point.
    if (typeof createDocumentRevision === "function") {
      for (const file of imported.files.filter((entry) => entry?.type === "text")) {
        await createDocumentRevision({
          projectId: imported.project.id,
          documentId: file.id,
          body: file.body,
          origin: "system",
          operation: "backup-import",
        });
      }
    }
    if (typeof migrateMachineClipBodies === "function") migrateMachineClipBodies(imported.scraps);
    const committedSettings = await commitImportedProjectAtomically(imported);

    projects.unshift(imported.project);
    chatFolders.unshift(...imported.folders);
    chatFiles.unshift(...imported.files);
    imageAttachments.unshift(...(imported.imageAttachments || []));
    scraps.unshift(...imported.scraps);
    trashItems.unshift(...imported.trash);
    projectCdItems.unshift(...imported.projectCdItems);

    assignIsProjectMounted( true);
    assignActiveProjectId( imported.project.id);
    // The commit above already wrote startupProjectId to disk, but the
    // saveDeskState() below recomputes its settings snapshot from the live
    // globals and would overwrite that value with the old project's id.
    assignStartupProjectId( imported.project.id);
    // A restored disk is the desk's new home: pin it, so a reload lands there.
    assignStartupProjectPinned( true);
    assignSelectedProjectId( imported.project.id);
    assignSelectedFolderId( "all");
    clearProjectTransientState();
    closeProjectScopedWindows();
    scheduleWorkspaceRender({ projectReferences: true, mountedTextDisk: true, menuState: true });
    window.AISystem6WindowManager.openWindow("projects");
    resetAssistantForProject(imported.project.name);
    await window.AISystem6ProjectDisk.loadActiveProjectReferences();
    // A v4 backup restores the desk too, not just the files. A scene that
    // cannot be replayed is never allowed to fail the committed import.
    if (imported.workingSession) {
      await restoreWorkingSession({ projectId: imported.project.id, mounted: true }).catch(() => false);
    }
    // commitImportedProjectAtomically wrote settings and every affected
    // collection directly, bypassing the desk-plan dirty-tracking the save
    // below uses to tell "another window changed this" apart from "we just
    // changed this ourselves". Without resyncing the bases here, saveDeskState
    // compared its fresh settings snapshot against an undefined base, saw the
    // import's own write as a foreign edit, and refused with a standing
    // "changed in another window" conflict -- which also left the freshly
    // imported document showing whatever the previous project held, since the
    // refusal aborted before scheduleDesktopMaintenance ran. Priming both
    // caches to what was actually just committed makes the save below see its
    // own prior write as the base, so it proceeds as an ordinary update.
    storageSnapshotCache.clear();
    if (committedSettings) storageSnapshotCache.set("settings", JSON.stringify(committedSettings));
    if (typeof deskCollectionDefinitions === "function" && typeof deskCollectionPlan === "function") {
      deskCollectionDefinitions().forEach((definition) => {
        const plan = deskCollectionPlan(definition) as DeskCollectionPlan;
        const normalized = new Map<string, { id: string; fingerprint: string }>();
        plan.current.forEach((entry, key) => {
          normalized.set(key, { id: String(entry.id), fingerprint: entry.fingerprint });
        });
        storageRecordFingerprintCache.set(definition.key, normalized);
      });
    }
    const saved = await saveEI();
    if (!saved) throw new Error("Imported project committed, but the active workspace state could not be saved.");
    scheduleDesktopMaintenance("import");
    setStatus(tr("backup_imported_project", imported.project.name));
  } catch (error) {
    console.error("Project Hard Disk import failed:", error);
    setStatus(tr("backup_import_invalid"));
  } finally {
    setControlLoading(importProjectBackupButton, false);
  }

  } finally { finishNativeActivity?.(); }
}

// A shared launch link mounts a whole Project Hard Disk and then stops on the
// manuscript: the reason such a link is shared is the finished text, not the
// desk it was written on. The disk arrives through the ordinary import path,
// so it becomes a project of the visitor's own -- nothing they already have is
// touched, and what they receive is theirs to keep, rename or throw away.
//
// Following the same link twice must not leave two copies of one project, so
// the route remembers the id it created and a later visit mounts that instead.
export const sharedProjectDiskMountKey = "aiSystem6SharedDisk:";

export function rememberedSharedProjectDiskId(route: string): string {
  try {
    return localStorage.getItem(sharedProjectDiskMountKey + route) || "";
  } catch {
    return "";
  }
}

export async function openSharedProjectDisk(route: string): Promise<void> {
  const remembered = rememberedSharedProjectDiskId(route);
  const existing = remembered ? projects.find((project: ProjectRecord) => project.id === remembered) : null;
  if (existing) {
    if (activeProjectId !== existing.id) {
      mountProject(existing);
      closeProjectScopedWindows();
      scheduleWorkspaceRender({ projectReferences: true, mountedTextDisk: true, menuState: true });
      await window.AISystem6ProjectDisk.loadActiveProjectReferences();
      await saveEI();
    }
    await window.AISystem6Actions.handleAction("open-teachtext-manuscript");
    showSharedDiskManuscriptAsReading();
    return;
  }

  await ensureSharedProjectDiskModule(route);
  const backup = (window.AISystem6SharedProjectDisks || {})[route];
  if (!backup) {
    setStatus(tr("backup_import_invalid"));
    return;
  }
  const before = activeProjectId;
  await importProjectBackupAsNewProject(backup);
  // importProjectBackupAsNewProject reports its own failure and returns; only
  // a project that actually mounted is worth remembering.
  if (activeProjectId && activeProjectId !== before) {
    try {
      localStorage.setItem(sharedProjectDiskMountKey + route, activeProjectId);
    } catch {
      // A visitor with storage blocked gets a fresh copy each visit, which is
      // better than refusing the link.
    }
  }
  // `open-teachtext` is the wrong door: on the desktop profile it looks for a
  // scratch tab and makes a NEW empty document when there is none, and a disk
  // from a shared link has only a manuscript. This is the command behind
  // Writing > Go To > Manuscript, and it syncs the linked document first.
  await window.AISystem6Actions.handleAction("open-teachtext-manuscript");
  showSharedDiskManuscriptAsReading();
}

// A shared link is sent to be read, so it lands on the rendered article from
// its first line. The manuscript command previews only when the writing route
// owns the manuscript; a disk whose route state says otherwise, or a desk that
// did not reach the Writing view, would leave the visitor in the Markdown
// source. Preview is a view: the text is untouched and Edit returns to it.
function showSharedDiskManuscriptAsReading() {
  if (typeof showTeachTextPreview !== "function") return;
  if (!teachTextPreviewEl?.classList.contains("is-hidden")) return;
  showTeachTextPreview({ focus: false, preserveScroll: false });
}

export async function previewProjectBackupFile() {
  const finishNativeActivity = typeof window !== "undefined" ? window.AISystem6TinyShell?.beginFileActivity() : null;
  try {

  const file = selectedProjectBackupFile;
  if (!file) {
    renderBackupPreview(null);
    return;
  }

  try {
    // The schema's own limits and validators live with the backup module, so
    // the preview is the first place a restore needs it.
    if (typeof window.AISystem6LazyLoader?.ensureProjectDiskBackupModule === "function") await window.AISystem6LazyLoader.ensureProjectDiskBackupModule();
    if (file.size > window.AISystem6ProjectDiskBackup.maxBackupBytes) {
      renderBackupPreview({} as Parameters<typeof renderBackupPreview>[0]);
      paintDeskIsland("statusCell", importStatusEl, { text: String(tr("backup_preview_too_large")) });
      return;
    }
    const bundle = JSON.parse(await file.text());
    const validation = window.AISystem6ProjectDiskBackup.validateBackup(bundle);
    const integrity = validation.valid
      ? await window.AISystem6ProjectDiskBackup.verifyIntegrity(bundle)
      : { valid: false, errors: [] };
    const accepted = validation.valid && integrity.valid;
    renderBackupPreview(bundle, file.name, { valid: accepted as boolean | undefined });
    paintDeskIsland("statusCell", importStatusEl, {
      text: String(accepted
        ? tr("backup_preview_status", bundle.project?.name || file.name)
        : tr("backup_preview_invalid")),
    });
  } catch (error) {
    renderBackupPreview({} as Parameters<typeof renderBackupPreview>[0]);
    paintDeskIsland("statusCell", importStatusEl, { text: String(tr("backup_preview_invalid")) });
  }

  } finally { finishNativeActivity?.(); }
}

export async function importReadyFilesToDocuments() {
  const finishNativeActivity = typeof window !== "undefined" ? window.AISystem6TinyShell?.beginFileActivity() : null;
  try {

  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  const isSupportedImportCandidate = (item: DeskRecord): item is DeskRecord & ImportCandidate =>
    Boolean(item.supported) && typeof item.name === "string" && typeof item.body === "string";
  const ready = importCandidates.filter(isSupportedImportCandidate);
  if (!ready.length) {
    setStatus(tr("import_nothing_ready"));
    return;
  }

  const folder = ensureFolder(tr("default_folder"));
  const now = new Date().toISOString();
  let subtitleOutputs = 0;
  const sourceExtPattern = /\.(txt|text|srt|rtf|md|mdx|markdown|mdown|mkd|mkdn|csv|tsv|json|js|ts|htm|html|xhtml|webarchive|css|xml|log|pdf|docx|pages|numbers|key|epub|pptx|xlsx|bmp|jpe?g|png|webp|heic|heif|aac|aif|aiff|amr|caf|flac|m4a|mp3|oga|ogg|opus|wav|webm)$/i;
  const looksLikeDocMap = (item: ImportCandidate) => /^DocMap\b/i.test(item.name.replace(sourceExtPattern, ""))
    || /^DocMap\b/i.test(item.name)
    || (typeof isExportedDocMapMarkdown === "function" && isExportedDocMapMarkdown(item.body || ""));
  // DocMap parsing lives in the lazy docmap module. Load it only when a
  // candidate actually looks like a DocMap, so ordinary imports never drag the
  // tool in; on load failure the import still proceeds and the file re-parses
  // the next time it is opened.
  if (ready.some(looksLikeDocMap)) {
    try {
      await ensureDocMapModule();
    } catch {
      // Covered by the reopen path.
    }
  }
  ready.forEach((item: ImportCandidate) => {
    const name = item.name.replace(sourceExtPattern, "");
    const docMap = looksLikeDocMap(item) && typeof window.AISystem6DocMap?.restoreDocMapFromMarkdown === "function"
      ? window.AISystem6DocMap?.restoreDocMapFromMarkdown(item.body, {
        label: name,
        scope: "documents",
        meta: { importedFileName: item.name },
        allowGeneric: /^DocMap\b/i.test(name) || /^DocMap\b/i.test(item.name),
      })
      : null;
    chatFiles.unshift({
      id: crypto.randomUUID(),
      projectId: activeProjectId,
      type: "text",
      name,
      body: item.body,
      docMap,
      folderId: folder.id,
      createdAt: now,
      updatedAt: now,
      source: tr("import_utility"),
      durable: true,
    });

    const subtitleTranslations = item.subtitleTranslations;
    if (subtitleTranslations?.enSrt && subtitleTranslations?.twSrt) {
      const sourceBaseName = sanitizeFilename(item.name.replace(/\.srt$/i, "") || name || "subtitle");
      addProjectCdTextItem(subtitleTranslations.enSrt, `${sourceBaseName}.en.srt`, {
        sourceKind: "subtitle-translation-en",
        metadata: {
          sourceName: item.name,
          subtitleLanguage: "en",
          blockCount: Number(subtitleTranslations.blockCount) || 0,
        },
      });
      addProjectCdTextItem(subtitleTranslations.twSrt, `${sourceBaseName}.tw.srt`, {
        sourceKind: "subtitle-translation-tw",
        metadata: {
          sourceName: item.name,
          subtitleLanguage: "zh-TW",
          blockCount: Number(subtitleTranslations.blockCount) || 0,
        },
      });
      subtitleOutputs += 2;
    }
  });

  importCandidates.splice(0, importCandidates.length);
  assignSelectedImportFiles( []);
  updateFilePickerLabels();
  paintDeskIsland("statusCell", importStatusEl, {
    text: String(tr("imported_documents", ready.length)),
  });
  if (subtitleOutputs) {
    setStatus(`Imported ${ready.length} document(s). Subtitle Translator generated ${subtitleOutputs} Project CD item(s).`);
  }
  renderImportPreview();
  renderDocuments();
  saveEI();
  window.AISystem6WindowManager.openWindow("documents");

  } finally { finishNativeActivity?.(); }
}

function addProjectCdTextItem(text: string, title: string, options: ProjectCdTextOptions = {}) {
  if (!getActiveProject()) return null;
  const safeTitle = sanitizeFilename(String(title || "Untitled"));
  const existingIndex = projectCdItems.findIndex((item: ProjectCdItem) => item.projectId === activeProjectId && item.title === safeTitle);
  const now = new Date().toISOString();
  const item = {
    id: existingIndex >= 0 ? projectCdItems[existingIndex]!.id : crypto.randomUUID(),
    projectId: activeProjectId,
    title: safeTitle,
    format: options.format || "text/plain",
    body: String(text || ""),
    sourceDocumentId: activeTextFileId || "",
    sourceKind: options.sourceKind || "subtitle-translation",
    claimCheckId: "",
    burnedAt: existingIndex >= 0 ? projectCdItems[existingIndex]!.burnedAt : now,
    updatedAt: now,
    languageMode: options.languageMode || "translation",
    metadata: {
      ...(options.metadata || {}),
      wordCount: countMarkdownWords(String(text || "")),
    },
  };
  if (existingIndex >= 0) projectCdItems.splice(existingIndex, 1);
  projectCdItems.unshift(item);
  assignSelectedProjectCdItemId( item.id);
  selectedProjectCdItemIds.clear();
  selectedProjectCdItemIds.add(item.id);
  return item;
}

function formatProjectBackupMarkdown(project: ProjectRecord): string {
  const projectFiles = chatFiles.filter((file: DocumentFile) => file.projectId === project.id);
  const projectScraps = scraps.filter((scrap: ScrapRecord) => scrap.projectId === project.id);
  const projectRefs = projectReferences.filter((reference: ProjectReference) => reference.projectId === project.id);
  const lines = [
    `# ${project.name}`,
    "",
    `Created: ${new Date(project.createdAt === undefined ? NaN : project.createdAt).toLocaleString()}`,
    `Modified: ${new Date(project.updatedAt === undefined ? NaN : project.updatedAt).toLocaleString()}`,
    "",
    "## Summary",
    "",
    `- ${tr("documents")}: ${projectFiles.length}`,
    `- ${tr("scrapbook")}: ${projectScraps.length}`,
    `- ${tr("references")}: ${projectRefs.length}`,
    "",
  ];

  lines.push("## Documents", "");
  if (projectFiles.length) {
    projectFiles.forEach((file: DocumentFile) => {
      lines.push(`### ${file.name}`, "");
      if (file.type === "chat") {
        lines.push(formatChatFileMarkdown(file as ChatDocument), "");
      } else {
        lines.push(file.body || "", "");
      }
    });
  } else {
    lines.push("_No documents._", "");
  }

  lines.push("## Scrapbook", "");
  if (projectScraps.length) {
    projectScraps.forEach((scrap: ScrapRecord) => {
      lines.push(`### ${scrap.title}`, "");
      if (scrap.tags?.length) lines.push(`Tags: ${scrap.tags.join(", ")}`, "");
      lines.push(scrapDocumentText(scrap) || "", "");
    });
  } else {
    lines.push("_No scraps._", "");
  }

  lines.push("## Saved References", "");
  if (projectRefs.length) {
    projectRefs.forEach((reference: ProjectReference) => {
      lines.push(`### ${reference.name}`, "");
      lines.push(reference.body || (reference.chunks || []).map((chunk) => chunk.content).join("\n\n---\n\n") || "_Indexed reference only._", "");
    });
  } else {
    lines.push("_No project references._", "");
  }

  return lines.join("\n").trim();
}

function formatInfoItemMarkdown(item: DeskRecord | null | undefined): string {
  if (!item) return "";
  if (item.type === "chat") return formatChatFileMarkdown(item as ChatDocument);
  if (item.type === "text") return [`# ${item.name}`, "", item.body || ""].join("\n");
  if ((projects as DeskRecord[]).includes(item)) {
    return formatProjectBackupMarkdown(item as ProjectRecord);
  }
  return [`# ${item.title || tr("scrapbook")}`, "", scrapDocumentText(item) || ""].join("\n");
}

// The export/import coordination surface (P4 pre-B/B6): the download, count,
// PDF and info-format helpers other modules call.
window.AISystem6ExportImport = Object.freeze({
  downloadMarkdownAndBurnToProjectCd,
  openProjectBackupPanel,
  downloadSelectedProjectCdItem,
  copySelectedProjectCdMarkdown,
  shareSelectedProjectCdMarkdown,
  printSelectedProjectCdItem,
  projectCdBurnIsAvailable,
  syncProjectCdBurnActionVisibility,
  getChatFileTitle,
  downloadJsonFile,
  countMarkdownWords,
  arrayBufferToBase64,
  pdfJsDocumentOptions,
  getBrowserPdfJs,
  formatInfoItemMarkdown,
  getSelectedProjectCdItems,
});
exposeDeskGlobals({
  formatChatFile,
  formatChatFileMarkdown,
  sanitizeFilename,
  copyMarkdown,
  downloadMarkdown,
  burnMarkdownToProjectCd,
  downloadPlainMarkdown,
  buildProjectDiskExport,
  collectProjectDocumentRevisions,
  collectProjectDarkroomRecords,
  readyProjectDiskBackup,
  exportActiveProjectDisk,
  shareActiveProjectDisk,
  noteProjectCdExportReviewState,
  addProjectCdItem,
  openProjectCdItemInReader,
  getSelectedProjectCdItem,
  attachSelectedProjectCdToAssistantContext,
  moveProjectCdItemsToTrash,
  clearProjectCd,
  getDeploymentCapabilities,
  fileDiskAbortError,
  throwIfAborted,
  loadBrowserVendorScriptOnce,
  extractFileText,
  previewImportFiles,
  importProjectBackupAsNewProject,
  rememberedSharedProjectDiskId,
  openSharedProjectDisk,
  previewProjectBackupFile,
  importReadyFilesToDocuments,
  ProjectBackupError,
  sharedProjectDiskMountKey,
});
