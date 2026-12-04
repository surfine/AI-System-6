// The Time Machine window, whole: the navigation row's state, the address and
// date controls, the archive calendar, the source rail over the project's visit
// tabs, history, loading / status / provenance, home and the web / reading view
// switches, the title, the window's session and its command table (stack plan
// P3; method in internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// Time Machine is a lazy window: its classic module (features/time-machine.js)
// is summoned on first use, after its engine (time-machine-engine.js). This
// window installs when that module loads -- time-machine.js calls
// window.AISystem6DeskIslands.installTimeMachineWindow() and
// attachTimeMachineWindow() at install time; the loader in core/config.js
// brings the islands bundle in first.
//
// What it does not own, and why it stays classic:
//   - the navigation pipeline: timeMachineNavigate, timeMachineFetchJson, the
//     archive request and the live-engine extraction. It fetches, sanitises and
//     applies a page, and it is where the opaque sandbox and the server's
//     render document live;
//   - the preservation links (Wayback / archive.today), the clip / translate /
//     DocMap / manuscript handoffs and open-in-browser / clear-data / ad
//     blocking: commands that hand the writer's material to another
//     application or the model;
//   - the shared `var`s the pipeline keeps: currentTimeMachinePage (window
//     manager and chat-messages read it), currentTimeMachineRequest,
//     currentTimeMachineView and currentTimeMachineClipCount -- the window
//     reads and writes them by bare name (../../classic-desk.d.ts);
//   - the read-only second-window view (time-machine-instances.js): it only
//     calls the name installed here.

import { type ComponentChild, h } from "preact";
import { activeProjectId } from "../../../../app.ts";
import { refreshAskBar, registerAskBarSource } from "../../../core/ask-bar.ts";
import { markGrayAffordance } from "../../../core/balloon-help.ts";
import { tr } from "../../../core/config.ts";
import { type DocMapReadiness, syncDocMapEntryButton } from "../../../core/docmap-entry.ts";
import { markdownToSystemHtml } from "../../../core/markdown.ts";
import { clearStatus, setStatus } from "../../../core/persistence-status.ts";
import {
  activeDocumentTabKey,
  documentTabInstanceOfRail,
  getActiveDocumentTab,
  getActiveProject,
  getDocumentTabs,
  getWindowDocumentTabs,
  moveDocumentTab,
  removeDocumentTab,
  renderTdiTabStrip,
  setActiveDocumentTab,
  setupTdiRailResize,
  stampChanged,
  upsertDocumentTab,
} from "../../../features/project-disk.ts";
import { composingIn } from "../../composition.ts";
import { StatusCell } from "../../islands/status-cell.tsx";
import { drawInto } from "../../slot.ts";
import {
  timeMachineCalendarDate,
  timeMachineCalendarDateKey,
  timeMachineCalendarDateLabel,
  timeMachineCalendarDayData,
  timeMachineCalendarLocale,
  timeMachineCanonicalProvider,
  timeMachineCapturedDayLabel,
  timeMachineCapturedLabel,
  timeMachineNormalizeAddress,
  timeMachineProviderLabel,
  timeMachineToday,
  timeMachineUnwrapArchiveUrl,
  timeMachineWaybackCapturedAt,
} from "./model.ts";
import { TimeMachineEmptyReaderView } from "./view.tsx";

// The reader pane is the same element across pages, and the classic code
// replaced its empty note with innerHTML; a serial makes every draw a new one.
let timeMachineDrawSerial = 0;

function drawFresh(container: Element, name: string, view: ComponentChild): void {
  timeMachineDrawSerial += 1;
  drawInto(container, `${name}:${timeMachineDrawSerial}`, view);
}

type CalendarDay = { date: string; count?: number; timestamp?: string };
type CalendarYear = { year: number; count?: number; months?: number[] };
type CalendarTimeline = {
  firstCapturedAt?: string;
  lastCapturedAt?: string;
  totalCaptures?: number;
  years?: CalendarYear[];
} | null;

interface VisitEntry {
  url: string;
  targetDate?: string;
  archiveEnabled?: boolean;
  providerPreference?: string;
  capture?: Record<string, unknown> | null;
  [field: string]: unknown;
}

interface TimeMachineTabState {
  address?: string;
  archiveEnabled?: boolean;
  targetDate?: string;
  providerPreference?: string;
  history?: VisitEntry[];
  historyIndex?: number;
  viewMode?: string;
  page?: Record<string, unknown> | null;
  readerScrollTop?: number;
  [field: string]: unknown;
}

function drawCell(el: Element | null, cell: string, text: string): void {
  if (!el) return;
  drawInto(el, `timeMachine:${cell}`, h(StatusCell, { text }));
}

export function timeMachineMarkGray(control: Element | null, blocked: boolean, reasonKey?: string): void {
  if (!control) return;
  if (typeof markGrayAffordance === "function") {
    markGrayAffordance(control, blocked, reasonKey);
    return;
  }
  (control as HTMLElement & { disabled: boolean }).disabled = Boolean(blocked);
  if (blocked && reasonKey) (control as HTMLElement).dataset.balloonHelpDisabled = reasonKey;
  else delete (control as HTMLElement).dataset.balloonHelpDisabled;
}

// --- The window's own state -------------------------------------------------------

let timeMachineLaunchPrepared = false;
let timeMachineReceiptTimer = 0;
let timeMachineCalendarRequest: AbortController | null = null;
let timeMachineCalendarUrl = "";
let timeMachineCalendarTimeline: CalendarTimeline = null;
let timeMachineCalendarDaysByYear: Record<string, CalendarDay[]> = Object.create(null);
let timeMachineCalendarDisplayDate: Date | null = null;

export function timeMachineEffectiveProvider(): string {
  const actual = timeMachineCanonicalProvider(currentTimeMachinePage?.archive?.provider);
  if (actual) return actual;
  const tabPreference = timeMachineCanonicalProvider(
    (activeTimeMachineTab()?.state as TimeMachineTabState | undefined)?.providerPreference,
  );
  if (tabPreference) return tabPreference;
  return timeMachineCanonicalProvider(timeMachineProviderInput?.value) || "wayback";
}

export function timeMachineUpdateSourceSwitch(provider: unknown = ""): void {
  if (!timeMachineSourceSwitchButton || !timeMachineSourceLabelEl) return;
  const current = timeMachineCanonicalProvider(provider) || timeMachineEffectiveProvider();
  const next = current === "wayback" ? "archive-is" : "wayback";
  timeMachineSourceLabelEl.textContent = timeMachineProviderLabel(current);
  const switchLabel = tr("time_machine_switch_to_source", timeMachineProviderLabel(next));
  timeMachineSourceSwitchButton.setAttribute("aria-label", switchLabel);
  timeMachineSourceSwitchButton.title = switchLabel;
  timeMachineMarkGray(
    timeMachineSourceSwitchButton,
    !timeMachineEnabledInput?.checked || !timeMachineAddressInput?.value?.trim(),
    "time_machine_switch_source",
  );
}

// --- The archive calendar ---------------------------------------------------------------

function timeMachineCalendarAddress(): string {
  try {
    return timeMachineNormalizeAddress(timeMachineAddressInput?.value || "");
  } catch {
    return "";
  }
}

function timeMachineCalendarTimelineMatchesAddress(): boolean {
  return Boolean(timeMachineCalendarTimeline) && timeMachineCalendarUrl === timeMachineCalendarAddress();
}

export function timeMachineRenderCalendarSummary(): void {
  if (!timeMachineDateRangeEl || !timeMachineDateCountEl) return;
  const address = timeMachineCalendarAddress();
  const timeline = timeMachineCalendarTimelineMatchesAddress() ? timeMachineCalendarTimeline : null;
  if (!address) {
    timeMachineDateRangeEl.textContent = tr("time_machine_calendar_enter_url");
    timeMachineDateCountEl.textContent = "";
    return;
  }
  if (!timeline?.firstCapturedAt || !timeline?.lastCapturedAt) {
    timeMachineDateRangeEl.textContent = tr("time_machine_calendar_open_to_query");
    timeMachineDateCountEl.textContent = "";
    return;
  }
  timeMachineDateRangeEl.textContent = tr(
    "time_machine_date_range_actual",
    timeMachineCalendarDateLabel(timeline.firstCapturedAt),
    timeMachineCalendarDateLabel(timeline.lastCapturedAt),
  );
  timeMachineDateCountEl.textContent = tr(
    "time_machine_saved_times",
    new Intl.NumberFormat(timeMachineCalendarLocale()).format(timeline.totalCaptures || 0),
  );
}

