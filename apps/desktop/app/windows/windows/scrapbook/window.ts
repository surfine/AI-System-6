// The Scrapbook window, whole: the scrap list and its cards, the editor's
// chrome (title, tags, source citation, pictures, the reading proposal), the
// pager and filter, the translation view, the multi-selection controls, the ask
// scope, the mount and wiring, and the command availability table (stack plan
// P3; method in internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// Scrapbook is a boot window: its classic module rode the boot bundle, so this
// file is built into its own eager bundle (src/scrapbook.ts ->
// app/windows/scrapbook.js), which the boot bundle runs right after
// features/scrapbook.js and installs these names at that point. Nothing here
// reads the DOM at load; the wiring runs from wireup.js, after the handle
// declarations, through wireScrapbookWindow().
//
// What it does not own, and why it stays classic:
//   - the scrap body (#scrap-body-input): the writer's typing surface in this
//     window, never rendered or written by Preact (IME ruling 2026-11-17). The
//     window sets its value, selection and read-only state exactly as before;
//   - the record store and its selection: `scraps`, `selectedScrapId`,
//     `selectedScrapIds`, `selectedScrapStack`, the translation view flags in
//     app.js, plus createScrap / scrapDocumentText / migrateMachineClipBody /
//     getSelectedScraps / getProjectScraps -- Reader, Time Machine, DocMap,
//     chat, drag-and-drop and selection services read and write them;
//   - the clip-into-Scrapbook flows and the AI calls (ask, picture reading),
//     and the record mutations of insert / delete / trash / keep-reading: they
//     hand the writer's material to another application or the model;
//   - Trash and the ClioTalk context panel, which this classic file also hosts:
//     they are windows of their own.

import { h } from "preact";
import { activeProjectId, currentLanguage, scraps, selectedScrapIds, assignScrapTranslationViewMode, assignSelectedScrapId, assignSelectedScrapStack, assignShowingScrapTranslation, deleteScrapButton, insertScrapButton, openScrapSourceButton, scrapBodyInput, scrapCountEl, scrapListEl, scrapSelectionCountEl, scrapSourceInfoEl, scrapStackSelect, scrapTagsEl, scrapTitleDisplay, scrapTranslationViewMode, scrapbookAskForm, scrapbookPageNextButton, scrapbookPagePositionEl, scrapbookPagePreviousButton, scrapbookPageTrackEl, scrapbookQuestionInput, selectedScrapId, selectedScrapStack, showingScrapTranslation, toggleScrapTranslationButton } from "../../../../app.ts";
import { registerAskBarSource } from "../../../core/ask-bar.ts";
import { markGrayAffordance } from "../../../core/balloon-help.ts";
import { tr } from "../../../core/config.ts";
import {
  getScrapSourceKind,
  sourceCitationForContextItem,
  sourceContractForScrap,
} from "../../../core/context-retrieval.ts";
import { updateDocMapEntryButtons } from "../../../core/docmap-entry.ts";
import { imageAttachmentVisionDataUrl } from "../../../core/image-attachments.ts";
import { collectionVersion, shouldSkipRender } from "../../../core/persistence-status.ts";
import { downloadSelectedScrapsBilingualMarkdown } from "../../../features/documents-chat.ts";
import { attachCitationJumpHandler, isInActiveProject } from "../../../features/project-disk.ts";
import { askScrapbookQuestion, deleteSelectedScrap, discardScrapReadingProposal, getScrapStack, getSelectedScraps, insertScrapIntoPrompt, keepScrapReadingProposal, noteScrapChanged, openSelectedScrapSourceInReader, outlineSelectedScraps, refreshScrapMetadata, runScrapMultiAction, scrapbookPageScraps, scrapIsPictureOnly, scrapPictures, scrapReadingProposal, scrapStackLabel, sendSelectedScrapsToQuestionSheet, toggleClipAttachment, assignScrapFilterQuery, scrapFilterQuery } from "../../../features/scrapbook.ts";
import { FinderEmptyObject } from "../../islands/finder-empty-object.tsx";
import { StatusCell } from "../../islands/status-cell.tsx";
import { drawInto, releaseSlot } from "../../slot.ts";
import { type ScrapRecord, scrapEmptyCopy, scrapHasTranslation, scrapListItemParts } from "./model.ts";
import { ScrapListItemView } from "./view.tsx";

