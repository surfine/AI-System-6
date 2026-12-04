// @ts-check
// WM4 — Window Shade "glance": a temporary, non-destructive look at a
// collapsed window.
//
// Two parts live here so the hover path, the Escape block, the exact
// inert/aria restore and the peek guard have a single owner:
//   1. GlanceIntent — a behavioural port of the WindowShade prototype
//      prototype/Core/GlanceIntent.swift (MIT), source commit
//      b271fcfb843e5caeb89c4e4960c9c8524f232ed6. Times are MONOTONIC
//      MILLISECONDS here (Swift uses seconds). Pure judgement: no DOM, no
//      timers, no storage, no model or media work.
//   2. The display adapter — it declares which windows may be previewed
//      read-only, drives the eager beginPeek/endPeek/commitPeek path in
//      window-manager, and makes the preview inert without mutating identity.
//
// Lazy module: windowshade-entry loads it on the first title-bar hover, so the
// boot disk never pays for it. Prewarm is deliberately a no-op: no screenshot,
// no parsing, no task.
import { commitPeek } from "./window-manager.ts";
import { setInlineStyleValue } from "./working-session.ts";

(() => {
  if (window.AISystem6WindowPeekLoaded) return;

  type GlanceTiming={ intentDelay: number; leaveGrace: number; menuHandoffGrace: number; };
  // The open phase never carries menuHandoffUntil (that lives on the intent);
  // it is declared absent so nextDeadline's read of it types as undefined.
  type GlancePhase=
    | { kind: "idle"; id?: undefined; }
    | { kind: "arming"; id: string; since: number; }
    | { kind: "open"; id: string; leftAt: number|null; menuHandoffUntil?: undefined; };
  type GlanceEffectKind="open"|"close"|"discard"|"prewarm";
  type GlanceEffect={ kind: GlanceEffectKind; id: string; };
  type GlanceSample={ strip?: string|null; overGlance?: boolean; overControls?: boolean; };
  class GlanceIntent {
    declare timing: Readonly<GlanceTiming>;
    declare phase: GlancePhase;
    declare blocked: Set<string>;
    declare menuHandoffUntil: number|null;
    declare lastTime: number;
    constructor({ intentDelay = 220, leaveGrace = 160, menuHandoffGrace = 1200 }: Partial<GlanceTiming> = {}) {
      for (const value of [intentDelay, leaveGrace, menuHandoffGrace]) {
        if (!Number.isFinite(value) || value < 0) throw new RangeError("Invalid glance timing.");
      }
      this.timing = Object.freeze({ intentDelay, leaveGrace, menuHandoffGrace });
      this.phase = { kind: "idle" };
      this.blocked = new Set();
      this.menuHandoffUntil = null;
      this.lastTime = -Infinity;
    }
    time(time: number): number {
      if (!Number.isFinite(time) || time < this.lastTime) throw new RangeError("Monotonic time required.");
      this.lastTime = time;
      return time;
    }
    id(id: unknown): string {
      if (typeof id !== "string" || !id) throw new TypeError("A nonempty window ID is required.");
      return id;
    }
    get activeID() { return this.phase.id ?? null; }
    get isOpen() { return this.phase.kind === "open"; }
    get needsSampling() { return this.phase.kind !== "idle"; }
    block(id: string): GlanceEffect[] { this.blocked.add(this.id(id)); return []; }
    unblock(id: string): GlanceEffect[] { this.blocked.delete(this.id(id)); return []; }
    effect(kind: GlanceEffectKind, id: string): GlanceEffect { return { kind, id }; }
    entered(id: string, time: number): GlanceEffect[] {
      this.id(id); this.time(time);
      if (this.blocked.has(id)) return [];
      this.menuHandoffUntil = null;
      const old = this.phase;
      if (old.kind === "arming" && old.id === id) return [];
      if (old.kind === "open" && old.id === id) {
        this.phase = { kind: "open", id, leftAt: null }; return [];
      }
      this.phase = { kind: "arming", id, since: time };
      return [
        ...(old.kind === "idle" ? [] : [this.effect(old.kind === "open" ? "close" : "discard", old.id)]),
        this.effect("prewarm", id),
      ];
    }
    clicked(id: string, time: number): GlanceEffect[] {
      this.id(id); this.time(time);
      this.blocked.delete(id); this.menuHandoffUntil = null;
      const old = this.phase;
      this.phase = { kind: "open", id, leftAt: null };
      if (old.kind === "open" && old.id === id) return [];
      if (old.kind === "arming" && old.id === id) return [this.effect("open", id)];
      return [
        ...(old.kind === "idle" ? [] : [this.effect(old.kind === "open" ? "close" : "discard", old.id)]),
        this.effect("prewarm", id), this.effect("open", id),
      ];
    }
    menuSelected(id: string, time: number): GlanceEffect[] {
      const effects = this.clicked(id, time);
      this.menuHandoffUntil = time + this.timing.menuHandoffGrace;
      return effects;
    }
    sample({ strip = null, overGlance = false, overControls = false }: GlanceSample = {}, time: number): GlanceEffect[] {
      this.time(time);
      if (strip !== null) this.id(strip);
      const phase = this.phase;
      if (phase.kind === "idle") return [];
      const id = phase.id;
      if (phase.kind === "arming") {
        if (strip !== id) { this.phase = { kind: "idle" }; return [this.effect("discard", id)]; }
        if (overControls) { this.phase = { ...phase, since: time }; return []; }
        if (time - phase.since < this.timing.intentDelay) return [];
        this.phase = { kind: "open", id, leftAt: null };
        return [this.effect("open", id)];
      }
      if (strip === id || overGlance) {
        this.menuHandoffUntil = null;
        this.phase = { kind: "open", id, leftAt: null }; return [];
      }
      if (strip !== null && !this.blocked.has(strip)) {
        this.menuHandoffUntil = null;
        this.phase = { kind: "arming", id: strip, since: time };
        return [this.effect("close", id), this.effect("prewarm", strip)];
      }
      if (this.menuHandoffUntil !== null && time < this.menuHandoffUntil) return [];
      this.menuHandoffUntil = null;
      if (phase.leftAt === null) { this.phase = { ...phase, leftAt: time }; return []; }
      if (time - phase.leftAt < this.timing.leaveGrace) return [];
      this.phase = { kind: "idle" }; return [this.effect("close", id)];
    }
    cancel(): GlanceEffect[] {
      this.menuHandoffUntil = null;
      const old = this.phase;
      this.phase = { kind: "idle" };
      return old.kind === "idle" ? [] : [this.effect(old.kind === "open" ? "close" : "discard", old.id)];
    }
    forget(id: string): GlanceEffect[] {
      this.blocked.delete(this.id(id));
      return this.activeID === id ? this.cancel() : [];
    }
    /** Event-driven host: arm one timeout for this instant, never poll at idle. */
    nextDeadline(): number|null|undefined {
      const p = this.phase;
      if (p.kind === "arming") return p.since + this.timing.intentDelay;
      if (p.kind === "open" && this.menuHandoffUntil !== null) return p.menuHandoffUntil;
      if (p.kind === "open" && p.leftAt !== null) return p.leftAt + this.timing.leaveGrace;
      return null;
    }
  }

  const intent = new GlanceIntent();
  const clock = () => performance.now();
  const windowFor = (id: string): HTMLElement|null => (typeof window.AISystem6WindowManager?.getWindow === "function" ? window.AISystem6WindowManager.getWindow(id) : null);

  // The WM4 capability is declared in window-registry: "same-dom-readonly"
  // windows may show their own collapsed body, read-only; everything else is
  // "metadata" (title/icon only) and never opens a DOM preview here.
  function capability(win: HTMLElement|null|undefined): string {
    const name = win?.dataset?.window;
    if (typeof window.AISystem6WindowRegistry.windowPreviewCapability === "function") return window.AISystem6WindowRegistry.windowPreviewCapability(name);
    return "metadata";
  }
  function canPreview(win: HTMLElement|null|undefined): boolean {
    if (!win?.isConnected || !win.classList.contains("is-collapsed")) return false;
    if (win.matches(".is-hidden, .is-app-hidden, .is-minimized, .is-fullscreen, .is-mobile-fullscreen")) return false;
    if (win.dataset.windowShadePeek === "false") return false;
    if (capability(win) !== "same-dom-readonly") return false;
    if (win.querySelector("input[type='password']")) return false;
    if (win.querySelector("iframe") && !peekHeldAppSnapshot(win)) return false;
    return !!win.querySelector(":scope > .title-bar");
  }

  type Presentation={ node: HTMLElement; inert: boolean; aria: string|null; };
  let activeWindowID: string|null = null;
  let activeKind: string|null = null;
  let deadline = 0;
  let previousStrip: string|null|undefined = null;
  let lastSample: GlanceSample = Object.freeze({ strip: null, overGlance: false, overControls: false });
  const presentations = new Map<string, Presentation[]>();

  // Read-only, identity-preserving presentation: the exact prior inert and
  // aria-hidden of each content node is recorded and restored, never blanket
  // set false. The window remains logically collapsed the whole time.
  function contentNodes(win: HTMLElement): HTMLElement[] {
    return Array.from(win.children as HTMLCollectionOf<HTMLElement>).filter((node) => !node.classList.contains("title-bar"));
  }
  function adopt(id: string, win: HTMLElement): void {
    const nodes = contentNodes(win).map((node): Presentation => ({
      node,
      inert: node.inert === true,
      aria: node.getAttribute("aria-hidden"),
    }));
    presentations.set(id, nodes);
    nodes.forEach((entry) => { const { node } = entry;
      node.inert = true;
      node.setAttribute("aria-hidden", "true");
    });
  }
  function restore(id: string): void {
    const nodes = presentations.get(id) || [];
    presentations.delete(id);
    nodes.forEach((entry) => { const { node, inert, aria } = entry;
      if (!node.isConnected) return;
      node.inert = inert;
      if (aria === null) node.removeAttribute("aria-hidden");
      else node.setAttribute("aria-hidden", aria);
    });
  }

  // A preview must not outlive its window: hide, close, minimize, or a state
  // change into full screen ends the glance. One observer per open preview.
  let guard: MutationObserver|null = null;
  function watch(id: string): void {
    unwatch();
    const win = windowFor(id);
    if (!win || typeof MutationObserver !== "function") return;
    guard = new MutationObserver(() => {
      const target = windowFor(id);
      if (!target || !target.isConnected
        || target.matches(".is-hidden, .is-app-hidden, .is-minimized, .is-fullscreen, .is-mobile-fullscreen")) forget(id);
    });
    guard.observe(win, { attributes: true, attributeFilter: ["class"] });
  }
  function unwatch() {
    guard?.disconnect();
    guard = null;
  }

  function open(id: string): boolean {
    const win = windowFor(id);
    if (!win || !canPreview(win)) { restore(id); return false; }
    if (activeWindowID && activeWindowID !== id) close(activeWindowID);
    adopt(id, win);
    // The eager geometry lives in window-manager; this never writes style.
    const shown = beginPeek(win);
    if (!shown) { restore(id); return false; }
    activeWindowID = id;
    activeKind = capability(win);
    watch(id);
    return true;
  }

  function close(id: string): void {
    if (activeWindowID === id) { activeWindowID = null; activeKind = null; }
    unwatch();
    const win = windowFor(id);
    if (win) endPeek(win);
    else if (typeof cancelAllWindowPeeks === "function") cancelAllWindowPeeks();
    restore(id);
  }

  function apply(effects: readonly GlanceEffect[]|null|undefined): void {
    (effects || []).forEach((entry) => { const { kind, id } = entry;
      if (kind === "open") open(id);
      else if (kind === "close" || kind === "discard") close(id);
      // prewarm is deliberately a no-op.
    });
  }

  function clearDeadline() {
    clearTimeout(deadline);
    deadline = 0;
  }
  function schedule() {
    clearDeadline();
    const at = intent.nextDeadline();
    if (at === null) return;
    deadline = setTimeout(() => {
      deadline = 0;
      apply(intent.sample(lastSample, clock()));
      schedule();
    }, Math.max(1, (at ?? Number.NaN) - clock()));
  }
  function sample(next: GlanceSample|null|undefined): GlanceSample {
    const value = next || lastSample;
    lastSample = value;
    apply(intent.sample(value, clock()));
    schedule();
    return value;
  }

  // The entry feeds every pointer move here: entering a strip arms the intent,
  // movement between the strip and the temporary surface stays one interaction.
  function move(next: GlanceSample): void {
    lastSample = next;
    // Blocked after an Escape until the pointer truly leaves that strip once.
    if (previousStrip && previousStrip !== next.strip) intent.unblock(previousStrip);
    previousStrip = next.strip;
    if (next.overControls && next.strip && !intent.isOpen) { cancel({}); return; }
    if (next.strip && !next.overControls && intent.activeID !== next.strip) {
      apply(intent.entered(next.strip, clock()));
    }
    apply(intent.sample(next, clock()));
    schedule();
  }

  function flush() {
    clearDeadline();
    apply(intent.sample(lastSample, clock()));
    schedule();
  }

  function cancel({ blockUntilLeave = false }: { blockUntilLeave?: boolean; } = {}): void {
    const id = intent.activeID;
    // An Escape-driven cancel must not let a pointer that never left the strip
    // restart the intent clock; block that window until it leaves once.
    if (blockUntilLeave && id && lastSample.strip === id) intent.block(id);
    clearDeadline();
    apply(intent.cancel());
  }

  function forget(id: string): void {
    const effects = intent.forget(id);
    apply(effects);
    if (activeWindowID === id) close(id);
  }

  function commit(win: HTMLElement|null|undefined): boolean {
    if (!win) return false;
    clearDeadline();
    // commitPeek stays in window-manager: it is the one peek verb that TOGGLES
    // the shade (the writer clicked the temporary surface and asked to unroll),
    // and this module's presentation half must never toggle it.
    if (typeof commitPeek === "function") return commitPeek(win);
    return false;
  }

  // Right-click on an open glance hands off to the arrange menu: the intent
  // keeps the preview for the 1200ms handoff window. The last sample is cleared
  // so the handoff clock, not a stale strip hit, decides when to close.
  function menuHandoff(time: number = clock()): GlanceEffect[] {
    if (!intent.activeID) return [];
    intent.menuSelected(intent.activeID, time);
    lastSample = Object.freeze({ strip: null, overGlance: false, overControls: false });
    schedule();
    return [];
  }

  type FocusReturn=Element&{ focus?: (options?: FocusOptions) => void; };
  let explicitFocus: FocusReturn|null = null;
  function show(win: HTMLElement, returnFocus: FocusReturn|null = document.activeElement): boolean {
    clearDeadline(); cancel();
    if (!canPreview(win)) return false;
    explicitFocus = returnFocus;
    apply(intent.clicked(win.dataset.window ?? "", clock()));
    return true;
  }
  if (typeof document !== "undefined") document.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "Escape" && explicitFocus) { const target = explicitFocus; explicitFocus = null; cancel(); target?.focus?.({ preventScroll: true }); }
  });
