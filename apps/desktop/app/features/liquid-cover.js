// @ts-check
// Lazy feature module: the Cover Glass (Liquid Cover) window's installer.
//
// The window and its render model are TypeScript now:
// packages/desk-islands/src/windows/liquid-cover/ (model.ts: the GLSL sources,
// the distance/smoothing arithmetic and the shader helpers; window.ts: the
// renderer, the panel, the state, the gestures, the export and the install), in
// its own lazy bundle (app/islands/desk-liquid-cover.js).
// window.AISystem6LazyLoader.ensureLiquidCoverModule() brings that bundle in before this module, and this module installs the window when it loads
// (template §2), so AISystem6LiquidCover appears exactly when it did before.
//
// Contract: tests/features/liquid-cover.test.mjs

if (window.AISystem6DeskApps?.installLiquidCoverModule) {
  window.AISystem6DeskApps.installLiquidCoverModule();
}
