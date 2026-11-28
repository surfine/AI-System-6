// @ts-check
// Lazy feature module: the ClioTalk cloud provider's installer.
//
// The provider is TypeScript now:
// packages/desk-islands/src/windows/cliotalk-cloud/ (model.ts: the run index,
// the name segmenter and the base64 helpers; window.ts: the upload bundle, the
// event stream and the change application), in its own lazy bundle
// (app/islands/desk-cliotalk-cloud.js).
// ensureClioTalkCloudModule() brings that bundle in before this module,
// and this module installs the provider when it loads (template §2).
//
// Contract: tests/features/cliotalk-agent-cloud*.test.mjs

if (window.AISystem6DeskApps?.installClioTalkCloudModule) {
  window.AISystem6DeskApps.installClioTalkCloudModule();
}
