// The About window, whole: "About AI System 6" as an ordinary window, with two
// faces.
//
// - "First time here": the front door of a first launch. Four equal doors,
//   not steps — pick a Mac, write one line, watch the film, read a finished
//   disk. Any door finishes the introduction and clears "Show this window at
//   startup".
// - The book: five chapters on the Control Panel's own tablist. The first is
//   an instrument (where your words live, what AI did in this project, what
//   you adopted, which model is current); the other four are generated from
//   the official site (app/content/about-chapters.js, written by
//   site/build-about-chapters.mjs and checked by tooling/verify-site.mjs).
//
// Nothing here writes on its own: the instrument reads run receipts and the
// settings record; a door writes only what the writer did (an appearance, a
// Note Pad slip). The film and the star count are the only network requests,
// and both happen only while this window is open: the film after play is
// pressed, the count when the window opens. Neither is retried or stored.
//
// Its classic file was lazy and built its own window on first open;
// features/about-desk.js is now only the installer. That lazy module calls
// installAboutWindow() when it loads, and its loader brings the islands bundle
// in first (template §2), so the window builds through the shell at exactly the
// moment the classic module built it.
//
// Kept classic, and why:
//   - the window shell (core/application-shell.js), because every real window
//     is built by it;
//   - the guide/chapter content sources (app/content/about-chapters.js and
//     release-notes.js) and the site generator, because the site owns them;
//   - the onboarding and startup records (aboutStartup, clioOnboardingCompleted,
//     completeClioOnboarding, saveDeskState), because boot, persistence and
//     writer-guide share them;
//   - the theme registry and its application boundary, the run receipts, the
//     product context, the command registry, Time Machine, Quick Draft and
//     Note Pad, and the shared DOM handles below.
//
// Contract: tests/features/about-desk.test.mjs
// IME contract: tests/e2e/ime-about.spec.mjs (the first face's line field)

import { appVersionInfo, chatFiles, clioOnboardingCompleted, cloudConfig, cloudCredentialReady, currentLanguage, getLocalModelDisplayName, localModelState, projects, aboutStartup, assignAboutStartup, getAppBuildInfo, promptInput } from "../../../../app.ts";
import { getApplicationCommandRegistry } from "../../../core/actions.ts";
import { clioTalkModelReady } from "../../../core/chat-messages.ts";
import { tr } from "../../../core/config.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { ensureRunReceiptsFolder } from "../../../core/run-receipts.ts";
import { placeCenteredSystemWindow } from "../../../core/window-manager.ts";
import { workspaceProfile, workspaceProfileDesktop } from "../../../core/workspace-profile.ts";
import { getActiveProject } from "../../../features/project-disk.ts";
import { holdForComposition } from "../../composition.ts";
import { openProjectFinderFolder } from "../project-disk/window.ts";

interface AboutThemeEntry {
  id: string;
  labelKey: string;
  label?: string;
  year?: number;
}

// The appearance registry as this window uses it: getCurrentTheme() answers
// with an id (or a theme record on the older path), and the window only ever
// switches or remembers an appearance through the registry's own boundary.
interface AboutThemeRegistry {
  getCurrentTheme?(): string | AboutThemeEntry;
  getTheme?(themeId?: string): AboutThemeEntry | null | undefined;
  getReleaseReadyThemes?(): AboutThemeEntry[];
  applyTheme?(themeId: string): Promise<unknown> | unknown;
}

interface AboutChapterBlock {
  kind?: string;
  text?: string;
  title?: string;
  body?: string;
  open?: string;
}

interface AboutChaptersSource {
  chapters?: Record<string, { en?: AboutChapterBlock[]; zh?: AboutChapterBlock[] } | undefined>;
}

interface AboutReleaseNotes {
  version?: string;
  en?: string[];
  zh?: string[];
}

type AboutRunReceipts = typeof window.AISystem6RunReceipts & {
  isAdopted(receipt?: unknown): boolean;
};

interface AboutRunReceiptFile {
  runReceipt?: unknown;
}

interface AboutQuickDraftApi {
  open?(): Promise<unknown>;
  render?(): void;
}

interface AboutQuickDraftRuntime {
  refs?: { draft?: { value?: string } };
  activeProjectQuickDraft?(options?: {
    create?: boolean;
  }): { record?: { workspace?: { body?: string } } } | null | undefined;
  saveQuickDraft?(state?: Record<string, unknown>): unknown;
}

interface AboutStickiesApi {
  add(slip: { text: string }): unknown;
}

interface AboutButtonOptions {
  className?: string;
  action?: string;
  onClick?: (() => unknown) | null;
  label?: string;
}

type AboutModelAskState = { ok: true } | { ok: false; reason: string };

