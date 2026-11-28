// ClioWrite's chrome around the document, run on the shipped bundle (the
// Preact views in packages/desk-islands/src/windows/clio-write/view.tsx): the
// pop-up labels, the page strip's two buttons, a pop-up row's reason, the
// first-save list's keys and choice, and the 字体 panel and note. The document
// itself (the Quire layout root and its composition path) is not drawn by these
// views; its contracts are clioworks-s11-m3-write-events and the IME e2e specs.
// Each case states what the writer sees or does, read from the DOM, never the source.
import { readFileSync } from "node:fs";
import { createFeatureTest, resolveProjectPath } from "../helpers/feature-test-harness.mjs";
import { createQuireEditorVm } from "../helpers/quire-editor-vm.mjs";

const test = createFeatureTest("clio-write-chrome-views");
const DOCX = new Uint8Array(readFileSync(resolveProjectPath("tests/fixtures/clioworks-s11/quire-s11.docx")));

const v = await createQuireEditorVm({ docx: DOCX, name: "搬家清单.docx" });
const w = v.window;
const doc = v.document;
const api = w.AISystem6ClioWrite;
const tick = async () => { for (let i = 0; i < 6; i += 1) { await Promise.resolve(); await new Promise((r) => setImmediate(r)); } v.flush(); };
const saves = [];
Object.defineProperty(w, "AISystem6ClioWorks", { configurable: true, writable: true, value: {
  saveNativeDocument: async (name) => { saves.push(name); return { ok: true }; },
  revertNativeDocument: async () => ({ ok: true }),
} });
const prints = [];
w.print = () => { prints.push(1); };
const live = () => v.record.liveAdapter;
// linkedom keeps no focus: track it the way a browser does, so the list's Tab keys can be read.
{
  let focused = null;
  let proto = Object.getPrototypeOf(doc.createElement("button"));
  while (proto && !Object.prototype.hasOwnProperty.call(proto, "focus")) proto = Object.getPrototypeOf(proto);
  if (proto) proto.focus = function focus() { focused = this; };
  Object.defineProperty(doc, "activeElement", { configurable: true, get: () => (focused && focused.isConnected ? focused : doc.body) });
}
const E = () => v.run("L.ed");
const D = () => v.run("L.D");
const host = () => doc.querySelector("#pages");
const scroller = () => doc.querySelector(".cw-scroller");
const label = (selector) => doc.querySelector(`${selector} .system-select-label`)?.textContent ?? null;
const viewPop = () => doc.querySelector(".cw-view-pop");
const stylePop = () => doc.querySelectorAll(".cw-ruler-pops .cw-pop")[0];
const listPop = () => doc.querySelectorAll(".cw-ruler-pops .cw-pop")[1];
const menu = () => doc.querySelector(".cw-menu");
const strip = () => doc.querySelector(".cw-pagebar");
const byText = (adapter, text) => adapter.paragraphs().find((p) => p.text.startsWith(text));
const caretAt = (adapter, text, from, to = from) => {
  const p = D().byId(adapter.document(), byText(adapter, text).id);
  E().setSel(D().pos(p, from), D().pos(p, to));
  return p;
};

// The substituted-fonts module, as the window asks it (clio-write-fonts.js): what it says, the window shows.
let fontsNote = null;
w.AISystem6ClioWriteFonts = { substitutions: () => (fontsNote ? ["x"] : null), note: () => fontsNote };

async function fresh() {
  v.modal.answers.length = 0;
  if (api.current()) { if (api.current().dirty) v.modal.answers.push("no"); await api.close(); }
  v.record.liveAdapter = await v.openAdapter();
  const out = await api.open(v.record, {});
  if (!out.ok) throw new Error("open failed: " + JSON.stringify(out));
  await tick();
  return live();
}

