// The Writing Bell desk accessory, whole: its mode (work / break) and
// durations, the countdown and its status, start / pause / reset, the honest
// pause when its window closes, the ring and the knock-back notification, the
// persisted state's capture and restore, and its mount listeners.
//
// The window's static markup (the read-out, the mode row, the presets and the
// verbs) stays in index.html: this window only reads and writes its cells.
// What stays classic is what the desk owns: the bell state in app.js (the
// settings capture/restore reads it), the status line, sounds, notifications,
// the Control Strip's refresh and the journey-gate probe.
//
// Its classic module (features/desktop-tools.js) rides the boot bundle, so the
// accessory rides the desktop-accessories eager bundle
// (app/windows/desktop-accessories.js, template §5) and installs at evaluation.

import { tr } from "../../../core/config.ts";
import { playSystemSound } from "../../../core/desktop-runtime.ts";
import { pushSystemNotification, setStatus } from "../../../core/persistence-status.ts";
import { assignWritingBellDurations, assignWritingBellEndsAt, assignWritingBellMode, assignWritingBellRemaining, assignWritingBellRunning, assignWritingBellTimer, writingBellDurations, writingBellEndsAt, writingBellMode, writingBellModeEl, writingBellPauseButton, writingBellPresetsEl, writingBellRemaining, writingBellResetButton, writingBellRunning, writingBellStartButton, writingBellStatusEl, writingBellTimeEl, writingBellTimer } from "../../../../app.ts";

type WritingBellMode = "work" | "break";

interface WritingBellPosition {
  window: string;
  title: string;
  caret: number | null;
  at: string;
}

function normalizeWritingBellMode(mode?: unknown): WritingBellMode {
  return mode === "break" ? "break" : "work";
}

// How long a bell can be *set* for; one minute is the floor.
function normalizeWritingBellDuration(value: unknown, fallback: number): number {
  const seconds = Number(value);
  if (!Number.isFinite(seconds)) return fallback;
  return Math.min(99 * 60, Math.max(60, Math.round(seconds)));
}

// How much is *left*, a different quantity: a bell paused in its last minute
// holds less than a minute. Sending the remainder through the duration floor
// handed those seconds back -- paused at 00:05, reopened at 1 min -- so the
// read-out disagreed with its own status line. Only the ceiling is shared.
function normalizeWritingBellRemaining(value: unknown, fallback: number): number {
  const seconds = Number(value);
  if (!Number.isFinite(seconds)) return fallback;
  return Math.min(99 * 60, Math.max(0, Math.round(seconds)));
}

