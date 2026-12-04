// The Finder list view's sort-direction button reverses the sorted column, one
// remembered choice per window.
//
// The order itself is compareFinderItemsByMode's: name and kind ascending,
// size and date descending. Reversal flips the sorted array, and the header
// says which direction the column reads in.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("finder-sort-direction");
const projectDisk = read("app/features/project-disk.js");

function readFunction(source, name) {
  // Type stripping leaves padding between the name and its parameter list.
  const found = new RegExp(`function ${name}\\s*\\(`).exec(source);
  const start = found ? found.index : -1;
  if (start < 0) return null;
  // Walk the parameter list's own parentheses, then take the first brace after
  // it as the body: a default parameter such as `reversed = false` or a return
  // type such as `: void` would otherwise be mistaken for the body's start.
  let depth = 0;
  let cursor = source.indexOf("(", start);
  for (; cursor < source.length; cursor += 1) {
    if (source[cursor] === "(") depth += 1;
    if (source[cursor] === ")") {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  const bodyStart = source.indexOf("{", cursor);
  if (bodyStart < 0) return null;
  depth = 0;
  for (cursor = bodyStart; cursor < source.length; cursor += 1) {
    if (source[cursor] === "{") depth += 1;
    if (source[cursor] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, cursor + 1);
    }
  }
  return null;
}

const modeLine = projectDisk.split("\n").find((line) => line.includes("const finderViewModeOrder =")) || "";
const storageKeyLine = projectDisk.split("\n").find((line) => line.includes("const finderSortReversedStorageKey =")) || "";
const sortFunctions = [
  "getFinderItemName",
  "getFinderItemKindLabel",
  "getFinderItemModifiedAt",
  "getFinderItemSizeValue",
  "normalizeFinderViewMode",
  "isFinderListMode",
  "compareFinderItemsByMode",
  "sortFinderItemsForView",
  "finderSortedColumn",
  "finderSortDirection",
  "readFinderSortReversedStore",
  "finderSortReversed",
  "toggleFinderSortReversed",
].map((name) => readFunction(projectDisk, name)).join("\n");

function buildRuntime(store) {
  const values = new Map(Object.entries(store || {}));
  const localStorage = {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, value),
  };
  // The functions run in their own VM context with only the globals they read.
  const context = vm.createContext({ localStorage, currentLanguage: "en", t: (key) => key })
installTrBridge(context);;
  vm.runInContext(`${modeLine}\n${storageKeyLine}\n${sortFunctions}\n`
    + "globalThis.api = { sortFinderItemsForView, compareFinderItemsByMode, normalizeFinderViewMode, "
    + "isFinderListMode, finderSortedColumn, finderSortDirection, finderSortReversed, toggleFinderSortReversed };", context);
  const api = context.api;
  return { ...api, values };
}

test.assert(Boolean(modeLine) && Boolean(readFunction(projectDisk, "sortFinderItemsForView")), "the sort contract reads out of project-disk.js");

const runtime = buildRuntime();

const a = { name: "Apple", modifiedAt: "2024-01-01", sizeValue: 10 };
const b = { name: "banana", modifiedAt: "2025-06-01", sizeValue: 30 };
const c = { name: "Cherry", modifiedAt: "2023-03-01", sizeValue: 20 };
const items = [b, c, a];

test.assert(
  runtime.sortFinderItemsForView(items, "name").map((item) => item.name).join() === "Apple,banana,Cherry",
  "name mode sorts A to Z",
);
test.assert(
  runtime.sortFinderItemsForView(items, "name", true).map((item) => item.name).join() === "Cherry,banana,Apple",
  "name mode reversed sorts Z to A",
);
test.assert(
  runtime.sortFinderItemsForView([...items], "name").map((item) => item.name).join() === "Apple,banana,Cherry",
  "the two-argument call behaves exactly as before",
);

test.assert(
  runtime.sortFinderItemsForView(items, "date").map((item) => item.name).join() === "banana,Apple,Cherry",
  "date mode is newest first",
);
test.assert(
  runtime.sortFinderItemsForView(items, "date", true).map((item) => item.name).join() === "Cherry,Apple,banana",
  "date mode reversed is oldest first",
);

