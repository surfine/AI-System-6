// P1b Mac native-storage bridge (Option A): the Node side of the same contract
// the iPad's NativeStorageRoutes.swift answers. The desk adapter is already
// covered by storage-port.test.mjs; this proves the file store, the env gate,
// the advertisement script and the shell-page injection.

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const require = createRequire(import.meta.url);
const bridge = require("../../apps/server/server/routes/native-storage.js");
const { injectNativeShellScript, shipShellHtml, NATIVE_SHELL_TAG } = require("../../apps/server/server/lib/shell-html.js");

const test = createFeatureTest("native-storage-bridge");
const root = mkdtempSync(join(tmpdir(), "ais6-native-"));
const previous = process.env.AISYSTEM6_NATIVE_STORAGE_ROOT;

function response() {
  return {
    destroyed: false,
    writableEnded: false,
    status: 0,
    headers: {},
    body: "",
    writeHead(status, headers = {}) { this.status = status; this.headers = { ...this.headers, ...headers }; },
    end(body) { this.writableEnded = true; this.body = body == null ? "" : String(body); },
  };
}

try {
  delete process.env.AISYSTEM6_NATIVE_STORAGE_ROOT;

  // Off by default: every entry point refuses, so a browser or a Mac shell
  // without the bridge keeps the Web adapter.
  {
    const health = response();
    await bridge.handleNativeStorageHealth({ method: "GET", headers: {} }, health);
    test.assert(health.status === 503 && JSON.parse(health.body).code === "NATIVE_STORAGE_UNAVAILABLE", "health refuses when the bridge is off");
    const op = response();
    await bridge.handleNativeStorageOp({ method: "POST", headers: {}, [Symbol.asyncIterator]: async function* () {} }, op);
    test.assert(op.status === 503 && JSON.parse(op.body).code === "NATIVE_STORAGE_UNAVAILABLE", "ops refuse when the bridge is off");
    const script = response();
    bridge.handleNativeShellStorageScript({ method: "GET" }, script);
    test.assert(script.status === 404, "the advertisement script is absent when the bridge is off");
    const html = "<script src=\"app.bundle.js?v=1\"></script>";
    test.assert(injectNativeShellScript(html, false) === html, "the shell page is untouched when the bridge is off");
  }

  process.env.AISYSTEM6_NATIVE_STORAGE_ROOT = root;

  // File store: same layout as NativeStorageStore.swift (v1/<store>/<key>.json).
  {
    const put = await bridge.performOp(root, { op: "put", store: "projects", key: "p1", value: { id: "p1", name: "Night" } });
    test.assert(put.ok === true, "put writes a project");
    test.assert(JSON.parse(readSource(join(root, "projects", "p1.json"), "utf8")).name === "Night", "the record is one JSON file under the store directory");
    const got = await bridge.performOp(root, { op: "get", store: "projects", key: "p1" });
    test.assert(got.ok === true && got.value.name === "Night", "get reads the record back");
    test.assert((await bridge.performOp(root, { op: "get", store: "projects", key: "missing" })).value === null, "a miss answers null for the adapter's undefined mapping");
    await bridge.performOp(root, { op: "put", store: "projects", key: "p2", value: { id: "p2" } });
    const keys = await bridge.performOp(root, { op: "keys", store: "projects" });
    test.assert(keys.keys.join() === "p1,p2", "keys lists the store in order");
    const all = await bridge.performOp(root, { op: "getAll", store: "projects" });
    test.assert(all.values.length === 2 && all.values[0].id === "p1", "getAll returns every record");
    test.assert((await bridge.performOp(root, { op: "delete", store: "projects", key: "p1" })).ok, "delete removes one record");
    test.assert((await bridge.performOp(root, { op: "keys", store: "projects" })).keys.join() === "p2", "the deleted record is gone");
  }

  // Odd keys stay one path segment and come back intact.
  {
    await bridge.performOp(root, { op: "put", store: "keyval", key: "workingSession:v3:project:p 1", value: { windows: [] } });
    const names = readdirSync(join(root, "keyval"));
    test.assert(names.length === 1 && !names[0].includes("/"), "a key with punctuation stays one filename");
    const value = await bridge.performOp(root, { op: "get", store: "keyval", key: "workingSession:v3:project:p 1" });
    test.assert(value.value.windows.length === 0, "the encoded key round-trips");
  }

  // Refusals: unknown store, traversal, missing key, unknown op.
  {
    test.assert((await bridge.performOp(root, { op: "get", store: "nope", key: "x" })).code === "UNKNOWN_STORE", "an unknown store is refused");
    test.assert((await bridge.performOp(root, { op: "put", store: "projects", key: "../etc/passwd", value: {} })).code === "INVALID_KEY", "a traversing key is refused");
    test.assert((await bridge.performOp(root, { op: "put", store: "projects", key: "", value: {} })).code === "INVALID_KEY", "an empty key is refused");
    test.assert((await bridge.performOp(root, { op: "dance", store: "projects" })).code === "BAD_OP", "an unknown op is refused");
  }

  // clear and eraseAll.
  {
    await bridge.performOp(root, { op: "clear", store: "projects" });
    test.assert((await bridge.performOp(root, { op: "keys", store: "projects" })).keys.length === 0, "clear empties one store");
    await bridge.performOp(root, { op: "eraseAll" });
    test.assert(!readdirSync(root).includes("keyval"), "eraseAll removes every store");
  }

  // Health advertises the same shape the Swift routes answer.
  {
    const health = response();
    await bridge.handleNativeStorageHealth({ method: "GET", headers: {} }, health);
    const payload = JSON.parse(health.body);
    test.assert(health.status === 200 && payload.kind === "apple" && payload.ready === true && payload.stores.length === 12, "health advertises the native store when configured");
    test.assert(payload.version === 1 && payload.name === "apple-native-primary", "health names schema version 1");
  }

  // The shipping Mac shell sets the env and creates the folder before it
  // spawns the server, so the bridge is not merely available there.
  {
    const main = readSource("platform/macos/tinyjs/src/main.js", "utf8");
    test.assert(
      /const nativeStoreRoot = host\.paths\.data \+ "\/native-store\/v1";/.test(main)
      && /await tjs\.makeDir\(nativeStoreRoot, \{ recursive: true \}\);/.test(main)
      && /AI_SYSTEM6_NATIVE_STORAGE_ROOT: nativeStoreRoot/.test(main),
      "the Mac shell creates the native store and passes its root to the server",
    );
  }

  // Advertisement script and shell-page injection.
  {
    const script = response();
    bridge.handleNativeShellStorageScript({ method: "GET" }, script);
    test.assert(script.status === 200 && script.body.includes("window.AISystem6NativeShell") && script.body.includes('endpoint: "/api/storage"'), "the advertisement script marks storage ready");
    const html = "<head></head><body><script src=\"app.bundle.js?v=1\"></script></body>";
    const injected = injectNativeShellScript(html, true);
    test.assert(injected.indexOf(NATIVE_SHELL_TAG) < injected.indexOf("app.bundle.js"), "the advertisement loads before the desk bundle");
    test.assert(injectNativeShellScript(injected, true) === injected, "injection is idempotent");
    const shipped = shipShellHtml(readSource("apps/desktop/index.html", "utf8"));
    const shippedWith = injectNativeShellScript(shipped, true);
    const scriptAt = shippedWith.search(/<script\s+(?:type=["']module["']\s+)?src=["']app\.bundle\.js/);
    test.assert(
      shippedWith.includes(NATIVE_SHELL_TAG) && scriptAt > -1 && shippedWith.indexOf(NATIVE_SHELL_TAG) < scriptAt,
      "the real shell page can carry the advertisement before its bundle script",
    );
  }
} finally {
  if (previous === undefined) delete process.env.AISYSTEM6_NATIVE_STORAGE_ROOT;
  else process.env.AISYSTEM6_NATIVE_STORAGE_ROOT = previous;
  rmSync(root, { recursive: true, force: true });
}

assert.ok(statSync("apps/desktop/index.html").isFile());
test.finish();
