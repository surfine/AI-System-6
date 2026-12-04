// Time Machine's one view: the note that stands in for a page in Reading View
// when there is no extractable text. Pure: the window resolves the words and
// the action id, and the classic markup's escaping is now the component's own
// text (the attribute stays the id the desk's action delegation reads).

export interface TimeMachineEmptyReaderViewProps {
  message: string;
  actionLabel?: string | undefined;
  action?: string | undefined;
}

export function TimeMachineEmptyReaderView({
  message,
  actionLabel = "",
  action = "",
}: TimeMachineEmptyReaderViewProps) {
  return (
    <div class="empty-folder-note empty-next-note time-machine-reader-empty" data-empty-next="1">
      <p>{message}</p>
      {actionLabel ? (
        <button type="button" class="btn default" data-action={action}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
