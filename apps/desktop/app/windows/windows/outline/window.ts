// The Outline window, whole: its views, its state, its gestures and its
// commands (stack plan P3; the template every later window copies, see
// internal/plans/P3-TS-WINDOW-TEMPLATE.md).
//
// What it owns: the list (#outline-tree) and the card board (#outline-cards),
// which of them is showing, what is selected and collapsed, dragging, and the
// structural commands the menus and keys reach. What it does not own: the
// document. project.outline is the writing route's record; every structural
// edit takes the one road, applyOutlineTreeEdit (writing-flow.js), and the
// outline text (#outline-content) stays the phase's one editable surface,
// never drawn or written by Preact (ruling 2026-11-17, IME).
//
// The classic desk calls this window by the names it always used
// (renderOutlineTree, setOutlineTreeOpen, ...): installOutlineWindow() puts
// them on window, and apps/desktop/types/desk-globals.d.ts types them for the
// desk's checkJs. Everything this file needs from the classic desk is declared
// in ../../classic-desk.d.ts.

import { effect, type Signal } from "@preact/signals";
import { h } from "preact";
import { tr } from "../../../core/config.ts";
import { outlineTreeDemote, outlineTreeFind, outlineTreeMove, outlineTreePromote } from "../../../core/markdown.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import { getActiveProject } from "../../../features/project-disk.ts";
import { drawInto } from "../../slot.ts";
import {
  outlineCardData,
  outlineCardLayout,
  outlineCardsFlatNodes,
  outlineNodeWordCount,
  outlineTreeDropTarget,
  outlineTreeRows as outlineTreeRowsFor,
} from "./model.ts";
import {
  outlineCardsSelectedId,
  outlineTreeCollapsed,
  outlineTreeSelectedId,
  rememberOutlineCardsOpen,
  rememberOutlineView,
  setOutlineTreeCollapsed,
  storedOutlineCardsOpen,
  storedOutlineView,
} from "./state.ts";
import { OutlineCardsView, OutlineTreeView } from "./view.tsx";
import { draftBodyInput, draftSectionSelectEl, outlineContentEl, outlinePreviewEl, outlineTreeEl } from "../../../../app.ts";

type TreeOperation = (tree: OutlineTree, id: string) => unknown;

// Once wireOutlineTree has run, an effect repaints each view whenever its
// signals change. A write that changes nothing raises no effect, but the
// classic selectors always repainted (that is how a selection call also
// picked up a changed document), so an unchanged value, or a change before
// the effects exist, is painted here directly.
let effectsWired = false;
function setAndPaint(state: Signal<string>, value: string, paint: () => void): void {
  const unchanged = state.peek() === value;
  state.value = value;
  if (unchanged || !effectsWired) paint();
}

// --- The outline as a list ---------------------------------------------------

export function renderOutlineTree(project: ProjectRecord | null = getActiveProject()): void {
  if (!outlineTreeEl) return;
  const tree = markdownOutlineTree(window.AISystem6WritingFlow.currentOutlineMarkdown(project) || "");
  drawInto(
    outlineTreeEl,
    "outline:tree",
    h(OutlineTreeView, {
      rows: outlineTreeRowsFor(tree, outlineTreeCollapsed.value),
      selectedId: outlineTreeSelectedId.value,
      emptyMessage: String(tr("outline_tree_empty")),
    }),
  );
}

function outlineTreeVisibleIds(): string[] {
  return Array.from(outlineTreeEl?.querySelectorAll<HTMLElement>("[data-outline-id]") || [])
    .map((row) => row.dataset.outlineId || "")
    .filter(Boolean);
}

/** Classic readers (menu state, guest tools) ask for the selection through this, never a copy. */
export function outlineTreeSelection(): string {
  return outlineTreeSelectedId.value;
}

export function selectOutlineTreeRow(id: unknown): void {
  setAndPaint(outlineTreeSelectedId, String(id || ""), () => renderOutlineTree());
  outlineTreeEl?.querySelector(".outline-tree-row.is-selected")?.scrollIntoView({ block: "nearest" });
}

