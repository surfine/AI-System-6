// @ts-check
// 钟点稿 / Quick Draft — delivery.
//
// The explicit "done" actions: save the draft as a Project Hard Disk
// document, send it to TeachText, send it to Review Desk, or hand it to the
// main writing flow. Every delivery write is awaited and reports its own
// success or failure; a failure never shows as success and never claims the
// draft was saved.

import { activeProjectId, activeTextFileId, chatFiles, chatFolders, projects, assignSelectedChatFileId, selectedChatFileId } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { showSystemModal } from "../../../core/modal.ts";
import { ensureRunningApp, isMultiFinderMode, setFinderEnvironment } from "../../../core/multi-finder.ts";
import { markDeskDirty, pushSystemNotification, setStatus } from "../../../core/persistence-status.ts";
import { currentWritingRouteStop, toggleQuickDraftSideAsk } from "../../../core/window-manager.ts";
import { registerWorkingSessionAdapter } from "../../../core/working-session.ts";
import { openWritingStudio } from "../../../core/workspace-profile.ts";
import type { DocumentFile } from "../../../features/documents-chat.ts";
import { getActiveProject, nextAvailableProjectFileName } from "../../../features/project-disk.ts";
import { ensureFolder } from "../../../features/scrapbook.ts";
import { renderDocuments } from "../documents/window.ts";
import { renderProjectDisks } from "../project-disk/window.ts";
import { askClioTalk, collectVentOutline, runClioTalkAction, startWritingNow } from "../quick-draft-ai/window.ts";
import { scopeSelectionToLayer, setQuickDraftGrainZoom, updateAdjustmentLayer } from "../quick-draft-composition/window.ts";
import { restoreQuickDraftVersion, setQuickDraftDisplayMode, shareQuickDraftMarkdown, toggleQuickDraftComposite } from "../quick-draft-editor/window.ts";
import { adoptFirstImpression, importChatScreenshots, isVentIntakeActive, returnFromWalk, ventEntryCount } from "../quick-draft-intake/window.ts";

interface CommitQuickDraftProjectDocInput {
  projectId?: string;
  title?: string;
  body?: string;
  existingDocumentId?: string | undefined;
}

interface LightroomRuntimeCommandContext {
  lightroomArgs?: unknown[];
}

async function commitQuickDraftProjectDocument({
  projectId = "",
  title = "",
  body = "",
  existingDocumentId = "",
}: CommitQuickDraftProjectDocInput = {}) {
  const project = projects.find((item) => item.id === projectId);
  if (!project || !String(body || "").trim()) return { ok: false, documentId: "", repairNeeded: false };

  const previousFolders = chatFolders
    .filter((folder) => folder.projectId === projectId)
    .map((folder) => structuredClone(folder));
  const previousQuickDraft = structuredClone(project.quickDraft || blankQuickDraft());
  const previousBackupReminderShownAt = String(project.backupReminderShownAt || "");
  const previousSelectedId = selectedChatFileId;
  const existing = existingDocumentId
    ? chatFiles.find((file) => file.id === existingDocumentId && file.projectId === projectId && file.type === "text")
    : null;
  const previousFile = existing ? structuredClone(existing) : null;
  const now = new Date().toISOString();
  const folder = typeof ensureFolder === "function" ? ensureFolder(tr("documents"), null) : null;
  const file: DocumentFile = existing || {
    id: crypto.randomUUID(),
    projectId,
    type: "text",
    name: typeof nextAvailableProjectFileName === "function" ? nextAvailableProjectFileName(title, projectId) : title,
    folderId: folder?.id || "",
    source: "Quick Draft",
    durable: true,
    label: "draft",
    createdAt: now,
  };
  file.name = (existing ? title : file.name) || title;
  file.body = body;
  file.folderId = folder?.id || file.folderId || "";
  file.updatedAt = now;
  if (!existing) chatFiles.unshift(file);
  else markDeskDirty("chatFiles", String(file.id));
  const shouldRemindBackup =
    !previousBackupReminderShownAt &&
    !chatFiles.some(
      (item) => item.projectId === projectId && item.id !== file.id && item.durable && item.type === "text",
    );
  if (shouldRemindBackup) project.backupReminderShownAt = now;
  project.quickDraft = normalizeQuickDraftRecord({
    ...(typeof project.quickDraft === "object" && project.quickDraft ? project.quickDraft : {}),
    workspace: {
      ...normalizeQuickDraftRecord(project.quickDraft).workspace,
      projectDocId: String(file.id),
      savedStatus: "saved",
      updatedAt: now,
    },
  });

  let saved = false;
  try {
    saved =
      typeof window.AISystem6DeskState?.saveDeskState === "function"
        ? await window.AISystem6DeskState.saveDeskState()
        : true;
  } catch {
    saved = false;
  }
  if (saved) {
    assignSelectedChatFileId(String(file.id));
    if (typeof renderDocuments === "function") renderDocuments();
    if (typeof renderProjectDisks === "function") renderProjectDisks();
    if (shouldRemindBackup && typeof pushSystemNotification === "function") {
      pushSystemNotification(tr("first_work_backup_reminder"), {
        messageKey: "first_work_backup_reminder",
        state: "saved",
        actionId: "export-project-backup",
        actionLabelKey: "export_project_backup",
      });
    }
    return { ok: true, documentId: String(file.id), repairNeeded: false };
  }

  chatFolders.splice(
    0,
    chatFolders.length,
    ...chatFolders.filter((folder) => folder.projectId !== projectId),
    ...previousFolders.map((folder) => structuredClone(folder)),
  );
  if (previousFile) {
    const target = chatFiles.find((item) => item.id === previousFile.id);
    if (target) Object.assign(target, structuredClone(previousFile));
    else chatFiles.unshift(structuredClone(previousFile));
  } else {
    const index = chatFiles.findIndex((item) => item.id === file.id);
    if (index >= 0) chatFiles.splice(index, 1);
  }
  project.quickDraft = previousQuickDraft;
  project.backupReminderShownAt = previousBackupReminderShownAt;
  assignSelectedChatFileId(previousSelectedId);

  let rollbackSaved = false;
  try {
    rollbackSaved =
      typeof window.AISystem6DeskState?.saveDeskState === "function"
        ? await window.AISystem6DeskState.saveDeskState()
        : true;
  } catch {
    rollbackSaved = false;
  }
  if (!rollbackSaved && typeof pushSystemNotification === "function") {
    pushSystemNotification(tr("quick_draft_repair_needed"), {
      messageKey: "quick_draft_repair_needed",
      state: "failed",
      windowName: "quickDraft",
    });
  }
  return { ok: false, documentId: "", repairNeeded: !rollbackSaved };
}