export function timeMachineUpdateDateRange(): void {
  if (!timeMachineDateInput) return;
  timeMachineDateInput.max = timeMachineToday();
  const timeline = timeMachineCalendarTimelineMatchesAddress() ? timeMachineCalendarTimeline : null;
  if (timeline?.firstCapturedAt) {
    timeMachineDateInput.min = timeline.firstCapturedAt.slice(0, 10);
  } else {
    timeMachineDateInput.removeAttribute("min");
  }
  if (timeline?.lastCapturedAt) {
    timeMachineDateInput.max = [timeMachineToday(), timeline.lastCapturedAt.slice(0, 10)].sort()[0] as string;
  }
  timeMachineRenderCalendarSummary();
}

export function timeMachineSetCalendarStatus(message: string = "", kind: string = ""): void {
  if (!timeMachineCalendarStatusEl) return;
  timeMachineCalendarStatusEl.textContent = message;
  timeMachineCalendarStatusEl.dataset.kind = kind;
  timeMachineCalendarStatusEl.hidden = !message;
}

export function timeMachineRenderCalendarWeekdays(): void {
  if (!timeMachineCalendarWeekdaysEl) return;
  timeMachineCalendarWeekdaysEl.replaceChildren();
  const formatter = new Intl.DateTimeFormat(timeMachineCalendarLocale(), { weekday: "short", timeZone: "UTC" });
  for (let day = 7; day < 14; day += 1) {
    const label = document.createElement("span");
    label.textContent = formatter.format(new Date(Date.UTC(2024, 0, day)));
    timeMachineCalendarWeekdaysEl.append(label);
  }
}

export function timeMachineRenderYearStrip(): void {
  if (!timeMachineYearStripEl) return;
  timeMachineYearStripEl.replaceChildren();
  const years = timeMachineCalendarTimelineMatchesAddress() ? timeMachineCalendarTimeline?.years || [] : [];
  if (!years.length) {
    timeMachineYearStripEl.hidden = true;
    return;
  }
  timeMachineYearStripEl.hidden = false;
  const activeYear = timeMachineCalendarDisplayDate?.getUTCFullYear();
  const maxCount = Math.max(...years.map((entry) => entry.count || 0), 1);
  years.forEach((entry, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "time-machine-year";
    if (entry.year === activeYear) button.classList.add("is-selected");
    if (index === 0 || index === years.length - 1 || entry.year % 5 === 0) button.classList.add("is-labeled");
    button.dataset.year = String(entry.year);
    button.style.setProperty(
      "--capture-intensity",
      `${Math.round(Math.max(0.06, (entry.count || 0) / maxCount) * 100)}%`,
    );
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", String(entry.year === activeYear));
    button.setAttribute("aria-label", tr("time_machine_year_captures", entry.year, entry.count));
    button.title = tr("time_machine_year_captures", entry.year, entry.count);
    const bar = document.createElement("span");
    bar.className = "time-machine-year-bar";
    const label = document.createElement("span");
    label.className = "time-machine-year-label";
    label.textContent = String(entry.year);
    button.append(bar, label);
    button.addEventListener("click", () => {
      const months = entry.months?.length ? entry.months : Array(12).fill(0);
      const busiest = months.indexOf(Math.max(...months));
      timeMachineCalendarDisplayDate = new Date(Date.UTC(entry.year, Math.max(0, busiest), 1));
      timeMachineLoadArchiveCalendar(entry.year);
    });
    timeMachineYearStripEl?.append(button);
  });
}

export function timeMachineChooseCalendarDate(date: string, dayData: CalendarDay | null = null): void {
  if (!timeMachineDateInput) return;
  timeMachineDateInput.value = date;
  captureActiveTimeMachineTabState();
  timeMachineSetDatePopover(false);
  const address = timeMachineCalendarAddress();
  if (!timeMachineEnabledInput?.checked || !address) return;
  if (dayData?.timestamp) {
    const timestamp = String(dayData.timestamp);
    const capturedAt = timeMachineWaybackCapturedAt(`https://web.archive.org/web/${timestamp}/${address}`);
    timeMachineNavigate(address, {
      capture: {
        provider: "wayback",
        originalUrl: address,
        snapshotUrl: `https://web.archive.org/web/${timestamp}/${address}`,
        browseUrl: `https://web.archive.org/web/${timestamp}id_/${address}`,
        capturedAt,
      },
    });
    return;
  }
  timeMachineNavigate(address);
}

