// ClioWork (M7, rulings U2/T1): the Clio shell's document-studio page. The
// sidebar's ClioWork row shows the open project's Office documents, newest
// first; a job over the ticked ones goes to the agent's task layer with
// those files lent; Open opens a document in its own app, beside the window.
//
// These checks run on the booted desk: the shipped boot bundle, the shipped
// lazy loader, the ClioTalk shell bundle and installer (opening the assistant
// window, as the page does), the agent bundle the shell loads for a job, and
// the ClioWorks native host the Open button loads. They click what the writer
// clicks and read the DOM, the task the agent sends to the engine, and which
// windows end up open.
//
// Stand-ins, all for names the real page has (tests/helpers/cliotalk-agent-desk.mjs):
// AISystem6Capabilities.requestService answers the engine's routes, and
// AISystem6PublicAccess.getCapabilities says which engine is served. Three
// browser APIs the Node page world lacks are given here: indexedDB (the
// fake in tests/helpers/fake-idb.mjs, so the desk's own storage port keeps
// the documents' bytes), a <script> element's "load" event (the boot VM
// only calls `onload`; the ClioWorks host listens with addEventListener) and
// Element.getClientRects. The desk's own tileWindows is watched by a
// recorder that calls it through.

import { readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { join } from "node:path";
import { bootClioTalkAgentDesk } from "../helpers/cliotalk-agent-desk.mjs";
import { createFakeIndexedDB } from "../helpers/fake-idb.mjs";
import { createFeatureTest, root } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("cliowork-page");

const office = (id, format, name, updatedAt, projectId = "p1") => ({ id, type: "office", format, name, projectId, updatedAt, byteLength: 4096, nativeDocumentId: `n-${id}` });
const FILES = [
  office("f-old", "docx", "旧稿", "2026-10-01T09:00:00.000Z"),
  office("f-budget", "xlsx", "2025预算", "2026-10-30T09:00:00.000Z"),
  office("f-deck", "pptx", "返乡简报.pptx", "2026-10-29T09:00:00.000Z"),
  office("f-roster", "xlsx", "访谈名单", "2026-10-28T09:00:00.000Z"),
  office("f-elsewhere", "docx", "别的项目", "2026-10-31T09:00:00.000Z", "p2"),
  { id: "f-text", type: "text", name: "笔记", projectId: "p1", updatedAt: "2026-10-31T10:00:00.000Z" },
];
// Real Office bytes for the documents a job lends or Open opens.
const FIXTURE = { xlsx: "budget-s11.xlsx", docx: "quire-s11.docx" };
const fixtureBytes = (format) => new Uint8Array(readSource(join(root, "apps/desktop/app/vendor/clioworks-v3/fixture-files", FIXTURE[format])));

// Real timers drive the fake IndexedDB's events; the boot VM's own timers are inert.
const drain = async (desk, turns = 40) => {
  for (let index = 0; index < turns; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1));
    await desk.settle();
  }
};

