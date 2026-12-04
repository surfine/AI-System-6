// @ts-check
// Floating/tear-off presentation of the existing menu declarations. Actions
// still dispatch through handleAction and revalidate the source after loading.
import { currentLanguage, currentReaderPage, selectedDocumentItemKeys } from "../../app.ts";
import { getActiveItem } from "./desktop-runtime.ts";
import { activeAppId, activeAppLabel, applicationVerbRows, applicationWindowOrder, applicationWindowPresentation, applicationWindowTitle, frontApplicationId, menuOwnerAppId, restoreApplicationWindow } from "./multi-finder.ts";
import { deskDockReserve, getActionAvailability, getDesktopAvoidanceInsets, normalLayerWindows, pinnedLayerWindows, placeWindowForExplicitLayout, reservedWindowLayerZ, resolveMenuContextWindow, setWindowLayerZ, windowLayerCompactBaseZ, windowPinnedZ, windowStackLayer, windowUsesCssLayer, writingSpineAlignedTopForWindow } from "./window-manager.ts";
import { isWorkspaceActionAllowed } from "./workspace-profile.ts";
import { keyboardShortcutRegistry } from "./actions.ts";
import { getActiveDocumentTab, getActiveProject } from "../features/project-disk.ts";
import { setStatus } from "./persistence-status.ts";
import { tr } from "./config.ts";

/**
 * One row a palette draws: an entry of the shared menu declarations (item,
 * submenu, separator or one of the special rows renderApplicationMenuItem
 * draws) or a row of the Windows menu's document-window list.
 */
type PaletteEntry={
type?: string;
action?: string;
labelKey?: string;
id?: string;
items?: PaletteEntry[];
menuCondition?: string;
win?: HTMLElement;
label?: string;
[field: string]: unknown;
};
/** A top-level menu of the shared declarations (data/menus.js's menu()). */
type PaletteMenuDefinition={ id?: string; labelKey: string; items: PaletteEntry[]; menuCondition?: string; [field: string]: unknown; };
/** The selection-services context a menu command acts on (features/selection-services.js). */
type PaletteSelectionContext={
surface?: string;
text?: string;
start?: number;
end?: number;
inputTarget?: HTMLInputElement|HTMLTextAreaElement|null;
source?: Record<string,unknown>|null;
[field: string]: unknown;
};
/** What a palette command acts on, captured when the menu was opened. */
type PaletteSnapshot={
target: Element|null;
win: HTMLElement|null;
range: Range|null;
isCurrent: () => boolean;
selection: Readonly<PaletteSelectionContext&{ projectId: string|undefined; isCurrent: () => boolean; source: Readonly<Record<string,unknown>>|null; }>|null;
};
/** One floating menu palette: the root main menu, an attached submenu, or a torn-off one. */
type Palette={
key: string;
owner: string;
path: string;
node: HTMLElement;
body: HTMLDivElement;
title: HTMLButtonElement;
close: HTMLButtonElement;
parent: Palette|null;
items: PaletteEntry[];
language: string;
detached: boolean;
x: number;
y: number;
source?: PaletteSnapshot;
trigger?: HTMLElement;
};
/** The pointer gesture in flight: a title-bar drag, a press-drag-release selection, or the click a release already answered. */
type PaletteGesture=
  |{ kind: "drag"; palette: Palette; id: number; x: number; y: number; left: number; top: number; suppressClick?: undefined; release?: undefined; releaseTarget?: undefined; start?: undefined; }
  |{ kind: "select"; id: number; start: EventTarget|null; release: (() => unknown)|null; releaseTarget?: HTMLButtonElement|null; suppressClick?: undefined; }
  |{ suppressClick: true; kind?: undefined; id?: undefined; release?: undefined; releaseTarget?: undefined; start?: undefined; };

