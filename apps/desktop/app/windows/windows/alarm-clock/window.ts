// The Alarm Clock desk accessory, whole: its mode (date / clock / alarm) and
// expand/collapse, the live clock and date, the alarm's enable/commit/adjust
// rule and its ring-once check, the segment editing and the keyboard walking
// through the native fields, the persisted state's capture and restore, the
// Agent button and its lazy panel module, the timer and the wiring.
//
// The window's static markup (the #alarm-clock-* strip, readout and modes)
// stays in index.html: this window only reads and writes its cells. What stays
// classic is what the desk owns: the agent module loader (config.js), the
// settings save/restore (persistence-status.js), setStatus, playSystemSound,
// the html tag and the runtime registration.
//
// Its classic module is lazy; alarm-clock.js is now the installer and the
// application registration, and its loader brings the islands bundle in first
// (template §2). Boot loads the module in one step and calls
// initializeAlarmClock() in the next, so the installed name is what runs.

import { h } from "preact";
import { tr } from "../../../core/config.ts";
import { playSystemSound } from "../../../core/desktop-runtime.ts";
import { eventIsTextComposition } from "../../../core/input-guard.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { drawInto } from "../../slot.ts";
import { AlarmClockAgentButtonView } from "./view.tsx";

type AlarmClockMode = "time" | "date" | "alarm";
type AlarmClockSegment = "hour" | "minute" | "second" | "meridiem";

interface AlarmClockElements {
  win: HTMLElement | null;
  currentTime: HTMLElement | null;
  expanded: HTMLElement | null;
  lever: HTMLButtonElement | null;
  readout: HTMLElement | null;
  toggle: HTMLButtonElement | null;
  value: HTMLInputElement | null;
  steppers: HTMLElement | null;
  modes: HTMLElement | null;
}

interface AlarmClockSegmentRanges {
  hour: [number, number];
  minute: [number, number];
  second: [number, number];
  meridiem: [number, number];
}

interface AlarmClockState {
  mode: AlarmClockMode;
  expanded: boolean;
  enabled: boolean;
  alarmTime: string;
  lastTriggered: string;
}

let alarmClockMode: AlarmClockMode = "date";
let alarmClockExpanded = true;
let alarmClockEnabled = false;
let alarmClockAlarmTime = "09:00:00";
let alarmClockLastTriggered = "";
let alarmClockRinging = false;
let alarmClockEditSegment: AlarmClockSegment = "hour";
let alarmClockTimer: ReturnType<typeof setInterval> | null = null;
let alarmClockInitialized = false;
let alarmClockAgentAvailable = false;
let alarmClockAgentOpen = false;

const alarmClockEditSegments = ["hour", "minute", "second", "meridiem"] satisfies readonly AlarmClockSegment[];

function alarmClockPad(value: unknown): string {
  return String(value).padStart(2, "0");
}

function formatAlarmClockTime(date = new Date()): string {
  const hours = date.getHours();
  const displayHours = hours % 12 || 12;
  return `${displayHours}:${alarmClockPad(date.getMinutes())}:${alarmClockPad(date.getSeconds())} ${hours >= 12 ? "PM" : "AM"}`;
}

function formatAlarmClockDate(date = new Date()): string {
  return `${date.getMonth() + 1}/${date.getDate()}/${String(date.getFullYear()).slice(-2)}`;
}

function formatAlarmClockAlarm(value: unknown = alarmClockAlarmTime): string {
  const [hours = 0, minutes = 0, seconds = 0] = String(value).split(":").map(Number);
  const displayHours = hours % 12 || 12;
  return `${displayHours}:${alarmClockPad(minutes)}:${alarmClockPad(seconds)} ${hours >= 12 ? "PM" : "AM"}`;
}

function parseAlarmClockAlarm(value: unknown): string {
  const match = String(value || "")
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!match) return "";
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] || 0);
  const meridiem = String(match[4] || "").toUpperCase();
  if (minutes > 59 || seconds > 59) return "";
  if (meridiem) {
    if (hours < 1 || hours > 12) return "";
    hours = (hours % 12) + (meridiem === "PM" ? 12 : 0);
  } else if (hours > 23) {
    return "";
  }
  return `${alarmClockPad(hours)}:${alarmClockPad(minutes)}:${alarmClockPad(seconds)}`;
}

