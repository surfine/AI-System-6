// The Control Strip, whole: Mac OS 9's floating status surface, adapted to AI
// System 6 — the module registry and preference reconciliation, the shell and
// its handle, the module buttons and the inline mini player, the module menus,
// geometry, scroll, the show/hide hot key, the Control Panel tab's module list
// and every command the classic module owned.
//
// One-line definition: "Mac OS 9 的 Control Strip：贴屏幕边缘的浮层，一排图标
// 按钮，各弹一个设置菜单，一端的把手能收起来，也能拖着改长度或换位置。"
//
// Fidelity note: the bundled image is System 6.0.8, which has no Control
// Strip, and no OS 8.6/9 emulator is available in this workspace, so the
// strip chrome below (handle, module buttons, pop-up direction, collapse) is
// an APPROXIMATION built from the Mac OS 9 built-in help, Apple's Control
// Strip Modules technote, and the O'Reilly Mac OS 9 chapter — not a resource
// decode and not a replica. The two native-derived pieces are the volume
// gauge's 4.5 : 1 aspect (Battery DA DITL -15776, rect 38,17,115,34) and the
// Writing Bell glyph (Alarm Clock DA PICT -16000, native 14×17 pixels).
//
// Native behaviors reproduced here (from the Mac OS 9 help and technote):
//   - click the tab at the unanchored end to open/close the strip;
//   - drag the tab to adjust the length;
//   - hold Option and drag the tab to move the strip along either screen edge
//     (dragging across switches edges);
//   - hold Option and drag a module to reorder it;
//   - drag a module out of the strip to remove it (the module code stays);
//   - Control Panel's Control Strip tab lists every module: select one to
//     enable, disable or move it, double-click it to open its owner window.
//
// The strip is a floating status surface, not a second menu bar: it is its
// own toolbar reachable by Tab, module menus only change a setting or open an
// existing window (never start work), and it never joins the menu bar's
// keyboard traversal.
//
// What stays classic, because it is not the strip's own: the persisted
// preference record and its normaliser (core/persistence-status.js:
// getControlStripState / setControlStripState / defaultControlStripState), the
// first-party module descriptors and every module's own runtime
// (features/control-strip-modules.js, features/soundscape.js, the themes,
// notifications, the clock, ballon help and the held place), the Control
// Panel's static markup and DOM handles (controlStripShowInput, the module
// list and its verbs), the shared sounds / status line / window opener, and
// the AISystem6ControlStrip API object (features/control-strip.js). The strip
// is the chrome and the wiring; it must not become a second owner of those
// runtimes.
//
// The classic module is lazy (features/control-strip.js), so the window
// installs when that module loads, not when the islands bundle does (template
// §2); its loader brings app/windows/index.js in first.
//
// This window is imperative DOM, like Stickies: no Preact, no signals, and a
// synchronous repaint. Its only text field is #control-strip-hotkey, a readonly
// hot-key recorder in the Control Panel whose value this module writes but
// which it never builds or re-keys; it is not a writing surface, so template §4
// (the IME hard surface) does not apply and no tests/e2e/ime-* spec was added.
//
// Contract: tests/features/control-strip.test.mjs

// --- Registry --------------------------------------------------------------
//
// One registry, three views: available modules (registered descriptors),
// enabled modules (user's choice), and ordered modules (user's order). The
// persisted preference record owns enabled/ordered/disabled; the registry only
// owns which descriptors exist. Built-in descriptors come from the lazy
// control-strip-modules.js file so the Control Panel tab and the strip share
// one source.

import { h } from "preact";
import { closeMenus } from "../../../core/actions.ts";
import { ensureControlStripModulesModule, tr } from "../../../core/config.ts";
import { playSystemSound } from "../../../core/desktop-runtime.ts";
import { getControlStripState, setControlStripState, setStatus } from "../../../core/persistence-status.ts";
import { normalizeSystemIconId, systemIconSvg } from "../../../core/system-icons.ts";
import { deskDockReserve } from "../../../core/window-manager.ts";
import { drawInto } from "../../slot.ts";
import { ControlStripGaugeView, ControlStripIcon } from "./view.tsx";
import { controlStripDisableButton, controlStripEnableButton, controlStripHotkeyInput, controlStripModuleList, controlStripMoveDownButton, controlStripMoveUpButton, controlStripShowInput } from "../../../../app.ts";

const stripModuleRegistry = new Map<string, ControlStripModuleDescriptor>();
/** @type {Promise<void> | null} */
let stripModulesPromise: Promise<void> | null = null;
let stripReconciling = false;

// --- Runtime state ---------------------------------------------------------

let stripEnabled = false;
let stripMount: HTMLElement | null = null;
let stripOpenMenu: { popover: HTMLElement; button: HTMLElement; moduleId: string } | null = null;
let stripRefreshDeferred = false;
let stripRefreshFrame = 0;
let stripBodyClassObserver: MutationObserver | null = null;
const stripSubscriptions = new Map<string, () => void>();
let stripSuppressClickUntil = 0;
let stripHotkeyRecording = false;

interface StripHandleDrag {
  kind: "handle";
  startX: number;
  startY: number;
  dragging: boolean;
  mode: "move" | "resize";
}

interface StripModuleDrag {
  kind: "module";
  moduleId: string;
  startX: number;
  startY: number;
  dragging: boolean;
  reorder: boolean;
  targetIndex: number;
  targetButtonId?: string;
}

type StripDragSession = StripHandleDrag | StripModuleDrag;
let stripDragSession: StripDragSession | null = null;

const STRIP_DRAG_THRESHOLD = 5;
const STRIP_MODULE_STEP = 24;

function isNarrowScreen(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(max-width: 640px)").matches;
}

function stripPrefs(): ControlStripState {
  return typeof getControlStripState === "function" ? getControlStripState() : ({} as ControlStripState);
}

function stripSavePrefs(patch: Partial<ControlStripState> = {}): ControlStripState {
  if (typeof setControlStripState === "function") return setControlStripState(patch);
  return stripPrefs();
}

// --- Module loading --------------------------------------------------------

function ensureModulesLoaded(): Promise<void> {
  if (window.AISystem6ControlStripModules) {
    return Promise.resolve();
  }
  if (stripModulesPromise) return stripModulesPromise;
  stripModulesPromise = ensureControlStripModulesModule()
    .then(() => undefined)
    .catch((error: unknown) => {
      stripModulesPromise = null;
      throw error;
    });
  return stripModulesPromise;
}

function registerBuiltinModules(): void {
  stripReconciling = true;
  try {
    for (const descriptor of (window.AISystem6ControlStripModules || []) as readonly ControlStripModuleDescriptor[])
      registerModule(descriptor);
  } finally {
    stripReconciling = false;
  }
  reconcileModuleState();
}

// --- Registry API ----------------------------------------------------------

function isValidModuleDescriptor(descriptor?: unknown): descriptor is ControlStripModuleDescriptor {
  if (!descriptor || typeof descriptor !== "object") return false;
  const candidate = descriptor as ControlStripModuleDescriptor;
  return (
    typeof candidate.id === "string" &&
    candidate.id.length > 0 &&
    (typeof candidate.state === "function" ||
      typeof candidate.menu === "function" ||
      typeof candidate.renderMenu === "function" ||
      typeof candidate.renderIcon === "function" ||
      typeof candidate.icon === "function" ||
      typeof candidate.icon === "string")
  );
}

function registerModule(descriptor?: ControlStripModuleDescriptor): boolean {
  if (!isValidModuleDescriptor(descriptor)) {
    console.warn("Control Strip rejected an invalid module descriptor.", descriptor);
    return false;
  }
  if (stripModuleRegistry.has(descriptor.id)) {
    console.warn(`Control Strip module "${descriptor.id}" is already registered.`);
    return false;
  }
  stripModuleRegistry.set(descriptor.id, descriptor);
  if (stripEnabled) {
    attachModuleSubscription(descriptor);
    if (!stripReconciling) reconcileModuleState();
    refreshStrip();
  }
  return true;
}

function unregisterModule(id?: string): boolean {
  const descriptor = id ? stripModuleRegistry.get(id) : undefined;
  if (!descriptor) return false;
  detachModuleSubscription(descriptor.id);
  closeModuleMenuIfOpen(descriptor.id);
  removeModuleButton(descriptor.id);
  stripModuleRegistry.delete(descriptor.id);
  descriptor.dispose?.();
  if (stripEnabled) {
    reconcileModuleState();
    refreshStrip();
  }
  return true;
}

function listModules(): ControlStripModuleDescriptor[] {
  return orderedEnabledModuleIds()
    .map((id) => stripModuleRegistry.get(id))
    .filter((descriptor): descriptor is ControlStripModuleDescriptor => !!descriptor);
}

// --- Preference reconciliation --------------------------------------------
//
// The persisted order is the user's order. Unknown or duplicate ids are
// cleaned; new modules (from a newer build) are appended at their default
// position without disturbing a user-adjusted order.

