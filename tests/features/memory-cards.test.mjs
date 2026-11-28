// Memory Cards is a direct matching game: the face carries only color and a
// recognizable object glyph. The visible shell stays at the original minimum.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("memory-cards");
const html = read("index.html");
const config = read("app/core/config.js");
const windowManager = read("app/core/window-manager.js");
const foundation = read("styles/00-foundation.css");
const surfaces = read("styles/30-surfaces.css");
const icons = read("styles/40-icons.css");
const responsive = read("styles/60-responsive.css");
const liquid = read("styles/70-liquid-glass.css");
const sprite = read("assets/icons/memory-cards.svg");

test.assertNotIncludes(html, "memory-cards-scoreboard", "moves and time need no extra score container");
test.assertNotIncludes(html, "memory-cards-stat-separator", "moves and time need no decorative separators");
test.assertNotIncludes(html, "memory-cards-footer", "there is no second visible information panel");
test.assertNotIncludes(html, "memory-cards-best", "best-score copy does not compete with the cards");
test.assertIncludes(html, 'id="memory-cards-moves"', "moves remain visible");
test.assertIncludes(html, 'id="memory-cards-time"', "time remains visible");
test.assertIncludes(html, 'id="memory-cards-status"', "the only help is one short status line");
test.assertNotIncludes(html, 'id="memory-cards-new-game"', "the shell has no redundant reshuffle control");

test.assertIncludes(
  read("app/core/window-registry.js"),
  'if (!memoryCardsHasGame()) newMemoryCardsGame();',
  "closing and reopening preserves the current game",
);
test.assertIncludes(windowManager, "pauseMemoryCardsGame();", "closing the window pauses its timer");

