// Cover Glass distance fields off the main thread. The shared module is run in
// a bare vm, as the page loads it and as the worker loads it. The rebuild
// scheduler that feeds the worker, and the motion preview pacing, run against
// the real worker and a driven display clock in a real Chromium:
// tests/e2e/liquid-cover-runtime.mjs (runSdfSchedulerSuite, runPacingSuite).

import assert from "node:assert/strict";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import vm from "node:vm";
import { test } from "node:test";

const load = (path) => readSource(new URL(`../../apps/desktop/app/${path}`, import.meta.url), "utf8");
const sdfSource = load("features/liquid-cover-sdf.js");
const pageContext = vm.createContext({})
installTrBridge(pageContext);;
vm.runInContext(sdfSource, pageContext);
const SDF = pageContext.AISystem6LiquidCoverSDF;

// A mask with round and straight edges, well inside a 400x300 canvas.
function mask(width = 400, height = 300) {
  const alpha = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const disc = Math.hypot(x - 150, y - 140) - 38;
      const bar = x >= 200 && x < 290 && y >= 125 && y < 150;
      const a = bar ? 255 : Math.round(255 * Math.min(1, Math.max(0, 0.5 - disc)));
      alpha[y * width + x] = a;
    }
  }
  return alpha;
}

test("a field built by the worker path is bitwise the field the page builds", () => {
  const alpha = mask();
  const page = SDF.alphaToSignedDistance(alpha, 400, 300, true);
  SDF.smoothSDF(page, 400, 300);
  let mn = 0; for (const v of page) if (v < mn) mn = v;
  const worker = SDF.buildField(alpha, 400, 300, {});
  assert.equal(Buffer.compare(Buffer.from(worker.sdf.buffer), Buffer.from(page.buffer)), 0);
  assert.equal(worker.strokeHalfPx, -mn);
});

test("a cropped draft equals the full field inside its box and is far outside it", () => {
  const alpha = mask();
  const full = SDF.buildField(alpha, 400, 300, {});
  const margin = 24;
  const draft = SDF.buildField(alpha, 400, 300, { margin });
  const box = SDF.maskBox(alpha, 400, 300, margin);
  assert.ok(box.width < 400 && box.height < 300, "the crop is smaller than the canvas");
  const r = 1; // smoothing radius at this height; its band at the crop edge is excluded
  let compared = 0;
  for (let y = 0; y < 300; y++) {
    const srcY = 299 - y; // fields are flipped for GL
    for (let x = 0; x < 400; x++) {
      const i = y * 400 + x;
      const inBox = x >= box.x && x < box.x + box.width && srcY >= box.y && srcY < box.y + box.height;
      const deep = x >= box.x + r + 1 && x < box.x + box.width - r - 1 && srcY >= box.y + r + 1 && srcY < box.y + box.height - r - 1;
      if (deep) { assert.equal(draft.sdf[i], full.sdf[i], `pixel ${x},${srcY}`); compared++; }
      else if (!inBox) { assert.equal(draft.sdf[i], SDF.FAR); assert.ok(full.sdf[i] >= margin - 1, "the full field is far there too"); }
    }
  }
  assert.ok(compared > 20000, "most of the box is compared");
  assert.equal(draft.strokeHalfPx, full.strokeHalfPx, "the stroke half-width is measured inside the box");
});

test("a half-size draft reports distances in full-canvas pixels", () => {
  const alpha = mask();
  const one = SDF.buildField(alpha, 400, 300, {});
  const two = SDF.buildField(alpha, 400, 300, { unit: 2 });
  assert.equal(two.strokeHalfPx, one.strokeHalfPx * 2);
  assert.equal(two.sdf[12345], one.sdf[12345] * 2);
});

test("an empty mask is far everywhere and has no stroke", () => {
  const out = SDF.buildField(new Uint8Array(40 * 30), 40, 30, { margin: 5 });
  assert.ok(out.sdf.every((v) => v === SDF.FAR));
  assert.ok(out.strokeHalfPx === 0);
});

test("loaded as a worker, the same file answers one job per message and transfers the field back", () => {
  class WorkerGlobalScope {}
  const self = new WorkerGlobalScope();
  const posted = [];
  self.WorkerGlobalScope = WorkerGlobalScope;
  self.postMessage = (message, transfer) => posted.push({ message, transfer });
  const context = vm.createContext(self)
installTrBridge(context);;
  vm.runInContext(sdfSource, context);
  const alpha = mask();
  self.onmessage({ data: { id: 7, alpha: alpha.slice().buffer, width: 400, height: 300, unit: 2, margin: 10 } });
  assert.equal(posted.length, 1);
  const { message, transfer } = posted[0];
  assert.equal(message.id, 7);
  assert.equal(transfer[0], message.sdf.buffer, "the field is transferred, not copied");
  const expected = SDF.buildField(alpha, 400, 300, { unit: 2, margin: 10 });
  assert.equal(Buffer.compare(Buffer.from(message.sdf.buffer), Buffer.from(expected.sdf.buffer)), 0);
  assert.equal(message.strokeHalfPx, expected.strokeHalfPx);
});
