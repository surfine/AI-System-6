import { readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { join } from "node:path";
import { createFeatureTest, root } from "../helpers/feature-test-harness.mjs";
import { appModulePaths, lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";

const test = createFeatureTest("writing-agent-lazy");

// The Writing Agent's browser coordinator left the System Floppy (2026-11-27):
// it is only needed once a model call starts, so it arrives with the first
// one. Every model call enters through runWritingTask, and config.js installs
// an eager stub under that name that loads the coordinator and calls through.
// The defects this guards are the silent ones: a coordinator that never
// loads, so every ClioTalk send dies, or a guard such as SideAsk's
// `typeof runWritingTask !== "function"` that quietly reads "not connected".

const coordinatorPath = "app/core/writing-agent-coordinator.js";
test.assert(lazyRuntimePaths.includes(coordinatorPath), "the coordinator is a lazy module");
test.assert(!appModulePaths.includes(coordinatorPath), "and it is not also in the boot bundle");

const bundle = readSource(join(root, "apps", "desktop", "app.bundle.js"), "utf8");
test.assert(!bundle.includes("browserWritingAgentCoordinator"), "the boot bundle carries none of the coordinator's code");
// The bundle is minified, so the stub installer's name is gone; the boot source
// (config.js is an eager manifest entry) says what it installs, and the bundle
// still has to carry the stubbed name as a literal.
const bootConfig = readSource(join(root, "apps", "desktop", "app", "core", "config.js"), "utf8");
test.assert(
  appModulePaths.includes("app/core/config.js")
    && /installLazyFunctionStub\(["`]runWritingTask["`], ensureWritingAgentModule\)/.test(bootConfig)
    && /["`]runWritingTask["`]/.test(bundle),
  "the boot bundle installs the runWritingTask stub"
);

const abortedRun = `(() => {
  const controller = new AbortController();
  controller.abort();
  return runWritingTask({ taskKind: "chat", userInput: "hello", signal: controller.signal })
    .then(() => "resolved", (error) => error?.name === "AbortError" ? "AbortError" : String(error?.message || error));
})()`;

// The loader asks the build's module table for the chunk (the table the desk
// boots with, AISystem6LazyModules), so the hook is the table's entry for the
// coordinator: counting its calls counts chunk requests, and replacing it with
// a rejection is a chunk that fails to load, as a 404 would.
const coordinatorHook = (fail) => `(() => {
  window.__coordinatorLoads = 0;
  const table = window.AISystem6LazyModules;
  const real = table[${JSON.stringify(coordinatorPath)}];
  table[${JSON.stringify(coordinatorPath)}] = () => {
    window.__coordinatorLoads += 1;
    ${fail ? 'return Promise.reject(new Error("Failed to fetch dynamically imported module: writing-agent-coordinator"));' : "return real();"}
  };
})()`;

{
  // A cold desk: nothing of the coordinator ran at boot.
  const boot = await createAppBoot();
  await boot.settleBoot();
  const page = (code) => boot.run(code);
  test.assert(page("typeof window.AISystem6WritingAgent") === "undefined", "a cold desk has not loaded the coordinator");
  test.assert(page("typeof runWritingTask") === "function" && page("runWritingTask.name") === "lazyFunctionStub", "but runWritingTask is already callable, as the stub");
  test.assert(page("typeof window.AISystem6LazyLoader.ensureWritingAgentModule") === "function", "the loader is on the lazy-loader namespace");
  page(coordinatorHook(false));

  // First use: the stub loads the module and the real run starts (and stops
  // at once on the aborted signal, before any model is asked).
  const first = await page(abortedRun);
  await boot.settleBoot();
  test.assert(first === "AbortError", `the first call reaches the real run, which honours its signal (got ${first})`);
  test.assert(page("window.__coordinatorLoads") === 1, "the first call loads the coordinator once");
  test.assert(page("typeof window.AISystem6WritingAgent?.runWritingTask") === "function", "and the coordinator installs its API");
  test.assert(page("runWritingTask === window.AISystem6WritingAgent.runWritingTask"), "and runWritingTask is now the real entry, not the stub");

  // Second use: instant, no second request.
  const second = await page(abortedRun);
  test.assert(second === "AbortError", "the second call runs straight away");
  test.assert(page("window.__coordinatorLoads") === 1, "and does not ask for the module again");
}

{
  // A failed load is reported to the writer, not swallowed.
  const boot = await createAppBoot();
  await boot.settleBoot();
  const page = (code) => boot.run(code);
  page(coordinatorHook(true));
  // The real dialog: read what it says when it is on screen, then dismiss it.
  const pending = page(abortedRun);
  let modalText = null;
  for (let turn = 0; turn < 400 && modalText === null; turn += 1) {
    if (page("document.body.classList.contains('has-system-modal')")) {
      modalText = page("document.getElementById('system-modal-message')?.textContent || ''");
      page("document.getElementById('system-modal').close('no')");
    } else {
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
  const outcome = await pending;
  await boot.settleBoot();
  const modals = modalText === null ? [] : [modalText];
  test.assert(/Failed to fetch dynamically imported module/.test(outcome), `the call rejects with the load error (got ${outcome})`);
  test.assert(modals.length === 1 && modals[0].includes("writing-agent-coordinator"), "and the writer is told which module failed");
  test.assert(page("runWritingTask.name") === "lazyFunctionStub", "and the stub stays in place, so the next call can try again");
}

test.finish();
