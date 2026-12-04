// The Bonsai City real-place relay the desk serves: apps/server/server/
// bonsai-osm.js (area, Overpass query and compaction, terrarium PNG decoding,
// the daily upstream ceiling), its three routes, the public-session pool and
// the User-Agent; and the pinned city page's calls to it. These assertions are
// main:tests/features/bonsai-osm-import.test.mjs:35-110 as they were; the
// importer's mapping rules moved to the app repo (tests/contracts/osm-import).
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { createFeatureTest, read, readAppEntry, root } from "../helpers/feature-test-harness.mjs";
import { lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { lazyStyleBundles } from "../../tooling/style-manifest.mjs";

const test = createFeatureTest("bonsai-osm-relay");
const require = createRequire(import.meta.url);
process.env.BONSAI_OSM_DAILY_LIMIT = "2";
const service = require(`${root}/apps/server/server/bonsai-osm.ts`);

// No desk module or loader carries the importer: the city page does.
test.assert(!lazyRuntimePaths.some((path) => path.includes("bonsai-osm-import")) && !lazyStyleBundles.some((bundle) => bundle.id === "bonsai"), "no desk module or lazy stylesheet carries the OSM importer any more");
test.assertNotIncludes(read("app/core/config.js"), "bonsai-osm-import", "the desk has no loader for the importer: the city page loads it");

// --- Server relay ------------------------------------------------------------
const area = service.areaFor(25, 121, 64);
test.assert(area.size === 64 && area.cellMeters === 16, "the square is fixed by the map size at 16 m a tile");
const spanMeters = (area.north - area.south) * 111320;
test.assert(Math.abs(spanMeters - 64 * 16) < 1, `the square is 1024 m tall (got ${spanMeters.toFixed(1)})`);
for (const bad of [[25, 121, 100], [95, 121, 64], [25, 200, 64], ["x", 121, 64]]) {
  let refused = false;
  try { service.areaFor(...bad); } catch (error) { refused = error.statusCode === 400; }
  test.assert(refused, `an out-of-range request is refused: ${bad.join(",")}`);
}
test.assertIncludes(service.overpassQuery(area, true), 'way["building"]', "buildings are asked for when the player wants them");
test.assertNotIncludes(service.overpassQuery(area, false), 'way["building"]', "buildings are not fetched for a bare map");
const compact = service.compactOverpass({ elements: [
  { type: "way", id: 9, tags: { highway: "primary", name: "Private Name", "addr:street": "x" }, geometry: [{ lat: 1, lon: 2 }, { lat: 1.5, lon: 2.5 }] },
  { type: "node", id: 3, tags: { amenity: "police", phone: "123" }, lat: 1.1, lon: 2.1 },
  { type: "relation", id: 4, tags: { natural: "water" }, members: [{ type: "way", role: "inner", geometry: [{ lat: 0, lon: 0 }, { lat: 0, lon: 1 }] }] },
] });
test.assert(compact.map((item) => item.type).join() === "node,way,relation", "the relay orders nodes, ways, relations");
test.assert(compact[1].tags.name === "Private Name" && !("addr:street" in compact[1].tags) && !("phone" in compact[0].tags), "real names travel while the tags the importer does not map are dropped");
const query = service.overpassQuery(area, true);
test.assertIncludes(query, 'node["railway"~"^(station|halt)$"]', "the query asks for railway stations and halts as nodes");
test.assertIncludes(query, 'node["public_transport"="station"]', "the query asks for public-transport station nodes");
test.assertIncludes(query, 'node["place"~"^(suburb|quarter|neighbourhood|village|hamlet)$"]', "the query asks for the district place nodes");
test.assert(compact[2].members[0].role === "inner" && compact[2].members[0].g.length === 4, "relation members keep their role and line");

// A synthetic terrarium PNG: 2x2, rows filtered None and Paeth.
function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) { crc ^= byte; for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); }
  return ~crc >>> 0;
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}
const encodeMetres = (m) => { const v = m + 32768; return [Math.floor(v / 256), Math.floor(v) % 256, Math.round((v % 1) * 256)]; };
const pixels = [encodeMetres(0), encodeMetres(12.5), encodeMetres(-3), encodeMetres(100)];
const header = Buffer.alloc(13); header.writeUInt32BE(2, 0); header.writeUInt32BE(2, 4); header[8] = 8; header[9] = 2;
const rowOne = [0, ...pixels[0], ...pixels[1]];
const rowTwoRaw = [...pixels[2], ...pixels[3]];
const rowTwo = [4, ...rowTwoRaw.map((value, x) => {
  const left = x >= 3 ? rowTwoRaw[x - 3] : 0; const up = rowOne[1 + x]; const upLeft = x >= 3 ? rowOne[1 + x - 3] : 0;
  const p = left + up - upLeft; const pa = Math.abs(p - left); const pb = Math.abs(p - up); const pc = Math.abs(p - upLeft);
  return (value - (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft) + 256) & 255;
})];
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header),
  chunk("IDAT", zlib.deflateSync(Buffer.from([...rowOne, ...rowTwo]))), chunk("IEND", Buffer.alloc(0))]);
