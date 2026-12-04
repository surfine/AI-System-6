// The Question Sheet window, whole: its two views (the page and the card
// deck) and which one shows, the photo strip, its status cell, the card
// commit and opening the window (stack plan P3; method in
// internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// What it does not own, and why it stays classic:
//   - the sheet text (#question-sheet-body) and every card body: typing
//     surfaces, never drawn or written by Preact (IME ruling 2026-11-17). The
//     deck is string markup this file writes (owner ruling 2026-11-20: the
//     cards stay classic);
//   - the sheet's grammar and prompt layer, and which photos belong to it
//     (core/question-sheet.js: QUESTION_SHEET_*, getQuestionSheetPhotos,
//     questionSheetCardsFromMarkdown, ...): Outline Claim, DocMap and
//     translation read them too, and the boot bundle needs them;
//   - the route: advanceQuestionSheetToOutline, insertQuestionTemplate, the
//     record sync and linkedManuscriptTitle (writing-flow.js), shared with the
//     other writing windows.
//
// The photo commands are reached before this bundle loads (a drop on the
// sheet, the Add Photo command): config.js installs Writing Flow stubs for
// them, which load the route and then call the names installed here.
//
// No signals: the view choice is a project field (questionSheetView), the
// deck a reading of the sheet, both repainted by renderPipeline as before.

import { h } from "preact";
import { openTransientFilePicker, questionCountEl, questionManuscriptTitleEl, questionSheetBodyInput, questionSheetPreviewEl } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import {
  buildImageAttachments,
  IMAGE_ATTACHMENT_ACCEPT,
  imageAttachmentVisionDataUrl,
  imageFilesFromList,
  removeImageAttachment,
  saveImageAttachments,
} from "../../../core/image-attachments.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import {
  getQuestionSheetPhotos,
  QUESTION_SHEET_PHOTO_LIMIT,
  QUESTION_SHEET_PHOTO_SURFACE,
  questionSheetCardsFromMarkdown,
} from "../../../core/question-sheet.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import { getActiveProject } from "../../../features/project-disk.ts";
import { StatusCell } from "../../islands/status-cell.tsx";
import { drawInto } from "../../slot.ts";
import {
  type QuestionSheetCard,
  questionSheetCardMarkup,
  questionSheetCellText,
  questionSheetMarkdownKeepingAuthorText,
} from "./model.ts";
import { QuestionSheetPhotos } from "./view.tsx";

// --- Status cells -------------------------------------------------------------------

// The count cell: how many questions, and the sheet's first gap; with no
// project, an empty count.
export function updateQuestionSheetCount(project: ProjectRecord | null = getActiveProject()): void {
  if (!questionCountEl) return;
  const text = project ? questionSheetCellText(project.questionSheet || "") : String(tr("questions_count", 0));
  drawInto(questionCountEl, "questionSheet:count", h(StatusCell, { text }));
}

export function updateQuestionSheetManuscriptTitle(project: ProjectRecord | null = getActiveProject()): void {
  if (!questionManuscriptTitleEl) return;
  drawInto(
    questionManuscriptTitleEl,
    "questionSheet:title",
    h(StatusCell, { text: String(window.linkedManuscriptTitle(project)) }),
  );
}

// --- The page and the card deck ---------------------------------------------------
//
// The Question Sheet as a card deck: twelve cards over the same eleven
// sections plus the unnamed dump card, never a second store. Persisted per
// project -- a writer working across several projects may find one suits a
// quick note-heavy project and the other a longer one.

export function questionSheetCardsEl(): HTMLElement | null {
  return document.getElementById("question-sheet-cards");
}

export function questionSheetCardsIsOpen(): boolean {
  const cards = questionSheetCardsEl();
  return Boolean(cards && !cards.classList.contains("is-hidden"));
}

export function applyQuestionSheetView(project: ProjectRecord | null = getActiveProject()): void {
  const cards = questionSheetCardsEl();
  if (!cards || !questionSheetBodyInput) return;
  const wantCards = project?.questionSheetView === "cards";

  if (wantCards) {
    if (questionSheetPreviewEl && !questionSheetPreviewEl.classList.contains("is-hidden")) {
      window.toggleTeachTextSurfacePreview("questionSheet");
    }
    renderQuestionSheetCards(project);
  }
  cards.classList.toggle("is-hidden", !wantCards);
  const shell = questionSheetBodyInput.closest(".mde-surface") || questionSheetBodyInput;
  shell.classList.toggle("is-hidden", wantCards);
}

export function setQuestionSheetView(mode: unknown): void {
  const project = getActiveProject();
  if (!project) return;
  const next = mode === "cards" ? "cards" : "page";
  if (project.questionSheetView === next) return;
  project.questionSheetView = next;
  project.updatedAt = new Date().toISOString();
  applyQuestionSheetView(project);
  window.AISystem6DeskState.saveDeskState();
  if (typeof updateMenuState === "function") updateMenuState();
  setStatus(next === "cards" ? tr("question_sheet_view_cards_active") : tr("question_sheet_view_page_active"));
}

export function renderQuestionSheetCards(project: ProjectRecord | null = getActiveProject()): void {
  const host = questionSheetCardsEl();
  if (!host) return;
  const cards: QuestionSheetCard[] = questionSheetCardsFromMarkdown(
    project?.questionSheet || "",
  ) as QuestionSheetCard[];
  host.innerHTML = cards.map(questionSheetCardMarkup).join("");
}

