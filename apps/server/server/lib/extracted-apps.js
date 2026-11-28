// Extracted apps served from /apps/<id>/ (plan section 4): which ids exist,
// and the framed Content-Security-Policy each one gets. The policy is built
// from apps/desktop/apps.lock.json, never from an app's own manifest, so an
// app cannot widen its policy by publishing a new build. The static server and
// tooling/apps/vhost.mjs both read this module: one policy, two servers.

"use strict";

const fs = require("node:fs");
const path = require("node:path");

// The framed policy the three game prefixes get today.
const BASE_CSP = Object.freeze([
  ["default-src", ["'self'"]],
  ["script-src", ["'self'", "'wasm-unsafe-eval'"]],
  ["style-src", ["'self'", "'unsafe-inline'"]],
  ["img-src", ["'self'", "data:", "blob:"]],
  ["font-src", ["'self'", "data:"]],
  ["connect-src", ["'self'"]],
  ["worker-src", ["'self'", "blob:"]],
  ["object-src", ["'none'"]],
  ["base-uri", ["'none'"]],
  ["frame-ancestors", ["'self'"]],
]);

// Directives a lock entry may add sources to. Style, object, base and
// ancestors are not on the list: no lock entry can loosen them.
const EXTENDABLE = Object.freeze(["connect-src", "media-src", "img-src", "font-src", "frame-src", "worker-src", "script-src"]);

// Script hosts a lock entry may add: only what the desk's own policy already
// grants (security/local-request.js, script-src), so "nothing new is allowed"
// is enforced here rather than trusted (plan 9.5). Cloudflare's challenge
// script stays the desk's: the verification sheet is drawn outside the frame.
const SCRIPT_SOURCES = Object.freeze(["https://www.youtube.com"]);

// Host-owned trees: the kit and the conformance page. Never lock entries.
const RESERVED_IDS = Object.freeze(["_kit", "_conformance"]);

const SOURCE_PATTERN = /^(?:https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[^\s;,'"]*)?|http:\/\/127\.0\.0\.1:\d+|data:|blob:)$/;

function cspFor(entry) {
  const policy = new Map(BASE_CSP.map(([key, values]) => [key, [...values]]));
  for (const [directive, sources] of Object.entries(entry?.csp || {})) {
    if (!EXTENDABLE.includes(directive) || !Array.isArray(sources)) continue;
    if (!policy.has(directive)) policy.set(directive, ["'self'"]);
    const list = policy.get(directive);
    for (const source of sources) {
      if (directive === "script-src" && !SCRIPT_SOURCES.includes(source)) continue;
      if (SOURCE_PATTERN.test(String(source)) && !list.includes(source)) list.push(source);
    }
  }
  return [...policy].map(([key, values]) => `${key} ${values.join(" ")}`).join("; ");
}

const BASE_POLICY = cspFor(null);

let cached = { path: "", mtimeMs: -1, lock: null };
function readLock(lockPath) {
  try {
    const stat = fs.statSync(lockPath);
    if (cached.path === lockPath && cached.mtimeMs === stat.mtimeMs) return cached.lock;
    const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    cached = { path: lockPath, mtimeMs: stat.mtimeMs, lock };
    return lock;
  } catch {
    return { apps: [] };
  }
}

/**
 * The /apps/<id>/ request's app: { id, entry, csp } for a lock entry or a
 * reserved tree, null for anything else (served as 404).
 * @param {string} relative  normalised path below the static root, e.g. "apps/one-more-thing/tune/index.html"
 * @param {string} lockPath
 */
function extractedAppFor(relative, lockPath) {
  const match = /^apps\/([^/]+)\/./.exec(relative);
  if (!match) return null;
  const id = match[1];
  if (RESERVED_IDS.includes(id)) return { id, entry: null, csp: BASE_POLICY };
  const entry = (readLock(lockPath).apps || []).find((app) => app?.id === id) || null;
  return entry ? { id, entry, csp: cspFor(entry) } : null;
}

/**
 * AIS6_APP_DEV=<id>=<path>[,<id>=<path>…]: serve a local checkout for an id
 * while developing it. Ignored when the server is shell-owned or a release
 * build is running.
 */
function devOverrides(env = process.env, { shellOwned = false } = {}) {
  const overrides = new Map();
  if (shellOwned || env.AI_SYSTEM6_BUILD || !env.AIS6_APP_DEV) return overrides;
  for (const pair of String(env.AIS6_APP_DEV).split(",")) {
    const index = pair.indexOf("=");
    if (index <= 0) continue;
    const id = pair.slice(0, index).trim();
    const dir = pair.slice(index + 1).trim();
    if (/^[a-z][a-z0-9-]{1,40}$/.test(id) && dir && path.isAbsolute(dir)) overrides.set(id, path.resolve(dir));
  }
  return overrides;
}

module.exports = { BASE_CSP, BASE_POLICY, EXTENDABLE, SCRIPT_SOURCES, RESERVED_IDS, cspFor, extractedAppFor, devOverrides, readLock };
