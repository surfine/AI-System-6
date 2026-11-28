// Quick Draft's well is the writer's thesis, in a real browser.
//
//   node tests/e2e/quick-draft-well-thesis.spec.mjs   (build:app first)
//
// The well (#quick-draft-say) is stored as setup.thesis (owner ruling
// 2026-11-27). renderQuickDraft used to draw it from workspace.body, so a
// repaint in the intake phase emptied the well and the next keystroke in any
// form field saved thesis = "" (the writer's words were gone), and a repaint
// with a body put the whole body into the hidden well, so the next save copied
// the body into thesis. With real keyboard typing:
//   - the words typed into the well are the thesis, through a repaint and the
//     next edit of another field;
//   - Draft (no model connected) seeds the body with them; the writer types on
//     in the body, a repaint lands, another field is edited: the thesis is
//     still the well's words, never the body;
//   - clearing the body brings the intake paper back with the words in the
//     well, and a reload keeps them there and in the record.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, createProject, dismissGuide, enterWritingStudio, openWindow } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  quick-draft-well-thesis: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  quick-draft-well-thesis: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const WELL = "What I want to say is that the river remembers";
const MORE = " and then the body goes on";

const state = (page) => page.evaluate(() => {
  const record = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record;
  const well = document.getElementById("quick-draft-say");
  return {
    thesis: String(record?.workspace?.intake?.setup?.thesis ?? ""),
    body: String(record?.workspace?.body ?? ""),
    well: well?.value ?? null,
    wellShown: !!well && !well.closest("[hidden]") && well.getClientRects().length > 0,
  };
});
const settle = (page) => page.waitForTimeout(900);
const repaint = (page) => page.evaluate(() => {
  const desk = window.AISystem6DraftDesk;
  desk.renderQuickDraft(desk.activeProjectQuickDraft({ create: false })?.record);
});
const typeInTitle = async (page, text) => {
  await page.click("#quick-draft-title-input");
  await page.keyboard.press("End");
  await page.keyboard.type(text);
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "quick-draft-well-thesis" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));
  await bootApp(page);
  await dismissGuide(page);
  await enterWritingStudio(page);
  await createProject(page, "Well Thesis");
  await openWindow(page, "quickDraft");
  await page.waitForSelector("#quick-draft-say", { state: "visible", timeout: 15_000 });

  // --- Intake: the well is the thesis ------------------------------------
  await page.click("#quick-draft-say");
  await page.keyboard.type(WELL);
  await settle(page);
  let now = await state(page);
  check(now.thesis === WELL && now.body === "", "the words typed into the well are stored as the thesis, the body stays empty", JSON.stringify(now));
  await repaint(page);
  now = await state(page);
  check(now.well === WELL, "a repaint in the intake phase leaves the words in the well", JSON.stringify(now));
  await page.click("#quick-draft-sources");
  await page.keyboard.type("a source line");
  await settle(page);
  now = await state(page);
  check(now.thesis === WELL, "editing another field after that repaint keeps the thesis", JSON.stringify(now));

  // --- Body: Draft seeds the body; the body never becomes the thesis -----
  await page.click("#quick-draft-save");
  await page.waitForFunction(() => String(window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record?.workspace?.body || "").trim().length > 0, undefined, { timeout: 10_000 });
  await page.waitForSelector('[data-window="quickDraft"] [data-quick-draft-body-surface] .cm-content', { state: "visible", timeout: 10_000 });
  await page.click('[data-window="quickDraft"] [data-quick-draft-body-surface] .cm-content');
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(MORE);
  await settle(page);
  now = await state(page);
  check(now.body.includes(MORE) && now.thesis === WELL && !now.wellShown, "in the body phase the writer types on; the thesis is still the well's words", JSON.stringify(now));
  await repaint(page);
  await typeInTitle(page, " T");
  await settle(page);
  now = await state(page);
  check(now.thesis === WELL && now.well === WELL, "a repaint with a body and the next edit never copy the body into the thesis", JSON.stringify(now));

  // --- Back to intake: clear the body --------------------------------------
  await page.click('[data-window="quickDraft"] [data-quick-draft-body-surface] .cm-content');
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  await settle(page);
  await repaint(page);
  now = await state(page);
  check(now.body.trim() === "" && now.wellShown && now.well === WELL && now.thesis === WELL,
    "with the body cleared the intake paper is back with the words in the well", JSON.stringify(now));

  // --- Reload ----------------------------------------------------------------
  await page.reload();
  await page.waitForFunction(() => document.body.dataset.appReady === "ready", undefined, { timeout: 45_000 });
  await openWindow(page, "quickDraft");
  await page.waitForFunction(() => !!window.AISystem6DraftDesk?.activeProjectQuickDraft?.({ create: false }), undefined, { timeout: 15_000 });
  now = await state(page);
  check(now.thesis === WELL && now.well === WELL, "after a reload the well and the record still hold the words", JSON.stringify(now));
  check(errors.length === 0, "no page errors", errors.join(" | "));
} finally {
  await browser.close();
  await stopProcess(server);
}

if (failures.length) {
  console.error(`quick-draft-well-thesis: ${failures.length} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`quick-draft-well-thesis: all ${checks} checks pass`);
