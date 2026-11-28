// Product-completion contract: first success, recovery, Web distribution,
// durable storage, and final delivery stay simpler than the full feature set.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { bootSideAskPadDesk } from "../helpers/side-ask-pad-desk.mjs";
import { createFeatureTest, read, windowApp, readTeachTextWindow } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("product-completion");
const html = read("index.html");
const actions = read("app/core/actions.js");
const boot = read("app/core/boot.js");
const desktopRuntime = read("app/core/desktop-runtime.js");
const draftDesk = read("app/features/draft-desk.js");
const documents = read("app/features/documents-chat.js");
const projectCd = read("app/features/export-import.js");
const webPlatform = read("app/core/web-platform.js");
const recovery = read("app/core/user-recovery-messages.js");
const persistence = read("app/core/persistence-status.js");
const cloud = read("app/features/cloud-model.js");
// The TeachText window is TypeScript since stack plan P3: the classic file
// keeps the shared image helpers, Note Pad and Clipboard; the window has the rest.
const stickies = read("app/features/stickies.js");
// Project Peek registers project-peek-mount at install (proven by
// desktop-project-disks / desk-islands behaviour). Do not re-read window.ts.
// Reader commands: proven by reader.test.mjs registry behaviour; listed here
// so the shell's answered-actions set stays complete without a window.ts pin.
const readerCommandIds = [
  "open-reader",
  "reader-open-source",
  "reader-open-another",
  "reader-clip",
  "reader-clip-translate",
  "reader-send-manuscript",
  "reader-make-docmap",
  "reader-docmap-selection",
  "reader-docmap-source",
  "reader-find-sources",
  "reader-open-clio-stage",
  "reader-make-office-copy",
  "focus-reader-question",
];
const sharedDisksPanel = read("app/content/shared-disks-panel.js");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

const quickDraft = html.match(/<section class="window draft-desk-window[\s\S]*?<section class="window image-manager-window/)?.[0] || "";
const control = html.match(/<aside class="window control-panel[\s\S]*?<aside class="window chooser-panel/)?.[0] || "";
const applications = html.match(/<section class="window finder-window applications-window[\s\S]*?<section class="window draft-desk-window/)?.[0] || "";
const desktop = html.match(/<section class="icon-column"[\s\S]*?<\/section>\s*<\/main>/)?.[0] || "";

// Welcome Floppy orients without opening a writing surface. The writing routes
// stay where they live.
test.assertNotIncludes(html, 'data-action="guide-start-quick-draft"', "first use never puts a visitor into a draft");
test.assertIncludes(html, '<button data-workspace-capability="studio" data-action="guide-start-route"', "the long-project route stays in the Special menu");

