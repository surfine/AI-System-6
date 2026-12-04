// The iOS page without the phone: the route bundle in a require-less vm context shaped like the
// desk's WKWebView page, with a fake of NativeCapabilityBridge that keeps the same op contract
// (fs.* in a temp folder, keychain.* in memory, net.open/read/cancel and dns.lookup in test mode
// toward the upstream fixtures). The development loop for the route cases; the simulator run
// (AISystem6ShellTests) is the acceptance.
import { readSource, sourceExists } from "../lib/desk-source.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { isIP } from "node:net";

const root = path.resolve(import.meta.dirname, "../..");
const PRIVATE = [/^10\./, /^127\./, /^169\.254\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^0\./, /^::1$/, /^f[cd]/i, /^fe80/i, /^::ffff:(10|127|192\.168)\./i];
export const isPrivateAddress = (a) => PRIVATE.some((re) => re.test(a));

export function createFakeBridge({ upstreamPort, storageDir, resourceList = [], natives = {} }) {
  const keychain = new Map();
  const streams = new Map();
  const file = (p) => {
    if (typeof p !== "string" || !p.startsWith("/storage")) throw Object.assign(new Error("Path outside the storage root."), { code: "EACCES" });
    const full = path.resolve(storageDir, `.${p.slice("/storage".length)}`);
    if (full !== storageDir && !full.startsWith(storageDir + path.sep)) throw Object.assign(new Error("Path outside the storage root."), { code: "EACCES" });
    return full;
  };
  const mapError = (e) => Object.assign(new Error(e.message), { code: e.code === "ENOENT" ? "ENOENT" : e.code || "EIO" });
  const ops = {
    "fs.readFile": ({ path: p }) => { try { return { data: readSource(file(p)).toString("base64") }; } catch (e) { throw mapError(e); } },
    "fs.writeFile": ({ path: p, data }) => { const f = file(p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(data, "base64")); return {}; },
    "fs.mkdir": ({ path: p }) => { fs.mkdirSync(file(p), { recursive: true }); return {}; },
    "fs.readdir": ({ path: p }) => { try { return { names: fs.readdirSync(file(p)).sort() }; } catch (e) { throw mapError(e); } },
    "fs.rm": ({ path: p, force }) => { const f = file(p); if (!sourceExists(f)) { if (force) return {}; throw Object.assign(new Error("No such file"), { code: "ENOENT" }); } fs.rmSync(f, { recursive: true, force: true }); return {}; },
    "fs.rename": ({ from, to }) => { fs.renameSync(file(from), file(to)); return {}; },
    "fs.stat": ({ path: p }) => { const f = file(p); if (!sourceExists(f)) throw Object.assign(new Error("No such file"), { code: "ENOENT" }); const s = fs.statSync(f); return { size: s.size, mtimeMs: s.mtimeMs, isFile: s.isFile() }; },
    "keychain.get": ({ service, account }) => ({ value: keychain.has(`${service}\0${account}`) ? keychain.get(`${service}\0${account}`) : null }),
    "keychain.set": ({ service, account, value }) => { keychain.set(`${service}\0${account}`, value); return {}; },
    "keychain.delete": ({ service, account }) => { keychain.delete(`${service}\0${account}`); return {}; },
    "dns.lookup": ({ host }) => ({ addresses: isIP(host) ? [host] : ["198.51.100.1"] }),
    "net.open": async ({ id, url, method, headers, body }) => {
      const u = new URL(url);
      if (!/^https?:$/.test(u.protocol)) throw Object.assign(new Error("Only http(s) is allowed."), { code: "EACCES" });
      const host = u.hostname.replace(/^\[|\]$/g, "");
      if (isIP(host) && isPrivateAddress(host)) throw Object.assign(new Error("The destination is a private network address."), { code: "EACCES" });
      const target = `http://127.0.0.1:${upstreamPort}/__host/${encodeURIComponent(u.host)}${u.pathname}${u.search}`;
      const controller = new AbortController();
      // Registered before the request, so net.cancel can stop an open that has not answered yet.
      streams.set(id, { reader: null, controller });
      const response = await fetch(target, { method, headers, body: body ? Buffer.from(body, "base64") : undefined, signal: controller.signal, redirect: "manual" });
      const out = {}; response.headers.forEach((v, k) => { out[k] = v; });
      delete out["content-encoding"]; delete out["content-length"];
      streams.set(id, { reader: response.body ? response.body.getReader() : null, controller });
      return { status: response.status, headers: out };
    },
    "net.read": async ({ id }) => {
      const s = streams.get(id);
      if (!s || !s.reader) { streams.delete(id); return { done: true }; }
      const { value, done } = await s.reader.read();
      if (done) { streams.delete(id); return { done: true }; }
      return { data: Buffer.from(value).toString("base64"), done: false };
    },
    "net.cancel": ({ id }) => { const s = streams.get(id); if (s) { s.controller.abort(); streams.delete(id); } return {}; },
    // /bundle mirrors the repository: apps/desktop/** is the desk payload, anything else must be
    // listed in route-resources.mjs (as the app bundle would only carry those).
    "resource.read": ({ path: p }) => {
      const rel = String(p).startsWith("/bundle/") ? path.posix.normalize(String(p).slice("/bundle/".length)) : null;
      if (!rel || rel.startsWith("..")) throw Object.assign(new Error("Not a bundle resource."), { code: "EACCES" });
      const allowed = rel.startsWith("apps/desktop/") || resourceList.includes(rel);
      const full = path.join(root, rel);
      if (!allowed || !sourceExists(full) || !fs.statSync(full).isFile()) throw Object.assign(new Error("No such resource."), { code: "ENOENT" });
      return { data: readSource(full).toString("base64") };
    },
    ...natives,
  };
  return {
    keychain,
    async call(op, args = {}) {
      const fn = ops[op];
      if (!fn) throw Object.assign(new Error(`Unknown native op ${op}.`), { code: "NO_OP" });
      return fn(args);
    },
  };
}

export function createPage({ bridge, env = {} }) {
  const ctx = vm.createContext({
    console, performance, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
    TextEncoder, TextDecoder, URL, URLSearchParams, Headers, Response, Request, AbortController, AbortSignal,
    DOMException, ReadableStream, WritableStream, TransformStream, CompressionStream, DecompressionStream, Blob, File, FormData, atob, btoa,
    crypto: globalThis.crypto, structuredClone, location: { href: "ais6://desk/index.html", protocol: "ais6:", host: "desk" },
    __ais6native: { call: (op, args) => bridge.call(op, args) }, __ais6RouteEnv: env, __ais6NodeHarness: true,
  });
  // The page's own fetch: only ais6:// (the shell's Swift routes) exists; nothing else loads.
  ctx.fetch = async (input) => {
    const url = typeof input === "string" ? input : input.url;
    if (String(url).startsWith("ais6://desk/api/")) {
      return new Response(JSON.stringify({ error: "Not found", shell: true }), { status: 404, headers: { "content-type": "application/json" } });
    }
    throw new TypeError(`page fetch blocked: ${url}`);
  };
  vm.runInContext("globalThis.self = globalThis; globalThis.window = globalThis;", ctx);
  return ctx;
}

export function loadBundle(ctx, bundlePath = path.join(root, "platform/ios/AISystem6Shell/Generated/ios-routes.js")) {
  vm.runInContext(readSource(bundlePath, "utf8"), ctx, { filename: "ios-routes.js" });
  return ctx.AISystem6InProcessRoutes;
}

export const tempStorage = () => fs.mkdtempSync(path.join(os.tmpdir(), "ais6-route-storage-"));
