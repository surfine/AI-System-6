// Typecycle (字行车), desk side. The typing game is an extracted app
// (packages/typecycle, vendored into apps/desktop/apps/typecycle/); its rules,
// rides and strings are held by that package's own tests (`npm run check`
// there). What
// this contract holds is the desk's part, run rather than grepped: the row
// admits it as a game, the booted desk lists and opens it, its glyph paints,
// and the vendored manifest asks for only what the game uses.

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { admissionRows, createFeatureTest, read, root } from "../helpers/feature-test-harness.mjs";
import nodeVm from "node:vm";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { compileDeskStubbedIife } from "../helpers/esm-desk-host.mjs";

/** Runs a browser script with the globals it expects. */
const vmRun = (source, globals) => nodeVm.runInNewContext(source, globals);

const test = createFeatureTest("typecycle");
const row = admissionRows().typecycle;
const manifest = JSON.parse(read("apps/desktop/apps/typecycle/app.manifest.json"));
const lock = JSON.parse(read("apps/desktop/apps.lock.json"));

// --- the admission row ---
test.assert(Boolean(row), "the admission table has a typecycle row");
test.assert(row.extracted === "typecycle" && !row.api && !row.load, "it names its extracted group and no desk loader or global");
test.assert(row.applicationGroup === "games", "it is listed with the games");
test.assert(row.phone === 1, "on a phone it is a full-screen page in portrait (the on-screen keyboard needs the height), not an immersive landscape game");

// --- the booted desk ---
const vm = await createAppBoot();
const live = JSON.parse(vm.run(`JSON.stringify({
  commands: AISystem6Runtime.listLazyCommands(),
  games: AISystem6Admissions.applicationItems("games").map((item) => ({ name: item.name, action: item.action, icon: item.iconId })),
  record: (() => { const record = window.AISystem6WindowRegistry.getWindowRecord("typecycle"); return record ? { app: record.app, builtByModule: record.builtByModule, ensure: typeof record.lazy?.ensure } : null; })(),
  family: AISystem6SystemIcons.ids.includes("typecycle"),
  multiFinder: AISystem6Admissions.multiFinderLabels().typecycle || "",
  label: tr("typecycle_label"),
})`));
test.assert(live.commands.includes("open-typecycle"), "the opener is a live lazy command after boot");
const listed = live.games.find((item) => item.action === "open-typecycle");
// The harness's t() answers what the desk's would (its tables load lazily), so the
// names are compared with t(), and the tables themselves are read below.
test.assert(Boolean(listed) && listed.name === live.label && listed.icon === "typecycle", `the games list shows it by its translated name and icon (${JSON.stringify(listed)})`);
test.assert(live.record?.app === "typecycle" && live.record.builtByModule && live.record.ensure === "function", "its window record is derived from the row and loads through the generic host");
// The game has an icon id of its own (a bicycle carrying a floppy disk on its
// rear rack), drawn in every appearance (completion-era-icons).
test.assert(row.appIcon === "typecycle" && live.family, "its icon is its own id, part of the shared icon vocabulary");
test.assert(live.multiFinder === "Typecycle", "MultiFinder and the application menu name it");
for (const [language, name] of [["en", "Typecycle"], ["zh", "字行车"]]) {
  const table = read(`app/data/translations-${language}.js`);
  test.assert(table.includes(`typecycle_label: "${name}",`), `the ${language} table names it ${name}`);
  test.assert(/\bapp_desc_typecycle: "[^"]+",/.test(table), `the ${language} table describes it`);
}

// --- the vendored manifest and lock ---
const entry = manifest.windows.find((candidate) => candidate.window === "typecycle");
test.assert(Boolean(entry) && entry.app === row.app, "the manifest's window belongs to the row's app");
test.assert(
  JSON.stringify([...entry.capabilities].sort()) === JSON.stringify(["appearance", "files", "intents", "services", "snapshot", "state"]),
  `it asks for what it uses and no more: state, appearance, snapshot, files (the writer picks a document to ride), intents (the writer clips a rhythm tape) and services (the Music app, for the sing-along) (${entry.capabilities.join(", ")})`,
);
test.assert(JSON.stringify(entry.services) === JSON.stringify(["typecycle.music"]) && !entry.allow, "the one desk service it may call is the Music app's, and it asks for no frame permission");

