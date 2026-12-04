// The app SDK (packages/app-kit/sdk, published to site/sdk) follows the code:
// every method the bridge host answers and every capability it grants is
// documented, every page has its Chinese mirror and an llms.txt line, and the
// site copy is the one the generator writes from the Markdown.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { readSource, sourceExists } from "../helpers/desk-source.mjs";
import { join } from "node:path";

import vm from "node:vm";
import { createFeatureTest, root } from "../helpers/feature-test-harness.mjs";
import { runAppBridgeHost } from "../helpers/app-bridge-host.mjs";
import { windowSource } from "../helpers/desk-source.mjs";

const test = createFeatureTest("app-sdk");
const sdkDir = join(root, "packages/app-kit/sdk");
// The host is TypeScript since P4 pre batch 10. Its method names are read off
// the bundle the desk ships (app/windows/apps/app-bridge-host.js, where every
// answered method is a `.handle(`name`)` call): a documentation inventory of
// the shipped artifact, not a behaviour pin. Its capabilities come from the
// running host's namespace.
const host = windowSource("app/windows/apps/app-bridge-host.js");
const hostWorld = vm.createContext({ console, setTimeout, clearTimeout });
hostWorld.window = hostWorld;
const runningHost = runAppBridgeHost(hostWorld);
const pages = readdirSync(sdkDir).filter((file) => file.endsWith(".md") && !file.endsWith(".zh-CN.md"));
const english = pages.map((file) => readSource(join(sdkDir, file), "utf8")).join("\n");