test.assert(
  runtime.sortFinderItemsForView(items, "icon") === items && runtime.sortFinderItemsForView(items, "small-icon", true) === items,
  "icon modes return the list untouched even when reversed",
);

test.assert(
  runtime.finderSortDirection("name", false) === "ascending"
    && runtime.finderSortDirection("date", false) === "descending"
    && runtime.finderSortDirection("name", true) === "descending"
    && runtime.finderSortDirection("date", true) === "ascending",
  "the sorted column reports its direction, and reversal flips it",
);

test.assert(
  ["name", "list", "kind", "size", "date", "icon"].map((mode) => runtime.finderSortedColumn(mode)).join() === "0,0,1,2,3,-1",
  "the sorted column index follows the mode, and icon modes have none",
);

const windows = buildRuntime();
windows.toggleFinderSortReversed("projects");
test.assert(
  windows.values.get("ai-system-6-finder-sort-reversed") === '{"projects":true}'
    && windows.finderSortReversed("projects") === true && windows.finderSortReversed("documents") === false,
  "the reversal is remembered per window",
);
windows.toggleFinderSortReversed("projects");
test.assert(windows.finderSortReversed("projects") === false, "toggling the same window flips it back");
test.assert(
  buildRuntime({ "ai-system-6-finder-sort-reversed": "{not json" }).finderSortReversed("projects") === false,
  "a corrupt stored value reads as not reversed",
);

