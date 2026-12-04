// Runs the iOS route bundle in a Node vm context that has no require/process/Buffer (like a WKWebView page),
// with a fake native bridge that has the same ops as the Swift side. Fast loop + parity check before the simulator.
// Usage: node tooling/ios-spike/node-harness.mjs [bundle.js]
import { readSource } from "../lib/desk-source.mjs";
import vm from "node:vm";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { Agent } from "undici";
import dns from "node:dns/promises";
const root = path.resolve(import.meta.dirname, "../..");
const bundle = process.argv[2] || path.join(root, "platform/ios/AISystem6Shell/Generated/ios-routes.js");
const apiOriginSrc = readSource(path.join(root, "apps/desktop/app/core/api-origin.js"), "utf8");
const store = fs.mkdtempSync(path.join(os.tmpdir(), "ais6-ios-store-"));
const keychain = new Map();
const log = [];
const native = {
  async call(op, a) {
    log.push(op);
    const abs = (p) => path.join(store, p);
    try {
      switch (op) {
        case "fs.readFile": return { data: readSource(abs(a.path)).toString("base64") };
        case "fs.writeFile": fs.mkdirSync(path.dirname(abs(a.path)), { recursive: true }); fs.writeFileSync(abs(a.path), Buffer.from(a.data, "base64")); return {};
        case "fs.mkdir": fs.mkdirSync(abs(a.path), { recursive: true }); return {};
        case "fs.readdir": return { names: fs.readdirSync(abs(a.path)) };
        case "fs.rm": fs.rmSync(abs(a.path), { recursive: !!a.recursive, force: !!a.force }); return {};
        case "fs.rename": fs.renameSync(abs(a.from), abs(a.to)); return {};
        case "fs.stat": { const s = fs.statSync(abs(a.path)); return { size: s.size, mtimeMs: s.mtimeMs, isFile: s.isFile() }; }
        case "keychain.get": return { value: keychain.get(`${a.service}|${a.account}`) ?? null };
        case "keychain.set": keychain.set(`${a.service}|${a.account}`, a.value); return {};
        case "keychain.delete": keychain.delete(`${a.service}|${a.account}`); return {};
        case "dns.lookup": return { addresses: (await dns.lookup(a.host, { all: true })).map((x) => x.address) };
        case "net.fetch": {
          const r = await fetch(a.url, { method: a.method, headers: a.headers, body: a.body ? Buffer.from(a.body, "base64") : undefined, dispatcher: insecure });
          return { status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()).toString("base64") };
        }
        case "net.cancel": return {};
      }
    } catch (e) { if (process.env.HARNESS_DEBUG) console.log("native error", op, JSON.stringify(a).slice(0,200), e.message); throw Object.assign(new Error(e.message), { code: e.code || "EIO" }); }
    throw Object.assign(new Error(`unknown op ${op}`), { code: "NO_OP" });
  },
};
// A mock OpenAI-compatible provider on loopback, so the BYOK path runs end to end with no real key.
const seen = [];
const certDir = fs.mkdtempSync(path.join(os.tmpdir(), "ais6-cert-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", `${certDir}/k.pem`, "-out", `${certDir}/c.pem`, "-days", "1", "-subj", "/CN=127.0.0.1"], { stdio: "ignore" });
const insecure = new Agent({ connect: { rejectUnauthorized: false } });
const mock = https.createServer({ key: readSource(`${certDir}/k.pem`), cert: readSource(`${certDir}/c.pem`) }, (req, res) => {
  let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    seen.push({ url: req.url, auth: req.headers.authorization, body: b });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: "mock", object: "chat.completion", model: "mock-model", choices: [{ index: 0, message: { role: "assistant", content: "pong from mock" }, finish_reason: "stop" }], usage: { prompt_tokens: 3, completion_tokens: 3, total_tokens: 6 } }));
  });
}).listen(0, "127.0.0.1");
await new Promise((r) => mock.once("listening", r));
const mockBase = `https://127.0.0.1:${mock.address().port}`;

const win = {};
const sandbox = { window: win, __ais6native: native, performance, console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
  TextEncoder, TextDecoder, URL, URLSearchParams, Headers, Response, Request, AbortController, AbortSignal, DOMException, atob, btoa,
  crypto: globalThis.crypto, fetch: async () => { throw new Error("page fetch blocked (WebView content rule)"); }, structuredClone };
