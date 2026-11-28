// Grain/FatBits behaviour in a real browser (ticket 6, quick-draft-composition).
//
// The Feature contracts cannot observe this: the boot VM deliberately has no
// persistence (a cell commit never lands) and the draft-desk VM has no grain
// DOM. This spec drives the shipped composition in Chromium, where the cells,
// the version brush, the citation readout and the commits are real.
//
//   node tests/e2e/grain-cells.spec.mjs
//
// The cell's rule: an edit is spliced back by the offset it was rendered at,
// never by searching for its text; a cell detached by a re-render cannot
// commit; the brush paints a sentence from the chosen older version and is
// undoable; a quoted sentence is not the writer's to repaint; the readout
// reports quoted sentences beside the writer's locks, not inside them.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, createProject, dismissGuide, enterWritingStudio, openWindow } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  grain-cells: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  grain-cells: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const BODY = "开头第一句。\n\n他说过 [S1] 这句话，原话在这里。\n\n最后一句。\n\n最后一句。";
const VERSION_BODY = "开头第一句话。\n\n他说过 [S1] 这句话，原话在旧稿里。\n\n最后一句。\n\n最后一句。";

const seed = (page) => page.evaluate(({ body, versionBody }) => {
  const record = normalizeQuickDraftRecord({
    stage: "draft",
    workspace: {
      ...blankQuickDraftWorkspace(),
      title: "Grain E2E",
      body,
      materials: [{ id: "S1", title: "来源" }],
      pendingDarkroom: {
        settings: { protected: [{ start: 1, end: 1 }] },
        versions: [{ id: "v1", body: versionBody, reason: "save", createdAt: "2026-11-20T00:00:00.000Z" }],
      },
    },
  });
  getActiveProject().quickDraft = record;
  window.AISystem6DraftDesk.renderQuickDraft(record);
  setQuickDraftDisplayMode("grain");
  document.getElementById("quick-draft-duration").value = "20w";
  setQuickDraftGrainZoom("fatbits", { toggle: false });
  return true;
}, { body: BODY, versionBody: VERSION_BODY });

