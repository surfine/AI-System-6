import { installTrBridge } from "../helpers/i18n-bridge.mjs";
import vm from "node:vm";
import { admittedApplicationGroup, createFeatureTest, read, windowApp } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("clio-chart");
// The window and its table model are TypeScript now (packages/desk-islands);
// this contract runs the shipped bundle and reads what it does, not its source.
const bootstrap = read("app.js");

// The module is an app module: it expects the desk's own translator and the
// current language, and it loads from the shipped lazy bundles the way the desk
// loads it (template §6: run it, not read it). The contract supplies the
// smallest pair that keeps the placeholder labels readable instead of
// undefined.
const context = vm.createContext({
  console,
  TextDecoder,
  AbortController,
  setTimeout,
  clearTimeout,
  queueMicrotask,
  location: { hash: "", pathname: "/", search: "" },
  currentLanguage: "zh",
  // The desk's translator fills placeholders; the contract's stand-in keeps the
  // arguments visible so a message about a row can be asserted by its row.
  t: (key, ...args) => (args.length ? `${key}: ${args.join(" ")}` : key),
  btoa,
  encodeURIComponent,
  escapeHtml: (value) => String(value === null || value === undefined ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
});
context.window = context;
context.structuredClone = structuredClone;
installTrBridge(context);
Object.assign(context, { TextEncoder, TextDecoder, atob });
context.registerEditHistory = (name, entry) => { context.editHistories = { ...(context.editHistories || {}), [name]: entry }; };
// The loader line: the Preact runtime, its own lazy bundle that holds the
// window, then the module that installs it, then the drawing canvas.
for (const file of [
  "app/islands/desk-runtime.js",
  "app/islands/desk-clio-chart.js",
  "app/core/edit-history.js",
  "app/core/edit-snap.js",
  "app/core/edit-embeds.js",
  "app/features/clio-chart.js",
  "app/features/clio-diagram.js",
]) {
  vm.runInContext(read(file), context, { filename: file });
}
const chart = context.window.AISystem6ClioChart;
const diagramApi = context.window.AISystem6ClioDiagram;

test.assert(!!chart, "the module exposes window.AISystem6ClioChart");

// Real numbers from the Notebookcheck MacBook Air 15 M5 review, including the
// blanks: those machines genuinely have no Steel Nomad / Blender result.
const REVIEW_TABLE = [
  '<!-- cliochart: bars, reference="MacBook Air 15 M5" -->',
  "",
  "| 机型                  | Steel Nomad | Blender Classroom * | 续航 (h) |",
  "| --------------------- | ----------- | ------------------- | -------- |",
  "| MacBook Pro 14 M5     | 1125        | 68                  |          |",
  "| MacBook Air 15 M5     | 1070        | 76.3                | 17.2     |",
  "| MacBook Air 15 M4     |             | 103                 | 16.5     |",
  "| Surface Laptop 7 15   | 910         |                     | 17.7     |",
  "| ~ Subnotebook 类平均   | 572 (184-1095, n=31) | 121.9      | 14       |",
].join("\n");

const parsed = chart.parseTable(REVIEW_TABLE);
test.assert(!!parsed, "a Markdown table with a config comment parses");

// --- The round-trip contract ----------------------------------------------
test.assert(
  chart.serializeTable(chart.parseTable(REVIEW_TABLE)) === REVIEW_TABLE,
  "serialize(parse(x)) === x byte for byte when nothing changed"
);

const NO_CONFIG_TABLE = [
  "| Device | Score |",
  "|---|---|",
  "| A | 10 |",
  "| B | 20 |",
].join("\n");
test.assert(
  chart.serializeTable(chart.parseTable(NO_CONFIG_TABLE)) === NO_CONFIG_TABLE,
  "a compact table with no padding and no config survives the round trip"
);

const CRLF_TABLE = NO_CONFIG_TABLE.replace(/\n/g, "\r\n");
test.assert(
  chart.serializeTable(chart.parseTable(CRLF_TABLE)) === CRLF_TABLE,
  "CRLF line endings are preserved"
);

const touched = chart.parseTable(REVIEW_TABLE);
chart.setCell(touched, 1, 0, "1088");
const rewritten = chart.serializeTable(touched);
const beforeLines = REVIEW_TABLE.split("\n");
const afterLines = rewritten.split("\n");
const changedLines = afterLines.filter((line, index) => line !== beforeLines[index]);
test.assert(changedLines.length === 1, "editing one cell rewrites exactly one line");
test.assertIncludes(changedLines[0] || "", "1088", "the rewritten line carries the new value");
test.assertIncludes(changedLines[0] || "", "| MacBook Air 15 M5     |", "the rewritten line keeps the original column alignment");

// --- "Never invent a number" at the parser level ---------------------------
const blankRow = parsed.rows.find((row) => row.label === "MacBook Air 15 M4");
test.assert(blankRow.cells[0].text === "" && blankRow.cells[0].value === null, "an empty cell parses as unknown, not as 0");

const cleared = chart.parseTable(REVIEW_TABLE);
chart.setCell(cleared, 0, 0, "");
test.assert(cleared.rows[0].cells[0].value === null, "clearing a cell yields unknown, never 0");

const unreadable = chart.parseTable(REVIEW_TABLE);
chart.setCell(unreadable, 0, 0, "~1.5k");
test.assert(
  unreadable.rows[0].cells[0].unparsed && unreadable.rows[0].cells[0].text === "~1.5k",
  "an unreadable cell is flagged, not silently dropped or guessed"
);

// --- Notebookcheck's typography is our syntax ------------------------------
test.assert(parsed.columns[1].lower === true, "a column header ending in * means smaller is better");
test.assert(parsed.columns[1].name === "Blender Classroom", "the * is not part of the column name");
test.assert(parsed.columns[2].unit === "h", "a parenthesised column header supplies the unit");
test.assert(parsed.rows[4].aggregate === true, "a row label starting with ~ is an aggregate reference row");
test.assert(parsed.rows[4].cells[0].value === 572, "an aggregate cell keeps its headline value");
test.assert(
  parsed.rows[4].cells[0].range[0] === 184 && parsed.rows[4].cells[0].range[1] === 1095,
  "a parenthesised range is parsed for the min-max extension"
);
test.assert(parsed.rows[4].cells[0].sample === 31, "n= is parsed as the sample size");

const minimumCell = chart.parseTable(
  ["| Radio | Throughput |", "|---|---|", "| A | 1794 (min: 1717) |", "| B | 1600 |"].join("\n")
);
test.assert(minimumCell.rows[0].cells[0].minimum === 1717, "(min: …) is parsed as a lower bound");

const uncertain = chart.parseTable(
  ["| Device | Watt |", "|---|---|", "| A | 2.09 ? |", "| B | 3.76 |"].join("\n")
);
test.assert(uncertain.rows[0].cells[0].uncertain === true, "a ? marks the value uncertain");
test.assert(uncertain.rows[0].cells[0].value === 2.09, "an uncertain value is still a value");

const score = chart.parseTable(
  ["| Criterion | Rating |", "|---|---|", "| Chassis | 88 / 98 → 90% |", "| Keyboard | 91 |"].join("\n")
);
test.assert(
  score.rows[0].cells[0].score.raw === 88 && score.rows[0].cells[0].score.normalized === 90,
  "raw / max → normalized keeps all three numbers"
);

const traceTable = chart.parseTable(
  ["<!-- cliochart: trace -->", "", "| Seconds | Watts |", "|---|---|", "| 0 | 4.2 |", "| 1 | |", "| 2 | 6.8 |"].join("\n")
);
test.assert(chart.isChartable(traceTable), "a numeric first column is accepted as a trace axis");
test.assert(traceTable.rows[1].cells[0].value === null, "a missing trace point remains a gap, never an interpolated value");

// --- Shape, sort and paste: the artifact, not the DOM ----------------------
// Adding a row or a column rebuilds the block's text, so the contract can read
// what a shape change produces without a browser.
const grown = chart.shapeApply(parsed, "insert-row", { index: 0 });
test.assert(grown && grown.split("\n").length === REVIEW_TABLE.split("\n").length + 1, "inserting a row adds exactly one line");
const grownTable = chart.parseTable(grown);
const grownLabels = grownTable.rows.map((row) => row.label);
test.assert(grownLabels[0] === "MacBook Pro 14 M5" && grownLabels[2] === "MacBook Air 15 M5", "the existing rows keep their order around the new one");
test.assert(/clio_chart_template_object/.test(grownLabels[1]), "the new row is a labelled placeholder, not a plausible number");
test.assert(grownTable.rows[1].cells.every((cell) => cell.text === ""), "and every cell of it is empty, never a made-up figure");
test.assert(grownTable.rows.every((row) => row.cells.length === grownTable.columns.length), "the new row keeps the table's width");
test.assert(chart.serializeTable(chart.parseTable(grown)) === grown, "the rebuilt block is idempotent like any other table");

const narrow = chart.shapeApply(chart.parseTable(["| Device | Score |", "|---|---|", "| A | 10 |", "| B | 20 |"].join("\n")), "delete-row", { index: 0 });
test.assert(narrow && chart.parseTable(narrow).rows.map((row) => row.label).join(",") === "B", "deleting a row removes that row only");
test.assert(chart.shapeApply(chart.parseTable(["| Device | Score |", "|---|---|", "| A | 10 |"].join("\n")), "delete-row", { index: 0 }) === null, "the last remaining row is never deleted");
test.assert(chart.shapeApply(chart.parseTable(["| Device | Score |", "|---|---|", "| A | 10 |"].join("\n")), "delete-column", { index: 0 }) === null, "the last remaining column is never deleted");

const widened = chart.shapeApply(parsed, "insert-column", { index: 0 });
const widenedTable = chart.parseTable(widened);
test.assert(widenedTable.columns.length === parsed.columns.length + 1, "inserting a column widens the header");
test.assert(widenedTable.rows.every((row) => row.cells.length === widenedTable.columns.length), "and every row with it");
test.assert(widenedTable.rows.every((row) => row.cells[1].text === ""), "the new column starts empty in every row");

const reordered = chart.shapeApply(parsed, "move-row", { from: 0, to: 1 });
const order = chart.parseTable(reordered).rows.map((row) => row.label);
test.assert(order[0] === "MacBook Air 15 M5" && order[1] === "MacBook Pro 14 M5", "a moved row changes the file's order");
test.assert(chart.shapeApply(parsed, "move-row", { from: 1, to: 1 }) === null, "moving a row onto itself is not an edit");
test.assert(chart.moveRow(0, 1) === false, "row order stays the file's business until the chart draws the file's order");

// A spreadsheet paste is the highest-volume way data arrives, so the reader has
// to survive the shapes a spreadsheet actually quotes.
const quoted = chart.delimitedRows('Device,Note,Score\n"A, Inc.","two\nlines",10\n', ",");
test.assert(quoted.length === 2, "a quoted line break does not split the row");
test.assert(quoted[1][0] === "A, Inc.", "a quoted delimiter stays inside its cell");
test.assert(quoted[1][1] === "two\nlines", "a quoted newline stays inside its cell");
test.assert(chart.delimitedRows('"He said ""no"""\t2\n', "\t")[0][0] === 'He said "no"', "a doubled quote is one quote");

const converted = chart.delimitedToMarkdown('Device,Note,Score\n"A, Inc.","two, lines",10\n"B, Ltd.",ok,20\n');
test.assert(chart.isChartable(chart.parseTable(converted)), "a CSV whose cells hold commas still becomes a chartable table");
test.assert(chart.parseTable(converted).rows[0].label === "A, Inc.", "and the quoted comma stays inside the label");

// --- The projection as a portable drawing ---------------------------------
const barsSvg = chart.projectionSvg(parsed, "bars");
test.assert(barsSvg.startsWith("<svg") && barsSvg.endsWith("</svg>"), "a projection serializes to one self-contained SVG");
test.assert(barsSvg.includes("<pattern"), "the drawing carries its own patterns, so it needs no stylesheet");
test.assert(barsSvg.includes("MacBook Pro 14 M5") && barsSvg.includes("1125"), "and its own labels and values");
// The xmlns is a namespace, not a fetch: what must be absent is any reference
// the renderer would have to go and get.
test.assert(!barsSvg.includes("xlink:href") && !/<image\b/.test(barsSvg) && !/url\(\s*["']?https?:/.test(barsSvg), "with nothing external to fetch");
test.assert(barsSvg.includes("role=\"img\"") && barsSvg.includes("aria-label"), "and a name for assistive technology");
["matrix", "grid", "trace", "score"].forEach((projection) => {
  const drawn = chart.projectionSvg(parsed, projection);
  test.assert(drawn.startsWith("<svg") && drawn.endsWith("</svg>"), `the ${projection} projection draws its own page`);
  test.assert(drawn.includes("<text"), `the ${projection} projection carries readable text`);
});

const stagePage = chart.stageMarkdown(parsed, "bars");
test.assert(stagePage.includes("data:image/svg+xml;base64,"), "the stage page embeds the drawing as an image");
test.assert(stagePage.includes("<!-- _class: evidence"), "and declares the evidence layout");
const stageEmbed = context.window.AISystem6EditEmbeds.parseEmbeds(stagePage)[0];
test.assert(stageEmbed?.kind === "chart" && /MacBook Air 15 M5/.test(stageEmbed.data.markdown), "and carries the source table as an editable chart copy");
test.assert(stageEmbed.data.markdown.includes("bars"), "the copy remembers the projection it was drawn with");
test.assert(chart.svgBase64("A&B") === Buffer.from("A&B", "utf8").toString("base64"), "the encoder survives non-ASCII and markup");

// The bars projection is markup without a DOM in it, so the contract can read
// what the reader would actually see.
const barsDrawn = chart.barsMarkup(parsed, { column: 0, sortMode: "desc", descending: true });
test.assert((barsDrawn.markup.match(/clio-chart-bar /g) || []).length === 4, "every measured row gets exactly one bar");
test.assert(barsDrawn.markup.includes('data-pattern="0"') && barsDrawn.markup.includes("is-reference"), "the reference object keeps the solid pattern and the row marker");
test.assert(barsDrawn.markup.includes("clio-chart-extension"), "a measured range draws its extension");
test.assert(barsDrawn.missing.includes("MacBook Air 15 M4"), "a column with a blank states which row was not measured");
const twoRow = chart.parseTable(["| Device | Score |", "|---|---|", "| Slow | 10 |", "| Fast | 90 |"].join("\n"));
const names = (markup) => [...markup.matchAll(/clio-chart-row-name"[^>]*>(?:▶ )?([^<]*)</g)].map((match) => match[1].trim());
test.assert(names(chart.barsMarkup(twoRow, { column: 0, sortMode: "desc", descending: true }).markup)[0] === "Fast", "a ranking draws the highest value first");
test.assert(names(chart.barsMarkup(twoRow, { column: 0, sortMode: "source" }).markup)[0] === "Slow", "sort=source draws the file's own order instead");
const zeroMax = chart.barsMarkup(chart.parseTable(["| Device | Score |", "|---|---|", "| A | 0 |", "| B | 0 |"].join("\n")), { column: 0 });
test.assert(!/width:NaN%/.test(zeroMax.markup) && !/width:-/.test(zeroMax.markup), "a column of zeros draws zero-length bars, never NaN or a negative width");

// The other four projections are markup too, so each one can be read back.
const matrixMarkup = chart.matrixMarkup(parsed, { column: 0 });
test.assert(matrixMarkup.includes("clio-chart-matrix") && matrixMarkup.includes("is-rollup"), "the matrix draws its grid and its computed rollup row");
test.assert(matrixMarkup.includes("clio-chart-rollup-note") || matrixMarkup.includes("clio_chart_rollup_note"), "and says the rollup was computed, not measured");
test.assert(chart.traceMarkup(traceTable, {}).includes("clio-chart-trace-line"), "the trace draws its series as paths");
test.assert(chart.traceMarkup(traceTable, {}).includes('class="clio-chart-axis"'), "with axes");
const gridMarkup = chart.gridMarkup(parsed, { column: 0 });
test.assert(gridMarkup.includes("clio-chart-spatial-cell") && gridMarkup.includes("data-density"), "the spatial grid draws one cell per object with a density");
test.assert(gridMarkup.includes("clio-chart-spatial-summary"), "and states its maximum, average and minimum");
const scoreMarkup = chart.scoresMarkup(parsed, { column: 2 });
test.assert(scoreMarkup.includes("clio-chart-score-row"), "the score projection draws its rows");
test.assert(scoreMarkup.includes("clio_chart_score_no_total") || scoreMarkup.includes("clio-chart-score-note"), "and refuses to invent a weighted total");

// The spatial grid maps a measured minimum to the empty pattern, the midpoint
// to 50% dots and an unmeasured cell to its own nonnumeric state. Read from the
// drawing the real renderer produces (the function itself is TypeScript now).
const densityTable = chart.parseTable(
  ["| Device | Score |", "|---|---|", "| A | 0 |", "| B | 50 |", "| C | 100 |", "| D | |"].join("\n")
);
const densities = [...chart.gridMarkup(densityTable, { column: 0 }).matchAll(/data-density="([^"]+)"/g)].map((match) => match[1]);
test.assert(densities[0] === "0", "the spatial grid maps the minimum to the empty pattern");
test.assert(densities[1] === "50", "the spatial grid maps the midpoint to 50% dots");
test.assert(densities[3] === "missing", "the spatial grid gives missing data its own nonnumeric state");

// --- Config comment --------------------------------------------------------
test.assert(parsed.reference === "MacBook Air 15 M5", "the reference object comes from the config comment");
const inferred = chart.parseTable(NO_CONFIG_TABLE);
test.assert(inferred.reference === "A" && inferred.config.reference === "", "an inferred reference is derived, never written into the config");

const untouchedConfig = chart.parseTable(NO_CONFIG_TABLE);
test.assert(
  chart.serializeTable(untouchedConfig) === NO_CONFIG_TABLE,
  "merely looking at a chart never writes a config comment into the file"
);

const configured = chart.parseTable(NO_CONFIG_TABLE);
chart.setConfig(configured, { percent: "max" });
test.assertIncludes(
  chart.serializeTable(configured),
  "<!-- cliochart: bars, percent=max -->",
  "changing a setting writes the config comment"
);

const flagged = chart.parseTable(REVIEW_TABLE);
chart.setColumnLower(flagged, 2, true);
test.assertIncludes(chart.serializeTable(flagged), "续航 (h) *", "marking a column smaller-is-better writes the * back");

// --- Zero-mark recognition -------------------------------------------------
test.assert(chart.isChartable(parsed), "a label-plus-numbers table is recognised without any marker");
const prose = chart.parseTable(
  ["| Step | What it does |", "|---|---|", "| One | opens the disk |", "| Two | reads the file |"].join("\n")
);
test.assert(!chart.isChartable(prose), "a table with no numeric column is not offered as a chart");

const document = [
  "# 轻薄本横评",
  "",
  "先看跑分。",
  "",
  NO_CONFIG_TABLE,
  "",
  "差距最扎眼的其实不是跑分。",
].join("\n");
const blocks = chart.findTables(document);
test.assert(blocks.length === 1, "a chartable table is found inside a longer document");
test.assert(blocks[0].text === NO_CONFIG_TABLE, "the found block covers exactly the table lines");

const handedBack = chart.replaceBlock(document, blocks[0], chart.serializeTable(blocks[0].table));
test.assert(handedBack === document, "handing an untouched table back leaves the document byte-identical");

const edited = chart.parseTable(blocks[0].text, blocks[0].start);
chart.setCell(edited, 0, 0, "11");
const editedDocument = chart.replaceBlock(document, blocks[0], chart.serializeTable(edited));
test.assert(
  editedDocument.split("\n").filter((line, index) => line !== document.split("\n")[index]).length === 1,
  "writing an edit back into the document touches one line and leaves the prose alone"
);

// --- Percentages must reproduce the published review figures ---------------
// Notebookcheck expresses the gap as a share of the reference: (v-base)/base,
// and (base-v)/base for a smaller-is-better metric. The renderer's own delta is
// read from the bars it draws, so the published figures are checked through the
// shipped path rather than a re-declared copy of the formula.
const PUBLISHED = [
  '<!-- cliochart: bars, reference="MacBook Air 15 M5" -->',
  "",
  "| 机型 | Steel Nomad | Blender Classroom * |",
  "| --- | --- | --- |",
  "| MacBook Air 15 M5 | 1070 | 76.3 |",
  "| MacBook Pro 14 M5 | 1125 | 68 |",
  "| Surface Laptop 7 15 | 910 | 103 |",
  "| ThinkPad X9-15 | 808 | 121.9 |",
  "| ~ Subnotebook 类平均 | 572 | |",
  "| Galaxy Book4 Edge 16 | 534 | |",
].join("\n");
const publishedTable = chart.parseTable(PUBLISHED);
const publishedBars = (column) => chart.barsMarkup(publishedTable, { column, sortMode: "source" }).markup;
const deltaOf = (markup, rowName) => {
  const row = markup.split('<div class="clio-chart-row').find((part) => part.includes(rowName));
  return (String(row || "").match(/<em>([^<]*)<\/em>/) || [])[1] || "";
};

// Steel Nomad, reference MacBook Air 15 M5 = 1070 Points (higher is better).
const steelNomad = publishedBars(0);
test.assert(deltaOf(steelNomad, "MacBook Pro 14 M5") === "+5%", "Steel Nomad: MacBook Pro 14 M5 reads +5% as published");
test.assert(deltaOf(steelNomad, "Surface Laptop 7 15") === "-15%", "Steel Nomad: Surface Laptop 7 15 reads -15% as published");
test.assert(deltaOf(steelNomad, "ThinkPad X9-15") === "-24%", "Steel Nomad: ThinkPad X9-15 reads -24% as published");
test.assert(deltaOf(steelNomad, "Subnotebook 类平均") === "-47%", "Steel Nomad: the Subnotebook class average reads -47% as published");
test.assert(deltaOf(steelNomad, "Galaxy Book4 Edge 16") === "-50%", "Steel Nomad: Galaxy Book4 Edge 16 reads -50% as published");

// Blender Classroom, reference = 76.3 Seconds (smaller is better).
const blender = publishedBars(1);
test.assert(deltaOf(blender, "MacBook Pro 14 M5") === "+11%", "Blender: a faster machine reads +11%, not +12%");
test.assert(deltaOf(blender, "Surface Laptop 7 15") === "-35%", "Blender: a slower machine reads -35% as published");
test.assert(deltaOf(blender, "ThinkPad X9-15") === "-60%", "Blender: the class average reads -60% as published");

// --- Wiring contracts ------------------------------------------------------
const html = read("index.html");
const manifest = read("tooling/runtime-manifest.mjs");
const styleManifest = read("tooling/style-manifest.mjs");
const menus = read("app/data/menus.js");
const windowRegistrySource = read("app/core/window-registry.js");
const actions = read("app/core/actions.js");
const config = read("app/core/config.js");
const integrity = read("app/core/system-integrity-guidance.js");
const chatMessages = read("app/core/chat-messages.js");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");
const dictionary = read("app/data/system-dictionary.js");
const css = read("styles/87-clio-chart.css");
const foundationCss = read("styles/00-foundation.css");
const liquidCss = read("styles/70-liquid-glass.css");

test.assertIncludes(html, 'data-i18n="clio_chart_bars_short"', "ClioChart supplies short phone projection labels");

test.assertIncludes(manifest, '"app/features/clio-chart.js"', "the module is registered as a lazy runtime path");
test.assertNotIncludes(html, "app/features/clio-chart.js", "a lazy module is never added to the startup script tags");
test.assertIncludes(manifest, '"app/features/clio-diagram.js"', "the drawing canvas is a lazy runtime path too");
test.assertNotIncludes(html, "app/features/clio-diagram.js", "and never a startup script tag");
test.assertIncludes(styleManifest, '"styles/87-clio-chart.css"', "the stylesheet is in the style manifest");
test.assertMatches(config, /createLazyModuleLoader\("AISystem6ClioChartLoaded", \[[^\]]*"app\/features\/clio-chart\.js", "app\/features\/clio-diagram\.js"\], false, \["styles\.clio-chart\.css"[^\]]*\]\)/, "the lazy loader brings the stylesheet with the module");
// The sheet also dresses one ClioStage element: .clio-stage-chart-slide is added
// when a slide carries a chart snapshot, and a restored session can bring that
// snapshot back without ClioChart having been opened this boot. ClioStage must
// therefore pull the same sheet, or a restored chart slide loses its styling.
// The intent is "this loader pulls the chart sheet", not the exact array: the
// deck's theme module now rides along with the same loader.
test.assertMatches(
  config,
  /createLazyModuleLoader\("AISystem6ClioStageLoaded", \[[^\]]*app\/features\/clio-stage\.js[^\]]*\], false, \["styles\.clio-chart\.css"[^\]]*\]\)/,
  "ClioStage pulls the chart stylesheet for a restored chart slide"
);
test.assertIncludes(styleManifest, '"styles.clio-chart.css"', "the stylesheet ships as its own lazy bundle, off the boot payload");
test.assertIncludes(html, 'data-window="clioChart"', "the window is declared in index.html");
test.assert(windowApp("clioChart") === "clioChart", "the window maps to its own application");
// ClioChart is lazy, so its menu set is registered by its own module rather
// than shipped in the shell's eager table (the same shape doom, micropolis,
// one-more-tune, clio-paint, openttd and bonsai-city already use).
test.assert(!menus.includes("clioChart: clioChartMenus"), "the shell no longer carries rows for a window that is not open");
test.assertIncludes(menus, 'menuItem("see-as-chart", "clio_chart_see_as_chart")', "TeachText carries the menu twin of the in-body button");
test.assertIncludes(read("app/core/app-admissions.js"), '"open-clio-chart"', "the open action is admitted through the shared table");
test.assertIncludes(html, 'id="teachtext-chart-owner"', "TeachText shows who owns the table block");

["clio_chart_title", "clio_chart_label", "clio_chart_see_as_chart", "clio_chart_not_measured", "clio_chart_rollup_note"].forEach((key) => {
  test.assert(en.includes(`${key}:`) && zh.includes(`${key}:`), `${key} exists in both languages`);
});
// The title bar carries the brand alone, the way ClioStage established; the
// Chinese name lives on the label key every other surface uses.
// The numeric guardrail is a product rule, not a prompt-time nicety.
test.assertIncludes(integrity, "不得增补、外推、插值、四舍五入", "the Chinese guardrail forbids inventing numbers");
test.assertIncludes(integrity, "do not add, extrapolate, interpolate, round", "the English guardrail forbids inventing numbers");
test.assertIncludes(integrity, "never treated as 0", "an empty cell may never become a zero");

// Bars must survive an engine that never runs the animation.
test.assertNotIncludes(css, "transition: width", "bar length is never animated as a layout property");

// --- v2 projections and reveal mode ---------------------------------------
[
  ["clio-chart-trace-view", "trace"],
  ["clio-chart-grid-view", "grid"],
  ["clio-chart-score-view", "score"],
].forEach(([id, projection]) => {
  test.assertIncludes(html, `id="${id}"`, `the ${projection} projection has a visible control`);
  });
["clio-chart-view-1", "clio-chart-view-2", "clio-chart-view-3", "clio-chart-view-4", "clio-chart-view-5", "clio-chart-reverse"].forEach((id) => {
  test.assertIncludes(actions, `id: "${id}"`, `${id} is registered as an application shortcut`);
  });

test.assertIncludes(chatMessages, "function clioTalkHasChartableTable", "ClioTalk detects chartable assistant tables");
test.assertIncludes(chatMessages, 'tr("clio_chart_make_chart")', "assistant tables expose the Make Comparison Chart command");
test.assertMatches(chatMessages, /await (?:window\.AISystem6LazyLoader\.)?ensureClioChartModule\(\)/, "the reverse ClioTalk handoff loads the lazy module");
test.assertIncludes(chatMessages, "window.AISystem6ClioChart?.open?.({ markdown: content", "the reverse handoff passes the original Markdown");

{
  // Sending a chart to ClioStage opens an ordinary unsaved deck -- the chart
  // rides as an embed, not a frozen snapshot. The stage module is marked loaded
  // (the page's own lazy-loader flag), so the handoff hands its payload to the
  // stage API this test reads instead of building the deck in the boot DOM.
  const { createAppBootVm } = await import("../helpers/app-boot-vm.mjs");
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  await vmw.run("AISystem6LazyLoader.ensureClioChartModule()");
  const result = JSON.parse(await vmw.run(`(async () => {
    window.__stageOpen = null;
    // The page's browser provides btoa; the boot DOM does not. The chart svg
    // rides the stage page as a data URL, so the encoder is needed here.
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    window.btoa = globalThis.btoa = (value) => {
      const bytes = new TextEncoder().encode(String(value));
      let out = "";
      for (let i = 0; i < bytes.length; i += 3) {
        const b1 = bytes[i];
        const b2 = bytes[i + 1];
        const b3 = bytes[i + 2];
        out += alphabet[b1 >> 2];
        out += alphabet[((b1 & 3) << 4) | ((b2 ?? 0) >> 4)];
        out += b2 === undefined ? "=" : alphabet[((b2 & 15) << 2) | ((b3 ?? 0) >> 6)];
        out += b3 === undefined ? "=" : alphabet[b3 & 63];
      }
      return out;
    };
    window.AISystem6ClioStageLoaded = true;
    window.AISystem6ClioStage = {
      confirmDiscard: () => true,
      open: (value) => { window.__stageOpen = value; },
    };
    restoreClioChartText(["| 项目 | 数值 |", "| --- | --- |", "| 甲 | 1 |", "| 乙 | 2 |", ""].join(String.fromCharCode(10)));
    const sent = await sendClioChartToStage();
    delete window.AISystem6ClioStageLoaded;
    return JSON.stringify({ sent, payload: window.__stageOpen });
  })()`));
  test.assert(
    result.sent === true
      && result.payload?.sourceKind === "generated"
      && result.payload?.temporary === true
      && String(result.payload?.markdown || "").includes("![ClioChart:")
      && String(result.payload?.markdown || "").includes("data:image/svg+xml;base64,")
      && String(result.payload?.markdown || "").includes("<!-- _class: evidence light -->")
      && !("chartSnapshot" in (result.payload || {})),
    "a chart page is an ordinary page now: no frozen-snapshot path in ClioStage",
  );
}

[
  "clio-chart-bars-view",
  "clio-chart-matrix-view",
  "clio-chart-trace-view",
  "clio-chart-grid-view",
  "clio-chart-score-view",
  "clio-chart-source-view",
].forEach((id) => {
  test.assertIncludes(html, `id="${id}"`, `${id} remains a visible projection option`);
});
test.assertIncludes(liquidCss, "--clio-chart-switcher-width: 100%", "Liquid Glass gives all projection options a full wrapping row");

// Classic and Liquid Glass are two chart materials over one geometry and data
// model. The theme layer only changes tokens; it does not fork chart selectors.
[
  "--clio-chart-surface",
  "--clio-chart-ink",
  "--clio-chart-rule",
  "--clio-chart-accent",
  "--clio-chart-mark-border",
  "--clio-chart-pattern-paper",
  "--clio-chart-focus-shadow",
  "--clio-chart-solid-fill",
  "--clio-chart-material-shadow",
  "--clio-chart-material-filter",
  "--clio-chart-typeface",
  "--clio-chart-pane-bg",
  "--clio-chart-radius",
  "--clio-chart-label-bg",
  "--clio-chart-density-75",
  "--clio-chart-spatial-label-size",
].forEach((token) => {
  // The typeface is the one token whose default lives at its consumers, as a
  // var() fallback: declared on :root it resolved --ui-font there, which is
  // always Chicago, and every era's chart drew in 1-bit type.
  if (token === "--clio-chart-typeface") {
    test.assertNotIncludes(foundationCss, `${token}:`, `${token} has no :root default that would pin Chicago`);
    test.assertIncludes(css, `var(${token}, var(--ui-font))`, `${token} falls back to the era's own face at the chart`);
  } else {
    test.assertIncludes(foundationCss, `${token}:`, `${token} has a Classic 1-bit default`);
    test.assertIncludes(css, `var(${token})`, `${token} is consumed by the chart stylesheet`);
  }
  test.assertIncludes(liquidCss, `${token}:`, `${token} has a Liquid Glass override`);
});
test.assertNotIncludes(
  liquidCss,
  "body[data-theme=\"liquid-glass\"] .clio-chart",
  "Liquid Glass does not fork ClioChart selectors; component tokens own the second theme"
);

// --- No dead controls, no inert windows -----------------------------------
const windows = read("app/core/window-manager.js");
const responsive = read("styles/60-responsive.css");

// A window restored from the previous session must not come back inert. The
// cross-cutting rule lives in tests/features/lazy-window-restore.test.mjs;
// here we only pin ClioChart's own end of it.
test.assertIncludes(windowRegistrySource, "clioChart: {", "ClioChart is in the lazy-window registry openWindow consults");
test.assertIncludes(windowRegistrySource, "window.AISystem6ClioChart?.attach?.()", "the restored window is wired before the user touches it");
test.assert(typeof chart.attach === "function", "the module exposes attach() for the restore path");

// The split handle is the app's existing figure, not a second one. Reusing
// .tdi-shell / .tdi-rail / .tdi-grabber + setupTdiRailResize() is what supplies
// the drag, the arrow-key step, aria-valuenow, the clamp and the saved width.
test.assertIncludes(html, 'class="tdi-shell clio-chart-split"', "the split uses the shared TDI shell");
test.assertIncludes(html, 'class="tdi-rail clio-chart-grid-pane"', "the grid pane is the shared TDI rail");
test.assertMatches(html, /class="tdi-grabber" id="clio-chart-splitter"/, "the handle is the shared TDI grabber");
test.assertNotIncludes(css, "--clio-chart-grid-width", "the bespoke split variable is gone; --tdi-rail-width drives the rail");
// The header row is part of the table, so it is edited in the same grid.
test.assert(typeof chart.setColumnText === "function", "column headers are editable through the model");

const renamed = chart.parseTable(REVIEW_TABLE);
chart.setColumnText(renamed, 0, "Steel Nomad (Points) *");
const renamedOut = chart.serializeTable(renamed);
test.assertIncludes(renamedOut, "Steel Nomad (Points) *", "renaming a column writes the header back");
test.assert(renamed.columns[0].unit === "Points" && renamed.columns[0].lower === true, "the rewritten header supplies both the unit and the flag");
test.assert(
  renamedOut.split("\n").filter((line, index) => line !== REVIEW_TABLE.split("\n")[index]).length === 1,
  "renaming a column rewrites only the header line"
);

// The menu command must not depend on a module that has not loaded yet.
test.assertNotIncludes(
  windows,
  '"see-as-chart": winName === "teachText" && !!window.AISystem6ClioChart?.hasChartableTable?.()',
  "see-as-chart availability does not depend on the lazy module being loaded"
);
test.assertMatches(
  html,
  /class="btn details-bar-button is-hidden"[^>]*id="teachtext-see-as-chart"[^>]*hidden/,
  "TeachText keeps the in-body chart button hidden until the document contains a chartable Markdown table"
);
// The check the desk runs: the TeachText window's built bundle, which needs
// nothing but the Preact runtime to install its names (ClioChart stays unloaded).
const tableAvailabilityContext = { setTimeout, clearTimeout, queueMicrotask };
tableAvailabilityContext.window = tableAvailabilityContext;
vm.runInNewContext(read("app/islands/desk-runtime.js"), tableAvailabilityContext);
vm.runInNewContext(read("app/islands/desk-teachtext.js"), tableAvailabilityContext);
test.assert(
  typeof tableAvailabilityContext.teachTextHasChartableMarkdownTable === "function",
  "TeachText owns a lightweight Markdown-table availability check without loading ClioChart",
);
test.assert(
  !tableAvailabilityContext.teachTextHasChartableMarkdownTable("Ordinary prose\nwith no table."),
  "ordinary Markdown does not expose the in-body chart action"
);
test.assert(
  tableAvailabilityContext.teachTextHasChartableMarkdownTable(NO_CONFIG_TABLE),
  "a Markdown table with a header, divider, and data row exposes the in-body chart action"
);
test.assert(
  !tableAvailabilityContext.teachTextHasChartableMarkdownTable("A | B\n--- | ---\nordinary prose"),
  "a divider-looking fragment without a data row does not expose the chart action"
);
{
  const { createAppBootVm } = await import("../helpers/app-boot-vm.mjs");
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "chart-p", name: "C", documentTabs: [], activeDocumentTabIds: {} });
    activeProjectId = "chart-p";
    isProjectMounted = true;
    openTeachTextManuscriptWindow({ focus: true });
    if (teachTextBodyInput) teachTextBodyInput.value = ${JSON.stringify(NO_CONFIG_TABLE)};
    refreshTeachTextDocumentState();
    syncTeachTextChartAction();
  `);
  test.assert(
    vmw.run('document.getElementById("teachtext-see-as-chart")?.classList.contains("is-hidden")') === false
      || vmw.run('!document.getElementById("teachtext-see-as-chart")?.hidden'),
    "TeachText synchronizes the chart button whenever its document state refreshes",
  );
}

// Reverse Sort turns an order round. On a blank template there is no order,
// and the row used to stay black: it flipped a flag, repainted the same
// unmeasured rows in the same places and said nothing.
test.assert(
  typeof chart.canReverseSort === "function" && chart.canReverseSort() === false,
  "Reverse Sort reports itself unavailable while no table is loaded"
);
test.assertIncludes(
  read("app/core/balloon-help.js"),
  'if (action === "clio-chart-reverse-sort") return "balloon_disabled_chart_no_order";',
  "the greyed row names the measurement it wants, not the generic window reason"
);
["balloon_disabled_chart_no_order"].forEach((key) => {
  test.assert(en.includes(`${key}:`) && zh.includes(`${key}:`), `${key} exists in both languages`);
});
test.assertIncludes(
  bootstrap,
  "teachTextSeeAsChartButton,",
  "the startup bootstrap receives the chart button from the shared DOM handle registry"
);
test.assertMatches(
  html,
  /class="[^"]*\bteachtext-details-controls\b[^"]*"[\s\S]*?id="teachtext-see-as-chart"[\s\S]*?id="teachtext-chart-owner"[\s\S]*?<\/div>[\s\S]*?id="teachtext-status"/,
  "TeachText keeps chart controls grouped between the boundary and save status so the details bar stays on one row"
);

// A window the user can fill with a wide table has to be resizable. The grow
// box is only built for windows in this list, and the frame lanes it sits in
// need a scroller host to attach to.
const appConfig = read("app/core/config.js");
test.assertMatches(
  appConfig,
  /resizableWindowNames: Object\.freeze\(\[[\s\S]*?"clioChart"/,
  "the window is resizable, so it gets a grow box and the two frame lanes"
);
test.assertIncludes(
  html,
  'id="clio-chart-view" class="clio-chart-view window-frame-scroller"',
  "the chart view is the frame scroller the lanes and grow box measure against"
);

// The phone breakpoint lives with the app, because this file loads after the
// shared responsive layer and would otherwise lose the cascade.
test.assertNotIncludes(responsive, "clio-chart", "no ClioChart rules sit in the shared override layer");

// --- Templates and the editable source ------------------------------------
// A System 6 application opens with paper, not with a menu of things you could
// have opened. Templates live in File > New (run below, in the booted desk).
test.assert(admittedApplicationGroup("open-clio-chart") === "create", "ClioChart is a real entry in the Applications folder");

// A preset is a shape, not data: shipping plausible benchmark numbers would be
// the same invented-figure problem the guardrail exists to prevent. Templates
// load without the discovery heuristic (which an all-blank table fails), and
// user templates are ordinary documents; both run in the booted desk below.
[
  "clio_chart_template_folder",
  "clio_chart_source_invalid",
  "clio_chart_save_template",
  "clio_chart_trace",
  "clio_chart_grid",
  "clio_chart_score",
  "clio_chart_presentation",
  "clio_chart_make_chart",
  "clio_chart_send_stage",
].forEach((key) => {
  test.assert(en.includes(`${key}:`) && zh.includes(`${key}:`), `${key} exists in both languages`);
});
test.assertIncludes(dictionary, 'id: "clio-chart"', "System Help exposes ClioChart as a file-grounded comparison bench");
test.assertIncludes(dictionary, "A visible projection can be frozen and sent directly to ClioStage", "System Help documents the real Chart-to-Stage handoff");

// --- prose to chart: the model proposes, the source decides ---------------
// A chart drawn from prose keeps a value only when the source wrote it, in a
// sentence that also names the row. These run the real grounding function.
const PROSE = [
  "我们测了三台机器。MacBook Air 的续航是 17.2 小时，售价 8,999 元。",
  "ThinkPad X1 续航 14 小时，售价 12999 元。",
  "Surface Laptop 续航约 15 小时。",
].join("\n");
const groundedProse = chart.ground({
  title: "MacBook Air 续航最长",
  kind: "quantitative",
  subject: "机型",
  columns: [{ text: "续航", unit: "小时" }, { text: "售价", unit: "元" }],
  rows: [
    { label: "MacBook Air", cells: [{ text: "17.2", quote: "MacBook Air 的续航是 17.2 小时" }, { text: "8999", quote: "售价 8,999 元" }] },
    { label: "ThinkPad X1", cells: [{ text: "14 小时", quote: "" }, { text: "12999", quote: "ThinkPad X1 续航 14 小时，售价 12999 元" }] },
    { label: "Surface Laptop", cells: [{ text: "约 15", quote: "Surface Laptop 续航约 15 小时" }, { text: "9999", quote: "售价 9999 元" }] },
  ],
  reading: "续航差了 3.2 小时",
}, PROSE, { language: "zh" });
const proseTable = chart.parseTable(groundedProse.markdown);
const proseCell = (row, column) => proseTable.rows[row].cells[column].text;
test.assert(proseCell(0, 1) === "8999", "1,234 and 1234 are the same number: a thousands separator does not unground a value");
test.assert(proseCell(1, 0) === "14", "without a quote, a value is grounded by a source sentence holding both the value and the row's name");
test.assert(proseCell(2, 0) === "15 ?", "a hedged source value (约) is kept and marked uncertain, not rounded into certainty");
test.assert(proseCell(2, 1) === "", "a number the source never wrote is left blank, exactly like an unmeasured cell");
test.assert(groundedProse.blanked === 1 && groundedProse.kept === 5, "the grounding counts what it kept and what it cleared");
test.assert(groundedProse.reading === "", "a reading that states a computed number (3.2) is dropped, not shown");
test.assert(groundedProse.title === "MacBook Air 续航最长", "a title without invented numbers is kept");
test.assert(proseTable.columns[0].unit === "小时", "the unit lives in the column header");
test.assert(groundedProse.anchors.some((anchor) => anchor.row === 1 && anchor.column === 0 && anchor.quote.includes("ThinkPad X1")),
  "every kept cell carries the source sentence it stands on");

const elsewhere = chart.ground({
  kind: "quantitative",
  columns: [{ text: "分数" }],
  rows: [
    { label: "甲", cells: [{ text: "3" }] },
    { label: "乙", cells: [{ text: "17.2" }] },
  ],
}, PROSE, { language: "zh" });
test.assert(chart.parseTable(elsewhere.markdown).rows[1].cells[0].text === "",
  "digits that occur elsewhere in the text do not ground a value for a row the sentence never names");

const mixedUnits = chart.ground({
  kind: "quantitative",
  columns: [{ text: "收入", unit: "元" }],
  rows: [
    { label: "A 店", cells: [{ text: "1.2万", quote: "A 店收入 1.2万" }] },
    { label: "B 店", cells: [{ text: "8000元", quote: "B 店收入 8000元" }] },
  ],
}, "A 店收入 1.2万。B 店收入 8000元。", { language: "zh" });
test.assert(chart.parseTable(mixedUnits.markdown).rows[0].cells[0].text === "1.2万 ?",
  "a value written in another unit keeps its own unit and is marked uncertain instead of being converted");

const qualitative = chart.ground({
  kind: "qualitative",
  subject: "工具",
  columns: [{ text: "离线可用" }, { text: "导出" }],
  rows: [
    { label: "DocMap", cells: [{ text: "有", quote: "DocMap 离线可用" }, { text: "PDF 和 Markdown" }] },
    { label: "ClioStage", cells: [{ text: "—", quote: "ClioStage 需要模型" }, { text: "一键分享到云端" }] },
    { label: "Reader", cells: [{ text: "●" }, { text: "有" }] },
  ],
}, "DocMap 离线可用，导出 PDF 和 Markdown。ClioStage 需要模型。Reader 有时也行。", { language: "zh" });
const qualitativeTable = chart.tableFromGrounded(qualitative);
test.assert(qualitativeTable.rows[0].cells[1].text === "PDF 和 Markdown", "a qualitative cell keeps the source's own phrase");
test.assert(qualitativeTable.rows[1].cells[1].text === "", "a phrase the source never wrote is cleared from a qualitative cell");
test.assert(qualitativeTable.rows[1].cells[0].text === "—", "the three marks are the only non-source text a qualitative cell may hold");
test.assert(qualitativeTable.rows[0].cells[0].text === "●", "a yes word becomes the full mark, so every cell of one kind reads the same way");
test.assert(qualitativeTable.rows[2].cells[0].text === "", "a mark that points at no source words is cleared");
test.assert(qualitativeTable.rows[2].cells[1].text === "", "a one-character phrase does not count as the source saying it");
const borrowed = chart.ground({
  kind: "qualitative",
  columns: [{ text: "AI" }],
  rows: [
    { label: "Ulysses", cells: [{ text: "无", quote: "没有内置 AI" }] },
    { label: "Obsidian", cells: [{ text: "无", quote: "没有内置 AI" }] },
  ],
}, "Ulysses 没有内置 AI。Obsidian 靠插件。", { language: "zh" });
const borrowedTable = chart.parseTable(borrowed.markdown);
test.assert(borrowedTable.rows[0].cells[0].text === "—" && borrowedTable.rows[1].cells[0].text === "",
  "a reading borrowed from a sentence about another row is cleared");
test.assert(qualitativeTable.config.projection === "compare", "a qualitative matrix opens in the comparison projection");
test.assert(chart.isChartable(qualitativeTable), "a declared comparison table is chartable even with no numeric column");
test.assert(chart.serializeTable(chart.parseTable(chart.serializeTable(qualitativeTable))) === chart.serializeTable(qualitativeTable),
  "the comparison table survives the round trip");
const compareSvg = chart.projectionSvg(qualitativeTable, "compare", { ink: "#000", tint: "#eee", paper: "#fff" }, { heading: "两件工具" });
test.assert(compareSvg.startsWith("<svg") && compareSvg.includes("<circle") && !/https?:\/\/(?!www\.w3\.org)/.test(compareSvg),
  "the comparison drawing is a self-contained SVG with drawn marks");
test.assertIncludes(chart.compareMarkup(qualitativeTable), "clio_chart_mark_full", "marks carry a spoken name for screen readers");

const transposed = chart.orientForChart(chart.parseTable("| 指标 | 周报 | 月报 |\n|---|---|---|\n| 写作时间（小时） | 2 | 1 |\n| 协作请求（次/月） | 3 | 11 |"));
test.assert(transposed.rows.map((row) => row.label).join(",") === "周报,月报" && transposed.columns[0].unit === "小时",
  "metrics written down the side are turned round so one axis never mixes units");
test.assert(chart.deckProjection(transposed) === "matrix", "a deck page comparing two metrics across a few objects draws the matrix");
test.assert(chart.orientForChart(parsed) === parsed, "a table already written objects-down is left as it is");
const fitted = chart.projectionSvg(transposed, "matrix", { ink: "#000", tint: "#eee", paper: "transparent" }, { omitHeading: true, fit: true });
const fittedHeight = Number((fitted.match(/viewBox="0 0 1280 (\d+)"/) || [])[1]);
test.assert(fittedHeight > 0 && fittedHeight < 400, "a two-row drawing for a deck page is cropped to its content instead of a 720-tall canvas");
test.assert(!/font-size="30"/.test(fitted), "a drawing on a titled page carries no second title");

const suggest = (markdown) => chart.suggestProjection(chart.parseTable(markdown));
test.assert(suggest("| 年份 | 销量 |\n|---|---|\n| 2022 | 10 |\n| 2023 | 12 |\n| 2024 | 15 |") === "trace", "a time axis is drawn as a trace");
test.assert(suggest("| 机型 | 续航 |\n|---|---|\n| A | 10 |\n| B | 12 |") === "bars", "one metric across objects is ranked bars");
test.assert(suggest("| 机型 | a | b | c |\n|---|---|---|---|\n| A | 1 | 2 | 3 |\n| B | 4 | 5 | 6 |\n| C | 7 | 8 | 9 |") === "matrix", "several metrics across several objects is the matrix");
test.assert(suggest("| 项 | 评分 |\n|---|---|\n| 屏幕 | 88 / 98 -> 90% |\n| 续航 | 70 / 100 -> 70% |") === "score", "scores are drawn as scores");

const longSource = [`${"无数字的铺垫。".repeat(800)}`, "关键数据：A 为 42。", `${"更多铺垫。".repeat(800)}`].join("\n\n");
test.assert(chart.packSource(longSource, 3000).includes("A 为 42"), "a long text keeps its numeric paragraphs before anything else");
test.assert(chart.parseModelJson("```json\n{\"candidates\":[]}\n```").candidates.length === 0, "a fenced JSON answer still parses");
test.assert(chart.parseModelJson("not json") === null, "a non-JSON answer parses to nothing rather than throwing");