async function saveQuickDraftAsProjectDocumentFor(projectId: string) {
  const slot = window.projectQuickDraft(projectId, { create: false });
  if (!slot) {
    if (projectId === activeProjectId) window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  const markdown = quickDraftDocumentMarkdown(slot.record);
  if (!markdown) {
    if (projectId === activeProjectId) {
      window.setQuickDraftStatus(tr("quick_draft_empty_body"));
      window.refs.draft?.focus();
    }
    return false;
  }
  const title = String(
    (projectId === activeProjectId ? window.refs.titleInput?.value : "") || window.titleFromBody(markdown) || tr("quick_draft_title"),
  ).trim();
  const result = await commitQuickDraftProjectDocument({
    projectId,
    title,
    body: markdown,
    existingDocumentId: slot.record.workspace.projectDocId,
  });
  // The draft has a document now, so every darkroom read and write goes to that
  // document's record. What the darkroom kept while there was none (a version
  // taken before Develop, the stack, the negative) moves there at once: left in
  // the pending bucket it went out of sight, and the next darkroom write made
  // the record look in use, so the next drain threw the bucket away.
  if (
    result.ok &&
    window.projectQuickDraft(projectId, { create: false })?.record?.workspace?.pendingDarkroom &&
    typeof window.ensureDarkroomReady === "function"
  ) {
    await window.ensureDarkroomReady(projectId);
  }
  if (projectId === activeProjectId) {
    window.setQuickDraftStatus(
      tr(
        result.repairNeeded
          ? "quick_draft_repair_needed"
          : result.ok
            ? "quick_draft_project_doc_saved"
            : "quick_draft_save_failed",
      ),
    );
  }
  return result.ok;
}

async function saveQuickDraftAsProjectDocument() {
  return activeProjectId ? saveQuickDraftAsProjectDocumentFor(activeProjectId) : false;
}

// A New draft keeps the user's format/scenario preferences but gets a fresh
// identity: no projectDocId, no versions, no composite, no protects.

function freshQuickDraftWorkspaceAfterNew(previousRecord?: QuickDraftRecord | null) {
  const blank = blankQuickDraftWorkspace();
  const previousWorkspace = normalizeQuickDraftRecord(previousRecord).workspace;
  return {
    ...blank,
    intake: {
      ...blank.intake,
      setup: {
        ...blank.intake.setup,
        scenario: previousWorkspace.intake.setup.scenario,
        targetDuration: previousWorkspace.intake.setup.targetDuration,
      },
    },
  };
}

async function transferQuickDraftToTeachText() {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  // A handoff that the other application refuses is not a quiet no-op: the
  // button looked dead in the profile where the Review Desk window does not
  // exist at all, and an empty body left TeachText's command saying nothing
  // while the Review Desk's said the body was empty. Every exit answers now.
  if (!quickDraftDocumentMarkdown(slot.record)) {
    window.setQuickDraftStatus(tr("quick_draft_empty_body"));
    window.refs.draft?.focus();
    return false;
  }
  if (!(await saveQuickDraftAsProjectDocument())) return false;
  const documentId = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record.workspace
    .projectDocId;
  const file = documentId
    ? chatFiles.find((item) => item.id === documentId && item.type === "text" && item.projectId === activeProjectId)
    : null;
  const dispatch = window.AISystem6ApplicationRegistry?.dispatchApplicationIntent;
  if (file && typeof dispatch === "function") {
    const result = await dispatch("teachText", { intent: "open", items: [file], sourceAppId: "quickDraft" });
    if (!result?.ok) {
      window.setQuickDraftStatus(tr("quick_draft_teachtext_failed"));
      return false;
    }
    window.setQuickDraftStatus(tr("quick_draft_teachtext_done"));
    return true;
  }
  if (!documentId || !window.AISystem6TeachText?.openDocument?.(documentId)) {
    window.setQuickDraftStatus(tr("quick_draft_teachtext_failed"));
    return false;
  }
  window.setQuickDraftStatus(tr("quick_draft_teachtext_done"));
  return true;
}

async function sendQuickDraftToReviewDesk() {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  if (!quickDraftDocumentMarkdown(slot.record)) {
    window.setQuickDraftStatus(tr("quick_draft_empty_body"));
    window.refs.draft?.focus();
    return false;
  }
  if (!(await saveQuickDraftAsProjectDocument())) return false;
  const documentId = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record.workspace
    .projectDocId;
  const file = documentId
    ? chatFiles.find((item) => item.id === documentId && item.type === "text" && item.projectId === activeProjectId)
    : null;
  const dispatch = window.AISystem6ApplicationRegistry?.dispatchApplicationIntent;
  if (file && typeof dispatch === "function") {
    const result = await dispatch("reviewDesk", {
      intent: "open",
      items: [file],
      sourceAppId: "quickDraft",
      options: { mode: "facts" },
    });
    if (!result?.ok) {
      window.setQuickDraftStatus(tr("quick_draft_review_failed"));
      return false;
    }
    window.setQuickDraftStatus(tr("quick_draft_review_done"));
    return true;
  }
  if (!documentId || !(await window.AISystem6ReviewDesk?.openDocument?.({ documentId, mode: "facts" }))) {
    window.setQuickDraftStatus(tr("quick_draft_review_failed"));
    return false;
  }
  window.setQuickDraftStatus(tr("quick_draft_review_done"));
  return true;
}

async function switchToMultiFinder() {
  const committed = await window.AISystem6DraftDesk.commitQuickDraft({});
  if (!committed.ok) return false;
  const switched = await setFinderEnvironment("multifinder", { persistStartup: true, announce: false });
  if (!switched) return false;
  ensureRunningApp("quickDraft", "quickDraft");
  window.setQuickDraftStatus(tr("quick_draft_multifinder_done"));
  return true;
}

// Standard Save: flush the textarea into the workspace, durable-commit, and
// resolve with a boolean. Receipts (saving → saved / modified) are owned by
// the commit machinery so a failed persist can never leave a Saved receipt.
async function saveQuickDraftNow() {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false });
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  const committed = await window.AISystem6DraftDesk.commitQuickDraft({});
  if (!committed.ok) {
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  return true;
}

