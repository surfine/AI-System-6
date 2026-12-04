// The ClioWrite document model (stack plan P3). The window moved from
// app/features/clio-write.js into apps/desktop/app/windows/windows/clio-write.
// This file is the docx model's words and numbers: the object types, the page
// metrics, the refusal keys and the small label helpers the writing surface
// and the Format menu share. Pure: values in, values out; no DOM and no window
// state. window.ts owns the flow editor, the ruler, the windoids and the save
// path. Nothing here runs at module load.

import { shortcutUsesCommandKey } from "../../../core/actions.ts";
export interface CommandKeyEvent {
  readonly metaKey?: boolean;
  readonly ctrlKey?: boolean;
}

// macOS takes the command key only: Ctrl+letter belongs to the text there.

export function commandKey(event: CommandKeyEvent): boolean {
  const useMeta =
    typeof shortcutUsesCommandKey === "function"
      ? shortcutUsesCommandKey()
      : /mac|iphone|ipad/i.test(String(typeof navigator !== "undefined" && (navigator.platform || "")));
  return useMeta ? !!event.metaKey && !event.ctrlKey : !!event.ctrlKey && !event.metaKey;
}

/** The count a 「全部替换 N 处」 undo label carries, as the translation's args. */

export function stepLabelArgs(label: unknown): Array<number | boolean> {
  const text = String(label || "");
  const m = /^全部替换 (\d+) 处$/.exec(text);
  if (m) return [Number(m[1])];
  const one = /^比较：采用第 (\d+) 条$/.exec(text);
  if (one) return [Number(one[1])];
  const agentRound = /^ClioTalk：第 (\d+) 轮的 (\d+) 条修订$/.exec(text);
  if (agentRound) return [Number(agentRound[1]), Number(agentRound[2])];
  const agentPlain = /^ClioTalk：(\d+) 条修订$/.exec(text);
  if (agentPlain) return [0, Number(agentPlain[1])];
  return text === "记录修订：开" ? [true] : text === "记录修订：关" ? [false] : [];
}

/* ------------------------------------------------- the model's facts */
export const OBJECT_TYPES = new Set(["img", "shape", "group", "chart"]);

export interface QuireRunProperties {
  del?: unknown;
  [key: string]: unknown;
}

export interface QuireRun {
  t: string;
  text?: string;
  media?: string;
  w?: number;
  h?: number;
  instr?: string;
  id?: string | number;
  rPr?: QuireRunProperties;
  [key: string]: unknown;
}

export interface QuireParagraphProperties {
  style?: string;
  num?: { id: string; lvl: number };
  ind?: { l?: number; fl?: number; r?: number };
  [key: string]: unknown;
}

export interface QuireParagraph {
  t: "p";
  id: string | number;
  runs: QuireRun[];
  pPr?: QuireParagraphProperties;
  rPr?: QuireRunProperties;
  [key: string]: unknown;
}

export interface QuireTableCellProperties {
  span?: number;
  w?: number;
  vMerge?: string;
  [key: string]: unknown;
}

export interface QuireTableCell {
  id?: string | number;
  blocks: QuireBlock[];
  tcPr: QuireTableCellProperties;
  [key: string]: unknown;
}

export interface QuireTableRowProperties {
  gridBefore?: number;
  header?: boolean;
  [key: string]: unknown;
}

export interface QuireTableRow {
  cells: QuireTableCell[];
  trPr?: QuireTableRowProperties;
  [key: string]: unknown;
}

export interface QuireTable {
  t: "tbl";
  id?: string | number;
  rows: QuireTableRow[];
  grid?: number[];
  [key: string]: unknown;
}

export type QuireBlock = QuireParagraph | QuireTable | { t: string; id?: string | number; [key: string]: unknown };

export interface QuireSection {
  pgW?: number;
  pgH?: number;
  mt?: number;
  mb?: number;
  ml?: number;
  mr?: number;
  gutter?: number;
  titlePg?: boolean;
  refs?: Record<string, Record<string, string>>;
  [key: string]: unknown;
}

export interface QuireStory {
  blocks: QuireBlock[];
  [key: string]: unknown;
}