// --- concept drawings: boxes stand on sentences ------------------------------
const ESSAY = [
  "去年三月起，编辑部把周报改成了月报。",
  "过去每周五下午，每个人要花大约 2 小时写周报。全组 9 个人，一周就是 18 个小时。",
  "主编老陈在复盘会上说：我们写周报，是在给自己一种在推进的错觉。",
  "改制后的六个月里，跨组协作请求从每月 3 次增加到 11 次。",
].join("\n");
const drawn = diagramApi.ground({
  kind: "flow",
  title: "周报改成月报之后协作变多",
  why: "改版的因果",
  nodes: [
    { id: "a", label: "周报每人每周约 2 小时", quote: "每个人要花大约 2 小时写周报" },
    { id: "b", label: "全组每周 18 小时", quote: "全组 9 个人一周就是 18 个小时" },
    { id: "c", label: "协作 3 → 11 次/月", quote: "跨组协作请求从每月 3 次增加到 11 次" },
    { id: "d", label: "效率提升 266%", quote: "跨组协作请求从每月 3 次增加到 11 次" },
    { id: "e", label: "大家都很开心", quote: "团队氛围变得更好了" },
  ],
  edges: [{ from: "a", to: "b", label: "导致" }, { from: "b", to: "c" }, { from: "c", to: "d" }, { from: "d", to: "e" }],
  groups: [{ label: "成本", nodes: ["a", "b"] }, { label: "孤组", nodes: ["c"] }],
}, ESSAY);
const drawnIds = drawn.diagram.nodes.map((node) => node.id);
test.assert(drawnIds.join(",") === "a,b,c", "boxes are kept only when they stand on a source sentence and invent no number");
test.assert(drawn.dropped === 2, "the drawing counts the boxes it could not ground");
test.assert(drawn.diagram.nodes[1].quote.includes("18 个小时"), "a quote missing a comma still finds its sentence");
test.assert(drawn.diagram.edges.length === 2 && drawn.diagram.edges.every((edge) => drawnIds.includes(edge.from) && drawnIds.includes(edge.to)),
  "a wire to a box that was not drawn is not drawn either");