sandbox.self = sandbox.globalThis = win; Object.assign(win, sandbox); win.window = win;
// the page's own globals are the context's globals
const ctx = vm.createContext(win);
win.__ais6RouteEnv = { AI_SYSTEM6_ALLOW_CUSTOM_CLOUD_ENDPOINTS: "1", AI_SYSTEM6_ALLOW_PRIVATE_CLOUD_ENDPOINTS: "1" };
win.AISystem6Shell = { platform: "ios", apiOriginKind: "in-process" };
vm.runInContext(apiOriginSrc, ctx);
const t0 = performance.now();
vm.runInContext(readSource(bundle, "utf8"), ctx, { filename: "ios-routes.js" });
const loadMs = performance.now() - t0;
const origin = vm.runInContext("window.AISystem6ApiOrigin", ctx);
const results = [];
const check = (name, ok, extra) => { results.push({ name, ok: !!ok, ...extra }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  " + JSON.stringify(extra) : ""}`); };
const timed = async (fn) => { const s = performance.now(); const v = await fn(); return [v, +(performance.now() - s).toFixed(2)]; };

console.log(`bundle ${(fs.statSync(bundle).size / 1024).toFixed(0)} KB, eval ${loadMs.toFixed(1)} ms, registered ${win.AISystem6IosRoutes.registered.length}`);
// 1 unknown route is loud
let [r] = await timed(() => origin.request("/api/not-registered"));
check("unregistered route -> 404 no-in-process-route", r.status === 404 && r.error === "no-in-process-route");
// 2 storage (documents / Note Pad records)
[r] = await timed(() => origin.request("/api/storage/health", { method: "GET" }));
check("storage health ready", r.ok && r.data.ready === true && r.data.kind === "apple", { status: r.status });
const note = { id: "n1", title: "Note Pad", body: "hello 你好", updated: 1 };
let ms;
[r, ms] = await timed(() => origin.request("/api/storage/op", { method: "POST", body: JSON.stringify({ op: "put", store: "keyval", key: "notepad", value: note }) }));
check("storage put (Note Pad)", r.ok, { ms });
[r, ms] = await timed(() => origin.request("/api/storage/op", { method: "POST", body: JSON.stringify({ op: "get", store: "keyval", key: "notepad" }) }));
check("storage get roundtrips", r.ok && JSON.stringify(r.data.value) === JSON.stringify(note), { ms });
[r] = await timed(() => origin.request("/api/storage/op", { method: "POST", body: JSON.stringify({ op: "put", store: "nativeDocuments", key: "doc/1", value: {} }) }));
check("storage rejects invalid key", r.status === 400 && r.data.code === "INVALID_KEY");
[r] = await timed(() => origin.request("/api/storage/op", { method: "POST", body: JSON.stringify({ op: "put", store: "nativeDocuments", key: "doc-1", value: { text: "doc" } }) }));
[r] = await timed(() => origin.request("/api/storage/op", { method: "POST", body: JSON.stringify({ op: "keys", store: "nativeDocuments" }) }));
check("storage keys lists documents", r.ok && r.data.keys.join() === "doc-1");
const onDisk = fs.readdirSync(path.join(store, "storage/keyval"));
check("record file is on the native side, same layout as the Mac", onDisk.includes("notepad.json"), { onDisk });
// 3 BYOK: stage -> persist (Keychain) -> chat
[r] = await timed(() => origin.request("/api/cloud/credentials", { method: "POST", body: JSON.stringify({ action: "stage", provider: "deepseek", base_url: mockBase, api_key: "sk-test-123" }) }));
check("credentials stage", r.ok && /^cred-/.test(r.data.credential_id), { status: r.status, data: r.ok ? undefined : r.data });
const cred = r.data && r.data.credential_id;
if (cred) {
  [r] = await timed(() => origin.request("/api/cloud/credentials", { method: "POST", body: JSON.stringify({ action: "persist", credential_id: cred }) }));
  check("credentials persist -> native Keychain", r.ok && keychain.size === 1, { persistence: r.data && r.data.persistence, keychain: [...keychain.keys()] });
  [r, ms] = await timed(() => origin.request("/api/cloud/chat", { method: "POST", body: JSON.stringify({ _cloud_base_url: mockBase, _cloud_credential_id: cred, _cloud_model: "mock-model", messages: [{ role: "user", content: "ping" }], stream: false }) }));
  check("BYOK chat reaches provider and returns", r.ok, { status: r.status, ms, data: JSON.stringify(r.data).slice(0, 1200) });
  check("provider saw the Keychain key", seen.length > 0 && seen[0].auth === "Bearer sk-test-123", { auth: seen[0] && seen[0].auth });
}
console.log("native ops:", [...new Set(log)].join(","));
fs.writeFileSync(process.env.HARNESS_OUT || "/dev/null", JSON.stringify({ results, loadMs, ops: [...new Set(log)] }, null, 2));
mock.close(); fs.rmSync(store, { recursive: true, force: true });
process.exit(results.every((x) => x.ok) ? 0 : 1);
