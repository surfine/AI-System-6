// `ais6-app check` (packages/ais6-app) is the same gate the desk applies: its
// closed lists match the host's, every pinned app passes it with its lock
// entry, and each fault an app author could make is caught in its section.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { readSource, sourceExists } from "../helpers/desk-source.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import vm from "node:vm";
import { createFeatureTest, root } from "../helpers/feature-test-harness.mjs";
import { runAppBridgeHost } from "../helpers/app-bridge-host.mjs";
import { CAPABILITIES, FRAME_PERMISSIONS, createApp, runCheck } from "../../packages/ais6-app/src/index.mjs";

const test = createFeatureTest("ais6-app");
// The bridge host's closed capability list, from the running host (its
// TypeScript bundle and installer, loaded as the desk loads them).
const hostWorld = vm.createContext({ console, setTimeout, clearTimeout });
hostWorld.window = hostWorld;
const frames = readSource(join(root, "apps/desktop/app/features/extracted-apps.js"), "utf8");
const hostCaps = [...(runAppBridgeHost(hostWorld)?.capabilities || [])];
test.assert(JSON.stringify(hostCaps) === JSON.stringify(CAPABILITIES), "the checker's capabilities are exactly the bridge host's");
const framePerms = /const FRAME_PERMISSIONS = Object\.freeze\(\[([^\]]+)\]\)/.exec(frames)?.[1].match(/"([a-z]+)"/g)?.map((name) => name.slice(1, -1)) || [];
test.assert(JSON.stringify(framePerms) === JSON.stringify(FRAME_PERMISSIONS), "the checker's frame permissions are exactly the extracted-app host's");

// Every pinned app passes, with the storage exceptions its lock entry grants.
const lock = JSON.parse(readSource(join(root, "apps/desktop/apps.lock.json"), "utf8"));
const failing = [];
for (const entry of lock.apps) {
  const result = runCheck(join(root, "apps/desktop/apps", entry.id), { ownStorage: entry.ownStorage || [], engineFiles: entry.engineFiles || [] });
  if (!result.ok) failing.push(`${entry.id}: ${result.sections.flatMap((section) => section.problems.map((problem) => `${section.name}: ${problem}`)).slice(0, 2).join("; ")}`);
}
test.assert(lock.apps.length >= 10 && failing.length === 0, `every pinned app passes ais6-app check (${lock.apps.length} apps)${failing.length ? `; failing: ${failing.join(" | ")}` : ""}`);

