// Agent executor broker.
//
// The server holds no project state: the browser page owns IndexedDB. A guest
// agent that reaches /mcp therefore never touches a record directly. Each tool
// call is forwarded down one Server-Sent Events stream to the page (the
// executor), the page performs it against its own stores, and answers on
// POST /api/agent/executor/reply. This module is that in-memory relay plus the
// per-session table for connected guests. Nothing here survives a restart, on
// purpose: approvals live in the page's settings, not in this process.
//
// One desk or many. On this Mac there is one desk, so a second page taking
// the role replaces the first and is told so. On the public deployment every
// visitor's browser is its own desk, so executors are kept side by side and a
// guest must say which desk it was invited to: the invitation is a signed
// token naming that desk (security/public-session.js issues it). Without that
// pairing a guest would reach whichever stranger loaded the page last.



import crypto from "node:crypto";

import { isPublicDeployment } from "./runtime-profile.ts";
import type { ServerResponse } from "node:http";

interface Executor {
  id: string;
  deskId: string;
  res: ServerResponse;
  connectedAt: number;
  ping: NodeJS.Timeout;
}
interface ExecutorReply { ok: boolean; result?: unknown; error?: string; changedUris?: string[] }
interface GuestSession {
  id: string;
  deskId: string;
  name: string;
  purpose: string;
  requestedPrivilege: string;
  approval: { status: string; privilege: string; off?: string[] };
  initialized: boolean;
  protocolVersion: string;
  elicitation: boolean;
  resourceSubscriptions: Set<string>;
  pendingToolsListChanged: boolean;
  pendingResourceUpdates: Array<{ uri: string }>;
  advertisedSet: string;
  approvalSignature?: string;
  createdAt: number;
  lastSeenAt: number;
  callTimes: number[];
}
type ExecutorError = Error & { code?: string };

const EXECUTOR_PING_MS = 25_000;
const DEFAULT_CALL_TIMEOUT_MS = Math.max(1_000, Number(process.env.AI_SYSTEM6_AGENT_CALL_TIMEOUT_MS || 60_000));
const GUEST_SESSION_IDLE_MS = 30 * 60 * 1_000;
const GUEST_CALL_WINDOW_MS = 60_000;
const GUEST_CALL_LIMIT = 60;
// The call audit (work order MCP-1, audit finding 2): every relayed call —
// reads included, refusals included — leaves one record, so the writer can
// answer afterwards what a guest looked at. The ring is bounded and lives in
// memory like the session table: the writer's desk state stays in the page.
const GUEST_ACTIVITY_LIMIT = 400;
const ACTIVITY_SUMMARY_CHARS = 300;

/**
 * @typedef {object} Executor
 * @property {string} id
 * @property {string} deskId
 * @property {import("node:http").ServerResponse} res
 * @property {number} connectedAt
 * @property {NodeJS.Timeout} ping
 */

