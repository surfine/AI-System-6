// Section Drafts IME contract (stack plan P3, ruling 2026-11-17 IME).
//
//   node tests/e2e/ime-section-drafts.spec.mjs   (npm run test:ime runs it with the Outline's)
//
// The section picker's options are a Preact island (draftSectionOptions,
// apps/desktop/app/windows); the draft body beside it stays the phase's one
// editable owner, the writing editor over #draft-body that the classic module
// keeps. In a real browser with a real input method:
//
//   1. The island's options carry the same markup and computed style the
//      classic builder drew, and the closed-set picker over the select reads
//      them.
//   2. A repaint of the options while a composition is in flight leaves the
//      body's surface the same element, unwritten by the island, focused, with
//      its in-flight text and caret intact and the composition still open.
//   3. After the commit, the committed text is the section's draft, in the
//      body and in the project, and the picker still names the section.
//
// The input method is Chromium's own (CDP Input.imeSetComposition /
// Input.insertText). The body is a CodeMirror view: composition targets its
// .cm-content, so that is the surface watched, not the textarea it mirrors.

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, createProject, dismissGuide, enterWritingStudio, openWindow } from "./helpers.mjs";

const failures = [];
let checks = 0;
const check = (ok, message, detail = "") => {
  checks += 1;
  if (ok) console.log(`OK  ime-section-drafts: ${message}`);
  else {
    failures.push(message);
    console.error(`NO  ime-section-drafts: ${message}${detail ? ` -- ${detail}` : ""}`);
  }
};