export function timeMachineRenderMonthCalendar(): void {
  if (!timeMachineCalendarGridEl || !timeMachineCalendarMonthEl) return;
  const displayDate =
    timeMachineCalendarDisplayDate ||
    timeMachineCalendarDate(timeMachineDateInput?.value) ||
    timeMachineCalendarDate(timeMachineToday());
  if (!displayDate) return;
  timeMachineCalendarDisplayDate = displayDate;
  const year = displayDate.getUTCFullYear();
  const month = displayDate.getUTCMonth();
  timeMachineCalendarMonthEl.textContent = new Intl.DateTimeFormat(timeMachineCalendarLocale(), {
    year: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(displayDate);
  timeMachineCalendarGridEl.replaceChildren();
  const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const dayCount = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const monthDays = (timeMachineCalendarDaysByYear[String(year)] || []).filter(
    (entry) => Number(entry.date.slice(5, 7)) === month + 1,
  );
  const maxCount = Math.max(...monthDays.map((entry) => entry.count || 0), 1);
  const timeline = timeMachineCalendarTimelineMatchesAddress() ? timeMachineCalendarTimeline : null;
  const firstAvailable = String(timeline?.firstCapturedAt || "").slice(0, 10);
  const lastAvailable = String(timeline?.lastCapturedAt || "").slice(0, 10);
  for (let index = 0; index < firstWeekday; index += 1) {
    const blank = document.createElement("span");
    blank.className = "time-machine-calendar-blank";
    blank.setAttribute("aria-hidden", "true");
    timeMachineCalendarGridEl.append(blank);
  }
  for (let day = 1; day <= dayCount; day += 1) {
    const date = timeMachineCalendarDateKey(year, month, day);
    const dayData = timeMachineCalendarDayData(timeMachineCalendarDaysByYear, year, date);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "time-machine-calendar-day";
    button.dataset.date = date;
    if (date === timeMachineDateInput?.value) button.classList.add("is-selected");
    if (dayData) {
      button.classList.add("has-captures");
      button.dataset.density = String(Math.max(1, Math.ceil(((dayData.count || 0) / maxCount) * 4)));
    }
    const outsideRange =
      !timeline ||
      Boolean(firstAvailable && date < firstAvailable) ||
      Boolean(lastAvailable && date > lastAvailable) ||
      date > timeMachineToday();
    timeMachineMarkGray(button, outsideRange, "balloon_time_machine_day_outside");
    const number = document.createElement("span");
    number.textContent = String(day);
    button.append(number);
    if (dayData) {
      const count = document.createElement("small");
      count.textContent = String(dayData.count);
      button.append(count);
    }
    const accessibleLabel = dayData
      ? tr("time_machine_day_captures", timeMachineCalendarDateLabel(date), dayData.count)
      : tr("time_machine_day_nearest", timeMachineCalendarDateLabel(date));
    button.setAttribute("aria-label", accessibleLabel);
    button.title = accessibleLabel;
    button.addEventListener("click", () => timeMachineChooseCalendarDate(date, dayData));
    timeMachineCalendarGridEl.append(button);
  }
  const occupied = firstWeekday + dayCount;
  const trailing = (7 - (occupied % 7)) % 7;
  for (let index = 0; index < trailing; index += 1) {
    const blank = document.createElement("span");
    blank.className = "time-machine-calendar-blank";
    blank.setAttribute("aria-hidden", "true");
    timeMachineCalendarGridEl.append(blank);
  }
  if (timeMachineCalendarPreviousButton) {
    timeMachineMarkGray(
      timeMachineCalendarPreviousButton,
      !timeline ||
        Boolean(firstAvailable && timeMachineCalendarDateKey(year, month, 1) <= `${firstAvailable.slice(0, 8)}01`),
      "balloon_time_machine_calendar",
    );
  }
  if (timeMachineCalendarNextButton) {
    timeMachineMarkGray(
      timeMachineCalendarNextButton,
      !timeline ||
        Boolean(lastAvailable && timeMachineCalendarDateKey(year, month, 1) >= `${lastAvailable.slice(0, 8)}01`),
      "balloon_time_machine_calendar",
    );
  }
}

export function timeMachineRenderArchiveCalendar(): void {
  timeMachineRenderCalendarSummary();
  timeMachineRenderCalendarWeekdays();
  timeMachineRenderYearStrip();
  timeMachineRenderMonthCalendar();
}

export async function timeMachineLoadArchiveCalendar(year: number = 0): Promise<boolean> {
  const address = timeMachineCalendarAddress();
  if (!address) {
    timeMachineCalendarUrl = "";
    timeMachineCalendarTimeline = null;
    timeMachineCalendarDaysByYear = Object.create(null);
    timeMachineSetCalendarStatus("");
    timeMachineRenderArchiveCalendar();
    return false;
  }
  const selectedDate =
    timeMachineCalendarDisplayDate ||
    timeMachineCalendarDate(timeMachineDateInput?.value) ||
    timeMachineCalendarDate(timeMachineToday());
  const selectedYear = Number(year || selectedDate?.getUTCFullYear() || new Date().getUTCFullYear());
  if (timeMachineCalendarUrl !== address) {
    timeMachineCalendarRequest?.abort();
    timeMachineCalendarUrl = address;
    timeMachineCalendarTimeline = null;
    timeMachineCalendarDaysByYear = Object.create(null);
  }
  if (timeMachineCalendarTimeline && timeMachineCalendarDaysByYear[String(selectedYear)]) {
    timeMachineRenderArchiveCalendar();
    return true;
  }
  timeMachineCalendarRequest?.abort();
  const controller = new AbortController();
  timeMachineCalendarRequest = controller;
  timeMachineSetCalendarStatus(tr("time_machine_calendar_loading"));
  try {
    const params = new URLSearchParams({ url: address, year: String(selectedYear) });
    const result = (await timeMachineFetchJson("calendar", params, controller.signal)) as {
      timeline?: CalendarTimeline;
      days?: CalendarDay[];
      timelineError?: string;
      calendarError?: string;
    };
    if (controller.signal.aborted) return false;
    if (result.timeline) timeMachineCalendarTimeline = result.timeline;
    timeMachineCalendarDaysByYear[String(selectedYear)] = result.days || [];
    const first = String(timeMachineCalendarTimeline?.firstCapturedAt || "").slice(0, 10);
    const last = String(timeMachineCalendarTimeline?.lastCapturedAt || "").slice(0, 10);
    const selectedKey = timeMachineDateInput?.value || "";
    if (first && last && (!selectedKey || selectedKey < first || selectedKey > last)) {
      timeMachineCalendarDisplayDate = timeMachineCalendarDate(last);
    }
    timeMachineUpdateDateRange();
    timeMachineSetCalendarStatus(
      result.timelineError || result.calendarError ? tr("time_machine_calendar_partial") : "",
    );
    timeMachineRenderArchiveCalendar();
    return true;
  } catch (error) {
    if ((error as { name?: string } | null)?.name === "AbortError") return false;
    timeMachineSetCalendarStatus(tr("time_machine_calendar_error"), "error");
    timeMachineRenderArchiveCalendar();
    return false;
  } finally {
    if (timeMachineCalendarRequest === controller) timeMachineCalendarRequest = null;
  }
}

export function timeMachineShiftCalendarMonth(delta: number): void {
  const current =
    timeMachineCalendarDisplayDate ||
    timeMachineCalendarDate(timeMachineDateInput?.value) ||
    timeMachineCalendarDate(timeMachineToday());
  if (!current) return;
  timeMachineCalendarDisplayDate = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + delta, 1));
  timeMachineLoadArchiveCalendar(timeMachineCalendarDisplayDate.getUTCFullYear());
}

export function timeMachineSetDatePopover(open: boolean): void {
  if (!timeMachineDatePopover || !timeMachineCalendarButton) return;
  const visible = Boolean(open);
  timeMachineDatePopover.hidden = !visible;
  timeMachineCalendarButton.setAttribute("aria-expanded", String(visible));
  if (visible) {
    timeMachineCalendarDisplayDate =
      timeMachineCalendarDate(timeMachineDateInput?.value) || timeMachineCalendarDate(timeMachineToday());
    timeMachineRenderArchiveCalendar();
    timeMachineLoadArchiveCalendar();
    timeMachineCalendarPreviousButton?.focus();
  } else {
    timeMachineCalendarRequest?.abort();
  }
}

// --- The title and the desk bar ---------------------------------------------------------

export function timeMachineUpdateWindowTitle(
  page: { title?: string; reader?: { title?: string } | null } | null = null,
  archive: { capturedAt?: string } | null = null,
  targetDate: string = "",
  live: boolean = false,
): void {
  if (!timeMachineTitleEl) return;
  const appTitle = tr("time_machine");
  const pageTitle = page?.title || page?.reader?.title || "";
  const timeContext = archive ? timeMachineCapturedDayLabel(archive.capturedAt) : targetDate;
  const documentContext = [timeContext, pageTitle].filter(Boolean).join(" · ");
  timeMachineTitleEl.dataset.i18n = "time_machine";
  drawCell(timeMachineTitleEl, "title", String(appTitle));
  timeMachineTitleEl.title = documentContext ? `${appTitle} — ${documentContext}` : appTitle;
}

export function timeMachineSetStatus(message: string, options: { error?: boolean } | string = {}): void {
  if (!message) return;
  const isError = typeof options === "object" && options.error === true;
  const idle = String(message).trim() === String(tr("ready") || "").trim();
  if (timeMachineProvenanceEl) {
    window.clearTimeout(timeMachineReceiptTimer);
    if (idle) {
      renderTimeMachineProvenance();
    } else {
      timeMachineProvenanceEl.textContent = message;
      timeMachineProvenanceEl.classList.add("is-receipt");
      timeMachineProvenanceEl.classList.toggle("is-error", isError);
      timeMachineReceiptTimer = window.setTimeout(renderTimeMachineProvenance, 6000);
    }
  }
  if (idle) {
    if (typeof clearStatus === "function") clearStatus();
  } else if (typeof setStatus === "function") {
    setStatus(message, isError ? { notify: true } : {});
  }
}

export function renderTimeMachineProvenance(): void {
  if (!timeMachineProvenanceEl) return;
  window.clearTimeout(timeMachineReceiptTimer);
  timeMachineProvenanceEl.classList.remove("is-receipt", "is-error");
  const page = currentTimeMachinePage;
  if (!page) {
    timeMachineProvenanceEl.textContent = "";
    return;
  }
  timeMachineProvenanceEl.textContent = page.archive
    ? timeMachineProviderLabel(page.archive.provider)
    : page.engine === "web"
      ? tr("time_machine_live_relayed")
      : page.engine === "native"
        ? tr("time_machine_live")
        : tr("time_machine_live_snapshot");
}

export function timeMachineSetLoading(active: boolean, message: string = ""): void {
  if (timeMachineLoadingEl) {
    timeMachineLoadingEl.hidden = !active;
    if (message) timeMachineLoadingEl.textContent = message;
  }
  timeMachineMarkGray(timeMachineStopButton, !active, "balloon_time_machine_stop");
  if (active) document.body.classList.add("is-busy");
  else document.body.classList.remove("is-busy");
}

// --- Tabs ---------------------------------------------------------------------------------