export interface QuireDocument {
  main: QuireStory;
  sect?: QuireSection;
  settings?: { track?: boolean; evenOdd?: boolean; [key: string]: unknown };
  hf?: Record<string, QuireStory>;
  comments?: Record<string, unknown>;
  styles?: Record<string, unknown>;
  losses?: unknown[];
  [key: string]: unknown;
}

export interface QuirePos {
  p: QuireParagraph;
  o: number;
}

export interface QuireParaInfo {
  story?: unknown;
  parents?: unknown[];
  cont?: { blocks: QuireBlock[] };
  [key: string]: unknown;
}

export interface QuireModelReader {
  info(doc: QuireDocument, p: QuireParagraph): QuireParaInfo | null | undefined;
  ilen(item: QuireRun): number;
  parasBetween(doc: QuireDocument, a: QuireParagraph, b: QuireParagraph): QuireParagraph[];
  prevPara(doc: QuireDocument, p: QuireParagraph): QuireParagraph | null | undefined;
  nextPara(doc: QuireDocument, p: QuireParagraph): QuireParagraph | null | undefined;
  plen(p: QuireParagraph): number;
}

export type PlaceKind = "body" | "table" | "other";

export interface CaretDescription {
  paragraphId: string;
  paragraphIds: string[];
  paragraphs: number;
  from: number;
  to: number;
  collapsed: boolean;
  table: boolean;
  other: boolean;
  object: boolean;
  atStart: boolean;
  atEnd: boolean;
  objectBefore: boolean;
  objectAfter: boolean;
  paragraphHasObject: boolean;
  prev: PlaceKind | "";
  next: PlaceKind | "";
}

export type InputGateKind =
  | "text"
  | "split"
  | "line"
  | "break"
  | "backward"
  | "forward"
  | "word-backward"
  | "word-forward"
  | "delete"
  | "format";

export interface InputGateCaret {
  other: boolean;
  table: boolean;
  collapsed: boolean;
  object: boolean;
  paragraphs: number;
  paragraphHasObject: boolean;
  atStart: boolean;
  atEnd: boolean;
  objectBefore: boolean;
  objectAfter: boolean;
  prev: PlaceKind | "";
  next: PlaceKind | "";
}

export interface InputGateVerdict {
  allow: boolean;
  code: string;
}

/** 'body' (a top-level paragraph of the main story), 'table', or 'other'. */

export function placeOf(
  D: Pick<QuireModelReader, "info">,
  doc: QuireDocument,
  p: QuireParagraph | null | undefined,
): PlaceKind {
  if (!p) return "other";
  const info = D.info(doc, p);
  if (!info || info.story !== doc.main) return "other";
  return info.parents?.length ? "table" : "body";
}

export function objectIn(D: Pick<QuireModelReader, "ilen">, p: QuireParagraph, from: number, to: number): boolean {
  let at = 0;
  for (const item of p.runs) {
    const n = D.ilen(item);
    if (n && at < to && at + n > from && OBJECT_TYPES.has(item.t)) return true;
    at += n;
  }
  return false;
}

/**
 * What a selection from a to b (ordered model positions {p, o}) covers,
 * read from the model only.
 */

export function describe(D: QuireModelReader, doc: QuireDocument, a: QuirePos, b: QuirePos): CaretDescription {
  const paras = a.p === b.p ? [a.p] : D.parasBetween(doc, a.p, b.p);
  const places = paras.map((p) => placeOf(D, doc, p));
  const prev = D.prevPara(doc, a.p);
  const next = D.nextPara(doc, b.p);
  const len = D.plen(b.p);
  return {
    paragraphId: String(b.p.id),
    paragraphIds: paras.filter((_p, i) => places[i] === "body").map((p) => String(p.id)),
    paragraphs: paras.length,
    from: a.p === b.p ? a.o : 0,
    to: a.p === b.p ? b.o : len,
    collapsed: a.p === b.p && a.o === b.o,
    table: places.includes("table"),
    other: places.includes("other"),
    object: paras.some((p) => objectIn(D, p, p === a.p ? a.o : 0, p === b.p ? b.o : D.plen(p))),
    atStart: a.o === 0,
    atEnd: b.o === len,
    objectBefore: a.o > 0 && objectIn(D, a.p, a.o - 1, a.o),
    objectAfter: b.o < len && objectIn(D, b.p, b.o, b.o + 1),
    paragraphHasObject: paras.some((p) => objectIn(D, p, 0, D.plen(p))),
    prev: prev ? placeOf(D, doc, prev) : "",
    next: next ? placeOf(D, doc, next) : "",
  };
}

