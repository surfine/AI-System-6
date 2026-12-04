import { admittedApplicationGroup, createFeatureTest, read, windowApp } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("workspace-profile");
// Booted desks here have no IndexedDB; boot's fire-and-forget index rebuild rejects with
// STORAGE_UNAVAILABLE, which a browser only logs.
process.on("unhandledRejection", (reason) => { if (reason?.code !== "STORAGE_UNAVAILABLE") throw reason; });
const profile = read("app/core/workspace-profile.js");
const manifest = read("tooling/runtime-manifest.mjs");
const persistence = read("app/core/persistence-status.js");
const actions = read("app/core/actions.js");
const windows = read("app/core/window-manager.js");
const session = read("app/core/working-session.js");
const app = read("app.js");
const html = read("index.html");
const runtime = read("app/core/desktop-runtime.js");
const wireup = read("app/core/wireup.js");
const rolePolicy = read("app/core/document-role-policy.js");
const multiFinder = read("app/core/multi-finder.js");
const systemIcons = read("app/core/system-icons.js");
const menus = read("app/data/menus.js");
const writingFlow = read("app/features/writing-flow.js");

const teachTextMenusBlock = menus.slice(menus.indexOf("const teachTextMenus"), menus.indexOf("const quickDraftMenus"));
const quickDraftMenusBlock = menus.slice(menus.indexOf("const quickDraftMenus"), menus.indexOf("const clioTalkMenus"));