/** @type {Map<string, Executor>} keyed by desk id */
const executors = new Map<string, Executor>();
/** @type {Map<string, { resolve: (value: ExecutorReply) => void, reject: (error: Error) => void, timer: NodeJS.Timeout }>} */
const pending = new Map<string, { resolve: (value: ExecutorReply) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>();
/** @type {Map<string, GuestSession>} */
const guestSessions = new Map<string, GuestSession>();

/**
 * @typedef {object} GuestSession
 * @property {string} id
 * @property {string} deskId
 * @property {string} name
 * @property {string} purpose
 * @property {string} requestedPrivilege
 * @property {{ status: string, privilege: string, off?: string[] }} approval
 * @property {boolean} initialized
 * @property {string} protocolVersion
 * @property {boolean} elicitation - the client declared the elicitation capability at initialize
 * @property {Set<string>} resourceSubscriptions - ais6:// URIs this session watches
 * @property {boolean} pendingToolsListChanged - the tool set grew or shrank since the client last listed
 * @property {Array<{ uri: string }>} pendingResourceUpdates - subscribed resources observed changed
 * @property {string} advertisedSet - the tool-set signature the client has already seen
 * @property {string} [approvalSignature] - the approval status:privilege last reported to the page
 * @property {number} createdAt
 * @property {number} lastSeenAt
 * @property {number[]} callTimes
 */

/**
 * @param {string} code
 * @param {string} message
 */
function executorError(code: string, message: string) {
  const error: ExecutorError = new Error(message);
  error.code = code;
  return error;
}

/**
 * @param {import("node:http").ServerResponse} res
 * @param {string} event
 * @param {unknown} payload
 */
function writeEvent(res: ServerResponse, event: string, payload: unknown) {
  if (res.destroyed || res.writableEnded) return false;
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  return true;
}

/** @param {string} deskId */
function normalizeDeskId(deskId: unknown) {
  const value = String(deskId || "").trim();
  return /^[A-Za-z0-9_-]{8,64}$/.test(value) ? value : "";
}

/**
 * The desk a guest with no invitation reaches. On this Mac that is the one
 * open desk; on the public deployment there is no such thing, and a guest
 * must present the token that names its desk.
 */
function soleExecutor() {
  if (isPublicDeployment) return null;
  return executors.size === 1 ? [...executors.values()][0] : null;
}

/** @param {string} deskId */
function executorForDesk(deskId: unknown) {
  const id = normalizeDeskId(deskId);
  if (!id) return soleExecutor();
  const executor = executors.get(id);
  if (!executor || executor.res.destroyed || executor.res.writableEnded) return null;
  return executor;
}

/** @param {string} [deskId] */
function hasExecutor(deskId?: string) {
  return Boolean(deskId === undefined ? soleExecutor() : executorForDesk(deskId));
}

function deskIsOpen(deskId: unknown) {
  return Boolean(executorForDesk(deskId));
}

/**
 * @param {import("node:http").ServerResponse} res
 * @param {string} [requestedDeskId]
 */
function attachExecutor(res: ServerResponse, requestedDeskId = "") {
  const deskId = normalizeDeskId(requestedDeskId) || crypto.randomUUID();
  const previous = executors.get(deskId);
  if (previous) {
    clearInterval(previous.ping);
    writeEvent(previous.res, "replaced", { reason: "another executor connected" });
    previous.res.end();
    executors.delete(deskId);
  }
  // On this Mac there is one desk: a page that arrives under a different id
  // (a fresh profile, cleared settings) still takes the role, and the page it
  // replaces is told so rather than left answering in the dark.
  if (!isPublicDeployment) {
    [...executors.entries()].forEach(([otherDeskId, executor]) => {
      clearInterval(executor.ping);
      writeEvent(executor.res, "replaced", { reason: "another executor connected" });
      executor.res.end();
      executors.delete(otherDeskId);
    });
  }
  const id = crypto.randomUUID();
  const ping = setInterval(() => {
    if (executors.get(deskId)?.id !== id) return;
    if (!writeEvent(res, "ping", { at: Date.now() })) clearInterval(ping);
  }, EXECUTOR_PING_MS);
  // The stream is kept open by its own socket; this timer only writes into
  // one, so it must never be the reason the process stays alive.
  ping.unref?.();
  executors.set(deskId, { id, deskId, res, connectedAt: Date.now(), ping });
  res.on("close", () => {
    clearInterval(ping);
    if (executors.get(deskId)?.id !== id) return;
    executors.delete(deskId);
    for (const [callId, entry] of pending) {
      if (!callId.startsWith(`${id}:`)) continue;
      clearTimeout(entry.timer);
      pending.delete(callId);
      entry.reject(executorError("executor_gone", "AI System 6 closed before it could answer."));
    }
  });
  writeEvent(res, "hello", { executorId: id, deskId, guests: listGuests(deskId), activity: guestActivity(deskId) });
  return { executorId: id, deskId };
}

/**
 * @param {string} method
 * @param {unknown} params
 * @param {{ timeoutMs?: number, deskId?: string }} [options]
 * @returns {Promise<{ ok: boolean, result?: unknown, error?: string, changedUris?: string[] }>}
 */
function callExecutor(method: string, params: unknown, options: { timeoutMs?: number; deskId?: string } = {}): Promise<ExecutorReply> {
  const executor = options.deskId === undefined ? soleExecutor() : executorForDesk(options.deskId);
  if (!executor) {
    return Promise.reject(executorError("no_executor", "AI System 6 is not open."));
  }
  const timeoutMs = Math.max(250, Number(options.timeoutMs) || DEFAULT_CALL_TIMEOUT_MS);
  const callId = `${executor.id}:${crypto.randomUUID()}`;
  return new Promise<ExecutorReply>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(callId);
      reject(executorError("timeout", `AI System 6 did not answer within ${Math.round(timeoutMs / 1000)} s.`));
    }, timeoutMs);
    pending.set(callId, { resolve, reject, timer });
    if (!writeEvent(executor.res, "call", { callId, method, params })) {
      clearTimeout(timer);
      pending.delete(callId);
      reject(executorError("executor_gone", "AI System 6 closed before it could answer."));
    }
  });
}

