// The paper's two plain drawings, shared by every Quick Draft view that writes
// the lightroom paper (#quick-draft-preview): the empty note and the reading
// wrapper around rendered Markdown.
//
// Pure: props in, the classic markup out. The Markdown itself is the
// renderer's string (markdownToSystemHtml) and stays one: ReadingView puts it
// inside the wrapper as the classic template did.

export function EmptyFolderNote({ message }: { message: string }) {
  return <p class="empty-folder-note">{message || null}</p>;
}

export function ReadingView({ markdownHtml }: { markdownHtml: string }) {
  return <div class="quick-draft-reading" dangerouslySetInnerHTML={{ __html: markdownHtml }} />;
}
