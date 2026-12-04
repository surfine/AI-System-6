// @ts-check
// System 6 scroll bars for framed document windows.
//
// The engine's own scroll bar buttons can't be placed the System 6 way — Chrome
// exposes ::-webkit-scrollbar-button but parks both arrows at one end, and the
// :start/:end/:single-button pseudo-classes don't match, so CSS can't move them.
// So a framed content area hides the native bars and gets these: one arrow box
// at each end, a dithered track between them, and a thumb whose travel stops at
// the arrows. The corner where the two bars meet stays empty — that cell is the
// grow box, which is the whole reason only that corner sizes a window.

import { getCurrentTheme } from "../../app.ts";
import { tr } from "./config.ts";

export const frameBarLineStep = 24;
export const frameBarRepeatDelay = 300;
export const frameBarRepeatInterval = 60;
export const frameBarThumbMin = 16;
export type FrameArrowPosition="up"|"down"|"left"|"right";
export type FrameBarAxis="vertical"|"horizontal";
export type FramePressEvent=PointerEvent|MouseEvent;
export const finderContinuationWindowNames = new Set([
  "finder",
  "helpFolder",
  "applications",
  "disk",
  "projects",
  "documents",
  "projectCd",
  "textDisk",
  "trash",
]);

export function createFrameArrow(direction: FrameArrowPosition) {
  const arrow = document.createElement("button");
  arrow.type = "button";
  arrow.className = `window-frame-arrow is-${direction}`;
  arrow.tabIndex = -1;
  arrow.setAttribute("aria-hidden", "true");
  return arrow;
}

export function createFrameBar(axis: FrameBarAxis) {
  const bar = document.createElement("div");
  bar.className = `window-frame-bar is-${axis}`;
  const track = document.createElement("div");
  track.className = "window-frame-track";
  const thumb = document.createElement("div");
  thumb.className = "window-frame-thumb";
  track.append(thumb);
  bar.append(createFrameArrow(axis === "vertical" ? "up" : "left"), track, createFrameArrow(axis === "vertical" ? "down" : "right"));
  return { bar, track, thumb };
}

// Pointer events are the primary path; some environments deliver only the
// legacy mouse event, so both are wired and deduped by timestamp.
export function onFramePress(target: HTMLElement, handler: (event: FramePressEvent) => void) {
  let lastPointerAt = -Infinity;
  target.addEventListener("pointerdown", (event: PointerEvent) => {
    lastPointerAt = event.timeStamp;
    handler(event);
  });
  target.addEventListener("mousedown", (event: MouseEvent) => {
    if (event.timeStamp - lastPointerAt < 500) return;
    handler(event);
  });
}

// Press-and-hold repeats, the way a System 6 arrow or track click does.
export function repeatWhileHeld(target: HTMLElement, event: FramePressEvent, step: () => void) {
  step();
  let timer = 0;
  const stop = () => {
    clearTimeout(timer);
    clearInterval(timer);
    target.removeEventListener("pointerleave", stop);
    target.removeEventListener("lostpointercapture", stop);
    target.removeEventListener("pointerup", stop);
    target.removeEventListener("pointercancel", stop);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("mouseup", stop);
    window.removeEventListener("blur", stop);
    window.removeEventListener("pointercancel", stop);
    document.removeEventListener("ai-system6-themechange", stop);
  };
  timer = setTimeout(() => {
    timer = setInterval(() => target.isConnected ? step() : stop(), frameBarRepeatInterval);
  }, frameBarRepeatDelay);
  target.addEventListener("pointerleave", stop);
  target.addEventListener("lostpointercapture", stop);
  target.addEventListener("pointerup", stop);
  target.addEventListener("pointercancel", stop);
  window.addEventListener("pointerup", stop);
  window.addEventListener("mouseup", stop);
  window.addEventListener("blur", stop);
  window.addEventListener("pointercancel", stop);
  document.addEventListener("ai-system6-themechange", stop);
  if ((event as PointerEvent).pointerId != null && target.setPointerCapture) {
    try {
      target.setPointerCapture((event as PointerEvent).pointerId);
    } catch {}
  }
}

export function isFrameScrollable(el: Element) {
  const style = getComputedStyle(el);
  return /auto|scroll/.test(style.overflowY + style.overflowX);
}

// A split window's marked region can hold more than one surface — TeachText
// swaps an editor for a preview in the same box — so the bars follow whichever
// one is on screen rather than a fixed element.
export function resolveFrameScroller(host: Element) {
  if (isFrameScrollable(host)) return host;
  const visible = [...host.querySelectorAll("*")]
    .find((el) => (el as HTMLElement).offsetParent && isFrameScrollable(el));
  return visible || host;
}

