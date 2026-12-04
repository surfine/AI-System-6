// @ts-check
// Lazy feature module: Image Prompt Studio's installer.
//
// The window is TypeScript now:
// apps/desktop/app/windows/windows/image-prompt-studio/ (model.ts: the ratios
// and the universal rows; view.tsx: the drawn views; window.ts: the frame, the
// typing surfaces, the model call, the history and the commands), in its own
// lazy bundle (app/windows/apps/image-prompt-studio.js).
// window.AISystem6LazyLoader.ensureImagePromptStudioModule() brings that bundle in before this module, and
// this module installs the window when it loads (template §2), so
// AISystem6ImagePromptStudio appears exactly when it did before the move.
//
// Contract: tests/features/image-prompt-studio.test.mjs

if (window.AISystem6DeskApps?.installImagePromptStudioModule) {
  window.AISystem6DeskApps.installImagePromptStudioModule();
}
