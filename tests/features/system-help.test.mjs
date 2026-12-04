// System Help is a utility window that reads like the Finder, not like a
// documentation site: one control strip, a route-led grouped list of objects,
// and a Get Info entry that names where the object sits and what it opens.

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("system-help");
const html = read("index.html");
// The window itself is TypeScript (stack plan P3): the list and the Get Info
// entry are run, not read, at the end of this file. The installer/loader pins
// stay in desk-islands; the DOM handles below are still the shell's.
const handles = read("app/core/dom-handles.js");
const wireup = read("app/core/wireup.js");
const app = read("app.js");
const dictionary = read("app/data/system-dictionary.js");
const surfaces = read("styles/30-surfaces.css");
const foundation = read("styles/00-foundation.css");
const liquid = read("styles/70-liquid-glass.css");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

// One control strip. The closed set of groups uses the System 6 select
// harness; the former chip grid wrapped to a second row and read as web UI.
test.assertIncludes(html, 'class="system-help-control-row"', "search and group menu share one control strip");
test.assertMatches(html, /system-help-control-row[\s\S]*?<select id="system-help-group"/, "the group filter is a System 6 select, not a row of chips");
test.assertIncludes(html, '<div class="select-wrap"><select id="system-help-group"', "the group menu uses the shared select harness");
test.assertNotIncludes(html, 'id="system-help-categories"', "the wrapping category chip grid is gone");
test.assertNotIncludes(surfaces, ".system-help-categories", "no styles are left for the retired chip grid");

