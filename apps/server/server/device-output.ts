// What the built-in model (Bonsai 2 4B) returns for a structured task is
// checked before the page takes it as finished. The spike measured where the
// one local model breaks (internal/evidence/p4-pre/on-device-spike/README.md
// §7.6, §7.9): it follows a JSON envelope, but a quote-heavy source still
// breaks the JSON, and a DocMap comes back with too many branches and
// children. Those are checks, not model settings.
//
// Pure and synchronous: the Mac route (routes/device-model.js) and the iOS
// shell (the device-request bundle in JavaScriptCore) run this same file on
// the finished text. A check never invents content: it can unwrap, escape
// and trim to the task's own stated limits, and it reports every change and
// every problem it could not repair, so a caller can retry or fall back.



import { taskContractForPayload } from "../../desktop/app/shared/model-task-runtime.ts";

// The DocMap prompt's own hard rules (apps/desktop/app/features/docmap.js,
// docMapMindMapPrompt / docMapChildGuidance).
const DOCMAP_LIMITS = Object.freeze({ minBranches: 4, maxBranches: 5, minChildren: 2, maxChildren: 3, maxDetails: 1 });
// ClioChart's magic pass asks for exactly three candidates in one envelope.
const CLIO_CHART_CANDIDATES = 3;

/** @param {string} text */
function stripFence(text: string): string {
  const match = /^\s*```[a-zA-Z]*[ \t]*\n([\s\S]*?)\n?```\s*$/.exec(text);
  return match ? match[1]! : text; // the group is not optional
}

/**
 * The span from the first `{` or `[` to the last matching closer, so a
 * preface or an afterword around the JSON is dropped.
 *
 * @param {string} text
 */
