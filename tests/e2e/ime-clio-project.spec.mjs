// ClioProject IME contract (stack plan P4 pre, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-clio-project.spec.mjs   (npm run test:ime runs it with the others)
//
// ClioProject's typing surfaces are the Get Info fields of the selected node:
// an own task's title (#clio-project-task-title), and the date and note of an
// addressable stop (#clio-project-date, #clio-project-note). The window draws
// the canvas (cards, edges), the info pane, the status bar and the first-look
// sheet (renderClioProject, through AISystem6ClioProjectWindow.render and
// attach). In a real browser with a real input method, those repaints leave
// the field the same element, unwritten, focused, with text, caret and
// composition intact: the info pane's rebuild (renderClioProjectInfo,
// info.replaceChildren) is held while a field in it composes and runs when it
// loses focus (holdForComposition, packages/desk-islands/src/composition.ts).

import { bootApp, createProject, dismissGuide, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const repaint = () => {
  const win = document.querySelector('[data-window="clioProject"]');
  const api = window.AISystem6ClioProjectWindow;
  api.render();
  const drawn = { render: win.querySelectorAll(".clio-project-node").length };
  api.attach(); drawn.attach = win.innerHTML.length;
  api.render(); drawn.again = document.querySelector("#clio-project-status").textContent.length;
  return drawn;
};
const locateField = (selector) => {
  const field = document.querySelector(selector);
  return field ? { field, window: field.closest(".window") } : null;
};

await runContract("ime-clio-project", async (harness) => {
  const { page, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "IME ClioProject");
  await openWindow(page, "clioProject");
  await page.waitForFunction(() => !!window.AISystem6ClioProjectWindow && document.querySelectorAll('[data-window="clioProject"] .clio-project-node').length > 0, undefined, { timeout: 15_000 });
  // The first-look question, if asked, is answered "none".
  await page.evaluate(() => { if (typeof answerClioProjectFirstLook === "function" && !document.querySelector("#clio-project-sheet").hidden) answerClioProjectFirstLook(false); });

  // An addressable stop: its date and note.
  const stop = await page.evaluate(() => {
    for (const card of document.querySelectorAll('[data-window="clioProject"] .clio-project-node')) {
      selectClioProjectNode(card.dataset.nodeId);
      if (document.querySelector("#clio-project-note")) return card.dataset.nodeId;
    }
    return "";
  });
  report.check(!!stop, "a stop with a date and a note can be selected");
  for (const [label, selector] of [["stop date", "#clio-project-date"], ["stop note", "#clio-project-note"]]) {
    await page.evaluate((id) => selectClioProjectNode(id), stop);
    await composeThroughRepaint(harness, { label, locate: locateField, arg: selector, repaint });
  }

  // An own task hung from that stop: its title.
  await page.evaluate((id) => { selectClioProjectNode(id); addClioProjectTask(); }, stop);
  await page.waitForTimeout(300);
  await page.evaluate(() => { document.activeElement?.blur?.(); });
  report.check(await page.evaluate(() => !!document.querySelector("#clio-project-task-title")), "a new own task shows its title field");
  await composeThroughRepaint(harness, {
    label: "own task title",
    locate: locateField,
    arg: "#clio-project-task-title",
    repaint,
    committed: ({ typed }) => {
      const field = document.querySelector("#clio-project-task-title");
      return { ok: !!field && field.value.endsWith(typed), message: "the committed text is in the title field", detail: field?.value };
    },
  });
});
