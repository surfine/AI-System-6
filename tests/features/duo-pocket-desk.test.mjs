// 口袋桌面 (iPhone Duo) contract: behaviour, not spelling.
//
// The module runs in a vm against a small fake page. Each case sets what Safari
// would report -- viewport size, viewport segments, the posture media queries --
// calls sync(), and reads what a user would get: which pose class the body
// carries, which geometry token exists and on which element, whether a machine
// body was drawn, and which way the lid's logo points.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import { createFeatureTest, read, codeOnly } from "../helpers/feature-test-harness.mjs";
import { compileDeskStubbedIife } from "../helpers/esm-desk-host.mjs";
import { lazyRuntimePaths } from "../../tooling/runtime-manifest.mjs";
import { lazyStyleBundles, styleRuntimePaths } from "../../tooling/style-manifest.mjs";

const test = createFeatureTest("duo-pocket-desk");
const moduleSource = await compileDeskStubbedIife("app/features/duo-pocket-desk.ts");
const windowManager = codeOnly(read("app/core/window-manager.js"));
const sheet = read("styles/62-duo-pocket-desk.css");
const indexMarkup = read("index.html");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

class FakeClassList {
  constructor() { this.set = new Set(); }
  add(...names) { names.forEach((name) => this.set.add(name)); }
  remove(...names) { names.forEach((name) => this.set.delete(name)); }
  toggle(name, force) { const on = force ?? !this.set.has(name); if (on) this.set.add(name); else this.set.delete(name); return on; }
  contains(name) { return this.set.has(name); }
}

class FakeStyle {
  constructor() { this.props = {}; }
  setProperty(name, value) { this.props[name] = value; }
  removeProperty(name) { delete this.props[name]; }
  getPropertyValue(name) { return this.props[name] ?? ""; }
}

class FakeElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parent = null;
    this.classList = new FakeClassList();
    this.style = new FakeStyle();
    this.dataset = {};
    this.attributes = {};
    this.textContent = "";
    this.hidden = false;
  }
  set className(value) { this.classList = new FakeClassList(); value.split(/\s+/).filter(Boolean).forEach((name) => this.classList.add(name)); }
  get className() { return [...this.classList.set].join(" "); }
  get firstChild() { return this.children[0] || null; }
  append(...nodes) { nodes.forEach((node) => { node.parent = this; this.children.push(node); }); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this); this.parent = null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener() {}
  removeEventListener() {}
  matches() { return false; }
  closest() { return null; }
  focus() {}
  blur() {}
  all() { return this.children.flatMap((node) => [node, ...node.all()]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  querySelectorAll(selector) {
    const cls = selector.match(/^\.([\w-]+)$/)?.[1];
    return cls ? this.all().filter((node) => node.classList.contains(cls)) : [];
  }
}

function page({ width, height, segments = null, vertical = false, horizontal = false, theme = "classic", pref = null }) {
  const body = new FakeElement("body");
  body.dataset.theme = theme;
  const html = new FakeElement("html");
  const state = { width, height, segments, vertical, horizontal };
  const window = {
    get innerWidth() { return state.width; },
    get innerHeight() { return state.height; },
    get viewport() { return state.segments ? { segments: state.segments } : { segments: null }; },
    get visualViewport() { return { width: state.width, height: state.visibleHeight ?? state.height, offsetTop: 0, addEventListener() {} }; },
    addEventListener() {},
    AISystem6PocketDesk: { preference: () => pref },
  };
  const document = {
    body,
    documentElement: html,
    get activeElement() { return state.focused || body; },
    createElement: (tag) => new FakeElement(tag),
    createElementNS: (_ns, tag) => new FakeElement(tag),
    addEventListener() {},
    removeEventListener() {},
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  const context = {
    window, document,
    navigator: {},
    matchMedia: (query) => ({
      matches: (query.includes("vertical-viewport-segments: 2") && state.vertical)
        || (query.includes("horizontal-viewport-segments: 2") && state.horizontal),
      addEventListener() {},
    }),
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout: () => 0,
    getComputedStyle: () => ({ overflowY: "visible" }),
    Event: class {},
    KeyboardEvent: class {},
  };
  vm.createContext(context)
installTrBridge(context);;
  vm.runInContext(moduleSource, context);
  const surface = window.AISystem6PocketDeskSurface;
  return {
    surface, body, html, state,
    set(next) { Object.assign(state, next); surface.sync(); },
    poseClasses: () => ["duo-pocket-desk", "duo-book-desk", "duo-lid-shut"].filter((name) => body.classList.contains(name)),
    machineBody: () => body.children.find((node) => node.classList.contains("duo-pocket")) || null,
  };
}

const rect = (left, top, w, h) => ({ left, top, width: w, height: h, right: left + w, bottom: top + h });
const TABLE = [rect(0, 0, 626, 445), rect(0, 445, 626, 445)];
const BOOK = [rect(0, 0, 445, 626), rect(445, 0, 445, 626)];

// ---- The pose decision table ------------------------------------------------

{
  const p = page({ width: 626, height: 890 });
  p.surface.sync();
  test.assert(p.surface.pose() === "none", "no segments: no pose");
  test.assert(p.poseClasses().length === 0, "no segments: no pose class");
  test.assert(!p.machineBody(), "no segments => no machine body");
  test.assert(!("--duo-fold-y" in p.body.style.props), "no segments: no fold is guessed at half height");
}

{
  const p = page({ width: 626, height: 890, segments: TABLE, vertical: true });
  p.surface.sync();
  test.assert(p.surface.pose() === "table", "two stacked segments: the table pose");
  test.assert(p.poseClasses().join() === "duo-pocket-desk", "one pose class at a time");
  test.assert(p.body.style.props["--duo-fold-y"] === "445px", "the fold token is the first segment's bottom, measured");
  test.assert(Object.keys(p.html.style.props).length === 0, "the root element owns no geometry token: body is the single owner");
  test.assert(!!p.machineBody(), "the machine body is drawn");
  const keys = p.machineBody().all().filter((node) => node.classList.contains("duo-pocket-key"));
  test.assert(keys.length >= 60, `the deck has working keys (${keys.length})`);
  test.assert(keys.some((key) => key.dataset.code === "globe"), "the bottom-left corner hands typing to the system keyboard");
  const bottom = p.surface.screenBottom();
  test.assert(bottom > 0 && bottom < 445, `the desk (and every sticky note) ends inside the top segment: ${bottom}`);

  // The rects decide when Safari does not answer the media query.
  const q = page({ width: 626, height: 890, segments: TABLE });
  q.surface.sync();
  test.assert(q.surface.pose() === "table", "stacked rects alone are the table pose");

  // Witnessed close: the outer display after this page saw the device open.
  p.set({ width: 466, height: 678, segments: null, vertical: false });
  test.assert(p.surface.pose() === "lid", "open, then a small single viewport: the lid");
  test.assert(p.poseClasses().join() === "duo-lid-shut", "the lid replaces the table class");
  test.assert(!("--duo-fold-y" in p.body.style.props), "the fold token leaves with the table pose");

  // Opening again flat and wide is the dock.
  p.set({ width: 951, height: 626 });
  test.assert(p.surface.pose() === "dock", "continuous and wide after a fold: docked");
  test.assert(p.poseClasses().length === 0, "docked: the normal desk, no pose class");
}

{
  const p = page({ width: 466, height: 678 });
  p.surface.sync();
  test.assert(p.surface.pose() === "none", "a small viewport never seen open is a phone, not a lid");
  test.assert(!p.machineBody(), "and draws nothing");
}

{
  const p = page({ width: 890, height: 626, segments: BOOK, horizontal: true });
  p.surface.sync();
  test.assert(p.surface.pose() === "book", "side-by-side segments: the book");
  test.assert(p.poseClasses().join() === "duo-book-desk", "the book's own class only");
  test.assert(p.body.style.props["--duo-page-w"] === "445px", "the page width is the first segment's");
  test.assert(!p.machineBody(), "the book draws no machine body");
}

{
  const p = page({ width: 626, height: 890, segments: TABLE, vertical: true, pref: "off" });
  p.surface.sync();
  test.assert(p.surface.pose() === "none" && !p.machineBody(), "the menu switch turned off draws nothing");
}

// ---- The system keyboard in the table pose -------------------------------
// Measured in the Duo simulator: with the keyboard up Safari's form bar covers
// the bottom of the top segment and visualViewport shrinks to 256 of 819 px.
// The opening (and every window and sticky note in it) must end there.
{
  const SAFARI = [rect(0, 0, 669, 344), rect(0, 344, 669, 476)];
  const p = page({ width: 669, height: 819, segments: SAFARI, vertical: true });
  p.surface.sync();
  const before = p.surface.screenBottom();
  const field = new FakeElement("textarea");
  field.matches = () => true;
  field.selectionEnd = 0;
  p.state.focused = field;
  test.assert(p.surface.fn() === true, "fn hands the focused field to the system keyboard");
  p.set({ visibleHeight: 256 });
  test.assert(Math.round(p.surface.screenBottom()) === 256, `with the keyboard up the opening ends at the visible edge (${p.surface.screenBottom()})`);
  test.assert(parseInt(p.body.style.props["--duo-fold-y"], 10) < 344, "and the single token follows it");
  p.set({ visibleHeight: 819 });
  test.assert(Math.round(p.surface.screenBottom()) === Math.round(before), "the keyboard gone, the opening returns to the segment");
}

// ---- Twelve machines, and the lid's logo by era ---------------------------

{
  const p = page({ width: 626, height: 890, segments: TABLE, vertical: true });
  test.assert(p.surface.machines().length === 12, "twelve machines");
  const toward = {};
  for (const id of p.surface.machines()) {
    p.set({ width: 626, height: 890, segments: TABLE, vertical: true });
    p.surface.setMachine(id);
    test.assert(p.body.dataset.duoMachine === id, `${id} stands up in the table pose`);
    p.set({ width: 466, height: 678, segments: null, vertical: false });
    const logo = p.machineBody()?.all().find((node) => node.classList.contains("duo-logo"));
    toward[id] = logo?.dataset.toward || "none";
  }
  test.assert(toward.wallstreet === "hinge" && toward.lombard === "hinge",
    "Wallstreet and Lombard: the logo's top points at the hinge");
  for (const id of ["titanium", "aluminum", "unibody", "air-2011", "retina-2014", "air-m1", "macbook-pro-14"]) {
    test.assert(toward[id] === "front", `${id}: the logo's top points at the front edge`);
  }
  test.assert(toward.portable === "none", "no lid mark is invented where none is sourced");
  test.assert(/\[data-toward="front"\][^{]*\{[^}]*rotate\(180deg\)/.test(sheet), "a front-pointing logo is drawn turned toward the front edge");
}

// ---- Boot side, menu, strings, budget ---------------------------------------

test.assert(!windowManager.includes("pointer: coarse") || !/syncPocketDesk[\s\S]{0,1200}pointer: coarse/.test(windowManager),
  "the menu entry is never gated on a coarse pointer");
test.assert(!/data-pocket-desk-menu[^>]*is-hidden/.test(indexMarkup), "the Pocket Desk row ships visible");
test.assertIncludes(windowManager, 'row.classList.remove("is-hidden")', "and stays visible after every sync");
test.assertIncludes(windowManager, 'row.classList.toggle("is-disabled", !known)', "without segments it is dimmed, not removed");
test.assertIncludes(windowManager, 'showSystemModal(tr("pocket_desk_flags"), "alert")', "a tap on the dimmed row explains how to turn on Safari's fold reports");
test.assertNotIncludes(windowManager, 'getPropertyValue("--duo-', "the boot side reads no Duo token; it asks the module");
test.assertIncludes(windowManager, "AISystem6PocketDeskSurface?.screenBottom?.()", "placement and the Desk Accessory rail stop at the screen's bottom");
test.assertIncludes(sheet, "max-height: calc(var(--duo-screen-bottom)", "accessories are capped at the opening's bottom");
for (const key of ["pocket_desk", "pocket_desk_keys", "pocket_desk_globe", "pocket_desk_flags", "duo_lid", "duo_lid_open"]) {
  test.assertIncludes(en, `${key}:`, `en carries ${key}`);
  test.assertIncludes(zh, `${key}:`, `zh carries ${key}`);
}
test.assert(lazyRuntimePaths.includes("app/features/duo-pocket-desk.js"), "the module is lazy");
test.assert(!styleRuntimePaths.includes("styles/62-duo-pocket-desk.css"), "its sheet is not in the boot stylesheet");
test.assert(lazyStyleBundles.some((bundle) => bundle.sources.includes("styles/62-duo-pocket-desk.css")), "it travels as a lazy bundle");
test.assertIncludes(sheet, "@media (forced-colors: active)", "forced colours keeps a usable deck");
test.assertIncludes(sheet, "@media (prefers-reduced-motion: reduce)", "reduced motion stills the sleep light");

test.finish();