export function activeTimeMachineTab(project: ProjectRecord | null = getActiveProject()): ProjectDocumentTab | null {
  return typeof getActiveDocumentTab === "function" ? getActiveDocumentTab("timeMachine", project) : null;
}

export function getTimeMachineTabs(project: ProjectRecord | null = getActiveProject()): ProjectDocumentTab[] {
  return typeof getDocumentTabs === "function" ? getDocumentTabs("timeMachine", project) : [];
}

export function createTimeMachineTab(
  options: {
    title?: string;
    url?: string;
    archiveEnabled?: boolean;
    targetDate?: string;
    providerPreference?: string;
  } = {},
): ProjectDocumentTab | null {
  const project = getActiveProject();
  if (!project) return null;
  const tab = upsertDocumentTab(
    "timeMachine",
    "web_navigation",
    {
      title: options.title || tr("time_machine_new_tab"),
      backing: { type: "webNavigation", id: crypto.randomUUID(), url: options.url || "" },
      state: {
        address: options.url || "",
        archiveEnabled: Boolean(options.archiveEnabled),
        targetDate: options.targetDate || "",
        providerPreference: options.providerPreference || timeMachineProviderInput?.value || "auto",
        history: [],
        historyIndex: -1,
        viewMode: "web",
        page: null,
      },
      forceNew: true,
    },
    project,
  );
  renderTimeMachineTabs(project);
  window.AISystem6DeskState.saveDeskState();
  return tab;
}

export function captureActiveTimeMachineTabState(): void {
  const tab = activeTimeMachineTab();
  if (!tab) return;
  const previousState = (tab.state || {}) as TimeMachineTabState;
  stampChanged(tab, () => {
    tab.title = currentTimeMachinePage?.title || tab.title || tr("time_machine_new_tab");
    tab.backing = {
      ...(tab.backing || {}),
      type: "webNavigation",
      url: timeMachineAddressInput?.value || previousState.address || "",
    };
    tab.state = {
      ...previousState,
      address: timeMachineAddressInput?.value || "",
      archiveEnabled: Boolean(timeMachineEnabledInput?.checked),
      targetDate: timeMachineDateInput?.value || "",
      providerPreference: timeMachineProviderInput?.value || "auto",
      viewMode: currentTimeMachineView,
      page: currentTimeMachinePage
        ? {
            title: currentTimeMachinePage.title || "",
            url: currentTimeMachinePage.url || "",
            fetchedUrl: currentTimeMachinePage.fetchedUrl || "",
            reader: currentTimeMachinePage.reader || null,
            retrievedAt: currentTimeMachinePage.retrievedAt || "",
            archive: currentTimeMachinePage.archive || null,
            engine: currentTimeMachinePage.engine || "",
          }
        : null,
      readerScrollTop: timeMachineReaderEl?.scrollTop || 0,
    };
  });
}

export function renderTimeMachineTabs(project: ProjectRecord | null = getActiveProject()): void {
  if (!timeMachineTabsEl) return;
  // The rail shows the window it sits in (§4.2): a tab moved to another window
  // belongs to that window and stops rendering here.
  const instance = documentTabInstanceOfRail(timeMachineTabsEl);
  const tabs = getWindowDocumentTabs("timeMachine", project, instance);
  renderTdiTabStrip(timeMachineTabsEl, tabs, {
    activeId: project?.activeDocumentTabIds?.[activeDocumentTabKey("timeMachine", instance)],
    labelFor: (tab: ProjectDocumentTab, index: number) => `${index + 1}. ${tab.title || tr("time_machine_new_tab")}`,
    compactLabelFor: (tab: ProjectDocumentTab) => tab.title || tr("time_machine_new_tab"),
    iconFor: () => "timeMachine",
    sublabelFor: (tab: ProjectDocumentTab) => {
      const state = (tab.state || {}) as TimeMachineTabState;
      if (state.archiveEnabled) {
        const page = state.page as TimeMachinePageLike | null | undefined;
        return `${timeMachineProviderLabel(page?.archive?.provider || state.providerPreference)} · ${state.targetDate || tr("time_machine_past")}`;
      }
      try {
        return new URL(state.address || (tab.backing?.url as string) || "").hostname.replace(/^www\./, "");
      } catch {
        return tr("time_machine_live");
      }
    },
    closableFor: () => tabs.length > 1,
    onOpen: (tab: ProjectDocumentTab) => openTimeMachineTab(tab.id),
    onClose: (tab: ProjectDocumentTab) => closeTimeMachineTab(tab.id),
    onMove: (tabId: string, targetTabId: string) => {
      if (!moveDocumentTab("timeMachine", tabId, targetTabId, project)) return;
      renderTimeMachineTabs(project);
      window.AISystem6DeskState.saveDeskState();
    },
  });
  setupTdiRailResize(timeMachineTabsEl.closest(".tdi-shell"), { storageKey: "aiSystem6.tdiRail.timeMachine" });
}

export function closeTimeMachineTab(tabId: string | null | undefined): boolean {
  const project = getActiveProject();
  captureActiveTimeMachineTabState();
  const result = removeDocumentTab("timeMachine", tabId, project);
  if (!result) return false;
  TimeMachineEngines.close(tabId);
  renderTimeMachineTabs(project);
  if (result.wasActive && result.next) openTimeMachineTab(result.next.id);
  if (result.wasActive && !result.next) timeMachineShowHome();
  window.AISystem6DeskState.saveDeskState();
  // Closing the only tab lands back on the home panel, which is what the
  // window was already showing when that tab held nothing: the command
  // removed a real tab and looked like it had done nothing. Say what closed.
  timeMachineSetStatus(tr("time_machine_tab_closed"));
  return true;
}

export function timeMachineApplyTabControls(tab: ProjectDocumentTab | null | undefined): void {
  const state = (tab?.state || {}) as TimeMachineTabState;
  // The address being composed in keeps what is typed (template §4).
  if (!composingIn(timeMachineAddressInput))
    timeMachineAddressInput.value = state.address || (tab?.backing?.url as string) || "";
  timeMachineEnabledInput.checked = Boolean(state.archiveEnabled);
  timeMachineDateInput.value = state.targetDate || "";
  currentTimeMachineView = state.viewMode === "reader" ? "reader" : "web";
  timeMachineTimeBandEl.classList.toggle("is-active", Boolean(state.archiveEnabled));
  timeMachineUpdateDateRange();
  timeMachineUpdateSourceSwitch(state.providerPreference);
}

export async function openTimeMachineTab(tabId: string | null | undefined): Promise<boolean> {
  const project = getActiveProject();
  const next = getTimeMachineTabs(project).find((tab) => tab.id === tabId);
  if (!next) return false;
  if (activeTimeMachineTab(project)?.id !== tabId) captureActiveTimeMachineTabState();
  setActiveDocumentTab("timeMachine", tabId, project);
  timeMachineApplyTabControls(next);
  currentTimeMachinePage = null;
  renderTimeMachineTabs(project);
  if ((next.state as TimeMachineTabState | undefined)?.page?.engine && TimeMachineEngines.has(tabId)) {
    timeMachineRestoreLive(next);
    return true;
  }
  const address = (next.state as TimeMachineTabState | undefined)?.address || (next.backing?.url as string) || "";
  if (address) {
    await timeMachineNavigate(address, { fromHistory: true, restoreState: next.state });
  } else {
    timeMachineShowHome();
  }
  return true;
}

// --- History and navigation buttons ---------------------------------------------------------

export function timeMachineHistoryState(): TimeMachineTabState {
  const tab = activeTimeMachineTab();
  if (!tab) return { history: [], historyIndex: -1 };
  const state = tab.state as TimeMachineTabState;
  if (!Array.isArray(state.history)) state.history = [];
  if (!Number.isInteger(state.historyIndex)) state.historyIndex = state.history.length - 1;
  return state;
}

export function timeMachinePushHistory(entry: VisitEntry): void {
  const state = timeMachineHistoryState();
  const history = (state.history || []).slice(0, (state.historyIndex ?? -1) + 1);
  history.push(entry);
  if (history.length > 80) history.shift();
  state.history = history;
  state.historyIndex = history.length - 1;
}

