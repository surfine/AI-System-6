// Icon reversal (反白) is a system behavior, not a per-icon favor: any icon
// container that can sit inside a reversed or selected parent — a menu-bar
// title button, the active Control Panel chooser tab, a Control Strip module
// tile — must carry a matching reversal/legibility treatment, or the classic
// 1-bit art goes black-on-black (or the bare mask paints a black blob).
//
// The pinned lists below are DERIVED from the markup and module sources, so a
// new icon button added without the treatment fails here instead of shipping.

import { createFeatureTest, exists, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("icon-reversal");
const html = read("index.html");
const icons = read("styles/40-icons.css");
const strip = read("styles/89-control-strip.css");
const stripModules = read("app/features/control-strip-modules.js");
const systemIcons = read("app/core/system-icons.js");

// ---------------------------------------------------------------------------
// The classic vocabulary, read from the painter: only these ids render the
// mask+art pair (`has-classic-mask`) that the reversal rules act on.
// ---------------------------------------------------------------------------
const vocabularyMatch = systemIcons.match(
  /const completeEraSystemIconIds = new Set\(\(([\s\S]*?)\)\.split\(" "\)\)/,
);
test.assert(vocabularyMatch, "the classic-era icon vocabulary is readable from system-icons.js");
const classicVocabulary = new Set(
  [...vocabularyMatch[1].matchAll(/"([^"]+)"/g)]
    .flatMap(([, part]) => part.trim().split(/\s+/))
    .filter(Boolean),
);

// ---------------------------------------------------------------------------
// A tiny tag-stack walk over one markup block: yields every element carrying
// data-system-icon along with its open-ancestor chain (tag + class list).
// ---------------------------------------------------------------------------
const VOID_TAGS = new Set(["hr", "br", "img", "input", "meta", "link", "source"]);
function iconContainersIn(markup) {
  const found = [];
  const stack = [];
  const tagPattern = /<(\/)?([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)(\/)?>/g;
  for (const [, closing, rawTag, attrs, selfClosing] of markup.matchAll(tagPattern)) {
    const tag = rawTag.toLowerCase();
    if (closing) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tag) { stack.length = i; break; }
      }
      continue;
    }
    const classMatch = attrs.match(/class="([^"]*)"/);
    const idMatch = attrs.match(/id="([^"]*)"/);
    const node = { tag, id: idMatch ? idMatch[1] : "", classes: classMatch ? classMatch[1].trim().split(/\s+/) : [] };
    const iconMatch = attrs.match(/data-system-icon="([^"]*)"/);
    if (iconMatch) found.push({ iconId: iconMatch[1], node, ancestors: [...stack] });
    if (!VOID_TAGS.has(tag) && !selfClosing) stack.push(node);
  }
  return found;
}

function classicAssetsExist(iconId, size) {
  return exists(`assets/themes/classic/icons/${iconId}-${size}.svg`)
    && exists(`assets/themes/classic/icons/${iconId}-mask-${size}.svg`);
}

// ---------------------------------------------------------------------------
// 1. Menu bar. Every icon in the menu bar must live where the generic menu
//    reversal rules reach it: a button that is the direct child of a `.menu`
//    wrapper. An icon button parked anywhere else in the bar has no reversal
//    rule and fails here until one is written for its container.
// ---------------------------------------------------------------------------
const headerStart = html.indexOf('<header class="menu-bar"');
const headerEnd = html.indexOf("</header>");
test.assert(headerStart > -1 && headerEnd > headerStart, "the menu bar markup is where this contract expects it");
const menuBarIcons = iconContainersIn(html.slice(headerStart, headerEnd));
test.assert(menuBarIcons.length >= 2, "the menu bar still carries the model and project icons this contract was written for");
// One icon button in the bar is not a menu title: the guest indicator acts on
// its click (it opens Chooser) instead of pulling a menu down, so it cannot sit
// inside a .menu — the menu handler returns before any data-action runs. It
// carries its own reversal rule, asserted below, which is the price of being
// admitted here.
const standaloneButtonIds = new Set(["guest-indicator"]);
for (const { iconId, ancestors } of menuBarIcons) {
  const buttonDepth = ancestors.map((a) => a.tag).lastIndexOf("button");
  test.assert(buttonDepth > 0, `menu-bar icon "${iconId}" sits inside a button the reversal rules can address`);
  const parentOfButton = ancestors[buttonDepth - 1];
  const standalone = standaloneButtonIds.has(ancestors[buttonDepth]?.id || "");
  test.assert(
    standalone || (parentOfButton && parentOfButton.tag === "div" && parentOfButton.classes.includes("menu")),
    `menu-bar icon "${iconId}" is a direct .menu > button title icon; an icon button elsewhere in the bar needs its own reversal rule in 40-icons.css before this list admits it`,
  );
  test.assert(classicVocabulary.has(iconId), `menu-bar icon "${iconId}" is in the classic vocabulary, so it renders the mask+art pair the reversal rules act on`);
  test.assert(classicAssetsExist(iconId, 16), `menu-bar icon "${iconId}" owns 16px classic art and mask files`);
}