function dedupeIds(ids: string[] = []): string[] {
  const seen = new Set<string>();
  return ids.filter((id) => {
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function reconcileModuleState(): void {
  if (!stripEnabled) return;
  const prefs = stripPrefs();
  const knownIds = [...stripModuleRegistry.keys()];
  const ordered = dedupeIds((prefs.moduleOrder || []).filter((id) => knownIds.includes(id)));
  const orderedSet = new Set(ordered);
  const byDefaultOrder = [...stripModuleRegistry.values()].sort(
    (a, b) => Number(a.defaultOrder) - Number(b.defaultOrder),
  );
  for (const descriptor of byDefaultOrder) {
    if (orderedSet.has(descriptor.id)) continue;
    ordered.push(descriptor.id);
    if (descriptor.defaultEnabled === false) {
      prefs.disabledModules = [...(prefs.disabledModules || []), descriptor.id];
    }
  }
  const disabled = dedupeIds((prefs.disabledModules || []).filter((id) => knownIds.includes(id)));
  const sameOrder = JSON.stringify(prefs.moduleOrder || []) === JSON.stringify(ordered);
  const sameDisabled = JSON.stringify(prefs.disabledModules || []) === JSON.stringify(disabled);
  if (sameOrder && sameDisabled) return;
  stripSavePrefs({ moduleOrder: ordered, disabledModules: disabled });
}

function orderedEnabledModuleIds(): string[] {
  const prefs = stripPrefs();
  const disabled = new Set(prefs.disabledModules || []);
  return (prefs.moduleOrder || []).filter((id) => !disabled.has(id) && stripModuleRegistry.has(id));
}

function moduleEnabled(id: string): boolean {
  return orderedEnabledModuleIds().includes(id);
}

function setModuleEnabled(id: string, enabled: boolean): void {
  if (!stripModuleRegistry.has(id)) return;
  const prefs = stripPrefs();
  const disabled = new Set(prefs.disabledModules || []);
  if (enabled) disabled.delete(id);
  else disabled.add(id);
  stripSavePrefs({ disabledModules: dedupeIds([...disabled]) });
  closeModuleMenuIfOpen(id);
  removeModuleButton(id);
  refreshStrip();
  if (enabled) {
    attachModuleSubscription(stripModuleRegistry.get(id));
    ensureModuleRuntime(stripModuleRegistry.get(id));
    scrollModuleIntoView(id);
  }
}

// --- Lifecycle -------------------------------------------------------------

function ensureStripMount(): HTMLElement {
  if (stripMount) return stripMount;
  const mount = document.createElement("div");
  mount.className = "control-strip";
  mount.dataset.controlStrip = "";
  mount.dataset.dropTarget = "control-strip";
  document.body.append(mount);
  stripMount = mount;
  return mount;
}

function enable(): void {
  if (stripEnabled) return;
  stripEnabled = true;
  ensureStripMount();
  buildStripShell();
  // A phone defaults to the collapsed bottom drawer: record that preference
  // on enable so the toggle can open it later (collapse is no longer forced
  // by the viewport in applyStripCollapsedClass).
  if (isNarrowScreen() && stripPrefs().collapsed !== true) {
    stripSavePrefs({ collapsed: true });
  }
  ensureModulesLoaded()
    .then(() => {
      if (!stripEnabled) return;
      registerBuiltinModules();
      renderAllModules();
      // The settings list renders when the Control Panel opens, which can
      // happen before the lazy module runtime arrives. Re-render once the
      // registry is populated so the module rows (and their icons) appear.
      renderModuleSettingsList();
      syncStripScrollButtons();
      ensureModuleRuntimes();
      syncStripGeometry();
      applyStripCollapsedClass();
      syncStripVisibleState();
    })
    .catch((error: unknown) => console.warn("Control Strip modules failed to load.", error));
  applyStripCollapsedClass();
  syncStripVisibleState();
  syncStripGeometry();
  window.addEventListener("resize", onStripViewportChange);
  // Appearance and Balloon Help are settings the desk records as body classes,
  // and both can be changed from the menus as well as from here, so the tiles
  // follow the class rather than the control that happened to set it.
  if (typeof MutationObserver !== "undefined") {
    stripBodyClassObserver = new MutationObserver(() => {
      refreshStrip("appearance");
      refreshStrip("balloonHelp");
    });
    stripBodyClassObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }
  document.addEventListener("keydown", handleStripHotkey, true);
}

function disable(): void {
  stripEnabled = false;
  closeStripMenu();
  stripBodyClassObserver?.disconnect();
  stripBodyClassObserver = null;
  stripSubscriptions.forEach((unsubscribe) => {
    try {
      unsubscribe?.();
    } catch {}
  });
  stripSubscriptions.clear();
  if (stripMount) {
    stripMount.remove();
    stripMount = null;
  }
  document.removeEventListener("keydown", handleStripHotkey, true);
  window.removeEventListener("resize", onStripViewportChange);
  syncMenuExtraExclusivity();
  syncStripPlacementReserve();
}

function isEnabled(): boolean {
  return stripEnabled;
}

// --- Shell DOM -------------------------------------------------------------

function buildStripShell(): void {
  if (!stripMount || stripMount.querySelector(".control-strip-handle")) return;
  const scrollBack = document.createElement("button");
  scrollBack.type = "button";
  scrollBack.className = "control-strip-scroll control-strip-scroll-back";
  scrollBack.hidden = true;
  scrollBack.setAttribute("aria-label", tr("control_strip_scroll_back"));
  scrollBack.addEventListener("click", () => scrollStripBy(-STRIP_MODULE_STEP));

  const modules = document.createElement("div");
  modules.className = "control-strip-modules";
  modules.setAttribute("role", "toolbar");
  modules.setAttribute("aria-label", tr("control_strip_label"));
  const track = document.createElement("div");
  track.className = "control-strip-module-track";
  modules.append(track);
  modules.addEventListener("keydown", moveStripToolbarFocus);
  modules.addEventListener("wheel", onStripTrackWheel, { passive: false });

  const scrollForward = document.createElement("button");
  scrollForward.type = "button";
  scrollForward.className = "control-strip-scroll control-strip-scroll-forward";
  scrollForward.hidden = true;
  scrollForward.setAttribute("aria-label", tr("control_strip_scroll_forward"));
  scrollForward.addEventListener("click", () => scrollStripBy(STRIP_MODULE_STEP));

  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "control-strip-handle";
  handle.dataset.balloonHelp = "balloon_control_strip_handle";
  handle.addEventListener("click", onHandleClick);
  bindHandlePointerDrag(handle);
  handle.addEventListener("keydown", onHandleKeydown);

  // DOM order is logical, not visual: CSS mirrors it for the right edge, so
  // the saved module order never flips when the user moves the strip across.
  stripMount.append(scrollBack, modules, scrollForward, handle);
  syncStripToolbarStops(modules);
}

function renderAllModules(): void {
  if (!stripEnabled || !stripMount) return;
  reconcileModuleState();
  const mount = stripMount;
  const track = mount.querySelector<HTMLElement>(".control-strip-module-track");
  if (!track) return;
  const previousFocused = mount.querySelector<HTMLElement>(".control-strip-module:focus");
  track.replaceChildren();
  for (const descriptor of listModules()) {
    const button = renderModuleButton(descriptor);
    if (button) track.append(button);
  }
  const modules = mount.querySelector<HTMLElement>(".control-strip-modules");
  syncStripToolbarStops(modules, 0);
  if (previousFocused) {
    const same = mount.querySelector<HTMLElement>(
      `[data-control-strip-module="${CSS.escape(previousFocused.dataset.controlStripModule || "")}"]`,
    );
    same?.focus();
  }
  syncStripScrollButtons();
}

// One toolbar, one tab stop: Tab reaches the strip, the arrow keys walk it,
// as a toolbar of controls should behave.
function syncStripToolbarStops(modules: Element | null, activeIndex = 0): HTMLElement[] {
  if (!modules) return [];
  const buttons = [...modules.querySelectorAll<HTMLElement>(".control-strip-module")];
  buttons.forEach((button, index) => {
    button.tabIndex = index === activeIndex ? 0 : -1;
  });
  return buttons;
}

function moveStripToolbarFocus(event: KeyboardEvent): void {
  const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
  const jump = event.key === "Home" ? -Infinity : event.key === "End" ? Infinity : null;
  if (!step && jump === null) return;
  const modules = event.currentTarget as Element | null;
  if (!modules) return;
  const buttons = [...modules.querySelectorAll<HTMLElement>(".control-strip-module")];
  if (!buttons.length) return;
  const current = buttons.indexOf(document.activeElement as HTMLElement);
  event.preventDefault();
  let next = current;
  if (jump === -Infinity) next = 0;
  else if (jump === Infinity) next = buttons.length - 1;
  else if (current < 0) next = 0;
  else next = (current + step + buttons.length) % buttons.length;
  syncStripToolbarStops(modules, next);
  const target = buttons[next];
  if (!target) return;
  target.focus();
  scrollModuleIntoView(target.dataset.controlStripModule);
}

function renderModuleButton(descriptor: ControlStripModuleDescriptor): HTMLElement | null {
  const state = readModuleState(descriptor);
  if (!state || state.state === "unknown") return null;
  // The Soundscape mini player is the inline player segment on the desk:
  // previous / play-pause / next sit directly in the strip, and the track
  // title still opens the full module menu. Phones keep the plain 40px
  // drawer button — the drawer's equal-width module row has no room.
  if (descriptor.miniPlayer && !isNarrowScreen() && state.state === "ready") {
    return renderMiniPlayer(descriptor, state);
  }
  const button = document.createElement("button");
  button.type = "button";
  button.className = "control-strip-module";
  button.dataset.controlStripModule = descriptor.id;
  button.dataset.state = state.state as string;
  if (typeof descriptor.renderIcon === "function") {
    const renderedIcon = descriptor.renderIcon(state);
    if (renderedIcon) button.append(renderedIcon);
  } else {
    const iconId = typeof descriptor.icon === "function" ? descriptor.icon(state) : descriptor.icon || "document";
    drawInto(button, "controlStrip:icon", h(ControlStripIcon, { id: String(iconId) }));
  }
  const label = typeof descriptor.labelKey === "string" ? tr(descriptor.labelKey) : descriptor.id;
  const detail = state.detail ? ` · ${state.detail}` : "";
  button.setAttribute("aria-label", `${label}${detail}`);
  button.title = String(button.getAttribute("aria-label") || "");
  if (typeof descriptor.labelKey === "string") button.dataset.balloonHelp = `balloon_${descriptor.labelKey}`;
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  if (state.disabled === true) button.disabled = true;
  renderModuleGauge(button, descriptor, state);
  button.addEventListener("click", (event: MouseEvent) => onModuleClick(descriptor, button, event));
  bindModulePointerDrag(button, descriptor.id);
  return button;
}

function renderMiniPlayer(descriptor: ControlStripModuleDescriptor, state: ControlStripModuleState): HTMLElement {
  const player = document.createElement("div");
  player.className = "control-strip-module control-strip-mini-player";
  player.dataset.controlStripModule = descriptor.id;
  player.dataset.state = state.state as string;
  player.setAttribute("role", "group");
  player.setAttribute("aria-label", tr("control_strip_soundscape"));
  const prev = document.createElement("button");
  prev.type = "button";
  prev.className = "control-strip-mini-control";
  prev.dataset.miniPlayer = "previous";
  prev.setAttribute("aria-label", tr("control_strip_soundscape_previous"));
  prev.title = tr("control_strip_soundscape_previous");
  prev.textContent = "‹";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "control-strip-mini-control control-strip-mini-toggle";
  toggle.dataset.miniPlayer = "toggle-play";
  toggle.setAttribute(
    "aria-label",
    tr(state.isPlaying ? "control_strip_soundscape_pause" : "control_strip_soundscape_play"),
  );
  toggle.title = String(toggle.getAttribute("aria-label") || "");
  drawInto(toggle, "controlStrip:mini-toggle", h(ControlStripIcon, { id: state.isPlaying ? "pause" : "play" }));
  const next = document.createElement("button");
  next.type = "button";
  next.className = "control-strip-mini-control";
  next.dataset.miniPlayer = "next";
  next.setAttribute("aria-label", tr("control_strip_soundscape_next"));
  next.title = tr("control_strip_soundscape_next");
  next.textContent = "›";
  const title = document.createElement("button");
  title.type = "button";
  title.className = "control-strip-mini-title";
  title.textContent = state.detail || tr("control_strip_soundscape_no_track");
  title.title = String(title.textContent || "");
  title.setAttribute("aria-haspopup", "menu");
  title.addEventListener("click", (event: MouseEvent) => onModuleClick(descriptor, player, event));
  player.append(prev, toggle, next, title);
  bindModulePointerDrag(player, descriptor.id);
  player.addEventListener("click", (event: MouseEvent) => {
    const control = (event.target as Element | null)?.closest<HTMLElement>("[data-mini-player]");
    if (!control) return;
    event.preventDefault();
    event.stopPropagation();
    window.AISystem6Soundscape?.runMenuCommand?.(control.dataset.miniPlayer as string);
  });
  return player;
}

function updateMiniPlayer(
  button: HTMLElement,
  _descriptor: ControlStripModuleDescriptor,
  state: ControlStripModuleState,
): void {
  const toggle = button.querySelector<HTMLElement>('[data-mini-player="toggle-play"]');
  if (toggle) {
    toggle.setAttribute(
      "aria-label",
      tr(state.isPlaying ? "control_strip_soundscape_pause" : "control_strip_soundscape_play"),
    );
    toggle.title = String(toggle.getAttribute("aria-label") || "");
    const holder = toggle.querySelector(".sys-icon");
    if (holder) {
      // Replace the icon span's SVG, not the span: the holder keeps its
      // classes. systemIconSvg is the owned art the span wraps.
      holder.innerHTML = systemIconSvg(normalizeSystemIconId(state.isPlaying ? "pause" : "play"), { size: "mini" });
    }
  }
  const title = button.querySelector<HTMLElement>(".control-strip-mini-title");
  if (title && state.detail) {
    title.textContent = state.detail;
    title.title = state.detail;
  }
  button.dataset.state = state.state as string;
}

function renderModuleGauge(
  button: HTMLElement,
  descriptor: ControlStripModuleDescriptor,
  state: ControlStripModuleState,
): void {
  const previous = button.querySelector(".control-strip-gauge-wrap");
  previous?.remove();
  button.classList.remove("has-gauge");
  if (typeof descriptor.gauge !== "function") return;
  const gauge = descriptor.gauge(state);
  if (!gauge) return;
  button.classList.add("has-gauge");
  const wrap = document.createElement("span");
  wrap.className = "control-strip-gauge-wrap";
  const ratio = Math.max(0, Math.min(1, Number(gauge.ratio ?? 0)));
  drawInto(wrap, "controlStrip:gauge", h(ControlStripGaugeView, { ratio }));
  button.append(wrap);
}

function updateModuleButton(moduleId: string, button: HTMLElement): void {
  const descriptor = stripModuleRegistry.get(moduleId);
  if (!descriptor || !stripMount) return;
  const state = readModuleState(descriptor);
  if (!state || state.state === "unknown") {
    removeModuleButton(moduleId);
    return;
  }
  const wantsMini = !!descriptor.miniPlayer && !isNarrowScreen() && state.state === "ready";
  const isMini = button.classList.contains("control-strip-mini-player");
  if (wantsMini !== isMini) {
    // Track state or the viewport switched the presentation (plain module
    // button ↔ inline mini player); swap it in place.
    const next = renderModuleButton(descriptor);
    if (next) button.replaceWith(next);
    syncStripScrollButtons();
    return;
  }
  if (wantsMini) {
    updateMiniPlayer(button, descriptor, state);
    syncStripScrollButtons();
    return;
  }
  const iconId = typeof descriptor.icon === "function" ? descriptor.icon(state) : descriptor.icon || "document";
  const iconHolder = button.querySelector(".sys-icon");
  if (iconHolder) {
    iconHolder.innerHTML = systemIconSvg(normalizeSystemIconId(iconId), { size: "mini" });
  } else {
    drawInto(button, "controlStrip:icon", h(ControlStripIcon, { id: String(iconId) }));
  }
  const label = typeof descriptor.labelKey === "string" ? tr(descriptor.labelKey) : descriptor.id;
  const detail = state.detail ? ` · ${state.detail}` : "";
  button.setAttribute("aria-label", `${label}${detail}`);
  button.title = String(button.getAttribute("aria-label") || "");
  button.dataset.state = state.state as string;
  (button as HTMLButtonElement).disabled = state.disabled === true;
  renderModuleGauge(button, descriptor, state);
  syncStripScrollButtons();
}

function readModuleState(descriptor: ControlStripModuleDescriptor): ControlStripModuleState {
  if (typeof descriptor.state !== "function") return { state: "ready", detail: "", source: "static" };
  const state = descriptor.state();
  if (!state) return { state: "unknown", detail: "", source: descriptor.id };
  return state;
}

function removeModuleButton(moduleId: string): void {
  if (!stripMount) return;
  const mount = stripMount;
  const button = mount.querySelector(`[data-control-strip-module="${CSS.escape(moduleId)}"]`);
  button?.remove();
  const modules = mount.querySelector(".control-strip-modules");
  if (modules) {
    const buttons = syncStripToolbarStops(modules, 0);
    if (!buttons.some((item) => item.contains(document.activeElement))) {
      buttons[0]?.focus();
    }
  }
  syncStripScrollButtons();
}

// A module may be unknown at the initial render (its lazy source is still
// loading) and become ready a moment later. The per-module refresh path must
// then create its button in the correct slot instead of waiting for a full
// redraw that may never come.
function ensureModuleButton(moduleId: string): void {
  if (!stripEnabled || !stripMount) return;
  const mount = stripMount;
  const descriptor = stripModuleRegistry.get(moduleId);
  if (!descriptor || !moduleEnabled(moduleId)) return;
  const state = readModuleState(descriptor);
  if (!state || state.state === "unknown") return;
  if (mount.querySelector(`[data-control-strip-module="${CSS.escape(moduleId)}"]`)) return;
  const track = mount.querySelector(".control-strip-module-track");
  if (!track) return;
  const button = renderModuleButton(descriptor);
  if (!button) return;
  const ordered = (stripPrefs().moduleOrder || []).filter((id) => stripModuleRegistry.has(id));
  const index = ordered.indexOf(moduleId);
  const rendered = [...track.querySelectorAll<HTMLElement>(".control-strip-module")].map(
    (item) => item.dataset.controlStripModule || "",
  );
  const beforeId = rendered.find((id) => ordered.indexOf(id) > index);
  const beforeEl = beforeId ? track.querySelector(`[data-control-strip-module="${CSS.escape(beforeId)}"]`) : null;
  if (beforeEl) track.insertBefore(button, beforeEl);
  else track.append(button);
  syncStripToolbarStops(mount.querySelector(".control-strip-modules"), 0);
  syncStripScrollButtons();
}

// --- Refresh ---------------------------------------------------------------

// Per-module refresh updates the button and the open menu in place, so a
// streaming reply or an index job never closes the menu or steals focus. A
// full refresh (order/registry change) is deferred while a menu is open and
// coalesced to one frame.
function refreshStrip(moduleId?: string | null): void {
  if (!stripEnabled || !stripMount) return;
  const mount = stripMount;
  if (moduleId) {
    const button = mount.querySelector<HTMLElement>(`[data-control-strip-module="${CSS.escape(moduleId)}"]`);
    if (button) updateModuleButton(moduleId, button);
    else ensureModuleButton(moduleId);
    if (stripOpenMenu?.moduleId === moduleId) updateOpenMenu(moduleId);
    return;
  }
  if (stripOpenMenu) {
    stripRefreshDeferred = true;
    return;
  }
  if (stripRefreshFrame) return;
  const scheduleFrame = (callback: FrameRequestCallback): number =>
    typeof requestAnimationFrame === "function"
      ? requestAnimationFrame(callback)
      : window.setTimeout(() => callback(performance.now()), 0);
  stripRefreshFrame = scheduleFrame(() => {
    stripRefreshFrame = 0;
    if (!stripEnabled || !stripMount) return;
    renderAllModules();
  });
}

function refreshLanguage(): void {
  if (!stripMount) return;
  const mount = stripMount;
  const handle = mount.querySelector<HTMLElement>(".control-strip-handle");
  if (handle) {
    const collapsed = stripPrefs().collapsed === true;
    const label = tr(collapsed ? "control_strip_expand" : "control_strip_collapse");
    handle.setAttribute("aria-label", label);
    handle.title = label;
  }
  const back = mount.querySelector(".control-strip-scroll-back");
  const forward = mount.querySelector(".control-strip-scroll-forward");
  back?.setAttribute("aria-label", tr("control_strip_scroll_back"));
  forward?.setAttribute("aria-label", tr("control_strip_scroll_forward"));
  mount.querySelector(".control-strip-modules")?.setAttribute("aria-label", tr("control_strip_label"));
  for (const id of orderedEnabledModuleIds()) {
    const button = mount.querySelector<HTMLElement>(`[data-control-strip-module="${CSS.escape(id)}"]`);
    if (button) updateModuleButton(id, button);
  }
  if (stripOpenMenu) updateOpenMenu(stripOpenMenu.moduleId);
  renderSettings();
}

// --- Collapse / visibility -------------------------------------------------

function setStripCollapsed(value: boolean): void {
  stripSavePrefs({ collapsed: value === true });
  applyStripCollapsedClass();
  syncStripPlacementReserve();
  syncStripScrollButtons();
}

function applyStripCollapsedClass(): void {
  if (!stripMount) return;
  // Narrow screens default to the collapsed drawer (onStripViewportChange
  // writes collapsed: true when the viewport shrinks), but the toggle must
  // still be able to open it — forcing collapse here made the handle a
  // one-way switch on phones.
  const collapsed = stripPrefs().collapsed === true;
  stripMount.classList.toggle("is-collapsed", collapsed);
  const handle = stripMount.querySelector<HTMLElement>(".control-strip-handle");
  if (handle) {
    const label = tr(collapsed ? "control_strip_expand" : "control_strip_collapse");
    handle.setAttribute("aria-label", label);
    handle.title = label;
  }
}

function syncStripVisibleState(): void {
  if (!stripMount) return;
  const visible = stripPrefs().visible !== false;
  stripMount.hidden = !visible;
  syncMenuExtraExclusivity();
  if (visible) syncStripPlacementReserve();
}

// Control Strip modules and their menu-bar-extra descendants are alternative
// homes for the same system controls. Keep exactly one home visible while
// leaving unrelated extras (notifications and the clock) alone.
function syncMenuExtraExclusivity(): void {
  const stripOwnsExtras = stripEnabled && stripPrefs().visible !== false;
  document.querySelectorAll("[data-control-strip-counterpart]").forEach((extra) => {
    extra.classList.toggle("is-control-strip-counterpart-hidden", stripOwnsExtras);
    extra.setAttribute("aria-hidden", String(stripOwnsExtras));
  });
  if (stripOwnsExtras && typeof closeMenus === "function") closeMenus();
}

function toggleStripCollapsed(): void {
  setStripCollapsed(!(stripPrefs().collapsed === true));
}

function onHandleClick(): void {
  if (performance.now() < stripSuppressClickUntil) return;
  playSystemSound?.("click");
  toggleStripCollapsed();
  if (isNarrowScreen()) syncStripGeometry();
}

function syncStripPlacementReserve(): void {
  if (typeof document === "undefined") return;
  document.body.classList.toggle(
    "control-strip-expanded",
    stripEnabled && stripPrefs().visible !== false && !(stripPrefs().collapsed === true),
  );
}

// --- Geometry --------------------------------------------------------------

function controlStripReadToken(name: string, fallback: number): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name);
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function controlStripThickness(): number {
  const mount = stripMount;
  if (mount) {
    const rect = mount.getBoundingClientRect();
    if (rect.height) return rect.height;
  }
  return controlStripReadToken("--control-strip-thickness", 26);
}

function controlStripHandleWidth(): number {
  return controlStripReadToken("--control-strip-handle-width", 16);
}

function controlStripGeometryBounds(): {
  menuBarHeight: number;
  gap: number;
  thickness: number;
  viewportHeight: number;
  available: number;
} {
  const menuBar = document.querySelector(".menu-bar");
  const menuBarHeight =
    (menuBar as HTMLElement | null)?.offsetHeight || controlStripReadToken("--system-menu-height", 26);
  const gap = controlStripReadToken("--desk-edge-gap", 10);
  const thickness = controlStripThickness();
  const viewportHeight = window.innerHeight;
  const available = Math.max(
    0,
    viewportHeight - menuBarHeight - thickness - gap - (typeof deskDockReserve === "function" ? deskDockReserve() : 0),
  );
  return { menuBarHeight, gap, thickness, viewportHeight, available };
}

function controlStripMaxLength(): number {
  const handleWidth = controlStripHandleWidth();
  const scrollWidth = controlStripReadToken("--control-strip-scroll-button-width", 14);
  const moduleWidth = STRIP_MODULE_STEP;
  return Math.max(handleWidth + scrollWidth * 2 + moduleWidth, window.innerWidth - 16);
}

function syncStripGeometry(): void {
  if (!stripMount) return;
  const mount = stripMount;
  const prefs = stripPrefs();
  mount.dataset.edge = prefs.edge === "right" ? "right" : "left";
  if (isNarrowScreen()) return;
  const bounds = controlStripGeometryBounds();
  const maxLength = controlStripMaxLength();
  const expandedLength = Number(prefs.expandedLength);
  const length = expandedLength > 0 ? Math.min(expandedLength, maxLength) : 0;
  const clampedRatio = Math.max(0, Math.min(1, Number(prefs.offsetRatio) || 0));
  const top = bounds.menuBarHeight + clampedRatio * bounds.available;
  mount.style.setProperty("--control-strip-top", `${Math.round(top)}px`);
  mount.style.setProperty("--control-strip-length", length ? `${Math.round(length)}px` : "");
  mount.classList.toggle("is-fixed-length", length > 0);
  applyStripScrollOffset();
  syncStripScrollButtons();
}

function onStripViewportChange(): void {
  if (!stripEnabled) return;
  const prefs = stripPrefs();
  const maxLength = controlStripMaxLength();
  const patch: Partial<ControlStripState> = {};
  if (Number(prefs.expandedLength) > maxLength) patch.expandedLength = maxLength;
  if (isNarrowScreen() && prefs.collapsed !== true) patch.collapsed = true;
  if (Object.keys(patch).length) stripSavePrefs(patch);
  clampStripScrollOffset();
  syncStripGeometry();
  applyStripCollapsedClass();
  // Desktop ↔ phone resizes switch the Soundscape module between its inline
  // mini player and the plain drawer button.
  refreshStrip();
}

// --- Handle drag (resize / move) -------------------------------------------

function bindHandlePointerDrag(handle: HTMLElement): void {
  handle.addEventListener("pointerdown", (event: PointerEvent) => {
    if (isNarrowScreen() || event.button !== 0) return;
    stripDragSession = {
      kind: "handle",
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      mode: event.altKey ? "move" : "resize",
    };
    try {
      handle.setPointerCapture?.(event.pointerId);
    } catch {}
  });
  handle.addEventListener("pointermove", (event: PointerEvent) => {
    const session = stripDragSession;
    if (session?.kind !== "handle") return;
    if (!session.dragging) {
      if (Math.abs(event.clientX - session.startX) + Math.abs(event.clientY - session.startY) < STRIP_DRAG_THRESHOLD)
        return;
      session.dragging = true;
      handle.classList.add("is-dragging");
      stripSuppressClickUntil = performance.now() + 250;
    }
    const prefs = stripPrefs();
    if (session.mode === "move") {
      const bounds = controlStripGeometryBounds();
      const nextRatio = bounds.available > 0 ? (event.clientY - bounds.menuBarHeight) / bounds.available : 0;
      prefs.offsetRatio = Math.max(0, Math.min(1, nextRatio));
      const nextEdge = event.clientX < window.innerWidth / 2 ? "left" : "right";
      prefs.edge = nextEdge;
      if (stripMount) stripMount.dataset.edge = nextEdge;
      syncStripGeometry();
    } else {
      const maxLength = controlStripMaxLength();
      const nextLength = prefs.edge === "right" ? Math.max(0, window.innerWidth - event.clientX) : event.clientX;
      prefs.expandedLength = Math.max(0, Math.min(maxLength, Math.round(nextLength)));
      syncStripGeometry();
    }
  });
  const finish = (): void => {
    const session = stripDragSession;
    if (session?.kind !== "handle") return;
    stripDragSession = null;
    handle.classList.remove("is-dragging");
    if (!session.dragging) return;
    const prefs = stripPrefs();
    if (session.mode === "move") {
      stripSavePrefs({ edge: prefs.edge, offsetRatio: prefs.offsetRatio });
      if (typeof setStatus === "function") {
        setStatus(
          tr(
            "control_strip_moved",
            prefs.edge === "right" ? tr("control_strip_edge_right") : tr("control_strip_edge_left"),
          ),
        );
      }
    } else {
      stripSavePrefs({ expandedLength: prefs.expandedLength });
      if (typeof setStatus === "function") setStatus(tr("control_strip_resized"));
    }
    clampStripScrollOffset();
    syncStripGeometry();
  };
  handle.addEventListener("pointerup", finish);
  handle.addEventListener("pointercancel", () => {
    stripDragSession = null;
    handle.classList.remove("is-dragging");
  });
}

// Keyboard alternative for the handle: Shift+arrows resize, Option+arrows
// move or switch edges, Enter/Space collapse (native button click).
function onHandleKeydown(event: KeyboardEvent): void {
  if (isNarrowScreen()) return;
  const prefs = stripPrefs();
  const step = STRIP_MODULE_STEP;
  if (event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? step : -step;
    const maxLength = controlStripMaxLength();
    const next = Math.max(
      0,
      Math.min(maxLength, Math.round((prefs.expandedLength || 0) + (prefs.edge === "right" ? -delta : delta))),
    );
    stripSavePrefs({ expandedLength: next });
    syncStripGeometry();
    return;
  }
  if (event.altKey) {
    event.preventDefault();
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      const delta = event.key === "ArrowUp" ? -0.05 : 0.05;
      stripSavePrefs({ offsetRatio: Math.max(0, Math.min(1, (Number(prefs.offsetRatio) || 0) + delta)) });
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const nextEdge = prefs.edge === "right" ? "left" : "right";
      stripSavePrefs({ edge: nextEdge });
      if (stripMount) stripMount.dataset.edge = nextEdge;
    } else {
      return;
    }
    syncStripGeometry();
  }
}

// --- Module pointer drag (reorder / drag out) ------------------------------

function moduleDropTarget(event: { clientX: number }): { index: number; buttonId: string } {
  const edge = stripPrefs().edge === "right" ? "right" : "left";
  const ordered = (stripPrefs().moduleOrder || []).filter((id) => stripModuleRegistry.has(id));
  if (!stripMount) return { index: ordered.length, buttonId: "" };
  const buttons = [...stripMount.querySelectorAll<HTMLElement>(".control-strip-module")].filter(
    (button) => !button.classList.contains("is-dragging"),
  );
  const pointerX = event.clientX;
  const target =
    edge === "left"
      ? buttons.find((button) => {
          const rect = button.getBoundingClientRect();
          return rect.left + rect.width / 2 > pointerX;
        })
      : buttons.find((button) => {
          const rect = button.getBoundingClientRect();
          return rect.left + rect.width / 2 < pointerX;
        });
  if (!target) return { index: ordered.length, buttonId: "" };
  const index = ordered.indexOf(target.dataset.controlStripModule || "");
  return { index: index < 0 ? ordered.length : index, buttonId: target.dataset.controlStripModule || "" };
}

// Visual only: moving the dragged node in the DOM would drop its pointer
// capture (remove + reinsert), so the drag marks the insertion point instead
// and commits the order on pointerup.
function markStripDropIndex(targetButtonId?: string): void {
  const track = stripMount?.querySelector(".control-strip-module-track");
  if (!track) return;
  track.querySelectorAll(".is-drop-before").forEach((element) => {
    element.classList.remove("is-drop-before");
  });
  if (!targetButtonId) return;
  track.querySelector(`[data-control-strip-module="${CSS.escape(targetButtonId)}"]`)?.classList.add("is-drop-before");
}

function clearStripDropMarks(): void {
  stripMount?.querySelectorAll(".is-drop-before").forEach((element) => {
    element.classList.remove("is-drop-before");
  });
}

function bindModulePointerDrag(button: HTMLElement, moduleId: string): void {
  button.addEventListener("pointerdown", (event: PointerEvent) => {
    if (isNarrowScreen() || event.button !== 0) return;
    stripDragSession = {
      kind: "module",
      moduleId,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      reorder: event.altKey,
      targetIndex: -1,
    };
    try {
      button.setPointerCapture?.(event.pointerId);
    } catch {}
  });
  button.addEventListener("pointermove", (event: PointerEvent) => {
    const session = stripDragSession;
    if (session?.kind !== "module" || session.moduleId !== moduleId) return;
    if (!session.dragging) {
      if (Math.abs(event.clientX - session.startX) + Math.abs(event.clientY - session.startY) < STRIP_DRAG_THRESHOLD)
        return;
      session.dragging = true;
      stripSuppressClickUntil = performance.now() + 250;
      button.classList.add("is-dragging");
    }
    if (session.reorder) {
      const target = moduleDropTarget(event);
      session.targetIndex = target.index;
      session.targetButtonId = target.buttonId;
      markStripDropIndex(target.buttonId);
    }
  });
  const finish = (event: PointerEvent): void => {
    const session = stripDragSession;
    if (session?.kind !== "module" || session.moduleId !== moduleId) return;
    stripDragSession = null;
    button.classList.remove("is-dragging");
    if (!session.dragging) return;
    if (session.reorder) {
      const prefs = stripPrefs();
      const ordered = (prefs.moduleOrder || []).filter((id) => stripModuleRegistry.has(id));
      const from = ordered.indexOf(moduleId);
      if (from >= 0) ordered.splice(from, 1);
      let target = Math.max(0, session.targetIndex >= 0 ? session.targetIndex : ordered.length);
      if (from >= 0 && from < target && target < ordered.length) target -= 1;
      target = Math.max(0, Math.min(ordered.length, target));
      ordered.splice(target, 0, moduleId);
      clearStripDropMarks();
      stripSavePrefs({ moduleOrder: ordered });
      renderAllModules();
      if (typeof setStatus === "function") setStatus(tr("control_strip_reordered"));
      return;
    }
    clearStripDropMarks();
    if (!stripMount) return;
    const mountRect = stripMount.getBoundingClientRect();
    const inside =
      event.clientX >= mountRect.left &&
      event.clientX <= mountRect.right &&
      event.clientY >= mountRect.top &&
      event.clientY <= mountRect.bottom;
    if (!inside) {
      setModuleEnabled(moduleId, false);
      if (typeof setStatus === "function") setStatus(tr("control_strip_module_removed", moduleLabel(moduleId)));
    }
  };
  button.addEventListener("pointerup", finish);
  button.addEventListener("pointercancel", () => {
    stripDragSession = null;
    button.classList.remove("is-dragging");
  });
}

function moduleLabel(moduleId: string): string {
  const descriptor = stripModuleRegistry.get(moduleId);
  return descriptor?.labelKey ? tr(descriptor.labelKey) : moduleId;
}

// --- Module drop onto the strip --------------------------------------------

function handleModuleDrop(dragData?: { moduleId?: string } | null, event?: { clientX?: number } | null): void {
  const moduleId = dragData?.moduleId;
  if (!moduleId || !stripModuleRegistry.has(moduleId)) return;
  const prefs = stripPrefs();
  const disabled = new Set(prefs.disabledModules || []);
  disabled.delete(moduleId);
  const ordered = (prefs.moduleOrder || []).filter((id) => stripModuleRegistry.has(id));
  const target =
    typeof event?.clientX === "number"
      ? moduleDropTarget(event as { clientX: number })
      : { index: ordered.length, buttonId: "" };
  const from = ordered.indexOf(moduleId);
  if (from >= 0) ordered.splice(from, 1);
  let targetIndex = Math.max(0, target.index);
  if (from >= 0 && from < targetIndex && targetIndex < ordered.length) targetIndex -= 1;
  targetIndex = Math.max(0, Math.min(ordered.length, targetIndex));
  ordered.splice(targetIndex, 0, moduleId);
  stripSavePrefs({ disabledModules: dedupeIds([...disabled]), moduleOrder: ordered });
  ensureModuleRuntime(stripModuleRegistry.get(moduleId)).then(() => {
    if (stripEnabled) {
      attachModuleSubscription(stripModuleRegistry.get(moduleId));
      refreshStrip(moduleId);
    }
  });
  refreshStrip();
  scrollModuleIntoView(moduleId);
  if (typeof setStatus === "function") {
    setStatus(tr("control_strip_module_added", moduleLabel(moduleId)));
  }
}

// --- Module menus ----------------------------------------------------------

function onModuleClick(descriptor: ControlStripModuleDescriptor, button: HTMLElement, event?: Event): void {
  event?.stopPropagation();
  if (performance.now() < stripSuppressClickUntil) return;
  ensureModuleRuntime(descriptor);
  // Switching modules keeps the deferred redraw pending: flushing it here
  // would replace the very button this call is about to anchor the menu to.
  if (stripOpenMenu) closeStripMenu({ flush: false });
  const popover = document.createElement("div");
  popover.className = "menu-popover control-strip-menu";
  popover.dataset.controlStripMenu = descriptor.id;
  popover.setAttribute("role", "menu");
  // The module menu's face and size are the system's call, not a preference:
  // 89-control-strip.css takes the era's UI font and 60-responsive.css raises
  // the size on a touch screen. Nothing to set inline here.
  renderDescriptorMenu(descriptor, popover);
  if (!popover.children.length) return;
  if (typeof descriptor.renderMenu === "function") {
    // Shared menu renderers own their commands. Close the strip host after
    // their button handler (and any document-level delegation) has run.
    popover.addEventListener("click", (clickEvent: MouseEvent) => {
      const menuButton = (clickEvent.target as Element | null)?.closest("button");
      if (!menuButton) return;
      // data-action buttons pass through the global menu dispatcher, which
      // already supplies this sound. Renderer-owned buttons need it here.
      if (!menuButton.matches("[data-action]")) playSystemSound?.("menu");
      queueMicrotask(() => closeStripMenu());
    });
  }
  popover.addEventListener("keydown", moveStripMenuFocus);
  document.body.append(popover);
  const rect = button.getBoundingClientRect();
  const width = popover.offsetWidth || 180;
  popover.style.setProperty(
    "--control-strip-menu-left",
    `${Math.min(rect.left, Math.max(0, window.innerWidth - width - 8))}px`,
  );
  // Anchor to the strip itself, not the desk edge: the strip can be moved
  // vertically, while every module menu still opens immediately above it.
  popover.style.setProperty("--control-strip-menu-bottom", `${Math.max(0, window.innerHeight - rect.top + 2)}px`);
  button.classList.add("is-open");
  button.setAttribute("aria-expanded", "true");
  stripOpenMenu = { popover, button, moduleId: descriptor.id };
  document.addEventListener("pointerdown", closeStripMenuOnOutside, true);
  document.addEventListener("keydown", closeStripMenuOnEscape, true);
  popover.querySelector("button")?.focus();
}

function renderDescriptorMenu(descriptor: ControlStripModuleDescriptor, popover: HTMLElement): void {
  if (typeof descriptor.renderMenu === "function") {
    if (descriptor.menuClass) popover.classList.add(descriptor.menuClass);
    descriptor.renderMenu(popover);
    return;
  }
  const items = typeof descriptor.menu === "function" ? descriptor.menu() : [];
  renderMenuItems(popover, items);
}

function renderMenuItems(popover: HTMLElement, items: ControlStripModuleMenuItem[]): void {
  popover.replaceChildren();
  items.forEach((item) => {
    if (item.type === "separator") {
      popover.append(document.createElement("hr"));
      return;
    }
    if (item.type === "label") {
      const label = document.createElement("p");
      label.className = "menu-section-label";
      label.textContent = item.label as string;
      popover.append(label);
      return;
    }
    const menuItem = document.createElement("button");
    menuItem.type = "button";
    menuItem.setAttribute("role", "menuitem");
    menuItem.textContent = item.label as string;
    if (item.checked) menuItem.classList.add("is-checked");
    if (item.disabled) menuItem.disabled = true;
    menuItem.addEventListener("click", () => {
      playSystemSound?.("menu");
      closeStripMenu();
      item.run?.();
      refreshStrip(stripOpenMenu ? null : undefined);
      // On phones the drawer is a temporary status surface: picking a value
      // tucks it back to the handle, like the classic strip on small screens.
      if (isNarrowScreen()) setStripCollapsed(true);
    });
    popover.append(menuItem);
  });
}

function updateOpenMenu(moduleId: string): void {
  if (!stripOpenMenu || stripOpenMenu.moduleId !== moduleId) return;
  const descriptor = stripModuleRegistry.get(moduleId);
  if (!descriptor) {
    closeStripMenu();
    return;
  }
  const popover = stripOpenMenu.popover;
  const previousIndex = [...popover.querySelectorAll<HTMLButtonElement>("button")].indexOf(
    document.activeElement as HTMLButtonElement,
  );
  renderDescriptorMenu(descriptor, popover);
  const buttons = [...popover.querySelectorAll<HTMLButtonElement>("button")];
  if (buttons.length) {
    const target = buttons[Math.max(0, Math.min(previousIndex, buttons.length - 1))];
    if (previousIndex >= 0 && target && popover.contains(document.activeElement)) target.focus();
    else if (previousIndex < 0) target?.focus();
  }
}

function moveStripMenuFocus(event: KeyboardEvent): void {
  const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
  if (!step) return;
  const currentTarget = event.currentTarget as HTMLElement | null;
  if (!currentTarget) return;
  const items = [...currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  const current = items.indexOf(document.activeElement as HTMLButtonElement);
  if (!items.length) return;
  event.preventDefault();
  const target = items[(Math.max(0, current) + step + items.length) % items.length];
  target?.focus();
}

function closeStripMenuOnOutside(event: Event): void {
  if (!stripOpenMenu) return;
  const target = event.target as Node | null;
  if (!target) return;
  if (stripOpenMenu.popover.contains(target) || stripOpenMenu.button.contains(target)) return;
  closeStripMenu();
}

function closeStripMenuOnEscape(event: KeyboardEvent): void {
  if (event.key === "Escape") closeStripMenu({ restoreFocus: true });
}

function closeStripMenu({
  flush = true,
  restoreFocus = false,
}: {
  flush?: boolean;
  restoreFocus?: boolean;
} = {}): void {
  if (!stripOpenMenu) return;
  const moduleId = stripOpenMenu.button.dataset.controlStripModule;
  stripOpenMenu.popover.remove();
  stripOpenMenu.button.classList.remove("is-open");
  stripOpenMenu.button.setAttribute("aria-expanded", "false");
  document.removeEventListener("pointerdown", closeStripMenuOnOutside, true);
  document.removeEventListener("keydown", closeStripMenuOnEscape, true);
  stripOpenMenu = null;
  if (flush && stripRefreshDeferred) {
    stripRefreshDeferred = false;
    refreshStrip();
  }
  // Escape hands the keyboard back to the module button, which the deferred
  // redraw above may have replaced — find it again by slot, not by reference.
  if (restoreFocus) {
    stripMount?.querySelector<HTMLElement>(`[data-control-strip-module="${CSS.escape(moduleId || "")}"]`)?.focus();
  }
}

function closeModuleMenuIfOpen(moduleId: string): void {
  if (stripOpenMenu?.moduleId === moduleId) closeStripMenu({ restoreFocus: false });
}

// --- Scroll ----------------------------------------------------------------

function controlStripScrollRange(): number {
  if (!stripMount) return 0;
  const track = stripMount.querySelector<HTMLElement>(".control-strip-module-track");
  const modules = stripMount.querySelector<HTMLElement>(".control-strip-modules");
  if (!track || !modules) return 0;
  return Math.max(0, track.scrollWidth - modules.clientWidth);
}

function applyStripScrollOffset(): void {
  if (!stripMount || isNarrowScreen()) return;
  const offset = Math.max(0, Number(stripPrefs().scrollOffset) || 0);
  stripMount.style.setProperty("--control-strip-scroll", `${Math.min(offset, controlStripScrollRange())}px`);
  syncStripScrollButtons();
}

function clampStripScrollOffset(): void {
  const range = controlStripScrollRange();
  const offset = Math.max(0, Number(stripPrefs().scrollOffset) || 0);
  if (offset > range) stripSavePrefs({ scrollOffset: range });
}

function scrollStripBy(delta: number): void {
  if (isNarrowScreen()) {
    const modules = stripMount?.querySelector(".control-strip-modules");
    if (!modules) return;
    modules.scrollBy({ left: delta, behavior: "smooth" });
    return;
  }
  const range = controlStripScrollRange();
  const current = Math.max(0, Number(stripPrefs().scrollOffset) || 0);
  const next = Math.max(0, Math.min(range, current + delta));
  stripSavePrefs({ scrollOffset: next });
  applyStripScrollOffset();
}

function scrollModuleIntoView(moduleId?: string): void {
  if (!stripMount) return;
  const button = stripMount.querySelector<HTMLElement>(`[data-control-strip-module="${CSS.escape(moduleId || "")}"]`);
  if (!button) return;
  if (isNarrowScreen()) {
    button.scrollIntoView({ inline: "nearest", block: "nearest" });
    return;
  }
  const modules = stripMount.querySelector(".control-strip-modules");
  const track = stripMount.querySelector(".control-strip-module-track");
  if (!modules || !track) return;
  const modulesRect = modules.getBoundingClientRect();
  const buttonRect = button.getBoundingClientRect();
  const current = Math.max(0, Number(stripPrefs().scrollOffset) || 0);
  let next = current;
  if (buttonRect.left < modulesRect.left) {
    next = current - (modulesRect.left - buttonRect.left);
  } else if (buttonRect.right > modulesRect.right) {
    next = current + (buttonRect.right - modulesRect.right);
  }
  next = Math.max(0, Math.min(controlStripScrollRange(), Math.round(next)));
  stripSavePrefs({ scrollOffset: next });
  applyStripScrollOffset();
}

function syncStripScrollButtons(): void {
  if (!stripMount) return;
  const collapsed = stripPrefs().collapsed === true;
  const back = stripMount.querySelector<HTMLButtonElement>(".control-strip-scroll-back");
  const forward = stripMount.querySelector<HTMLButtonElement>(".control-strip-scroll-forward");
  if (!back || !forward) return;
  if (collapsed || isNarrowScreen()) {
    back.hidden = true;
    forward.hidden = true;
    return;
  }
  const range = controlStripScrollRange();
  const offset = Math.max(0, Number(stripPrefs().scrollOffset) || 0);
  back.hidden = range <= 0;
  forward.hidden = range <= 0;
  back.disabled = range <= 0 || offset <= 0;
  forward.disabled = range <= 0 || offset >= range;
  stripMount.classList.toggle("has-scroll-buttons", range > 0);
}

function onStripTrackWheel(event: WheelEvent): void {
  if (isNarrowScreen()) {
    const modules = stripMount?.querySelector<HTMLElement>(".control-strip-modules");
    if (!modules || controlStripScrollRange() <= 0) return;
    event.preventDefault();
    modules.scrollLeft += event.deltaY || event.deltaX;
    return;
  }
  if (controlStripScrollRange() <= 0) return;
  const delta = (event.deltaY || event.deltaX || 0) * (Math.abs(event.deltaY) > Math.abs(event.deltaX) ? 1 : 1);
  event.preventDefault();
  scrollStripBy(Math.round(delta));
}

// --- Subscriptions & runtimes ---------------------------------------------

function attachModuleSubscription(descriptor?: ControlStripModuleDescriptor): void {
  if (!descriptor) return;
  if (typeof descriptor.subscribe !== "function") return;
  if (stripSubscriptions.has(descriptor.id)) return;
  const unsubscribe = descriptor.subscribe(() => refreshStrip(descriptor.id));
  // Only a real unsubscribe marks the module as subscribed. A null return
  // (lazy adapter not loaded yet) leaves the slot open so the runtime-ready
  // re-attach can register the actual listener.
  if (typeof unsubscribe === "function") {
    stripSubscriptions.set(descriptor.id, unsubscribe);
  }
}

function detachModuleSubscription(moduleId: string): void {
  const unsubscribe = stripSubscriptions.get(moduleId);
  try {
    unsubscribe?.();
  } catch {}
  stripSubscriptions.delete(moduleId);
}

function ensureModuleRuntime(descriptor?: ControlStripModuleDescriptor): Promise<unknown> {
  if (!descriptor || typeof descriptor.ensureRuntime !== "function") return Promise.resolve();
  // Called through the descriptor each time, as the classic module did, so a
  // module that binds its loader to itself keeps working.
  const ensureRuntime = (): unknown => descriptor.ensureRuntime?.();
  try {
    return Promise.resolve(ensureRuntime()).catch(() => {
      // Lazy modules can fail once under load (script timeout, momentary
      // network stall). Retry once shortly after so the strip self-heals
      // instead of leaving the module permanently dark.
      return new Promise((resolve) => {
        setTimeout(() => {
          try {
            Promise.resolve(ensureRuntime())
              .catch(() => null)
              .then(resolve);
          } catch {
            resolve(null);
          }
        }, 1200);
      });
    });
  } catch {
    return Promise.resolve(null);
  }
}

function ensureModuleRuntimes(): void {
  for (const descriptor of listModules()) {
    attachModuleSubscription(descriptor);
    // The Soundscape adapter is lazy: the first attach may run before its API
    // exists. Re-attach once the runtime is actually loaded (idempotent), so
    // the strip's live updates work even though the window was never opened.
    ensureModuleRuntime(descriptor).then(() => {
      if (!stripEnabled) return;
      attachModuleSubscription(descriptor);
      refreshStrip(descriptor.id);
    });
  }
}

// --- Hotkey ----------------------------------------------------------------

function normalizeHotkeyKey(key: string): string {
  if (key === " ") return "Space";
  if (key.length === 1) return key.toUpperCase();
  return key;
}

function hotkeyPartsFromEvent(event: KeyboardEvent): string[] {
  const parts: string[] = [];
  if (event.ctrlKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.metaKey) parts.push("Cmd");
  if (event.shiftKey) parts.push("Shift");
  const key = normalizeHotkeyKey(event.key);
  if (!["Alt", "Control", "Ctrl", "Meta", "Shift"].includes(event.key) && key !== "") parts.push(key);
  return parts;
}

function formatHotkeyForDisplay(value: unknown): string {
  return String(value || "")
    .split("+")
    .map((part) => (part === "Alt" ? "Option" : part))
    .join("+");
}

function beginHotkeyRecording(): void {
  stripHotkeyRecording = true;
  if (controlStripHotkeyInput) {
    controlStripHotkeyInput.focus();
    controlStripHotkeyInput.setAttribute("aria-pressed", "true");
  }
}

function clearHotkey(): void {
  stripHotkeyRecording = false;
  stripSavePrefs({ hotkey: "" });
  renderSettings();
}

function captureHotkey(event: KeyboardEvent): void {
  if (!stripHotkeyRecording) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.key === "Escape") {
    stripHotkeyRecording = false;
    renderSettings();
    return;
  }
  const parts = hotkeyPartsFromEvent(event);
  const hasModifier = parts.some((part) => ["Ctrl", "Alt", "Cmd"].includes(part));
  const key = parts[parts.length - 1];
  if (!hasModifier || parts.length < 2 || ["Ctrl", "Alt", "Cmd", "Shift"].includes(key || "")) {
    if (typeof setStatus === "function") setStatus(tr("control_strip_hotkey_invalid"));
    return;
  }
  stripSavePrefs({ hotkey: parts.join("+") });
  stripHotkeyRecording = false;
  renderSettings();
  if (typeof setStatus === "function")
    setStatus(tr("control_strip_hotkey_set", formatHotkeyForDisplay(parts.join("+"))));
}

function handleStripHotkey(event: KeyboardEvent): void {
  const hotkey = stripPrefs().hotkey || "";
  if (!hotkey || !stripEnabled) return;
  const target = event.target as Element | null;
  const editable =
    !!target?.matches?.("input, textarea, select, [contenteditable='true'], [contenteditable='']") ||
    !!target?.closest?.("[contenteditable='true'], [contenteditable=''], input, textarea, select");
  if (editable) return;
  const parts = hotkeyPartsFromEvent(event);
  if (parts.join("+") !== hotkey) return;
  event.preventDefault();
  const prefs = stripPrefs();
  stripSavePrefs({ visible: prefs.visible === false });
  syncStripVisibleState();
  syncStripPlacementReserve();
  if (typeof setStatus === "function") {
    setStatus(tr(prefs.visible !== false ? "control_strip_hidden" : "control_strip_shown"));
  }
}

// --- Control Panel settings ------------------------------------------------

function renderSettings(): void {
  if (typeof controlStripModuleList === "undefined" || !controlStripModuleList) return;
  if (controlStripShowInput) controlStripShowInput.checked = stripPrefs().enabled === true;
  if (controlStripHotkeyInput) {
    controlStripHotkeyInput.value = stripPrefs().hotkey ? formatHotkeyForDisplay(stripPrefs().hotkey) : "";
    controlStripHotkeyInput.setAttribute("aria-pressed", stripHotkeyRecording ? "true" : "false");
  }
  renderModuleSettingsList();
}

function renderModuleSettingsList(): void {
  if (typeof controlStripModuleList === "undefined" || !controlStripModuleList) return;
  controlStripModuleList.replaceChildren();
  const known = [...stripModuleRegistry.values()].sort((a, b) => Number(a.defaultOrder) - Number(b.defaultOrder));
  const prefs = stripPrefs();
  const disabled = new Set(prefs.disabledModules || []);
  const ordered = (prefs.moduleOrder || []).filter((id) => stripModuleRegistry.has(id));
  const rows: Array<{ descriptor: ControlStripModuleDescriptor; enabled: boolean }> = [];
  for (const id of ordered) {
    const descriptor = stripModuleRegistry.get(id);
    if (descriptor) rows.push({ descriptor, enabled: !disabled.has(id) });
  }
  for (const descriptor of known) {
    if (rows.some((row) => row.descriptor.id === descriptor.id)) continue;
    rows.push({ descriptor, enabled: !disabled.has(descriptor.id) });
  }
  rows.forEach((row, index) => {
    const item = document.createElement("li");
    item.className = "control-strip-module-row";
    item.dataset.controlStripSettingsModule = row.descriptor.id;
    item.classList.toggle("is-selected", stripSelectedModuleId === row.descriptor.id);
    item.classList.toggle("is-disabled", !row.enabled);
    const icon = document.createElement("span");
    icon.className = "control-strip-settings-icon";
    drawInto(
      icon,
      "controlStrip:settings-icon",
      h(ControlStripIcon, { id: String(row.descriptor.finderIcon || "document") }),
    );
    const name = document.createElement("span");
    name.className = "control-strip-settings-name";
    name.textContent = moduleLabel(row.descriptor.id);
    const state = document.createElement("span");
    state.className = "control-strip-settings-state";
    state.textContent = row.enabled ? tr("control_strip_module_enabled") : tr("control_strip_module_disabled");
    item.append(icon, name, state);
    if (index === 0) item.querySelector(".control-strip-settings-name")?.setAttribute("data-first", "true");
    controlStripModuleList.append(item);
  });
  updateModuleSettingsButtons();
}

let stripSelectedModuleId = "";

function selectModuleInSettings(moduleId: string): void {
  if (!stripModuleRegistry.has(moduleId)) return;
  stripSelectedModuleId = moduleId;
  renderModuleSettingsList();
}

// Double-clicking a module in the Control Panel tab opens the window that owns
// it; a module with no single owner (Long Tasks) answers with a short
// description rather than pretending to launch an app.
function openModuleOwner(moduleId: string): void {
  const descriptor = stripModuleRegistry.get(moduleId);
  if (!descriptor) {
    if (typeof setStatus === "function") setStatus(tr("control_strip_module_missing"));
    return;
  }
  if (descriptor.openOwner && typeof window.AISystem6WindowManager?.openWindow === "function") {
    window.AISystem6WindowManager.openWindow(descriptor.openOwner);
    return;
  }
  if (typeof setStatus === "function") {
    setStatus(tr("control_strip_module_info", tr(descriptor.labelKey || "control_strip_module")));
  }
}

function selectedSettingsModule(): string {
  return stripModuleRegistry.has(stripSelectedModuleId) ? stripSelectedModuleId : "";
}

function syncStripSettingsButtonReason(
  button: HTMLButtonElement | null | undefined,
  unavailable: unknown,
  reasonKey: string,
): void {
  if (!button) return;
  if (unavailable) {
    button.dataset.balloonHelpDisabled = reasonKey;
    button.dataset.balloonHelp = reasonKey;
  } else if (button.dataset.balloonHelpDisabled === reasonKey) {
    delete button.dataset.balloonHelpDisabled;
    delete button.dataset.balloonHelp;
  }
}

function updateModuleSettingsButtons(): void {
  const selected = selectedSettingsModule();
  const selectReason = "balloon_control_strip_select_module";
  if (!selected) {
    [controlStripMoveUpButton, controlStripMoveDownButton, controlStripEnableButton, controlStripDisableButton].forEach(
      (button) => {
        if (!button) return;
        button.disabled = true;
        button.classList.remove("default");
        syncStripSettingsButtonReason(button, true, selectReason);
      },
    );
    return;
  }
  const prefs = stripPrefs();
  const ordered = (prefs.moduleOrder || []).filter((id) => stripModuleRegistry.has(id));
  const index = ordered.indexOf(selected);
  const disabled = new Set(prefs.disabledModules || []);
  const canEnable = disabled.has(selected);
  const canDisable = !disabled.has(selected);
  const atTop = index <= 0;
  const atBottom = index < 0 || index >= ordered.length - 1;
  // Module already chosen: replace the "select first" reason with the real
  // edge / already-on reasons so a grey Move Up says "already at the top".
  if (controlStripMoveUpButton) {
    controlStripMoveUpButton.disabled = atTop;
    syncStripSettingsButtonReason(controlStripMoveUpButton, false, selectReason);
    syncStripSettingsButtonReason(controlStripMoveUpButton, atTop, "balloon_control_strip_move_top");
  }
  if (controlStripMoveDownButton) {
    controlStripMoveDownButton.disabled = atBottom;
    syncStripSettingsButtonReason(controlStripMoveDownButton, false, selectReason);
    syncStripSettingsButtonReason(controlStripMoveDownButton, atBottom, "balloon_control_strip_move_bottom");
  }
  if (controlStripEnableButton) {
    controlStripEnableButton.disabled = !canEnable;
    // One primary path: Enable is the default only while the selected module
    // is off. Disable stays a secondary verb beside it.
    controlStripEnableButton.classList.toggle("default", canEnable);
    syncStripSettingsButtonReason(controlStripEnableButton, false, selectReason);
    syncStripSettingsButtonReason(controlStripEnableButton, !canEnable, "balloon_control_strip_already_enabled");
  }
  if (controlStripDisableButton) {
    controlStripDisableButton.disabled = !canDisable;
    controlStripDisableButton.classList.remove("default");
    syncStripSettingsButtonReason(controlStripDisableButton, false, selectReason);
    syncStripSettingsButtonReason(controlStripDisableButton, !canDisable, "balloon_control_strip_already_disabled");
  }
}

function moveModuleInSettings(direction: number): void {
  const selected = selectedSettingsModule();
  if (!selected) return;
  const prefs = stripPrefs();
  const ordered = (prefs.moduleOrder || []).filter((id) => stripModuleRegistry.has(id));
  const from = ordered.indexOf(selected);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= ordered.length) return;
  const first = ordered[from];
  const second = ordered[to];
  if (first === undefined || second === undefined) return;
  ordered[from] = second;
  ordered[to] = first;
  stripSavePrefs({ moduleOrder: ordered });
  refreshStrip();
  renderModuleSettingsList();
}

