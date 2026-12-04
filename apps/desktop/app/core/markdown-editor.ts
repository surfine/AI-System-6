// @ts-check
// Lightweight markdown editing affordances for the textarea-based writing
// surfaces (TeachText + the writing-flow editors). Keyboard-only, no chrome.
//
// All edits go through document.execCommand("insertText", ...) so the native
// undo/redo stack (Cmd/Ctrl+Z) is preserved and a real `input` event fires —
// which keeps the existing modified-flag / linked-document sync / preview
// refresh working without any extra wiring. A value-write fallback covers the
// rare case where execCommand is unavailable.

// Matches the leading marker of a list or quote line:
//   "- ", "* ", "+ ", "- [ ] ", "- [x] ", "1. ", "> ", ">> "
import { eventIsTextComposition, watchControlWrites } from "./input-guard.ts";
import { resolveMenuContextWindow } from "./window-manager.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { createLazyModuleLoader, tr } from "./config.ts";
import { setStatus } from "./persistence-status.ts";
import { getActiveProject } from "../features/project-disk.ts";

/** A [start, end) character range of the buffer. */
type MdeRange={ start: number; end: number; };
/** One replacement mdeApply makes: [from, to) becomes `insert`, then the selection. */
type MdeEdit={ from: number; to: number; insert: string; selStart?: number; selEnd?: number; };

export const mdeMarkerPattern = /^(\s*)((?:[-*+][ \t]+\[[ xX]\][ \t]+)|(?:[-*+][ \t]+)|(?:\d+\.[ \t]+)|(?:>+[ \t]?))(.*)$/;
export const mdeListLinePattern = /^\s*(?:[-*+][ \t]+|\d+\.[ \t]+|>+[ \t]?)/;

