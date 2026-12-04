import vm from "node:vm";
import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { compileDeskStubbedIife } from "../helpers/esm-desk-host.mjs";

const test = createFeatureTest("theme-lab-authoring");
const windowManager = read("app/core/window-manager.js");
const windowRegistrySource = read("app/core/window-registry.js");
const source = read("app/features/theme-authoring.js");

const iconWindow = {};
vm.runInNewContext(await compileDeskStubbedIife(["app/core/desk-globals.ts", "app/core/system-icons.ts"]), { window: iconWindow });
test.assert(Object.isFrozen(iconWindow.AISystem6SystemIcons) && Object.isFrozen(iconWindow.AISystem6SystemIcons.ids), "the system icon painter exposes a read-only id list");
test.assert(iconWindow.AISystem6SystemIcons.ids.includes("trashFull") && iconWindow.AISystem6SystemIcons.ids.includes("controlStrip"), "the shared icon id list includes late canonical painters");

// Theme Lab is run, not read. Its window is TypeScript in the lazy islands
// bundle; theme-lab.js installs it when the lazy module loads, after its
// loader has brought the Preact runtime and the bundle in. The desk boots, the
// module loads through its own loader, and the contract reads what the real
// shell built instead of a recorded createWindow() call.
const app = await createAppBoot();
await app.settleBoot();
await app.run("AISystem6LazyLoader.ensureThemeLabModule()");

const built = app.run(`(() => {
  const win = document.querySelector('[data-window="themeLab"]');
  return {
    windowName: win?.dataset.window || "",
    labelledBy: win?.getAttribute("aria-labelledby") || "",
    paneHtml: win?.querySelector(".theme-lab-pane")?.innerHTML || "",
    title: win?.querySelector(".title-bar h2")?.textContent || "",
  };
})()`);
test.assert(built.windowName === "themeLab", "Theme Lab builds its own window instead of riding in index.html");
test.assert(built.labelledBy === "theme-lab-title", "the built window keeps the heading id its aria-labelledby and contracts refer to");
test.assert(built.paneHtml.length > 20000, "the specimen markup travels with the module, not the boot payload");
test.assert(/theme-lab-tab-tokens/.test(built.paneHtml), "the token tab specimen survived the move");

const internals = app.run("window.AISystem6ThemeLabInternals");
test.assert(internals && Object.isFrozen(internals), "Theme Lab exposes a frozen pure authoring kernel");

function style(declarations) {
  const entries = Object.entries(declarations);
  return {
    length: entries.length,
    item: (index) => entries[index]?.[0] || "",
    getPropertyValue: (name) => declarations[name] || "",
  };
}

function rule(selectorText, declarations) {
  return { selectorText, style: style(declarations) };
}

const sheets = [{
  href: "http://127.0.0.1:4173/styles.bundle.css",
  cssRules: [
    rule(":root", {
      "--surface": "white",
      "--shared-only": "classic",
    }),
    rule('html[data-theme="aqua"], body[data-theme="aqua"]', {
      "--surface": "blue",
      "--aqua-only": "aqua",
    }),
    rule('html[data-theme="snow-leopard"], body[data-theme="snow-leopard"]', {
      "--surface": "silver",
    }),
    rule("body.use-liquid-glass", {
      "--disabled-fg": "global-gray",
      "--empty-note-margin": "10px auto",
    }),
    rule("body.use-liquid-glass .menu-popover button", {
      "--disabled-fg": "menu-gray",
    }),
    rule("body.use-liquid-glass .reader-content > .empty-folder-note", {
      "--empty-note-margin": "32px auto 0",
    }),
    rule("body.use-liquid-glass .review-desk-empty-note", {
      "--empty-note-margin": "22px auto",
    }),
    {
      conditionText: "(max-width: 600px)",
      cssRules: [rule("body.use-liquid-glass", { "--surface": "mobile-glass" })],
    },
  ],
}];

const index = internals.buildTokenIndexFromStyleSheets(sheets);
test.assert(index.eras.get("liquid-glass").get("--disabled-fg").value === "global-gray", "a contextual menu token cannot overwrite the editable era root");
test.assert(index.contextual.filter((entry) => entry.name === "--empty-note-margin").length === 2, "same-name contextual recipes remain separate entries");
test.assert(index.conditional.length === 1 && index.conditional[0].conditions[0] === "(max-width: 600px)", "conditional root refinements retain their condition and stay outside the editable root map");
test.assert(index.contextual.every((entry) => entry.selector && entry.file && entry.contextual), "contextual entries retain selector, file, and scope provenance");

