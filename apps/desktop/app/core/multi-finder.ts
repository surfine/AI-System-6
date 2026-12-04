// @ts-check
// MultiFinder app state and menu.
//
// Loaded before window-manager.js; functions are called after all
// classic-script modules and app.js have initialized.

import { assignMultiFinderSwitcherHintSeen, assignRuntimeEnvironment, assignStartupEnvironment, assignStartupOpenMode, getCurrentTheme, runtimeEnvironment, sideAskAnchorOwnerAppId, startupEnvironment, startupOpenMode } from "../../app.ts";
import { normalizeStartupOpenMode, syncStartupOpenOptions } from "./desktop-runtime.ts";
import { html } from "./strings.ts";
import { getActionAvailability, invalidateMenuActionCache, isWindowPinned, nextWindowLayerZ, phoneViewportQuery, releaseOrphanedMiniwindows, restoreMinimizedWindow, setWindowLayerZ, updateMenuState, updateQuickDraftFocusChrome, windowFocusRank } from "./window-manager.ts";
import { syncWorkspaceDesktopIcon, workspaceProfile, workspaceProfileWriting, writingStudioOwnedWindowNames } from "./workspace-profile.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { renderProjectSwitcher } from "../features/project-disk.ts";
import { setStatus } from "./persistence-status.ts";
import { isTeachTextManuscriptRole } from "../windows/windows/teachtext/window.ts";
import { tr } from "./config.ts";

/** One application MultiFinder lists: its menu-bar name and the windows it has opened. */
export type RunningApp={ id: string; label: string; windows: Set<string>; lastWindowName: string; };
/** Window browse's visibility vocabulary: never flattened to a boolean. */
export type WindowPresentation="closed"|"app-hidden"|"minimized"|"slide-hidden"|"collapsed"|"open";
/** One row of window browse: a live window's identity, title and state. */
type WindowBrowseEntry={ name: string; instance: string|undefined; appId: string; appLabel: string; title: string; state: WindowPresentation; pinned: boolean; focusRank: number; };
/** The ⌘` walk's snapshot: the application, its window elements, and the cursor. */
type WindowWalk={ appId: string; names: HTMLElement[]; index: number; };

export var activeAppId = "finder";
export var menuOwnerAppId = "finder";
export const runningApps = new Map<string,RunningApp>();
export const hiddenAppIds = new Set<string>();
export const nonQuittableAppIds = new Set(["finder", "system"]);
export const finderModeForegroundAppIds = new Set(["finder", "system", "accessories"]);

/** The foreground application's menu-bar name, read by id. */
export const multiFinderAppLabels: Record<string,string> = {
  finder: "Finder",
  writingStudio: "Writing Studio",
  quickDraft: "Quick Draft",
  lightroom: "Text Lightroom",
  teachText: "TeachText",
  clioTalk: "ClioTalk",
  searcher: "Searcher",
  reader: "Reader",
  endfield: "Endfield Terminal",
  docMap: "DocMap",
  scrapbook: "Scrapbook",
  accessories: "Accessories",
  system: "System",
  // The admitted applications name themselves once, in app/core/app-admissions.js.
  ...(window.AISystem6Admissions?.multiFinderLabels?.() as Record<string, string> | undefined),
};

// Which application owns a window is declared once, in
// core/window-registry.js, along with everything else a window is.

export function resolvedWindowAppId(name: string|undefined): string {
  if (
    workspaceProfile === workspaceProfileWriting
    && (
      (name !== undefined && writingStudioOwnedWindowNames.has(name))
      || (
        name === "teachText"
        && typeof isTeachTextManuscriptRole === "function"
        && isTeachTextManuscriptRole()
      )
    )
  ) {
    return "writingStudio";
  }
  return window.AISystem6WindowRegistry.registeredWindowAppId(name);
}

export function getWindowAppId(winOrName: string|HTMLElement|null|undefined): string {
  const win = typeof winOrName === "string" ? AISystem6WindowManager.getWindow(winOrName) : winOrName;
  const name = typeof winOrName === "string" ? winOrName : win?.dataset.window;
  const resolved = resolvedWindowAppId(name);
  if (resolved === "writingStudio" || win?.dataset.app === "writingStudio") return resolved;
  return win?.dataset.app || resolved;
}

export function syncWorkspaceAppOwnership() {
  // Managed windows only: a `.window` with no data-window was never opened by
  // the manager. Theme Lab shows real windows as specimens so the era paints
  // them, and a sweep that hides or re-frames one empties the board.
  document.querySelectorAll<HTMLElement>(".window[data-window]").forEach((win) => {
    const name = win.dataset.window || "";
    const nextAppId = resolvedWindowAppId(name);
    if (win.dataset.app === nextAppId) return;
    forgetWindowFromRunningApps(name);
    win.dataset.app = nextAppId;
    if (!win.classList.contains("is-hidden")) ensureRunningApp(nextAppId, name);
  });
}

// Mac OS X has no single-application mode, and its Dock exists to switch
// between applications that are all running. So while an appearance shows its
// Dock (on a desk wide enough to draw it), the desk runs as MultiFinder
// whatever the startup setting says; the setting still governs the Classic
// appearances and a hidden Dock (owner decision, 2026-10-09).
export function dockKeepsMultiFinder() {
  try {
    if (window.AISystem6Theme?.hasCapability?.("dock") !== true) return false;
    if (window.AISystem6WindowMinimize?.dockVisible?.() !== true) return false;
    return !window.matchMedia?.(phoneViewportQuery)?.matches;
  } catch {
    return false;
  }
}

