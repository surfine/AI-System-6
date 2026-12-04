import { readSource, sourceExists } from "./lib/desk-source.mjs";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { appRuntimePaths, lazyRuntimePaths } from "./runtime-manifest.mjs";
import { allStylePaths } from "./style-manifest.mjs";
import { resolveProjectPath } from "./lib/paths.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const failures = [];

function ok(message) {
  console.log(`OK  ${message}`);
}

function fail(message) {
  failures.push(message);
  console.error(`NO  ${message}`);
}

function read(path) {
  return readSource(resolveProjectPath(path), "utf8");
}

function assertFile(path) {
  if (sourceExists(resolveProjectPath(path))) ok(path);
  else fail(`${path} missing`);
}

[
  "index.html",
  "app.bundle.js",
  ...appRuntimePaths,
  ...lazyRuntimePaths,
  "styles.css",
  "CLAUDE.md",
  "platform/macos/native/README.md",
].forEach(assertFile);

const index = read("index.html");
const appConfig = read("app/core/config.js");
const appData = [
  "app/data/system-data.js",
  "app/data/translations-en.js",
  "app/data/translations-zh.js",
].map(read).join("\n");
const appDictionary = read("app/data/system-dictionary.js");
const appContent = read("app/content/rebuild-samples.js");
const appBundle = read("app.bundle.js");
// The windows P3 moved are TypeScript under apps/desktop/app/windows; the
// desk loads their built islands, and their declarations live in the sources.
function deskIslandSources() {
  const base = resolveProjectPath("apps/desktop/app/windows");
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts")) out.push(readSource(path, "utf8"));
    }
  };
  walk(base);
  return out.join("\n");
}
// The sources, not the built bundle: app.bundle.js is a minified Vite build
// now, and the minifier folds a deliberately split token back together
// (`["Demo", "Project"].join(" ")` becomes the old name), so the built text
// would report terms the source never writes. Every boot and lazy module is
// read here already.
const app = [...appRuntimePaths, ...lazyRuntimePaths].map(read).join("\n") + "\n" + deskIslandSources();
const styles = ["styles.css", ...allStylePaths].map(read).join("\n");
const claudeDoc = read("CLAUDE.md");
const terminologySurface = [
  index,
  appConfig,
  appData,
  appDictionary,
  appContent,
  app,
  styles,
  claudeDoc,
].join("\n");
const legacyToken = (...parts) => parts.join("");

[
  legacyToken("Inspir", "ation Sea", "rch"),
  legacyToken("灵", "感检", "索"),
  legacyToken("inspir", "ationSea", "rch"),
  legacyToken("inspir", "ation-sea", "rch"),
  legacyToken("inspir", "ation_sea", "rch"),
  legacyToken("open-inspir", "ation"),
  legacyToken("记", "忆检查", "器"),
  legacyToken("Stu", "dy Stu", "dio"),
  legacyToken("学", "习工作", "室"),
  legacyToken("stu", "dyStu", "dio"),
  legacyToken("stu", "dy-stu", "dio"),
  legacyToken("stu", "dy_stu", "dio"),
  legacyToken("open-stu", "dy-stu", "dio"),
  legacyToken("Stu", "dy Gui", "de"),
  legacyToken("stu", "dyGui", "de"),
  legacyToken("stu", "dy_gui", "de"),
  legacyToken("make-stu", "dy-gui", "de"),
  legacyToken("Clip", " Collec", "tor"),
  legacyToken("Clip", "Box"),
  legacyToken("Sco", "utPath"),
  legacyToken("Source", "Box"),
  legacyToken("Draft", "Box"),
  legacyToken("Mem", "oryBox"),
  legacyToken("Mem", "oryPanel"),
  legacyToken("sourceContractForMem", "ory"),
  legacyToken("openSourceForMem", "ory"),
  legacyToken("De", "mo", " Pro", "ject"),
  legacyToken("de", "mo", "Project"),
  legacyToken("de", "mo", "_project"),
  legacyToken("create-de", "mo", "-project"),
  legacyToken("guide-create-de", "mo", "-project"),
  legacyToken("start-de", "mo", "-path"),
  legacyToken("示", "范项", "目"),
  legacyToken("导", "出光", "盘"),
].forEach((token) => {
  if (terminologySurface.includes(token)) fail(`old terminology still present: ${token}`);
  else ok(`old terminology absent: ${token}`);
});

if (appData.includes('scrapbook: "Scrapbook"') && !appData.includes('scrapbook: "剪贴簿"') && !appData.includes('scrapbook: "便签本"')) {
  ok("Scrapbook brand label stays untranslated");
} else {
  fail("Scrapbook label drifted; keep the brand name as Scrapbook and reserve 便签本 for Note Pad");
}

if (
  index.includes("app.bundle.js") &&
  !index.includes("app/core/config.js") &&
  !index.includes("app/features/reader.js")
) {
  ok("single runtime app bundle");
} else {
  fail("index.html should load only app.bundle.js for runtime app code");
}

// The concatenated bundle carried a `// Sources:` section per file. The Vite
// build (DESK-TS-PREACT-MIGRATION D5/D6) links every boot module into one
// chunk that app.bundle.js imports: the entry must name a chunk that exists,
// and that chunk must carry app.ts's own load guard (the last boot module,
// linked after config). Every manifest module's source is asserted above.
const bootChunk = readFileSync(resolveProjectPath("app.bundle.js"), "utf8").match(/import\s*"\.\/(chunks\/desk-[^"]+\.js)"/)?.[1];
if (bootChunk && existsSync(resolveProjectPath(bootChunk)) && appBundle.includes("app/core/config.js must load before app.js")) {
  ok(`app bundle links the boot modules (${bootChunk})`);
} else {
  fail("app bundle does not import a boot chunk that links the desk's boot modules");
}

