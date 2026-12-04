// Rebuild Flow — executable contract for the desk's 「还原写作对象」 window.
//
// The window builds the same rebuild pack a guest hands in over MCP and runs
// the same validator. What it promises on its own:
//
//   1. sections follow the article: one per `##` heading; without headings,
//      paragraphs, each section naming words that start it and no earlier
//      paragraph (owner decision 2026-09-26: the article sets the count);
//   2. the model only drafts around the text, and what it drafts that cannot
//      stand (an official claim with no URL, an unknown label) is dropped and
//      counted, never repaired into a claim it did not make;
//   3. an own pack never changes the writer's words and passes the validator
//      as a round; someone else's article only ever becomes a new disk;
//   4. nothing is handed in without a model (owner decision D2), and the
//      check lines say why in plain words;
//   5. the window is built by its module, not shipped in index.html, and owns
//      its buttons' availability.
//
// The window is TypeScript now (apps/desktop/app/windows/windows/rebuild-flow/
// window.ts), installed when Writing Flow loads. It is run, not read: the desk
// boots in the VM, Writing Flow's own lazy loader brings in the Preact runtime
// and the TypeScript bundle, and the contract drives the names the desk calls
// it by. Every fixture is synthetic.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("rebuild-flow");

const { createAppBoot } = await import("../helpers/app-boot.mjs");
const app = await createAppBoot();
await app.settleBoot();
app.run(`
  projects.length = 0;
  projects.push({ id: "p1", name: "灯塔", outline: "", questionSheet: "", drafts: [], scraps: [], references: [], files: [], flowState: {} });
  activeProjectId = "p1"; isProjectMounted = true;
  saveDeskState = async () => true;
`);
await app.run("AISystem6LazyLoader.ensureWritingFlowModule()");
await app.run("AISystem6LazyLoader.ensureRebuildPackModule()");
const R = app.run("window.AISystem6RebuildPack");
const run = (source) => app.run(source);
const asJson = (value) => JSON.stringify(value);

// The window's own modules installed with Writing Flow, and it built itself.
test.assert(
  run(
    "typeof renderRebuildFlow === 'function' && typeof rebuildFlowState === 'function' && window.AISystem6RebuildFlowLoaded === true",
  ),
  "Writing Flow's loader installs the Rebuild Flow window",
);
test.assert(
  run("!!document.querySelector('[data-window=\"rebuildFlow\"]') && typeof window.AISystem6RebuildFlow?.canMerge === 'function'"),
  "and the window manager builds the window itself",
);

// --- 1. sections follow the article ------------------------------------------

const headed = "# 灯塔\n\n开头。\n\n## 第一夜\n\n甲。\n\n## 第二夜\n\n乙。\n\n## 第三夜\n\n丙。";
const byHeading = run(`splitRebuildFlowByRules(${asJson(headed)})`);
test.assert(
  byHeading.length === 3 && byHeading.every((section, index) => section.covers[0] === ["第一夜", "第二夜", "第三夜"][index]),
  "one section per ## heading",
);
const stamped = run(`splitRebuildFlowByRules(${asJson("# 灯塔\n\n## 一 {#a1b2c3}\n\n甲。\n\n## 二\n\n乙。")})`);
test.assert(stamped[0].covers[0] === "一", "a stamped heading id is not part of the section name");

const plain =
  "# 无题\n\n我们到海边的那座灯塔去的时候是春天。\n\n我们到海边的那座灯塔去的时候下了雨。\n\n雾很大。\n\n风停了。";
const byParagraph = run(`splitRebuildFlowByRules(${asJson(plain)})`);
test.assert(
  byParagraph.length === 4 && byParagraph[0].startQuote === "",
  "without headings each paragraph is a section up to eight",
);
test.assert(
  byParagraph[1].startQuote.length > 14 && "我们到海边的那座灯塔去的时候下了雨。".startsWith(byParagraph[1].startQuote),
  "a start quote grows until no earlier paragraph starts the same way",
);
const long = `# 长\n\n${Array.from({ length: 20 }, (_, index) => `第 ${index + 1} 段的内容。`).join("\n\n")}`;
const grouped = run(`splitRebuildFlowByRules(${asJson(long)})`);
test.assert(
  grouped.length === 5 &&
    R.validateRebuildPack(
      {
        packVersion: 1,
        mode: "study",
        target: { kind: "new-project", name: "长" },
        roundDate: "2026-09-26",
        manuscript: { markdown: long },
        sections: grouped.map((section, index) => ({ ...section, title: `节${index}` })),
      },
      {},
    ).ok,
  "a long article without headings is grouped, and the grouping splits it cleanly",
);
test.assert(
  run(`splitRebuildFlowByRules(${asJson("# 一段\n\n只有一段。")}).length`) === 0,
  "an article of one paragraph cannot be split",
);

