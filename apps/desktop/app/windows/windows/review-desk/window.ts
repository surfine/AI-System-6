// The Review Desk window, whole: the lens and its chrome, the empty-next
// state, the review body's own sync with the manuscript, the section picker,
// the splitter, the preview, and the commands that run a lens or open the
// manuscript beside it (stack plan P3; method in
// internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// Review Desk is a boot window: its classic code lived in core/actions.js,
// which is in appModulePaths, so this file is built into its own eager bundle
// (src/review-desk.ts -> app/windows/review-desk.js) that the boot bundle
// runs right after app/core/actions.js and installs these names at that point.
// Nothing here reads anything at module load; the read-only rule registration
// is the one boot-time side effect, as it was in actions.js.
//
// What it does not own, and why it stays classic:
//   - the review body (#review-desk-body): the writer's typing surface in this
//     window, never rendered, re-keyed or written by Preact (IME ruling
//     2026-11-17). This file sets its value, selection and scroll exactly as
//     the classic code did;
//   - the result panels' content (#style-sheet-results, #claim-results): the
//     shared Markdown renderer's output (markdownToSystemHtml), written the way
//     TeachText's preview is written, not rebuilt as components;
//   - the section model and the check engines: getTeachTextSectionBlocks,
//     the style/claim/HKRR/Reader's Eye passes and their prompts. TeachText's
//     own commands and the menus run the same checks, so they stay classic and
//     this window calls them;
//   - the section indices (selectedStyleSectionIndex in translation.js,
//     selectedClaimSectionIndex in review-sections.js) and the dirty/scroll
//     flags in app.js: other modules read and write them, so this window reads
//     and writes them by bare name (../../classic-desk.d.ts types them);
//   - the comments lens' panel (features/review-comments.js) and Guest Reviews
//     (features/guest-tools.js): each loads lazily and draws its own panel when
//     asked; this window decides which lens is showing and hands over;
//   - Project CD export (reviewDeskReportMarkdown, exportReviewDeskReport in
//     actions.js): it is a command that burns a file into another application,
//     like the route commands the Outline left in writing-flow.js.

import { effect } from "@preact/signals";
import { h } from "preact";
import { activeProjectId, chatFiles, currentLanguage, assignReviewDeskDirty, assignReviewDeskScrollSyncing, claimResultsEl, claimSectionMetaEl, claimSectionNextButton, claimSectionPreviousButton, claimSectionSelectEl, reviewDeskBodyInput, reviewDeskDirty, reviewDeskEmptyNoteEl, reviewDeskPreviewEl, reviewDeskScrollSyncing, reviewDeskSplitterEl, reviewSectionSelectEl, reviewStatusTitleEl, styleSectionMetaEl, styleSectionNextButton, styleSectionPreviousButton, styleSectionSelectEl, styleSheetCountEl, styleSheetResultsEl, teachTextBodyInput, teachTextNameInput, teachTextPreviewEl } from "../../../../app.ts";
import { exportReviewDeskReport } from "../../../core/actions.ts";
import { ensureLazyModuleForUserAction, ensureMingmingHandoffReviewModule, tr } from "../../../core/config.ts";
import { enterPreviewAtCaret, leavePreviewToCaret, markdownToSystemHtml } from "../../../core/markdown.ts";
import { clearStatus, setStatus } from "../../../core/persistence-status.ts";
import { getClaimCheckSectionBlocks, getTeachTextSectionBlocks, stripRebuildMarkdownFence, assignSelectedClaimSectionIndex, selectedClaimSectionIndex } from "../../../core/review-sections.ts";
import { escapeHtml } from "../../../core/strings.ts";
import { getDesktopAvoidanceInsets, updateMenuState } from "../../../core/window-manager.ts";
import { ensureTeachTextReviewState, teachTextReviewLabel } from "../../../features/documents-chat.ts";
import { isInActiveProject } from "../../../features/project-disk.ts";
import { updateTeachTextTranslateButton, assignSelectedStyleSectionIndex, selectedStyleSectionIndex } from "../../../features/translation.ts";
import { drawInto } from "../../slot.ts";
import {
  estimateBilibiliVoiceoverSeconds,
  formatReviewVoiceStats,
  normalizeReviewDeskLens,
  reviewDeskLensCopyKeys,
  reviewDeskResultPanelForLens,
  sectionIndexForOffset,
} from "./model.ts";
import { type ReviewLens, reviewCommentsSplitSet, reviewDeskBodyLocked, reviewDeskLens } from "./state.ts";
import { ReviewSectionOptions, ReviewTextCell } from "./view.tsx";
import { getTeachTextDocumentName, isTeachTextManuscriptRole, markTeachTextModified, resolveTeachTextImageMarkdown, scheduleTeachTextTabSave, showTeachTextEditor, showTeachTextPreview, updateTeachTextBilingualExportButton, updateTeachTextBoundaries, updateTeachTextDeskState } from "../teachtext/window.ts";

function drawCell(el: Element | null, cell: string, text: string): void {
  if (!el) return;
  drawInto(el, `reviewDesk:${cell}`, h(ReviewTextCell, { text }));
}

// --- The lens ------------------------------------------------------------------

export function getReviewDeskLens(): ReviewLens {
  return normalizeReviewDeskLens(reviewDeskLens.value);
}

// One note for the panel that has nothing to show yet. It is the same markup
// the project-disk-empty island drew for this window; the panel's content is
// otherwise the Markdown renderer's, so it is written, not component-drawn.
function drawPanelEmpty(panel: HTMLElement | null, message: string): void {
  if (!panel) return;
  // Built as elements: the note's class and the message are data, not markup.
  const note = document.createElement("div");
  note.className = "empty-folder-note empty-next-note project-disk-empty-next";
  note.dataset.emptyNext = "1";
  const text = document.createElement("p");
  text.textContent = message;
  note.append(text);
  panel.replaceChildren(note);
}

