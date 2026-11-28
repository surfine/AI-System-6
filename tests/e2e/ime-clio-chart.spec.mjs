// ClioChart IME contract (stack plan P4 pre batch 11, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-clio-chart.spec.mjs   (npm run test:ime runs it with the others)
//
// ClioChart's typing surfaces exist during an edit session:
//   - the cell, header-rename and row-label-rename field
//     (input.clio-chart-cell-input written into the td/th by startClioChartEdit);
//   - the source textarea (textarea.clio-chart-source) while the projection
//     is "source".
// The window draws the grid (renderClioChartGrid), the projection view
// (bars, matrix, trace, spatial grid, scores, compare, source), the reading
// panel and the menus. In a real browser with a real input method:
//   1. repainting the views beside a surface (every other projection, the
//      reading, the menus; the grid beside the source text) leaves it the same
//      element, unwritten, focused, with text, caret and composition intact;
//   2. repainting the view that holds the surface does the same: the grid is
//      not rewritten under an open cell/header/label field (renderClioChartGrid
//      leaves it to the commit), and renderClioChartSource keeps a source
//      textarea that already holds the text (both were RED until P4 pre
//      batch 11's fixes).

import { bootApp, dismissGuide, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const TABLE = ["| 城市 | 人口 | 面积 |", "| --- | --- | --- |", "| 甲 | 12 | 30 |", "| 乙 | 8 | 45 |", "| 丙 | 20 | 15 |"].join("\n");

const locateCellInput = () => {
  const field = document.querySelector("#clio-chart-grid input.clio-chart-cell-input");
  return field ? { field, window: document.querySelector('[data-window="clioChart"]') } : null;
};
const locateSource = () => {
  const field = document.querySelector("#clio-chart-view textarea.clio-chart-source");
  return field ? { field, window: document.querySelector('[data-window="clioChart"]') } : null;
};

const besideRepaint = () => {
  const drawn = {};
  const view = document.querySelector("#clio-chart-view");
  for (const projection of ["matrix", "trace", "grid", "score", "compare", "bars"]) {
    window.AISystem6ClioChart.setProjection(projection);
    drawn[projection] = view.innerHTML.length;
  }
  renderClioChartView(); drawn.view = view.innerHTML.length;
  renderClioChartReading(); drawn.reading = document.querySelector('[data-window="clioChart"]').innerHTML.length;
  updateMenuState(); drawn.menus = document.querySelector('[data-window="clioChart"]').innerHTML.length;
  return drawn;
};
const gridRepaint = async () => {
  const drawn = {};
  renderClioChart(); drawn.chart = document.querySelector("#clio-chart-grid").innerHTML.length;
  await window.AISystem6WindowManager.openWindow("clioChart"); drawn.reattached = document.querySelector("#clio-chart-grid").innerHTML.length;
  return drawn;
};

await runContract("ime-clio-chart", async (harness) => {
  const { page, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await page.evaluate(() => window.AISystem6LazyLoader.ensureClioChartModule());
  await openWindow(page, "clioChart");
  await page.evaluate((markdown) => window.AISystem6ClioChart.open({ markdown, title: "ime" }), TABLE);
  await page.waitForFunction(() => document.querySelectorAll("#clio-chart-grid td[data-cell]").length >= 6, undefined, { timeout: 15_000 });

  const sessions = [
    { kind: "cell", begin: () => beginClioChartCellEdit(1, 0, null) },
    { kind: "header", begin: () => beginClioChartHeaderEdit(1) },
    { kind: "row label", begin: () => beginClioChartLabelEdit(2) },
  ];
  for (const session of sessions) {
    await composeThroughRepaint(harness, {
      label: `${session.kind} field, views beside it`,
      prepare: session.begin,
      locate: locateCellInput,
      repaint: besideRepaint,
    });
    // The field blurred at the end of the step above: commit, and open it again.
    await composeThroughRepaint(harness, {
      label: `${session.kind} field, the grid that holds it`,
      prepare: session.begin,
      locate: locateCellInput,
      repaint: gridRepaint,
    });
    await page.evaluate(() => { if (window.AISystem6ClioChart.state().editing) commitClioChartCellEdit?.(true); });
  }
  const typedInto = await page.evaluate(() => serializeClioChartTable(window.AISystem6ClioChart.state().table || clioChartState.table));
  report.check(/中/.test(typedInto), "a committed cell edit reached the table", typedInto.slice(0, 200));

  await page.evaluate(() => window.AISystem6ClioChart.setProjection("source"));
  await composeThroughRepaint(harness, {
    label: "source text, views beside it",
    locate: locateSource,
    repaint: () => {
      const drawn = {};
      renderClioChartGrid(); drawn.grid = document.querySelector("#clio-chart-grid").innerHTML.length;
      renderClioChartReading(); drawn.reading = document.querySelector('[data-window="clioChart"]').innerHTML.length;
      updateMenuState(); drawn.menus = drawn.reading;
      return drawn;
    },
    committed: ({ typed }) => ({ ok: String(window.AISystem6ClioChart.state().sourceDraft ?? "").includes(typed), message: "the committed text is the source draft", detail: String(window.AISystem6ClioChart.state().sourceDraft).slice(-40) }),
  });
  await composeThroughRepaint(harness, {
    label: "source text, the view that holds it",
    locate: locateSource,
    repaint: async () => {
      const drawn = {};
      renderClioChartView(); drawn.view = document.querySelector("#clio-chart-view").innerHTML.length;
      await window.AISystem6WindowManager.openWindow("clioChart"); drawn.reattached = drawn.view;
      return drawn;
    },
  });
});
