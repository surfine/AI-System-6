// Trash's one row view: the ordinal, the name cell (split into two <bdi> runs
// for a long file name, as the classic nameCell did), and the kind · path
// line. Pure; selection and put-away stay with the window.

export interface TrashItemRowViewProps {
  index: number;
  name: string;
  splitName: boolean;
  detail: string;
}

export function TrashItemRowView({ index, name, splitName, detail }: TrashItemRowViewProps) {
  return (
    <>
      <span>{index}.</span>
      <span>
        {splitName ? (
          <>
            <bdi>{name.slice(0, -6)}</bdi>
            <bdi>{name.slice(-6)}</bdi>
          </>
        ) : (
          name
        )}
      </span>
      <small>{detail}</small>
    </>
  );
}
