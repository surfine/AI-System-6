// The Chooser window, whole: the book/chrome it builds inside the shell's
// settings pane, the driver rail and its roving selection, the AppleTalk
// corner that is now MCP's, the guests / servers sections it builds, the
// tool-permission groups and the recent-calls list, and the install the
// classic module now only calls.
//
// The original Chooser was two panes: a column of driver icons on the left
// (LaserWriter, AppleShare…), the selected driver's list on the right, and
// "AppleTalk ◉ Active ○ Inactive" in the corner. This window gives the Chooser
// the same shape without adding boot bytes: the sections stay in index.html
// (and the lazy modules that fill them), and the first open wraps them in the
// Control Panel's own tablist (.control-chooser), so every era dresses the
// rail the way it already dresses Control Panel.
//
// The corner switch is MCP's AppleTalk: Inactive (the default) keeps the guest
// bridge closed, so no outside agent reaches this desk; Active opens it and the
// Guests driver decides, per agent, what each one may do. The choice is a small
// preference in localStorage, read once at boot (boot.js).
//
// What stays classic: the shell in index.html, the guest executor, the MCP
// surface, the modules that fill the guest, server and shared-folder sections
// (they read these sections' ids), the writer's projects, the status line, the
// share sheet and the translation tables. Its classic module is lazy;
// features/chooser-book.js is now the installer, and its lazy loader brings the
// islands bundle in first (template §2).
//
// Contract: tests/features/chooser-book.test.mjs

import { h } from "preact";
import { activeProjectId, projects, refreshSystemSelectControls } from "../../../../app.ts";
import { hydrateSystemIcons } from "../../../core/system-icons.ts";
import { shareArtifact } from "../../../core/web-platform.ts";
import { drawInto } from "../../slot.ts";
import {
  approvedGuestNames,
  CHOOSER_DRIVERS,
  CHOOSER_GUESTS_MARKUP,
  CHOOSER_LOCAL_STRINGS,
  CHOOSER_SERVERS_MARKUP,
  type ChooserActivityEntry,
  type ChooserDriver,
  type ChooserGuestApproval,
  type ChooserMcpSurface,
  type ChooserMcpTool,
  type ChooserOptionRow,
  type ChooserTabRow,
  callCsvRows,
  callGuestNames,
  callRows,
  callStatus,
  csvCell,
  defaultRule,
  mcpNoteKey,
  mountRows,
  ruleChoices,
  toolGroups,
  visibleCalls,
} from "./model.ts";
import { chooserCallFilter, chooserDriver, chooserTabs, chooserToolsGuest } from "./state.ts";
import {
  ChooserCallsView,
  ChooserMountListView,
  ChooserOptionsView,
  ChooserRailView,
  ChooserToolGroupsView,
} from "./view.tsx";

const STORAGE_KEY = "ai-system6-mcp";

/** Only an open Chooser is drawn; the window's cells are re-queried each time. */
function chooserWindow(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-window="chooser"]');
}

function el(tag: string, className = "", text = ""): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function elementById<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function paintOptions(picker: HTMLSelectElement, key: string, options: readonly ChooserOptionRow[]): void {
  drawInto(picker, key, h(ChooserOptionsView, { options }));
  // Preact leaves `value` off an <option> whose text already reads the same
  // ("clio-helper"): the property reads equal, so its diff skips the attribute.
  // The classic row wrote it, so write it here and the markup stays identical.
  for (const [index, option] of options.entries()) {
    // Indexed access, not .item(): the boot harness's select carries a plain array.
    const node = picker.options[index];
    if (node) node.value = option.value;
  }
}

function tr(key: string): string {
  const globalTr = (globalThis as { tr?: (k: string) => string }).tr;
  return typeof globalTr === "function" ? globalTr(key) : key;
}

interface ChooserGuestExecutor {
  start?(force: boolean): unknown;
  stop?(): unknown;
  getApprovals?(): Record<string, ChooserGuestApproval>;
  approvalFor?(guest: string): ChooserGuestApproval | null | undefined;
  recordApproval?(guest: string, entry: ChooserGuestApproval): unknown;
  activity?(): ChooserActivityEntry[];
  subscribe?(listener: () => void): unknown;
}

type ChooserMcpApi = ChooserMcpSurface &
  typeof window.AISystem6McpSurface & { toolByName(name: string): ChooserMcpTool | undefined };