// Standard New contract:
//   A) empty desk → blank draft, no confirm;
//   B) body + durable Project Document → flush, update the document, blank;
//   C) body without a Project Document → explicit "Save & New" (default),
//      save creates a reopenable document, then blank.
// A failed save aborts New and leaves the old draft untouched.
async function newQuickDraftDocument() {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false });
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  const projectId = slot.project.id;
  const record = normalizeQuickDraftRecord(slot.record);
  const hasBody = Boolean(String(window.refs.draft?.value || record.workspace.body || "").trim());
  const openBlank = async () => {
    const fresh = await window.commitQuickDraftForProject(projectId, {
      workspace: freshQuickDraftWorkspaceAfterNew(record),
    });
    if (!fresh.ok) {
      window.setQuickDraftStatus(tr("quick_draft_save_failed"));
      return false;
    }
    window.AISystem6DraftDesk.renderQuickDraft(
      fresh.record || window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record,
    );
    window.focusQuickDraftPaper();
    window.setQuickDraftStatus(tr("quick_draft_ready"));
    return true;
  };

  // Case A: nothing to preserve.
  if (!hasBody) return openBlank();

  // Case C: the draft was never saved as a Project document, so New must ask
  // to save it first; a bare "start a new draft?" would lose the old draft.
  if (!record.workspace.projectDocId) {
    if (typeof showSystemModal === "function") {
      const choice = await showSystemModal(tr("quick_draft_new_save_confirm"), "confirm", {
        confirmKey: "quick_draft_new_save_button",
        defaultAction: "yes",
      });
      if (choice !== "yes") return false;
    }
    const saved = await saveQuickDraftAsProjectDocumentFor(projectId);
    if (!saved) {
      window.setQuickDraftStatus(tr("quick_draft_save_failed"));
      return false;
    }
    return openBlank();
  }

  // Case B: durable document exists — flush the working draft, update the
  // document, then open a fresh blank workspace.
  const flushed = await window.commitQuickDraftForProject(projectId, {}, { captureForm: true });
  if (!flushed.ok) {
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  const markdown = quickDraftDocumentMarkdown(flushed.record);
  const title = String(window.refs.titleInput?.value || window.titleFromBody(markdown) || tr("quick_draft_title")).trim();
  const updated = await commitQuickDraftProjectDocument({
    projectId,
    title,
    body: markdown,
    existingDocumentId: record.workspace.projectDocId,
  });
  if (!updated.ok) {
    window.setQuickDraftStatus(tr(updated.repairNeeded ? "quick_draft_repair_needed" : "quick_draft_save_failed"));
    return false;
  }
  return openBlank();
}

