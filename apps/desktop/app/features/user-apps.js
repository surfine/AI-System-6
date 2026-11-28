// User apps, admitted after boot (plan step 6, ruling S6).
//
// This module owns the installed list, the generated admission rows and the
// window records they need. It is lazy on purpose: Applications opens it, and
// Get More rides it before its own module, so the boot bundle carries only the
// two hooks in app-admissions.js and the registry fallback.
//
// The rows are built from GET /api/apps/installed (the server reads each
// manifest), never from a hand-written row. Only the writer's approved
// capabilities and services travel with a row; extracted-apps.js withholds
// the rest before the bridge host sees them.

(function initUserApps() {
  "use strict";
  if (window.AISystem6UserAppsLoaded) return;

  let request = null;

  function recordFor(name, appId) {
    return {
      app: appId,
      builtByModule: true,
      lazy: {
        ensure: () => window.AISystem6EnsureAppHost().then((host) => host.ensure(name)),
        attach: () => {},
      },
    };
  }

  function entriesFor(apps) {
    return apps.map((app) => {
      const rows = {};
      const records = {};
      app.windows.forEach((win, index) => {
        const name = String(win?.window || "");
        if (!name) return;
        const appId = String(win.app || name);
        const first = index === 0;
        rows[name] = {
          app: appId,
          extracted: app.id,
          userApp: {
            id: app.id,
            source: app.source === "catalog" ? "catalog" : "unpublished",
            capabilities: Array.isArray(app.capabilities) ? app.capabilities.map(String) : [],
            services: Array.isArray(app.services) ? app.services.map(String) : [],
          },
          ...(first ? {
            command: `open-user-app:${app.id}`,
            applicationGroup: "extras",
            appLabelText: app.name || { en: app.id, zh: app.id },
            ...(app.source === "unpublished" ? { appDescTextKey: "get_more_unpublished" } : {}),
            appVersion: String(app.version || ""),
            ...(app.icon ? { appIconSrc: `apps/${app.id}/${app.icon}` } : {}),
          } : {}),
        };
        records[name] = recordFor(name, appId);
      });
      return { id: app.id, rows, records };
    });
  }

  function admit(apps) {
    const installed = Array.isArray(apps)
      ? apps.filter((app) => app && !app.builtIn && typeof app.id === "string" && Array.isArray(app.windows))
      : [];
    window.AISystem6Admissions?.admitUserAppEntries?.(entriesFor(installed));
    return installed;
  }

  // ---- The hosted desk (plan ruling S16) ------------------------------------
  //
  // The web desk has no folder to install into. It serves the catalogue's
  // installable apps itself (apps/hosted.json lists them), and "getting" one
  // records only what the visitor approved, in this browser. No app bytes are
  // stored here, and the record names nothing but ids the deployment hosts.
  const HOSTED_KEY = "ais6.hostedApps.v1";

  async function hostedDesk() {
    try {
      const capabilities = await window.AISystem6PublicAccess?.getCapabilities?.();
      if (capabilities && typeof capabilities.public_deployment === "boolean") return capabilities.public_deployment;
    } catch (error) {
      /* no capabilities endpoint: fall through to the profile the shell set */
    }
    return document.documentElement.dataset.deploymentProfile === "public";
  }

  async function hostedCatalog() {
    const response = await fetch("apps/hosted.json", { cache: "no-cache", headers: { Accept: "application/json" } });
    const data = response.ok ? await response.json().catch(() => null) : null;
    if (data?.hostedVersion !== 1 || !Array.isArray(data.apps)) throw new Error("apps/hosted.json is not readable");
    return data.apps.filter((app) => app && typeof app.id === "string" && Array.isArray(app.windows));
  }

  function readApprovals() {
    try {
      const parsed = JSON.parse(localStorage.getItem(HOSTED_KEY) || "{}");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
      return {};
    }
  }

  function writeApprovals(approvals) {
    localStorage.setItem(HOSTED_KEY, JSON.stringify(approvals));
  }

  /** Hosted apps the visitor has approved, each narrowed to what they approved. */
  async function hostedInstalled() {
    const approvals = readApprovals();
    const names = (list) => (Array.isArray(list) ? list.map(String) : []);
    return (await hostedCatalog())
      // An optional app is pinned, not a user app: its rows are the desk's own.
      .filter((app) => approvals[app.id] && !app.optional)
      .map((app) => ({
        ...app,
        capabilities: names(app.capabilities).filter((name) => names(approvals[app.id].capabilities).includes(name)),
        services: names(app.services).filter((name) => names(approvals[app.id].services).includes(name)),
      }));
  }

  function hostedApprove(id, capabilities, services) {
    writeApprovals({
      ...readApprovals(),
      [id]: { capabilities: [...capabilities].map(String), services: [...services].map(String), approvedAt: new Date().toISOString() },
    });
  }

  function hostedForget(id) {
    const approvals = readApprovals();
    delete approvals[id];
    writeApprovals(approvals);
  }

  /** Read the installed user apps once; a remove or install refreshes it. */
  function load() {
    if (request) return request;
    request = hostedDesk()
      .then((hosted) => {
        if (hosted) return hostedInstalled();
        return Promise.resolve(window.AISystem6Capabilities?.requestService?.("apps.installed") || null)
          .then((response) => (response && response.ok ? response.json() : null))
          .then((data) => (Array.isArray(data?.apps) ? data.apps : []));
      })
      .then((apps) => admit(apps))
      .catch(() => admit([]));
    return request;
  }

  function refresh() {
    request = null;
    return load();
  }

  /** The built-in extracted apps, one row per app id, for Get More's Installed list. */
  function extractedBuiltIns() {
    const seen = new Map();
    (window.AISystem6Admissions?.windows?.() || []).forEach((name) => {
      const row = window.AISystem6Admissions?.windowRecord?.(name);
      if (!row?.extracted || row.userApp || !row.applicationGroup || seen.has(row.extracted)) return;
      seen.set(row.extracted, {
        id: row.extracted,
        label: row.appLabel ? tr(row.appLabel) : (row.multiFinderKey ? tr(row.multiFinderKey) : row.multiFinder || row.extracted),
        icon: row.appIcon || "",
        windowName: name,
      });
    });
    return [...seen.values()];
  }

  window.AISystem6UserApps = Object.freeze({
    load,
    refresh,
    extractedBuiltIns,
    hosted: Object.freeze({ enabled: hostedDesk, catalog: hostedCatalog, installed: hostedInstalled, approve: hostedApprove, forget: hostedForget }),
  });
  window.AISystem6UserAppsLoaded = true;
})();
