// 兴趣｜内容｜并排. The switch sits beside 痕迹｜阅读｜听稿, and the rewrite
// reads only the draft it is looking at.
import { loadDeskScripts } from "../helpers/desk-source.mjs"; // first: it and the harness import each other
import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createFeatureTest, read, readLightroomFrame } from "../helpers/feature-test-harness.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { FakeElement, FakeText } from "../helpers/wensi-fake-dom.mjs";

const test = createFeatureTest("quick-draft-tracks");
const desk = read("app/features/draft-desk.js");
const manifest = read("tooling/runtime-manifest.mjs");
const config = read("app/core/config.js");
const lightroom = readLightroomFrame();
const footer = lightroom.slice(lightroom.indexOf('<footer class="lightroom-actions">'));
const tablist = footer.slice(footer.indexOf('role="tablist"'), footer.indexOf("</span>", footer.indexOf('role="tablist"')));

test.assertIncludes(footer, 'data-quick-draft-track="interest"', "兴趣 is a segment on the lightroom footer");
test.assertIncludes(footer, 'data-quick-draft-track="content"', "内容 is a segment on the lightroom footer");
test.assertIncludes(footer, 'data-quick-draft-track="split"', "并排 is a segment on the lightroom footer");
test.assertIncludes(footer, 'class="view-switch quick-draft-track-toggle"', "the track switch is the segmented control");
test.assertIncludes(footer, 'class="view-switch draft-desk-display-switch"', "痕迹｜阅读｜听稿 is the same control, as tabs");
test.assertIncludes(footer, 'role="group"', "the track switch is its own control");
test.assert(!tablist.includes("data-quick-draft-track"), "the track switch is not a fourth 痕迹｜阅读｜听稿 tab");
{
  // The footer's click and change controls live in the lightroom window, not
  // inside the Quick Draft form; the delegation has to reach that window too.
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  const result = JSON.parse(await vmw.run(`(async () => {
    await AISystem6LazyLoader.ensureQuickDraftModule();
    const win = window.AISystem6WindowManager.getWindow("lightroom");
    const record = normalizeQuickDraftRecord({ stage: "draft", workspace: Object.assign({}, blankQuickDraftWorkspace(), { title: "T", body: "有正文。", projectDocId: "doc-1" }), adjustmentLayers: [{ kind: "mingming", enabled: true, strength: 50 }] });
    const project = { id: "tracks-wiring", name: "tracks-wiring", quickDraft: record };
    projects.push(project);
    activeProjectId = project.id;
    AISystem6DraftDesk.renderQuickDraft(record);
    const calls = [];
    const realDisclosure = toggleQuickDraftLayerDisclosure;
    toggleQuickDraftLayerDisclosure = (kind) => { calls.push(["click", kind]); return realDisclosure(kind); };
    const row = win.querySelector('[data-quick-draft-layer-disclosure="mingming"]');
    win.dispatchEvent({ type: "click", target: row, preventDefault: function () {}, stopPropagation: function () {} });
    await Promise.resolve(); await Promise.resolve();
    // updateAdjustmentLayer is imported by the desk, not read off window, so the layer list it
    // builds is what is watched (the harness cannot persist the commit that follows)
    const realNormalize = window.normalizeAdjustmentLayers;
    window.normalizeAdjustmentLayers = (layers) => {
      for (const layer of layers || []) if (layer.strength !== 50) calls.push(["change", layer.kind, { strength: layer.strength }]);
      return realNormalize(layers);
    };
    const select = win.querySelector('[data-quick-draft-adjustment-strength="mingming"]');
    select.value = "75";
    win.dispatchEvent({ type: "change", target: select });
    await new Promise((resolve) => setTimeout(resolve, 0));
    toggleQuickDraftLayerDisclosure = realDisclosure;
    window.normalizeAdjustmentLayers = realNormalize;
    return JSON.stringify(calls);
  })()`));
  test.assert(result.some((call) => call[0] === "click" && call[1] === "mingming"),
    "a click on the lightroom footer reaches the track switch, and every other control of that window");
  test.assert(result.some((call) => call[0] === "change" && call[1] === "mingming" && call[2] && call[2].strength === 75),
    "so does a change to a layer's switch or strength: those controls are not inside the form");
}

