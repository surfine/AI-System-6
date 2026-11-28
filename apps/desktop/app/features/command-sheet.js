// @ts-check
// Lazy feature module: Key Caps' command sheet, shortcut grid and character map.
//
// The whole surface is TypeScript: packages/desk-islands/src/windows/key-caps/
// window.ts, in the lazy islands bundle. This module is lazy too, so the window
// installs here, when the module loads (template §2), and its lazy loader
// brings the islands bundle in first. The installed API keeps the name the
// desk calls it by (AISystem6CommandSheet, which is also the loader's flag).

if (window.AISystem6DeskIslands?.installKeyCapsWindow) {
  window.AISystem6DeskIslands.installKeyCapsWindow();
}
