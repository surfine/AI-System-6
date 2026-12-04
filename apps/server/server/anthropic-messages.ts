// Anthropic Messages API adapter: the desk's server speaks OpenAI Chat
// Completions internally, so this module takes an OpenAI-shaped request aimed
// at https://api.anthropic.com/v1/chat/completions, calls the real
// POST /v1/messages, and answers with a Response whose body is exactly what an
// OpenAI-compatible server would send (JSON, or SSE frames ending [DONE]).
// Nothing upstream of it changes. The API key is read from the Authorization
// header the caller built and is never logged.



const ANTHROPIC_BASE_URL = "https://api.anthropic.com";
const ANTHROPIC_VERSION = "2023-06-01";
const ANTHROPIC_FALLBACK_BETA = "server-side-fallback-2026-07-01";
const ANTHROPIC_DEFAULT_MODEL = "claude-opus-5-5";
const FALLBACK_MODELS = Object.freeze(["claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"]);
const EFFORTS = Object.freeze({ none: "low", minimal: "low", low: "low", medium: "medium", high: "high", xhigh: "xhigh", max: "max" });

// Wire shapes, read defensively. The OpenAI side comes from the desk's own
// callers; the Anthropic side is the Messages API's documented JSON.
interface ContentBlock {
  type?: string; text?: string; thinking?: string; signature?: string; id?: string; name?: string;
  input?: unknown; _json?: string; cache_control?: unknown; [key: string]: unknown;
}
interface OpenAiToolCall { id?: unknown; function?: { name?: unknown; arguments?: unknown } | null }
interface OpenAiMessage { role?: unknown; content?: unknown; tool_call_id?: unknown; tool_calls?: unknown }
interface OpenAiTool { function?: { name?: unknown; description?: unknown; parameters?: unknown } | null }
interface OpenAiPayload {
  stream?: unknown; model?: unknown; max_tokens?: unknown; messages?: unknown; tools?: unknown; tool_choice?: unknown;
  ai_system6_anthropic_effort?: unknown; reasoning_effort?: unknown; stop?: unknown; [key: string]: unknown;
}
interface AnthropicUsage { input_tokens?: unknown; output_tokens?: unknown; cache_read_input_tokens?: unknown; cache_creation_input_tokens?: unknown; [key: string]: unknown }
interface AnthropicMessage { id?: string; model?: string; content?: unknown; stop_reason?: string | null; usage?: AnthropicUsage }
interface StreamEvent {
  type?: string; index?: number; message?: AnthropicMessage; content_block?: ContentBlock;
  delta?: { type?: string; text?: string; partial_json?: string; thinking?: string; signature?: string; stop_reason?: string };
  usage?: AnthropicUsage; error?: { message?: unknown; type?: unknown };
}
type Turn = { role: string, content: ContentBlock[] | string };
interface AnthropicBody {
  model: string; max_tokens: number; messages: Turn[]; cache_control: { type: string };
  system?: ContentBlock[]; tools?: Array<{ name: string, description: unknown, input_schema: unknown }>;
  tool_choice?: { type: string }; output_config?: { effort: string }; fallbacks?: string; stop_sequences?: string[]; stream?: boolean;
}
// The fetch-shaped upstream answer postJsonWithFallback hands back.
interface UpstreamResponse { ok: boolean; status: number; text(): Promise<string>; body: AsyncIterable<string | Uint8Array> }

