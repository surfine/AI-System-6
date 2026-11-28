// Cover Glass runtime suites for tests/e2e/liquid-cover.spec.mjs, in a real
// Chromium with software WebGL2. These replaced three contracts that flattened
// window.ts with esbuild and ran lifted functions in a vm (Aqua, PNG export,
// the SDF worker scheduler, motion preview pacing). Each suite boots its own
// desk and watches the browser's own objects (Worker, canvas encoding, object
// URLs, WebGL calls, requestAnimationFrame) instead of replacing the window's
// functions; the window is driven through its controls and its public bridge.

import { bootApp, dismissGuide } from "./helpers.mjs";
import { PRESETS } from "../../packages/desk-islands/src/windows/liquid-cover/model.ts";

const AQUA_FONT = 'Georgia, "Songti SC", "Songti TC", STSong, "Times New Roman", serif';
const SDF_SETTLE_MS = 180;
const SDF_WORKER_TIMEOUT_MS = 4000;

async function openCoverPage(browser, baseURL, init = null, arg = null) {
  const context = await browser.newContext({ baseURL, viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  if (init) await context.addInitScript(init, arg);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));
  await bootApp(page);
  await dismissGuide(page);
  await page.evaluate(async () => { await window.AISystem6WindowManager.openWindow("liquidCover"); });
  await page.waitForFunction(() => document.querySelectorAll("#lc-preset-row [data-preset-key]").length > 0, undefined, { timeout: 20_000 });
  await page.waitForFunction(() => document.querySelector("#lc-preset-row .is-rendered"), undefined, { timeout: 30_000 }).catch(() => {});
  return { context, page, errors };
}

