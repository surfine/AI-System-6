// @ts-check
// Find… — one search across the whole desk (lazy; the menu row says Find…).
//
// The window is TypeScript: packages/desk-islands/src/windows/find-file/window.ts,
// in the lazy islands bundle. This module is lazy too, so the window installs
// here, when the module loads (template §2); its loader brings the islands
// bundle in first so the installer exists. The shared result/selection state
// (findFileResults, selectedFindFileIndex, findFileQueryInput) stays in app.js.

if (window.AISystem6DeskIslands?.installFindFileWindow) {
  window.AISystem6DeskIslands.installFindFileWindow();
}

window.AISystem6DeskFindLoaded = true;
