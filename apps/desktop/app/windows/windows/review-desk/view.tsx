// The Review Desk window's Preact views: the lens chrome's words (title,
// hint, the follow-up line of the empty note), the desk bar's cells, and the
// hidden section picker's options. Pure: props in, the classic markup out.
//
// What is not drawn here: the review body (#review-desk-body), the writer's
// typing surface in this window (IME ruling 2026-11-17), and the result
// panels' content, which is the shared Markdown renderer's output (the same
// reason TeachText's preview is not a component). The window writes both.

export interface ReviewTextCellProps {
  text: string;
}

// One cell of window chrome: the words, and nothing else. The element, its
// data-i18n key, its classes and its place in the window stay with window.ts.
export function ReviewTextCell({ text }: ReviewTextCellProps) {
  return <>{text}</>;
}

export interface ReviewSectionOption {
  value: string;
  label: string;
}

export interface ReviewSectionOptionsProps {
  options: readonly ReviewSectionOption[];
}

// The Review Desk's hidden section picker (#review-section-source): one option
// per manuscript section. The select itself, its value and its disabled state
// are the window's.
export function ReviewSectionOptions({ options }: ReviewSectionOptionsProps) {
  return (
    <>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </>
  );
}
