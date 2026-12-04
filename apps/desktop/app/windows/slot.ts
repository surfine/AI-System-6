// Drawing into an element the classic desk owns. Both the islands registry
// (index.ts) and the TypeScript windows (windows/*) draw through here, so the
// one rule about shared slots lives in one place.
//
// A slot is the window's element, and the desk has writers that are not
// Preact: the translation pass sets textContent on [data-i18n] cells when the
// language changes, and a reset path may empty an element by hand. A write
// like that detaches the nodes Preact drew, and a later render would update
// nodes no longer on screen. So each slot remembers what it drew first; when
// the slot no longer starts with that node (or holds another key's drawing),
// it is cleared and drawn afresh.

import { type ComponentChild, render } from "preact";

const owner = new WeakMap<Element, string>();
const drawnFirst = new WeakMap<Element, ChildNode | null>();

export function drawInto(container: Element, key: string, view: ComponentChild): void {
  const ours = owner.get(container) === key && container.firstChild === (drawnFirst.get(container) ?? null);
  if (!ours) {
    // The slot starts as the classic markup's content (a default label, a
    // loading note): the window's, not Preact's. Clear it once; Preact owns
    // the slot's children from here until releaseSlot().
    render(null, container);
    container.replaceChildren();
    owner.set(container, key);
  }
  render(view, container);
  drawnFirst.set(container, container.firstChild);
}

export function releaseSlot(container: Element): boolean {
  if (!owner.has(container)) return false;
  render(null, container);
  owner.delete(container);
  drawnFirst.delete(container);
  return true;
}
