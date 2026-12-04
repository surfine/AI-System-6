// Ask forms enter SideAsk semantics: the current app becomes the SideAsk
// anchor, and Finder single-task mode permits only that app plus ClioTalk.

import "../helpers/desk-source.mjs"; // first: it and the harness import each other
import { createFeatureTest, read, readAppSurface } from "../helpers/feature-test-harness.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { bootClioStageDesk, installWriterDialogs } from "../helpers/clio-stage-desk.mjs";

const test = createFeatureTest("ask-sidecar");
const windowManager = read("app/core/window-manager.js");
const multiFinder = read("app/core/multi-finder.js");
const chatMessages = read("app/core/chat-messages.js");
const indexHtml = read("index.html");
const styles = read("styles/10-windows.css");
// The three source windows whose Ask code is classic JavaScript, read as source.
// ClioStage is a TypeScript window: its Ask is run on the booted desk at the end
// of this file and its prompt is read as sent.
const app = readAppSurface([
  "app/features/reader.js",
  "app/features/scrapbook.js",
  "app/features/docmap.js",
  "app/core/window-manager.js",
]);

[
  ["reader", "reader-ask-form", "arrangeReaderAssistantSplit"],
  ["scrapbook", "scrapbook-ask-form", "arrangeScrapbookAssistantSplit"],
  ["docMap", "docmap-ask-form", "arrangeDocMapAssistantSplit"],
].forEach(([name, formId, splitFn]) => {
  test.assertIncludes(app, `id="${formId}"`, `${name} exposes an Ask form`);
  test.assertIncludes(app, `await ${splitFn}()`, `${name} Ask opens ClioTalk as a sidecar`);
});
test.assertIncludes(indexHtml, 'id="clio-stage-ask-form"', "clioStage exposes an Ask form");

test.assertIncludes(windowManager, "async function arrangeWindowAssistantSplit", "Ask sidecars share one window split helper");
test.assertIncludes(app, "let sideAskAnchorAppId = \"teachText\"", "SideAsk defaults to TeachText as its normal anchor");
test.assertIncludes(app, "let sideAskAnchorOwnerAppId = \"teachText\"", "SideAsk separately tracks the app that owns a logical source surface");
test.assertIncludes(multiFinder, "return appId === \"clioTalk\" || appId === sideAskAnchorOwnerAppId", "SideAsk permits only ClioTalk and the current anchor owner app");
test.assertIncludes(windowManager, "setSideAskAnchorApp(sourceAnchorId, sourceAppId)", "Ask surfaces record both the grounding anchor and owning app");
test.assertIncludes(windowManager, "prepareFinderModeForApp(sourceAppId)", "Ask surfaces still run Finder single-task cleanup around the SideAsk pair");
test.assertIncludes(windowManager, "if (!canOpenPair) return false", "Cancelling Finder cleanup cancels SideAsk before any source action is committed");
test.assertIncludes(windowManager, 'if (!isMultiFinderMode() && typeof enterSideAskClioTalkSession === "function")', "Finder SideAsk owns an isolated temporary conversation without changing MultiFinder chat state");
test.assertIncludes(windowManager, "if (sideAskEnabled && !isSideAskPairApp(appId)) clearSideAskMode()", "leaving the pair clears SideAsk instead of keeping a stale anchor");
test.assertIncludes(windowManager, "function updateSideAskSourceChrome()", "SideAsk updates paired app chrome");
test.assertIncludes(windowManager, "function focusSideAskSource()", "SideAsk source link returns focus to the paired app");
{
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  const focused = JSON.parse(await vmw.run(`(function () {
    sideAskEnabled = true;
    runtimeEnvironment = "finder";
    const reader = window.AISystem6WindowManager.getWindow("reader");
    const teach = window.AISystem6WindowManager.getWindow("teachText");
    reader.classList.remove("is-hidden", "is-app-hidden");
    teach.classList.remove("is-hidden", "is-app-hidden");
    teach.classList.add("is-active");
    sideAskAnchorAppId = "reader";
    focusSideAskSource();
    return JSON.stringify({ reader: reader.classList.contains("is-active"), teach: teach.classList.contains("is-active") });
  })()`));
  test.assert(focused.reader === true && focused.teach === false,
    "SideAsk source focus resolves the current anchor window");
}

