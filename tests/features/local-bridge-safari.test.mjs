// Public web reaches the writer's Mac through the loopback bridge. Chromium
// needs targetAddressSpace: "loopback"; Safari rejects it. The Safari check
// must not depend on the lazy LM Studio client having loaded (it answered
// undefined before the client loaded, so Safari got the Chromium-only flag).
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createFeatureTest, desktopRoot } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("local-bridge-safari");
const source = readFileSync(join(desktopRoot, "app/core/service-providers.js"), "utf8");

function bridgeFetchOptions(userAgent, vendor) {
  const calls = [];
  const window = { AISystem6Capabilities: undefined }; // LM Studio client NOT loaded
  const ctx = vm.createContext({
    window,
    navigator: { userAgent, vendor },
    localStorage: { getItem: () => "tok" },
    fetch: (url, init) => { calls.push({ url, init }); return Promise.resolve({}); },
  });
  vm.runInContext(source, ctx, { timeout: 5000 });
  window.AISystem6LocalBridge.fetch("/api/x", {}, true);
  return calls[0];
}

const SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const safari = bridgeFetchOptions(SAFARI, "Apple Computer, Inc.");
test.assert(safari.init.targetAddressSpace === undefined, "Safari never gets targetAddressSpace, even before the LM Studio client loads");
test.assert(safari.init.mode === "cors" && safari.init.headers["X-AI-System-6-Bridge"] === "tok", "the bridge still sends cors + token");
const chrome = bridgeFetchOptions(CHROME, "Google Inc.");
test.assert(chrome.init.targetAddressSpace === "loopback", "Chromium keeps targetAddressSpace: loopback");
test.finish();
