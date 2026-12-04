// Screenshots of each extracted app running in the desk, for its README.
//
// Opens every window an app's manifest declares, in a real desk, in Classic
// and in Liquid Glass, and saves a picture of the window as it is on screen:
// the real frame, not a mock. Where a first screen says little, a scene does
// what a writer would do first (start a city, ask a question, draft
// captions) with the machine's own local model (LM Studio on 127.0.0.1:1234,
// if it is running; otherwise the scene's shot shows what the app says
// without a model). The desk build must be current.
//
//   npm run build:app && node tooling/apps/readme-shots.mjs [--apps id,id] [--no-scene window,window] [--out <dir>]
//
// Output (default output/readme-shots/<app id>/<window>-<appearance>.png)
// and shots.log beside them.

import { readSource } from "../lib/desk-source.mjs";
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { startAppServer, stopProcess } from "../lib/app-preview-server.mjs";
import { root } from "./lib.mjs";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : fallback;
};
const appsDir = join(root, "apps/desktop/apps");
const wanted = option("--apps", "") ? option("--apps", "").split(",") : null;
// Windows whose scene is skipped (their first screen is shot instead), e.g.
// when no model is reachable: --no-scene bureaucracyMeme,endfieldTerminal
const noScene = new Set(option("--no-scene", "").split(",").filter(Boolean));
const out = resolve(root, option("--out", "output/readme-shots"));
mkdirSync(out, { recursive: true });
const logPath = join(out, "shots.log");
writeFileSync(logPath, "");
const log = (line) => { console.log(line); appendFileSync(logPath, `${line}\n`); };

// Engines that compile or fetch large assets get longer to settle.
const SETTLE_MS = { doom: 15000, openttd: 25000, "bonsai-city": 15000, "cmf-studio": 20000, micropolis: 12000, plaintext: 10000, "tidal-letters": 20000 };
const CELLS = [
  { appearance: "classic", colorMode: "light" },
  { appearance: "liquid-glass", colorMode: "light" },
];

// Windows that are not worth a README picture on their own (a video frame
// that is black until the player presses play).
const SKIP = new Set(["oneMoreTuneFilm"]);

// What a writer does first in a window, run inside its frame.
const SCENES = {
  bureaucracyMeme: async (frame) => {
    await frame.fill("#bureaucracy-topic-input", "The office printer has been broken since March");
    // A small local model does not always return the six captions the app
    // asks for, and the app then says so; a writer would press again.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await frame.click("#bureaucracy-generate-button");
      try {
        await frame.waitForSelector("#bureaucracy-candidates [data-caption-id]", { timeout: 120000 });
        break;
      } catch {
        await frame.waitForSelector("#bureaucracy-generate-button:not([disabled])", { timeout: 60000 }).catch(() => {});
      }
    }
    await frame.click("#bureaucracy-candidates [data-caption-id]");
  },
  endfieldTerminal: async (frame) => {
    await frame.click(".endfield-recent-list button, #endfield-recent-list button");
    // The answer is in once its evidence list is drawn (or the error card).
    await frame.waitForSelector("[data-evidence-index], .endfield-error", { timeout: 240000 });
    // The verdict sits under the evidence cards, usually below the fold. The
    // picture is evidence of the answer, so bring it into view.
    if (!(await frame.$(".endfield-error"))) {
      await frame.evaluate(() => {
        const verdict = document.querySelector(".endfield-verdict, .endfield-answer .markdown-body");
        if (verdict) verdict.scrollIntoView({ block: "start" });
      });
    }
  },
  bonsaiCity: async (frame) => {
    await frame.getByRole("button", { name: /Start City|开始/ }).first().click();
    await frame.waitForTimeout(12000);
  },
};

async function bootDesk(browser, url, { appearance, colorMode }) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: colorMode, deviceScaleFactor: 2 });
  await context.addInitScript(({ theme, mode }) => {
    localStorage.setItem("ai-system-6-theme", theme);
    localStorage.setItem("ai-system-6-color-mode", mode);
  }, { theme: appearance, mode: colorMode });
  const page = await context.newPage();
  if (process.env.SHOTS_DEBUG) {
    page.on("request", (r) => { if (/:1234\//.test(r.url())) console.log("REQ", r.method(), r.url()); });
    page.on("response", (r) => { if (/:1234\//.test(r.url()) || r.status() >= 400) console.log("RES", r.status(), r.url()); });
    page.on("console", (m) => { if (m.type() === "error" || /model|lm studio|caption/i.test(m.text())) console.log("CON", m.type(), m.text().slice(0, 200)); });
  }
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => ["ready", "error"].includes(document.body.dataset.appReady), null, { timeout: 30000 });
  await page.evaluate(({ theme, mode }) => {
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    window.AISystem6Theme?.applyTheme?.(theme, { experimental: true, persist: false, announce: false });
    window.AISystem6Theme?.applyColorMode?.(mode, { persist: false });
  }, { theme: appearance, mode: colorMode });
  // The machine's local model, when one answers; a scene without it shows
  // the app's own "no model" message, which is also true.
  // toggle:false — the default {toggle:true} call DISCONNECTS a desk that is
  // already connected (the boot readiness check connects when LM Studio
  // answers), so the scene would run with the local model switched off.
  await page.evaluate(() => (typeof connectLocalLmStudio === "function" ? connectLocalLmStudio({ toggle: false, silent: true }) : null)).catch(() => null);
  await page.waitForTimeout(400);
  return { context, page };
}

const apps = readdirSync(appsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
  .map((entry) => entry.name)
  .filter((id) => !wanted || wanted.includes(id));

const server = await startAppServer(root, { marker: "--readme-shots" });
// Chrome's local-network-access check would also stop the page from the
// machine's own model server; this run is on this machine, for its pictures.
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests"] });
let failures = 0;
try {
  for (const id of apps) {
    let manifest;
    try { manifest = JSON.parse(readSource(join(appsDir, id, "app.manifest.json"), "utf8")); } catch { continue; }
    mkdirSync(join(out, id), { recursive: true });
    for (const cell of CELLS) {
      for (const win of manifest.windows || []) {
        const name = win.window;
        if (SKIP.has(name)) continue;
        const { context, page } = await bootDesk(browser, server.url, cell);
        try {
          await page.evaluate((windowName) => window.AISystem6WindowManager?.openWindow?.(windowName), name);
          const selector = `section.window[data-window="${name}"]`;
          await page.waitForSelector(`${selector}:not(.is-hidden) iframe`, { timeout: 30000 });
          await page.waitForTimeout(SETTLE_MS[id] || 8000);
          if (SCENES[name] && !noScene.has(name)) {
            const frame = page.frameLocator(`${selector} iframe`);
            const handle = await page.locator(`${selector} iframe`).elementHandle();
            const content = await handle.contentFrame();
            try { await SCENES[name](content || frame); } catch (error) { log(`..  ${id} ${name} ${cell.appearance}: scene stopped: ${String(error?.message || error).split("\n")[0]}`); }
            await page.waitForTimeout(1500);
          }
          const file = join(out, id, `${name}-${cell.appearance}.png`);
          await page.locator(selector).screenshot({ path: file });
          log(`OK  ${id} ${name} ${cell.appearance}`);
        } catch (error) {
          failures += 1;
          log(`NO  ${id} ${name} ${cell.appearance}: ${String(error?.message || error).split("\n")[0]}`);
        } finally {
          await context.close();
        }
      }
    }
  }
} finally {
  await browser.close();
  await stopProcess(server.child);
}
log(`${failures ? "NO" : "OK"}  readme shots: ${failures} failed`);
process.exitCode = failures ? 1 : 0;
