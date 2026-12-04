// One table declares what a window needs to be admitted, and this contract keeps
// it that way.
//
// The demonstration-disk window shipped with a File row and a window of its own
// while being invisible to the window registry — and admitting a window used to
// mean editing several files that each knew a different part of the same fact:
// the loader in config.js, the opener command in actions.js, the record in
// window-registry.js, an availability entry, an Applications row and its
// app_desc_* key, a MultiFinder name, and a repaint hook. Four of those only
// announced a missing entry as a test failure.
//
// The openers now come from app/core/app-admissions.js. This contract holds that
// door: every lazy window is admitted, every command has exactly one loader,
// every alias points at a loader a window also uses, and no hand-written
// registerLazyCommand line has come back.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { admissionRows, admittedWindowRecords, createFeatureTest, read, root, windowRegistryRecords } from "../helpers/feature-test-harness.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";

const test = createFeatureTest("app-admissions");
const source = read("app/core/app-admissions.js");
const actions = read("app/core/actions.js");
const records = windowRegistryRecords();
const lazyWindows = Object.entries(records).filter(([, record]) => record.lazy).map(([name]) => name);

test.assert(lazyWindows.length > 20, `the registry has lazy windows to admit (${lazyWindows.length})`);

// 1. Every lazy window is either admitted by the table or explicitly listed as
//    one the table does not own yet. A window that quietly joins neither is the
//    bug this contract exists for.
const NOT_YET_ADMITTED = new Set([
  // Desk accessories and route windows whose loaders are shared with a window
  // the table already admits, or whose opener is a desk-accessory command:
  // these are the next migration step, named here so the list cannot grow by
  // accident. See internal/agents/DEBT-AUDIT.zh-CN.md.
  "chooser", "dictation", "dictionary", "findChange", "finishingReceipt",
  "outline", "oneMoreTuneFilm", "projectPeek", "questionSheet", "rebuildFlow",
  "sectionDrafts", "sideAskPad", "systemHelp",
]);
const admitted = new Map();
// An extracted row (plan section 6) names its group instead of a loader; the
// generic extracted-app host (ensureAppHost) loads it.
for (const match of source.matchAll(/^ {4}([A-Za-z0-9]+): \{ app: "([A-Za-z]+)", (?:load: (?:window\.AISystem6LazyLoader\.)?(ensure\w+)|extracted: "[a-z0-9-]+")([^}]*)\},$/gm)) {
  admitted.set(match[1], { app: match[2], load: match[3] || "ensureAppHost", rest: match[4] });
}
test.assert(admitted.size > 20, `the table admits most lazy windows (${admitted.size} of ${lazyWindows.length})`);
const unadmitted = lazyWindows.filter((name) => !admitted.has(name) && !NOT_YET_ADMITTED.has(name));
test.assert(
  unadmitted.length === 0,
  unadmitted.length === 0
    ? `every lazy window is admitted by the table or named as a later step (${admitted.size} admitted, ${NOT_YET_ADMITTED.size} named)`
    : `these lazy windows are in neither the admission table nor its later-step list: ${unadmitted.join(", ")}. Add a row to app/core/app-admissions.js.`,
);

// 2. The table's loaders are real: each name is a createLazyModuleLoader in
//    config.js, so a typo cannot admit a window with nothing behind it.
const config = read("app/core/config.js");
for (const [windowName, row] of admitted) {
  test.assertIncludes(config, `const ${row.load} = createLazyModuleLoader(`, `${windowName} names a loader config.js actually builds`);
}

// 3. Two windows may name the same command (Find File and Find Path are one
//    searcher), so what must be unique is the REGISTERED set: registerOpeners()
//    de-duplicates by command id, and the runtime throws on a duplicate. And no
//    opener may be registered by hand again.
const commands = [...source.matchAll(/command: "([a-z0-9-]+)"/g)].map((match) => match[1]);
test.assert(
  source.includes("byCommand") && source.includes("if (!byCommand.has(command))"),
  "the table de-duplicates by command id before registering, so two windows may share one command",
);
// open-window-instance is the multi-instance identity layer's own verb (lazy
// window-instances.js): it opens no kind by itself — the empty whitelist
// refuses everything — so it is not an opener the table could own. Every other
// hand-registered "open-" lazy command stays forbidden.
test.assert(
  !/registerLazyCommand\?\.\("open-(?!window-instance")/.test(actions.replace("open-window-instance", "")),
  "actions.js registers no lazy opener by hand: the table is the only place (the identity layer's verb excepted)",
);
test.assertIncludes(actions, "registerOpeners", "the boot hands the table's openers to the runtime");

