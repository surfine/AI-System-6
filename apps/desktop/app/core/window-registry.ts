// @ts-check
// Window registry — the one place a window says what it is.
//
// A window used to be declared in eight places: an app-id map, a width table, a
// narrow-screen exclusion set, a lazy-module map, a chain of `if (name === …)`
// render hooks, the hideSidebars list, the runtime manifest, and its own markup.
// Four of those only announced a missing entry as a test failure, which is a
// gate compensating for the absence of a declaration. This is the declaration.
//
// The authority is here, in the product. The tooling contract
// (tooling/interface-guidelines-contract.mjs) carries the *design* facets —
// interface role, status layout, document model — which the browser never reads
// and which would only cost boot bytes; a gate holds the two key sets equal, so
// neither file can quietly grow a window the other has never heard of.
//
// Two hook phases, and the difference is load-bearing. `onOpen` runs while the
// window is still hidden; `onReveal` runs after
// `classList.remove("is-hidden")`, which is the only point where a window can
// be measured. The old chain hid that seam in the middle of a list of ifs, and
// a hook on the wrong side of it fails in a way that looks like a layout bug.
//
// Values, not behaviour, wherever possible. `width` is a token name and a
// fallback rather than a resolved number, so it is read after the stylesheet
// exists instead of at boot. `lazy` and the hooks stay as arrow functions
// because a bare reference to a lazily loaded function resolves at boot and
// throws; the arrow defers it.
//
// Contract: tests/features/window-registry.test.mjs


/**
 * One window's declaration: what it is, which application owns it, how it is
 * sized and how it opens. Hooks receive the caller's context.
 */
export type WindowRegistryRecord={
app?: string;
width?: number|Array<string|number>;
mobileOverlay?: boolean;
centered?: boolean;
sidebar?: boolean;
preview?: string;
builtByModule?: boolean;
opensAs?: string;
instances?: string|number;
instanceModule?: string;
lazy?: { ensure?: () => unknown; attach?: () => void; appearanceAttach?: () => unknown; };
onOpen?: (context: WindowHookContext) => unknown;
onReveal?: (context: WindowHookContext) => unknown;
extracted?: boolean;
userApp?: boolean;
[field: string]: unknown;
};

export type WindowHookContext={ wasAlreadyOpen?: boolean; };
import { ensureSystemDictionaryData } from "../../app.ts";
import { placeSaveChatWindow, readPixelToken } from "./window-manager.ts";
import { updateTeachTextTranslateButton } from "../features/translation.ts";
import { refreshControlPanelModels, setControlTab } from "../windows/windows/control-panel/window.ts";
import { renderFinder, renderStaticFinderWindow } from "../windows/windows/finder/window.ts";
import { renderImportPreview } from "../windows/windows/import-utility/window.ts";
import { renderProjectCd } from "../windows/windows/project-cd/window.ts";
import { renderProjectDisks } from "../windows/windows/project-disk/window.ts";
import { readerOnReveal } from "../windows/windows/reader/window.ts";
import { renderClaimCheckSections, renderStyleCheckSections } from "../windows/windows/review-desk/window.ts";
import { renderSystemStatus } from "../windows/windows/system-status/window.ts";
import { renderTeachTextImageAttachments, updateTeachTextBilingualExportButton, updateTeachTextBoundaries } from "../windows/windows/teachtext/window.ts";