// Replace [from, to) with `insert`, preserving native undo. Optionally set the
// resulting selection to [selStart, selEnd).
export function mdeApply(textarea: HTMLTextAreaElement|HTMLInputElement, { from, to, insert, selStart, selEnd }: MdeEdit) {
  textarea.focus();
  textarea.setSelectionRange(from, to);
  const before = textarea.value;
  let ok = false;
  try {
    ok = document.execCommand("insertText", false, insert);
  } catch {
    ok = false;
  }
  // execCommand can report success and change nothing — an unrendered control
  // never takes focus, and the command then quietly no-ops. Trust the buffer,
  // not the return value, or a paste would vanish after preventDefault.
  if (!ok || textarea.value === before) {
    textarea.value = before.slice(0, from) + insert + before.slice(to);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (typeof selStart === "number") {
    textarea.setSelectionRange(selStart, typeof selEnd === "number" ? selEnd : selStart);
  }
}

// True when `marker` sits at `pos` in `value` as a standalone run, i.e. it is
// not actually part of a longer run of the same character (so "*" does not
// match inside "**"). `dir` is -1 to look left of pos, +1 to look right.
export function mdeIsLoneMarker(value: string, pos: number, marker: string, dir: number): boolean {
  const ch = marker[0];
  if (dir < 0) {
    if (value.slice(pos - marker.length, pos) !== marker) return false;
    return value[pos - marker.length - 1] !== ch;
  }
  if (value.slice(pos, pos + marker.length) !== marker) return false;
  return value[pos + marker.length] !== ch;
}

// Cmd/Ctrl+B / +I: wrap the selection in `marker`, or unwrap if already wrapped.
export function mdeToggleWrap(textarea: HTMLTextAreaElement, marker: string): void {
  const value = textarea.value;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const inner = value.slice(start, end);
  const mlen = marker.length;
  const ch = marker[0];

  // Markers inside the selection: |**bold**|
  if (
    inner.length >= 2 * mlen &&
    inner.startsWith(marker) &&
    inner.endsWith(marker) &&
    inner[mlen] !== ch &&
    inner[inner.length - mlen - 1] !== ch
  ) {
    const unwrapped = inner.slice(mlen, inner.length - mlen);
    mdeApply(textarea, { from: start, to: end, insert: unwrapped, selStart: start, selEnd: start + unwrapped.length });
    return;
  }

  // Markers just outside the selection: **|bold|**
  if (mdeIsLoneMarker(value, start, marker, -1) && mdeIsLoneMarker(value, end, marker, 1)) {
    mdeApply(textarea, { from: start - mlen, to: end + mlen, insert: inner, selStart: start - mlen, selEnd: start - mlen + inner.length });
    return;
  }

  // Otherwise wrap.
  const wrapped = marker + inner + marker;
  mdeApply(textarea, {
    from: start,
    to: end,
    insert: wrapped,
    selStart: start + mlen,
    selEnd: start + mlen + inner.length,
  });
}

// Cmd/Ctrl+K: turn the selection into a link, caret in the URL slot. With no
// selection, insert an empty link with the caret in the label slot.
export function mdeLink(textarea: HTMLTextAreaElement): void {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const sel = textarea.value.slice(start, end);
  if (sel) {
    const insert = `[${sel}]()`;
    const urlPos = start + sel.length + 3; // inside ()
    mdeApply(textarea, { from: start, to: end, insert, selStart: urlPos });
  } else {
    mdeApply(textarea, { from: start, to: end, insert: "[]()", selStart: start + 1 });
  }
}

// Enter: continue a list/quote marker, or exit the list when the item is empty.
// Returns true when handled (caller should preventDefault).
export function mdeContinueList(textarea: HTMLTextAreaElement): boolean {
  if (textarea.selectionStart !== textarea.selectionEnd) return false;
  const value = textarea.value;
  const caret = textarea.selectionStart;
  const lineStart = value.lastIndexOf("\n", caret - 1) + 1;
  let lineEnd = value.indexOf("\n", caret);
  if (lineEnd === -1) lineEnd = value.length;
  const line = value.slice(lineStart, lineEnd);
  const match = line.match(mdeMarkerPattern);
  if (!match) return false;

  // All three groups always participate in mdeMarkerPattern; the defaults only name that.
  const [, indent = "", marker = "", content = ""] = match;

  // Empty item -> exit: clear the marker, leaving a blank line.
  if (content.trim() === "") {
    mdeApply(textarea, { from: lineStart, to: lineEnd, insert: "", selStart: lineStart });
    return true;
  }

  let nextMarker;
  const orderedMatch = marker.match(/^(\d+)\.([ \t]+)$/);
  if (orderedMatch) {
    nextMarker = `${Number(orderedMatch[1]) + 1}.${orderedMatch[2]}`;
  } else if (/\[[ xX]\]/.test(marker)) {
    nextMarker = marker.replace(/\[[ xX]\]/, "[ ]");
  } else {
    nextMarker = marker;
  }

  const insert = `\n${indent}${nextMarker}`;
  const pos = caret + insert.length;
  mdeApply(textarea, { from: caret, to: caret, insert, selStart: pos });
  return true;
}

// Tab / Shift+Tab: indent or outdent the selected lines. Only acts inside a
// list/quote line or across a multi-line selection; otherwise returns false so
// Tab keeps its normal focus-navigation behaviour (accessibility).
export function mdeIndent(textarea: HTMLTextAreaElement, outdent: boolean): boolean {
  const value = textarea.value;
  const selStart = textarea.selectionStart;
  const selEnd = textarea.selectionEnd;
  const firstLineStart = value.lastIndexOf("\n", selStart - 1) + 1;
  let lastLineEnd = value.indexOf("\n", selEnd);
  if (lastLineEnd === -1) lastLineEnd = value.length;

  const block = value.slice(firstLineStart, lastLineEnd);
  const multiline = block.includes("\n");
  const firstLineEnd = value.indexOf("\n", firstLineStart);
  const firstLine = value.slice(firstLineStart, firstLineEnd === -1 ? value.length : firstLineEnd);
  if (selStart === selEnd && !multiline && !mdeListLinePattern.test(firstLine)) {
    return false; // plain text, no selection -> let Tab move focus
  }

  const INDENT = "  ";
  let removedFirst = 0;
  let removedTotal = 0;
  const newBlock = block
    .split("\n")
    .map((line, index) => {
      if (outdent) {
        const lead = line.match(/^( {1,2}|\t)/);
        const removed = lead ? lead[0].length : 0;
        if (index === 0) removedFirst = removed;
        removedTotal += removed;
        return line.slice(removed);
      }
      return INDENT + line;
    })
    .join("\n");

  mdeApply(textarea, { from: firstLineStart, to: lastLineEnd, insert: newBlock });

  if (outdent) {
    const nextStart = Math.max(firstLineStart, selStart - removedFirst);
    textarea.setSelectionRange(nextStart, Math.max(nextStart, selEnd - removedTotal));
  } else {
    const lineCount = block.split("\n").length;
    const addedBeforeStart = INDENT.length; // first line always shifts the caret
    textarea.setSelectionRange(selStart + addedBeforeStart, selEnd + INDENT.length * lineCount);
  }
  return true;
}

// Paste takeover. The clipboard's `text/html` flavour is converted to Markdown
// locally (app/core/paste-markdown.js) so headings, lists, emphasis, links,
// tables and code blocks survive the trip into a textarea instead of arriving
// as one flat run the writer has to rebuild by hand.
//
// Three shapes, in this order:
//   1. a bare URL dropped on a selection  -> [selection](url)
//   2. clipboard HTML                     -> Markdown, heading levels pushed
//                                            down to fit the landing surface
//   3. a multi-line paste inside a list   -> each line keeps the list marker
//
// The insertion goes through mdeApply, i.e. execCommand("insertText"), so
// Cmd/Ctrl+Z still undoes the whole paste in one step. When the result would
// be identical to what the browser does anyway, the event is left alone.
export function mdePaste(event: ClipboardEvent, textarea: HTMLTextAreaElement): void {
  const runtime = window.AISystem6PasteMarkdown;
  const clipboard = event.clipboardData;
  if (!runtime || !clipboard || textarea.readOnly || textarea.disabled) return;

  const plain = clipboard.getData("text/plain") || "";
  const html = clipboard.getData("text/html") || "";
  if (!plain && !html) return;

  const value = textarea.value;
  const from = textarea.selectionStart;
  const to = textarea.selectionEnd;
  const selected = value.slice(from, to);

  let insert = "";
  if (selected && !selected.includes("\n") && runtime.pasteIsBareUrl(plain) && !runtime.pasteIsBareUrl(selected)) {
    insert = `[${selected}](${plain.trim()})`;
  } else {
    const converted = html ? runtime.pasteHtmlToMarkdown(html, { surface: textarea.id }) : "";
    insert = runtime.pasteContinueListMarkers(value, from, converted || plain);
    if (!insert || insert === plain) return; // nothing gained: keep the native paste
    // A block that starts mid-line would fuse with the line above it.
    if (from > 0 && value[from - 1] !== "\n" && /^(?:#{1,6} |[-*+] |\d+\. |> |\||```)/.test(insert)) {
      insert = `\n${insert}`;
    }
  }

  event.preventDefault();
  const shift = runtime.pasteLineShift(value, { from, to, insert });
  mdeApply(textarea, { from, to, insert, selStart: from + insert.length });
  // Anything holding line or character positions in this buffer has to move
  // with the text. A stale position is worse than none: it still looks valid.
  if (typeof notePasteLineShift === "function") notePasteLineShift(textarea, shift);
  if (typeof setStatus === "function" && typeof tr === "function" && html) {
    setStatus(tr("pasted_as_markdown"));
  }
}

// Attach the editor behaviours to a textarea. Idempotent.
export function attachMarkdownEditor(textarea: HTMLTextAreaElement|null|undefined): void {
  if (!textarea || textarea.dataset.mdeReady === "true") return;
  textarea.dataset.mdeReady = "true";

  textarea.addEventListener("paste", (event: ClipboardEvent) => mdePaste(event, textarea));

  textarea.addEventListener("keydown", (event: KeyboardEvent) => {
    const mod = event.metaKey || event.ctrlKey;

    if (mod && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === "b") { event.preventDefault(); mdeToggleWrap(textarea, "**"); return; }
      if (key === "i") { event.preventDefault(); mdeToggleWrap(textarea, "*"); return; }
      if (key === "k") { event.preventDefault(); mdeLink(textarea); return; }
      return;
    }

    if (event.key === "Enter" && !event.shiftKey && !eventIsTextComposition(event)) {
      if (mdeContinueList(textarea)) event.preventDefault();
      return;
    }

    if (event.key === "Tab") {
      if (mdeIndent(textarea, event.shiftKey)) event.preventDefault();
    }
  });
}

// ---------------------------------------------------------------------------
// Live markdown highlight overlay ("Auto-Markdown").
//
// A mirror layer is painted behind a transparent-text textarea. To keep the
// caret aligned with the painted glyphs, the overlay only changes COLOR /
// opacity / decoration / background — never font weight, style, size or any
// metric that would alter glyph advance width. Markers recede; content stays.
// ---------------------------------------------------------------------------

export function mdeEscapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Inline spans: code, bold, italic, strike, highlight, link. Recurses for the
// content of bold/italic so nesting paints correctly. All width-neutral.
export function mdeInlineHtml(text: string): string {
  const pattern = /(`[^`\n]+`)|(\*\*[^\n]+?\*\*|__[^\n]+?__)|(\*[^\s*][^\n]*?\*|_[^\s_][^\n]*?_)|(~~[^\n]+?~~)|(==[^\n]+?==)|(\[[^\]\n]*\]\([^)\n]*\))/g;
  let html = "";
  let last = 0;
  let match;
  while ((match = pattern.exec(text))) {
    html += mdeEscapeHtml(text.slice(last, match.index));
    const token = match[0];
    if (match[1]) {
      html += `<span class="md-marker">\`</span><span class="md-code">${mdeEscapeHtml(token.slice(1, -1))}</span><span class="md-marker">\`</span>`;
    } else if (match[2]) {
      const mark = token.slice(0, 2);
      html += `<span class="md-marker">${mark}</span><span class="md-strong">${mdeInlineHtml(token.slice(2, -2))}</span><span class="md-marker">${mark}</span>`;
    } else if (match[3]) {
      const mark = token[0];
      html += `<span class="md-marker">${mark}</span><span class="md-em">${mdeInlineHtml(token.slice(1, -1))}</span><span class="md-marker">${mark}</span>`;
    } else if (match[4]) {
      html += `<span class="md-marker">~~</span><span class="md-strike">${mdeEscapeHtml(token.slice(2, -2))}</span><span class="md-marker">~~</span>`;
    } else if (match[5]) {
      html += `<span class="md-marker">==</span><span class="md-mark">${mdeEscapeHtml(token.slice(2, -2))}</span><span class="md-marker">==</span>`;
    } else if (match[6]) {
      const link = token.match(/^\[([^\]]*)\]\(([^)]*)\)$/);
      html += `<span class="md-marker">[</span><span class="md-link">${mdeEscapeHtml(String(link?.[1] || ""))}</span><span class="md-marker">](</span><span class="md-url">${mdeEscapeHtml(String(link?.[2] || ""))}</span><span class="md-marker">)</span>`;
    }
    last = pattern.lastIndex;
  }
  return html + mdeEscapeHtml(text.slice(last));
}

