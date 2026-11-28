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

import { globSync } from "node:fs";
import { coreFiles, appModulePaths, lazyRuntimePaths, appRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { SHARED_DISKS } from "../../tooling/lib/project-disk-integrity.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("orphan-sources");

// Files that ship no bytes through a manifest, each with the reason it is
// reachable anyway. Adding a row here is a decision; leaving one out is a bug.
const DECLARED_UNBUNDLED = {
  "app/data/iphone-17e-demo-corpus.js":
    "Evaluation fixture read only by tooling/eval-mingming-outline.mjs and its feature test. Never loaded by the app; it sits under app/data/ for historical reasons.",
  "app/core/endfield-grounding.js":
    "Endfield grounding core, loaded lazily through ensureLazySystemModule(\"app/core/endfield-grounding.js\", ...) from app/core/actions.js and app/core/chat-messages.js. It is not named by a createLazyModuleLoader in config.js or an index.html script tag, so the static manifest cannot list it; the runtime loader string is the only reachable path and must not be bundled.",
  "app/shared/blog-rag-runtime.js":
    "潮汐信笺's BM25 ranking runtime, shared with the desk server (apps/server/server/routes/aaron-blog.js requires it). In the browser it is loaded by app/features/extracted-apps.js (COMPANION_SCRIPTS.aaronBlog) beside the extracted reader window, host-side and never inside the frame; naming it in config.js would spend floppy bytes on a module only the reader needs.",
  "app/core/aaron-blog-grounding.js":
    "潮汐信笺 × SideAsk grounding adapter, loaded by app/features/extracted-apps.js (COMPANION_SCRIPTS.aaronBlog) when the extracted reader window opens, and registered in window.AISystem6SideAskAnchors; like the Endfield grounding core, the runtime loader string is its only path and it must not be bundled.",
  "app/shared/rule-packages.js":
    "文思泉涌's rule-package interface (CONTRACTS「规则包」), pure and Node-requireable like blog-rag-runtime.js beside it: the desk server's /check route (P2) will require it, and the desk loads it through ensureLazySystemModule when the checks panel opens (P2). Nothing loads it until then, so a manifest row would spend floppy bytes on a module no window reaches yet.",
  "app/content/shared-disks-panel.js":
    "The window and its list for the demonstration project disks. tooling/build-shared-project-disks.mjs appends this file to app/content/shared-project-disks-index.js, so the panel ships inside the generated list module the folder already fetches — reachable without a manifest row, and deliberately not in the boot bundle (it would spend floppy bytes on a window most boots never open).",
};

const listed = new Set(
  [...coreFiles, ...appModulePaths, ...lazyRuntimePaths, ...appRuntimePaths].map((p) => p.split("?")[0])
);

// A loader may also name a file by string literal; those count as reachable.
const loaderText = read("app/core/config.js") + read("index.html");
for (const match of loaderText.matchAll(/["'](app\/[\w./-]+\.js)(\?[^"']*)?["']/g)) listed.add(match[1]);

const sources = globSync("apps/desktop/app/**/*.js")
  .map((p) => p.replace("apps/desktop/", ""))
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
