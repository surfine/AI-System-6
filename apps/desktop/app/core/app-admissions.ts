// @ts-check
// Where a window is admitted, once.
//
// Admitting a window used to mean editing several files that each knew a
// different part of the same fact: the loader in config.js, the opener command
// in actions.js, a window record in window-registry.js, an availability entry
// in window-manager.js, an Applications row and its app_desc_* key in app.js, a
// MultiFinder name, and a repaint hook for the language switch. Four of those
// announced a missing entry only as a test failure, and one window (the
// demonstration disks) shipped while invisible to every instrument that walks
// the registry.
//
// This table is that declaration: one row per window, naming its owning
// application, the loader config.js already builds, and the opener command it
// answers to. config.js keeps the loader spec (it owns createLazyModuleLoader
// and the flag/path rules); this table owns who is admitted and where.
// MultiFinder names, Applications rows, description keys, repaint hooks and
// the availability pass all read from here.
//
// A window its own module builds can also be declared here whole. `api` names
// the global the module installs; from it the table derives the window record
// window-registry.js would otherwise spell out by hand (owning app,
// builtByModule, width, the lazy ensure and attach). `phone` is its phone role
// (1 = the full-screen app page in portrait, 2 = immersive: landscape too),
// and `tile` / `grow` put it in the tileable and resizable sets. With those, a
// new game is this row, its loader in config.js, its glyph in system-icons.js
// and its strings — nothing in window-registry, window-manager or app.js.
//
// Contract: tests/features/app-admissions.test.mjs

/**
 * One admitted window's row.
 */
export type WindowAdmissionRow={
app: string;
load?: () => Promise<unknown>;
api?: string;
repaint?: string;
command?: string;
extracted?: string;
hostLoad?: () => Promise<unknown>;
multiFinder?: string;
multiFinderKey?: string;
multiFinderText?: { en?: string; zh?: string; };
applicationGroup?: string;
appLabel?: string;
appLabelText?: { en?: string; zh?: string; };
appIcon?: string;
appIconClass?: string;
appIconSrc?: string;
appDesc?: string;
appDescText?: string;
appDescTextKey?: string;
appVersion?: string;
appAction?: string;
appearance?: number;
phone?: number;
tile?: number;
grow?: number;
centered?: number;
width?: number;
userApp?: { id?: string; };
[field: string]: unknown;
};

/** One lazy opener registered from the table or an alias. */
export type AdmissionOpenerEntry={ windowName: string; command: string; load?: () => Promise<unknown>; };

/** One window record derived from a row that names its module's api. */
export type AdmissionWindowRecord={
app?: string;
builtByModule: boolean;
width?: number;
centered?: boolean;
lazy: { ensure: () => unknown; attach: () => unknown; appearanceAttach?: () => unknown; };
};

/** A user app's admitted rows and window records. */
export type UserAppEntry={
id: string;
rows: Record<string,WindowAdmissionRow>;
records?: Record<string,Record<string,unknown>>;
};

import { currentLanguage } from "../../app.ts";
import { ensureAppHost, ensureDocMapModule, tr } from "./config.ts";

