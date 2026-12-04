// The TeachText window, whole: its status strip and title, its document tabs
// and which one the page holds, opening and closing them, the page's
// structure classes, the Picture Album beside it (rows, add, remove, read,
// insert at the cursor), the source / export / desk-state cells, the
// document's name, the preview and its sync, the chart action, the boundary
// cell and the Markdown export (stack plan P3; method in
// internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// TeachText is a boot window: this file is built into its own eager bundle
// (src/teachtext.ts -> app/windows/teachtext.js), which rides the boot
// bundle right after app/features/teachtext-accessories.js and installs these
// names at that point. Nothing here reads anything at module load.
//
// What it does not own, and why it stays classic:
//   - the page (#teachtext-body) and the preview's Markdown render
//     (#teachtext-preview): the writer's typing surface and its reading, never
//     rendered, re-keyed or written by Preact (IME ruling 2026-11-17). This
//     file sets their value, selection and classes exactly as the classic code
//     did;
//   - the shared image helpers (imageAttachmentAltText, imageAttachmentMarkdown,
//     imageAttachmentVisionMarkdown, teachtext-accessories.js): Scrapbook,
//     Reader clipping, the Question Sheet and ClioTalk build image Markdown
//     with them too; and countTextWords, the desk's one word counter;
//   - Note Pad, Clipboard and the Character map (the rest of
//     teachtext-accessories.js): windows of their own;
//   - the pipeline label, workflow state and manuscript link layer
//     (normalizeTeachTextWorkflowState ... setTeachTextFileLabel,
//     openTeachTextDocument in documents-chat.js), saving (saveTextDocument)
//     and the AI modification suggestions: the writing route, Review Desk and
//     the File menu share them;
//   - the desk-wide `let`s in app.js (teachTextDocumentRole, activeTextFileId,
//     teachTextFileLabel, teachTextWorkflowState, the export state, the
//     preview state, the tab-save timer): a dozen modules read and set them,
//     so this window reads and writes them by bare name
//     (../../classic-desk.d.ts types them);
//   - the writing-route helpers (writing-flow.js), the working session's
//     capture and restore, and the listeners in core/wireup.js, which call the
//     names installed here.
//
// No signals: nothing here repaints on its own. The status cells are drawn
// whenever the classic desk (or this window) calls the function that decides
// them, as before; only which tab the page was loaded from is this window's
// own state, read through loadedTeachTextTabId().

import { h } from "preact";
import { activeChatModelIdentifier, activeProjectId, chatFiles, cloudConfig, cloudCredentialReady, projectDisplayName, teachTextWorkflowState, windowViewModes, activeTextFileId, assignActiveTextFileId, assignTeachTextDocumentRole, assignTeachTextFileLabel, assignTeachTextLastExportAt, assignTeachTextLastExportKind, assignTeachTextLastExportSnapshot, assignTeachTextPreviewState, assignTeachTextTabSaveTimer, modelInput, teachTextAttachmentDocumentEl, teachTextAttachmentsCountEl, teachTextAttachmentsListEl, teachTextBodyInput, teachTextBoundaryEl, teachTextDocumentRole, teachTextDownloadBilingualButton, teachTextExportStateEl, teachTextFileLabel, teachTextFolderInput, teachTextLastExportAt, teachTextLastExportKind, teachTextLastExportSnapshot, teachTextModeStateEl, teachTextNameInput, teachTextPreviewEl, teachTextPreviewState, teachTextSeeAsChartButton, teachTextSelectionStateEl, teachTextSourceCountEl, teachTextStatusEl, teachTextTabSaveTimer, teachTextTabsEl, teachTextTitleEl, teachTextTogglePreviewButton } from "../../../../app.ts";
import { markGrayAffordance, revealUnavailableControlWhy } from "../../../core/balloon-help.ts";
import { modelReadyForRequests } from "../../../core/chat-messages.ts";
import { tr } from "../../../core/config.ts";
import { appendBibliographyToMarkdown } from "../../../core/context-retrieval.ts";
import { updateDocMapEntryButtons } from "../../../core/docmap-entry.ts";
import { cachedRevisions } from "../../../core/document-revisions.ts";
import {
  analyzeImageAttachment,
  buildImageAttachments,
  imageAttachmentById,
  imageAttachmentsForProject,
  imageAttachmentVisionDataUrl,
  imageFilesFromList,
  removeImageAttachment,
  saveImageAttachments,
} from "../../../core/image-attachments.ts";
import { enterPreviewAtCaret, leavePreviewToCaret, markdownToSystemHtml } from "../../../core/markdown.ts";
import { mdeRepaintHighlight, mdeSyncModeToggle } from "../../../core/markdown-editor.ts";
import { showSystemModal } from "../../../core/modal.ts";
import {
  beginLongTask,
  endLongTask,
  friendlyErrorDetail,
  getLongTaskSignal,
  isAbortError,
  isDeskRecordConflictStanding,
  setStatus,
} from "../../../core/persistence-status.ts";
import { updateMenuState, assignMobileManuscriptForegroundRequested, } from "../../../core/window-manager.ts";
import { workspaceProfile, workspaceProfileDesktop } from "../../../core/workspace-profile.ts";
import {
  newTextDocument,
  normalizeFileLabel,
  normalizeTeachTextWorkflowState,
  saveTextDocument,
  setTeachTextWorkflowState,
  syncTeachTextLabelControl,
  teachTextPipelineLabel,
  teachTextReviewLabel,
} from "../../../features/documents-chat.ts";
import { copyMarkdown, downloadMarkdown, sanitizeFilename } from "../../../features/export-import.ts";
import {
  documentTabInstanceOfRail,
  getActiveDocumentTab,
  getActiveProject,
  getDocumentTabs,
  getWindowDocumentTabs,
  isFinderListMode,
  isInActiveProject,
  moveDocumentTab,
  normalizeFinderViewMode,
  removeDocumentTab,
  renderTdiTabStrip,
  setActiveDocumentTab,
  setupTdiRailResize,
  sortFinderItemsForView,
  stampChanged,
  teachTextImageAttachmentLimit,
  updateFinderViewButtons,
  upsertDocumentTab,
} from "../../../features/project-disk.ts";
import { bilingualMarkdownSection } from "../../../features/scrapbook.ts";
import {
  imageAttachmentAltText,
  imageAttachmentMarkdown,
  imageAttachmentVisionMarkdown,
} from "../../../features/teachtext-accessories.ts";
import { translateTextWithLocalModel, updateTeachTextTranslateButton } from "../../../features/translation.ts";
import { StatusCell } from "../../islands/status-cell.tsx";
import { drawInto } from "../../slot.ts";
import {
  countTeachTextSourceBlocks,
  extractTeachTextMarkdownTitle,
  formatTeachTextExportTime,
  resolveImageMarkdownWith,
  teachTextBoundaryText,
  teachTextFiguresReferencedIn,
  teachTextHasChartableMarkdownTable,
  teachTextParagraphBlocks,
  teachTextStructureFlags,
} from "./model.ts";
import { PictureAlbum } from "./view.tsx";
import { renderProjectDisks } from "../project-disk/window.ts";
import { updateReviewDeskStatusTitle } from "../review-desk/window.ts";
import { renderFolderSuggestions } from "../save-chat/window.ts";

