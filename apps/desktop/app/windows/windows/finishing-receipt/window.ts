// The Finishing Receipt window, whole: the window it builds, the receipt's
// arithmetic over the burned item and the stored revisions, the restore path,
// the reopen / burn entry points and the phone clamp.
//
// Burning the Project CD is where the writing route ends, so this is where the
// work is receipted. Every line is read back from what was actually stored --
// the burned item and the document revisions behind it. A field whose source
// is missing is dropped from the receipt; it is never estimated, rounded up,
// or filled with a compliment. The receipt states facts and stops; it does not
// grade the writing, score it, or encourage the writer to keep going.
//
// Its classic module (features/project-cd-print.js) is lazy, so the window
// installs when that module loads, and the loader brings the islands bundle and
// the application shell in first (template §2). The shared diff/revision
// readers, the word counter, the viewport helpers, the Project CD records and
// the status line stay classic.

import { currentLanguage } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import {
  compareDocumentRevisions,
  type DocumentRevision,
  lcsLineDiff,
  listDocumentRevisions,
} from "../../../core/document-revisions.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { clampWindowToViewport, isNarrowViewport } from "../../../core/window-manager.ts";
import { getSelectedProjectCdItem } from "../../../features/export-import.ts";

interface ReceiptRevision {
  body?: string;
  createdAt?: string;
}

interface ReceiptItem {
  id?: unknown;
  title?: unknown;
  body?: unknown;
  burnedAt?: unknown;
  updatedAt?: unknown;
  sourceDocumentId?: unknown;
  projectId?: string | null;
  metadata?: { wordCount?: unknown } | null;
}

interface FinishingReceipt {
  title: string;
  burnedAt: string;
  words: number;
  drafts: number;
  startedAt: string;
  elapsedDays: number;
  openingRewrites: number;
  keptLines: number;
  totalLines: number;
  keptQuote: string;
  keptQuoteTruncated: boolean;
}

const receiptQuoteMaxChars = 140;

