// Quick Draft's and 文字亮室's menu commands, through the booted desk: which rows
// the menu bar offers in each state, what each row does when it runs, and the
// way into the darkroom. These used to be string pins on the handoff window's
// source (draft-desk.test.mjs).

import "../helpers/desk-source.mjs"; // first: it and the harness import each other
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("quick-draft-menu-commands");

// ---- The menu bar's questions and answers, through the booted desk ----------------
// Every command Quick Draft and 文字亮室 register is asked the way the menu bar
// asks (AISystem6Runtime.commandAvailability) and run the way a menu click runs
// it (dispatchCommand). The booted desk is the real page: Quick Draft loaded
// lazily, its window in front, the state a writer would be in.
{
  const { createQuickDraftMenuDesk } = await import("../helpers/quick-draft-menu-desk.mjs");
  const desk = await createQuickDraftMenuDesk();
  const everyQuickDraftCommand = [
    "open-quick-draft", "quick-draft-open-writing-studio", "quick-draft-import-chat", "quick-draft-walk-return",
    "quick-draft-vent-on", "quick-draft-vent-off", "quick-draft-vent-summary", "quick-draft-compose",
    "quick-draft-apply", "quick-draft-develop", "quick-draft-view-body", "quick-draft-view-grain",
    "quick-draft-view-read", "quick-draft-view-listen", "quick-draft-toggle-materials",
    "quick-draft-toggle-adjustments", "quick-draft-toggle-sideask", "quick-draft-talk-points",
    "quick-draft-mingming", "quick-draft-luoluo", "quick-draft-hkrr", "quick-draft-praise",
    "quick-draft-save-project", "quick-draft-copy-markdown", "quick-draft-send-teachtext", "quick-draft-send-review",
  ];
  const availableNow = () => everyQuickDraftCommand.filter((name) => desk.available(name));
  const sameSet = (actual, expected) => JSON.stringify([...actual].sort()) === JSON.stringify([...expected].sort());
  const label = (actual, expected) => `got ${JSON.stringify(actual.filter((n) => !expected.includes(n)))} extra, ${JSON.stringify(expected.filter((n) => !actual.includes(n)))} missing`;
  const expectRows = (expected, message) => {
    const actual = availableNow();
    test.assert(sameSet(actual, expected), `${message} (${label(actual, expected)})`);
  };
  test.assert(JSON.stringify(await desk.json(`return ${JSON.stringify(everyQuickDraftCommand)}.filter((name) => !AISystem6Runtime.getCommand(name));`)) === "[]",
    "every Quick Draft menu command is registered with the runtime");

  const blankSheet = ["open-quick-draft", "quick-draft-open-writing-studio", "quick-draft-import-chat", "quick-draft-walk-return", "quick-draft-vent-on", "quick-draft-view-body"];
  const bodyRows = ["quick-draft-view-grain", "quick-draft-view-read", "quick-draft-view-listen", "quick-draft-toggle-materials",
    "quick-draft-toggle-adjustments", "quick-draft-save-project", "quick-draft-copy-markdown", "quick-draft-send-teachtext", "quick-draft-send-review"];
  const modelBodyRows = ["quick-draft-mingming", "quick-draft-luoluo", "quick-draft-hkrr", "quick-draft-praise"];

  // A blank sheet with a model connected: nothing that needs a draft pretends to run.
  desk.seedDraft("");
  expectRows(blankSheet, "on the blank sheet only the doors, Vent Mode, the walk and the Body view are live");
  test.assert(!desk.available("quick-draft-view-grain") && !desk.available("quick-draft-toggle-materials") && !desk.available("quick-draft-toggle-adjustments")
    && !desk.available("quick-draft-mingming") && !desk.available("quick-draft-send-review"),
    "Grain, Listen, Materials, Adjustments and the body review commands do not appear before the draft exists (the panels sit around a body: unavailable on a blank sheet is by design)");

  // Something said but no body yet: Draft and Talk Points have real input; the reviews still do not.
  desk.typeInto("quick-draft-say", "想说的一句话");
  expectRows([...blankSheet, "quick-draft-compose", "quick-draft-talk-points"], "typed input without a body unlocks Draft and Talk Points only");
  test.assert(desk.run(`syncQuickDraftAiAvailability(), document.getElementById("quick-draft-save").disabled`) === false,
    "the in-window Draft key reads the same input the menu row does");
  desk.setModelAvailable(false);
  expectRows(blankSheet, "with no model connected Draft stays off even with input");
  test.assert(desk.run(`syncQuickDraftAiAvailability(), document.getElementById("quick-draft-save").disabled`) === true,
    "and the in-window Draft key agrees");
  desk.setModelAvailable(true);
  desk.typeInto("quick-draft-say", "");

  // A written body, no model: everything local is live, nothing that asks a model is.
  desk.seedDraft("这是一段已经写好的正文。");
  desk.setModelAvailable(false);
  expectRows([...blankSheet, ...bodyRows], "a body without a model opens the local rows and keeps the model rows off");
  desk.setModelAvailable(true);
  expectRows([...blankSheet, ...bodyRows, ...modelBodyRows, "quick-draft-compose", "quick-draft-talk-points"], "a body with a model opens every writing row");

  // Vent capture: one switch, two rows.
  desk.setVentActive(true);
  expectRows([...blankSheet.filter((name) => name !== "quick-draft-vent-on"), "quick-draft-vent-off", ...bodyRows, ...modelBodyRows, "quick-draft-compose", "quick-draft-talk-points"],
    "while vent capture runs, Start is off and End is on");
  desk.setVentActive(false);

  // Organizing needs both a model and material to organize.
  desk.typeInto("quick-draft-sources", "一段贴进来的材料");
  test.assert(desk.available("quick-draft-vent-summary") === true, "pasted material with a model makes Organize available");
  desk.setModelAvailable(false);
  test.assert(desk.available("quick-draft-vent-summary") === false, "and no model takes it away again");
  desk.setModelAvailable(true);
  desk.typeInto("quick-draft-sources", "");
  test.assert(desk.available("quick-draft-vent-summary") === false, "no material, no Organize");

  // Preview and Develop follow the one state the footer keys read (lightroomActionState).
  const previewState = (preview, develop) => desk.run(`lightroomActionState = () => ({ hasBody: true, enabled: true, proof: true, preview: { available: ${preview}, reason: "" }, develop: { available: ${develop}, reason: "" } });`);
  const realActionState = desk.run(`(globalThis.__realActionState = lightroomActionState, true)`);
  previewState(true, false);
  test.assert(desk.available("quick-draft-apply") === true && desk.available("quick-draft-develop") === false,
    "Preview is available when the state says it can run, Develop only when it says so too");
  previewState(false, true);
  test.assert(desk.available("quick-draft-apply") === false && desk.available("quick-draft-develop") === true,
    "and the two answers are independent");
  desk.seedDraft("");
  test.assert(desk.available("quick-draft-develop") === false,
    "Develop on the writing window also needs a real body, however ready the composite is");
  desk.run(`lightroomActionState = globalThis.__realActionState`);

  // The sideask row exists only where a single Finder can pair two windows.
  test.assert(desk.available("quick-draft-toggle-sideask") === false, "under MultiFinder there is no SideAsk pairing to toggle");

  // Not Quick Draft's window: nothing but the door is offered.
  await desk.front("about");
  expectRows(["open-quick-draft"], "with another application in front, only the open door answers");
  await desk.front("quickDraft");

  // 文字亮室 in front: the shared rows read the darkroom's own subject, and the writing rows are gone.
  desk.seedDraft("");
  await desk.front("lightroom");
  expectRows(["open-quick-draft", "quick-draft-view-body"], "an empty darkroom still offers the way back to the paper, and nothing else of Quick Draft's");
  desk.seedDraft("暗室里的正文。");
  expectRows(["open-quick-draft", "quick-draft-view-body", "quick-draft-view-grain", "quick-draft-view-read", "quick-draft-view-listen"],
    "the darkroom's three views follow its subject's text, not Quick Draft's writing rules");
  // A developed document is the subject while the draft itself is empty: its text is what counts.
  desk.seedDraft("");
  desk.run(`chatFiles.push({ id: "subject-doc", projectId: activeProjectId, type: "text", name: "别人的稿子", body: "另一份稿子的正文。" }); lightroomSubject = { documentId: "subject-doc", name: "别人的稿子" };`);
  test.assert(desk.available("quick-draft-view-grain") === true && desk.available("quick-draft-view-read") === true,
    "the darkroom's views read the developed document's text, not the empty draft's");
  desk.run(`lightroomSubject = null;`);
  test.assert(desk.available("quick-draft-view-grain") === false, "and with the subject released the empty draft has nothing to view");
  previewState(true, false);
  desk.seedDraft("");
  test.assert(desk.available("quick-draft-apply") === true && desk.available("quick-draft-develop") === false,
    "the darkroom's Preview answers for its own state, whether or not the draft has a body");
  previewState(true, true);
  test.assert(desk.available("quick-draft-develop") === true,
    "and its Develop needs no body of the writing window's own");
  desk.run(`lightroomActionState = globalThis.__realActionState`);

  // 文字亮室's own verbs.
  await desk.front("lightroom");
  desk.seedDraft("暗室里的正文。");
  desk.run(`AISystem6QuickDraft.setDisplayMode("grain")`);
  await desk.front("lightroom");
  test.assert(desk.available("lightroom-page-setup") === false && desk.available("lightroom-print") === false,
    "Page Setup and Print are off while the paper is on the grain view");
  desk.run(`AISystem6QuickDraft.setDisplayMode("read")`);
  await desk.front("lightroom");
  test.assert(desk.available("lightroom-page-setup") === true && desk.available("lightroom-print") === true,
    "and on once the reading view is showing");
  desk.run(`AISystem6QuickDraft.setDisplayMode("listen")`);
  await desk.front("lightroom");
  test.assert(desk.available("lightroom-page-setup") === false, "the listening view cannot be put on a page either");

  const develops = (reason, at) => ({ id: `ver-${reason}`, kind: "version", reason, label: reason, body: "冲洗前正文", title: "T", createdAt: at, at });
  desk.seedDraft("暗室里的正文。", { pendingDarkroom: { versions: [develops("before-develop", "2026-11-20T00:01:00.000Z")] } });
  test.assert(desk.available("lightroom-undo-develop") === true, "Undo Develop is on while a develop is the newest version");
  desk.seedDraft("暗室里的正文。", { pendingDarkroom: { versions: [develops("before-develop", "2026-11-20T00:01:00.000Z"), develops("save", "2026-11-20T00:02:00.000Z")] } });
  test.assert(desk.available("lightroom-undo-develop") === false, "a version saved after the develop takes Undo Develop away");
  desk.seedDraft("暗室里的正文。", { pendingDarkroom: { versions: [develops("before-develop", "2026-11-20T00:01:00.000Z")] } });
  desk.spyQuickDraft(["isReadOnlySubject"], { isReadOnlySubject: true });
  test.assert(desk.available("lightroom-undo-develop") === false, "and Undo Develop needs the pen: a read-only subject cannot be undone");
  desk.restoreQuickDraft();

  // Show/Hide Adjustments asks the toggle's own question (is there a darkroom layout to fold),
  // not "has the subject any text": an empty darkroom shows its greyed stack and can fold it.
  desk.seedDraft("");
  test.assert(desk.available("lightroom-toggle-inspector") === true && desk.available("lightroom-save-version") === false,
    "the stack toggle stays available in an empty darkroom while the rows that need text are off");
  await desk.front("quickDraft");

  // What each Quick Draft menu command does when it runs: the call it makes into the live paper.
  desk.seedDraft("可以被运行的正文。");
  const quickDraftCalls = ["applyAdjustments", "develop", "setDisplayMode", "togglePanel", "setVentMode", "startWritingNow",
    "collectVentOutline", "runClioTalkAction", "returnFromWalk", "importChatScreenshots", "open",
    "saveQuickDraftAsProjectDocument", "copyMarkdown", "transferQuickDraftToTeachText", "sendQuickDraftToReviewDesk"];
  desk.spyQuickDraft(quickDraftCalls);
  previewState(true, true);
  desk.setVentActive(false);
  const fire = async (action) => { await desk.dispatch(action); const calls = desk.calls(); desk.spyQuickDraft(quickDraftCalls); return JSON.stringify(calls); };
  test.assert(await fire("quick-draft-apply") === '[["applyAdjustments"]]', "the Preview menu command fires the paper's Preview");
  test.assert(await fire("quick-draft-develop") === '[["develop"]]', "the Develop menu command fires the paper's Develop");
  test.assert(await fire("quick-draft-view-body") === '[["setDisplayMode","body"]]', "Body menu selection sets the body paper");
  test.assert(await fire("quick-draft-view-grain") === '[["setDisplayMode","grain"]]', "Grain menu selection sets the grain view");
  test.assert(await fire("quick-draft-view-read") === '[["setDisplayMode","read"]]', "Read menu selection sets the reading view");
  test.assert(await fire("quick-draft-view-listen") === '[["setDisplayMode","listen"]]', "Listen is a runtime command that sets the listen view");
  test.assert(await fire("quick-draft-toggle-materials") === '[["togglePanel","shelf"]]', "the Materials menu command toggles the shelf");
  test.assert(await fire("quick-draft-toggle-adjustments") === '[["togglePanel","inspector"]]', "the Adjustments menu command toggles the stack");
  test.assert(await fire("quick-draft-vent-on") === '[["setVentMode",true]]', "Start Vent Mode starts it");
  desk.setVentActive(true);
  test.assert(await fire("quick-draft-vent-off") === '[["setVentMode",false]]', "End Vent Mode ends it");
  desk.setVentActive(false);
  test.assert(await fire("quick-draft-compose") === '[["startWritingNow"]]', "Draft starts the writing");
  test.assert(await fire("quick-draft-talk-points") === '[["runClioTalkAction","organize"]]', "Talk Points asks ClioTalk to organize");
  test.assert(await fire("quick-draft-mingming") === '[["runClioTalkAction","mingming"]]', "the reader lens runs as a ClioTalk action");
  test.assert(await fire("quick-draft-praise") === '[["runClioTalkAction","praise"]]', "praise runs as a ClioTalk action");
  test.assert(await fire("quick-draft-walk-return") === '[["returnFromWalk"]]', "the walk menu row reaches intake");
  test.assert(await fire("quick-draft-import-chat") === '[["importChatScreenshots"]]', "the import row reaches intake");
  test.assert(await fire("quick-draft-save-project") === '[["saveQuickDraftAsProjectDocument"]]', "Save to Project saves the project document");
  test.assert(await fire("quick-draft-copy-markdown") === '[["copyMarkdown"]]', "Copy Markdown copies");
  test.assert(await fire("quick-draft-send-teachtext") === '[["transferQuickDraftToTeachText"]]', "Send to TeachText hands over");
  test.assert(await fire("quick-draft-send-review") === '[["sendQuickDraftToReviewDesk"]]', "Send to Review Desk hands over");
  await desk.front("about");
  test.assert(await fire("quick-draft-view-body") === "[]", "a command the front window does not offer does not run");
  test.assert(await fire("open-quick-draft") === '[["open"]]', "the open door answers from any front window and opens Quick Draft");
  await desk.front("quickDraft");
  desk.restoreQuickDraft();
  desk.run(`lightroomActionState = globalThis.__realActionState`);

  // SideAsk pairs ClioTalk with Quick Draft, not with TeachText.
  desk.run(`runtimeEnvironment = "finder"`);
  test.assert(desk.available("quick-draft-toggle-sideask") === true, "in the single Finder the SideAsk row is available");
  const sideAsk = await desk.dispatch("quick-draft-toggle-sideask");
  await desk.run(`(async () => { for (let i = 0; i < 80; i += 1) await Promise.resolve(); })()`);
  test.assert(sideAsk.ok && desk.run(`sideAskEnabled === true && sideAskAnchorAppId`) === "quickDraft"
    && desk.run(`!AISystem6WindowManager.getWindow("assistant").classList.contains("is-hidden")`),
    `the SideAsk menu command pairs the assistant with Quick Draft ${JSON.stringify([sideAsk, desk.run("[sideAskEnabled, sideAskAnchorAppId, runtimeEnvironment]")])}`);

  desk.run(`runtimeEnvironment = "multifinder"`);

  // The public API keeps its retired surfaces gone, and 文字亮室's rows are asked through it.
  const apiKeys = desk.run(`Object.keys(window.__realQuickDraft || window.AISystem6QuickDraft).join(",")`).split(",");
  test.assert(!apiKeys.includes("setView") && !apiKeys.includes("surfaceMode") && apiKeys.length > 40,
    "the public Quick Draft API cannot reopen the retired canvas or expose retired surface state");
  test.assert(!("surfaceMode" in JSON.parse(desk.run(`JSON.stringify(AISystem6QuickDraft.getContextSnapshot())`))),
    "and its context snapshot carries no retired surface state");
  test.assert(apiKeys.includes("canPreviewAdjustments") && apiKeys.includes("canDevelop"),
    "Preview and Develop ask the paper for their availability through the public API");

  // Running the row folds the stack away and brings it back (a fresh desk: the layout
  // is the darkroom's own, so nothing the earlier cases did can stand in for it). A second
  // desk takes the page's global scope over from the first, so it runs after the first is done.
  {
    const fresh = await createQuickDraftMenuDesk();
    await fresh.front("lightroom");
    fresh.seedDraft("");
    const visible = () => fresh.run(`AISystem6QuickDraft.panelVisible("inspector")`);
    const before = visible();
    const first = await fresh.dispatch("lightroom-toggle-inspector");
    const folded = visible();
    const second = await fresh.dispatch("lightroom-toggle-inspector");
    test.assert(first.ok && second.ok && folded === !before && visible() === before,
      "and running the row really folds the stack away and brings it back");
  }
}


