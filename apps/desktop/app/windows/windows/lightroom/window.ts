// 文字亮室 / Lightroom, the window that develops a text: its frame, the subject
// line, the notices above the paper, the preset picker, the paper while a layer
// is soloed or two texts are compared, and the rows of the menus that name an
// object (versions, documents, voices). Stack plan M4
// (internal/plans/DESK-TS-PREACT-MIGRATION-2026-12-02.md).
//
// What is not here, and why it stays where it is:
//   - the record and route layer in features/draft-desk.ts (lightroomSubject,
//     lightroomWriteDecision, the write lease, lightroomBodyText, the menu row
//     builders): Quick Draft, the manuscript and the menus call these by name,
//     and they answer from the draft's own record, which this window only reads;
//   - the develop model in features/lightroom-develop.ts (history, solo,
//     compare, presets, the delegated click and change handling): it gathers
//     the facts and hands them to the draw functions below;
//   - the status line (#lightroom-status), a live region with a dozen
//     writers across the Quick Draft chain, and the menu bar's own rows, which
//     the bar paints and this window only restyles.
//
// Typing surfaces: the frame holds two text inputs (the active layer's mask and
// the protected ranges). It is written once as markup through createWindow, so
// Preact never renders, re-keys or replaces them; every slot below sits outside
// them (IME ruling 2026-11-17).
//
// Loaded by the Quick Draft lazy bundle (app/windows/apps/quick-draft.js);
// draft-desk.js installs it at the slot installLightroomWindow() ran in.
//
// Contracts: tests/features/draft-desk*.test.mjs, lightroom-develop.test.mjs

import { h } from "preact";
import { translations } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { markupOf } from "../../markup.ts";
import { drawInto } from "../../slot.ts";
import { drawAfresh } from "../quick-draft-editor/paper.ts";
import {
  type LightroomCompareInput,
  type LightroomComparePaper,
  type LightroomMenuRow,
  type LightroomNoticesView,
  type LightroomPresetOption,
  type LightroomSoloPaper,
  lightroomSubjectLine,
  splitSegments,
} from "./model.ts";
import {
  LightroomComparePaperView,
  LightroomMenuRows,
  LightroomNotices,
  LightroomPane,
  LightroomPresetOptions,
  LightroomSoloPaperView,
  LightroomStatus,
} from "./view.tsx";

/** The notices above the paper; null empties them. */
function drawLightroomNotices(host: HTMLElement, notices: LightroomNoticesView | null): void {
  drawAfresh(host, "lightroom-notices", notices ? h(LightroomNotices, { notices }) : null);
}

/** The preset picker's options. The caller sets the select's value after. */
function drawLightroomPresetOptions(select: HTMLSelectElement, options: LightroomPresetOption[]): void {
  drawAfresh(select, "lightroom-presets", h(LightroomPresetOptions, { options }));
}

/** The paper while one layer is soloed. */
function drawLightroomSoloPaper(paper: HTMLElement, view: LightroomSoloPaper): void {
  drawAfresh(paper, "lightroom-solo", h(LightroomSoloPaperView, { paper: view }));
}

/** The paper while two texts are compared. */
function drawLightroomComparePaper(paper: HTMLElement, input: LightroomCompareInput): void {
  const view: LightroomComparePaper =
    input.mode === "split"
      ? { mode: "split", note: input.note, segments: splitSegments(input.sourceBody, input.afterText, input.hunks) }
      : input;
  drawAfresh(paper, "lightroom-compare", h(LightroomComparePaperView, { paper: view }));
}

/** The rows of a menu that names objects, or the one line that says there are none. */
function drawLightroomMenuRows(popover: HTMLElement, rows: LightroomMenuRow[]): void {
  drawAfresh(popover, "lightroom-menu-rows", h(LightroomMenuRows, { rows, empty: tr("lightroom_rows_empty") }));
}

/**
 * Is this title one the product wrote, rather than one the writer chose?
 *
 * "An empty stored title means it was derived" was the obvious test and it is
 * WRONG: the derived default is persisted, so a fresh draft stores the literal
 * string "Quick Draft" and reads back looking exactly like a writer's choice.
 * Measured in a browser — the guard built on that assumption never fired once.
 *
 * So compare against the default in every language that is loaded. When no
 * table can answer, the answer is "not default", which is the safe direction:
 * a title we cannot prove we wrote is never overwritten.
 */