export function installFrameBar(win: HTMLElement, selector: string, axis: FrameBarAxis) {
  const vertical = axis === "vertical";
  const { bar, track, thumb } = createFrameBar(axis);
  win.append(bar);

  // Looked up every sync, not held: TeachText's shell, Reader's article and the
  // Scrapbook editor are rebuilt in place, so a held reference goes stale.
  let host = (win.querySelector(selector) as Element);
  let scroller = host || win;

  const metrics = () => (vertical
    ? { offset: scroller.scrollTop, view: scroller.clientHeight, total: scroller.scrollHeight }
    : { offset: scroller.scrollLeft, view: scroller.clientWidth, total: scroller.scrollWidth });

  const scrollBy = (delta: number) => {
    if (vertical) scroller.scrollTop += delta;
    else scroller.scrollLeft += delta;
  };

  // Coalesced: every write below can itself trigger the observers watching this
  // window, so a synchronous re-entrant sync would never settle.
  let frame = 0;
  let syncStallCount = 0;
  let syncStallWindowStart = performance.now();
  function sync() {
    if (frame) return;
    const now = performance.now();
    if (now - syncStallWindowStart > 1000) {
      syncStallWindowStart = now;
      syncStallCount = 0;
    }
    syncStallCount += 1;
    if (syncStallCount > 250) {
      // Safety valve: a layout ping-pong (observed after streaming preview
      // renders toggle editor classes) can make the class/hidden observers
      // feed each other forever, which would freeze the whole app. Once the
      // window demands more than a quarter-thousand syncs a second, drop the
      // class observer: the bars still track scroll and resize, and the
      // streaming preview that triggered the storm is transient.
      classObserver?.disconnect();
      return;
    }
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  }

  function measure() {
    const next = window.AISystem6FinderColumns?.frameHost(win, axis) || win.querySelector(selector);
    if (!next) {
      bar.classList.add("is-empty");
      return;
    }
    if (next !== host) {
      host = next;
      markFrameReserve(host, win);
    }
    const nextScroller = resolveFrameScroller(host);
    if (nextScroller !== scroller) {
      scroller?.classList.remove("is-frame-scroll-surface");
      scroller = nextScroller;
    }
    // Whatever is actually scrolling hands its bar over to the frame.
    // Only write when the state changes: a no-op classList.add can still emit
    // a class mutation record, which this window's own MutationObserver turns
    // into a sync -> rAF -> measure cycle that never settles.
    if (!scroller.classList.contains("is-frame-scroll-surface")) {
      scroller.classList.add("is-frame-scroll-surface");
    }
    // The vertical lane starts on the seam below the strip above it — not at
    // the content's own top edge, which any inner padding would push down and
    // leave a broken T-junction. The horizontal lane spans the whole width of
    // the frame. Both end at the corner cell they share.
    bar.style.setProperty("--frame-bar-start", vertical ? `${frameBarTop(win, host)}px` : "0px");
    const { offset, view, total } = metrics();
    const scrollable = total - view > 1;
    const isEmpty = bar.classList.contains("is-empty");
    if (isEmpty === scrollable) bar.classList.toggle("is-empty", !scrollable);
    if (!scrollable) return;
    const trackLength = vertical ? track.clientHeight : track.clientWidth;
    const size = Math.max(frameBarThumbMin, Math.round((view / total) * trackLength));
    const travel = Math.max(0, trackLength - size);
    const position = Math.round((offset / (total - view)) * travel);
    thumb.style.setProperty("--frame-thumb-size", `${size}px`);
    thumb.style.setProperty("--frame-thumb-position", `${position}px`);
  }

  onFramePress((bar.querySelector(".is-up, .is-left") as HTMLElement), (event: FramePressEvent) => {
    event.preventDefault();
    repeatWhileHeld((event.currentTarget as HTMLElement), event, () => scrollBy(-(getCurrentTheme() === "nextstep" && event.altKey ? metrics().view * 0.9 : frameBarLineStep)));
  });

  onFramePress((bar.querySelector(".is-down, .is-right") as HTMLElement), (event: FramePressEvent) => {
    event.preventDefault();
    repeatWhileHeld((event.currentTarget as HTMLElement), event, () => scrollBy(getCurrentTheme() === "nextstep" && event.altKey ? metrics().view * 0.9 : frameBarLineStep));
  });

  onFramePress(track, (event: FramePressEvent) => {
    if (event.target === thumb) return;
    event.preventDefault();
    if (window.AISystem6NextstepShell?.frameTrack({ event, vertical, scroller, track, thumb })) return;
    const thumbRect = thumb.getBoundingClientRect();
    const forward = vertical ? event.clientY > thumbRect.bottom : event.clientX > thumbRect.right;
    const page = () => {
      const { view } = metrics();
      scrollBy(forward ? view * 0.9 : -view * 0.9);
    };
    repeatWhileHeld(track, event, page);
  });

  onFramePress(thumb, (event: FramePressEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const startPointer = vertical ? event.clientY : event.clientX;
    const { offset: startOffset, view, total } = metrics();
    const trackLength = vertical ? track.clientHeight : track.clientWidth;
    const size = vertical ? thumb.offsetHeight : thumb.offsetWidth;
    const travel = Math.max(1, trackLength - size);
    const drag = (moveEvent: PointerEvent|MouseEvent) => {
      const moved = (vertical ? moveEvent.clientY : moveEvent.clientX) - startPointer;
      const next = startOffset + (moved / travel) * (total - view) * (getCurrentTheme() === "nextstep" && moveEvent.altKey ? 0.1 : 1);
      if (vertical) scroller.scrollTop = next;
      else scroller.scrollLeft = next;
    };
    const stop = () => {
      window.removeEventListener("blur", stop);
      document.removeEventListener("ai-system6-themechange", stop);
      window.removeEventListener("pointermove", drag);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("mousemove", drag);
      window.removeEventListener("mouseup", stop);
    };
    window.addEventListener("blur", stop);
    document.addEventListener("ai-system6-themechange", stop);
    window.addEventListener("pointermove", drag);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("mousemove", drag);
    window.addEventListener("mouseup", stop);
  });

  win.addEventListener("scroll", sync, { passive: true, capture: true });
  new ResizeObserver(sync).observe(win);
  markFrameReserve(host || win, win);
  // Finder grids re-render their items in place, split windows swap which
  // surface is showing, and some rebuild the surface itself: watch for all three.
  const classObserver = new MutationObserver(sync);
  classObserver.observe(win, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
  measure();
  return sync;
}

export function frameContentRegion(win: HTMLElement, host: Element): HTMLElement {
  return ([...win.children]
    .filter((el) => !el.matches(".grow-box, .window-frame-bar, .finder-continuation"))
    .find((el) => el === host || el.contains(host)) || host) as HTMLElement;
}

// Where the vertical lane begins: the bottom edge of the title or details strip
// above the content, so the lane's line joins that strip's line instead of
// starting somewhere inside the content's padding.
export function frameBarTop(win: HTMLElement, host: Element) {
  const strips = ([...win.children]
    .filter((el) => !el.matches(".grow-box, .window-frame-bar, .finder-continuation, .nextstep-resize-strip")) as HTMLElement[]);
  const region = frameContentRegion(win, host);
  // The strip above is the nearest one actually drawn: a hidden sibling (the
  // Finder sidebar in eras without one, display:none) measures 0, and taking
  // it started the vertical bar at the window's top, over the title bar.
  const above = strips.slice(0, strips.indexOf(region)).reverse()
    .find((el) => (typeof el.getClientRects === "function" ? el.getClientRects().length : 1) > 0);
  return Math.round(above ? above.offsetTop + above.offsetHeight : region.offsetTop);
}

// The lanes belong to the window, not to one scroller: everything from the
// content area down has to leave room for them, or a composer or action row
// below the content would run under the vertical lane.
export function markFrameReserve(scroller: Element, win: HTMLElement) {
  const content = [...win.children]
    .filter((el) => !el.matches(".title-bar, .details-bar, .grow-box, .window-frame-bar, .finder-continuation, .nextstep-resize-strip"));
  const host = content.find((el) => el === scroller || el.contains(scroller));
  if (!host) return;

  // The content region that holds the scroller, and everything below it — a
  // composer, an ask row, an action row — all stop at the lane.
  content.slice(content.indexOf(host)).forEach((el) => el.classList.add("is-frame-margin"));
  (content[content.length - 1] as Element).classList.add("is-frame-tail");
}

export function createFinderContinuation(position: "top"|"bottom") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `finder-continuation is-${position}`;
  // One arrowhead for both directions; the down arrow is the same glyph
  // rotated by CSS, so the pair stays optically identical across fonts.
  const arrow = document.createElement("span");
  arrow.className = "finder-continuation-arrow";
  arrow.textContent = "⌃";
  button.append(arrow);
  button.tabIndex = -1;
  button.setAttribute("aria-hidden", "true");
  return button;
}

