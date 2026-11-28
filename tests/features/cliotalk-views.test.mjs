// ClioTalk's views, run on the shipped bundles (the Preact views in
// packages/desk-islands/src/windows/cliotalk/view.tsx and cliotalk-shell/view.tsx)
// on the booted desk: 代理's strip, a run's card, the put-back window's two tabs
// and its report, the web's file list, 借出文档…, the Chooser's 共享文件夹, and the
// shell's recent list and the progress panel's questions. The other views
// (the bar's fields, the task cards, the queue, the progress lists, the
// revised document, ClioWork) have their contracts in cliotalk-agent,
// agent-desk-tools, cliotalk-tasks and cliowork-page. What stands in is the
// engine side only (tests/helpers/cliotalk-agent-desk.mjs). Each case states
// what the writer sees or does, read from the DOM, never the source.
import { bootClioTalkAgentDesk } from "../helpers/cliotalk-agent-desk.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("cliotalk-views");
const press = (el) => el.dispatchEvent({ type: "click" });
const tick = (box) => {
  box.checked = !box.checked;
  box.dispatchEvent({ type: "change", target: box });
};
const texts = (els) => [...els].map((el) => el.textContent);

const CHANGES = {
  folderName: "repo",
  changes: [
    { path: "notes.md", kind: "modified", diff: "--- a/notes.md\n+++ b/notes.md\n-old line\n+new line\n same" },
    { path: "报告.docx", kind: "modified", sizeBefore: 2048, sizeAfter: 4096 },
    { path: "gone.md", kind: "deleted" },
  ],
};
const PROPOSALS = {
  proposals: [
    { id: "s1", kind: "scrap", title: "摘一段", reason: "值得留", status: "pending", payload: { quoted: "原话", source: "notes.md" } },
    { id: "r1", kind: "review", title: "批注", status: "accepted", payload: { quote: "这句", comment: "改短" } },
    { id: "x1", kind: "restore", title: "找回", status: "pending", payload: { files: [{ name: "old.md", content: "abc" }] } },
  ],
  proposalsDropped: 1,
};

// ---- 代理: the run card and the strip ------------------------------------------------

{
  let runs = [];
  const desk = await bootClioTalkAgentDesk({
    events: [
      { seq: 1, type: "status", state: "running" },
      { seq: 2, type: "plan", entries: [{ content: "读文件", status: "completed" }, { content: "改标题", status: "in_progress" }, { content: "核对", status: "pending" }] },
      { seq: 3, type: "tool_call", id: "c1", title: "grep", rawInput: { pattern: "x" }, status: "in_progress" },
      { seq: 4, type: "tool_update", id: "c1", status: "failed", output: "rg: EPERM" },
      { seq: 5, type: "connector_ask", askId: "k1", connector: "Mail", tool: "send", title: "send_mail", args: '{"to":"a@b.c"}' },
      { seq: 6, type: "connector_ask", askId: "k2", connector: "Blog", tool: "post", title: "post" },
      { seq: 7, type: "connector_answer", askId: "k2", allow: false },
      { seq: 8, type: "assistant_text", text: "**改好了**" },
      { seq: 9, type: "changes", count: 2 },
    ],
    harness: (call) => (call.path === "/api/agent/runs" && call.method === "GET" ? { runs } : undefined),
    routes: { "/api/agent/runs/run-1/changes": CHANGES, "/api/agent/runs/run-1/proposals": PROPOSALS },
  });
  const doc = desk.vm.document;
  runs = [{ runId: "run-1", state: "done", pendingChanges: 2, pendingProposals: 2 }];
  await desk.agent().submit("改一下");
  await desk.settle();
  const card = doc.querySelector(".clio-agent-run .message-content");
  const steps = [...(card?.querySelectorAll(".clio-agent-plan-list li") || [])];
  test.assert(steps.length === 3 && steps[1].className === "is-current" && !steps[0].className && steps[0].querySelector("input").checked === true && steps[2].querySelector("input").checked === false,
    "the plan lists every step, the one under way bold (is-current), the done ones ticked");
  test.assert(card.querySelector(".clio-agent-plan-head span")?.textContent === "1 / 3", "the plan's head counts the done steps");
  const asks = [...card.querySelectorAll(".clio-agent-connector-ask")];
  test.assert(asks.length === 2 && asks[0].dataset.askId === "k1" && asks[0].querySelectorAll(".button-row button").length === 2 && asks[0].querySelector(".clio-agent-connector-args")?.textContent === '{"to":"a@b.c"}',
    "a connector's question shows what it asks with Allow / Don't allow");
  test.assert(!asks[1].querySelector(".button-row") && asks[1].querySelector(".clio-agent-note")?.textContent === desk.vm.run('tr("agent_connector_denied")'),
    "an answered question says what the writer answered, with no buttons");
  test.assert(card.querySelector(".clio-agent-text strong")?.textContent === "改好了", "the run's text is the markdown renderer's (bold is <strong>)");
  const detail = card.querySelector(".clio-agent-log-detail");
  press(card.querySelector(".clio-agent-log-error button"));
  test.assert(detail.hidden === false, "详细… reveals the refused call's error");
}

