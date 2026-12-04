

import * as sharedCloudBudgetModule from "../shared-cloud-budget.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import crypto from "node:crypto";
import net from "node:net";

import { sendJson, readJsonBody, withTimeoutSignal } from "../lib/http.ts";
import { isPublicDeployment } from "../runtime-profile.ts";

const SESSION_COOKIE = "ai_system6_public_session";
const SESSION_TTL_SECONDS = 4 * 60 * 60;
const MAC_SHARED_TOKEN_TTL_SECONDS = 30 * 60;
// Rendered as data-action on the widget and echoed back by siteverify. Keep
// the client, the capabilities payload, and the verification check in step:
// changing this on one side alone rejects every token.
const TURNSTILE_ACTION = "turnstile-spin-v2";
const MIN_SESSION_SECRET_BYTES = 32;
const PUBLIC_ORIGIN = String(
  process.env.AI_SYSTEM6_PUBLIC_ORIGIN || "https://system6.aaronlau.me"
).replace(/\/$/, "");
const PUBLIC_HOST = new URL(PUBLIC_ORIGIN).host;
const TRUST_PROXY_MODE = String(process.env.AI_SYSTEM6_TRUST_PROXY || "").trim().toLowerCase();
if (TRUST_PROXY_MODE && !new Set(["cloudflare", "nginx"]).has(TRUST_PROXY_MODE)) {
  throw new Error("AI_SYSTEM6_TRUST_PROXY must be either cloudflare or nginx.");
}

const unprotectedPaths = new Set([
  "/healthz",
  "/readyz",
  "/api/version",
  "/api/capabilities",
  "/api/cloud/models",
  "/api/session/turnstile",
  "/api/session/status",
]);
const selfAuthenticatedPaths = new Set([
  "/api/session/mac-token",
  // Embeddings are indexed in the background, before a writer has connected
  // Website AI, so demanding a Turnstile session here would mean the first
  // semantic search of a visit falls back to a model in the browser — the
  // problem this route exists to remove. The request is same-origin and the
  // credential that pays is downstream: this route forwards to the Pages
  // deployment with a relay token, and that ledger's daily ceiling is what
  // bounds it, not the session.
  "/api/cloud/embeddings",
]);

// A short list of its own, because "no session" and "no limits" are different
// things. The quiz's three routes belong here: a challenge link is sent to be
// played, and the person opening it has no session yet, so asking them to prove
// they are a person is a door in front of the whole point of a shared round.
// What the authority hands out is a session-scoped question with opaque tokens
// and no answer, and the deck it draws from is already public in the browser —
// so the session check buys nothing here. The address window still applies:
// without a session there is no per-session bucket to charge, and a caller who
// asks for a hundred rounds a minute is a caller to slow down.
const sessionFreePaths = new Set([
  "/api/one-more-tune/round",
  "/api/one-more-tune/answer",
  "/api/one-more-tune/report",
  // The question's own sound, relayed by this host when the reader's network
  // cannot reach the store's CDN. Asking somebody to pass a challenge before
  // they may hear question one is the same door this list already refuses.
  "/api/one-more-tune/preview",
]);

// Content doors with children. 潮汐信笺 reads the blog's already-public pack
// through this fixed proxy, with no caller-supplied URL and no writer data; a
// Turnstile challenge in front of a public article would only make the reader
// unable to open its first page. The address window still applies.
const sessionFreePrefixes = new Set(["/api/aaron-blog"]);

/**
 * A verified session as routes read it: its nonce, plus whatever else the
 * signed payload carried (v, iat, exp, scope). An anonymous identity minted
 * after a Turnstile check has only the nonce.
 */
interface SessionIdentity {
  nonce: string;
  [key: string]: unknown;
}

/** A verified guest-bridge invitation: the desk it names and its nonce. */
interface GuestBridgeInvitation extends SessionIdentity {
  desk: string;
}

function isSessionFree(pathname: string): boolean {
  if (sessionFreePaths.has(pathname)) return true;
  for (const prefix of sessionFreePrefixes) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return true;
  }
  return false;
}

