// The Question Sheet window's Preact view: the photo strip
// (#question-sheet-photos), photographed notes beside the sheet. Pure: one
// thumbnail per photo in the markup the classic builder made, and a removal
// handed back. The window (window.ts) decides which photos and what removing
// one does. The card deck is not drawn here: every card is a textarea, a
// typing surface (IME ruling 2026-11-17), so the deck stays string markup the
// window writes itself (owner ruling 2026-11-20: the cards stay classic).

export interface QuestionSheetPhoto {
  id: string;
  src: string;
  alt: string;
  name: string;
}

export interface QuestionSheetPhotosProps {
  photos: readonly QuestionSheetPhoto[];
  removeLabel: string;
  remove(id: string): void;
}

export function QuestionSheetPhotos({ photos, removeLabel, remove }: QuestionSheetPhotosProps) {
  return (
    <>
      {photos.map((photo) => (
        <span key={photo.id} class="question-sheet-photo">
          <img class="question-sheet-photo-thumb" src={photo.src} alt={photo.alt} />
          <span class="question-sheet-photo-name">{photo.name}</span>
          <button class="btn mini-btn question-sheet-photo-remove" type="button" onClick={() => remove(photo.id)}>
            {removeLabel}
          </button>
        </span>
      ))}
    </>
  );
}