test.assertIncludes(manifest, '"app/features/quick-draft-tracks.js"', "the track module stays on the lazy list");
test.assertIncludes(config, '"app/features/quick-draft-tracks.js"', "the Quick Draft loader includes the track module");
test.assertIncludes(read("app/features/lightroom-develop.js"), "trackOwns", "Preview and Develop enable for the content track without adjustment layers");
// The footer keys and the menu rows are one command each. Under the content
// track they used to run different things: the keys the track's rewrite, the
// rows the layers.
{
  const develop = read("app/features/lightroom-develop.js");
  test.assertMatches(develop, /function lightroomPreview\(\) \{\s*if \(typeof (?:window\.)?quickDraftTrackOwnsPaper === "function" && (?:window\.)?quickDraftTrackOwnsPaper\(\)\) \{\s*return generateQuickDraftTraffic\(\{ force: true \}\);/, "Preview under the content track is the track's rewrite");
  test.assertMatches(develop, /function lightroomDevelop\(\) \{\s*if \(typeof quickDraftTrackShouldDevelop === "function" && quickDraftTrackShouldDevelop\(\)\) \{\s*return developQuickDraftTraffic\(\);/, "Develop under the content track is the track's develop");
  test.assertNotIncludes(desk, "await applyAdjustmentLayers();", "no click handler still bypasses the one Preview");
  test.assertNotIncludes(desk, "await developQuickDraftTraffic();", "no click handler still bypasses the one Develop");
  test.assertIncludes(desk, "await window.AISystem6LightroomDevelop?.preview?.();", "the footer key fires the one Preview");
  test.assertIncludes(desk, "await window.AISystem6LightroomDevelop?.develop?.();", "the footer key fires the one Develop");
}

const context = vm.createContext({
  window: { addEventListener() {}, innerWidth: 1200 },
  // The paper is drawn by the tracks view (Preact since P4 pre ticket 8):
  // elements a component can draw into, and an innerHTML that serializes them.
  document: {
    querySelectorAll: () => [],
    createElementNS: (namespace, tag) => new FakeElement(tag, namespace),
    createTextNode: (data) => new FakeText(data),
  },
  console,
  setTimeout,
  clearTimeout,
  queueMicrotask,
  currentLanguage: "zh",
  t: (key) => ({
    lightroom_track_embrace_empty: "你写的，我接着看。",
    lightroom_track_embrace_after: "写下来，就很好。",
  }[key] || key),
})
installTrBridge(context);;
// The shipped path: the islands bundle, then the track module's installer, with
// window as the global object the way the page has it.
Object.assign(vm.runInContext("globalThis", context), context.window);
context.window = vm.runInContext("globalThis", context);
// draft-desk.js keeps its names private and the windows reach them through
// window.AISystem6DraftDesk. This world does not load draft-desk.js, so the
// namespace answers with whatever the case below has put on the context under
// the member's name, looked up at call time (the same shape as the desk-state
// bridge).
context.AISystem6DraftDesk = Object.fromEntries([
  "activeProjectQuickDraft", "lightroomBodyText", "darkroomOf", "renderQuickDraft", "flushPendingQuickDraftCommit",
  "commitQuickDraft", "createQuickDraftAsyncTask", "lightroomSubjectDocumentId", "lightroomWriteDecision",
].map((name) => [name, (...args) => context[name]?.(...args)]));
await loadDeskScripts(context, ["app/windows/apps/quick-draft.js", "app/core/strings.js", "app/features/quick-draft-tracks.js"]);

// The lightroom paper: an element the tracks view draws into.
const paper = () => new FakeElement("div", "http://www.w3.org/1999/xhtml");

const source = "这是一句已经写好的原句，只给这一篇。";
const prompt = context.buildTrafficPrompt(source);
test.assertIncludes(prompt, source, "the prompt carries this draft");
test.assert(!prompt.includes("吃饭"), "the prompt does not explain the rewrite as making a living");
test.assertIncludes(prompt, "不使用任何别的材料", "the prompt refuses any other material");
test.assertIncludes(prompt, "不准新增", "the prompt refuses invented experience");
test.assertIncludes(prompt, "点赞", "the closed standard list is in the prompt");
test.assert(!prompt.includes("博物馆"), "the prompt does not carry the case pages");

const parsed = context.parseTrafficAnswer('{"title":"封","cover":"点","body":"改过的正文","ledger":[{"before":"原句","after":"改后","standard":"播放"},{"before":"x","after":"y","standard":"心情"}]}');
test.assert(parsed?.body === "改过的正文" && parsed.ledger.length === 1 && parsed.ledger[0].standard === "播放", "a ledger entry outside the closed list is dropped");
test.assert(context.parseTrafficAnswer("不是 JSON") === null, "an unreadable answer does not become a draft");

const embrace = context.trafficEmbrace(source);
test.assertIncludes(embrace, "这是一句已经写好的原句", "the header quotes this draft");
test.assertIncludes(embrace, "写下来，就很好。", "the header receives the piece");
test.assert(context.trafficEmbraceOk(embrace), "the header does not explain the device");
test.assert(context.trafficEmbraceOk("右边是为了被人看见") === false, "an explanation of the right column is refused");
test.assert(context.trafficEmbrace("") === "你写的，我接着看。", "a draft with no quotable line gets no invented feeling");
// The track switch, the one content primary and the tracks' own limits, run
// through the shipped track module: setQuickDraftTrack is the page's one door.
{
  const preview = paper();
  let footerSyncs = 0;
  Object.assign(context, {
    refs: { preview, draft: { value: "这是一句原句" } },
    document: Object.assign(context.document, { getElementById: () => null, querySelector: () => null }),
    escapeHtml: (value) => String(value),
    quickDraftMarkdownHtml: (value) => String(value),
    lightroomBodyText: () => "这是一句原句",
    activeProjectQuickDraft: () => null,
    darkroomTargetDocumentId: () => "",
    darkroomOf: () => ({}),
    quickDraftDisplayMode: "read",
    syncQuickDraftMobileAdjustmentActions: () => { footerSyncs += 1; },
    renderQuickDraftPreviewPane: () => {},
    quickDraftModelAvailable: () => false,
  });
  test.assert(context.quickDraftTrackOwnsPaper() === false, "(setup) the interest track does not own the paper");
  await context.setQuickDraftTrack("content");
  const ownsContent = context.quickDraftTrackOwnsPaper();
  const contentHtml = preview.innerHTML;
  await context.setQuickDraftTrack("split");
  const ownsSplit = context.quickDraftTrackOwnsPaper();
  const splitHtml = preview.innerHTML;
  await context.setQuickDraftTrack("interest");
  test.assert(ownsContent === true && ownsSplit === true && context.quickDraftTrackOwnsPaper() === false,
    "a content or split view survives the paper repaint");
  test.assert(splitHtml.includes("quick-draft-track-embrace") && !contentHtml.includes("quick-draft-track-embrace"),
    "the embrace header only belongs to Side by Side");
  test.assert(footerSyncs > 0, "generating or switching a track refreshes the one footer default");
  const uiText = `${contentHtml}${splitHtml}${context.buildTrafficPrompt("这是一句原句")}`;
  test.assert(!uiText.includes("落落"), "generation does not carry a person from the cases");
  test.assert(!uiText.includes("跳出率"), "the UI does not paint predicted bounce rates");
  test.assert(!uiText.includes("完播率"), "the UI does not paint predicted completion rates");
}


// What the model is and is not asked, and what Side by Side says over an empty
// interest. The page's own request helpers are named as the page names them.
{
  let modelAsks = 0;
  const statuses = [];
  Object.assign(context, {
    quickDraftModelAvailable: () => true,
    modelInput: { value: "" },
    beginQuickDraftRequest: () => ({ signal: undefined }),
    settleQuickDraftRequest: () => {},
    setBusy: () => {},
    withMarkdownModelMessages: (messages) => messages,
    setQuickDraftStatus: (message) => statuses.push(message),
    fetchModelPayload: async () => { modelAsks += 1; const stop = new Error("stop"); stop.name = "AbortError"; throw stop; },
    refs: { preview: paper(), draft: { value: "" } },
    lightroomBodyText: () => "这是一句原句",
    quickDraftDisplayMode: "read",
    innerWidth: 1200,
  });
  await context.setQuickDraftTrack("interest");
  test.assert(modelAsks === 0, "opening 兴趣 over a written draft never asks the model");
  context.lightroomBodyText = () => "";
  await context.setQuickDraftTrack("content");
  const askedForEmpty = await context.generateQuickDraftTraffic({ force: true });
  test.assert(askedForEmpty === false && modelAsks === 0 && statuses.includes("lightroom_track_need_interest"),
    "an empty draft does not ask the model, even when forced, and says what it needs");
  await context.setQuickDraftTrack("split");
  context.renderQuickDraftTrackPaper();
  test.assert(context.refs.preview.innerHTML.includes("quick-draft-track-embrace") && context.refs.preview.innerHTML.includes("你写的，我接着看。"),
    "an empty interest still paints the empty embrace on Side by Side");
  context.lightroomBodyText = () => "这是一句原句";
  await context.setQuickDraftTrack("content");
  test.assert(modelAsks === 1, "a written draft on 内容 does ask once (the control for the cases above)");
  await context.setQuickDraftTrack("interest");
  context.refs.draft.value = "这是一句原句";
}

// The split track obeys the desk width, and 冲洗 asks before it writes.
{
  const modalCalls = [];
  Object.assign(context, {
    innerWidth: 1200,
    createQuickDraftAsyncTask: () => ({ projectId: "p", stillOwnsActiveProject: () => true }),
    showSystemModal: async (message, kind) => { modalCalls.push([message, kind]); return "no"; },
    setStatus: () => {},
    setTrackStatus: () => {},
    activeProjectQuickDraft: () => ({ record: { workspace: {} }, project: { id: "p" } }),
    darkroomOf: () => ({ traffic: { body: "改過的正文", sourceKey: "k" } }),
  });
  const wideFits = context.quickDraftTrackFitsSplit();
  context.innerWidth = 700;
  const narrowFits = context.quickDraftTrackFitsSplit();
  context.innerWidth = 1200;
  await context.setQuickDraftTrack("split");
  const wideOwns = context.quickDraftTrackOwnsPaper();
  context.renderQuickDraftTrackPaper();
  const wideHtml = context.refs.preview.innerHTML;
  context.innerWidth = 700;
  context.syncQuickDraftTrackToggle();
  const shrankToInterest = context.quickDraftTrackOwnsPaper();
  await context.setQuickDraftTrack("split");
  const narrowOwns = context.quickDraftTrackOwnsPaper();
  context.renderQuickDraftTrackPaper();
  const narrowHtml = context.refs.preview.innerHTML;
  context.innerWidth = 1200;
  const drafted = await context.developQuickDraftTraffic();
  test.assert(wideFits === true && narrowFits === false, "并排 only appears when the desk is wide enough");
  test.assert(wideOwns === true && shrankToInterest === false, "shrinking out of 并排 returns to 兴趣");
  test.assert(narrowOwns === true && !narrowHtml.includes("quick-draft-track-embrace") && wideHtml.includes("quick-draft-track-embrace"),
    "a narrow desk's 并排 lands on 内容, not a hidden split");
  test.assert(modalCalls.length === 1 && modalCalls[0][0] === "lightroom_track_develop_confirm" && modalCalls[0][1] === "confirm" && drafted === false && context.refs.draft.value === "这是一句原句",
    "冲洗 asks before the content column becomes the body");
}


// The menu rows and the footer keys are one command each: the paper's Preview and
// Develop ARE the darkroom's, and the menu asks the availability the keys ask.
{
  const { createQuickDraftMenuDesk } = await import("../helpers/quick-draft-menu-desk.mjs");
  const desk = await createQuickDraftMenuDesk();
  desk.seedDraft("要预览的正文。");
  test.assert(desk.run(`AISystem6QuickDraft.applyAdjustments === AISystem6LightroomDevelop.preview`) === true,
    "the menu's Preview fires the same function as the footer key");
  test.assert(desk.run(`AISystem6QuickDraft.develop === AISystem6LightroomDevelop.develop`) === true,
    "the menu's Develop fires the same function as the footer key");
  const state = (preview, develop) => desk.run(`lightroomActionState = () => ({ hasBody: true, enabled: true, proof: true, preview: { available: ${preview}, reason: "" }, develop: { available: ${develop}, reason: "" } });`);
  for (const [preview, develop] of [[true, false], [false, true], [true, true], [false, false]]) {
    state(preview, develop);
    test.assert(desk.run(`AISystem6QuickDraft.canPreviewAdjustments()`) === preview && desk.run(`AISystem6QuickDraft.canDevelop()`) === develop,
      `the menu asks the same availability as the keys (preview ${preview}, develop ${develop})`);
  }
}

test.finish();
