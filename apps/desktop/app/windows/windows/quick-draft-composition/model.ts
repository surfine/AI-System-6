// The Quick Draft composition module's model (stack plan P3). The view moved from
// app/features/quick-draft-tracks.js into
// apps/desktop/app/windows/windows/quick-draft-composition.
// This file is the 兴趣／内容／并排 view's pure half: the traffic standards, the
// source and memory keys and the text helpers. window.ts draws the three
// columns and keeps the mode.

import { escapeHtml } from "../../../core/strings.ts";
export function adjustmentLayerLabelKey(kind = ""): string {
  const labels = {
    clean: "quick_draft_adjustment_clean",
    mingming: "quick_draft_chip_mingming",
    luoluo: "quick_draft_chip_luoluo",
    hkrr: "quick_draft_chip_hkrr",
    density: "quick_draft_adjustment_density",
  };
  return (labels as Record<string, string>)[kind] || "";
}

// FatBits is a zoom level of the grain view, not a fifth display mode: the
// same canvas at a different magnification, the way MacPaint had it.
// Three magnifications of one canvas, the way MacPaint had FatBits and
// Photoshop has a zoom-out: the histogram is the whole draft in one picture,
// grain is the draft at reading size, FatBits is one sentence per cell.

// The cells last drawn, so a commit can splice by offset instead of searching.

// FatBits' sentence cells: one <li> per sentence, the sentence itself a
// contenteditable cell the writer types into. A view made of typing surfaces
// stays string markup (template §4), built here with every value escaped;
// window.ts puts the list into the grain view's drawing, before the legend.
export interface FatBitsCellRow {
  line: number;
  index: number;
  parts: { model: boolean; text: string }[];
  generation: number;
  locked: boolean;
  outside: boolean;
  edge: boolean;
  /** The darkroom writes to the draft: the cell is contenteditable. */
  editable: boolean;
  citedBy: string;
  brush: { title: string; label: string } | null;
  undo: { label: string } | null;
}

export function fatBitsCellsMarkup(rows: FatBitsCellRow[]): string {
  const items = rows.map((row) => {
    const inner = row.parts
      .map(
        (part) =>
          `<span class="${part.model ? "quick-draft-grain-model" : "quick-draft-grain-author"}">${escapeHtml(part.text)}</span>`,
      )
      .join("");
    const badge = row.generation ? `<i class="quick-draft-grain-generation">&times;${row.generation}</i>` : "";
    const brush = row.brush
      ? `<button type="button" class="quick-draft-fatbit-brush" data-fatbit-brush="${row.index}" title="${escapeHtml(row.brush.title)}" aria-label="${escapeHtml(row.brush.label)}">&#9678;</button>`
      : "";
    const undo = row.undo
      ? `<button type="button" class="quick-draft-fatbit-undo" data-fatbit-revert="${row.index}" data-i18n-aria-label="quick_draft_fatbits_revert" aria-label="${escapeHtml(row.undo.label)}">&#8617;</button>`
      : "";
    return [
      `<li class="quick-draft-fatbit${row.locked ? " is-protected" : ""}${row.outside ? " is-outside-canvas" : ""}${row.edge ? " is-canvas-edge" : ""}" data-fatbit-line="${row.line}">`,
      `<span class="quick-draft-fatbit-index">${row.index + 1}</span>`,
      `<span class="quick-draft-fatbit-text"${row.editable ? ' contenteditable="plaintext-only" role="textbox" data-requires-write' : ""} spellcheck="false" data-fatbit-cell="${row.index}">${inner}</span>`,
      `<span class="quick-draft-fatbit-badge">${row.citedBy ? `<i class="quick-draft-fatbit-cite">${escapeHtml(row.citedBy)}</i>` : ""}${brush}${undo}${row.locked ? `<i class="quick-draft-fatbit-lock" aria-hidden="true"></i>` : ""}${badge}</span>`,
      "</li>",
    ].join("");
  });
  return `<ol class="quick-draft-fatbits">${items.join("")}</ol>`;
}