export function mdeLineHtml(line: string, state: { fence: boolean; }): string {
  if (/^\s*```/.test(line)) {
    state.fence = !state.fence;
    return `<span class="md-marker">${mdeEscapeHtml(line)}</span>`;
  }
  if (state.fence) return `<span class="md-code">${mdeEscapeHtml(line)}</span>`;

  let m = line.match(/^(\s*#{1,6}\s+)(.*)$/);
  if (m) {
    // A section carries its record id in its own heading, so the writer sees
    // it while editing. It is real text -- selecting and copying still take
    // it -- but it is the machine's half of the line, so it steps back and
    // lets the title read as a title.
    const withId = (m[2] ?? "").match(/^(.*?)(\s*\{#[0-9a-zA-Z_-]+\})\s*$/);
    const title = withId ? withId[1] ?? "" : m[2] ?? "";
    const idPart = withId ? `<span class="md-record-id">${mdeEscapeHtml(withId[2] ?? "")}</span>` : "";
    return `<span class="md-marker">${mdeEscapeHtml(m[1] ?? "")}</span><span class="md-heading">${mdeInlineHtml(title)}</span>${idPart}`;
  }

  m = line.match(/^(\s*>+\s?)(.*)$/);
  if (m) return `<span class="md-marker">${mdeEscapeHtml(m[1] ?? "")}</span><span class="md-quote">${mdeInlineHtml(m[2] ?? "")}</span>`;

  m = line.match(/^(\s*(?:[-*+]|\d+\.)\s+)(\[[ xX]\]\s+)?(.*)$/);
  if (m) {
    let html = `<span class="md-marker">${mdeEscapeHtml(m[1] ?? "")}</span>`;
    if (m[2]) html += `<span class="md-marker">${mdeEscapeHtml(m[2])}</span>`;
    return html + mdeInlineHtml(m[3] ?? "");
  }

  if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
    return `<span class="md-marker">${mdeEscapeHtml(line)}</span>`;
  }

  // A table row: let the pipes retreat so the columns read as columns. The
  // delimiter row is nothing but machinery, so all of it goes grey.
  if (/^\s*\|.*\|/.test(line)) {
    if (/^[\s|:-]+$/.test(line)) return `<span class="md-marker">${mdeEscapeHtml(line)}</span>`;
    return line
      .split(/(\|)/)
      .map((part) => (part === "|" ? '<span class="md-marker">|</span>' : mdeInlineHtml(part)))
      .join("");
  }

  return mdeInlineHtml(line);
}

export function mdeParagraphRange(text: string, caret: number|null|undefined): MdeRange {
  const pos = Math.max(0, Math.min(caret ?? 0, text.length));
  const lines = text.split("\n");
  const starts: number[] = [];
  let offset = 0;
  lines.forEach((line) => {
    starts.push(offset);
    offset += line.length + 1;
  });

  let lineIndex = 0;
  for (let i = 0; i < starts.length; i += 1) {
    const lineStart = starts[i] ?? 0;
    const lineEnd = lineStart + (lines[i] ?? "").length;
    if (pos >= lineStart && pos <= lineEnd + (i < starts.length - 1 ? 1 : 0)) {
      lineIndex = i;
      break;
    }
  }

  const markerPattern = /^(\s*)((?:[-*+]\s+)|(?:\d+\.\s+)|(?:>+\s?))/;
  const isBoundary = (line: string) => !line.trim() || /^\s*#{1,6}\s+/.test(line) || /^\s*```/.test(line);
  const currentLine = lines[lineIndex] || "";

  let startLine = lineIndex;
  let endLine = lineIndex;
  const currentMarker = currentLine.match(markerPattern);
  if (currentMarker) {
    const indent = (currentMarker[1] ?? "").length;
    while (endLine + 1 < lines.length) {
      const nextLine = lines[endLine + 1] || "";
      if (isBoundary(nextLine)) break;
      const nextMarker = nextLine.match(markerPattern);
      if (nextMarker && (nextMarker[1] ?? "").length <= indent) break;
      endLine += 1;
    }
  } else if (isBoundary(currentLine)) {
    startLine = lineIndex;
    endLine = lineIndex;
  } else {
    while (startLine > 0) {
      const prevLine = lines[startLine - 1] || "";
      if (isBoundary(prevLine) || markerPattern.test(prevLine)) break;
      startLine -= 1;
    }
    while (endLine + 1 < lines.length) {
      const nextLine = lines[endLine + 1] || "";
      if (isBoundary(nextLine) || markerPattern.test(nextLine)) break;
      endLine += 1;
    }
  }

  const start = starts[startLine] ?? 0;
  const end = (starts[endLine] ?? start) + (lines[endLine] || "").length;
  return { start, end: Math.max(start, end) };
}

// The sentence the caret is in, never wider than its paragraph.
//
// Chinese sentences end in full-width marks, and the mark is followed by any
// closing quotes or brackets that belong to it -- 「说完了。」 ends after the
// bracket, not before it. Latin marks are accepted too, so a mixed paragraph
// breaks the same way in both scripts.
export const mdeSentenceEnders = /[。！？!?…；;]/;
export const mdeSentenceClosers = /[”’」』》）)\]"']/;