function setModuleEnabledFromSettings(enabled: boolean): void {
  const selected = selectedSettingsModule();
  if (!selected) return;
  setModuleEnabled(selected, enabled);
  renderModuleSettingsList();
  if (typeof setStatus === "function") {
    setStatus(
      enabled
        ? tr("control_strip_module_added", moduleLabel(selected))
        : tr("control_strip_module_removed", moduleLabel(selected)),
    );
  }
}

function resetToDefaults(): void {
  const ordered = [...stripModuleRegistry.values()]
    .sort((a, b) => Number(a.defaultOrder) - Number(b.defaultOrder))
    .map((descriptor) => descriptor.id);
  const disabledModules = [...stripModuleRegistry.values()]
    .filter((descriptor) => descriptor.defaultEnabled === false)
    .map((descriptor) => descriptor.id);
  stripSavePrefs({
    visible: true,
    collapsed: false,
    edge: "left",
    offsetRatio: 0.9,
    expandedLength: 0,
    moduleOrder: ordered,
    disabledModules,
    scrollOffset: 0,
    hotkey: "",
  });
  stripSelectedModuleId = "";
  refreshStrip();
  renderSettings();
  if (typeof setStatus === "function") setStatus(tr("control_strip_reset_done"));
}

// --- Public API ------------------------------------------------------------