// ---- Entering 文字亮室: the darkroom's store loads at the door --------------------
// enterLightroom branches (the paper is on the body, or it is already on a
// looking view), and only one branch reaches the darkroom's own readiness check.
// The desk-icon route used to open the darkroom with its store never loaded. Here
// the store's loader is held shut: neither branch may open anything until it answers.
{
  const { createQuickDraftMenuDesk } = await import("../helpers/quick-draft-menu-desk.mjs");
  const desk = await createQuickDraftMenuDesk();
  desk.seedDraft("要被冲洗的正文。");
  desk.run(`(() => { const real = window.AISystem6LazyLoader; window.AISystem6LazyLoader = { ...real, ensureDarkroomModule: async (...args) => { if (window.__gate) await window.__gate; return real.ensureDarkroomModule(...args); } }; })()`);
  const where = () => desk.run(`[document.querySelector(".window.is-active")?.dataset.window, AISystem6QuickDraft.displayMode()]`);
  const settle = () => desk.run(`(async () => { for (let i = 0; i < 80; i += 1) await Promise.resolve(); })()`);
  for (const startMode of ["body", "grain"]) {
    // From the body view the darkroom is closed; from a looking view it is open behind Quick Draft.
    desk.run(`AISystem6QuickDraft.setDisplayMode(${JSON.stringify(startMode)});`);
    if (startMode === "body") desk.run(`AISystem6WindowManager.closeWindow("lightroom");`);
    await settle();
    await desk.front("quickDraft");
    await settle();
    const start = where();
    desk.run(`window.__gate = new Promise((resolve) => { window.__release = resolve; }); window.__pending = AISystem6QuickDraft.openLightroom();`);
    await settle();
    const held = where();
    test.assert(JSON.stringify(held) === JSON.stringify(start),
      `entering the lightroom from the ${startMode} view waits for the darkroom store before changing anything (${JSON.stringify(start)} -> ${JSON.stringify(held)})`);
    desk.run(`window.__release(); window.__gate = null;`);
    await desk.run(`window.__pending`);
    const entered = where();
    test.assert(startMode === "body" ? entered[1] === "read" : entered[0] === "lightroom",
      `and once it answers the lightroom is entered (${JSON.stringify(entered)})`);
  }
}


test.finish();