interface FixedWindow {
  startedAt: number;
  lastUsedAt: number;
  count: number;
}

class TtlLruWindows {
  maxEntries: number;
  ttlMs: number;
  entries: Map<string, FixedWindow>;

  constructor(maxEntries: number, ttlMs: number) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
    this.entries = new Map();
  }

  prune(now = Date.now()) {
    for (const [key, value] of this.entries) {
      if (now - value.lastUsedAt >= this.ttlMs) this.entries.delete(key);
    }
    while (this.entries.size > this.maxEntries) {
      // The map is not empty here (its size exceeds maxEntries), so a first key exists.
      this.entries.delete(this.entries.keys().next().value as string);
    }
  }

  consume(key: string, limit: number, durationMs: number, now: number = Date.now()): boolean {
    this.prune(now);
    const current = this.entries.get(key);
    if (!current || now - current.startedAt >= durationMs) {
      this.entries.delete(key);
      this.entries.set(key, { startedAt: now, lastUsedAt: now, count: 1 });
      this.prune(now);
      return true;
    }
    this.entries.delete(key);
    current.lastUsedAt = now;
    this.entries.set(key, current);
    if (current.count >= limit) return false;
    current.count += 1;
    return true;
  }

  get size() {
    return this.entries.size;
  }
}

const generalWindows = new TtlLruWindows(5000, 15 * 60 * 1000);
const turnstileWindows = new TtlLruWindows(5000, 15 * 60 * 1000);
// Both windows above are keyed on the session nonce, and a session cookie is a
// bearer token: whoever holds it can present it from any client, in parallel,
// until it expires. So the session is not an identity, and a limit keyed on it
// counts cookies rather than callers. These two count the caller.
const addressWindows = new TtlLruWindows(5000, 15 * 60 * 1000);
const addressCloudDayWindows = new TtlLruWindows(5000, 25 * 60 * 60 * 1000);
const ADDRESS_REQUESTS_PER_MINUTE = boundedLimit(
  process.env.AI_SYSTEM6_PUBLIC_ADDRESS_REQUESTS_PER_MINUTE,
  300
);
// One address may take part of the site's daily shared allowance, never all of
// it. The default is half the pool: a household or an office behind one
// address is well inside it, while a farm running many harvested cookies from
// one machine stops being paid for its extra cookies.
const ADDRESS_DAILY_CLOUD_REQUESTS = boundedLimit(
  process.env.AI_SYSTEM6_PUBLIC_ADDRESS_DAILY_CLOUD_REQUESTS,
  0
);

function boundedLimit(value: unknown, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
}

// The shared allowance resets at UTC midnight, so the address share names the
// same moment. A Retry-After that names a later time than the pool's own reset
// would tell the caller to wait for nothing.
function secondsUntilUtcReset(now: Date = new Date()): number {
  const reset = new Date(now);
  reset.setUTCHours(24, 0, 0, 0);
  return Math.max(1, Math.ceil((reset.getTime() - now.getTime()) / 1000));
}

function addressDailyCloudRequests(): number {
  if (ADDRESS_DAILY_CLOUD_REQUESTS > 0) return ADDRESS_DAILY_CLOUD_REQUESTS;
  const { sharedCloudBudgetConfig } = sharedCloudBudgetModule;
  return Math.max(1, Math.ceil(sharedCloudBudgetConfig().dailyRequestLimit / 2));
}
/** @type {Map<string, number>} */
const activeBySession = new Map<string, number>();
const activeByGroup = new Map<string, number>([
  ["cloud", 0],
  ["cloud-files", 0],
  ["reader", 0],
  ["cmf", 0],
]);
const macSharedPaths = new Set([
  "/api/cloud/chat",
  "/api/cloud/quota",
  "/api/cloud/status",
]);

function base64urlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function signingSecret(): string {
  return String(process.env.AI_SYSTEM6_SESSION_SECRET || "");
}

