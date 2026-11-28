// @ts-check

// A local handle on the desk-state save (floppy budget).
const saveWP = () => window.AISystem6DeskState.saveDeskState();
// Workspace profile policy.
//
// "writing" is the complete writing environment. "desktop" keeps the shared
// System 6 desk (including ClioTalk) while withholding writing-route surfaces.

const workspaceProfileWriting = "writing";
const workspaceProfileDesktop = "desktop";
const workspaceCapabilityShared = "shared";
const workspaceCapabilityStudio = "studio";

let workspaceProfile = workspaceProfileWriting;
let workspaceProfileWasRestored = false;

// A desk record normally stores the profile on screen. An external `?launch=`
// link is the one exception: it visits the desk for the app it names, so the
// profile it left is held here. `` means the desk is the writer's own choice.
let workspaceProfileTransientFrom = "";

function workspaceProfileForDeskState() {
  return workspaceProfileTransientFrom || workspaceProfile;
}

// The File Floppy is not on this list. A dropped file mounts it and its icon
// appears in every profile, so withholding the window made the desktop promise
// something it then refused to open.
const studioWindowNames = new Set([
  "questionSheet",
  "outline",
  "sectionDrafts",
  "reviewDesk",
  "styleSheet",
  "claimCheck",
  "projectCd",
  "rebuildFlow",
]);