function moveOutlineTreeSelection(step: number): void {
  const ids = outlineTreeVisibleIds();
  if (!ids.length) return;
  const at = ids.indexOf(outlineTreeSelectedId.value);
  const next = at < 0 ? 0 : Math.max(0, Math.min(ids.length - 1, at + step));
  selectOutlineTreeRow(ids[next]);
}

// Restructuring goes through the same road every other structural edit takes.
// The selection follows the node rather than the position: after a move, the
// writer is still on the thing they moved.
export function restructureOutlineTree(operation: TreeOperation): boolean {
  const project = getActiveProject();
  if (!project || !outlineTreeSelectedId.value) return false;

  const id = outlineTreeSelectedId.value;
  const edit = window.applyOutlineTreeEdit(project, (tree) => operation(tree, id));
  if (!edit) {
    setStatus(tr("outline_tree_refused"));
    return false;
  }

  window.AISystem6DeskState.saveDeskState();
  window.AISystem6WritingFlow.renderPipeline();
  // A node demoted into a collapsed section would otherwise vanish: the writer
  // moves something and it is simply not there any more. Whatever it landed
  // inside gets opened, so a move is always visible.
  const landed = outlineTreeFind(
    markdownOutlineTree(window.AISystem6WritingFlow.currentOutlineMarkdown(project) || ""),
    id,
  );
  if (landed?.parent?.id) setOutlineTreeCollapsed(landed.parent.id, false);
  selectOutlineTreeRow(id);
  return true;
}

// Switching views is not switching documents: the same Markdown is behind
// both, so the tree can be opened and closed without anything being saved,
// converted, or lost.
export function outlineEditorShell(): HTMLElement | null {
  return outlineContentEl?.closest<HTMLElement>(".mde-surface") || outlineContentEl;
}

export function outlineTreeIsOpen(): boolean {
  return Boolean(outlineTreeEl && !outlineTreeEl.classList.contains("is-hidden"));
}

export function setOutlineTreeOpen(open: boolean, { remember = true, focus = true } = {}): void {
  if (!outlineTreeEl || !outlineContentEl) return;

  const container = outlineTreeEl.closest(".teachtext-editor-container");
  if (open) {
    if (outlinePreviewEl && !outlinePreviewEl.classList.contains("is-hidden")) {
      window.toggleTeachTextSurfacePreview("outline");
    }
    renderOutlineTree();
    outlineTreeEl.classList.remove("is-hidden");
    // The shell, not the textarea. The ink is painted on a sibling overlay
    // inside .mde-surface, so hiding the textarea alone leaves the words on
    // screen with the tree underneath them.
    outlineEditorShell()?.classList.add("is-hidden");
    container?.classList.add("is-outlining");
    if (focus) outlineTreeEl.focus();
  } else {
    outlineTreeEl.classList.add("is-hidden");
    outlineEditorShell()?.classList.remove("is-hidden");
    container?.classList.remove("is-outlining");
    if (focus) outlineContentEl.focus();
  }
  if (remember) rememberOutlineView(open ? "tree" : "text");
  if (typeof updateMenuState === "function") updateMenuState();
}

export function toggleOutlineTreeView(): void {
  setOutlineTreeOpen(!outlineTreeIsOpen());
  setStatus(tr(outlineTreeIsOpen() ? "outline_tree_opened" : "outline_tree_closed"));
}

// Enter and a double click take the writer to that section in the text view.
// The two views are the same document, so "go to it" is a scroll, not a
// conversion.
export function revealOutlineSectionInText(id: string): void {
  const markdown = window.AISystem6WritingFlow.currentOutlineMarkdown() || "";
  const node = outlineTreeFind(markdownOutlineTree(markdown), id)?.node;
  if (!node) return;

  setOutlineTreeOpen(false);
  const heading = markdownOutlineHeading(node);
  const at = markdown.indexOf(heading);
  if (at < 0 || !outlineContentEl) return;
  outlineContentEl.selectionStart = at;
  outlineContentEl.selectionEnd = at + heading.length;
  outlineContentEl.dispatchEvent(new Event("select"));
}