function guestExecutor(): ChooserGuestExecutor | undefined {
  return window.AISystem6GuestExecutor as ChooserGuestExecutor | undefined;
}

function mcpSurface(): ChooserMcpApi | undefined {
  return window.AISystem6McpSurface as ChooserMcpApi | undefined;
}

function guestTools(): { renderChooserGuests?(): unknown } | undefined {
  return window.AISystem6GuestTools as { renderChooserGuests?(): unknown } | undefined;
}

function mcpActive(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

function setMcpActive(active?: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, active ? "on" : "off");
  } catch {}
  const executor = guestExecutor();
  if (active) executor?.start?.(true);
  else executor?.stop?.();
  syncSwitch();
  guestTools()?.renderChooserGuests?.();
}

// One driver per section, in the order the rail shows them; a section is
// matched by its heading or class so a module that adds its section later
// (Shared Folders) is adopted on the next bind().
function driverMatchesSection(driver: ChooserDriver, section: Element): boolean {
  if (driver.titleId) return !!section.querySelector(`#${driver.titleId}`);
  return section.classList.contains(driver.sectionClass);
}

function build(pane: Element): HTMLElement {
  const book = el("div", "chooser-book");
  const rail = el("div", "system-tabs control-chooser chooser-drivers");
  rail.setAttribute("role", "tablist");
  rail.setAttribute("aria-orientation", "vertical");
  rail.dataset.i18nAriaLabel = "chooser_drivers";
  rail.setAttribute("aria-label", tr("chooser_drivers"));
  const pages = el("div", "chooser-pages");
  book.append(rail, pages);
  const note = pane.querySelector(".chooser-honesty-note");
  if (note) note.after(book);
  else pane.prepend(book);

  rail.addEventListener("click", (event) => {
    const tab = (event.target as Element | null)?.closest<HTMLElement>("[data-chooser-driver]");
    if (tab) show(tab.dataset.chooserDriver || "");
  });
  rail.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const ids = [...rail.querySelectorAll<HTMLElement>("[data-chooser-driver]")].map(
      (tab) => tab.dataset.chooserDriver || "",
    );
    const step = ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1;
    const next = ids[(ids.indexOf(chooserDriver.value) + step + ids.length) % ids.length];
    if (!next) return;
    show(next);
    rail.querySelector<HTMLElement>(`[data-chooser-driver="${next}"]`)?.focus();
  });

  // AppleTalk's corner, now MCP's: two radio buttons and one line saying what
  // the current setting means.
  const corner = el("div", "chooser-mcp");
  corner.setAttribute("role", "radiogroup");
  const name = el("span", "chooser-mcp-name");
  name.dataset.i18n = "chooser_mcp";
  name.textContent = tr("chooser_mcp");
  corner.setAttribute("aria-labelledby", "chooser-mcp-name");
  name.id = "chooser-mcp-name";
  // The name and its radios wrap as one piece, never one radio alone.
  const control = el("span", "chooser-mcp-switch");
  control.append(name);
  corner.append(control);
  for (const value of ["on", "off"]) {
    const label = el("label", "chooser-mcp-choice");
    const input = el("input") as HTMLInputElement;
    input.type = "radio";
    input.name = "chooser-mcp";
    input.value = value;
    input.addEventListener("change", () => setMcpActive(value === "on"));
    const text = el("span");
    text.dataset.i18n = value === "on" ? "chooser_mcp_active" : "chooser_mcp_inactive";
    text.textContent = tr(text.dataset.i18n);
    label.append(input, text);
    control.append(label);
  }
  const meaning = el("p", "hint chooser-mcp-note");
  meaning.setAttribute("aria-live", "polite");
  corner.append(meaning);
  pane.append(corner);
  return book;
}

function paintRail(win: Element): void {
  const rail = win.querySelector<HTMLElement>(".chooser-drivers");
  if (!rail) return;
  drawInto(rail, "chooser:rail", h(ChooserRailView, { tabs: chooserTabs.value, active: chooserDriver.value }));
}