{
  let runs = [];
  const desk = await bootClioTalkAgentDesk({
    events: [
      { seq: 1, type: "status", state: "running" },
      { seq: 2, type: "changes", count: 2 },
      { seq: 3, type: "status", state: "done" },
    ],
    harness: (call) => (call.path === "/api/agent/runs" && call.method === "GET" ? { runs } : undefined),
    routes: { "/api/agent/runs/run-1/changes": CHANGES, "/api/agent/runs/run-1/proposals": PROPOSALS },
  });
  const doc = desk.vm.document;
  runs = [{ runId: "run-1", state: "done", pendingChanges: 2, pendingProposals: 2 }];
  await desk.agent().submit("改一下");
  await desk.settle();

  // The strip: the waiting changes and proposals, and the way to them.
  const strip = doc.querySelector(".clio-agent-strip");
  const counts = texts(strip.querySelectorAll(".clio-agent-shadow-count"));
  test.assert(counts.length === 2 && counts[0] === desk.vm.run('tr("agent_shadow_count", 2)') && counts[1] === desk.vm.run('tr("agent_proposals_count", 2)'),
    `the strip counts the changes and the proposals that wait (got ${counts.join(" | ")})`);
  const link = strip.querySelector(".clio-agent-putback-link");
  test.assert(link && link.disabled === false && !strip.querySelector(".clio-agent-discard-link") && !strip.querySelector(".clio-agent-stop-hint"),
    "a finished run with something waiting offers 检查并放回, and no discard or stop hint");

  // ---- the put-back window -------------------------------------------------------
  press(link);
  await desk.settle();
  const dialog = desk.putBack();
  test.assert(dialog?.open === true && dialog.querySelector("h2#agent-putback-title")?.textContent === desk.vm.run('tr("agent_putback_title", "repo")'),
    "检查并放回 opens the put-back window over the run's folder");
  const tabs = [...dialog.querySelectorAll('[role="tab"]')];
  test.assert(tabs.length === 2 && tabs[0].getAttribute("aria-selected") === "true" && tabs[0].className === "is-active" && tabs[1].getAttribute("aria-selected") === "false",
    "it opens on the files tab");
  test.assert(tabs[0].tabIndex === 0 && tabs[1].tabIndex === -1,
    "the dialog's tabs carry the roving tab stop at render time, not only after a click");
  const badges = [...dialog.querySelectorAll(".agent-putback-list .agent-putback-badge")].map((el) => el.className);
  test.assert(badges.length === 3 && badges[1].includes("is-size") && badges[2].includes("is-trash"), `each file row carries its kind's badge (got ${badges.join(" | ")})`);
  const diff = [...dialog.querySelectorAll(".agent-putback-diff span")];
  test.assert(diff.length === 5 && diff[2].className === "is-removed" && diff[3].className === "is-added" && !diff[0].className && !diff[4].className && diff[3].textContent === "+new line\n",
    "the first file's preview is its diff, removed and added lines marked (headers and context plain)");
  press(dialog.querySelectorAll(".agent-putback-name")[1]);
  const preview = dialog.querySelector(".agent-putback-preview");
  test.assert(!preview.querySelector(".agent-putback-diff") && preview.querySelectorAll("p").length === 2 && preview.querySelector("p").textContent.includes("2.0 KB"),
    "an Office file's preview is its two sizes and the open-in-app note, not a diff");
  test.assert(dialog.querySelectorAll(".agent-putback-list li")[1].className === "is-focused", "the row being previewed is the focused one");
  press(dialog.querySelectorAll(".agent-putback-name")[2]);
  test.assert(dialog.querySelector(".agent-putback-preview p")?.textContent === desk.vm.run('tr("agent_preview_deleted")'), "a deleted file's preview says it is deleted");
  const actions = texts(dialog.querySelectorAll(".finder-operation-actions button"));
  test.assert(actions.length === 4 && dialog.querySelector(".finder-operation-actions .btn.default")?.textContent === desk.vm.run('tr("agent_putback_all")'),
    "the files tab ends with 全部丢弃 / 放回所选 / 全部放回 (the default) / 关闭");

  press(tabs[1]);
  test.assert(tabs[1].tabIndex === 0 && tabs[0].tabIndex === -1, "switching tabs moves the roving tab stop with it");
  const rows = [...dialog.querySelectorAll(".agent-putback-list li")];
  test.assert(rows.length === 4 && rows[0].className === "is-focused" && rows[1].querySelector(".agent-proposal-status")?.textContent === desk.vm.run('tr("agent_proposal_accepted")') && rows[3].className === "hint",
    "the proposals tab lists each proposal, a decided one with its status, then the dropped count");
  test.assert(dialog.querySelector(".agent-putback-preview .agent-proposal-quote")?.textContent === "原话" && dialog.querySelectorAll(".agent-putback-preview .button-row button").length === 2,
    "the first pending proposal is previewed, with 接受 and 不要");
  press(dialog.querySelectorAll(".agent-putback-name")[2]);
  test.assert(texts(dialog.querySelectorAll(".agent-proposal-files li")).join() === "old.md · 3 B", "a restore's preview lists the files it brings back");
  press(dialog.querySelectorAll(".agent-putback-name")[1]);
  test.assert(!dialog.querySelector(".agent-putback-preview .button-row"), "a decided proposal is previewed without its buttons");
  dialog.close();
}

