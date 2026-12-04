// Get More — Applications' installed/available view (plan step 6, rulings
// S3/S5/S6/S11–S15).
//
// One view inside the Applications window, never a window of its own. It lists
// what the desk already has (built-ins, then the writer's own apps), what the
// catalogue offers, and the way in for an unpublished app: a Choose button for
// a zip or a folder. Installing is two acts — the desk stages and checks the
// tree, then the writer approves the capabilities and services it asks for.
// Nothing reaches the desk between them.
//
// Lazy: config.js's window.AISystem6LazyLoader.ensureGetMoreModule loads this file and styles.get-more.css
// the first time the folder is opened, so the boot pays only the folder row.
//
// Contract: tests/features/get-more.test.mjs

import { currentLanguage } from "../../app.ts";
import { escapeHtml, html } from "../core/strings.ts";
import { renderSystemIcon } from "../core/system-icons.ts";

/** A name or summary as a manifest writes it: one string, or one per language. */
type LocalizedText = string | { en?: string; zh?: string };

/** What every app entry this view reads may carry (installed list, catalogue, staged reply). */
interface GetMoreAppFields {
  id?: string;
  name?: LocalizedText;
  version?: string;
  builtIn?: boolean;
  source?: string;
  icon?: string;
  licence?: string;
  summary?: LocalizedText;
  capabilities?: string[];
  services?: string[];
  windows?: { window: string }[];
}

/** An app the desk lists: installed, built in, or offered by the catalogue. */
interface GetMoreApp extends GetMoreAppFields {
  id: string;
}

/** One check section a staged tree reports. */
interface StagingCheck {
  name: string;
  problems?: string[];
}

/** A pinned optional app (ruling S17): approved here, fetched by the reload. */
interface OptionalStagedApp extends GetMoreAppFields {
  id: string;
  optionalApp: true;
  checks: StagingCheck[];
}

/** A staged, pending or hosted app waiting for the writer's approval. */
interface ReviewStagedApp extends GetMoreAppFields {
  optionalApp?: false;
  hosted?: boolean;
  stagingId?: string;
  checks?: StagingCheck[];
}

/** What the approval sheet is opened with. */
type StagedApp = OptionalStagedApp | ReviewStagedApp;

/** A desk reply (/api/apps/*); /api/apps/install's carries the staged app. */
interface GetMoreReply extends ReviewStagedApp {
  ok?: boolean;
  detail?: string;
  error?: string;
  code?: string;
  apps?: unknown;
  pending?: unknown;
  catalogVersion?: number;
}

