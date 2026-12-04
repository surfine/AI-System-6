// Classic LTS frame contract (owner ruling 2026-11-22,
// internal/plans/CLIO-UNIFY-WORKLINE-2026-11-22.md W3). clio.css is the single
// source for the four Classic eras; tooling/clio-contract/contract.json is its
// contract at one commit (tooling/sync-clio-contract.mjs). This app keeps its own
// CSS, so what is checked here is the seam both sides share: the window frame's
// role classes. Every frame role the desk uses -- in index.html's windows and in
// the P3 TypeScript windows' selectors -- is clio's (name or alias) or listed below
// as the app's own with its reason. The list may only shrink: an entry nothing uses
// any more fails, so a rename that closes a gap also deletes its row.
import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { readSource } from "../helpers/desk-source.mjs";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { createFeatureTest, read, root } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("clio-frame-contract");
const readRepo = (path) => readSource(join(root, path), "utf8");
const contract = JSON.parse(read("tooling/clio-contract/contract.json"));

// The vendored file is what clio.css says at that commit (SKIP without a checkout).
const check = execFileSync(process.execPath, [join(root, "tooling/sync-clio-contract.mjs"), "--check"], { encoding: "utf8" }).trim();
test.assert(/^(OK|SKIP) /.test(check), `tooling/clio-contract/contract.json is clio.css's own (${check.split(" ").slice(0, 2).join(" ")})`);
test.assert(/^[0-9a-f]{40}$/.test(contract.source?.commit || ""), "the contract records the clio.css commit it was taken from");
test.assert(contract.eras?.length === 4, "the contract covers the four Classic eras");
const registry = read("app/core/theme-registry.js");
for (const era of contract.eras) {
  test.assert(registry.includes(`"${era.app}"`), `clio's ${era.clio} is the app's ${era.app} appearance (theme-registry.js)`);
  test.assert(Object.keys(contract.tokens?.[era.clio] || {}).length > 100, `the contract carries ${era.clio}'s measured tokens`);
}

// The frame's roles, by the names this app gives them.
const ROLES = ["window", "title-bar", "close-box", "resize-box", "shade-box", "minimize-box", "grow-box", "details-bar", "window-pane"];

// clio's names for the window component, aliases included.
const windowComponent = contract.components.find((c) => c.id === "window");
const clioClasses = new Set();
for (const selector of [...windowComponent.selectors, ...Object.values(windowComponent.aliases).flat()]) {
  for (const m of selector.matchAll(/\.([a-z][\w-]*)/g)) clioClasses.add(m[1]);
}

// The app's own frame roles, each with why clio has no name for it.
const APP_OWNED = {
  "minimize-box": "a Mac OS X box; the Classic eras have none (clio.wasm's, not clio.css's)",
  "grow-box": "clio draws the size box as the scroll bars' corner (.clio-sb-corner), not as a frame part",
};

function rolesIn(classList) {
  return classList.split(/\s+/).filter((name) => ROLES.includes(name));
}

const used = new Set();
const html = read("index.html");
for (const m of html.matchAll(/class="([^"]*)"/g)) for (const role of rolesIn(m[1])) used.add(role);

