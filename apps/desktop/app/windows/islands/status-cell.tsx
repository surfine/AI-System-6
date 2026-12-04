// One cell of a window's status strip: the text it says. The cell element, its
// hidden state and its place in the strip stay with the window that owns it;
// this draws the words. TeachText's desk strip (mode, source, selection,
// export) is the first user: those cells change while the writer types, so
// they are the chrome an input method has to survive.

export interface StatusCellProps {
  text: string;
}

export function StatusCell({ text }: StatusCellProps) {
  return <>{text}</>;
}
