// Bonsai completion interop audit — real-browser flow probe.
//
// Drives the shipped Micropolis and Bonsai windows in Chromium and proves the
// lane-C shell surfaces, the .cty round trip in both directions, the Bonsai
// send path into the Micropolis group state, and the Open-in-Bonsai-City return
// hook. This is evidence tooling, not a release gate: run it on a merged
// build before an owner hardware check.
//
//   npm run build:app && node tooling/verify-bonsai-interop.mjs
import { spawn } from "node:child_process";
import { get } from "node:http";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(join(root, "package.json"));
const { chromium } = require("playwright");

const CITY_FRAME_RE = /\/apps\/bonsai-city\/city\//;
const MICRO_FRAME_RE = /\/apps\/micropolis\//;

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}
function assert(cond, message) { if (!cond) throw new Error(message); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function httpReady(url) {
  return await new Promise((resolveReady) => {
    const req = get(url, (res) => { res.resume(); resolveReady(res.statusCode < 500); });
    req.on("error", () => resolveReady(false));
    req.setTimeout(800, () => { req.destroy(); resolveReady(false); });
  });
}
async function freePort() {
  return await new Promise((res, rej) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); });
    s.on("error", rej);
  });
}

async function dismissAbout(page) {
  const look = page.locator('button:has-text("Look Around First"), button:has-text("我先自己逛逛")');
  if (await look.count()) await look.first().click({ timeout: 3000 }).catch(() => {});
  await page.evaluate(() => { for (const d of document.querySelectorAll("dialog[open]")) d.close(); });
}

async function waitForAppFrame(page, urlRe, iframeSelector, globalName) {
  // Finder mode / close box hide the host window; the iframe stays attached.
  await page.waitForSelector(iframeSelector, { state: "attached", timeout: 30000 });
  const started = Date.now();
  let frame = null;
  while (Date.now() - started < 30000) {
    frame = page.frame({ url: urlRe });
    if (frame) break;
    await wait(100);
  }
  assert(frame, `${globalName} frame missing`);
  await frame.waitForFunction((name) => !!window[name], globalName, { timeout: 30000 });
  return frame;
}

async function microFrame(page) {
  return waitForAppFrame(page, MICRO_FRAME_RE, 'iframe[src*="apps/micropolis/"]', "Micropolis");
}

async function cityFrame(page) {
  return waitForAppFrame(page, CITY_FRAME_RE, 'iframe[src*="apps/bonsai-city/city/"]', "BonsaiCity");
}

function microUi(page) {
  return page.frameLocator('iframe[src*="apps/micropolis/"]');
}

function cityUi(page) {
  return page.frameLocator('iframe[src*="apps/bonsai-city/city/"]');
}

async function confirmInCity(page) {
  const ui = cityUi(page);
  const confirm = ui.locator(".bonsai-confirm .kit-button.is-default");
  await confirm.waitFor({ state: "visible", timeout: 15000 });
  await confirm.click();
}

