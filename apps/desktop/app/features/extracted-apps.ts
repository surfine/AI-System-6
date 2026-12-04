// @ts-check
// Extracted-app windows — what an admission row marked `extracted` becomes.
//
// An extracted app (internal/plans/APP-EXTRACTION-PLAN-2026-11-11.md section 6)
// is a pinned tree under /apps/<group>/ with an app.manifest.json. Its row in
// app-admissions.js keeps the desk's facts (app id, opener, labels, icon, phone
// role, frame flags) and names the group; everything else is read here from the
// manifest: the window's frame classes and title key, its menu sets (data in
// the shape AISystem6RegisterApplicationMenuSet takes), its menu and status
// strings, the capabilities its frame may ask the bridge for, and the
// `services` names it may call through service.request.
//
// The desk never reaches into the frame. Menu availability and check marks are
// what the app last pushed (menu.state); commands travel as menu.command; quit
// asks the app to flush (lifecycle.dispose) before the frame goes.
//
// Lazy, with app-bridge-host.js under one loader (config.js, ensureAppHost).
import { currentLanguage } from "../../app.ts";
import { getApplicationCommandRegistry } from "../core/actions.ts";
import { lazyScriptUrl, loadClassicScriptOnce, loadStylesheetOnce } from "../core/config.ts";
import { setStatus } from "../core/persistence-status.ts";

/** A place a group's save was kept before it was extracted (plan 2A.3). */
type LegacySource = { local: string; raw?: boolean } | { db: string; store: string; record: string };
/** State key → the legacy places it was kept, tried in order. */
type LegacySourceTable = Readonly<Record<string, readonly LegacySource[]>>;
/** One entry of a manifest window's menus (the shape AISystem6RegisterApplicationMenuSet takes). */
type ManifestMenuItem = { type?: string; action?: string; checkable?: boolean; hostMenu?: string; items?: ManifestMenuItem[]; [field: string]: unknown };
/** A menu item that runs a command. */
type ManifestActionItem = ManifestMenuItem & { action: string };
/** One window of an app.manifest.json (tooling/apps/lib.mjs checks it at pin and verify time). */
type ManifestWindow = {
  window: string;
  app?: string;
  entry: string;
  titleKey: string;
  windowClass?: string;
  paneClass?: string;
  frameClass?: string;
  statusClass?: string;
  allow?: unknown;
  size?: { width?: number | string; height?: number | string };
  status?: { loading?: string; failed?: string };
  capabilities?: string[];
  services?: string[];
  menus?: ManifestMenuItem[];
};
type AppManifest = { version: string; windows?: ManifestWindow[]; strings?: { en?: Record<string, string>; zh?: Record<string, string> } };
/** What the writer approved at install for an app from Get More. */
type UserAppApproval = { capabilities: string[]; services: string[] };
/** The admission row of an extracted window (core/app-admissions.js): `extracted` names the group. */
type ExtractedAdmissionRow = { app?: string; command?: string; extracted?: string; phone?: number; userApp?: UserAppApproval | null; [field: string]: unknown };
/** A reply the app gave to suspend (lifecycle.dispose / suspend-reply). */
type SuspendOutcome = { ok?: boolean; result?: { keepOpen?: boolean } | null } | null | undefined;
/** The bridge host's session for one frame (apps/desktop/app/windows/windows/app-bridge-host/host.ts). */
type BridgeSession = {
  status: string;
  suspend(options: { cause: string }): Promise<SuspendOutcome>;
  resume(): Promise<unknown>;
  command(action: string): unknown;
  commandAvailable(action: string): boolean;
  commandChecked(action: string): boolean;
  menuState(): { reasons?: Record<string, string> };
  emit(event: string, payload: Record<string, unknown>): void;
  dispose(): Promise<unknown>;
};
type BridgeAttachOptions = {
  frame: HTMLIFrameElement;
  windowEl: Element | null;
  groupId: string;
  appId: string;
  windowName: string;
  version: string;
  capabilities: string[];
  withhold: string[];
  services: string[];
  strings: NonNullable<AppManifest["strings"]>;
  phone: number;
  sandboxed: boolean;
  launch: unknown;
  openWindow: (target: string, session: BridgeSession, launch: unknown) => Promise<boolean>;
  onHost: (state: string) => void;
};
/** The bridge host as this module drives it (installed by features/app-bridge-host.js just before). */
type AppBridgeHost = NonNullable<Window["AISystem6AppBridgeHost"]> & {
  attach(options: BridgeAttachOptions): BridgeSession;
  importLegacyState(groupId: string, prefix: string): Promise<unknown>;
  importLegacySources(groupId: string, keys: LegacySourceTable): Promise<unknown>;
  broadcastLanguage(): void;
};
/** A window core/application-shell.js built: the pane it hands back. */
type ApplicationWindowElement = HTMLElement & { applicationPane?: Element | null };
/** core/application-shell.js, loaded with SHELL_SCRIPTS before any window is built. */
type ApplicationShell = {
  createWindow(options: {
    windowName: string;
    windowClass: string;
    labelledBy: string;
    titleKey: string;
    title: string;
    paneClass: string;
    statusClass?: string;
    statusHtml?: string;
  }): ApplicationWindowElement;
};
/** core/wasm-host-contract.js: the host honesty contract on the window element. */
type WasmHostContract = {
  apply?(win: Element | null, options: { kind: string; host: string; wasm: number; binary: number; fail: boolean; crash: boolean }): unknown;
};
/** One extracted window as this host keeps it. */
type FrameRecord = {
  groupId: string;
  windowName: string;
  entry: ManifestWindow | null;
  manifest: AppManifest | null;
  frame: HTMLIFrameElement | null;
  session: BridgeSession | null;
  statusKey: string;
  checks: Set<string>;
  userApp: UserAppApproval | null;
  ready?: Promise<FrameRecord>;
  suspended?: boolean;
  wakeHeld?: boolean;
};
/** One application's windows (one lifecycle and menu set per app). */
type AppOwner = { windows: string[]; registered: boolean };
/** The options a link hands an app in its welcome. */
type LinkLaunchOptions = { name?: unknown; blog?: unknown; set?: unknown; outfit?: unknown; backstage?: string };
/** The launch-intent fields linkLaunch reads (core/launch-intent.js parse). */
type LinkIntentFields = { launch?: { window?: unknown; name?: unknown; [field: string]: unknown } | null; blog?: unknown; set?: unknown; outfit?: unknown; [field: string]: unknown };
/** The desk's t() when it is installed (tr checks typeof before calling it). */
type GlobalWithT = typeof globalThis & { t: (key: string) => string };