// Standard Close: the window layer flushes any pending or Modified workspace
// before hiding; this is the public entry so the command router never touches
// Draft Desk internals.
async function closeQuickDraftWindow() {
  if (typeof window.AISystem6WindowManager?.closeWindow !== "function") return false;
  await window.AISystem6WindowManager.closeWindow("quickDraft");
  return true;
}

// Entering 文字亮室 as a destination lands on the draft as it reads; the
// negative is one tab away. The display-mode switch opens this window too, so
// the opening view is chosen here, at the door. Choosing it inside
// openLightroomWindow would make the two call each other — they did, once, and
// the renderer stopped answering.
async function enterLightroom() {
  // The durable half loads here, at the door, because only ONE of the two
  // branches below reaches ensureDarkroomReady(). Putting the loader only
  // there left the desk-icon route — the cold-start route a first-time visitor
  // takes — opening the darkroom with its store never loaded, which is the
  // whole defect: it answers every read from a blank record and writes
  // nothing, silently. Found by opening it in a browser on a cold desk; the
  // contract could not see it, because it tested the wiring and not the path.
  if (typeof window.AISystem6LazyLoader?.ensureDarkroomModule === "function")
    await window.AISystem6LazyLoader.ensureDarkroomModule();
  if (currentQuickDraftDisplayMode() === "body") setQuickDraftDisplayMode("read");
  else await window.openLightroomWindow();
}

const QUICK_DRAFT_COMMAND_NAMES = [
  "quick-draft-open-writing-studio",
  "quick-draft-import-chat",
  "quick-draft-walk-return",
  "quick-draft-vent-on",
  "quick-draft-vent-off",
  "quick-draft-vent-summary",
  "quick-draft-compose",
  "quick-draft-apply",
  "quick-draft-develop",
  "quick-draft-view-body",
  "quick-draft-view-grain",
  "quick-draft-view-read",
  "quick-draft-view-listen",
  "quick-draft-toggle-materials",
  "quick-draft-toggle-adjustments",
  "quick-draft-toggle-sideask",
  "quick-draft-talk-points",
  "quick-draft-mingming",
  "quick-draft-luoluo",
  "quick-draft-hkrr",
  "quick-draft-praise",
  "quick-draft-save-project",
  "quick-draft-copy-markdown",
  "quick-draft-send-teachtext",
  "quick-draft-send-review",
];

function quickDraftCommandAvailable(action: string) {
  if (action === "open-quick-draft") return true;
  const activeWindow = document.querySelector(".window.is-active") as HTMLElement | null;
  const frontWindow = activeWindow?.dataset.window || "";
  // 文字亮室 is the second front window for the commands the two applications
  // share -- the three views, 试看 and 冲洗. Asking only for quickDraft is what
  // greyed the darkroom's whole menu bar the moment it came forward.
  const inDarkroom = frontWindow === "lightroom";
  if (!["quickDraft", "lightroom"].includes(frontWindow)) return false;
  const quickDraft = window.AISystem6QuickDraft;
  if (!quickDraft) return false;
  if (inDarkroom) {
    // In the darkroom only the shared commands exist; everything else on this
    // list belongs to the desk that writes. The views read the darkroom's
    // subject, so a developed document's text counts as a body here.
    if (["quick-draft-view-grain", "quick-draft-view-read", "quick-draft-view-listen"].includes(action)) {
      return Boolean(String(window.AISystem6DraftDesk.lightroomBodyText() || "").trim());
    }
    if (action === "quick-draft-view-body") return true;
    if (action === "quick-draft-apply") return !!quickDraft.canPreviewAdjustments?.();
    // Develop writes the document, so a subject this application does not own
    // never offers it, however ready the composite is.
    // Develop writes the proof back. With no proof it would write the body onto
    // itself and leave a version saying nothing happened, so the row waits for
    // 试看 rather than offering a move with no effect.
    if (action === "quick-draft-develop") return !!quickDraft.canDevelop?.();
    return false;
  }
  if (action === "quick-draft-walk-return") return true;
  if (action === "quick-draft-vent-on") return !quickDraft.isVentIntakeActive?.();
  if (action === "quick-draft-vent-off") return !!quickDraft.isVentIntakeActive?.();
  if (action === "quick-draft-vent-summary")
    return !!quickDraft.modelAvailable?.() && !!quickDraft.hasOrganizableMaterial?.();
  if (action === "quick-draft-compose") return !!quickDraft.modelAvailable?.() && !!quickDraft.hasInput?.();
  if (action === "quick-draft-apply") return !!quickDraft.canPreviewAdjustments?.();
  if (action === "quick-draft-develop") return !!quickDraft.hasBody?.() && !!quickDraft.canDevelop?.();
  if (["quick-draft-view-grain", "quick-draft-view-read", "quick-draft-view-listen"].includes(action))
    return !!quickDraft.hasBody?.();
  if (action === "quick-draft-view-body") return true;
  if (["quick-draft-toggle-materials", "quick-draft-toggle-adjustments"].includes(action))
    return !!quickDraft.hasBody?.();
  if (action === "quick-draft-toggle-sideask") return !(typeof isMultiFinderMode === "function" && isMultiFinderMode());
  if (action === "quick-draft-talk-points") return !!quickDraft.modelAvailable?.() && !!quickDraft.hasInput?.();
  if (["quick-draft-mingming", "quick-draft-luoluo", "quick-draft-hkrr", "quick-draft-praise"].includes(action)) {
    return !!quickDraft.modelAvailable?.() && !!quickDraft.hasBody?.();
  }
  if (
    [
      "quick-draft-save-project",
      "quick-draft-copy-markdown",
      "quick-draft-send-teachtext",
      "quick-draft-send-review",
    ].includes(action)
  ) {
    return !!quickDraft.hasBody?.();
  }
  return true;
}