// The window as the desk ships it: the real boot, the real lazy loader, the real islands bundle and
// installer, driven through the board's own listeners (click, keydown) and read back from the DOM.
const BEST_KEY = "ai-system-6-memory-cards-best";
const vmw = createAppBootVm();
await vmw.settleBoot();
vmw.run("windowRegistry.memoryCards.lazy.ensure()");
await vmw.settleBoot();
const page = (code) => vmw.run(code);
page(`
  window.__timeouts = [];
  window.__modals = 0;
  window.__now = Date.parse("2026-11-26T09:00:00Z");
  // The shuffle is the only randomness; a fixed seed keeps every run on the same deal.
  let seed = 20261126;
  Math.random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  Date.now = () => window.__now;
  setTimeout = (fn) => { window.__timeouts.push(fn); return window.__timeouts.length; };
  const realModal = showSystemModal;
  showSystemModal = (...args) => { window.__modals += 1; return realModal(...args); };
  document.querySelector('[data-window="memoryCards"]').classList.remove("is-hidden");
  mountMemoryCardsRuntime();
`);
const cards = () => page(`[...document.querySelector("#memory-cards-board").children]`);
const board = () => page(`document.querySelector("#memory-cards-board")`);
const click = (card) => board().dispatchEvent({ type: "click", target: card, bubbles: true });
const press = (card, key) => {
  const event = { type: "keydown", key, target: card, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  board().dispatchEvent(event);
  return event;
};
const iconOf = (card) => card.querySelector("use").getAttribute("href");
const pairsByIcon = () => {
  const groups = new Map();
  cards().forEach((card) => groups.set(iconOf(card), [...(groups.get(iconOf(card)) || []), card]));
  return [...groups.values()];
};
const flushMismatch = () => page("window.__timeouts.splice(0).forEach((fn) => fn())");
const status = () => page(`document.querySelector("#memory-cards-status").textContent`);
const stored = () => vmw.storageMap.get(BEST_KEY);
const winGame = () => {
  page("newMemoryCardsGame()");
  pairsByIcon().forEach(([a, b]) => { click(a); click(b); });
};

// -- one stable card DOM: a new game builds the board once; flips and ordinary renders only update it.
page("newMemoryCardsGame()");
const deck = cards();
test.assert(deck.length === page("memoryCardPairs.length") * 2 && deck.length > 0, "a new game deals every pair twice onto the board");
test.assert(pairsByIcon().every((group) => group.length === 2), "every glyph on the board has exactly one partner");
click(deck[0]);
page("renderMemoryCards()");
test.assert(cards().every((card, i) => card === deck[i]), "flipping a card and rendering again update the cards in place; none is rebuilt");
test.assert(deck[0].classList.contains("is-face-up") && !deck[1].classList.contains("is-face-up"), "only the flipped card turns over");
page(`document.querySelector("#memory-cards-board").replaceChildren()`);
page("renderMemoryCards()");
test.assert(cards().length === deck.length && cards()[0] !== deck[0], "a board that lost its cards is dealt again by the next render");

// -- faces: one redrawn glyph from the sprite, no assembled parts, no platform-symbol fallback, no inline geometry.
page("newMemoryCardsGame()");
const faces = cards();
test.assert(
  faces.every((card) => {
    const use = card.querySelectorAll("use");
    const face = card.querySelector(".memory-card-face");
    const href = use.length === 1 ? use[0].getAttribute("href") : "";
    return /^assets\/icons\/memory-cards\.svg#memory-card-[a-z0-9-]+$/.test(href)
      && sprite.includes(`id="${href.split("#")[1]}"`)
      && face.textContent === ""
      && face.querySelectorAll("*").length === 3;
  }),
  "each face is a single sprite glyph that exists in the sprite, with no text and no assembled parts",
);
test.assert(faces.every((card) => !card.getAttribute("style") && !card.style["--card-tilt"]), "card geometry stays in CSS: no card carries an inline tilt");

// -- keyboard: the board walks with arrows, Home and End, wrapping, and skips matched cards.
const at = (index) => cards()[index];
const columns = 6;
const total = faces.length;
const walk = [
  [0, "ArrowRight", 1], [1, "ArrowLeft", 0], [0, "ArrowDown", columns], [columns, "ArrowUp", 0],
  [3, "Home", 0], [3, "End", total - 1], [0, "ArrowLeft", total - 1], [total - 1, "ArrowRight", 0],
  [0, "ArrowUp", total - columns], [total - 1, "ArrowDown", columns - 1],
];
walk.forEach(([from, key, to]) => {
  const event = press(at(from), key);
  test.assert(page("document.activeElement") === at(to) && event.defaultPrevented, `${key} from card ${from} focuses card ${to}`);
});
test.assert(!press(at(0), "x").defaultPrevented && !press(at(0), "Enter").defaultPrevented, "other keys are left to the browser");
{
  page("newMemoryCardsGame()");
  const [first, second] = pairsByIcon()[0];
  click(first);
  click(second);
  const matchedIndexes = [first, second].map((card) => cards().indexOf(card)).sort((x, y) => x - y);
  test.assert(matchedIndexes.every((i) => at(i).classList.contains("is-matched")), "a matching pair stays matched");
  let afterSecond = (cards().indexOf(second) + 1) % total;
  while (at(afterSecond).classList.contains("is-matched")) afterSecond = (afterSecond + 1) % total;
  test.assert(cards().filter((card) => card.tabIndex === 0).length === 1 && at(afterSecond).tabIndex === 0, "after a match the one tabbable card is the next card on the board");
  const start = matchedIndexes[0] === 0 ? matchedIndexes[matchedIndexes.length - 1] + 1 : matchedIndexes[0] - 1;
  let expected = start + 1;
  while (matchedIndexes.includes(expected)) expected += 1;
  press(at(start), "ArrowRight");
  test.assert(page("document.activeElement") === at(expected % total), `ArrowRight from card ${start} steps over the matched cards to card ${expected % total}`);
}

// -- a miss locks the board until the pause ends; a hit does not.
page("newMemoryCardsGame()");
{
  const groups = pairsByIcon();
  const a = groups[0][0];
  const b = groups[1][0];
  click(a);
  click(b);
  test.assert(page(`document.querySelector("#memory-cards-board").classList.contains("is-locked")`), "two different cards lock the board");
  click(groups[2][0]);
  test.assert(!groups[2][0].classList.contains("is-face-up"), "a locked board ignores the next card");
  flushMismatch();
  test.assert(!a.classList.contains("is-face-up") && !b.classList.contains("is-face-up"), "after the pause both cards turn back down");
  click(groups[2][0]);
  test.assert(groups[2][0].classList.contains("is-face-up"), "and the board takes input again");
}

// -- best score: read through one safe boundary; completion is inline.
const clear = () => vmw.storageMap.delete(BEST_KEY);
const bestAfterWin = (initial) => {
  clear();
  if (initial !== undefined) vmw.storageMap.set(BEST_KEY, initial);
  page("window.__modals = 0");
  winGame();
  return JSON.parse(stored() || "null");
};
const wonRecord = bestAfterWin();
test.assert(wonRecord && wonRecord.moves === page("memoryCardPairs.length") && wonRecord.time === "00:00", "finishing a game stores moves and time as the best");
test.assert(page("window.__modals") === 0, "completion never opens a modal alert");
test.assert(status() === page(`tr("memory_cards_won", ${wonRecord.moves}, "00:00")`), `completion is announced in the status line (${status()})`);
for (const [label, value] of [["unparseable text", "{not json"], ["a record without moves", '{"time":"01:00"}'], ["a non-numeric record", '"x"'], ["zero moves", '{"moves":0,"elapsed":10}']]) {
  const record = bestAfterWin(value);
  test.assert(record && record.moves === wonRecord.moves, `a stored score that is ${label} cannot break the game; the finished game becomes the best`);
}
{
  const better = JSON.stringify({ moves: 3, elapsed: 1000 });
  bestAfterWin(better);
  test.assert(stored() === better, "a better stored score is kept");
  const worse = bestAfterWin(JSON.stringify({ moves: 40, elapsed: 1000 }));
  test.assert(worse.moves === wonRecord.moves, "a worse stored score is replaced");
  const legacy = bestAfterWin(JSON.stringify({ moves: wonRecord.moves, time: "01:30" }));
  test.assert(legacy.elapsed === 0, "a legacy time string is read as the same moves in 90 seconds, which this game beats");
  const legacyKept = JSON.stringify({ moves: wonRecord.moves, time: "00:00" });
  bestAfterWin(legacyKept);
  test.assert(stored() === legacyKept, "an equal legacy record is not replaced");
}

const colorIds = ["blue", "green", "yellow", "red"];
for (const color of colorIds) {
  test.assertIncludes(config, `color: "${color}"`, `${color} is a deliberate pair color`);
  test.assertIncludes(surfaces, `.memory-card.is-${color}`, `${color} has a card painter`);
}

const glyphIds = [
  "apple-ii",
  "lisa",
  "mac-128k",
  "mac-portable",
  "powerbook-100",
  "newton",
  "quicktake",
  "laserwriter",
  "applecd-sc",
  "keyboard",
  "adb-mouse",
  "pippin",
];
for (const glyph of glyphIds) {
  test.assertIncludes(sprite, `id="memory-card-${glyph}"`, `${glyph} has a redrawn glyph`);
}
test.assertIncludes(icons, ".memory-card-glyph", "the shared icon stylesheet owns glyph rendering");
test.assertIncludes(foundation, "--memory-card-back-bg:", "card material starts from shared tokens");
test.assertIncludes(liquid, "--memory-card-back-bg:", "Liquid Glass swaps the same material token");
test.assertIncludes(surfaces, "--memory-cards-columns: 6", "desktop uses a six-column board");
test.assertIncludes(responsive, "--memory-cards-columns: 4", "narrow layouts keep a usable four-column board");
test.assertIncludes(surfaces, ".memory-card:nth-child(12n + 1)", "the original fixed irregular card rhythm is preserved");
test.assertIncludes(surfaces, "--card-tilt: -2.3deg", "the irregularity starts from the original restrained angle");

test.finish();
