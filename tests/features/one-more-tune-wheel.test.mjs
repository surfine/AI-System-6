// One More Tune — the Click Wheel: the desk's half.
//
// Since One More 1.1.0 the wheel's source is not in the desk: the pinned tree
// under apps/desktop/apps/one-more-thing/ is the app's built output, and the
// wheel's behaviour assertions (the state machine run for real — 15° rows, the
// reversal tax, the dead zone, the acceleration ladder, reduced motion — and
// its wiring into the room, the faces and the sheet) live in
// surfine/one-more-thing tests/contracts/one-more-tune-wheel.mjs.
//
// What stays here is the desk's side of the wheel: no desk module carries it,
// and the build the desk pins is the one that does.

import { createFeatureTest, read, exists } from "../helpers/feature-test-harness.mjs";
import { lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";

const APP = "apps/desktop/apps/one-more-thing/";

const test = createFeatureTest("one-more-tune-wheel");

test.assert(!lazyRuntimePaths.some((path) => /one-more/.test(path)),
  "the wheel is not a desk module any more: it travels with the app");
// 1.0.2 read: the deck's page loads one-more-tune-wheel.js before
// one-more-tune.js. The pinned page now loads one module graph; the wheel is
// registered (window.OneMoreTuneWheel) by a bundle that page preloads.
const page = read(`${APP}tune/index.html`);
const preloaded = [...page.matchAll(/<link rel="modulepreload" crossorigin href="\.\.\/(assets\/[\w-]+\.js)">/g)].map((match) => match[1]);
test.assert(preloaded.some((path) => exists(`${APP}${path}`) && read(`${APP}${path}`).includes("window.OneMoreTuneWheel={")),
  "the deck's page loads the wheel with the deck that reads it");

test.finish();
