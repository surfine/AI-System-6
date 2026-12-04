#!/usr/bin/env node
// Bonsai City real-browser play-through / 盆景城市浏览器实玩.
//
// Spec BONSAI-PLAYABLE §4.5 and §3.11: start a new 128² city through the
// real UI and play it the way a person would — drag a road, place a coal
// plant, run a power line, zone homes, factories and shops, place a water
// tower and a police station, press Play — and record what the player sees:
// how long until the first buildings and residents, whether zoom, rotate,
// centre and minimap jumps keep the city, whether problem flags appear on a
// stranded block, what the advisors and the query balloon say, and whether
// save, reload and reopen bring back the same city. It also measures the
// browser budget: frame rate while panning at fast speed and long tasks,
// with a CPU profile that says which script the long tasks were spent in.
//
// Bonsai City runs in a same-origin iframe (apps/bonsai-city/city/). Game
// globals (BonsaiCity, BonsaiCanvasRenderer) and map DOM live in that frame;
// the desk still owns menus, openWindow and handleAction for bonsai-* menu
// commands. Clicks on the map use page coordinates = iframe box + frame-
// local client coordinates.
//
// This is an instrument, not a gate: it writes screenshots and metrics.json
// per scenario under --output (default dist/bonsai-play/) and prints OK/NO
// lines; exit 1 only when the play itself could not be carried out.
//
// Usage: node tooling/play-bonsai-browser.mjs [--output DIR] [--only ID]
//        [--hardware] [--profile] [--stop-after-build]
// Needs a built app (npm run build:app). By default Chromium runs on
// SwiftShader software GL, as audit:bonsai-acceptance does; --hardware drops
// those flags AND selects the full `chromium` channel (the default headless
// shell can disable the GPU), so a machine with a GPU actually uses it (without
// one, Chromium falls back to CPU raster). With --hardware the real
// SystemInfo.getInfo() GPU renderer/devices/feature status is recorded in
// report.gpu. --profile opts into the CPU Profiler (1000 µs sampling) as a
// diagnostic; the default timing run never samples, so the FPS/long-task
// figures stay unperturbed. --stop-after-build ends each scenario after the
// build and the power-path queries, for diagnosing gestures.

import { spawn } from "node:child_process";
import { get } from "node:http";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, writeFileSync } from "node:fs";
try { if (process.stdout._handle?.setBlocking) process.stdout._handle.setBlocking(true); } catch {}

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const argv = process.argv.slice(2);
const option = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const outputDir = resolve(option("--output") || join(root, "dist", "bonsai-play"));
const onlyId = option("--only");
const hardware = argv.includes("--hardware");
const profile = argv.includes("--profile");
const stopAfterBuild = argv.includes("--stop-after-build");

const SCENARIOS = Object.freeze([
  { id: "classic-en", theme: "classic", language: "en" },
  { id: "liquid-zh", theme: "liquid-glass", language: "zh" },
]);
const VIEWPORT = Object.freeze({ width: 1280, height: 800, dpr: 2 });
const SEED = "20260926";
const FIRST_RESIDENTS_BUDGET_MS = 5 * 60 * 1000;
// Spec 3.11: median ≥ 50 fps while panning at fast speed, no task > 50 ms.
const BROWSER_BUDGET = Object.freeze({ medianFps: 50, longTaskMs: 50 });
// Opt-in CPU Profiler sampling interval (microseconds). The profiler is only
// started under --profile; default timing runs pay no sampling cost.
const PROFILE_SAMPLING_INTERVAL_US = 1000;
const CITY_FRAME_URL = /\/apps\/bonsai-city\/city\//;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
function httpReady(url) {
  return new Promise((done) => {
    const request = get(url, (response) => { response.resume(); done(Boolean(response.statusCode && response.statusCode < 500)); });
    request.on("error", () => done(false));
    request.setTimeout(1000, () => { request.destroy(); done(false); });
  });
}
async function freePort() {
  return await new Promise((done, fail) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => { const { port } = server.address(); server.close(() => done(port)); });
    server.on("error", fail);
  });
}
async function startServer() {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["apps/server/server.ts"], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: "ignore" });
  const started = Date.now();
  while (Date.now() - started < 15000) {
    if (await httpReady(url)) return { child, url };
    await wait(150);
  }
  child.kill("SIGTERM");
  throw new Error("server did not become ready");
}
const median = (values) => { const sorted = [...values].sort((a, b) => a - b); return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0; };

async function cityFrameOf(page) {
  const frame = page.frame({ url: CITY_FRAME_URL });
  if (!frame) throw new Error("Bonsai City frame is not attached");
  return frame;
}

async function waitCityFrame(page) {
  await page.waitForSelector('[data-window="bonsaiCity"]:not(.is-hidden) iframe', { timeout: 20000 });
  await page.waitForFunction(() => {
    const iframe = document.querySelector('[data-window="bonsaiCity"] iframe');
    return Boolean(iframe?.contentWindow?.BonsaiCity);
  }, null, { timeout: 30000 });
  const frame = await cityFrameOf(page);
  await frame.waitForFunction(() => !!window.BonsaiCity, null, { timeout: 30000 });
  return frame;
}

async function iframePageOffset(page) {
  const box = await page.evaluate(() => {
    const r = document.querySelector('[data-window="bonsaiCity"] iframe')?.getBoundingClientRect();
    return r ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
  });
  if (!box) throw new Error("Bonsai City iframe has no box");
  return { x: box.x, y: box.y };
}