test.assert(drawn.diagram.edges[0].label === "导致", "a wire keeps its short label");
test.assert(drawn.diagram.groups.length === 1, "a group needs two boxes that were drawn");

const placed = diagramApi.layout(drawn.diagram, "flow");
diagramApi.kinds.forEach((kind) => {
  const redrawn = diagramApi.layout(placed, kind);
  test.assert(JSON.stringify(redrawn.nodes.map((node) => [node.id, node.label, node.quote])) === JSON.stringify(placed.nodes.map((node) => [node.id, node.label, node.quote]))
    && redrawn.nodes.every((node) => Number.isFinite(node.x) && Number.isFinite(node.y) && node.x >= 0),
  `changing the drawing to ${kind} moves boxes and keeps every label and source`);
});
const timelineDrawing = diagramApi.layout(placed, "timeline");
test.assert(timelineDrawing.nodes[0].x < timelineDrawing.nodes[1].x && timelineDrawing.nodes[1].x < timelineDrawing.nodes[2].x, "a timeline reads left to right in the order of the wires");

const partial = '{"candidates":[{"kind":"flow","nodes":[{"id":"a","label":"x","quote":"y"}],"edges":[]},{"kind":"tree","nodes":[],"title":"含 } 括号的字符串"},{"kind":"cycle","nodes":[{"id":"a","lab';
const streamed = diagramApi.streamCandidates(partial);
test.assert(streamed.length === 2 && streamed[1].kind === "tree", "each candidate is read the moment its object closes, while the next is still arriving");