// The AISystem6ControlStrip object stays in features/control-strip.js (it is
// the module's public face); this reader is the one live handle into the strip
// it cannot close over: the mount exists only while the strip is enabled.
function getControlStripMount(): HTMLElement | null {
  return stripMount;
}

const controlStripWindow = {
  isNarrowScreen,
  stripPrefs,
  stripSavePrefs,
  ensureModulesLoaded,
  registerBuiltinModules,
  isValidModuleDescriptor,
  registerModule,
  unregisterModule,
  listModules,
  dedupeIds,
  reconcileModuleState,
  orderedEnabledModuleIds,
  moduleEnabled,
  setModuleEnabled,
  ensureStripMount,
  enable,
  disable,
  isEnabled,
  buildStripShell,
  renderAllModules,
  syncStripToolbarStops,
  moveStripToolbarFocus,
  renderModuleButton,
  renderMiniPlayer,
  updateMiniPlayer,
  renderModuleGauge,
  updateModuleButton,
  readModuleState,
  removeModuleButton,
  ensureModuleButton,
  refreshStrip,
  refreshLanguage,
  setStripCollapsed,
  applyStripCollapsedClass,
  syncStripVisibleState,
  syncMenuExtraExclusivity,
  toggleStripCollapsed,
  onHandleClick,
  syncStripPlacementReserve,
  controlStripReadToken,
  controlStripThickness,
  controlStripHandleWidth,
  controlStripGeometryBounds,
  controlStripMaxLength,
  syncStripGeometry,
  onStripViewportChange,
  bindHandlePointerDrag,
  onHandleKeydown,
  moduleDropTarget,
  markStripDropIndex,
  clearStripDropMarks,
  bindModulePointerDrag,
  moduleLabel,
  handleModuleDrop,
  onModuleClick,
  renderDescriptorMenu,
  renderMenuItems,
  updateOpenMenu,
  moveStripMenuFocus,
  closeStripMenuOnOutside,
  closeStripMenuOnEscape,
  closeStripMenu,
  closeModuleMenuIfOpen,
  controlStripScrollRange,
  applyStripScrollOffset,
  clampStripScrollOffset,
  scrollStripBy,
  scrollModuleIntoView,
  syncStripScrollButtons,
  onStripTrackWheel,
  attachModuleSubscription,
  detachModuleSubscription,
  ensureModuleRuntime,
  ensureModuleRuntimes,
  normalizeHotkeyKey,
  hotkeyPartsFromEvent,
  formatHotkeyForDisplay,
  beginHotkeyRecording,
  clearHotkey,
  captureHotkey,
  handleStripHotkey,
  renderSettings,
  renderModuleSettingsList,
  selectModuleInSettings,
  openModuleOwner,
  selectedSettingsModule,
  syncStripSettingsButtonReason,
  updateModuleSettingsButtons,
  moveModuleInSettings,
  setModuleEnabledFromSettings,
  resetToDefaults,
  getControlStripMount,
} as const;

export function installControlStripWindow(): void {
  Object.assign(window, controlStripWindow);
}
