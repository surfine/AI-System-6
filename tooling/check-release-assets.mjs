import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  generatedEraCompatibilityManifestReport,
  themeLabPackagedAssetReport,
  themeStandalonePackagedAssets,
} from "./lib/generated-era-runtime-assets.mjs";
import { fontCoverageReport } from "./lib/font-asset-coverage.mjs";
import { resolveProjectPath } from "./lib/paths.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const requiredAssets = [
  "app.bundle.js",
  "styles.bundle.css",
  "styles.theme-lab.css",
  "styles.draft-desk.css",
  "styles.control-strip.css",
  "styles.finder-spatial.css",
  "styles.extracted-apps.css",
  "styles.stickies.css",
  "styles.reader-pages.css",
  "styles.time-machine.css",
  "styles.docmap.css",
  "styles.searcher.css",
  "styles.clio-chart.css",
  "styles.clio-paint.css",
  "styles.wensi-quanyong.css",
  "styles.project-disks.css",
  "styles.clio-project.css",
  "styles.edit-kernel.css",
  "styles.about.css",
  "styles.extensions.css",
  "styles.about-this-mac.css",
  "styles.cliotalk-agent.css",
  "styles.cliotalk-shell.css",
  "styles.chooser-book.css",
  "styles.get-more.css",
  "styles.pocket-desk.css",
  "styles.big-sur.css",
  "styles.tiger.css",
  "styles.system-7.css",
  "styles.drawing-board.css",
  "styles.platinum.css",
  "styles.desk-dock.css",
  "styles.lion.css",
  "styles.aqua.css",
  "styles.liquid-glass.css",
  "styles.nextstep.css",
  "styles.soundscape.css",
  "styles.liquid-cover.css",
  "styles.image-prompt-studio.css",
  "styles.clioworks-native.css",
  "styles.clio-stage-audit.css",
  "apps/desktop/apps/bonsai-city/app.manifest.json",
  "apps/desktop/apps/bonsai-city/city/index.html",
  "apps/desktop/apps/bonsai-city/kit.css",
  "apps/desktop/apps/bonsai-city/ais6-bridge.js",
  "apps/desktop/apps/bonsai-city/rootline/index.html",
  "apps/desktop/apps/bonsai-city/joyride/index.html",
  "apps/desktop/apps/bonsai-city/shared/bonsai-save-worker.js",
  "apps/desktop/apps/bonsai-city/assets/atlas-north.png",
  "apps/desktop/apps/bonsai-city/assets/atlas-east.png",
  "apps/desktop/apps/bonsai-city/assets/atlas-south.png",
  "apps/desktop/apps/bonsai-city/assets/atlas-west.png",
  "apps/desktop/apps/bonsai-city/assets/atlas-metadata.json",
  "apps/desktop/apps/bonsai-city/assets/textures.json",
  "apps/desktop/apps/bonsai-city/assets/voxel-models.json",
  "apps/desktop/apps/bonsai-city/assets/tool-icons.png",
  "apps/desktop/apps/bonsai-city/assets/textures.png",
  "apps/desktop/apps/bonsai-city/assets/texture-masks.png",
  "apps/desktop/apps/bonsai-city/assets/provenance.json",
  "apps/desktop/apps/openttd/index.html",
  "apps/desktop/apps/openttd/shell.js",
  "apps/desktop/apps/openttd/openttd.js",
  "apps/desktop/apps/openttd/openttd.wasm",
  "apps/desktop/apps/openttd/openttd.data",
  "apps/desktop/apps/doom/index.html",
  "apps/desktop/apps/doom/shell.js",
  "apps/desktop/apps/doom/wad-picker.js",
  "apps/desktop/apps/doom/touch-controls.js",
  "apps/desktop/apps/doom/touch-controls.css",
  "apps/desktop/apps/doom/chocolate-doom.js",
  "apps/desktop/apps/doom/chocolate-doom.wasm",
  "apps/desktop/apps/doom/ENGINE-COPYING.txt",
  "apps/desktop/apps/doom/SOURCE.txt",
  "apps/desktop/apps/doom/chocolate-doom-3.1.1-source.tar.gz",
  "apps/desktop/apps/doom/chocolate-doom-3.1.1-ai-system6.patch",
  "apps/desktop/apps/micropolis/index.html",
  "apps/desktop/apps/micropolis/main.js",
  "apps/desktop/apps/micropolis/engine/micropolis-engine.js",
  "apps/desktop/apps/micropolis/engine/tiles.png",
  "apps/desktop/apps/micropolis/engine/tilessnow.png",
  "apps/desktop/apps/micropolis/engine/sprites.png",
  "apps/desktop/apps/micropolis/engine/LICENSE",
  "apps/desktop/apps/micropolis/engine/COPYING",
  "apps/desktop/apps/micropolis/engine/NOTICE.md",
  "apps/desktop/apps/plaintext/index.html",
  "apps/desktop/apps/plaintext/app.manifest.json",
  "apps/desktop/apps/_kit/ais6-bridge.js",
  "apps/desktop/apps/_kit/kit.css",
  "app/vendor/markmap/d3.min.js",
  "app/vendor/markmap/markmap-lib.js",
  "app/vendor/markmap/markmap-view.js",
  "app/vendor/pdf-lib/pdf-lib.min.js",
  "app/vendor/pdf-lib/LICENSE",
  "apps/server/assets/ocr/tessdata/eng.traineddata.gz",
  "apps/server/assets/ocr/tessdata/chi_sim.traineddata.gz",
  "apps/server/assets/ocr/tessdata/chi_tra.traineddata.gz",
  "apps/desktop/assets/cursors/system6-watch.png",
  "apps/desktop/assets/themes/snow-leopard/radio-selected.svg",
  "vendor/system.css-reference/fonts/ChicagoFLF.woff2",
  "vendor/system.css-reference/fonts/ChiKareGo2.woff2",
  "vendor/system.css-reference/fonts/monaco.woff2",
];