const drawingSvg = diagramApi.svg(placed, { ink: "#000", tint: "#eee", paper: "#fff" }, { heading: "周报改月报" });
test.assert(drawingSvg.startsWith("<svg") && drawingSvg.includes("marker") && !/https?:\/\/(?!www\.w3\.org)/.test(drawingSvg), "a drawing exports as a self-contained SVG with arrowheads");
const outline = diagramApi.markdown(placed, "便签本");
test.assert(outline.includes("<!-- cliodiagram: flow -->") && outline.includes("出处：「每个人要花大约 2 小时写周报」"), "a saved drawing reads in TeachText as boxes with their sources");
test.assert(diagramApi.packSource(`## 一\n\n${"甲。".repeat(3000)}\n\n## 二\n\n数据是 42。`, 2000).includes("## 二"), "a long text keeps its headings for the main-line drawing");

const diagramSource = read("app/features/clio-diagram.js");
test.assertIncludes(diagramSource, "if (!quote || clioChartNumbersIn(label).some((value) => !quoted.includes(value)))", "a label may compress its sentence but never add a number to it");
test.assertIncludes(read("app/core/config.js"), '"app/features/clio-chart.js", "app/features/clio-diagram.js"]', "the drawing canvas loads with ClioChart");

// --- one-line edits: what changes, what is refused ---------------------------
const proposal = diagramApi.mergeProposal(placed, {
  kind: "timeline",
  nodes: [
    { id: "a", label: "周报：每人每周 2 小时" },
    { id: "b", label: "全组每周 99 小时" },
    { id: "z", label: "协作请求变多", quote: "跨组协作请求从每月 3 次增加到 11 次" },
    { id: "y", label: "大家很满意", quote: "团队士气高涨" },
  ],
  edges: [{ from: "a", to: "z" }, { from: "z", to: "y" }],
}, ESSAY);
test.assert(proposal.diagram.kind === "timeline" && proposal.diagram.nodes.every((node) => Number.isFinite(node.x)), "a proposal may change the way of drawing, and is placed again");
test.assert(proposal.diagram.nodes.find((node) => node.id === "a").quote === placed.nodes.find((node) => node.id === "a").quote, "a box the drawing already had keeps its source");
test.assert(proposal.diagram.nodes.find((node) => node.id === "b").label === placed.nodes.find((node) => node.id === "b").label, "a relabel that adds a number its source lacks is refused and the old label kept");
test.assert(proposal.added === 1 && proposal.refused.includes("大家很满意"), "a new box needs a source sentence; one without is refused and named");
test.assert(proposal.removed === 1 && !proposal.diagram.nodes.some((node) => node.id === "c"), "a box the proposal leaves out is counted as removed");
test.assert(proposal.diagram.edges.length === 1, "a wire to a refused box is not drawn");

