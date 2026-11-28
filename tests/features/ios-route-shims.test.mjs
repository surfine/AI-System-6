// The iOS route bundle's Node stand-ins that decide without the native bridge (P4 iOS port, item
// 5): net.BlockList answers exactly as Node's does (differential, both families, mapped
// addresses), and fs.existsSync tells the truth inside an iOS app instead of throwing at load.

import net from "node:net";
import { build } from "esbuild";
import { createFeatureTest, root } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("ios-route-shims");
const shims = `${root}/platform/ios/AISystem6Shell/Routes/shims`;
const load = async (file) => {
  const out = await build({ entryPoints: [`${shims}/${file}`], bundle: true, write: false, format: "esm", platform: "neutral", logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
};

{
  const shim = await load("net.js");
  const ours = new shim.BlockList();
  const node = new net.BlockList();
  const rules = [
    ["addSubnet", "10.0.0.0", 8, "ipv4"], ["addSubnet", "127.0.0.0", 8, "ipv4"], ["addSubnet", "169.254.0.0", 16, "ipv4"],
    ["addSubnet", "fc00::", 7, "ipv6"], ["addSubnet", "fe80::", 10, "ipv6"], ["addAddress", "::1", "ipv6"],
    ["addRange", "192.168.1.10", "192.168.1.20", "ipv4"],
  ];
  for (const [op, ...args] of rules) { ours[op](...args); node[op](...args); }
  const probes = [
    ["10.1.2.3", "ipv4"], ["198.51.100.1", "ipv4"], ["127.0.0.1", "ipv4"], ["169.254.169.254", "ipv4"], ["203.0.113.8", "ipv4"],
    ["192.168.1.15", "ipv4"], ["192.168.1.21", "ipv4"], ["fd12::1", "ipv6"], ["fe80::abcd", "ipv6"], ["2001:db8::1", "ipv6"],
    ["::1", "ipv6"], ["::2", "ipv6"], ["::ffff:10.0.0.1", "ipv6"], ["::ffff:203.0.113.8", "ipv6"], ["::ffff:127.0.0.1", "ipv6"],
  ];
  const mismatches = probes.filter(([a, f]) => ours.check(a, f) !== node.check(a, f)).map(([a, f]) => `${a}/${f}`);
  test.assert(mismatches.length === 0 && probes.some(([a, f]) => node.check(a, f)) && probes.some(([a, f]) => !node.check(a, f)),
    `net.BlockList agrees with Node's on every probe (mismatches: ${mismatches.join(", ") || "none"})`);
  const badIp = ["256", "1", "1", "1"].join(".");
  const ips = ["192.0.2.4", badIp, "::", "2001:db8::1", "::ffff:192.0.2.4", "1::2::3", "localhost", "fe80::1%en0"];
  test.assert(ips.every((ip) => shim.isIP(ip) === net.isIP(ip)), "net.isIP agrees with Node's");
}

{
  globalThis.__ais6Buffer = Buffer;
  const shim = await load("fs.js");
  globalThis.__ais6BundleFiles.set("/bundle/data/deck.json", new TextEncoder().encode('{"a":1}'));
  let storageThrew = null;
  try { shim.existsSync("/storage/x.json"); } catch (error) { storageThrew = error.code; }
  let missing = null;
  try { shim.readFileSync("/opt/homebrew/bin/ffmpeg"); } catch (error) { missing = error.code; }
  test.assert(shim.existsSync("/opt/homebrew/bin/ffmpeg") === false && shim.existsSync("/usr/bin/swift") === false
    && missing === "ENOENT",
    "a Mac helper binary does not exist inside an iOS app: existsSync is false, a read is ENOENT (no throw at module load)");
  const attempt = (fn) => { try { return fn(); } catch { return false; } };
  test.assert(attempt(() => shim.existsSync("/bundle/data/deck.json") === true && shim.existsSync("/bundle/data") === true
    && shim.readFileSync("/bundle/data/deck.json", "utf8") === '{"a":1}' && shim.readdirSync("/bundle/data").join() === "deck.json"
    && shim.statSync("/bundle/data/deck.json").size === 7),
    "a preloaded bundle resource is readable synchronously");
  test.assert(storageThrew === "MAC_ONLY", "a synchronous read of the writer's storage refuses loudly (it lives behind the async bridge)");
}

{
  // buffer@5 is the page's Buffer; base64url must round-trip exactly as Node's does.
  const out = await build({ stdin: { contents: `import { Buffer } from "buffer"; import { addBase64url } from "./buffer-base64url.js"; export const B = addBase64url(Buffer);`, resolveDir: shims, loader: "js" },
    bundle: true, write: false, format: "esm", platform: "neutral", logLevel: "silent", alias: { buffer: `${root}/node_modules/buffer/index.js` }, mainFields: ["module", "main"] });
  const { B } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
  const samples = [new Uint8Array([]), new Uint8Array([0xfb, 0xff, 0xfe]), new Uint8Array([1, 2, 3, 4]), crypto.getRandomValues(new Uint8Array(97))];
  const agree = samples.every((bytes) => {
    const ours = B.from(bytes).toString("base64url");
    const node = Buffer.from(bytes).toString("base64url");
    const back = B.from(node, "base64url");
    const written = B.alloc(bytes.length); written.write(node, 0, "base64url");
    return ours === node && Buffer.from(back).equals(Buffer.from(bytes)) && B.byteLength(node, "base64url") === bytes.length && Buffer.from(written).equals(Buffer.from(bytes));
  });
  test.assert(agree && B.isEncoding("base64url") && B.from("abc").toString("hex") === "616263", "Buffer's base64url agrees with Node's both ways (toString, from, byteLength, write), other encodings untouched");
}

{
  // zlib's synchronous decoders, against Node's encoders: raw, zlib and gzip, stored/fixed/dynamic blocks.
  globalThis.__ais6Buffer = Buffer;
  const zlib = await import("node:zlib");
  const shim = await load("zlib.js");
  const text = new TextEncoder().encode("AI System 6 寫作桌面 ".repeat(400) + Array.from({ length: 3000 }, (_, i) => (i * 7919) % 251).join(","));
  const random = new Uint8Array(70000).map((_, i) => (i * 2654435761 >>> 13) & 255);
  const cases = [text, random, new Uint8Array(0), new Uint8Array([0]), text.subarray(0, 10)];
  const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));
  const ok = cases.every((bytes) => [0, 1, 6, 9].every((level) =>
    same(shim.inflateRawSync(zlib.deflateRawSync(bytes, { level })), bytes)
    && same(shim.inflateSync(zlib.deflateSync(bytes, { level })), bytes)
    && same(shim.gunzipSync(zlib.gzipSync(bytes, { level })), bytes)));
  let corrupt = null;
  const bad = Buffer.from(zlib.deflateSync(text)); bad[bad.length - 1] ^= 0xff;
  try { shim.inflateSync(bad); } catch (error) { corrupt = error.code; }
  test.assert(ok && corrupt === "Z_DATA_ERROR" && shim.crc32(text) === zlib.crc32(text),
    "zlib's sync decoders match Node's encoders at every level, and a corrupt stream fails its check");
}

