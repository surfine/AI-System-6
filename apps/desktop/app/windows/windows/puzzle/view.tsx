// The Puzzle's board: sixteen buttons, the blank one marked, every tile that
// cannot slide disabled. Pure: the window works out the tiles, the movable
// set and the solved state; the board's one click listener (on #puzzle-board,
// reading data-puzzle-index) stays with the window, as it was.

export interface PuzzleBoardViewProps {
  tiles: readonly number[];
  movable: ReadonlySet<number>;
  solved: boolean;
}

export function PuzzleBoardView({ tiles, movable, solved }: PuzzleBoardViewProps) {
  return (
    <>
      {tiles.map((tile, index) => (
        <button
          // A board cell is its position; the tile in it moves.
          key={index}
          type="button"
          class={tile ? "puzzle-tile" : "puzzle-tile puzzle-blank"}
          data-puzzle-index={String(index)}
          disabled={!tile || !movable.has(index) || solved}
        >
          {tile ? String(tile) : ""}
        </button>
      ))}
    </>
  );
}
