// @ts-check
// Lazy feature module: the extracted-app bridge host's installer.
//
// The host (the desk's half of bridge protocol 1: frames, the MessagePort
// envelope, capabilities, per-app state through the storage port, the app
// lifecycle) is TypeScript now: packages/desk-islands/src/windows/
// app-bridge-host/ (model.ts: the protocol's closed sets, the envelope
// endpoint and the param checks; host.ts: the desk half and the install), in
// its own lazy bundle (app/islands/desk-app-bridge-host.js). ensureAppHost
// (app/core/config.js) brings that bundle in just before this module, and this
// module installs the host when it loads, so window.AISystem6AppBridgeHost and
// window.AISystem6AppBridgeHostLoaded appear exactly when they did before the
// move (P4 pre batch 10). Contracts: tests/features/app-bridge.test.mjs and the
// extracted-app contracts that run the real host.

if (window.AISystem6DeskApps?.installAppBridgeHost) {
  window.AISystem6DeskApps.installAppBridgeHost();
}