// --- 2. the model's draft: dropped, never repaired -----------------------------

const draft = `## 问题单这一轮
- 灯塔为什么转十四圈？
- 守塔人是谁？

## 大纲前言
论：灯塔的光是数得出来的。
做法：照原文。
不写：私人对话。

## 分节说明
### 1. 第一夜
HKRR: K
说明：开头和第一夜。
### 2. 第二夜
HKRR: R
说明：雾。
### 3. 第三夜
说明：灯泡。

## 事实账
- 光转十四圈 ｜ 管理处公告 ｜ 官方 ｜ https://example.org/notice
- 管理处换了灯泡 ｜ 管理处 ｜ 官方
- 守塔人姓林 ｜ 作者回忆 ｜ 推测
- 雾有一百米 ｜ 气象站 ｜ 大概

## 谱系
- 2026-03 ｜ 公告 ｜ 管理处`;
const parsed = run(`parseRebuildFlowDraft(${asJson(draft)}, ${asJson(byHeading)}, window.AISystem6RebuildPack)`);
test.assert(
  parsed.bullets.length === 2 && parsed.preface.thesis === "灯塔的光是数得出来的。" && parsed.complete,
  "the questions and the preface are read from their headings",
);
test.assert(
  parsed.notes[1].hkrr === "R" && parsed.notes[1].note === "雾。" && parsed.notes[2].note === "灯泡。",
  "each section's note is read in order",
);
test.assert(
  parsed.factLedger.length === 2 && parsed.dropped === 2,
  "an official claim without a URL and an unknown label are dropped and counted",
);
test.assert(
  parsed.factLedger.some((row) => row.confidence === "推测") &&
    !parsed.factLedger.some((row) => /灯泡|一百米/.test(row.claim)),
  "a dropped claim is never relabelled into the ledger",
);
test.assert(parsed.timeline.length === 1 && parsed.timeline[0].event === "公告", "the timeline is read");

// --- 3. the pack --------------------------------------------------------------

run(
  `Object.assign(rebuildFlowState(), ${asJson({ text: headed, label: "TeachText", mode: "own", target: "round", sections: byHeading })})`,
);
run(`rebuildFlowState().drafted = ${asJson(parsed)}`);
const snapshot = { project: { id: "p1", name: "灯塔" }, scraps: [], references: [], files: [], baseManuscript: "", sourceRevision: "rev-1" };
const ownPack = run(`buildRebuildFlowPack(${asJson(snapshot)})`);
const ownVerdict = R.validateRebuildPack(ownPack, snapshot);
test.assert(ownVerdict.ok, `an own round from the window passes the validator (${JSON.stringify(ownVerdict.errors)})`);
test.assert(
  ownPack.manuscript.markdown === headed &&
    ownPack.manuscript.base.text === headed &&
    ownPack.manuscript.changes.length === 0,
  "an own pack carries the article unchanged as both text and base",
);
test.assert(
  ownPack.target.kind === "round" && ownPack.target.projectId === "p1" && ownPack.target.sourceRevision === "rev-1",
  "a round names the project and the revision it was checked against",
);
test.assert(
  ownPack.sections[0].note === "开头和第一夜。" && ownPack.sections[0].covers[0] === "第一夜",
  "sections carry the model's notes and the rules' split",
);

run(
  `Object.assign(rebuildFlowState(), ${asJson({ text: plain.replace(/^# 无题\n\n/, ""), mode: "study", target: "round", diskName: "学：灯塔" })})`,
);
run("rebuildFlowState().sections = splitRebuildFlowByRules(rebuildFlowManuscript(rebuildFlowState().text))");
run(
  `rebuildFlowState().drafted = ${asJson({ bullets: ["问"], preface: {}, notes: [], factLedger: [], timeline: [], complete: true })}`,
);
run("rebuildFlowState().target = 'new-project'");
const studyPack = run(`buildRebuildFlowPack(${asJson(snapshot)})`);
test.assert(
  studyPack.mode === "study" &&
    studyPack.target.kind === "new-project" &&
    studyPack.target.name === "学：灯塔" &&
    !studyPack.manuscript.base,
  "someone else's article becomes a new disk under the name the writer gave it",
);
test.assert(
  /^# /.test(studyPack.manuscript.markdown) && studyPack.manuscript.markdown.endsWith("风停了。"),
  "an article without a title line is given one; its body is untouched",
);
test.assert(
  R.validateRebuildPack(studyPack, { project: null }).ok,
  `a study pack from the window passes the validator (${JSON.stringify(R.validateRebuildPack(studyPack, { project: null }).errors)})`,
);

