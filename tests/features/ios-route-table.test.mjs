// The iOS in-process server's route table and dispatcher (P4 iOS port). The table is the
// desktop's own (apps/server/server/router.js) with every key classed for iOS: run in JS (P, N),
// answered by the Swift shell (N), or Mac-only with a reason in both desk languages (M). The
// Swift side must agree: the shell keys are ShellRouter's routes, and the features the iOS
// capabilities document turns on are served by keys iOS runs.

import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { createFeatureTest, root } from "../helpers/feature-test-harness.mjs";
import { readRouteTable } from "../../tooling/ios-routes/route-table-source.mjs";
import { SHELL_KEYS } from "../../platform/ios/AISystem6Shell/Routes/route-classes.mjs";

const test = createFeatureTest("ios-route-table");
const table = readRouteTable();
const byKey = new Map(table.map((e) => [e.key, e]));
import { CLASSES } from "../../platform/ios/AISystem6Shell/Routes/route-classes.mjs";
const files = (klass) => new Set(Object.entries(CLASSES).filter(([, c]) => c[0] === klass).map(([m]) => m));

test.assert(table.length === 130 && new Set(table.map((e) => e.key)).size === 130, `every router.js key is in the iOS table once (${table.length})`);
// The spike classed 26/10/25. Two moves in the port, each with its reason in route-classes.mjs:
// local-model.js N -> M (owner ruling 3: no LM Studio in v1 on iOS) and mac-shared.js P -> M (it
// works only inside the Mac shell).
test.assert(files("P").size === 25 && files("N").size === 9 && files("M").size === 27 && CLASSES["local-model.js"][0] === "M" && CLASSES["mac-shared.js"][0] === "M",
  `route files by class P/N/M = 25/9/27 (got ${files("P").size}/${files("N").size}/${files("M").size})`);
test.assert(table.filter((e) => e.class === "M").every((e) => e.run === "mac-only" && e.macOnly && e.macOnly.en.length > 10 && /[一-鿿]/.test(e.macOnly.zh)),
  "every Mac-only key carries its reason in English and Chinese");
test.assert(table.filter((e) => e.class !== "M").every((e) => e.run === "js" || e.run === "shell") && table.filter((e) => e.run === "shell").every((e) => e.class === "N"),
  "every key iOS serves runs in JS or in the Swift shell; only N keys go to the shell");
{
  let threw = "";
  try { readRouteTable(readFileSync(`${root}/apps/server/server/router.js`, "utf8").replace('["GET /api/models", handleModels],', '["GET /api/models", handleModels],\n  ["GET /api/brand-new", handleNewThing],').replace("const handleGoRedirect", 'const handleNewThing = lazyHandler(() => require("./routes/brand-new.js"), "./routes/brand-new.js", "handleNewThing");\nconst handleGoRedirect')); } catch (error) { threw = error.message; }
  test.assert(/iOS route class missing for GET \/api\/brand-new/.test(threw), "a new desktop route without an iOS class fails the build");
}

// Swift agrees: ShellRouter.Route is exactly the shell keys.
const router = readFileSync(`${root}/platform/apple/AISystem6Core/Sources/ShellBridge/ShellRouter.swift`, "utf8");
const swiftRoutes = [...router.matchAll(/case \w+ = "([^"]+)"/g)].map((m) => m[1]);
const swiftMethods = { "/api/device-model/chat": "POST" };
test.assert(JSON.stringify(swiftRoutes.map((p) => `${swiftMethods[p] || "GET"} ${p}`).sort()) === JSON.stringify([...SHELL_KEYS].sort()),
  `the shell keys are ShellRouter's own routes (${swiftRoutes.join(", ")})`);

// The features the iOS capabilities document turns on are served by keys iOS runs.
const capabilities = readFileSync(`${root}/platform/apple/AISystem6Core/Sources/ShellBridge/ShellCapabilities.swift`, "utf8");
const listed = [...(/inProcessFeatures: \[String\] = \[([\s\S]*?)\]/.exec(capabilities)?.[1] || "").matchAll(/"(\w+)"/g)].map((m) => m[1]);
const featureKey = {
  cloud_byok: "POST /api/cloud/chat", cloud_embeddings: "POST /api/cloud/embeddings", cloud_vision: "POST /api/vision/analyze",
  cloud_files_byok: "POST /api/cloud/files", anthropic_api: "POST /api/cloud/chat", search: "GET /api/search*", reader: "GET /api/reader*",
  time_machine: "GET /api/time-machine*", endfield_search: "GET /api/endfield/search*", endfield_ask: "POST /api/endfield/ask*",
  bureaucracy_captions: "POST /api/bureaucracy/captions", image_generation: "POST /api/image/generate",
};
test.assert(listed.length === Object.keys(featureKey).length && listed.every((f) => featureKey[f] && byKey.get(featureKey[f]) && byKey.get(featureKey[f]).run !== "mac-only"),
  `each feature the iOS shell turns on maps to a key iOS serves (${listed.join(", ")})`);