export function mdeSentenceRange(text: string, caret: number|null|undefined, bounds: Partial<MdeRange>|null|undefined): MdeRange|null {
  const start = Math.max(bounds?.start ?? 0, 0);
  const end = Math.min(bounds?.end ?? text.length, text.length);
  if (end <= start) return null;

  const pos = Math.min(Math.max(caret ?? 0, start), end);
  let from = start;

  for (let index = start; index < end; index += 1) {
    if (!mdeSentenceEnders.test(text.charAt(index))) continue;
    let stop = index + 1;
    while (stop < end && mdeSentenceClosers.test(text.charAt(stop))) stop += 1;
    if (pos <= stop) return { start: from, end: stop };
    from = stop;
    // Newlines too, not only spaces. A hard line break inside a paragraph
    // would otherwise start the next sentence ON the break, and the line
    // above would test as overlapping and light up with it.
    while (from < end && /\s/.test(text.charAt(from))) from += 1;
  }

  return { start: from, end };
}

// Three tiers, and only opacity separates them -- the overlay must stay
// width-neutral or the caret drifts off the glyph it stands on.
//
// Opacity cannot nest brighter: a child of a 0.55 line can never reach full
// ink. So the tier that carries the light is the LINE, and the dim runs are
// what gets wrapped. The caret's line is lit whole, then everything on it
// outside the sentence is stepped back down.
export function mdeLineFocusClass(lineStart: number, lineEnd: number, focusRange: MdeRange|null, sentenceRange: MdeRange|null): string {
  if (!focusRange) return "";
  if (lineEnd < focusRange.start || lineStart > focusRange.end) return " md-focus-muted";
  if (!sentenceRange) return " md-focus-active";
  if (lineEnd < sentenceRange.start || lineStart > sentenceRange.end) return " md-focus-near";
  return " md-focus-active";
}

// Which parts of the lit line are not the sentence, in line-relative offsets.
export function mdeLineDimRuns(lineStart: number, lineEnd: number, sentenceRange: MdeRange|null): string {
  if (!sentenceRange) return "";
  const head = Math.min(Math.max(sentenceRange.start - lineStart, 0), lineEnd - lineStart);
  const tail = Math.min(Math.max(sentenceRange.end - lineStart, 0), lineEnd - lineStart);
  const runs: string[] = [];
  if (head > 0) runs.push(`0,${head}`);
  if (tail < lineEnd - lineStart) runs.push(`${tail},${lineEnd - lineStart}`);
  return runs.join(";");
}

// Wrap a character range of a rendered line without disturbing the markup it
// already carries. Walking text nodes is the only safe way in: the line's HTML
// has nested syntax spans, and slicing that string by character offset would
// cut them in half.
export function mdeWrapTextRange(container: Node|null|undefined, from: number, to: number, className: string): void {
  if (!container || to <= from) return;

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const targets: { node: Text; from: number; to: number; }[] = [];
  let offset = 0;
  let node = walker.nextNode();

  while (node) {
    const length = String(node.nodeValue || "").length;
    const nodeFrom = Math.max(from - offset, 0);
    const nodeTo = Math.min(to - offset, length);
    if (nodeTo > nodeFrom && node instanceof Text) targets.push({ node, from: nodeFrom, to: nodeTo });
    offset += length;
    if (offset >= to) break;
    node = walker.nextNode();
  }

  targets.forEach((target) => {
    const middle = target.from > 0 ? target.node.splitText(target.from) : target.node;
    const span = document.createElement("span");
    span.className = className;
    if (target.to - target.from < (middle.nodeValue ?? "").length) middle.splitText(target.to - target.from);
    middle.parentNode?.replaceChild(span, middle);
    span.append(middle);
  });
}

