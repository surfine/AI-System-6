// The App Bridge host's pure half: the protocol's closed sets and limits, the
// envelope endpoint, and the checks a request's params pass before the host
// touches the desk (state keys and sizes, app-made launches, clip items,
// granted capabilities, the file-access order). Nothing here reads the desk;
// host.ts is the desk half. Moved from app/features/app-bridge-host.js
// (P4 pre batch 10) with names, comments and behaviour kept.

export const PROTOCOLS: readonly number[] = Object.freeze([1]);
export const ENVELOPE = 1;
export const HELLO_TIMEOUT_MS = 10000;
export const REQUEST_TIMEOUT_MS = 15000;
export const LIFECYCLE_GRACE_MS = 3000;
export const SNAPSHOT_REPLY_MS = 150;
export const READY_TIMEOUT_MS = 30000;
export const INTENT_TIMEOUT_MS = 120000;
export const STATE_VALUE_LIMIT = 8 * 1024 * 1024;
// Joyride's photo clip: one image (limit 1, maxEdge 1280 in the old desk
// module) plus its text card, with a small margin. Own ceiling (same 8 MB
// as state values; the old takePhoto had none) so a clip cannot flood the
// project without borrowing the state constant.
export const CLIP_MAX_ITEMS = 4;
export const CLIP_MAX_BYTES = 8 * 1024 * 1024;
export const CLIP_IMAGE_MAX_EDGE = 1280;
// App-supplied window.open launch: plain JSON data only, no file grants.
// A launch carries a city from one game window to another: on the largest
// map that is about 1 MB of tile bytes, so the cap leaves room for that.
export const APP_LAUNCH_MAX_BYTES = 8 * 1024 * 1024;
export const KIT_URL = "/apps/_kit/kit.css";
export const KIT_TOKENS_URL = "/apps/_kit/kit-tokens.json";
export const ERROR_CODES: readonly string[] = Object.freeze([
  "unknown-method",
  "not-permitted",
  "read-only",
  "not-found",
  "conflict",
  "invalid",
  "timeout",
  "cancelled",
  "unavailable",
  "internal",
]);
// "windows", "appearance" and "access" are One More's additions to v1
// (plan 9.5): additive, so protocol 1 stands and an older host answers
// unknown-method.
// "wake" is held by the desk for the window (extracted-apps.js); the app
// never calls a method for it. Listed so a manifest can declare it.
// "services" and "context" are the desk adapters for framed apps that once
// called requestService / published SideAsk state on the desk (plan 3.8–3.9).
export const CAPABILITIES: readonly string[] = Object.freeze([
  "state",
  "files",
  "receipts",
  "intents",
  "snapshot",
  "model",
  "windows",
  "appearance",
  "access",
  "wake",
  "services",
  "context",
  "media",
]);
export const ACCESS_PROFILE_WAIT_MS = 5000;
// Published context (capability `context`): latest value per window name.
// Cleared when that window's frame is disposed. Desk readers ask
// publishedContext(windowName); a frame never reads another window's value.
export const CONTEXT_VALUE_LIMIT = 256 * 1024;
export const CONTEXT_KINDS: readonly string[] = Object.freeze(["endfield"]);
// Joyride's photo button (host.ts clipToProject).
export const CLIP_TEXT_MAX = 120; // a file name, a city id or name
export const CLIP_ALT_MAX = 300;

export class HostError extends Error {
  code: string;
  constructor(code: unknown, message?: unknown) {
    super((message as string) || (code as string));
    this.code = ERROR_CODES.includes(code as string) ? (code as string) : "internal";
  }
}
export const refuse = (code: unknown, message?: unknown): never => {
  throw new HostError(code, message);
};

/** One envelope message: request, response or event (bridge contract v1). */
export type Params = Record<string, unknown>;
export type BridgeError = { code?: string; message?: string };
export type BridgeRequestEnvelope = {
  v: number;
  id: string;
  kind: "request";
  method: string;
  params?: Params;
};
export type BridgeResponseEnvelope =
  | { v: number; id: string; kind: "response"; ok: true; result?: unknown }
  | { v: number; id: string; kind: "response"; ok: false; error?: BridgeError };
export type BridgeEventEnvelope = {
  v: number;
  kind: "event";
  method: string;
  params?: Params;
};
export type Envelope = BridgeRequestEnvelope | BridgeResponseEnvelope | BridgeEventEnvelope;
export type Send = (message: Envelope, transfer: Transferable[]) => void;
export type Handler = (params: Params) => unknown;

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface Endpoint {
  call(method: string, params?: Params, options?: { timeout?: number; transfer?: Transferable[] }): Promise<unknown>;
  emit(method: string, params?: Params): boolean;
  dispatch(message: unknown): void;
  close(): void;
  handle(method: string, fn: Handler): Map<string, Handler>;
  on(method: string, fn: (params: Params) => void): Map<string, (params: Params) => void>;
  readonly closed: boolean;
}

// ---------------------------------------------------------------------------
// Envelope endpoint. Same machinery as the client's; kept here so the desk
// never loads a file from an app's tree.

