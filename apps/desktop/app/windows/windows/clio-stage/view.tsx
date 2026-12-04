// ClioStage's prompter labels as Preact views (P4 pre, lane 2). Pure: props in,
// the classic markup out. The cue view (renderClioStageCue in window.ts) builds
// its asides itself and draws only their labels here.
//
// Not drawn here, on purpose: the page on the stage is the deck runtime's
// printed page in a shadow root, and its blocks become editable in place
// (contenteditable, template §4); the document view, the speaker notes and the
// proposal sheets are the shared Markdown renderer's output
// (markdownToSystemHtml). Those stay the markup their owners produce.

/** "Next slide" over the next page's title (or the end of the deck). */
export function ClioStageCueNext({ label, title }: { label: string; title: string }) {
  return (
    <>
      <span>{label || null}</span>
      <strong>{title || null}</strong>
    </>
  );
}

/** The heading of the speaker notes aside. */
export function ClioStageCueNotesLabel({ label }: { label: string }) {
  return <span>{label || null}</span>;
}