const timelinePage = diagramApi.fromSlidePage("<!-- _class: timeline light -->\n\n## 改制经过\n\n- **去年三月** 周报改成月报\n- **六个月后** 协作请求每月 11 次\n- **下一步** 三问做成模板", "timeline", ESSAY);
test.assert(timelinePage?.kind === "timeline" && timelinePage.nodes.length === 3 && timelinePage.edges.length === 2, "a timeline page is drawn as a timeline of its own items");
test.assert(timelinePage.nodes[1].quote.includes("11 次"), "a drawn page's boxes look for the source sentence they came from");
const sidesPage = diagramApi.fromSlidePage("<!-- _class: columns light -->\n\n## 两种写法\n\n### 周报\n- 每周 2 小时\n\n### 月报\n- 每月约 1 小时", "columns", "");
test.assert(sidesPage?.kind === "compare" && sidesPage.cols.join("|") === "周报|月报", "a two-sided page is drawn as a comparison with its two headings");
test.assert(diagramApi.fromSlidePage("## 只有一句", "columns", "") === null, "a page that does not have two sides is left as it is");

// ---- The canvas's arrangement (edit kernel), run through the real module ----
{
  const run = (code) => vm.runInContext(code, context);
  const same = (actual, expected, message) => test.assert(actual === expected, `${message} (got ${JSON.stringify(actual)})`);
  diagramApi.load({
    kind: "flow", title: "t", groups: [], edges: [{ id: "e1", from: "a", to: "b", label: "" }],
    nodes: [
      { id: "a", label: "甲", quote: "甲", x: 100, y: 40, w: 110 },
      { id: "b", label: "乙", quote: "乙", x: 400, y: 90, w: 110 },
      { id: "c", label: "丙", quote: "丙", x: 700, y: 140, w: 110, locked: true },
    ],
  }, { temporary: true });
  run('clioDiagramState.selection = ["a", "b", "c"]; clioDiagramState.keyId = "b";');
  test.assert(diagramApi.arrange("align-top"), "Align runs on a selection of two or more unlocked boxes");
  const ys = run("JSON.stringify(clioDiagramState.diagram.nodes.map((node) => node.y))");
  same(ys, "[90,90,140]", "Align Top lines the selection up to the box clicked last, and a locked box stays put");
  same(diagramApi.undoLabel(), "edit_step_align", "the whole alignment is one named step");
  diagramApi.undo();
  same(run("clioDiagramState.diagram.nodes[0].y"), 40, "one undo puts every box back");
  run('clioDiagramState.selection = ["a"];');
  test.assert(!diagramApi.canArrange("align-left"), "Align needs two movable boxes");
  diagramApi.arrange("bring-front");
  same(run("clioDiagramState.diagram.nodes.at(-1).id"), "a", "Bring to Front draws the box last");
  run('clioDiagramState.diagram.nodes.find((node) => node.id === "b").hidden = true;');
  const svg = diagramApi.svg(diagramApi.current());
  test.assert(!svg.includes("乙") && svg.includes("甲"), "a hidden box is left out of the drawing a slide carries");
  test.assertNotIncludes(diagramApi.markdown(diagramApi.current()), "乙", "and out of the Markdown outline");
  test.assert(run("clioDiagramState.diagram.nodes.some((node) => node.id === 'b')"), "while it stays in the document");
}

// ---- A drawing's SVG carries the drawing (preserve editing) ------------------
{
  const drawing = { kind: "flow", title: "t", groups: [], edges: [{ id: "e1", from: "a", to: "b", label: "" }],
    nodes: [{ id: "a", label: "甲", quote: "甲", x: 100, y: 40, w: 110 }, { id: "b", label: "乙", quote: "", x: 400, y: 40, w: 110, hidden: true }] };
  const svg = diagramApi.svg(drawing);
  const back = diagramApi.fromSvg(svg);
  test.assert(back && back.nodes.length === 2 && back.nodes[1].hidden === true, "an SVG of a drawing opens back as the whole editable drawing, hidden boxes included");
  test.assert(diagramApi.fromSvg("<svg><metadata>x</metadata></svg>") === null, "any other SVG is not mistaken for one");
  test.assertNotIncludes(diagramApi.svg(drawing, {}, { preserve: false }), "clio-embed", "the data can be left out when asked");
}

// ---- Fill series and validation (gridcraft), executed --------------------
{
  const same = (actual, expected, message) => test.assert(JSON.stringify(actual) === JSON.stringify(expected), `${message} (got ${JSON.stringify(actual)})`);
  same(chart.series(["Q1", "Q2"], 4), ["Q3", "Q4", "Q1", "Q2"], "quarters continue and wrap");
  same(chart.series(["一月", "三月"], 2), ["五月", "七月"], "a named list keeps its step");
  same(chart.series(["第1轮"], 2), ["第2轮", "第3轮"], "text around one number counts on");
  same(chart.series(["2023", "2024"], 2), ["2025", "2026"], "years in the labels continue exactly");
  same(chart.series(["10", "12", "15"], 1, { estimate: true }), ["17?"], "data values continue their least-squares line, marked as an estimate");
  same(chart.series(["1.5", "2.0"], 1, { estimate: true }), ["2.5?"], "and keep the seeds' decimals");
  test.assert(chart.series(["42"], 3, { estimate: true }) === null, "one bare data value is not a series: nothing is invented");
  test.assert(chart.series(["A", "B"], 2) === null, "words that are not a known list do not fill");
  const rules = chart.parseValid(chart.formatValid([{ column: "续航 (h): 实测", min: 0, max: 24, level: "warn" }, { column: "分数", min: 0, max: null, level: "stop" }]));
  same(rules.map((rule) => [rule.column, rule.min, rule.max, rule.level]), [["续航 (h): 实测", 0, 24, "warn"], ["分数", 0, null, "stop"]], "column rules round-trip through the table's comment, even with a colon in the name");
  same(chart.cellViolation(rules[0], { text: "30", value: 30 }), "warn", "a value outside the range breaks the rule at the rule's level");
  same(chart.cellViolation(rules[0], { text: "", value: null }), "", "a blank cell is unknown, never invalid");
  same(chart.cellViolation(rules[1], { text: "未测", value: null }), "stop", "words in a ruled column break the rule");
  const ruled = chart.parseTable("<!-- cliochart: bars, valid=\"分数:0..100:stop\" -->\n\n| 机型 | 分数 | 备注 |\n| --- | --- | --- |\n| A | 120 | 1 |\n| B | 80 | x |\n");
  same(chart.invalidCells(ruled).map((cell) => [cell.row, cell.column, cell.level]), [[0, 0, "stop"], [1, 1, "info"]], "Circle Invalid finds rule breaks and non-numbers");
  test.assertIncludes(chart.serializeTable(ruled), 'valid="分数:0..100:stop"', "the rule is kept in the table's own comment");
}

