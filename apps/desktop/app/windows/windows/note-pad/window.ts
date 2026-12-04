// The Note Pad desk accessory, whole: its slips (the writer's pages, kept in
// desk settings), the slip chrome, the destination cycle (TeachText /
// Scrapbook / ClioTalk), Send, New Slip and the paging, the origin it records
// before it opens, and its mount listeners.
//
// The window's static markup (the slip strip, the textarea and the verbs) stays
// in index.html: this window only reads and writes its cells. What stays
// classic is what other surfaces also use: the shared send-to-destination path,
// the settings capture/restore (persistence-status.js), the desk handles and
// `saveDeskState`, and Stickies, where a "send to Note Pad" line now lands.
//
// The module that owned it (features/teachtext-accessories.js) rides the boot
// bundle, so this window does not wait for a lazy loader: it is built into its
// own eager bundle, app/islands/desk-note-pad.js, listed in appModulePaths
// right after that module (template §5), and installs at evaluation. The path
// is the same for Note Pad's smaller sibling, Clipboard.

import { paintDeskIsland, tr } from "../../../core/config.ts";
import { playSystemSound } from "../../../core/desktop-runtime.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { sendTextToDestination } from "../../../features/teachtext-accessories.ts";
import { assignNotePadDestination, assignNotePadPageIndex, assignNotePadPages, notePadDestination, notePadNextButton, notePadPageIndex, notePadPageLabelEl, notePadPages, notePadPrevButton, notePadTextInput } from "../../../../app.ts";

interface NotePadPage {
  text: string;
  from: null;
}

interface NotePadFields {
  destination: HTMLElement;
  send: HTMLButtonElement;
}

let notePadParts: NotePadFields | null = null;

// Older desks saved plain strings, and older desks stamped an origin. Both
// shapes are read and neither is kept. Nothing is ever dropped to make room —
// a page that rolls off is a lost thought.
function normalizeNotePadPages(pages?: unknown): NotePadPage[] {
  const normalized = Array.isArray(pages)
    ? pages.map((page: unknown) => {
        const record = page as { text?: unknown } | null;
        return typeof page === "string" ? { text: page, from: null } : { text: String(record?.text ?? ""), from: null };
      })
    : [];
  return normalized.length ? normalized : [{ text: "", from: null }];
}

function currentNotePadSlip(): NotePadPage {
  assignNotePadPages(normalizeNotePadPages(notePadPages));
  assignNotePadPageIndex(Math.min(Math.max(0, notePadPageIndex), notePadPages.length - 1));
  return notePadPages[notePadPageIndex] as NotePadPage;
}

// Every part except the four long-standing handles is found from the window
// itself, so a new control cannot take the boot down by drifting out of one of
// the three places a DOM handle must be declared.
function notePadFields(): NotePadFields | null {
  if (notePadParts?.destination?.isConnected) return notePadParts;
  const root = document.querySelector<HTMLElement>('[data-window="notePad"]');
  if (!root) return null;
  const destination = root.querySelector<HTMLElement>("#note-pad-destination");
  const send = root.querySelector<HTMLButtonElement>("#note-pad-send");
  if (!destination || !send) return null;
  notePadParts = { destination, send };
  return notePadParts;
}

const notePadDestinations = ["teachtext", "scrapbook", "assistant"];

function notePadDestinationLabel(dest: string = notePadDestination): string {
  const labels: Record<string, string> = {
    teachtext: tr("send_to_teachtext"),
    scrapbook: tr("send_to_scrapbook"),
    assistant: tr("send_to_assistant"),
  };
  return labels[dest] || labels.teachtext || "";
}

function cycleNotePadDestination(): void {
  const next = (notePadDestinations.indexOf(notePadDestination) + 1) % notePadDestinations.length;
  assignNotePadDestination(String(notePadDestinations[next] || ""));
  renderNotePadPage();
  window.AISystem6DeskState.saveDeskState();
}

function syncCurrentNotePadPage(): void {
  currentNotePadSlip().text = notePadTextInput.value;
}

function renderNotePadPage(): void {
  const slip = currentNotePadSlip();
  // Writing the same value back would reset the caret (and end a real input
  // method's composition) on every chrome repaint. The classic write was
  // unconditional; only an actual page change differs.
  const text = slip?.text || "";
  if (notePadTextInput.value !== text) notePadTextInput.value = text;
  paintDeskIsland("statusCell", notePadPageLabelEl, {
    text: String(tr("note_pad_slip", notePadPageIndex + 1, notePadPages.length)),
  });
  notePadPrevButton.disabled = notePadPageIndex === 0;
  notePadNextButton.disabled = false;

  const parts = notePadFields();
  if (!parts) return;
  paintDeskIsland("statusCell", parts.destination, {
    text: String(notePadDestinationLabel()),
  });
  // Sending is the only thing this window does with a page, so it is the one
  // default. Going back to where you were belongs to Hold That Thought.
  parts.send.classList.add("default");
  // Empty slip: grey Send and explain once (shared grey-affordance shell).
  parts.send.disabled = !String(notePadTextInput.value || "").trim();
}

