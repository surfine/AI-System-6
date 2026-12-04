// One real boot of the built desk, in Chromium, on a fresh profile.
//
// The contracts run the desk's sources in Node; tsc reads its declarations.
// Neither sees the program the browser runs. On 2026-12-03 a change to how the
// boot modules were linked (c85afbdc1) left core files calling a TeachText
// name that no longer existed at runtime: tsc was clean (a global declaration
// still named it), every contract passed, and the built desk stopped at
// appReady="error" on first start. This builds the desk and runs the static
// smoke (tests/e2e/static-only-smoke.mjs: appReady === "ready", no page
// errors, the failure modes of the API) so a boot that dies is a failed gate,
// not a finding.
import { spawnSync } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const run = (command, args, env = {}) => {
  const result = spawnSync(command, args, { stdio: "inherit", env: { ...process.env, ...env } });
  return result.status ?? 1;
};

if (run(npm, ["run", "build:app"]) !== 0) {
  console.error("NO  desk boot: the desk did not build");
  process.exit(1);
}
if (run(process.execPath, ["tests/e2e/static-only-smoke.mjs"], { AISYSTEM6_STATIC_ENGINE: "chromium" }) !== 0) {
  console.error("NO  desk boot: the built desk did not reach ready in Chromium");
  process.exit(1);
}
console.log("OK  desk boot: the built desk reaches ready in Chromium");
