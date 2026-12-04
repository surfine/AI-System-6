// The Outline window's two read-only views of the outline: the list
// (#outline-tree) and the card board (#outline-cards). Pure components: what
// they show comes in as props from window.ts, which owns the state, the
// gestures and the document road. The outline text beside them is the
// phase's one editable surface; it is not drawn here, and nothing here
// writes it (ruling 2026-11-17, IME).
//
// The markup is the classic builders', so styles/ and every appearance read
// it unchanged.

import { ProjectDiskEmpty } from "../../islands/project-disk-empty.tsx";

export interface OutlineTreeRow {
  id: string;
  title: string;
  /** Markdown heading level: 2 is a section, 3 a child. */
  level: number;
  hasChildren: boolean;
  collapsed: boolean;
  /** "1,200 words", or the shell label when the section is still empty. */
  sizeLabel: string;
  sizeEmpty: boolean;
}

export interface OutlineTreeViewProps {
  rows: readonly OutlineTreeRow[];
  selectedId: string;
  emptyMessage: string;
}

// Finder's own grammar for a tree: a row per section, subsections indented
// under it, a disclosure triangle where there is something to disclose, and
// reverse video for what is selected. Selection reuses the shared .is-selected
// state class, so every appearance's own selected twin applies to it.
export function OutlineTreeView({ rows, selectedId, emptyMessage }: OutlineTreeViewProps) {
  if (!rows.length) return <ProjectDiskEmpty message={emptyMessage} className="empty-folder-note" />;
  return (
    <>
      {rows.map((row) => {
        const classes = ["outline-tree-row"];
        if (row.level === 3) classes.push("is-child");
        if (row.id && row.id === selectedId) classes.push("is-selected");
        return (
          <button
            key={row.id}
            type="button"
            class={classes.join(" ")}
            role="treeitem"
            data-outline-id={row.id}
            aria-level={row.level - 1}
            aria-expanded={row.hasChildren ? (row.collapsed ? "false" : "true") : undefined}
          >
            <span class="outline-tree-twisty" aria-hidden="true">
              {row.hasChildren ? (row.collapsed ? "▶" : "▼") : ""}
            </span>
            <span class="outline-tree-grip" aria-hidden="true" />
            <span class="outline-tree-title">{row.title}</span>
            <span class={row.sizeEmpty ? "outline-tree-size outline-tree-size-empty" : "outline-tree-size"}>
              {row.sizeLabel}
            </span>
          </button>
        );
      })}
    </>
  );
}

export interface OutlineCard {
  id: string;
  /** The class list the window decided (selected, child, holds-pen, has-content). */
  className: string;
  x: number;
  y: number;
  /** The window's selection: aria-selected, and the board's one tab stop. */
  selected: boolean;
  title: string;
  snippet: string;
}

export interface OutlineCardsViewProps {
  cards: readonly OutlineCard[];
  emptyMessage: string;
}

// The board is a listbox (role="listbox" on #outline-cards) and each card an
// option: one selected card, one tab stop (roving tabindex); the window's
// keydown handler moves the selection. Owner ruling 2026-11-20.
export function OutlineCardsView({ cards, emptyMessage }: OutlineCardsViewProps) {
  if (!cards.length) return <ProjectDiskEmpty message={emptyMessage} className="empty-folder-note" />;
  const tabStop = cards.find((card) => card.selected)?.id ?? cards[0]?.id;
  return (
    <>
      {cards.map((card) => (
        <button
          key={card.id}
          type="button"
          class={card.className}
          role="option"
          aria-selected={card.selected ? "true" : "false"}
          tabIndex={card.id === tabStop ? 0 : -1}
          data-outline-card-id={card.id}
          style={`left:${card.x}px;top:${card.y}px`}
        >
          <span class="outline-card-grip" aria-hidden="true" />
          <span class="outline-card-pen" aria-hidden="true" />
          <span class="outline-card-diamond" aria-hidden="true" />
          <span class="outline-card-title">{card.title}</span>
          {card.snippet ? <span class="outline-card-snippet">{card.snippet}</span> : null}
        </button>
      ))}
    </>
  );
}
