// @ts-check

// A local handle on the desk-state save (floppy budget).
import { isProjectMounted, teachTextWorkflowState } from "../../app.ts";
import { showSystemModal } from "./modal.ts";
import { assignActiveAppId, forgetWindowFromRunningApps, hiddenAppIds, isMultiFinderMode, renderMultiFinderMenu, runningApps, syncWorkspaceAppOwnership } from "./multi-finder.ts";
import { scheduleWritingSpineAvoidance, shouldPromptForTeachTextFileSave, teachTextUnsavedChangesMessage, updateMenuState } from "./window-manager.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { getActiveProject } from "../features/project-disk.ts";
import { saveTextDocument } from "../features/documents-chat.ts";
import { setStatus } from "./persistence-status.ts";
import { renderStaticFinderWindow } from "../windows/windows/finder/window.ts";
import { openReviewDesk } from "../windows/windows/review-desk/window.ts";
import { isTeachTextManuscriptRole, openDesktopTeachTextWindow, openTeachTextManuscriptWindow, refreshTeachTextDocumentState, setTeachTextStatus } from "../windows/windows/teachtext/window.ts";
import { tr } from "./config.ts";

export const saveWP = () => window.AISystem6DeskState.saveDeskState();
// Workspace profile policy.
//
// "writing" is the complete writing environment. "desktop" keeps the shared
// System 6 desk (including ClioTalk) while withholding writing-route surfaces.

export const workspaceProfileWriting = "writing";
export const workspaceProfileDesktop = "desktop";
export const workspaceCapabilityShared = "shared";
export const workspaceCapabilityStudio = "studio";

export let workspaceProfile = workspaceProfileWriting;
export let workspaceProfileWasRestored = false;

// A desk record normally stores the profile on screen. An external `?launch=`
// link is the one exception: it visits the desk for the app it names, so the
// profile it left is held here. `` means the desk is the writer's own choice.
export let workspaceProfileTransientFrom = "";

export function workspaceProfileForDeskState() {
  return workspaceProfileTransientFrom || workspaceProfile;
}

// The File Floppy is not on this list. A dropped file mounts it and its icon
// appears in every profile, so withholding the window made the desktop promise
// something it then refused to open.
export const studioWindowNames = new Set([
  "questionSheet",
  "outline",
  "sectionDrafts",
  "reviewDesk",
  "styleSheet",
  "claimCheck",
  "projectCd",
  "rebuildFlow",
]);

export const writingStudioOwnedWindowNames = new Set([
  "questionSheet",
  "outline",
  "sectionDrafts",
  "reviewDesk",
  "styleSheet",
  "claimCheck",
  "rebuildFlow",
  "imageManager",
]);

// The Picture Album (open-image-manager) is deliberately absent: Joyride, a
// desktop-profile game, files its photographs there, so the desktop must be
// able to open what it saved (Aaron, 2026-10-02).
export const studioActionNames = new Set([
  "open-question-sheet",
  "open-outline",
  "open-section-drafts",
  "open-review-desk",
  "open-review-comments",
  "open-review-compare",
  "open-style-sheet",
  "open-claim-check",
  "open-project-cd",
  "open-rebuild-flow",
  "export-teachtext-project-cd",
  "generate-marp-open-clio-stage",
  "print-to-slides",
  "ai-print-to-slides",
  "style-check-teachtext",
  "style-check-manuscript",
  "style-check-section",
  "run-claim-check",
  "run-claim-check-section",
]);

export const studioActionPrefixes = ["ai-", "rebuild-", "review-"];

/** One of the two workspace shapes; anything else normalizes to writing.
 */
export type WorkspaceProfile="writing"|"desktop";
export type WorkspaceCapability="shared"|"studio";
export type WorkspaceProfileOptions={ transient?: boolean; openDefault?: boolean; persist?: boolean; };

export function normalizeWorkspaceProfile(value: unknown) {
  return value === workspaceProfileDesktop ? workspaceProfileDesktop : workspaceProfileWriting;
}

