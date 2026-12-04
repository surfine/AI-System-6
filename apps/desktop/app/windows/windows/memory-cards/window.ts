// The Memory Cards desk accessory, whole: the deck and its persisted best
// score, the clock (derived from timestamps, repainted only while the window is
// visible), the board and its per-card faces, the flip/match rule with its
// mismatch pause, the focus ring and arrow/Home/End walking, the mount and the
// visibility watch. The window's static markup stays in index.html; the window
// only reads and writes its cells.
//
// Its classic module is lazy; memory-cards.js is now the installer and the
// application registration, and its loader brings the islands bundle in first
// (template §2).

import { tr } from "../../../core/config.ts";
import { playSystemSound } from "../../../core/desktop-runtime.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { memoryCardPairs, memoryCardsBoardEl, memoryCardsMovesEl, memoryCardsStatusEl, memoryCardsTimeEl } from "../../../../app.ts";

interface MemoryCard {
  id: string;
  key: string;
  name: string;
  icon: string;
  color: string;
  faceUp: boolean;
  matched: boolean;
  [field: string]: unknown;
}

let memoryCards: MemoryCard[] = [];
let memoryCardsFlipped: MemoryCard[] = [];
let memoryCardsMoves = 0;
let memoryCardsMatched = 0;
let memoryCardsElapsed = 0;
let memoryCardsRunningSince: number | null = null;
let memoryCardsTimer: ReturnType<typeof setInterval> | null = null;
let memoryCardsMismatchTimer: ReturnType<typeof setTimeout> | null = null;
let memoryCardsLocked = false;
let memoryCardsFocusIndex = 0;

function memoryCardsHasGame(): boolean {
  return memoryCards.length > 0;
}

function memoryCardsColumnCount(): number {
  const value = Number(getComputedStyle(memoryCardsBoardEl as Element).getPropertyValue("--memory-cards-columns"));
  return Number.isInteger(value) && value > 0 ? value : 6;
}

function formatMemoryCardsTime(ms = 0): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function parseMemoryCardsTime(value = ""): number | null {
  const match = /^(\d+):(\d{2})$/.exec(value);
  if (!match) return null;
  return (Number(match[1]) * 60 + Number(match[2])) * 1000;
}

function readMemoryCardsBest(): { moves: number; elapsed: number; time: string } | null {
  try {
    const raw = localStorage.getItem("ai-system-6-memory-cards-best");
    if (!raw) return null;
    const record = JSON.parse(raw);
    const moves = Number(record?.moves);
    const elapsed = Number.isFinite(Number(record?.elapsed))
      ? Number(record.elapsed)
      : parseMemoryCardsTime(record?.time);
    if (!Number.isInteger(moves) || moves < 1 || !Number.isFinite(elapsed) || Number(elapsed) < 0) return null;
    return { moves, elapsed: Number(elapsed), time: formatMemoryCardsTime(Number(elapsed)) };
  } catch {
    return null;
  }
}

function writeMemoryCardsBest(record: Record<string, unknown>): void {
  localStorage.setItem("ai-system-6-memory-cards-best", JSON.stringify(record));
}

function shuffleMemoryCards(cards: MemoryCard[]): MemoryCard[] {
  const shuffled = [...cards];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = shuffled[i] as MemoryCard;
    shuffled[i] = shuffled[j] as MemoryCard;
    shuffled[j] = temp;
  }
  return shuffled;
}

function currentMemoryCardsElapsed(): number {
  return memoryCardsElapsed + (memoryCardsRunningSince ? Date.now() - memoryCardsRunningSince : 0);
}

function stopMemoryCardsTimer(): void {
  if (memoryCardsTimer) {
    clearInterval(memoryCardsTimer);
    memoryCardsTimer = null;
  }
}

function pauseMemoryCardsGame(): void {
  if (memoryCardsRunningSince) {
    memoryCardsElapsed += Date.now() - memoryCardsRunningSince;
    memoryCardsRunningSince = null;
  }
  stopMemoryCardsTimer();
  updateMemoryCardsStats();
}

