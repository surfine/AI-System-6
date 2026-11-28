// @ts-check
// Lazy feature module: project-peek — looking inside a disk you have not mounted.
//
// Double-clicking an ejected disk on the desktop opens this. It answers one
// question — "which project did I file that in?" — and deliberately answers no
// others: you can read, and that is all.
//
// It is not a second Finder. Threading another project through the Project Hard
// Disk window would have put a writable surface and a read-only one in the same
// 112-line render, and "one property, one owner" is the rule that keeps the
// write lease honest. It is not TeachText either: opening another project's
// document into the manuscript surface would hand the route a document from a
// disk it does not own, which is the one thing the route's single-owner rule
// exists to prevent. So the text is shown here, inside the window that cannot
// write it, and nothing about another project ever reaches a route surface.
//
// The figure is the pile: a list on top, the selected thing below it. Hold That
// Thought uses the same one for the same reason — you are going through
// something rather than working in it.
//
// The window is TypeScript: packages/desk-islands/src/windows/project-peek/
// window.ts, in the lazy islands bundle. This module is lazy too, so the window
// installs here, when the module loads (template §2); its loader brings the
// islands bundle in first.
//
// Contract: tests/features/desktop-project-disks.test.mjs

if (window.AISystem6DeskIslands?.installProjectPeekWindow) {
  window.AISystem6DeskIslands.installProjectPeekWindow();
}

window.AISystem6ProjectPeekLoaded = true;