type Tab = ProjectDocumentTab;

/** The fields captureActiveTeachTextTabState keeps in a TeachText tab's state. */
type TeachTextTabState = NonNullable<Tab["state"]> & {
  activeTextFileId?: string;
  label?: string;
  workflowState?: string;
  name?: string;
  folder?: string;
};

function drawCell(el: Element, cell: string, text: string): void {
  drawInto(el, `teachText:${cell}`, h(StatusCell, { text }));
}

// --- Status and title ---------------------------------------------------------

export function setTeachTextStatus(key: string): void {
  // While a refused save stands, "saved" would contradict the status bar's
  // own conflict message: the disk holds another window's version. The
  // intended key is kept so the capsule can return to it when a later
  // commit succeeds and clears the conflict.
  teachTextStatusEl.dataset.intendedStatusKey = key;
  const conflicted = typeof isDeskRecordConflictStanding === "function" && isDeskRecordConflictStanding();
  const shown = conflicted && key === "saved" ? "unsaved" : key;
  teachTextStatusEl.dataset.statusKey = shown;
  // Saving is the moment the writer commits work, so it is where the status
  // line can afford to say what the work amounts to. It reports one stored
  // fact — how many drafts this document has behind it — and never an opinion
  // of it. With no count in hand it says nothing extra rather than guess.
  const drafts =
    shown === "saved" && typeof cachedRevisions === "function"
      ? cachedRevisions(activeProjectId, activeTextFileId).length
      : 0;
  // Words through the StatusCell view; datasets and conflict logic stay this function's.
  drawCell(teachTextStatusEl, "status", String(drafts > 1 ? tr("saved_drafts", drafts) : tr(shown)));
  syncTeachTextLabelControl();
  syncTeachTextPreview();
  updateMenuState();
}

// Both edges of a desk-record conflict land here: the refusal repaints every
// surface that could claim saved-ness, and the later successful commit walks
// them all back to normal. The paper itself is repainted too — the refusal's
// whole promise is that the local copy stays visible.
export function refreshTeachTextConflictSurfaces(): void {
  if (!teachTextStatusEl) return;
  setTeachTextStatus(teachTextStatusEl.dataset.intendedStatusKey || teachTextStatusEl.dataset.statusKey || "unsaved");
  updateTeachTextBoundaries();
  updateTeachTextDeskState();
  if (typeof mdeRepaintHighlight === "function") mdeRepaintHighlight(teachTextBodyInput);
}

export function syncTeachTextWindowTitle(): void {
  if (!teachTextTitleEl) return;
  const appTitle = tr("teachtext");
  const documentTitle = getTeachTextDocumentName({ fallback: teachTextNameInput?.value?.trim() || "" });
  teachTextTitleEl.dataset.i18n = "teachtext";
  drawCell(teachTextTitleEl, "title", String(appTitle));
  teachTextTitleEl.title = documentTitle && documentTitle !== appTitle ? `${appTitle} — ${documentTitle}` : appTitle;
}

// --- Document tabs --------------------------------------------------------------

export function teachTextRoleLabel(role: unknown = teachTextDocumentRole): string {
  return tr(role === "manuscript" ? "document_role_manuscript" : "document_role_scratch_file");
}

export function getActiveTeachTextDocumentTab(): Tab | null {
  return typeof getActiveDocumentTab === "function" ? getActiveDocumentTab("teachText") : null;
}

export function isTeachTextManuscriptRole(role: unknown = teachTextDocumentRole): boolean {
  return typeof documentRoleAllows === "function"
    ? documentRoleAllows("teachText", role, "writingFlow")
    : role === "manuscript";
}

// The tab the editor is currently showing. Capturing writes what is on screen
// INTO a tab record, so it is only ever truthful about the tab the editor was
// loaded from. A tab that is active but was never loaded -- the state right
// after a project is imported, mounted or restored -- has an editor that holds
// someone else's text, or nothing at all. Capturing then overwrote a freshly
// imported manuscript with an empty string: the disk arrived with 4,319
// characters, the window opened blank, and the next save made the blank
// permanent. Measured 2026-09-06 on the DTK disk.
let teachTextLoadedTabId = "";

/** Classic readers (the writing tools' late-output guard) ask through this, never a copy. */
export function loadedTeachTextTabId(): string {
  return teachTextLoadedTabId;
}

// Declared for every surface that fills the editor for the active tab by a
// route of its own (the working-session restore is the one such caller today).
export function markTeachTextTabLoaded(tabId = ""): void {
  const id = tabId || getActiveTeachTextDocumentTab()?.id || "";
  if (id) teachTextLoadedTabId = id;
}

export function captureActiveTeachTextTabState(): void {
  const tab = getActiveTeachTextDocumentTab();
  if (!tab || !teachTextBodyInput) return;
  // Capturing writes what is on screen INTO a tab record, so it is truthful
  // only about a tab the editor is actually showing. A project that is
  // imported or restored makes its manuscript tab active while the editor is
  // still empty, and that first capture wrote the emptiness over 4,319
  // characters of finished article, which the next save made permanent.
  //
  // Emptiness is the only value that destroys, so it is the only one refused,
  // and only when the editor was never loaded from this tab. A writer who
  // clears a document they are looking at still clears it; a tab the editor
  // has loaded still captures whatever it now holds. Measured 2026-09-06.
  const editorIsEmpty = !(teachTextBodyInput.value || "").trim();
  const tabHasText = !!String(tab.state?.body || "").trim();
  if (editorIsEmpty && tabHasText && tab.id !== teachTextLoadedTabId) return;
  stampChanged(tab, () => {
    tab.title = getTeachTextDocumentName({
      fallback: teachTextNameInput?.value?.trim() || tab.title || tr("untitled"),
    });
    tab.role = teachTextDocumentRole || tab.role;
    tab.backing =
      tab.role === "manuscript"
        ? { type: "manuscript" }
        : { ...(tab.backing || {}), id: activeTextFileId || tab.backing?.id || "" };
    tab.state = {
      ...(tab.state || {}),
      activeTextFileId,
      documentRole: teachTextDocumentRole || "scratch_file",
      name: teachTextNameInput?.value?.trim() || tab.title,
      folder: teachTextFolderInput?.value?.trim() || window.AISystem6ProjectDisk.preferredFolderName(),
      body: teachTextBodyInput.value || "",
      label: normalizeFileLabel(teachTextFileLabel),
      workflowState: normalizeTeachTextWorkflowState(teachTextWorkflowState),
      statusKey: teachTextStatusEl?.dataset.statusKey || "unsaved",
      selectionStart: teachTextBodyInput.selectionStart ?? 0,
      selectionEnd: teachTextBodyInput.selectionEnd ?? 0,
      scrollTop: teachTextBodyInput.scrollTop || 0,
    };
  });
}

