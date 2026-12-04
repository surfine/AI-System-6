// What the Section Drafts window shows, worked out from the project record and
// the desk's current draft: pure functions, so the window and a contract read
// the same words.
//
// The current draft (selectedDraftIndex) is not this window's state: the
// working session, the writing demo, ClioTalk and context retrieval all read
// and set it, so it stays the desk's `let` (app.js) and this window reads it.

import { tr } from "../../../core/config.ts";
import { getProjectOutlineSections } from "../../../features/project-disk.ts";
import { countTextWords } from "../../../features/teachtext-accessories.ts";
import type { DraftSectionOption } from "./view.tsx";
import { defaultOutlineSection } from "../../../../app.ts";

// One option per outline section, valued by index and labelled with its place
// and title.
export function draftSectionOptionData(outlineSections: readonly string[]): DraftSectionOption[] {
  return outlineSections.map((section, index) => ({
    value: String(index),
    label: String(tr("draft_section_option", index + 1, outlineSections.length, section || defaultOutlineSection)),
  }));
}

// The section label says which section is open and who holds the pen, so a
// read-only Section Drafts window never reads as a broken one -- and never
// claims to be "Editing" what it cannot edit.
export function draftSectionLabelText(project: ProjectRecord | null, draftIndex: number): string {
  const draft = draftIndex >= 0 ? project?.drafts?.[draftIndex] : null;
  if (!draft) return String(tr("no_draft_selected"));

  const sections = getProjectOutlineSections(project);
  const title = draft.sourceOutlineSection || draft.sectionTitle || draft.title || tr("manual_draft_title");
  const sectionIndex = sections.findIndex(
    (section, index) => window.draftMatchesSection(draft, section, index) || section === title,
  );
  const readOnly = window.manuscriptOwnsDocument();
  const countKey = readOnly ? "viewing_section_with_count" : "editing_section_with_count";
  const plainKey = readOnly ? "viewing_section" : "editing_section";
  const label = sectionIndex >= 0 ? tr(countKey, title, sectionIndex + 1, sections.length) : tr(plainKey, title);
  return String(readOnly ? `${label} · ${tr("section_draft_readonly_manuscript")}` : label);
}

// The draft's size: words for an article; words plus a voice-over estimate for
// a spoken script, because that is what a script is measured by.
export function draftVoiceStatsText(text: string, project: ProjectRecord | null): string {
  const words = countTextWords(text || "");
  if (window.resolveWritingTaskGenre(project, { questions: project?.questionSheet || "" }) !== "spoken-script") {
    return String(tr("draft_word_stats", words));
  }
  const seconds = estimateVoiceoverSeconds(text || "");
  if (!words) return String(tr("draft_voice_stats_empty"));
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  if (minutes <= 0) return String(tr("draft_voice_stats_seconds", words, seconds));
  if (remainingSeconds === 0) return String(tr("draft_voice_stats_minutes", words, minutes));
  return String(tr("draft_voice_stats_minutes_seconds", words, minutes, remainingSeconds));
}