// Markdown scaffolding (headings, list markers, rules, tables, fences) is not
// a sentence, so it cannot stand as "the line you wrote in the first draft".
// A title surviving to the final draft is a different, weaker fact.
const receiptStructuralLine = /^(?:#{1,6}\s|>|[-*+]\s|\d+[.)]\s|```|~~~|-{3,}|={3,}|\||!\[|\[)/;

function receiptContentLines(body?: unknown): string[] {
  return String(body || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function isReceiptQuotableLine(line?: unknown): boolean {
  const text = String(line || "").trim();
  if (!text) return false;
  return !receiptStructuralLine.test(text);
}

// "The opening" is the first line a reader actually reads, which is the first
// prose line, not the title.
function receiptOpeningLine(body?: unknown): string {
  return receiptContentLines(body).find(isReceiptQuotableLine) || "";
}

// Lines present in both the first draft and the burned text, in order.
//
// This is the machine behind "you wrote this in the first draft and it is
// still here": a longest-common-subsequence over content lines, which is the
// only comparison that survives repeated lines and moved paragraphs. Blank
// lines are removed first so that a survivor means surviving text.
//
// lcsLineDiff builds an O(m*n) table, so above the cap the shipped guarded
// comparison runs instead. Its fallback reports fewer survivors than really
// exist, never more -- the receipt may under-claim, it may not over-claim.
function receiptKeptLines(firstBody?: unknown, finalBody?: unknown): string[] {
  const older = receiptContentLines(firstBody);
  const newer = receiptContentLines(finalBody);
  if (!older.length || !newer.length) return [];
  if (older.length * newer.length <= 250_000) {
    return lcsLineDiff(older, newer).unchangedLines;
  }
  return compareDocumentRevisions(
    { body: older.join("\n") } as DocumentRevision,
    { body: newer.join("\n") } as DocumentRevision,
  ).unchangedLines.filter(Boolean);
}

function receiptWholeDaysBetween(fromIso?: unknown, toIso?: unknown): number {
  const from = Date.parse(String(fromIso || ""));
  const to = Date.parse(String(toIso || ""));
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return 0;
  return Math.floor((to - from) / 86400000);
}

/**
 * Assemble the receipt from stored facts only. Pure: it reads the burned item
 * and the revision list it is handed, and touches no DOM and no clock.
 */
function buildFinishingReceipt(item?: ReceiptItem | null, revisions: ReceiptRevision[] = []): FinishingReceipt | null {
  if (!item) return null;
  const body = String(item.body || "");
  const burnedAt = String(item.burnedAt || item.updatedAt || "");
  const ordered = revisions
    .filter((revision) => revision && typeof revision.body === "string")
    .slice()
    .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
  const first = ordered[0] || null;
  // Compare drafts by their text, not by their bytes. The burn re-serializes
  // the manuscript, so a blank line or a trailing newline can differ without
  // anything having been written.
  const draftKeys = ordered.map((revision) => receiptContentLines(revision.body).join("\n"));

  const storedWordCount = Number(item.metadata?.wordCount);
  const receipt: FinishingReceipt = {
    title: String(item.title || "").replace(/\.md$/i, ""),
    burnedAt,
    words:
      Number.isFinite(storedWordCount) && storedWordCount > 0
        ? storedWordCount
        : window.AISystem6ExportImport.countMarkdownWords(body),
    // Distinct stored versions, not stored revisions. The burn writes its own
    // revision of text the writer already saved, and counting that as another
    // draft would inflate the work.
    drafts: draftKeys.reduce(
      (count, key, index) => (index === 0 || key !== draftKeys[index - 1] ? count + 1 : count),
      0,
    ),
    startedAt: first ? String(first.createdAt || "") : "",
    elapsedDays: 0,
    openingRewrites: 0,
    keptLines: 0,
    totalLines: receiptContentLines(body).length,
    keptQuote: "",
    keptQuoteTruncated: false,
  };

  if (!first) return receipt;

  receipt.elapsedDays = receiptWholeDaysBetween(receipt.startedAt, burnedAt);

  // How many times the opening was replaced, counted over the stored chain.
  // The burn writes its own revision, so the final text is already the last
  // link and adding it again would count nothing twice.
  let opening = receiptOpeningLine(first.body);
  ordered.slice(1).forEach((revision) => {
    const next = receiptOpeningLine(revision.body);
    if (next && next !== opening) {
      receipt.openingRewrites += 1;
      opening = next;
    }
  });

  const kept = receiptKeptLines(first.body, body);
  receipt.keptLines = kept.length;
  const quotable = kept.find(isReceiptQuotableLine) || "";
  if (quotable.length > receiptQuoteMaxChars) {
    receipt.keptQuote = `${quotable.slice(0, receiptQuoteMaxChars)}…`;
    receipt.keptQuoteTruncated = true;
  } else {
    receipt.keptQuote = quotable;
  }
  return receipt;
}

function receiptLocaleTag(): string {
  return currentLanguage === "zh" ? "zh-CN" : "en-US";
}

function receiptDateText(iso?: unknown): string {
  const parsed = Date.parse(String(iso || ""));
  if (!Number.isFinite(parsed)) return "";
  return new Date(parsed).toLocaleDateString(receiptLocaleTag());
}

function appendReceiptRow(listEl: Element, labelKey: string, value: string): void {
  if (!value) return;
  const term = document.createElement("dt");
  term.textContent = tr(labelKey);
  const detail = document.createElement("dd");
  detail.textContent = value;
  listEl.append(term, detail);
}

function renderFinishingReceipt(receipt: FinishingReceipt): boolean {
  const nameEl = document.querySelector("#finishing-receipt-name");
  const kindEl = document.querySelector("#finishing-receipt-kind");
  const statsEl = document.querySelector("#finishing-receipt-stats");
  const keptEl = document.querySelector<HTMLElement>("#finishing-receipt-kept");
  if (!nameEl || !kindEl || !statsEl || !keptEl) return false;

  nameEl.textContent = receipt.title || tr("project_cd");
  const burnedOn = receiptDateText(receipt.burnedAt);
  kindEl.textContent = burnedOn ? tr("receipt_burned_on", burnedOn) : tr("project_cd");

  statsEl.replaceChildren();
  appendReceiptRow(statsEl, "receipt_words", tr("receipt_words_value", receipt.words));
  if (receipt.drafts > 0) {
    appendReceiptRow(statsEl, "receipt_drafts", tr("receipt_drafts_value", receipt.drafts));
  }
  appendReceiptRow(statsEl, "receipt_started", receiptDateText(receipt.startedAt));
  if (receipt.elapsedDays > 0) {
    appendReceiptRow(statsEl, "receipt_elapsed", tr("receipt_elapsed_value", receipt.elapsedDays));
  }
  if (receipt.openingRewrites > 0) {
    appendReceiptRow(statsEl, "receipt_opening", tr("receipt_opening_value", receipt.openingRewrites));
  }
  if (receipt.drafts > 0) {
    appendReceiptRow(statsEl, "receipt_kept", tr("receipt_kept_value", receipt.keptLines, receipt.totalLines));
  }

  keptEl.replaceChildren();
  keptEl.hidden = !receipt.keptQuote;
  if (receipt.keptQuote) {
    const lede = document.createElement("b");
    lede.textContent = tr("receipt_kept_lede");
    const quote = document.createElement("p");
    quote.className = "receipt-kept-quote";
    quote.textContent = tr("receipt_kept_quote", receipt.keptQuote);
    keptEl.append(lede, quote);
    const writtenOn = receiptDateText(receipt.startedAt);
    if (writtenOn) {
      const when = document.createElement("p");
      when.className = "hint";
      when.textContent = tr("receipt_kept_written_on", writtenOn);
      keptEl.append(when);
    }
  }

  // The restore path fills this window AFTER the window manager has placed it:
  // attachFinishingReceipt reads the revision chain asynchronously, so an empty
  // receipt is positioned and clamped, and only then grows to its real height.
  // On a phone in landscape that left the lower rows below the fold. Re-assert
  // the clamp now that the height is the real one. The burn path renders before
  // the window opens, where the clamp correctly does nothing.
  //
  // Below 860px the stylesheet owns the frame and centres the window with a
  // transform, so an absolute left written here would shift it half its own
  // width off the screen. That is the same boundary applyWindowSessionFrame
  // keeps, and below it the CSS layout already holds the receipt on screen.
  const win = document.querySelector<HTMLElement>('[data-window="finishingReceipt"]');
  if (
    win &&
    !win.classList.contains("is-hidden") &&
    !isNarrowViewport() &&
    typeof clampWindowToViewport === "function"
  ) {
    clampWindowToViewport(win);
  }
  return true;
}

function clearFinishingReceipt(): void {
  const win = document.querySelector<HTMLElement>('[data-window="finishingReceipt"]');
  if (!win) return;
  delete win.dataset.receiptItemId;
  const nameEl = win.querySelector("#finishing-receipt-name");
  const kindEl = win.querySelector("#finishing-receipt-kind");
  if (nameEl) nameEl.textContent = tr("finishing_receipt_empty");
  if (kindEl) kindEl.textContent = tr("finishing_receipt_empty_detail");
  win.querySelector("#finishing-receipt-stats")?.replaceChildren();
  const keptEl = win.querySelector<HTMLElement>("#finishing-receipt-kept");
  if (keptEl) {
    keptEl.replaceChildren();
    keptEl.hidden = true;
  }
}

async function renderFinishingReceiptForItem(item?: ReceiptItem | null): Promise<boolean> {
  if (!item) return false;
  let revisions: ReceiptRevision[] = [];
  const documentId = String(item.sourceDocumentId || "");
  if (documentId && typeof listDocumentRevisions === "function") {
    try {
      revisions = (await listDocumentRevisions(documentId, item.projectId)) || [];
    } catch (error) {
      // Version history could not be read. The receipt then states only what
      // the burned disc itself proves, rather than guessing at the history.
      console.warn("Could not read revisions for the finishing receipt.", error);
      revisions = [];
    }
  }
  const receipt = buildFinishingReceipt(item, revisions);
  if (!receipt || !renderFinishingReceipt(receipt)) return false;
  const win = document.querySelector<HTMLElement>('[data-window="finishingReceipt"]');
  if (win) win.dataset.receiptItemId = String(item.id || "");
  return true;
}

// Session restore reopens last session's windows directly, so the window must
// be able to fill itself in. A restored receipt re-reads the selected disc; if
// there is no disc to describe, it comes back empty rather than leaving last
// session's numbers standing next to nothing.
function attachFinishingReceipt(): void {
  const win = document.querySelector<HTMLElement>('[data-window="finishingReceipt"]');
  if (!win) return;
  const item = typeof getSelectedProjectCdItem === "function" ? getSelectedProjectCdItem() : null;
  if (!item) {
    clearFinishingReceipt();
    return;
  }
  const receiptItem = item as ReceiptItem;
  if (win.dataset.receiptItemId === String(receiptItem.id || "")) return;
  renderFinishingReceiptForItem(receiptItem).catch((error) => {
    console.warn("Could not restore the finishing receipt.", error);
    clearFinishingReceipt();
  });
}

async function openFinishingReceipt(item?: ReceiptItem | null): Promise<boolean> {
  if (!item) return false;
  if (!(await renderFinishingReceiptForItem(item))) return false;
  await window.AISystem6WindowManager.openWindow("finishingReceipt");
  return true;
}

function openFinishingReceiptForSelection(): boolean {
  const item = typeof getSelectedProjectCdItem === "function" ? getSelectedProjectCdItem() : null;
  if (!item) {
    setStatus(tr("select_find_path_first"));
    return false;
  }
  openFinishingReceipt(item as ReceiptItem);
  return true;
}

// Called by the burn itself. A receipt that cannot be assembled stays silent:
// the burn already reported its own result, and an empty ceremony would be a
// claim that something was measured when nothing was.
function showFinishingReceiptForBurn(item?: ReceiptItem | null): Promise<boolean> {
  return openFinishingReceipt(item).catch((error) => {
    console.warn("Could not open the finishing receipt.", error);
    return false;
  });
}

// finishingReceipt's markup lived in index.html, downloaded by every boot for a
// window this module already loads on demand. Built here at module eval,
// before anything below queries its own elements. window.AISystem6WindowManager.openWindow() installs
// the grow box.
function buildFinishingReceiptWindow(): void {
  if (typeof document === "undefined") return;
  if (document.querySelector('[data-window="finishingReceipt"]')) return;
  window.AISystem6ApplicationShell?.createWindow({
    windowName: "finishingReceipt",
    windowClass: "info-window finishing-receipt-window",
    labelledBy: "finishing-receipt-title",
    titleKey: "finishing_receipt",
    title: "Finishing Receipt",
    paneClass: "info-pane",
    paneHtml: `
          <div class="info-header">
            <span class="large-mini-icon sys-icon" data-system-icon="projectDisc" aria-hidden="true"></span>
            <div class="info-main">
              <h3 id="finishing-receipt-name" data-i18n="finishing_receipt_empty">No receipt yet</h3>
              <p class="hint" id="finishing-receipt-kind" data-i18n="finishing_receipt_empty_detail">Burn a Project CD to see words, drafts, and what was kept.</p>
            </div>
          </div>
          <hr />
          <dl class="info-stats" id="finishing-receipt-stats"></dl>
          <div class="receipt-kept" id="finishing-receipt-kept" hidden></div>`,
  });
}

const finishingReceiptWindow = {
  buildFinishingReceipt,
  isReceiptQuotableLine,
  receiptOpeningLine,
  receiptContentLines,
  receiptKeptLines,
  renderFinishingReceipt,
  clearFinishingReceipt,
  renderFinishingReceiptForItem,
  attachFinishingReceipt,
  openFinishingReceipt,
  openFinishingReceiptForSelection,
  showFinishingReceiptForBurn,
} as const;

export function installFinishingReceiptWindow(): void {
  buildFinishingReceiptWindow();
  Object.assign(window, finishingReceiptWindow);
}