/** The request fields fetchJson/postJson pass. */
interface GetMoreRequest {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

/** An Error carrying the desk's refusal code. */
interface GetMoreError extends Error {
  code?: string;
}

interface InstalledApps {
  apps: GetMoreApp[];
  pending: ReviewStagedApp[];
}

interface CatalogApps {
  catalogVersion?: number;
  apps: GetMoreApp[];
  ok: boolean;
}

interface GetMoreState {
  installed: InstalledApps | null;
  catalog: CatalogApps | null;
  catalogError?: boolean;
  publicProfile: boolean;
  loading: boolean;
  busy: boolean;
  notice: string;
  error: string;
  loaded: boolean;
}

interface HostedDeskApi {
  enabled: () => Promise<boolean>;
  catalog: () => Promise<GetMoreApp[]>;
  installed: () => Promise<GetMoreApp[]>;
  approve: (id: string | undefined, capabilities: string[], services: string[]) => void;
  forget: (id: string) => void;
}

interface ExtractedBuiltInApp {
  id: string;
  label: string;
  icon: string;
  windowName: string;
}

interface UserAppsApi {
  load?: () => Promise<void>;
  refresh?: () => Promise<void>;
  extractedBuiltIns?: () => ExtractedBuiltInApp[];
  hosted?: HostedDeskApi;
}

(function initGetMore() {
  "use strict";
  // TODO(apps/desktop/types/desk-globals.d.ts): declare AISystem6GetMoreLoaded?: boolean on Window.
  const getMoreWindow = window as Window & { AISystem6GetMoreLoaded?: boolean };
  if (getMoreWindow.AISystem6GetMoreLoaded) return;

  const state: GetMoreState = {
    installed: null,
    catalog: null,
    publicProfile: typeof document !== "undefined" && document.documentElement.dataset.deploymentProfile === "public",
    loading: false,
    busy: false,
    notice: "",
    error: "",
    loaded: false,
  };
  let reloading: Promise<InstalledApps | void> | null = null;
  let grid: HTMLElement | null = null;
  let win: HTMLElement | null = null;
  let sheet: HTMLDialogElement | null = null;
  let sheetConfirm: (() => Promise<void>) | null = null;
  let wired = false;

  type GetMoreTranslationHost={ t?: (key: string,...args: unknown[]) => string; };
  const translationHost = globalThis as GetMoreTranslationHost;
  const tr = (key: string, ...args: unknown[]): string => (typeof translationHost.t === "function" ? translationHost.t(key, ...args) : (window.AISystem6I18n?.t?.(key, ...args) ?? key));
  const localize = (value: LocalizedText | undefined): string => {
    if (value && typeof value === "object") {
      return currentLanguage === "en" ? String(value.en || value.zh || "") : String(value.zh || value.en || "");
    }
    return String(value || "");
  };
  const displayName = (entry: GetMoreAppFields | null | undefined): string => localize(entry?.name) || String(entry?.id || "");

  function isPublicProfile(): boolean {
    return state.publicProfile || document.documentElement.dataset.deploymentProfile === "public";
  }

  // The hosted desk's side of every act below lives in user-apps.js: the list
  // of apps this deployment serves and the visitor's approvals (ruling S16).
  // TODO(apps/desktop/types/desk-globals.d.ts:1791): AISystem6UserApps is typed as Record<string, (...args: unknown[]) => unknown> instead of UserAppsApi.
  const userAppsApi = (): UserAppsApi | undefined =>
    (window as { AISystem6UserApps?: unknown }).AISystem6UserApps as UserAppsApi | undefined;
  const hosted = () => userAppsApi()?.hosted;
  // The public-profile paths below run once publicProfile() has read the
  // hosted desk, so it is there; without it the call fails with a TypeError,
  // as the bare property read did.
  const hostedDesk = () => {
    const desk = hosted();
    if (!desk) throw new TypeError("AISystem6UserApps.hosted is not loaded");
    return desk;
  };

  // Optional pinned apps (ruling S17: the GPL games). Pinned and reviewed like
  // a built-in, but not on the desk until the person gets them here; the
  // table that admits them reads this browser's record at load
  // (app-admissions.js), so getting or removing one reloads the desk.
  const optionalApps = () => window.AISystem6OptionalApps || { key: "", ids: [], got: [], withheld: [] };
  const isOptional = (id: string | undefined): boolean => id !== undefined && optionalApps().ids.includes(id);
  const bundleLeftOut = (id: string): boolean => (window.AISystem6NativeShell?.excludedApps || []).includes(id);

  function writeOptional(id: string, got: boolean): void {
    const key = optionalApps().key;
    let stored: Record<string, unknown> = {};
    try { stored = JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch (error) { stored = {}; }
    if (got) stored[id] = { gotAt: new Date().toISOString() };
    else delete stored[id];
    localStorage.setItem(key, JSON.stringify(stored));
  }

  async function publicProfile(): Promise<boolean> {
    return Boolean(await hosted()?.enabled?.());
  }

  async function fetchJson(url: string, options: GetMoreRequest = {}): Promise<{ response: Response; reply: GetMoreReply }> {
    const response = await window.AISystem6ApiOrigin.fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json", ...(options.headers || {}) },
      ...options,
    });
    const reply: GetMoreReply = await response.json().catch(() => ({}));
    return { response, reply };
  }

  function failure(reply: GetMoreReply, response: Response, fallback: string): GetMoreError {
    const detail = String(reply?.detail || reply?.error || fallback || `HTTP ${response.status}`);
    const error: GetMoreError = new Error(detail);
    error.code = String(reply?.code || "");
    return error;
  }

  async function loadInstalled(): Promise<InstalledApps> {
    if (state.publicProfile) return { apps: await hostedDesk().installed().catch(() => []), pending: [] };
    const { response, reply } = await fetchJson("/api/apps/installed");
    if (!response.ok || reply?.ok !== true) return { apps: [], pending: [] };
    return { apps: Array.isArray(reply.apps) ? reply.apps : [], pending: Array.isArray(reply.pending) ? reply.pending : [] };
  }

  async function loadCatalog(): Promise<CatalogApps> {
    if (state.publicProfile) {
      try {
        return { catalogVersion: 1, apps: await hostedDesk().catalog(), ok: true };
      } catch (error) {
        return { catalogVersion: 1, apps: [], ok: false };
      }
    }
    const { response, reply } = await fetchJson("/api/apps/catalog");
    if (!response.ok || reply?.ok !== true || !Array.isArray(reply.apps)) return { catalogVersion: 1, apps: [], ok: false };
    return { catalogVersion: reply.catalogVersion, apps: reply.apps, ok: true };
  }

  async function reload(): Promise<InstalledApps> {
    state.publicProfile = await publicProfile();
    const [installed, catalog] = await Promise.all([loadInstalled(), loadCatalog()]);
    state.installed = installed;
    state.catalog = catalog;
    state.catalogError = !catalog?.apps?.length && !catalog?.ok;
    state.loaded = true;
    // The Applications list (After Hours) draws from the same admission table:
    // an install or remove must reach the folder rows too.
    await userAppsApi()?.refresh?.().catch?.(() => null);
    return installed;
  }

  function deskLabel(app: GetMoreApp): string {
    const builtIn = userAppsApi()?.extractedBuiltIns?.().find((entry) => entry.id === app.id);
    return builtIn?.label || displayName(app);
  }

  function iconFor(app: GetMoreApp): string {
    if (app.builtIn) {
      const builtIn = userAppsApi()?.extractedBuiltIns?.().find((entry) => entry.id === app.id);
      return builtIn?.icon || "applications";
    }
    return "userApp";
  }

  function iconMarkup(app: GetMoreApp): string {
    if (!app.builtIn && app.icon) {
      return `<img class="get-more-app-icon" src="${escapeHtml(`apps/${app.id}/${app.icon}`)}" alt="">`;
    }
    if (typeof renderSystemIcon !== "function") return "";
    return renderSystemIcon(iconFor(app), { size: "mini" });
  }

  function statusLine(): string {
    if (state.error) return `<p class="get-more-status is-error" role="alert">${escapeHtml(state.error)}</p>`;
    if (state.notice) return `<p class="get-more-status" role="status">${escapeHtml(state.notice)}</p>`;
    return `<p class="get-more-status" role="status" aria-live="polite"></p>`;
  }

  function mark(text: string): string {
    return `<span class="get-more-mark">${escapeHtml(text)}</span>`;
  }

  function installedRow(app: GetMoreApp): string {
    const name = deskLabel(app);
    const version = app.version ? `v${app.version}` : "";
    const marks = [
      app.builtIn ? mark(tr("get_more_built_in")) : "",
      app.source === "unpublished" ? mark(tr("get_more_unpublished")) : "",
    ].join("");
    return html`
      <article class="get-more-row" data-get-more-app="${html.raw(escapeHtml(app.id))}">
        <span class="get-more-icon">${html.raw(iconMarkup(app))}</span>
        <span class="get-more-text">
          <span class="get-more-name">${name}${html.raw(marks)}</span>
          <span class="get-more-meta">${html.raw(escapeHtml(version))}${version ? " · " : ""}${html.raw(escapeHtml(app.id))}</span>
        </span>
        <span class="get-more-actions">
          ${app.builtIn && !isOptional(app.id) ? "" : html.raw(html`<button class="btn" type="button" data-get-more-action="remove" data-get-more-id="${app.id}">${tr("get_more_remove")}</button>`)}
        </span>
      </article>
    `;
  }

  function pendingRow(pending: ReviewStagedApp): string {
    return html`
      <article class="get-more-row is-pending">
        <span class="get-more-icon">${typeof renderSystemIcon === "function" ? html.raw(renderSystemIcon("userApp", { size: "mini" })) : ""}</span>
        <span class="get-more-text">
          <span class="get-more-name">${displayName(pending)}${html.raw(mark(tr("get_more_waiting")))}</span>
          <span class="get-more-meta">${html.raw(escapeHtml(pending.version ? `v${pending.version}` : ""))}${pending.version ? " · " : ""}${html.raw(escapeHtml(pending.id || ""))}</span>
        </span>
        <span class="get-more-actions">
          <button class="btn default" type="button" data-get-more-action="review" data-get-more-staging="${pending.stagingId}">${tr("get_more_review")}</button>
        </span>
      </article>
    `;
  }

  function availableRow(app: GetMoreApp): string {
    const capabilities = Array.isArray(app.capabilities) ? app.capabilities : [];
    return html`
      <article class="get-more-row" data-get-more-catalog="${html.raw(escapeHtml(app.id))}">
        <span class="get-more-icon">${typeof renderSystemIcon === "function" ? html.raw(renderSystemIcon(iconFor(app), { size: "mini" })) : ""}</span>
        <span class="get-more-text">
          <span class="get-more-name">${displayName(app)}${html.raw(mark(`v${app.version || "?"} · ${app.licence || ""}`))}</span>
          <span class="get-more-summary">${localize(app.summary)}</span>
          <span class="get-more-meta">${html.raw(escapeHtml(capabilities.join(", ")))}</span>
        </span>
        <span class="get-more-actions">
          <button class="btn default" type="button" data-get-more-action="install" data-get-more-catalog-id="${app.id}">${tr("get_more_install")}</button>
        </span>
      </article>
    `;
  }

  function section(title: string, rows: string[], empty: string, className: string): string {
    return html`
      <section class="get-more-section ${className || ""}" aria-label="${title}">
        <h3 class="get-more-heading">${title}</h3>
        ${rows.length ? html.raw(rows) : html.raw(html`<p class="get-more-empty">${empty}</p>`)}
      </section>
    `;
  }

  function paint(): void {
    if (!grid) return;
    const installed = state.installed || { apps: [], pending: [] };
    // An optional app that has not been got is not installed, whatever the
    // lock says; one the bundle leaves out is not offered either.
    const withheld = optionalApps().withheld;
    const serverBuiltIns = installed.apps.filter((app) => app.builtIn && !withheld.includes(app.id));
    // The web desk cannot read /api/apps/installed (it lists the writer's own
    // apps); the built-ins are still its own admission table.
    const builtIns: GetMoreApp[] = serverBuiltIns.length
      ? serverBuiltIns
      : (userAppsApi()?.extractedBuiltIns?.() || []).map((entry) => ({
        id: entry.id,
        builtIn: true,
        source: "builtin",
        name: { en: entry.label, zh: entry.label },
        version: "",
      }));
    const userApps = installed.apps.filter((app) => !app.builtIn);
    const pending = installed.pending || [];
    const present = new Set([...builtIns.map((app) => app.id), ...userApps.map((app) => app.id)]);
    const available = (state.catalog?.apps || []).filter((app) => !present.has(app.id) && !bundleLeftOut(app.id));
    const availableEmpty = state.catalogError ? tr("get_more_catalog_unavailable") : tr("get_more_empty_available");
    const count = win?.querySelector(".details-bar > span:first-child");
    if (count) count.textContent = tr("items_count", installed.apps.length + pending.length + available.length);

    const choose = isPublicProfile()
      ? `<p class="get-more-note get-more-from-mac">${escapeHtml(tr("get_more_from_mac"))}</p>`
      : html`
        <section class="get-more-section get-more-choose" aria-label="${tr("get_more_choose")}">
          <h3 class="get-more-heading">${tr("get_more_choose")}</h3>
          <p class="get-more-hint">${tr("get_more_choose_hint")}</p>
          <div class="get-more-pickers">
            <div class="file-picker">
              <input id="get-more-zip" class="file-picker-input" type="file" accept=".zip,application/zip" data-get-more-bundle="zip" aria-describedby="get-more-choose-hint">
              <label class="btn file-picker-button" for="get-more-zip">${tr("get_more_choose")}</label>
            </div>
            <div class="file-picker">
              <input id="get-more-folder" class="file-picker-input" type="file" webkitdirectory multiple data-get-more-bundle="folder" aria-describedby="get-more-choose-hint">
              <label class="btn file-picker-button" for="get-more-folder">${tr("get_more_choose_folder")}</label>
            </div>
            <span class="get-more-hint" id="get-more-choose-hint">${tr("get_more_choose_hint")}</span>
          </div>
        </section>
      `;

    grid.innerHTML = html`
      <div class="get-more">
        ${html.raw(statusLine())}
        ${html.raw(section(tr("get_more_installed"), [
          ...builtIns.map(installedRow),
          ...userApps.map(installedRow),
          ...pending.map(pendingRow),
        ], tr("get_more_empty_installed"), "get-more-installed"))}
        ${html.raw(section(tr("get_more_available"), available.map(availableRow), state.loading ? tr("get_more_loading") : availableEmpty, "get-more-available"))}
        ${html.raw(choose)}
        ${state.loading ? html.raw(html`<p class="get-more-hint" role="status">${tr("get_more_loading")}</p>`) : ""}
      </div>
    `;
  }

  function setStatus(text: string, isError = false): void {
    state.notice = isError ? "" : String(text || "");
    state.error = isError ? String(text || "") : "";
    paint();
  }

  function errorText(error: unknown): string {
    const fields: { code?: unknown; message?: unknown } = typeof error === "object" && error !== null ? error : {};
    return tr("get_more_error", `${fields.code ? `${fields.code}: ` : ""}${fields.message || error}`);
  }

  async function postJson(url: string, body: unknown): Promise<GetMoreReply> {
    const { response, reply } = await fetchJson(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok || reply?.ok !== true) throw failure(reply, response, "The desk refused.");
    return reply;
  }

  // ---- The approval sheet -------------------------------------------------

  function ensureSheet(): HTMLDialogElement {
    if (sheet && sheet.isConnected) return sheet;
    sheet = document.createElement("dialog");
    sheet.className = "finder-operation-modal get-more-sheet";
    sheet.setAttribute("aria-labelledby", "get-more-sheet-title");
    document.body.appendChild(sheet);
    sheet.addEventListener("click", (event) => {
      if (event.target === sheet) closeSheet();
    });
    return sheet;
  }

  function closeSheet(): void {
    sheetConfirm = null;
    if (!sheet) return;
    if (typeof sheet.close === "function" && sheet.open) sheet.close();
    else sheet.removeAttribute("open");
  }

  function capabilityLabel(name: string): string {
    const label = tr(`get_more_cap_${name}`);
    return label === `get_more_cap_${name}` ? name : label;
  }

  function consentRow(list: string[], value: string, label: string, fixed = false): string {
    return html`
      <label class="get-more-consent">
        <input type="checkbox" checked ${html.raw(fixed ? "disabled" : "")} value="${value}">
        <span class="get-more-consent-text"><span>${label}</span><code>${value}</code></span>
      </label>
    `;
  }

  // `thenOpen` is the link's way in (/go/<id>): one sheet, and approving it
  // opens the app. Everywhere else approving only installs.
  function openApproval(staged: StagedApp, { thenOpen = false }: { thenOpen?: boolean } = {}): void {
    const name = displayName(staged);
    const capabilities = Array.isArray(staged.capabilities) ? staged.capabilities : [];
    const services = Array.isArray(staged.services) ? staged.services : [];
    const checks = Array.isArray(staged.checks) ? staged.checks : [];
    const problems = checks.flatMap((section) => (section.problems || []).map((problem) => `${section.name}: ${problem}`));
    const sheet = ensureSheet();
    sheet.innerHTML = html`
      <h2 id="get-more-sheet-title" class="get-more-sheet-title">${tr("get_more_approve_title", name)}</h2>
      <div class="get-more-sheet-body">
        <p>${tr("get_more_approve_body")}</p>
        <p class="get-more-sheet-note">${staged.optionalApp ? tr("get_more_optional_note", staged.licence || "GPL") : staged.hosted ? tr("get_more_hosted_note") : staged.source === "unpublished" ? tr("get_more_unpublished") : tr("get_more_staged", name)}</p>
        <fieldset class="get-more-consent-set" data-get-more-caps>
          <legend>${tr("get_more_capabilities")}</legend>
          ${capabilities.length
            ? html.raw(capabilities.map((capability) => consentRow(capabilities, capability, capabilityLabel(capability), Boolean(staged.optionalApp))))
            : html.raw(html`<p class="get-more-empty">${tr("get_more_cap_state")}</p>`)}
        </fieldset>
        <fieldset class="get-more-consent-set" data-get-more-services>
          <legend>${tr("get_more_services")}</legend>
          ${services.length
            ? html.raw(services.map((service) => consentRow(services, service, service)))
            : html.raw(html`<p class="get-more-empty">${tr("get_more_no_services")}</p>`)}
          ${services.length ? html.raw(html`<p class="get-more-hint">${tr("get_more_service_note")}</p>`) : ""}
        </fieldset>
        <p class="get-more-hint">${problems.length ? tr("get_more_checks_failed") : tr("get_more_checks_ok")}</p>
        ${problems.length ? html.raw(html`<ul class="get-more-problems">${html.raw(problems.map((problem) => html`<li>${problem}</li>`))}</ul>`) : ""}
        <p class="get-more-sheet-error is-error" role="alert" hidden></p>
      </div>
      <div class="button-row get-more-sheet-actions">
        <button class="btn" type="button" data-get-more-cancel>${tr("get_more_cancel")}</button>
        <button class="btn default" type="button" data-get-more-confirm>${tr(thenOpen ? "get_more_get_and_open" : "get_more_approve")}</button>
      </div>
    `;
    const confirmButton = sheet.querySelector<HTMLButtonElement>("[data-get-more-confirm]");
    const errorLine = sheet.querySelector<HTMLElement>(".get-more-sheet-error");
    const cancelButton = sheet.querySelector<HTMLButtonElement>("[data-get-more-cancel]");
    // The template above always renders these three.
    if (!confirmButton || !errorLine || !cancelButton) return;
    const servicesSet = sheet.querySelector("[data-get-more-services]");
    const servicesCapability = sheet.querySelector<HTMLInputElement>('[data-get-more-caps] input[value="services"]');
    const syncServices = () => {
      if (!servicesSet) return;
      const enabled = !servicesCapability || servicesCapability.checked;
      servicesSet.querySelectorAll<HTMLInputElement>("input").forEach((input) => { input.disabled = !enabled; });
    };
    if (servicesCapability) servicesCapability.addEventListener("change", syncServices);
    syncServices();
    cancelButton.addEventListener("click", closeSheet);
    sheetConfirm = async () => {
      const approvedCapabilities = [...sheet.querySelectorAll<HTMLInputElement>("[data-get-more-caps] input:checked")].map((input) => input.value);
      const approvedServices = [...sheet.querySelectorAll<HTMLInputElement>("[data-get-more-services] input:checked")].map((input) => input.value);
      if (capabilities.length && !approvedCapabilities.length) {
        errorLine.hidden = false;
        errorLine.textContent = tr("get_more_selected_none");
        return;
      }
      confirmButton.disabled = true;
      errorLine.hidden = true;
      try {
        if (staged.optionalApp) {
          // The local desk fetches the tree when its bundle leaves it out
          // (checked against the lock); the web desk already serves it.
          if (!isPublicProfile()) await postJson("/api/apps/optional", { id: staged.id });
          writeOptional(staged.id, true);
          errorLine.hidden = false;
          errorLine.classList.remove("is-error");
          errorLine.textContent = tr("get_more_getting", name);
          window.location.assign(`${window.location.pathname}?launch=${encodeURIComponent(staged.id)}`);
          return;
        }
        if (staged.hosted) hostedDesk().approve(staged.id, approvedCapabilities, approvedServices);
        else {
          await postJson("/api/apps/install/confirm", {
            stagingId: staged.stagingId,
            capabilities: approvedCapabilities,
            services: approvedServices,
          });
        }
        closeSheet();
        state.notice = tr("get_more_installed_done", name);
        state.error = "";
        await reload();
        paint();
        if (thenOpen && typeof window.AISystem6Actions?.handleAction === "function") await window.AISystem6Actions.handleAction(`open-user-app:${staged.id}`);
      } catch (error) {
        errorLine.hidden = false;
        errorLine.textContent = errorText(error);
      } finally {
        confirmButton.disabled = false;
      }
    };
    confirmButton.addEventListener("click", () => sheetConfirm?.());
    if (typeof sheet.showModal === "function" && !sheet.open) sheet.showModal();
    else sheet.setAttribute("open", "");
  }

  function openRemove(app: GetMoreApp): void {
    const name = deskLabel(app);
    const sheet = ensureSheet();
    sheet.innerHTML = html`
      <h2 id="get-more-sheet-title" class="get-more-sheet-title">${tr("get_more_remove_title", name)}</h2>
      <div class="get-more-sheet-body">
        <p>${tr("get_more_remove_body")}</p>
        <p class="get-more-sheet-error is-error" role="alert" hidden></p>
      </div>
      <div class="button-row get-more-sheet-actions">
        <button class="btn" type="button" data-get-more-cancel>${tr("get_more_cancel")}</button>
        <button class="btn default" type="button" data-get-more-confirm>${tr("get_more_remove_yes")}</button>
      </div>
    `;
    const confirmButton = sheet.querySelector<HTMLButtonElement>("[data-get-more-confirm]");
    const errorLine = sheet.querySelector<HTMLElement>(".get-more-sheet-error");
    const cancelButton = sheet.querySelector<HTMLButtonElement>("[data-get-more-cancel]");
    // The template above always renders these three.
    if (!confirmButton || !errorLine || !cancelButton) return;
    cancelButton.addEventListener("click", closeSheet);
    sheetConfirm = async () => {
      confirmButton.disabled = true;
      try {
        if (isOptional(app.id)) {
          if (!isPublicProfile()) await postJson("/api/apps/optional", { id: app.id, remove: true });
          writeOptional(app.id, false);
          window.location.assign(window.location.pathname);
          return;
        }
        if (isPublicProfile()) hostedDesk().forget(app.id);
        else await postJson("/api/apps/remove", { id: app.id });
        // A removed app has no window on the desk: quit its frame so a
        // suspended session cannot come back with an older approval set.
        for (const win of app.windows || []) {
          // TODO(apps/desktop/types/desk-globals.d.ts:494): AISystem6AppFrames is missing quit?: (windowName: string) => Promise<void>.
          const quitFrame = window.AISystem6AppFrames?.quit;
          if (typeof quitFrame === "function") await (quitFrame as (windowName: string) => Promise<void>)(win.window);
          if (typeof window.AISystem6WindowManager?.closeWindow === "function") window.AISystem6WindowManager.closeWindow(win.window);
        }
        closeSheet();
        state.notice = tr("get_more_removed_done", name);
        state.error = "";
        await reload();
        paint();
      } catch (error) {
        errorLine.hidden = false;
        errorLine.textContent = errorText(error);
      } finally {
        confirmButton.disabled = false;
      }
    };
    confirmButton.addEventListener("click", () => sheetConfirm?.());
    if (typeof sheet.showModal === "function" && !sheet.open) sheet.showModal();
    else sheet.setAttribute("open", "");
  }

  // ---- Staging from Choose -------------------------------------------------

  function toBase64(bytes: Uint8Array): string {
    const chunk = 0x8000;
    let binary = "";
    for (let index = 0; index < bytes.length; index += chunk) {
      binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
    }
    return btoa(binary);
  }

  async function fileEntry(file: File): Promise<{ path: string; data: string }> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return { path: file.webkitRelativePath || file.name, data: toBase64(bytes) };
  }

