// Desk islands and windows (stack plan P3, D7 of
// internal/plans/DESK-TS-PREACT-MIGRATION-2026-12-02.md): Preact components and
// whole windows in TypeScript, under apps/desktop/app/windows. This contract
// holds the boundary the plan sets for them -- lazy unless a boot window,
// never React, never a second owner of a window -- reading each window's
// entry and modules as module text (readSource()).
//
// Since D7 they are ES modules of the desk's one Vite build: no package of
// their own, no committed bundles, no Preact runtime global. A boot window's
// entry (app/windows/teachtext.ts, review-desk.ts, ...) exports bootWindow(),
// which the linked boot module calls at the entry's place in the manifest;
// the lazy entries (index.ts, small-windows.ts, boot-windows.ts, apps/*.ts)
// are chunks their loaders import.

import vm from "node:vm";
import { createAppBoot } from "../helpers/app-boot.mjs";

// Each boot loads its own copy of the whole desk and keeps it for the life of the process, so the
// sections below share a desk three at a time: every section still loads its own lazy module on a
// desk that has not run it, which is what each one proves.
let pooled = null;
let pooledUses = 0;
const pooledBoot = async () => {
  if (!pooled || pooledUses >= 3) { pooled = await createAppBoot(); pooledUses = 0; }
  pooledUses += 1;
  return pooled;
};
import { createFeatureTest, read, root } from "../helpers/feature-test-harness.mjs";
import { appRuntimePaths, lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const test = createFeatureTest("desk-islands");
// The headless desk has no IndexedDB, by design; a boot's own background
// index rebuild says so by rejecting. That is the harness's known boot noise
// (see app-boot.mjs), not a result of the windows under test.
process.on("unhandledRejection", (reason) => {
  if (reason?.code === "STORAGE_UNAVAILABLE") return;
  throw reason;
});
const BUNDLE = "app/windows/index.js";
const bundle = read(BUNDLE);
const TEACHTEXT = "app/windows/teachtext.js";
const teachTextBundle = read(TEACHTEXT);
const REVIEW_DESK = "app/windows/review-desk.js";
const reviewDeskBundle = read(REVIEW_DESK);
const READER = "app/windows/reader.js";
const readerBundle = read(READER);
const SCRAPBOOK = "app/windows/scrapbook.js";
const scrapbookBundle = read(SCRAPBOOK);
const PROJECT_DISK = "app/windows/project-disk.js";
const projectDiskBundle = read(PROJECT_DISK);
const TEXT_DISK = "app/windows/text-disk.js";
const textDiskBundle = read(TEXT_DISK);
const TRASH = "app/windows/trash.js";
const trashBundle = read(TRASH);
const FINDER = "app/windows/finder.js";
const finderBundle = read(FINDER);
const DOCUMENTS = "app/windows/documents.js";
const documentsBundle = read(DOCUMENTS);
const CHAT_FILE = "app/windows/chat-file.js";
const SAVE_CHAT = "app/windows/save-chat.js";
const PROJECT_CD = "app/windows/project-cd.js";
const SMALL_WINDOWS = "app/windows/small-windows.js";
const smallWindowsBundle = read(SMALL_WINDOWS);
const DESK_ACCESSORIES = "app/windows/desktop-accessories.js";
const deskAccessoriesBundle = read(DESK_ACCESSORIES);

// 1. The windows are sources of the desk build, nothing generated is
//    committed, and no runtime global carries Preact.
const windowsRoot = join(root, "apps/desktop/app/windows");
const windowSources = readdirSync(windowsRoot, { recursive: true })
  .filter((name) => /\.tsx?$/.test(name) && !name.endsWith(".d.ts"))
  .map((name) => ({ name, text: readFileSync(join(windowsRoot, name), "utf8") }));
test.assert(windowSources.length > 80, `the windows are TypeScript sources under app/windows (${windowSources.length} files)`);
test.assert(!existsSync(join(root, "packages/desk-islands")), "the windows have no package of their own");
test.assert(!existsSync(join(root, "apps/desktop/app/islands")), "no generated islands bundles sit in the source tree");
test.assert(
  !windowSources.some(({ text }) => /AISystem6Preact/.test(text)),
  "no window reaches Preact through a runtime global",
);
// One Preact on the page: every window imports Preact itself from the one
// package the build resolves, never a compat layer.
const preactImports = windowSources.flatMap(({ name, text }) => [...text.matchAll(/from\s*["']((?:@preact\/)?[\w-]*preact[\w/-]*)["']/g)].map((m) => `${name}: ${m[1]}`));
test.assert(preactImports.length > 40, `the windows import Preact as modules (${preactImports.length} imports)`);
test.assert(
  preactImports.every((line) => /: (?:preact|preact\/hooks|preact\/jsx-runtime|@preact\/signals)$/.test(line)),
  `the windows import only preact, preact/hooks and @preact/signals${preactImports.filter((line) => !/: (?:preact|preact\/hooks|preact\/jsx-runtime|@preact\/signals)$/.test(line)).slice(0, 3).map((l) => ` (${l})`).join("")}`,
);

// 2. The islands bundle is lazy: an island is loaded by the window that uses
//    it. A boot window runs at its place in the boot module (template
//    section 5) and no loader brings it a second time.
test.assert(lazyRuntimePaths.includes(BUNDLE), "the island bundle is a lazy runtime path");
test.assert(!appRuntimePaths.includes(BUNDLE), "the island bundle is not in the boot bundle");
test.assert(
  appRuntimePaths.indexOf(TEACHTEXT) === appRuntimePaths.indexOf("app/features/teachtext-accessories.js") + 1
    && !lazyRuntimePaths.includes(TEACHTEXT),
  "the TeachText window rides the boot bundle right after teachtext-accessories.js, and only there",
);
test.assert(
  appRuntimePaths.indexOf(REVIEW_DESK) === appRuntimePaths.indexOf("app/core/actions.js") + 1
    && !lazyRuntimePaths.includes(REVIEW_DESK),
  "the Review Desk window rides the boot bundle right after actions.js, and only there",
);
test.assert(
  appRuntimePaths.indexOf(READER) === appRuntimePaths.indexOf("app/features/reader.js") + 1
    && !lazyRuntimePaths.includes(READER),
  "the Reader window rides the boot bundle right after reader.js, and only there",
);
test.assert(
  appRuntimePaths.indexOf(SCRAPBOOK) === appRuntimePaths.indexOf("app/features/scrapbook.js") + 1
    && !lazyRuntimePaths.includes(SCRAPBOOK),
  "the Scrapbook window rides the boot bundle right after scrapbook.js, and only there",
);
test.assert(
  appRuntimePaths.indexOf(TRASH) === appRuntimePaths.indexOf(SCRAPBOOK) + 1
    && !lazyRuntimePaths.includes(TRASH),
  "the Trash window rides the boot bundle right after the Scrapbook window, and only there",
);
test.assert(
  appRuntimePaths.indexOf(FINDER) === appRuntimePaths.indexOf(TRASH) + 1
    && !lazyRuntimePaths.includes(FINDER),
  "the static Finder windows ride the boot bundle after the Finder-family windows, and only there",
);
test.assert(
  appRuntimePaths.indexOf(DOCUMENTS) === appRuntimePaths.indexOf("app/features/documents-chat.js") + 1
    && !lazyRuntimePaths.includes(DOCUMENTS),
  "the Documents window rides the boot bundle right after documents-chat.js, and only there",
);
test.assert(
  appRuntimePaths.indexOf(PROJECT_DISK) === appRuntimePaths.indexOf("app/core/working-session.js") + 1
    && !lazyRuntimePaths.includes(PROJECT_DISK),
  "the Project Hard Disk window rides the boot bundle right after working-session.js, and only there",
);
test.assert(
  appRuntimePaths.indexOf(TEXT_DISK) === appRuntimePaths.indexOf(PROJECT_DISK) + 1
    && !lazyRuntimePaths.includes(TEXT_DISK),
  "the Text Disk window rides the boot bundle right after Project Hard Disk's, and only there",
);
// M4: three small windows left their classic hosts and ride the boot bundle
// right after them: Chat File and Save Chat after the Documents window (their
// host is documents-chat.js; actions.js names openSaveChatDialog), Project CD
// after the Import Utility window (its host is export-import.js).
test.assert(
  appRuntimePaths.indexOf(CHAT_FILE) === appRuntimePaths.indexOf(DOCUMENTS) + 1
    && !lazyRuntimePaths.includes(CHAT_FILE),
  "the Chat File window rides the boot bundle right after the Documents window, and only there",
);
test.assert(
  appRuntimePaths.indexOf(SAVE_CHAT) === appRuntimePaths.indexOf(CHAT_FILE) + 1
    && appRuntimePaths.indexOf(SAVE_CHAT) < appRuntimePaths.indexOf("app/core/actions.js")
    && !lazyRuntimePaths.includes(SAVE_CHAT),
  "the Save Chat window rides the boot bundle right after Chat File's, before actions.js, and only there",
);
test.assert(
  appRuntimePaths.indexOf(PROJECT_CD) === appRuntimePaths.indexOf("app/windows/import-utility.js") + 1
    && !lazyRuntimePaths.includes(PROJECT_CD),
  "the Project CD window rides the boot bundle right after the Import Utility window, and only there",
);
// The seven small windows (owner ruling 3, 2026-11-27) are one lazy chunk,
// named by its own loader only.
test.assert(
  lazyRuntimePaths.includes(SMALL_WINDOWS) && !appRuntimePaths.includes(SMALL_WINDOWS),
  "the small windows' bundle is a lazy runtime path and not boot code",
);
test.assert(
  /const ensureDeskSmallWindowsModule = createLazyModuleLoader\("AISystem6DeskSmallWindowsLoaded", \["app\/windows\/small-windows\.js"\]\)/.test(read("app/core/config.js")),
  "ensureDeskSmallWindowsModule loads the small windows' bundle and checks its flag",
);
test.assert(
  appRuntimePaths.indexOf(DESK_ACCESSORIES) === appRuntimePaths.indexOf("app/features/desktop-tools.js") - 1
    && !lazyRuntimePaths.includes(DESK_ACCESSORIES),
  "the desktop-accessories bundle runs right before desktop-tools.js, and only in boot",
);
test.assertNotIncludes(read("index.html"), "app/windows", "index.html does not load the windows");
const config = read("app/core/config.js");
test.assertIncludes(
  config,
  '"app/windows/index.js",\n  "app/core/application-shell.js",\n  "app/content/shared-project-disks-index.js",\n  "app/features/disk-peek.js"',
  "Disk Peek's lazy loader brings the islands window bundle in first, then the shell, the index and the installer",
);
for (const boot of [TEACHTEXT, REVIEW_DESK, READER, SCRAPBOOK, PROJECT_DISK, TRASH, FINDER, DOCUMENTS]) {
  test.assertNotIncludes(config, `"${boot}"`, `no lazy loader brings ${boot} a second time`);
}

// 3. Preact, never React, on the desk (ruling 2026-11-17 B).
test.assert(
  !windowSources.some(({ text }) => /from\s*["']react(-dom)?["']|require\(["']react/.test(text))
    && !/from\s*["']react(-dom)?["']|require\(["']react/.test(bundle + teachTextBundle + reviewDeskBundle + readerBundle + scrapbookBundle + projectDiskBundle + trashBundle + finderBundle + documentsBundle),
  "no window imports react or react-dom",
);
const pkg = JSON.parse(read("package.json"));
const deps = { ...pkg.dependencies, ...pkg.devDependencies };
test.assert(
  deps.preact === "11.2.0" && deps["@preact/signals"] === "2.11.4" && deps.vite === "8.3.8",
  "the repository pins the stack the plan seals: Preact 11.2.0, @preact/signals 2.11.4, Vite 8.3.8",
);
test.assert(!deps.react && !deps["react-dom"], "the repository depends on no React");

// 4. The bundle the desk loads, run: mount, update in place, release.
const vmw = await createAppBoot();
await vmw.run(`window.AISystem6LazyModules[${JSON.stringify(BUNDLE)}]()`);
const islands = vmw.context.AISystem6DeskIslands;
test.assert(vmw.context.AISystem6DeskIslandsLoaded === true && !!islands, "loading the bundle installs the islands API and its flag");
// The island mounts ride the boot windows bundle (R1), which boot loads anyway,
// so a label on the desk never waits for the whole islands bundle.
test.assert(!("mount" in islands) && !("paint" in islands), "the islands bundle no longer carries the island mounts");
await vmw.run('window.AISystem6LazyModules["app/windows/boot-windows.js"]()');
const mounts = vmw.context.AISystem6DeskIslandMounts;
// The four windows boot opens come with the same boot bundle.
const bootWindows = vmw.context.AISystem6DeskBootWindows;
test.assert(
  JSON.stringify([...mounts.names]) === JSON.stringify(["diskPeekDocs", "diskPeekFacts", "statusCell", "tdiTabs", "tdiDocumentStack", "projectDiskEmpty", "finderEmptyObject"]),
  "the islands it offers are the ones a window uses",
);

// The DocMap window is lazy (features/docmap.js is summoned): the bundle's own
// load must not install its names. docmap.js calls installDocMapWindow() when
// the module loads, and its loader brings this bundle in first (template §2).
test.assert(
  typeof islands.installDocMapWindow === "function",
  "the islands API offers the DocMap window's installer",
);
test.assert(
  vmw.run('typeof renderDocMap') === "undefined" && vmw.run('typeof showDocMap') === "undefined",
  "loading the islands bundle alone does not install the DocMap window",
);
islands.installDocMapWindow();
test.assert(
  vmw.run('typeof renderDocMap') === "function" && vmw.run('typeof showDocMap') === "function",
  "installDocMapWindow installs the names the desk calls it by",
);
const docMapLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6DocMapLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  docMapLoader.indexOf('"app/windows/index.js"') >= 0
    && docMapLoader.indexOf('"app/windows/index.js"') < docMapLoader.indexOf('"app/features/docmap.js"'),
  "DocMap's lazy loader brings the islands bundle in first, so the installer exists when the module loads",
);
test.assertIncludes(
  read("app/features/docmap.js"),
  "installDocMapWindow()",
  "docmap.js installs the window when the module loads",
);

// The Page Setup window is lazy, and its classic module is lazy too
// (features/project-cd-print.js): the names exist once that module loads, not
// when the bundle does. The desk already has a lazy stub for openPageSetup /
// updatePageSetupFromControls, so the contract runs the real handler through
// the stub and reads the settings it writes.
test.assert(
  typeof bootWindows.installPageSetupWindow === "function",
  "the boot windows bundle offers the Page Setup window's installer",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  const before = app.run('pageSetupSettings.density');
  await app.run("AISystem6LazyLoader.ensureProjectCdPrintModule()");
  await app.run('document.querySelector(\'input[data-page-setup-key="density"][value="compact"]\').checked = true; updatePageSetupFromControls();');
  const after = app.run('pageSetupSettings.density');
  test.assert(
    before === "manuscript" && after === "compact",
    `the loaded Page Setup module installs the real controls handler (${before} -> ${after})`,
  );
})();

// The Print Directory window is lazy the same way: its module installs it, and
// its loader brings the islands bundle in first. The proof is that the loaded
// module draws a directory, not that a name exists (the desk stubs the name).
test.assert(
  typeof islands.installPrintDirectoryWindow === "function",
  "the islands API offers the Print Directory window's installer",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run("AISystem6LazyLoader.ensurePrintDirectoryModule()");
  await app.run(`(() => {
    document.querySelectorAll(".window.is-active").forEach((win) => win.classList.remove("is-active"));
    window.AISystem6WindowManager.getWindow("finder").classList.remove("is-hidden");
    window.AISystem6WindowManager.getWindow("finder").classList.add("is-active");
    openPrintDirectoryPreview();
  })()`);
  // openWindow is async; the preview is drawn by then, the window opens a turn
  // later.
  await new Promise((resolve) => setTimeout(resolve, 50));
  const drawn = app.run(`({
    hidden: window.AISystem6WindowManager.getWindow("printDirectory").classList.contains("is-hidden"),
    source: document.querySelector("#print-directory-source").textContent,
    rows: document.querySelectorAll("#print-directory-preview table tbody tr").length,
  })`);
  test.assert(
    drawn.hidden === false && drawn.source.length > 0 && drawn.rows > 0,
    `the loaded Print Directory module draws the active folder's directory (${JSON.stringify(drawn)})`,
  );
})();

// The Find File window is lazy too. Its loader brings the islands bundle in
// first, and desk-find.js installs the window when the module loads; the
// Searcher contract then runs its actions through the desk's lazy stubs.
test.assert(
  typeof islands.installFindFileWindow === "function",
  "the islands API offers the Find File window's installer",
);
const findFileLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6DeskFindLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  findFileLoader.indexOf('"app/windows/index.js"') >= 0
    && findFileLoader.indexOf('"app/windows/index.js"') < findFileLoader.indexOf('"app/features/desk-find.js"'),
  "Find File's lazy loader brings the islands bundle in first, so the installer exists when the module loads",
);
test.assertIncludes(
  read("app/features/desk-find.js"),
  "installFindFileWindow()",
  "desk-find.js installs the window when the module loads",
);

// The File Info window is lazy with the Finder-objects module: Get Info's
// command is a desk stub that loads that module, whose loader brings the
// islands bundle in first and which installs the window.
test.assert(
  typeof islands.installFileInfoWindow === "function",
  "the islands API offers the File Info window's installer",
);
const finderObjectsLoader = read("app/core/config.js").match(
  /"AISystem6FinderObjectsLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  finderObjectsLoader.indexOf('"app/windows/index.js"') >= 0
    && finderObjectsLoader.indexOf('"app/windows/index.js"') < finderObjectsLoader.indexOf('"app/features/finder-objects.js"'),
  "the Finder-objects loader brings the islands bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/finder-objects.js"),
  "installFileInfoWindow()",
  "finder-objects.js installs the window when the module loads",
);