export function renderTeachTextTabs(): void {
  if (!teachTextTabsEl || typeof getDocumentTabs !== "function") return;
  syncTeachTextWindowTitle();
  // The Manuscript and its Section Drafts share one project-backed tab order,
  // but the rail reads better with the Manuscript's own heading above the
  // drafts' heading rather than interleaved by creation order (a stable sort
  // clusters by role only; it never reorders drafts among themselves).
  // The rail shows the window it sits in (§4.2): a tab moved to another window
  // belongs to that window and stops rendering here.
  const instance = documentTabInstanceOfRail(teachTextTabsEl);
  const tabs = getWindowDocumentTabs("teachText", getActiveProject(), instance)
    .filter((tab) => workspaceProfile !== workspaceProfileDesktop || tab.role === "scratch_file")
    .slice()
    .sort((a, b) => (a.role === "manuscript" ? 0 : 1) - (b.role === "manuscript" ? 0 : 1));
  const activeId = getActiveDocumentTab("teachText", getActiveProject(), instance)?.id;
  renderTdiTabStrip(teachTextTabsEl, tabs, {
    activeId,
    labelFor: (tab: Tab) => tab.title || teachTextRoleLabel(tab.role),
    compactLabelFor: (tab: Tab) => tab.title || teachTextRoleLabel(tab.role),
    sublabelFor: (tab: Tab) => teachTextRoleLabel(tab.role),
    iconFor: () => "teachText",
    dirtyFor: (tab: Tab) => ["modified", "unsaved"].includes(String(tab.state?.statusKey || "")),
    closableFor: () => tabs.length > 1,
    // Tier 2: the rail's own heading capability, applied where the app
    // already models two distinct kinds of document (Manuscript vs. Section
    // Drafts) -- Reader/DocMap/Time Machine have no such grouping and pass
    // no groupFor, so they render exactly as before.
    groupFor: (tab: Tab) => (tab.role === "manuscript" ? "manuscript" : "scratch"),
    groupLabelFor: (group: unknown) => (group === "manuscript" ? tr("document_role_manuscript") : tr("section_drafts")),
    onOpen: (tab: Tab) => openTeachTextDocumentTab(tab.id, { ensureWindow: false }),
    onClose: (tab: Tab) => closeTeachTextDocumentTab(tab.id),
    onMove: (tabId: string, targetTabId: string) => {
      captureActiveTeachTextTabState();
      if (!moveDocumentTab("teachText", tabId, targetTabId)) return;
      renderTeachTextTabs();
      window.AISystem6DeskState.saveDeskState();
    },
  });
  setupTdiRailResize(teachTextTabsEl.closest(".tdi-shell"), { storageKey: "aiSystem6.tdiRail.teachText" });
}

export function openDesktopTeachTextWindow(): unknown {
  if (!isTeachTextManuscriptRole()) {
    window.AISystem6WindowManager.openWindow("teachText");
    teachTextBodyInput.focus();
    return getActiveTeachTextDocumentTab();
  }
  const scratchTab =
    typeof getDocumentTabs === "function"
      ? getDocumentTabs("teachText").find((tab) => tab.role === "scratch_file")
      : null;
  if (scratchTab) return openTeachTextDocumentTab(scratchTab.id);
  return newTextDocument();
}

export function openTeachTextForWorkspace(): unknown {
  if (workspaceProfile === workspaceProfileDesktop) return openDesktopTeachTextWindow();
  window.AISystem6WindowManager.openWindow("teachText");
  teachTextBodyInput.focus();
  return getActiveTeachTextDocumentTab();
}

export function applyTeachTextRoleUi(): void {
  const teachTextWindow = window.AISystem6WindowManager.getWindow("teachText");
  if (teachTextWindow) teachTextWindow.dataset.documentRole = teachTextDocumentRole;
  renderTeachTextTabs();
}

export function ensureTeachTextManuscriptTab(project: ProjectRecord | null = getActiveProject()): Tab | null {
  if (!project || typeof getDocumentTabs !== "function") return null;
  // getDocumentTabs() normalizes the project and creates its required
  // manuscript tab without changing the active tab. Calling upsert here used
  // to activate the manuscript before openTeachTextDocumentTab() captured the
  // currently displayed Source Notes state, corrupting the manuscript tab
  // into a second scratch-file tab on the mobile writing route.
  const existing = getDocumentTabs("teachText", project).find((tab) => tab.role === "manuscript");
  if (existing || typeof upsertDocumentTab !== "function") return existing || null;
  return upsertDocumentTab(
    "teachText",
    "manuscript",
    {
      title: tr("document_role_manuscript"),
      backing: { type: "manuscript" },
    },
    project,
  );
}

export function loadTeachTextTabState(tab: Tab | null | undefined): void {
  if (!tab) return;
  teachTextLoadedTabId = tab.id || "";
  const role = tab.role === "manuscript" ? "manuscript" : "scratch_file";
  const file =
    role === "scratch_file" && tab.backing?.id
      ? chatFiles.find((item) => item.id === tab.backing?.id && item.type === "text" && isInActiveProject(item))
      : null;
  // captureActiveTeachTextTabState writes exactly these fields into tab.state.
  const state: TeachTextTabState = tab.state || {};
  assignTeachTextDocumentRole(role);
  // A tab's remembered file id is only usable if a file still answers to it.
  // An imported disk used to carry the exporting machine's ids, and this line
  // handed one of them to the live editor: the next save looked for a file
  // that was never here, found none, and minted a second document -- the
  // writer's manuscript quietly split in two. An id that resolves to nothing
  // is no id. The backup importer now remaps these (see remapDocumentTabs in
  // project-disk-backup.js); this is the guard for every other way a stale id
  // can reach a tab.
  const rememberedFileId = role === "scratch_file" ? state.activeTextFileId || null : null;
  const rememberedFile =
    rememberedFileId && !file
      ? chatFiles.find((item) => item.id === rememberedFileId && item.type === "text" && isInActiveProject(item))
      : null;
  assignActiveTextFileId(file?.id || rememberedFile?.id || null);
  assignTeachTextFileLabel(role === "manuscript"
      ? normalizeTeachTextWorkflowState(file?.label || state.label || teachTextFileLabel)
      : normalizeFileLabel(file?.label || state.label || ""));
  setTeachTextWorkflowState(
    role === "manuscript" ? state.workflowState || teachTextWorkflowState || "draft" : state.workflowState || "",
  );
  teachTextNameInput.value = String(file?.name || state.name || tab.title || tr("untitled"));
  teachTextFolderInput.value = String(state.folder || window.AISystem6ProjectDisk.preferredFolderName());
  teachTextBodyInput.value = typeof state.body === "string" ? state.body : file?.body || "";
  syncTeachTextWindowTitle();
  resetTeachTextExportState();
  setTeachTextStatus(String(state.statusKey || (file ? "saved" : role === "manuscript" ? "modified" : "unsaved")));
  refreshTeachTextDocumentState();
  requestAnimationFrame(() => {
    const start = Math.min(Number(state.selectionStart) || 0, teachTextBodyInput.value.length);
    const end = Math.min(Number(state.selectionEnd) || start, teachTextBodyInput.value.length);
    teachTextBodyInput.setSelectionRange(start, end);
    teachTextBodyInput.scrollTop = Number(state.scrollTop) || 0;
  });
}

export interface TeachTextStateInTabOptions {
  title?: string;
  role?: string;
  backing?: { type?: string; id?: string; [member: string]: unknown };
  state?: {
    name?: string;
    folder?: string;
    body?: string;
    label?: string;
    statusKey?: string;
    workflowState?: string;
    activeTextFileId?: string | null;
    [member: string]: unknown;
  };
  forceNew?: boolean;
  helpDocument?: boolean;
  preview?: boolean;
  focus?: boolean;
  [member: string]: unknown;
}