async function boot({ project = { id: "p1", name: "返乡专题" }, files = FILES, features = { agent_harness: true } } = {}) {
  const desk = await bootClioTalkAgentDesk({ start: false, project: null, features, overrides: { indexedDB: createFakeIndexedDB().indexedDB } });
  const { vm } = desk;
  // Element.getClientRects: the shim's elements lack it; window tiling reads it. An element with
  // no boxes answers an empty list, as a browser does for one that is not rendered.
  const giveRects = (el) => { if (el && typeof el.getClientRects !== "function") el.getClientRects = () => []; return el; };
  vm.document.querySelectorAll("*").forEach(giveRects);
  const createElement = vm.document.createElement;
  vm.document.createElement = (tag) => {
    const el = giveRects(createElement(tag));
    if (String(tag).toLowerCase() === "script") {
      let own = null;
      Object.defineProperty(el, "onload", {
        configurable: true,
        get: () => () => { own?.call(el); el.dispatchEvent(new vm.window.Event("load")); },
        set: (fn) => { own = fn; },
      });
    }
    return el;
  };
  // native-binaries is the desk's store of Office bytes. The desk loads it on the
  // roads that open Office files (application-registry.js); neither this page's
  // job nor its Open loads it first, so it is loaded here, where those roads
  // would have. (Without it, the job's lent documents cannot be read.)
  await vm.run("ensureNativeBinariesModule()");
  for (const file of files) {
    if (file.type === "office" && FIXTURE[file.format]) {
      await vm.window.AISystem6NativeBinaries.putDocumentBytes({ id: file.nativeDocumentId, projectId: file.projectId, format: file.format, bytes: fixtureBytes(file.format) });
    }
  }
  // Boot reads the (empty) disk on real timers here; the desk is seeded once it has settled.
  await drain(desk);
  vm.run(`
    projects.length = 0;
    ${project ? `projects.push(${JSON.stringify({ ...project, documentTabs: [], activeDocumentTabIds: {} })});` : ""}
    activeProjectId = ${JSON.stringify(project?.id ?? null)};
    isProjectMounted = ${project ? "true" : "false"};
    chatFiles.length = 0;
    chatFiles.push(...${JSON.stringify(files)});
  `);
  await vm.run('window.AISystem6WindowManager.openWindow("assistant")');
  await desk.settle();
  const env = {
    desk,
    vm,
    shell: vm.window.AISystem6ClioTalkShell,
    tr: (key, ...args) => vm.run("tr").call(null, key, ...args),
    $: (selector) => vm.document.querySelector(selector),
    $$: (selector) => [...vm.document.querySelectorAll(selector)],
    press: (el) => el.dispatchEvent(new vm.window.Event("click", { bubbles: true, cancelable: true })),
    tickBox: (el) => {
      el.checked = !el.checked;
      el.dispatchEvent(new vm.window.Event("change", { bubbles: true }));
    },
    type: (el, text) => {
      el.value = text;
      el.dispatchEvent(new vm.window.Event("input", { bubbles: true }));
    },
    submit: (form) => form.dispatchEvent(new vm.window.Event("submit", { bubbles: true, cancelable: true })),
    taskPosts: () => desk.calls.filter((call) => call.path === "/api/agent/tasks" && call.method === "POST"),
    drain: (turns) => drain(desk, turns),
  };
  env.workRow = () => env.$$(".clio-sidebar .cl-side-row").find((row) => row.textContent.includes("ClioWork"));
  return env;
}

// Every data-i18n key the page shows, gathered across the states below.
const shownKeys = new Set();
const gatherKeys = (env) => {
  for (const el of env.$$(".clio-work [data-i18n]")) shownKeys.add(el.dataset.i18n);
};

// The entry -----------------------------------------------------------------

