#!/usr/bin/env node
// Attributes every layout shift of the desk boot (page load until appReady
// plus an idle wait) in a real Chromium: time, value, and for each source the
// node selector and its previous/current rect.
//   node tooling/diagnose-layout-shift.mjs --url http://127.0.0.1:4370 [--profile desktop|phone|phone-net] [--runs 1] [--idle 3000] [--json]
// desktop = 1400x950; phone = 375x812 touch, 4x CPU, no network throttle;
// phone-net = the measure-web-vitals phone profile (adds ~1.6 Mbps / 150 ms).
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
const url = arg("url", "http://127.0.0.1:4173");
const runs = Number(arg("runs", 1));
const idle = Number(arg("idle", 3000));
const asJson = process.argv.includes("--json");
// --timeline also prints attribute changes on <body>, desk icons and windows
// until appReady, interleaved with the shifts, to find the toggle behind one.
const timeline = process.argv.includes("--timeline");
const profiles = {
  desktop: { viewport: { width: 1400, height: 950 }, cpu: 1 },
  phone: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, cpu: 4 },
  "phone-net": { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, cpu: 4, network: { downloadThroughput: 200_000, uploadThroughput: 90_000, latency: 150 } },
};
const names = (arg("profile", "desktop,phone")).split(",");
const browser = await chromium.launch();
const all = {};
for (const name of names) {
  const p = profiles[name];
  if (!p) throw new Error(`unknown profile ${name}`);
  all[name] = [];
  for (let r = 0; r < runs; r += 1) {
    const context = await browser.newContext({ viewport: p.viewport, isMobile: p.isMobile, hasTouch: p.hasTouch });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    if (p.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });
    if (p.network) { await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", { offline: false, ...p.network }); }
    await page.addInitScript(() => {
      const sel = (n) => {
        if (!n || n.nodeType !== 1) return n ? `#text in ${sel(n.parentElement)}` : "(removed node)";
        const parts = [];
        for (let e = n; e && e.nodeType === 1 && parts.length < 4; e = e.parentElement) {
          let s = e.localName;
          if (e.id) { parts.unshift(`${s}#${e.id}`); break; }
          const cls = [...e.classList].slice(0, 2).join(".");
          if (cls) s += `.${cls}`;
          parts.unshift(s);
        }
        return parts.join(" > ");
      };
      const r = (x) => `${Math.round(x.x)},${Math.round(x.y)} ${Math.round(x.width)}x${Math.round(x.height)}`;
      window.__ls = [];
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) {
          window.__ls.push({
            t: Math.round(e.startTime), value: e.value, input: e.hadRecentInput,
            body: Object.entries(document.body?.dataset || {}).filter(([k]) => /ready|profile|theme|appearance|boot/i.test(k)).map(([k, v]) => `${k}=${v}`).join(" "),
            sources: (e.sources || []).map((s) => ({ node: sel(s.node), prev: r(s.previousRect), cur: r(s.currentRect) })),
          });
        }
      }).observe({ type: "layout-shift", buffered: true });
      window.__mut = [];
      new MutationObserver((list) => {
        const t = Math.round(performance.now());
        if (document.body?.dataset.appReady === "ready") return;
        for (const m of list) {
          const e = m.target;
          if (e.nodeType !== 1) continue;
          const interesting = e === document.body || e === document.documentElement || e.matches?.(".icon-column > *, main.desktop > section.window, .menu-bar, .boot-screen, .boot-screen > *");
          if (!interesting) continue;
          const now = m.type === "attributes" ? e.getAttribute(m.attributeName) : "";
          window.__mut.push({ t, what: `${sel(e)} @${m.attributeName}: ${String(m.oldValue ?? "").slice(0, 80)} -> ${String(now ?? "").slice(0, 80)}` });
        }
      }).observe(document, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["class", "hidden", "style", "data-workspace-profile", "data-theme", "data-app-ready"] });
      window.__lcp = [];
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__lcp.push({ t: Math.round(e.startTime), size: e.size, node: sel(e.element) });
      }).observe({ type: "largest-contentful-paint", buffered: true });
    });
    await page.goto(`${url}/`, { waitUntil: "domcontentloaded", timeout: 180000 });
    await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 120000 });
    const readyAt = await page.evaluate(() => Math.round(performance.now()));
    await page.waitForTimeout(idle);
    const shifts = await page.evaluate(() => window.__ls);
    const lcp = await page.evaluate(() => window.__lcp);
    const mut = timeline ? await page.evaluate(() => window.__mut) : [];
    const cls = shifts.filter((s) => !s.input).reduce((a, s) => a + s.value, 0);
    all[name].push({ readyAt, cls, shifts, lcp });
    if (!asJson) {
      console.log(`\n== ${name} run ${r + 1}: CLS ${cls.toFixed(4)} (appReady at ${readyAt} ms, ${shifts.length} shifts)`);
      const rows = [...shifts.map((s) => ({ t: s.t, s })), ...mut.map((m) => ({ t: m.t, m }))].sort((a, b) => a.t - b.t);
      for (const { s, m } of rows) {
        if (m) { console.log(`  · t=${m.t}ms ${m.what}`); continue; }
        console.log(`  t=${s.t}ms value=${s.value.toFixed(4)}${s.input ? " (input)" : ""} [${s.body}]`);
        for (const src of s.sources) console.log(`    ${src.node}\n      ${src.prev} -> ${src.cur}`);
      }
      for (const c of lcp) console.log(`  LCP candidate t=${c.t}ms size=${c.size} ${c.node}`);
    }
    await context.close();
  }
}
await browser.close();
if (asJson) console.log(JSON.stringify(all, null, 2));