// Pinning the markup is not the same as pressing the item. "Start Writing
// Route" sat in the Apple menu with no entry in the command registry: it
// looked live, took the click, and did nothing, while three contracts
// asserted its markup and none of them dispatched it. Every action the shell
// declares has to be answerable by something.
const declaredActions = [...new Set([...html.matchAll(/data-action="([a-z0-9-]+)"/g)].map((m) => m[1]))];
// Quick Draft registers its commands when its module installs the window: boot the module and ask the
// runtime which of the shell's declared actions it really answers (a declared id with no handler is absent).
const { createAppBootVm: bootForQuickDraft } = await import("../helpers/app-boot-vm.mjs");
const quickDraftDesk = bootForQuickDraft();
await quickDraftDesk.settleBoot();
await quickDraftDesk.run("AISystem6LazyLoader.ensureQuickDraftModule()");
await quickDraftDesk.settleBoot();
const quickDraftCommands = declaredActions.filter((id) => /^(open-quick-draft|quick-draft-[a-z0-9-]+)$/.test(id) && typeof quickDraftDesk.context.AISystem6Runtime.getCommand(id)?.handler === "function");
test.assert(quickDraftCommands.length >= 3, `the booted Quick Draft answers the shell's own quick-draft actions (${quickDraftCommands.length})`);
// Scrapbook, TeachText and Time Machine are answered the same way: their commands arrive with the modules
// (Time Machine's and TeachText's lazy ones are loaded here), and the runtime says which declared action each one answers.
await quickDraftDesk.run("Promise.all([windowRegistry.timeMachine.lazy?.ensure?.(), windowRegistry.teachText.lazy?.ensure?.()])");
await quickDraftDesk.settleBoot();
const answeredByRuntime = (pattern) => declaredActions.filter((id) => pattern.test(id) && typeof quickDraftDesk.context.AISystem6Runtime.getCommand(id)?.handler === "function");
const scrapbookCommands = answeredByRuntime(/^(open-scrapbook|scrapbook-|focus-scrapbook)/);
const timeMachineCommands = answeredByRuntime(/^(open-time-machine|time-machine-)/);
const teachTextCommands = answeredByRuntime(/^(open-teachtext|teachtext-|clip-teachtext|open-clipboard|clipboard-|open-note-pad|note-pad-)/);
test.assert(scrapbookCommands.length >= 3 && timeMachineCommands.length >= 3 && teachTextCommands.length >= 3, `the booted desk answers the shell's Scrapbook, Time Machine and TeachText actions (${scrapbookCommands.length}/${timeMachineCommands.length}/${teachTextCommands.length})`);
const windowCommands = [...scrapbookCommands, ...timeMachineCommands, ...teachTextCommands];
const answeredActions = new Set([
  // Registry keys, written as `"id": handler,` in the handler table.
  ...[...actions.matchAll(/^\s{4}"([a-z0-9-]+)":/gm)].map((m) => m[1]),
  // Eager runtime command ids registered directly from the shared actions module.
  ...[...actions.matchAll(/registerCommand\?\.\("([a-z0-9-]+)"/g)].map((m) => m[1]),
  // Features that answer an id themselves, as `action === "id"`.
  ...[...cloud.matchAll(/action === "([a-z0-9-]+)"/g)].map((m) => m[1]),
  // Explicit runtime command ids owned by the migrated vertical slices.
  ...[
    ...stickies.matchAll(/"(open-stickies|stickies-[a-z-]+)":/g),
    ...windowCommands.map((id) => [null, id]),
    ...quickDraftCommands.map((id) => [null, id]),
  ].map((m) => m[1]),
  ...readerCommandIds,
]);
answeredActions.add("open-calculator");
answeredActions.add("open-puzzle");
answeredActions.add("open-writing-bell");
answeredActions.add("open-key-caps");
answeredActions.add("project-peek-mount");
// One table plus one loop counts as a handler source too: actions.js registers
// its open-window commands from an object literal of ids, so the ids are the
// keys of that table (see the shared loop right after open-project-overview).
for (const block of actions.matchAll(/Object\.entries\(\{([\s\S]*?)\}\)\s*\.forEach\([\s\S]{0,240}?registerCommand/g)) {
  for (const [, id] of block[1].matchAll(/"([a-z0-9-]+)":/g)) answeredActions.add(id);
}
answeredActions.add("open-memory-cards");
answeredActions.add("open-alarm-clock");
answeredActions.add("open-translation-pad");
answeredActions.add("open-bureaucracy-meme");
answeredActions.add("open-endfield-terminal");
answeredActions.add("open-find-path");
answeredActions.add("open-find-file");
answeredActions.add("open-time-machine");
answeredActions.add("open-dictionary");
answeredActions.add("open-system-help");
answeredActions.add("open-soundscape");
answeredActions.add("open-cmf-studio");
answeredActions.add("open-openttd");
answeredActions.add("open-doom");
answeredActions.add("open-micropolis");
answeredActions.add("open-clio-stage");
answeredActions.add("open-liquid-cover");
answeredActions.add("open-image-prompt-studio");
answeredActions.add("open-sideask-pad");
answeredActions.add("open-clio-chart");
answeredActions.add("see-as-chart");
answeredActions.add("clio-chart-hand-back");
answeredActions.add("open-clio-project");
answeredActions.add("open-clio-paint");
answeredActions.add("open-one-more-tune");
answeredActions.add("open-todo-da");
answeredActions.add("open-dictation");
answeredActions.add("clio-stage-docmap");
// The deck's print sheet is owned by the lazy ClioStage module for the same
// reason: its command arrives with the module, not with the shell.
answeredActions.add("clio-stage-export-pdf");
answeredActions.add("open-docmap");
// The demonstration-disks module is lazy: its command arrives with the module
// the admission table's loader fetches, and both the Startup Disk row and the
// File menu row dispatch that one id. The call shape is the ordinary
// registerCommand one, so the id is read beside its handler either way.
for (const [, id] of sharedDisksPanel.matchAll(/"([a-z0-9-]+)"\s*[:,]\s*\{\s*handler:/g)) answeredActions.add(id);
for (const action of declaredActions) {
  test.assert(answeredActions.has(action), `the shell's ${action} reaches a handler`);
}

test.assertIncludes(desktop, 'data-action="open-quick-draft"', "the short-draft route stays on the desktop");
test.assertIncludes(quickDraft, 'id="quick-draft-no-project"', "Draft Desk owns a no-project empty state");
test.assertIncludes(quickDraft, "data-quick-draft-create-project", "one action creates the required project");
test.assertMatches(desktopRuntime, /createDefaultProjectForDraftDesk[\s\S]*createProjectRecord[\s\S]*isProjectMounted = true[\s\S]*AISystem6QuickDraft\?\.open/, "the one action creates, mounts, and returns to Draft Desk");

test.assertIncludes(desktop, 'data-system-icon="startupDisk"', "the desktop retains one Startup Disk");
test.assertIncludes(desktop, 'id="active-project-drop-target"', "the desktop retains one Project Hard Disk entry");
test.assert(desktop.match(/id="active-project-drop-target"/g)?.length === 1, "the desktop has exactly one Project Hard Disk entry");
for (const action of ["open-quick-draft", "open-text-disk"]) test.assertIncludes(desktop, action, `fresh desktop exposes ${action}`);
test.assertIncludes(desktop, 'data-open="assistant"', "fresh desktop exposes ClioTalk");

// Quick Draft writes; 文字亮室 looks. Grain, Read and Listen are the darkroom's
// own views, so they are never held back by a reveal — an earlier disclosure
// flag lived on a control that moved out, which left the darkroom with nothing
// it could show. What is conditional is the route: no draft, no darkroom.
test.assertNotIncludes(draftDesk, "quickDraftAdvancedRevealed", "no reveal flag gates the darkroom's own views");
test.assertMatches(draftDesk, /data-quick-draft-display="grain"[^)]*data-quick-draft-display="read"[^)]*data-quick-draft-display="listen"/, "all three darkroom views share one availability rule");
test.assertMatches(draftDesk, /\[data-action="open-lightroom"\][\s\S]{0,200}button\.disabled = !hasBody/, "the route into the darkroom is off until there is a draft to read");
test.assertIncludes(draftDesk, 'const action = hasBody ? "continue" : "draft";', "the stable primary action becomes Continue Writing after the first draft");
test.assertMatches(quickDraft, /quick-draft-save-project-doc[\s\S]*export-markdown[\s\S]*share-markdown[\s\S]*<hr \/>[\s\S]*teachtext[\s\S]*quick-draft-send-review/, "Deliver prioritizes save, download, share, then longer handoffs");

test.assertMatches(control, /use-website-ai[\s\S]*use-local-ai[\s\S]*show-ai-advanced[\s\S]*cloud-own-key-details/, "ordinary AI setup presents Website, Local, then Advanced routes");
test.assertMatches(control, /detect-local-models[\s\S]*local-manual-connection[\s\S]*local-connect-fields/, "local setup detects known apps before showing connection fields");
test.assertIncludes(control, 'id="reset-ai-connection"', "Control Panel exposes Reset AI Connection");
// The writer's own Claude / Codex subscription, run through the CLI on this
// Mac (docs/SUBSCRIPTION-CLI.md), and since 2026-10-24 Anthropic's API with
// the key in this Mac's Keychain, are the routes to those models. Both are
// hidden until the local server says it can serve them; no other paid
// provider API is part of the product.
test.assertIncludes(control, '<option value="claude-subscription" data-i18n="cloud_provider_claude_subscription" data-requires-capability="subscription_cli" hidden>', "the Claude entry is the local subscription CLI, hidden until the server can run it");
test.assertIncludes(control, '<option value="anthropic" data-i18n="cloud_provider_anthropic" data-requires-capability="anthropic_api" hidden>', "the Anthropic API entry is local-only, hidden until the server offers it");
const controlWithoutSubscriptionCli = control.replace(/<option value="(?:(?:claude|codex)-subscription|anthropic)"[^\n]*<\/option>/g, "");
for (const forbiddenProvider of ["Groq", "Gemini", "Anthropic", "Claude"]) {
  test.assertNotIncludes(controlWithoutSubscriptionCli, forbiddenProvider, `Control Panel does not add ${forbiddenProvider} beyond the subscription CLI`);
}
const resetBlock = persistence.match(/async function resetAiConnection\(\)[\s\S]*?\n}\n/)?.[0] || "";
for (const protectedState of ["projects", "chatFiles", "scraps", "mountedTextDisk"]) {
  test.assertNotIncludes(resetBlock, protectedState, `Reset AI Connection preserves ${protectedState}`);
}
test.assertIncludes(cloud, 'AISystem6UserRecoveryMessages?.text?.("cloudConnection")', "cloud errors include a recovery action instead of HTTP details");

