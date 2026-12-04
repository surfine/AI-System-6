// The DocMap empty note: the project-disk-empty island's shell written by the
// window for the idle, pending and failed states. Pure; the tree's data-action
// stays the desk's action delegation key.

export interface DocMapEmptyNoteViewProps {
  message: string;
  actionLabel?: string | undefined;
  action?: string | undefined;
}

export function DocMapEmptyNoteView({ message, actionLabel = "", action = "" }: DocMapEmptyNoteViewProps) {
  return (
    <div class="empty-folder-note" data-empty-next="1">
      <p>{message}</p>
      {actionLabel ? (
        <button type="button" class="btn default" data-action={action}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

// The picked branch's strip under the canvas: its copy (title and anchor text,
// filled by the window as the pick changes) and the three branch commands
// (labelled by the window). Pure; the window owns the strip element, its
// click delegation and the words.
export function DocMapNodeStripView() {
  return (
    <>
      <div class="docmap-node-strip-copy">
        <strong />
        <span />
      </div>
      <div class="button-row docmap-node-strip-actions">
        <button class="btn" type="button" data-docmap-node-command="ask" />
        <button class="btn" type="button" data-docmap-node-command="outline" />
        <button class="btn" type="button" data-docmap-node-command="question" />
      </div>
    </>
  );
}
