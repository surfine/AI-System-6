#!/usr/bin/env node
// Open every registered window once per language in a real Chromium and record
// page errors, console errors, whether the window appeared, and raw translation
// keys visible in it. Resumable (finished window+language pairs in the output
// file are skipped), every window has its own timeout and a fresh context, and
// each result is appended as soon as it is known.
//   node tooling/probe-all-windows.mjs --url http://127.0.0.1:4291 --out run.jsonl [--only a,b]
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { windowInterfaceRegistry } from "./interface-guidelines-contract.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const url = arg("url", "http://127.0.0.1:4173");
const out = arg("out", "window-probe.jsonl");
const only = arg("only", "") ? arg("only").split(",") : null;
const perWindowMs = Number(arg("timeout", 40000));
const RAW_KEY = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+){2,}\b/g;

const done = new Set();
if (existsSync(out)) {
  for (const line of readFileSync(out, "utf8").split("\n").filter(Boolean)) {
    const row = JSON.parse(line);
    done.add(`${row.window}|${row.lang}`);
  }
}
// The writing route gates on a mounted project (routeHasProject), so a bare
// openWindow() cannot enter it (P013: the probe could not reach rebuildFlow).
// These windows first get what a writer has: a project disk, then the route's
// own open command.
const WRITING_ROUTE_WINDOWS = new Set(["teachText", "questionSheet", "outline", "sectionDrafts", "rebuildFlow"]);
const names = Object.keys(windowInterfaceRegistry).filter((n) => !only || only.includes(n));
const browser = await chromium.launch();
for (const lang of ["zh", "en"]) {
  for (const name of names) {
    if (done.has(`${name}|${lang}`)) continue;
    const row = { window: name, lang, appeared: false, pageErrors: [], consoleErrors: [], rawKeys: [], note: "" };
    const context = await browser.newContext({ viewport: { width: 1400, height: 950 } });
    const page = await context.newPage();
    page.on("pageerror", (e) => row.pageErrors.push(String(e.message).slice(0, 300)));
    page.on("console", (m) => { if (m.type() === "error") row.consoleErrors.push(m.text().slice(0, 300)); });
    const work = (async () => {
      await page.goto(`${url}/`);
      await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 30000 });
      await page.evaluate(async (l) => {
        document.querySelector("#start-here-guide .guide-close, [data-action=dismiss-guide]")?.click();
        // eslint-disable-next-line no-undef
        if (l === "zh") { currentLanguage = "zh"; await ensureLanguageFor("zh"); applyLanguage(); }
        else { currentLanguage = "en"; await ensureLanguageFor("en"); applyLanguage(); }
      }, lang);
      if (WRITING_ROUTE_WINDOWS.has(name)) {
        await page.evaluate(async () => {
          // The route windows exist only in the writing profile (the desktop
          // profile keeps them route-only unavailable). Enter it the way a
          // writer does, then open the route on the mounted project.
          if (workspaceProfile !== "writing") {
            document.getElementById("finder-writing-studio-toggle")
              ?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
            await new Promise((resolve) => setTimeout(resolve, 1200));
          }
          if (!activeProjectId) {
            window.AISystem6Actions.handleAction("new-project-disk");
            document.getElementById("new-project-disk-name").value = "Window Probe";
            document.getElementById("new-project-disk-confirm").click();
            await new Promise((resolve) => setTimeout(resolve, 600));
          }
          await window.AISystem6LazyLoader.ensureWritingFlowModule();
          await window.AISystem6WritingFlow?.openWritingFlowWindows?.();
        });
        await page.waitForFunction(() => workspaceProfile === "writing", undefined, { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(800);
      }
      await page.evaluate((n) => window.AISystem6WindowManager.openWindow(n), name);
      await page.waitForTimeout(1200);
      const info = await page.evaluate((n) => {
        const win = document.querySelector(`[data-window="${n}"]`);
        const shown = !!win && !win.classList.contains("is-hidden") && !win.classList.contains("is-app-hidden");
        return { shown, text: win ? win.innerText : "" };
      }, name);
      row.appeared = info.shown;
      row.rawKeys = [...new Set(info.text.match(RAW_KEY) || [])].slice(0, 10);
    })();
    let timer;
    try {
      await Promise.race([work, new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), perWindowMs); })]);
    } catch (error) { row.note = String(error.message).slice(0, 200); }
    clearTimeout(timer);
    await context.close().catch(() => {});
    appendFileSync(out, `${JSON.stringify(row)}\n`);
  }
}
await browser.close();
const rows = readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const bad = rows.filter((r) => !r.appeared || r.pageErrors.length || r.rawKeys.length || r.note);
console.log(`${rows.length} results, ${bad.length} with findings`);
for (const r of bad) console.log(JSON.stringify({ window: r.window, lang: r.lang, appeared: r.appeared, consoleErrors: r.consoleErrors.length, pageErrors: r.pageErrors, rawKeys: r.rawKeys, note: r.note }));
