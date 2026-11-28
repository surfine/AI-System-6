// @ts-check
// Lazy feature module: the ClioCode window's installer (M9.6).
//
// The window and its controller are TypeScript now:
// packages/desk-islands/src/windows/clio-code/ (model.ts: the strings, the
// event reducer and the proposed changes; window.ts: the transport, the
// controller, the window, its menus and its application record), in the lazy
// islands bundle. This module rides the ClioTalk agent loader
// (window.AISystem6LazyLoader.ensureClioTalkAgentModule), which brings the islands bundle in just before
// it, so the window installs here, when this module loads (template §2), and
// AISystem6ClioCode appears exactly when it did before the move.
//
// Contract: tests/features/cliocode-client.test.mjs

if (window.AISystem6DeskIslands?.installClioCodeWindow) {
  window.AISystem6DeskIslands.installClioCodeWindow();
}
