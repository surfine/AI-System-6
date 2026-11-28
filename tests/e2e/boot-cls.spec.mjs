// Boot layout shift on the desktop, in a real Chromium.
//
//   node tests/e2e/boot-cls.spec.mjs   (build:app first)
//
// Cumulative Layout Shift from page load until appReady plus 3 s idle, at
// 1400x950, on a fresh profile. The budget is 0.1 (CLAUDE.md, p75 mobile);
// the gate takes the median of three boots so one noisy run cannot flip it.
// The shifts it caught (2026-11-27, 0.12): the desk under the opaque starting
// screen rearranging as settings and the workspace profile arrived from
// storage, the empty greeting box filling, and the desk dropping by the menu
// bar's height when the bar appeared. tooling/diagnose-layout-shift.mjs names
// the element behind each shift when this goes red.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";

const BUDGET = 0.1;
const RUNS = 3;

const { child: server, url } = await startAppServer(repositoryRoot, { marker: "boot-cls" });
const browser = await chromium.launch();
const values = [];
let failed = false;
try {
  for (let i = 0; i < RUNS; i += 1) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 950 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__bootCls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__bootCls += entry.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(`${url}/`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 120000 });
    await page.waitForTimeout(3000);
    values.push(await page.evaluate(() => window.__bootCls));
    await context.close();
  }
  const median = [...values].sort((a, b) => a - b)[Math.floor(RUNS / 2)];
  const detail = `median ${median.toFixed(4)} of [${values.map((v) => v.toFixed(4)).join(", ")}], budget ${BUDGET}`;
  if (median <= BUDGET) console.log(`OK  boot-cls: desktop boot CLS within budget (${detail})`);
  else {
    failed = true;
    console.error(`NO  boot-cls: desktop boot CLS over budget (${detail}); run node tooling/diagnose-layout-shift.mjs --url <server> --profile desktop`);
  }

  // The greeting holds its place on a phone. A slow start (the 3 s timer adds
  // .is-slow: progress bar and checklist) and a failed one (Sad Mac and the
  // three recovery buttons) open below the Happy Mac and its sentence; before
  // 2026-11-27 they re-centred the screen and moved both (throttled phone
  // CLS 0.074). The screen is held up by withholding app.bundle.js, and the
  // states are the classes and text the runtime itself sets.
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.route(/app\.bundle\.js/, (route) => route.abort());
  await page.goto(`${url}/`, { waitUntil: "load", timeout: 120000 });
  const rects = () => page.evaluate(() => ["#boot-screen > .happy-mac", "#boot-message"].map((selector) => {
    const r = document.querySelector(selector).getBoundingClientRect();
    return `${selector} y=${Math.round(r.y)} h=${Math.round(r.height)}`;
  }).join(", "));
  const frame = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await frame();
  const greeting = await rects();
  await page.evaluate(() => {
    document.getElementById("boot-screen").classList.add("is-slow");
    document.getElementById("boot-message").textContent = "Checking disks…";
  });
  await frame();
  const slow = await rects();
  await page.evaluate(() => {
    document.querySelector("#boot-screen > .happy-mac").className = "happy-mac is-sad";
    document.getElementById("boot-message").textContent = "AI System 6 couldn't finish starting.";
    document.getElementById("boot-failure-message").textContent = "AI System 6 couldn't finish starting.";
    document.getElementById("boot-failure-actions").classList.remove("is-hidden");
  });
  await frame();
  const failure = await rects();
  await context.close();
  const still = greeting === slow && slow === failure;
  const phoneDetail = `greeting [${greeting}] slow [${slow}] failure [${failure}]`;
  if (still) console.log(`OK  boot-cls: phone greeting holds its place when starting turns slow or fails (${phoneDetail})`);
  else {
    failed = true;
    console.error(`NO  boot-cls: phone greeting moved when starting turned slow or failed (${phoneDetail}); the reserved rows are in .boot-screen, 00-foundation.css`);
  }
} catch (error) {
  failed = true;
  console.error(`NO  boot-cls: ${error?.stack || error}`);
} finally {
  await browser.close();
  await stopProcess(server);
}
process.exit(failed ? 1 : 0);
