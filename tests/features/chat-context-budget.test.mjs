// Unified spec (2026-10-10) C03 contract: the budget comes from the FINAL
// payload and the provider's REAL input limit; unknown providers get nulls,
// never advertised maxima; the vendor contextBudget formula matches the 8K
// test fixture (trigger 5888); the capability profile carries its doc version
// and refuses to guess for unlisted providers.
import { pathToFileURL } from "node:url";
import { createFeatureTest, read, desktopRoot } from "../helpers/feature-test-harness.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";

const test = createFeatureTest("chat-context-budget");
const chat = read("app/core/chat-messages.js");
const capabilities = read("app/core/chat-context-capabilities.js");

// --- shape: readModelBudget consults the capability profile ---
test.assert(chat.includes("input_limit"), "the budget carries a separate input limit");
test.assert(chat.includes('"provider-input-limit"'), "a provider-derived budget names its source");
test.assert(chat.includes('"browser_estimate"'), "an unknown provider falls back to the browser estimate (named, not hidden)");
test.assert(chat.includes("resolveInputLimit"), "the budget consults the capability profile resolver");
test.assert(capabilities.includes("docVersion"), "the capability profile carries a documentation version");
test.assert(capabilities.includes('inputLimit: null'), "unknown providers carry null limits, never advertised maxima");

// --- the capability profile, loaded by the booted desk the way chat loads it ---
const boot = await createAppBoot();
await boot.settleBoot();
await boot.context.AISystem6LazyModules["app/core/chat-context-capabilities.js"]();
const caps = boot.context.AISystem6ChatContextCapabilities;

const deepseek = caps.capabilityFor("deepseek", "deepseek-flash");
test.assert(deepseek.known === true && deepseek.inputLimit === 1000000 && deepseek.contextWindow === 1000000,
  "deepseek's profile carries its documented input limit and window");
test.assert(deepseek.docVersion === "2026-10-19", "the profile names its documentation version");
const unknown = caps.capabilityFor("some-new-provider", "x");
test.assert(unknown.known === false && unknown.inputLimit === null && unknown.contextWindow === null,
  "an unlisted provider gets null limits (never advertised maxima)");
const fuzzy = caps.capabilityFor("deepseek-official", "");
test.assert(fuzzy.known === true, "provider name matching handles common variants");

// --- the vendored contextBudget formula (the spec's 8K fixture) ---
const { contextBudget } = await import(pathToFileURL(`${desktopRoot}/app/vendor/unified-spec/contracts.mjs`).href);
const vendoredBudget = {
  over: contextBudget({ window: 8192, inputLimit: 8192, reply: 1024, summary: 1024, directive: 256, safety: 512, growth: 512, input: 6000 }),
  fitsCase: contextBudget({ window: 8192, inputLimit: 8192, reply: 1024, summary: 1024, directive: 256, safety: 512, growth: 512, input: 5000 }),
};
test.assert(vendoredBudget.over.trigger === 5888, `the 8K fixture trigger is 5888 (${vendoredBudget.over.trigger})`);
test.assert(vendoredBudget.over.needsCompaction === true, "6000 input needs compaction");
test.assert(vendoredBudget.fitsCase.needsCompaction === false && vendoredBudget.fitsCase.fitsNormal,
  "5000 input fits without compaction");

// --- the chat path's real readModelBudget honors a provider input limit ---
// The booted desk's own readModelBudget, with a shared-remote deepseek route.
boot.context.assignCloudConfig({ active: true, provider: "deepseek", model: "deepseek-flash", credentialMode: "shared-remote" });
const realBudget = await boot.context.readModelBudget({
  messages: [
    { role: "system", content: "x".repeat(2000) },
    { role: "user", content: "y".repeat(2000) },
    { role: "assistant", content: "z".repeat(2000) },
  ],
}, { taskKind: "chat" });
test.assert(realBudget.input_limit === 1000000 && realBudget.provider_scope === "cloud:deepseek",
  `the real readModelBudget resolves deepseek's input limit (${realBudget.input_limit}, ${realBudget.provider_scope})`);
test.assert(realBudget.budget_source === "provider-input-limit",
  "a known provider names its budget source provider-input-limit");
boot.context.assignCloudConfig({ active: false, provider: "deepseek", model: "deepseek-flash", credentialMode: "shared-remote" });
const b = await boot.context.readModelBudget({ messages: [{ role: "user", content: "q" }] }, { taskKind: "chat" });
const localBudget = { source: b.budget_source, limit: b.input_limit };
test.assert(localBudget.source === "browser_estimate" && localBudget.limit === null,
  "the local route keeps the browser estimate with no input limit");

test.finish();
