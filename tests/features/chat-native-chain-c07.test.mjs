// Unified spec (2026-10-10) C07 contract: the native response chain rebuilds
// after a committed compaction — clioTalkPreviousNativeResponseId refuses the
// old response id when the compaction's coverage advanced past the turn the
// response was built against. Drives the REAL host accessor in ESM.
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";

const test = createFeatureTest("chat-native-chain-c07");

const boot = await createAppBoot();
await boot.settleBoot();
const { clioTalkPreviousNativeResponseId, restoreClioTalkRuntimeState, assignCompressedConversationMemory } = boot.context;

const w = globalThis.window;
w.activeChatModelIdentifier = "served-model";
w.AISystem6LocalLMStudio = {
  currentConfig: () => ({ provider: "lm-studio", endpoint: "http://127.0.0.1:1", baseUrl: "http://127.0.0.1:1", model: "served-model" }),
};

const setConversation = (items) => {
  w.conversation.length = 0;
  w.conversation.push(...items);
};
// The record is installed through the module's own assign seam (restore's
// version-1 path needs the lazy compaction module's coercion, which is a
// separate question from the chain rule under test here).
const setCompaction = (record) => {
  restoreClioTalkRuntimeState(null);
  if (record) assignCompressedConversationMemory({ version: record.committed ? 1 : 0, text: "summary", ...record });
};

// The accessor only trusts a response whose recorded scope still matches the
// live one, and it looks for the turn currently being SENT (deliveryState on
// the trailing user record).
const nativeResponse = (id) => ({
  id, api: "lmstudio-native-v1",
  provider: "lm-studio", endpoint: "http://127.0.0.1:1", model: "served-model",
});

// Scenario A: no compaction, native response on the last assistant turn.
setCompaction(null);
setConversation([
  { id: "m1", role: "user", content: "一" },
  { id: "m2", role: "assistant", content: "一答", providerResponse: nativeResponse("resp-1") },
  { id: "m3", role: "user", content: "二", deliveryState: "sending" },
]);
const noCompaction = clioTalkPreviousNativeResponseId("chat");
test.assert(noCompaction && noCompaction.id === "resp-1",
  "without compaction the previous native response id is returned");

// Scenario B: a committed compaction whose coverage reaches the user turn
// being sent (sourceMessages 2 >= the sending user's index 2) — the response
// predates the compaction boundary, so the chain must NOT continue from it.
setCompaction({
  committed: true, throughMessageId: "m2", coveredHash: "hash-x",
  sourceMessages: 2, providerScope: "local", contextEpoch: 1,
});
setConversation([
  { id: "m1", role: "user", content: "一" },
  { id: "m2", role: "assistant", content: "一答", providerResponse: nativeResponse("resp-1") },
  { id: "m3", role: "user", content: "二", deliveryState: "sending" },
]);
const covered = clioTalkPreviousNativeResponseId("chat");
test.assert(covered === null,
  `a compaction covering the response's own turn refuses the old chain (${JSON.stringify(covered)})`);

// Scenario C: the compaction covers only BEFORE the served response — a later
// native response still serves as the chain prefix.
setCompaction({
  committed: true, throughMessageId: "m2", coveredHash: "hash-y",
  sourceMessages: 2, providerScope: "local", contextEpoch: 1,
});
setConversation([
  { id: "m1", role: "user", content: "一" },
  { id: "m2", role: "assistant", content: "一答", providerResponse: nativeResponse("resp-2") },
  { id: "m3", role: "user", content: "二", deliveryState: "sent" },
  { id: "m4", role: "assistant", content: "二答", providerResponse: nativeResponse("resp-3") },
  { id: "m5", role: "user", content: "三", deliveryState: "sending" },
]);
const stillServed = clioTalkPreviousNativeResponseId("chat");
test.assert(stillServed && stillServed.id === "resp-3",
  `a later response still serves as the chain prefix (${JSON.stringify(stillServed)})`);

// Scenario D: legacy record (no committed marker) does not gate the chain.
setCompaction({ committed: false, sourceMessages: 99 });
setConversation([
  { id: "m1", role: "user", content: "一" },
  { id: "m2", role: "assistant", content: "一答", providerResponse: nativeResponse("resp-4") },
  { id: "m3", role: "user", content: "二", deliveryState: "sending" },
]);
const legacy = clioTalkPreviousNativeResponseId("chat");
test.assert(legacy && legacy.id === "resp-4",
  `an uncommitted compaction does not gate the chain (${JSON.stringify(legacy)})`);

// Scenario E: the gate never widens the scope check — a changed endpoint
// still refuses the chain even with no compaction in play.
setCompaction(null);
setConversation([
  { id: "m1", role: "user", content: "一" },
  { id: "m2", role: "assistant", content: "一答", providerResponse: nativeResponse("resp-4") },
  { id: "m3", role: "user", content: "二", deliveryState: "sending" },
]);
w.AISystem6LocalLMStudio = {
  currentConfig: () => ({ provider: "lm-studio", baseUrl: "http://127.0.0.1:2" }),
};
const scopeMismatch = clioTalkPreviousNativeResponseId("chat");
test.assert(scopeMismatch === null,
  `a mismatched endpoint still refuses the chain (${JSON.stringify(scopeMismatch)})`);

test.finish();
