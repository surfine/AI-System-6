#!/usr/bin/env node
// Web-vitals baseline from a real Chromium Performance run (no Lighthouse
// dependency): boot LCP/CLS and the INP of opening the main windows, desktop
// and an emulated mid-tier phone (375x812, 4x CPU slowdown, ~1.6 Mbps).
//   node tooling/measure-web-vitals.mjs --url http://127.0.0.1:4340 --runs 5 --out internal/evidence/p4s/web-vitals.json
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
const url = arg("url", "http://127.0.0.1:4173");
const runs = Number(arg("runs", 5));
const out = arg("out", "web-vitals.json");
const WINDOWS = ["teachText", "finder", "documents", "scrapbook", "reader", "quickDraft", "clioTalk"];
const profiles = {
  desktop: { viewport: { width: 1400, height: 950 }, cpu: 1, network: null },
  phone: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, cpu: 4, network: { downloadThroughput: 200_000, uploadThroughput: 90_000, latency: 150 } },
};
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] : null; };
const browser = await chromium.launch();
const report = { url, runs, at: new Date().toISOString(), profiles: {} };
for (const [name, p] of Object.entries(profiles)) {
  const boot = { lcp: [], cls: [], ready: [] };
  const inp = Object.fromEntries(WINDOWS.map((w) => [w, []]));
  for (let i = 0; i < runs; i += 1) {
    const context = await browser.newContext({ viewport: p.viewport, isMobile: p.isMobile, hasTouch: p.hasTouch });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    if (p.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });
    if (p.network) { await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", { offline: false, ...p.network }); }
    await page.addInitScript(() => {
      window.__v = { lcp: 0, cls: 0, events: [] };
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__v.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__v.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__v.events.push({ name: e.name, d: e.duration, t: e.startTime }); }).observe({ type: "event", durationThreshold: 16, buffered: true });
    });
    const t0 = Date.now();
    await page.goto(`${url}/`, { waitUntil: "domcontentloaded", timeout: 180000 });
    await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 120000 });
    boot.ready.push(Date.now() - t0);
    await page.waitForTimeout(2500);
    const v = await page.evaluate(() => ({ lcp: window.__v.lcp, cls: window.__v.cls }));
    boot.lcp.push(v.lcp); boot.cls.push(v.cls);
    for (const w of WINDOWS) {
      await page.evaluate(() => { window.__v.events.length = 0; });
      // a real click on the same command a menu or Dock uses, so event timing sees a user interaction
      await page.evaluate((n) => { const b = document.createElement("button"); b.id = "__vitals_btn"; b.style.cssText = "position:fixed;left:0;top:0;width:44px;height:44px;opacity:0.01;z-index:99999"; b.addEventListener("click", () => { window.AISystem6WindowManager.openWindow(n); }); document.body.append(b); }, w);
      await page.click("#__vitals_btn").catch(() => {});
      await page.waitForTimeout(1500);
      const worst = await page.evaluate(() => Math.max(0, ...window.__v.events.filter((e) => /click|pointerup|mouseup|keydown|pointerdown/.test(e.name)).map((e) => e.d)));
      inp[w].push(worst);
      await page.evaluate(() => document.getElementById("__vitals_btn")?.remove());
    }
    await context.close();
  }
  report.profiles[name] = {
    boot: { lcpMs: { median: pct(boot.lcp, 0.5), p75: pct(boot.lcp, 0.75) }, cls: { median: pct(boot.cls, 0.5), p75: pct(boot.cls, 0.75) }, appReadyMs: { median: pct(boot.ready, 0.5), p75: pct(boot.ready, 0.75) } },
    openWindowInpMs: Object.fromEntries(WINDOWS.map((w) => [w, { median: pct(inp[w], 0.5), p75: pct(inp[w], 0.75) }])),
  };
  console.log(name, JSON.stringify(report.profiles[name].boot));
}
await browser.close();
writeFileSync(out, JSON.stringify(report, null, 2));
console.log("wrote", out);
