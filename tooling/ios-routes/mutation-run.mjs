// Mutation check for behaviour assertions: apply each mutation, run its test command, and require
// the command to FAIL (the assertion turned red); restore the file from memory afterwards (never
// git). Usage: node tooling/ios-routes/mutation-run.mjs tests/mutations/<set>.json [--only id]
// A mutation: { id, file, from, to, test: "<shell command>", expect?: "<text the failing output names>", all?: true }
// `all: true` flips every occurrence of the anchor (P076: a literal that lives
// at several sites is only honestly mutated at all of them).
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "../..");
const setPath = process.argv[2];
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const set = JSON.parse(fs.readFileSync(path.resolve(setPath), "utf8"));
const results = [];
for (const m of set.mutations) {
  if (only && m.id !== only) continue;
  const file = path.join(root, m.file);
  const original = fs.readFileSync(file, "utf8");
  const count = original.split(m.from).length - 1;
  if (m.all ? count < 1 : count !== 1) { results.push({ id: m.id, verdict: "BAD-ANCHOR", count }); continue; }
  let out = ""; let failed = false;
  try {
    fs.writeFileSync(file, m.all ? original.split(m.from).join(m.to) : original.replace(m.from, m.to));
    for (const pre of m.before || []) execSync(pre, { cwd: root, stdio: "pipe", timeout: 900000 });
    out = execSync(m.test, { cwd: root, stdio: "pipe", encoding: "utf8", timeout: 1800000 });
  } catch (error) {
    failed = true;
    out = String(error.stdout || "") + String(error.stderr || "");
  } finally {
    fs.writeFileSync(file, original);
    for (const post of m.before || []) { try { execSync(post, { cwd: root, stdio: "pipe", timeout: 900000 }); } catch {} }
  }
  const named = !m.expect || out.includes(m.expect);
  const verdict = failed && named ? "RED" : failed ? "RED-UNNAMED" : "SURVIVED";
  const red = out.split("\n").filter((l) => /^NO |FAIL|✗|error:/i.test(l)).slice(0, 3);
  results.push({ id: m.id, verdict, red });
  console.log(`${verdict.padEnd(12)} ${m.id}${red.length ? `\n             ${red.join("\n             ")}` : ""}`);
}
const bad = results.filter((r) => r.verdict !== "RED");
console.log(`\n${results.length - bad.length}/${results.length} mutations turned the suite red`);
if (process.argv.includes("--json")) fs.writeFileSync(process.argv[process.argv.indexOf("--json") + 1], JSON.stringify(results, null, 2));
process.exit(bad.length ? 1 : 0);