function sessionSecretConfigured(): boolean {
  return Buffer.byteLength(signingSecret(), "utf8") >= MIN_SESSION_SECRET_BYTES;
}

function sign(value: string): string {
  return crypto.createHmac("sha256", signingSecret()).update(value).digest("base64url");
}

function parseCookies(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  String(req.headers.cookie || "").split(";").forEach((part) => {
    const index = part.indexOf("=");
    if (index < 1) return;
    out[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  });
  return out;
}

function sessionFromRequest(req: IncomingMessage | null | undefined): SessionIdentity | null {
  if (!sessionSecretConfigured()) return null;
  // TODO(server-ts): parseCookies reads req.headers without a guard, so a
  // missing req throws here exactly as before; the type admits it because
  // preparePublicCloudCall passes its optional req straight through.
  const token = parseCookies(req as IncomingMessage)[SESSION_COOKIE] || "";
  const separator = token.lastIndexOf(".");
  if (separator < 1) return null;
  const encoded = token.slice(0, separator);
  const suppliedSignature = token.slice(separator + 1);
  const expectedSignature = sign(encoded);
  const suppliedBuffer = Buffer.from(suppliedSignature);
  const expectedBuffer = Buffer.from(expectedSignature);
  if (
    suppliedBuffer.length !== expectedBuffer.length
    || !crypto.timingSafeEqual(suppliedBuffer, expectedBuffer)
  ) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (
      payload?.v !== 1
      || typeof payload.nonce !== "string"
      || payload.nonce.length < 16
      || !Number.isFinite(payload.exp)
      || payload.exp <= now
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function bearerToken(req: IncomingMessage): string {
  const authorization = String(req.headers.authorization || "").trim();
  const match = authorization.match(/^Bearer\s+(\S+)$/i);
  return match?.[1] || "";
}

function macSharedSessionFromRequest(req: IncomingMessage): SessionIdentity | null {
  if (!sessionSecretConfigured()) return null;
  const token = bearerToken(req);
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "m1") return null;
  // parts.length is 3 (checked above).
  const encoded = parts[1]!;
  const suppliedSignature = parts[2]!;
  const expectedSignature = sign(`mac-shared.${encoded}`);
  const suppliedBuffer = Buffer.from(suppliedSignature);
  const expectedBuffer = Buffer.from(expectedSignature);
  if (
    suppliedBuffer.length !== expectedBuffer.length
    || !crypto.timingSafeEqual(suppliedBuffer, expectedBuffer)
  ) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (
      payload?.v !== 1
      || payload.scope !== "mac-shared"
      || typeof payload.nonce !== "string"
      || payload.nonce.length < 16
      || !Number.isFinite(payload.exp)
      || payload.exp <= now
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function sharedSessionFromRequest(req: IncomingMessage): SessionIdentity | null {
  return sessionFromRequest(req) || macSharedSessionFromRequest(req);
}

function issueMacSharedToken(
  session: { nonce?: unknown } | null | undefined
): { token: string; expiresIn: number; expiresAt: string } | null {
  if (!sessionSecretConfigured() || !session?.nonce) return null;
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    v: 1,
    scope: "mac-shared",
    iat: now,
    exp: now + MAC_SHARED_TOKEN_TTL_SECONDS,
    nonce: String(session.nonce),
  };
  const encoded = base64urlJson(payload);
  return {
    token: `m1.${encoded}.${sign(`mac-shared.${encoded}`)}`,
    expiresIn: MAC_SHARED_TOKEN_TTL_SECONDS,
    expiresAt: new Date(payload.exp * 1000).toISOString(),
  };
}

const GUEST_BRIDGE_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * An invitation to one desk. The writer mints it on their own page and hands
 * it to the agent out of band; it names the desk, so a guest can never reach
 * a stranger's browser on the same public deployment.
 *
 * @param {string} deskId
 */
function issueGuestBridgeToken(deskId: unknown): { token: string; expiresIn: number; expiresAt: string } | null {
  const desk = String(deskId || "");
  if (!sessionSecretConfigured() || !/^[A-Za-z0-9_-]{8,64}$/.test(desk)) return null;
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    v: 1,
    scope: "mcp-guest",
    iat: now,
    exp: now + GUEST_BRIDGE_TOKEN_TTL_SECONDS,
    desk,
    nonce: crypto.randomBytes(18).toString("base64url"),
  };
  const encoded = base64urlJson(payload);
  return {
    token: `g1.${encoded}.${sign(`mcp-guest.${encoded}`)}`,
    expiresIn: GUEST_BRIDGE_TOKEN_TTL_SECONDS,
    expiresAt: new Date(payload.exp * 1000).toISOString(),
  };
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @returns {{ desk: string, exp: number } | null}
 */
function guestBridgeTokenFromRequest(req: IncomingMessage): GuestBridgeInvitation | null {
  if (!sessionSecretConfigured()) return null;
  const parts = bearerToken(req).split(".");
  if (parts.length !== 3 || parts[0] !== "g1") return null;
  const [, encoded, suppliedSignature] = parts as [string, string, string]; // length checked above
  const expectedSignature = sign(`mcp-guest.${encoded}`);
  const supplied = Buffer.from(suppliedSignature);
  const expected = Buffer.from(expectedSignature);
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (
      payload?.v !== 1
      || payload.scope !== "mcp-guest"
      || typeof payload.desk !== "string"
      || !/^[A-Za-z0-9_-]{8,64}$/.test(payload.desk)
      || typeof payload.nonce !== "string"
      || payload.nonce.length < 16
      || !Number.isFinite(payload.exp)
      || payload.exp <= now
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function issueSessionCookie() {
  if (!sessionSecretConfigured()) return "";
  const now = Math.floor(Date.now() / 1000);
  const encoded = base64urlJson({
    v: 1,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
    nonce: crypto.randomBytes(18).toString("base64url"),
  });
  return [
    `${SESSION_COOKIE}=${encoded}.${sign(encoded)}`,
    "Path=/api",
    `Max-Age=${SESSION_TTL_SECONDS}`,
    "HttpOnly",
    "Secure",
    "SameSite=Strict",
  ].join("; ");
}

function normalizeClientIp(value: unknown): string {
  let candidate = String(Array.isArray(value) ? value[0] : value || "").trim();
  if (!candidate || candidate.includes(",")) return "";
  if (candidate.startsWith("[") && candidate.endsWith("]")) candidate = candidate.slice(1, -1);
  const zoneIndex = candidate.indexOf("%");
  if (zoneIndex > 0) candidate = candidate.slice(0, zoneIndex);
  if (candidate.toLowerCase().startsWith("::ffff:")) {
    const mapped = candidate.slice("::ffff:".length);
    if (net.isIP(mapped) === 4) return mapped;
  }
  return net.isIP(candidate) ? candidate.toLowerCase() : "";
}

function clientIp(req: IncomingMessage): string {
  const remote = normalizeClientIp(req.socket?.remoteAddress) || "unknown";
  if (TRUST_PROXY_MODE === "cloudflare") {
    return normalizeClientIp(req.headers["cf-connecting-ip"]) || remote;
  }
  if (TRUST_PROXY_MODE === "nginx") {
    return normalizeClientIp(req.headers["x-real-ip"]) || remote;
  }
  return remote;
}

function consumeFixedWindow(container: TtlLruWindows, key: string, limit: number, durationMs: number): boolean {
  return container.consume(key, limit, durationMs);
}

function requestPath(req: IncomingMessage): string {
  try {
    return new URL(req.url || "/", `http://${req.headers.host || PUBLIC_HOST}`).pathname;
  } catch {
    return "/";
  }
}

// Routes that call the model from the server rather than proxying the
// browser's own call. They spend the same shared allowance as /api/cloud/chat,
// so they belong to the same concurrency group. A path that is absent here
// carries no group, and a group is what the concurrency limits are keyed on:
// before these three were listed, one verified session could hold an unbounded
// number of them open at once and empty the day's whole token pool in a burst,
// instead of drawing it down two calls at a time.
const serverSideModelPaths = new Set([
  "/api/draft/thesis",
  "/api/subtitles/translate",
  "/api/bureaucracy/captions",
  "/api/vision/analyze",
]);
// /api/agent-cloud/runs is deliberately absent. A run has its own allowance
// (agent-cloud/allowance.js: session runs, site daily runs and tokens), and the
// group's address daily share counts chat requests, so a start must not spend
// it. A start returns 202 at once; one active run per session and one container
// host-wide are enforced in agent-cloud/runs.js.
//
// A run's changes, stop and discard do hold a slot, in their own group: a
// finished run's changes are read, diffed and serialised (up to ~16 MB) on the
// first request, so one session gets one of these at a time and the host two.
// /events is left out: its stream stays open for the whole run, and holding a
// slot with it would refuse that same session's stop.
const agentCloudRunAction = /^\/api\/agent-cloud\/runs\/run-[a-f0-9-]{36}\/(?:changes|stop|discard)$/;

// Routes that read a corpus or the network on the caller's behalf. They cost
// the host bandwidth, CPU and its standing with the sites it reads, not the
// model account, so they share the reader pool.
const corpusReadPrefixes = [
  "/api/reader",
  "/api/search",
  "/api/endfield/search",
  "/api/endfield/ask",
  "/api/time-machine",
  // Bonsai City's real-place import reads OpenStreetMap, terrain tiles and
  // place search: shared public services, so the reader pool bounds it.
  "/api/bonsai/",
];

function requestGroup(pathname: string): string {
  if (pathname.startsWith("/api/cmf/")) return "cmf";
  if (pathname === "/api/cloud/files") return "cloud-files";
  if (agentCloudRunAction.test(pathname)) return "agent-cloud";
  if (pathname.startsWith("/api/cloud/")) return "cloud";
  if (serverSideModelPaths.has(pathname)) return "cloud";
  if (corpusReadPrefixes.some((prefix) => pathname.startsWith(prefix))) return "reader";
  return "";
}

function validateRequestOrigin(req: IncomingMessage): boolean {
  const host = String(req.headers.host || "").toLowerCase();
  if (host !== PUBLIC_HOST.toLowerCase()) return false;
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method || "GET")) return true;
  return String(req.headers.origin || "").replace(/\/$/, "") === PUBLIC_ORIGIN;
}

async function validateTurnstileToken(
  token: string,
  req: IncomingMessage,
  allowedHostnames: Array<string | undefined> = [PUBLIC_HOST.split(":")[0]]
): Promise<boolean> {
  const secret = String(process.env.TURNSTILE_SECRET || "");
  if (!secret) throw new Error("Turnstile is not configured.");
  const timeout = withTimeoutSignal(null, 10000);
  try {
    const body = new URLSearchParams({
      secret,
      response: token,
      remoteip: clientIp(req),
      idempotency_key: crypto.randomUUID(),
    });
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        signal: timeout.signal,
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      }
    );
    const result = (await response.json()) as { success?: unknown; hostname?: unknown; action?: unknown } | null;
    // Canonical gate: nothing passes without an explicit success === true.
    if (!response.ok || result?.success !== true) return false;
    // Defence in depth: the token must also have been solved on this host and
    // carry the action our widget renders with.
    const hostname = String(result.hostname || "").trim().toLowerCase();
    const allowed = new Set(allowedHostnames.map((value) => String(value || "").trim().toLowerCase()));
    // result is non-null here: result?.success was true above.
    return allowed.has(hostname)
      && result!.action === TURNSTILE_ACTION;
  } finally {
    timeout.cleanup();
  }
}

async function verifyTurnstileAttempt(
  token: string,
  req: IncomingMessage,
  allowedHostnames?: Array<string | undefined>
): Promise<{ ok: boolean; status: number; code: string; error: string; retryAfter: number }> {
  if (!process.env.TURNSTILE_SECRET) {
    return {
      ok: false,
      status: 503,
      code: "turnstile_not_configured",
      error: "Turnstile is not configured.",
      retryAfter: 0,
    };
  }
  if (!consumeFixedWindow(turnstileWindows, clientIp(req), 10, 10 * 60 * 1000)) {
    return {
      ok: false,
      status: 429,
      code: "rate_limited",
      error: "Too many verification attempts",
      retryAfter: 60,
    };
  }
  let valid = false;
  try {
    valid = !!token
      && token.length <= 2048
      && await validateTurnstileToken(token, req, allowedHostnames);
  } catch (error) {
    console.error("Turnstile validation failed:", (error as Error).message);
  }
  return valid
    ? { ok: true, status: 200, code: "", error: "", retryAfter: 0 }
    : { ok: false, status: 403, code: "turnstile_failed", error: "Verification failed", retryAfter: 0 };
}

function macTurnstileHostnames(): Array<string | undefined> {
  return [PUBLIC_HOST.split(":")[0], "localhost", "127.0.0.1"];
}

function anonymousSessionIdentity(): SessionIdentity {
  return { nonce: crypto.randomBytes(18).toString("base64url") };
}

async function handleTurnstileSession(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!isPublicDeployment) {
    sendJson(res, 404, { error: "Not found" });
    return;
  }
  if (!validateRequestOrigin(req)) {
    sendJson(res, 403, { error: "Invalid request origin", code: "invalid_origin" });
    return;
  }
  const body = await readJsonBody(req, { limitBytes: 4096 });
  const token = String(body.token || "");
  const verification = await verifyTurnstileAttempt(token, req, [PUBLIC_HOST.split(":")[0]]);
  if (!verification.ok) {
    sendJson(res, verification.status, {
      error: verification.error,
      code: verification.code,
    }, verification.retryAfter ? { "Retry-After": String(verification.retryAfter) } : {});
    return;
  }
  const sessionCookie = issueSessionCookie();
  if (!sessionCookie) {
    sendJson(res, 503, { error: "Session signing is not configured.", code: "session_not_configured" });
    return;
  }
  sendJson(res, 200, { verified: true, expires_in: SESSION_TTL_SECONDS }, {
    "Set-Cookie": sessionCookie,
    "Cache-Control": "no-store",
  });
}

