// Window snapshots in a real browser (plan 3.7 and phase 0.6).
//
// For each engine and appearance: the conformance window (a bridged iframe
// whose app hands over DOM-producer pictures) and Note Pad (an ordinary DOM
// window), each through WindowShade peek and through the minimize capture the
// Dock and the warp draw. Also: the DOM producer's raw picture beside a
// screenshot of the live frame, a busy frame (snapshot requests unanswered)
// to show the desk never waits on it, and the capability withheld to show
// the plain fallback without an error.
//
//   npm run build:app && node tooling/apps/snapshot-capture.mjs [--engines chromium,webkit] [--out <dir>]
//
// Output (default output/app-extraction-phase0/snapshots/): PNG/JPEG
// captures, snapshots.json and snapshots.log.

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import { startAppServer, stopProcess } from "../lib/app-preview-server.mjs";
import { bootDesk, closeConformanceWindow, openConformanceWindow } from "./conformance-run.mjs";
import { root } from "./lib.mjs";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : fallback;
};
const engines = option("--engines", "chromium,webkit").split(",");
const out = join(root, option("--out", "output/app-extraction-phase0/snapshots"));
mkdirSync(out, { recursive: true });
const logPath = join(out, "snapshots.log");
writeFileSync(logPath, "");
const log = (line) => { console.log(line); appendFileSync(logPath, `${line}\n`); };
const CELLS = [{ appearance: "classic", colorMode: "light" }, { appearance: "big-sur", colorMode: "light" }];

function saveDataUrl(dataUrl, path) {
  const match = /^data:image\/(png|jpeg);base64,(.+)$/.exec(String(dataUrl || ""));
  if (!match) return null;
  const file = `${path}.${match[1] === "jpeg" ? "jpg" : "png"}`;
  writeFileSync(file, Buffer.from(match[2], "base64"));
  return file;
}

async function waitForHeld(page) {
  await page.waitForFunction(() => !!window.__conformanceSession?.heldSnapshot(), null, { timeout: 15000 });
}

// The desk's own cascade hides a collapsed window's content during a shade
// peek today (.window.is-collapsed > :not(.title-bar):not(.grow-box) in
// 60-responsive.css outranks the 10-windows.css peek rule), for every window.
// The diagnostic pass neutralises that one rule for both windows alike, so the
// picture the peek holds can be seen; the product pass leaves it alone.
const NEUTRALISE = ".window.is-collapsed.is-shade-peeking > .window-pane { display: flex !important; }";

async function peekShot(page, selector, path, { neutralise = false } = {}) {
  if (neutralise) await page.addStyleTag({ content: NEUTRALISE });
  const state = await page.evaluate(async (sel) => {
    await ensureLazySystemModule("app/core/window-peek.js", "AISystem6WindowPeekLoaded");
    const win = document.querySelector(sel);
    if (!win.classList.contains("is-collapsed")) toggleCollapsed(win);
    const canPeek = window.AISystem6WindowPeek.canPeekWindow(win);
    let began = false;
    let error = "";
    try { began = window.AISystem6WindowPeek.beginPeek(win); } catch (caught) { error = String(caught?.message || caught); }
    const cover = win.querySelector(".app-snapshot-cover");
    const frame = win.querySelector("iframe");
    return { canPeek, began, error, covered: !!cover, frameHidden: frame ? getComputedStyle(frame).display === "none" : null };
  }, selector);
  await page.waitForTimeout(250);
  if (state.began) await page.locator(selector).screenshot({ path });
  const after = await page.evaluate((sel) => {
    const win = document.querySelector(sel);
    window.AISystem6WindowPeek.endPeek(win);
    const frame = win.querySelector("iframe");
    const restored = !win.querySelector(".app-snapshot-cover") && (!frame || getComputedStyle(frame).display !== "none");
    const detail = restored ? "" : `cover ${!!win.querySelector(".app-snapshot-cover")}, frame display ${frame ? getComputedStyle(frame).display : "absent"} inline "${frame?.getAttribute("style") || ""}", peeking ${win.classList.contains("is-shade-peeking")}, collapsed ${win.classList.contains("is-collapsed")}, connected ${!!frame?.isConnected}`;
    toggleCollapsed(win);
    return { restored, restoredDetail: detail };
  }, selector);
  if (neutralise) await page.evaluate((rule) => [...document.querySelectorAll("style")].filter((node) => node.textContent === rule).forEach((node) => node.remove()), NEUTRALISE);
  await page.waitForTimeout(250);
  return { ...state, ...after, capture: state.began ? path : null };
}

