// Project CD's one row view: the icon, the title and the time / size line, in
// the button the Finder drag system reads (drag type, id, project id and the
// Project CD item id). Pure; selection and opening stay with the window.

export interface ProjectCdItemViewProps {
  id: string;
  projectId: string;
  selected: boolean;
  title: string;
  hint: string;
  metaHtml: string;
  onClick: (event: MouseEvent & { currentTarget: HTMLButtonElement }) => void;
  onDblClick: () => void;
}

export function ProjectCdItemView({
  id,
  projectId,
  selected,
  title,
  hint,
  metaHtml,
  onClick,
  onDblClick,
}: ProjectCdItemViewProps) {
  return (
    <button
      type="button"
      draggable
      data-drag-type="project-cd-item"
      data-id={id}
      data-project-id={projectId}
      data-project-cd-item-id={id}
      class={`finder-item export-item${selected ? " is-selected" : ""}`}
      title={hint}
      onClick={onClick}
      onDblClick={onDblClick}
    >
      <span class="mini-icon doc-icon" />
      <span>{title}</span>
      <small dangerouslySetInnerHTML={{ __html: metaHtml }} />
    </button>
  );
}
