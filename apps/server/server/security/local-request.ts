

import type { IncomingMessage, ServerResponse } from "node:http";
import * as relayNodeModule from "../browse/relay-node.ts";
import net from "node:net";

import { sendJson } from "../lib/http.ts";
import { verifySignedMediaUrl } from "./media-signature.ts";

const modifyingMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const loopbackHostnames = new Set(["127.0.0.1", "::1", "localhost"]);
const defaultBrowserBridgeOrigins = Object.freeze([
  "https://system6.aaronlau.me",
  "https://boot-system6.pages.dev",
]);

// Paths a trusted public page may call on this Mac through the loopback
// bridge. Everything else — including pairing, consent and the audio files
// themselves — stays same-origin; audio crosses only with a signed URL.
const browserBridgeExactPaths = new Set([
  "/api/music/system",
  "/api/music/gamdl/status",
  "/api/music/gamdl/jobs",
  "/api/music/gamdl/sign",
]);
const browserBridgePrefixPaths = ["/api/music/gamdl/jobs/"];
const signedMediaPrefix = "/api/music/gamdl/files/";

function isBrowserBridgePath(pathname: string): boolean {
  return browserBridgeExactPaths.has(pathname)
    || browserBridgePrefixPaths.some((prefix) => pathname.startsWith(prefix));
}

function configuredBrowserBridgeOrigins(): Set<string> {
  return new Set([
    ...defaultBrowserBridgeOrigins,
    ...String(process.env.AI_SYSTEM6_BROWSER_BRIDGE_ORIGINS || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  ]);
}

function normalizedHostname(value: unknown): string {
  const text = String(value || "").trim().toLowerCase();
  if (!text) return "";
  return text.startsWith("[") && text.endsWith("]") ? text.slice(1, -1) : text;
}

function hostHeaderParts(value: unknown): { hostname: string; port: string } {
  const raw = String(value || "").trim();
  if (!raw) return { hostname: "", port: "" };
  try {
    const url = new URL(`http://${raw}`);
    return {
      hostname: normalizedHostname(url.hostname),
      port: url.port,
    };
  } catch {
    return { hostname: "", port: "" };
  }
}

function isLoopbackHostname(value: unknown): boolean {
  const hostname = normalizedHostname(value);
  if (loopbackHostnames.has(hostname)) return true;
  if (hostname.startsWith("::ffff:")) {
    return isLoopbackHostname(hostname.slice("::ffff:".length));
  }
  if (net.isIP(hostname) === 4) {
    return hostname.split(".")[0] === "127";
  }
  return false;
}

function requestPath(req: IncomingMessage): string {
  try {
    return new URL(req.url || "/", `http://${req.headers.host || "localhost"}`).pathname;
  } catch {
    return "/";
  }
}

/** The local server's request policy, fixed at start-up. */
interface LocalRequestPolicy {
  readonly allowLan: boolean;
  readonly allowedHostnames: Set<string>;
  readonly authToken: string;
  readonly browserBridgeOrigins: Set<string>;
  readonly host: string;
  readonly port: string;
}

function configuredLocalRequestPolicy(port: string | number): LocalRequestPolicy {
  const allowLan = process.env.AI_SYSTEM6_ALLOW_LAN === "1";
  const configuredHost = normalizedHostname(process.env.AI_SYSTEM6_HOST || "");
  const host = allowLan
    ? configuredHost || "0.0.0.0"
    : "127.0.0.1";
  const authToken = String(process.env.AI_SYSTEM6_AUTH_TOKEN || "");
  const browserBridgeOrigins = configuredBrowserBridgeOrigins();

  if (!allowLan && configuredHost && !isLoopbackHostname(configuredHost)) {
    throw new Error(
      "AI_SYSTEM6_HOST may leave loopback only when AI_SYSTEM6_ALLOW_LAN=1."
    );
  }
  if (allowLan && Buffer.byteLength(authToken, "utf8") < 24) {
    throw new Error(
      "LAN mode requires AI_SYSTEM6_AUTH_TOKEN with at least 24 bytes."
    );
  }

  const allowedHostnames = new Set(["127.0.0.1", "::1", "localhost"]);
  if (allowLan && configuredHost && !["0.0.0.0", "::"].includes(configuredHost)) {
    allowedHostnames.add(configuredHost);
  }

  return Object.freeze({
    allowLan,
    allowedHostnames,
    authToken,
    browserBridgeOrigins,
    host,
    port: String(port),
  });
}

function trustedBrowserBridgeOrigin(req: IncomingMessage, policy: LocalRequestPolicy): string {
  if (!isBrowserBridgePath(requestPath(req))) return "";
  const host = hostHeaderParts(req.headers.host);
  if (!isLoopbackHostname(host.hostname) || (host.port && host.port !== policy.port)) return "";
  const origin = String(req.headers.origin || "").trim();
  return policy.browserBridgeOrigins.has(origin) ? origin : "";
}

function applyBrowserBridgeCors(req: IncomingMessage, res: ServerResponse, policy: LocalRequestPolicy): boolean {
  const origin = trustedBrowserBridgeOrigin(req, policy);
  if (!origin) return false;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-AI-System-6-Bridge");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
  res.setHeader("Vary", "Origin, Access-Control-Request-Private-Network");
  return true;
}

function handleBrowserBridgePreflight(req: IncomingMessage, res: ServerResponse, policy: LocalRequestPolicy): boolean {
  if (String(req.method || "").toUpperCase() !== "OPTIONS") return false;
  if (!applyBrowserBridgeCors(req, res, policy)) return false;
  res.writeHead(204);
  res.end();
  return true;
}

function requestOriginIsTrusted(req: IncomingMessage, policy: LocalRequestPolicy): boolean {
  const _method = String(req.method || "GET").toUpperCase();
  const host = hostHeaderParts(req.headers.host);
  const tokenMatches =
    policy.allowLan
    && String(req.headers["x-ai-system-6-token"] || "") === policy.authToken;
  if (
    !host.hostname
    || (!policy.allowedHostnames.has(host.hostname) && !tokenMatches)
  ) {
    return false;
  }
  if (host.port && host.port !== policy.port) return false;

  const fetchSite = String(req.headers["sec-fetch-site"] || "").toLowerCase();
  const fetchDest = String(req.headers["sec-fetch-dest"] || "").toLowerCase();
  // #time-machine-frame loads archived pages via sandbox="allow-scripts"
  // (no allow-same-origin) so its content stays isolated from the app's
  // real origin. That opaqueness makes the browser report the frame's own
  // *navigation* to our same-server render route as Sec-Fetch-Site:
  // cross-site — indistinguishable, by that header alone, from a foreign
  // site embedding us. Sec-Fetch-Dest: iframe narrows the exception to
  // exactly that navigation, not to script-initiated fetch/XHR calls
  // against this or any other /api/* route.
  const isSandboxedRenderFrame =
    fetchSite === "cross-site"
    && fetchDest === "iframe"
    && requestPath(req) === "/api/time-machine/render";
  if (fetchSite === "cross-site" && !isSandboxedRenderFrame) return false;

  const origin = String(req.headers.origin || "").trim();
  // A request from a sandboxed iframe without allow-same-origin (the Time
  // Machine content frame) carries the literal header value "null", not an
  // absent header — new URL("null") throws, so without this check every
  // such request fell through to the catch below and was rejected as
  // untrusted. Treat it the same as no Origin header at all.
  if (!origin || origin === "null") {
    return isLoopbackHostname(req.socket?.remoteAddress || "")
      || (policy.allowLan && !!policy.authToken);
  }

  let parsedOrigin;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }
  if (!["http:", "https:"].includes(parsedOrigin.protocol)) return false;
  if (normalizedHostname(parsedOrigin.hostname) !== host.hostname) return false;
  const originPort = parsedOrigin.port
    || (parsedOrigin.protocol === "https:" ? "443" : "80");
  const requestPort = host.port || (parsedOrigin.protocol === "https:" ? "443" : "80");
  if (originPort !== requestPort) return false;

  return true;
}

