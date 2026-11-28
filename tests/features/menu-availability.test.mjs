// Contract: every menu row must know when it is unavailable.
//
// Why this test exists: updateMenuState() greys a row only when its action has
// an entry in getActionAvailability(). An action missing from that map is not
// "enabled by default" in any deliberate sense — it is simply never asked, so
// the row stays black forever. Finder's File menu had 20 such rows; 18 of them
// answered a click with setStatus("select an item first"), which is a status
// line standing in for a disabled state that was never wired.
//
// System 6's rule is the opposite: a control that cannot act is grey, and the
// grey itself is the information. So the default here is "gate it", and every
// exception has to be written down in ALWAYS_AVAILABLE with a reason.

import { createAppBootVm } from "../helpers/app-boot-vm.mjs";
import { createFeatureTest, read, readAppBuild } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("menu-availability");
// Endfield Terminal, Bureaucracy Meme and 潮汐信笺 are extracted apps pinned as
// minified builds; their template-literal strings read as the quoted literals
// the old sources had, so the same patterns find the commands the page answers.
const builtLiterals = (id) => readAppBuild(id, "js").replace(/`([a-z0-9-]+)`/g, '"$1"');
const menus = read("app/data/menus.js");
const windowManager = read("app/core/window-manager.js");
const actions = read("app/core/actions.js");
// Reader commands: registry behaviour in reader.test.mjs; ids listed so this
// gate stays complete without a window.ts pin.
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
// Bureaucracy Meme is extracted: menu rows are data in the manifest and the
// page answers menu.command for the same list (the pinned build).
const bureaucracyMeme = [
  builtLiterals("bureaucracy-meme"),
  read("apps/desktop/apps/bureaucracy-meme/app.manifest.json"),
  read("app/core/app-admissions.js"),
].join("\n");
const soundscape = read("app/features/soundscape.js");
// CMF Studio is an extracted app: its menu actions are data in its manifest.
const cmfStudio = read("apps/desktop/apps/cmf-studio/app.manifest.json") + read("app/core/app-admissions.js");
const endfieldTerminal = [
  builtLiterals("endfield-terminal"),
  read("apps/desktop/apps/endfield-terminal/app.manifest.json"),
  read("app/core/app-admissions.js"),
].join("\n");
// 潮汐信笺 is an extracted app: its menu rows are data in the manifest and the
// reader answers menu.command for the same list (the pinned build).
const aaronBlog = [
  builtLiterals("tidal-letters"),
  read("apps/desktop/apps/tidal-letters/app.manifest.json"),
].join("\n");
const docMap = read("app/features/docmap.js");
const runtime = read("app/core/runtime.js");

for (const removedAction of [
  "resummarize-chat-title",
  "move-project-trash",
  "guide-use-finder",
  "guide-use-multifinder",
  "guide-open-control",
  "guide-learn-flow",
  "copy-native-brief",
  "export-native-handoff",
  "toggle-tool-dock",
  "clear-question-sheet",
  "save-questions",
  "restore-questions-to-outline",
  "insert-outline-hkrr-intent",
  "clear-outline",
  "save-outline",
  "save-section-draft",
  "insert-to-teachtext",
  "open-disk",
  "save-last",
  // An alias for the Dictation Pad that nothing ever dispatched: no menu row,
  // no button, no shortcut. It still carried an availability entry, so the map
  // looked one row more honest than the menu bar was. "open-dictation" is the
  // live command and shares the same handler.
  "intent-key",
]) {
  test.assertNotIncludes(actions, `"${removedAction}"`, `${removedAction} does not survive as a hidden command handler`);
}