test.assertIncludes(windowManager, "function saveSideAskRestoreFrame(win", "SideAsk saves the paired windows' pre-split frames");
test.assertIncludes(windowManager, "function restoreSideAskFrames()", "leaving SideAsk restores only windows moved by the SideAsk pair");
test.assertIncludes(windowManager, "saveSideAskRestoreFrame(sourceWindow)", "Ask split saves the source window before moving it");
test.assertIncludes(windowManager, "saveSideAskRestoreFrame(refreshedAssistant)", "Ask split saves ClioTalk before moving it");
test.assertIncludes(windowManager, "restoreSideAskFrames();", "clearing SideAsk restores the temporary pair layout");
test.assertIncludes(windowManager, "reader: readerAskForm", "Reader Ask bar participates in SideAsk chrome");
test.assertIncludes(windowManager, "scrapbook: scrapbookAskForm", "Scrapbook Ask bar participates in SideAsk chrome");
test.assertIncludes(windowManager, "docMap: docMapAskForm", "DocMap Ask bar participates in SideAsk chrome");
test.assertIncludes(windowManager, "clioStage: clioStageAskForm", "ClioStage Ask bar participates in SideAsk chrome");
test.assertIncludes(windowManager, 'timeMachine: document.querySelector("#time-machine-ask-form")', "Time Machine Ask bar participates in SideAsk chrome");
test.assertIncludes(chatMessages, 'anchor === "timeMachine"', "a Time Machine SideAsk session is grounded on the loaded page");
test.assertIncludes(windowManager, "form.hidden = !isMultiFinderMode() && sideAskEnabled && sideAskAnchorAppId === appId", "active SideAsk source hides its duplicate Ask bar");
test.assertIncludes(windowManager, 'windowManagerOpenWindow("assistant", { skipFinderMode: true, skipPlacement: true, skipFocus: true })', "Ask sidecars bypass Finder single-task hiding");
test.assertNotIncludes(windowManager, "writerMode || !isMultiFinderMode()", "Finder mode still receives the document + ClioTalk split");
test.assertIncludes(windowManager, "const sourceWidth = Math.round((totalWidth - gap) * 0.6)", "document side keeps the left 6/10 of the split");
test.assertIncludes(windowManager, "const assistantWidth = Math.max(340, totalWidth - gap - sourceWidth)", "ClioTalk keeps the right side of the split");
// SideAsk is a capability of every writing-route window now, so it lives in the
// Commands list rather than as one window's extra button - which also keeps all
// five route windows to the same three controls plus one forward action.
test.assertMatches(windowManager, /async function toggleSideAsk\(\)[\s\S]*arrangeWindowAssistantSplit\(source\)/, "SideAsk pairs with the surface it was asked from, not always the manuscript");
test.assertIncludes(windowManager, 'currentWritingRouteStop()) || "teachText"', "the source is the stop the writer is standing on");
test.assert(
  (indexHtml.match(/data-action="toggle-sideask"/g) || []).length >= 6,
  "every writing-route window offers SideAsk, plus ClioTalk's own End SideAsk control",
);
test.assertNotIncludes(indexHtml, 'id="teachtext-sideask"', "the manuscript has no standalone SideAsk button; the route windows stay uniform");
test.assertIncludes(indexHtml, 'id="sideask-mode-strip"', "ClioTalk shows an explicit SideAsk mode strip");
test.assertIncludes(indexHtml, 'data-action="focus-sideask-source"', "The SideAsk strip links back to its paired source");
test.assertIncludes(indexHtml, 'data-i18n="sideask_end"', "The SideAsk strip exposes an explicit exit");
test.assertNotIncludes(indexHtml, "ask-bar-scope", "SideAsk source apps keep one compact input row without a duplicate scope strip");
test.assertNotIncludes(indexHtml, "ask-scope-object", "SideAsk object names do not consume a second row above the input");
test.assertNotIncludes(indexHtml, "ask-scope-range", "SideAsk range labels do not consume a second row above the input");
test.assertMatches(styles, /\.assistant-window\.is-sideask \.clio-chat-file-link \{[\s\S]*display: none;/, "Temporary SideAsk does not advertise the normal Chat-file lifecycle");
test.assertMatches(styles, /\.sideask-source-link:focus-visible \{[\s\S]*outline:/, "The paired-source link preserves a visible keyboard focus state");
test.assertIncludes(chatMessages, "function formatSideAskAnchorContext()", "SideAsk has a default context loader for the paired app");
test.assertIncludes(chatMessages, "function sideAskAnswerStyleInstruction()", "SideAsk has a low-pressure answer style");
test.assertIncludes(chatMessages, "function ragGroundingInstruction", "SideAsk has an explicit RAG grounding contract");
test.assertIncludes(chatMessages, "是主要依据，不是回答边界", "RAG context grounds the answer without imprisoning it");
test.assertIncludes(chatMessages, "材料明说了什么、你从材料推断了什么、哪些需要回到来源或外部事实核对", "RAG answers distinguish source text, inference, and checks");
test.assertIncludes(chatMessages, "不要写审稿报告", "SideAsk explicitly avoids report-like replies");
test.assertIncludes(chatMessages, "不要用“结论：”“依据：”开头", "SideAsk avoids suffocating conclusion/evidence labels by default");
test.assertIncludes(chatMessages, "isSideAskChat ? \"sideask\" : \"chat\"", "normal SideAsk composer messages use a short-answer task kind");
test.assertIncludes(chatMessages, "if (/sideask|reader|scrapbook|clio-stage/.test(kind)) return 520", "SideAsk source questions have a short output budget");
test.assertIncludes(chatMessages, "if (!sideAskEnabled || isMultiFinderMode()) return \"\"", "SideAsk context is limited to Finder SideAsk, not MultiFinder");
test.assertIncludes(chatMessages, "teachTextBodyInput?.value", "default TeachText SideAsk loads the TeachText body into ClioTalk context");
test.assertIncludes(chatMessages, "currentReaderPage.text", "Reader SideAsk follow-ups can reuse the current Reader source");
test.assertIncludes(chatMessages, "formatScrapsForTransfer(sourceScraps)", "Scrapbook SideAsk follow-ups can reuse selected or project scraps");
test.assertIncludes(chatMessages, "formatDocMapMarkdown(currentDocMap)", "DocMap SideAsk follow-ups can reuse the active map");
test.assertIncludes(chatMessages, "stageDeck.source.markdown", "ClioStage SideAsk follow-ups can reuse the active deck");
test.assertIncludes(chatMessages, "const sideAskContext = skipContext ? \"\" : formatSideAskAnchorContext()", "normal ClioTalk prompts include SideAsk context unless a task supplies its own context");
test.assertIncludes(app, "sideAskAnswerStyleInstruction()", "source Ask buttons share the low-pressure SideAsk style");
test.assertIncludes(app, "ragGroundingInstruction", "source Ask buttons share the RAG grounding contract");
test.assertIncludes(app, "taskKind: \"docmap-question\"", "DocMap questions use the short SideAsk budget instead of the DocMap generation budget");
test.assertMatches(app, /await arrangeReaderAssistantSplit\(\)[\s\S]*if \(!paired\) return;[\s\S]*readerQuestionInput\.value = ""/, "Reader keeps the question intact when SideAsk pairing is cancelled");
test.assertMatches(app, /await arrangeScrapbookAssistantSplit\(\)[\s\S]*if \(!paired\) return;[\s\S]*scrapbookQuestionInput\.value = ""/, "Scrapbook keeps the question intact when SideAsk pairing is cancelled");
test.assertMatches(app, /await arrangeDocMapAssistantSplit\(\);[\s\S]*if \(!paired\) return;[\s\S]*docMapQuestionInput\.value = ""/, "DocMap keeps the question intact when SideAsk pairing is cancelled");
// Banned wording is a product rule, scanned over every source Ask: the three classic windows and
// ClioStage's TypeScript window, whole, exactly as before (the sent prompt is also read below).
const appWithStage = `${app}\n${read("apps/desktop/app/windows/windows/clio-stage/window.ts")}`;
test.assertNotIncludes(appWithStage, "先给结论", "source Ask prompts no longer force conclusion-first report language");
test.assertNotIncludes(appWithStage, "只根据下面", "source Ask prompts no longer make RAG a source-only prison");
test.assertNotIncludes(appWithStage, "Answer only from", "English source Ask prompts no longer make RAG a source-only prison");
for (const prompt of ["clio-stage-source-question.md", "clio-stage-source-question.zh-CN.md"]) {
  const body = read(`app/content/ai-prompts/other-apps/${prompt}`);
  for (const banned of ["先给结论", "只根据下面", "Answer only from"]) test.assertNotIncludes(body, banned, `the ClioStage Ask prompt file ${prompt} does not say "${banned}"`);
}

// --- ClioStage's Ask, on the booted desk ------------------------------------------------
// The one stand-in: a connected built-in local model whose route refuses at once, so
// the prompt and options the window sends are read from the question ClioTalk records.
{
  const desk = await bootClioStageDesk();
  const { w: dw, doc: ddoc, vm: dvm } = desk;
  await desk.openDeck();
  desk.refreshMenus();
  dw.AISystem6BuiltInLocal = { active: true, canServe: () => true, chat: async () => { throw new Error("no model in this contract"); } };
  const sentRecords = () => JSON.parse(dvm.run(`JSON.stringify(conversation.filter((m) => m.role === "user").map((m) => ({ text: m.content, options: { ...m.requestOptions, taskKind: m.taskKind } })))`));
  const form = ddoc.querySelector("#clio-stage-ask-form");
  const question = ddoc.querySelector("#clio-stage-question");
  const assistantHidden = () => ddoc.querySelector('[data-window="assistant"]').classList.contains("is-hidden");
  const ask = async (text) => {
    question.value = text;
    form.dispatchEvent(new dw.Event("submit", { cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 150));
  };
  const trNow = (key, ...args) => dvm.run(`tr(${JSON.stringify(key)}${args.map((arg) => `, ${JSON.stringify(arg)}`).join("")})`);
  test.assert(assistantHidden(), "(setup) ClioTalk starts closed");
  await ask("What is slide two about?");
  test.assert(!assistantHidden(), "ClioStage Ask opens ClioTalk as a sidecar");
  const sent = sentRecords();
  test.assert(sent.length === 1, "and sends exactly one question");
  test.assert(sent[0].options.taskKind === "clio-stage" && sent[0].options.skipContext === true, "as a ClioStage source question that brings its own context");
  test.assert(sent[0].options.displayText === `${trNow("clio_stage_label")}: What is slide two about?`, "shown in the chat as the writer's own question");
  test.assert(question.value === "", "the question box is emptied once the question is away");
  const prompt = sent[0].text;
  test.assertIncludes(prompt, dvm.run("sideAskAnswerStyleInstruction()"), "the prompt carries the shared low-pressure SideAsk answer style");
  test.assertIncludes(prompt, dvm.run('ragGroundingInstruction("The slide deck")'), "and the shared RAG grounding contract, naming the deck");
  test.assertIncludes(prompt, "Question:\nWhat is slide two about?", "the question");
  test.assertIncludes(prompt, "Current slide: 1 / 2", "which slide the writer is on");
  test.assertIncludes(prompt, "Current slide content:\n# One", "that slide, without its directive comments");
  test.assertIncludes(prompt, "# One\n\n---\n\n## Two", "and the whole deck follows");
  for (const banned of ["先给结论", "只根据下面", "Answer only from"]) test.assertNotIncludes(prompt, banned, `the English prompt as sent never says "${banned}"`);
  await dvm.run("switchLanguage()");
  await ask("第二页讲什么？");
  const zhPrompt = sentRecords()[1].text;
  test.assertIncludes(zhPrompt, dvm.run('ragGroundingInstruction("幻灯片")'), "the Chinese prompt carries the RAG contract in Chinese");
  test.assertIncludes(zhPrompt, "用户问题:\n第二页讲什么？", "and the question under its Chinese label");
  for (const banned of ["先给结论", "只根据下面", "Answer only from"]) test.assertNotIncludes(zhPrompt, banned, `the Chinese prompt as sent never says "${banned}"`);
  await dvm.run("switchLanguage()");

  // Finder mode: asking from ClioStage asks to save an unsaved TeachText first; Cancel
  // cancels the whole SideAsk and the writer's question is still in the box.
  const writer = installWriterDialogs(dvm, { answer: "cancel" });
  dvm.run('runtimeEnvironment = "finder"');
  dvm.run('window.AISystem6WindowManager.openWindow("teachText")');
  dvm.run('setTeachTextStatus("modified")');
  dvm.run('window.AISystem6WindowManager.openWindow("clioStage")');
  ddoc.querySelector('[data-window="teachText"]').classList.remove("is-hidden");
  ddoc.querySelector('[data-window="assistant"]').classList.add("is-hidden");
  const wasAsked = () => sentRecords().some((record) => record.text.includes("keep this question"));
  await ask("keep this question");
  test.assert(writer.asked.length === 2, "(setup) the unsaved TeachText asks to be saved first");
  test.assert(question.value === "keep this question", "ClioStage keeps the question intact when SideAsk pairing is cancelled");
  test.assert(!wasAsked() && assistantHidden(), "and nothing was sent and ClioTalk did not open");
  writer.say("answer", "no");
  ddoc.querySelector('[data-window="teachText"]').classList.remove("is-hidden");
  dvm.run('setTeachTextStatus("modified")');
  await ask("keep this question");
  test.assert(wasAsked() && question.value === "" && !assistantHidden(), "when the writer lets TeachText go, the same question goes through and the box is emptied");
}

test.finish();