function applySecurityHeaders(res: ServerResponse): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), geolocation=(), microphone=(self), payment=(), usb=()"
  );
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      // 'wasm-unsafe-eval' compiles WebAssembly and nothing else -- it does not
      // re-admit eval(). The in-browser embedding model (transformers.js plus
      // multilingual-e5-small, loaded from app/vendor/embed) is WebAssembly, so
      // without this it aborts at boot on every packaged Mac app and every
      // local run: "Refused to create a WebAssembly object". The two wasm games
      // already carry the same grant on their own asset paths in static.js.
      // youtube.com is the IFrame API script that owns One More Tune's player:
      // the platform's own handshake, play and state reporting, instead of this
      // app guessing at its postMessage protocol. The player itself is the
      // privacy-enhanced host (see frame-src below).
      "script-src 'self' 'wasm-unsafe-eval' https://challenges.cloudflare.com https://www.youtube.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      // Chrome ignores IPv6 literals in CSP host sources (the entry is parsed
      // as invalid and dropped), so http://[::1]:* only produced console noise
      // and never actually allowed anything. localhost covers the local model
      // endpoint for both address families.
      // audio-ssl.itunes.apple.com is One More Tune's question audio: the store
      // publishes these previews as promotional material for the recording, and
      // the project owner chose to play them rather than ship a silent quiz.
      // As of 2026-09-18 the owner records that permission covers both the
      // recordings and this delivery path, on professional advice; before that
      // the round said on its face that it did not. The URL stays opaque — no
      // title, no artwork — because that is anti-spoiler hygiene and has
      // nothing to do with rights. Allow only for this app's audio.
      // itunes.apple.com is the store's own search API, which names the
      // recording's store page: the Music app opens a store item, not a web
      // search, so the reveal resolves the song before it offers the link. No
      // key, no account, CORS-open, and the same service family as the audio
      // host above.
      // api.github.com is About's star count: one read when the window opens,
      // shown only if it answers.
      "connect-src 'self' http://127.0.0.1:* http://localhost:* https://audio-ssl.itunes.apple.com https://itunes.apple.com https://api.github.com",
      // media-src is the same audio on the path iOS uses: WebKit refuses these
      // store previews in decodeAudioData, so the quiz plays them through a
      // media element, and a policy with only connect-src silences the phone.
      // `data:` is the silent quarter-second the unlock plays inside the tap.
      // http://127.0.0.1:4173 is the writer's own Mac: a desk opened from
      // another loopback port plays Soundscape's downloads through the bridge.
      // `blob:` is a video file the writer chose on this machine: the
      // storyboard's keyframe import and Quick Draft's chat-recording frames
      // read it through a <video> element (a blob URL can only be minted by
      // this page from a local file).
      "media-src 'self' data: https://audio-ssl.itunes.apple.com http://127.0.0.1:4173 blob:",
      "worker-src 'self' blob:",
      // 'self' is for #time-machine-frame, which embeds our own
      // /api/time-machine/render endpoint (see routes/time-machine.js).
      // youtube-nocookie is One More Tune's reveal: after the answer is in, the
      // original ad plays in YouTube's own visible player with its own controls.
      // Nothing embeds it while a question is open — the film is the answer —
      // and nothing hides or crops it. The privacy-enhanced host is the one
      // that sets no profiling cookies before a person presses play.
      // The browse origin is Time Machine's web engine: proxied pages run
      // there, never on this origin (see server/browse/relay-node.js).
      // player.bilibili.com is About's film, mounted only after play is pressed.
      `frame-src 'self' https://challenges.cloudflare.com https://www.youtube-nocookie.com https://player.bilibili.com${browseFrameSource()}`,
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ].join("; ")
  );
}

