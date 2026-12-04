// @ts-check
import { aboutStartup, applyLanguage, assignAboutStartup, assignClioOnboardingCompleted, assignWriterMode, clioOnboardingCompleted, promptInput, } from "../../app.ts";
import { revealMultiFinderSwitcherHint } from "../core/balloon-help.ts";
import { renderClioTalkWelcome, syncClioTalkSendButton } from "../core/chat-messages.ts";
import { clearSideAskMode, setAssistantDesklet, tileWindows } from "../core/window-manager.ts";
import { newTextDocument } from "./documents-chat.ts";
import { setControlTab } from "../windows/windows/control-panel/window.ts";

(() => {
// Writer-mode transitions and the Clio-first introduction.

// A local handle on the desk-state save (floppy budget).
const saveWG = window.AISystem6DeskState.saveDeskState;

// Entering and leaving both close and open windows, and both are async, so a
// second transition that starts before the first settles interleaves their
// closes and opens. The mode is entered once at boot today, which cannot
// collide -- this guard is what a switch would need, and is kept because
// leaveWriterMode still fires whenever the writer moves to another app.
let writerModeTransition: Promise<void>|null = null;

async function enterWriterMode() {
  if (writerModeTransition) await writerModeTransition;
  writerModeTransition = enterWriterModeNow().finally(() => { writerModeTransition = null; });
  return writerModeTransition;
}

async function enterWriterModeNow() {
  assignWriterMode( true);
  document.body.classList.add("is-writer-mode");

  // The writing surface first, then one sweep.
  //
  // Sweeping first and opening second looked right and was not: opening the
  // manuscript brings the route's own views back with it, so Question Sheet
  // survived a sweep that had already run. Putting the sweep last means
  // anything the opens bring along is swept too, and the mode does not have to
  // know which step produces which window.
  //
  // The set names what STAYS. This used to be a list of 31 windows to close,
  // written when the desk had about 40; the desk has 73 now and the list had
  // never been updated, so a mode whose whole job is "clear the desk" was
  // leaving Question Sheet, Outline, 文字亮室, Quick Draft and every game
  // exactly where they were. A close-list is wrong for this by construction --
  // it needs editing whenever anyone adds a window, and nothing fails when they
  // forget. A window added tomorrow is swept by a mode that never heard of it.
  //
  // What stays: the manuscript, ClioTalk, and the route the manuscript belongs
  // to. The route stops are here because today's manuscript arrives WITH its
  // linked views -- opening TeachText brings them back on a later tick, so a
  // mode that swept them would be fighting the route rather than clearing the
  // desk. Everything else goes: games, labs, accessories, Finder, and anything
  // added after this was written.
  //
  // Not to be confused with writerModeCssOwnedWindows (window-manager.js):
  // those four are the windows whose geometry writer-mode CSS places IF they
  // are opened. Searcher and the Context Panel stay summonable while writing;
  // they are simply not part of the arrangement the mode opens with.
  const writerModeKeepsOpen = new Set([
    "teachText", "assistant",
    "questionSheet", "outline", "sectionDrafts", "reviewDesk",
  ]);

  if ((AISystem6WindowManager.getWindow("teachText") as HTMLElement).classList.contains("is-hidden")) newTextDocument();
  else await window.AISystem6WindowManager.openWindow("teachText");
  await window.AISystem6WindowManager.openWindow("assistant");
  setAssistantDesklet(true);

  window.AISystem6WindowManager.focusWindow(AISystem6WindowManager.getWindow("teachText"));
  applyLanguage();

  // The sweep runs LAST, after every step that can put a window on the desk.
  // Opening the manuscript brings the route's linked views back on a later
  // tick, and applyLanguage() re-renders Note Pad, TeachText, the ask bars and
  // the alarm clock -- so a sweep placed before either of them cleared a desk
  // that was about to be repopulated. Measured: Question Sheet survived an
  // earlier sweep, then Note Pad survived a later one.
  await Promise.all(
    Array.from(document.querySelectorAll(".window[data-window]"))
      .map((win) => (win as HTMLElement).dataset.window)
      .filter((name) => name && !writerModeKeepsOpen.has(name))
      .map((name) => window.AISystem6WindowManager.closeWindow((name as string), true)),
  );

  saveWG();
}

async function leaveWriterMode() {
  if (writerModeTransition) await writerModeTransition;
  writerModeTransition = Promise.resolve(leaveWriterModeNow()).finally(() => { writerModeTransition = null; });
  return writerModeTransition;
}

function leaveWriterModeNow() {
  assignWriterMode( false);
  clearSideAskMode();
  document.body.classList.remove("is-writer-mode");
  setAssistantDesklet(false);
  window.AISystem6WindowManager.openWindow("assistant");
  tileWindows();
  applyLanguage();
  saveWG();
}

function isClioIntroductionActive() {
  return !clioOnboardingCompleted;
}

// The introduction is About's "First time here" face. Any of its three doors
// finishes it, and so does an ordinary ClioTalk exchange; a finished door also
// clears "Show this window at startup".
async function completeClioOnboarding(reason = "completed") {
  if (clioOnboardingCompleted) return false;
  assignClioOnboardingCompleted( true);
  if (aboutStartup.show !== true) assignAboutStartup( { ...aboutStartup, show: false });
  await saveWG();
  window.dispatchEvent(new CustomEvent("ai-system6:clio-onboarding-complete", {
    detail: { reason },
  }));
  window.requestAnimationFrame(() => revealMultiFinderSwitcherHint());
  return true;
}

async function openAboutFirstTime({ startup = false } = {}) {
  await window.AISystem6LazyLoader.ensureAboutModule();
  return window.AISystem6About.open({ face: "first", startup });
}

async function useThisWindowForClio() {
  const result = await window.AISystem6WriteLease?.requestTakeover?.();
  if (!result?.ok) {
    if (result?.reason === "unsaved-work" || result?.reason === "timeout") {
      window.AISystem6WriteLease?.showDenied?.();
    } else {
      window.AISystem6WriteLease?.showConflict?.();
    }
    return false;
  }
  window.AISystem6WriteLease?.syncReadOnlySurface?.();
  renderClioTalkWelcome();
  syncClioTalkSendButton();
  promptInput?.focus();
  return true;
}

async function openModelSettings() {
  await window.AISystem6WindowManager.openWindow("control");
  if (typeof setControlTab === "function") setControlTab();
}

// Writer Guide's coordination surface (P4 pre-B/B6): the onboarding flow and
// the Writer Mode entry points the desk, boot and the menus call.
window.AISystem6WriterGuide = Object.freeze({
  enterWriterMode,
  leaveWriterMode,
  isClioIntroductionActive,
  completeClioOnboarding,
  openAboutFirstTime,
  useThisWindowForClio,
  openModelSettings,
});
})();