const run = async () => {
  // ---- the pop-ups say what they hold ----
  {
    const adapter = await fresh();
    test.assert(label(".cw-view-pop") === "clio_write_view_flow" && label(".cw-zoom-pop") === "clio_write_zoom_whole",
      `the document bar's pop-ups name the flowing view and its zoom (${label(".cw-view-pop")} · ${label(".cw-zoom-pop")})`);
    test.assert(label(".cw-ruler-pops .cw-pop:first-child") === "clio_write_style_heading_1" && listPop().querySelector(".system-select-label").textContent === "clio_write_no_list",
      `the ruler's pop-ups name the style and list of the paragraph the caret is in (the title, a 标题 1) (${stylePop().textContent} · ${listPop().textContent})`);
    caretAt(adapter, "最后一段", 0);
    v.fire(stylePop(), "click");
    menu().querySelector('[data-menu-command="format.heading.2"]').dispatchEvent(v.make("click"));
    await tick();
    test.assert(stylePop().querySelector(".system-select-label").textContent === "clio_write_style_heading_2",
      `after 标题 2 the style pop-up says so (${stylePop().textContent})`);
    test.assert(stylePop().querySelectorAll(".system-select-label").length === 1 && stylePop().children.length === 1,
      "the label is drawn inside the pop-up's one label cell, not beside it");
  }

  // ---- a pop-up row: the caret stays put, a grey row says why and does nothing ----
  {
    await fresh();
    v.fire(viewPop(), "click");
    const flowRow = menu().querySelector('[data-menu-command="view.flow"]');
    const down = v.fire(flowRow, "mousedown");
    test.assert(down.defaultPrevented === true, "pressing a pop-up row does not take the caret out of the document");
    menu().remove();
    v.fire(viewPop(), "click");
    const rows = [...menu().querySelectorAll("button")];
    test.assert(rows.length === 2 && rows.every((row) => row.getAttribute("role") === "menuitemcheckbox")
      && rows[0].getAttribute("aria-checked") === "true" && rows[1].getAttribute("aria-checked") === "false"
      && rows[0].classList.contains("is-checked") && !rows[1].classList.contains("is-checked"),
      "the view pop-up's two rows are checkboxes, the flowing one checked");
    menu().remove();
    // In the page view the style rows are grey: each says why, and choosing one does nothing.
    v.menu("clio-write-view-pages").run();
    await tick();
    const reason = api.commandState("format.heading.1").reason;
    v.fire(stylePop(), "click");
    const grey = menu().querySelector('[data-menu-command="format.heading.1"]');
    test.assert(!!reason && grey.getAttribute("aria-disabled") === "true" && grey.classList.contains("is-disabled") && grey.querySelector(".cw-menu-label small")?.textContent === reason,
      `a grey pop-up row carries the reason under its name (${grey.querySelector("small")?.textContent})`);
    grey.dispatchEvent(v.make("click"));
    await tick();
    test.assert(!!menu() && api.current().view === "pages",
      "choosing a grey row leaves the pop-up open and the document as it was");
    menu().remove();
    v.menu("clio-write-view-flow").run();
    await tick();
  }

  // ---- the page strip: its words, its two verbs, and nothing after the document is gone ----
  {
    await fresh();
    v.menu("clio-write-view-pages").run();
    await tick();
    const print = strip().querySelector(".cw-pagebar-print");
    const close = strip().querySelector(".cw-pagebar-close");
    test.assert(!strip().hidden && print.textContent === "clio_write_menu_print" && print.title === "clio_write_pagebar_print_hint"
      && close.textContent === "clio_write_pagebar_close" && close.title === "clio_write_pagebar_close_hint",
      `the page strip's buttons say 打印… and 关闭 with their hints (${print.textContent}/${print.title} · ${close.textContent}/${close.title})`);
    test.assert(strip().querySelector(".cw-page-margins").title === strip().querySelector(".cw-page-margins").textContent && /^clio_write_pages_margins:/.test(strip().querySelector(".cw-page-margins").title),
      "the margins line carries its whole text as its tooltip");
    test.assert(label(".cw-view-pop") === "clio_write_view_pages", `the view pop-up says 页面视图 (${label(".cw-view-pop")})`);
    close.dispatchEvent(v.make("click"));
    await tick();
    test.assert(api.current().view === "flow" && strip().hidden && label(".cw-view-pop") === "clio_write_view_flow",
      `关闭 on the strip goes back to the flowing view (${api.current().view})`);
    v.menu("clio-write-view-pages").run();
    await tick();
    const kept = strip().querySelector(".cw-pagebar-print");
    await api.close();
    await tick();
    prints.length = 0;
    let threw = null;
    try {
      kept.dispatchEvent(v.make("click"));
      strip().querySelector(".cw-pagebar-print").dispatchEvent(v.make("click"));
      strip().querySelector(".cw-pagebar-close").dispatchEvent(v.make("click"));
      await tick();
    } catch (error) { threw = error; }
    test.assert(!threw && prints.length === 0 && !api.current() && w.document.body.classList.contains("is-cw-printing") === false,
      `with the document closed the strip's buttons do nothing (${threw ? threw.message : "no error"}, ${prints.length} print(s))`);
  }

  // ---- the first-save list: its headings, its overflow line, Tab between the two buttons, 存储 ----
  {
    const adapter = await fresh();
    const lost = Array.from({ length: 8 }, () => ({ kind: "object", what: "object", detail: "" }));
    adapter.exportReport = async () => ({ converted: [{ kind: "formatting", what: "formatting", detail: "" }], lost });
    caretAt(adapter, "最后一段", 0);
    v.fire(host(), "beforeinput", { inputType: "insertText", data: "词" });
    saves.length = 0;
    v.fire(scroller(), "keydown", { key: "s", metaKey: true });
    await tick();
    const alert = doc.querySelector(".cw-layer .cw-alert");
    const heads = alert ? [...alert.querySelectorAll(".cw-alert-in > p")].map((p) => p.textContent) : [];
    const lists = alert ? [...alert.querySelectorAll("ul")].map((ul) => ul.children.length) : [];
    test.assert(!!alert && heads[0] === "clio_stage_native_first_save_converted:1" && heads[1] === "clio_stage_native_first_save_lost:8" && heads[2] === "clio_stage_native_first_save_note",
      `the list heads each group with its count, then the note (${JSON.stringify(heads)})`);
    test.assert(lists.join() === "1,7" && alert.querySelectorAll("ul")[1].lastElementChild.textContent === "clio_stage_native_first_save_more:2",
      `a group shows six items and one line for the rest (${lists.join()}, ${alert?.querySelectorAll("ul")[1]?.lastElementChild?.textContent})`);
    const cancel = alert.querySelector('[data-choice="cancel"]');
    const store = alert.querySelector('[data-choice="save"]');
    test.assert(doc.activeElement === cancel, "the list opens on 取消 (something is converted or lost)");
    v.fire(alert, "keydown", { key: "Tab" });
    test.assert(doc.activeElement === store, "Tab moves to 存储");
    v.fire(alert, "keydown", { key: "Tab" });
    test.assert(doc.activeElement === cancel, "Tab again comes back to 取消 (the focus stays in the list)");
    const cmd = v.fire(alert, "keydown", { key: "z", metaKey: true });
    test.assert(cmd.defaultPrevented === true && !!doc.querySelector(".cw-layer .cw-alert"), "a ⌘ key inside the list does nothing and leaves it open");
    store.dispatchEvent(v.make("click"));
    await tick();
    test.assert(saves.length === 1 && doc.querySelector(".cw-layer").hidden && !doc.querySelector(".cw-alert"),
      `存储 stores the document and takes the list down (${saves.length} save(s))`);
  }

  // ---- the substituted fonts: the note's words, the 字体 panel's rows, and none ----
  {
    fontsNote = { count: 2, summary: "fonts-summary", rows: [{ text: "宋体 → Songti SC" }, { text: "黑体 → Heiti SC" }] };
    await fresh();
    const note = doc.querySelector(".cw-font-note");
    test.assert(!note.hidden && note.textContent === "clio_write_fonts_note:2" && note.title === "fonts-summary",
      `the caption's fonts note says how many fonts stand in, with the summary as its tooltip (${note.textContent} / ${note.title})`);
    note.dispatchEvent(v.make("click"));
    await tick();
    const panel = doc.querySelector('[data-rail-panel="fonts"]');
    const rows = [...panel.querySelectorAll(".cw-fonts-list .cw-fonts-row")].map((li) => li.textContent);
    test.assert(!panel.hidden && panel.querySelector(".windoid-note").textContent === "fonts-summary" && rows.join("|") === "宋体 → Songti SC|黑体 → Heiti SC",
      `the fonts note opens the 字体 panel with the summary and one row per font (${rows.join("|")})`);
    test.assert(!panel.querySelector(".windoid-empty"), "a panel with fonts to list does not say there are none");
    fontsNote = null;
    await fresh();
    test.assert(doc.querySelector(".cw-font-note").hidden && doc.querySelector(".cw-font-note").textContent === "", "a document with nothing substituted shows no fonts note");
    api.current();
    doc.querySelector('[data-rail-tab="fonts"]')?.dispatchEvent(v.make("click"));
    await tick();
    const none = doc.querySelector('[data-rail-panel="fonts"]');
    test.assert(none.querySelector(".windoid-empty")?.textContent === "clio_write_fonts_none" && !none.querySelector(".cw-fonts-list"),
      `the 字体 panel of such a document says there is nothing substituted (${none.textContent})`);
  }
};

await run().catch((error) => { console.error(error); test.assert(false, `the contract ran to the end (${error.message})`); });
test.finish();