async function minimizeCapture(page, selector, path) {
  const result = await page.evaluate(async (sel) => {
    await ensureLazySystemModule("app/core/window-minimize.js", "AISystem6WindowMinimizeLoaded");
    const win = document.querySelector(sel);
    const started = performance.now();
    let capture = null;
    let error = "";
    try { capture = await window.AISystem6WindowMinimize.captureDomWindowBitmap(win); } catch (caught) { error = String(caught?.message || caught); }
    return { ms: Math.round(performance.now() - started), dataUrl: capture?.dataUrl || null, source: capture?.source || null, error };
  }, selector);
  return { ms: result.ms, source: result.source, error: result.error, capture: saveDataUrl(result.dataUrl, path) };
}

async function runCell(browser, url, engine, cell) {
  const tag = `${engine}-${cell.appearance}`;
  const { context, page, consoleErrors } = await bootDesk(browser, url, cell);
  const record = { engine, ...cell };
  try {
    await openConformanceWindow(page);
    const frame = await (async () => {
      for (let waited = 0; waited < 15000; waited += 100) {
        const found = page.frames().find((candidate) => candidate.url().includes("/apps/_conformance/"));
        if (found) return found;
        await page.waitForTimeout(100);
      }
      return null;
    })();
    await frame.waitForFunction(() => document.documentElement.dataset.conformance === "app-done", null, { timeout: 20000 });
    await waitForHeld(page);
    // A fresh picture of the page as it now stands, then the producer's raw
    // output beside a screenshot of the live frame.
    await page.evaluate(() => window.__conformanceSession.refreshSnapshot());
    const held = await page.evaluate(() => {
      const session = window.__conformanceSession;
      const picture = session.heldSnapshot();
      return { width: picture.width, height: picture.height, scale: picture.scale, dataUrl: session.snapshotDataUrl() };
    });
    record.producer = { width: held.width, height: held.height, scale: held.scale, capture: saveDataUrl(held.dataUrl, join(out, `producer-dom-${tag}`)) };
    await page.locator('[data-window="appConformance"] iframe').screenshot({ path: join(out, `live-frame-${tag}.png`) });
    record.liveFrame = join(out, `live-frame-${tag}.png`);

    await page.evaluate(() => {
      window.AISystem6WindowManager.openWindow("notePad");
      const note = document.querySelector('[data-window="notePad"]');
      Object.assign(note.style, { left: "740px", top: "90px" });
    });
    await page.waitForTimeout(400);

    record.peek = {
      bridged: await peekShot(page, '[data-window="appConformance"]', join(out, `peek-bridged-${tag}.png`)),
      ordinary: await peekShot(page, '[data-window="notePad"]', join(out, `peek-ordinary-${tag}.png`)),
    };
    record.peekDiagnostic = {
      bridged: await peekShot(page, '[data-window="appConformance"]', join(out, `peek-bridged-neutralised-${tag}.png`), { neutralise: true }),
      ordinary: await peekShot(page, '[data-window="notePad"]', join(out, `peek-ordinary-neutralised-${tag}.png`), { neutralise: true }),
    };
    record.minimize = {
      bridged: await minimizeCapture(page, '[data-window="appConformance"]', join(out, `minimize-bridged-${tag}`)),
      ordinary: await minimizeCapture(page, '[data-window="notePad"]', join(out, `minimize-ordinary-${tag}`)),
    };

    // Busy frame: the app stops answering snapshot requests. The Dock's
    // preview and the minimize capture must not wait on it.
    record.busy = await page.evaluate(async () => {
      const session = window.__conformanceSession;
      await session.command("conformance-busy");
      const win = session.windowEl;
      const held = session.heldSnapshot();
      let started = performance.now();
      const refreshed = await session.refreshSnapshot();
      const refreshMs = Math.round(performance.now() - started);
      await ensureLazySystemModule("app/core/window-preview.js", "AISystem6WindowPreviewLoaded").catch(() => {});
      window.AISystem6WindowPreview?.release?.(win);
      started = performance.now();
      const preview = await window.AISystem6WindowPreview?.get?.(win);
      const previewMs = Math.round(performance.now() - started);
      // Whatever the frame does, the desk has a picture within the reply window:
      // the held one, or one the app pushed on its own meanwhile.
      return { refreshMs, answeredFromHeld: !!held && !!refreshed && refreshMs < 400, previewMs, previewHasPicture: !!preview?.url };
    });

    // A real minimize where the appearance draws the effect.
    record.realMinimize = await page.evaluate(async () => {
      const win = window.__conformanceSession.windowEl;
      const ok = window.AISystem6WindowMinimize.minimize(win);
      await new Promise((resolve) => setTimeout(resolve, 1400));
      return { minimized: ok !== false && win.classList.contains("is-minimized") };
    });
    await page.screenshot({ path: join(out, `desk-after-minimize-${tag}.png`) });
    record.realMinimize.capture = join(out, `desk-after-minimize-${tag}.png`);
    await page.evaluate(() => {
      const win = window.__conformanceSession.windowEl;
      window.AISystem6WindowMinimize.restore?.(win);
    });
    await page.waitForTimeout(600);
    await closeConformanceWindow(page);

    // Capability withheld: no picture, so the plain behaviour — no peek and
    // no DOM miniature — and no error.
    await openConformanceWindow(page, { withhold: ["snapshot"] });
    await page.waitForFunction(() => window.__conformanceSession?.status === "ready", null, { timeout: 15000 }).catch(() => {});
    record.withheld = await page.evaluate(async () => {
      const win = window.__conformanceSession.windowEl;
      toggleCollapsed(win);
      const canPeek = window.AISystem6WindowPeek.canPeekWindow(win);
      const began = window.AISystem6WindowPeek.beginPeek(win);
      toggleCollapsed(win);
      let error = "";
      let capture = null;
      try { capture = await window.AISystem6WindowMinimize.captureDomWindowBitmap(win); } catch (caught) { error = String(caught?.message || caught); }
      return { held: !!window.__conformanceSession.heldSnapshot(), canPeek, began, minimizeCapture: !!capture, error };
    });
    await closeConformanceWindow(page);
    record.pageErrors = consoleErrors;
  } catch (error) {
    record.error = String(error?.stack || error);
  } finally {
    await context.close();
  }
  const pb = record.peek?.bridged || {};
  const mb = record.minimize?.bridged || {};
  const ok = !record.error
    && pb.began && pb.covered && pb.frameHidden && pb.restored
    && record.peek.ordinary.began
    && mb.capture && mb.source === "dom"
    && record.minimize.ordinary.capture
    && record.busy.answeredFromHeld && record.busy.previewHasPicture
    && !record.withheld.held && !record.withheld.canPeek && !record.withheld.began && !record.withheld.minimizeCapture && !record.withheld.error;
  record.ok = !!ok;
  if (pb.restoredDetail) log(`      not restored: ${pb.restoredDetail}`);
  log(`${ok ? "OK " : "NO "} ${engine}/${cell.appearance}: peek bridged ${pb.began ? "shown" : "refused"} (cover ${pb.covered}, frame hidden ${pb.frameHidden}, restored ${pb.restored}); minimize bridged ${mb.source || "none"} in ${mb.ms ?? "?"} ms, ordinary ${record.minimize?.ordinary?.source || "none"} in ${record.minimize?.ordinary?.ms ?? "?"} ms; busy frame: refresh ${record.busy?.refreshMs} ms answered ${record.busy?.answeredFromHeld}, Dock preview ${record.busy?.previewMs} ms picture ${record.busy?.previewHasPicture}; withheld: peek ${record.withheld?.canPeek ? "allowed" : "refused"}, miniature ${record.withheld?.minimizeCapture ? "made" : "none"}, error "${record.withheld?.error || ""}"${record.error ? `; ERROR ${record.error.split("\n")[0]}` : ""}`);
  return record;
}

const server = await startAppServer(root, { marker: "--ais6-snapshot-capture" });
const report = [];
try {
  for (const engine of engines) {
    const browser = await (engine === "webkit" ? webkit : chromium).launch();
    try {
      for (const cell of CELLS) report.push(await runCell(browser, server.url, engine, cell));
    } finally {
      await browser.close();
    }
  }
} finally {
  await stopProcess(server.child);
}
writeFileSync(join(out, "snapshots.json"), `${JSON.stringify(report, null, 2)}\n`);
log(`${report.every((cell) => cell.ok) ? "OK " : "NO "} snapshots: ${report.filter((cell) => cell.ok).length}/${report.length} cells; captures in ${out}`);
process.exit(report.every((cell) => cell.ok) ? 0 : 1);