// One list row's content. A redraw makes new nodes, as the innerHTML it
// replaces did: the citation jump listeners are attached to the nodes drawn
// here (attachCitationJumpHandler), so a reconciled node would collect a second
// pair.
function drawScrapListItem(button: Element, scrap: ScrapRecord): void {
  releaseSlot(button);
  drawInto(
    button,
    "scrapbook:item",
    h(ScrapListItemView, { item: scrapListItemParts(scrap, scrapStackLabel(getScrapStack(scrap))) }),
  );
}

function drawCell(el: Element | null, cell: string, text: string): void {
  if (!el) return;
  drawInto(el, `scrapbook:${cell}`, h(StatusCell, { text }));
}

export function selectedScrapDisplayBody(scrap: ScrapRecord | null | undefined): string {
  if (!scrapHasTranslation(scrap)) return String(scrap?.body || "");
  if (scrapTranslationViewMode === "translation") return String(scrap?.translatedText || "");
  if (scrapTranslationViewMode === "bilingual") return window.AISystem6Scrapbook.formatScrapBilingualMarkdown(scrap, 1);
  return String(scrap?.body || "");
}

export function syncScrapSelection(visibleScraps: ScrapRecord[]): void {
  if (!visibleScraps.length) {
    assignSelectedScrapId(null);
    selectedScrapIds.clear();
    return;
  }
  const visibleIds = new Set<unknown>(visibleScraps.map((scrap) => scrap.id));
  for (const id of Array.from(selectedScrapIds)) {
    if (!visibleIds.has(id)) selectedScrapIds.delete(id);
  }
  if (selectedScrapId && visibleIds.has(selectedScrapId) && !selectedScrapIds.size) {
    selectedScrapIds.add(selectedScrapId);
  }
  if ((!selectedScrapId || !visibleIds.has(selectedScrapId)) && visibleScraps[0]) {
    assignSelectedScrapId(visibleScraps[0].id ?? null);
    if (selectedScrapId) selectedScrapIds.add(selectedScrapId);
  }
}

// Selected clips when there are any, the whole project otherwise (see
// askScrapbookQuestion) — the scope row says which, and how many.
export function describeScrapbookAskScope(): { ready: boolean; object: string; range: string } {
  const selected = getSelectedScraps();
  const count = selected.length || scraps.filter((scrap) => isInActiveProject(scrap)).length;
  return {
    ready: count > 0,
    object: tr("scrapbook"),
    range: selected.length ? tr("ask_scope_scraps", selected.length) : tr("ask_scope_all_scraps", count),
  };
}

// --- The pager and the filter -----------------------------------------------------

export function setScrapFilter(value: string): void {
  const next = String(value || "")
    .trim()
    .toLowerCase();
  if (next === scrapFilterQuery) return;
  assignScrapFilterQuery(next);
  renderScraps();
}

export function canMoveScrapbookPage(direction: number): boolean {
  const visibleScraps = scrapbookPageScraps();
  if (!visibleScraps.length) return false;
  const currentIndex = Math.max(
    0,
    visibleScraps.findIndex((scrap) => scrap.id === selectedScrapId),
  );
  const nextIndex = Math.max(0, Math.min(visibleScraps.length - 1, currentIndex + direction));
  return nextIndex !== currentIndex;
}

export function moveScrapbookPage(direction: number): void {
  const visibleScraps = scrapbookPageScraps();
  if (!visibleScraps.length) return;
  const currentIndex = Math.max(
    0,
    visibleScraps.findIndex((scrap) => scrap.id === selectedScrapId),
  );
  const nextIndex = Math.max(0, Math.min(visibleScraps.length - 1, currentIndex + direction));
  if (nextIndex === currentIndex) return;
  assignSelectedScrapId(visibleScraps[nextIndex]?.id ?? null);
  selectedScrapIds.clear();
  if (selectedScrapId) selectedScrapIds.add(selectedScrapId);
  assignShowingScrapTranslation(false);
  assignScrapTranslationViewMode("original");
  renderScraps();
}

