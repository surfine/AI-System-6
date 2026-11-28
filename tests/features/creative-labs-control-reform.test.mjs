// Creative labs keep their distinct task objects while sharing the current
// control-state, keyboard, theme, and surface contracts.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFeatureTest, exists, read, readAppBuild } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("creative-labs-control-reform");
// Windows whose markup moved into their own lazy module: the boot payload no
// longer carries a window this module already loads on demand. These
// assertions are about what the window CONTAINS, not which file stores it,
// so they read both surfaces and stay true wherever it is built.
// Bureaucracy Meme and Endfield Terminal are extracted apps (surfine/…), pinned as
// minified builds: these read what survives minification -- markup props,
// string literals, class members, CSS declarations (whitespace dropped). The
// behaviour behind them is held by each app's own tests (named below).
const flat = (css) => css.replace(/\s*([:;,{}()>])\s*/g, "$1");
const bureaucracy = readAppBuild("bureaucracy-meme", "js");
const endfield = readAppBuild("endfield-terminal", "js");
const bureaucracyStyles = readAppBuild("bureaucracy-meme", "css");
const endfieldStyles = readAppBuild("endfield-terminal", "css");
// CMF Studio is an extracted app (packages/cmf-studio); these read its source.
const cmf = `${read("packages/cmf-studio/src/ui/App.tsx")}\n${read("packages/cmf-studio/src/app/controller.ts")}\n${read("packages/cmf-studio/src/render/studio.ts")}\n${read("packages/cmf-studio/src/render/materials.ts")}`;
const cmfStyles = read("packages/cmf-studio/src/styles/cmf-studio.css");
const liquidStyles = read("styles/70-liquid-glass.css");