test.assertIncludes(manifest, '"app/core/workspace-profile.js"', "loads the central profile policy");
test.assertIncludes(profile, 'let workspaceProfile = workspaceProfileWriting', "keeps the existing writing experience as the default");
test.assertMatches(runtime, /if \(!clioOnboardingCompleted\) \{[\s\S]*setWorkspaceProfile\(workspaceProfileDesktop, \{ persist: false \}\)[\s\S]*openAboutFirstTime\(\{ startup: true \}\)/, "opens About's first-time face on the Desktop without changing the legacy profile default");
test.assertIncludes(profile, "applyDeploymentWorkspaceDefault", "derives the first-run public default from existing deployment capabilities");
test.assertMatches(profile, /workspaceProfileWasRestored[\s\S]*public_deployment[\s\S]*workspaceProfileDesktop/, "preserves an explicit user profile before applying the public Desktop default");
// A standalone launch link visits the desk to open the app it names. The visit
// is on screen; the profile the writer chose is what the record keeps, so the
// next session opens their manuscript rather than a desk they never picked.
test.assertIncludes(profile, "workspaceProfileForDeskState", "the desk record asks the profile policy what to store");
test.assertMatches(
  profile,
  /workspaceProfileTransientFrom = options\.transient === true[\s\S]*: "";/,
  "only a launch takeover holds back the stored profile, and an ordinary change clears the visit",
);
test.assertMatches(
  persistence,
  /workspaceProfile: typeof workspaceProfileForDeskState === "function"[\s\S]*workspaceProfileForDeskState\(\)/,
  "the desk record stores the writer's own profile while the launch takeover is on screen",
);
test.assertMatches(
  persistence,
  /assignWorkspaceProfile\(\s*normalizeWorkspaceProfile\(settings\.workspaceProfile\)\);\s*\n\s*assignWorkspaceProfileTransientFrom\(\s*""\);/,
  "a restored profile is never reported through a visit left over from an earlier launch",
);
test.assertIncludes(profile, "workspaceCapabilityStudio", "classifies studio-only surfaces centrally");
test.assertMatches(profile, /workspaceCapabilityForWindow[\s\S]*studioWindowNames/, "owns window classification");
test.assertMatches(profile, /workspaceCapabilityForAction[\s\S]*studioActionNames/, "owns action classification");
test.assertIncludes(profile, "filterWorkspaceItems", "filters existing Finder registries instead of duplicating them");
// Scoped to the classification list: ClioTalk must stay a shared window.
// The file may still name it as a window to open — that is the opposite
// claim, and a whole-file string check could not tell them apart.
test.assertNotMatches(
  profile,
  /const studioWindowNames = new Set\(\[[^\]]*"assistant"/,
  "does not classify ClioTalk as studio-only"
);
test.assertIncludes(persistence, "workspaceProfile,", "stores the profile in the existing settings payload");
test.assertIncludes(persistence, "normalizeWorkspaceProfile(settings.workspaceProfile)", "restores a validated profile");
test.assertIncludes(persistence, 'hasOwnProperty.call(settings, "workspaceProfile")', "distinguishes an existing user choice from a first visit");
test.assertIncludes(actions, "isWorkspaceActionAllowed(action)", "blocks direct actions outside the active profile");
test.assertIncludes(windows, "isWorkspaceWindowAllowed(name)", "blocks direct window opens outside the active profile");
test.assertMatches(profile, /studioActionNames = new Set\(\[[^\]]*"open-rebuild-flow"/, "open-rebuild-flow stays a writing-studio action (Extras is its home)");
test.assertIncludes(actions, 'registerCommand?.("open-rebuild-flow"', "the Extras entry opens the rebuild flow directly inside Writing Studio");
test.assertMatches(windows, /Object\.keys\(availability\)[\s\S]*isWorkspaceActionAllowed/, "projects profile policy into menu availability");
test.assertIncludes(session, "isWorkspaceWindowAllowed(entry.name)", "does not restore hidden-profile windows");
test.assertNotIncludes(profile, "localStorage", "does not create a second settings boundary");
test.assertNotIncludes(html, 'id="workspace-profile"', "Control Panel is not used as the everyday app switcher");
test.assertNotIncludes(html, 'data-action="quit-writing-studio"', "Writing Flow chrome does not duplicate MultiFinder Quit");
test.assertIncludes(html, 'id="finder-writing-studio-toggle"', "Finder single-task desktop has one Writing Studio toggle icon");
test.assertIncludes(menus, 'menuItem("print-current", "print")', "TeachText File menu exposes the shared print action");
test.assertIncludes(html, 'data-workspace-capability="studio"', "studio-only DOM surfaces use the shared visibility marker");
// The root's listed applications now come from the admission table in one
// spread (Quick Draft among them), and the root's own markup keeps Writing
// Studio and ClioTalk after it — the desktop bridge order the profile needs.
test.assertMatches(app, /applicationItems\?\.\("root"\)[\s\S]*writing_studio[\s\S]*assistant_label/, "Applications keeps the table's rows, then Writing Studio and ClioTalk on the desktop bridge");
test.assertMatches(app, /open-writing-studio[\s\S]*workspaceProfiles: \[workspaceProfileDesktop\]/, "Writing Studio launcher appears only on the desktop");
test.assert(admittedApplicationGroup("open-quick-draft") === "root", "Quick Draft is a root Applications item (admitted and listed by the table)");
test.assertNotMatches(profile, /const studioWindowNames = new Set\(\[[^\]]*"quickDraft"/, "Quick Draft is available outside the writing workspace");
test.assertNotMatches(profile, /const studioActionNames = new Set\(\[[^\]]*"open-quick-draft"/, "Quick Draft launches directly from the Desktop profile");
test.assertNotMatches(profile, /const studioActionNames = new Set\(\[[^\]]*"open-image-manager"/, "the Picture Album opens from the Desktop profile, where Joyride files its photographs");
test.assertNotMatches(profile, /const studioWindowNames = new Set\(\[[^\]]*"imageManager"/, "the Picture Album window is shared, not studio-only");
test.assertMatches(html, /desktop-app-icon[\s\S]*data-action="open-quick-draft"[\s\S]*data-system-icon="quickDraft"/, "the Desktop has a direct Quick Draft application icon");
test.assertMatches(app, /function getStaticFinderItems[\s\S]*filterWorkspaceItems/, "existing Finder registries are profile-filtered");
test.assertIncludes(actions, 'registerCommand?.("open-writing-studio"', "Writing Studio launcher uses the central profile transition");
test.assertIncludes(actions, '"exit-writing-studio": exitWritingStudio', "Finder desktop toggle exits through the same central transition");
test.assertMatches(runtime, /workspaceProfile === workspaceProfileDesktop[\s\S]*openWindow\("disk"\)/, "Desktop startup opens Startup Disk");
test.assertNotIncludes(wireup, 'document.getElementById("workspace-profile")', "Control Panel no longer performs everyday profile switching");
test.assertIncludes(profile, "async function openWritingStudio()", "one transition owns entry into the writing route");
test.assertIncludes(profile, "async function exitWritingStudio()", "one transition owns exit back to the Desktop");
test.assertIncludes(profile, "writingStudioOwnedWindowNames", "Writing Studio owns its existing route windows as one application");
test.assertNotMatches(profile, /writingStudioOwnedWindowNames = new Set\(\[[^\]]*"quickDraft"/, "Writing Studio does not own Quick Draft");
test.assertIncludes(multiFinder, 'writingStudio: "Writing Studio"', "MultiFinder recognizes Writing Studio as an application");
test.assertIncludes(multiFinder, 'quickDraft: "Quick Draft"', "MultiFinder labels Quick Draft as its own application");
test.assert(windowApp("quickDraft") === "quickDraft", "the Quick Draft window resolves to the independent application");
test.assertMatches(windows, /mobileFullScreenAppIds\b[^=]*=\s*new Set\(\[[^\]]*"quickDraft"/, "Quick Draft retains a full-screen application shell on phones");
test.assertNotIncludes(teachTextMenusBlock, 'menuItem("open-quick-draft"', "Writing Studio has no Quick Draft entrance");
test.assertNotIncludes(teachTextMenusBlock, 'submenu("quick_draft_label"', "Writing Studio has no hidden Quick Draft command submenu");
test.assertIncludes(quickDraftMenusBlock, 'menuItem("quick-draft-open-writing-studio", "enter_writing_studio")', "Quick Draft owns the one-way entrance into Writing Studio");
test.assertIncludes(multiFinder, "syncWorkspaceDesktopIcon()", "MultiFinder mode hides the Finder-only desktop toggle");
test.assertMatches(profile, /finderSingleTask[\s\S]*exit-writing-studio[\s\S]*open-writing-studio/, "one Finder-only icon changes between enter and exit");
test.assertMatches(windows, /appId === "writingStudio"[\s\S]*exitWritingStudio/, "Quit Writing Studio returns to Desktop instead of closing unrelated apps");
test.assertMatches(app, /writing_studio[\s\S]*iconId: "writingStudio"/, "Applications uses a dedicated Writing Studio icon");
test.assertMatches(systemIcons, /writingStudio:[\s\S]*M7 2h18v10/, "Writing Studio uses a dedicated typewriter silhouette on the shared Classic grid");
test.assertIncludes(actions, '"quit-active-app": () => quitApp(activeAppId)', "the existing right-side MultiFinder owns Writing Studio Quit");
test.assertIncludes(profile, "await openWritingStudioDefaultSurface()", "Writing Studio opens onto the route's current state, never OOBE or ClioTalk");
test.assertIncludes(actions, 'registerCommand?.("open-teachtext"', "TeachText entry follows the active profile");
// Called through the name, not captured: printCurrentTeachTextDocument is a
// lazy-stubbed function, and a bare reference here froze whatever the name
// held while the registry object was being built -- undefined -- so the
// command dispatched nothing at all. See the lazy-action-handlers gate.
test.assertIncludes(actions, '"print-current": () => window.AISystem6CdPrint?.printCurrentTeachTextDocument?.()', "TeachText printing reuses the existing print pipeline");
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  test.assert(
    vmw.run('typeof openDesktopTeachTextWindow === "function"'),
    "Desktop reuses TeachText through a role-aware entry",
  );
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "desk-p", name: "D", documentTabs: [], activeDocumentTabIds: {} });
    activeProjectId = "desk-p";
    isProjectMounted = true;
    workspaceProfile = workspaceProfileDesktop;
    openTeachTextManuscriptWindow({ focus: true });
    upsertDocumentTab("teachText", "scratch_file", { title: "Scratch" });
    renderTeachTextTabs();
  `);
  test.assert(
    vmw.run(`(() => {
      const tabs = getDocumentTabs("teachText");
      const manuscript = tabs.find((tab) => tab.role === "manuscript");
      const scratch = tabs.find((tab) => tab.role === "scratch_file");
      const rail = document.getElementById("teachtext-tabs");
      const labels = [...(rail?.querySelectorAll(".tdi-tab, [data-tdi-tab]") || [])].map((el) => el.textContent);
      return Boolean(manuscript) && Boolean(scratch)
        && labels.some((label) => String(label).includes("Scratch"));
    })()`),
    "Desktop hides manuscript tabs without deleting them",
  );
  test.assert(
    vmw.run(`getDocumentTabs("teachText").some((tab) => tab.role === "scratch_file")`) === true,
    "Desktop reuses existing scratch tabs",
  );
}
test.assertIncludes(rolePolicy, 'scratch_file: ["edit", "save", "saveCopy", "makeDocMap", "clip"]', "Desktop relies on the existing scratch-file capability policy");
test.assertMatches(profile, /studioActionPrefixes = \["ai-", "rebuild-", "review-"\]/, "Desktop blocks writing and review command families without swallowing system OOBE");
// W04 (unified spec): the fixed desktop/writing step scripts became one
// real-progress bridge. The desktop profile's distinguishing mark is now the
// hidden model ledger element (bootLocalModelEl), not a separate step array.
test.assertMatches(runtime, /bootLocalModelEl\?\.classList\.toggle\("is-hidden", desktopProfile\)/, "Desktop reuses the boot sequence without the writing/model ledger steps");
test.assert(!/desktopProfile \? \[/.test(runtime), "no per-profile fixed step arrays remain");
test.assertIncludes(runtime, 'bootLocalModelEl?.classList.toggle("is-hidden", desktopProfile)', "Desktop hides the model boot ledger");
test.assertNotIncludes(html, 'id="apple-running-apps"', "Apple menu does not duplicate the existing right-side MultiFinder");
test.assertNotIncludes(multiFinder, "renderAppleRunningApps", "only the original MultiFinder owns the running-app list");
test.assertIncludes(profile, '"about_finder"', "Desktop switches the existing About window to Finder copy");
test.assertIncludes(read("app/windows/windows/system-status/window.ts"), 'workspaceProfile === workspaceProfileDesktop ? "workspace_desktop" : "workspace_writing"', "System Status names the active profile");
test.assertIncludes(html, 'data-drag-type="mounted-disk"', "the mounted File Floppy exposes the existing drag contract");
test.assertMatches(read("app/core/finder-drag.js"), /data\.type === "mounted-disk"[\s\S]*ejectTextDisk\(\)/, "dragging the whole File Floppy to Trash reuses Eject (the Trash drop handler lives in finder-drag.js)");

// --- Fresh-project stop-1 focus + no standing conflict ---------------------
//
// A stranger-walk on a fresh profile hit a P0 trio at route stop 1:
//   A. clicking Question Sheet also opened TeachText, which took focus and
//      fully covered it;
//   B. the desk-record conflict fence immediately false-fired against that
//      self-spawned TeachText window;
//   C. typing into the Question Sheet lost the keystrokes when TeachText
//      re-fronted itself.
// Root cause: getFlowProgress's "check" step read `claimResultsEl.innerHTML
// .length > 100` as a stand-in for "a fact check has run" — true from a
// project's very first pipeline render, because the *empty-state placeholder
// markup itself* is over 100 characters once its localized copy grew past a
// short line. `renderPipeline()` persists that miscomputed state onto
// `project.flowState.check` on every render, so any fresh project with
// non-empty Question Sheet text got permanently misread as "under review".
// `writingStudioDefaultEntry()` then routed re-entry to Review Desk, whose
// entry branch opened TeachText right after it with neither call awaited —
// two unawaited opens racing for focus, decided by whichever's lazy module
// happened to resolve last.
test.assertNotIncludes(
  writingFlow,
  "claimResultsEl.innerHTML.length > 100",
  "the review-progress check does not treat DOM markup length as a proxy for real fact-check content"
);
test.assertMatches(
  writingFlow,
  /states\.check = claimResultsHaveContent \|\| project\.flowState\?\.check === true;/,
  "the check step reads whether the panel holds a real, non-placeholder result"
);
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  test.assert(
    vmw.run(`["enterWriterMode","leaveWriterMode","isClioIntroductionActive","completeClioOnboarding","openAboutFirstTime","useThisWindowForClio","openModelSettings"].every((name) => typeof window.AISystem6WriterGuide?.[name] === "function")`),
    "the eager Writer Guide namespace carries every entry the desk, boot and menus call",
  );
  await vmw.run('openReviewDesk("style")');
  for (let turn = 0; turn < 80; turn += 1) await Promise.resolve();
  test.assert(
    vmw.run('!!window.AISystem6WindowManager.getWindow("reviewDesk") && typeof openReviewDesk === "function"'),
    "opening Review Desk is awaited by its own function, so a caller opening a companion window right after cannot race it",
  );
}
test.assertMatches(
  profile,
  /await openReviewDesk\("style"\);\s*\n\s*await window.AISystem6WindowManager.openWindow\("teachText", \{ skipFocus: true \}\);/,
  "entering Writing Studio into a reviewing project opens the manuscript beside Review Desk without letting it steal focus"
);


// --- Quick Draft's two doors across the profile line ---------------------------
// Enabling MultiFinder from Quick Draft keeps Quick Draft its own running
// application, and entering Writing Studio from it first lets the pending draft
// reach disk.
{
  const { createDraftDeskVm } = await import("../helpers/draft-desk-vm.mjs");
  const runtime = await createDraftDeskVm();
  runtime.addProject("multifinder-probe", "要保存的正文。");
  const finderCalls = [];
  const running = [];
  // Page functions (multi-finder.js): the switch itself, and the running-app list.
  runtime.context.setFinderEnvironment = async (name, options) => { finderCalls.push([name, options]); return finderCalls.switchOk !== false; };
  runtime.context.ensureRunningApp = (appId, windowName) => { running.push([appId, windowName]); };
  const status = runtime.controls.get("quick-draft-status");
  test.assert(await runtime.context.window.switchToMultiFinder() === true, "switching to MultiFinder from Quick Draft succeeds");
  test.assert(finderCalls.length === 1 && finderCalls[0][0] === "multifinder", "it switches the Finder environment to MultiFinder");
  test.assert(JSON.stringify(running) === '[["quickDraft","quickDraft"]]', "Quick Draft preserves its own identity when enabling MultiFinder");
  test.assert(status.textContent === "quick_draft_multifinder_done", "and says it is done");
  running.length = 0;
  finderCalls.switchOk = false;
  test.assert(await runtime.context.window.switchToMultiFinder() === false && running.length === 0,
    "a switch the Finder refuses does not register Quick Draft as running");
  runtime.context.persistSucceeds = false;
  finderCalls.length = 0;
  finderCalls.switchOk = true;
  test.assert(await runtime.context.window.switchToMultiFinder() === false && finderCalls.length === 0,
    "a draft that cannot be saved stops the switch before it starts");
}
{
  const { createQuickDraftMenuDesk } = await import("../helpers/quick-draft-menu-desk.mjs");
  const desk = await createQuickDraftMenuDesk();
  desk.seedDraft("要带进写作室的正文。");
  // The desk's one write door answers as the test says; the transition itself
  // is the real one, read back as the profile the desk is left in.
  desk.run(`globalThis.__trail = []; globalThis.__saveOk = true;
    saveDeskState = async () => { __trail.push("save"); return __saveOk; };`);
  test.assert(desk.run("workspaceProfile") === "desktop", "the desk starts on the Desktop profile");
  // An edit that has not been saved yet.
  desk.run(`saveQuickDraft({ workspace: { body: "刚改过还没存的正文。" } });`);
  const entered = await desk.dispatch("quick-draft-open-writing-studio");
  test.assert(entered.ok && desk.run(`__trail[0]`) === "save" && desk.run("workspaceProfile") === "writing",
    "entering Writing Studio flushes pending Quick Draft changes first, then opens it");
  desk.run(`__trail.length = 0; __saveOk = false; workspaceProfile = "desktop";`);
  desk.run(`saveQuickDraft({ workspace: { body: "又改了一次，这次存不下来。" } });`);
  await desk.dispatch("quick-draft-open-writing-studio");
  test.assert(JSON.stringify(desk.run(`__trail`)) === '["save"]' && desk.run("workspaceProfile") === "desktop",
    "a draft that cannot be saved keeps the writer where they are instead of entering Writing Studio");
  test.assert(desk.run(`document.getElementById("quick-draft-status").textContent`) === desk.run(`tr("quick_draft_save_failed")`),
    "and says why");
}

test.finish();
