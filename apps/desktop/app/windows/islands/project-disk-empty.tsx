// Empty next-step note used across desk windows (Project Disk, File Floppy,
// Trash, Import, Time Machine reader, Context Panel, Find/Change, Clio Stage…).
// The window keeps which case applies and what the optional buttons do; this
// draws the shared empty-folder-note shell.

export interface ProjectDiskEmptyProps {
  message: string;
  actionLabel?: string;
  action?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  secondaryAction?: string;
  onSecondary?: () => void;
  className?: string;
  buttonClassName?: string;
  secondaryButtonClassName?: string;
}

export function ProjectDiskEmpty({
  message,
  actionLabel = "",
  action = "",
  onAction,
  secondaryLabel = "",
  secondaryAction = "",
  onSecondary,
  className = "empty-folder-note empty-next-note project-disk-empty-next",
  buttonClassName = "btn default",
  secondaryButtonClassName = "btn",
}: ProjectDiskEmptyProps) {
  return (
    <div class={className} data-empty-next="1">
      <p>{message}</p>
      {actionLabel ? (
        <button type="button" class={buttonClassName} data-action={action || undefined} onClick={() => onAction?.()}>
          {actionLabel}
        </button>
      ) : null}
      {secondaryLabel ? (
        <button
          type="button"
          class={secondaryButtonClassName}
          data-action={secondaryAction || undefined}
          onClick={() => onSecondary?.()}
        >
          {secondaryLabel}
        </button>
      ) : null}
    </div>
  );
}
