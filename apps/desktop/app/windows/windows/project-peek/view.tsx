// Project Peek's two lists, pure functions of their props: the rows of one
// peeked disk, and the overview's rows of every disk. The window resolves the
// strings (names, kinds, counts, the one thing still missing) and passes them
// in; these components only draw the classic markup.
//
// The list element (#project-peek-list) is the shell's; the window draws these
// rows into it (window.ts), so a view never owns the slot.

/** One durable thing filed in the peeked disk. */
export interface PeekFileRow {
  id: string;
  name: string;
  kindLabel: string;
  current: boolean;
  /** The darkroom mark's words; "" means the document has no record. */
  darkroom: string;
}

/** One disk in the overview. */
export interface ProjectOverviewRow {
  id: string;
  name: string;
  items: string;
  /** "mounted here" words; "" means this is not the disk being worked in. */
  mounted: string;
  next: string;
}

export function ProjectPeekFilesView({ rows }: { rows: readonly PeekFileRow[] }) {
  return (
    <>
      {rows.map((row) => (
        <li>
          <button
            type="button"
            class={`project-peek-row${row.current ? " is-current" : ""}`}
            data-peek-file={row.id}
            aria-current={row.current ? "true" : undefined}
          >
            <b>{row.name}</b>
            <small>{row.kindLabel}</small>
            {row.darkroom ? <small class="project-peek-darkroom">{row.darkroom}</small> : null}
          </button>
        </li>
      ))}
    </>
  );
}

export function ProjectOverviewView({ rows }: { rows: readonly ProjectOverviewRow[] }) {
  return (
    <>
      {rows.map((row) => (
        <li>
          <button type="button" class="project-peek-row" data-peek-project={row.id}>
            <b>{row.name}</b>
            <small>{row.items}</small>
            {row.mounted ? <small class="project-peek-mounted">{row.mounted}</small> : null}
            <small class="project-peek-next">{row.next}</small>
          </button>
        </li>
      ))}
    </>
  );
}
