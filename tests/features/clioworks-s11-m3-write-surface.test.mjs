// ClioWorks S11 M3 contract: the ClioWrite surface over the REAL Quire adapter and the frozen
// quire-s11.docx (S11-4 / S11-19 / S11-23).
//
// The DOM-free layers of app/features/clio-write.js are driven headless: describe() and
// gateInput() read the caret's place from the real model, createSession() is the document-facing
// state. What it holds, the way a writer meets it:
//   - one editing mode (owner ruling D1): no mode, no switch; typing, splitting, joining and
//     cross-paragraph edits pass wherever the model allows them;
//   - heading 1-3 / body, bold, and lists apply through the adapter's narrow face,
//     each one named step in the Edit menu, in the writer's words;
//   - inside a table the words of a cell are editable while its structure is refused (N10);
//     typing over a picture is refused BEFORE the upstream editor sees it;
//   - ⌘S writes through the real native host; the stored package reads back with the edits;
//   - the first-save list appears only when something would be converted or lost;
//   - the desk glue routes a docx to ClioWrite (one session per file) while read stays Reader's.
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { createFeatureTest, read, resolveProjectPath } from "../helpers/feature-test-harness.mjs";
import { makeContext, loadScripts } from "../fixtures/clioworks-s11/vm-context.mjs";

const test = createFeatureTest("clioworks-s11-m3-write-surface");
const DOCX = new Uint8Array(readSource(resolveProjectPath("tests/fixtures/clioworks-s11/quire-s11.docx")));

async function setup() {
  const ctx = makeContext();
  ctx.t = (key, ...args) => (args.length ? `${key}:${args.join("|")}` : key);
  loadScripts(ctx, ["app/vendor/clioworks-v3/quire-adapter.js", "app/vendor/clioworks-v3/native-host.js", "app/features/clio-write.js"]);
  let working = DOCX.slice();
  const record = { id: "doc-1", fileName: "搬家清单.docx", mountedName: "搬家清单.docx", format: "docx", projectId: "" };
  ctx.AISystem6NativeBinaries = {
    recordFor: (name) => (name === record.mountedName ? record : null),
    workingBytes: () => working,
    setWorkingBytes: (name, bytes) => { working = new Uint8Array(bytes); },
  };
  ctx.__bytes = DOCX;
  record.liveAdapter = await vm.runInContext("ClioWorksQuireAdapter.open(globalThis.__bytes.slice().buffer, { name: '搬家清单.docx' })", ctx);
  const D = vm.runInContext("L.D", ctx);
  const api = ctx.AISystem6ClioWrite;
  const lists = [];
  const hooks = { answer: () => "save" };
  const open = (adapter = record.liveAdapter, host) => api.createSession(adapter, {
    fileName: record.fileName,
    mountedName: record.mountedName,
    host: host || { save: (name) => ctx.AISystem6ClioWorks.saveNativeDocument(name), revert: (name) => ctx.AISystem6ClioWorks.revertNativeDocument(name) },
    readAdapter: () => record.liveAdapter,
    confirmList: (report) => { lists.push(report); return hooks.answer(report); },
  });
  const reread = async () => {
    ctx.__stored = working;
    return vm.runInContext("ClioWorksQuireAdapter.open(globalThis.__stored.slice().buffer, { name: 'reread.docx' })", ctx);
  };
  return { ctx, record, D, api, open, lists, hooks, reread, stored: () => working };
}

const byText = (adapter, text) => adapter.paragraphs().find((p) => p.text.startsWith(text));

