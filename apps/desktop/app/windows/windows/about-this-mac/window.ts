// The About This Mac window, whole: the masthead (the compact Mac in 1-bit
// strokes beside the desk's name and build), the four ruled sections (the desk,
// the agent engine and its sandbox, Project Hard Disk's storage with its usage
// bar, the per-boot token's state), the read-only status route and the
// browser's storage estimate. Nothing here writes and nothing is a setting; it
// reads the desk's runtime state and one read-only route, and stores nothing.
//
// Its classic file was lazy and built its own window on first open; theme-lab,
// rebuild-flow and about-this-mac all follow that shape. The window now rides
// the lazy islands bundle: features/about-this-mac.js calls
// installAboutThisMacWindow() when the module loads, and that loader brings the
// islands bundle in first (template §2).

import { h } from "preact";
import { appVersionInfo, chatFiles, getLocalModelDisplayName, projects, getAppBuildInfo } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { drawInto } from "../../slot.ts";
import { MachineMarkView } from "./view.tsx";

interface AboutThisMacEngineState {
  installed: boolean;
  version: string;
  seatbelt: boolean;
}

interface AboutThisMacStorageState {
  usage: number;
  quota: number;
}

// Facts fetched while the window is open. null means "not known yet or not
// knowable", and the row says so instead of inventing a number.
let engineState: AboutThisMacEngineState | null = null;
let storageState: AboutThisMacStorageState | null = null;
let generation = 0;

function el(tag: string, className = "", text = ""): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function aboutThisMacWindow(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-window="aboutThisMac"]');
}

function buildAboutThisMacWindow(): void {
  if (aboutThisMacWindow()) return;
  window.AISystem6ApplicationShell?.createWindow({
    windowName: "aboutThisMac",
    windowClass: "about-this-mac-window",
    labelledBy: "about-this-mac-title",
    titleKey: "about_this_mac",
    title: "About This Mac",
    shade: true,
    paneClass: "about-this-mac-pane",
    paneHtml: `<div class="about-this-mac-body"></div>`,
  });
}

// ---- The facts -----------------------------------------------------------
//
// Every fact comes from state the desk already holds; the only network call
// is the read-only status route, and it happens only while this window is
// open. Neither the token nor any credential reaches the DOM.

function versionText(): { version: string; build: string } {
  const info = {
    ...(typeof getAppBuildInfo === "function" ? getAppBuildInfo() : {}),
    ...(typeof appVersionInfo === "object" && appVersionInfo ? appVersionInfo : {}),
  } as Record<string, unknown>;
  return { version: String(info.version || ""), build: String(info.build || "") };
}

function appearanceLine(): string {
  const theme = window.AISystem6Theme;
  const current = theme?.getCurrentTheme?.();
  const entry = typeof current === "object" ? current : theme?.getTheme?.(current as string);
  const name = entry ? tr(String(entry.labelKey || "")) || entry.label || "" : "";
  if (!name || !entry) return tr("about_this_mac_appearance_unknown");
  return tr("about_this_mac_appearance_value", name, String(entry.year || ""));
}

// The one model line, with the local/cloud word in it — the board's
// 「引擎：…（本机）」 shape. The product context is the allowlisted snapshot
// the desk already keeps for Clio's own answers.
function modelLine(): string {
  const context = window.AISystem6ProductContext?.snapshot?.() as
    | {
        provider?: { route?: unknown; model?: unknown; provider?: unknown };
        quota?: { state?: unknown; remainingSessionRequests?: unknown };
        lmStudio?: { loaded?: unknown };
      }
    | undefined;
  const route = String(context?.provider?.route || "");
  const name = String(context?.provider?.model || context?.provider?.provider || "");
  if (route === "cloud") return tr("about_this_mac_model_cloud", name);
  if (route === "website") {
    if (context?.quota?.state === "exhausted") return tr("about_this_mac_model_shared_spent");
    return Number.isFinite(Number(context?.quota?.remainingSessionRequests))
      ? tr("about_this_mac_model_shared_left", Number(context?.quota?.remainingSessionRequests))
      : tr("about_this_mac_model_shared");
  }
  if (route === "local" && (context?.lmStudio?.loaded || name)) {
    const display = typeof getLocalModelDisplayName === "function" ? getLocalModelDisplayName() : name;
    return tr("about_this_mac_model_local", display || name);
  }
  return tr("about_this_mac_model_none");
}