// System 7 folded MultiFinder into the system: from then on every Mac, and
// NeXTSTEP and Mac OS X, multitask with no single-Finder mode. Only System 6
// (the classic appearance) keeps the Finder / MultiFinder choice.
export function eraOffersSingleFinder() {
  try {
    return window.AISystem6Theme?.getCurrentTheme?.() === "classic";
  } catch {
    return true;
  }
}

export function isMultiFinderMode() {
  return !eraOffersSingleFinder() || runtimeEnvironment !== "finder" || dockKeepsMultiFinder();
}

// The menus that read the mode are drawn once; redraw them when showing or
// hiding the Dock, or changing appearance, turns the multitasking on or off.
export let dockMultiFinderShown: boolean|null = null;
export function syncDockMultiFinder() {
  const next = isMultiFinderMode();
  if (next === dockMultiFinderShown) return;
  dockMultiFinderShown = next;
  if (typeof renderMultiFinderMenu === "function") renderMultiFinderMenu();
  if (typeof updateMenuState === "function") updateMenuState();
  if (typeof syncWorkspaceDesktopIcon === "function") syncWorkspaceDesktopIcon();
}
document.addEventListener("ai-system6-themechange", syncDockMultiFinder);
document.addEventListener("ai-system6-dockchange", syncDockMultiFinder);

export async function setFinderEnvironment(mode: unknown, { persistStartup = true, announce = true }: { persistStartup?: boolean; announce?: boolean; [member: string]: unknown; } = {}): Promise<boolean> {
  const nextEnvironment = mode === "multifinder" ? "multifinder" : "finder";
  if (runtimeEnvironment === nextEnvironment && (!persistStartup || startupEnvironment === nextEnvironment)) return true;
  const previous = { runtimeEnvironment, startupEnvironment, startupOpenMode };
  assignRuntimeEnvironment( nextEnvironment);
  if (persistStartup) {
    assignStartupEnvironment( nextEnvironment);
    assignStartupOpenMode( normalizeStartupOpenMode(startupOpenMode, startupEnvironment));
    syncStartupOpenOptions(startupEnvironment);
  }
  if (nextEnvironment === "multifinder" && previous.runtimeEnvironment !== nextEnvironment) {
    assignMultiFinderSwitcherHintSeen( false);
  }
  releaseOrphanedMiniwindows();
  renderMultiFinderMenu();
  if (typeof updateQuickDraftFocusChrome === "function") updateQuickDraftFocusChrome();
  if (typeof updateMenuState === "function") updateMenuState();
  if (typeof renderProjectSwitcher === "function") renderProjectSwitcher();
  const saved = await window.AISystem6DeskState.saveDeskState();
  if (!saved) {
    assignRuntimeEnvironment( previous.runtimeEnvironment);
    assignStartupEnvironment( previous.startupEnvironment);
    assignStartupOpenMode( previous.startupOpenMode);
    renderMultiFinderMenu();
    if (typeof updateQuickDraftFocusChrome === "function") updateQuickDraftFocusChrome();
    if (typeof updateMenuState === "function") updateMenuState();
    return false;
  }
  if (announce && typeof setStatus === "function") {
    setStatus(tr(nextEnvironment === "multifinder" ? "finder_environment_multifinder_set" : "finder_environment_finder_set"));
  }
  return true;
}

export function isFinderModeSingleTaskApp(appId: string|null|undefined): boolean {
  return !!appId && !finderModeForegroundAppIds.has(appId);
}

export function isSideAskPairApp(appId: string|null|undefined): boolean {
  return appId === "clioTalk" || appId === sideAskAnchorOwnerAppId;
}

export function canUseSideAsk() {
  return !isMultiFinderMode();
}

export function ensureRunningApp(appId: string|null|undefined, windowName: string = ""): RunningApp|null {
  if (!appId) return null;
  const existing: RunningApp = runningApps.get(appId) || {
    id: appId,
    label: (multiFinderAppLabels as Record<string, string>)[appId] || appId,
    windows: new Set<string>(),
    lastWindowName: "",
  };
  if (windowName) {
    existing.windows.add(windowName);
    existing.lastWindowName = windowName;
  }
  runningApps.set(appId, existing);
  return existing;
}

export function forgetWindowFromRunningApps(windowName: string|undefined): void {
  runningApps.forEach((app) => {
    if (windowName !== undefined) app.windows.delete(windowName);
  });
}

export function visibleWindowsForApp(appId: string): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(".window[data-window]:not(.is-hidden):not(.is-app-hidden):not(.is-minimized)"))
    .filter((win) => getWindowAppId(win) === appId);
}

export function foregroundVisibleWindows(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(".window[data-window]:not(.is-hidden):not(.is-app-hidden):not(.is-minimized)"))
    .filter((win) => !hiddenAppIds.has(getWindowAppId(win)));
}

export function windowsForApp(appId: string|undefined): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(".window[data-window]"))
    .filter((win) => getWindowAppId(win) === appId);
}