export const windowRegistry = Object.freeze({
  // About is an ordinary window built on demand (app/features/about-desk.js):
  // the instrument, the film, the chapters and the first-time doors.
  about: {
    builtByModule: true,
    app: "system",
    onOpen: () => window.AISystem6About?.render?.(),
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureAboutModule() },
  },
  // About This Mac (关于本机) is an ordinary window built on demand
  // (app/features/about-this-mac.js): the agent-era facts the Apple menu's
  // first row opens, read only.
  aboutThisMac: {
    builtByModule: true,
    app: "system",
    onOpen: () => window.AISystem6AboutThisMac?.render?.(),
    // The facts read per opening, and onOpen still sees the hidden window —
    // the reveal is where a read begins.
    onReveal: () => window.AISystem6AboutThisMac?.reveal?.(),
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureAboutThisMacModule() },
  },
  alarmClock: {
    app: "accessories",
    mobileOverlay: true,
    sidebar: true,
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureAlarmClockModule() },
  },
  applications: {
    app: "finder",
    sidebar: true,
    onOpen: () => {
      renderStaticFinderWindow("applications");
      window.AISystem6LazyLoader.ensureUserAppsModule()
        .then(() => window.AISystem6UserApps?.load?.())
        .then(() => {
          const win = AISystem6WindowManager.getWindow("applications");
          if (win && !win.classList.contains("is-hidden")) renderStaticFinderWindow("applications");
        })
        .catch(() => {});
    },
  },
  assistant: {
    app: "clioTalk",
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureClioTalkShellModule() },
  },
  calculator: {
    app: "accessories",
    width: 208,
    mobileOverlay: true,
    sidebar: true,
    // Verified for WM4: no editor, iframe, video or running canvas, so the
    // collapsed shade may temporarily reveal this window's own DOM read-only.
    preview: "same-dom-readonly",
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureDeskSmallWindowsModule() },
  },
  chatFile: {
    app: "teachText",
    sidebar: true,
  },
  chooser: {
    app: "accessories",
    mobileOverlay: true,
    sidebar: true,
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureMcpServersModule().then(() => window.AISystem6ChooserBook.ready()) },
    onOpen: () => window.AISystem6ChooserBook?.bind?.(),
  },
  claimCheck: {
    app: "teachText",
    opensAs: "reviewDesk",
    onOpen: () => window.AISystem6WritingFlow?.renderPipeline?.(),
  },
  clioChart: {
    app: "clioChart",
    lazy: {
    ensure: () => window.AISystem6LazyLoader.ensureClioChartModule(),
    attach: () => window.AISystem6ClioChart?.attach?.(),
  },
  },
  clioProject: {
    app: "clioProject",
    builtByModule: true,
    width: 760,
    lazy: {
      ensure: () => window.AISystem6LazyLoader.ensureClioProjectModule(),
      attach: () => window.AISystem6ClioProjectWindow?.attach?.(),
    },
    onOpen: () => window.AISystem6ClioProjectWindow?.render?.(),
  },
  clioStage: {
    app: "clioStage",
    lazy: {
    ensure: () => window.AISystem6LazyLoader.ensureClioStageModule(),
    attach: () => window.AISystem6ClioStage?.attach?.(),
  },
  },
  clipboard: {
    app: "accessories",
    width: ["--clipboard-window-width", 340],
    mobileOverlay: true,
    sidebar: true,
    // Read-only by nature; verified safe for the WM4 glance preview.
    preview: "same-dom-readonly",
    // Drawn on every open, so a window session restore brings back shows the
    // held text (its module is lazy, so boot no longer paints it).
    onOpen: () => renderClipboard(),
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureDeskSmallWindowsModule() },
  },
  contextPanel: {
    app: "clioTalk",
    sidebar: true,
    onReveal: () => document.body.classList.add("has-context-panel-open"),
  },
  control: {
    app: "accessories",
    mobileOverlay: true,
    sidebar: true,
    onOpen: (state: WindowHookContext) => { const { wasAlreadyOpen } = state || {}; refreshControlPanelModels(); if (!wasAlreadyOpen && typeof setControlTab === "function") setControlTab(); },
  },
  dictation: {
    app: "accessories",
    mobileOverlay: true,
    onOpen: () => { if (typeof window.AISystem6Dictation?.refreshDictationDestination === "function") window.AISystem6Dictation.refreshDictationDestination(); },
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureDictationPadModule() },
  },
  dictionary: {
    app: "accessories",
    width: ["--da-width-wide-pad", 380],
    mobileOverlay: true,
    sidebar: true,
    preview: "same-dom-readonly",
    onOpen: () => renderDictionaryResult(),
    lazy: {
    ensure: async () => {
      await ensureSystemDictionaryData();
      await window.AISystem6LazyLoader.ensureDictionaryHelpModule();
    },
    // The writer's own word list is drawn on the way in. `typeof` and not
    // `?.()`: an undefined identifier is a ReferenceError, which the optional
    // call does not catch.
    attach: () => {
      if (typeof renderDictionaryWords === "function") renderDictionaryWords();
    },
  },
  },
  disk: {
    app: "finder",
    sidebar: true,
    onOpen: () => renderStaticFinderWindow("disk"),
  },
  docMap: {
    app: "docMap",
    sidebar: true,
    // Multi-instance (§3.1, shape (V)): the second window is a READ-ONLY view
    // of the same map, built by the kind's own lazy module. The concentrated
    // table in lazy window-instances.js names the same kind; the contract holds
    // the two layers equal.
    instances: "multi",
    instanceModule: "app/features/docmap-instances.js",
    // This hook renders the MAIN instance — renderDocMap writes the main
    // window's tree. A second view is already built by its builder, so opening
    // one must not re-render the main map underneath it.
    onOpen: ({ win }: { win?: HTMLElement; } = {}) => {
      if (win?.dataset?.windowInstance) return;
      if (window.AISystem6DocMapLoaded) renderDocMap();
    },
  },
  documents: {
    app: "finder",
    sidebar: true,
  },

  fileInfo: {
    app: "finder",
  },
  findChange: {
    app: "accessories",
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureFindChangeModule() },
  },
  findFile: {
    app: "accessories",
    width: 520,
    mobileOverlay: true,
    sidebar: true,
    lazy: {
      ensure: () => window.AISystem6LazyLoader.ensureDeskFindModule(),
      attach: () => {
        runFindFileSearch();
      },
    },
  },
  findPath: {
    app: "searcher",
    sidebar: true,
    onReveal: () => document.body.classList.add("has-find-path-open"),
    lazy: {
    ensure: () => window.AISystem6LazyLoader.ensureFindPathModule(),
    attach: () => renderFindPathResults(),
  },
  },
  finder: {
    app: "finder",
    sidebar: true,
    onOpen: () => renderFinder(),
  },
  finishingReceipt: {
    builtByModule: true,
    app: "finder",
    lazy: {
    ensure: () => window.AISystem6LazyLoader.ensureProjectCdPrintModule(),
    attach: () => window.attachFinishingReceipt?.(),
  },
  },
  helpFolder: {
    app: "finder",
    sidebar: true,
    onOpen: () => renderStaticFinderWindow("helpFolder"),
  },
  imageManager: {
    app: "teachText",
    sidebar: true,
    onOpen: () => renderTeachTextImageAttachments(),
  },
  imagePromptStudio: {
    app: "imagePromptStudio",
    builtByModule: true,
    lazy: {
    ensure: () => window.AISystem6LazyLoader.ensureImagePromptStudioModule(),
    attach: () => window.AISystem6ImagePromptStudio?.render?.(),
    appearanceAttach: () => window.AISystem6ImagePromptStudio?.render?.(),
  },
  },
  importUtility: {
    app: "finder",
    onOpen: () => renderImportPreview(),
  },
  keyCaps: {
    app: "accessories",
    width: 380,
    mobileOverlay: true,
    sidebar: true,
    preview: "same-dom-readonly",
  },
  // 文字亮室 is its own application, task and all. Finder mode is single-task,
  // so the darkroom and the draft cannot share the screen there; seeing the
  // grain beside the sentence is a MultiFinder arrangement. That is the cost of
  // a real second application, and it was chosen with the cost known.
  lightroom: {
    app: "lightroom",
    builtByModule: true,
    // The window frame comes from the Quick Draft bundle that also renders it,
    // so a restore or an Appearance probe can raise the frame through the shared
    // boundary; window.AISystem6WindowManager.openWindow's own branch still calls openLightroom to fill it.
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureQuickDraftModule() },
  },
  liquidCover: {
    app: "liquidCover",
    builtByModule: true,
    // Cover Glass builds its own window, so loading the module is not the same
    // as having a window: installLiquidCoverWindow() is what puts one on the
    // desk. window.AISystem6WindowManager.openWindow reaches that through AISystem6LiquidCover.open(), but a
    // caller holding only the registry -- appearance verification is the one
    // that does -- had no way in, and reported the window as never mounting.
    lazy: {
      ensure: () => window.AISystem6LazyLoader.ensureLiquidCoverModule(),
      appearanceAttach: () => installLiquidCoverWindow(),
    },
  },
  memoryCards: {
    app: "accessories",
    width: 520,
    mobileOverlay: true,
    sidebar: true,
    onOpen: () => { if (!memoryCardsHasGame()) newMemoryCardsGame(); renderMemoryCards(); },
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureMemoryCardsModule() },
  },
  notePad: {
    app: "accessories",
    width: ["--da-width-pad", 340],
    mobileOverlay: true,
    sidebar: true,
    // A plain textarea, no iframe/media; verified for the WM4 glance.
    preview: "same-dom-readonly",
    // Note Pad's pages are notes in Stickies now and its command opens
    // Stickies at Notes; this window is only reachable from a saved session
    // until its markup retires (it is still the eager DA several contracts use).
    onOpen: () => renderNotePadPage(),
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureDeskSmallWindowsModule() },
  },
  notificationCenter: {
    app: "accessories",
    width: 360,
    mobileOverlay: true,
    sidebar: true,
    onOpen: () => renderNotificationCenter(),
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureDeskSmallWindowsModule() },
  },
  outline: {
    app: "teachText",
    onOpen: () => window.AISystem6WritingFlow?.renderPipeline?.(),
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureWritingFlowModule() },
  },
  pageSetup: {
    app: "finder",
  },
  printDirectory: {
    app: "finder",
  },
  projectCd: {
    app: "finder",
    onOpen: () => renderProjectCd(),
  },
  // A Finder folder on the Startup Disk, so the page is ordinary markup and this
  // record names only the draw and the list's loader. The ensure runs before
  // onOpen: the folder is never drawn with a count it will contradict later.
  projectDisks: {
    app: "finder",
    sidebar: true,
    onOpen: () => renderStaticFinderWindow("projectDisks"),
    lazy: {
      ensure: () => window.AISystem6LazyLoader.ensureSharedProjectDisksIndexModule(),
    },
  },
  projectInfo: {
    app: "finder",
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureDeskSmallWindowsModule() },
  },
  // Looking inside a demonstration disk before copying it. A desk accessory, so
  // in single-tasking Finder mode it floats over the folder it was opened from
  // instead of replacing it; the arrows walk that folder while it reads.
  diskPeek: {
    builtByModule: true,
    app: "accessories",
    mobileOverlay: true,
    lazy: {
      ensure: () => window.AISystem6LazyLoader.ensureDiskPeekModule(),
      attach: () => window.AISystem6DiskPeek?.attach?.(),
    },
  },
  projectPeek: {
    builtByModule: true,
    app: "accessories",
    width: 420,
    mobileOverlay: true,
    sidebar: true,
    lazy: {
      ensure: () => window.AISystem6LazyLoader.ensureProjectPeekModule(),
      attach: () => {
        if (typeof mountProjectPeekRuntime === "function") mountProjectPeekRuntime();
      },
    },
    onOpen: () => {
      if (typeof mountProjectPeekRuntime === "function") mountProjectPeekRuntime();
    },
  },
  projects: {
    app: "finder",
    sidebar: true,
    onOpen: () => renderProjectDisks(),
  },
  puzzle: {
    app: "accessories",
    width: 188,
    mobileOverlay: true,
    sidebar: true,
    onOpen: () => newPuzzleGame({ announce: false }),
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureDeskSmallWindowsModule() },
  },
  questionSheet: {
    app: "teachText",
    onOpen: () => window.AISystem6WritingFlow?.renderPipeline?.(),
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureWritingFlowModule() },
  },
  quickDraft: {
    app: "quickDraft",
  },
  reader: {
    app: "reader",
    sidebar: true,
    // Multi-instance (§9C): Reader is the first kind that may open a second
    // window — a read-only view of the same document. The concentrated table
    // in lazy window-instances.js names the same kind; the contract holds the
    // two layers equal.
    instances: "multi",
    instanceModule: "app/features/reader-instances.js",
    // onReveal, not onOpen: the rail's axis is a container query answer, and a
    // hidden container has no size to answer with.
    onReveal: () => readerOnReveal(),
  },
  rebuildFlow: {
    app: "teachText",
    // Built by the TypeScript window (apps/desktop/app/windows/windows/rebuild-flow),
    // which installs when Writing Flow loads.
    builtByModule: true,
    onOpen: () => renderRebuildFlow(),
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureWritingFlowModule() },
  },
  reviewDesk: {
    app: "teachText",
    onOpen: () => { window.AISystem6WritingFlow?.renderPipeline?.(); renderStyleCheckSections(); renderClaimCheckSections(); },
  },
  saveChat: {
    app: "clioTalk",
    mobileOverlay: true,
    onReveal: () => placeSaveChatWindow(),
  },
  scrapbook: {
    app: "scrapbook",
    sidebar: true,
  },
  sectionDrafts: {
    app: "teachText",
    onOpen: () => window.AISystem6WritingFlow?.renderPipeline?.(),
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureWritingFlowModule() },
  },
  sideAskPad: {
    app: "accessories",
    mobileOverlay: true,
    builtByModule: true,
    // Load, then build. The pad builds its own window, and while the module was
    // eager the ensure could call straight into it; lazily, a loader that only
    // loads leaves the desk with a registered window nobody ever built.
    lazy: {
      ensure: async () => {
        await window.AISystem6LazyLoader.ensureSideAskPadModule();
        if (typeof sideAskPad === "function") sideAskPad();
      },
    },
  },
  styleSheet: {
    app: "teachText",
    opensAs: "reviewDesk",
    onOpen: () => { renderStyleCheckSections(); renderClaimCheckSections(); },
  },
  systemHelp: {
    app: "system",
    onOpen: () => renderSystemHelp(),
    lazy: {
    ensure: async () => {
      await ensureSystemDictionaryData();
      await window.AISystem6LazyLoader.ensureDictionaryHelpModule();
    },
  },
  },
  systemStatus: {
    app: "accessories",
    width: 430,
    mobileOverlay: true,
    sidebar: true,
    preview: "same-dom-readonly",
    onOpen: () => renderSystemStatus(),
  },
  teachText: {
    app: "teachText",
    onOpen: () => { updateTeachTextBoundaries(); updateTeachTextTranslateButton(); updateTeachTextBilingualExportButton(); },
  },
  textDisk: {
    app: "finder",
    sidebar: true,
  },
  themeLab: {
    app: "themeLab",
    builtByModule: true,
    lazy: {
    ensure: () => window.AISystem6LazyLoader.ensureThemeLabModule(),
    attach: () => window.AISystem6ThemeLab?.restore?.(),
  },
  },
  timeMachine: {
    app: "timeMachine",
    // Multi-instance (§3.1, shape (V)): the second window is a READ-ONLY view of
    // the same history, built by the kind's own lazy module. Unlike docMap there
    // is no hook to guard: `lazy.attach` runs only when the main instance is not
    // on the desk (window-manager's loadLazyWindowModule), and the mount below
    // is a one-time wire-up whose element reads are all null-safe.
    instances: "multi",
    instanceModule: "app/features/time-machine-instances.js",
    lazy: {
    ensure: () => window.AISystem6LazyLoader.ensureTimeMachineModule(),
    attach: () => window.AISystem6TimeMachine?.attach?.(),
  },
  },
  todo: {
    builtByModule: true,
    app: "accessories",
    width: ["--da-width-pad", 340],
    mobileOverlay: true,
    sidebar: true,
    preview: "same-dom-readonly",
    lazy: {
      ensure: () => window.AISystem6LazyLoader.ensureTodoDaModule(),
      attach: () => window.AISystem6Stickies?.attach?.(),
      appearanceAttach: () => window.AISystem6Stickies?.attach?.(),
    },
    onOpen: () => window.AISystem6Stickies?.render?.(),
  },
  translationPad: {
    app: "accessories",
    mobileOverlay: true,
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureTranslationPadModule() },
  },
  trash: {
    app: "finder",
    sidebar: true,
  },
  writingBell: {
    app: "accessories",
    width: ["--da-width-dial", 300],
    mobileOverlay: true,
    sidebar: true,
    onOpen: () => renderWritingBell(),
    lazy: { ensure: () => window.AISystem6LazyLoader.ensureDeskSmallWindowsModule() },
  },
  // Windows declared whole in the admission table (the rows with an `api`):
  // the games and the labs whose record is only "built by my module, ensured
  // by my loader, attached by my global". See app/core/app-admissions.js.
  ...window.AISystem6Admissions.windowRecords(),
});