(() => {
  const palettes = new Map<string,Palette>();
  let serial = 0;
  let queued = false;
  let gesture: PaletteGesture|null = null;
  let source: PaletteSnapshot|null = null;
  let lastOwner = "";
  const active = () => window.AISystem6Theme.getCurrentTheme() === "nextstep";
  const owner = () => menuOwnerAppId || activeAppId || "finder";
  // The Writing Flow panel belongs to the writing session: Writing Studio and
  // the tools the route summons. While any of these owns the main menu the
  // panel stays up (NeXT's Info-panel exception); any other owner hides it.
  // One definition, read by nextstep-shell.js through this module's frozen API.
  const writingFamily = new Set(["writingStudio", "teachText", "clioTalk", "reader", "searcher", "scrapbook",
    "docMap", "clioChart", "clioStage", "lightroom", "imagePromptStudio", "liquidCover", "cmfStudio",
    "clioPaint", "clioProject"]);

  // NeXTSTEP 3.3 prints the key equivalent at the right end of a menu row. The
  // product's own table (actions.js's keyboardShortcutRegistry) answers for the
  // rows it covers; the application verbs Hide and Quit are not in that table,
  // so they are added here with the letters NeXTSTEP uses (Hide h, Quit q).
  const verbShortcuts = new Map([["hide-active-app", { key: "h", shift: false }],
    ["quit-active-app", { key: "q", shift: false }]]);
  function keyEquivalent(action: string|undefined): string {
    if (!action) return "";
    const verb = verbShortcuts.get(action);
    if (verb) return verb.shift ? verb.key.toUpperCase() : verb.key;
    const registry = typeof keyboardShortcutRegistry !== "undefined" ? keyboardShortcutRegistry : null;
    const entry = registry?.find((shortcut) => shortcut.action === action);
    if (!entry?.key || entry.key.length !== 1 || !/[a-z0-9]/i.test(entry.key)) return "";
    return entry.shift ? entry.key.toUpperCase() : entry.key;
  }

  // The focus a menu command hands back: the element that had it, HTML or SVG.
  function focusable(target: Element|null|undefined): target is HTMLElement|SVGElement {
    return target instanceof HTMLElement || target instanceof SVGElement;
  }

  // The root main menu palette's real rectangle, for the panel that hangs under
  // it and for window-manager.js's left inset. Null when there is nothing to
  // hang under: no palette for this owner, or it is hidden.
  function rootRect() {
    const node = palettes.get(`${owner()}:root`)?.node;
    if (!node || node.hidden) return null;
    return node.getBoundingClientRect();
  }

  function context(): PaletteSnapshot {
    const target = document.activeElement;
    const win = resolveMenuContextWindow();
    const projectId = getActiveProject()?.id;
    const finderIdentity = () => {
      if (!["projects", "documents", "finder", "trash"].includes(String(win?.dataset.window || ""))) return "";
      const item = getActiveItem();
      return JSON.stringify([item?.id, item?.type, [...selectedDocumentItemKeys].sort()]);
    };
    const finderSelection = finderIdentity();
    const tabId = typeof getActiveDocumentTab === "function" ? getActiveDocumentTab("teachText")?.id : "";
    const selection: PaletteSelectionContext|null = window.AISystem6SelectionServices.getSelectionServiceContext();
    const reader = selection?.surface === "reader" ? currentReaderPage : null;
    const browserSelection = window.getSelection();
    const range = browserSelection?.rangeCount ? browserSelection.getRangeAt(0).cloneRange() : null;
    const isCurrent = () => (!win || (win.isConnected && !win.classList.contains("is-hidden")))
      && projectId === getActiveProject()?.id && finderSelection === finderIdentity()
      && (!reader || reader === currentReaderPage)
      && tabId === (typeof getActiveDocumentTab === "function" ? getActiveDocumentTab("teachText")?.id : "");
    const selectionCurrent = () => isCurrent() && (!selection?.inputTarget
      || selection.inputTarget.value.slice(selection.start, selection.end).trim() === selection.text?.trim());
    return { target, win, range, isCurrent,
      selection: selection ? Object.freeze({ ...selection, projectId, isCurrent: selectionCurrent,
        source: selection.source ? Object.freeze({ ...selection.source }) : null }) : null };

  }

  function workspaceItems() {
    // NeXTSTEP's way back to the Writing Flow is Tools ▸ Writing Flow..., so the
    // Apple-menu row that serves every other era is not repeated here.
    // The Help and Accessories submenus are flattened in: this palette's
    // Workspace menu is the one list, and every Apple-menu command stays on it.
    return Array.from(document.querySelectorAll<HTMLElement>(".apple-menu-popover [data-action]"))
      .filter((node) => node.dataset.action !== "show-writing-flow"
        && !(node.dataset.menuCondition && node.classList.contains("is-hidden")))
      .map((node) => window.menuItem(String(node.dataset.action), node.dataset.i18n || String(node.textContent)));
  }

  function rootItems(appId: string): PaletteEntry[] {
    return [
      window.submenu("nextstep_workspace", workspaceItems()),
      // The Window menu is Mac OS X's. NeXTSTEP already owns nextstep_windows
      // below, and this palette does not carry data-menu-condition, so the
      // era-gated top-level menu is dropped here rather than shown
      // unconditionally (NeXTSTEP never has the "window-menu" capability).
      ...(window.AISystem6MenuInternals.menuSetForApp(appId) as PaletteMenuDefinition[])
        .filter((definition) => definition.menuCondition !== "window-menu")
        .map((definition) => ({ ...definition, type: "submenu",
          items: definition.items.filter((item) => item.menuCondition !== "window-browse-special"
            && item.menuCondition !== "window-arrange-special") })),
      ...(writingFamily.has(appId)
        ? [window.submenu("nextstep_tools", [window.menuItem("nextstep-writing-flow", "nextstep_writing_flow_command")])]
        : []),
      window.submenu("selection_services", selectionTools),
      // 3.3's Windows menu: three commands in the chapter's own order, then the
      // document-window list the Application Kit generates. Zoom and WindowShade
      // are deliberately absent (the Window chapter names only a miniaturize and
      // a close button); the desk's cross-era rows follow the second rule, kept
      // for the writer, never passing for this era's own menu (owner, 2026-10-13).
      window.submenu("nextstep_windows", [
        window.menuItem("nextstep-arrange-in-front", "nextstep_arrange_in_front"),
        window.menuItem("minimize-window", "minimize_window_command"),
        window.menuItem("close-active-window", "close_window"),
        window.menuSeparator,
        ...applicationWindowOrder(appId).map((win) => ({ type: "window", win, label: applicationWindowTitle(win, { markState: true }) })),
        window.menuSeparator,
        window.menuItem("window-browse", "window_browse"),
        window.menuItem("windowshade-arrange-menu", "window_arrange_menu"),
        window.menuItem("window-peek", "window_peek"),
      ]),
      window.menuSeparator,
      ...applicationVerbRows().map((node) => node.dataset.action ? window.menuItem(node.dataset.action, String(node.textContent)) : window.menuSeparator),
    ];
  }

  function currentItems(palette: Palette): PaletteEntry[] {
    let items = rootItems(palette.owner);
    for (const part of palette.path.split("/").slice(1)) {
      const definition = items.find((item, index) => String(item.id || item.labelKey || index) === part);
      if (!definition?.items) return [];
      palette.title.textContent = tr(definition.labelKey);
      items = definition.items;
    }
    return items;
  }

  function buttons(palette: Palette): HTMLButtonElement[] {
    return Array.from(palette.body.querySelectorAll<HTMLButtonElement>(":scope > button:not(:disabled)"));
  }

  // The root main menu sits at (-1,-1) so its 1px border falls off-screen and
  // (0,0) is the white highlight (NeXTSTEP 3.3 capture B3): every other palette
  // keeps the desk's own (0,0) lower bound.
  function place(palette: Palette, x: number, y: number): void {
    const rect = palette.node.getBoundingClientRect();
    const floor = palette.path === "root" ? -1 : 0;
    palette.x = Math.max(floor, Math.min(x, innerWidth - rect.width));
    palette.y = Math.max(floor, Math.min(y, innerHeight - Math.min(rect.height, innerHeight)));
    palette.node.style.left = `${palette.x}px`;
    palette.node.style.top = `${palette.y}px`;
  }

  function children(palette: Palette): Palette[] {
    return Array.from(palettes.values()).filter((entry) => entry.parent === palette && !entry.detached);
  }

  function remove(palette: Palette): void {
    children(palette).forEach(remove);
    palette.node.remove();
    palettes.delete(palette.key);
  }

  function detach(palette: Palette): void {
    if (!palette.parent || palette.detached) return;
    palette.detached = true;
    palette.node.dataset.detached = "true";
    palette.close.hidden = false;
    palette.parent = null;
  }

  function closeAttached() {
    Array.from(palettes.values()).filter((entry) => entry.parent && !entry.detached).forEach(remove);
  }

  function refreshAvailability(palette: Palette): void {
    const availability = getActionAvailability();
    palette.body.querySelectorAll<HTMLButtonElement>("[data-nextstep-action]").forEach((button) => {
      const action = String(button.dataset.nextstepAction);
      button.disabled = availability[action] === false || !isWorkspaceActionAllowed(action);
      button.setAttribute("aria-disabled", String(button.disabled));
    });
  }

  async function invoke(item: PaletteEntry, snapshot: PaletteSnapshot = source || context()): Promise<void> {
    closeAttached();
    if (!snapshot.isCurrent()) return;
    if (item.type === "window") {
      restoreApplicationWindow(item.win);
      return;
    }
    if (focusable(snapshot.target) && snapshot.target.isConnected) snapshot.target.focus({ preventScroll: true });
    const input = snapshot.selection?.inputTarget;
    if (input?.isConnected && typeof snapshot.selection?.start === "number") input.setSelectionRange(snapshot.selection.start, snapshot.selection.end ?? null);
    if (!input && snapshot.range?.startContainer.isConnected) {
      const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(snapshot.range);
    }
    await window.AISystem6Actions.handleAction(item.action, { selection: snapshot.selection, isCurrent: snapshot.isCurrent });
    schedule();
  }

  function expand(palette: Palette, item: PaletteEntry, index: number, trigger: HTMLElement): Palette {
    children(palette).forEach(remove);
    const path = `${palette.path}/${item.id || item.labelKey || index}`;
    const key = `${palette.owner}:${path}`;
    const previous = palettes.get(key);
    const actualKey = previous?.detached ? `${key}:temporary:${++serial}` : key;
    const child = create(actualKey, palette.owner, path, tr(item.labelKey), item.items || [], palette);
    child.source = palette.source || source || context();
    child.trigger = trigger;
    trigger.setAttribute("aria-expanded", "true");
    const parentRect = palette.node.getBoundingClientRect();
    // Every 3.3 submenu opens with its first row level with the main menu's own
    // title (top at the parent palette's top), never at the clicked row.
    place(child, parentRect.right, parentRect.top);
    return child;
  }

  function render(palette: Palette, items: PaletteEntry[]): void {
    palette.body.replaceChildren();
    items.forEach((item, index) => {
      if (item.type === "separator") { palette.body.append(document.createElement("hr")); return; }
      if (!["item", "submenu", "window"].includes(String(item.type))) {
        const fragment = window.AISystem6MenuInternals.renderApplicationMenuItem(item);
        const container = document.createElement("div"); container.append(fragment);
        Array.from(container.querySelectorAll<HTMLElement>("[data-action]")).forEach((node) => {
          const action = node.dataset.action;
          node.removeAttribute("data-action");
          node.dataset.nextstepAction = action;
          node.setAttribute("role", "menuitem");
          node.addEventListener("click", (event: MouseEvent) => { event.stopPropagation(); invoke({ type: "item", action }, palette.source || source || context()); });
        });
        palette.body.append(...container.childNodes);
        return;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      const label = String(item.type === "window" ? item.label : tr(item.labelKey));
      button.textContent = label;
      button.setAttribute("aria-label", label);
      const equivalent = keyEquivalent(item.action);
      if (equivalent) {
        const key = document.createElement("span");
        key.className = "nextstep-key";
        key.setAttribute("aria-hidden", "true");
        key.textContent = equivalent;
        button.append(key);
      }
      if (item.action) button.dataset.nextstepAction = item.action;
      if (item.type === "submenu") {
        button.setAttribute("aria-haspopup", "menu");
        button.setAttribute("aria-expanded", "false");
      }
      button.addEventListener("click", (event: MouseEvent) => {
        event.stopPropagation();
        if (gesture?.suppressClick) { gesture = null; return; }
        if (item.type === "submenu") expand(palette, item, index, button);
        else invoke(item, palette.source || source || context());
      });
      button.addEventListener("pointerenter", () => {
        if (gesture?.kind !== "select" || button.disabled) return;
        button.focus({ preventScroll: true });
        gesture.releaseTarget = button;
        gesture.release = () => item.type === "submenu" ? expand(palette, item, index, button) : invoke(item, palette.source || source || context());
        if (item.type === "submenu") expand(palette, item, index, button);
      });
      button.addEventListener("pointerleave", () => {
        if (gesture?.releaseTarget === button) { gesture.release = null; gesture.releaseTarget = null; }
      });
      palette.body.append(button);
    });
    refreshAvailability(palette);
  }

  function create(key: string, appId: string, path: string, label: string, items: PaletteEntry[], parent: Palette|null = null): Palette {
    const node = document.createElement("section");
    node.className = "nextstep-menu-palette";
    node.setAttribute("aria-label", label);
    const header = document.createElement("header");
    const title = document.createElement("button");
    title.type = "button";
    title.textContent = label;
    title.title = tr("nextstep_menu_move");
    const close = document.createElement("button");
    close.type = "button";
    // The torn-off palette's close box is NeXT's bevelled 15x15 X (P9); the SVG
    // is painted by CSS as the button's background, so no glyph text is set.
    close.className = "nextstep-menu-close";
    close.setAttribute("aria-label", tr("close"));
    close.hidden = true;
    header.append(title, close);
    const body = document.createElement("div");
    body.setAttribute("role", "menu");
    body.setAttribute("aria-label", label);
    node.append(header, body);
    const palette: Palette = { key, owner: appId, path, node, body, title, close, parent, items, language: currentLanguage, detached: false, x: 8, y: 32 };
    palettes.set(key, palette);
    document.body.append(node);
    render(palette, items);
    close.addEventListener("click", (event: MouseEvent) => { event.stopPropagation(); remove(palette); if (focusable(source?.target)) source.target.focus({ preventScroll: true }); });
    title.addEventListener("dblclick", () => detach(palette));
    title.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.key === "Enter") { detach(palette); buttons(palette)[0]?.focus(); event.preventDefault(); }
      if (event.altKey && event.key.startsWith("Arrow")) {
        event.preventDefault(); detach(palette);
        place(palette, palette.x + (event.key === "ArrowRight" ? 16 : event.key === "ArrowLeft" ? -16 : 0),
          palette.y + (event.key === "ArrowDown" ? 16 : event.key === "ArrowUp" ? -16 : 0));
      }
      if (event.key === "Home") { event.preventDefault(); place(palette, palette.path === "root" ? -1 : 0, palette.path === "root" ? -1 : 0); }
    });
    header.addEventListener("pointerdown", (event: PointerEvent) => {
      if (event.target === close || event.button !== 0) return;
      event.preventDefault();
      source = palette.source || context();
      gesture = { kind: "drag", palette, id: event.pointerId, x: event.clientX, y: event.clientY, left: palette.x, top: palette.y };
      try { header.setPointerCapture(event.pointerId); } catch {}
    });
    header.addEventListener("pointermove", (event: PointerEvent) => {
      if (gesture?.kind !== "drag" || gesture.id !== event.pointerId) return;
      const dx = event.clientX - gesture.x; const dy = event.clientY - gesture.y;
      if (Math.abs(dx) + Math.abs(dy) < 4) return;
      detach(palette);
      const oldX = palette.x; const oldY = palette.y;
      place(palette, gesture.left + dx, gesture.top + dy);
      children(palette).forEach((child) => place(child, child.x + palette.x - oldX, child.y + palette.y - oldY));
    });
    body.addEventListener("pointerdown", (event: PointerEvent) => {
      if (event.button !== 0) return;
      event.preventDefault();
      source = palette.source || context();
      refreshAvailability(palette);
      gesture = { kind: "select", id: event.pointerId, start: event.target, release: null };
    });
    body.addEventListener("keydown", (event: KeyboardEvent) => {
      const choices = buttons(palette); const index = document.activeElement instanceof HTMLButtonElement ? choices.indexOf(document.activeElement) : -1;
      const moves = ({ ArrowDown: (index + 1) % choices.length, ArrowUp: (index - 1 + choices.length) % choices.length, Home: 0, End: choices.length - 1 } as Record<string, number>);
      if (event.key in moves) { event.preventDefault(); choices[Number(moves[event.key] ?? 0)]?.focus(); }
      if (event.key === "ArrowRight" && document.activeElement?.getAttribute("aria-haspopup") === "menu") { event.preventDefault(); if (document.activeElement instanceof HTMLElement) document.activeElement.click(); children(palette).at(-1)?.body.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus(); }
      if (event.key === "Escape" || event.key === "ArrowLeft") {
        event.preventDefault(); const parentPalette = palette.parent;
        if (parentPalette) { remove(palette); palette.trigger?.focus(); }
        else { closeAttached(); if (focusable(source?.target)) source.target.focus({ preventScroll: true }); }
      }
    });
    return palette;
  }

  document.addEventListener("keydown", (event: KeyboardEvent) => {
    if (!active() || event.isComposing || event.key !== "F10" || event.shiftKey) return;
    event.preventDefault();
    source = context();
    const root = palettes.get(`${owner()}:root`);
    if (root) buttons(root)[0]?.focus();
  });

  document.addEventListener("pointerup", (event: PointerEvent) => {
    if (gesture?.id !== event.pointerId) return;
    const previous = gesture;
    gesture = null;
    if (previous.kind === "select" && previous.release && event.target !== previous.start && event.target instanceof Element && event.target.closest("button") === previous.releaseTarget && previous.releaseTarget && !previous.releaseTarget.disabled) {
      previous.release();
      gesture = { suppressClick: true };
      setTimeout(() => { if (gesture?.suppressClick) gesture = null; }, 0);
    }
  });
  document.addEventListener("pointercancel", () => { gesture = null; });
  document.addEventListener("pointerdown", (event: PointerEvent) => {
    if (!(event.target instanceof Element && event.target.closest(".nextstep-menu-palette"))) { closeAttached(); source = null; }
  });

  function sync() {
    queued = false;
    const currentOwner = owner();
    if (!active()) {
      if (gesture?.kind === "drag") {
        const header = gesture.palette.node.querySelector("header");
        if (header?.hasPointerCapture(gesture.id)) header.releasePointerCapture(gesture.id);
      }
      gesture = null;
      palettes.forEach((palette) => { palette.node.hidden = true; });
      document.body.style.removeProperty("--nextstep-menu-right");
      document.body.classList.remove("nextstep-main-menu");
      return;
    }
    if (lastOwner !== currentOwner) { closeAttached(); source = null; lastOwner = currentOwner; }
    const key = `${currentOwner}:root`;
    let root = palettes.get(key);
    // The 3.3 main menu hangs from the screen's top-left corner with its 1px
    // border off-screen: the palette sits at (-1,-1) so (0,0) is the white
    // highlight. There is no Mac menu bar above it in this appearance.
    if (!root) { root = create(key, currentOwner, "root", activeAppLabel(), rootItems(currentOwner)); place(root, -1, -1); }
    else if (!root.node.contains(document.activeElement) && !gesture) render(root, rootItems(currentOwner));
    palettes.forEach((palette) => {
      palette.node.hidden = palette.owner !== currentOwner;
      if (!palette.node.hidden) {
        if (!gesture && !palette.node.contains(document.activeElement)) render(palette, currentItems(palette));
        palette.language = currentLanguage;
        refreshAvailability(palette); place(palette, palette.x, palette.y);
      }
    });
    // The main menu's right edge, for layouts that must stay clear of it
    // (the Theme Lab window, the narrow full-screen shell).
    // A phone takes the palette off (nextstep-shell.css), which leaves it a
    // zero box: that is "not on screen" here too.
    const rootBox = root.node.hidden ? null : root.node.getBoundingClientRect();
    const onScreen = Boolean(rootBox && rootBox.width > 0);
    document.body.style.setProperty("--nextstep-menu-right", `${onScreen && rootBox ? Math.max(0, Math.round(rootBox.right)) : 0}px`);
    // A class the lazy NeXTSTEP sheet can scope by without a theme selector:
    // present exactly while a NeXTSTEP main menu is on screen.
    document.body.classList.toggle("nextstep-main-menu", onScreen);
    // The Writing Flow panel hangs under the root palette, so it re-places
    // itself once the palettes are where they belong.
    window.AISystem6NextstepWritingFlow?.sync?.();
  }
  function schedule() { if (!queued) { queued = true; queueMicrotask(sync); } }
  document.addEventListener("ai-system6-themechange", schedule);
  window.addEventListener("resize", schedule);

  // ---- The era's own window verbs (3.3) -----------------------------------
  //
  // The implementations live here, in the lazy module only this era loads: the
  // eager bundle answers for a put-away writer's boot, and these two verbs are
  // 3.3's alone. The eager command registrations (windowshade-entry.js)
  // dispatch through the frozen API below. Geometry and stack owners are the
  // shared ones (placeWindowForExplicitLayout, setWindowLayerZ); neither
  // persistence nor a z layer is added.
  const arrangeInFrontStep = 22;

  // Menus chapter: "Stacks and offsets all the application's document windows."
  // Front window keeps the base position and stays key; each window behind takes
  // one more step, and one the work area cannot hold gives its offset back (the
  // reachableFrame rule) instead of being pushed off the desk for looks.
  function arrangeInFront(appId: unknown = frontApplicationId()): boolean {
    const covers = applicationWindowOrder(String(appId))
      .filter((win) => applicationWindowPresentation(win) === "open")
      // A CSS-owned split pane and reserved-band windows take no frame write.
      .filter((win) => !windowUsesCssLayer(win) && reservedWindowLayerZ(win) === null);
    if (!covers.length) {
      if (typeof setStatus === "function") setStatus(tr("nextstep_arrange_none"));
      return false;
    }
    const desktop = document.querySelector(".desktop");
    const desktopRect = desktop?.getBoundingClientRect();
    if (!desktopRect) return false;
    const margin = 24;
    const avoidance = getDesktopAvoidanceInsets({ margin, spineGap: 18, iconGap: 48 });
    const baseLeft = Math.max(avoidance.left, margin);
    const baseTop = Math.max(writingSpineAlignedTopForWindow(covers[0], 18), margin);
    const workRight = Math.max(baseLeft, desktopRect.width - avoidance.right - margin);
    const workBottom = Math.max(baseTop, desktopRect.height - deskDockReserve() - margin);
    const frames = covers.map((win, index) => {
      const rect = win.getBoundingClientRect();
      const width = Math.round(rect.width) || 520;
      const height = Math.round(rect.height) || 360;
      return {
        left: Math.min(Math.max(baseLeft, workRight - width), baseLeft + index * arrangeInFrontStep),
        top: Math.min(Math.max(baseTop, workBottom - height), baseTop + index * arrangeInFrontStep),
        width,
        height,
      };
    });
    // The moved test reads frames, not the whole style attribute: a pass that
    // only re-raised the stack (z-order) did not rearrange anything.
    const inlineFrame = (win: HTMLElement) => ["left", "top", "width", "height"].map((prop) => win.style.getPropertyValue(prop));
    const before = covers.map(inlineFrame);
    covers.forEach((win, index) => placeWindowForExplicitLayout(win, {
      left: frames[index]?.left,
      top: frames[index]?.top,
      width: frames[index]?.width,
      height: frames[index]?.height,
      transform: "none",
    }));
    // The front window is the key window, and arrange stacks behind it. The
    // receipt is the one Bring All to Front uses, so a second arrange on an
    // arranged desk says so instead of going quiet.
    window.AISystem6WindowManager.focusWindow(covers[0], false);
    window.AISystem6WorkingSession.scheduleWorkingSessionSave?.();
    const moved = covers.some((win, index) => {
      const frame = before[index];
      return inlineFrame(win).some((value, position) => value !== frame?.[position]);
    });
    if (typeof setStatus === "function") {
      setStatus(moved ? tr("nextstep_arrange_done") : tr("nextstep_arrange_already"));
    }
    return moved;
  }

  // One band, one ascending run of z values: the shape compactWindowLayerStack
  // writes, so "front of the tier" and "back" are real positions, not a one-step
  // raise that leaves the moved window mid-stack.
  function restackTier(ordered: HTMLElement[], layer: string): void {
    const base = layer === "pinned" ? windowPinnedZ : windowLayerCompactBaseZ;
    ordered.forEach((win, index) => setWindowLayerZ(win, base + index));
  }

  // Window chapter: "Command-up arrow moves the backmost panel (if it's in the
  // lowest tier) or standard window to the front of the tier. Command-down arrow
  // moves the frontmost one to the back." A tier is the desk's own stack band
  // (normal or pinned). The tier's new front window takes focus: this desk's
  // front window IS the active application's key window, and leaving the old one
  // key while it sits behind would split the menu bar from the screen.
  function windowWithinTier(direction: unknown): boolean {
    const contextWin = resolveMenuContextWindow();
    if (!contextWin) return false;
    const layer = windowStackLayer(contextWin);
    const members = layer === "pinned" ? pinnedLayerWindows() : normalLayerWindows();
    if (members.length < 2) {
      if (typeof setStatus === "function") setStatus(tr("nextstep_tier_only_one"));
      return false;
    }
    const ordered = members.slice()
      .sort((a, b) => Number(a.style.zIndex || 0) - Number(b.style.zIndex || 0));
    const moving = direction === "front" ? ordered[0] : ordered[ordered.length - 1];
    if (!moving) return false;
    const rest = ordered.filter((win) => win !== moving);
    const next = direction === "front" ? [...rest, moving] : [moving, ...rest];
    restackTier(next, layer);
    const front = next[next.length - 1];
    window.AISystem6WindowManager.focusWindow(front, false);
    window.AISystem6WorkingSession.scheduleWorkingSessionSave?.();
    // The two keys are a cycle, not a silent reshuffle: name the window that
    // now owns the front of the tier.
    if (typeof setStatus === "function") setStatus(tr("window_front_now", applicationWindowTitle(front)));
    return true;
  }

  // This module is the era's menu presentation. The verbs its rows name are
  // registered with the desk's other window commands in windowshade-entry.js,
  // because Command-up/down are registry shortcuts and may not name an action
  // only a lazily loaded palette module registers. Zoom and WindowShade belong
  // to no 3.3 menu (owner, 2026-10-13); both keep their other homes.
  window.AISystem6NextstepMenus = Object.freeze({
    sync: schedule, rootRect, writingFamily,
    arrangeInFront, windowWithinTier,
  });
})();