function isDerivedQuickDraftTitle(title: unknown): boolean {
  const value = String(title || "").trim();
  if (!value) return true;
  const tables = (typeof translations !== "undefined" && translations) || window.AISystem6Data?.translations || {};
  return Object.keys(tables).some((language) => {
    const entry = tables[language]?.quick_draft_title;
    const resolved = typeof entry === "function" ? entry() : entry;
    return String(resolved || "").trim() === value;
  });
}

function drawLightroomSubject(subject: HTMLElement, text: string): void {
  drawInto(subject, "lightroom-subject", text || null);
}

// Re-render hook for applyLanguage. The subject is painted from a record rather
// than from data-i18n, so nothing in applyLanguage reached it and switching
// language with the window open left the previous language's word on screen
// until it was closed and reopened.
//
// Opening the window writes the label whatever it says; a language switch only
// redraws one the product itself wrote.
function renderLightroomSubject({ force = false } = {}) {
  const subject = document.getElementById("lightroom-subject");
  if (!subject) return;
  // A developed subject names itself, with the read-only badge beside the
  // name. The draft's title must never overwrite it — that is how the status
  // bar came to claim one document while the views showed another.
  if (window.lightroomSubject) {
    // The name, and the window the darkroom writes it through -- or, when it
    // may not write, the window that holds the pen.
    const decision = window.AISystem6DraftDesk.lightroomWriteDecision();
    const owner = tr(`lightroom_owner_${decision.owner}`);
    const badge = decision.canWrite ? tr("lightroom_writes_through", owner) : tr("lightroom_held_by", owner);
    drawLightroomSubject(subject, lightroomSubjectLine(String(window.lightroomSubject.name || ""), badge));
    return;
  }
  const record = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record;
  const workspace = normalizeQuickDraftRecord(record).workspace;
  // A derived title is RECOMPUTED, never re-read. The stored copy is the
  // default frozen in whatever language it was first written in, and
  // normalizeQuickDraftRecord hands that frozen string straight back — so
  // re-rendering from it repaints the old language, which is the bug wearing a
  // different hat. Measured: the guard alone was not enough.
  if (isDerivedQuickDraftTitle(record?.workspace?.title)) {
    drawLightroomSubject(
      subject,
      typeof window.titleFromBody === "function"
        ? String(window.titleFromBody(workspace.body) || "")
        : String(workspace.title || ""),
    );
    return;
  }
  // The writer's own title. Written when the window opens, never overwritten
  // by a language switch.
  if (force) drawLightroomSubject(subject, String(workspace.title || ""));
}

// The lightroom's markup travels with the module that renders it. It was in
// index.html, so every boot paid 13,677 bytes for a window most sessions never
// open -- and window.AISystem6WindowManager.openWindow already loads this module before it looks the window
// up, so nothing had to change on the entry path.
function createLightroomFrame(): void {
  if (typeof document === "undefined") return;
  if (document.querySelector?.('[data-window="lightroom"]')) return;
  // The loader puts the shell ahead of this file, so a browser always has it.
  // Contract tests execute this module against a stubbed document with no shell
  // and no desktop to build into; there is no window to install there, and a
  // throw at module scope would take the whole contract down with it.
  const shell = window.AISystem6ApplicationShell;
  if (!shell) return;
  shell.createWindow({
    windowName: "lightroom",
    windowClass: "lightroom-window",
    labelledBy: "lightroom-title",
    titleKey: "lightroom_title",
    title: "文字亮室",
    statusClass: "compact-status-bar lightroom-details",
    statusHtml: markupOf(h(LightroomStatus, null)),
    paneClass: "lightroom-pane",
    paneHtml: markupOf(h(LightroomPane, null)),
  });
}

const lightroomWindowApi = Object.freeze({
  drawNotices: drawLightroomNotices,
  drawPresetOptions: drawLightroomPresetOptions,
  drawSoloPaper: drawLightroomSoloPaper,
  drawComparePaper: drawLightroomComparePaper,
  drawMenuRows: drawLightroomMenuRows,
});

export type LightroomWindowApi = typeof lightroomWindowApi;

export function installLightroomWindow(): void {
  window.AISystem6LightroomWindow = lightroomWindowApi;
  window.renderLightroomSubject = renderLightroomSubject;
  createLightroomFrame();
}