if (
  index.includes('class="select-wrap') &&
  app.includes("function initSystemSelectControls") &&
  app.includes("function refreshSystemSelectControls") &&
  app.includes("system-select-button") &&
  app.includes("system-select-menu") &&
  styles.includes(".select-wrap.has-system-select > select") &&
  styles.includes(".system-select-button") &&
  styles.includes(".system-select-menu") &&
  styles.includes("pointer-events: none")
) {
  ok("System 6 custom select harness");
} else {
  fail("visible select controls must use the custom System 6 dropdown harness, not the OS/browser native menu");
}

[
  "teachtext-label",
  "outline-pipeline-label",
  "draft-pipeline-label",
].forEach((id) => {
  const wrappedSelectPattern = new RegExp(`<div class="[^"]*select-wrap[^"]*"[^>]*>\\s*<select id="${id}"`);
  if (wrappedSelectPattern.test(index)) ok(`custom select wrapper #${id}`);
  else fail(`custom select wrapper missing for #${id}`);
});

[
  "project-backup-file-button",
  "import-files-button",
  "import-project-backup",
  "export-project-disk",
  "project-switcher-button",
  "project-switcher-popover",
  "teachtext-body",
  "teachtext-mode-state",
  "teachtext-source-count",
  "teachtext-selection-state",
  "teachtext-export-state",
  "draft-section-source",
  "draft-title",
  "reader-clip-translate-button",
  "claim-results",
  "scrap-source-info",
  "model-state-panel",
  "model-state-next",
  "status-model-state",
  "status-current-task",
  "project-cd-grid",
  "download-project-cd",
  "print-project-cd-pdf",
  "page-setup-title",
].forEach((id) => {
  if (index.includes(`id="${id}"`)) ok(`UI control #${id}`);
  else fail(`UI control missing: #${id}`);
});

[
  "guide_heading",
  "guide_body",
  "guide_start_hint",
].forEach((key) => {
  if (appData.includes(`${key}:`)) ok(`guide copy ${key}`);
  else fail(`guide copy missing: ${key}`);
});

[
  "buildProjectDiskExport",
  "importProjectBackupAsNewProject",
  "translateTextWithLocalModel",
  "splitTranslationChunks",
  "bilingualMarkdownSection",
  "updateTeachTextDeskState",
  "markTeachTextExported",
  "renderProjectSwitcher",
  "openRebuildFlow",
  "runRebuildFlow",
  "handInRebuildFlow",
  "clipTeachTextSelectionToScrapbook",
  "runClaimCheck",
  "sourceContractForContextItem",
  "openSourceForContextItem",
  "updateLocalModelState",
  "renderLocalModelState",
  "jumpToTeachTextClaim",
  "enterWriterMode",
].forEach((name) => {
  if (app.includes(`function ${name}`) || app.includes(`async function ${name}`)) ok(`app hook ${name}`);
  else fail(`app hook missing: ${name}`);
});

// CLAUDE.md is the single source of truth. Enforce key sections still present
// (outline of 2026-10-15: the entrypoint is held to about 200 lines, so the
// old fifteen headings are folded into these twelve).
[
  "What This Is",
  "Run, Architecture, Build",
  "Verification",
  "Storage and Server",
  "Naming Rules",
  "Design Rules",
  "Do Not Introduce",
  "How To Work Here",
  "Codex / Claude Continuity",
  "Repo Etiquette",
  "Reference Tiers",
].forEach((section) => {
  const sectionPattern = new RegExp(`^##\\s+${section.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m");
  if (sectionPattern.test(claudeDoc)) ok(`CLAUDE.md section ${section}`);
  else fail(`CLAUDE.md section missing: ${section}`);
});

[
  [".jspace/WORKSPACE.md", "phase checkpoints survive compaction"],
  ["keep full logs on disk", "large command output stays out of model context"],
  ["one final full gate", "expensive verification runs once after scoped fixes"],
  ["do not fork full task history", "subagents receive minimal context"],
  ["use a fresh task for materially unrelated", "materially different follow-up work starts fresh"],
].forEach(([token, purpose]) => {
  if (claudeDoc.includes(token)) ok(`CLAUDE.md context economy: ${purpose}`);
  else fail(`CLAUDE.md context economy missing: ${token}`);
});

// Guardrails moved out of the always-loaded CLAUDE.md live in path-scoped rules
// (.claude/rules/, auto-loaded when matching files are opened). The smoke
// contract follows the content: these files must exist and keep their core
// tokens, so nothing important becomes silently unguarded.
[
  [".claude/rules/code-style.md", ["translations-zh.js", "marked.parse", "apps/desktop/app/core/strings.js"]],
  [".claude/rules/writing-route-internals.md", ["document.activeElement", "writing-flow-linkage.test.mjs"]],
].forEach(([path, tokens]) => {
  if (!sourceExists(join(root, path))) {
    fail(`path-scoped rule missing: ${path}`);
    return;
  }
  const ruleBody = read(path);
  tokens.forEach((token) => {
    if (ruleBody.includes(token)) ok(`rule ${path} keeps "${token}"`);
    else fail(`rule ${path} should keep "${token}"`);
  });
});

[
  "document-clip",
  "buildProjectSourceRegistry",
  "sourceTextForRegistryItem",
].forEach((token) => {
  if (app.includes(token)) ok(`source registry hook ${token}`);
  else fail(`source registry hook missing: ${token}`);
});

if (failures.length) {
  console.error(`\nSmoke release check failed: ${failures.length} issue(s).`);
  process.exit(1);
}

console.log("\nSmoke release check passed.");