function outermostJson(text: string) {
  const start = text.search(/[[{]/);
  if (start < 0) return null;
  const closer = text[start] === "{" ? "}" : "]";
  const end = text.lastIndexOf(closer);
  return end > start ? text.slice(start, end + 1) : null;
}

/**
 * Escapes a double quote the model left bare inside a string. Where a string
 * stands decides which character may follow its closing quote: a key closes
 * before `:`, a value before `,` `}` `]` or the end. Any other quote inside a
 * string is content (the spike's failure was a quoted source line that itself
 * contained `{"available": false}`). Raw line breaks inside a string are
 * escaped too.
 *
 * @param {string} json
 */
function escapeStrayQuotes(json: string) {
  let out = "";
  /** @type {string[]} */
  const stack = [];
  let expectKey = false;
  let inString = false;
  let isKey = false;
  for (let i = 0; i < json.length; i += 1) {
    const ch = json[i];
    if (!inString) {
      if (ch === "\"") {
        inString = true;
        isKey = stack[stack.length - 1] === "{" && expectKey;
      } else if (ch === "{" || ch === "[") {
        stack.push(ch);
        expectKey = ch === "{";
      } else if (ch === "}" || ch === "]") {
        stack.pop();
        expectKey = false;
      } else if (ch === ",") {
        expectKey = stack[stack.length - 1] === "{";
      } else if (ch === ":") {
        expectKey = false;
      }
      out += ch;
      continue;
    }
    if (ch === "\\") {
      out += ch + (json[i + 1] ?? "");
      i += 1;
      continue;
    }
    if (ch === "\"") {
      const rest = json.slice(i + 1).match(/^\s*(.)/);
      const next = rest ? rest[1] : "";
      const closes = isKey ? next === ":" : next === "" || next === "," || next === "}" || next === "]";
      if (closes) {
        inString = false;
        out += ch;
      } else {
        out += "\\\"";
      }
      continue;
    }
    if (ch === "\n") {
      out += "\\n";
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Drops a closing `}` or `]` that does not close what is open (outside
 * strings). Bonsai 2 4B wrote `{"claim": "…", "evidence": "…"}},{…` for every
 * item of an extraction list on the Mac rerun: one object closed twice.
 *
 * @param {string} json
 */
function dropUnmatchedClosers(json: string) {
  let out = "";
  /** @type {string[]} */
  const stack = [];
  let inString = false;
  for (let i = 0; i < json.length; i += 1) {
    const ch = json[i];
    if (inString) {
      out += ch;
      if (ch === "\\") {
        out += json[i + 1] ?? "";
        i += 1;
      } else if (ch === "\"") {
        inString = false;
      }
      continue;
    }
    if (ch === "\"") inString = true;
    else if (ch === "{" || ch === "[") stack.push(ch === "{" ? "}" : "]");
    else if (ch === "}" || ch === "]") {
      if (stack[stack.length - 1] !== ch) continue;
      stack.pop();
    }
    out += ch;
  }
  return out;
}

/**
 * Parses model JSON, repairing only the shapes the spike saw. Returns the
 * value, the JSON text a parser can take, and the repairs made.
 *
 * @param {string} raw
 *
 */
function parseModelJson(raw: string) {
  const repairs: string[] = [];
  let text = String(raw || "").trim();
  const unfenced = stripFence(text).trim();
  if (unfenced !== text) {
    repairs.push("removed a code fence");
    text = unfenced;
  }
  try {
    return { value: JSON.parse(text), text, repairs };
  } catch {}
  const inner = outermostJson(text);
  if (inner && inner !== text) {
    try {
      return { value: JSON.parse(inner), text: inner, repairs: [...repairs, "removed text around the JSON"] };
    } catch {}
  }
  const around = inner && inner !== text ? ["removed text around the JSON"] : [];
  const base = inner || text;
  const attempts = [
    { text: escapeStrayQuotes(base), repairs: ["escaped quotes inside strings"] },
    { text: dropUnmatchedClosers(base), repairs: ["dropped brackets that closed nothing"] },
    { text: dropUnmatchedClosers(escapeStrayQuotes(base)), repairs: ["escaped quotes inside strings", "dropped brackets that closed nothing"] },
  ];
  for (const attempt of attempts) {
    try {
      const value = JSON.parse(attempt.text);
      return { value, text: JSON.stringify(value), repairs: [...repairs, ...around, ...attempt.repairs] };
    } catch {}
  }
  return null;
}

/** @param candidate */
function isChartCandidate(candidate: unknown): boolean {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return false;
  const shape = candidate as { kind?: unknown, nodes?: unknown, rows?: unknown };
  return typeof shape.kind === "string" && (Array.isArray(shape.nodes) || Array.isArray(shape.rows));
}

/** @param {string} text */
function checkClioChart(text: string) {
  const parsed = parseModelJson(text);
  if (!parsed) return { ok: false, text, repairs: [], problems: ["the answer is not JSON"] };
  const repairs = [...parsed.repairs];
  let value = parsed.value;
  if (Array.isArray(value)) {
    value = { candidates: value };
    repairs.push("wrapped a bare list in {\"candidates\": [...]}");
  } else if (isChartCandidate(value)) {
    value = { candidates: [value] };
    repairs.push("wrapped a single candidate in {\"candidates\": [...]}");
  } else if (value && typeof value === "object" && !Array.isArray(value.candidates) && Array.isArray(value.nodes)) {
    // One candidate without its envelope or its kind ({title, why, nodes}). The
    // kind is taken from the nodes only when they all name the same one.
    const kinds = [...new Set(value.nodes.map((node: { type?: unknown } | null | undefined) => node?.type).filter((type: unknown) => typeof type === "string"))];
    if (typeof value.kind !== "string" && kinds.length === 1) {
      value = { candidates: [{ kind: kinds[0], ...value }] };
      repairs.push(`wrapped a single candidate in {"candidates": [...]} with the kind its nodes name (${kinds[0]})`);
    }
  }
  const problems: string[] = [];
  if (!value || typeof value !== "object" || !Array.isArray(value.candidates)) {
    return { ok: false, text, repairs, problems: ["no top-level \"candidates\" list"] };
  }
  const usable = value.candidates.filter(isChartCandidate);
  if (usable.length !== value.candidates.length) {
    problems.push(`${value.candidates.length - usable.length} candidate(s) without a kind and nodes or rows`);
  }
  if (!usable.length) problems.push("no usable candidate");
  else if (usable.length !== CLIO_CHART_CANDIDATES) problems.push(`${usable.length} of ${CLIO_CHART_CANDIDATES} candidates`);
  const out = repairs.length ? JSON.stringify(value) : text;
  return { ok: usable.length > 0, text: out, repairs, problems };
}

/** @param {string} text */
function checkJson(text: string) {
  const parsed = parseModelJson(text);
  if (!parsed) return { ok: false, text, repairs: [], problems: ["the answer is not JSON"] };
  return { ok: true, text: parsed.repairs.length ? parsed.text : text, repairs: parsed.repairs, problems: [] };
}

/**
 * Counts a DocMap's branches and children against the prompt's limits and
 * trims what goes over them (later items first, keeping the model's order).
 * A map with too few branches or children cannot be repaired here; the
 * problem is reported so the page's own repair pass runs.
 *
 * @param {string} text
 */
function checkDocMap(text: string) {
  const source = stripFence(String(text || ""));
  const lines = source.split(/\r?\n/);
  const branches: { title: string, children: number, details: number }[] = [];
  const kept: string[] = [];
  const trimmed = { branches: 0, children: 0, details: 0, deeper: 0 };
  let branchKept = false;
  let childKept = false;
  let detailsInChild = 0;
  for (const line of lines) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const bullet = /^(\s*)[-*+]\s+/.exec(line);
    // Both heading groups are required, so a match carries them.
    if (heading && heading[1]!.length === 2) {
      branches.push({ title: heading[2]!.trim(), children: 0, details: 0 });
      branchKept = branches.length <= DOCMAP_LIMITS.maxBranches;
      if (!branchKept) trimmed.branches += 1;
      childKept = false;
      if (branchKept) kept.push(line);
      continue;
    }
    if (bullet && branches.length) {
      const depth = Math.floor(bullet[1]!.replace(/\t/g, "  ").length / 2);
      const branch = branches[branches.length - 1]!; // branches.length checked above
      if (depth === 0) {
        branch.children += 1;
        detailsInChild = 0;
        childKept = branchKept && branch.children <= DOCMAP_LIMITS.maxChildren;
        if (branchKept && !childKept) trimmed.children += 1;
        if (childKept) kept.push(line);
      } else if (depth === 1) {
        detailsInChild += 1;
        branch.details += 1;
        const keep = childKept && detailsInChild <= DOCMAP_LIMITS.maxDetails;
        if (childKept && !keep) trimmed.details += 1;
        if (keep) kept.push(line);
      } else if (childKept) {
        trimmed.deeper += 1;
      }
      continue;
    }
    // Title, summary and blank lines; text under a dropped branch goes with it.
    if (!branches.length || branchKept) kept.push(line);
  }
  const problems: string[] = [];
  const counted = branches.slice(0, DOCMAP_LIMITS.maxBranches);
  if (counted.length < DOCMAP_LIMITS.minBranches) {
    problems.push(`${counted.length} branches, at least ${DOCMAP_LIMITS.minBranches} expected`);
  }
  for (const branch of counted) {
    if (branch.children < DOCMAP_LIMITS.minChildren) {
      problems.push(`branch "${branch.title}" has ${branch.children} children, at least ${DOCMAP_LIMITS.minChildren} expected`);
    }
  }
  const repairs: string[] = [];
  if (trimmed.branches) repairs.push(`dropped ${trimmed.branches} branch(es) beyond ${DOCMAP_LIMITS.maxBranches}`);
  if (trimmed.children) repairs.push(`dropped ${trimmed.children} child item(s) beyond ${DOCMAP_LIMITS.maxChildren} per branch`);
  if (trimmed.details) repairs.push(`dropped ${trimmed.details} detail(s) beyond ${DOCMAP_LIMITS.maxDetails} per child`);
  if (trimmed.deeper) repairs.push(`dropped ${trimmed.deeper} bullet(s) deeper than a detail`);
  if (source !== String(text || "")) repairs.unshift("removed a code fence");
  const out = repairs.length ? kept.join("\n").replace(/\n{3,}/g, "\n\n").trim() : String(text || "");
  return {
    ok: problems.length === 0,
    text: out,
    repairs,
    problems,
    counts: { branches: branches.length, children: branches.map((branch) => branch.children) },
  };
}

/**
 * The check for one finished answer of the built-in model, or null when the
 * task has no structured output to check.
 *
 * @param {string} taskKind the request's task kind (an alias or the registered id)
 * @param {string} text
 *
 */
function checkDeviceOutput(taskKind: string, text: string) {
  let contract;
  try {
    contract = taskContractForPayload({ ai_system6_task_kind: taskKind });
  } catch {
    return null;
  }
  const id = String(contract.id || "");
  let result = null;
  let kind = "";
  if (id === "source.docmap") {
    kind = "docmap";
    result = checkDocMap(text);
  } else if (id === "tools.clio-chart") {
    kind = "clio-chart";
    result = checkClioChart(text);
  } else if (contract.output?.kind === "json") {
    kind = "json";
    result = checkJson(text);
  }
  if (!result) return null;
  return { kind, ...result, repaired: result.text !== String(text || "") };
}

export {
  checkDeviceOutput,
  checkDocMap,
  checkClioChart,
  parseModelJson,
  escapeStrayQuotes,
  dropUnmatchedClosers,
  DOCMAP_LIMITS,
};