// A cross-site <audio> request for downloaded music: no Origin to check, so
// it passes only with a valid path signature, and only on the loopback Host.
function isSignedMediaRequest(req: IncomingMessage, policy: LocalRequestPolicy): boolean {
  const method = String(req.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") return false;
  if (!requestPath(req).startsWith(signedMediaPrefix)) return false;
  const host = hostHeaderParts(req.headers.host);
  if (!isLoopbackHostname(host.hostname) || (host.port && host.port !== policy.port)) return false;
  return verifySignedMediaUrl(req.url);
}

function browseFrameSource(): string {
  try {
    const { browseConfig } = relayNodeModule;
    const config = browseConfig();
    return config.available ? ` ${config.origin}` : "";
  } catch {
    return "";
  }
}

async function runWithLocalRequestGuard(
  req: IncomingMessage,
  res: ServerResponse,
  policy: LocalRequestPolicy,
  handler: () => unknown
): Promise<unknown> {
  const pathname = requestPath(req);
  if (!pathname.startsWith("/api/")) return handler();
  const trustedBrowserBridge = applyBrowserBridgeCors(req, res, policy);
  const originTrusted = requestOriginIsTrusted(req, policy);
  // A validly signed audio request may be embedded by another origin however
  // it arrived: cross-site from a public page, or same-site from another
  // loopback port (which the Origin check already trusts).
  if (isSignedMediaRequest(req, policy)) {
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    if (!originTrusted && !trustedBrowserBridge) return handler();
  }
  // Routes read this to tell a public page on the bridge from the desk itself.
  (req as IncomingMessage & { aiSystem6BridgeOrigin?: string }).aiSystem6BridgeOrigin = trustedBrowserBridge && !originTrusted
    ? String(req.headers.origin || "")
    : "";
  if (!originTrusted && !trustedBrowserBridge) {
    sendJson(res, 403, {
      error: "Untrusted local request",
      code: "untrusted_local_request",
    });
    return;
  }

  // LAN mode: the desk on a phone uses Host = AI_SYSTEM6_HOST (already in
  // allowedHostnames). That same-origin browser must not need a custom header
  // the page cannot set. External / non-Host clients still send the token.
  if (policy.allowLan) {
    const lanHost = hostHeaderParts(req.headers.host);
    const hostTrusted = policy.allowedHostnames.has(lanHost.hostname);
    const tokenOk = String(req.headers["x-ai-system-6-token"] || "") === policy.authToken;
    if (!hostTrusted && !tokenOk) {
      sendJson(res, 401, {
        error: "Invalid LAN access token",
        code: "invalid_lan_token",
      });
      return;
    }
  }

  const method = String(req.method || "GET").toUpperCase();
  const contentType = String(req.headers["content-type"] || "").toLowerCase().split(";")[0]!.trim();
  const rawCloudFileUpload = method === "POST"
    && pathname === "/api/cloud/files"
    && new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]).has(contentType);
  if (
    modifyingMethods.has(method)
    && !rawCloudFileUpload
    && !contentType.startsWith("application/json")
  ) {
    sendJson(res, 415, {
      error: "Expected application/json",
      code: "unsupported_media_type",
    });
    return;
  }

  return handler();
}

export type { LocalRequestPolicy };
export {
  applySecurityHeaders,
  configuredBrowserBridgeOrigins,
  configuredLocalRequestPolicy,
  handleBrowserBridgePreflight,
  hostHeaderParts,
  isLoopbackHostname,
  requestOriginIsTrusted,
  runWithLocalRequestGuard,
};