// --- the desk's adapter to the Music app, run with a stand-in for the service behind it ---
const adapterWindow = { AISystem6Capabilities: { requestService: async (name, input) => {
  adapterWindow.asked.push([name, input.action, JSON.stringify(input.payload)]);
  return { ok: true, json: async () => ({ available: true, playerState: "playing", position: 12.5, secretKey: "x" }) };
} }, asked: [] };
vmRun(await compileDeskStubbedIife(["app/core/desk-globals.ts", "app/features/app-services.ts"]), { window: adapterWindow, cloudConfig: undefined });
const musicService = adapterWindow.AISystem6AppServices["typecycle.music"];
const playing = await musicService({ action: "state" });
test.assert(playing.position === 12.5 && playing.playerState === "playing", "the adapter answers the Music app's state");
await musicService({ action: "play-library-track", persistentId: "ABC", volume: 100 });
await musicService({ action: "search-library", query: "q".repeat(500) });
await musicService({ action: "set-position", position: -4 });
test.assert(JSON.stringify(adapterWindow.asked.slice(1).map((call) => call.slice(1))) === JSON.stringify([
  ["play-library-track", '{"persistentId":"ABC"}'], ["search-library", JSON.stringify({ query: "q".repeat(160) })], ["set-position", '{"position":0}'],
]), "it passes on only the fields each action takes, within their limits");
for (const action of ["set-volume", "next", "toggle-mute", "set-shuffle", ""]) {
  const refused = await musicService({ action });
  test.assert(refused.ok === false && refused.reason === "invalid", `it refuses "${action || "(none)"}": volume, skipping and shuffle stay the writer's`);
}
test.assert(adapterWindow.asked.length === 4 && adapterWindow.asked.every((call) => call[0] === "system.music"), "a refused action never reaches the Music app");
const pinned = lock.apps.find((app) => app.id === "typecycle");
test.assert(pinned?.repo === "surfine/typecycle" && pinned.source === "tag" && /^v\d+\.\d+\.\d+$/.test(pinned.tag) && /^[0-9a-f]{40}$/.test(pinned.commit) && pinned.files > 0, "the lock pins a tagged release of the public repository");
// The desk refuses a hello whose version is not the pinned one, which leaves a blank window: the
// vendored bundle must announce the manifest's own version.
const bundles = readdirSync(join(root, "apps/desktop/apps/typecycle/assets")).filter((name) => name.endsWith(".js"));
test.assert(
  bundles.some((name) => read(`apps/desktop/apps/typecycle/assets/${name}`).includes(`\`${manifest.version}\``)),
  "the vendored bundle says hello with the manifest's version",
);
const labels = entry.menus.flatMap((menu) => menu.items || []).filter((item) => item.type === "item").map((item) => item.labelKey);
labels.push(entry.titleKey);
for (const language of ["en", "zh"]) {
  const missing = labels.filter((key) => !manifest.strings[language]?.[key]);
  test.assert(missing.length === 0, `every menu item and the title have a ${language} string (${missing.join(", ") || "all present"})`);
}
// A checkable row shows its mark only when it carries data-app-check, the hook
// window-manager.js reads through AISystem6AppFrames.checked().
const checkable = entry.menus.flatMap((menu) => menu.items || []).filter((item) => item.checkable);
test.assert(checkable.length === 9 && checkable.every((item) => item.dataset?.appCheck === "1"), "every checkable row (pause, five courses, sing along, sound, keyboard) carries the check hook");
test.assert(manifest.strings.zh.typecycle_title === "字行车", "the Chinese title is the game's own name");

test.finish();