function alarmClockSegmentRanges(value: unknown): AlarmClockSegmentRanges | null {
  const text = String(value || "");
  const firstColon = text.indexOf(":");
  const secondColon = text.indexOf(":", firstColon + 1);
  const meridiemStart = text.lastIndexOf(" ") + 1;
  if (firstColon < 1 || secondColon < firstColon || meridiemStart <= secondColon) return null;
  return {
    hour: [0, firstColon],
    minute: [firstColon + 1, secondColon],
    second: [secondColon + 1, meridiemStart - 1],
    meridiem: [meridiemStart, text.length],
  };
}

function selectAlarmClockSegment(
  input: HTMLInputElement | null,
  segment: AlarmClockSegment = alarmClockEditSegment,
): void {
  if (!input || input.readOnly) return;
  const ranges = alarmClockSegmentRanges(input.value);
  const range = ranges?.[segment];
  if (!range) return;
  alarmClockEditSegment = segment;
  input.setSelectionRange(range[0], range[1]);
}

function alarmClockSegmentAtPosition(input: HTMLInputElement | null, position: number): AlarmClockSegment {
  const ranges = alarmClockSegmentRanges(input?.value);
  if (!ranges) return alarmClockEditSegment;
  return alarmClockEditSegments.find((segment) => position <= ranges[segment][1]) || "meridiem";
}

function moveAlarmClockSegment(input: HTMLInputElement | null, direction: number): void {
  const currentIndex = alarmClockEditSegments.indexOf(alarmClockEditSegment);
  const nextIndex = Math.max(0, Math.min(alarmClockEditSegments.length - 1, currentIndex + direction));
  selectAlarmClockSegment(input, alarmClockEditSegments[nextIndex]);
}

function alarmClockElements(): AlarmClockElements {
  return {
    win: document.querySelector<HTMLElement>('[data-window="alarmClock"]'),
    currentTime: document.querySelector<HTMLElement>("#alarm-clock-current-time"),
    expanded: document.querySelector<HTMLElement>("#alarm-clock-expanded"),
    lever: document.querySelector<HTMLButtonElement>("#alarm-clock-lever"),
    readout: document.querySelector<HTMLElement>(".alarm-clock-readout"),
    toggle: document.querySelector<HTMLButtonElement>("#alarm-clock-toggle"),
    value: document.querySelector<HTMLInputElement>("#alarm-clock-value"),
    steppers: document.querySelector<HTMLElement>("#alarm-clock-steppers"),
    modes: document.querySelector<HTMLElement>("#alarm-clock-modes"),
  };
}

function syncAlarmClockRingingState(_now = new Date()): void {
  document.body.classList.toggle("alarm-clock-ringing", alarmClockRinging);
}