export function timeMachineUpdateNavigationButtons(): void {
  if (timeMachineEngineActive()) {
    const live = (TimeMachineEngines.state(activeTimeMachineTab()?.id || "") || {}) as {
      canGoBack?: boolean;
      canGoForward?: boolean;
      loading?: boolean;
    };
    timeMachineMarkGray(timeMachineBackButton, !live.canGoBack, "balloon_time_machine_back");
    timeMachineMarkGray(timeMachineForwardButton, !live.canGoForward, "balloon_time_machine_forward");
    timeMachineMarkGray(timeMachineStopButton, !live.loading, "balloon_time_machine_stop");
    return;
  }
  const state = timeMachineHistoryState();
  const index = state.historyIndex ?? -1;
  const history = state.history || [];
  timeMachineMarkGray(timeMachineBackButton, index <= 0, "balloon_time_machine_back");
  timeMachineMarkGray(
    timeMachineForwardButton,
    index < 0 || index >= history.length - 1,
    "balloon_time_machine_forward",
  );
  timeMachineMarkGray(timeMachineStopButton, !currentTimeMachineRequest, "balloon_time_machine_stop");
}

// --- Home, the reader and the two views -----------------------------------------------------

export function timeMachineSetReaderActions(enabled: boolean): void {
  // Clip, Clip + Translate and Send to Manuscript are MENU commands here, not
  // buttons on the page. Only the reader-view button is a real control.
  timeMachineMarkGray(timeMachineReaderViewButton, !enabled, "balloon_time_machine_reader_view");
  syncDocMapEntryButton(
    timeMachineDocMapButton,
    (enabled ? timeMachineDocMapReadiness() : { state: "empty", ready: false }) as DocMapReadiness | null,
  );
  refreshAskBar("timeMachine");
  renderTimeMachineProvenance();
}

export function timeMachineShowHome(): void {
  currentTimeMachinePage = null;
  currentTimeMachineView = "web";
  TimeMachineEngines.hide();
  timeMachineUpdateWindowTitle();
  if (timeMachineHomeEl) {
    timeMachineHomeEl.hidden = false;
    const copy = timeMachineHomeEl.querySelector(".time-machine-home-copy");
    if (copy) {
      const heading = copy.querySelector("h3");
      const body = copy.querySelector("p");
      if (heading) heading.textContent = tr("time_machine_home_title");
      if (body) body.textContent = tr("time_machine_home_body");
    }
  }
  if (timeMachineFrameEl) {
    timeMachineFrameEl.removeAttribute("src");
    timeMachineFrameEl.srcdoc = "";
    delete timeMachineFrameEl.dataset.frameReady;
    timeMachineFrameEl.classList.remove("is-hidden");
  }
  timeMachineReaderEl?.classList.add("is-hidden");
  timeMachineSetReaderActions(false);
  timeMachineSetStatus(tr("ready"));
  timeMachineUpdateDateRange();
  timeMachineUpdateSourceSwitch();
  timeMachineSyncViewButtons();
  timeMachineUpdateNavigationButtons();
}

export function timeMachineFrameRenderUrl(page: TimeMachinePageLike | null): unknown {
  return window.AISystem6Capabilities?.requestService?.("timeMachine.renderUrl", {
    url: page?.url || "",
    fetchedUrl: page?.fetchedUrl || "",
  });
}

interface TimeMachinePageLike {
  title?: string;
  url?: string;
  fetchedUrl?: string;
  reader?: { title?: string; text?: string; completeness?: string } | null;
  archive?: { provider?: string; capturedAt?: string } | null;
  engine?: string;
  [field: string]: unknown;
}

export function timeMachineRenderReader(): void {
  const reader = currentTimeMachinePage?.reader;
  const host = timeMachineReaderEl;
  if (!host) return;
  host.replaceChildren();
  if (!reader?.text?.trim()) {
    // Goal #2/#6: Reading View with no extractable text still offers Web View
    // in-pane so the empty note is not a dead end beside grey chrome.
    drawFresh(
      host,
      "timeMachine:reader-empty",
      h(TimeMachineEmptyReaderView, {
        message: String(tr("time_machine_reader_unavailable")),
        actionLabel: String(tr("web_view")),
        action: "time-machine-web-view",
      }),
    );
    return;
  }
  const title = document.createElement("h1");
  title.textContent = reader.title || currentTimeMachinePage?.title || tr("time_machine");
  const meta = document.createElement("div");
  meta.className = "time-machine-reader-meta";
  const archive = currentTimeMachinePage?.archive;
  meta.textContent = archive
    ? `${timeMachineProviderLabel(archive.provider)} · ${timeMachineCapturedLabel(archive.capturedAt)} · ${currentTimeMachinePage?.url}`
    : currentTimeMachinePage?.url || "";
  const body = document.createElement("div");
  body.className = "reader-body-content";
  body.innerHTML = markdownToSystemHtml(reader.text);
  const partial = reader.completeness === "partial";
  if (partial) {
    const warning = document.createElement("p");
    warning.className = "hint control-status";
    warning.setAttribute("role", "status");
    warning.textContent = tr("time_machine_reader_partial");
    host.append(title, meta, warning, body);
    return;
  }
  host.append(title, meta, body);
}

export function timeMachineReadOnlyMeta(
  state: TimeMachineTabState | null | undefined,
  page: TimeMachinePageLike | null | undefined,
): string {
  const parts: string[] = [];
  const address = state?.address || page?.url || "";
  if (address) parts.push(address);
  if (state?.targetDate) parts.push(`${tr("time_machine_target_date")}: ${state.targetDate}`);
  const archive = page?.archive;
  if (archive?.provider) parts.push(timeMachineProviderLabel(archive.provider));
  if (archive?.capturedAt) parts.push(timeMachineCapturedLabel(archive.capturedAt));
  return parts.join(" · ");
}

// The second window's view (§3.1, shape (V)): a READ-ONLY snapshot of the tab
// that is open on the desk. It reads the tab once, when the window opens, and
// carries no data-action, input or id.
export function renderTimeMachineReadOnly(container: Element | null): boolean {
  if (!container) return false;
  const state = (activeTimeMachineTab()?.state || null) as TimeMachineTabState | null;
  const page = (state?.page || currentTimeMachinePage || null) as TimeMachinePageLike | null;
  const reader = page?.reader || null;
  const article = document.createElement("article");
  article.className = "time-machine-reader";
  const heading = document.createElement("h1");
  heading.textContent = reader?.title || page?.title || state?.address || tr("time_machine");
  const meta = document.createElement("div");
  meta.className = "time-machine-reader-meta";
  meta.textContent = timeMachineReadOnlyMeta(state, page);
  article.append(heading, meta);
  const text = String(reader?.text || "").trim();
  if (text) {
    const body = document.createElement("div");
    body.className = "reader-body-content";
    body.innerHTML = markdownToSystemHtml(text);
    article.append(body);
    if (reader?.completeness === "partial") {
      const partial = document.createElement("p");
      partial.className = "hint control-status";
      partial.textContent = tr("time_machine_reader_partial");
      article.append(partial);
    }
  } else {
    const empty = document.createElement("div");
    drawInto(
      empty,
      "timeMachine:home-empty",
      h(TimeMachineEmptyReaderView, { message: String(tr("time_machine_home_body")) }),
    );
    article.append(empty);
  }
  const history = Array.isArray(state?.history) ? state.history : [];
  if (history.length) {
    const trailTitle = document.createElement("h2");
    trailTitle.textContent = tr("time_machine_history");
    const trail = document.createElement("ol");
    history.forEach((entry, index) => {
      const item = document.createElement("li");
      item.textContent = [String(entry?.targetDate || ""), String(entry?.url || "")].filter(Boolean).join(" · ");
      if (index === state?.historyIndex) item.setAttribute("aria-current", "true");
      trail.append(item);
    });
    article.append(trailTitle, trail);
  }
  container.append(article);
  return true;
}