/** A lens panel that is still the one static note in index.html says the new lens' words. */
function syncReviewDeskLensEmptyPanel(panel: HTMLElement | null, emptyKey: string): void {
  if (!panel) return;
  const note = panel.querySelector<HTMLElement>(":scope > .empty-folder-note");
  if (!note || panel.children.length !== 1) return;
  note.dataset.i18n = emptyKey;
  drawCell(note, "panelEmpty", String(tr(emptyKey)));
}

export function syncReviewDeskLensCopy(lens: ReviewLens = getReviewDeskLens()): void {
  const normalized = normalizeReviewDeskLens(lens);
  const keys = reviewDeskLensCopyKeys(normalized);
  const win = window.AISystem6WindowManager.getWindow("reviewDesk");
  win?.setAttribute("data-review-lens", normalized);

  const select = document.querySelector<HTMLSelectElement>("#review-lens");
  if (select) {
    // Guest Reviews and Comments stay Commands destinations; the closed-set
    // select only carries the writer-facing lenses, so leave its value alone.
    if (normalized !== "guests" && normalized !== "comments" && select.value !== normalized) select.value = normalized;
    select.dataset.balloonHelp = keys.balloon;
  }

  const title = document.querySelector<HTMLElement>("#review-result-title");
  if (title) {
    title.dataset.i18n = keys.title;
    drawCell(title, "resultTitle", String(tr(keys.title)));
  }

  const hint = document.querySelector<HTMLElement>("#review-lens-hint");
  if (hint) {
    hint.dataset.i18n = keys.hint;
    drawCell(hint, "lensHint", String(tr(keys.hint)));
  }

  const emptyFollow = document.querySelector<HTMLElement>("#review-lens-empty-follow");
  if (emptyFollow) {
    emptyFollow.dataset.i18n = keys.empty;
    drawCell(emptyFollow, "emptyFollow", String(tr(keys.empty)));
  }

  if (normalized === "style") {
    syncReviewDeskLensEmptyPanel(styleSheetResultsEl, keys.panelEmpty);
  } else if (normalized === "guests") {
    syncReviewDeskLensEmptyPanel(document.querySelector<HTMLElement>("#guest-review-results"), keys.panelEmpty);
  } else if (normalized === "comments") {
    // The comments panel draws its own empty state (features/review-comments.js).
  } else {
    syncReviewDeskLensEmptyPanel(claimResultsEl, keys.panelEmpty);
  }
}

export function setReviewDeskMode(mode: unknown = "style"): void {
  const normalized = normalizeReviewDeskLens(mode);
  reviewDeskLens.value = normalized;
  const resultMode = reviewDeskResultPanelForLens(normalized);
  document.querySelectorAll<HTMLElement>("[data-review-result]").forEach((panel) => {
    panel.classList.toggle("is-hidden", panel.dataset.reviewResult !== resultMode);
  });
  syncReviewDeskLensCopy(normalized);
}

/** Puts a lens panel back into an honest, readable state before a check streams into it. */
export function clearReviewFeedbackSlot(mode: string = getReviewDeskLens(), message: string = ""): void {
  const lens = normalizeReviewDeskLens(mode);
  const resultMode = reviewDeskResultPanelForLens(lens);
  const emptyKey = reviewDeskLensCopyKeys(lens).panelEmpty;
  setReviewDeskMode(lens);
  if (styleSheetResultsEl) {
    if (resultMode === "style") drawPanelEmpty(styleSheetResultsEl, String(message || tr(emptyKey)));
    else styleSheetResultsEl.replaceChildren();
  }
  if (claimResultsEl) {
    if (resultMode === "facts") drawPanelEmpty(claimResultsEl, String(message || tr(emptyKey)));
    else claimResultsEl.replaceChildren();
  }
}

// --- The desk bar's cells -------------------------------------------------------

export function updateReviewDeskStatusTitle(): void {
  if (!reviewStatusTitleEl) return;
  drawCell(
    reviewStatusTitleEl,
    "statusTitle",
    String(getTeachTextDocumentName({ fallback: teachTextNameInput?.value?.trim() || tr("untitled") })),
  );
}

export { estimateBilibiliVoiceoverSeconds, formatReviewVoiceStats };

export function updateReviewDeskStats(): void {
  if (!styleSheetCountEl) return;
  drawCell(styleSheetCountEl, "count", String(formatReviewVoiceStats(reviewDeskBodyInput?.value || "")));
}

// --- The splitter ------------------------------------------------------------------

export function setReviewDeskSourceRatio(ratio: number = 0.5): void {
  const container = reviewDeskSplitterEl?.closest<HTMLElement>(".review-desk-results") || null;
  if (!container) return;
  const next = Math.max(0.25, Math.min(0.75, Number(ratio) || 0.5));
  container.style.setProperty("--review-source-ratio", String(next));
}

export function startReviewDeskSplitterDrag(event: PointerEvent): void {
  const container = reviewDeskSplitterEl?.closest<HTMLElement>(".review-desk-results") || null;
  if (!container || event.button > 0) return;
  event.preventDefault();
  event.stopPropagation();
  container.classList.add("is-resizing");
  reviewDeskSplitterEl?.setPointerCapture?.(event.pointerId);

  const update = (clientY: number): void => {
    const rect = container.getBoundingClientRect();
    const splitter = reviewDeskSplitterEl?.getBoundingClientRect().height || 10;
    const usableHeight = Math.max(1, rect.height - splitter);
    setReviewDeskSourceRatio((clientY - rect.top - splitter / 2) / usableHeight);
  };
  const move = (moveEvent: PointerEvent): void => update(moveEvent.clientY);
  const stop = (): void => {
    container.classList.remove("is-resizing");
    reviewDeskSplitterEl?.releasePointerCapture?.(event.pointerId);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
  };

  update(event.clientY);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop, { once: true });
  window.addEventListener("pointercancel", stop, { once: true });
}