function runQuickDraftRuntimeCommand(action: string) {
  if (action === "open-quick-draft") return window.AISystem6QuickDraft?.open();
  if (action === "quick-draft-open-writing-studio") {
    return (async () => {
      const saved = await (
        window.AISystem6QuickDraftRuntime as { flushPendingQuickDraftCommit?(): Promise<boolean> } | undefined
      )?.flushPendingQuickDraftCommit?.();
      if (saved === false) {
        window.AISystem6QuickDraftRuntime?.setQuickDraftStatus?.(tr("quick_draft_save_failed"));
        return false;
      }
      await openWritingStudio();
      return true;
    })();
  }
  if (action === "quick-draft-import-chat") return window.AISystem6QuickDraft?.importChatScreenshots?.();
  if (action === "quick-draft-walk-return") return window.AISystem6QuickDraft?.returnFromWalk?.();
  if (action === "quick-draft-toggle-sideask") return toggleQuickDraftSideAsk();

  const command = action.slice("quick-draft-".length);
  const quickDraft = window.AISystem6QuickDraft;
  if (!quickDraft) return;
  if (command === "vent-on") return quickDraft.setVentMode?.(true);
  if (command === "vent-off") return quickDraft.setVentMode?.(false);
  if (command === "vent-summary") return quickDraft.collectVentOutline?.();
  if (command === "compose") return quickDraft.startWritingNow?.();
  if (command === "apply") return quickDraft.applyAdjustments?.();
  if (command === "develop") return quickDraft.develop?.();
  if (command === "view-body") return quickDraft.setDisplayMode?.("body");
  if (command === "view-grain") return quickDraft.setDisplayMode?.("grain");
  if (command === "view-read") return quickDraft.setDisplayMode?.("read");
  if (command === "view-listen") return quickDraft.setDisplayMode?.("listen");
  if (command === "toggle-materials") return quickDraft.togglePanel?.("shelf");
  if (command === "toggle-adjustments") return quickDraft.togglePanel?.("inspector");
  if (command === "save-project") return quickDraft.saveQuickDraftAsProjectDocument?.();
  if (command === "copy-markdown") return quickDraft.copyMarkdown?.();
  if (command === "send-teachtext") return quickDraft.transferQuickDraftToTeachText?.();
  if (command === "send-review") return quickDraft.sendQuickDraftToReviewDesk?.();
  return quickDraft.runClioTalkAction?.(command === "talk-points" ? "organize" : command);
}

// ---- 文字亮室 commands ---------------------------------------------------
// The darkroom's own verbs. They are listed and answered here, beside Quick
// Draft's, because the two applications share one bundle -- but they are a
// separate list with a separate availability rule, so neither can silently
// decide the other is unavailable again.
const LIGHTROOM_COMMAND_NAMES = [
  "lightroom-develop-document",
  "lightroom-save-version",
  "lightroom-restore-version",
  "lightroom-zoom-grain",
  "lightroom-zoom-histogram",
  "lightroom-zoom-fatbits",
  "lightroom-toggle-inspector",
  "lightroom-layer-toggle",
  "lightroom-layer-strength",
  "lightroom-layer-move",
  "lightroom-layer-scope",
  "lightroom-layer-scope-all",
  "lightroom-protect-selection",
  "lightroom-eli5-toggle",
  "lightroom-eli5-baseline",
  "lightroom-eli5-review",
  "lightroom-eli5-rewrite",
  "lightroom-discard-composite",
  "lightroom-page-setup",
  "lightroom-print",
  "lightroom-undo-develop",
  "lightroom-reshoot",
  "lightroom-name-version",
  "lightroom-preset-apply",
  "lightroom-preset-save",
  "lightroom-copy-settings",
  "lightroom-toggle-bypass",
  "lightroom-layer-solo",
  "lightroom-compare-toggle",
  "lightroom-compare-mode",
  "lightroom-compare-source",
  "lightroom-listen-toggle",
  "lightroom-listen-stop",
  "lightroom-listen-back",
  "lightroom-listen-forward",
  "lightroom-listen-lost",
  "lightroom-listen-partner",
  "lightroom-listen-rehearse",
  "lightroom-listen-voice",
];

