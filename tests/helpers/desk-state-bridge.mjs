// Desk-state bridge for raw VM worlds (P4 pre-B).
//
// `saveDeskState` / `loadDeskState` moved behind `window.AISystem6DeskState`
// (defined in apps/desktop/app/core/persistence-status.js). A raw world that
// stubs the bare globals would otherwise call into nothing once core code
// asks the namespace, so every such world installs this bridge: the namespace
// delegates to the world's own stub at CALL time, which keeps a test free to
// replace `context.saveDeskState` after installing the bridge.
//
// A missing member resolves to `undefined`, never a no-op. A no-op would make
// `typeof window.AISystem6DeskState.saveDeskState === "function"` true in a
// world that never supplied a stub, and code would take a persistence branch
// that does not exist there (teachtext-autoarchive went red on exactly that).
//
// `window` is not always the context itself. Where it is a separate object,
// the namespace is installed on both; the lookup below still asks the context
// first, because that is where a raw world's bare stubs live.

/**
 * @param {Record<string, any>} context
 * @returns {{ saveDeskState: (...args: any[]) => any, loadDeskState: (...args: any[]) => any }}
 */
export function installDeskStateBridge(context) {
  const call = (name, args) => {
    const target = typeof context[name] === "function" ? context
      : (context.window && typeof context.window[name] === "function" ? context.window : null);
    return target ? target[name](...args) : undefined;
  };
  const bridge = {
    saveDeskState: (...args) => call("saveDeskState", args),
    loadDeskState: (...args) => call("loadDeskState", args),
  };
  context.AISystem6DeskState = bridge;
  if (context.window && typeof context.window === "object") context.window.AISystem6DeskState = bridge;
  return bridge;
}