const filmId = "BV1gYph6hEE6";
const filmEmbed = `https://player.bilibili.com/player.html?bvid=${filmId}&autoplay=1&high_quality=1&danmaku=0`;
const filmPage = `https://www.bilibili.com/video/${filmId}/`;
const authorSpace = "https://space.bilibili.com/544081956";
const repository = "https://github.com/surfine/AI-System-6";
const releasesPage = `${repository}/releases`;
const projectSite = "https://aisystem6.aaronlau.me";
const starApi = "https://api.github.com/repos/surfine/AI-System-6";
const chapterIds = ["overview", "desk", "eras", "afterHours", "model"];
const chapterKeys: Record<string, string> = {
  overview: "about_chapter_overview",
  desk: "about_chapter_desk",
  eras: "about_chapter_eras",
  afterHours: "about_chapter_after_hours",
  model: "about_chapter_model",
};

let face = "overview";
let filmOpen = false;
let starCount: number | null = null;
let starRequest: Promise<void> | null = null;
let appearanceBefore = "";
let shownAtStartup = false;
let doorResult: string | null = null;
let keptLine = "";
// What the writer has typed in the first face's line field and not kept yet.
// The face is rebuilt on every render (the star count answering, the version
// arriving, an appearance pick), so the field's text lives here, not in the
// element.
let lineDraft = "";

function el(tag: string, className = "", text = ""): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(
  labelKey: string,
  { className = "btn", action = "", onClick = null, label = "" }: AboutButtonOptions = {},
): HTMLButtonElement {
  const node = document.createElement("button");
  if (className) node.className = className;
  node.type = "button";
  node.textContent = label || (labelKey ? tr(String(labelKey || "")) : "");
  if (action) node.dataset.action = action;
  if (onClick) node.addEventListener("click", onClick);
  return node;
}

// Everything that leaves the desk goes through here, and says so: the
// writer's own browser is where a Star or a follow belongs, signed in as
// themselves, not a frame inside this window.
function openOutside(url: string) {
  window.open(url, "_blank", "noopener");
}

function aboutWindow(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-window="about"]');
}

function buildAboutWindow() {
  if (aboutWindow()) return;
  window.AISystem6ApplicationShell?.createWindow({
    windowName: "about",
    windowClass: "about-window",
    labelledBy: "about-title",
    titleKey: "about_menu",
    title: "About AI System 6",
    shade: true,
    paneClass: "about-pane",
    paneHtml: `
        <section class="about-first" data-about-face="first" hidden></section>
        <section class="about-book" data-about-face="book">
          <div class="system-tabs control-chooser about-chapters" role="tablist" aria-label="About" data-i18n-aria-label="about_chapters"></div>
          <div class="about-chapter" id="about-chapter" role="tabpanel"></div>
        </section>`,
  });
  const win = aboutWindow();
  const tabs = win?.querySelector<HTMLElement>(".about-chapters");
  if (!win || !tabs) return;
  for (const id of chapterIds) {
    const tab = document.createElement("button");
    tab.className = "system-tab";
    tab.type = "button";
    tab.setAttribute("role", "tab");
    tab.id = `about-tab-${id}`;
    tab.dataset.aboutChapter = id;
    tab.setAttribute("aria-controls", "about-chapter");
    const label = el("span", "control-chooser-label");
    const key = chapterKeys[id] || "";
    label.dataset.i18n = String(key);
    label.textContent = tr(String(key));
    tab.append(label);
    tab.addEventListener("click", () => showChapter(id));
    tabs.append(tab);
  }
  tabs.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const step = ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1;
    const index = (chapterIds.indexOf(face) + step + chapterIds.length) % chapterIds.length;
    const next = chapterIds[index] ?? "overview";
    showChapter(next);
    win.querySelector<HTMLElement>(`#about-tab-${next}`)?.focus();
  });
}

// ---- The film ------------------------------------------------------------
//
// The player is mounted only after play is pressed, and torn down whenever
// the card is folded, the chapter changes or the window closes, so a closed
// About never keeps sound playing or a third-party frame alive.

function filmCard({ credits = true }: { credits?: boolean } = {}): HTMLElement {
  const card = el("div", "about-film");
  card.dataset.aboutFilm = "";
  if (filmOpen) {
    card.classList.add("is-playing");
    const frame = document.createElement("iframe");
    frame.className = "about-film-frame";
    frame.src = filmEmbed;
    frame.title = tr("about_film_frame_title");
    frame.setAttribute("allow", "autoplay; fullscreen");
    frame.setAttribute("allowfullscreen", "");
    frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    frame.setAttribute("playsinline", "");
    frame.setAttribute("scrolling", "no");
    card.append(frame);
    const row = el("div", "button-row about-film-row");
    row.append(button("about_film_fold", { className: "btn mini-btn", onClick: () => foldFilm() }));
    card.append(row);
  } else {
    const poster = button("", { className: "about-film-poster", onClick: () => playFilm() });
    poster.setAttribute("aria-label", tr("about_film_play"));
    poster.append(el("span", "about-film-play", "▶"));
    const caption = el("span", "about-film-caption");
    caption.append(el("strong", "", tr("about_film_play")), el("span", "", tr("about_film_meta")));
    poster.append(caption);
    card.append(poster);
  }
  if (credits) card.append(creditsRow({ expanded: filmOpen }));
  return card;
}