// The Searcher window is lazy like the rest: its loader brings the islands
// bundle in first and findpath.js installs it when the module loads.
test.assert(
  typeof islands.installFindPathWindow === "function",
  "the islands API offers the Searcher window's installer",
);
const findPathLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6FindPathLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  findPathLoader.indexOf('"app/windows/index.js"') >= 0
    && findPathLoader.indexOf('"app/windows/index.js"') < findPathLoader.indexOf('"app/features/findpath.js"'),
  "the Searcher loader brings the islands bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/findpath.js"),
  "installFindPathWindow()",
  "findpath.js installs the window when the module loads",
);

// About This Mac is lazy like the rest: its loader brings the islands bundle
// first and the module installs the window when it loads.
test.assert(
  typeof islands.installAboutThisMacWindow === "function",
  "the islands API offers the About This Mac window's installer",
);
const aboutThisMacLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6AboutThisMacLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  aboutThisMacLoader.indexOf('"app/windows/index.js"') >= 0
    && aboutThisMacLoader.indexOf('"app/windows/index.js"') < aboutThisMacLoader.indexOf('"app/features/about-this-mac.js"'),
  "the About This Mac loader brings the islands bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/about-this-mac.js"),
  "installAboutThisMacWindow()",
  "about-this-mac.js installs the window when the module loads",
);

// The Memory Cards accessory is lazy like the rest: its loader brings the
// islands bundle first and the module installs the game when it loads.
test.assert(
  typeof islands.installMemoryCardsWindow === "function",
  "the islands API offers the Memory Cards window's installer",
);
const memoryCardsLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("", \["app\/windows\/index\.js", "app\/features\/memory-cards\.js"\]\)/,
);
test.assert(
  Boolean(memoryCardsLoader),
  "the Memory Cards loader brings the islands bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/memory-cards.js"),
  "installMemoryCardsWindow()",
  "memory-cards.js installs the game when the module loads",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run("windowRegistry.memoryCards.lazy.ensure()");
  await app.run("newMemoryCardsGame()");
  const drawn = app.run(`({
    cards: document.querySelectorAll("#memory-cards-board [data-memory-card-index]").length,
    status: document.querySelector("#memory-cards-status")?.textContent,
    moves: document.querySelector("#memory-cards-moves")?.textContent,
  })`);
  test.assert(
    drawn.cards > 0 && drawn.cards === app.run("memoryCardPairs.length * 2") && drawn.status === app.run('tr("memory_cards_hint")') && Boolean(drawn.moves),
    `the loaded Memory Cards module builds and draws the board (${JSON.stringify(drawn)})`,
  );
})();
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run("windowRegistry.aboutThisMac.lazy.ensure()");
  await app.run("window.AISystem6WindowManager.openWindow('aboutThisMac')");
  const drawn = app.run(`({
    hidden: window.AISystem6WindowManager.getWindow("aboutThisMac").classList.contains("is-hidden"),
    title: document.querySelector("#about-this-mac-title")?.textContent,
    rows: document.querySelectorAll('[data-window="aboutThisMac"] .about-this-mac-row').length,
  })`);
  test.assert(
    drawn.hidden === false && drawn.title === app.run('tr("about_this_mac")') && drawn.rows === 6,
    `the loaded About This Mac module builds and draws the window (${JSON.stringify(drawn)})`,
  );
})();
// The Alarm Clock accessory is lazy like the rest: its loader brings the
// islands bundle first and the module installs the clock when it loads. Boot
// loads the module in one step and calls initializeAlarmClock() in the next,
// so the installed name is what runs.
test.assert(
  typeof bootWindows.installAlarmClockWindow === "function",
  "the boot windows bundle offers the Alarm Clock window's installer",
);
const alarmClockLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("", \["app\/windows\/boot-windows\.js", "app\/features\/alarm-clock\.js"\]\)/,
);
test.assert(
  Boolean(alarmClockLoader),
  "the Alarm Clock loader brings the boot windows bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/alarm-clock.js"),
  "window.AISystem6DeskBootWindows.installAlarmClockWindow();",
  "alarm-clock.js installs the clock when the module loads",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  // app.js calls boot() itself: its first Alarm Clock step loads the module
  // (the installer), and the next calls initializeAlarmClock(). The desk's
  // lazy command is registered with the module, so both arrive together.
  const booted = app.run(`({
    installed: typeof renderAlarmClock === "function"
      && typeof initializeAlarmClock === "function"
      && typeof getAlarmClockState === "function"
      && typeof restoreAlarmClockState === "function",
    command: Boolean(window.AISystem6Runtime.getLazyCommand("open-alarm-clock")),
  })`);
  test.assert(
    booted.installed && booted.command,
    `boot's preload installs the Alarm Clock's names and its Apple-menu command (${JSON.stringify(booted)})`,
  );
  await app.run("initializeAlarmClock()");
  const drawn = app.run(`({
    expanded: document.querySelector('[data-window="alarmClock"]').classList.contains("is-compact") === false,
    value: document.querySelector("#alarm-clock-value").value,
    expected: formatAlarmClockDate(new Date()),
    mode: document.querySelector('#alarm-clock-modes [data-alarm-clock-mode][aria-selected="true"]')?.dataset.alarmClockMode,
    ticking: /^\\d{1,2}:\\d{2}:\\d{2} (AM|PM)$/.test(document.querySelector("#alarm-clock-current-time").textContent),
  })`);
  test.assert(
    drawn.expanded && drawn.value === drawn.expected && drawn.mode === "date" && drawn.ticking,
    `the loaded Alarm Clock module installs and draws the clock (${JSON.stringify(drawn)})`,
  );
})();

