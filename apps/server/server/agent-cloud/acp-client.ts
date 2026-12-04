// A minimal ACP client over newline-delimited JSON-RPC on two streams.
//
// The Mac engine host uses the ACP SDK that ships inside the slim dsh install.
// The VPS does not carry that install (it lives only in the sandbox image), so
// the cloud host speaks the handful of ACP calls it needs itself:
//
//   → initialize, session/new, session/set_config_option, session/prompt
//   → session/cancel (notification)
//   ← session/update (notification), session/request_permission (answered
//     with the reject option: approval policy is `never`, and the container is
//     the boundary either way); any other client method is refused.
//
// Everything the container writes is untrusted: a line that is not JSON, or
// is longer than MAX_LINE_BYTES, is dropped.



const PROTOCOL_VERSION = 1;
const MAX_LINE_BYTES = 4 * 1024 * 1024;

/** A permission option the engine offers (ACP RequestPermission). */
interface AcpPermissionOption {
  kind?: unknown;
  optionId?: unknown;
}

/** One JSON-RPC line from the engine; untrusted, so every field is checked where it is read. */
interface JsonRpcMessage {
  id?: unknown;
  method?: unknown;
  params?: { update?: unknown, options?: unknown };
  error?: { data?: unknown, message?: unknown };
  result?: unknown;
}

/** One value of a select config option (ACP session/new configOptions). */
interface AcpSelectValue {
  value: string;
  name?: string;
}

/** A session config option (the model picker among them). */
interface AcpConfigOption {
  id: string;
  category?: string;
  currentValue?: string;
  options?: Array<AcpSelectValue & { options?: AcpSelectValue[] }>;
}

/** What session/new answers. */
interface AcpNewSessionResult {
  sessionId?: string;
  modes?: { availableModes?: Array<{ id?: string }>, currentModeId?: string };
  configOptions?: AcpConfigOption[];
}

/** What session/prompt answers. */
interface AcpPromptResult {
  stopReason?: string;
}

interface AcpClientOptions {
  input: NodeJS.ReadableStream;
  output: NodeJS.WritableStream;
  onUpdate: (update: unknown) => void;
  onPermission?: (params: unknown) => void;
  permissionHandler?: (params: unknown) => Promise<unknown>;
}

/**
 * `input` is the engine's stdout, `output` its stdin.
 * @param {{
 *   input: NodeJS.ReadableStream,
 *   output: NodeJS.WritableStream,
 *   onUpdate: (update: unknown) => void,
 *   onPermission?: (params: unknown) => void,
 *   permissionHandler?: (params: unknown) => Promise<unknown>,
 * }} options
 *
 * `permissionHandler` (the Mac host's claude-code engine, engine-host.js)
 * answers session/request_permission instead of the reject; a handler that
 * throws, or answers anything but a selected option or cancelled, is a reject.
 */
