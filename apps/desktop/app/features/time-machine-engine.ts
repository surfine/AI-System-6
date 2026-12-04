// @ts-check
// Time Machine's live engines: real pages with their own scripts running.
//
// Time Machine used to show only a snapshot: the server fetched one HTML
// document, removed every script and drew what was left. That is still the
// fallback. When the deployment offers more, a page is opened in one of two
// live engines, and the window itself does not change:
//
//   native  The Mac app on macOS 26 and later draws the page with the
//           system's own WebKit (WebPage + WebView), positioned over this
//           window's page area. See platform/macos/shell/…/TimeMachineBrowser.swift.
//   web     Everywhere else with a browse origin (the public site, Pages, a
//           Mac opened in a browser): the page runs in an iframe on a
//           separate origin, served through the relay by a service worker.
//           See apps/browse/ and apps/server/server/browse/.
//
// Both engines answer the same small set of calls, so time-machine.js does
// not care which one is drawing. The page they show is always data: its
// title, address and text are displayed and clipped, never obeyed.

import { exposeDeskGlobals } from "../core/desk-globals.ts";
import { tr } from "../core/config.ts";

/** What a live page reports about itself (its frame's "state" message, or the shell's). */
export type TimeMachineLiveState = { url: string; title: string; loading: boolean; canGoBack: boolean; canGoForward: boolean };
/** The words a reader selected in a live page, with what surrounds them. */
export type TimeMachineLiveSelection = { text: string; before: string; after: string };
/** Why a live page did not load. */
export type TimeMachineLoadFailure = { url: string; code: string; message: string };
/** The page's DOM as an engine reads it back ("read-dom" / "readDOM"). */
export type TimeMachineDocument = { html?: string; url?: unknown; [field: string]: unknown };
/** Which engine draws pages on this deployment. */
export type TimeMachineEngineDetection =
  | { kind: "native"; origin?: undefined; reason?: undefined }
  | { kind: "web"; origin: string; reason?: undefined }
  | { kind: "snapshot"; origin?: undefined; reason: string };
/** What the window does with what an engine reports; time-machine.js assigns these. */
export interface TimeMachineEngineHooks {
  onState: (tabId: string, state: TimeMachineLiveState) => void;
  onLoadFailed: (tabId: string, detail: TimeMachineLoadFailure) => void;
  onOpen: (url: string) => void;
  onKey: (key: string, shift: boolean) => void;
  onFocus: () => void;
  onSelection: (tabId: string, selection: TimeMachineLiveSelection) => void;
  onUnavailable: (tabId: string, reason: string) => void;
}

/**
 * A message from a browse-origin frame (apps/browse/). It is the page
 * origin's data: every field is read defensively before use.
 */
type FrameMessage = {
  ais6?: unknown;
  type?: unknown;
  reply?: string;
  tab?: unknown;
  url?: unknown;
  title?: unknown;
  loading?: unknown;
  canGoBack?: unknown;
  canGoForward?: unknown;
  text?: unknown;
  before?: unknown;
  after?: unknown;
  code?: unknown;
  message?: unknown;
  key?: unknown;
  shift?: unknown;
  reason?: unknown;
  [field: string]: unknown;
};
/** An event the Mac shell delivers from one of its WebKit pages. */
type NativeEvent = FrameMessage;
/** One live page drawn in a frame on the browse origin. */
type LiveFrame = {
  tabId: string;
  iframe: HTMLIFrameElement;
  state: TimeMachineLiveState | null;
  selection: TimeMachineLiveSelection | null;
  usedAt: number;
};
/** A request waiting for its frame's answer. */
type PendingRequest = {
  resolve: (value: FrameMessage) => void;
  reject: (reason: Error) => void;
  timer: number;
  tabId: string;
};
/** A rectangle the native view must not draw over, in viewport pixels. */
type ViewportRect = { x: number; y: number; width: number; height: number };

/** A read-back is a document only when it is an object whose html, if any, is text. */
function isEngineDocument(value: unknown): value is TimeMachineDocument {
  if (!value || typeof value !== "object") return false;
  return !("html" in value) || value.html === undefined || typeof value.html === "string";
}