function playFilm() {
  filmOpen = true;
  aboutWindow()?.classList.add("is-film-open");
  if (face === "first") finishDoor("film");
  render();
}

function foldFilm() {
  if (!filmOpen) return;
  filmOpen = false;
  aboutWindow()?.classList.remove("is-film-open");
  render();
}

// ---- Credits ---------------------------------------------------------------

function creditsRow({ expanded = false }: { expanded?: boolean } = {}): HTMLElement {
  const row = el("div", expanded ? "about-credits is-expanded" : "about-credits");
  if (expanded) row.append(el("p", "about-credits-line", tr("about_credits_line")));
  const star = button("", { className: "btn mini-btn about-star", onClick: () => openOutside(repository) });
  star.append(el("span", "about-star-glyph", "★"), document.createTextNode(` ${tr("about_credits_star")}`));
  if (Number.isFinite(starCount))
    star.append(el("span", "about-star-count", ` · ${(starCount as number).toLocaleString()}`));
  const triple = button("about_credits_triple", { className: "btn mini-btn", onClick: () => openOutside(filmPage) });
  const follow = button("about_credits_follow", { className: "btn mini-btn", onClick: () => openOutside(authorSpace) });
  const buttons = el("div", "button-row about-credits-buttons");
  buttons.append(star, triple, follow);
  row.append(buttons, el("p", "about-fine", tr("about_credits_outside")));
  return row;
}

// One request per opening, with no retry and no cache: a count that could
// not be read is simply not shown, and the buttons work either way.
function fetchStarCount() {
  if (starRequest) return starRequest;
  starRequest = fetch(starApi, { headers: { Accept: "application/vnd.github+json" } })
    .then((response: Response) => (response.ok ? response.json() : null))
    .then((payload: { stargazers_count?: unknown } | null) => {
      const count = Number(payload?.stargazers_count);
      starCount = Number.isFinite(count) ? count : null;
    })
    .catch(() => {
      starCount = null;
    })
    .finally(() => {
      const aw = aboutWindow();
      if (aw && !aw.classList.contains("is-hidden")) render();
    });
  return starRequest;
}

// ---- Places to go --------------------------------------------------------
//
// The project site and the release page open in Time Machine when it can run
// the page (a live engine and a mounted project, since tabs belong to a
// project); otherwise the writer's browser opens them, and the status line
// says which happened.

async function openInTimeMachine(url: string) {
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  let live = false;
  if (project) {
    try {
      await window.AISystem6LazyLoader.ensureTimeMachineEngineModule();
      const engine = await (
        window.AISystem6TimeMachineEngines as
          | { detect?: () => Promise<{ kind?: string } | null | undefined> }
          | undefined
      )?.detect?.();
      live = !!engine && engine.kind !== "snapshot";
    } catch {
      live = false;
    }
  }
  if (!live) {
    openOutside(url);
    setStatus(tr(project ? "about_opened_outside_snapshot" : "about_opened_outside_no_project"));
    return "outside";
  }
  await window.AISystem6LazyLoader.ensureTimeMachineModule();
  window.openTimeMachineWindow();
  await timeMachineNavigate(url);
  return "time-machine";
}

function projectSiteUrl(): string {
  return currentLanguage === "zh" ? `${projectSite}/zh-CN` : projectSite;
}

// ---- The instrument --------------------------------------------------------

function versionText() {
  const info = {
    ...(typeof getAppBuildInfo === "function" ? getAppBuildInfo() : {}),
    ...(typeof appVersionInfo === "object" && appVersionInfo ? appVersionInfo : {}),
  };
  return {
    version: String(info.version || ""),
    build: String(info.build || ""),
    commit: String(info.sourceCommit || info.commit || "").slice(0, 12),
  };
}

function copyVersion() {
  const { version, build, commit } = versionText();
  const line = [`AI System 6 ${version}`, build && `Build ${build}`, commit && `commit ${commit}`, navigator.userAgent]
    .filter(Boolean)
    .join(" · ");
  const done = () => setStatus(tr("about_version_copied"));
  // No clipboard (an insecure origin has none) or a refused write: the line
  // goes on the status bar for the writer to copy by hand.
  const pending = navigator.clipboard?.writeText?.(line);
  if (pending) pending.then(done).catch(() => setStatus(line));
  else setStatus(line);
}

function receiptCounts() {
  const runReceipts = window.AISystem6RunReceipts as AboutRunReceipts | undefined;
  const receipts = (runReceipts?.queryReceipts?.({ limit: 100000 }) || []) as AboutRunReceiptFile[];
  const adopted = receipts.filter((file) => runReceipts?.isAdopted(file.runReceipt || {})).length;
  return { runs: receipts.length, adopted, left: receipts.length - adopted };
}