const macOnlyFeatures = { local_models: "GET /api/models", agent_harness: "GET /api/agent/status", subscription_cli: "GET /api/subscription-cli/status", guest_bridge: "POST /mcp", time_machine_web_engine: "POST /api/browse/token" };
test.assert(Object.entries(macOnlyFeatures).every(([f, k]) => !listed.includes(f) && byKey.get(k).run === "mac-only"),
  "the Mac-only features stay off and their keys answer mac-only");

// The dispatcher and the Node adapter, bundled on their own.
const out = await build({
  stdin: { contents: `export { createDispatcher, createInProcessFetch } from "./dispatch.js";`, resolveDir: `${root}/platform/ios/AISystem6Shell/Routes`, loader: "js" },
  bundle: true, write: false, format: "esm", platform: "neutral", logLevel: "silent",
  alias: { buffer: `${root}/node_modules/buffer/index.js` }, mainFields: ["module", "main"],
});
const { createDispatcher, createInProcessFetch } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
const tick = () => new Promise((r) => setTimeout(r, 5));
const handlers = {
  async stream(req, res) { res.writeHead(200, { "Content-Type": "text/event-stream" }); res.write("data: 1\n\n"); await tick(); await tick(); res.write("data: 2\n\n"); await tick(); res.end("data: [DONE]\n\n"); },
  async echo(req, res) { let body = ""; for await (const c of req) body += c; res.statusCode = 201; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ method: req.method, url: req.url, body, type: req.headers["content-type"] })); },
  async events(req, res) { let body = ""; req.on("data", (c) => { body += c; }); req.on("end", () => { res.writeHead(200, { "Content-Type": "text/plain" }); res.end(body.toUpperCase()); }); },
  async notFound() { throw Object.assign(new Error("No such draft."), { statusCode: 404, code: "missing_draft" }); },
  async boom() { throw new Error("secret internal detail"); },
  async macOnlyDeep() { throw Object.assign(new Error("child_process.spawn(ffmpeg) is not available on iOS (Mac-only capability)"), { code: "MAC_ONLY", statusCode: 501 }); },
  async noContent(req, res) { res.writeHead(204); res.end(); },
  async slow(req, res) { res.writeHead(200, { "Content-Type": "text/plain" }); req.on("close", () => { handlers.closed = true; }); res.write("x"); await new Promise((r) => setTimeout(r, 200)); if (!res.destroyed) res.end("late"); },
};
const entry = (key, run, extra = {}) => {
  const [method, rest] = key.split(" ");
  const prefix = rest.endsWith("*");
  return { key, method, path: prefix ? rest.slice(0, -1) : rest, prefix, class: run === "mac-only" ? "M" : "P", run, module: "routes/x.js", macOnly: run === "mac-only" ? { en: "Needs the Mac's LM Studio.", zh: "要用 Mac 上的 LM Studio。" } : null, ...extra };
};
const shellSeen = [];
const dispatcher = createDispatcher([
  { ...entry("GET /api/stream", "js"), load: () => handlers.stream },
  { ...entry("POST /api/echo", "js"), load: () => handlers.echo },
  { ...entry("POST /api/events", "js"), load: () => handlers.events },
  { ...entry("GET /api/drafts*", "js"), load: () => handlers.notFound },
  { ...entry("GET /api/boom", "js"), load: () => handlers.boom },
  { ...entry("GET /api/deep", "js"), load: () => handlers.macOnlyDeep },
  { ...entry("DELETE /api/thing", "js"), load: () => handlers.noContent },
  { ...entry("GET /api/slow", "js"), load: () => handlers.slow },
  entry("GET /api/models", "mac-only"),
  entry("GET /api/version", "shell"),
], { shellFetch: async (request) => { shellSeen.push(request.url); return new Response("{\"from\":\"swift\"}", { headers: { "content-type": "application/json" } }); } });
const req = (path, init) => new Request(`ais6://desk${path}`, init);
const json = async (r) => ({ status: r.status, body: await r.json() });