// The per-boot token's state, read without ever moving its value: the Mac
// shell sets it on the window at load; the npm-start page keeps its copy for
// the tab (the agent module adopts it when it loads). Both places are read
// as a yes/no, never printed.
function tokenHeld(): boolean {
  if (typeof window.AISystem6AgentToken === "string" && window.AISystem6AgentToken) return true;
  try {
    if (/(?:^|[#&])ais6-agent-token=[a-f0-9]{64}(?:&|$)/.test(String(location.hash || ""))) return true;
    return /^[a-f0-9]{64}$/.test(String(sessionStorage.getItem("ai-system6-agent-token") || ""));
  } catch {
    return false;
  }
}

function tokenLine(): string {
  return tr(tokenHeld() ? "about_this_mac_token_ok" : "about_this_mac_token_none");
}

async function fetchEngineStatus(): Promise<AboutThisMacEngineState | null> {
  // Every same-origin /api call crosses the service boundary: the desk's own
  // agent.harness provider (core/service-providers.js) owns this route.
  if (typeof window.AISystem6Capabilities?.requestService !== "function") return null;
  let token = "";
  if (typeof window.AISystem6AgentToken === "string") token = window.AISystem6AgentToken;
  else {
    try {
      token = String(sessionStorage.getItem("ai-system6-agent-token") || "");
    } catch {}
  }
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  try {
    const response = await window.AISystem6Capabilities.requestService<Response>("agent.harness", {
      path: "/api/agent/status",
      init: {
        headers: { "X-AI-System6-Agent-Token": token },
        cache: "no-store",
      },
    });
    if (!response.ok) return null;
    const payload = await response.json();
    if (!payload || typeof payload !== "object") return null;
    return {
      installed: payload.engine?.installed === true,
      version: String(payload.engine?.version || ""),
      seatbelt: payload.sandbox?.seatbelt === true,
    };
  } catch {
    return null;
  }
}

function storageEstimate(): Promise<AboutThisMacStorageState | null> {
  if (typeof navigator?.storage?.estimate !== "function") return Promise.resolve(null);
  return navigator.storage
    .estimate()
    .then((estimate) => ({
      usage: Number(estimate?.usage) || 0,
      quota: Number(estimate?.quota) || 0,
    }))
    .catch(() => null);
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  for (const [unit, size] of [
    ["GB", 1024 ** 3],
    ["MB", 1024 ** 2],
    ["KB", 1024],
  ] as Array<[string, number]>) {
    if (bytes >= size) return `${(Math.round((bytes / size) * 10) / 10).toLocaleString()} ${unit}`;
  }
  return `${bytes.toLocaleString()} B`;
}

function projectCounts(): { disks: number; files: number } {
  const disks = typeof projects !== "undefined" && Array.isArray(projects) ? projects.length : 0;
  const files = (typeof chatFiles !== "undefined" && Array.isArray(chatFiles) ? chatFiles : []).filter(
    (file) => file?.artifactKind !== (window.AISystem6RunReceipts?.artifactKind as string | undefined),
  ).length;
  return { disks, files };
}

// ---- The rows ------------------------------------------------------------

function engineLine(): HTMLElement {
  if (!engineState) return el("span", "about-this-mac-quiet", tr("about_this_mac_engine_unreachable"));
  return el(
    "span",
    "",
    engineState.installed
      ? tr("about_this_mac_engine_value", engineState.version)
      : tr("about_this_mac_engine_missing"),
  );
}

function sandboxLine(): HTMLElement {
  if (!engineState) return el("span", "about-this-mac-quiet", tr("about_this_mac_sandbox_unknown"));
  return el(
    "span",
    "",
    engineState.seatbelt ? tr("about_this_mac_sandbox_seatbelt") : tr("about_this_mac_sandbox_off"),
  );
}

function storageLines(): HTMLElement[] {
  if (!storageState || !storageState.quota) {
    return [el("span", "about-this-mac-quiet", tr("about_this_mac_storage_unknown"))];
  }
  // The board's usage bar: an ink-ruled track with an ink fill, the share
  // Project Hard Disk uses of the browser's quota. The figures stay in the
  // text beside it, so the drawing hides from readers and the words do not.
  const percent = Math.max(0, Math.min(100, Math.round((storageState.usage / storageState.quota) * 100)));
  const bar = el("span", "about-this-mac-bar");
  bar.setAttribute("aria-hidden", "true");
  const fill = el("span", "about-this-mac-bar-fill");
  fill.style.setProperty("--about-this-mac-fill", `${percent}%`);
  bar.append(fill);
  const line = el("span", "about-this-mac-bar-line");
  line.append(
    bar,
    el(
      "span",
      "",
      tr("about_this_mac_storage_value", formatBytes(storageState.usage), formatBytes(storageState.quota)),
    ),
  );
  const lines = [line];
  const { disks, files } = projectCounts();
  if (disks || files) lines.push(el("span", "about-this-mac-quiet", tr("about_this_mac_storage_counts", disks, files)));
  return lines;
}

function factRow(labelKey: string, lines: HTMLElement[]): HTMLElement {
  const row = el("div", "about-this-mac-row");
  row.append(el("dt", "about-this-mac-label", tr(labelKey)));
  const value = el("dd", "about-this-mac-value");
  for (const line of lines) value.append(line);
  row.append(value);
  return row;
}

// The board's masthead: the machine at the left, its name in the window's
// largest voice, its build underneath. The drawing is plain 1-bit front
// view of the compact Mac — screen, floppy slot, foot — stroked in
// currentColor so each era's ink dresses it.
function machineMark(): HTMLElement {
  const mark = el("span", "about-this-mac-machine");
  mark.setAttribute("aria-hidden", "true");
  drawInto(mark, "about-this-mac:machine", h(MachineMarkView, {}));
  return mark;
}

// The board's ruled sections: a title, then its rows between ink rules.
function factSection(titleKey: string, rows: HTMLElement[]): HTMLElement {
  const section = el("div", "about-this-mac-section");
  section.append(el("dt", "about-this-mac-section-title", tr(titleKey)));
  for (const row of rows) section.append(row);
  return section;
}

function buildPane(): void {
  const body = aboutThisMacWindow()?.querySelector<HTMLElement>(".about-this-mac-body");
  if (!body) return;
  body.replaceChildren();

  // The board's masthead: what this desk is, at the window's largest size.
  const { version, build } = versionText();
  const masthead = el("div", "about-this-mac-masthead");
  masthead.append(machineMark());
  const words = el("div", "about-this-mac-masthead-words");
  const heading = el("p", "about-this-mac-heading");
  heading.append(el("span", "", ["AI System 6", version].filter(Boolean).join(" ")));
  words.append(heading);
  if (build) words.append(el("p", "about-this-mac-subline", `Build ${build}`));
  masthead.append(words);
  body.append(masthead);

  // Four ruled sections, in the board's order: the desk as it runs, the
  // agent on it, the disk the projects live on, and the per-boot token.
  const rows = el("dl", "about-this-mac-rows");
  rows.append(
    factSection("about_this_mac_section_desk", [
      factRow("about_this_mac_appearance", [el("span", "", appearanceLine())]),
      factRow("about_this_mac_model", [el("span", "", modelLine())]),
    ]),
  );
  rows.append(
    factSection("about_this_mac_section_agent", [
      factRow("about_this_mac_engine", [engineLine()]),
      factRow("about_this_mac_sandbox", [sandboxLine()]),
    ]),
  );
  rows.append(factSection("about_this_mac_section_storage", [factRow("about_this_mac_storage", storageLines())]));
  rows.append(
    factSection("about_this_mac_section_boot", [factRow("about_this_mac_token", [el("span", "", tokenLine())])]),
  );
  body.append(rows);

  body.append(el("p", "about-this-mac-note", tr("about_this_mac_note")));
}

function render(): void {
  const win = aboutThisMacWindow();
  if (!win) return;
  const title = win.querySelector<HTMLElement>("#about-this-mac-title");
  if (title) {
    title.removeAttribute("data-i18n");
    title.textContent = tr("about_this_mac");
  }
  buildPane();
}

// One read per opening: the registry's onReveal fires after the window is
// unhidden (onOpen still sees it hidden), so each opening starts a fresh
// read and the async facts land out of band and re-render once each. A
// window opened later starts a new generation, so a slow answer from the
// previous opening cannot overwrite it. Language repaints render and change
// nothing.
function beginFacts(): void {
  generation += 1;
  const mine = generation;
  fetchEngineStatus().then((status) => {
    if (mine !== generation) return;
    engineState = status;
    render();
  });
  storageEstimate().then((estimate) => {
    if (mine !== generation) return;
    storageState = estimate;
    render();
  });
}

function reveal(): void {
  beginFacts();
}

async function open(): Promise<boolean> {
  buildAboutThisMacWindow();
  render();
  // window.AISystem6WindowManager.openWindow's onReveal begins the facts — the same single read the
  // Apple menu's action takes.
  await window.AISystem6WindowManager.openWindow("aboutThisMac");
  return true;
}

// The language switch repaints through the admission table's hook
// (app-admissions.js repaint: "renderAboutThisMacLanguage").
function renderAboutThisMacLanguage(): void {
  if (!aboutThisMacWindow()) return;
  render();
}

export function installAboutThisMacWindow(): void {
  buildAboutThisMacWindow();
  Object.assign(window, {
    AISystem6AboutThisMac: Object.freeze({ open, render, reveal }),
    renderAboutThisMacLanguage,
  });
  window.AISystem6AboutThisMacLoaded = true;
}