export function openTeachTextStateInTab({
  title = tr("untitled"),
  role = "scratch_file",
  backing = { type: "scratch" },
  state = {},
  forceNew = false,
  helpDocument = false,
  preview = false,
  focus = true,
}: TeachTextStateInTabOptions = {}): Tab | null {
  captureActiveTeachTextTabState();
  const tab =
    typeof upsertDocumentTab === "function"
      ? upsertDocumentTab("teachText", role === "manuscript" ? "manuscript" : "scratch_file", {
          title,
          backing,
          state: {
            name: title,
            folder: window.AISystem6ProjectDisk.preferredFolderName(),
            body: "",
            statusKey: "unsaved",
            ...state,
          },
          forceNew,
        })
      : null;
  const win = window.AISystem6WindowManager.getWindow("teachText");
  win?.classList.toggle("is-help-document", !!helpDocument);
  // Help and system Prompt files are real documents to inspect, never scratch
  // text the viewer can accidentally edit. Every ordinary open resets this.
  teachTextNameInput.readOnly = !!helpDocument;
  teachTextFolderInput.readOnly = !!helpDocument;
  teachTextBodyInput.readOnly = !!helpDocument;
  if (tab) loadTeachTextTabState(tab);
  else {
    assignTeachTextDocumentRole(role === "manuscript" ? "manuscript" : "scratch_file");
    assignActiveTextFileId(state.activeTextFileId || null);
    assignTeachTextFileLabel(normalizeFileLabel(state.label || ""));
    setTeachTextWorkflowState(state.workflowState || "");
    syncTeachTextWindowTitle();
    teachTextNameInput.value = state.name || title;
    teachTextFolderInput.value = state.folder || window.AISystem6ProjectDisk.preferredFolderName();
    teachTextBodyInput.value = state.body || "";
    setTeachTextStatus(state.statusKey || "unsaved");
    refreshTeachTextDocumentState();
  }
  resetTeachTextExportState();
  renderFolderSuggestions();
  window.AISystem6WindowManager.openWindow("teachText");
  scheduleTeachTextTabSave();
  renderTeachTextTabs();
  if (preview) {
    showTeachTextPreview({ focus, preserveScroll: false });
  } else if (focus) {
    teachTextBodyInput.focus();
  }
  return tab;
}

export function openTeachTextDocumentTab(
  tabId: string | null | undefined,
  {
    focus = true,
    ensureWindow = true,
    revealWindow = true,
  }: { focus?: boolean; ensureWindow?: boolean; revealWindow?: boolean } = {},
): boolean {
  if (typeof setActiveDocumentTab !== "function") return false;
  captureActiveTeachTextTabState();
  const tab = setActiveDocumentTab("teachText", tabId);
  if (!tab) return false;
  loadTeachTextTabState(tab);
  window.AISystem6DeskState.saveDeskState();
  const win = window.AISystem6WindowManager.getWindow("teachText");
  // A caller that passes focus:false is preparing the manuscript, not sending
  // the writer to it. Opening the window with focus broke that promise where it
  // matters most: a phone shows one app at a time, so opening the Question
  // Sheet prepared the manuscript tab, raised the manuscript over it, and the
  // writer who asked for the Question Sheet arrived in TeachText instead —
  // which is also why the phone and tablet route cells could not be
  // photographed at all.
  // A background save prepares the tab and its content; it must not open,
  // raise, reorder or hide a window. revealWindow:false is that promise, and
  // it has to cover the hidden window too: the clause below used to open a
  // hidden TeachText even for a caller that asked not to ensure the window,
  // so a 900 ms autosave behind the writer's summoned DocMap hid DocMap and
  // dropped focus to <body> (ticket 2 §1b, since August).
  if (revealWindow && (ensureWindow || win?.classList.contains("is-hidden"))) {
    window.AISystem6WindowManager.openWindow("teachText", { skipFocus: !focus });
  }
  if (focus) teachTextBodyInput.focus();
  return true;
}

export async function closeTeachTextDocumentTab(tabId: string | null | undefined): Promise<boolean> {
  const project = getActiveProject();
  if (!project) return false;
  captureActiveTeachTextTabState();
  const tabs = getDocumentTabs("teachText", project);
  const tab = tabs.find((item) => item.id === tabId);
  if (!tab || tabs.length <= 1) return false;
  if (tab.state?.statusKey === "modified") {
    const result = await showSystemModal(tr("unsaved_changes", tab.title || tr("untitled")), "save");
    if (result === "cancel") return false;
    if (result === "yes") {
      openTeachTextDocumentTab(tab.id, { focus: false });
      const saved = await saveTextDocument({ promptForFolder: !tab.backing?.id });
      if (!saved) return false;
    }
  }
  const result = removeDocumentTab("teachText", tabId, project);
  if (result?.wasActive) {
    const manuscript = getDocumentTabs("teachText", project).find((item) => item.role === "manuscript");
    if (manuscript) openTeachTextDocumentTab(manuscript.id, { focus: false });
  }
  window.AISystem6DeskState.saveDeskState();
  renderTeachTextTabs();
  return true;
}

export function activateTeachTextManuscriptTab(
  options: { focus?: boolean; ensureWindow?: boolean; revealWindow?: boolean } = {},
): boolean {
  const tab = ensureTeachTextManuscriptTab();
  return tab ? openTeachTextDocumentTab(tab.id, options) : false;
}

export function openTeachTextManuscriptWindow(options: { focus?: boolean } = {}): boolean {
  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return false;
  }
  if (typeof window.AISystem6WritingFlow?.savePipelineData === "function")
    window.AISystem6WritingFlow.savePipelineData();
  if (typeof window.syncLinkedTeachTextFromProject === "function") {
    window.syncLinkedTeachTextFromProject(getActiveProject());
  }
  const opened = activateTeachTextManuscriptTab({ focus: options.focus !== false });
  if (!opened) return false;
  // The other half of the rule: a surface the user DID ask for must be allowed
  // to take the phone's single foreground. This is the command behind Writing >
  // Go To > Manuscript and the Review Desk's View Manuscript, so the manuscript
  // is the destination here, not a companion — but it declared that nowhere,
  // and the foreground pass (which lets the manuscript through only when the
  // writer asked for it, or the work is in review) sent the writer back to
  // Section Drafts. The declaration sits immediately before the open that must
  // honour it, the same order advanceDraftsToManuscript uses.
  if (options.focus !== false) assignMobileManuscriptForegroundRequested(true);
  window.AISystem6WindowManager.openWindow("teachText");
  window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("teachText"));
  if (typeof window.previewLinkedTeachTextManuscript === "function") {
    window.previewLinkedTeachTextManuscript({ focus: options.focus !== false });
  }
  return true;
}

export function updateTeachTextStructureClasses(): void {
  const { hasHeaders, hasLists, hasQuotes, hasCode } = teachTextStructureFlags(teachTextBodyInput.value);

  teachTextBodyInput.classList.toggle("has-headers", hasHeaders);
  teachTextBodyInput.classList.toggle("has-lists", hasLists);
  teachTextBodyInput.classList.toggle("has-quotes", hasQuotes);
  teachTextBodyInput.classList.toggle("has-code", hasCode);
}

