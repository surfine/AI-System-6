// Quick Draft's material shelf and the doors beside it, run against the shipped
// bundle: choosing cited material selects its paragraph in the body, the shelf
// says when it is empty, Vent Mode writes its launch-day scenario into the durable
// intake state, and asking the SideAsk assistant saves a pending edit first.
// (These were string pins on the intake and AI windows' source in draft-desk.test.mjs.)

import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("quick-draft-material-shelf");

{
  const { createQuickDraftMenuDesk } = await import("../helpers/quick-draft-menu-desk.mjs");
  const desk = await createQuickDraftMenuDesk();
  const body = "开头一段。\n\n他说过 [P1] 这句话，原话在这里。\n接着一行。\n\n后面一段。";

  // A cited tag resolves to the whole paragraph it sits in, nothing else.
  const range = desk.run(`quickDraftCitationRange(${JSON.stringify(body)}, "P1")`);
  test.assert(body.slice(range.start, range.end) === "他说过 [P1] 这句话，原话在这里。\n接着一行。", "material selection resolves a real cited paragraph");
  test.assert(desk.run(`quickDraftCitationRange(${JSON.stringify(body)}, "P9")`) === null && desk.run(`quickDraftCitationRange(${JSON.stringify(body)}, "")`) === null,
    "a source the body never cites, or no source, resolves to nothing");
  const tail = desk.run(`quickDraftCitationRange("一段。\\n\\n末段 [P1]", "P1")`);
  test.assert(tail.start === 5 && tail.end === 12, "a citation in the last paragraph runs to the end of the body");

  // The shelf says so when it is empty, and lists the material when it is not.
  desk.seedDraft(body);
  const shelf = () => desk.json(`
    renderSourceMap(AISystem6DraftDesk.activeProjectQuickDraft({ create: false }).record);
    const map = document.getElementById("quick-draft-source-map");
    return { empty: map.closest(".draft-desk-shelf")?.classList.contains("is-empty") === true, rows: map.querySelectorAll("[data-quick-draft-source-id]").length };`);
  const none = await shelf();
  test.assert(none.empty === true && none.rows === 0, "the material shelf exposes its real empty layout state");
  desk.typeInto("quick-draft-sources", "一段贴进来的材料");
  const some = await shelf();
  test.assert(some.empty === false && some.rows === 1, "and leaves it as soon as there is material");

  // Choosing the material selects its paragraph in the body and says so accessibly.
  const pressed = () => desk.run(`Array.from(document.querySelectorAll("#quick-draft-source-map [data-quick-draft-source-id]")).map((row) => row.getAttribute("aria-pressed"))`);
  const selection = () => desk.run(`(() => { const draft = document.getElementById("quick-draft-draft"); return draft.value.slice(draft.selectionStart, draft.selectionEnd); })()`);
  const clickMaterial = () => desk.run(`document.getElementById("quick-draft-form").dispatchEvent({ type: "click", target: document.querySelector("#quick-draft-source-map [data-quick-draft-source-id]") })`);
  test.assert(JSON.stringify(pressed()) === '["false"]' && selection() === "", "nothing is chosen at first");
  clickMaterial();
  test.assert(JSON.stringify(pressed()) === '["true"]', "material selection is exposed accessibly");
  test.assert(selection() === "他说过 [P1] 这句话，原话在这里。\n接着一行。", "clicking cited material selects its paragraph in the body");
  clickMaterial();
  test.assert(JSON.stringify(pressed()) === '["false"]', "choosing it again lets go");
}