const cellTexts = (page) => page.evaluate(() => Array.from(document.querySelectorAll("[data-fatbit-cell]")).map((cell) => cell.textContent));
const recordBody = (page) => page.evaluate(() => window.AISystem6DraftDesk.activeProjectQuickDraft().record.workspace.body);
const readout = (page) => page.evaluate(() => document.querySelector(".quick-draft-grain-readout")?.textContent || "");

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "grain-cells" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));
  await bootApp(page);
  await dismissGuide(page);
  await enterWritingStudio(page);
  await createProject(page, "Grain E2E");
  await openWindow(page, "quickDraft");
  await page.waitForFunction(() => typeof setQuickDraftGrainZoom === "function", undefined, { timeout: 15_000 });
  await page.evaluate(() => window.AISystem6WindowManager.openWindow("lightroom"));
  await page.waitForTimeout(400);
  await seed(page);
  await page.waitForFunction(() => document.querySelectorAll("[data-fatbit-cell]").length === 4, undefined, { timeout: 10_000 });

  // --- the readout: quoted beside the writer's locks -------------------------
  {
    const text = await readout(page);
    const spans = await page.evaluate(() => Array.from(document.querySelectorAll(".quick-draft-grain-readout > span")).map((span) => span.textContent));
    const protectedSpan = spans.find((span) => /protected/i.test(span));
    const quotedSpan = spans.find((span) => /quoted/i.test(span));
    check(Boolean(protectedSpan) && Boolean(quotedSpan) && protectedSpan !== quotedSpan && /1/.test(protectedSpan) && /3/.test(quotedSpan) && /S1/.test(quotedSpan),
      "the citation count is reported beside the writer's, not folded into it", text);
  }

  // --- the brush source is the version chain, a closed select set -----------
  {
    const source = await page.evaluate(() => {
      const select = document.querySelector("[data-quick-draft-brush-source]");
      return {
        values: select ? Array.from(select.options).map((option) => option.value) : null,
        harness: Boolean(select?.closest(".select-wrap")),
        beforeBrushes: document.querySelectorAll("[data-fatbit-brush]").length,
      };
    });
    check(JSON.stringify(source.values) === JSON.stringify(["", "v1"]) && source.harness,
      "the source is a closed set on the System 6 select harness", JSON.stringify(source));
    check(source.beforeBrushes === 0, "brush down offers no brush");
    await page.selectOption("[data-quick-draft-brush-source]", "v1");
    await page.waitForFunction(() => document.querySelectorAll("[data-fatbit-brush]").length > 0, undefined, { timeout: 10_000 }).catch(() => {});
    const brushes = await page.evaluate(() => Array.from(document.querySelectorAll("[data-fatbit-brush]")).map((button) => button.title));
    check(brushes.length === 1 && brushes[0] === "开头第一句话。",
      "a cell with no ancestor, or an unchanged one, offers no brush", JSON.stringify(brushes));
    const citedBrush = await page.evaluate(() => {
      const cells = Array.from(document.querySelectorAll("[data-fatbit-cell]"));
      const cited = cells.find((cell) => cell.textContent.includes("[S1]"));
      return cited ? cited.closest("li")?.querySelectorAll("[data-fatbit-brush]").length : null;
    });
    check(citedBrush === 0, "a quoted sentence is not repainted from an older draft either", String(citedBrush));
  }

  // --- the brush paints the chosen version's sentence, then undo restores ---
  {
    await page.evaluate(() => { window.__modelCalls = 0; const real = window.fetchModelPayload; window.__realFetch = real; window.fetchModelPayload = async (...args) => { window.__modelCalls += 1; return real ? real(...args) : { ok: false, json: async () => ({}) }; }; });
    await page.locator("[data-fatbit-brush]").first().click();
    await page.waitForFunction((original) => window.AISystem6DraftDesk.activeProjectQuickDraft().record.workspace.body.startsWith("开头第一句话。") && window.AISystem6DraftDesk.activeProjectQuickDraft().record.workspace.body !== original, BODY, { timeout: 10_000 }).catch(() => {});
    const painted = await recordBody(page);
    const modelCalls = await page.evaluate(() => window.__modelCalls);
    check(painted.startsWith("开头第一句话。"), "the brush takes its text from the chosen version, never from a model", painted.slice(0, 40));
    check(modelCalls === 0, "painting a sentence back asks no model", String(modelCalls));
    const revert = page.locator("[data-fatbit-revert]").first();
    check(await revert.count() === 1, "painting a sentence back is itself undoable");
    await revert.click();
    await page.waitForFunction((original) => window.AISystem6DraftDesk.activeProjectQuickDraft().record.workspace.body === original, BODY, { timeout: 10_000 }).catch(() => {});
    check(await recordBody(page) === BODY, "undo puts the painted sentence back", (await recordBody(page)).slice(0, 40));
  }

  // --- an edit is spliced by its offset, never by searching for its text ----
  {
    const cells = page.locator("[data-fatbit-cell]");
    await cells.nth(3).click();
    await page.keyboard.press("Meta+A");
    await page.keyboard.type("最后一句改了。");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.AISystem6DraftDesk.activeProjectQuickDraft().record.workspace.body.endsWith("最后一句改了。"), undefined, { timeout: 10_000 }).catch(() => {});
    const body = await recordBody(page);
    check(body === "开头第一句。\n\n他说过 [S1] 这句话，原话在这里。\n\n最后一句。\n\n最后一句改了。",
      "an edited cell is spliced back by offset and refuses when the body moved under it", JSON.stringify(body));
    check((await cellTexts(page))[2] === "最后一句。",
      "a cell is never spliced by searching for its text", JSON.stringify(await cellTexts(page)));
  }

  // --- a moved body is refused, not spliced at a stale offset ---------------
  {
    await page.evaluate(() => { document.getElementById("quick-draft-draft").value = "被换掉的正文。"; });
    const cells = page.locator("[data-fatbit-cell]");
    await cells.nth(0).click();
    await page.keyboard.press("Meta+A");
    await page.keyboard.type("第一句改了。");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    const body = await recordBody(page);
    check(body === "开头第一句。\n\n他说过 [S1] 这句话，原话在这里。\n\n最后一句。\n\n最后一句改了。",
      "an edit against a moved body is refused and the record keeps its text", JSON.stringify(body));
  }

  // The step above left the textarea on a replaced body, against which every
  // edit is refused; put it back on the record's body, so the checks below
  // pass only by what the cells do, not by that refusal.
  const resetTextarea = () => page.evaluate(() => {
    document.getElementById("quick-draft-draft").value = window.AISystem6DraftDesk.activeProjectQuickDraft().record.workspace.body;
    setQuickDraftGrainZoom("fatbits", { toggle: false });
  });

  // --- a re-render under a cell being edited commits it to its own sentence --
  {
    await resetTextarea();
    const before = await recordBody(page);
    const cells = page.locator("[data-fatbit-cell]");
    await cells.nth(0).click();
    await page.keyboard.press("Meta+A");
    await page.keyboard.type("第一句又改了。");
    await page.evaluate(() => setQuickDraftGrainZoom("fatbits", { toggle: false }));
    await page.waitForTimeout(400);
    const body = await recordBody(page);
    check(body === before.replace("开头第一句。", "第一句又改了。"),
      "a cell a re-render takes away lands on its own sentence, and no other sentence moves", JSON.stringify(body));
  }

  // --- emptying a cell: the commit's own re-render writes nothing more -------
  {
    await resetTextarea();
    const before = await recordBody(page);
    const cells = page.locator("[data-fatbit-cell]");
    await cells.nth(2).click();
    await page.keyboard.press("Meta+A");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(600);
    const body = await recordBody(page);
    // The emptied sentence goes with its line. The commit re-renders, which
    // removes the focused cell and (in Chromium) fires its focusout: that
    // empty cell must not be written again over the sentence now at its index.
    // The offset check refuses it (the body moved under the cell's offsets);
    // the write flag in commitFatBitsCell is a second guard this cannot tell
    // apart (removing only the flag stays green, 2026-11-28).
    const kept = ["第一句又改了。", "他说过 [S1] 这句话，原话在这里。", "最后一句改了。"];
    check(before.includes("\n\n最后一句。\n\n") && !body.includes("最后一句。") && kept.every((sentence) => body.includes(sentence)),
      "emptying a cell removes that sentence only; every other sentence stays", JSON.stringify({ before, body }));
  }

  // --- emptying the first cell: the body must not open with the separator ----
  {
    await resetTextarea();
    const cells = page.locator("[data-fatbit-cell]");
    await cells.nth(0).click();
    await page.keyboard.press("Meta+A");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(600);
    const body = await recordBody(page);
    // The first line has no separator in front of it: the blank line that
    // goes with it is the one after, so removing the opening sentence must
    // not leave the body starting with the \n\n separator.
    check(!body.startsWith("\n") && body.startsWith("他说过"),
      "emptying the first cell does not leave a leading blank line", JSON.stringify(body));
  }

  // --- verbs keep the paper open --------------------------------------------
  {
    const before = await page.evaluate(() => Boolean(document.querySelector(".quick-draft-grain-readout")));
    const verbs = await page.evaluate(async () => {
      const out = [];
      await updateAdjustmentLayer("mingming", { enabled: true });
      out.push({ verb: "layer", open: Boolean(quickDraftPreviewIsOpen?.()) && Boolean(document.querySelector(".quick-draft-grain-readout")) });
      setQuickDraftGrainZoom("grain", { toggle: false });
      out.push({ verb: "zoom", open: Boolean(document.querySelector(".quick-draft-grain-readout")) });
      setQuickDraftGrainZoom("fatbits", { toggle: false });
      out.push({ verb: "zoom-back", open: Boolean(document.querySelector(".quick-draft-grain-readout")) });
      return out;
    });
    check(before === true && verbs.length === 3 && verbs.every((entry) => entry.open),
      "every darkroom verb reads the open paper, not a second container", JSON.stringify(verbs));
  }

  // --- a source id with markup characters reads as itself in the citation readout ---
  {
    const r = await page.evaluate(() => {
      const id = "S<b>&amp;1";
      const record = normalizeQuickDraftRecord({
        stage: "draft",
        workspace: { ...blankQuickDraftWorkspace(), title: "Escape", body: `前一句。\n\n他说过 [${id}] 这句话。`, materials: [{ id, title: "来源" }] },
      });
      getActiveProject().quickDraft = record;
      window.AISystem6DraftDesk.renderQuickDraft(record);
      setQuickDraftDisplayMode("grain");
      setQuickDraftGrainZoom("grain", { toggle: false });
      const ro = document.querySelector(".quick-draft-grain-readout");
      return { text: ro?.textContent || "", injected: ro ? ro.querySelectorAll("b b, b > b").length + [...ro.querySelectorAll("b")].filter((n) => n.textContent === "").length : -1, id };
    });
    check(r.text.includes(r.id) && r.injected === 0,
      "a source id containing < and & is shown literally in the citation summary (not parsed as markup)", JSON.stringify(r));
  }

  check(errors.length === 0, "no page error during the grain run", errors.join("; "));
  await context.close();
} finally {
  await browser.close();
  await stopProcess(server);
}
if (failures.length) {
  console.error(`grain-cells failed: ${failures.length} issue(s).`);
  process.exitCode = 1;
} else {
  console.log(`grain-cells passed: ${checks} checks.`);
}