export function showPreviousScrapbookPage(): void {
  moveScrapbookPage(-1);
}

export function showNextScrapbookPage(): void {
  moveScrapbookPage(1);
}

export function renderScrapbookPager(visibleScraps: ScrapRecord[], selectedScrap: ScrapRecord | null = null): void {
  if (!scrapbookPageTrackEl || !scrapbookPagePositionEl) return;
  const selectedIndex = selectedScrap ? visibleScraps.findIndex((scrap) => scrap.id === selectedScrap.id) : -1;
  const current = selectedIndex >= 0 ? selectedIndex + 1 : 0;
  drawCell(scrapbookPagePositionEl, "page", String(tr("scrapbook_page_position", current, visibleScraps.length)));
  const prevBlocked = current <= 1;
  const nextBlocked = current === 0 || current >= visibleScraps.length;
  if (typeof markGrayAffordance === "function") {
    if (scrapbookPagePreviousButton) {
      markGrayAffordance(scrapbookPagePreviousButton, prevBlocked, "balloon_scrapbook_page_end");
    }
    if (scrapbookPageNextButton) {
      markGrayAffordance(scrapbookPageNextButton, nextBlocked, "balloon_scrapbook_page_end");
    }
  } else {
    if (scrapbookPagePreviousButton) scrapbookPagePreviousButton.disabled = prevBlocked;
    if (scrapbookPageNextButton) scrapbookPageNextButton.disabled = nextBlocked;
  }
  const fragment = document.createDocumentFragment();
  visibleScraps.forEach((scrap, index) => {
    const tick = document.createElement("button");
    tick.type = "button";
    tick.className = [
      "scrapbook-page-tick",
      scrap.id === selectedScrap?.id ? "is-active" : "",
      scrap.id && selectedScrapIds.has(scrap.id) ? "is-multi-selected" : "",
    ]
      .filter(Boolean)
      .join(" ");
    tick.setAttribute("aria-pressed", scrap.id && selectedScrapIds.has(scrap.id) ? "true" : "false");
    tick.setAttribute(
      "aria-label",
      `${tr("scrapbook_page_position", index + 1, visibleScraps.length)} — ${scrap.title}`,
    );
    // Same selection grammar as the list rows: a plain activation turns to this
    // page, a modifier click toggles the scrap in the multi-selection.
    tick.addEventListener("click", (event) => {
      const wasSelected = selectedScrapId === scrap.id;
      if (event.metaKey || event.ctrlKey || event.shiftKey) {
        if (scrap.id && selectedScrapIds.has(scrap.id) && selectedScrapIds.size > 1) selectedScrapIds.delete(scrap.id);
        else if (scrap.id) selectedScrapIds.add(scrap.id);
      } else {
        selectedScrapIds.clear();
        if (scrap.id) selectedScrapIds.add(scrap.id);
      }
      assignSelectedScrapId(scrap.id || null);
      if (!wasSelected) {
        assignShowingScrapTranslation(false);
        assignScrapTranslationViewMode("original");
      }
      renderScraps();
    });
    fragment.append(tick);
  });
  scrapbookPageTrackEl.replaceChildren(fragment);
}

// --- The list ---------------------------------------------------------------------

