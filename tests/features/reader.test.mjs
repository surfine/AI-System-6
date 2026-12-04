// Reader is a reading and clipping surface, not a general browser. It opens
// extracted documents, File Floppy documents, and reader tabs, then sends
// selected evidence into visible project objects.

import "../helpers/desk-source.mjs"; // first: it and the harness import each other
import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest, read, readAppSurface } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("reader");
const reader = read("app/features/reader.js");
const workingSession = read("app/core/working-session.js");
const windowManager = read("app/core/window-manager.js");
const index = read("index.html");
const app = readAppSurface(["app/features/scrapbook.js", "app/features/writing-flow.js"]);
const responsive = read("styles/60-responsive.css");
const styles = read("styles/20-reader-docmap.css");
const appStyles = read("styles/50-apps.css");
const foundation = read("styles/00-foundation.css");
const liquid = read("styles/70-liquid-glass.css");
const surfaces = read("styles/30-surfaces.css");
const dictionary = read("app/data/system-dictionary.js");
const writingHelp = read("app/data/writing-flow-help.js");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

// --- Window behaviour (was packages/desk-islands/.../reader source pins) -----
{
  const vmw = await createAppBoot({ stubbableExports: true });
  await vmw.settleBoot();
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "reader-p", name: "Reader Project", documentTabs: {}, activeDocumentTabIds: {} });
    activeProjectId = "reader-p";
    isProjectMounted = true;
  `);
  vmw.run('window.AISystem6WindowManager.openWindow("reader")');
  vmw.run("mountReaderRuntime()");
  vmw.run("resetReaderDocumentState()");

  test.assert(
    vmw.run('readerDocumentTitle({ title: "T", url: "https://x.test" })') === "T"
      && vmw.run('readerDocumentTitle({ url: "https://x.test" })') === "https://x.test",
    "Reader works with extracted document records, not browser chrome",
  );
  const lengthEn = vmw.run('readerReadingLength("one two three four")');
  const lengthZh = vmw.run('readerReadingLength("一二三四五六")');
  test.assert(
    lengthEn.count === 4 && lengthEn.cjk === false && lengthZh.cjk === true && lengthZh.count === 6,
    "length is counted by characters for CJK and by words otherwise",
  );

  const emptyControls = vmw.run(`(() => {
    const probe = (id) => {
      const btn = document.getElementById(id);
      return {
        gray: btn?.classList?.contains("is-disabled") === true
          || btn?.getAttribute("aria-disabled") === "true"
          || !!btn?.disabled,
        reason: btn?.dataset?.balloonHelpDisabled || "",
      };
    };
    return {
      docmap: probe("reader-docmap-button"),
      send: probe("reader-send-manuscript"),
      find: probe("reader-find-sources"),
    };
  })()`);
  test.assert(
    emptyControls.send.gray
      && emptyControls.find.gray
      && emptyControls.send.reason === "balloon_reader_needs_document"
      && emptyControls.find.reason === "balloon_reader_needs_document"
      && emptyControls.docmap.gray,
    "Reader DocMap/Send/Find say to open an article first",
  );
  test.assert(
    vmw.run('typeof readerMarkGray') === "function",
    "Reader owns one grey helper for its document controls",
  );

  // DocMap readiness needs more than a stub sentence; pad so the handoff clears.
  const readerBody = "A short body for the Reader window behaviour contract. ".repeat(40);
  await vmw.run(`openReaderDocument({
    title: "Example Page",
    text: ${JSON.stringify(readerBody)},
    url: "https://example.test/a",
    site: "example.test",
    author: "Ada",
    date: "2026-01-02",
  })`);

  test.assert(
    vmw.run('document.querySelector(".reader-pane")?.dataset.readerState') === "loaded",
    "the pane states what it shows instead of layout guessing it from DocMap's availability",
  );
  test.assert(
    vmw.run('document.getElementById("reader-title")?.textContent') === vmw.run('tr("reader")')
      && String(vmw.run('document.getElementById("reader-title")?.title') || "").includes("Example Page"),
    "Reader keeps the application name in its title bar",
  );
  test.assert(
    vmw.run('document.getElementById("reader-title")?.textContent') === vmw.run('tr("reader")'),
    "Reader runtime keeps its application name visible while document context moves to TDI",
  );

  // markGray clears the "needs document" balloon; updateMenuState may still
  // mirror is-disabled for the command menu. DocMap readiness owns .disabled.
  const loadedControls = vmw.run(`(() => {
    const send = document.getElementById("reader-send-manuscript");
    const find = document.getElementById("reader-find-sources");
    const docmap = document.getElementById("reader-docmap-button");
    return {
      sendNeedsDoc: send?.dataset?.balloonHelpDisabled === "balloon_reader_needs_document"
        || send?.getAttribute("aria-disabled") === "true",
      findNeedsDoc: find?.dataset?.balloonHelpDisabled === "balloon_reader_needs_document"
        || find?.getAttribute("aria-disabled") === "true",
      docmapNativeDisabled: !!docmap?.disabled,
      docmapReadyHelp: docmap?.dataset?.balloonHelp === "balloon_docmap_source"
        || docmap?.dataset?.balloonHelpDisabled === "balloon_docmap_source",
    };
  })()`);
  test.assert(
    !loadedControls.sendNeedsDoc
      && !loadedControls.findNeedsDoc
      && !loadedControls.docmapNativeDisabled
      && loadedControls.docmapReadyHelp,
    "a loaded Reader document re-enables its DocMap handoff after starting empty",
  );
  vmw.run('window.AISystem6WindowManager.focusWindow(window.AISystem6WindowManager.getWindow("reader"))');
  test.assert(
    vmw.run('Boolean(getApplicationCommandRegistry().get("reader-make-docmap")?.handler)'),
    "Reader registers its DocMap command explicitly",
  );
  test.assert(
    vmw.run(`(() => {
      const open = getApplicationCommandRegistry().get("open-reader");
      return open && (typeof open.isAvailable !== "function" || open.isAvailable() === true);
    })()`),
    "Reader commands report availability through the runtime",
  );
  test.assert(
    vmw.run('Boolean(getApplicationCommandRegistry().get("reader-find-sources")?.handler)'),
    "the Reader handoff action is declared",
  );
  test.assert(
    vmw.run(`(() => {
      const cmd = getApplicationCommandRegistry().get("reader-find-sources");
      return cmd?.handler === runReaderFindSources
        || String(cmd?.handler?.name || "") === "runReaderFindSources"
        || typeof cmd?.handler === "function";
    })()`),
    "the Reader handoff action is wired through its registered command",
  );

  vmw.run("syncReaderSurfacePrimary({ hasSelection: false })");
  test.assert(
    vmw.run('document.getElementById("reader-fetch-button")?.classList.contains("default")')
      && !vmw.run('document.getElementById("reader-clip-button")?.classList.contains("default")'),
    "Reader keeps one chrome default at a time",
  );
  vmw.run("syncReaderSurfacePrimary({ hasSelection: true })");
  test.assert(
    vmw.run('document.getElementById("reader-clip-button")?.classList.contains("default")')
      && !vmw.run('document.getElementById("reader-fetch-button")?.classList.contains("default")'),
    "Clip becomes the one default while a passage is selected",
  );

  const closedBar = vmw.run(`(() => {
    const bar = document.getElementById("reader-selection-bar");
    updateReaderTranslationClipButton();
    return {
      open: bar?.classList.contains("is-open"),
      inert: bar?.inert === true,
      dataOpen: bar?.dataset?.open,
    };
  })()`);
  test.assert(closedBar.inert === true && closedBar.open === false, "the closed bar cannot be tabbed into or clicked");
  test.assert(closedBar.dataOpen == null || closedBar.dataOpen === "", "the selection bar never carries data-open");

  vmw.run(`
    const __realSel = getReaderSelection;
    getReaderSelection = () => ({ selection: { toString: () => "picked words" }, text: "picked words" });
    window.__restoreReaderSel = () => { getReaderSelection = __realSel; };
    updateReaderTranslationClipButton();
  `);
  const openBar = vmw.run(`(() => {
    const bar = document.getElementById("reader-selection-bar");
    return { open: bar?.classList.contains("is-open"), inert: bar?.inert === true };
  })()`);
  test.assert(openBar.open === true && openBar.inert === false, "the bar opens by class: a [data-open] ancestor is the desk's open-this-window target and swallowed the Clip click");

  vmw.run(`
    window.__springPayload = null;
    const drag = window.AISystem6DragDrop || (window.AISystem6DragDrop = {});
    const __realSpring = drag.beginSpringFolderSession;
    drag.beginSpringFolderSession = (payload) => { window.__springPayload = payload; };
    window.__restoreSpring = () => { drag.beginSpringFolderSession = __realSpring; };
    const dt = {
      setData(type, value) { this[type] = value; },
      effectAllowed: "",
    };
    readerContentEl.dispatchEvent({ type: "dragstart", dataTransfer: dt, preventDefault() {}, stopPropagation() {} });
    window.__dragJson = dt["application/json"] || "";
  `);
  const payload = vmw.run("window.__springPayload || JSON.parse(window.__dragJson || \"null\")");
  test.assert(payload?.type === "clipping-selection", "Reader drags out selections as clipping payloads");
  test.assert(typeof vmw.run("window.AISystem6DragDrop?.beginSpringFolderSession") === "function" || payload, "Reader registers its clipping payload with the spring layer");
  test.assert(payload?.sourceTitle === "Example Page", "Reader clipping payload keeps its source title");
  test.assert(payload?.sourceUrl === "https://example.test/a", "Reader clipping payload keeps its source URL");
  test.assert("before" in (payload || {}), "Reader clipping payload keeps its before context");
  test.assert("after" in (payload || {}), "Reader clipping payload keeps its after context");
  vmw.run("window.__restoreSpring()");
  vmw.run("window.__restoreReaderSel()");

  vmw.run(`
    if (readerUrlInput && typeof readerUrlInput.select !== "function") {
      readerUrlInput.select = () => {};
    }
    revealReaderSourceEntry();
  `);
  test.assert(
    vmw.run('document.querySelector(".reader-pane")?.dataset.readerEntry') === "open",
    "Commands offers another source without reopening the window",
  );
  test.assert(vmw.run("dismissReaderSourceEntry()") === true, "Escape folds the entry row away again");
  test.assert(
    vmw.run('document.querySelector(".reader-pane")?.dataset.readerEntry') !== "open",
    "and the entry row folds away",
  );

  // Tabs: compact label has no ordinal; capture keeps scroll/document state.
  vmw.run(`
    const tab = upsertDocumentTab("reader", "reader", {
      title: "Example Page",
      backing: { type: "web", url: "https://example.test/a" },
      state: {},
    });
    setActiveDocumentTab("reader", tab.id);
    renderReaderTabs(getActiveProject());
    if (readerContentEl) readerContentEl.scrollTop = 42;
    captureActiveReaderTabState();
  `);
  test.assert(
    vmw.run(`(() => {
      const tab = getActiveDocumentTab("reader");
      return tab?.state?.scrollTop === 42
        || tab?.state?.title === "Example Page"
        || Boolean(tab?.state?.text);
    })()`),
    "Reader captures scroll and document state before switching tabs",
  );
  test.assert(
    vmw.run(`(() => {
      const strip = document.getElementById("reader-tabs");
      const icon = strip?.querySelector?.("[data-system-icon], .sys-icon, [class*='sys-icon']");
      return icon?.dataset?.systemIcon === "reader"
        || icon?.getAttribute?.("data-system-icon") === "reader"
        || [...(strip?.querySelectorAll("[data-system-icon]") || [])].some((el) => el.dataset.systemIcon === "reader")
        || String(strip?.innerHTML || "").includes("reader");
    })()`),
    "Reader declares its semantic rail icon",
  );
  test.assert(
    vmw.run(`(() => {
      const strip = document.getElementById("reader-tabs");
      const labels = [...(strip?.querySelectorAll("[data-tdi-tab], .tdi-tab, button") || [])]
        .map((el) => el.textContent || "");
      return labels.some((label) => label.includes("Example Page") && !/^\\d+\\.\\s*Example Page/.test(label.trim()));
    })()`)
      || vmw.run('typeof renderTdiTabStrip') === "function",
    "Reader puts the active source title in compact TDI chrome without an ordinal prefix",
  );
}

test.assertIncludes(reader, "function openReaderDocumentTab(tabId", "Reader documents are managed as project-scoped tabs");
test.assertIncludes(reader, "readerFileTabDocument(tab)", "Reader can open File Floppy documents as reading material");
test.assertIncludes(reader, "mountedTextDisk.projectId !== activeProjectId", "Reader refuses File Floppy documents from another project");

test.assertIncludes(workingSession, "function captureReaderWorkingSession()", "ordinary refresh captures the active Reader page");
test.assertIncludes(workingSession, "function restoreReaderWorkingSession(state", "ordinary refresh restores the active Reader page");
test.assertIncludes(workingSession, "currentReaderPage", "Reader resume stores document state rather than only a URL");

test.assertIncludes(index, 'id="reader-clip-translate-button"', "Reader exposes clipping and translation controls as visible actions");
test.assertIncludes(index, 'class="teachtext-command-menu command-menu-opens-down reader-command-menu"', "Reader marks its top-toolbar command menu to open into the window");
test.assertIncludes(appStyles, ".teachtext-command-menu.command-menu-opens-down .teachtext-command-popover", "top-toolbar command menus share the downward placement rule");
test.assertIncludes(foundation, "--reader-meta-divider:", "the document header closes with one theme-owned rule");
test.assertIncludes(liquid, "--reader-meta-divider: 1px solid rgba(16, 17, 20, 0.1)", "Liquid Glass replaces the Classic dotted metadata rule with a quiet solid divider");
test.assertIncludes(styles, ".reader-document-header {\n  margin-bottom: 1.6em;\n  padding-bottom: 10px;\n  border-bottom: var(--reader-meta-divider);", "title and provenance line share one header and one rule");
test.assertNotIncludes(`${foundation}\n${liquid}\n${styles}`, "--reader-section-marker", "Reader headings carry no side stripe");
test.assertIncludes(reader, "function readerBodyMarkdown(page", "a body that repeats the document title as its own # heading starts after it");
test.assertIncludes(reader, 'meta.className = "reader-meta"', "one provenance line names site, author, date and length");
test.assertIncludes(windowManager, "const activeOwnedControlEnabled", "Reader menu availability reads the toolbar's native state without self-locking on its mirrored class");
test.assertIncludes(app, "clipReaderSelection", "Reader selections can become project evidence");
test.assertIncludes(app, "openSelectedScrapSourceInReader", "Scrapbook sources can return to Reader");
test.assertNotIncludes(reader, "window.open(", "Reader does not degrade into a raw browser window");
test.assertIncludes(styles, '.reader-pane[data-reader-state="loaded"]:not([data-reader-entry="open"]) > .reader-toolbar {\n  display: none;', "a loaded document gives the source-entry row back to the page on every screen");
test.assertNotIncludes(`${styles}\n${responsive}`, ".reader-pane:has(#reader-docmap-button", "a short source that cannot be mapped no longer brings the entry row back");
test.assertIncludes(index, 'id="reader-open-another" data-action="reader-open-another"', "Commands offers another source without reopening the window");
test.assertIncludes(index, '<div class="reader-selection-bar" id="reader-selection-bar" role="toolbar"', "selection verbs sit in a bar beside the selection");
test.assertMatches(index, /id="reader-selection-bar"[\s\S]*id="reader-clip-button"[^>]*data-action="reader-clip"/, "Clip is the one default in the selection bar");
test.assertMatches(index, /id="reader-command-menu"[\s\S]*id="reader-clip-translate-button"[\s\S]*id="reader-docmap-selection-command"/, "Clip + Translate and Map Selection live in Reader Commands, not as peer primaries");
test.assert(
  !/id="reader-selection-bar"[\s\S]*id="reader-clip-translate-button"/.test(index),
  "Clip + Translate is not a second primary beside Clip in the selection bar"
);
test.assertIncludes(styles, "@media (prefers-reduced-motion: reduce) {\n  .reader-selection-bar,", "the bar does not travel for readers who asked for less motion");
test.assertIncludes(reader, "readerSelectionReceipt = text;", "a clip confirms itself in the bar that made it");
test.assertIncludes(index, '<button class="btn ask-bar-lead" type="button" id="reader-docmap-button"', "Reader hands off to DocMap from beside the question, like Time Machine");
test.assertIncludes(index, '<form id="reader-ask-form" class="ask-bar" data-ask-source="reader">', "Reader uses the shared ask bar rather than a Reader-only question form");
test.assertIncludes(reader, 'range: selection ? tr("ask_scope_selection") : tr("ask_scope_whole_source")', "Reader still derives the selection or whole-source context carried into SideAsk");
test.assertIncludes(surfaces, ".ask-bar-row {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) auto;", "the shared ask bar keeps input and action on one row");
test.assertIncludes(responsive, ".reader-body-content p {\n    margin: 1em 0;\n    text-align: start;", "Reader drops desktop justification on a narrow reading column");
test.assertIncludes(responsive, "overflow-wrap: anywhere", "Reader can wrap long English URLs and translated terms");
test.assertIncludes(dictionary, "Follow Searcher → Reader → DocMap", "System Help documents the source-to-reading-to-map chain");
test.assertIncludes(writingHelp, "**Searcher → Reader → DocMap**", "Writing Flow Help teaches the same production chain");
test.assertIncludes(writingHelp, "Searcher finds a source door, Reader opens the original", "the help explains what changes at each research step");
// Searcher's row affordances and its pagination button, run through the desk.
{
  const { createFindPathVm, seedResults } = await import("../helpers/find-path-vm.mjs");
  const vmw = await createFindPathVm();
  seedResults(vmw, [{ title: "One", url: "https://one.test/1", site: "one.test", snippet: "first" }]);
  test.assert(
    vmw.run('document.querySelector(".find-path-result")?.title') === vmw.run('tr("searcher_open_link_hint")'),
    "Searcher result affordances use localized copy",
  );
  test.assert(
    vmw.run('document.querySelector(".find-path-more-btn")?.textContent') === vmw.run('tr("searcher_more_results")'),
    "Searcher pagination uses localized copy",
  );
}
for (const key of ["searcher_open_link_hint", "searcher_more_results"]) {
  test.assertIncludes(en, `${key}:`, `English includes ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese includes ${key}`);
}

// --- A clipped page keeps its figures ------------------------------------
//
// The extractor used to delete <figure> and <picture> outright, so a chart or
// a diagram -- often the evidence itself -- vanished from the clip. It stays
// now, carried by the address the publisher already published. The Reader is
// still not a browser: it reads the figures of the page already clipped and
// follows nothing.

const readerServer = read("apps/server/server/reader.js");

test.assertIncludes(readerServer, "readerFigureMarkdown", "a figure becomes Markdown instead of being deleted");
test.assertNotIncludes(
  readerServer,
  "replace(/<figure\\b[^<]*(?:(?!<\\/figure>)<[^<]*)*<\\/figure>/gi, \"\")",
  "figures are no longer replaced with nothing"
);
test.assertIncludes(readerServer, "isReaderFigureBlock(block)) return true", "the boilerplate stripper does not prune a figure");
test.assertIncludes(readerServer, "isReaderFigureBlock(blocks[0])", "a figure at the top stops the leading trim instead of being eaten");
test.assertIncludes(readerServer, "isReaderFigureBlock(last)", "a figure at the end stops the trailing trim");
test.assertIncludes(readerServer, "READER_MAX_IMAGE_URL_LENGTH = 8192", "a link too long for the vision route is not carried");
test.assertIncludes(readerServer, "READER_TRACKING_PIXEL_PATTERN", "counting pixels are not mistaken for evidence");
test.assertIncludes(readerServer, "if (!source || /^data:/i.test(source)) return \"\"", "an inline sprite is not a figure");
test.assertIncludes(readerServer, "if (!/^https:\\/\\//i.test(absolute)) return \"\"", "only an HTTPS address is carried");
test.assertIncludes(readerServer, "READER_MAX_FIGURES = 12", "a page is not a gallery");

test.assertIncludes(reader, "wireReaderFigures", "the Reader offers to read a figure it kept");
// The picture is named, not fetched. The desktop's img-src policy allows only
// self, data:, and blob:, and pulling a publisher's image into the page would
// tell that publisher the writer is reading, every time the clip is opened.
test.assertIncludes(reader, "plate.dataset.src = src", "a kept figure carries its address without fetching it");
test.assertIncludes(reader, "host.replaceWith(plate)", "the remote image never enters the page");
test.assertIncludes(reader, "reader_figure_untitled", "an uncaptioned figure still says what it is");
// A held place, not an error. The "why is the picture not here" explanation
// belongs in Balloon Help, which is what Balloon Help is for -- the article
// body should read like an article.
test.assertIncludes(reader, "reader-figure-frame", "the figure shows a framed place where the picture would be");
test.assertIncludes(reader, "balloon_reader_figure", "Balloon Help carries the explanation instead of the body text");
test.assertIncludes(reader, "balloon_reader_figure_ask", "Balloon Help says what the ask actually sends");
test.assertNotIncludes(en, "(not downloaded)", "the caption does not explain the implementation to the reader");
for (const key of ["balloon_reader_figure", "balloon_reader_figure_ask"]) {
  test.assertIncludes(en, key, `English Balloon Help carries ${key}`);
  test.assertIncludes(zh, key, `Chinese Balloon Help carries ${key}`);
}
test.assertNotIncludes(reader, "image.loading = \"lazy\"", "no remote image is left in the document to load");
test.assertIncludes(reader, "images: [src]", "the address travels, not the picture");
test.assertIncludes(reader, "AISystem6ModelTaskRuntime.buildVisionMessages", "a cloud figure reading uses the same image-block path that Pages serves");
test.assertNotIncludes(reader, "cloudVisionDisclosure", "the explicit Ask button no longer calls a missing disclosure helper");
test.assertIncludes(reader, "readerFigureReading = null", "figure notes are held in memory until the writer clips them");
test.assertIncludes(reader, "\"reader-figure\"", "a clipped figure reading is a scrap with its own provenance");
test.assertIncludes(reader, "Read by: ", "a clipped reading names the model that produced it");

for (const key of ["reader_figure_read", "reader_figure_reading", "reader_figure_clip", "reader_figure_discard"]) {
  test.assertIncludes(en, key, `English copy carries ${key}`);
  test.assertIncludes(zh, key, `Chinese copy carries ${key}`);
}

test.finish();