function formatWritingBellTime(seconds?: unknown): string {
  const safeSeconds = Math.max(0, Math.round(Number(seconds) || 0));
  const minutes = Math.floor(safeSeconds / 60);
  const rest = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function formatWritingBellDisplay(seconds?: unknown): string {
  const safeSeconds = Math.max(0, Math.round(Number(seconds) || 0));
  if (safeSeconds < 60) return formatWritingBellTime(safeSeconds);
  const minutes = Math.ceil(safeSeconds / 60);
  return tr("bell_minutes_left", minutes);
}

function writingBellModeLabel(mode: string = writingBellMode): string {
  return tr(normalizeWritingBellMode(mode) === "break" ? "bell_break" : "bell_work");
}

function setWritingBellStatus(message: string): void {
  if (writingBellStatusEl) writingBellStatusEl.textContent = message;
}

function refreshWritingBellStatusLanguage(): void {
  if (!writingBellStatusEl) return;
  if (writingBellRunning) {
    setWritingBellStatus(tr("bell_running", writingBellModeLabel()));
    return;
  }
  if (writingBellRemaining < writingBellDurations[writingBellMode]) {
    setWritingBellStatus(tr("bell_paused", formatWritingBellTime(writingBellRemaining)));
    return;
  }
  setWritingBellStatus(tr("bell_ready"));
}

function renderWritingBell(): void {
  assignWritingBellMode(normalizeWritingBellMode(writingBellMode));
  assignWritingBellDurations({
    work: normalizeWritingBellDuration(writingBellDurations?.work, 25 * 60),
    break: normalizeWritingBellDuration(writingBellDurations?.break, 5 * 60),
  });
  if (!writingBellRunning) {
    assignWritingBellRemaining(normalizeWritingBellRemaining(writingBellRemaining, writingBellDurations[writingBellMode]));
  }

  if (writingBellTimeEl) writingBellTimeEl.textContent = formatWritingBellDisplay(writingBellRemaining);
  // The right status slot says what this window holds, the way every other
  // accessory's right slot says where its text goes.
  const holds = document.querySelector<HTMLElement>("#writing-bell-holds");
  if (holds) {
    holds.textContent = tr(
      "bell_holds",
      writingBellModeLabel(),
      Math.round(writingBellDurations[writingBellMode] / 60),
    );
  }
  if (writingBellModeEl) {
    for (const button of writingBellModeEl.querySelectorAll<HTMLButtonElement>("[data-bell-mode]")) {
      button.classList.toggle("is-active", button.dataset.bellMode === writingBellMode);
      button.disabled = writingBellRunning;
      if (writingBellRunning) button.dataset.balloonHelpDisabled = "balloon_writing_bell_running";
      else delete button.dataset.balloonHelpDisabled;
    }
  }
  if (writingBellPresetsEl) {
    for (const button of writingBellPresetsEl.querySelectorAll<HTMLButtonElement>("[data-bell-preset]")) {
      button.disabled = writingBellRunning;
      button.classList.toggle(
        "is-active",
        Number(button.dataset.bellPreset) * 60 === writingBellDurations[writingBellMode],
      );
      if (writingBellRunning) button.dataset.balloonHelpDisabled = "balloon_writing_bell_running";
      else delete button.dataset.balloonHelpDisabled;
    }
  }
  if (writingBellStartButton) {
    writingBellStartButton.disabled = writingBellRunning;
    writingBellStartButton.textContent = tr("start");
    if (writingBellRunning) writingBellStartButton.dataset.balloonHelpDisabled = "balloon_writing_bell_running";
    else delete writingBellStartButton.dataset.balloonHelpDisabled;
  }
  if (writingBellPauseButton) {
    writingBellPauseButton.disabled = !writingBellRunning;
    if (writingBellRunning) delete writingBellPauseButton.dataset.balloonHelpDisabled;
    else writingBellPauseButton.dataset.balloonHelpDisabled = "balloon_writing_bell_pause";
  }
  if (writingBellResetButton) writingBellResetButton.disabled = false;
}

function tickWritingBell(): void {
  if (!writingBellRunning) return;
  assignWritingBellRemaining(Math.max(0, Math.ceil((writingBellEndsAt - Date.now()) / 1000)));
  renderWritingBell();
  if (writingBellRemaining <= 0) completeWritingBell();
}

function clearWritingBellTimer(): void {
  if (writingBellTimer) {
    clearInterval(writingBellTimer);
    assignWritingBellTimer(null);
  }
}

// Where the writer was when the interval began. This bell is not a timer that
// measures the writer; it is what lets them stop safely, so it learns the way
// back before it rings.
let writingBellStartedFrom: WritingBellPosition | null = null;

function startWritingBell(): void {
  writingBellStartedFrom = typeof window.currentWritingPosition === "function" ? window.currentWritingPosition() : null;
  assignWritingBellRemaining(normalizeWritingBellRemaining(writingBellRemaining, writingBellDurations[writingBellMode]));
  assignWritingBellRunning(true);
  assignWritingBellEndsAt(Date.now() + writingBellRemaining * 1000);
  clearWritingBellTimer();
  assignWritingBellTimer(setInterval(tickWritingBell, 1000));
  setWritingBellStatus(tr("bell_running", writingBellModeLabel()));
  setStatus(tr("bell_started", writingBellModeLabel(), formatWritingBellTime(writingBellRemaining)));
  renderWritingBell();
  window.AISystem6DeskState.saveDeskState();
  window.AISystem6ControlStrip?.refreshStrip?.();
}

function pauseWritingBell(): void {
  if (!writingBellRunning) return;
  assignWritingBellRemaining(Math.max(1, Math.ceil((writingBellEndsAt - Date.now()) / 1000)));
  assignWritingBellRunning(false);
  assignWritingBellEndsAt(0);
  clearWritingBellTimer();
  setWritingBellStatus(tr("bell_paused", formatWritingBellTime(writingBellRemaining)));
  setStatus(tr("bell_paused", formatWritingBellTime(writingBellRemaining)));
  renderWritingBell();
  window.AISystem6DeskState.saveDeskState();
  window.AISystem6ControlStrip?.refreshStrip?.();
}

/** Closing the window while a tick is live must pause honestly — not keep a silent clock. */
function noteWritingBellClosed(): void {
  const win =
    typeof window.AISystem6WindowManager?.getWindow === "function"
      ? window.AISystem6WindowManager.getWindow("writingBell")
      : document.querySelector<HTMLElement>('[data-window="writingBell"]');
  win?.setAttribute?.("data-tick-after-close", "1");
  win?.setAttribute?.("data-nag", "0");
  if (!writingBellRunning) return;
  assignWritingBellRemaining(Math.max(1, Math.ceil((writingBellEndsAt - Date.now()) / 1000)));
  assignWritingBellRunning(false);
  assignWritingBellEndsAt(0);
  clearWritingBellTimer();
  setWritingBellStatus(tr("bell_closed_while_running", formatWritingBellTime(writingBellRemaining)));
  setStatus(tr("bell_closed_while_running", formatWritingBellTime(writingBellRemaining)));
  renderWritingBell();
  window.AISystem6DeskState.saveDeskState();
  window.AISystem6ControlStrip?.refreshStrip?.();
}

function resetWritingBell(): void {
  assignWritingBellRunning(false);
  assignWritingBellEndsAt(0);
  clearWritingBellTimer();
  assignWritingBellRemaining(writingBellDurations[writingBellMode]);
  setWritingBellStatus(tr("bell_ready"));
  renderWritingBell();
  window.AISystem6DeskState.saveDeskState();
}

function setWritingBellMode(mode: unknown): void {
  if (writingBellRunning) return;
  assignWritingBellMode(normalizeWritingBellMode(mode));
  assignWritingBellRemaining(writingBellDurations[writingBellMode]);
  setWritingBellStatus(tr("bell_ready"));
  renderWritingBell();
  window.AISystem6DeskState.saveDeskState();
}

function setWritingBellMinutes(minutes: unknown): void {
  if (writingBellRunning) return;
  const seconds = normalizeWritingBellDuration(Number(minutes) * 60, writingBellDurations[writingBellMode]);
  writingBellDurations[writingBellMode] = seconds;
  assignWritingBellRemaining(seconds);
  setWritingBellStatus(tr("bell_ready"));
  renderWritingBell();
  window.AISystem6DeskState.saveDeskState();
}

// The bell does not invent a channel of its own. The desk already has one: a
// system message with a button that opens and focuses a named window. So the
// bell knocks there, and the button is the way back to the sentence.
function knockAfterWritingBell(): void {
  const where =
    (typeof window.currentWritingPosition === "function" ? window.currentWritingPosition() : null) || writingBellStartedFrom;
  if (typeof pushSystemNotification !== "function") return;
  if (!where) {
    pushSystemNotification(tr("bell_stopped"), {
      replaceId: writingBellNotificationId,
      messageKey: "bell_stopped",
      messageArgs: [],
    });
    return;
  }
  writingBellNotificationId = pushSystemNotification(tr("bell_stopped_here", where.title), {
    windowName: where.window,
    actionLabelKey: "back",
    replaceId: writingBellNotificationId,
    messageKey: "bell_stopped_here",
    messageArgs: [where.title],
  });
}

let writingBellNotificationId = "";

function completeWritingBell(): void {
  const completedMode = writingBellMode;
  assignWritingBellRunning(false);
  assignWritingBellEndsAt(0);
  clearWritingBellTimer();
  assignWritingBellRemaining(writingBellDurations[writingBellMode]);
  const message = tr("bell_done", writingBellModeLabel(completedMode));
  setWritingBellStatus(tr(completedMode === "work" ? "bell_work_done_hint" : "bell_break_done_hint"));
  setStatus(message);
  // A timer that stops the writer to be dismissed is the timer interrupting the
  // work it was measuring. The bell already rings in the desk's own channels —
  // the status line says the interval is over, the knock below carries the way
  // back to the sentence, and the next interval loads straight away.
  // Journey gates: never auto-open the bell or a streak modal; Start stays voluntary.
  knockAfterWritingBell();
  playSystemSound("alert");
  assignWritingBellMode(completedMode === "work" ? "break" : "work");
  assignWritingBellRemaining(writingBellDurations[writingBellMode]);
  setWritingBellStatus(tr("bell_next_ready", writingBellModeLabel()));
  renderWritingBell();
  window.AISystem6DeskState.saveDeskState();
  window.AISystem6ControlStrip?.refreshStrip?.();
  window.AISystem6JourneyGates?.syncDeskProbe?.();
}

function getWritingBellState(): {
  mode: string;
  durations: { work: number; break: number };
  remaining: number;
  running: boolean;
  endsAt: number;
} {
  if (writingBellRunning) {
    assignWritingBellRemaining(Math.max(0, Math.ceil((writingBellEndsAt - Date.now()) / 1000)));
  }
  return {
    mode: writingBellMode,
    durations: { ...writingBellDurations },
    remaining: writingBellRemaining,
    running: writingBellRunning,
    endsAt: writingBellEndsAt,
  };
}

interface WritingBellRestoreInput {
  mode?: unknown;
  durations?: { work?: unknown; break?: unknown };
  remaining?: unknown;
  running?: unknown;
  endsAt?: unknown;
}

export function restoreWritingBellState(state?: WritingBellRestoreInput): void {
  state ||= {};
  assignWritingBellMode(normalizeWritingBellMode(state.mode));
  assignWritingBellDurations({
    work: normalizeWritingBellDuration(state.durations?.work, 25 * 60),
    break: normalizeWritingBellDuration(state.durations?.break, 5 * 60),
  });
  assignWritingBellRemaining(normalizeWritingBellRemaining(state.remaining, writingBellDurations[writingBellMode]));
  assignWritingBellRunning(Boolean(state.running && Number(state.endsAt) > Date.now()));
  assignWritingBellEndsAt(writingBellRunning ? Number(state.endsAt) : 0);
  clearWritingBellTimer();
  if (writingBellRunning) {
    assignWritingBellTimer(setInterval(tickWritingBell, 1000));
    tickWritingBell();
    setWritingBellStatus(tr("bell_running", writingBellModeLabel()));
  } else {
    assignWritingBellRemaining(Math.min(writingBellRemaining, writingBellDurations[writingBellMode]));
    setWritingBellStatus(tr("bell_ready"));
  }
  renderWritingBell();
}

let writingBellMounted = false;

function mountWritingBellRuntime(): boolean {
  if (writingBellMounted) return true;
  writingBellMounted = true;
  writingBellModeEl?.addEventListener("click", (event) => {
    const mode = (event.target as Element | null)?.closest<HTMLElement>("[data-bell-mode]")?.dataset.bellMode;
    if (mode) setWritingBellMode(mode);
  });
  writingBellPresetsEl?.addEventListener("click", (event) => {
    const minutes = Number(
      (event.target as Element | null)?.closest<HTMLElement>("[data-bell-preset]")?.dataset.bellPreset || 0,
    );
    if (minutes) setWritingBellMinutes(minutes);
  });
  writingBellStartButton?.addEventListener("click", startWritingBell);
  writingBellPauseButton?.addEventListener("click", pauseWritingBell);
  writingBellResetButton?.addEventListener("click", resetWritingBell);
  return true;
}

const writingBellWindow = {
  normalizeWritingBellMode,
  normalizeWritingBellDuration,
  normalizeWritingBellRemaining,
  formatWritingBellTime,
  formatWritingBellDisplay,
  writingBellModeLabel,
  setWritingBellStatus,
  refreshWritingBellStatusLanguage,
  renderWritingBell,
  tickWritingBell,
  clearWritingBellTimer,
  startWritingBell,
  pauseWritingBell,
  noteWritingBellClosed,
  resetWritingBell,
  setWritingBellMode,
  setWritingBellMinutes,
  knockAfterWritingBell,
  completeWritingBell,
  getWritingBellState,
  restoreWritingBellState,
  mountWritingBellRuntime,
} as const;

export function installWritingBellWindow(): void {
  Object.assign(window, writingBellWindow);
}