async function toPagePoint(page, local) {
  if (!local) return null;
  const offset = await iframePageOffset(page);
  return { x: offset.x + local.x, y: offset.y + local.y };
}

// Press a control the way the acceptance gate does: prove it is visible,
// enabled and uncovered, then click it (see verify-bonsai-acceptance press()).
async function press(locator) {
  const target = locator.first();
  await target.waitFor({ state: "attached", timeout: 10000 });
  await target.scrollIntoViewIfNeeded().catch(() => {});
  // The city frame paints every animation frame, so Playwright's "stable"
  // check never settles; force the click. If the control already tore down
  // its own DOM (Start City → map), treat the click as done.
  // A press that cannot happen fails the step: it is never reported as done.
  await target.click({ timeout: 2000, force: true });
}
const TOOL_CATEGORIES = Object.freeze({
  road: "transport", wire: "utilities", coal: "utilities", "water-tower": "utilities", police: "services",
  "residential-light": "zones", "commercial-light": "zones", "industrial-light": "zones", query: "inspect",
});
async function armTool(page, toolId) {
  // The rail is eight category cells; the sub-palette is a System 6 <select
  // data-bonsai-tool-select> (not per-tool buttons). Drive it through the
  // desk's contentDocument so a long frame.evaluate cannot leave Playwright's
  // frame locator waiting on a stale node.
  const ok = await page.evaluate((id) => {
    const doc = document.querySelector('[data-window="bonsaiCity"] iframe')?.contentDocument;
    if (!doc) return false;
    const categories = {
      road: "transport", wire: "utilities", coal: "utilities", "water-tower": "utilities", police: "services",
      "residential-light": "zones", "commercial-light": "zones", "industrial-light": "zones", query: "inspect", pan: "pan",
    };
    const category = categories[id];
    if (id === "pan") {
      doc.querySelector('.bonsai-rail-cell[data-bonsai-tool="pan"], .bonsai-rail-cell[data-bonsai-category="pan"]')?.click();
      return true;
    }
    doc.querySelector(`.bonsai-rail-cell[data-bonsai-category="${category}"]`)?.click();
    const select = doc.querySelector("[data-bonsai-sub-palette] select[data-bonsai-tool-select]");
    if (!select) return false;
    select.value = id;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return select.value === id;
  }, toolId);
  if (!ok) throw new Error(`could not arm tool ${toolId}`);
  await wait(80);
}

async function dismissAbout(page) {
  const about = page.locator('[data-window="about"]:not(.is-hidden)');
  if (await about.count()) {
    const look = about.getByRole("button", { name: /Look Around First|我先自己逛逛/ });
    if (await look.count()) await press(look);
    else await page.evaluate(() => { try { window.AISystem6WindowManager.closeWindow("about"); } catch {} });
  }
  await page.evaluate(() => { for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close(); });
}

