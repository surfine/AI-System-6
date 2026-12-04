// The shell bridge (P4 pre-B): one capability table for web, the macOS TinyJS
// shell and the iOS/iPadOS WKWebView shell. The shells inject
// `window.AISystem6NativeShell`; this bridge never sniffs a user agent. A
// desktop-only method (openFile / saveFile / checkForUpdates) returns null on
// iOS even when a native method exists, because those are not iOS actions.
//
// The interface is stable; each shell implements only what it declares in
// `capabilities`. Missing native methods fall back to null, so callers can ask
// "may I?" without a platform string in their own code.

type DeskShellMethodName = "openFile" | "saveFile" | "checkForUpdates" | "notify" | "authenticate" | "copy";
type DeskShellMethod = (...args: unknown[]) => unknown;
/** What a native shell may inject beyond the storage/excludedApps fields the desk globals declare. */
type DeskNativeShellSurface = {
  platform?: string;
  capabilities?: Record<string, string>;
} & { [name in DeskShellMethodName]?: unknown };
interface DeskShellBridge {
  readonly platform: string;
  readonly capabilities: Readonly<Record<string, string>>;
  readonly openFile: DeskShellMethod;
  readonly saveFile: DeskShellMethod;
  readonly checkForUpdates: DeskShellMethod;
  readonly notify: DeskShellMethod;
  readonly authenticate: DeskShellMethod;
  readonly copy: DeskShellMethod | null;
  readonly apiOriginKind: string | undefined;
}
interface Window {
  /** core/shell-bridge.js */
  AISystem6Shell?: DeskShellBridge;
}

window.AISystem6Shell = (() => {
  "use strict";

  const native: DeskNativeShellSurface | null = window.AISystem6NativeShell && typeof window.AISystem6NativeShell === "object"
    ? window.AISystem6NativeShell
    : null;
  const platform = native && typeof native.platform === "string" ? native.platform : "web";
  const webCapabilities = {
    files: "picker",
    clipboard: "web",
    ime: "browser",
    notifications: "web",
    auth: "web",
    network: "browser",
    model: "local-http",
    apiOrigin: "http",
  };
  const capabilities: Readonly<Record<string, string>> = Object.freeze({
    ...webCapabilities,
    ...(native && native.capabilities && typeof native.capabilities === "object" ? native.capabilities : {}),
  });
  const desktopOnly = platform !== "ios";
  const method = (name: DeskShellMethodName): DeskShellMethod => {
    const fn = native && typeof native[name] === "function" ? native[name] : null;
    return (...args: unknown[]) => (fn ? fn(...args) : null);
  };
  const desktopMethod = (name: DeskShellMethodName): DeskShellMethod => (desktopOnly ? method(name) : () => null);

  return Object.freeze({
    platform,
    capabilities,
    openFile: desktopMethod("openFile"),
    saveFile: desktopMethod("saveFile"),
    checkForUpdates: desktopMethod("checkForUpdates"),
    notify: method("notify"),
    authenticate: capabilities.auth === "native" ? method("authenticate") : () => null,
    copy: capabilities.clipboard === "native" ? method("copy") : null,
    apiOriginKind: capabilities.apiOrigin,
  });
})();
