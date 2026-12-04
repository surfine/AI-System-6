// What the Question Sheet window shows, worked out from the sheet's Markdown:
// pure functions, so the window and a contract read the same words.
//
// The sheet's grammar (its eleven sections, headings, the card deck's reading
// and writing of them, the first gap) is core/question-sheet.js: the prompt
// layer, Outline Claim, DocMap and translation read it too, so it stays
// classic and this file calls it.

import { tr } from "../../../core/config.ts";
import { normalizeMarkdownText, stripMarkdownInlineSyntax } from "../../../core/markdown.ts";
import {
  questionSheetFirstGap,
  questionSheetHeadingKeyMap,
  questionSheetMarkdownFromCards,
} from "../../../core/question-sheet.ts";
import { escapeHtml } from "../../../core/strings.ts";
export interface QuestionSheetCard {
  key: string;
  label: string;
  body: string;
}

export function countQuestionSheetQuestions(markdown: string): number {
  return normalizeMarkdownText(markdown)
    .split("\n")
    .map((line) => stripMarkdownInlineSyntax(line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").trim()))
    .filter((line) => /[?？]\s*$/.test(line)).length;
}

// What the Question Sheet's own cell says: the count it has always shown, and
// the one load-bearing thing this sheet has not said yet. One gap at a time --
// five listed at once is a form with marks on it again, and a score invites
// filling boxes to raise it.
export function questionSheetCellText(markdown: string): string {
  const questions = countQuestionSheetQuestions(markdown);
  const count =
    !questions && String(markdown || "").trim() ? tr("question_sheet_notes") : tr("questions_count", questions);
  const gap = typeof questionSheetFirstGap === "function" ? questionSheetFirstGap(markdown) : "";
  return gap ? `${count} · ${tr(`question_sheet_gap_${gap}`)}` : count;
}

export function questionSheetCardHeading(card: QuestionSheetCard): string {
  return card.key === "unnamed" ? "" : card.label;
}

export function questionSheetCardHint(card: QuestionSheetCard): string {
  return card.key === "unnamed" ? tr("question_sheet_card_unnamed_hint") : "";
}

// One card, as the string markup the deck has always been (see view.tsx for
// why the deck is not a Preact view). Every value is escaped.
export function questionSheetCardMarkup(card: QuestionSheetCard): string {
  const heading = escapeHtml(questionSheetCardHeading(card));
  const hint = escapeHtml(questionSheetCardHint(card));
  const label =
    card.key === "unnamed"
      ? `<span class="qs-card-label qs-card-label-unnamed" aria-hidden="true"></span>`
      : `<span class="qs-card-label">${heading}</span>`;
  return (
    `<div class="qs-card${card.key === "unnamed" ? " qs-card-unnamed" : ""}" data-qs-card="${escapeHtml(card.key)}">` +
    label +
    `<textarea class="qs-card-body" data-qs-card-body="${escapeHtml(card.key)}"${hint ? ` placeholder="${hint}"` : ""} aria-label="${heading || tr("question_sheet_card_unnamed")}">${escapeHtml(card.body)}</textarea>` +
    `</div>`
  );
}

interface KeptBlock {
  heading: string;
  lines: string[];
}

// Lines the twelve cards do not own. A level-1 title is the pack title, and a
// heading the sheet does not recognize — once a known section has begun — is
// the writer's own section. Neither is a card. Rebuilding the deck without
// them deleted that writing on the first card edit. This stays beside the
// card commit, in the lazy writing route, so the boot bundle does not carry it.
export function questionSheetKeptOutsideCards(markdown: string): {
  titles: string[];
  retained: Array<{ heading: string; body: string }>;
} {
  const headings = questionSheetHeadingKeyMap();
  const titles: string[] = [];
  const retained: KeptBlock[] = [];
  let seenKnown = false;
  let block: KeptBlock | null = null;

  for (const line of normalizeMarkdownText(markdown).split("\n")) {
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*$/);
    if (!heading) {
      if (block) block.lines.push(line);
      continue;
    }
    const known = headings.get(String(heading[2]).replace(/\s+/g, "").toLowerCase()) || "";
    if (!seenKnown && String(heading[1]).length === 1) {
      titles.push(line.trim());
      block = null;
      continue;
    }
    if (known) {
      seenKnown = true;
      block = null;
      continue;
    }
    if (!seenKnown) {
      block = null;
      continue;
    }
    block = { heading: line.trim(), lines: [] };
    retained.push(block);
  }

  return {
    titles,
    retained: retained.map((item) => ({
      heading: item.heading,
      body: item.lines.join("\n").trim(),
    })),
  };
}

export function questionSheetMarkdownKeepingAuthorText(
  cards: ReadonlyArray<{ key: string; body: string }>,
  sourceMarkdown: string,
): string {
  const rebuilt = questionSheetMarkdownFromCards(cards);
  const kept = questionSheetKeptOutsideCards(sourceMarkdown);
  if (!kept.titles.length && !kept.retained.length) return rebuilt;
  const lines: string[] = [];
  if (kept.titles.length) lines.push(...kept.titles, "");
  if (rebuilt) lines.push(rebuilt, "");
  for (const item of kept.retained) {
    lines.push(item.heading, "");
    if (item.body) lines.push(item.body, "");
  }
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