const writingStudioOwnedWindowNames = new Set([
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
const studioActionNames = new Set([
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

const studioActionPrefixes = ["ai-", "rebuild-", "review-"];

/** @param {any} [value] */
function normalizeWorkspaceProfile(value) {
  return value === workspaceProfileDesktop ? workspaceProfileDesktop : workspaceProfileWriting;
}

/** @param {any} [capability] @param {any} [profile] */
function workspaceCapabilityVisible(capability, profile = workspaceProfile) {
  return normalizeWorkspaceProfile(profile) !== workspaceProfileDesktop
    || capability !== workspaceCapabilityStudio;
}

/** @param {any} [name] */
function workspaceCapabilityForWindow(name) {
  return studioWindowNames.has(String(name || ""))
    ? workspaceCapabilityStudio
    : workspaceCapabilityShared;
}

/** @param {any} [action] */
function workspaceCapabilityForAction(action) {
  const name = String(action || "");
  return studioActionNames.has(name) || studioActionPrefixes.some((prefix) => name.startsWith(prefix))
    ? workspaceCapabilityStudio
    : workspaceCapabilityShared;
}

/** @param {any} [name] @param {any} [profile] */
function isWorkspaceWindowAllowed(name, profile = workspaceProfile) {
  return workspaceCapabilityVisible(workspaceCapabilityForWindow(name), profile);
}

/** @param {any} [action] @param {any} [profile] */
function isWorkspaceActionAllowed(action, profile = workspaceProfile) {
  return workspaceCapabilityVisible(workspaceCapabilityForAction(action), profile);
}

/** @param {any} [items] @param {any} [profile] */
function filterWorkspaceItems(items = [], profile = workspaceProfile) {
  return items.filter((/** @type {any} */ item) => {
    if (Array.isArray(item.workspaceProfiles) && !item.workspaceProfiles.includes(profile)) return false;
    return workspaceCapabilityVisible(
      item.workspaceCapability || workspaceCapabilityShared,
      profile
    );
  });
}

function syncWorkspaceProfileDom(root = document) {
  document.body.dataset.workspaceProfile = workspaceProfile;
  root.querySelectorAll("[data-workspace-capability]").forEach((/** @type {any} */ element) => {
    const visible = workspaceCapabilityVisible(element.dataset.workspaceCapability);
    element.classList.toggle("is-hidden", !visible);
    element.setAttribute("aria-hidden", visible ? "false" : "true");
  });
  /** @type {any} */
  const selector = document.getElementById("workspace-profile");
  if (selector) selector.value = workspaceProfile;
  const aboutKey = workspaceProfile === workspaceProfileDesktop ? "about_finder" : "about_menu";
  // The bold application menu's About row names the front application
  // (menus.js syncCurrentApplicationMenu); only the Apple menu's copy follows
  // the workspace profile.
  document.querySelectorAll('[data-action="open-about"]:not(.menu-bar-current-app *), #about-title').forEach((/** @type {any} */ element) => {
    element.dataset.i18n = aboutKey;
    element.textContent = tr(aboutKey);
  });
  /** @type {any} */
  const aboutBody = document.querySelector(".about-pane [data-i18n='about_body'], .about-pane [data-i18n='about_finder_body']");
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

function syncWorkspaceDesktopIcon() {
  const button = document.getElementById("finder-writing-studio-toggle");
  const label = document.getElementById("finder-writing-studio-toggle-label");
  if (!button || !label) return;
  const finderSingleTask = typeof isMultiFinderMode !== "function" || !isMultiFinderMode();
  const studioOpen = workspaceProfile === workspaceProfileWriting;
  button.classList.toggle("is-hidden", !finderSingleTask);
  button.dataset.action = studioOpen ? "exit-writing-studio" : "open-writing-studio";
  label.textContent = studioOpen ? tr("quit_app", tr("writing_studio")) : tr("writing_studio");
}

function hideWorkspaceDisallowedWindows() {
  // Managed windows only. A `.window` with no data-window was never opened by
  // the manager and belongs to whatever is showing it -- Theme Lab's specimens
  // are real windows so the era paints them, and a profile sweep that hid them
  // would empty the board. `""` is not an unknown app; it is not an app.
  document.querySelectorAll(".window[data-window]").forEach((/** @type {any} */ win) => {
    const name = win.dataset.window || "";
    if (isWorkspaceWindowAllowed(name)) return;
    win.classList.add("is-hidden");
    win.classList.remove("is-active", "is-app-hidden");
    delete win.dataset.appHiddenCollapsed;
    if (typeof forgetWindowFromRunningApps === "function") forgetWindowFromRunningApps(name);
  });
  if (!document.querySelector(".window.is-active:not(.is-hidden):not(.is-app-hidden)")) {
    activeAppId = "finder";
  }
}

function refreshWorkspaceProfileSurfaces() {
  ["finder", "helpFolder", "applications", "disk", "projectDisks"].forEach((name) => {
    if (typeof renderStaticFinderWindow === "function") renderStaticFinderWindow(name);
  });
  if (typeof updateMenuState === "function") updateMenuState();
  if (typeof refreshTeachTextDocumentState === "function") refreshTeachTextDocumentState();
  if (typeof syncWorkspaceAppOwnership === "function") syncWorkspaceAppOwnership();
  if (typeof renderMultiFinderMenu === "function") renderMultiFinderMenu();
}

/** @param {any} [value] @param {any} [options] */
async function activateWorkspaceProfile(value, options = {}) {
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

async function openWritingStudio() {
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
function writingStudioDefaultEntry(project = typeof getActiveProject === "function" ? getActiveProject() : null) {
  if (!project || !isProjectMounted) return "projects";
  const questionSheet = String(project.questionSheet || "").trim();
  if (!questionSheet) return "questionSheet";
  const hasOutline = (project.outlineSections || []).length > 1
    || /^##\s+/m.test(String(project.outline || ""));
  const hasDraftBody = (project.drafts || []).some((/** @type {any} */ draft) => String(draft.body || "").trim());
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

async function openWritingStudioDefaultSurface() {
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

async function exitWritingStudio() {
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

/** @param {any} [value] @param {any} [options] */
function setWorkspaceProfile(value, options = {}) {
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

async function applyDeploymentWorkspaceDefault() {
  if (workspaceProfileWasRestored) return workspaceProfile;
  const capabilities = await window.AISystem6PublicAccess?.getCapabilities?.();
  if (!capabilities?.public_deployment) return workspaceProfile;
  return setWorkspaceProfile(workspaceProfileDesktop, { persist: false });
}
