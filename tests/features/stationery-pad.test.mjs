// Stationery Pad: a project file flagged in Get Info opens as a fresh untitled
// copy instead of the original. The template content and folder survive; the
// copy gets a new identity, timestamps, an untitled name, and no source
// relationships.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("stationery-pad");
const html = read("index.html");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");
const domHandles = read("app/core/dom-handles.js");
const wireup = read("app/core/wireup.js");
const documentsChat = read("app/features/documents-chat.js");
const finderObjects = read("app/features/finder-objects.js");

test.assertIncludes(html, 'id="info-file-stationery"', "Get Info surface exposes a Stationery Pad checkbox");
test.assertIncludes(en, 'stationery_pad: "Stationery Pad"', "English UI names the Stationery Pad brand");
test.assertIncludes(zh, 'stationery_pad: "Stationery Pad"', "Chinese UI keeps the Stationery Pad brand name");
test.assertIncludes(en, "stationery_pad_hint:", "English UI explains what opening the template does");
test.assertIncludes(zh, "stationery_pad_hint:", "Chinese UI explains what opening the template does");

test.assertIncludes(domHandles, "fileInfoStationeryEl", "Get Info stationery checkbox is wired into the shared DOM handles");
// The checkbox's three states are run through the booted desk.
{
  const { createFileInfoVm, showFile } = await import("../helpers/file-info-vm.mjs");
  const vmw = await createFileInfoVm();
  const checkbox = () => vmw.run('document.getElementById("info-file-stationery")');
  await showFile(vmw, "fi-stationery");
  test.assert(
    vmw.run('document.getElementById("info-file-stationery").checked') === true
      && vmw.run('document.getElementById("info-file-stationery").disabled') === false,
    "Get Info reflects the file's stationery flag and leaves the checkbox live",
  );
  await showFile(vmw, "fi-folder");
  test.assert(checkbox() && vmw.run('document.getElementById("info-file-stationery").disabled') === true, "Get Info disables Stationery Pad for ineligible objects");
  // A text record that is otherwise eligible but carries an artifactKind is
  // blocked by the derived-artifact clause, not by its type.
  await showFile(vmw, "fi-memory");
  test.assert(vmw.run('document.getElementById("info-file-stationery").disabled') === true, "derived artifacts cannot be flagged as templates");
  await showFile(vmw, "fi-readonly");
  test.assert(vmw.run('document.getElementById("info-file-stationery").disabled') === true, "read-only records cannot be flagged as templates");
  await showFile(vmw, "fi-clip");
  test.assert(vmw.run('document.getElementById("info-file-stationery").disabled') === true, "a clipping is not a template");
}
test.assertIncludes(wireup, "fileInfoItem.stationery = fileInfoStationeryEl.checked", "Get Info writes the flag back to the file record");
test.assertIncludes(wireup, "saveW()", "flag changes persist through the shared desk save");

test.assertIncludes(finderObjects, "function createStationeryCopy", "opening a stationery file goes through a single copy factory");
test.assertMatches(finderObjects, /copy\.id = crypto\.randomUUID\(\)/, "stationery copies get a fresh identity");
test.assertMatches(finderObjects, /copy\.name = nextAvailableFileName\(tr\("untitled"\), file\.folderId\)/, "stationery copies are untitled documents in the same folder");
test.assertIncludes(finderObjects, "copy.stationery = false", "the copy is a normal document, not another template");
test.assertMatches(finderObjects, /stationeryResetFields[\s\S]*"parentChatId"[\s\S]*"sourceFileId"/, "stationery copies drop source relationships");
test.assertIncludes(documentsChat, "openProjectFileWithStationery(file)", "documents-window open routes stationery files through the copy helper");
{
  const { createAppBootVm } = await import("../helpers/app-boot-vm.mjs");
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  vmw.run(`
    const now = "2026-11-20T00:00:00.000Z";
    chatFiles.push({
      id: "pd-stat", projectId: activeProjectId, type: "text", name: "Template", body: "hello body",
      folderId: null, stationery: true, createdAt: now, updatedAt: now,
    });
    isProjectMounted = true;
    const before = chatFiles.length;
    window.AISystem6WindowManager.openWindow("projects");
    renderProjectDisks();
    const item = getProjectRootFinderItems().find((entry) => entry.id === "pd-stat");
    item?.open?.();
    window.__stationeryBefore = before;
  `);
  for (let turn = 0; turn < 120; turn += 1) await Promise.resolve();
  test.assert(
    vmw.run(`chatFiles.length > window.__stationeryBefore`)
      && vmw.run(`chatFiles.some((file) => file.id !== "pd-stat" && file.body === "hello body" && file.stationery !== true)`),
    "Project Disk open routes stationery files through the copy helper",
  );
}
test.assertIncludes(finderObjects, "isStationeryCapableFile", "stationery eligibility has a single policy function");
test.assertIncludes(documentsChat, "withFinderObjects", "the lazy finder-objects module is loaded on first use");

test.finish();