export function mdeApplyDimRuns(overlay: ParentNode|null|undefined): void {
  overlay?.querySelectorAll?.<HTMLElement>("[data-mde-dim]").forEach((line) => {
    const runs = (line.dataset.mdeDim ?? "").split(";").filter(Boolean);
    // Later runs first: wrapping the head would shift the tail's offsets.
    runs.reverse().forEach((run) => {
      // A missing half reads as NaN, exactly what arithmetic made of the undefined it was.
      const [from = NaN, to = NaN] = run.split(",").map(Number);
      mdeWrapTextRange(line, from, to, "md-focus-near");
    });
  });
}

// --- Front matter ----------------------------------------------------------
//
// A document may open with a --- fence of keys the site's generator reads.
// The writer scans those keys, so inside the opening fence the keys carry the
// ink and each value shows its own kind -- a date reads as a date, a tag list
// as tags -- while the fences themselves are machinery and step back like
// every other marker. Same layer rule as ever: colour and wash only, never a
// metric. Opt-in through attachMarkdownHighlight's `frontMatter` option, so
// no existing surface changes until its owner asks for it.

export const MDE_FM_FENCE_PATTERN = /^---[ \t]*$/;
export const MDE_FM_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/;

// The opening fence, its keys, and the closing fence -- and nothing else. An
// unterminated fence is not front matter: the lines stay ordinary markdown.
export function mdeFrontMatterLineCount(text: string): number {
  if (!/^---[ \t]*\r?\n/.test(text)) return 0;
  const lines = text.split("\n");
  for (let index = 1; index < lines.length; index += 1) {
    if (MDE_FM_FENCE_PATTERN.test((lines[index] ?? "").replace(/\r$/, ""))) return index + 1;
  }
  return 0;
}