const missing = [];
const empty = [];
const packaging = [];

for (const asset of requiredAssets) {
  const fullPath = resolveProjectPath(asset);
  if (!existsSync(fullPath)) {
    missing.push(asset);
    continue;
  }
  if (statSync(fullPath).size <= 0) empty.push(asset);
}

const packageInfo = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const packageAssets = new Set(packageInfo.macPackagedAssets?.assets || []);
for (const pattern of [
  "apps/desktop/styles.extracted-apps.css",
  "apps/desktop/styles.stickies.css",
  "apps/desktop/styles.reader-pages.css",
  "apps/desktop/styles.time-machine.css",
  "apps/desktop/styles.docmap.css",
  "apps/desktop/styles.searcher.css",
  "apps/desktop/styles.clio-chart.css",
  "apps/desktop/styles.clio-paint.css",
  "apps/desktop/styles.wensi-quanyong.css",
  "apps/desktop/styles.project-disks.css",
  "apps/desktop/styles.clio-project.css",
  "apps/desktop/styles.edit-kernel.css",
  "apps/desktop/styles.about.css",
  "apps/desktop/styles.extensions.css",
  "apps/desktop/styles.about-this-mac.css",
  "apps/desktop/styles.big-sur.css",
  "apps/desktop/styles.tiger.css",
  "apps/desktop/styles.system-7.css",
  "apps/desktop/styles.drawing-board.css",
  "apps/desktop/styles.platinum.css",
  "apps/desktop/styles.desk-dock.css",
  "apps/desktop/styles.lion.css",
  "apps/desktop/styles.aqua.css",
  "apps/desktop/styles.liquid-glass.css",
  "apps/desktop/styles.nextstep.css",
  "apps/desktop/styles.soundscape.css",
  "apps/desktop/styles.liquid-cover.css",
  "apps/desktop/styles.image-prompt-studio.css",
  "apps/desktop/styles.clioworks-native.css",
  "apps/desktop/styles.clio-stage-audit.css",
  "apps/desktop/app/**/*.js",
  "apps/desktop/apps/**/*",
]) {
  if (!packageAssets.has(pattern)) packaging.push(`macPackagedAssets is missing game payload ${pattern}`);
}
for (const report of generatedEraCompatibilityManifestReport(root)) {
  for (const file of report.files) if (file.bytes <= 0) empty.push(file.relativePath);
  console.log(`OK  ${report.eraId} compatibility manifest tier ${report.tier} is complete (${report.files.length} files, ${report.bytes} bytes)`);
  if (process.argv.includes("--list-icon-assets")) {
    for (const file of report.files) console.log(`    ${file.relativePath}`);
  }
}

for (const report of themeLabPackagedAssetReport(root)) {
  if (!packageAssets.has(report.pattern)) packaging.push(`${report.eraId}: pkg.assets is missing complete Theme Lab family ${report.pattern}`);
  const packagedEraIconPatterns = [...packageAssets].filter((entry) => entry.startsWith(`apps/desktop/assets/themes/${report.eraId}/icons/`));
  if (JSON.stringify(packagedEraIconPatterns) !== JSON.stringify([report.pattern])) {
    packaging.push(`${report.eraId}: pkg.assets must contain exactly the complete Theme Lab family, found ${packagedEraIconPatterns.join(", ")}`);
  }
  for (const file of report.files) if (file.bytes <= 0) empty.push(file.relativePath);
  console.log(`OK  ${report.eraId} packaged Theme Lab family is complete (${report.files.length} files, ${report.bytes} bytes)`);
}

for (const file of themeStandalonePackagedAssets(root)) {
  if (!packageAssets.has(file.packagePattern)) packaging.push(`pkg.assets is missing root theme PNG family ${file.packagePattern} required by ${file.packagePath}`);
  if (file.bytes <= 0) empty.push(file.relativePath);
  console.log(`OK  packaged standalone theme asset ${file.packagePath} (${file.bytes} bytes)`);
}

const fontCoverage = fontCoverageReport({ repoRoot: root });
for (const reference of fontCoverage.fonts) console.log(`OK  packaged stylesheet font ${reference}`);
for (const reference of fontCoverage.failures) packaging.push(`a packaged stylesheet loads a font the manifest does not ship: ${reference}`);

if (!missing.length && !empty.length && !packaging.length) {
  console.log(`OK  release assets present (${requiredAssets.length})`);
  process.exit(0);
}

if (missing.length) {
  console.error("Missing release assets:");
  missing.forEach((asset) => console.error(`- ${asset}`));
}

if (empty.length) {
  console.error("Empty release assets:");
  empty.forEach((asset) => console.error(`- ${asset}`));
}

if (packaging.length) {
  console.error("Invalid packaged assets:");
  packaging.forEach((message) => console.error(`- ${message}`));
}

console.error("\nRestore missing generated assets through their owning build, or restore vendored assets from source control before releasing.");
process.exit(1);
