#!/usr/bin/env node
// P1c census: how far the desk is from whole-desk strict checkJs.
//
// Reads apps/desktop/tsconfig.json (the runtime manifest in order), writes a
// sibling config with `checkJs: true`, runs tsc, and records the totals by
// error code, directory and file. The output is the burn-down baseline for
// internal/plans/STACK-P1C-CENSUS.md; this script never edits the desk.
//
//   node tooling/checkjs-census.mjs            # measure, write evidence, exit 0
//   node tooling/checkjs-census.mjs --check    # exit 1 unless zero errors
//   node tooling/checkjs-census.mjs --json     # print the JSON only

import { readSource } from "./lib/desk-source.mjs";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const desk = join(root, "apps/desktop");
const configPath = join(desk, "tsconfig.checkjs-census.json");
const evidenceDir = join(root, "internal/evidence/p1c");
const checkOnly = process.argv.includes("--check");
const jsonOnly = process.argv.includes("--json");

const base = JSON.parse(readSource(join(desk, "tsconfig.json"), "utf8"));
const config = {
  ...base,
  compilerOptions: { ...base.compilerOptions, checkJs: true },
};
writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

/** @type {{ total: number, byCode: Record<string, number>, byDir: Record<string, number>, files: Array<{ file: string, errors: number, codes: Record<string, number> }> }} */
const census = { total: 0, byCode: {}, byDir: {}, files: [] };
let output = "";
try {
  const tsc = join(root, "node_modules/.bin/tsc");
  try {
    output = execFileSync(tsc, ["-p", configPath, "--noEmit", "--pretty", "false"], {
      cwd: desk,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (error) {
    output = String(error.stdout || "");
  }
} finally {
  rmSync(configPath, { force: true });
}

/** @type {Map<string, { errors: number, codes: Record<string, number> }>} */
const files = new Map();
for (const line of output.split("\n")) {
  const match = line.match(/^(.+?)\((\d+),(\d+)\): error (TS\d+):/);
  if (!match) continue;
  const file = match[1];
  const code = match[4];
  census.total += 1;
  census.byCode[code] = (census.byCode[code] || 0) + 1;
  const dir = file.startsWith("app/") && file.slice(4).includes("/")
    ? `app/${file.slice(4).split("/")[0]}`
    : file.split("/")[0];
  census.byDir[dir] = (census.byDir[dir] || 0) + 1;
  const entry = files.get(file) || { errors: 0, codes: {} };
  entry.errors += 1;
  entry.codes[code] = (entry.codes[code] || 0) + 1;
  files.set(file, entry);
}
census.files = [...files.entries()]
  .map(([file, value]) => ({ file, ...value }))
  .sort((left, right) => right.errors - left.errors);

const report = {
  measuredAt: new Date().toISOString(),
  manifest: base.files.length,
  checkJsFiles: countOptedIn(),
  ...census,
};
mkdirSync(evidenceDir, { recursive: true });
writeFileSync(join(evidenceDir, "CENSUS.json"), `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(join(evidenceDir, "CENSUS.log"), output);

function countOptedIn() {
  let count = 0;
  for (const file of base.files) {
    try {
      if (/^\s*\/\/\s*@ts-check/m.test(readSource(join(desk, file), "utf8").split("\n").slice(0, 3).join("\n"))) count += 1;
    } catch {}
  }
  return count;
}

if (jsonOnly) {
  process.stdout.write(`${JSON.stringify(report)}\n`);
} else {
  console.log(`P1c census: ${report.total} strict error(s) across ${report.files.length} file(s); ${report.checkJsFiles}/${report.manifest} files opt in with // @ts-check.`);
  console.log("By code:", Object.entries(report.byCode).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([code, n]) => `${code}=${n}`).join(" "));
  console.log("By directory:", Object.entries(report.byDir).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([dir, n]) => `${dir}=${n}`).join(" "));
  console.log("Worst files:", report.files.slice(0, 8).map((entry) => `${entry.file}=${entry.errors}`).join(" "));
  console.log(`Evidence: ${relative(root, join(evidenceDir, "CENSUS.json"))}, ${relative(root, join(evidenceDir, "CENSUS.log"))}`);
}

if (checkOnly && report.total > 0) process.exit(1);
