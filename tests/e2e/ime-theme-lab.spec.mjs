// Theme Lab IME contract (stack plan P4 pre batch 11, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-theme-lab.spec.mjs   (npm run test:ime runs it with the others)
//
// Theme Lab's typing surfaces are on the tokens panel: the token search field
// (.theme-lab-token-search, in the panel's filter row) and the editable token
// value fields ([data-theme-lab-token-input], one per row of the token table).
// The window draws the era axis, the lineage, the object lab, the token desk
// (table, group chooser, summary), the window and Finder specimens, the icon
// set and the polish boards (render(theme), reached through sync / restore /
// showPanel / attach). In a real browser with a real input method:
//   1. every repaint leaves the search field the same element, unwritten,
//      focused, with text, caret and composition intact (the token table it
//      filters is redrawn beside it);
//   2. the same for a token value field: renderTokenDesk holds the table
//      rewrite while a field in it is composing, and redraws on focusout;
//   3. the language refresh holds the tokens panel rebuild (search field
//      included) while a field in it is composing, likewise.

import { bootApp, dismissGuide, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const lab = () => document.querySelector('[data-window="themeLab"]');
const repaintEveryView = () => {
  const drawn = {};
  const win = document.querySelector('[data-window="themeLab"]');
  const lab = window.AISystem6ThemeLab;
  lab.sync(); drawn.sync = win.innerHTML.length;
  lab.showPanel("tokens"); drawn.showTokens = win.querySelector("[data-theme-lab-token-table]").innerHTML.length;
  lab.restore(); drawn.restore = win.innerHTML.length;
  lab.renderPolishBoards(); drawn.polish = win.innerHTML.length;
  lab.measurePolishBoards(); drawn.measure = 1;
  lab.attach(); drawn.attach = win.innerHTML.length;
  return drawn;
};

await runContract("ime-theme-lab", async (harness) => {
  const { page, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await openWindow(page, "themeLab");
  await page.evaluate(() => window.AISystem6ThemeLab.showPanel("tokens"));
  await page.waitForFunction(() => document.querySelector('[data-window="themeLab"] [data-theme-lab-token-input]'), undefined, { timeout: 15_000 });
  report.check(await page.evaluate(() => !!document.querySelector('[data-window="themeLab"] .theme-lab-token-search')), "the tokens panel shows its search field and token table");

  await composeThroughRepaint(harness, {
    label: "token search",
    locate: () => ({ field: document.querySelector('[data-window="themeLab"] .theme-lab-token-search'), window: document.querySelector('[data-window="themeLab"]') }),
    prepare: () => { document.querySelector('[data-window="themeLab"] .theme-lab-token-search').value = "color"; },
    repaint: repaintEveryView,
  });
  await page.evaluate(() => {
    const field = document.querySelector('[data-window="themeLab"] .theme-lab-token-search');
    field.value = "";
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await composeThroughRepaint(harness, {
    label: "token search, language refresh",
    locate: () => ({ field: document.querySelector('[data-window="themeLab"] .theme-lab-token-search'), window: document.querySelector('[data-window="themeLab"]') }),
    repaint: () => { window.AISystem6ThemeLab.refreshLanguage(); return { refreshLanguage: document.querySelector('[data-window="themeLab"]').innerHTML.length }; },
  });
  await composeThroughRepaint(harness, {
    label: "token value field",
    locate: () => {
      const field = document.querySelector('[data-window="themeLab"] [data-theme-lab-token-input]');
      return field ? { field, window: document.querySelector('[data-window="themeLab"]') } : null;
    },
    repaint: repaintEveryView,
  });
  void lab;
});
