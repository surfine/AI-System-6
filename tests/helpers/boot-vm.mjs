// VM harness for app/core/boot.js: actually EXECUTES boot(), the way the
// browser does, instead of grepping its source text for known-good phrases.
//
// Every other boot contract (boot-warm-resume, boot-recovery, lazy-loader...)
// is a static assertion over the source string. That is exactly the gap that
// let a temporal-dead-zone ReferenceError in a boot-path refactor reach a
// white screen while 253 contracts stayed green: nothing in the suite ever
// ran the function. This harness follows the same "vm.runInContext one real
// source file against hand-built stubs" pattern already used for
// write-lease-vm.mjs — no new dependency, just boot.js's own dependency list
// stood up as inert stubs so the real control flow executes for real.
//
// Every stub is a no-op or an immediately-resolving async function by
// default; a test overrides exactly the ones it cares about (to inject a
// throw, or to observe whether a step ran).

import vm from "node:vm";
import { compileDeskStubbedIife } from "./esm-desk-host.mjs";
import { installDeskStateBridge } from "./desk-state-bridge.mjs";
import { installTrBridge } from "./i18n-bridge.mjs";

const bootSource = await compileDeskStubbedIife("app/core/boot.ts");

const syncNoop = () => undefined;
const asyncNoop = async () => undefined;

/**
 * Build a fresh vm context with boot.js's full dependency surface stubbed,
 * run boot.js's source in it (defining boot() and its siblings), and return
 * handles for driving and inspecting it.
 *
 * `overrides` replaces any top-level context property — a stub function to
 * inject a throw, a starting value for a state variable (writerMode,
 * clioOnboardingCompleted, ...), or a spy that records a call.
 */
