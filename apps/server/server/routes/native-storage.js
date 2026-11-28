// Native storage bridge for the Mac (TinyJS) shell — P1b Option A.
//
// The desk's Apple storage adapter talks HTTP to `/api/storage/*` on the desk
// origin (apps/desktop/app/core/storage-port.js, createAppleStoragePort). On
// iPad those routes are answered in-process by NativeStorageRoutes.swift; on
// the Mac shell the Node server answers them with the same on-disk layout:
//
//   <AISYSTEM6_NATIVE_STORAGE_ROOT>/<store>/<percent-encoded key>.json
//
// The root is opt-in. When the env is unset every route answers 503 and the
// desk keeps its Web adapter; the shipping Mac is unchanged until the shell
// sets the env after the owner accepts the bridge.

"use strict";

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");

const { send, sendJson } = require("../lib/http.js");

/** Same store list as the desk schema and NativeStorageSchema.swift. */
const STORE_NAMES = Object.freeze([
  "projects", "scraps", "trashItems", "chatFolders", "chatFiles",
  "projectReferences", "imageAttachments", "cities", "bonsaiCities",
  "transitPlans", "nativeDocuments", "keyval",
]);

const BODY_LIMIT_BYTES = 64 * 1024 * 1024;
const SCRIPT_PATH = "/native-shell-storage.js";

/** @returns {string} the configured root, or "" when the bridge is off. */
function storageRoot() {
  const root = String(process.env.AISYSTEM6_NATIVE_STORAGE_ROOT || "").trim();
  return root ? path.resolve(root) : "";
}

/** @param {unknown} store */
function validStore(store) {
  return typeof store === "string" && STORE_NAMES.includes(store);
}

/** @param {unknown} key */
function validKey(key) {
  return typeof key === "string"
    && key.length > 0
    && key.length <= 512
    && key !== "."
    && key !== ".."
    && !key.includes("/")
    && !key.includes("\\");
}

/**
 * @param {string} root
 * @param {string} store
 */
function storeDir(root, store) {
  return path.join(root, store);
}

/**
 * @param {string} root
 * @param {string} store
 * @param {string} key
 */
function recordPath(root, store, key) {
  return path.join(storeDir(root, store), `${encodeURIComponent(key)}.json`);
}

/**
 * @param {string} root
 * @param {string} store
 */
async function ensureStore(root, store) {
  await fsp.mkdir(storeDir(root, store), { recursive: true });
}

/**
 * @param {string} root
 * @param {string} store
 * @param {string} key
 * @returns {Promise<unknown>}
 */