// Every structural move is a menu command as well as a gesture. Dragging is a
// desktop accelerator; the commands are the path that works with a keyboard,
// with a screen reader, and on a phone -- which has no Option key to hold, and
// where a list that scrolls cannot also have rows that drag.
export function outlineTreeCommand(operation: TreeOperation): void {
  if (!outlineTreeSelectedId.value) {
    setStatus(tr("outline_tree_select_first"));
    return;
  }
  restructureOutlineTree(operation);
}

// --- Dragging rows -----------------------------------------------------------
//
// A list that scrolls under a finger cannot also have rows that drag it:
// touch-action is decided when the gesture begins, not when we work out what
// the finger meant. So the row carries a grip. The grip alone takes the
// gesture (touch-action: none); the rest of the row keeps panning, so the list
// still scrolls. A mouse or a pen may drag from anywhere on the row, having no
// such conflict.

let outlineDrag: { id: string; from: number; active: boolean } | null = null;

function outlineTreeRowElements(): HTMLElement[] {
  return Array.from(outlineTreeEl?.querySelectorAll<HTMLElement>("[data-outline-id]") || []);
}

// Which gap the pointer is in: the number of rows whose middle is above it.
function outlineTreeDropSlot(clientY: number): { rows: HTMLElement[]; slot: number } {
  const rows = outlineTreeRowElements();
  for (let index = 0; index < rows.length; index += 1) {
    const rect = rows[index]?.getBoundingClientRect();
    if (rect && clientY < rect.top + rect.height / 2) return { rows, slot: index };
  }
  return { rows, slot: rows.length };
}

function paintOutlineDropLine(clientY: number): void {
  const { rows, slot } = outlineTreeDropSlot(clientY);
  for (const row of rows) row.classList.remove("is-drop-before", "is-drop-after");
  if (!rows.length) return;
  if (slot >= rows.length) rows[rows.length - 1]?.classList.add("is-drop-after");
  else rows[slot]?.classList.add("is-drop-before");
}

function endOutlineDrag(): void {
  for (const row of outlineTreeRowElements()) row.classList.remove("is-drop-before", "is-drop-after");
  outlineTreeEl?.classList.remove("is-dragging");
  outlineDrag = null;
}

function dropOutlineDrag(id: string, clientY: number): void {
  const level =
    outlineTreeFind(markdownOutlineTree(window.AISystem6WritingFlow.currentOutlineMarkdown() || ""), id)?.node?.level ||
    2;
  const { rows, slot } = outlineTreeDropSlot(clientY);
  const target = outlineTreeDropTarget(rows, slot, level);
  if (!target) {
    setStatus(tr("outline_tree_refused"));
    return;
  }
  restructureOutlineTree((tree, nodeId) => outlineTreeMoveTo(tree, nodeId, target.parentId, target.index));
}

function wireOutlineTreeDrag(tree: HTMLElement): void {
  tree.addEventListener("pointerdown", (event) => {
    const target = event.target as Element | null;
    const row = target?.closest?.<HTMLElement>("[data-outline-id]");
    if (!row || target?.closest(".outline-tree-twisty")) return;
    // A finger has to start on the grip; anything else it does here is a scroll.
    if (event.pointerType === "touch" && !target?.closest(".outline-tree-grip")) return;
    outlineDrag = { id: row.dataset.outlineId || "", from: event.clientY, active: false };
  });

  tree.addEventListener("pointermove", (event) => {
    if (!outlineDrag) return;
    if (!outlineDrag.active) {
      if (Math.abs(event.clientY - outlineDrag.from) < 4) return;
      outlineDrag.active = true;
      // Capture on the container: selecting re-renders the rows, and a capture
      // held by a row would die with the element that held it.
      tree.setPointerCapture(event.pointerId);
      tree.classList.add("is-dragging");
      selectOutlineTreeRow(outlineDrag.id);
    }
    paintOutlineDropLine(event.clientY);
  });

  tree.addEventListener("pointerup", (event) => {
    const drag = outlineDrag;
    const y = event.clientY;
    endOutlineDrag();
    if (drag?.active) dropOutlineDrag(drag.id, y);
  });

  tree.addEventListener("pointercancel", endOutlineDrag);

  tree.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && outlineDrag) endOutlineDrag();
  });
}

