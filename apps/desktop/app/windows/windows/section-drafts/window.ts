// The Section Drafts window, whole: its views (the section picker's options,
// the section label, the size cell), its picker state, its navigation
// commands and its read-only rule (stack plan P3; method in
// internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// What it does not own, and why it stays classic:
//   - the draft body (#draft-body): a typing surface, never drawn or written by
//     Preact (IME ruling 2026-11-17). Its input listener stays in wireup.js
//     with the other writing surfaces' listeners;
//   - the current draft (selectedDraftIndex, app.js): desk state that the
//     working session, the writing demo, ClioTalk and context retrieval also
//     read and set;
//   - the record layer in writing-flow.js: syncDraftsFromProjectOutline,
//     selectEnsuredDraftRef, draftMatchesSection, the phase rules
//     (manuscriptOwnsDocument, sectionDraftsAreLockedProjection) and the route
//     commands that write a section (draftOutlineSection, the ELI5 and
//     one-sentence passes, createManualSectionDraft), which the editorial
//     contracts run against that file.
//
// This window has no signals of its own: everything it shows is a function of
// the project record and the desk's current draft, repainted by renderPipeline
// as before.

import { h } from "preact";
import { refreshSystemSelectControls, selectedDraftIndex, draftBodyInput, draftCountEl, draftSectionLabelEl, draftSectionSelectEl } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import { getActiveProject, getProjectOutlineDraftBlocks } from "../../../features/project-disk.ts";
import { StatusCell } from "../../islands/status-cell.tsx";
import { drawInto } from "../../slot.ts";
import { draftSectionLabelText, draftSectionOptionData, draftVoiceStatsText } from "./model.ts";
import { DraftSectionOptions } from "./view.tsx";

// --- The section picker -----------------------------------------------------------

// The Section Drafts picker is a .select-wrap the system-select harness drives:
// the native <select> is hidden behind a button, so greying only the select
// leaves a button that still looks live and then silently does nothing. Mark
// both with the shared one-tap reason the shell reads, and keep the native
// disabled state so the harness button paints grey.
export function markDraftSectionSelect(unavailable: boolean): void {
  if (!draftSectionSelectEl) return;
  const reasonKey = "balloon_draft_needs_section";
  const mark = (control: (HTMLElement & { disabled?: boolean }) | null | undefined) => {
    if (!control) return;
    control.disabled = unavailable;
    if (unavailable) control.dataset.balloonHelpDisabled = reasonKey;
    else delete control.dataset.balloonHelpDisabled;
  };
  mark(draftSectionSelectEl);
  mark(draftSectionSelectEl.closest(".select-wrap")?.querySelector<HTMLElement>(":scope > .system-select-button"));
}

// One option per outline section; the picker keeps its value when that
// section still exists, otherwise it falls back to the first.
export function renderDraftSectionSource(outlineSections: readonly string[]): void {
  if (!draftSectionSelectEl) return;
  const picker = draftSectionSelectEl;
  const previous = picker.value;
  drawInto(
    picker,
    "sectionDrafts:options",
    h(DraftSectionOptions, { options: draftSectionOptionData(outlineSections) }),
  );
  markDraftSectionSelect(outlineSections.length === 0);
  picker.value = [...picker.options].some((option) => option.value === previous) ? previous : "0";
}

// Point the picker at the current draft's section.
export function syncDraftSectionSelection(project: ProjectRecord | null, outlineSections: readonly string[]): void {
  if (!draftSectionSelectEl) return;
  const draft = selectedDraftIndex >= 0 ? project?.drafts?.[selectedDraftIndex] : null;
  const sectionTitle = draft?.sourceOutlineSection || draft?.sectionTitle || draft?.title || "";
  const matchedIndex = outlineSections.findIndex(
    (section, index) => window.draftMatchesSection(draft, section, index) || section === sectionTitle,
  );
  if (matchedIndex >= 0) draftSectionSelectEl.value = String(matchedIndex);
}

