// The second pilot: the same instance interfaces on a different application.
// Binding happens once per mount cycle, a real destroy releases the bindings
// and the next mount binds again, and an answer that arrives after the pad
// moved on is not written into it.
//
// The Translation Pad moved whole into TypeScript (stack plan P3), so this
// boots the real desk and loads the window through its own lazy loader; the
// API it exercises is the one the desk and the development preview both use.

import { createFeatureTest } from "../helpers/feature-test-harness.mjs";
import { createAppBoot } from "../helpers/app-boot.mjs";

const test = createFeatureTest("translation-pad-instance");

const vmw = await createAppBoot({ stubbableExports: true });
await vmw.settleBoot();
await vmw.run("AISystem6LazyLoader.ensureTranslationPadModule()");
await vmw.waitFor(() => vmw.run("!!window.AISystem6TranslationPad"));
const run = (code) => vmw.run(code);

test.assert(
  run('typeof window.AISystem6TranslationPad?.dispose === "function"') === true,
  "the pad exposes a dispose step for a real destroy"
);

const binding = await run(`
  (() => {
    const api = window.AISystem6TranslationPad;
    api.mount();
    api.mount();
    const bound = api.resourceCount();
    const first = api.dispose();
    const second = api.dispose();
    const released = api.resourceCount();
    api.mount();
    return { bound, first: first.disposed, second: second.disposed, released, rebound: api.resourceCount() };
  })()
`);
test.assert(binding.bound > 0, "mounting the pad binds its controls");
test.assert(
  binding.first === true && binding.second === false,
  "dispose runs once and a second call is a no-op"
);
test.assert(binding.released === 0, "a destroyed pad holds no bindings");
test.assert(binding.rebound === binding.bound, "the next mount binds again, exactly as many as before");

// --- A stale answer does not overwrite the pad ------------------------------
const stale = await run(`
  (async () => {
    const api = window.AISystem6TranslationPad;
    const source = document.querySelector("#translation-pad-source");
    const result = document.querySelector("#translation-pad-result");
    if (!source || !result) return { skipped: "the pad markup is not in this harness" };
    source.value = "A sentence that needs translating.";
    currentLanguage = "zh"; // the real target resolver: English source text on a Chinese desk translates to zh
    beginLongTask = () => true;
    endLongTask = () => {};
    const pending = [];
    translateTextWithLocalModel = (text) => new Promise((resolve) => {
      pending.push({ text, resolve });
    });

    const first = api.translate();
    await Promise.resolve();
    // A second run starts before the first answers, and the pad is what the
    // writer is looking at: only the current run may write it.
    const second = api.translate();
    await Promise.resolve();
    pending[0].resolve("OLD ANSWER");
    await first;
    pending[1].resolve("CURRENT ANSWER");
    await second;
    return { value: result.value, status: document.querySelector("#translation-pad-status")?.textContent || "" };
  })()
`);
test.assert(stale.skipped === undefined, "the pad markup is present in the harness");
test.assert(
  stale.value === "CURRENT ANSWER",
  "an answer from a superseded run does not overwrite the newer translation"
);

const cleared = await run(`
  (async () => {
    const api = window.AISystem6TranslationPad;
    const source = document.querySelector("#translation-pad-source");
    const result = document.querySelector("#translation-pad-result");
    source.value = "Another sentence that also needs translating.";
    let resolveModel = null;
    translateTextWithLocalModel = () => new Promise((resolve) => { resolveModel = resolve; });
    const pending = api.translate();
    await Promise.resolve();
    // The writer clears the pad while the model is still working; the answer
    // that is already on its way belongs to text that is gone.
    document.querySelector("#translation-pad-clear").dispatchEvent(new Event("click", { bubbles: true }));
    const afterClear = result.value;
    resolveModel("LATE ANSWER FOR CLEARED TEXT");
    await pending;
    return { afterClear, final: result.value };
  })()
`);
test.assert(
  cleared.afterClear === "" && cleared.final === "",
  "an answer for text the writer cleared does not refill the pad"
);


// --- A streaming answer fills the pad as it arrives --------------------------
const streaming = await run(`
  (async () => {
    const api = window.AISystem6TranslationPad;
    const source = document.querySelector("#translation-pad-source");
    const result = document.querySelector("#translation-pad-result");
    source.value = "A paragraph long enough to arrive in pieces.";
    currentLanguage = "zh"; // the real target resolver: English source text on a Chinese desk translates to zh
    beginLongTask = () => true;
    endLongTask = () => {};
    const seen = [];
    translateTextWithLocalModel = async (text, language, options) => {
      options.onProgress?.("第一部分");
      seen.push(result.value);
      options.onProgress?.("第一部分与第二部分");
      seen.push(result.value);
      return "第一部分与第二部分";
    };
    await api.translate();
    return { seen, final: result.value };
  })()
`);
test.assert(
  streaming.seen[0] === "第一部分" && streaming.seen[1] === "第一部分与第二部分",
  "the result box shows each partial translation as it arrives"
);
test.assert(streaming.final === "第一部分与第二部分", "and holds the finished translation at the end");

// --- The sidecar placement reads the pad's input target ---------------------
// window-manager.js anchors the pad beside the window its selection came from.
// The pad owns that target, so it exposes a reader instead of a copy.
const sidecar = await run(`
  (() => {
    const target = document.querySelector("#teachtext-body");
    openTranslationPad({ inputTarget: target, selectionRange: { start: 0, end: 0 } });
    const current = translationPadInputTargetElement();
    clearTranslationPad();
    return { same: current === target, afterClear: translationPadInputTargetElement() };
  })()
`);
test.assert(
  sidecar.same === true,
  "the input target a selection handed the pad is readable by the sidecar placement"
);
test.assert(sidecar.afterClear === null, "clearing the pad releases the input target");

test.finish();
