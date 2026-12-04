// A success claim ("clipped", "saved", "written", "inserted", "exported",
// "downloaded") must never fire when the operation's own result says the
// work did not happen.
//
// Two audits found the same family of defects and their cases are merged
// here. lane-honesty drove the reader.js / time-machine.js clip flows
// through REAL execution: createScrap()'s genuine "no project mounted"
// refusal used to be overwritten a moment later by an unconditional
// setStatus(t("reader_clipped")) outside the guard. lane-emptystates swept
// the rest of the app for two mechanical shapes — a success claim outside
// the guard deciding whether the write happened, and a success claim
// following a fire-and-forget async write (saveDeskState, saveArtifact)
// without checking its result — and pinned the fixed shape structurally:
// those call sites depend on live project/DOM/canvas/network state (an
// active project outline, a ClioTalk destination target, a live <canvas>
// for Clio Paint, a real USDZ exporter or GPU renderer for CMF Studio)
// that this harness does not model, so the same "pin the shape, force the
// real guard where it's cheap to reach" split that section-draft-write-back
// and this file's own reader.js/time-machine.js cases document applies to
// the structural assertions below.

import { createAppBoot } from "../helpers/app-boot.mjs";
import { bootClioPaintDesk } from "../helpers/clio-paint-desk.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("clip-claim-write-back");
// The booted desks here have no IndexedDB; a project's derived-index rebuild that boot
// fires and forgets rejects with STORAGE_UNAVAILABLE, which a browser only logs.
process.on("unhandledRejection", (reason) => { if (reason?.code !== "STORAGE_UNAVAILABLE") throw reason; });

// --- reader.js: clipReaderFigureReading ---
{
  const vmw = await createAppBoot();
  // No project mounted: createScrap's real guard refuses and returns null.
  const panel = { removed: false, remove() { this.removed = true; } };
  vmw.context.AISystem6Reader.clipReaderFigureReading(panel, { label: "Fig 1", src: "https://example.com/fig.png", text: "A caption written by a model." });

  test.assert(vmw.run("scraps.length") === 0, "clipReaderFigureReading: no project mounted, so no scrap is actually created");
  const statusEl = vmw.getElementById("status");
  const noProjectText = vmw.run('tr("no_project_mounted")');
  const clippedText = vmw.run('tr("reader_clipped")');
  test.assert(statusEl.textContent === noProjectText, `clipReaderFigureReading: the real refusal status survives (got ${JSON.stringify(statusEl.textContent)})`);
  test.assert(statusEl.textContent !== clippedText, "clipReaderFigureReading: the false 'clipped' claim no longer clobbers the real refusal");
  test.assert(panel.removed === true, "clipReaderFigureReading: the reading panel still closes either way (unrelated to the claim)");
}

// A real selection inside a surface's own element: the desk reads it through
// window.getSelection(), the way the browser answers it for a highlighted passage.
function selectIn(vmw, elementName, text) {
  vmw.run(`window.getSelection = () => ({
    rangeCount: 1,
    anchorNode: ${elementName},
    focusNode: ${elementName},
    toString: () => ${JSON.stringify(text)},
    getRangeAt: () => ({ commonAncestorContainer: { parentElement: null }, startContainer: { parentElement: null }, getBoundingClientRect: () => ({}) }),
  });`);
}
// The model is the one outside service on the translation path: the desk's own
// built-in model door answers a streamed reply, everything after it is the desk's.
function answerTranslation(vmw) {
  // The generated prompt-file index the page loads as a script, read from disk.
  vmw.context.AISystem6PromptFiles = JSON.parse(read("app/generated/ai-prompt-files.json"));
  vmw.run(`window.AISystem6BuiltInLocal = { active: true, canServe: () => true, chat: async () => {
    const text = "data: " + JSON.stringify({ choices: [{ delta: { content: "翻译文本" } }] }) + "\\n\\ndata: [DONE]\\n\\n";
    let sent = false;
    return { ok: true, status: 200, headers: { get: () => "text/event-stream" },
      body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { value: new TextEncoder().encode(text), done: false })), cancel() {} }) },
      json: async () => ({}), text: async () => text };
  } };`);
}
const noProjectMounted = (vmw) => vmw.run("isProjectMounted = false; projects.length = 0; scraps.length = 0;");

