// Every source file under apps/desktop/app/ must be reachable.
//
// The trap this closes: a file that is in NEITHER `appModulePaths` NOR
// `lazyRuntimePaths` is invisible to every existing gate. `lazy-module-reachable`
// only iterates the lazy list, so it cannot see a file that is in no list at all.
// `verify:floppy` only measures what the bundle contains. And a feature contract
// stays green over such a file, because the contracts `vm.runInContext` the
// source directly rather than the shipped bundle.
//
// That combination shipped `app/core/clio-project.js`: 277 lines with a passing
// 30-assertion contract, and zero bytes of it in app.bundle.js. The product had
// no ClioProject at all while the board said otherwise.
//
// So this gate does not ask "is it lazy or eager" — it asks "does anything name
// it". A file reached some other way (a Worker URL, a tooling script) is fine,
// but it has to be declared here with the reason, so an orphan is always a
// stated choice instead of an accident.

import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { coreFiles, appModulePaths, lazyRuntimePaths, appRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { SHARED_DISKS } from "../../tooling/lib/project-disk-integrity.mjs";
import { headScripts } from "../../tooling/lib/head-scripts.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("orphan-sources");

// Files that ship no bytes through a manifest, each with the reason it is
// reachable anyway. Adding a row here is a decision; leaving one out is a bug.
const DECLARED_UNBUNDLED = {
  "app/windows/windows/quick-draft/model.js":
    "Quick Draft's handoff model, an empty module (`export {}`) kept beside window.ts as the place its pure half goes; no window imports it yet, so it builds into nothing. draft-desk-boundaries reads it as text with window.ts. It came over from packages/desk-islands in D7, where no gate looked at it.",
  "app/data/iphone-17e-demo-corpus.js":
    "Evaluation fixture (app/data/iphone-17e-demo-corpus.ts) read only by tooling/eval-mingming-outline.mjs and its feature test. Never loaded by the app; it sits under app/data/ for historical reasons.",
  "app/shared/rule-packages.js":
    "文思泉涌's rule-package interface (CONTRACTS「规则包」), pure and Node-requireable like blog-rag-runtime.ts beside it (app/shared/rule-packages.ts): the desk server's /check route (P2) will require it, and the desk loads it through ensureLazySystemModule when the checks panel opens (P2). Nothing loads it until then, so a manifest row would spend floppy bytes on a module no window reaches yet.",
  "app/content/shared-disks-panel.js":
    "The window and its list for the demonstration project disks. tooling/build-shared-project-disks.mjs appends this file (app/content/shared-disks-panel.ts) to app/content/shared-project-disks-index.ts, so the panel ships inside the generated list module the folder already fetches — reachable without a manifest row, and deliberately not in the boot bundle (it would spend floppy bytes on a window most boots never open).",
};

const listed = new Set(
  [...coreFiles, ...appModulePaths, ...lazyRuntimePaths, ...appRuntimePaths].map((p) => p.split("?")[0])
);

// A loader may also name a file by string literal; those count as reachable.
const loaderText = read("app/core/config.js") + read("index.html");
for (const match of loaderText.matchAll(/["'](app\/[\w./-]+\.js)(\?[^"']*)?["']/g)) listed.add(match[1]);

// The head scripts index.html runs before the bundle are compiled one by one
// from their .ts sources (tooling/lib/head-scripts.mjs); that list names them.
for (const { source } of headScripts) listed.add(source.replace(/\.ts$/, ".js"));

// A window module (app/windows, D7) is reached through the imports of a
// window entry the manifest names (or a lazy feature entry that mounts it):
// the entry and what it imports build as one.
const windowQueue = [...listed].filter((p) => p.startsWith("app/windows/") || p.startsWith("app/features/"));
while (windowQueue.length) {
  const name = windowQueue.pop();
  const base = join("apps/desktop", name.replace(/\.js$/, ""));
  const file = [".ts", ".tsx"].map((ext) => base + ext).find((f) => existsSync(f));
  if (!file) continue;
  for (const m of readFileSync(file, "utf8").matchAll(/^(?:import|export)\s[^;]*?\sfrom\s*["'](\.[^"']+)["']/gm)) {
    const target = normalize(join(dirname(file), m[1])).replace("apps/desktop/", "").replace(/\.tsx?$/, ".js");
    if (!target.startsWith("app/windows/") || listed.has(target)) continue;
    listed.add(target);
    windowQueue.push(target);
  }
}

// Desk modules are .ts beside the manifest's .js names; a .ts file stands for its module name.
const sources = [...new Set(globSync("apps/desktop/app/**/*.{js,ts,tsx}")
  .filter((p) => !p.endsWith(".d.ts"))
  .map((p) => p.replace("apps/desktop/", "").replace(/\.tsx?$/, ".js")))]
  .filter((p) => !p.startsWith("app/vendor/"))
  .sort();

test.assert(sources.length > 100, `the scan found the app tree (${sources.length} files)`);

const orphans = sources.filter((p) => !listed.has(p) && !DECLARED_UNBUNDLED[p]);
test.assert(
  orphans.length === 0,
  orphans.length === 0
    ? "every source file is named by a manifest, a loader, or the declared-unbundled list"
    : `unreachable source file(s) with no declared reason: ${orphans.join(", ")}`
);

// The published shared disks are one module per route. They are named by the
// derived list above rather than by any literal loader string, so this is where
// a route that reached SHARED_DISKS but never reached the manifest is caught.
for (const { route } of SHARED_DISKS) {
  test.assert(
    listed.has(`app/content/shared-disks/${route}.js`),
    `the ${route} shared-disk module is named by lazyRuntimePaths, so gates cover it`,
  );
}

// The declared list must stay honest in both directions: a file that has since
// been wired into a manifest should lose its row here rather than accumulate.
for (const [path, reason] of Object.entries(DECLARED_UNBUNDLED)) {
  test.assert(sources.includes(path), `declared-unbundled ${path} still exists`);
  test.assert(reason.length > 40, `declared-unbundled ${path} states a real reason`);
  test.assert(
    !listed.has(path),
    `declared-unbundled ${path} is still genuinely unnamed (remove its row once a manifest names it)`
  );
}

test.finish();
