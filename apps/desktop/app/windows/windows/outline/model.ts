// What the Outline's two views show, worked out from the outline tree: pure
// functions of the tree, the project and the window's selection, so they read
// the same in the window and in a contract.
//
// The rows and cards are a rendering of the tree, and the tree is a reading of
// the string (markdownOutlineTree). Nothing here writes anything.

import { tr } from "../../../core/config.ts";
import { stripMarkdownInlineSyntax } from "../../../core/markdown.ts";
import { countTextWords } from "../../../features/teachtext-accessories.ts";
import type { OutlineCard, OutlineTreeRow } from "./view.tsx";

// A section's own words plus its subsections', so a collapsed section still
// says what is under it rather than reading as empty.
export function outlineNodeWordCount(node: OutlineNode): number {
  const own = typeof countTextWords === "function" ? countTextWords(node.lead || "") : 0;
  return (node.children || []).reduce((total, child) => total + outlineNodeWordCount(child), own);
}

// One row of the list view. Finder's Size column, and for the same reason: it
// says which section is still a shell. A count, never a target -- the target
// was dropped because a deficit meter multiplies pressure, and this is a fact
// about what is there.
export function outlineTreeRowData(node: OutlineNode, hasChildren: boolean, collapsed: boolean): OutlineTreeRow {
  const words = outlineNodeWordCount(node);
  return {
    id: String(node.id || ""),
    title: String(node.title || tr("new_outline_section")),
    level: Number(node.level),
    hasChildren,
    collapsed,
    sizeLabel: words ? String(tr("outline_tree_words", words)) : String(tr("outline_tree_shell")),
    sizeEmpty: !words,
  };
}

export function outlineTreeRows(tree: OutlineTree, collapsedIds: ReadonlySet<string>): OutlineTreeRow[] {
  const rows: OutlineTreeRow[] = [];
  tree.sections.forEach((section) => {
    const children = section.children || [];
    const collapsed = collapsedIds.has(section.id);
    rows.push(outlineTreeRowData(section, children.length > 0, collapsed));
    if (collapsed) return;
    for (const child of children) rows.push(outlineTreeRowData(child, false, false));
  });
  return rows;
}

// A section can only land among sections; a subsection only among the children
// of some section. The dragged row is still in the list while it is being
// dragged, so the index counts it -- outlineTreeMoveTo takes that off again.
export function outlineTreeDropTarget(
  rows: readonly HTMLElement[],
  slot: number,
  level: number,
): { parentId: string; index: number } | null {
  const isChild = (row: HTMLElement | undefined) => Boolean(row?.classList.contains("is-child"));

  if (level === 2) {
    let index = 0;
    for (let at = 0; at < slot; at += 1) if (!isChild(rows[at])) index += 1;
    return { parentId: "", index };
  }

  let parentId = "";
  let index = 0;
  for (let at = 0; at < slot; at += 1) {
    if (isChild(rows[at])) index += 1;
    else {
      parentId = rows[at]?.dataset.outlineId || "";
      index = 0;
    }
  }
  return parentId ? { parentId, index } : null;
}

// --- The card board --------------------------------------------------------
//
// Free placement stores ONLY a layout map (id -> x,y) beside the project's
// other view state. It never edits the document: moving a card around the
// board is looking, not writing.
export const OUTLINE_CARD_WIDTH = 200;
export const OUTLINE_CARD_HEIGHT = 108;
export const OUTLINE_CARD_GAP = 16;

// The first non-empty line of a section's own text, stripped of Markdown --
// enough to recognize the card by without opening it.
export function outlineCardSnippet(node: OutlineNode): string {
  const line =
    String(node?.lead || "")
      .split("\n")
      .map((item) => item.trim())
      .find(Boolean) || "";
  return stripMarkdownInlineSyntax(line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ""));
}

// "Holds text": a Section Draft exists for this record and has something
// written in it. Matched by id, the same way writeSelectedOutlineSection and
// the review-desk linkage match a draft to its section.
export function outlineCardHoldsPen(node: OutlineNode, project: ProjectRecord | null): boolean {
  return (project?.drafts || []).some((draft) => draft.sectionId === node.id && String(draft.body || "").trim());
}

type CardLayout = Record<string, { x: number; y: number }>;

// Read the layout map and drop entries for ids the tree no longer has. Prunes
// silently on read; only a caller that actually changed something saves.
export function outlineCardLayout(
  project: ProjectRecord | null,
  ids: readonly string[],
): { layout: CardLayout; pruned: boolean } {
  const stored = project?.outlineCardLayout || {};
  const live = new Set(ids);
  const layout: CardLayout = {};
  let pruned = false;
  Object.keys(stored).forEach((id) => {
    const at = stored[id];
    if (live.has(id)) {
      if (at) layout[id] = at;
    } else pruned = true;
  });
  if (project && pruned) project.outlineCardLayout = layout;
  return { layout, pruned };
}

export function outlineCardDefaultPosition(index: number): { x: number; y: number } {
  const columns = 3;
  const col = index % columns;
  const row = Math.floor(index / columns);
  return {
    x: OUTLINE_CARD_GAP + col * (OUTLINE_CARD_WIDTH + OUTLINE_CARD_GAP),
    y: OUTLINE_CARD_GAP + row * (OUTLINE_CARD_HEIGHT + OUTLINE_CARD_GAP),
  };
}

// One card of the board. The window keeps the board and its gestures; this is
// what a card shows.
export function outlineCardData(
  node: OutlineNode,
  index: number,
  project: ProjectRecord | null,
  layout: CardLayout,
  selectedId: string,
): OutlineCard {
  const at = layout[node.id] || outlineCardDefaultPosition(index);
  const classes = ["outline-card"];
  if (node.level === 3) classes.push("is-child");
  if (node.id === selectedId) classes.push("is-selected");
  if (outlineCardHoldsPen(node, project)) classes.push("holds-pen");
  if (outlineNodeWordCount(node) > 0) classes.push("has-content");

  return {
    id: String(node.id || ""),
    className: classes.join(" "),
    x: Number(at.x) || 0,
    y: Number(at.y) || 0,
    selected: node.id === selectedId,
    title: String(node.title || tr("new_outline_section")),
    snippet: String(outlineCardSnippet(node) || ""),
  };
}

export function outlineCardsFlatNodes(tree: OutlineTree): OutlineNode[] {
  const nodes: OutlineNode[] = [];
  (tree.sections || []).forEach((section) => {
    nodes.push(section);
    for (const child of section.children || []) nodes.push(child);
  });
  return nodes;
}
