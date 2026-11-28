// The seven small windows (Calculator, Writing Bell, Puzzle, Note Pad,
// Clipboard, Project Info, Notification Center) ride one lazy bundle,
// app/islands/desk-small-windows.js, preloaded when the desk goes idle (owner
// ruling 3, 2026-11-27). The desk-islands contract holds where the bundle sits
// and each window's own gestures; this one holds the lazy life cycle on the
// booted desk. It has its own file because the desk-islands contract already
// holds as many booted desks as one process's heap allows.

import { createAppBootVm } from "../helpers/app-boot-vm.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("small-windows-lazy");

// Run on the booted desk, not read from source: before the bundle arrives none
// of their names exist and the saved bell and puzzle survive a save; the idle
// preload brings the bundle in once and hands it those records; after that,
// opening every one of the seven fetches nothing more and draws each window;
// and a language switch redraws their text in the new language.
{
  const app = createAppBootVm();
  await app.settleBoot();
  // Every lazy fetch is a <script> the loader appends to <head>; count the
  // ones for this bundle.
  app.run(`(() => {
    window.__smallWindowFetches = 0;
    const append = document.head.append.bind(document.head);
    document.head.append = (...nodes) => {
      for (const node of nodes) if (String(node?.dataset?.lazySrc || node?.src || "").includes("desk-small-windows")) window.__smallWindowFetches += 1;
      return append(...nodes);
    };
  })()`);
  const names = ["renderCalculator", "renderWritingBell", "renderPuzzle", "renderNotificationCenter", "renderNotePadPage", "renderClipboard"];
  const before = app.run(`(() => ({
    missing: ${JSON.stringify(names)}.filter((name) => typeof window[name] !== "function"),
    loaded: Boolean(window.AISystem6DeskSmallWindowsLoaded),
    scripts: window.__smallWindowFetches,
  }))()`);
  test.assert(
    before.missing.length === names.length && !before.loaded && before.scripts === 0,
    `the booted desk has not loaded the small windows' bundle (${JSON.stringify(before)})`,
  );
  // A saved desk comes back before the bundle: its bell and puzzle are held,
  // and a save in the meantime writes them back unchanged.
  const savedTiles = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 0, 15];
  // loadDeskState reads the saved settings through the storage port; a port
  // that answers with them stands in for IndexedDB, which the VM lacks.
  await app.run(`(async () => {
    const settings = { puzzle: { tiles: ${JSON.stringify(savedTiles)}, moves: 7 }, writingBell: { mode: "break", durations: { work: 1500, break: 600 }, remaining: 420, running: false, endsAt: 0 } };
    const port = Object.assign(Object.create(null), window.AISystem6StoragePort, {
      readSnapshot: async (stores) => Object.fromEntries((stores || []).map((store) => [store, { values: [], keys: [] }])),
      get: async (store, key) => (key === "settings" ? settings : undefined),
    });
    Object.defineProperty(window, "AISystem6StoragePort", { configurable: true, value: port });
    await window.AISystem6DeskState.loadDeskState();
  })()`);
  const held = app.run(`(() => { const snapshot = settingsSnapshotPayload(); return { puzzle: snapshot.puzzle, bell: snapshot.writingBell }; })()`);
  test.assert(
    JSON.stringify(held.puzzle?.tiles) === JSON.stringify(savedTiles) && held.puzzle?.moves === 7 && held.bell?.mode === "break" && held.bell?.remaining === 420,
    `before the bundle loads, a save keeps the restored puzzle and bell (${JSON.stringify(held)})`,
  );
  // The idle preload: the page's idle callback runs the load.
  app.run(`(() => {
    window.__smallWindowEvaluations = 0;
    let value = false;
    Object.defineProperty(window, "AISystem6DeskSmallWindowsLoaded", { configurable: true, get: () => value, set: (next) => { value = next; window.__smallWindowEvaluations += 1; } });
    window.requestIdleCallback = (callback) => { callback(); return 1; };
    window.AISystem6LazyLoader.preloadDeskSmallWindows();
  })()`);
  await app.waitFor(() => app.run("window.AISystem6DeskSmallWindowsLoaded === true"));
  const preloaded = app.run(`(() => ({
    missing: ${JSON.stringify(names)}.filter((name) => typeof window[name] !== "function"),
    evaluations: window.__smallWindowEvaluations,
    scripts: window.__smallWindowFetches,
    tiles: [...puzzleTiles],
    moves: puzzleMoves,
    bell: getWritingBellState(),
    pending: window.AISystem6SmallWindowsPending === undefined,
  }))()`);
  test.assert(
    preloaded.missing.length === 0 && preloaded.evaluations === 1 && preloaded.scripts === 1,
    `the idle preload loads the bundle once and installs every small window (${JSON.stringify({ missing: preloaded.missing, evaluations: preloaded.evaluations, scripts: preloaded.scripts })})`,
  );
  test.assert(
    JSON.stringify(preloaded.tiles) === JSON.stringify(savedTiles) && preloaded.moves === 7
      && preloaded.bell.mode === "break" && preloaded.bell.remaining === 420 && preloaded.pending,
    `the loaded bundle takes over the held puzzle and bell (${JSON.stringify({ tiles: preloaded.tiles, moves: preloaded.moves, bell: preloaded.bell })})`,
  );
  // Every one of the seven opens from the preloaded bundle: nothing is fetched
  // again and each window shows its drawn content.
  app.run('pushSystemNotification("A message for the language switch", { messageKey: "notifications_empty_detail" })');
  // Opening one journey accessory closes its siblings (journey gates), so each
  // window is checked right after its own open.
  const shownOnOpen = [];
  for (const name of ["writingBell", "calculator", "puzzle", "notePad", "clipboard", "notificationCenter"]) {
    await app.run(`window.AISystem6WindowManager.openWindow(${JSON.stringify(name)})`).catch(() => {});
    if (app.run(`!document.querySelector('[data-window="${name}"]').classList.contains("is-hidden")`)) shownOnOpen.push(name);
  }
  app.run(`(() => {
    projects.push({ id: "p-small", name: "Small Windows", createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-02T00:00:00.000Z" });
    activeProjectId = "p-small";
    return openProjectInfo();
  })()`);
  await app.waitFor(() => app.run('document.querySelector(\'[data-window="projectInfo"]\')?.classList.contains("is-hidden") === false'));
  const opened = app.run(`(() => ({
    infoShown: !document.querySelector('[data-window="projectInfo"]').classList.contains("is-hidden"),
    bell: document.querySelector("#writing-bell-time").textContent,
    keys: document.querySelectorAll("#calculator-keys [data-calc]").length,
    tiles: document.querySelectorAll("#puzzle-board .puzzle-tile").length,
    rows: document.querySelectorAll("#notification-center-list .notification-item").length,
    info: document.querySelector("#info-project-name").textContent,
    evaluations: window.__smallWindowEvaluations,
    scripts: window.__smallWindowFetches,
  }))()`);
  test.assert(
    shownOnOpen.length === 6 && opened.infoShown && opened.bell.length > 0 && opened.keys === 18 && opened.tiles === 16 && opened.rows >= 1 && opened.info === "Small Windows"
      && opened.evaluations === 1 && opened.scripts === 1,
    `after the preload all seven open and draw without another fetch (${JSON.stringify({ shownOnOpen, ...opened })})`,
  );
  // A language switch while they are open: each redraws from the new table.
  const textOf = () => app.run(`(() => ({
    moves: document.querySelector("#puzzle-moves").textContent,
    bell: document.querySelector("#writing-bell-holds").textContent,
    summary: document.querySelector("#notification-center-summary").textContent,
    message: document.querySelector("#notification-center-list .notification-item b")?.textContent,
    expected: { moves: tr("moves_count", puzzleMoves), summary: tr("notifications_count", systemNotifications.length), message: tr("notifications_empty_detail") },
  }))()`);
  const english = textOf();
  await app.run('(async () => { currentLanguage = "zh"; await ensureLanguageFor("zh"); applyLanguage(); })()');
  const chinese = textOf();
  test.assert(
    chinese.moves === chinese.expected.moves && chinese.summary === chinese.expected.summary && chinese.message === chinese.expected.message
      && chinese.moves !== english.moves && chinese.summary !== english.summary && chinese.message !== english.message && chinese.bell !== english.bell,
    `a language switch redraws the small windows in the new language (${JSON.stringify({ english, chinese })})`,
  );
}


