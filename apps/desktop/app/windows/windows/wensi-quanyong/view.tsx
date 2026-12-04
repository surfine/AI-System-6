// 文思泉涌's article library (the list column). Pure: props in, the classic
// markup out. The window resolves the site, the type groups, the filter, the
// selection and every label; the column's delegated click listener on the
// list host stays the window's.
//
// Not drawn here: the writing surface (the textarea / editor host, a typing
// surface under the IME ruling 2026-11-17), which window.ts owns.

export interface WensiArticleRow {
  type: string;
  path: string;
  title: string;
  date: string;
  status: string;
  statusLabel: string;
  dirtyTitle: string;
  dirty: boolean;
  selected: boolean;
}

export interface WensiListGroup {
  typeId: string;
  label: string;
  // A group whose listing failed says why instead of listing rows.
  error: string;
  rows: readonly WensiArticleRow[];
  emptyLabel: string;
}

export interface WensiListViewProps {
  // "none": no site; "collections": the site holds only collections.
  kind: "none" | "collections" | "groups";
  collectionsNote: string;
  groups: readonly WensiListGroup[];
}

function ArticleRow({ row }: { row: WensiArticleRow }) {
  return (
    <button
      type="button"
      class={`wensi-row${row.selected ? " is-selected" : ""}`}
      data-wensi-type={row.type}
      data-wensi-path={row.path}
      aria-current={row.selected ? "true" : "false"}
    >
      <span class="wensi-row-title">{row.title}</span>
      <span class="wensi-row-meta">
        <time>{row.date}</time>
        <span class={`wensi-status is-${row.status}`}>{row.statusLabel}</span>
        {row.dirty ? (
          <span class="wensi-dirty" title={row.dirtyTitle}>
            ●
          </span>
        ) : null}
      </span>
    </button>
  );
}

export function WensiListView({ kind, collectionsNote, groups }: WensiListViewProps) {
  if (kind === "none") return null;
  if (kind === "collections") return <p class="wensi-group-empty">{collectionsNote}</p>;
  return (
    <>
      {groups.map((group) => (
        <section key={group.typeId} class="wensi-group" data-wensi-group={group.typeId}>
          <h3>{group.label}</h3>
          {group.error ? (
            <p class="wensi-group-error">{group.error}</p>
          ) : group.rows.length ? (
            group.rows.map((row) => <ArticleRow key={`${row.type}\n${row.path}`} row={row} />)
          ) : (
            <p class="wensi-group-empty">{group.emptyLabel}</p>
          )}
        </section>
      ))}
    </>
  );
}
