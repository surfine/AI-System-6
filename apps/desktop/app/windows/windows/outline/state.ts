// The Outline window's own state: which row and card are selected, which
// sections are collapsed. All of it is about looking, not about content -- the
// document is project.outline, owned by the writing route's record layer.
//
// Held in signals so the window repaints itself when it changes (see the
// effects in window.ts) and so classic code reads the same value through
// outlineTreeSelection() instead of a copy that could go stale.

import { signal } from "@preact/signals";

export const outlineTreeSelectedId = signal("");
export const outlineTreeCollapsed = signal<ReadonlySet<string>>(new Set());
export const outlineCardsSelectedId = signal("");

export function setOutlineTreeCollapsed(id: string, collapsed: boolean): void {
  const next = new Set(outlineTreeCollapsed.value);
  if (collapsed) next.add(id);
  else next.delete(id);
  outlineTreeCollapsed.value = next;
}

// Which view the Outline opens in. The list is the default now: the sections
// are the thing, and the text is how they are stored. A writer who prefers the
// text keeps it -- the preference is theirs, not the document's, so it lives
// beside the focus mode rather than in the project record.
export const OUTLINE_VIEW_STORAGE_KEY = "ai-system6-outline-view";

// The card board is a third view of the same document; whether it is open is
// remembered the same way.
export const OUTLINE_CARDS_STORAGE_KEY = "ai-system6-outline-cards-view";

export function storedOutlineView(): "text" | "tree" {
  let stored = "";
  try {
    stored = String(localStorage.getItem(OUTLINE_VIEW_STORAGE_KEY) || "").trim();
  } catch {}
  return stored === "text" ? "text" : "tree";
}

export function rememberOutlineView(view: "text" | "tree"): void {
  try {
    localStorage.setItem(OUTLINE_VIEW_STORAGE_KEY, view);
  } catch {}
}

export function storedOutlineCardsOpen(): boolean {
  try {
    return localStorage.getItem(OUTLINE_CARDS_STORAGE_KEY) === "cards";
  } catch {
    return false;
  }
}

export function rememberOutlineCardsOpen(open: boolean): void {
  try {
    localStorage.setItem(OUTLINE_CARDS_STORAGE_KEY, open ? "cards" : "");
  } catch {}
}
