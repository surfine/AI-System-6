// @ts-check
// Lazy feature module: the ClioPaint window's installer.
//
// The window and its 1-bit document model are TypeScript now:
// packages/desk-islands/src/windows/clio-paint/ (model.ts: the packed picture,
// its tiles, layer snapshots and copy-on-write history accounting, the
// selection geometry, the original glyphs and dither patterns, and the sketch
// prompts; window.ts: the paint surface, its tools, gestures, layers, export,
// sketch read and commands), in its own lazy bundle
// (app/islands/desk-clio-paint.js).
// window.AISystem6LazyLoader.ensureClioPaintModule() brings that bundle in before this module, and
// this module installs the window when it loads (template §2), so
// AISystem6ClioPaint appears exactly when it did before the move.
//
// Contract: tests/features/clio-paint.test.mjs

if (window.AISystem6DeskApps?.installClioPaintModule) {
  window.AISystem6DeskApps.installClioPaintModule();
}
