// ClioTalk IME contract (stack plan P4 pre batch 11, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-cliotalk.spec.mjs   (npm run test:ime runs it with the others)
//
// ClioTalk's typing surfaces, once the ClioTalk shell (cliotalk-shell) has
// built the window:
//   - the composer, #prompt (static markup, moved into .clio-main by the
//     shell's build());
//   - ClioWork's prompt, textarea.cw-prompt on the work page;
//   - the sidebar search field (.cl-search input), opened by Search.
// The window draws the conversation (#messages: the conversation redraw,
// addMessage, the pending/streamed reply), the welcome, the run assembly line,
// the send button and its submit mode, the attached clips, the file bar and
// tally, the message action buttons, the web-search toggle, the placeholder,
// and the shell's views: the recent list, the model menu, the empty state,
// the panel, the work page. In a real browser with a real input method, every
// repaint leaves each surface the same element, unwritten, focused, with its
// text, caret and composition intact; the commit lands in the surface.
//
// Agent mode (代理) and the cloud engine are not drawn: both need the engine
// host's capabilities from a server, and add no text field of their own.

import { bootApp, dismissGuide, openWindow } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const conversationRepaint = () => {
  const drawn = {};
  const win = document.querySelector('[data-window="assistant"]');
  const size = () => win.innerHTML.length;
  // renderCurrentClioTalkConversation (documents-chat.js) is not reachable by
  // name from the page (the boot bundle renames it); its body, as written:
  document.getElementById("messages").replaceChildren();
  conversation.forEach((item, index) => addMessage(item.role, item.content, { messageRecord: item, messageIndex: index }));
  renderClioTalkFileBar(); renderClioTalkTally();
  drawn.conversation = document.querySelectorAll("#messages > *").length;
  renderClioTalkWelcome(); drawn.welcome = size();
  addMessage("assistant", "又一条回复。"); drawn.message = document.querySelectorAll("#messages > *").length;
  const pending = createPendingMessage();
  updatePendingMessage(pending, "正在想");
  updatePendingStreamContent(pending, "流式的一段");
  resolvePendingMessage(pending, "想好了。");
  drawn.streamed = size();
  renderClioTalkRunAssembly(); drawn.assembly = size();
  syncClioTalkSendButton(); drawn.send = size();
  setComposerSubmitMode(true); setComposerSubmitMode(false); drawn.submitMode = size();
  refreshMessageTranslationButtons(); drawn.translation = size();
  refreshClioTalkWebSearchToggle(); drawn.webSearch = size();
  renderAttachedClips(); drawn.clips = size();
  syncPromptPlaceholder(); drawn.placeholder = size();
  updateMenuState(); drawn.menus = size();
  const shell = window.AISystem6ClioTalkShell;
  shell.refresh(); drawn.shell = size();
  shell.togglePanel(); shell.togglePanel(); drawn.panel = size();
  // The shell redraws its recent list and empty state from a #messages
  // observer: let those land too.
  return new Promise((resolve) => setTimeout(() => resolve(drawn), 300));
};

