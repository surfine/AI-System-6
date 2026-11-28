// Bonsai City, Rootline and Joyride as the desk hosts them: the pinned build
// (app.manifest.json and the built pages), the window registry, admissions,
// MultiFinder, the immersive shell and the storage port. The games' own
// behaviour (the city data windows, the rules, the saves) is tested in the
// app repository (surfine/bonsai-city, tests/contracts), not here: this file
// reads the manifest and the build output, never the app's sources.

import {
  admissionRows,
  admittedApplicationGroup,
  createFeatureTest,
  exists,
  read,
  readAppBuild,
  readAppEntry,
  windowApp,
} from "../helpers/feature-test-harness.mjs";
import { lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { lazyStyleBundles } from "../../tooling/style-manifest.mjs";

const test = createFeatureTest("bonsai-city-windows");
const APP = "apps/desktop/apps/bonsai-city";

// --- the pinned build ---------------------------------------------------------
const manifest = JSON.parse(read(`${APP}/app.manifest.json`));
const lock = JSON.parse(read("apps/desktop/apps.lock.json")).apps.find((entry) => entry.id === "bonsai-city");
const windowOf = (name) => manifest.windows.find((entry) => entry.window === name);
const cityWindow = windowOf("bonsaiCity");
const rootlineWindow = windowOf("rootline");
const joyrideWindow = windowOf("joyride");
test.assert(manifest.id === "bonsai-city" && lock?.protocol === manifest.protocol, "the tree is pinned in apps.lock.json under the group's id and protocol");
test.assert(!Object.hasOwn(lock || {}, "engineFiles"), "the bonsai-city lock entry declares no engineFiles");
test.assert(cityWindow?.app === "bonsaiCity" && cityWindow.entry === "city/index.html", "the manifest declares the city window and the page that draws it");
test.assert(rootlineWindow?.app === "rootline" && rootlineWindow.entry === "rootline/index.html", "the manifest declares the Rootline window and its page");
test.assert(joyrideWindow?.app === "joyride" && joyrideWindow.entry === "joyride/index.html", "the manifest declares the Joyride window and its page");
test.assert(Array.isArray(cityWindow.capabilities) && cityWindow.capabilities.includes("state") && cityWindow.capabilities.includes("files"), "the manifest declares the city window's state and files capabilities");
test.assert(Array.isArray(rootlineWindow.capabilities) && rootlineWindow.capabilities.includes("state") && rootlineWindow.capabilities.includes("windows"), "the manifest grants Rootline state and windows");

for (const page of ["city", "rootline", "joyride"]) {
  const html = read(`${APP}/${page}/index.html`);
  const links = [...html.matchAll(/<link rel="stylesheet"[^>]*>/g)].map((match) => match[0]);
  // The bridge swaps the href of the page's own kit link for the desk's kit, so
  // the kit stays the first stylesheet, ahead of the app's CSS (v1.0.1 order).
  test.assert(links[0] === '<link rel="stylesheet" href="../kit.css" data-ais6-kit>' && links.filter((link) => link.includes("data-ais6-kit")).length === 1, `the ${page} page keeps kit.css as its own first stylesheet`);
  test.assert(html.indexOf('<script src="../ais6-bridge.js"></script>') > 0, `the ${page} page loads the bridge client`);
  test.assert(readAppEntry("bonsai-city", page).length > 0, `the ${page} page names a module entry the pin carries`);
}
test.assert(exists(`${APP}/kit.css`), "the pin carries kit.css beside the pages");

// The save worker is a bundled ES module; the city page must start it as one,
// or Chromium refuses it and every .sc2/.cty/Micropolis path is lost.
const worker = read(`${APP}/shared/bonsai-save-worker.js`);
const cityEntry = readAppEntry("bonsai-city", "city");
test.assert(/^import\{/.test(worker), "the pinned save worker is an ES module");
test.assert(/new \w+\(\w+,\{type:`module`\}\)/.test(cityEntry) && cityEntry.includes("bonsai-save-worker.js?v="), "the city page starts the save worker as a module worker");

// --- no desk loader or lazy module carries the games -------------------------
test.assert(!lazyRuntimePaths.some((path) => /bonsai|rootline|joyride/.test(path)) && !lazyStyleBundles.some((bundle) => ["bonsai", "rootline", "joyride"].includes(bundle.id)), "no desk module or lazy stylesheet carries Bonsai City, Rootline or Joyride");
const config = read("app/core/config.js");
test.assertNotIncludes(config, "AISystem6BonsaiCityLoaded", "the desk has no Bonsai loader: the extracted-app host opens the frame");
test.assertNotIncludes(config, "AISystem6RootlineLoaded", "the desk has no Rootline loader either");
test.assert(!read("tooling/runtime-manifest.mjs").includes("bonsai-city.js") && !read("tooling/style-manifest.mjs").includes("94-bonsai"), "no desk runtime or style manifest still carries the old Bonsai modules");

// --- the window registry, admissions and the desktop --------------------------
const registry = read("tooling/interface-guidelines-contract.mjs");
test.assertIncludes(registry, "bonsaiCity: creativeLab()", "the window registry declares the creative-lab shell");
const hostSource = read("app/features/extracted-apps.js");
test.assert(/bonsaiCity/i.test([JSON.stringify(manifest), hostSource, registry, read("app.js")].join("\n")), "the Bonsai City window is declared on the extracted-app manifest and host");
const admissions = read("app/core/app-admissions.js");
test.assertIncludes(admissions, '"open-bonsai-city"', "the open action is registered in the admission table");
test.assert(admissionRows().bonsaiCity?.extracted === "bonsai-city", "the open action routes through the extracted-app host");
test.assert(admittedApplicationGroup("open-bonsai-city") === "games", "Applications lists Bonsai City in Games (from the admission table)");
const rootlineAdmission = admissions.match(/rootline:\s*\{[^}]*\}/)?.[0] || "";
test.assert(/command: "open-rootline"/.test(rootlineAdmission) && /applicationGroup: "games"/.test(rootlineAdmission) && /extracted: "bonsai-city"/.test(rootlineAdmission), "Rootline is admitted in Games as a window of the extracted bonsai-city group");
const joyrideAdmission = admissions.match(/joyride:\s*\{[^}]*\}/)?.[0] || "";
test.assert(/extracted: "bonsai-city"/.test(joyrideAdmission), "Joyride is a sibling window of the same extracted group");
const windowManager = read("app/core/window-manager.js");
const windowRegistrySource = read("app/core/window-registry.js");
test.assert(admissionRows().bonsaiCity?.extracted === "bonsai-city" && windowRegistrySource.includes("...window.AISystem6Admissions.windowRecords()"), "one declaration owns the window entry: the admission row, merged into the registry");
test.assertIncludes(windowManager, "mobileImmersiveAppIds", "the window participates in the immersive mobile shell");
test.assertIncludes(windowManager, "writerMode && !writerModeCompatible", "opening Bonsai leaves the writing-only desktop mode before immersive layout");
test.assertIncludes(admissions, 'multiFinder: "Bonsai City"', "MultiFinder labels the application from the admission table");
test.assert(windowApp("bonsaiCity") === "bonsaiCity", "the window maps to the application identity");
test.assertIncludes(read("app/core/wireup.js"), "function wireTitleBarChrome(", "one shared title-bar wiring exists");
test.assertIncludes(read("app/core/wireup.js"), 'win.querySelectorAll(".title-bar").forEach((bar) => wireTitleBarChrome(bar))', "wireWindowChrome hands module-built title bars to it");
// The pinned city stylesheet keeps the no-select window root (a pointer drag
// over the chrome never paints a text selection) and lets text edits opt back in.
const cityCss = readAppBuild("bonsai-city", "css");
const windowRootRule = cityCss.split(".bonsai-window {")[1]?.split("}")[0] || "";
test.assertIncludes(windowRootRule, "user-select: none", "the window root carries the no-select rule");
test.assertIncludes(cityCss, '.bonsai-window [contenteditable="true"]', "real text-edit surfaces opt back into selection");

