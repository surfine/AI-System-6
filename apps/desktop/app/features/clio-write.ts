// @ts-check
// Lazy feature module: the ClioWrite window's installer.
//
// The window and its document model are TypeScript now:
// apps/desktop/app/windows/windows/clio-write/ (model.ts: the object types,
// page metrics and label helpers; window.ts: the docx flow editor, the ruler,
// the windoids, the rails and the save path), in its own lazy bundle
// (app/windows/apps/clio-write.js).
// window.AISystem6LazyLoader.ensureClioWriteModule() brings that bundle in before this module, and
// this module installs the window when it loads (template §2), so
// AISystem6ClioWrite appears exactly when it did before the move.
//
// Contract: tests/features/clio-write.test.mjs

const clioWriteDeskApps: Record<string, (() => void) | undefined> | undefined = window.AISystem6DeskApps;
if (clioWriteDeskApps?.installClioWriteModule) {
  clioWriteDeskApps.installClioWriteModule();
}