function startMemoryCardsTimer(): void {
  if (memoryCardsTimer || memoryCardsMatched === memoryCards.length) return;
  memoryCardsRunningSince = Date.now();
  memoryCardsTimer = setInterval(updateMemoryCardsStats, 1000);
}

/**
 * The game's clock and the game's repaint are two different things.
 *
 * Elapsed time is derived from timestamps, so a hidden window does not need a
 * repaint every second to keep the time honest - it needs the repaint the
 * moment it is shown again. The running clock is deliberately left alone
 * (hiding a game does not pause it: that is the game's own rule), and the
 * interval comes back with the same start timestamp it had.
 */
function syncMemoryCardsVisibility(): void {
  const hidden =
    document.visibilityState === "hidden" ||
    document.querySelector('[data-window="memoryCards"]')?.classList.contains("is-hidden") === true;
  if (hidden) {
    stopMemoryCardsTimer();
    return;
  }
  updateMemoryCardsStats();
  if (memoryCardsRunningSince && !memoryCardsTimer && memoryCardsMatched !== memoryCards.length) {
    memoryCardsTimer = setInterval(updateMemoryCardsStats, 1000);
  }
}

let memoryCardsVisibilityWatched = false;

function installMemoryCardsVisibilityWatch(): void {
  if (memoryCardsVisibilityWatched) return;
  memoryCardsVisibilityWatched = true;
  document.addEventListener("visibilitychange", syncMemoryCardsVisibility);
}

function updateMemoryCardsStats(): void {
  if (memoryCardsMovesEl) {
    memoryCardsMovesEl.textContent = tr("moves_count", memoryCardsMoves);
  }
  if (memoryCardsTimeEl) {
    memoryCardsTimeEl.textContent = formatMemoryCardsTime(currentMemoryCardsElapsed());
  }
}

function setMemoryCardsStatus(message: string): void {
  if (memoryCardsStatusEl) memoryCardsStatusEl.textContent = message;
}

function createMemoryCardArt(card: MemoryCard): HTMLElement {
  const art = document.createElement("span");
  art.className = "memory-card-art";

  const image = document.createElement("img");
  image.className = "memory-card-glyph";
  image.src = `assets/icons/memory-cards/${card.icon}.png`;
  image.alt = "";
  image.draggable = false;
  art.appendChild(image);
  return art;
}

function createMemoryCardElement(card: MemoryCard, index: number): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `memory-card is-${card.color}`;
  button.dataset.memoryCard = card.id;
  button.dataset.memoryCardIndex = String(index);
  button.setAttribute("role", "gridcell");

  const inner = document.createElement("span");
  inner.className = "memory-card-inner";
  inner.setAttribute("aria-hidden", "true");

  const back = document.createElement("span");
  back.className = "memory-card-back";
  back.append(Object.assign(document.createElement("span"), { className: "memory-card-back-mark" }));

  const face = document.createElement("span");
  face.className = "memory-card-face";
  face.appendChild(createMemoryCardArt(card));

  inner.append(back, face);
  button.appendChild(inner);
  return button;
}

function buildMemoryCardsBoard(): void {
  if (!memoryCardsBoardEl) return;
  const fragment = document.createDocumentFragment();
  memoryCards.forEach((card, index) => {
    fragment.appendChild(createMemoryCardElement(card, index));
  });
  memoryCardsBoardEl.replaceChildren(fragment);
}

function nextAvailableMemoryCardIndex(startIndex = 0, step = 1): number {
  if (!memoryCards.length) return 0;
  for (let offset = 0; offset < memoryCards.length; offset += 1) {
    const index = (((startIndex + offset * step) % memoryCards.length) + memoryCards.length) % memoryCards.length;
    if (!memoryCards[index]?.matched) return index;
  }
  return 0;
}