function modelLine(): string {
  const cloudReady =
    typeof cloudConfig !== "undefined" &&
    cloudConfig?.active &&
    (cloudConfig as { provider?: string }).provider &&
    typeof cloudCredentialReady === "function" &&
    cloudCredentialReady();
  if (cloudReady)
    return tr(
      "about_model_cloud",
      (cloudConfig as { model?: string }).model || (cloudConfig as { provider?: string }).provider || "",
    );
  const localModel = localModelState as { ready?: boolean; loaded?: boolean } | null | undefined;
  if (typeof localModelState !== "undefined" && (localModel?.ready || localModel?.loaded)) {
    return tr(
      "about_model_local",
      typeof getLocalModelDisplayName === "function" ? getLocalModelDisplayName() : "LM Studio",
    );
  }
  const context = window.AISystem6ProductContext?.snapshot?.();
  if (context?.provider?.route === "website" && context.quota?.state !== "exhausted") {
    const remaining = context.quota?.remainingSessionRequests;
    return Number.isFinite(remaining) ? tr("about_model_shared_left", remaining) : tr("about_model_shared");
  }
  if (context?.quota?.state === "exhausted") return tr("about_model_shared_spent");
  return tr("about_model_none");
}

function meterRow(labelKey: string, value: string, onOpen?: (() => void) | null): HTMLElement {
  const row = el("div", "about-meter-row");
  row.append(el("dt", "", tr(String(labelKey || ""))));
  const dd = el("dd");
  if (onOpen) {
    const link = button("", { className: "about-meter-link", label: value, onClick: onOpen });
    dd.append(link);
  } else {
    dd.textContent = value;
  }
  row.append(dd);
  return row;
}

function renderOverview(host: HTMLElement) {
  const { version, build } = versionText();
  const desktopProfile = typeof workspaceProfile !== "undefined" && workspaceProfile === workspaceProfileDesktop;

  const identity = el("header", "about-identity");
  identity.append(el("span", "about-mark", "6"));
  const words = el("div", "about-identity-words");
  words.append(el("h3", "about-name", "AI System 6"));
  const tagline = el("p", "about-tagline", tr(desktopProfile ? "about_finder_body" : "about_body"));
  tagline.dataset.i18n = desktopProfile ? "about_finder_body" : "about_body";
  words.append(tagline);
  const versionRow = el("p", "about-version");
  versionRow.append(el("span", "", [version, build && `Build ${build}`].filter(Boolean).join(" · ")));
  versionRow.append(button("about_copy_version", { className: "btn mini-btn", onClick: copyVersion }));
  words.append(versionRow);
  identity.append(words);
  host.append(identity);

  const meter = el("dl", "about-meter");
  const shell = !!window.tiny?.api;
  meter.append(
    meterRow("about_meter_words", tr(shell ? "about_meter_words_mac" : "about_meter_words_web"), () =>
      window.AISystem6Actions.handleAction("open-read-me"),
    ),
  );
  const files = (typeof chatFiles !== "undefined" ? chatFiles : []).filter(
    (file) => file?.artifactKind !== window.AISystem6RunReceipts?.artifactKind,
  ).length;
  const disks = typeof projects !== "undefined" ? projects.length : 0;
  meter.append(
    meterRow("about_meter_projects", tr("about_meter_projects_value", disks, files), () =>
      window.AISystem6WindowManager.openWindow("disk"),
    ),
  );
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  if (project) {
    const { runs, adopted, left } = receiptCounts();
    const openRecords =
      runs && typeof ensureRunReceiptsFolder === "function" && typeof openProjectFinderFolder === "function"
        ? () => {
            const folder = ensureRunReceiptsFolder();
            if (folder) {
              window.AISystem6WindowManager.openWindow("projects");
              openProjectFinderFolder(folder.id as string);
            }
          }
        : null;
    meter.append(meterRow("", tr("about_meter_ai_value", runs, adopted, left), openRecords));
    const lastRow = meter.lastChild as HTMLElement | null;
    const labelCell = lastRow?.firstChild as HTMLElement | null;
    if (labelCell) labelCell.textContent = tr("about_meter_ai", project.name || "");
  } else {
    meter.append(meterRow("about_meter_ai_none", tr("about_meter_ai_no_project")));
  }
  meter.append(meterRow("about_meter_model", modelLine()));
  host.append(meter);
  host.append(el("p", "about-fine", tr("about_meter_note")));

  host.append(filmCard());

  const places = el("div", "about-places");
  const site = button("about_place_site", { className: "btn", onClick: () => openInTimeMachine(projectSiteUrl()) });
  const notes = button("about_place_notes", { className: "btn", onClick: () => openInTimeMachine(releasesPage) });
  const source = button("about_place_source", { className: "btn", onClick: () => openOutside(repository) });
  places.append(site, notes, source);
  host.append(places);
  host.append(releaseNotesList());
  host.append(el("p", "about-fine", tr("about_license_line")));
}