{
  // The canvas stand-in's PNG: decoded by Node's zlib (inflate), the pixels come back exact.
  const zlib = await import("node:zlib");
  const { encodePng } = await load("canvas.js");
  const w = 3, h = 70000 / 12 | 0, rgba = new Uint8Array(w * h * 4).map((_, i) => (i * 31) & 255);
  const png = Buffer.from(encodePng(w, h, rgba));
  const idat = []; let at = 8; let ihdrOk = false;
  while (at < png.length) { const len = png.readUInt32BE(at); const type = png.toString("latin1", at + 4, at + 8); const data = png.subarray(at + 8, at + 8 + len);
    if (type === "IHDR") ihdrOk = data.readUInt32BE(0) === w && data.readUInt32BE(4) === h && data[8] === 8 && data[9] === 6;
    if (type === "IDAT") idat.push(data);
    const crc = png.readUInt32BE(at + 8 + len); if (crc !== zlib.crc32(png.subarray(at + 4, at + 8 + len))) ihdrOk = false;
    at += 12 + len; }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const rows = Array.from({ length: h }, (_, y) => raw.subarray(y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1)));
  test.assert(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && ihdrOk && Buffer.concat(rows).equals(Buffer.from(rgba)),
    "the canvas stand-in writes a valid PNG (checked chunks, multi-block stored deflate) whose pixels decode exactly");
}

{
  // An abort while the response head is awaited rejects with AbortError and cancels the native
  // request; an abort mid-body is an error, never a short success (the Mac's preview_timeout).
  const cancels = [];
  globalThis.__ais6native = { call: async (op, args) => {
    if (op === "net.open") { await new Promise((r) => setTimeout(r, 200)); return { status: 200, headers: {} }; }
    if (op === "net.cancel") { cancels.push(args.id); return {}; }
    if (op === "net.read") return { data: btoa("chunk"), done: false };
    return {};
  } };
  const { openNative } = await load("native-net.js");
  const early = new AbortController();
  const started = Date.now();
  setTimeout(() => early.abort(), 20);
  let name = ""; try { await openNative({ url: "https://x.test/", signal: early.signal }); } catch (error) { name = error.name; }
  const earlyMs = Date.now() - started;
  const late = new AbortController();
  const n = await openNative({ url: "https://x.test/", signal: late.signal });
  const first = await n.read();
  late.abort();
  let midName = ""; try { await n.read(); } catch (error) { midName = error.name; }
  delete globalThis.__ais6native;
  test.assert(name === "AbortError" && earlyMs < 150 && cancels.length === 2 && first.length === 5 && midName === "AbortError",
    "an abort before the head rejects at once and cancels the native request; one mid-body is an AbortError, not a short body");
}

test.finish();