// The Project Peek window is lazy like the rest: its loader brings the islands
// bundle first and project-peek.js installs the window when that module loads.
// Its shell is built at install (it used to be built by the classic module), so
// "the window works" means the loaded module draws a peeked disk's row.
test.assert(
  typeof islands.installProjectPeekWindow === "function",
  "the islands API offers the Project Peek window's installer",
);
test.assert(
  vmw.run("typeof openProjectPeek") === "undefined" && vmw.run("typeof mountProjectPeekRuntime") === "undefined",
  "loading the islands bundle alone installs no Project Peek names",
);
islands.installProjectPeekWindow();
test.assert(
  vmw.run("typeof openProjectPeek") === "function" && vmw.run("typeof mountProjectPeekRuntime") === "function",
  "installProjectPeekWindow installs the names the desk calls it by",
);
const projectPeekLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6ProjectPeekLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  projectPeekLoader.indexOf('"app/windows/index.js"') >= 0
    && projectPeekLoader.indexOf('"app/windows/index.js"') < projectPeekLoader.indexOf('"app/features/project-peek.js"'),
  "the Project Peek loader brings the islands bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/project-peek.js"),
  "window.AISystem6DeskIslands.installProjectPeekWindow();",
  "project-peek.js installs the window when the module loads",
);
await (async () => {
  const app = await createAppBoot();
  await app.settleBoot();
  await app.run("windowRegistry.projectPeek.lazy.ensure()");
  const drawn = await app.run(`(async () => {
    projects.push({ id: "peek-disk", name: "Peek Disk" });
    scraps.push({ id: "peek-scrap", projectId: "peek-disk", title: "Filed quote", body: "The opening paragraph, filed on the disk.", sourceTitle: "A Source", updatedAt: "2026-11-20T00:00:00.000Z" });
    await openProjectPeek("peek-disk");
    return {
      hidden: window.AISystem6WindowManager.getWindow("projectPeek").classList.contains("is-hidden"),
      title: document.querySelector("#project-peek-title")?.textContent,
      count: document.querySelector("#project-peek-count")?.textContent,
      rows: [...document.querySelectorAll("#project-peek-list [data-peek-file]")].map((row) => row.textContent),
      body: document.querySelector("#project-peek-body")?.value,
      provenance: document.querySelector("#project-peek-provenance")?.textContent,
      mount: document.querySelector("#project-peek-mount")?.textContent,
    };
  })()`);
  test.assert(
    drawn.hidden === false
      && drawn.title === app.run('projectDisplayName(projects.find((project) => project.id === "peek-disk"))')
      && drawn.count === app.run('tr("project_peek_count", 1)')
      && drawn.rows.length === 1
      && drawn.body.includes("The opening paragraph")
      && drawn.provenance === app.run('tr("project_peek_from", "A Source")')
      && drawn.mount.includes("Peek Disk"),
    `the loaded Project Peek module builds the window and draws a peeked disk (${JSON.stringify(drawn)})`,
  );
})();

// The Disk Peek window is lazy like the rest: its loader brings the islands
// bundle first and disk-peek.js installs the window when that module loads.
// Its shell is built at install (it used to be built by the classic module),
// so "the window works" means the loaded module draws a disk's rail and reader.
test.assert(
  typeof islands.installDiskPeekWindow === "function",
  "the islands API offers the Disk Peek window's installer",
);
test.assert(
  vmw.run("window.AISystem6DiskPeek === undefined"),
  "loading the islands bundle alone installs no Disk Peek window",
);
islands.installDiskPeekWindow();
test.assert(
  typeof vmw.run("window.AISystem6DiskPeek?.open") === "function"
    && typeof vmw.run("window.AISystem6DiskPeek?.attach") === "function",
  "installDiskPeekWindow installs the API the desk calls it by",
);
const diskPeekLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6DiskPeekLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  diskPeekLoader.indexOf('"app/windows/index.js"') >= 0
    && diskPeekLoader.indexOf('"app/windows/index.js"') < diskPeekLoader.indexOf('"app/features/disk-peek.js"'),
  "the Disk Peek loader brings the islands bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/disk-peek.js"),
  "window.AISystem6DeskIslands?.installDiskPeekWindow?.()",
  "disk-peek.js installs the window when the module loads",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run("windowRegistry.diskPeek.lazy.ensure()");
  // The disk's own backup arrives from its lazy module, so the rail repaints a
  // microtask chain after the window opens: wait for the stops, as a person
  // waits for the window to finish filling.
  await app.run('window.AISystem6DiskPeek.open("pm12", { from: null })');
  await app.waitFor(() => app.run('document.querySelectorAll("#disk-peek-docs [data-disk-peek-doc]").length') === 4);
  const drawn = app.run(`(() => {
    const win = document.querySelector('[data-window="diskPeek"]');
    return {
      installed: typeof window.AISystem6DiskPeek?.open === "function",
      built: !!win,
      hidden: win?.classList.contains("is-hidden"),
      title: document.querySelector("#disk-peek-title")?.textContent,
      count: document.querySelector("#disk-peek-count")?.textContent,
      docs: [...document.querySelectorAll("#disk-peek-docs [data-disk-peek-doc]")].map((tab) => tab.dataset.diskPeekDoc),
      selected: document.querySelector("#disk-peek-docs .is-selected")?.dataset.diskPeekDoc,
      reader: document.querySelector("#disk-peek-reader")?.querySelector("h1")?.textContent || "",
      facts: [...document.querySelectorAll("#disk-peek-facts dt")].map((cell) => cell.textContent),
    };
  })()`);
  test.assert(
    drawn.installed
      && drawn.built
      && drawn.hidden === false
      && drawn.title === "iPhone 12 Pro Max"
      && drawn.count === app.run('tr("demo_disk_count", AISystem6DemoDisksPanel.orderedRoutes().indexOf("pm12") + 1, AISystem6DemoDisksPanel.orderedRoutes().length)')
      && drawn.docs.length === 4
      && drawn.docs.includes("manuscript")
      && drawn.selected === "manuscript"
      && drawn.reader.length > 0
      && drawn.facts.length === 3,
    `the loaded Disk Peek module builds the window and draws a disk (${JSON.stringify(drawn)})`,
  );
})();

// The Chooser window is lazy like the rest: its loader brings the islands
// bundle first and chooser-book.js installs the window when that module loads.
// Its shell stays in index.html (the book is built inside the settings pane),
// so "the window works" means the loaded module builds the rail, adopts the
// sections as pages, and leaves the first driver showing.
test.assert(
  typeof islands.installChooserWindow === "function",
  "the islands API offers the Chooser window's installer",
);
test.assert(
  vmw.run("window.AISystem6ChooserBook === undefined"),
  "loading the islands bundle alone installs no Chooser window",
);
islands.installChooserWindow();
test.assert(
  vmw.run("typeof window.AISystem6ChooserBook?.ready === 'function'")
    && vmw.run("typeof window.AISystem6ChooserBook?.bind === 'function'")
    && vmw.run("typeof window.AISystem6ChooserBook?.setMcpActive === 'function'"),
  "installChooserWindow installs the API the desk calls it by",
);
const chooserLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6McpServers", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  chooserLoader.indexOf('"app/windows/index.js"') >= 0
    && chooserLoader.indexOf('"app/windows/index.js"') < chooserLoader.indexOf('"app/features/chooser-book.js"'),
  "the Chooser's lazy loader brings the islands bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/chooser-book.js"),
  "installChooserWindow()",
  "chooser-book.js installs the window when the module loads",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  // A loader that fails to install is a failed assertion below, not a crash.
  await app.run("windowRegistry.chooser.lazy.ensure()").catch(() => {});
  test.assert(
    app.run("window.AISystem6ChooserBookLoaded === true && typeof window.AISystem6ChooserBook?.bind === 'function'"),
    "the loaded Chooser module installs the TypeScript window's API",
  );
  await app.run('window.AISystem6WindowManager.openWindow("chooser")').catch(() => {});
  await app.waitFor(() => app.run('document.querySelectorAll(".chooser-drivers [data-chooser-driver]").length') === 6);
  const drawn = app.run(`(() => {
    const win = window.AISystem6WindowManager.getWindow("chooser");
    const book = win.querySelector(".chooser-book");
    const tabs = [...win.querySelectorAll(".chooser-drivers [data-chooser-driver]")];
    const pages = [...win.querySelectorAll("[data-chooser-page]")];
    return {
      hidden: win.classList.contains("is-hidden"),
      hasBook: win.classList.contains("has-chooser-book"),
      built: !!book,
      tabs: tabs.map((tab) => tab.dataset.chooserDriver),
      selected: tabs.filter((tab) => tab.classList.contains("is-active")).map((tab) => tab.dataset.chooserDriver),
      pages: pages.map((page) => page.dataset.chooserPage),
      shown: pages.filter((page) => !page.hidden).map((page) => page.dataset.chooserPage),
      panelRoles: pages.every((page) => page.getAttribute("role") === "tabpanel"),
      corner: !!win.querySelector(".chooser-mcp"),
      mcpActive: win.classList.contains("is-mcp-active"),
      guests: !!win.querySelector("#chooser-guest-list"),
      servers: !!win.querySelector("#chooser-server-list"),
      folders: !!win.querySelector(".chooser-folders-section"),
      toolsEmpty: !win.querySelector("#chooser-tools-empty")?.hidden,
      callsEmpty: !win.querySelector("#chooser-calls-empty")?.hidden,
      exportDisabled: win.querySelector("#chooser-calls-export")?.disabled,
    };
  })()`);
  test.assert(
    drawn.hidden === false
      && drawn.hasBook
      && drawn.built
      && drawn.tabs.join(",") === "search,archive,import,folders,guests,servers"
      && drawn.pages.join(",") === "search,archive,import,folders,guests,servers"
      && drawn.selected.join(",") === "search"
      && drawn.shown.join(",") === "search"
      && drawn.panelRoles
      && drawn.corner
      && drawn.mcpActive === false
      && drawn.guests
      && drawn.servers
      && drawn.folders
      && drawn.toolsEmpty
      && drawn.callsEmpty
      && drawn.exportDisabled === true,
    `the loaded Chooser module builds the book and adopts every section as a page (${JSON.stringify(drawn)})`,
  );
  // A driver click moves the one visible page. The rail's own listener does
  // this; the check runs it, not a class written by the test.
  app.run('document.querySelector(".chooser-drivers").dispatchEvent({ type: "click", target: document.querySelector(\'[data-chooser-driver="archive"]\') })');
  const switched = app.run(`(() => {
    const win = window.AISystem6WindowManager.getWindow("chooser");
    return {
      selected: [...win.querySelectorAll(".chooser-drivers [data-chooser-driver].is-active")].map((tab) => tab.dataset.chooserDriver),
      shown: [...win.querySelectorAll("[data-chooser-page]")].filter((page) => !page.hidden).map((page) => page.dataset.chooserPage),
    };
  })()`);
  test.assert(
    switched.selected.join(",") === "archive" && switched.shown.join(",") === "archive",
    `clicking a driver's tab shows its page and hides the rest (${JSON.stringify(switched)})`,
  );
})();

// The About window is lazy the same way: about-desk.js installs the
// TypeScript window when the module loads, and its loader brings the islands
// bundle in first.
test.assert(
  typeof bootWindows.installAboutWindow === "function",
  "the boot windows bundle offers the About window's installer",
);
const aboutLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6AboutLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  aboutLoader.indexOf('"app/windows/boot-windows.js"') >= 0
    && aboutLoader.indexOf('"app/windows/boot-windows.js"') < aboutLoader.indexOf('"app/features/about-desk.js"'),
  "the About loader brings the boot windows bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/about-desk.js"),
  "window.AISystem6DeskBootWindows.installAboutWindow()",
  "about-desk.js installs the window when the module loads",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run("windowRegistry.about.lazy.ensure()");
  await app.run(`window.AISystem6About.open({ face: "overview" })`);
  const book = app.run(`({
    hidden: window.AISystem6WindowManager.getWindow("about").classList.contains("is-hidden"),
    title: document.querySelector("#about-title")?.textContent,
    tabs: document.querySelectorAll("[data-about-chapter]").length,
    active: document.querySelector("[data-about-chapter].is-active")?.dataset.aboutChapter,
    name: document.querySelector('[data-about-face="book"] .about-name')?.textContent,
    meter: document.querySelectorAll('[data-about-face="book"] .about-meter-row').length,
  })`);
  const expectedTitle = app.run('String(tr(workspaceProfile === workspaceProfileDesktop ? "about_finder" : "about_menu")).replace(/…$/, "")');
  test.assert(
    book.hidden === false && book.title === expectedTitle && book.tabs === 5 && book.active === "overview" && book.name === "AI System 6" && book.meter >= 3,
    `the loaded About module builds the book and draws the instrument (${JSON.stringify(book)})`,
  );
  await app.run(`window.AISystem6About.open({ face: "desk" })`);
  const stops = app.run('document.querySelectorAll("#about-chapter .about-route-stops .btn").length');
  test.assert(stops === 8, `the desk chapter draws the route's eight stops (${stops})`);
})();
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run(`(() => {
    document.querySelectorAll(".window.is-active").forEach((win) => win.classList.remove("is-active"));
    window.AISystem6WindowManager.getWindow("trash").classList.remove("is-hidden");
    window.AISystem6WindowManager.getWindow("trash").classList.add("is-active");
  })()`);
  await app.run("openFileInfo()");
  await new Promise((resolve) => setTimeout(resolve, 100));
  const info = app.run(`({
    hidden: window.AISystem6WindowManager.getWindow("fileInfo").classList.contains("is-hidden"),
    name: document.querySelector("#info-file-name")?.textContent,
    kind: document.querySelector("#info-file-kind")?.textContent,
  })`);
  test.assert(
    info.hidden === false && info.name === app.run('tr("trash")') && (info.kind || "").includes(app.run('tr("trash_kind")')),
    `the loaded File Info module shows the active Finder object (${JSON.stringify(info)})`,
  );
})();