/**
 * Guard one public request and hold its concurrency slot until `handler`
 * completes. Local deployment calls the handler directly.
 *
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 * @param {() => void | Promise<void>} handler
 */
async function runWithPublicGuard(req: IncomingMessage, res: ServerResponse, handler: () => unknown): Promise<unknown> {
  if (!isPublicDeployment) return handler();
  const pathname = requestPath(req);
  if (unprotectedPaths.has(pathname)) return handler();
  if (!pathname.startsWith("/api/")) return handler();
  if (!validateRequestOrigin(req)) {
    sendJson(res, 403, { error: "Invalid request origin", code: "invalid_origin" });
    return;
  }
  if (selfAuthenticatedPaths.has(pathname)) return handler();

  const session = sessionFromRequest(req)
    || (macSharedPaths.has(pathname) ? macSharedSessionFromRequest(req) : null);
  if (!session && !isSessionFree(pathname)) {
    sendJson(res, 401, {
      error: "Verification required",
      code: "verification_required",
    });
    return;
  }

  if (session && !consumeFixedWindow(generalWindows, session.nonce, 120, 60 * 1000)) {
    sendJson(res, 429, { error: "Request rate limit exceeded", code: "rate_limited" }, {
      "Retry-After": "5",
    });
    return;
  }

  const address = clientIp(req);
  if (!consumeFixedWindow(addressWindows, address, ADDRESS_REQUESTS_PER_MINUTE, 60 * 1000)) {
    sendJson(res, 429, {
      error: "Too many requests from this address",
      code: "address_rate_limited",
      detail: "This address has sent more requests in the last minute than the site accepts. Wait a minute and continue.",
    }, { "Retry-After": "60" });
    return;
  }

  const group = requestGroup(pathname);

  // The shared model allowance is the one pool that costs real money, and it
  // is small enough that one caller can take all of it. This keeps a share for
  // everyone else; the persisted budget still holds the absolute ceiling.
  if (group === "cloud") {
    const dailyLimit = addressDailyCloudRequests();
    if (!consumeFixedWindow(addressCloudDayWindows, address, dailyLimit, 24 * 60 * 60 * 1000)) {
      sendJson(res, 429, {
        error: "This address has used its share of the site's daily model allowance",
        code: "address_daily_cloud_limit",
        detail: `The site shares one daily model allowance between everyone, and one address may take at most ${dailyLimit} requests of it. Try again tomorrow, or set your own API key in Control Panel.`,
      }, { "Retry-After": String(secondsUntilUtcReset()) });
      return;
    }
  }

  const globalLimit = group === "cmf" ? 1
    : group === "agent-cloud" ? 2
    : group === "cloud-files" ? 4
      : group === "cloud" ? 8
        : group === "reader" ? 4
          : Infinity;
  const sessionLimit = group ? (group === "cloud" ? 2 : 1) : Infinity;
  // A session-free caller has no bucket of its own to charge, so it is bounded
  // by the group ceiling and by the address window above and nothing else.
  const sessionKey = session ? `${session.nonce}:${group}` : "";
  if (
    group
    && (
      (activeByGroup.get(group) || 0) >= globalLimit
      || (sessionKey && (activeBySession.get(sessionKey) || 0) >= sessionLimit)
    )
  ) {
    sendJson(res, 429, { error: "Server is at its concurrency limit", code: "busy" }, {
      "Retry-After": "5",
    });
    return;
  }

  if (group) {
    activeByGroup.set(group, (activeByGroup.get(group) || 0) + 1);
    if (sessionKey) activeBySession.set(sessionKey, (activeBySession.get(sessionKey) || 0) + 1);
  }
  try {
    await handler();
  } finally {
    if (group) {
      activeByGroup.set(group, Math.max(0, (activeByGroup.get(group) || 1) - 1));
      if (sessionKey) {
        const next = Math.max(0, (activeBySession.get(sessionKey) || 1) - 1);
        if (next) activeBySession.set(sessionKey, next);
        else activeBySession.delete(sessionKey);
      }
    }
  }
}