// --- every action a menu can dispatch ---------------------------------------
const menuActions = [...new Set([...menus.matchAll(/menuItem\("([a-z0-9-]+)"/g)].map((m) => m[1]))];
test.assert(menuActions.length > 200, "menus.js declares the application menu actions");

// --- every action getActionAvailability() answers for ------------------------
const availabilityBlock = windowManager.slice(
  windowManager.indexOf("function getActionAvailability()"),
  windowManager.indexOf("function updateMenuState()")
);
test.assert(!!availabilityBlock, "window-manager declares getActionAvailability()");
// The TypeScript windows (Scrapbook, Time Machine, ClioChart, ClioProject,
// ClioStage, Cover Glass, Quick Draft) register their verbs when their module
// loads. The command names are read from the booted desk's own registry after
// those modules have loaded, not from the window sources, so a verb that stops
// registering (or registers under another name) drops out of the gate.
const boot = createAppBootVm();
await boot.settleBoot();
// Scrapbook registers with the boot bundle; the rest load through the page's
// own lazy loader (the registry's lazy.ensure where the window has one).
for (const windowName of ["timeMachine", "clioChart", "clioProject", "clioStage", "liquidCover"]) {
  await boot.run(`windowRegistry.${windowName}.lazy.ensure()`);
}
await boot.run("AISystem6LazyLoader.ensureQuickDraftModule()");
await boot.settleBoot();
const liveCommandIds = JSON.parse(boot.run("JSON.stringify(AISystem6Runtime.listCommands())"));
const liveMatches = (pattern) => liveCommandIds.filter((id) => pattern.test(id));
// Each family answers the gate with a real predicate: the registry holds the
// verbs the window ships (a floor, so a verb that stops registering is caught
// even where its menu row is not in menus.js), each with an isAvailable()
// that returns a boolean on the booted desk.
for (const [family, pattern, floor] of [
  ["Scrapbook", /^(open-scrapbook|scrapbook-[a-z0-9-]+|focus-scrapbook-question)$/, 13],
  ["Time Machine", /^(open-time-machine|time-machine-[a-z0-9-]+)$/, 24],
  ["ClioChart", /^(open-clio-chart|see-as-chart|clio-chart-[a-z0-9-]+)$/, 53],
  ["ClioProject", /^(open-clio-project|clio-project-[a-z0-9-]+)$/, 9],
  ["ClioStage", /^(open-clio-stage|clio-stage-[a-z0-9-]+|focus-clio-stage-question)$/, 28],
  ["Cover Glass", /^(open-liquid-cover|cover-[a-z0-9-]+)$/, 26],
  ["Quick Draft", /^(open-quick-draft|quick-draft-[a-z0-9-]+|lightroom-[a-z0-9-]+)$/, 65],
]) {
  const ids = liveMatches(pattern);
  test.assert(ids.length >= floor, `${family} registers its verbs on the booted desk (${ids.length} >= ${floor})`);
  const withoutPredicate = ids.filter((id) => typeof boot.context.AISystem6Runtime.getCommand(id)?.isAvailable !== "function"
    || typeof boot.context.AISystem6Runtime.getCommand(id).isAvailable() !== "boolean");
  test.assert(withoutPredicate.length === 0, `${family} verbs each answer availability with a boolean${withoutPredicate.length ? ` — not: ${withoutPredicate.join(", ")}` : ""}`);
}
const runtimeCommandIds = new Set(
  [
    ...liveMatches(/^(open-scrapbook|scrapbook-[a-z0-9-]+|focus-scrapbook-question)$/),
    ...readerCommandIds,
    // Part 2's window verbs register from windowshade-entry.js, and Sierra's
    // tab verbs (WINDOW-TABS-SPEC §5) register there too. Each carries its own
    // isAvailable, so naming them here is reading the gate where it is written.
    ...[...read("app/core/windowshade-entry.js").matchAll(/registerCommand\?\.\("([a-z0-9-]+)"/g)].map((match) => match[1]),
    ...liveMatches(/^(open-time-machine|time-machine-[a-z0-9-]+)$/),
    ...bureaucracyMeme.matchAll(/"(open-bureaucracy-meme|meme-[a-z0-9-]+)"/g).map((match) => match[1]),
    ...soundscape.matchAll(/"(open-soundscape|soundscape-[a-z0-9-]+)"/g).map((match) => match[1]),
    ...liveMatches(/^(open-clio-chart|see-as-chart|clio-chart-[a-z0-9-]+)$/),
    // ClioProject registers its verbs with their own isAvailable, ClioChart's way.
    ...liveMatches(/^(open-clio-project|clio-project-[a-z0-9-]+)$/),
    ...liveMatches(/^(open-clio-stage|clio-stage-[a-z0-9-]+|focus-clio-stage-question)$/),
    ...cmfStudio.matchAll(/"(open-cmf-studio|cmf-[a-z0-9-]+)"/g).map((match) => match[1]),
    ...liveMatches(/^(open-liquid-cover|cover-[a-z0-9-]+)$/),
    ...[
      "micropolis-new-city",
      "micropolis-save-city",
      "micropolis-open-city",
      "micropolis-budget",
      "micropolis-evaluation",
      "micropolis-disaster-fire",
      "micropolis-disaster-flood",
      "micropolis-disaster-tornado",
      "micropolis-disaster-earthquake",
      "micropolis-disaster-monster",
      "micropolis-disaster-crash",
      "micropolis-disaster-meltdown",
      "micropolis-pause",
      "micropolis-speed-slow",
      "micropolis-speed-med",
      "micropolis-speed-fast",
    ],
    ...endfieldTerminal.matchAll(/"(open-endfield-terminal|endfield-[a-z0-9-]+)"/g).map((match) => match[1]),
    // 文字亮室's verbs are registered beside Quick Draft's but answer to their
    // own rule, lightroomCommandAvailable(), so they are gated the same way.
    ...liveMatches(/^(open-quick-draft|quick-draft-[a-z0-9-]+|lightroom-[a-z0-9-]+)$/),
    // 潮汐信笺 owns its reader verbs; the app answers menu.availability for each
    // (always on) and the host gates them by the manifest row. The opener is the
    // admission row's command, collected below with every other admitted command.
    ...aaronBlog.matchAll(/"(open-aaron-blog|blog-[a-z0-9-]+)"/g).map((match) => match[1]),
    ...docMap.matchAll(/"(open-docmap|docmap-[a-z0-9-]+|focus-docmap-question)"/g).map((match) => match[1]),
  ]
);
const gated = new Set([
  ...availabilityBlock.matchAll(/^\s{4}"([a-z0-9-]+)":/gm),
  ...runtimeCommandIds,
  // The availability map fills from the admission table at runtime, so every
  // command the table admits is gated: the row is the declaration that the
  // window, its loader and its opener exist. Seven hand-written `true` rows moved
  // into the table, and this is the same claim read from its new address.
  ...[...read("app/core/app-admissions.js").matchAll(/command: "([a-z0-9-]+)"/g)].map((match) => match[1]),
  ...[...read("app/core/app-admissions.js").matchAll(/^\s+"([a-z0-9-]+)": ensure\w+/gm)].map((match) => match[1]),
].map((value) => (typeof value === "string" ? value : value[1])));
test.assert(gated.size > 200, "getActionAvailability() answers for the menu actions");
test.assert(runtimeCommandIds.size > 0, "registered runtime commands answer for their menu rows");
test.assertIncludes(runtime, "function dispatchCommand", "runtime commands have an explicit dispatcher");

// WindowShade registers its commands eagerly from a table. Exercise the real
// registry and map instead of guessing command ownership from source spelling.
const windowActions = menuActions.filter(action => /^(window-|windowshade-)/.test(action));
const liveAvailability = boot.context.getActionAvailability();
for (const action of windowActions) {
  const command = boot.context.AISystem6Runtime.getCommand(action);
  test.assert(typeof command?.handler === "function", `${action} has a live runtime handler`);
  test.assert(typeof command?.isAvailable === "function", `${action} has an explicit runtime availability predicate`);
  if (typeof command?.isAvailable !== "function") continue;
  const answer = command.isAvailable();
  test.assert(typeof answer === "boolean", `${action} returns an actual boolean availability`);
  test.assert(liveAvailability[action] === answer, `${action} menu availability matches its runtime predicate`);
  gated.add(action);
}

// --- the written-down exceptions ---------------------------------------------
// Each entry is an action that is genuinely valid whenever its menu is open.
// Adding a row here is a decision, not a default: say why.
// "Navigation" is not an exemption on its own: the writing-route windows are
// withheld in the desktop workspace profile, so a row that never reports its
// availability stays black while the click is refused. Those four now answer
// through getActionAvailability() like open-review-desk always did.
const ALWAYS_AVAILABLE = new Map([
  // Navigation: opening the manuscript is valid in every workspace profile.
  ["open-teachtext-manuscript", "navigation"],
  ["new-note", "creating an empty note needs no selection"],
  ["show-clipboard", "System 6 Show Clipboard row opens the Clipboard desk accessory, which is always there to open"],
  // Appearance choices are always valid and update their own checked state.
  ["set-theme-classic", "Appearance choice is valid from every application"],
  ["set-theme-system-7", "Appearance choice is valid from every application"],
  ["set-theme-platinum", "Appearance choice is valid from every application"],
  ["set-theme-drawing-board", "Appearance choice is valid from every application"],
  ["set-theme-aqua", "Appearance choice is valid from every application"],
  ["set-theme-tiger", "Appearance choice is valid from every application"],
  ["set-theme-snow-leopard", "Appearance choice is valid from every application"],
  ["set-theme-lion", "Appearance choice is valid from every application"],
  ["set-theme-yosemite", "Appearance choice is valid from every application"],
  ["set-theme-big-sur", "Appearance choice is valid from every application"],
  ["set-theme-nextstep", "Appearance choice is valid from every application"],
  ["set-theme-liquid-glass", "Appearance choice is valid from every application"],
  // Line spacing is a reading/writing preference, not a document action: it is
  // valid whenever the Writing menu is open, project or no project.
  ["set-line-spacing-compact", "Line spacing choice is valid from every writing surface"],
  ["set-line-spacing-standard", "Line spacing choice is valid from every writing surface"],
  ["set-line-spacing-relaxed", "Line spacing choice is valid from every writing surface"],
]);

// Time Machine used to be exempt: its verbs live in a lazy module whose state
// getActionAvailability() cannot read directly. It reads it through the
// module's public menuState() instead, the same way it already read
// docMapReadiness(), so the debt is paid and the budget is zero. An unloaded
// Time Machine returns nothing and every row stays grey.
const timeMachineActions = menuActions.filter((action) => action.startsWith("time-machine-") && !gated.has(action));
const TIME_MACHINE_UNGATED_BUDGET = 0;
test.assert(
  timeMachineActions.length <= TIME_MACHINE_UNGATED_BUDGET,
  `Time Machine ungated verbs stay within budget (${timeMachineActions.length}/${TIME_MACHINE_UNGATED_BUDGET})`
);
// The darkroom answering for its own rows, and either front window opening the shared
// rows, are exercised against the booted desk in quick-draft-menu-commands.test.mjs.
// Time Machine availability comes from the module that owns the state: the
// booted desk below adds the window, focuses it, and asks
// timeMachineCommandAvailable for every action directly.
// The five Time Machine commands each grey on their own precondition; the
// window is run through the booted desk and every action is asked directly.
{
  const { createTimeMachineVm } = await import("../helpers/time-machine-vm.mjs");
  const vmw = await createTimeMachineVm();
  vmw.run('window.AISystem6WindowManager.openWindow("timeMachine"); window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("timeMachine"));');
  const available = (action) => vmw.run(`timeMachineCommandAvailable(${JSON.stringify(action)})`);
  const back = "time-machine-back";
  const forward = "time-machine-forward";
  const stop = "time-machine-stop";
  const clip = "time-machine-clip";
  const preserve = "time-machine-preserve-wayback";
  test.assert(
    [back, forward, stop, clip, preserve].every((action) => available(action) === false),
    "Time Machine's back/forward/stop/clip/preserve all grey on an empty desk",
  );
  vmw.run(`
    const tab = prepareTimeMachineBlankLaunch();
    tab.state = { ...(tab.state || {}), history: [{ url: "https://a.test/1", provider: "wayback" }, { url: "https://a.test/2", provider: "wayback" }], historyIndex: 1, address: "https://a.test/2" };
    timeMachineAddressInput.value = "https://a.test/2";
  `);
  test.assert(available(back) === true, "time-machine-back greys on its own precondition: a history behind the page");
  vmw.run("activeTimeMachineTab().state.historyIndex = 0;");
  test.assert(available(forward) === true, "time-machine-forward greys on its own precondition: a history ahead of the page");
  vmw.run("currentTimeMachineRequest = {};");
  test.assert(available(stop) === true, "time-machine-stop greys on its own precondition: a request in flight");
  vmw.run(`
    currentTimeMachinePage = { title: "P", url: "https://a.test/live", archive: null, reader: { text: "alpha beta", title: "P" } };
    timeMachineEnabledInput.checked = false;
  `);
  test.assert(available(preserve) === true, "time-machine-preserve-wayback greys on its own precondition: a live page not yet archived");
  vmw.run(`
    currentTimeMachineView = "reader";
    timeMachineRenderPageForTest = null;
    timeMachineRenderReader();
    const body = timeMachineReaderEl.querySelector(".reader-body-content");
    window.getSelection = () => ({ rangeCount: 1, anchorNode: body, focusNode: body, toString: () => "beta" });
  `);
  test.assert(available(clip) === true, "time-machine-clip greys on its own precondition: a selected passage");
}

// --- the gate ----------------------------------------------------------------
const ungated = menuActions.filter((action) => (
  !gated.has(action)
  && !ALWAYS_AVAILABLE.has(action)
));

test.assert(
  ungated.length === 0,
  ungated.length
    ? `every menu action is gated or explicitly exempt — ungated: ${ungated.join(", ")}`
    : "every menu action is gated or explicitly exempt"
);

// --- the verbs that used to fake it ------------------------------------------
// These are the rows from the Finder File menu audit. Pinned by name so a
// future refactor cannot quietly drop their gating again.
[
  "install-mounted-skill",
  "preview-mounted-skill",
  "toggle-project-memory",
  "toggle-project-skill",
  "attach-retrospective-next-task",
  "create-skill-draft-from-retrospective",
  "create-project-skill-from-draft",
  "view-modification-suggestion-diff",
  "accept-modification-suggestion",
  "reject-modification-suggestion",
  "create-task-config-from-draft",
  "run-task-config",
  "pause-task-config",
  "resume-task-config",
  "complete-task-config",
  "cancel-task-config",
  "create-task-checkpoint",
  "restore-task-checkpoint",
].forEach((action) => {
  test.assert(gated.has(action), `${action} reports its own availability`);
});

// Task lifecycle verbs must be mutually exclusive: their grey/black pattern is
// how the menu says which step the task is on.
test.assertMatches(
  availabilityBlock,
  /"pause-task-config": selectedTaskLifecycle === "running"/,
  "pause is offered only while the task is running"
);
test.assertMatches(
  availabilityBlock,
  /"resume-task-config": selectedTaskLifecycle === "paused"/,
  "resume is offered only while the task is paused"
);
test.assertMatches(
  menus,
  /menu\("task", "menu_task", \[[\s\S]*?run-task-config[\s\S]*?restore-task-checkpoint[\s\S]*?\], \{ menuCondition: "task-menu" \}\)/,
  "Finder task lifecycle commands live in their own conditional top-level menu"
);
test.assertIncludes(
  menus,
  "if (definition.menuCondition) menuElement.dataset.menuCondition = definition.menuCondition;",
  "The menu renderer exposes top-level availability to the shared condition gate"
);
test.assertIncludes(
  windowManager,
  "btn.disabled = !state[action];",
  "Unavailable menu commands use native disabled semantics as well as visual dimming"
);

// --- rows that answered with the literal `true` ------------------------------
// A literal is invisible to the gate above: an action present in the map counts
// as gated whether its answer is a condition or a permanent yes. These rows had
// a real precondition hiding behind the literal, and each condition below is
// the one the handler already checked before refusing with a status line.
for (const [action, condition] of [
  ["review-view-manuscript", "canViewReviewManuscript"],
]) {
  test.assertIncludes(availabilityBlock, `"${action}": ${condition},`, `${action} greys on its own precondition`);
}

// The Split button and runRebuildFlow() must not drift apart on how much
// source is enough, so the number has one home. The window's own buttons are
// data-action-availability="independent": the flow greys them from its state.
test.assertIncludes(
  read("app/core/config.js"),
  "rebuildMinSourceChars: 400,",
  "the rebuild source minimum is one shared constant"
);
{
  const { createAppBootVm } = await import("../helpers/app-boot-vm.mjs");
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  await vmw.run("AISystem6LazyLoader.ensureWritingFlowModule()");
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
  vmw.run(`
    Object.assign(rebuildFlowState(), {
      text: "x".repeat(Math.max(0, (rebuildMinSourceChars || 400) - 1)),
      sourceKind: "sample",
      phase: "empty",
      failure: "",
    });
    openRebuildFlow();
  `);
  for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
  await vmw.run("runRebuildFlow()");
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
  test.assert(
    vmw.run(`rebuildFlowState().text.length < rebuildMinSourceChars`)
      && vmw.run(`String(rebuildFlowState().failure || "").length > 0`),
    "runRebuildFlow() refuses on the same number the Split button greys on",
  );
  test.assert(
    vmw.run('document.querySelector(\'[data-window="rebuildFlow"] .rebuild-actions\')?.dataset?.actionAvailability') === "independent",
    "the rebuild window owns its buttons' availability",
  );
  // Changing the source select to Reader with no loaded page must yield empty
  // text, not the Reader pane's empty-state chrome.
  await vmw.run(`(() => {
    currentReaderPage = null;
    const select = document.querySelector("#rebuild-flow-source-kind");
    select.value = "reader";
    select.dispatchEvent({ type: "change", target: select });
  })()`);
  for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
  test.assert(
    vmw.run('rebuildFlowState().sourceKind === "reader"')
      && vmw.run('rebuildFlowState().text === ""'),
    "the rebuild source is the loaded Reader page, never the pane's empty state",
  );
}
test.assertIncludes(
  read("app/features/documents-chat.js"),
  "function canEnterTeachTextReviewState(",
  "the Review Desk precondition is a predicate the menu can ask without side effects"
);

// The literals that survive, each with the reason it cannot refuse. Listed so
// deleting the entry — which silently restores the never-asked bug — fails.
const DELIBERATE_LITERALS = new Map([
  ["new-document", "a scratch document needs no project; new-text-document is the project-backed verb"],
  ["open-text-document", "same scratch document, opened from a file the user picks"],
  ["open-rebuild-flow", "opening the window is valid wherever the studio is"],
  ["open-context-panel", "opens a window"],
  ["open-find-file", "opens a window"],
  ["open-find-path", "opens a window"],
  ["open-dictation", "the pad names the Note Pad as its destination when no field is open"],
]);
for (const [action, reason] of DELIBERATE_LITERALS) {
  test.assert(gated.has(action), `${action} still answers getActionAvailability() (${reason})`);
}

// A command name must not outlive its handler.
//
// model-roles.js lists the commands that cannot finish without a model, so the
// menus can grey them out. When a command is deleted, a name left behind here
// is a rule about something that no longer exists -- harmless to run, and
// exactly the kind of stale reference that made 43 controls look alive for
// three months. Five names survived one deletion pass because the pass covered
// actions.js and window-manager.js and forgot this file.
const modelRoles = read("app/core/model-roles.js");
const registeredNames = new Set([
  ...read("app/core/actions.js").matchAll(/"([a-z][a-z0-9-]{3,})":/g),
].map((m) => m[1]));
const orphanRoles = [...modelRoles.matchAll(/^\s*"([a-z][a-z0-9-]{3,})",/gm)]
  .map((m) => m[1])
  .filter((name) => !registeredNames.has(name));
test.assert(
  orphanRoles.length === 0,
  orphanRoles.length === 0
    ? "every command in the model-backed set still has a handler"
    : `model-backed command names with no handler left: ${orphanRoles.join(", ")}`,
);

test.finish();