// The Dictionary / System Help window is lazy the same way: its loader brings
// the islands bundle in first and dictionary-help.js installs it when the
// module loads. Its own module load is proven by the window drawing the System
// Help list, not by a name existing.
test.assert(
  typeof islands.installDictionaryWindow === "function",
  "the islands API offers the Dictionary window's installer",
);
test.assert(
  vmw.run("typeof renderDictionaryWords") === "undefined" && vmw.run("typeof renderSystemHelp") === "undefined",
  "loading the islands bundle alone does not install the Dictionary window",
);
islands.installDictionaryWindow();
test.assert(
  vmw.run("typeof renderDictionaryWords") === "function" && vmw.run("typeof renderSystemHelp") === "function",
  "installDictionaryWindow installs the names the desk calls it by",
);
const dictionaryLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6DictionaryHelpLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  dictionaryLoader.indexOf('"app/windows/index.js"') >= 0
    && dictionaryLoader.indexOf('"app/windows/index.js"') < dictionaryLoader.indexOf('"app/features/dictionary-help.js"'),
  "the Dictionary loader brings the islands bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/dictionary-help.js"),
  "installDictionaryWindow()",
  "dictionary-help.js installs the window when the module loads",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run("AISystem6LazyLoader.ensureDictionaryHelpModule()");
  await app.run("openSystemHelpEntry('outline')");
  const shown = app.run(`({
    rows: document.querySelectorAll("#system-help-list [data-help-entry]").length,
    selected: document.querySelector("#system-help-list .is-selected")?.dataset.helpEntry || "",
    title: document.querySelector("#system-help-detail h3")?.textContent || "",
    scope: document.querySelector("#system-help-scope").textContent,
  })`);
  test.assert(
    shown.rows > 0 && shown.selected === "outline" && shown.title.length > 0 && shown.scope.length > 0,
    `the loaded Dictionary module draws the System Help list and its entry (${JSON.stringify(shown)})`,
  );
})();

// The Translation Pad is lazy too, and its classic file is now only the
// installer and the application registration. Its names are already stubbed in
// config.js (openTranslationPad and friends), so `typeof` cannot prove the
// install timing; the API object and the drawing functions are what the
// installer adds.
test.assert(
  typeof islands.installTranslationPadWindow === "function",
  "the islands API offers the Translation Pad window's installer",
);
test.assert(
  vmw.run("typeof window.AISystem6TranslationPad") === "undefined"
    && vmw.run("typeof updateTranslationPadButtons") === "undefined",
  "loading the islands bundle alone does not install the Translation Pad window",
);
islands.installTranslationPadWindow();
test.assert(
  vmw.run("typeof window.AISystem6TranslationPad?.translate === 'function'")
    && vmw.run("typeof updateTranslationPadButtons === 'function'")
    && vmw.run("typeof translationPadSetStatus === 'function'"),
  "installTranslationPadWindow installs the API and the drawing names the pad's contract repaints through",
);
const translationPadLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("", \[([^\]]+)\]\);\n\/\/ The Dictionary/,
)?.[1] || "";
test.assert(
  translationPadLoader.indexOf('"app/windows/index.js"') >= 0
    && translationPadLoader.indexOf('"app/windows/index.js"') < translationPadLoader.indexOf('"app/features/translation-pad.js"'),
  "the Translation Pad loader brings the islands bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/translation-pad.js"),
  "installTranslationPadWindow()",
  "translation-pad.js installs the window when the module loads",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run("AISystem6LazyLoader.ensureTranslationPadModule()");
  await app.waitFor(() => app.run("!!window.AISystem6TranslationPad"));
  await app.run("openTranslationPad()");
  await app.waitFor(() => app.run('!window.AISystem6WindowManager.getWindow("translationPad").classList.contains("is-hidden")'));
  // The desk's application runtime mounts the window; this harness opens it
  // directly, so bind the controls the way the runtime would.
  await app.run("mountTranslationPadRuntime()");
  const shown = app.run(`(() => {
    const source = document.querySelector("#translation-pad-source");
    const focusedEmpty = document.activeElement === source;
    source.value = "这是一段需要翻译的文字。";
    source.dispatchEvent(new Event("input", { bubbles: true }));
    return {
      focusedEmpty,
      api: typeof window.AISystem6TranslationPad?.translate === "function",
      bound: window.AISystem6TranslationPad.resourceCount(),
      status: document.querySelector("#translation-pad-status").textContent,
      target: document.querySelector("#translation-pad-target").textContent,
      blocked: document.querySelector("#translation-pad-translate").getAttribute("aria-disabled") === "true",
    };
  })()`);
  test.assert(
    shown.api && shown.focusedEmpty && shown.bound > 0 && shown.status.length > 0 && shown.target.length > 0 && shown.blocked === false,
    `the loaded Translation Pad module installs and binds the window's controls (${JSON.stringify(shown)})`,
  );
})();

// The Time Machine window is lazy too: the bundle's own load installs nothing;
// time-machine.js installs it when the module loads, and its loader brings the
// islands bundle in first (template §2).
test.assert(
  typeof islands.installTimeMachineWindow === "function",
  "the islands API offers the Time Machine window's installer",
);
test.assert(
  vmw.run('typeof timeMachineShowHome') === "undefined" && vmw.run('typeof renderTimeMachineTabs') === "undefined",
  "loading the islands bundle alone does not install the Time Machine window",
);
islands.installTimeMachineWindow();
test.assert(
  vmw.run('typeof timeMachineShowHome') === "function" && vmw.run('typeof renderTimeMachineTabs') === "function",
  "installTimeMachineWindow installs the names the desk calls it by",
);
test.assert(
  vmw.run('typeof window.AISystem6TimeMachine?.attach') === "function",
  "the installer publishes the window's public API",
);
const timeMachineLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6TimeMachineLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  timeMachineLoader.indexOf('"app/windows/index.js"') >= 0
    && timeMachineLoader.indexOf('"app/windows/index.js"') < timeMachineLoader.indexOf('"app/features/time-machine.js"'),
  "Time Machine's lazy loader brings the islands bundle in first, so the installer exists when the module loads",
);
test.assertIncludes(
  read("app/features/time-machine.js"),
  "installTimeMachineWindow()",
  "time-machine.js installs the window when the module loads",
);

// The Theme Lab window is lazy too, and its classic file is now only the
// installer and the application registration (the window is TypeScript, in the
// lazy islands bundle). Its names appear when the module loads, not when the
// bundle does; the loader brings the islands bundle in first (template §2).
test.assert(
  typeof islands.installThemeLabWindow === "function",
  "the islands API offers the Theme Lab window's installer",
);
test.assert(
  vmw.run("typeof window.AISystem6ThemeLab") === "undefined",
  "loading the islands bundle alone does not install the Theme Lab window",
);
islands.installThemeLabWindow();
test.assert(
  vmw.run('typeof window.AISystem6ThemeLab?.cleanup === "function"')
    && vmw.run('typeof window.AISystem6ThemeLab?.sync === "function"')
    && vmw.run('typeof window.AISystem6ThemeLab?.measurePolishBoards === "function"'),
  "installThemeLabWindow installs the API the desk calls it by",
);
test.assert(
  vmw.run('typeof window.AISystem6ThemeLabInternals?.buildTokenIndexFromStyleSheets === "function"'),
  "installThemeLabWindow installs the pure authoring kernel the workbench contracts run",
);
test.assert(
  vmw.run("!!document.querySelector('[data-window=\"themeLab\"]')"),
  "installThemeLabWindow builds the window itself through the shell",
);
const themeLabLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6ThemeLabLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  themeLabLoader.indexOf('"app/windows/index.js"') >= 0
    && themeLabLoader.indexOf('"app/windows/index.js"') < themeLabLoader.indexOf('"app/features/theme-lab.js"'),
  "the Theme Lab loader brings the islands bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/theme-lab.js"),
  "installThemeLabWindow()",
  "theme-lab.js installs the window when the module loads",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run("AISystem6LazyLoader.ensureThemeLabModule()");
  await app.run('window.AISystem6WindowManager.openWindow("themeLab")');
  await app.waitFor(() => app.run('!!window.AISystem6WindowManager.getWindow("themeLab") && !window.AISystem6WindowManager.getWindow("themeLab").classList.contains("is-hidden")'));
  const shown = app.run(`(() => {
    const win = window.AISystem6WindowManager.getWindow("themeLab");
    return {
      exists: !!win,
      loaded: window.AISystem6ThemeLabLoaded === true,
      hidden: !!win?.classList.contains("is-hidden"),
      tabs: win?.querySelectorAll("[data-theme-lab-tab]").length || 0,
      panels: win?.querySelectorAll("[data-theme-lab-panel]").length || 0,
      eraTicks: win?.querySelectorAll("[data-theme-lab-era]").length || 0,
      appearance: win?.querySelector("[data-theme-lab-appearance]")?.textContent || "",
      range: win?.querySelector("[data-theme-lab-era-range]")?.value || "",
    };
  })()`);
  test.assert(
    shown.exists &&
      shown.loaded &&
      shown.hidden === false &&
      shown.tabs === 4 &&
      shown.panels === 4 &&
      shown.eraTicks > 0 &&
      shown.appearance.length > 0 &&
      shown.range !== "",
    `the loaded Theme Lab module builds and draws the window (${JSON.stringify(shown)})`,
  );
})();

// The Soundscape window is lazy too, and its classic file is now only the
// installer, the command names and the application registration (the window is
// TypeScript, in the lazy islands bundle). Its names appear when the module
// loads, not when the bundle does; the loader brings the islands bundle in
// first (template section 2).
test.assert(
  typeof islands.installSoundscapeWindow === "function",
  "the islands API offers the Soundscape window's installer",
);
test.assert(
  vmw.run("typeof window.AISystem6Soundscape") === "undefined",
  "loading the islands bundle alone does not install the Soundscape window",
);
islands.installSoundscapeWindow();
test.assert(
  vmw.run('typeof window.AISystem6Soundscape?.attach === "function"')
    && vmw.run('typeof window.AISystem6Soundscape?.ensureRuntime === "function"')
    && vmw.run('typeof window.AISystem6Soundscape?.runMenuCommand === "function"')
    && vmw.run('typeof window.AISystem6Soundscape?.subscribePlayer === "function"')
    && vmw.run('typeof window.AISystem6Soundscape?.getPlayerSnapshot === "function"')
    && vmw.run('typeof window.AISystem6Soundscape?.currentRepeatMode === "function"'),
  "installSoundscapeWindow installs the API the desk calls it by",
);
const soundscapeLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6SoundscapeLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  soundscapeLoader.indexOf('"app/windows/index.js"') >= 0
    && soundscapeLoader.indexOf('"app/windows/index.js"') < soundscapeLoader.indexOf('"app/features/soundscape.js"'),
  "the Soundscape loader brings the islands bundle in first, so the installer exists",
);
test.assertIncludes(
  read("app/features/soundscape.js"),
  "window.AISystem6DeskIslands?.installSoundscapeWindow",
  "soundscape.js installs the window when the module loads",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run("AISystem6LazyLoader.ensureSoundscapeModule()");
  await app.run('window.AISystem6WindowManager.openWindow("soundscape")');
  await app.waitFor(() => app.run('!!window.AISystem6WindowManager.getWindow("soundscape") && !window.AISystem6WindowManager.getWindow("soundscape").classList.contains("is-hidden")'));
  // The window is the extracted app's frame; the module is its player. attach()
  // has no built-in markup to bind any more, and must not fail for that.
  await app.run("window.AISystem6Soundscape.attach()");
  const shown = app.run(`(() => {
    const win = window.AISystem6WindowManager.getWindow("soundscape");
    const media = window.AISystem6Soundscape.getMediaSnapshot();
    return {
      exists: !!win,
      loaded: window.AISystem6SoundscapeLoaded === true,
      hidden: !!win?.classList.contains("is-hidden"),
      extracted: !!win?.classList.contains("extracted-app-window"),
      frame: !!win?.querySelector(".extracted-app-frame"),
      builtIn: !!document.getElementById("soundscape-toggle-play"),
      source: window.AISystem6Soundscape.getPlayerSnapshot().source,
      canSave: media.canSaveMoment,
      saved: Array.isArray(media.saved) ? media.saved.length : -1,
    };
  })()`);
  test.assert(
    shown.exists
      && shown.loaded
      && shown.hidden === false
      && shown.extracted
      && shown.frame
      && !shown.builtIn
      && shown.source === "none"
      && shown.canSave === false
      && shown.saved === 0,
    `the loaded Soundscape module is the player behind the extracted window's frame (${JSON.stringify(shown)})`,
  );
})();