// --- reader.js: clipReaderSelection ---
{
  const vmw = await createAppBoot();
  noProjectMounted(vmw);
  selectIn(vmw, "readerContentEl", "A selected passage.");
  vmw.context.AISystem6Reader.clipReaderSelection();

  test.assert(vmw.run("scraps.length") === 0, "clipReaderSelection: no project mounted, so no scrap is actually created");
  const statusEl = vmw.getElementById("status");
  test.assert(
    statusEl.textContent === vmw.run('tr("no_project_mounted")'),
    `clipReaderSelection: the real refusal status survives (got ${JSON.stringify(statusEl.textContent)})`
  );
  test.assert(statusEl.textContent !== vmw.run('tr("reader_clipped")'), "clipReaderSelection: the false 'clipped' claim no longer clobbers the real refusal");
}

// --- reader.js: clipReaderSelectionWithTranslation ---
{
  const vmw = await createAppBoot();
  noProjectMounted(vmw);
  // A Chinese selection under the harness's English interface has a real
  // translation target, which is what gets this path past the "nothing to
  // translate" refusal. The model call itself is the one outside service.
  selectIn(vmw, "readerContentEl", "这是一段足够长的中文选段，用来验证拒绝路径不会被剪藏成功覆盖。");
  answerTranslation(vmw);
  await vmw.context.clipReaderSelectionWithTranslation();

  test.assert(vmw.run("scraps.length") === 0, "clipReaderSelectionWithTranslation: no project mounted, so no scrap is actually created");
  const statusEl = vmw.getElementById("status");
  test.assert(
    statusEl.textContent === vmw.run('tr("no_project_mounted")'),
    `clipReaderSelectionWithTranslation: the real refusal status survives (got ${JSON.stringify(statusEl.textContent)})`
  );
  test.assert(
    statusEl.textContent !== vmw.run('tr("reader_bilingual_clipped")'),
    "clipReaderSelectionWithTranslation: the false 'clipped' claim no longer clobbers the real refusal"
  );
}