{
  const env = await boot();
  const row = env.workRow();
  test.assert(!!row && !row.disabled, "the sidebar's ClioWork row is a live control, no longer 'in a later release'");
  test.assert(env.shell.work.page() === "chat", "the window opens on the conversation");
  env.press(row);
  test.assert(env.shell.work.page() === "work", "ClioWork shows the document studio");
  test.assert(row.getAttribute("aria-current") === "page", "the ClioWork row is the selection while its page is up");
  test.assert(env.$(".clio-shell").dataset.page === "work", "the shell names the page for the stylesheet");
  gatherKeys(env);

  // The list: the open project's Office documents only, last changed first.
  const ids = env.$$(".cw-doc").map((doc) => doc.dataset.fileId);
  test.assert(JSON.stringify(ids) === JSON.stringify(["f-budget", "f-deck", "f-roster", "f-old"]),
    `the list is this project's Office documents, newest first (got ${ids.join(", ")})`);
  const first = env.$(".cw-doc");
  test.assert(first.querySelector(".cw-tile").textContent === "XLSX", "each row carries its kind");
  test.assert(first.querySelector(".cw-doc-name").textContent === "2025预算.xlsx", "a name without its extension gets one");
  test.assert(first.querySelector(".cw-doc-sub").textContent.startsWith("ClioChart"), "each row names the app it opens in");
  test.assert(env.$$(".cw-doc .cw-doc-name").some((el) => el.textContent === "返乡简报.pptx"), "a name that has its extension keeps one");
  test.assert(env.$(".cw-count").textContent === env.tr("clio_work_count", 4, "返乡专题"), `the head counts the project's documents (got ${env.$(".cw-count").textContent})`);

  // Ticking lends; a fourth tick is refused, and the suggestions follow what is ticked.
  const boxes = () => env.$$(".cw-pick");
  const start = env.$(".cw-start");
  const waitsBare = start.disabled;
  env.type(env.$(".cw-prompt"), "核对公式");
  const waitsForTick = start.disabled;
  env.type(env.$(".cw-prompt"), "");
  test.assert(waitsBare && waitsForTick, "交给 Clio waits for a ticked document and a job (a job alone is not enough)");
  env.tickBox(boxes()[0]);
  env.tickBox(boxes()[2]);
  test.assert(env.$$(".cw-chip").length === 2, "each ticked document shows above the field");
  const suggestions = env.$$(".cw-suggestion").map((button) => button.dataset.i18n);
  test.assert(suggestions[0] === "clio_work_suggest_merge" && suggestions.includes("clio_work_suggest_formulas"),
    `two sheets suggest merging and checking formulas (got ${suggestions.join(", ")})`);
  gatherKeys(env);
  env.tickBox(boxes()[1]);
  test.assert(boxes()[3].disabled, "with three ticked, the fourth cannot be");
  test.assert(!!env.$(".cw-limit") && !env.$(".cw-limit").hidden && env.$(".cw-limit").textContent === env.tr("clio_work_limit", 3), "the limit says so");
  gatherKeys(env);
  env.press(env.$$(".cw-chip").find((chip) => chip.textContent.includes("返乡简报")));
  test.assert(!boxes()[1].checked && env.$$(".cw-chip").length === 2, "a chip's press takes its document back");
  test.assert(start.disabled, "a ticked document without a job is not enough");

  // A suggestion fills the field; 交给 Clio hands the job to the task layer.
  env.press(env.$$(".cw-suggestion")[0]);
  const merge = env.tr("clio_work_suggest_merge");
  test.assert(env.$(".cw-prompt").value === merge, "a suggestion fills the field");
  test.assert(!start.disabled, "a ticked document and a job enable 交给 Clio");
  env.submit(env.$(".cw-composer"));
  await env.drain();
  const [post] = env.taskPosts();
  test.assert(post && post.body.prompt === merge, "the job goes to the agent in the writer's words");
  const lent = (post?.body.mounts || []).filter((mount) => mount.kind === "object").map((mount) => mount.id);
  test.assert(JSON.stringify(lent) === JSON.stringify(["f-budget", "f-roster"]), `the ticked documents are lent to the task (got ${JSON.stringify(lent)})`);
  test.assert(env.shell.work.page() === "chat", "the conversation comes forward, where the plan arrives");
  env.shell.work.show();
  test.assert(env.$(".cw-prompt").value === "" && !env.$$(".cw-pick").some((box) => box.checked), "the page is clear for the next job");

  // The job in hand: a document it borrowed says so, and the card goes back to the conversation.
  env.shell.tasks.apply({ task: { id: "t1", title: "合成报告", state: "planning", mounts: [{ kind: "object", id: "f-budget", name: "2025预算.xlsx" }] }, turns: [] });
  env.shell.work.show();
  test.assert(!env.$(".cw-job").hidden && env.$(".cw-job-title").textContent === "合成报告", "the page shows the job in hand");
  test.assert(env.$(".cw-job-docs").textContent === env.tr("clio_work_job_docs", "2025预算.xlsx"), "and what it borrowed");
  const lentState = env.$('.cw-doc[data-file-id="f-budget"] .cw-doc-state');
  test.assert(!lentState.hidden && lentState.textContent === env.tr("clio_work_lent"), "a lent document says it is lent");
  gatherKeys(env);
  env.shell.tasks.apply({ task: { id: "t1", title: "合成报告", state: "delivered", mounts: [{ kind: "object", id: "f-budget", name: "2025预算.xlsx" }] }, turns: [], documents: [{ docId: "f-budget", name: "2025预算.xlsx", turn: 1, revisions: 4 }] });
  test.assert(env.$('.cw-doc[data-file-id="f-budget"] .cw-doc-state').textContent === env.tr("clio_work_revisions", 4), "the revisions it left wait on the document's row");
  env.press(env.$(".cw-job-back"));
  test.assert(env.shell.work.page() === "chat", "the job card goes back to the conversation");

  // Open: the document in its own app (a Word document is ClioWrite's), beside this window.
  env.shell.work.show();
  // The desk's own tiling hands the windows to the WindowShade module it loads on first use;
  // this records what that module is handed on the way in and then calls it.
  const tiled = [];
  {
    let shade = env.vm.window.AISystem6WindowShade;
    const wrap = (value) => (value && typeof value.tile === "function"
      ? { ...value, tile: (windows) => { tiled.push((windows || []).map((win) => win.dataset.window)); return value.tile(windows); } }
      : value);
    Object.defineProperty(env.vm.window, "AISystem6WindowShade", { configurable: true, get: () => shade, set: (value) => { shade = wrap(value); } });
    shade = wrap(shade);
  }
  // Windows of two apps lie side by side on a MultiFinder desk (the desk's own layout rule: on a
  // single-app desk the front app's windows are the only ones tiled).
  env.vm.run('assignRuntimeEnvironment("multifinder")');
  test.assert(!env.vm.window.AISystem6WindowManager.isOpen("clioWrite"), "ClioWrite is closed before Open");
  env.press(env.$('.cw-doc[data-file-id="f-old"] .cw-doc-open'));
  await env.drain(120);
  const writing = env.vm.window.AISystem6ClioWrite?.current?.();
  test.assert(env.vm.window.AISystem6WindowManager.isOpen("clioWrite") && writing?.mountedName === "project-file:f-old",
    `Open opens the project document in its own editor (got ${writing?.mountedName})`);
  // The boot VM has no layout (every box is 0×0), so the desk's own tiling answers that the windows
  // cannot be arranged; which windows the shell asked it to lay side by side is read on the way in.
  test.assert(JSON.stringify(tiled) === JSON.stringify([["assistant", "clioWrite"]]) && env.desk.status() === env.tr("window_arrange_unavailable"),
    `and asks the desk to lay its window beside this one (asked ${JSON.stringify(tiled)}, the desk said ${env.desk.status()})`);
}

