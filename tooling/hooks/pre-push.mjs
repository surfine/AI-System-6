#!/usr/bin/env node
// Pre-push hint. Cloud CI is the gate: this hook prints the change-scoped plan
// CI will run for the pushed ranges and blocks only on whitespace errors, so a
// push costs seconds instead of a rebuild. The full answer arrives on the pull
// request (`.github/workflows/ci.yml`), never in the push.
//
// As a git hook: `.githooks/pre-push <remote> <url>` pipes git's ref lines
// (`<local ref> <local sha> <remote ref> <remote sha>`) on stdin.
// By hand: `npm run gate:push -- --base <ref>` prints the same plan without
// pushing.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const ZERO = /^0+$/;
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

function git(args) {
  const out = spawnSync("git", args, { encoding: "utf8" });
  return out.status === 0 ? out.stdout.trim() : "";
}

function remoteDefaultBranch(remote) {
  return remote ? git(["symbolic-ref", "--quiet", `refs/remotes/${remote}/HEAD`]) : "";
}

/** Parses git's stdin into the list of ranges to describe (one per pushed branch). */
export function planPush(lines, remote, resolve = { remoteDefaultBranch, git }) {
  const plan = [];
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 4) continue;
    const [localRef, localSha, remoteRef, remoteSha] = parts;
    if (ZERO.test(localSha)) { plan.push({ ref: remoteRef, skip: "branch deletion" }); continue; }
    if (!localRef.startsWith("refs/heads/") && !remoteRef.startsWith("refs/heads/")) {
      plan.push({ ref: remoteRef, skip: localRef.startsWith("refs/tags/") ? "tag" : "not a branch" });
      continue;
    }
    let base = remoteSha;
    if (ZERO.test(remoteSha)) {
      // The remote's default branch first, then origin/main. A curated snapshot
      // remote can share no history with the branch, so both may come back empty.
      const candidates = [...new Set([resolve.remoteDefaultBranch(remote), "origin/main"].filter(Boolean))];
      base = "";
      for (const candidate of candidates) {
        base = resolve.git(["merge-base", localSha, candidate]);
        if (base) break;
      }
      if (!base) { plan.push({ ref: remoteRef, error: `new branch: no merge-base with ${candidates.join(" or ")}` }); continue; }
    }
    plan.push({ ref: remoteRef, base, sha: localSha });
  }
  return plan;
}

const results = [];

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main();

function main() {
  const argv = process.argv.slice(2);
  const baseFlag = argv.indexOf("--base");
  let plan;
  if (baseFlag !== -1) {
    const base = argv[baseFlag + 1];
    if (!base) { console.error("gate:push: --base needs a ref"); process.exit(2); }
    plan = [{ ref: "(no push)", base, sha: "HEAD" }];
  } else {
    const stdin = process.stdin.isTTY ? "" : readFileSync(0, "utf8");
    plan = planPush(stdin.split("\n").filter(Boolean), argv[0]);
  }

  let failed = false;
  for (const item of plan) {
    if (item.skip) { results.push(`SKIP  ${item.ref}  (${item.skip})`); continue; }
    if (item.error) { results.push(`NOTE  ${item.ref}  (${item.error}; CI computes its own base)`); continue; }

    // Whitespace is the one thing a push can still be refused for: it is
    // exact, local, and cheaper to fix before the branch exists remotely.
    const whitespace = spawnSync("git", ["diff", "--check", `${item.base}..${item.sha}`], {
      stdio: ["ignore", "inherit", "inherit"],
    });
    results.push(`${whitespace.status === 0 ? "PASS" : "FAIL"}  whitespace  ${item.base.slice(0, 12)}..${item.sha.slice(0, 12)} for ${item.ref}`);
    if (whitespace.status !== 0) failed = true;

    // The plan is a description, never a gate: CI re-reads the same ownership
    // map and runs what it selects, including the browser specs a diff names.
    console.log(`\nchange-scoped gates for ${item.ref} (${item.base.slice(0, 12)}..${item.sha.slice(0, 12)}):`);
    const described = spawnSync(npm, ["run", "verify:changed", "--", "--base", item.base, "--plan"], {
      stdio: ["ignore", "inherit", "inherit"],
    });
    if (described.status !== 0) {
      results.push(`NOTE  plan unavailable for ${item.ref} (verify:changed exited ${described.status ?? described.signal}); CI still runs it`);
    }
  }

  console.log("\npre-push hint:");
  for (const line of results) console.log(`  ${line}`);
  if (!results.length) console.log("  nothing to describe");
  if (failed) {
    console.log("  push blocked on whitespace only. Fix it, or `git push --no-verify` in an emergency.");
    process.exit(1);
  }
  console.log("  push allowed; the pull request check is the gate.");
  process.exit(0);
}
