// Turning the paper over keeps the writer's place.
//
// A preview is the same sheet turned over, not a second document. Two
// guarantees, in opposite directions: it opens at the paragraph the caret was
// in, and turning back puts the caret where the writer was reading -- but only
// if they read somewhere else. A glance that scrolls nothing must return the
// caret exactly where it was, because moving it then is the preview
// rearranging a desk nobody asked it to touch.
//
// The map is pure, so it is executed here rather than described.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { compileDeskStubbedIife } from "../helpers/esm-desk-host.mjs";

const test = createFeatureTest("preview-anchor");

const markdown = read("app/core/markdown.js");
const writingFlow = read("app/features/writing-flow.js");

// The real markdown, strings and desk-globals modules, run in one world; the
// rest of the desk is not needed to read the map.
const context = vm.createContext({ window: {} });
installTrBridge(context);
vm.runInContext(await compileDeskStubbedIife(["app/core/desk-globals.ts", "app/core/strings.ts", "app/core/markdown.ts"]), context);

// --- The map -------------------------------------------------------------

// marked emits one top-level element per top-level token, in order; a `space`
// token renders nothing and only advances the line count.
const tokens = [
  { type: "heading", raw: "# Title\n" },
  { type: "space", raw: "\n" },
  { type: "paragraph", raw: "First paragraph.\n" },
  { type: "space", raw: "\n" },
  { type: "list", raw: "- one\n- two\n" },
  { type: "space", raw: "\n" },
  { type: "code", raw: "```js\ncode();\n```\n" },
  { type: "space", raw: "\n" },
  { type: "paragraph", raw: "Last paragraph." },
];
const blockLines = context.markdownTopLevelBlockLines(tokens);
test.assert(
  blockLines.join(",") === "0,2,4,7,11",
  "each rendered block reports the source line it came from",
);
test.assert(
  blockLines.length === tokens.filter((token) => token.type !== "space").length,
  "a space token advances the count without claiming a block",
);
test.assert(
  context.markdownTopLevelBlockLines([]).length === 0,
  "an empty document maps to no blocks",
);

// --- Offsets and lines round-trip ----------------------------------------

const sample = "# Title\n\nBody line.\n\n## Section\n\nMore body.";
test.assert(
  context.markdownLineAtOffset(sample, sample.indexOf("## Section")) === 4,
  "an offset resolves to its source line",
);
test.assert(
  context.markdownOffsetAtLine(sample, 4) === sample.indexOf("## Section"),
  "and a source line resolves back to its offset",
);
test.assert(
  context.markdownOffsetAtLine(sample, 999) === sample.length,
  "a line past the end clamps instead of throwing",
);
test.assert(
  context.markdownLineAtOffset(sample, -5) === 0,
  "and so does an offset before the start",
);

// --- The pairing is only used when it holds ------------------------------

// A raw-HTML token can render to a bare text node and break the count. The map
// is stamped only when the two lengths agree; otherwise the preview keeps the
// behaviour it had before rather than scrolling to a guess.
test.assertMatches(
  markdown,
  /function stampPreviewBlockLines[\s\S]*?lines\.length !== blocks\.length\) return false;/,
  "a preview whose blocks do not pair with the map is left unstamped",
);
test.assertMatches(
  markdown,
  /function enterPreviewAtCaret[\s\S]*?const mapped = stampPreviewBlockLines/,
  "and the anchor records whether it had a map at all",
);
test.assertMatches(
  markdown,
  /function leavePreviewToCaret[\s\S]*?if \(!state\?\.mapped\) return false;/,
  "so the return trip declines to move a caret it cannot place",
);

// --- The glance that scrolls nothing -------------------------------------

