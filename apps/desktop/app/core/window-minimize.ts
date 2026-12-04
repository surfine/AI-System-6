// @ts-check
// Miniaturize, and the way back.
//
// The state behind a minimize control lives with the appearance that draws
// it, not in the boot payload. Only an era whose windows really had a
// minimize control carries one, so the desk should not pay at startup for a
// control nobody has drawn yet -- Classic and Platinum never see it, the
// macOS-shaped eras that draw close and zoom keep drawing exactly that, and
// this module is loaded for NeXTSTEP's miniaturize button and for an era that
// grants the registry capability `minimize-lamp`. That capability comes only
// with the era's Dock (owner decision 2026-09-25), so no era grants it today;
// the lamp code below is the half the coming Dock will switch on.
//
// Miniaturizing never opens, clones or re-creates the window: it is the same
// element that comes back, so the document identity, the selection, the dirty
// mark and the scroll position are the writer's own. What the snapshot below
// adds is the caret and the scroll offset, because a window that was scrolled
// to its fourth paragraph should return there.
//
// The eager side keeps the state itself. `is-minimized` is the desk's window
// state -- window.AISystem6WindowManager.focusWindow clears it, the application switcher lists it, and the
// working session stores it -- and three guard calls reach this module, the
// same shape the NeXTSTEP shell used while it owned this code. Minimize is
// not WindowShade: rolling a window up in place stays the title-bar
// double-click in every era, and this state never replaces it.
import { writerMode } from "../../app.ts";
import { activeAppId, applicationWindowTitle, assignActiveAppId, getWindowAppId, isMultiFinderMode, multiFinderAppLabels, renderMultiFinderMenu, unhideApp, windowsForApp } from "./multi-finder.ts";
import { html } from "./strings.ts";
import { isNarrowViewport, releaseOrphanedMiniwindows, restoreMinimizedWindow, syncMobileAppForeground } from "./window-manager.ts";
import { closeMenus } from "./actions.ts";
import { tr } from "./config.ts";

