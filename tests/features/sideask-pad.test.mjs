// The SideAsk pad is the Apple menu's door onto SideAsk: one question about
// whatever window is in front, answered here and saved nowhere.
//
// It used to call the model directly. That made it the one surface on the desk
// where a run could not be stopped, where no reading tool was available, where
// the assistant's activity state was never reported, and where the shared
// prompt stack — including the rule that project text is data and not
// instructions — was skipped. This contract holds it to the same runtime as
// every other model call, without letting it grow into a second ClioTalk.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("sideask-pad");

const coordinator = read("app/core/writing-agent-coordinator.js");
const translationsEn = read("app/data/translations-en.js");
const translationsZh = read("app/data/translations-zh.js");

// Both of the pad's model calls go through the writing agent (asserted on the booted pad below).
test.assertIncludes(coordinator, "^(chat|sideask|reader|scrapbook|docmap-question)$", "sideask is one of the task kinds allowed to use the writing tools");

// The interviewer reads the sheet in front of it and nothing else: a run that
// wandered off to search sources would be answering its own question instead of
// asking the writer one.
test.assertIncludes(coordinator, "input.options?.disableAgentTools !== true", "the coordinator honours a task that declines the tools");

for (const key of ["ask", "stop", "sideask_pad_asking", "sideask_pad_failed"]) {
  test.assertIncludes(translationsEn, `${key}:`, `English carries the pad's ${key} copy`);
  test.assertIncludes(translationsZh, `${key}:`, `Chinese carries the pad's ${key} copy`);
}

// ---- The row of verbs holds one line ---------------------------------------
//
// Paired with the Question Sheet the pad shows a fourth button, and four
// buttons did not fit 340px. The shared row wraps before it shrinks, so Ask --
// the default, the whole point of the pad -- dropped to a line of its own
// below the others: the pad's most useful state was its broken one. Measured
// before: row 47px tall, Ask on line 2. After: 20px, Ask on line 1.
const windowStyles = read("styles/10-windows.css");

test.assertIncludes(windowStyles, ".button-row.is-one-line {", "the one-line row is a named variant of the shared row");
test.assertMatches(
  windowStyles,
  /\.button-row\.is-one-line \{[^}]*flex-wrap: nowrap;/,
  "the variant is defined by refusing to wrap"
);
test.assertMatches(
  windowStyles,
  /\.button-row\.is-one-line > \.btn \{[^}]*text-overflow: ellipsis;/,
  "a label too long for the row loses its tail rather than the row losing its line"
);
// min-width is the shared .btn floor and must stay: releasing it let every
// button shrink proportionally, truncating the default button this row exists
// to keep whole.
test.assertNotMatches(
  windowStyles,
  /\.button-row\.is-one-line > \.btn \{[^}]*min-width: 0;/,
  "the shared button floor stays, so the short essential verbs keep their whole labels"
);

// ---- The booted pad ------------------------------------------------------------
//
// The real desk, the real lazy loader and islands bundle, the pad opened by its own command and driven
// through the runtime's command dispatch (what the buttons and shortcuts reach). The model is the one
// thing replaced: runWritingTask, the writing agent's entry, is a recorder the test settles by hand.

