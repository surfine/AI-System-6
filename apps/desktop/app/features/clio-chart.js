// @ts-check
// Lazy feature module: the ClioChart window's installer.
//
// The window and its table model are TypeScript now:
// packages/desk-islands/src/windows/clio-chart/ (model.ts: the GFM table model —
// parsing, serialization, the config comment, fill series, column rules, shape
// edits, delimited paste, prose grounding and the templates; window.ts: the
// grid, the six projections, the gestures, the ownership write-back, the menu
// set and the runtime commands), in its own lazy bundle
// (app/islands/desk-clio-chart.js).
// window.AISystem6LazyLoader.ensureClioChartModule() brings that bundle in before this module, and
// this module installs the window when it loads (template §2), so
// AISystem6ClioChart appears exactly when it did before the move.
//
// ClioChart is a lazy application, so its File / Edit / View / Data / Review /
// Chart / Arrange menus are registered by the window itself, with this module;
// the shell carries no rows for a window that is not open.
//
// Contract: tests/features/clio-chart.test.mjs

if (window.AISystem6DeskApps?.installClioChartWindow) {
  window.AISystem6DeskApps.installClioChartWindow();
}