// --- Status cells --------------------------------------------------------------------

export function updateDraftSectionLabel(project: ProjectRecord | null): void {
  if (!draftSectionLabelEl) return;
  drawInto(
    draftSectionLabelEl,
    "sectionDrafts:label",
    h(StatusCell, { text: draftSectionLabelText(project, selectedDraftIndex) }),
  );
}

export function updateDraftVoiceStats(text: string = draftBodyInput?.value || ""): void {
  if (!draftCountEl) return;
  drawInto(draftCountEl, "sectionDrafts:count", h(StatusCell, { text: draftVoiceStatsText(text, getActiveProject()) }));
}

// --- The read-only rule ------------------------------------------------------------------

// The mirror image of the manuscript's rule: once the manuscript owns the
// document, the drafts are a read-only projection, so there is never a second
// editable copy. The write lease owns the property and combines every reason.
export function applySectionDraftEditability(): void {
  if (!draftBodyInput) return;
  draftBodyInput.classList.toggle("manuscript-readonly", window.sectionDraftsAreLockedProjection());
  window.AISystem6WriteLease?.syncReadOnlySurface?.();
  updateDraftSectionLabel(getActiveProject());
}

// --- Navigation ------------------------------------------------------------------------------

export function canNavigateSectionDraft(direction: number): boolean {
  const count = getProjectOutlineDraftBlocks(getActiveProject()).length;
  const next = Number(draftSectionSelectEl?.value || 0) + direction;
  return Number.isInteger(next) && next >= 0 && next < count;
}

export function selectSectionDraft(index: number): boolean {
  const project = getActiveProject();
  const count = project ? getProjectOutlineDraftBlocks(project).length : 0;
  if (!Number.isInteger(index) || index < 0 || index >= count) return false;
  // Input is already written to the outline on each keystroke. Saving after
  // changing this selector would write the old section into the new one.
  if (draftSectionSelectEl) draftSectionSelectEl.value = String(index);
  const draftRefs = window.syncDraftsFromProjectOutline(project as ProjectRecord);
  window.selectEnsuredDraftRef(draftRefs, index);
  window.AISystem6WritingFlow.renderPipeline();
  if (typeof refreshSystemSelectControls === "function") refreshSystemSelectControls();
  if (typeof updateMenuState === "function") updateMenuState();
  requestAnimationFrame(() => draftBodyInput?.focus());
  return true;
}

export function showAdjacentSectionDraft(direction: number): boolean {
  if (!canNavigateSectionDraft(direction)) return false;
  return selectSectionDraft(Number(draftSectionSelectEl?.value || 0) + direction);
}

export function openSectionDrafts(): void {
  const project = window.ensureTeachTextSurfaceProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  window.AISystem6WritingFlow.savePipelineData();
  const preferredIndex = Number(draftSectionSelectEl?.value || 0);
  const draftRefs = window.syncDraftsFromProjectOutline(project);
  window.selectEnsuredDraftRef(draftRefs, Number.isFinite(preferredIndex) ? preferredIndex : 0);
  window.AISystem6WritingFlow.renderPipeline();
  window.AISystem6WindowManager.openWindow("sectionDrafts");
  requestAnimationFrame(() => draftBodyInput?.focus());
}

// --- The names the classic desk calls ------------------------------------------

const sectionDraftsWindow = {
  markDraftSectionSelect,
  renderDraftSectionSource,
  syncDraftSectionSelection,
  updateDraftSectionLabel,
  updateDraftVoiceStats,
  applySectionDraftEditability,
  canNavigateSectionDraft,
  selectSectionDraft,
  showAdjacentSectionDraft,
  openSectionDrafts,
} as const;

export type SectionDraftsWindowApi = typeof sectionDraftsWindow;

export function installSectionDraftsWindow(): void {
  Object.assign(window, sectionDraftsWindow);
}

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    openSectionDrafts: typeof openSectionDrafts;
  }
}