function publicReadiness(): { ready: boolean; missing: string[] } {
  if (!isPublicDeployment) return { ready: true, missing: [] };
  const missing: string[] = [];
  if (!sessionSecretConfigured()) {
    missing.push(`AI_SYSTEM6_SESSION_SECRET (minimum ${MIN_SESSION_SECRET_BYTES} bytes)`);
  }
  if (!process.env.TURNSTILE_SECRET) missing.push("TURNSTILE_SECRET");
  if (!process.env.TURNSTILE_SITE_KEY) missing.push("TURNSTILE_SITE_KEY");
  return { ready: missing.length === 0, missing };
}

const rateLimitStateForTests = () => ({
    general: generalWindows.size,
    turnstile: turnstileWindows.size,
    address: addressWindows.size,
    addressCloudDay: addressCloudDayWindows.size,
  });
export type { GuestBridgeInvitation, SessionIdentity };
export {
  PUBLIC_ORIGIN,
  PUBLIC_HOST,
  SESSION_TTL_SECONDS,
  MAC_SHARED_TOKEN_TTL_SECONDS,
  TURNSTILE_ACTION,
  handleTurnstileSession,
  runWithPublicGuard,
  publicReadiness,
  sessionFromRequest,
  sharedSessionFromRequest,
  macSharedSessionFromRequest,
  issueGuestBridgeToken,
  guestBridgeTokenFromRequest,
  issueMacSharedToken,
  issueSessionCookie,
  verifyTurnstileAttempt,
  macTurnstileHostnames,
  anonymousSessionIdentity,
  clientIp,
  normalizeClientIp,
  requestGroup,
  TtlLruWindows,
  addressDailyCloudRequests,
  rateLimitStateForTests,
};