export function renderScraps(): void {
  const visibleScraps = scrapbookPageScraps();
  syncScrapSelection(visibleScraps);
  drawCell(scrapCountEl, "count", String(tr("scraps_count", visibleScraps.length)));
  const selectedCount = getSelectedScraps().length;
  // Two or more selected: the editor gives way to what acts on all of them.
  const scrapForm = document.getElementById("scrap-form");
  if (scrapForm) scrapForm.dataset.scrapMode = selectedScrapIds.size > 1 ? "multi" : "single";
  drawCell(
    scrapSelectionCountEl,
    "selected",
    String(selectedCount ? tr("selected_scraps_count", selectedCount) : tr("no_scraps_selected")),
  );
  // These buttons own their real availability (the menu reads it back through
  // activeOwnedControlEnabled instead of the mirrored is-disabled class).
  const emptyScrapReason = "balloon_scrapbook_empty";
  if (insertScrapButton) {
    insertScrapButton.disabled = !selectedCount;
    insertScrapButton.dataset.balloonHelpDisabled = emptyScrapReason;
  }
  if (deleteScrapButton) {
    deleteScrapButton.disabled = !selectedCount;
    deleteScrapButton.dataset.balloonHelpDisabled = emptyScrapReason;
  }
  syncScrapMultiActionControls();
  if (scrapStackSelect) scrapStackSelect.value = selectedScrapStack;
  const signature = [
    activeProjectId,
    selectedScrapStack,
    scrapFilterQuery,
    selectedScrapId,
    [...selectedScrapIds].sort().join(","),
    scrapTranslationViewMode,
    showingScrapTranslation,
    currentLanguage,
    // Record content - tags, body, everything - is covered by the complete
    // collectionVersion fingerprint; this signature only lists UI state.
    collectionVersion(visibleScraps),
  ].join("::");
  if (shouldSkipRender("scraps", signature)) return;
  const fragment = document.createDocumentFragment();
  scrapListEl.replaceChildren();

  if (!visibleScraps.length) {
    assignSelectedScrapId(null);
    selectedScrapIds.clear();
    // Goal #2/#6: empty Scrapbook is a next-step into Reader (clip path), not
    // a disabled decoration. Filter/stack empties still open Reader — the
    // honest empty copy stays on the card.
    scrapListEl.append(fragment);
    drawInto(
      scrapListEl,
      "scrapbook:empty",
      h(FinderEmptyObject, {
        title: String(tr("scrapbook")),
        body: String(scrapEmptyCopy(scrapFilterQuery, selectedScrapStack)),
        iconClass: "mini-icon scrapbook-desk-icon",
        className: "scrap-empty-card",
        ariaLabel: String(tr("reader")),
        onAction: () => window.AISystem6Actions.handleAction("open-reader"),
      }),
    );
    drawCell(scrapTitleDisplay, "title", String(tr("untitled_scrap")));
    scrapTagsEl.replaceChildren();
    assignShowingScrapTranslation(false);
    assignScrapTranslationViewMode("original");
    updateScrapTranslationControls(null);
    renderScrapSourceInfo(null);
    renderScrapPictures(null);
    if (openScrapSourceButton) openScrapSourceButton.disabled = true;
    if (scrapBodyInput) scrapBodyInput.value = "";
    renderScrapbookPager(visibleScraps);
    updateDocMapEntryButtons();
    return;
  }

  visibleScraps.forEach((scrap) => {
    const button = document.createElement("button");
    button.type = "button";
    button.draggable = true;
    button.dataset.dragType = "scrap";
    button.dataset.id = scrap.id;
    button.dataset.projectId = String(scrap.projectId || "");
    button.className = [
      scrap.id === selectedScrapId ? "is-selected" : "",
      scrap.id && selectedScrapIds.has(scrap.id) ? "is-multi-selected" : "",
    ]
      .filter(Boolean)
      .join(" ");
    drawScrapListItem(button, scrap);
    if (typeof attachCitationJumpHandler === "function") attachCitationJumpHandler(button);
    button.classList.add(`is-source-${getScrapSourceKind(scrap)}`);
    button.addEventListener("click", (event) => {
      const wasSelected = selectedScrapId === scrap.id;
      if (event.metaKey || event.ctrlKey || event.shiftKey) {
        if (scrap.id && selectedScrapIds.has(scrap.id) && selectedScrapIds.size > 1) selectedScrapIds.delete(scrap.id);
        else if (scrap.id) selectedScrapIds.add(scrap.id);
      } else {
        selectedScrapIds.clear();
        if (scrap.id) selectedScrapIds.add(scrap.id);
      }
      assignSelectedScrapId(scrap.id || null);
      if (!wasSelected) {
        assignShowingScrapTranslation(false);
        assignScrapTranslationViewMode("original");
      }
      renderScraps();
    });
    fragment.append(button);
  });
  scrapListEl.append(fragment);

  const selected = visibleScraps.find((scrap) => scrap.id === selectedScrapId) || visibleScraps[0];
  if (selected) {
    assignSelectedScrapId(selected.id || null);
    drawCell(scrapTitleDisplay, "title", String(selected.title));
    updateScrapTranslationControls(selected);
    if (scrapBodyInput) scrapBodyInput.value = selectedScrapDisplayBody(selected);
    renderScrapTags(selected);
    renderScrapSourceInfo(selected);
    renderScrapPictures(selected);
    if (openScrapSourceButton) openScrapSourceButton.disabled = !canOpenScrapSource(selected);
  }
  renderScrapbookPager(visibleScraps, selected || null);
  updateDocMapEntryButtons();
}

