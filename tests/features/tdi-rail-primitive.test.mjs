// Sidebar tier 2: the tdi-rail (Reader / TeachText / DocMap / Time Machine's
// shared vertical tab strip) is promoted to a documented, first-class
// primitive. This pins the promotion itself -- one builder every consumer
// already shares, a real section-heading capability, and the three selection
// states (selected-and-focused, selected-but-window-unfocused, hover/pressed)
// answered by every appearance -- separately from tdi-document-stack.test.mjs,
// which already pins the compact-stack projection these functions share.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("tdi-rail-primitive");
const projectDisk = read("app/features/project-disk.js");
const foundation = read("styles/00-foundation.css");
const railStyles = read("styles/20-reader-docmap.css");
const platinum = read("styles/65-appearance-themes.css");
const aqua = read("styles/67-aqua-appearance.css");
const liquid = read("styles/70-liquid-glass.css");

// The primitive is discoverable, the way its siblings are.
test.assertIncludes(projectDisk, "window.AISystem6TdiRail = Object.freeze({", "tdi-rail is a documented primitive, named like window.AISystem6WindowFrameBar and window.AISystem6FinderList");
test.assertIncludes(projectDisk, "render: renderTdiTabStrip", "the primitive's render() is the same function every consumer already calls -- no second implementation");
test.assertIncludes(projectDisk, "renderCompactStack: renderTdiDocumentStack", "the primitive also names the narrow-window projection of the same state");

// No consumer keeps a private copy of row markup.
// Reader / TeachText: behaviour in reader.test.mjs / teachtext.test.mjs (+ grouping VM below).
for (const [file, label] of [
  [read("packages/desk-islands/src/windows/doc-map/window.ts"), "DocMap"],
  [read("packages/desk-islands/src/windows/time-machine/window.ts"), "Time Machine"],
]) {
  test.assertIncludes(file, "renderTdiTabStrip(", `${label} renders its rail through the one shared builder`);
}

