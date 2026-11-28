// node tooling/apps/snapshot.mjs <id> --from <source dir> --out <empty dir>
//
// Builds the curated tree an app's public repository starts from (plan
// section 7, step 1B.3–1B.4, owner decision 7): copies only the paths named in
// snapshot-lists.json, then scans the copy. Nothing is published here; a push
// is a separate, deliberate step.
//
// Scans, all of which must be clean (or accepted by name in the list):
//   - forbidden paths, credential shapes and sensitive details (the release
//     library and internal/agents/pii-patterns.json);
//   - the app's forbidden strings (pointers into this repository or the
//     author's working files);
//   - the app's private scan, when it has one: a script that stays in this
//     repository because its word list is itself private. Its output goes to
//     a log beside the snapshot, never to the terminal.
//
// Before any scan, every README at the snapshot's root must show the app
// running in the desk: at least one image under screenshots/, present in the
// snapshot. `node tooling/apps/readme-shots.mjs --apps <id>` takes them
// (output/readme-shots/<id>/, copied into the source's screenshots/). A missing
// picture refuses the snapshot outright; it cannot be accepted by name.

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { readJson, root } from "./lib.mjs";
import { findForbiddenPaths, scanForCredentials, scanForSensitiveDetails, walk } from "../lib/release-safety.mjs";

const args = process.argv.slice(2);
const refuse = (message) => { console.error(`NO  apps:snapshot: ${message}`); process.exit(1); };
const option = (name) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : ""; };

const id = args[0];
const list = readJson(join(root, "tooling", "apps", "snapshot-lists.json"))[id];
if (!list) refuse(`no snapshot list for "${id || ""}"`);
const from = resolve(option("--from") || "");
const out = resolve(option("--out") || "");
if (!option("--from") || !existsSync(from)) refuse("give --from <source dir>");
if (!option("--out")) refuse("give --out <dir>");
if (existsSync(out) && readdirSync(out).length) refuse(`${out} is not empty`);
mkdirSync(out, { recursive: true });

const missing = list.include.filter((path) => !existsSync(join(from, path)));
if (missing.length) refuse(`the source lacks ${missing.join(", ")}`);
for (const path of list.include) {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  cpSync(join(from, path), join(out, path), { recursive: true, filter: (source) => !/(^|\/)\.(?!gitignore$)[^/]+$/.test(source.slice(from.length)) });
}

const readmes = readdirSync(out).filter((name) => /^README(\.[\w-]+)?\.md$/.test(name));
if (!readmes.includes("README.md")) refuse("the snapshot has no README.md");
for (const readme of readmes) {
  const shown = [...readFileSync(join(out, readme), "utf8").matchAll(/(?:src="|\]\()(screenshots\/[^")\s]+)/g)].map((match) => match[1]);
  if (shown.length === 0) refuse(`${readme} shows no screenshot of the app running in the desk; run node tooling/apps/readme-shots.mjs --apps ${id} and copy output/readme-shots/${id}/ into its screenshots/`);
  const absent = shown.filter((path) => !existsSync(join(out, path)));
  if (absent.length) refuse(`${readme} shows ${absent.join(", ")}, which the snapshot lacks (is screenshots in the include list?)`);
}

const files = await walk(out);
const findings = [...findForbiddenPaths(files)];
const exposure = () => "public repository";
findings.push(...(await scanForCredentials(out, files, exposure)).findings);
findings.push(...(await scanForSensitiveDetails(out, files, exposure)).findings);

const textFile = (path) => ![".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico"].includes(extname(path).toLowerCase());
for (const path of files.filter(textFile)) {
  const lines = readFileSync(join(out, path), "utf8").split("\n");
  lines.forEach((line, index) => {
    for (const needle of list.forbiddenStrings || []) {
      if (line.includes(needle)) findings.push(`${path}:${index + 1} names ${needle}`);
    }
  });
}

let privateLog = "";
if (list.privateScan) {
  privateLog = `${out}.private-scan.log`;
  let output = "";
  let failed = false;
  try {
    output = execFileSync("bash", [join(root, list.privateScan), out], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    failed = true;
    output = `${error.stdout || ""}${error.stderr || ""}`;
  }
  writeFileSync(privateLog, output);
  if (failed) findings.push(`the private scan (${list.privateScan}) reported hits; read ${privateLog}`);
}

// Findings the list accepts, word for word, each with its reason: an archive
// that is the source a GPL binary must travel with is the usual one. Nothing
// is accepted by pattern, and an accepted line that no longer occurs fails,
// so the list cannot outlive what it excused.
const accepted = list.accepted || [];
const stale = accepted.filter((entry) => !findings.includes(entry.finding));
if (stale.length) refuse(`accepted finding(s) no longer occur: ${stale.map((entry) => entry.finding).join("; ")}`);
const acceptedFindings = new Set(accepted.map((entry) => entry.finding));
const excused = findings.filter((finding) => acceptedFindings.has(finding));
excused.forEach((finding) => console.log(`--  accepted: ${finding} (${accepted.find((entry) => entry.finding === finding).reason})`));
findings.splice(0, findings.length, ...findings.filter((finding) => !acceptedFindings.has(finding)));

const bytes = files.reduce((sum, path) => sum + statSync(join(out, path)).size, 0);
if (findings.length) {
  findings.slice(0, 40).forEach((finding) => console.error(`NO  ${finding}`));
  refuse(`${findings.length} finding(s); ${out} must not be published`);
}
console.log(`OK  ${id} snapshot: ${files.length} files, ${bytes} bytes, scans clean${privateLog ? ` (private scan log: ${privateLog})` : ""}`);