const docsSlot = vmw.makeElement("div");
const note = vmw.makeElement("p");
note.textContent = "Loading…";
docsSlot.append(note);
const docs = [
  { id: "outline", label: "Outline" },
  { id: "manuscript", label: "Manuscript" },
  { id: "review", label: "Review Desk" },
];
mounts.paint("diskPeekDocs", docsSlot, { docs, selected: "manuscript" });
const tabs = () => docsSlot.children.filter((child) => child.tagName === "BUTTON");
test.assert(tabs().length === 3 && !docsSlot.children.includes(note), "the first paint replaces what the window left in the slot");
test.assert(
  tabs().map((tab) => tab.dataset.diskPeekDoc).join(",") === "outline,manuscript,review",
  "each stop is a tab keyed for the window's own click handler",
);
const selected = tabs().filter((tab) => tab.classList.contains("is-selected"));
test.assert(
  selected.length === 1 && selected[0].dataset.diskPeekDoc === "manuscript" && selected[0].getAttribute("aria-selected") === "true",
  "exactly the selected stop reads as selected, to the eye and to assistive technology",
);
test.assert(
  tabs().every((tab) => tab.getAttribute("role") === "tab" && tab.getAttribute("type") === "button" && tab.textContent.length > 0),
  "every stop is a labelled tab button",
);

const before = tabs();
mounts.paint("diskPeekDocs", docsSlot, { docs, selected: "review" });
test.assert(
  tabs().every((tab, index) => tab === before[index]),
  "changing the selection repaints in place: the same buttons, no rebuilt list",
);
test.assert(
  tabs().find((tab) => tab.classList.contains("is-selected"))?.dataset.diskPeekDoc === "review"
    && tabs().find((tab) => tab.dataset.diskPeekDoc === "manuscript").getAttribute("aria-selected") === "false",
  "and the selection moves with it",
);
mounts.paint("diskPeekDocs", docsSlot, { docs: docs.slice(1), selected: "review" });
test.assert(tabs().length === 2 && tabs()[0] === before[1], "a stop that is gone is removed and the rest are kept");

const factsSlot = vmw.makeElement("dl");
mounts.paint("diskPeekFacts", factsSlot, { rows: [["Released", "2026-10"], ["Words", "1,200"]] });
test.assert(
  factsSlot.children.map((child) => `${child.tagName}:${child.textContent}`).join("|") === "DT:Released|DD:2026-10|DT:Words|DD:1,200",
  "the facts are term and value pairs in order",
);
mounts.paint("diskPeekFacts", factsSlot, { rows: [["Released", "2026-11"], ["Words", "1,200"]] });
test.assert(factsSlot.children[1].textContent === "2026-11", "a changed value repaints in place");

mounts.release(docsSlot);
test.assert(docsSlot.children.length === 0, "release() empties the slot and hands it back to the window");

// 5. A boot window in TypeScript draws its own status cells from its eager
//    bundle: synchronously, in the task that decided them, with no lazy
//    bundle to wait for. TeachText's desk strip is the first such window.
//    (Until it moved, TeachText's classic code painted through the eager seam,
//    paintDeskIsland in config.js, and this block checked that the first paint
//    brought the lazy island bundle in and the newest state per slot landed.)
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  test.assert(
    app.run("typeof setTeachTextStatus === 'function' && typeof updateTeachTextDeskState === 'function' && typeof loadedTeachTextTabId === 'function'"),
    "TeachText's names are on the desk from boot, installed by its eager bundle",
  );
  const cellText = (id) => app.run(`document.querySelector("#${id}").textContent`);
  const drawnAtOnce = app.run(`(() => {
    teachTextBodyInput.value = "一段文字"; updateTeachTextDeskState();
    teachTextLastExportKind = "markdown"; teachTextLastExportAt = new Date().toISOString(); teachTextLastExportSnapshot = "一段文字"; updateTeachTextDeskState();
    return document.querySelector("#teachtext-export-state").textContent;
  })()`);
  test.assert(
    drawnAtOnce === app.run(`tr("teachtext_export_current", tr("teachtext_export_markdown"), formatTeachTextExportTime(teachTextLastExportAt))`),
    `the newest export state is the one drawn, in the same task (${drawnAtOnce})`,
  );
  test.assert(
    cellText("teachtext-mode-state") === app.run('tr("teachtext_mode_edit")')
      && cellText("teachtext-source-count") === app.run("teachTextSourceStateLabel(teachTextBodyInput.value)"),
    "the mode and source cells say what the module decided",
  );
  const exportCell = app.run('document.querySelector("#teachtext-export-state")');
  const textNode = exportCell.children[0];
  app.run('teachTextBodyInput.value = "一段文字，又改了"; updateTeachTextDeskState();');
  test.assert(
    exportCell.children[0] === textNode && cellText("teachtext-export-state") === app.run(`tr("teachtext_export_stale", tr("teachtext_export_markdown"), formatTeachTextExportTime(teachTextLastExportAt))`),
    "a change repaints the same text in place, synchronously",
  );
  test.assert(app.run('document.querySelector("#teachtext-export-state").hidden') === false, "and the cell's hidden state stays the module's");
  // The translation pass writes [data-i18n] cells' textContent on a language
  // change; the window must draw again over such a write, not into nodes it
  // detached.
  app.run('document.querySelector("#teachtext-export-state").textContent = "Not exported"; updateTeachTextDeskState();');
  test.assert(
    cellText("teachtext-export-state") === app.run(`tr("teachtext_export_stale", tr("teachtext_export_markdown"), formatTeachTextExportTime(teachTextLastExportAt))`),
    "a foreign textContent write (the translation pass) is drawn over at the next update",
  );
  app.run('teachTextBodyInput.value = "一段。\\n\\n又一段。"; updateTeachTextBoundaries();');
  test.assert(
    cellText("teachtext-boundary") === app.run('tr("draft_boundary", countTextWords(teachTextBodyInput.value.trim()), 2)'),
    "TeachText's boundary cell (words, paragraphs) is drawn by the window",
  );
  // The island bundle on its own (Disk Peek, the Project Hard Disk's empty
  // note bring it in): TeachText no longer does, so load it here.
  await app.run("AISystem6LazyLoader.ensureDeskIslandsModule()");
  test.assert(app.run("window.AISystem6DeskIslandsLoaded === true"), "the island bundle loads on its own");
  // The writing-route windows that are TypeScript appear with the route, not
  // with their bundle. Boot code reads `typeof updateQuestionSheetManuscriptTitle
  // === "function"` as "the writing route is here"; when the bundle installed
  // them on its own load, an island paint brought it in first and entering
  // Writing Studio threw on the missing linkedManuscriptTitle (2026-11-20).
  test.assert(
    app.run("typeof updateQuestionSheetManuscriptTitle === 'undefined' && typeof renderOutlineTree === 'undefined' && typeof rebuildFlowState === 'undefined' && (typeof openSectionDrafts !== 'function' || openSectionDrafts.name === 'lazyWritingFlowStub') && renderRebuildFlow.name === 'lazyWritingFlowStub'"),
    "the island bundle alone installs no writing-route window",
  );
  await app.run("AISystem6LazyLoader.ensureWritingFlowModule()");
  test.assert(
    app.run("typeof updateQuestionSheetManuscriptTitle === 'function' && typeof renderOutlineTree === 'function' && typeof rebuildFlowState === 'function' && renderRebuildFlow.name !== 'lazyWritingFlowStub' && openSectionDrafts.name !== 'lazyWritingFlowStub' && !!document.querySelector('[data-window=\"rebuildFlow\"]')"),
    "loading the writing route installs its TypeScript windows, the Rebuild Flow window among them",
  );
  // The Question Sheet's photo strip is the Question Sheet window's
  // (TypeScript since stack plan P3); which photos belong to the sheet is
  // core/question-sheet.js's, and a removal goes to the shared image store.
  // Two photographed notes in the shared image store, which is where the sheet's
  // photos live; the strip reads them through core/question-sheet.
  app.run(`
    imageAttachments.length = 0;
    const projectId = getActiveProject().id;
    imageAttachments.push(
      { id: "p1", projectId, surface: "questionSheet", name: "笔记.jpg", alt: "", dataUrl: "data:image/png;base64,AA==", createdAt: "2026-12-02T10:00:00.000Z" },
      { id: "p2", projectId, surface: "questionSheet", name: "board.png", alt: "白板", dataUrl: "data:image/png;base64,AA==", createdAt: "2026-12-02T09:00:00.000Z" },
    );
    renderQuestionSheetPhotos();
  `);
  const strip = app.run('document.querySelector("#question-sheet-photos")');
  const photos = strip.children;
  test.assert(
    !strip.classList.contains("is-hidden") && photos.length === 2
      && photos.every((item) => item.className === "question-sheet-photo" && item.children.map((child) => child.className).join("|") === "question-sheet-photo-thumb|question-sheet-photo-name|btn mini-btn question-sheet-photo-remove"),
    "each photographed note is a thumbnail, its name and a Remove button",
  );
  test.assert(
    photos[0].children[0].getAttribute("alt") === "笔记.jpg" && photos[1].children[0].getAttribute("alt") === "白板"
      && photos[1].children[1].textContent === "board.png" && photos[0].children[2].textContent === app.run('tr("remove")'),
    "the thumbnail's alt falls back to the file name, and the strip says Remove in the desk's language",
  );
  photos[1].children[2].dispatchEvent({ type: "click" });
  test.assert(JSON.stringify(app.run("imageAttachments.map((item) => item.id)")) === '["p1"]', "Remove hands the photo back to the image store, which drops that one and keeps the other");
  app.run("imageAttachments.length = 0; renderQuestionSheetPhotos();");
  test.assert(strip.classList.contains("is-hidden") && strip.children.length === 0, "with no photos the strip is empty and hidden");
  app.run('setDocMapSourceStatus({ scope: "teachtext" }, "DocMap 已接手")');
  test.assert(cellText("teachtext-selection-state") === "DocMap 已接手", "DocMap's hand-off note reaches the selection cell through the same island");
})();

// 6. Compact document stack island: identity for one document; disclosure for many.
{
  const stackSlot = vmw.makeElement("div");
  const opened = [];
  const closed = [];
  const host = {
    open: (id) => opened.push(id),
    close: (id) => closed.push(id),
    reorderKey: () => {},
    markClose: (button, unavailable) => {
      button.disabled = unavailable;
      button.classList.toggle("is-unavailable", unavailable);
    },
  };
  mounts.paint("tdiDocumentStack", stackSlot, {
    items: [{ id: "a", label: "第一章", compactLabel: "一", sublabel: "TeachText", dirty: false, closable: true, active: true }],
    documentsLabel: "Documents",
    closeLabel: "Close",
    host,
  });
  const single = stackSlot.querySelector(".tdi-stack-single");
  test.assert(
    !!single && single.getAttribute("aria-current") === "page" && !stackSlot.querySelector("details"),
    "one document draws as a passive identity, with no disclosure",
  );
  mounts.paint("tdiDocumentStack", stackSlot, {
    items: [
      { id: "a", label: "第一章", compactLabel: "一", sublabel: "TeachText", dirty: true, closable: true, active: false },
      { id: "b", label: "第二章", compactLabel: "二", sublabel: "TeachText", dirty: false, closable: false, active: true },
    ],
    documentsLabel: "Documents",
    closeLabel: "Close",
    host,
  });
  const details = stackSlot.querySelector("details.tdi-document-stack");
  const rows = [...(stackSlot.querySelectorAll(".tdi-stack-item") || [])];
  test.assert(
    !!details && rows.length === 2 && rows[1].classList.contains("is-active") && rows[0].classList.contains("is-dirty"),
    "two documents draw a details menu with the active and dirty rows marked",
  );
  stackSlot.querySelector(".tdi-stack-open")?.dispatchEvent({ type: "click" });
  test.assert(JSON.stringify(opened) === '["a"]', "opening a stack row hands the id back to the window");
  const closeButtons = [...(stackSlot.querySelectorAll(".tdi-stack-close") || [])];
  test.assert(closeButtons[1]?.disabled === true, "a non-closable document's close box is marked unavailable");
}