export function createBootContext(overrides = {}) {
  const notifications = [];
  const consoleErrors = [];
  const consoleWarnings = [];
  const bodyDataset = {};

  const document = {
    body: { dataset: bodyDataset },
    getElementById: () => null,
    querySelector: () => null,
    createElement: () => ({
      classList: { add: syncNoop, remove: syncNoop },
      style: {},
      append: syncNoop,
      addEventListener: syncNoop,
      setAttribute: syncNoop,
    }),
  };

  const base = {
    console: {
      log: syncNoop,
      error: (...args) => { consoleErrors.push(args); },
      warn: (...args) => { consoleWarnings.push(args); },
    },
    document,
    window: {
      location: { reload: syncNoop },
      // boot() asks the Appearance registry to settle before it declares the
      // desk ready, and the debug-theme path may preview an experimental
      // appearance. Both live in a pre-bundle script this harness does not
      // execute, so stand the shape up rather than letting a bare property
      // read look like a boot failure.
      AISystem6Theme: { whenReady: asyncNoop, previewExperimentalTheme: syncNoop },
    },
    localStorage: { getItem: () => null, setItem: syncNoop, removeItem: syncNoop },
    // Fast, real timers: startupTaskWithTimeout races a resolved promise
    // against these, and the final maintenance block schedules one at 8000ms
    // in the real app — capped here so the contract runs in milliseconds,
    // not seconds.
    setTimeout: (fn, ms, ...args) => setTimeout(fn, Math.min(Number(ms) || 0, 15), ...args),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: () => 0,
    clearInterval: syncNoop,
    t: (key, ...args) => (args.length ? `${key}(${args.join(", ")})` : key),
    pushSystemNotification: (message, options = {}) => { notifications.push({ message, options }); },

    // State boot() reads directly.
    currentLanguage: "en",
    // Both are declared at the top of app.js in the real bundle, which loads
    // after boot.js: the debug-appearance hook reads them as plain values, and
    // referencing an undeclared identifier throws whether or not the branch is
    // taken. Defaults reproduce a normal, non-development boot.
    bootDebugTheme: null,
    developmentPreviewAllowed: false,
    writerMode: false,
    clioOnboardingCompleted: true,
    localLmStudioConnectionEnabled: false,
    modelInput: { value: "" },

    // registerRuntimeRenderTasks() reads these as plain values (a task
    // table), not calls — referencing an undeclared identifier throws
    // whether or not it is ever invoked, so this handful needs stubs too
    // even though boot() never calls them directly.
    updateProjectLabels: syncNoop,
    renderContextPanel: syncNoop,
    renderReaderTabs: syncNoop,
    updateMenuStatus: syncNoop,
    renderAboutMacintosh: syncNoop,
    renderLocalModelState: syncNoop,

    // Every bare-identifier dependency boot() calls, in the order boot()
    // calls them. Defaults are inert; see the module doc comment above.
    updateClock: syncNoop,
    ensureAlarmClockModule: asyncNoop,
    ensureProjectCdPrintModule: asyncNoop,
    ensureContextGistModule: asyncNoop,
    ensureDocMapSourcePolicyModule: asyncNoop,
    ensureUserRecoveryMessagesModule: asyncNoop,
    ensureDocumentRolePolicyModule: asyncNoop,
    ensurePromptFilesData: asyncNoop,
    ensureLanguageFor: asyncNoop,
    ensureMarkdownParser: asyncNoop,
    initializeAlarmClock: syncNoop,
    loadAppVersion: syncNoop,
    loadDeskState: asyncNoop,
    deskPersistenceWritable: true,
    ensureActiveProject: syncNoop,
    assignProjectScope: syncNoop,
    activeProjectId: "",
    applyLanguage: syncNoop,
    applyDeploymentWorkspaceDefault: asyncNoop,
    configurePublicLmStudioControls: syncNoop,
    syncDocMapLayoutControls: syncNoop,
    initSystemSelectControls: syncNoop,
    initSharedControlBehaviors: syncNoop,
    hydrateSystemIcons: syncNoop,
    renderProjectDisks: syncNoop,
    renderProjectReferences: syncNoop,
    renderScraps: syncNoop,
    renderTrash: syncNoop,
    renderDocuments: syncNoop,
    renderMountedTextDisk: syncNoop,
    renderProjectCd: syncNoop,
    loadActiveProjectReferences: syncNoop,
    renderPipeline: syncNoop,
    applyWritingToolsViewMode: syncNoop,
    updateLocalModelState: syncNoop,
    connectLocalLmStudio: asyncNoop,
    renderLocalConnectionStatus: syncNoop,
    refreshImporterStatus: syncNoop,
    initDragAndDrop: syncNoop,
    restoreWorkingSession: asyncNoop,
    // Boot's own scene-save gate: until boot calls this, working-session.js
    // drops every save, so that boot's window moves cannot capture the
    // un-booted markup over the record restoreWorkingSession() just read.
    settleWorkingSessionRestore: syncNoop,
    openStartupItems: syncNoop,
    enterWriterMode: asyncNoop,
    setControlTab: syncNoop,
    updateMenuState: syncNoop,
    refreshSystemSelectControls: syncNoop,
    installWorkingSessionAutosave: syncNoop,
    installApplicationLifecycleWatch: syncNoop,
    // Agent-tails: boot puts the ClioTalk window back in 代理 with one
    // localStorage read before the lazy module exists.
    restoreClioTalkAgentModeSelection: syncNoop,
    runBootSequence: asyncNoop,
    scheduleDesktopMaintenance: syncNoop,
    applyControlStripState: syncNoop,
    ensureScriptingModule: asyncNoop,
    renderStaticFinderWindow: syncNoop,
    startLocalModelMonitor: syncNoop,
    // boot() starts the desk clock (one timer per displayed minute, see
    // persistence-status.js); the harness has no clock face to paint.
    startSystemClock: syncNoop,
    showBootFailure: syncNoop,
    assignDeskPersistenceWritable: syncNoop,
    // Called as syncIconColumnDensity?.() — optional chaining only guards a
    // value that resolves to null/undefined, not an unbound identifier, so
    // this still needs a binding even though it is never called unguarded.
    syncIconColumnDensity: syncNoop,
  };

  const merged = { ...base, ...overrides };
  const context = vm.createContext(merged);
  // boot() may call on-demand loaders; the product asks the lazy-loader
  // namespace now, so the harness resolves every ensure* to the world's own
  // stub (an override that throws must still throw).
  {const __pd = context; const __w = __pd.window && typeof __pd.window === 'object' ? __pd.window : __pd; __w.AISystem6ProjectDisk = new Proxy({}, { get: (_, key) => (...args) => (typeof __pd[key] === 'function' ? __pd[key](...args) : undefined) });}

  context.window.AISystem6LazyLoader = new Proxy({}, {
    get: (_, key) => (typeof context[key] === "function" ? context[key] : asyncNoop),
  });
  installDeskStateBridge(context);
  installTrBridge(context);
  vm.runInContext(bootSource, context);

  return { context, notifications, consoleErrors, consoleWarnings, bodyDataset };
}
