// The Puzzle desk accessory, whole: the solved board, the shuffle, the
// adjacency rule, the move and its solved check, the status and move counter,
// the persisted state's capture and restore, and its mount listener.
//
// The window's static markup (the board slot and the footer) stays in
// index.html: this window draws the board's buttons, a Preact view
// (view.tsx) in the #puzzle-board slot. What stays classic is the board state
// in app.js (the settings capture/restore reads it), the desk handles, the
// status line and sounds.
//
// It rides the lazy small-windows bundle (app/windows/small-windows.js,
// owner ruling 3, 2026-11-27) and installs when that loads: the window record
// ensures it before an open, and the desk preloads it when idle.

import { h } from "preact";
import { tr } from "../../../core/config.ts";
import { playSystemSound } from "../../../core/desktop-runtime.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { drawInto } from "../../slot.ts";
import { PuzzleBoardView } from "./view.tsx";
import { assignPuzzleMoves, assignPuzzleTiles, puzzleBoardEl, puzzleMoves, puzzleMovesEl, puzzleStatusEl, puzzleTiles } from "../../../../app.ts";

function puzzleHasGame(): boolean {
  return Array.isArray(puzzleTiles) && puzzleTiles.length === 16;
}

function solvedPuzzleTiles(): number[] {
  return [...Array(15)].map((_, index) => index + 1).concat(0);
}

function puzzleTileIsSolved(): boolean {
  const solved = solvedPuzzleTiles();
  return puzzleHasGame() && puzzleTiles.every((tile, index) => tile === solved[index]);
}

function puzzleAdjacentIndexes(index: number): number[] {
  const row = Math.floor(index / 4);
  const col = index % 4;
  return [
    row > 0 ? index - 4 : -1,
    row < 3 ? index + 4 : -1,
    col > 0 ? index - 1 : -1,
    col < 3 ? index + 1 : -1,
  ].filter((item) => item >= 0);
}

function shufflePuzzleTiles(): number[] {
  const tiles = solvedPuzzleTiles();
  let blankIndex = 15;
  let previousBlank = -1;
  for (let step = 0; step < 140; step += 1) {
    const choices = puzzleAdjacentIndexes(blankIndex).filter((index) => index !== previousBlank);
    const nextIndex = choices[Math.floor(Math.random() * choices.length)] ?? choices[0] ?? 0;
    [tiles[blankIndex], tiles[nextIndex]] = [tiles[nextIndex] as number, tiles[blankIndex] as number];
    previousBlank = blankIndex;
    blankIndex = nextIndex;
  }
  const solved = solvedPuzzleTiles();
  if (tiles.every((tile, index) => tile === solved[index])) {
    [tiles[14], tiles[15]] = [tiles[15] as number, tiles[14] as number];
  }
  return tiles;
}

function setPuzzleStatus(message: string): void {
  if (puzzleStatusEl) puzzleStatusEl.textContent = message;
}

function renderPuzzle(): void {
  if (!puzzleBoardEl) return;
  if (!puzzleHasGame()) assignPuzzleTiles(solvedPuzzleTiles());

  const blankIndex = puzzleTiles.indexOf(0);
  const movable = new Set(puzzleAdjacentIndexes(blankIndex));
  const solved = puzzleTileIsSolved();
  drawInto(puzzleBoardEl, "puzzle-board", h(PuzzleBoardView, { tiles: [...puzzleTiles], movable, solved }));
  if (puzzleMovesEl) puzzleMovesEl.textContent = tr("moves_count", puzzleMoves);
}

function newPuzzleGame(options: { announce?: boolean } = {}): void {
  assignPuzzleTiles(shufflePuzzleTiles());
  assignPuzzleMoves(0);
  setPuzzleStatus(tr("puzzle_hint"));
  renderPuzzle();
  if (options.announce !== false) {
    setStatus(tr("puzzle_new"));
    playSystemSound("click");
  }
  window.AISystem6DeskState.saveDeskState();
}

function movePuzzleTile(index: number): void {
  if (!puzzleHasGame() || puzzleTileIsSolved()) return;
  const blankIndex = puzzleTiles.indexOf(0);
  if (!puzzleAdjacentIndexes(blankIndex).includes(index)) {
    setPuzzleStatus(tr("puzzle_blocked"));
    playSystemSound("alert");
    return;
  }

  [puzzleTiles[blankIndex], puzzleTiles[index]] = [puzzleTiles[index] as number, puzzleTiles[blankIndex] as number];
  assignPuzzleMoves(puzzleMoves + (1));
  renderPuzzle();
  playSystemSound("click");
  if (puzzleTileIsSolved()) {
    const message = tr("puzzle_won", puzzleMoves);
    setPuzzleStatus(message);
    setStatus(message);
    playSystemSound("save");
  } else {
    setPuzzleStatus(tr("puzzle_hint"));
  }
  window.AISystem6DeskState.saveDeskState();
}

function getPuzzleState(): { tiles: number[]; moves: number } {
  return {
    tiles: puzzleHasGame() ? [...puzzleTiles] : [],
    moves: puzzleMoves,
  };
}

export function restorePuzzleState(state: { tiles?: unknown; moves?: unknown } = {}): void {
  const tiles = Array.isArray(state.tiles) ? state.tiles.map(Number) : [];
  const sorted = [...tiles].sort((a, b) => a - b);
  assignPuzzleTiles(sorted.length === 16 && sorted.every((tile, index) => tile === index) ? tiles : shufflePuzzleTiles());
  assignPuzzleMoves(Number.isInteger(state.moves) && (state.moves as number) >= 0 ? (state.moves as number) : 0);
  if (puzzleMoves === 0 && puzzleTileIsSolved()) {
    assignPuzzleTiles(shufflePuzzleTiles());
  }
  renderPuzzle();
}

let puzzleMounted = false;

function mountPuzzleRuntime(): boolean {
  if (puzzleMounted) return true;
  puzzleMounted = true;
  puzzleBoardEl?.addEventListener("click", (event) => {
    const index = Number(
      (event.target as Element | null)?.closest<HTMLElement>("[data-puzzle-index]")?.dataset.puzzleIndex,
    );
    if (Number.isInteger(index)) movePuzzleTile(index);
  });
  return true;
}

const puzzleWindow = {
  puzzleHasGame,
  solvedPuzzleTiles,
  puzzleTileIsSolved,
  puzzleAdjacentIndexes,
  shufflePuzzleTiles,
  setPuzzleStatus,
  renderPuzzle,
  newPuzzleGame,
  movePuzzleTile,
  getPuzzleState,
  restorePuzzleState,
  mountPuzzleRuntime,
} as const;

export function installPuzzleWindow(): void {
  Object.assign(window, puzzleWindow);
}
