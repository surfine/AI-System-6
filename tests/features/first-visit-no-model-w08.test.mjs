// Unified spec (2026-10-10) W08 contract: a brand-new visitor with no model
// connected is a first-class desk state. The scripted first-visit welcome
// leads before any model gate (its copy needs no model), the no-model copy
// exists but does not lead, and the desk's basic tools — reading surfaces and
// clipping — stay registered and callable. Real registries, not source
// strings: the command registry, the action-handler map and the admitted
// window records come from the booted app's own lookups.
import "../helpers/desk-source.mjs"; // first: it and the harness import each other
import { createAppBoot } from "../helpers/app-boot.mjs";
import { bootAboutDesk } from "../helpers/about-desk-vm.mjs";
import { createFeatureTest, read, windowRegistryRecords } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("first-visit-no-model-w08");

const boot = await createAppBoot();
const ctx = boot.context;

// Sanity: the harness loaded the real app, not a husk.
const handlers = ctx.AISystem6Actions.getApplicationActionHandlers();
test.assert(Object.keys(handlers).length > 150,
  `the real action registry booted (${Object.keys(handlers).length} handlers)`);

// The fresh desk IS the visitor state: no cloud model active.
test.assert(!ctx.cloudConfig?.active,
  "the boot state is a desk with no cloud model active");

// The first visit leads with About's four doors, none of which needs a model:
// picking a Mac and keeping a line are local, the film is a frame, and the
// finished-disk shelf is bundled content. The only door that asks a model
// ("let Clio ask me three questions") is grey with its reason when none is
// connected, and the first face never mentions one.
{
  // Keep a line on the first face with no model connected: the follow-up that asks a model is
  // grey with its reason (balloon key and visible sentence), not a button that fails when pressed.
  const desk = await bootAboutDesk();
  await desk.open({ face: "first" });
  const field = desk.one("textarea.about-line");
  field.value = "a line of my own";
  field.dispatchEvent(new desk.vm.context.Event("input", { bubbles: true }));
  await desk.clickAndSettle(desk.buttonByLabel("about_door_line_keep"));
  const ask = desk.buttonByLabel("about_result_line_ask");
  test.assert(!!ask && ask.disabled === true, "the one model-backed follow-up is grey when no model is connected");
  test.assert(ask.dataset.balloonHelpDisabled === "about_door_ask_no_model", "and its balloon names the reason");
  test.assert(desk.all(".about-fine").some((row) => row.textContent === desk.tr("about_door_ask_no_model")), "and the reason is printed beside it instead of failing");
}
for (const locale of ["zh", "en"]) {
  const localized = read(`app/data/translations-${locale}.js`);
  for (const key of ["about_first_tagline", "about_door_mac_body", "about_door_line_body", "about_door_film_body", "about_door_disk_body"]) {
    const line = localized.split("\n").find((row) => row.includes(`${key}: "`)) || "";
    const copy = (line.match(/: "(.*)"/) || [])[1] || "";
    test.assert(copy.length > 8 && !/connect|连接|model|模型/i.test(copy),
      `the ${locale} first-visit copy ${key} needs no model (${copy.slice(0, 40)}…)`);
  }
}

// Basic tools are registered where dispatch actually looks: the command
// registry and the application handler map. Clipping and reading must not
// sit behind a model connection.
const commandRegistry = ctx.getApplicationCommandRegistry();
test.assert(typeof commandRegistry?.get === "function",
  "the command registry exposes real lookups");
for (const actionId of ["open-teachtext", "reader-clip-translate"]) {
  const entry = commandRegistry.get(actionId);
  test.assert(!!entry && typeof entry.handler === "function",
    `the basic tool ${actionId} is registered and callable without a model`);
}
for (const actionId of ["scrapbook-clip-picture", "clip-teachtext-selection", "clip-last-reply"]) {
  const entry = handlers[actionId];
  test.assert(typeof entry === "function",
    `the basic tool ${actionId} is registered and callable without a model`);
}

// The reading surface is an admitted window: a visitor's desk knows TeachText
// as a real application target.
const admitted = windowRegistryRecords();
test.assert(!!admitted.teachText || Object.values(admitted).some((record) => JSON.stringify(record).includes("teachText")),
  "TeachText is an admitted window on the visitor's desk");

test.finish();