const boot = createAppBootVm();
await boot.settleBoot();
await boot.run("windowRegistry.sideAskPad.lazy.ensure()");
await boot.settleBoot();
const page = (code) => boot.run(code);
const q = (selector) => page(`document.querySelector(${JSON.stringify(selector)})`);
const text = (selector) => String(page(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ""`));
const t = (key, ...args) => String(page(`tr(${JSON.stringify(key)}${args.map((a) => "," + JSON.stringify(a)).join("")})`));
const dispatch = (id) => page(`AISystem6Runtime.dispatchCommand(${JSON.stringify(id)})`);
const fire = async (id) => { dispatch(id); await boot.settleBoot(); };

page(`
  window.__runs = [];
  window.__fetches = 0;
  window.__persists = 0;
  fetchModelPayload = () => { window.__fetches += 1; return Promise.reject(new Error("the pad must not call the model directly")); };
  var realPersist = persistClioTalkConversationMutation;
  persistClioTalkConversationMutation = (...args) => { window.__persists += 1; return realPersist(...args); };
  // A run the test settles: resolve it with a reply, or abort it through the signal the pad handed over.
  runWritingTask = (options) => new Promise((resolve, reject) => {
    const run = { options, resolve, reject };
    window.__runs.push(run);
    options.signal.addEventListener("abort", () => reject(Object.assign(new Error("stopped"), { name: "AbortError" })));
  });
`);
const runs = () => page("window.__runs");
const settle = async (reply) => { runs().at(-1).resolve(reply); await boot.settleBoot(); };
const failRun = async () => { runs().at(-1).reject(new Error("model down")); await boot.settleBoot(); };

// The pad pairs with the Question Sheet in front, and the sheet's text is its excerpt.
await fire("open-sideask-pad");
const SHEET = "S".repeat(4000) + "TAIL-BEYOND-4000" + "T".repeat(2200);
page(`(() => {
  document.querySelectorAll(".window.is-active").forEach((w) => w.classList.remove("is-active"));
  const sheet = document.querySelector('[data-window="questionSheet"]');
  sheet.classList.remove("is-hidden");
  sheet.classList.add("is-active");
  document.querySelector("#question-sheet-body").value = ${JSON.stringify(SHEET)};
})()`);
const typeQuestion = (value) => page(`(() => {
  const field = document.querySelector("#sideask-pad-question");
  field.value = ${JSON.stringify(value)};
  field.dispatchEvent(new Event("input"));
})()`);

// The row of verbs: the one-line variant, [verbs] gap [Ask].
test.assert(
  JSON.stringify(page(`[...document.querySelector("#sideask-pad-clear").parentElement.children].map((el) => el.id || el.className)`))
    === JSON.stringify(["sideask-pad-clear", "sideask-pad-interview", "spacer", "sideask-pad-ask"]),
  "the pad's verbs are Clear and Interview, a spacer, then Ask",
);
test.assert(q("#sideask-pad-clear").parentElement.classList.contains("is-one-line"), "the pad's row is the one-line variant, because its fourth button is what broke it");
test.assert(q("#sideask-pad-ask").classList.contains("default") && q("#sideask-pad-ask").previousElementSibling.classList.contains("spacer"), "a spacer separates the verbs from the default button");

// An ask goes through the writing agent as a SideAsk task, with its own small brief and a capped excerpt.
typeQuestion("what is missing here?");
await fire("sideask-pad-ask");
test.assert(runs().length === 1, "asking starts exactly one run");
test.assert(page("window.__fetches") === 0, "the pad does not call the model behind the agent's back");
{
  const { options } = runs()[0];
  test.assert(options.taskKind === "sideask" && options.payload.ai_system6_task_kind === "sideask", "the run is a SideAsk task, which is what turns the reading tools on");
  test.assert(options.userInput === "what is missing here?", "the run is told the writer's question");
  test.assert(options.disableAgentTools === undefined, "the answer run keeps the reading tools");
  const messages = options.payload.messages;
  test.assert(messages.length === 3 && messages[0].role === "system" && messages[2].content === "what is missing here?", "the payload is the pad's own brief: one system line, the paired excerpt, the question");
  test.assert(messages[1].content === `${t("question_sheet")}:\n\n${SHEET.slice(0, 4000)}`, "a long manuscript is cut to its first 4000 characters, not sent whole");
  test.assert(options.payload.max_tokens === 512 && options.payload.temperature === 0.4, "the answer keeps its short, cool settings");
}

// A run you cannot stop was the defect: Ask becomes Stop in place, and the same command aborts.
test.assert(text("#sideask-pad-ask") === t("stop") && q("#sideask-pad-ask").dataset.i18n === "stop", "while a run is going the one button reads Stop");
test.assert(text("#sideask-pad-status") === t("sideask_pad_asking"), "and the status cell says it is asking");
test.assert(runs()[0].options.signal.aborted === false, "the run watches a live signal");
await fire("sideask-pad-ask");
test.assert(runs()[0].options.signal.aborted === true, "pressing the button while busy aborts the very signal the run watches");
test.assert(text("#sideask-pad-ask") === t("ask") && q("#sideask-pad-ask").dataset.i18n === "ask", "a stopped run puts the button back to Ask");
test.assert(text("#sideask-pad-status") === t("ready") && q("#sideask-pad-answer").hidden === true, "and returns to ready, not to a failure message, with no answer shown");

// The reading status while a run is reading; the answer, its basis strip, and its temporary label.
typeQuestion("second question");
await fire("sideask-pad-ask");
runs().at(-1).options.onToolActivity([{ name: "searchProjectSources" }, { name: "searchProjectSources" }, { name: "noSuchTool" }]);
test.assert(
  text("#sideask-pad-status") === t("clio_tool_activity_line", [t("clio_tool_search_sources")]),
  "while a run is reading, the status cell names the object being read, once, ignoring unknown tools",
);
await settle("  The reply.  ");
// The basis strip is drawn inside the reply cell, after the text.
test.assert(text("#sideask-pad-reply").startsWith("The reply.") && !text("#sideask-pad-reply").startsWith("The reply. ") && q("#sideask-pad-answer").hidden === false, "the trimmed reply is shown");
test.assert(text(".sideask-pad-temporary") === t("sideask_pad_temporary"), "and labelled as saved nowhere");
test.assert(!!q("#sideask-pad-answer .message-grounding-strip"), "the reply carries ClioTalk's own basis strip");
test.assert(text("#sideask-pad-status") === t("ready"), "and the status cell goes quiet again");
await fire("sideask-pad-clear");
test.assert(q("#sideask-pad-answer").hidden === true && !q("#sideask-pad-answer .message-grounding-strip"), "clearing removes the answer and the basis that belonged to it");

// A failing run is a failure, not a silent ready.
typeQuestion("third question");
await fire("sideask-pad-ask");
await failRun();
test.assert(text("#sideask-pad-status") === t("sideask_pad_failed"), "a failed run says it failed");
typeQuestion("fourth question");
await fire("sideask-pad-ask");
await settle("   ");
test.assert(text("#sideask-pad-status") === t("sideask_pad_failed") && q("#sideask-pad-answer").hidden === true, "an empty reply is a failure too");

// The interview: paired with the Question Sheet, asking one question with the reading tools off.
test.assert(q("#sideask-pad-interview").hidden === false, "paired with the Question Sheet the pad offers the interview");
await fire("sideask-pad-interview");
{
  const { options } = runs().at(-1);
  test.assert(options.taskKind === "sideask" && options.disableAgentTools === true, "the interview runs as a SideAsk task with the reading tools switched off");
  test.assert(options.userInput === SHEET.slice(0, 6000), "the interviewer reads the first 6000 characters of the sheet and nothing else");
  test.assert(options.payload.messages.at(-1).content === `${t("question_sheet")}:\n\n${SHEET.slice(0, 6000)}`, "the sheet is the only thing in its brief");
  test.assert(text("#sideask-pad-ask") === t("stop"), "the interview run is stoppable with the same button");
  await fire("sideask-pad-ask");
  test.assert(options.signal.aborted === true, "pressing Stop aborts the interview's signal");
  test.assert(text("#sideask-pad-status") === t("ready"), "a stopped interview returns to ready, not to a failure message");
}
await fire("sideask-pad-interview");
await failRun();
test.assert(text("#sideask-pad-status") === t("sideask_pad_failed"), "a failed interview says it failed");
await fire("sideask-pad-interview");
await settle("What did the customer actually say?");
test.assert(text("#sideask-pad-reply") === "What did the customer actually say?" && text("#sideask-pad-status") === t("ready"), "the interviewer's question lands in the pad");

// The pad stays a pad: an exchange is carried to ClioTalk only by the explicit hand-over, and never written itself.
typeQuestion("carry me");
await fire("sideask-pad-ask");
await settle("carried reply");
await fire("sideask-pad-promote");
test.assert(page(`document.querySelector("#prompt").value`) === "carry me\n\n---\n\ncarried reply", "the hand-over puts the question and its reply in ClioTalk's prompt, for the writer to send");
test.assert(page("window.__persists") === 0, "the pad never writes itself into a conversation file");

test.finish();
