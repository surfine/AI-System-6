// The Finder row vocabulary lives once in app/shared/finder-rows.js. This
// contract executes the real module against stubbed selection state for the
// grammar invariants the six builders depend on, and pins that the Project
// Hard Disk and Documents windows actually consume it instead of growing a
// seventh copy.

import { loadDeskScripts } from "../helpers/desk-source.mjs"; // first: it and the harness import each other
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import vm from "node:vm";
import { windowSource } from "../helpers/desk-source.mjs";

const test = createFeatureTest("finder-rows");

// The module's own imports (the selection state, the select-then-open hint) are globals of this
// world; the stubbed selection state is what the grammar is asked against.
const hints = [];
const world = vm.createContext({
  selectedProjectRootItemId: "root-1",
  selectedDocumentFolderId: "folder-1",
  selectedChatFileId: "file-1",
  selectedProjectReferenceId: "ref-1",
  selectedDocumentItemKeys: new Set(["folder:folder-2", "file:file-2", "projectReference:ref-2"]),
  documentSelectionKey: (type, id) => type + ":" + id,
  // Coarse pointer: the fine-pointer media query reports unmatched.
  window: { matchMedia: () => ({ matches: false }) },
  revealSelectOpenTapHint: (el, options) => hints.push({ el, options }),
});
await loadDeskScripts(world, ["app/shared/finder-rows.js"]);
const api = world;

const { finderItemShape, finderItemSelected, stampFinderItemDataset, finderTapSelect, finderCoarsePointer, finderPrecisePointer } = api;

test.assert(finderCoarsePointer() === true && finderPrecisePointer() === false, "with the fine-pointer query unmatched, the surface is coarse, not precise");

test.assert(finderItemShape({ type: "finder-root" }).isSystem, "finder-root is the system shape");
const folderShape = finderItemShape({ type: "folder" });
test.assert(folderShape.isFolder && folderShape.selectionType === "folder" && folderShape.dragType === "document-folder", "a folder selects and drags as document-folder");
const refShape = finderItemShape({ type: "projectReference" });
test.assert(refShape.isReference && refShape.selectionType === "projectReference" && refShape.isFile === false, "a project reference is its own selection type, not a file");

test.assert(finderItemSelected({ id: "root-1" }, finderItemShape({ type: "finder-root" })), "system selection reads the root slot");
test.assert(finderItemSelected({ id: "folder-1" }, folderShape), "a folder is selected through its primary slot");
test.assert(finderItemSelected({ id: "folder-2" }, folderShape), "and through multi-select membership");
test.assert(!finderItemSelected({ id: "folder-9" }, folderShape), "an unrelated folder is not selected");

const el = { dataset: {} };
stampFinderItemDataset(el, { id: "f1", projectId: "p1" }, folderShape);
test.assert(
  el.dataset.dragType === "document-folder" && el.dataset.dropTarget === "document-folder"
    && el.dataset.documentItemType === "folder" && el.dataset.documentItemId === "f1" && el.dataset.folderId === "f1",
  "a folder row carries the full drag/drop/selection dataset",
);
const fileEl = { dataset: {} };
stampFinderItemDataset(fileEl, { id: "f2", projectId: "p1" }, finderItemShape({ type: "chat" }));
test.assert(fileEl.dataset.dragType === "file" && fileEl.dataset.dropTarget === undefined && !fileEl.dataset.folderId, "a file row drags but is not a drop target");
const sysEl = { dataset: {} };
stampFinderItemDataset(sysEl, { id: "root-1" }, finderItemShape({ type: "finder-root" }));
test.assert(sysEl.dataset.projectRootId === "root-1" && !sysEl.dataset.dragType, "a system root stamps only its root id");

// The tap grammar: coarse pointer + already selected + no modifier opens;
// anything else selects. The stub window is coarse (matchMedia reports the
// fine-pointer media query as unmatched).
const opens = [];
const selects = [];
const row = { dataset: {} };
const plain = { metaKey: false, ctrlKey: false, shiftKey: false, detail: 1 };
finderTapSelect(plain, row, { alreadySelected: true, onOpen: () => opens.push("plain"), onSelect: () => selects.push("plain") });
finderTapSelect({ metaKey: true, ctrlKey: false, shiftKey: false, detail: 1 }, row, { alreadySelected: true, onOpen: () => opens.push("mod"), onSelect: () => selects.push("mod") });
finderTapSelect({ metaKey: false, ctrlKey: false, shiftKey: false, detail: 1 }, row, { alreadySelected: false, onOpen: () => opens.push("fresh"), onSelect: () => selects.push("fresh") });
test.assert(opens.join(",") === "plain", "only a plain tap on the already-selected item opens (touch double-click)");
test.assert(selects.join(",") === "mod,fresh", "everything else routes through the window's selection");
test.assert(hints.length === 1, "only the plain tap that selected gets the select-then-open hint");