function focusMemoryCard(index: number, step = 1): void {
  memoryCardsFocusIndex = nextAvailableMemoryCardIndex(index, step);
  const target = memoryCardsBoardEl?.querySelector<HTMLElement>(`[data-memory-card-index="${memoryCardsFocusIndex}"]`);
  target?.focus();
}

function updateMemoryCardsDom({ restoreFocus = false }: { restoreFocus?: boolean } = {}): void {
  if (!memoryCardsBoardEl) return;
  memoryCardsBoardEl.classList.toggle("is-locked", memoryCardsLocked);
  memoryCardsBoardEl.classList.toggle(
    "is-complete",
    memoryCards.length > 0 && memoryCardsMatched === memoryCards.length,
  );
  memoryCardsBoardEl.setAttribute("aria-busy", String(memoryCardsLocked));

  const buttons = memoryCardsBoardEl.querySelectorAll<HTMLButtonElement>("[data-memory-card-index]");
  const columns = memoryCardsColumnCount();
  buttons.forEach((button, index) => {
    const card = memoryCards[index];
    if (!card) return;
    const row = Math.floor(index / columns) + 1;
    const column = (index % columns) + 1;
    const unavailable = memoryCardsLocked || card.faceUp || card.matched;

    button.classList.toggle("is-face-up", card.faceUp);
    button.classList.toggle("is-matched", card.matched);
    button.disabled = card.matched;
    button.tabIndex = index === memoryCardsFocusIndex && !card.matched ? 0 : -1;
    button.setAttribute("aria-pressed", String(card.faceUp || card.matched));
    button.setAttribute("aria-disabled", String(unavailable));
    button.setAttribute(
      "aria-label",
      card.matched
        ? tr("memory_cards_card_matched", card.name)
        : card.faceUp
          ? tr("memory_cards_card_up", card.name)
          : tr("memory_cards_card_down", row, column),
    );
  });

  updateMemoryCardsStats();
  if (restoreFocus) requestAnimationFrame(() => focusMemoryCard(memoryCardsFocusIndex));
}

function renderMemoryCards(): void {
  if (!memoryCardsBoardEl) return;
  if (memoryCardsBoardEl.children.length !== memoryCards.length) buildMemoryCardsBoard();
  updateMemoryCardsDom();
}

function newMemoryCardsGame(): void {
  stopMemoryCardsTimer();
  if (memoryCardsMismatchTimer) {
    clearTimeout(memoryCardsMismatchTimer);
    memoryCardsMismatchTimer = null;
  }

  const deck = shuffleMemoryCards([...memoryCardPairs, ...memoryCardPairs] as MemoryCard[]);
  memoryCards = deck.map((card, index) => ({
    ...card,
    id: `card-${index}-${card.key}`,
    faceUp: false,
    matched: false,
  }));
  memoryCardsFlipped = [];
  memoryCardsMoves = 0;
  memoryCardsMatched = 0;
  memoryCardsElapsed = 0;
  memoryCardsRunningSince = null;
  memoryCardsLocked = false;
  memoryCardsFocusIndex = 0;

  setMemoryCardsStatus(tr("memory_cards_hint"));
  buildMemoryCardsBoard();
  updateMemoryCardsDom();
}