/**
 * May this input happen here? kind: text | split | line | break | backward |
 * forward | word-backward | word-forward | delete | format.
 * Returns { allow, code } — code names the refusal.
 */

export function gateInput(kind: InputGateKind | (string & {}), d: InputGateCaret | null | undefined): InputGateVerdict {
  const ok: InputGateVerdict = { allow: true, code: "" };
  const no = (code: string): InputGateVerdict => ({ allow: false, code });
  if (!d) return no("NO_CARET");
  if (d.other) return no("OUTSIDE_BODY");
  if (d.table) {
    // N10 门一: inside a table only the words in a cell may change. The
    // table's structure — rows, cells, a cell's own paragraphs split or
    // joined — stays read-only, and so do formatting into a cell, comments
    // (addComment's own gate) and find/replace (N3's skip). Both modes open
    // the same words: the upstream editor types into a real cell paragraph
    // through the one write-back path.
    if (kind === "format") return no("READ_ONLY_TABLE");
    if (!d.collapsed && d.object) return no("READ_ONLY_IMAGE");
    if (kind === "text" || kind === "delete") return d.paragraphs === 1 ? ok : no("READ_ONLY_TABLE");
    if (kind === "backward" || kind === "forward" || kind === "word-backward" || kind === "word-forward") {
      if (!d.collapsed) return d.paragraphs === 1 ? ok : no("READ_ONLY_TABLE");
      if ((kind === "word-backward" || kind === "word-forward") && d.paragraphHasObject) return no("READ_ONLY_IMAGE");
      const back = kind === "backward" || kind === "word-backward";
      // At a cell paragraph's edge the key would join it with the next
      // paragraph (or walk out of the cell): that is the table's structure.
      if (back ? d.atStart : d.atEnd) return no("READ_ONLY_TABLE");
      return (back ? d.objectBefore : d.objectAfter) ? no("READ_ONLY_IMAGE") : ok;
    }
    return no("READ_ONLY_TABLE"); // split / line: a cell's paragraphs are structure
  }
  if (kind === "break") return no("NOT_IN_SUBSET");
  if (kind === "format") return ok;
  if (!d.collapsed && d.object) return no("READ_ONLY_IMAGE");
  switch (kind) {
    case "text":
    case "delete":
    case "split":
    case "line":
      return ok;
    case "word-backward":
    case "word-forward":
    case "backward":
    case "forward": {
      if ((kind === "word-backward" || kind === "word-forward") && d.collapsed && d.paragraphHasObject)
        return no("READ_ONLY_IMAGE");
      if (!d.collapsed) return ok;
      const back = kind === "backward" || kind === "word-backward";
      const edge = back ? d.atStart : d.atEnd;
      if (edge) {
        // At a paragraph's edge the key joins two paragraphs (or drops a list mark).
        const neighbour = back ? d.prev : d.next;
        if (neighbour === "table") return no("READ_ONLY_TABLE");
        if (neighbour === "other") return no("OUTSIDE_BODY");
        return ok;
      }
      if (back ? d.objectBefore : d.objectAfter) return no("READ_ONLY_IMAGE");
      return ok;
    }
    default:
      return no("NOT_IN_SUBSET");
  }
}

export const REFUSAL_KEYS = Object.freeze({
  NO_CARET: "clio_write_reason_no_caret",
  OUTSIDE_BODY: "clio_write_reason_outside",
  READ_ONLY_TABLE: "clio_write_reason_table",
  READ_ONLY_IMAGE: "clio_write_reason_image",
  NOT_IN_SUBSET: "clio_write_reason_not_in_subset",
  DROP: "clio_write_reason_drop",
  PROTECTED: "clio_write_reason_protected",
  CONFIRM_OPEN: "clio_write_reason_confirming",
  DIALOG_OPEN: "clio_write_reason_dialog",
  RESELECT: "clio_write_reason_reselect",
  // N2b: the page view is read-only (first version); the way back is named in the words.
  PAGE_VIEW: "clio_write_reason_page_view",
  // S6 (board ⑤): a phone shows the flowing view only; the page view is a desk's.
  PHONE_FLOW: "clio_write_reason_phone_flow",
});

