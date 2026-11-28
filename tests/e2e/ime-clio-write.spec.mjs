// ClioWrite IME contract (stack plan P4 pre batch 11, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-clio-write.spec.mjs   (npm run test:ime runs it with the others)
//
// ClioWrite's typing surface is the Quire layout root ([data-edit-history=
// "clioWrite"] in .cw-scroller, contenteditable in flow view). Around it the
// window draws its chrome (surface.render on every session change: receipt,
// view and zoom buttons, title, ruler, caption), the rail windoids (word
// count, revisions, compare) and, when it lays the document out again, the
// root itself (redraw: LY.render + restoreDom). The window guards the layout
// paths while a composition is open (session.composing / E.composing):
// format, undo/redo, the view switch, the resize redraw.
//
// In a real browser with a real input method:
//   1. the window's commands and repaints mid-composition -- word count,
//      revisions, compare, bold, undo, the flow/page view switch, a resize of
//      the window, re-opening the window -- leave the root the same element,
//      its text and caret intact and the composition open;
//   2. the redraws asked for from outside the window's own commands do the
//      same: the find context's afterEdit (the shared Find/Change windoid's
//      redraw after a replace), the review lists' context redraw (修订 /
//      对比 / 字数) and settleExternalEdit (ClioTalk's document panel). Each
//      called redraw() with no composition guard, which re-lays the root out
//      (quire layout.js: LY.root.textContent = ''); redraw now waits for the
//      composition to settle (RED until P4 pre batch 11's fix).

import { bootApp, createProject, dismissGuide } from "./helpers.mjs";
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";

const locateRoot = () => {
  const field = document.querySelector('[data-window="clioWrite"] .cw-scroller [data-edit-history="clioWrite"]');
  if (!field) return null;
  // Focus and caret stay where the writer's typing left them: Quire keeps its
  // own caret, and a programmatic focus would move it.
  return { field, focus: null, window: document.querySelector('[data-window="clioWrite"]') };
};