export function installFinderContinuation(win: HTMLElement, selector: string) {
  if (!finderContinuationWindowNames.has((win.dataset.window as string))) return null;

  const top = createFinderContinuation("top");
  const bottom = createFinderContinuation("bottom");
  win.append(top, bottom);
  let host = (win.querySelector(selector) as Element);
  let scroller = host ? resolveFrameScroller(host) : null;
  let frame = 0;

  const syncButton = (button: HTMLButtonElement, visible: boolean, labelKey: string) => {
    const label = typeof tr === "function" ? tr(labelKey) : labelKey;
    const painted = getComputedStyle(button).display !== "none";
    // Guard against no-op writes: they still fire class mutations and can
    // feed the same observer loop as the frame bars above.
    if (button.classList.contains("is-visible") !== visible) {
      button.classList.toggle("is-visible", visible);
    }
    button.tabIndex = visible && painted ? 0 : -1;
    button.setAttribute("aria-hidden", String(!(visible && painted)));
    button.setAttribute("aria-label", label);
    button.title = label;
  };

  function measure() {
    const nextHost = win.querySelector(selector);
    if (!nextHost) {
      syncButton(top, false, "finder_more_above");
      syncButton(bottom, false, "finder_more_below");
      return;
    }
    host = nextHost;
    scroller = resolveFrameScroller(host);
    win.style.setProperty("--finder-continuation-top", `${frameBarTop(win, host)}px`);
    const remaining = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    syncButton(top, remaining > 1 && scroller.scrollTop > 1, "finder_more_above");
    syncButton(bottom, remaining > 1 && scroller.scrollTop < remaining - 1, "finder_more_below");
  }

  function sync() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  }

  top.addEventListener("click", () => {
    if (!scroller) return;
    scroller.scrollTop -= scroller.clientHeight * 0.82;
    sync();
  });
  bottom.addEventListener("click", () => {
    if (!scroller) return;
    scroller.scrollTop += scroller.clientHeight * 0.82;
    sync();
  });
  win.addEventListener("scroll", sync, { passive: true, capture: true });
  new ResizeObserver(sync).observe(win);
  new MutationObserver(sync).observe(win, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "hidden"],
  });
  measure();
  return sync;
}

