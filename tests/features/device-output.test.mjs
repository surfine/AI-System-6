// The built-in model's structured answers are checked before the page takes
// them (apps/server/server/device-output.ts). The fixtures are Bonsai 2 4B's
// own answers on the iPhone 18 Pro in the P4 spike
// (internal/evidence/p4-pre/on-device-spike/results/bonsai-product2-device.json):
// a DocMap with 24 children for 5 branches, a ClioChart candidate without its
// envelope, and an envelope broken by a source line that holds `{"available":
// false}`, plus the Mac rerun's extraction list whose items close twice. Each must come out parseable and inside the task's limits, and
// nothing the model did not write may appear.

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createFeatureTest, root } from "../helpers/feature-test-harness.mjs";

const require = createRequire(import.meta.url);
const test = createFeatureTest("device-output");
const { checkDeviceOutput, checkDocMap, parseModelJson, DOCMAP_LIMITS } = require("../../apps/server/server/device-output.ts");
const fixture = (name) => readFileSync(join(root, "tests/fixtures/device-output", name), "utf8");

// DocMap: Bonsai's real map, five branches of four or five children.
{
  const raw = fixture("bonsai-docmap.txt");
  const checked = checkDeviceOutput("docmap", raw);
  test.assert(checked?.kind === "docmap" && JSON.stringify(checked.counts.children) === "[5,4,5,5,5]", "the real map is counted: 5 branches, 24 children");
  test.assert(checked.ok && checked.repaired && JSON.stringify(checked.repairs) === JSON.stringify(["dropped 9 child item(s) beyond 3 per branch"]),
    "it is trimmed to three children per branch and says how many were dropped");
  const again = checkDocMap(checked.text);
  test.assert(again.ok && !again.repairs.length && again.counts.children.every((n) => n === 3), "the trimmed map passes its own check unchanged");
  const lines = new Set(raw.split("\n"));
  test.assert(checked.text.split("\n").every((line) => !line || lines.has(line)), "every kept line is the model's own, in its order");
  test.assert(checked.text.startsWith("# 可用性矩阵\n系统报告与路由状态"), "the title and the summary line stay");
}
{
  const thin = checkDocMap("# T\n\n## A\n- a1\n- a2\n## B\n- b1\n## C\n- c1\n- c2");
  test.assert(!thin.ok && !thin.repaired, "a map too thin to repair is not changed");
  test.assert(JSON.stringify(thin.problems) === JSON.stringify([
    `3 branches, at least ${DOCMAP_LIMITS.minBranches} expected`,
    "branch \"B\" has 1 children, at least 2 expected",
  ]), "the problems name the missing branch count and the thin branch, so the page's repair pass runs");
  const deep = checkDocMap("# T\n## A\n- a1\n  - d1\n  - d2\n    - x\n- a2\n## B\n- b1\n- b2\n## C\n- c1\n- c2\n## D\n- d1\n- d2\n## E\n- e1\n- e2\n## F\n- f1\n- f2");
  test.assert(deep.ok && deep.text.includes("  - d1") && !deep.text.includes("  - d2") && !deep.text.includes("    - x") && !deep.text.includes("## F") && !deep.text.includes("- f1"),
    "one detail per child, nothing deeper, and a sixth branch goes with its children");
  test.assert(checkDocMap("```markdown\n# T\n## A\n- a\n- b\n## B\n- a\n- b\n## C\n- a\n- b\n## D\n- a\n- b\n```").repairs[0] === "removed a code fence", "a fenced map is unfenced");
}

// ClioChart: the envelope the parser needs, from the two real failures.
{
  const bare = fixture("bonsai-cliochart-bare-quote.txt");
  let threw = false;
  try { JSON.parse(bare); } catch { threw = true; }
  test.assert(threw, "the real envelope does not parse as the model wrote it");
  const checked = checkDeviceOutput("clio-chart", bare);
  const value = JSON.parse(checked.text);
  test.assert(checked.ok && checked.repaired && checked.repairs.includes("escaped quotes inside strings"), "the stray quotes are escaped");
  test.assert(value.candidates[0].nodes[1].quote === "辅助程序像 Vision 一样输出 `{\"available\": false}`", "the quoted source line survives intact");
  test.assert(checked.problems.includes("1 of 3 candidates"), "a short answer is reported, not padded");

  const noEnvelope = checkDeviceOutput("tools.clio-chart", fixture("bonsai-cliochart-no-envelope.txt"));
  const wrapped = JSON.parse(noEnvelope.text);
  test.assert(noEnvelope.ok && Array.isArray(wrapped.candidates) && wrapped.candidates[0].kind === "flow" && wrapped.candidates[0].nodes.length > 5,
    "a candidate without its envelope is wrapped, with the one kind all its nodes name");
  const mixed = checkDeviceOutput("clio-chart", JSON.stringify({ title: "t", nodes: [{ type: "flow" }, { type: "tree" }] }));
  test.assert(!mixed.ok && mixed.problems[0] === "no top-level \"candidates\" list", "no kind is guessed when the nodes disagree");
  test.assert(!checkDeviceOutput("clio-chart", "Here are three charts.").ok, "prose is not JSON");
}

// Generic JSON tasks and the tasks that are not checked.
{
  // Bonsai's own extraction answer on the Mac rerun (q13): every item closed twice.
  const doubled = fixture("bonsai-claims-double-close.txt");
  let threw = false;
  try { JSON.parse(doubled); } catch { threw = true; }
  const claims = checkDeviceOutput("source.extract-facts", doubled);
  test.assert(threw && claims?.kind === "json" && claims.ok && claims.repairs.includes("dropped brackets that closed nothing"),
    "a list whose items close twice is repaired by dropping the brackets that close nothing");
  test.assert(JSON.parse(claims.text).claims.length === 5 && JSON.parse(claims.text).claims.every((c) => c.claim && c.evidence),
    "all five claims and their evidence survive");

  const fenced = parseModelJson("Sure:\n```json\n{\"a\": 1}\n```");
  test.assert(fenced?.value?.a === 1, "a preface and a fence around the JSON are removed");
  test.assert(checkDeviceOutput("chat", "Hello.") === null && checkDeviceOutput("three-questions", "1. ?") === null, "prose tasks are not checked");
  test.assert(checkDeviceOutput("no-such-task", "{}") === null, "an unknown task is not checked");
  const quickDraft = checkDeviceOutput("writing.quick-draft", "```json\n{\"title\":\"x\"}\n```");
  test.assert(quickDraft?.kind === "json" && quickDraft.ok && quickDraft.text === "{\"title\":\"x\"}", "a registered JSON task is parsed and unfenced");
}

test.finish();
