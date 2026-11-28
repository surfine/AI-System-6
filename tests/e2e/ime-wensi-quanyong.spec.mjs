// 文思泉涌 IME contract (stack plan P4 pre batch 11, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-wensi-quanyong.spec.mjs   (npm run test:ime runs it with the others)
//
// 文思泉涌's typing surfaces: the article body (#wensi-body, a textarea the
// Markdown highlighter wraps in .mde-surface), the article search
// (input[data-wensi-search]) and the inspector's field inputs
// (#wensi-field-<key>, with a draft open on the "fields" face). The window
// draws the site picker and chrome, the filters and categories, the article
// list (drawInto), the writing pane, the preview, the inspector faces and the
// save note / status. The site is the demo library (the server's routes are
// blocked: nothing reaches a real site tree). In a real browser with a real input method:
//   1. the list, the save, the inspector faces, the filters and the preview
//      repaint (700 ms after an input) leave the body and the search field the
//      same element, unwritten, focused, with text, caret and composition
//      intact;
//   2. an inspector field survives its own face's repaint: renderInspector
//      holds while a field in it is composing and runs after compositionend;
//   3. the language repaint leaves every surface alone: it holds the same
//      way while the body, the search or a field is composing
//      (both RED until P4 pre batch 11's fixes).

import { bootApp, dismissGuide } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const win = () => document.querySelector('[data-window="wensiQuanyong"]');
void win;

const besideRepaint = async () => {
  const drawn = {};
  const w = document.querySelector('[data-window="wensiQuanyong"]');
  const size = () => w.innerHTML.length;
  const api = window.AISystem6WensiQuanyong;
  await api.flushSave(); drawn.save = size();
  for (const button of w.querySelectorAll("[data-wensi-filter]")) button.click();
  w.querySelector("[data-wensi-filter]")?.click();
  drawn.filters = w.querySelectorAll("[data-wensi-filter]").length;
  for (const face of ["tags", "check", "fields"]) {
    w.querySelector(`[data-wensi-inspector-mode="${face}"]`)?.click();
    drawn[`face:${face}`] = size();
  }
  // The preview repaints 700 ms after the body's last input.
  await new Promise((resolve) => setTimeout(resolve, 900));
  drawn.preview = size();
  return drawn;
};

await runContract("ime-wensi-quanyong", async (harness) => {
  const { page, report } = harness;
  // The demo library only: the local server would list the owner's real
  // sites, and a draft saved there is a file in a real site tree.
  await page.route("**/api/wensi-quanyong/**", (route) => route.abort());
  await bootApp(page);
  await dismissGuide(page);
  await page.evaluate(async () => {
    await window.AISystem6LazyLoader.ensureWensiQuanyongModule();
    await window.AISystem6WensiQuanyong.open();
    await window.AISystem6WensiQuanyong.openDraftFromText({ title: "输入法", body: "第一句。\n\n第二句。" });
  });
  await page.waitForFunction(() => {
    const body = document.querySelector("#wensi-body");
    return body && body.value.includes("第一句") && !body.readOnly;
  }, undefined, { timeout: 20_000 });
  const state = await page.evaluate(() => window.AISystem6WensiQuanyong.state());
  report.check(state.demoMode === true && !!state.draft && !state.readOnly, "a draft is open in the demo library and can be typed in", JSON.stringify({ readOnly: state.readOnly, demo: state.demoMode }));

  await composeThroughRepaint(harness, {
    label: "article body",
    locate: () => ({ field: document.querySelector("#wensi-body"), shell: document.querySelector("#wensi-body").closest(".mde-surface") || document.querySelector("#wensi-body"), window: document.querySelector('[data-window="wensiQuanyong"]') }),
    plainField: false,
    repaint: besideRepaint,
    committed: ({ typed }) => {
      const draft = window.AISystem6WensiQuanyong.state().draft;
      return { ok: document.querySelector("#wensi-body").value.endsWith(typed), message: "the committed text is the article body", detail: JSON.stringify({ body: draft?.body?.slice(-12) }) };
    },
  });
  await composeThroughRepaint(harness, {
    label: "article search",
    locate: () => ({ field: document.querySelector('[data-window="wensiQuanyong"] input[data-wensi-search]'), window: document.querySelector('[data-window="wensiQuanyong"]') }),
    repaint: besideRepaint,
    committed: ({ typed }) => ({ ok: window.AISystem6WensiQuanyong.state().query.includes(typed), message: "the committed text is the list's query", detail: window.AISystem6WensiQuanyong.state().query }),
  });
  await page.evaluate(() => {
    const search = document.querySelector('[data-window="wensiQuanyong"] input[data-wensi-search]');
    search.value = "";
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });

  await composeThroughRepaint(harness, {
    label: "inspector field, its face repainted",
    locate: () => {
      const field = document.querySelector('[data-window="wensiQuanyong"] [data-wensi-fields] input.wensi-field-input, [data-window="wensiQuanyong"] [data-wensi-fields] textarea.wensi-field-textarea');
      return field ? { field, window: document.querySelector('[data-window="wensiQuanyong"]') } : null;
    },
    repaint: () => {
      const w = document.querySelector('[data-window="wensiQuanyong"]');
      w.querySelector('[data-wensi-inspector-mode="tags"]')?.click();
      w.querySelector('[data-wensi-inspector-mode="fields"]')?.click();
      return { faces: w.querySelectorAll("[data-wensi-fields] input, [data-wensi-fields] textarea").length };
    },
    // The held face repaint runs once the composition has ended.
    committed: ({ typed }) => {
      const w = document.querySelector('[data-window="wensiQuanyong"]');
      const field = w.querySelector("[data-wensi-fields] input.wensi-field-input, [data-wensi-fields] textarea.wensi-field-textarea");
      const pressed = w.querySelector('[data-wensi-inspector-mode="fields"]')?.getAttribute("aria-pressed");
      return { ok: !window.__ime.field.isConnected && !!field && field.value.includes(typed) && pressed === "true", message: "the held face repaint ran after the composition and drew the committed field", detail: JSON.stringify({ value: field?.value, pressed }) };
    },
  });
  await composeThroughRepaint(harness, {
    label: "article body, language repaint",
    locate: () => ({ field: document.querySelector("#wensi-body"), shell: document.querySelector("#wensi-body").closest(".mde-surface") || document.querySelector("#wensi-body"), window: document.querySelector('[data-window="wensiQuanyong"]') }),
    plainField: false,
    repaint: () => { window.renderWensiQuanyongLanguage(); return { language: document.querySelector('[data-window="wensiQuanyong"]').innerHTML.length }; },
  });
});