{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run(`
    const now = "2026-11-20T00:00:00.000Z";
    chatFiles.push(
      { id: "pa", projectId: activeProjectId, type: "text", name: "Alpha.txt", body: "a", folderId: null, createdAt: now, updatedAt: now },
      { id: "pz", projectId: activeProjectId, type: "text", name: "Zulu.txt", body: "z", folderId: null, createdAt: now, updatedAt: now },
    );
    isProjectMounted = true;
    windowViewModes.projects = "name";
    localStorage.setItem("ai-system-6-finder-sort-reversed", JSON.stringify({ projects: false }));
    window.AISystem6WindowManager.openWindow("projects");
    renderProjectDisks();
  `);
  for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
  const projectNamesOf = () => vmw.run(`Array.from(document.querySelectorAll("#project-disk-grid .finder-list-row")).map((el) => {
    const nameCell = el.querySelector(".finder-list-name-cell, .finder-item-label") || el.children[0];
    return String(nameCell?.textContent || "").replace(/\\s+/g, " ").trim();
  }).filter((name) => /Alpha|Zulu/.test(name))`);
  const projectForward = projectNamesOf();
  vmw.run(`toggleFinderSortReversed("projects"); renderProjectDisks();`);
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
  const projectReversed = projectNamesOf();
  test.assert(
    Array.isArray(projectForward) && projectForward.length >= 2
      && Array.isArray(projectReversed) && projectReversed.length >= 2
      && JSON.stringify(projectForward) !== JSON.stringify(projectReversed)
      && vmw.run('!!document.querySelector("#project-disk-grid .finder-list-header")'),
    "renderProjectDisks builds the shared header and sorts by the projects reversal",
  );
}
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run(`
    projects.length = 0;
    projects.push({
      id: "doc-sort", name: "Docs", documentTabs: [], activeDocumentTabIds: {},
      scraps: [], drafts: [], outline: "",
    });
    activeProjectId = "doc-sort"; isProjectMounted = true;
    chatFiles.length = 0;
    chatFolders.length = 0;
    const now = "2026-11-20T00:00:00.000Z";
    chatFiles.push(
      { id: "a", projectId: "doc-sort", type: "text", name: "Alpha.txt", body: "a", folderId: null, createdAt: now, updatedAt: now },
      { id: "z", projectId: "doc-sort", type: "text", name: "Zulu.txt", body: "z", folderId: null, createdAt: now, updatedAt: now },
    );
    selectedFolderId = "all";
    windowViewModes.documents = "name";
    localStorage.setItem("ai-system-6-finder-sort-reversed", JSON.stringify({ documents: false }));
    window.AISystem6WindowManager.openWindow("documents");
    renderDocuments();
  `);
  for (let turn = 0; turn < 100; turn += 1) await Promise.resolve();
  const namesOf = () => vmw.run(`Array.from(document.querySelectorAll("#document-icon-grid .finder-list-row, #document-icon-grid .finder-item")).map((el) => {
    const name = el.dataset.name || el.dataset.id || el.querySelector(".finder-item-name, .finder-list-name, span")?.textContent || "";
    return String(name).trim();
  }).filter(Boolean)`);
  const forward = namesOf();
  vmw.run(`toggleFinderSortReversed("documents"); renderDocuments();`);
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
  const reversed = namesOf();
  test.assert(
    Array.isArray(forward) && forward.length >= 2
      && Array.isArray(reversed) && reversed.length >= 2
      && JSON.stringify(forward) !== JSON.stringify(reversed)
      && JSON.stringify([...forward].reverse()) === JSON.stringify(reversed),
    "renderDocuments builds the shared header and sorts by the documents reversal",
  );
}
{
  // The printed directory carries each window's reversal: print a window, flip its sort direction,
  // print again, and the rows come out in exactly the reverse order. Driven on the booted desk
  // through Print Directory's own entry point, for the three kinds of window it prints from.
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  await vmw.run("AISystem6LazyLoader.ensurePrintDirectoryModule()");
  vmw.run(`
    const now = "2026-11-20T00:00:00.000Z";
    projects.length = 0;
    projects.push({ id: "print-sort", name: "Prints", documentTabs: [], activeDocumentTabIds: {}, scraps: [], drafts: [], outline: "" });
    activeProjectId = "print-sort"; isProjectMounted = true;
    chatFiles.length = 0; chatFolders.length = 0;
    chatFiles.push(
      { id: "pa", projectId: "print-sort", type: "text", name: "Alpha.txt", body: "a", folderId: null, createdAt: now, updatedAt: now },
      { id: "pm", projectId: "print-sort", type: "text", name: "Mike.txt", body: "m", folderId: null, createdAt: now, updatedAt: now },
      { id: "pz", projectId: "print-sort", type: "text", name: "Zulu.txt", body: "z", folderId: null, createdAt: now, updatedAt: now },
    );
    selectedFolderId = "all";
    for (const name of ["documents", "projects", "finder"]) windowViewModes[name] = "name";
    localStorage.setItem("ai-system-6-finder-sort-reversed", JSON.stringify({ documents: false, projects: false, finder: false }));
  `);
  const printed = async (windowName) => {
    vmw.run(`(() => {
      document.querySelectorAll(".window.is-active").forEach((win) => win.classList.remove("is-active"));
      const win = window.AISystem6WindowManager.getWindow(${JSON.stringify(windowName)});
      win.classList.remove("is-hidden");
      win.classList.add("is-active");
      openPrintDirectoryPreview();
    })()`);
    await new Promise((resolve) => setTimeout(resolve, 20));
    return vmw.run('[...document.querySelectorAll("#print-directory-preview table tbody tr")].map((row) => row.children[0].textContent)');
  };
  for (const windowName of ["documents", "projects", "finder"]) {
    const forward = await printed(windowName);
    vmw.run(`toggleFinderSortReversed(${JSON.stringify(windowName)})`);
    const reversed = await printed(windowName);
    test.assert(
      forward.length >= 3 && JSON.stringify([...forward].reverse()) === JSON.stringify(reversed) && JSON.stringify(forward) !== JSON.stringify(reversed),
      `the printed directory carries the ${windowName} window's reversal (${forward.join("|")} -> ${reversed.join("|")})`,
    );
    vmw.run(`toggleFinderSortReversed(${JSON.stringify(windowName)})`);
    test.assert(JSON.stringify(await printed(windowName)) === JSON.stringify(forward), `and flipping ${windowName} back prints the original order`);
  }
}

test.finish();