(() => {
  if (window.AISystem6WindowMinimizeLoaded) return;
  // A painted frame: the canvas, its css size and the viewport rect it came
  // from (dock-minimize-fx's MinimizeCapture), plus the exported URL and the
  // "dom" mark when it is a true DOM miniature.
  type MinimizeCapture={ canvas: HTMLCanvasElement; cssWidth: number; cssHeight: number; left: number; top: number; dataUrl?: string; source?: "dom"; };
  type DockMinimizeFx={
    flyToDock?: (win: HTMLElement, preparedCapture?: MinimizeCapture|null) => Promise<boolean>;
    flyFromDock?: (win: HTMLElement) => Promise<boolean>;
    captureWindowBitmap?: (win: HTMLElement) => MinimizeCapture|null;
  };
  type HeldAppSnapshot={ bitmap: ImageBitmap; width: number; height: number; scale: number; };
  type SnapshotBridgeHost=NonNullable<Window["AISystem6AppBridgeHost"]>&{
    heldSnapshot?: (win: Element|null|undefined) => HeldAppSnapshot|null;
  };
  type FocusTarget=HTMLElement&{
    selectionStart?: number|null;
    selectionEnd?: number|null;
    selectionDirection?: string|null;
    setSelectionRange?: (start: number|null, end: number|null, direction?: string|null) => void;
  };
  type FocusSnapshot={
    target: FocusTarget;
    start: number|null|undefined;
    end: number|null|undefined;
    direction: string|null|undefined;
    range: Range|null;
    scrollTop: number;
    scrollLeft: number;
  };
  type FxRect={ left: number; top: number; width: number; height: number; };
  type StyledElement=Element&ElementCSSInlineStyle;
  const dockMinimizeFx = (): DockMinimizeFx|undefined => window.AISystem6DockMinimizeFx as DockMinimizeFx|undefined;
  const snapshotBridgeHost = (): SnapshotBridgeHost|undefined => window.AISystem6AppBridgeHost;
  const focusSnapshots = new WeakMap<HTMLElement, FocusSnapshot>();
  // Painted Dock-tile bitmap taken while the window is still on screen (J1).
  // Prefer a true DOM miniature (SVG foreignObject / html2canvas-class); fall
  // back to the schematic paint path shared with the 3D warp.
  const miniatureBitmaps = new WeakMap<HTMLElement, string>();
  const domMiniatureBitmaps = new WeakMap<HTMLElement, string>();
  const captureEpochs = new WeakMap<HTMLElement, number>();

  function rememberMiniatureBitmap(win: HTMLElement, capture: MinimizeCapture|null|undefined): void {
    if (!win || !capture) return;
    try {
      // A capture already carrying its exported URL (the DOM path verifies the
      // canvas is exportable before it resolves) is stored as-is; a raw canvas
      // is encoded here.
      const url = capture.dataUrl || capture.canvas?.toDataURL("image/jpeg", 0.85);
      if (url && url.length > 32) {
        miniatureBitmaps.set(win, url);
        if (capture.source === "dom") domMiniatureBitmaps.set(win, url);
      }
    } catch (error) { /* optional picture */ }
  }

  function getMiniatureDataUrl(win: HTMLElement): string|null {
    return miniatureBitmaps.get(win) || null;
  }

  function forgetMiniatureBitmap(win: HTMLElement|null|undefined): void {
    if (win) {
      captureEpochs.set(win, (captureEpochs.get(win) || 0) + 1);
      miniatureBitmaps.delete(win); domMiniatureBitmaps.delete(win);
    }
  }

  function rememberFocus(win: HTMLElement): void {
    const target = (document.activeElement as FocusTarget|null);
    if (!target || !win?.contains(target)) return;
    const selection = window.getSelection?.();
    focusSnapshots.set(win, {
      target,
      start: target.selectionStart,
      end: target.selectionEnd,
      direction: target.selectionDirection,
      range: selection?.rangeCount && win.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null,
      scrollTop: target.scrollTop,
      scrollLeft: target.scrollLeft,
    });
  }

  function restoreFocus(win: HTMLElement): void {
    const saved = focusSnapshots.get(win);
    if (!saved?.target?.isConnected) return;
    saved.target.focus({ preventScroll: true });
    if (typeof saved.start === "number") saved.target.setSelectionRange?.(saved.start, saved.end ?? null, saved.direction);
    if (typeof saved.start !== "number" && saved.range?.startContainer.isConnected) {
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(saved.range);
      }
    }
    saved.target.scrollTop = saved.scrollTop;
    saved.target.scrollLeft = saved.scrollLeft;
  }

  function isMinimized(win: HTMLElement|null|undefined): boolean {
    return Boolean(win?.classList?.contains("is-minimized"));
  }

  // Plain CSS fallback when WebGL / three.js is unavailable. It flies from
  // where the window was (the frame remembered before it was hidden; by the
  // time this runs the window is gone and measures zero) to its own tile in
  // the Dock, as the warp does, and only to the Trash if no tile is drawn.
  function flyToDockCss(win: HTMLElement): void {
    try {
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      const from: FxRect = {
        left: Number(win.dataset.minimizeFxLeft), top: Number(win.dataset.minimizeFxTop),
        width: Number(win.dataset.minimizeFxWidth), height: Number(win.dataset.minimizeFxHeight),
      };
      if (!(from.width > 0 && from.height > 0)) return;
      requestAnimationFrame(() => requestAnimationFrame(() => flyGhost(win, from)));
    } catch (error) { /* The picture is optional; the verb has already happened. */ }
  }

  function flyGhost(win: HTMLElement, from: FxRect): void {
    try {
      // Main keeps the bare kind name; another instance reads kind:instance.
      const key = miniwindowKey(win);
      const target = (key && document.querySelector(`.desk-dock-items [data-miniwindow="${CSS.escape(key)}"]`))
        || document.querySelector(".desk-dock [data-dock-key='trash']");
      const to = target?.getBoundingClientRect?.();
      if (!to) return;
      const ghost = document.createElement("div");
      ghost.className = "minimize-ghost";
      Object.assign(ghost.style, {
        left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`,
      });
      document.body.append(ghost);
      const scale = Math.max(0.04, to.width / from.width);
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      requestAnimationFrame(() => {
        ghost.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
        ghost.style.opacity = "0";
      });
      setTimeout(() => ghost.remove(), 260);
    } catch (error) { /* The picture is optional; the verb has already happened. */ }
  }

  function rememberFxRect(win: HTMLElement): void {
    try {
      const rect = win.getBoundingClientRect?.();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      win.dataset.minimizeFxLeft = String(Math.round(rect.left));
      win.dataset.minimizeFxTop = String(Math.round(rect.top));
      win.dataset.minimizeFxWidth = String(Math.round(rect.width));
      win.dataset.minimizeFxHeight = String(Math.round(rect.height));
    } catch (error) { /* optional */ }
  }

  // True DOM miniature (html2canvas-class): clone the live window into an SVG
  // foreignObject, rasterize to canvas. No new vendor — keeps floppy budget.
  // Falls open to null so schematic paint remains the warp/Dock fallback.
  function captureDomWindowBitmap(win: HTMLElement): Promise<MinimizeCapture|null> {
    return new Promise<MinimizeCapture|null>((resolve) => {
      let settled = false;
      const finish = (value: MinimizeCapture|null) => {
        if (settled) return;
        settled = true;
        resolve(value || null);
      };
      try {
        const rect = win.getBoundingClientRect?.();
        if (!rect || rect.width <= 0 || rect.height <= 0) return finish(null);
        const width = Math.max(32, Math.round(rect.width));
        const height = Math.max(24, Math.round(rect.height));
        const maxEdge = 720;
        const scale = Math.min(1, maxEdge / Math.max(width, height));
        const cw = Math.max(32, Math.round(width * scale));
        const ch = Math.max(24, Math.round(height * scale));

        const source = win;
        // Keep the capture bounded while allowing a busy release/test renderer
        // to finish the same DOM walk; rejecting a real frame under load makes
        // the preview look unavailable even though the window is capturable.
        const captureDeadline = performance.now() + 200;
        // A partial tree would look like a photograph but omit actual work.
        // Refuse expensive or non-DOM surfaces instead of silently sketching them.
        const descendants = source.querySelectorAll("*");
        if (descendants.length > 1200) return finish(null);
        // A bridged app's frame is drawn from the picture the app handed over
        // (app extraction, plan 3.7); any other frame still refuses.
        // The picture is composited onto the canvas after the window is
        // rasterised, never nested inside the SVG: WebKit leaves an <img> held
        // in a foreignObject blank on the first draw, so the frame came out
        // white there while Chromium drew it.
        const heldFrame = window.AISystem6AppBridgeHost?.heldSnapshot?.(win) || null;
        const heldFrameRects = heldFrame
          ? [...source.querySelectorAll("iframe")].map((frame) => frame.getBoundingClientRect())
          : [];
        const unsupported = source.querySelectorAll(heldFrame ? "canvas, video, object, embed" : "canvas, iframe, video, object, embed");
        for (const node of unsupported) {
          const bounds = node.getBoundingClientRect();
          const cs = getComputedStyle(node);
          if (bounds.width > 0 && bounds.height > 0 && cs.display !== "none" && cs.visibility !== "hidden") return finish(null);
        }
        const clone = source.cloneNode(true) as HTMLElement;
        const inlinePair = (live: Element, copy: StyledElement) => {
          if (performance.now() > captureDeadline) throw new Error("Window capture exceeded its frame budget");
          const cs = getComputedStyle(live);
          // All values here are already resolved by computed style: copying
          // hundreds of inherited theme custom properties into every node is
          // redundant and makes an ordinary editor exceed the capture budget.
          // Keep the actual painting/layout properties, including deep flex and
          // positioned descendants, and assign one declaration string per node.
          const props = [
            "display", "position", "left", "top", "right", "bottom", "z-index",
            "width", "height", "min-width", "min-height", "max-width", "max-height", "box-sizing",
            "flex-direction", "flex-wrap", "flex-grow", "flex-shrink", "flex-basis", "order",
            "align-items", "align-self", "align-content", "justify-content", "justify-items", "justify-self",
            // grid-template-areas too: Finder's toolbar windows place every bar
            // by area name, and without the names the copy put them all past
            // the grid's edge, so the picture came out as an empty frame.
            "gap", "row-gap", "column-gap", "grid-template-columns", "grid-template-rows", "grid-template-areas", "grid-auto-flow",
            "grid-column", "grid-row", "grid-auto-columns", "grid-auto-rows",
            "background-color", "background-image", "background-size", "background-position", "background-repeat",
            "color", "border-top", "border-right", "border-bottom", "border-left", "border-radius",
            "box-shadow", "opacity", "visibility", "overflow-x", "overflow-y", "clip-path",
            "padding-top", "padding-right", "padding-bottom", "padding-left",
            "margin-top", "margin-right", "margin-bottom", "margin-left",
            "font-family", "font-size", "font-weight", "font-style", "font-variant", "line-height",
            "letter-spacing", "text-align", "text-decoration", "text-transform", "text-shadow",
            "white-space", "word-break", "overflow-wrap", "text-overflow", "vertical-align",
            "transform", "transform-origin", "translate", "rotate", "scale", "filter",
            "object-fit", "object-position", "list-style", "appearance", "-webkit-appearance",
            "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
          ];
          const declarations = props.map((name) => {
            const value = cs.getPropertyValue(name);
            return value ? `${name}:${value}` : "";
          }).filter(Boolean);
          copy.style.cssText = `${declarations.join(";")};animation:none;transition:none;`;
          if (live.tagName === "TEXTAREA") copy.textContent = (live as HTMLTextAreaElement).value;
          if (live.tagName === "INPUT") {
            const field = live as HTMLInputElement;
            copy.setAttribute("value", field.type === "password" ? "" : field.value);
            if (field.checked) copy.setAttribute("checked", ""); else copy.removeAttribute("checked");
          }
          if (live.tagName === "OPTION") {
            if ((live as HTMLOptionElement).selected) copy.setAttribute("selected", ""); else copy.removeAttribute("selected");
          }
          const liveKids = [...live.children];
          // Every element (HTML, SVG, MathML) carries an inline style.
          const copyKids = [...copy.children] as StyledElement[];
          liveKids.forEach((child, index) => {
            const twin = copyKids[index];
            // A fresh deep clone mirrors the live tree; a missing twin is a
            // failed capture, as the property read on it always was.
            if (!twin) throw new Error("Window capture copy lost its shape");
            inlinePair(child, twin);
          });
          // SVG foreignObject serialization does not preserve scrollTop. Move
          // each child's painted content inside the original overflow clip.
          const x = live.scrollLeft || 0;
          const y = live.scrollTop || 0;
          if (x || y) {
            if (live.tagName === "TEXTAREA" || live.tagName === "INPUT"
              || [...live.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim())) {
              throw new Error("Window capture cannot serialize this scrolling text surface");
            }
            copy.style.setProperty("overflow", "hidden");
            copyKids.forEach((child) => {
              const transform = child.style.getPropertyValue("transform");
              child.style.setProperty("transform", `translate(${-x}px, ${-y}px) ${transform && transform !== "none" ? transform : ""}`);
            });
          }
        };
        inlinePair(source, clone);
        if (heldFrame) {
          // A box of the frame's size keeps the layout around it where it was.
          clone.querySelectorAll("iframe").forEach((frame) => {
            const box = document.createElement("div");
            box.style.cssText = frame.style.cssText;
            frame.replaceWith(box);
          });
        }
        clone.querySelectorAll("script, iframe, video, audio, object, embed").forEach((node) => node.remove());
        // Root layout must be normalized AFTER copying computed styles. The
        // original desk transform/offset must not move it outside the bitmap.
        Object.assign(clone.style, {
          position: "relative", left: "0px", top: "0px", right: "auto", bottom: "auto",
          margin: "0px", transform: "none", translate: "none", rotate: "none", scale: "none",
          width: `${width}px`, height: `${height}px`, minWidth: "0px", minHeight: "0px",
          maxWidth: "none", maxHeight: "none", boxSizing: "border-box",
        });

        clone.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
        inlineWindowAssets(source, clone).then(() => rasterize()).catch(() => finish(null));
        function rasterize() {
        const serialized = new XMLSerializer().serializeToString(clone);
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}"><foreignObject x="0" y="0" width="${width}" height="${height}" transform="scale(${scale})"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;overflow:hidden;">${serialized}</div></foreignObject></svg>`;
        // A data: URL, never a blob: URL. Chromium loads an SVG <img> holding a
        // <foreignObject> from a blob URL as cross-origin data, so drawing it
        // taints the canvas and toDataURL/getImageData both throw — the picture
        // would silently fall back to schematic paint. The data: URL is rendered
        // same-origin, so the pixels really come back.
        const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        const img = new Image();
        img.decoding = "sync";
        img.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = cw;
            canvas.height = ch;
            const ctx = canvas.getContext("2d");
            if (!ctx) return finish(null);
            const background = getComputedStyle(win).backgroundColor;
            ctx.fillStyle = background && background !== "transparent" && background !== "rgba(0, 0, 0, 0)" ? background : "#fff";
            ctx.fillRect(0, 0, cw, ch);
            ctx.drawImage(img, 0, 0);
            // Read again here: the app may have handed over a newer picture
            // since the capture began, and the desk closes the one it replaces.
            const picture = heldFrameRects.length ? window.AISystem6AppBridgeHost?.heldSnapshot?.(win) : null;
            heldFrameRects.forEach((bounds) => {
              if (picture && bounds.width > 0 && bounds.height > 0) {
                ctx.drawImage(picture.bitmap, (bounds.left - rect.left) * scale, (bounds.top - rect.top) * scale, bounds.width * scale, bounds.height * scale);
              }
            });
            // Prove now that the picture is exportable. A tainted or blocked
            // canvas must read as a failed capture, not as a "photo" whose
            // toDataURL throws later inside the Dock's optional-image guard.
            const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
            if (!dataUrl || dataUrl.length <= 32) return finish(null);
            finish({ canvas, dataUrl, cssWidth: width, cssHeight: height, left: rect.left, top: rect.top, source: "dom" });
          } catch (error) {
            finish(null);
          }
        };
        img.onerror = () => finish(null);
        // Rasterizing a foreignObject can block the renderer well past 100ms on
        // a cold renderer, so this is a guard against an image that never
        // settles, not a tight budget. The caller's warp race stays short.
        setTimeout(() => finish(null), 400);
        img.src = url;
        }
      } catch (error) {
        finish(null);
      }
    });
  }

  // An SVG drawn as an image loads nothing from outside itself, so the icons
  // and painted backgrounds of a window (its <image>/<img> art and url()
  // backgrounds) came out blank in every picture: a Finder window was an empty
  // frame. The copy carries them as data instead. Each file is read once per
  // session and reused; only what is actually showing is carried, and a slow
  // read is left out after 600 ms rather than holding the picture back.
  const inlinedAssets = new Map<string, Promise<string|null>>();
  function assetDataUrl(url: string): Promise<string|null> {
    if (!inlinedAssets.has(url)) {
      inlinedAssets.set(url, fetch(url)
        .then((response) => (response.ok ? response.blob() : null))
        .then((blob) => (blob ? new Promise<string|null>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        }) : null))
        .catch(() => null));
    }
    // The entry was set just above; the fallback is never reached.
    return inlinedAssets.get(url) ?? Promise.resolve(null);
  }

  function inlineWindowAssets(live: HTMLElement, copy: HTMLElement): Promise<unknown> {
    const jobs: Promise<void>[] = [];
    const liveArt = live.querySelectorAll("image, img");
    const copyArt = copy.querySelectorAll("image, img");
    liveArt.forEach((node, index) => {
      const target = copyArt[index];
      const bounds = node.getBoundingClientRect();
      if (!target || bounds.width <= 0 || bounds.height <= 0) return;
      const raw = node.tagName === "IMG" ? (node as HTMLImageElement).currentSrc || (node as HTMLImageElement).src : node.getAttribute("href") || node.getAttribute("xlink:href");
      if (!raw || raw.startsWith("data:")) return;
      const url = new URL(raw, document.baseURI).href;
      jobs.push(assetDataUrl(url).then((data) => {
        if (!data) return;
        if (target.tagName === "IMG") target.setAttribute("src", data);
        else { target.setAttribute("href", data); target.removeAttribute("xlink:href"); }
      }));
    });
    const painted: StyledElement[] = [copy, ...copy.querySelectorAll<StyledElement>("*")];
    for (const node of painted) {
      const background = node.style?.getPropertyValue?.("background-image") || "";
      if (!background.includes("url(")) continue;
      // The capture group is not optional, so every match carries it.
      const urls = [...background.matchAll(/url\("?([^")]+)"?\)/g)].map((match) => match[1]).filter((url): url is string => url !== undefined && !url.startsWith("data:"));
      if (!urls.length) continue;
      jobs.push(Promise.all(urls.map((url) => assetDataUrl(new URL(url, document.baseURI).href))).then((data) => {
        let next = node.style.getPropertyValue("background-image");
        urls.forEach((url, index) => { const inlined = data[index]; if (inlined) next = next.split(url).join(inlined); });
        node.style.setProperty("background-image", next);
      }));
    }
    if (!jobs.length) return Promise.resolve();
    return Promise.race([
      Promise.all(jobs),
      new Promise((resolve) => setTimeout(resolve, 600)),
    ]);
  }

  // Eager stand-in paint so the first minimize can hand the lazy three.js
  // module a frame even before that module has finished downloading.
  function paintMinimizeCapture(win: HTMLElement): MinimizeCapture|null {
    try {
      const fx = dockMinimizeFx();
      if (fx?.captureWindowBitmap) {
        return fx.captureWindowBitmap(win);
      }
      const rect = win.getBoundingClientRect?.();
      if (!rect || rect.width <= 0 || rect.height <= 0) return null;
      const width = Math.max(32, Math.round(rect.width));
      const height = Math.max(24, Math.round(rect.height));
      const maxEdge = 720;
      const scale = Math.min(1, maxEdge / Math.max(width, height));
      const cw = Math.max(32, Math.round(width * scale));
      const ch = Math.max(24, Math.round(height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      const winStyle = getComputedStyle(win);
      const theme = document.body?.dataset?.theme || "";
      const isTigerMetal = theme === "tiger" && win.dataset?.app === "finder";
      const isSystem7 = theme === "system-7";
      const isClassic = theme === "classic";
      const isPlatinum = theme === "platinum";
      const isNextstep = theme === "nextstep";
      const isDrawingBoard = theme === "drawing-board";
      const isAqua = theme === "aqua";
      const isSnowLeopard = theme === "snow-leopard";
      const isLion = theme === "lion";
      const isYosemite = theme === "yosemite";
      const isBigSur = theme === "big-sur";
      const isLiquidGlass = theme === "liquid-glass";
      const isClassicChrome = isClassic || isPlatinum || isSystem7;
      if (isTigerMetal) {
        const metal = ctx.createLinearGradient(0, 0, cw, 0);
        metal.addColorStop(0, "#a8adb4");
        metal.addColorStop(0.5, "#d5d7dd");
        metal.addColorStop(1, "#acb0b8");
        ctx.fillStyle = metal;
      } else if (isNextstep) {
        ctx.fillStyle = "#aaaaaa";
      } else if (isDrawingBoard) {
        ctx.fillStyle = "#cec7bd";
      } else if (isPlatinum) {
        ctx.fillStyle = "#dddddd";
      } else {
        ctx.fillStyle = winStyle.backgroundColor || "#f2f2f2";
      }
      ctx.fillRect(0, 0, cw, ch);
      const bar = win.querySelector(".title-bar");
      const barH = Math.max(10, Math.round((bar?.getBoundingClientRect?.().height || 22) * scale));
      if (bar) {
        const barStyle = getComputedStyle(bar);
        if (isClassic) {
          // Era paint only — System 6 white bar + black lines (≠ System 7 lavender).
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, cw, barH);
          for (let y = 3 * scale; y < barH - 2 * scale; y += 2 * scale) {
            ctx.fillStyle = "#000000";
            ctx.fillRect(0, y, cw, Math.max(1, 1 * scale));
          }
        } else if (isPlatinum) {
          // Era paint only — Mac OS 9 platinum pinstripe (matches menubar #dddddd).
          ctx.fillStyle = "#dddddd";
          ctx.fillRect(0, 0, cw, barH);
          for (let y = 1 * scale; y < barH - 1 * scale; y += 2 * scale) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, y, cw, Math.max(1, 1 * scale));
            ctx.fillStyle = "#999999";
            ctx.fillRect(0, y + Math.max(1, 1 * scale), cw, Math.max(1, 1 * scale));
          }
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, cw, Math.max(1, 1 * scale));
          ctx.fillStyle = "#666666";
          ctx.fillRect(0, barH - Math.max(1, 1 * scale), cw, Math.max(1, 1 * scale));
        } else if (isSystem7) {
          // Era paint only — not html2canvas. Matches system-7-reference stripes.
          ctx.fillStyle = "#eeeeee";
          ctx.fillRect(0, 0, cw, barH);
          for (let y = 4 * scale; y < barH - 3 * scale; y += 2 * scale) {
            ctx.fillStyle = "#777777";
            ctx.fillRect(0, y, cw, Math.max(1, 1 * scale));
          }
          ctx.fillStyle = "#ccccff";
          ctx.fillRect(0, 0, cw, Math.max(1, 1 * scale));
          ctx.fillRect(0, 0, Math.max(1, 1 * scale), barH);
          ctx.fillStyle = "#9999cc";
          ctx.fillRect(0, barH - Math.max(1, 1 * scale), cw, Math.max(1, 1 * scale));
        } else if (isDrawingBoard) {
          // Era paint only — Drawing Board pinstripe title bar (beige family).
          ctx.fillStyle = "#c0b6aa";
          ctx.fillRect(0, 0, cw, barH);
          for (let y = 1 * scale; y < barH - 2 * scale; y += 2 * scale) {
            ctx.fillStyle = "#f4efe7";
            ctx.fillRect(0, y, cw, Math.max(1, 1 * scale));
            ctx.fillStyle = "#75685a";
            ctx.fillRect(0, y + Math.max(1, 1 * scale), cw, Math.max(1, 1 * scale));
          }
          ctx.fillStyle = "#958671";
          ctx.fillRect(0, barH - Math.max(1, 1 * scale), cw, Math.max(1, 1 * scale));
        } else if (isAqua) {
          // Era paint only — Aqua 4px pinstripe (matches 67-aqua-appearance menubar).
          const stripe = ["#fafafa", "#ffffff", "#fafafa", "#e9e9e9"];
          for (let y = 0; y < barH; y += 1) {
            ctx.fillStyle = String(stripe[Math.floor(y / Math.max(1, scale)) % 4] || "#ffffff");
            ctx.fillRect(0, y, cw, 1);
          }
        } else if (isSnowLeopard) {
          // Era paint only — opaque 10.6 metal ramp (matches menubar; no frost).
          const g = ctx.createLinearGradient(0, 0, 0, barH);
          g.addColorStop(0, "#f6f6f6");
          g.addColorStop(1, "#d4d4d4");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, cw, barH);
          ctx.fillStyle = "rgba(255,255,255,0.7)";
          ctx.fillRect(0, 0, cw, Math.max(1, 1 * scale));
        } else if (isLion) {
          // Era paint only — 10.7 light frost stand-in (matches menubar; < Yosemite).
          const g = ctx.createLinearGradient(0, 0, 0, barH);
          g.addColorStop(0, "#f0f0f0");
          g.addColorStop(1, "#d8d8d8");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, cw, barH);
          ctx.fillStyle = "rgba(255,255,255,0.5)";
          ctx.fillRect(0, 0, cw, Math.max(1, 1 * scale));
        } else if (isYosemite) {
          // Era paint only — cool dense frost stand-in (translucent CSS ≠ canvas).
          const g = ctx.createLinearGradient(0, 0, 0, barH);
          g.addColorStop(0, "#f7f7f9");
          g.addColorStop(1, "#e8e8ec");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, cw, barH);
        } else if (isBigSur) {
          // Era paint only — warm open frost stand-in.
          const g = ctx.createLinearGradient(0, 0, 0, barH);
          g.addColorStop(0, "#fdf6f0");
          g.addColorStop(1, "#f0e4da");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, cw, barH);
        } else if (isLiquidGlass) {
          // Era paint only — brighter glass stack stand-in (still not html2canvas).
          const g = ctx.createLinearGradient(0, 0, 0, barH);
          g.addColorStop(0, "#ffffff");
          g.addColorStop(0.45, "#f4f6f8");
          g.addColorStop(1, "#e8ebef");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, cw, barH);
          ctx.fillStyle = "rgba(255,255,255,0.55)";
          ctx.fillRect(0, 0, cw, Math.max(1, 2 * scale));
        } else if (!isTigerMetal) {
          if (isNextstep) {
            ctx.fillStyle = "#aaaaaa";
            ctx.fillRect(0, 0, cw, barH);
            ctx.fillStyle = "#000000";
            ctx.fillRect(0, barH - 1, cw, 1);
          } else {
            const g = ctx.createLinearGradient(0, 0, 0, barH);
            g.addColorStop(0, "#f6f6f6");
            g.addColorStop(1, "#c8c8c8");
            ctx.fillStyle = barStyle.backgroundColor && barStyle.backgroundColor !== "rgba(0, 0, 0, 0)"
              ? barStyle.backgroundColor
              : g;
            ctx.fillRect(0, 0, cw, barH);
          }
        }
        const yellow = theme === "liquid-glass" ? "#fac800" : "#febc2e";
        let lx = 6 * scale;
        const lampR = Math.max(2, 4 * scale);
        if (isClassicChrome) {
          // Classic / System 7 / Platinum: square close box — never Aqua traffic lights.
          const box = 6 * scale;
          const by = barH / 2 - box / 2;
          if (isSystem7) {
            ctx.fillStyle = "#aaaaaa";
            ctx.fillRect(3 * scale, by, box, box);
            ctx.strokeStyle = "#333366";
            ctx.strokeRect(3 * scale + 0.5, by + 0.5, box - 1, box - 1);
          } else if (isPlatinum) {
            ctx.fillStyle = "#cccccc";
            ctx.fillRect(3 * scale, by, box, box);
            ctx.strokeStyle = "#000000";
            ctx.strokeRect(3 * scale + 0.5, by + 0.5, box - 1, box - 1);
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(3 * scale + 1, by + 1, box - 3, 1);
          } else {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(3 * scale, by, box, box);
            ctx.strokeStyle = "#000000";
            ctx.strokeRect(3 * scale + 0.5, by + 0.5, box - 1, box - 1);
          }
        } else if (!isNextstep) {
          ["#ff5f57", yellow, "#28c840"].forEach((colour) => {
            ctx.beginPath();
            ctx.fillStyle = colour;
            ctx.arc(lx + lampR, barH / 2, lampR, 0, Math.PI * 2);
            ctx.fill();
            lx += lampR * 2 + 3 * scale;
          });
        }
        const title = bar.querySelector("h1, h2")?.textContent?.trim() || "";
        if (title) {
          ctx.fillStyle = barStyle.color || (isNextstep || isClassicChrome ? "#000" : "#222");
          ctx.font = `600 ${Math.max(8, 11 * scale)}px ${barStyle.fontFamily || "sans-serif"}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(title.slice(0, 42), cw / 2, barH / 2, cw - 24 * scale);
        }
      }
      const pane = win.querySelector(".window-pane, .window-body, .window-content, .finder-surface");
      const paneBg = pane ? getComputedStyle(pane).backgroundColor : "";
      ctx.fillStyle = paneBg && paneBg !== "rgba(0, 0, 0, 0)" ? paneBg : "#ffffff";
      ctx.fillRect(2 * scale, barH + 2, cw - 4 * scale, Math.max(0, ch - barH - 4 * scale));
      ctx.strokeStyle = "rgba(0,0,0,0.28)";
      ctx.strokeRect(0.5, 0.5, cw - 1, ch - 1);
      return { canvas, cssWidth: width, cssHeight: height, left: rect.left, top: rect.top };
    } catch (error) {
      return null;
    }
  }

  function ensureDockMinimizeFx(): Promise<DockMinimizeFx|null|undefined> {
    if (window.AISystem6DockMinimizeFx) return Promise.resolve(dockMinimizeFx());
    // Named from eager config.js so lazy-module-reachable can see the path
    // even though this caller itself is a lazy Dock-era module.
    if (typeof window.AISystem6LazyLoader.ensureDockMinimizeFxModule === "function") {
      return window.AISystem6LazyLoader.ensureDockMinimizeFxModule()
        .then(() => dockMinimizeFx())
        .catch(() => null);
    }
    return Promise.resolve(null);
  }

  // The way to the Dock: prefer the lazy three.js Genie / Scale / Suck warp
  // (dock-minimize-fx.js). Fail open to the CSS ghost so the verb never waits
  // on WebGL. NeXTSTEP never draws a Dock here, so it never calls this.
  // Capture the frame synchronously before `is-minimized` hides the window.
  function flyToDock(win: HTMLElement, preparedCapture: MinimizeCapture|null): void {
    rememberFxRect(win);
    ensureDockMinimizeFx().then((fx) => {
      if (!fx?.flyToDock) {
        flyToDockCss(win);
        return;
      }
      fx.flyToDock(win, preparedCapture).then((ok) => {
        if (!ok) flyToDockCss(win);
      }).catch(() => flyToDockCss(win));
    }).catch(() => flyToDockCss(win));
  }

  function minimize(win: HTMLElement|null|undefined): boolean {
    window.AISystem6WindowShade?.detach(win, true);
    if (!minimizeEnabled()) return false;
    // Writer Mode draws no lamp and has no Dock: a window put away there would
    // vanish with no list to reach it back from, so the verb refuses outright
    // rather than flagging a window no control on that desk can restore.
    if (writerMode) return false;
    if (!win || win.classList.contains("is-hidden") || isMinimized(win)) return false;
    rememberFocus(win);
    rememberFxRect(win);
    // Snapshot while still on screen. Prefer a true DOM miniature; fall back to
    // schematic paint so the warp never waits on foreignObject.
    const schematicCapture = paintMinimizeCapture(win);
    rememberMiniatureBitmap(win, schematicCapture);
    const captureEpoch = (captureEpochs.get(win) || 0) + 1;
    captureEpochs.set(win, captureEpoch);
    const captureCurrent = () => win.isConnected && !win.classList.contains("is-hidden") && captureEpochs.get(win) === captureEpoch;
    const domPromise = captureDomWindowBitmap(win);
    // Store the true DOM miniature whenever it lands, whether or not it beats
    // the warp race below. A foreignObject raster can take a few frames, and the
    // Dock tile must still upgrade from the schematic stand-in to the window's
    // real picture -- silently keeping the stand-in is the bug this guards.
    domPromise.then((domCapture) => {
      if (!domCapture?.canvas || !captureCurrent()) return;
      rememberMiniatureBitmap(win, domCapture);
      window.AISystem6WindowPreview?.rememberBitmap?.(win, domCapture);
      try { window.AISystem6DeskDock?.sync?.(); } catch (error) { /* optional */ }
    }).catch(() => {});
    Promise.race([
      domPromise,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 120)),
    ]).then((domCapture) => {
      if (!captureCurrent()) return;
      const preparedCapture = domCapture?.canvas ? domCapture : schematicCapture;
      if (domCapture?.canvas) rememberMiniatureBitmap(win, preparedCapture);
      flyToDock(win, preparedCapture);
      try { window.AISystem6DeskDock?.sync?.(); } catch (error) { /* optional */ }
    }).catch(() => flyToDock(win, schematicCapture));
    const wasActive = win.classList.contains("is-active");
    const appId = getWindowAppId(win) || activeAppId;
    win.classList.add("is-minimized");
    win.classList.remove("is-active");
    // The ordering key the put-away lists sort by: the newest minimize is the
    // one a writer looking for "what I just put away" wants nearest the top.
    // Restore and focus do not clear it -- it is a timestamp, not a state.
    win.dataset.minimizedAt = String(Date.now());
    if (wasActive) {
      // Mac OS X: minimizing an application's last window leaves the
      // application frontmost -- the menu bar keeps its name -- and ⌘` brings
      // a window back. So the next focus is the frontmost *visible* window of
      // the SAME application, and when there is none the application simply
      // stays in front: `activeAppId` is not handed to another application,
      // and never falls back to "finder". Only the caret leaves.
      const sameApp = windowsForApp(appId)
        .filter((candidate) => candidate !== win
          && !candidate.classList.contains("is-hidden")
          && !candidate.classList.contains("is-minimized")
          && !candidate.classList.contains("is-app-hidden"))
        .sort((a, b) => Number(b.style.zIndex || 0) - Number(a.style.zIndex || 0));
      if (sameApp.length) window.AISystem6WindowManager.focusWindow(sameApp[0]);
      else {
        // Desk accessories and system windows never own the menu bar
        // (window.AISystem6WindowManager.focusWindow skips them the same way), so they leave it as it was.
        if (appId !== "accessories" && appId !== "system") assignActiveAppId( appId);
        (document.activeElement as (Element & HTMLOrSVGElement) | null)?.blur();
      }
    }
    // A phone hands the screen to one window, and the shell that holds it
    // outranks the put-away rule: without this the window was flagged
    // minimized yet stayed full-screen, the desk's state saying one thing and
    // the screen another. The foreground passes to the next window now.
    syncMobileAppForeground();
    renderMultiFinderMenu();
    window.AISystem6WorkingSession.scheduleWorkingSessionSave();
    return true;
  }

  function finishRestore(win: HTMLElement, { focus = true }: { focus?: boolean; } = {}): boolean {
    forgetMiniatureBitmap(win);
    if (focus) {
      // window.AISystem6WindowManager.focusWindow clears `is-minimized` and is also what puts the caret back,
      // so a minimized window has exactly one restoring path.
      unhideApp(getWindowAppId(win));
      window.AISystem6WindowManager.focusWindow(win);
    } else {
      win.classList.remove("is-minimized");
    }
    // And on a phone the window that comes back takes the screen again.
    syncMobileAppForeground();
    renderMultiFinderMenu();
    window.AISystem6WorkingSession.scheduleWorkingSessionSave();
    return true;
  }

  function restore(win: HTMLElement|null|undefined, { focus = true }: { focus?: boolean; } = {}): boolean {
    if (!win || !isMinimized(win)) return false;
    // Reverse warp is optional picture. The verb restores immediately so a
    // click never waits on WebGL / lazy load — same shape as minimize, where
    // `is-minimized` lands before the fly finishes.
    try {
      if (!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
        ensureDockMinimizeFx().then((fx) => {
          try { fx?.flyFromDock?.(win); } catch (error) { /* optional */ }
        }).catch(() => {});
      }
    } catch (error) { /* optional */ }
    return finishRestore(win, { focus });
  }

  // ---- Which windows are put away ----------------------------------------
  //
  // The lists of put-away windows live with the state that puts them away, in
  // this module, because only an appearance that draws the minimize control
  // (NeXTSTEP, or an era whose lamp ships with its Dock) ever has a window in
  // this state. Three faces read them: the switcher popover's miniwindow
  // section, the Apple menu's minimized-windows section (the only list in
  // Finder mode, where no switcher shows), and the coming Dock.
  //
  // "Which window" has one answer that reaches every appearance: the walk over
  // the front application's windows (⌘`), which counts a miniaturized window as
  // still open. A walk is not a list, and a miniaturized window is the one kind
  // of window a writer cannot simply click -- it is not on screen. The Dock
  // covers an application with no visible window left; these lists cover the
  // rest, including the case where a writer put one document away and left
  // another of the same application open. NeXTSTEP's shell still draws its own
  // miniwindows in its dock; the rows here are the desk's list, and they read
  // the same state.

  // Main keeps the bare kind name as its put-away key; another instance reads
  // kind:instance, so two cells of one kind never collide.
  function miniwindowKey(win: HTMLElement): string {
    return win.dataset.windowInstance ? `${win.dataset.window}:${win.dataset.windowInstance}` : (win.dataset.window || "");
  }

  // Newest first, by the stamp minimize() writes. A window restored from a
  // saved session carries no stamp, so it falls back to z-index among its peers
  // rather than sorting to the bottom arbitrarily.
  function windows(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>(".window[data-window].is-minimized"))
      .filter((win) => !win.classList.contains("is-hidden") && !win.classList.contains("is-app-hidden"))
      .sort((a, b) => {
        const aStamp = Number(a.dataset.minimizedAt || 0);
        const bStamp = Number(b.dataset.minimizedAt || 0);
        if (aStamp !== bStamp) return bStamp - aStamp;
        return Number(b.style.zIndex || 0) - Number(a.style.zIndex || 0);
      });
  }

  function appLabelFor(win: HTMLElement): string {
    const appId = getWindowAppId(win);
    return (multiFinderAppLabels as Record<string, string>)[appId] || appId;
  }

  // The switcher popover's rows: a rule, a heading and one button per put-away
  // window, in the same shape multi-finder.js has always drawn (the buttons are
  // keyed on data-miniwindow and restored by the same call).
  function rows(): HTMLElement[] {
    const list = windows();
    if (!list.length) return [];
    const elements: HTMLElement[] = [document.createElement("hr")];
    const heading = document.createElement("div");
    heading.className = "multifinder-heading";
    heading.textContent = tr("miniwindow_list");
    elements.push(heading);
    list.forEach((win) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "multifinder-app multifinder-miniwindow";
      row.dataset.miniwindow = miniwindowKey(win);
      row.innerHTML = html`
      <span class="multifinder-mark">▫</span>
      <span>${applicationWindowTitle(win)}</span>
      <small>${appLabelFor(win)}</small>
    `;
      row.addEventListener("click", () => restoreMinimizedWindow(win, undefined));
      elements.push(row);
    });
    return elements;
  }

  // The Apple menu's own list, filled into the container index.html leaves
  // right after the "Your Place" section. It appears in every menu-bar mode,
  // because in Finder mode (one application, no switcher) it is the only list
  // of put-away windows a writer can reach.
  //
  // The buttons deliberately carry no data-action: the NeXTSTEP menu mirrors
  // every `.apple-menu-popover > [data-action]` and a delegate dispatches
  // data-action, so a marker attribute here would double-handle the click. They
  // restore through their own listener instead.
  function renderAppleMenuSection() {
    const section = document.querySelector("#apple-minimized-windows");
    if (!section) return;
    const list = windows();
    // With the Dock drawn under MultiFinder, the put-away window already has
    // its tile and the switcher lists the application; the Apple menu read the
    // same window a second time (seen 2026-10-08 under Snow Leopard). Finder
    // mode keeps the list whatever the Dock does: there it is still the one
    // list a writer can reach.
    const dockHoldsThem = dockVisible() && typeof isMultiFinderMode === "function" && isMultiFinderMode();
    section.classList.toggle("is-hidden", !list.length || dockHoldsThem);
    if (!list.length || dockHoldsThem) {
      section.replaceChildren();
      return;
    }
    const label = document.createElement("div");
    label.className = "menu-section-label";
    label.textContent = tr("miniwindow_list");
    const elements: HTMLElement[] = [label];
    list.forEach((win) => {
      // A leading diamond is how Mac OS X's Window menu marks a minimized
      // window.
      const button = document.createElement("button");
      button.type = "button";
      button.className = "apple-minimized-window";
      button.dataset.miniwindow = win.dataset.window;
      button.textContent = `◆ ${applicationWindowTitle(win)} — ${appLabelFor(win)}`;
      button.addEventListener("click", () => {
        restoreMinimizedWindow(win, undefined);
        if (typeof closeMenus === "function") closeMenus();
      });
      elements.push(button);
    });
    section.replaceChildren(...elements);
  }

  // ---- Which appearance draws the lamp -----------------------------------
  //
  // The control is real or it is absent. An appearance that draws a minimize
  // lamp therefore has to be an appearance whose system really had one, and the
  // registry is where that is recorded: `minimize-lamp`, granted only to an
  // appearance that draws one and wires it to the shared command.
  //
  // The window itself still decides whether it takes the control: About and the
  // save-chat sheet are not documents a writer miniaturizes, and they already
  // refuse the title-bar drag for the same reason.
  function enabled() {
    try {
      return window.AISystem6Theme?.hasCapability?.("minimize-lamp") === true && minimizeEnabled();
    } catch (error) {
      return false;
    }
  }

  // ---- The switch for the verb itself -----------------------------------
  //
  // Minimize is a preference (owner, 2026-09-25): a writer who wants only
  // WindowShade turns it off on the Control Panel's General page. Off, no era
  // draws the yellow lamp or NeXTSTEP's miniaturize button, Command-M does
  // nothing, and a window already put away is rolled up where it stood by the
  // desk's orphan rule, so nothing is stranded. The Dock stays a launcher.
  //
  // Until the writer chooses, the default follows the appearance and the
  // device (owner, 2026-11-01, replacing the 2026-09-25 "off until asked"):
  // the seven Mac OS X eras and NeXTSTEP start with the yellow lamp and the
  // Dock on from a tablet up, and the Classic family and every phone start
  // with both off. A stored choice, either way, holds everywhere.
  const minimizeStorageKey = "ai-system-6-minimize";

  function appearanceDefaultOn() {
    try {
      // Owner, 2026-11-01: the era's Dock is on by default wherever a Dock fits
      // (the seven Mac OS X eras and NeXTSTEP on a tablet or larger), and off on
      // a phone and in the Classic family, which has no Dock capability.
      // NeXTSTEP draws its own Dock and so does not grant the `dock` capability.
      const theme = window.AISystem6Theme;
      const hasDock = theme?.hasCapability?.("dock") === true || theme?.getCurrentTheme?.() === "nextstep";
      return hasDock && !isNarrowViewport();
    } catch (error) {
      return false;
    }
  }

  function minimizeEnabled() {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(minimizeStorageKey) || "null");
      if (stored && typeof stored === "object" && "enabled" in stored && typeof stored.enabled === "boolean") return stored.enabled;
    } catch (error) { /* Unreadable storage reads as the default below. */ }
    return appearanceDefaultOn();
  }

  function setMinimizeEnabled(value?: boolean): boolean {
    const on = value !== false;
    try { localStorage.setItem(minimizeStorageKey, JSON.stringify({ enabled: on })); }
    catch (error) { /* The session preference still applies when storage is blocked. */ }
    document.body?.classList?.toggle("minimize-off", !on);
    syncLamps();
    if (!on && typeof releaseOrphanedMiniwindows === "function") releaseOrphanedMiniwindows();
    document.dispatchEvent(new CustomEvent("ai-system6-minimizechange", { detail: { enabled: on } }));
    window.AISystem6NextstepDock?.sync?.();
    window.AISystem6DeskDock?.sync?.();
    if (typeof renderMultiFinderMenu === "function") renderMultiFinderMenu();
    syncMinimizeField();
    return on;
  }

  function isMinimizable(win: HTMLElement|null|undefined): boolean {
    const name = win?.dataset?.window || "";
    if (!name || !win) return false;
    if (name === "saveChat") return false;
    return Boolean(win.querySelector?.(":scope > .title-bar > .close-box"));
  }

  // Balloon Help says where the window goes: into the Dock, or, with the Dock
  // switched off, into the Apple menu's list.
  function syncLampBalloon(lamp: HTMLElement): void {
    lamp.dataset.balloonHelp = dockVisible() ? "balloon_minimize_box" : "balloon_minimize_box_no_dock";
  }

  function syncLamp(win: HTMLElement|null|undefined): void {
    if (!win?.querySelector) return;
    const bar = win.querySelector(":scope > .title-bar");
    const existing = bar?.querySelector?.<HTMLElement>(":scope > .minimize-box") || null;
    // A window with a Close lamp gets the whole group. About and the save-chat
    // sheet draw the yellow lamp disabled rather than leaving a gap: the 2001
    // HIG greys an About window's minimize and zoom, it does not remove them.
    const hasClose = Boolean(bar?.querySelector?.(":scope > .close-box"));
    if (!bar || !enabled() || !win.dataset?.window || !hasClose) {
      existing?.remove();
      return;
    }
    if (existing) {
      syncLampBalloon(existing);
      return;
    }
    const close = bar.querySelector(":scope > .close-box");
    const lamp = document.createElement("button");
    lamp.type = "button";
    lamp.className = "minimize-box";
    lamp.dataset.i18nAriaLabel = "window_minimize";
    lamp.setAttribute("aria-label", tr("window_minimize"));
    lamp.disabled = !isMinimizable(win);
    syncLampBalloon(lamp);
    lamp.addEventListener("click", () => minimize(win));
    // Resting on the lamp is the intent: fetch the warp then, so the first
    // minimize does not stall on loading it (WindowShade builds its panel on
    // the first hover rather than at the end of the delay).
    lamp.addEventListener("pointerenter", () => { ensureDockMinimizeFx(); }, { once: true });
    lamp.addEventListener("pointerdown", (event) => event.stopPropagation());
    // Next to Close in the DOM as well as on screen: the tab order through a
    // title bar should read the way the group is drawn, whichever order the bar
    // was assembled in (a template-built window appends its controls after the
    // title, an injected one before it).
    if (close) close.after(lamp);
    else bar.append(lamp);
  }

  function syncLamps(root: ParentNode = document): void {
    root.querySelectorAll?.<HTMLElement>(".window[data-window]")?.forEach(syncLamp);
  }

  document.addEventListener("ai-system6-themechange", () => syncLamps());
  document.addEventListener("ai-system6-dockchange", () => { syncLamps(); renderAppleMenuSection(); });

  // Command-M, the Mac OS X shortcut, only where the lamp is drawn. A browser
  // or host that claims Command-M for its own window never lets it reach the
  // page, so this is best effort and the menus never advertise it.
  document.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.defaultPrevented || !enabled() || !event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
    if (String(event.key).toLowerCase() !== "m") return;
    const win = document.querySelector<HTMLElement>(".window.is-active[data-window]");
    if (!win || !isMinimizable(win)) return;
    event.preventDefault();
    minimize(win);
  });
  // The module is loaded *by* a theme change, so the event that asked for it is
  // already over by the time this listener exists. Sync once on arrival, or the
  // appearance that grants the lamp would be the one appearance whose existing
  // windows never receive it.
  syncLamps();

  // ---- The Dock preference -----------------------------------------------
  //
  // One value for every Dock. NeXTSTEP has a Dock (its own shell draws it) and
  // the eras that will get one draw a Dock too; a writer's "I do not want a
  // Dock" is about the place a Dock takes on the desk, not about which app
  // paints it, so the preference lives here -- the module every Dock-drawing
  // appearance already loads for its minimize lamp -- and outlives any one
  // appearance. Storage is best-effort: a blocked or corrupt localStorage must
  // leave the desk at its default rather than throw, because this runs before
  // anything can report the failure. The default is the appearance's, as for
  // minimize above: shown wherever the era has a Dock and the viewport is not a phone.
  const dockStorageKey = "ai-system-6-dock";

  function dockVisible() {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(dockStorageKey) || "null");
      if (stored && typeof stored === "object" && "visible" in stored && typeof stored.visible === "boolean") return stored.visible;
    } catch (error) { /* Unreadable storage reads as the default below. */ }
    return appearanceDefaultOn();
  }

  function setDockVisible(value?: boolean): boolean {
    const visible = value !== false;
    try { localStorage.setItem(dockStorageKey, JSON.stringify({ visible })); }
    catch (error) { /* The session preference still applies when storage is blocked. */ }
    document.dispatchEvent(new CustomEvent("ai-system6-dockchange", { detail: { visible } }));
    if (typeof renderMultiFinderMenu === "function") renderMultiFinderMenu();
    return visible;
  }

  // The Control Panel row. It is injected once, right after the Liquid Glass
  // tint field, because the General page is where a desk-wide switch belongs,
  // and it is the same row on every Dock-drawing appearance -- the preference
  // is shared, so the control that writes it is too.
  function syncDockVisibilityField() {
    const field = document.querySelector("#dock-visible")?.closest?.<HTMLElement>(".dock-visible-field");
    if (!field) return;
    const theme = window.AISystem6Theme;
    const current = theme?.getCurrentTheme?.();
    field.hidden = !(current === "nextstep" || theme?.hasCapability?.("dock") === true);
    const input = field.querySelector<HTMLInputElement>("#dock-visible");
    if (input) input.checked = dockVisible();
    const label = field.querySelector("label");
    if (label && typeof tr === "function") label.textContent = tr("show_dock");
  }

  function injectDockVisibilityField() {
    if (document.querySelector("#dock-visible")) return;
    const anchor = document.querySelector(".liquid-tint-field");
    if (!anchor) return;
    // Same markup as the hand-written checkbox rows in index.html: a
    // control-field label is the bold two-column pop-up grid.
    const field = document.createElement("div");
    field.className = "field-row dock-visible-field";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = "dock-visible";
    const label = document.createElement("label");
    label.htmlFor = "dock-visible";
    label.dataset.i18n = "show_dock";
    label.textContent = typeof tr === "function" ? tr("show_dock") : "Show Dock";
    field.append(input, label);
    input.addEventListener("change", () => setDockVisible(input.checked));
    anchor.after(field);
    syncDockVisibilityField();
  }

  // The minimize switch sits beside Show Dock, on the same appearances.
  function syncMinimizeField() {
    const field = document.querySelector("#minimize-enabled")?.closest?.<HTMLElement>(".minimize-enabled-field");
    if (!field) return;
    const theme = window.AISystem6Theme;
    field.hidden = !(theme?.getCurrentTheme?.() === "nextstep" || theme?.hasCapability?.("minimize-lamp") === true);
    const input = field.querySelector<HTMLInputElement>("#minimize-enabled");
    if (input) input.checked = minimizeEnabled();
    const label = field.querySelector("label");
    if (label && typeof tr === "function") label.textContent = tr("minimize_windows_setting");
  }

  function injectMinimizeField() {
    if (document.querySelector("#minimize-enabled")) return;
    const anchor = document.querySelector(".dock-visible-field") || document.querySelector(".liquid-tint-field");
    if (!anchor) return;
    const field = document.createElement("div");
    field.className = "field-row minimize-enabled-field";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = "minimize-enabled";
    const label = document.createElement("label");
    label.htmlFor = "minimize-enabled";
    label.dataset.i18n = "minimize_windows_setting";
    label.textContent = typeof tr === "function" ? tr("minimize_windows_setting") : "Allow minimizing windows";
    field.append(input, label);
    input.addEventListener("change", () => setMinimizeEnabled(input.checked));
    anchor.after(field);
    syncMinimizeField();
  }

  document.addEventListener("ai-system6-themechange", syncDockVisibilityField);
  document.addEventListener("ai-system6-themechange", syncMinimizeField);
  injectDockVisibilityField();
  injectMinimizeField();
  // The default follows the appearance, so a theme change can switch the verb
  // off (NeXTSTEP to Aqua with no stored choice): reflect it, and roll up in
  // place whatever that leaves without a way back.
  function syncMinimizeDefault() {
    document.body?.classList?.toggle("minimize-off", !minimizeEnabled());
  }
  document.addEventListener("ai-system6-themechange", syncMinimizeDefault);
  syncMinimizeDefault();

  window.AISystem6WindowMinimize = Object.freeze({
    minimize,
    restore,
    restoreFocus,
    isMinimized,
    syncLamp,
    syncLamps,
    windows,
    rows,
    renderAppleMenuSection,
    dockVisible,
    setDockVisible,
    minimizeEnabled,
    setMinimizeEnabled,
    lampEnabled: enabled,
    getMiniatureDataUrl,
    captureDomWindowBitmap,
    releaseCapture: forgetMiniatureBitmap,
    getDomMiniatureDataUrl: (win: HTMLElement) => domMiniatureBitmaps.get(win) || null,
  }) as typeof window.AISystem6WindowMinimize;
  window.AISystem6WindowMinimizeLoaded = true;
  syncLamps();
  // Once on arrival, like syncLamps: the module is loaded by a theme change, so
  // the appearance that grants the lamp is the one whose Apple menu would
  // otherwise be the only one never filled.
  renderAppleMenuSection();
})();