// D1: this version's notes, at most eight, generated from the curated
// release notes (tooling/build-release-notes-content.mjs).
function releaseNotesList(): HTMLElement {
  const notes = window.AISystem6ReleaseNotes as AboutReleaseNotes | undefined;
  const wrap = el("details", "about-notes");
  const items = (notes?.[currentLanguage === "zh" ? "zh" : "en"] || notes?.en || []).slice(0, 8);
  if (!items.length) return el("span");
  wrap.append(el("summary", "", tr("about_notes_summary", notes?.version || "")));
  const list = el("ul", "about-notes-list");
  for (const line of items) list.append(el("li", "", line));
  wrap.append(list);
  return wrap;
}

// ---- Generated chapters ----------------------------------------------------

function chapterBlocks(id: string): AboutChapterBlock[] {
  const content = (window.AISystem6AboutChapters as AboutChaptersSource | undefined)?.chapters?.[id];
  const blocks = content?.[currentLanguage === "zh" ? "zh" : "en"] || content?.en || [];
  // An App Store shell leaves the GPL games out: their rows go, and so does a
  // heading left with nothing under it ("It also runs DOOM.").
  const leftOut = (window.AISystem6OptionalApps?.withheld || window.AISystem6NativeShell?.excludedApps || []).map(
    (app) => `open-${app}`,
  );
  if (!leftOut.length) return blocks;
  const kept = blocks.filter((block) => !(block.kind === "item" && !!block.open && leftOut.includes(block.open)));
  return kept.filter((block, index) => {
    if (block.kind !== "head") return true;
    const next = kept[index + 1];
    return next !== undefined && next.kind !== "head";
  });
}

function commandState(action: string) {
  const registry = typeof getApplicationCommandRegistry === "function" ? getApplicationCommandRegistry() : null;
  const entry = registry?.get?.(action);
  // A lazily admitted application (a game, a lab) registers its command when
  // its module first loads; handleAction loads it, so it is available here.
  const runtime = window.AISystem6Runtime as { getLazyCommand?(name: string): unknown } | undefined;
  const lazy = !entry && !!runtime?.getLazyCommand?.(action);
  const available = lazy || (!!entry && entry.isAvailable?.() !== false);
  const reason =
    available || typeof window.AISystem6BalloonHelp?.actionUnavailableReasonKey !== "function"
      ? ""
      : window.AISystem6BalloonHelp.actionUnavailableReasonKey(action);
  return { available, reason };
}

function openButton(action: string): HTMLButtonElement {
  const node = button("about_open", { className: "btn mini-btn", action });
  const { available, reason } = commandState(action);
  if (!available) {
    const reasonKey = reason || "balloon_disabled_menu_context";
    node.disabled = true;
    node.dataset.balloonHelpDisabled = reasonKey;
    node.title = tr(reasonKey);
  }
  return node;
}

// Blocks keep the site's order: a run of items shares one list, and a
// heading or lead between them starts the next.
function renderBlocks(host: HTMLElement, id: string) {
  let list: HTMLElement | null = null;
  for (const block of chapterBlocks(id)) {
    if (block.kind === "head") {
      list = null;
      host.append(el("h3", "about-chapter-head", block.text));
    } else if (block.kind === "lead") {
      list = null;
      host.append(el("p", "about-chapter-lead", block.text));
    } else if (block.kind === "item") {
      if (!list) {
        list = el("div", "about-items");
        host.append(list);
      }
      const item = el("div", "about-item");
      const words = el("div", "about-item-words");
      words.append(el("b", "", block.title));
      if (block.body) words.append(el("p", "", block.body));
      item.append(words);
      if (block.open) item.append(openButton(block.open));
      list.append(item);
    }
  }
}

// The route's eight stops under the site's "Eight places you can see": each
// opens the real window; a stop the current profile does not offer is grey
// and says why.
const routeStopActions: Array<[string, string]> = [
  ["project_disk", "open-project-disk"],
  ["file_floppy", "open-text-disk"],
  ["question_sheet", "open-question-sheet"],
  ["outline", "open-outline"],
  ["section_drafts", "open-section-drafts"],
  ["teachtext", "open-teachtext"],
  ["review_desk", "open-review-desk"],
  ["project_cd", "open-project-cd"],
];

function routeStops(): HTMLElement[] {
  const item = el("div", "about-item about-route");
  const words = el("div", "about-item-words");
  words.append(el("b", "", tr("about_route_title")));
  const row = el("div", "button-row about-route-stops");
  for (const [labelKey, action] of routeStopActions) {
    const stop = openButton(action);
    stop.textContent = tr(String(labelKey || ""));
    row.append(stop);
  }
  words.append(row);
  item.append(words);
  return [item];
}

