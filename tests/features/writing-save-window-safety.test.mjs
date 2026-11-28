// A background save prepares the manuscript; it must never open, raise or hide
// a window (ticket 2 §1b).
//
// Typing on the writing route schedules a 900 ms commit. That commit reached
// openWindow("teachText") through activateTeachTextManuscriptTab, and
// openWindow's summoned-window pass hid the DocMap the writer had just summoned
// and dropped focus to <body>. The code was identical before the TypeScript
// port, so this is a product bug from August, not a migration regression.
//
// The contract runs the app's own path: it schedules the save with
// noteWorkingProgress(), summons DocMap and focuses its question field, then
// flushes the save and reads the desk back. It also proves the save still did
// its job (the manuscript was prepared), so it cannot pass by doing nothing.

import { createAppBootVm } from "../helpers/app-boot-vm.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("writing-save-window-safety");

const app = createAppBootVm();
await app.settleBoot();
await app.run("AISystem6LazyLoader.ensureWritingFlowModule()");

const projectId = app.run(`(() => {
  const seededProject = createProjectRecord("Background save");
  seededProject.outline = "## 第一节\\n\\n第一个小节。\\n";
  seededProject.manuscriptLinkedToOutline = true;
  document.querySelector("#outline-content").value = seededProject.outline;
  projects.push(seededProject);
  mountProject(seededProject);
  teachTextDocumentRole = "manuscript";
  teachTextWorkflowState = "draft";
  teachTextFileLabel = "draft";
  return seededProject.id;
})()`);
test.assert(typeof projectId === "string" && projectId.length > 0, "a project with a linked manuscript is mounted");

// The writer summons DocMap and puts the caret in it.
await app.run('window.AISystem6WindowManager.openWindow("docMap")');
app.run('document.querySelector("#docmap-question").focus()');
test.assert(
  app.run('!window.AISystem6WindowManager.getWindow("docMap").classList.contains("is-hidden") && document.activeElement?.id === "docmap-question"'),
  "DocMap is on screen with its question field focused",
);

// A background save must not open a window. The window manager is a frozen
// namespace now (P4 pre-B), so the probe watches what an open does: the
// TeachText window becoming visible.
const teachTextVisible = () => app.run('(() => { const win = window.AISystem6WindowManager.getWindow("teachText"); return !!win && !win.classList.contains("is-hidden") && !win.classList.contains("is-app-hidden"); })()');
const teachTextWasVisible = teachTextVisible();

// Schedule the save first, then let it fire while DocMap stays in front.
app.run("noteWorkingProgress()");
app.run('window.AISystem6WindowManager.openWindow("docMap")');
app.run("flushWorkingProgress()");
// openWindow is async; give its continuation (the summoned-window pass) a turn.
await new Promise((resolve) => setTimeout(resolve, 100));

const after = app.run(`(() => ({
  docMapHidden: window.AISystem6WindowManager.getWindow("docMap").classList.contains("is-hidden"),
  active: document.activeElement?.id || document.activeElement?.tagName || "",
  manuscript: teachTextBodyInput.value,
}))()`);

test.assert(after.docMapHidden === false, `the background save leaves DocMap on screen (${JSON.stringify(after)})`);
test.assert(after.active === "docmap-question", `the background save leaves focus where it was (${JSON.stringify(after)})`);
test.assert(
  teachTextWasVisible === false && teachTextVisible() === false,
  `the background save opens no window (TeachText visible before: ${teachTextWasVisible}, after: ${teachTextVisible()})`,
);
test.assert(
  after.manuscript.includes("第一个小节。"),
  "the background save still prepares the manuscript tab and its content",
);

test.finish();