/**
 * @param {string} callId
 * @param {{ ok?: boolean, result?: unknown, error?: string, changedUris?: unknown }} payload
 */
function resolveReply(callId: unknown, payload: { ok?: unknown; result?: unknown; error?: unknown; changedUris?: unknown } | null | undefined) {
  const entry = pending.get(String(callId || ""));
  if (!entry) return false;
  clearTimeout(entry.timer);
  pending.delete(String(callId));
  const uris = Array.isArray(payload?.changedUris) ? payload.changedUris.map(String).filter(Boolean) : [];
  entry.resolve({
    ok: payload?.ok !== false,
    result: payload?.result,
    error: payload?.error ? String(payload.error) : "",
    changedUris: uris,
  });
  return true;
}

/**
 * @param {string} event
 * @param {unknown} payload
 * @param {string} [deskId]
 */
function notifyExecutor(event: string, payload: unknown, deskId?: string) {
  const executor = deskId === undefined ? soleExecutor() : executorForDesk(deskId);
  if (!executor) return false;
  return writeEvent(executor.res, event, payload);
}

function pruneIdleGuests(now = Date.now()) {
  for (const [id, session] of guestSessions) {
    if (now - session.lastSeenAt > GUEST_SESSION_IDLE_MS) guestSessions.delete(id);
  }
}

/**
 * @param {{ name?: string, purpose?: string, requestedPrivilege?: string, protocolVersion?: string, elicitation?: boolean, deskId?: string }} input
 * @returns {GuestSession}
 */
function createGuestSession(input: { name?: string; purpose?: string; requestedPrivilege?: string; protocolVersion?: string; elicitation?: boolean; deskId?: string } = {}): GuestSession {
  pruneIdleGuests();
  const now = Date.now();
  const session: GuestSession = {
    id: crypto.randomUUID(),
    deskId: normalizeDeskId(input.deskId),
    name: String(input.name || "").trim().slice(0, 80) || "Unnamed agent",
    purpose: String(input.purpose || "").trim().slice(0, 400),
    requestedPrivilege: String(input.requestedPrivilege || "").trim(),
    approval: { status: "unknown", privilege: "" },
    initialized: false,
    protocolVersion: String(input.protocolVersion || ""),
    elicitation: input.elicitation === true,
    resourceSubscriptions: new Set(),
    pendingToolsListChanged: false,
    pendingResourceUpdates: [],
    advertisedSet: "",
    createdAt: now,
    lastSeenAt: now,
    callTimes: [],
  };
  guestSessions.set(session.id, session);
  notifyExecutor("guests", { guests: listGuests(session.deskId) }, session.deskId || undefined);
  return session;
}