// The 30-second tour is optional and needs the desk's own files; a page
// served from an offline cache cannot fetch them, so it says so instead of
// doing nothing.
function tourRow(): HTMLElement {
  const item = el("div", "about-item about-tour");
  const words = el("div", "about-item-words");
  words.append(el("b", "", tr("about_tour")), el("p", "", tr("about_tour_body")));
  item.append(words);
  const play = button("about_open", {
    className: "btn mini-btn",
    onClick: () => {
      if (navigator.onLine === false) {
        setStatus(tr("about_tour_offline"));
        play.title = tr("about_tour_offline");
        return;
      }
      window.AISystem6Actions.handleAction("play-teaser-demo");
    },
  });
  item.append(play);
  return item;
}

function themeRegistry(): AboutThemeRegistry | undefined {
  return window.AISystem6Theme as AboutThemeRegistry | undefined;
}

function appearanceGrid({ onPick }: { onPick?: ((id: string) => unknown) | undefined } = {}): HTMLElement {
  const theme = themeRegistry();
  const current = theme?.getCurrentTheme?.();
  const currentId = (typeof current === "object" ? current?.id : current) || "";
  const grid = el("div", "about-eras");
  for (const entry of theme?.getReleaseReadyThemes?.() || []) {
    const cell = document.createElement("button");
    cell.className = entry.id === currentId ? "about-era is-current" : "about-era";
    cell.type = "button";
    cell.dataset.aboutAppearance = entry.id;
    cell.setAttribute("aria-pressed", entry.id === currentId ? "true" : "false");
    cell.append(
      el("span", "about-era-name", tr(entry.labelKey) || entry.label),
      el("span", "about-era-year", String(entry.year || "")),
    );
    cell.addEventListener("click", () => pickAppearance(entry.id, onPick));
    grid.append(cell);
  }
  return grid;
}

// The same path as the Control Panel and the Appearance menu: switch and
// keep. "Switch back" remembers the appearance from before the first pick.
async function pickAppearance(id: string, onPick?: ((id: string) => unknown) | undefined) {
  const theme = themeRegistry();
  if (!theme?.applyTheme) return;
  const current = theme.getCurrentTheme?.();
  const before = (typeof current === "object" ? current?.id : current) || "";
  if (!appearanceBefore && before !== id) appearanceBefore = before;
  await theme.applyTheme(id);
  onPick?.(id);
  render();
}

function currentAppearanceLabel() {
  const theme = themeRegistry();
  const current = theme?.getCurrentTheme?.();
  const entry = typeof current === "object" ? current : theme?.getTheme?.(current);
  return entry ? { name: tr(entry.labelKey) || entry.label, year: entry.year } : { name: "", year: "" };
}

function renderEras(host: HTMLElement) {
  renderBlocks(host, "eras");
  host.append(appearanceGrid());
  const now = currentAppearanceLabel();
  const row = el("div", "about-era-now");
  row.append(el("span", "", tr("about_eras_now", now.name, now.year)));
  if (appearanceBefore) {
    const back = themeRegistry()?.getTheme?.(appearanceBefore);
    row.append(
      button("", {
        className: "btn mini-btn",
        label: tr("about_eras_back", back ? tr(back.labelKey) || back.label : appearanceBefore),
        onClick: async () => {
          const target = appearanceBefore;
          appearanceBefore = "";
          await themeRegistry()?.applyTheme?.(target);
          render();
        },
      }),
    );
  }
  host.append(row);
}

function renderChapter(id: string, host: HTMLElement) {
  host.replaceChildren();
  if (id === "overview") renderOverview(host);
  else if (id === "eras") renderEras(host);
  else {
    renderBlocks(host, id);
    if (id === "desk") {
      const list = el("div", "about-items");
      list.append(...routeStops(), tourRow());
      host.append(list);
    }
  }
}

function showChapter(id: string) {
  if (!chapterIds.includes(id)) id = "overview";
  if (face !== id && filmOpen) {
    filmOpen = false;
    aboutWindow()?.classList.remove("is-film-open");
  }
  face = id;
  render();
}

// ---- First time here ---------------------------------------------------------

function modelCanAsk(): AboutModelAskState {
  if (typeof clioTalkModelReady === "function" && clioTalkModelReady()) return { ok: true };
  const context = window.AISystem6ProductContext?.snapshot?.();
  if (context?.provider?.route === "website" && context.quota?.state !== "exhausted") return { ok: true };
  if (context?.quota?.state === "exhausted") return { ok: false, reason: "about_door_ask_spent" };
  return { ok: false, reason: "about_door_ask_no_model" };
}

// The line lands as a note in Stickies, which is what Note Pad became.
function landLineOnNotePad(text: string) {
  return window.AISystem6LazyLoader.ensureTodoDaModule().then(() =>
    (window.AISystem6Stickies as AboutStickiesApi | undefined)?.add({ text }),
  );
}