window.AISystem6Admissions = ((() => {
  // window -> { app, load, command? }. `load` is the ensure() config.js built;
  // a window with no command is opened by a desk accessory row, a menu of its
  // own, or another window's action.
  const WINDOWS: Record<string,WindowAdmissionRow> = {
    about: { app: "system", load: window.AISystem6LazyLoader.ensureAboutModule },
    extensions: { app: "system", load: window.AISystem6LazyLoader.ensureExtensionsModule, api: "AISystem6Extensions", repaint: "renderExtensions" },
    assistant: { app: "clioTalk", load: window.AISystem6LazyLoader.ensureClioTalkShellModule },
    aboutThisMac: { app: "system", load: window.AISystem6LazyLoader.ensureAboutThisMacModule, repaint: "renderAboutThisMacLanguage" },
    alarmClock: { app: "accessories", load: window.AISystem6LazyLoader.ensureAlarmClockModule, command: "open-alarm-clock", appIcon: "deskAlarmClock" },
    bonsaiCity: { app: "bonsaiCity", extracted: "bonsai-city", command: "open-bonsai-city" , multiFinder: "Bonsai City" , applicationGroup: "games", appLabel: "bonsai_city_label", appIcon: "bonsaiCity", appDesc: "app_desc_bonsai_city", appearance: 1, phone: 2, tile: 1, grow: 1 },
    bureaucracyMeme: { app: "bureaucracyMeme", extracted: "bureaucracy-meme", command: "open-bureaucracy-meme" , multiFinder: "Bureaucracy Meme" , applicationGroup: "extras", appLabel: "bureaucracy_meme_label", appIcon: "bureaucracyMeme", appIconClass: "tools-icon", appDesc: "app_desc_bureaucracy", width: 1180, phone: 1, tile: 1, grow: 1 },
    clioChart: { app: "clioChart", load: window.AISystem6LazyLoader.ensureClioChartModule, command: "open-clio-chart" , multiFinder: "ClioChart" , applicationGroup: "create", appLabel: "clio_chart_label", appIcon: "clioChart", appIconClass: "tools-icon", appDesc: "app_desc_clio_chart" },
    clioCode: { app: "clioCode", load: window.AISystem6LazyLoader.ensureClioTalkAgentModule, multiFinder: "ClioCode", api: "AISystem6ClioCode", appIcon: "clioCode" },
    clioPaint: { app: "clioPaint", load: window.AISystem6LazyLoader.ensureClioPaintModule, command: "open-clio-paint" , multiFinder: "ClioPaint" , applicationGroup: "create", appLabel: "clio_paint_label", appIcon: "clioPaint", appIconClass: "tools-icon", api: "AISystem6ClioPaint", width: 640, phone: 1, tile: 1, grow: 1 },
    clioProject: { app: "clioProject", load: window.AISystem6LazyLoader.ensureClioProjectModule, command: "open-clio-project" , multiFinder: "ClioProject" , applicationGroup: "create", appLabel: "clio_project_label", appIcon: "clioProject", appIconClass: "tools-icon" },
    clioStage: { app: "clioStage", load: window.AISystem6LazyLoader.ensureClioStageModule, command: "open-clio-stage" , multiFinder: "ClioStage" , applicationGroup: "create", appLabel: "clio_stage_label", appIcon: "clioStage", appIconClass: "tools-icon", appDesc: "app_desc_clio_stage" },
    clioWrite: { app: "clioWrite", load: window.AISystem6LazyLoader.ensureClioWriteModule, command: "open-clio-write" , multiFinder: "ClioWrite" , applicationGroup: "create", appLabel: "clio_write_label", appIcon: "clioWrite", appIconClass: "tools-icon", appDesc: "app_desc_clio_write", api: "AISystem6ClioWrite", width: 720, tile: 1, grow: 1, repaint: "renderClioWriteLanguage" },
    cmfStudio: { app: "cmfStudio", extracted: "cmf-studio", command: "open-cmf-studio" , multiFinder: "CMF Studio" , applicationGroup: "create", appLabel: "cmf_studio_label", appIcon: "cmfStudio", appIconClass: "tools-icon", appDesc: "app_desc_cmf_studio", phone: 1, tile: 1, grow: 1 },
    doom: { app: "doom", extracted: "doom", command: "open-doom" , multiFinder: "DOOM" , applicationGroup: "games", appLabel: "doom_label", appIcon: "doom", appDesc: "app_desc_doom", phone: 2 },
    typecycle: { app: "typecycle", extracted: "typecycle", command: "open-typecycle", multiFinder: "Typecycle", applicationGroup: "games", appLabel: "typecycle_label", appIcon: "typecycle", appDesc: "app_desc_typecycle", phone: 1, tile: 1, grow: 1 },
    endfieldTerminal: { app: "endfield", extracted: "endfield-terminal", command: "open-endfield-terminal" , applicationGroup: "extras", appLabel: "endfield_terminal_label", appIcon: "endfieldTerminal", appIconClass: "tools-icon", appDesc: "app_desc_endfield" },
    findFile: { app: "accessories", load: window.AISystem6LazyLoader.ensureDeskFindModule },
    findPath: { app: "searcher", load: window.AISystem6LazyLoader.ensureFindPathModule, command: "open-find-path", applicationGroup: "root", appLabel: "searcher_label", appIcon: "searcher", appIconClass: "tools-icon", appDesc: "app_desc_searcher" },
    imagePromptStudio: { app: "imagePromptStudio", load: window.AISystem6LazyLoader.ensureImagePromptStudioModule, command: "open-image-prompt-studio" , multiFinder: "Image Prompt Studio" , applicationGroup: "create", appLabel: "image_prompt_studio_label", appIcon: "imagePromptStudio", appDesc: "app_desc_image_prompt_studio" },
    quickDraft: { app: "quickDraft", load: window.AISystem6LazyLoader.ensureQuickDraftModule, command: "open-quick-draft", applicationGroup: "root", appLabel: "quick_draft_label", appIcon: "quickDraft", appIconClass: "teachtext-icon", appDesc: "app_desc_draft_desk" },
    // Text Lightroom: a window of its own that Quick Draft's module also builds, so it shares the loader; `appAction` is the verb its Applications row
    // opens (the window opens through handleAction, not a lazy command of its own).
    lightroom: { app: "lightroom", load: window.AISystem6LazyLoader.ensureQuickDraftModule, appAction: "open-lightroom", applicationGroup: "create", appLabel: "lightroom_title", appIcon: "lightroom", appIconClass: "app-icon" },
    liquidCover: { app: "liquidCover", load: window.AISystem6LazyLoader.ensureLiquidCoverModule, command: "open-liquid-cover" , multiFinder: "Cover Glass" , applicationGroup: "create", appLabel: "liquid_cover_label", appIcon: "liquidCover", appIconClass: "tools-icon", appDesc: "app_desc_cover_glass" },
    memoryCards: { app: "accessories", load: window.AISystem6LazyLoader.ensureMemoryCardsModule, command: "open-memory-cards", appIcon: "deskMemoryCards" },
    micropolis: { app: "micropolis", extracted: "micropolis", command: "open-micropolis" , multiFinder: "Micropolis" , applicationGroup: "games", appLabel: "micropolis_label", appIcon: "micropolis", appDesc: "app_desc_micropolis", phone: 2, grow: 1 },
    oneMoreTune: { app: "oneMoreTune", extracted: "one-more-thing", command: "open-one-more-tune" , multiFinder: "One More Tune" , applicationGroup: "extras", appLabel: "one_more_tune_label", appIcon: "oneMoreTune", appIconClass: "tools-icon", appDesc: "app_desc_one_more_tune", width: 680, phone: 1, tile: 1, grow: 1 },
    // The film the reveal points at, in a window of its own: same application,
    // second window, centered on the work area. The deck opens it.
    oneMoreTuneFilm: { app: "oneMoreTune", extracted: "one-more-thing", centered: 1 },
    oneMoreTake: { app: "oneMoreTake", extracted: "one-more-thing", command: "open-one-more-take", multiFinder: "One More Take", applicationGroup: "extras", appLabel: "one_more_take_label", appIcon: "oneMoreTune", appIconClass: "tools-icon", appDesc: "app_desc_one_more_take", width: 760, phone: 1, tile: 1, grow: 1 },
    aaronBlog: { app: "aaronBlog", extracted: "tidal-letters", command: "open-aaron-blog", multiFinder: "潮汐信笺", applicationGroup: "extras", appLabel: "aaron_blog_label", appIcon: "aaronBlog", appIconClass: "tools-icon", appDesc: "app_desc_aaron_blog", width: 980, phone: 1, tile: 1, grow: 1 },
    wensiQuanyong: { app: "wensiQuanyong", load: window.AISystem6LazyLoader.ensureWensiQuanyongModule, command: "open-wensi-quanyong", multiFinder: "文思泉涌", applicationGroup: "extras", appLabel: "wensi_quanyong_label", appIcon: "wensiQuanyong", appIconClass: "tools-icon", appDesc: "app_desc_wensi_quanyong", appearance: 1, api: "AISystem6WensiQuanyong", width: 1080, phone: 1, tile: 1, grow: 1, repaint: "renderWensiQuanyongLanguage" },
    mingwen: { app: "mingwen", extracted: "plaintext", command: "open-mingwen" , multiFinderKey: "mingwen_title" , applicationGroup: "games", appLabel: "mingwen_label", appIcon: "mingwen", appDesc: "app_desc_mingwen", width: 1024, phone: 2, tile: 1, grow: 1 },
    openttd: { app: "openttd", extracted: "openttd", command: "open-openttd" , multiFinder: "OpenTTD" , applicationGroup: "games", appLabel: "openttd_label", appIcon: "openttd", appDesc: "app_desc_openttd", phone: 2 },
    rootline: { app: "rootline", extracted: "bonsai-city", command: "open-rootline" , multiFinder: "Rootline" , applicationGroup: "games", appLabel: "rootline_label", appIcon: "rootline", appDesc: "app_desc_rootline", phone: 2, tile: 1, grow: 1 },
    joyride: { app: "joyride", extracted: "bonsai-city", command: "open-joyride" , multiFinder: "Joyride" , applicationGroup: "games", appLabel: "joyride_label", appIcon: "joyride", appDesc: "app_desc_joyride", phone: 2, tile: 1, grow: 1 },
    diskPeek: { app: "accessories", load: window.AISystem6LazyLoader.ensureDiskPeekModule },
    projectDisks: { app: "finder", load: window.AISystem6LazyLoader.ensureSharedProjectDisksIndexModule, command: "open-demo-disks", repaint: "renderDemoDisksPanel" },
    soundscape: { app: "soundscape", extracted: "soundscape", hostLoad: ensureSoundscapePlayer, command: "open-soundscape" , multiFinder: "Soundscape" , applicationGroup: "create", appLabel: "soundscape_label", appIcon: "soundscape", appIconClass: "tools-icon", appDesc: "app_desc_soundscape", width: 540, phone: 1, tile: 1, grow: 1 },
    pocketPlayer: { app: "accessories", extracted: "soundscape", hostLoad: ensureSoundscapePlayer, command: "open-pocket-player", appLabel: "pocket_player_label", appIcon: "soundscape", phone: 1, tile: 1, grow: 1 },
    themeLab: { app: "themeLab", load: window.AISystem6LazyLoader.ensureThemeLabModule, command: "open-theme-lab" , multiFinder: "Theme Lab", appIcon: "themeLab" },
    timeMachine: { app: "timeMachine", load: window.AISystem6LazyLoader.ensureTimeMachineModule, command: "open-time-machine" , multiFinder: "Time Machine" , applicationGroup: "extras", appLabel: "time_machine_label", appIcon: "timeMachine", appIconClass: "tools-icon", appDesc: "app_desc_time_machine" },
    todo: { app: "accessories", load: window.AISystem6LazyLoader.ensureTodoDaModule, command: "open-todo-da", appIcon: "deskStickies" },
    translationPad: { app: "accessories", load: window.AISystem6LazyLoader.ensureTranslationPadModule, command: "open-translation-pad", appIcon: "deskTranslationPad" },
    // The seven small windows share one lazy bundle (owner ruling 3,
    // 2026-11-27). Their open commands stay the registrations in
    // features/desktop-tools.js, teachtext-accessories.js and actions.js.
    keyCaps: { app: "accessories", appIcon: "deskKeyCaps" },
    calculator: { app: "accessories", load: window.AISystem6LazyLoader.ensureDeskSmallWindowsModule, appIcon: "deskCalculator" },
    clipboard: { app: "accessories", load: window.AISystem6LazyLoader.ensureDeskSmallWindowsModule },
    notePad: { app: "accessories", load: window.AISystem6LazyLoader.ensureDeskSmallWindowsModule, appIcon: "deskNotePad" },
    notificationCenter: { app: "accessories", load: window.AISystem6LazyLoader.ensureDeskSmallWindowsModule },
    projectInfo: { app: "finder", load: window.AISystem6LazyLoader.ensureDeskSmallWindowsModule },
    puzzle: { app: "accessories", load: window.AISystem6LazyLoader.ensureDeskSmallWindowsModule, appIcon: "deskPuzzle" },
    writingBell: { app: "accessories", load: window.AISystem6LazyLoader.ensureDeskSmallWindowsModule },
  };
  // Optional apps (plan ruling S17): the GPL games are pinned and reviewed like
  // every built-in, but they are not part of the desk a person first meets.
  // Their rows stay out until the person gets them in Get More; this browser
  // remembers that, so the table can be decided here, before anything is
  // drawn. apps.lock.json marks the same three `optional` and the contract
  // compares the lists. An App Store shell leaves them out altogether.
  const OPTIONAL_KEY = "ais6.optionalApps.v1";
  const optionalIds = Object.freeze(["doom", "micropolis", "openttd"]);
  const gotOptional = (() => {
    try {
      const stored = JSON.parse(localStorage.getItem(OPTIONAL_KEY) || "{}");
      return optionalIds.filter((id) => stored && typeof stored === "object" && stored[id]);
    } catch (error) {
      return [];
    }
  })();
  // iPhone and iPad: apps the writer switched off in Control Panel (ios-app-switches.js keeps
  // this copy of the switches; the in-process server keeps the record).
  function iosSwitchedOff() {
    if (window.AISystem6NativeShell?.platform !== "ios") return [];
    try {
      const off = JSON.parse(localStorage.getItem("ais6.appSwitches.v1") || "{}").off;
      return Array.isArray(off) ? off.filter((id) => typeof id === "string") : [];
    } catch (error) {
      return [];
    }
  }
  window.AISystem6OptionalApps = Object.freeze({
    key: OPTIONAL_KEY,
    ids: optionalIds,
    got: Object.freeze(gotOptional),
    // What is not on this desk now: not got here, or left out of the bundle.
    withheld: Object.freeze([...new Set([
      ...optionalIds.filter((id) => !gotOptional.includes(id)),
      ...(window.AISystem6NativeShell?.excludedApps || []),
      ...iosSwitchedOff(),
    ])]),
  });
  // The list may use the app id or the extracted folder id — CMF's differ
  // (`cmfStudio` vs `cmf-studio`) — so match both.
  window.AISystem6OptionalApps.withheld.forEach((app) => {
    for (const name in WINDOWS) {
      if (
        ((WINDOWS[name] as WindowAdmissionRow)).app === app
        || ((WINDOWS[name] as WindowAdmissionRow)).extracted === app
      ) delete WINDOWS[name];
    }
  });

  // User apps (plan step 6, ruling S6): the installed list and the row
  // builder live in the lazy app/features/user-apps.js. This table keeps only
  // the two eager hooks: where a user app's rows are inserted, and which
  // window an installer's id opens. The records go beside the frozen registry
  // in window.AISystem6UserWindowRecords, which window-registry.js reads.
  const USER_APP_ROWS: Map<string,string[]> = new Map();

  const textFor = (value: { en?: string; zh?: string; }|string|null): string => {
    if (value && typeof value === "object") {
      return currentLanguage === "en" ? String(value.en || value.zh || "") : String(value.zh || value.en || "");
    }
    return value == null ? "" : String(value);
  };

  /** Replace every user app row with the entries the lazy module built. */
  function admitUserAppEntries(entries: UserAppEntry[] = []) {
    for (const names of USER_APP_ROWS.values()) {
      for (const name of names) delete WINDOWS[name];
    }
    USER_APP_ROWS.clear();
    const records = window.AISystem6UserWindowRecords || (window.AISystem6UserWindowRecords = new Map());
    records.clear();
    for (const entry of entries) {
      if (!entry || typeof entry.id !== "string" || !entry.rows) continue;
      for (const [name, row] of Object.entries(entry.rows)) WINDOWS[name] = row;
      for (const [name, record] of Object.entries(entry.records || {})) records.set(name, record);
      USER_APP_ROWS.set(entry.id, Object.keys(entry.rows));
    }
    try {
      window.dispatchEvent(new CustomEvent("ai-system6:userapps", { detail: { apps: entries } }));
    } catch (error) {
      /* no CustomEvent in a bare VM; the rows are still admitted */
    }
  }

  /** The window to open for a user app id, or "" when it is not installed. */
  function windowForUserApp(id: string): string {
    if (!id) return "";
    for (const [name, row] of Object.entries(WINDOWS)) {
      if (row.userApp?.id === id && row.command) return name;
    }
    return "";
  }


  function windowRecord(name: string): WindowAdmissionRow|null {
    return WINDOWS[String(name || "")] || null;
  }

  // An admitted window repaints itself on the language switch through the render
  // function its own module installs. The names live here so the list of who has
  // to repaint is declared beside the window rather than in a chain inside the
  // status module — and a window that forgets it fails a contract instead of
  // leaving the old language on screen.
  function repaintHooks() {
    return (Object.values(WINDOWS).map((row) => row.repaint).filter(Boolean) as string[]);
  }

  // Commands that open something already in the table under another name, or a
  // window whose loader is not an application of its own: one id, one loader,
  // no second registration to forget.
  const ALIASES: Record<string,() => Promise<unknown>> = {
    "open-dictionary": window.AISystem6LazyLoader.ensureDictionaryHelpModule,
    "open-system-help": window.AISystem6LazyLoader.ensureDictionaryHelpModule,
    "open-sideask-pad": window.AISystem6LazyLoader.ensureSideAskPadModule,
    "open-docmap": ensureDocMapModule,
    // /go/disks: the folder, opened on its newest disk.
    "open-demo-disks-latest": window.AISystem6LazyLoader.ensureSharedProjectDisksIndexModule,
    // 交给 Clio…: ClioTalk, opened with the Finder's or an editor's document.
    "hand-to-clio": window.AISystem6LazyLoader.ensureClioTalkAgentModule,
  };

  // Every command the table admits: the windows' openers and the aliases that
  // share another window's loader. The availability map fills from this, so a
  // lazy command is answerable the moment its row exists. Built once at load,
  // because the map asks on every menu redraw.
  const COMMANDS = Object.freeze(([...new Set([
    ...Object.values(WINDOWS).map((row) => row.command),
    ...Object.keys(ALIASES),
  ].filter(Boolean))] as string[]));

  // The MultiFinder list names an admitted application exactly once; the map in
  // multi-finder.js spreads this instead of keeping its own copy of the names.
  //
  // A row may name either a literal (`multiFinder`, for a name that is the same
  // in every language — DOOM, OpenTTD) or a translation key (`multiFinderKey`,
  // for a name that is translated — 明文 / Plaintext). The key is resolved
  // through t() here, so the app switcher and the menu bar read the same string
  // the window's own title bar does instead of an English literal.
  function multiFinderLabels() {
    const labels: Record<string,string> = {};
    Object.values(WINDOWS).forEach((row) => {
      const label = row.multiFinderText
        ? textFor(row.multiFinderText)
        : row.multiFinderKey
          ? (typeof tr === "function" ? tr((row.multiFinderKey as string)) : "")
          : row.multiFinder;
      if (label && !labels[row.app]) labels[row.app] = label;
    });
    return labels;
  }

  // The Applications folder lists an admitted window once: the row it draws is
  // built from the same line that opens it, so a window cannot be listed and
  // not openable, or openable and unlisted. A user app's label and description
  // are its own strings (from the manifest), not a desk translation key.
  function applicationItems(group: string) {
    return Object.values(WINDOWS)
      .filter((row) => row.applicationGroup === group)
      .map((row) => ({
        name: row.appLabelText ? textFor(row.appLabelText) : tr((row.appLabel as string)),
        iconId: row.appIcon,
        ...(row.appIconClass ? { icon: row.appIconClass } : {}),
        action: row.command || row.appAction,
        type: "application",
        kind: tr("application"),
        ...(row.appDescTextKey ? { description: tr(row.appDescTextKey) } : row.appDescText ? { description: textFor(row.appDescText) } : {}),
        ...(row.appVersion ? { version: row.appVersion } : {}),
        ...(row.appIconSrc ? { iconSrc: row.appIconSrc } : {}),
      }));
  }

  // Command -> app_desc_* key, for the Applications folder's description line.
  function appDescriptionKeys() {
    const keys: Record<string,string> = {};
    Object.values(WINDOWS).forEach((row) => {
      if (row.appDesc && row.command) keys[row.command] = row.appDesc;
    });
    return keys;
  }

  // Soundscape's windows are the extracted app's frames; the player they drive
  // is the desk's own module, started when one of them opens (the module alone
  // starts nothing, so the Control Strip can load it without a poll).
  function ensureSoundscapePlayer() {
    return window.AISystem6LazyLoader.ensureSoundscapeModule()
      .then(() => window.AISystem6Soundscape?.ensureRuntime?.());
  }

  function openerEntries() {
    // Two windows can name the same command (Find File and Find Path are one
    // searcher), and registerLazyCommand throws on a duplicate id — the registry
    // is a registry, not a list. One entry per command, first window wins.
    const byCommand: Map<string,AdmissionOpenerEntry> = new Map();
    Object.entries(WINDOWS).forEach(([windowName, row]) => {
      // A user app's opener is the generic open-user-app action in actions.js;
      // it has no config loader to register.
      if (row.userApp) return;
      if (row.command && !byCommand.has(row.command)) {
        byCommand.set(row.command, { windowName, command: row.command, load: row.load });
      }
    });
    Object.entries(ALIASES).forEach(([command, load]) => {
      if (!byCommand.has(command)) byCommand.set(command, { windowName: "", command, load });
    });
    return [...byCommand.values()];
  }

  // Every opener is a lazy command: the first click runs the loader and the
  // module then registers the real handler (the pattern registerLazyCommand
  // documents). Called from actions.js, where the runtime exists.
  function registerOpeners() {
    openerEntries().forEach(({ command, load }) => {
      window.AISystem6Runtime?.registerLazyCommand?.(command, { ensure: load });
    });
  }

  // The window records the rows with an `api` declare. window-registry.js
  // merges them into its table; a name declared in both is a contract failure.
  function windowRecords() {
    const records: Record<string,AdmissionWindowRecord> = {};
    Object.entries(WINDOWS).forEach(([name, row]) => {
      // An extracted window (plan section 6) is loaded by the generic host,
      // which builds it from its app's manifest and attaches its frame each
      // time the window is shown, so its `attach` here has nothing to do. The
      // loader is set here, at window-registry.js's boot-time read, before
      // actions.js registers the openers that also read it.
      // `hostLoad` is a desk-side module the app's frame talks to (Soundscape's
      // player keeps playing while its window is closed); it loads before the
      // window, so the menu commands it owns are registered before the host
      // registers the manifest's (which skips an id that already has an owner).
      if (row.extracted) row.load = () => Promise.resolve(row.hostLoad?.())
        .then(() => ensureAppHost())
        .then((host) => (host as ({ ensure: (windowName: string) => unknown })).ensure(name));
      else if (!row.api) return;
      const attach = () => window[(row.api as keyof Window)]?.attach?.();
      records[name] = {
        app: row.app,
        builtByModule: true,
        ...(row.width ? { width: row.width } : {}),
        ...(row.centered ? { centered: true } : {}),
        lazy: { ensure: () => (row.load as (() => Promise<unknown>))(), attach, ...(row.appearance ? { appearanceAttach: attach } : {}) },
      };
    });
    return records;
  }

  // Phone roles are per application; `level` 2 lists only the immersive ones.
  function phoneApps(level: number = 1): string[] {
    return Object.values(WINDOWS)
      .filter((row) => (row.phone as number) >= (level as number))
      .map((row) => row.app);
  }

  // Window names carrying a frame flag: "tile" or "grow".
  function framedWindows(flag: string): string[] {
    return Object.keys(WINDOWS).filter((name) => (WINDOWS[name] as WindowAdmissionRow)[(flag as string)]);
  }

  return Object.freeze({
    admitUserAppEntries,
    applicationItems,
    framedWindows,
    phoneApps,
    windowForUserApp,
    windowRecords,
    appDescriptionKeys,
    repaintHooks,
    commands: COMMANDS,
    multiFinderLabels,
    registerOpeners,
    openerEntries,
    windowRecord,
    windows: () => Object.keys(WINDOWS),
  });
})() as typeof window.AISystem6Admissions);