  async function onChoose(event: Event): Promise<void> {
    const input = event.target && typeof event.target === "object" && "closest" in event.target ? (event.target as Element).closest<HTMLInputElement>("input[data-get-more-bundle]") : null;
    if (!input) return;
    const files = [...(input.files || [])];
    const firstFile = files[0];
    if (!firstFile) return;
    state.error = "";
    state.busy = true;
    state.notice = tr("get_more_installing");
    paint();
    try {
      let bundle;
      if (input.dataset.getMoreBundle === "zip") {
        const bytes = new Uint8Array(await firstFile.arrayBuffer());
        bundle = { kind: "zip", name: firstFile.name, data: toBase64(bytes) };
      } else {
        const entries: { path: string; data: string }[] = [];
        for (const file of files) {
          const entry = await fileEntry(file);
          // A folder picker reports "chosen-folder/dist/index.html": the
          // folder itself is not part of the app's tree.
          const parts = entry.path.split("/");
          entries.push({ ...entry, path: parts.length > 1 ? parts.slice(1).join("/") : parts[0] ?? "" });
        }
        bundle = { kind: "folder", files: entries };
      }
      const staged = await postJson("/api/apps/install", { bundle });
      state.notice = "";
      state.busy = false;
      paint();
      openApproval(staged);
    } catch (error) {
      state.busy = false;
      setStatus(errorText(error), true);
    } finally {
      input.value = "";
    }
  }