// --- ClioChart in the booted desk -------------------------------------------
// The checks below run the shipped bundle inside the real desk (the eager
// bundle plus the lazy ClioChart module) and read what the person would see:
// the menu rows, the grid, the drawn projection, the status line. Nothing here
// stubs a name the real page lacks: the one page service replaced is the model
// transport (fetchModelPayload), and ClioStage's open() where a deck would be
// built.
const { createAppBootVm } = await import("../helpers/app-boot-vm.mjs");
const deskJson = async (vmw, code) => JSON.parse(await vmw.run(`(async () => JSON.stringify(await (async () => { ${code} })()))()`));
async function bootChartDesk({ load = true } = {}) {
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  // The browser provides btoa and atob; the boot DOM does not.
  vmw.context.btoa = (value) => btoa(String(value));
  vmw.context.atob = (value) => atob(String(value));
  if (load) await vmw.run("AISystem6LazyLoader.ensureClioChartModule()");
  return vmw;
}
// The window the person is working in: the menu bar and the runtime's
// availability rules both ask which window is active.
const activateChartWindow = (vmw, name = "clioChart") => vmw.run(`
  document.querySelectorAll(".window.is-active").forEach((win) => win.classList.remove("is-active"));
  AISystem6WindowManager.getWindow(${JSON.stringify(name)}).classList.add("is-active");
`);
const flatItems = (items) => (items || []).flatMap((item) => [item, ...flatItems(item.items)]);
const menuRows = (vmw) => deskJson(vmw, `
  return AISystem6MenuInternals.menuSetForApp("clioChart").map((menu) => ({ id: menu.id, items: (function walk(items) {
    return (items || []).flatMap((item) => [{ action: item.action || "", shortcutId: item.shortcutId || "", labelKey: item.labelKey || "", type: item.type, menuCondition: item.menuCondition || "" }, ...walk(item.items)]);
  })(menu.items) }));
`);
const SMALL = "| 机型 | 甲 | 乙 |\n|---|---|---|\n| A | 10 | 20 |\n| B | 12 | 22 |\n";
const THREE_SERIES = "| 机型 | 甲 | 乙 | 丙 |\n|---|---|---|---|\n| A | 10 | 20 | |\n| B | 12 | | 5 |\n| C | 15 | 25 | 7 |\n";

{
  // The module brings its own menu set and its own commands; before it loads the
  // shell carries neither.
  const cold = await bootChartDesk({ load: false });
  const coldRows = await menuRows(cold);
  test.assert(!coldRows.some((menu) => menu.items.some((item) => item.action === "clio-chart-bars")),
    "before the module loads the shell has no ClioChart rows");
  test.assert(!(await deskJson(cold, "return AISystem6Runtime.hasCommand('clio-chart-bars');")),
    "and no ClioChart commands");
  const vmw = await bootChartDesk();
  const rows = await menuRows(vmw);
  const chartMenu = rows.find((menu) => menu.id === "chart");
  test.assert(chartMenu && ["clio-chart-bars", "clio-chart-trace", "clio-chart-send-stage", "clio-chart-reverse-sort"].every((action) => chartMenu.items.some((item) => item.action === action)),
    "once loaded, the application owns a Chart menu with its projections and Send to ClioStage");
  const fileMenu = rows.find((menu) => menu.id === "file");
  const fileRow = (action) => fileMenu.items.find((item) => item.action === action);
  test.assert(fileRow("new-office-document")?.shortcutId === "new-office-document" && fileRow("new-office-document").menuCondition === "",
    "ClioChart's File menu carries 新建… ⌘N always");
  test.assert(fileRow("office-save-as-stationery")?.menuCondition === "cwk-on" && fileRow("hand-to-clio")?.menuCondition === "cwk-on",
    "and 存为文具… and 交给 Clio… only while a workbook is mounted");
  // The Applications-folder open action does what it says.
  test.assert(await deskJson(vmw, "return AISystem6Runtime.hasCommand('open-clio-chart');"), "the open action is registered with the module");
  await vmw.run("AISystem6Runtime.dispatchCommand('open-clio-chart')");
  await vmw.waitFor(() => vmw.run("AISystem6WindowManager.isOpen('clioChart')") === true);
  const opened = await deskJson(vmw, `
    const win = AISystem6WindowManager.getWindow("clioChart");
    return { hidden: win.classList.contains("is-hidden"), rows: document.querySelectorAll("#clio-chart-grid tbody tr").length, projection: AISystem6ClioChart.currentProjection(), chooser: !!document.querySelector(".clio-chart-chooser, #clio-chart-chooser") };
  `);
  test.assert(!opened.hidden && opened.rows >= 3 && opened.projection === "bars" && !opened.chooser,
    `Open ClioChart shows a blank comparison already on the grid, never a template chooser (got ${JSON.stringify(opened)})`);
  // The six numbered projection commands and Reverse Sort carry a visible menu row
  // and an application shortcut id.
  const chartItems = chartMenu.items;
  ["clio-chart-view-1", "clio-chart-view-2", "clio-chart-view-3", "clio-chart-view-4", "clio-chart-view-5", "clio-chart-reverse"].forEach((id) => {
    test.assert(chartItems.some((item) => item.shortcutId === id), `${id} is the shadow of a visible Chart menu row`);
  });
  // The presets live in File > New.
  const newFromTemplate = await deskJson(vmw, `
    const file = AISystem6MenuInternals.menuSetForApp("clioChart").find((menu) => menu.id === "file");
    const sub = file.items.find((item) => item.labelKey === "clio_chart_new_from_template");
    return sub ? sub.items.map((item) => item.action) : null;
  `);
  test.assert(JSON.stringify(newFromTemplate) === JSON.stringify(["cpu-gpu", "gaming", "battery-power", "noise-heat", "display", "rating", "blank"].map((id) => `clio-chart-new-${id}`)),
    `File > New from Template lists the seven presets in order (got ${JSON.stringify(newFromTemplate)})`);
}

const openChart = async (vmw, markdown) => {
  vmw.run(`AISystem6ClioChart.open({ markdown: ${JSON.stringify(markdown)} })`);
  await vmw.waitFor(() => vmw.run("AISystem6WindowManager.isOpen('clioChart')") === true);
  await activateChartWindow(vmw);
};
// The projections are Preact views now (view.tsx): read the nodes they drew,
// not the shim's innerHTML string, which only holds what was last assigned.
const tracePaths = (vmw) => vmw.run('[...document.querySelectorAll("#clio-chart-view path.clio-chart-trace-line")].map((path) => path.getAttribute("d"))');
const winKey = (vmw, init) => vmw.run(`(() => {
  const win = AISystem6WindowManager.getWindow("clioChart");
  const event = Object.assign({ type: "keydown", defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, target: win }, ${JSON.stringify(init)});
  win.dispatchEvent(event);
  return event.defaultPrevented;
})()`);

{
  const vmw = await bootChartDesk();
  await openChart(vmw, THREE_SERIES);
  // Trace: one line per series, and a line is never drawn across a measurement
  // that is missing.
  await vmw.run('AISystem6ClioChart.setProjection("trace")');
  const lines = await tracePaths(vmw);
  const count = (text, letter) => (text.match(new RegExp(letter, "g")) || []).length;
  test.assert(lines.length === 3, `the trace draws one line per series (got ${lines.length})`);
  test.assert(count(lines[0], "M") === 1 && count(lines[0], "L") === 2, `a complete series is one unbroken line (got ${lines[0]})`);
  test.assert(count(lines[1], "M") === 2 && count(lines[1], "L") === 0, `a series missing its middle value is two separate points, no line across the gap (got ${lines[1]})`);
  test.assert(count(lines[2], "M") === 1 && count(lines[2], "L") === 1 && !lines[2].startsWith("M52"), `a series that starts late starts where it was first measured (got ${lines[2]})`);
  // Spatial grid: the selected metric as one cell per object, with its density.
  await vmw.run('AISystem6ClioChart.setProjection("grid")');
  const spatial = await deskJson(vmw, `
    const cells = [...document.querySelectorAll("#clio-chart-view .clio-chart-spatial-cell")];
    return { cells: cells.map((cell) => [cell.querySelector("span").textContent, cell.querySelector("b").textContent, cell.dataset.density]), summary: document.querySelector("#clio-chart-view .clio-chart-spatial-summary")?.textContent.replace(/\\s+/g, " ").trim() };
  `);
  test.assert(JSON.stringify(spatial.cells) === JSON.stringify([["A", "10", "0"], ["B", "12", "50"], ["C", "15", "100"]]),
    `the spatial grid draws the selected metric as one cell per object with its density (got ${JSON.stringify(spatial.cells)})`);
  test.assert(/10/.test(spatial.summary) && /15/.test(spatial.summary) && /12\.33/.test(spatial.summary), `with the maximum, average and minimum beneath (got ${spatial.summary})`);
  // Score: normalized bars, and no weighted total without a weight source.
  await vmw.run('AISystem6ClioChart.setProjection("score")');
  const score = await deskJson(vmw, `
    return { rows: [...document.querySelectorAll("#clio-chart-view .clio-chart-score-row")].map((row) => [row.querySelector("span").textContent, row.querySelector("i").style.width, row.querySelector("b").textContent]),
      note: document.querySelector("#clio-chart-view .clio-chart-score-note")?.textContent, expected: tr("clio_chart_score_no_total"), total: document.querySelectorAll("#clio-chart-view [class*='total']").length };
  `);
  test.assert(JSON.stringify(score.rows) === JSON.stringify([["A", "10%", "10"], ["B", "12%", "12"], ["C", "15%", "15"]]),
    `the score view draws a normalized bar per object (got ${JSON.stringify(score.rows)})`);
  test.assert(score.note === score.expected && score.note.length > 0 && score.total === 0,
    `without a weight source it says so and calculates no total (got ${JSON.stringify([score.note, score.total])})`);
  // Presentation mode: a named state; Space reveals one item at a time and only then.
  await vmw.run('AISystem6ClioChart.setProjection("bars")');
  const muted = () => vmw.run('document.querySelectorAll("#clio-chart-view .is-presentation-muted").length');
  test.assert(muted() === 0, "outside presentation mode nothing is held back");
  await vmw.run("AISystem6ClioChart.togglePresentation(true)");
  test.assert(muted() === 2, `presentation mode starts with one of three items shown (muted ${muted()})`);
  test.assert(winKey(vmw, { key: "x" }) === false && muted() === 2, "another key reveals nothing");
  test.assert(winKey(vmw, { key: " " }) === true && muted() === 1, `Space reveals the next item (muted ${muted()})`);
  winKey(vmw, { key: " " });
  winKey(vmw, { key: " " });
  test.assert(muted() === 0, "and the last Space shows them all and goes no further");
  await vmw.run("AISystem6ClioChart.togglePresentation(false)");
  test.assert(winKey(vmw, { key: " " }) === false, "outside presentation mode Space is left alone");
  // Field labels ride every grid cell for the card layout on a phone.
  await vmw.run('AISystem6ClioChart.setProjection("bars")');
  const labels = await deskJson(vmw, `
    return [...document.querySelectorAll("#clio-chart-grid td[data-cell]")].slice(0, 3).map((td) => td.dataset.label).concat([document.querySelector("#clio-chart-grid td.is-label").dataset.label]);
  `);
  test.assert(JSON.stringify(labels) === JSON.stringify(["甲", "乙", "丙", "机型"]), `grid cells carry their field labels into card mode (got ${JSON.stringify(labels)})`);
}

{
  // The split between grid and projection is the app's shared TDI split: its
  // saved width is read back, and the handle carries the shared listeners only.
  const vmw = await bootChartDesk({ load: false });
  await vmw.run('localStorage.setItem("aiSystem6.tdiRail.clioChart", "300")');
  await vmw.run("AISystem6LazyLoader.ensureClioChartModule()");
  await openChart(vmw, SMALL);
  const split = await deskJson(vmw, `
    const shell = document.querySelector("#clio-chart-split");
    const grabber = document.querySelector("#clio-chart-splitter");
    return { width: shell.style.getPropertyValue("--tdi-rail-width"), ready: shell.dataset.railResizeReady, valuenow: grabber.getAttribute("aria-valuenow"),
      pointerdown: (grabber.__listeners.pointerdown || []).length, keydown: (grabber.__listeners.keydown || []).length, mousedown: (grabber.__listeners.mousedown || []).length };
  `);
  test.assert(split.width === "300px" && split.ready === "true",
    `the grid pane comes back at the width the shared split saved (got ${JSON.stringify(split)})`);
  test.assert(split.pointerdown === 1 && split.keydown === 1 && split.mousedown === 0,
    `the handle carries the shared drag and arrow-key listeners and no second drag of its own (got ${JSON.stringify(split)})`);
}