await runContract("ime-clio-write", async (harness) => {
  const { page, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "IME ClioWrite");
  const opened = await page.evaluate(async () => {
    await window.AISystem6LazyLoader.ensureClioWriteModule();
    await ensureOfficeNewModule();
    const result = await window.AISystem6OfficeNew.createBlank("docx");
    return { ok: result?.ok !== false, current: window.AISystem6ClioWrite.current() };
  });
  await page.waitForFunction(() => document.querySelector('[data-window="clioWrite"] .cw-scroller [data-edit-history="clioWrite"]')?.isContentEditable, undefined, { timeout: 20_000 });
  report.check(opened.ok && !!opened.current, "a blank document opens in ClioWrite", JSON.stringify(opened));
  // Some text to compose after: typed by the input method, committed.
  await page.locator('[data-window="clioWrite"] .cw-scroller [data-edit-history="clioWrite"]').click();
  await page.keyboard.type("第一句。");
  await page.waitForTimeout(300);

  await composeThroughRepaint(harness, {
    label: "document, commands and chrome",
    plainField: false,
    heldEnd: true,
    locate: locateRoot,
    repaint: async () => {
      const drawn = {};
      const win = document.querySelector('[data-window="clioWrite"]');
      const size = () => win.innerHTML.length;
      const run = (id) => window.AISystem6Runtime.dispatchCommand(id);
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await run("clio-write-word-count"); await frame(); drawn.wordCount = size();
      await run("clio-write-revisions"); await frame(); drawn.revisions = size();
      await run("clio-write-compare"); await frame(); drawn.compare = size();
      await run("clio-write-bold"); await frame(); drawn.bold = size();
      await run("clio-write-undo"); await frame(); drawn.undo = size();
      await run("clio-write-view-pages"); await frame(); drawn.pages = size();
      await run("clio-write-view-flow"); await frame(); drawn.flow = size();
      win.style.width = `${win.offsetWidth - 40}px`; await frame(); await frame(); drawn.resize = size();
      win.style.width = `${win.offsetWidth + 40}px`; await frame(); await frame();
      await window.AISystem6WindowManager.openWindow("clioWrite"); await frame(); drawn.reopen = size();
      return drawn;
    },
    committed: ({ typed }) => {
      const root = document.querySelector('[data-window="clioWrite"] .cw-scroller [data-edit-history="clioWrite"]');
      return { ok: root.textContent.includes(`第一句。${typed}`) && window.AISystem6ClioWrite.current()?.dirty === true, message: "the committed text is in the document, which is dirty", detail: root.textContent.slice(0, 60) };
    },
  });
  // Type once more, then compose again. Each composition above ends with a
  // programmatic blur. Text typed into the blurred document used to be drawn
  // by the browser but never reach the model (fixed in P4 pre batch 14,
  // clio-write-blur-typing.spec.mjs); both roads are checked here: a click
  // that puts the caret back first, and typing straight after the blur.
  const root = page.locator('[data-window="clioWrite"] .cw-scroller [data-edit-history="clioWrite"]');
  const typeAndCheck = async (text, { click }) => {
    if (click) await root.click();
    await page.keyboard.type(text);
    await page.waitForTimeout(300);
    const now = await page.evaluate(() => {
      const blocks = window.AISystem6ClioWrite.findContext()?.adapter?.blocks?.() || [];
      return {
        dom: document.querySelector('[data-window="clioWrite"] .cw-scroller [data-edit-history="clioWrite"]').textContent,
        model: blocks.filter((block) => block && block.kind === "paragraph").map((block) => block.text).join(""),
      };
    });
    report.check(now.dom.endsWith(text) && now.model === now.dom, `typing 「${text}」 ${click ? "after a click" : "straight after the blur"} reaches the model`, JSON.stringify(now));
  };
  await typeAndCheck("再", { click: true });
  await composeThroughRepaint(harness, {
    label: "document, find context redraw",
    heldEnd: true,
    plainField: false,
    locate: locateRoot,
    repaint: () => {
      const context = window.AISystem6ClioWrite.findContext();
      context?.afterEdit?.();
      return { afterEdit: context && typeof context.afterEdit === "function" ? 1 : 0 };
    },
  });

  // The review lists' context: the one ClioWrite hands the 修订 / 对比 /
  // 字数 modules (reviewContext). Taken on its way in; the next typing goes
  // back into the document without a click.
  const captured = await page.evaluate(async () => {
    for (const name of ["AISystem6ClioWriteReview", "AISystem6ClioWriteCompare", "AISystem6ClioWriteWordCount"]) {
      const api = window[name];
      if (!api || api.__imeWrapped) continue;
      const take = (fn) => (ctx, ...rest) => { if (ctx && typeof ctx.redraw === "function") window.__cwReviewContext = ctx; return fn(ctx, ...rest); };
      window[name] = Object.freeze({ ...api, __imeWrapped: true, ...(api.open ? { open: take(api.open) } : {}), ...(api.refresh ? { refresh: take(api.refresh) } : {}) });
    }
    await window.AISystem6Runtime.dispatchCommand("clio-write-revisions");
    await new Promise((resolve) => setTimeout(resolve, 300));
    return typeof window.__cwReviewContext?.redraw === "function";
  });
  report.check(captured, "the review lists' context was handed over");
  await typeAndCheck("又", { click: false });
  await composeThroughRepaint(harness, {
    label: "document, review context redraw",
    heldEnd: true,
    plainField: false,
    locate: locateRoot,
    repaint: () => {
      const context = window.__cwReviewContext;
      context?.redraw?.();
      return { reviewRedraw: context && typeof context.redraw === "function" ? 1 : 0 };
    },
  });

  await typeAndCheck("还", { click: false });
  await composeThroughRepaint(harness, {
    label: "document, an edit settled from outside",
    heldEnd: true,
    plainField: false,
    locate: locateRoot,
    repaint: () => {
      const adapter = window.AISystem6ClioWrite.findContext()?.adapter;
      return { settled: window.AISystem6ClioWrite.settleExternalEdit(adapter) === true ? 1 : 0 };
    },
    committed: ({ typed }) => {
      const root = document.querySelector('[data-window="clioWrite"] .cw-scroller [data-edit-history="clioWrite"]');
      return { ok: root.textContent.includes(`还${typed}`), message: "the committed text is in the document after the held redraw", detail: root.textContent.slice(0, 80) };
    },
  });
});