  async function installCatalog(id: string | undefined, { thenOpen = false }: { thenOpen?: boolean } = {}): Promise<void> {
    if (state.busy) return;
    const entry = (state.catalog?.apps || []).find((app) => app.id === id);
    if (id !== undefined && isOptional(id)) {
      const known = entry || (state.installed?.apps || []).find((app) => app.id === id) || { id };
      return openApproval({ ...known, id, optionalApp: true, checks: [] }, { thenOpen: true });
    }
    state.busy = true;
    state.notice = thenOpen ? tr("get_more_getting", displayName(entry) || id) : tr("get_more_installing");
    state.error = "";
    paint();
    try {
      // The hosted desk already serves the app, checked when the deployment
      // was built: there is nothing to stage, only the approval to ask for.
      const staged = isPublicProfile()
        ? { ...entry, hosted: true, checks: [] }
        : await postJson("/api/apps/install", { catalogId: id });
      state.notice = "";
      state.busy = false;
      paint();
      openApproval(staged || entry, { thenOpen });
    } catch (error) {
      state.busy = false;
      setStatus(errorText(error), true);
    }
  }

  // /go/<id> for an app that is not built in. Already here: open it, with no
  // stop on the way. Not here yet: show Get More getting it, ask once, open.
  async function openFromLink(id: string): Promise<unknown> {
    const act = (action: string): unknown => (typeof window.AISystem6Actions?.handleAction === "function" ? window.AISystem6Actions.handleAction(action) : null);
    await userAppsApi()?.load?.();
    if (window.AISystem6Admissions?.windowForUserApp?.(id)) return act(`open-user-app:${id}`);
    state.notice = tr("get_more_getting", id);
    state.error = "";
    if (typeof window.AISystem6WindowManager.openWindow === "function") window.AISystem6WindowManager.openWindow("applications");
    await act("open-applications-folder-path:getMore");
    await (reloading || reload().then(paint)).catch(() => null);
    if (window.AISystem6Admissions?.windowForUserApp?.(id)) return act(`open-user-app:${id}`);
    const pending = (state.installed?.pending || []).find((entry) => entry.id === id);
    if (pending) {
      state.notice = "";
      paint();
      return openApproval(pending, { thenOpen: true });
    }
    if (!isOptional(id) && !(state.catalog?.apps || []).some((app) => app.id === id && app.builtIn !== true)) {
      return setStatus(tr("get_more_link_missing", id), true);
    }
    return installCatalog(id, { thenOpen: true });
  }