export function canOpenScrapSource(scrap: ScrapRecord | null | undefined): boolean {
  const contract = sourceContractForScrap(scrap);
  return (
    (contract.kind === "readerClip" && Boolean(contract.url)) ||
    (contract.kind === "readerClip" && contract.readerKind === "fileDisk" && Boolean(contract.fileName)) ||
    (contract.kind === "documentClip" && Boolean(contract.fileId))
  );
}

// Two marks under the title: which stack the scrap is in, and whether it
// carries a translation. The keyword tags stay searchable but are not dressed
// up as the writer's own categories.
export function renderScrapTags(scrap: ScrapRecord | null | undefined): void {
  if (!scrapTagsEl) return;
  scrapTagsEl.replaceChildren();
  if (!scrap) return;
  const stack = document.createElement("span");
  stack.className = "tag";
  stack.textContent = scrapStackLabel(getScrapStack(scrap));
  scrapTagsEl.append(stack);
  if (scrapHasTranslation(scrap)) {
    const translation = document.createElement("span");
    translation.className = "tag translation-tag";
    translation.textContent = tr("translation_badge");
    translation.title = window.AISystem6Translation.formatTranslationMeta(
      scrap?.translationLanguage,
      scrap?.translationCreatedAt,
      scrap?.translationSource,
      scrap?.translationModel,
    );
    scrapTagsEl.append(translation);
  }
}

export function updateScrapTranslationControls(scrap: ScrapRecord | null | undefined): void {
  const hasTranslation = scrapHasTranslation(scrap);
  if (!hasTranslation) {
    assignShowingScrapTranslation(false);
    assignScrapTranslationViewMode("original");
  }
  if (toggleScrapTranslationButton) {
    toggleScrapTranslationButton.hidden = !hasTranslation;
    const labels: Record<string, string> = {
      original: tr("show_translation"),
      translation: tr("show_bilingual"),
      bilingual: tr("show_original"),
    };
    toggleScrapTranslationButton.textContent = labels[scrapTranslationViewMode] || tr("show_translation");
  }
  if (!scrapBodyInput) return;
  const readOnlyView = hasTranslation && scrapTranslationViewMode !== "original";
  scrapBodyInput.readOnly = readOnlyView;
  scrapBodyInput.classList.toggle("is-translation-view", readOnlyView);
  scrapBodyInput.classList.toggle("is-bilingual-view", hasTranslation && scrapTranslationViewMode === "bilingual");
}

