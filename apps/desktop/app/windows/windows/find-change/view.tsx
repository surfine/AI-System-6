// Find / Change's two drawn parts: the line that names the surface the next
// press will act on, and the empty note shown when no writing surface is open.
// The Find and Change fields are typing surfaces and are not drawn here.

import { ProjectDiskEmpty } from "../../islands/project-disk-empty.tsx";
import { StatusCell } from "../../islands/status-cell.tsx";

export function FindChangeTargetView({ text }: { text: string }) {
  return <StatusCell text={text} />;
}

export interface FindChangeEmptyViewProps {
  message: string;
  actionLabel: string;
}

export function FindChangeEmptyView({ message, actionLabel }: FindChangeEmptyViewProps) {
  return (
    <ProjectDiskEmpty
      message={message}
      actionLabel={actionLabel}
      action="open-teachtext"
      className="empty-folder-note empty-next-note find-change-empty-next"
    />
  );
}
