import fs from "node:fs"; import path from "node:path";
import { CLASSES } from "../../platform/ios/AISystem6Shell/Routes/route-classes.mjs";
const root = path.resolve(import.meta.dirname, "../..");
const ev = path.join(root, "internal/evidence/p4-ios-spike");
const scan = JSON.parse(fs.readFileSync(path.join(ev, "route-scan.json"), "utf8"));
const load = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(ev, "route-module-load.json"), "utf8")).map((r) => [r.module.replace("routes/", ""), r]));
const ran = new Set(["native-storage.js", "cloud-credentials.js", "cloud-chat.js"]);
const mods = fs.readdirSync(path.join(root, "apps/server/server/routes")).filter((f) => f.endsWith(".js")).sort();
const missing = mods.filter((m) => !CLASSES[m]); if (missing.length) throw new Error("unclassified: " + missing);
const keysBy = {}; for (const r of scan) (keysBy[path.basename(r.module)] ||= []).push(r.route);
const count = { P: 0, N: 0, M: 0 }, keyCount = { P: 0, N: 0, M: 0 };
let md = "| Module | Route keys | Class | Native capability | Evidence | Reason |\n|---|---|---|---|---|---|\n";
for (const m of mods) { const [c, cap, why] = CLASSES[m]; const l = load[m]; const keys = keysBy[m] || [];
  count[c]++; keyCount[c] += keys.length;
  const evid = ran.has(m) ? "ran (Node vm + simulator)" : l?.loadOk ? "loads in a no-require page" : `load fails: ${l?.error || "?"}`;
  md += `| \`${m}\` | ${keys.length} | ${c} | ${cap} | ${evid} | ${why} |\n`; }
fs.writeFileSync(path.join(ev, "ROUTE-CLASSIFICATION.table.md"), md);
console.log(JSON.stringify({ modules: mods.length, routeKeys: scan.length, byModule: count, byKey: keyCount }));
