// @ts-check
// The apps on iPhone and iPad, in Control Panel > General (owner ruling 2026-11-28). There is no
// Get More and no install on iOS: every app whose licence allows it is inside the app, and each
// is only switched on or off here. A GPL app is listed with its switch off and disabled, and says
// "Only on the Mac" with its reason. Lazy: loaded the first time the General tab opens on iOS
// (window.AISystem6LazyLoader.ensureIosAppSwitchesModule).
//
// GET /api/apps/installed (the in-process server, platform/ios/AISystem6Shell/Routes/ios-apps.js)
// answers the list; POST /api/apps/install and /api/apps/remove flip a switch and keep it in the
// writer's storage. Which apps the desk admits is decided once at load (app-admissions.js reads
// this browser's copy of the switches), so a change copies the switches there and restarts the
// desk, as getting an optional app does on the Mac.
(function installIosAppSwitches(root) {
  "use strict";
  if (root.AISystem6IosAppSwitches) return;

  const SWITCHES_KEY = "ais6.appSwitches.v1";
  /** @type {HTMLElement | null} */
  let section = null;
  /** @type {HTMLElement | null} */
  let list = null;
  /** @type {HTMLElement | null} */
  let errorLine = null;
  /** @type {any} */
  let state = null;

  const nameOf = (/** @type {any} */ app) => {
    const name = app && app.name;
    if (name && typeof name === "object") return currentLanguage === "en" ? String(name.en || name.zh || app.id) : String(name.zh || name.en || app.id);
    return String(app && app.id || "");
  };
  const reasonOf = (/** @type {any} */ entry) => (currentLanguage === "en" ? entry.reason : entry.reason_zh || entry.reason);

  /** This browser's copy of which apps are off; app-admissions.js reads it at load. */
  function readCopy() {
    try {
      const stored = JSON.parse(localStorage.getItem(SWITCHES_KEY) || "{}");
      return Array.isArray(stored && stored.off) ? stored.off.filter((/** @type {any} */ id) => typeof id === "string").sort() : [];
    } catch (error) {
      return [];
    }
  }
  /** @param {string[]} off */
  function writeCopy(off) {
    localStorage.setItem(SWITCHES_KEY, JSON.stringify({ off: [...off].sort() }));
  }

  function build() {
    section = document.createElement("section");
    section.className = "control-section";
    section.dataset.controlJob = "app-switches";
    const heading = document.createElement("h3");
    const note = document.createElement("p");
    note.className = "hint control-status";
    list = document.createElement("div");
    list.className = "control-checkbox-grid";
    errorLine = document.createElement("p");
    errorLine.className = "hint";
    errorLine.setAttribute("role", "status");
    errorLine.hidden = true;
    section.append(heading, note, list, errorLine);
    return { heading, note };
  }

  /** @type {any} */
  let labels = null;

  function mount() {
    const panel = document.querySelector("#control-panel-general");
    if (!panel) return false;
    if (!section) labels = build();
    if (section && !section.isConnected) panel.append(section);
    return true;
  }

  /**
   * @param {any} app
   * @param {boolean} on
   * @param {boolean} disabled
   * @param {string} [reason]
   */
  function row(app, on, disabled, reason) {
    const wrap = document.createElement("div");
    wrap.className = "field-row";
    wrap.dataset.appSwitch = app.id;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = `app-switch-${app.id}`;
    input.checked = on;
    input.disabled = disabled;
    const label = document.createElement("label");
    label.htmlFor = input.id;
    label.textContent = nameOf(app);
    wrap.append(input, label);
    if (reason) {
      const why = document.createElement("span");
      why.className = "hint";
      why.dataset.appSwitchReason = app.id;
      why.textContent = tr("ios_app_switch_mac_only", reason);
      wrap.append(why);
    } else {
      input.addEventListener("change", () => { void flip(app.id, input.checked, input); });
    }
    return wrap;
  }

  function paint() {
    if (!section || !list || !state) return;
    labels.heading.textContent = tr("ios_app_switches");
    labels.note.textContent = tr("ios_app_switches_note");
    list.replaceChildren(
      ...state.apps.map((/** @type {any} */ app) => row(app, app.enabled !== false, false)),
      ...state.unavailable.map((/** @type {any} */ entry) => row(entry, false, true, reasonOf(entry))),
    );
  }

  /**
   * @param {string} id
   * @param {boolean} on
   * @param {HTMLInputElement} input
   */
  async function flip(id, on, input) {
    if (!errorLine) return;
    errorLine.hidden = true;
    input.disabled = true;
    try {
      const response = await window.AISystem6ApiOrigin.fetch(on ? "/api/apps/install" : "/api/apps/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ id }),
      });
      const reply = await response.json().catch(() => ({}));
      if (!response.ok || reply.ok !== true) throw new Error(String(reply.error || reply.detail || `HTTP ${response.status}`));
      const off = new Set(readCopy());
      if (on) off.delete(id); else off.add(id);
      writeCopy([...off]);
      api.restart();
    } catch (error) {
      input.checked = !on;
      input.disabled = false;
      errorLine.hidden = false;
      errorLine.textContent = tr("ios_app_switch_failed", error instanceof Error ? error.message : String(error));
    }
  }

  async function refresh() {
    // The installed list is the shared same-origin provider's (service-providers.js), as Get More reads it.
    const response = await /** @type {any} */ (window.AISystem6Capabilities).requestService("apps.installed", {});
    const reply = await response.json().catch(() => ({}));
    if (!response.ok || reply.ok !== true) return;
    state = { apps: Array.isArray(reply.apps) ? reply.apps : [], unavailable: Array.isArray(reply.unavailable) ? reply.unavailable : [] };
    // The writer's storage is the record; this browser's copy follows it. A copy that drifted
    // (cleared website data) is rewritten, and the desk restarts to admit the right apps.
    const off = state.apps.filter((/** @type {any} */ app) => app.enabled === false).map((/** @type {any} */ app) => app.id).sort();
    if (JSON.stringify(off) !== JSON.stringify(readCopy())) {
      writeCopy(off);
      api.restart();
      return;
    }
    paint();
  }

  async function show() {
    if (!mount()) return;
    await refresh();
  }

  new MutationObserver(() => paint()).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

  const api = {
    key: SWITCHES_KEY,
    show,
    refresh,
    // Replaced in tests; the desk restarts so app-admissions.js admits the switched set.
    restart: () => window.location.reload(),
  };
  root.AISystem6IosAppSwitches = api;
  root.AISystem6IosAppSwitchesLoaded = true;
})(window);