// Where the scrap came from, as a citation: the source's own title on one line,
// then site, author, date, time range and the citation key.
export function renderScrapSourceInfo(scrap: ScrapRecord | null | undefined): void {
  if (!scrapSourceInfoEl) return;
  scrapSourceInfoEl.replaceChildren();
  scrapSourceInfoEl.removeAttribute("title");
  const line = (className: string, text: string): void => {
    const element = document.createElement("span");
    element.className = className;
    element.textContent = text;
    scrapSourceInfoEl?.append(element);
  };
  if (!scrap) {
    line("scrap-citation-meta", tr("source_no_origin"));
    return;
  }
  const contract = sourceContractForScrap(scrap);
  const source = scrap.source || {};
  const citation = sourceCitationForContextItem({
    kind: "scrap",
    id: scrap.id,
    projectId: scrap.projectId,
    tags: scrap.tags || [],
    sourceType: source.type || "",
  });
  const title = (source.title || contract.title || "") as string;
  const details = [
    source.site || contract.origin,
    source.author,
    source.date,
    contract.timeRange,
    source.page ? tr("reader_page_cite", source.page) : "",
    citation,
  ]
    .map((value) => String(value || "").trim())
    .filter((value, index, all) => value && value !== title && all.indexOf(value) === index);
  if (!title && !details.length) {
    line("scrap-citation-meta", contract.target || tr("source_saved_in_project"));
    return;
  }
  if (title) line("scrap-citation-title", title);
  if (details.length) line("scrap-citation-meta", details.join(" \u00b7 "));
  if (source.url) scrapSourceInfoEl.title = source.url;
}

export function updateSelectedScrapMetadata(): void {
  const scrap = scraps.find((item) => item.id === selectedScrapId && isInActiveProject(item));
  if (!scrap) return;
  if (scrapTranslationViewMode !== "original" && scrapHasTranslation(scrap)) return;
  scrap.body = scrapBodyInput?.value || "";
  refreshScrapMetadata(scrap);
  noteScrapChanged(scrap);
  drawCell(scrapTitleDisplay, "title", String(scrap.title));
  updateScrapTranslationControls(scrap);
  renderScrapTags(scrap);
  renderScrapSourceInfo(scrap);
  const visibleScraps = scrapbookPageScraps();
  const buttons = scrapListEl?.querySelectorAll("button") || [];
  const index = visibleScraps.indexOf(scrap);
  if (buttons[index]) {
    drawScrapListItem(buttons[index], scrap);
    if (typeof attachCitationJumpHandler === "function") attachCitationJumpHandler(buttons[index]);
  }
  window.AISystem6DeskState.saveDeskState();
}

export function toggleScrapTranslationView(): void {
  const scrap = scraps.find((item) => item.id === selectedScrapId && isInActiveProject(item));
  if (!scrapHasTranslation(scrap)) return;
  const nextMode: Record<string, string> = {
    original: "translation",
    translation: "bilingual",
    bilingual: "original",
  };
  assignScrapTranslationViewMode(nextMode[scrapTranslationViewMode] || "original");
  assignShowingScrapTranslation(scrapTranslationViewMode !== "original");
  updateScrapTranslationControls(scrap);
  if (scrapBodyInput) scrapBodyInput.value = selectedScrapDisplayBody(scrap);
}

// The chooser names the verb, so the grey reason has to follow it: "Bilingual
// .md" is unavailable for a different cause than an empty selection.
export function syncScrapMultiActionControls(): void {
  const go = document.querySelector<HTMLButtonElement>("#scrap-multi-go");
  const select = document.querySelector<HTMLSelectElement>("#scrap-multi-more");
  if (!go) return;
  const selectedCount = getSelectedScraps().length;
  const wantsBilingual = select?.value === "scrapbook-export-bilingual";
  const cannotExportBilingual = wantsBilingual && !getSelectedScraps().some(scrapHasTranslation);
  go.disabled = !selectedCount || cannotExportBilingual;
  go.dataset.balloonHelpDisabled = cannotExportBilingual
    ? "balloon_scrapbook_needs_translation"
    : "balloon_scrapbook_empty";
}

// --- Pictures and the reading proposal ---------------------------------------------

