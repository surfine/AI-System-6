// Finder Labels: user-set status colors on project files (Cite, To Verify,
// Counter, Judgment, Final, Blocked). They live in a separate field so they
// never collide with the writing route's draft/ai/final workflow labels.
// Users set them in Get Info; AI may suggest but never writes them silently.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("finder-labels");
const icons = read("styles/40-icons.css");

// The label vocabulary and its picker are the Get Info window's; they are run
// through the booted desk, not read from its source (ticket 5).
{
  const { createFileInfoVm, showFile } = await import("../helpers/file-info-vm.mjs");
  const vmw = await createFileInfoVm();
  const optionList = () => vmw.run(
    'Array.from(document.querySelectorAll("#info-finder-label-select option")).map((option) => [option.value, option.textContent])',
  );
  const labelOf = (id) => vmw.run(`(chatFiles.find((file) => file.id === ${JSON.stringify(id)})?.finderLabel || "")`);
  const selectValue = () => vmw.run('document.getElementById("info-finder-label-select")?.value');

  await showFile(vmw, "fi-text");
  const options = optionList();
  test.assert(
    options.map(([value]) => value).join(",") === ",cite,verify,counter,judgment,final,blocked",
    "the picker offers No Label and exactly the six user labels",
  );
  for (const [id, text] of [["cite", "Cite"], ["verify", "To Verify"], ["counter", "Counter"], ["judgment", "Judgment"], ["final", "Final"], ["blocked", "Blocked"]]) {
    test.assert(options.some(([value]) => value === id), `${text} has its own label id`);
    test.assert(options.some(([value, label]) => value === id && label === text), `${text} is the label's display name`);
  }
  test.assert(!options.some(([value]) => value === "draft"), "user labels never reuse the writing-route workflow label");
  test.assert(
    selectValue() === "cite" && labelOf("fi-text") === "cite",
    "the picker shows the record's separate finderLabel field",
  );
  test.assert(
    vmw.run('!!document.querySelector("[data-finder-label-accept]") && chatFiles.find((file) => file.id === "fi-text").finderLabelSuggestion?.id === "verify"'),
    "an AI suggestion lives in its own field, not in the label",
  );
  test.assert(
    vmw.run('document.querySelectorAll(".finder-label-suggestion").length === 1 && !!document.querySelector("#info-finder-objects-block .finder-label-suggestion")'),
    "the suggestion row is rendered in Get Info only",
  );
  vmw.run(`document.querySelector("[data-finder-label-accept]").dispatchEvent({ type: "click", target: document.querySelector("[data-finder-label-accept]") })`);
  test.assert(
    labelOf("fi-text") === "verify" && selectValue() === "verify"
      && !vmw.run('("finderLabelSuggestion" in chatFiles.find((file) => file.id === "fi-text"))'),
    "adopting a suggestion writes the label through the one user-confirmed path",
  );
  test.assert(
    vmw.run('document.querySelectorAll(".finder-label-suggestion").length') === 0,
    "an adopted suggestion's row leaves Get Info",
  );
  vmw.run(`(() => {
    const select = document.getElementById("info-finder-label-select");
    select.value = "final";
    select.dispatchEvent({ type: "change", target: select });
  })()`);
  test.assert(
    labelOf("fi-text") === "final" && selectValue() === "final",
    "choosing a label in the picker writes the separate finderLabel field",
  );
  await showFile(vmw, "fi-child");
  test.assert(
    vmw.run('!!document.getElementById("info-finder-label-select")') && !selectValue(),
    "a folder label never cascades to the files inside it",
  );
  await showFile(vmw, "fi-text");
  vmw.run('chatFiles.find((file) => file.id === "fi-text").finderLabelSuggestion = { id: "counter", reason: "r" }');
  await showFile(vmw, "fi-text");
  await showFile(vmw, "fi-child");
  test.assert(
    vmw.run('document.querySelectorAll(".finder-label-suggestion").length') === 0,
    "Get Info on a file without a suggestion does not keep the previous file's suggestion row",
  );
}

{
  // The label class is applied to the real rows of the two disk windows.
  const { createAppBootVm } = await import("../helpers/app-boot-vm.mjs");
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  vmw.run(`
    const now = "2026-11-20T00:00:00.000Z";
    ensureFolder("Labelled Folder");
    getProjectFolders()[0].finderLabel = "cite";
    chatFiles.push({ id: "fl-file", projectId: activeProjectId, type: "text", name: "Labelled Draft", body: "x", folderId: null, createdAt: now, updatedAt: now, finderLabel: "blue" });
    window.AISystem6WindowManager.openWindow("documents");
    renderDocuments();
  `);
  for (let turn = 0; turn < 140; turn += 1) await Promise.resolve();
  test.assert(
    vmw.run('Array.from(window.AISystem6WindowManager.getWindow("documents").querySelectorAll(".finder-item")).some((tile) => tile.classList.contains("finder-label-blue") && tile.textContent.includes("Labelled Draft"))'),
    "Documents window rows carry the label class",
  );
  test.assert(
    vmw.run('Array.from(window.AISystem6WindowManager.getWindow("documents").querySelectorAll(".finder-item")).some((tile) => tile.classList.contains("finder-label-cite"))'),
    "folders carry their own label",
  );
  vmw.run('window.AISystem6WindowManager.openWindow("projects"); renderProjectDisks()');
  for (let turn = 0; turn < 140; turn += 1) await Promise.resolve();
  test.assert(
    vmw.run('Array.from(window.AISystem6WindowManager.getWindow("projects").querySelectorAll(".finder-item")).some((tile) => tile.classList.contains("finder-label-blue"))'),
    "Project Disk rows carry the label class",
  );
}
// "Get Info renders labels for every file" is covered above: the picker is
// drawn for the file opened through the desk (the first showFile call).
test.assertIncludes(read("app/core/config.js"), '["openFileInfo"].forEach', "Get Info loads the lazy Finder-objects module on first use");

test.assertIncludes(icons, ".finder-label-cite { color:", "Cite has a Classic label hue");
test.assertIncludes(icons, ".finder-label-verify { color:", "To Verify has a label hue");
test.assertIncludes(icons, ".finder-label-counter { color:", "Counter has a label hue");
test.assertIncludes(icons, ".finder-label-judgment { color:", "Judgment has a label hue");
test.assertIncludes(icons, ".finder-label-final { color:", "Final has a label hue");
test.assertIncludes(icons, ".finder-label-blocked { color:", "Blocked has a label hue");

test.finish();