// Where 代理 cannot open, the job stays on the page and the page says why.
{
  // Neither engine is served: no engine host on this machine, no cloud sandbox.
  const env = await boot({ features: { agent_harness: false, agent_cloud: false } });
  env.press(env.workRow());
  env.tickBox(env.$(".cw-pick"));
  env.type(env.$(".cw-prompt"), "核对公式");
  env.submit(env.$(".cw-composer"));
  await env.drain();
  test.assert(env.taskPosts().length === 0 && env.shell.work.page() === "work", "an agent that cannot open takes no job and the page stays");
  test.assert(!env.$(".cw-error").hidden && env.$(".cw-error").dataset.i18n === "agent_unavailable", "the page says why");
  test.assert(env.$(".cw-prompt").value === "核对公式" && env.$(".cw-pick").checked, "the job and the ticks are kept");
  gatherKeys(env);
}

// Empty states ---------------------------------------------------------------

{
  const env = await boot({ files: FILES.filter((file) => file.type !== "office") });
  env.press(env.workRow());
  const empty = env.$(".cw-empty");
  test.assert(!!empty && empty.querySelector(".cw-empty-title").dataset.i18n === "clio_work_empty_title", "a project without Office documents says so");
  test.assert(empty.querySelector(".btn").dataset.action === "new-office-document", "and offers New Document…");
  gatherKeys(env);
}

{
  const env = await boot({ project: null });
  env.press(env.workRow());
  const empty = env.$(".cw-empty");
  test.assert(!!empty && empty.querySelector(".btn").dataset.action === "open-project-disks", "with no project open, the page leads to the projects");
  gatherKeys(env);
}

// Strings: every key the page showed above is in both tables.
{
  const env = await boot();
  // The Chinese table is the page's lazy one; load it the way switching the language does.
  await env.vm.run(`ensureLanguageFor("zh")`);
  const en = env.vm.window.AISystem6TranslationsEn;
  const zh = env.vm.window.AISystem6TranslationsZh;
  const keys = [...shownKeys];
  const missing = keys.filter((key) => !(key in en) || !(key in zh));
  test.assert(keys.filter((key) => key.startsWith("clio_work_")).length >= 10 && missing.length === 0,
    `the strings the ClioWork page shows are in both tables (${missing.join(", ") || `${keys.length} keys`})`);
}

test.finish();
process.exit(0);