async function readRecord(root, store, key) {
  try {
    const text = await fsp.readFile(recordPath(root, store, key), "utf8");
    return JSON.parse(text);
  } catch (error) {
    if (error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

/**
 * @param {string} root
 * @param {string} store
 * @returns {Promise<string[]>}
 */
async function listKeys(root, store) {
  try {
    const names = await fsp.readdir(storeDir(root, store));
    return names
      .filter((name) => name.endsWith(".json") && !name.startsWith("."))
      .map((name) => {
        const base = name.slice(0, -".json".length);
        try { return decodeURIComponent(base); } catch { return base; }
      })
      .sort();
  } catch (error) {
    if (error && error.code === "ENOENT") return [];
    throw error;
  }
}

/**
 * @param {string} root
 * @param {Record<string, unknown>} body
 * @returns {Promise<Record<string, unknown>>}
 */
async function performOp(root, body) {
  const op = typeof body?.op === "string" ? body.op : "";
  const store = body?.store;
  const key = body?.key;

  if (op === "eraseAll") {
    await fsp.rm(root, { recursive: true, force: true });
    await fsp.mkdir(root, { recursive: true });
    return { ok: true };
  }
  if (typeof store !== "string" || !validStore(store)) {
    return { ok: false, code: "UNKNOWN_STORE", error: `Unknown store ${String(store)}.` };
  }
  if (op === "keys") return { ok: true, keys: await listKeys(root, store) };
  if (op === "getAll") {
    const keys = await listKeys(root, store);
    const values = [];
    for (const entry of keys) {
      const value = await readRecord(root, store, entry);
      if (value !== undefined) values.push(value);
    }
    return { ok: true, values };
  }
  if (op === "get") {
    if (typeof key !== "string" || !validKey(key)) return { ok: false, code: "INVALID_KEY", error: "A valid key is required." };
    return { ok: true, value: (await readRecord(root, store, key)) ?? null };
  }
  if (op === "put") {
    if (typeof key !== "string" || !validKey(key)) return { ok: false, code: "INVALID_KEY", error: "A valid key is required." };
    await ensureStore(root, store);
    const target = recordPath(root, store, key);
    const temporary = `${target}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    await fsp.writeFile(temporary, JSON.stringify(body.value ?? null), "utf8");
    await fsp.rename(temporary, target);
    return { ok: true };
  }
  if (op === "delete") {
    if (typeof key !== "string" || !validKey(key)) return { ok: false, code: "INVALID_KEY", error: "A valid key is required." };
    await fsp.rm(recordPath(root, store, key), { force: true });
    return { ok: true };
  }
  if (op === "clear") {
    await fsp.rm(storeDir(root, store), { recursive: true, force: true });
    return { ok: true };
  }
  return { ok: false, code: "BAD_OP", error: `Unknown op ${op}.` };
}

/** @param {import("node:http").ServerResponse} res */
function unavailable(res) {
  sendJson(res, 503, {
    ok: false,
    code: "NATIVE_STORAGE_UNAVAILABLE",
    error: "Native storage is not configured on this shell.",
  });
}

/** @param {import("node:http").IncomingMessage} req @param {import("node:http").ServerResponse} res */
async function handleNativeStorageHealth(req, res) {
  const root = storageRoot();
  if (!root) return unavailable(res);
  const method = String(req.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED" }, { Allow: "GET" });
    return;
  }
  let ready = false;
  try {
    await fsp.mkdir(root, { recursive: true });
    ready = true;
  } catch {
    ready = false;
  }
  sendJson(res, 200, {
    ok: ready,
    kind: "apple",
    ready,
    advertised: true,
    name: "apple-native-primary",
    version: 1,
    stores: STORE_NAMES,
  });
}

/** @param {import("node:http").IncomingMessage} req @param {import("node:http").ServerResponse} res */
async function handleNativeStorageOp(req, res) {
  const root = storageRoot();
  if (!root) return unavailable(res);
  if (String(req.method || "POST").toUpperCase() !== "POST") {
    sendJson(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED" }, { Allow: "POST" });
    return;
  }
  let body;
  try {
    body = await readJson(req, BODY_LIMIT_BYTES);
  } catch (error) {
    const status = Number(error?.statusCode) || 400;
    sendJson(res, status, { ok: false, code: "BAD_REQUEST", error: String(error?.message || error) });
    return;
  }
  try {
    const result = await performOp(root, body && typeof body === "object" ? body : {});
    sendJson(res, result.ok ? 200 : 400, result);
  } catch (error) {
    sendJson(res, 500, { ok: false, code: "STORAGE_FAILED", error: String(error?.message || error) });
  }
}

/**
 * The advertisement the desk reads at bundle eval. A file, not an inline
 * script: the desk's CSP is `script-src 'self'`.
 * @param {import("node:http").IncomingMessage} req @param {import("node:http").ServerResponse} res
 */
function handleNativeShellStorageScript(req, res) {
  if (!storageRoot()) {
    send(res, 404, "Not found", { "Content-Type": "text/plain" });
    return;
  }
  send(res, 200, [
    "window.AISystem6NativeShell = Object.freeze({",
    '  platform: "mac",',
    "  excludedApps: [],",
    '  storage: Object.freeze({ ready: true, endpoint: "/api/storage" }),',
    "});",
    "",
  ].join("\n"), {
    "Content-Type": "text/javascript; charset=utf-8",
    "Cache-Control": "no-store",
  });
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {number} limit
 * @returns {Promise<Record<string, unknown>>}
 */
function readJson(req, limit) {
  const declared = Number(req.headers?.["content-length"] || 0);
  if (Number.isFinite(declared) && declared > limit) {
    const error = Object.assign(new Error("Request body is too large."), { statusCode: 413 });
    return Promise.reject(error);
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("Request body is too large."), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(Object.assign(new Error("Expected JSON."), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

module.exports = {
  STORE_NAMES,
  SCRIPT_PATH,
  storageRoot,
  performOp,
  handleNativeStorageHealth,
  handleNativeStorageOp,
  handleNativeShellStorageScript,
};
