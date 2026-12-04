// The Quick Draft listen module's model (stack plan P3). The view moved from
// app/features/quick-draft-tracks.js into
// apps/desktop/app/windows/windows/quick-draft-listen.
// This file is the 兴趣／内容／并排 view's pure half: the traffic standards, the
// source and memory keys and the text helpers. window.ts draws the three
// columns and keeps the mode.

import { escapeHtml } from "../../../core/strings.ts";
export const QUICK_DRAFT_LISTEN_RATES = ["0.85", "1", "1.15", "1.3"];

// The partner's one-line note while they listen: an <input> they type into, so
// it is a typing surface (template §4) and stays string markup, every value
// escaped. window.ts puts it at the end of the findings list.
export function quickDraftPartnerNoteRowMarkup({ label, hint, note }: { label: string; hint: string; note: string }) {
  return [
    '<li class="draft-desk-finding-row draft-desk-finding-partner-note">',
    `<span class="draft-desk-finding-type">${escapeHtml(label)}</span>`,
    `<input type="text" maxlength="120" data-quick-draft-partner-note aria-label="${escapeHtml(label)}" placeholder="${escapeHtml(hint)}" value="${escapeHtml(note)}" />`,
    "</li>",
  ].join("");
}
