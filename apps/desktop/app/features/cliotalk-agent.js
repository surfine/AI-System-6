// @ts-check
// Lazy feature module: the ClioTalk agent mode's installer.
//
// The agent and its view model are TypeScript now:
// packages/desk-islands/src/windows/cliotalk/ (model.ts: the plan/log reducers,
// the SSE parser, the badge and notice words; window.ts: the mode switch, the
// plan, the log, the receipts and the put-back window), in its own lazy bundle
// (app/islands/desk-cliotalk-agent.js). window.AISystem6LazyLoader.ensureClioTalkAgentModule() brings that bundle in before this
// module, and this module installs the agent when it loads (template §2).
//
// Contract: tests/features/cliotalk-agent*.test.mjs

if (window.AISystem6DeskApps?.installClioTalkAgentModule) {
  window.AISystem6DeskApps.installClioTalkAgentModule();
}