// Surfaces the app rebuilds at runtime cannot carry the class in index.html —
// the rebuild would drop it — so their frame region is named here instead.
export const frameHostSelectors: Record<string,string> = {
  teachText: ".teachtext-editor-container",
  reader: "#reader-content",
  scrapbook: "#scrap-form",
  systemHelp: "#system-help-detail",
  reviewDesk: ".review-desk-results",
  // ClioStage rewrites its viewport className on every view switch, dropping
  // the generic .window-frame-scroller class; the id survives the rewrite.
  clioStage: "#clio-stage-viewport",
};

// Every sync installed so far, across every call. Windows arrive in two waves
// now -- the ones in index.html at boot, and the ones a module builds when it
// is first opened -- so this cannot be a local that the second wave replaces.
export const installedFrameSyncs: Array<() => void> = [];
export let frameThemeObserver: MutationObserver|null = null;

// Safe to call again for a window that arrived after boot. Windows already
// carrying bars are skipped by their own dataset flag, the syncs accumulate
// rather than replace, and the theme observer is installed once.
export function installWindowFrameBars() {
  // The bars are always built, in every theme: Liquid Glass and phones hide
  // them by token, and a theme switched at runtime must not need a reload to
  // get them back.
  const allSyncs = installedFrameSyncs;
  (document.querySelectorAll(".window") as NodeListOf<HTMLElement>).forEach((win) => {
    if (win.dataset.frameBars === "true") return;
    const selector = frameHostSelectors[(win.dataset.window as string)] || ".window-frame-scroller";
    if (!win.querySelector(selector)) return;
    win.dataset.frameBars = "true";
    const syncs = (["vertical", "horizontal"] as FrameBarAxis[])
      .map((axis) => installFrameBar(win, selector, axis))
      .filter(Boolean);
    const continuationSync = installFinderContinuation(win, selector);
    if (continuationSync) syncs.push(continuationSync);
    allSyncs.push(...syncs);
  });

  // Switching themes changes the lane width and whether the bars show at all.
  if (!frameThemeObserver) {
    frameThemeObserver = new MutationObserver(() => installedFrameSyncs.forEach((sync: () => void) => sync()));
    frameThemeObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }
  window.refreshFinderContinuationIndicators = () => installedFrameSyncs.forEach((sync: () => void) => sync());
}

// The bar structure on its own, for a specimen that shows the material rather
// than scrolling: Theme Lab paints one and reports its thumb position itself.
//
// A specimen cannot simply be a framed window nested in a pane. A window finds
// its scroller with a descendant query and expects to find one, so a nested
// .window-frame-scroller is adopted by the outer window -- Theme Lab grew frame
// bars of its own and measured the specimen's content with them. The structure
// is shared; the scroll wiring stays with real windows.
window.AISystem6WindowFrameBar = Object.freeze({
  create(axis: string = "vertical") {
    const { bar, thumb } = createFrameBar(axis as FrameBarAxis);
    return { bar, thumb };
  },
});