const { child: server, url: baseURL } = await startAppServer(repositoryRoot, { marker: "ime-section-drafts" });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error?.message || error)));

  await bootApp(page);
  await dismissGuide(page);
  await createProject(page, "IME Section Drafts");
  await enterWritingStudio(page);

  // Three sections, drafted from the outline, the first one selected.
  await page.evaluate(() => {
    const project = getActiveProject();
    project.outline = "## 甲节\n\n第一段。\n\n## 乙节\n\n第二段。\n\n## 丙节\n\n第三段。\n";
    syncDraftsFromProjectOutline(project);
    selectedDraftIndex = 0;
    window.AISystem6WritingFlow.renderPipeline();
  });
  await openWindow(page, "sectionDrafts");
  await page.waitForFunction(() => document.querySelectorAll("#draft-section-source option").length === 3);
  check(await page.evaluate(() => window.AISystem6DeskIslandsLoaded === true), "the section picker is drawn by the island bundle");

  // 1. Markup and style parity with the classic option builder, inside the
  //    same select's wrapper so the same rules apply.
  const parity = await page.evaluate(() => {
    const select = document.querySelector("#draft-section-source");
    const island = [...select.options];
    const twin = document.createElement("select");
    twin.className = select.className;
    select.parentNode.append(twin);
    // The classic builder, verbatim from writing-flow.js before the island.
    const sections = getProjectOutlineSections(getActiveProject());
    sections.forEach((section, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = tr("draft_section_option", index + 1, sections.length, section || defaultOutlineSection);
      twin.append(option);
    });
    const norm = (el) => `${el.tagName}|${[...el.attributes].map((a) => `${a.name}=${a.value}`).sort().join("&")}|${el.textContent}`;
    const style = (el) => { const cs = getComputedStyle(el); return [cs.font, cs.color, cs.backgroundColor].join(";"); };
    const result = {
      markup: island.length === twin.options.length && island.every((option, index) => norm(option) === norm(twin.options[index])),
      style: island.every((option, index) => style(option) === style(twin.options[index])),
      pickerLabel: select.closest(".select-wrap")?.querySelector(":scope > .system-select-button")?.textContent?.trim() || "",
      selected: select.options[select.selectedIndex]?.textContent || "",
    };
    twin.remove();
    return result;
  });
  check(parity.markup, "the island's options are the classic builder's options, attribute for attribute");
  check(parity.style, "and they compute the same style");
  check(parity.pickerLabel !== "" && parity.pickerLabel === parity.selected, "the closed-set picker over the select names the selected section", JSON.stringify(parity));

  // Watch every DOM write in the body's editor and in the picker.
  await page.evaluate(() => {
    const field = document.querySelector("#draft-body");
    const shell = field.closest(".mde-surface") || field;
    window.__imeProbe = { field, shell, surface: null, compositionEvents: [], fieldMutations: 0, pickerMutations: 0 };
    ["compositionstart", "compositionupdate", "compositionend"].forEach((type) => {
      document.addEventListener(type, (event) => {
        if (type === "compositionstart") window.__imeProbe.surface = event.target;
        window.__imeProbe.compositionEvents.push(`${type}:${event.data}`);
      }, true);
    });
    // Kept so the repaint can take its own records synchronously: the
    // editor's own asynchronous redraws cannot land inside one synchronous
    // block, so what is taken there is what the repaint itself wrote.
    window.__imeProbe.fieldObserver = new MutationObserver((records) => { window.__imeProbe.fieldMutations += records.length; });
    window.__imeProbe.fieldObserver.observe(shell, { attributes: true, childList: true, characterData: true, subtree: true });
    new MutationObserver((records) => { window.__imeProbe.pickerMutations += records.length; })
      .observe(document.querySelector("#draft-section-source"), { childList: true, subtree: true, characterData: true, attributes: true });
  });

  // Caret at the end of the first paragraph; compose there.
  await page.evaluate(() => {
    const field = document.querySelector("#draft-body");
    field.focus();
    const at = field.value.indexOf("第一段。") + "第一段。".length;
    field.setSelectionRange(at, at);
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ㄓ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "中", selectionStart: 1, selectionEnd: 1 });
  const mid = await page.evaluate(() => {
    const field = document.querySelector("#draft-body");
    const surface = window.__imeProbe.surface;
    window.__imeProbe.activeBeforeRepaint = document.activeElement;
    return {
      value: field.value,
      start: field.selectionStart,
      focused: !!surface && window.__imeProbe.shell.contains(surface) && surface.contains(document.getSelection().focusNode),
    };
  });
  check(mid.value.includes("第一段。中") && mid.focused, "the composing text is in the focused draft body", JSON.stringify(mid));

  // 2. Repaint the picker mid-composition, as renderPipeline does: same
  //    sections, and then a renamed one, so the island does real work.
  await page.evaluate(() => {
    const probe = window.__imeProbe;
    probe.fieldObserver.takeRecords();
    probe.fieldMutationsBeforeRepaint = probe.fieldMutations;
    probe.pickerMutationsBeforeRepaint = probe.pickerMutations;
    const sections = getProjectOutlineSections(getActiveProject());
    renderDraftSectionSource(sections);
    renderDraftSectionSource(sections.map((section, index) => (index === 2 ? `${section}（改）` : section)));
    // The window's own status cells (word count, section label) repaint too.
    updateDraftVoiceStats();
    updateDraftSectionLabel(getActiveProject());
    window.__imeProbe.syncFieldMutations = window.__imeProbe.fieldObserver.takeRecords().length;
  });
  const afterRepaint = await page.evaluate(() => {
    const field = document.querySelector("#draft-body");
    const probe = window.__imeProbe;
    return {
      sameElement: field === probe.field && probe.surface?.isConnected === true && probe.shell.contains(probe.surface),
      focused: document.activeElement === probe.activeBeforeRepaint && probe.surface.contains(document.getSelection().focusNode),
      value: field.value,
      start: field.selectionStart,
      end: field.selectionEnd,
      fieldMutations: probe.syncFieldMutations,
      pickerMutations: probe.pickerMutations - probe.pickerMutationsBeforeRepaint,
      events: probe.compositionEvents.slice(),
      lastOption: document.querySelector("#draft-section-source").options[2]?.textContent || "",
    };
  });
  check(afterRepaint.pickerMutations > 0 && afterRepaint.lastOption.includes("（改）"), "the picker did repaint mid-composition (the checks below are not vacuous)");
  check(afterRepaint.events[0]?.startsWith("compositionstart"), "a real composition was open when the picker repainted", afterRepaint.events.join(" "));
  check(afterRepaint.sameElement, "the draft body is the same element after the repaint");
  check(afterRepaint.fieldMutations === 0, "the island wrote nothing into the editable surface", String(afterRepaint.fieldMutations));
  check(afterRepaint.focused, "the draft body keeps focus through the repaint");
  check(afterRepaint.value === mid.value && afterRepaint.start === mid.start && afterRepaint.end === mid.start,
    "the in-flight text and the caret are untouched", JSON.stringify(afterRepaint));
  check(!afterRepaint.events.some((event) => event.startsWith("compositionend")), "the repaint did not end the composition", afterRepaint.events.join(" "));

  // 3. Commit, and read where the text landed.
  await cdp.send("Input.imeSetComposition", { text: "中文", selectionStart: 2, selectionEnd: 2 });
  await cdp.send("Input.insertText", { text: "中文" });
  const committed = await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const field = document.querySelector("#draft-body");
    const project = getActiveProject();
    const select = document.querySelector("#draft-section-source");
    return {
      value: field.value,
      events: window.__imeProbe.compositionEvents.slice(),
      draft: project?.drafts?.[0]?.body || "",
      outline: project?.outline || "",
      focused: window.__imeProbe.surface.contains(document.getSelection().focusNode),
      selected: select.value,
    };
  });
  check(committed.events.at(-1) === "compositionend:中文" && committed.events.filter((event) => event.startsWith("compositionstart")).length === 1,
    "the input method's commit ended the one composition", committed.events.join(" "));
  check(committed.value.includes("第一段。中文") && !committed.value.includes("ㄓ"), "the committed text, not the reading, is in the draft body", JSON.stringify(committed.value));
  check(committed.draft.includes("第一段。中文") || committed.outline.includes("第一段。中文"),
    "the committed text reached the project", JSON.stringify({ draft: committed.draft, outline: committed.outline }));
  check(committed.selected === "0", "the picker still names the section being written");
  check(committed.focused, "focus is still in the draft body after the commit");
  check(errors.length === 0, "no page error during the composition", errors.join(" | "));
  await context.close();
} catch (error) {
  failures.push(String(error?.stack || error));
  console.error(error);
} finally {
  await browser.close();
  await stopProcess(server);
}

if (!checks) failures.push("ran zero checks");
if (failures.length) {
  console.error(`\nime-section-drafts failed: ${failures.length} issue(s).`);
  process.exit(1);
}
console.log(`\nime-section-drafts passed: ${checks} checks.`);
