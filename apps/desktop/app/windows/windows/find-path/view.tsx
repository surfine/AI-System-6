// The Searcher window's views: the era table's shared column header and one
// result row. Pure: the window resolves the labels and the row's values and
// passes them in; selection, focus and every gesture stay with the list the
// window already delegates from.
//
// What is not drawn here: the pagination button and the empty-pane island,
// which the window still builds/asks for itself; the translate button inside a
// row is drawn here but its click is the desk's delegated tap handler.

export interface FindPathHeaderViewProps {
  name: string;
  relevance: string;
  site: string;
}

export function FindPathHeaderView({ name, relevance, site }: FindPathHeaderViewProps) {
  return (
    <>
      <span>{name}</span>
      <span class="find-path-header-relevance">{relevance}</span>
      <span>{site}</span>
    </>
  );
}

export interface FindPathResultViewProps {
  title: string;
  site: string;
  snippet: string;
  /** The index the translate button acts on, or null when it is not offered. */
  translateIndex: number | null;
  translateLabel: string;
  /** Both flags keep the original actions-div shape (present, maybe empty). */
  showActions: boolean;
  translation: { meta: string; text: string } | null;
}

export function FindPathResultView({
  title,
  site,
  snippet,
  translateIndex,
  translateLabel,
  showActions,
  translation,
}: FindPathResultViewProps) {
  return (
    <>
      <strong>{title}</strong>
      <span class="find-path-result-relevance" aria-hidden="true" />
      <span>{site}</span>
      <p>{snippet}</p>
      {showActions ? (
        <div class="find-path-result-actions">
          {translateIndex !== null ? (
            <button class="btn mini-btn" type="button" data-find-path-translate={translateIndex}>
              {translateLabel}
            </button>
          ) : null}
        </div>
      ) : null}
      {translation ? (
        <div class="find-path-translation">
          <b>{translation.meta}</b>
          <p>{translation.text}</p>
        </div>
      ) : null}
    </>
  );
}
