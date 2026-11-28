// Writer Mode, entered from its deep link, on the booted desk.
//
// ?tour=writing is the one way into Writer Mode (launch-intent.test.mjs says
// why it has no switch). The deep-link handler in app.js reaches the mode only
// through window.AISystem6WriterGuide.enterWriterMode, behind a typeof guard,
// so a namespace entry that stopped doing anything used to pass every
// contract: the guard still saw a function and nothing threw (P4 pre-B6
// mutation WG1, its enterWriterMode half; the completeClioOnboarding half is
// caught by start-here-guide).
//
// The desk here boots with the link in its address. The VM's boot does not
// reach "ready" (no durable storage, inert timers), which is the only gate in
// front of the handler, so the test runs the real handler,
// applyBootLaunchIntent, itself, after loading the launch-intent module the
// way boot does. What is asserted is the desk the writer gets.
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("writer-mode-deep-link");

const desk = createAppBootVm({ location: { href: "http://localhost/?tour=writing", reload: () => {}, search: "?tour=writing" } });
await desk.settleBoot();
const shownWindows = () => JSON.parse(desk.run('JSON.stringify([...document.querySelectorAll(".window:not(.is-hidden)")].map((element) => element.dataset.window))'));

test.assert(desk.run("writerMode") === false && !desk.run('document.body.classList.contains("is-writer-mode")'),
  "(setup) the desk boots out of Writer Mode");
const before = shownWindows();
test.assert(before.includes("about"), `(setup) the first-launch About window is on the desk (${JSON.stringify(before)})`);

await desk.run("ensureLaunchIntentModule()");
desk.run("applyBootLaunchIntent()");
for (let turn = 0; turn < 30; turn += 1) {
  await new Promise((resolve) => setTimeout(resolve, 10));
  await desk.settleBoot();
}

test.assert(desk.run("writerMode") === true, "the ?tour=writing link puts the desk in Writer Mode");
test.assert(desk.run('document.body.classList.contains("is-writer-mode")'), "and the page carries the Writer Mode class its layout keys on");
const after = shownWindows();
test.assert(!after.includes("about"), `Writer Mode clears what is not part of writing off the desk (${JSON.stringify(after)})`);

test.finish();
