// Find File's one view: a hit's row inside its button. Pure: the window
// resolves the words and passes them in; the button, its selection and its
// listeners stay with the window, which already rebuilds the list whole.

export interface FindFileResultViewProps {
  name: string;
  path: string;
  snippet: string;
  modified: string;
}

export function FindFileResultView({ name, path, snippet, modified }: FindFileResultViewProps) {
  return (
    <>
      <strong>{name}</strong>
      <span>{path}</span>
      {snippet ? <span>{snippet}</span> : null}
      {modified ? <small>{modified}</small> : null}
    </>
  );
}