// ---- the report after a put-back with a conflict --------------------------------------

{
  const desk = await bootClioTalkAgentDesk({
    routes: {
      "/api/agent/runs/run-1/changes": { folderName: "repo", changes: [{ path: "a.md", kind: "modified", diff: "+a" }] },
      "/api/agent/runs/run-1/proposals": { proposals: [], proposalsDropped: 0 },
      "/api/agent/runs/run-1/putback": { applied: [], conflicts: [{ path: "a.md" }] },
    },
  });
  await desk.agent().openPutBack("run-1");
  press([...desk.putBack().querySelectorAll(".finder-operation-actions button")][2]);
  await desk.settle();
  const report = desk.putBack().querySelector(".agent-putback-report");
  test.assert(report && report.querySelector("p").textContent === desk.vm.run('tr("agent_putback_applied", 0)') && report.querySelector(".agent-putback-conflict button")?.textContent === desk.vm.run('tr("agent_putback_overwrite")'),
    "after 全部放回 the report counts what went back, and a conflict offers 仍然覆盖");
}

// ---- the web's file list ----------------------------------------------------------

{
  const cloudStatus = { available: true, shared: true, models: ["deepseek-v4-flash"], caps: { shared: { max_upload_files: 1, max_upload_bytes: 100000 } } };
  const desk = await bootClioTalkAgentDesk({ start: false, features: { agent_harness: false, agent_cloud: true }, cloud: (input) => (input.op === "status" ? cloudStatus : {}) });
  desk.vm.run(`chatFiles.push(
    { id: "t-1", type: "text", name: "notes", format: "md", projectId: "p1", body: "hello" },
    { id: "t-2", type: "text", name: "draft", projectId: "p1", body: "world" })`);
  await desk.loadAgent();
  await desk.agent().setMode(true);
  await desk.settle();
  const pick = desk.bar().querySelector(".clio-agent-field button");
  test.assert(pick?.textContent === desk.vm.run('tr("agent_cloud_pick_files")'), "the web bar's files button asks the writer to pick");
  press(pick);
  const dialog = desk.putBack();
  const boxes = [...dialog.querySelectorAll('input[type="checkbox"]')];
  test.assert(dialog.open && boxes.length === 2 && texts(dialog.querySelectorAll(".agent-putback-name")).join() === "notes,draft", "the file list shows the project's text files, each with a box");
  tick(boxes[0]);
  tick(boxes[1]);
  const summary = dialog.querySelector(".agent-putback-preview b").textContent;
  test.assert(summary === desk.vm.run('tr("agent_cloud_upload_summary", 2, "10 B")') && !!dialog.querySelector(".agent-putback-preview .clio-agent-error"),
    `ticking adds up what travels, and past the cap the window says so (got ${summary})`);
  test.assert(desk.bar().querySelector(".clio-agent-field button").textContent === desk.vm.run('tr("agent_cloud_files_count", 2, "10 B")') && !!desk.bar().querySelector(".clio-agent-note"),
    "the bar follows the ticks, and notes the cap too");
}