const methods = [...new Set([...host.matchAll(/\.handle\(["`]([a-zA-Z.]+)["`]/g)].map((match) => match[1]))].sort();
test.assert(methods.length >= 20, `the host's methods are read from the shipped bundle (${methods.length})`);
const undocumented = methods.filter((method) => !english.includes(`\`${method}`) && !english.includes(`.${method.split(".").pop()}\``));
test.assert(undocumented.length === 0, `every method the bridge host answers is documented in the SDK${undocumented.length ? ` (missing: ${undocumented.join(", ")})` : ""}`);

const capabilities = [...(runningHost?.capabilities || [])];
test.assert(capabilities.length >= 10, `the running host's capabilities are read from its namespace (${capabilities.length})`);
const manifestPage = readSource(join(sdkDir, "manifest.md"), "utf8");
const missingCaps = capabilities.filter((name) => !manifestPage.includes(`\`${name}\``));
test.assert(missingCaps.length === 0, `the manifest page lists every capability the host grants${missingCaps.length ? ` (missing: ${missingCaps.join(", ")})` : ""}`);

const noMirror = pages.filter((file) => !sourceExists(join(sdkDir, file.replace(/\.md$/, ".zh-CN.md"))));
test.assert(noMirror.length === 0, `every SDK page has its Chinese mirror${noMirror.length ? ` (missing: ${noMirror.join(", ")})` : ""}`);

const build = spawnSync(process.execPath, [join(root, "tooling/sdk/build-sdk-site.mjs"), "--check"], { encoding: "utf8" });
test.assert(build.status === 0, `site/sdk is what the generator writes from the Markdown (${String(build.stdout || build.stderr).trim()})`);

// The catalogue (plan step 6, S10) is generated from the checked-in sources and
// each pinned tag's manifest; it is never hand-edited.
const catalog = JSON.parse(readSource(join(root, "site/sdk/catalog.json"), "utf8"));
const builtIns = catalog.apps.filter((app) => app.builtIn === true);
const installable = catalog.apps.filter((app) => app.builtIn !== true);
test.assert(catalog.catalogVersion === 1 && builtIns.length === 9, `the catalogue is catalogVersion 1 with the nine pinned built-ins (${builtIns.length})`);
const badCatalog = catalog.apps.filter((app) => !app.name?.en || !app.name?.zh || !app.summary?.en || !app.summary?.zh
  || !app.repo || !app.tag || !app.version || !app.licence || !Array.isArray(app.capabilities) || !Array.isArray(app.services)
  || app.protocol !== 1 || !app.kit);
test.assert(badCatalog.length === 0, `every catalogue entry carries the plan's fields${badCatalog.length ? `: ${badCatalog.map((app) => app.id).join(", ")}` : ""}`);
test.assert(builtIns.every((app) => !("dist" in app)), "the nine built-ins carry no dist");
// A catalogue-only app is what Get More can install: it is not pinned, so it
// must carry the release asset a desk downloads and checks.
test.assert(installable.length >= 1 && installable.every((app) => app.builtIn === false
  && /^https:\/\//.test(app.dist?.url || "") && Number.isSafeInteger(app.dist?.bytes) && /^[a-f0-9]{64}$/.test(app.dist?.sha256 || "")),
`every catalogue-only app names its dist.zip with size and SHA-256 (${installable.map((app) => app.id).join(", ")})`);
const fusheng = catalog.apps.find((app) => app.id === "beijing-fusheng");
test.assert(fusheng?.builtIn === false && fusheng?.tag === "v1.1.0" && fusheng?.name?.zh === "北京浮生记" && /Guo Xianghao/.test(fusheng?.licence || ""),
  "北京浮生记 is the first catalogue-only app, and its licence line credits the author");
const typecycle = catalog.apps.find((app) => app.id === "typecycle");
test.assert(typecycle?.tag === "v1.0.2" && typecycle?.name?.en === "Typecycle" && typecycle?.name?.zh === "字行车"
  && typecycle?.summary?.en && typecycle?.summary?.zh && typecycle?.licence === "MIT",
"the catalogue carries Typecycle from its pinned tag, in both languages, with its licence");
const catalogCheck = spawnSync(process.execPath, [join(root, "tooling/sdk/build-catalog.mjs"), "--check"], { encoding: "utf8" });
test.assert(catalogCheck.status === 0, `the catalogue matches its source list (${String(catalogCheck.stdout || catalogCheck.stderr).trim()})`);
const publishing = readSource(join(sdkDir, "publishing.md"), "utf8");
test.assert(publishing.includes("ais6-app install") && publishing.includes("Get More"), "the publishing page names ais6-app install and Get More");
// G.2: the SDK and the skill say plainly that an installed app is sandboxed.
const bridgePage = readSource(join(sdkDir, "bridge.md"), "utf8");
test.assert(/Installed apps run sandboxed/.test(bridgePage) && /opaque/.test(bridgePage)
  && bridgePage.includes("Access-Control-Allow-Origin") && bridgePage.includes('`fetch("/api/…")`')
  && bridgePage.includes("No `localStorage`") && bridgePage.includes("No `window.parent`"),
"the bridge page states the installed app's sandbox: opaque origin, no storage, parent or /api, own files with CORS");
const mirrorBridge = readSource(join(sdkDir, "bridge.zh-CN.md"), "utf8");
test.assert(/沙箱/.test(mirrorBridge) && /不透明/.test(mirrorBridge) && /\/api/.test(mirrorBridge), "the Chinese bridge page states the same sandbox");
const skill = readSource(join(root, "packages", "ais6-app", "skill", "SKILL.md"), "utf8");
test.assert(/sandboxed/.test(skill) && /opaque origin/.test(skill) && /\/api/.test(skill) && /no storage|has no storage/i.test(skill),
"the app skill states the sandbox, the opaque origin and that there is no storage or /api");

const llms = sourceExists(join(root, "site/sdk/llms.txt")) ? readSource(join(root, "site/sdk/llms.txt"), "utf8") : "";
const unlisted = pages.map((file) => (file === "README.md" ? "index.md" : file)).filter((file) => !llms.includes(`/sdk/${file})`));
test.assert(llms.startsWith("# AI System 6 App SDK") && unlisted.length === 0, `llms.txt indexes every English page as Markdown${unlisted.length ? ` (missing: ${unlisted.join(", ")})` : ""}`);
const full = sourceExists(join(root, "site/sdk/llms-full.txt")) ? readSource(join(root, "site/sdk/llms-full.txt"), "utf8") : "";
test.assert(pages.every((file) => full.includes(readSource(join(sdkDir, file), "utf8").trim().split("\n")[0])), "llms-full.txt holds every English page");

test.finish();
