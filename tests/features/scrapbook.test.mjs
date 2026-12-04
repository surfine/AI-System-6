// Scrapbook keeps user-curated project material. Users can add a blank
// project-scoped scrap directly, without routing through Reader, ClioTalk, or
// another app first.

import { loadIsolatedModule } from "../helpers/isolated-desk-module.mjs";
import { createFeatureTest, read, readAppSurface } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("scrapbook");
const scrapbook = read("app/features/scrapbook.js");
const app = readAppSurface(["app/core/actions.js", "app/features/scrapbook.js"]);
const html = read("index.html");
const responsive = read("styles/60-responsive.css");
const dragDrop = read("app/core/drag-drop.js");

// A picture could only get in through the Clip Picture button, while every
// other surface in the product took a drop. The Question Sheet's photo branch
// is the pattern; this is the same rule one surface over.
test.assertIncludes(
  dragDrop,
  'dropTargetType === "scrap"',
  "Scrapbook is a first-class drop surface for outside pictures"
);
test.assertIncludes(
  dragDrop,
  "return clipPictureToScrapbook(pictures);",
  "and it goes through the same function the Clip Picture button calls"
);
test.assertIncludes(
  html,
  'data-window="scrapbook" data-drop-target="scrap"',
  "the Scrapbook window carries the scrap drop target"
);

test.assertIncludes(app, 'data-action="new-note"', "Scrapbook exposes a direct New Scrap action");