async function playScenario(browser, url, scenario) {
  const dir = join(outputDir, scenario.id);
  mkdirSync(dir, { recursive: true });
  const report = { scenario, viewport: VIEWPORT, steps: [], checks: [] };
  const check = (ok, label, detail = "") => { report.checks.push({ ok: !!ok, label, detail }); console.log(`${ok ? "OK " : "NO "} ${scenario.id}: ${label}${detail ? ` (${detail})` : ""}`); return !!ok; };
  const context = await browser.newContext({
    viewport: { width: VIEWPORT.width, height: VIEWPORT.height }, deviceScaleFactor: VIEWPORT.dpr,
    locale: scenario.language === "zh" ? "zh-CN" : "en-US", timezoneId: "UTC", colorScheme: "light",
  });
  // SystemInfo is available only on the browser CDP target.
  const infoProbe = await browser.newBrowserCDPSession();
  try {
    const { gpu } = await infoProbe.send("SystemInfo.getInfo");
    report.gpu = { requested: hardware ? "hardware" : "swiftshader",
      renderer: gpu.auxAttributes?.glRenderer || null,
      devices: gpu.devices, featureStatus: gpu.featureStatus };
  } finally { await infoProbe.detach(); }

  // Init script runs in the desk and every same-origin frame, so long-task
  // observers land where the city paints.
  await context.addInitScript(({ theme }) => {
    localStorage.setItem("ai-system-6-theme", theme);
    localStorage.setItem("ai-system-6-liquid-glass", theme === "liquid-glass" ? "true" : "false");
    window.__longTasks = [];
    try { new PerformanceObserver((list) => { window.__longTasks.push(...list.getEntries().map((entry) => ({ start: entry.startTime, duration: entry.duration }))); }).observe({ type: "longtask", buffered: true }); } catch {}
  }, { theme: scenario.theme });
  const page = await context.newPage();
  // CDP mouse does not wait on continuous canvas paint the way Playwright's
  // page.mouse can under SwiftShader. Page coordinates (iframe box + local).
  const cdp = await context.newCDPSession(page);
  const mouse = { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2, buttons: 0 };
  const mouseMove = async (x, y, { steps = 1 } = {}) => {
    const from = { ...mouse };
    for (let i = 1; i <= steps; i += 1) {
      const px = from.x + (x - from.x) * (i / steps);
      const py = from.y + (y - from.y) * (i / steps);
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py, button: mouse.buttons ? "left" : "none", buttons: mouse.buttons });
      mouse.x = px; mouse.y = py;
    }
  };
  const mouseDown = async ({ button = "left" } = {}) => {
    const buttons = button === "middle" ? 4 : 1;
    mouse.buttons = buttons;
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: mouse.x, y: mouse.y, button, buttons, clickCount: 1 });
  };
  const mouseUp = async ({ button = "left" } = {}) => {
    mouse.buttons = 0;
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: mouse.x, y: mouse.y, button, buttons: 0, clickCount: 1 });
  };
  const mouseClick = async (x, y) => { await mouseMove(x, y); await mouseDown(); await mouseUp(); };
  const errors = [];
  // The desk's sandboxed preview frames cannot reach localStorage; the
  // acceptance gate ignores that line too.
  page.on("pageerror", (error) => { const message = String(error?.message || error); if (!message.includes("sandboxed and lacks the 'allow-same-origin' flag")) errors.push(message); });
  // Evidence screenshots must not block the play: under SwiftShader a city
  // frame that paints every animation frame can hang Playwright/CDP capture.
  // Checks do not depend on the PNGs; do not touch the game DOM here.
  // A picture is listed only once it is written; one that could not be taken
  // is listed as missing in the report, never as a step.
  report.missingShots = [];
  const shot = async (name) => {
    try {
      await page.screenshot({ path: join(dir, `${name}.png`), timeout: 2500, animations: "disabled" });
      report.steps.push(name);
    } catch (error) {
      report.missingShots.push(name);
      console.log(`SHOT ${scenario.id}: ${name} missing — ${String(error?.message || error).split("\n")[0]}`);
    }
  };

  let frame = null;
  // Read status through evaluate: locator.textContent waits for layout
  // stability, and a city that paints every frame can stall that forever.
  const status = async (name) => frame.evaluate((n) => document.querySelector(`[data-bonsai-status-${n}]`)?.textContent || "", name);
  const population = async () => Number(((await status("population")).match(/\d+/g) || ["0"]).join("")) || 0;
  const funds = () => status("funds");
  const checkpoint = () => frame.evaluate(() => window.BonsaiCity.checkpoint());
  // Long tasks on the desk's main thread and in the city frame both stall a
  // pan; the init script observes both, and both are read.
  const drainLongTasks = () => { const list = window.__longTasks || []; window.__longTasks = []; return list; };
  const takeLongTasks = async () => [...await page.evaluate(drainLongTasks), ...await frame.evaluate(drainLongTasks)];

  const progress = (msg) => { try { process.stdout.write(`… ${scenario.id}: ${msg}\n`); } catch {} };
  const boot = async () => {
    progress("goto");
    await page.goto(url, { waitUntil: "domcontentloaded" });
    progress("wait appReady");
    await page.waitForFunction(() => document.body.dataset.appReady === "ready", null, { timeout: 20000 });
    await dismissAbout(page);
    await page.evaluate(({ theme, language }) => {
      for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
      currentLanguage = language; applyLanguage();
      window.AISystem6Theme?.applyTheme?.(theme, { experimental: true, persist: false, announce: false });
    }, scenario);
    await dismissAbout(page);
    progress("open bonsaiCity");
    await page.evaluate(() => window.AISystem6Actions.handleAction("open-bonsai-city"));
    frame = await waitCityFrame(page);
    progress("city frame ready");
  };
  await boot();

  // --- a new city through the setup sheet ------------------------------------
  await frame.waitForSelector("[data-bonsai-map-create]", { state: "visible", timeout: 10000 });
  await frame.locator("[data-bonsai-map-name]").fill(`Play ${scenario.id}`).catch(() => {});
  const seed = frame.locator("[data-bonsai-map-seed]");
  if (await seed.count()) {
    if (!(await seed.first().isVisible())) await press(frame.locator(".bonsai-setup-advanced summary"));
    await seed.fill(SEED);
  }
  await frame.locator("[data-bonsai-map-size]").selectOption("128").catch(() => {});
  await frame.locator("[data-bonsai-map-terrain]").selectOption("balanced").catch(() => {});
  // Prefer a DOM click through the desk: Playwright's frame click can race the
  // setup sheet tearing itself down after Start City.
  progress("start city");
  await page.evaluate(() => {
    const doc = document.querySelector('[data-window="bonsaiCity"] iframe')?.contentDocument;
    doc?.querySelector("[data-bonsai-map-create]")?.click();
  });
  progress("wait layers");
  await frame.waitForFunction(() => document.querySelectorAll("[data-bonsai-layer]").length === 6, null, { timeout: 30000 });
  await wait(800);
  progress("shot 01");
  await shot("01-new-city");
  progress("build");

  // Screen position of a map tile: estimate via BonsaiRenderer.project from
  // the view centre, then confirm with pickTile in a small neighbourhood
  // (same hit test a person would get). Full-map scan is only the fallback.
  // Returned in the frame's client coordinates; toPagePoint adds the iframe offset.
  const screenOfLocal = (tile) => frame.evaluate(({ x, y }) => {
    const stack = document.querySelector("[data-bonsai-map-stack]").getBoundingClientRect();
    const pick = window.BonsaiCanvasRenderer.pickTile;
    const math = window.BonsaiRenderer;
    const midX = stack.left + stack.width / 2; const midY = stack.top + stack.height / 2;
    const centre = pick(midX, midY, stack);
    if (!centre || !math?.project) return null;
    const stats = window.BonsaiCanvasRenderer.debugStats();
    const size = window.BonsaiCity?.debugState?.()?.mapSize || 128;
    const cam = { originX: 0, originY: 0, zoom: stats.zoom || 0.5, rotation: stats.rotation || 0, size };
    const a = math.project(x, y, 0, cam, size);
    const b = math.project(centre.x, centre.y, 0, cam, size);
    const estX = midX + (a.sx - b.sx); const estY = midY + (a.sy - b.sy);
    const average = (x0, y0, x1, y1, step) => {
      let sx = 0; let sy = 0; let n = 0;
      for (let py = y0; py <= y1; py += step) for (let px = x0; px <= x1; px += step) {
        const hit = pick(px, py, stack);
        if (hit && hit.x === x && hit.y === y) { sx += px; sy += py; n += 1; }
      }
      return n ? { x: sx / n, y: sy / n } : null;
    };
    const local = average(estX - 40, estY - 40, estX + 40, estY + 40, 2);
    if (local) return local;
    const coarse = average(stack.left + 2, stack.top + 2, stack.right - 2, stack.bottom - 2, 8);
    if (!coarse) return null;
    return average(coarse.x - 12, coarse.y - 12, coarse.x + 12, coarse.y + 12, 2) || coarse;
  }, tile);
  const screenOf = async (tile) => toPagePoint(page, await screenOfLocal(tile));
  const centreTile = await frame.evaluate(() => {
    const stack = document.querySelector("[data-bonsai-map-stack]").getBoundingClientRect();
    return window.BonsaiCanvasRenderer.pickTile(stack.left + stack.width / 2, stack.top + stack.height / 2, stack);
  });
  // The default 32px overview keeps the whole play area on screen.
  const c = centreTile;
  report.centre = c;
  report.rejections = [];
  const moved = async (before, label) => {
    await wait(200);
    if (before !== await funds()) return true;
    report.rejections.push(`${label}: ${(await status("message")).trim()}`);
    return false;
  };
  const clickTile = async (toolId, tile) => {
    await armTool(page, toolId);
    const point = await screenOf(tile); if (!point) return false;
    const before = await funds();
    await mouseClick(point.x, point.y);
    return moved(before, `${toolId}@${tile.x},${tile.y}`);
  };
  const dragTiles = async (toolId, from, to) => {
    await armTool(page, toolId);
    const a = await screenOf(from); const b = await screenOf(to); if (!a || !b) return false;
    const before = await funds();
    await mouseMove(a.x, a.y); await mouseDown(); await mouseMove(b.x, b.y, { steps: 8 }); await mouseUp();
    return moved(before, `${toolId}@${from.x},${from.y}-${to.x},${to.y}`);
  };
  // Try a few nearby anchors, the way a person moves over after "cannot build".
  const firstThat = async (candidates, attempt) => { for (const tile of candidates) if (await attempt(tile)) return tile; return null; };
  const shifts = [[0, 0], [0, -2], [-2, 0], [0, 3], [3, 0], [-3, -3], [4, 4]];
  const around = (x, y) => shifts.map(([dx, dy]) => ({ x: x + dx, y: y + dy }));

  const built = {};
  // A plant first, then a road beside it, then a line from the plant to the
  // start of the zones, which sit south of the road and carry power along.
  progress(`centre ${c?.x},${c?.y}; place coal`);
  built.coal = await firstThat(around(c.x - 9, c.y - 4), (tile) => clickTile("coal", tile));
  progress(`coal ${built.coal ? "yes" : "no"}`);
  const coal = built.coal || { x: c.x - 9, y: c.y - 4 };
  const zoneLeft = coal.x + 5;
  let row = null;
  for (const candidate of [coal.y + 4, coal.y + 5, coal.y + 6, coal.y + 3]) {
    if (await dragTiles("road", { x: zoneLeft - 1, y: candidate }, { x: zoneLeft + 16, y: candidate })) { row = candidate; break; }
  }
  built.road = row !== null;
  const r = row ?? coal.y + 4;
  built.wire = await dragTiles("wire", { x: coal.x + 4, y: coal.y + 3 }, { x: coal.x + 4, y: r + 1 });
  built.residential = await dragTiles("residential-light", { x: zoneLeft, y: r + 1 }, { x: zoneLeft + 5, y: r + 3 });
  built.industrial = await dragTiles("industrial-light", { x: zoneLeft + 6, y: r + 1 }, { x: zoneLeft + 10, y: r + 3 });
  built.commercial = await dragTiles("commercial-light", { x: zoneLeft + 11, y: r + 1 }, { x: zoneLeft + 14, y: r + 3 });
  built.waterTower = await firstThat([{ x: zoneLeft, y: r + 4 }, { x: zoneLeft + 1, y: r + 4 }, { x: zoneLeft + 2, y: r + 4 }], (tile) => clickTile("water-tower", tile));
  built.police = await firstThat([{ x: zoneLeft + 6, y: r + 4 }, { x: zoneLeft + 7, y: r + 4 }, { x: zoneLeft + 8, y: r + 4 }], (tile) => clickTile("police", tile));
  report.roadRow = r;
  report.built = built;
  check(built.road && built.coal && built.wire && built.residential && built.industrial, "road, coal plant, power line and R/I zones built with mouse gestures",
    `${Object.entries(built).map(([key, value]) => `${key}:${value ? "yes" : "no"}`).join(" ")}${report.rejections.length ? `; refused: ${report.rejections.join(" | ")}` : ""}`);
  await shot("02-built");
  // What the power path looks like to the query tool: the plant's side of
  // the line, the road crossing, and the first zone tile it should feed.
  report.powerPath = [];
  await armTool(page, "query");
  for (const tile of [{ x: coal.x + 3, y: coal.y + 3 }, { x: coal.x + 4, y: coal.y + 3 }, { x: coal.x + 4, y: r }, { x: coal.x + 4, y: r + 1 }, { x: zoneLeft, y: r + 1 }]) {
    const point = await screenOf(tile); if (!point) { report.powerPath.push({ tile, text: "offscreen" }); continue; }
    await mouseClick(point.x, point.y); await wait(250);
    report.powerPath.push({ tile, text: (await frame.evaluate(() => (document.querySelector("[data-bonsai-tile-balloon]")?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 400))) });
    await page.keyboard.press("Escape").catch(() => {});
  }
  if (stopAfterBuild) { writeFileSync(join(dir, "metrics.json"), `${JSON.stringify(report, null, 2)}\n`); await context.close(); return report; }

  // --- run: time to the first buildings and residents --------------------------
  await takeLongTasks();
  const started = Date.now();
  await press(frame.locator('[data-bonsai-speed="1"]'));
  let firstResidentsMs = null; let firstDate = "";
  while (Date.now() - started < FIRST_RESIDENTS_BUDGET_MS) {
    await wait(500);
    if (await population() > 0) { firstResidentsMs = Date.now() - started; firstDate = await status("date"); break; }
  }
  report.firstResidents = { wallMs: firstResidentsMs, gameDate: firstDate, speed: "normal" };
  check(firstResidentsMs !== null && firstResidentsMs <= FIRST_RESIDENTS_BUDGET_MS, "first buildings and residents within five minutes at normal speed",
    firstResidentsMs === null ? "none after five minutes" : `${(firstResidentsMs / 1000).toFixed(1)} s, game date ${firstDate}`);
  await shot("03-first-residents");
  // Auto-budget must be on before the two-year growth and the fast-speed pan:
  // pause simulations must not be able to fake smooth FPS, and the enabled
  // budget keeps the run reproducible. It is flipped only through the existing
  // desk action (extracted-apps registers bonsai-* to the frame session), and
  // only when it is not already on.
  const autoBefore = await frame.evaluate(() => window.BonsaiCity.debugState().autoBudget);
  if (!autoBefore) await page.evaluate(() => window.AISystem6Actions.handleAction("bonsai-auto-budget"));
  const autoAfter = await frame.evaluate(() => window.BonsaiCity.debugState().autoBudget);
  const autoBudgetEnabled = { before: autoBefore, after: autoAfter };
  report.autoBudget = autoBudgetEnabled;
  check(autoBudgetEnabled.after === true,
    "auto-budget enabled through the existing action before the two-year growth and fast-speed pan",
    `before ${autoBudgetEnabled.before} → after ${autoBudgetEnabled.after}`);
  const playingState = async () => frame.evaluate(() => {
    const state = window.BonsaiCity.debugState();
    return { playing: !!state.playing, autoBudget: !!state.autoBudget, tick: state.hashInputSummary?.tick ?? null, date: document.querySelector("[data-bonsai-status-date]")?.textContent || "" };
  });
  // Let the town grow for two game years at fast speed.
  await press(frame.locator('[data-bonsai-speed="4"]'));
  const growStart = Date.now();
  while (Date.now() - growStart < 30000) { await wait(1000); const date = await status("date"); if (/^\d{4}/.test(date) && Number(date.slice(0, 4)) >= Number(firstDate.slice(0, 4)) + 2) break; }
  report.afterGrowth = { population: await population(), funds: await funds(), date: await status("date") };
  await shot("04-grown");

  // --- browser budget: pan at fast speed ------------------------------------------
  // Control: the frame rate of the city frame with the map paused and still,
  // so a low panning figure can be told apart from the machine's own floor.
  await press(frame.locator('[data-bonsai-speed="0"]'));
  const idleFrames = await frame.evaluate(async () => {
    const frameOrTick = () => new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      requestAnimationFrame(finish);
      setTimeout(finish, 50);
    });
    const out = []; let previous = performance.now(); const end = previous + 2000;
    while (performance.now() < end) { await frameOrTick(); const now = performance.now(); out.push(now - previous); previous = now; }
    return out.slice(1);
  });
  const idleFps = median(idleFrames.filter((delta) => delta > 0).map((delta) => 1000 / delta));
  // Turn fast speed back on only after proving the simulation is actually
  // playing again — a paused city would render a static frame at any FPS and
  // fake a smooth pan. The same check brackets the pan below.
  await press(frame.locator('[data-bonsai-speed="4"]'));
  const prePanState = await playingState();
  await wait(500);
  const prePanTicked = await playingState();
  report.panPlayback = { before: prePanState, beforeTickedTo: prePanTicked.tick };
  check(prePanState.playing && prePanTicked.tick !== null && prePanTicked.tick > prePanState.tick,
    "simulation is playing and its ticks advance before the fast-speed pan",
    `playing ${prePanState.playing}; tick ${prePanState.tick} → ${prePanTicked.tick}`);
  await takeLongTasks();
  // The CPU profiler is opt-in: default timing runs measure the pan with no
  // sampler attached. When requested it samples at 1000 µs.
  if (profile) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: PROFILE_SAMPLING_INTERVAL_US });
    await cdp.send("Profiler.start");
  }
  await frame.evaluate(() => {
    window.__frames = []; window.__framing = true; let previous = performance.now();
    const step = (now) => { window.__frames.push(now - previous); previous = now; if (window.__framing) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
  // Avoid locator.boundingBox() here: continuous canvas paint can stall its
  // stability wait. Page coords = iframe offset + frame-local mid.
  const stackLocal = await frame.evaluate(() => {
    const r = document.querySelector("[data-bonsai-map-stack]")?.getBoundingClientRect();
    return r ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
  });
  const stack = stackLocal ? await toPagePoint(page, { x: stackLocal.x, y: stackLocal.y }) : null;
  const mid = stack && stackLocal
    ? { x: stack.x + stackLocal.width / 2, y: stack.y + stackLocal.height / 2 }
    : { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2 };
  for (let sweep = 0; sweep < 4; sweep += 1) {
    const dx = sweep % 2 ? -220 : 220; const dy = sweep < 2 ? 80 : -80;
    await mouseMove(mid.x, mid.y);
    await mouseDown({ button: "middle" });
    await mouseMove(mid.x + dx, mid.y + dy, { steps: 60 });
    await mouseUp({ button: "middle" });
  }
  const frames = await frame.evaluate(() => { window.__framing = false; return window.__frames.slice(2); });
  // The same pan driven inside the city frame, one pointer move per frame, so the
  // figure is not paced by the automation's own input round trips.
  // Prefer rAF, but under SwiftShader at fast speed the main thread can starve
  // rAF for minutes — fall back to a 50 ms tick so the 4 s window always ends.
  const inPage = await frame.evaluate(async () => {
    const stack = document.querySelector("[data-bonsai-map-stack]");
    const rect = stack.getBoundingClientRect();
    const x0 = rect.left + rect.width / 2; const y0 = rect.top + rect.height / 2;
    const fire = (type, x, y, buttons) => stack.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", isPrimary: true, button: type === "pointermove" ? -1 : 1, buttons, clientX: x, clientY: y }));
    const view = () => JSON.stringify(window.BonsaiCanvasRenderer.debugStats().view || {});
    const frameOrTick = () => new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      requestAnimationFrame(finish);
      setTimeout(finish, 50);
    });
    const before = view();
    const deltas = []; let previous = performance.now(); const start = previous;
    fire("pointerdown", x0, y0, 4);
    while (performance.now() - start < 4000) {
      await frameOrTick();
      const now = performance.now(); deltas.push(now - previous); previous = now;
      const t = (now - start) / 4000;
      fire("pointermove", x0 + Math.sin(t * Math.PI * 4) * 200, y0 + Math.cos(t * Math.PI * 4) * 90, 4);
    }
    fire("pointerup", x0, y0, 0);
    return { deltas: deltas.slice(1), moved: before !== view() };
  });
  progress("pan measured");
  const inPageFps = median(inPage.deltas.filter((delta) => delta > 0).map((delta) => 1000 / delta));
  // Stop the profiler only if it was started, and keep its raw samples for the
  // self-time table below (empty when --profile is off).
  let profileNodes = null;
  let profileSamples = null;
  let profileTimeDeltas = null;
  if (profile) {
    const { profile: sampled } = await cdp.send("Profiler.stop");
    profileNodes = sampled.nodes;
    profileSamples = sampled.samples;
    profileTimeDeltas = sampled.timeDeltas;
  }
  // Confirm the city kept playing across the pan, so a stalled/paused
  // simulation cannot present a static frame as smooth panning.
  const postPanState = await playingState();
  report.panPlayback.after = postPanState;
  check(postPanState.playing && prePanTicked.tick !== null && postPanState.tick !== null && postPanState.tick > prePanTicked.tick,
    "simulation is still playing and its ticks advanced across the fast-speed pan",
    `playing ${postPanState.playing}; tick ${prePanTicked.tick} → ${postPanState.tick}`);
  const panLongTasks = await takeLongTasks();
  // Self time per script, from the sampled profile (empty when --profile is off).
  const byScript = {};
  const nodes = new Map((profileNodes || []).map((node) => [node.id, node]));
  const deltas = profileTimeDeltas || [];
  (profileSamples || []).forEach((id, index) => {
    const node = nodes.get(id); const frameCall = node?.callFrame || {};
    const file = frameCall.url ? frameCall.url.split("/").pop().split("?")[0] : `(${frameCall.functionName || "program"})`;
    byScript[file] = (byScript[file] || 0) + (deltas[index] || 0) / 1000;
  });
  const topScripts = Object.entries(byScript).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([file, ms]) => ({ file, ms: Math.round(ms) }));
  const fpsValues = frames.filter((delta) => delta > 0).map((delta) => 1000 / delta);
  const medianFps = median(fpsValues);
  const overBudget = panLongTasks.filter((entry) => entry.duration > BROWSER_BUDGET.longTaskMs);
  report.browserBudget = { idleFps: Number(idleFps.toFixed(1)), inPagePanFps: Number(inPageFps.toFixed(1)), inPagePanMoved: inPage.moved, inPageFrames: inPage.deltas.length, frames: frames.length, medianFps: Number(medianFps.toFixed(1)), worstFrameMs: Math.round(Math.max(0, ...frames)), longTasks: panLongTasks.map((entry) => Math.round(entry.duration)), topScripts, profile: profile ? PROFILE_SAMPLING_INTERVAL_US : null, hardware };
  check(prePanState.tick !== null && postPanState.tick !== null && postPanState.tick > prePanState.tick, "city ticks advanced across the fast-speed pan (not a paused still frame)", `tick ${prePanState.tick} → ${postPanState.tick}`);
  check(Math.max(medianFps, inPageFps) >= BROWSER_BUDGET.medianFps, `median frame rate while panning at fast speed ≥ ${BROWSER_BUDGET.medianFps}`, `mouse drags ${medianFps.toFixed(1)} fps over ${frames.length} frames; in-page pan ${inPageFps.toFixed(1)} fps over ${inPage.deltas.length} frames${inPage.moved ? "" : " (view did not move)"}; paused and still ${idleFps.toFixed(1)} fps${hardware ? "" : "; SwiftShader software GL"}`);
  check(overBudget.length === 0, `no long task > ${BROWSER_BUDGET.longTaskMs} ms while panning`, `${overBudget.length} of ${panLongTasks.length}: ${overBudget.map((entry) => Math.round(entry.duration)).join(", ")}; top self time ${topScripts.slice(0, 4).map((entry) => `${entry.file} ${entry.ms}ms`).join(", ")}`);
  await press(frame.locator('[data-bonsai-speed="0"]'));

  // --- camera: zoom, rotate, centre and the minimap keep the city -------------------
  const cityHash = await checkpoint(); const cityPopulation = await population();
  const cameraSteps = [["zoom-out", () => page.evaluate(() => window.AISystem6Actions.handleAction("bonsai-zoom-out"))], ["zoom-in", () => page.evaluate(() => window.AISystem6Actions.handleAction("bonsai-zoom-in"))],
    ["rotate-cw", () => page.evaluate(() => window.AISystem6Actions.handleAction("bonsai-rotate-cw"))], ["rotate-ccw", () => page.evaluate(() => window.AISystem6Actions.handleAction("bonsai-rotate-ccw"))],
    ["center-city", () => page.evaluate(() => window.AISystem6Actions.handleAction("bonsai-center-city"))]];
  const cameraResults = [];
  for (const [name, run] of cameraSteps) {
    const before = await frame.evaluate(() => JSON.stringify(window.BonsaiCanvasRenderer.debugStats().view || {}));
    await run(); await wait(350);
    const after = await frame.evaluate(() => JSON.stringify(window.BonsaiCanvasRenderer.debugStats().view || {}));
    cameraResults.push({ name, viewChanged: before !== after, cityKept: (await checkpoint()) === cityHash });
    if (name === "rotate-cw") await shot("05-rotated");
  }
  // The minimap: open its card and click a corner of the map on it.
  const mini = frame.locator("[data-bonsai-minimap]");
  if (!(await mini.count() && await mini.first().isVisible())) { await page.evaluate(() => window.AISystem6Actions.handleAction("bonsai-minimap")).catch(() => {}); await wait(300); }
  if (await mini.count() && await mini.first().isVisible()) {
    const boxLocal = await frame.evaluate(() => {
      const r = document.querySelector("[data-bonsai-minimap]")?.getBoundingClientRect();
      return r ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
    });
    const boxOrigin = boxLocal ? await toPagePoint(page, { x: boxLocal.x, y: boxLocal.y }) : null;
    const before = await frame.evaluate(() => JSON.stringify(window.BonsaiCanvasRenderer.debugStats().view || {}));
    if (boxOrigin && boxLocal) await mouseClick(boxOrigin.x + boxLocal.width * 0.3, boxOrigin.y + boxLocal.height * 0.35);
    await wait(350);
    const after = await frame.evaluate(() => JSON.stringify(window.BonsaiCanvasRenderer.debugStats().view || {}));
    cameraResults.push({ name: "minimap-jump", viewChanged: before !== after, cityKept: (await checkpoint()) === cityHash });
    await shot("06-minimap-jump");
    await page.evaluate(() => window.AISystem6Actions.handleAction("bonsai-center-city")); await wait(300);
  } else cameraResults.push({ name: "minimap-jump", viewChanged: false, cityKept: true, missing: true });
  report.camera = cameraResults;
  check(cameraResults.every((entry) => entry.cityKept) && cameraResults.every((entry) => entry.viewChanged) && (await population()) === cityPopulation,
    "zoom, rotate, centre and minimap jump move the view and keep the city", cameraResults.map((entry) => `${entry.name}:${entry.viewChanged ? "moved" : "still"}/${entry.cityKept ? "kept" : "LOST"}`).join(" "));

  // --- query a lot in the town --------------------------------------------------------------
  await armTool(page, "query");
  const townPoint = await screenOf({ x: zoneLeft + 1, y: r + 1 });
  if (townPoint) { await mouseClick(townPoint.x, townPoint.y); await wait(300); }
  const townBalloon = await frame.evaluate(() => (document.querySelector("[data-bonsai-tile-balloon]")?.innerText || "").replace(/\s+/g, " ").trim());
  report.query = townBalloon;
  check(/\d/.test(townBalloon) && /\d×\d/.test(townBalloon), "the query balloon on a town lot shows its building, land value, crime and traffic", townBalloon.slice(0, 240));
  await shot("09-query-town");
  await page.keyboard.press("Escape"); await wait(200);

  // --- problem flags: a block with a road that reaches nothing ------------------------
  const island = { x: zoneLeft + 2, y: r + 9 };
  const islandRoad = await dragTiles("road", { x: island.x, y: island.y }, { x: island.x + 6, y: island.y });
  const islandZone = await dragTiles("residential-light", { x: island.x, y: island.y + 1 }, { x: island.x + 5, y: island.y + 2 });
  await press(frame.locator('[data-bonsai-speed="4"]')); await wait(2500); await press(frame.locator('[data-bonsai-speed="0"]'));
  const islandPoint = await screenOf({ x: island.x + 2, y: island.y + 1 });
  if (islandPoint) { await mouseMove(islandPoint.x, islandPoint.y); }
  await shot("07-problem-flags");
  const flagPixels = await frame.evaluate(() => {
    const canvas = document.querySelector('[data-bonsai-layer="feedback"]');
    if (!canvas) return -1;
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 0) n += 1;
    return n;
  });
  await armTool(page, "query");
  if (islandPoint) { await mouseClick(islandPoint.x, islandPoint.y); await wait(300); }
  const islandBalloon = await frame.evaluate(() => (document.querySelector("[data-bonsai-tile-balloon]")?.innerText || "").replace(/\s+/g, " ").trim());
  await shot("08-query-stranded");
  await page.keyboard.press("Escape").catch(() => {});
  report.flags = { islandRoad, islandZone, feedbackPixels: flagPixels, islandBalloon };
  check(islandRoad && islandZone && flagPixels > 0, "a stranded block carries problem flags on the map", `road:${islandRoad ? "yes" : "no"} zone:${islandZone ? "yes" : "no"}; ${flagPixels} flag pixels on the feedback layer`);
  const problemRow = (islandBalloon.match(/(?:Problem|问题)\s*([^]*?)(?:Footprint|占地|$)/) || [])[1] || "";
  check(/electric|commute|road|电|通勤|路/i.test(problemRow), "the query balloon on the stranded block says what is missing", `problem: ${problemRow.trim()}`);

  // --- advisors ----------------------------------------------------------------------------
  await page.evaluate(() => window.AISystem6Actions.handleAction("bonsai-open-advisors")); await wait(500);
  const advisorsText = await frame.evaluate(() => (document.querySelector(".bonsai-advisors")?.innerText || "").replace(/\s+/g, " ").trim());
  const locate = frame.locator("[data-bonsai-advisor-locate]");
  const locateCount = await locate.count();
  report.advisors = { text: advisorsText.slice(0, 1200), locateButtons: locateCount };
  await shot("10-advisors");
  if (locateCount) { await press(locate); await wait(400); await shot("11-advisor-locate"); }
  check(advisorsText.length > 40 && locateCount > 0, "advisors give reasons with numbers and a Locate button", `${locateCount} locate buttons; ${advisorsText.slice(0, 160)}`);

  // --- save, reload the page, reopen ---------------------------------------------------------
  // Paused first, so the picture taken after the save is the city the save
  // wrote (at Fast speed it moves on within the same second). Cities live in
  // the frame's group store; save through BonsaiCity.save in the city frame.
  await frame.evaluate(() => window.BonsaiCity.setSpeed(0));
  const saveResult = await frame.evaluate(async () => {
    try {
      await window.BonsaiCity.save();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: String(error?.message || error) };
    }
  });
  report.saveResult = saveResult;
  check(saveResult.ok, "the city saves", saveResult.error || "");
  const savedId = await frame.evaluate(() => window.BonsaiCity.debugState().currentCityId);
  const savedHash = await checkpoint(); const savedPopulation = await population();
  await boot();
  // The desk reopens the city the player left (its working session); a desk
  // that does not comes back on Map Setup, where the player opens the city
  // from the list. Either way the same city must come back.
  const restored = await frame.waitForFunction((id) => window.BonsaiCity.debugState().currentCityId === id, savedId, { timeout: 15000 }).then(() => true, () => false);
  let reopenBrowser = null;
  if (!restored) {
    await frame.evaluate(async () => { await window.BonsaiCity.openCities(); });
    await frame.waitForFunction((id) => !!document.querySelector(`[data-bonsai-city-browser]:not([hidden]) [data-bonsai-city-id="${id}"] [data-bonsai-city-action="open"]`), savedId, { timeout: 15000 });
    reopenBrowser = await frame.evaluate((id) => {
      const rows = document.querySelectorAll("[data-bonsai-city-browser] [data-bonsai-city-id]").length;
      document.querySelector(`[data-bonsai-city-browser] [data-bonsai-city-id="${id}"] [data-bonsai-city-action="open"]`).click();
      return { rows };
    }, savedId);
    await frame.waitForFunction((id) => window.BonsaiCity.debugState().currentCityId === id, savedId, { timeout: 15000 });
  }
  await frame.evaluate(() => window.BonsaiCity.setSpeed(0));
  await wait(400);
  const reopened = await checkpoint();
  report.reopenBrowser = reopenBrowser;
  report.persistence = { savedId, savedHash, reopened, restoredBySession: restored, savedPopulation, reopenedPopulation: await population() };
  check(reopened === savedHash, "save, reload and reopen bring back the same city", `population ${savedPopulation} → ${report.persistence.reopenedPopulation}; browser ${JSON.stringify(report.reopenBrowser || null)}`);
  await shot("12-reopened");

  report.errors = errors;
  check(errors.length === 0, "no page errors", errors.slice(0, 3).join(" | "));
  writeFileSync(join(dir, "metrics.json"), `${JSON.stringify(report, null, 2)}\n`);
  await context.close();
  return report;
}

mkdirSync(outputDir, { recursive: true });
const server = await startServer();
let browser;
let failed = false;
try {
  // --hardware must run on the full `chromium` channel: the default headless
  // shell can disable the GPU regardless of flags, which would make a hardware
  // run silently measure a software path. The default (SwiftShader) run keeps
  // the bundled shell and its software-GL flags, unchanged.
  browser = await chromium.launch({
    headless: true,
    ...(hardware ? { channel: "chromium" } : {}),
    args: ["--no-sandbox", "--force-color-profile=srgb", ...(hardware ? [] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])],
  });
  for (const scenario of SCENARIOS.filter((entry) => !onlyId || entry.id === onlyId)) {
    try { await playScenario(browser, server.url, scenario); } catch (error) { failed = true; console.log(`NO  ${scenario.id}: play stopped — ${String(error?.stack || error).split("\n").slice(0, 3).join(" ")}`); }
  }
} finally {
  await browser?.close();
  server.child.kill("SIGTERM");
}
console.log(`evidence: ${outputDir}`);
process.exit(failed ? 1 : 0);