// CMF Studio: one selected part plus one shared five-color palette.
test.assertIncludes(cmf, 'class="cmf-palette"', "CMF exposes one shared finish palette");
test.assertIncludes(cmf, 'role="listbox"', "CMF exposes device parts as one selectable object list");
test.assertIncludes(cmf, "readonly selectedPartId = signal(", "CMF keeps one explicit selected part");
test.assertIncludes(cmf, "[this.selectedPartId.value]: colorId", "Palette choices apply to the selected part");
test.assertIncludes(cmf, 'rovingKeys("vertical", "[data-cmf-part-row]")', "CMF part list supports roving keyboard navigation");
test.assertIncludes(cmf, 'rovingKeys("horizontal", "[data-cmf-color]")', "CMF finish palette supports roving keyboard navigation");
test.assertIncludes(cmf, 'rovingKeys("horizontal", "[data-cmf-view]")', "CMF live-model views support roving keyboard navigation");
test.assertIncludes(cmf, "disabled={busy || !canExport}", "CMF preserves server capability state while operations are busy");
test.assertIncludes(cmf, 'say("cmf_exporting")', "CMF export uses stable loading semantics");
test.assertIncludes(cmf, "<canvas ref={canvas}", "CMF owns one interactive model surface");
test.assertNotIncludes(cmf, "cmf-preview-fallback", "CMF does not substitute a schematic for the model");
test.assertIncludes(cmf, 'say("cmf_preview_unavailable")', "CMF reports a missing USDZ path instead of promising a false preview");
test.assertIncludes(cmf, "new USDLoader().parse(buffer", "CMF renders the actual recolored USDZ in the browser");
{
  // Behaviour, not source: build a real three.js model, apply a finish through
  // the studio's own materials module, and read the painted colour back.
  const { build } = await import("esbuild");
  const dir = mkdtempSync(join(tmpdir(), "cmf-finish-"));
  const entry = `
    import { Box3, BoxGeometry, Color, Group, Mesh, MeshPhysicalMaterial } from "three";
    import { modelSpec } from "./model/models.ts";
    import { applyFinishes, prepareLiveMaterials } from "./render/materials.ts";
    const air = modelSpec("iphone-air");
    const material = new MeshPhysicalMaterial({ name: "/Looks/body__frame_1", color: "#808080" });
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), material); mesh.name = "a";
    const model = new Group().add(mesh);
    prepareLiveMaterials(model, new Box3().setFromObject(model), air, { frame: "skyBlueAir" });
    const painted = applyFinishes(model, air, { frame: "skyBlueAir" });
    const want = new Color(air.colors.find((c) => c.id === "skyBlueAir").hex).getHexString();
    export const result = { painted, got: mesh.material.color.getHexString(), want };`;
  const out = join(dir, "check.mjs");
  await build({ stdin: { contents: entry, resolveDir: join(process.cwd(), "packages/cmf-studio/src"), loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "silent" });
  const { result } = await import(out);
  rmSync(dir, { recursive: true, force: true });
  test.assert(result.painted === 1 && result.got === result.want, "CMF finish changes update the loaded model immediately");
}
test.assertIncludes(cmfStyles, "@container cmf-studio", "CMF owns narrow-window layouts through its container");
test.assertNotIncludes(cmfStyles, "!important", "CMF adds no priority overrides");

// Bureaucracy Meme: direct composition, editable current caption, real disabled export.
test.assertMatches(bureaucracy, /\$\(`textarea`,\{ref:[\w.]+,id:`bureaucracy-caption-zh`,rows:2,onInput:/, "Meme workbench exposes an editable Chinese caption");
test.assertMatches(bureaucracy, /\$\(`textarea`,\{ref:[\w.]+,id:`bureaucracy-caption-en`,rows:2,onInput:/, "Meme workbench exposes an editable English caption");
test.assertIncludes(bureaucracy, '"data-caption-language":t.value', "Meme workbench exposes the caption-language choice");
test.assertMatches(bureaucracy, /[,{]value:`bilingual`/, "the caption-language choice includes bilingual output");
test.assertMatches(bureaucracy, /\$\(`button`,\{id:`bureaucracy-download-link`,[^}]*type:`button`,disabled:/, "PNG export is a natively disabled button");
test.assertMatches(bureaucracy, /id:`bureaucracy-preview-canvas`,width:1200,height:900,role:`img`/, "Meme canvas has an accessible image role");
test.assertMatches(bureaucracy, /id:`bureaucracy-generate-button`,class:`btn default`,type:`button`,disabled:\w+/, "Caption generation disables its button while loading");
test.assertIncludes(bureaucracy, "toggleAttribute(`aria-busy`", "Caption generation exposes its loading state on the page");
test.assertMatches(bureaucracy, /`ArrowLeft`,\w+=\w+===`vertical`\?`ArrowDown`:`ArrowRight`/, "Meme choice groups support arrow-key navigation");
test.assertMatches(bureaucracy, /"aria-pressed":\w+\?`true`:`false`/, "Meme choice groups expose committed selection");
// Edited captions as the preview's source: the app's own tests hold it
// (controller.test.ts "keeps the editor as its source after a keystroke",
// hosted.spec.mjs "a keystroke in the editor takes over from the candidate list").
test.assertIncludes(bureaucracy, "bureaucracy-empty-next", "Empty caption list parks Draft captions as the one next step");
test.assertIncludes(bureaucracyStyles, ".bureaucracy-meme-window[data-empty]", "Empty meme chrome hides tone/template walls until captions exist");
test.assertIncludes(bureaucracyStyles, "@container bureaucracy-meme", "Meme workbench owns narrow-window layouts through its container");
test.assertIncludes(bureaucracyStyles, flat("--bureaucracy-copy-min-height: 328px"), "Meme workbench reserves enough narrow-window height for the caption editor's bottom inset");
test.assertMatches(
  bureaucracyStyles,
  /\.bureaucracy-copy-panel\{[^}]*min-height:var\(--bureaucracy-copy-min-height\)/,
  "Meme workbench lets the caption column retain its bottom breathing room"
);
test.assertIncludes(bureaucracyStyles, flat("min-height: var(--bureaucracy-copy-min-height)"), "Meme caption panel consumes the shared narrow-height contract");
test.assertNotIncludes(bureaucracyStyles, "body:not([data-theme=\"liquid-glass\"])", "Meme geometry no longer forks between themes");
test.assertNotIncludes(bureaucracyStyles, "!important", "Meme workbench adds no priority overrides");
test.assertIncludes(bureaucracyStyles, flat("color: var(--bureaucracy-ink)"), "Meme workbench preserves its subject palette without forking geometry");
test.assertIncludes(liquidStyles, "--bureaucracy-pane-bg:", "Liquid Glass retains the dark institutional meme scene");
test.assertIncludes(liquidStyles, "#242523", "Meme workbench retains its original charcoal ground");
test.assertIncludes(liquidStyles, "rgba(160, 65, 48, 0.95)", "Meme selections retain the restrained bureaucratic red");

// Endfield: last-request-wins querying and a one-to-one numbered evidence chain.
test.assertMatches(endfield, /id:`endfield-output`,class:`endfield-output`,"aria-busy":\w+\?`true`:`false`/, "Endfield result surface exposes its busy state without announcing the whole result");
test.assertIncludes(endfield, "id:`endfield-submit`", "Endfield owns a stable primary query control");
test.assertMatches(endfield, /\w+=\+\+this\.requestId/, "Endfield tracks the authoritative request");
test.assertMatches(endfield, /`endfield\.ask`,\{query:\w+,progress:this\.progress\.value\},\{requestId:\w+\}\);if\(\w+!==this\.requestId\)return;/, "Stale Endfield results cannot overwrite the latest query, and the ask is one desk service call");
test.assertMatches(endfield, /\.results\.slice\(0,14\)\)/, "Endfield normalizes the evidence set shown to the user");
test.assertIncludes(endfield, 'id="endfield-evidence-${', "Endfield renders stable numbered evidence targets");
test.assertIncludes(endfield, 'data-evidence-index="${', "Endfield source directory links to numbered evidence");
test.assertMatches(endfield, /id:`endfield-submit`,type:`submit`,disabled:\w+,"data-loading":\w+\?`true`:void 0/, "Endfield query control uses stable loading semantics");
test.assertNotIncludes(endfieldStyles, "html:has(", "Endfield no longer changes root scrolling state");
test.assertNotIncludes(endfieldStyles, "*::-webkit-scrollbar", "Endfield scrollbars are scoped to explicit panes");
test.assertIncludes(endfieldStyles, "@container endfield-terminal", "Endfield keeps the query first at narrow window widths");
test.assertIncludes(endfieldStyles, ".endfield-command-bar button", "Endfield keeps the compact phone query row touch-sized");
test.assertNotIncludes(endfieldStyles, "!important", "Endfield adds no priority overrides");
test.assertIncludes(endfieldStyles, "url(./endfield-background.svg)", "Endfield retains the original topographic archive asset");
// The desk's themes and its static route name the background at its 1.0
// address, so the pinned build must keep that file name (Endfield 1.1.1).
test.assert(exists("apps/desktop/apps/endfield-terminal/assets/endfield-background.svg"), "the pinned Endfield build serves the background at the address the desk's themes name");
test.assertIncludes(endfieldStyles, flat("background-size: var(--endfield-pane-bg-size)"), "Endfield preserves the authored map scale");
test.assertIncludes(endfieldStyles, flat("border: var(--endfield-index-border)"), "Endfield keeps square archive indices in the improved evidence chain");

test.finish();
