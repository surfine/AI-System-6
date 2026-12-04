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

import { tr } from "../core/config.ts";
(function initUserApps() {
  "use strict";
  if (window.AISystem6UserAppsLoaded) return;

  type UserAppEntry = import("../core/app-admissions.ts").UserAppEntry;
  type WindowAdmissionRow = import("../core/app-admissions.ts").WindowAdmissionRow;
  type AdmissionWindowRecord = import("../core/app-admissions.ts").AdmissionWindowRecord;

  /** One window of an app, as the server's treeWindows (routes/apps.js) or apps/hosted.json writes it. */
  type UserAppWindow = { window: string; app: string; titleKey?: string; capabilities?: string[]; services?: string[]; };
  /**
   * An app as GET /api/apps/installed or apps/hosted.json lists it. The id and
   * the windows list are checked where the list is read (isListedUserApp); the
   * rest is the server's manifest reader's shape, and is still read defensively.
   */
  type ListedUserApp = {
    id: string;
    windows: UserAppWindow[];
    version?: string;
    source?: string;
    name?: { en: string; zh: string; };
    icon?: string | null;
    capabilities?: unknown;
    services?: unknown;
    builtIn?: boolean;
    optional?: boolean;
  };
  /** What the visitor approved for one hosted app, as localStorage holds it. */
  type HostedApproval = { capabilities?: unknown; services?: unknown; approvedAt?: string; };
  /** A user app's admission row: a registry row plus the user-app identity. */
  type UserAppRow = WindowAdmissionRow & {
    extracted: string;
    userApp: { id: string; source: "catalog" | "unpublished"; capabilities: string[]; services: string[]; };
  };
  /** One built-in extracted app, for Get More's Installed list. */
  type ExtractedBuiltIn = { id: string; label: string; icon: string; windowName: string; };
  type AppHostModule = { ensure: (windowName: string) => unknown };
  type AdmissionsWithUserApps = Window["AISystem6Admissions"] & {
    admitUserAppEntries?: (entries: UserAppEntry[]) => void;
    windows?: () => string[];
  };

  function isListedUserApp(app: unknown): app is ListedUserApp {
    return !!app && typeof app === "object" && typeof (app as { id?: unknown }).id === "string" && Array.isArray((app as { windows?: unknown }).windows);
  }

  let request: Promise<ListedUserApp[]> | null = null;

  function recordFor(name: string, appId: string): AdmissionWindowRecord {
    return {
      app: appId,
      builtByModule: true,
      lazy: {
        ensure: () => window.AISystem6EnsureAppHost?.().then((host) => (host as AppHostModule).ensure(name)),
        attach: () => {},
      },
    };
  }

  function entriesFor(apps: ListedUserApp[]): UserAppEntry[] {
    return apps.map((app) => {
      const rows: Record<string, UserAppRow> = {};
      const records: Record<string, AdmissionWindowRecord> = {};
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

  function admit(apps: unknown): ListedUserApp[] {
    const installed = Array.isArray(apps)
      ? apps.filter((app): app is ListedUserApp => isListedUserApp(app) && !app.builtIn)
      : [];
    (window.AISystem6Admissions as AdmissionsWithUserApps | undefined)?.admitUserAppEntries?.(entriesFor(installed));
    return installed;
  }

  // ---- The hosted desk (plan ruling S16) ------------------------------------
  //
  // The web desk has no folder to install into. It serves the catalogue's
  // installable apps itself (apps/hosted.json lists them), and "getting" one
  // records only what the visitor approved, in this browser. No app bytes are
  // stored here, and the record names nothing but ids the deployment hosts.
  const HOSTED_KEY = "ais6.hostedApps.v1";

  async function hostedDesk(): Promise<boolean> {
    try {
      const capabilities = await window.AISystem6PublicAccess?.getCapabilities?.();
      if (capabilities && typeof capabilities.public_deployment === "boolean") return capabilities.public_deployment;
    } catch (error) {
      /* no capabilities endpoint: fall through to the profile the shell set */
    }
    return document.documentElement.dataset.deploymentProfile === "public";
  }

  async function hostedCatalog(): Promise<ListedUserApp[]> {
    const response = await fetch("apps/hosted.json", { cache: "no-cache", headers: { Accept: "application/json" } });
    const data: unknown = response.ok ? await response.json().catch(() => null) : null;
    const catalog = data && typeof data === "object" ? (data as { hostedVersion?: unknown; apps?: unknown }) : null;
    if (catalog?.hostedVersion !== 1 || !Array.isArray(catalog.apps)) throw new Error("apps/hosted.json is not readable");
    return catalog.apps.filter(isListedUserApp);
  }

  function readApprovals(): Record<string, HostedApproval> {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(HOSTED_KEY) || "{}");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, HostedApproval>) : {};
    } catch (error) {
      return {};
    }
  }

  function writeApprovals(approvals: Record<string, HostedApproval>): void {
    localStorage.setItem(HOSTED_KEY, JSON.stringify(approvals));
  }

  /** Hosted apps the visitor has approved, each narrowed to what they approved. */
  async function hostedInstalled(): Promise<ListedUserApp[]> {
    const approvals = readApprovals();
    const names = (list: unknown): string[] => (Array.isArray(list) ? list.map(String) : []);
    return (await hostedCatalog())
      // An optional app is pinned, not a user app: its rows are the desk's own.
      .filter((app) => approvals[app.id] && !app.optional)
      .map((app) => ({
        ...app,
        capabilities: names(app.capabilities).filter((name) => names(approvals[app.id]?.capabilities).includes(name)),
        services: names(app.services).filter((name) => names(approvals[app.id]?.services).includes(name)),
      }));
  }

  function hostedApprove(id: string, capabilities: Iterable<string>, services: Iterable<string>): void {
    writeApprovals({
      ...readApprovals(),
      [id]: { capabilities: [...capabilities].map(String), services: [...services].map(String), approvedAt: new Date().toISOString() },
    });
  }

  function hostedForget(id: string): void {
    const approvals = readApprovals();
    delete approvals[id];
    writeApprovals(approvals);
  }

  /** Read the installed user apps once; a remove or install refreshes it. */
  function load(): Promise<ListedUserApp[]> {
    if (request) return request;
    request = hostedDesk()
      .then((hosted): Promise<unknown> => {
        if (hosted) return hostedInstalled();
        return Promise.resolve(window.AISystem6Capabilities?.requestService?.<Response>("apps.installed") || null)
          .then((response): Promise<unknown> | null => (response && response.ok ? response.json() : null))
          .then((data: unknown): unknown[] => {
            const apps = data && typeof data === "object" ? (data as { apps?: unknown }).apps : undefined;
            return Array.isArray(apps) ? apps : [];
          });
      })
      .then((apps) => admit(apps))
      .catch(() => admit([]));
    return request;
  }

  function refresh(): Promise<ListedUserApp[]> {
    request = null;
    return load();
  }

  /** The built-in extracted apps, one row per app id, for Get More's Installed list. */
  function extractedBuiltIns(): ExtractedBuiltIn[] {
    const seen = new Map();
    ((window.AISystem6Admissions as AdmissionsWithUserApps | undefined)?.windows?.() || []).forEach((name: string) => {
      const row = window.AISystem6Admissions?.windowRecord?.(name);
      if (!row?.extracted || row.userApp || !row.applicationGroup || seen.has(row.extracted)) return;
      seen.set(row.extracted, {
        id: row.extracted,
        label: row.appLabel ? tr(row.appLabel as string) : (row.multiFinderKey ? tr(row.multiFinderKey as string) : row.multiFinder || row.extracted),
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
