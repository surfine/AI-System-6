// Soundscape IME contract (stack plan P4 pre, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-soundscape.spec.mjs   (npm run test:ime runs it with the others)
//
// Soundscape's two typing surfaces are the shell's static markup in index.html:
// the Music library search (#soundscape-search-input, type=search) and the
// Apple Music link (#soundscape-gamdl-input, type=url). The window reads them
// on submit and focuses the link field from its menu, but never writes, re-keys
// or replaces either. What it does repaint -- the queue, the now-playing card,
// the saved moments, the style field, the drawer tabs, the transport and the
// volume -- it builds with createElement/textContent in other cells. In a real
// browser with a real input method, repainting all of that mid-composition
// leaves each field the same element, unwritten, focused, with text, caret and
// composition intact.

import { bootApp, createProject, dismissGuide, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const repaint = () => {
  const root = document.querySelector('[data-window="soundscape"]');
  const api = window.AISystem6Soundscape;
  const drawn = {};
  // attach() is the window's renderAll: queue, now playing, saved moments,
  // style visuals and the active drawer.
  api.attach();
  drawn.queue = root.querySelector("#soundscape-queue").childElementCount;
  drawn.saved = root.querySelector("#soundscape-saved-list").childElementCount + 1;
  drawn.nowPlaying = root.querySelector("#soundscape-now-title").textContent.length;
  drawn.style = root.querySelector("#soundscape-style-words").textContent.length;
  // The transport and the volume, through the window's own commands.
  api.runMenuCommand("repeat-all");
  api.runMenuCommand("repeat-off");
  drawn.repeat = root.querySelector("#soundscape-repeat").dataset.repeat === "off";
  api.setVolumeLevel(5);
  api.setVolumeLevel(3);
  drawn.volume = root.querySelector("#soundscape-volume").childElementCount;
  return drawn;
};

await runContract("ime-soundscape", async (harness) => {
  const { page } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "IME Soundscape");
  await openWindow(page, "soundscape");
  await page.waitForFunction(() => typeof window.AISystem6Soundscape?.attach === "function" && !!document.querySelector("#soundscape-search-input"), undefined, { timeout: 15_000 });

  for (const [label, id, seed] of [
    ["library search", "soundscape-search-input", "周"],
    ["Apple Music link", "soundscape-gamdl-input", "https://music.apple.com/"],
  ]) {
    await composeThroughRepaint(harness, {
      label,
      arg: { id, seed },
      locate: ({ id }) => {
        const field = document.getElementById(id);
        return field ? { field, window: field.closest(".window") } : null;
      },
      prepare: ({ id, seed }) => {
        document.getElementById(id).value = seed;
      },
      repaint,
      committed: ({ arg: { id, seed }, typed }) => {
        const value = document.getElementById(id).value;
        return {
          ok: value === seed + typed,
          message: "the field holds what was typed, which is what the window reads on submit",
          detail: JSON.stringify({ value }),
        };
      },
    });
  }
});
