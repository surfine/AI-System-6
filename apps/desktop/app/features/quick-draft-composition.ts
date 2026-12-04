// @ts-check
// Lazy feature module: the Quick Draft installer for this file's view.
//
// The code is TypeScript now: apps/desktop/app/windows/windows/quick-draft-composition/ (model.ts: the pure half; window.ts: the view and the install),
// in its own lazy bundle
// (app/windows/apps/quick-draft.js). The Quick Draft loader brings that bundle in
// before this module, and this module installs the view when it loads
// (template §2).
//
// Contract: tests/features/quick-draft*.test.mjs

if (window.AISystem6DeskApps?.installQuickDraftCompositionModule) {
  window.AISystem6DeskApps.installQuickDraftCompositionModule();
}
