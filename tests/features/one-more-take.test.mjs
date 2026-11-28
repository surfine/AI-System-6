// One More Take / 再来一条 — the props master's Apple-history quiz: the desk's half.
//
// Since One More 1.1.0 the game's source is not in the desk: the pinned tree
// under apps/desktop/apps/one-more-thing/ is the app's built output, and the
// game's behaviour assertions (its pure rules run for real: the date margin,
// what is a goof at home and in a shop window, the dressed set that prints no
// answer, the upright crop, the 360 + 5 day calendar, the share text, and its
// own string tables) live in surfine/one-more-thing tests/contracts/one-more-take.mjs,
// run there over the demo pack's decks.
//
// This desk copy keeps what the desk owns: how the desk admits, declares,
// launches and draws the extracted window, the two strings the desk itself
// draws, and the shape of the FULL decks in data/ — every check on them that
// is a fact of the data and needs none of the game's rules.

import vm from "node:vm";

import { admissionRows, createFeatureTest, exists, read, windowRegistryRecords } from "../helpers/feature-test-harness.mjs";
import { lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { lazyStyleBundles } from "../../tooling/style-manifest.mjs";
import { windowInterfaceRegistry } from "../../tooling/interface-guidelines-contract.mjs";

const test = createFeatureTest("one-more-take");

const deck = JSON.parse(read("data/one-more-take-deck.json"));

// ---- Lazy, admitted, declared -----------------------------------------------
// One More Take is an extracted app: its code is the pinned tree under
// apps/desktop/apps/one-more-thing/, drawn in a frame by the generic host. Nothing
// of it is in the desk's bundles, eager or lazy.
const oneMoreManifest = JSON.parse(read("apps/desktop/apps/one-more-thing/app.manifest.json"));
const oneMoreLock = JSON.parse(read("apps/desktop/apps.lock.json")).apps.find((entry) => entry.id === "one-more-thing");
test.assert(!lazyRuntimePaths.some((path) => path.includes("one-more-take")) && !lazyStyleBundles.some((bundle) => bundle.id === "one-more-take"), "no desk module or lazy stylesheet carries the game any more");
test.assertNotIncludes(read("app/core/config.js"), "AISystem6OneMoreTakeLoaded", "the desk has no loader for it: the extracted-app host opens the frame");
test.assert(oneMoreLock?.protocol === oneMoreManifest.protocol && oneMoreManifest.id === "one-more-thing", "the tree is pinned in apps.lock.json under the group's id");
// The page the manifest names loads the built entry, and that entry starts the
// runtime as this window (1.0.2 read: the page loads one-more-take.js).
const takeEntry = /<script type="module" crossorigin src="\.\.\/(assets\/take-[\w-]+\.js)"><\/script>/.exec(read("apps/desktop/apps/one-more-thing/take/index.html"))?.[1] || "";
test.assert(!!takeEntry && exists(`apps/desktop/apps/one-more-thing/${takeEntry}`) && read(`apps/desktop/apps/one-more-thing/${takeEntry}`).includes("appId:`oneMoreTake`,window:`oneMoreTake`"),
  "the page loads the game's own script");
const row = admissionRows().oneMoreTake;
test.assert(row?.command === "open-one-more-take" && row?.applicationGroup === "extras" && row?.extracted === "one-more-thing", "admitted next to One More Tune, with its opener, as a window of the extracted group");
test.assert(row?.phone === 1, "it is a full-screen app page on a phone");
test.assert(windowRegistryRecords().oneMoreTake?.builtByModule === true, "the window is built by the module, not shipped in index.html");
test.assert(windowInterfaceRegistry.oneMoreTake?.role === "creative-lab", "the interface guidelines register it as a creative lab, like its sibling");
test.assertIncludes(read("app/core/launch-intent.js"), '"one-more-take": { command: "open-one-more-take", window: "oneMoreTake" }', "?launch=one-more-take opens it");
test.assertIncludes(read("app/core/system-icons.js"), "oneMoreTake: `", "it has its own glyph");

// ---- Bilingual: the desk's own strings ------------------------------------------
// The game's own strings left the desk's eager tables with the app; the desk
// keeps only what it draws itself (the Applications label and description).
const tables = {};
for (const lang of ["en", "zh"]) {
  const box = { window: {} };
  vm.runInNewContext(read(`app/data/translations-${lang}.js`), box);
  tables[lang] = { ...box.window[lang === "en" ? "AISystem6TranslationsEn" : "AISystem6TranslationsZh"] };
}
for (const key of ["one_more_take_label", "app_desc_one_more_take"]) {
  test.assert(key in tables.en && key in tables.zh, `${key} exists in both languages`);
}

// ---- The full deck's shape ---------------------------------------------------
// Whether each take is fair and agrees with its ruling is the game's rules
// (takeIsFair, goofs, sceneMarkup, cropFor), checked in the app's contract.
// What the desk can hold its full deck to without them:
const looks = deck.looks;
for (const set of deck.sets) {
  test.assert(set.shots.length === 10, `set ${set.number} has ten takes`);
  const scenes = set.shots.filter((s) => s.kind === "scene");
  if (scenes.length) {
    const clean = scenes.filter((s) => s.verdict === "clean").length;
    test.assert(clean >= 2 && clean <= 4, `set ${set.number} has 2–4 clean takes among its scenes (has ${clean})`);
  }
  set.shots.forEach((shot, i) => {
    const where = `set ${set.number} take ${i + 1}`;
    if (shot.kind === "scene") {
      test.assert(shot.verdict !== "offsale" || shot.onSale === true, `${where}: off sale is only ruled in a shop window`);
    } else {
      const lefts = shot.left.map((l) => l.id), rights = shot.right.map((r) => r.id);
      test.assert(JSON.stringify(Object.keys(shot.answer).sort()) === JSON.stringify([...lefts].sort()), `${where}: every left item has an answer`);
      test.assert(new Set(Object.values(shot.answer)).size === lefts.length && Object.values(shot.answer).every((r) => rights.includes(r)), `${where}: answers are distinct right items`);
      shot.left.filter((l) => l.look).forEach((l) => test.assert(!!looks[l.look], `${where}: ${l.look} is a known look`));
    }
  });
}

// ---- End credits come from One More Tune and obey its gate --------------------
const tune = JSON.parse(read("data/one-more-tune-deck.json"));
for (const set of deck.sets.filter((s) => s.credits)) {
  const card = tune.cards.find((c) => c.id === set.credits);
  test.assert(!!card?.song && card?.questionSound?.provider === "preview", `set ${set.number}'s credits song ${set.credits} exists in One More Tune with a pinned store preview`);
}

test.finish();
