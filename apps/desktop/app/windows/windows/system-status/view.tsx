// System Status: the two panels the window draws after its static markup, the
// assistant activity row and the recent runs list. Pure: every string is
// resolved by the window and comes in as a prop.

export interface AssistantActivityAction {
  text: string;
  onClick: () => void;
}

export interface AssistantActivityViewProps {
  title: string;
  stateName: string;
  labelKey: string;
  label: string;
  runId: string | undefined;
  cancel: AssistantActivityAction | null;
  front: AssistantActivityAction | null;
}

export function AssistantActivityView({
  title,
  stateName,
  labelKey,
  label,
  runId,
  cancel,
  front,
}: AssistantActivityViewProps) {
  return (
    <>
      <b key={title} data-i18n="assistant_activity_label">
        {title}
      </b>
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: preserve the classic row's accessible label */}
      <div
        class="assistant-activity-row"
        data-assistant-state={stateName}
        data-run-state={stateName}
        data-activity={labelKey}
        data-activity-run-id={runId}
        aria-label={label}
      >
        <span class="assistant-activity-label">{label}</span>
        {cancel ? (
          <button type="button" class="btn mini-btn" onClick={cancel.onClick}>
            {cancel.text}
          </button>
        ) : null}
        {front ? (
          <button type="button" class="btn mini-btn" onClick={front.onClick}>
            {front.text}
          </button>
        ) : null}
      </div>
    </>
  );
}

export interface RecentRunRow {
  id: string;
  text: string;
  onOpen: () => void;
}

export interface RecentRunsViewProps {
  title: string;
  emptyText: string;
  rows: RecentRunRow[];
}

export function RecentRunsView({ title, emptyText, rows }: RecentRunsViewProps) {
  return (
    <>
      <b key={title} data-i18n="recent_runs">
        {title}
      </b>
      {rows.length ? (
        <ol class="system-recent-runs-list">
          {rows.map((row) => (
            <li>
              <button type="button" class="system-recent-run" data-receipt-id={row.id} onClick={row.onOpen}>
                {row.text}
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p class="hint">{emptyText}</p>
      )}
    </>
  );
}
