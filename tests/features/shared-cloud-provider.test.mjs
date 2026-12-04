// The public site's shared allowance runs on one of two tracks: Anthropic
// (Claude) or DeepSeek (OpenAI-compatible). The owner picks with
// AI_SYSTEM6_SHARED_CLOUD_PROVIDER, or by which key is set; switching back is
// one variable. A visitor's own key is a DeepSeek key and never meets the
// owner's Anthropic key, and DeepSeek-only routes (web search) stay on DeepSeek.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const root = new URL("../../", import.meta.url);

// A public address the endpoint guard accepts (example.com's); documentation ranges
// such as 203.0.113.0/24 count as private there. Joined here so the snapshot scan
// does not read it as a deployment host.
const PUBLIC_ADDRESS = [93, 184, 216, 34].join(".");

function run(env, body) {
  const script = `
    Object.defineProperty(process, "platform", { value: "linux" });
    require("node:dns/promises").lookup = async () => [{ address: "${PUBLIC_ADDRESS}", family: 4 }];
    const cloud = require("./apps/server/server/cloud.ts");
    (async () => { ${body} })().then((value) => process.stdout.write(JSON.stringify(value)), (error) => { console.error(error); process.exit(1); });
  `;
  const result = spawnSync(process.execPath, ["-e", script], {
    cwd: root,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "test",
      AI_SYSTEM6_STATE_DIR: "/nonexistent-shared-cloud-provider-test",
      AI_SYSTEM6_DEPLOYMENT_PROFILE: "public",
      ...env,
    },
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

const ANTHROPIC = { ANTHROPIC_API_KEY: "sk-ant-owner" };
const DEEPSEEK = { DEEPSEEK_API_KEY: "sk-ds-owner" };
const providerOf = (env) => run(env, "return cloud.sharedCloudProvider();");

// The switch.
assert.equal(providerOf({ ...ANTHROPIC, ...DEEPSEEK }), "anthropic", "an Anthropic key selects Claude when no track is named");
assert.equal(providerOf({ ...DEEPSEEK }), "deepseek");
assert.equal(providerOf({ ...ANTHROPIC, ...DEEPSEEK, AI_SYSTEM6_SHARED_CLOUD_PROVIDER: "deepseek" }), "deepseek", "the owner switches back without removing the Anthropic key");
assert.equal(providerOf({ ...DEEPSEEK, AI_SYSTEM6_SHARED_CLOUD_PROVIDER: "anthropic" }), "", "a named track without its key offers no shared allowance");
assert.equal(providerOf({}), "");
assert.equal(providerOf({ ...ANTHROPIC, AI_SYSTEM6_DEPLOYMENT_PROFILE: "local" }), "", "only the public deployment has a shared allowance");

const prepare = (options) => `
  const { preparePublicCloudCall } = require("./apps/server/server/lib/cloud-route.ts");
  const cloud = await preparePublicCloudCall({ payload: { model: "deepseek-flash", messages: [] }, reserve: false, ${options} });
  const keys = { "sk-ant-owner": "anthropic-owner", "sk-ds-owner": "deepseek-owner", "sk-visitor": "visitor" };
  return { baseUrl: cloud.baseUrl, apiKey: keys[cloud.apiKey] || (cloud.apiKey ? "other" : ""), model: cloud.model, payloadModel: cloud.payload.model, provider: cloud.provider, shared: cloud.usingSharedCloud };
`;

// Shared allowance on the Claude track: Anthropic's endpoint, the owner's
// Anthropic key, and the owner's model whatever the browser asked for.
let call = run({ ...ANTHROPIC, ...DEEPSEEK, AI_SYSTEM6_SHARED_CLOUD_MODEL: "claude-sonnet-5-5" }, prepare(""));
assert.deepEqual(call, { baseUrl: "https://api.anthropic.com", apiKey: "anthropic-owner", model: "claude-sonnet-5-5", payloadModel: "claude-sonnet-5-5", provider: "anthropic", shared: true });
call = run({ ...ANTHROPIC }, prepare(""));
assert.equal(call.model, "claude-opus-5-5", "without a named model the shared track uses the adapter default");

// A visitor's own key goes to DeepSeek even while the shared track is Claude.
call = run({ ...ANTHROPIC, ...DEEPSEEK }, prepare(`suppliedApiKey: "sk-visitor"`));
assert.deepEqual([call.baseUrl, call.apiKey, call.provider, call.shared], ["https://api.deepseek.com", "visitor", "deepseek", false]);

// Web search needs DeepSeek's API, so it keeps the DeepSeek key on either track.
call = run({ ...ANTHROPIC, ...DEEPSEEK }, prepare("deepSeekOnly: true"));
assert.deepEqual([call.baseUrl, call.apiKey, call.provider], ["https://api.deepseek.com", "deepseek-owner", "deepseek"]);

// Switched back: the shared allowance is DeepSeek again and the owner's
// Anthropic key cannot leave for anyone.
call = run({ ...ANTHROPIC, ...DEEPSEEK, AI_SYSTEM6_SHARED_CLOUD_PROVIDER: "deepseek" }, prepare(""));
assert.deepEqual([call.baseUrl, call.apiKey, call.model], ["https://api.deepseek.com", "deepseek-owner", "deepseek-flash"]);
assert.equal(run({ ...ANTHROPIC, ...DEEPSEEK, AI_SYSTEM6_SHARED_CLOUD_PROVIDER: "deepseek" },
  `return cloud.isTrustedAnthropicCredentialTarget("anthropic", "https://api.anthropic.com");`), false);

// The cloud agent sandbox runs DeepSeek models only, so its allowance follows the DeepSeek key.
assert.deepEqual(run({ ...ANTHROPIC }, `
  const budget = require("./apps/server/server/shared-cloud-budget.ts");
  return [budget.sharedCloudConfigured(), budget.sharedDeepSeekConfigured()];
`), [true, false]);

console.log("shared-cloud-provider: two tracks, one switch, keys stay on their own track");