// --- Picture Album ---------------------------------------------------------------

export function getTeachTextImageAttachments(): DeskRecord[] {
  const project = getActiveProject();
  if (!project) return [];
  return imageAttachmentsForProject(project.id, { limit: teachTextImageAttachmentLimit });
}

export function getTeachTextImageAlbumProjectLabel(): string {
  const project = getActiveProject();
  return project ? projectDisplayName(project) : tr("no_project_mounted");
}

export function insertMarkdownAtTeachTextCursor(markdown: unknown): void {
  const content = String(markdown || "");
  if (!content) return;

  const start = teachTextBodyInput.selectionStart ?? teachTextBodyInput.value.length;
  const end = teachTextBodyInput.selectionEnd ?? start;
  const before = teachTextBodyInput.value.slice(0, start);
  const after = teachTextBodyInput.value.slice(end);
  const prefix = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
  const suffix = after && !after.startsWith("\n\n") ? (after.startsWith("\n") ? "\n" : "\n\n") : "";

  teachTextBodyInput.focus();
  teachTextBodyInput.setRangeText(`${prefix}${content}${suffix}`, start, end, "end");
  // An insert is an edit. The "input" listener marks the document modified and
  // also carries the linked Manuscript sync, the Review Desk sync, and the
  // claim and style checks, none of which used to run after a clipping landed.
  teachTextBodyInput.dispatchEvent(new Event("input", { bubbles: true }));
  syncTeachTextPreview({ force: false });
}

export function getTeachTextVisionModelRequestName(): string {
  if (typeof activeChatModelIdentifier !== "undefined" && activeChatModelIdentifier) {
    return activeChatModelIdentifier;
  }
  if (typeof modelInput !== "undefined" && modelInput?.value?.trim()) {
    return modelInput.value.trim();
  }
  return "";
}

// Whether a Picture Album read would leave this Mac. The album is local by
// default: only an active cloud provider with a real credential routes the
// picture off the machine, and then only through the consent gate below.
export function teachTextImageReadGoesToCloud(): boolean {
  return (
    typeof cloudConfig !== "undefined" &&
    cloudConfig?.active === true &&
    typeof cloudCredentialReady === "function" &&
    cloudCredentialReady()
  );
}

// Per-image consent. Every cloud read asks about THAT image, by name, and
// says plainly that it will leave the machine. Declining costs nothing: the
// image stays local and unread.
export async function confirmTeachTextImageCloudRead(name: unknown): Promise<boolean> {
  const answer = await showSystemModal(tr("image_vision_cloud_confirm", name), "confirm", {
    confirmKey: "send",
    defaultAction: "cancel",
  });
  return answer === "yes";
}

export async function analyzeTeachTextImageAttachment(attachment: DeskRecord, mode = "writing-context"): Promise<void> {
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  const dataUrl = imageAttachmentVisionDataUrl(attachment);
  const name = attachment?.name || tr("image_attachment");
  if (!dataUrl) {
    setStatus(tr("image_vision_failed", tr("image_vision_no_preview")));
    return;
  }

  const goesToCloud = teachTextImageReadGoesToCloud();
  if (goesToCloud && !(await confirmTeachTextImageCloudRead(name))) {
    setStatus(tr("image_vision_cloud_declined"));
    return;
  }

  setStatus(
    goesToCloud
      ? tr("image_vision_cloud_reading", name)
      : tr(mode === "ocr" ? "image_vision_ocr_reading" : "image_vision_reading", name),
  );
  try {
    const result = await analyzeImageAttachment(attachment, {
      mode,
      modelName: getTeachTextVisionModelRequestName(),
      signal: typeof getLongTaskSignal === "function" ? getLongTaskSignal() : null,
    });
    const text = result.text;
    if (!text) throw new Error(tr("image_vision_empty"));

    // The album keeps the reading, because the writer asked for it here and
    // the insert below is what they will edit.
    const storedAttachment = imageAttachmentById(String(attachment.id)) || attachment;
    storedAttachment.visionNotes = text;
    storedAttachment.visionMode = result.mode;
    storedAttachment.visionModel = result.model;
    storedAttachment.visionUpdatedAt = result.updatedAt;
    saveImageAttachments([storedAttachment]);
    project.updatedAt = new Date().toISOString();
    window.AISystem6DeskState.saveDeskState();

    insertMarkdownAtTeachTextCursor(imageAttachmentVisionMarkdown(storedAttachment, mode, text));
    renderTeachTextImageAttachments();
    setStatus(tr(mode === "ocr" ? "image_vision_ocr_inserted" : "image_vision_inserted", name));
  } catch (error) {
    if (typeof isAbortError === "function" && isAbortError(error)) return;
    setStatus(tr("image_vision_failed", friendlyErrorDetail(error)));
  }
}