export function workspaceCapabilityVisible(capability: string|undefined, profile: string = workspaceProfile) {
  return normalizeWorkspaceProfile(profile) !== workspaceProfileDesktop
    || capability !== workspaceCapabilityStudio;
}

export function workspaceCapabilityForWindow(name: string) {
  return studioWindowNames.has(String(name || ""))
    ? workspaceCapabilityStudio
    : workspaceCapabilityShared;
}

export function workspaceCapabilityForAction(action: string) {
  const name = String(action || "");
  return studioActionNames.has(name) || studioActionPrefixes.some((prefix) => name.startsWith(prefix))
    ? workspaceCapabilityStudio
    : workspaceCapabilityShared;
}

export function isWorkspaceWindowAllowed(name: string, profile: string = workspaceProfile) {
  return workspaceCapabilityVisible(workspaceCapabilityForWindow(name), profile);
}

export function isWorkspaceActionAllowed(action: string, profile: string = workspaceProfile) {
  return workspaceCapabilityVisible(workspaceCapabilityForAction(action), profile);
}

/**
 * The item a workspace-profile filter reads: an optional list of profiles it
 * belongs to and an optional capability tag. Callers keep their own item type.
 */
export type WorkspaceFilterItem={ workspaceProfiles?: unknown; workspaceCapability?: unknown; };

export function filterWorkspaceItems<T extends object>(items: T[] = [], profile: string = workspaceProfile): T[] {
  return items.filter((entry) => {
    const item: WorkspaceFilterItem = entry;
    if (Array.isArray(item.workspaceProfiles) && !item.workspaceProfiles.includes(profile)) return false;
    return workspaceCapabilityVisible(
      ((typeof item.workspaceCapability === "string" && item.workspaceCapability) || workspaceCapabilityShared),
      profile
    );
  });
}

export function syncWorkspaceProfileDom(root = document) {
  document.body.dataset.workspaceProfile = workspaceProfile;
  (root.querySelectorAll("[data-workspace-capability]") as NodeListOf<HTMLElement>).forEach((element) => {
    const visible = workspaceCapabilityVisible(element.dataset.workspaceCapability);
    element.classList.toggle("is-hidden", !visible);
    element.setAttribute("aria-hidden", visible ? "false" : "true");
  });
  const selector = (document.getElementById("workspace-profile") as HTMLSelectElement | null);
  if (selector) selector.value = workspaceProfile;
  const aboutKey = workspaceProfile === workspaceProfileDesktop ? "about_finder" : "about_menu";
  // The bold application menu's About row names the front application
  // (menus.js syncCurrentApplicationMenu); only the Apple menu's copy follows
  // the workspace profile.
  (document.querySelectorAll('[data-action="open-about"]:not(.menu-bar-current-app *), #about-title') as NodeListOf<HTMLElement>).forEach((element) => {
    element.dataset.i18n = aboutKey;
    element.textContent = tr(aboutKey);
  });
  const aboutBody = (document.querySelector(".about-pane [data-i18n='about_body'], .about-pane [data-i18n='about_finder_body']") as HTMLElement | null);
  if (aboutBody) {
    const bodyKey = workspaceProfile === workspaceProfileDesktop ? "about_finder_body" : "about_body";
    aboutBody.dataset.i18n = bodyKey;
    aboutBody.textContent = tr(bodyKey);
  }
  syncWorkspaceDesktopIcon();
  if (typeof scheduleWritingSpineAvoidance === "function") {
    scheduleWritingSpineAvoidance();
  }
}

export function syncWorkspaceDesktopIcon() {
  const button = document.getElementById("finder-writing-studio-toggle");
  const label = document.getElementById("finder-writing-studio-toggle-label");
  if (!button || !label) return;
  const finderSingleTask = typeof isMultiFinderMode !== "function" || !isMultiFinderMode();
  const studioOpen = workspaceProfile === workspaceProfileWriting;
  button.classList.toggle("is-hidden", !finderSingleTask);
  button.dataset.action = studioOpen ? "exit-writing-studio" : "open-writing-studio";
  label.textContent = studioOpen ? tr("quit_app", tr("writing_studio")) : tr("writing_studio");
}