// One card changed: rebuild the whole document from all twelve, write it back
// through the same textarea savePipelineData already reads, and save. The
// deck holds no state of its own once the input leaves the field.
export function commitQuestionSheetCardEdit(): void {
  const host = questionSheetCardsEl();
  const project = getActiveProject();
  if (!host || !project || !questionSheetBodyInput) return;

  const cards = Array.from(host.querySelectorAll<HTMLTextAreaElement>("[data-qs-card-body]")).map((el) => ({
    key: String(el.dataset.qsCardBody || ""),
    body: el.value,
  }));
  questionSheetBodyInput.value = questionSheetMarkdownKeepingAuthorText(cards, project.questionSheet || "");
  if (typeof window.AISystem6WritingFlow?.noteWritingSurfaceEdit === "function")
    window.AISystem6WritingFlow.noteWritingSurfaceEdit("questionSheet");
  window.AISystem6WritingFlow.savePipelineData();
  window.AISystem6WritingFlow.refreshTeachTextSurfacePreview("questionSheet");
}

let questionSheetCardsWired = false;
export function wireQuestionSheetCards(): void {
  if (questionSheetCardsWired) return;
  const host = questionSheetCardsEl();
  if (!host) return;
  questionSheetCardsWired = true;
  host.addEventListener("input", (event) => {
    if ((event.target as Element | null)?.closest?.("[data-qs-card-body]")) commitQuestionSheetCardEdit();
  });
}

// --- Photographed input -------------------------------------------------------------
//
// The Question Sheet asks for the messy human material before prose: real
// questions, raw notes, objections. A photograph of a scribbled page is the
// messiest and most human of those. Photos are raw input, not an AI-written
// section: they ride along with the Organize pass so the model can read what
// the writer scribbled, and the sheet's own sections stay exactly as they were.

export function renderQuestionSheetPhotos(): void {
  const strip = document.getElementById("question-sheet-photos");
  if (!strip) return;
  const photos = getQuestionSheetPhotos();
  strip.classList.toggle("is-hidden", !photos.length);
  drawInto(
    strip,
    "questionSheet:photos",
    h(QuestionSheetPhotos, {
      photos: photos.map((photo) => ({
        id: String(photo.id),
        src: String(imageAttachmentVisionDataUrl(photo) || ""),
        alt: String(photo.alt || photo.name || ""),
        name: String(photo.name || ""),
      })),
      removeLabel: String(tr("remove")),
      remove: (id: string) => removeQuestionSheetPhoto(id),
    }),
  );
}

export async function addQuestionSheetPhotoFiles(files: ArrayLike<File>): Promise<void> {
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }
  const incoming = imageFilesFromList(files);
  if (!incoming.length) return;

  const openSlots = Math.max(0, QUESTION_SHEET_PHOTO_LIMIT - getQuestionSheetPhotos().length);
  if (!openSlots) {
    setStatus(tr("question_sheet_photo_limit", QUESTION_SHEET_PHOTO_LIMIT));
    return;
  }

  const built = await buildImageAttachments(incoming.slice(0, openSlots), {
    projectId: project.id,
    surface: QUESTION_SHEET_PHOTO_SURFACE,
    limit: openSlots,
  });
  if (!built.length) return;
  saveImageAttachments(built);
  project.updatedAt = new Date().toISOString();
  renderQuestionSheetPhotos();
  setStatus(
    incoming.length > built.length
      ? tr("question_sheet_photo_limit", QUESTION_SHEET_PHOTO_LIMIT)
      : tr("question_sheet_photos_added", built.length),
  );
  window.AISystem6DeskState.saveDeskState();
}

export function addQuestionSheetPhotos(): void {
  if (typeof openTransientFilePicker !== "function") return;
  // One Choose-button picker, no permanent file input in the markup.
  openTransientFilePicker({
    accept: IMAGE_ATTACHMENT_ACCEPT,
    multiple: true,
    onSelect: (files) => addQuestionSheetPhotoFiles(files),
  });
}

export function removeQuestionSheetPhoto(id: string): void {
  if (!removeImageAttachment(id)) return;
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  if (project) project.updatedAt = new Date().toISOString();
  renderQuestionSheetPhotos();
  setStatus(tr("question_sheet_photo_removed"));
  window.AISystem6DeskState.saveDeskState();
}

// --- Opening the window --------------------------------------------------------------

export function openQuestionSheetSurface(): void {
  const project = window.ensureTeachTextSurfaceProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  window.AISystem6WritingFlow.renderPipeline();
  window.AISystem6WindowManager.openWindow("questionSheet");
  requestAnimationFrame(() => questionSheetBodyInput?.focus());
}

// --- The names the classic desk calls ------------------------------------------

const questionSheetWindow = {
  questionSheetCellText,
  updateQuestionSheetCount,
  updateQuestionSheetManuscriptTitle,
  questionSheetCardsEl,
  questionSheetCardsIsOpen,
  applyQuestionSheetView,
  setQuestionSheetView,
  renderQuestionSheetCards,
  commitQuestionSheetCardEdit,
  wireQuestionSheetCards,
  renderQuestionSheetPhotos,
  addQuestionSheetPhotoFiles,
  addQuestionSheetPhotos,
  removeQuestionSheetPhoto,
  openQuestionSheetSurface,
} as const;

export type QuestionSheetWindowApi = typeof questionSheetWindow;

export function installQuestionSheetWindow(): void {
  Object.assign(window, questionSheetWindow);
}

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    updateQuestionSheetManuscriptTitle: typeof updateQuestionSheetManuscriptTitle;
  }
}
