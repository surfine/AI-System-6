// A local model loaded with a small window still has room to answer (owner
// ruling R2, 2026-12-01). Below 16K of context the desk:
//   - sends the short integrity and Humanizer guardrails (the pair the Bonsai
//     model ships with) instead of the full ~2.4K-token pair;
//   - asks a conversation for a reply sized to the window (35%, at least 512)
//     instead of a fixed 4K that an 8K window could not hold beside the prompt;
//   - says so in Control Panel beside the context length.
// 16K and above, and any writing tool, keep the full guardrails and reply.
// Booted desk; the probes are the shipped functions, not copies.
import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("small-local-context");
const vmw = await createAppBoot();
await vmw.settleBoot();

const probe = (contextTokens) => JSON.parse(vmw.run(`(() => {
  contextLengthInput.value = "${contextTokens}";
  renderContextLengthPresets();
  const guardrails = withMarkdownModelMessages([]).map((message) => String(message.content)).join("\\n");
  return JSON.stringify({
    guardrailChars: guardrails.length,
    chatReply: defaultRequestedOutputTokens({ taskKind: "chat" }),
    writingReply: defaultRequestedOutputTokens({ taskKind: "writing.draft-section" }),
    hintShown: !document.getElementById("context-length-small-hint").hidden,
  });
})()`));

const small = probe(8192);
const large = probe(32768);
test.assert(small.guardrailChars < large.guardrailChars / 3,
  `an 8K local window gets the short guardrails (${small.guardrailChars} characters against ${large.guardrailChars})`);
test.assert(small.chatReply === 2867 && large.chatReply === 4096,
  `a conversation's reply is sized to a small window and full on a large one (${small.chatReply} / ${large.chatReply})`);
test.assert(small.writingReply === 4096,
  `a writing tool keeps the full reply even on a small window (${small.writingReply})`);
test.assert(small.hintShown === true && large.hintShown === false,
  "Control Panel says that 16K or more works better only while the window is smaller");
const tiny = probe(4096);
test.assert(tiny.chatReply === 1433, `a 4K window asks for a reply it can hold (${tiny.chatReply})`);

test.finish();