export function refusalKey(code: string | undefined, fallback = ""): string {
  if (!code) return fallback;
  return Object.hasOwn(REFUSAL_KEYS, code)
    ? ((REFUSAL_KEYS as Readonly<Record<string, string>>)[code] ?? fallback)
    : fallback;
}

/* --------------------------------------------- N2b: the paper, from the file */
// The page view's paper sizes come from the docx's own section properties
// (sect.pgW / pgH in points — the same numbers N10's picture column and the
// upstream page boxes are sized with). A size that is no named paper says its
// centimetres instead of borrowing a name; the px figures use D.PX and R.px's
// rounding so the strip and the drawn page box can never disagree.
export const PAPERS: readonly (readonly [string, number, number])[] = Object.freeze([
  ["A4", 595.3, 841.9] as const,
  ["Letter", 612, 792] as const,
  ["Legal", 612, 1008] as const,
  ["A5", 420, 595.3] as const,
  ["B5", 515.9, 728.5] as const,
]);

export const PX_PER_PT = 96 / 72;

export interface PageGeometry {
  widthPt: number;
  heightPt: number;
  widthPx: number;
  heightPx: number;
  widthCm: number;
  heightCm: number;
  paper: string;
  landscape: boolean;
  margins: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
}

// D.PX in the vendored dmodel

export function pageMetricsFrom(doc: Pick<QuireDocument, "sect"> | null | undefined): PageGeometry {
  const sect: QuireSection = doc?.sect ?? {};
  const w = Number(sect.pgW) || 612;
  const h = Number(sect.pgH) || 792;
  // N2c: the margins the file's own pgMar asks for (points), for the 文稿设置 display.
  const ptOf = (v: unknown) => Number(v) || 0;
  const pxOf = (pt: number) => Math.round(pt * PX_PER_PT * 100) / 100;
  const cmOf = (pt: number) => Math.round((pt / 72) * 2.54 * 10) / 10;
  const near = (a: number, b: number) => Math.abs(a - b) <= 1.5;
  const hit = PAPERS.find(
    (paper) => (near(paper[1], w) && near(paper[2], h)) || (near(paper[1], h) && near(paper[2], w)),
  );
  return {
    widthPt: w,
    heightPt: h,
    widthPx: pxOf(w),
    heightPx: pxOf(h),
    widthCm: cmOf(w),
    heightCm: cmOf(h),
    paper: hit ? hit[0] : "",
    landscape: w > h,
    margins: {
      top: cmOf(ptOf(sect.mt)),
      bottom: cmOf(ptOf(sect.mb)),
      left: cmOf(ptOf(sect.ml)),
      right: cmOf(ptOf(sect.mr)),
    },
  };
}

/* ----------------------------------------------------- comments, as data */
// Roots in order with their replies; a reply whose root is gone is kept as a window.

export interface ClioWriteCommentAnchor {
  quote?: string;
  [key: string]: unknown;
}

export interface ClioWriteComment {
  id: string | number;
  parentId?: string | number | null;
  author?: string;
  initials?: string;
  date?: string;
  done?: boolean;
  text?: string;
  anchor?: ClioWriteCommentAnchor | null;
  [key: string]: unknown;
}

export interface ClioWriteCommentThread {
  item: ClioWriteComment;
  replies: ClioWriteComment[];
}

export function groupComments(list: readonly ClioWriteComment[] | null | undefined): ClioWriteCommentThread[] {
  const byId = new Map<string, ClioWriteCommentThread>();
  const roots: ClioWriteCommentThread[] = [];
  for (const item of Array.isArray(list) ? list : []) byId.set(String(item.id), { item, replies: [] });
  for (const entry of byId.values()) {
    const parent = entry.item.parentId != null ? byId.get(String(entry.item.parentId)) : null;
    if (parent) parent.replies.push(entry.item);
    else roots.push(entry);
  }
  return roots;
}

export const baseId = (commandId: string): string => commandId;