// --- Availability ---------------------------------------------------------------

export function isReviewDeskLinkedToFinal(): boolean {
  return Boolean(teachTextReviewLabel() && teachTextBodyInput?.value.trim());
}

// The Review Desk body has its own lock (nothing to review until the manuscript
// is Final) and the instance may separately hold no write lease. Both are
// reasons, registered in one place, so neither can unlock the other's surface.
export function setReviewDeskBodyLocked(locked: unknown): void {
  reviewDeskBodyLocked.value = locked !== false;
  window.AISystem6WriteLease?.syncReadOnlySurface?.();
}

export function syncReviewDeskAvailability(): void {
  const ready = isReviewDeskLinkedToFinal();
  const reviewWin = window.AISystem6WindowManager.getWindow("reviewDesk");
  reviewWin?.classList.toggle("is-review-locked", !ready);
  // Goal #2 empty-next: locked desk marks one next step; lens chrome stays
  // secondary until a final manuscript is linked.
  if (ready) reviewWin?.removeAttribute("data-empty");
  else reviewWin?.setAttribute("data-empty", "");
  if (reviewDeskBodyInput) {
    setReviewDeskBodyLocked(!ready);
    reviewDeskBodyInput.classList.toggle("is-hidden", !ready);
    if (!ready) {
      reviewDeskBodyInput.value = "";
      assignReviewDeskDirty(false);
    }
  }
  reviewDeskPreviewEl?.classList.add("is-hidden");
  reviewDeskEmptyNoteEl?.classList.toggle("is-hidden", ready);
  reviewDeskEmptyNoteEl?.classList.add("empty-next-note");
  if (reviewDeskEmptyNoteEl) reviewDeskEmptyNoteEl.dataset.emptyNext = ready ? "0" : "1";
  const startButton = reviewDeskEmptyNoteEl?.querySelector<HTMLElement>("button") || null;
  const hasManuscript =
    typeof isTeachTextManuscriptRole === "function" &&
    isTeachTextManuscriptRole() &&
    !!teachTextBodyInput?.value.trim();
  if (startButton) {
    startButton.dataset.action = hasManuscript ? "advance-manuscript-to-review" : "open-teachtext";
    startButton.dataset.i18n = hasManuscript ? "to_review" : "to_manuscript";
    startButton.textContent = tr(startButton.dataset.i18n);
    startButton.classList.add("default");
  }
  const emptyMessage = reviewDeskEmptyNoteEl?.querySelector<HTMLElement>("p:not(.review-lens-empty-follow)") || null;
  if (emptyMessage) {
    emptyMessage.dataset.i18n = hasManuscript ? "review_desk_requires_final" : "writing_review_needs_text";
    drawCell(emptyMessage, "emptyMessage", String(tr(emptyMessage.dataset.i18n) || ""));
  }
  // A rebuild waiting for the writer shows through the lock; the guest tools
  // draw its card, so they load only when one is waiting.
  const waitingRebuild = window.AISystem6RunReceipts?.queryReceipts?.({
    projectId: activeProjectId || undefined,
    limit: 50,
    includeRunning: true,
  })?.some((file) => file.rebuildPack && file.runReceipt?.checkpointState === "awaitingCommit");
  if (!ready && waitingRebuild) {
    window.AISystem6LazyLoader.ensureGuestToolsModule()
      .then(() => window.AISystem6GuestTools?.renderGuestReviews?.())
      .catch(() => {});
  }
  updateReviewDeskStatusTitle();
  updateReviewDeskStats();
  syncReviewDeskLensCopy(getReviewDeskLens());
  updateMenuState();
}

// --- The review body and the manuscript --------------------------------------------

export function syncReviewDeskFromTeachText({ force = false }: { force?: boolean } = {}): void {
  if (!teachTextReviewLabel()) return;
  if (!reviewDeskBodyInput || (!force && reviewDeskDirty)) return;
  const section = currentReviewDeskSectionBlock();
  const sectionText = section?.text || teachTextBodyInput.value || "";
  if (reviewDeskBodyInput.value !== sectionText) {
    reviewDeskBodyInput.value = sectionText;
  }
  assignReviewDeskDirty(false);
  reviewDeskBodyInput.scrollTop = 0;
  updateReviewDeskStats();
  syncReviewDeskPreview({ force: true });
}

export function appendReviewFeedbackToBody(markdown: string): void {
  const clean = stripRebuildMarkdownFence(String(markdown || "")).trim();
  if (!clean) return;
  // Keep the active lens (Reader's Eye / Listener's Ear / …); do not collapse
  // it back to the shared facts panel label.
  setReviewDeskMode(getReviewDeskLens());
  const target = getReviewDeskMode() === "style" ? styleSheetResultsEl : claimResultsEl;
  if (target) target.innerHTML = markdownToSystemHtml(clean);
  updateMenuState();
}

