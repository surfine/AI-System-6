// @ts-check
// Lazy feature module: Stickies／便利贴 — one object where there were three.
//
// Note Pad's pages, To Do's next actions and Hold That Thought's pile were
// three small accessories doing one job: keep a line you are not ready to put
// anywhere else. Owner ruling 2026-10-31 folds them into one item type, the
// sticky, with a kind — note | action | held — and one window that is home.
//
// The window itself is TypeScript:
// apps/desktop/app/windows/windows/stickies/window.ts, in the lazy islands
// bundle. This module is lazy too, so the window installs here, when the module
// loads (template §2); its loader brings the islands bundle in first. What
// stays classic is the desk's own data: deskStickies, stickiesMigrated (declared
// eagerly in core/held-place.js, saved and restored by
// core/persistence-status.js), the three old stores the migration reads, the
// shared actions and the status line. The records and the way back stay here so
// a sticky survives every boot whether or not this window is ever summoned.
//
// The window keeps the internal name "todo" (and its loader window.AISystem6LazyLoader.ensureTodoDaModule)
// so the admission table, the journey gates and saved working sessions that
// name it keep resolving; only what the writer sees changed.
//
// Contract: tests/features/stickies.test.mjs

import { openStickies } from "../windows/windows/stickies/window.ts";
if (window.AISystem6DeskIslands?.installStickiesWindow) {
  window.AISystem6DeskIslands.installStickiesWindow();
}

window.AISystem6Runtime?.registerApplication({
  id: "todoDa",
  windowName: "todo",
  mount: () => attachStickies(),
  restore: () => attachStickies(),
  commands: {
    "open-todo-da": { handler: () => openStickies("next"), isAvailable: () => true },
    "open-stickies": { handler: () => openStickies(), isAvailable: () => true },
    "stickies-add": { handler: () => addStickyFromInput(), isAvailable: () => true },
    "stickies-make-action": { handler: () => clarifySelectedSticky("action"), isAvailable: () => !!selectedSticky() },
    "stickies-make-note": { handler: () => clarifySelectedSticky("note"), isAvailable: () => !!selectedSticky() },
    "stickies-done": { handler: () => toggleStickyDone(selectedSticky()), isAvailable: () => !!selectedSticky() },
    "stickies-delete": { handler: () => deleteSelectedSticky(), isAvailable: () => !!selectedSticky() },
    "stickies-pin": { handler: () => pinSticky(selectedSticky()), isAvailable: () => !!selectedSticky() },
    // Its own command, not resume-my-place: the menu redraw relabels every
    // resume-my-place button with the newest thought, and this one names the
    // selected thought.
    "stickies-back": { handler: () => resumeMyPlace(), isAvailable: () => !!selectedSticky()?.held },
  },
});

window.AISystem6Stickies = Object.freeze({
  boot: bootStickies,
  attach: attachStickies,
  open: openStickies,
  add: addSticky,
  render: renderStickies,
  undo: undoStickyDelete,
});

bootStickies();
window.AISystem6StickiesLoaded = true;