const run = async () => {
  const { ctx, record, D, api, open, lists, hooks, reread, stored } = await setup();
  const adapter = record.liveAdapter;
  const doc = adapter.document();
  test.assert(typeof api?.open === "function" && typeof api.close === "function" && typeof api.current === "function" && typeof api.editHistory === "function"
    && api.current() === null && api.editHistory() === null, "the module installs open / close / current / editHistory and nothing is mounted");

  // Where a caret is, read from the real model.
  const para = (text) => D.byId(doc, byText(adapter, text).id);
  const at = (text, from, to = from) => { const p = para(text); return api.describe(D, doc, D.pos(p, from), D.pos(p, to)); };
  const cellId = adapter.tables()[0].rows[0][0].paragraphIds[0];
  const cell = D.byId(doc, cellId);
  const inCell = api.describe(D, doc, D.pos(cell, 0), D.pos(cell, 0));
  const pictureParagraph = para("新书架");
  const beforeText = api.describe(D, doc, D.pos(pictureParagraph, 1), D.pos(pictureParagraph, 1));

  const session = open();
  // 1. One editing mode (D1): the session carries no mode and no switch.
  {
    test.assert(!("mode" in session) && typeof session.setMode === "undefined" && typeof session.toggleMode === "undefined" && !session.isDirty(),
      "a docx opens in the one editing mode — no mode, no setMode / toggleMode — not dirty");
    test.assert(!session.commands().some((command) => /^view\.mode/.test(command.id)), "no command switches a mode");
  }

  // 2. Text, paragraphs and formatting, wherever the model allows them.
  {
    const mid = at("这个周末", 2);
    const g = (kind, caret = mid) => api.gateInput(kind, caret);
    test.assert(g("text").allow && g("backward").allow && g("forward").allow, "typing and deleting inside a paragraph pass");
    test.assert(g("split").allow && g("line").allow, "Enter and Shift+Enter (new paragraph, line break) pass");
    test.assert(g("backward", at("这个周末", 0)).allow && g("forward", at("这个周末", byText(adapter, "这个周末").text.length)).allow,
      "Backspace at a paragraph's start and Delete at its end (joining paragraphs) pass");
    const across = api.describe(D, doc, D.pos(para("这个周末"), 1), D.pos(para("先装箱"), 1));
    test.assert(g("text", across).allow && g("delete", across).allow, "an edit across two paragraphs passes");
    test.assert(g("format").allow, "formatting passes");
    test.assert(g("break").code === "NOT_IN_SUBSET", "a page or column break is still outside the subset, with its own reason");
    session.setCaret(mid);
    test.assert(session.commandState("format.heading.1").enabled === true && session.commandState("format.list.bullet").enabled === true,
      "the Format menu's heading and list rows are live without any switch");
    test.assert(session.commandState("format.bold").enabled === false && /select_text/.test(session.commandState("format.bold").reason), "Bold with only a caret is grey: select the text first");
    // The editing layer's in-paragraph typing reaches the model and is counted once by the adapter.
    const p = byText(adapter, "最后一段");
    adapter.setRunText(p.id, 0, p.runs[0].text + "，改过");
    session.noteExternalEdit();
    test.assert(session.isDirty() && session.receipt.key === "clio_write_receipt_dirty" && session.editHistory.undoLabel() === "clio_write_step_typing",
      "an edit makes the document dirty and Edit › Undo names 「键入」");
  }

  // 3. Tables: the words inside a cell are editable (N10), the structure is not;
  //    pictures stay text-refusing.
  {
    test.assert(inCell.table === true, "a caret in the table's cell is known to be in a table");
    for (const kind of ["text", "delete"]) {
      test.assert(api.gateInput(kind, inCell).allow, `${kind} inside the table's words passes`);
    }
    for (const kind of ["split", "line"]) {
      test.assert(api.gateInput(kind, inCell).code === "READ_ONLY_TABLE", `${kind} inside the table (its structure) is refused`);
    }
    const cellLen = D.plen(cell);
    const cellStart = api.describe(D, doc, D.pos(cell, 0), D.pos(cell, 0));
    const cellEnd = api.describe(D, doc, D.pos(cell, cellLen), D.pos(cell, cellLen));
    test.assert(api.gateInput("backward", cellStart).code === "READ_ONLY_TABLE" && api.gateInput("forward", cellEnd).code === "READ_ONLY_TABLE",
      "Backspace at a cell paragraph's start and Delete at its end (joining across the cell) are refused");
    const twoCells = api.describe(D, doc, D.pos(cell, 0), D.pos(D.byId(doc, Number(adapter.tables()[0].rows[1][0].paragraphIds[0])), 1));
    test.assert(api.gateInput("delete", twoCells).code === "READ_ONLY_TABLE", "a delete across two cell paragraphs is refused (structure)");
    test.assert(api.gateInput("format", inCell).code === "READ_ONLY_TABLE", "formatting into a cell is refused");
    test.assert(api.gateInput("backward", beforeText).code === "READ_ONLY_IMAGE", "Backspace over the picture is refused");
    const overPicture = api.describe(D, doc, D.pos(pictureParagraph, 0), D.pos(pictureParagraph, 2));
    test.assert(api.gateInput("text", overPicture).code === "READ_ONLY_IMAGE", "typing over a selection that holds the picture is refused");
    test.assert(api.gateInput("text", beforeText).allow, "typing next to the picture, inside the paragraph's text, passes");
    const tail = para("周六下午");
    test.assert(api.gateInput("forward", api.describe(D, doc, D.pos(tail, D.plen(tail)), D.pos(tail, D.plen(tail)))).code === "READ_ONLY_TABLE",
      "Delete at the end of the paragraph before the table (joining into it) is refused");
    const rev = session.revision();
    const refused = session.gate("split", inCell);
    test.assert(!refused.allow && session.receipt.kind === "blocked" && /clio_write_reason_table/.test(session.receiptText()) && session.revision() === rev,
      "a structural refusal in the table leaves a receipt in the status bar and changes nothing");
  }

  // 4. Heading, bold, list — one named step each.
  {
    session.setCaret(at("这个周末", 0));
    test.assert(session.format("format.heading.2").status === "ok" && byText(adapter, "这个周末").headingLevel === 2 && session.editHistory.undoLabel() === "clio_write_step_heading_2",
      "Heading 2 applies, and Edit › Undo says 「标题 2」");
    test.assert(session.commandState("format.bold").enabled === false && /select_text/.test(session.commandState("format.bold").reason), "Bold with only a caret is grey: select the text first");
    session.setCaret(at("最后一段", 0, 2));
    test.assert(byText(adapter, "最后一段").runs[0].b === false && session.format("format.bold").status === "ok" && byText(adapter, "最后一段").runs[0].b === true && session.editHistory.undoLabel() === "clio_write_step_bold",
      "Bold over a selection applies and is named 「粗体」");
    session.setCaret(at("最后一段", 0));
    test.assert(session.format("format.list.bullet").status === "ok" && byText(adapter, "最后一段").list.kind === "bullet" && session.listKind() === "bullet",
      "a bulleted list");
    test.assert(session.format("format.list.bullet").status === "ok" && byText(adapter, "最后一段").list === null, "choosing the same list again takes it off");
    session.setCaret(inCell);
    test.assert(session.commandState("format.heading.1").enabled === false && /reason_table/.test(session.commandState("format.heading.1").reason), "a caret in the table greys the Format menu");
    // Undo travels the adapter's own history.
    test.assert(session.editHistory.undo() === true && byText(adapter, "最后一段").list.kind === "bullet" && session.editHistory.redoLabel() === "clio_write_step_remove_list",
      "Edit › Undo takes one step back; Redo names it");
    session.editHistory.redo();
    // S11-C8: a selection is a bookmark stamped with the document's revision. A command never
    // guesses where a selection went after the document changed under it.
    session.setCaret(at("最后一段", 0, 2));
    const mark = session.caret;
    const p = byText(adapter, "先装箱");
    adapter.setRunText(p.id, 0, p.runs[0].text + "。");
    session.noteExternalEdit();
    const rev = session.revision();
    const stale = session.format("format.heading.3");
    test.assert(stale.status === "blocked" && stale.code === "RESELECT" && byText(adapter, "最后一段").headingLevel !== 3 && session.revision() === rev
      && /clio_write_reason_reselect/.test(session.receiptText()), "S11-C8: a format command on a selection taken before the document changed does nothing and asks to select again");
    const comments = adapter.comments().length;
    test.assert(session.addComment("旧选区上的批注", mark).code === "RESELECT" && adapter.comments().length === comments, "S11-C8: a comment anchored to a stale selection is refused, not placed on a guessed range");
    session.setCaret(at("最后一段", 0, 2));
    test.assert(session.format("format.italic").status === "ok" && session.format("format.italic").status === "ok" && byText(adapter, "最后一段").runs[0].i === false,
      "S11-C8: after its own command the selection's bookmark follows the new revision (a second command on it still applies)");
  }

  // 5. ⌘S through the real native host; the package reads back.
  {
    const saved = await session.save();
    test.assert(saved.status === "ok" && saved.mode === "preserving-edit" && !session.isDirty() && session.receipt.key === "clio_write_receipt_saved",
      `⌘S writes through the native host and leaves the document clean (${saved.status} ${saved.mode || ""})`);
    test.assert(lists.length === 0, "nothing converted or lost: no first-save list");
    const back = await reread();
    test.assert(byText(back, "这个周末").headingLevel === 2 && byText(back, "最后一段").runs[0].b === true && byText(back, "最后一段").text.endsWith("，改过")
      && byText(back, "最后一段").list === null && back.tables().length === 1 && back.comments().length === 1,
      "the stored package reads back with the heading, the bold run and the typed text; the table and the comment are kept");
    test.assert((await session.save()).status === "clean", "a second ⌘S with nothing new says there is nothing to save");
  }

  // 6. The first-save list appears only when something would be converted or lost.
  {
    const lossy = Object.create(adapter);
    lossy.exportReport = async () => ({ converted: [], lost: [{ kind: "object", detail: "一个图表" }] });
    const host = { save: async () => { adapter.markSaved(adapter.getEditRevision()); return { ok: true, mode: "preserving-edit" }; } };
    const s2 = open(lossy, host);
    const p = byText(adapter, "先装箱");
    adapter.setRunText(p.id, 0, p.runs[0].text + "！");
    s2.noteExternalEdit();
    hooks.answer = () => "cancel";
    const before = lists.length;
    const cancelled = await s2.save();
    test.assert(cancelled.status === "cancelled" && lists.length === before + 1 && s2.isDirty(), "a lossy save shows the list once; Cancel (the default) writes nothing and keeps the edits");
    hooks.answer = () => "save";
    const ok = await s2.save();
    test.assert(ok.status === "ok" && lists.length === before + 2 && !s2.isDirty(), "choosing 存储 saves");
    adapter.setRunText(p.id, 0, p.runs[0].text + "？");
    s2.noteExternalEdit();
    await s2.save();
    test.assert(lists.length === before + 2, "the same losses are not asked about again in the session");
    s2.close();
  }

  // 7. Step names, every string translated, nothing says 「ClioWorks」.
  {
    test.assert(api.stepKey("Typing") === "clio_write_step_typing" && api.stepKey("Join Paragraphs") === "clio_write_step_join" && api.stepKey("Something New") === "clio_write_step_change",
      "upstream undo labels map to the writer's words, with a plain fallback");
    for (const lang of ["en", "zh"]) {
      const lctx = { window: {} };
      vm.runInNewContext(read(`app/data/translations-${lang}.js`), lctx);
      const table = Object.values(lctx.window)[0];
      test.assert(table.undo_step(table.clio_write_step_typing) === (lang === "zh" ? "撤销键入" : "Undo Typing"), `${lang}: Edit › Undo reads 「${table.undo_step(table.clio_write_step_typing)}」`);
    }
  }

  // 7b. Every string translated, on the booted desk: the writing surface mounted, the interface language switched
  //     the way the page does it (zh, then en), and what the window and its menu rows show holds no raw key.
  {
    const { bootClioWriteDesk } = await import("../helpers/clio-write-desk.mjs");
    const RAW_KEY = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+){2,}\b/g; // tooling/probe-all-windows.mjs
    const desk = await bootClioWriteDesk();
    const visible = (node) => (node.hidden ? "" : node.children && node.children.length ? [...node.children].map(visible).join("\n") : String(node.textContent || ""));
    const expected = {
      zh: { menus: "文件,编辑,插入,查看,格式,表格,审阅,窗口,特别", rows: { "clio-write-mail-merge": "邮件合并…", "clio-write-word-count": "字数统计…", "clio-write-find": "查找 / 替换… ⌘F" } },
      en: { menus: "File,Edit,Insert,View,Format,Table,Review,Window,Special", rows: { "clio-write-mail-merge": "Mail Merge…", "clio-write-word-count": "Word Count…", "clio-write-find": "Find / Replace… ⌘F" } },
    };
    for (const lang of ["zh", "en"]) {
      await desk.setLanguage(lang);
      const rowTexts = [...desk.doc.querySelectorAll("[data-app-menu] [data-action]")].map((row) => String(row.textContent).trim());
      test.assert(rowTexts.length >= 60 && rowTexts.every((text) => text !== ""), `${lang}: the menus list ClioWrite's rows, each with text (${rowTexts.length})`);
      const shown = `${rowTexts.join("\n")}\n${desk.menuText()}\n${visible(desk.win)}`;
      const raw = [...new Set(shown.match(RAW_KEY) || [])];
      test.assert(raw.length === 0, `${lang}: the window and its menu rows show no raw translation key${raw.length ? ` — ${raw.join(", ")}` : ""}`);
      test.assert(desk.menuLabels().map((entry) => entry.text).join() === expected[lang].menus, `${lang}: the menu bar reads ${expected[lang].menus} (${desk.menuLabels().map((entry) => entry.text).join()})`);
      for (const [action, text] of Object.entries(expected[lang].rows)) {
        test.assert(desk.row(action)?.textContent.trim() === text, `${lang}: ${action} reads 「${text}」 (${desk.row(action)?.textContent.trim()})`);
      }
      test.assert(!/ClioWorks/.test(shown), `${lang}: no 「ClioWorks」 on screen`);
    }
  }

  // 8. The desk glue routes a docx to ClioWrite; read stays Reader's projection.
  {
    const host = read("app/vendor/clioworks-v3/native-host.js");
    test.assert(/ensureClioWriteModule[\s\S]*window\.AISystem6ClioWrite[\s\S]*surface\.open\(record, \{ mountedName, fileName: record\.fileName \}\)/.test(host), "native host: a docx edit opens in ClioWrite with the live adapter on the record");
    test.assert(/isPptx \? window\.AISystem6ClioStageNative : window\.AISystem6ClioWrite;/.test(host), "native host: the same docx opened twice is one session (no re-parse)");
    test.assert(/if \(context\.intent === 'read'\) \{[\s\S]*createReaderFileDocumentTab/.test(host), "native host: read intent stays Reader's text projection");
    test.assert(/\["clioWorksQuire", "clioworks_quire_label", "docx", "clioWrite"\]/.test(read("app/core/application-registry.js")), "the registry's Word application names the ClioWrite window");
    const wm = read("app/core/window-manager.js");
    test.assert((wm.match(/clioWrite: window\.AISystem6ClioWrite \}\[(name|appId)\]/g) || []).length === 2, "the close box and Quit ask the open document first");
    // D11c: the switch asks through the window manager's confirmLeavingProject,
    // which also asks about a modified TeachText.
    test.assert(/AISystem6ClioWrite\]\) \{\s*if \(native\?\.current\?\.\(\) && await native\.close\(\) === "cancelled"\) return false;/.test(wm)
      && /if \(!await window\.AISystem6WindowManager\.confirmLeavingProject\(\)\) return false;/.test(read("app/core/desktop-runtime.js")), "switching project asks the open document first");
  }

  // 9. Revert re-reads the stored bytes into a new adapter (not undoable).
  {
    const p = byText(record.liveAdapter, "这个周末");
    record.liveAdapter.setRunText(p.id, 0, "改了又不要");
    session.noteExternalEdit();
    const out = await session.revert();
    test.assert(out.status === "ok" && session.adapter !== adapter && !session.isDirty() && byText(session.adapter, "这个周末").text.startsWith("这个周末"),
      "复原到上次存储 swaps in a fresh adapter from the stored bytes");
    test.assert(stored().length > 0 && !ctx.AISystem6ClioWrite.current(), "(control) the headless session never mounted a window");
  }

  // 10. quire sets .flow's inline width and lays tables, tab stops and pictures against it, so no
  // stylesheet may cap the box narrower than that width.
  {
    const css = readSource(resolveProjectPath("apps/desktop/styles/84-clio-write.css"), "utf8");
    const flowRule = /\.cw-scroller \.flow\s*\{([^}]*)\}/.exec(css);
    test.assert(flowRule && !/max-(inline-size|width)/.test(flowRule[1]), "the .flow box is not capped in CSS (quire owns its width)");
  }

  test.finish();
};

run().catch((error) => { console.error(error); process.exitCode = 1; });
