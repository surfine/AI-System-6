// The desk's shell page as it ships.
//
// apps/desktop/index.html is written to be read: about 43 KB of it is the
// indentation and the comments. A browser treats a newline followed by
// indentation as one piece of white space, exactly as it treats the newline
// alone, so the shipped page drops the indentation and the comments and keeps
// every newline. Nothing is re-flowed, no tag or attribute is touched, and the
// blocks whose white space is content (pre, textarea, script, style) pass
// through untouched.
//
// One function, used by every path that puts the page in front of a browser:
// the static server, the web release, the Pages tree and the iOS payload. The
// System Floppy Budget measures its output, because that is what boots.
//
// Contract: tests/features/shell-html.test.mjs

const VERBATIM_BLOCKS = /<(pre|textarea|script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const COMMENTS = /<!--[\s\S]*?-->/g;
const PLACEHOLDER = /\u0000(\d+)\u0000/g;

/**
 * @param {string} source the page as written
 * @returns {string} the page as shipped
 */
function shipShellHtml(source: unknown): string {
  const text = String(source);
  // A NUL cannot appear in a parsed HTML document; refuse rather than guess.
  if (text.includes("\u0000")) return text;
  const kept: string[] = [];
  const masked = text.replace(VERBATIM_BLOCKS, (block) => {
    kept.push(block);
    return `\u0000${kept.length - 1}\u0000`;
  });
  return masked
    .replace(COMMENTS, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{2,}/g, "\n")
    // Every placeholder in `masked` was minted above from an index into `kept`.
    .replace(PLACEHOLDER, (_, index) => kept[Number(index)]!);
}

const NATIVE_SHELL_TAG = '<script src="/native-shell-storage.js"></script>';

/**
 * P1b: when the Mac shell has the native-storage bridge configured, its
 * advertisement must run before app.bundle.js. A separate file, because the
 * desk CSP allows only same-origin scripts.
 * @param {string} html shipped page
 * @param {boolean} enabled
 * @returns {string}
 */
function injectNativeShellScript(html: string, enabled: unknown): string {
  if (!enabled) return html;
  if (html.includes(NATIVE_SHELL_TAG)) return html;
  // the desk's entry is a module script now: <script type="module" src="app.bundle.js?v=…">
  const bundle = /<script\s+(?:type=["']module["']\s+)?src=["']app\.bundle\.js[^"']*["'][^>]*><\/script>/i;
  if (bundle.test(html)) return html.replace(bundle, `${NATIVE_SHELL_TAG}\n$&`);
  return html.replace(/<head[^>]*>/i, (head: string) => `${head}\n${NATIVE_SHELL_TAG}`);
}

export { shipShellHtml, injectNativeShellScript, NATIVE_SHELL_TAG };
