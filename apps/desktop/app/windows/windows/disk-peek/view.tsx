// Disk Peek's rail, pure functions of their props: the tab list of what the
// disk holds and the facts beneath it. The window resolves the words and passes
// them in; these components only draw the classic markup, so the stylesheet and
// every appearance read it unchanged.
//
// The list element (#disk-peek-docs) and the description list
// (#disk-peek-facts) are the shell's; the window draws these rows into them
// (window.ts), so a view never owns the slot.

/** One stop of the route the disk left something at. */
export interface DiskPeekDocRow {
  id: string;
  label: string;
}

/** One fact about the disk (when it came out, how long it is, how many scraps). */
export type DiskPeekFactRow = readonly [term: string, value: string];

export function DiskPeekDocsView({ docs, selected }: { docs: readonly DiskPeekDocRow[]; selected: string }) {
  return (
    <>
      {docs.map((doc) => {
        const isSelected = doc.id === selected;
        return (
          <button
            key={doc.id}
            type="button"
            class={isSelected ? "disk-peek-doc is-selected" : "disk-peek-doc"}
            role="tab"
            data-disk-peek-doc={doc.id}
            aria-selected={isSelected ? "true" : "false"}
          >
            <span class="mini-icon doc-icon" aria-hidden="true" />
            <span>{doc.label}</span>
          </button>
        );
      })}
    </>
  );
}

export function DiskPeekFactsView({ rows }: { rows: ReadonlyArray<DiskPeekFactRow> }) {
  return <>{rows.map(([term, value]) => [<dt key={`t:${term}`}>{term}</dt>, <dd key={`d:${term}`}>{value}</dd>])}</>;
}