// --- 4. no model, no hand-in ---------------------------------------------------

run(
  `Object.assign(rebuildFlowState(), ${asJson({ mode: "own", target: "round", drafted: null, phase: "ready", verdict: { ok: true, errors: [], warnings: [] }, editing: -1 })})`,
);
run("modelReadyForRequests = () => false");
const noModel = run("rebuildFlowCheckLines()");
test.assert(
  noModel.some(([kind, text]) => kind === "bad" && text === run('tr("rebuild_check_no_model")')) &&
    !run("rebuildFlowCanHandIn()"),
  "without a model the check says so and nothing can be handed in",
);
run("modelReadyForRequests = () => true");
run(`rebuildFlowState().drafted = ${asJson(parsed)}`);
const ready = run("rebuildFlowCheckLines()");
test.assert(
  !ready.some(([kind]) => kind === "bad") && run("rebuildFlowCanHandIn()"),
  "a drafted, valid round can be handed in",
);
test.assert(
  ready.some(([kind, text]) => kind === "warn" && text === run('tr("rebuild_check_dropped", 2)')),
  "dropped claims are reported as a warning, not an error",
);
run(
  `rebuildFlowState().verdict = ${asJson({ ok: false, errors: [{ code: "E2", path: "sections[1]", message: "x" }], warnings: [] })}`,
);
const broken = run("rebuildFlowCheckLines()");
test.assert(
  broken.some(([kind, text]) => kind === "bad" && text === run('tr("rebuild_check_start_missing", 2)')) &&
    !run("rebuildFlowCanHandIn()"),
  "a section whose start is not found is named by its number and blocks the hand-in",
);

// --- 5. wiring -----------------------------------------------------------------