const timeoutSource = boot.slice(boot.indexOf("function startupTaskWithTimeout"), boot.indexOf("\n\nasync function boot()"));
const context = vm.createContext({ console: { warn() {} }, setTimeout, clearTimeout, Promise })
installTrBridge(context);;
vm.runInContext(`${timeoutSource}\nthis.startupTaskWithTimeout = startupTaskWithTimeout;`, context);
const invalidLocalResult = await context.startupTaskWithTimeout(Promise.reject(new Error("missing local model")), "local", 20);
const invalidCloudResult = await context.startupTaskWithTimeout(Promise.reject(new Error("invalid cloud provider")), "cloud", 20);
test.assert(invalidLocalResult === null, "an invalid local model resolves as unavailable instead of breaking boot");
test.assert(invalidCloudResult === null, "an invalid cloud provider resolves as unavailable instead of breaking boot");
test.assertMatches(boot, /document\.body\.dataset\.appReady = "ready"[\s\S]*startLocalModelMonitor\(\)/, "desktop readiness is established before ongoing model monitoring");

const manifest = JSON.parse(read("assets/app-icon/manifest.json"));
test.assert(manifest.name === "AI System 6" && manifest.short_name === "System 6", "the Web App Manifest has full and home-screen names");
test.assert(manifest.display === "standalone" && manifest.start_url === "/" && manifest.scope === "/", "the Web App Manifest launches in the site scope as a standalone app");
for (const marker of ["apple-mobile-web-app-capable", "apple-mobile-web-app-title", "apple-touch-icon", "viewport-fit=cover"]) {
  test.assertIncludes(html, marker, `iPhone metadata includes ${marker}`);
}
test.assertMatches(read("app/data/system-dictionary.js"), /id: "install-web-app"[\s\S]{0,1500}?action: "install-web-app"/, "Add to Home Screen help is discoverable as a System Help object with a real action");
test.assertIncludes(actions, '"install-web-app": () => window.AISystem6WebPlatform?.installWebApp?.()', "the System Help install action reaches the real platform install path");
test.assertMatches(webPlatform, /beforeinstallprompt[\s\S]*prompt\.prompt\(\)[\s\S]*userChoice/, "supported browsers install only after the user invokes the action");
test.assertIncludes(webPlatform, "web_install_ios_steps", "iPhone receives the real Share to Add to Home Screen instruction");

