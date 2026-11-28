// Scrapbook keeps one curated-item model while historical appearances choose
// the native page rail or a later source-browser projection through tokens.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("scrapbook-era-pager");
const html = read("index.html");
const foundation = read("styles/00-foundation.css");
const apps = read("styles/50-apps.css");
const appearance = read("styles/65-appearance-themes.css");
const aqua = read("styles/67-aqua-appearance.css");
const liquid = read("styles/70-liquid-glass.css");

test.assertIncludes(html, 'class="scrapbook-page-rail is-horizontal"', "Scrapbook carries the native horizontal page rail in stable DOM");

// The pager, its ticks and the commands behind them run against the booted desk.
{
  const { createAppBootVm } = await import("../helpers/app-boot-vm.mjs");
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  const data = JSON.parse(await vmw.run(`(() => {
    const now = "2026-11-20T00:00:00.000Z";
    scraps.push(
      { id: "p1", projectId: activeProjectId, title: "One", body: "alpha", tags: ["a"], createdAt: now, updatedAt: now, stack: "sources" },
      { id: "p2", projectId: activeProjectId, title: "Two", body: "beta", tags: [], createdAt: now, updatedAt: now, stack: "sources", translatedText: "測試" },
    );
    window.AISystem6WindowManager.openWindow("scrapbook");
    window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("scrapbook"));
    selectedScrapStack = "all";
    selectedScrapId = "p1";
    selectedScrapIds.clear();
    selectedScrapIds.add("p1");
    renderScraps();
    const ticks = Array.from(document.querySelectorAll("#scrapbook-page-track button"));
    const ticksAreControls = ticks.length === 2 && ticks.every((tick) => tick.tagName === "BUTTON" && tick.classList.contains("scrapbook-page-tick"));
    const activeThumb = ticks[0].classList.contains("is-active") && !ticks[1].classList.contains("is-active");
    const pressed = ticks.map((tick) => tick.getAttribute("aria-pressed"));
    const beforeMove = document.getElementById("scrapbook-page-position")?.textContent;
    const prevFirst = scrapbookCommandAvailability("scrapbook-page-previous");
    const nextFirst = scrapbookCommandAvailability("scrapbook-page-next");
    moveScrapbookPage(1);
    const afterMove = document.getElementById("scrapbook-page-position")?.textContent;
    const movedSelection = selectedScrapId;
    // One plain tick click selects that page; adding a modifier toggles the
    // other scrap into the multi-selection, exactly like a list row.
    const afterTicks = Array.from(document.querySelectorAll("#scrapbook-page-track button"));
    afterTicks[0].dispatchEvent({ type: "click", metaKey: true, target: afterTicks[0] });
    const multiClasses = Array.from(document.querySelectorAll("#scrapbook-page-track button")).map((tick) => tick.classList.contains("is-multi-selected"));
    const multiSelection = Array.from(selectedScrapIds).sort().join(",");
    const sendWithSelection = scrapbookCommandAvailability("scrapbook-send-question");
    // A stack with nothing to show leaves no selection to act on.
    selectedScrapStack = "returns";
    renderScraps();
    const sendWithout = scrapbookCommandAvailability("scrapbook-send-question");
    selectedScrapStack = "all";
    selectedScrapId = "p1";
    selectedScrapIds.clear();
    selectedScrapIds.add("p1");
    renderScraps();
    const bilingualWithout = scrapbookCommandAvailability("scrapbook-export-bilingual");
    selectedScrapId = "p2";
    selectedScrapIds.clear();
    selectedScrapIds.add("p2");
    renderScraps();
    const bilingualWith = scrapbookCommandAvailability("scrapbook-export-bilingual");
    return JSON.stringify({
      ticksAreControls, activeThumb, pressed, beforeMove, afterMove, movedSelection,
      prevFirst, nextFirst, multiClasses, multiSelection, sendWithSelection, sendWithout,
      bilingualWithout, bilingualWith,
      hasPrevCommand: window.AISystem6Runtime.hasCommand("scrapbook-page-previous"),
      hasNextCommand: window.AISystem6Runtime.hasCommand("scrapbook-page-next"),
    });
  })()`));
  test.assert(data.beforeMove === "1 / 2" && data.afterMove === "2 / 2" && data.movedSelection === "p2",
    "one selection model drives both page and list projections");
  test.assert(data.ticksAreControls === true, "each page tick is a real control, not decoration");
  test.assert(data.activeThumb === true, "the native thumb position is derived without inline layout");
  test.assert(JSON.stringify(data.multiClasses) === JSON.stringify([true, true]) && data.multiSelection === "p1,p2",
    "ticks show multi-selection membership");
  test.assert(JSON.stringify(data.pressed) === JSON.stringify(["true", "false"]), "tick selection state is announced");
  test.assert(data.hasPrevCommand === true && data.hasNextCommand === true,
    "the page arrows use the shared runtime command list");
  test.assert(data.sendWithSelection.available === true && data.sendWithout.available === false,
    "the Scrap menu reads the real selection, not a hidden button's mirrored state");
  test.assert(data.bilingualWithout.available === false && data.bilingualWith.available === true,
    "bilingual export is available exactly when a selected scrap has a translation");
}
test.assertIncludes(html, 'class="window-frame-arrow is-left"', "the previous control reuses the native stepped window-frame arrow");
test.assertIncludes(html, 'id="scrapbook-page-position">0 / 0</output>', "the page receipt starts with an honest empty count");
test.assertIncludes(foundation, "--scrapbook-list-display: none;", "Classic defaults to the native single-item projection");
test.assertIncludes(foundation, "--scrapbook-pager-display: grid;", "Classic reveals the page rail");
test.assertIncludes(apps, "display: var(--scrapbook-pager-display);", "the base recipe consumes the era projection token");
test.assertIncludes(aqua, "--scrap-list-item-selected-bg: linear-gradient(#73baff, #2778d8);", "Jaguar supplies its Aqua list selection");
test.assertIncludes(aqua, "--scrap-list-item-selected-bg: var(--sidebar-selection-bg);", "Snow Leopard reuses the measured source-list selection");
test.assertIncludes(appearance, "--scrapbook-pager-display: none;", "Yosemite keeps a flat list browser");
test.assertIncludes(liquid, "--scrapbook-list-display: block;", "Liquid Glass preserves its existing split browser");
test.assertNotMatches(appearance, /body\[data-(?:theme|lineage~)="(?:platinum|yosemite)"\][^{]*(?:scrapbook-pane|scrapbook-pager|scrap-list)/, "appearance themes remain token-only for Scrapbook roles");
test.assertNotMatches(aqua, /body\[data-(?:theme|lineage~|theme-family)="(?:aqua|snow-leopard)"\][^{]*(?:scrapbook-pane|scrapbook-pager|scrap-list)/, "Aqua-family themes remain token-only for Scrapbook roles");

test.finish();