// The book, its stack/filter answer, the empty words, the row preview and the
// batch view run against the booted desk.
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  const data = JSON.parse(await vmw.run(`(() => {
    const newline = String.fromCharCode(10);
    const now = "2026-11-20T00:00:00.000Z";
    scraps.push(
      { id: "a1", projectId: activeProjectId, title: "Alpha", body: ["正文第一行", "", "第二段"].join(newline), tags: ["reader-clip"], source: { title: "來源筆記" }, createdAt: now, updatedAt: now, stack: "sources" },
      { id: "a2", projectId: activeProjectId, title: "Beta", body: "beta body", tags: ["reader-clip"], createdAt: now, updatedAt: now, stack: "sources" },
    );
    window.AISystem6WindowManager.openWindow("scrapbook");
    window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("scrapbook"));
    selectedScrapStack = "all";
    selectedScrapId = "a1";
    selectedScrapIds.clear();
    selectedScrapIds.add("a1");
    renderScraps();
    const withSelection = describeScrapbookAskScope();
    selectedScrapId = null;
    selectedScrapIds.clear();
    const allScraps = describeScrapbookAskScope();
    // One answer: the list and the pager show the same rows under a stack and
    // under a filter.
    selectedScrapStack = "sources";
    renderScraps();
    const stackTicks = document.querySelectorAll("#scrapbook-page-track button").length;
    const stackRows = document.querySelectorAll("#scrap-list > button:not(.scrap-empty-card)").length;
    scrapFilterQuery = "zzz";
    renderScraps();
    const filterTicks = document.querySelectorAll("#scrapbook-page-track button").length;
    const filterRows = document.querySelectorAll("#scrap-list > button:not(.scrap-empty-card)").length;
    const emptyCard = document.querySelector(".scrap-empty-card");
    const filterCopy = emptyCard ? emptyCard.textContent : "";
    scrapFilterQuery = "";
    // A Sources stack with nothing in it says what the filter said.
    const savedScraps = scraps.splice(0, scraps.length);
    selectedScrapStack = "sources";
    renderScraps();
    const sourcesCard = document.querySelector(".scrap-empty-card");
    const sourcesCopy = sourcesCard ? sourcesCard.textContent : "";
    savedScraps.forEach((scrap) => scraps.push(scrap));
    selectedScrapStack = "all";
    selectedScrapId = "a1";
    selectedScrapIds.clear();
    selectedScrapIds.add("a1");
    renderScraps();
    const preview = document.querySelector(".scrap-card-list-stats")?.textContent || "";
    const meta = document.querySelector(".scrap-card-list-meta")?.textContent || "";
    // Two selected: the editor gives way to the batch actions.
    selectedScrapIds.clear();
    selectedScrapIds.add("a1");
    selectedScrapIds.add("a2");
    renderScraps();
    const scrapMode = document.getElementById("scrap-form")?.dataset.scrapMode || "";
    const batchHidden = document.querySelector(".scrap-selection-actions")?.classList.contains("is-hidden");
    return JSON.stringify({
      ready: withSelection.ready, selectedRange: withSelection.range,
      allRange: allScraps.range, expectedSelected: tr("ask_scope_scraps", 1), expectedAll: tr("ask_scope_all_scraps", 2),
      stackTicks, stackRows, filterTicks, filterRows, filterCopy,
      sourcesCopy, expectedFilter: tr("scrap_filter_empty", "zzz"), expectedSources: tr("no_scraps_sources"),
      preview, meta, scrapMode, batchHidden,
    });
  })()`));
  test.assert(data.ready === true && data.selectedRange === data.expectedSelected && data.allRange === data.expectedAll,
    "Scrapbook still derives the clips carried into SideAsk");
  test.assert(data.stackTicks === 2 && data.stackRows === 2 && data.filterTicks === 0 && data.filterRows === 0,
    "the list draws from the same answer as the page rail");
  test.assert(data.filterCopy.includes(data.expectedFilter), "an empty filter result says what was filtered for");
  test.assert(data.sourcesCopy.includes(data.expectedSources), "empty Sources stack uses proposal-aligned copy");
  test.assert(data.preview === "正文第一行" && !data.preview.includes("來源筆記") && data.meta.includes("來源筆記"),
    "the row preview skips section labels and the source line");
  test.assert(data.scrapMode === "multi" && data.batchHidden === false,
    "a multi-selection switches the editor to its batch view");
}
test.assertIncludes(app, 'data-i18n="new_scrap"', "direct Scrapbook creation has a localized visible label");
test.assertIncludes(app, '"new-note": () => createScrap(null, "")', "New Scrap creates a blank project-scoped scrap");
test.assertIncludes(scrapbook, "if (!getActiveProject())", "manual scraps still require a mounted Project Hard Disk");
test.assertIncludes(scrapbook, "source: options.source || null", "manual scraps can exist without a Reader or app source");
test.assertIncludes(html, 'class="visually-hidden" for="scrapbook-question"', "Scrapbook keeps its Ask label accessible without taking a content row");
test.assertIncludes(responsive, ".scrap-list:has(.scrap-empty-card)", "an empty phone Scrapbook gives space back to the editor");
test.assertIncludes(html, '<form id="scrapbook-ask-form" class="ask-bar" data-ask-source="scrapbook">', "Scrapbook asks through the shared ask bar");

// One answer to "which scraps are showing" -- stack, then filter -- for the
// list, the System 6 page rail and the in-place row refresh alike.
const apps = read("styles/50-apps.css");
test.assertIncludes(html, 'id="scrap-filter" class="scrap-filter" type="text" inputmode="search"', "the Scrapbook bar carries a filter field");
test.assertIncludes(html, '<div class="select-wrap select-wrap-inline scrap-stack-wrap"><select id="scrap-stack" class="mini-select"', "the stack chooser is visible again, in the System 6 select harness (owner decision D4)");
test.assertNotIncludes(html, 'data-i18n-aria-label="scrap_stack" hidden', "the stack chooser is no longer hidden");
test.assertIncludes(scrapbook, "(selectedScrapStack === \"all\" || getScrapStack(scrap) === selectedScrapStack) && scrapMatchesFilter(scrap)", "stack and filter narrow the scraps in one place");
{
  const { createContextPanelVm, renderPanel, seedRegistryFile } = await import("../helpers/context-panel-vm.mjs");
  const vmw = await createContextPanelVm();
  seedRegistryFile(vmw, "Notes To Self");
  await renderPanel(vmw);
  const openedBefore = vmw.run('document.querySelector(\'[data-window="teachText"]\')?.classList.contains("is-active") === true');
  vmw.run('Array.from(document.querySelectorAll("#context-panel-list .source-registry-item button")).find((button) => button.textContent === tr("open_source"))?.onclick()');
  await vmw.waitFor(() => vmw.run('document.querySelector(\'[data-window="teachText"]\')?.classList.contains("is-active") === true'));
  test.assert(
    openedBefore === false && vmw.run('document.querySelector(\'[data-window="teachText"]\')?.classList.contains("is-active") === true'),
    "registry Open Source is still the registry row action: the file opens in TeachText",
  );
}
test.assertIncludes(read("app/core/review-sections.js"), "function openRegistrySource", "registry Open Source lives beside openCitationContextItem");