// 4. Aliases are not a second registry: each one points at a loader config.js
//    builds, and its id is declared once. (A loader named only by an alias is
//    normal for a window that is still on the later-step list above — the alias
//    is how its command works until that window moves into the table.)
const aliasBlock = source.slice(source.indexOf("const ALIASES"), source.indexOf("function openerEntries"));
const aliasEntries = [...aliasBlock.matchAll(/"([a-z0-9-]+)": (?:window\.AISystem6LazyLoader\.)?(ensure\w+)/g)].map((match) => ({ command: match[1], load: match[2] }));
test.assert(aliasEntries.length >= 5, `the alias list has the ids that share another window's loader (${aliasEntries.length})`);
const aliasIds = aliasEntries.map((entry) => entry.command);
test.assert(new Set(aliasIds).size === aliasIds.length, "every alias command id is declared once");
aliasEntries.forEach(({ command, load }) => {
  // Most loaders are createLazyModuleLoader bindings; a few are the older
  // ensureLazySystemModule wrapper (DocMap), and both are "built by config.js".
  const built = config.includes(`const ${load} = createLazyModuleLoader(`) || config.includes(`function ${load}(`);
  test.assert(built, `${command} points at a loader config.js builds`);
});

// 5. And the executed half: the runtime really has every one of them. The ids
//    are joined inside the VM — a value that crosses realms is still an array,
//    but building the set out here invites a host/realm mismatch instead.
const vmw = await createAppBoot();
const registered = new Set(vmw.run("AISystem6Runtime.listLazyCommands().join(',')").split(",").filter(Boolean));
const missing = commands.filter((command) => !registered.has(command));
test.assert(
  missing.length === 0,
  missing.length === 0
    ? `all ${commands.length} table commands are live lazy commands after boot`
    : `the table declares commands the runtime never registered: ${missing.join(", ")}`,
);
test.assert(
  new Set(commands).size <= registered.size,
  `the runtime holds at least one entry per declared command (${new Set(commands).size} declared, ${registered.size} live)`,
);

