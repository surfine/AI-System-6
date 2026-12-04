// Soundscape IME contract (stack plan P4 pre, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-soundscape.spec.mjs   (npm run test:ime runs it with the others)
//
// Soundscape is an extracted app: its window is an iframe
// (apps/soundscape/soundscape.html), so its fields are not in the host
// document. The one typing surface that shows on a fresh window is the Apple
// Music link field (type=url); the host never touches it. What the app repaints
// -- the drawer tabs (Up Next, Stage, Style, Saved), the repeat and shuffle
// switches and the volume -- it draws in the same frame. In a real browser with
// a real input method, repainting all of that mid-composition leaves the field
// the same element, unwritten, focused, with text, caret and composition
// intact. The contract runs inside the iframe (a frame stands in for the page);
// the writer's own controls are pressed by their labels.

import { bootApp, createProject, dismissGuide, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const repaint = () => {
  const drawn = {};
  const press = (label) => {
    const button = [...document.querySelectorAll("button")].find((item) => (item.getAttribute("aria-label") || item.textContent || "").trim().startsWith(label));
    if (!button) throw new Error(`no button "${label}"`);
    button.click();
  };
  const size = () => document.body.innerHTML.length;
  for (const tab of ["Stage", "Style", "Saved", "Up Next"]) { press(tab); drawn[tab] = size(); }
  press("Repeat"); press("Repeat"); press("Repeat"); drawn.repeat = size();
  press("Shuffle"); press("Shuffle"); drawn.shuffle = size();
  press("Volume 5"); press("Volume 3"); drawn.volume = size();
  return drawn;
};

await runContract("ime-soundscape", async (harness) => {
  const { page } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "IME Soundscape");
  await openWindow(page, "soundscape");
  const frame = await (async () => {
    for (let tries = 0; tries < 60; tries += 1) {
      const found = page.frames().find((item) => item.url().includes("/apps/soundscape/soundscape.html"));
      if (found && await found.locator('input[type="url"]').count().catch(() => 0)) return found;
      await page.waitForTimeout(250);
    }
    throw new Error("the Soundscape frame did not draw its link field");
  })();
  await frame.locator('input[type="url"]').click();
  const inside = { ...harness, page: frame };

  await composeThroughRepaint(inside, {
    label: "Apple Music link",
    arg: { seed: "https://music.apple.com/" },
    locate: () => {
      const field = document.querySelector('input[type="url"]');
      return field ? { field, window: null } : null;
    },
    prepare: ({ seed }) => {
      document.querySelector('input[type="url"]').value = seed;
    },
    repaint,
    committed: ({ arg: { seed }, typed }) => {
      const value = document.querySelector('input[type="url"]').value;
      return {
        ok: value === seed + typed,
        message: "the field holds what was typed",
        detail: JSON.stringify({ value }),
      };
    },
  });
});
