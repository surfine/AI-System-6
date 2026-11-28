// Searcher era result table: one DOM, six appearances. The header row and
// the rank-mapped relevance bar always render; base CSS carries the whole
// recipe on --find-path-* tokens, and the era theme blocks only assign
// token values (the child-appearance gate forbids app selectors there).
// Platinum, Aqua, and Snow Leopard show the header; only Platinum + Aqua
// draw the relevance column (product decision, 2026-08-11). Snow Leopard
// instead moves the query row onto toolbar material and drops the
// relevance column through the two-column template.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("searcher-era-table");
// The Searcher window moved to TypeScript (stack plan P3).
const foundation = read("styles/00-foundation.css");
// The base recipe moved with the lazy Searcher sheet (owner decision D5).
const windowsCss = read("styles/24-searcher.css");
const platinumCss = read("styles/65-appearance-themes.css");
const aquaCss = read("styles/67-aqua-appearance.css");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

// The era table, run through the desk: one shared header row, and relevance
// as a rank-mapped custom property with the shared element.
{
  const { createFindPathVm, seedResults } = await import("../helpers/find-path-vm.mjs");
  const vmw = await createFindPathVm();
  seedResults(vmw, [
    { title: "One", url: "https://one.test/1", site: "one.test", snippet: "first" },
    { title: "Two", url: "https://two.test/2", site: "two.test", snippet: "second" },
  ]);
  test.assert(
    vmw.run('document.querySelectorAll(".find-path-results-header").length === 1')
      && vmw.run('Array.from(document.querySelector(".find-path-results-header").children).map((child) => child.textContent).join("|")')
        === [vmw.run('tr("searcher_column_name")'), vmw.run('tr("searcher_column_relevance")'), vmw.run('tr("searcher_column_site")')].join("|"),
    "Searcher renders one shared column-header row",
  );
  test.assert(
    vmw.run('document.querySelector(".find-path-results-header").getAttribute("aria-hidden")') === "true",
    "the era header stays decorative for screen readers",
  );
  test.assert(
    vmw.run('Array.from(document.querySelectorAll(".find-path-result")).map((row) => row.style.getPropertyValue("--find-path-relevance")).join(",")') === "96%,89%",
    "relevance is a rank-mapped custom property, not per-era markup",
  );
  test.assert(
    vmw.run('Array.from(document.querySelectorAll(".find-path-result")).every((row) => row.querySelector(".find-path-result-relevance")?.getAttribute("aria-hidden") === "true")'),
    "each result carries the shared relevance element",
  );
}

test.assertIncludes(foundation, "--find-path-header-display: none;", "Classic hides the header through the default token");
test.assertIncludes(foundation, "--find-path-relevance-display: none;", "Classic hides the relevance bar through the default token");
test.assertIncludes(windowsCss, "display: var(--find-path-header-display);", "base CSS gates the header on the display token");
test.assertIncludes(windowsCss, "display: var(--find-path-result-display, flex);", "result rows switch to the era grid only by token");
test.assertIncludes(windowsCss, "padding: var(--find-path-result-padding);", "result row padding is a token so eras can densify rows");
test.assertIncludes(windowsCss, "currentColor 0 var(--find-path-relevance, 0%)", "the relevance bar paints with currentColor so selection inversion keeps it visible");
test.assertIncludes(windowsCss, ":where(:nth-child(even of .find-path-result))", "zebra striping stays low-specificity so hover and selection win");

// Era blocks assign tokens only; no app selector may appear under a theme
// scope (child-appearance budget is zero).
test.assertNotMatches(platinumCss, /\[data-(?:theme|lineage~)="platinum"\] \.find-path/, "Platinum carries the Searcher table through tokens, not app selectors");
test.assertNotIncludes(aquaCss, '.find-path', "the Aqua branch carries the Searcher table through tokens, not app selectors");
test.assertIncludes(platinumCss, "--find-path-relevance-display: block;", "Platinum turns the Sherlock relevance column on");
test.assertIncludes(aquaCss, "--find-path-result-even-bg: #edf3fe;", "Aqua zebra-stripes the result rows");
test.assertIncludes(aquaCss, "--find-path-relevance-radius: 999px;", "Aqua rounds the relevance bar");
test.assertIncludes(aquaCss, "--find-path-query-bg: var(--search-field-background, var(--field-bg));", "Aqua swaps the query field to its measured search-field recipe");
test.assertIncludes(aquaCss, "--find-path-table-columns: minmax(0, 1fr) minmax(0, 36%);", "Snow Leopard drops the relevance column via the template");
test.assertIncludes(aquaCss, "--find-path-query-row-bg: var(--toolbar-bg);", "Snow Leopard lifts the query row onto toolbar material");

for (const key of ["searcher_column_name", "searcher_column_relevance", "searcher_column_site"]) {
  test.assertIncludes(en, `${key}:`, `English includes ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese includes ${key}`);
}

test.finish();