function createAcpClient(options: AcpClientOptions) {
  let nextId = 1;
  const pending = new Map<number, { resolve: (value: unknown) => void, reject: (error: Error) => void }>();
  let buffer = "";
  let closed = false;

  /** @param {unknown} message */
  function send(message: Record<string, unknown>) {
    if (closed) return;
    try { options.output.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`); } catch {}
  }

  /** @param {string} method @param {unknown} params */
  function request<T = unknown>(method: string, params: unknown): Promise<T> {
    if (closed) return Promise.reject(Object.assign(new Error("The engine connection is closed."), { code: "engine_closed" }));
    const id = nextId++;
    return new Promise<T>((resolve, reject) => {
      // The engine's answer is untrusted JSON; T names what the caller reads of it.
      pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      send({ id, method, params });
    });
  }

  /** @param {unknown} message */
  function onMessage(raw: unknown) {
    if (!raw || typeof raw !== "object") return;
    const message = raw as JsonRpcMessage;
    if (message.method && message.id === undefined) {
      if (message.method === "session/update") options.onUpdate(message.params?.update);
      return;
    }
    if (message.method && message.id !== undefined) {
      if (message.method === "session/request_permission") {
        options.onPermission?.(message.params);
        const offeredOptions = (message.params?.options || []) as (AcpPermissionOption | null | undefined)[];
        const reject = offeredOptions.find((option) => /reject/.test(String(option?.kind || "")));
        const refused = reject ? { outcome: { outcome: "selected", optionId: reject.optionId } } : { outcome: { outcome: "cancelled" } };
        if (!options.permissionHandler) {
          send({ id: message.id, result: refused });
          return;
        }
        const offered = new Set(offeredOptions.map((option) => String(option?.optionId || "")));
        const handler = options.permissionHandler;
        Promise.resolve()
          .then(() => handler(message.params))
          .then((answer) => {
            const outcome = (answer as { outcome?: { outcome?: unknown, optionId?: unknown } } | null | undefined)?.outcome;
            const valid = outcome?.outcome === "cancelled" || (outcome?.outcome === "selected" && offered.has(String(outcome.optionId || "")));
            send({ id: message.id, result: valid && outcome ? { outcome: outcome.outcome === "cancelled" ? { outcome: "cancelled" } : { outcome: "selected", optionId: String(outcome.optionId) } } : refused });
          }, () => send({ id: message.id, result: refused }));
        return;
      }
      send({ id: message.id, error: { code: -32601, message: "Method not offered by this client." } });
      return;
    }
    const waiter = pending.get(Number(message.id));
    if (!waiter) return;
    pending.delete(Number(message.id));
    if (message.error) {
      const detail = message.error.data === undefined ? "" : (() => { try { return ` ${JSON.stringify(message.error.data).slice(0, 600)}`; } catch { return ""; } })();
      const error = Object.assign(new Error(`${String(message.error.message || "ACP error")}${detail}`), { code: "engine_failed" });
      waiter.reject(error);
    } else {
      waiter.resolve(message.result);
    }
  }

  options.input.on("data", (chunk: Buffer | string) => {
    buffer += chunk.toString();
    let index: number;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      if (!line.trim() || line.length > MAX_LINE_BYTES) continue;
      try { onMessage(JSON.parse(line)); } catch {}
    }
    if (buffer.length > MAX_LINE_BYTES) buffer = "";
  });

  function close(reason = "The engine exited.") {
    if (closed) return;
    closed = true;
    for (const waiter of pending.values()) {
      waiter.reject(Object.assign(new Error(reason), { code: "engine_closed" }));
    }
    pending.clear();
  }
  options.input.on("end", () => close());
  options.input.on("close", () => close());

  return {
    initialize(): Promise<unknown> {
      return request("initialize", {
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      });
    },
    /**
     * @param {string} cwd
     * @param {{ mcpServers?: unknown[], _meta?: Record<string, unknown> }} [extra]
     */
    newSession(cwd: string, extra: { mcpServers?: unknown[], _meta?: Record<string, unknown> } = {}): Promise<AcpNewSessionResult | null | undefined> {
      return request<AcpNewSessionResult | null | undefined>("session/new", { cwd, mcpServers: extra.mcpServers || [], ...(extra._meta ? { _meta: extra._meta } : {}) });
    },
    /** @param {string} sessionId @param {string} modeId */
    setMode(sessionId: string, modeId: string): Promise<unknown> {
      return request("session/set_mode", { sessionId, modeId });
    },
    /** @param {string} sessionId @param {string} configId @param {string} value */
    setConfigOption(sessionId: string, configId: string, value: string): Promise<unknown> {
      return request("session/set_config_option", { sessionId, configId, value });
    },
    /** @param {string} sessionId @param {string} text */
    prompt(sessionId: string, text: string): Promise<AcpPromptResult | null | undefined> {
      return request<AcpPromptResult | null | undefined>("session/prompt", { sessionId, prompt: [{ type: "text", text }] });
    },
    /** @param {string} sessionId */
    cancel(sessionId: string) {
      send({ method: "session/cancel", params: { sessionId } });
    },
    close,
  };
}

export { PROTOCOL_VERSION, createAcpClient };
export type { AcpClientOptions, AcpConfigOption, AcpNewSessionResult, AcpPromptResult };
