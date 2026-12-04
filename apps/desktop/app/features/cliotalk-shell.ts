// @ts-check
// Lazy feature module: the ClioTalk conversation window's installer.
//
// The window is TypeScript now: apps/desktop/app/windows/windows/cliotalk-shell/
// (model.ts: the strings, the recent list's limits and the task words;
// window.ts: the sidebar, the turns, the panel, the tasks, the documents and
// the work strip), in its own lazy bundle
// (app/windows/apps/cliotalk-shell.js). window.AISystem6LazyLoader.ensureClioTalkShellModule()
// brings that bundle in before this module, and this module installs the
// window when it loads (template §2).
//
// Contract: tests/features/cliotalk-shell*.test.mjs

const clioTalkShellDeskApps: Record<string, (() => void) | undefined> | undefined = window.AISystem6DeskApps;
if (clioTalkShellDeskApps?.installClioTalkShellModule) {
  clioTalkShellDeskApps.installClioTalkShellModule();
}