const heights = service.terrariumHeights(service.decodePng(png));
test.assert([0, 12.5, -3, 100].every((value, i) => Math.abs(heights[i] - value) < 0.01), `terrarium pixels decode to metres (${Array.from(heights).join(", ")})`);

service.resetForTests();
service.chargeDailyUpstream(true); service.chargeDailyUpstream(true);
let capped = false;
try { service.chargeDailyUpstream(true); } catch (error) { capped = error.statusCode === 429 && error.code === "daily_limit"; }
test.assert(capped, "uncached upstream queries stop at the daily ceiling");
service.resetForTests();

const router = read("apps/server/server/router.ts");
for (const key of ["GET /api/bonsai/osm", "GET /api/bonsai/elevation", "GET /api/bonsai/place"]) {
  test.assert(router.split(`"${key}"`).length === 3, `${key} is routed locally and listed for the public deployment`);
}
const guard = read("apps/server/server/security/public-session.ts");
test.assertIncludes(guard, '"/api/bonsai/",', "the public deployment bounds the relay with the reader pool");
test.assertNotMatches(guard.slice(guard.indexOf("const sessionFreePaths"), guard.indexOf("class TtlLruWindows")), /api\/bonsai/, "the relay is not session-free on the public deployment");
test.assertIncludes(read("apps/server/server/bonsai-osm.ts"), "User-Agent", "every upstream request names the application");
// --- The pinned city page calls the relay ------------------------------------
// The build is minified: the request helper keeps its shape, the route names
// stay literals at its three call sites.
const cityEntry = readAppEntry("bonsai-city", "city");
const helper = /function ([A-Za-z_$][\w$]*)\(\w+,\w+\)\{let \w+=new URLSearchParams\(\w+\|\|\{\}\)\.toString\(\),\w+=\w+\?`\/api\/bonsai\/\$\{\w+\}\?\$\{\w+\}`:`\/api\/bonsai\/\$\{\w+\}`;return fetch\(\w+,\{headers:\{Accept:`application\/json`\}\}\)/.exec(cityEntry);
test.assert(Boolean(helper), "Map Setup fetches /api/bonsai/<route> directly with Accept: application/json");
const osmRoutes = helper ? [...cityEntry.matchAll(new RegExp(`\\b${helper[1].replace("$", "\\$")}\\(\`([a-z]+)\``, "g"))].map((m) => m[1]) : [];
test.assert(
  osmRoutes.length === 3
    && new Set(osmRoutes).size === 3
    && ["osm", "elevation", "place"].every((route) => osmRoutes.includes(route)),
  `Map Setup requests /api/bonsai/<route> for exactly osm, elevation and place (${osmRoutes.join(", ")})`,
);

test.finish();
