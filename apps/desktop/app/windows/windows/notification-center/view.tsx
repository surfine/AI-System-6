// The Notification Center's list: one row per desk-wide message (its text,
// its state and time, and the button back to where it points), or the empty
// note. Pure: the window resolves every string through the desk's own
// renderers (the message key in the current language, the action label, the
// state label and the time) and hands them in; the way back stays classic
// (openSystemNotification), reached through onOpen.

export interface NotificationRow {
  id: string;
  state: string;
  message: string;
  meta: string;
  action: string | null;
}

export interface NotificationListViewProps {
  rows: readonly NotificationRow[];
  emptyText: string;
  onOpen: (id: string) => void;
}

export function NotificationListView({ rows, emptyText, onOpen }: NotificationListViewProps) {
  if (!rows.length) return <div class="notification-empty">{emptyText}</div>;
  return (
    <>
      {rows.map((row) => (
        <div key={row.id} class="notification-item" data-state={row.state || undefined}>
          <div class="notification-item-body">
            <b>{row.message}</b>
            <small>{row.meta}</small>
          </div>
          {row.action === null ? null : (
            <button class="btn mini-btn notification-open-button" type="button" onClick={() => onOpen(row.id)}>
              {row.action}
            </button>
          )}
        </div>
      ))}
    </>
  );
}