function flipMemoryCard(cardId: string): void {
  if (memoryCardsLocked) return;
  const index = memoryCards.findIndex((item) => item.id === cardId);
  const card = memoryCards[index];
  if (!card || card.faceUp || card.matched) return;

  memoryCardsFocusIndex = index;
  startMemoryCardsTimer();
  card.faceUp = true;
  memoryCardsFlipped.push(card);
  playSystemSound("click");
  updateMemoryCardsDom();

  if (memoryCardsFlipped.length < 2) return;

  memoryCardsMoves += 1;
  const [first, second] = memoryCardsFlipped;
  if (first && second && first.key === second.key) {
    first.matched = true;
    second.matched = true;
    memoryCardsMatched += 2;
    memoryCardsFlipped = [];
    memoryCardsFocusIndex = nextAvailableMemoryCardIndex(index + 1, 1);
    setMemoryCardsStatus(tr("memory_cards_match"));
    playSystemSound("match");

    if (memoryCardsMatched === memoryCards.length) {
      pauseMemoryCardsGame();
      const elapsed = currentMemoryCardsElapsed();
      const time = formatMemoryCardsTime(elapsed);
      const previousBest = readMemoryCardsBest();
      const isNewBest =
        !previousBest ||
        memoryCardsMoves < previousBest.moves ||
        (memoryCardsMoves === previousBest.moves && elapsed < previousBest.elapsed);
      const completed = { moves: memoryCardsMoves, elapsed, time };
      if (isNewBest) writeMemoryCardsBest(completed);
      setMemoryCardsStatus(tr("memory_cards_won", memoryCardsMoves, time));
      setStatus(tr("memory_cards_won", memoryCardsMoves, time));
      playSystemSound("done");
    }

    updateMemoryCardsDom({ restoreFocus: memoryCardsMatched < memoryCards.length });
    return;
  }

  memoryCardsLocked = true;
  setMemoryCardsStatus(tr("memory_cards_miss"));
  updateMemoryCardsDom();
  memoryCardsMismatchTimer = setTimeout(() => {
    if (first) first.faceUp = false;
    if (second) second.faceUp = false;
    memoryCardsFlipped = [];
    memoryCardsLocked = false;
    memoryCardsMismatchTimer = null;
    updateMemoryCardsDom({ restoreFocus: true });
  }, 850);
}

function handleMemoryCardsKeydown(event: KeyboardEvent): void {
  const target = event.target as Element | null;
  const button = target?.closest<HTMLElement>("[data-memory-card-index]");
  if (!button) return;

  const current = Number(button.dataset.memoryCardIndex);
  const columns = memoryCardsColumnCount();
  let next: number | null = null;
  if (event.key === "ArrowLeft") next = current - 1;
  if (event.key === "ArrowRight") next = current + 1;
  if (event.key === "ArrowUp") next = current - columns;
  if (event.key === "ArrowDown") next = current + columns;
  if (event.key === "Home") next = 0;
  if (event.key === "End") next = memoryCards.length - 1;
  if (next === null) return;

  event.preventDefault();
  const step = next < current ? -1 : 1;
  focusMemoryCard((next + memoryCards.length) % memoryCards.length, step);
}

let memoryCardsMounted = false;
function mountMemoryCardsRuntime(): boolean {
  if (memoryCardsMounted) return true;
  memoryCardsMounted = true;
  // Board interactions, plus the one listener that lets a hidden window stop
  // repainting its clock every second (see syncMemoryCardsVisibility).
  const resources = window.AISystem6InstanceResources?.create?.("memoryCards") || null;
  const listen = (
    target: EventTarget | null | undefined,
    type: string,
    handler: EventListenerOrEventListenerObject,
  ): void => {
    if (!target || typeof (target as EventTarget).addEventListener !== "function") return;
    if (resources) resources.listen(target as Element, type, handler as EventListener);
    else target.addEventListener(type, handler);
  };
  listen(memoryCardsBoardEl, "click", ((event: Event) => {
    const button = (event.target as Element | null)?.closest<HTMLElement>("[data-memory-card]");
    if (!button) return;
    memoryCardsFocusIndex = Number(button.dataset.memoryCardIndex);
    flipMemoryCard(String(button.dataset.memoryCard || ""));
  }) as EventListener);
  listen(memoryCardsBoardEl, "keydown", handleMemoryCardsKeydown as EventListener);
  installMemoryCardsVisibilityWatch();
  return true;
}

const memoryCardsWindow = {
  memoryCardsHasGame,
  newMemoryCardsGame,
  pauseMemoryCardsGame,
  renderMemoryCards,
  flipMemoryCard,
  mountMemoryCardsRuntime,
} as const;

export function installMemoryCardsWindow(): void {
  Object.assign(window, memoryCardsWindow);
}