const aqua = { id: "aqua" };
const snow = { id: "snow-leopard" };
const snowRows = internals.tokenRowsForIndex(snow, index, [aqua, snow]);
const surface = snowRows.find((row) => row.key === "global:--surface");
const aquaOnly = snowRows.find((row) => row.key === "global:--aqua-only");
test.assert(surface?.baseValue === "blue" && surface.eraValue === "silver" && surface.overridden, "recipeBase is the comparison baseline for a child-era delta");
test.assert(aquaOnly?.eraValue === "aqua" && !aquaOnly.overridden, "a child era reports parent recipe tokens as inherited");

const liquidRows = internals.tokenRowsForIndex({ id: "liquid-glass" }, index, [{ id: "liquid-glass" }]);
const globalDisabled = liquidRows.find((row) => row.key === "global:--disabled-fg");
const menuDisabled = liquidRows.find((row) => row.name === "--disabled-fg" && row.contextual);
test.assert(globalDisabled?.editable === true && globalDisabled.eraValue === "global-gray", "an exact era root remains editable");
test.assert(menuDisabled?.editable === false && menuDisabled.eraValue === "menu-gray", "a contextual token is present but read-only");

test.assert(!source.includes("const ERA_ART") && !source.includes("const ERA_TOKEN_HOME") && !source.includes("const ICON_SET"), "Theme Lab has no private appearance or icon registries");
test.assert(!source.includes("data-theme-lab-new-build"), "the broken new-appearance form is gone");
test.assertIncludes(read("app/features/theme-authoring.js"), "tokenHome", "editable global rows expose the live computed value beside their declaration");

// Closing the window restores the committed Appearance through the one
// application boundary. The stub replaces the registry (the one place
// applyTheme hands the change to); cleanup() and the app's own applyTheme are
// the real functions the window manager calls.
app.run(`
  window.__restoredTheme = null;
  window.AISystem6Theme = {
    DEFAULT_THEME_ID: "classic",
    getCommittedTheme: () => "classic",
    getCurrentTheme: () => "aqua",
    themes: [],
    applyTheme: (id, options) => { window.__restoredTheme = { id, options }; return { id }; },
  };
  window.AISystem6ThemeLab.cleanup();
`);
const restoredTheme = app.run("window.__restoredTheme");
test.assert(restoredTheme?.id === "classic", "Theme Lab cleanup restores the committed Appearance");
test.assert(restoredTheme?.options?.commit === false && restoredTheme?.options?.persist === false && restoredTheme?.options?.saveDesk === false, "cleanup restoration is a non-persisting preview transition");
test.assertIncludes(windowManager, 'if (name === "themeLab") window.AISystem6ThemeLab?.cleanup?.()', "programmatic Theme Lab close restores the committed Appearance before hiding");
test.assertIncludes(windowRegistrySource, 'attach: () => window.AISystem6ThemeLab?.restore?.()', "working-session restore enters through the Theme Lab restore boundary");

// The icon inventory draws its tiles through one view: priority objects are
// buttons that open the inspector, every other id is a figure.
{
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run('window.AISystem6WindowManager.openWindow("themeLab")');
  for (let turn = 0; turn < 300; turn += 1) await Promise.resolve();
  test.assert(
    vmw.run('window.AISystem6WindowManager.getWindow("themeLab").querySelectorAll(".theme-lab-icon-tile").length') >= 60
      && vmw.run('window.AISystem6WindowManager.getWindow("themeLab").querySelectorAll(".theme-lab-icon-tile.is-selectable").length') >= 3
      && vmw.run('Array.from(window.AISystem6WindowManager.getWindow("themeLab").querySelectorAll(".theme-lab-icon-tile.is-selectable")).every((tile) => tile.tagName === "BUTTON" && !!tile.dataset.themeLabInspect && !!tile.getAttribute("aria-label"))')
      && vmw.run('Array.from(window.AISystem6WindowManager.getWindow("themeLab").querySelectorAll(".theme-lab-icon-tile:not(.is-selectable)")).every((tile) => tile.getAttribute("role") === "figure" && !!tile.getAttribute("aria-label"))'),
    "Theme Lab's icon inventory draws selectable buttons and figures with labels",
  );
}

test.finish();