(function initExtractedApps() {
  "use strict";
  if (window.AISystem6AppFrames) return;
  const host = (window.AISystem6AppBridgeHost as AppBridgeHost);

  // Saves an app kept in the desk origin's localStorage before it was
  // extracted, by group: copied once into ai-system-6-apps (plan 1A.3).
  const LEGACY_LOCAL_STORAGE = Object.freeze({ plaintext: "plaintext:" });
  // Saves kept under names of their own (plan 2A.3): state key → the legacy
  // places it was kept, tried in order. Copied once, key by key; left intact.
  const LEGACY_SOURCES: Readonly<Record<string, LegacySourceTable>> = Object.freeze({
    "tidal-letters": Object.freeze({
      // 潮汐信笺: the reader's own database (store `files`, record = key) and
      // its saved view; the long tail (`chunk/<year>`) is re-fetched.
      ui: [{ local: "ais6.aaronBlog.ui" }],
      "pack:manifest": [{ db: "ais6-aaron-blog", store: "files", record: "manifest" }],
      "pack:index": [{ db: "ais6-aaron-blog", store: "files", record: "index" }],
      "pack:search": [{ db: "ais6-aaron-blog", store: "files", record: "search" }],
      "pack:long": [{ db: "ais6-aaron-blog", store: "files", record: "long" }],
      "pack:rag": [{ db: "ais6-aaron-blog", store: "files", record: "rag" }],
      "pack:ragSha256": [{ db: "ais6-aaron-blog", store: "files", record: "ragSha256" }],
    }),
    "one-more-thing": Object.freeze({
      "tune:progress": [
        { db: "ai-system-6-one-more-tune", store: "progress", record: "state" },
        { local: "ai-system-6-one-more-tune-demo-v02" },
      ],
      "tune:clicker": [{ local: "ai-system-6-one-more-tune-clicker", raw: true }],
      "tune:backstage": [{ local: "ai-system-6-one-more-tune-backstage", raw: true }],
      "take:store": [{ local: "ai-system-6-one-more-take-v1" }],
    }),
    // CMF Studio: every device's recipe, as the desk window kept it.
    "cmf-studio": Object.freeze({ recipes: [{ local: "ai-system-6-cmf-studio-recipe" }] }),
    // Bonsai City / Rootline / Joyride: prefs and letters that lived in
    // localStorage before the group moved into ai-system-6-apps.
    "bonsai-city": Object.freeze({
      "joyride:pot-letters": [{ local: "ai-system6-pot-letters" }],
      // Old pot-world and Joyride shared one key; the port drains it under
      // letters-queue only (Joyride's own fallback still reads letters).
      "joyride:letters-queue": [{ local: "ai-system6-joyride-letters" }],
      "joyride:prefs": [{ local: "ai-system6-joyride-prefs" }],
      "joyride:scores": [{ local: "ai-system6-joyride-scores" }],
      "joyride:career": [{ local: "ai-system6-joyride-career" }],
      "joyride:last-town": [{ local: "ai-system6-joyride-last-town" }],
    }),
    // Endfield Terminal: the recent queries it kept in localStorage.
    "endfield-terminal": Object.freeze({
      recent: [{ local: "ai-system6-endfield-recent" }],
    }),
  });
  // window.open({ window, launch }): a launch for a sibling that is not yet
  // attached waits here until attach puts it on the welcome.
  const pendingLaunch = new Map<string, unknown>();
  // The iframe permissions a manifest window may ask for: a closed list.
  // tooling/apps/lib.mjs FRAME_PERMISSIONS refuses anything else at pin and
  // verify time; the extracted-app-host contract asserts the two lists agree.
  const FRAME_PERMISSIONS = Object.freeze(["fullscreen", "gamepad"]);
  // An app the writer installed through Get More runs in a sandboxed frame:
  // an opaque origin, so its own script cannot read the desk's DOM, globals,
  // IndexedDB, localStorage or cookie, and cannot navigate the desk. It still
  // scripts, downloads what it makes itself (files.export) and uses forms.
  // Deliberately absent: allow-same-origin (that would undo all of this),
  // allow-top-navigation(-by-user-activation), allow-popups, allow-modals,
  // allow-popups-to-escape-sandbox. A built-in keeps its reviewed same-origin
  // frame; apps/desktop/apps/ is unchanged.
  const USER_APP_SANDBOX = "allow-scripts allow-downloads allow-forms";
  const frameAllow = (entry: ManifestWindow) => String(entry?.allow || "").split(";").map((part) => part.trim())
    .filter((part, index, all) => FRAME_PERMISSIONS.includes(part) && all.indexOf(part) === index).join("; ");
  // A window's details bar (statusClass): class names only.
  const statusClasses = (entry: ManifestWindow) => String(entry?.statusClass || "").split(/\s+/).filter((name) => /^[a-z][a-z0-9-]*$/.test(name)).join(" ");
  // Desk modules an extracted window keeps host-side (never in the frame):
  // 潮汐信笺's assistant grounding and the ranking runtime it shares with
  // the public site's deploy.
  const COMPANION_SCRIPTS: Readonly<Record<string, readonly string[]>> = (Object.freeze({
    aaronBlog: Object.freeze(["app/shared/blog-rag-runtime.js", "app/core/aaron-blog-grounding.js"]),
  }));
  // What every extracted window needs from the desk before it is drawn: the
  // shared window shell, the host honesty contract, and the framed-window
  // rules it shares with the legacy game shells. Loaded here, not by the
  // boot-time loader, so the loader stays small.
  const SHELL_SCRIPTS = Object.freeze(["app/core/application-shell.js", "app/core/wasm-host-contract.js"]);
  const FRAME_STYLES = "styles.extracted-apps.css";

  const manifests = new Map<string, Promise<AppManifest>>();
  const frames = new Map<string, FrameRecord>();
  // One application may own several windows (One More Tune and its film):
  // the runtime application, its lifecycle and its menu set are registered
  // once per app, and reach every window of it.
  const apps = new Map<string, AppOwner>();
  const launchConsumed = new Set<string>();

  const tr = (key: string): string => (typeof ((globalThis as GlobalWithT)).t === "function" ? ((globalThis as GlobalWithT)).t(key) : (window.AISystem6I18n?.t?.(key) ?? key));
  const admission = (windowName: string) => (window.AISystem6Admissions?.windowRecord?.(windowName) as ExtractedAdmissionRow | null | undefined) || null;
  const windowEl = (windowName: string) => document.querySelector<ApplicationWindowElement>(`[data-window="${windowName}"]`);
  const versioned = (path: string) => (typeof lazyScriptUrl === "function" ? lazyScriptUrl(path) : path);

  function manifestFor(groupId: string): Promise<AppManifest> {
    const known = manifests.get(groupId);
    if (!known) {
      const pending = fetch(versioned(`apps/${groupId}/app.manifest.json`))
        .then((response): Promise<AppManifest> => {
          if (!response.ok) throw new Error(`apps/${groupId}/app.manifest.json answered ${response.status}`);
          return response.json();
        });
      pending.catch(() => manifests.delete(groupId));
      manifests.set(groupId, pending);
      return pending;
    }
    return known;
  }

  // Manifest strings join the language tables the way a lazy module's own
  // strings do, so menus and the title resolve through t() and repaint with
  // the desk's language switch.
  function installStrings(manifest: AppManifest): void {
    const strings = manifest.strings || {};
    Object.assign((window.AISystem6TranslationsEn ||= {}), strings.en || {});
    Object.assign((window.AISystem6TranslationsZh ||= {}), strings.zh || {});
  }

  function setFrameStatus(record: FrameRecord, key: string | undefined): void {
    const previous = record.statusKey;
    record.statusKey = key || "";
    const bar = windowEl(record.windowName)?.querySelector("[data-extracted-status]");
    if (bar) bar.textContent = key ? tr(key) : "";
    if (typeof setStatus !== "function") return;
    if (key) setStatus(tr(key), { windowName: record.windowName });
    else if (previous) setStatus("");
  }

  function onHost(record: FrameRecord, state: string): void {
    // Same-origin static page, no Wasm engine: the shared honesty contract,
    // with fail never overwritten by a later success (the bridge enforces it).
    (window.AISystem6WasmHostContract as WasmHostContract | undefined)?.apply?.(windowEl(record.windowName), {
      kind: record.windowName, host: state, wasm: 0, binary: 0, fail: true, crash: true,
    });
    if (state === "loading") setFrameStatus(record, record.entry?.status?.loading);
    else if (state === "fail" || state === "crash") {
      releaseWake(record);
      setFrameStatus(record, record.entry?.status?.failed);
    } else if (state === "ready") {
      setFrameStatus(record, "");
      if (!record.suspended) holdWake(record);
    }
  }

  // Capability `wake`: one desk wake-lock holder per window, balanced on the
  // same suspend/resume/ready/fail/teardown edges that already flip the frame.
  function wakeHolderId(record: FrameRecord): string {
    return `extracted:${record.windowName}`;
  }
  function canWake(record: FrameRecord): boolean {
    return (record.entry?.capabilities || []).includes("wake");
  }
  function holdWake(record: FrameRecord): void {
    if (!canWake(record) || record.wakeHeld) return;
    record.wakeHeld = true;
    window.AISystem6WebPlatform?.holdScreenWakeLock?.(wakeHolderId(record));
  }
  function releaseWake(record: FrameRecord): void {
    if (!record.wakeHeld) return;
    record.wakeHeld = false;
    window.AISystem6WebPlatform?.releaseScreenWakeLock?.(wakeHolderId(record));
  }

  // Away from the user: closed (close box, File → Close, ⌘W), hidden with its
  // application, collapsed to the title bar, or minimised. The app is told
  // once per departure (suspend) and once per return (resume), whichever
  // path took the window away, so nothing plays or ticks behind it.
  function windowAway(windowName: string): boolean {
    const win = windowEl(windowName);
    return !win || ["is-hidden", "is-app-hidden", "is-collapsed", "is-minimized"].some((name) => win.classList.contains(name));
  }
  // cause "close" (close box / File → Close / ⌘W) may be asked even when the
  // frame is already away, so the app can refuse with keepOpen; "away" is once.
  async function suspendFrame(record: FrameRecord, cause: string = "away"): Promise<SuspendOutcome> {
    if (record.session?.status !== "ready") return null;
    if (record.suspended && cause !== "close") return null;
    if (!record.suspended) {
      record.suspended = true;
      releaseWake(record);
    }
    return record.session.suspend({ cause });
  }
  async function resumeFrame(record: FrameRecord): Promise<void> {
    if (!record.suspended) return;
    record.suspended = false;
    if (record.session?.status === "ready") {
      holdWake(record);
      await record.session.resume();
    }
  }
  // The close paths wait for the app's reply (up to the bridge's grace
  // period) before the window goes: a city is written, a loop is stopped.
  // keepOpen (only for cause close) leaves the window as it was and resumes.
  // window.AISystem6WindowManager.closeWindow in window-manager.js asks this for an extracted window.
  async function beforeClose(windowName: string): Promise<boolean> {
    const record = frames.get(windowName);
    if (!record) return true;
    // A window closed while it was already away (collapsed, minimised) and
    // refused goes back to being away, not to running behind its title bar.
    const wasAway = record.suspended;
    const outcome = await suspendFrame(record, "close");
    if (outcome?.ok && outcome.result?.keepOpen === true) {
      if (!wasAway) await resumeFrame(record);
      return false;
    }
    return true;
  }

  function availability(record: FrameRecord, action: string): { available: boolean; reason: string } {
    const win = windowEl(record.windowName);
    if (!win || win.classList.contains("is-hidden")) return { available: false, reason: "balloon_disabled_menu_host_window" };
    const session = record.session;
    if (session?.commandAvailable(action)) return { available: true, reason: "" };
    return { available: false, reason: session?.menuState().reasons?.[action] || "balloon_disabled_menu_context" };
  }

  const isActionItem = (item: ManifestMenuItem): item is ManifestActionItem => item.type === "item" && Boolean(item.action);
  function menuActions(menus: ManifestMenuItem[] | undefined, out: ManifestActionItem[] = []): ManifestActionItem[] {
    (menus || []).forEach((item) => {
      if (Array.isArray(item.items)) menuActions(item.items, out);
      if (isActionItem(item)) out.push(item);
    });
    return out;
  }

  // The admission row names the group; the manifest says the rest.
  async function ensure(windowName: string): Promise<FrameRecord | undefined> {
    if (frames.has(windowName)) return frames.get(windowName)?.ready;
    const groupId = admission(windowName)?.extracted;
    if (!groupId) throw new Error(`${windowName} is not an extracted window`);
    const record: FrameRecord = { groupId, windowName, entry: null, manifest: null, frame: null, session: null, statusKey: "", checks: new Set(), userApp: admission(windowName)?.userApp || null };
    record.ready = (async () => {
      const [manifest] = await Promise.all([
        manifestFor(groupId),
        ...SHELL_SCRIPTS.map((src) => loadClassicScriptOnce(src)),
        ...(COMPANION_SCRIPTS[windowName] || []).map((src) => loadClassicScriptOnce(src)),
        loadStylesheetOnce(FRAME_STYLES),
      ]);
      const entry = (manifest.windows || []).find((candidate) => candidate.window === windowName);
      if (!entry) throw new Error(`apps/${groupId} has no window ${windowName}`);
      record.manifest = manifest;
      record.entry = entry;
      installStrings(manifest);
      const row: ExtractedAdmissionRow = admission(windowName) || {};
      const appId = entry.app || row.app || windowName;

      if (!windowEl(windowName)) {
        const win = window.AISystem6ApplicationShell.createWindow({
          windowName,
          // The desk styles every framed window, pane, details bar and frame
          // by these generic classes; a manifest adds its own beside them.
          windowClass: `${entry.windowClass || `${windowName}-window`} extracted-app-window`,
          labelledBy: `${windowName}-title`,
          titleKey: entry.titleKey,
          title: tr(entry.titleKey),
          paneClass: `${entry.paneClass || `${windowName}-pane`} extracted-app-pane`,
          // A window the manifest gives a details bar shows its status there
          // as well as on the desk's status line (the legacy game windows did).
          ...(statusClasses(entry) ? {
            statusClass: `${statusClasses(entry)} extracted-app-status`,
            statusHtml: '<span class="extracted-app-status-text" data-extracted-status role="status" aria-live="polite"></span>',
          } : {}),
        });
        // The manifest's size is the window's preferred size; the desk's
        // frame rules (the viewport cap, the phone shell) still decide.
        const size = entry.size || {};
        if (size.width) win.style.setProperty("--extracted-app-width", String(size.width));
        if (size.height) win.style.setProperty("--extracted-app-height", String(size.height));
      }
      onHost(record, "idle");
      // Shown again after a quit: the frame comes back with the window. A
      // window that is hidden (its close box, ⌘W) is suspended, so nothing
      // plays behind a closed window, and resumed when it is shown again.
      if (typeof MutationObserver === "function") {
        let hidden = windowAway(windowName);
        new MutationObserver(() => {
          const win = windowEl(windowName);
          if (!win) return;
          const nowHidden = windowAway(windowName);
          if (!win.classList.contains("is-hidden") && !record.frame) attach(windowName);
          else if (nowHidden !== hidden) void (nowHidden ? suspendFrame(record) : resumeFrame(record));
          hidden = nowHidden;
        }).observe((windowEl(windowName) as ApplicationWindowElement), { attributes: true, attributeFilter: ["class"] });
      }

      const owner: AppOwner = apps.get(appId) || { windows: [], registered: false };
      apps.set(appId, owner);
      owner.windows.push(windowName);
      // A menu entry { id, hostMenu: "window" } is the desk's own Window menu:
      // it is the desk's data (labels, layout commands), so the manifest only
      // says where it goes. A window that does not declare it gets none.
      const deskMenus: Record<string,() => unknown> = { window: () => window.AISystem6MenuInternals?.windowMenu?.() };
      if (Array.isArray(entry.menus)) {
        window.AISystem6RegisterApplicationMenuSet?.(appId, entry.menus
          .map((menu) => (menu?.hostMenu ? deskMenus[menu.hostMenu]?.() : menu))
          .filter(Boolean));
      }
      menuActions(entry.menus).forEach((item) => {
        if (item.checkable) record.checks.add(item.action);
        // Desk verbs in the set (Close) are the desk's own commands, whether
        // a runtime command or one of the desk's action handlers.
        if (window.AISystem6Runtime?.getCommand?.(item.action)) return;
        if (typeof getApplicationCommandRegistry === "function" && getApplicationCommandRegistry().has(item.action)) return;
        window.AISystem6Runtime?.registerCommand?.(item.action, {
          handler: () => record.session?.command(item.action),
          isAvailable: () => availability(record, item.action).available,
          unavailableReason: () => availability(record, item.action).reason,
        });
      });

      if (!owner.registered) {
        owner.registered = true;
        const each = (fn: (name: string, other?: FrameRecord) => unknown): Promise<unknown[]> => Promise.all(owner.windows.map((name) => fn(name, frames.get(name))));
        window.AISystem6ApplicationRegistry?.registerApplicationLifecycle?.(appId, {
          onSuspend: () => each((name, other) => other && suspendFrame(other)),
          onResume: () => each((name, other) => other && !windowAway(name) && resumeFrame(other)),
          onDispose: () => each((name) => quit(name)),
        });
        window.AISystem6Runtime?.registerApplication({
          id: appId,
          windowName,
          mount: () => attach(windowName),
          restore: () => attach(windowName),
          commands: row.command
            ? {
              [String(row.command)]: {
                // A window restored at boot attached before the link's intent
                // module loaded, so its welcome had no launch. The link's own
                // open command hands it over now, as launch.changed.
                handler: () => {
                  const link = frames.get(windowName)?.session ? linkLaunch(windowName) : null;
                  return link ? deliverLaunch(windowName, link) : window.AISystem6WindowManager.openWindow(windowName);
                },
                isAvailable: () => true,
              },
            }
            : {},
        });
      }
      return record;
    })();
    frames.set(windowName, record);
    record.ready.catch(() => frames.delete(windowName));
    return record.ready;
  }

  // One copy of the legacy saves before the app first reads its state.
  // Sources then stores, never in parallel: each importer read-then-writes
  // `_import`, so a concurrent pair would erase the other's half and the next
  // attach would import again (a city the new app deleted comes back).
  // The windows of a group can attach together (a restore opens them all), so
  // one import per group is in flight at a time and every attach waits on it.
  const legacyImports = new Map<string, Promise<unknown>>();
  function legacyImport(groupId: string): Promise<unknown> {
    const inFlight = legacyImports.get(groupId);
    if (!inFlight) {
      const started = importLegacy(groupId).finally(() => legacyImports.delete(groupId));
      legacyImports.set(groupId, started);
      return started;
    }
    return inFlight;
  }
  async function importLegacy(groupId: string): Promise<unknown> {
    const prefix = (LEGACY_LOCAL_STORAGE as Record<string, string>)[groupId];
    if (prefix) return host.importLegacyState(groupId, prefix).catch(() => null);
    const keys = LEGACY_SOURCES[groupId];
    if (keys) await host.importLegacySources(groupId, keys).catch(() => null);
  }

  // A link that named this window (?launch=…): its options, handed to the
  // app once in the welcome as intent "link".
  function linkLaunch(windowName: string): { intent: string; items: unknown[]; receiptId: string; options: LinkLaunchOptions } | null {
    if (launchConsumed.has(windowName)) return null;
    const search = String(window.location?.search || "");
    const intent: LinkIntentFields = window.AISystem6LaunchIntent?.parse?.(search) || {};
    const launch = intent.launch;
    if (!launch || launch.window !== windowName) return null;
    launchConsumed.add(windowName);
    const backstage = new URLSearchParams(search).get("backstage");
    const options: LinkLaunchOptions = { name: launch.name };
    if (intent.blog) options.blog = intent.blog;
    if (intent.set) options.set = intent.set;
    if (intent.outfit) options.outfit = intent.outfit;
    if (backstage === "1" || backstage === "0") (options).backstage = backstage;
    return { intent: "link", items: [], receiptId: "", options };
  }

  // Deliver a launch to an extracted window: welcome on first open, or
  // launch.changed when the frame is already up. Pending is cleared on
  // delivery and on failure so a later, unrelated open never inherits it.
  async function deliverLaunch(target: string, launch: unknown): Promise<boolean> {
    const existing = frames.get(target);
    if (existing?.frame && existing.session) {
      if (launch !== undefined && launch !== null) existing.session.emit("launch.changed", { launch });
      if (typeof window.AISystem6WindowManager.openWindow === "function") await window.AISystem6WindowManager.openWindow(target);
      return true;
    }
    if (launch !== undefined) pendingLaunch.set(target, launch);
    try {
      await ensure(target);
      if (typeof window.AISystem6WindowManager.openWindow === "function") await window.AISystem6WindowManager.openWindow(target);
    } catch (error) {
      pendingLaunch.delete(target);
      throw error;
    }
    // No session yet: the frame is still being built, and attach() takes the
    // pending launch into its welcome. Dropping it here would lose it.
    const live = frames.get(target);
    if (!live?.session) return true;
    if (pendingLaunch.has(target)) {
      const left = pendingLaunch.get(target);
      pendingLaunch.delete(target);
      if (left != null) live.session.emit("launch.changed", { launch: left });
    }
    return true;
  }

  // window.open from an app: only a window of the same app's manifest.
  // `launch` reaches the opened window's welcome, or launch.changed when
  // that window is already open (plan 5.5).
  async function openSibling(record: FrameRecord, target: string, launch: unknown): Promise<boolean> {
    const sibling = (record.manifest?.windows || []).some((candidate) => candidate.window === target);
    if (!sibling || admission(target)?.extracted !== record.groupId) return false;
    return deliverLaunch(target, launch);
  }

  // Desk-made open (bridge host, not an app's window.open): any admitted
  // extracted window, launch unchanged — no app-launch filter, no project
  // file grants. Micropolis → Bonsai City uses this with { micropolisRecordId }.
  async function openWithLaunch(target: string, launch: unknown): Promise<boolean> {
    if (!admission(target)?.extracted) return false;
    return deliverLaunch(target, launch);
  }

  function attach(windowName: string): void {
    const record = frames.get(windowName);
    const pane = windowEl(windowName)?.applicationPane || windowEl(windowName)?.querySelector(".window-pane");
    if (!record?.entry || !record.manifest || !pane) return;
    if (record.frame && pane.contains(record.frame)) return;
    const { entry, manifest, groupId } = record;
    const frame = document.createElement("iframe");
    frame.className = `${entry.frameClass || ""} extracted-app-frame`.trim();
    frame.title = tr(entry.titleKey);
    frame.setAttribute("width", "100%");
    frame.setAttribute("height", "100%");
    frame.setAttribute("frameborder", "0");
    if (frameAllow(entry)) frame.setAttribute("allow", frameAllow(entry));
    // Only an app admitted from installed.json is sandboxed; the eleven
    // built-ins are pinned and reviewed and keep their frame exactly.
    const sandboxed = Boolean(record.userApp);
    if (sandboxed) frame.setAttribute("sandbox", USER_APP_SANDBOX);
    pane.textContent = "";
    record.frame = frame;
    record.suspended = false;
    record.wakeHeld = false;
    const launch = pendingLaunch.has(windowName) ? pendingLaunch.get(windowName) : linkLaunch(windowName);
    pendingLaunch.delete(windowName);
    // A user app reaches the bridge with only what the writer approved at
    // install. The manifest may ask for more; anything outside the approved
    // list is withheld here, and the host refuses the call as not-permitted.
    const declaredCapabilities = Array.isArray(entry.capabilities) ? entry.capabilities.map(String) : [];
    const declaredServices: string[] = Array.isArray(entry.services) ? entry.services.map(String) : [];
    const approved = record.userApp;
    const capabilities = approved
      ? declaredCapabilities.filter((name) => approved.capabilities.includes(name))
      : declaredCapabilities;
    const withhold = approved
      ? declaredCapabilities.filter((name) => !approved.capabilities.includes(name))
      : [];
    const services = approved
      ? declaredServices.filter((name) => approved.services.includes(name))
      : declaredServices;
    record.session = host.attach({
      frame,
      windowEl: windowEl(windowName),
      groupId,
      appId: entry.app || windowName,
      windowName,
      version: manifest.version,
      capabilities,
      withhold,
      // Service names beside capabilities in the window's manifest entry.
      services,
      strings: manifest.strings || {},
      phone: admission(windowName)?.phone || 0,
      // The host must answer an opaque-origin frame by source identity, and
      // post its welcome (and refusals) with target origin "*": a browser
      // drops a specific-origin message to an opaque-origin window.
      sandboxed,
      launch,
      openWindow: (target: string, _session: BridgeSession, nextLaunch: unknown) => openSibling(record, target, nextLaunch),
      onHost: (state: string) => { if (record.frame === frame) onHost(record, state); },
    });
    pane.appendChild(frame);
    const language = typeof currentLanguage === "string" && currentLanguage === "en" ? "en" : "zh";
    legacyImport(groupId).then(() => {
      if (record.frame !== frame) return;
      frame.src = `apps/${groupId}/${entry.entry}?v=${encodeURIComponent(manifest.version)}&lang=${language}`;
    });
  }

  async function quit(windowName: string): Promise<void> {
    const record = frames.get(windowName);
    const frame = record?.frame;
    if (!record || !frame) return;
    const session = record.session;
    releaseWake(record);
    record.frame = null;
    record.session = null;
    record.suspended = false;
    await session?.dispose();
    frame.remove();
    const pane = windowEl(windowName)?.applicationPane;
    if (pane && !pane.querySelector("iframe")) pane.textContent = "";
    setFrameStatus(record, "");
  }

  // The desk's language switch rewrites <html lang> (applyLanguage); watching
  // it keeps the repaint out of the boot-time admission table.
  function repaintLanguage() {
    frames.forEach((record) => {
      if (!record.entry) return;
      if (record.frame) record.frame.title = tr(record.entry.titleKey);
      setFrameStatus(record, record.statusKey);
    });
    host.broadcastLanguage();
  }
  if (typeof MutationObserver === "function") {
    new MutationObserver(repaintLanguage).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  }

  window.AISystem6AppFrames = Object.freeze({
    ensure,
    attach,
    quit,
    openWithLaunch,
    isLoaded: (windowName: string) => !!frames.get(windowName)?.frame,
    beforeClose,
    framePermissions: FRAME_PERMISSIONS,
    userAppSandbox: USER_APP_SANDBOX,
    // Contracts read the real tables / path (not copies of the specs).
    legacySources: LEGACY_SOURCES,
    legacyImport,
    session: (windowName: string) => frames.get(windowName)?.session || null,
    // window-manager.js asks this for a row marked data-app-check.
    checked: (action: string) => [...frames.values()].some((record) => record.checks.has(action) && record.session?.commandChecked(action) === true),
  });
})();