export function renderTeachTextImageAttachments(): void {
  if (!teachTextAttachmentsListEl || !teachTextAttachmentsCountEl) return;

  const sourceAttachments = getTeachTextImageAttachments();
  const mode = normalizeFinderViewMode(windowViewModes.imageManager || "icon");
  windowViewModes.imageManager = mode;
  const attachments = sortFinderItemsForView(
    sourceAttachments.map(
      (attachment): DeskRecord => ({
        ...attachment,
        sizeValue: Number(attachment.size || attachment.previewSize || 0),
        modifiedAt: attachment.createdAt || "",
        kind: attachment.type || tr("image_attachment"),
      }),
    ),
    mode,
  );
  drawCell(
    teachTextAttachmentsCountEl,
    "attachmentsCount",
    String(`${sourceAttachments.length} / ${teachTextImageAttachmentLimit}`),
  );
  if (teachTextAttachmentDocumentEl) {
    drawCell(teachTextAttachmentDocumentEl, "attachmentDocument", String(getTeachTextImageAlbumProjectLabel()));
  }
  updateFinderViewButtons(window.AISystem6WindowManager.getWindow("imageManager"), mode);
  teachTextAttachmentsListEl.classList.toggle("is-list-view", isFinderListMode(mode));
  teachTextAttachmentsListEl.classList.toggle("is-grid-view", !isFinderListMode(mode));
  teachTextAttachmentsListEl.classList.toggle("is-small-icons", mode === "small-icon");

  const addImagesLabel = document.querySelector<HTMLElement>('label.file-picker-button[for="teachtext-image-input"]');
  const albumFull = sourceAttachments.length >= teachTextImageAttachmentLimit;
  if (addImagesLabel) {
    if (typeof markGrayAffordance === "function") {
      markGrayAffordance(addImagesLabel, albumFull, "balloon_image_album_full");
    } else {
      addImagesLabel.classList.toggle("is-disabled", albumFull);
      if (albumFull) addImagesLabel.dataset.balloonHelpDisabled = "balloon_image_album_full";
      else delete addImagesLabel.dataset.balloonHelpDisabled;
    }
  }

  // Rows (empty Choose, list header, items) are the PictureAlbum view;
  // count / view mode / Add Images affordance stay this function's above.
  const modelReady = typeof modelReadyForRequests === "function" ? modelReadyForRequests() : true;
  const byId = new Map(attachments.map((attachment) => [attachment.id, attachment]));
  const items = attachments.map((attachment) => {
    const size = Number(attachment.size || 0);
    const previewSize = Number(attachment.previewSize || 0);
    return {
      id: String(attachment.id),
      name: String(attachment.name || tr("image_attachment")),
      src: String(attachment.previewDataUrl || attachment.dataUrl || attachment.originalDataUrl || ""),
      alt: String(imageAttachmentAltText(attachment)),
      details: String(
        size || previewSize
          ? tr("image_attachment_sizes", Math.ceil(previewSize / 1024), Math.ceil(size / 1024))
          : tr("image_attachment"),
      ),
      kind: String(attachment.type || tr("image_attachment")),
      sizeLabel: String(size || previewSize ? `${Math.ceil((size || previewSize) / 1024)} KB` : "--"),
      modified: String(attachment.createdAt ? new Date(attachment.createdAt).toLocaleDateString() : "--"),
      title: String(
        attachment.width && attachment.height ? `${attachment.width} x ${attachment.height}` : tr("image_attachment"),
      ),
      modelReady,
    };
  });
  drawInto(
    teachTextAttachmentsListEl,
    "teachText:pictureAlbum",
    h(PictureAlbum, {
      items,
      listMode: isFinderListMode(mode),
      emptyLabel: String(tr("image_attachments_empty")),
      insertLabel: String(tr("insert")),
      readLabel: String(tr("image_read")),
      ocrLabel: String(tr("image_ocr")),
      removeLabel: String(tr("remove")),
      fileNameLabel: String(tr("file_name")),
      kindLabel: String(tr("kind")),
      sizeLabel: String(tr("size")),
      modifiedLabel: String(tr("modified")),
      host: {
        insert: (id) => {
          const attachment = byId.get(id);
          if (!attachment) return;
          insertMarkdownAtTeachTextCursor(imageAttachmentMarkdown(attachment));
          setStatus(tr("image_inserted", attachment.name || tr("image_attachment")));
        },
        read: (id) => {
          const attachment = byId.get(id);
          if (attachment) analyzeTeachTextImageAttachment(attachment, "writing-context");
        },
        ocr: (id) => {
          const attachment = byId.get(id);
          if (attachment) analyzeTeachTextImageAttachment(attachment, "ocr");
        },
        remove: (id) => removeTeachTextImageAttachment(id),
        emptyChoose: () => {
          if (albumFull) {
            if (typeof revealUnavailableControlWhy === "function" && addImagesLabel) {
              revealUnavailableControlWhy(addImagesLabel, { force: true });
            } else if (typeof setStatus === "function") {
              setStatus(tr("balloon_image_album_full"));
            }
            return;
          }
          addImagesLabel?.click?.();
        },
        dragStart: (id, name, event) => {
          event.dataTransfer?.setData("application/x-ais6-picture", id);
          event.dataTransfer?.setData("text/plain", name || "");
        },
        markModelGate: (button, unavailable) => {
          if (typeof markGrayAffordance === "function") {
            markGrayAffordance(button, unavailable, "balloon_disabled_menu_model");
          } else if (unavailable) {
            button.classList.add("is-disabled");
            button.setAttribute("aria-disabled", "true");
            button.dataset.balloonHelpDisabled = "balloon_disabled_menu_model";
          } else {
            button.classList.remove("is-disabled");
            button.removeAttribute("aria-disabled");
            delete button.dataset.balloonHelpDisabled;
          }
        },
        revealModelGate: (button) => {
          if (typeof revealUnavailableControlWhy === "function") {
            revealUnavailableControlWhy(button, { force: true });
          }
        },
      },
    }),
  );
}

export async function addTeachTextImageAttachments(files: ArrayLike<File> | null | undefined): Promise<void> {
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  const incoming = imageFilesFromList(files);
  if (!incoming.length) return;

  const attachments = getTeachTextImageAttachments();
  const openSlots = Math.max(0, teachTextImageAttachmentLimit - attachments.length);
  if (!openSlots) {
    setStatus(tr("image_attachment_limit", teachTextImageAttachmentLimit));
    return;
  }

  const selected = incoming.slice(0, openSlots);
  const built = await buildImageAttachments(selected, {
    projectId: project.id,
    surface: "teachtext",
    limit: openSlots,
  });
  saveImageAttachments(built);

  project.updatedAt = new Date().toISOString();
  if (incoming.length > selected.length) setStatus(tr("image_attachment_limit", teachTextImageAttachmentLimit));
  else setStatus(tr("image_attachments_added", built.length));
  renderTeachTextImageAttachments();
  renderProjectDisks();
  window.AISystem6DeskState.saveDeskState();
}

export function removeTeachTextImageAttachment(id: string): void {
  const project = getActiveProject();
  if (!project) return;

  if (!removeImageAttachment(id)) return;
  project.updatedAt = new Date().toISOString();
  renderTeachTextImageAttachments();
  syncTeachTextPreview({ force: false });
  renderProjectDisks();
  window.AISystem6DeskState.saveDeskState();
  setStatus(tr("image_attachment_removed"));
}

export function resolveTeachTextImageMarkdown(
  markdown: unknown,
  options: { original?: boolean; preview?: boolean } = {},
): string {
  return resolveImageMarkdownWith(markdown, getTeachTextImageAttachments(), options);
}

// --- Source, export and desk-state cells -------------------------------------------

export function teachTextSourceStateLabel(body: unknown): string {
  const statusKey = teachTextStatusEl?.dataset.statusKey || "";
  const text = String(body || "").trim();
  const sourceCount = countTeachTextSourceBlocks(body);
  if (statusKey === "viewing_mounted_file") return tr("teachtext_source_mounted");
  if (statusKey === "viewing_reference") return tr("teachtext_source_reference");
  if (statusKey === "viewing_help") return tr("teachtext_source_help");
  if (teachTextPipelineLabel() && getActiveProject()?.manuscriptLinkedToOutline && text)
    return tr("teachtext_source_project_manuscript");
  if (teachTextReviewLabel() && text) return tr("label_final");
  // "Saved document" is a saved-ness claim; while a refused save stands the
  // disk holds another window's version, so the cell says so instead.
  if (activeTextFileId) {
    const conflicted = typeof isDeskRecordConflictStanding === "function" && isDeskRecordConflictStanding();
    return tr(conflicted ? "unsaved" : "teachtext_source_saved_document");
  }
  if (sourceCount) return tr("teachtext_source_blocks", sourceCount);
  return text ? tr("teachtext_source_scratch") : tr("teachtext_source_empty");
}

export function markTeachTextExported(kind: string): void {
  assignTeachTextLastExportKind(kind);
  assignTeachTextLastExportAt(new Date().toISOString());
  assignTeachTextLastExportSnapshot(teachTextBodyInput.value);
  updateTeachTextDeskState();
}

export function resetTeachTextExportState(): void {
  assignTeachTextLastExportKind("");
  assignTeachTextLastExportAt("");
  assignTeachTextLastExportSnapshot("");
  updateTeachTextDeskState();
}