{
  // Double-click a header or a row label to rename it, in the grid itself.
  const vmw = await bootChartDesk();
  await openChart(vmw, SMALL);
  const editViaDoubleClick = (selector, text) => vmw.run(`(() => {
    const grid = document.getElementById("clio-chart-grid");
    const target = grid.querySelector(${JSON.stringify(selector)});
    grid.dispatchEvent({ type: "dblclick", target });
    const input = grid.querySelector("input");
    if (!input) return false;
    input.value = ${JSON.stringify(text)};
    const pane = document.getElementById("clio-chart-grid-pane");
    pane.dispatchEvent({ type: "keydown", key: "Enter", target: input, preventDefault() {}, shiftKey: false });
    return true;
  })()`);
  test.assert(editViaDoubleClick('th[data-column="1"]', "丙 (h) *"), "double-clicking a header opens a text field in it");
  const afterHeader = await deskJson(vmw, `return { fresh: AISystem6ClioChart.serializeFresh(), headers: [...document.querySelectorAll("#clio-chart-grid th")].map((th) => th.textContent) };`);
  test.assert(afterHeader.fresh.split("\n")[0].includes("丙 (h) *") && afterHeader.headers.includes("丙 (h) *"),
    `and Enter renames the column in the table and in the grid (got ${JSON.stringify(afterHeader)})`);
  test.assert(editViaDoubleClick('td.is-label[data-row="1"]', "Bee"), "double-clicking a row label opens a text field in it");
  const afterLabel = await deskJson(vmw, `return { fresh: AISystem6ClioChart.serializeFresh(), labels: [...document.querySelectorAll("#clio-chart-grid td.is-label")].map((td) => td.textContent) };`);
  test.assert(afterLabel.labels[1] === "Bee" && /\| Bee /.test(afterLabel.fresh) && !/\| B /.test(afterLabel.fresh),
    `and Enter renames the object (got ${JSON.stringify(afterLabel)})`);
}

{
  // Availability, as the menu bar and the shortcut layer ask for it.
  const vmw = await bootChartDesk();
  const avail = (id) => vmw.run(`AISystem6Runtime.commandAvailability(${JSON.stringify(id)}).available`);
  await openChart(vmw, "");
  // The blank comparison has no measured values: there is no order to reverse.
  test.assert(avail("clio-chart-reverse-sort") === false, "Reverse Sort is unavailable on the blank comparison, where there is no order");
  await vmw.run('AISystem6ClioChart.setCell(AISystem6ClioChart.state().table, 0, 0, "10")');
  test.assert(avail("clio-chart-reverse-sort") === false, "one measured object is not an order either");
  await vmw.run('AISystem6ClioChart.setCell(AISystem6ClioChart.state().table, 1, 0, "20")');
  test.assert(avail("clio-chart-reverse-sort") === true, "two measured objects are");
}

{
  // See as Chart (TeachText) is available on a long enough text in TeachText.
  const vmw = await bootChartDesk();
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "chart-p", name: "C", documentTabs: [], activeDocumentTabIds: {} });
    activeProjectId = "chart-p";
    isProjectMounted = true;
    openTeachTextManuscriptWindow({ focus: true });
  `);
  await vmw.waitFor(() => vmw.run("AISystem6WindowManager.isOpen('teachText')") === true);
  await activateChartWindow(vmw, "teachText");
  const seeAsChart = () => vmw.run('AISystem6Runtime.commandAvailability("see-as-chart").available');
  vmw.run('teachTextBodyInput.value = "短"');
  test.assert(seeAsChart() === false, "See as Chart is off on a text too short to chart");
  vmw.run(`teachTextBodyInput.value = ${JSON.stringify(NO_CONFIG_TABLE + "\n" + "续航数据来自实测。".repeat(40))}`);
  test.assert(seeAsChart() === true, "See as Chart is on for a long enough text in TeachText, ");
  await activateChartWindow(vmw, "about");
  test.assert(seeAsChart() === false, "and off when TeachText is not the window in front");
}

{
  // Send to ClioStage: a visible Chart row, wired through the runtime command
  // layer, available only while a projection (not the source) is showing.
  const vmw = await bootChartDesk();
  await openChart(vmw, SMALL);
  const avail = () => vmw.run('AISystem6Runtime.commandAvailability("clio-chart-send-stage").available');
  test.assert(avail() === true, "Send to ClioStage is available while a projection is showing");
  await vmw.run('AISystem6ClioChart.setProjection("source")');
  test.assert(avail() === false, "and not in the source view");
  await vmw.run('AISystem6ClioChart.setProjection("bars")');
  await vmw.run(`
    window.__stageOpen = null;
    window.AISystem6ClioStageLoaded = true;
    window.AISystem6ClioStage = { confirmDiscard: () => true, open: (value) => { window.__stageOpen = value; } };
  `);
  await vmw.run('AISystem6Runtime.dispatchCommand("clio-chart-send-stage")');
  await vmw.waitFor(() => vmw.run("!!window.__stageOpen"));
  const sent = await deskJson(vmw, `
    const payload = window.__stageOpen;
    const embeds = AISystem6EditEmbeds.parseEmbeds(payload.markdown);
    return { sourceKind: payload.sourceKind, temporary: payload.temporary, kinds: embeds.map((embed) => embed.kind), copy: embeds[0]?.data?.markdown || "", picture: /!\\[ClioChart: [^\\]]*\\]\\(data:image\\/svg\\+xml;base64,/.test(payload.markdown) };
  `);
  test.assert(sent.sourceKind === "generated" && sent.temporary === true && sent.kinds.join() === "chart" && sent.picture,
    `the Send to ClioStage row hands the stage an ordinary unsaved page that carries the drawing (got ${JSON.stringify([sent.sourceKind, sent.temporary, sent.kinds, sent.picture])})`);
  test.assert(sent.copy.includes("| A") && sent.copy.includes("22"), `with the table riding along as an editable copy (got ${sent.copy})`);
}

{
  // Templates: shapes, not data.
  const vmw = await bootChartDesk();
  const shapes = await deskJson(vmw, `
    const chart = AISystem6ClioChart;
    return chart.builtInTemplates().map((template) => {
      const table = chart.parseTable(template.markdown);
      return { id: template.id, columns: table.columns.map((column) => [column.name, column.unit || "", !!column.lower]), rows: table.rows.length,
        values: table.rows.flatMap((row) => row.aggregate ? [] : row.cells.map((cell) => cell.text)), projection: table.config.projection || "" };
    });
  `);
  test.assert(JSON.stringify(shapes.map((shape) => shape.id)) === JSON.stringify(["cpu-gpu", "gaming", "battery-power", "noise-heat", "display", "rating", "blank"]),
    `the review's section shapes ship as presets, in order (got ${shapes.map((shape) => shape.id)})`);
  test.assert(shapes.every((shape) => shape.rows >= 3 && shape.values.length >= 3 && shape.values.every((text) => text === "")),
    "every preset value cell ships empty, so no invented benchmark numbers reach the user");
  const byId = Object.fromEntries(shapes.map((shape) => [shape.id, shape]));
  test.assert(JSON.stringify(byId["cpu-gpu"].columns.at(-1)) === JSON.stringify(["Blender Classroom", "Seconds", true]) && byId["cpu-gpu"].columns.slice(0, -1).every((column) => column[2] === false),
    `the CPU preset marks only the seconds column smaller-is-better (got ${JSON.stringify(byId["cpu-gpu"].columns)})`);
  test.assert(byId.display.columns.at(-1)[0] === "Colorchecker dE 2000" && byId.display.columns.at(-1)[2] === true && byId.display.columns.slice(0, -1).every((column) => column[2] === false),
    `the display preset marks only dE smaller-is-better (got ${JSON.stringify(byId.display.columns)})`);
  test.assert(byId.rating.projection === "score" && shapes.filter((shape) => shape.projection === "score").length === 1, "only the rating template declares the score projection");
  // Each preset opens as a table on the grid, parsed directly (the blank one is
  // all-blank by design and fails the chartable heuristic).
  for (const id of ["blank", "rating", "cpu-gpu"]) {
    await vmw.run(`AISystem6ClioChart.newFromTemplate(${JSON.stringify(id)})`);
    const opened = await deskJson(vmw, `return { rows: document.querySelectorAll("#clio-chart-grid tbody tr").length, projection: AISystem6ClioChart.currentProjection() };`);
    test.assert(opened.rows >= 3, `File > New > ${id} puts its rows on the grid (got ${JSON.stringify(opened)})`);
    if (id === "rating") test.assert(opened.projection === "score", "the rating template opens directly in the score projection");
  }
}

{
  // User templates are ordinary project documents, not a private store.
  const vmw = await bootChartDesk();
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "chart-p", name: "C", documentTabs: [], activeDocumentTabIds: {} });
    activeProjectId = "chart-p";
    isProjectMounted = true;
  `);
  await openChart(vmw, SMALL);
  const saved = await deskJson(vmw, `
    const chart = AISystem6ClioChart;
    const first = chart.saveTemplate();
    const afterFirst = chart.savedTemplates().map((file) => [file.id, file.artifactKind, file.body]);
    chart.setCell(chart.state().table, 0, 0, "99");
    const second = chart.saveTemplate();
    return { firstId: first?.id, secondId: second?.id, afterFirst, count: chart.savedTemplates().length, body: chart.savedTemplates()[0]?.body || "",
      kinds: chatFiles.filter((file) => file.artifactKind === "clio-chart-template").length };
  `);
  test.assert(saved.firstId && saved.afterFirst.length === 1 && saved.afterFirst[0][1] === "clio-chart-template",
    `saving a template adds one project document of kind clio-chart-template (got ${JSON.stringify(saved.afterFirst)})`);
  test.assert(saved.secondId === saved.firstId && saved.count === 1 && saved.kinds === 1 && saved.body.includes("99"),
    `saving again updates the template it came from instead of adding another (got ${JSON.stringify([saved.firstId, saved.secondId, saved.count, saved.body])})`);
  test.assert(vmw.storageMap.size >= 1 && ![...vmw.storageMap.keys()].some((key) => /clioChart\.templates/i.test(key)),
    "and no template is kept in a localStorage store of the window's own");
  const reopened = await deskJson(vmw, `
    const chart = AISystem6ClioChart;
    const id = chart.savedTemplates()[0].id;
    chart.newFromTemplate("blank");
    const blankFile = chart.state().templateFileId;
    chart.openTemplate({ id, builtIn: false });
    return { blankFile, fileId: chart.state().templateFileId, id, first: chart.state().table.rows[0].cells[0].text };
  `);
  test.assert(reopened.blankFile === "" && reopened.fileId === reopened.id && reopened.first === "99", `opening a saved template remembers which document it came from (got ${JSON.stringify(reopened)})`);
}

{
  // The source view is editable; ownership moves by mode.
  const vmw = await bootChartDesk();
  await openChart(vmw, SMALL);
  const read = () => deskJson(vmw, `
    const editor = document.querySelector("#clio-chart-view textarea");
    return { projection: AISystem6ClioChart.currentProjection(), editor: editor ? editor.value : null, status: document.getElementById("clio-chart-status").textContent,
      rows: [...document.querySelectorAll("#clio-chart-grid td.is-label")].map((td) => td.textContent), invalid: tr("clio_chart_source_invalid") };
  `);
  const type = (text) => vmw.run(`(() => { const editor = document.querySelector("#clio-chart-view textarea"); editor.value = ${JSON.stringify(text)}; editor.dispatchEvent({ type: "input", target: editor }); })()`);
  await vmw.run('AISystem6ClioChart.setProjection("source")');
  test.assert((await read()).editor.includes("| A") && (await read()).editor.includes("22"), "the source view shows the table's own Markdown");
  await type("| 机型 | 甲 |\n|---|---|\n| A | 10 |\n| B | 12 |\n| C | 15 |\n");
  await vmw.run('AISystem6ClioChart.setProjection("bars")');
  let state = await read();
  test.assert(state.projection === "bars" && JSON.stringify(state.rows) === JSON.stringify(["A", "B", "C"]),
    `leaving the source view parses the draft back and redraws the grid, not only the projection (got ${JSON.stringify(state)})`);
  await vmw.run('AISystem6ClioChart.setProjection("source")');
  await type("这不是一张表，只是一段话。");
  await vmw.run('AISystem6ClioChart.setProjection("bars")');
  state = await read();
  test.assert(state.projection === "source" && state.editor === "这不是一张表，只是一段话。" && state.status === state.invalid && JSON.stringify(state.rows) === JSON.stringify(["A", "B", "C"]),
    `a draft that will not parse keeps the person in the source view with their text and says why (got ${JSON.stringify(state)})`);
}

{
  // The table is owned by a block of TeachText's text; it is found again by the
  // exact text last written, and the write is refused (and said so on screen)
  // when that text is gone.
  const vmw = await bootChartDesk();
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "chart-p", name: "C", documentTabs: [], activeDocumentTabIds: {} });
    activeProjectId = "chart-p";
    isProjectMounted = true;
    openTeachTextManuscriptWindow({ focus: true });
  `);
  await vmw.waitFor(() => vmw.run("AISystem6WindowManager.isOpen('teachText')") === true);
  const body = `前言一句。\n\n${SMALL.trim()}\n\n结尾一句。`;
  vmw.run(`teachTextBodyInput.value = ${JSON.stringify(body)}; teachTextBodyInput.setSelectionRange(${body.indexOf("| A")}, ${body.indexOf("| A")});`);
  await vmw.run("AISystem6ClioChart.openFromTeachText()");
  await vmw.waitFor(() => vmw.run("AISystem6WindowManager.isOpen('clioChart')") === true);
  test.assert(vmw.run("AISystem6ClioChart.hasOwnedBlock()") === true, "ClioChart opened from TeachText owns the table block under the caret");
  await vmw.run('AISystem6ClioChart.setProjection("trace")');
  const written = vmw.run("teachTextBodyInput.value");
  test.assert(written.startsWith("前言一句。") && written.endsWith("结尾一句。") && written.includes("cliochart: trace") && written.includes("| A"),
    `a change in the chart is written back into that block and nothing around it (got ${JSON.stringify(written)})`);
  // The writer edits the block underneath the open chart.
  const edited = written.replace("| A", "| Z");
  vmw.run(`teachTextBodyInput.value = ${JSON.stringify(edited)}`);
  await vmw.run('AISystem6ClioChart.setProjection("matrix")');
  const refused = await deskJson(vmw, `return { body: teachTextBodyInput.value, status: document.getElementById("clio-chart-status").textContent, expected: tr("clio_chart_write_back_failed") };`);
  test.assert(refused.body === edited && refused.status === refused.expected,
    `a block that changed underneath is not spliced into: the text stays the writer's and the chart's own status line says so (got ${JSON.stringify(refused)})`);
}