// --- the storage port: stores the desk keeps, and the clean break -------------
test.assertIncludes(config, 'bonsaiCitiesStoreName: "bonsaiCities"', "the port's schema keeps the bonsaiCities store name");
test.assertIncludes(config, 'transitPlansStoreName: "transitPlans"', "the legacy plan store keeps its name");
const storagePort = read("app/core/storage-port.js");
test.assertIncludes(storagePort, 'bonsaiCities: { keyPath: "id" }', "the storage port's new schema carries bonsaiCities");
test.assertIncludes(storagePort, 'transitPlans: { keyPath: "id", indexes: { cityId: "cityId" } }', "the port's schema creates transitPlans with its cityId index");
test.assertNotIncludes(read("app/features/project-disk.js"), "createObjectStore", "project-disk no longer carries a schema upgrade");
test.assertNotIncludes(hostSource, 'mainStore: "bonsaiCities"', "the clean break does not copy the old main database into the group");
test.assertNotIncludes(hostSource, 'mainStore: "transitPlans"', "the clean break does not copy the old transitPlans store into the group");
test.assertNotIncludes(hostSource, "mainStore", "the clean break leaves no copy of the old main-database stores");
test.assertNotIncludes(hostSource, "LEGACY_STORES", "no legacy store table survives in the extracted-app host");

// --- the city-simulator docs and tooling the desk owns ------------------------
const foundation = JSON.parse(read("docs/city-simulator/foundation-contract.json"));
const { BUDGET } = await import("../../tooling/probe-bonsai-sim-cost.mjs");
const budget = foundation.ruleset5.simCostBudgetMs;
test.assert(BUDGET.meanTickMs === budget.meanTick && BUDGET.monthPeakMs === budget.monthPeak && BUDGET.maxTickMs === budget.maxTick, "the cost probe measures against the contract's budget");
for (const path of [
  "docs/city-simulator/README.md",
  "docs/city-simulator/ARCHITECTURE.md",
  "docs/city-simulator/SAVE-FORMAT.md",
  "docs/city-simulator/LEGAL-AND-PROVENANCE.md",
  "docs/city-simulator/OPENSC2K-RESEARCH.md",
  "docs/city-simulator/SC2-COMPAT.md",
  "docs/city-simulator/AGENTS.md",
  "internal/plans/CITY-SIMULATOR-IMPLEMENTATION-STATUS.md",
]) test.assert(exists(path), `${path} exists`);
test.assertIncludes(read("AGENTS.md"), "docs/city-simulator/AGENTS.md", "the root AGENTS file routes city-simulator work to the scoped file");
test.assertIncludes(read("docs/README.md"), "city-simulator/README.md", "the public docs index links the city simulator");

test.finish();
