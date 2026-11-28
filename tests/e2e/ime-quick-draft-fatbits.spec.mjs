// Quick Draft IME (O71, 2026-11-28): the gaps ime-quick-draft.spec leaves open, in Chromium
// with its own input method (CDP Input.imeSetComposition / insertText).
//
//   node tests/e2e/ime-quick-draft-fatbits.spec.mjs [--phone]
//
// 1. FatBits: a composition in a sentence cell, committed with the input
//    method, then Enter: the sentence in the record carries the committed text
//    and the neighbours are untouched (no external repaint: plain typing).
// 2. FatBits with the grain repainted mid-composition (renderQuickDraftGrain:
//    the same draw a model reply, a brush pick or a zoom change makes): the
//    contract run (same element, focus, text, caret, composition open).
//    RED before 2026-11-28: the repaint replaced the cell and the composed
//    text was lost; renderQuickDraftGrain now holds for the composition
//    (holdForComposition, composition.ts) and draws once the cell blurs.
// 3. The ELI5 candidate drawn while the body is composing: by design the
//    candidate hides the body; what matters is that the writer's composed
//    text is not lost once the candidate is dismissed.
// --phone runs in a 390x844 viewport instead of 1280x900 (the phone layout;
// the desk is entered through its command, since About covers the icon there).
import { composeThroughRepaint, runContract } from "./ime-contract.mjs";
import { bootApp, createProject, dismissGuide, enableMultiFinder, enterWritingStudio, openWindow, runAction } from "./helpers.mjs";

const phone = process.argv.includes("--phone");
const BODY = "开头第一句。\n\n中间第二句。\n\n最后一句。";