// Section headings: an optional capability of the builder, exercised where
// the app already models a real grouping (TeachText's Manuscript vs. its
// Section Drafts) rather than invented for windows with nothing to group.
test.assertIncludes(projectDisk, "groupFor = null,", "renderTdiTabStrip accepts an optional group key per row");
test.assertIncludes(projectDisk, "groupLabelFor = (group) => group,", "renderTdiTabStrip accepts a label for each group key");
// The rows are drawn by the tdiTabs Preact island; run the shared builder and
// read what it drew.
{
  const { createAppBootVm } = await import("../helpers/app-boot-vm.mjs");
  const h = createAppBootVm();
  await h.run("AISystem6LazyLoader.ensureDeskIslandsModule()");
  h.run(`
    window.__rail = document.createElement("div");
    window.__rail.className = "tdi-tabs";
    document.querySelector(".desktop").append(window.__rail);
    renderTdiTabStrip(window.__rail, [
      { id: "m", title: "Manuscript", role: "manuscript" },
      { id: "d1", title: "First", role: "scratch_file" },
      { id: "d2", title: "Second", role: "scratch_file" },
    ], {
      activeId: "d1",
      groupFor: (tab) => (tab.role === "manuscript" ? "manuscript" : "scratch"),
      groupLabelFor: (group) => (group === "manuscript" ? "Manuscript" : "Section Drafts"),
      closableFor: (tab) => tab.id !== "m",
      onMove: () => {},
    });
  `);
  const rail = h.run("window.__rail");
  const rows = rail.children;
  const headings = rows.filter((row) => row.classList.contains("tdi-tabs-heading"));
  test.assert(
    headings.map((row) => row.textContent).join("|") === "Manuscript|Section Drafts"
      && rows.indexOf(headings[0]) === 0 && rows.indexOf(headings[1]) === 2,
    "a group boundary renders as a real heading row inside the rail",
  );
  test.assert(
    headings.every((row) => row.tagName === "DIV" && row.getAttribute("role") === "presentation" && !row.getAttribute("tabindex")),
    "the heading is not itself a focusable or interactive row",
  );
  const wraps = rows.filter((row) => row.classList.contains("tdi-tab-wrap"));
  test.assert(
    wraps.length === 3 && wraps.every((wrap) => (wrap.draggable === true || wrap.getAttribute("draggable") === "true") && wrap.children[0].classList.contains("tdi-tab") && wrap.children[1].classList.contains("tdi-tab-close")),
    "each tab is a draggable wrap holding its tab and its close box",
  );
  test.assert(
    wraps[1].classList.contains("is-active") && wraps[1].children[0].classList.contains("is-active") && !wraps[0].classList.contains("is-active"),
    "the open document's row reads as active",
  );
  const mClose = wraps[0].children[1];
  test.assert(
    mClose.getAttribute("aria-disabled") === "true" && mClose.dataset.balloonHelpDisabled === "balloon_last_tab_keeps_open"
      && wraps[1].children[1].getAttribute("aria-disabled") === null,
    "a tab that cannot close has a gray close box that can still say why",
  );
  test.assert(rail.dataset.tabCount === "3" && !rail.classList.contains("is-hidden"), "the rail keeps its own count and visibility");
}
{
  const { createAppBootVm } = await import("../helpers/app-boot-vm.mjs");
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "rail-p", name: "R", documentTabs: [], activeDocumentTabIds: {} });
    activeProjectId = "rail-p";
    isProjectMounted = true;
    openTeachTextManuscriptWindow({ focus: true });
    upsertDocumentTab("teachText", "scratch_file", { title: "Scratch One" });
    renderTeachTextTabs();
  `);
  const groups = vmw.run(`(() => {
    const rail = document.getElementById("teachtext-tabs");
    const headings = [...(rail?.querySelectorAll(".tdi-tabs-heading") || [])].map((el) => el.textContent);
    return headings;
  })()`);
  test.assert(
    groups.includes(vmw.run('tr("section_drafts")'))
      || groups.includes(vmw.run('tr("document_role_manuscript")'))
      || groups.some((g) => /section|manuscript|稿|草稿/i.test(String(g))),
    "TeachText groups its rail by the Manuscript/Section-Drafts distinction it already models",
  );
  test.assert(
    groups.includes(vmw.run('tr("section_drafts")'))
      || groups.includes(vmw.run('tr("document_role_manuscript")')),
    "TeachText's group headings reuse the product's own Manuscript / Section Drafts vocabulary, not new copy",
  );
}

// The three selection states live once, in the shared base recipe, not per
// consumer and not per era as a structural rule -- only as tokens.
test.assertIncludes(railStyles, ".window:not(.is-active) .tdi-tab.is-active {", "state 2 (selected, window not frontmost) reuses the product's existing .window:not(.is-active) convention");
test.assertIncludes(railStyles, ".tdi-tab:not(.is-active):hover {", "state 3 covers hover on a row that is not the open document");
test.assertIncludes(railStyles, ".tdi-tab:not(.is-active):active {", "state 3 also covers the pressed instant, with its own token pair so an era with no hover concept can still show a real press");
test.assertIncludes(railStyles, ".tdi-tabs-heading {", "the heading element has one base recipe");
test.assertNotIncludes(railStyles, "!important", "the promoted rail does not add cascade debt");

// Every appearance answers the new tokens explicitly (era-completeness
// ratchet) rather than silently falling back to the System 6 default for a
// state the gate cannot see is wrong in a translucent or flat era.
for (const [file, label] of [[platinum, "platinum"], [aqua, "aqua (+snow-leopard)"], [liquid, "liquid-glass"]]) {
  test.assertIncludes(file, "--tdi-tab-active-unfocused-bg:", `${label} answers the selected-but-window-unfocused background`);
  test.assertIncludes(file, "--tdi-tab-hover-bg:", `${label} answers the hover background`);
  test.assertIncludes(file, "--tdi-tab-pressed-bg:", `${label} answers the pressed background`);
  test.assertIncludes(file, "--tdi-tabs-heading-fg:", `${label} answers the section-heading text color`);
}

// Platinum's own hard rule (System 7/8/9 had no hover on a mouse-only Mac):
// the hover pair must equal the idle tab exactly, while press stays real.
test.assertIncludes(platinum, "--tdi-tab-hover-bg: #eeeeee;", "Platinum's hover token equals its idle --tdi-tab-bg -- a deliberate no-op, not a missing state");
test.assertIncludes(platinum, "--tdi-tab-pressed-bg: #666666;", "Platinum still shows real feedback on the pressed instant, matching --btn-active-bg");

// Snow Leopard's own selection ramp already carried an unfocused and an
// inactive gradient that nothing consumed before this lane.
test.assertIncludes(aqua, "--tdi-tab-active-unfocused-bg: var(--sidebar-selection-bg-inactive);", "Snow Leopard's selected-but-unfocused tab finally reads --sidebar-selection-bg-inactive");
test.assertIncludes(aqua, "--tdi-tab-hover-bg: var(--sidebar-selection-bg-unfocused);", "Snow Leopard's hover state finally reads --sidebar-selection-bg-unfocused, declared with the rest of the source-list ramp but unused until now");

// Foundation carries the one default set every era's tokens override.
test.assertIncludes(foundation, "--tdi-tab-active-unfocused-bg:", "the System 6 baseline answers the unfocused-selection token (era baseline is exempt from the coverage gate, not from having a default)");
test.assertIncludes(foundation, "--tdi-tab-hover-bg:", "the System 6 baseline answers the hover token");
test.assertIncludes(foundation, "--tdi-tab-pressed-bg:", "the System 6 baseline answers the pressed token");
test.assertIncludes(foundation, "--tdi-tabs-heading-fg:", "the System 6 baseline answers the section-heading token");

test.finish();
