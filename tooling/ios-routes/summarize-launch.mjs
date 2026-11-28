// Medians of the LaunchMetrics records (one launch = the last line written by its pid).
// Usage: node tooling/ios-routes/summarize-launch.mjs launch-metrics.ndjson
import fs from "node:fs";
const lines = fs.readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const byPid = new Map();
for (const r of lines) byPid.set(`${r.pid}:${Math.floor(r.at)}`, { ...(byPid.get(`${r.pid}:${Math.floor(r.at)}`) || {}), ...r });
const runs = [...byPid.values()];
const median = (xs) => { const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const range = (xs) => { const v = xs.filter(Number.isFinite); return v.length ? `${Math.min(...v).toFixed(1)}–${Math.max(...v).toFixed(1)}` : "-"; };
const row = (name, pick) => { const xs = runs.map(pick); console.log(`${name.padEnd(40)} median ${median(xs)?.toFixed(1) ?? "-"}  (${range(xs)}, n=${xs.filter(Number.isFinite).length})`); };
console.log(`${runs.length} launches`);
row("process start → desk didFinish (ms)", (r) => r.deskFinishedMs);
row("process start → desk ready (ms)", (r) => r.deskReadyMs);
row("in-process server ready (page ms)", (r) => r.page?.routesReadyMs);
row("app footprint at didFinish (MB)", (r) => r.footprintAtFinishMB);
row("app footprint at desk ready (MB)", (r) => r.footprintAtReadyMB);
row("first input delay (ms)", (r) => r.firstInput?.delayMs);
row("first input duration (ms)", (r) => r.firstInput?.durationMs);
row("app footprint after first input (MB)", (r) => r.firstInput?.footprintMB);
console.log(JSON.stringify(runs));
