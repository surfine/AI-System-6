// @ts-check
// Feature module: about-desk - About AI System 6, the desk's ordinary About
// window and its re-introduction path.
//
// The window is TypeScript: apps/desktop/app/windows/windows/about/window.ts,
// in the lazy islands bundle. This module is lazy too, so the window installs
// here, when the module loads (template §2); its loader brings the islands
// bundle in first so the installer exists.
//
// What stays classic is what is shared: the window shell, the guide content
// sources (about-chapters.js, release-notes.js) and the site generator behind
// them, the onboarding and startup records in the saved desk state, and the
// theme registry, run receipts, Time Machine, Quick Draft and Note Pad the
// window only calls.

if (window.AISystem6DeskBootWindows?.installAboutWindow) {
  window.AISystem6DeskBootWindows.installAboutWindow();
}