// A window that merged into another keeps its old name only as a way in: a
// saved Working Session, an old command or a stale link still names it, and it
// opens the window that took over. Nothing else knows the old name.
//   rag (Insert File Floppy)  -> textDisk (File Floppy: insert on top, contents below)
//   modelMeter                -> systemStatus (a section of it)
//   controlStripModules       -> control (the Control Strip tab)
export const retiredWindowNames = Object.freeze({
  rag: "textDisk",
  modelMeter: "systemStatus",
  controlStripModules: "control",
});

export function windowRegistryCurrentWindowName(name: unknown): string {
  return ((retiredWindowNames as Record<string, string>)[(name as string)] || name as string);
}

export function windowRegistryGetWindowRecord(name: unknown): WindowRegistryRecord|null {
  const literal = (windowRegistry as Record<string, WindowRegistryRecord>)[String(name || "")];
  if (literal) return literal;
  // A user app is admitted after boot by the lazy user-apps module, which
  // registers its records beside this frozen table.
  return ((window.AISystem6UserWindowRecords?.get(String(name || "")) || null) as WindowRegistryRecord | null);
}

// Every window belongs to an application. A name the registry has never heard
// of used to fall through to "finder", which is a plausible wrong answer — the
// worst kind. It still falls back, because a dialog opened before its record
// exists must not take the desk down, but the gate makes the fallback unused.
export function windowRegistryRegisteredWindowAppId(name: unknown): string {
  return windowRegistryGetWindowRecord(name)?.app || "finder";
}

