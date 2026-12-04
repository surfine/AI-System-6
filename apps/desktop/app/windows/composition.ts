// Template §4 (internal/plans/P3-TS-WINDOW-TEMPLATE.md): a typing surface is
// never rendered, re-keyed, replaced or written while an input method is
// composing in it. A repaint that would touch it asks `holdForComposition`
// first: while a composition is open in `host`, the repaint is held and runs
// once, when the focused field loses focus.
//
// The tracker listens on the document from the first call on. Every caller
// asks during its window's first render, before anyone can type there.

let composing = false;
let installed = false;
const held = new WeakMap<Element, Set<() => void>>();

function install(): void {
  if (installed) return;
  installed = true;
  document.addEventListener(
    "compositionstart",
    () => {
      composing = true;
    },
    true,
  );
  document.addEventListener(
    "compositionend",
    () => {
      composing = false;
    },
    true,
  );
}

/** True while an input method is composing in a focused element inside `host`. */
export function composingIn(host: Element | null | undefined): boolean {
  install();
  const active = document.activeElement;
  return composing && !!host && !!active && host.contains(active);
}

/** Holds `redraw` while `host` has a composition open; true when it was held. */
export function holdForComposition(host: Element | null | undefined, redraw: () => void): boolean {
  if (!composingIn(host)) return false;
  const active = document.activeElement as Element;
  let redraws = held.get(active);
  if (!redraws) {
    const queued = new Set<() => void>();
    redraws = queued;
    held.set(active, queued);
    active.addEventListener(
      "focusout",
      () => {
        held.delete(active);
        for (const run of queued) run();
      },
      { once: true },
    );
  }
  redraws.add(redraw);
  return true;
}
