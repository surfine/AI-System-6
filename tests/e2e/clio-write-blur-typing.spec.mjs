// ClioWrite: typing after the document lost focus in code (P4 pre batch 14).
//
//   node tests/e2e/clio-write-blur-typing.spec.mjs   (npm run test:ime runs it with the others)
//
// Found by the IME work: once the document was blurred programmatically
// (document.activeElement.blur(), as a windoid or a script does), text that
// arrived next (an input method's commit, Playwright's keyboard.type for a
// CJK character) made Chromium focus the document again and draw the text
// with an input event and no beforeinput. Every ClioWrite edit reaches the
// model through beforeinput, so the DOM read 「第一句。再」 while the model
// still held 「第一句。」, and a save would have lost the character.
//
// In a real Chromium, after each programmatic blur:
//   1. keyboard.type("再") (insertText), a real key press ("a" lands on the
//      body, not the document) and a CDP input-method commit ("又"), and a
//      caret in the middle of the text: the model's blocks equal the DOM text
//      after each, and the document is dirty;
//   2. save, reload the page, open the document again: the saved text is the
//      text the writer saw.

import { bootApp, createProject, dismissGuide } from "./helpers.mjs";
import { runContract } from "./ime-contract.mjs";

const ROOT = '[data-window="clioWrite"] .cw-scroller [data-edit-history="clioWrite"]';

await runContract("clio-write-blur-typing", async ({ page, cdp, report }) => {
  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "ClioWrite blur typing");
  const created = await page.evaluate(async () => {
    await window.AISystem6LazyLoader.ensureClioWriteModule();
    await ensureOfficeNewModule();
    const result = await window.AISystem6OfficeNew.createBlank("docx");
    return { ok: result?.ok !== false, id: result?.item?.id || "" };
  });
  await page.waitForFunction((root) => document.querySelector(root)?.isContentEditable, ROOT, { timeout: 20_000 });
  report.check(created.ok && !!created.id, "a blank document opens in ClioWrite", JSON.stringify(created));

  const state = () => page.evaluate((root) => {
    const blocks = window.AISystem6ClioWrite.findContext()?.adapter?.blocks?.() || [];
    return {
      dom: document.querySelector(root)?.textContent || "",
      model: blocks.filter((block) => block && block.kind === "paragraph").map((block) => block.text).join(""),
      dirty: window.AISystem6ClioWrite.current()?.dirty === true,
      focused: document.activeElement === document.querySelector(root),
    };
  }, ROOT);
  const blur = () => page.evaluate(() => { document.activeElement?.blur?.(); return document.activeElement === document.body; });

  // The writer's own first sentence, typed into the focused document.
  await page.locator(ROOT).click();
  await page.keyboard.type("第一句。");
  await page.waitForTimeout(300);
  let now = await state();
  report.check(now.dom === "第一句。" && now.model === "第一句。", "the focused document takes typing into the model", JSON.stringify(now));

  const variants = [
    ["keyboard.type", () => page.keyboard.type("再"), "第一句。再"],
    ["a real key press on the body", () => page.keyboard.press("a"), "第一句。再"],
    ["an input method commit", async () => {
      await cdp.send("Input.imeSetComposition", { text: "又", selectionStart: 1, selectionEnd: 1 });
      await cdp.send("Input.insertText", { text: "又" });
    }, "第一句。再又"],
  ];
  for (const [label, act, expected] of variants) {
    report.check(await blur(), `${label}: the document was blurred in code`);
    await act();
    await page.waitForTimeout(300);
    now = await state();
    report.check(now.dom === expected && now.model === now.dom && now.dirty,
      `${label} after a programmatic blur: the model holds what the DOM shows`, JSON.stringify({ expected, ...now }));
  }

  // A caret in the middle: put it after 「第一」, blur, type.
  await page.evaluate((root) => {
    const el = document.querySelector(root);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const node = walker.nextNode();
    const range = document.createRange();
    range.setStart(node, 2);
    range.collapse(true);
    el.focus();
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }, ROOT);
  await page.waitForTimeout(200);
  await blur();
  await page.keyboard.type("个");
  await page.waitForTimeout(300);
  now = await state();
  report.check(now.dom === "第一个句。再又" && now.model === now.dom,
    "a caret inside the text: the blurred-in-code character lands at the caret in the model and the DOM", JSON.stringify(now));
  // And the document keeps working normally afterwards.
  await page.keyboard.type("们");
  await page.waitForTimeout(300);
  now = await state();
  report.check(now.dom === "第一个们句。再又" && now.model === now.dom && now.focused, "focused typing after the repair still lands once, at the caret", JSON.stringify(now));
  const seen = now.dom;

  // Save, reload, reopen.
  const saved = await page.evaluate(async () => {
    const ran = await window.AISystem6Runtime.dispatchCommand("clio-write-save");
    await new Promise((resolve) => setTimeout(resolve, 800));
    return { ran: !!ran, dirty: window.AISystem6ClioWrite.current()?.dirty };
  });
  report.check(saved.dirty === false, "the document saved", JSON.stringify(saved));
  await page.reload();
  await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 45_000 });
  const reopened = await page.evaluate(async (id) => {
    await window.AISystem6LazyLoader.ensureClioWriteModule();
    if (typeof ensureClioWorksLedgerModule === "function") await ensureClioWorksLedgerModule();
    if (typeof ensureNativeBinariesModule === "function") await ensureNativeBinariesModule();
    const item = (typeof chatFiles !== "undefined" ? chatFiles : []).find((file) => file && file.id === id);
    if (!item) return { ok: false, reason: "the saved document is not on the Project Hard Disk" };
    const result = await window.AISystem6ClioWorks.openNativeDocument(item);
    return { ok: result?.ok !== false, result: JSON.stringify(result) };
  }, created.id);
  report.check(reopened.ok, "the saved document opens again after a reload", JSON.stringify(reopened));
  await page.waitForFunction((root) => document.querySelector(root)?.isContentEditable, ROOT, { timeout: 20_000 }).catch(() => {});
  now = await state();
  report.check(now.model === seen && now.dom === seen, "save and reload keep the text the writer saw", JSON.stringify({ seen, ...now }));
});