// ---- 借出文档… and the shell's own views -------------------------------------------------

{
  const desk = await bootClioTalkAgentDesk({ start: false });
  desk.vm.run(`chatFiles.push(
    ${[1, 2, 3, 4].map((n) => `{ id: "o-${n}", type: "office", format: "docx", name: "文件${n}", projectId: "p1", byteLength: ${n * 1024}, updatedAt: "2026-01-0${n}T00:00:00Z" }`).join(",")},
    { id: "c-1", type: "chat", name: "第一次谈话", projectId: "p1", updatedAt: "2026-01-05T00:00:00Z", createdAt: "2026-01-05T00:00:00Z" },
    { id: "c-2", type: "chat", name: "第二次", projectId: "p1", updatedAt: "2026-01-04T00:00:00Z", createdAt: "2026-01-04T00:00:00Z" })`);
  await desk.vm.window.AISystem6WindowManager.openWindow("assistant");
  await desk.loadShell();
  await desk.loadAgent();
  await desk.agent().setMode(true);
  await desk.settle();
  const doc = desk.vm.document;
  const shell = desk.vm.window.AISystem6ClioTalkShell;

  // The recent list.
  shell.refresh();
  const recent = [...doc.querySelectorAll(".cl-recent-list .cl-recent")];
  test.assert(recent.length === 2 && texts(recent).join() === "第一次谈话,第二次" && recent[0].dataset.chatFileId === "c-1" && recent[0].getAttribute("title") === "第一次谈话",
    "the sidebar lists the project's conversations, newest first, each named");
  const search = doc.querySelector(".cl-search input");
  search.value = "没有这个";
  search.dispatchEvent({ type: "input" });
  const empty = doc.querySelector(".cl-recent-list .cl-recent-empty");
  test.assert(!doc.querySelector(".cl-recent-list .cl-recent") && empty?.dataset.i18n === "clio_shell_no_match" && empty.textContent === desk.vm.run('tr("clio_shell_no_match")'),
    "a search that finds nothing says so, keyed for the language switch");
  search.value = "";
  search.dispatchEvent({ type: "input" });
  test.assert(doc.querySelectorAll(".cl-recent-list .cl-recent").length === 2, "clearing the search brings the list back");

  // 借出文档…
  const lend = [...desk.bar().querySelectorAll(".clio-agent-field button")].find((button) => button.textContent === desk.vm.run('tr("clio_task_lend_pick")'));
  test.assert(!!lend, "the 代理 bar offers 借出文档… where the shell is");
  press(lend);
  const dialog = desk.putBack();
  const boxes = () => [...dialog.querySelectorAll('input[type="checkbox"]')];
  const limit = dialog.querySelector(".agent-putback-preview .clio-agent-error");
  test.assert(dialog.open && boxes().length === 4 && limit?.hidden === true, "the lend window lists the project's Office files, the limit line hidden");
  tick(boxes()[0]);
  tick(boxes()[1]);
  tick(boxes()[2]);
  test.assert(boxes()[3].disabled === true && boxes()[0].disabled === false && dialog.querySelector(".agent-putback-preview .clio-agent-error").hidden === false,
    "with three lent, the fourth cannot be ticked and the limit says so");
  test.assert([...desk.bar().querySelectorAll(".clio-agent-field button")].some((button) => button.textContent === desk.vm.run('tr("clio_task_lend_count", 3)')),
    "the bar counts what is lent");
  dialog.close();

  // A connector's question in the progress panel: what it would send, whole.
  shell.tasks.apply({
    task: { id: "t1", title: "报告", state: "working", mounts: [] },
    turns: [],
    asks: [{ askId: "a1", title: "send_mail", connector: "Mail", args: '{"to":"x"}', argsTruncated: true, status: "pending" }, { askId: "a2", title: "post", connector: "Blog", status: "allowed" }],
  });
  await desk.settle();
  const boxesAsk = [...doc.querySelectorAll(".clio-panel .cl-progress-sec .cl-progress-list")].filter((box) => box.querySelector("b"));
  test.assert(boxesAsk.length === 2 && boxesAsk[0].querySelector(".cl-progress-args")?.textContent === '{"to":"x"}' && boxesAsk[0].querySelector(".hint")?.dataset.i18n === "agent_connector_args_cut" && boxesAsk[0].querySelectorAll(".button-row button").length === 2,
    "a pending question shows its arguments whole, says when they were cut, and offers Allow / Don't allow");
  test.assert(boxesAsk[1].querySelector(".cl-progress-empty")?.dataset.i18n === "agent_connector_allowed" && !boxesAsk[1].querySelector(".button-row"),
    "an answered one says what was answered");
}