export function hideWorkspaceDisallowedWindows() {
  // Managed windows only. A `.window` with no data-window was never opened by
  // the manager and belongs to whatever is showing it -- Theme Lab's specimens
  // are real windows so the era paints them, and a profile sweep that hid them
  // would empty the board. `""` is not an unknown app; it is not an app.
  (document.querySelectorAll(".window[data-window]") as NodeListOf<HTMLElement>).forEach((win) => {
    const name = win.dataset.window || "";
    if (isWorkspaceWindowAllowed(name)) return;
    win.classList.add("is-hidden");
    win.classList.remove("is-active", "is-app-hidden");
    delete win.dataset.appHiddenCollapsed;
    if (typeof forgetWindowFromRunningApps === "function") forgetWindowFromRunningApps(name);
  });
  if (!document.querySelector(".window.is-active:not(.is-hidden):not(.is-app-hidden)")) {
    assignActiveAppId( "finder");
  }
}

export function refreshWorkspaceProfileSurfaces() {
  ["finder", "helpFolder", "applications", "disk", "projectDisks"].forEach((name) => {
    if (typeof renderStaticFinderWindow === "function") renderStaticFinderWindow(name);
  });
  if (typeof updateMenuState === "function") updateMenuState();
  if (typeof refreshTeachTextDocumentState === "function") refreshTeachTextDocumentState();
  if (typeof syncWorkspaceAppOwnership === "function") syncWorkspaceAppOwnership();
  if (typeof renderMultiFinderMenu === "function") renderMultiFinderMenu();
}

export async function activateWorkspaceProfile(value: string, options: WorkspaceProfileOptions = {}) {
  const nextProfile = setWorkspaceProfile(value, { persist: false, transient: options.transient === true });
  hideWorkspaceDisallowedWindows();
  if (
    nextProfile === workspaceProfileDesktop
    && typeof isTeachTextManuscriptRole === "function"
    && isTeachTextManuscriptRole()
    && !AISystem6WindowManager.getWindow("teachText")?.classList.contains("is-hidden")
    && typeof openDesktopTeachTextWindow === "function"
  ) {
    openDesktopTeachTextWindow();
  }
  refreshWorkspaceProfileSurfaces();
  if (options.openDefault !== false) {
    await window.AISystem6WindowManager.openWindow(nextProfile === workspaceProfileDesktop ? "disk" : "assistant");
  }
  if (options.persist !== false && typeof window.AISystem6DeskState?.saveDeskState === "function") await saveWP();
  if (typeof window.AISystem6WorkingSession.scheduleWorkingSessionSave === "function") window.AISystem6WorkingSession.scheduleWorkingSessionSave();
  return nextProfile;
}

export async function openWritingStudio() {
  await activateWorkspaceProfile(workspaceProfileWriting, { openDefault: false });
  await openWritingStudioDefaultSurface();
}

/**
 * Central decision for what Writing Studio opens on entry. One function owns
 * the project-state -> surface mapping so buttons, menus, and the desktop
 * toggle never re-derive it:
 *
 *   no project          -> Project Hard Disk (create/choose)
 *   no Question Sheet   -> Question Sheet
 *   outline exists      -> Outline
 *   any draft body      -> Section Drafts
 *   review in progress  -> Review Desk + Manuscript
 *   completed           -> Manuscript (Project CD stays one click away)
 *
 * ClioTalk stays summonable but is never the Writing Studio home. Session
 * restore is untouched: a restored desk keeps the user's last position.
 */
export function writingStudioDefaultEntry(project = typeof getActiveProject === "function" ? getActiveProject() : null) {
  if (!project || !isProjectMounted) return "projects";
  const questionSheet = String(project.questionSheet || "").trim();
  if (!questionSheet) return "questionSheet";
  const hasOutline = (project.outlineSections || []).length > 1
    || /^##\s+/m.test(String(project.outline || ""));
  const hasDraftBody = (project.drafts || []).some((draft) => String(draft.body || "").trim());
  const reviewing = project.flowState?.check === true;
  const workflowFinal = typeof teachTextWorkflowState === "string"
    ? teachTextWorkflowState === "final"
    : false;
  if (reviewing && workflowFinal) return "teachText";
  if (reviewing) return "reviewDesk";
  if (hasDraftBody) return "sectionDrafts";
  if (hasOutline) return "outline";
  return "questionSheet";
}