export function timeMachineSyncViewButtons(): void {
  const reading = currentTimeMachineView === "reader";
  const live = timeMachineEngineActive();
  timeMachineFrameEl?.classList.toggle("is-hidden", reading || live);
  if (live && !reading) TimeMachineEngines.show(activeTimeMachineTab()?.id || "");
  else TimeMachineEngines.hide();
  timeMachineReaderEl?.classList.toggle("is-hidden", !reading);
  timeMachineWebViewButton?.setAttribute("aria-pressed", reading ? "false" : "true");
  timeMachineReaderViewButton?.setAttribute("aria-pressed", reading ? "true" : "false");
}

export function showTimeMachineWebView(): void {
  currentTimeMachineView = "web";
  timeMachineSyncViewButtons();
  captureActiveTimeMachineTabState();
  window.AISystem6DeskState.saveDeskState();
}

export async function showTimeMachineReaderView(): Promise<void> {
  if (timeMachineEngineActive() && !currentTimeMachinePage?.reader?.text) {
    timeMachineSetStatus(tr("time_machine_reading_page"));
    await timeMachineExtractLiveReader(activeTimeMachineTab()?.id || "");
  }
  if (!currentTimeMachinePage?.reader?.text) {
    timeMachineSetStatus(tr("time_machine_reader_unavailable"), { error: true });
    return;
  }
  currentTimeMachineView = "reader";
  timeMachineRenderReader();
  timeMachineSyncViewButtons();
  captureActiveTimeMachineTabState();
  window.AISystem6DeskState.saveDeskState();
}

export async function timeMachineApplyPage(
  page: TimeMachinePageLike,
  archive: Record<string, unknown> | null = null,
  restoreState: TimeMachineTabState | null = null,
): Promise<void> {
  TimeMachineEngines.hide();
  currentTimeMachinePage = { ...page, archive, kind: archive ? "archiveSnapshot" : "web" } as TimeMachinePageRecord;
  currentTimeMachineClipCount = 0;
  timeMachineUpdateWindowTitle(page, archive as { capturedAt?: string } | null);
  timeMachineAddressInput.value = page.url || timeMachineAddressInput.value;
  if (timeMachineHomeEl) timeMachineHomeEl.hidden = true;
  // A present-but-empty srcdoc attribute still wins over src per spec, so
  // the frame would keep rendering blank about:srcdoc — must fully remove
  // the attribute, not just clear its value.
  timeMachineFrameEl?.removeAttribute("srcdoc");
  if (timeMachineFrameEl) {
    delete timeMachineFrameEl.dataset.frameReady;
    timeMachineFrameEl.src = String(await timeMachineFrameRenderUrl(currentTimeMachinePage));
  }
  timeMachineRenderReader();
  if (restoreState?.viewMode === "reader" && page.reader?.text) currentTimeMachineView = "reader";
  timeMachineSyncViewButtons();
  timeMachineSetReaderActions(Boolean(page.reader?.text));
  timeMachineUpdateSourceSwitch((archive as { provider?: string } | null)?.provider || "");
  const tab = activeTimeMachineTab();
  if (tab) {
    tab.title = page.title || page.url || tr("time_machine_new_tab");
    if (tab.backing) tab.backing.url = page.url || "";
  }
  renderTimeMachineTabs();
  captureActiveTimeMachineTabState();
  window.AISystem6DeskState.saveDeskState();
  if (restoreState?.readerScrollTop) {
    requestAnimationFrame(() => {
      if (timeMachineReaderEl) timeMachineReaderEl.scrollTop = Number(restoreState.readerScrollTop) || 0;
    });
  }
}

// --- The window's commands --------------------------------------------------------------------

export function prepareTimeMachineBlankLaunch(): ProjectDocumentTab | null {
  if (timeMachineLaunchPrepared) return activeTimeMachineTab();
  const project = getActiveProject();
  if (!project) return null;
  let blank = getTimeMachineTabs(project).find((tab) => {
    const address = (tab.state as TimeMachineTabState | undefined)?.address || (tab.backing?.url as string) || "";
    return !String(address).trim();
  });
  if (!blank) blank = createTimeMachineTab() || undefined;
  if (!blank) return null;
  setActiveDocumentTab("timeMachine", blank.id, project);
  blank.title = tr("time_machine_new_tab");
  if (blank.backing) blank.backing.url = "";
  blank.state = {
    ...((blank.state || {}) as TimeMachineTabState),
    address: "",
    archiveEnabled: false,
    targetDate: "",
    providerPreference: timeMachineProviderInput?.value || "auto",
    history: [],
    historyIndex: -1,
    viewMode: "web",
    page: null,
  };
  timeMachineApplyTabControls(blank);
  timeMachineAddressInput.value = "";
  timeMachineShowHome();
  renderTimeMachineTabs(project);
  timeMachineLaunchPrepared = true;
  window.AISystem6DeskState.saveDeskState();
  return blank;
}

export function openTimeMachineWindow(): void {
  const project = getActiveProject();
  const firstLaunch = !timeMachineLaunchPrepared;
  let active = firstLaunch ? prepareTimeMachineBlankLaunch() : activeTimeMachineTab(project);
  if (!active) active = createTimeMachineTab();
  renderTimeMachineTabs(project);
  window.AISystem6WindowManager.openWindow("timeMachine");
  if (active && !firstLaunch) {
    timeMachineApplyTabControls(active);
    const state = (active.state || {}) as TimeMachineTabState;
    if (state.address && !currentTimeMachinePage) {
      openTimeMachineTab(active.id);
    } else if (!state.address) {
      timeMachineShowHome();
    }
  }
  timeMachineAddressInput?.focus();
}

export function newTimeMachineTab(): void {
  captureActiveTimeMachineTabState();
  const tab = createTimeMachineTab();
  if (tab) openTimeMachineTab(tab.id);
  timeMachineAddressInput?.focus();
}

export function stopTimeMachineNavigation(): void {
  if (timeMachineEngineActive()) TimeMachineEngines.command(activeTimeMachineTab()?.id || "", "stop");
  currentTimeMachineRequest?.abort();
  currentTimeMachineRequest = null;
  timeMachineSetLoading(false);
  timeMachineSetStatus(tr("time_machine_stopped"));
  timeMachineUpdateNavigationButtons();
}

export function refreshTimeMachinePage(): void {
  if (timeMachineEngineActive()) {
    TimeMachineEngines.command(activeTimeMachineTab()?.id || "", "reload");
    return;
  }
  const address =
    timeMachineAddressInput?.value || (activeTimeMachineTab()?.state as TimeMachineTabState | undefined)?.address || "";
  if (address) timeMachineNavigate(address, { fromHistory: true });
}

export function switchTimeMachineSource(): boolean {
  const address = timeMachineAddressInput?.value?.trim() || "";
  if (!timeMachineEnabledInput?.checked || !address) return false;
  const current = timeMachineEffectiveProvider();
  const next = current === "wayback" ? "archive-is" : "wayback";
  const state = timeMachineHistoryState();
  const history = state.history || [];
  const at = state.historyIndex ?? -1;
  if (at >= 0 && history[at]) {
    history[at].providerPreference = next;
    history[at].capture = null;
  }
  const tab = activeTimeMachineTab();
  if (tab) (tab.state as TimeMachineTabState).providerPreference = next;
  timeMachineUpdateSourceSwitch(next);
  timeMachineNavigate(address, { fromHistory: true, providerPreference: next });
  return true;
}

export function goBackTimeMachine(): void {
  if (timeMachineEngineActive()) {
    TimeMachineEngines.command(activeTimeMachineTab()?.id || "", "back");
    return;
  }
  const state = timeMachineHistoryState();
  const history = state.history || [];
  if ((state.historyIndex ?? -1) <= 0) return;
  state.historyIndex = (state.historyIndex ?? 0) - 1;
  const entry = history[state.historyIndex] as VisitEntry;
  timeMachineEnabledInput.checked = Boolean(entry.archiveEnabled);
  timeMachineDateInput.value = entry.targetDate || "";
  timeMachineNavigate(entry.url, {
    fromHistory: true,
    capture: entry.capture || null,
    providerPreference: entry.providerPreference || "auto",
  });
}