  function reviewPending(stagingId: string | undefined): void {
    const pending = (state.installed?.pending || []).find((entry) => entry.stagingId === stagingId);
    if (pending) openApproval(pending);
  }

  function onGridClick(event: Event): void {
    const button = event.target && typeof event.target === "object" && "closest" in event.target ? (event.target as Element).closest<HTMLElement>("[data-get-more-action]") : null;
    if (!button) return;
    const action = button.dataset.getMoreAction;
    if (action === "install") return void installCatalog(button.dataset.getMoreCatalogId);
    if (action === "review") return reviewPending(button.dataset.getMoreStaging);
    if (action === "remove") {
      const removeId = button.dataset.getMoreId;
      const app = (state.installed?.apps || []).find((entry) => entry.id === removeId)
        || (removeId !== undefined && isOptional(removeId) ? { id: removeId, builtIn: true } : null);
      if (app) openRemove(app);
    }
  }

  function wire(): void {
    if (wired || !grid) return;
    wired = true;
    grid.addEventListener("click", onGridClick);
    grid.addEventListener("change", (event) => { void onChoose(event); });
  }

  async function render(windowEl: HTMLElement, gridEl: HTMLElement): Promise<InstalledApps | void | null> {
    win = windowEl;
    grid = gridEl;
    wire();
    // Opening the view again reads the desk again: a CLI stage or a remove can
    // happen while Get More is away, and the pending list is the writer's clue
    // that something waits for approval. The cached rows paint first.
    paint();
    if (!reloading) {
      state.loading = !state.loaded;
      if (state.loading) paint();
      reloading = reload()
        .catch((error) => { state.error = errorText(error); })
        .finally(() => {
          state.loading = false;
          reloading = null;
          paint();
        });
    }
    return reloading;
  }

  window.AISystem6GetMore = Object.freeze({
    render,
    refresh: async () => { await reload(); paint(); },
    openFromLink,
    // Contracts read the real module, not a copy of its strings.
    isPublicProfile,
  }) as Window["AISystem6GetMore"];
  getMoreWindow.AISystem6GetMoreLoaded = true;
})();