await runContract(phone ? "ime-quick-draft-fatbits-phone" : "ime-quick-draft-fatbits", async (harness) => {
  const { page, cdp, report } = harness;
  await bootApp(page);
  await dismissGuide(page);
  if (phone) {
    await runAction(page, "open-writing-studio");
    await page.waitForFunction(() => document.body.dataset.workspaceProfile === "writing", undefined, { timeout: 15_000 });
  } else await enterWritingStudio(page);
  await createProject(page, "O71 FatBits");
  if (!phone) await enableMultiFinder(page);
  await openWindow(page, "quickDraft");
  await page.waitForFunction(() => typeof setQuickDraftGrainZoom === "function", undefined, { timeout: 15_000 });
  await page.evaluate(() => window.AISystem6WindowManager.openWindow("lightroom"));
  await page.waitForTimeout(400);
  const seed = (body) => page.evaluate((text) => {
    const record = normalizeQuickDraftRecord({ stage: "draft", workspace: { ...blankQuickDraftWorkspace(), title: "O71", body: text } });
    getActiveProject().quickDraft = record;
    window.AISystem6DraftDesk.renderQuickDraft(record);
    setQuickDraftDisplayMode("grain");
    setQuickDraftGrainZoom("fatbits", { toggle: false });
    return true;
  }, body);
  await seed(BODY);
  await page.waitForFunction(() => document.querySelectorAll("[data-fatbit-cell]").length === 3, undefined, { timeout: 10_000 });
  const recordBody = () => page.evaluate(() => window.AISystem6DraftDesk.activeProjectQuickDraft().record.workspace.body);

  // ---- 1. plain typing in a cell ---------------------------------------
  {
    const before = await page.evaluate(() => {
      const cell = document.querySelectorAll("[data-fatbit-cell]")[1];
      const visible = cell.getBoundingClientRect().width > 0;
      cell.focus();
      const range = document.createRange();
      range.selectNodeContents(cell);
      range.collapse(false);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      return { visible, focused: document.activeElement === cell, text: cell.textContent };
    });
    report.check(before.visible && before.focused, "FatBits: the middle sentence cell is on screen and takes focus", JSON.stringify(before));
    await cdp.send("Input.imeSetComposition", { text: "ㄏ", selectionStart: 1, selectionEnd: 1 });
    await cdp.send("Input.imeSetComposition", { text: "好", selectionStart: 1, selectionEnd: 1 });
    const mid = await page.evaluate(() => ({ text: document.querySelectorAll("[data-fatbit-cell]")[1]?.textContent, same: document.activeElement?.dataset?.fatbitCell === "1" }));
    report.check(mid.same && mid.text === `${before.text}好`, "FatBits: the composing text is in the focused cell", JSON.stringify(mid));
    await cdp.send("Input.insertText", { text: "好" });
    await page.keyboard.press("Enter");
    await page.waitForTimeout(600);
    const body = await recordBody();
    report.check(body.includes("中间第二句。好") && body.includes("开头第一句。") && body.includes("最后一句。"), "FatBits: Enter commits the composed text into that sentence only", JSON.stringify(body));
  }

  // ---- 2. grain repaint while composing in a cell -----------------------
  await seed(BODY);
  await page.waitForFunction(() => document.querySelectorAll("[data-fatbit-cell]").length === 3, undefined, { timeout: 10_000 });
  // On a phone one window fills the screen: bring the paper (文字亮室) back to the front.
  await page.evaluate(() => window.AISystem6WindowManager.openWindow("lightroom"));
  await page.waitForTimeout(300);
  await composeThroughRepaint(harness, {
    label: "FatBits cell",
    locate: () => {
      const field = document.querySelectorAll("[data-fatbit-cell]")[0];
      return field ? { field, window: document.querySelector('[data-window="lightroom"]') || field.closest(".window") } : null;
    },
    repaint: () => {
      const drawn = {};
      const size = () => document.querySelectorAll("[data-fatbit-cell]").length;
      renderQuickDraftGrain(); drawn.grain = size();
      return drawn;
    },
    committed: ({ typed }) => {
      const cell = document.querySelectorAll("[data-fatbit-cell]")[0];
      return { ok: !!cell && cell.textContent.includes(typed), detail: cell?.textContent || "(no cell)", message: "the committed text is in the first cell" };
    },
  });

  // ---- 3. ELI5 candidate drawn while the body is composing --------------
  {
    await seed(BODY);
    await page.evaluate(() => { setQuickDraftGrainZoom("grain", { toggle: false }); return setQuickDraftTrack("split"); });
    await page.waitForTimeout(300);
    await page.evaluate(() => window.AISystem6WindowManager.openWindow("quickDraft"));
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("quickDraft"));
      const body = document.getElementById("quick-draft-draft");
      body.focus();
      body.setSelectionRange(body.value.length, body.value.length);
    });
    const writable = await page.evaluate(() => !document.getElementById("quick-draft-draft").readOnly);
    report.check(writable, "ELI5: the body can be typed in");
    await cdp.send("Input.imeSetComposition", { text: "ㄎ", selectionStart: 1, selectionEnd: 1 });
    await cdp.send("Input.imeSetComposition", { text: "看", selectionStart: 1, selectionEnd: 1 });
    const mid = await page.evaluate(() => document.getElementById("quick-draft-draft").value);
    report.check(mid.endsWith("看"), "ELI5: the composition is open on the body", JSON.stringify(mid.slice(-12)));
    const shown = await page.evaluate(() => { showQuickDraftEli5Candidate("候选稿。"); return document.getElementById("quick-draft-draft").classList.contains("is-hidden"); });
    report.check(shown, "ELI5: the candidate replaces the body on screen (by design)");
    await cdp.send("Input.insertText", { text: "看" });
    await page.waitForTimeout(200);
    await page.evaluate(() => hideQuickDraftEli5Candidate());
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => {
      const body = document.getElementById("quick-draft-draft");
      return { tail: body.value.slice(-12), hidden: body.classList.contains("is-hidden"), record: window.AISystem6DraftDesk.activeProjectQuickDraft().record.workspace.body.slice(-12) };
    });
    report.check(!after.hidden && after.tail.endsWith("看"), "ELI5: after the candidate is dismissed the body is back with the committed text", JSON.stringify(after));
    report.check(after.record.endsWith("看"), "ELI5: and the committed text reached the record", JSON.stringify(after));
  }
}, { viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 900 } });