{
  const response = await dispatcher.dispatch(req("/api/stream"));
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const first = decoder.decode((await reader.read()).value);
  let rest = ""; for (;;) { const { value, done } = await reader.read(); if (done) break; rest += decoder.decode(value); }
  test.assert(response.status === 200 && response.headers.get("content-type") === "text/event-stream" && first === "data: 1\n\n" && rest === "data: 2\n\ndata: [DONE]\n\n",
    "a route's res.write chunks reach the caller one by one, the head before the body is done");
}
{
  const echoed = await json(await dispatcher.dispatch(req("/api/echo?x=1", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"a":1}' })));
  const evented = await (await dispatcher.dispatch(req("/api/events", { method: "POST", body: "hi" }))).text();
  test.assert(echoed.status === 201 && echoed.body.method === "POST" && echoed.body.url === "/api/echo?x=1" && echoed.body.body === '{"a":1}' && echoed.body.type === "application/json" && evented === "HI",
    "the handler reads its body with for-await or data/end events, and statusCode set directly is the status");
}
{
  const missing = await json(await dispatcher.dispatch(req("/api/drafts/7")));
  const boom = await json(await dispatcher.dispatch(req("/api/boom")));
  const deep = await json(await dispatcher.dispatch(req("/api/deep")));
  test.assert(missing.status === 404 && missing.body.error === "No such draft." && missing.body.code === "missing_draft" && boom.status === 500 && boom.body.error === "Unhandled server error" && !JSON.stringify(boom.body).includes("secret"),
    "a thrown error answers as server.js does: its message below 500, a generic one above (prefix routes match /api/drafts/7)");
  test.assert(deep.status === 501 && deep.body.code === "mac_only" && /ffmpeg/.test(deep.body.reason),
    "a Mac-only capability met deep inside a portable route answers 501 mac_only with what was missing");
}
{
  const mac = await json(await dispatcher.dispatch(req("/api/models")));
  const unknown = await json(await dispatcher.dispatch(req("/api/nope")));
  const wrongMethod = await dispatcher.dispatch(req("/api/models", { method: "POST" }));
  test.assert(mac.status === 501 && mac.body.code === "mac_only" && mac.body.reason === "Needs the Mac's LM Studio." && mac.body.reason_zh === "要用 Mac 上的 LM Studio。" && mac.body.route === "GET /api/models",
    "a Mac-only key answers 501 mac_only with its reason in both languages");
  globalThis.currentLanguage = "zh";
  const zh = await json(await dispatcher.dispatch(req("/api/models")));
  delete globalThis.currentLanguage;
  test.assert(mac.body.error === "Only available on the Mac. Needs the Mac's LM Studio." && zh.body.error === "此功能只在 Mac 上可用：要用 Mac 上的 LM Studio。",
    "the Mac-only sentence follows the desk's language, so a caller showing data.error shows what the writer reads");
  test.assert(unknown.status === 404 && unknown.body.error === "Not found" && wrongMethod.status === 404, "an unknown path or method is a 404");
}
{
  const fromPage = await json(await dispatcher.dispatch(req("/api/version")));
  const fromShell = await json(await dispatcher.dispatch(req("/api/version"), { fromShell: true }));
  test.assert(fromPage.body.from === "swift" && shellSeen.length === 1 && fromShell.status === 404 && fromShell.body.code === "shell_route_missing",
    "a shell key goes to the Swift router from the page, and never loops back when Swift forwarded it");
}
{
  const empty = await dispatcher.dispatch(req("/api/thing", { method: "DELETE" }));
  test.assert(empty.status === 204 && empty.body === null, "a 204 has no body");
  const controller = new AbortController();
  const slow = await dispatcher.dispatch(req("/api/slow", { signal: controller.signal }));
  controller.abort();
  let aborted = false;
  try { const reader = slow.body.getReader(); for (;;) { const { done } = await reader.read(); if (done) break; } } catch (error) { aborted = error.name === "AbortError"; }
  await tick();
  test.assert(aborted && handlers.closed === true, "aborting the caller closes the route's request, as a dropped socket does");
}
{
  const pageCalls = [];
  const port = createInProcessFetch(dispatcher, { pageFetch: async (input) => { pageCalls.push(String(input)); return new Response("page"); }, pageUrl: () => "ais6://desk/index.html" });
  const routed = await json(await port.fetch("/api/echo", { method: "POST", body: "{}" }));
  const external = await (await port.fetch("https://example.com/a")).text();
  const undo = port.register("GET /api/drafts*", async () => ({ ok: true, status: 200, data: { stub: true } }));
  const stubbed = await json(await port.fetch("/api/drafts/9"));
  undo();
  const restored = await port.fetch("/api/drafts/9");
  test.assert(routed.status === 201 && external === "page" && pageCalls.length === 1 && stubbed.body.stub === true && restored.status === 404,
    "the port's fetch routes same-origin paths to the dispatcher, other origins to the page, and a registered prefix stub wins until undone");
}

test.finish();