function lightroomCommandAvailable(action: string) {
  const activeWindow = document.querySelector(".window.is-active") as HTMLElement | null;
  if (activeWindow?.dataset.window !== "lightroom") return false;
  const quickDraft = window.AISystem6QuickDraft;
  if (!quickDraft) return false;
  // Opening a document is opening an application's document: always allowed.
  if (action === "lightroom-develop-document") return true;
  // The window's commands read the darkroom's subject — the draft usually,
  // the developed document when one is open.
  const hasBody = Boolean(String(window.AISystem6DraftDesk.lightroomBodyText() || "").trim());
  // Two different questions. Whether the DOCUMENT may be written back is the
  // write decision's (develop, restore, undo develop). Whether the subject is
  // another document altogether decides the rows that write the Quick Draft's
  // own draft (the listening rewrites, the explanation lens). Everything that
  // only touches the darkroom's own record -- the stack, the locks, a kept
  // version, a preset -- needs nothing but a text to read.
  const locked = !!quickDraft.isReadOnlySubject?.();
  const foreign = !!quickDraft.isForeignSubject?.();
  const view = String(quickDraft.displayMode?.() || "");
  const own = hasBody && !foreign;
  if (action.startsWith("lightroom-zoom-")) return hasBody && view === "grain";
  // Shares the toggle's own predicate (draft-desk.js) rather than hasBody, so
  // the row cannot say "available" while the toggle it fires says otherwise.
  if (action === "lightroom-toggle-inspector") return window.quickDraftPanelActionable("inspector");
  if (action === "lightroom-restore-version") return !locked && !!quickDraft.hasVersions?.();
  if (action === "lightroom-save-version") return hasBody;
  if (action === "lightroom-discard-composite") return hasBody && !!quickDraft.hasComposite?.();
  // Page Setup and Print belong to the reading view: the composite is the one
  // paper this application can put on a page. Reading needs no write access,
  // so a read-only subject prints too.
  if (["lightroom-page-setup", "lightroom-print"].includes(action)) {
    return hasBody && view === "read";
  }
  if (action === "lightroom-undo-develop") {
    return !locked && hasBody && Boolean(lastLightroomDevelopVersion());
  }
  if (action === "lightroom-reshoot") return hasBody && !!quickDraft.hasNegative?.();
  if (action === "lightroom-name-version") return !!quickDraft.hasVersions?.();
  if (action === "lightroom-preset-save") return hasBody && !!quickDraft.hasEnabledLayers?.();
  if (["lightroom-preset-apply", "lightroom-copy-settings", "lightroom-toggle-bypass"].includes(action)) return hasBody;
  if (action.startsWith("lightroom-compare-")) return hasBody;
  if (["lightroom-layer-scope", "lightroom-protect-selection"].includes(action)) {
    return hasBody && !!quickDraft.hasDraftSelection?.();
  }
  if (action.startsWith("lightroom-layer-")) return hasBody;
  if (["lightroom-eli5-review", "lightroom-eli5-rewrite"].includes(action)) {
    return own && !!quickDraft.modelAvailable?.();
  }
  if (action.startsWith("lightroom-eli5-")) return own;
  if (action.startsWith("lightroom-listen-")) {
    if (view !== "listen") return false;
    if (action === "lightroom-listen-rehearse") return !foreign;
    return true;
  }
  return hasBody;
}