// --- The outline as a corkboard ----------------------------------------------
//
// A third view of the same document, alongside the text and the list: free
// placement so a writer can pin sections into a working order before the
// writing order is settled, and one deliberate gesture -- dragging a card's
// grip onto another -- that actually reorders the records, through the same
// funnel every other structural edit takes.

let outlineCardDrag: {
  id: string;
  reorder: boolean;
  offsetX: number;
  offsetY: number;
  hostRect: DOMRect;
  active: boolean;
} | null = null;

function outlineCardsEl(): HTMLElement | null {
  return document.getElementById("outline-cards");
}

export function outlineCardsIsOpen(): boolean {
  const cards = outlineCardsEl();
  return Boolean(cards && !cards.classList.contains("is-hidden"));
}

export function setOutlineCardsOpen(open: boolean, { remember = true, focus = true } = {}): void {
  const cards = outlineCardsEl();
  if (!cards || !outlineContentEl) return;

  if (open) {
    // The board and the tree are two readings of the same list; showing both
    // at once would just be the tree twice.
    if (outlineTreeIsOpen()) setOutlineTreeOpen(false, { remember: false, focus: false });
    if (outlinePreviewEl && !outlinePreviewEl.classList.contains("is-hidden")) window.toggleTeachTextSurfacePreview("outline");
    renderOutlineCards();
    cards.classList.remove("is-hidden");
    outlineEditorShell()?.classList.add("is-hidden");
    if (focus) cards.focus?.();
  } else {
    cards.classList.add("is-hidden");
    outlineEditorShell()?.classList.remove("is-hidden");
    if (focus) outlineContentEl.focus();
  }
  if (remember) rememberOutlineCardsOpen(open);
  if (typeof updateMenuState === "function") updateMenuState();
}

export function toggleOutlineCardsView(): void {
  setOutlineCardsOpen(!outlineCardsIsOpen());
  setStatus(tr(outlineCardsIsOpen() ? "outline_cards_opened" : "outline_cards_closed"));
}

export function renderOutlineCards(project: ProjectRecord | null = getActiveProject()): void {
  const cards = outlineCardsEl();
  if (!cards) return;

  const tree = markdownOutlineTree(window.AISystem6WritingFlow.currentOutlineMarkdown(project) || "");
  const nodes = outlineCardsFlatNodes(tree);
  const emptyMessage = String(tr("outline_tree_empty"));
  if (!nodes.length) {
    drawInto(cards, "outline:cards", h(OutlineCardsView, { cards: [], emptyMessage }));
    return;
  }
  // A selection whose section is gone is dropped; peek() so this read does
  // not make the painting effect depend on its own write.
  const selected = outlineCardsSelectedId.value;
  const stillThere = !selected || nodes.some((node) => node.id === selected);
  if (!stillThere) outlineCardsSelectedId.value = "";
  const selectedId = outlineCardsSelectedId.peek();

  const { layout, pruned } = outlineCardLayout(
    project,
    nodes.map((node) => node.id),
  );
  if (pruned) window.AISystem6DeskState.saveDeskState();

  drawInto(
    cards,
    "outline:cards",
    h(OutlineCardsView, {
      cards: nodes.map((node, index) => outlineCardData(node, index, project, layout, selectedId)),
      emptyMessage,
    }),
  );
}

export function selectOutlineCard(id: unknown): void {
  setAndPaint(outlineCardsSelectedId, String(id || ""), () => renderOutlineCards());
}

export function openOutlineCard(id: string): void {
  setOutlineCardsOpen(false, { remember: false });
  revealOutlineSectionInText(id);
}

function endOutlineCardDrag(): void {
  outlineCardsEl()?.classList.remove("is-dragging");
  outlineCardDrag = null;
}