/** @param {string} sessionId */
function getGuestSession(sessionId: unknown) {
  const session = guestSessions.get(String(sessionId || ""));
  if (!session) return null;
  session.lastSeenAt = Date.now();
  return session;
}

/** @param {string} sessionId */
function deleteGuestSession(sessionId: unknown) {
  const session = guestSessions.get(String(sessionId || ""));
  const removed = guestSessions.delete(String(sessionId || ""));
  if (removed) notifyExecutor("guests", { guests: listGuests(session?.deskId) }, session?.deskId || undefined);
  return removed;
}

/**
 * One guest may not hammer the writer's desk: sixty tool calls a minute is
 * more than a review needs and far less than a loop gone wrong produces.
 *
 * @param {GuestSession} session
 */
function guestRateLimited(session: GuestSession, now = Date.now()) {
  session.callTimes = session.callTimes.filter((at) => now - at < GUEST_CALL_WINDOW_MS);
  if (session.callTimes.length >= GUEST_CALL_LIMIT) return true;
  session.callTimes.push(now);
  return false;
}

/** @param {string} [deskId] Only this desk's guests; every guest when absent. */
function listGuests(deskId?: string) {
  pruneIdleGuests();
  const scope = normalizeDeskId(deskId);
  return [...guestSessions.values()]
    .filter((session) => !scope || !session.deskId || session.deskId === scope)
    .map((session) => ({
      sessionId: session.id,
      name: session.name,
      purpose: session.purpose,
      requestedPrivilege: session.requestedPrivilege,
      status: session.approval.status,
      privilege: session.approval.privilege,
      connectedAt: new Date(session.createdAt).toISOString(),
      lastSeenAt: new Date(session.lastSeenAt).toISOString(),
    }));
}

// ---------------------------------------------------------------------------
// The call audit ring, the list-changed queue and resource subscriptions.
//
// Every relayed call leaves one record here, reads and refusals included, so
// the writer can answer afterwards what a guest looked at — the audit the
// 只读 bridge never had. The ring is bounded and per boot, like the session
// table. Each record also rides the executor stream to the page as a
// `guest.activity` event, which is what the Chooser connection panel reads.
// ---------------------------------------------------------------------------

/** @type {Map<string, Array<Record<string, unknown>>>} keyed by desk id */
const guestActivityRings = new Map<string, Array<Record<string, unknown>>>();

/**
 * @param {string | undefined} deskId
 * @param {{ sessionId: string, guest: string, tool: string, argsSummary: string, ok: boolean, status: string, error?: string, durationMs?: number, changedUris?: string[] }} entry
 */
function recordGuestActivity(deskId: string | undefined, entry: { sessionId: string; guest: string; tool: string; argsSummary: string; ok: boolean; status: string; error?: string; durationMs?: number; changedUris?: string[] }) {
  // A guest that arrived without an invitation (the ordinary loopback guest)
  // names no desk; its records belong to this Mac's one open desk.
  const key = normalizeDeskId(deskId) || soleExecutor()?.deskId || "";
  if (!key) return;
  const ring = guestActivityRings.get(key) || [];
  const record = {
    at: new Date().toISOString(),
    sessionId: String(entry.sessionId || ""),
    guest: String(entry.guest || ""),
    tool: String(entry.tool || ""),
    argsSummary: String(entry.argsSummary || "").slice(0, ACTIVITY_SUMMARY_CHARS),
    ok: entry.ok === true,
    status: String(entry.status || ""),
    ...(entry.error ? { error: String(entry.error).slice(0, 300) } : {}),
    // isFinite has just ruled out undefined.
    ...(Number.isFinite(entry.durationMs) ? { durationMs: Math.round(entry.durationMs!) } : {}),
    ...(Array.isArray(entry.changedUris) && entry.changedUris.length ? { changedUris: entry.changedUris.slice(0, 20) } : {}),
  };
  ring.push(record);
  if (ring.length > GUEST_ACTIVITY_LIMIT) ring.splice(0, ring.length - GUEST_ACTIVITY_LIMIT);
  guestActivityRings.set(key, ring);
  notifyExecutor("guest.activity", { entry: record }, key);
}

