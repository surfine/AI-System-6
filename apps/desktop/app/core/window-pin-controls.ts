// @ts-check
// Temporary suspension of the existing pin layer; the window manager still
// owns every pin mutation. Nothing here survives a working-session reload.
import { getWindowAppId, hiddenAppIds } from "./multi-finder.ts";
import { setWindowPinned } from "./window-manager.ts";

(() => {
  if (window.AISystem6WindowPinControls) return;
  let saved: HTMLElement[]|null = null;
  let internalChange = false;
  let watcher: MutationObserver|null = null;

  const windows = () => (Array.from(document.querySelectorAll(".window[data-window]")) as HTMLElement[]);
  const open = (win: HTMLElement) => win?.isConnected && !win.classList.contains("is-hidden");
  const visible = (win: HTMLElement) => open(win)
    && !win.matches(".is-app-hidden, .is-minimized")
    && !(typeof hiddenAppIds !== "undefined" && hiddenAppIds.has(getWindowAppId(win)));
  const ordered = (items: HTMLElement[]) => items.sort((a: HTMLElement, b: HTMLElement) => Number(a.style.zIndex || 0) - Number(b.style.zIndex || 0));
  function entries() {
    return ordered(windows().filter((win: HTMLElement) => open(win) && win.dataset.windowPinned === "true"))
      .map((win: HTMLElement) => ({ win, name: win.dataset.window,
        title: win.querySelector(".title-bar h1, .title-bar h2")?.textContent?.trim() || win.dataset.window }));
  }
  function changed(win: HTMLElement) {
    if (!internalChange && saved) saved = saved.filter((candidate: HTMLElement) => candidate !== win);
  }
  function observeChanges(records: MutationRecord[]) {
    for (const record of records) {
      if (!open((record.target as HTMLElement)) || /(?:^|\s)is-hidden(?:\s|$)/.test(record.oldValue || "")) changed((record.target as HTMLElement));
    }
  }
  function stopWatching() {
    if (watcher) observeChanges(watcher.takeRecords());
    watcher?.disconnect();
    watcher = null;
  }
  function mutate(callback: () => void) {
    internalChange = true;
    try { return callback(); } finally { internalChange = false; }
  }
  function suspend() {
    if (saved !== null) return false;
    const candidates = entries().map((entry: { win: HTMLElement; }) => entry.win);
    if (!candidates.length) return false;
    saved = [];
    mutate(() => candidates.forEach((win: HTMLElement) => {
      if (setWindowPinned(win, false)) (saved as HTMLElement[]).push(win);
    }));
    if (!saved.length) { saved = null; return false; }
    if (typeof MutationObserver === "function") {
      watcher = new MutationObserver(observeChanges);
      saved.forEach((win: HTMLElement) => (watcher as MutationObserver).observe(win, { attributes: true, attributeFilter: ["class"], attributeOldValue: true }));
    }
    return true;
  }
  function restore() {
    if (saved === null) return false;
    stopWatching();
    const candidates = saved;
    saved = null;
    mutate(() => candidates.forEach((win: HTMLElement) => {
      if (visible(win)) setWindowPinned(win, true);
    }));
    return true;
  }
  function clear() {
    stopWatching();
    saved = null;
    mutate(() => entries().forEach(({ win }: { win: HTMLElement; }) => setWindowPinned(win, false)));
    return true;
  }
  window.AISystem6WindowPinControls = (Object.freeze({
    suspend, restore, clear, entries, changed, isSuspended: () => saved !== null,
  }) as NonNullable<typeof window.AISystem6WindowPinControls>);
  window.AISystem6WindowPinControlsLoaded = true;
})();
