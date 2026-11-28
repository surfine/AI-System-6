// Retrieval chunking: a text too short for the 80-character floor is kept
// whole as its only chunk (owner ruling, option A); every text that already
// produced a chunk is chunked exactly as before. The golden oracle below is a
// frozen copy of chunkText as it stood before that ruling; the shipped runtime
// must agree with it element for element on a corpus of real long documents.
import { createRequire } from "node:module";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const require = createRequire(import.meta.url);
const test = createFeatureTest("retrieval-chunk-golden");
const retrieval = require("../../apps/desktop/app/shared/retrieval-runtime.js");

// ---- GOLDEN ORACLE: chunkText before the short-text ruling (2026-11-27). ----
// Frozen copy; do not edit to match the runtime. Only the stableHash and
// normalizeText helpers come from the runtime (they are not part of the change).
function goldenPreferredChunkEnd(text, start, hardEnd, minSize) {
  if (hardEnd >= text.length) return text.length;
  const slice = text.slice(start, hardEnd);
  const breakpoints = ["\n\n", "\n", "。", "！", "？", "；", "; ", ". "]
    .map((marker) => {
      const index = slice.lastIndexOf(marker);
      return index >= minSize ? index + marker.length : -1;
    })
    .filter((index) => index > 0);
  return breakpoints.length ? start + Math.max(...breakpoints) : hardEnd;
}
function goldenChunkText(text, source, options = {}) {
  const normalized = typeof options.normalize === "function"
    ? options.normalize(text)
    : retrieval.normalizeText(text);
  const size = Number.isInteger(options.chunkSize) ? options.chunkSize : 900;
  const overlap = Number.isInteger(options.overlap) ? options.overlap : 160;
  if (size < 100 || overlap < 0 || overlap >= size) throw new RangeError("Invalid retrieval chunk geometry.");
  const chunks = [];
  const minBreakSize = Math.floor(size * 0.55);
  let start = 0;
  while (start < normalized.length) {
    const hardEnd = Math.min(start + size, normalized.length);
    const end = goldenPreferredChunkEnd(normalized, start, hardEnd, minBreakSize);
    const content = normalized.slice(start, end).trim();
    if (content.length > 80) {
      chunks.push({
        source,
        content,
        chunkIndex: chunks.length + 1,
        start,
        end,
        chunkHash: retrieval.stableHash(content),
        chunkingVersion: options.chunkingVersion || retrieval.chunkingVersion,
      });
    }
    if (end >= normalized.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}
// ---- END GOLDEN ORACLE ----

// File Floppy's normaliser (app/core/chat-messages.js normalizeMountedChunkText),
// copied so the mounted-file path is covered as well as the default one.
const mountedNormalize = (text) => String(text || "")
  .replace(/\r\n?/g, "\n")
  .replace(/[\f\v ]+/g, " ")
  .replace(/[ ]{2,}/g, " ")
  .replace(/[ \t]+\n/g, "\n")
  .replace(/\n{4,}/g, "\n\n\n")
  .trim();

const corpusFiles = [
  "README.md",
  "README.zh-CN.md",
  "docs/design/DESIGN.md",
  "tests/fixtures/real-corpus/README.md",
  "tests/fixtures/real-corpus/README.zh-CN.md",
  "tests/fixtures/mingming-style-contract.txt",
];
const variants = [
  { label: "default", options: {} },
  { label: "File Floppy normaliser", options: { normalize: mountedNormalize } },
  { label: "small geometry", options: { chunkSize: 300, overlap: 40 } },
  { label: "tight geometry", options: { chunkSize: 120, overlap: 100 } },
];
let compared = 0;
for (const file of corpusFiles) {
  const full = read(file);
  // The whole document, plus slices at several lengths so the tail and the
  // single-chunk / two-chunk boundaries are exercised on real text too.
  const texts = [full, full.slice(0, 81), full.slice(0, 200), full.slice(0, 901), full.slice(0, 1800), `\r\n  ${full.slice(500, 4000)}  \r\n`];
  for (const text of texts) {
    for (const { label, options } of variants) {
      const expected = goldenChunkText(text, file, options);
      if (!expected.length) continue;
      const actual = retrieval.chunkText(text, file, options);
      compared += 1;
      test.assert(JSON.stringify(actual) === JSON.stringify(expected),
        `${file} (${text.length} chars, ${label}): ${expected.length} chunks identical to the pre-ruling algorithm`);
    }
  }
}
test.assert(compared >= 100 && read("README.md").length > 5000, `the golden corpus compared ${compared} real long-document cases`);
test.assert(goldenChunkText(read("docs/design/DESIGN.md"), "d").length > 20, "the corpus includes a document of many chunks");

// The ruling itself: no normal chunk but real content -> exactly one whole chunk.
for (const text of ["短。", "桥下那盏灯一直没修，明天再去看一眼吧。", "x".repeat(80), "  第一行\r\n\r\n第二行  "]) {
  const whole = retrieval.normalizeText(text);
  const chunks = retrieval.chunkText(text, "short.txt");
  test.assert(goldenChunkText(text, "short.txt").length === 0 && chunks.length === 1
    && chunks[0].content === whole && chunks[0].chunkIndex === 1 && chunks[0].start === 0 && chunks[0].end === whole.length
    && chunks[0].chunkHash === retrieval.stableHash(whole) && chunks[0].source === "short.txt",
    `a ${whole.length}-character text is kept whole as its only chunk`);
}
for (const text of ["", "   \n\t  \r\n ", null, undefined]) {
  test.assert(retrieval.chunkText(text, "blank.txt").length === 0, `blank input ${JSON.stringify(text)} still yields no chunk`);
}
test.assert(retrieval.chunkText("x".repeat(81), "s")[0].content.length === 81 && retrieval.chunkText("x".repeat(81), "s").length === 1,
  "an 81-character text was already a chunk and stays one");

test.finish();