// Temporary shade peek: the durable state stays collapsed. No Working Session
// write, no MRU change, no focus steal, no second DOM identity.
let shadePeekWindow: HTMLElement|null = null;

// A frame is a document the desk may not reach into (app extraction, plan
// 3.7), so a window holding one peeks only when a bridged app has handed over
// a picture of itself. While the peek lasts the picture stands where the frame
// is and the frame is hidden: a hover never waits on the frame, and the
// glance shows what the app last drew rather than a live surface it cannot
// make read-only. DOOM and OpenTTD are not bridged and never peek.
type HeldAppSnapshot={ bitmap: ImageBitmap; width: number; height: number; scale: number; };
type SnapshotBridgeHost=NonNullable<Window["AISystem6AppBridgeHost"]>&{
  heldSnapshot?: (win: Element|null|undefined) => HeldAppSnapshot|null;
  heldSnapshotUrl?: (win: Element|null|undefined) => string|null;
};
function snapshotBridgeHost(): SnapshotBridgeHost|undefined {
  return window.AISystem6AppBridgeHost;
}
function peekHeldAppSnapshot(win: HTMLElement): HeldAppSnapshot|null {
  return snapshotBridgeHost()?.heldSnapshot?.(win) || null;
}

type PeekFrameCover={ frame: HTMLIFrameElement; cover: HTMLImageElement; display: string; };
const peekFrameCovers = new WeakMap<HTMLElement, PeekFrameCover[]>();
function coverPeekFrames(win: HTMLElement): void {
  // Once per peek. A second cover would record the hidden frame as its own
  // original state and leave it hidden after the peek ended.
  if (peekFrameCovers.has(win)) return;
  const url = snapshotBridgeHost()?.heldSnapshotUrl?.(win);
  if (!url) return;
  const covered: PeekFrameCover[] = [];
  win.querySelectorAll("iframe").forEach((frame) => {
    const cover = document.createElement("img");
    cover.className = "app-snapshot-cover";
    cover.alt = "";
    cover.setAttribute("aria-hidden", "true");
    cover.draggable = false;
    cover.src = url;
    cover.style.cssText = "display:block;width:100%;height:100%;object-fit:fill;pointer-events:none;";
    covered.push({ frame, cover, display: frame.style.getPropertyValue("display") });
    frame.style.setProperty("display", "none");
    frame.after(cover);
  });
  peekFrameCovers.set(win, covered);
}
function uncoverPeekFrames(win: HTMLElement): void {
  (peekFrameCovers.get(win) || []).forEach((entry) => { const { frame, cover, display } = entry;
    cover.remove();
    if (display) frame.style.setProperty("display", display);
    else frame.style.removeProperty("display");
  });
  peekFrameCovers.delete(win);
}

