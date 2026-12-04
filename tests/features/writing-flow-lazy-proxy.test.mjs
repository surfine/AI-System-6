// The writing flow's pre-load surface (P026): before the module loads,
// window.AISystem6WritingFlow is a Proxy over lazy stubs, so a caller may
// reach any member by name before Writing Flow has loaded. The first stub
// call fires the lazy load; the real namespace then replaces the stubs. What
// the old contract could not see (o95 tested the writing-agent lazy path, not
// this Proxy) is the Proxy's own three promises, so this contract holds them:
//   - a stub member answers before the module loads;
//   - a missing member stays undefined, never a no-op;
//   - the first stub call loads the module, and the loaded namespace answers.
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("writing-flow-lazy-proxy");
const config = read("app/core/config.js");

test.assertMatches(config, /function installLazyNamespaceProxy\(name\s*\)/, "the namespace proxy factory exists");
test.assertIncludes(config, 'installLazyNamespaceProxy("AISystem6WritingFlow")', "the writing flow namespace is the proxied one");

const { createAppBoot } = await import("../helpers/app-boot.mjs");
const vmw = await createAppBoot();
await vmw.settleBoot();

const before = await vmw.run(`(() => {
  const flow = window.AISystem6WritingFlow;
  window.__flowProxyRef = flow;
  return {
    namespaceExists: flow !== undefined,
    loadedYet: window.AISystem6WritingFlowLoaded === true,
    stubAnswers: typeof flow.openWritingFlowWindows === "function",
    missingStaysUndefined: flow.memberThatNeverExists,
  };
})()`);
test.assert(before.namespaceExists === true && before.loadedYet === false,
  "after boot the flow namespace exists but the module has not loaded");
test.assert(before.stubAnswers === true, "a stub member answers by name before the module loads");
test.assert(before.missingStaysUndefined === undefined,
  "a member the module will not have stays undefined, never a no-op");

const after = await vmw.run(`(async () => {
  try { await window.AISystem6WritingFlow.openWritingFlowWindows(); } catch {}
  return {
    loaded: window.AISystem6WritingFlowLoaded === true,
    replaced: window.AISystem6WritingFlow !== window.__flowProxyRef,
    realNamespaceAnswer: typeof window.AISystem6WritingFlow.renderPipeline === "function",
  };
})()`);
test.assert(after.loaded === true, "the first stub call loads the Writing Flow module");
test.assert(after.replaced === true, "the module replaces the proxy with its own namespace");
test.assert(after.realNamespaceAnswer === true, "and the loaded namespace answers with its real members");

test.finish();