// 6. A window its own module builds is declared whole by its row: `api` (the
//    global the module installs) derives the window record, `phone` its phone
//    role, `tile` / `grow` its frame sets. So a new game is one row plus its
//    loader, glyph and strings. Each of those facts must then live in one place
//    only, and the product's derivation must say what the harness spells for
//    the contracts that read windowRegistryRecords().
const rows = admissionRows();
const whole = Object.keys(rows).filter((name) => rows[name].api || rows[name].extracted);
["bonsaiCity", "micropolis", "openttd", "doom", "clioPaint", "rootline", "joyride"].forEach((name) => {
  test.assert(whole.includes(name), `${name} is declared whole by its admission row`);
});
// Extracted games are declared whole by naming their group
// (apps/desktop/apps/<id>/), not a loader or a desk global.
[["micropolis", "micropolis"], ["openttd", "openttd"], ["doom", "doom"],
 ["bonsaiCity", "bonsai-city"], ["rootline", "bonsai-city"], ["joyride", "bonsai-city"]].forEach(([name, group]) => {
  test.assert(rows[name].extracted === group && !rows[name].api && !rows[name].load,
    `${name}'s row names its extracted group "${group}" and no desk loader or global`);
});
const registrySource = read("app/core/window-registry.js");
const handWritten = [...registrySource.matchAll(/^  ([A-Za-z0-9]+): \{$/gm)].map((match) => match[1]);
const twice = whole.filter((name) => handWritten.includes(name));
test.assert(twice.length === 0, twice.length === 0
  ? "no window is declared both by its row and by hand in window-registry.js"
  : `declared twice (row and window-registry.js): ${twice.join(", ")}`);
const windowManagerSource = read("app/core/window-manager.js");
const phoneBlock = windowManagerSource.slice(windowManagerSource.indexOf("const mobileFullScreenAppIds"), windowManagerSource.indexOf("const mobileImmersiveAppIds"));
const phoneTwice = whole.filter((name) => rows[name].phone && phoneBlock.includes(`"${rows[name].app}"`));
test.assert(phoneTwice.length === 0, `no phone role is declared both by a row and in window-manager.js (${phoneTwice.join(", ") || "none"})`);
const windowListsBlock = config.slice(config.indexOf("tileableWindowNames:"), config.indexOf("assistantSidecarWindowNames:"));
const frameTwice = whole.filter((name) => (rows[name].tile || rows[name].grow) && windowListsBlock.includes(`"${name}"`));
test.assert(frameTwice.length === 0, `no tile/grow flag is declared both by a row and in config.js (${frameTwice.join(", ") || "none"})`);

const spelled = admittedWindowRecords();
const derived = JSON.parse(vmw.run(`JSON.stringify(Object.fromEntries(Object.entries(AISystem6Admissions.windowRecords()).map(([name, record]) => [name, {
  app: record.app,
  builtByModule: record.builtByModule,
  width: record.width || 0,
  lazy: Object.keys(record.lazy).sort().join(" "),
  registered: window.AISystem6WindowRegistry.getWindowRecord(name) === null ? "" : window.AISystem6WindowRegistry.getWindowRecord(name).app,
}])))`));
test.assert(
  Object.keys(derived).sort().join(",") === Object.keys(spelled).sort().join(","),
  `the product derives the same whole-row windows the harness spells (${Object.keys(derived).length})`,
);
Object.entries(spelled).forEach(([name, record]) => {
  const live = derived[name] || {};
  const spelledHooks = [...record.lazy.matchAll(/(\w+): \(\) =>/g)].map((match) => match[1]).sort().join(" ");
  test.assert(
    live.app === record.app && live.builtByModule === true && live.width === (record.width || 0) && live.lazy === spelledHooks,
    `${name}: the derived record matches its spelling (${JSON.stringify(live)})`,
  );
  test.assert(live.registered === record.app, `${name}: window-registry answers for it at boot`);
});
// The hooks are the row's own: ensure runs the row's loader, attach calls the
// global the row names.
const hookProbe = vmw.run(`(() => {
  const saved = window.AISystem6ClioPaint;
  let hit = "";
  window.AISystem6ClioPaint = { attach: () => { hit = "clioPaint"; } };
  window.AISystem6WindowRegistry.getWindowRecord("clioPaint").lazy.attach();
  window.AISystem6ClioPaint = saved;
  return hit;
})()`);
test.assert(hookProbe === "clioPaint", "a derived attach calls the global its row names");
// An extracted row has no global to call: the generic host attaches the frame,
// so a derived attach reaches no desk global even if one is planted.
const extractedProbe = vmw.run(`(() => {
  const saved = window.AISystem6Doom;
  let hit = "";
  window.AISystem6Doom = { attach: () => { hit = "doom"; } };
  window.AISystem6WindowRegistry.getWindowRecord("doom").lazy.attach();
  window.AISystem6Doom = saved;
  return hit + "|" + typeof window.AISystem6WindowRegistry.getWindowRecord("doom").lazy.ensure;
})()`);
test.assert(extractedProbe === "|function", "an extracted row's derived attach calls no desk global; its ensure goes through the generic host");
// Rootline is extracted with the Bonsai City group; its phone/tile/grow flags
// still come from the admission row (the host does not invent them).
const roles = JSON.parse(vmw.run(`JSON.stringify({
  phone: mobileFullScreenAppIds.has("rootline"),
  immersive: [...mobileImmersiveAppIds].sort().join(","),
  tile: tileableWindowNames.has("rootline"),
  grow: resizableWindowNames.has("rootline"),
  microGrow: resizableWindowNames.has("micropolis"),
  doomGrow: resizableWindowNames.has("doom"),
})`));
test.assert(roles.phone && roles.tile && roles.grow, `Rootline takes its phone page and frame sets from its row (${JSON.stringify(roles)})`);
test.assert(roles.immersive === "bonsaiCity,doom,joyride,micropolis,mingwen,openttd,rootline", `the immersive set is the games, from their rows (${roles.immersive})`);
test.assert(roles.microGrow && !roles.doomGrow, "frame flags stay per window: Micropolis grows, DOOM does not");

// A user app is admitted after boot from GET /api/apps/installed, not from a
// hand-written row (plan step 6). The registry's frozen table must still answer
// for it, and the Applications folder must draw it from the same row.
const userAppsSource = read("app/features/user-apps.js");
test.assertIncludes(source, "function admitUserAppEntries", "the eager table has one hook for the rows the lazy module builds");
test.assertMatches(userAppsSource, /requestService\?\.\s*(?:<[^>]+>)?\s*\("apps\.installed"\)/, "the lazy user-apps module reads the desk's own installed list through the service boundary");
test.assertIncludes(read("app/core/service-providers.js"), '"/api/apps/installed"', "the installed list stays one same-origin read in the service layer");
test.assertIncludes(userAppsSource, "open-user-app:", "a user app has one generic opener");
test.assertIncludes(userAppsSource, "appLabelText", "a user app's label is its manifest string, not a desk key");
test.assertIncludes(read("app/core/window-registry.js"), "AISystem6UserWindowRecords", "the window registry reads the records the lazy module registers");
test.assertIncludes(read("app/core/config.js"), 'createLazyModuleLoader("AISystem6UserAppsLoaded"', "the user-apps module is loaded lazily");
const userAdmission = JSON.parse(vmw.run(`(() => {
  AISystem6Admissions.admitUserAppEntries([{
    id: "word-count",
    rows: {
      wordCount: {
        app: "wordCount", extracted: "word-count", command: "open-user-app:word-count",
        applicationGroup: "extras", appLabelText: { en: "Word Count", zh: "字数便条" },
        appDescTextKey: "get_more_unpublished", appVersion: "1.0.0",
        userApp: { id: "word-count", source: "unpublished", capabilities: ["state"], services: [] },
      },
    },
    records: { wordCount: { app: "wordCount", builtByModule: true, lazy: { ensure: () => {}, attach: () => {} } } },
  }]);
  const record = window.AISystem6WindowRegistry.getWindowRecord("wordCount");
  const item = AISystem6Admissions.applicationItems("extras").find((entry) => entry.name === "Word Count") || {};
  return JSON.stringify({
    hasRecord: !!record && record.app === "wordCount" && typeof record.lazy.ensure === "function",
    window: AISystem6Admissions.windowForUserApp("word-count"),
    action: item.action || "",
    description: item.description || "",
    name: item.name || "",
  });
})()`));
test.assert(userAdmission.hasRecord, "a user app admitted after boot has a window record the registry answers for");
test.assert(userAdmission.window === "wordCount" && userAdmission.action === "open-user-app:word-count",
  "the user app's opener is open-user-app:<id> and it names the manifest window");
test.assert(userAdmission.name === "Word Count" && userAdmission.description === "get_more_unpublished",
  "the Applications row uses the manifest label and marks an unpublished app");



// 7. The strings a row names must exist in both languages. appLabel and
//    appDesc are keys the table mints itself, and a missing one announced
//    itself only when a user opened the Applications folder - the same
//    late-failure shape this contract exists to kill. Both tables carry every
//    key with language-matched examples (the naming rules in CLAUDE.md).
const translationsEn = read("app/data/translations-en.js");
const translationsZh = read("app/data/translations-zh.js");
const keyPresent = (tableSource, key) => new RegExp(`\\b${key}\\s*:`).test(tableSource);
const stringRows = Object.entries(rows).filter(([, row]) => row.appLabel || row.appDesc);
test.assert(stringRows.length > 20, `most admitted windows name their own strings (${stringRows.length} of ${Object.keys(rows).length} rows)`);
stringRows.forEach(([name, row]) => {
  [row.appLabel, row.appDesc].filter(Boolean).forEach((key) => {
    test.assert(keyPresent(translationsEn, key), `${name}: the English table carries ${key}`);
    test.assert(keyPresent(translationsZh, key), `${name}: the Chinese table carries ${key}`);
  });
});

test.finish();
process.exit(0);