function canPeekWindow(win: HTMLElement|null|undefined): win is HTMLElement {
  if (!win?.isConnected || !win.classList.contains("is-collapsed")) return false;
  if (win.matches(".is-hidden, .is-app-hidden, .is-minimized, .is-fullscreen, .is-mobile-fullscreen")) return false;
  if (win.dataset.windowShadePeek === "false") return false;
  if (win.querySelector("input[type='password']")) return false;
  if (win.querySelector("iframe") && !peekHeldAppSnapshot(win)) return false;
  return !!win.querySelector(":scope > .title-bar");
}

function isWindowPeeking(win: HTMLElement|null|undefined = shadePeekWindow): boolean {
  return !!win && win === shadePeekWindow && win.classList.contains("is-shade-peeking");
}

function beginPeek(win: HTMLElement|null|undefined): boolean {
  if (!canPeekWindow(win)) return false;
  if (isWindowPeeking(win)) return true;
  if (shadePeekWindow && shadePeekWindow !== win) endPeek(shadePeekWindow);
  const height = win.dataset.shadeRestoreHeight || "";
  const maxHeight = win.dataset.shadeRestoreMaxHeight || "";
  if (height) setInlineStyleValue(win, "height", height);
  if (maxHeight) setInlineStyleValue(win, "max-height", maxHeight);
  if (win.querySelector("iframe")) coverPeekFrames(win);
  win.classList.add("is-shade-peeking");
  shadePeekWindow = win;
  return true;
}

