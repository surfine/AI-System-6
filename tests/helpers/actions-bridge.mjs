// Actions bridge for raw VM worlds (P4 pre-B/B4).
//
// handleAction moved behind window.AISystem6Actions (core/actions.js). A world
// that loads one feature without the eager bundle still stubs handleAction, so
// it installs this bridge: the namespace delegates to the world's own stub at
// CALL time, keeping a later `context.handleAction = ...` replacement audible.
// A missing member resolves to undefined, never a no-op, so a typeof guard
// means what it says.

/**
 * @param {Record<string, any>} context
 * @returns {{ handleAction: (...args: any[]) => any, getApplicationActionHandlers: (...args: any[]) => any }}
 */
export function installActionsBridge(context) {
  const call = (name, args) => {
    const target = typeof context[name] === "function" ? context
      : (context.window && typeof context.window[name] === "function" ? context.window : null);
    return target ? target[name](...args) : undefined;
  };
  const bridge = {
    handleAction: (...args) => call("handleAction", args),
    getApplicationActionHandlers: (...args) => call("getApplicationActionHandlers", args),
  };
  context.AISystem6Actions = bridge;
  if (context.window && typeof context.window === "object") context.window.AISystem6Actions = bridge;
  return bridge;
}