const index = read("apps/desktop/index.html");
const writingFlow = read("apps/desktop/app/features/writing-flow.js");
const islandsIndex = read("apps/desktop/app/windows/index.ts");
const config = read("apps/desktop/app/core/config.js");
test.assertNotIncludes(index, 'data-window="rebuildFlow"', "the window is not shipped in index.html");
// Window construction is already asserted above via the booted Writing Flow.
test.assertIncludes(
  writingFlow,
  "window.AISystem6DeskIslands?.installWritingRouteWindows();",
  "Writing Flow installs its TypeScript windows first thing",
);
test.assertMatches(
  islandsIndex,
  /export function installWritingRouteWindows\(\)[\s\S]*?installRebuildFlowWindow\(\);/,
  "and the Rebuild Flow window installs with the writing route, not with the lazy bundle",
);
test.assertIncludes(
  config,
  '"app/windows/index.js",\n  "app/features/writing-flow.js",',
  "Writing Flow's lazy loader brings the TypeScript bundle in before the route",
);
test.assertNotIncludes(config, '"app/features/rebuild-flow.js"', "the classic module is gone from the loader");
test.assertNotIncludes(
  read("tooling/runtime-manifest.mjs"),
  '"app/features/rebuild-flow.js"',
  "and from the lazy runtime paths",
);
run("openRebuildFlow()");
test.assert(
  run('!!document.querySelector(\'[data-window="rebuildFlow"] [role="radiogroup"][aria-labelledby="rebuild-flow-mode-label"]\')'),
  "whose article it is is a labelled radio group",
);
test.assert(
  run('!!document.querySelector(\'[data-window="rebuildFlow"] .select-wrap #rebuild-flow-source-kind\')'),
  "the source is chosen with the System 6 select harness",
);
// setStatus is an import inside the Rebuild module; what the writer reads is
// the desk's status line, so the test records every text written there.
run(`(() => {
  const line = document.querySelector("#status");
  const text = Object.getOwnPropertyDescriptor(line, "textContent");
  Object.defineProperty(line, "textContent", {
    configurable: true,
    get: text.get,
    set(value) { window.__statusLog?.push(String(value)); text.set.call(this, value); },
  });
})()`);
{
  const statuses = run(`(() => {
    const out = [];
    window.__statusLog = out;
    Object.assign(rebuildFlowState(), { text: "short", phase: "idle", drafted: null, selected: -1, sections: [] });
    renderRebuildFlow();
    handInRebuildFlow();
    window.__statusLog = null;
    return out;
  })()`);
  test.assert(
    Array.isArray(statuses) && statuses.some((msg) => String(msg).includes(run('tr("balloon_disabled_rebuild_checks")'))),
    "Hand In refusal names the Checks gate instead of going silent",
  );
}
{
  // setStatus(rebuild_handing_in) runs synchronously before the pack await.
  run(`Object.assign(rebuildFlowState(), {
    mode: "own", target: "round", phase: "ready", editing: -1,
    drafted: { bullets: ["a"], preface: {}, notes: [{ note: "n" }], factLedger: [], timeline: [], complete: true },
    sections: [{ title: "一", start: "甲", chars: 10 }],
    text: ${asJson("# 灯塔\\n\\n开头。\\n\\n## 一\\n\\n甲。")},
    verdict: { ok: true, errors: [], warnings: [] },
  })`);
  const saw = run(`(() => {
    const out = [];
    window.__statusLog = out;
    const pending = handInRebuildFlow();
    pending?.catch?.(() => {});
    window.__statusLog = null;
    return out;
  })()`);
  test.assert(
    Array.isArray(saw) && saw.some((msg) => String(msg).includes(run('tr("rebuild_handing_in")'))),
    "Hand In shows in-progress feedback before the pack write",
  );
}
{
  const statuses = run(`(() => {
    const out = [];
    window.__statusLog = out;
    Object.assign(rebuildFlowState(), { phase: "split", selected: -1, sections: [] });
    mergeRebuildSection();
    window.__statusLog = null;
    return out;
  })()`);
  test.assert(
    Array.isArray(statuses) && statuses.some((msg) => String(msg).includes(run('tr("balloon_disabled_rebuild_merge")'))),
    "Merge refusal names selection/running instead of going silent",
  );
}
{
  // The in-list edit fields are typing surfaces (template §4): while an input
  // method composes in one, a re-render must not rebuild it and Enter must
  // not commit; the held repaint runs once, when the field loses focus.
  run(`Object.assign(rebuildFlowState(), {
    mode: "paste", target: "new-project", sourceKind: "paste", phase: "ready", editing: -1,
    sections: [{ title: "一", start: "甲", chars: 4 }, { title: "二", start: "乙", chars: 4 }],
    text: "甲的段落。\\n\\n乙的段落。",
    verdict: { ok: true, errors: [], warnings: [] },
  })`);
  run("renderRebuildFlow()");
  const ime = run(`(() => {
    const list = document.querySelector("#rebuild-flow-sections");
    const row = list.querySelector("[data-rebuild-row]");
    list.dispatchEvent({ type: "dblclick", target: row });
    const field = () => list.querySelector(".rebuild-edit-title");
    const started = { editing: rebuildFlowState().editing, value: field()?.value || "", focused: document.activeElement === field() };
    const original = field();
    window.__imeField = original;
    document.dispatchEvent({ type: "compositionstart" });
    renderRebuildFlow();
    const held = field() === original && document.activeElement === original && field().value === started.value;
    list.dispatchEvent({ type: "keydown", key: "Enter", isComposing: true, preventDefault() {}, target: original });
    const keptWhileComposing = rebuildFlowState().editing === 0 && !!field();
    document.dispatchEvent({ type: "compositionend" });
    original.dispatchEvent({ type: "focusout" });
    const released = { rebuilt: field() && field() !== window.__imeField, value: field()?.value || "" };
    list.dispatchEvent({ type: "keydown", key: "Enter", preventDefault() {}, target: field() });
    const committed = rebuildFlowState().editing === -1;
    delete window.__imeField;
    document.dispatchEvent({ type: "compositionend" });
    return { started, held, keptWhileComposing, released, committed };
  })()`);
  test.assert(ime.started.editing === 0 && ime.started.focused === true && ime.started.value !== "",
    `double-clicking a section opens its inline editor focused (${JSON.stringify(ime.started)})`);
  test.assert(ime.held === true, "a re-render while composing holds: the field is the same node, still focused, value untouched");
  test.assert(ime.keptWhileComposing === true, "Enter while composing does not commit the edit");
  test.assert(ime.released.rebuilt === true && ime.released.value === ime.started.value,
    `the held repaint runs once on focusout and keeps the writer's words (${JSON.stringify(ime.released)})`);
  test.assert(ime.committed === true, "Enter after the composition commits, as before");
}
test.assertIncludes(
  read("apps/desktop/app/features/guest-tools.js"),
  "async function submitDeskRebuildPack(",
  "a desk round is handed in through the guests' receipt path",
);

// The window's empty note is one view: its three lines are the shared
// next-step copy, drawn where the sections will appear.
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run("openRebuildFlow()");
  for (let turn = 0; turn < 220; turn += 1) await Promise.resolve();
  const note = String(vmw.run('document.querySelector("#rebuild-flow-sections .rebuild-empty")?.textContent || ""'));
  test.assert(
    note.includes(vmw.run('tr("rebuild_empty_title")'))
      && note.includes(vmw.run('tr("rebuild_empty_rule")'))
      && note.includes(vmw.run('tr("rebuild_empty_edit")')),
    "an unsplit Rebuild Flow shows the shared empty note",
  );
}

test.finish();