// Deliberate reorder: dropping a card (by its grip) onto another card moves
// it to just after that card in the record list, through applyOutlineTreeEdit
// -- never a direct edit of the layout map or the string.
export function reorderOutlineCardOnto(draggedId: string, targetId: string): void {
  const project = getActiveProject();
  if (!project || !draggedId || !targetId || draggedId === targetId) return;

  const tree = markdownOutlineTree(window.AISystem6WritingFlow.currentOutlineMarkdown(project) || "");
  const target = outlineTreeFind(tree, targetId);
  if (!target) return;
  const parentId = target.parent ? target.parent.id : "";
  const index = target.siblings.indexOf(target.node) + 1;

  const edit = window.applyOutlineTreeEdit(project, (liveTree) => outlineTreeMoveTo(liveTree, draggedId, parentId, index));
  if (!edit) {
    setStatus(tr("outline_tree_refused"));
    return;
  }
  window.AISystem6DeskState.saveDeskState();
  window.AISystem6WritingFlow.renderPipeline();
  renderOutlineCards();
  outlineCardsSelectedId.value = draggedId;
}

function cardUnder(event: PointerEvent): HTMLElement | null {
  return (
    document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-outline-card-id]") || null
  );
}

function wireOutlineCardDrag(cards: HTMLElement): void {
  cards.addEventListener("pointerdown", (event) => {
    const target = event.target as Element | null;
    const card = target?.closest?.<HTMLElement>("[data-outline-card-id]");
    if (!card) return;
    const id = card.dataset.outlineCardId || "";
    selectOutlineCard(id);
    const isGrip = Boolean(target?.closest(".outline-card-grip"));
    // A finger not on the grip pans the board rather than moving a card.
    if (event.pointerType === "touch" && !isGrip) return;
    const rect = card.getBoundingClientRect();
    const hostRect = cards.getBoundingClientRect();
    outlineCardDrag = {
      id,
      reorder: isGrip,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      hostRect,
      active: false,
    };
  });

  cards.addEventListener("pointermove", (event) => {
    if (!outlineCardDrag) return;
    if (!outlineCardDrag.active) {
      outlineCardDrag.active = true;
      cards.setPointerCapture(event.pointerId);
      cards.classList.add("is-dragging");
    }
    const card = cards.querySelector<HTMLElement>(`[data-outline-card-id="${CSS.escape(outlineCardDrag.id)}"]`);
    if (!card) return;
    const x = Math.max(0, event.clientX - outlineCardDrag.hostRect.left - outlineCardDrag.offsetX);
    const y = Math.max(0, event.clientY - outlineCardDrag.hostRect.top - outlineCardDrag.offsetY);
    card.style.setProperty("--outline-card-x", `${x}px`);
    card.style.setProperty("--outline-card-y", `${y}px`);
    if (outlineCardDrag.reorder) {
      for (const el of cards.querySelectorAll(".outline-card.is-drop-target")) el.classList.remove("is-drop-target");
      const under = cardUnder(event);
      if (under && under !== card) under.classList.add("is-drop-target");
    }
  });

  cards.addEventListener("pointerup", (event) => {
    const drag = outlineCardDrag;
    for (const el of cards.querySelectorAll(".outline-card.is-drop-target")) el.classList.remove("is-drop-target");
    endOutlineCardDrag();
    if (!drag?.active) return;

    if (drag.reorder) {
      const targetId = cardUnder(event)?.dataset.outlineCardId;
      if (targetId) {
        reorderOutlineCardOnto(drag.id, targetId);
        return;
      }
    }

    // Free placement: only the layout map changes.
    const project = getActiveProject();
    const card = cards.querySelector<HTMLElement>(`[data-outline-card-id="${CSS.escape(drag.id)}"]`);
    if (!project || !card) return;
    project.outlineCardLayout = { ...(project.outlineCardLayout || {}) };
    project.outlineCardLayout[drag.id] = {
      x: parseFloat(card.style.getPropertyValue("--outline-card-x")) || 0,
      y: parseFloat(card.style.getPropertyValue("--outline-card-y")) || 0,
    };
    project.updatedAt = new Date().toISOString();
    window.AISystem6DeskState.saveDeskState();
  });

  cards.addEventListener("pointercancel", endOutlineCardDrag);

  cards.addEventListener("dblclick", (event) => {
    const id = (event.target as Element | null)?.closest?.<HTMLElement>("[data-outline-card-id]")?.dataset
      .outlineCardId;
    if (id) openOutlineCard(id);
  });

  cards.addEventListener("keydown", (event) => {
    const card = (event.target as Element | null)?.closest?.<HTMLElement>("[data-outline-card-id]");
    if (!card) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openOutlineCard(card.dataset.outlineCardId || "");
      return;
    }
    // The board is a listbox: arrows and Home/End move the selection (and
    // the one tab stop) through the cards in record order.
    const all = [...cards.querySelectorAll<HTMLElement>("[data-outline-card-id]")];
    const at = all.indexOf(card);
    const steps: Record<string, number> = {
      ArrowDown: at + 1,
      ArrowRight: at + 1,
      ArrowUp: at - 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: all.length - 1,
    };
    const next = steps[event.key];
    const target = next === undefined ? null : all[next];
    if (!target) return;
    event.preventDefault();
    const id = target.dataset.outlineCardId || "";
    selectOutlineCard(id);
    cards.querySelector<HTMLElement>(`[data-outline-card-id="${CSS.escape(id)}"]`)?.focus();
  });
}