function endPeek(win: HTMLElement|null|undefined = shadePeekWindow): boolean {
  if (!win?.classList?.contains("is-shade-peeking")) {
    // The frame comes back even when the peek was already taken away some
    // other way; a cover with no peek behind it would hide the app for good.
    if (win) uncoverPeekFrames(win);
    if (shadePeekWindow === win) shadePeekWindow = null;
    return false;
  }
  win.classList.remove("is-shade-peeking");
  uncoverPeekFrames(win);
  if (win.classList.contains("is-collapsed")) {
    setInlineStyleValue(win, "height", "");
    setInlineStyleValue(win, "max-height", "");
  }
  if (shadePeekWindow === win) shadePeekWindow = null;
  return true;
}

function cancelAllWindowPeeks() {
  if (shadePeekWindow) endPeek(shadePeekWindow);
}

// Listeners attach only where there is a document. This module's judgement
// half is loadable in a bare context — its contract does exactly that — and a
// desk with no document has no peek to cancel.
if (typeof document !== "undefined") {
  document.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "Escape") cancelAllWindowPeeks();
  }, true);
  window.addEventListener("blur", cancelAllWindowPeeks);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelAllWindowPeeks();
  });
  document.addEventListener("ai-system6-themechange", cancelAllWindowPeeks);
  window.addEventListener("resize", cancelAllWindowPeeks);
}

  const windowPeekApi = Object.freeze({
    GlanceIntent, show,
    capability,
    canPreview,
    move,
    sample,
    flush,
    cancel,
    forget,
    commit,
    menuHandoff,
    // The peek state machine's own surface: window-manager's close and shade
    // paths, the entry's title-bar click and windowshade reach it through these
    // names, every one of them optionally (a desk that never loaded this module
    // has no peek to end).
    beginPeek,
    endPeek,
    cancelAllPeeks: cancelAllWindowPeeks,
    canPeekWindow,
    isWindowPeeking,
    shadePeekWindow: () => shadePeekWindow,
    isPreviewing: (win: HTMLElement|null|undefined) => isWindowPeeking(win),
    activeID: () => intent.activeID,
    previewKind: () => activeKind,
    nextDeadline: () => intent.nextDeadline(),
    hasPendingDeadline: () => deadline !== 0,
  });
  (globalThis as typeof globalThis & { AISystem6WindowPeek?: typeof windowPeekApi; }).AISystem6WindowPeek = windowPeekApi;
  window.AISystem6WindowPeekLoaded = true;
})();