// Faults, one at a time, in a copy of a clean app.
const clean = join(root, "apps/desktop/apps/bureaucracy-meme");
const scratch = mkdtempSync(join(tmpdir(), "ais6-app-test-"));
function faulty(name, change) {
  const dir = join(scratch, name);
  cpSync(clean, dir, { recursive: true });
  change(dir);
  return runCheck(dir);
}
const sectionOf = (result, name) => result.sections.find((section) => section.name === name)?.problems || [];
const editManifest = (dir, edit) => {
  const path = join(dir, "app.manifest.json");
  const manifest = JSON.parse(readSource(path, "utf8"));
  edit(manifest);
  writeFileSync(path, JSON.stringify(manifest));
};
try {
  test.assert(runCheck(clean).ok, "a clean app passes");
  const unknownCap = faulty("cap", (dir) => editManifest(dir, (m) => { m.windows[0].capabilities.push("filesystem"); }));
  test.assert(sectionOf(unknownCap, "manifest").some((p) => /unknown capabilities filesystem/.test(p)), "an unknown capability is refused");
  const servicesNoCap = faulty("svc", (dir) => editManifest(dir, (m) => { m.windows[0].capabilities = m.windows[0].capabilities.filter((c) => c !== "services"); }));
  test.assert(sectionOf(servicesNoCap, "manifest").some((p) => /lists services but not the services capability/.test(p)), "services without the services capability are refused");
  const parent = faulty("parent", (dir) => writeFileSync(join(dir, "reach.js"), "window.parent.AISystem6Thing.open();\n"));
  test.assert(sectionOf(parent, "bridge only").some((p) => /reach\.js:1 parent-or-top/.test(p)) && sectionOf(parent, "bridge only").some((p) => /desk-global/.test(p)), "a reach into the parent page and a desk global are caught");
  const storage = faulty("storage", (dir) => writeFileSync(join(dir, "keep.js"), "localStorage.setItem('k', 'v');\n"));
  test.assert(sectionOf(storage, "bridge only").some((p) => /keep\.js:1 localStorage/.test(p)), "direct storage is caught");
  // The clean app is a minified build now (Bureaucracy Meme 1.1.0), whose
  // version constant has no name left; the fault is a client file that names one.
  const version = faulty("version", (dir) => writeFileSync(join(dir, "config.js"), 'export const VERSION = "0.9.0";\n'));
  test.assert(sectionOf(version, "versions").some((p) => /connects as version 0\.9\.0/.test(p)), "a client version that differs from the manifest is caught");
  const sampleHome = ["", "Users", "someone", "notes"].join("/");
  const secret = faulty("secret", (dir) => writeFileSync(join(dir, "config.js"), `export const key = "sk-ant-${"a".repeat(24)}";\nconst home = ${JSON.stringify(sampleHome)};\n`));
  test.assert(sectionOf(secret, "safe to publish").some((p) => /Anthropic API key/.test(p)) && sectionOf(secret, "safe to publish").some((p) => /local user home path/.test(p)), "a key and a local path are caught before publishing");

  // The command: 0 clean, 1 refused, 2 usage.
  const cli = (args) => spawnSync(process.execPath, [join(root, "packages/ais6-app/bin/ais6-app.mjs"), ...args], { encoding: "utf8" });
  const ok = cli(["check", clean]);
  const bad = cli(["check", join(scratch, "secret")]);
  const usage = cli(["frobnicate"]);
  test.assert(ok.status === 0 && /passes every check/.test(ok.stdout) && bad.status === 1 && /^NO {2}safe to publish/m.test(bad.stdout) && usage.status === 2,
    `the command exits 0 for a clean app, 1 with NO lines for a faulty one, 2 for a usage error (${ok.status}, ${bad.status}, ${usage.status})`);

  // `ais6-app create`: a new app passes the desk's checks before anyone edits it.
  const made = createApp(join(scratch, "word-count"), { name: "Word Count", nameZh: "字数便条", author: "Test", year: 2026 });
  const fresh = runCheck(made.dir);
  test.assert(fresh.ok && fresh.sections.every((entry) => !(entry.warnings || []).length),
    `a new app from the template passes every check with no warning${fresh.ok ? "" : `: ${fresh.sections.flatMap((entry) => entry.problems).join("; ")}`}`);
  const leftover = made.files.filter((file) => !/^public\/(ais6-bridge\.js|kit\.css)$/.test(file) && /__[A-Z_]+__/.test(readSource(join(made.dir, file), "utf8")));
  const newManifest = JSON.parse(readSource(join(made.dir, "public/app.manifest.json"), "utf8"));
  test.assert(leftover.length === 0 && made.files.includes(".gitignore") && newManifest.id === "word-count" && newManifest.windows[0].window === "wordCount" && newManifest.strings.zh.app_title === "字数便条"
    && /APP_ID = "wordCount"/.test(readSource(join(made.dir, "src/bridge/bridge.ts"), "utf8")),
    `the template is filled with the app's id, window name and titles${leftover.length ? ` (placeholders left in ${leftover.join(", ")})` : ""}`);
  const kitSame = ["ais6-bridge.js", "kit.css"].every((file) => readSource(join(made.dir, "public", file), "utf8") === readSource(join(root, "packages/app-kit", file), "utf8"));
  test.assert(kitSame, "the template's kit files are the kit's own, byte for byte");
  let refusedId = "";
  let refusedFull = "";
  try { createApp(join(scratch, "Bad_Name")); } catch (error) { refusedId = error.message; }
  try { createApp(made.dir); } catch (error) { refusedFull = error.message; }
  test.assert(/not an app id/.test(refusedId) && /not empty/.test(refusedFull), "create refuses an id a desk would refuse and a folder that is not empty");
  const shipped = JSON.parse(readSource(join(root, "packages/ais6-app/package.json"), "utf8")).files;
  test.assert(shipped.includes("template") && shipped.includes("skill"), "the npm package ships the template and the agent skill");

  // The agent skill (create-ais6-app) states the rules the checker enforces.
  const skill = readSource(join(root, "packages/ais6-app/skill/SKILL.md"), "utf8");
  const front = /^---\nname: ([a-z0-9-]+)\ndescription: (.+)\n---\n/.exec(skill);
  test.assert(front?.[1] === "create-ais6-app" && front[2].length <= 1024, "the skill has a name and a description an agent harness can read");
  const unnamed = CAPABILITIES.filter((cap) => !skill.includes(`\`${cap}\``));
  test.assert(unnamed.length === 0, `the skill lists the checker's closed capability set${unnamed.length ? ` (missing ${unnamed.join(", ")})` : ""}`);
  const printed = cli(["skill"]);
  test.assert(printed.status === 0 && printed.stdout === skill, "ais6-app skill prints the skill as shipped");
  // `ais6-app install` (plan step 6): build/check/send, and no confirm. The
  // command is run against a pinned tree with a dead desk, so the checks and
  // the zip happen for real and only the network hop is refused.
  const pkg = JSON.parse(readSource(join(root, "packages/ais6-app/package.json"), "utf8"));
  test.assert(pkg.version === "0.4.0" && pkg.exports["./install"] === "./src/install.mjs", "the package is 0.4.0 and exports its installer");
  const installSource = readSource(join(root, "packages/ais6-app/src/install.mjs"), "utf8");
  test.assertIncludes(installSource, "/api/apps/install", "the installer posts to the staging route");
  test.assert(!installSource.includes("/api/apps/install/confirm"), "the installer never confirms: the writer approves in the desk");
  const deadDesk = cli(["install", clean, "--desk", "http://127.0.0.1:9"]);
  test.assert(deadDesk.status === 1 && /^NO  /m.test(deadDesk.stderr) && /could not reach the desk/.test(deadDesk.stderr),
    `ais6-app install checks and then reports the unreachable desk (${deadDesk.status})`);
  const served = join(root, "site/sdk/SKILL.md");
  test.assert(sourceExists(served) && readSource(served, "utf8") === skill && /\/sdk\/SKILL\.md\)/.test(readSource(join(root, "site/sdk/llms.txt"), "utf8")),
    "the site serves the same skill at /sdk/SKILL.md and llms.txt lists it");
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

test.finish();