// 6b. The stack through the window's own renderer, in the full app: the
//     classic builder drew a fresh, closed <details> on every paint, so a
//     repaint (closing a document from the menu, a dirty mark) shut an open
//     menu. The island keeps its element; the renderer must keep that.
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  const paintStack = () => app.run(`AISystem6TdiRail.renderCompactStack(document.querySelector("#teachtext-tabs"), [{ id: "a", title: "第一章" }, { id: "b", title: "第二章" }], { activeId: "b" })`);
  paintStack();
  const stack = () => app.run('document.querySelector(\'.tdi-stack-host[data-tdi-stack-for="teachtext-tabs"] details.tdi-document-stack\')');
  test.assert(await app.waitFor(() => !!stack()), "renderTdiDocumentStack draws the TeachText stack through the island");
  const drawn = stack();
  drawn.open = true;
  paintStack();
  test.assert(stack() === drawn && drawn.open === false, "a repaint shuts an open stack menu, as the classic rebuild did");
})();

// 7. Picture Album: the TeachText window's view of the album (an island until
//    the window moved into TypeScript; stack plan P3). Run on a booted desk:
//    the empty Choose, then list mode's header and one item whose Insert puts
//    the picture's Markdown into the page.
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  app.run(`
    window.__chosen = 0;
    // The album is the project's pictures in the shared image store.
    projects.length = 0;
    projects.push({ id: "p-album", name: "Album", createdAt: "2026-11-20T00:00:00.000Z", updatedAt: "2026-11-20T00:00:00.000Z" });
    assignIsProjectMounted(true);
    assignActiveProjectId("p-album");
    assignSelectedProjectId("p-album");
    imageAttachments.length = 0;
    windowViewModes.imageManager = "icon";
    window.__label = document.querySelector('label.file-picker-button[for="teachtext-image-input"]');
    if (window.__label) window.__label.click = () => { window.__chosen += 1; };
    // The fake DOM's textarea has no setRangeText; a browser's replaces the range.
    teachTextBodyInput.setRangeText = function setRangeText(text, start, end) {
      this.value = this.value.slice(0, start) + text + this.value.slice(end);
    };
    renderTeachTextImageAttachments();
  `);
  const albumSlot = app.run("teachTextAttachmentsListEl");
  test.assert(
    albumSlot.querySelector(".teachtext-attachments-empty")?.textContent === app.run('tr("image_attachments_empty")'),
    "an empty album draws the Choose next-step button",
  );
  test.assert(
    app.run('document.querySelector("#image-manager-status").textContent') === app.run("`0 / ${teachTextImageAttachmentLimit}`"),
    "and the count cell says how full the album is",
  );
  albumSlot.querySelector(".teachtext-attachments-empty")?.dispatchEvent({ type: "click" });
  test.assert(app.run("window.__chosen") === 1, "the empty Choose taps the Add Images picker");
  app.run(`
    imageAttachments.push({ id: "pic1", projectId: "p-album", surface: "teachtext", name: "笔记.jpg", type: "image/jpeg", size: 2048, previewSize: 1024, previewDataUrl: "data:image/png;base64,AA==", createdAt: "2026-11-20T00:00:00.000Z", width: 800, height: 600 });
    windowViewModes.imageManager = "list";
    teachTextBodyInput.value = "";
    renderTeachTextImageAttachments();
  `);
  test.assert(
    !!albumSlot.querySelector(".image-manager-list-header")
      && albumSlot.querySelectorAll(".image-manager-item").length === 1
      && albumSlot.querySelector(".image-manager-item b")?.textContent === "笔记.jpg",
    "list mode draws the header and one item",
  );
  albumSlot.querySelector(".image-manager-actions .btn")?.dispatchEvent({ type: "click" });
  test.assert(
    app.run("teachTextBodyInput.value").includes("](aisystem6-image:pic1)"),
    "Insert hands the picture back to the window, which puts its Markdown in the page",
  );
})();

{
  const emptySlot = vmw.makeElement("div");
  let opened = 0;
  mounts.paint("finderEmptyObject", emptySlot, {
    title: "Project CD",
    body: "Burn a manuscript",
    iconClass: "mini-icon export-empty-icon",
    className: "finder-empty-object project-empty-object export-empty-note",
    onAction: () => { opened += 1; },
  });
  const card = emptySlot.querySelector("button.finder-empty-object");
  test.assert(
    !!card
      && card.querySelector("b")?.textContent === "Project CD"
      && card.querySelector("small")?.textContent === "Burn a manuscript"
      && card.querySelector(".export-empty-icon"),
    "finder empty object draws icon, title and body",
  );
  card?.dispatchEvent({ type: "click" });
  test.assert(opened === 1, "a click on the empty object hands back to the window");
}

// The SideAsk pad is lazy like the rest: its loader brings the islands bundle
// first, then the shared application shell, and sideask-pad.js installs the pad
// when that module loads. The pad builds its own window, so "it works" means the
// loaded module installs the names, the built window is the shipped anatomy,
// and the pad's own input listener enables Ask.
test.assert(
  typeof islands.installSideAskPadWindow === "function",
  "the islands API offers the SideAsk pad's installer",
);
test.assert(
  vmw.run("typeof sideAskPad === 'undefined'"),
  "loading the islands bundle alone installs no SideAsk pad",
);
islands.installSideAskPadWindow();
test.assert(
  vmw.run("typeof sideAskPad === 'function' && typeof askSideAskPad === 'function'"),
  "installSideAskPadWindow installs the names the desk calls the pad by",
);
const sideAskLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6SideAskPadLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  sideAskLoader.indexOf('"app/windows/index.js"') >= 0
    && sideAskLoader.indexOf('"app/windows/index.js"') < sideAskLoader.indexOf('"app/core/application-shell.js"')
    && sideAskLoader.indexOf('"app/core/application-shell.js"') < sideAskLoader.indexOf('"app/features/sideask-pad.js"'),
  "the SideAsk pad's lazy loader brings the islands bundle and the application shell in first",
);
test.assertIncludes(
  read("app/features/sideask-pad.js"),
  "installSideAskPadWindow()",
  "sideask-pad.js installs the pad when the module loads",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  // A loader that fails to install is a failed assertion below, not a crash.
  await app.run("windowRegistry.sideAskPad.lazy.ensure()").catch(() => {});
  test.assert(
    app.run("window.AISystem6SideAskPadLoaded === true && typeof sideAskPad === 'function'"),
    "the loaded SideAsk module installs the TypeScript pad",
  );
  await app.run('window.AISystem6WindowManager.openWindow("sideAskPad")').catch(() => {});
  await app.waitFor(() => app.run('!!document.querySelector(\'[data-window="sideAskPad"]\')'));
  // The registry's builtByModule ensure builds the window; the pad's own sync
  // is what marks its buttons, exactly as openSideAskPad() runs it.
  app.run("syncSideAskPad()");
  const drawn = app.run(`(() => {
    const win = document.querySelector('[data-window="sideAskPad"]');
    const field = document.querySelector("#sideask-pad-question");
    const ask = document.querySelector("#sideask-pad-ask");
    return {
      hidden: win.classList.contains("is-hidden"),
      windowClass: win.classList.contains("sideask-pad-window"),
      question: field?.tagName,
      bound: sideAskPad()?.question === field,
      status: document.querySelector("#sideask-pad-status").textContent,
      ask: ask.textContent,
      askBlocked: ask.getAttribute("aria-disabled") === "true" || ask.disabled,
      interviewHidden: document.querySelector("#sideask-pad-interview").hidden,
      temporary: !!document.querySelector(".sideask-pad-temporary"),
      row: document.querySelector(".button-row.is-one-line") !== null,
    };
  })()`);
  test.assert(
    drawn.hidden === false
      && drawn.windowClass
      && drawn.question === "TEXTAREA"
      && drawn.bound
      && drawn.status === app.run('tr("ready")')
      && drawn.ask === app.run('tr("ask")')
      && drawn.askBlocked === true
      && drawn.interviewHidden === true
      && drawn.temporary
      && drawn.row,
    `the loaded pad module builds the SideAsk window and its parts (${JSON.stringify(drawn)})`,
  );
  // The field's own input listener drives the buttons; the check runs it.
  app.run(`(() => {
    const field = document.querySelector("#sideask-pad-question");
    field.value = "What did the source say?";
    field.dispatchEvent({ type: "input" });
  })()`);
  test.assert(
    app.run('document.querySelector("#sideask-pad-ask").getAttribute("aria-disabled") !== "true"')
      && app.run('!document.querySelector("#sideask-pad-ask").disabled'),
    "typing into the pad's own field enables Ask through the installed sync",
  );
})();

// Note Pad rides the lazy small-windows bundle: opening it loads the bundle,
// mounting attaches the window's own listeners, and the slip renderer reads
// the desk's pages and paints the field. Removing the bundle's install makes
// this block throw at mountNotePadRuntime.
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run('window.AISystem6WindowManager.openWindow("notePad")').catch(() => {});
  await app.waitFor(() => app.run('document.querySelector(\'[data-window="notePad"]\')?.classList.contains("is-hidden") === false'));
  app.run("mountNotePadRuntime()");
  app.run("notePadPages = [{ text: 'a held thought', from: null }]; notePadPageIndex = 0; renderNotePadPage();");
  const drawn = app.run(`(() => {
    const field = document.querySelector("#note-pad-text");
    return {
      focusedField: field === notePadTextInput,
      value: field.value,
      sendBlocked: document.querySelector("#note-pad-send").disabled,
      slip: currentNotePadSlip().text,
      destination: notePadDestination,
    };
  })()`);
  test.assert(
    drawn.focusedField && drawn.value === "a held thought" && drawn.sendBlocked === false && drawn.slip === "a held thought",
    `opening Note Pad installs it: its renderer paints the slip and Send follows it (${JSON.stringify(drawn)})`,
  );
  app.run("cycleNotePadDestination()");
  test.assert(
    app.run("notePadDestination") === "scrapbook",
    "the window's own destination command cycles the shipped destination",
  );
  app.run("document.querySelector('#note-pad-text').dispatchEvent({ type: 'input' })");
  test.assert(
    app.run("notePadPages[0].text") === "a held thought",
    "the mount listener syncs the slip from the field",
  );
})();

// Clipboard rides the same lazy bundle: opening it installs its names, mount attaches
// its verbs, and the renderer paints the held text and the button states.
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run('window.AISystem6WindowManager.openWindow("clipboard")').catch(() => {});
  await app.waitFor(() => app.run('document.querySelector(\'[data-window="clipboard"]\')?.classList.contains("is-hidden") === false'));
  app.run("mountClipboardRuntime()");
  app.run("setClipboard('a held clipping', 'Reader')");
  const held = app.run(`(() => ({
    value: document.querySelector("#clipboard-text").value,
    meta: document.querySelector("#clipboard-meta").textContent,
    insertBlocked: document.querySelector("#clipboard-insert").disabled,
    clearBlocked: document.querySelector("#clipboard-clear").disabled,
    state: clipboardText,
  }))()`);
  test.assert(
    held.value === "a held clipping"
      && held.state === "a held clipping"
      && held.insertBlocked === false
      && held.clearBlocked === false,
    `opening Clipboard installs it: setClipboard paints the held text and the verbs (${JSON.stringify(held)})`,
  );
  app.run("clearClipboardWindow()");
  test.assert(
    app.run('document.querySelector("#clipboard-text").value') === ""
      && app.run('document.querySelector("#clipboard-insert").disabled') === true
      && app.run("clipboardText") === "",
    "the window's own Clear empties the held text and greys Insert",
  );
})();

