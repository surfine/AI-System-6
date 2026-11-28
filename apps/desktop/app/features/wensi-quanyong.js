// @ts-check
// Lazy feature module: the 文思泉涌 window's installer.
//
// The window and its article model are TypeScript now:
// packages/desk-islands/src/windows/wensi-quanyong/ (model.ts: the URL preview
// and slug rules, the library's filter/sort, the demo bodies' text and the
// timestamp helpers; window.ts: the library, the writing surface, the
// inspector, the station client and the install), in its own lazy bundle
// (app/islands/desk-wensi-quanyong.js).
// window.AISystem6LazyLoader.ensureWensiQuanyongModule() brings that bundle in before this module,
// and this module installs the window when it loads (template §2), so
// AISystem6WensiQuanyong appears exactly when it did before the move.
//
// Contract: tests/features/wensi-quanyong.test.mjs

if (window.AISystem6DeskApps?.installWensiQuanyongModule) {
  window.AISystem6DeskApps.installWensiQuanyongModule();
}