// A row previews what the scrap says, not the source its meta line already names.

// The source is a citation beside its Open Source button, not a field.
test.assertMatches(html, /class="scrap-citation-row">\s*<div id="scrap-source-info" class="source-info-panel scrap-citation">[\s\S]*?id="open-scrap-source"/, "Open Source sits beside the citation it opens");
test.assertIncludes(apps, ".source-info-panel.scrap-citation {\n  display: grid;", "the citation wraps instead of ellipsizing inside an inset frame");

// Actions: Delete apart, Insert last and default, pictures behind one menu.
test.assertMatches(html, /class="button-row scrap-actions">\s*<button class="btn danger" type="button" id="delete-scrap"[\s\S]*id="scrap-picture-menu"[\s\S]*<button class="btn default" type="button" id="insert-scrap"/, "the action row orders Delete, Picture and Insert");
test.assertIncludes(apps, ".scrap-editor .button-row {\n  flex-wrap: wrap;", "the action row wraps instead of pushing the editor out of its column");

// Two or more selected: the batch actions that sat hidden since May come back.
test.assertNotIncludes(html, 'class="scrap-selection-actions" hidden', "batch actions are no longer hidden in the window");
test.assertIncludes(apps, '.scrap-editor[data-scrap-mode="multi"] > .scrap-selection-actions {\n  display: grid;', "the batch view shows the batch actions");


// Clipped pictures. Scrapbook stays curated material the writer chose, so a
// picture is clipped, not generated — and a picture-only clip is told plainly
// that Searcher cannot find it rather than being quietly filled with model
// text. A reading is a proposal until the writer keeps it.
const derivedIndex = read("app/core/derived-index-queue.js");
const enCopy = read("app/data/translations-en.js");
const zhCopy = read("app/data/translations-zh.js");

test.assertIncludes(scrapbook, "images: Array.isArray(options.images)", "a clip can carry pictures");
test.assertIncludes(scrapbook, "const SCRAP_IMAGE_LIMIT = 4", "a clip carries a bounded number of pictures");
test.assertIncludes(scrapbook, "function scrapIsPictureOnly", "a picture-only clip can be recognized");
test.assertIncludes(html, 'id="scrap-unindexed-note"', "the window can say a clip is not searchable");
test.assertIncludes(html, 'data-action="scrapbook-clip-picture"', "a picture is clipped by the writer");
test.assertIncludes(html, 'data-action="scrapbook-keep-reading"', "a reading has to be kept before it is saved");

test.assertIncludes(scrapbook, "scrapReadingProposal = {\n      scrapId: scrap.id,", "a reading is held in memory, not written to the clip");
test.assertIncludes(scrapbook, "function keepScrapReadingProposal", "keeping a reading is a separate, explicit act");
test.assertIncludes(scrapbook, "function discardScrapReadingProposal", "a reading can be thrown away");
test.assertNotIncludes(scrapbook, "scrap.body = result.text", "a reading never lands in the clip on its own");
test.assertIncludes(scrapbook, "imageAttachmentEvidenceMarkdown(", "a kept reading carries where it came from");

