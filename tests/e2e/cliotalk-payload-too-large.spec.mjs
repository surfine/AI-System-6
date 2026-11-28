// ClioTalk: a message that cannot fit the model's context says so (unified
// spec C01), in a real browser with a real send.
//
//   node tests/e2e/cliotalk-payload-too-large.spec.mjs
//
// The chat path blocks a payload that does not fit instead of slimming it
// (callLocalModel throws CHAT_PAYLOAD_TOO_LARGE). submitUserTextCore's branch
// for that error named `cleanText`, a local of the outer submitUserText, so
// the branch itself threw a ReferenceError: the writer got the generic
// "The AI request failed" bubble and the console logged "submission failed
// outside the model error boundary". Found 2026-11-28 while verifying the
// lazy Writing Agent in Chromium (internal/evidence/p4-pre/closeout-real-browser).
//
// A fake local model with an 8,192-token context makes ClioTalk's own fixed
// prompt (~4.5K tokens) leave too little room, so the first send takes the
// overflow branch. The checks: the pending bubble carries the "too large"
// text, nothing was sent to the model, and no error escaped the boundary.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { createFakeModelServer } from "./fake-model.mjs";
import { createReport } from "./ime-contract.mjs";
import { bootApp, connectFakeModel, dismissGuide, openWindow } from "./helpers.mjs";

const report = createReport("cliotalk-payload-too-large");
const fake = createFakeModelServer({ contextLength: 8192 });
fake.setScenario("json");
const fakePort = await fake.listen();
const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "--cliotalk-payload-too-large" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1400, height: 950 } });
  const page = await context.newPage();
  const errors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  await bootApp(page);
  await dismissGuide(page);
  await connectFakeModel(page, { port: fakePort });
  await openWindow(page, "assistant");
  const expected = await page.evaluate(() => tr("chat_payload_too_large"));
  const text = "Say hello in one paragraph.";
  await page.fill("#prompt", text);
  await page.click("#send");
  const settled = await page.waitForFunction(
    () => [...document.querySelectorAll("#messages .message")].some((m) => /is-error|is-failed|failed|too/i.test(m.className) || (m.textContent || "").includes("Message not sent"))
      || document.querySelectorAll("#messages .message").length >= 3,
    undefined, { timeout: 30_000 },
  ).then(() => true, () => false);
  await page.waitForTimeout(800);
  const state = await page.evaluate(() => ({
    messages: [...document.querySelectorAll("#messages .message")].map((m) => (m.textContent || "").replace(/\s+/g, " ").trim()),
    retry: [...document.querySelectorAll("#messages .message button")].filter((b) => /retry|重试|重試/i.test(b.textContent || "")).length,
  }));
  const calls = fake.state.chatCalls + fake.state.nativeChatCalls + fake.state.responsesCalls;
  report.check(settled, "the send settles");
  report.check(state.messages.some((m) => m.includes(expected)), `the writer is told the message is too large ("${expected}")`, JSON.stringify(state.messages));
  report.check(!state.messages.some((m) => m.includes("The AI request failed")), "not the generic request-failed bubble", JSON.stringify(state.messages));
  // The composer is cleared at send time (before the budget is known); the
  // text is kept in the user bubble with its Retry.
  report.check(state.messages.some((m) => m.includes(text)) && state.retry >= 1, "the writer's text is kept in the conversation with a Retry", JSON.stringify(state));
  report.check(calls === 0, `nothing was sent to the model (${calls})`);
  const escaped = consoleErrors.filter((line) => /outside the model error boundary|is not defined/.test(line));
  report.check(escaped.length === 0, "no error escaped the model error boundary", escaped.join(" | ").slice(0, 400));
  report.check(errors.length === 0, "no page error", errors.join(" | "));
  await context.close();
} catch (error) {
  report.failures.push(String(error?.stack || error));
  console.error(error);
} finally {
  await browser.close();
  await stopProcess(server);
  await fake.close();
}
report.finish();
