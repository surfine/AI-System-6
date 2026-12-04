// A document window's frame is one object: the content area reaches the window's
// inner edge and carries both scroll bar lanes, the grow box occupies the single
// corner cell the two lanes leave empty, and dragging it draws the same dotted
// outline System 6 uses for a selection marquee — committing on release.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("window-frame");
const foundation = read("styles/00-foundation.css");
const windows = read("styles/10-windows.css");
const icons = read("styles/40-icons.css");
const apps = read("styles/50-apps.css");
const liquid = read("styles/70-liquid-glass.css");
const responsive = read("styles/60-responsive.css");
const aqua = read("styles/67-aqua-appearance.css");
const windowManager = read("app/core/window-manager.js");
const frameBars = read("app/core/window-frame-bars.js");
const wireup = read("app/core/wireup.js");
const manifest = read("tooling/runtime-manifest.mjs");
const html = read("index.html");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");
const zoomWindowContract = windowManager.match(/function zoomWindow\(win\) \{[\s\S]*?\n\}\n\nfunction maximizeWindow/)?.[0] || "";

test.assertIncludes(html, 'data-i18n-aria-label="close"', "close boxes localize their accessible name");
test.assertIncludes(html, 'data-i18n-aria-label="zoom"', "zoom boxes localize their accessible name");
test.assertIncludes(html, 'data-i18n-aria-label="view_icon"', "the icon-view toggle localizes its accessible name");
test.assertIncludes(html, 'data-i18n-aria-label="view_list"', "the list-view toggle localizes its accessible name");
test.assertIncludes(html, 'data-i18n-aria-label="view_controls"', "the view control group localizes its accessible name");
test.assertIncludes(windowManager, 'data-i18n-aria-label", "grow_box_aria"', "the grow box localizes its accessible name");
for (const key of ["view_controls", "view_icon", "view_list", "writing_path", "resize_tabs"]) {
  test.assertIncludes(en, `${key}:`, `English has the ${key} accessible label`);
  test.assertIncludes(zh, `${key}:`, `Chinese has the ${key} accessible label`);
}

test.assertMatches(
  windows,
  /\.window\.is-collapsed > \.title-bar \{[^}]*margin-bottom: 0;[^}]*border-bottom: 0;/,
  "WindowShade ends at the outer frame without a duplicate title-bar seam"
);