test.assertIncludes(
  derivedIndex,
  'const content = String(source?.content || "").trim();',
  "the index still skips a source with no text, so the un-indexed note stays true"
);

test.assertIncludes(enCopy, "scrap_image_unindexed", "English copy explains the un-indexed clip");
test.assertIncludes(zhCopy, "scrap_image_unindexed", "Chinese copy explains the un-indexed clip");
test.assertIncludes(enCopy, "nothing is saved until you keep it", "English copy is explicit that the reading is unsaved");

// A clip is the passage (owner decision D1, 2026-09-25). The helpers run here
// for real, against the old template and against bodies the writer changed.
{
  // The real Scrapbook module, with its desk collaborators replaced by recorders.
  const dirty = [];
  const ctx = (await loadIsolatedModule("app/features/scrapbook.ts")).run({
    scraps: [],
    markDeskDirty: (kind, id) => dirty.push(id),
  }, { window: { AISystem6DeskState: { saveDeskState() {} } } });
  const old = {
    id: "a", source: { type: "reader-clip", title: "未来通车之后", site: "example.com", url: "https://example.com/a", date: "2026-09-01" },
    selectedText: "",
    body: "Selected passage:\n寄回的前一晚，我把硬盘抹掉。\n\n---\nSource: 未来通车之后\nSite: example.com\nURL: https://example.com/a\nDate: 2026-09-01\nTime: 9/1/2026, 10:00 AM\n\nContext before:\n那一年我手上也有一台。\n\nContext after:\n[end of readable text]",
  };
  const edited = { ...old, id: "b", body: old.body + "\n\n我的判断：这是全篇的转折。" };
  const handwritten = { id: "c", source: { type: "reader-note", title: "档案 01" }, selectedText: "「迁移是常态」", body: "来源与日期\n档案 01\n\n判断\n……" };
  test.assert(ctx.migrateMachineClipBodies([old, edited, handwritten]) === 1, "only the untouched template is migrated");
  test.assert(old.body === "寄回的前一晚，我把硬盘抹掉。", "a migrated clip's body is the passage alone");
  test.assert(old.selectedText === old.body && old.context.before === "那一年我手上也有一台。" && old.context.after === "", "the passage and its context move onto the record");
  test.assert(edited.body.includes("我的判断") && edited.body.startsWith("Selected passage:"), "a body the writer added to is left as it is");
  test.assert(handwritten.body.startsWith("来源与日期"), "a hand-written dossier is never touched");
  test.assert(dirty.join() === "a", "only the migrated scrap is written back");
  const outward = ctx.scrapDocumentText(old);
  test.assert(outward.startsWith(old.body) && outward.includes("Source: 未来通车之后") && outward.includes("URL: https://example.com/a"), "the passage leaves the Scrapbook with its source beside it");
  test.assert(ctx.scrapDocumentText(handwritten) === handwritten.body, "a non-clip scrap leaves as written");
  test.assert(ctx.getScrapStack(old) === "sources" && ctx.getScrapStack(handwritten) !== "sources", "a dossier that quotes a passage is still a note, not a clip");
}
for (const [file, label] of [
  ["app/features/reader.js", "Reader"], ["app/features/time-machine.js", "Time Machine"], ["app/features/selection-services.js", "selection services"],
]) {
  test.assertNotMatches(read(file), /"Selected passage:",\n\s+(text|context\.text),/, `${label} clips store the passage, not the old template`);
}
for (const file of ["app/core/context-retrieval.js", "app/core/derived-index-queue.js", "app/core/chat-messages.js", "app/features/export-import.js", "app/features/guest-tools.js"]) {
  test.assertIncludes(read(file), "scrapDocumentText(", `${file} carries a scrap out with its source`);
}
test.assertIncludes(read("app/core/persistence-status.js"), "migrateMachineClipBodies(scraps)", "stored clips are migrated when the desk loads");
test.assertIncludes(read("app/features/export-import.js"), "migrateMachineClipBodies(imported.scraps)", "imported disks are migrated before they are committed");

test.finish();