const ANTHROPIC_MODELS = Object.freeze([
  Object.freeze({ id: "claude-opus-5-5", name: "Claude Opus 5.5", context_length: 1000000 }),
  Object.freeze({ id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", context_length: 1000000 }),
  Object.freeze({ id: "claude-haiku-5-5", name: "Claude Haiku 5.5", context_length: 1000000 }),
  Object.freeze({ id: "claude-fable-5-2", name: "Claude Fable 5.2", context_length: 1000000 }),
]);

/**
 * @param {unknown} url
 * @returns {boolean}
 */
function isAnthropicUrl(url: unknown) {
  try {
    const parsed = new URL(String(url));
    return parsed.protocol === "https:" && parsed.hostname === "api.anthropic.com";
  } catch {
    return false;
  }
}

/**
 * @param {string} apiKey
 * @param {boolean} [withFallbacks]
 * @returns {Record<string, string>}
 */
function anthropicHeaders(apiKey: string, withFallbacks: boolean = false) {
  const headers: Record<string, string> = { "x-api-key": apiKey, "anthropic-version": ANTHROPIC_VERSION, "Content-Type": "application/json" };
  if (withFallbacks) headers["anthropic-beta"] = ANTHROPIC_FALLBACK_BETA;
  return headers;
}

/**
 * Remembers whole assistant content arrays (thinking and fallback blocks
 * included) by tool_use id, so a later request can echo them unchanged.
 *
 * @param {{ max?: number, ttlMs?: number, now?: () => number }} [options]
 */
function createThinkingCache({ max = 200, ttlMs = 30 * 60 * 1000, now = Date.now }: { max?: number, ttlMs?: number, now?: () => number } = {}) {
  const entries = new Map<string, { content: ContentBlock[], at: number }>();
  return {
    remember(content: unknown) {
      if (!Array.isArray(content)) return;
      const ids = content.filter((block: ContentBlock | null) => block && block.type === "tool_use" && block.id).map((block: ContentBlock) => String(block.id));
      if (!ids.length) return;
      const entry = { content, at: now() };
      for (const id of ids) {
        entries.delete(id);
        entries.set(id, entry);
      }
      while (entries.size > max) entries.delete(entries.keys().next().value!); // size > max > 0
    },
    /**
     * @param {string[]} toolCallIds
     *
     */
    lookup(toolCallIds: unknown): ContentBlock[] | null {
      if (!Array.isArray(toolCallIds) || !toolCallIds.length) return null;
      const first = entries.get(String(toolCallIds[0]));
      if (!first || now() - first.at > ttlMs) return null;
      for (const id of toolCallIds) if (entries.get(String(id)) !== first) return null;
      return first.content;
    },
  };
}

type ThinkingCache = ReturnType<typeof createThinkingCache>;
const defaultThinkingCache = createThinkingCache();

/** @param content */
function userBlocks(content: unknown) {
  if (typeof content === "string") return content ? [{ type: "text", text: content }] : [];
  if (!Array.isArray(content)) return [];
  const blocks: ContentBlock[] = [];
  for (const part of content) {
    if (!part || typeof part !== "object") continue;
    if (part.type === "text") {
      if (typeof part.text === "string" && part.text) blocks.push({ type: "text", text: part.text });
    } else if (part.type === "image_url") {
      const url = String(typeof part.image_url === "string" ? part.image_url : part.image_url?.url || "");
      const data = /^data:([^;,]+);base64,(.*)$/s.exec(url);
      if (data) blocks.push({ type: "image", source: { type: "base64", media_type: data[1], data: data[2] } });
      else if (/^https?:\/\//i.test(url)) blocks.push({ type: "image", source: { type: "url", url } });
    }
  }
  return blocks;
}

/** @param content */
function plainText(content: unknown) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => (typeof part === "string" ? part : part?.type === "text" ? part.text || "" : "")).join("");
  return content == null ? "" : String(content);
}

/** @param {string} text */
function parseArguments(text: unknown): Record<string, unknown> {
  try {
    // JSON.parse coerces a non-string with String(), as it always did here.
    const value = JSON.parse((text || "{}") as string);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

/**
 * Pure: OpenAI chat-completions payload to an Anthropic Messages body.
 *
 * @param payload
 * @param {{ thinkingCache?: ReturnType<typeof createThinkingCache> }} [options]
 */
function toAnthropicRequest(payload: unknown, { thinkingCache }: { thinkingCache?: ThinkingCache } = {}): AnthropicBody {
  const source = (payload && typeof payload === "object" ? payload : {}) as OpenAiPayload;
  const streaming = source.stream === true;
  const model = typeof source.model === "string" && source.model.startsWith("claude-") ? source.model : ANTHROPIC_DEFAULT_MODEL;
  const requested = Number.isFinite(Number(source.max_tokens)) && source.max_tokens != null ? Math.trunc(Number(source.max_tokens)) : 16000;
  const maxTokens = Math.min(streaming ? 64000 : 16000, Math.max(1, requested));
  const input: Array<OpenAiMessage | null | undefined> = Array.isArray(source.messages) ? source.messages : [];

  let index = 0;
  const system: ContentBlock[] = [];
  while (index < input.length && input[index]?.role === "system") {
    const text = plainText(input[index]!.content); // role read above
    if (text) system.push({ type: "text", text });
    index += 1;
  }
  if (system.length) system[system.length - 1]!.cache_control = { type: "ephemeral" };

  const items: ({ role: string, content: ContentBlock[] } | { sys: string })[] = [];
  for (; index < input.length; index += 1) {
    const message = input[index];
    if (!message || typeof message !== "object") continue;
    if (message.role === "system") {
      items.push({ sys: plainText(message.content) });
    } else if (message.role === "user") {
      items.push({ role: "user", content: userBlocks(message.content) });
    } else if (message.role === "tool") {
      items.push({ role: "user", content: [{ type: "tool_result", tool_use_id: String(message.tool_call_id || ""), content: plainText(message.content) }] });
    } else if (message.role === "assistant") {
      const calls: Array<OpenAiToolCall | null | undefined> = Array.isArray(message.tool_calls) ? message.tool_calls : [];
      const cached = calls.length && thinkingCache ? thinkingCache.lookup(calls.map((call) => String(call?.id || ""))) : null;
      if (Array.isArray(cached)) {
        items.push({ role: "assistant", content: cached });
        continue;
      }
      const content: ContentBlock[] = [];
      const text = plainText(message.content);
      if (text) content.push({ type: "text", text });
      for (const call of calls) {
        content.push({ type: "tool_use", id: String(call?.id || ""), name: String(call?.function?.name || ""), input: parseArguments(call?.function?.arguments) });
      }
      items.push({ role: "assistant", content });
    }
  }

  // Place the later system messages.
  const placed: (Turn | null)[] = items.map((item) => ("sys" in item ? null : item));
  const neighbour = (from: number, step: number) => {
    for (let i = from + step; i >= 0 && i < items.length; i += step) {
      const candidate = items[i]!; // i is within bounds
      if (!("sys" in candidate)) return candidate;
    }
    return null;
  };
  items.forEach((item, i) => {
    if (!("sys" in item) || !item.sys) return;
    const prev = neighbour(i, -1);
    const next = neighbour(i, 1);
    if (prev && "role" in prev && prev.role === "user" && (!next || ("role" in next && next.role === "assistant"))) {
      placed[i] = { role: "system", content: item.sys };
      return;
    }
    for (let j = i + 1; j < items.length; j += 1) {
      const target = placed[j];
      if (target && target.role === "user") {
        target.content = [...(target.content as ContentBlock[]), { type: "text", text: item.sys }];
        return;
      }
    }
    placed.push({ role: "user", content: [{ type: "text", text: item.sys }] });
  });

  const messages: Turn[] = [];
  for (const item of placed) {
    // An empty turn (blank text, an assistant with neither text nor calls)
    // is a 400 at Anthropic; dropping it before the merge keeps roles paired.
    if (!item || (Array.isArray(item.content) && !item.content.length)) continue;
    const last = messages[messages.length - 1];
    // Only system turns carry a string; every merged turn carries blocks.
    if (last && last.role === item.role && item.role !== "system") last.content = [...(last.content as ContentBlock[]), ...(item.content as ContentBlock[])];
    else messages.push({ role: item.role, content: item.content });
  }
  const first = messages.findIndex((message) => message.role !== "system");
  if (first >= 0 && messages[first]!.role === "assistant") messages.splice(first, 0, { role: "user", content: [{ type: "text", text: "(continue)" }] });
  while (messages.length && messages[0]!.role === "system") messages.shift();

  const body: AnthropicBody = { model, max_tokens: maxTokens, messages, cache_control: { type: "ephemeral" } };
  if (system.length) body.system = system;
  const tools = (Array.isArray(source.tools) ? source.tools as Array<OpenAiTool | null | undefined> : [])
    .filter((tool): tool is { function: { name?: unknown; description?: unknown; parameters?: unknown } } =>
      Boolean(tool && tool.function && tool.function.name))
    .map((tool) => ({
      name: String(tool.function.name),
      description: tool.function.description || "",
      input_schema: tool.function.parameters || { type: "object", properties: {} },
    }));
  if (tools.length) {
    body.tools = tools;
    body.tool_choice = source.tool_choice === "none" ? { type: "none" } : { type: "auto" };
  }
  const effort = (EFFORTS as Readonly<Record<string, string>>)[String(source.ai_system6_anthropic_effort ?? source.reasoning_effort ?? "").toLowerCase()];
  if (effort) body.output_config = { effort };
  if (FALLBACK_MODELS.includes(model)) body.fallbacks = "default";
  const stop = typeof source.stop === "string" ? [source.stop] : Array.isArray(source.stop) ? source.stop.filter((s: unknown) => typeof s === "string") : [];
  if (stop.length) body.stop_sequences = stop;
  if (streaming) body.stream = true;
  return body;
}

/** @param {string | null | undefined} reason */
function finishReason(reason: string | null | undefined) {
  if (reason === "max_tokens") return "length";
  if (reason === "tool_use") return "tool_calls";
  if (reason === "refusal") return "content_filter";
  return "stop";
}

/** @param usage */
function openAiUsage(usage: unknown) {
  const u = (usage || {}) as AnthropicUsage;
  const cacheRead = Number(u.cache_read_input_tokens) || 0;
  const prompt = (Number(u.input_tokens) || 0) + (Number(u.cache_creation_input_tokens) || 0) + cacheRead;
  const completion = Number(u.output_tokens) || 0;
  return { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion, prompt_tokens_details: { cached_tokens: cacheRead } };
}

/** @param {string} model */
const providerBlock = (model: unknown) => ({ id: "anthropic", host: "Anthropic API", model });

/**
 * Pure: Anthropic message to an OpenAI chat.completion object.
 *
 * @param message
 */
function fromAnthropicMessage(raw: unknown) {
  const message = raw as AnthropicMessage | null | undefined;
  const blocks: Array<ContentBlock | null | undefined> = Array.isArray(message?.content) ? message.content : [];
  const texts = blocks.filter((block): block is ContentBlock => block?.type === "text" && typeof block.text === "string");
  const toolCalls = blocks
    .filter((block): block is ContentBlock => block?.type === "tool_use")
    .map((block) => ({ id: block.id, type: "function", function: { name: block.name, arguments: JSON.stringify(block.input ?? {}) } }));
  const out: { role: string, content: string | null, tool_calls?: unknown[] } = { role: "assistant", content: texts.length ? texts.map((block) => block.text).join("") : null };
  if (toolCalls.length) out.tool_calls = toolCalls;
  return {
    id: message?.id,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: message?.model,
    choices: [{ index: 0, message: out, finish_reason: finishReason(message?.stop_reason) }],
    usage: openAiUsage(message?.usage),
    ai_system6_provider: providerBlock(message?.model),
  };
}

/**
 * Consumes raw Anthropic SSE text (any chunking) and returns OpenAI SSE text.
 *
 * @param [options]
 */
function createAnthropicStreamTranslator({ model = "", onMessage }: { model?: string, onMessage?: (content: ContentBlock[]) => void } = {}) {
  let buffer = "";
  let id = "chatcmpl-anthropic";
  let modelName = model;
  const created = Math.floor(Date.now() / 1000);
  let started = false;
  let done = false;
  let stopReason: string | null = null;
  let usage: AnthropicUsage = {};
  const blocks = new Map<number, ContentBlock>();
  const toolIndex = new Map<number, number>();
  let toolCount = 0;

  /** @param delta @param {Record<string, unknown>} [extra] */
  const chunk = (delta: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
    const out = { id, object: "chat.completion.chunk", created, model: modelName, choices: [{ index: 0, delta: started ? delta : { role: "assistant", ...delta } }], ...extra };
    started = true;
    return `data: ${JSON.stringify(out)}\n\n`;
  };

  /** @param event */
  function handle(event: StreamEvent | null | undefined) {
    if (done || !event || typeof event !== "object") return "";
    // Anthropic numbers every content-block event.
    const index = event.index as number;
    switch (event.type) {
      case "message_start": {
        const message: AnthropicMessage = event.message || {};
        if (message.id) id = message.id;
        if (message.model) modelName = message.model;
        usage = { ...usage, ...(message.usage || {}) };
        return "";
      }
      case "content_block_start": {
        const block: ContentBlock = { ...(event.content_block || {}) };
        if (block.type === "text") block.text = block.text || "";
        if (block.type === "thinking") block.thinking = block.thinking || "";
        if (block.type === "tool_use") block._json = "";
        blocks.set(index, block);
        if (block.type === "tool_use") {
          const k = toolCount++;
          toolIndex.set(index, k);
          return chunk({ tool_calls: [{ index: k, id: block.id, type: "function", function: { name: block.name, arguments: "" } }] });
        }
        return "";
      }
      case "content_block_delta": {
        const block = blocks.get(index);
        const delta = event.delta || {};
        if (!block) return "";
        if (delta.type === "text_delta") {
          block.text = (block.text || "") + (delta.text || "");
          return delta.text ? chunk({ content: delta.text }) : "";
        }
        if (delta.type === "input_json_delta") {
          block._json += delta.partial_json || "";
          return chunk({ tool_calls: [{ index: toolIndex.get(index), function: { arguments: delta.partial_json || "" } }] });
        }
        if (delta.type === "thinking_delta") block.thinking = (block.thinking || "") + (delta.thinking || "");
        else if (delta.type === "signature_delta") block.signature = (block.signature || "") + (delta.signature || "");
        return "";
      }
      case "message_delta": {
        if (event.delta?.stop_reason) stopReason = event.delta.stop_reason;
        usage = { ...usage, ...(event.usage || {}) };
        return "";
      }
      case "message_stop": {
        done = true;
        const content = [...blocks.entries()].sort((a, b) => a[0] - b[0]).map(([, block]) => {
          if (block.type !== "tool_use") return block;
          const { _json, ...rest } = block;
          return { ...rest, input: _json ? parseArguments(_json) : (block.input || {}) };
        });
        if (onMessage) {
          try {
            onMessage(content);
          } catch {
            // The cache is an optimisation; it must not break the stream.
          }
        }
        return finalFrame();
      }
      case "error": {
        done = true;
        const message = String(event.error?.message || "Anthropic stream error");
        const type = String(event.error?.type || "api_error");
        return `data: ${JSON.stringify({ error: { message, type }, ai_system6_error: { message, code: "anthropic_stream_error" } })}\n\ndata: [DONE]\n\n`;
      }
      default:
        return "";
    }
  }

  function finalFrame() {
    const out = {
      id, object: "chat.completion.chunk", created, model: modelName,
      choices: [{ index: 0, delta: {}, finish_reason: finishReason(stopReason) }],
      usage: openAiUsage(usage),
      ai_system6_provider: providerBlock(modelName),
    };
    started = true;
    return `data: ${JSON.stringify(out)}\n\ndata: [DONE]\n\n`;
  }

  /** @param {string} line */
  function line(line: string) {
    const trimmed = line.replace(/\r$/, "");
    if (!trimmed.startsWith("data:")) return "";
    const text = trimmed.slice(5).trim();
    if (!text || text === "[DONE]") return "";
    try {
      return handle(JSON.parse(text));
    } catch {
      return "";
    }
  }

  return {
    /** @param {string} text */
    push(text: unknown) {
      buffer += String(text || "");
      let out = "";
      let at;
      while ((at = buffer.indexOf("\n")) >= 0) {
        out += line(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
      }
      return out;
    },
    end() {
      let out = buffer ? line(buffer) : "";
      buffer = "";
      if (!done) {
        done = true;
        out += finalFrame();
      }
      return out;
    },
  };
}

/**
 * @param {number} status
 * @param body
 */
function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/**
 * The fetch-shaped answer postJsonWithFallback hands back for an Anthropic URL.
 *
 * @param {string} targetUrl
 * @param payload
 * @param {AbortSignal | null | undefined} signal
 * @param options
 * @returns {Promise<Response>}
 */
interface AnthropicCallOptions {
  headers?: Record<string, string>;
  postJson: (url: string, body: unknown, signal: AbortSignal | null | undefined, headers: Record<string, string>, options: { streamResponse: boolean }) => Promise<{ response: unknown }>;
  stream?: boolean;
  thinkingCache?: ThinkingCache;
}

async function anthropicChatResponse(
  targetUrl: string,
  payload: unknown,
  signal: AbortSignal | null | undefined,
  { headers = {}, postJson, stream = false, thinkingCache = defaultThinkingCache }: AnthropicCallOptions = {} as AnthropicCallOptions,
) {
  const pathname = (() => {
    try {
      return new URL(targetUrl).pathname;
    } catch {
      return "";
    }
  })();
  if (/\/embeddings$/.test(pathname)) {
    return jsonResponse(400, { error: { message: "Anthropic does not provide embeddings.", code: "anthropic_no_embeddings" } });
  }
  if (!/\/chat\/completions$/.test(pathname)) {
    return jsonResponse(404, { error: { message: `Unsupported path ${pathname}.`, code: "anthropic_unsupported_path" } });
  }
  const authorization = String(headers.Authorization || headers.authorization || "");
  const apiKey = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!apiKey) return jsonResponse(400, { error: { message: "Missing Anthropic API key", code: "missing_byok_key" } });

  const body = toAnthropicRequest({ ...(payload as Record<string, unknown>), stream }, { thinkingCache });
  const { response: upstream } = await postJson(`${ANTHROPIC_BASE_URL}/v1/messages`, body, signal, anthropicHeaders(apiKey, Boolean(body.fallbacks)), { streamResponse: stream });
  // The transport answers fetch-shaped: ok, status, text() and an async-iterable body.
  const response = upstream as UpstreamResponse;

  if (!response.ok) {
    const text = await response.text();
    let error: { message?: unknown, type?: unknown } = {};
    try {
      error = JSON.parse(text)?.error || {};
    } catch {
      // Not JSON; fall back to the raw text below.
    }
    const message = String(error.message || text || `Anthropic returned ${response.status}`);
    const type = String(error.type || "api_error");
    return jsonResponse(response.status, { error: { message, type, code: type } });
  }

  if (!stream) {
    const message = JSON.parse(await response.text());
    thinkingCache.remember(message.content);
    return jsonResponse(200, fromAnthropicMessage(message));
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const translator = createAnthropicStreamTranslator({ model: body.model, onMessage: (content) => thinkingCache.remember(content) });
  const iterator = response.body[Symbol.asyncIterator]();
  let closed = false;
  /** @type {ReadableStream<Uint8Array>} */
  const readable = new ReadableStream({
    start(controller) {
      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // Already closed.
        }
        Promise.resolve(iterator.return?.()).catch(() => {});
      };
      if (signal) {
        if (signal.aborted) close();
        else signal.addEventListener("abort", close, { once: true });
      }
    },
    async pull(controller) {
      if (closed) return;
      try {
        // Keep reading until something is enqueued, or the stream is done:
        // a pull that enqueues nothing is not called again.
        for (;;) {
          const step = await iterator.next();
          if (closed) return;
          if (step.done) {
            const tail = translator.push(decoder.decode()) + translator.end();
            if (tail) controller.enqueue(encoder.encode(tail));
            closed = true;
            controller.close();
            return;
          }
          const value = step.value;
          const text = typeof value === "string" ? value : decoder.decode(value, { stream: true });
          const out = translator.push(text);
          if (out) {
            controller.enqueue(encoder.encode(out));
            return;
          }
        }
      } catch (error) {
        if (closed) return;
        const message = String((error as { message?: unknown } | null | undefined)?.message || error || "Anthropic stream failed");
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: { message, type: "api_error" }, ai_system6_error: { message, code: "anthropic_stream_error" } })}\n\ndata: [DONE]\n\n`));
        closed = true;
        controller.close();
      }
    },
    cancel() {
      closed = true;
      Promise.resolve(iterator.return?.()).catch(() => {});
    },
  });
  return new Response(readable, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

export {
  ANTHROPIC_BASE_URL,
  ANTHROPIC_DEFAULT_MODEL,
  ANTHROPIC_MODELS,
  anthropicChatResponse,
  anthropicHeaders,
  createAnthropicStreamTranslator,
  createThinkingCache,
  fromAnthropicMessage,
  isAnthropicUrl,
  toAnthropicRequest,
};