function adopt(book: HTMLElement, pane: Element): void {
  const rail = book.querySelector<HTMLElement>(".chooser-drivers");
  const pages = book.querySelector<HTMLElement>(".chooser-pages");
  if (!rail || !pages) return;
  const sections = [...pane.querySelectorAll<HTMLElement>(".chooser-section")];
  const tabs: ChooserTabRow[] = [];
  for (const driver of CHOOSER_DRIVERS) {
    const section = sections.find((candidate) => driverMatchesSection(driver, candidate));
    if (!section) continue;
    if (section.parentElement !== pages) pages.append(section);
    section.id ||= `chooser-page-${driver.id}`;
    section.setAttribute("role", "tabpanel");
    section.dataset.chooserPage = driver.id;
    section.setAttribute("aria-labelledby", `chooser-tab-${driver.id}`);
    const heading = section.querySelector("h3");
    tabs.push({
      id: driver.id,
      icon: driver.icon,
      label: heading?.textContent || driver.id,
      controls: section.id,
      i18n: heading?.dataset.i18n,
    });
  }
  chooserTabs.value = tabs;
  paintRail(book);
  if (typeof hydrateSystemIcons === "function") hydrateSystemIcons(rail);
}

function show(id?: string): void {
  const win = chooserWindow();
  if (!id || !win?.querySelector(`[data-chooser-page="${id}"]`)) return;
  chooserDriver.value = id;
  paintRail(win);
  // On a phone the rail is a scrolling row; keep the chosen driver in it.
  win
    .querySelector<HTMLElement>(`[data-chooser-driver="${id}"]`)
    ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  for (const page of win.querySelectorAll<HTMLElement>("[data-chooser-page]")) {
    page.hidden = page.dataset.chooserPage !== id;
  }
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
}

function syncSwitch(): void {
  const win = chooserWindow();
  if (!win) return;
  const active = mcpActive();
  for (const input of win.querySelectorAll<HTMLInputElement>('input[name="chooser-mcp"]')) {
    input.checked = (input.value === "on") === active;
  }
  const note = win.querySelector<HTMLElement>(".chooser-mcp-note");
  if (note) {
    const key = mcpNoteKey(active);
    note.dataset.i18n = key;
    note.textContent = tr(key);
  }
  win.classList.toggle("is-mcp-active", active);
}

// Guests and Servers are built here rather than carried in index.html: only an
// open Chooser shows them, so their markup no longer rides every boot. Guests
// are agents that reach the desk over MCP, each approved by name (lazy
// guest-tools); an invitation names this desk, and renaming the desk revokes
// every invitation at once. Servers are the other direction: MCP servers this
// desk asks, whose answers land on the File Floppy (lazy mcp-servers).
function section(kind: string, titleId: string, titleKey: string, markup: string): HTMLElement {
  const node = el("section", `control-section chooser-section chooser-${kind}-section`);
  node.setAttribute("aria-labelledby", titleId);
  // The heading is built as an element (its id and i18n key are data, not
  // markup); the section body is the model's constant, trusted form markup
  // (chooser/model.ts), appended after it exactly where the old template put it.
  const title = document.createElement("h3");
  title.id = titleId;
  title.dataset.i18n = titleKey;
  // The body is the model's constant, trusted form markup; parse it detached
  // and move its nodes in, so the section is [h3, ...markup] as before.
  const body = document.createElement("div");
  body.innerHTML = markup;
  node.append(title, ...Array.from(body.children));
  for (const item of node.querySelectorAll<HTMLElement>("[data-i18n]")) {
    item.textContent = tr(item.dataset.i18n || "");
  }
  return node;
}

function ensureSections(): void {
  const pane = chooserWindow()?.querySelector(".chooser-settings");
  if (!pane || pane.querySelector(".chooser-guests-section")) return;
  const guests = section("guests", "chooser-guests-title", "guests", CHOOSER_GUESTS_MARKUP);
  const servers = section("servers", "chooser-servers-title", "mcp_servers", CHOOSER_SERVERS_MARKUP);
  const sections = pane.querySelectorAll(".chooser-section");
  const after = sections[sections.length - 1];
  if (after) after.after(guests, servers);
  else pane.append(guests, servers);
}

// ---- Tool permissions -----------------------------------------------------
//
// One approved guest at a time, its tools grouped by level. Only what the
// writer changed is stored (the approval's tools map); everything else follows
// the level: reads and proposals run, changes ask every time through the
// guest's client and can never be set to Allow.

let toolsWired = false;

