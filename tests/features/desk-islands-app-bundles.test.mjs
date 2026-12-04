// The lazy applications that moved into TypeScript (P3 steps 2-9: ClioChart,
// ClioStage, ClioPaint, Cover Glass, 文思泉涌, ClioWrite, ClioProject, ClioTalk,
// Quick Draft) are one entry each (apps/desktop/app/windows/apps/*.ts), a lazy
// chunk of the desk build since D7. They used to ride the shared islands
// bundle, which grew to 1.5 MB, so opening any lazy window -- Outline included
// -- parsed all of them. This contract keeps them apart: each application's
// entry rides only its own lazy loader ahead of its installer, offers its
// installers on window.AISystem6DeskApps and runs nothing else when it loads,
// and the islands entry no longer carries any of them.

import { readdirSync } from "node:fs";
import { windowEntryScript } from "../helpers/desk-source.mjs";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { join } from "node:path";
import vm from "node:vm";
import { transformSync } from "esbuild";
import { appRuntimePaths, lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { createFeatureTest, read, root } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("desk-islands-app-bundles");
const config = read("app/core/config.js");

// Which lazy loader each application bundle belongs to, the classic installer
// files it must precede there, and the installers it offers.
const APPS = {
  "clio-chart.js": { loader: "ensureClioChartModule", installers: ["clio-chart.js"], offers: ["installClioChartWindow"] },
  "clio-stage.js": { loader: "ensureClioStageModule", installers: ["clio-stage.js"], offers: ["installClioStageWindow"] },
  "clio-paint.js": { loader: "ensureClioPaintModule", installers: ["clio-paint.js"], offers: ["installClioPaintModule"] },
  "image-prompt-studio.js": { loader: "ensureImagePromptStudioModule", installers: ["image-prompt-studio.js"], offers: ["installImagePromptStudioModule"] },
  "liquid-cover.js": { loader: "ensureLiquidCoverModule", installers: ["liquid-cover.js"], offers: ["installLiquidCoverModule"] },
  "wensi-quanyong.js": { loader: "ensureWensiQuanyongModule", installers: ["wensi-quanyong.js"], offers: ["installWensiQuanyongModule"] },
  "clio-write.js": { loader: "ensureClioWriteModule", installers: ["clio-write.js"], offers: ["installClioWriteModule"] },
  "clio-project.js": { loader: "ensureClioProjectModule", installers: ["clio-project-window.js"], offers: ["installClioProjectWindowModule"] },
  "cliotalk-agent.js": { loader: "ensureClioTalkAgentModule", installers: ["cliotalk-agent.js"], offers: ["installClioTalkAgentModule"] },
  "cliotalk-shell.js": { loader: "ensureClioTalkShellModule", installers: ["cliotalk-shell.js"], offers: ["installClioTalkShellModule"] },
  "cliotalk-cloud.js": { loader: "ensureAgentCloudModule", installers: ["cliotalk-agent-cloud.js"], offers: ["installClioTalkCloudModule"] },
  "quick-draft.js": {
    loader: "ensureQuickDraftModule",
    installers: ["draft-desk.js", "quick-draft-intake.js", "quick-draft-editor.js", "quick-draft-composition.js", "quick-draft-ai.js", "quick-draft-tracks.js", "quick-draft-listen.js", "quick-draft-handoff.js"],
    offers: ["installLightroomWindow", "installQuickDraftHandoffModule", "installQuickDraftEditorModule", "installQuickDraftAIModule", "installQuickDraftIntakeModule", "installQuickDraftListenModule", "installQuickDraftCompositionModule", "installQuickDraftTracksModule"],
  },
  // Not a window: the extracted-app bridge host (P4 pre batch 10), the seam
  // between the desk and every framed app.
  "app-bridge-host.js": { loader: "ensureAppHost", installers: ["app-bridge-host.js"], offers: ["installAppBridgeHost"] },
};
const ALL_OFFERS = Object.values(APPS).flatMap((app) => app.offers);

// 1. One entry per lazy application. (The islands contract lists the boot
//    windows; this reads the entries on disk, so a new application cannot
//    skip it. registry.ts is the table the entries share, not an entry.)
const appEntries = readdirSync(join(root, "apps/desktop/app/windows/apps"))
  .filter((name) => name.endsWith(".ts") && name !== "registry.ts")
  .map((name) => name.replace(/\.ts$/, ".js"))
  .sort();
test.assert(JSON.stringify(appEntries) === JSON.stringify(Object.keys(APPS).sort()), `one entry per lazy application (${appEntries.join(", ")})`);

// 2. Each application bundle is lazy, rides its own loader only, ahead of its
//    installers, and that loader no longer brings the islands bundle (ClioTalk's
//    agent loader keeps it for ClioCode, which still lives there).
const loaders = new Map();
for (const match of config.matchAll(/const (\w+) = createLazyModuleLoader\(\s*"[^"]*",\s*\[([\s\S]*?)\]/g)) {
  loaders.set(match[1], [...match[2].matchAll(/"([^"]+)"/g)].map((entry) => entry[1]));
}
for (const [file, app] of Object.entries(APPS)) {
  const path = `app/windows/apps/${file}`;
  test.assert(lazyRuntimePaths.includes(path) && !appRuntimePaths.includes(path), `${file} is a lazy runtime path and not boot code`);
  const naming = [...loaders].filter(([, list]) => list.includes(path)).map(([name]) => name);
  test.assert(JSON.stringify(naming) === JSON.stringify([app.loader]), `${file} rides ${app.loader} and no other loader (${naming.join(", ") || "none"})`);
  const list = loaders.get(app.loader) || [];
  const at = list.indexOf(path);
  test.assert(app.installers.every((name) => list.indexOf(`app/features/${name}`) > at), `${app.loader} brings ${file} in before ${app.installers.join(", ")}`);
  const keepsIslands = list.includes("app/windows/index.js");
  test.assert(keepsIslands === list.includes("app/features/code.js"), `${app.loader} ${keepsIslands ? "keeps the islands bundle for ClioCode" : "no longer brings the islands bundle"}`);
}

// 3. The islands bundle carries none of the applications.
const islands = await windowEntryScript("app/windows/index.js");
const leftover = ALL_OFFERS.filter((name) => islands.includes(name));
test.assert(leftover.length === 0, `the islands bundle offers none of the applications' installers${leftover.length ? ` (still: ${leftover.join(", ")})` : ""}`);
test.assert(islands.includes("installClioCodeWindow"), "and still holds the windows that stayed (ClioCode)");
// Measured minified, as the build ships it (windowEntryScript() hands back the
// entry and its modules unminified, with Preact inside).
const islandsBytes = Buffer.byteLength(transformSync(islands, { minify: true }).code);
test.assert(islandsBytes < 520_000, `the islands bundle is back to its own windows (${islandsBytes} bytes; it was 1,526,595 with the applications inside)`);

// 4. Loading an application bundle offers its installers and does nothing else:
//    no window is installed and no other name appears, so its installer still
//    runs at the classic file's slot in the loader (template §2).
for (const [file, app] of Object.entries(APPS)) {
  const context = vm.createContext({ console, setTimeout, clearTimeout, queueMicrotask })
installTrBridge(context);;
  context.window = context;
  const before = new Set(Object.keys(context));
  vm.runInContext(await windowEntryScript(`app/windows/apps/${file}`), context, { filename: file });
  // __deskModule is the contracts' vm host (the entry's exports), not the page's
  const added = Object.keys(context).filter((key) => !before.has(key) && key !== "__deskModule");
  const offered = Object.keys(context.AISystem6DeskApps || {}).sort();
  test.assert(
    JSON.stringify(added) === JSON.stringify(["AISystem6DeskApps"]) && JSON.stringify(offered) === JSON.stringify([...app.offers].sort()) && Object.isFrozen(context.AISystem6DeskApps),
    `${file} alone adds only AISystem6DeskApps, offering ${app.offers.length === 1 ? app.offers[0] : `its ${app.offers.length} installers`} (added: ${added.join(", ")}; offered: ${offered.join(", ")})`,
  );
}
// Two bundles in one page keep each other's installers.
{
  const context = vm.createContext({ console, setTimeout, clearTimeout, queueMicrotask })
installTrBridge(context);;
  context.window = context;
  for (const file of ["cliotalk-agent.js", "cliotalk-shell.js"]) vm.runInContext(await windowEntryScript(`app/windows/apps/${file}`), context, { filename: file });
  test.assert(
    typeof context.AISystem6DeskApps.installClioTalkAgentModule === "function" && typeof context.AISystem6DeskApps.installClioTalkShellModule === "function",
    "a second application bundle adds to AISystem6DeskApps instead of replacing the first one's installers",
  );
}

test.finish();
