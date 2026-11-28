// @ts-check
// Lazy feature module: the ClioProject 项目表 window's installer.
//
// The window and its plan model are TypeScript now:
// packages/desk-islands/src/windows/clio-project/ (model.ts: the geometry and
// the plan's words; window.ts: the two views, the drags and the writer's
// decisions), in its own lazy bundle
// (app/islands/desk-clio-project.js). window.AISystem6LazyLoader.ensureClioProjectModule() brings the
// islands bundle in before this module, and this module installs the window
// when it loads (template §2), so AISystem6ClioProjectWindow appears exactly
// when it did before.
//
// Contract: tests/features/clio-project-window.test.mjs

if (window.AISystem6DeskApps?.installClioProjectWindowModule) {
  window.AISystem6DeskApps.installClioProjectWindowModule();
}
