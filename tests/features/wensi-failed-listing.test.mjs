// 文思泉涌 on a real site whose listing for one content type failed.
//
// A type whose listing did not answer is kept as { failed, code } in the
// studio's per-type map, so the library can say what went wrong. The URL
// preview and the library-row refresh read the same map and called .some /
// .find on it: on a real site whose listing for the draft's type failed,
// openDraftFromText (the publish intent's door) threw
// "(r || []).some is not a function" before the text was ever shown, and the
// first save of any draft of that type threw again. The demo client never
// fails a listing, so only a remote site shows it.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { FakeElement, FakeText, buildShell } from "../helpers/wensi-fake-dom.mjs";

const test = createFeatureTest("wensi-failed-listing");

const shell = buildShell();
const document = {
  documentElement: { lang: "zh" },
  createElement: (tagName) => new FakeElement(tagName),
  createElementNS: (namespace, tagName) => new FakeElement(tagName, namespace),
  createTextNode: (data) => new FakeText(data),
  querySelector: (selector) => (shell.win.matches(selector) ? shell.win : shell.win.querySelector(selector)),
};

let remoteSite = null;
const requests = [];
function reply(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}
const context = vm.createContext({ document, console, setTimeout, clearTimeout });
context.window = context;
// The desk's server: one real site; the daily listing answers 500 with a code,
// a save files the article where the site's rule says.
context.AISystem6ApiOrigin = {
  fetch: async (url, options = {}) => {
    requests.push(`${options.method || "GET"} ${url}`);
    if (url.endsWith("/sites")) return reply(200, { sites: [remoteSite] });
    if (url.includes("/articles?type=daily")) return reply(500, { error: "git status failed", code: "git_failed" });
    if (url.includes("/articles?type=")) return reply(200, { articles: [] });
    if (url.endsWith("/article") && options.method === "PUT") {
      const payload = JSON.parse(options.body);
      return reply(200, { ok: true, path: `/real/posts/${payload.frontMatter.date}-handed.md` });
    }
    if (url.includes("/taxonomy")) return reply(200, { tags: [], categories: [] });
    return reply(404, { error: "not here" });
  },
};
for (const file of ["app/islands/desk-runtime.js", "app/islands/desk-wensi-quanyong.js", "app/features/wensi-quanyong.js"]) {
  vm.runInContext(read(`apps/desktop/${file}`), context, { filename: file, timeout: 5000 });
}
installTrBridge(context);
const api = context.window.AISystem6WensiQuanyong;
remoteSite = { ...api.demoSite(), id: "real", label: "Real site" };

api.attach();
let opened;
let thrown = null;
try {
  opened = await api.openDraftFromText({ title: "写作流程交来的稿子", body: "这是正文，由 publish 意图带进来。" });
} catch (error) {
  thrown = error;
}
test.assert(api.state().demoMode === false && requests.some((line) => line.includes("/articles?type=daily")),
  "the studio is on the remote site and asked for the daily listing");
test.assert(thrown === null, `the handover does not throw when the draft's type listing failed (${thrown?.message || "no error"})`);
test.assert(opened === true && api.state().draft?.type === "daily" && api.state().draft.isNew === true,
  "the handover opens a new daily draft");
test.assert(shell.win.querySelector(".wensi-editor-host [data-wensi-body]")?.value.includes("publish 意图带进来"),
  "the handed-over text sits in the writing surface");
const date = api.state().draft.frontMatter.date;
test.assert(
  String(shell.win.querySelector("[data-wensi-url-preview]")?.textContent || "") === `/${date.slice(0, 4)}/${date.slice(5, 7)}/${date.slice(8, 10)}/`,
  "with no listing to count same-day posts, the URL preview uses the single-post address",
);

let saveError = null;
try {
  await api.flushSave();
} catch (error) {
  saveError = error;
}
test.assert(saveError === null, `the first save does not throw on the failed listing (${saveError?.message || "no error"})`);
test.assert(api.state().saveState === "saved" && api.state().draft.path === `/real/posts/${date}-handed.md`,
  `the handover saves to the path the server returned (${api.state().saveState}, ${api.state().draft.path})`);

test.finish();