/** @param {string} [deskId] */
function guestActivity(deskId?: string) {
  const ring = guestActivityRings.get(normalizeDeskId(deskId) || "");
  return ring ? [...ring] : [];
}

/**
 * The tool set a client sees depends on its approval, so the moment the set
 * changes the session owes the client a tools/list_changed notification.
 * @param {GuestSession} session
 */
function queueToolsListChanged(session: GuestSession) {
  session.pendingToolsListChanged = true;
}

/**
 * The notifications the session still owes its client, taken and cleared.
 * @param {GuestSession} session
 * @returns {{ toolsListChanged: boolean, resourceUris: string[] }}
 */
function takePendingNotifications(session: GuestSession) {
  const pending = {
    toolsListChanged: session.pendingToolsListChanged === true,
    resourceUris: [...session.pendingResourceUpdates.map((entry) => entry.uri)],
  };
  session.pendingToolsListChanged = false;
  session.pendingResourceUpdates = [];
  return pending;
}

/** @param {GuestSession} session @param {string} uri */
function subscribeResource(session: GuestSession, uri: unknown) {
  session.resourceSubscriptions.add(String(uri || ""));
}

/** @param {GuestSession} session @param {string} uri */
function unsubscribeResource(session: GuestSession, uri: unknown) {
  session.resourceSubscriptions.delete(String(uri || ""));
}

/**
 * A resource changed on the desk: every session on this desk that subscribed
 * to its URI owes its client a resources/updated notification. Today the
 * changes the desk can vouch for are the ones a guest's own write produced
 * (the page reports them with its reply); the writer's own edits are not
 * observed and stay unannounced.
 * @param {string | undefined} deskId
 * @param {string[]} uris
 */
function recordResourceChanges(deskId: string | undefined, uris: unknown[]) {
  const key = normalizeDeskId(deskId) || soleExecutor()?.deskId || "";
  if (!key || !Array.isArray(uris) || !uris.length) return;
  const wanted = new Set(uris.map(String).filter(Boolean));
  for (const session of guestSessions.values()) {
    // A session that named no desk (the ordinary loopback guest) belongs to
    // this Mac's one desk; on the public deployment every desk is named.
    if (key && session.deskId && session.deskId !== key) continue;
    for (const uri of wanted) {
      if (session.resourceSubscriptions.has(uri) && !session.pendingResourceUpdates.some((entry) => entry.uri === uri)) {
        session.pendingResourceUpdates.push({ uri });
      }
    }
  }
}

/** Test seam: forget every executor and guest without restarting the process. */
function resetAgentExecutorForTests() {
  executors.forEach((executor) => {
    clearInterval(executor.ping);
    executor.res.end();
  });
  executors.clear();
  for (const entry of pending.values()) clearTimeout(entry.timer);
  pending.clear();
  guestSessions.clear();
  guestActivityRings.clear();
}

export {
  DEFAULT_CALL_TIMEOUT_MS,
  GUEST_CALL_LIMIT,
  attachExecutor,
  callExecutor,
  createGuestSession,
  deleteGuestSession,
  deskIsOpen,
  getGuestSession,
  guestActivity,
  guestRateLimited,
  hasExecutor,
  listGuests,
  normalizeDeskId,
  notifyExecutor,
  queueToolsListChanged,
  recordGuestActivity,
  recordResourceChanges,
  resetAgentExecutorForTests,
  resolveReply,
  subscribeResource,
  takePendingNotifications,
  unsubscribeResource,
};