export function syncReviewDeskToTeachText(): boolean {
  if (!teachTextReviewLabel()) {
    setStatus(tr("teachtext_review_requires_final"));
    return false;
  }
  if (!reviewDeskBodyInput) return false;
  const fullText = teachTextBodyInput.value || "";
  const section = currentReviewDeskSectionBlock(fullText);
  const sectionText = reviewDeskBodyInput.value || "";
  const start = Math.max(0, section?.offset || 0);
  const end = section ? Math.min(fullText.length, start + section.text.length) : fullText.length;
  const nextText = section ? `${fullText.slice(0, start)}${sectionText}${fullText.slice(end)}` : sectionText;
  if (teachTextBodyInput.value !== nextText) {
    teachTextBodyInput.value = nextText;
  }
  assignReviewDeskDirty(false);
  markTeachTextModified();
  if (typeof window.syncTeachTextToLinkedProjectMarkdown === "function") {
    window.syncTeachTextToLinkedProjectMarkdown();
  }
  renderClaimCheckSections();
  renderStyleCheckSections();
  updateReviewDeskStatusTitle();
  updateReviewDeskStats();
  updateTeachTextBoundaries();
  updateTeachTextTranslateButton();
  updateTeachTextBilingualExportButton();
  updateTeachTextDeskState();
  scheduleTeachTextTabSave();
  updateMenuState();
  return true;
}

export function currentReviewDeskSectionIndex(
  sections: readonly ReviewSectionBlock[] = getTeachTextSectionBlocks(),
): number {
  const activeIndex = Number.isFinite(selectedStyleSectionIndex)
    ? selectedStyleSectionIndex
    : selectedClaimSectionIndex;
  return Math.max(0, Math.min(Math.max(0, sections.length - 1), Number(activeIndex) || 0));
}

export function currentReviewDeskSectionBlock(
  body: string = teachTextBodyInput?.value || "",
): ReviewSectionBlock | null {
  const sections = getTeachTextSectionBlocks(body);
  if (!sections.length) return null;
  return sections[currentReviewDeskSectionIndex(sections)] || sections[0] || null;
}

function textareaLineHeight(element: HTMLTextAreaElement | null): number {
  if (!element) return 20;
  const styles = window.getComputedStyle(element);
  const parsedLineHeight = Number.parseFloat(styles.lineHeight);
  const fontSize = Number.parseFloat(styles.fontSize) || 16;
  return Number.isFinite(parsedLineHeight) ? parsedLineHeight : fontSize * 1.4;
}

function textareaOffsetForScroll(element: HTMLTextAreaElement | null): number {
  if (!element) return 0;
  const lineIndex = Math.max(0, Math.floor(element.scrollTop / textareaLineHeight(element)));
  const lines = String(element.value || "").split("\n");
  let offset = 0;
  for (let index = 0; index < Math.min(lineIndex, lines.length); index += 1) {
    offset += String(lines[index] || "").length + 1;
  }
  return Math.max(0, Math.min(String(element.value || "").length, offset));
}

/** Puts a textarea's view at a character offset: shared with Find/Change and the comments panel. */
export function scrollTextareaToOffset(element: HTMLTextAreaElement | null, offset: number = 0): void {
  if (!element) return;
  const source = String(element.value || "");
  const target = Math.max(0, Math.min(source.length, Number(offset) || 0));
  const lineIndex = source.slice(0, target).split("\n").length - 1;
  element.scrollTop = Math.max(0, lineIndex * textareaLineHeight(element) - element.clientHeight * 0.18);
}

export function syncReviewDeskScrollFrom(element: HTMLTextAreaElement): void {
  if (reviewDeskScrollSyncing || !teachTextReviewLabel()) return;
  if (!teachTextBodyInput || !reviewDeskBodyInput) return;
  const sections = getTeachTextSectionBlocks(teachTextBodyInput.value || "");
  if (!sections.length) return;

  assignReviewDeskScrollSyncing(true);
  if (element === teachTextBodyInput) {
    const fullOffset = textareaOffsetForScroll(teachTextBodyInput);
    const index = sectionIndexForOffset(sections, fullOffset);
    const section = sections[index];
    assignSelectedStyleSectionIndex(index);
    assignSelectedClaimSectionIndex(index);
    renderStyleCheckSections();
    renderClaimCheckSections();
    syncReviewDeskFromTeachText({ force: true });
    scrollTextareaToOffset(reviewDeskBodyInput, Math.max(0, fullOffset - (section?.offset || 0)));
  } else {
    const section = currentReviewDeskSectionBlock(teachTextBodyInput.value || "");
    const sectionOffset = (section?.offset || 0) + textareaOffsetForScroll(reviewDeskBodyInput);
    scrollTextareaToOffset(teachTextBodyInput, sectionOffset);
  }
  requestAnimationFrame(() => {
    assignReviewDeskScrollSyncing(false);
  });
}

// --- Preview ---------------------------------------------------------------------

export function syncReviewDeskPreview({ force = false }: { force?: boolean } = {}): void {
  if (!reviewDeskPreviewEl || !reviewDeskBodyInput) return;
  if (!force && reviewDeskPreviewEl.classList.contains("is-hidden")) return;
  const value = reviewDeskBodyInput.value.trim();
  reviewDeskPreviewEl.innerHTML = value
    ? markdownToSystemHtml(resolveTeachTextImageMarkdown(reviewDeskBodyInput.value, { preview: true }))
    : `<p class="empty-folder-note">${escapeHtml(tr("teachtext_preview_empty"))}</p>`;
}

export function toggleReviewDeskPreview(): void {
  if (!reviewDeskBodyInput || !reviewDeskPreviewEl) return;
  const showPreview = reviewDeskPreviewEl.classList.contains("is-hidden");
  if (showPreview) {
    syncReviewDeskPreview({ force: true });
    reviewDeskPreviewEl.classList.remove("is-hidden");
    enterPreviewAtCaret(reviewDeskBodyInput, reviewDeskPreviewEl);
    reviewDeskBodyInput.classList.add("is-hidden");
  } else {
    leavePreviewToCaret(reviewDeskBodyInput, reviewDeskPreviewEl);
    reviewDeskPreviewEl.classList.add("is-hidden");
    reviewDeskBodyInput.classList.remove("is-hidden");
    reviewDeskBodyInput.focus();
  }
}

