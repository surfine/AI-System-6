// The desk's own /api callers go through AISystem6ApiOrigin, so the iOS shell
// can answer them in process (P4 iOS port, item 1). On the desktop the port's
// fetch is window.fetch, so nothing changes there (api-origin.test.mjs).
//
// Two halves: no source file in the desk's trees calls fetch("/api…") directly,
// and the shared provider path really hands the request to the port.

import vm from "node:vm";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { loadDeskScripts, readSource } from "../helpers/desk-source.mjs";
import { join, relative } from "node:path";
import { codeOnly, createFeatureTest, read, root } from "../helpers/feature-test-harness.mjs";
import { windowSource } from "../helpers/desk-source.mjs";

const test = createFeatureTest("api-origin-callers");

const trees = ["apps/desktop/app/core", "apps/desktop/app/features", "apps/desktop/app/shared", "apps/desktop/app/windows"];
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { if (!/node_modules|vendor|generated/.test(name)) walk(path); continue; }
    if (/\.(js|ts|tsx|mjs)$/.test(name) && !/\.test\./.test(name)) files.push(path);
  }
};
trees.forEach((tree) => walk(join(root, tree)));
files.push(join(root, "apps/desktop/app.js"));

// A bare fetch whose first argument is a /api literal, or the wensi API constant.
const direct = /(?<![\w.$])fetch\(\s*(?:[`'"]\/api\/|`\$\{API\})/;
const offenders = files.filter((file) => direct.test(codeOnly(readSource(file, "utf8"))))
  .map((file) => relative(root, file));
test.assert(files.length > 300 && offenders.length === 0,
  `no desk source calls fetch("/api…") directly (found: ${offenders.join(", ") || "none"})`);

// The variable-URL callers, by name: each one hands its request to the port.
const viaPort = [
  ["apps/desktop/app/core/service-providers.js", "return window.AISystem6ApiOrigin.fetch(url, init);"],
  ["apps/desktop/app/core/service-providers.js", "if (!publicWeb) return window.AISystem6ApiOrigin.fetch(path, init);"],
  ["apps/desktop/app/core/storage-port.js", "await window.AISystem6ApiOrigin.fetch(`${endpoint}/op`"],
  ["apps/desktop/app/core/storage-port.js", "await window.AISystem6ApiOrigin.fetch(`${endpoint}/health`"],
  ["apps/desktop/app/core/chat-messages.js", "return window.AISystem6ApiOrigin.fetch(endpoint, {"],
  ["apps/desktop/app/core/local-lmstudio-client.js", "await window.AISystem6ApiOrigin.fetch(deskModelUrl(path, config)"],
  ["apps/desktop/app/features/get-more.js", "await window.AISystem6ApiOrigin.fetch(url, {"],
  ["apps/desktop/app/features/built-in-model-door.js", "=> window.AISystem6ApiOrigin.fetch(url,"],
];
const missing = viaPort.filter(([file, needle]) => needle && !read(file.replace(/^apps\/desktop\//, "")).includes(needle));
test.assert(missing.length === 0, `the variable-URL callers use the port (${missing.map(([f, n]) => `${f}: ${n}`).join("; ") || "all"})`);

// The window entries (with the window modules they bring) route their /api calls through the port too.
const islands = ["app/windows/apps/wensi-quanyong.js", "app/windows/index.js"];
test.assert(islands.every((file) => windowSource(file).includes("AISystem6ApiOrigin.fetch(")),
  "the generated islands bundles route their /api calls through the port too");

// Behaviour: a provider registered by service-providers.js asks the port, not window.fetch.
{
  const providers = new Map();
  const portCalls = [];
  const pageCalls = [];
  const context = {
    console, URL, encodeURIComponent, localStorage: { getItem: () => "" }, navigator: { userAgent: "", vendor: "" },
    fetch: async (...args) => { pageCalls.push(args); return { ok: true }; },
  };
  context.window = context;
  context.AISystem6ApiOrigin = { fetch: async (input, init) => { portCalls.push([input, init]); return { ok: true, status: 200 }; } };
  context.AISystem6Capabilities = {
    registerServiceProvider: (name, provider) => providers.set(name, provider),
    setCapability() {}, getCapability: () => ({}),
  };
  vm.createContext(context);
  await loadDeskScripts(context, ["app/core/service-providers.js"]);
  const init = { method: "POST", body: "{}" };
  await providers.get("cloud.status").request({ init });
  await providers.get("reader.remote").request({ url: "https://example.com/a" });
  test.assert(portCalls.length === 2 && portCalls[0][0] === "/api/cloud/status" && portCalls[0][1].method === "POST"
    && portCalls[1][0] === "/api/reader?url=https%3A%2F%2Fexample.com%2Fa" && pageCalls.length === 0,
    "service providers send their /api requests through AISystem6ApiOrigin.fetch, not window.fetch");
}

test.finish();