// --- time-machine.js: clipTimeMachineSelection / clipTimeMachineSelectionWithTranslation ---
// A Time Machine page is open in Reading View with a real selection. With no
// project mounted createScrap refuses and says so; the wrapper must not then
// claim "clipped". With a project mounted the true claim still shows.
// The receipt line schedules its own repaint six seconds out; run it now so no timer
// outlives its desk (the next desk boots a clean global scope).
const endTimeMachineCase = (vmw) => vmw.run("renderTimeMachineProvenance()");
async function timeMachineReading(mounted) {
  const vmw = await createAppBoot();
  if (mounted) await vmw.settleBoot();
  await vmw.run("AISystem6LazyLoader.ensureTimeMachineModule()");
  // Status lines are compared through t(); until the lazy translation table
  // arrives t() answers with the key, so a line set before and one read after
  // would differ for a reason that has nothing to do with the claim.
  await vmw.run("typeof whenLanguageReady === 'function' ? whenLanguageReady() : null");
  vmw.run(`timeMachineRestoreLive({ state: { viewMode: "reader", address: "https://example.com/a", page: { url: "https://example.com/a", title: "Page", reader: { title: "Page", text: "hello world body text", completeness: "complete" } } } });`);
  if (!mounted) noProjectMounted(vmw);
  return vmw;
}
{
  const vmw = await timeMachineReading(false);
  selectIn(vmw, "timeMachineReaderEl", "hello");
  vmw.context.clipTimeMachineSelection();
  test.assert(vmw.run("scraps.length") === 0, "clipTimeMachineSelection: no project mounted, so no scrap is actually created");
  test.assert(
    vmw.getElementById("status").textContent === vmw.run('tr("no_project_mounted")')
      && vmw.getElementById("status").textContent !== vmw.run('tr("reader_clipped")'),
    "clipTimeMachineSelection: a refused clip is never reported as 'clipped'"
  );
  endTimeMachineCase(vmw);
}
{
  const vmw = await timeMachineReading(true);
  selectIn(vmw, "timeMachineReaderEl", "hello");
  vmw.context.clipTimeMachineSelection();
  test.assert(vmw.run("scraps.length") === 1, "clipTimeMachineSelection: a mounted project really receives the clip");
  test.assert(
    vmw.getElementById("status").textContent === vmw.run('tr("reader_clipped")'),
    "clipTimeMachineSelection: a real result is still reported as 'clipped' — the fix does not suppress the true claim"
  );
  endTimeMachineCase(vmw);
}
{
  const vmw = await timeMachineReading(false);
  selectIn(vmw, "timeMachineReaderEl", "这是一段足够长的中文选段，用来验证双语剪藏的成功宣告。");
  answerTranslation(vmw);
  await vmw.context.clipTimeMachineSelectionWithTranslation();
  test.assert(
    vmw.getElementById("status").textContent !== vmw.run('tr("reader_bilingual_clipped")'),
    "clipTimeMachineSelectionWithTranslation: a refused clip is never reported as 'clipped'"
  );
  endTimeMachineCase(vmw);
}
{
  const vmw = await timeMachineReading(true);
  selectIn(vmw, "timeMachineReaderEl", "这是一段足够长的中文选段，用来验证双语剪藏的成功宣告。");
  answerTranslation(vmw);
  await vmw.context.clipTimeMachineSelectionWithTranslation();
  test.assert(
    vmw.getElementById("status").textContent === vmw.run('tr("reader_bilingual_clipped")'),
    "clipTimeMachineSelectionWithTranslation: a real result is still reported as 'clipped' — the fix does not suppress the true claim"
  );
  endTimeMachineCase(vmw);
}

// --- Structural checks execution cannot cheaply replace ---
// Driving these through real execution would need a fully wired DocMap
// document + confirm-modal stub, a fully wired ClioTalk "use result" choice
// object, a live canvas / GPU renderer / real export dispatch, and live
// project state; the shape itself is what needs pinning here. Each call
// site must consult the operation's own result (saveDeskState's return, or
// saveArtifact's dispatch result) before it claims success.

// --- docmap.js: insertDocMapNodeAsOutline / saveCurrentDocMap ---
{
  const docmap = read("app/features/docmap.js");
  test.assertIncludes(
    docmap,
    'setStatus(saved ? tr("docmap_inserted_outline") : tr("docmap_inserted_outline_unsaved"));',
    "insertDocMapNodeAsOutline never claims the outline replacement landed unless saveDeskState's own result says so"
  );
  test.assertIncludes(
    docmap,
    'setStatus(saved ? tr("docmap_saved_file", name) : tr("docmap_saved_file_unsaved", name));',
    "saveCurrentDocMap never claims the DocMap file was saved unless saveDeskState's own result says so"
  );
}

// --- chat-messages.js: applyClioTalkUseResult ---
{
  const chatMessages = read("app/core/chat-messages.js");
  test.assertIncludes(
    chatMessages,
    'setStatus(saved ? tr("clio_result_written", destination.name) : tr("clio_result_written_unsaved", destination.name));',
    "applyClioTalkUseResult never claims the reply was written unless saveDeskState's own result says so"
  );
}

// --- translation.js: the translate-document flow ---
{
  const translation = read("app/features/translation.js");
  test.assertIncludes(
    translation,
    'setStatus(saved ? tr("translated_document_saved", name) : tr("translated_document_saved_unsaved", name));',
    "the translated-document save never claims success unless saveDeskState's own result says so"
  );
}