// --- Opening the window ------------------------------------------------------------

export async function openReviewDesk(mode: string = "style"): Promise<void> {
  // Awaited so a caller that opens a companion window right after (the
  // manuscript beside Review Desk) does not race this window's own open+focus
  // sequence — two un-awaited window.AISystem6WindowManager.openWindow calls settle their internal lazy
  // loads in whichever order finishes first, so the "companion" can win focus
  // instead of the surface the writer actually asked for.
  await window.AISystem6WindowManager.openWindow("reviewDesk");
  if (ensureTeachTextReviewState({ promoteSavedFinal: true, openTeachText: false })) {
    syncReviewDeskFromTeachText({ force: true });
  } else {
    setStatus(tr("teachtext_review_requires_final"));
  }
  renderStyleCheckSections();
  renderClaimCheckSections();
  setReviewDeskMode(mode);
  syncReviewDeskAvailability();
}

// The comments lens and the version compare share one panel. The module loads
// the first time either is asked for; until then the Review Desk carries none
// of it.
export async function openReviewComments(tab: string = "comments"): Promise<unknown> {
  await openReviewDesk("comments");
  try {
    await ensureLazyModuleForUserAction(tr("review_comments"), window.AISystem6LazyLoader.ensureReviewCommentsModule);
  } catch {
    return undefined;
  }
  // The threads need more of the window than the section text above them, the
  // first time the writer comes here; a split they drag themselves is kept.
  if (!reviewCommentsSplitSet.value) {
    reviewCommentsSplitSet.value = true;
    setReviewDeskSourceRatio(0.3);
  }
  return window.AISystem6ReviewDeskPanel?.show?.(tab);
}

export async function openReviewDeskDocument({
  documentId,
  mode = "facts",
}: {
  documentId?: string;
  mode?: string;
} = {}): Promise<boolean> {
  const file = chatFiles.find((item) => item.id === documentId && item.type === "text" && isInActiveProject(item));
  if (!file) return false;
  window.AISystem6TeachText?.openDocument?.(documentId);
  await window.AISystem6WindowManager.openWindow("reviewDesk");
  window.AISystem6WindowManager.getWindow("reviewDesk")?.classList.remove("is-review-locked");
  if (reviewDeskBodyInput) {
    setReviewDeskBodyLocked(false);
    reviewDeskBodyInput.classList.remove("is-hidden");
    reviewDeskBodyInput.value = String(file.body || "");
    reviewDeskBodyInput.scrollTop = 0;
    assignReviewDeskDirty(true);
  }
  reviewDeskPreviewEl?.classList.add("is-hidden");
  reviewDeskEmptyNoteEl?.classList.add("is-hidden");
  setReviewDeskMode(mode);
  updateReviewDeskStats();
  updateReviewDeskStatusTitle();
  renderStyleCheckSections();
  renderClaimCheckSections();
  updateMenuState();
  return true;
}

export function getReviewDeskMode(): "style" | "hkrr" | "guests" | "facts" {
  const lens = getReviewDeskLens();
  if (lens === "style") return "style";
  if (lens === "hkrr") return "hkrr";
  if (lens === "guests") return "guests";
  return "facts";
}

// --- The lens commands --------------------------------------------------------------

export function runReviewDeskStyleSectionCheck(): unknown {
  if (!isReviewDeskLinkedToFinal()) return syncReviewDeskAvailability();
  if (!syncReviewDeskToTeachText()) return undefined;
  setReviewDeskMode("style");
  clearReviewFeedbackSlot("style", tr("checking_style"));
  return window.AISystem6Translation.runTeachTextStyleCheck({ sectionOnly: true });
}

export function runReviewDeskFactSectionCheck(): unknown {
  if (!isReviewDeskLinkedToFinal()) return syncReviewDeskAvailability();
  if (!syncReviewDeskToTeachText()) return undefined;
  setReviewDeskMode("facts");
  clearReviewFeedbackSlot("facts", tr("running_check"));
  return window.AISystem6OutlineClaim.runClaimCheck({ sectionOnly: true });
}

function lazyFailureDetail(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
  }
  return String(error);
}

export function runReviewDeskHkrrSectionCheck(): void {
  if (!isReviewDeskLinkedToFinal()) {
    syncReviewDeskAvailability();
    return;
  }
  if (!syncReviewDeskToTeachText()) return;
  setReviewDeskMode("hkrr");
  clearReviewFeedbackSlot("hkrr", currentLanguage === "zh" ? "正在用 HKRR 审视..." : "Reviewing with HKRR...");
  // A load failure must not leave the panel stuck on "Reviewing..." forever
  // with no trace — ensureLazyModuleForUserAction already offers the
  // retry/cancel modal used for every other lazy command, and a cancel still
  // needs the slot put back into an honest, readable state.
  ensureLazyModuleForUserAction(tr("quick_draft_chip_hkrr"), window.AISystem6LazyLoader.ensureHkrrReviewModule)
    .then(() => window.runHkrrReview({ sectionOnly: true }))
    .catch((error: unknown) =>
      clearReviewFeedbackSlot("hkrr", tr("lazy_load_failed", tr("quick_draft_chip_hkrr"), lazyFailureDetail(error))),
    );
}

export function runReviewDeskMingmingHandoffReview(): void {
  if (!isReviewDeskLinkedToFinal()) {
    syncReviewDeskAvailability();
    return;
  }
  if (!syncReviewDeskToTeachText()) return;
  setReviewDeskMode("luoluo");
  clearReviewFeedbackSlot(
    "luoluo",
    currentLanguage === "zh" ? "正在生成听者会怎么接..." : "Generating How a Listener Would Receive It...",
  );
  ensureLazyModuleForUserAction(tr("review_mingming_handoff"), ensureMingmingHandoffReviewModule)
    .then(() => runMingmingHandoffReview({ mode: "card", sectionOnly: true }))
    .catch((error: unknown) =>
      clearReviewFeedbackSlot(
        "luoluo",
        tr("lazy_load_failed", tr("review_mingming_handoff"), lazyFailureDetail(error)),
      ),
    );
}

