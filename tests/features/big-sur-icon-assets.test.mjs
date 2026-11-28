import vm from "node:vm";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";
import { createFeatureTest, read, exists } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("big-sur-icon-assets");
const window = {};
vm.runInNewContext(read("app/features/theme-authoring.js"), { window });
const art = window.AISystem6ThemeAuthoring.get("big-sur").art;
test.assert(art.dir === "big-sur" && art.ext === "png" && art.appearances.join() === "default", "Big Sur owns its default-only PNG family");
// The compact hint now lives in the TypeScript window. Run the window through
// the desk's real lazy loader and call the installed helper; strip the build
// cache stamp, which is environment data rather than the era's art decision.
const labApp = createAppBootVm();
await labApp.settleBoot();
await labApp.run("AISystem6LazyLoader.ensureThemeLabModule()");
const compactHintSource = labApp.run("window.AISystem6ThemeLabInternals.compactHintSource");
for (const id of ["finderApp", "startupDisk", "folder", "document", "controlPanel", "trashFull", "clioPaint", "clioProject", "oneMoreTune"]) {
  const hint = String(compactHintSource("big-sur", id)).split("?v=")[0];
  test.assert(hint === `assets/themes/big-sur/icons/${id}-16.png`, `${id} compact hint uses independent Big Sur artwork`);
}
const manifest = JSON.parse(read("assets/themes/big-sur/big-sur-icon-manifest.json"));
test.assert(Object.keys(manifest).length === 59, "Big Sur has its 56 base objects plus three new applications");
for (const [id, path] of Object.entries(manifest)) {
  test.assert(exists(`assets/themes/big-sur/${path}`), `${id} manifest asset exists`);
  for (const size of [16, 32, 64, 128]) {
    test.assert(exists(`assets/themes/big-sur/icons/${id}-${size}.png`), `${id} has its authored ${size} px tier`);
  }
}
test.assertIncludes(read("styles/68-big-sur-appearance.css"), ".sys-icon-svg > .sys-icon-big-sur { display: inline; }", "Big Sur selects its independent SVG group");
test.assertNotIncludes(read("styles/68-big-sur-appearance.css"), ".sys-icon-yosemite", "Big Sur no longer selects Yosemite artwork");
test.finish();
