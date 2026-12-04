// 文字亮室's pure half: what its views are made of, with no DOM and no desk
// state. window.ts gathers the facts (the record, the write decision, the
// develop model's state); these functions only shape them.

/** One side of a before/after comparison: a piece of text and whether a layer changed it. */
export interface LightroomRun {
  text: string;
  changed: boolean;
  kind: string;
}

/** What the paper draws for one run: plain text, or a marked change. */
export type RunPiece = { changed: false; text: string } | { changed: true; text: string; kind: string };

/**
 * The runs as the paper draws them. The classic drawing was one markup string,
 * so two unchanged runs side by side became one text node there; they are
 * joined here for the same reason, and an empty unchanged run draws nothing.
 * A changed run keeps its mark even when its text is empty.
 */
export function runPieces(runs: LightroomRun[], kind: string): RunPiece[] {
  const pieces: RunPiece[] = [];
  for (const run of runs) {
    if (run.changed) {
      pieces.push({ changed: true, text: run.text, kind: kind || run.kind });
      continue;
    }
    if (!run.text) continue;
    const last = pieces[pieces.length - 1];
    if (last && !last.changed) last.text += run.text;
    else pieces.push({ changed: false, text: run.text });
  }
  return pieces;
}

/** One word-diff hunk with the replaced span on each side, in UTF-16 offsets. */
export interface LightroomHunk {
  before: { start: number; end: number };
  after: { start: number; end: number };
}

/** One piece of the single-column "split" comparison. */
export type SplitSegment = { tag: "text" | "del" | "mark"; text: string };

/**
 * The current text with the changes marked where they happen: what was taken
 * out struck through, what was put in marked. Adjacent plain text is one
 * segment and empty plain text is none, as the parsed markup had it.
 */
export function splitSegments(sourceBody: string, afterText: string, hunks: LightroomHunk[]): SplitSegment[] {
  const segments: SplitSegment[] = [];
  const text = (value: string) => {
    if (!value) return;
    const last = segments[segments.length - 1];
    if (last && last.tag === "text") last.text += value;
    else segments.push({ tag: "text", text: value });
  };
  let at = 0;
  for (const hunk of hunks) {
    text(afterText.slice(at, hunk.after.start));
    const gone = sourceBody.slice(hunk.before.start, hunk.before.end);
    const came = afterText.slice(hunk.after.start, hunk.after.end);
    if (gone) segments.push({ tag: "del", text: gone });
    if (came) segments.push({ tag: "mark", text: came });
    at = hunk.after.end;
  }
  text(afterText.slice(at));
  return segments;
}

/** The paper while one layer is soloed: what that layer changed. */
export interface LightroomSoloPaper {
  summary: string;
  after: LightroomRun[];
}

/** What the develop model hands over to draw a comparison: the texts, not yet cut into segments. */
export type LightroomCompareInput =
  | { mode: "split"; note: string; sourceBody: string; afterText: string; hunks: LightroomHunk[] }
  | Extract<LightroomComparePaper, { mode: "side" }>;

/** The paper while comparing: side by side, or one column marked up. */
export type LightroomComparePaper =
  | { mode: "split"; note: string; segments: SplitSegment[] }
  | {
      mode: "side";
      note: string;
      beforeLabel: string;
      afterLabel: string;
      before: LightroomRun[];
      after: LightroomRun[];
    };

/** One option of the compare bar's source picker. */
export interface LightroomCompareOption {
  id: string;
  label: string;
  selected: boolean;
}

/** The compare bar above the paper. */
export interface LightroomCompareBarView {
  label: string;
  options: LightroomCompareOption[];
  mode: string;
  modes: Array<{ mode: string; label: string }>;
  hint: string;
  close: string;
}

/** The notices above the paper, in the order they stand: stale negative, solo, compare. */
export interface LightroomNoticesView {
  stale: { text: string; button: string } | null;
  solo: { text: string; button: string } | null;
  compare: LightroomCompareBarView | null;
}

/** One option of the preset picker. */
export interface LightroomPresetOption {
  value: string;
  label: string;
}

/** A row of a menu that names an object (a version, a document, a voice). */
export interface LightroomMenuRow {
  label: string;
  action: string;
  checked?: boolean;
}

/** The subject line: the document's name and who holds the pen, or the draft's title. */
export function lightroomSubjectLine(name: string, badge: string): string {
  return [name, badge].filter(Boolean).join(" · ");
}