export function runReviewDeskMingmingHandoffBackstageReview(): void {
  if (!isReviewDeskLinkedToFinal()) {
    syncReviewDeskAvailability();
    return;
  }
  if (!syncReviewDeskToTeachText()) return;
  setReviewDeskMode("facts");
  clearReviewFeedbackSlot(
    "facts",
    currentLanguage === "zh" ? "正在生成交付后台审校..." : "Generating backstage handoff review...",
  );
  ensureLazyModuleForUserAction(tr("review_mingming_handoff_backstage"), ensureMingmingHandoffReviewModule)
    .then(() => runMingmingHandoffReview({ mode: "backstage", sectionOnly: true }))
    .catch((error: unknown) =>
      clearReviewFeedbackSlot(
        "facts",
        tr("lazy_load_failed", tr("review_mingming_handoff_backstage"), lazyFailureDetail(error)),
      ),
    );
}

// --- Manuscript beside the Review Desk ------------------------------------------------

export async function viewReviewDeskManuscript({ edit = false }: { edit?: boolean } = {}): Promise<void> {
  if (!ensureTeachTextReviewState({ promoteSavedFinal: true, openTeachText: false })) {
    await window.AISystem6WindowManager.openWindow("teachText");
    setStatus(tr("teachtext_review_requires_final"));
    return;
  }
  syncReviewDeskToTeachText();
  await window.AISystem6WindowManager.openWindow("teachText");
  await window.AISystem6WindowManager.openWindow("reviewDesk");
  syncReviewDeskFromTeachText({ force: true });
  const section = currentReviewDeskSectionBlock(teachTextBodyInput.value || "");
  if (section) {
    scrollTextareaToOffset(teachTextBodyInput, section.offset || 0);
  }
  if (edit) {
    showTeachTextEditor({ focus: false });
    if (section) {
      teachTextBodyInput.setSelectionRange(section.offset || 0, section.offset || 0);
      scrollTextareaToOffset(teachTextBodyInput, section.offset || 0);
    }
    await window.AISystem6WindowManager.openWindow("teachText");
    teachTextBodyInput.focus();
    return;
  }
  showTeachTextPreview({ focus: false, preserveScroll: false });
  if (
    section &&
    teachTextPreviewEl &&
    typeof window.scrollRatioForElement === "function" &&
    typeof window.setElementScrollRatio === "function"
  ) {
    window.setElementScrollRatio(teachTextPreviewEl, window.scrollRatioForElement(teachTextBodyInput));
  }
  layoutReviewDeskWithManuscript();
  requestAnimationFrame(layoutReviewDeskWithManuscript);
  clearStatus();
}

export function layoutReviewDeskWithManuscript(): void {
  const teachWin = window.AISystem6WindowManager.getWindow("teachText");
  const reviewWin = window.AISystem6WindowManager.getWindow("reviewDesk");
  const desktop = document.querySelector<HTMLElement>(".desktop");
  if (!teachWin || !reviewWin || !desktop) return;

  const padding = 18;
  const gap = 12;
  const top = 28;
  const bottom = 18;
  const avoidance =
    typeof getDesktopAvoidanceInsets === "function"
      ? getDesktopAvoidanceInsets({ margin: padding, iconGap: 48 })
      : { left: padding, right: padding };
  const iconColumn = document.querySelector<HTMLElement>(".icon-column");
  const iconRect = iconColumn?.getBoundingClientRect();
  const iconGutter = iconRect && iconRect.width > 0 ? iconRect.width + 48 : 0;
  const availableWidth = Math.max(320, desktop.clientWidth - avoidance.left - avoidance.right - iconGutter - padding);
  const availableHeight = Math.max(360, desktop.clientHeight - top - bottom);
  const left = avoidance.left;
  const sideBySide = availableWidth >= 980;

  for (const win of [teachWin, reviewWin]) {
    win.classList.remove("is-collapsed");
    win.style.right = "auto";
    win.style.maxWidth = "";
    win.style.maxHeight = "";
    win.style.transform = "none";
    win.dataset.zoomed = "false";
  }

  if (sideBySide) {
    const width = Math.floor((availableWidth - gap) / 2);
    Object.assign(teachWin.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${availableHeight}px`,
    });
    Object.assign(reviewWin.style, {
      left: `${left + width + gap}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${availableHeight}px`,
    });
  } else {
    const height = Math.floor((availableHeight - gap) / 2);
    Object.assign(teachWin.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${availableWidth}px`,
      height: `${height}px`,
    });
    Object.assign(reviewWin.style, {
      left: `${left}px`,
      top: `${top + height + gap}px`,
      width: `${availableWidth}px`,
      height: `${height}px`,
    });
  }
}

// --- The section picker ---------------------------------------------------------------

function drawSectionOptions(picker: HTMLSelectElement, sections: readonly ReviewSectionBlock[], key: string): void {
  drawInto(
    picker,
    key,
    h(ReviewSectionOptions, {
      options: sections.map((section, index) => ({ value: String(index), label: `${index + 1}. ${section.title}` })),
    }),
  );
}