function renderAlarmClock(now = new Date()): void {
  const elements = alarmClockElements();
  if (!elements.win) return;

  if (elements.currentTime) elements.currentTime.textContent = formatAlarmClockTime(now);
  elements.win.classList.toggle("is-compact", !alarmClockExpanded);
  elements.win.classList.toggle("is-ringing", alarmClockRinging);
  if (elements.expanded) elements.expanded.hidden = !alarmClockExpanded;
  if (elements.lever) {
    elements.lever.setAttribute("aria-expanded", String(alarmClockExpanded));
    elements.lever.setAttribute("aria-label", tr(alarmClockExpanded ? "alarm_clock_compact" : "alarm_clock_expand"));
  }

  const alarmMode = alarmClockMode === "alarm";
  elements.readout?.classList.toggle("is-alarm-mode", alarmMode);
  if (elements.toggle) {
    elements.toggle.disabled = !alarmMode;
    elements.toggle.classList.toggle("is-available", alarmMode);
    elements.toggle.classList.toggle("is-on", alarmClockEnabled);
    elements.toggle.setAttribute("aria-pressed", String(alarmClockEnabled));
    elements.toggle.setAttribute("aria-label", tr(alarmClockEnabled ? "alarm_clock_disable" : "alarm_clock_enable"));
    // Grey while Time/Date is selected: Balloon Help names the mode switch.
    if (alarmMode) delete elements.toggle.dataset.balloonHelpDisabled;
    else elements.toggle.dataset.balloonHelpDisabled = "balloon_alarm_clock_alarm_mode";
  }
  if (elements.steppers) {
    elements.steppers.classList.toggle("is-available", alarmMode);
    elements.steppers.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
      button.disabled = !alarmMode;
      if (alarmMode) delete button.dataset.balloonHelpDisabled;
      else button.dataset.balloonHelpDisabled = "balloon_alarm_clock_alarm_mode";
    });
  }
  if (elements.value && document.activeElement !== elements.value) {
    elements.value.readOnly = !alarmMode;
    elements.value.value = alarmMode
      ? formatAlarmClockAlarm()
      : alarmClockMode === "date"
        ? formatAlarmClockDate(now)
        : formatAlarmClockTime(now);
    elements.value.setAttribute(
      "aria-label",
      tr(alarmMode ? "alarm_clock_alarm_time" : alarmClockMode === "date" ? "alarm_clock_date" : "alarm_clock_time"),
    );
    if (alarmMode) delete elements.value.dataset.balloonHelpDisabled;
    else elements.value.dataset.balloonHelpDisabled = "balloon_alarm_clock_alarm_mode";
  }
  elements.modes?.querySelectorAll<HTMLButtonElement>("[data-alarm-clock-mode]").forEach((button) => {
    const selected =
      button.dataset.alarmClockMode === "agent"
        ? alarmClockAgentOpen
        : button.dataset.alarmClockMode === alarmClockMode && !alarmClockAgentOpen;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  syncAlarmClockRingingState(now);
}

// The Agent button and its panel are built here, only when this Mac's engine
// host answers, so the window stays the plain clock everywhere else and the
// boot HTML carries nothing for it (alarm-clock-agent.js is the panel).
async function setAlarmClockAgent(open: boolean): Promise<void> {
  const elements = alarmClockElements();
  const panel = document.querySelector<HTMLElement>("#alarm-clock-agent");
  const button = elements.modes?.querySelector<HTMLElement>('[data-alarm-clock-mode="agent"]');
  if (!panel || !button || !elements.win) return;
  if (open) await window.AISystem6LazyLoader.ensureAlarmClockAgentModule();
  alarmClockAgentOpen = open;
  elements.win.classList.toggle("is-agent", open);
  // The panel needs the room: drop the width the window pinned when it
  // opened and widen through the window's own width token.
  if (open) {
    elements.win.style.removeProperty("width");
    elements.win.style.setProperty("--alarm-clock-window-width", "420px");
  } else {
    elements.win.style.removeProperty("--alarm-clock-window-width");
  }
  button.classList.toggle("is-active", open);
  button.setAttribute("aria-selected", String(open));
  if (open) {
    // The clock sits at the desk's right edge; the wider panel grows leftward
    // so the schedule list and its buttons stay on screen.
    const rect = elements.win.getBoundingClientRect();
    const overflow = rect.right - (window.innerWidth - 8);
    if (overflow > 0) elements.win.style.setProperty("left", `${Math.max(8, Math.round(rect.left - overflow))}px`);
  }
  await window.AISystem6AlarmClockAgent?.show?.(open);
}

function addAlarmClockAgentButton(): void {
  const elements = alarmClockElements();
  if (!elements.modes || elements.modes.querySelector('[data-alarm-clock-mode="agent"]')) return;
  const button = document.createElement("button");
  button.className = "alarm-clock-mode";
  button.type = "button";
  button.setAttribute("role", "tab");
  button.setAttribute("aria-selected", "false");
  button.tabIndex = -1;
  button.dataset.alarmClockMode = "agent";
  drawInto(
    button,
    "alarm-clock:agent-button",
    h(AlarmClockAgentButtonView, { label: String(tr("alarm_clock_agent")) }),
  );
  elements.modes.append(button);
  elements.modes.style.gridTemplateColumns = "repeat(4, 1fr)";
  const panel = document.createElement("div");
  panel.id = "alarm-clock-agent";
  panel.className = "alarm-clock-agent";
  panel.hidden = true;
  elements.modes.before(panel);
}

// The page's call after a real manuscript save (document-revisions.js). The
// server decides what a save starts; this only says it happened.
function manuscriptSaved(projectId: string): void {
  if (alarmClockAgentAvailable) {
    window.AISystem6LazyLoader.ensureAlarmClockAgentModule()
      .then(() => window.AISystem6AlarmClockAgent?.manuscriptSaved?.(projectId))
      .catch(() => {});
  }
}

async function startAlarmClockAgent(): Promise<void> {
  const capabilities = await window.AISystem6PublicAccess?.getCapabilities?.().catch(() => null);
  if (capabilities?.features?.agent_harness !== true) return;
  alarmClockAgentAvailable = true;
  addAlarmClockAgentButton();
  // After first paint: the poll that announces finished runs needs no window.
  setTimeout(
    () =>
      window.AISystem6LazyLoader.ensureAlarmClockAgentModule()
        .then(() => window.AISystem6AlarmClockAgent?.start?.())
        .catch(() => {}),
    4000,
  );
}

function setAlarmClockMode(mode: string): void {
  if (alarmClockAgentOpen) setAlarmClockAgent(false);
  if (!["time", "date", "alarm"].includes(mode)) return;
  if (mode === "alarm" && alarmClockRinging) alarmClockRinging = false;
  alarmClockMode = mode as AlarmClockMode;
  renderAlarmClock();
  window.AISystem6DeskState.saveDeskState();
}

function toggleAlarmClockExpanded(): void {
  alarmClockExpanded = !alarmClockExpanded;
  renderAlarmClock();
  window.AISystem6DeskState.saveDeskState();
}

function toggleAlarmClockEnabled(): void {
  if (alarmClockMode !== "alarm") return;
  alarmClockEnabled = !alarmClockEnabled;
  if (!alarmClockEnabled) alarmClockRinging = false;
  const message = tr(alarmClockEnabled ? "alarm_clock_enabled" : "alarm_clock_disabled", formatAlarmClockAlarm());
  setStatus(message);
  playSystemSound("click");
  renderAlarmClock();
  window.AISystem6DeskState.saveDeskState();
}

function commitAlarmClockValue(): void {
  const input = document.querySelector<HTMLInputElement>("#alarm-clock-value");
  if (!input || alarmClockMode !== "alarm") return;
  const parsed = parseAlarmClockAlarm(input.value);
  if (!parsed) {
    setStatus(tr("alarm_clock_invalid"));
    playSystemSound("alert");
    renderAlarmClock();
    return;
  }
  alarmClockAlarmTime = parsed;
  alarmClockLastTriggered = "";
  setStatus(tr("alarm_clock_set", formatAlarmClockAlarm()));
  renderAlarmClock();
  window.AISystem6DeskState.saveDeskState();
}

function adjustAlarmClock(amount: number): void {
  if (alarmClockMode !== "alarm") return;
  const [hours, currentMinutes, seconds] = alarmClockAlarmTime.split(":").map(Number);
  const date = new Date(2000, 0, 1, hours, currentMinutes, seconds);
  if (alarmClockEditSegment === "hour") date.setHours(date.getHours() + amount);
  if (alarmClockEditSegment === "minute") date.setMinutes(date.getMinutes() + amount);
  if (alarmClockEditSegment === "second") date.setSeconds(date.getSeconds() + amount);
  if (alarmClockEditSegment === "meridiem") date.setHours(date.getHours() + amount * 12);
  alarmClockAlarmTime = `${alarmClockPad(date.getHours())}:${alarmClockPad(date.getMinutes())}:${alarmClockPad(date.getSeconds())}`;
  alarmClockLastTriggered = "";
  const input = document.querySelector<HTMLInputElement>("#alarm-clock-value");
  if (input) input.value = formatAlarmClockAlarm();
  playSystemSound("click");
  renderAlarmClock();
  if (document.activeElement === input) selectAlarmClockSegment(input);
  window.AISystem6DeskState.saveDeskState();
}

function checkAlarmClock(now = new Date()): void {
  renderAlarmClock(now);
  if (!alarmClockEnabled) return;
  const current = `${alarmClockPad(now.getHours())}:${alarmClockPad(now.getMinutes())}:${alarmClockPad(now.getSeconds())}`;
  if (current !== alarmClockAlarmTime) return;
  const triggerKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}-${current}`;
  if (triggerKey === alarmClockLastTriggered) return;
  alarmClockLastTriggered = triggerKey;
  alarmClockRinging = true;
  const message = tr("alarm_clock_rang", formatAlarmClockAlarm());
  setStatus(message);
  playSystemSound("alert");
  renderAlarmClock(now);
  window.AISystem6DeskState.saveDeskState();
}

function getAlarmClockState(): AlarmClockState {
  return {
    mode: alarmClockMode,
    expanded: alarmClockExpanded,
    enabled: alarmClockEnabled,
    alarmTime: alarmClockAlarmTime,
    lastTriggered: alarmClockLastTriggered,
  };
}

function restoreAlarmClockState(state?: Partial<AlarmClockState> | null): void {
  // The desk saves null here while this module has not loaded yet; null means
  // "nothing saved", exactly like a missing key.
  state ||= {};
  alarmClockMode = (["time", "date", "alarm"] as const).includes(state.mode as AlarmClockMode)
    ? (state.mode as AlarmClockMode)
    : "date";
  alarmClockExpanded = state.expanded !== false;
  alarmClockEnabled = state.enabled === true;
  alarmClockAlarmTime = parseAlarmClockAlarm(state.alarmTime) || "09:00:00";
  alarmClockLastTriggered = String(state.lastTriggered || "");
  alarmClockRinging = false;
  renderAlarmClock();
}

function initializeAlarmClock(): void {
  if (alarmClockInitialized) return;
  const elements = alarmClockElements();
  if (!elements.win) return;
  alarmClockInitialized = true;

  elements.lever?.addEventListener("click", toggleAlarmClockExpanded);
  elements.win.querySelector(".alarm-clock-title-bar")?.addEventListener("dblclick", (event) => {
    if ((event.target as Element | null)?.closest("button")) return;
    toggleAlarmClockExpanded();
  });
  elements.toggle?.addEventListener("click", toggleAlarmClockEnabled);
  elements.modes?.addEventListener("click", (event) => {
    const mode = (event.target as Element | null)?.closest<HTMLElement>("[data-alarm-clock-mode]")?.dataset
      .alarmClockMode;
    if (mode === "agent") setAlarmClockAgent(!alarmClockAgentOpen);
    else if (mode) setAlarmClockMode(mode);
  });
  elements.steppers?.addEventListener("click", (event) => {
    const amount = Number(
      (event.target as Element | null)?.closest<HTMLElement>("[data-alarm-clock-adjust]")?.dataset.alarmClockAdjust ||
        0,
    );
    if (amount) adjustAlarmClock(amount);
  });
  elements.steppers?.addEventListener("mousedown", (event) => {
    if ((event.target as Element | null)?.closest("[data-alarm-clock-adjust]")) event.preventDefault();
  });
  const input = elements.value;
  input?.addEventListener("blur", commitAlarmClockValue);
  input?.addEventListener("focus", () => {
    selectAlarmClockSegment(input);
  });
  input?.addEventListener("click", () => {
    const position = input.selectionStart ?? 0;
    selectAlarmClockSegment(input, alarmClockSegmentAtPosition(input, position));
  });
  input?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !eventIsTextComposition(event)) {
      event.preventDefault();
      input.blur();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      moveAlarmClockSegment(input, event.key === "ArrowLeft" ? -1 : 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      adjustAlarmClock(1);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      adjustAlarmClock(-1);
    }
  });

  if (alarmClockTimer) clearInterval(alarmClockTimer);
  alarmClockTimer = setInterval(() => checkAlarmClock(new Date()), 1000);
  checkAlarmClock(new Date());
  void startAlarmClockAgent();
}

const alarmClockWindow = {
  alarmClockPad,
  formatAlarmClockTime,
  formatAlarmClockDate,
  formatAlarmClockAlarm,
  parseAlarmClockAlarm,
  alarmClockSegmentRanges,
  selectAlarmClockSegment,
  alarmClockSegmentAtPosition,
  moveAlarmClockSegment,
  alarmClockElements,
  syncAlarmClockRingingState,
  renderAlarmClock,
  setAlarmClockAgent,
  addAlarmClockAgentButton,
  startAlarmClockAgent,
  setAlarmClockMode,
  toggleAlarmClockExpanded,
  toggleAlarmClockEnabled,
  commitAlarmClockValue,
  adjustAlarmClock,
  checkAlarmClock,
  getAlarmClockState,
  restoreAlarmClockState,
  initializeAlarmClock,
} as const;

export function installAlarmClockWindow(): void {
  // AISystem6Proactive is the window's face for the page's after-save call;
  // it appears with the module, exactly as the classic assignment did.
  Object.assign(window, alarmClockWindow, {
    AISystem6Proactive: { manuscriptSaved },
  });
}
