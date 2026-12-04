// Unified spec (2026-10-10) C02 contract: the send view is separate from the
// original record — versioned compaction records, legacy-unverified handling,
// the user-role envelope, CAS-style coverage commit, and buildPayload that
// assembles without advancing coverage.
import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("compaction-record");
const chat = read("app/core/chat-messages.js");
const compaction = read("app/core/chat-compaction.js");

// --- shape checks over the real source ---
test.assert(compaction.includes("function compactionRecordVersion1"), "a versioned v1 compaction record exists (lazy module)");
test.assert(compaction.includes('kind: "conversation-compaction"'), "the record carries the conversation-compaction kind");
test.assert(chat.includes("legacy-unverified") || chat.includes("legacyRebuildable"),
  "legacy records are kept readable but marked unverified");
test.assert(compaction.includes("function commitCompactionRecord"), "the CAS-style commit exists (lazy module)");
test.assert(compaction.includes("boundary.id !== record.throughMessageId || hash !== record.coveredHash"),
  "the commit verifies the boundary message id AND the covered hash");
test.assert(compaction.includes('role: "user"') && compaction.includes("content: JSON.stringify({"),
  "the summary rides a USER-role envelope built in the lazy module, never system");
test.assert(chat.includes('"historical_context_data"'),
  "the envelope carries the historical-context kind (not an instruction)");
test.assert(/isChatConversationTaskKind\(taskKind\)\) \{[\s\S]{0,300}?commitCompactionRecord\(compressedConversationMemory\)/.test(chat),
  "the commit happens in the send path, after the payload is chosen");

// --- live behavior on the booted desk: record build, CAS commit, stale rejection ---
const desk = await createAppBoot();
await desk.settleBoot();
const conversationOf = () => desk.run("conversation");
await desk.run("window.AISystem6ChatCompaction || ensureChatCompactionModule()");
await desk.run(`(function () {
  rememberInput.checked = true;
  conversation.length = 0;
  conversation.push(
    { id: "m1", role: "user", content: "第一问" },
    { id: "m2", role: "assistant", content: "第一答" },
    { id: "m3", role: "user", content: "第二问" },
    { id: "m4", role: "assistant", content: "第二答" },
    { id: "m5", role: "user", content: "第三问" },
    { id: "m6", role: "assistant", content: "第三答" },
    { id: "m7", role: "user", content: "第四问" },
  );
})()`);

// Build a candidate: 6 covered messages, boundary message m6.
const candidate = JSON.parse(await desk.run(`(async () => {
  await compactConversationMemoryIfNeeded({ keepMessages: 1, force: true, model: "test-model" });
  return JSON.stringify(compressedConversationMemory || null);
})()`));
test.assert(candidate && candidate.version === 1 && candidate.kind === "conversation-compaction",
  `the candidate is a v1 conversation-compaction record (${candidate && candidate.version})`);
test.assert(candidate.throughMessageId === "m6" && candidate.firstKeptMessageId === "m7"
  && candidate.coveredHash.length > 0 && candidate.committed === false,
  "the candidate names its boundary, its first kept message, its hash — and is uncommitted");

// Commit against the unchanged conversation succeeds.
const committed = await desk.run(`(function () {
  const result = commitCompactionRecord(compressedConversationMemory);
  return result ? { committed: result.committed, through: result.throughMessageId, stored: compressedConversationMemory.committed } : null;
})()`);
test.assert(committed && committed.committed === true && committed.through === "m6" && committed.stored === true,
  "committing against the unchanged conversation succeeds");

// A moved conversation rejects the stale candidate.
const staleRejected = await desk.run(`(function () {
  // Roll the record back to uncommitted, then edit the covered history.
  compressedConversationMemory.committed = false;
  conversation[2].content = "被编辑过的第二问";
  const result = commitCompactionRecord(compressedConversationMemory);
  return { rejected: !result || result.committed !== true, stillUncommitted: compressedConversationMemory.committed === false };
})()`);
test.assert(staleRejected.rejected && staleRejected.stillUncommitted,
  "a candidate whose covered messages changed is refused and stays uncommitted");

// Legacy rebuild: a legacy record whose boundary message survives is rebuildable.
const legacy = await desk.run(`(function () {
  // The conversation m3 content edit above means the legacy check must look
  // at its own recorded index, not at the hash.
  conversation[2].content = "第二问";
  return window.AISystem6ChatCompaction.legacyCompactionIsRebuildable({ sourceMessages: 6, text: "旧摘要" }, conversation);
})()`);
test.assert(legacy === true, "a legacy record with its boundary message still present is rebuildable");

test.finish();