async function readMicropolisCityNamed(page, name) {
  return page.evaluate(async (want) => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open("ai-system-6-apps");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    if (!db.objectStoreNames.contains("state")) { db.close(); return null; }
    const index = await new Promise((res, rej) => {
      const tx = db.transaction("state", "readonly");
      const req = tx.objectStore("state").get(["micropolis", "cities:index"]);
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    const summary = (Array.isArray(index) ? index : []).find((item) => item && item.name === want);
    if (!summary) { db.close(); return null; }
    const record = await new Promise((res, rej) => {
      const tx = db.transaction("state", "readonly");
      const req = tx.objectStore("state").get(["micropolis", `city:${summary.id}`]);
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    db.close();
    if (!record?.saveData) return null;
    return {
      name: record.name,
      mapLen: record.saveData?.map?.length,
      width: record.saveData?.width,
      height: record.saveData?.height,
      funds: record.saveData?.totalFunds,
    };
  }, name);
}

const port = await freePort();
const url = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ["apps/server/server.ts"], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
let out = "";
server.stdout.on("data", (d) => { out += d; });
server.stderr.on("data", (d) => { out += d; });
for (let i = 0; i < 60; i += 1) { if (await httpReady(url)) break; await wait(250); }
assert(await httpReady(url), `server did not start\n${out}`);

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--force-color-profile=srgb"] });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, acceptDownloads: true, locale: "en-US" });
await context.addInitScript(() => { localStorage.setItem("ai-system-6-theme", "classic"); localStorage.setItem("ai-system-6-liquid-glass", "false"); });
const page = await context.newPage();
const diagnostics = [];
page.on("pageerror", (e) => { const m = String(e?.message || e); if (!/sandboxed and lacks the 'allow-same-origin'/.test(m)) diagnostics.push(`pageerror: ${m}`); });
// Chromium's "Failed to load resource" console line names no URL; the
// response and requestfailed events below name the same failures with theirs.
page.on("console", (m) => { if (m.type() === "error") { const t = m.text(); if (!/sandboxed and lacks/.test(t) && !/^Failed to load resource:/.test(t)) diagnostics.push(`console: ${t}`); } });
// The desk looks for a local model server (LM Studio and the like) on
// loopback ports at boot; with none running the connection is refused. That
// probe is the desk's, not the games': name its URL so it can be told apart.
page.on("requestfailed", (request) => {
  const failure = String(request.failure()?.errorText || "");
  if (/ERR_CONNECTION_REFUSED/.test(failure)) diagnostics.push(`refused: ${request.url()}`);
});
page.on("response", (response) => {
  if (response.status() >= 400) diagnostics.push(`response ${response.status()}: ${response.url()}`);
});

try {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.dataset.appReady === "ready", null, { timeout: 20000 });
  await dismissAbout(page);
  await page.evaluate(() => { currentLanguage = "en"; applyLanguage(); });

  // ---------- Lane C: Micropolis shell surfaces, driven through the real UI ----------
  await page.evaluate(() => window.AISystem6Actions.handleAction("open-micropolis"));
  await page.waitForSelector('[data-window="micropolis"]:not(.is-hidden)', { timeout: 20000 });
  const micro = await microFrame(page);
  await micro.waitForFunction(() => !!window.Micropolis?.hasCity?.(), null, { timeout: 20000 });
  await page.evaluate(() => window.AISystem6Actions.handleAction("micropolis-pause"));
  check("C-open: Micropolis opens and owns a city", true);

  const mui = microUi(page);
  // The page draws the gauge 32×20 (micropolis.js, the data-micropolis-rci
  // canvas, and city-demand-gauge.js "gauge-bar"); the desk toy drew the same
  // size before the move, so this tool's old 26×14 was already stale.
  const rci = await micro.evaluate(() => {
    const c = document.querySelector("[data-micropolis-rci]");
    return !!c && c.width === 32 && c.height === 20;
  });
  check("C2-RCI: 32x20 demand instrument mounted", rci);

  // Query tool: the toolbar is a closed-set select (not a button wall).
  await mui.locator("[data-micropolis-tool-select]").selectOption("query");
  const canvasBox = await mui.locator("#micropolis-canvas").boundingBox();
  assert(canvasBox, "no engine canvas");
  await page.mouse.click(canvasBox.x + canvasBox.width * 0.5, canvasBox.y + canvasBox.height * 0.5);
  await micro.waitForFunction(() => /Tile|Position|Kind/i.test(document.querySelector("[data-micropolis-panel]")?.textContent || ""), null, { timeout: 8000 });
  const queryText = await micro.evaluate(() => document.querySelector("[data-micropolis-panel] .micropolis-panel-body")?.textContent || "");
  check("C1-query: clicking the map opens a query panel", /Tile|Position|Kind/i.test(queryText) && queryText.length > 0, queryText.slice(0, 80));

  // Maps / overlays.
  await page.evaluate(() => window.AISystem6Actions.handleAction("micropolis-maps"));
  await mui.locator("[data-micropolis-overlay-kind]").first().waitFor({ timeout: 8000 });
  await mui.locator('[data-micropolis-overlay-kind="density"]').first().click();
  await wait(300);
  const overlay = await micro.evaluate(() => ({
    state: window.Micropolis.currentOverlay(),
    canvas: !!document.querySelector("[data-micropolis-overlay]"),
  }));
  check("C3-maps: density overlay arms and repaints", overlay.state === "density" && overlay.canvas, JSON.stringify(overlay));

  // Graphs: series actually painted.
  await page.evaluate(() => window.AISystem6Actions.handleAction("micropolis-graphs"));
  await mui.locator("[data-micropolis-graph]").first().waitFor({ timeout: 8000 });
  await mui.locator('[data-micropolis-graph-range][value="120"]').first().check();
  await wait(500);
  const graphPixels = await micro.evaluate(() => {
    const c = document.querySelector("[data-micropolis-graph]");
    if (!c) return -1;
    const ctx = c.getContext("2d");
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let nonEmpty = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) nonEmpty += 1;
    return nonEmpty;
  });
  check("C4-graphs: graph canvas paints series", graphPixels > 50, `non-empty px=${graphPixels}`);

  // Notices log through the real command.
  await micro.evaluate(() => window.Micropolis.recordNotice("micropolis_msg_need_roads"));
  await page.evaluate(() => window.AISystem6Actions.handleAction("micropolis-notices"));
  await micro.waitForFunction(() => document.querySelectorAll(".micropolis-notice").length > 0 || /empty|none/i.test(document.querySelector("[data-micropolis-panel]")?.textContent || ""), null, { timeout: 8000 });
  const noticeText = await micro.evaluate(() => document.querySelector("[data-micropolis-panel]")?.textContent || "");
  check("C6-notices: log shows a recorded notice", /Audit|roads|streets/i.test(noticeText), noticeText.slice(0, 120));

  // Options toggles reach the engine.
  await page.evaluate(() => window.AISystem6Actions.handleAction("micropolis-options"));
  await mui.locator('[data-micropolis-option="auto-bulldoze"]').first().waitFor({ timeout: 8000 });
  const bb = await micro.evaluate(() => window.Micropolis.autoBulldoze());
  await mui.locator('[data-micropolis-option="auto-bulldoze"]').first().click();
  const ba = await micro.evaluate(() => window.Micropolis.autoBulldoze());
  await mui.locator('[data-micropolis-option="auto-bulldoze"]').first().click();
  check("C6-options: auto-bulldoze checkbox flips the engine flag", ba === !bb, `before=${bb} after=${ba}`);

  // Zoom through the View menu.
  await page.evaluate(() => window.AISystem6Actions.handleAction("micropolis-zoom-in"));
  const zoomIn = await micro.evaluate(() => window.Micropolis.currentZoom());
  await page.evaluate(() => window.AISystem6Actions.handleAction("micropolis-zoom-out"));
  const zoomOut = await micro.evaluate(() => window.Micropolis.currentZoom());
  check("C7-zoom: View menu steps 1 -> 2 -> 1", zoomIn === 2 && zoomOut === 1, `${zoomIn} -> ${zoomOut}`);

  // ---------- Lane C/D: .cty round trip through the real File menu and file input ----------
  const beforeFunds = await micro.evaluate(() => window.Micropolis.serializeCity().totalFunds);
  const [ctyDownload] = await Promise.all([
    page.waitForEvent("download", { timeout: 20000 }),
    page.evaluate(() => window.AISystem6Actions.handleAction("micropolis-export-cty")),
  ]);
  const ctyPath = await ctyDownload.path();
  const { readFile } = await import("node:fs/promises");
  const ctyBytes = await readFile(ctyPath);
  check("D-cty: Micropolis File menu exports 27,120 classic bytes", ctyBytes.length === 27120, `${ctyBytes.length} bytes`);
  await micro.waitForFunction(() => /Saved|exported/i.test(document.querySelector("[data-micropolis-panel]")?.textContent || ""), null, { timeout: 8000 }).catch(() => {});
  await mui.locator("[data-micropolis-panel-close]").click().catch(() => {});
  await wait(200);
  await mui.locator("[data-micropolis-cty-input]").setInputFiles({ name: "audit-roundtrip.cty", mimeType: "application/octet-stream", buffer: ctyBytes });
  await micro.waitForFunction((want) => window.Micropolis?.serializeCity?.()?.totalFunds === want, beforeFunds, { timeout: 15000 });
  const afterImport = await micro.evaluate(() => { const s = window.Micropolis.serializeCity(); return { funds: s.totalFunds, time: s._cityTime }; });
  check("D-cty: imported file restores funds and clock", afterImport.funds === beforeFunds && afterImport.time > 0, JSON.stringify(afterImport));

  // ---------- Lane D/B: Bonsai city, saved record actions ----------
  await page.evaluate(() => window.AISystem6Actions.handleAction("open-bonsai-city"));
  await page.waitForSelector('[data-window="bonsaiCity"]:not(.is-hidden)', { timeout: 20000 });
  const city = await cityFrame(page);
  const cui = cityUi(page);
  await cui.locator("[data-bonsai-map-setup]").waitFor({ state: "visible", timeout: 10000 });
  await cui.locator("[data-bonsai-map-name]").fill("Audit City");
  const seedInput = cui.locator("[data-bonsai-map-seed]");
  if (await seedInput.count()) {
    const advanced = cui.locator(".bonsai-setup-advanced");
    if (await advanced.count() && !(await seedInput.first().isVisible())) await advanced.locator("summary").click();
    await seedInput.fill("424242");
  }
  await cui.locator("[data-bonsai-map-size]").selectOption("64");
  await cui.locator("[data-bonsai-map-terrain]").selectOption("balanced");
  await cui.locator("[data-bonsai-map-create]").click();
  await cui.locator("[data-bonsai-map-stack]").waitFor({ timeout: 15000 });
  await city.waitForFunction(() => document.querySelectorAll("[data-bonsai-layer]").length === 6, null, { timeout: 10000 });
  await page.evaluate(async () => { await window.AISystem6Actions.handleAction("bonsai-save"); });
  await wait(600);
  await page.evaluate(() => window.AISystem6Actions.handleAction("bonsai-open-city"));
  const row = cui.locator('[data-bonsai-city-id]:has-text("Audit City")');
  await row.first().waitFor({ timeout: 15000 });

  const ctyAction = row.locator('[data-bonsai-city-action="export-cty"]').first();
  check("D-cty: Bonsai record row offers Export .cty", await ctyAction.count() === 1);
  const [bonsaiCtyDownload] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), ctyAction.click()]);
  const bonsaiCtyBytes = await readFile(await bonsaiCtyDownload.path());
  check("D-cty: Bonsai Export .cty writes a 27,120-byte classic file", bonsaiCtyBytes.length === 27120, `${bonsaiCtyBytes.length} bytes`);
  // The loss report is a status line or a notification after export, not a
  // modal: wait for it and require that it names what did not come across.
  const lossText = await page.waitForFunction(() => {
    const desk = `${document.querySelector("#status")?.textContent || ""}\n${[...document.querySelectorAll(".notification-item-body")].map((el) => el.textContent || "").join("\n")}`;
    const frame = document.querySelector('[data-window="bonsaiCity"] iframe')?.contentDocument;
    const city = frame?.querySelector("[data-bonsai-status-message]")?.textContent || "";
    const text = `${desk}\n${city}`;
    return /did not come across|no equivalent|left behind|带不过来|没有对应/i.test(text) ? text : null;
  }, null, { timeout: 10000 }).then((handle) => handle.jsonValue(), () => "");
  check("D-cty: the export says what did not come across", Boolean(lossText), lossText.replace(/\s+/g, " ").slice(0, 160));

  const sendAction = row.locator('[data-bonsai-city-action="send-micropolis"]').first();
  check("D-send: Bonsai record row offers Send to Micropolis", await sendAction.count() === 1);
  await sendAction.click();
  // Confirm lives in the city frame (confirmSheet), not the desk system modal.
  await confirmInCity(page);
  await city.waitForFunction(() => /Sent/i.test(document.querySelector("[data-bonsai-status-message]")?.textContent || ""), null, { timeout: 20000 });
  const sentRecord = await readMicropolisCityNamed(page, "Audit City");
  check("D-send: a Micropolis-format record lands in the cities store", !!sentRecord && sentRecord.mapLen === 12000 && sentRecord.width === 120 && sentRecord.height === 100, JSON.stringify(sentRecord));

  // ---------- Lane D: the sent city opens back in Bonsai City from Micropolis ----------
  await page.evaluate(() => window.AISystem6Actions.handleAction("open-micropolis"));
  await page.waitForSelector('[data-window="micropolis"]:not(.is-hidden)', { timeout: 15000 });
  await page.evaluate(() => window.AISystem6Actions.handleAction("micropolis-open-city"));
  const bonsaiButton = microUi(page).locator("[data-micropolis-city-bonsai]").first();
  await bonsaiButton.waitFor({ timeout: 15000 });
  // What the player does: the button. (The page answers "no-runtime" for it
  // today: a frame cannot start another app. That is a game finding.)
  await bonsaiButton.click();
  const imported = await page.waitForFunction(() => {
    const frame = document.querySelector('[data-window="bonsaiCity"]:not(.is-hidden) iframe')?.contentDocument;
    return /imported/i.test(frame?.querySelector("[data-bonsai-status-message]")?.textContent || "");
  }, null, { timeout: 20000 }).then(() => true, () => false);
  const microStatus = await micro.evaluate(() => (document.querySelector("[data-micropolis-status], .micropolis-status, [role=status]")?.textContent || "").trim().slice(0, 120));
  check(
    "D-open-in-bonsai: the sent city returns through Micropolis' Open in Bonsai City",
    imported,
    `Micropolis said: ${JSON.stringify(microStatus)}`,
  );

  // A fresh worktree has no Classic font files: their 404s are the checkout,
  // not the game.
  const fontMisses = diagnostics.filter((line) => /response 404: \S*\/system\.css-reference\/fonts\//.test(line)).length;
  // Refused connections to a loopback port other than this run's server are
  // the desk's local-model probe. A refusal anywhere else still counts.
  const deskProbe = (line) => {
    const match = /^refused: (\S+)/.exec(line);
    if (!match) return false;
    try {
      const url = new URL(match[1]);
      return ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) && url.port !== String(port);
    } catch {
      return false;
    }
  };
  const probeMisses = diagnostics.filter(deskProbe).length;
  const realDiagnostics = diagnostics.filter((line) => {
    if (/response 404: \S*\/system\.css-reference\/fonts\//.test(line)) return false;
    // The in-browser embedding asks once whether its model files are staged
    // (deploy-time, not in a checkout); the answer here is no.
    if (/^response 404: \S*\/app\/vendor\/embed-model\/[^ ]*\/config\.json$/.test(line)) return false;
    if (deskProbe(line)) return false;
    return true;
  });
  const ignored = [fontMisses ? `${fontMisses} missing Classic font files` : "", probeMisses ? `${probeMisses} local-model probes` : ""].filter(Boolean).join(", ");
  check("diagnostics clean", realDiagnostics.length === 0, `${realDiagnostics.join(" | ").slice(0, 300)}${ignored ? ` (${ignored} ignored)` : ""}`);
} catch (error) {
  console.error(`AUDIT ERROR: ${error.stack || error.message}`);
  try { await page.screenshot({ path: "/private/tmp/bonsai-lane-audit-fail.png" }); console.error("screenshot: /private/tmp/bonsai-lane-audit-fail.png"); } catch {}
  check("audit completed without error", false, String(error.message || error).slice(0, 200));
} finally {
  await browser.close();
  server.kill("SIGTERM");
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.error("Failed checks:");
  for (const f of failed) console.error(`  - ${f.name}${f.detail ? ` (${f.detail})` : ""}`);
  process.exit(1);
}
process.exit(0);