export function windowRegistryRegisteredWindowWidth(name: unknown): number|null {
  const width = windowRegistryGetWindowRecord(name)?.width;
  if (typeof width === "number") return width;
  if (Array.isArray(width)) return readPixelToken((width[0] as string), (width[1] as number));
  return null;
}

export function windowRegistryIsMobileOverlayWindow(name: unknown): boolean {
  return windowRegistryGetWindowRecord(name)?.mobileOverlay === true;
}

// A centered window sits in the middle of the work area instead of taking a
// cascade slot: About, and the film One More Tune opens. It is a property of the
// window, so it is declared here with the rest of them rather than kept as a
// second list inside the manager.
export function windowRegistryIsCenteredWindow(name: unknown): boolean {
  return windowRegistryGetWindowRecord(name)?.centered === true;
}

export function windowRegistrySidebarWindowNames(): string[] {
  return Object.keys(windowRegistry).filter((name) => ((windowRegistry as Record<string, WindowRegistryRecord>)[name] as WindowRegistryRecord).sidebar === true);
}

// WM4 peek capability. Default is "metadata": a collapsed window may only be
// described by its title and icon. "same-dom-readonly" is the explicit,
// reviewed upgrade for windows whose collapsed body is safe to show read-only
// (no editor sizing to preserve, no password field, no cross-origin iframe, no
// running WebGL/video). "none" never previews. window-manager.canPeekWindow
// reads this, so the display adapter and the geometry gate cannot disagree.
export const sameDomReadonlyPreviewNames = new Set([
  "calculator", "keyCaps", "systemStatus", "clipboard", "dictionary",
  "notePad", "todo",
]);