// Key Caps is lazy: its loader brings the islands bundle first, and
// command-sheet.js installs the command sheet, shortcut grid and character map
// when that module loads. The installed AISystem6CommandSheet is also the
// loader's flag, so a missing installer is a failed lazy load.
test.assert(
  typeof islands.installKeyCapsWindow === "function",
  "the islands API offers the Key Caps window's installer",
);
test.assert(
  vmw.run("window.AISystem6CommandSheet === undefined"),
  "loading the islands bundle alone installs no Key Caps surface",
);
const keyCapsGlobalsBefore = new Set(vmw.run("Object.keys(window)"));
islands.installKeyCapsWindow();
test.assert(
  vmw.run("typeof window.AISystem6CommandSheet?.render === 'function' && typeof insertCharacter === 'function'"),
  "installKeyCapsWindow installs the API and the character insert",
);
// The classic module put exactly these two on window: the frozen API object
// (also the loader's flag) and the character map's insert, which wireup calls.
// The sheet's own functions live on that object, never as bare globals such as
// window.render or window.rows.
const keyCapsGlobalsAdded = vmw.run("Object.keys(window)").filter((name) => !keyCapsGlobalsBefore.has(name)).sort();
test.assert(
  JSON.stringify(keyCapsGlobalsAdded) === JSON.stringify(["AISystem6CommandSheet", "insertCharacter"])
    && vmw.run("['render', 'rows', 'matches', 'renderShortcutGrid', 'getCharacterInsertTarget'].every((name) => !(name in window))"),
  `installKeyCapsWindow adds only the names the desk reads (${JSON.stringify(keyCapsGlobalsAdded)})`,
);
const keyCapsLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6CommandSheet", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  keyCapsLoader.indexOf('"app/windows/index.js"') >= 0
    && keyCapsLoader.indexOf('"app/windows/index.js"') < keyCapsLoader.indexOf('"app/features/command-sheet.js"'),
  "the Key Caps lazy loader brings the islands bundle in first",
);
test.assertIncludes(
  read("app/features/command-sheet.js"),
  "installKeyCapsWindow()",
  "command-sheet.js installs the window when the module loads",
);
await (async () => {
  const app = await createAppBoot();
  await app.settleBoot();
  await app.run("AISystem6LazyLoader.ensureCommandSheetModule()");
  app.run('window.AISystem6WindowManager.openWindow("keyCaps")');
  await app.waitFor(() => app.run('!!document.querySelector(\'[data-window="keyCaps"] .command-sheet\')'));
  app.run("window.AISystem6CommandSheet.render()");
  const drawn = app.run(`(() => {
    const win = document.querySelector('[data-window="keyCaps"]');
    const grid = document.querySelector("#shortcut-grid");
    return {
      hidden: win.classList.contains("is-hidden"),
      sheet: !!win.querySelector(".command-sheet"),
      rows: win.querySelectorAll(".command-sheet-row").length,
      grid: grid?.children.length || 0,
      gridEntries: keyboardShortcutRegistry.filter((entry) => entry.keyCaps).length,
      search: !!win.querySelector("#command-sheet-search"),
      title: win.querySelector(".command-sheet-title")?.textContent,
    };
  })()`);
  test.assert(
    drawn.hidden === false
      && drawn.sheet
      && drawn.rows > 0
      && drawn.grid === drawn.gridEntries * 2
      && drawn.search,
    `the loaded Key Caps module builds the command sheet and the shortcut grid (${JSON.stringify(drawn)})`,
  );
  // The character map's gesture targets the writer's last field.
  app.run(`(() => {
    // A detached field, because the fake DOM has no document.contains and its
    // textarea has no setRangeText; a browser has both (the character map's
    // real path is exercised in the real-browser parity probe).
    window.__charTarget = document.createElement("textarea");
    window.__charTarget.setRangeText = function setRangeText(text, start, end) {
      this.value = this.value.slice(0, start) + text + this.value.slice(end);
    };
    document.contains = (node) => node === window.__charTarget;
    lastTextTarget = window.__charTarget;
    insertCharacter("★");
  })()`);
  test.assert(
    app.run("window.__charTarget.value") === "★",
    "the installed character insert puts the character in the writer's last field",
  );
})();

// Calculator rides the lazy small-windows bundle: opening it installs its
// names and draws the keypad, and pressing the keys through the grid computes.
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run('window.AISystem6WindowManager.openWindow("calculator")').catch(() => {});
  await app.waitFor(() => app.run('document.querySelector(\'[data-window="calculator"]\')?.classList.contains("is-hidden") === false'));
  app.run("mountCalculatorRuntime()");
  const press = (key) => app.run(
    `calculatorKeys.dispatchEvent({ type: "click", target: document.querySelector('[data-calc="${key}"]') })`,
  );
  press("clear");
  for (const key of ["1", "+", "2", "="]) press(key);
  const drawn = app.run(`({
    value: document.querySelector("#calculator-display").value,
    visible: !document.querySelector('[data-window="calculator"]').classList.contains("is-hidden"),
  })`);
  test.assert(
    drawn.visible && drawn.value === "3",
    `opening Calculator installs it and its keypad adds through the grid (${JSON.stringify(drawn)})`,
  );
  app.run('pressCalculatorKey("clear"); pressCalculatorKey("7"); pressCalculatorKey("*"); pressCalculatorKey("8"); pressCalculatorKey("=")');
  test.assert(app.run('document.querySelector("#calculator-display").value') === "56", "the multiply key paints its display glyph and computes");
})();

// Writing Bell rides the same lazy bundle: opening it installs its names,
// mount attaches the verbs, and Start/Pause/reset drive
// the shipped cells through the installed state.
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run('window.AISystem6WindowManager.openWindow("writingBell")').catch(() => {});
  await app.waitFor(() => app.run('document.querySelector(\'[data-window="writingBell"]\')?.classList.contains("is-hidden") === false'));
  app.run("mountWritingBellRuntime()");
  app.run("resetWritingBell()");
  app.run("startWritingBell()");
  const running = app.run(`(() => ({
    running: getWritingBellState().running,
    startBlocked: document.querySelector("#writing-bell-start").disabled,
    pauseBlocked: document.querySelector("#writing-bell-pause").disabled,
    status: document.querySelector("#writing-bell-status").textContent,
    display: document.querySelector("#writing-bell-time").textContent,
  }))()`);
  test.assert(
    running.running
      && running.startBlocked === true
      && running.pauseBlocked === false
      && running.display.length > 0,
    `opening Writing Bell installs it: Start runs and disables itself (${JSON.stringify(running)})`,
  );
  app.run("pauseWritingBell()");
  test.assert(
    app.run("getWritingBellState().running") === false
      && app.run('document.querySelector("#writing-bell-pause").disabled') === true,
    "Pause stops the interval and greys itself",
  );
  app.run("setWritingBellMode(\'break\')");
  test.assert(
    app.run("getWritingBellState().mode") === "break"
      && app.run('document.querySelector(\'[data-bell-mode="break"]\').classList.contains("is-active")'),
    "the mode row changes the bell and marks itself",
  );
  app.run("resetWritingBell()");
})();

// Puzzle rides the same lazy bundle: mount attaches the board's one
// listener, render draws the 16 buttons, and a legal move goes through the
// shipped grid and wins.
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run('window.AISystem6WindowManager.openWindow("puzzle")').catch(() => {});
  await app.waitFor(() => app.run('document.querySelector(\'[data-window="puzzle"]\')?.classList.contains("is-hidden") === false'));
  app.run("mountPuzzleRuntime()");
  // One move from solved: the blank at index 14, tile 15 beside it.
  app.run("puzzleTiles = [...solvedPuzzleTiles().slice(0, 14), 0, 15]; puzzleMoves = 0; renderPuzzle();");
  const board = app.run(`(() => ({
    tiles: document.querySelectorAll("#puzzle-board .puzzle-tile").length,
    blank: document.querySelector("#puzzle-board .puzzle-blank")?.dataset.puzzleIndex,
    movable: document.querySelector('[data-puzzle-index="15"]')?.disabled,
    moves: document.querySelector("#puzzle-moves")?.textContent,
  }))()`);
  test.assert(
    board.tiles === 16 && board.blank === "14" && board.movable === false,
    `opening Puzzle installs it: render draws 16 tiles and only legal moves stay enabled (${JSON.stringify(board)})`,
  );
  app.run('puzzleBoardEl.dispatchEvent({ type: "click", target: document.querySelector(\'[data-puzzle-index="15"]\') })');
  const won = app.run(`(() => ({
    solved: puzzleTileIsSolved(),
    moves: puzzleMoves,
    movesText: document.querySelector("#puzzle-moves")?.textContent,
    board: document.querySelectorAll("#puzzle-board .puzzle-tile").length,
  }))()`);
  test.assert(
    won.solved && won.moves === 1 && won.board === 16 && (won.movesText || "").includes("1"),
    `a legal move through the board's own listener solves the last pair (${JSON.stringify(won)})`,
  );
  app.run("newPuzzleGame({ announce: false })");
  test.assert(
    app.run("getPuzzleState().tiles.length") === 16 && app.run("puzzleTileIsSolved()") === false,
    "New Game deals a playable 16-tile board",
  );
})();

// Project Info is a static window painted by the same lazy bundle (its entry
// point is a config.js stub that loads it first): its record
// layer stays classic and the window writes the six cells.
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  app.run(`(() => {
    projects.push({ id: "p-info", name: "Info Test", createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-02T00:00:00.000Z" });
    activeProjectId = "p-info";
    chatFiles.push({ id: "f-info", projectId: "p-info", body: "one two" });
    scraps.push({ id: "s-info", projectId: "p-info" });
    projectReferences.push({ id: "r-info", projectId: "p-info" });
    openProjectInfo();
  })()`);
  await app.waitFor(() => app.run('document.querySelector(\'[data-window="projectInfo"]\')?.classList.contains("is-hidden") === false'));
  const drawn = app.run(`(() => ({
    name: document.querySelector("#info-project-name").textContent,
    files: document.querySelector("#info-file-count").textContent,
    scraps: document.querySelector("#info-scrap-count").textContent,
    refs: document.querySelector("#info-ref-count").textContent,
    words: document.querySelector("#info-word-count").textContent,
    created: document.querySelector("#info-project-created").textContent,
    modified: document.querySelector("#info-project-modified").textContent,
  }))()`);
  test.assert(
    drawn.name === "Info Test"
      && drawn.files === "1"
      && drawn.scraps === "1"
      && drawn.refs === "1"
      && drawn.words === "2"
      && drawn.created !== "--"
      && drawn.modified !== "--",
    `the stubbed entry point loads Project Info: it paints the mounted project's six cells (${JSON.stringify(drawn)})`,
  );
})();

// Notification Center rides the same lazy bundle: a pushed message appears in the
// list, the summary counts it, and drawing the center clears the unread mark.
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  const before = app.run("systemNotifications.length");
  app.run('pushSystemNotification("A message for the center")');
  await app.run('window.AISystem6WindowManager.openWindow("notificationCenter")').catch(() => {});
  app.run("renderNotificationCenter()");
  const drawn = app.run(`(() => ({
    visible: !document.querySelector('[data-window="notificationCenter"]').classList.contains("is-hidden"),
    rows: document.querySelectorAll("#notification-center-list .notification-item").length,
    messages: [...document.querySelectorAll("#notification-center-list .notification-item b")].map((b) => b.textContent),
    unread: unreadSystemNotifications,
  }))()`);
  test.assert(
    drawn.visible
      && drawn.rows === before + 1
      && drawn.messages.includes("A message for the center")
      && drawn.unread === 0,
    `opening Notification Center installs it: a pushed message is drawn and the unread mark clears (${JSON.stringify(drawn)})`,
  );
})();