// --- clio-paint: saveClioPaintPicture ---
// The picture is usable in memory (sketch-read etc.) regardless of desk
// persistence, so Save still returns true either way; only the "Picture
// saved." claim is gated on the real save result. Driven on the booted
// ClioPaint: the desk-state save is made to fail, then to succeed, and the
// status line the writer reads is what is asserted.
{
  const d = await bootClioPaintDesk();
  await d.drag([10, 10], [30, 10]);
  // The desk's one save door answers refusal, then success; the status line is what the writer reads.
  const status = () => d.vm.getElementById("status").textContent;
  d.vm.run("saveDeskState = async () => false;");
  test.assert(await d.api().save() === true, "a picture whose desk save failed is still usable in memory: Save returns true");
  const failed = status();
  test.assert(failed === d.tr("clio_paint_saved_unsaved") && failed !== d.tr("clio_paint_saved"), `when the desk save fails the status says it is not saved yet and never claims "Picture saved." (${JSON.stringify(failed)})`);
  d.vm.run("saveDeskState = async () => true;");
  await d.api().save();
  const landed = status();
  test.assert(landed === d.tr("clio_paint_saved") && landed !== d.tr("clio_paint_saved_unsaved"), `when the desk save lands the status says the picture was saved (${JSON.stringify(landed)})`);
}

