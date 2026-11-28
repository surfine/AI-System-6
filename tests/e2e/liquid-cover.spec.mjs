// Cover Glass in a real Chromium (software WebGL2), the half of the window the
// Node page world cannot run: the kernel's pixels, the PNG that leaves, the
// preset thumbnails, layout-dependent direct manipulation, the vision request,
// and (liquid-cover-runtime.mjs) Aqua on a saved cover, PNG export under load,
// the SDF worker scheduler and motion preview pacing.
//
//   node tests/e2e/liquid-cover.spec.mjs     (needs `npm run build:app` first)

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, dismissGuide } from "./helpers.mjs";
import { runAquaSuite, runExportSuite, runPacingSuite, runSdfSchedulerSuite } from "./liquid-cover-runtime.mjs";

const failures = [];
const check = (ok, message, detail = "") => {
  if (ok) console.log(`OK  liquid-cover-e2e: ${message}${process.env.LC_E2E_VERBOSE && detail ? ` -- ${detail}` : ""}`);
  else {
    failures.push(message);
    console.error(`NO  liquid-cover-e2e: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

async function runGlassMixSuite(context) {
  // its own desk: dragging Glass Mix repaints the glass, which the pixel suite must not inherit
  const out = [];
  const mp = await context.newPage();
  await bootApp(mp);
  await dismissGuide(mp);
  await mp.evaluate(async () => { await window.AISystem6WindowManager.openWindow("liquidCover"); });
  await mp.waitForFunction(() => document.querySelectorAll("#lc-preset-row [data-preset-key]").length > 0, undefined, { timeout: 20_000 });
  // --- Glass Mix: between two material stops the sliders hold the exact interpolated design value ---
  const mix = await mp.evaluate(() => {
    const ids = ["lc-light-intensity", "lc-splay", "lc-blur-radius", "lc-brightness", "lc-saturation", "lc-shadow-factor", "lc-shadow-expand", "lc-refraction", "lc-dispersion", "lc-light-angle"];
    const read = () => Object.fromEntries(ids.map((id) => [id, Number(document.getElementById(id).value)]));
    const click = (key) => document.querySelector(`#lc-preset-row [data-preset-key="${key}"]`).click();
    const drag = (v) => {
      const el = document.getElementById("lc-material-mix");
      el.value = String(v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    click("thinfrost");
    const a = read();
    click("frosted");
    const b = read();
    drag(45); // one third of the way from 35 to 65
    const got = read();
    const stepAttrs = ids.map((id) => document.getElementById(id).step);
    return { a, b, got, stepAttrs, shown: document.getElementById("lc-blur-radius-v").textContent };
  });
  const fractional = Object.keys(mix.a).filter((id) => Math.abs((mix.a[id] + (mix.b[id] - mix.a[id]) / 3) % 1) > 0.01);
  const exact = Object.keys(mix.a).every((id) => Math.abs(mix.got[id] - (mix.a[id] + (mix.b[id] - mix.a[id]) / 3)) < 1e-9);
  out.push([fractional.length >= 2 && exact, "Glass Mix at 45 stores the exact interpolated design values on the real sliders (not rounded to the slider step)", JSON.stringify({ fractional, got: mix.got, a: mix.a, b: mix.b, step: mix.stepAttrs })]);
  out.push([/^-?\d+(\.\d{1,2})?$/.test(mix.shown), "the readout of an interpolated value stays short", mix.shown]);
  await mp.close();
  return out;
}

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "liquid-cover-e2e" });
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));
  await bootApp(page);
  await dismissGuide(page);
  await page.evaluate(async () => {
    await window.AISystem6WindowManager.openWindow("liquidCover");
  });
  await page.waitForFunction(() => document.querySelectorAll("#lc-preset-row [data-preset-key]").length > 0, undefined, { timeout: 20_000 });
  await page.waitForFunction(() => document.querySelector("#lc-preset-row .is-rendered"), undefined, { timeout: 30_000 }).catch(() => {});

  // --- the renderer starts, and the controls keep working ---
  const status = await page.evaluate(() => document.getElementById("lc-ai-status").textContent);
  check(!/WebGL unavailable/.test(status), "WebGL2 starts in a real browser: no degraded-mode message", status);
  const rendered = await page.evaluate(() => {
    const cards = [...document.querySelectorAll("#lc-preset-row .lc-preset-preview")];
    return { total: cards.length, rendered: cards.filter((c) => c.classList.contains("is-rendered") && /url\(/.test(c.style.backgroundImage) && c.style.backgroundSize === "cover").length };
  });
  check(rendered.total === 11 && rendered.rendered === rendered.total, "every preset card shows the glass kernel's own render, sized inline", JSON.stringify(rendered));

  // --- the artboard really paints: not blank, not the bare backdrop ---
  const pixels = await page.evaluate(async () => {
    const url = await window.AISystem6LiquidCover.renderDataUrl(400);
    const image = new Image();
    image.src = url;
    await image.decode();
    const c = document.createElement("canvas");
    c.width = image.width; c.height = image.height;
    const g = c.getContext("2d");
    g.drawImage(image, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height).data;
    let min = 255, max = 0;
    for (let i = 0; i < data.length; i += 4) { const l = (data[i] + data[i + 1] + data[i + 2]) / 3; min = Math.min(min, l); max = Math.max(max, l); }
    return { w: image.width, h: image.height, spread: max - min };
  });
  check(pixels.w === 400 && pixels.h === 225 && pixels.spread > 40, "the cover renders a real picture (16:9, tonal range) through the public renderDataUrl", JSON.stringify(pixels));

  // --- the PNG that leaves: one shared exit, named by its pixels ---
  await page.evaluate(() => { const s = document.getElementById("lc-export-res"); s.value = "1"; s.dispatchEvent(new Event("change", { bubbles: true })); });
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60_000 }).catch(() => null),
    page.evaluate(() => window.AISystem6LiquidCover.runMenuCommand("export-png")),
  ]);
  check(!!download && /^liquid-glass-1280x720\.png$/.test(download.suggestedFilename()), "export saves a PNG named by its pixel size", download ? download.suggestedFilename() : "no download");

  if (download) {
    const file = await download.path();
    const { readFileSync } = await import("node:fs");
    const bytes = readFileSync(file);
    const isPng = bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
    check(isPng && bytes.readUInt32BE(16) === 1280 && bytes.readUInt32BE(20) === 720, "the shipped PNG is a real PNG of exactly the promised pixel size (supersampled, downscaled once)", `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`);
  }

  // --- 3:2 at 4x lands on an exact 6000x4000 when the GPU holds it ---
  const dims = await page.evaluate(() => {
    document.querySelector('.lc-aspect [data-k="3:2"]').click();
    const s = document.getElementById("lc-export-res"); s.value = "4"; s.dispatchEvent(new Event("change", { bubbles: true }));
    return { note: document.getElementById("lc-export-dim").textContent, max: document.getElementById("lc-canvas").getContext("webgl2").getParameter(0x0D33) };
  });
  const expect6000 = dims.max >= 6000;
  check(expect6000 ? /6000 × 4000/.test(dims.note) : /×/.test(dims.note) && !/6000/.test(dims.note), "export resolution is clamped to what the GPU can hold, and exact 6000×4000 when it can", JSON.stringify(dims));
  await page.evaluate(() => { document.querySelector('.lc-aspect [data-k="16:9"]').click(); });

  // --- fonts: an uninstalled system font explains itself instead of substituting ---
  const font = await page.evaluate(() => {
    const select = document.getElementById("lc-font");
    const index = [...select.options].findIndex((o) => o.dataset.fontAvailable === "false");
    if (index < 0) return { skipped: true };
    const before = select.value;
    select.selectedIndex = index;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return { text: document.getElementById("lc-font-status").textContent, reverted: select.value === before };
  });
  check(font.skipped || (/not installed/i.test(font.text) && font.reverted), "selecting an unavailable system font explains the problem instead of silently substituting", JSON.stringify(font));

  // --- a custom font import is bounded and registers through the browser font API ---
  const imported = await page.evaluate(async () => {
    const before = [...document.getElementById("lc-font").options].length;
    const big = new File([new Uint8Array(20 * 1024 * 1024 + 1)], "Huge.ttf");
    const dt = new DataTransfer(); dt.items.add(big);
    const input = document.getElementById("lc-font-file");
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 300));
    return { after: [...document.getElementById("lc-font").options].length, before, loaded: [...document.fonts].some((f) => /Huge/.test(f.family)) };
  });
  check(imported.after === imported.before && !imported.loaded, "an oversized font file is refused and never reaches the font set", JSON.stringify(imported));

  // --- vision: the background rides along as multimodal content ---
  const vision = await page.evaluate(async () => {
    const sent = [];
    window.fetchModelPayload = async (request) => {
      sent.push(request);
      return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ recipe: "clear", tintStrength: "none", light: "top", modifiers: [], busyness: "busy", backdrop: "bright" }) } }] }) };
    };
    document.getElementById("lc-ask-vision").checked = true;
    document.querySelector('#lc-preset-row [data-preset-key="clear"]').click();
    const shadow = () => +document.getElementById("lc-shadow-factor").value;
    const before = { thickness: +document.getElementById("lc-thickness").value, blur: +document.getElementById("lc-blur-radius").value, expand: +document.getElementById("lc-shadow-expand").value };
    document.getElementById("lc-ask-input").value = "a calm morning";
    document.getElementById("lc-ask-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 400));
    const content = sent[0]?.messages.find((m) => m.role === "user").content;
    return { isArray: Array.isArray(content), image: Array.isArray(content) && content.some((p) => p.type === "image_url"), text: JSON.stringify(content).slice(0, 4000), after: { thickness: +document.getElementById("lc-thickness").value, blur: +document.getElementById("lc-blur-radius").value, expand: +document.getElementById("lc-shadow-expand").value }, before, status: document.getElementById("lc-ai-status").textContent };
  });
  check(vision.image, "with vision on, the background image is attached as multimodal content", JSON.stringify(vision).slice(0, 200));
  check(/clean\|moderate\|busy/.test(vision.text) && /light\|mid\|dark/.test(vision.text), "the vision prompt asks only for closed enums (busyness, backdrop tone), not raw numbers");
  check(/the direction the brightest light comes from/.test(vision.text), "vision-tuned presets align glare to the background light");
  check(vision.after.thickness < vision.before.thickness && vision.after.blur > vision.before.blur, "a busy backdrop makes the code choose thinner, more frosted glass", JSON.stringify(vision));
  check(vision.after.expand > vision.before.expand, "a bright backdrop spreads the shadow softer (code maps the enum, not the model)", JSON.stringify(vision));

  // --- direct manipulation: layout-dependent ---
  const nudge = await page.evaluate(() => {
    const canvas = document.getElementById("lc-canvas");
    const box = document.getElementById("lc-selection-box");
    const left = () => box.getBoundingClientRect().left;
    canvas.focus();
    const key = (k, extra = {}) => canvas.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...extra }));
    const rect = canvas.getBoundingClientRect();
    const px = rect.width / 1280;
    const a = left();
    key("ArrowRight");
    const b = left();
    key("ArrowRight", { shiftKey: true });
    const c = left();
    return { one: (b - a) / px, ten: (c - b) / px };
  });
  check(Math.abs(nudge.one - 1) < 0.2 && Math.abs(nudge.ten - 10) < 0.5, "arrow keys move one design pixel, with Shift for ten", JSON.stringify(nudge));

  const aligned = await page.evaluate(() => {
    const canvas = document.getElementById("lc-canvas");
    const box = document.getElementById("lc-selection-box");
    const r = () => ({ box: box.getBoundingClientRect(), canvas: canvas.getBoundingClientRect() });
    document.getElementById("lc-align-left").click();
    const left = r(); 
    document.getElementById("lc-align-right").click();
    const right = r();
    document.getElementById("lc-align-center").click();
    const center = r();
    return { l: left.box.left - left.canvas.left, r: right.canvas.right - right.box.right, c: (center.box.left + center.box.right) / 2 - (center.canvas.left + center.canvas.right) / 2 };
  });
  check(Math.abs(aligned.l - aligned.r) < 3 && Math.abs(aligned.c) < 2, "align left/right/center put the selection against the artboard edges and centre", JSON.stringify(aligned));

  // dragging near the centre snaps to it, and the guide clears when the drag ends
  const drag = await page.evaluate(async () => {
    const canvas = document.getElementById("lc-canvas");
    const rect = canvas.getBoundingClientRect();
    const box = document.getElementById("lc-selection-box").getBoundingClientRect();
    const sx = box.left + box.width / 2, sy = box.top + box.height / 2;
    const fire = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, bubbles: true, cancelable: true, button: 0, isPrimary: true }));
    fire("pointerdown", sx, sy);
    const target = rect.left + rect.width / 2 + 2;
    fire("pointermove", target, sy);
    const guides = document.getElementById("lc-alignment-guides").className;
    fire("pointerup", target, sy);
    const after = document.getElementById("lc-selection-box").getBoundingClientRect();
    return { guides, afterGuides: document.getElementById("lc-alignment-guides").className, centreOff: (after.left + after.width / 2) - (rect.left + rect.width / 2) };
  });
  check(Math.abs(drag.centreOff) < 1.5 && !/has-x|has-y/.test(drag.afterGuides), "dragging snaps to the artboard centre within six screen pixels and drag completion clears the guides", JSON.stringify(drag));

  // a layer's eye toggles, as one history step
  const eye = await page.evaluate(() => {
    const row = () => document.querySelector(".lc-sidebar .edit-kernel-layer");
    const before = row().className + row().querySelector(".edit-kernel-layer-eye").getAttribute("aria-pressed");
    row().querySelector(".edit-kernel-layer-eye").click();
    const hidden = row().className + row().querySelector(".edit-kernel-layer-eye").getAttribute("aria-pressed");
    document.getElementById("lc-undo").click();
    const restored = row().className + row().querySelector(".edit-kernel-layer-eye").getAttribute("aria-pressed");
    return { before, hidden, restored };
  });
  check(eye.hidden !== eye.before && eye.restored === eye.before, "the eye hides a layer and is recorded as one history step", JSON.stringify(eye));

  // liquid surface: ripples off means calm output identical to the plain render
  const water = await page.evaluate(async () => {
    const grab = async () => {
      const url = await window.AISystem6LiquidCover.renderDataUrl(300);
      const image = new Image(); image.src = url; await image.decode();
      const c = document.createElement("canvas"); c.width = image.width; c.height = image.height;
      const g = c.getContext("2d"); g.drawImage(image, 0, 0);
      return g.getImageData(0, 0, c.width, c.height).data;
    };
    const mode = document.getElementById("lc-liquid-mode");
    mode.value = "off"; mode.dispatchEvent(new Event("change", { bubbles: true }));
    const off = await grab();
    const offAgain = await grab();
    let same = 0; for (let i = 0; i < off.length; i += 1) if (off[i] === offAgain[i]) same += 1;
    return { stable: same / off.length, options: [...mode.options].map((o) => o.value) };
  });
  check(water.stable > 0.999, "with the liquid surface off the render is deterministic (no wave field read)", JSON.stringify(water));

  check(errors.length === 0, "the window raised no page errors", errors.join(" | "));

  // ---------------------------------------------------------------------
  // The kernel's pixels, read back with gl.readPixels from the live canvas
  // ---------------------------------------------------------------------
  const px = await (await browser.newContext({ baseURL, viewport: { width: 1500, height: 950 } })).newPage();
  px.on("pageerror", (error) => errors.push(String(error?.message || error)));
  await bootApp(px);
  await dismissGuide(px);
  await px.evaluate(async () => { await window.AISystem6WindowManager.openWindow("liquidCover"); });
  await px.waitForFunction(() => document.querySelectorAll("#lc-preset-row [data-preset-key]").length > 0, undefined, { timeout: 20_000 });
  await installPixelHelpers(px);
  await px.evaluate(async () => { await window.__t.settle(); });
  for (const [ok, message, detail] of await runPixelSuite(px)) check(ok, message, detail);
  for (const [ok, message, detail] of await runDegradedSuite(browser, baseURL)) check(ok, message, detail);
  for (const [ok, message, detail] of await runVideoSuite(px, context)) check(ok, message, detail);
  for (const [ok, message, detail] of await runGlassMixSuite(context)) check(ok, message, detail);
  check(errors.length === 0, "the pixel, degraded-path and video suites raised no page errors", errors.join(" | "));
  // Aqua, PNG export, the SDF worker scheduler and preview pacing (their own desks)
  for (const suite of [runAquaSuite, runExportSuite, runSdfSchedulerSuite, runPacingSuite]) {
    for (const [ok, message, detail] of await suite(browser, baseURL)) check(ok, message, detail);
  }
} finally {
  await browser.close();
  stopProcess(server);
}
if (failures.length) {
  console.error(`liquid-cover-e2e failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log("liquid-cover-e2e passed.");

// ===========================================================================
// helpers: page-side pixel toolkit
// ===========================================================================
async function installPixelHelpers(page) {
  await page.evaluate(() => {
    const $ = (id) => document.getElementById(id);
    const frames = async (n = 3) => { for (let i = 0; i < n; i += 1) await new Promise((r) => requestAnimationFrame(r)); };
    const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
    const set = (id, v) => { const e = $(id); e.value = String(v); fire(e, "input"); fire(e, "change"); };
    const check = (id, on) => { const e = $(id); e.checked = on; fire(e, "change"); };
    const snap = async () => {
      await frames(3);
      const gl = $("lc-canvas").getContext("webgl2");
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const data = new Uint8Array(w * h * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return { w, h, data };
    };
    const mask = (s, pred) => { const m = new Uint8Array(s.w * s.h); for (let i = 0; i < m.length; i += 1) m[i] = pred(s.data[i * 4], s.data[i * 4 + 1], s.data[i * 4 + 2]) ? 1 : 0; return m; };
    // square min / max filters (erode / dilate by r), separable
    const morph = (m, w, h, r, isMax) => {
      const pass = (src, dst, horizontal) => {
        const len = horizontal ? w : h, lines = horizontal ? h : w;
        for (let l = 0; l < lines; l += 1) for (let i = 0; i < len; i += 1) {
          let v = isMax ? 0 : 1;
          for (let k = -r; k <= r; k += 1) { const j = i + k; const u = j < 0 || j >= len ? (isMax ? 0 : 0) : src[horizontal ? l * w + j : j * w + l]; if (isMax ? u : !u) { v = isMax ? 1 : 0; break; } }
          dst[horizontal ? l * w + i : i * w + l] = v;
        }
      };
      const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
      pass(m, tmp, true); pass(tmp, out, false);
      return out;
    };
    const erode = (m, s, r) => morph(m, s.w, s.h, r, false);
    const dilate = (m, s, r) => morph(m, s.w, s.h, r, true);
    const and = (a, b) => a.map((v, i) => (v && b[i] ? 1 : 0));
    const minus = (a, b) => a.map((v, i) => (v && !b[i] ? 1 : 0));
    const count = (m) => m.reduce((n, v) => n + v, 0);
    const meanDiff = (a, b, m) => { let sum = 0, n = 0; for (let i = 0; i < m.length; i += 1) if (m[i]) { for (let c = 0; c < 3; c += 1) sum += Math.abs(a.data[i * 4 + c] - b.data[i * 4 + c]); n += 3; } return n ? sum / n : 0; };
    const mean = (s, m, fn) => { let sum = 0, n = 0; for (let i = 0; i < m.length; i += 1) if (m[i]) { sum += fn(s.data[i * 4], s.data[i * 4 + 1], s.data[i * 4 + 2]); n += 1; } return n ? sum / n : 0; };
    const selectRow = (index) => { document.querySelectorAll(".lc-sidebar .edit-kernel-layer")[index].click(); };
    const settle = async () => {
      let prev = null;
      for (let i = 0; i < 30; i += 1) {
        await new Promise((r) => setTimeout(r, 400));
        const s = await snap();
        if (prev && meanDiff(prev, s, new Uint8Array(s.w * s.h).fill(1)) === 0 && i > 3) return true;
        prev = s;
      }
      return false;
    };
    window.__t = { $, frames, fire, set, check, snap, mask, erode, dilate, and, minus, count, meanDiff, mean, selectRow, settle };
  });
}

// A layer's solid silhouette: pure red pixels. Used as the mask for every
// "inside / rim / outside" comparison below.
const PIXEL_SETUP = `
  const T = window.__t;
  const red = (r, g, b) => r > 245 && g < 12 && b < 12;
`;

async function runPixelSuite(page) {
  const out = [];
  const add = (ok, message, detail = "") => out.push([!!ok, message, detail]);

  // --- solid titles bypass the glass optics: opaque colour; glass mode does not ---
  const solid = await page.evaluate(async () => {
    const T = window.__t;
    T.set("lc-shadow-factor", 0);
    T.set("lc-tint-alpha", 0);
    T.check("lc-layer-solid", true);
    T.set("lc-tint-color", "#ff0000");
    const s = await T.snap();
    const m = T.mask(s, (r, g, b) => r > 245 && g < 12 && b < 12);
    window.__solid = { s, m };
    T.check("lc-layer-solid", false);
    const g = await T.snap();
    const gm = T.mask(g, (r, g2, b) => r > 245 && g2 < 12 && b < 12);
    return { solidCount: T.count(m), glassCount: T.count(gm) };
  });
  add(solid.solidCount > 2000 && solid.glassCount < solid.solidCount / 50, "solid title layers bypass glass optics and render as readable opaque colour; glass mode does not", JSON.stringify(solid));

  // --- tint: per-layer colour, strength capped at 0.8 occlusion ---
  const tint = await page.evaluate(async () => {
    const T = window.__t;
    const { s: base, m } = window.__solid;
    const inner = T.erode(m, base, 8);
    window.__inner = inner;
    window.__ring = T.minus(T.dilate(m, base, 2), T.erode(m, base, 3));
    window.__outside = T.minus(T.dilate(m, base, 40), T.dilate(m, base, 10));
    T.set("lc-tint-color", "#ff0000");
    T.set("lc-tint-alpha", 0);
    const a = await T.snap();
    window.__clear = a;
    T.set("lc-tint-alpha", 60);
    const b = await T.snap();
    T.set("lc-tint-alpha", 100);
    const c = await T.snap();
    const redness = (r, g, bl) => r - (g + bl) / 2;
    const out = { clear: T.mean(a, inner, redness), mid: T.mean(b, inner, redness), full: T.mean(c, inner, redness), gClear: T.mean(a, inner, (r, g) => g), gFull: T.mean(c, inner, (r, g) => g), rFull: T.mean(c, inner, (r) => r), rClear: T.mean(a, inner, (r) => r), n: T.count(inner) };
    T.set("lc-tint-alpha", 0);
    return out;
  });
  add(tint.n > 300 && tint.mid > tint.clear + 15 && tint.full > tint.mid, "the glass tint colours the winning layer's body in proportion to its strength", JSON.stringify(tint));
  add(tint.rFull < 235 && tint.rFull > 0.8 * 255 + 0.2 * tint.rClear - 12, "tint occlusion keeps its 0.8 ceiling: a full-strength red tint is 80% red over 20% of the backdrop, never a solid chip", JSON.stringify(tint));

  // --- the drop shadow falls outside only; the glass refracts the clean backdrop ---
  const shadow = await page.evaluate(async () => {
    const T = window.__t;
    T.set("lc-shadow-factor", 0);
    const a = await T.snap();
    T.set("lc-shadow-factor", 100);
    const b = await T.snap();
    const darker = T.mean(a, window.__outside, (r, g, bl) => r + g + bl) - T.mean(b, window.__outside, (r, g, bl) => r + g + bl);
    const r = { inside: T.meanDiff(a, b, window.__inner), outsideDarker: darker };
    T.set("lc-shadow-factor", 0);
    return r;
  });
  add(shadow.inside < 0.6 && shadow.outsideDarker > 3, "the drop shadow is composited outside the glass only: the glass interior is untouched, the surround darkens", JSON.stringify(shadow));

  // --- the rim: light and bend live at the edge, the clear centre stays calm ---
  const rim = await page.evaluate(async () => {
    const T = window.__t;
    const a = await T.snap();
    T.set("lc-light-intensity", 0);
    const dark = await T.snap();
    T.set("lc-light-intensity", 100);
    const lit = await T.snap();
    T.set("lc-light-intensity", 60);
    T.set("lc-refraction", 0);
    const flat = await T.snap();
    T.set("lc-refraction", 100);
    const bent = await T.snap();
    T.set("lc-refraction", 50);
    T.set("lc-dispersion", 0);
    const d0 = await T.snap();
    T.set("lc-dispersion", 100);
    const d1 = await T.snap();
    T.set("lc-dispersion", 4);
    return {
      lightRim: T.meanDiff(dark, lit, window.__ring), lightCentre: T.meanDiff(dark, lit, window.__inner),
      bendRim: T.meanDiff(flat, bent, window.__ring), bendCentre: T.meanDiff(flat, bent, window.__inner),
      splitRing: T.meanDiff(d0, d1, window.__ring), splitCentre: T.meanDiff(d0, d1, window.__inner),
      baseline: T.meanDiff(a, a, window.__ring),
    };
  });
  add(rim.lightRim > 2 && rim.lightRim > rim.lightCentre * 2.5, "the rim highlight (the crisp hairline all round) responds to light intensity at the edge, not in the clear centre", JSON.stringify(rim));
  add(rim.bendRim > 1 && rim.bendCentre < rim.bendRim / 50, "refraction bends the backdrop at the rim, gathered at the edge by the dome surface", JSON.stringify(rim));
  add(rim.splitRing > 0.1 && rim.splitRing < 0.6 && rim.splitCentre < rim.splitRing / 5, "dispersion integrates wavelengths: a full spectral split changes the rim and leaves the clear centre alone", JSON.stringify(rim));

  // --- magnification and post blur reach the glass interior only ---
  const lens = await page.evaluate(async () => {
    const T = window.__t;
    const a = await T.snap();
    T.set("lc-magnify", 2.5);
    const b = await T.snap();
    T.set("lc-magnify", 1);
    T.set("lc-post-blur", 40);
    const c = await T.snap();
    T.set("lc-post-blur", 0);
    return { magInside: T.meanDiff(a, b, window.__inner), magFar: T.meanDiff(a, b, T.minus(window.__outside, window.__outside.map(() => 0))), blurInside: T.meanDiff(a, c, window.__inner) };
  });
  add(lens.magInside > 2 && lens.blurInside > 0.5, "magnification scales the backdrop inside the glass and post blur adds a second blur stage", JSON.stringify(lens));
  add(lens.magFar < 3, "magnification leaves the surround alone", JSON.stringify(lens));

  // --- hidden layers do not paint; locked and shown ones do ---
  const hidden = await page.evaluate(async () => {
    const T = window.__t;
    const shown = await T.snap();
    document.querySelector(".lc-sidebar .edit-kernel-layer .edit-kernel-layer-eye").click();
    const gone = await T.snap();
    document.getElementById("lc-undo").click();
    const back = await T.snap();
    const around = T.dilate(window.__solid.m, shown, 60).map((v) => (v ? 0 : 1));
    return { shownVsGone: T.meanDiff(shown, gone, window.__inner), restored: T.meanDiff(shown, back, window.__inner), elsewhere: T.meanDiff(shown, gone, around) };
  });
  add(hidden.shownVsGone > 2 && hidden.restored < 0.3 && hidden.elsewhere < 0.3, "hidden layers stay in the stack without painting, and showing them again restores the render exactly", JSON.stringify(hidden));

  // --- overlapping layers resolve back to front, each with its own tint ---
  const stack = await page.evaluate(async () => {
    const T = window.__t;
    // a heavy solid red layer, and a hairline solid blue copy of the same text drawn over it:
    // the blue strokes lie wholly inside the red ones, so only back-to-front order lets them show
    T.selectRow(0);
    T.check("lc-layer-solid", true);
    T.set("lc-tint-color", "#ff0000");
    document.getElementById("lc-align-middle").click();
    document.getElementById("lc-align-center").click();
    const heavy = await T.snap();
    const redMask = T.mask(heavy, (r, g, b) => r > 245 && g < 12 && b < 12);
    window.AISystem6LiquidCover.runMenuCommand("duplicate-layer");
    document.getElementById("lc-align-middle").click();
    document.getElementById("lc-align-center").click();
    T.set("lc-tint-color", "#0000ff");
    T.set("lc-font-weight", 100);
    await new Promise((r) => setTimeout(r, 700));
    const s = await T.snap();
    const blue = T.mask(s, (r, g, b) => r < 12 && g < 12 && b > 245);
    const overlap = T.and(T.erode(redMask, heavy, 2), blue);
    const purple = T.mask(s, (r, g, b) => r > 120 && b > 120 && g < 60);
    return { blue: T.count(blue), red: T.count(redMask), overlap: T.count(overlap), purple: T.count(T.and(purple, T.erode(redMask, heavy, 6))) };
  });
  add(stack.blue > 1500 && stack.red > 5000 && stack.overlap > stack.blue * 0.4 && stack.purple < stack.overlap / 20, "overlapping layers resolve from back to front instead of collapsing into an orderless union: the top layer wins the overlap cleanly", JSON.stringify(stack));

  const perLayer = await page.evaluate(async () => {
    const T = window.__t;
    // two separated glass layers, one tinted red and one blue: each keeps its own tint
    T.check("lc-layer-solid", false);
    T.set("lc-font-weight", 800);
    document.getElementById("lc-align-right").click();
    T.set("lc-tint-color", "#0000ff"); T.set("lc-tint-alpha", 100); T.set("lc-thickness", 60);
    T.selectRow(1);
    T.check("lc-layer-solid", false);
    T.set("lc-font-size", 170);
    document.getElementById("lc-align-left").click();
    T.set("lc-tint-color", "#ff0000"); T.set("lc-tint-alpha", 100); T.set("lc-thickness", 20);
    const s = await T.snap();
    const w = s.w, h = s.h;
    let leftRed = 0, rightBlue = 0, leftBlue = 0, rightRed = 0;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4, r = s.data[i], g = s.data[i + 1], b = s.data[i + 2];
      const isRed = r > 170 && b < 100 && g < 100, isBlue = b > 170 && r < 100 && g < 100;
      if (x < w * 0.3) { leftRed += isRed ? 1 : 0; leftBlue += isBlue ? 1 : 0; } else if (x > w * 0.7) { rightBlue += isBlue ? 1 : 0; rightRed += isRed ? 1 : 0; }
    }
    return { leftRed, rightBlue, leftBlue, rightRed };
  });
  add(perLayer.leftRed > 1500 && perLayer.rightBlue > 1500 && perLayer.leftBlue < perLayer.leftRed / 10 && perLayer.rightRed < perLayer.rightBlue / 10, "per-layer tint is selected from the winning layer: a red layer and a blue layer keep their own colours side by side", JSON.stringify(perLayer));


  // --- the liquid surface: calm adds nothing, drops move the water, whole-cover reaches the picture ---
  const water = await page.evaluate(async () => {
    const T = window.__t;
    const rows = document.querySelectorAll(".lc-sidebar .edit-kernel-layer .edit-kernel-layer-eye");
    const shown = await T.snap();
    rows[0].click(); rows[1].click();
    const away = await T.snap();
    document.getElementById("lc-undo").click(); document.getElementById("lc-undo").click();
    // the glass footprint: both layers drawn solid (opaque silhouettes), minus the bare backdrop
    T.selectRow(0); T.check("lc-layer-solid", true); T.selectRow(1); T.check("lc-layer-solid", true);
    const silhouettes = await T.snap();
    T.check("lc-layer-solid", false); T.selectRow(0); T.check("lc-layer-solid", false);
    const sil = T.mask({ w: shown.w, h: shown.h, data: silhouettes.data.map((v, i) => Math.min(255, Math.abs(v - away.data[i]) * 8)) }, (r, g, bl) => r + g + bl > 40);
    const glass = T.dilate(sil, shown, 40);
    const farAway = glass.map((v) => (v ? 0 : 1));
    const changed = (a, b, region) => { let n = 0; for (let i = 0; i < region.length; i += 1) if (region[i]) { const j = i * 4; if (Math.abs(a.data[j] - b.data[j]) + Math.abs(a.data[j + 1] - b.data[j + 1]) + Math.abs(a.data[j + 2] - b.data[j + 2]) > 18) n += 1; } return n; };
    const off = await T.snap();
    T.set("lc-liquid-strength", 100); T.set("lc-liquid-drop", 120);
    T.set("lc-liquid-mode", "glass");
    // switching the water on starts a first rain on its own; let it finish, then calm it
    await new Promise((r) => setTimeout(r, 1800));
    const started = await T.snap();
    document.getElementById("lc-liquid-calm").click();
    const calm = await T.snap();
    document.getElementById("lc-liquid-rain").click();
    await new Promise((r) => setTimeout(r, 1800));
    const rippled = await T.snap();
    const inGlass = changed(off, rippled, glass), farGlassMode = changed(off, rippled, farAway);
    document.getElementById("lc-liquid-calm").click();
    const settled = await T.snap();
    T.set("lc-liquid-mode", "cover");
    document.getElementById("lc-liquid-rain").click();
    await new Promise((r) => setTimeout(r, 1800));
    const wholeCover = await T.snap();
    const farCoverMode = changed(off, wholeCover, farAway);
    document.getElementById("lc-liquid-calm").click();
    T.set("lc-liquid-mode", "off");
    return { startsRaining: changed(off, started, glass), calmChanged: changed(off, calm, T.mask(off, () => true)), inGlass, farGlassMode, calmAgain: changed(off, settled, glass), farCoverMode, glassPx: T.count(glass) };
  });
  add(water.startsRaining > 50, "switching the water on starts a first rain you can see in the glass", JSON.stringify(water));
  add(water.calmChanged === 0, "a calm surface adds nothing to the glass refraction: ripples on but calmed render identically to off", JSON.stringify(water));
  add(water.inGlass > 50 && water.farGlassMode === 0, "drops disturb the water in the glass and nowhere else in 'In the glass' mode", JSON.stringify(water));
  add(water.calmAgain === 0, "Calm returns the surface to rest exactly", JSON.stringify(water));
  add(water.farCoverMode > 100, "'Whole cover' water also moves the picture under and around the glass", JSON.stringify(water));

  // --- a picture over the glass: premultiplied composite, placement, registration ---
  const subject = await page.evaluate(async () => {
    const T = window.__t;
    document.querySelectorAll(".lc-sidebar .edit-kernel-layer .edit-kernel-layer-eye").forEach((eye) => eye.click());
    const bg = await createImageBitmap(await (await fetch("/assets/liquid-cover/bg-1.jpg")).blob());
    const clear = async () => { const c = document.getElementById("lc-fg-clear"); if (c && !c.hidden) c.click(); await T.frames(4); };
    const upload = async (canvas) => {
      const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
      const dt = new DataTransfer(); dt.items.add(new File([blob], "subject.png", { type: "image/png" }));
      const input = document.getElementById("lc-fg-input"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
      for (let i = 0; i < 40; i += 1) { await new Promise((r) => setTimeout(r, 150)); if (document.getElementById("lc-fg-name").textContent.includes("subject")) break; }
      await new Promise((r) => setTimeout(r, 500));
    };
    const everything = (s) => new Uint8Array(s.w * s.h).fill(1);
    const none = await T.snap();
    // 1. half-transparent white at the backdrop's own aspect composites as 0.5*backdrop + 0.5*white
    const veil = document.createElement("canvas"); veil.width = bg.width; veil.height = bg.height;
    const vg = veil.getContext("2d"); vg.fillStyle = "rgba(255,255,255,0.5)"; vg.fillRect(0, 0, veil.width, veil.height);
    await upload(veil);
    const withVeil = await T.snap();
    let err = 0, n = 0;
    for (let i = 0; i < none.data.length; i += 4) for (let c = 0; c < 3; c += 1) { err += Math.abs(withVeil.data[i + c] - (0.5 * none.data[i + c] + 127.5)); n += 1; }
    await clear();
    // 2. a cut-out of the backdrop itself lands on its source pixels (registered), a square crop does not
    const same = document.createElement("canvas"); same.width = bg.width; same.height = bg.height; same.getContext("2d").drawImage(bg, 0, 0);
    await upload(same);
    const registered = await T.snap();
    await clear();
    const crop = document.createElement("canvas"); crop.width = crop.height = Math.min(bg.width, bg.height);
    crop.getContext("2d").drawImage(bg, 0, 0);
    await upload(crop);
    const placed = await T.snap();
    await clear();
    const back = await T.snap();
    return { veilError: err / n, registeredDiff: T.meanDiff(none, registered, everything(none)), croppedDiff: T.meanDiff(none, placed, everything(none)), cleared: T.meanDiff(none, back, everything(none)), ratio: bg.width / bg.height };
  });
  add(subject.veilError < 3, "the subject is uploaded premultiplied and composited as premultiplied over: a 50% white picture lands exactly halfway, no halo or dark fringe", JSON.stringify(subject));
  add(subject.registeredDiff < 1.5 && subject.croppedDiff > 8, "a same-aspect cut-out is mapped through the backdrop's own cover crop (it lands on its source pixels); a different aspect is placed as a picture instead", JSON.stringify(subject));
  add(subject.cleared < 0.3, "clearing the subject returns the render to the backdrop alone", JSON.stringify(subject));

  return out;
}

// ===========================================================================
// the degraded path: no float render targets / no linear float filtering
// ===========================================================================
async function glProbe(browser, baseURL, blocked) {
  const context = await browser.newContext({ baseURL, viewport: { width: 1500, height: 950 } });
  await context.addInitScript((block) => {
    const proto = WebGL2RenderingContext.prototype;
    const log = (window.__gl = { internal: [], filters: [] });
    const getExtension = proto.getExtension;
    proto.getExtension = function (name) {
      if (block && (name === "EXT_color_buffer_float" || name === "OES_texture_float_linear")) return null;
      return getExtension.call(this, name);
    };
    let last = 0;
    const texImage2D = proto.texImage2D;
    proto.texImage2D = function (target, level, internal, ...rest) { last = internal; log.internal.push(internal); return texImage2D.call(this, target, level, internal, ...rest); };
    const texParameteri = proto.texParameteri;
    proto.texParameteri = function (target, pname, value) { if (pname === 0x2801 && last === 0x822e) log.filters.push(value); return texParameteri.call(this, target, pname, value); };
  }, blocked);
  const page = await context.newPage();
  await bootApp(page);
  await dismissGuide(page);
  await page.evaluate(async () => { await window.AISystem6WindowManager.openWindow("liquidCover"); });
  await page.waitForFunction(() => document.querySelectorAll("#lc-preset-row [data-preset-key]").length > 0, undefined, { timeout: 20_000 });
  await page.waitForTimeout(2500);
  const result = await page.evaluate(async () => {
    // Straight after open: no mode-change event is sent, the window must already have synced its water controls.
    const url = await window.AISystem6LiquidCover.renderDataUrl(300);
    const image = new Image(); image.src = url; await image.decode();
    const c = document.createElement("canvas"); c.width = image.width; c.height = image.height;
    const g = c.getContext("2d"); g.drawImage(image, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height).data;
    let min = 255, max = 0;
    for (let i = 0; i < data.length; i += 4) { const l = (data[i] + data[i + 1] + data[i + 2]) / 3; min = Math.min(min, l); max = Math.max(max, l); }
    return {
      internal: [...new Set(window.__gl.internal)], filters: [...new Set(window.__gl.filters)],
      spread: max - min, status: document.getElementById("lc-ai-status").textContent,
      modeDisabled: document.getElementById("lc-liquid-mode").disabled, rainDisabled: document.getElementById("lc-liquid-rain").disabled,
      note: document.getElementById("lc-liquid-note")?.textContent || "",
    };
  });
  await context.close();
  return result;
}

async function runDegradedSuite(browser, baseURL) {
  const out = [];
  const add = (ok, message, detail = "") => out.push([!!ok, message, detail]);
  const full = await glProbe(browser, baseURL, false);
  const lean = await glProbe(browser, baseURL, true);
  const RGBA16F = 0x881a, RGBA8 = 0x1908, LINEAR = 0x2601, NEAREST = 0x2600;
  add(full.internal.includes(RGBA16F) && !full.modeDisabled && full.filters.length > 0 && full.filters.every((f) => f === LINEAR), "with float render targets and linear float filtering the intermediate buffers are RGBA16F (no banding) and the SDF is sampled LINEAR (continuous normals)", JSON.stringify(full));
  add(!lean.internal.includes(RGBA16F) && lean.internal.includes(RGBA8), "without EXT_color_buffer_float the intermediate buffers fall back to 8-bit RGBA", JSON.stringify(lean));
  add(lean.filters.length > 0 && lean.filters.every((f) => f === NEAREST), "without OES_texture_float_linear the SDF falls back to NEAREST sampling", JSON.stringify(lean));
  add(lean.spread > 40 && !/WebGL unavailable/.test(lean.status), "the degraded renderer still paints the cover and says nothing is wrong", JSON.stringify(lean));
  add(lean.modeDisabled && lean.rainDisabled && /cannot render the water/.test(lean.note), "ripples need float render targets: without them the water controls are disabled and explain why", JSON.stringify(lean));
  add(!full.modeDisabled && !/cannot render the water/.test(full.note), "with float render targets the water controls are live", JSON.stringify(full));
  return out;
}

// ===========================================================================
// motion video: a clip made with ffmpeg at test time, imported, previewed, exported
// ===========================================================================
async function runVideoSuite(page) {
  const out = [];
  const add = (ok, message, detail = "") => out.push([!!ok, message, detail]);
  const dir = mkdtempSync(join(tmpdir(), "lc-video-"));
  try {
    const clip = join(dir, "clip.webm");
    const made = spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "color=c=0x00aa44:s=320x180:r=30:d=3,drawbox=x='t*80':y=60:w=40:h=40:color=white:t=fill", "-c:v", "libvpx", "-b:v", "300k", "-an", clip]);
    add(made.status === 0 && statSync(clip).size > 1000, "ffmpeg makes the 3 second test clip at test time (nothing is committed)", String(made.stderr || ""));
    if (made.status !== 0) return out;

    // restore a plain artboard: layers shown, water off
    await page.evaluate(async () => {
      const T = window.__t;
      T.set("lc-liquid-mode", "off");
      document.querySelectorAll(".lc-sidebar .edit-kernel-layer .edit-kernel-layer-eye").forEach((eye) => { if (eye.getAttribute("aria-pressed") === "false") eye.click(); });
    });
    await page.setInputFiles("#lc-motion-input", clip);
    const loaded = await page.waitForFunction(() => /Motion video loaded/.test(document.getElementById("lc-ai-status").textContent), undefined, { timeout: 30_000 }).then(() => true, () => false);
    add(loaded, "the clip decodes and its first frame is painted: the status reports the video loaded");
    if (!loaded) return out;
    const imported = await page.evaluate(async () => {
      const T = window.__t;
      const s = await T.snap();
      // the bottom-left corner is clear of every layer: it shows the video, not the still photo
      const corner = new Uint8Array(s.w * s.h);
      for (let y = 0; y < 120; y += 1) for (let x = 0; x < 120; x += 1) corner[y * s.w + x] = 1;
      return { r: T.mean(s, corner, (r) => r), g: T.mean(s, corner, (r, g) => g), b: T.mean(s, corner, (r, g, b) => b), name: document.getElementById("lc-motion-name").textContent, clearHidden: document.getElementById("lc-motion-clear").hidden, duration: document.getElementById("lc-motion-duration").value };
    });
    add(imported.g > imported.r + 60 && imported.g > imported.b + 25, "after import the stage shows a decoded frame of the clip (the video texture replaced the placeholder)", JSON.stringify(imported));
    add(/clip\.webm/.test(imported.name) && imported.clearHidden === false && Number(imported.duration) === 3, "the imported clip is named, can be cleared, and sets the animation duration from its own length", JSON.stringify(imported));
    const ready = await page.evaluate(() => ({ preview: !document.getElementById("lc-motion-preview").disabled, exportEnabled: !document.getElementById("lc-motion-export").disabled }));
    add(ready.preview && ready.exportEnabled, "Preview and Export Video are available once a clip is loaded", JSON.stringify(ready));

    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 90_000 }),
      page.evaluate(() => window.AISystem6LiquidCover.runMenuCommand("export-video")),
    ]);
    const file = await download.path();
    const bytes = readFileSync(file);
    const name = download.suggestedFilename();
    const ext = (name.match(/\.(webm|mp4)$/) || [])[1];
    const magicOk = ext === "webm" ? bytes.subarray(0, 4).toString("hex") === "1a45dfa3" : ext === "mp4" ? bytes.subarray(4, 8).toString() === "ftyp" : false;
    add(/^liquid-glass-intro-1280x720\.(webm|mp4)$/.test(name) && bytes.length > 5000 && magicOk, "Export Video leaves a non-empty file whose container matches its extension (MIME)", `${name} ${bytes.length} bytes`);
    const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", file]);
    const info = probe.status === 0 ? JSON.parse(probe.stdout.toString()) : {};
    const stream = info.streams?.[0] || {};
    add(stream.width === 1280 && stream.height === 720 && Number(info.format?.duration || 0) > 1, "the exported video is the artboard size and has real length", JSON.stringify(info));
    const frame = spawnSync("ffmpeg", ["-v", "error", "-ss", "1", "-i", file, "-frames:v", "1", "-vf", "crop=120:120:0:600", "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
    const rgb = frame.status === 0 ? [...frame.stdout.subarray(0, 3)] : [0, 0, 0];
    add(rgb[1] > rgb[0] + 20 && rgb[1] > rgb[2] + 5, "the recorded frames carry the imported clip through the glass render", JSON.stringify(rgb));
    const after = await page.evaluate(() => ({ busy: document.getElementById("lc-motion-export").getAttribute("aria-busy"), canvas: [document.getElementById("lc-canvas").width, document.getElementById("lc-canvas").height] }));
    add(after.canvas[0] === 2560 && after.canvas[1] === 1440 && after.busy !== "true", "after the export the artboard returns to its preview size and the button leaves its busy state", JSON.stringify(after));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return out;
}
