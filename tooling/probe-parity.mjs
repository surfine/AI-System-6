#!/usr/bin/env node
// Parity probe for string-to-component conversions (lane 2).
//
// Opens each named window in a real Chromium under three appearances and two
// languages and records, for every element in the window: tag, class, the
// attributes that carry meaning, own text, a subset of computed style, and the
// box. Two runs (a tree before the change, a tree after it) are compared with
// `--compare`: any difference in structure, text, style or box is listed.
//
//   node tooling/probe-parity.mjs --url http://127.0.0.1:4291 --out before.json --only quickDraft,stickies
//   node tooling/probe-parity.mjs --compare before.json after.json [--allow-attr data-reactroot]
//
// Resumable: windows already present in --out are skipped. Every window gets
// its own context and timeout, and each result is written as soon as it is known.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { windowInterfaceRegistry } from "./interface-guidelines-contract.mjs";

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : fallback; };
const APPEARANCES = ["classic", "platinum", "liquid-glass"];
const LANGS = ["zh", "en"];
const STYLE_PROPS = ["display", "position", "width", "height", "margin", "padding", "font-size", "font-weight", "font-family", "line-height", "color", "background-color", "border", "opacity", "visibility", "overflow", "text-align", "flex-direction", "grid-template-columns", "transform", "z-index"];
const KEEP_ATTRS = /^(d|viewBox|pathLength|points|x|y|cx|cy|r|rx|ry|x1|x2|y1|y2|fill|stroke|stroke-width|transform|width|height|id|role|type|href|src|value|placeholder|disabled|hidden|checked|selected|tabindex|draggable|contenteditable|name|for|title|alt|data-.*|aria-.*)$/;

if (process.argv.includes("--compare")) {
  const [a, b] = process.argv.slice(process.argv.indexOf("--compare") + 1, process.argv.indexOf("--compare") + 3).map((f) => JSON.parse(readFileSync(f, "utf8")));
  const ignoreAttr = new Set(process.argv.flatMap((v, i) => (v === "--allow-attr" ? [process.argv[i + 1]] : [])));
  let diffs = 0;
  for (const key of Object.keys(a)) {
    if (!(key in b)) { console.log(`MISSING after: ${key}`); diffs += 1; continue; }
    const x = a[key]; const y = b[key];
    if (x.error || y.error) { if (x.error !== y.error) { console.log(`ERROR ${key}: before=${x.error} after=${y.error}`); diffs += 1; } continue; }
    if (x.nodes.length !== y.nodes.length) { console.log(`COUNT ${key}: ${x.nodes.length} -> ${y.nodes.length}`); diffs += 1; }
    for (let i = 0; i < Math.min(x.nodes.length, y.nodes.length); i += 1) {
      const p = x.nodes[i]; const q = y.nodes[i];
      const fields = [];
      if (p.tag !== q.tag) fields.push(`tag ${p.tag}->${q.tag}`);
      if (p.cls !== q.cls) fields.push(`class "${p.cls}"->"${q.cls}"`);
      if (p.text !== q.text) fields.push(`text "${p.text}"->"${q.text}"`);
      const attrKeys = new Set([...Object.keys(p.attrs), ...Object.keys(q.attrs)]);
      for (const k of attrKeys) if (!ignoreAttr.has(k) && p.attrs[k] !== q.attrs[k]) fields.push(`@${k} ${p.attrs[k]}->${q.attrs[k]}`);
      for (const k of STYLE_PROPS) if (p.style[k] !== q.style[k]) fields.push(`${k} ${p.style[k]}->${q.style[k]}`);
      if (p.box.join() !== q.box.join()) fields.push(`box ${p.box}->${q.box}`);
      if (fields.length) { console.log(`DIFF ${key} #${i} <${p.tag}.${p.cls}>: ${fields.slice(0, 4).join("; ")}`); diffs += 1; if (diffs > 200) break; }
    }
  }
  console.log(diffs ? `${diffs} difference(s)` : "identical");
  process.exit(diffs ? 1 : 0);
}

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const url = arg("url", "http://127.0.0.1:4173");
const out = arg("out", "parity.json");
const only = arg("only", "") ? arg("only").split(",") : Object.keys(windowInterfaceRegistry);
const timeoutMs = Number(arg("timeout", 60000));
const results = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : {};
const browser = await chromium.launch();

async function snapshot(page, name) {
  return page.evaluate(({ name, styleProps, keepAttrs }) => {
    const root = document.querySelector(`[data-window="${name}"]`);
    if (!root) return { error: "window did not appear" };
    const keep = new RegExp(keepAttrs);
    const nodes = [];
    for (const el of [root, ...root.querySelectorAll("*")]) {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const attrs = {};
      for (const a of el.attributes) if (keep.test(a.name)) attrs[a.name] = a.value;
      nodes.push({
        tag: el.tagName.toLowerCase(), cls: [...el.classList].sort().join(" "), attrs,
        text: [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).filter(Boolean).join("|"),
        style: Object.fromEntries(styleProps.map((p) => [p, cs.getPropertyValue(p)])),
        box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      });
    }
    return { nodes };
  }, { name, styleProps: STYLE_PROPS, keepAttrs: KEEP_ATTRS.source });
}

for (const name of only) {
  for (const look of APPEARANCES) {
    for (const lang of LANGS) {
      const key = `${name}|${look}|${lang}`;
      if (results[key]) continue;
      const context = await browser.newContext({ viewport: { width: 1400, height: 950 } });
      const page = await context.newPage();
      let entry;
      try {
        entry = await Promise.race([
          (async () => {
            await page.goto(`${url}/`);
            await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 30000 });
            await page.evaluate(async ({ lang, look }) => {
              document.querySelector("#start-here-guide .guide-close, [data-action=dismiss-guide]")?.click();
              currentLanguage = lang; await ensureLanguageFor(lang); applyLanguage();
              await window.AISystem6Actions.handleAction(`set-theme-${look}`);
            }, { lang, look });
            await page.waitForTimeout(600);
            await page.evaluate((n) => window.AISystem6WindowManager.openWindow(n), name);
            await page.waitForTimeout(1500);
            return snapshot(page, name);
          })(),
          new Promise((resolve) => setTimeout(() => resolve({ error: "timeout" }), timeoutMs)),
        ]);
      } catch (error) { entry = { error: String(error.message).slice(0, 160) }; }
      results[key] = entry;
      writeFileSync(out, JSON.stringify(results));
      await context.close().catch(() => {});
    }
  }
}
await browser.close();
console.log(`${Object.keys(results).length} snapshot(s) in ${out}`);