// The classic desk builds or queries some frame parts in script (the boxes a
// data-standard-controls title bar gets, the size box): selectors and class names
// in app/ (not vendor/, not the generated island bundles).
(function walkJs(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { if (name !== "vendor" && name !== "islands") walkJs(path); continue; }
    if (!/\.(js|ts)$/.test(name)) continue;
    // A desk .ts module is read by its module (.js) name: its module text.
    for (const m of read(path.slice(join(root, "apps/desktop").length + 1).replace(/\.ts$/, ".js")).matchAll(/["'`]([^"'`\n]{1,200})["'`]/g)) {
      if (ROLES.includes(m[1].trim())) used.add(m[1].trim());
      for (const c of m[1].matchAll(/\.([a-z][\w-]*)/g)) if (ROLES.includes(c[1])) used.add(c[1]);
    }
  }
})(join(root, "apps/desktop/app"));

// P3 windows moved into TypeScript query the classic frame they mount into.
const sources = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.tsx?$/.test(name)) sources.push(path);
  }
})(join(root, "apps/desktop/app/windows"));
const queried = new Set();
for (const path of sources) {
  const text = read(path.slice(root.length + 1));
  for (const m of text.matchAll(/["'`]([^"'`]*\.(?:title-bar|close-box|resize-box|shade-box|details-bar|window-pane)[^"'`]*)["'`]/g)) {
    for (const c of m[1].matchAll(/\.([a-z][\w-]*)/g)) if (ROLES.includes(c[1])) { used.add(c[1]); queried.add(c[1]); }
  }
}

for (const role of [...used].sort()) {
  test.assert(clioClasses.has(role) || role in APP_OWNED,
    `frame role .${role} is clio's (window component) or listed as the app's own`);
}
for (const role of Object.keys(APP_OWNED)) {
  test.assert(used.has(role), `.${role} is still used, so its row in APP_OWNED stays (delete the row once nothing uses it)`);
  test.assert(!clioClasses.has(role), `.${role} is not clio's yet (if clio names it, delete the row)`);
}
test.assert(queried.has("title-bar"), "the P3 windows' frame selectors were found (the scan reads apps/desktop/app/windows)");

// W5 (owner ruling 1, 2026-11-22): the values. For each Classic era, the app's
// token that plays a clio token's part must equal the contract, or be listed in
// DIVERGES with why. The app's value is read where the cascade would take it:
// the era's blocks in load order, the last that declares the token winning (the
// blocks below are equal in weight, so order decides). A listed row whose values
// have come to agree fails, so the list only shrinks.
const css = (file) => read(`styles/${file}`).replace(/\/\*[\s\S]*?\*\//g, "");
function declared(file, selector, token) {
  let value = null;
  const text = css(file);
  // Top-level rules only: an @media block's rules (touch floors) are not the era's value.
  let depth = 0, start = 0, inAt = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{") {
      const head = text.slice(start, i).trim();
      inAt.push(head.startsWith("@"));
      if (depth === 0 && !head.startsWith("@")) {
        const end = text.indexOf("}", i);
        const selectors = head.replace(/\s+/g, " ").split(/,(?![^(]*\))/).map((part) => part.trim());
        if (selectors.includes(selector)) {
          for (const m of text.slice(i + 1, end).matchAll(/(?:^|[;{\s])(--[\w-]+)\s*:\s*([^;]+);/g)) if (m[1] === token) value = m[2].trim().replace(/\s+/g, " ");
        }
      }
      depth++; start = i + 1;
    } else if (ch === "}") { depth--; inAt.pop(); start = i + 1; }
    else if (ch === ";" && depth === 0) start = i + 1;
  }
  return value;
}
const ROOT_BLOCK = ["00-foundation.css", ":root"];
const MONO_FAMILY = ["65-appearance-themes.css", 'body:where([data-theme-family="classic"]):not([data-lineage~="platinum"])'];
const PLATINUM_BLOCK = ["65-appearance-themes.css", 'body[data-lineage~="platinum"]'];
const ERA_BLOCKS = {
  system6: [ROOT_BLOCK, MONO_FAMILY],
  system7: [ROOT_BLOCK, MONO_FAMILY, ["65-system-7-appearance.css", 'body[data-theme="system-7"]']],
  platinum: [ROOT_BLOCK, PLATINUM_BLOCK],
  drawingboard: [ROOT_BLOCK, PLATINUM_BLOCK, ["65-drawing-board-appearance.css", 'body[data-theme="drawing-board"]']],
};
function appValue(era, token, seen = new Set()) {
  let value = null;
  for (const [file, selector] of ERA_BLOCKS[era]) value = declared(file, selector, token) ?? value;
  if (value === null || seen.has(token)) return value;
  seen.add(token);
  return value.replace(/var\((--[\w-]+)\)/g, (whole, name) => appValue(era, name, seen) ?? whole);
}
function clioValue(era, token) {
  const tokens = contract.tokens[era];
  return String(tokens[token] ?? "").replace(/var\((--clio-[\w-]+)\)/g, (whole, name) => tokens[name] ?? whole);
}
const COLOUR_WORDS = { black: "#000000", white: "#ffffff", transparent: "transparent" };
function normal(value) {
  let v = String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  v = v.replace(/#([0-9a-f])([0-9a-f])([0-9a-f])\b/g, "#$1$1$2$2$3$3").replace(/\b(black|white)\b/g, (w) => COLOUR_WORDS[w]);
  if (/^0 0 0 0 transparent$/.test(v)) v = "none";
  return v.replace(/\b0px\b/g, "0");
}
// [clio token, the app token that plays its part, eras where the two mean the same thing]
const VALUE_ROWS = [
  ["--clio-menubar-height", "--system-menu-height", ["system6", "system7", "platinum", "drawingboard"]],
  ["--clio-titlebar-height", "--system-titlebar-height", ["system6", "system7", "platinum", "drawingboard"]],
  ["--clio-title-font-size", "--system-titlebar-font-size", ["system6", "system7", "platinum", "drawingboard"]],
  ["--clio-title-bg", "--titlebar-title-bg", ["system6", "system7", "platinum", "drawingboard"]],
  ["--clio-titlebar-inactive-bg", "--system-titlebar-inactive-bg", ["system6", "system7", "platinum", "drawingboard"]],
  ["--clio-title-inactive-fg", "--system-titlebar-inactive-title-color", ["system6", "system7", "platinum", "drawingboard"]],
  ["--clio-menu-item-height", "--menu-item-min-height", ["system6", "system7", "platinum", "drawingboard"]],
  ["--clio-window-shadow", "--active-window-shadow", ["system6", "system7", "platinum", "drawingboard"]],
  // The push-button recipe's own shadow (10-windows.css .btn); Platinum and
  // Drawing Board draw their buttons with their own rules, so only the two
  // monochrome eras share this token's meaning.
  ["--clio-button-shadow", "--btn-recipe-shadow", ["system6", "system7"]],
  // The bar's own paint; Platinum and Drawing Board draw theirs with their own
  // rules (Platinum's lines, Drawing Board's picture), so only the monochrome eras.
  ["--clio-menubar-bg", "--menu-bar-bg", ["system6", "system7"]],
  ["--clio-menubar-shadow", "--menu-bar-shadow", ["system6", "system7"]],
  // A menu row's inset; System 7 keeps System 6's rows (7.5.3 file-menu).
  ["--clio-menu-item-padding", "--menu-item-padding", ["system6", "system7"]],
];
// Each row: why the app keeps its own value. A row is closed by making the values
// agree (then the test asks for the row to go) -- never by editing the contract.
const DIVERGES = {
  "system6 --clio-menu-item-padding":
    "the column the text lands on agrees, the padding does not: 6.0.8 and 7.5.3 leave 15 blank columns between the menu frame and the first glyph (file-menu: frame x33, New Folder x49). The app's Chicago_12 has no left bearing, so it pads 15; clio's own face has a left side bearing and pads 13 (fidelity specimen s6-menu-disabled, 100% identical). Equal tokens would put one of them a column or two off",
  "system7 --clio-menu-item-padding":
    "the column the text lands on agrees, the padding does not: 6.0.8 and 7.5.3 leave 15 blank columns between the menu frame and the first glyph (file-menu: frame x33, New Folder x49). The app's Chicago_12 has no left bearing, so it pads 15; clio's own face has a left side bearing and pads 13 (fidelity specimen s6-menu-disabled, 100% identical). Equal tokens would put one of them a column or two off",
  "platinum --clio-window-shadow":
    "the app's drop is the first layer, 1px 1px 0 #000, and the four inset layers after it draw the frame's white/#999 bevel in the same property; clio draws the bevel on the border and the drop as a notched line on ::after (EVIDENCE: Platinum drop shadow). Platinum is the app's own measurement (ruling 2), so the values agree; only the encoding differs",
  "drawingboard --clio-titlebar-height":
    "the rows agree, the encoding does not: both draw the theme's frame pictures (owner ruling 11), and the bar is 22 rows from the outline to the #555 rule in both. clio's window has no border and a 22px bar; the app keeps the Platinum box it shares (1px border, 2px padding, a 19px bar), so its token is 19",
  "drawingboard --clio-titlebar-inactive-bg":
    "the same paint, set in another place: in both, a background window's title bar is the theme's background frame picture on #cdc6bd. clio puts #cdc6bd on the bar; the app keeps the bar transparent (the picture lies under it, on the window's ::before) and #cdc6bd is the window surface's own colour",
  "drawingboard --clio-title-inactive-fg":
    "as the inactive title bar: no captured background document window on either side; the app keeps its derived #75685a",
};
for (const [clioToken, appToken, eras] of VALUE_ROWS) {
  for (const era of eras) {
    const key = `${era} ${clioToken}`;
    const app = normal(appValue(era, appToken));
    const clio = normal(clioValue(era, clioToken));
    if (app === clio) {
      test.assert(!(key in DIVERGES), `${key}: the app's ${appToken} now equals clio (${clio}); delete its DIVERGES row`);
    } else {
      test.assert(key in DIVERGES, `${key}: the app's ${appToken} is ${app || "(unset)"}, clio ${contract.source.version} says ${clio} (equal it, or list it in DIVERGES with why)`);
    }
  }
}
for (const key of Object.keys(DIVERGES)) {
  test.assert(VALUE_ROWS.some(([clioToken, , eras]) => eras.some((era) => `${era} ${clioToken}` === key)), `DIVERGES row ${key} names a compared value`);
}

// NeXTSTEP (owner ruling D12b, 2026-12-02): the app's NeXTSTEP appearance reads
// clio.css's measured values through clio's AIS6 token map
// (clio.css dev/AIS6-NEXTSTEP-TOKEN-MAP.md). clio's nextstep era is not one of
// the four Classic eras above, so it has its own rows; each must equal clio.
// Pictures are not in the contract (they are art), so the switch, check, radio
// and Return-mark art copied from clio is not compared here.
test.assert(Object.keys(contract.tokens?.nextstep || {}).length > 100, "the contract carries clio's nextstep tokens");
ERA_BLOCKS.nextstep = [ROOT_BLOCK, ["69-nextstep-appearance.css", 'body[data-theme="nextstep"]']];
const NEXTSTEP_ROWS = [
  ["--clio-ink", "--ink"],
  ["--clio-paper", "--paper"],
  ["--clio-face", "--panel"],
  ["--clio-window-bg", "--window-bg"],
  ["--clio-pane-bg", "--pane-bg"],
  ["--clio-button-bg", "--btn-bg"],
  ["--clio-nx-dark", "--shade-dark"],
  ["--clio-nx-dark", "--rule"],
  ["--clio-titlebar-height", "--system-titlebar-height"],
  ["--clio-box-size", "--system-titlebar-control-size"],
  ["--clio-titlebar-bg", "--system-titlebar-active-bg"],
  ["--clio-titlebar-inactive-bg", "--system-titlebar-inactive-bg"],
  ["--clio-title-fg", "--titlebar-title-fg"],
  ["--clio-title-inactive-fg", "--system-titlebar-inactive-title-color"],
  ["--clio-title-font-size", "--system-titlebar-font-size"],
  ["--clio-window-border", "--window-border"],
  ["--clio-window-shadow", "--window-shadow"],
  ["--clio-bevel", "--btn-shadow"],
  ["--clio-control-height", "--system-button-min-height"],
  ["--clio-button-active-bg", "--btn-active-bg"],
  ["--clio-button-active-shadow", "--btn-active-shadow"],
  ["--clio-field-bg", "--field-bg"],
  ["--clio-field-shadow", "--field-shadow"],
  ["--clio-menu-bg", "--menu-panel-bg"],
  ["--clio-menu-item-active-bg", "--menu-item-active-bg"],
  ["--clio-menu-item-height", "--menu-item-min-height"],
  ["--clio-popup-height", "--select-control-min-height"],
  ["--clio-scrollbar-size", "--window-frame-lane"],
  ["--clio-check-size", "--system-check-size"],
  ["--clio-radio-size", "--system-radio-size"],
];
for (const [clioToken, appToken] of NEXTSTEP_ROWS) {
  const app = normal(appValue("nextstep", appToken));
  const clio = normal(clioValue("nextstep", clioToken));
  test.assert(app === clio, `nextstep ${clioToken}: the app's ${appToken} is ${app || "(unset)"}, clio ${contract.source.version} says ${clio}`);
}

// The site's enlarged Classic frame (W6, owner ruling 5) is clio's values times
// one scale: the site:root tokens that carry clio's names hold clio's values.
const site = readRepo("site/site.css").replace(/\/\*[\s\S]*?\*\//g, "");
const siteToken = (selector, token) => {
  let value = null;
  for (const m of site.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!m[1].split(",").map((p) => p.trim()).includes(selector)) continue;
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) if (d[1] === token) value = d[2].trim();
  }
  return value;
};
const s6 = contract.tokens.system6;
const p9 = contract.tokens.platinum;
const rows = (tokens) => `${parseFloat(tokens["--clio-titlebar-height"]) + parseFloat(String(tokens["--clio-titlebar-margin"]).split(/\s+/)[0])}px`;
test.assert(siteToken(":root", "--site-chrome-scale") === "1.5" && siteToken(":root", "--clio-title-font-size") === s6["--clio-title-font-size"], "the site's Classic scale is its 18px title over clio's 12px (18 / 12 = 1.5)");
test.assert(siteToken(":root", "--clio-titlebar-rows") === rows(s6), `the site's Classic title bar is clio System 6's ${rows(s6)} from frame to rule`);
test.assert(siteToken(":root", "--clio-box-size") === s6["--clio-box-size"], "the site's Classic boxes are clio's box size");
test.assert(siteToken(":root", "--clio-box-isolation") === s6["--clio-box-isolation"], "the site's Classic box isolation is clio's");
test.assert(siteToken('html[data-theme="platinum"]', "--clio-titlebar-rows") === rows(p9), `the site's Platinum title bar is clio Platinum's ${rows(p9)}`);
test.assert(siteToken('html[data-theme="platinum"]', "--clio-box-isolation") === p9["--clio-box-isolation"], "the site's Platinum boxes touch the ridges (clio isolation 0)");

test.finish();
