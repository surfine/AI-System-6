// The Reader window's Preact views: the note that stands in for a page when
// nothing readable is open, and the one text cell it uses for its status and
// URL. Pure: props in, the classic markup out.
//
// What is not drawn here: the page itself (#reader-content's article) and its
// figures -- the shared Markdown renderer's output and the reading model in
// features/reader.js, written by the window exactly as before, like every
// preview on the desk. The source rail is the shared TDI rail
// (renderTdiTabStrip); the window hands it the tabs and the host of gestures.

import { StatusCell } from "../../islands/status-cell.tsx";

export interface ReaderNoteProps {
  /** What the pane says instead of a page. */
  message: string;
}

// The projectDiskEmpty island's shell with this window's one note: a
// .empty-folder-note div. The pane keeps no action buttons of its own.
export function ReaderNote({ message }: ReaderNoteProps) {
  return (
    <div class="empty-folder-note" data-empty-next="1">
      <p>{message}</p>
    </div>
  );
}

export interface ReaderTextCellProps {
  text: string;
}

/** One status/URL cell's words; the cell and its dataset stay with window.ts. */
export function ReaderTextCell({ text }: ReaderTextCellProps) {
  return <StatusCell text={text} />;
}
