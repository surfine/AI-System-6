// Median/min/max over the cold-launch runs, plus host-sampled process footprints.
// Usage: node tooling/ios-spike/summarize-sim.mjs <dir>...
import fs from "node:fs";
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const fmt = (a) => `${med(a).toFixed(1)} (min ${Math.min(...a).toFixed(1)}, max ${Math.max(...a).toFixed(1)})`;
for (const dir of process.argv.slice(2)) {
  const runs = fs.readdirSync(dir).filter((f) => /^run-\d+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")));
  console.log(`\n## ${dir}  (${runs.length} cold launches)`);
  const n = (k) => runs.map((r) => r.native[k]).filter((v) => typeof v === "number");
  console.log(`process start -> desk didFinish ms: ${fmt(n("processToDidFinishMs"))}`);
  if (n("routeBundleInjectMs").length) {
    console.log(`origin ready ms: ${fmt(n("originReadyMs"))}`);
    console.log(`route bundle inject+eval ms: ${fmt(n("routeBundleInjectMs"))}`);
    console.log(`process start -> probe done ms: ${fmt(n("processToProbeDoneMs"))}`);
    const p = (f) => runs.map(f).filter((v) => typeof v === "number");
    console.log(`first storage call (cold, lazy module eval) ms: ${fmt(p((r) => r.page.storageHealthColdMs))}`);
    console.log(`first Note Pad put (cold) ms: ${fmt(p((r) => r.page.notePadPutColdMs))}`);
    console.log(`Note Pad put/get warm: ${runs.map((r) => r.page.checks.find((c) => c.name.startsWith("Note Pad"))).map((c) => `${c.putMs}/${c.getMs}`).join(" ")}`);
    console.log(`200 KB document put ms: ${fmt(p((r) => r.page.document200kbMs.put))}  get ms: ${fmt(p((r) => r.page.document200kbMs.get))}`);
    console.log(`warm small put p50 ms: ${fmt(p((r) => r.page.warmPutMs.p50))}  p95: ${fmt(p((r) => r.page.warmPutMs.p95))}`);
    console.log(`BYOK chat -> real provider (invalid key, upstream 401) ms: ${fmt(p((r) => r.page.byokChatMs))}; statuses ${[...new Set(runs.map((r) => r.page.byokChat.status))]}`);
    console.log(`all checks pass in ${runs.filter((r) => r.page.allPass).length}/${runs.length} runs`);
  }
  console.log(`app footprint MB at didFinish: ${fmt(n("footprintAtDidFinishMB"))}`);
  const mem = fs.existsSync(`${dir}/memory.txt`) ? fs.readFileSync(`${dir}/memory.txt`, "utf8") : ""; const by = {};
  for (const m of mem.matchAll(/^\d+ (\S+) .*Footprint: (\d+) MB/gm)) (by[m[1]] ||= []).push(+m[2]);
  for (const [k, v] of Object.entries(by)) console.log(`host footprint ${k}: ${fmt(v)} MB`);
}
