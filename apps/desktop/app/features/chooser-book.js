// @ts-check
// Lazy feature module: chooser-book — Chooser laid out the way System 6 drew it.
//
// The window is TypeScript: packages/desk-islands/src/windows/chooser/
// {window.ts,model.ts,view.tsx,state.ts}, in the lazy islands bundle. It owns
// the book/chrome, the driver rail and its selection, the MCP corner switch,
// the guests / servers sections it builds, the tool permissions and the recent
// calls. The guest executor, the MCP surface, the modules that fill the guest,
// server and shared-folder sections, the shell in index.html and the status
// line stay classic.
//
// This module is lazy too, so the window installs here, when the module loads
// (template §2); its loader brings the islands bundle in first.
//
// Contract: tests/features/chooser-book.test.mjs

if (window.AISystem6DeskIslands?.installChooserWindow) {
  window.AISystem6DeskIslands.installChooserWindow();
}

window.AISystem6ChooserBookLoaded = true;
