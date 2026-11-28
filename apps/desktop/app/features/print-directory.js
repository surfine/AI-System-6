// @ts-check
// Lazy feature module: print-directory.

// Loaded on demand as a classic script; shares the AI System 6 global scope.

// The Print Directory window is TypeScript:
// packages/desk-islands/src/windows/print-directory/window.ts, in the lazy
// islands bundle. This module is lazy too, so the window installs here, when
// the module loads (template §2); its loader brings the islands bundle in
// first so the installer exists.

if (window.AISystem6DeskIslands?.installPrintDirectoryWindow) {
  window.AISystem6DeskIslands.installPrintDirectoryWindow();
}
