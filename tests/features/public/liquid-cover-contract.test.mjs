// Public-safe Cover Glass contract: lazy renderer behind a window command.
// The window is opened on the booted desk; the commands are the registered ones.

import { createFeatureTest, read } from "../../helpers/feature-test-harness.mjs";
import { bootLiquidCoverDesk } from "../../helpers/liquid-cover-desk.mjs";

const test = createFeatureTest("public-liquid-cover");
const manifest = read("tooling/runtime-manifest.mjs");

test.assertIncludes(manifest, '"app/features/liquid-cover.js"', "Cover Glass loads lazily");
test.assertIncludes(read("app/core/app-admissions.js"), '"open-liquid-cover"', "Cover Glass opens through the shared admission table");

const desk = await bootLiquidCoverDesk({ open: false });
const registry = () => desk.w.getApplicationCommandRegistry();
test.assert(!desk.w.AISystem6LiquidCoverLoaded, "the renderer is not loaded until the command runs (lazy)");
desk.vm.run('window.AISystem6WindowManager.openWindow("liquidCover")');
await desk.vm.waitFor(() => desk.doc.getElementById("lc-preset-row")?.children.length > 0);
test.assert(registry().has("open-liquid-cover"), "opening Cover Glass is a registered command once it loads");
test.assert(desk.w.AISystem6LiquidCoverLoaded === true && desk.doc.getElementById("lc-canvas")?.tagName === "CANVAS", "the command loads the module and opens a window with a render surface");
test.assert(["cover-export-png", "cover-export-video", "cover-save"].every((name) => registry().has(name)), "Cover Glass menu commands are registered with the application, including the exports");
test.assert(typeof desk.doc.getElementById("lc-export")?.tagName === "string", "Cover Glass exports its result from a visible Export control");

test.finish();