// And the vocabulary is really consumed: the manifest ships the module eager,
// and both windows' builders call it instead of re-spelling the grammar.
test.assert(read("tooling/runtime-manifest.mjs").includes('"app/shared/finder-rows.js"'), "the manifest ships finder-rows eager with its consumers");
for (const [file, uses] of [["apps/desktop/app/windows/windows/documents/window.ts", 4], ["apps/desktop/app/windows/windows/project-disk/window.ts", 2]]) {
  test.assert(
    (read(file).match(/finderTapSelect\(/g) || []).length >= uses,
    `${file} routes its rows through the shared tap grammar`,
  );
}
// The desk-wide pointer question has one home too: the live Finder-grammar
// consumers route through the helpers instead of spelling matchMedia inline.
// The File Floppy asks the shared pointer question: a coarse second tap opens
// the selected file, a fine pointer's click only selects.
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  // stubbableExports: the one stand-in is the file opener (an exported function of the Finder module).
  const vmw = await createAppBoot({ stubbableExports: true });
  await vmw.settleBoot();
  vmw.run(`
    isProjectMounted = true;
    mountedTextDisk.projectId = activeProjectId;
    mountedTextDisk.files = ["Notes.txt"];
    ragChunks.push({ projectId: activeProjectId, text: "chunk", source: "Notes.txt" });
    window.__opened = [];
    window.__realOpenMounted = openMountedTextFile;
    openMountedTextFile = (name) => { window.__opened.push(name); };
    renderMountedTextDisk();
  `);
  for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
  const tap = 'textDiskGridEl.querySelectorAll(".finder-item")[0]';
  vmw.run('window.matchMedia = (query) => ({ matches: false, addEventListener() {}, removeEventListener() {}, media: query });');
  vmw.run(`(${tap}).dispatchEvent({ type: "click", target: ${tap}, detail: 1 })`);
  for (let turn = 0; turn < 60; turn += 1) await Promise.resolve();
  vmw.run(`(${tap}).dispatchEvent({ type: "click", target: ${tap}, detail: 1 })`);
  for (let turn = 0; turn < 60; turn += 1) await Promise.resolve();
  test.assert(JSON.stringify(vmw.run("window.__opened")) === JSON.stringify(["Notes.txt"]), "File Floppy: a coarse second tap opens the selected file");
  vmw.run("openMountedTextFile = window.__realOpenMounted;");

  // A fine pointer's second click only selects; it must not open the file.
  const fine = await createAppBoot({ stubbableExports: true });
  await fine.settleBoot();
  fine.run(`
    isProjectMounted = true;
    mountedTextDisk.projectId = activeProjectId;
    mountedTextDisk.files = ["Notes.txt"];
    ragChunks.push({ projectId: activeProjectId, text: "chunk", source: "Notes.txt" });
    window.__opened = [];
    openMountedTextFile = (name) => { window.__opened.push(name); };
    renderMountedTextDisk();
  `);
  for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
  const fineTap = 'textDiskGridEl.querySelectorAll(".finder-item")[0]';
  fine.run('window.matchMedia = (query) => ({ matches: true, addEventListener() {}, removeEventListener() {}, media: query });');
  fine.run(`(${fineTap}).dispatchEvent({ type: "click", target: ${fineTap}, detail: 1 })`);
  for (let turn = 0; turn < 60; turn += 1) await Promise.resolve();
  fine.run(`(${fineTap}).dispatchEvent({ type: "click", target: ${fineTap}, detail: 1 })`);
  for (let turn = 0; turn < 60; turn += 1) await Promise.resolve();
  test.assert(
    JSON.stringify(fine.run("window.__opened")) === "[]" && fine.run("selectedMountedFile") === "Notes.txt",
    "File Floppy: a fine pointer's second click does not open the file",
  );
}
// export-import.js's Project CD rows moved into the Project CD window (M4),
// which asks the same question through the shared tap grammar (finderTapSelect).
const sourceOf = (file) => (file.startsWith("app/windows/") ? windowSource(file) : read(file));
for (const file of ["app/core/wireup.js", "app/core/finder-drag.js", "app/windows/project-cd.js"]) {
  test.assert(
    /finder(Coarse|Precise)Pointer\(|finderTapSelect\(/.test(sourceOf(file)),
    `${file} asks the shared pointer helpers`,
  );
  test.assert(
    !sourceOf(file).includes('(hover: hover) and (pointer: fine)'),
    `${file} no longer spells the media query inline`,
  );
}

// The Searcher asks the shared pointer question: a coarse tap on the
// already-selected result opens it, and a fine pointer's click only selects.
{
  const { createFindPathVm, seedResults } = await import("../helpers/find-path-vm.mjs");
  const vmw = await createFindPathVm();
  seedResults(vmw, [{ title: "R", url: "https://x.test/1", site: "x.test", snippet: "s" }], { selected: 0 });
  const urlInput = 'document.getElementById("reader-url-input")';
  vmw.run('window.matchMedia = (query) => ({ matches: false, addEventListener() {}, removeEventListener() {}, media: query });');
  vmw.run('findPathResultsEl.dispatchEvent({ type: "click", target: document.querySelector(".find-path-result"), detail: 1 })');
  await vmw.waitFor(() => vmw.run(`${urlInput}?.value === "https://x.test/1"`), { tries: 300 });
  test.assert(vmw.run(`${urlInput}?.value`) === "https://x.test/1", "Searcher: a coarse tap on the selected result opens it");
  vmw.run(`${urlInput}.value = ""; window.matchMedia = (query) => ({ matches: true, addEventListener() {}, removeEventListener() {}, media: query });`);
  vmw.run('findPathResultsEl.dispatchEvent({ type: "click", target: document.querySelector(".find-path-result"), detail: 1 })');
  for (let turn = 0; turn < 50; turn += 1) await Promise.resolve();
  test.assert(vmw.run(`${urlInput}?.value`) === "", "Searcher: a fine pointer's click selects without opening");
}

// Find File asks the shared pointer question: a coarse second tap on the
// selected hit opens it, and a fine pointer's click only selects.
{
  const { createFindFileVm, searchDesk, seedProject } = await import("../helpers/find-file-vm.mjs");
  const vmw = await createFindFileVm();
  seedProject(vmw, "Zebra Notes");
  await searchDesk(vmw, "zebra");
  vmw.run('window.matchMedia = (query) => ({ matches: false, addEventListener() {}, removeEventListener() {}, media: query });');
  const tap = 'findFileResultsEl.querySelectorAll(".find-file-result")[0]';
  vmw.run(`(${tap}).dispatchEvent({ type: "click", target: ${tap}, detail: 1 })`);
  vmw.run(`(${tap}).dispatchEvent({ type: "click", target: ${tap}, detail: 1 })`);
  await vmw.waitFor(() => vmw.run('document.querySelector(".window.is-active")?.dataset.window === "projects"'), { tries: 300 });
  test.assert(vmw.run('document.querySelector(".window.is-active")?.dataset.window') === "projects", "Find File: a coarse second tap opens the selected hit");
  // A fresh desk: the coarse case above opened Project Hard Disk, so this one
  // needs a tree where nothing is open yet.
  const fine = await createFindFileVm();
  seedProject(fine, "Zebra Notes");
  await searchDesk(fine, "zebra");
  fine.run('window.matchMedia = (query) => ({ matches: true, addEventListener() {}, removeEventListener() {}, media: query });');
  fine.run(`(${tap}).dispatchEvent({ type: "click", target: ${tap}, detail: 1 })`);
  for (let turn = 0; turn < 200; turn += 1) await Promise.resolve();
  test.assert(
    fine.run('getSelectedFindFileResult()?.name') === "Zebra Notes"
      && fine.run('!window.AISystem6WindowManager.getWindow("projects") || window.AISystem6WindowManager.getWindow("projects").classList.contains("is-hidden")'),
    "Find File: a fine pointer's click selects without opening",
  );
}

test.finish();