// The list is a Finder list view: grouped, one line per object, with the
// object's own icon.
test.assertMatches(surfaces, /\.system-help-list button \{[\s\S]*grid-template-columns: var\(--system-help-row-icon-size\)/, "rows are one line: icon, name, second name");
test.assertMatches(surfaces, /\.system-help-list button\.is-selected \.sys-icon \{[\s\S]*--help-row-selected-fg/, "a selected row inverts its 1-bit art instead of swapping icons");

// The entry is a Get Info window, not a card.
test.assertMatches(surfaces, /\.system-help-card \{[\s\S]*grid-template-rows: auto minmax\(0, 1fr\) auto/, "the header and the action row stay put while the rows scroll");

// Actions belong to the object; System Help never offers to open itself.
test.assertIncludes(dictionary, 'actionLabelZh: "插入文件软盘"', "a floppy is inserted, not opened");

// The data carries the grouping, the icons, and the route.
test.assertNotIncludes(dictionary, 'category: "help"', "the seven old categories are retired");
test.assertNotIncludes(dictionary, 'category: "assistant"', "the seven old categories are retired");
test.assertNotIncludes(en, "system_help_category_", "no translation key survives for the retired categories");
test.assertNotIncludes(zh, "system_help_category_", "no translation key survives for the retired categories");
for (const stop of [
  'id: "project-disk"',
  'id: "file-disk"',
  'id: "question-sheet"',
  'id: "outline"',
  'id: "section-drafts"',
  'id: "teachtext"',
  'id: "review-desk"',
  'id: "project-cd"',
]) {
  test.assertIncludes(dictionary, stop, `the route entry ${stop} exists`);
}
test.assertMatches(dictionary, /id: "review-desk",[\s\S]{0,260}?category: "route",[\s\S]{0,180}?routeStop: 7/, "Review Desk owns route stop 7");
test.assertMatches(dictionary, /id: "claim-check",[\s\S]{0,260}?category: "tools"/, "Fact Check remains a summoned Review Desk tool");
test.assertMatches(dictionary, /id: "teachtext",[\s\S]{0,180}?term: "Manuscript"[\s\S]{0,180}?termZh: "正文"/, "the route names the Manuscript while TeachText remains its application id");
for (const stop of [1, 2, 3, 4, 5, 6, 7, 8]) {
  test.assertIncludes(dictionary, `routeStop: ${stop},`, `route stop ${stop} is numbered`);
}
test.assertMatches(dictionary, /term: "Scrapbook",[\s\S]{0,400}?termZh: "Scrapbook"/, "Scrapbook stays a brand name in Chinese");
test.assertMatches(dictionary, /term: "Question Sheet",[\s\S]{0,400}?termZh: "问题单"/, "the Chinese name matches the product naming table");
test.assertMatches(dictionary, /term: "Section Drafts",[\s\S]{0,400}?termZh: "章节草稿"/, "the Chinese name matches the product naming table");
for (const helpId of ["control-strip", "menu-bar-extras", "system-messages", "system-clock", "system-status"]) {
  test.assertIncludes(dictionary, `id: "${helpId}"`, `System Help documents ${helpId}`);
}
test.assertIncludes(dictionary, 'termZh: "气球帮助"', "System Help uses the product's Chinese Balloon Help name");
test.assertIncludes(dictionary, 'id: "image-prompt-studio"', "System Help documents the Image Prompt Studio tool");
test.assertIncludes(dictionary, 'termZh: "图片提示词工作室"', "System Help uses the product's Chinese Image Prompt Studio name");
for (const helpId of ["quick-draft", "workspace-profiles", "working-session", "system-integrity", "provisional-ai-output"]) {
  test.assertIncludes(dictionary, `id: "${helpId}"`, `System Help documents ${helpId}`);
}
test.assertIncludes(dictionary, "Project Hard Disk, model, and System Messages", "System Help scopes mutual exclusion to the three duplicated controls");
test.assertIncludes(dictionary, "both remain in the menu bar", "System Help preserves the MultiFinder and clock exceptions");
test.assertIncludes(dictionary, "share the same unread count", "System Help keeps System Messages tied to one source");
test.assertIncludes(dictionary, "both use one time source", "System Help keeps the clock tied to one source");

// Wiring and handles.
test.assertIncludes(handles, 'const systemHelpGroupSelect = document.querySelector("#system-help-group")', "the group menu has a DOM handle");
test.assertIncludes(handles, 'const systemHelpScopeEl = document.querySelector("#system-help-scope")', "the details bar scope has a DOM handle");
test.assertIncludes(app, "systemHelpGroupSelect,", "app.js destructures the group menu handle");
test.assertIncludes(app, "systemHelpScopeEl,", "app.js destructures the scope handle");
test.assertIncludes(app, 'let selectedSystemHelpGroup = "all"', "the selected group is desktop state, not module state");
test.assertMatches(wireup, /systemHelpGroupSelect\?\.addEventListener\("change"[\s\S]*renderSystemHelp/, "changing the group re-renders through the lazy module");

// Theme parity through tokens only.
for (const token of [
  "--system-help-row-icon-size",
  "--system-help-group-bg",
  "--system-help-group-border-bottom",
  "--system-help-head-border-bottom",
  "--system-help-group-menu-width",
]) {
  test.assertIncludes(foundation, `${token}:`, `${token} has a Classic default`);
}
// "Stays solid" is the whole point of this token, and the reading surface it
// borrowed is 90% opaque: the row the heading covers read through it as a ghost
// of its icon and label, lined up under the heading's own text, which is what
// the owner photographed as two labels on top of each other. The value is the
// reading surface's composite spelled out — and spelled without alpha.
test.assertNotIncludes(liquid, "--system-help-group-bg: var(--glass-reading-surface)", "the translucent reading surface is not a lid");
test.assertIncludes(
  liquid,
  "--system-help-group-bg:\n    linear-gradient(180deg, rgba(255, 255, 255, 1), rgba(250, 253, 254, 1)),\n    #f7fbfd;",
  "the sticky group heading stays solid on glass",
);
test.assertIncludes(liquid, "--system-help-panel-bg: var(--glass-reading-surface)", "both scrollers stay solid on glass");
test.assertIncludes(liquid, "--system-help-row-icon-size: 22px", "solid glass object art gets its two extra pixels through a token");
test.assertNotIncludes(liquid, "body[data-theme=\"liquid-glass\"] .system-help-list", "Liquid Glass does not fork the System Help list");
test.assertNotIncludes(liquid, "body[data-theme=\"liquid-glass\"] .system-help-info", "Liquid Glass does not fork the Get Info rows");

// Copy exists in both languages.
for (const key of [
  "system_help_show",
  "system_help_searching",
  "system_help_position",
  "system_help_definition",
  "system_help_group_route",
  "system_help_group_tools",
  "system_help_group_model",
  "system_help_group_desktop",
  "system_help_group_concept",
  "system_help_groups",
]) {
  test.assertIncludes(en, `${key}:`, `English copy exists for ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese copy exists for ${key}`);
}

// ---- The window is run, not read ------------------------------------------
//
// The Dictionary / System Help window moved whole into TypeScript (stack plan
// P3). Each pin below used to find its answer in the window's source: a class
// name, a sort, an icon call. Here the desk boots in the VM with the real DOM
// shim, the window arrives through its own lazy loader (which brings the
// islands bundle in first, as on the desk), and the assertions read the list
// and the Get Info entry a person gets.
{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot({ stubbableExports: true });
  await vmw.settleBoot();
  // The Chinese table is lazy too; a Chinese desk is what loads it.
  await vmw.run("ensureLanguageFor(\"zh\")");
  await vmw.waitFor(() => vmw.run("!!window.AISystem6TranslationsZh"));
  await vmw.run("ensureSystemDictionaryData()");
  await vmw.run("AISystem6LazyLoader.ensureDictionaryHelpModule()");
  await vmw.waitFor(() => vmw.run("!!window.AISystem6DictionaryHelpLoaded"));
  test.assert(
    vmw.run("window.AISystem6DictionaryHelpLoaded === true && typeof renderSystemHelp === 'function' && typeof renderDictionaryResult === 'function'"),
    "the real lazy loader installs the names the desk calls for the list and the entry",
  );

  const listEl = vmw.run("systemHelpListEl");
  const detailEl = vmw.run("systemHelpDetailEl");
  const text = (el) => (el ? String(el.textContent || "") : "");
  const rows = () => listEl.children.filter((child) => child.tagName === "BUTTON");
  const rowIds = () => rows().map((row) => row.dataset.helpEntry).join(",");
  const headings = () => listEl.children.filter((child) => child.classList.contains("system-help-group"));
  const card = () => detailEl.children.find((child) => child.classList.contains("system-help-card"));
  const head = () => card()?.children.find((child) => child.classList.contains("system-help-head"));
  const openButton = () => detailEl.querySelector('[data-system-help-action="open"]');
  const render = (code) => {
    vmw.run(code);
    vmw.run("renderSystemHelp()");
  };
  const labels = (...keys) => keys.map((key) => vmw.run(`tr("${key}")`)).join("|");

  vmw.run('currentLanguage = "en"; selectedSystemHelpGroup = "all"; selectedSystemHelpEntryId = null;');
  // The System 6 select mirror is the page's own initSystemSelectControls()
  // (app.js) drawing over the real <select>. The fake DOM's
  // insertAdjacentElement is a no-op, so the harness is given that method's
  // browser behaviour here — the elements the page inserts are its own.
  vmw.run(`
    window.__selectRefreshes = [];
    const realRefreshSystemSelectControl = refreshSystemSelectControl;
    const shimInsertAfterEnd = function (position, node) {
      const parent = this.parentElement;
      if (position !== "afterend" || !parent) return node;
      parent.insertBefore(node, this.nextElementSibling);
      return node;
    };
    const originalCreateElement = document.createElement;
    const shimCreateElement = document.createElement.bind(document);
    document.createElement = (tag) => {
      const element = shimCreateElement(tag);
      element.insertAdjacentElement = shimInsertAfterEnd;
      return element;
    };
    const originalInsertAfterEnd = systemHelpGroupSelect.insertAdjacentElement;
    systemHelpGroupSelect.insertAdjacentElement = shimInsertAfterEnd;
    systemHelpGroupSelect.closest(".select-wrap").classList.remove("has-system-select");
    initSystemSelectControls();
    // The two shims above were only for building the mirror; put the desk's
    // element factory and the select's own method back.
    document.createElement = originalCreateElement;
    systemHelpGroupSelect.insertAdjacentElement = originalInsertAfterEnd;
    refreshSystemSelectControl = (select) => {
      window.__selectRefreshes.push({
        id: select?.id,
        options: select?.children?.filter((child) => child.tagName === "OPTION").length || 0,
      });
      return realRefreshSystemSelectControl(select);
    };
  `);
  vmw.run("renderSystemHelp()");
  const groupValues = vmw.run(
    'systemHelpGroupSelect.children.filter((child) => child.tagName === "OPTION").map((option) => option.value)',
  );
  test.assert(
    vmw.run("__selectRefreshes.length") === 1
      && vmw.run("__selectRefreshes[0].id") === "system-help-group"
      && vmw.run("__selectRefreshes[0].options") === groupValues.length
      && groupValues.join(",") === "all,route,tools,model,desktop,concept",
    "repopulating the group options refreshes the visible System 6 control, once the options exist",
  );

  // The list is a Finder list view: grouped, in route-first group order.
  test.assert(
    headings().map((heading) => text(heading)).join("|")
      === labels("system_help_group_route", "system_help_group_tools", "system_help_group_model", "system_help_group_desktop", "system_help_group_concept"),
    "groups read in route-first order: route, tools, model, desktop, concept",
  );
  test.assert(
    headings().length === 5
      && headings().every((heading) => heading.tagName === "P" && heading.getAttribute("role") === "presentation"),
    "each group prints one heading row, a presentation divider inside the listbox",
  );
  const routeStopIds = vmw.run(
    "systemDictionaryEntries.filter((entry) => entry.routeStop).sort((left, right) => left.routeStop - right.routeStop).map((entry) => entry.id).join(',')",
  );
  render('selectedSystemHelpGroup = "route";');
  test.assert(
    rowIds().split(",").slice(0, routeStopIds.split(",").length).join(",") === routeStopIds,
    "the writing route reads in route order, not in authored order",
  );

  // Every row shows the object's own system icon.
  render('selectedSystemHelpGroup = "all";');
  const entryIcons = vmw.run(
    `Object.fromEntries(["project-disk", "file-disk", "outline", "quick-draft", "system-help"].map((id) => {
      const entry = systemDictionaryEntries.find((item) => item.id === id);
      return [id, entry ? entry.icon || "systemHelp" : ""];
    }))`,
  );
  const renderedIcons = rows().map((row) => {
    const icon = row.children.find((child) => child.classList.contains("sys-icon"));
    const art = icon?.querySelectorAll("image").map((image) => image.getAttribute("href") || "")[0] || "";
    return [row.dataset.helpEntry, icon?.dataset.systemIcon, icon?.classList.contains("sys-icon-help-row"), art];
  });
  test.assert(
    Object.keys(entryIcons).every((id) =>
      renderedIcons.some(
        ([entryId, iconId, rowSized, art]) =>
          entryId === id && iconId === entryIcons[id] && rowSized === true && art.includes(`/${entryIcons[id]}-mask-32.svg`),
      ),
    ),
    "every row shows the object's own system art, at the row's size",
  );
  // Both fallbacks of the shared icon painter are exercised: an entry with no
  // icon gets "systemHelp", and an unknown id normalises to "document".
  vmw.run(`
    systemDictionaryEntries.push(
      { id: "p4-icon-none", term: "Icon None", category: "tools", aliases: [], definition: "probe" },
      { id: "p4-icon-unknown", term: "Icon Unknown", category: "tools", aliases: [], definition: "probe", icon: "not-a-real-icon" },
    );
    renderSystemHelp();
  `);
  const fallbackIcon = (id) => {
    const icon = rows().find((row) => row.dataset.helpEntry === id)?.children.find((child) => child.classList.contains("sys-icon"));
    const art = icon?.querySelectorAll("image").map((image) => image.getAttribute("href") || "")[0] || "";
    return [icon?.dataset.systemIcon, art.replace(/\?.*$/, "")];
  };
  test.assert(
    fallbackIcon("p4-icon-none").join("|") === "systemHelp|assets/themes/classic/icons/systemHelp-mask-32.svg"
      && fallbackIcon("p4-icon-unknown").join("|") === "document|assets/themes/classic/icons/document-mask-32.svg",
    "an entry with no icon falls back to systemHelp, and an unknown id normalises to document",
  );
  vmw.run("systemDictionaryEntries.splice(systemDictionaryEntries.length - 2, 2); renderSystemHelp();");

  // The entry is a Get Info window: header, then labelled rows.
  render('selectedSystemHelpEntryId = "project-disk";');
  test.assert(
    card()?.tagName === "ARTICLE"
      && head()?.tagName === "HEADER"
      && text(head()?.children.find((child) => child.tagName === "DIV")?.children.find((child) => child.tagName === "H3")) === "Project Hard Disk"
      && text(head()?.children.find((child) => child.tagName === "DIV")?.children.find((child) => child.tagName === "P"))
        === vmw.run('tr("system_help_group_route")')
      && head()?.children.find((child) => child.classList.contains("sys-icon"))?.dataset.systemIcon === "projectDisk",
    "the object identifies itself with its own icon, name and group in a Get Info header",
  );
  const info = card()?.querySelector(".system-help-info");
  const infoTerms = info ? Array.from(info.querySelectorAll("dt")).map(text) : [];
  const infoValues = info ? Array.from(info.querySelectorAll("dd")).map(text) : [];
  test.assert(
    info?.tagName === "DL"
      && infoTerms.includes(vmw.run('tr("system_help_definition")'))
      && infoTerms.includes(vmw.run('tr("dictionary_example")'))
      && infoValues.includes(vmw.run('systemDictionaryEntries.find((entry) => entry.id === "project-disk").definition')),
    "labelled definition and example rows replace the stacked paragraphs",
  );

  // A route object shows where it sits; the current stop is marked.
  const ribbon = detailEl.querySelector(".system-help-route");
  const ribbonStops = ribbon ? ribbon.children.filter((child) => child.getAttribute("aria-hidden") !== "true") : [];
  test.assert(
    ribbon?.tagName === "P"
      && ribbonStops.map(text).join(",") === vmw.run(
        "systemDictionaryEntries.filter((entry) => entry.routeStop).sort((left, right) => left.routeStop - right.routeStop).map((entry) => entry.term).join(',')",
      )
      && ribbonStops.filter((stop) => stop.classList.contains("is-current")).length === 1
      && text(ribbonStops.find((stop) => stop.classList.contains("is-current"))) === "Project Hard Disk",
    "route objects show where they sit on the writing route, with the current stop marked",
  );
  // The route line belongs to route objects only.
  render('selectedSystemHelpEntryId = "quick-draft";');
  test.assert(detailEl.querySelector(".system-help-route") === null, "the route line appears for route objects only");

  // Actions belong to the object; System Help never offers to open itself.
  render('selectedSystemHelpEntryId = "system-help";');
  test.assert(openButton() === null, "System Help drops the self-referential open action");
  render('selectedSystemHelpEntryId = "quick-draft";');
  test.assert(
    text(openButton()) === `${vmw.run('tr("system_help_open_feature")')} Quick Draft`,
    "an object that is not System Help keeps the open action",
  );

  // An entry may name its own verb; with none, the action names the object.
  vmw.run(`
    systemDictionaryEntries.push({
      id: "p4-action-probe",
      term: "Action Probe",
      termZh: "动词测试",
      category: "tools",
      aliases: [],
      definition: "probe",
      definitionZh: "测试",
      action: "open-about",
      actionLabel: "Insert File Floppy",
      actionLabelZh: "插入文件软盘",
    });
  `);
  render('selectedSystemHelpEntryId = "p4-action-probe";');
  test.assert(text(openButton()) === "Insert File Floppy", "an entry may name its own verb on the action button");
  vmw.run('currentLanguage = "zh"; renderSystemHelp();');
  test.assert(text(openButton()) === "插入文件软盘", "a Chinese desk uses the entry's Chinese verb");
  render('selectedSystemHelpEntryId = "quick-draft";');
  const zhOpen = text(openButton());
  test.assert(
    zhOpen === `${vmw.run('tr("system_help_open_feature")')} 钟点稿`,
    "with no verb of its own, a Chinese action names the object in Chinese",
  );
  vmw.run("systemDictionaryEntries.pop()");

  // Aliases stay language-matched: an English desk does not list 折叠窗口.
  render('currentLanguage = "en"; selectedSystemHelpEntryId = "windowshade";');
  test.assert(
    detailEl.querySelector(".system-help-aliases") === null,
    "an English desk does not list a Chinese alias",
  );
  vmw.run('currentLanguage = "zh"; renderSystemHelp();');
  const aliases = detailEl.querySelector(".system-help-aliases");
  test.assert(
    aliases ? aliases.children.map(text).join(",") === "折叠窗口" : false,
    "a Chinese desk lists the language-matched alias beside the term",
  );

  // The details bar reports the live search, not a static label.
  vmw.run('currentLanguage = "en"; systemHelpQueryInput.value = "floppy"; renderSystemHelp();');
  const scope = text(vmw.run("systemHelpScopeEl"));
  test.assert(
    scope === vmw.run('tr("system_help_searching", "floppy")') && scope !== vmw.run('tr("system_help_terms")'),
    "the details bar reports the live search instead of a static label",
  );
  vmw.run('systemHelpQueryInput.value = ""; renderSystemHelp();');

  // ---- The handlers the components own are run by real events -------------
  //
  // The views took over the row, related-link and action listeners. A click
  // test is the only thing that tells a mounted handler from a missing one,
  // and the three action buttons must each produce their own result.
  vmw.run('currentLanguage = "en"; selectedSystemHelpGroup = "all"; selectedSystemHelpEntryId = "project-disk"; renderSystemHelp();');
  const detailTitle = () => text(head()?.children.find((child) => child.tagName === "DIV")?.children.find((child) => child.tagName === "H3"));
  const click = (el) => el.dispatchEvent({ type: "click", target: el });
  const windowVisible = (name) => {
    const win = vmw.run(`window.AISystem6WindowManager.getWindow("${name}")`);
    return !!win && !win.classList.contains("is-hidden");
  };
  const dictionaryTitle = () => vmw.run(
    'document.querySelector("#dictionary-result .dictionary-card h3")?.textContent || ""',
  );

  // A row click moves the selection and the Get Info card, and does not
  // rebuild the list (the tap path mutates the two rows in place).
  const rowsBefore = rows();
  const outlineRow = rows().find((row) => row.dataset.helpEntry === "outline");
  outlineRow.dispatchEvent({ type: "click", target: outlineRow.children.find((child) => child.tagName === "B") });
  test.assert(
    vmw.run("selectedSystemHelpEntryId") === "outline"
      && detailTitle() === "Outline"
      && outlineRow.getAttribute("aria-selected") === "true"
      && outlineRow.classList.contains("is-selected")
      && rowsBefore.find((row) => row.dataset.helpEntry === "project-disk")?.getAttribute("aria-selected") === "false"
      && rows().every((row, index) => row === rowsBefore[index]),
    "clicking a row selects it and redraws the Get Info card without rebuilding the list",
  );

  // A related link opens that object; the list selection and the card follow.
  render('selectedSystemHelpEntryId = "project-disk";');
  click(detailEl.querySelector('[data-system-help-related="file-disk"]'));
  test.assert(
    vmw.run("selectedSystemHelpEntryId") === "file-disk"
      && detailTitle() === "File Floppy"
      && rows().find((row) => row.dataset.helpEntry === "file-disk")?.getAttribute("aria-selected") === "true"
      && rows().find((row) => row.dataset.helpEntry === "project-disk")?.getAttribute("aria-selected") === "false",
    "a related link opens that object and both the list and the card follow",
  );

  // Look Up hands this object to the Dictionary; ClioTalk is untouched.
  render('selectedSystemHelpEntryId = "project-disk";');
  vmw.run('promptInput.value = "untouched"; renderDictionaryResult(null);');
  click(detailEl.querySelector('[data-system-help-action="lookup"]'));
  await vmw.waitFor(() => windowVisible("dictionary"));
  test.assert(
    windowVisible("dictionary")
      && dictionaryTitle() === "Project Hard Disk"
      && text(vmw.run("dictionaryTermEl")) === "Project Hard Disk"
      && vmw.run("promptInput.value") === "untouched",
    "Look Up shows this object's own entry in the Dictionary and leaves ClioTalk untouched",
  );

  // Ask hands this object's words to ClioTalk; the Dictionary is untouched.
  const dictionaryBefore = dictionaryTitle();
  render('selectedSystemHelpEntryId = "quick-draft";');
  vmw.run('promptInput.value = "";');
  click(detailEl.querySelector('[data-system-help-action="ask"]'));
  await vmw.waitFor(() => windowVisible("assistant"));
  const quickDraft = vmw.run('systemDictionaryEntries.find((entry) => entry.id === "quick-draft")');
  test.assert(
    windowVisible("assistant")
      && vmw.run("promptInput.value") === [
        `${vmw.run('tr("system_help")')}: ${quickDraft.term}`,
        quickDraft.definition,
        `${vmw.run('tr("dictionary_example")')}: ${quickDraft.example}`,
        "Explain how I should use this AI System 6 concept in my current work.",
      ].join("\n")
      && dictionaryTitle() === dictionaryBefore,
    "Ask sends this object's own words to ClioTalk and leaves the Dictionary where it was",
  );

  // Open runs the object's own action (Working Session → System Status) and
  // reports it; neither of the other two results appears.
  render('selectedSystemHelpEntryId = "working-session";');
  vmw.run('promptInput.value = "keep-me";');
  click(detailEl.querySelector('[data-system-help-action="open"]'));
  await vmw.waitFor(() => windowVisible("systemStatus"));
  test.assert(
    windowVisible("systemStatus")
      && text(vmw.run("document.getElementById('status')")) === vmw.run('tr("system_help_opened", "Working Session")')
      && vmw.run("promptInput.value") === "keep-me"
      && dictionaryTitle() === dictionaryBefore,
    "Open runs the object's own action and reports it, without looking it up or asking ClioTalk",
  );

  // ---- The Dictionary's answer card --------------------------------------
  //
  // A plain answer is the labelled card; a Markdown answer is rendered by the
  // shared renderer, never shown as its own source text.
  vmw.run(`
    renderDictionaryResult({
      term: "tapestry",
      language: "en",
      kind: "word",
      definition: "A woven cloth.",
      example: "Hang the tapestry.",
      sourceMode: tr("dictionary_ai_source"),
    });
  `);
  const plainCard = vmw.run('dictionaryResultEl.querySelector(".dictionary-card")');
  test.assert(
    plainCard?.tagName === "ARTICLE"
      && !plainCard.classList.contains("dictionary-markdown-card")
      && text(plainCard.querySelector("h3")) === "tapestry"
      && Array.from(plainCard.querySelectorAll("dt")).map(text).includes(vmw.run('tr("dictionary_definition")'))
      && Array.from(plainCard.querySelectorAll("dd")).map(text).includes("A woven cloth."),
    "a plain answer draws the term and its labelled rows",
  );
  const markdown = "## Definition\n\nA woven cloth.\n\n## Example\n\nHang the tapestry.\n";
  vmw.run(`renderDictionaryResult({ term: "tapestry", language: "en", kind: "word", markdown: ${JSON.stringify(markdown)} })`);
  const markdownCard = vmw.run('dictionaryResultEl.querySelector(".dictionary-card")');
  test.assert(
    markdownCard?.classList.contains("dictionary-markdown-card")
      && markdownCard.innerHTML === vmw.run(`markdownToSystemHtml(${JSON.stringify(markdown)})`)
      && !!markdownCard.querySelector("h2")
      && !text(markdownCard).includes("## Definition"),
    "a Markdown answer is rendered through markdownToSystemHtml, not shown as text",
  );
}

test.finish();