async function lineToQuickDraft() {
  await window.AISystem6LazyLoader.ensureQuickDraftModule();
  await (window.AISystem6QuickDraft as AboutQuickDraftApi | undefined)?.open?.();
  // The line joins whatever is already on the paper; nothing is replaced.
  const runtime = window.AISystem6QuickDraftRuntime as AboutQuickDraftRuntime | undefined;
  const body = String(
    runtime?.refs?.draft?.value || runtime?.activeProjectQuickDraft?.({ create: false })?.record?.workspace?.body || "",
  );
  if (body.includes(keptLine)) return;
  const next = body.trim() ? `${body}\n\n${keptLine}` : keptLine;
  if (!runtime?.saveQuickDraft?.({ workspace: { body: next } })) return;
  if (runtime.refs?.draft) runtime.refs.draft.value = next;
  (window.AISystem6QuickDraft as AboutQuickDraftApi | undefined)?.render?.();
}

// Clio only asks: the composer is filled, never sent.
async function lineToClio() {
  await window.AISystem6WindowManager.openWindow("assistant");
  if (!promptInput) return;
  promptInput.value = tr("about_door_ask_prompt", keptLine);
  promptInput.dispatchEvent(new Event("input", { bubbles: true }));
  promptInput.focus();
}

async function finishDoor(door: string) {
  doorResult = door;
  if (typeof window.AISystem6WriterGuide?.completeClioOnboarding === "function")
    await window.AISystem6WriterGuide.completeClioOnboarding(`about-${door}`);
  if (aboutStartup.show !== false) {
    assignAboutStartup({ ...aboutStartup, show: false });
    window.AISystem6DeskState.saveDeskState();
  }
}

function door(id: string, titleKey: string, bodyKey: string): HTMLElement {
  const node = el("section", "about-door");
  node.dataset.aboutDoor = id;
  node.append(el("h4", "about-door-title", tr(titleKey)), el("p", "about-door-body", tr(bodyKey)));
  return node;
}

function renderDoorResult(host: HTMLElement) {
  const card = el("div", "about-door-result");
  card.setAttribute("role", "status");
  if (doorResult === "mac") {
    const now = currentAppearanceLabel();
    card.append(
      el("p", "about-result-head", tr("about_result_mac", now.year, now.name)),
      el("p", "", tr("about_result_mac_body")),
    );
    const row = el("div", "button-row");
    row.append(
      button("about_result_mac_again", {
        onClick: () => {
          doorResult = null;
          render();
        },
      }),
      button("ok", { className: "btn default", onClick: () => window.AISystem6WindowManager.closeWindow("about") }),
    );
    card.append(row);
  } else if (doorResult === "line") {
    card.append(el("p", "about-result-head", tr("about_result_line")), el("p", "", tr("about_result_line_body")));
    const row = el("div", "button-row about-result-actions");
    row.append(
      button("about_result_line_open", { onClick: () => window.AISystem6Actions.handleAction("open-note-pad") }),
      button("about_result_line_draft", { onClick: () => lineToQuickDraft() }),
    );
    const ask = button("about_result_line_ask", { onClick: () => lineToClio() });
    const can = modelCanAsk();
    if (!can.ok) {
      ask.disabled = true;
      ask.dataset.balloonHelpDisabled = can.reason;
      row.append(ask, el("p", "about-fine", tr(can.reason)));
    } else {
      row.append(ask);
    }
    card.append(row);
  }
  host.append(card);
}

function renderFirst(host: HTMLElement) {
  host.replaceChildren();
  const identity = el("header", "about-identity");
  identity.append(el("span", "about-mark", "6"));
  const words = el("div", "about-identity-words");
  words.append(el("h3", "about-name", "AI System 6"), el("p", "about-tagline", tr("about_first_tagline")));
  identity.append(words);
  host.append(identity);

  if (doorResult === "mac" || doorResult === "line") {
    renderDoorResult(host);
  } else {
    const doors = el("div", "about-doors");
    const mac = door("mac", "about_door_mac", "about_door_mac_body");
    mac.append(appearanceGrid({ onPick: () => finishDoor("mac") }));
    const line = door("line", "about_door_line", "about_door_line_body");
    const field = document.createElement("textarea");
    field.className = "about-line";
    field.rows = 3;
    field.maxLength = 2000;
    field.placeholder = tr("about_door_line_placeholder");
    field.setAttribute("aria-label", tr("about_door_line"));
    field.dataset.dictation = "off";
    field.value = lineDraft;
    const keep = button("about_door_line_keep", { className: "btn default" });
    keep.disabled = !lineDraft.trim();
    field.addEventListener("input", () => {
      lineDraft = field.value;
      keep.disabled = !field.value.trim();
    });
    keep.addEventListener("click", async () => {
      const text = field.value.trim();
      if (!text) return;
      keptLine = text;
      lineDraft = "";
      landLineOnNotePad(text);
      await finishDoor("line");
      render();
    });
    line.append(field, keep);
    const film = door("film", "about_door_film", "about_door_film_body");
    film.append(filmCard({ credits: false }));
    // The same shelf the README's /go/disks link opens, so a first-time
    // visitor meets a finished piece without finding the Finder first. The
    // peek window is read-only; a copy is one button away inside it.
    const disk = door("disk", "about_door_disk", "about_door_disk_body");
    disk.append(
      button("about_door_disk_open", {
        className: "btn default",
        onClick: async () => {
          await finishDoor("disk");
          await window.AISystem6Actions.handleAction("open-demo-disks-latest");
        },
      }),
    );
    doors.append(mac, line, film, disk);
    host.append(doors);
    if (filmOpen) host.append(creditsRow({ expanded: true }));
  }

  const footer = el("footer", "about-first-footer");
  const label = el("label", "about-startup");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = aboutStartup.show === true || (aboutStartup.show === null && !clioOnboardingCompleted);
  box.addEventListener("change", () => {
    assignAboutStartup({ ...aboutStartup, show: box.checked });
    window.AISystem6DeskState.saveDeskState();
  });
  label.append(box, document.createTextNode(` ${tr("about_show_at_startup")}`));
  footer.append(
    label,
    button("about_book", { className: "btn", onClick: () => showChapter("overview") }),
    button("about_look_around", {
      className: "btn",
      onClick: () => window.AISystem6WindowManager.closeWindow("about"),
    }),
  );
  host.append(footer);
}