function renderTools(): void {
  const picker = elementById<HTMLSelectElement>("chooser-tools-guest");
  const groups = elementById("chooser-tool-groups");
  const executor = guestExecutor();
  const surface = mcpSurface();
  if (!picker || !groups || !executor || !surface) return;
  const approvals = executor.getApprovals?.() || {};
  const names = approvedGuestNames(approvals);
  if (!names.includes(chooserToolsGuest.value)) chooserToolsGuest.value = names[0] || "";
  paintOptions(
    picker,
    "chooser:toolsGuest",
    names.map((name) => ({ value: name, label: name })),
  );
  picker.value = chooserToolsGuest.value;
  picker.setAttribute("aria-label", tr("chooser_tools_guest"));
  const wrap = picker.closest<HTMLElement>(".select-wrap");
  if (wrap) wrap.hidden = names.length === 0;
  const empty = elementById("chooser-tools-empty");
  if (empty) empty.hidden = names.length > 0;
  const entry = approvals[chooserToolsGuest.value];
  drawInto(groups, "chooser:toolGroups", h(ChooserToolGroupsView, { groups: toolGroups(entry, surface, tr) }));
  renderMount(entry);
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
  if (toolsWired) return;
  toolsWired = true;
  picker.addEventListener("change", () => {
    chooserToolsGuest.value = picker.value;
    renderTools();
  });
  elementById<HTMLElement>("chooser-mount")?.addEventListener("change", (event) => {
    const target = event.target as HTMLInputElement | null;
    const mode = document.querySelector<HTMLInputElement>('input[name="chooser-mount"]:checked')?.value;
    const checked = [...document.querySelectorAll<HTMLInputElement>("#chooser-mount-list input:checked")].map(
      (input) => input.value,
    );
    if (target?.name === "chooser-mount" && mode === "only" && !checked.length) {
      // Choosing "only" starts from the project that is open now.
      const open = typeof activeProjectId !== "undefined" ? String(activeProjectId || "") : "";
      if (open) checked.push(open);
    }
    setMountedProjects(chooserToolsGuest.value, mode === "only" ? checked : []);
  });
  groups.addEventListener("change", (event) => {
    const select = (event.target as Element | null)?.closest<HTMLSelectElement>("[data-tool-rule]");
    if (!select) return;
    setToolRule(chooserToolsGuest.value, select.dataset.toolRule || "", select.value);
  });
}

function renderMount(entry: ChooserGuestApproval | undefined): void {
  const box = elementById("chooser-mount");
  const list = elementById("chooser-mount-list");
  if (!box || !list) return;
  box.hidden = !entry;
  if (!entry) return;
  const mounted = new Set(entry.projects || []);
  const only = mounted.size > 0;
  for (const input of box.querySelectorAll<HTMLInputElement>('input[name="chooser-mount"]')) {
    input.checked = (input.value === "only") === only;
  }
  const all = Array.isArray(projects) ? projects : [];
  list.hidden = !only;
  drawInto(list, "chooser:mount", h(ChooserMountListView, { rows: mountRows(all, mounted, tr) }));
}

function setMountedProjects(guest: string, ids: readonly unknown[]): void {
  const executor = guestExecutor();
  const entry = executor?.approvalFor?.(guest);
  if (!entry) return;
  const next: ChooserGuestApproval = { ...entry };
  if (ids.length) next.projects = [...new Set(ids.map(String))];
  else delete next.projects;
  executor?.recordApproval?.(guest, next);
  renderTools();
}

function setToolRule(guest: string, toolName: string, rule: string): void {
  const executor = guestExecutor();
  const entry = executor?.approvalFor?.(guest);
  const tool = mcpSurface()?.toolByName?.(toolName);
  if (!entry || !tool || !ruleChoices(tool.level).includes(rule)) return;
  const tools = { ...(entry.tools || {}) };
  if (rule === defaultRule(tool.level)) delete tools[toolName];
  else tools[toolName] = rule;
  executor?.recordApproval?.(guest, { ...entry, tools });
  renderTools();
}

// ---- Recent calls ---------------------------------------------------------
//
// The server keeps the last calls of every guest in a bounded ring and sends
// them to the page (guest-executor.js activity()); this list is how the writer
// answers "what did it look at" after the fact.

let callsWired = false;

function toolTitle(name: string | undefined): string {
  return mcpSurface()?.toolByName?.(name || "")?.title || String(name || "").replace(/^ais6_/, "");
}

