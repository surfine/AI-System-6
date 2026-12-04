// Boot safety net contract: a slow boot that keeps finishing steps is not a
// failure; boot that stops moving for twenty seconds is, and so is boot that
// is still going after two minutes. Runs the real script with fake timers.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("boot-safety-net");
const source = read("app/core/boot-safety-net.js");
const bootSource = read("app/core/boot.js");

function harness({ readyState = "complete" } = {}) {
  let clock = 0;
  let timers = [];
  const failures = [];
  const dataset = {};
  const listeners = {};
  const window = {
    performance: { now: () => clock },
    setTimeout: (fn, ms) => { timers.push({ at: clock + ms, fn }); return timers.length; },
    addEventListener(type, fn) { listeners[type] = fn; },
    showBootFailure: (error) => failures.push(error.message),
  };
  const documentListeners = {};
  const document = {
    readyState,
    body: { dataset, classList: { add() {} } },
    getElementById: () => null,
    addEventListener(type, fn) { documentListeners[type] = fn; },
  };
  // The browser's resource timing: `fetched()` delivers one finished download.
  const resourceObservers = [];
  class PerformanceObserver {
    constructor(callback) { this.callback = callback; }
    observe(options) { if (options?.type === "resource") resourceObservers.push(this); }
  }
  const context = vm.createContext({ window, document, console: { error() {} }, Date, PerformanceObserver })
installTrBridge(context);;
  vm.runInContext(source, context);
  const advance = (ms) => {
    const end = clock + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > end) break;
      timers = timers.slice(1);
      clock = next.at;
      next.fn();
    }
    clock = end;
  };
  // The parser reaches the end of the document: app.bundle.js has run.
  const parsed = () => { document.readyState = "interactive"; documentListeners.DOMContentLoaded?.(); };
  const fetched = () => resourceObservers.forEach((observer) => observer.callback({ getEntries: () => [{ name: "app/features/about.js" }] }));
  return { window, dataset, failures, advance, listeners, parsed, fetched };
}

{
  const h = harness();
  h.advance(20000);
  test.assert(h.failures.length === 1 && /no progress for 20 seconds/.test(h.failures[0]) && h.dataset.appReady === "error",
    "boot that never reports a step fails after twenty seconds");
}
{
  const h = harness();
  for (let step = 0; step < 6; step += 1) { h.advance(9000); h.window.AISystem6BootProgress(`step ${step}`); }
  h.dataset.appReady = "ready";
  h.advance(60000);
  test.assert(h.failures.length === 0, "a 54-second boot that keeps finishing steps is not reported as a failure");
  test.assert(h.window.AISystem6BootProgressLog().length === 6, "the progress log keeps the steps boot reported");
}
{
  const h = harness();
  h.advance(15000); h.window.AISystem6BootProgress("desk state");
  h.advance(19000);
  test.assert(h.failures.length === 0, "the stall clock restarts at each step");
  h.advance(1500);
  test.assert(h.failures.length === 1 && /last step: desk state/.test(h.failures[0]), "a stall twenty seconds after the last step fails and names that step");
}
{
  const h = harness();
  for (let at = 0; at < 130000; at += 5000) { h.window.AISystem6BootProgress("looping"); h.advance(5000); }
  test.assert(h.failures.length === 1 && /within 120 seconds/.test(h.failures[0]), "boot that keeps reporting but never finishes fails at the two-minute ceiling");
}
{
  // O101: on a slow link the boot bundle is still downloading (the document
  // is still loading) and no step can be reported; that is not a hang.
  const h = harness({ readyState: "loading" });
  h.advance(45000);
  test.assert(h.failures.length === 0 && h.dataset.appReady !== "error", "while the document is still loading, a long wait for the boot bundle is not a stall");
  h.parsed();
  h.advance(19000);
  test.assert(h.failures.length === 0, "the stall clock starts when the document has loaded");
  h.advance(1500);
  test.assert(h.failures.length === 1 && /no progress for 20 seconds/.test(h.failures[0]), "and twenty quiet seconds after that is still a stall");
}
{
  // O101: one step waiting on lazy modules over a slow link lasts longer than
  // twenty seconds while downloads keep finishing; that is not a stall.
  const h = harness();
  h.window.AISystem6BootProgress("restoreWorkingSession");
  for (let i = 0; i < 6; i += 1) { h.advance(8000); h.fetched(); }
  test.assert(h.failures.length === 0, "a 48-second step with downloads finishing is not a stall");
  h.advance(19000);
  test.assert(h.failures.length === 0, "the stall clock restarts at the last finished download");
  h.advance(1500);
  test.assert(h.failures.length === 1 && /last step: restoreWorkingSession/.test(h.failures[0]), "twenty seconds with no step and no download is a stall that names the last step");
}
{
  const h = harness();
  for (let at = 0; at < 130000; at += 5000) { h.fetched(); h.advance(5000); }
  test.assert(h.failures.length === 1 && /within 120 seconds/.test(h.failures[0]), "downloads that never end still meet the two-minute ceiling");
}
{
  const h = harness({ readyState: "loading" });
  h.advance(121000);
  test.assert(h.failures.length === 1 && /within 120 seconds/.test(h.failures[0]), "a document that never finishes loading still fails at the two-minute ceiling");
}
{
  const h = harness();
  h.dataset.appReady = "ready";
  h.advance(200000);
  test.assert(h.failures.length === 0, "a ready desk is never replaced by the failure screen");
}
{
  const h = harness();
  h.listeners.error({
    target: { nodeName: "SCRIPT" },
    filename: "app/features/project-cd-print.js",
    error: null,
    message: "Script error.",
  });
  test.assert(h.failures.length === 0, "a missed lazy script does not show Sad Mac");
}
{
  const h = harness();
  h.listeners.error({
    error: new Error("Cannot access 'x' before initialization"),
    message: "Cannot access 'x' before initialization",
    filename: "app.bundle.js",
    lineno: 12,
  });
  test.assert(h.failures.length === 1, "a real exception still shows Sad Mac");
}
{
  const h = harness();
  h.listeners.unhandledrejection({ reason: new Error("AbortError") });
  test.assert(h.failures.length === 0, "an unhandled rejection during boot does not show Sad Mac by itself");
}

test.assertIncludes(source, "wirePlainRecoveryButtons", "the safety net wires Reload on every Sad Mac control");
test.assertIncludes(source, "ai-system6-boot-skip-session", "plain Start-without-windows still marks the skip flag");

test.assertMatches(bootSource, /function markBootProgress\(step\b/, "boot reports its progress to the safety net");
test.assertIncludes(bootSource, "} finally {\n    markBootProgress(label);", "every boot step reports when it ends, failed or not");
test.assertIncludes(bootSource, 'markBootProgress("appearance");', "the appearance wait, the slowest step under Liquid Glass, reports too");

test.finish();
