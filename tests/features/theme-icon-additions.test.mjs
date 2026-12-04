import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { compileDeskStubbedIife } from "../helpers/esm-desk-host.mjs";

const test = createFeatureTest("theme-icon-additions");
const sandbox = { window: {}, document: { body: null, querySelectorAll: () => [] } };
vm.createContext(sandbox)
installTrBridge(sandbox);;
vm.runInContext(await compileDeskStubbedIife(["app/core/desk-globals.ts", "app/core/theme-registry.js", "app/core/system-icons.ts"]), sandbox);
const api = sandbox.window.AISystem6Theme;
const svg = (id, size = 32) => sandbox.systemIconSvg(id, { modernSourceSize: size, platinumSourceSize: size, sourceSize: size });
const select = (id) => api.applyTheme(id, { announce: false, persist: false, experimental: id === "nextstep" });
const additions = ["clioPaint", "clioProject", "oneMoreTune", "rootline", "joyride", "mingwen", "clioWrite", "typecycle", "imagePromptStudio", "micropolis", "openttd", "doom", "lightroom", "bonsaiCity"];
for (const id of additions) {
  test.assert(sandbox.window.AISystem6SystemIcons.ids.includes(id), `${id} is part of the shared renderer vocabulary`);
  select("classic");
  const markup = svg(id);
  test.assertIncludes(markup, `classic/icons/${id}-32.svg`, `${id} retains its Classic art`);
  test.assertIncludes(markup, `classic/icons/${id}-mask-32.svg`, `${id} retains the Classic selection mask`);
  for (const era of ["platinum", "aqua", "snow-leopard", "yosemite", "liquid-glass"]) {
    test.assertIncludes(markup, `${era}/icons/${id}-32${era === "liquid-glass" ? "-default" : ""}.png`, `${id} uses independent ${era} art`);
  }
  for (const era of ["big-sur", "nextstep"]) {
    test.assertNotIncludes(markup, `assets/themes/${era}/`, `${id} creates no inactive ${era} request`);
    select(era);
    for (const size of [16, 32, 64, 128]) {
      test.assertIncludes(svg(id, size), `class="sys-icon-${era}"`, `${id} has an independent ${era} SVG layer`);
      test.assertIncludes(svg(id, size), `${era}/icons/${id}-${size}.png`, `${id} honors the ${size} px ${era} tier`);
    }
  }
}
for (const id of ["play", "pause", "previousTrack", "nextTrack", "shuffleTracks", "repeatTracks", "speaker"]) {
  select("big-sur");
  const group = svg(id).split('class="sys-icon-big-sur">')[1]?.split("</g>")[0];
  test.assert(!!group && !group.includes(".png"), `${id} remains an inline transport glyph in Big Sur`);
}
// Existing nodes refresh on silent preview/restore, while newly rendered nodes
// use the same selected-era path without creating observers or waiting for a frame.
const item = { dataset: { systemIcon: "clioPaint" }, classList: { add() {}, contains: () => false }, matches: () => false, innerHTML: "" };
sandbox.document = { body: null, querySelectorAll: () => [item] };
select("classic");
select("big-sur");
test.assertIncludes(item.innerHTML, "big-sur/icons/clioPaint-32.png", "silent theme switches refresh existing icons using an optical source tier");
select("nextstep");
test.assertIncludes(item.innerHTML, "nextstep/icons/clioPaint-32.png", "a subsequent switch replaces the dynamic artwork");
test.assertNotIncludes(item.innerHTML, "big-sur/icons/", "leaving Big Sur removes its hrefs");
select("classic");
test.assertNotIncludes(item.innerHTML, "nextstep/icons/", "restoring Classic removes NeXTSTEP hrefs");
// The inspector's own artOf() now lives in the TypeScript window. Run the
// window through the desk's real lazy loader and call the installed helper;
// the authoring table it reads is the boot VM's real one.
const labApp = await createAppBoot();
await labApp.settleBoot();
await labApp.run("AISystem6LazyLoader.ensureThemeLabModule()");
await labApp.run('window.AISystem6WindowManager.openWindow("themeLab")');
for (let turn = 0; turn < 400; turn += 1) await Promise.resolve();
const artOf = labApp.run("window.AISystem6ThemeLabInternals.artOf");
for (const id of additions) {
  test.assert(artOf("nextstep", id).dir === "nextstep" && artOf("nextstep", id).ext === "png", `${id} inspector exposes NeXTSTEP PNGs`);
}
test.assert(
  labApp.run('!!document.querySelector("[data-theme-lab-icon-grid], [data-theme-lab-object-lab]")'),
  "Theme Lab hosts icon additions",
);
test.assert(artOf("nextstep", "finderApp").dir === "nextstep", "NeXTSTEP core uses its real artwork in the inspector");
test.assert(artOf("big-sur", "doom").dir === "big-sur", "Big Sur extras show their authored source in the inspector");
test.finish();