export function windowRegistryWindowPreviewCapability(name: unknown): string {
  const record = windowRegistryGetWindowRecord(name);
  if (record?.preview) return record.preview;
  return sameDomReadonlyPreviewNames.has(String(name || "")) ? "same-dom-readonly" : "metadata";
}

export function windowRegistryLazyWindowRecord(name: unknown) {
  return windowRegistryGetWindowRecord(name)?.lazy || null;
}

// One call site per phase, so the order of hooks is the order of the registry
// rather than the order somebody happened to add an `if` to a 5,000-line file.
export function windowRegistryRunWindowHook(name: unknown, phase: unknown, context: unknown = {}): void {
  const hook = windowRegistryGetWindowRecord(name)?.[(phase as string)];
  if (typeof hook !== "function") return;
  try {
    hook((context as WindowHookContext));
  } catch (error) {
    console.warn(`Window hook failed: ${name}.${phase}`, error);
  }
}

// The registry's read face (P4 pre-B): callers ask this object instead of the
// bare globals; the bare names stay beside it until every call site moves.
window.AISystem6WindowRegistry = Object.freeze({
  getWindowRecord: windowRegistryGetWindowRecord,
  currentWindowName: windowRegistryCurrentWindowName,
  lazyWindowRecord: windowRegistryLazyWindowRecord,
  registeredWindowAppId: windowRegistryRegisteredWindowAppId,
  registeredWindowWidth: windowRegistryRegisteredWindowWidth,
  isMobileOverlayWindow: windowRegistryIsMobileOverlayWindow,
  isCenteredWindow: windowRegistryIsCenteredWindow,
  windowPreviewCapability: windowRegistryWindowPreviewCapability,
  runWindowHook: windowRegistryRunWindowHook,
  sidebarWindowNames: windowRegistrySidebarWindowNames,
  // Every registered window name: the census, the defect hunt and the device
  // matrix walk the registry through this (its bare name is module code).
  names: () => Object.keys(windowRegistry),
});