// --- outline window: pasteOutlineMarkdown / writing-flow: addOutlineSection ---
// Paste is driven for real: the tree mutates in memory either way; only the
// status claim consults saveDeskState. addOutlineSection stays a shape pin on
// writing-flow.js (not the Outline window).
{
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "ol-claim", name: "Outline", outline: "## One {#aaaaaa}\\n\\nbody\\n",
      drafts: [], scraps: [], flowState: {} });
    activeProjectId = "ol-claim"; isProjectMounted = true;
  `);
  await vmw.run("AISystem6LazyLoader.ensureWritingFlowModule()");
  vmw.run("AISystem6WritingFlow.renderPipeline(); renderOutlineTree();");
  await vmw.run("typeof whenLanguageReady === 'function' ? whenLanguageReady() : null");

  vmw.run(`saveDeskState = async () => false;`);
  await vmw.run(`pasteOutlineMarkdown("## Claim {#claim1}\\n\\nbody\\n")`);
  test.assert(
    vmw.run(`String(getActiveProject().outline || "").includes("Claim")`),
    "pasteOutlineMarkdown: the outline still mutates in memory when the desk save refuses",
  );
  test.assert(
    vmw.getElementById("status").textContent === vmw.run('tr("outline_tree_pasted_unsaved", 1)'),
    "pasteOutlineMarkdown never claims the paste landed unless saveDeskState's own result says so",
  );

  vmw.run(`saveDeskState = async () => true;`);
  await vmw.run(`pasteOutlineMarkdown("## Landed {#land01}\\n\\nbody\\n")`);
  test.assert(
    vmw.getElementById("status").textContent === vmw.run('tr("outline_tree_pasted", 1)'),
    "pasteOutlineMarkdown: a real save is still reported as pasted — the fix does not suppress the true claim",
  );

  const writingFlow = read("app/features/writing-flow.js");
  test.assertIncludes(
    writingFlow,
    'setStatus(saved ? tr("outline_section_added") : tr("outline_section_added_unsaved"));',
    "addOutlineSection never claims the section was added unless saveDeskState's own result says so"
  );
}

// --- finder-objects.js: alias + clipping-into-deck mutations ---
{
  const finderObjects = read("app/features/finder-objects.js");
  test.assertIncludes(
    finderObjects,
    'setStatus(saved ? tr("alias_replaced", copy.name) : tr("alias_replaced_unsaved", copy.name));',
    "replaceAliasWithOriginal never claims the replacement landed unless saveDeskState's own result says so"
  );
  test.assertIncludes(
    finderObjects,
    'setStatus(saved ? tr("alias_created", alias.name) : tr("alias_created_unsaved", alias.name));',
    "makeAliasForFinderSelection never claims the alias was created unless saveDeskState's own result says so"
  );
  test.assertIncludes(
    finderObjects,
    'setStatus(saved ? tr("clipping_inserted", title) : tr("clipping_inserted_unsaved", title));',
    "insertClippingIntoClioStage never claims the clipping landed unless saveDeskState's own result says so"
  );
}

// --- export-import.js: download/export helpers that ignored saveArtifact's
// own dispatch result (it can refuse - e.g. no File constructor - even
// though the content built fine). ---
{
  const exportImport = read("app/features/export-import.js") + read("app/features/project-backup-export-data.js");
  test.assertIncludes(
    exportImport,
    'setStatus(dispatched ? tr("project_disk_exported", backup.project.name) : tr("project_disk_export_dispatch_failed"));',
    "exportActiveProjectDisk never claims the backup was exported unless saveArtifact's own dispatch result says so"
  );
  test.assertIncludes(
    exportImport,
    'setStatus(saved ? tr("downloaded_markdown_only") : tr("markdown_download_failed"));',
    "downloadMarkdown never claims the file downloaded unless saveArtifact's own dispatch result says so"
  );
  test.assertIncludes(
    exportImport,
    'setStatus(saved ? tr("downloaded_markdown_exported", item.title) : tr("burned_markdown_download_failed", item.title));',
    "downloadMarkdownAndBurnToProjectCd reports the download's own failure distinctly from the (already-landed) burn"
  );
  test.assertIncludes(
    exportImport,
    'setStatus(saved ? tr(statusKey) : tr("markdown_download_failed"));',
    "downloadPlainMarkdown never claims the file downloaded unless saveArtifact's own dispatch result says so"
  );
  test.assertIncludes(
    exportImport,
    'setStatus((item.format || "text/markdown") === "text/html" ? tr("downloaded_html_file") : tr("downloaded_plain_markdown"));',
    "downloadProjectCdItem's success claim is reached only after its own saved-guard, and is no longer a hardcoded literal"
  );
}

// --- boot.js: the boot-recovery screen's manual JSON export ---
{
  const boot = read("app/core/boot.js");
  test.assertIncludes(
    boot,
    'setNote(dispatched ? tr("boot_recovery_exported") : tr("boot_recovery_export_failed"));',
    "the boot-recovery export note follows downloadJsonFile's own dispatch result, not just bundle verification"
  );
}

// --- CMF Studio (extracted, packages/cmf-studio): USDZ export (browser +
// server fallback) and the multi-view PNG export loop, through files.export. ---
{
  const cmfStudio = read("packages/cmf-studio/src/app/controller.ts");
  // Both success lines ("exported" and "exported, device only" when a case or
  // wallet is on) are reached only through the host's own saved result.
  test.assertIncludes(
    cmfStudio,
    'const done = deviceOnly ? "cmf_usdz_device_only" : "cmf_export_done";\n      this.status.value = say(saved ? done : "cmf_export_download_failed");',
    "exportUsdz never claims the file was exported unless saveArtifact's own dispatch result says so"
  );
  test.assertIncludes(
    cmfStudio,
    'say(allSaved ? "cmf_export_views_done" : "cmf_export_views_download_failed")',
    "exportViewsAsPng never claims every view exported unless every saveArtifact dispatch actually confirmed"
  );
}

// --- quick-draft-listen.js / quick-draft-editor.js: SRT and Markdown export.
// (The storyboard row now opens an unsaved TeachText tab instead of
// downloading; tests/features/storyboard-ascii.test.mjs owns it.) ---
{
  {
    // The SRT export reports what saveArtifact's dispatch actually said.
    const { createAppBoot } = await import("../helpers/app-boot.mjs");
    const vmw = await createAppBoot();
    await vmw.settleBoot();
    const result = JSON.parse(await vmw.run(`(async () => {
      await AISystem6LazyLoader.ensureQuickDraftModule();
      window.AISystem6WindowManager.openWindow("quickDraft");
      window.AISystem6WindowManager.openWindow("lightroom");
      const record = normalizeQuickDraftRecord({ stage: "draft", workspace: { ...blankQuickDraftWorkspace(), title: "T", body: "第一段只有一句。\\n\\n第二段。" } });
      const project = { id: "srt-probe", name: "srt-probe", quickDraft: record };
      projects.push(project);
      activeProjectId = project.id;
      AISystem6DraftDesk.renderQuickDraft(record);
      setQuickDraftDisplayMode("listen");
      window.AISystem6WindowManager.getWindow("quickDraft").classList.remove("is-hidden");
      window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("quickDraft"));
      const api = window.AISystem6QuickDraftListen;
      api.renderQuickDraftListenView();
      const realPlatform = window.AISystem6WebPlatform;
      let saved = false;
      window.AISystem6WebPlatform = { ...realPlatform, saveArtifact: () => saved };
      const failed = await api.exportSrt();
      const failedStatus = document.getElementById("quick-draft-status")?.textContent || "";
      saved = true;
      const done = await api.exportSrt();
      const doneStatus = document.getElementById("quick-draft-status")?.textContent || "";
      window.AISystem6WebPlatform = realPlatform;
      return JSON.stringify({ failed, failedStatus, done, doneStatus });
    })()`));
    test.assert(
      result.failed === false && result.failedStatus === "The file could not be downloaded. Try again."
        && result.done === true && result.doneStatus.startsWith("SRT saved"),
      "exportQuickDraftListenSrt never claims the SRT downloaded unless saveArtifact's own dispatch result says so",
    );
  }

  {
    // The Markdown export reports what saveArtifact's dispatch actually said.
    const { createDraftDeskVm } = await import("../helpers/draft-desk-vm.mjs");
    const runtime = await createDraftDeskVm();
    runtime.addProject("export-probe", "正文内容");
    const win = runtime.context.window;
    win.AISystem6WebPlatform = { saveArtifact: () => false };
    const failed = await win.exportQuickDraftMarkdown();
    const failedStatus = runtime.controls.get("quick-draft-status").textContent;
    win.AISystem6WebPlatform = { saveArtifact: () => true };
    const saved = await win.exportQuickDraftMarkdown();
    const savedStatus = runtime.controls.get("quick-draft-status").textContent;
    test.assert(
      failed === false && failedStatus === "markdown_download_failed"
        && saved === true && savedStatus === "quick_draft_export_done",
      "exportQuickDraftMarkdown never claims the Markdown downloaded unless saveArtifact's own dispatch result says so",
    );
  }
}

// Translation parity for every new honesty key this merged audit added.
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");
for (const key of [
  "docmap_inserted_outline_unsaved",
  "docmap_saved_file_unsaved",
  "clio_result_written_unsaved",
  "translated_document_saved_unsaved",
  "clio_paint_saved_unsaved",
  "outline_tree_pasted_unsaved",
  "outline_section_added_unsaved",
  "alias_replaced_unsaved",
  "alias_created_unsaved",
  "clipping_inserted_unsaved",
  "project_disk_export_dispatch_failed",
  "markdown_download_failed",
  "burned_markdown_download_failed",
  "downloaded_html_file",
  "cmf_export_download_failed",
  "cmf_export_views_download_failed",
]) {
  // CMF Studio's keys moved with it into its own string tables.
  const cmf = key.startsWith("cmf_");
  test.assertIncludes(cmf ? read("packages/cmf-studio/src/strings/en.ts") : en, `${key}:`, `English carries the honesty key ${key}`);
  test.assertIncludes(cmf ? read("packages/cmf-studio/src/strings/zh.ts") : zh, `${key}:`, `Chinese carries the honesty key ${key}`);
}

test.finish();