// ---- Render --------------------------------------------------------------

function render() {
  const win = aboutWindow();
  if (!win) return;
  const first = win.querySelector<HTMLElement>('[data-about-face="first"]');
  const book = win.querySelector<HTMLElement>('[data-about-face="book"]');
  if (!first || !book) return;
  // The line field is a typing surface (template §4) and the first face is
  // rebuilt whole: while an input method composes in it, the repaint waits
  // and runs once, when the field loses focus.
  if (holdForComposition(first, render)) return;
  const title = win.querySelector<HTMLElement>("#about-title");
  const desktopProfile = typeof workspaceProfile !== "undefined" && workspaceProfile === workspaceProfileDesktop;
  const titleKey = face !== "first" && desktopProfile ? "about_finder" : "about_menu";
  if (title) {
    // The menu row's ellipsis promises a window; the window's own title
    // does not repeat it.
    title.removeAttribute("data-i18n");
    title.textContent = String(tr(titleKey)).replace(/…$/, "");
  }
  win.classList.toggle("is-first-face", face === "first");
  first.hidden = face !== "first";
  book.hidden = face === "first";
  if (face === "first") {
    renderFirst(first);
    return;
  }
  for (const tab of win.querySelectorAll<HTMLElement>("[data-about-chapter]")) {
    const active = tab.dataset.aboutChapter === face;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
    tab.tabIndex = active ? 0 : -1;
  }
  const panel = win.querySelector<HTMLElement>("#about-chapter");
  if (!panel) return;
  panel.setAttribute("aria-labelledby", `about-tab-${face}`);
  renderChapter(face, panel);
}

async function open({
  face: nextFace = "",
  play = false,
  startup = false,
}: {
  face?: string;
  play?: boolean;
  startup?: boolean;
} = {}) {
  buildAboutWindow();
  const requested = nextFace || (face === "first" ? "overview" : face);
  if (requested !== "first" && !chapterIds.includes(requested)) face = "overview";
  else face = requested;
  if (face === "first") doorResult = null;
  if (startup) {
    shownAtStartup = true;
    assignAboutStartup({ ...aboutStartup, shows: aboutStartup.shows + 1 });
    window.AISystem6DeskState.saveDeskState();
  }
  starRequest = null;
  fetchStarCount();
  render();
  await window.AISystem6WindowManager.openWindow("about");
  // The first face is the only thing on a new desk; it stands in the middle.
  if (face === "first" && typeof placeCenteredSystemWindow === "function") placeCenteredSystemWindow(aboutWindow());
  if (play) playFilm();
  return true;
}

// window.AISystem6WindowManager.closeWindow("about") calls this before the window hides.
async function closing() {
  if (filmOpen) {
    filmOpen = false;
    aboutWindow()?.classList.remove("is-film-open");
    const frames = aboutWindow()?.querySelectorAll(".about-film-frame") || [];
    for (const frame of frames) frame.remove();
  }
  // A second startup showing closed without a door is the last one.
  if (
    face === "first" &&
    shownAtStartup &&
    !clioOnboardingCompleted &&
    aboutStartup.shows >= 2 &&
    aboutStartup.show === null
  ) {
    await window.AISystem6WriterGuide.completeClioOnboarding("seen-twice");
  }
  shownAtStartup = false;
}

export function installAboutWindow(): void {
  if (window.AISystem6AboutLoaded) return;
  buildAboutWindow();
  Object.assign(window, {
    AISystem6About: Object.freeze({
      open,
      render,
      closing,
      playFilm: () => open({ face: "overview", play: true }),
      openProjectSite: () => openInTimeMachine(projectSiteUrl()),
      openReleaseNotes: () => openInTimeMachine(releasesPage),
    }),
  });
  window.AISystem6AboutLoaded = true;
}
