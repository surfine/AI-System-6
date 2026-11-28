// @ts-check
// Core runtime module: desktop-runtime.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.

// A call-time handle on the desk-state save (floppy budget); the arrow reads the
// namespace when it runs, so this file loading before persistence-status is safe.
const saveDRt = () => window.AISystem6DeskState.saveDeskState();

// One shared, unlock-aware sound engine (see app/core/system-sounds.js). The
// Control Panel toggle is read lazily at play time, and sounds requested
// before the browser allows audio (the boot chime) are queued and replayed on
// the first user gesture.
const systemSoundEngine = window.AISystem6SystemSounds?.createSystemSoundEngine?.({
  getEnabled: () => !soundEffectsInput || soundEffectsInput.checked,
});

// Session-only boot flag: a refresh, PWA background return, or same-session
// reopen is a warm resume and skips the full Happy Mac hold; a new browser
// session or an explicit Restart is a cold boot with the complete ceremony.
const BOOT_SESSION_KEY = "ai-system6-boot-seen";

function sessionBootSeen() {
  try {
    return typeof sessionStorage !== "undefined" && sessionStorage.getItem(BOOT_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function markSessionBootSeen() {
  try {
    sessionStorage.setItem(BOOT_SESSION_KEY, "1");
  } catch {}
}

function clearSessionBootSeen() {
  try {
    sessionStorage.removeItem(BOOT_SESSION_KEY);
  } catch {}
}

/**
 * @param {any} [type]
 * @returns {any}
 */
function playSystemSound(type) {
  systemSoundEngine?.play(type);
}

/**
 * @param {any} [ms]
 * @returns {any}
 */
function delay(ms) {
  return new Promise((/** @type {any} */ resolve) => setTimeout(resolve, ms));
}

// ClioWorks unified spec (W04): the boot screen's progress is a function of
// REAL completed boot steps, not a fixed script of percentages. boot.js
// reports every step it settles through AISystem6BootProgress; this module
// subscribes and maps each settled step onto the Happy Mac screen (message,
// stage, mac face). Two guarantees the old fixed-timer script could not make:
//   - the screen finishes exactly when boot's own work finishes (no long
//     park at 84% while the desk is already ready behind it), and
//   - a slow machine keeps seeing movement (every settled step advances the
//     bar), while a genuinely hung boot is the safety net's problem, not a
//     progress bar pretending otherwise.
// A minimal brand hold remains on cold boot so the chime and Happy Mac flash
// stay legible; warm resumes keep their short flash only.
const BOOT_SETTLED_STEP_WORDS = Object.freeze({
  boot: "boot_starting", "write lease": "boot_starting", clock: "boot_fonts",
  preloads: "boot_fonts", "desk state": "boot_disks", language: "boot_disks",
  "markdown parser": "boot_disks", projects: "boot_disks", references: "boot_disks",
  scrapbook: "boot_disks", trash: "boot_disks", documents: "boot_disks",
  "boot sequence": "boot_model",
});

let bootSettledSteps = 0;
/** @type {any} */
let bootProgressListener = null;

/**
 * @param {any} [step]
 * @returns {any}
 */
function bootScreenApplyProgress(step) {
  bootSettledSteps += 1;
  // 24 known-ish steps before "boot sequence"; the bar fills against a floor
  // of 30 so an unusually short or long step list still reads as progress.
  const percent = Math.min(90, Math.round((bootSettledSteps / 30) * 88) + 2);
  const word = /** @type {Record<string, string>} */ (BOOT_SETTLED_STEP_WORDS)[step] || "boot_disks";
  const macState = step === "boot sequence" || step === "appearance" ? "happy" : "sleeping";
  setBootMacState(macState);
  updateBootLedger(word === "boot_starting" ? "startup" : word === "boot_fonts" ? "system" : word === "boot_model" ? "model" : "project");
  if (bootMessageEl && typeof tr === "function") {
    const message = tr(word);
    if (message && message !== word) bootMessageEl.textContent = message;
  }
  if (bootProgressFillEl) bootProgressFillEl.style.setProperty("--boot-progress-fill", `${percent}%`);
}

function startBootProgressBridge() {
  bootSettledSteps = 0;
  const previous = window.AISystem6BootProgress;
  bootProgressListener = function bootProgressBridge(/** @type {any} */ step) {
    try {
      if (typeof bootScreenApplyProgress === "function" && bootScreenEl && !bootScreenEl.hidden) {
        bootScreenApplyProgress(step);
      }
    } catch {}
    if (typeof previous === "function") previous(step);
  };
  bootProgressListener.__previous = previous;
  window.AISystem6BootProgress = bootProgressListener;
}

function stopBootProgressBridge() {
  // The safety net owns the hook after the screen is gone; restore whoever
  // was chained before this bridge so late steps keep feeding the net.
  if (bootProgressListener && window.AISystem6BootProgress === bootProgressListener) {
    window.AISystem6BootProgress = bootProgressListener.__previous || null;
  }
  bootProgressListener = null;
}

// System 6 greeted with one sentence, not a checklist. The startup checks
// appear only when starting is slow (or fails), as the reason for the wait.
setTimeout(() => {
  const screen = document.getElementById("boot-screen");
  if (screen && !screen.hidden && !screen.classList.contains("is-done")) screen.classList.add("is-slow");
}, 3000);

async function runBootSequence() {
  document.body.classList.add("is-booting");
  if (!bootScreenEl) {
    document.body.classList.remove("is-booting");
    return;
  }
  setBootMacState("sleeping");
  const desktopProfile = workspaceProfile === workspaceProfileDesktop;
  bootProjectDiskEl?.classList.toggle("is-hidden", desktopProfile);
  bootLocalModelEl?.classList.toggle("is-hidden", desktopProfile);
  updateBootLedger("startup");
  if (bootMessageEl && typeof tr === "function") {
    const opening = tr("boot_welcome");
    if (opening && opening !== "boot_welcome") bootMessageEl.textContent = opening;
  }
  bootProgressFillEl?.style.setProperty("--boot-progress-fill", "2%");

  const warmResume = sessionBootSeen();
  // Warm resume plays no boot chime: the sound engine may queue it until the
  // first user gesture, which would turn a refresh into a delayed boot sound.
  if (!warmResume) playSystemSound("boot");

  // W04: the screen now reflects real settled steps. Most of boot's real
  // work has ALREADY run by the time the sequence starts (this module loads
  // behind the step pipeline), so the bridge replays what has settled and
  // then follows the remaining steps live. A short brand hold remains on
  // cold boot — chime + Happy Mac stay legible — and warm resumes keep only
  // their brief flash. No fixed 84% park: the screen ends when boot ends.
  startBootProgressBridge();
  const brandHoldMs = warmResume ? 80 : 430;
  const brandStart = Date.now();
  // Let any steps settling between screen paint and now paint immediately.
  await Promise.resolve();
  const elapsed = Date.now() - brandStart;
  if (elapsed < brandHoldMs) await delay(brandHoldMs - elapsed);
  setBootMacState("happy");
  updateBootLedger("ready");
  if (bootMessageEl && typeof tr === "function" && bootScreenEl.classList.contains("is-slow")) {
    const ready = tr("boot_ready");
    if (ready && ready !== "boot_ready") bootMessageEl.textContent = ready;
  }
  bootProgressFillEl?.style.setProperty("--boot-progress-fill", "100%");
  // Give the ready frame one paint before the fade, whatever the machine.
  await new Promise((/** @type {any} */ resolve) => requestAnimationFrame(() => resolve()));
  bootScreenEl.classList.add("is-done");
  await delay(warmResume ? 140 : 260);
  stopBootProgressBridge();
  bootScreenEl.hidden = true;
  document.body.classList.remove("is-booting");
  if (!warmResume) markSessionBootSeen();
}

/**
 * @param {any} [state]
 * @returns {any}
 */
function setBootMacState(state = "sleeping") {
  const mac = bootScreenEl?.querySelector(".happy-mac");
  if (!mac) return;
  mac.classList.toggle("is-sleeping", state === "sleeping");
  mac.classList.toggle("is-happy", state === "happy");
  mac.classList.toggle("is-sad", state === "sad");
}

/**
 * @param {any} [error]
 * @returns {any}
 */
function showBootFailure(error) {
  if (window.tiny?.api) {
    const identifier = String(error?.message || "").match(/^([A-Za-z_$][\w$]{0,63}) is not defined$/)?.[1] || "";
    const frames = String(error?.stack || "").split("\n").slice(1, 5).map((/** @type {any} */ line) => line.replace(/\?.*?(?=:\d+:\d+)/g, "").slice(0, 200));
    void window.tiny.api.call("shell.bootDiagnostic", { name: String(error?.name || "Error"), identifier, frames }).catch(() => {});
  }
  console.error("AI System 6 failed to start.", error);
  setBootMacState("sad");
  if (bootScreenEl) {
    document.body.classList.add("is-booting");
    bootScreenEl.hidden = false;
    bootScreenEl.classList.remove("is-done");
    bootScreenEl.classList.add("is-slow");
  }
  const failureCopy = typeof tr === "function" ? tr("boot_failed_recovery") : "AI System 6 couldn't finish starting.";
  const resolvedCopy = failureCopy && failureCopy !== "boot_failed_recovery"
    ? failureCopy
    : "AI System 6 couldn't finish starting.";
  if (bootMessageEl) bootMessageEl.textContent = resolvedCopy;
  const failureMessage = document.getElementById("boot-failure-message");
  if (failureMessage) failureMessage.textContent = resolvedCopy;
  if (bootProgressFillEl) bootProgressFillEl.style.setProperty("--boot-progress-fill", "100%");
  document.getElementById("boot-failure-actions")?.classList.remove("is-hidden");
  // Ensure the three buttons work even when boot() hung after wiring, or
  // never reached wiring (safety-net rich failure path).
  if (typeof wireBootFailureActions === "function") wireBootFailureActions();
  // Phone / home-screen WebClip: the safe default is to continue to the desk
  // without restoring windows, not Recovery. Recovery stays available.
  const standalone = /** @type {any} */ (window.navigator)?.standalone === true
    || window.matchMedia?.("(display-mode: standalone)")?.matches === true;
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches === true;
  if (standalone || coarse) {
    document.getElementById("boot-without-session")?.classList.add("default");
    document.getElementById("boot-recovery")?.classList.remove("default");
  }
}

/**
 * @param {any} [el]
 * @param {any} [label]
 * @param {any} [value]
 * @param {any} [state]
 * @returns {any}
 */
function setBootLedgerItem(el, label, value = "", state = "pending") {
  if (!el) return;
  el.textContent = value ? `${label}: ${value}` : label;
  el.classList.toggle("is-ready", state === "ready");
  el.classList.toggle("is-standby", state === "standby");
}

/**
 * @param {any} [stage]
 * @returns {any}
 */
function updateBootLedger(stage = "startup") {
  const project = getActiveProject?.();
  const projectMounted = !!(project && isProjectMounted);
  const cloudModelReady = !!(typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudConfig?.provider && cloudCredentialReady() && cloudConfig?.model);
  const modelName = modelInput?.value.trim();
  const modelReady = cloudModelReady || localModelState.ready || localModelState.loaded || !!modelName;
  const modelDisplayName = cloudModelReady ? cloudConfig.model : (modelName || modelInput?.placeholder || "LM Studio");

  setBootLedgerItem(
    bootStartupDiskEl,
    tr("boot_startup_pending"),
    stage === "startup" ? "" : tr("boot_ready_short"),
    stage === "startup" ? "pending" : "ready"
  );

  setBootLedgerItem(
    bootProjectDiskEl,
    tr("boot_project_pending"),
    ["startup", "system"].includes(stage)
      ? ""
      : projectMounted
        ? project.name
        : tr("boot_missing_short"),
    ["startup", "system"].includes(stage)
      ? "pending"
      : projectMounted
        ? "ready"
        : "standby"
  );

  setBootLedgerItem(
    bootLocalModelEl,
    tr("boot_model_pending"),
    ["startup", "system", "project"].includes(stage)
      ? ""
      : modelReady
        ? modelDisplayName
        : tr("boot_standby_short"),
    ["startup", "system", "project"].includes(stage)
      ? "pending"
      : modelReady
        ? "ready"
        : "standby"
  );
}

// A page's front door is the URL it was opened with. The shell receives
// `ai-system-6:` links from the OS and routes them through its own
// confirm-and-switch path, because a link from outside may move the reader to
// another disk and that is worth asking about. A page has no such handler, so
// `?open=<target>&id=<id>` resolves here instead - and it stays inside the
// mounted project: an untrusted URL does not get to switch disks.
/**
 * @param {any} [target]
 * @param {any} [id]
 * @returns {Promise<any>}
 */
async function openDeepLink(target = "", id = "") {
  const name = String(target || "");
  if (!name) return false;
  if (name === "settings") { await window.AISystem6WindowManager.openWindow("control"); return true; }
  if (name === "project") { await window.AISystem6WindowManager.openWindow("projects"); return true; }
  const item = id ? (name === "scrapbook" ? scraps.find((/** @type {any} */ entry) => entry.id === id)
    : chatFiles.find((/** @type {any} */ entry) => entry.id === id && entry.type === "text")) : null;
  if (name === "scrapbook") {
    if (id && !item) { if (typeof message === "function") message(tr("native_target_missing")); return false; }
    if (item) {
      selectedScrapId = item.id;
      selectedScrapIds.clear();
      selectedScrapIds.add(item.id);
      if (typeof renderScraps === "function") renderScraps();
    }
    await window.AISystem6WindowManager.openWindow("scrapbook");
    return true;
  }
  if (name === "teachtext" || name === "teachText") {
    if (item && typeof openTextFile === "function") openTextFile(item.id);
    else await window.AISystem6WindowManager.openWindow("teachText");
    return true;
  }
  return false;
}

// Mounting a disk brings back that disk's own desktop scene. Pass
// { resumeScene: false } when the caller owns the windows itself (a writing
// surface that mounts a disk on the way to opening its own window).
/**
 * @param {any} [projectId]
 * @param {any} [options]
 * @returns {Promise<any>}
 */
async function switchProject(projectId, options = {}) {
  const project = projects.find((/** @type {any} */ item) => item.id === projectId);
  if (!project) {
    renderProjectDisks();
    return;
  }

  if (project.id === activeProjectId && isProjectMounted) {
    renderProjectDisks();
    return;
  }

  if (typeof window.AISystem6DraftDesk?.flushPendingQuickDraftCommit === "function" && !await window.AISystem6DraftDesk?.flushPendingQuickDraftCommit()) {
    setStatus(tr("quick_draft_save_failed"));
    return false;
  }
  for (const native of [window.AISystem6ClioChartWorkbook, window.AISystem6ClioStageNative, window.AISystem6ClioWrite]) if (native?.current?.() && await native.close() === "cancelled") return false;
  // Flush the Working Session before activeProjectId moves: the old project's
  // scene (windows, selection, cursor, scroll) must never be saved under the
  // new project's ownership.
  if (typeof flushWorkingSessionCommit === "function") {
    await flushWorkingSessionCommit();
  }

  // Play mechanical disk sound
  playSystemSound("disk");

  const previousProjectId = activeProjectId;
  const previousMounted = isProjectMounted;
  parkConversationInProject(previousProjectId);

  const wasArchived = project.archived;
  try {
    project.archived = false;
    isProjectMounted = true;
    activeProjectId = project.id;
    window.AISystem6AssistantActivity?.resetForProject?.(project.id);
    selectedProjectId = project.id;
    selectedFolderId = "all";
    clearProjectTransientState();
    selectedScrapId = getProjectScraps()[0]?.id || null;
    if (selectedScrapId) selectedScrapIds.add(selectedScrapId);
    selectedProjectCdItemId = getProjectCdItems(project.id)[0]?.id || null;
    if (selectedProjectCdItemId) selectedProjectCdItemIds.add(selectedProjectCdItemId);
    lastClipScrapId = selectedScrapId;
    closeProjectScopedWindows();
    scheduleWorkspaceRender({ projectReferences: true, mountedTextDisk: true, menuState: true });
    resetAssistantForProject(project.name);
    await window.AISystem6ProjectDisk.loadActiveProjectReferences();
    // The disk is mounted; give it back the desk it had. Startup Items open only
    // when this disk has no scene of its own yet.
    if (options.resumeScene !== false && typeof restoreWorkingSession === "function") {
      const resumed = await restoreWorkingSession({ projectId: project.id, mounted: true });
            // @ts-expect-error the Startup Items fallback line is pinned by the working-session contract
      if (!resumed) openStartupItems().catch(console.error);
    }
    saveDRt();
    scheduleDesktopMaintenance("project");
    setStatus(wasArchived ? tr("project_unarchived", project.name) : tr("project_opened", project.name));
    return true;
  } catch (error) {
    // Mount failure must be visible on the Startup Disk / switcher path —
    // silent mid-switch left the desk looking mounted with no status.
    activeProjectId = previousProjectId;
    isProjectMounted = previousMounted;
    selectedProjectId = previousProjectId;
    scheduleWorkspaceRender({ projectReferences: true, mountedTextDisk: true, menuState: true });
    const detail = typeof friendlyErrorDetail === "function" ? friendlyErrorDetail(/** @type {any} */ (error)) : String(/** @type {any} */ (error)?.message || error || "");
    const name = typeof projectDisplayName === "function" ? projectDisplayName(project) : (project.name || tr("project_disk"));
    setStatus(tr("project_mount_failed", name, detail));
    return false;
  }
}

async function createProjectFromInput() {
  const name = projectDiskNameInput.value.trim() || tr("untitled_project");
  if (getProjectNameConflict(name)) {
    setStatus(tr("project_name_taken", name));
    if (!projectDiskNameInput.closest("[hidden]")) {
      projectDiskNameInput.focus();
      projectDiskNameInput.select();
    }
    return;
  }

  isPreparingProjectDisk = false;
  const project = createProjectRecord(name);
  const previousProjectId = activeProjectId;
  if (typeof flushWorkingSessionCommit === "function") {
    await flushWorkingSessionCommit();
  }
  parkConversationInProject(previousProjectId);
  await window.AISystem6StateStores?.projects.commit((/** @type {any} */ draft) => {
    draft.projects.unshift(project);
  });
  isProjectMounted = true;
  activeProjectId = project.id;
  selectedProjectId = project.id;
  selectedFolderId = "all";
  clearProjectTransientState();
  closeProjectScopedWindows();
  scheduleWorkspaceRender({ projectReferences: true, mountedTextDisk: true, menuState: true });
  resetAssistantForProject(project.name);
  window.AISystem6ProjectDisk.loadActiveProjectReferences();
  await window.AISystem6WindowManager.openWindow("projects");
  // The projects.commit() above saves through saveDeskState(), but it runs
  // while activeProjectId still names the previous disk -- so the settings
  // record kept the old mount until some later, unrelated save corrected it.
  // Record the mount here instead of leaving it to an accident of timing. This
  // comes after the window opens, because saveDeskState() also writes the
  // scene, and the scene must show the desk the new disk actually has.
  // flushWorkingSessionCommit() above already parked the previous disk's scene.
  await saveDRt();
  setStatus(tr("project_created", project.name));
}

async function createDefaultProjectForDraftDesk() {
  const name = uniqueProjectName(tr("untitled_project"));
  const project = createProjectRecord(name);
  const previousProjectId = activeProjectId;
  parkConversationInProject(previousProjectId);
  await window.AISystem6StateStores?.projects.commit((/** @type {any} */ draft) => {
    draft.projects.unshift(project);
  });
  isProjectMounted = true;
  activeProjectId = project.id;
  selectedProjectId = project.id;
  selectedFolderId = "all";
  clearProjectTransientState();
  closeProjectScopedWindows();
  scheduleWorkspaceRender({ projectReferences: true, mountedTextDisk: true, menuState: true });
  resetAssistantForProject(project.name);
  window.AISystem6ProjectDisk.loadActiveProjectReferences();
  await saveDRt();
  await window.AISystem6WebPlatform?.renderProjectStorageStatus?.();
  await window.AISystem6LazyLoader.ensureQuickDraftModule?.();
  await window.AISystem6QuickDraft?.open?.();
  setStatus(tr("project_created", project.name));
  return project;
}

/**
 * @param {any} [baseName]
 * @returns {any}
 */
function uniqueProjectName(baseName) {
  const base = (baseName || tr("untitled_project")).trim() || tr("untitled_project");
  if (!getProjectNameConflict(base)) return base;
  let index = 2;
  while (getProjectNameConflict(`${base} ${index}`)) {
    index += 1;
  }
  return `${base} ${index}`;
}

/**
 * @param {any} [project]
 * @returns {any}
 */
function mountProject(project) {
  const previousProjectId = activeProjectId;
  parkConversationInProject(previousProjectId);
  isProjectMounted = true;
  activeProjectId = project.id;
  window.AISystem6AssistantActivity?.resetForProject?.(project.id);
  selectedProjectId = project.id;
  selectedFolderId = "all";
  clearProjectTransientState();
}

function nextProjectDiskName() {
  const base = tr("untitled_project");
  const names = new Set(projects.map((/** @type {any} */ project) => project.name.toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;

  let index = 2;
  while (names.has(`${base} ${index}`.toLowerCase())) {
    index += 1;
  }
  return `${base} ${index}`;
}

/**
 * @param {any} [baseName]
 * @returns {any}
 */
function nextAvailableProjectName(baseName) {
  const base = (baseName || tr("untitled_project")).trim() || tr("untitled_project");
  const names = new Set(projects.map((/** @type {any} */ project) => project.name.trim().toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;

  let index = 2;
  while (names.has(`${base} ${index}`.toLowerCase())) {
    index += 1;
  }
  return `${base} ${index}`;
}

function showNewProjectDiskModal() {
  const dialog = /** @type {any} */ (document.querySelector("#new-project-disk-modal"));
  const input = dialog?.querySelector("#new-project-disk-name");
  if (!dialog || !input) return null;

  return new Promise((/** @type {any} */ resolve) => {
    const titleEl = dialog.querySelector("#new-project-disk-title");
    const ledeEl = dialog.querySelector("#new-project-disk-lede");
    const createButton = dialog.querySelector("#new-project-disk-confirm");
    const cancelButton = dialog.querySelector("#new-project-disk-cancel");

    titleEl.textContent = tr("new_project_disk_title");
    ledeEl.textContent = tr("new_project_disk_lede");
    createButton.textContent = tr("new_project_disk_create");
    cancelButton.textContent = tr("cancel");
    input.setAttribute("aria-label", tr("new_project_prompt"));
    input.value = nextProjectDiskName();

    const commit = () => {
      const name = String(input.value || "").trim();
      if (!name) {
        input.focus();
        return;
      }
      if (getProjectNameConflict(name)) {
        ledeEl.textContent = tr("project_name_taken", name);
        input.focus();
        input.select();
        return;
      }
      dialog.close("ok");
    };

    if (!dialog.dataset.inputWired) {
      dialog.dataset.inputWired = "true";
      input.addEventListener("keydown", (/** @type {any} */ event) => {
        if (event.key === "Enter" && !eventIsTextComposition(event)) {
          event.preventDefault();
          commit();
        }
      });
      createButton.addEventListener("click", (/** @type {any} */ event) => {
        event.preventDefault();
        commit();
      });
    }

    dialog.onclose = () => {
      modalScrim.classList.add("is-hidden");
      resolve({ result: dialog.returnValue || "cancel", value: input.value });
    };

    playSystemSound("save");
    modalScrim.classList.remove("is-hidden");
    if (dialog.open) dialog.close("cancel");
    dialog.showModal();
    window.requestAnimationFrame(() => {
      input.focus();
      input.select();
    });
  });
}

function prepareNewProjectDisk() {
  isPreparingProjectDisk = true;
  selectedProjectId = activeProjectId;
  const result = showNewProjectDiskModal();
  if (!result) {
    isPreparingProjectDisk = false;
    return;
  }
  result.then(({ result: action, value }) => {
    const name = String(value || "").trim();
    if (action !== "ok" || !name) {
      isPreparingProjectDisk = false;
      return;
    }
    projectDiskNameInput.value = name;
    createProjectFromInput();
  });
}

function openSelectedProject() {
  const project = getSelectedProject();
  if (project) switchProject(project.id);
}

async function duplicateSelectedProjectDisk() {
  const source = getSelectedProject();
  if (!source) return;

  const now = new Date().toISOString();
  const copyProject = structuredClone(source);
  const sourceProjectId = source.id;
  const folderIdMap = new Map();

  copyProject.id = crypto.randomUUID();
  copyProject.name = nextAvailableProjectName(`${source.name}${tr("project_name_copy_suffix")}`);
  copyProject.createdAt = now;
  copyProject.updatedAt = now;
  copyProject.archived = false;

  const copiedFolders = chatFolders
    .filter((/** @type {any} */ folder) => folder.projectId === sourceProjectId)
    .map((/** @type {any} */ folder) => {
      const copy = structuredClone(folder);
      folderIdMap.set(folder.id, crypto.randomUUID());
      copy.id = folderIdMap.get(folder.id);
      copy.projectId = copyProject.id;
      copy.parentId = folder.parentId || null;
      return copy;
    });

  copiedFolders.forEach((/** @type {any} */ folder) => {
    if (folder.parentId && folderIdMap.has(folder.parentId)) {
      folder.parentId = folderIdMap.get(folder.parentId);
    }
  });

  const copiedFiles = chatFiles
    .filter((/** @type {any} */ file) => file.projectId === sourceProjectId)
    .map((/** @type {any} */ file) => {
      const copy = structuredClone(file);
      copy.id = crypto.randomUUID();
      copy.projectId = copyProject.id;
      if (copy.folderId && folderIdMap.has(copy.folderId)) {
        copy.folderId = folderIdMap.get(copy.folderId);
      }
      copy.createdAt = now;
      copy.updatedAt = now;
      return copy;
    });

  const copiedScraps = scraps
    .filter((/** @type {any} */ scrap) => scrap.projectId === sourceProjectId)
    .map((/** @type {any} */ scrap) => ({
      ...structuredClone(scrap),
      id: crypto.randomUUID(),
      projectId: copyProject.id,
      createdAt: now,
    }));

  const copiedProjectCdItems = projectCdItems
    .filter((/** @type {any} */ item) => item.projectId === sourceProjectId)
    .map((/** @type {any} */ item) => ({
      ...structuredClone(item),
      id: crypto.randomUUID(),
      projectId: copyProject.id,
      burnedAt: now,
      updatedAt: now,
    }));

  projects.unshift(copyProject);
  chatFolders.unshift(...copiedFolders);
  chatFiles.unshift(...copiedFiles);
  scraps.unshift(...copiedScraps);
  projectCdItems.unshift(...copiedProjectCdItems);

  try {
    const refs = await getStoredProjectReferences(sourceProjectId);
    await Promise.all(refs.map((/** @type {any} */ reference) =>
      putStoredProjectReference({
        ...structuredClone(reference),
        id: crypto.randomUUID(),
        projectId: copyProject.id,
        createdAt: now,
        updatedAt: now,
      })
    ));
  } catch (error) {
    setStatus(tr("project_reference_error", friendlyErrorDetail(/** @type {any} */ (error))));
  }

  isProjectMounted = true;
  activeProjectId = copyProject.id;
  selectedProjectId = copyProject.id;
  selectedFolderId = "all";
  clearProjectTransientState();
  selectedScrapId = copiedScraps[0]?.id || null;
  if (selectedScrapId) selectedScrapIds.add(selectedScrapId);
  selectedProjectCdItemId = copiedProjectCdItems[0]?.id || null;
  if (selectedProjectCdItemId) selectedProjectCdItemIds.add(selectedProjectCdItemId);
  closeProjectScopedWindows();
  scheduleWorkspaceRender({ projectReferences: true, mountedTextDisk: true, menuState: true });
  resetAssistantForProject(copyProject.name);
  await window.AISystem6ProjectDisk.loadActiveProjectReferences();
  saveDRt();
  window.AISystem6WindowManager.openWindow("projects");
  setStatus(tr("project_duplicated", copyProject.name));
}

function archiveSelectedProjectDisk() {
  archiveProjectDiskById(getSelectedProject()?.id);
}

// Putting a disk away is one act with two doors: the menu command and dragging
// the disk to the Trash. Both land here so they cannot drift apart.
/**
 * @param {any} [projectId]
 * @returns {any}
 */
function archiveProjectDiskById(projectId) {
  const project = projects.find((/** @type {any} */ item) => item.id === projectId);
  if (!project) return;

  project.archived = true;
  project.updatedAt = new Date().toISOString();
  if (project.id === activeProjectId && isProjectMounted) {
    ejectActiveProject();
  } else {
    renderProjectDisks();
    saveDRt();
    setStatus(tr("project_archived", project.name));
  }
}

function ejectActiveProject() {
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  // Capture the scene while this disk still owns it: the capture is
  // synchronous and its write is bound to that disk's scope key.
  if (typeof flushWorkingSessionCommit === "function") flushWorkingSessionCommit();
  parkConversationInProject(project.id);
  removeProjectReferenceChunks();
  projectReferences.length = 0;
  closeProjectScopedWindows();
  isProjectMounted = false;
  selectedProjectId = project.id;
  clearProjectTransientState();
  messagesEl.replaceChildren();
  renderClioTalkWelcome();
  renderClioTalkRunAssembly();
  scheduleWorkspaceRender({ projectLabels: true, projectReferences: true, mountedTextDisk: true, menuState: true });
  saveDRt();
  window.AISystem6WindowManager.openWindow("projects");
  setStatus(tr("project_ejected", project.name));
}

function setStartupProjectFromSelection() {
  showStartupSettingsDialog();
}

function showStartupSettingsDialog() {
  if (!startupSettingsModal) {
    openProjectSwitcherForStartup();
    return;
  }
  if (typeof closeMenus === "function") closeMenus();
  document.body.classList.add("has-system-modal");

  startupModeInputs.forEach((/** @type {any} */ input) => {
    input.checked = input.value === startupEnvironment;
  });
  startupOpenOptionInputs.forEach((/** @type {any} */ input) => {
    input.checked = input.value === startupOpenMode;
  });
  syncStartupSelectedItemsLabel();
  syncStartupOpenOptions(startupEnvironment);
  modalScrim.classList.remove("is-hidden");
  /** @type {any} */ (startupSettingsModal).showModal();
  // The startup/open radios sit before the button row, so a bare Enter
  // while one of them holds focus (the normal case right after opening)
  // submits the form through the browser's own default-button algorithm —
  // always the first submit button in DOM order (Cancel), not the one
  // index.html marks "default" (OK). See modal.js's wireDialogEnterDefault.
  wireDialogEnterDefault(startupSettingsModal, () => document.getElementById("startup-settings-ok"));
}

/**
 * @param {any} [mode]
 * @param {any} [environment]
 * @returns {any}
 */
function normalizeStartupOpenMode(mode, environment = startupEnvironment) {
  if (environment === "multifinder" && (mode === "selected-items" || mode === "opened-apps")) {
    return mode;
  }
  return "cliotalk";
}

/**
 * @param {any} [environment]
 * @returns {any}
 */
function syncStartupOpenOptions(environment = startupEnvironment) {
  const selectedDesktopApplication = getSelectedDesktopApplicationItem();
  if (selectedDesktopApplication) setStartupSelectedApplication(selectedDesktopApplication);
  syncStartupSelectedItemsLabel();
  const isMultiFinderStartup = environment === "multifinder";
  startupOpenOptionInputs.forEach((/** @type {any} */ input) => {
    const multiFinderOnlyOption = input.closest("[data-multifinder-only]");
    const unavailable = Boolean(multiFinderOnlyOption && !isMultiFinderStartup);
    input.disabled = unavailable;
    if (multiFinderOnlyOption) {
      if (unavailable) {
        multiFinderOnlyOption.dataset.balloonHelp = "balloon_startup_multifinder_only";
        multiFinderOnlyOption.setAttribute("aria-disabled", "true");
      } else {
        delete multiFinderOnlyOption.dataset.balloonHelp;
        multiFinderOnlyOption.removeAttribute("aria-disabled");
      }
    }
  });

  const selectedInput = document.querySelector("input[name='startup-open']:checked");
  const nextOpenMode = normalizeStartupOpenMode(/** @type {any} */ (selectedInput)?.value, environment);
  startupOpenOptionInputs.forEach((/** @type {any} */ input) => {
    input.checked = input.value === nextOpenMode;
  });

  const environmentHelp = document.querySelector("#startup-environment-help");
  if (environmentHelp) {
    // The choice must explain both environments before the user changes it;
    // describing only the currently selected radio makes the other name opaque.
    environmentHelp.textContent = tr("startup_environment_explanation");
  }
}

/** @param {any} mode @param {{ promptRestart?: boolean }} [options] @returns {Promise<any>} */
async function setStartupEnvironmentPreference(mode, { promptRestart = true } = {}) {
  const nextEnvironment = mode === "multifinder" ? "multifinder" : "finder";
  const previousEnvironment = runtimeEnvironment;
  startupEnvironment = nextEnvironment;
  if (nextEnvironment === "multifinder" && previousEnvironment !== nextEnvironment) {
    multiFinderSwitcherHintSeen = false;
  }
  startupOpenMode = normalizeStartupOpenMode(startupOpenMode, startupEnvironment);
  syncStartupOpenOptions(startupEnvironment);
  renderProjectSwitcher();
  await saveDRt();
  setStatus(startupEnvironment === "multifinder" ? tr("startup_multifinder_set") : tr("startup_finder_set"));

  if (promptRestart && previousEnvironment !== startupEnvironment) {
    const result = await showSystemModal(tr("startup_restart_required", tr(startupEnvironment === "multifinder" ? "multifinder" : "finder")), "confirm");
    if (result === "yes") restartSystem();
  }
}

async function handleStartupSettingsClose() {
  modalScrim.classList.add("is-hidden");
  document.body.classList.remove("has-system-modal");
  if (/** @type {any} */ (startupSettingsModal).returnValue !== "ok") return;

  const selectedMode = /** @type {any} */ (document.querySelector("input[name='startup-mode']:checked"))?.value;
  const selectedOpenMode = /** @type {any} */ (document.querySelector("input[name='startup-open']:checked"))?.value;
  startupOpenMode = normalizeStartupOpenMode(selectedOpenMode, selectedMode === "finder" ? "finder" : "multifinder");
  await setStartupEnvironmentPreference(selectedMode, { promptRestart: true });
}

function openStartupItems() {
  if (!clioOnboardingCompleted) {
    // First launch stays on the ordinary Desktop; About's "First time here" is
    // the front door, not a route-only writing surface.
    setWorkspaceProfile(workspaceProfileDesktop, { persist: false });
  }
  quietStartup();
  // Someone who closed the doors twice without opening one has seen enough of
  // them; the Apple menu still reaches About.
  if (!clioOnboardingCompleted && aboutStartup.show === null && aboutStartup.shows >= 2) {
    window.AISystem6WriterGuide.completeClioOnboarding("seen-twice");
  }
  // Both of the desk-only starts show one window: About, not ClioTalk behind it.
  const hideAssistant = () => {
    const assistant = AISystem6WindowManager.getWindow("assistant");
    assistant?.classList.add("is-hidden");
    if (assistant) forgetWindowFromRunningApps("assistant");
  };
  if (aboutStartup.show === true || (aboutStartup.show === null && !clioOnboardingCompleted)) {
    hideAssistant();
    // Returned, not fired and forgotten: a failed front-door load must reach
    // runBootStep's catch (notice with Retry), not die as an unhandled
    // rejection that leaves a first visit on a bare desk.
    return window.AISystem6WriterGuide.openAboutFirstTime({ startup: true });
  }
  if (workspaceProfile === workspaceProfileDesktop) {
    hideAssistant();
    window.AISystem6WindowManager.openWindow("disk");
    return;
  }
  const selectedApp = getStartupSelectedApplicationItem();
  if (startupOpenMode === "selected-items" && selectedApp && isMultiFinderMode()) {
    window.AISystem6Actions.handleAction(selectedApp.action);
    return;
  }
  if (startupOpenMode === "opened-apps" && isMultiFinderMode()) {
    const names = normalizeStartupOpenedWindowNames(/** @type {any} */ (startupOpenedWindowNames));
    if (names.length) {
      names.forEach((/** @type {any} */ name) => window.AISystem6WindowManager.openWindow(name));
      return;
    }
  }
  window.AISystem6WindowManager.openWindow("assistant");
}

/**
 * @param {any} [names]
 * @returns {any}
 */
function normalizeStartupOpenedWindowNames(names) {
  if (!Array.isArray(names)) return [];
  const seen = new Set();
  return names.filter((/** @type {any} */ name) => {
    if (typeof name !== "string" || seen.has(name)) return false;
    const win = AISystem6WindowManager.getWindow(name);
    if (!win) return false;
    const appId = getWindowAppId(name);
    if (appId === "finder" || appId === "system") return false;
    seen.add(name);
    return true;
  });
}

function captureStartupOpenedWindowNames() {
  return normalizeStartupOpenedWindowNames(
    Array.from(document.querySelectorAll(".window[data-window]:not(.is-hidden):not(.is-app-hidden)"))
      .map((/** @type {any} */ win) => win.dataset.window)
  );
}

/**
 * @param {any} [projectId]
 * @returns {any}
 */
function setStartupProject(projectId) {
  const project = projects.find((/** @type {any} */ item) => item.id === projectId) || getSelectedProject() || getActiveProject();
  if (!project) {
    window.AISystem6WindowManager.openWindow("projects");
    setStatus(tr("no_project_mounted"));
    return;
  }

  startupProjectId = project.id;
  // Chosen, not adopted: this is the switch that keeps the desk booting here
  // even when the writer moves on to another disk.
  startupProjectPinned = true;
  project.archived = false;
  project.updatedAt = new Date().toISOString();
  markDeskDirty("projects", project.id);
  selectedProjectId = project.id;
  renderProjectDisks();
  renderProjectSwitcher();
  saveDRt();
  setStatus(tr("startup_project_set", projectDisplayName(project)));
}

function ejectMenuSelection() {
  const active = document.querySelector(".window.is-active:not(.is-hidden)");
  const activeName = /** @type {any} */ (active)?.dataset.window;
  const hasMountedFileFloppy = getMountedTextDiskChunks().length > 0;

  if (activeName === "textDisk") {
    if (hasMountedFileFloppy) {
      window.AISystem6Floppy.ejectTextDisk();
    } else {
      window.AISystem6WindowManager.closeWindow(activeName, true);
      setStatus(tr("no_text_disk_mounted"));
    }
    return;
  }

  if (activeName === "projectCd") {
    window.AISystem6WindowManager.closeWindow("projectCd", true);
    setStatus(tr("project_cd_ejected"));
    return;
  }

  if (activeName === "projects") {
    const selected = getSelectedProject();
    if (selected && selected.id !== activeProjectId) {
      setStatus(tr("select_mounted_project_to_eject"));
      return;
    }
  }

  if (isProjectMounted) {
    ejectActiveProject();
    return;
  }

  if (hasMountedFileFloppy) {
    window.AISystem6Floppy.ejectSelectedMountedFile();
    return;
  }

  setStatus(tr("nothing_to_eject"));
}

// A missing or unreadable date is "--", never "Invalid Date".
/**
 * @param {any} [value]
 * @returns {any}
 */
function infoAt(value) {
  return value ? new Date(value).toLocaleString() : "--";
}

// Project Info is TypeScript now: packages/desk-islands/src/windows/
// project-info/window.ts, in the desktop-accessories eager bundle. The record
// layer it reads and the shared date formatter stay here.

// Verbs that only make sense for one kind of object.
//
// These used to sit in Finder's File menu, where they were permanently black
// because they had no availability entry, and answered a click with "select an
// item first". Here they exist only when their object does, which is both the
// System 6 answer (Get Info is the object's own surface — contextual menus
// arrived with Mac OS 8) and the honest one: an absent row cannot lie about
// being available.
// The Trash has a window, a count, an icon that fills, and a selection the Put
// Away command already reads — but Get Info could not see any of it. The verb
// stayed grey in the Trash window forever, and from another Finder window it
// silently described the project instead of the object the user pointed at.
// These two shapes give the Trash and a trashed object the same Get Info the
// rest of Finder's objects have.
function getTrashRootFinderItem() {
  const items = typeof getProjectTrashItems === "function" ? getProjectTrashItems() : [];
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  return {
    id: "finder-trash",
    type: "trashRoot",
    name: tr("trash"),
    title: tr("trash"),
    kindLabel: tr("trash_kind"),
    iconClass: "trash-icon",
    iconId: items.length ? "trashFull" : "trash",
    itemCount: items.length,
    sizeValue: items.length,
    sizeLabel: tr("items_count", items.length),
    location: project ? projectDisplayName(project) : tr("project_disk"),
    projectId: activeProjectId,
    readOnly: true,
    canOpen: false,
    canDuplicate: false,
    canRename: false,
    canTrash: false,
  };
}

/**
 * @param {any} [item]
 * @returns {any}
 */
function getTrashItemFinderItem(item) {
  if (!item) return null;
  const originalKind = tr(`trash_type_${item.originalType || "note"}`);
  return {
    id: item.id,
    type: "trashItem",
    name: item.title,
    title: item.title,
    kindLabel: tr("kind_in_trash", originalKind),
    iconClass: "doc-icon",
    iconId: "document",
    body: item.body || "",
    sizeValue: String(item.body || "").length,
    location: tr("trash"),
    folderLabel: typeof getTrashOriginalPath === "function" ? getTrashOriginalPath(item) : "",
    projectId: item.projectId || activeProjectId,
    createdAt: item.createdAt || "",
    // "Modified" is the moment it was thrown away — the last thing that
    // actually happened to it.
    updatedAt: item.deletedAt || item.createdAt || "",
    readOnly: true,
    canOpen: false,
    canDuplicate: false,
    canRename: false,
    canTrash: false,
  };
}

function getActiveItem() {
  const activeWin = document.querySelector(".window.is-active");
  if (!activeWin) return null;

  const name = /** @type {any} */ (activeWin).dataset.window;
  if (typeof getFinderVolumeDefinition === "function" && getFinderVolumeDefinition(name)) {
    return getFinderVolumeSelectedItem(name) || getFinderVolumeRootItem(name);
  } else if (finderContainerWindowNames.includes(name)) {
    return getSelectedStaticFinderItem(name);
  } else if (name === "documents") {
    return window.AISystem6DocumentsChat.getSelectedDocumentItem();
  } else if (name === "scrapbook") {
    return scraps.find((/** @type {any} */ scrap) => scrap.id === selectedScrapId && isInActiveProject(scrap));
  } else if (name === "projects") {
    return getSelectedProjectFinderItem();
  } else if (name === "trash") {
    const selected = typeof getSelectedTrashItem === "function" ? getSelectedTrashItem() : null;
    return selected ? getTrashItemFinderItem(selected) : getTrashRootFinderItem();
  }
  return null;
}

/**
 * @param {any} [item]
 * @returns {any}
 */
function restoreTrashItem(item) {
  if (!item || !isInActiveProject(item)) return false;
  // A restored Office document gets its text copy back as a source.
  followOfficeDocuments(item.originalData, "restoreTextCopies");

  if (item.originalType === "scrap" && item.originalData) {
    item.originalData.projectId = activeProjectId;
    if (!scraps.some((/** @type {any} */ scrap) => scrap.id === item.originalData.id && isInActiveProject(scrap))) {
      if (typeof window.AISystem6Scrapbook?.migrateMachineClipBody === "function") window.AISystem6Scrapbook.migrateMachineClipBody(item.originalData);
      scraps.push(item.originalData);
    }
    return true;
  }

  if (item.originalType === "sticky" && item.originalData) {
    if (!deskStickies.some((/** @type {any} */ sticky) => sticky.id === item.originalData.id)) deskStickies.push(item.originalData);
    return true;
  }

  if (item.originalType === "file" && item.originalData) {
    item.originalData.projectId = activeProjectId;
    if (item.originalData.folderId && !chatFolders.some((/** @type {any} */ folder) => folder.id === item.originalData.folderId && isInActiveProject(folder))) {
      item.originalData.folderId = null;
      setStatus(tr("trash_restored_to_root", item.originalData.name || item.title));
    }
    if (!chatFiles.some((/** @type {any} */ file) => file.id === item.originalData.id && isInActiveProject(file))) {
      chatFiles.push(item.originalData);
    }
    return true;
  }

  if (item.originalType === "folder" && item.originalData?.folder) {
    const rootFolder = structuredClone(item.originalData.folder);
    const childFolders = Array.isArray(item.originalData.folders) ? structuredClone(item.originalData.folders) : [];
    const childFiles = Array.isArray(item.originalData.files) ? structuredClone(item.originalData.files) : [];
    const restoringFolderIds = new Set([rootFolder.id, ...childFolders.map((/** @type {any} */ folder) => folder.id)]);

    [rootFolder, ...childFolders].forEach((/** @type {any} */ folder) => {
      folder.projectId = activeProjectId;
      if (folder.parentId && !restoringFolderIds.has(folder.parentId) && !chatFolders.some((/** @type {any} */ item) => item.id === folder.parentId && isInActiveProject(item))) {
        folder.parentId = null;
        if (folder.id === rootFolder.id) setStatus(tr("trash_restored_to_root", window.AISystem6ProjectDisk.displayFolderName(rootFolder.name)));
      }
      if (!chatFolders.some((/** @type {any} */ item) => item.id === folder.id && isInActiveProject(item))) {
        chatFolders.push(folder);
      }
    });

    childFiles.forEach((/** @type {any} */ file) => {
      file.projectId = activeProjectId;
      if (file.folderId && !restoringFolderIds.has(file.folderId)) file.folderId = rootFolder.id;
      if (!chatFiles.some((/** @type {any} */ item) => item.id === file.id && isInActiveProject(item))) {
        chatFiles.push(file);
      }
    });
    return true;
  }

  if (item.originalType === "project" && item.originalData) {
    if (!projects.some((/** @type {any} */ project) => project.id === item.originalData.id)) {
      projects.push(item.originalData);
    }
    return true;
  }

  if (item.originalType === "projectCd" && item.originalData) {
    item.originalData.projectId = activeProjectId;
    if (!projectCdItems.some((/** @type {any} */ cdItem) => cdItem.id === item.originalData.id && isInActiveProject(cdItem))) {
      projectCdItems.unshift(item.originalData);
      selectedProjectCdItemId = item.originalData.id;
      selectedProjectCdItemIds.clear();
      selectedProjectCdItemIds.add(item.originalData.id);
    }
    return true;
  }

  if (item.originalType === "projectReference" && item.originalData) {
    item.originalData.projectId = activeProjectId;
    if (!projectReferences.some((/** @type {any} */ reference) => reference.id === item.originalData.id && reference.projectId === activeProjectId)) {
      projectReferences.unshift(item.originalData);
      selectedProjectReferenceId = item.originalData.id;
      if (typeof putStoredProjectReference === "function") putStoredProjectReference(item.originalData);
    }
    return true;
  }

  return false;
}

/**
 * @param {any} [item]
 * @returns {Promise<any>}
 */
async function cleanupDeletedTrashItem(item) {
  if (!item?.originalType || !isInActiveProject(item)) return;

  if (item.originalType !== "project" || !item.originalData?.id) return;

  const projectId = item.originalData.id;
  for (let index = chatFiles.length - 1; index >= 0; index -= 1) {
    if (chatFiles[index].projectId === projectId) chatFiles.splice(index, 1);
  }
  for (let index = chatFolders.length - 1; index >= 0; index -= 1) {
    if (chatFolders[index].projectId === projectId) chatFolders.splice(index, 1);
  }
  for (let index = scraps.length - 1; index >= 0; index -= 1) {
    if (scraps[index].projectId === projectId) scraps.splice(index, 1);
  }
  for (let index = projectCdItems.length - 1; index >= 0; index -= 1) {
    if (projectCdItems[index].projectId === projectId) projectCdItems.splice(index, 1);
  }
  for (let index = trashItems.length - 1; index >= 0; index -= 1) {
    if (trashItems[index].projectId === projectId) trashItems.splice(index, 1);
  }

  try {
    const refs = await getStoredProjectReferences(projectId);
    await Promise.all(refs.map((/** @type {any} */ reference) => deleteStoredProjectReference(reference.id)));
  } catch (error) {
    setStatus(tr("project_reference_error", friendlyErrorDetail(/** @type {any} */ (error))));
  }
}

async function emptyActiveProjectTrash() {
  const items = getProjectTrashItems();
  if (!items.length) return;

  const project = getActiveProject();
  const projectName = project ? projectDisplayName(project) : tr("project_disk");
  const result = await showSystemModal(tr("empty_trash_confirm", items.length, projectName), "confirm");
  if (result !== "yes") return;

  for (const item of items) {
    await cleanupDeletedTrashItem(item);
    const index = trashItems.indexOf(item);
    if (index !== -1) trashItems.splice(index, 1);
  }
  renderTrash();
  renderProjectDisks();
  renderDocuments();
  renderScraps();
  renderProjectCd();
  saveDRt();
  // Office documents keep their bytes in their own store: once nothing names
  // a document any more, its bytes go too (ClioWorks N0).
  ensureNativeBinariesModule().then(() => AISystem6NativeBinaries.sweepDocuments()).catch(() => {});
  if (items.length) playSystemSound("trash");
}

/**
 * @param {any} [collection]
 * @param {any} [projectId]
 * @returns {any}
 */
function removeProjectItems(collection, projectId) {
  for (let index = collection.length - 1; index >= 0; index -= 1) {
    if (collection[index]?.projectId === projectId) collection.splice(index, 1);
  }
}

/**
 * @param {any} [project]
 * @returns {any}
 */
function getProjectDiskErasePreview(project) {
  const projectId = project.id;
  const status = [
    isProjectMounted && activeProjectId === projectId ? tr("project_switcher_current") : "",
    startupProjectId === projectId ? tr("project_switcher_startup") : "",
    project.archived ? tr("archived") : "",
  ].filter(Boolean).join(" · ") || tr("project_disk");
  const documentCount = chatFiles.filter((/** @type {any} */ file) => file.projectId === projectId).length;
  const folderCount = chatFolders.filter((/** @type {any} */ folder) => folder.projectId === projectId).length;
  const scrapCount = scraps.filter((/** @type {any} */ scrap) => scrap.projectId === projectId).length;
  const exportCount = projectCdItems.filter((/** @type {any} */ item) => item.projectId === projectId).length;
  const draftCount = Array.isArray(project.drafts) ? project.drafts.length : 0;
  const trashCount = trashItems.filter((/** @type {any} */ item) => item.projectId === projectId).length;
  const mountedFileCount = mountedTextDisk.projectId === projectId ? mountedTextDisk.files.length : 0;
  const mountedChunkCount = mountedTextDisk.projectId === projectId ? getMountedTextDiskChunks().length : 0;
  const rows = [
    {
      iconClass: "folder-icon",
      iconId: "documents",
      name: tr("documents"),
      meta: [tr("folders_count", folderCount), tr("records_count", documentCount)].join(" · "),
      count: folderCount + documentCount,
    },
    {
      iconClass: "scrapbook-desk-icon",
      iconId: "scrapbook",
      name: tr("scrapbook_label"),
      meta: tr("scraps_count", scrapCount),
      count: scrapCount,
    },
    {
      iconClass: "drafts-icon",
      iconId: "sectionDrafts",
      name: tr("section_drafts"),
      meta: tr("drafts_count", draftCount),
      count: draftCount,
    },
    {
      iconClass: "doc-icon",
      iconId: "projectDisc",
      name: tr("project_cd"),
      meta: tr("project_cd_items_count", exportCount),
      count: exportCount,
    },
    {
      iconClass: "trash-icon",
      iconId: "trash",
      name: tr("trash"),
      meta: tr("erase_disk_trash_count", trashCount),
      count: trashCount,
    },
  ];

  if (mountedFileCount || mountedChunkCount) {
    rows.splice(2, 0, {
      iconClass: "text-file-icon",
      iconId: "fileFloppy",
      name: tr("mounted_text_disk"),
      meta: [tr("files_count", mountedFileCount), tr("chunks_count", mountedChunkCount)].join(" · "),
      count: mountedFileCount + mountedChunkCount,
    });
  }

  return {
    status,
    rows,
    totalCount: rows.reduce((/** @type {any} */ sum, /** @type {any} */ row) => sum + row.count, 0),
  };
}

/**
 * @param {any} [project]
 * @returns {any}
 */
function showEraseDiskPreviewModal(project) {
  const dialog = /** @type {any} */ (document.querySelector("#erase-disk-modal"));
  if (!dialog) return showSystemModal(tr("erase_disk_confirm_title", projectDisplayName(project)), "confirm");

  return new Promise((/** @type {any} */ resolve) => {
    const projectName = projectDisplayName(project);
    const preview = getProjectDiskErasePreview(project);
    const titleEl = dialog.querySelector("#erase-disk-title");
    const subjectNameEl = dialog.querySelector("#erase-disk-subject-name");
    const subjectStatusEl = dialog.querySelector("#erase-disk-subject-status");
    const ledeEl = dialog.querySelector("#erase-disk-lede");
    const listEl = dialog.querySelector("#erase-disk-preview-list");
    const removeLabelEl = dialog.querySelector("#erase-disk-remove-label");
    const removeTextEl = dialog.querySelector("#erase-disk-remove-text");
    const keepLabelEl = dialog.querySelector("#erase-disk-keep-label");
    const keepTextEl = dialog.querySelector("#erase-disk-keep-text");
    const cancelButton = dialog.querySelector("#erase-disk-cancel");
    const confirmButton = dialog.querySelector("#erase-disk-confirm");

    titleEl.textContent = tr("erase_disk_confirm_title", projectName);
    subjectNameEl.textContent = projectName;
    subjectStatusEl.textContent = preview.status;
    ledeEl.textContent = tr("erase_disk_preview_lede");
    removeLabelEl.textContent = tr("erase_disk_will_erase");
    removeTextEl.textContent = tr("erase_disk_will_erase_text");
    keepLabelEl.textContent = tr("erase_disk_will_keep");
    keepTextEl.textContent = tr("erase_disk_will_keep_text");
    cancelButton.textContent = tr("cancel");
    confirmButton.textContent = tr("erase_disk_confirm_button");

    listEl.replaceChildren();
    preview.rows.forEach((/** @type {any} */ row) => {
      const item = document.createElement("div");
      item.className = `finder-operation-item${row.count ? "" : " is-empty"}`;
      item.innerHTML = html`
        ${html.raw(renderSystemIcon(row.iconId || row.iconClass, { size: "list"}))}
        <span class="finder-operation-item-copy">
          <b>${row.name}</b>
          <small>${row.meta}</small>
        </span>
      `;
      listEl.append(item);
    });

    dialog.onclose = () => {
      modalScrim.classList.add("is-hidden");
      resolve(dialog.returnValue || "cancel");
    };

    playSystemSound("alert");
    modalScrim.classList.remove("is-hidden");
    if (dialog.open) dialog.close("cancel");
    dialog.showModal();
    // Erasing a disk has no undo, so Cancel — not Erase — is the button a
    // bare Enter should fire; index.html marks Cancel "default" for the same
    // reason. showModal() would already focus Cancel by accident (it is
    // first in the button row), but that accident is the whole safety
    // property here, so make it explicit rather than leaving it to depend on
    // DOM order never moving.
    cancelButton.focus();
  });
}

async function eraseSelectedProjectDisk() {
  const project = getSelectedProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    return;
  }

  const projectName = projectDisplayName(project);
  const result = await showEraseDiskPreviewModal(project);
  if (result !== "yes") return;

  const projectId = project.id;
  const wasActiveProject = isProjectMounted && activeProjectId === projectId;
  const freshProject = createProjectRecord(project.name);
  Object.assign(project, {
    ...freshProject,
    id: project.id,
    name: project.name,
    createdAt: project.createdAt || freshProject.createdAt,
    archived: project.archived === true,
  });

  removeProjectItems(chatFiles, projectId);
  removeProjectItems(chatFolders, projectId);
  removeProjectItems(scraps, projectId);
  removeProjectItems(trashItems, projectId);
  removeProjectItems(projectCdItems, projectId);
  removeProjectItems(projectReferences, projectId);
  removeProjectItems(ragChunks, projectId);

  if (mountedTextDisk.projectId === projectId) {
    mountedTextDisk.files = [];
    mountedTextDisk.fileBodies = {};
    mountedTextDisk.fileDiagnostics = {};
    mountedTextDisk.fileSources = {};
    mountedTextDisk.chunks = 0;
    mountedTextDisk.projectId = null;
    selectedMountedFile = null;
    filesInput.value = "";
    updateFilePickerLabels();
  }

  try {
    const refs = await getStoredProjectReferences(projectId);
    await Promise.all(refs.map((/** @type {any} */ reference) => deleteStoredProjectReference(reference.id)));
  } catch (error) {
    setStatus(tr("project_reference_error", friendlyErrorDetail(/** @type {any} */ (error))));
  }

  if (wasActiveProject) {
    selectedProjectId = projectId;
    selectedFolderId = "all";
    selectedDraftIndex = -1;
    clearProjectTransientState();
    await clearWorkingSession({ projectId });
    resetAssistantForProject(project.name);
    window.AISystem6ProjectDisk.loadActiveProjectReferences();
  } else {
    await clearWorkingSession({ projectId });
  }

  scheduleWorkspaceRender({ projectLabels: true, mountedTextDisk: true, menuState: true });
  saveDRt();
  playSystemSound("trash");
  setStatus(tr("disk_erased", projectName));
  updateMenuState();
}

function deleteAppDatabase() {
  return window.AISystem6StoragePort.eraseAll().then(() => true);
}

async function resetSystemStorage() {
  // Wipes every project and setting with no undo. Now that the confirm's
  // Enter reaches its real default button (see modal.js), that default must
  // not be the button that does this — same pairing the codebase's other
  // irreversible confirms already use (bonsai-city.js, documents-chat.js,
  // chat-messages.js): danger marks the button, defaultAction keeps Cancel
  // as what a bare Enter fires.
  const result = await showSystemModal(tr("reset_system_confirm"), "confirm", { defaultAction: "cancel", danger: true });
  if (result !== "yes") return;

  setStatus(tr("reset_system_progress"));
  try {
    try {
      localStorage.clear();
    } catch (error) {
      console.warn("Failed to clear localStorage during system reset.", error);
    }
    try {
      sessionStorage.clear();
    } catch (error) {
      console.warn("Failed to clear sessionStorage during system reset.", error);
    }
    await deleteAppDatabase();
    location.reload();
  } catch (error) {
    console.error("Failed to reset system storage.", error);
    setStatus(tr("reset_system_failed"));
    // The reset already failed; there is nothing to answer. The status line and
    // the notification both carry the reason and the next step.
    pushSystemNotification(tr("reset_system_failed"), { state: "failed" });
  }
}

function moveSelectedProjectToTrash() {
  const project = getSelectedProject();
  if (!project) return;

  const isActiveProject = project.id === activeProjectId && isProjectMounted;
  /** @type {any} */
  let fallbackProject = null;

  if (isActiveProject) {
    fallbackProject = projects.find((/** @type {any} */ item) => item.id !== project.id && !item.archived)
      || projects.find((/** @type {any} */ item) => item.id !== project.id)
      || null;

    if (!fallbackProject) {
      fallbackProject = createProjectRecord(nextAvailableProjectName(getDefaultProjectName()));
      projects.push(fallbackProject);
    }

    fallbackProject.archived = false;
    parkConversationInProject(project.id);
  }

  trashItems.unshift({
    projectId: isActiveProject ? fallbackProject.id : activeProjectId,
    title: project.name,
    body: `Project Hard Disk: ${project.name}`,
    originalPath: tr("project_disk"),
    originalType: "project",
    originalData: project,
  });
  AISystem6DeskUndo.trashed(trashItems.slice(0, 1));

  const index = projects.indexOf(project);
  if (index !== -1) projects.splice(index, 1);

  if (isActiveProject) {
    isProjectMounted = true;
    activeProjectId = fallbackProject.id;
    selectedProjectId = fallbackProject.id;
    selectedFolderId = "all";
    clearProjectTransientState();
    selectedScrapId = getProjectScraps()[0]?.id || null;
    if (selectedScrapId) selectedScrapIds.add(selectedScrapId);
    selectedProjectCdItemId = getProjectCdItems(fallbackProject.id)[0]?.id || null;
    if (selectedProjectCdItemId) selectedProjectCdItemIds.add(selectedProjectCdItemId);
    lastClipScrapId = selectedScrapId;
    if (startupProjectId === project.id) startupProjectId = fallbackProject.id;
    closeProjectScopedWindows();
    resetAssistantForProject(fallbackProject.name);
    window.AISystem6ProjectDisk.loadActiveProjectReferences();
  } else {
    selectedProjectId = activeProjectId;
    if (startupProjectId === project.id) startupProjectId = activeProjectId;
  }

  scheduleWorkspaceRender({ projectLabels: true, menuState: true });
  saveDRt();
  playSystemSound("trash");
  setStatus(tr("project_moved_trash", project.name));
}

function renameSelectedProject() {
  const project = getSelectedProject();
  const name = projectDiskNameInput.value.trim();
  if (!project || !name) return;
  if (getProjectNameConflict(name, project.id)) {
    setStatus(tr("project_name_taken", name));
    projectDiskNameInput.focus();
    projectDiskNameInput.select();
    return;
  }

  isPreparingProjectDisk = false;
  project.name = name;
  project.updatedAt = new Date().toISOString();
  // The Finder renamed a disk the desk is already holding: say which record
  // moved instead of leaving it to a full-desk scan.
  markDeskDirty("projects", project.id);
  renderProjectDisks();
  saveDRt();
  setStatus(tr("project_renamed", project.name));
}
