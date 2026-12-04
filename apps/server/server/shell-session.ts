

// A shell-owned listener never adopts another process just because it serves
// HTTP 200. This proof is private to the backend and its own Node child.
import * as runtimeProfileModule from "./runtime-profile.ts";
import * as moduleModule from "node:module";
import crypto from "node:crypto";
import { sendJson } from "./lib/http.ts";
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { appVersion, appBuild, appSourceCommit, desktopRoot } from "./lib/build-info.ts";
import { agentToken } from "./agent/agent-token.ts";

const token = String(process.env.AI_SYSTEM6_SHELL_TOKEN || "");
const parentPid = Number(process.env.AI_SYSTEM6_SHELL_PARENT_PID || 0);
const owned = !runtimeProfileModule.isPublicDeployment && /^[a-f0-9]{64}$/.test(token) && Number.isSafeInteger(parentPid) && parentPid > 1;

// The source is the desk's TypeScript (a classic script with type
// annotations); Node's own type stripping turns it back into the script the
// bootstrap page runs. Node marks stripTypeScriptTypes experimental and warns
// once; that one notice is dropped here, every other warning passes.
let fingerprintScript: string | null = null;
function fingerprintSource() {
  if (fingerprintScript === null) {
    const source = readFileSync(path.join(desktopRoot, "app/core/storage-fingerprint.ts"), "utf8");
    const emitWarning = process.emitWarning;
    process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
      if (String(warning).includes("stripTypeScriptTypes")) return undefined;
      return (emitWarning as (...args: unknown[]) => void).call(process, warning, ...rest);
    }) as typeof process.emitWarning;
    try {
      // required here, not at load: only an owned shell's bootstrap needs it
      fingerprintScript = moduleModule.stripTypeScriptTypes(source);
    } finally {
      process.emitWarning = emitWarning;
    }
  }
  return fingerprintScript;
}

function handleShellSession(req: IncomingMessage, res: ServerResponse): boolean {
  const path = (req.url || "").split("?")[0];
  const loopback = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "");
  if (["/api/shell/bootstrap", "/api/shell/bootstrap.js"].includes(path ?? "")) {
    if (!owned || req.method !== "GET" || !loopback) {
      sendJson(res, 404, { error: "Not found" }, { "Cache-Control": "no-store" });
    } else {
      // /api always bypasses the previous browser service worker. Remove only
      // derived offline caches; projects and browser storage remain intact.
      // Before anything else, measure storage exactly as the previous app left
      // it: no desk code has run on this origin yet, so nothing can have written.
      // The updater's health gate compares this arrival fingerprint.
      const script = `${fingerprintSource()}\n(async()=>{try{try{await window.AISystem6StorageFingerprint.recordArrival();}catch{}if(navigator.serviceWorker){const registrations=await navigator.serviceWorker.getRegistrations();await Promise.all(registrations.filter(r=>[r.active,r.waiting,r.installing].some(w=>w&&new URL(w.scriptURL).pathname==="/sw.js")).map(r=>r.unregister()));}if(window.caches){await Promise.all((await caches.keys()).filter(n=>n.startsWith("ais6-")).map(n=>caches.delete(n)));}location.replace("/");}catch{document.body.textContent="Could not prepare the local application. Please restart.";}})();`;
      res.writeHead(200, { "Content-Type": path?.endsWith(".js") ? "text/javascript; charset=utf-8" : "text/html; charset=utf-8", "Cache-Control": "no-store" });
      // Silent handoff: this page only clears the previous service worker's
      // derived caches and hands over to "/". The desk's own boot screen owns
      // the visible "starting" message; printing it here as well showed the
      // same sentence twice, once here unstyled.
      res.end(path?.endsWith(".js") ? script : '<!doctype html><meta charset="utf-8"><title>AI System 6</title><style>html{background:#e9e9e9}</style><body><script src="/api/shell/bootstrap.js"></script>');
    }
    return true;
  }
  if (path !== "/api/shell/identity") return false;
  const supplied = String(req.headers["x-ai-system6-shell-token"] || "");
  const valid = owned && req.method === "GET" && /^[a-f0-9]{64}$/.test(supplied)
    && crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(token))
    && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "");
  if (!valid) sendJson(res, 404, { error: "Not found" }, { "Cache-Control": "no-store" });
  else sendJson(res, 200, {
    version: appVersion, build: appBuild, sourceCommit: appSourceCommit,
    pid: process.pid, parentPid,
    // D7: the per-boot token for the local /api/agent routes. Only the proven
    // shell reads this — it hands the token to the page at load.
    agentToken,
  }, { "Cache-Control": "no-store" });
  return true;
}

function watchShellParent(onDeath: () => void): NodeJS.Timeout | null {
  if (!owned) return null;
  const timer = setInterval(() => {
    try { process.kill(parentPid, 0); }
    catch { clearInterval(timer); onDeath(); }
  }, 500);
  timer.unref();
  return timer;
}

export { owned as shellOwned, handleShellSession, watchShellParent };