function runLightroomRuntimeCommand(action: string, context: LightroomRuntimeCommandContext = {}) {
  const args = Array.isArray(context.lightroomArgs) ? context.lightroomArgs.map((arg) => String(arg || "")) : [];
  const quickDraft = window.AISystem6QuickDraft;
  if (!quickDraft) return false;
  if (action === "lightroom-develop-document") return quickDraft.developDocument?.(args[0] || "");
  if (action === "lightroom-save-version") return saveLightroomVersion();
  if (action === "lightroom-restore-version") return restoreQuickDraftVersion(args[1] || "", args[0] || "version");
  if (action.startsWith("lightroom-zoom-"))
    return setQuickDraftGrainZoom(action.slice("lightroom-zoom-".length), { toggle: false });
  if (action === "lightroom-toggle-inspector") return window.toggleQuickDraftPanel("inspector");
  if (action === "lightroom-layer-toggle") {
    const kind = args[0] || "";
    const enabled = adjustmentLayerState(kind)?.enabled === true;
    return updateAdjustmentLayer(kind, { enabled: !enabled });
  }
  if (action === "lightroom-layer-strength")
    return updateAdjustmentLayer(args[0] || "", { strength: Number(args[1]) || 50 });
  if (action === "lightroom-layer-move") return moveAdjustmentLayer(args[0] || "", Number(args[1]) || -1);
  if (action === "lightroom-layer-scope") return scopeSelectionToLayer(args[0] || "");
  if (action === "lightroom-layer-scope-all") return updateAdjustmentLayer(args[0] || "", { mask: "" });
  if (action === "lightroom-protect-selection") return protectSelectionFromTextarea();
  if (action === "lightroom-eli5-toggle") {
    const lens = getActiveProject()?.explanationLens;
    return window.updateQuickDraftEli5Lens({ enabled: lens?.enabled !== true });
  }
  if (action === "lightroom-eli5-baseline")
    return window.updateQuickDraftEli5Lens({ baselineKnowledge: args[0] || "secondary-school" });
  if (action === "lightroom-eli5-review") return window.AISystem6QuickDraftAI?.requestEli5Review?.();
  if (action === "lightroom-eli5-rewrite") return window.AISystem6QuickDraftAI?.requestEli5Rewrite?.();
  if (action === "lightroom-discard-composite") return discardLightroomComposite();
  if (action === "lightroom-page-setup") return window.openPageSetup?.();
  if (action === "lightroom-print") return printLightroomComposite();
  if (action === "lightroom-undo-develop") return undoLightroomDevelop();
  if (action === "lightroom-reshoot") return window.lightroomReshoot();
  if (action === "lightroom-name-version")
    return window.lightroomNameVersion(args.join(":") || window.AISystem6DraftDesk.darkroomOf().versions?.at(-1)?.id || "");
  if (action === "lightroom-preset-apply") return window.lightroomApplyPreset(args.join(":"));
  if (action === "lightroom-preset-save") return window.lightroomSavePreset();
  if (action === "lightroom-copy-settings") return window.lightroomCopySettingsTo(args.join(":"));
  if (action === "lightroom-toggle-bypass")
    return window.lightroomSetBypass(window.AISystem6DraftDesk.darkroomOf().settings?.disabled === true);
  if (action === "lightroom-layer-solo") return window.lightroomSetSolo(args[0] || "");
  if (action === "lightroom-compare-toggle") return window.lightroomSetCompare({ on: !window.lightroomCompare.on });
  if (action === "lightroom-compare-mode")
    return window.lightroomSetCompare({ on: true, mode: args[0] === "split" ? "split" : "side" });
  if (action === "lightroom-compare-source") return window.lightroomSetCompare({ on: true, sourceId: args.join(":") });
  if (action === "lightroom-listen-toggle") return window.AISystem6QuickDraftListen?.toggle?.();
  if (action === "lightroom-listen-stop") return window.AISystem6QuickDraftListen?.stopPlayback?.();
  if (action === "lightroom-listen-back") return window.AISystem6QuickDraftListen?.stepBack?.();
  if (action === "lightroom-listen-forward") return window.AISystem6QuickDraftListen?.stepForward?.();
  if (action === "lightroom-listen-lost") return window.AISystem6QuickDraftListen?.markLost?.();
  if (action === "lightroom-listen-partner") return window.AISystem6QuickDraftListen?.togglePartner?.();
  if (action === "lightroom-listen-rehearse") return window.AISystem6QuickDraftListen?.startQuickDraftRehearse?.();
  if (action === "lightroom-listen-voice")
    return window.AISystem6QuickDraftListen?.setQuickDraftListenVoice?.(args[0] || "");
  return false;
}

