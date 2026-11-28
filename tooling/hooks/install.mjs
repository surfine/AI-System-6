#!/usr/bin/env node
// Prints how to enable the local pre-push gate; `--check` reports whether it
// is active. It never changes git configuration: the owner runs the command.
import { spawnSync } from "node:child_process";
import { accessSync, constants } from "node:fs";

const COMMAND = "git config core.hooksPath .githooks";
const current = spawnSync("git", ["config", "--get", "core.hooksPath"], { encoding: "utf8" }).stdout.trim();

if (process.argv.includes("--check")) {
  let executable = true;
  try { accessSync(".githooks/pre-push", constants.X_OK); } catch { executable = false; }
  const active = current === ".githooks" && executable;
  console.log(active
    ? "pre-push gate: active (core.hooksPath = .githooks)"
    : `pre-push gate: NOT active (core.hooksPath = ${current || "unset"}${executable ? "" : ", .githooks/pre-push not executable"})`);
  process.exit(active ? 0 : 1);
}

console.log(`To enable the pre-push gate, run once from any worktree of this repository:

  ${COMMAND}

What it changes: one line in the shared .git/config ([core] hooksPath = .githooks).
Every worktree then runs .githooks/pre-push before \`git push\`: verify:changed
against the pushed range, then typecheck:desk. Hooks in .git/hooks stop running
while hooksPath is set. Undo with: git config --unset core.hooksPath
Current value: ${current || "unset"}`);
