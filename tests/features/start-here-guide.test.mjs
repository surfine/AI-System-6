// A true first launch opens About on its "First time here" face: four equal
// doors (pick a Mac, write one line, watch the film, read a finished disk),
// not a wizard and not a mounted Welcome Floppy. Resumable work always wins;
// any door, or an ordinary ClioTalk exchange, completes the introduction;
// Replay Introduction reopens the same face and never resets completion.
// (DESIGN.md, 2026-10-16.)

import "../helpers/desk-source.mjs"; // first: it and the harness import each other
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { bootAboutDesk } from "../helpers/about-desk-vm.mjs";

const test = createFeatureTest("start-here-guide");
const appJs = read("app.js");
const actions = read("app/core/actions.js");
const boot = read("app/core/boot.js");
const desktopRuntime = read("app/core/desktop-runtime.js");
const guide = read("app/features/writer-guide.js");
const html = read("index.html");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");
const windowManager = read("app/core/window-manager.js");
const workingSession = read("app/core/working-session.js");
const persistence = read("app/core/persistence-status.js");
const chatMessages = read("app/core/chat-messages.js");

// --- First launch routing -------------------------------------------------

test.assertMatches(
  desktopRuntime,
  /function openStartupItems\(\) \{\s*\n\s*if \(!clioOnboardingCompleted\) \{[\s\S]*?setWorkspaceProfile\(workspaceProfileDesktop, \{ persist: false \}\);/,
  "first launch stays on the ordinary Desktop profile without persisting it"
);
test.assertMatches(
  desktopRuntime,
  /if \(aboutStartup\.show === true \|\| \(aboutStartup\.show === null && !clioOnboardingCompleted\)\) \{[\s\S]{0,400}?return window\.AISystem6WriterGuide\.openAboutFirstTime\(\{ startup: true \}\);/,
  "a true first launch, or a writer who asked for it, opens About's first-time face and nothing else"
);
test.assertMatches(
  desktopRuntime,
  /!clioOnboardingCompleted && aboutStartup\.show === null && aboutStartup\.shows >= 2\) \{\s*\n\s*window\.AISystem6WriterGuide\.completeClioOnboarding\("seen-twice"\)/,
  "someone who closed the doors twice is not shown them a third time"
);
// Someone who wrote a paragraph is not on first launch, whatever the flag
// says. The restored Working Session always wins over onboarding.
test.assertMatches(
  boot,
  /const resumedWorkingSession = !writerMode[\s\S]*if \(!clioOnboardingCompleted && !resumedWorkingSession\) \{[\s\S]*?openStartupItems\(\)/,
  "resumable work is never dropped for onboarding"
);
test.assertNotIncludes(guide, "openFirstRunClioTalk", "ClioTalk is no longer the front door");
test.assertMatches(guide, /async function openAboutFirstTime\(\{ startup = false \} = \{\}\) \{\s*\n\s*await (?:window\.AISystem6LazyLoader\.)?ensureAboutModule\(\);\s*\n\s*return window\.AISystem6About\.open\(\{ face: "first", startup \}\);/, "the front door is About's first-time face, loaded on demand");

// --- The doors ------------------------------------------------------------

for (const door of ["mac", "line", "film", "disk"]) {
  test.assertIncludes(en, `about_door_${door}:`, `English copy names the ${door} door`);
  test.assertIncludes(zh, `about_door_${door}:`, `Chinese copy names the ${door} door`);
}
test.assertNotIncludes(en, "Tell me what you are working on", "charter: desktop first copy never asks what the user is working on");
test.assertNotIncludes(zh, "告诉我你正在做什么", "charter: desktop 首句文案不以询问对方在做什么开场");
// --- ClioTalk keeps its ordinary welcome ------------------------------------

test.assertMatches(
  chatMessages,
  /const welcomeKey = providerResolving\s*\n\s*\? "clio_provider_resolving_message"\s*\n\s*: !modelReady\s*\n\s*\? "clio_model_required_message"/,
  "ClioTalk opens with its ordinary welcome; there is no first-run greeting"
);
for (const key of ["clio_first_welcome_message:", "clio_starter_idea:", "clio_starter_explore:"]) {
  test.assertNotIncludes(en, key, `retired first-run copy ${key} is gone from English`);
  test.assertNotIncludes(zh, key, `retired first-run copy ${key} is gone from Chinese`);
}
test.assertIncludes(chatMessages, '"clio_shared_quota_spent"', "a spent shared budget still says so in the ordinary welcome");

// --- Completion and migration ----------------------------------------------

test.assertMatches(
  chatMessages,
  /requiresDurableChatFile\s*\n\s*&& typeof window\.AISystem6WriterGuide\?\.isClioIntroductionActive === "function"\s*\n\s*&& window\.AISystem6WriterGuide\.isClioIntroductionActive\(\)\s*\n\s*\) \{\s*\n\s*void window\.AISystem6WriterGuide\.completeClioOnboarding\("first-chat"\);/,
  "sending the first durable Chat message completes onboarding; Temporary Chat and SideAsk do not"
);
test.assertIncludes(actions, '"skip-clio-introduction": () => wg.completeClioOnboarding("skipped")', "explicitly skipping completes onboarding");
test.assertIncludes(windowManager, 'if (name === "about") await window.AISystem6About?.closing?.();', "closing About lets it tear the film down and count a dismissed first face");
test.assertMatches(
  guide,
  /async function completeClioOnboarding\(reason = "completed"\)[\s\S]*?assignClioOnboardingCompleted\(\s*true\);[\s\S]*?await saveWG\(\);/,
  "completion is persisted through the ordinary settings record"
);
test.assertNotIncludes(guide, "clioOnboardingCompleted = false", "nothing resets the persisted completion flag");
test.assertNotIncludes(guide, "localStorage", "onboarding state lives in the settings record, not a parallel store");

// Legacy migration: the old guideSeen flag is a read-only source, meaningful
// existing work counts as completed, and saves write only the new field.
test.assertMatches(
  persistence,
  /assignClioOnboardingCompleted\(\s*typeof settings\.clioOnboardingCompleted === "boolean"\s*\n\s*\? settings\.clioOnboardingCompleted\s*\n\s*: guideSeen\);/,
  "legacy guideSeen users are migrated without a second onboarding"
);
test.assertMatches(
  persistence,
  /function hasMeaningfulClioOnboardingWork\(\)[\s\S]*?chatFiles\.some[\s\S]*?questionSheet/,
  "existing real work marks onboarding as completed"
);
test.assertMatches(persistence, /^\s*clioOnboardingCompleted,$/m, "saves persist the new completion field");
test.assertNotMatches(persistence, /^\s*guideSeen,$/m, "saves no longer write the legacy guideSeen field");

// --- Replay Introduction -----------------------------------------------------

test.assertIncludes(actions, '"replay-clio-introduction": () => wg.openAboutFirstTime()', "the replay action reopens About's first-time face");
test.assertIncludes(actions, 'registerCommand?.("replay-clio-introduction"', "replay is a registered command available everywhere");
test.assert(
  html.split('data-action="replay-clio-introduction"').length - 1 >= 2,
  "the Apple menu's Help submenu and Control Panel share the one replay action (the Help Folder no longer repeats it)"
);
test.assertMatches(html, /apple-menu-popover[\s\S]{0,2400}data-i18n="help"[\s\S]{0,600}data-action="replay-clio-introduction"/, "Replay Introduction lives in the Apple menu's Help submenu");

// --- The Welcome Floppy is gone ---------------------------------------------

test.assertNotIncludes(html, 'data-window="welcomeDisk"', "no Welcome Floppy window remains in the markup");
test.assertNotIncludes(html, 'data-window="guide"', "no Read Me guide window remains in the markup");
test.assertNotIncludes(windowManager, "welcomeDisk", "the window manager no longer special-cases the Welcome Floppy");
test.assertIncludes(workingSession, 'new Set(["about", "saveChat"])', "the Working Session exclusion list no longer carries guide windows");
test.assertNotIncludes(appJs, "welcomeDisk", "no desktop object mounts a Welcome Floppy");
for (const key of ["welcome_floppy:", "welcome_read_me:", "welcome_ai_setup:", "guide_welcome_heading:"]) {
  test.assertNotIncludes(en, key, `dead English copy ${key} is removed`);
  test.assertNotIncludes(zh, key, `dead Chinese copy ${key} is removed`);
}

// --- Discovery surfaces the floppy used to carry ------------------------------

test.assertIncludes(actions, '"play-teaser-demo": playWelcomeTour', "the deterministic 30-second tour keeps its entrypoint");
test.assertIncludes(read("app/data/system-dictionary.js"), 'id: "install-web-app"', "iPhone install instructions live in System Help");
test.assertIncludes(read("app/data/system-dictionary.js"), 'id: "quick-tour"', "System Help keeps a door to the quick introduction");

// --- The doors and the first face: the booted About window --------------------------------

const desk = await bootAboutDesk();
const { page, tr } = desk;
page(`
  window.__reasons = [];
  window.__order = [];
  window.__saves = 0;
  var __realComplete = AISystem6WriterGuide.completeClioOnboarding;
  AISystem6WriterGuide = { ...AISystem6WriterGuide, completeClioOnboarding: async (reason) => { window.__reasons.push(reason); window.__order.push("complete:" + reason); return __realComplete(reason); } };
  var __realSave = AISystem6DeskState.saveDeskState;
  AISystem6DeskState = { ...AISystem6DeskState, saveDeskState: (...a) => { window.__saves += 1; return __realSave(...a); } };
  var __realHandle = AISystem6Actions.handleAction;
  AISystem6Actions = { ...AISystem6Actions, handleAction: async (id, ...rest) => { window.__order.push("action:" + id); return undefined; } };
  window.__submits = 0;
  var __realSubmit = typeof submitUserText === "function" ? submitUserText : null;
  submitUserText = (...a) => { window.__submits += 1; return __realSubmit?.(...a); };
`);
const reasons = () => page("window.__reasons.splice(0)");
const order = () => page("window.__order.splice(0)");
const door = (id) => desk.one(`[data-about-door="${id}"]`);
const firstFace = async () => {
  await page("AISystem6About.closing()");
  page("clioOnboardingCompleted = false; aboutStartup = { show: null, shows: 1 }; window.__reasons.length = 0; window.__order.length = 0; window.__saves = 0;");
  await desk.open({ face: "first" });
};

await firstFace();
for (const id of ["mac", "line", "film", "disk"]) {
  test.assert(!!door(id) && door(id).querySelector(".about-door-title").textContent === tr(`about_door_${id}`), `the ${id} door exists, titled in the writer's language`);
}
test.assert(desk.all("[data-about-door]").length === 4, "there are four equal doors, no wizard steps");
// The first face never leads with provider fields or settings.
{
  const lead = desk.one('[data-about-face="first"]');
  const readable = desk.everything();
  test.assert(!/provider|api[_ ]?key|apiKey|open-control|model_settings/i.test(readable), "the first face never leads with provider fields");
  test.assert(lead.hidden === false, "and the first face is the one showing");
}

// Watch the film: the door counts once play is pressed, not before.
test.assert(reasons().length === 0 && page("clioOnboardingCompleted") === false, "opening the first face completes nothing");
await desk.clickAndSettle(desk.one(".about-film-poster"));
test.assert(JSON.stringify(reasons()) === JSON.stringify(["about-film"]) && page("clioOnboardingCompleted") === true, "pressing play on the first face finishes the film door and the introduction");
test.assert(page("aboutStartup.show") === false && page("window.__saves") >= 1, "and clears Show at startup, saving the desk state");
await firstFace();
await desk.open({ face: "overview" });
await desk.clickAndSettle(desk.one(".about-film-poster"));
test.assert(reasons().length === 0 && page("clioOnboardingCompleted") === false, "playing the film from the book face does not finish any door");

// Read a finished disk: the door finishes first, then opens the same shelf the /go/disks link opens.
await firstFace();
await desk.clickAndSettle(desk.buttonByLabel("about_door_disk_open"));
test.assert(JSON.stringify(order()) === JSON.stringify(["complete:about-disk", "action:open-demo-disks-latest"]), "the disk door completes, then opens the newest demo disks");

// Pick a Mac: choosing an appearance finishes that door and shows the result.
await firstFace();
{
  const cell = desk.all("[data-about-appearance]").find((c) => c.getAttribute("aria-pressed") === "false");
  await desk.clickAndSettle(cell);
  test.assert(JSON.stringify(reasons()) === JSON.stringify(["about-mac"]), "picking a Mac finishes that door");
  test.assert(!!desk.one(".about-door-result") && !desk.one("[data-about-door]"), "and the doors give way to the result");
}

// Write one line: Keep It is grey until there is a line; keeping lands a Note Pad slip and finishes the door.
await firstFace();
{
  const field = desk.one("textarea.about-line");
  const keep = desk.buttonByLabel("about_door_line_keep");
  test.assert(keep.disabled === true, "Keep It is grey while the line is empty");
  page(`window.__slips = []; window.AISystem6LazyLoader = { ...window.AISystem6LazyLoader, ensureTodoDaModule: async () => {} }; window.AISystem6Stickies = { add: (slip) => window.__slips.push(slip) };`);
  field.value = "   ";
  field.dispatchEvent(new desk.vm.context.Event("input"));
  test.assert(keep.disabled === true, "and stays grey for spaces alone");
  field.value = "  the harbour smelled of diesel  ";
  field.dispatchEvent(new desk.vm.context.Event("input"));
  test.assert(keep.disabled === false, "and wakes once there is something in it");
  await desk.clickAndSettle(keep);
  test.assert(JSON.stringify(page("window.__slips")) === JSON.stringify([{ text: "the harbour smelled of diesel" }]), "the kept line lands as a Note Pad slip, as written");
  test.assert(JSON.stringify(reasons()) === JSON.stringify(["about-line"]), "and finishes the line door");
  test.assert(!!desk.one(".about-door-result"), "and the result is shown");
  // Clio only asks: the composer is filled, never sent.
  page("window.__submits = 0; window.__runs = 0; runWritingTask = () => { window.__runs += 1; return Promise.resolve(''); };");
  const reasonKey = "about_door_ask_no_model";
  const ask = desk.buttonByLabel("about_result_line_ask");
  test.assert(ask.disabled === true && ask.dataset.balloonHelpDisabled === reasonKey && desk.all(".about-fine").some((p) => p.textContent === tr(reasonKey)), "without a model the ask button is grey and says why");
  page(`window.AISystem6ProductContext = { snapshot: () => ({ provider: { route: "website" }, quota: { state: "exhausted" } }) }`);
  await desk.open({ face: "first" });
  page("aboutStartup = { show: null, shows: 1 }");
}
{
  // The spent shared budget says so; an available one lets Clio take the line.
  await firstFace();
  page(`window.AISystem6ProductContext = { snapshot: () => ({ provider: { route: "website" }, quota: { state: "exhausted" } }) }`);
  const field = desk.one("textarea.about-line");
  field.value = "second line";
  field.dispatchEvent(new desk.vm.context.Event("input"));
  await desk.clickAndSettle(desk.buttonByLabel("about_door_line_keep"));
  const spent = desk.buttonByLabel("about_result_line_ask");
  test.assert(spent.disabled === true && spent.dataset.balloonHelpDisabled === "about_door_ask_spent", "a spent shared budget greys the button with its own reason");
  page(`window.AISystem6ProductContext = { snapshot: () => ({ provider: { route: "website" }, quota: { state: "ok" } }) }`);
  await desk.open({ face: "first" });
  field.value = "";
  const field2 = desk.one("textarea.about-line");
  field2.value = "third line";
  field2.dispatchEvent(new desk.vm.context.Event("input"));
  await desk.clickAndSettle(desk.buttonByLabel("about_door_line_keep"));
  const ask = desk.buttonByLabel("about_result_line_ask");
  test.assert(ask.disabled === false, "with a model available the button is live");
  page("window.__submits = 0; window.__runs = 0;");
  await desk.clickAndSettle(ask);
  test.assert(page("promptInput.value") === tr("about_door_ask_prompt", "third line"), "Clio fills the composer with the line");
  test.assert(page("window.__submits") === 0 && page("window.__runs") === 0, "and sends nothing on the writer's behalf");
}

// The book keeps the project site, the source link and the film.
await desk.open({ face: "overview" });
test.assert(!!desk.buttonByLabel("about_place_site") && !!desk.buttonByLabel("about_place_source") && !!desk.one("[data-about-film]"), "About keeps the project site, the source code link and the film");

test.finish();
