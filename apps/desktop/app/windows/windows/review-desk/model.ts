// What the Review Desk shows, worked out from the manuscript: the copy each
// lens uses, which result panel it owns, and the words of its two cells. Pure
// functions, so the window and a contract read the same thing.
//
// The manuscript itself (its sections, the claim/style checks, the record) is
// classic: writing-flow, review-sections and the lazy outline-claim module
// share it with TeachText and the menus. This file only reads that shape.

import { tr } from "../../../core/config.ts";
import { countTextWords } from "../../../features/teachtext-accessories.ts";
import type { ReviewLens } from "./state.ts";

export interface ReviewLensCopyKeys {
  title: string;
  hint: string;
  empty: string;
  balloon: string;
  panelEmpty: string;
}

const LENS_COPY: Record<ReviewLens, ReviewLensCopyKeys> = {
  style: {
    title: "style_sheet",
    hint: "review_lens_hint_style",
    empty: "review_lens_empty_style",
    balloon: "balloon_review_lens_style",
    panelEmpty: "style_sheet_empty",
  },
  facts: {
    title: "claim_check",
    hint: "review_lens_hint_facts",
    empty: "review_lens_empty_facts",
    balloon: "balloon_review_lens_facts",
    panelEmpty: "claim_check_empty",
  },
  hkrr: {
    title: "quick_draft_chip_hkrr",
    hint: "review_lens_hint_hkrr",
    empty: "review_lens_empty_hkrr",
    balloon: "balloon_review_lens_hkrr",
    panelEmpty: "review_lens_empty_hkrr",
  },
  mingming: {
    title: "quick_draft_chip_mingming",
    hint: "review_lens_hint_mingming",
    empty: "review_lens_empty_mingming",
    balloon: "balloon_review_lens_mingming",
    panelEmpty: "review_lens_empty_mingming",
  },
  luoluo: {
    title: "quick_draft_chip_luoluo",
    hint: "review_lens_hint_luoluo",
    empty: "review_lens_empty_luoluo",
    balloon: "balloon_review_lens_luoluo",
    panelEmpty: "review_lens_empty_luoluo",
  },
  guests: {
    title: "guest_reviews",
    hint: "review_lens_hint_guests",
    empty: "guest_reviews_empty",
    balloon: "balloon_review_desk",
    panelEmpty: "guest_reviews_empty",
  },
  comments: {
    title: "review_comments",
    hint: "review_lens_hint_comments",
    empty: "review_comments_empty",
    balloon: "balloon_review_desk",
    panelEmpty: "review_comments_empty",
  },
};

const LENSES: readonly string[] = ["facts", "hkrr", "guests", "comments", "mingming", "luoluo"];

export function normalizeReviewDeskLens(mode: unknown = "style"): ReviewLens {
  const value = String(mode ?? "");
  return LENSES.includes(value) ? (value as ReviewLens) : "style";
}

export function reviewDeskLensCopyKeys(lens: ReviewLens = "style"): ReviewLensCopyKeys {
  return LENS_COPY[normalizeReviewDeskLens(lens)];
}

/** Which of the four result panels the lens shows: style, claim, guest or comments. */
export function reviewDeskResultPanelForLens(lens: ReviewLens = "style"): "style" | "facts" | "guests" | "comments" {
  const normalized = normalizeReviewDeskLens(lens);
  if (normalized === "style") return "style";
  if (normalized === "guests") return "guests";
  if (normalized === "comments") return "comments";
  return "facts";
}

// The Review Desk's own voice estimate, used when the writing route's
// estimator is not loaded. Kept in C′(?:) — same rule as the classic code: CJK
// characters at 240/minute, Latin words at 150/minute, rounded up.
export function estimateBilibiliVoiceoverSeconds(text: string): number {
  const body = String(text || "");
  const cjkCharsPerMinute = 240;
  const latinWordsPerMinute = 150;
  const cjk = body.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length || 0;
  const latin =
    body
      .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " ")
      .match(/[\p{L}\p{N}]+/gu)?.length || 0;
  return Math.ceil((cjk / cjkCharsPerMinute + latin / latinWordsPerMinute) * 60);
}

/** The words of the desk bar's size cell: words and the time they read aloud. */
export function formatReviewVoiceStats(text: string = ""): string {
  const body = String(text || "").trim();
  const words = countTextWords(body);
  const seconds =
    typeof estimateVoiceoverSeconds === "function"
      ? estimateVoiceoverSeconds(body)
      : estimateBilibiliVoiceoverSeconds(body);
  if (!words) return tr("draft_voice_stats_empty");
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  if (minutes <= 0) return tr("draft_voice_stats_seconds", words, seconds);
  if (remainingSeconds === 0) return tr("draft_voice_stats_minutes", words, minutes);
  return tr("draft_voice_stats_minutes_seconds", words, minutes, remainingSeconds);
}

/** Which section a character offset falls in: the last one that starts at or before it. */
export function sectionIndexForOffset(sections: readonly ReviewSectionBlock[], offset: number = 0): number {
  if (!sections.length) return 0;
  const target = Math.max(0, Number(offset) || 0);
  let selected = 0;
  sections.forEach((section, index) => {
    if ((section.offset || 0) <= target) selected = index;
  });
  return selected;
}
