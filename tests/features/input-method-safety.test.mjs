// IME safety: while Chinese/Japanese/Korean composition is in flight, Enter
// must never submit, confirm, save, or dispatch a shortcut.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { compileDeskStubbedIife } from "../helpers/esm-desk-host.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("input-method-safety");
const guardSource = await compileDeskStubbedIife("app/core/input-guard.ts");
const modal = read("app/core/modal.js");
const wireup = read("app/core/wireup.js");
const desktopRuntime = read("app/core/desktop-runtime.js");
const markdownEditor = read("app/core/markdown-editor.js");
const actions = read("app/core/actions.js");
const askBar = read("app/core/ask-bar.js");

// The shared guard treats isComposing and the legacy WebKit 229 as composing.
{
  const context = vm.createContext({ window: {}, exposeDeskGlobals: () => {} });
  installTrBridge(context);
  vm.runInContext(guardSource, context);
  const isComposition = context.window.AISystem6InputGuard.isComposition;
  test.assert(isComposition({ isComposing: true }) === true, "isComposing blocks submission");
  test.assert(isComposition({ isComposing: false, keyCode: 229 }) === true, "keyCode 229 blocks submission on legacy WebKit");
  test.assert(isComposition({ isComposing: false, keyCode: 13 }) === false, "a plain Enter is not composition");
  test.assert(isComposition({ isComposing: false, key: "Enter" }) === false, "a plain keydown Enter is not composition");
}

// Every Enter-submit path routes through the shared guard.
test.assertIncludes(actions, "eventIsTextComposition(event)", "global shortcut dispatch skips composition");
test.assertIncludes(modal, '!eventIsTextComposition(event)', "the input modal does not confirm during composition");
test.assertIncludes(wireup, "eventIsTextComposition(event)", "ClioTalk composer skips composition Enter");
test.assertIncludes(wireup, "projectDiskNameInput.addEventListener", "project name input is guarded");
// Reader URL IME: behaviour below (mountReaderRuntime + composing Enter).
// Execute the mounted listener in the real boot bundle (the Reader window's
// mount is TypeScript now): both an early return and a guarded Enter branch
// are valid, but neither may submit a composing keystroke.
{
  const app = await createAppBoot();
  let fetched = 0;
  let prevented = 0;
  // The fetch is seen at the service door it goes through (a real page URL in the field, one request counted).
  app.run(`window.AISystem6Capabilities = { requestService: async () => { window.__readerFetches = (window.__readerFetches || 0) + 1; throw new Error("offline"); } };`);
  app.run("mountReaderRuntime()");
  app.run(`readerUrlInput.value = "https://example.com/page"`);
  const fire = (extra) => {
    app.context.__readerKey = {
      type: "keydown",
      key: "Enter",
      preventDefault() { prevented += 1; },
      ...extra,
    };
    app.run("readerUrlInput.dispatchEvent(__readerKey)");
  };
  fire({ isComposing: true });
  fire({ keyCode: 229 });
  fetched = app.run("window.__readerFetches || 0");
  test.assert(fetched === 0 && prevented === 0, "Reader leaves composing Enter to the input method");
  fire({ keyCode: 13 });
  fetched = app.run("window.__readerFetches || 0");
  test.assert(fetched === 1 && prevented === 1, "Reader submits once after composition ends");
}
test.assertIncludes(desktopRuntime, '!eventIsTextComposition(event)', "the new-project dialog is guarded");
test.assertIncludes(markdownEditor, '!eventIsTextComposition(event)', "the Markdown editor does not transform during composition");
{
  // Alarm Clock's time field commits on Enter by leaving the field (its blur handler parses what was
  // typed), but not while an input method is composing: the field keeps focus and the typed text, and
  // Enter is not consumed. The page world's blur() does not fire a blur event, so "left the field" is
  // read from where focus is.
  const app = await createAppBoot();
  await app.settleBoot();
  await app.run("AISystem6LazyLoader.ensureAlarmClockModule?.() ?? window.AISystem6Runtime.getLazyCommand('open-alarm-clock').ensure()");
  const outcome = await app.run(`(() => {
    initializeAlarmClock();
    document.querySelector("#alarm-clock-modes").dispatchEvent({ type: "click", target: document.querySelector('[data-alarm-clock-mode="alarm"]') });
    const field = document.querySelector("#alarm-clock-value");
    field.focus();
    field.value = "10:30:00 AM";
    let prevented = 0;
    field.dispatchEvent({ type: "keydown", key: "Enter", isComposing: true, preventDefault() { prevented += 1; } });
    field.dispatchEvent({ type: "keydown", key: "Enter", keyCode: 229, preventDefault() { prevented += 1; } });
    const keptWhileComposing = field.value === "10:30:00 AM" && prevented === 0 && document.activeElement === field;
    field.dispatchEvent({ type: "keydown", key: "Enter", preventDefault() { prevented += 1; } });
    return { keptWhileComposing, left: document.activeElement !== field, prevented };
  })()`);
  test.assert(outcome.keptWhileComposing === true, "Alarm Clock does not commit during composition");
  test.assert(outcome.left === true && outcome.prevented === 1, `Enter after composition leaves the field and is consumed once (${JSON.stringify(outcome)})`);
}
{
  // ClioChart's cell editor commits on Enter, but not while an input method is
  // composing: the cell keeps its editor and its value. The VM's parsed
  // <input> is missing focus() (a real browser has it), so the test adds that
  // page service and removes it again; select() the shim now carries (P066)
  // is left real, since nothing here asserts on the selection.
  const app = await createAppBoot();
  await app.settleBoot();
  await app.run("AISystem6LazyLoader.ensureClioChartModule()");
  const composed = await app.run(`(() => {
    const host = document.createElement("div");
    host.innerHTML = '<input type="text" />';
    const proto = Object.getPrototypeOf(host.querySelector("input"));
    const savedFocus = proto.focus;
    proto.focus = function () {};
    restoreClioChartText("| 项目 | 数值 |\\n| --- | --- |\\n| 甲 | 1 |\\n| 乙 | 2 |\\n");
    bindClioChartControls();
    const grid = clioChartElements().grid;
    const gridPane = clioChartElements().gridPane;
    const before = serializeClioChartTable();
    beginClioChartCellEdit(0, 0);
    const input = grid.querySelector("input");
    input.value = "甲改";
    let prevented = 0;
    gridPane.dispatchEvent({ type: "keydown", key: "Enter", isComposing: true, preventDefault() { prevented += 1; }, target: input });
    const keptEditor = !!grid.querySelector("input");
    const unchanged = serializeClioChartTable() === before;
    if (savedFocus === undefined) delete proto.focus; else proto.focus = savedFocus;
    return keptEditor && unchanged && prevented === 0;
  })()`);
  test.assert(composed === true, "ClioChart does not edit cells during composition");
}
test.assertIncludes(read("app/core/edit-layers.js"), "eventIsTextComposition(keyEvent)", "the shared layers panel (Cover Glass, ClioPaint, the canvas) does not finish a rename during composition");

// Draft Desk has no Enter-to-generate path: the body is a multiline textarea
// and generation is button-driven, so composition can never fire a draft.
test.assertNotIncludes(askBar, 'event.key === "Enter"', "ask bars never intercept Enter themselves");
test.assertIncludes(
  wireup,
  'event.key !== "Enter" || eventIsTextComposition(event)',
  "the composer's Enter path is the guarded one"
);

test.finish();