export function renderScrapPictures(scrap: ScrapRecord | null | undefined): void {
  const strip = document.getElementById("scrap-pictures");
  const note = document.getElementById("scrap-unindexed-note");
  const readButton = document.getElementById("read-scrap-picture") as HTMLButtonElement | null;
  const pictures = scrapPictures(scrap);
  if (strip) {
    strip.classList.toggle("is-hidden", !pictures.length);
    strip.replaceChildren();
    pictures.forEach((picture: { alt?: string; name?: string }) => {
      const thumb = document.createElement("img");
      thumb.className = "scrap-picture-thumb";
      thumb.src = imageAttachmentVisionDataUrl(picture);
      thumb.alt = picture.alt || picture.name || "";
      strip.append(thumb);
    });
  }
  if (note) note.classList.toggle("is-hidden", !scrapIsPictureOnly(scrap));
  if (readButton) readButton.disabled = !pictures.length;
  renderScrapReadingProposal();
}

export function renderScrapReadingProposal(): void {
  const panel = document.getElementById("scrap-reading-proposal");
  const output = document.getElementById("scrap-reading-proposal-text");
  if (!panel || !output) return;
  const active = scrapReadingProposal && scrapReadingProposal.scrapId === selectedScrapId ? scrapReadingProposal : null;
  panel.classList.toggle("is-hidden", !active);
  output.textContent = active ? active.text : "";
  // One content primary: Keep Reading while a proposal is up; otherwise Insert.
  const keep = panel.querySelector<HTMLElement>('[data-action="scrapbook-keep-reading"]');
  const insert = document.getElementById("insert-scrap");
  const ask = document.getElementById("scrapbook-ask-button");
  keep?.classList.toggle("default", Boolean(active));
  insert?.classList.toggle("default", !active);
  ask?.classList.toggle("default", false);
}

// --- Mount, wiring and the command table --------------------------------------------

let scrapbookMounted = false;

export function mountScrapbookRuntime(): boolean {
  if (scrapbookMounted) return true;
  scrapbookMounted = true;
  scrapbookAskForm?.addEventListener("submit", (event) => askScrapbookQuestion(event));
  registerAskBarSource("scrapbook", describeScrapbookAskScope);
  toggleScrapTranslationButton?.addEventListener("click", toggleScrapTranslationView);
  document.querySelector("#scrap-multi-go")?.addEventListener("click", runScrapMultiAction);
  document.querySelector("#scrap-multi-more")?.addEventListener("change", syncScrapMultiActionControls);
  const filter = document.getElementById("scrap-filter") as HTMLInputElement | null;
  filter?.addEventListener("input", () => setScrapFilter(filter.value));
  filter?.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && filter.value) {
      event.preventDefault();
      filter.value = "";
      setScrapFilter("");
    }
  });
  return true;
}

let scrapbookWired = false;

export function wireScrapbookWindow(): void {
  if (scrapbookWired) return;
  scrapbookWired = true;
  scrapBodyInput?.addEventListener("input", updateSelectedScrapMetadata);
  scrapStackSelect?.addEventListener("change", () => {
    assignSelectedScrapStack(scrapStackSelect.value || "all");
    selectedScrapIds.clear();
    renderScraps();
  });
}

function scrapbookIsFront(): boolean {
  return document.querySelector<HTMLElement>(".window.is-active")?.dataset.window === "scrapbook";
}

function scrapbookControlReady(selector: string): boolean {
  const control = document.querySelector<HTMLElement & { disabled?: boolean; hidden?: boolean }>(selector);
  return Boolean(control) && !control?.disabled && !control?.hidden;
}

const scrapbookCommandState: Record<string, () => boolean> = {
  "open-scrapbook": () => true,
  "scrapbook-open-source": () => scrapbookControlReady("#open-scrap-source"),
  "scrapbook-page-previous": () => canMoveScrapbookPage(-1),
  "scrapbook-page-next": () => canMoveScrapbookPage(1),
  "scrapbook-keep-reading": () => Boolean(scrapReadingProposal),
  "scrapbook-discard-reading": () => Boolean(scrapReadingProposal),
  "scrapbook-toggle-translation": () => scrapbookControlReady("#toggle-scrap-translation"),
  "scrapbook-insert": () => scrapbookControlReady("#insert-scrap"),
  "scrapbook-attach": () => getSelectedScraps().length > 0,
  "scrapbook-send-question": () => getSelectedScraps().length > 0,
  "scrapbook-outline": () => getSelectedScraps().length > 0,
  "scrapbook-export-bilingual": () => getSelectedScraps().some(scrapHasTranslation),
  "scrapbook-delete": () => scrapbookControlReady("#delete-scrap"),
  "focus-scrapbook-question": () => getSelectedScraps().length > 0,
};