// ---- Chooser 「共享文件夹」 -------------------------------------------------------------

{
  const desk = await bootClioTalkAgentDesk({
    routes: { "/api/agent/folders": { folders: [{ id: "f1", name: "repo", path: "/srv/writer/repo", available: true, level: "propose" }, { id: "f2", name: "旧稿", path: "/x", available: false, level: "read" }], engine: { installed: true } } },
  });
  await desk.vm.window.AISystem6WindowManager.openWindow("chooser");
  await desk.settle();
  desk.agent().renderChooserFolders();
  await desk.settle();
  const section = desk.vm.document.querySelector('[data-window="chooser"] .chooser-folders-section');
  if (!section) test.assert(false, "the Chooser carries the 共享文件夹 section");
  else {
    const folders = [...section.querySelectorAll(".chooser-folder")];
    test.assert(folders.length === 2 && folders[1].classList.contains("is-unavailable") && folders[0].querySelector("small")?.textContent === "/srv/writer/repo",
      "each shared folder is listed with its path; one not on this Mac is marked unavailable");
    const radios = [...folders[0].querySelectorAll('input[type="radio"]')].map((radio) => `${radio.value}:${radio.checked}:${radio.disabled}`);
    test.assert(radios.join() === "read:false:false,propose:true:false,change:false:true", `a folder's level can be lowered, never raised (got ${radios.join()})`);
    test.assert([...(section.querySelectorAll(".button-row select option") || [])].find((option) => option.selected)?.value === "propose" && section.querySelector("h3")?.id === "chooser-folders-title",
      "a new folder is shared at 可提议 by default");
  }
}

test.finish();
