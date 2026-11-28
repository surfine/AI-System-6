// The shell bridge's capability contract: web, the macOS TinyJS shell and the
// iOS WKWebView shell declare what they can do there, and a desktop-only
// method does not appear on iOS even when a native method exists.

import vm from "node:vm";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("platform-shell");

const bridgeWith = (nativeShell) => {
  const runtime = createAppBootVm();
  runtime.context.window.AISystem6NativeShell = nativeShell;
  delete runtime.context.window.AISystem6Shell;
  vm.runInContext(read("app/core/shell-bridge.js"), runtime.context);
  return runtime.context.window.AISystem6Shell;
};

{
  const shell = bridgeWith(null);
  test.assert(shell.platform === "web" && shell.capabilities.files === "picker"
    && shell.capabilities.apiOrigin === "http" && shell.apiOriginKind === "http",
    "a browser shell declares the web capabilities");
  test.assert(shell.openFile() === null && shell.saveFile() === null && shell.checkForUpdates() === null,
    "without a native shell the desktop-only methods are null, not absent");
}
{
  const calls = [];
  const shell = bridgeWith({
    platform: "macos-tinyjs",
    capabilities: { files: "native", notifications: "native" },
    openFile: () => { calls.push("open"); return "file.txt"; },
    saveFile: () => "saved",
    notify: (text) => { calls.push(`notify:${text}`); },
  });
  test.assert(shell.platform === "macos-tinyjs" && shell.capabilities.files === "native"
    && shell.capabilities.clipboard === "web" && shell.apiOriginKind === "http",
    "the macOS shell merges its declared capabilities over the web defaults");
  test.assert(shell.openFile() === "file.txt" && shell.saveFile() === "saved" && calls[0] === "open",
    "a desktop method delegates to the native shell");
  shell.notify("hello");
  test.assert(calls[1] === "notify:hello", "native notifications delegate");
}
{
  const calls = [];
  const shell = bridgeWith({
    platform: "ios",
    capabilities: { files: "native", apiOrigin: "in-process", auth: "native" },
    openFile: () => { calls.push("open"); return "should-not"; },
    saveFile: () => "should-not",
    checkForUpdates: () => "should-not",
    notify: () => "notified",
  });
  test.assert(shell.platform === "ios" && shell.apiOriginKind === "in-process",
    "the iOS shell declares the in-process api origin");
  test.assert(shell.openFile() === null && shell.saveFile() === null && shell.checkForUpdates() === null
    && calls.length === 0,
    "desktop-only methods return null on iOS even when the native shell defines them");
}

test.finish();