// The Finishing Receipt is lazy like the rest: its loader brings the islands
// bundle and the application shell first, project-cd-print.js installs the
// window when it loads, and the installed entry point builds and fills it.
test.assert(
  typeof bootWindows.installFinishingReceiptWindow === "function",
  "the boot windows bundle offers the Finishing Receipt window's installer",
);
// Boot preloads the Project CD module (core/boot.js), so the receipt's names
// are installed before the first open; the installer itself only builds the
// window and puts those names on window.
test.assertIncludes(
  read("app/core/boot.js"),
  "ensureProjectCdPrintModule()",
  "boot preloads the module that installs the receipt",
);
bootWindows.installFinishingReceiptWindow();
test.assert(
  vmw.run("typeof buildFinishingReceipt === 'function' && !!document.querySelector('[data-window=\"finishingReceipt\"]')"),
  "installFinishingReceiptWindow builds the window and installs the receipt arithmetic",
);
const receiptLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("[^"]*", \[([^\]]*project-cd-print\.js[^\]]*)\]/,
)?.[1] || "";
test.assert(
  receiptLoader.indexOf('"app/windows/boot-windows.js"') >= 0
    && receiptLoader.indexOf('"app/windows/boot-windows.js"') < receiptLoader.indexOf('"app/features/project-cd-print.js"'),
  "the Project CD loader brings the boot windows bundle in first",
);
test.assertIncludes(
  read("app/features/project-cd-print.js"),
  "installFinishingReceiptWindow()",
  "project-cd-print.js installs the window when the module loads",
);
await (async () => {
  const app = await createAppBoot();
  await app.settleBoot();
  await app.run("AISystem6LazyLoader.ensureProjectCdPrintModule()");
  // The window is opened first (the burn does this), then the receipt fills it;
  // the session-restore attach must not see a selected disc and clear it.
  // A real mounted disc with one burned item, so the attach finds a selection to keep.
  app.run('assignIsProjectMounted(true); assignActiveProjectId("cd-project"); projectCdItems.length = 0; projectCdItems.push({ id: "cd-1", projectId: "cd-project", title: "暖气片.md" })');
  await app.run('window.AISystem6WindowManager.openWindow("finishingReceipt")');
  await app.run(`openFinishingReceipt({
    id: "cd-1",
    title: "暖气片.md",
    body: "暖气片响了一夜。",
    burnedAt: "2026-11-15T12:00:00.000Z",
    metadata: { wordCount: 7 },
  })`);
  await app.waitFor(() => app.run('document.querySelector(\'[data-window="finishingReceipt"]\')?.classList.contains("is-hidden") === false'));
  const drawn = app.run(`(() => ({
    visible: !document.querySelector('[data-window="finishingReceipt"]').classList.contains("is-hidden"),
    name: document.querySelector("#finishing-receipt-name").textContent,
    kind: document.querySelector("#finishing-receipt-kind").textContent,
    rows: document.querySelectorAll("#finishing-receipt-stats dt").length,
    words: [...document.querySelectorAll("#finishing-receipt-stats dt")].map((dt) => dt.textContent),
    kept: !document.querySelector("#finishing-receipt-kept").hidden,
  }))()`);
  test.assert(
    drawn.visible
      && drawn.name === "暖气片"
      && drawn.kind !== ""
      && drawn.rows >= 1
      && drawn.words.includes(app.run('tr("receipt_words")'))
      && drawn.kept === false,
    `the boot bundle installs Finishing Receipt: the burned disc's facts fill the window (${JSON.stringify(drawn)})`,
  );
})();

// Context Panel rides the same bundle: it writes the list from the retrieval
// model's records and clears the empty marker.
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  app.run(`(() => {
    window.AISystem6WindowManager.openWindow("contextPanel");
    lastRetrievedContextItems = [
      { id: "ctx-1", kind: "scrap", content: "a boundary record", included: true, excluded: false },
      { id: "ctx-2", kind: "file", content: "a dropped record", included: false, excluded: false },
    ];
    window.lastContextLoadout = null;
    renderContextPanel();
  })()`);
  const drawn = app.run(`(() => {
    const win = document.querySelector('[data-window="contextPanel"]');
    return {
      visible: !win.classList.contains("is-hidden"),
      empty: win.hasAttribute("data-empty"),
      items: [...document.querySelectorAll("#context-panel-list .context-item")].map((item) => ({
        cls: item.className,
        body: item.querySelector(".context-body")?.textContent,
      })),
      titles: [...document.querySelectorAll("#context-panel-list .context-section-title")].map((title) => title.textContent),
    };
  })()`);
  test.assert(
    drawn.empty === false
      && drawn.items.length === 2
      && drawn.items[0]?.body === "a boundary record"
      && (drawn.items[1]?.cls || "").includes("is-dropped")
      && drawn.titles.length >= 1,
    `the boot bundle installs Context Panel: the retrieval records fill the list (${JSON.stringify(drawn)})`,
  );
})();

// The Stickies window is lazy with its classic module (features/stickies.js):
// the bundle's own load must not install its names, its loader brings the
// islands bundle in first, the module installs the window, and a real desk
// loads it through the registry's loader and reads the window it draws.
test.assert(
  typeof islands.installStickiesWindow === "function",
  "the islands API offers the Stickies window's installer",
);
test.assert(
  vmw.run("typeof openStickies") === "undefined"
    && vmw.run("typeof renderStickies") === "undefined"
    && vmw.run("typeof bootStickies") === "undefined",
  "loading the islands bundle alone does not install the Stickies window",
);
const stickiesLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\("AISystem6StickiesLoaded", \[([^\]]+)\]/,
)?.[1] || "";
test.assert(
  stickiesLoader.indexOf('"app/windows/index.js"') >= 0
    && stickiesLoader.indexOf('"app/windows/index.js"') < stickiesLoader.indexOf('"app/features/stickies.js"'),
  "Stickies' lazy loader brings the islands bundle in first, so the installer exists when the module loads",
);
test.assertIncludes(
  read("app/features/stickies.js"),
  "installStickiesWindow()",
  "stickies.js installs the window when the module loads",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  // A restored desk: one open capture in the Inbox and one note, with the
  // migration already done, so opening reads the list instead of copying piles.
  app.run(`
    deskPersistenceWritable = true;
    stickiesMigrated = true;
    deskStickies = [
      { id: "sb1", kind: "action", inbox: true, text: "ring the printer", done: false, doneAt: "", colour: "yellow", projectId: "", projectName: "", createdAt: "2026-08-01T00:00:00.000Z", updatedAt: "2026-08-01T00:00:00.000Z", pin: null, held: null, from: "" },
      { id: "sb2", kind: "note", inbox: false, text: "a line I kept", done: false, doneAt: "", colour: "blue", projectId: "", projectName: "", createdAt: "2026-07-01T00:00:00.000Z", updatedAt: "2026-07-01T00:00:00.000Z", pin: null, held: null, from: "" },
    ];
  `);
  await app.run("windowRegistry.todo.lazy.ensure()");
  test.assert(
    app.run("window.AISystem6StickiesLoaded === true && window.AISystem6DeskIslandsLoaded === true && typeof bootStickies === 'function'"),
    "the registry's loader loads Stickies' module, which installs the TypeScript window",
  );
  await app.run('window.AISystem6WindowManager.openWindow("todo")');
  await app.waitFor(() => app.run('!!document.querySelector(\'[data-window="todo"]\')'));
  app.run("attachStickies(); renderStickies();");
  const drawn = app.run(`(() => {
    const win = document.querySelector('[data-window="todo"]');
    const tabs = [...document.querySelectorAll("[data-stickies-view]")];
    const rows = [...document.querySelectorAll("#stickies-list .stickies-row")];
    return {
      hidden: win.classList.contains("is-hidden"),
      windowClass: win.classList.contains("stickies-window"),
      tabs: tabs.map((tab) => tab.textContent),
      // Counts show on the three views a number asks for: the Inbox capture is
      // also what Review lists until it is clarified.
      expectedTabs: ["inbox", "next", "notes", "held", "done", "review"].map((view) => view === "inbox" || view === "review" ? tr("stickies_view_" + view) + " 1" : tr("stickies_view_" + view)),
      tabStops: tabs.filter((tab) => tab.tabIndex === 0).length,
      rows: rows.map((row) => row.dataset.stickyId),
      detail: !document.querySelector("#stickies-detail").hidden,
      text: document.querySelector("#stickies-text").value,
      count: document.querySelector("#stickies-count").textContent,
      expectedCount: tr("stickies_count", 1, 0),
    };
  })()`);
  test.assert(
    drawn.hidden === false
      && drawn.windowClass
      && drawn.tabs.length === 6
      && JSON.stringify(drawn.tabs) === JSON.stringify(drawn.expectedTabs)
      && drawn.tabStops === 1
      && JSON.stringify(drawn.rows) === JSON.stringify(["sb1"])
      && drawn.detail === true
      && drawn.text === "ring the printer"
      && drawn.count === drawn.expectedCount,
    `the loaded Stickies window opens on the Inbox with its tabs, list, detail and count (${JSON.stringify(drawn)})`,
  );
})();

// The Control Strip is lazy with its classic module (features/control-strip.js):
// the bundle's own load must not install its names, its loader brings the
// islands bundle in first, the module installs the window, and a real desk
// loads it through that loader and reads the strip and its settings rows.
test.assert(
  typeof islands.installControlStripWindow === "function",
  "the islands API offers the Control Strip's installer",
);
test.assert(
  vmw.run("typeof enable") === "undefined"
    && vmw.run("typeof refreshStrip") === "undefined"
    && vmw.run("typeof renderAllModules") === "undefined",
  "loading the islands bundle alone installs no Control Strip API",
);
const controlStripLoader = read("app/core/config.js").match(
  /createLazyModuleLoader\(\s*"AISystem6ControlStripLoaded",[\s\S]*?\[\s*([^\]]+)\]/,
)?.[1] || "";
test.assert(
  controlStripLoader.indexOf('"app/windows/index.js"') >= 0
    && controlStripLoader.indexOf('"app/windows/index.js"') < controlStripLoader.indexOf('"app/features/control-strip.js"'),
  "the Control Strip's lazy loader brings the islands bundle in first, so the installer exists when the module loads",
);
test.assertIncludes(
  read("app/features/control-strip.js"),
  "installControlStripWindow()",
  "control-strip.js installs the window when the module loads",
);
await (async () => {
  const app = await pooledBoot();
  await app.settleBoot();
  await app.run("AISystem6LazyLoader.ensureControlStripModule()");
  test.assert(
    app.run('window.AISystem6ControlStripLoaded === true && window.AISystem6DeskIslandsLoaded === true && typeof renderAllModules === "function"'),
    "the registry's loader loads the islands bundle first, then the Control Strip module installs the TypeScript window",
  );
  app.run("setControlStripState({ enabled: true }); window.AISystem6ControlStrip.enable();");
  await app.waitFor(() => app.run('!!document.querySelector(".control-strip-module")'));
  const drawn = app.run(`(() => {
    const mount = document.querySelector(".control-strip");
    return {
      enabled: window.AISystem6ControlStrip.isEnabled(),
      mountIsApiMount: window.AISystem6ControlStrip.getMount() === mount,
      edge: mount?.dataset.edge,
      collapsed: mount?.classList.contains("is-collapsed"),
      modules: [...document.querySelectorAll(".control-strip-module")].map(
        (button) => button.dataset.controlStripModule,
      ),
      settingsRows: [...document.querySelectorAll("#control-strip-module-list .control-strip-module-row")].map(
        (row) => row.dataset.controlStripSettingsModule,
      ),
    };
  })()`);
  test.assert(
    drawn.enabled === true
      && drawn.mountIsApiMount === true
      && drawn.edge === "left"
      && drawn.collapsed === false
      && drawn.modules.includes("clock")
      && drawn.modules.includes("appearance")
      && drawn.settingsRows.length === 11,
    `the loaded Control Strip draws its modules and settings rows on the real desk (${JSON.stringify(drawn)})`,
  );
  app.run('document.querySelector(".control-strip-handle").dispatchEvent(new Event("click"))');
  test.assert(
    app.run('document.querySelector(".control-strip").classList.contains("is-collapsed")'),
    "the installed strip's handle collapses it",
  );
  app.run('document.querySelector(".control-strip-handle").dispatchEvent(new Event("click"))');
  app.run("window.AISystem6ControlStrip.disable();");
  test.assert(
    app.run('!document.querySelector(".control-strip") && window.AISystem6ControlStrip.getMount() === null && window.AISystem6ControlStrip.isEnabled() === false'),
    "disabling removes the installed strip from the desk",
  );
})();

test.finish();