export function scrapbookCommandAvailability(action: string): { available: boolean; reason: string } {
  const name = String(action || "");
  if (name === "open-scrapbook") return { available: true, reason: "" };
  if (!scrapbookIsFront()) return { available: false, reason: "scrapbook_needs_window" };
  if (scrapbookCommandState[name]?.() === true) return { available: true, reason: "" };
  if (name === "scrapbook-keep-reading" || name === "scrapbook-discard-reading") {
    return { available: false, reason: "scrapbook_no_reading" };
  }
  if (name === "focus-scrapbook-question") return { available: false, reason: "scrapbook_no_selection" };
  if (name === "scrapbook-page-previous" || name === "scrapbook-page-next") {
    return { available: false, reason: "scrapbook_no_page" };
  }
  if (scrapbookCommandState[name]) return { available: false, reason: "scrapbook_nothing_selected" };
  return { available: true, reason: "" };
}

const scrapbookCommands: Array<[string, () => unknown]> = [
  ["open-scrapbook", () => window.AISystem6WindowManager.openWindow("scrapbook")],
  ["scrapbook-open-source", () => openSelectedScrapSourceInReader()],
  ["scrapbook-page-previous", showPreviousScrapbookPage],
  ["scrapbook-page-next", showNextScrapbookPage],
  ["scrapbook-keep-reading", () => keepScrapReadingProposal()],
  ["scrapbook-discard-reading", () => discardScrapReadingProposal()],
  ["scrapbook-toggle-translation", toggleScrapTranslationView],
  ["scrapbook-insert", insertScrapIntoPrompt],
  ["scrapbook-attach", toggleClipAttachment],
  ["scrapbook-send-question", sendSelectedScrapsToQuestionSheet],
  ["scrapbook-outline", outlineSelectedScraps],
  ["scrapbook-export-bilingual", () => downloadSelectedScrapsBilingualMarkdown()],
  ["scrapbook-delete", deleteSelectedScrap],
  ["focus-scrapbook-question", () => scrapbookQuestionInput?.focus()],
];

// --- The names the classic desk calls -------------------------------------------------

const scrapbookWindow = {
  selectedScrapDisplayBody,
  syncScrapSelection,
  describeScrapbookAskScope,
  setScrapFilter,
  canMoveScrapbookPage,
  moveScrapbookPage,
  showPreviousScrapbookPage,
  showNextScrapbookPage,
  renderScrapbookPager,
  renderScraps,
  canOpenScrapSource,
  renderScrapTags,
  updateScrapTranslationControls,
  renderScrapSourceInfo,
  updateSelectedScrapMetadata,
  toggleScrapTranslationView,
  syncScrapMultiActionControls,
  renderScrapPictures,
  renderScrapReadingProposal,
  mountScrapbookRuntime,
  wireScrapbookWindow,
  scrapbookCommandAvailability,
} as const;

export type ScrapbookWindowApi = typeof scrapbookWindow;

export function installScrapbookWindow(): void {
  Object.assign(window, scrapbookWindow);
  window.AISystem6Runtime?.registerApplication({
    id: "scrapbook",
    windowName: "scrapbook",
    mount: mountScrapbookRuntime,
    restore: () => mountScrapbookRuntime(),
    commands: Object.fromEntries(
      scrapbookCommands.map(([action, handler]) => [
        action,
        {
          handler,
          isAvailable: () => scrapbookCommandAvailability(action).available,
          unavailableReason: () => scrapbookCommandAvailability(action).reason,
        },
      ]),
    ),
  } as never);
}