export function goForwardTimeMachine(): void {
  if (timeMachineEngineActive()) {
    TimeMachineEngines.command(activeTimeMachineTab()?.id || "", "forward");
    return;
  }
  const state = timeMachineHistoryState();
  const history = state.history || [];
  if ((state.historyIndex ?? -1) >= history.length - 1) return;
  state.historyIndex = (state.historyIndex ?? -1) + 1;
  const entry = history[state.historyIndex] as VisitEntry;
  timeMachineEnabledInput.checked = Boolean(entry.archiveEnabled);
  timeMachineDateInput.value = entry.targetDate || "";
  timeMachineNavigate(entry.url, {
    fromHistory: true,
    capture: entry.capture || null,
    providerPreference: entry.providerPreference || "auto",
  });
}

export function toggleTimeMachineArchiveMode(): void {
  timeMachineEnabledInput.checked = !timeMachineEnabledInput.checked;
  timeMachineHandleModeChange();
}

export function timeMachineHandleModeChange(): void {
  const enabled = Boolean(timeMachineEnabledInput.checked);
  timeMachineTimeBandEl.classList.toggle("is-active", enabled);
  if (enabled && !timeMachineDateInput.value) timeMachineDateInput.value = timeMachineToday();
  captureActiveTimeMachineTabState();
  timeMachineUpdateDateRange();
  timeMachineUpdateSourceSwitch();
  const address = timeMachineAddressInput.value.trim();
  if (address) timeMachineNavigate(address);
}

export function timeMachineHandleDateChange(): void {
  timeMachineCalendarDisplayDate = timeMachineCalendarDate(timeMachineDateInput?.value);
  captureActiveTimeMachineTabState();
  timeMachineUpdateDateRange();
  if (timeMachineDatePopover && !timeMachineDatePopover.hidden) {
    timeMachineLoadArchiveCalendar(timeMachineCalendarDisplayDate?.getUTCFullYear());
  }
  if (timeMachineEnabledInput.checked && timeMachineAddressInput.value.trim()) {
    timeMachineNavigate(timeMachineAddressInput.value);
  }
}

// A selection inside the reader view narrows the question to that passage (see
// askTimeMachineSource); otherwise the whole readable page goes.
export function describeTimeMachineAskScope(): { ready: boolean; object?: string; range?: string } {
  const page = currentTimeMachinePage;
  if (!page?.reader?.text) return { ready: false };
  const selection = timeMachineReaderSelection().text;
  return {
    ready: true,
    object: page.reader.title || page.title || tr("time_machine"),
    range: selection ? tr("ask_scope_selection") : tr("ask_scope_whole_page"),
  };
}

// --- Wiring ---------------------------------------------------------------------------------------

let timeMachineWired = false;

export function wireTimeMachineWindow(): void {
  if (timeMachineWired) return;
  timeMachineWired = true;

  timeMachineAddressForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    timeMachineNavigate(timeMachineAddressInput.value);
  });
  timeMachineAskForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    askTimeMachineSource();
  });
  registerAskBarSource("timeMachine", describeTimeMachineAskScope);
  timeMachineEnabledInput?.addEventListener("change", timeMachineHandleModeChange);
  timeMachineDateInput?.addEventListener("change", timeMachineHandleDateChange);
  timeMachineCalendarButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    timeMachineSetDatePopover(timeMachineDatePopover?.hidden !== false);
  });
  timeMachineCalendarPreviousButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    timeMachineShiftCalendarMonth(-1);
  });
  timeMachineCalendarNextButton?.addEventListener("click", (event) => {
    event.stopPropagation();
    timeMachineShiftCalendarMonth(1);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!timeMachineDatePopover || timeMachineDatePopover.hidden) return;
    if (!timeMachineDateControlEl?.contains(event.target as Node | null)) timeMachineSetDatePopover(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && timeMachineDatePopover && !timeMachineDatePopover.hidden) {
      timeMachineSetDatePopover(false);
      timeMachineCalendarButton?.focus();
    }
  });
  timeMachineProviderInput?.addEventListener("change", () => {
    captureActiveTimeMachineTabState();
    window.AISystem6DeskState.saveDeskState();
    timeMachineUpdateSourceSwitch();
    if (timeMachineEnabledInput.checked && timeMachineAddressInput.value.trim()) {
      timeMachineNavigate(timeMachineAddressInput.value);
    }
  });
}

// --- The window's mount, session and command table ---------------------------------------------

export function attachTimeMachineWindow(): void {
  const project = getActiveProject();
  const active = activeTimeMachineTab(project) || prepareTimeMachineBlankLaunch();
  renderTimeMachineTabs(project);
  if (active) timeMachineApplyTabControls(active);
  timeMachineUpdateNavigationButtons();
  timeMachineUpdateSourceSwitch();
}

export interface TimeMachineMenuState {
  [field: string]: boolean;
  hasTab: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  canStop: boolean;
  canRefresh: boolean;
  canSwitchSource: boolean;
  canShowWebView: boolean;
  canShowReaderView: boolean;
  canPreserve: boolean;
  hasSelection: boolean;
  hasReaderText: boolean;
  canSendManuscript: boolean;
  canOpenInBrowser: boolean;
  liveEngine: boolean;
  blockingAds: boolean;
}

export function timeMachineMenuState(): TimeMachineMenuState {
  const tab = activeTimeMachineTab();
  const history = timeMachineHistoryState();
  const address = String(
    timeMachineAddressInput?.value || (tab?.state as TimeMachineTabState | undefined)?.address || "",
  ).trim();
  const readerText = String(currentTimeMachinePage?.reader?.text || "").trim();
  const selectionText = timeMachineReaderSelection().text;
  const archiveMode = Boolean(timeMachineEnabledInput?.checked);
  return {
    hasTab: Boolean(tab),
    canGoBack: (history.historyIndex ?? -1) > 0,
    canGoForward:
      (history.historyIndex ?? -1) >= 0 && (history.historyIndex ?? -1) < (history.history?.length || 0) - 1,
    canStop: Boolean(currentTimeMachineRequest),
    canRefresh: Boolean(address),
    canSwitchSource: archiveMode && Boolean(address),
    canShowWebView: currentTimeMachineView !== "web",
    canShowReaderView: currentTimeMachineView !== "reader" && Boolean(readerText),
    // Preservation submits a live page to an archive: an address already read
    // out of an archive has nothing to preserve.
    canPreserve: Boolean(currentTimeMachinePage?.url) && !currentTimeMachinePage?.archive && !archiveMode,
    hasSelection: Boolean(selectionText),
    hasReaderText: Boolean(readerText),
    canSendManuscript: Boolean(selectionText || readerText),
    canOpenInBrowser: Boolean(currentTimeMachinePage?.url),
    liveEngine: TimeMachineEngines.kind() !== "snapshot",
    blockingAds: TimeMachineEngines.adblockEnabled(),
  };
}

export function captureTimeMachineSession(): { projectId: string | null; activeTabId: string } {
  captureActiveTimeMachineTabState();
  return { projectId: activeProjectId, activeTabId: activeTimeMachineTab()?.id || "" };
}

export function restoreTimeMachineSession(): ProjectDocumentTab | null {
  return prepareTimeMachineBlankLaunch();
}

export function runTimeMachineMenuCommand(command: string): unknown {
  if (command === "open") return openTimeMachineWindow();
  if (command === "new-tab") return newTimeMachineTab();
  if (command === "close-tab") {
    const tab = activeTimeMachineTab();
    return tab ? closeTimeMachineTab(tab.id) : false;
  }
  if (command === "back") return goBackTimeMachine();
  if (command === "forward") return goForwardTimeMachine();
  if (command === "stop") return stopTimeMachineNavigation();
  if (command === "refresh") return refreshTimeMachinePage();
  if (command === "switch-source") return switchTimeMachineSource();
  if (command === "toggle") return toggleTimeMachineArchiveMode();
  if (command === "web-view") return showTimeMachineWebView();
  if (command === "reader-view") return showTimeMachineReaderView();
  if (command === "preserve-wayback") return preserveCurrentTimeMachinePage("wayback");
  if (command === "preserve-archive-is") return preserveCurrentTimeMachinePage("archive-is");
  if (command === "clip") return clipTimeMachineSelection();
  if (command === "clip-translate") return clipTimeMachineSelectionWithTranslation();
  if (command === "docmap") return makeTimeMachineDocMap();
  if (command === "docmap-selection") return makeTimeMachineDocMap("selection");
  if (command === "docmap-source") return makeTimeMachineDocMap("source");
  if (command === "ask") return askTimeMachineSource();
  if (command === "send-manuscript") return sendTimeMachineCopyToManuscript();
  if (command === "open-in-browser") return openTimeMachinePageInBrowser();
  if (command === "clear-data") return clearTimeMachineBrowsingData();
  if (command === "block-ads") return setTimeMachineAdBlocking(true);
  if (command === "allow-ads") return setTimeMachineAdBlocking(false);
  return undefined;
}