// Which kind of data a value holds. A bracketed array or a comma list of
// short items is a tag list; a comma'd sentence is prose and stays a value.
export function mdeFrontMatterValueClass(value: string): string {
  const trimmed = value.trim().replace(/^["']|["']$/g, "");
  if (!trimmed) return "";
  if (MDE_FM_DATE_PATTERN.test(trimmed)) return "md-fm-date";
  if (/^\[.*\]$/.test(trimmed)) return "md-fm-tags";
  if (trimmed.includes(",") && trimmed.split(",").every((item) => item.trim().length > 0 && item.trim().length <= 30)) {
    return "md-fm-tags";
  }
  return "md-fm-value";
}

export function mdeFrontMatterHtml(line: string): string {
  if (MDE_FM_FENCE_PATTERN.test(line.replace(/\r$/, ""))) {
    return `<span class="md-marker">${mdeEscapeHtml(line)}</span>`;
  }
  const match = line.match(/^(\s*)([A-Za-z0-9_-]+)(:[ \t]*)(.*)$/);
  if (!match) {
    // A list item under the key above, or a wrapped continuation: data, not
    // structure. A "- item" line is a tag list the long way round.
    const item = line.match(/^(\s*-[ \t]+)(.*)$/);
    if (item) {
      return `<span class="md-marker">${mdeEscapeHtml(item[1] ?? "")}</span><span class="md-fm-tags">${mdeEscapeHtml(item[2] ?? "")}</span>`;
    }
    return `<span class="md-fm-value">${mdeEscapeHtml(line)}</span>`;
  }
  const [, indent = "", key = "", colon = "", value = ""] = match;
  const valueClass = mdeFrontMatterValueClass(value);
  const valueHtml = valueClass
    ? `<span class="${valueClass}">${mdeEscapeHtml(value)}</span>`
    : mdeEscapeHtml(value);
  return `<span class="md-marker">${mdeEscapeHtml(indent)}</span><span class="md-fm-key">${mdeEscapeHtml(key)}</span><span class="md-marker">${mdeEscapeHtml(colon)}</span>${valueHtml}`;
}

export function mdeHighlightHtml(text: string, focusRange: MdeRange|null, sentenceRange: MdeRange|null, frontMatter: boolean = false): string {
  const state = { fence: false };
  let offset = 0;
  const frontMatterLines = frontMatter ? mdeFrontMatterLineCount(text) : 0;
  return text.split("\n").map((line, index) => {
    const lineStart = offset;
    const lineEnd = lineStart + line.length;
    offset = lineEnd + 1;
    const cls = mdeLineFocusClass(lineStart, lineEnd, focusRange, sentenceRange);
    const html = index < frontMatterLines ? mdeFrontMatterHtml(line) : mdeLineHtml(line, state);
    if (!cls) return html;
    const dim = cls === " md-focus-active" ? mdeLineDimRuns(lineStart, lineEnd, sentenceRange) : "";
    const dimAttribute = dim ? ` data-mde-dim="${dim}"` : "";
    return `<span class="${cls.trim()}"${dimAttribute}>${html || " "}</span>`;
  }).join("\n");
}

export function mdeVisualUnits(text: string): number {
  let units = 0;
  for (const ch of text) {
    if (ch === "\t") units += 2;
    else if (/[\u1100-\u11ff\u2e80-\u9fff\uf900-\ufaff\uff01-\uff60\uffe0-\uffef]/.test(ch)) units += 1;
    else units += 0.55;
  }
  return units;
}

export function mdeCaretVisualRow(textarea: HTMLTextAreaElement): number {
  const value = textarea.value;
  const caret = textarea.selectionStart ?? 0;
  const before = value.slice(0, caret).split("\n");
  const cs = getComputedStyle(textarea);
  const fontSize = parseFloat(cs.fontSize) || 15;
  const paddingX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const columns = Math.max(1, Math.floor((textarea.clientWidth - paddingX) / fontSize));
  let row = 0;
  for (let i = 0; i < before.length; i += 1) {
    const units = mdeVisualUnits(before[i] ?? "");
    if (i === before.length - 1) {
      row += Math.floor(units / columns);
    } else {
      row += Math.max(1, Math.ceil(units / columns));
    }
  }
  return row;
}

export function mdeUpdateTypewriterPadding(textarea: Element): void {
  const surface = textarea?.closest<HTMLElement>(".mde-surface");
  if (!surface?.classList.contains("is-typewriter-mode")) return;
  const cs = getComputedStyle(textarea);
  const lineHeight = parseFloat(cs.lineHeight) || 25.5;
  const pad = Math.max(18, Math.round((textarea.clientHeight - lineHeight) / 2));
  surface.style.setProperty("--mde-typewriter-pad", `${pad}px`);
}

export function mdeCenterCaret(textarea: Element): void {
  const surface = textarea?.closest<HTMLElement>(".mde-surface");
  if (!surface?.classList.contains("is-typewriter-mode")) return;
  if (window.AISystem6WritingEditor?.centerCaret(textarea)) return;
  mdeUpdateTypewriterPadding(textarea);
  const cs = getComputedStyle(textarea);
  const lineHeight = parseFloat(cs.lineHeight) || 25.5;
  const paddingTop = parseFloat(cs.paddingTop) || 0;
  // Only a textarea carries a .mde-surface; anything else has no caret row to read.
  if (!(textarea instanceof HTMLTextAreaElement)) return;
  const row = mdeCaretVisualRow(textarea);
  const target = paddingTop + row * lineHeight - (textarea.clientHeight / 2) + (lineHeight / 2);
  textarea.scrollTop = Math.max(0, target);
  const overlay = surface.querySelector(".mde-highlight");
  if (overlay) {
    overlay.scrollTop = textarea.scrollTop;
    overlay.scrollLeft = textarea.scrollLeft;
  }
}

// The overlay is the ink. When a state change outside the editor must make
// sure the paper shows the textarea's current text (a refused save keeps the
// local copy, and the writer must see what was kept), it asks for a repaint
// here instead of faking an input event.
export const mdeRepainters = new WeakMap<HTMLTextAreaElement, () => void>();

export function mdeRepaintHighlight(textarea: HTMLTextAreaElement|null|undefined): boolean {
  if (!textarea) return false;
  // A mounted editor draws straight from its own document; there is no
  // overlay to repaint.
  if (window.AISystem6WritingEditor?.isMounted(textarea)) return true;
  const repaint = mdeRepainters.get(textarea);
  if (!repaint) return false;
  repaint();
  return true;
}

// Wrap a textarea with a synced highlight overlay. Idempotent. Options:
//   frontMatter -- paint the document's opening --- fence as front matter
//                  (keys inked, values by kind, fences receded). Off by
//                  default; a surface asks for it when its documents carry one.
export function attachMarkdownHighlight(textarea: HTMLTextAreaElement|null|undefined, options: { frontMatter?: boolean; } = {}): void {
  if (!textarea || textarea.dataset.mdeHighlight === "true" || !textarea.parentNode) return;
  textarea.dataset.mdeHighlight = "true";
  mdeEnsureLineSpacingRestored();
  const frontMatter = options.frontMatter === true;

  const surface = document.createElement("div");
  surface.className = "mde-surface";
  const overlay = document.createElement("div");
  overlay.className = "mde-highlight";
  overlay.setAttribute("aria-hidden", "true");

  textarea.parentNode.insertBefore(surface, textarea);
  surface.append(overlay, textarea);
  textarea.classList.add("mde-input");

  let frame = 0;

  const paint = () => {
    frame = 0;
    const focused = surface.classList.contains("is-focus-mode");
    const focusRange = focused ? mdeParagraphRange(textarea.value, textarea.selectionStart) : null;
    const sentenceRange = focused
      ? mdeSentenceRange(textarea.value, textarea.selectionStart, focusRange)
      : null;
    overlay.innerHTML = mdeHighlightHtml(textarea.value, focusRange, sentenceRange, frontMatter);
    if (sentenceRange) mdeApplyDimRuns(overlay);
    overlay.scrollTop = textarea.scrollTop;
    overlay.scrollLeft = textarea.scrollLeft;
  };
  const schedulePaint = () => {
    if (frame) return;
    frame = requestAnimationFrame(paint);
  };
  const syncScroll = () => {
    overlay.scrollTop = textarea.scrollTop;
    overlay.scrollLeft = textarea.scrollLeft;
  };
  const scheduleSelectionPaint = () => {
    if (surface.classList.contains("is-focus-mode")) schedulePaint();
    if (surface.classList.contains("is-typewriter-mode")) requestAnimationFrame(() => mdeCenterCaret(textarea));
  };

  textarea.addEventListener("input", schedulePaint);
  textarea.addEventListener("input", () => requestAnimationFrame(() => mdeCenterCaret(textarea)));
  textarea.addEventListener("click", scheduleSelectionPaint);
  textarea.addEventListener("keyup", scheduleSelectionPaint);
  textarea.addEventListener("select", scheduleSelectionPaint);
  textarea.addEventListener("focus", scheduleSelectionPaint);
  textarea.addEventListener("scroll", syncScroll, { passive: true });
  // N15a: ⌘/Ctrl+click follows the link under the pointer (the overlay's
  // md-url span is the ink the writer aims at). The parser and the open live
  // in the lazy writing-safety module; this router only hands the click over,
  // after the browser has already placed the caret at the click position.
  surface.addEventListener("click", (event: MouseEvent) => {
    if (event.defaultPrevented || event.altKey || event.shiftKey) return;
    if (!(event.metaKey || event.ctrlKey)) return;
    if (typeof window.AISystem6LazyLoader.ensureWritingSafetyModule !== "function") return;
    window.AISystem6LazyLoader.ensureWritingSafetyModule()
      .then(() => window.AISystem6WritingSafety?.followLinkAtPoint?.(event, textarea))
      .catch(() => {});
  });
  // The overlay paints every glyph, so it must also paint the characters an
  // IME is still composing. Skipping the repaint here left the pinyin and the
  // candidate characters invisible: the transparent textarea holds them, the
  // overlay still showed the text from before the composition started.
  textarea.addEventListener("compositionupdate", schedulePaint);
  textarea.addEventListener("compositionend", paint);
  // The browser paints an IME composition in the textarea's own layer: glyphs
  // in the text colour (transparent here) on an opaque platform highlight that
  // neither ::selection nor any other stylesheet hook reaches. That box hid
  // the overlay's copy of the very characters being composed -- the writer
  // typed Chinese into a featureless highlight. While the composition is open
  // the textarea therefore shows its own text again and goes back to
  // transparent at compositionend. Colour moves no metric, so the double-
  // painted glyphs sit exactly on the overlay's.
  textarea.addEventListener("compositionstart", () => surface.classList.add("is-composing"));
  textarea.addEventListener("compositionend", () => surface.classList.remove("is-composing"));

  // The overlay carries the ink, so a value the code writes must repaint it
  // just like a keystroke does. Session restore, AI results, revisions, and
  // clipping inserts all write the textarea straight and fire no "input"
  // event; the paper used to stay blank while the text was there to select.
  watchControlWrites(textarea, HTMLTextAreaElement.prototype, "value", schedulePaint);

  mdeRepainters.set(textarea, paint);

  paint();

  // The preference is the writer's, not the document's, so a surface that
  // opens later opens in the mode they were last working in.
  const restored = mdeStoredFocusMode();
  if (restored !== "off") mdeSetFocusMode(textarea, restored, { remember: false });

  // Then the writing editor takes over the page, when it has loaded.
  mdeMountWritingEditor(textarea, surface);
}

// The writing editor (CodeMirror 6, app/vendor/writing-editor.js) takes over
// the page from the overlay once it has loaded. Until then, and wherever it is
// switched off, the overlay above keeps the surface fully usable: it is the
// fallback, not dead code. The switch exists for phones -- if iOS ever breaks
// selection handles or dictation inside the editor, setting
// localStorage["ai-system6-writing-engine"] = "textarea" puts every surface
// back on the plain textarea without a release.
export const MDE_ENGINE_STORAGE_KEY = "ai-system6-writing-engine";
export let mdeWritingEditorLoader: (() => Promise<unknown>)|null = null;

export function mdeWritingEngine() {
  try {
    if (localStorage.getItem(MDE_ENGINE_STORAGE_KEY) === "textarea") return "textarea";
  } catch {}
  return "codemirror";
}

// The editor loads after the desk has finished starting, never during it. Boot
// loads its own lazy modules in a fixed order, and 330 KB arriving in the
// middle of it pushed the Alarm Clock's module past boot's first desk write:
// the settings were saved with its state still null and read straight back,
// which stopped startup on one fresh boot in four (2026-09-25). Until then
// the page is the textarea and its overlay, which is complete on its own.
export function mdeAfterBoot() {
  return new Promise<void>((resolve) => {
    const settled = () => ["ready", "error"].includes(String(document.body?.dataset.appReady || ""));
    if (settled()) return resolve();
    const watch = new MutationObserver(() => {
      if (!settled()) return;
      watch.disconnect();
      resolve();
    });
    watch.observe(document.body, { attributes: true, attributeFilter: ["data-app-ready"] });
  });
}

export function mdeEditorReady() {
  mdeWritingEditorLoader ||= createLazyModuleLoader("AISystem6WritingEditor", ["app/vendor/writing-editor.js"]);
  return mdeWritingEditorLoader().then(() => window.AISystem6WritingEditor);
}

export function mdeMountWritingEditor(textarea: HTMLTextAreaElement, surface: HTMLElement): void {
  if (mdeWritingEngine() !== "codemirror" || typeof createLazyModuleLoader !== "function") return;
  mdeAfterBoot()
    .then(mdeEditorReady)
    .then((editor) => editor?.mount?.(textarea, surface, {
      onPaste: mdePaste,
      paragraphRange: mdeParagraphRange,
      sentenceRange: mdeSentenceRange,
    }))
    .then(() => {
      // Name CodeMirror's contenteditable (what a screen reader lands on) after its window.
      surface.querySelector(".cm-content")?.setAttribute("aria-label", textarea.closest(".window")?.querySelector("h2")?.textContent || "");
      // A manuscript that already carries Review Desk comments shows them on
      // its page; the module that draws them loads only then.
      if (textarea.id === "teachtext-body" && getActiveProject?.()?.reviewComments?.length
        && typeof window.AISystem6LazyLoader.ensureReviewCommentsModule === "function") {
        window.AISystem6LazyLoader.ensureReviewCommentsModule().catch(() => {});
      }
    })
    .catch((error: unknown) => console.warn("Writing editor unavailable; the surface stays a textarea.", error));
}

// Which writing surface a Format command acts on: the editor holding the
// caret, else the writing window that owns the menu bar. A surface showing its
// preview, or one the route has made read-only, takes no formatting.
export const MDE_FORMAT_SURFACES: Record<string,string> = {
  teachText: "teachtext-body",
  sectionDrafts: "draft-body",
  outline: "outline-content",
  questionSheet: "question-sheet-body",
  reviewDesk: "review-desk-body",
  quickDraft: "quick-draft-draft",
  // 文思泉涌's writing area (lane B owns the window and the textarea; the id
  // is the contract's). Resolving to a missing element is harmless: the target
  // stays null until that window exists.
  wensiQuanyong: "wensi-body",
};

export function mdeFormatTarget(editing: boolean = true): HTMLTextAreaElement|null {
  let target = window.AISystem6WritingEditor?.focusedTextarea?.() || null;
  if (!target) {
    const win = typeof resolveMenuContextWindow === "function"
      ? resolveMenuContextWindow()
      : document.querySelector(".window.is-active:not(.is-hidden)");
    const id = (MDE_FORMAT_SURFACES as Record<string, string>)[(win && typeof win === "object" && "dataset" in win ? (win as HTMLElement).dataset?.window : "") || ""];
    const surface = id ? document.getElementById(id) : null;
    // Every format surface is a textarea (MDE_FORMAT_SURFACES names only those).
    target = surface instanceof HTMLTextAreaElement ? surface : null;
  }
  if (!target || target.closest(".is-hidden, .is-previewing")) return null;
  if (editing && (target.readOnly || target.disabled)) return null;
  return target;
}


export function mdeRunFormat(command: string): Promise<unknown>|false {
  const target = mdeFormatTarget();
  return target ? mdeEditorReady().then((editor) => editor?.format?.(target, command)) : false;
}

// 前往标题…: the document's headings, from the Writing menu or Commands…. It
// is a whole-document command, so it lives with the commands; the status bar
// keeps its one document identity (HIG: never two titles in that slot).
export function mdeOpenHeadings() {
  const target = mdeFormatTarget(false);
  return target
    ? mdeEditorReady().then((editor) => editor?.openHeadings?.(target, target.closest(".window")?.querySelector(".teachtext-command-menu > summary") || target))
    : false;
}

// The Preview button is a 写 | 读 (| 并排) switch, drawn by the writing
// editor. Until it has loaded, and on the textarea fallback, it keeps its old
// one-word label naming what a press does.
export function mdeSyncModeToggle(button: Element|null|undefined, mode: string|boolean|null|undefined): unknown {
  const editor = window.AISystem6WritingEditor;
  if (editor) return editor.drawToggle(button, mode);
  if (button) button.textContent = tr(mode && mode !== "write" ? "edit" : "preview");
}

export const MDE_FOCUS_STORAGE_KEY = "ai-system6-writing-focus";

export function mdeStoredFocusMode() {
  let stored = "";
  try {
    stored = String(localStorage.getItem(MDE_FOCUS_STORAGE_KEY) || "").trim();
  } catch {}
  if (stored === "paragraph") return "sentence";
  return stored === "sentence" || stored === "typewriter" ? stored : "off";
}

export function mdeStoreFocusMode(mode: string): void {
  try {
    localStorage.setItem(MDE_FOCUS_STORAGE_KEY, mode);
  } catch {}
}

// Calm-desktop "只看正文": writing focus hides the desk icon column so the
// paper stays the only object. Same preference as the Focus cycle (⌥⌘F).
export function mdeSyncWritingFocusDesk(mode: string = mdeStoredFocusMode()): void {
  const asked = mode === "paragraph" ? "sentence" : mode;
  const on = asked === "sentence" || asked === "typewriter";
  document.body.classList.toggle("is-writing-focus", on);
  // Journey desk-focus gate: keep the measurable probe in sync with focus mode.
  window.AISystem6JourneyGates?.syncDeskProbe?.();
}

export function mdeSetFocusMode(textarea: Element, mode: string, { remember = true }: { remember?: boolean; } = {}) {
  const surface = textarea?.closest<HTMLElement>(".mde-surface");
  if (!surface) return "off";
  // "paragraph" is the name the third state carried before it dimmed by
  // sentence. Stored preferences still say it.
  const asked = mode === "paragraph" ? "sentence" : mode;
  const next = asked === "sentence" || asked === "typewriter" ? asked : "off";
  surface.dataset.mdeFocusMode = next;
  surface.classList.toggle("is-typewriter-mode", next === "typewriter" || next === "sentence");
  surface.classList.toggle("is-focus-mode", next === "sentence");
  if (remember) mdeStoreFocusMode(next);
  mdeSyncWritingFocusDesk(next);
  if (next === "off") {
    surface.style.removeProperty("--mde-typewriter-pad");
  } else {
    mdeUpdateTypewriterPadding(textarea);
    requestAnimationFrame(() => mdeCenterCaret(textarea));
  }
  textarea.dispatchEvent(new Event("select"));
  return next;
}

export function mdeCycleFocusMode(textarea: Element): string {
  const surface = textarea?.closest<HTMLElement>(".mde-surface");
  const current = surface?.dataset.mdeFocusMode || "off";
  const next = current === "off" ? "typewriter" : current === "typewriter" ? "sentence" : "off";
  return mdeSetFocusMode(textarea, next);
}

// MacWrite's ruler, narrowed to the one setting the owner kept: line spacing
// (紧凑/标准/宽松). Unlike focus mode, this is not a per-textarea attention
// state -- it is a reading/writing density the writer sets once and expects
// every writing surface's paper and preview to honor, so it lives on <body>
// as one data attribute rather than per .mde-surface. --paper-line-height-*
// (00-foundation.css / 50-apps.css) read it.
export const MDE_LINE_SPACING_STORAGE_KEY = "ai-system6-line-spacing";
export const MDE_LINE_SPACING_VALUES = ["compact", "standard", "relaxed"];

export function mdeStoredLineSpacing() {
  let stored = "";
  try {
    stored = String(localStorage.getItem(MDE_LINE_SPACING_STORAGE_KEY) || "").trim();
  } catch {}
  return MDE_LINE_SPACING_VALUES.includes(stored) ? stored : "standard";
}

export function mdeStoreLineSpacing(value: string): void {
  try {
    localStorage.setItem(MDE_LINE_SPACING_STORAGE_KEY, value);
  } catch {}
}

// "standard" carries no attribute at all: it is the base-sheet default, so a
// reader with no stored preference (or an old one it does not recognize)
// renders exactly as before this feature existed.
export function mdeApplyLineSpacing(value: string): string {
  const next = MDE_LINE_SPACING_VALUES.includes(value) ? value : "standard";
  if (next === "standard") delete document.body.dataset.lineSpacing;
  else document.body.dataset.lineSpacing = next;
  return next;
}

export function mdeSetLineSpacing(value: string, { remember = true }: { remember?: boolean; } = {}) {
  const next = mdeApplyLineSpacing(value);
  if (remember) mdeStoreLineSpacing(next);
  return next;
}

export function mdeCurrentLineSpacing() {
  return MDE_LINE_SPACING_VALUES.includes(String(document.body.dataset.lineSpacing || ""))
    ? document.body.dataset.lineSpacing
    : "standard";
}

// Applied once at the first writing surface rather than at boot: markdown-
// editor.js has no init hook of its own, and every writing window's textarea
// passes through attachMarkdownHighlight before the writer can see it.
export let mdeLineSpacingRestored = false;
export function mdeEnsureLineSpacingRestored() {
  if (mdeLineSpacingRestored) return;
  mdeLineSpacingRestored = true;
  mdeApplyLineSpacing(mdeStoredLineSpacing());
}


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get attachMarkdownEditor() { return attachMarkdownEditor; },
  get attachMarkdownHighlight() { return attachMarkdownHighlight; },
  get mdeCycleFocusMode() { return mdeCycleFocusMode; },
  get mdeRepaintHighlight() { return mdeRepaintHighlight; },
  get mdeSyncModeToggle() { return mdeSyncModeToggle; },
});
