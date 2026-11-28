#!/usr/bin/env node

/**
 * Deploy the hosted desk between releases, from a commit, without a release.
 *
 * A release needs a clean main, and a long migration can keep main's working
 * tree busy for weeks. This is the sanctioned way around that, not past the
 * gates: it never reads the working tree it is started from. It checks the
 * commit out into a clean worktree of its own, gives that tree the
 * machine-local files a release tree gets, stamps a new build so changed
 * files leave the immutable cache, and then runs the ordinary gated deploy
 * (tooling/deploy-pages.mjs: verify:release, the leak gates, the Worker, the
 * Pages project, the live check) inside it.
 *
 *   npm run deploy:direct                    deploy main's last commit
 *   npm run deploy:direct -- --commit <rev>  deploy another commit
 *   npm run deploy:direct -- --dry-run       every gate, publish nothing
 *   npm run deploy:direct -- --help          this text; nothing runs
 *
 * What it does not do: build or publish the Mac app, tag a release, change
 * the version, write release notes, or deploy the site (site/sdk has its own
 * note in the runbook). The stamp it commits lives on the branch
 * deploy/<build>; merge that commit into main afterwards so the next stamp is
 * higher than this one.
 *
 * Contract: tests/features/release-pipeline-build-once.test.mjs
 */

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIVE_VERSION_URL = process.env.AI_SYSTEM6_LIVE_VERSION_URL || "https://system6.aaronlau.me/api/version";

// Generated evidence a release checkout already holds and git does not carry
// (the icon-family contract reads it).
const EXTRA_LOCAL_PATHS = Object.freeze(["internal/evidence/drafts/era-icons/"]);

export const USAGE = `Usage: npm run deploy:direct -- [options]

Deploys the hosted desk from a commit without a release. The commit is checked
out into a clean worktree, stamped with a new build, and deployed by the
ordinary gated deploy (verify:release must pass; the one contract not run is
the branch ledger, integration-state, which is a release-preparation gate).
The working tree this is started from is never read, so it may be dirty.

  --commit <rev>   the commit to deploy (default: main)
  --dry-run        run every gate, publish nothing
  -h, --help       show this and exit

Afterwards merge the stamp commit (branch deploy/<build>) into main.
`;

/** YYYYMMDD of a date in local time: the stamp is a calendar day, not UTC. */
export function stampDay(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

/**
 * The next build stamp: today's day and the first number no known stamp of
 * today already uses. `known` is every stamp that might be in a browser's
 * immutable cache: the commit's own and the live desk's.
 */
export function nextBuildStamp(known, date = new Date()) {
  const day = stampDay(date);
  let highest = 0;
  for (const stamp of known) {
    const match = /^(\d{8})\.(\d+)$/.exec(String(stamp || ""));
    if (!match) continue;
    if (match[1] > day) throw new Error(`build ${stamp} is dated after today (${day}); check this machine's clock`);
    if (match[1] === day) highest = Math.max(highest, Number(match[2]));
  }
  return `${day}.${highest + 1}`;
}

/** Parse the command line; an unknown option stops everything. */
export function parseArguments(args) {
  const options = { commit: "main", dryRun: false, help: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--commit") {
      const value = args[index + 1];
      if (!value || value.startsWith("-")) throw new Error("--commit needs a revision");
      options.commit = value;
      index += 1;
    } else throw new Error(`Unknown option: ${arg}`);
  }
  return options;
}

function run(command, args, { cwd = repositoryRoot, capture = false, env = process.env } = {}) {
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8", stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit" });
  if (result.error) throw result.error;
  return result;
}

function must(command, args, what, options = {}) {
  const result = run(command, args, options);
  if (result.status !== 0) {
    if (options.capture) process.stderr.write(`${result.stdout || ""}${result.stderr || ""}`);
    throw new Error(what);
  }
  return String(result.stdout || "").trim();
}

async function liveBuild() {
  try {
    const response = await fetch(LIVE_VERSION_URL, { headers: { Accept: "application/json" } });
    return response.ok ? String((await response.json()).build || "") : "";
  } catch {
    return "";
  }
}