// --- Paste and "write this section" -----------------------------------------

// Pasting into the list. The free-text outline could take a block of Markdown
// and sort it out later; the list must not be where that stops working.
//
// Pasted sections land after whatever is selected, or at the end when nothing
// is. A subsection cannot be first at the top level, so a pasted subsection
// arriving with no section to belong to is raised to one rather than dropped.
export async function pasteOutlineMarkdown(text: unknown): Promise<number> {
  const project = getActiveProject();
  const nodes = markdownOutlineNodesFromPaste(String(text || ""));
  if (!project || !nodes.length) return 0;

  const edit = window.applyOutlineTreeEdit(project, (tree) => {
    const selected = outlineTreeSelectedId.value;
    const found = selected ? outlineTreeFind(tree, selected) : null;
    const anchorSection = found?.parent || found?.node || null;
    let at = anchorSection ? tree.sections.indexOf(anchorSection) + 1 : tree.sections.length;

    nodes.forEach((node) => {
      if (node.level === 3) {
        node.level = 2;
        node.children = node.children || [];
      }
      tree.sections.splice(at, 0, node);
      at += 1;
    });
    return nodes.length;
  });

  if (!edit) return 0;
  // The paste is already in the outline tree in memory; only claim it landed
  // once the desk save actually confirms it, matching insertDocMapNodeAsOutline.
  const saved = await window.AISystem6DeskState.saveDeskState();
  window.AISystem6WritingFlow.renderPipeline();
  renderOutlineTree();
  setStatus(saved ? tr("outline_tree_pasted", nodes.length) : tr("outline_tree_pasted_unsaved", nodes.length));
  return nodes.length;
}

// From the list to the desk. Section Drafts are one per `##`, so a subsection
// takes the writer to the section that holds it -- that is where its words are
// written. Matching by id is the whole point of ids: no title, no position.
export function writeSelectedOutlineSection(): void {
  const project = getActiveProject();
  const selected = outlineTreeSelectedId.value;
  if (!project || !selected) {
    setStatus(tr("outline_tree_select_first"));
    return;
  }

  const found = outlineTreeFind(
    markdownOutlineTree(window.AISystem6WritingFlow.currentOutlineMarkdown(project) || ""),
    selected,
  );
  const sectionId = found?.parent?.id || found?.node?.id || "";
  const refs = window.syncDraftsFromProjectOutline(project);
  const index = refs.findIndex((ref) => String(ref.draft?.sectionId || "") === sectionId);
  if (index < 0) {
    setStatus(tr("outline_tree_no_draft"));
    return;
  }

  window.selectEnsuredDraftRef(refs, index);
  if (draftSectionSelectEl) draftSectionSelectEl.value = String(index);
  window.AISystem6WritingFlow.renderPipeline();
  window.AISystem6WindowManager.openWindow("sectionDrafts");
  requestAnimationFrame(() => draftBodyInput?.focus());
}

