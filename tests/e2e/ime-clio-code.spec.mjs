// ClioCode IME contract (stack plan P4 pre batch 11, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-clio-code.spec.mjs   (npm run test:ime runs it with the others)
//
// ClioCode's typing surface is the composer's textarea (form.cc-composer >
// textarea, built once by the window). Every change of the controller's state
// schedules render() (one animation frame later), which draws the status
// cell, the sidebar (folders, sessions), the header, the mode menu, the
// thread (the engine's words, tool calls, plan, command output, approval
// cards), the Start button, the hint and the right-hand panel (proposed
// changes, checkpoints), and sets the composer's placeholder, label, value and
// disabled state. In a real browser with a real input method, the repaints
// driven by mode changes, a folder choice and the engine's events -- with no
// run active, so the composer stays the writer's -- leave the textarea the same
// element, unwritten, focused, with its text, caret and composition intact.
//
// No server: folder and run lists fail quietly; the events are handed to the
// controller's own onEvent, the path the event stream takes.

import { bootApp, dismissGuide } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

await runContract("ime-clio-code", async (harness) => {
  const { page, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await page.evaluate(async () => {
    await window.AISystem6LazyLoader.ensureClioTalkAgentModule();
    await window.AISystem6ClioCode.open();
  });
  await page.waitForFunction(() => !!document.querySelector('[data-window="clioCode"] form.cc-composer > textarea'), undefined, { timeout: 20_000 });
  report.check(await page.evaluate(() => !document.querySelector('[data-window="clioCode"] form.cc-composer > textarea').disabled), "the composer can be typed in with no run active");

  await composeThroughRepaint(harness, {
    label: "composer",
    locate: () => ({ field: document.querySelector('[data-window="clioCode"] form.cc-composer > textarea'), window: document.querySelector('[data-window="clioCode"]') }),
    prepare: () => {
      const field = document.querySelector('[data-window="clioCode"] form.cc-composer > textarea');
      field.value = "改一下";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    },
    repaint: async () => {
      const drawn = {};
      const win = document.querySelector('[data-window="clioCode"]');
      const code = window.AISystem6ClioCode;
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const size = () => win.innerHTML.length;
      await code.setMode("plan"); await frame(); drawn.modePlan = size();
      await code.setMode("manual"); await frame(); drawn.modeManual = size();
      code.selectFolder("ime-folder"); await frame(); drawn.folder = size();
      code.onEvent({ type: "assistant_text", text: "我先看看。" }); await frame(); drawn.text = win.textContent.includes("我先看看") ? size() : 0;
      code.onEvent({ type: "tool_call", id: "t1", title: "Edit a.txt", kind: "edit", status: "pending", rawInput: { path: "a.txt", old_string: "a", new_string: "b" } }); await frame(); drawn.tool = size();
      code.onEvent({ type: "tool_update", id: "t1", status: "completed", output: "ok" }); await frame(); drawn.toolUpdate = size();
      code.onEvent({ type: "plan", entries: [{ content: "读文件", status: "completed" }, { content: "改一行", status: "pending" }] }); await frame(); drawn.plan = win.textContent.includes("改一行") ? size() : 0;
      code.onEvent({ type: "command_output", command: "ls", exitCode: 0, output: "a.txt" }); await frame(); drawn.output = size();
      code.onEvent({ type: "checkpoint", id: 1, toolCallId: "t1", action: "edit", title: "Edit a.txt", files: ["a.txt"], at: "2026-11-27T00:00:00Z" }); await frame(); drawn.checkpoint = size();
      code.onEvent({ type: "error", message: "示例错误" }); await frame(); drawn.error = size();
      code.selectFolder(""); await frame(); drawn.noFolder = size();
      return drawn;
    },
    committed: ({ typed }) => {
      const field = document.querySelector('[data-window="clioCode"] form.cc-composer > textarea');
      return { ok: field.value === `改一下${typed}` && window.AISystem6ClioCode.state().prompt === field.value, message: "the committed text is the composer's and the controller's prompt", detail: JSON.stringify({ value: field.value, prompt: window.AISystem6ClioCode.state().prompt }) };
    },
  });
});