export function getRunningApps() {
  ensureRunningApp("finder");
  return Array.from(runningApps.values())
    .filter((app) => app.id !== "accessories" && app.id !== "system")
    .map((app) => ({
      ...app,
      windowCount: app.windows.size,
      hidden: hiddenAppIds.has(app.id),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function activeAppLabel() {
  return (multiFinderAppLabels as Record<string, string>)[activeAppId] || activeAppId || "Finder";
}

// Whose menu bar is this. The appearance registry owns the answer; see the
// menuBarModel comment in app/core/theme-registry.js. Classic falls back to the
// System 6 model, which is what the bar is before a theme has been applied.
export function menuBarModel() {
  return window.AISystem6Theme?.getMenuBarModel?.() || "application-owned";
}

export function usesApplicationOwnedMenuBar() {
  return menuBarModel() !== "system-owned";
}

// System 7 through Mac OS 9: the bar is still the application's, but the right
// end drops the Application menu instead of paging (owner, 2026-10-08).
export function usesApplicationMenuSwitcher() {
  return menuBarModel() === "application-menu";
}

// The list of open applications, with a check mark on the current one. In
// System 6 this belongs at the bottom of the Apple menu, which is where
// MultiFinder put it; from System 7 on it is what the right-end control is
// for, and in the Mac OS X eras that control is also the way to switch
// applications on a keyboard, on a phone, and whenever the era's Dock is
// switched off or has not shipped.
export function runningApplicationRows() {
  const rows: HTMLElement[] = [];
  const apps = getRunningApps();
  if (!apps.length) {
    const empty = document.createElement("button");
    empty.type = "button";
    empty.disabled = true;
    empty.className = "multifinder-empty";
    empty.textContent = typeof tr === "function" ? tr("no_running_apps") : "No running applications";
    return [empty];
  }
  apps.forEach((app) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.switchApp = app.id;
    button.className = `multifinder-app${app.id === activeAppId ? " is-current" : ""}${app.hidden ? " is-app-hidden" : ""}`;
    button.innerHTML = html`
      <span class="multifinder-mark">${app.id === activeAppId ? "✓" : ""}</span>
      <span>${app.label}</span>
      <small>${app.windowCount}</small>
    `;
    rows.push(button);
  });
  // The Window menu carries this verb in the eras that have one; see
  // windowMenuOwnsWindowVerbs above.
  if (!windowMenuOwnsWindowVerbs()) {
    rows.push(document.createElement("hr"));
    rows.push(applicationRow("bring-app-front", tr("bring_all_to_front")));
  }
  return rows;
}

// ---- Miniaturized windows --------------------------------------------------
//
// The lists of put-away windows moved into the miniaturize module
// (app/core/window-minimize.js), which owns the state and loads only for an
// appearance that draws the control. Two faces read them there: `rows()` for
// this switcher's miniwindow section, and `renderAppleMenuSection()` for the
// Apple menu's own list. NeXTSTEP's shell still draws its own miniwindows in
// its dock; the rows here are the desk's list, and they read the same state.

// ---- The front application's windows ---------------------------------------
//
// The application list answers "which application". With seventeen windows in
// Finder's registry, twenty-two in the accessories and ten in the writing
// studio, nothing answered "which window". The historical home for that list is
// the Window menu — System 7 put one in every application's bar and Mac OS X
// kept it — and this desk's bar budget currently allows four stable menus
// (tests/features/menu-bar.test.mjs:182), so what ships here is the walk over
// the same set: the application's own windows, which is what the desk already
// means by "this application's windows" (visibleWindowsForApp: Bring All to
// Front, Hide and Quit all read it). Desk accessories are not in it: they do
// not own the menu bar here, exactly as they did not in System 6, and the Apple
// menu's own DA rows are their way back.

export function frontApplicationId() {
  return menuOwnerAppId || activeAppId || "finder";
}

// Visibility vocabulary for window browse: never flatten to a boolean.
// closed / app-hidden / minimized / collapsed / open stay distinct so restore
// can call the matching existing entry instead of only clearing display:none.
export function applicationWindowPresentation(win: HTMLElement|null|undefined): WindowPresentation {
  if (!win?.isConnected) return "closed";
  if (win.classList.contains("is-hidden")) return "closed";
  if (win.classList.contains("is-app-hidden") || hiddenAppIds.has(getWindowAppId(win))) return "app-hidden";
  if (win.classList.contains("is-minimized")) return "minimized";
  if (win.classList.contains("is-slide-hidden")) return "slide-hidden";
  if (win.classList.contains("is-collapsed")) return "collapsed";
  return "open";
}

export function applicationWindowOrder(appId: string = frontApplicationId()): HTMLElement[] {
  // A window shaded into its title bar is still open: WindowShade puts a
  // window aside without it leaving the desk (a verb of its own beside
  // minimize, never replaced by it), so a list that dropped those would lose
  // the windows a writer is most likely to be looking for. App-hidden and
  // minimized peers stay listed with their own state. Front-most first, the
  // order the window switcher in 98.js used (z-index as a last-used proxy).
  return windowsForApp(appId)
    .filter((win) => applicationWindowPresentation(win) !== "closed")
    // WM1: last-used order comes from the focus rank a real focus wrote, not
    // from z-index. Raising a pinned window no longer looks like "most recently
    // used", so the walk keeps its true order across a pin.
    .sort((a, b) => windowFocusRank(b) - windowFocusRank(a)
      || Number(b.style.zIndex || 0) - Number(a.style.zIndex || 0));
}

export function applicationWindowTitle(win: HTMLElement|null|undefined, { markState = false }: { markState?: boolean; } = {}): string {
  const base = win?.querySelector(".title-bar h1, .title-bar h2")?.textContent?.trim()
    || win?.dataset.window
    || "";
  if (!markState || typeof tr !== "function") return base;
  const state = applicationWindowPresentation(win);
  if (state === "open" || state === "closed") return base;
  const mark = tr(`window_state_${state.replace(/-/g, "_")}`);
  return mark ? `${base} (${mark})` : base;
}

export function restoreApplicationWindow(win: HTMLElement|null|undefined): boolean {
  if (!win?.isConnected) return false;
  const state = applicationWindowPresentation(win);
  if (state === "closed") return false;
  if (state === "slide-hidden") return !!slideVisibilityResult(window.AISystem6WindowShade?.slideVisibility(win, false)).ok;
  if (state === "app-hidden") unhideApp(getWindowAppId(win));
  if (win.classList.contains("is-minimized")) return !!restoreMinimizedWindow(win);
  // Collapsed stays collapsed: bringing the application window forward is not
  // a WindowShade unroll. Focus raises it through the real focus path.
  window.AISystem6WindowManager.focusWindow(win, true);
  return true;
}

// WindowShade's slide answers { ok, ... }; read through one narrowing step.
function slideVisibilityResult(value: unknown): { ok?: unknown } {
  return value && typeof value === "object" ? value : {};
}

// WM5: one cross-application projection over the real window IDs. Every field
// a browse row needs (title, application, the distinct collapsed / minimized /
// app-hidden state, pin and focus rank) comes from the live DOM and the
// existing focus-rank owner — never from a second, drifting runningApps copy.
// Closed windows never appear; two windows of one application stay separate.
// Titles are plain text on purpose: a caller sets them with textContent.
export function windowBrowseEntries() {
  const entries: WindowBrowseEntry[] = [];
  if (typeof document === "undefined") return entries;
  document.querySelectorAll<HTMLElement>(".window[data-window]").forEach((win) => {
    const state = applicationWindowPresentation(win);
    if (state === "closed") return;
    const appId = getWindowAppId(win);
    entries.push({
      name: win.dataset.window || "",
      instance: win.dataset.windowInstance,
      appId,
      appLabel: (multiFinderAppLabels as Record<string, string>)[appId] || appId,
      title: applicationWindowTitle(win),
      state,
      pinned: typeof isWindowPinned === "function" ? !!isWindowPinned(win) : false,
      focusRank: typeof windowFocusRank === "function" ? windowFocusRank(win) : 0,
    });
  });
  // Front-most first. Focus rank, not z-index: raising a pinned window must not
  // reshuffle the list the writer is reading.
  return entries.sort((a, b) => b.focusRank - a.focusRank || Number(b.pinned) - Number(a.pinned));
}

// Recovery reads the entry's actual state and calls the matching existing
// entry point. It never calls window.AISystem6WindowManager.openWindow: a window that is already open is
// brought back, not summoned again, so the writing route's summon / restore
// exclusivity is preserved. A stale (closed) id returns false and the caller
// drops the row. The instance argument defaults to the kind's main.
export function restoreWindowBrowseEntry(name: string, instance?: string): boolean {
  // A stale identity resolves to null; restoreApplicationWindow reports it.
  return restoreApplicationWindow(AISystem6WindowManager.getWindowInstance(name, instance));
}

/**
 * Walk the application's windows, front-most first, so one key answers "the
 * other window I was just in". ⌘` is Mac OS X's key for exactly this — System 6
 * had no such key (the Apple menu's DA rows were the way back to a desk
 * accessory), and a browser may claim the combination before the page sees it:
 * 98.js hit the same wall with Alt+Tab and had to choose another.
 *
 * The walk keeps its own cursor. It has to: raising a window rewrites the
 * z-order, so a formula read from the list every press would make ⇧⌘` land
 * somewhere other than the window ⌘` just left (measured: forward to the window
 * behind, then back, landed on the least recent one instead of returning).
 * The snapshot is dropped as soon as the front window is not the one the cursor
 * points at — i.e. as soon as the writer has picked a window themselves.
 */
export let windowWalk: WindowWalk = { appId: "", names: [], index: 0 };

// The walk snapshot holds window ELEMENTS: identity, membership and cursor
// all compare the element; a closed window stops being live (§2.4).
export function cycleApplicationWindows(direction: number = 1): boolean {
  const appId = frontApplicationId();
  const windows = applicationWindowOrder(appId);
  const frontWin = windows.find((win) => win.classList.contains("is-active"));
  // The snapshot follows live membership: a window opened or closed since the
  // last press must join (or leave) the walk, and the cursor must point at the
  // window the writer is actually in, not at a stale slot.
  if (windowWalk.appId !== appId || windows.length !== windowWalk.names.length
      || windowWalk.names.some((win) => !windows.includes(win))
      || windowWalk.names[windowWalk.index] !== frontWin) {
    windowWalk = { appId, names: windows, index: Math.max(0, frontWin ? windows.indexOf(frontWin) : -1) };
  }
  if (windows.length === 1 && (windows[0]?.classList.contains("is-minimized")
      || windows[0]?.classList.contains("is-collapsed"))) {
    // One put-away window: the walk's only job is to bring it back, so it goes
    // through the shared application-window restore path (unhide, minimize
    // entry point, real focus) instead of saying "only one window". A shaded
    // window still returns shaded -- bringing it forward is not an unroll.
    const restored = restoreApplicationWindow(windows[0]);
    if (restored) setStatus(tr("window_front_now", applicationWindowTitle(windows[0])));
    return restored;
  }
  if (windows.length < 2) {
    // The application is named because a desk accessory in front does not own
    // the bar: without the name, "only one window" could be read as being about
    // the window the writer is looking at.
    const appLabel = (multiFinderAppLabels as Record<string, string>)[appId] || appId;
    setStatus(windows.length ? tr("window_only_one", appLabel) : tr("window_none_open", appLabel));
    return false;
  }
  const step = direction < 0 ? -1 : 1;
  const count = windowWalk.names.length;
  let next: HTMLElement|null = null;
  for (let hop = 0; hop < count && !next; hop += 1) {
    windowWalk.index = ((windowWalk.index + step) % count + count) % count;
    const candidate = windowWalk.names[windowWalk.index];
    // A window can close while the walk is still open; the snapshot skips
    // stale identities rather than stopping the key dead.
    const candidateEl = candidate;
    if (candidateEl?.isConnected && windows.includes(candidateEl)
        && !candidateEl.classList.contains("is-hidden") && getWindowAppId(candidate) === appId) next = candidateEl;
  }
  if (!next) {
    windowWalk = { appId, names: [], index: 0 };
    setStatus(tr("window_none_open", (multiFinderAppLabels as Record<string, string>)[appId] || appId));
    return false;
  }
  const restored = restoreApplicationWindow(next);
  if (!restored) return false;
  setStatus(tr("window_front_now", applicationWindowTitle(next)));
  return true;
}

// The verbs that act on the application as a whole. Mac OS X keeps these in the
// bold application menu (Aqua HIG p.55-56: Hide, Hide Others, Show All, then a
// separator and Quit); the application-owned eras keep them with MultiFinder's
// own rows in the Apple menu, because there the right end is an indicator and
// has no list to hang them from. They are named after activeAppId, which is
// exactly the application each one acts on.
// Minimize and Bring All to Front are macOS Window-menu verbs. The eras that
// have a Window menu carry them there (owner, 2026-10-13); the Apple menu's
// MultiFinder section was their home before that and stays their home in the
// eras without one, so it stands down rather than naming the same verb twice.
// The era is the whole question: every era that draws the yellow lamp also has
// the Window menu, and a narrow viewport draws no lamp at all (lampEnabled()
// answers for the width), so Minimize has nothing to fall back to there.
export function windowMenuOwnsWindowVerbs() {
  return window.AISystem6Theme?.hasCapability?.("window-menu") === true;
}

export function isClassicFinderEra() { return window.AISystem6Theme?.hasCapability?.("window-menu") !== true; }
export function isPhoneFinderViewport() {
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  return (window.matchMedia?.("(pointer: coarse)")?.matches === true && small) || !!document.body?.classList.contains("mobile-app-foreground") || !!document.body?.classList.contains("mobile-landscape-shell");
}

export function applicationVerbRows() {
  return [
    applicationRow("hide-active-app", tr("hide_app", activeAppLabel())),
    applicationRow("hide-other-apps", tr("hide_others")),
    applicationRow("show-all-apps", tr("show_all")),
    // Where the era draws the yellow lamp, the application menu also names the
    // verb, with the shortcut the host may or may not let through -- unless the
    // Window menu already names it, which is the same era the lamp belongs to.
    ...(window.AISystem6WindowMinimize?.lampEnabled?.() && !windowMenuOwnsWindowVerbs()
      ? [applicationRow("minimize-window", tr("minimize_window_command"))]
      : []),
    document.createElement("hr"),
    applicationRow("quit-active-app", tr("quit_app", activeAppLabel())),
  ];
}

// The Application menu's rows (System 7 through Mac OS 9): the three Hide
// verbs above the open applications, as Mac OS 8's Application menu laid them
// out. Minimize and Quit do not belong there.
export function applicationMenuRows() {
  // "Bring All to Front" is Mac OS X's; the Application menu of Mac OS 8
  // ended with the applications themselves.
  const rows = runningApplicationRows();
  const bring = rows.findIndex((row) => row.dataset?.action === "bring-app-front");
  if (bring !== -1) {
    const withRule = rows[bring - 1]?.tagName === "HR";
    rows.splice(withRule ? bring - 1 : bring, withRule ? 2 : 1);
  }
  return [
    applicationRow("hide-active-app", tr("hide_app", activeAppLabel())),
    applicationRow("hide-other-apps", tr("hide_others")),
    applicationRow("show-all-apps", tr("show_all")),
    document.createElement("hr"),
    ...rows,
  ];
}

export function applicationRow(action: string, label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.action = action;
  button.textContent = label;
  // The verb that has a key says so on its row (actions.js registry), the way
  // every other menu row with a key equivalent does.
  if (action === "minimize-window") button.dataset.shortcutId = "minimize-window";
  return button;
}

// Availability is not decided here; it is read from the one map that answers
// for every menu row. It has to be applied at build time as well, because most
// callers render these rows *after* updateMenuState() has already made its
// pass (window-manager calls the pair in that order), and a row that cannot
// act must never spend even one frame looking as if it can.
export function applyApplicationRowAvailability(container: ParentNode|null|undefined): void {
  if (!container || typeof getActionAvailability !== "function") return;
  const state = getActionAvailability();
  container.querySelectorAll<HTMLButtonElement>("button[data-action]").forEach((button) => {
    const available = state[String(button.dataset.action)];
    if (available === undefined) return;
    button.classList.toggle("is-disabled", !available);
    button.disabled = !available;
  });
}

// Apple's 1988 System Software 6.0 guide, p.229-230: "Clicking the small icon
// in the menu bar brings forward each open application in succession. In effect
// you are paging through all the open applications." No menu drops down.
export function cycleToNextApp() {
  if (!isMultiFinderMode()) return;
  const apps = getRunningApps();
  if (!apps.length) return;
  const current = apps.findIndex((app) => app.id === activeAppId);
  const next = apps[(current + 1) % apps.length];
  if (next) switchToApp(next.id);
}

// NeXTSTEP's Dock and desk row hide under the same narrow media query that
// nextstep-shell.css owns (max-width 860px / coarse short screens). Without a
// replacement, App and window switching disappear. On that surface the right-end
// control becomes one merged App／window menu — portrait one list, landscape
// can still split via the Dock when the desk is wide enough again
// (polishTodo narrow-merged-switcher-polish).
export const NEXTSTEP_NARROW_MERGED_SWITCHER_QUERY = "(max-width: 860px) and (not ((hover: hover) and (pointer: fine) and (min-width: 640px) and (min-height: 540px))), (hover: none) and (pointer: coarse) and (max-height: 660px)";

export function prefersNextstepNarrowMergedSwitcher() {
  try {
    if (window.AISystem6Theme?.getCurrentTheme?.() !== "nextstep") return false;
    return window.matchMedia?.(NEXTSTEP_NARROW_MERGED_SWITCHER_QUERY)?.matches === true;
  } catch (error) {
    return false;
  }
}

/** The narrow-merged query list; Safari before 14 offers only addListener on it. */
type LegacyMediaQueryList=MediaQueryList&{ addListener?: (listener: () => void) => void; };
export let nextstepMergedSwitcherMedia: LegacyMediaQueryList|null = null;
export function watchNextstepNarrowMergedSwitcher() {
  if (typeof window.matchMedia !== "function" || nextstepMergedSwitcherMedia) return;
  try {
    nextstepMergedSwitcherMedia = window.matchMedia(NEXTSTEP_NARROW_MERGED_SWITCHER_QUERY);
    const refresh = () => {
      if (window.AISystem6Theme?.getCurrentTheme?.() === "nextstep") renderMultiFinderMenu();
    };
    if (typeof nextstepMergedSwitcherMedia.addEventListener === "function") {
      nextstepMergedSwitcherMedia.addEventListener("change", refresh);
    } else if (typeof nextstepMergedSwitcherMedia.addListener === "function") {
      nextstepMergedSwitcherMedia.addListener(refresh);
    }
  } catch (error) { /* matchMedia unavailable: stay on the cycle indicator. */ }
}

export function renderMultiFinderMenu() {
  window.AISystem6NextstepShell?.syncMain();
  window.AISystem6NextstepDock?.sync();
  window.AISystem6DeskDock?.sync();
  watchNextstepNarrowMergedSwitcher();
  if (activeAppId !== "accessories" && activeAppId !== "system") menuOwnerAppId = activeAppId;
  if (typeof window.AISystem6MenuInternals?.renderAppMenuBar === "function") window.AISystem6MenuInternals.renderAppMenuBar(menuOwnerAppId);
  // MultiFinder-only, on every screen size. A phone presents apps full-screen
  // in both modes — that is a screen-size consequence, not a task model — so it
  // must not conjure a switcher in Finder mode, where one app runs at a time and
  // the close box is the way back to the desktop.
  const showSwitcher = isMultiFinderMode();
  const applicationOwned = usesApplicationOwnedMenuBar();
  const applicationMenu = usesApplicationMenuSwitcher();
  const nextstepMerged = prefersNextstepNarrowMergedSwitcher();
  document.querySelector(".multifinder-menu")?.classList.toggle("is-hidden", !showSwitcher);
  document.body?.classList?.toggle("nextstep-merged-switcher", nextstepMerged);
  syncWorkspaceDesktopIcon();
  // System 6 lists the applications in the Apple menu; System 7 and later
  // moved that list to the Application menu at the right end.
  renderAppleMultiFinderSection(showSwitcher && applicationOwned && !applicationMenu);
  // The Apple menu's minimized-windows section is drawn by the miniaturize
  // module, in every menu-bar mode (Finder included, where it is the only
  // list). Rendered through the same optional call the switcher rows use, so a
  // desk with no module simply has no put-away windows to list.
  window.AISystem6WindowMinimize?.renderAppleMenuSection?.();

  const labelEl = document.querySelector("#multifinder-label");
  const button = document.querySelector<HTMLElement>("#multifinder-button");
  const popover = document.querySelector("#multifinder-popover");
  if (!labelEl || !button || !popover) return;
  labelEl.textContent = activeAppLabel();

  if (applicationOwned && !applicationMenu && !nextstepMerged) {
    // An indicator, not a menu: it reports the application in front and pages
    // to the next one. Nothing drops down, so nothing is rendered into the
    // popover and the control does not advertise one.
    button.dataset.appSwitchIndicator = "cycle";
    delete button.dataset.appSwitchMerged;
    button.removeAttribute("aria-haspopup");
    button.setAttribute("aria-label", tr("multifinder_indicator"));
    button.dataset.balloonHelp = "balloon_multifinder_indicator";
    popover.replaceChildren();
  } else {
    delete button.dataset.appSwitchIndicator;
    if (nextstepMerged) button.dataset.appSwitchMerged = "app-window";
    else delete button.dataset.appSwitchMerged;
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-label", tr("multifinder_switcher"));
    button.dataset.balloonHelp = "balloon_multifinder_switcher";
    // The Application menu of System 7 through Mac OS 9 reads Hide / Hide
    // Others / Show All, a rule, then the open applications; Quit stays in
    // the application's own File menu there. Mac OS X's right end is the
    // product's switcher: applications and put-away windows only.
    popover.replaceChildren(...(showSwitcher
      ? (applicationMenu ? applicationMenuRows() : [...runningApplicationRows(), ...(window.AISystem6WindowMinimize?.rows?.() || [])])
      : []));
  }
  // These rows are rebuilt from scratch, so the element cache updateMenuState()
  // greys from is now stale. Without this the new rows would never be asked
  // whether they can act.
  if (typeof invalidateMenuActionCache === "function") invalidateMenuActionCache();
  applyApplicationRowAvailability(popover);
}

export function renderAppleMultiFinderSection(visible: boolean): void {
  const section = document.querySelector("#apple-multifinder-apps");
  if (!section) return;
  section.classList.toggle("is-hidden", !visible);
  const firstSection = section.parentElement?.querySelector(".menu-section-label");
  const anchor = getCurrentTheme() === "classic" ? firstSection
    : section.parentElement?.querySelector(".apple-multifinder-about-separator");
  if (anchor && section.nextElementSibling !== anchor) section.parentElement?.insertBefore(section, anchor);
  // A leading rule separates MultiFinder's contribution from the desk
  // accessories above it, the way the gray line separated the sections of the
  // System 6 Apple menu.
  section.replaceChildren(...(visible
    ? [
      document.createElement("hr"),
      ...runningApplicationRows(),
      document.createElement("hr"),
      ...applicationVerbRows(),
    ]
    : []));
  applyApplicationRowAvailability(section);
}

/**
 * Bring an application forward.
 *
 * `restoreMinimized` is not a detail, it is the era's own rule. In NeXTSTEP
 * 3.3 the application icon stands for the application and a window comes back
 * from its own miniwindow icon; activating the application must therefore
 * leave miniaturized windows exactly where they are. Mac OS X's Dock has no
 * separate window icon for most applications, so there the application icon is
 * the way back to a window that is no longer on screen. The caller that knows
 * which control was pressed asks for the behaviour; `activateApplicationRow`
 * below reads it from the menu-bar model.
 */
export function switchToApp(appId: string, { restoreMinimized = false }: { restoreMinimized?: boolean; } = {}): void {
  if (!isMultiFinderMode()) return;
  ensureRunningApp(appId);
  unhideApp(appId);
  const windows = visibleWindowsForApp(appId);

  windows
    .sort((a, b) => Number(a.style.zIndex || 0) - Number(b.style.zIndex || 0))
    .forEach((win) => setWindowLayerZ(win, nextWindowLayerZ()));

  activeAppId = appId;
  if (windows.length) {
    window.AISystem6WindowManager.focusWindow(windows[windows.length - 1], 1);
  } else if (restoreMinimized) {
    // An application whose windows are all miniaturized still has to come
    // forward: clicking its icon is the way back a person will actually find,
    // and it is the one every macOS-shaped appearance can offer -- including
    // the ones whose title bars never carried a minimize lamp of their own.
    const miniaturized = windowsForApp(appId)
      .filter((win) => win.classList.contains("is-minimized")
        && !win.classList.contains("is-hidden") && !win.classList.contains("is-app-hidden"))
      .sort((a, b) => Number(b.style.zIndex || 0) - Number(a.style.zIndex || 0));
    if (miniaturized.length) restoreMinimizedWindow(miniaturized[0], undefined);
  }
  renderMultiFinderMenu();
}

// The application row in the desk's own list. Which era's rule applies is read
// from the menu-bar model the registry already states: an application-owned bar
// (System 6 through 9, and NeXTSTEP, where the Dock lists applications) keeps
// that era's separation between "the application" and "the window"; a
// system-owned bar (Mac OS X and later) has no window list of its own, so the
// application row is also the way back to a miniaturized window.
export function activateApplicationRow(appId: string): void {
  return switchToApp(appId, { restoreMinimized: !usesApplicationOwnedMenuBar() });
}

// Showing an application undoes Hide and nothing else. Hide rolls an
// application's windows up and marks them, so switching to it, Show All and
// the ⌘` walk unroll exactly the marked ones; a window the writer rolled up
// stays rolled up (Mac OS 8 HIG): bringing an application forward is not a
// WindowShade command.
export function unhideApp(appId: string): void {
  hiddenAppIds.delete(appId);
  windowsForApp(appId).forEach((win) => {
    win.classList.remove("is-app-hidden");
    if (win.dataset.appHiddenCollapsed === "true") win.classList.remove("is-collapsed");
    delete win.dataset.appHiddenCollapsed;
  });
}

export function hideApp(appId = activeAppId, { preserveActive = false } = {}) {
  if (nonQuittableAppIds.has(appId)) return;
  const windows = windowsForApp(appId).filter((win) => !win.classList.contains("is-hidden"));
  if (!windows.length) return;
  hiddenAppIds.add(appId);
  windows.forEach((win) => {
    window.AISystem6WindowPreview?.remember(win);
    window.AISystem6WindowShade?.detach(win, true);
    if (getCurrentTheme() === "nextstep") {
      win.classList.add("is-app-hidden");
      win.classList.remove("is-active");
      return;
    }
    // Only the windows Hide itself rolls up carry its mark: one the writer had
    // already rolled up is theirs, and showing the application leaves it so.
    if (!win.classList.contains("is-collapsed")) {
      win.classList.add("is-collapsed");
      win.dataset.appHiddenCollapsed = "true";
    }
    win.classList.remove("is-active");
  });
  if (!preserveActive) {
    const next = foregroundVisibleWindows()
      .sort((a, b) => Number(b.style.zIndex || 0) - Number(a.style.zIndex || 0))[0];
    activeAppId = next ? getWindowAppId(next) : "finder";
    if (next) window.AISystem6WindowManager.focusWindow(next);
  }
  renderMultiFinderMenu();
}

export function hideOtherApps() {
  const keepAppId = activeAppId;
  getRunningApps().forEach((app) => {
    if (app.id !== keepAppId && !nonQuittableAppIds.has(app.id)) hideApp(app.id, { preserveActive: true });
  });
  activeAppId = keepAppId;
  renderMultiFinderMenu();
}

export function showAllApps() {
  Array.from(hiddenAppIds).forEach((appId) => unhideApp(appId));
  renderMultiFinderMenu();
}

// ---- Application lifecycle driver -----------------------------------------
// One place answers "is this application actually on screen right now": it owns
// at least one window that is open, not app-hidden, not collapsed, and whose
// app MultiFinder has not hidden. Everything else is background, and a
// background app is asked to stop costing anything — never to forget its work.

export function foregroundApplicationIds() {
  const ids = new Set<string>();
  document.querySelectorAll<HTMLElement>(".window[data-window]:not(.is-hidden):not(.is-app-hidden):not(.is-collapsed):not(.is-minimized):not(.is-slide-hidden)").forEach((win) => {
    const appId = getWindowAppId(win);
    if (appId && !hiddenAppIds.has(appId)) ids.add(appId);
  });
  return ids;
}

export let applicationLifecycleFrame = 0;

export function refreshApplicationLifecycle(reason: string = ""): unknown {
  if (applicationLifecycleFrame) {
    cancelAnimationFrame(applicationLifecycleFrame);
    applicationLifecycleFrame = 0;
  }
  return window.AISystem6ApplicationRegistry?.syncApplicationLifecycle?.({
    foregroundAppIds: [...foregroundApplicationIds()],
    documentHidden: document.visibilityState === "hidden",
    reason,
  });
}

// Window class flips arrive in bursts (focus, Hide Others, session restore), so
// coalesce them into one pass and never suspend an app mid-transition.
export function scheduleApplicationLifecycleRefresh(reason: string = ""): void {
  if (applicationLifecycleFrame) return;
  applicationLifecycleFrame = requestAnimationFrame(() => {
    applicationLifecycleFrame = 0;
    refreshApplicationLifecycle(reason);
  });
}

export function installApplicationLifecycleWatch() {
  const desktop = document.querySelector(".desktop");
  if (desktop && typeof MutationObserver === "function") {
    new MutationObserver((records: MutationRecord[]) => {
      // Window chrome is the only class flip that changes foreground state;
      // ignore the ordinary interior repaints so a phone does not schedule a
      // frame for every button that toggles a class.
      if (!records.some((record) => record.target instanceof Element && record.target.classList.contains("window"))) return;
      scheduleApplicationLifecycleRefresh("window");
    }).observe(desktop, { attributes: true, attributeFilter: ["class"], subtree: true });
  }
  // A backgrounded Home Screen App gets no frames at all, so this pass runs
  // now rather than through the scheduler.
  document.addEventListener("visibilitychange", () => {
    refreshApplicationLifecycle(document.visibilityState === "hidden" ? "document-hidden" : "document-visible");
  });
  window.addEventListener("pagehide", () => {
    window.AISystem6ApplicationRegistry?.syncApplicationLifecycle?.({
      foregroundAppIds: [],
      documentHidden: true,
      reason: "pagehide",
    });
  });
}

// The desk-wide half of the same verb: "Bring All to Front" raises every
// window on the desk, where bringAppToFront raises one application's. Same
// restack, same receipt, so a row that changed nothing still says so.
export function bringAllWindowsToFront() {
  const windows = [...document.querySelectorAll<HTMLElement>(".window[data-window]")]
    .filter((win) => win.isConnected && applicationWindowPresentation(win) !== "closed");
  if (!windows.length) {
    if (typeof setStatus === "function") setStatus(tr("bring_all_to_front_none"));
    return false;
  }
  const ordered = windows
    .slice()
    .sort((a, b) => Number(a.style.zIndex || 0) - Number(b.style.zIndex || 0));
  const before = ordered.map((win) => win.style.zIndex || "");
  ordered.forEach((win) => {
    setWindowLayerZ(win, nextWindowLayerZ());
  });
  window.AISystem6WindowManager.focusWindow(ordered[ordered.length - 1], 1);
  const moved = ordered.some((win, index) => (win.style.zIndex || "") !== before[index]);
  if (typeof setStatus === "function") {
    setStatus(moved ? tr("bring_all_to_front_done") : tr("bring_all_to_front_already"));
  }
  return moved;
}

export function bringAppToFront(appId: string = activeAppId): boolean {
  const windows = visibleWindowsForApp(appId);
  if (!windows.length) {
    // isAvailable should block this; if a race still dispatches, say so.
    if (typeof setStatus === "function") setStatus(tr("bring_all_to_front_none"));
    return false;
  }
  const ordered = windows
    .slice()
    .sort((a, b) => Number(a.style.zIndex || 0) - Number(b.style.zIndex || 0));
  // With one window already in front there is nothing to re-stack, so the
  // command did its job and yet the screen did not change — which reads as a
  // dead menu row. Report the fact instead of leaving the writer to wonder,
  // the same correction Select All carries for an empty field.
  const before = ordered.map((win) => win.style.zIndex || "");
  ordered.forEach((win) => {
    setWindowLayerZ(win, nextWindowLayerZ());
  });
  if (ordered.length) window.AISystem6WindowManager.focusWindow(ordered[ordered.length - 1], 1);
  const moved = ordered.some((win, index) => (win.style.zIndex || "") !== before[index]);
  if (typeof setStatus === "function") {
    setStatus(moved ? tr("bring_all_to_front_done") : tr("bring_all_to_front_already"));
  }
  return moved;
}


export function assignActiveAppId(value: typeof activeAppId) {
  activeAppId = value;
  return value;
}

export function assignMenuOwnerAppId(value: typeof menuOwnerAppId) {
  menuOwnerAppId = value;
  return value;
}

// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get activeAppId() { return activeAppId; },
  set activeAppId(value) { activeAppId = value; },
  get ensureRunningApp() { return ensureRunningApp; },
  get hideOtherApps() { return hideOtherApps; },
  get isMultiFinderMode() { return isMultiFinderMode; },
  get menuOwnerAppId() { return menuOwnerAppId; },
  set menuOwnerAppId(value) { menuOwnerAppId = value; },
  get setFinderEnvironment() { return setFinderEnvironment; },
  get showAllApps() { return showAllApps; },
  get switchToApp() { return switchToApp; },
});