for (const api of ["navigator.storage.persisted", "navigator.storage.persist()", "navigator.storage.estimate"]) {
  test.assertIncludes(webPlatform, api, `project storage uses ${api}`);
}
test.assertIncludes(html, 'id="status-project-storage"', "persistent storage status is visible in System Status");
{
  // The first durable draft in a project asks once, on the notifications shelf, for a backup. The
  // reminder is two keys (message, button) so it reads in the language current when it is drawn, and
  // it comes only after the draft is really saved. Driven on the booted desk through Quick Draft's
  // own hand-off; the desk save is made to fail, then to land.
  const { createAppBootVm } = await import("../helpers/app-boot-vm.mjs");
  const desk = createAppBootVm();
  await desk.settleBoot();
  await desk.run(`(async () => { await AISystem6LazyLoader.ensureQuickDraftModule(); projects.push({ id: "first-work", name: "first-work" }); })()`);
  await desk.settleBoot();
  const reminders = () => JSON.parse(desk.run(`JSON.stringify(systemNotifications.filter((item) => item.messageKey === "first_work_backup_reminder").map((item) => ({ messageKey: item.messageKey, actionId: item.actionId, actionLabelKey: item.actionLabelKey, shown: renderSystemNotificationText(item), button: renderSystemNotificationActionLabel(item) })))`));
  const shownAt = () => String(desk.run('projects.find((project) => project.id === "first-work").backupReminderShownAt || ""'));
  const commit = (title, body) => desk.run(`AISystem6QuickDraftHandoff.commitQuickDraftProjectDocument({ projectId: "first-work", title: ${JSON.stringify(title)}, body: ${JSON.stringify(body)} })`);
  desk.run("saveDeskState = async () => false;");
  const unsaved = await commit("First", "A first paragraph.");
  test.assert(unsaved.ok === false && reminders().length === 0 && shownAt() === "", "a draft that could not be saved asks for no backup, and the ask stays available for the draft that does save");
  desk.run("saveDeskState = async () => true;");
  const first = await commit("First", "A first paragraph.");
  const once = reminders();
  test.assert(first.ok === true && once.length === 1 && once[0].actionId === "export-project-backup" && shownAt() !== "", "the first durable draft produces one actionable backup reminder that runs the project backup export");
  test.assert(once[0].actionLabelKey === "export_project_backup" && once[0].shown === desk.run('tr("first_work_backup_reminder")') && once[0].button === desk.run('tr("export_project_backup")'), "the reminder carries a key for its message and a key for its button");
  await desk.run('(async () => { currentLanguage = "zh"; await ensureLanguageFor("zh"); })()');
  const switched = reminders()[0].shown;
  test.assert(switched === desk.run('tr("first_work_backup_reminder")') && switched !== once[0].shown, "and its message is read in the language current when it is drawn, not frozen at the language it was pushed in");
  // A repeat inside two seconds is folded into the last message; age the reminder so a second ask would show.
  desk.run('systemNotifications.forEach((item) => { item.createdAt = new Date(Date.now() - 60000); })');
  await commit("Second", "A second paragraph.");
  test.assert(reminders().length === 1, "a second draft in the same project does not ask again");
}
test.assertIncludes(actions, '"export-project-backup": exportActiveProjectDisk', "the reminder exports the existing Project Hard Disk backup in one action");