// ===========================================================================
// Aqua: what the recipe does to a cover, read back from the saved document
// ===========================================================================
export async function runAquaSuite(browser, baseURL) {
  const out = [];
  const add = (ok, message, detail = "") => out.push([!!ok, `Aqua: ${message}`, detail]);
  // The main renderer's u_refraction, as the kernel receives it (the cards
  // render on their own 432-wide canvas).
  const { context, page, errors } = await openCoverPage(browser, baseURL, () => {
    const gp = WebGL2RenderingContext.prototype;
    const names = new WeakMap();
    const getUniformLocation = gp.getUniformLocation;
    gp.getUniformLocation = function (program, name) {
      const location = getUniformLocation.call(this, program, name);
      if (location) names.set(location, name);
      return location;
    };
    const uniform1f = gp.uniform1f;
    gp.uniform1f = function (location, value, ...rest) {
      if (this.canvas.width !== 432 && location && names.get(location) === "u_refraction") window.__mainRefraction = value;
      return uniform1f.call(this, location, value, ...rest);
    };
  });
  await page.evaluate(() => {
    const layer = (over = {}) => ({ id: "lc-layer-1", name: "Main", text: "AI System 6", font: "Arial", fontWeight: 800, fontSize: 125, cx: 0.42, cy: 0.3, rotation: 12, letterSpacing: 3, renderMode: "glass", solidColor: "#abc123", tintColor: "#fff000", tintAlpha: 3, refThickness: 20, locked: false, ...over });
    window.__aq = {
      main: layer,
      sibling: (over = {}) => layer({ id: "lc-layer-2", name: "Caption", text: "Real caption", renderMode: "solid", font: "Songti SC", solidColor: "#123456", tintColor: "#654321", cx: 0.6, cy: 0.7, ...over }),
      // A saved cover, opened the way Finder opens one.
      async open(layers) {
        const doc = { v: 1, id: crypto.randomUUID(), title: "Aqua", variant: "16:9", variants: { "16:9": { w: 1280, h: 720, layout: {} } }, glassSlot: 0, background: { kind: "builtin", url: "" }, stack: [], layers, glass: { controls: {}, body: 30, preset: "cover" } };
        const file = { id: crypto.randomUUID(), projectId: activeProjectId, type: "text", artifactKind: "cover", name: "aqua.cover.md", body: "", cover: doc, durable: true };
        chatFiles.unshift(file);
        this.file = file;
        return window.AISystem6LiquidCover.openSavedCover(file);
      },
      // The cover as Save writes it.
      async state() {
        await window.AISystem6LiquidCover.runMenuCommand("save");
        const d = structuredClone(this.file.cover);
        return { layers: d.layers, glass: d.glass, background: d.background };
      },
      undoEnabled: () => !document.getElementById("lc-undo").disabled,
      setFont(predicate) {
        const select = document.getElementById("lc-font");
        const index = [...select.options].findIndex(predicate);
        if (index < 0) return "";
        select.selectedIndex = index;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        return select.options[index].value;
      },
    };
  });
  const open = (layers) => page.evaluate((list) => window.__aq.open(list), layers);
  const state = () => page.evaluate(() => window.__aq.state());
  const undoEnabled = () => page.evaluate(() => window.__aq.undoEnabled());
  const press = (selector) => page.evaluate((sel) => document.querySelector(sel).click(), selector);
  const preset = (key) => press(`#lc-preset-row [data-preset-key="${key}"]`);
  const undo = () => press("#lc-undo");
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const layersOf = (main, sibling = {}) => page.evaluate(([m, s]) => [window.__aq.main(m), window.__aq.sibling(s)], [main, sibling]);

  for (const mode of ["glass", "solid"]) {
    const opened = await open(await layersOf({ renderMode: mode }));
    const before = await state();
    add(opened && !(await undoEnabled()), `${mode}: (setup) the saved cover opens with an empty history`);
    await preset("aqua");
    const after = await state();
    const L = after.layers[0];
    add(L.renderMode === "glass" && L.font === AQUA_FONT && L.fontWeight === 600, `${mode}: the active layer becomes glass in Aqua's serif at weight 600`, JSON.stringify(L));
    add(["text", "name", "cx", "cy", "fontSize", "rotation", "letterSpacing", "solidColor"].every((k) => L[k] === before.layers[0][k]), `${mode}: its words, name, position, size, rotation, spacing and solid colour are kept`, JSON.stringify(L));
    add(same(after.layers[1], before.layers[1]), `${mode}: the sibling layer is untouched`, JSON.stringify(after.layers[1]));
    add(same(after.background, before.background) && after.glass.preset === "aqua", `${mode}: the background is kept and Aqua is the cover's look`, JSON.stringify(after.glass.preset));
    add(L.tintColor === "#369dd1" && L.tintAlpha === 18 && L.refThickness === 85, `${mode}: the layer takes Aqua's tint and full body`, JSON.stringify(L));
    // The recipe says 37.5 (the design value): the real slider holds it, the
    // saved cover stores it and the kernel is handed 37.5 / 50.
    const live = await page.evaluate(() => { const r = window.__mainRefraction; window.__mainRefraction = undefined; return { slider: document.getElementById("lc-refraction").value, render: r }; });
    add(Number(after.glass.controls["lc-refraction"]) === 37.5 && live.slider === "37.5" && Number(after.glass.controls["lc-splay"]) === 80 && after.glass.body === 0, `${mode}: Aqua's optics (refraction exactly 37.5 on the real slider and in the saved cover), and no frosted glass body`, JSON.stringify({ glass: after.glass, live }));
    add(Math.abs(live.render - 0.75) < 1e-6, `${mode}: the kernel renders Aqua with refraction 37.5 / 50 = 0.75`, JSON.stringify(live));
    await undo();
    const undone = await state();
    add(same(undone, before) && !(await undoEnabled()), `${mode}: one undo step restores the whole cover`, JSON.stringify(undone).slice(0, 300));
  }

  // --- a locked active layer refuses Aqua, from the button and from the assistant ---
  {
    await open(await layersOf({ locked: true }));
    const before = await state();
    await preset("aqua");
    add(same(await state(), before) && !(await undoEnabled()), "a locked active layer: the button changes nothing and records nothing");
    const asked = await page.evaluate(async () => {
      window.fetchModelPayload = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ recipe: "aqua" }) } }] }) });
      document.getElementById("lc-ask-vision").checked = false;
      const status = document.getElementById("lc-ai-status");
      const was = status.textContent;
      document.getElementById("lc-ask-input").value = "pale blue and classic";
      document.getElementById("lc-ask-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      for (let n = 0; n < 50 && status.textContent === was; n++) await new Promise((r) => setTimeout(r, 50));
      return status.textContent;
    });
    const viaAssistant = await state();
    const L = viaAssistant.layers[0], B = before.layers[0];
    add(viaAssistant.glass.preset !== "aqua" && Number(viaAssistant.glass.controls["lc-refraction"]) === Number(before.glass.controls["lc-refraction"])
      && L.font === B.font && L.renderMode === B.renderMode && L.fontWeight === B.fontWeight,
    "a locked active layer: the assistant choosing Aqua does not apply it either", `${asked} ${JSON.stringify(viaAssistant.glass)}`);
  }

  // --- the font picker after Aqua ---
  {
    await open(await layersOf());
    await preset("aqua");
    const before = await state();
    const other = await page.evaluate((aqua) => window.__aq.setFont((o) => o.value && o.value !== aqua && o.dataset.fontAvailable !== "false"), AQUA_FONT);
    const switched = await state();
    const expected = structuredClone(before);
    expected.layers[0].font = other;
    add(!!other && same(switched, expected), "switching the font changes only the font: Aqua's material and the selected look stay", JSON.stringify(switched.layers[0]));
    await undo();
    add(same(await state(), before), "undo returns Aqua's font");
    const missing = await page.evaluate(() => window.__aq.setFont((o) => o.dataset.fontAvailable === "false"));
    add(!missing || same(await state(), before), "an uninstalled font is refused and nothing changes", missing);
    await press(".lc-sidebar .edit-kernel-layer.is-selected .edit-kernel-layer-lock");
    const lockedBefore = await state();
    await page.evaluate((aqua) => window.__aq.setFont((o) => o.value && o.value !== aqua && o.dataset.fontAvailable !== "false"), AQUA_FONT);
    add(lockedBefore.layers[0].locked === true && same(await state(), lockedBefore), "a locked layer keeps its font", JSON.stringify(lockedBefore.layers[0]));
  }

  // --- a shape takes the material, never the font ---
  {
    await open(await layersOf({ text: "", shapeKind: "circle" }));
    const before = await state();
    await preset("aqua");
    const after = await state();
    add(after.layers[0].font === before.layers[0].font && after.layers[0].fontWeight === before.layers[0].fontWeight && after.layers[0].tintColor === "#369dd1" && same(after.layers[1], before.layers[1]),
      "a selected shape takes Aqua's tint but keeps its font, and the sibling is untouched", JSON.stringify(after.layers[0]));
  }

  // --- the other recipes never force the serif or convert solid text ---
  for (const key of ["cover", "clear", "ios27", "ninefive", "aaron"]) {
    await open(await layersOf({ renderMode: "solid" }));
    const before = await state();
    await preset(key);
    const after = await state();
    add([0, 1].every((i) => after.layers[i].font === before.layers[i].font && after.layers[i].renderMode === "solid" && after.layers[i].solidColor === before.layers[i].solidColor),
      `${key}: solid titles stay solid, in their own font and colour`, JSON.stringify(after.layers.map((l) => [l.font, l.renderMode, l.solidColor])));
    add(after.layers[0].fontWeight === (key === "aaron" ? 500 : 800), `${key}: the title weight is the recipe's own intent`, String(after.layers[0].fontWeight));
  }
  // --- every recipe's design values survive the real sliders ---
  {
    const sliderOf = { refraction: "lc-refraction", dispersion: "lc-dispersion", lightAngle: "lc-light-angle", lightIntensity: "lc-light-intensity", splay: "lc-splay", blurRadius: "lc-blur-radius", brightness: "lc-brightness", saturation: "lc-saturation", magnify: "lc-magnify", postBlur: "lc-post-blur", shadowFactor: "lc-shadow-factor", shadowExpand: "lc-shadow-expand" };
    for (const recipe of PRESETS) {
      await open(await layersOf());
      await preset(recipe.key);
      const saved = (await state()).glass.controls;
      const live = await page.evaluate((ids) => Object.fromEntries(ids.map((id) => [id, document.getElementById(id).value])), Object.values(sliderOf));
      const want = { magnify: 1, postBlur: 0, ...recipe.p };
      const off = Object.entries(sliderOf).filter(([field, id]) => want[field] != null && !(Number(live[id]) === want[field] && Number(saved[id]) === want[field]))
        .map(([field, id]) => `${field} ${want[field]} -> slider ${live[id]}, saved ${saved[id]}`);
      add(off.length === 0, `${recipe.key}: every optic the recipe names is held exactly by its slider and the saved cover`, off.join("; "));
    }
  }
  add(errors.length === 0, "no page errors", errors.join(" | "));
  await context.close();

  // --- the preset cards: Aqua's own sample, its optics, one raster per sample ---
  const thumbs = await openCoverPage(browser, baseURL, () => {
    const log = (window.__thumbs = { raster: [], uniforms: [] });
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      if (this.canvas.width === 432 && this.canvas.height === 180) log.raster.push({ text: String(text), font: this.font });
      return fillText.call(this, text, ...rest);
    };
    const gp = WebGL2RenderingContext.prototype;
    const names = new WeakMap();
    const getUniformLocation = gp.getUniformLocation;
    gp.getUniformLocation = function (program, name) {
      const location = getUniformLocation.call(this, program, name);
      if (location) names.set(location, name);
      return location;
    };
    const watch = (method) => {
      const original = gp[method];
      gp[method] = function (location, value, ...rest) {
        const name = location && names.get(location);
        if (this.canvas.width === 432 && ["u_refraction", "u_splay", "u_tint"].includes(name)) log.uniforms.push({ name, value: method === "uniform1f" ? value : Array.from(value).slice(0, 4) });
        return original.call(this, location, value, ...rest);
      };
    };
    watch("uniform1f");
    watch("uniform4fv");
  });
  const cards = await thumbs.page.evaluate(() => {
    const log = window.__thumbs;
    const first = (name) => log.uniforms.find((u) => u.name === name)?.value;
    const previews = [...document.querySelectorAll("#lc-preset-row .lc-preset-preview")];
    return {
      raster: log.raster.map((r) => [r.text, r.font]),
      refraction: first("u_refraction"), splay: first("u_splay"), tint: first("u_tint"),
      firstCard: document.querySelector("#lc-preset-row [data-preset-key]")?.dataset.presetKey,
      png: previews.length > 0 && previews.every((p) => /url\("?data:image\/png/.test(p.style.backgroundImage)),
    };
  });
  const aquaX = cards.raster.find(([text, font]) => text === "X" && /\b600\b/.test(font) && /Georgia/.test(font));
  add(!!aquaX, "Aqua's card is drawn from a serif X at weight 600 in Aqua's own family", JSON.stringify(cards.raster));
  add(cards.firstCard === "aqua" && Math.abs(cards.refraction - 0.75) < 1e-6 && Math.abs(cards.splay - 0.8) < 1e-6 && Math.abs(cards.tint?.[3] - 0.18) < 1e-6,
    "the first card the kernel renders carries Aqua's optics (refraction 0.75, splay 0.8, tint alpha 0.18)", JSON.stringify(cards));
  const identities = cards.raster.map(([text, font]) => `${text}|${font}`);
  add(identities.length > 1 && new Set(identities).size === identities.length, "each sample (text, weight, family) is rasterised once for all eleven cards", JSON.stringify(identities));
  add(cards.png, "every card shows a PNG the kernel rendered");
  // A new backdrop renders every card again; the samples come from the cache.
  const again = await thumbs.page.evaluate(async () => {
    const log = window.__thumbs;
    const before = log.raster.length;
    const url = () => document.querySelector("#lc-preset-row .lc-preset-preview")?.style.backgroundImage;
    const was = url();
    const choice = [...document.querySelectorAll("#lc-bg-row [data-bg], #lc-bg-row button")].find((b) => !b.classList.contains("is-active") && !b.getAttribute("aria-pressed")?.includes("true"));
    choice?.click();
    for (let n = 0; n < 80 && url() === was; n++) await new Promise((r) => setTimeout(r, 50));
    return { rerendered: url() !== was, added: log.raster.length - before, clicked: Boolean(choice) };
  });
  add(again.rerendered && again.added === 0, "a second render of the cards rasterises no sample again", JSON.stringify(again));
  add(thumbs.errors.length === 0, "no page errors (cards)", thumbs.errors.join(" | "));
  await thumbs.context.close();
  return out;
}

// ===========================================================================
// PNG export: one at a time, the loop held, the artboard restored
// ===========================================================================
function exportSpies() {
  const ex = (window.__ex = { encodes: 0, hold: false, pending: [], nullNext: false, failSaveNext: false, draws: 0 });
  const toBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (callback, ...rest) {
    ex.encodes += 1;
    if (ex.nullNext) {
      ex.nullNext = false;
      setTimeout(() => callback(null));
      return;
    }
    toBlob.call(this, (blob) => (ex.hold ? ex.pending.push(() => callback(blob)) : callback(blob)), ...rest);
  };
  const createObjectURL = URL.createObjectURL;
  URL.createObjectURL = function (object) {
    if (ex.failSaveNext && object instanceof Blob && /png/.test(object.type)) {
      ex.failSaveNext = false;
      throw new Error("the save was refused");
    }
    return createObjectURL.call(URL, object);
  };
  // A water step is the ripple program's damping uniform being set on the
  // artboard: only the liquid loop does that (a plain render never does).
  const gp = WebGL2RenderingContext.prototype;
  const names = new WeakMap();
  const getUniformLocation = gp.getUniformLocation;
  gp.getUniformLocation = function (program, name) {
    const location = getUniformLocation.call(this, program, name);
    if (location) names.set(location, name);
    return location;
  };
  const uniform1f = gp.uniform1f;
  gp.uniform1f = function (location, ...rest) {
    if (this.canvas?.id === "lc-canvas" && location && names.get(location) === "u_damping") ex.draws += 1;
    return uniform1f.call(this, location, ...rest);
  };
}

export async function runExportSuite(browser, baseURL) {
  const out = [];
  const add = (ok, message, detail = "") => out.push([!!ok, `PNG export: ${message}`, detail]);
  const { context, page, errors } = await openCoverPage(browser, baseURL, exportSpies);
  const downloads = [];
  page.on("download", (download) => downloads.push(download));
  const drawsOver = (ms) => page.evaluate(async (wait) => { const a = window.__ex.draws; await new Promise((r) => setTimeout(r, wait)); return window.__ex.draws - a; }, ms);
  // A fresh drop: the water moves again unless the loop is still held.
  const dropThenDraws = async (ms = 1500) => { await page.evaluate(() => document.getElementById("lc-liquid-rain")?.click()); return drawsOver(ms); };
  // A live water surface draws on its own; the export has to hold it.
  await page.evaluate(() => {
    const mode = document.getElementById("lc-liquid-mode");
    mode.value = [...mode.options].map((o) => o.value).find((v) => v !== "off") || "off";
    mode.dispatchEvent(new Event("change", { bubbles: true }));
    document.getElementById("lc-liquid-rain")?.click();
    const res = document.getElementById("lc-export-res");
    res.value = "2";
    res.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const idle = await dropThenDraws();
  add(idle > 0, "(setup) the water surface draws by itself while idle", String(idle));
  const preview = await page.evaluate(() => [document.getElementById("lc-canvas").width, document.getElementById("lc-canvas").height]);

  const started = await page.evaluate(() => {
    window.__ex.hold = true;
    window.__first = window.AISystem6LiquidCover.runMenuCommand("export-png");
    const canvas = document.getElementById("lc-canvas");
    return { disabled: document.getElementById("lc-export").disabled, size: [canvas.width, canvas.height] };
  });
  add(started.disabled && JSON.stringify(started.size) === JSON.stringify(preview), "the button goes busy at once, before the artboard is resized for the export (the busy state paints first)", JSON.stringify(started));
  await page.evaluate(() => window.AISystem6LiquidCover.runMenuCommand("export-png"));
  await page.waitForFunction(() => window.__ex.encodes >= 1, undefined, { timeout: 20_000 });
  const held = await drawsOver(400);
  const during = await page.evaluate(() => ({ encodes: window.__ex.encodes, disabled: document.getElementById("lc-export").disabled }));
  add(during.encodes === 1 && downloads.length === 0, "a second request while one is encoding is refused: one encode, nothing saved yet", JSON.stringify(during));
  add(held === 0, "the water loop is held while the export occupies the renderer", String(held));
  await page.evaluate(async () => { window.__ex.hold = false; window.__ex.pending.splice(0).forEach((resume) => resume()); await window.__first; });
  await page.waitForTimeout(300);
  const saved = downloads[0];
  let dims = "";
  if (saved) {
    const { readFileSync } = await import("node:fs");
    const bytes = readFileSync(await saved.path());
    dims = `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
  }
  add(downloads.length === 1 && saved.suggestedFilename() === "liquid-glass-2560x1440.png" && dims === "2560x1440", "after encoding, one PNG is saved, named by and sized to the promised pixels", `${saved?.suggestedFilename()} ${dims}`);
  const after = await page.evaluate(() => ({ size: [document.getElementById("lc-canvas").width, document.getElementById("lc-canvas").height], disabled: document.getElementById("lc-export").disabled }));
  add(JSON.stringify(after.size) === JSON.stringify(preview) && !after.disabled, "the artboard returns to its preview size and the button to idle", JSON.stringify(after));
  add(await dropThenDraws() > 0, "the water loop is released once the export finishes");

  for (const failure of ["nullNext", "failSaveNext"]) {
    const before = downloads.length;
    const result = await page.evaluate(async (flag) => {
      window.__ex[flag] = true;
      const encodes = window.__ex.encodes;
      await window.AISystem6LiquidCover.runMenuCommand("export-png");
      const canvas = document.getElementById("lc-canvas");
      return { encoded: window.__ex.encodes - encodes, size: [canvas.width, canvas.height], disabled: document.getElementById("lc-export").disabled, status: document.getElementById("lc-ai-status").textContent };
    }, failure);
    await page.waitForTimeout(300);
    add(downloads.length === before && JSON.stringify(result.size) === JSON.stringify(preview) && !result.disabled && /Could not export PNG/.test(result.status),
      `${failure === "nullNext" ? "an encoder that returns nothing" : "a refused save"}: nothing is saved, the artboard is restored, the button is free and the failure is said`, JSON.stringify(result));
    add(await dropThenDraws() > 0, `${failure === "nullNext" ? "a failed encode" : "a failed save"} still releases the water loop`);
    const retry = await page.evaluate(async () => { const e = window.__ex.encodes; await window.AISystem6LiquidCover.runMenuCommand("export-png"); return window.__ex.encodes - e; });
    await page.waitForTimeout(500);
    add(retry === 1 && downloads.length === before + 1, "the next export goes through", JSON.stringify({ retry, downloads: downloads.length - before }));
  }
  add(errors.length === 0, "no page errors", errors.join(" | "));
  await context.close();
  return out;
}

// ===========================================================================
// Distance fields off the main thread: the scheduler against the real worker
// ===========================================================================
function sdfSpies(options) {
  const S = (window.__sdf = { workers: [], events: [], holdReplies: false, dropReplies: false });
  const Real = window.Worker;
  class WatchedWorker {
    constructor(url, init) {
      if (options?.noWorker) throw new Error("workers are unavailable here");
      this.url = String(url);
      this.posted = [];
      this.replies = [];
      this.terminated = false;
      this.onmessage = null;
      this.onerror = null;
      this.real = new Real(url, init);
      this.real.onmessage = (event) => {
        if (S.dropReplies) return;
        const reply = { data: event.data };
        if (S.holdReplies) this.replies.push(reply);
        else this.deliver(reply);
      };
      this.real.onerror = (event) => this.onerror?.(event);
      S.workers.push(this);
    }
    deliver(reply) {
      S.events.push({ kind: "reply", id: reply.data.id });
      this.onmessage?.(reply);
    }
    release() {
      const reply = this.replies.shift();
      if (reply) this.deliver(reply);
      return Boolean(reply);
    }
    postMessage(message, transfer) {
      this.posted.push({ id: message.id, width: message.width, height: message.height, unit: message.unit, margin: message.margin, transferred: Array.isArray(transfer) && transfer[0] === message.alpha });
      S.events.push({ kind: "post", id: message.id, width: message.width });
      this.real.postMessage(message, transfer);
    }
    terminate() {
      this.terminated = true;
      this.real.terminate();
    }
  }
  window.Worker = WatchedWorker;
  const gp = WebGL2RenderingContext.prototype;
  const texImage2D = gp.texImage2D;
  gp.texImage2D = function (target, level, internal, width, height, ...rest) {
    if (internal === 0x822e && this.canvas?.id === "lc-canvas" && typeof width === "number") S.events.push({ kind: "upload", w: width, h: height });
    return texImage2D.call(this, target, level, internal, width, height, ...rest);
  };
  const ex = (window.__ex = { hold: false, pending: [] });
  const toBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (callback, ...rest) {
    toBlob.call(this, (blob) => (ex.hold ? ex.pending.push(() => callback(blob)) : callback(blob)), ...rest);
  };
}

// In-page helpers: type into the selected layer (a draft field now, the exact
// one when typing settles) or commit a range (an exact field at once).
async function sdfPage(browser, baseURL, options = {}) {
  const opened = await openCoverPage(browser, baseURL, sdfSpies, options);
  await opened.page.evaluate(async () => {
    const S = window.__sdf;
    S.type = (suffix) => {
      const field = document.getElementById("lc-text");
      field.value += suffix;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    };
    S.commitRange = () => {
      const size = document.getElementById("lc-font-size");
      size.value = String(Number(size.value) + 1);
      size.dispatchEvent(new Event("change", { bubbles: true }));
    };
    S.size = () => { const c = document.getElementById("lc-canvas"); return [c.width, c.height]; };
    S.mark = () => S.events.length;
    S.since = (mark) => S.events.slice(mark);
    // let the open's own fields land first
    await new Promise((r) => setTimeout(r, 600));
  });
  return opened;
}

export async function runSdfSchedulerSuite(browser, baseURL) {
  const out = [];
  const add = (ok, message, detail = "") => out.push([!!ok, `SDF worker: ${message}`, detail]);
  const wait = (page, ms) => page.waitForTimeout(ms);

  // --- drafts while typing, then the exact field ---
  {
    const { context, page, errors } = await sdfPage(browser, baseURL);
    const run = await page.evaluate(async (settle) => {
      const S = window.__sdf;
      const m = S.mark();
      S.type("a"); S.type("b"); S.type("c");
      await new Promise((r) => setTimeout(r, settle * 4 + 1500));
      const w = S.workers[0];
      const expand = Number(document.getElementById("lc-shadow-expand").value) || 0;
      const merge = Number(document.getElementById("lc-merge").value) || 0;
      const [cw, ch] = S.size();
      return { url: w?.url, posted: w?.posted || [], events: S.since(m), cw, ch, margin: Math.ceil((expand + merge) * 2 * (cw / 1280) * 0.5) + 4 };
    }, SDF_SETTLE_MS);
    const posts = run.events.filter((e) => e.kind === "post");
    const half = Math.round(run.cw * 0.5), halfH = Math.round(run.ch * 0.5);
    const order = run.events.filter((e) => e.kind !== "upload").map((e) => e.kind).join(",");
    add(/^app\/features\/liquid-cover-sdf\.js\?v=/.test(new URL(run.url, "http://x/").pathname.slice(1) + new URL(run.url, "http://x/").search), "the worker is the shared module at its build-stamped URL", run.url);
    add(posts.length === 3, "three keystrokes post two drafts (the middle one, still waiting, is dropped) and then one exact field", JSON.stringify(run.posted));
    add(order === "post,reply,post,reply,post,reply", "one job in flight per layer: every post waits for the previous reply", order);
    const [d1, d2, exact] = run.posted;
    add(d1 && d2 && d1.width === half && d1.unit === 2 && d2.width === half && d1.margin === run.margin && d1.transferred, "a draft is half size in full-canvas units, cropped to what the shadow reads, and its mask is transferred", JSON.stringify({ d1, margin: run.margin }));
    add(exact && exact.width === run.cw && exact.unit === 1 && exact.margin === -1, "once typing settles the field is full size and uncropped", JSON.stringify(exact));
    const uploads = run.events.filter((e) => e.kind === "upload").map((e) => `${e.w}x${e.h}`);
    add(uploads.length === 3 && uploads[0] === `${half}x${halfH}` && uploads.at(-1) === `${run.cw}x${run.ch}`, "each reply lands as the layer's field: drafts at half size, the last at full size", JSON.stringify(uploads));

    // --- a synchronous rebuild supersedes work in flight ---
    const superseded = await page.evaluate(async (settle) => {
      const S = window.__sdf;
      S.holdReplies = true;
      const m = S.mark();
      S.type("d");
      await new Promise((r) => setTimeout(r, 30));
      // choosing another font rebuilds the layer's field at once
      const select = document.getElementById("lc-font");
      select.selectedIndex = [...select.options].findIndex((o) => o.value && o.value !== select.value && o.dataset.fontAvailable !== "false");
      select.dispatchEvent(new Event("change", { bubbles: true }));
      const afterUndo = S.since(m);
      await new Promise((r) => setTimeout(r, settle * 3));
      for (let n = 0; n < 40 && !S.workers[0].replies.length; n++) await new Promise((r) => setTimeout(r, 50));
      const before = S.mark();
      S.workers[0].release();
      S.holdReplies = false;
      await new Promise((r) => setTimeout(r, 200));
      return { afterUndo, settled: S.since(m).filter((e) => e.kind === "post").length, landed: S.since(before).filter((e) => e.kind === "upload") };
    }, SDF_SETTLE_MS);
    add(superseded.afterUndo.some((e) => e.kind === "upload" && e.w === run.cw) && superseded.settled === 1, "a synchronous rebuild uploads the exact field at once and cancels the draft's settle job", JSON.stringify(superseded));
    add(superseded.landed.length === 0, "the superseded draft's reply never lands", JSON.stringify(superseded.landed));

    // --- a deleted layer: its waiting job is never sent, its in-flight result is dropped ---
    const deleted = await page.evaluate(async () => {
      const S = window.__sdf;
      await window.AISystem6LiquidCover.runMenuCommand("add-layer");
      await new Promise((r) => setTimeout(r, 300));
      S.holdReplies = true;
      const posted = S.workers[0].posted.length;
      S.type("x"); S.type("y");
      await window.AISystem6LiquidCover.runMenuCommand("delete-layer");
      for (let n = 0; n < 40 && !S.workers[0].replies.length; n++) await new Promise((r) => setTimeout(r, 50));
      const m = S.mark();
      S.workers[0].release();
      S.holdReplies = false;
      await new Promise((r) => setTimeout(r, 400));
      return { sent: S.workers[0].posted.length - posted, after: S.since(m) };
    });
    add(deleted.sent === 1 && !deleted.after.some((e) => e.kind === "post" || e.kind === "upload"), "a deleted layer's waiting job is never sent and its in-flight result is dropped", JSON.stringify(deleted));

    // --- a result for another canvas size is dropped ---
    const resized = await page.evaluate(async () => {
      const S = window.__sdf;
      S.holdReplies = true;
      S.commitRange();
      for (let n = 0; n < 40 && !S.workers[0].replies.length; n++) await new Promise((r) => setTimeout(r, 50));
      document.querySelector('.lc-aspect [data-k="3:2"]').click();
      await new Promise((r) => setTimeout(r, 100));
      const m = S.mark();
      S.workers[0].release();
      S.holdReplies = false;
      await new Promise((r) => setTimeout(r, 300));
      const landed = S.since(m);
      document.querySelector('.lc-aspect [data-k="16:9"]').click();
      return { landed };
    });
    add(!resized.landed.some((e) => e.kind === "upload"), "a field computed for another canvas size is dropped", JSON.stringify(resized.landed));

    // --- during a PNG export every rebuild is synchronous ---
    const exporting = await page.evaluate(async () => {
      const S = window.__sdf;
      window.__ex.hold = true;
      const done = window.AISystem6LiquidCover.runMenuCommand("export-png");
      for (let n = 0; n < 200 && !window.__ex.pending.length; n++) await new Promise((r) => setTimeout(r, 50));
      const posted = S.workers[0].posted.length;
      const m = S.mark();
      S.type("z");
      const events = S.since(m);
      window.__ex.hold = false;
      window.__ex.pending.splice(0).forEach((resume) => resume());
      await done;
      return { posts: S.workers[0].posted.length - posted, events };
    });
    add(exporting.posts === 0 && exporting.events.some((e) => e.kind === "upload"), "during a PNG export a keystroke rebuilds its field on the spot, never through the worker", JSON.stringify(exporting));
    add(errors.length === 0, "no page errors", errors.join(" | "));
    await context.close();
  }

  // --- a worker that stops answering is dropped; the layer is rebuilt in place ---
  {
    const { context, page } = await sdfPage(browser, baseURL);
    const silent = await page.evaluate(async (timeout) => {
      const S = window.__sdf;
      S.dropReplies = true;
      S.commitRange();
      const m = S.mark();
      await new Promise((r) => setTimeout(r, timeout + 700));
      const w = S.workers[0];
      const [cw, ch] = S.size();
      const m2 = S.mark();
      S.type("q");
      return { terminated: w.terminated, events: S.since(m), cw, ch, after: S.since(m2), workers: S.workers.length };
    }, SDF_WORKER_TIMEOUT_MS);
    add(silent.terminated && silent.events.some((e) => e.kind === "upload" && e.w === silent.cw && e.h === silent.ch), "a worker silent past its deadline is terminated and the layer rebuilt synchronously", JSON.stringify(silent.events));
    add(silent.workers === 1 && silent.after.some((e) => e.kind === "upload") && !silent.after.some((e) => e.kind === "post"), "after that, fields are built in place", JSON.stringify(silent.after));
    await context.close();
  }

  // --- a worker that fails rebuilds what was waiting and is not used again ---
  {
    const { context, page } = await sdfPage(browser, baseURL);
    const failed = await page.evaluate(async () => {
      const S = window.__sdf;
      S.holdReplies = true;
      S.type("e");
      const w = S.workers[0];
      const m = S.mark();
      w.onerror({ preventDefault() {} }); // the error event the browser fires on a broken worker
      const events = S.since(m);
      const m2 = S.mark();
      S.type("f");
      return { terminated: w.terminated, events, after: S.since(m2), workers: S.workers.length };
    });
    add(failed.terminated && failed.events.some((e) => e.kind === "upload"), "a failing worker is terminated and its waiting layer rebuilt synchronously", JSON.stringify(failed.events));
    add(failed.workers === 1 && failed.after.some((e) => e.kind === "upload") && !failed.after.some((e) => e.kind === "post"), "a failed worker is not used again", JSON.stringify(failed.after));
    await context.close();
  }

  // --- no Worker at all: rebuilds stay synchronous ---
  {
    const { context, page } = await sdfPage(browser, baseURL, { noWorker: true });
    const none = await page.evaluate(() => {
      const S = window.__sdf;
      const m = S.mark();
      S.type("g");
      return S.since(m);
    });
    add(none.some((e) => e.kind === "upload") && !none.some((e) => e.kind === "post"), "without a worker a keystroke rebuilds its field on the spot", JSON.stringify(none));
    await context.close();
  }
  return out;
}

// ===========================================================================
// Motion preview pacing, against a display clock the test drives
// ===========================================================================
export async function runPacingSuite(browser, baseURL) {
  const out = [];
  const add = (ok, message, detail = "") => out.push([!!ok, `motion preview: ${message}`, detail]);
  const { context, page, errors } = await openCoverPage(browser, baseURL, () => {
    const clock = (window.__clock = { driving: false, queue: [], draws: 0 });
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      if (!clock.driving) return raf(callback);
      clock.queue.push(callback);
      return clock.queue.length + 1e6;
    };
    const gp = WebGL2RenderingContext.prototype;
    const drawArrays = gp.drawArrays;
    gp.drawArrays = function (...args) {
      if (this.canvas?.id === "lc-canvas") clock.draws += 1;
      return drawArrays.apply(this, args);
    };
  });
  await page.evaluate(() => {
    const mode = document.getElementById("lc-liquid-mode");
    mode.value = "off";
    mode.dispatchEvent(new Event("change", { bubbles: true }));
    const preset = document.getElementById("lc-motion-preset");
    preset.value = [...preset.options].map((o) => o.value).find((v) => v !== "none") || preset.value;
    preset.dispatchEvent(new Event("change", { bubbles: true }));
    const duration = document.getElementById("lc-motion-duration");
    duration.value = duration.max || "10";
    duration.dispatchEvent(new Event("input", { bubbles: true }));
    duration.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForTimeout(500);
  // frames(hz, seconds, jitter, stallFrom): renders, and renders in the three frames after a 300 ms stall
  const frames = (hz, seconds, jitter, stallFrom = 0) => page.evaluate(async ([hz, seconds, jitter, stallFrom]) => {
    const clock = window.__clock;
    clock.driving = true;
    clock.queue = [];
    await window.AISystem6LiquidCover.runMenuCommand("preview-motion");
    const period = 1000 / hz, base = 1e6;
    let renders = 0, burst = 0, idle = 0;
    for (let k = 1; k * period <= seconds * 1000; k++) {
      const t = k * period + (k % 2 ? jitter : -jitter);
      if (stallFrom && t > stallFrom && t < stallFrom + 300) continue;
      const due = clock.queue.splice(0);
      const before = clock.draws;
      due.forEach((callback) => callback(base + t));
      if (clock.draws > before) {
        renders += 1;
        if (stallFrom && t >= stallFrom + 300 && t < stallFrom + 300 + period * 3) burst += 1;
      } else if (!due.length) idle += 1;
    }
    document.getElementById("lc-motion-preview")?.click();
    clock.driving = false;
    clock.queue.splice(0).forEach((callback) => requestAnimationFrame(callback));
    return { renders, burst, idle };
  }, [hz, seconds, jitter, stallFrom]);
  for (const hz of [60, 75, 120, 144]) {
    const r = await frames(hz, 3, 0.3);
    add(r.renders >= 88 && r.renders <= 91 && r.idle === 0, `${hz} Hz with timestamp jitter: 30 fps (${r.renders} renders in 3 s)`, JSON.stringify(r));
    if (hz === 60) add(r.renders > 72, "at 60 Hz the old rule gave about 68 renders here", String(r.renders));
  }
  const stall = await frames(60, 3, 0.3, 1000);
  add(stall.burst === 1, "after a stall the preview resumes at its pace: one render in the three frames after it, not a burst", JSON.stringify(stall));
  add(errors.length === 0, "no page errors", errors.join(" | "));
  await context.close();
  return out;
}