export const TimeMachineEngines = (() => {
  "use strict";

  let detected: TimeMachineEngineDetection | null = null;
  let detecting: Promise<TimeMachineEngineDetection>|null = null;
  const hooks: TimeMachineEngineHooks = {
    onState: (_tabId: string, _state: TimeMachineLiveState) => {},
    onLoadFailed: (_tabId: string, _detail: TimeMachineLoadFailure) => {},
    onOpen: (_url: string) => {},
    onKey: (_key: string, _shift: boolean) => {},
    onFocus: () => {},
    onSelection: (_tabId: string, _selection: TimeMachineLiveSelection) => {},
    onUnavailable: (_tabId: string, _reason: string) => {},
  };
  const ADBLOCK_KEY = "aiSystem6.timeMachine.blockAds";

  function adblockEnabled() {
    try {
      return localStorage.getItem(ADBLOCK_KEY) !== "0";
    } catch {
      return true;
    }
  }

  // --- Detection ------------------------------------------------------------

  async function detect(): Promise<TimeMachineEngineDetection> {
    if (detected) return detected;
    detecting ||= (async () => {
      if (window.AISystem6Native?.browser && window.webkit?.messageHandlers?.aisystem6Browser) {
        detected = { kind: "native" };
        return detected;
      }
      let capabilities: Record<string, unknown> | null | undefined = null;
      try {
        capabilities = await window.AISystem6PublicAccess?.getCapabilities?.();
      } catch {
        capabilities = null;
      }
      const browse = (capabilities?.browse as { available?: boolean; origin?: string; reason?: string } | undefined);
      if (browse?.available && browse.origin && "serviceWorker" in navigator) {
        try {
          const origin = new URL(browse.origin).origin;
          if (origin !== location.origin) {
            detected = { kind: "web", origin };
            return detected;
          }
        } catch {}
      }
      detected = { kind: "snapshot", reason: browse?.reason || "no-browse-origin" };
      return detected;
    })();
    return detecting;
  }

  function kind() {
    return detected?.kind || "snapshot";
  }

  /** Falls back to the snapshot for the rest of this visit, with a reason. */
  function demote(reason: string): void {
    detected = { kind: "snapshot", reason: reason || "engine-unavailable" };
  }

  // --- Web engine ------------------------------------------------------------

  const frames = new Map<string, LiveFrame>();
  let token = "";
  let tokenSid = "";
  let tokenExpiresAt = 0;
  let tokenTimer = 0;
  let requestSeq = 0;
  const pending = new Map<string, PendingRequest>();
  // Frames the window does not show (Reader's rendered rung) report here
  // instead of to Time Machine.
  const privateStateListeners = new Map<string, (state: TimeMachineLiveState) => void>();
  const MAX_LIVE_FRAMES = 6;

  async function browseToken(force = false): Promise<string> {
    if (!force && token && Date.now() < tokenExpiresAt - 5 * 60 * 1000) return token;
    const response = await window.AISystem6Capabilities.requestService("browse.token", { sid: tokenSid });
    if (!response.ok) {
      const error: Error & { status?: number } = new Error(tr("time_machine_engine_unavailable"));
      error.status = response.status;
      throw error;
    }
    const payload: { token?: unknown; sid?: unknown; expiresAt?: unknown } = await response.json();
    token = String(payload.token || "");
    tokenSid = String(payload.sid || "");
    tokenExpiresAt = Number(payload.expiresAt) || Date.now() + 25 * 60 * 1000;
    scheduleTokenRefresh();
    return token;
  }

  function scheduleTokenRefresh() {
    window.clearTimeout(tokenTimer);
    if (!frames.size) return;
    const delay = Math.max(30 * 1000, tokenExpiresAt - Date.now() - 8 * 60 * 1000);
    tokenTimer = window.setTimeout(async () => {
      try {
        await browseToken(true);
        for (const entry of frames.values()) postToFrame(entry, { type: "token", token });
      } catch {}
    }, delay);
  }

  function stage() {
    return document.getElementById("time-machine-stage");
  }

  function frameEntry(tabId: string, create: true, offscreen?: boolean): LiveFrame;
  function frameEntry(tabId: string, create: boolean, offscreen?: boolean): LiveFrame | null;
  function frameEntry(tabId: string, create: boolean, offscreen = false): LiveFrame | null {
    let entry = frames.get(tabId);
    if (entry || !create) return entry || null;
    const iframe = document.createElement("iframe");
    iframe.className = "time-machine-live-frame is-hidden";
    iframe.title = tr("time_machine_live_frame_title");
    // allow-same-origin here is the browse origin's own, never this desk's:
    // the frame's address is always on a different origin (checked below),
    // and the service worker it needs exists only with it.
    iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads allow-pointer-lock");
    iframe.setAttribute("allow", "fullscreen; clipboard-write; autoplay; encrypted-media; picture-in-picture");
    iframe.setAttribute("referrerpolicy", "no-referrer");
    if (offscreen) {
      // Drawn at a desktop size but off screen, not display:none: pages that
      // load their text as it scrolls into view need a real viewport.
      iframe.className = "time-machine-live-frame";
      iframe.setAttribute("aria-hidden", "true");
      iframe.tabIndex = -1;
      iframe.style.cssText = "position:fixed;left:-20000px;top:0;width:1280px;height:900px;pointer-events:none;";
      document.body.append(iframe);
    } else {
      stage()?.append(iframe);
    }
    entry = { tabId, iframe, state: null, selection: null, usedAt: Date.now() };
    frames.set(tabId, entry);
    // A window full of tabs keeps at most a handful of live pages; the
    // oldest hidden one is closed and reopens from its address when chosen.
    if (frames.size > MAX_LIVE_FRAMES) {
      const oldest = [...frames.values()]
        .filter((candidate: LiveFrame) => candidate.tabId !== tabId)
        .sort((left: LiveFrame, right: LiveFrame) => left.usedAt - right.usedAt)[0];
      if (oldest) close(oldest.tabId);
    }
    return entry;
  }

  function postToFrame(entry: LiveFrame | null | undefined, message: { type: unknown; [field: string]: unknown }): void {
    if (!entry?.iframe?.contentWindow || !detected?.origin) return;
    entry.iframe.contentWindow.postMessage({ ais6: 1, ...message }, detected.origin);
  }

  function request(tabId: string, type: string, timeoutMs = 8000): Promise<FrameMessage> {
    const entry = frames.get(tabId);
    if (!entry) return Promise.reject(new Error(tr("time_machine_reader_unavailable")));
    const id = `r${(requestSeq += 1)}`;
    return new Promise((resolve: (value: FrameMessage) => void, reject: (reason: Error) => void) => {
      const timer = window.setTimeout(() => {
        pending.delete(id);
        reject(new Error(tr("time_machine_engine_no_answer")));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer, tabId });
      postToFrame(entry, { type, id });
    });
  }

  const eventTimes = new Map<string, number[]>();
  function allowEvent(kind: string, count: number, windowMs: number): boolean {
    const now = Date.now();
    const recent = (eventTimes.get(kind) || []).filter((time: number) => now - time < windowMs);
    if (recent.length >= count) return false;
    recent.push(now);
    eventTimes.set(kind, recent);
    return true;
  }

  function onWebMessage(event: MessageEvent): void {
    if (!detected?.origin || event.origin !== detected.origin) return;
    const data: FrameMessage | null | undefined = event.data;
    if (!data || data.ais6 !== 1 || typeof data.type !== "string") return;
    const tabId = String(data.tab || "");
    const entry = frames.get(tabId);
    // Answers and state come from the tab's own frame; requests a page makes
    // (open a link in a new tab, a token) may come from a frame inside it,
    // which the desk cannot see across origins, so they are matched by tab
    // and limited to what a page could ask of the window anyway.
    const fromTabFrame = !!entry && event.source === entry.iframe.contentWindow;
    const waiter = data.reply && fromTabFrame ? pending.get(data.reply) : undefined;
    if (data.reply && waiter) {
      pending.delete(data.reply);
      window.clearTimeout(waiter.timer);
      waiter.resolve(data);
      return;
    }
    switch (data.type) {
      case "state": {
        if (!fromTabFrame || !entry) return;
        const state: TimeMachineLiveState = {
          url: String(data.url || "").slice(0, 4096),
          title: String(data.title || "").slice(0, 400),
          loading: !!data.loading,
          canGoBack: !!data.canGoBack,
          canGoForward: !!data.canGoForward,
        };
        entry.state = state;
        const privateListener = privateStateListeners.get(tabId);
        if (privateListener) privateListener(state);
        else hooks.onState(tabId, state);
        break;
      }
      case "selection": {
        if (!fromTabFrame || !entry) return;
        const selection: TimeMachineLiveSelection = {
          text: String(data.text || "").slice(0, 20000),
          before: String(data.before || "").slice(0, 400),
          after: String(data.after || "").slice(0, 400),
        };
        entry.selection = selection;
        hooks.onSelection(tabId, selection);
        break;
      }
      case "load-failed":
        if (!fromTabFrame) return;
        hooks.onLoadFailed(tabId, { url: String(data.url || ""), code: String(data.code || ""), message: String(data.message || "").slice(0, 400) });
        break;
      case "open":
        if (!entry) return;
        // A page can ask for a new tab, not for a dozen: real popups need a
        // click, and the desk cannot see the click across origins.
        if (!allowEvent("open", 2, 5000)) return;
        if (/^https?:\/\//i.test(String(data.url || ""))) hooks.onOpen(String(data.url));
        break;
      case "external":
        // mailto:, tel: and the like belong to the writer's own apps.
        break;
      case "need-token":
        if (!allowEvent("need-token", 1, 20000)) return;
        browseToken(true).then(() => {
          for (const candidate of frames.values()) postToFrame(candidate, { type: "token", token });
        }).catch(() => {});
        break;
      case "key":
        if (fromTabFrame) hooks.onKey(String(data.key || ""), !!data.shift);
        break;
      case "focus":
        if (entry) hooks.onFocus();
        break;
      case "engine-unavailable": {
        // The bootstrap page could not install the service worker (a private
        // window, a browser without workers). Its frame has no tab id yet,
        // so it is found by its window.
        const owner = [...frames.values()].find((candidate: LiveFrame) => candidate.iframe.contentWindow === event.source);
        demote(String(data.reason || "engine-unavailable"));
        if (owner) hooks.onUnavailable(owner.tabId, String(data.reason || ""));
        break;
      }
      default:
        break;
    }
  }
  window.addEventListener("message", onWebMessage);

  async function openWeb(tabId: string, url: string, options: { offscreen?: boolean } = {}): Promise<LiveFrame> {
    const entry = frameEntry(tabId, true, !!options.offscreen);
    entry.usedAt = Date.now();
    entry.state = { url, title: "", loading: true, canGoBack: false, canGoForward: false };
    entry.selection = null;
    const key = await browseToken();
    const address = new URL("/__ais6/go", (detected as TimeMachineEngineDetection).origin);
    if (address.origin === location.origin) throw new Error(tr("time_machine_engine_unavailable"));
    address.searchParams.set("u", url);
    address.searchParams.set("k", key);
    address.searchParams.set("tab", tabId);
    address.searchParams.set("d", location.origin);
    entry.iframe.src = address.href;
    if (!adblockEnabled()) {
      entry.iframe.addEventListener("load", () => postToFrame(entry, { type: "adblock", enabled: false }), { once: true });
    }
    return entry;
  }

  // --- Native engine (Mac app, macOS 26+) ------------------------------------

  let nativeSeq = 0;
  const nativeState = new Map<string, TimeMachineLiveState>();
  const lastNativeSelection = new Map<string, TimeMachineLiveSelection>();

  async function native(method: string, payload: Record<string, unknown> = {}): Promise<unknown> {
    const handler = window.webkit?.messageHandlers?.aisystem6Browser;
    if (!handler) throw new Error(tr("time_machine_engine_unavailable"));
    return handler.postMessage({ method, ...payload, seq: (nativeSeq += 1) });
  }

  // The shell calls this with events from its WebKit pages.
  function receiveNative(event: NativeEvent | null | undefined): void {
    if (!event || typeof event !== "object") return;
    const tabId = String(event.tab || "");
    switch (event.type) {
      case "download":
        window.AISystem6TinyShell?.receiveNativeDownload(event);
        break;
      case "state": {
        const state: TimeMachineLiveState = {
          url: String(event.url || "").slice(0, 4096),
          title: String(event.title || "").slice(0, 400),
          loading: !!event.loading,
          canGoBack: !!event.canGoBack,
          canGoForward: !!event.canGoForward,
        };
        nativeState.set(tabId, state);
        hooks.onState(tabId, state);
        break;
      }
      case "selection": {
        const value: TimeMachineLiveSelection = {
          text: String(event.text || "").slice(0, 20000),
          before: String(event.before || "").slice(0, 400),
          after: String(event.after || "").slice(0, 400),
        };
        lastNativeSelection.set(tabId, value);
        hooks.onSelection(tabId, value);
        break;
      }
      case "load-failed":
        hooks.onLoadFailed(tabId, { url: String(event.url || ""), code: String(event.code || ""), message: String(event.message || "").slice(0, 400) });
        break;
      case "open":
        if (/^https?:\/\//i.test(String(event.url || ""))) hooks.onOpen(String(event.url));
        break;
      case "key":
        hooks.onKey(String(event.key || ""), !!event.shift);
        break;
      case "focus":
        hooks.onFocus();
        break;
      default:
        break;
    }
  }

  // --- Layout for the native view -------------------------------------------

  let layoutFrame = 0;
  let activeTab = "";

  function nativeLayout() {
    window.cancelAnimationFrame(layoutFrame);
    layoutFrame = window.requestAnimationFrame(() => {
      if (kind() !== "native") return;
      const host = stage();
      const win = host?.closest(".window");
      const visible = !!(activeTab && host && win && !win.classList.contains("is-hidden") && !win.classList.contains("is-shaded")
        && host.getClientRects().length && !host.closest(".is-hidden"));
      const rect = host ? host.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
      native("layout", {
        tab: activeTab,
        visible,
        rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
        occluders: visible ? occludersAbove(win, rect) : [],
        moving: !!win?.classList.contains("is-dragging") || document.body.classList.contains("is-dragging-window"),
      }).catch(() => {});
    });
  }

  /** Everything drawn over the page area: windows above, menus, balloons. */
  function occludersAbove(win: Element, rect: { left: number; top: number; right: number; bottom: number }): ViewportRect[] {
    const out: ViewportRect[] = [];
    const ownZ = Number.parseInt(getComputedStyle(win).zIndex, 10) || 0;
    const candidates = document.querySelectorAll(".window, .menu-popover, .menu-dropdown, .balloon, .alert-overlay, .modal-overlay, [role='menu'], [role='dialog'], .system-select-popover");
    for (const element of candidates) {
      if (element === win || win.contains(element) && !element.matches("[role='menu'], .menu-popover, .system-select-popover")) continue;
      if (element.classList.contains("is-hidden") || (element instanceof HTMLElement && element.hidden)) continue;
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) continue;
      if (element.classList.contains("window")) {
        const z = Number.parseInt(style.zIndex, 10) || 0;
        if (z <= ownZ) continue;
      }
      const box = element.getBoundingClientRect();
      if (box.right <= rect.left || box.left >= rect.right || box.bottom <= rect.top || box.top >= rect.bottom) continue;
      out.push({ x: box.left, y: box.top, width: box.width, height: box.height });
      if (out.length >= 40) break;
    }
    return out;
  }

  let layoutObserver: MutationObserver | null = null;
  function watchNativeLayout() {
    if (layoutObserver) return;
    layoutObserver = new MutationObserver(nativeLayout);
    layoutObserver.observe(document.body, { attributes: true, attributeFilter: ["class", "style", "hidden"], subtree: true, childList: true });
    window.addEventListener("resize", nativeLayout);
    const host = stage();
    if (host && "ResizeObserver" in window) new ResizeObserver(nativeLayout).observe(host);
  }

  // --- The common surface ----------------------------------------------------

  async function open(tabId: string, url: string): Promise<boolean> {
    const engine = await detect();
    if (engine.kind === "native") {
      watchNativeLayout();
      activeTab = tabId;
      await native("open", { tab: tabId, url, blockAds: adblockEnabled() });
      nativeLayout();
      return true;
    }
    if (engine.kind === "web") {
      await openWeb(tabId, url);
      show(tabId);
      return true;
    }
    return false;
  }

  function has(tabId: string): boolean {
    if (kind() === "native") return nativeState.has(tabId);
    return frames.has(tabId);
  }

  function state(tabId: string): TimeMachineLiveState | null {
    if (kind() === "native") return nativeState.get(tabId) || null;
    return frames.get(tabId)?.state || null;
  }

  function show(tabId: string): void {
    activeTab = tabId || "";
    if (kind() === "native") {
      nativeLayout();
      return;
    }
    for (const entry of frames.values()) {
      const visible = entry.tabId === tabId;
      entry.iframe.classList.toggle("is-hidden", !visible);
      if (visible) entry.usedAt = Date.now();
    }
  }

  function hide() {
    activeTab = "";
    if (kind() === "native") {
      nativeLayout();
      return;
    }
    for (const entry of frames.values()) entry.iframe.classList.add("is-hidden");
  }

  function close(tabId: string): void {
    if (kind() === "native") {
      nativeState.delete(tabId);
      native("close", { tab: tabId }).catch(() => {});
      if (activeTab === tabId) activeTab = "";
      nativeLayout();
      return;
    }
    const entry = frames.get(tabId);
    if (!entry) return;
    entry.iframe.remove();
    frames.delete(tabId);
    if (!frames.size) window.clearTimeout(tokenTimer);
  }

  function command(tabId: string, type: string): void {
    if (kind() === "native") {
      native("history", { tab: tabId, action: type }).catch(() => {});
      return;
    }
    const entry = frames.get(tabId);
    if (entry) postToFrame(entry, { type });
  }

  async function readDocument(tabId: string): Promise<TimeMachineDocument | null> {
    const reply = kind() === "native" ? await native("readDOM", { tab: tabId }) : await request(tabId, "read-dom", 10000);
    return isEngineDocument(reply) ? reply : null;
  }

  function selection(tabId: string): TimeMachineLiveSelection | null {
    if (kind() === "native") return lastNativeSelection.get(tabId) || null;
    return frames.get(tabId)?.selection || null;
  }

  function setAdblock(enabled: boolean): void {
    try {
      localStorage.setItem(ADBLOCK_KEY, enabled ? "1" : "0");
    } catch {}
    if (kind() === "native") {
      native("setBlocking", { enabled: !!enabled }).catch(() => {});
      return;
    }
    for (const entry of frames.values()) postToFrame(entry, { type: "adblock", enabled: !!enabled });
  }

  async function clearData(): Promise<unknown> {
    const engine = await detect();
    if (engine.kind === "native") return native("clearData", {});
    if (engine.kind !== "web") return false;
    // The clearing runs on the browse origin itself, in a page the worker
    // controls; the desk cannot reach that origin's storage directly.
    await browseToken();
    const iframe = document.createElement("iframe");
    iframe.className = "time-machine-live-frame is-hidden";
    iframe.setAttribute("sandbox", "allow-scripts allow-same-origin");
    iframe.title = tr("time_machine_live_frame_title");
    const done = new Promise((resolve: (cleared: boolean) => void) => {
      const listener = (event: MessageEvent) => {
        if (event.origin !== (detected as TimeMachineEngineDetection).origin || event.source !== iframe.contentWindow) return;
        if (event.data?.ais6 !== 1 || event.data.type !== "cleared") return;
        window.removeEventListener("message", listener);
        resolve(true);
      };
      window.addEventListener("message", listener);
      window.setTimeout(() => {
        window.removeEventListener("message", listener);
        resolve(false);
      }, 8000);
    });
    iframe.src = new URL(`/__ais6/clear.html?d=${encodeURIComponent(location.origin)}`, (detected as TimeMachineEngineDetection).origin).href;
    document.body.append(iframe);
    const result = await done;
    iframe.remove();
    for (const tabId of [...frames.keys()]) close(tabId);
    return result;
  }

  /**
   * Reader's rendered rung: the page drawn with its scripts, off screen, read
   * once and closed. Nothing about it is shown or kept.
   */
  let readerSeq = 0;
  async function renderForReader(url: string): Promise<TimeMachineDocument | null> {
    const engine = await detect();
    if (engine.kind === "native") {
      const reply = await native("renderForReader", { url });
      return isEngineDocument(reply) ? reply : null;
    }
    if (engine.kind !== "web") return null;
    const tabId = `reader-render-${(readerSeq += 1)}`;
    try {
      const loaded = new Promise((resolve: (loaded: boolean) => void) => {
        const timer = window.setTimeout(() => resolve(false), 25000);
        privateStateListeners.set(tabId, (state: TimeMachineLiveState) => {
          if (state.loading) return;
          window.clearTimeout(timer);
          resolve(true);
        });
      });
      await openWeb(tabId, url, { offscreen: true });
      await loaded;
      // Text a page fetches after it loads usually lands within a second.
      await new Promise((resolve: (value?: unknown) => void) => window.setTimeout(resolve, 1200));
      const reply = await request(tabId, "read-dom", 10000);
      return isEngineDocument(reply) ? reply : null;
    } catch {
      return null;
    } finally {
      privateStateListeners.delete(tabId);
      close(tabId);
    }
  }

  return {
    hooks,
    detect,
    renderForReader,
    kind,
    demote,
    open,
    has,
    state,
    show,
    hide,
    close,
    command,
    readDocument,
    selection,
    setAdblock,
    adblockEnabled,
    clearData,
    receiveNative,
    nativeLayout,
  };
})();

(window as { AISystem6TimeMachineEngines?: typeof TimeMachineEngines }).AISystem6TimeMachineEngines = TimeMachineEngines;
// The Mac shell delivers WebKit events here.
window.AISystem6TimeMachineNative = Object.freeze({
  receive: (event: NativeEvent | null | undefined) => TimeMachineEngines.receiveNative(event),
});


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get TimeMachineEngines() { return TimeMachineEngines; },
});
