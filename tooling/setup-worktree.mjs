// One command for a fresh worktree (P055): what git gives you is not what a
// build needs. This fills the gaps every parallel lane hit:
//
//   1. the submodules (vendor/system.css-reference,
//      internal/vendor/SwiftStreamingMarkdown) arrive empty until they are
//      initialised (`git submodule status` shows "-");
//   2. apps/desktop/app/vendor/markmap/*.js is gitignored, so the vendored
//      markmap bundles exist only where they were copied by hand — the script
//      copies them from the main checkout.
//
//   node tooling/setup-worktree.mjs
//
// Everything else a worktree needs is ordinary: npm install, and the embed
// vendor, which the deploy staging (tooling/build-embed-assets.mjs) lays
// down when a build asks for it.
import { sourceExists } from "./lib/desk-source.mjs";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(import.meta.url), "..", "..");
const run = (command, args) => execFileSync(command, args, { cwd: root, encoding: "utf8" }).trim();

const commonDir = run("git", ["rev-parse", "--git-common-dir"]);
const mainCheckout = resolve(root, commonDir, "..");
if (resolve(mainCheckout) === resolve(root)) {
  console.log("This is the main checkout; nothing to copy from. Run me inside a linked worktree.");
}

const submoduleStatus = run("git", ["submodule", "status"]);
const pendingSubmodules = submoduleStatus
  .split("\n")
  .filter((line) => line.startsWith("-"))
  .map((line) => line.slice(1).trim().split(" ")[1]);
if (pendingSubmodules.length) {
  run("git", ["submodule", "update", "--init", ...pendingSubmodules]);
  console.log(`submodules initialised: ${pendingSubmodules.join(", ")}`);
} else {
  console.log("submodules: already initialised");
}

const markmapSource = join(mainCheckout, "apps", "desktop", "app", "vendor", "markmap");
const markmapTarget = join(root, "apps", "desktop", "app", "vendor", "markmap");
const names = sourceExists(markmapSource) ? readdirSync(markmapSource).filter((name) => name.endsWith(".js")) : [];
if (!names.length) {
  console.error(`NO  no markmap bundles to copy from ${markmapSource}`);
  process.exitCode = 1;
} else {
  mkdirSync(markmapTarget, { recursive: true });
  for (const name of names) copyFileSync(join(markmapSource, name), join(markmapTarget, name));
  console.log(`apps/desktop/app/vendor/markmap: copied ${names.join(", ")}`);
}
console.log("Remaining, as usual: npm install in the worktree; embed vendor stages at deploy time.");