export function renderStyleCheckSections(): void {
  if (!styleSectionSelectEl) return;
  const picker = styleSectionSelectEl as HTMLSelectElement;
  const sections = getTeachTextSectionBlocks();
  const previous = selectedStyleSectionIndex;
  drawSectionOptions(picker, sections, "reviewDesk:styleSections");

  if (!sections.length) {
    assignSelectedStyleSectionIndex(0);
    picker.disabled = true;
    for (const button of [styleSectionPreviousButton, styleSectionNextButton]) {
      if (button) (button as HTMLButtonElement).disabled = true;
    }
    if (styleSectionMetaEl) styleSectionMetaEl.textContent = tr("style_section_empty");
    updateReviewDeskStatusTitle();
    return;
  }

  assignSelectedStyleSectionIndex(Math.max(0, Math.min(sections.length - 1, previous)));
  picker.disabled = false;
  picker.value = String(selectedStyleSectionIndex);
  for (const button of [styleSectionPreviousButton, styleSectionNextButton]) {
    if (button) (button as HTMLButtonElement).disabled = sections.length < 2;
  }

  const active = sections[selectedStyleSectionIndex];
  if (styleSectionMetaEl && active) {
    styleSectionMetaEl.textContent = tr(
      "style_section_meta",
      selectedStyleSectionIndex + 1,
      sections.length,
      active.title,
    );
  }
  updateReviewDeskStatusTitle();
}

export function selectedStyleCheckSection(): ReviewSectionBlock | null {
  const sections = getTeachTextSectionBlocks();
  if (!sections.length) return null;
  assignSelectedStyleSectionIndex(Math.max(0, Math.min(sections.length - 1, selectedStyleSectionIndex)));
  return sections[selectedStyleSectionIndex] || null;
}

export function selectStyleCheckSection(index?: number): void {
  const sections = getTeachTextSectionBlocks();
  if (!sections.length) {
    renderStyleCheckSections();
    return;
  }
  assignSelectedStyleSectionIndex(Math.max(0, Math.min(sections.length - 1, Number.isFinite(index) ? Number(index) : 0)));
  assignSelectedClaimSectionIndex(selectedStyleSectionIndex);
  renderStyleCheckSections();
  renderClaimCheckSections();
  revealReviewDeskSection(selectedStyleSectionIndex);
}

export function showAdjacentStyleCheckSection(direction: number): void {
  const sections = getTeachTextSectionBlocks();
  if (!sections.length) {
    renderStyleCheckSections();
    return;
  }
  const next = selectedStyleSectionIndex + direction;
  selectStyleCheckSection((next + sections.length) % sections.length);
}

export function renderClaimCheckSections(): void {
  if (!claimSectionSelectEl) return;
  const picker = claimSectionSelectEl as HTMLSelectElement;
  const sections = getClaimCheckSectionBlocks();
  const previous = selectedClaimSectionIndex;
  drawSectionOptions(picker, sections, "reviewDesk:claimSections");

  if (!sections.length) {
    assignSelectedClaimSectionIndex(0);
    picker.disabled = true;
    for (const button of [claimSectionPreviousButton, claimSectionNextButton]) {
      if (button) (button as HTMLButtonElement).disabled = true;
    }
    if (claimSectionMetaEl) claimSectionMetaEl.textContent = tr("claim_section_empty");
    updateReviewDeskStatusTitle();
    return;
  }

  assignSelectedClaimSectionIndex(Math.max(0, Math.min(sections.length - 1, previous)));
  picker.disabled = false;
  picker.value = String(selectedClaimSectionIndex);
  for (const button of [claimSectionPreviousButton, claimSectionNextButton]) {
    if (button) (button as HTMLButtonElement).disabled = sections.length < 2;
  }

  const active = sections[selectedClaimSectionIndex];
  if (claimSectionMetaEl && active) {
    claimSectionMetaEl.textContent = tr(
      "claim_section_meta",
      selectedClaimSectionIndex + 1,
      sections.length,
      active.title,
    );
  }
  updateReviewDeskStatusTitle();
}

export function selectedClaimCheckSection(): ReviewSectionBlock | null {
  const sections = getClaimCheckSectionBlocks();
  if (!sections.length) return null;
  assignSelectedClaimSectionIndex(Math.max(0, Math.min(sections.length - 1, selectedClaimSectionIndex)));
  return sections[selectedClaimSectionIndex] || null;
}

export function selectClaimCheckSection(index?: number): void {
  const sections = getClaimCheckSectionBlocks();
  if (!sections.length) {
    renderClaimCheckSections();
    return;
  }
  assignSelectedClaimSectionIndex(Math.max(0, Math.min(sections.length - 1, Number.isFinite(index) ? Number(index) : 0)));
  assignSelectedStyleSectionIndex(selectedClaimSectionIndex);
  renderStyleCheckSections();
  renderClaimCheckSections();
  revealReviewDeskSection(selectedClaimSectionIndex);
}

export function showAdjacentClaimCheckSection(direction: number): void {
  const sections = getClaimCheckSectionBlocks();
  if (!sections.length) {
    renderClaimCheckSections();
    return;
  }
  const next = selectedClaimSectionIndex + direction;
  selectClaimCheckSection((next + sections.length) % sections.length);
}

// Takes the writer to the selected section in the review body, not the whole
// manuscript: the body shows the section and the checks ran on it.
export function revealReviewDeskSection(index: number = selectedStyleSectionIndex): void {
  if (!reviewDeskBodyInput || window.AISystem6WindowManager.getWindow("reviewDesk")?.classList.contains("is-hidden"))
    return;
  const source = teachTextBodyInput?.value || "";
  const sections = getTeachTextSectionBlocks(source);
  const section = sections[Math.max(0, Math.min(sections.length - 1, Number(index) || 0))];
  if (!section) return;

  syncReviewDeskFromTeachText({ force: true });
  reviewDeskBodyInput.classList.remove("is-hidden");
  reviewDeskPreviewEl?.classList.add("is-hidden");
  reviewDeskBodyInput.focus({ preventScroll: true });
  reviewDeskBodyInput.setSelectionRange(
    0,
    Math.min(reviewDeskBodyInput.value.length, Math.max(1, section.title.length)),
  );
  reviewDeskBodyInput.scrollTop = 0;
  scrollTextareaToOffset(teachTextBodyInput, section.offset || 0);
}