async function main() {
  let options;
  try {
    options = parseArguments(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\nNothing was run.\n\n${USAGE}`);
    process.exit(2);
  }
  if (options.help) {
    process.stdout.write(USAGE);
    return;
  }

  const commit = must("git", ["rev-parse", "--verify", `${options.commit}^{commit}`], `${options.commit} is not a commit.`, { capture: true });
  const committedBuild = JSON.parse(must("git", ["show", `${commit}:build-info.json`], "the commit has no build-info.json.", { capture: true })).build;
  const live = await liveBuild();
  const build = nextBuildStamp([committedBuild, live]);
  const branch = `deploy/${build}`;
  const worktree = path.join(repositoryRoot, ".claude", "worktrees", `deploy-${build}`);
  console.log(`Direct deploy of ${commit.slice(0, 12)} as build ${build} (commit carries ${committedBuild}; live is ${live || "unknown"})`);
  if (existsSync(worktree)) throw new Error(`${worktree} already exists. Remove it (git worktree remove) or wait for the deploy using it.`);

  must("git", ["worktree", "add", "-q", worktree, "-b", branch, commit], `could not create the worktree for ${branch}.`);
  must("git", ["submodule", "update", "--init", "-q"], "the submodules could not be checked out.", { cwd: worktree });
  if (!existsSync(path.join(worktree, "node_modules"))) symlinkSync(path.join(repositoryRoot, "node_modules"), path.join(worktree, "node_modules"));

  // The files a release tree is given because git does not carry them.
  const { REQUIRED_LOCAL_RELEASE_PATHS } = await import("./release-preflight.mjs");
  const missing = [];
  for (const relative of [...REQUIRED_LOCAL_RELEASE_PATHS, ...EXTRA_LOCAL_PATHS]) {
    const source = path.join(repositoryRoot, relative);
    if (!existsSync(source)) { missing.push(relative); continue; }
    const target = path.join(worktree, relative);
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(source, target, { recursive: true });
  }
  if (missing.length) throw new Error(`this checkout lacks machine-local release files: ${missing.join(", ")}`);

  // The stamp, and everything generated from it.
  const buildInfoPath = path.join(worktree, "build-info.json");
  const buildInfo = JSON.parse(readFileSync(buildInfoPath, "utf8"));
  buildInfo.build = build;
  writeFileSync(buildInfoPath, `${JSON.stringify(buildInfo, null, 2)}\n`);
  must(process.execPath, ["tooling/build-app-bundle.mjs"], "the app bundle did not build.", { cwd: worktree, capture: true });
  must(process.execPath, ["tooling/verify-floppy-budget.mjs"], "the floppy budget gate failed.", { cwd: worktree, capture: true });
  must("git", ["add", "-A"], "could not stage the stamp.", { cwd: worktree });
  must("git", ["commit", "-q", "-m", `Build stamp ${build} for a direct deploy of ${commit.slice(0, 12)}`], "could not commit the stamp.", { cwd: worktree });
  const stampCommit = must("git", ["rev-parse", "HEAD"], "could not read the stamp commit.", { cwd: worktree, capture: true });

  // One named exemption (the branch ledger; see tooling/verify-features.mjs),
  // and fewer parallel contracts than a release uses: this runs beside other
  // work on the same machine, where the timing contracts are the first to
  // fail for a reason that is not the code.
  const deploy = run(process.execPath, ["tooling/deploy-pages.mjs", ...(options.dryRun ? ["--dry-run"] : [])], {
    cwd: worktree,
    env: { ...process.env, AI_SYSTEM6_DIRECT_DEPLOY: "1", AI_SYSTEM6_TEST_JOBS: process.env.AI_SYSTEM6_TEST_JOBS || "4" },
  });
  console.log(`\nStamp commit ${stampCommit.slice(0, 12)} is on ${branch} (worktree ${path.relative(repositoryRoot, worktree)}).`);
  if (deploy.status !== 0) {
    console.error("The deploy did not finish; nothing above says it published. Fix the cause and run it again in that worktree, or remove the worktree and the branch.");
    process.exit(deploy.status || 1);
  }
  console.log(options.dryRun
    ? "Dry run: nothing was published. Remove the worktree and the branch if you do not deploy from them."
    : `Published. Merge ${branch} into main so the next stamp is higher: git merge --ff-only ${branch} (or cherry-pick ${stampCommit.slice(0, 12)}).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`\nDirect deploy stopped: ${error.message}`);
    process.exit(1);
  });
}
