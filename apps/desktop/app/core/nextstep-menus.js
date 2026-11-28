// @ts-check
// Floating/tear-off presentation of the existing menu declarations. Actions
// still dispatch through handleAction and revalidate the source after loading.
(() => {
  const palettes = new Map();
  let serial = 0;
  let queued = false;
  /** @type {any} */
  let gesture = null;
  /** @type {any} */
  let source = null;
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
  /**
   * @param {any} [action]
   * @returns {any}
   */
  function keyEquivalent(action) {
    if (!action) return "";
    const verb = verbShortcuts.get(action);
    if (verb) return verb.shift ? verb.key.toUpperCase() : verb.key;
    const registry = typeof keyboardShortcutRegistry !== "undefined" ? keyboardShortcutRegistry : null;
    const entry = registry?.find((/** @type {any} */ shortcut) => shortcut.action === action);
    if (!entry?.key || entry.key.length !== 1 || !/[a-z0-9]/i.test(entry.key)) return "";
    return entry.shift ? entry.key.toUpperCase() : entry.key;
  }

  // The root main menu palette's real rectangle, for the panel that hangs under
  // it and for window-manager.js's left inset. Null when there is nothing to
  // hang under: no palette for this owner, or it is hidden.
  function rootRect() {
    const node = palettes.get(`${owner()}:root`)?.node;
    if (!node || node.hidden) return null;
    return node.getBoundingClientRect();
  }

  function context() {
    const target = document.activeElement;
    const win = resolveMenuContextWindow();
    const projectId = getActiveProject()?.id;
    const finderIdentity = () => {
      if (!["projects", "documents", "finder", "trash"].includes(String(/** @type {any} */ (win)?.dataset.window || ""))) return "";
      const item = getActiveItem();
      return JSON.stringify([item?.id, item?.type, [...selectedDocumentItemKeys].sort()]);
    };
    const finderSelection = finderIdentity();
    const tabId = typeof getActiveDocumentTab === "function" ? getActiveDocumentTab("teachText")?.id : "";
    const selection = /** @type {any} */ (window.AISystem6SelectionServices.getSelectionServiceContext());
    const reader = selection?.surface === "reader" ? currentReaderPage : null;
    const browserSelection = window.getSelection();
    const range = browserSelection?.rangeCount ? browserSelection.getRangeAt(0).cloneRange() : null;
    const isCurrent = () => (!win || (win.isConnected && !win.classList.contains("is-hidden")))
      && projectId === getActiveProject()?.id && finderSelection === finderIdentity()
      && (!reader || reader === currentReaderPage)
      && tabId === (typeof getActiveDocumentTab === "function" ? getActiveDocumentTab("teachText")?.id : "");
    const selectionCurrent = () => isCurrent() && (!selection?.inputTarget
      || selection.inputTarget.value.slice(selection.start, selection.end).trim() === selection.text.trim());
    return { target, win, range, isCurrent,
      selection: selection ? Object.freeze({ ...selection, projectId, isCurrent: selectionCurrent,
        source: selection.source ? Object.freeze({ ...selection.source }) : null }) : null };

  }

  function workspaceItems() {
    // NeXTSTEP's way back to the Writing Flow is Tools ▸ Writing Flow..., so the
    // Apple-menu row that serves every other era is not repeated here.
    // The Help and Accessories submenus are flattened in: this palette's
    // Workspace menu is the one list, and every Apple-menu command stays on it.
    return Array.from(document.querySelectorAll(".apple-menu-popover [data-action]"))
      .filter((/** @type {any} */ node) => node.dataset.action !== "show-writing-flow"
        && !(node.dataset.menuCondition && node.classList.contains("is-hidden")))
      .map((/** @type {any} */ node) => menuItem(node.dataset.action, node.dataset.i18n || node.textContent));
  }

  /**
   * @param {any} [appId]
   * @returns {any}
   */
  function rootItems(appId) {
    return [
      submenu("nextstep_workspace", workspaceItems()),
      // The Window menu is Mac OS X's. NeXTSTEP already owns nextstep_windows
      // below, and this palette does not carry data-menu-condition, so the
      // era-gated top-level menu is dropped here rather than shown
      // unconditionally (NeXTSTEP never has the "window-menu" capability).
      ...window.AISystem6MenuInternals.menuSetForApp(appId)
        // @ts-expect-error the era-gated drop is pinned by the window-menu contract
        .filter((definition) => definition.menuCondition !== "window-menu")
        .map((/** @type {any} */ definition) => ({ ...definition, type: "submenu",
          items: definition.items.filter((/** @type {any} */ item) => item.menuCondition !== "window-browse-special"
            && item.menuCondition !== "window-arrange-special") })),
      ...(writingFamily.has(appId)
        ? [submenu("nextstep_tools", [menuItem("nextstep-writing-flow", "nextstep_writing_flow_command")])]
        : []),
      submenu("selection_services", selectionTools),
      // 3.3's Windows menu: three commands in the chapter's own order, then the
      // document-window list the Application Kit generates. Zoom and WindowShade
      // are deliberately absent (the Window chapter names only a miniaturize and
      // a close button); the desk's cross-era rows follow the second rule, kept
      // for the writer, never passing for this era's own menu (owner, 2026-10-13).
      submenu("nextstep_windows", [
        menuItem("nextstep-arrange-in-front", "nextstep_arrange_in_front"),
        menuItem("minimize-window", "minimize_window_command"),
        menuItem("close-active-window", "close_window"),
        menuSeparator,
        ...applicationWindowOrder(appId).map((/** @type {any} */ win) => ({ type: "window", win, label: applicationWindowTitle(win, { markState: true }) })),
        menuSeparator,
        menuItem("window-browse", "window_browse"),
        menuItem("windowshade-arrange-menu", "window_arrange_menu"),
        menuItem("window-peek", "window_peek"),
      ]),
      menuSeparator,
      ...applicationVerbRows().map((/** @type {any} */ node) => node.dataset.action ? menuItem(node.dataset.action, node.textContent) : menuSeparator),
    ];
  }

  /**
   * @param {any} [palette]
   * @returns {any}
   */
  function currentItems(palette) {
    let items = rootItems(palette.owner);
    for (const part of palette.path.split("/").slice(1)) {
      const definition = items.find((/** @type {any} */ item, /** @type {any} */ index) => String(item.id || item.labelKey || index) === part);
      if (!definition?.items) return [];
      palette.title.textContent = tr(definition.labelKey);
      items = definition.items;
    }
    return items;
  }

  /**
   * @param {any} [palette]
   * @returns {any}
   */
  function buttons(palette) {
    return Array.from(palette.body.querySelectorAll(":scope > button:not(:disabled)"));
  }

  // The root main menu sits at (-1,-1) so its 1px border falls off-screen and
  // (0,0) is the white highlight (NeXTSTEP 3.3 capture B3): every other palette
  // keeps the desk's own (0,0) lower bound.
  /**
   * @param {any} [palette]
   * @param {any} [x]
   * @param {any} [y]
   * @returns {any}
   */
  function place(palette, x, y) {
    const rect = palette.node.getBoundingClientRect();
    const floor = palette.path === "root" ? -1 : 0;
    palette.x = Math.max(floor, Math.min(x, innerWidth - rect.width));
    palette.y = Math.max(floor, Math.min(y, innerHeight - Math.min(rect.height, innerHeight)));
    palette.node.style.left = `${palette.x}px`;
    palette.node.style.top = `${palette.y}px`;
  }

  /**
   * @param {any} [palette]
   * @returns {any}
   */
  function children(palette) {
    return Array.from(palettes.values()).filter((/** @type {any} */ entry) => entry.parent === palette && !entry.detached);
  }

  /**
   * @param {any} [palette]
   * @returns {any}
   */
  function remove(palette) {
    children(palette).forEach(remove);
    palette.node.remove();
    palettes.delete(palette.key);
  }

  /**
   * @param {any} [palette]
   * @returns {any}
   */
  function detach(palette) {
    if (!palette.parent || palette.detached) return;
    palette.detached = true;
    palette.node.dataset.detached = "true";
    palette.close.hidden = false;
    palette.parent = null;
  }

  function closeAttached() {
    Array.from(palettes.values()).filter((/** @type {any} */ entry) => entry.parent && !entry.detached).forEach(remove);
  }

  /**
   * @param {any} [palette]
   * @returns {any}
   */
  function refreshAvailability(palette) {
    const availability = getActionAvailability();
    palette.body.querySelectorAll("[data-nextstep-action]").forEach((/** @type {any} */ button) => {
      const action = button.dataset.nextstepAction;
      button.disabled = availability[action] === false || !isWorkspaceActionAllowed(action);
      button.setAttribute("aria-disabled", String(button.disabled));
    });
  }

  /**
   * @param {any} [item]
   * @param {any} [snapshot]
   * @returns {Promise<any>}
   */
  async function invoke(item, snapshot = source || context()) {
    closeAttached();
    if (!snapshot.isCurrent()) return;
    if (item.type === "window") {
      restoreApplicationWindow(item.win);
      return;
    }
    if (snapshot.target?.isConnected) snapshot.target.focus({ preventScroll: true });
    const input = snapshot.selection?.inputTarget;
    if (input?.isConnected && typeof snapshot.selection.start === "number") input.setSelectionRange(snapshot.selection.start, snapshot.selection.end);
    if (!input && snapshot.range?.startContainer.isConnected) {
      const selection = /** @type {any} */ (window.getSelection()); selection.removeAllRanges(); selection.addRange(snapshot.range);
    }
    await window.AISystem6Actions.handleAction(item.action, { selection: snapshot.selection, isCurrent: snapshot.isCurrent });
    schedule();
  }

  /**
   * @param {any} [palette]
   * @param {any} [item]
   * @param {any} [index]
   * @param {any} [trigger]
   * @returns {any}
   */
  function expand(palette, item, index, trigger) {
    children(palette).forEach(remove);
    const path = `${palette.path}/${item.id || item.labelKey || index}`;
    const key = `${palette.owner}:${path}`;
    const previous = palettes.get(key);
    const actualKey = previous?.detached ? `${key}:temporary:${++serial}` : key;
    const child = create(actualKey, palette.owner, path, tr(item.labelKey), item.items, palette);
    child.source = palette.source || source || context();
    child.trigger = trigger;
    trigger.setAttribute("aria-expanded", "true");
    const parentRect = palette.node.getBoundingClientRect();
    // Every 3.3 submenu opens with its first row level with the main menu's own
    // title (top at the parent palette's top), never at the clicked row.
    place(child, parentRect.right, parentRect.top);
    return child;
  }

  /**
   * @param {any} [palette]
   * @param {any} [items]
   * @returns {any}
   */
  function render(palette, items) {
    palette.body.replaceChildren();
    items.forEach((/** @type {any} */ item, /** @type {any} */ index) => {
      if (item.type === "separator") { palette.body.append(document.createElement("hr")); return; }
      if (!["item", "submenu", "window"].includes(item.type)) {
        const fragment = window.AISystem6MenuInternals.renderApplicationMenuItem(item);
        const container = document.createElement("div"); container.append(fragment);
        Array.from(container.querySelectorAll("[data-action]")).forEach((/** @type {any} */ node) => {
          const action = node.dataset.action;
          node.removeAttribute("data-action");
          node.dataset.nextstepAction = action;
          node.setAttribute("role", "menuitem");
          node.addEventListener("click", (/** @type {any} */ event) => { event.stopPropagation(); invoke({ type: "item", action }, palette.source || source || context()); });
        });
        palette.body.append(...container.childNodes);
        return;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      const label = item.type === "window" ? item.label : tr(item.labelKey);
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
      button.addEventListener("click", (/** @type {any} */ event) => {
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

  /**
   * @param {any} [key]
   * @param {any} [appId]
   * @param {any} [path]
   * @param {any} [label]
   * @param {any} [items]
   * @param {any} [parent]
   * @returns {any}
   */
  function create(key, appId, path, label, items, parent = null) {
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
    /** @type {any} */
    const palette = { key, owner: appId, path, node, body, title, close, parent, items, language: currentLanguage, detached: false, x: 8, y: 32 };
    palettes.set(key, palette);
    document.body.append(node);
    render(palette, items);
    close.addEventListener("click", (/** @type {any} */ event) => { event.stopPropagation(); remove(palette); source?.target?.focus({ preventScroll: true }); });
    title.addEventListener("dblclick", () => detach(palette));
    title.addEventListener("keydown", (/** @type {any} */ event) => {
      if (event.key === "Enter") { detach(palette); buttons(palette)[0]?.focus(); event.preventDefault(); }
      if (event.altKey && event.key.startsWith("Arrow")) {
        event.preventDefault(); detach(palette);
        place(palette, palette.x + (event.key === "ArrowRight" ? 16 : event.key === "ArrowLeft" ? -16 : 0),
          palette.y + (event.key === "ArrowDown" ? 16 : event.key === "ArrowUp" ? -16 : 0));
      }
      if (event.key === "Home") { event.preventDefault(); place(palette, palette.path === "root" ? -1 : 0, palette.path === "root" ? -1 : 0); }
    });
    header.addEventListener("pointerdown", (/** @type {any} */ event) => {
      if (event.target === close || event.button !== 0) return;
      event.preventDefault();
      source = palette.source || context();
      gesture = { kind: "drag", palette, id: event.pointerId, x: event.clientX, y: event.clientY, left: palette.x, top: palette.y };
      try { header.setPointerCapture(event.pointerId); } catch {}
    });
    header.addEventListener("pointermove", (/** @type {any} */ event) => {
      if (gesture?.kind !== "drag" || gesture.id !== event.pointerId) return;
      const dx = event.clientX - gesture.x; const dy = event.clientY - gesture.y;
      if (Math.abs(dx) + Math.abs(dy) < 4) return;
      detach(palette);
      const oldX = palette.x; const oldY = palette.y;
      place(palette, gesture.left + dx, gesture.top + dy);
      children(palette).forEach((/** @type {any} */ child) => place(child, child.x + palette.x - oldX, child.y + palette.y - oldY));
    });
    body.addEventListener("pointerdown", (/** @type {any} */ event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      source = palette.source || context();
      refreshAvailability(palette);
      gesture = { kind: "select", id: event.pointerId, start: event.target, release: null };
    });
    body.addEventListener("keydown", (/** @type {any} */ event) => {
      const choices = buttons(palette); const index = choices.indexOf(document.activeElement);
      const moves = /** @type {Record<string, number>} */ ({ ArrowDown: (index + 1) % choices.length, ArrowUp: (index - 1 + choices.length) % choices.length, Home: 0, End: choices.length - 1 });
      if (event.key in moves) { event.preventDefault(); choices[Number(moves[event.key] ?? 0)]?.focus(); }
      if (event.key === "ArrowRight" && document.activeElement?.getAttribute("aria-haspopup") === "menu") { event.preventDefault(); /** @type {any} */ (document.activeElement).click(); children(palette).at(-1)?.body.querySelector("button:not(:disabled)")?.focus(); }
      if (event.key === "Escape" || event.key === "ArrowLeft") {
        event.preventDefault(); const parentPalette = palette.parent;
        if (parentPalette) { remove(palette); palette.trigger?.focus(); }
        else { closeAttached(); source?.target?.focus({ preventScroll: true }); }
      }
    });
    return palette;
  }

  document.addEventListener("keydown", (/** @type {any} */ event) => {
    if (!active() || event.isComposing || event.key !== "F10" || event.shiftKey) return;
    event.preventDefault();
    source = context();
    const root = palettes.get(`${owner()}:root`);
    if (root) buttons(root)[0]?.focus();
  });

  document.addEventListener("pointerup", (/** @type {any} */ event) => {
    if (gesture?.id !== event.pointerId) return;
    const previous = gesture;
    gesture = null;
    if (previous.kind === "select" && previous.release && event.target !== previous.start && event.target.closest("button") === previous.releaseTarget && !previous.releaseTarget.disabled) {
      previous.release();
      gesture = { suppressClick: true };
      setTimeout(() => { if (gesture?.suppressClick) gesture = null; }, 0);
    }
  });
  document.addEventListener("pointercancel", () => { gesture = null; });
  document.addEventListener("pointerdown", (/** @type {any} */ event) => {
    if (!event.target.closest(".nextstep-menu-palette")) { closeAttached(); source = null; }
  });

  function sync() {
    queued = false;
    const currentOwner = owner();
    if (!active()) {
      if (gesture?.kind === "drag") {
        const header = gesture.palette.node.querySelector("header");
        if (header.hasPointerCapture(gesture.id)) header.releasePointerCapture(gesture.id);
      }
      gesture = null;
      palettes.forEach((/** @type {any} */ palette) => { palette.node.hidden = true; });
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
    palettes.forEach((/** @type {any} */ palette) => {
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
    document.body.style.setProperty("--nextstep-menu-right", `${onScreen ? Math.max(0, Math.round(rootBox.right)) : 0}px`);
    // A class the lazy NeXTSTEP sheet can scope by without a theme selector:
    // present exactly while a NeXTSTEP main menu is on screen.
    document.body.classList.toggle("nextstep-main-menu", onScreen);
    // The Writing Flow panel hangs under the root palette, so it re-places
    // itself once the palettes are where they belong.
    /** @type {any} */ (window.AISystem6NextstepWritingFlow)?.sync();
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
  /**
   * @param {any} [appId]
   * @returns {any}
   */
  function arrangeInFront(appId = frontApplicationId()) {
    const covers = applicationWindowOrder(appId)
      .filter((/** @type {any} */ win) => applicationWindowPresentation(win) === "open")
      // A CSS-owned split pane and reserved-band windows take no frame write.
      .filter((/** @type {any} */ win) => !windowUsesCssLayer(win) && reservedWindowLayerZ(win) === null);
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
    const frames = covers.map((/** @type {any} */ win, /** @type {any} */ index) => {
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
    const inlineFrame = (/** @type {any} */ win) => ["left", "top", "width", "height"].map((/** @type {any} */ prop) => win.style.getPropertyValue(prop));
    const before = covers.map(inlineFrame);
    covers.forEach((/** @type {any} */ win, /** @type {any} */ index) => placeWindowForExplicitLayout(win, {
      left: /** @type {any} */ (frames[index]).left,
      top: /** @type {any} */ (frames[index]).top,
      width: /** @type {any} */ (frames[index]).width,
      height: /** @type {any} */ (frames[index]).height,
      transform: "none",
    }));
    // The front window is the key window, and arrange stacks behind it. The
    // receipt is the one Bring All to Front uses, so a second arrange on an
    // arranged desk says so instead of going quiet.
    window.AISystem6WindowManager.focusWindow(covers[0], false);
    window.AISystem6WorkingSession.scheduleWorkingSessionSave?.();
    const moved = covers.some((/** @type {any} */ win, /** @type {any} */ index) => {
      const frame = before[index];
      return inlineFrame(win).some((/** @type {any} */ value, /** @type {any} */ position) => value !== /** @type {any} */ (frame)[position]);
    });
    if (typeof setStatus === "function") {
      setStatus(moved ? tr("nextstep_arrange_done") : tr("nextstep_arrange_already"));
    }
    return moved;
  }

  // One band, one ascending run of z values: the shape compactWindowLayerStack
  // writes, so "front of the tier" and "back" are real positions, not a one-step
  // raise that leaves the moved window mid-stack.
  /**
   * @param {any} [ordered]
   * @param {any} [layer]
   * @returns {any}
   */
  function restackTier(ordered, layer) {
    const base = layer === "pinned" ? windowPinnedZ : windowLayerCompactBaseZ;
    ordered.forEach((/** @type {any} */ win, /** @type {any} */ index) => setWindowLayerZ(win, base + index));
  }

  // Window chapter: "Command-up arrow moves the backmost panel (if it's in the
  // lowest tier) or standard window to the front of the tier. Command-down arrow
  // moves the frontmost one to the back." A tier is the desk's own stack band
  // (normal or pinned). The tier's new front window takes focus: this desk's
  // front window IS the active application's key window, and leaving the old one
  // key while it sits behind would split the menu bar from the screen.
  /**
   * @param {any} [direction]
   * @returns {any}
   */
  function windowWithinTier(direction) {
    const contextWin = resolveMenuContextWindow();
    if (!contextWin) return false;
    const layer = windowStackLayer(contextWin);
    const members = layer === "pinned" ? pinnedLayerWindows() : normalLayerWindows();
    if (members.length < 2) {
      if (typeof setStatus === "function") setStatus(tr("nextstep_tier_only_one"));
      return false;
    }
    const ordered = members.slice()
      .sort((/** @type {any} */ a, /** @type {any} */ b) => Number(a.style.zIndex || 0) - Number(b.style.zIndex || 0));
    const moving = direction === "front" ? ordered[0] : ordered[ordered.length - 1];
    const rest = ordered.filter((/** @type {any} */ win) => win !== moving);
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