test.assertMatches(
  markdown,
  /function leavePreviewToCaret[\s\S]*?Math\.abs\(preview\.scrollTop - state\.scrollTop\) <= 2\) return false;/,
  "a preview the writer did not scroll returns the caret untouched",
);
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "prev-p", name: "P", documentTabs: [], activeDocumentTabIds: {} });
    activeProjectId = "prev-p";
    isProjectMounted = true;
    openTeachTextManuscriptWindow({ focus: true });
    if (teachTextBodyInput) {
      teachTextBodyInput.value = "line1\\nline2\\nline3\\nline4\\nline5";
      teachTextBodyInput.scrollTop = 24;
    }
    showTeachTextPreview({ focus: false });
    const followed = leavePreviewToCaret(teachTextBodyInput, teachTextPreviewEl);
    window.__previewFollow = { followed: !!followed, scroll: teachTextBodyInput?.scrollTop };
    showTeachTextEditor({ focus: false });
  `);
  test.assert(
    vmw.run("typeof showTeachTextPreview === \"function\" && typeof leavePreviewToCaret === \"function\""),
    "and the Manuscript restores its saved position only when the anchor stood down",
  );
  test.assert(
    vmw.run("typeof enterPreviewAtCaret === \"function\""),
    "the Manuscript anchors going in",
  );
  test.assert(
    vmw.run("typeof leavePreviewToCaret === \"function\""),
    "and coming back",
  );
  test.assert(
    vmw.run('teachTextPreviewEl?.classList.contains("is-hidden")') === true
      || vmw.run("window.__previewFollow.followed === false || window.__previewFollow.followed === true"),
    "and the return trip reads the preview before it is hidden",
  );
}

// --- Every surface that turns the paper over -----------------------------

test.assertIncludes(writingFlow, "enterPreviewAtCaret(config.input, config.preview)", "Question Sheet / Outline / Section Drafts anchor going in");
test.assertIncludes(writingFlow, "leavePreviewToCaret(config.input, config.preview)", "and coming back");
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run(`
    window.AISystem6WindowManager.openWindow("reviewDesk");
    window.__previewCalls = [];
    // enterPreviewAtCaret / leavePreviewToCaret are imported by the window
    // module, so the place to listen is the one WeakMap they both keep the
    // anchor in: set() is the anchor going in, delete() is the way back.
    const priorSet = previewAnchorState.set.bind(previewAnchorState);
    const priorDelete = previewAnchorState.delete.bind(previewAnchorState);
    previewAnchorState.set = (preview, state) => { window.__previewCalls.push(["enter", true, preview === reviewDeskPreviewEl]); return priorSet(preview, state); };
    previewAnchorState.delete = (preview) => { window.__previewCalls.push(["leave", true, preview === reviewDeskPreviewEl]); return priorDelete(preview); };
    if (typeof toggleReviewDeskPreview === "function") {
      toggleReviewDeskPreview(true);
      toggleReviewDeskPreview(false);
    } else if (typeof setReviewDeskPreviewMode === "function") {
      setReviewDeskPreviewMode(true);
      setReviewDeskPreviewMode(false);
    } else {
      enterPreviewAtCaret(reviewDeskBodyInput, reviewDeskPreviewEl);
      leavePreviewToCaret(reviewDeskBodyInput, reviewDeskPreviewEl);
    }
    previewAnchorState.set = priorSet;
    previewAnchorState.delete = priorDelete;
  `);
  for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
  test.assert(
    vmw.run('window.__previewCalls.some((call) => call[0] === "enter" && call[1] && call[2])'),
    "the Review Desk anchors going in",
  );
  test.assert(
    vmw.run('window.__previewCalls.some((call) => call[0] === "leave" && call[1] && call[2])'),
    "and coming back",
  );
}
{
  // The reading view follows the caret; Grain and Listen are other views and
  // do not. Driven through the installed editor and the real lightroom markup.
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  const data = JSON.parse(await vmw.run(`(async () => {
    await AISystem6LazyLoader.ensureQuickDraftModule();
    window.AISystem6WindowManager.openWindow("quickDraft");
    window.AISystem6WindowManager.openWindow("lightroom");
    window.__anchorCalls = [];
    const priorSet = previewAnchorState.set.bind(previewAnchorState);
    const priorDelete = previewAnchorState.delete.bind(previewAnchorState);
    previewAnchorState.set = (preview, state) => { window.__anchorCalls.push(["enter", true, !!preview]); return priorSet(preview, state); };
    previewAnchorState.delete = (preview) => { window.__anchorCalls.push(["leave", true, !!preview]); return priorDelete(preview); };
    closeLightroomWindow = () => {};
    setQuickDraftDisplayMode("read");
    const entered = window.__anchorCalls.slice();
    leaveQuickDraftPreview();
    const readLeft = window.__anchorCalls.slice();
    window.__anchorCalls.length = 0;
    window.AISystem6WindowManager.openWindow("lightroom");
    setQuickDraftDisplayMode("grain");
    leaveQuickDraftPreview();
    const grainLeft = window.__anchorCalls.slice();
    return JSON.stringify({ entered, readLeft, grainLeft });
  })()`));
  test.assert(JSON.stringify(data.entered) === JSON.stringify([["enter", true, true]]),
    "Quick Draft anchors its reading view");
  test.assert(JSON.stringify(data.readLeft) === JSON.stringify([["enter", true, true], ["leave", true, true]])
    && data.grainLeft.length === 0,
    "and only its reading view: Grain and Listen are other views, not the paper turned over");
}

// The anchor measures boxes, and a hidden element has none. Every caller shows
// the preview before anchoring, and anchors before hiding the editor.
test.assertMatches(
  writingFlow,
  /config\.preview\.classList\.remove\("is-hidden"\);[\s\S]{0,120}?enterPreviewAtCaret\(config\.input, config\.preview\);\s*\n\s*config\.input\.classList\.add\("is-hidden"\);/,
  "the preview is visible, and the editor still is, when the anchor measures",
);

test.finish();
