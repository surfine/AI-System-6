// The shell page as it ships: what the transform may drop and what it may not.
//
// apps/desktop/index.html is the source and stays readable; the server, the
// web release, the Pages tree and the iOS payload all send
// shipShellHtml(source), and the System Floppy Budget measures that. The
// contract is that nothing a browser parses differently has changed: the same
// tags in the same order with the same attributes, the same text once white
// space is collapsed, and the white-space-significant blocks byte for byte.

import http from "node:http";
import { createRequire } from "node:module";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const require = createRequire(import.meta.url);
const test = createFeatureTest("shell-html");
const { shipShellHtml } = require("../../apps/server/server/lib/shell-html.ts");
const { handleStatic } = require("../../apps/server/server/static.ts");

const source = read("index.html");
const shipped = shipShellHtml(source);

const tags = (html) => html.replace(/<!--[\s\S]*?-->/g, "").match(/<[^>]+>/g) || [];
const collapsed = (html) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/\s+/g, " ").trim();
const verbatim = (html) => html.match(/<(pre|textarea|script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi) || [];

test.assert(shipped.length < source.length - 20000, "the shipped page drops the indentation it was written with");
test.assert(shipShellHtml(shipped) === shipped, "shipping an already shipped page changes nothing (a release tree served again)");
test.assert(JSON.stringify(tags(shipped)) === JSON.stringify(tags(source)), "every tag and attribute is the same, in the same order");
test.assert(collapsed(shipped) === collapsed(source), "the text is the same once white space is collapsed, as a browser collapses it");
test.assert(JSON.stringify(verbatim(shipped)) === JSON.stringify(verbatim(source)), "pre, textarea, script and style blocks pass through byte for byte");
test.assert(!/\n[ \t]/.test(shipped.replace(/<(pre|textarea|script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")), "no line outside those blocks starts with indentation");
test.assert(!shipped.includes("<!--") && /^<!doctype html>/i.test(shipped.trimStart()), "comments are gone and the doctype is not mistaken for one");

// Where a newline separates two words or two inline elements it must survive:
// it is the white space between them.
test.assert(shipShellHtml("<p>one\n    two</p>") === "<p>one\ntwo</p>", "a line break between words stays a line break");
test.assert(shipShellHtml("<b>a</b>\n  <i>b</i>") === "<b>a</b>\n<i>b</i>", "a line break between inline elements stays");
test.assert(shipShellHtml("<pre>\n  kept\n</pre>\n  <textarea>\n  kept\n</textarea>") === "<pre>\n  kept\n</pre>\n<textarea>\n  kept\n</textarea>", "indentation inside pre and textarea is content");
test.assert(shipShellHtml("a\u0000b\n  c") === "a\u0000b\n  c", "a page it cannot mask safely is left exactly as written");

// The server sends the shipped form, with a length that matches it.
const server = http.createServer(handleStatic);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
try {
  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}/`);
  const body = await response.text();
  test.assert(response.status === 200 && body === shipped, "GET / answers with the shipped page");
  test.assert(Number(response.headers.get("content-length")) === Buffer.byteLength(shipped), "Content-Length is the shipped length, not the file's");
  const head = await fetch(`http://127.0.0.1:${port}/index.html`, { method: "HEAD" });
  test.assert(Number(head.headers.get("content-length")) === Buffer.byteLength(shipped), "HEAD agrees");
} finally {
  await new Promise((resolve) => server.close(resolve));
}

test.finish();