// Cold: no preload has run. Opening a window is what loads the bundle, once,
// and the window appears drawn; a bell that was running when the desk was
// saved cannot wait for idle, so restoring it brings the bundle in at once.
{
  const app = createAppBootVm();
  await app.settleBoot();
  app.run(`(() => {
    window.__smallWindowFetches = 0;
    const append = document.head.append.bind(document.head);
    document.head.append = (...nodes) => {
      for (const node of nodes) if (String(node?.dataset?.lazySrc || "").includes("desk-small-windows")) window.__smallWindowFetches += 1;
      return append(...nodes);
    };
  })()`);
  test.assert(app.run("typeof renderPuzzle") === "undefined", "the cold desk has no Puzzle yet");
  await app.run('window.AISystem6WindowManager.openWindow("puzzle")');
  const cold = app.run(`(() => ({
    shown: !document.querySelector('[data-window="puzzle"]').classList.contains("is-hidden"),
    tiles: document.querySelectorAll("#puzzle-board .puzzle-tile").length,
    fetches: window.__smallWindowFetches,
  }))()`);
  test.assert(
    cold.shown && cold.tiles === 16 && cold.fetches === 1,
    `opening Puzzle on a cold desk loads the bundle once and shows the drawn board (${JSON.stringify(cold)})`,
  );
}
{
  const app = createAppBootVm();
  await app.settleBoot();
  await app.run(`(async () => {
    const settings = { writingBell: { mode: "work", durations: { work: 1500, break: 300 }, remaining: 900, running: true, endsAt: Date.now() + 900000 } };
    const port = Object.assign(Object.create(null), window.AISystem6StoragePort, {
      readSnapshot: async (stores) => Object.fromEntries((stores || []).map((store) => [store, { values: [], keys: [] }])),
      get: async (store, key) => (key === "settings" ? settings : undefined),
    });
    Object.defineProperty(window, "AISystem6StoragePort", { configurable: true, value: port });
    await window.AISystem6DeskState.loadDeskState();
  })()`);
  await app.waitFor(() => app.run("window.AISystem6DeskSmallWindowsLoaded === true"));
  test.assert(
    app.run("getWritingBellState().running") === true && app.run("writingBellTimer !== null"),
    "a bell saved while running loads the bundle during restore and keeps counting",
  );
}

test.finish();
