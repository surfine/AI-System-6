// The two demo rows in Applications → Extras are toggles: Play becomes Stop
// while the demo runs, and the row has to keep its icon on both sides of that
// swap. It did not. The row is rendered from data, so its name span carries no
// i18n id, and the old swap fell back to writing the *button's* textContent —
// which in a real DOM removes every child, taking the icon with it. The bug
// survived a green 148-test browser suite because no spec covered that row.
//
// This contract runs the real module against a DOM stub faithful in the one
// way that matters: assigning textContent to an element clears its children.
// Milliseconds, no browser, and it fails on the old code.

import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("writing-demo-toggle");
const writingDemo = read("app/features/writing-demo.js");

const vmw = await createAppBoot();
await vmw.settleBoot();
globalThis.t = (key) => key;
const writingDemoMod = await globalThis.AISystem6LazyModules["app/features/writing-demo.js"]();

/**
 * The markup `renderStaticFinderWindow` writes for an Applications row: the
 * system icon, then the name span. `labelClass: false` is the same row before
 * that span was named; `labelSpan: "bare"` is a hand-written row; `labelSpan:
 * "none"` is a row with nothing but its icon.
 */
function makeRow({ action, labelSpan = "named", labelText }) {
  const button = vmw.document.createElement("button");
  button.dataset.staticFinderAction = action;
  const icon = vmw.document.createElement("span");
  icon.className = "sys-icon sys-icon-finder";
  icon.dataset.systemIcon = "writingDemo";
  button.appendChild(icon);
  if (labelSpan === "named") {
    const span = vmw.document.createElement("span");
    span.className = "finder-item-label";
    span.textContent = labelText;
    button.appendChild(span);
  } else if (labelSpan === "bare") {
    const span = vmw.document.createElement("span");
    span.textContent = labelText;
    button.appendChild(span);
  }
  return button;
}

function withMountedRows(rows, fn) {
  rows.forEach((row) => vmw.document.body.appendChild(row));
  try {
    return fn();
  } finally {
    rows.forEach((row) => row.remove());
  }
}

function iconOf(row) {
  return row.querySelector(".sys-icon[data-system-icon]");
}

function labelOf(row) {
  return row.querySelector(".finder-item-label") || row.querySelector(".finder-list-name-cell span:not(.sys-icon)");
}

function checkToggle({ row, running, runningLabel, idleLabel, idleGlyph }) {
  writingDemoMod.writingDemoSetButtons(running);
  const icon = iconOf(row);
  test.assert(!!icon, "the row still has its icon through the label swap");
  test.assert(
    labelOf(row)?.textContent === (running ? runningLabel : idleLabel),
    `the row reads "${running ? runningLabel : idleLabel}" in ${running ? "the running" : "the idle"} state`
  );
  test.assert(
    icon?.dataset.systemIcon === (running ? "pause" : idleGlyph),
    `the icon answers the state (${running ? "pause" : idleGlyph})`
  );
}

// The rendered row: icon + named label span. Play, stop, play again.
{
  const row = makeRow({ action: "play-writing-demo", labelText: "Play Live Demo" });
  withMountedRows([row], () => {
    checkToggle({ row, running: true, runningLabel: "writing_demo_stop", idleLabel: "guide_play_demo", idleGlyph: "writingDemo" });
    checkToggle({ row, running: false, runningLabel: "writing_demo_stop", idleLabel: "guide_play_demo", idleGlyph: "writingDemo" });
    test.assert(iconOf(row)?.dataset.systemIcon === "writingDemo", "the row's own artwork comes back when the demo stops");
    test.assert(String(iconOf(row)?.innerHTML || "").includes("<svg"), "the swapped glyph is re-rendered, not left as an empty span");
  });
}

// The 30-second tour toggles the same way on its own row.
{
  const row = makeRow({ action: "play-teaser-demo", labelText: "30-Second Tour" });
  withMountedRows([row], () => {
    writingDemoMod.writingDemoSetTeaserButtons(true);
    test.assert(!!iconOf(row), "the tour row keeps its icon while the tour runs");
    test.assert(labelOf(row)?.textContent === "teaser_demo_stop", "the tour row offers Stop while it runs");
    test.assert(iconOf(row)?.dataset.systemIcon === "pause", "the tour row shows the pause glyph while it runs");
    writingDemoMod.writingDemoSetTeaserButtons(false);
    test.assert(labelOf(row)?.textContent === "guide_play_teaser_demo", "the tour row returns to its idle label");
    test.assert(iconOf(row)?.dataset.systemIcon === "writingDemo", "the tour row returns to its own artwork");
  });
}

// Markup without the label class: the name span is still found, and the icon
// survives. Before the fix the fallback was the button itself, so this row lost
// its icon and wore the label as its only text.
{
  const row = makeRow({ action: "play-writing-demo", labelSpan: "bare", labelText: "Play Live Demo" });
  withMountedRows([row], () => {
    writingDemoMod.writingDemoSetButtons(true);
    test.assert(!!iconOf(row), "an unnamed name span still leaves the icon alone");
    test.assert(row.children.length === 2, "the row keeps both of its children");
    test.assert(row.textContent !== "writing_demo_stop", "the label never lands on the button itself");
  });
}

// A row with no label span at all: nothing is swapped, and nothing is erased.
{
  const row = makeRow({ action: "play-writing-demo", labelSpan: "none" });
  withMountedRows([row], () => {
    writingDemoMod.writingDemoSetButtons(true);
    test.assert(!!iconOf(row), "a row without a label span keeps its icon");
    test.assert(row.children.length === 1, "a row without a label span is left alone rather than emptied");
  });
}

// The Finder rebuilds these rows from data on every open, view change and
// language flip; a running demo has to repaint its Stop state onto the fresh
// markup instead of leaving an idle Play row behind.
{
  const row = makeRow({ action: "play-writing-demo", labelText: "Play Live Demo" });
  test.assert(
    typeof writingDemoMod.writingDemoSyncFinderToggles === "function",
    "the Finder has something to call after it rebuilds a row"
  );
  if (typeof writingDemoMod.writingDemoSyncFinderToggles === "function") {
    await withMountedRows([row], async () => {
      const runPromise = writingDemoMod.playWritingDemo();
      writingDemoMod.writingDemoSyncFinderToggles();
      test.assert(labelOf(row)?.textContent === "writing_demo_stop", "a re-render during a run repaints Stop");
      test.assert(iconOf(row)?.dataset.systemIcon === "pause", "a re-render during a run repaints the pause glyph");
      writingDemoMod.stopWritingDemo();
      labelOf(row).textContent = "Play Live Demo";
      iconOf(row).dataset.systemIcon = "writingDemo";
      writingDemoMod.writingDemoSyncFinderToggles();
      test.assert(labelOf(row)?.textContent === "guide_play_demo", "a stopped run is not painted back as running");
      test.assert(iconOf(row)?.dataset.systemIcon === "writingDemo", "a stopped run leaves the idle artwork");
      await runPromise;
    });
  }
}

// The module publishes that repaint so the Finder can call it after rendering.
test.assertIncludes(writingDemo, "syncToggleState: writingDemoSyncFinderToggles", "the Finder can ask for the current toggle state");

test.finish();