// --- Wiring ------------------------------------------------------------------

let outlineTreeWired = false;

export function wireOutlineTree(): void {
  if (outlineTreeWired || !outlineTreeEl) return;
  outlineTreeWired = true;
  const tree = outlineTreeEl;
  wireOutlineTreeDrag(tree);
  if (storedOutlineView() === "tree") setOutlineTreeOpen(true, { remember: false, focus: false });
  const cards = outlineCardsEl();
  if (cards) wireOutlineCardDrag(cards);
  if (storedOutlineCardsOpen()) setOutlineCardsOpen(true, { remember: false, focus: false });

  // The window's state is in signals; these repaint each view, synchronously,
  // whenever what it shows changes. The first run of each only subscribes, so
  // wiring draws nothing the classic wiring did not.
  let treeSubscribed = false;
  effect(() => {
    void outlineTreeSelectedId.value;
    void outlineTreeCollapsed.value;
    if (treeSubscribed) renderOutlineTree();
    treeSubscribed = true;
  });
  let cardsSubscribed = false;
  effect(() => {
    void outlineCardsSelectedId.value;
    if (cardsSubscribed) renderOutlineCards();
    cardsSubscribed = true;
  });
  effectsWired = true;

  tree.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const row = target?.closest?.<HTMLElement>("[data-outline-id]");
    if (!row) return;
    const id = row.dataset.outlineId || "";
    if (target?.closest(".outline-tree-twisty") && row.hasAttribute("aria-expanded")) {
      setOutlineTreeCollapsed(id, !outlineTreeCollapsed.value.has(id));
      return;
    }
    selectOutlineTreeRow(id);
  });

  tree.addEventListener("dblclick", (event) => {
    const row = (event.target as Element | null)?.closest?.<HTMLElement>("[data-outline-id]");
    if (row) revealOutlineSectionInText(row.dataset.outlineId || "");
  });

  tree.addEventListener("paste", (event) => {
    const text = event.clipboardData?.getData("text/plain") || "";
    if (!text.trim()) return;
    event.preventDefault();
    pasteOutlineMarkdown(text);
  });

  tree.addEventListener("keydown", (event) => {
    const structural = event.altKey;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (structural) restructureOutlineTree((tree, id) => outlineTreeMove(tree, id, 1));
        else moveOutlineTreeSelection(1);
        return;
      case "ArrowUp":
        event.preventDefault();
        if (structural) restructureOutlineTree((tree, id) => outlineTreeMove(tree, id, -1));
        else moveOutlineTreeSelection(-1);
        return;
      case "ArrowRight":
        if (!structural) return;
        event.preventDefault();
        restructureOutlineTree(outlineTreeDemote);
        return;
      case "ArrowLeft":
        if (!structural) return;
        event.preventDefault();
        restructureOutlineTree(outlineTreePromote);
        return;
      case "Enter":
        event.preventDefault();
        if (outlineTreeSelectedId.value) revealOutlineSectionInText(outlineTreeSelectedId.value);
        return;
      default:
    }
  });
}

// --- The names the classic desk calls ------------------------------------------

const outlineWindow = {
  renderOutlineTree,
  outlineTreeSelection,
  selectOutlineTreeRow,
  restructureOutlineTree,
  outlineEditorShell,
  outlineTreeIsOpen,
  storedOutlineView,
  setOutlineTreeOpen,
  toggleOutlineTreeView,
  revealOutlineSectionInText,
  outlineTreeCommand,
  outlineCardsIsOpen,
  setOutlineCardsOpen,
  toggleOutlineCardsView,
  renderOutlineCards,
  selectOutlineCard,
  openOutlineCard,
  reorderOutlineCardOnto,
  pasteOutlineMarkdown,
  writeSelectedOutlineSection,
  wireOutlineTree,
  outlineNodeWordCount,
} as const;

export type OutlineWindowApi = typeof outlineWindow;

export function installOutlineWindow(): void {
  Object.assign(window, outlineWindow);
}