{
  // Prose to chart: the model proposes, the source decides. The one page service
  // replaced here is the model transport (fetchModelPayload), recording what the
  // window sends and answering the way the provider's stream would.
  const PROSE_SRC = "我们测了三台机器。MacBook Air 的续航是 17.2 小时，售价 8,999 元。\nThinkPad X1 续航 14 小时，售价 12999 元。\nSurface Laptop 续航约 15 小时。";
  const dataCandidate = (title) => ({ kind: "quantitative", title, subject: "机型", columns: [{ text: "续航", unit: "小时" }],
    rows: [{ label: "MacBook Air", cells: [{ text: "17.2", quote: "MacBook Air 的续航是 17.2 小时" }] }, { label: "ThinkPad X1", cells: [{ text: "14", quote: "ThinkPad X1 续航 14 小时" }] }],
    reading: "续航差了 3.2 小时" });
  const flowCandidate = { kind: "flow", title: "测了什么", why: "先后", nodes: [
    { id: "a", label: "MacBook Air 续航 17.2 小时", quote: "MacBook Air 的续航是 17.2 小时" },
    { id: "b", label: "ThinkPad X1 续航 14 小时", quote: "ThinkPad X1 续航 14 小时" }], edges: [{ from: "a", to: "b" }] };
  const encoder = new TextEncoder();
  const frame = (content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
  const jsonResponse = (candidates) => ({ ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => ({ choices: [{ message: { content: JSON.stringify({ candidates }) } }] }) });
  // A provider stream that hands over its frames one at a time, and holds the
  // connection open at a gate until the contract lets it go on (or breaks it).
  const gatedStream = (frames, { onGate } = {}) => {
    let index = 0;
    let release;
    const gate = new Promise((resolve, reject) => { release = { resolve, reject }; });
    const reader = { read: async () => {
      if (index < frames.length) return { done: false, value: encoder.encode(frames[index++]) };
      if (onGate) onGate();
      await gate;
      return { done: true, value: undefined };
    }, cancel: async () => {}, releaseLock() {} };
    return { response: { ok: true, status: 200, headers: { get: () => "text/event-stream" }, body: { getReader: () => reader } }, release };
  };
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const installTransport = (vmw, respond) => {
    const sent = [];
    vmw.context.fetchModelPayload = async (body) => { sent.push(body); return respond(body); };
    return sent;
  };
  const paste = (vmw, text) => vmw.run(`(() => {
    const win = AISystem6WindowManager.getWindow("clioChart");
    const event = { type: "paste", defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, target: win, clipboardData: { getData: () => ${JSON.stringify(text)} } };
    win.dispatchEvent(event);
    return event.defaultPrevented;
  })()`);
  const gallery = (vmw) => deskJson(vmw, `
    const cards = [...document.querySelectorAll(".clio-chart-gallery-card")];
    return { cards: cards.filter((card) => !card.classList.contains("is-skeleton")).length, skeletons: cards.filter((card) => card.classList.contains("is-skeleton")).length,
      failed: document.querySelector(".clio-chart-gallery-failed p")?.textContent || "", status: document.getElementById("clio-chart-status").textContent };
  `);

  // 1. Prose pasted on the chart goes to the model path; the request is a ClioChart
  //    task carrying the shared drawing contract and the pasted text.
  let vmw = await bootChartDesk();
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "chart-p", name: "C", documentTabs: [], activeDocumentTabIds: {} });
    activeProjectId = "chart-p";
    isProjectMounted = true;
  `);
  await openChart(vmw, SMALL);
  let sent = installTransport(vmw, () => jsonResponse([dataCandidate("续航"), flowCandidate]));
  const prevented = await paste(vmw, PROSE_SRC);
  await vmw.waitFor(() => sent.length > 0);
  await sleep(20);
  const contract = await vmw.run('resolveWritingRoutePrompt("source-apps.cliochart-magic")');
  test.assert(prevented === true && sent.length === 1 && sent[0].ai_system6_task_kind === "clio-chart" && sent[0].stream === true,
    `pasted prose is sent to the model as a ClioChart task, streamed (sent ${sent.length}, kind ${sent[0]?.ai_system6_task_kind})`);
  test.assert(contract.length > 200 && sent[0].messages.some((message) => message.role === "system" && String(message.content).includes(contract.slice(0, 120))) && sent[0].messages.some((message) => message.role === "user" && String(message.content).includes("MacBook Air 的续航是 17.2 小时")),
    "the system message is the shared drawing-contract prompt file and the user message carries the pasted source");
  const afterProse = await gallery(vmw);
  test.assert(afterProse.cards === 2 && afterProse.skeletons === 0, `the answer lights one card per grounded candidate (got ${JSON.stringify(afterProse)})`);
  // Only this temporary chart can be saved as a new document; a table opened as a table cannot.
  test.assert(vmw.run("AISystem6ClioChart.canSaveDocument()") === true, "a chart drawn from prose is temporary: Save as Document is available");
  const documents = () => vmw.run('chatFiles.filter((file) => file.artifactKind === "chart-table").length');
  const savedFile = JSON.parse(await vmw.run('JSON.stringify((() => { const file = AISystem6ClioChart.saveDocument(); return file && { kind: file.artifactKind, body: file.body }; })())'));
  test.assert(savedFile?.kind === "chart-table" && savedFile.body.includes("MacBook Air") && documents() === 1,
    `saving it makes one new project document holding the table (got ${JSON.stringify(savedFile)})`);
  await openChart(vmw, SMALL);
  vmw.run("AISystem6ClioChart.state().extraction = null");
  test.assert(vmw.run("AISystem6ClioChart.canSaveDocument()") === false, "a chart opened from a table is the table itself: there is nothing new to save");
  test.assert(vmw.run("AISystem6ClioChart.saveDocument()") === null && documents() === 1, "and Save as Document on it writes nothing");
  // A chart opened from a table, with a leftover non-temporary extraction, is still not saved as a new document.
  vmw.run("AISystem6ClioChart.state().extraction = { temporary: false, candidates: [], source: { label: 'x' }, index: 0 }");
  test.assert(vmw.run("AISystem6ClioChart.saveDocument()") === null && documents() === 1, "an extraction that is not temporary is never saved as a new document");

  // 2. A paste into a cell being edited, or into the source view, stays that field's text.
  vmw = await bootChartDesk();
  await openChart(vmw, SMALL);
  sent = installTransport(vmw, () => jsonResponse([dataCandidate("续航")]));
  vmw.run(`(() => { const grid = document.getElementById("clio-chart-grid"); grid.dispatchEvent({ type: "dblclick", target: grid.querySelector('td[data-cell="0"]') }); })()`);
  test.assert(vmw.run("!!AISystem6ClioChart.state().editing") === true, "(a cell is being edited)");
  test.assert((await paste(vmw, PROSE_SRC)) === false && sent.length === 0, "a paste into a cell being edited stays that cell's text and asks nothing of the model");
  vmw = await bootChartDesk();
  await openChart(vmw, SMALL);
  sent = installTransport(vmw, () => jsonResponse([dataCandidate("续航")]));
  await vmw.run('AISystem6ClioChart.setProjection("source")');
  vmw.run('document.querySelector("#clio-chart-view textarea").focus()');
  test.assert((await paste(vmw, PROSE_SRC)) === false && sent.length === 0, "a paste into the source view stays that field's text and asks nothing of the model");

  // 3. See as Chart with no table under the caret charts the document.
  vmw = await bootChartDesk();
  sent = installTransport(vmw, () => jsonResponse([dataCandidate("续航")]));
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "chart-p", name: "C", documentTabs: [], activeDocumentTabIds: {} });
    activeProjectId = "chart-p";
    isProjectMounted = true;
    openTeachTextManuscriptWindow({ focus: true });
  `);
  await vmw.waitFor(() => vmw.run("AISystem6WindowManager.isOpen('teachText')") === true);
  vmw.run(`teachTextBodyInput.value = ${JSON.stringify(PROSE_SRC)}; teachTextBodyInput.setSelectionRange(0, 0); refreshTeachTextDocumentState();`);
  await vmw.run("AISystem6ClioChart.openFromTeachText()");
  await vmw.waitFor(() => sent.length > 0);
  test.assert(sent.length === 1 && sent[0].messages.some((message) => message.role === "user" && String(message.content).includes("ThinkPad X1 续航 14 小时")),
    "See as Chart with no table under the caret sends the document's text to the model");
  test.assert(vmw.run("teachTextBodyInput.value") === PROSE_SRC, "and never writes into the manuscript");

  // 4. Cards light as they stream in; skeletons hold the places still to come;
  //    Stop keeps the cards that lit.
  vmw = await bootChartDesk();
  await openChart(vmw, SMALL);
  const first = JSON.stringify(dataCandidate("续航"));
  const second = JSON.stringify(flowCandidate);
  const pending = gatedStream([frame(`{"candidates":[${first},`), frame(`${second.slice(0, 40)}`)]);
  installTransport(vmw, () => pending.response);
  await paste(vmw, PROSE_SRC);
  await sleep(200);
  let mid = await gallery(vmw);
  test.assert(mid.cards === 1 && mid.skeletons === 2, `one card has lit and two skeletons hold the places still on their way (got ${JSON.stringify(mid)})`);
  pending.release.reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
  await sleep(200);
  mid = await gallery(vmw);
  test.assert(mid.cards === 1 && mid.skeletons === 0 && mid.failed === "", `Stop keeps the card that already lit and shows no failure over it (got ${JSON.stringify(mid)})`);
  // With nothing lit, the failure is said and offered a retry.
  vmw = await bootChartDesk();
  await openChart(vmw, SMALL);
  installTransport(vmw, () => { throw Object.assign(new Error("lmstudio_offline"), {}); });
  await paste(vmw, PROSE_SRC);
  await sleep(100);
  const failed = await gallery(vmw);
  test.assert(failed.cards === 0 && failed.skeletons === 0 && failed.failed.length > 0, `with nothing lit the failure is shown in the gallery (got ${JSON.stringify(failed)})`);
}

test.finish();