export function updateTeachTextDeskState(): void {
  const body = teachTextBodyInput.value || "";

  if (teachTextModeStateEl) {
    const isPreview = teachTextPreviewEl && !teachTextPreviewEl.classList.contains("is-hidden");
    const readonlyManuscript = teachTextBodyInput.readOnly && isTeachTextManuscriptRole();
    // The cells' words are drawn by the StatusCell view; this module
    // decides them and keeps each cell's hidden state.
    drawCell(
      teachTextModeStateEl,
      "mode",
      String(
        readonlyManuscript
          ? tr("teachtext_mode_readonly_draft")
          : tr(isPreview ? "teachtext_mode_preview" : "teachtext_mode_edit"),
      ),
    );
    // The 写 | 读 switch shows the mode; this cell speaks only when it has
    // something the switch cannot say: why the page will not take typing.
    teachTextModeStateEl.hidden = !readonlyManuscript;
  }

  if (teachTextSourceCountEl) {
    const sourceLabel = teachTextSourceStateLabel(body);
    drawCell(teachTextSourceCountEl, "source", String(sourceLabel));
    // "Final" already sits in the status pop-up above the paper, and an empty
    // page says it is empty by being empty.
    teachTextSourceCountEl.hidden = sourceLabel === tr("label_final") || sourceLabel === tr("teachtext_source_empty");
  }

  if (teachTextSelectionStateEl) {
    const selection = window.AISystem6Translation.getTeachTextSelectionInfo();
    drawCell(
      teachTextSelectionStateEl,
      "selection",
      String(
        selection?.text
          ? tr("teachtext_selection_count", (selection.text as string).length)
          : tr("teachtext_selection_empty"),
      ),
    );
    teachTextSelectionStateEl.hidden = !selection?.text;
  }

  if (teachTextExportStateEl) {
    teachTextExportStateEl.hidden = !teachTextLastExportAt;
    if (!teachTextLastExportAt) {
      drawCell(teachTextExportStateEl, "export", String(tr("teachtext_export_empty")));
    } else {
      const kind = tr(
        teachTextLastExportKind === "bilingual" ? "teachtext_export_bilingual" : "teachtext_export_markdown",
      );
      const time = formatTeachTextExportTime(teachTextLastExportAt);
      const isCurrent = teachTextLastExportSnapshot === body;
      drawCell(
        teachTextExportStateEl,
        "export",
        String(isCurrent ? tr("teachtext_export_current", kind, time) : tr("teachtext_export_stale", kind, time)),
      );
    }
  }
  updateDocMapEntryButtons();
}

export function refreshTeachTextDocumentState(): void {
  applyTeachTextRoleUi();
  updateTeachTextBoundaries();
  updateTeachTextTranslateButton();
  updateTeachTextBilingualExportButton();
  updateTeachTextStructureClasses();
  renderTeachTextImageAttachments();
  updateTeachTextDeskState();
  syncTeachTextLabelControl();
  syncTeachTextNameDisplay();
}

// --- The document's name, the tab save, the preview ---------------------------------

export function getTeachTextDocumentName({ fallback = "" }: { fallback?: string } = {}): string {
  const explicitName = teachTextNameInput?.value?.trim() || "";
  if (/\.slides\.md$/i.test(explicitName)) return explicitName;
  const markdownTitle = extractTeachTextMarkdownTitle(teachTextBodyInput?.value || "");
  if (typeof teachTextPipelineLabel === "function" && teachTextPipelineLabel()) {
    return markdownTitle || fallback.trim() || explicitName || tr("untitled");
  }
  return markdownTitle || fallback.trim() || explicitName || tr("untitled");
}

export function scheduleTeachTextTabSave(): void {
  captureActiveTeachTextTabState();
  clearTimeout(teachTextTabSaveTimer ?? undefined);
  assignTeachTextTabSaveTimer(setTimeout(() => {
    window.AISystem6DeskState.saveDeskState();
  }, 250));
}

export function syncTeachTextNameDisplay(): void {
  syncTeachTextWindowTitle();
  if (typeof window.updateQuestionSheetManuscriptTitle === "function") window.updateQuestionSheetManuscriptTitle();
  if (typeof updateReviewDeskStatusTitle === "function") updateReviewDeskStatusTitle();
}

export function markTeachTextModified(): void {
  setTeachTextStatus("modified");
  refreshTeachTextDocumentState();
  scheduleTeachTextTabSave();
}

export function syncTeachTextPreview({ force = false }: { force?: boolean } = {}): void {
  if (!teachTextPreviewEl || (!force && teachTextPreviewEl.classList.contains("is-hidden"))) return;
  const previousScrollTop = teachTextPreviewEl.scrollTop;
  teachTextPreviewEl.innerHTML = markdownToSystemHtml(
    resolveTeachTextImageMarkdown(teachTextBodyInput.value, { preview: true }),
  );
  teachTextPreviewEl.scrollTop = previousScrollTop;
}

// --- Chart action and boundaries ----------------------------------------------------

export function syncTeachTextChartAction(): void {
  if (!teachTextSeeAsChartButton) return;
  const visible = teachTextHasChartableMarkdownTable(teachTextBodyInput?.value || "");
  teachTextSeeAsChartButton.hidden = !visible;
  teachTextSeeAsChartButton.classList.toggle("is-hidden", !visible);
}

export function updateTeachTextBoundaries(): void {
  syncTeachTextChartAction();
  if (!teachTextBoundaryEl) return;
  const body = teachTextBodyInput.value.trim();
  const boundary = teachTextBoundaryText(body);
  drawCell(teachTextBoundaryEl, "boundary", boundary.text);
  teachTextBoundaryEl.classList.toggle("has-warning", boundary.warning);
}

// --- Editor and preview (写 | 读, 并排) ------------------------------------------------

// 并排: the source and the finished page, two sheets side by side. The window
// grows to hold two 484px columns (and shrinks back on leaving), so the
// writing-window width rule still holds everywhere else. Only offered when the
// screen can show both at full measure (the writing editor's drawToggle).
export function teachTextSplitActive(): boolean {
  return !!teachTextPreviewEl?.closest(".teachtext-editor-container")?.classList.contains("is-split");
}

// The work is the editor's (writing-editor bundle, setSplit): 并排 is only
// offered once it has loaded.
export function setTeachTextSplit(on: boolean): void {
  window.AISystem6WritingEditor?.setSplit?.(teachTextBodyInput, on);
}

export function toggleTeachTextPreview(): void {
  if (teachTextSplitActive()) {
    setTeachTextSplit(false);
    showTeachTextPreview();
    return;
  }
  const isPreview = !teachTextPreviewEl.classList.contains("is-hidden");
  if (isPreview) {
    showTeachTextEditor();
  } else {
    showTeachTextPreview();
  }
}

export function showTeachTextEditor({ focus = true }: { focus?: boolean } = {}): void {
  const followedReading = leavePreviewToCaret(teachTextBodyInput, teachTextPreviewEl);
  teachTextPreviewState.scrollTop = teachTextPreviewEl.scrollTop;
  teachTextPreviewEl.classList.add("is-hidden");
  teachTextPreviewEl.closest(".teachtext-editor-container")?.classList.remove("is-previewing");
  teachTextBodyInput.classList.remove("is-hidden");
  if (!followedReading) {
    teachTextBodyInput.scrollTop = Number(teachTextPreviewState.editorScrollTop || 0);
    teachTextBodyInput.selectionStart = teachTextPreviewState.selectionStart || 0;
    teachTextBodyInput.selectionEnd = teachTextPreviewState.selectionEnd || teachTextPreviewState.selectionStart || 0;
  }
  mdeSyncModeToggle(teachTextTogglePreviewButton, false);
  updateTeachTextDeskState();
  if (focus) teachTextBodyInput.focus();
}