// Vent Mode forces a launch-day scenario: the scenario field is set at once, and the
// commit that turns Vent Mode on writes it into the durable intake setup, so a
// Bilibili sheet is in Vent Mode immediately, after a save, and after a reload.
{
  const { createDraftDeskVm } = await import("../helpers/draft-desk-vm.mjs");
  const runtime = await createDraftDeskVm();
  runtime.addProject("vent-probe", "");
  const format = runtime.controls.get("quick-draft-format");
  const quickDraft = runtime.context.window.AISystem6QuickDraft;
  const saved = () => runtime.context.projects[0].quickDraft.workspace.intake;
  // A reload: the saved record goes through storage (JSON) and is normalized again.
  const reload = () => {
    runtime.context.projects[0].quickDraft = runtime.context.normalizeQuickDraftRecord(
      JSON.parse(JSON.stringify(runtime.context.projects[0].quickDraft)));
  };
  format.value = "bili-dynamic";
  await runtime.context.window.AISystem6DraftDesk.commitQuickDraft({});
  test.assert(saved().setup.scenario === "bili-dynamic" && quickDraft.isVentIntakeActive() === false, "Vent Mode is off to begin with on a Bilibili sheet");
  const started = await quickDraft.setVentMode(true);
  test.assert(started?.active === true && saved().ventMode === true, "Vent Mode starts and is saved on the intake");
  test.assert(format.value === "first-day-hands-on", "starting it forces a launch-day scenario in the sheet's own format field");
  test.assert(saved().setup.scenario === "first-day-hands-on" && quickDraft.isVentIntakeActive() === true,
    "the commit that starts Vent Mode writes the forced scenario, so Vent Mode is active at once");
  await runtime.context.window.AISystem6DraftDesk.commitQuickDraft({});
  reload();
  test.assert(saved().setup.scenario === "first-day-hands-on" && saved().ventMode === true && quickDraft.isVentIntakeActive() === true,
    "and it survives a save and a reload");
  await quickDraft.setVentMode(false);
  test.assert(saved().ventMode === false && quickDraft.isVentIntakeActive() === false, "ending Vent Mode switches it off");
  reload();
  test.assert(saved().ventMode === false && quickDraft.isVentIntakeActive() === false, "and it stays off after a reload");
  await quickDraft.setVentMode(true);
  test.assert(quickDraft.isVentIntakeActive() === true, "starting it again on the same sheet is active at once");
  format.value = "hands-on-review";
  await quickDraft.setVentMode(true);
  test.assert(format.value === "hands-on-review", "a launch-day scenario the writer already chose is kept");
  await quickDraft.setVentMode(false);
  test.assert(saved().ventMode === false && quickDraft.isVentIntakeActive() === false, "and ending Vent Mode switches it off in the same state");
}

// Every Vent commit carries the sheet's setup as the form holds it, like every
// other Quick Draft commit: capturing a line, clearing the log, or switching
// Vent Mode never puts back the setup the record had before the writer's edit.
{
  const { createDraftDeskVm } = await import("../helpers/draft-desk-vm.mjs");
  const runtime = await createDraftDeskVm();
  runtime.addProject("vent-setup-probe", "");
  const format = runtime.controls.get("quick-draft-format");
  const quickDraft = runtime.context.window.AISystem6QuickDraft;
  const savedScenario = () => runtime.context.projects[0].quickDraft.workspace.intake.setup.scenario;
  format.value = "first-day-hands-on";
  await runtime.context.window.AISystem6DraftDesk.commitQuickDraft({});
  format.value = "hands-on-review";
  const captured = await quickDraft.captureVentText("这里先记一句。");
  test.assert(captured?.captured === true && savedScenario() === "hands-on-review",
    `capturing a vent line keeps the scenario the sheet shows (${savedScenario()})`);
  format.value = "bili-dynamic";
  const cleared = await quickDraft.clearVentLog({ silent: true });
  test.assert(cleared?.cleared === true && savedScenario() === "bili-dynamic",
    `clearing the vent log keeps the scenario the sheet shows (${savedScenario()})`);
}

// An explicit SideAsk request saves what is pending first, and only that.
{
  const { createDraftDeskVm } = await import("../helpers/draft-desk-vm.mjs");
  const runtime = await createDraftDeskVm();
  runtime.addProject("sideask-probe", "已经写好的正文。");
  const paired = [];
  // The page's window-manager function; it records how many saves had landed when it ran.
  runtime.context.arrangeWindowAssistantSplit = async (name) => { paired.push({ name, saves: runtime.context.persistedStatuses.length }); return true; };
  const ask = () => runtime.context.window.AISystem6QuickDraft.askClioTalk();
  const idle = runtime.context.persistedStatuses.length;
  test.assert(await ask() === true && paired.length === 1 && paired[0].name === "quickDraft", "asking pairs ClioTalk with Quick Draft");
  test.assert(runtime.context.persistedStatuses.length === idle, "with nothing pending it saves nothing, so no blank draft revision is manufactured");
  runtime.context.saveQuickDraft({ workspace: { body: "刚改过还没存的正文。" } });
  const pending = runtime.context.persistedStatuses.length;
  test.assert(await ask() === true && paired.length === 2 && paired[1].saves === pending + 1,
    "with an edit pending it is saved before the assistant is paired");
  runtime.context.saveQuickDraft({ workspace: { body: "又改了，这次存不下来。" } });
  runtime.context.persistSucceeds = false;
  test.assert(await ask() === false && paired.length === 2, "an edit that cannot be saved stops the pairing");
}

test.finish();