// One band, one token: the lanes and the grow box are the same 16px of chrome,
// so the corner cell can never be a different size from the bars it terminates.
test.assertIncludes(foundation, "--window-frame-lane: 16px", "Frame lane width is a single token");
test.assertIncludes(windows, "width: var(--window-frame-lane)", "Grow box takes its width from the frame lane token");
test.assertIncludes(windows, "height: var(--window-frame-lane)", "Grow box takes its height from the frame lane token");
test.assertMatches(
  windows,
  /\.window-frame-bar\.is-vertical \{[^}]*width: var\(--window-frame-lane\)/,
  "Scroll bar lanes are the same width as the grow box"
);
// One px of difference between the corner cell and the lanes leaves a white
// seam exactly where the two lanes are supposed to meet.
test.assertNotIncludes(
  responsive,
  ".grow-box {\n  width: 15px;",
  "Nothing overrides the corner cell's size behind the lane token's back"
);
test.assertMatches(
  frameBars,
  /bar\.style\.setProperty\("--frame-bar-start", vertical \? `\$\{frameBarTop\(win, host\)\}px` : "0px"\)/,
  "The horizontal lane spans the whole frame width; only the vertical one starts at the content"
);
// The lane's line has to join the line above it: starting at the content's own
// top edge leaves a gap wherever that content carries padding.
test.assertMatches(
  frameBars,
  /return Math\.round\(above \? above\.offsetTop \+ above\.offsetHeight : region\.offsetTop\)/,
  "The vertical lane starts on the seam below the strip above it"
);
test.assertMatches(
  windows,
  /\.window-frame-bar\.is-vertical \{[^}]*bottom: (?:calc\()?var\(--window-frame-lane\)/,
  "The vertical bar stops one cell short — that cell is the grow box"
);
test.assertMatches(
  windows,
  /\.window-frame-bar\.is-horizontal \{[^}]*right: (?:calc\()?var\(--window-frame-lane\)/,
  "The horizontal bar stops at the same corner cell"
);

// The bars are ours, not the engine's: Chrome parks both scrollbar buttons at
// one end and :start/:end/:single-button do not match, so arrows at both ends
// are only possible with real elements.
test.assertMatches(
  windows,
  /\.window \.window-frame-scroller \{[^}]*scrollbar-width: var\(--window-frame-scrollbar-width\)/,
  "A framed content area hides the engine's own bars by token"
);

test.assertIncludes(foundation, "--window-frame-scrollbar-width: none", "Classic suppresses the native bars");
test.assertIncludes(frameBars, "function installWindowFrameBars()", "Framed scrollers get System 6 bars");
test.assertIncludes(wireup, "installWindowFrameBars();", "Frame bars are installed with the rest of the window chrome");
test.assertIncludes(manifest, '"app/core/window-frame-bars.js"', "The frame bar module loads at startup, not lazily");
test.assertMatches(
  frameBars,
  /bar\.append\(createFrameArrow\(axis === "vertical" \? "up" : "left"\), track, createFrameArrow\(axis === "vertical" \? "down" : "right"\)\)/,
  "Each bar is arrow, track, arrow — one arrow box at each end"
);
test.assertIncludes(frameBars, "frameBarRepeatInterval", "Holding an arrow or the track keeps scrolling");
// Drawn the way the vendored system.css reference draws them: a 2px checker for
// the track, and every line in the lane drawn exactly once.
test.assertMatches(
  foundation,
  /--window-frame-track-bg:\s*linear-gradient\(45deg[^;]*4px 4px,\s*linear-gradient\(45deg[^;]*2px 2px \/ 4px 4px/,
  "The lane's gray is a 2px checker, not a flat fill"
);
test.assertMatches(
  windows,
  /\.is-vertical \.window-frame-thumb \{[^}]*border-right: 0/,
  "The thumb does not double the window frame's line"
);
test.assertMatches(
  windows,
  /\.is-vertical \.window-frame-arrow\.is-up \{\s*order: var\(--window-frame-arrow-up-order, 0\);\s*border-bottom: var\(--window-frame-arrow-up-border-bottom, var\(--window-frame-track-border\)\)/,
  "An arrow box is closed against the track and open against the frame, unless an era moves it"
);
test.assertMatches(
  windows,
  /\.window-frame-arrow:active \{[^}]*--window-frame-arrow-bg: var\(--ink\);[^}]*--window-frame-arrow-ink: var\(--paper\)/,
  "A pressed arrow box inverts, as System 6's does"
);
test.assertMatches(
  frameBars,
  /observe\(document\.body, \{ attributes: true, attributeFilter: \["class"\] \}\)/,
  "Switching themes at runtime re-syncs the bars instead of needing a reload"
);
test.assertMatches(
  frameBars,
  /onFramePress\(target, handler\)|function onFramePress/,
  "Bars respond to pointer and legacy mouse input alike"
);
test.assertMatches(
  frameBars,
  /bar\.classList\.toggle\("is-empty", !scrollable\)/,
  "A bar with nothing to scroll goes empty instead of showing a full-length thumb"
);
test.assertMatches(
  windows,
  /\.window-frame-bar\.is-empty \.window-frame-thumb,\n\.window:not\(\.is-active\) \.window-frame-thumb,\n\.window:not\(\.is-active\) \.window-frame-arrow \{\n  visibility: hidden/,
  "An inactive window's bars show no thumb and no arrows"
);
test.assertMatches(
  responsive,
  /body \{\n    --window-frame-bar-display: none;\n    --window-frame-reserve: 0px;/,
  "A phone gets neither the bars nor the reserved lanes"
);

// Scrollbar styling stays opt-in (see css-no-pingpong: a global selector hits
// every nested pane in the app).
test.assertNotIncludes(windows, "*::-webkit-scrollbar", "Classic scroll bar styling never uses a global selector");

// Theme split: the structure is shared, the material is not.
test.assertIncludes(liquid, "--window-frame-lane: 12px", "Liquid Glass overrides the lane by token, not by a new twin selector");
test.assertIncludes(liquid, "--window-frame-bar-display: none", "Liquid Glass keeps its own native scroll bars");
test.assertIncludes(liquid, "--window-frame-reserve: 0px", "Liquid Glass reserves no lane, since it draws no bars");
test.assertNotIncludes(liquid, ".window-frame-scroller", "Liquid Glass needs no frame-scroller twin at all");
test.assertNotIncludes(liquid, ".window-frame-bar", "Liquid Glass needs no frame-bar twin at all");

// Inactive windows draw no grow box, exactly as System 6 erases the scroll bars
// and grow icon of a window that is not in front.
// A background window keeps the *shape* of its frame — the corner cell's two
// hairlines stay, so the lanes still end somewhere — and loses only the icon
// inside it and the ability to drag it.
test.assertMatches(
  windows,
  /\.window:not\(\.is-active\) \.grow-box \{[^}]*background-image: none;\s*pointer-events: none/,
  "An inactive window keeps its empty corner cell but no grow icon"
);

// Resize feedback: dotted outline in Classic, live sizing in Liquid Glass.
test.assertIncludes(apps, ".window-outline", "The resize outline shares the marquee's dotted primitive");
test.assertMatches(
  apps,
  /\.finder-marquee,\n\.window-outline \{[^}]*var\(--drag-outline-dashes-x\)/,
  "Marquee and window outline are drawn by one rule, not two lookalikes"
);
// System 6's outlines are the 50% gray pattern XOR'd over whatever is beneath,
// not the browser's round-dot `dotted` border.
test.assertMatches(
  apps,
  /\.finder-marquee,\n\.window-outline \{(?:(?!\}|border:)[\s\S])*\}/,
  "Drag outlines no longer rely on the browser's dotted border rendering"
);
test.assertIncludes(foundation, "--drag-outline-unit: 1px", "The dash unit is a one-pixel hairline, like the gray pattern");
test.assertIncludes(foundation, "--drag-outline-blend: difference", "Classic outlines invert the pixels underneath");
test.assertIncludes(liquid, "--drag-outline-blend: normal", "Glass draws a plain ink line instead of an invert");
// The grow image previews the frame it will produce — the seam under the title
// bar and both scroll bar lanes — so the corner cell being dragged is visible.
test.assertIncludes(apps, ".window-outline.is-frame", "Sizing previews the frame, not just the area");
test.assertMatches(
  apps,
  /\.window-outline\.is-frame \{[^}]*--outline-lane: var\(--window-frame-lane\)/,
  "The ghost's lanes are the same width as the real ones"
);
test.assertMatches(
  apps,
  /\.window-outline\.is-frame \{[^}]*var\(--drag-outline-dashes-x\) left var\(--outline-titlebar, 0\)/,
  "The ghost carries the seam under the title bar"
);
// The lanes meet at the bottom-right cell and nowhere else: the vertical lane
// starts below the title bar seam, as a real scroll bar does.
test.assertMatches(
  apps,
  /var\(--drag-outline-dashes-y\) calc\(100% - var\(--outline-lane, 0px\)\) bottom \/\s*var\(--drag-outline-unit\) calc\(100% - var\(--outline-titlebar, 0px\)\)/,
  "The ghost's vertical lane does not cut through the title bar"
);
test.assertMatches(windowManager, /(?:export )?function createWindowOutline\(\s*rect\s*,\s*win\s*=\s*null\s*\)/, "Resize can draw a prospective frame");
test.assertMatches(
  windowManager,
  /outline\.className = win \? "window-outline is-frame" : "window-outline"/,
  "Only a sized window gets the frame skeleton; a moved one gets the plain outline"
);
test.assertMatches(
  windowManager,
  /if \(!win\.querySelector\("\.window-frame-scroller"\)\) \{\s*outline\.style\.setProperty\("--outline-lane", "0px"\)/,
  "A window with no lanes previews none"
);
test.assertIncludes(
  windowManager,
  '!themeHasCapability("native-window-outline")\n    ? null\n    : createWindowOutline(rect, win)',
  "live sizing versus native outline follows Appearance capability metadata"
);

// One rule for "not in front", applied to all three parts of the frame: an
// inactive window keeps its name and its shape and loses every control.
test.assertIncludes(
  foundation,
  "--system-titlebar-inactive-control-visibility: hidden",
  "Classic hides an inactive window's close and zoom boxes"
);
test.assertIncludes(
  liquid,
  "--system-titlebar-inactive-control-visibility: visible",
  "Glass keeps its dimmed traffic lights on background windows"
);
test.assertMatches(
  responsive,
  /\.window:not\(\.is-active\) \.close-box,\n\.window:not\(\.is-active\) \.minimize-box,\n\.window:not\(\.is-active\) \.resize-box,\n\.window:not\(\.is-active\) \.shade-box \{[^}]*visibility: var\(--system-titlebar-inactive-control-visibility\)/,
  "The inactive title bar drops every control it carries, miniaturize included, by token"
);
// macOS states the same thing its own way: a background window's traffic lights
// go one flat near-white (measured #f1f1f4 on a live macOS 27 window, with a
// grey side rim) and drop their glyphs, rather than being dimmed in colour.
test.assertIncludes(liquid, "--glass-lamp-inactive: #f1f1f4", "Glass has one flat tone for background lamps");
test.assertMatches(
  responsive,
  /\.window:not\(\.is-active\) \.close-box,\n\.window:not\(\.is-active\) \.minimize-box,\n\.window:not\(\.is-active\) \.resize-box,\n\.window:not\(\.is-active\) \.shade-box \{[^}]*--glass-lamp-close: var\(--glass-lamp-inactive\)/,
  "One inactive rule serves both themes: stripes and controls in Classic, gray lamps in glass"
);
test.assertMatches(
  responsive,
  /\.window:not\(\.is-active\) \.close-box,\n\.window:not\(\.is-active\) \.minimize-box,\n\.window:not\(\.is-active\) \.resize-box,\n\.window:not\(\.is-active\) \.shade-box \{[^}]*--glass-lamp-mark-opacity: 0/,
  "A background window's lamps show no glyphs"
);
test.assertIncludes(
  liquid,
  "--system-titlebar-inactive-control-filter: none",
  "Gray is the signal now, so glass stops desaturating the lamps"
);
test.assertIncludes(
  foundation,
  "--system-titlebar-inactive-title-color: var(--ink)",
  "An inactive window's name stays black; only its stripes and controls go"
);
test.assertIncludes(
  foundation,
  "--system-titlebar-inactive-bg: var(--paper)",
  "An inactive title bar loses its stripes"
);
test.assertIncludes(foundation, "--system-titlebar-padding-y: 2px", "Classic title bars expose the native six-rule stripe field");
test.assertIncludes(foundation, "--system-titlebar-height: 17px", "Classic title bars keep the native compact window-chrome height");
test.assertIncludes(foundation, "--system-titlebar-stripe-size: 2px", "Classic title bars use the native two-pixel six-rule rhythm");
test.assertIncludes(foundation, "--system-titlebar-control-art-size: 11px", "Classic close and zoom boxes keep the native 11-pixel outer art");
test.assertMatches(windows, /\.resize-box::before \{[^}]*width: 6px;[^}]*height: 6px;/, "Classic zoom's stroked pseudo-element resolves to the native 7-by-7 inner square inside its 11-pixel frame");
test.assertIncludes(foundation, "--system-titlebar-title-height: 12px", "Classic reserves the native twelve-pixel title field");
test.assertIncludes(foundation, "--system-titlebar-font-size: 12px", "Classic titles use the Chicago 12-pixel face");
test.assertIncludes(foundation, "--system-titlebar-control-art-offset-y: calc((var(--system-titlebar-control-size) - var(--system-titlebar-title-height)) / 2)", "Classic aligns the native control art with the title field inside its larger hit target");
test.assertIncludes(windows, "grid-template-rows: var(--system-titlebar-title-height)", "The larger title-bar hit targets cannot enlarge the painted title row");
test.assertIncludes(windows, "align-content: center", "The native title row stays centered inside the title-bar box");
test.assertMatches(responsive, /\.title-bar h1,\n\.title-bar h2 \{[^}]*font-size: var\(--system-titlebar-font-size\)/, "The later responsive layer preserves Chicago 12 in Classic title bars");
test.assertNotMatches(responsive, /html:lang\(zh-Hans\) \.title-bar h1,\nhtml:lang\(zh-Hans\) \.title-bar h2 \{\n  font-size: var\(--system-title-size\)/, "The final Chinese locale rule cannot enlarge Classic titles after native sizing");
test.assertMatches(windows, /\.title-bar h1,\n\.title-bar h2 \{[^}]*align-self: center/, "Classic window titles share the title-bar vertical center");
test.assertMatches(windows, /\.close-box,\n\.resize-box \{[^}]*align-self: center/, "Classic close and zoom hit targets share the title-bar vertical center");
test.assertMatches(liquid, /body\[data-theme="liquid-glass"\] \.close-box,\nbody\[data-theme="liquid-glass"\] \.resize-box \{[^}]*align-self: center;[^}]*margin: 0;/, "Liquid close and zoom lamps use grid centering instead of a manual top offset");

// The grabber is part of the corner it lives in, so it follows the corner
// system rather than a number of its own. Two halves: where the corner belongs
// to the display there is nothing to grab, and where the corner belongs to the
// window the arc is concentric with it. Reported from the owner's phone, where
// a 14px arc crossed a corner the window no longer rounded at all.
test.assertMatches(responsive, /\.is-mobile-fullscreen \.grow-box,\s*\n\s*\.is-mobile-system-page \.grow-box \{\s*\n\s*display: none;/,
  "a full-screen phone surface offers no resize control, in any era's grammar");
test.assertIncludes(liquid, "--grow-box-arc-inset: 4px;", "the Liquid Glass arc keeps one inset from the window edge");
test.assertIncludes(liquid, "--grow-box-arc-radius: calc(var(--window-radius) - var(--grow-box-arc-inset));",
  "and takes the radius the window's own corner leaves it, so the two curves are concentric");
test.assertMatches(liquid, /body\[data-theme="liquid-glass"\] \.grow-box::before \{[\s\S]{0,420}width: var\(--grow-box-arc-radius\);[\s\S]{0,900}border-radius: 0 0 var\(--grow-box-arc-radius\) 0;/,
  "which is the size and the curve the arc is actually drawn at");
test.assertIncludes(foundation, "--system-titlebar-control-focus-outline: 0", "Classic title-bar controls do not expose a browser-coloured focus rectangle around the full hit target");
test.assertIncludes(foundation, "--system-titlebar-control-focus-shadow: none", "Classic title-bar focus does not manufacture a second oversized frame");
test.assertIncludes(windows, "--system-titlebar-control-art-offset-x: var(--system-titlebar-close-art-offset-x)", "The close box sits at the native leading inset while retaining its larger hit target");
test.assertIncludes(windows, "--system-titlebar-control-art-offset-x: var(--system-titlebar-resize-art-offset-x)", "The zoom box sits at the native trailing inset while retaining its larger hit target");
test.assertMatches(wireup, /bar\.addEventListener\("dblclick"[\s\S]*const win = bar\.closest\s*\("\.window"\);\s*if \(win\) toggleCollapsed\(win, true\);/, "Double-clicking an ordinary title bar keeps the separate WindowShade action");
test.assertMatches(wireup, /win\.querySelector\("\.resize-box"\)\?\.addEventListener\("click", \(\) => \{\s*zoomWindow\(win\);/, "The right-side title-bar box invokes Zoom, not WindowShade");

// Platinum collapse box: one shared DOM control, hidden by default, opened
// and painted only by the Mac OS 8/9 recipe, wired to WindowShade not Zoom.
const themes = read("styles/65-appearance-themes.css");
// Platinum-only chrome that loads with the Platinum sheet, not at boot.
const platinumUtility = read("styles/65-platinum-utility.css");
const aquaThemes = read("styles/67-aqua-appearance.css");
const bigSur = read("styles/68-big-sur-appearance.css");
test.assertIncludes(html, 'class="shade-box" aria-label="Collapse" data-i18n-aria-label="collapse"', "Every full window carries the collapse box in the shared DOM");
test.assertIncludes(en, 'collapse: "Collapse"', "English has the collapse box accessible label");
// WindowShade's fixed Chinese pair is 收起 / 展开 (owner's WindowShade copy
// guide), never 折叠; minimize keeps its own word so the two verbs stay two.
test.assertIncludes(zh, 'collapse: "收起"', "Chinese has the collapse box accessible label");
test.assertIncludes(foundation, "--system-titlebar-shade-slot: 0px", "The collapse-box slot is closed by default");
test.assertIncludes(foundation, "--system-titlebar-shade-display: none", "The collapse box is hidden outside eras that own it");
test.assertMatches(themes, /--system-titlebar-control-slot: 16px;[\s\S]*?--system-titlebar-shade-slot: 16px;\s*\n\s*--system-titlebar-shade-display: block;/, "Platinum uses measured 16px lanes for its 11px boxes and 5px visual gaps");
test.assertMatches(themes, /--system-titlebar-control-size: 11px;\s*\n\s*--system-titlebar-control-art-size: 11px;/, "Platinum Close, Zoom, and WindowShade boxes share the native 11px size");
test.assertMatches(themes, /--system-titlebar-close-art-offset-x: 0px;\s*\n\s*--system-titlebar-resize-art-offset-x: 0px;/, "Platinum glyph offsets remain valid CSS lengths inside calc()");
test.assertMatches(wireup, /win\.querySelector\("\.shade-box"\)\?\.addEventListener\("click", \(\) => \{\s*toggleCollapsed\(win\);/, "The collapse box invokes WindowShade");
test.assertNotMatches(wireup, /shade-box[\s\S]{0,120}zoomWindow/, "The collapse box never falls back to Zoom");
// A missing closing brace once left this rule nested inside the classic
// grow-box rule — valid-looking CSS that never painted (salvaged guard,
// stash@{2} "mark optics").
test.assertNotMatches(
  themes,
  /body\[data-theme-family="classic"\]\[data-lineage~="platinum"\] \.grow-box \{[^}]*body\[data-lineage~="platinum"\] \.title-bar \.shade-box::after/,
  "The Platinum WindowShade mark is a top-level painter, not an unreachable rule nested inside the grow box"
);
test.assertMatches(platinumUtility, /body\[data-lineage~="platinum"\] \.title-bar \.resize-box::after \{[^}]*width: var\(--titlebar-zoom-mark-width, 6px\);[^}]*height: var\(--titlebar-zoom-mark-height, 6px\);[^}]*right top \/ 1px 6px no-repeat,[^}]*left bottom \/ 6px 1px no-repeat\);/, "Platinum draws the real six-pixel lower-left Zoom corner");
test.assertMatches(platinumUtility, /body\[data-lineage~="platinum"\] \.title-bar \.shade-box::after \{[^}]*width: 9px;[^}]*height: 3px;[^}]*left top \/ 9px 1px no-repeat,[^}]*left bottom \/ 9px 1px no-repeat;/, "Platinum draws WindowShade's two native nine-pixel rules");
test.assertIncludes(themes, "right top / var(--system-titlebar-control-slot-right, calc(var(--system-titlebar-control-slot) + var(--system-titlebar-shade-slot))) 100% no-repeat", "Platinum clears the striped title field behind both right-side Zoom and WindowShade boxes (a window without them narrows the slot, re-audit X3)");
test.assertMatches(themes, /body\[data-lineage~="platinum"\] \.title-bar:not\(\.spine-title-row\) \{[^}]*var\(--titlebar-gutter\)[^}]*var\(--titlebar-slot-zoom\)[^}]*calc\(var\(--titlebar-gutter\) - var\(--titlebar-slot-zoom\)\);/, "Platinum restores the fourth WindowShade lane after responsive title-bar rules — the Writing Flow rail's lamp-less row stays on its own template");

// The title is centred on the whole bar, so the two ends reserve the same
// width and a control slot only exists when its control is in the DOM.
test.assertMatches(windows, /--titlebar-gutter: max\(\s*var\(--system-titlebar-control-slot\),\s*calc\(var\(--titlebar-slot-zoom\) \+ var\(--titlebar-slot-shade\)\)\s*\);/, "Both ends of the title bar reserve the same width so the title lands on the bar's centre");
test.assertMatches(windows, /\.title-bar:not\(:has\(> \.resize-box\)\) \{\s*--titlebar-slot-zoom: 0px;/, "A window with no Zoom box reserves no Zoom slot");
test.assertMatches(windows, /\.title-bar:not\(:has\(> \.shade-box\)\) \{\s*--titlebar-slot-shade: 0px;/, "A window with no WindowShade box reserves no WindowShade slot");
test.assertMatches(themes, /--system-titlebar-inactive-control-visibility: hidden;\s*\n\s*--system-titlebar-inactive-control-opacity: 1;/, "Platinum background windows erase their title-bar boxes like the finished Mac OS 9 CSS reference");
test.assertMatches(windows, /\.shade-box:focus,[\s\S]*\.shade-box:focus-visible \{[^}]*--system-titlebar-control-focus/, "WindowShade shares the title-bar keyboard focus painter");

// Owner ruling 2026-11-01: the seven Mac OS X eras draw red, yellow and green
// together at the left; the green lamp follows Close, offset in 88-desk-dock.css.
// Snow Leopard scopes its rules by lineage so the Aqua-family children that
// descend from it inherit them.
for (const [theme, scope] of [["aqua", 'data-theme="aqua"'], ["snow-leopard", 'data-lineage~="snow-leopard"']]) {
  test.assertMatches(aquaThemes, new RegExp(`body\\[${scope}\\] \\.title-bar > \\.close-box \\{[^}]*grid-column: 1;[^}]*justify-self: start;`), `${theme} keeps Close on the left edge`);
  test.assertMatches(aquaThemes, new RegExp(`body\\[${scope}\\] \\.title-bar > \\.resize-box \\{[^}]*grid-column: 1;[^}]*justify-self: start;`), `${theme} puts the green lamp at the left`);
}
// Big Sur states the column through the base tokens (the geometry budget keeps
// placement in the base sheet), and the base rules below consume them.
// The lamps' column keeps its width; the empty right one gives way in a
// narrow window, so a title moves right of the lamps instead of truncating.
test.assertMatches(bigSur, /body\[data-theme="big-sur"\] \.window > \.title-bar \{[^}]*grid-template-columns: minmax\(var\(--titlebar-gutter\), 1fr\) minmax\(0, max-content\) minmax\(0, 1fr\);[^}]*--titlebar-close-column: 1;[^}]*--titlebar-zoom-column: 1;[^}]*--titlebar-zoom-justify: start;/, "big-sur keeps Close and the green lamp together at the left");
test.assertNotIncludes(bigSur, "minimize-box", "Big Sur paints no minimize lamp and opens no slot for one");
// Liquid Glass keeps its own 18px end cells; the three-lamp bar widens them (88-desk-dock.css).
test.assertMatches(liquid, /body\[data-theme="liquid-glass"\] \.title-bar \{[^}]*grid-template-columns: 18px minmax\(0, 1fr\) 18px;/, "liquid-glass keeps two end cells around the title");
test.assertMatches(liquid, /body\[data-theme="liquid-glass"\] \.close-box \{[^}]*justify-self: start;/, "liquid-glass keeps Close on the left edge");
test.assertMatches(liquid, /body\[data-theme="liquid-glass"\] \.resize-box \{[^}]*justify-self: start;/, "liquid-glass puts the green lamp at the left");
test.assertNotMatches(liquid, /--titlebar-(close|zoom|minimize)-column:|minimize-box/, "liquid-glass moves no lamp off its edge column and draws no minimize lamp");
test.assertMatches(windows, /\.title-bar > \.close-box \{[^}]*grid-column: var\(--titlebar-close-column, 1\);/, "the base puts Close in the first column");
test.assertMatches(windows, /\.title-bar > \.resize-box \{[^}]*grid-column: var\(--titlebar-zoom-column, 3\);\s*justify-self: var\(--titlebar-zoom-justify, end\);/, "the base puts Zoom in the column after the title, at its end");
test.assertMatches(themes, /body\[data-theme="yosemite"\] \.title-bar > \.close-box \{[^}]*grid-column: 1;[^}]*justify-self: start;/, "Yosemite keeps Close on the left edge");
test.assertMatches(themes, /body\[data-theme="yosemite"\] \.title-bar > \.resize-box \{[^}]*grid-column: 1;[^}]*justify-self: start;/, "Yosemite puts the green lamp at the left");
test.assertMatches(aquaThemes, /html\[data-theme="aqua"\],[\s\S]*?--system-titlebar-height: 22px;\s*\n\s*--system-titlebar-control-slot: 24px;/, "Jaguar uses its 22px pinstripe bar without reserving a missing three-lamp cluster");
test.assertMatches(aquaThemes, /html\[data-lineage~="snow-leopard"\],[\s\S]*?--system-titlebar-height: 22px;\s*\n\s*--system-titlebar-control-slot: 24px;/, "Snow Leopard uses its compact 22px silver bar without reserving a missing three-lamp cluster");
test.assertIncludes(aquaThemes, "#e2e2e2 0 1px, #d0d0d0 1px 3px", "Snow Leopard paints the sampled silver title-bar ramp");
test.assertMatches(themes, /html\[data-theme="yosemite"\],[\s\S]*?--system-titlebar-height: 22px;\s*\n\s*--system-titlebar-control-slot: 24px;/, "Yosemite uses the native-scale 22px flat title bar");
test.assertMatches(themes, /body\[data-theme="yosemite"\] \.title-bar > :is\(\.close-box, \.resize-box\) \{[^}]*border-radius: 50%;/, "Yosemite clips its flat traffic lights to circles");
// Big Sur's chrome is the one era whose sizes were calibrated against native
// captures on 2026-09-23 rather than inherited: the 512 Pixels macOS 11
// library images named by docs/01 are 2x, and TextEdit measures 29px to the
// bar's bottom hairline with the first lamp centre 14px in and 13px down on a
// 20px pitch. The 38px bar with 28px slots this era shipped with put those
// centres at 23px/20px. If either number moves, the era is being re-calibrated
// and the reference in docs/01 has to move with it.
test.assertMatches(bigSur, /html\[data-theme="big-sur"\],[\s\S]*?--system-titlebar-height: 29px;[\s\S]*?--system-titlebar-control-slot: 20px;[\s\S]*?--system-titlebar-padding-x: 4px;/, "Big Sur keeps its native-calibrated 29px bar, 20px lamp pitch and 4px leading inset");
// Every Mac OS X era paints its lamps from crops of its own captures
// (internal/evidence/drafts/lamp-fidelity/SOURCES.md): one rule in
// 88-desk-dock.css, each era answering with its own files.
const deskDock = read("styles/88-desk-dock.css");
const lampEras = { aqua: deskDock, "snow-leopard": deskDock, tiger: read("styles/67-tiger-appearance.css"), lion: deskDock, yosemite: deskDock, "big-sur": deskDock, "liquid-glass": deskDock };
for (const [era, sheet] of Object.entries(lampEras)) {
  // 10.0-10.2 draw a background lamp as the disabled ring, so Aqua has no separate inactive file.
  for (const part of ["close", "minimize", "zoom", ...(era === "aqua" ? [] : ["inactive"]), "disabled"]) {
    test.assertIncludes(sheet, `url("./assets/themes/${era}/lamp-${part}.png")`, `${era} paints its ${part} lamp from its own capture`);
  }
}
test.assert(!/--traffic-light-minimize-bg/.test(themes), "no era adds a third sprite lane to the traffic-light pair");
test.assertNotIncludes(themes, "radial-gradient(circle at 36% 30%", "Yosemite title-bar lamps never add a synthetic specular highlight");
test.assertMatches(deskDock, /\.title-bar:has\(> :is\(\.close-box, \.minimize-box, \.resize-box\):is\(:hover, :focus-visible\)\) > :is\(\.close-box, \.minimize-box, \.resize-box\):not\(:disabled\)::after \{\s*opacity: 1;/, "Pointer or keyboard on any lamp shows all three glyphs");
test.assertNotIncludes(zoomWindowContract, "toggleCollapsed", "Zoom never falls back to WindowShade on a narrow or fixed-size window");
test.assertMatches(windowManager, /(?:export )?function isZoomableWindow\(\s*win\s*\) \{[\s\S]*\.resize-box:not\(\[disabled\]\)/, "Zoom capability follows the title-bar Zoom box instead of the grow-box allowlist");
test.assertIncludes(html, 'aria-label="Zoom"', "Title-bar Zoom boxes expose their actual semantic name");
test.assertNotIncludes(html, 'aria-label="Resize"', "No Zoom box is announced as the separate grow/resize action");
test.assertIncludes(foundation, "--window-border: 1px solid var(--ink)", "Classic window frames keep the native one-pixel outer hairline");
test.assertIncludes(foundation, "--window-frame-track-border: 1px solid var(--ink)", "Classic scroll-bar lanes use one-pixel seams");
test.assertMatches(responsive, /\.window \{[^}]*border: var\(--window-border\)/, "The later responsive layer cannot restore the old two-pixel window border");
test.assertMatches(responsive, /\.title-bar \{[^}]*border-bottom: var\(--window-frame-track-border\)/, "The later responsive layer keeps the title-bar bottom seam at one native pixel");
test.assertNotMatches(responsive, /\.window,\n\.writing-spine-panel,\n\.spine-toolbox-panel \{[^}]*border: var\(--system-border\)/, "The final responsive window rule no longer shares the two-pixel panel border");
test.assertIncludes(foundation, "--active-window-shadow: none", "Classic windows do not invent a drop shadow absent from System 6");
test.assertMatches(responsive, /\.window \{[^}]*box-shadow: var\(--active-window-shadow\)/, "Later window layers preserve the active-window shadow contract");
test.assertMatches(responsive, /\.writing-spine-panel \{[^}]*border: 0;[^}]*box-shadow: none;/, "Writing Flow's transparent placement wrapper cannot double its panel frame or shadow");
test.assertMatches(responsive, /\.spine-toolbox-panel \{[^}]*border: var\(--window-border\);[^}]*box-shadow: var\(--active-window-shadow\);/, "Writing Flow's visible panel shares Classic window frame weight");
test.assertNotMatches(responsive, /\.title-bar,\n\.spine-title-row \{[^}]*border-bottom: 2px solid var\(--ink\)/, "The late title-bar layer cannot restore a two-pixel seam");
test.assertMatches(windows, /\.window-frame-arrow\.is-up \{[^}]*background-size: var\(--window-frame-arrow-up-art-size, 1px 1px, 3px 1px, 5px 1px, 7px 1px\)/, "Classic scroll arrows fall back to stepped 1-bit pixels, never to smooth diagonals");
// System 6 had no resize pointer at all: the arrow stays an arrow.
test.assertMatches(
  windows,
  /\.grow-box \{[^}]*cursor: default/,
  "The grow box does not invent a modern resize cursor"
);
test.assertMatches(
  windowManager,
  /if \(outline\) \{\s*sizeWindowOutline\(outline, width, height\);\s*return;/,
  "While an outline is up, the window itself does not reflow"
);
test.assertMatches(
  windowManager,
  /if \(outline\) \{\s*outline\.remove\(\);\s*applyWindowSize\(pendingWidth, pendingHeight\);/,
  "Releasing the grow box commits the outlined frame"
);
test.assertIncludes(
  windowManager,
  'outline.style.setProperty("--outline-left"',
  "Outline geometry travels as custom properties, not inline layout styles"
);

// Moving a window speaks the same language as sizing one.
test.assertMatches(
  wireup,
  /const outline = compactViewport \|\| !themeHasCapability\("native-window-outline"\)\s*\?\s*null\s*:\s*createWindowOutline\(rect\)/,
  "window dragging follows the active Appearance capability; compact phones move live"
);
test.assertMatches(
  wireup,
  /if \(outline\) \{\s*positionWindowOutline\(outline, left, top\);\s*return;/,
  "While the move outline is up, the window itself stays put"
);
test.assertMatches(
  wireup,
  /if \(outline\) \{\s*outline\.remove\(\);\s*applyWindowPosition\(pendingLeft, pendingTop\);/,
  "Releasing the title bar moves the window to the outlined position"
);

// Every document window's content area is framed.
for (const marker of [
  'class="finder-grid project-disk-grid window-frame-scroller"',
  'class="window-pane finder-grid window-frame-scroller"',
  'class="window-pane finder-grid help-folder-grid window-frame-scroller"',
  'class="window-pane finder-grid applications-grid window-frame-scroller"',
  'class="window-pane finder-grid disk-grid window-frame-scroller"',
  'class="finder-grid document-icon-grid window-frame-scroller"',
  'class="trash-list window-frame-scroller"',
  'class="finder-grid project-cd-grid window-frame-scroller"',
  'class="finder-grid text-disk-grid window-frame-scroller"',
]) {
  test.assertIncludes(html, marker, `Document window content area is framed: ${marker}`);
}

// Sizing and lanes are the same fact: a window that can be sized shows the two
// lanes whose corner cell is the grow box, so dialogs and desk accessories —
// which System 6 opens at one size — are not resizable and carry no zoom box.
for (const dialog of ["pageSetup", "printDirectory", "importUtility", "findPath", "dictionary", "chatFile"]) {
  test.assertMatches(
    read("app/core/config.js"),
    new RegExp(`resizableWindowNames: Object\\.freeze\\(\\[(?:(?!\\]\\))[\\s\\S])*?\\]\\)`),
    `resizable list is readable while checking ${dialog}`
  );
  test.assert(
    !read("app/core/config.js")
      .split("resizableWindowNames")[1]
      .split("]),")[0]
      .includes(`"${dialog}"`),
    `${dialog} is a dialog: no grow box, so it is not resizable`
  );
}

// The lanes belong to the window: the content region and everything below it —
// a composer, an ask row — leaves room for them.
test.assertMatches(frameBars, /(?:export )?function markFrameReserve\(\s*scroller\s*,\s*win\s*\)/, "Reserve is marked per window region, not just on the scroller");
test.assertMatches(
  windows,
  /\.window \.is-frame-margin \{\s*border-right: var\(--window-frame-reserve\) solid transparent/,
  "A framed region stops at the vertical lane"
);
test.assertMatches(
  windows,
  /\.window \.is-frame-tail \{\s*border-bottom: var\(--window-frame-reserve\) solid transparent/,
  "The bottom-most region stops at the horizontal lane"
);
test.assertMatches(
  windows,
  /\.window \.composer\.is-frame-margin \{\s*border-right: var\(--clio-composer-border\)/,
  "ClioTalk's own framed composer keeps its visible right edge"
);
test.assertMatches(
  windows,
  /\.window \.composer\.is-frame-tail \{\s*border-bottom: var\(--clio-composer-border\)/,
  "ClioTalk's own framed composer keeps its visible bottom edge"
);
test.assertIncludes(html, 'class="window-pane messages window-frame-scroller"', "ClioTalk's message list carries the window's lanes");

// A split window's lanes belong to its bottom-right region, and some of those
// regions are rebuilt at runtime — so they are named here, not in the markup,
// and the bars re-resolve them instead of holding a stale reference.
test.assertMatches(frameBars, /(?:export )?const frameHostSelectors\s*=\s*\{/, "Rebuilt surfaces name their frame region in one table");
for (const [win, selector] of [
  ["teachText", ".teachtext-editor-container"],
  ["reader", "#reader-content"],
  ["scrapbook", "#scrap-form"],
  ["systemHelp", "#system-help-detail"],
]) {
  test.assertIncludes(frameBars, `${win}: "${selector}"`, `${win}'s lanes belong to its bottom-right region`);
}
test.assertMatches(
  frameBars,
  /const next = window\.AISystem6FinderColumns\?\.frameHost\(win, axis\) \|\| win\.querySelector\(selector\);/,
  "The bars look their region up again rather than holding it"
);
test.assertMatches(
  frameBars,
  /scroller\.classList\.add\("is-frame-scroll-surface"\)/,
  "Whatever actually scrolls gives up its own scroll bar to the lane"
);
test.assertMatches(
  windows,
  /\.window \.is-frame-scroll-surface \{\s*scrollbar-width: var\(--window-frame-scrollbar-width\)/,
  "That hand-over is a token, so glass and phones keep native bars"
);
// Every write inside a sync can re-trigger the observers watching the window.
test.assertMatches(
  frameBars,
  /if \(frame\) return;\s*frame = requestAnimationFrame/,
  "Frame syncs are coalesced, so observer feedback cannot spin"
);

// A framed window needs a grow box, or the corner cell is a dead square: Help
// Folder carried a zoom box without one.
test.assertMatches(
  read("app/core/config.js"),
  /resizableWindowNames: Object\.freeze\(\[[^\]]*"helpFolder"/,
  "Help Folder can be sized like its sibling Finder windows"
);

// Action rows sit above the framed content area — a row below it would put the
// grow box next to buttons instead of at the end of the scroll bars.
for (const [source, selector, label] of [
  [apps, ".trash-pane > .button-row", "Trash"],
  [apps, ".project-cd-pane > .button-row", "Project CD"],
  [windows, ".text-disk-pane > .button-row", "File Floppy"],
]) {
  test.assertMatches(
    source,
    new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{[^}]*border-bottom: var\\(--pane-actions-border-bottom\\)`),
    `${label}'s action row is the seam above its content area`
  );
}
test.assertMatches(
  html,
  /<div class="window-pane trash-pane">\s*<div class="button-row">/,
  "Trash's action row comes before its list in the markup, not after"
);

// The content area may never impose a floor of its own; that is what pushed the
// bottom lane and the corner out of the Documents window.
test.assertMatches(
  windows,
  /\.window \.window-frame-scroller \{[^}]*min-height: 0/,
  "A framed content area can always shrink to the frame"
);

// A window dragged shorter than its opening height still has to show the bottom
// lane and the corner, so the pane's opening height is a basis, not a floor.
test.assertMatches(
  icons,
  /\.window-pane\.project-disk-pane \{[^}]*min-height: 0;\s*flex-basis: 430px/,
  "Project Hard Disk's pane can shrink inside a smaller frame"
);

// WindowShade is a vertical state change. A narrow screen must not turn an
// application window into Writing Spine's deliberately tiny 116px tab.
test.assertIncludes(
  responsive,
  "width: var(--window-shade-width, 116px);",
  "WindowShade uses the window's captured width while Writing Spine keeps the compact fallback"
);
test.assertMatches(
  windowManager,
  /(?:export )?function toggleCollapsed\(\s*win\s*,\s*animate\s*=\s*false\s*\) \{[\s\S]*getBoundingClientRect\(\)[\s\S]*setInlineStyleValue\(win, "--window-shade-width", `\$\{width\}px`\)[\s\S]*classList\.add\("is-collapsed"\)/,
  "WindowShade captures the rendered frame before hiding the window body"
);
// The shade rolls up and down in place. A centring transform, or a compact
// layout that re-anchors a collapsed window from the viewport to the desk,
// moved the title bar out from under the pointer — the second double-click
// then missed it and the shade could not be unrolled.
test.assertMatches(
  windowManager,
  /(?:export )?function toggleCollapsed\(\s*win\s*,\s*animate\s*=\s*false\s*\) \{[\s\S]*keepWindowCornerAfterShade\(win, before\)/,
  "WindowShade restores the window corner it was rolled from"
);
test.assertMatches(
  windowManager,
  /(?:export )?function keepWindowCornerAfterShade\(\s*win\s*,\s*before\s*\) \{[\s\S]*win\.style\.transform = "none"/,
  "the shade corner is held in the window's own positioning context"
);
// Expand, the orphan release and reopening a shaded window share one restore
// (windowshade.test.mjs owns that shape). What matters here is that the captured
// width is still released on the way out, so a window that shaded wide comes
// back to its responsive width rather than keeping the captured one.
test.assertMatches(
  windowManager,
  /classList\.remove\("is-collapsed"\);\s*restoreWindowShadeDimensions\(win\)/,
  "Unshading releases the captured width so responsive layout can resume"
);
test.assertMatches(
  windowManager,
  /(?:export )?function restoreWindowShadeDimensions\(\s*win\s*\) \{[\s\S]*?setInlineStyleValue\(win, "--window-shade-width", ""\)/,
  "the shared shade restore is what releases the captured width"
);

// A finger does not grow the title bar. Every appearance keeps, on a phone and
// a tablet, installed or in a tab, the bar height and the controls it draws on
// the desk: the owner's decision of 2026-09-26, which reverted the 44px bars of
// 2026-09-22/23, the lamp padding built for them, and Platinum's 40px touch
// boxes of 2026-09-05. A new touch rule that resizes the bar or its boxes has
// to come with a new decision.
const titleBarTouchGrowth = /\.title-bar[^{}]*\{[^}]*(?:min-height: 44px|--system-titlebar-control-size: (?:40|44)px|--system-titlebar-control-slot: 44px)/;
for (const [name, css] of [["60-responsive", responsive], ["65-appearance-themes", themes]]) {
  test.assert(!titleBarTouchGrowth.test(css), `${name} does not grow the title bar or its controls for a finger`);
}
test.assert(!/--titlebar-touch-|--system-titlebar-lamp-size/.test(`${responsive}${themes}${liquid}${aqua}`), "no appearance carries the reverted touch-lamp recipe");
test.assert(!/html\[data-installed\] \.grow-box/.test(responsive), "an installed app keeps the era's grow box");

// NeXTSTEP's desk objects stand in for the menu bar; a phone has no desk, but a
// mouse desk of 640x540 or more (an 800x600 display) is still one (floats()).
const nextstep = read("styles/69-nextstep-appearance.css");
const nextstepShell = read("styles/nextstep-shell.css");
test.assertMatches(nextstep, /@media \(min-width: 861px\) and \(not \(\(hover: none\) and \(pointer: coarse\) and \(max-height: 660px\)\)\), \(hover: hover\) and \(pointer: fine\) and \(min-width: 640px\) and \(min-height: 540px\) \{[^@]*body\[data-theme="nextstep"\] \.menu-bar \{\s*display: none;/, "NeXTSTEP hides the shared menu bar only on a desk");
test.assertMatches(nextstepShell, /@media \(max-width: 860px\) and \(not \(\(hover: hover\) and \(pointer: fine\) and \(min-width: 640px\) and \(min-height: 540px\)\)\), \(hover: none\) and \(pointer: coarse\) and \(max-height: 660px\) \{\s*\.nextstep-menu-palette,\s*\.nextstep-dock,\s*\.nextstep-desk-row \{ display: none;/, "a phone takes the floating main menu, the Dock column and the desk row off the one window");
test.assertIncludes(nextstep, "grid-template-columns: var(--system-titlebar-control-size) minmax(0, 1fr) var(--system-titlebar-control-size);", "NeXTSTEP's end lanes are the era's control width everywhere");

test.finish();