export function showTeachTextPreview({
  focus = false,
  preserveScroll = true,
}: {
  focus?: boolean;
  preserveScroll?: boolean;
} = {}): void {
  const previewScrollTop = preserveScroll ? teachTextPreviewState.scrollTop || 0 : 0;
  assignTeachTextPreviewState({
    editorScrollTop: teachTextBodyInput.scrollTop,
    scrollTop: previewScrollTop,
    selectionStart: teachTextBodyInput.selectionStart ?? 0,
    selectionEnd: teachTextBodyInput.selectionEnd ?? 0,
  });
  syncTeachTextPreview({ force: true });
  teachTextPreviewEl.classList.remove("is-hidden");
  teachTextPreviewEl.closest(".teachtext-editor-container")?.classList.add("is-previewing");
  teachTextPreviewEl.scrollTop = previewScrollTop;
  if (preserveScroll) enterPreviewAtCaret(teachTextBodyInput, teachTextPreviewEl);
  teachTextBodyInput.classList.add("is-hidden");
  // The page turned to Read: the keyboard and the format bar go with it.
  if (window.AISystem6WritingEditor?.focusedTextarea?.() === teachTextBodyInput) teachTextBodyInput.blur();
  mdeSyncModeToggle(teachTextTogglePreviewButton, true);
  updateTeachTextDeskState();
  if (focus) {
    teachTextPreviewEl.tabIndex = 0;
    teachTextPreviewEl.focus();
  }
}

// --- Markdown export ---------------------------------------------------------------

export function getTeachTextMarkdown(options: { originalImages?: boolean; bibliography?: boolean } = {}): {
  markdown: string;
  rawMarkdown: string;
  name: string;
} {
  const rawMarkdown = teachTextBodyInput.value.trimEnd();
  const baseMarkdown = options.originalImages
    ? resolveTeachTextImageMarkdown(rawMarkdown, { original: true })
    : rawMarkdown;
  const markdown =
    options.bibliography === false || typeof appendBibliographyToMarkdown !== "function"
      ? baseMarkdown
      : (appendBibliographyToMarkdown(baseMarkdown) as string);
  const name = getTeachTextDocumentName();
  return { markdown, rawMarkdown, name };
}

export function updateTeachTextBilingualExportButton(): void {
  if (!teachTextDownloadBilingualButton) return;
  const markdown = teachTextBodyInput.value.trim();
  const targetLanguage = markdown ? window.AISystem6Translation.getTranslationTargetForUi(markdown) : null;
  teachTextDownloadBilingualButton.hidden = !targetLanguage;
  (teachTextDownloadBilingualButton as HTMLButtonElement).disabled = !targetLanguage;
}

export function copyTeachTextMarkdown(): void {
  const { markdown } = getTeachTextMarkdown();
  copyMarkdown(markdown);
}

export function downloadTeachTextMarkdown(): void {
  const { markdown, name } = getTeachTextMarkdown({ originalImages: true });
  downloadMarkdown(markdown, name);
  markTeachTextExported("markdown");
}

export async function downloadTeachTextBilingualMarkdown(): Promise<void> {
  const { markdown, name } = getTeachTextMarkdown();
  const targetLanguage = markdown ? window.AISystem6Translation.getTranslationTargetForUi(markdown) : null;
  if (!markdown || !targetLanguage) {
    updateTeachTextBilingualExportButton();
    return;
  }

  if (!beginLongTask("bilingual-export", tr("translating_document"))) return;

  try {
    const translationCreatedAt = new Date().toISOString();
    const translationModel = window.AISystem6Translation.currentTranslationModel();
    const translated = await translateTextWithLocalModel(markdown, targetLanguage, {
      preserveMarkdown: true,
      title: name,
    });
    const bilingual = bilingualMarkdownSection({
      title: name,
      original: markdown,
      translation: translated,
      language: targetLanguage,
      createdAt: translationCreatedAt,
      source: "TeachText",
      model: translationModel,
      depth: 1,
    });
    const exportName = `${name} Bilingual`;
    downloadMarkdown(bilingual, exportName);
    markTeachTextExported("bilingual");
    setStatus(tr("bilingual_export_saved", `${sanitizeFilename(exportName)}.md`));
  } catch (error) {
    if (!isAbortError(error)) setStatus(tr("translation_failed", friendlyErrorDetail(error)));
  } finally {
    endLongTask("bilingual-export");
    updateTeachTextBilingualExportButton();
  }
}

// --- The names the classic desk calls ------------------------------------------

const teachTextWindow = {
  setTeachTextStatus,
  refreshTeachTextConflictSurfaces,
  syncTeachTextWindowTitle,
  teachTextRoleLabel,
  getActiveTeachTextDocumentTab,
  isTeachTextManuscriptRole,
  loadedTeachTextTabId,
  markTeachTextTabLoaded,
  captureActiveTeachTextTabState,
  renderTeachTextTabs,
  openDesktopTeachTextWindow,
  openTeachTextForWorkspace,
  applyTeachTextRoleUi,
  ensureTeachTextManuscriptTab,
  loadTeachTextTabState,
  openTeachTextStateInTab,
  openTeachTextDocumentTab,
  closeTeachTextDocumentTab,
  activateTeachTextManuscriptTab,
  openTeachTextManuscriptWindow,
  updateTeachTextStructureClasses,
  getTeachTextImageAttachments,
  getTeachTextImageAlbumProjectLabel,
  insertMarkdownAtTeachTextCursor,
  getTeachTextVisionModelRequestName,
  teachTextImageReadGoesToCloud,
  confirmTeachTextImageCloudRead,
  analyzeTeachTextImageAttachment,
  renderTeachTextImageAttachments,
  addTeachTextImageAttachments,
  removeTeachTextImageAttachment,
  resolveTeachTextImageMarkdown,
  countTeachTextSourceBlocks,
  teachTextSourceStateLabel,
  formatTeachTextExportTime,
  markTeachTextExported,
  resetTeachTextExportState,
  updateTeachTextDeskState,
  refreshTeachTextDocumentState,
  extractTeachTextMarkdownTitle,
  getTeachTextDocumentName,
  scheduleTeachTextTabSave,
  syncTeachTextNameDisplay,
  markTeachTextModified,
  syncTeachTextPreview,
  teachTextParagraphBlocks,
  teachTextHasChartableMarkdownTable,
  syncTeachTextChartAction,
  updateTeachTextBoundaries,
  teachTextFiguresReferencedIn,
  teachTextSplitActive,
  setTeachTextSplit,
  toggleTeachTextPreview,
  showTeachTextEditor,
  showTeachTextPreview,
  getTeachTextMarkdown,
  updateTeachTextBilingualExportButton,
  copyTeachTextMarkdown,
  downloadTeachTextMarkdown,
  downloadTeachTextBilingualMarkdown,
} as const;

export type TeachTextWindowApi = typeof teachTextWindow;

export function installTeachTextWindow(): void {
  Object.assign(window, teachTextWindow);
}
