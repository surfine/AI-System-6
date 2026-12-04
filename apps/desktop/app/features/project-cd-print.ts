// @ts-check
import { claimResultsEl, conversation, currentLanguage, pageSetupSettings, teachTextBodyInput, teachTextNameInput } from "../../app.ts";
import { parseMarkdownDocument } from "../core/markdown.ts";
import { activeAppId } from "../core/multi-finder.ts";
import { escapeHtml } from "../core/strings.ts";
import { formatChatFileMarkdown, getSelectedProjectCdItem } from "./export-import.ts";
import { setStatus } from "../core/persistence-status.ts";
import { currentClioTalkMarkdownFile } from "./documents-chat.ts";
import { tr } from "../core/config.ts";
import { getTeachTextDocumentName, getTeachTextMarkdown } from "../windows/windows/teachtext/window.ts";

(() => {
  type CdPrintWindow = Window & {
    projectCdPaperMetrics?: typeof projectCdPaperMetrics,
    buildProjectCdPrintHtml?: typeof buildProjectCdPrintHtml,
    printSelectedProjectCdPdf?: typeof printSelectedProjectCdPdf,
  };
  type WordExportApi={
reviewFindingsFromRows: (rows: string[][],options: { author: string; }) => Array<{ anchor: string; note: string; author: string; }>;
planWordComments: (tokens: unknown[],findings: Array<{ anchor: string; note: string; author: string; }>,options: { commentAuthor: string; }) => { requested: number; placed: number; skipped: Array<{ reason: string; anchor?: unknown; detail?: unknown; }>; };
exportDocumentAsWord: (options: {
tokens: unknown[];
pageSetup: ReturnType<typeof projectCdPaperMetrics>;
title: string;
fileName: string;
language: string;
savedAt: string;
commentAuthor: string;
findings: Array<{ anchor: string; note: string; author: string; }>;
}) => Promise<{
problems: Array<{ code: string; detail?: unknown; }>;
comments: { requested: number; placed: number; skipped: Array<{ reason: string; anchor?: unknown; detail?: unknown; }>; };
saved: boolean;
}>;
};
  // Names other files still read as bare globals (see types/seam-exports.d.ts).
  (window as CdPrintWindow).projectCdPaperMetrics = projectCdPaperMetrics;
  (window as CdPrintWindow).buildProjectCdPrintHtml = buildProjectCdPrintHtml;
  (window as CdPrintWindow).printSelectedProjectCdPdf = printSelectedProjectCdPdf;
// Lazy feature module: project-cd-print.

// finishingReceipt's markup lived in index.html, downloaded by every boot for a
// window this module already loads on demand. Built here at module eval,
// before anything below queries its own elements. window.AISystem6WindowManager.openWindow() installs
// the grow box.
// The Finishing Receipt window is TypeScript:
// apps/desktop/app/windows/windows/finishing-receipt/window.ts, in the lazy
// islands bundle. This module is lazy too, so the window installs here, when
// the module loads (template §2); its loader brings the islands bundle and the
// application shell in first.
if (window.AISystem6DeskBootWindows?.installFinishingReceiptWindow) {
  window.AISystem6DeskBootWindows.installFinishingReceiptWindow();
}
// Loaded during boot as a classic script; shares the AI System 6 global scope.

// The Page Setup window (the three choosers, their restore and their save) is
// TypeScript: apps/desktop/app/windows/windows/page-setup/window.ts, in the
// lazy islands bundle. This module is lazy too, so the window installs here,
// when the module loads (template §2). pageSetupSettings itself stays in app.js
// for the print pipeline and word-export.js, and persistence-status.js saves it.
if (window.AISystem6DeskBootWindows?.installPageSetupWindow) {
  window.AISystem6DeskBootWindows.installPageSetupWindow();
}



function pageSetupPaperCss() {
  return pageSetupSettings.paper === "letter" ? "Letter" : "A4";
}

function projectCdPrintDensityClass() {
  return pageSetupSettings.density === "compact" ? "compact" : "manuscript";
}

// --- One Page Setup, two kinds of paper -------------------------------------
//
// The printed page and the Word page must agree, and the only way to make two
// generators agree is to stop them choosing. Every measurement of the page --
// the sheet, the margin, the body size, the leading, the heading scale and
// the face -- is decided once, here, from the writer's Page Setup. The print
// stylesheet below reads this object; word-export.js reads the same object
// and converts it to twips. Neither one keeps a number of its own, so there
// is no second table to fall out of step.
const projectCdPaperSizes = Object.freeze({
  a4: Object.freeze({ css: "A4", widthMm: 210, heightMm: 297 }),
  letter: Object.freeze({ css: "Letter", widthMm: 215.9, heightMm: 279.4 }),
});

const projectCdDensityMetrics = Object.freeze({
  manuscript: Object.freeze({ marginMm: 20, fontPt: 11.5, lineHeight: 1.58, cellPadding: "0.35em 0.5em" }),
  compact: Object.freeze({ marginMm: 14, fontPt: 10.5, lineHeight: 1.42, cellPadding: "0.22em 0.35em" }),
});

// A heading is a multiple of the body size, so one setting moves the whole
// page together. Word gets the same three multipliers.
const projectCdHeadingScale = Object.freeze({ 1: 1.75, 2: 1.25, 3: 1.1 });

function projectCdPaperMetrics() {
  const paper = projectCdPaperSizes[pageSetupSettings.paper === "letter" ? "letter" : "a4"];
  const densityClass = projectCdPrintDensityClass();
  const density = projectCdDensityMetrics[densityClass];
  const zh = currentLanguage === "zh";
  return {
    paperCss: paper.css,
    widthMm: paper.widthMm,
    heightMm: paper.heightMm,
    orientation: pageSetupSettings.orientation === "landscape" ? "landscape" : "portrait",
    densityClass,
    marginMm: density.marginMm,
    fontPt: density.fontPt,
    lineHeight: density.lineHeight,
    cellPadding: density.cellPadding,
    headingScale: projectCdHeadingScale,
    // The two faces the printed page has always used. Word takes the family
    // name alone, because a .docx names one face and cannot carry a stack.
    fontFamilyCss: zh ? '"Songti SC", "SimSun", "STSong", serif' : 'Georgia, "Times New Roman", serif',
    wordFontName: zh ? "Songti SC" : "Georgia",
    language: zh ? "zh-Hans" : "en",
  };
}

/**
 * The pages of one document.
 *
 * `documentModel` lets a caller hand in a parse it already has. The Word
 * export does that: the pages the writer looks at and the .docx the button
 * writes must come from the same token stream, and the only way to be sure of
 * that is to parse once and pass the result.
 */
function buildProjectCdPrintHtml(item: { title?: string; body?: unknown; }, { wordExport = false, documentModel = null }: { wordExport?: boolean; documentModel?: ParsedMarkdownDocument|null; } = {}): string {
  documentModel = documentModel || parseMarkdownDocument(item.body || "");
  const title = item.title?.replace(/\.md$/i, "") || tr("project_cd");
  const metrics = projectCdPaperMetrics();
  const orientation = metrics.orientation;
  const densityClass = metrics.densityClass;
  const paperWidth = orientation === "landscape" ? "1040px" : "760px";
  return `<!doctype html>
<html lang="${metrics.language}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: ${metrics.paperCss} ${orientation}; margin: ${metrics.marginMm}mm; }
    :root {
      color: #111;
      background: #fff;
      font-family: ${metrics.fontFamilyCss};
      font-size: ${metrics.fontPt}pt;
      line-height: ${metrics.lineHeight};
    }
    body { margin: 0; background: #fff; color: #111; }
    main { max-width: 100%; }
    h1 { margin: 0 0 1.2em; text-align: center; font-size: ${metrics.headingScale[1]}em; line-height: 1.2; }
    h2 { margin: 1.7em 0 0.65em; font-size: ${metrics.headingScale[2]}em; border-bottom: 1px solid #111; padding-bottom: 0.18em; }
    h3 { margin: 1.25em 0 0.5em; font-size: ${metrics.headingScale[3]}em; }
    p { margin: 0.72em 0; }
    ul, ol { margin: 0.72em 0 0.72em 1.4em; padding: 0; }
    li { margin: 0.28em 0; }
    blockquote { margin: 1em 0; padding: 0.2em 0 0.2em 1em; border-left: 3px solid #555; }
    code { font-family: Menlo, Monaco, Consolas, monospace; font-size: 0.92em; }
    pre { white-space: pre-wrap; border: 1px solid #999; padding: 0.8em; break-inside: avoid; }
    table { width: 100%; border-collapse: collapse; margin: 1em 0; break-inside: auto; font-size: 0.92em; }
    th, td { border: 1px solid #999; padding: ${metrics.cellPadding}; vertical-align: top; }
    th { background: #eee; font-weight: bold; }
    img { max-width: 100%; height: auto; break-inside: avoid; }
    hr { border: 0; border-top: 1px solid #777; margin: 1.4em 0; }
    a { color: inherit; text-decoration: underline; }
    @media screen {
      body { padding: 24px; background: #d8d8d8; }
      main { max-width: ${paperWidth}; margin: 0 auto; padding: 48px; background: #fff; box-shadow: 0 2px 18px rgba(0,0,0,0.24); }
    }
    .word-export-foot { display: none; }
    @media screen {
      .word-export-foot { display: block; max-width: ${paperWidth}; margin: 0 auto; padding: 14px 48px 0; font: 12px -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif; text-align: right; }
      .word-export-refusal { margin: 0 0 8px; text-align: left; color: #111; white-space: pre-line; }
      .word-export-save { font: inherit; padding: 4px 14px; }
    }
  </style>
</head>
<body>
  <main class="${densityClass}">
    ${documentModel.html}
  </main>
${wordExport ? `  <div class="word-export-foot">
    <p class="word-export-refusal" data-word-export-refusal hidden></p>
    <button class="word-export-save" type="button" data-word-export-save>${escapeHtml(tr("save_as_word"))}</button>
  </div>
` : ""}</body>
</html>`;
}

function printSelectedProjectCdPdf() {
  const item = getSelectedProjectCdItem();
  if (!item) return false;

  const printWindow = window.open("", "_blank", "width=960,height=720");
  if (!printWindow) {
    setStatus(tr("project_cd_pdf_blocked"));
    return false;
  }

  printWindow.document.open();
  printWindow.document.write(buildProjectCdPrintHtml(item));
  printWindow.document.close();
  setStatus(tr("project_cd_pdf_printing", item.title));
  setTimeout(() => {
    try {
      printWindow.focus();
      printWindow.print();
    } catch {
      setStatus(tr("project_cd_pdf_blocked"));
    }
  }, 120);
  return true;
}

function printCurrentTeachTextDocument() {
  const body = String(teachTextBodyInput?.value || "");
  if (!body.trim()) return;
  const title = getTeachTextDocumentName({
    fallback: teachTextNameInput?.value?.trim() || tr("untitled"),
  });
  const printWindow = window.open("", "_blank", "width=960,height=720");
  if (!printWindow) {
    setStatus(tr("project_cd_pdf_blocked"));
    return;
  }
  printWindow.document.open();
  printWindow.document.write(buildProjectCdPrintHtml({ title, body }));
  printWindow.document.close();
  setStatus(tr("project_cd_pdf_printing", title));
  setTimeout(() => {
    try {
      printWindow.focus();
      printWindow.print();
    } catch {
      setStatus(tr("project_cd_pdf_blocked"));
    }
  }, 120);
}

// --- Word Document -----------------------------------------------------------
//
// A document is not finished until somebody has looked at it as pages. So
// "Word Document…" does not write a file. It opens the same preview the
// printed page opens -- grey ground, white paper, the writer's own Page Setup
// -- and puts one more way off that paper at its foot.
//
// The button writes the file. The preview is what the writer approves first.

const wordExportProblemKeys = Object.freeze({
  empty_body: "word_export_problem_empty_body",
  empty_heading: "word_export_problem_empty_heading",
  heading_skipped: "word_export_problem_heading_skipped",
  ragged_table: "word_export_problem_ragged_table",
  image_without_alt: "word_export_problem_image_without_alt",
});

const wordExportCommentSkipKeys = Object.freeze({
  anchor_not_found: "word_export_comment_skip_anchor_not_found",
  anchor_ambiguous: "word_export_comment_skip_anchor_ambiguous",
  anchor_empty: "word_export_comment_skip_anchor_empty",
  note_empty: "word_export_comment_skip_note_empty",
  anchor_unplaceable: "word_export_comment_skip_anchor_unplaceable",
});

// The detail is a fact read from the document: the two heading levels, the
// row and its cell counts, the address of the picture. It is not translated,
// because it is the writer's own material.
function wordExportProblemLine(problem: { code: string; detail?: unknown; }): string {
  const label = tr(String((wordExportProblemKeys as Record<string, string>)[problem.code] || "word_export_problem_empty_body"));
  return problem.detail ? `${label} — ${problem.detail}` : label;
}

/**
 * The Review Desk's findings, read from the report it is showing.
 *
 * The report is the only place the findings exist -- it is model output the
 * writer has not saved anywhere yet -- so it is read where it is, and nothing
 * is stored on the way past. A report for another manuscript costs nothing
 * either: an anchor that is not in this document is refused, not moved.
 *
 */
function wordExportReviewFindings(): Array<{ anchor: string; note: string; author: string; }> {
  const host = typeof claimResultsEl !== "undefined" ? claimResultsEl : null;
  if (!host || host.classList.contains("is-hidden")) return [];
  const author = tr("review_desk");
  const findings: Array<{ anchor: string; note: string; author: string; }> = [];

  // The review reports are tables whose first column is the sentence the
  // finding is about.
  host.querySelectorAll("table").forEach((table) => {
    const rows = [...table.querySelectorAll("tr")].map((row) =>
      [...row.querySelectorAll("th, td")].map((cell) => cell.textContent || "")
    );
    findings.push(...(window.AISystem6WordExport as WordExportApi).reviewFindingsFromRows(rows, { author }));
  });

  // An online claim check answers in cards instead: the claim in bold, the
  // verdict and the answer under it.
  host.querySelectorAll(".context-item").forEach((card) => {
    const anchor = String(card.querySelector("strong")?.textContent || "").trim();
    const note = [...card.querySelectorAll("p")].map((line) => String(line.textContent || "").trim()).filter(Boolean).join("\n");
    if (anchor && note) findings.push({ anchor, note, author });
  });

  return findings;
}

/**
 * Say what became of the review notes. Counts and reasons only: how many
 * became comments, and the words of every note that could not be anchored.
 *
 */
function wordExportCommentLines(report: { requested: number; placed: number; skipped: Array<{ reason: string; anchor?: unknown; detail?: unknown; }>; }): string {
  if (!report || !report.requested) return "";
  const lines = [tr("word_export_comments_planned", report.placed, report.requested)];
  if (report.skipped.length) {
    lines.push(tr("word_export_comments_unanchored", report.skipped.length));
    for (const skipped of report.skipped) {
      const reason = tr(String((wordExportCommentSkipKeys as Record<string, string>)[skipped.reason] || "word_export_comment_skip_anchor_not_found"));
      const quoted = skipped.anchor ? `“${skipped.anchor}” — ` : "";
      lines.push(`${quoted}${reason}${skipped.detail ? ` (${skipped.detail})` : ""}`);
    }
  }
  return lines.join("\n");
}

/**
 * Attach the Save button of one preview window.
 *
 * The listener is added from this side, not written into the preview as a
 * script, so the export keeps running in the application that owns the
 * document. The preview window only shows pages, and says what the export
 * refused: a structural problem, or a review note that could not be anchored.
 */
function wireWordExportPreview(previewWindow: Window, { documentModel, metrics, title, findings }: {
documentModel: ParsedMarkdownDocument;
metrics: ReturnType<typeof projectCdPaperMetrics>;
title: string;
findings: Array<{ anchor: string; note: string; author: string; }>;
}) {
  const saveButton = (previewWindow.document.querySelector("[data-word-export-save]") as HTMLButtonElement | null);
  const noticeEl = (previewWindow.document.querySelector("[data-word-export-refusal]") as HTMLElement | null);
  if (!saveButton) return;

  // What the review notes will do, said before the writer chooses Save. The
  // same resolver runs again inside the export, so the line below is a plan,
  // and the line after the save is what the file actually carries.
  const showNotice = (text: string) => {
    if (!noticeEl) return;
    noticeEl.textContent = text;
    noticeEl.hidden = !text;
  };
  showNotice(wordExportCommentLines(
    (window.AISystem6WordExport as WordExportApi).planWordComments(documentModel.tokens, findings, { commentAuthor: tr("review_desk") })
  ));

  saveButton.addEventListener("click", async () => {
    saveButton.disabled = true;
    try {
      const result = await (window.AISystem6WordExport as WordExportApi).exportDocumentAsWord({
        tokens: documentModel.tokens,
        pageSetup: metrics,
        title,
        fileName: title,
        language: metrics.language,
        savedAt: new Date().toISOString(),
        commentAuthor: tr("review_desk"),
        findings,
      });

      if (result.problems.length) {
        // The refusal is shown on the paper the writer is looking at. A status
        // message would land in the application window behind this one.
        showNotice([tr("word_export_refused"), ...result.problems.map(wordExportProblemLine)].join("\n"));
        setStatus(tr("word_export_refused"));
        return;
      }

      showNotice(wordExportCommentLines(result.comments));
      // saveArtifact() confirming the download is the only reason to say the
      // file was written.
      setStatus(result.saved ? tr("word_export_saved", title) : tr("word_export_failed"));
    } catch {
      setStatus(tr("word_export_failed"));
    } finally {
      saveButton.disabled = false;
    }
  });
}

/**
 * Show one document as pages, with Save as Word at the foot.
 *
 * true when the preview opened
 */
async function openWordExportPreview(source: { title?: string; body?: string; }): Promise<boolean> {
  const body = String(source?.body || "");
  const title = String(source?.title || "").replace(/\.md$/i, "") || tr("untitled");
  if (!body.trim()) {
    setStatus(tr("no_document_export"));
    return false;
  }

  await window.AISystem6LazyLoader.ensureWordExportModule();
  // Parse once. The pages below and the .docx the button writes are two views
  // of this one token stream, and the same Page Setup measures both.
  const documentModel = parseMarkdownDocument(body);
  const metrics = projectCdPaperMetrics();

  const previewWindow = window.open("", "_blank", "width=960,height=760");
  if (!previewWindow) {
    setStatus(tr("project_cd_pdf_blocked"));
    return false;
  }
  previewWindow.document.open();
  previewWindow.document.write(buildProjectCdPrintHtml({ title, body }, { wordExport: true, documentModel }));
  previewWindow.document.close();
  wireWordExportPreview(previewWindow, { documentModel, metrics, title, findings: wordExportReviewFindings() });
  setStatus(tr("word_export_preview_opened", title));
  return true;
}

/**
 * The document the writer is in. ClioTalk hands over the conversation;
 * every other writing surface hands over the TeachText manuscript, which is
 * the same choice "Download Markdown" makes on the menu above.
 */
function wordExportSourceDocument() {
  if (typeof activeAppId !== "undefined" && activeAppId === "clioTalk") {
    if (!conversation.length) return null;
    const file = currentClioTalkMarkdownFile();
    return { title: file.name, body: formatChatFileMarkdown(file) };
  }
  const { markdown, name } = getTeachTextMarkdown({ originalImages: true });
  return { title: name, body: markdown };
}

async function exportActiveDocumentAsWord() {
  const source = wordExportSourceDocument();
  if (!source || !String(source.body || "").trim()) {
    setStatus(tr("no_document_export"));
    return false;
  }
  return openWordExportPreview(source);
}

async function exportSelectedProjectCdItemAsWord() {
  const item = getSelectedProjectCdItem();
  if (!item) {
    setStatus(tr("no_document_export"));
    return false;
  }
  return openWordExportPreview(item);
}

// The Finishing Receipt half (the receipt's arithmetic, window, restore path
// and entry points) is TypeScript now:
// apps/desktop/app/windows/windows/finishing-receipt/window.ts, in the same
// lazy islands bundle. This module keeps Project CD printing and Word export.

// Project CD print's coordination surface (P4 pre-B/B6). The module is lazy and
// config keeps a proxy over its installed stubs until it loads.
window.AISystem6CdPrint = Object.freeze({
  printCurrentTeachTextDocument,
  exportActiveDocumentAsWord,
  exportSelectedProjectCdItemAsWord,
});
})();
