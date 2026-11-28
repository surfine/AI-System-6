// About IME contract (stack plan P4 pre, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-about.spec.mjs   (npm run test:ime runs it with the others)
//
// About's one typing surface is the first face's line field (.about-line, the
// "write one line" door). The first face is rebuilt whole on every render():
// the star count answering, the app version arriving
// (persistence-status.js renderAboutMacintosh), an appearance pick. In a real
// browser with a real input method, a repaint while the line composes leaves
// the field the same element, unwritten, focused, with text, caret and
// composition intact (the render is held by holdForComposition and runs once
// the field loses focus); and when that held repaint does run, the rebuilt
// field still holds the line the writer typed.
//
// The GitHub star request is answered by a fixture: the contract never reaches
// the network.

import { bootApp, dismissGuide } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const repaint = () => {
  const api = window.AISystem6About;
  const win = document.querySelector('[data-window="about"]');
  api.render();
  const drawn = { doors: win.querySelectorAll('[data-about-face="first"] .about-door').length };
  api.render();
  drawn.footer = win.querySelectorAll('[data-about-face="first"] .about-first-footer').length;
  return drawn;
};
const locateField = () => {
  const field = document.querySelector('[data-window="about"] .about-line');
  return field ? { field, window: field.closest(".window") } : null;
};

await runContract("ime-about", async (harness) => {
  const { page, report } = harness;
  await page.route("https://api.github.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ stargazers_count: 42 }) }),
  );
  await bootApp(page);
  await dismissGuide(page);
  await page.evaluate(async () => {
    await window.AISystem6LazyLoader.ensureAboutModule();
    await window.AISystem6About.open({ face: "first" });
  });
  await page.waitForFunction(
    () => {
      const win = document.querySelector('[data-window="about"]');
      return !!win && !win.classList.contains("is-hidden") && !!win.querySelector(".about-line");
    },
    undefined,
    { timeout: 15_000 },
  );
  // The star count answers once per opening and repaints; let it land first so
  // the field the probe holds is the one the writer would type into.
  await page.waitForTimeout(500);
  report.check(
    await page.evaluate(() => document.querySelector('[data-window="about"] .about-line')?.tagName === "TEXTAREA"),
    "the first face draws its line field",
  );

  await composeThroughRepaint(harness, {
    label: "first-face line",
    locate: locateField,
    repaint,
    committed: ({ typed }) => {
      const win = document.querySelector('[data-window="about"]');
      const field = win.querySelector(".about-line");
      const keep = [...win.querySelectorAll(".about-door[data-about-door='line'] button")].pop();
      return {
        ok: !!field && field.value.endsWith(typed) && !!keep && keep.disabled === false,
        message: "the committed text is in the line field and Keep is offered",
        detail: JSON.stringify({ value: field?.value, keepDisabled: keep?.disabled }),
      };
    },
  });

  // composeThroughRepaint blurred the field: the held repaint has run, and
  // rebuilt the face. The line the writer typed is still there.
  const rebuilt = await page.evaluate(() => {
    const field = document.querySelector('[data-window="about"] .about-line');
    const keep = [...document.querySelectorAll("[data-window='about'] .about-door[data-about-door='line'] button")].pop();
    return { value: field?.value, keepDisabled: keep?.disabled, rebuilt: !!field && field !== window.__ime?.field };
  });
  report.check(
    rebuilt.rebuilt && rebuilt.value === "中" && rebuilt.keepDisabled === false,
    "the repaint held through the composition keeps the typed line when it runs",
    JSON.stringify(rebuilt),
  );
});
