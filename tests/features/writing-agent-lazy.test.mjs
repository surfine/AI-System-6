import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createFeatureTest, root } from "../helpers/feature-test-harness.mjs";
import { appModulePaths, lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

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

const bundle = readFileSync(join(root, "apps", "desktop", "app.bundle.js"), "utf8");
test.assert(!bundle.includes("browserWritingAgentCoordinator"), "the boot bundle carries none of the coordinator's code");
test.assert(/installLazyFunctionStub\(`runWritingTask`|installLazyFunctionStub\("runWritingTask"/.test(bundle), "the boot bundle installs the runWritingTask stub");

const abortedRun = `(() => {
  const controller = new AbortController();
  controller.abort();
  return runWritingTask({ taskKind: "chat", userInput: "hello", signal: controller.signal })
    .then(() => "resolved", (error) => error?.name === "AbortError" ? "AbortError" : String(error?.message || error));
})()`;

// config.js keeps its script loader in a closure, so the hook is where a
// browser starts a request: the src of a new <script>. Counting those counts
// network requests; rewriting one makes the request fail as a 404 would.
const scriptHook = (rewrite) => `(() => {
  window.__coordinatorLoads = 0;
  const realCreate = document.createElement.bind(document);
  document.createElement = (tag, ...rest) => {
    const el = realCreate(tag, ...rest);
    if (String(tag).toLowerCase() !== "script") return el;
    let src = "";
    Object.defineProperty(el, "src", {
      configurable: true,
      get: () => src,
      set: (value) => {
        src = String(value);
        if (src.includes("writing-agent-coordinator")) {
          window.__coordinatorLoads += 1;
          ${rewrite ? 'src = src.replace("writing-agent-coordinator", "writing-agent-coordinator-missing");' : ""}
        }
      },
    });
    return el;
  };
})()`;

{
  // A cold desk: nothing of the coordinator ran at boot.
  const boot = createAppBootVm();
  await boot.settleBoot();
  const page = (code) => boot.run(code);
  test.assert(page("typeof window.AISystem6WritingAgent") === "undefined", "a cold desk has not loaded the coordinator");
  test.assert(page("typeof runWritingTask") === "function" && page("runWritingTask.name") === "lazyFunctionStub", "but runWritingTask is already callable, as the stub");
  test.assert(page("typeof window.AISystem6LazyLoader.ensureWritingAgentModule") === "function", "the loader is on the lazy-loader namespace");
  page(scriptHook(false));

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
  const boot = createAppBootVm();
  await boot.settleBoot();
  const page = (code) => boot.run(code);
  page(scriptHook(true));
  page(`window.__modals = [];
    showSystemModal = (message) => { window.__modals.push(String(message)); return Promise.resolve("no"); };`);
  const outcome = await page(abortedRun);
  await boot.settleBoot();
  const modals = page("window.__modals");
  test.assert(/Could not load/.test(outcome), `the call rejects with the load error (got ${outcome})`);
  test.assert(modals.length === 1 && modals[0].includes("writing-agent-coordinator"), "and the writer is told which module failed");
  test.assert(page("runWritingTask.name") === "lazyFunctionStub", "and the stub stays in place, so the next call can try again");
}

test.finish();