export async function openWritingStudioDefaultSurface() {
  const entry = writingStudioDefaultEntry();
  if (entry === "projects") {
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }
  if (entry === "reviewDesk") {
    // Review Desk is the surface the writer is entering; the manuscript comes
    // up beside it as a companion, not on top of it. Awaiting the first open
    // before starting the second stops the two from racing for focus (whoever
    // finished its lazy module load last used to win, so the manuscript could
    // resurrect itself over Review Desk), and skipFocus keeps the companion
    // from taking the focus its opener never asked it to have.
    await openReviewDesk("style");
    await window.AISystem6WindowManager.openWindow("teachText", { skipFocus: true });
    return;
  }
  if (entry === "teachText") {
    if (typeof openTeachTextManuscriptWindow === "function") {
      openTeachTextManuscriptWindow();
    } else {
      window.AISystem6WindowManager.openWindow("teachText");
    }
    return;
  }
  window.AISystem6WindowManager.openWindow(entry);
}

export async function exitWritingStudio() {
  if (workspaceProfile !== workspaceProfileWriting) return;
  if (
    typeof isTeachTextManuscriptRole === "function"
    && isTeachTextManuscriptRole()
    && typeof shouldPromptForTeachTextFileSave === "function"
    && shouldPromptForTeachTextFileSave()
  ) {
    const result = await showSystemModal(teachTextUnsavedChangesMessage(), "save");
    if (result === "cancel") return;
    if (result === "yes") {
      const saved = await saveTextDocument();
      if (!saved) return;
    } else {
      setTeachTextStatus("saved");
    }
  }
  runningApps?.delete?.("writingStudio");
  hiddenAppIds?.delete?.("writingStudio");
  await activateWorkspaceProfile(workspaceProfileDesktop);
  setStatus(tr("app_quit", tr("writing_studio")));
}

export function setWorkspaceProfile(value: string, options: WorkspaceProfileOptions = {}) {
  const previousProfile = workspaceProfile;
  const nextProfile = normalizeWorkspaceProfile(value);
  const changed = nextProfile !== workspaceProfile;
  workspaceProfile = nextProfile;
  // A transient change is a visit, not a move; every ordinary change drops it.
  workspaceProfileTransientFrom = options.transient === true
    ? (workspaceProfileTransientFrom || previousProfile)
    : "";
  syncWorkspaceProfileDom();
  if (changed && options.persist !== false && typeof window.AISystem6DeskState?.saveDeskState === "function") {
    saveWP();
  }
  if (typeof updateMenuState === "function") updateMenuState();
  return workspaceProfile;
}

export async function applyDeploymentWorkspaceDefault() {
  if (workspaceProfileWasRestored) return workspaceProfile;
  const capabilities = await window.AISystem6PublicAccess?.getCapabilities?.();
  if (!capabilities?.public_deployment) return workspaceProfile;
  return setWorkspaceProfile(workspaceProfileDesktop, { persist: false });
}


export function assignWorkspaceProfile(value: typeof workspaceProfile) {
  workspaceProfile = value;
  return value;
}

export function assignWorkspaceProfileTransientFrom(value: typeof workspaceProfileTransientFrom) {
  workspaceProfileTransientFrom = value;
  return value;
}

export function assignWorkspaceProfileWasRestored(value: typeof workspaceProfileWasRestored) {
  workspaceProfileWasRestored = value;
  return value;
}

// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get openWritingStudio() { return openWritingStudio; },
  get workspaceProfile() { return workspaceProfile; },
  set workspaceProfile(value) { workspaceProfile = value; },
  get workspaceProfileDesktop() { return workspaceProfileDesktop; },
});