// ---------------------------------------------------------------------------
// The reversal itself. It is an SVG filter over a third layer, never a CSS
// filter over the art: WebKit ignores `filter` on an SVG <image>, so the black
// art painted straight onto the black selection mask and every reversed
// surface read as a solid blob. A state counts as reversed only when both
// halves hold — the black art hidden, the painter's reversed layer shown.
// ---------------------------------------------------------------------------
test.assertMatches(systemIcons,
  /class="sys-icon-classic-reverse" href="\$\{art\}"[^>]*filter="url\(#\$\{classicReverseFilterId\}\)"/,
  "the painter draws a reversed copy of the same classic art through an SVG filter");
test.assertMatches(systemIcons,
  /filter id="\$\{html\.raw\(classicReverseFilterId\)\}"[\s\S]*?feColorMatrix type="matrix" values="-1 0 0 0 1 0 -1 0 0 1 0 0 -1 0 1 0 0 0 1 0"/,
  "the reversed layer is the same art file through an inverting colour matrix");
test.assertMatches(icons,
  /\.sys-icon-svg\.has-classic-mask \.sys-icon-classic-mask,\s*\.sys-icon-svg\.has-classic-mask \.sys-icon-classic-reverse \{\s*display: none;/,
  "the reversed layer rests hidden, so only a reversed state paints it");
test.assert(!/filter:\s*invert\([01]\)/.test(icons),
  "no classic state reaches for a CSS filter over the art — WebKit ignores it on an SVG <image>, which is the blob this contract exists to prevent");

function escapeForRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Both halves of one state's reversal, read out of the rule body itself.
function reversalState(state) {
  const selector = escapeForRegExp(state);
  return {
    hidesArt: new RegExp(`${selector} \\.sys-icon-svg\\.has-classic-mask \\.sys-icon-classic-art[^{}]*\\{\\s*display: none;`).test(icons),
    showsReverse: new RegExp(`${selector} \\.sys-icon-svg\\.has-classic-mask \\.sys-icon-classic-reverse[^{}]*\\{\\s*display: inline;`).test(icons),
  };
}

// Each standalone icon button owns the reversal the menu titles get for free,
// and a pulled-down or keyboard-focused menu title owns the generic one.
for (const state of [
  ".menu-bar > .guest-indicator:focus-visible",
  ".menu-bar > .guest-indicator:hover",
  ".menu.is-open > button",
  ".menu-bar > .menu > button:focus-visible",
  ".menu-bar > .menu > button:hover",
]) {
  const halves = reversalState(state);
  test.assert(halves.hidesArt, `${state} hides the black classic art while it reverses`);
  test.assert(halves.showsReverse, `${state} paints the reversed layer in its place`);
}

// A menu title reverses the art alone: the title already paints the black
// field, so nothing there reveals the selection mask.
test.assert(
  !/\.menu\.is-open > button[\s\S]{0,400}?\.sys-icon-classic-mask \{\s*display: block;/.test(icons),
  "a reversed menu title does not also paint the silhouette mask",
);

// ---------------------------------------------------------------------------
// 2. Control Panel chooser. The active tab shows the black mask silhouette
//    with the art reversed on top; every tab icon therefore needs real mask
//    and art assets, or selection paints a solid black blob.
// ---------------------------------------------------------------------------
const chooserStart = html.indexOf('class="system-tabs control-chooser"');
test.assert(chooserStart > -1, "the Control Panel chooser markup is present");
const chooserEnd = html.indexOf("</div>", chooserStart);
const chooserIcons = iconContainersIn(html.slice(chooserStart - 200, chooserEnd));
test.assert(chooserIcons.length >= 4, "the chooser still carries its four tab icons");
for (const { iconId, ancestors } of chooserIcons) {
  test.assert(
    ancestors.some((a) => a.classes.includes("system-tab")),
    `chooser icon "${iconId}" sits inside a .system-tab the active-tab reversal addresses`,
  );
  test.assert(classicVocabulary.has(iconId), `chooser icon "${iconId}" is in the classic vocabulary`);
  test.assert(classicAssetsExist(iconId, 32), `chooser icon "${iconId}" owns the 32px classic art and mask the active tab reverses`);
}
test.assertMatches(icons,
  /\.control-chooser \.system-tab\.is-active \.sys-icon-svg\.has-classic-mask \.sys-icon-classic-mask \{\s*display: block;/,
  "the active chooser tab reveals the classic mask silhouette");
const chooserReversal = reversalState(".control-chooser .system-tab.is-active");
test.assert(chooserReversal.hidesArt, "the active chooser tab hides the black art it is replacing");
test.assert(chooserReversal.showsReverse, "the active chooser tab paints the reversed art to white over the silhouette");

// ---------------------------------------------------------------------------
// 3. Control Strip. Module tiles become a full ink block on hover / focus /
//    open; the classic art must invert with them or it disappears.
// ---------------------------------------------------------------------------
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  await vmw.run("AISystem6LazyLoader.ensureControlStripModule()");
  await vmw.waitFor(() => vmw.run("!!window.AISystem6ControlStrip"));
  await vmw.run("ensureControlStripModulesModule()");
  await vmw.run("window.AISystem6ControlStrip.enable()");
  for (let turn = 0; turn < 220; turn += 1) await Promise.resolve();
  test.assert(
    vmw.run('document.querySelectorAll(".control-strip .control-strip-module").length >= 3'),
    "strip modules are the buttons this contract pins",
  );
  test.assert(
    vmw.run('document.querySelectorAll(".control-strip .control-strip-module .sys-icon.sys-icon-mini").length >= 3')
      && vmw.run('Array.from(document.querySelectorAll(".control-strip .control-strip-module .sys-icon")).every((icon) => !!icon.dataset.systemIcon)')
      && vmw.run('Array.from(document.querySelectorAll(".control-strip .control-strip-module .sys-icon")).every((icon) => !!icon.querySelector("svg"))'),
    "strip modules render system icons, so they carry classic art",
  );
  test.assert(
    vmw.run("document.querySelectorAll(\".control-strip .control-strip-gauge[role='progressbar']\").length") === 1
      && vmw.run('!!document.querySelector(".control-strip .control-strip-gauge .control-strip-gauge-fill")'),
    "an enabled strip module gauge is the shared progressbar with its fill",
  );
}
for (const state of [
  ".control-strip-module:hover",
  ".control-strip-module:focus-visible",
  ".control-strip-module.is-open",
]) {
  const selector = escapeForRegExp(state);
  test.assert(
    new RegExp(`${selector} \\.sys-icon-svg\\.has-classic-mask \\.sys-icon-classic-art[^{}]*\\{\\s*display: none;`).test(strip),
    `${state} hides the black classic art instead of leaving it black-on-black`,
  );
  test.assert(
    new RegExp(`${selector} \\.sys-icon-svg\\.has-classic-mask \\.sys-icon-classic-reverse[^{}]*\\{\\s*display: inline;`).test(strip),
    `${state} paints the reversed classic art in its place`,
  );
}

// Every icon a strip module can show either owns classic 16px assets (so the
// invert has art to reverse) or is a shared inline glyph that follows the
// tile's currentColor. A new module icon outside both sets fails here.
const stripIconIds = new Set(
  stripModules.split("\n")
    .filter((line) => /^\s*icon: /.test(line))
    // Comparison operands (`state.state === "ready"`) are state values, not
    // icon ids; drop them before collecting the quoted ids.
    .flatMap((line) => [...line.replace(/[!=]==?\s*"\w+"/g, "").matchAll(/"(\w+)"/g)].map((m) => m[1])),
);
test.assert(stripIconIds.size >= 5, "the strip module icon list is readable from control-strip-modules.js");
for (const iconId of stripIconIds) {
  if (classicVocabulary.has(iconId)) {
    test.assert(classicAssetsExist(iconId, 16), `strip module icon "${iconId}" owns 16px classic art and mask files`);
  } else {
    test.assertMatches(systemIcons, new RegExp(`(transportIconPaths\\s*=\\s*\\{[\\s\\S]*?|systemIconPaths\\s*=\\s*\\{[\\s\\S]*?)\\b${iconId}:`),
      `strip module icon "${iconId}" is a shared inline glyph that rides currentColor through the inverted tile`);
  }
}

test.finish();