export function createEndpoint(send: Send): Endpoint {
  let nextId = 0;
  let closed = false;
  const pending = new Map<string, PendingCall>();
  const handlers = new Map<string, Handler>();
  const listeners = new Map<string, (params: Params) => void>();

  function settle(id: unknown, fn: (entry: PendingCall) => void): void {
    const entry = pending.get(id as string);
    if (!entry) return;
    pending.delete(id as string);
    clearTimeout(entry.timer);
    fn(entry);
  }

  function call(
    method: string,
    params: Params = {},
    { timeout = REQUEST_TIMEOUT_MS, transfer = [] }: { timeout?: number; transfer?: Transferable[] } = {},
  ): Promise<unknown> {
    if (closed) return Promise.reject(new HostError("unavailable", "bridge closed"));
    nextId += 1;
    const id = `h${nextId}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => settle(id, (entry) => entry.reject(new HostError("timeout", `${method} timed out`))),
        timeout,
      );
      pending.set(id, { resolve, reject, timer });
      try {
        send({ v: ENVELOPE, id, kind: "request", method, params }, transfer);
      } catch (error) {
        settle(id, (entry) =>
          entry.reject(new HostError("invalid", String((error as { message?: unknown })?.message || error))),
        );
      }
    });
  }

  function emit(method: string, params: Params = {}): boolean {
    if (closed) return false;
    try {
      send({ v: ENVELOPE, kind: "event", method, params }, []);
      return true;
    } catch {
      return false;
    }
  }

  async function answer(message: BridgeRequestEnvelope): Promise<void> {
    const handler = handlers.get(message.method);
    let response: BridgeResponseEnvelope;
    if (!handler) {
      response = {
        v: ENVELOPE,
        id: message.id,
        kind: "response",
        ok: false,
        error: { code: "unknown-method", message: String(message.method) },
      };
    } else {
      try {
        response = {
          v: ENVELOPE,
          id: message.id,
          kind: "response",
          ok: true,
          result: (await handler(message.params || {})) ?? {},
        };
      } catch (error) {
        const code = error instanceof HostError ? error.code : "internal";
        response = {
          v: ENVELOPE,
          id: message.id,
          kind: "response",
          ok: false,
          error: { code, message: String((error as { message?: unknown })?.message || code) },
        };
      }
    }
    if (!closed) send(response, []);
  }

  function dispatch(raw: unknown): void {
    const message = raw as Envelope;
    if (closed || !message || typeof message !== "object" || message.v !== ENVELOPE) return;
    if (message.kind === "response") {
      settle(message.id, (entry) => {
        if (message.ok) entry.resolve(message.result ?? {});
        else entry.reject(new HostError(message.error?.code, message.error?.message));
      });
    } else if (message.kind === "request" && typeof message.method === "string") {
      answer(message);
    } else if (message.kind === "event" && typeof message.method === "string") {
      const listener = listeners.get(message.method);
      if (listener) {
        try {
          listener(message.params || {});
        } catch (error) {
          console.warn("App bridge event failed.", error);
        }
      }
    }
  }

  function close(): void {
    closed = true;
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new HostError("cancelled", "bridge closed"));
    }
    pending.clear();
  }

  return {
    call,
    emit,
    dispatch,
    close,
    handle: (method, fn) => handlers.set(method, fn),
    on: (method, fn) => listeners.set(method, fn),
    get closed() {
      return closed;
    },
  };
}

export function stateKey(params: Params | undefined): string {
  const key = params?.key;
  if (typeof key !== "string" || !key || key.length > 512) refuse("invalid", "key must be a non-empty string");
  return key as string;
}

export function approximateSize(value: unknown): number {
  try {
    return new Blob([JSON.stringify(value) ?? ""]).size;
  } catch {
    return 0;
  }
}

export function grantedCapabilities(options: { capabilities?: unknown[]; withhold?: unknown[] }): string[] {
  const declared = new Set((options.capabilities || []).map(String));
  const withheld = new Set((options.withhold || []).map(String));
  return CAPABILITIES.filter((name) => declared.has(name) && !withheld.has(name));
}

/** A file grant's strength: a stronger grant replaces a weaker one, never the reverse. */
export const FILE_ACCESS_ORDER: Readonly<Record<string, number>> = Object.freeze({ read: 1, edit: 2, owned: 3 });

// A binary project file's bytes, from the places the project keeps them:
// `bytes` (a buffer or typed array), `dataBase64`, or a base64 `dataUrl`.
// Text files have none. The copy is the app's own: nothing in the project
// is handed over by reference.
export function bytesOf(
  item: { bytes?: unknown; dataBase64?: unknown; dataUrl?: unknown } | null | undefined,
): Uint8Array | null {
  try {
    if (item?.bytes instanceof ArrayBuffer) return new Uint8Array(item.bytes.slice(0));
    if (ArrayBuffer.isView(item?.bytes)) {
      const view = item.bytes as ArrayBufferView;
      return new Uint8Array((view.buffer as ArrayBuffer).slice(view.byteOffset, view.byteOffset + view.byteLength));
    }
    const encoded =
      typeof item?.dataBase64 === "string"
        ? item.dataBase64
        : typeof item?.dataUrl === "string" && /^data:[^,]*;base64,/.test(item.dataUrl)
          ? item.dataUrl.slice(item.dataUrl.indexOf(",") + 1)
          : "";
    if (!encoded) return null;
    const binary = atob(encoded);
    const out = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) out[index] = binary.charCodeAt(index);
    return out;
  } catch {
    return null;
  }
}

// App-supplied launches are plain data: no items/intent (those grant
// project file access), nothing but plain objects, arrays, strings,
// finite numbers, booleans and null, and capped so a sibling cannot
// smuggle a grant or flood the desk. Desk-made launches are unchanged.
// Bytes (a typed array or an ArrayBuffer, of any realm) are plain data
// too: they clone across the frame and carry no grant.
export const isBytes = (value: unknown): boolean =>
  ArrayBuffer.isView(value) || Object.prototype.toString.call(value) === "[object ArrayBuffer]";

export function plainData(value: unknown, depth = 0): boolean {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (depth > 8 || typeof value !== "object") return false;
  if (isBytes(value)) return true;
  if (Array.isArray(value)) return value.every((entry) => plainData(entry, depth + 1));
  // A plain object of any realm (a posted message is rebuilt in the
  // receiver's): its prototype is null or a prototype that has none.
  const proto = Object.getPrototypeOf(value);
  if (proto !== null && Object.getPrototypeOf(proto) !== null) return false;
  return Object.values(value).every((entry) => plainData(entry, depth + 1));
}

export function sanitizeAppLaunch(launch: unknown): unknown {
  if (launch === undefined || launch === null) return launch;
  if (typeof launch !== "object" || Array.isArray(launch) || !plainData(launch)) {
    refuse("invalid", "launch must be a plain object of plain data");
  }
  const { items: _items, intent: _intent, ...rest } = launch as Params;
  // Size: the bytes as they are, the rest as the JSON it would be.
  let binary = 0;
  const text = JSON.stringify(rest, (_key, value) => {
    if (!isBytes(value)) return value;
    binary += (value as ArrayBufferView | ArrayBuffer).byteLength;
    return null;
  });
  if (binary + new Blob([text]).size > APP_LAUNCH_MAX_BYTES)
    refuse("invalid", `launch exceeds ${APP_LAUNCH_MAX_BYTES} bytes`);
  return rest;
}

// Joyride's photo button: the checks every clip item passes before anything
// is built or begun (host.ts clipToProject).
export function clipFileName(name: unknown): string {
  const value = typeof name === "string" ? name : "";
  if (!value || value.length > CLIP_TEXT_MAX) return "";
  // biome-ignore lint/suspicious/noControlCharactersInRegex: a clip's file name may not carry control characters
  if (/[/\\]/.test(value) || /[\u0000-\u001f\u007f]/.test(value)) return "";
  return value;
}

export function clipImageMeta(meta: unknown): Record<string, string> {
  if (meta == null) return {};
  if (typeof meta !== "object" || Array.isArray(meta)) refuse("invalid", "image meta must be a plain object");
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(meta as object)) {
    if (key !== "cityId" && key !== "cityName") refuse("invalid", "image meta only allows cityId and cityName");
    if (typeof value !== "string" || value.length > CLIP_TEXT_MAX) {
      refuse("invalid", `image meta fields are strings of at most ${CLIP_TEXT_MAX} characters`);
    }
    out[key] = value as string;
  }
  return out;
}

export interface ClipItem {
  kind: "image" | "text";
  file: File;
  bytes: number;
  alt: string;
  meta: Record<string, string>;
}

// One item, checked; what the writes need from it.
export function clipItem(item: Params | null | undefined): ClipItem {
  const kind = item?.kind;
  if (kind !== "image" && kind !== "text") refuse("invalid", "item kind must be image or text");
  const checked = item as Params;
  const type = typeof checked.type === "string" ? checked.type : "";
  if (kind === "image" && !type.startsWith("image/")) refuse("invalid", "image items need an image/* type");
  if (kind === "text" && type !== "text/plain" && type !== "text/markdown") {
    refuse("invalid", "text items need text/plain or text/markdown");
  }
  const name = clipFileName(checked.name);
  if (!name) refuse("invalid", "name must be a plain file name");
  const blob = checked.blob;
  if (typeof Blob !== "function" || !(blob instanceof Blob)) return refuse("invalid", "each item needs a blob");
  const itemKind: "image" | "text" = kind === "image" ? "image" : "text";
  if (itemKind === "text" && checked.meta != null) refuse("invalid", "meta is only allowed on image items");
  if (
    checked.alt != null &&
    (itemKind !== "image" || typeof checked.alt !== "string" || checked.alt.length > CLIP_ALT_MAX)
  ) {
    refuse("invalid", `alt is a string of at most ${CLIP_ALT_MAX} characters, on an image`);
  }
  const altText = itemKind === "image" && typeof checked.alt === "string" ? checked.alt : "";
  return {
    kind: itemKind,
    file: new File([blob], name, { type }),
    bytes: blob.size,
    alt: altText,
    meta: itemKind === "image" ? clipImageMeta(checked.meta) : {},
  };
}