for (const surface of [quickDraft, html, html]) {
  test.assertIncludes(surface, "share", "final work has a Share affordance");
}
test.assertIncludes(webPlatform, "navigator.canShare?.({ files: [file] })", "Share prefers a Markdown file when supported");
// shareArtifact hands the sheet a real file first; when the platform cannot
// share files, Markdown falls back to a plain-text share (fallback: "text").
test.assertMatches(
  webPlatform,
  /navigator\.share\(\{ title: safeTitle, files: \[file\] \}\)[\s\S]*fallback === "text"[\s\S]*navigator\.share\(\{ title: safeTitle, text: String\(artifact\.text\) \}\)/,
  "Share falls back from a file to Markdown text"
);
test.assertMatches(webPlatform, /shareArtifact\(\{[\s\S]*fallback: "text",/, "Markdown asks for the text fallback by name");
test.assertIncludes(documents, "async function shareActiveMarkdown", "TeachText shares its current Markdown");
test.assertIncludes(projectCd, "async function shareSelectedProjectCdMarkdown", "Project CD shares the selected Markdown");
test.assertIncludes(webPlatform, 'button.hidden = !canShare', "unsupported Share controls are hidden before interaction");

test.assertIncludes(read("app/data/writing-flow-help.js"), "Nothing here creates a project or chooses the next step for you.", "Read Me explicitly leaves the next step to the user");
test.assertIncludes(read("app/data/writing-flow-help.js"), "也不会替你决定下一步", "中文说明把下一步留给用户");
test.assertMatches(applications, /open-quick-draft[\s\S]*app_desc_draft_desk[\s\S]*open-writing-studio[\s\S]*app_desc_writing_studio/, "Applications explains both short and long writing apps");
for (const key of ["app_desc_cliotalk", "app_desc_reader", "app_desc_searcher"]) {
  test.assertIncludes(applications, key, `Applications explains ${key}`);
}

for (const family of ["cloudConnection", "localConnection", "projectStorage"]) {
  test.assertMatches(recovery, new RegExp(`${family}:[\\s\\S]*message:[\\s\\S]*action:`), `${family} errors pair a message with a recovery action`);
}
for (const key of ["cloud_connection_failed_message", "cloud_connection_failed_action", "local_connection_failed_message", "local_connection_failed_action", "project_storage_unavailable_message", "project_storage_unavailable_action"]) {
  test.assertIncludes(en, `${key}:`, `English has ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese has ${key}`);
}

for (const document of ["docs/ARCHITECTURE.md", "docs/design/DESIGN.md", "docs/design/HIG.md"]) {
  const source = read(document);
  test.assertMatches(source, /first[- ](?:success|finished work)/i, `${document} carries the first-success budget`);
  test.assertMatches(source, /(?:existing|saved) work safer/i, `${document} carries the durability budget`);
  test.assertMatches(source, /(?:returning to\s+work clearer|easier to resume|resumption clearer)/i, `${document} carries the resume budget`);
}

// SideAsk was a mode reachable from two windows' own buttons. As a Desk
// Accessory on the Apple menu it must stay a Desk Accessory: summoned from the
// system menu, floating over the work rather than replacing it, and honest that
// its reply is not saved. A pad that displaced the window it reads would be
// useless, and that is exactly what it did before it was registered as one.
const windows = read("app/core/window-manager.js");
test.assertIncludes(html, 'data-action="open-sideask-pad"', "SideAsk is summonable from the system-wide Apple menu");
test.assert(windowApp("sideAskPad") === "accessories", "SideAsk is a Desk Accessory, so summoning it does not displace the front window");
test.assertMatches(windows, /isDeskAccessorySidecar[\s\S]{0,200}sideAskPad/, "SideAsk sits beside the work as a sidecar, like Dictation and Translation Pad");
{
  // The pad, booted: asked a question about the work in front, then handed over to ClioTalk.
  const pad = await bootSideAskPadDesk();
  await pad.fire("open-sideask-pad");
  pad.bringToFront("questionSheet");
  pad.page('document.querySelector("#question-sheet-body").value = "A sheet."');
  pad.typeQuestion("carry me");
  await pad.fire("sideask-pad-ask");
  await pad.settle("carried reply");
  test.assert(pad.text(".sideask-pad-temporary") === pad.tr("sideask_pad_temporary") && pad.q("#sideask-pad-answer").hidden === false, "the pad says its reply is not saved");
  test.assert(pad.page('document.querySelector(\'[data-window="sideAskPad"]\').classList.contains("is-hidden")') === false, "the pad is open before the hand-over");
  await pad.fire("sideask-pad-promote");
  test.assert(pad.page('document.querySelector(\'[data-window="sideAskPad"]\').classList.contains("is-hidden")') === true, "promoting closes the pad, so the desk keeps one place to look");
  test.assert(pad.page('document.querySelector("#prompt").value') === "carry me\n\n---\n\ncarried reply", "promotion carries the exchange into ClioTalk instead of starting a second conversation");
}

// The Question Sheet exists to hold messy human material before any prose, and
// CLAUDE.md warns that a sparse sheet is what turns the assistant into a
// mouthpiece later. It was a blank page with one hint, so the writer did the
// remembering and the organising. Paired with the sheet, SideAsk turns around
// and interviews them — and the rule that makes the writer feel consulted
// rather than quizzed is that the interviewer may only ask what it could not
// answer itself.
{
  // The interviewer, booted against the Question Sheet and against a window that collects no material.
  const pad = await bootSideAskPadDesk();
  await pad.fire("open-sideask-pad");
  pad.bringToFront("outline");
  const before = pad.runs().length;
  await pad.fire("sideask-pad-interview");
  test.assert(pad.q("#sideask-pad-interview").hidden === true && pad.runs().length === before, "the interview only runs against the surface that collects material");
  // The command's availability already keeps the menu from offering it; the handler itself refuses too.
  // Call the registered handler directly, past the availability check.
  const hiddenBefore = pad.q("#sideask-pad-interview").hidden;
  const statusBefore = pad.text("#sideask-pad-status");
  pad.page('AISystem6Runtime.getCommand("sideask-pad-interview").handler()');
  await pad.vm.settleBoot();
  test.assert(pad.runs().length === before && pad.page("window.__runs.length") === before && pad.q("#sideask-pad-interview").hidden === hiddenBefore && pad.text("#sideask-pad-status") === statusBefore && pad.page('document.querySelector("#sideask-pad-ask").dataset.i18n') === "ask", "called directly, past the availability check, the interview still refuses away from the Question Sheet: no run, no model call, nothing shown or hidden changes");
  pad.bringToFront("questionSheet");
  pad.page('document.querySelector("#question-sheet-body").value = "Notes so far."');
  await pad.fire("sideask-pad-interview");
  const brief = pad.runs().at(-1).options.payload.messages[0].content;
  test.assert(brief.includes("Ask exactly ONE short, concrete question"), "the interviewer asks one thing at a time, not a form");
  test.assert(brief.includes("Only ask what you could not answer yourself"), "the interviewer asks for what only this writer knows");
  test.assert(/never praise, never evaluate their answer/.test(brief), "the interviewer does not substitute flattery for needing the writer");
  await pad.settle("What did the customer actually say?");
  pad.typeQuestion("  the  customer said um,  no  ");
  await pad.fire("sideask-pad-interview");
  test.assert(pad.page('document.querySelector("#question-sheet-body").value') === "Notes so far.\n\n**What did the customer actually say?**\n\nthe  customer said um,  no", "answers land in the sheet the writer owns, verbatim");
  // Karpathy's half of the method is that you ramble at it: the answer field is an ordinary editable
  // target, so the Dictation Pad already reaches it. The moment it becomes something clever, dictation loses it.
  const field = pad.q("#sideask-pad-question");
  test.assert(field.tagName === "TEXTAREA" && field.getAttribute("contenteditable") === null && field.dataset.dictation !== "off" && field.disabled !== true, "the answer field stays an ordinary textarea, which is what dictation can speak into");
}

// Karpathy's half of the method is that you ramble at it instead of composing:
// "I lean back, switch to voice, and go for ten minutes, complete stream of
// consciousness". The pad's answer field is an ordinary editable target, so
// the Dictation Pad already reaches it — verified live, the button lands
// inside the pad beside the field rather than on the window frame. Keep it an
// ordinary field: the moment it becomes something clever, dictation loses it.

test.finish();
