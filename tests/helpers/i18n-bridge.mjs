// i18n bridge for raw VM worlds (P4 pre-B/B4).
//
// `t()` calls in core/features go through the hoisted `tr` shorthand, which
// asks window.AISystem6I18n (defined by config.js). A world that loads one
// module without config still stubs `t`; this bridge gives it `tr` resolving
// the world's own `t` at CALL time, so a later replacement is heard.

/**
 * @param {Record<string, any>} context
 * @returns {(key: any, ...args: any[]) => any}
 */
export function installTrBridge(context) {
  const tr = (key, ...args) => (typeof context.t === "function" ? context.t(key, ...args) : undefined);
  context.tr = tr;
  if (context.window && typeof context.window === "object") context.window.tr = tr;
  return tr;
}
