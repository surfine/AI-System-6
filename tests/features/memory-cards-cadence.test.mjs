// Memory Cards: a hidden window stops repainting its clock every second, keeps
// counting time by timestamp (the game's own rule is untouched), and repaints
// the moment it is shown again.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";
import vm from "node:vm";

const test = createFeatureTest("memory-cards-cadence");

const vmw = createAppBootVm();
const run = (code) => vmw.run(code);

await vmw.run("windowRegistry.memoryCards.lazy.ensure()");

const outcome = await run(`
  (() => {
    window.__intervals = 0;
    window.__clears = 0;
    setInterval = () => { window.__intervals += 1; return window.__intervals; };
    clearInterval = () => { window.__clears += 1; };
    window.__visibility = "visible";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => window.__visibility });
    window.__setVisibility = (value) => { window.__visibility = value; document.dispatchEvent(new Event("visibilitychange")); };
    // The clock reads Date.now(); move it by hand so a repaint shows up as a
    // changed #memory-cards-time and a skipped repaint as an unchanged one.
    let now = Date.parse("2026-11-23T09:00:00Z");
    Date.now = () => now;
    const clock = () => document.querySelector("#memory-cards-time").textContent;

    const win = document.querySelector('[data-window="memoryCards"]');
    win?.classList.remove("is-hidden");
    // The visibility watch is installed by the window's own mount step.
    mountMemoryCardsRuntime();

    // A real game, then its first flip starts the running clock and the interval.
    newMemoryCardsGame();
    const board = document.querySelector("#memory-cards-board");
    const firstCard = board.querySelector("[data-memory-card]");
    flipMemoryCard(firstCard.dataset.memoryCard);
    const startedIntervals = window.__intervals;
    const shownAtStart = clock();
    // 65 seconds pass, then the window goes away: hiding must not repaint.
    now += 65000;
    window.__setVisibility("hidden");
    const hidden = { clears: window.__clears, intervals: window.__intervals, time: clock() };
    window.__setVisibility("visible");
    return {
      startedIntervals,
      shownAtStart,
      hidden,
      returned: { intervals: window.__intervals, time: clock() },
    };
  })()
`);

test.assert(
  outcome.startedIntervals === 1,
  "a running game ticks once a second while it is on screen"
);
test.assert(
  outcome.hidden.clears === 1 && outcome.hidden.intervals === 1
    && outcome.hidden.time === outcome.shownAtStart,
  "hiding the window clears the interval instead of repainting a clock nobody can see"
);
test.assert(
  outcome.returned.intervals === 2 && outcome.returned.time !== outcome.hidden.time,
  "showing it again repaints once and re-arms the interval"
);
test.assert(
  outcome.shownAtStart === "00:00" && outcome.returned.time === "01:05",
  "and the elapsed time is still derived from the running clock, not from the repaints"
);

test.finish();
