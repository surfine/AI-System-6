// D11c (owner, 2026-12-02): switching Project Hard Disks closes the old
// project's windows. Modified TeachText text is asked about first — Save /
// Don't Save / Cancel — and Cancel keeps the current project mounted with its
// windows as they were. A path that switches without asking (a shared-disk
// link, the demo) still never drops modified text: that TeachText stays open.
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";

const test = createFeatureTest("project-switch-closes-windows");
const vm = await createAppBoot({ location: { href: "http://localhost/", reload: () => {}, search: "" } });
await vm.settleBoot();
const w = vm.window;

const asked = [];
const answers = [];
// The desk asks through its one system modal (showSystemModal is an import
// inside the switch). The test answers that dialog as the writer would: it
// reads which question is on screen and closes it with the chosen button's
// value (Save / Don't Save / Cancel is the "save" question).
const modal = vm.document.getElementById("system-modal");
const openModal = modal.showModal;
modal.showModal = function showModal() {
  openModal.call(this);
  const kind = !vm.document.getElementById("system-modal-no").hidden
    && vm.document.getElementById("system-modal-yes").textContent === vm.run('tr("save_document")') ? "save" : "confirm";
  asked.push({ message: vm.document.getElementById("system-modal-message").textContent, kind });
  const answer = answers.length ? answers.shift() : "cancel";
  queueMicrotask(() => this.close(answer));
};

const isOpen = (name) => {
  const win = vm.run(`window.AISystem6WindowManager.getWindow(${JSON.stringify(name)})`);
  return !!win && !win.classList.contains("is-hidden");
};
const open = async (name) => {
  await vm.run(`window.AISystem6WindowManager.openWindow(${JSON.stringify(name)})`);
  await vm.waitFor(() => isOpen(name));
};
const modifyTeachText = () => vm.run('setTeachTextStatus("modified")');

const run = async () => {
  vm.run('projects.push({ id: "switch-a", name: "Disk A", createdAt: 1, updatedAt: 1 }, { id: "switch-b", name: "Disk B", createdAt: 2, updatedAt: 2 })');
  await vm.run('switchProject("switch-a", { resumeScene: false })');
  test.assert(vm.run("activeProjectId") === "switch-a", "the test starts on Disk A");

  await open("teachText");
  await open("scrapbook");
  modifyTeachText();

  // Cancel: nothing moves.
  answers.push("cancel");
  const cancelled = await vm.run('switchProject("switch-b", { resumeScene: false })');
  test.assert(cancelled === false && vm.run("activeProjectId") === "switch-a", "Cancel keeps the current project mounted");
  test.assert(asked.length === 1 && asked[0].kind === "save", "a modified TeachText asks Save / Don't Save / Cancel before the switch");
  test.assert(isOpen("teachText") && isOpen("scrapbook") && vm.run("teachTextStatusEl.dataset.statusKey") === "modified",
    "after Cancel the windows and the modified text are as they were");

  // Don't Save: the switch happens and the old project's windows close.
  answers.push("no");
  await vm.run('switchProject("switch-b", { resumeScene: false })');
  test.assert(vm.run("activeProjectId") === "switch-b" && asked.length === 2, "Don't Save switches to the other disk");
  test.assert(!isOpen("teachText") && !isOpen("scrapbook"), "the old project's TeachText and Scrapbook windows close on the switch");

  // A clean switch asks nothing and still closes.
  await open("scrapbook");
  await open("reader");
  const askedBefore = asked.length;
  await vm.run('switchProject("switch-a", { resumeScene: false })');
  test.assert(asked.length === askedBefore && vm.run("activeProjectId") === "switch-a", "with nothing modified the switch asks nothing");
  test.assert(!isOpen("scrapbook") && !isOpen("reader"), "a clean switch closes the project windows too");

  // A path that switches without asking never discards modified text.
  await open("teachText");
  await open("scrapbook");
  modifyTeachText();
  vm.run("closeProjectScopedWindows()");
  test.assert(isOpen("teachText") && vm.run("teachTextStatusEl.dataset.statusKey") === "modified" && !isOpen("scrapbook"),
    "closing without the question leaves a modified TeachText open and closes the rest");

  test.finish();
};

run().catch((error) => { console.error(error); process.exitCode = 1; });