// 文字亮室 answers the develop intent for any text document, so Writing Studio
// can hand a manuscript to the darkroom the same way Quick Draft hands one to
// TeachText: through the registry, not through a private call.
async function developActiveDocumentInLightroom() {
  const id = typeof activeTextFileId === "string" ? activeTextFileId : "";
  const file =
    id && typeof chatFiles !== "undefined" ? chatFiles.find((item) => item.id === id && item.type === "text") : null;
  if (!file || !String(file.body || "").trim()) {
    setStatus(tr("lightroom_no_document"));
    return false;
  }
  const dispatch = window.AISystem6ApplicationRegistry?.dispatchApplicationIntent;
  if (typeof dispatch !== "function") return false;
  // Whichever route stop handed it over -- Outline and Section Drafts can too,
  // and they are views onto this same document. Saying "teachText" regardless
  // would tell the darkroom something that is not true.
  const sourceAppId = (typeof currentWritingRouteStop === "function" && currentWritingRouteStop()) || "teachText";
  const result = await dispatch("lightroom", { intent: "develop", items: [file], sourceAppId });
  return Boolean(result?.ok);
}
export function installQuickDraftHandoffModule(): void {
  // Every name the classic file put on window goes back on window (P3 step 10):
  // other desk scripts, adapters and the shell call them by name.
  Object.assign(window, {
    closeQuickDraftWindow,
    commitQuickDraftProjectDocument,
    developActiveDocumentInLightroom,
    enterLightroom,
    newQuickDraftDocument,
    saveQuickDraftAsProjectDocumentFor,
    saveQuickDraftNow,
    sendQuickDraftToReviewDesk,
    switchToMultiFinder,
    transferQuickDraftToTeachText,
  });
  // Restore the classic globals: every top-level function in the old file was
  // a window property, and the still-classic siblings call some of them by name.
  Object.assign(window, {
    freshQuickDraftWorkspaceAfterNew,
    lightroomCommandAvailable,
    quickDraftCommandAvailable,
    runLightroomRuntimeCommand,
    runQuickDraftRuntimeCommand,
    saveQuickDraftAsProjectDocument,
  });
  window.bind();

  if (typeof registerWorkingSessionAdapter === "function") {
    registerWorkingSessionAdapter({
      id: "quickDraft",
      capture: () => window.AISystem6DraftDesk.captureWorkingSession(),
      restore: (state) => window.AISystem6DraftDesk.restoreWorkingSession(state),
    });
  }

  window.AISystem6QuickDraftLoaded = true;

  window.AISystem6QuickDraft = Object.freeze({
    developDocument: window.developDocument,
    open: (options?: QuickDraftOpenOptions) => window.AISystem6DraftDesk.open(options),
    openLightroom: enterLightroom,
    render: window.AISystem6DraftDesk.renderQuickDraft,
    request: requestQuickDraft,
    askClioTalk,
    captureVentText,
    setVentMode,
    clearVentLog,
    ventEntryCount,
    isVentIntakeActive,
    importChatScreenshots,
    returnFromWalk,
    togglePreview: toggleQuickDraftPreview,
    toggleComposite: toggleQuickDraftComposite,
    previewMode: currentQuickDraftDisplayMode,
    displayMode: currentQuickDraftDisplayMode,
    setDisplayMode: setQuickDraftDisplayMode,
    panelVisible: window.quickDraftPanelVisible,
    togglePanel: window.toggleQuickDraftPanel,
    // What 文字亮室 needs to answer for its own menu bar.
    isReadOnlySubject: window.lightroomIsReadOnly,
    isForeignSubject: window.lightroomForeignSubject,
    writeDecision: window.AISystem6DraftDesk.lightroomWriteDecision,
    noteLightroomClosed,
    hasDraftSelection: window.hasQuickDraftSelection,
    hasVersions: () => window.lightroomMenuRows("versions").length > 0,
    hasComposite: () =>
      Boolean(
        window.AISystem6DraftDesk.darkroomOf(
          window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record,
        ).composite,
      ),
    hasNegative: () =>
      Boolean(
        window.AISystem6DraftDesk.darkroomOf(
          window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record,
        ).negativeUpdatedAt,
      ),
    hasEnabledLayers: () =>
      enabledAdjustmentLayers(window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record).length > 0,
    lightroomMenuRows: window.lightroomMenuRows,
    syncMenuState: window.syncLightroomMenuState,
    hasInput: () => window.quickDraftInteractionState().hasInput,
    hasOrganizableMaterial: () => window.quickDraftInteractionState().hasOrganizableMaterial,
    paperSurface: () => window.quickDraftPhase(),
    protectSelection: protectSelectionFromTextarea,
    // The menu rows and the footer keys fire these two and ask the same state, so
    // the content track cannot make ⌘Y and ⌘D mean something the keys do not.
    applyAdjustments: window.AISystem6LightroomDevelop.preview,
    develop: window.AISystem6LightroomDevelop.develop,
    hasBody: () =>
      Boolean(
        String(
          window.refs.draft?.value ||
            window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record?.workspace?.body ||
            "",
        ).trim(),
      ),
    // The subject-aware body: the developed document's text when one is open,
    // the draft's otherwise. Menu conditions for 文字亮室 read this one.
    hasSubjectBody: () => Boolean(String(window.AISystem6DraftDesk.lightroomBodyText() || "").trim()),
    modelAvailable: window.quickDraftModelAvailable,
    // 试看 answers for the darkroom's subject: a developed document previews
    // from its own text and its own layer stack, and needs no write access —
    // the composite lands in the darkroom record, which is this application's.
    canPreviewAdjustments: () =>
      window.lightroomActionState(window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record).preview
        .available,
    canDevelop: () =>
      window.lightroomActionState(window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record).develop
        .available,
    copyMarkdown: copyQuickDraftMarkdown,
    shareMarkdown: shareQuickDraftMarkdown,
    save: saveQuickDraftNow,
    newDocument: newQuickDraftDocument,
    close: closeQuickDraftWindow,
    share: shareQuickDraftMarkdown,
    collectVentOutline,
    adoptFirstImpression,
    startWritingNow,
    runClioTalkAction,
    sendToTeachText: transferQuickDraftToTeachText,
    transferQuickDraftToTeachText,
    sendQuickDraftToReviewDesk,
    saveQuickDraftAsProjectDocument,
    getContextSnapshot: () =>
      quickDraftContextSnapshot(window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record || {}),
  });

  window.AISystem6Runtime?.registerLazyCommand?.("develop-in-lightroom", {
    ensure: () => window.AISystem6QuickDraft?.ensure?.() || Promise.resolve(),
  });

  window.AISystem6Runtime?.registerApplication({
    id: "quickDraft",
    windowName: "quickDraft",
    mount: () => window.AISystem6QuickDraft?.open(),
    restore: () => window.AISystem6QuickDraft?.render?.(),
    commands: Object.fromEntries([
      ...["open-quick-draft", "develop-in-lightroom", ...QUICK_DRAFT_COMMAND_NAMES].map((action) => [
        action,
        {
          handler: () =>
            action === "develop-in-lightroom"
              ? developActiveDocumentInLightroom()
              : runQuickDraftRuntimeCommand(action),
          isAvailable: () => (action === "develop-in-lightroom" ? true : quickDraftCommandAvailable(action)),
        },
      ]),
      ...LIGHTROOM_COMMAND_NAMES.map((action) => [
        action,
        {
          handler: (context: LightroomRuntimeCommandContext = {}) => runLightroomRuntimeCommand(action, context),
          isAvailable: () => lightroomCommandAvailable(action),
        },
      ]),
    ]),
  });

  window.AISystem6QuickDraftHandoff = Object.freeze({
    commitQuickDraftProjectDocument,
    saveQuickDraftAsProjectDocument,
    sendQuickDraftToReviewDesk,
    switchToMultiFinder,
    transferQuickDraftToTeachText,
  });
}
