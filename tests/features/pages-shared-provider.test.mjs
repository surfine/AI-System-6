// The Pages site's shared allowance on two tracks: Claude through the server's
// Anthropic adapter, or DeepSeek's OpenAI-compatible API. Drives the real
// /api/cloud/chat Function with a verified session, a fake budget ledger and a
// fake upstream, and checks where each request goes and with which key.
import assert from "node:assert/strict";
import { onRequestPost } from "../../functions/api/cloud/chat.js";
import { onRequestGet as capabilities } from "../../functions/api/capabilities.js";
import { issueSessionCookie } from "../../functions/_lib/public-session.js";
import { sharedCloudProvider } from "../../functions/_lib/shared-provider.mjs";

const ledger = {
  idFromName: (name) => name,
  get: () => ({
    reserve: async () => ({ ok: true, reservationId: "r1", remainingSessionRequests: 9 }),
    settle: async () => ({ ok: true }),
  }),
};
const baseEnv = {
  TURNSTILE_SECRET: "t",
  TURNSTILE_SITE_KEY: "s",
  AI_SYSTEM6_SESSION_SECRET: "x".repeat(48),
  CLOUD_BUDGET: ledger,
};
const KEYS = { ANTHROPIC_API_KEY: "sk-ant-owner", DEEPSEEK_API_KEY: "sk-ds-owner" };

const calls = [];
globalThis.fetch = async (url, init = {}) => {
  const headers = init.headers || {};
  const body = JSON.parse(init.body || "{}");
  calls.push({ url: String(url), auth: headers["x-api-key"] || String(headers.Authorization || "").replace(/^Bearer /, ""), body });
  if (String(url).startsWith("https://api.anthropic.com")) {
    return new Response(JSON.stringify({
      id: "msg_1", type: "message", role: "assistant", model: body.model, stop_reason: "end_turn",
      content: [{ type: "text", text: "来自 Claude" }], usage: { input_tokens: 12, output_tokens: 5 },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return new Response(JSON.stringify({
    choices: [{ index: 0, message: { role: "assistant", content: "来自 DeepSeek" }, finish_reason: "stop" }],
    usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 },
  }), { status: 200, headers: { "Content-Type": "application/json" } });
};

async function chat(env, body = {}) {
  const cookie = (await issueSessionCookie(env)).split(";")[0];
  const request = new Request("https://system6.example/api/cloud/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ model: "deepseek-flash", messages: [{ role: "user", content: "你好" }], ...body }),
  });
  calls.length = 0;
  const response = await onRequestPost({ request, env });
  const data = await response.json();
  return { status: response.status, text: data?.choices?.[0]?.message?.content, call: calls[0] };
}

// The switch, the same rule as the Node server's.
assert.equal(sharedCloudProvider({ ...KEYS }), "anthropic");
assert.equal(sharedCloudProvider({ ...KEYS, AI_SYSTEM6_SHARED_CLOUD_PROVIDER: "deepseek" }), "deepseek");
assert.equal(sharedCloudProvider({ DEEPSEEK_API_KEY: "k" }), "deepseek");
assert.equal(sharedCloudProvider({ DEEPSEEK_API_KEY: "k", AI_SYSTEM6_SHARED_CLOUD_PROVIDER: "anthropic" }), "");

// Claude track: Anthropic's Messages API, the owner's Anthropic key, the
// owner's model, and the answer back in the OpenAI shape the desk reads.
let result = await chat({ ...baseEnv, ...KEYS, AI_SYSTEM6_SHARED_CLOUD_MODEL: "claude-sonnet-5-5" });
assert.equal(result.status, 200);
assert.equal(result.text, "来自 Claude");
assert.equal(result.call.url, "https://api.anthropic.com/v1/messages");
assert.equal(result.call.auth, "sk-ant-owner");
assert.equal(result.call.body.model, "claude-sonnet-5-5");

// A visitor's own key goes to DeepSeek even while the shared track is Claude.
result = await chat({ ...baseEnv, ...KEYS }, { _cloud_api_key: "sk-visitor" });
assert.equal(result.call.url, "https://api.deepseek.com/v1/chat/completions");
assert.equal(result.call.auth, "sk-visitor");

// Switched back to DeepSeek: the owner's Anthropic key is never sent.
result = await chat({ ...baseEnv, ...KEYS, AI_SYSTEM6_SHARED_CLOUD_PROVIDER: "deepseek" });
assert.equal(result.text, "来自 DeepSeek");
assert.equal(result.call.url, "https://api.deepseek.com/v1/chat/completions");
assert.equal(result.call.auth, "sk-ds-owner");

// Capabilities name the track, so Control Panel says who receives the text.
const caps = await (await capabilities({ request: new Request("https://system6.example/api/capabilities"), env: { ...baseEnv, ...KEYS } })).json();
assert.equal(caps.public_access.shared_cloud.provider, "anthropic");
assert.equal(caps.public_access.shared_cloud.model, "claude-opus-5-5");

console.log("pages-shared-provider: the Pages chat answers on the owner's track, keys stay on theirs");