const TIME_MACHINE_COMMAND_NAMES = [
  "time-machine-new-tab",
  "time-machine-close-tab",
  "time-machine-back",
  "time-machine-forward",
  "time-machine-stop",
  "time-machine-refresh",
  "time-machine-switch-source",
  "time-machine-toggle",
  "time-machine-web-view",
  "time-machine-reader-view",
  "time-machine-preserve-wayback",
  "time-machine-preserve-archive-is",
  "time-machine-clip",
  "time-machine-clip-translate",
  "time-machine-docmap",
  "time-machine-docmap-selection",
  "time-machine-docmap-source",
  "time-machine-ask",
  "time-machine-send-manuscript",
  "time-machine-open-in-browser",
  "time-machine-clear-data",
  "time-machine-block-ads",
  "time-machine-allow-ads",
] as const;

export function timeMachineCommandAvailable(action: string): boolean {
  if (action === "open-time-machine") return true;
  const activeWindow = document.querySelector<HTMLElement>(".window.is-active");
  if (activeWindow?.dataset.window !== "timeMachine") return false;
  const menu = timeMachineMenuState();
  const readiness = timeMachineDocMapReadiness();
  switch (action) {
    case "time-machine-new-tab":
    case "time-machine-close-tab":
      return menu.hasTab;
    case "time-machine-back":
      return menu.canGoBack;
    case "time-machine-forward":
      return menu.canGoForward;
    case "time-machine-stop":
      return menu.canStop;
    case "time-machine-refresh":
      return menu.canRefresh;
    case "time-machine-switch-source":
      return menu.canSwitchSource;
    case "time-machine-toggle":
      return true;
    case "time-machine-web-view":
      return menu.canShowWebView;
    case "time-machine-reader-view":
      return menu.canShowReaderView;
    case "time-machine-preserve-wayback":
    case "time-machine-preserve-archive-is":
      return menu.canPreserve;
    case "time-machine-clip":
    case "time-machine-clip-translate":
      return menu.hasSelection;
    case "time-machine-docmap":
      return Boolean(readiness?.ready);
    case "time-machine-docmap-selection":
      return Boolean(readiness?.selectionReady);
    case "time-machine-docmap-source":
      return Boolean(readiness?.wholeReady);
    case "time-machine-ask":
      return menu.hasReaderText;
    case "time-machine-send-manuscript":
      return menu.canSendManuscript;
    case "time-machine-open-in-browser":
      return menu.canOpenInBrowser;
    case "time-machine-clear-data":
      return menu.liveEngine;
    case "time-machine-block-ads":
      return menu.liveEngine && !menu.blockingAds;
    case "time-machine-allow-ads":
      return menu.liveEngine && menu.blockingAds;
    default:
      return false;
  }
}

// --- The names the classic desk calls ------------------------------------------------------------

const timeMachineWindow = {
  timeMachineMarkGray,
  wireTimeMachineWindow,
  timeMachineEffectiveProvider,
  timeMachineUpdateSourceSwitch,
  timeMachineCalendarDate,
  timeMachineCalendarDateKey,
  timeMachineCalendarDateLabel,
  timeMachineCalendarLocale,
  timeMachineCapturedDayLabel,
  timeMachineCapturedLabel,
  timeMachineProviderLabel,
  timeMachineToday,
  timeMachineNormalizeAddress,
  timeMachineUnwrapArchiveUrl,
  timeMachineCanonicalProvider,
  timeMachineWaybackCapturedAt,
  timeMachineRenderCalendarSummary,
  timeMachineUpdateDateRange,
  timeMachineSetCalendarStatus,
  timeMachineRenderCalendarWeekdays,
  timeMachineRenderYearStrip,
  timeMachineChooseCalendarDate,
  timeMachineRenderMonthCalendar,
  timeMachineRenderArchiveCalendar,
  timeMachineLoadArchiveCalendar,
  timeMachineShiftCalendarMonth,
  timeMachineSetDatePopover,
  timeMachineUpdateWindowTitle,
  timeMachineSetStatus,
  renderTimeMachineProvenance,
  timeMachineSetLoading,
  activeTimeMachineTab,
  getTimeMachineTabs,
  createTimeMachineTab,
  captureActiveTimeMachineTabState,
  renderTimeMachineTabs,
  closeTimeMachineTab,
  timeMachineApplyTabControls,
  openTimeMachineTab,
  timeMachineHistoryState,
  timeMachinePushHistory,
  timeMachineUpdateNavigationButtons,
  timeMachineSetReaderActions,
  timeMachineShowHome,
  timeMachineFrameRenderUrl,
  timeMachineRenderReader,
  timeMachineReadOnlyMeta,
  renderTimeMachineReadOnly,
  timeMachineSyncViewButtons,
  showTimeMachineWebView,
  showTimeMachineReaderView,
  timeMachineApplyPage,
  prepareTimeMachineBlankLaunch,
  openTimeMachineWindow,
  newTimeMachineTab,
  stopTimeMachineNavigation,
  refreshTimeMachinePage,
  switchTimeMachineSource,
  goBackTimeMachine,
  goForwardTimeMachine,
  toggleTimeMachineArchiveMode,
  timeMachineHandleModeChange,
  timeMachineHandleDateChange,
  describeTimeMachineAskScope,
  attachTimeMachineWindow,
  timeMachineMenuState,
  captureTimeMachineSession,
  restoreTimeMachineSession,
  runTimeMachineMenuCommand,
  timeMachineCommandAvailable,
} as const;

export type TimeMachineWindowApi = typeof timeMachineWindow;

export function installTimeMachineWindow(): void {
  Object.assign(window, timeMachineWindow);

  window.AISystem6TimeMachine = Object.freeze({
    attach: attachTimeMachineWindow,
    captureSession: captureTimeMachineSession,
    restoreSession: restoreTimeMachineSession,
    runMenuCommand: runTimeMachineMenuCommand,
    // Wrapped, not bare: these are classic functions, and the installer must not
    // resolve them at install time (the islands bundle also loads alone for
    // other windows, where the Time Machine module's names do not exist).
    openSnapshot: (source?: Record<string, unknown>) =>
      typeof openTimeMachineSnapshotSource === "function" ? openTimeMachineSnapshotSource(source) : null,
    docMapSource: (rangeMode?: string) =>
      typeof timeMachineDocMapSource === "function" ? timeMachineDocMapSource(rangeMode) : null,
    docMapReadiness: () => (typeof timeMachineDocMapReadiness === "function" ? timeMachineDocMapReadiness() : null),
    menuState: timeMachineMenuState,
    setStatus: timeMachineSetStatus,
  });
  window.AISystem6TimeMachineView = Object.freeze({ render: renderTimeMachineReadOnly });

  window.AISystem6Runtime?.registerApplication({
    id: "timeMachine",
    windowName: "timeMachine",
    mount: attachTimeMachineWindow,
    restore: attachTimeMachineWindow,
    commands: Object.fromEntries(
      ["open-time-machine", ...TIME_MACHINE_COMMAND_NAMES].map((action) => {
        const handler =
          action === "open-time-machine"
            ? () => openTimeMachineWindow()
            : () => runTimeMachineMenuCommand(action.slice("time-machine-".length));
        return [action, { handler, isAvailable: () => timeMachineCommandAvailable(action) }];
      }),
    ),
  } as never);
}

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    openTimeMachineWindow: typeof openTimeMachineWindow;
  }
}
