// @ts-check
// Lazy feature module: the ClioTalk agent mode's installer.
//
// The agent and its view model are TypeScript now:
// apps/desktop/app/windows/windows/cliotalk/ (model.ts: the plan/log reducers,
// the SSE parser, the badge and notice words; window.ts: the mode switch, the
// plan, the log, the receipts and the put-back window), in its own lazy bundle
// (app/windows/apps/cliotalk-agent.js). window.AISystem6LazyLoader.ensureClioTalkAgentModule() brings that bundle in before this
// module, and this module installs the agent when it loads (template §2).
//
// Contract: tests/features/cliotalk-agent*.test.mjs

const clioTalkAgentDeskApps: Record<string, (() => void) | undefined> | undefined = window.AISystem6DeskApps;
if (clioTalkAgentDeskApps?.installClioTalkAgentModule) {
  clioTalkAgentDeskApps.installClioTalkAgentModule();
}
