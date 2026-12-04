// Reordering open documents is not drag-only.
//
// The interaction audit's drag queue carried two entries for this surface
// (project-disk.js:item and project-disk.js:wrap) because the only way to put
// tabs in a different order was to drop one on its neighbour. It was the one
// entry in that queue with no alternative anywhere in the product, so the
// keyboard path is asserted here: Option-Left/Right on the focused tab has to
// move it one place through the same onMove() the drop handler calls.
//
// This draws the real tab rail and its compact document stack (the
// AISystem6TdiRail primitive every TDI window uses, painted by its Preact
// islands) in the booted desk and presses the keys on the drawn tabs: the
// thing that can regress is the wiring and the arithmetic (which neighbour,
// which direction, what happens at the ends), and a substring would not see it.

import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("tab-reorder-keyboard");
const vmw = await createAppBoot();
await vmw.settleBoot();
const ctx = vmw.context;

// One paint per press, on Reader's real tab rail (its compact stack host in
// index.html names this rail), with a fresh move log for each case.
async function drawRail(tabs) {
  const container = ctx.document.getElementById("reader-tabs");
  const stackHost = ctx.document.querySelector('.tdi-stack-host[data-tdi-stack-for="reader-tabs"]');
  const moves = [];
  ctx.AISystem6TdiRail.render(container, tabs, {
    activeId: tabs[0].id,
    labelFor: (tab) => tab.id.toUpperCase(),
    onMove: (from, to) => moves.push([from, to]),
  });
  await vmw.waitFor(() => tabs.every((tab) => container.querySelector(`button.tdi-tab[data-document-tab-id="${tab.id}"]`)
    && stackHost?.querySelector(`[data-document-tab-id="${tab.id}"] .tdi-stack-open`)));
  return { container, stackHost, moves };
}

function press(element, key, altKey) {
  let prevented = 0;
  element.dispatchEvent({
    type: "keydown",
    key,
    altKey,
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    target: element,
    currentTarget: element,
    preventDefault: () => { prevented += 1; },
    stopPropagation: () => {},
  });
  return prevented;
}

async function run(tabs, index, { key, altKey = false }, surface = "rail") {
  const { container, stackHost, moves } = await drawRail(tabs);
  const id = tabs[index].id;
  const handle = surface === "rail"
    ? container.querySelector(`button.tdi-tab[data-document-tab-id="${id}"]`)
    : stackHost?.querySelector(`[data-document-tab-id="${id}"] .tdi-stack-open`);
  const prevented = handle ? press(handle, key, altKey) : 0;
  return { moves, prevented, handle };
}

const tabs = [{ id: "a" }, { id: "b" }, { id: "c" }];

const right = await run(tabs, 0, { key: "ArrowRight", altKey: true });
test.assert(Boolean(right.handle), "the rail draws a focusable tab for each open document");
test.assert(
  right.moves.length === 1 && right.moves[0][0] === "a" && right.moves[0][1] === "b",
  `Option-Right moves the focused tab onto its right-hand neighbour (${JSON.stringify(right.moves)})`,
);
test.assert(right.prevented === 1, "the move claims the key so the page does not also scroll");

const left = await run(tabs, 2, { key: "ArrowLeft", altKey: true });
test.assert(
  left.moves.length === 1 && left.moves[0][0] === "c" && left.moves[0][1] === "b",
  "Option-Left moves it onto its left-hand neighbour",
);

const atStart = await run(tabs, 0, { key: "ArrowLeft", altKey: true });
test.assert(atStart.moves.length === 0, "the first tab does not move left out of the strip");
const atEnd = await run(tabs, 2, { key: "ArrowRight", altKey: true });
test.assert(atEnd.moves.length === 0, "the last tab does not move right out of the strip");

const plain = await run(tabs, 0, { key: "ArrowRight", altKey: false });
test.assert(plain.moves.length === 0, "a plain arrow still only moves focus, not the tab");

test.assert(
  right.handle?.getAttribute("aria-keyshortcuts") === "Alt+ArrowLeft Alt+ArrowRight",
  "the tab announces the shortcut it answers to",
);

// Both renderings of the same tab state carry it: the compact document stack
// answers the same keys through the same handler.
const stack = await run(tabs, 1, { key: "ArrowRight", altKey: true }, "stack");
test.assert(
  Boolean(stack.handle) && stack.moves.length === 1 && stack.moves[0][0] === "b" && stack.moves[0][1] === "c",
  `the compact document stack moves the tab the same way (${JSON.stringify(stack.moves)}, handle ${Boolean(stack.handle)})`,
);
test.assert(
  stack.handle?.getAttribute("aria-keyshortcuts") === "Alt+ArrowLeft Alt+ArrowRight",
  "the stack's tab announces the same shortcut",
);

test.finish();