function renderCalls(): void {
  const list = elementById("chooser-call-list");
  const picker = elementById<HTMLSelectElement>("chooser-calls-guest");
  if (!list || !picker) return;
  const all = guestExecutor()?.activity?.() || [];
  const names = callGuestNames(all);
  if (chooserCallFilter.value && !names.includes(chooserCallFilter.value)) chooserCallFilter.value = "";
  paintOptions(picker, "chooser:callsGuest", [
    { value: "", label: tr("chooser_calls_all") },
    ...names.map((name) => ({ value: name, label: name })),
  ]);
  picker.value = chooserCallFilter.value;
  picker.setAttribute("aria-label", tr("chooser_calls_filter"));
  const calls = visibleCalls(all, chooserCallFilter.value);
  drawInto(
    list,
    "chooser:calls",
    h(ChooserCallsView, { rows: callRows(calls, chooserCallFilter.value, tr, toolTitle) }),
  );
  const empty = elementById("chooser-calls-empty");
  if (empty) empty.hidden = calls.length > 0;
  const exportButton = elementById<HTMLButtonElement>("chooser-calls-export");
  if (exportButton) exportButton.disabled = calls.length === 0;
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
  if (callsWired) return;
  callsWired = true;
  picker.addEventListener("change", () => {
    chooserCallFilter.value = picker.value;
    renderCalls();
  });
  exportButton?.addEventListener("click", exportCalls);
  guestExecutor()?.subscribe?.(() => {
    if (chooserWindow()?.classList.contains("is-hidden")) return;
    renderCalls();
    if (!groupsContainFocus()) renderTools();
  });
}

function groupsContainFocus(): boolean {
  const groups = elementById("chooser-tool-groups");
  return !!groups?.contains(document.activeElement);
}

function exportCalls(): void {
  const calls = [...visibleCalls(guestExecutor()?.activity?.() || [], chooserCallFilter.value)].reverse();
  const rows = callCsvRows(calls, (entry: ChooserActivityEntry) => callStatus(entry));
  const text = rows.map((row) => row.map((cell) => csvCell(cell)).join(",")).join("\r\n");
  const stamp = new Date().toISOString().slice(0, 10);
  if (typeof shareArtifact === "function") {
    shareArtifact({
      text,
      fileName: `guest-calls-${stamp}.csv`,
      mimeType: "text/csv",
      title: tr("chooser_calls"),
    }).catch(() => {});
  }
}

// The modules that fill the Chooser's sections; the window registry waits on
// this before the first open.
function ready(): Promise<unknown> {
  ensureSections();
  return Promise.all([
    window.AISystem6LazyLoader.ensureGuestToolsModule(),
    window.AISystem6LazyLoader.ensureClioTalkAgentModule(),
  ]);
}

// The Chooser's onOpen: each module draws its section, then the rail adopts
// whatever is there. Safe to call again on every open.
function bind(driver?: string): void {
  guestTools()?.renderChooserGuests?.();
  window.AISystem6McpServers?.renderChooserServers?.();
  window.AISystem6ClioTalkAgent?.renderChooserFolders?.();
  renderTools();
  renderCalls();
  const pane = chooserWindow()?.querySelector(".chooser-settings");
  if (!pane) return;
  const book = pane.querySelector<HTMLElement>(".chooser-book") || build(pane);
  pane.closest(".chooser-panel")?.classList.add("has-chooser-book");
  adopt(book, pane);
  show(driver || chooserDriver.value);
  syncSwitch();
}

const chooserBook = {
  ready,
  bind,
  show,
  setToolRule,
  setMountedProjects,
  isMcpActive: mcpActive,
  setMcpActive,
} as const;

/** The strings the Chooser owns join the desk's tables, as the classic module did at eval. */
function installChooserStrings(): void {
  const language = (code: "en" | "zh"): Record<string, unknown> => {
    if (code === "zh") {
      window.AISystem6TranslationsZh ||= {};
      return window.AISystem6TranslationsZh;
    }
    window.AISystem6TranslationsEn ||= {};
    return window.AISystem6TranslationsEn;
  };
  Object.assign(language("en"), CHOOSER_LOCAL_STRINGS.en);
  Object.assign(language("zh"), CHOOSER_LOCAL_STRINGS.zh);
}

/** Installed by features/chooser-book.js when that lazy module loads (template §2). */
export function installChooserWindow(): void {
  if (window.AISystem6ChooserBook) return;
  installChooserStrings();
  window.AISystem6ChooserBook = Object.freeze(chooserBook);
}