// The claim engine's stream paints many times per run; these two are its plain
// synchronous surface, as they were in review-sections.js.
export function setClaimCheckWaiting(message: string): void {
  claimResultsEl.replaceChildren();
  const waiting = document.createElement("div");
  waiting.className = "empty-folder-note";
  waiting.textContent = message;
  claimResultsEl.append(waiting);
  setStatus(message);
}

export function renderClaimCheckDraft(markdown: string): void {
  if (!claimResultsEl) return;
  const clean = stripRebuildMarkdownFence(markdown);
  claimResultsEl.innerHTML = clean.trim()
    ? markdownToSystemHtml(clean)
    : `<div class="empty-folder-note">${escapeHtml(tr("running_check"))}</div>`;
}

// --- Wiring ---------------------------------------------------------------------------

let reviewDeskWired = false;

export function wireReviewDesk(): void {
  if (reviewDeskWired) return;
  reviewDeskWired = true;

  // The lens is the window's own state (a signal); this repaints its chrome
  // synchronously whenever it changes. The first run only subscribes, so
  // wiring draws nothing the classic wiring did not.
  let lensSubscribed = false;
  effect(() => {
    const lens = reviewDeskLens.value;
    if (lensSubscribed) syncReviewDeskLensCopy(lens);
    lensSubscribed = true;
  });

  if (reviewSectionSelectEl) {
    reviewSectionSelectEl.addEventListener("change", () => {
      const index = Number(reviewSectionSelectEl.value || 0);
      selectStyleCheckSection(index);
      selectClaimCheckSection(index);
    });
    reviewDeskBodyInput?.addEventListener("input", () => {
      assignReviewDeskDirty(true);
      syncReviewDeskToTeachText();
      syncReviewDeskPreview();
      updateReviewDeskStats();
      updateMenuState();
    });
    reviewDeskBodyInput?.addEventListener("scroll", () => {
      if (reviewDeskBodyInput) syncReviewDeskScrollFrom(reviewDeskBodyInput);
    });
    reviewDeskSplitterEl?.addEventListener("pointerdown", startReviewDeskSplitterDrag);
    reviewDeskSplitterEl?.addEventListener("dblclick", () => setReviewDeskSourceRatio(0.5));
    document.querySelector<HTMLSelectElement>("#review-lens")?.addEventListener("change", (event) => {
      const lens = (event.target as HTMLSelectElement | null)?.value || "style";
      setReviewDeskMode(lens);
    });
    document.querySelector<HTMLElement>('[data-action="review-export"]')?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      // Project CD export is a command that burns a file into another
      // application, so it stays in actions.js like the route commands.
      exportReviewDeskReport();
    });
  } else {
    claimSectionSelectEl?.addEventListener("change", () => {
      selectClaimCheckSection(Number((claimSectionSelectEl as HTMLSelectElement).value || 0));
    });
    styleSectionSelectEl?.addEventListener("change", () => {
      selectStyleCheckSection(Number((styleSectionSelectEl as HTMLSelectElement).value || 0));
    });
  }
}

// --- The names the classic desk calls ---------------------------------------------------

const reviewDeskWindow = {
  normalizeReviewDeskLens,
  getReviewDeskLens,
  reviewDeskLensCopyKeys,
  reviewDeskResultPanelForLens,
  syncReviewDeskLensCopy,
  setReviewDeskMode,
  clearReviewFeedbackSlot,
  updateReviewDeskStatusTitle,
  formatReviewVoiceStats,
  estimateBilibiliVoiceoverSeconds,
  updateReviewDeskStats,
  setReviewDeskSourceRatio,
  startReviewDeskSplitterDrag,
  isReviewDeskLinkedToFinal,
  setReviewDeskBodyLocked,
  syncReviewDeskAvailability,
  syncReviewDeskFromTeachText,
  appendReviewFeedbackToBody,
  syncReviewDeskToTeachText,
  currentReviewDeskSectionIndex,
  currentReviewDeskSectionBlock,
  scrollTextareaToOffset,
  syncReviewDeskScrollFrom,
  syncReviewDeskPreview,
  toggleReviewDeskPreview,
  openReviewDesk,
  openReviewComments,
  openReviewDeskDocument,
  getReviewDeskMode,
  runReviewDeskStyleSectionCheck,
  runReviewDeskFactSectionCheck,
  runReviewDeskHkrrSectionCheck,
  runReviewDeskMingmingHandoffReview,
  runReviewDeskMingmingHandoffBackstageReview,
  viewReviewDeskManuscript,
  layoutReviewDeskWithManuscript,
  renderStyleCheckSections,
  selectedStyleCheckSection,
  selectStyleCheckSection,
  showAdjacentStyleCheckSection,
  renderClaimCheckSections,
  selectedClaimCheckSection,
  selectClaimCheckSection,
  showAdjacentClaimCheckSection,
  revealReviewDeskSection,
  setClaimCheckWaiting,
  renderClaimCheckDraft,
  wireReviewDesk,
} as const;

export type ReviewDeskWindowApi = typeof reviewDeskWindow;

export function installReviewDeskWindow(): void {
  Object.assign(window, reviewDeskWindow);
  window.AISystem6ReviewDesk = Object.freeze({ openDocument: openReviewDeskDocument });
  window.AISystem6WriteLease?.registerReadOnlyRule?.(
    (element) => element === reviewDeskBodyInput && reviewDeskBodyLocked.value,
  );
}
