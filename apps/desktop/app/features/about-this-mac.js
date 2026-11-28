// @ts-check
// Feature module: about-this-mac - About This Mac, the agent-era instrument
// the Apple menu's first row opens.
//
// The window is TypeScript: packages/desk-islands/src/windows/about-this-mac/
// window.ts, in the lazy islands bundle. This module is lazy too, so the window
// installs here, when the module loads (template §2); its loader brings the
// islands bundle in first so the installer exists.

if (window.AISystem6DeskIslands?.installAboutThisMacWindow) {
  window.AISystem6DeskIslands.installAboutThisMacWindow();
}