function goToNotePadPage(index: number): void {
  syncCurrentNotePadPage();
  assignNotePadPageIndex(Math.min(Math.max(0, index), notePadPages.length - 1));
  renderNotePadPage();
  window.AISystem6DeskState.saveDeskState();
}

function addNotePadPage(): void {
  syncCurrentNotePadPage();
  notePadPages.splice(notePadPageIndex + 1, 0, { text: "", from: null });
  assignNotePadPageIndex(notePadPageIndex + (1));
  renderNotePadPage();
  notePadTextInput.focus();
  window.AISystem6DeskState.saveDeskState();
}

function goToNextNotePadPage(): void {
  syncCurrentNotePadPage();
  if (notePadPageIndex >= notePadPages.length - 1) {
    addNotePadPage();
    return;
  }
  goToNotePadPage(notePadPageIndex + 1);
}

// Where the writer is, as the system sees it: the front window and the caret
// inside it. This is read before anything moves, because once the pad opens the
// active element is the pad's own field.
function currentWritingPosition(): {
  window: string;
  title: string;
  caret: number | null;
  at: string;
} | null {
  const field = document.activeElement as HTMLElement | null;
  const win =
    (field?.closest(".window") as HTMLElement | null) ||
    document.querySelector<HTMLElement>(".window.is-active:not(.is-hidden):not(.is-collapsed)");
  const name = win?.dataset.window;
  if (!name || name === "notePad") return null;
  const inField =
    !!field &&
    !!win?.contains(field) &&
    (field.tagName === "TEXTAREA" ||
      field.tagName === "INPUT" ||
      (field as HTMLElement & { isContentEditable?: boolean }).isContentEditable === true);
  const selectionStart = (field as HTMLInputElement | null)?.selectionStart;
  return {
    window: name,
    title: win?.querySelector(".title-bar h2")?.textContent?.trim() || name,
    caret: inField && Number.isFinite(selectionStart) ? (selectionStart as number) : null,
    at: new Date().toISOString(),
  };
}

// A line sent "to the Note Pad" lands as a note in Stickies (2026-10-31).
// Stickies' API exists only once its module has loaded, so it is read inside
// the .then, never before; a missing API throws, as the classic call did.
function appendToNotePad(text?: unknown): Promise<unknown> {
  return window.AISystem6LazyLoader.ensureTodoDaModule()
    .then(() => window.AISystem6Stickies!.add!({ text }))
    .then(() => window.openStickies("notes"));
}

function sendNotePadPage(dest: string = notePadDestination): void {
  syncCurrentNotePadPage();
  const text = notePadTextInput.value.trim();
  if (!text) {
    setStatus(tr("note_pad_empty_send"));
    playSystemSound("alert");
    return;
  }

  const labels: Record<string, string> = {
    teachtext: "TeachText",
    scrapbook: tr("scrapbook"),
    assistant: tr("assistant"),
  };
  sendTextToDestination(text, dest);
  // Destination paint is owned by sendTextToDestination; refresh this pad so
  // multi-page chrome (slip index / destination label) never lags the send.
  renderNotePadPage();
  // A Desk Accessory has no status strip of its own, so this receipt lands in
  // ClioTalk's info bar -- invisible whenever ClioTalk is closed, which is most
  // of the time someone is using the Note Pad. Handing a slip to another window
  // is exactly the kind of thing a writer must be able to confirm happened, so
  // it is escalated to the Notification Center rather than dropped.
  setStatus(tr("note_sent", labels[dest] || dest), { notify: true, windowName: dest });
  playSystemSound("save");
}

let notePadMounted = false;

function mountNotePadRuntime(): boolean {
  if (notePadMounted) return true;
  notePadMounted = true;
  notePadTextInput.addEventListener("input", () => {
    syncCurrentNotePadPage();
    const parts = notePadFields();
    if (parts?.send) parts.send.disabled = !String(notePadTextInput.value || "").trim();
    window.AISystem6DeskState.saveDeskState();
  });
  notePadPrevButton.addEventListener("click", () => goToNotePadPage(notePadPageIndex - 1));
  notePadNextButton.addEventListener("click", goToNextNotePadPage);
  return true;
}

const notePadWindow = {
  normalizeNotePadPages,
  currentNotePadSlip,
  notePadFields,
  notePadDestinationLabel,
  cycleNotePadDestination,
  syncCurrentNotePadPage,
  renderNotePadPage,
  goToNotePadPage,
  addNotePadPage,
  goToNextNotePadPage,
  currentWritingPosition,
  appendToNotePad,
  sendNotePadPage,
  mountNotePadRuntime,
  notePadDestinations,
} as const;

export function installNotePadWindow(): void {
  Object.assign(window, notePadWindow);
}

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    currentWritingPosition: typeof currentWritingPosition;
  }
}