await runContract("ime-cliotalk", async (harness) => {
  const { page, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await openWindow(page, "assistant");
  await page.waitForFunction(() => !!window.AISystem6ClioTalkShell && !!document.querySelector('[data-window="assistant"] .clio-main #prompt'), undefined, { timeout: 20_000 });
  await page.evaluate(() => {
    conversation.push({ role: "user", content: "你好。" }, { role: "assistant", content: "在。" });
    conversation.forEach((item, index) => addMessage(item.role, item.content, { messageRecord: item, messageIndex: index }));
  });
  report.check(await page.evaluate(() => document.querySelectorAll("#messages > *").length >= 2), "the conversation view draws the messages");

  await composeThroughRepaint(harness, {
    label: "composer",
    locate: () => ({ field: document.querySelector("#prompt"), window: document.querySelector('[data-window="assistant"]') }),
    prepare: () => { document.querySelector("#prompt").value = "我想问"; },
    repaint: conversationRepaint,
    committed: ({ typed }) => {
      const value = document.querySelector("#prompt").value;
      return { ok: value === `我想问${typed}`, message: "the committed text is the composer's", detail: value };
    },
  });

  await page.evaluate(() => window.AISystem6ClioTalkShell.work.show());
  report.check(await page.evaluate(() => window.AISystem6ClioTalkShell.work.page() === "work" && !!document.querySelector(".clio-work textarea.cw-prompt")), "ClioWork's page shows its prompt");
  await composeThroughRepaint(harness, {
    label: "ClioWork prompt",
    locate: () => ({ field: document.querySelector(".clio-work textarea.cw-prompt"), window: document.querySelector('[data-window="assistant"]') }),
    repaint: () => {
      const drawn = {};
      const win = document.querySelector('[data-window="assistant"]');
      const shell = window.AISystem6ClioTalkShell;
      shell.work.show(); drawn.work = win.innerHTML.length;
      shell.refresh(); drawn.shell = win.innerHTML.length;
      renderClioTalkRunAssembly(); syncClioTalkSendButton(); updateMenuState(); drawn.chrome = win.innerHTML.length;
      return new Promise((resolve) => setTimeout(() => resolve(drawn), 300));
    },
    committed: ({ typed }) => {
      const value = document.querySelector(".clio-work textarea.cw-prompt").value;
      return { ok: value.endsWith(typed) && window.AISystem6ClioTalkShell.work.page() === "work", message: "the committed text is ClioWork's prompt, still on the work page", detail: value };
    },
  });
  await composeThroughRepaint(harness, {
    // A reply in the same conversation keeps the work page (the shell flips
    // to the chat page only when another conversation comes forward).
    label: "ClioWork prompt, a reply arrives",
    locate: () => ({ field: document.querySelector(".clio-work textarea.cw-prompt"), window: document.querySelector('[data-window="assistant"]') }),
    repaint: () => {
      addMessage("assistant", "回复到了。");
      return new Promise((resolve) => setTimeout(() => resolve({ reply: document.querySelectorAll("#messages > *").length, workPage: window.AISystem6ClioTalkShell.work.page() === "work" ? 1 : "chat" }), 300));
    },
  });

  await page.evaluate(() => {
    window.AISystem6ClioTalkShell.work.page() === "work" && document.querySelector('[data-window="assistant"] [data-page-target="chat"], .cl-new')?.click?.();
    window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("assistant"));
    window.AISystem6ClioTalkShell.search();
  });
  const searchOpen = await page.evaluate(() => {
    const field = document.querySelector('[data-window="assistant"] .cl-search input');
    return !!field && !field.closest("[hidden]");
  });
  report.check(searchOpen, "Search opens the sidebar search field");
  if (searchOpen) {
    await composeThroughRepaint(harness, {
      label: "sidebar search",
      locate: () => ({ field: document.querySelector('[data-window="assistant"] .cl-search input'), window: document.querySelector('[data-window="assistant"]') }),
      repaint: conversationRepaint,
    });
  }

  // The views lane 2 made Preact (view.tsx in cliotalk-shell and cliotalk): a
  // task's cards, its queue, the progress panel and a document's file card
  // around the composer; ClioWork's list, picks, suggestions and job around
  // its prompt; 代理's bar, strip and run card around the composer. What
  // stands in is data: the task snapshots, the project's Office files, and
  // the engine host's answers (as tests/helpers/cliotalk-agent-desk.mjs does).
  await page.evaluate(() => {
    document.querySelector('[data-window="assistant"] .cl-search input')?.blur();
    // A new message in the conversation brings the chat page forward.
    if (window.AISystem6ClioTalkShell.work.page() === "work") {
      conversation.push({ role: "assistant", content: "回到对话。" });
      addMessage("assistant", "回到对话。");
    }
    const pid = getActiveProject().id;
    chatFiles.push(
      { id: "w-xlsx", type: "office", format: "xlsx", name: "2025预算", projectId: pid, updatedAt: "2026-01-05T10:00:00.000Z", byteLength: 20480 },
      { id: "w-docx", type: "office", format: "docx", name: "返乡简报.docx", projectId: pid, updatedAt: "2026-01-04T10:00:00.000Z", byteLength: 4096 },
    );
    window.__taskSnapshots = {
      plan: { task: { id: "t9", title: "合成报告", state: "awaiting_plan", mounts: [{ kind: "object", id: "w-xlsx", name: "2025预算.xlsx", level: "read" }], web: true, queue: [{ id: "q1", text: "顺便看看" }] },
        turns: [{ id: "u1", n: 1, prompt: "合成", state: "done", result: { proposals: [{ id: "pl1", kind: "plan", title: "计划", payload: { steps: ["读", "写"] } }] } }] },
      working: { task: { id: "t9", title: "合成报告", state: "working", mounts: [{ kind: "folder", id: "f1", name: "repo", level: "propose" }], web: false, ledger: { facts: ["一"], done: [], next: [] }, usage: { tokens: 1200 } },
        turns: [{ id: "u1", n: 1, prompt: "合成", state: "done", snapshot: true, result: { proposals: [{ id: "qq", kind: "question", title: "哪个？", payload: { text: "哪个？", options: ["甲", "乙"] } }, { id: "pm", kind: "permission", title: "上网", payload: { text: "上网" } }, { id: "nd", kind: "new-document", payload: { name: "报告.md", format: "md", content: "# 报告" } }] } }],
        progress: [{ content: "读", status: "completed" }, { content: "写", status: "in_progress" }],
        asks: [{ askId: "a1", title: "send", connector: "Mail", args: "{}", status: "pending" }] },
      delivered: { task: { id: "t9", title: "合成报告", state: "delivered", mounts: [], queueDropped: { count: 1 } },
        turns: [{ id: "u2", n: 2, prompt: "交", state: "done", snapshot: true, result: { changes: { count: 1 }, proposals: [{ id: "dv", kind: "deliver", payload: { summary: "改了 3 处" } }] } }] },
    };
  });
  const taskRepaint = () => {
    const drawn = {};
    const win = document.querySelector('[data-window="assistant"]');
    const shell = window.AISystem6ClioTalkShell;
    shell.tasks.apply(window.__taskSnapshots.plan); drawn.plan = win.querySelectorAll(".cl-card, .cl-task-queue-item").length;
    shell.tasks.apply(window.__taskSnapshots.working); drawn.working = win.querySelectorAll(".cl-card, .cl-check, .cl-progress-list").length;
    shell.togglePanel(); shell.togglePanel(); drawn.panel = win.innerHTML.length;
    shell.tasks.apply(window.__taskSnapshots.delivered); drawn.delivered = win.querySelectorAll(".cl-deliver, .cl-task-queue").length;
    shell.documents.deliver({ docId: "d-ime", name: "等待中.docx" }); drawn.fileCard = win.querySelectorAll(".cl-file .cl-file-sub").length;
    shell.refresh(); drawn.recent = win.querySelectorAll(".cl-recent-list > *").length;
    return new Promise((resolve) => setTimeout(() => resolve(drawn), 300));
  };
  await composeThroughRepaint(harness, {
    label: "composer, the task's views repaint",
    locate: () => ({ field: document.querySelector("#prompt"), window: document.querySelector('[data-window="assistant"]') }),
    repaint: taskRepaint,
  });

  await page.evaluate(() => window.AISystem6ClioTalkShell.work.show());
  await composeThroughRepaint(harness, {
    label: "ClioWork prompt, the list, picks and job repaint",
    locate: () => ({ field: document.querySelector(".clio-work textarea.cw-prompt"), window: document.querySelector('[data-window="assistant"]') }),
    repaint: () => {
      const drawn = {};
      const win = document.querySelector('[data-window="assistant"]');
      const tickBox = (index) => {
        const box = win.querySelectorAll(".cw-pick")[index];
        box.checked = !box.checked;
        box.dispatchEvent(new Event("change", { bubbles: true }));
      };
      tickBox(0); tickBox(1); drawn.picks = win.querySelectorAll(".cw-chip").length;
      drawn.suggest = win.querySelectorAll(".cw-suggestion").length;
      window.AISystem6ClioTalkShell.tasks.apply(window.__taskSnapshots.plan); drawn.job = win.querySelectorAll(".cw-job-text").length;
      win.querySelector(".cw-chip").click(); drawn.unpick = win.querySelectorAll(".cw-chip").length;
      return new Promise((resolve) => setTimeout(() => resolve({ ...drawn, workPage: window.AISystem6ClioTalkShell.work.page() === "work" ? 1 : 0 }), 300));
    },
  });

  // 代理: the engine host answers as tests/helpers/cliotalk-agent-desk.mjs does.
  const agentOn = await page.evaluate(async () => {
    const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    const events = [
      { type: "status", state: "running" },
      { type: "plan", entries: [{ content: "读", status: "completed" }, { content: "改", status: "in_progress" }] },
      { type: "tool_call", id: "c1", title: "grep", rawInput: { pattern: "x" }, status: "in_progress" },
      { type: "tool_update", id: "c1", status: "failed", output: "EPERM" },
      { type: "connector_ask", askId: "k1", connector: "Mail", tool: "send", title: "send" },
      { type: "assistant_text", text: "**好**" },
      { type: "changes", count: 2 },
    ];
    const sse = () => new Response(events.map((e, i) => `id: ${i + 1}\nevent: ${e.type}\ndata: ${JSON.stringify({ seq: i + 1, ...e })}\n\n`).join(""), { status: 200 });
    window.AISystem6Capabilities = { ...window.AISystem6Capabilities, requestService: async (name, input) => {
      const path = input.path || "";
      if (path === "/api/agent/folders") return json({ folders: [{ id: "f1", name: "repo", path: "/x/repo", available: true, level: "propose" }], engines: {}, engineAvailable: {}, engine: { installed: false } });
      if (path === "/api/agent/runs") return json({ runs: [{ runId: "run-i", state: "done", pendingChanges: 2, pendingProposals: 0 }] });
      if (path.endsWith("/events")) return sse();
      return json({});
    } };
    window.AISystem6PublicAccess = { ...(window.AISystem6PublicAccess || {}), getCapabilities: async () => ({ features: { agent_harness: true } }) };
    window.AISystem6ClioTalkShell.tasks.apply({ task: null });
    if (window.AISystem6ClioTalkShell.work.page() === "work") {
      conversation.push({ role: "assistant", content: "回到对话。" });
      addMessage("assistant", "回到对话。");
    }
    await window.AISystem6LazyLoader.ensureClioTalkAgentModule();
    await window.AISystem6ClioTalkAgent.setMode(true);
    return window.AISystem6ClioTalkAgent.isActive() && !!document.querySelector('[data-window="assistant"] .clio-agent-bar');
  });
  report.check(agentOn, "代理 turns on with the engine host's answers standing in");
  if (agentOn) {
    await composeThroughRepaint(harness, {
      label: "composer, 代理's bar, strip and run card repaint",
      locate: () => ({ field: document.querySelector("#prompt"), window: document.querySelector('[data-window="assistant"]') }),
      repaint: () => {
        const win = document.querySelector('[data-window="assistant"]');
        sessionStorage.setItem("ai-system6-cliotalk-agent-run", JSON.stringify({ runId: "run-i", engine: "deepseek", folderName: "repo" }));
        return window.AISystem6ClioTalkAgent.setMode(true).then(() => new Promise((resolve) => setTimeout(() => resolve({
          bar: win.querySelectorAll(".clio-agent-bar .clio-agent-field").length,
          strip: win.querySelectorAll(".clio-agent-strip .clio-agent-shadow-count").length,
          card: win.querySelectorAll(".clio-agent-run .clio-agent-log-line, .clio-agent-run .clio-agent-connector-ask").length,
        }), 300)));
      },
    });
  }
});
