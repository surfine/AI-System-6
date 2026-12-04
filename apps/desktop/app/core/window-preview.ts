import { ensureLazySystemModule } from "./config.ts";
// @ts-check
// Optional, memory-only pictures of real windows. Never restore to photograph.
(() => {
  if (window.AISystem6WindowPreviewLoaded) return;
  const pictures = new WeakMap();
  const pending = new WeakMap();
  const generations = new WeakMap();
  // A picture taken in the last three seconds is reused instead of retaken, so
  // moving along the Dock does not re-photograph the same window per icon
  // (WindowShade keeps a thumbnail fresh for 3.0 s).
  const takenAt = new WeakMap();
  const FRESH_MS = 3000;
  const asWin = (win: unknown): HTMLElement|null => (win && typeof win === "object" && "classList" in win ? (win as HTMLElement) : null);
  const alive = (win: unknown) => { const el = asWin(win); return !!el?.isConnected && !el.classList.contains("is-hidden"); };
  const visible = (win: unknown) => { const el = asWin(win); return alive(el) && !!el && !["is-app-hidden", "is-minimized", "is-collapsed", "is-slide-hidden"].some((name) => el.classList.contains(name)); };
  const result = (win: HTMLElement, stale: boolean = true) => ({ url: pictures.get(win) || null, stale, unavailable: !pictures.has(win) });
  function cancel(win: unknown) {
    const el = asWin(win);
    if (!el) return;
    generations.set(el, (generations.get(el) || 0) + 1);
    pending.delete(el);
  }
  function release(win: unknown) {
    const el = asWin(win);
    if (!el) return;
    cancel(el); pictures.delete(el); takenAt.delete(el);
    window.AISystem6WindowMinimize?.releaseCapture?.(el);
  }
  function rememberBitmap(win: unknown, capture: unknown) {
    const el = asWin(win);
    const cap = capture && typeof capture === "object" ? (capture as { source?: unknown, dataUrl?: unknown }) : null;
    if (el && alive(el) && cap?.source === "dom" && typeof cap.dataUrl === "string" && cap.dataUrl) {
      pictures.set(el, cap.dataUrl);
      takenAt.set(el, Date.now());
    }
  }
  function get(win: unknown) {
    const el = asWin(win);
    if (!el || !alive(el)) { if (el) release(el); return Promise.resolve({ url: null, stale: false, unavailable: true }); }
    if (!visible(el)) {
      const saved = window.AISystem6WindowMinimize?.getDomMiniatureDataUrl?.(el);
      if (saved) pictures.set(el, saved);
      return Promise.resolve(result(el));
    }
    if (pending.has(el)) return pending.get(el);
    if (pictures.has(el) && Date.now() - (takenAt.get(el) || 0) < FRESH_MS) return Promise.resolve(result(el, false));
    const generation = generations.get(el) || 0;
    const request = (async () => {
      try {
        if (!window.AISystem6WindowMinimize?.captureDomWindowBitmap) {
          await ensureLazySystemModule("app/core/window-minimize.js", "AISystem6WindowMinimizeLoaded");
        }
        if (!visible(el) || generation !== (generations.get(el) || 0)) return result(el);
        // captureDomWindowBitmap clones synchronously before its first await.
        const picture = await window.AISystem6WindowMinimize.captureDomWindowBitmap(el);
        if (!alive(el) || generation !== (generations.get(el) || 0)) return { url: null, stale: false, unavailable: true };
        rememberBitmap(el, picture);
        return result(el, !visible(el) || !picture);
      } catch (_) { return result(el); }

    })();
    pending.set(el, request);
    request.finally(() => { if (pending.get(el) === request) pending.delete(el); });
    return request;
  }
  window.AISystem6WindowPreview = Object.freeze({ get, remember: get, rememberBitmap, release, cancel });
  window.AISystem6WindowPreviewLoaded = true;
})();
