// @ts-check
import { activeProjectId, assignCurrentReaderClipCount, assignCurrentReaderPage, assignSelectedChatFileId, chatFiles, cloudConfig, cloudCredentialReady, cloudCredentialTransportFields, conversation, currentLanguage, currentReaderClipCount, currentReaderPage, dropEffectForFilesOrMountedFiles, dropHasFilesOrMountedFiles, ensureClioProviderResolver, getLocalModelRequestName, importFilesToMountedTextDisk, importableFileAccept, mountedFileNamesFromDrop, mountedTextDisk, openTransientFilePicker, readerClipTranslateButton, readerContentEl, readerFetchButton, readerQuestionInput, readerStatusEl, readerUrlInput, readerWorkspaceEl, setControlLoading } from "../../app.ts";
import { exposeDeskGlobals } from "../core/desk-globals.ts";
import { markAskBarSent } from "../core/ask-bar.ts";
import { addMessage, createPendingMessage, fetchModelPayload, isCloudModelActive, ragGroundingInstruction, resolvePendingMessage, sendLocalModelTask, sideAskAnswerStyleInstruction, startWaitCycle, stopWaitCycle, submitUserText, updatePendingMessage, updatePendingStreamContent } from "../core/chat-messages.ts";
import { clipContextContent } from "../core/context-retrieval.ts";
import { isExternalDrop, readExternalDropPayload } from "../core/external-drop.ts";
import { markdownToSystemHtml, normalizeMarkdownText } from "../core/markdown.ts";
import { resolveWritingRoutePrompt } from "../core/question-sheet.ts";
import { html, serviceErrorDetail } from "../core/strings.ts";
import { arrangeReaderAssistantSplit, updateMenuState } from "../core/window-manager.ts";
import { getReaderSelection } from "./selection-services.ts";
import { translateTextWithLocalModel } from "./translation.ts";
import type { ReaderPagesSource } from "./reader-pages.ts";
import { openClioStageApp } from "../core/actions.ts";
import { getDeploymentCapabilities } from "./export-import.ts";
import { createScrap, ensureFolder, getReaderSelectionContext } from "./scrapbook.ts";
import { beginLongTask, clearStatus, endLongTask, friendlyErrorDetail, getLongTaskSignal, insertIntoTeachText, isAbortError, readChatJson, setStatus } from "../core/persistence-status.ts";
import { getActiveProject, getReaderTabSite, nextAvailableProjectFileName, removeDocumentTab, setActiveDocumentTab, upsertDocumentTab } from "./project-disk.ts";
import { openTextFile } from "./documents-chat.ts";
import { tr, withMarkdownModelMessages } from "../core/config.ts";
import { renderDocuments } from "../windows/windows/documents/window.ts";
import { extractReaderUrls, getReaderSiteLabel, readerDocumentSource, readerReadingLength } from "../windows/windows/reader/model.ts";
import { activeReaderTab, captureActiveReaderTabState, getReaderTabs, openReaderDocument, readerMarkGray, renderReaderTabs, renderReaderUnavailableTab, resetReaderDocumentState, setReaderLoadingState, setReaderPaneState, setReaderStatusText, setReaderWindowTitle, showReaderNote, updateReaderClioStageButton, updateReaderTranslationClipButton } from "../windows/windows/reader/window.ts";
import { renderScraps } from "../windows/windows/scrapbook/window.ts";
import { renderMountedTextDisk } from "../windows/windows/text-disk/window.ts";

// Feature module: reader.

// Loaded before app.js as a classic script; shares the AI System 6 global scope.



/** One paragraph of a video transcript (features/video-transcript.js). */
type ReaderTranscriptParagraph = { id?: string; timeStart?: string; start?: string; timeEnd?: string; end?: string; blockIds?: string[]; text?: string; };
/** One SRT block of a video transcript. */
type ReaderTranscriptBlock = { index?: number; start?: string; end?: string; timeStart?: string; timeEnd?: string; text?: string; };
type ReaderVideoTranscript = {
  type?: string;
  id?: string;
  sourceName?: string;
  paragraphs?: ReaderTranscriptParagraph[];
  blocks?: ReaderTranscriptBlock[];
  [field: string]: unknown;
};
/** What a selection inside the transcript view resolves to. */
type ReaderTranscriptSelection = { start?: string; end?: string; blockIds?: string[]; [field: string]: unknown; };
/** A document the Reader shows: a web page, a File Floppy file, a Project CD or an export preview. */
type ReaderPage = {
  kind?: string;
  title?: string;
  text?: string;
  source?: string;
  url?: string;
  site?: string;
  author?: string;
  date?: string;
  fileName?: string;
  role?: string;
  videoTranscript?: ReaderVideoTranscript | null;
  [field: string]: unknown;
};
type ReaderTab = ReturnType<typeof getReaderTabs>[number];
type ReaderSubtitleBlock = { index: number; start: string; end: string; text: string; };

const readerSplitStorageKey = "aiSystem6.readerSplitSizes";

export function readerHasMarpFrontmatter(markdown: unknown): boolean {
  const text = normalizeMarkdownText(markdown);
  if (!text.startsWith("---\n")) return false;
  const end = text.indexOf("\n---", 4);
  return end > 0 && /^marp\s*:\s*true\s*$/im.test(text.slice(4, end));
}

// The ask bar sends the current selection when there is one and the whole
// source otherwise (see askReaderQuestion) — the scope row says which.
export function describeReaderAskScope() {
  if (!currentReaderPage) return { ready: false };
  const selection = (window.getSelection()?.toString() || "").trim();
  return {
    ready: true,
    object: currentReaderPage.title || tr("reader"),
    range: selection ? tr("ask_scope_selection") : tr("ask_scope_whole_source"),
  };
}

export async function openCurrentReaderInClioStage() {
  if (!currentReaderPage?.text || !readerHasMarpFrontmatter(currentReaderPage.text)) return;
  await openClioStageApp(({
    title: currentReaderPage.fileName || currentReaderPage.title || tr("clio_stage_label"),
    markdown: currentReaderPage.text,
    sourceKind: "reader",
    sourceItemId: currentReaderPage.fileName || currentReaderPage.url || "",
  }));
}

export function readerVideoTranscriptSource(fileName: string = ""): ReaderVideoTranscript | null {
  const raw = mountedTextDisk.fileSources?.[fileName];
  if (!raw) return null;
  const normalizer = window.AISystem6VideoTranscript?.normalizeVideoTranscriptSource;
  if (typeof normalizer === "function") return normalizer(raw, fileName);
  return {
    ...raw,
    paragraphs: Array.isArray(raw.paragraphs)
      ? raw.paragraphs.filter((item): item is ReaderTranscriptParagraph => Boolean(item) && typeof item === "object")
      : [],
    blocks: Array.isArray(raw.blocks)
      ? raw.blocks.filter((item): item is ReaderTranscriptBlock => Boolean(item) && typeof item === "object")
      : [],
  };
}

function readerVideoTranscriptSelectionContract(selection: Selection | null): ReaderTranscriptSelection | null {
  const source = currentReaderPage?.videoTranscript;
  if (!source || source.type !== "video_transcript") return null;
  const resolver = window.AISystem6VideoTranscript?.getParagraphForSelection;
  if (typeof resolver !== "function") return null;
  return resolver(selection, readerContentEl);
}

function renderReaderVideoTranscriptView(readerPage: ReaderPage | null): boolean {
  const transcript = readerPage?.videoTranscript;
  if (!transcript || transcript.type !== "video_transcript") return false;

  const paragraphs = Array.isArray(transcript.paragraphs) ? transcript.paragraphs : [];
  const blocks = Array.isArray(transcript.blocks) ? transcript.blocks : [];
  const compactTime = window.AISystem6VideoTranscript?.compactSrtTime || ((value: unknown) => String(value || ""));
  if (!paragraphs.length || !blocks.length) return false;

  const wrap = document.createElement("div");
  wrap.className = "reader-transcript-view";

  const heading = document.createElement("div");
  heading.className = "reader-transcript-heading";
  heading.textContent = tr("reader_video_transcript_view");
  wrap.append(heading);

  const paragraphList = document.createElement("div");
  paragraphList.className = "reader-transcript-paragraphs";
  paragraphs.forEach((paragraph, index) => {
    const item = document.createElement("article");
    item.className = "reader-transcript-paragraph";
    item.dataset.transcriptParagraphId = paragraph.id || `para-${index + 1}`;
    const timeStart = paragraph.timeStart || paragraph.start || "";
    const timeEnd = paragraph.timeEnd || paragraph.end || "";
    item.dataset.transcriptStart = timeStart;
    item.dataset.transcriptEnd = timeEnd;
    item.dataset.transcriptBlockIds = (paragraph.blockIds || []).join(",");
    const range = `${compactTime(timeStart)}-${compactTime(timeEnd)}`;
    item.innerHTML = html`
      <header><small>${range}</small><button type="button" data-jump-blocks="${(paragraph.blockIds || []).join(",")}">${html.raw(tr("reader_show_source_blocks"))}</button></header>
      <p>${paragraph.text || ""}</p>
    `;
    paragraphList.append(item);
  });
  wrap.append(paragraphList);

  const blockList = document.createElement("details");
  blockList.className = "reader-transcript-blocks";
  const blocksTitle = document.createElement("summary");
  blocksTitle.textContent = tr("reader_original_srt_blocks");
  blockList.append(blocksTitle);
  blocks.forEach((block) => {
    const row = document.createElement("article");
    row.className = "reader-transcript-block";
    row.id = `reader-srt-block-${block.index}`;
    row.dataset.transcriptBlockId = String(block.index);
    row.innerHTML = html`
      <header>#${String(block.index)} · <small>${compactTime(block.start)}-${compactTime(block.end)}</small></header>
      <p>${String(block.text || "")}</p>
    `;
    blockList.append(row);
  });
  wrap.append(blockList);

  const jumpToBlocks = (ids: string[]) => {
    if (!ids.length) return;
    blockList.open = true;
    const target = wrap.querySelector(`#reader-srt-block-${CSS.escape(ids[0] as string)}`);
    if (!target) return;
    target.classList.add("is-focus");
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => target.classList.remove("is-focus"), 900);
  };

  wrap.addEventListener("click", (event) => {
    const target = event.target as Element;
    const button = target.closest<HTMLElement>("[data-jump-blocks]");
    if (button) {
      const ids = String(button.dataset.jumpBlocks || "").split(",").map((id) => id.trim()).filter(Boolean);
      jumpToBlocks(ids);
      return;
    }
    const paragraph = target.closest<HTMLElement>("[data-transcript-paragraph-id]");
    if (!paragraph || target.closest("button, a, details, summary")) return;
    const ids = String(paragraph.dataset.transcriptBlockIds || "").split(",").map((id) => id.trim()).filter(Boolean);
    jumpToBlocks(ids);
  });

  readerContentEl.append(wrap);
  return true;
}

// Opened PDFs by project and name; only the File is kept, never stored.
export const readerPdfSources = new Map();
// Opened iWork files by project and name (N9): the File stays for the session
// so the server importer can serve its preview PDF for original-page reading
// and make the Office copy. Only the File is kept, never stored.
export const readerIworkSources = new Map();
export let readerPendingJump: ReaderPagesSource | null = null;
export function assignReaderPendingJump(value: ReaderPagesSource | null): void {
  readerPendingJump = value;
}

export function releaseReaderPages() {
  window.AISystem6ReaderPages?.teardown();
  readerContentEl?.classList.remove("has-pages");
}

// A PDF opens on its original pages (features/reader-pages.js). A Pages,
// Numbers or Keynote file goes through the same view with the PDF its own
// importer serves (features/iwork-reading.js, lazy); a conversion that fails
// keeps the text view and shows its own bar.
export async function syncReaderPagesView(page: ReaderPage): Promise<void> {
  const key = `${activeProjectId}::${page.fileName}`;
  const file = readerPdfSources.get(key);
  const jump = readerPendingJump;
  readerPendingJump = null;
  if (!file && readerIworkSources.has(key)) {
    try {
      await window.AISystem6LazyLoader.ensureIworkReadingModule();
      if (currentReaderPage === page) await window.AISystem6IworkReading.openPages({ page, jump });
    } catch {}
    return;
  }
  if (!file) return;
  try {
    await window.AISystem6LazyLoader.ensureReaderPagesModule();
    if (currentReaderPage === page) await window.AISystem6ReaderPages.show(file, page, jump);
  } catch {}
}

// A clipped article usually opens with its own "# Title". The header already
// sets that title once, so the body starts after it instead of repeating it.
function readerBodyMarkdown(page: ReaderPage): string {
  const text = String(page?.text || "");
  const match = text.match(/^\s*#\s+(.+?)\s*#*\s*(?:\n|$)/);
  if (!match) return text;
  const plain = (value: unknown) => String(value || "").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  return plain(match[1]) === plain(page.title) ? text.slice(match[0].length) : text;
}

function appendReaderDocumentHeader() {
  if (currentReaderPage?.videoTranscript?.type === "video_transcript") return;
  const header = document.createElement("header");
  header.className = "reader-document-header";
  const title = document.createElement("h1");
  title.textContent = currentReaderPage!.title ?? null;
  header.append(title);

  const length = readerReadingLength(currentReaderPage!.text);
  const metaItems = currentReaderPage!.kind === "fileDisk"
    ? [tr("mounted_text_disk"), currentReaderPage!.fileName]
    : currentReaderPage!.kind === "projectCd"
      ? [tr("project_cd"), tr("read_only")]
      : [getReaderSiteLabel(currentReaderPage), currentReaderPage!.author, currentReaderPage!.date];
  metaItems.push(tr(length.cjk ? "reader_length_chars" : "reader_length_words", length.count.toLocaleString(), length.minutes));
  const meta = document.createElement("p");
  meta.className = "reader-meta";
  meta.textContent = metaItems.filter(Boolean).join(" \u00b7 ");
  header.append(meta);
  readerContentEl.append(header);
}

function renderReaderDocumentView({ renderedVideoTranscript = false } = {}) {
  readerContentEl.replaceChildren();
  appendReaderDocumentHeader();
  if (renderedVideoTranscript) {
    renderReaderVideoTranscriptView(currentReaderPage);
  } else {
    const body = document.createElement("div");
    body.className = "reader-body-content";
    body.innerHTML = markdownToSystemHtml(readerBodyMarkdown(currentReaderPage!));
    wireReaderFigures(body);
    readerContentEl.append(body);
  }
  setReaderStatusText(tr("reader_reading_mode"));
  updateReaderClioStageButton();
}

// Figures a clipped page brought with it.
//
// The Reader is still not a browser: it reads the figures of the page already
// clipped and follows nothing. What travels is the address the publisher
// already put on the open web, not the bytes and not the writer's disk — and
// the notes stay on screen until the writer clips them, like every other
// piece of model output here.

let readerFigureReading: { src: string; label: string; text: string; model: string; }|null = null;

// The picture is named, not fetched.
//
// The desktop's own policy is img-src 'self' data: blob:, and that is the
// right answer here for a second reason: pulling a publisher's image into the
// page would tell that publisher the writer is reading their piece, every
// time the clip is opened. So the figure arrives as a plate carrying its
// caption, and its address travels only when the writer asks for it to be
// read. Reading a figure is a decision, like every other send on this desk.
function wireReaderFigures(body: HTMLElement): void {
  body.querySelectorAll<HTMLImageElement>("img[src^='https://']").forEach((image) => {
    const src = image.getAttribute("src") || "";
    const label = image.getAttribute("alt") || "";

    const plate = document.createElement("figure");
    plate.className = "reader-figure";
    plate.dataset.src = src;
    // Where the picture would be. A framed rectangle is how a Macintosh
    // document has always shown a picture it is holding a place for; a dashed
    // box would read as an error, and nothing here has gone wrong.
    plate.dataset.balloonHelp = "balloon_reader_figure";

    const frame = document.createElement("div");
    frame.className = "reader-figure-frame";
    frame.setAttribute("aria-hidden", "true");

    const caption = document.createElement("figcaption");
    caption.className = "reader-figure-caption";
    caption.textContent = label || tr("reader_figure_untitled");

    const row = document.createElement("div");
    row.className = "reader-figure-actions";

    const read = document.createElement("button");
    read.type = "button";
    read.className = "btn mini-btn reader-figure-read";
    // The Reader already has one verb for putting a question to what is on
    // screen. A figure is part of what is on screen, so it uses that verb
    // rather than teaching a second one.
    read.textContent = tr("reader_figure_read");
    read.dataset.balloonHelp = "balloon_reader_figure_ask";
    read.addEventListener("click", () => readReaderFigure(plate, row));
    row.append(read);

    plate.append(frame, caption, row);
    // A lone image is wrapped in a paragraph by the Markdown renderer, and
    // that paragraph carries the body's indent and justification.
    const host = image.parentElement?.children.length === 1
      && image.parentElement.tagName === "P"
      ? image.parentElement
      : image;
    host.replaceWith(plate);
  });
}

async function readReaderFigure(plate: HTMLElement, row: HTMLElement): Promise<void> {
  const src = plate.dataset.src || "";
  const label = plate.querySelector(".reader-figure-caption")?.textContent || "";
  if (!src) return;

  const button = row.querySelector(".reader-figure-read");
  setControlLoading(button, true, tr("reader_figure_reading"));
  setReaderStatusText(tr("reader_figure_reading"));

  try {
    // The writer clicked this one picture explicitly. On a cloud route the
    // address can ride the ordinary OpenAI-compatible image block (including
    // on Pages, which has no dedicated /vision/analyze Function). A local VLM
    // still uses the Node vision route, which downloads and inlines the image.
    const signal = typeof getLongTaskSignal === "function" ? getLongTaskSignal() : null;
    if (typeof ensureClioProviderResolver === "function") {
      await ensureClioProviderResolver().catch(() => {});
    }
    const capabilities = typeof getDeploymentCapabilities === "function"
      ? await getDeploymentCapabilities()
      : {};
    if (capabilities?.public_deployment
      && !(typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady())) {
      await window.AISystem6ClioProvider?.resolve?.({ reason: "reader-vision" });
    }
    let data;
    if (typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady()) {
      const result = await sendLocalModelTask({
        payload: {
          model: getLocalModelRequestName(),
          messages: window.AISystem6ModelTaskRuntime.buildVisionMessages({
            projectId: activeProjectId,
            mode: "writing-context",
            name: label,
            dataUrl: src,
            detail: "low",
          }),
          temperature: 0.2,
          max_tokens: 900,
          stream: false,
          ai_system6_task_kind: "extract-vision-writing-context",
        },
        signal,
        taskKind: "extract-vision-writing-context",
        streamPreference: "json",
      });
      data = { text: result?.text, model: result?.model };
    } else {
      const response = await window.AISystem6Capabilities.requestService("vision.analyze", {
        init: {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            images: [src],
            mode: "writing-context",
            name: label,
            detail: "low",
            modelRoute: modelRouteForVisionRequest(),
          }),
        },
      });
      data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.detail || data?.error || tr("image_vision_empty"));
    }
    const text = String(data?.text || "").trim();
    if (!text) throw new Error(tr("image_vision_empty"));

    readerFigureReading = { src, label, text, model: String(data?.model || "") };
    renderReaderFigureReading(row);
    setReaderStatusText(tr("reader_figure_ready"));
  } catch (error) {
    if (typeof isAbortError === "function" && isAbortError(error)) return;
    setStatus(tr("image_vision_failed", friendlyErrorDetail(error)));
  } finally {
    setControlLoading(button, false, tr("reader_figure_read"));
  }
}

/**
 * Cloud is used when the writer has chosen a cloud model, exactly as the rest
 * of the desk decides it. Vision is not a separate opinion about routing.
 */
function modelRouteForVisionRequest() {
  if (typeof isCloudModelActive !== "function" || !isCloudModelActive()) return {};
  return {
    cloud: {
      active: true,
      ...(typeof cloudCredentialTransportFields === "function"
        ? cloudCredentialTransportFields("status")
        : {}),
    },
  };
}

function renderReaderFigureReading(row: HTMLElement): void {
  row.parentElement?.querySelectorAll(".reader-figure-reading").forEach((node) => node.remove());
  if (!readerFigureReading) return;

  const panel = document.createElement("div");
  panel.className = "reader-figure-reading scrap-reading-proposal";

  const text = document.createElement("span");
  text.className = "scrap-reading-proposal-text";
  text.textContent = readerFigureReading.text;
  panel.append(text);

  const actions = document.createElement("div");
  actions.className = "reader-figure-actions";

  const keep = document.createElement("button");
  keep.type = "button";
  keep.textContent = tr("reader_figure_clip");
  keep.addEventListener("click", () => clipReaderFigureReading(panel));

  const discard = document.createElement("button");
  discard.type = "button";
  discard.textContent = tr("reader_figure_discard");
  discard.addEventListener("click", () => {
    readerFigureReading = null;
    panel.remove();
    setReaderStatusText(tr("reader_reading_mode"));
  });

  actions.append(keep, discard);
  panel.append(actions);
  row.insertAdjacentElement("afterend", panel);
}

function clipReaderFigureReading(panel: HTMLElement, figure = readerFigureReading): void {
  if (!figure) return;

  const title = currentReaderPage?.title || "Reader Clip";
  const capturedAt = new Date().toISOString();
  const url = currentReaderPage?.url || "";
  const site = currentReaderPage?.site || "";

  const scrapBody = [
    `Figure: ${figure.label || figure.src}`,
    "",
    figure.text,
    "",
    "---",
    `Source: ${title}`,
    site ? `Site: ${site}` : "",
    url ? `URL: ${url}` : "",
    `Figure address: ${figure.src}`,
    // Whose eyes read it. A reader deserves to know a model wrote these notes.
    figure.model ? `Read by: ${figure.model}` : "",
    `Time: ${new Date(capturedAt).toLocaleString()}`,
  ].filter(Boolean).join("\n");

  const scrap = createScrap(
    `Figure: ${(figure.label || figure.src).slice(0, 20)}...`,
    scrapBody,
    {
      source: {
        type: "reader-figure",
        readerKind: currentReaderPage?.kind || "web",
        title,
        url,
        site,
        imageUrl: figure.src,
        model: figure.model,
        capturedAt,
      },
      capturedAt,
    }
  );

  // [lane-honesty] createScrap's only failure mode is "no project mounted",
  // and it already shows that status itself. The "clipped" claim below used
  // to fire unconditionally, clobbering that real message with a false one
  // whenever scrap creation failed.
  if (scrap) {
    scrap.tags = [...new Set(["reader-clip", "figure", ...(scrap.tags || [])])];
    assignCurrentReaderClipCount(currentReaderClipCount + ( 1));
    window.AISystem6DeskState.saveDeskState();
    renderScraps();
    setReaderStatusText(tr("reader_clips_count", currentReaderClipCount));
    setStatus(tr("reader_clipped"));
  }

  figure = null;
  panel.remove();
}

export async function fetchReaderPage(urlArg: unknown = null): Promise<void> {
  let url = typeof urlArg === "string" ? urlArg : null;
  const inputValue = readerUrlInput.value.trim();

  if (!url && !inputValue) return;

  if (!url) {
    const urls = extractReaderUrls(inputValue);
    if (urls.length !== 1 || urls[0] !== inputValue) {
      setStatus(urls.length > 1 ? tr("reader_one_url_only") : tr("reader_invalid_url"));
      return;
    }

    url = urls[0];
  }

  try {
    const parsed = new URL(String(url || ""));
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      setStatus(tr("reader_invalid_url"));
      return;
    }
  } catch {
    setStatus(tr("reader_invalid_url"));
    return;
  }

  setReaderLoadingState(tr("reader_fetching"));
  try {
    const response = await window.AISystem6Capabilities.requestService("reader.remote", { url });
    let data: ReaderPage | null = null;
    if (!response.ok) {
      const body = await response.text();
      // A page that builds its text with JavaScript: the server's ladder
      // could not read it, so it is drawn by Time Machine's live engine (this
      // Mac's WebKit, or the browse origin) and the drawn page is read.
      data = readerNeedsRender(body) ? await readerRenderedArticle(url) : null;
      if (!data) throw new Error(serviceErrorDetail(response.status, body));
    } else {
      data = (await response.json()) as ReaderPage;
    }
    const readerDoc = { ...data, kind: "web", source: data.url };
    createReaderWebDocumentTab(readerDoc, { forceNew: true });
    openReaderDocument(readerDoc);
  } catch (error) {
    // The address stays in the entry row, so the writer can correct it.
    assignCurrentReaderPage( null);
    setReaderWindowTitle();
    setReaderPaneState("empty");
    updateReaderTranslationClipButton();
    showReaderNote(tr("reader_error", friendlyErrorDetail(error)));
    setReaderStatusText(tr("ready"));
  } finally {
    document.body.classList.remove("is-busy");
    readerMarkGray(readerFetchButton, false, "balloon_disabled_working");
    updateMenuState();
  }
}

function readerNeedsRender(body: string): boolean {
  try {
    return JSON.parse(body)?.code === "reader_needs_render";
  } catch {
    return false;
  }
}

export async function readerRenderedArticle(url: string | null | undefined): Promise<ReaderPage | null> {
  try {
    await window.AISystem6LazyLoader.ensureTimeMachineEngineModule();
    const engines = window.AISystem6TimeMachineEngines;
    if (!engines) return null;
    setReaderLoadingState(tr("reader_rendering"));
    const dom = await engines.renderForReader(url);
    if (!dom?.html) return null;
    const response = await window.AISystem6Capabilities.requestService("reader.extract", { url, html: String(dom.html) });
    if (!response.ok) return null;
    const article = await response.json();
    // The address the writer asked for stays the source, as it does for a
    // page the server read itself.
    return { ...article, url, via: "rendered" };
  } catch {
    return null;
  }
}

// One file picker for the whole desktop: Reader used to build its own bare
// <input type=file>, which never restricted the file kinds it can read.
export function promptReaderFileImport() {
  openTransientFilePicker({
    accept: importableFileAccept,
    multiple: true,
    onSelect: (files) => importFilesIntoReader(files),
  });
}

export function createReaderFileDocumentTab(fileName: string) {
  const project = getActiveProject();
  const previousActiveId = project?.activeDocumentTabIds?.reader || null;
  const tab = upsertDocumentTab("reader", "source_view", {
    title: fileName,
    backing: { type: "fileDisk", fileName },
    state: { kind: "fileDisk", fileName, source: `File Floppy: ${fileName}` },
  }, project);
  if (previousActiveId && previousActiveId !== tab?.id) {
    setActiveDocumentTab("reader", previousActiveId, project);
  }
  return tab;
}

function createReaderWebDocumentTab(page: ReaderPage, { forceNew = true }: { forceNew?: boolean; } = {}) {
  const project = getActiveProject();
  if (!project || !page?.url) return null;
  if (typeof captureActiveReaderTabState === "function") captureActiveReaderTabState();
  const tab = upsertDocumentTab("reader", page.role || "source_view", {
    title: page.title || page.url,
    backing: { type: "web", url: page.url },
    state: {
      kind: page.kind || "web",
      title: page.title || page.url,
      text: page.text || "",
      source: page.source || page.url,
      url: page.url,
      site: page.site || getReaderTabSite(page.url),
      author: page.author || "",
      date: page.date || "",
      fileName: page.fileName || "",
      videoTranscript: page.videoTranscript || null,
    },
    forceNew,
  }, project);
  renderReaderTabs(project);
  window.AISystem6DeskState.saveDeskState();
  return tab;
}

function readerFileTabDocument(tab: ReaderTab | undefined): ReaderPage | null {
  // A File Floppy tab names its file by a string; the record type leaves its fields open.
  const fileName = (tab?.backing?.fileName || tab?.fileName || "") as string;
  if (!fileName || mountedTextDisk.projectId !== activeProjectId || !mountedTextDisk.files.includes(fileName)) {
    return null;
  }
  const text = mountedTextDisk.fileBodies[fileName] || "";
  if (!text.trim()) return null;
  return {
    kind: "fileDisk",
    title: tab?.title || fileName,
    text,
    source: `File Floppy: ${fileName}`,
    fileName,
    videoTranscript: readerVideoTranscriptSource(fileName),
  };
}

export async function openReaderFileDocumentTab(tabId: string | undefined): Promise<void> {
  const tab = getReaderTabs().find((item) => item.id === tabId);
  if (activeReaderTab()?.id !== tabId) captureActiveReaderTabState();
  const readerDoc = readerFileTabDocument(tab);
  if (!readerDoc) {
    setStatus(tr("reader_file_unavailable"));
    setActiveDocumentTab("reader", tabId);
    renderReaderUnavailableTab(tab);
    renderReaderTabs();
    return;
  }
  if (!tab) return;
  setActiveDocumentTab("reader", tab.id);
  renderReaderTabs();
  await openReaderDocument(readerDoc);
  requestAnimationFrame(() => {
    readerContentEl.scrollTop = Number(tab.state?.scrollTop) || 0;
  });
}

export function openReaderDocumentTab(tabId: string | undefined): boolean {
  const project = getActiveProject();
  const tab = getReaderTabs(project).find((item) => item.id === tabId);
  if (!tab) return false;
  if (typeof captureActiveReaderTabState === "function") captureActiveReaderTabState();
  setActiveDocumentTab("reader", tab.id, project);
  if (tab.backing?.type === "fileDisk") {
    openReaderFileDocumentTab(tab.id);
    return true;
  }
  renderReaderTabs(project);
  window.AISystem6DeskState.saveDeskState();
  if (tab.backing?.type === "exportPreview") {
    openReaderDocument({
      kind: "exportPreview",
      title: tab.title || tr("reader"),
      text: tab.state?.markdown || tab.state?.text || "",
      source: tab.state?.source || tr("reader"),
    } as unknown as ReaderPage);
  } else if (String(tab.state?.text || "").trim()) {
    openReaderDocument({
      kind: tab.state!.kind || "web",
      title: tab.state!.title || tab.title || tr("reader"),
      text: tab.state!.text,
      source: tab.state!.source || tab.backing?.url || tab.state!.url || "",
      url: tab.state!.url || tab.backing?.url || "",
      site: tab.state!.site || getReaderTabSite(String(tab.state!.url || tab.backing?.url || "")),
      author: tab.state!.author || "",
      date: tab.state!.date || "",
      fileName: tab.state!.fileName || "",
      videoTranscript: tab.state!.videoTranscript || null,
    } as unknown as ReaderPage).then(() => {
      requestAnimationFrame(() => {
        readerContentEl.scrollTop = Number(tab.state?.scrollTop) || 0;
      });
    });
  } else {
    fetchReaderPage(tab.backing?.url || tab.state?.url || tab.url);
  }
  return true;
}

async function revealReaderVideoTranscriptRange(fileName: string, blockIds: Iterable<unknown> | ArrayLike<unknown> = []): Promise<boolean> {
  if (!fileName || mountedTextDisk.projectId !== activeProjectId || !mountedTextDisk.files.includes(fileName)) {
    setStatus(tr("reader_file_unavailable"));
    return false;
  }
  const tab = createReaderFileDocumentTab(fileName);
  await openReaderFileDocumentTab(tab!.id);
  window.AISystem6WindowManager.openWindow("reader");
  const ids = Array.from(blockIds || []).map((id) => String(id || "").trim()).filter(Boolean);
  const targetId = ids[0];
  if (!targetId) return true;
  requestAnimationFrame(() => {
    const target = readerContentEl.querySelector(`#reader-srt-block-${CSS.escape(targetId)}`);
    if (!target) return;
    target.classList.add("is-focus");
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => target.classList.remove("is-focus"), 1200);
  });
  return true;
}

export function closeReaderFileDocumentTabs(fileNames: string[] | null = null): void {
  const project = getActiveProject();
  if (!project) return;
  const names = fileNames ? new Set<unknown>(Array.from(fileNames || []).map((name) => String(name || ""))) : null;
  const tabs = getReaderTabs(project).filter((tab) =>
    tab.backing?.type === "fileDisk" && (!names || names.has(tab.backing.fileName))
  );
  tabs.forEach((tab) => removeDocumentTab("reader", tab.id, project));
  if (currentReaderPage?.kind === "fileDisk" && (!fileNames || (fileNames as readonly (string | undefined)[]).includes(currentReaderPage.fileName))) {
    resetReaderDocumentState();
  }
  renderReaderTabs();
}

async function importFilesIntoReader(files: Iterable<File> | ArrayLike<File> | null | undefined): Promise<void> {
  const droppedFiles = Array.from(files || []).filter(Boolean);
  if (!droppedFiles.length) return;

  if (!getActiveProject()) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return;
  }

  const controller = new AbortController();
  readerWorkspaceEl?.classList.add("is-importing");
  setReaderLoadingState(tr("reader_drop_importing"));
  try {
    const result = await importFilesToMountedTextDisk(droppedFiles, {
      controller,
      statusEl: readerStatusEl,
      source: "readerDrop",
    });
    const { mountedFileNames, embeddedChunks, failures, embeddingFailed } = result;
    if (!mountedFileNames.length) {
      setStatus(readerStatusEl.textContent || tr("file_disk_mount_failed_all", failures.length || droppedFiles.length));
      resetReaderDocumentState();
      return;
    }

    const baseStatus = embeddingFailed
      ? tr("keyword_indexed_chunks", embeddedChunks.length, mountedFileNames.length)
      : tr("reader_drop_inserted_floppy", mountedFileNames.length, embeddedChunks.length);
    const failureSummary = failures.length ? window.AISystem6Floppy.formatFileDiskFailureSummary(failures).replace(/\n/g, " ") : "";
    const statusMessage = failures.length
      ? `${baseStatus} ${tr("file_disk_failed_count", failures.length)} ${failureSummary}`.trim()
      : baseStatus;
    if (failures.length) readerStatusEl.title = window.AISystem6Floppy.formatFileDiskFailureTitle(failures);
    setStatus(statusMessage);
    await openMountedFilesInReader(mountedFileNames);
    setReaderStatusText(statusMessage);
  } catch (error) {
    const message = isAbortError(error) ? tr("file_disk_canceled") : friendlyErrorDetail(error);
    setReaderStatusText(message);
    setStatus(message);
    resetReaderDocumentState();
  } finally {
    document.body.classList.remove("is-busy");
    readerWorkspaceEl?.classList.remove("is-importing", "is-dragging");
    readerMarkGray(readerFetchButton, false, "balloon_disabled_working");
    renderMountedTextDisk();
    updateMenuState();
  }
}

// One reader for the internal File Floppy drag; Reader used to keep a
// character-for-character copy of it.
function readerMountedFileNamesFromDrop(event: DragEvent): string[] {
  return mountedFileNamesFromDrop(event);
}

export function readerCanAcceptDrop(event: DragEvent): boolean {
  return dropHasFilesOrMountedFiles(event);
}

export function readerDropEffect(event: DragEvent): string {
  // Outside material is always a copy. Asking for "move" on a link dragged
  // out of a browser cancels the drop before it can start, which is why
  // dropping a URL on Reader used to do nothing at all.
  return isExternalDrop(event) ? "copy" : dropEffectForFilesOrMountedFiles(event);
}

async function openMountedFilesInReader(fileNames: string[] = []): Promise<boolean> {
  const names = Array.from(new Set(fileNames)).filter((name) => mountedTextDisk.files.includes(name));
  if (!names.length) {
    setStatus(tr("reader_file_unavailable"));
    return false;
  }
  const tabs = names.map((name) => createReaderFileDocumentTab(name));
  renderReaderTabs();
  if (tabs[0]) openReaderDocumentTab(tabs[0].id);
  window.AISystem6WindowManager.openWindow("reader");
  setStatus(tr("viewing_mounted_file"));
  return true;
}

export function handleReaderDrop(event: DragEvent): boolean {
  if (!readerCanAcceptDrop(event)) return false;
  event.preventDefault();
  event.stopPropagation();
  readerWorkspaceEl?.classList.remove("is-dragging");
  const mountedFileNames = readerMountedFileNamesFromDrop(event);
  if (mountedFileNames.length) {
    openMountedFilesInReader(mountedFileNames);
    return true;
  }
  // Outside material goes through the shared external-drop reader, so Reader
  // recognizes the same payloads as the desktop instead of only files.
  const payload = readExternalDropPayload(event);
  if (payload?.files.length) {
    importFilesIntoReader(payload.files);
    return true;
  }
  // A dropped link is one source to read, not a page to browse: it goes
  // through the same extraction as the Open field.
  if (payload?.urls.length) {
    if (readerUrlInput) readerUrlInput.value = String(payload.urls[0] || "");
    if (payload.urls.length > 1) setStatus(tr("reader_one_url_only"));
    fetchReaderPage(payload.urls[0]);
    return true;
  }
  if (readerStatusEl) setReaderStatusText(tr("external_drop_needs_source"));
  setStatus(tr("external_drop_needs_source"));
  return false;
}

// The selection bar. What acts on selected text sits beside the selection
// instead of in a toolbar the loaded document has already folded away, and it
// floats over the page's lower corner so selecting never moves the text. The
// clip verbs used to live in a hidden row and an overflow menu, which left
// the Reader's own reason for existing reachable only from the Edit menu.
export let readerSelectionReceipt = "";

function clipReaderSelection() {
  const { selection, text } = getReaderSelection();

  if (!text) {
    setStatus(tr("select_text_first"));
    return;
  }

  const title = currentReaderPage?.title || "Reader Clip";
  const sourceRef = readerDocumentSource(currentReaderPage);
  const url = currentReaderPage?.url || "";
  const site = currentReaderPage?.site || "";
  const capturedAt = new Date().toISOString();

  const context = getReaderSelectionContext(selection, text);
  const transcriptContract = readerVideoTranscriptSelectionContract(selection);
  const isVideoTranscriptClip = currentReaderPage?.videoTranscript?.type === "video_transcript" && transcriptContract;
  const videoSourceTitle = currentReaderPage?.videoTranscript?.sourceName || title;
  const videoTimeStart = transcriptContract?.start || "";
  const videoTimeEnd = transcriptContract?.end || "";
  const originalBlockIds = transcriptContract?.blockIds || [];

  const scrapBody = text;
  const pageInfo = window.AISystem6ReaderPages?.selectionPage(selection);

  const scrap = createScrap(
    `Clip: ${text.slice(0, 20)}...`,
    scrapBody,
    {
      source: {
        type: "reader-clip",
        ...pageInfo,
        readerKind: currentReaderPage?.kind || "web",
        title,
        url,
        source: sourceRef,
        site,
        fileName: currentReaderPage?.fileName || "",
        author: currentReaderPage?.author || "",
        date: currentReaderPage?.date || "",
        capturedAt,
        sourceId: currentReaderPage?.videoTranscript?.id || "",
        sourceTitle: isVideoTranscriptClip ? videoSourceTitle : title,
        sourceKind: isVideoTranscriptClip ? "video_transcript" : "",
        timeStart: videoTimeStart,
        timeEnd: videoTimeEnd,
        timeRange: transcriptContract ? { start: videoTimeStart, end: videoTimeEnd } : null,
        originalBlockIds,
        originalSrtBlockIds: originalBlockIds,
        nearbyContext: context,
        textQuote: context.anchor || null,
      },
      selectedText: text,
      sourceId: currentReaderPage?.videoTranscript?.id || "",
      sourceTitle: isVideoTranscriptClip ? videoSourceTitle : title,
      sourceKind: isVideoTranscriptClip ? "video_transcript" : "",
      timeStart: videoTimeStart,
      timeEnd: videoTimeEnd,
      originalBlockIds,
      nearbyContext: context,
      capturedAt,
      context,
    }
  );

  // Tag it as a clip
  // [lane-honesty] createScrap's only failure mode is "no project mounted",
  // and it already shows that status itself. The "clipped" claim used to
  // fire unconditionally below, clobbering that real message with a false
  // one whenever scrap creation failed.
  if (scrap) {
    const sourceTags = isVideoTranscriptClip
      ? ["reader-clip", "file-disk", "video-transcript"]
      : currentReaderPage?.kind === "fileDisk" ? ["reader-clip", "file-disk"] : ["reader-clip", "web"];
    scrap.tags = [...new Set([...sourceTags, ...(scrap.tags || [])])];
    assignCurrentReaderClipCount(currentReaderClipCount + ( 1));
    window.AISystem6DeskState.saveDeskState();
    renderScraps();
    // Clip success must paint both sides: Reader's count and the Scrapbook stack.
    if (readerStatusEl) setReaderStatusText(tr("reader_clips_count", currentReaderClipCount));
    window.AISystem6WritingFlow?.updateFlowGuideChecklist?.({ render: false });
    readerSelectionReceipt = text;
    setStatus(pageInfo ? tr("reader_clipped_page", pageInfo.page) : tr("reader_clipped"));
  }
  updateReaderTranslationClipButton();
}

export async function clipReaderSelectionWithTranslation() {
  const { selection, text } = getReaderSelection();

  if (!text) {
    setStatus(tr("select_text_first"));
    return;
  }

  const targetLanguage = window.AISystem6Translation.getTranslationTargetForUi(text);
  if (!targetLanguage) {
    setStatus(tr("reader_clip_no_translation_needed"));
    updateReaderTranslationClipButton();
    return;
  }

  const title = currentReaderPage?.title || "Reader Clip";
  const sourceRef = readerDocumentSource(currentReaderPage);
  const url = currentReaderPage?.url || "";
  const site = currentReaderPage?.site || "";
  const capturedAt = new Date().toISOString();
  const context = getReaderSelectionContext(selection, text);
  const transcriptContract = readerVideoTranscriptSelectionContract(selection);
  const isVideoTranscriptClip = currentReaderPage?.videoTranscript?.type === "video_transcript" && transcriptContract;
  const videoSourceTitle = currentReaderPage?.videoTranscript?.sourceName || title;
  const videoTimeStart = transcriptContract?.start || "";
  const videoTimeEnd = transcriptContract?.end || "";
  const originalBlockIds = transcriptContract?.blockIds || [];

  try {
    document.body.classList.add("is-busy");
    if (readerClipTranslateButton) {
      readerClipTranslateButton.disabled = true;
    }
    setStatus(tr("translating_selection"));

    const translationCreatedAt = new Date().toISOString();
    const translationModel = window.AISystem6Translation.currentTranslationModel();
    const translatedText = await translateTextWithLocalModel(text, targetLanguage, {
      preserveMarkdown: false,
      title,
    });

    const scrapBody = text;

    const scrap = createScrap(
      `Clip: ${text.slice(0, 20)}...`,
      scrapBody,
      {
      source: {
        type: "reader-clip",
        readerKind: currentReaderPage?.kind || "web",
          title,
          url,
          source: sourceRef,
          site,
          fileName: currentReaderPage?.fileName || "",
        author: currentReaderPage?.author || "",
        date: currentReaderPage?.date || "",
        capturedAt,
        sourceId: currentReaderPage?.videoTranscript?.id || "",
        sourceTitle: isVideoTranscriptClip ? videoSourceTitle : title,
        sourceKind: isVideoTranscriptClip ? "video_transcript" : "",
        timeStart: videoTimeStart,
        timeEnd: videoTimeEnd,
        timeRange: transcriptContract ? { start: videoTimeStart, end: videoTimeEnd } : null,
        originalBlockIds,
        originalSrtBlockIds: originalBlockIds,
        nearbyContext: context,
        textQuote: context.anchor || null,
      },
        selectedText: text,
        sourceId: currentReaderPage?.videoTranscript?.id || "",
        sourceTitle: isVideoTranscriptClip ? videoSourceTitle : title,
        sourceKind: isVideoTranscriptClip ? "video_transcript" : "",
        timeStart: videoTimeStart,
        timeEnd: videoTimeEnd,
        originalBlockIds,
        nearbyContext: context,
        capturedAt,
        translatedText,
        translationLanguage: targetLanguage,
        translationCreatedAt,
        translationSource: "Reader",
        translationModel,
        context,
      }
    );

    // [lane-honesty] Same clobbering bug as clipReaderSelection: the
    // "clipped" claim used to fire unconditionally and overwrite
    // createScrap's own "no project mounted" status on failure.
    if (scrap) {
      const sourceTags = isVideoTranscriptClip
        ? ["reader-clip", "file-disk", "video-transcript"]
        : currentReaderPage?.kind === "fileDisk" ? ["reader-clip", "file-disk"] : ["reader-clip", "web"];
      scrap.tags = [...new Set([...sourceTags, "translation", ...(scrap.tags || [])])];
      assignCurrentReaderClipCount(currentReaderClipCount + ( 1));
      window.AISystem6DeskState.saveDeskState();
      renderScraps();
      window.AISystem6WritingFlow?.updateFlowGuideChecklist?.({ render: false });
      setReaderStatusText(tr("reader_clips_count", currentReaderClipCount));
      readerSelectionReceipt = text;
      setStatus(tr("reader_bilingual_clipped"));
    }
  } catch (error) {
    setStatus(tr("translation_failed", friendlyErrorDetail(error)));
  } finally {
    document.body.classList.remove("is-busy");
    updateReaderTranslationClipButton();
  }
}

export async function askReaderQuestion(event?: Event | null): Promise<void> {
  event?.preventDefault();
  const question = (readerQuestionInput?.value || "").trim();
  if (!question) return;
  if (!currentReaderPage) {
    setStatus(tr("reader_no_page"));
    window.AISystem6WindowManager.openWindow("reader");
    return;
  }

  if (isReaderFullTranslationRequest(question)) {
    await translateCurrentReaderSourceFromQuestion(question);
    return;
  }

  const selection = window.getSelection()?.toString().trim();
  const subject = selection || currentReaderPage.text || "";
  const prompt = currentLanguage === "zh"
    ? [
        resolveWritingRoutePrompt("other-apps.reader-source-question", "zh"),
        typeof sideAskAnswerStyleInstruction === "function" ? sideAskAnswerStyleInstruction() : "回答要短、自然，不要写审稿报告。",
        typeof ragGroundingInstruction === "function" ? ragGroundingInstruction("Reader 来源") : "来源是主要依据，不是回答边界；请区分原文、推断和需要核对的部分。",
        "",
        `用户问题：\n${question}`,
        "",
        `Reader 来源：${currentReaderPage.title}`,
        readerDocumentSource(currentReaderPage),
        "",
        selection ? "当前选中段落：" : "整篇 Reader 来源（按预算裁剪）：",
        clipContextContent(subject, selection ? 6000 : 12000),
      ].join("\n")
    : [
        resolveWritingRoutePrompt("other-apps.reader-source-question", "en"),
        typeof sideAskAnswerStyleInstruction === "function" ? sideAskAnswerStyleInstruction() : "Be brief and natural; do not write a review report.",
        typeof ragGroundingInstruction === "function" ? ragGroundingInstruction("The Reader source") : "The source is primary grounding, not the answer boundary; distinguish source text, inference, and points to check.",
        "",
        `Question:\n${question}`,
        "",
        `Reader source: ${currentReaderPage.title}`,
        readerDocumentSource(currentReaderPage),
        "",
        selection ? "Selected passage:" : "Full Reader source (budget-clipped):",
        clipContextContent(subject, selection ? 6000 : 12000),
      ].join("\n");

  const paired = typeof arrangeReaderAssistantSplit === "function"
    ? await arrangeReaderAssistantSplit()
    : (await window.AISystem6WindowManager.openWindow("assistant"), true);
  if (!paired) return;
  if (readerQuestionInput) readerQuestionInput.value = "";
  markAskBarSent("reader");
  setStatus(tr("reader_question_sent"));
  await submitUserText(prompt, {
    displayText: `${tr("reader")}: ${question}`,
    skipContext: true,
    taskKind: "reader",
  });
}

function isReaderFullTranslationRequest(question: string): boolean {
  const value = String(question || "").trim().toLowerCase();
  return /^(reader[:：]\s*)?(翻译全文|全文翻译|全部翻译|整篇翻译|翻译整篇|完整翻译|翻译为英文|翻译成英文|翻译为英语|翻译成英语|翻译为繁中|翻译成繁中|翻译为繁体中文|翻译成繁体中文|翻译为繁體中文|翻译成繁體中文|翻译为台湾中文|翻译成台湾中文|翻译为台灣中文|翻译成台灣中文|translate\s+(the\s+)?(full|whole|entire)\s+(text|article|document|source)|translate\s+all|translate\s+to\s+(english|traditional\s+chinese|zh-tw|tw))$/i.test(value);
}

function readerTranslationTargetFromQuestion(question: string, sourceText: string): string {
  const value = String(question || "").toLowerCase();
  if (/繁中|繁体|繁體|台湾|台灣|traditional|zh-tw|\btw\b/.test(value)) return "tw";
  if (/英文|英语|英譯|英译|english|into\s+en|to\s+english/.test(value)) return "en";
  if (/中文|简中|簡中|汉语|漢語|chinese|into\s+zh|to\s+chinese/.test(value)) return "zh";
  const sourceLanguage = typeof window.AISystem6Translation?.detectTextLanguage === "function" ? window.AISystem6Translation.detectTextLanguage(sourceText) : "unknown";
  if (sourceLanguage === "zh") return "en";
  if (sourceLanguage === "en") return "zh";
  return currentLanguage === "zh" ? "en" : "zh";
}

function readerActiveVideoTranscript(): ReaderVideoTranscript | null {
  const direct = currentReaderPage?.videoTranscript;
  if (direct?.type === "video_transcript") return direct;
  if (currentReaderPage?.fileName) {
    const fromDisk = readerVideoTranscriptSource(currentReaderPage.fileName);
    if (fromDisk?.type === "video_transcript") {
      currentReaderPage.videoTranscript = fromDisk;
      return fromDisk;
    }
  }
  return null;
}

function readerSubtitleBlocksForTranslation(transcript: ReaderVideoTranscript | null = readerActiveVideoTranscript()): ReaderSubtitleBlock[] {
  if (!transcript || transcript.type !== "video_transcript") return [];
  const blocks: ReaderTranscriptBlock[] = Array.isArray(transcript.blocks) && transcript.blocks.length
    ? transcript.blocks
    : (Array.isArray(transcript.paragraphs) ? transcript.paragraphs.map((paragraph, index) => ({
      index: index + 1,
      start: paragraph.timeStart || paragraph.start || "",
      end: paragraph.timeEnd || paragraph.end || "",
      text: paragraph.text || "",
    })) : []);
  return blocks
    .map((block, index) => ({
      index: block.index || index + 1,
      start: block.start || block.timeStart || "",
      end: block.end || block.timeEnd || "",
      text: block.text || "",
    }))
    .filter((block) => block.start && block.end && String(block.text || "").trim());
}

function readerSubtitleTranslationModeFromQuestion(question: string): string {
  const value = String(question || "").toLowerCase();
  if (/繁中|繁体|繁體|台湾|台灣|traditional|zh-tw|\btw\b/.test(value)) return "tw";
  if (/英文|英语|英譯|英译|english|into\s+en|to\s+english|translate/.test(value)) return "en";
  return "";
}

function readerSubtitleTranslationName(title: string, mode: string): string {
  const base = readerTitleFromSource({ title, fileName: title }) || tr("reader");
  const suffix = mode === "tw" ? "台湾繁中字幕" : "English Subtitles";
  return `${base} - ${suffix}.srt.md`;
}

function createReaderTranslationTeachTextDocument(body: string, name: string) {
  const project = getActiveProject();
  if (!project) {
    setStatus(tr("no_project_mounted"));
    window.AISystem6WindowManager.openWindow("projects");
    return null;
  }
  const folder = ensureFolder(window.AISystem6ProjectDisk.preferredFolderName());
  const now = new Date().toISOString();
  const file = {
    id: crypto.randomUUID(),
    projectId: project.id,
    type: "text",
    name: nextAvailableProjectFileName(name, project.id),
    folderId: folder.id,
    body,
    source: "Reader",
    durable: true,
    label: "ai",
    createdAt: now,
    updatedAt: now,
  };
  chatFiles.unshift(file);
  assignSelectedChatFileId( file.id);
  renderDocuments();
  window.AISystem6DeskState.saveDeskState();
  openTextFile(file.id);
  return file;
}

function buildReaderTranslatedSrt(blocks: ReaderSubtitleBlock[], translations: string[]): string {
  return blocks.map((block, index) => [
    String(block.index || index + 1),
    `${block.start} --> ${block.end}`,
    String(translations[index] || block.text || "").trim(),
  ].join("\n")).join("\n\n");
}

async function translateReaderSubtitleLocally(blocks: ReaderSubtitleBlock[], mode: string, signal: AbortSignal | undefined): Promise<string> {
  const translations: string[] = [];
  const batchSize = 24;
  for (let start = 0; start < blocks.length; start += batchSize) {
    const batch = blocks.slice(start, start + batchSize);
    const result = await sendLocalModelTask({
      payload: {
        model: getLocalModelRequestName(),
        messages: window.AISystem6ModelTaskRuntime.buildSubtitleMessages(batch, mode, activeProjectId),
        temperature: 0.2,
        max_tokens: 2600,
        stream: false,
        ai_system6_task_kind: "subtitle-translation",
      },
      signal,
      taskKind: "subtitle-translation",
      streamPreference: "json",
    });
    const parsed = window.AISystem6ModelTaskRuntime.parseJsonText(result.text);
    const items = Array.isArray(parsed?.translations) ? parsed.translations : [];
    if (items.length !== batch.length) throw new Error("Subtitle model returned an incomplete translation batch.");
    translations.push(...items.map((item: unknown) => String(item || "").trim()));
  }
  return buildReaderTranslatedSrt(blocks, translations);
}

async function translateCurrentReaderSubtitleFromQuestion(question: string): Promise<boolean> {
  const blocks = readerSubtitleBlocksForTranslation();
  const mode = readerSubtitleTranslationModeFromQuestion(question);
  if (!blocks.length || !mode) return false;
  const title = currentReaderPage?.title || currentReaderPage?.fileName || tr("reader");
  if (readerQuestionInput) readerQuestionInput.value = "";
  if (!beginLongTask("reader-subtitle-translation", tr("translating_document"))) return true;
  try {
    let translatedSrt = "";
    if (typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady()) {
      const response = await window.AISystem6Capabilities.requestService("reader.subtitlesTranslate", {
        init: {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode,
            blocks,
            _cloud_active: true,
            ...cloudCredentialTransportFields(),
            _cloud_base_url: cloudConfig.baseUrl,
            _cloud_model: cloudConfig.model,
          }),
          signal: getLongTaskSignal(),
        },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || data.error || "Subtitle translation failed");
      translatedSrt = String(data.srt || "");
    } else {
      translatedSrt = await translateReaderSubtitleLocally(blocks, mode, getLongTaskSignal());
    }
    const documentBody = [
      `# ${mode === "tw" ? "台湾繁中字幕" : "English Subtitles"}: ${title}`,
      "",
      "```srt",
      translatedSrt.trim(),
      "```",
    ].join("\n");
    const file = createReaderTranslationTeachTextDocument(documentBody, readerSubtitleTranslationName(title, mode));
    if (file) setStatus(tr("subtitle_translation_document_created", file.name));
  } catch (error) {
    if (!isAbortError(error)) setStatus(tr("translation_failed", friendlyErrorDetail(error)));
  } finally {
    endLongTask("reader-subtitle-translation");
  }
  return true;
}

async function translateCurrentReaderSourceFromQuestion(question: string): Promise<void> {
  const source = window.getSelection()?.toString().trim() || currentReaderPage?.text || "";
  const title = currentReaderPage?.title || currentReaderPage?.fileName || tr("reader");
  let targetLanguage = readerTranslationTargetFromQuestion(question, source);

  if (await translateCurrentReaderSubtitleFromQuestion(question)) return;
  if (targetLanguage === "tw") targetLanguage = "zh";

  if (!source.trim()) {
    setStatus(tr("reader_no_page"));
    return;
  }

  if (readerQuestionInput) readerQuestionInput.value = "";
  window.AISystem6WindowManager.openWindow("assistant");
  addMessage("user", `${tr("reader")}: ${question}`);
  const pendingMessage = createPendingMessage();
  startWaitCycle(pendingMessage);
  updatePendingMessage(pendingMessage, 1, tr("translating_document"));

  if (!beginLongTask("reader-full-translation", tr("translating_document"))) {
    stopWaitCycle();
    pendingMessage.remove();
    return;
  }

  try {
    const translated = await translateTextWithLocalModel(source, targetLanguage, ({
      preserveMarkdown: true,
      title,
      chunk: true,
      // the translate-options object is pinned by the streaming-output contract
      onProgress: (partial: string) => updatePendingStreamContent(pendingMessage, partial),
    }));
    conversation.push({ role: "user", content: `${tr("reader")}: ${question}` });
    conversation.push({ role: "assistant", content: translated });
    resolvePendingMessage(pendingMessage, "assistant", translated);
    clearStatus();
  } catch (error) {
    if (!isAbortError(error)) {
      pendingMessage.remove();
      const failureMessage = tr("translation_failed", friendlyErrorDetail(error));
      setStatus(failureMessage);
      addMessage("assistant", failureMessage);
    }
  } finally {
    endLongTask("reader-full-translation");
  }
}

function readerTitleFromSource(page: ReaderPage | null = currentReaderPage): string {
  const raw = String(page?.fileName || page?.title || tr("reader") || "").trim();
  const withoutExtension = raw
    .replace(/\.(srt|vtt|ass|ssa|txt|md|markdown|html?)$/i, "")
    .replace(/\s+\d+$/u, "")
    .trim();
  const episodeSplit = withoutExtension.split(/\s+-\s+\d{1,4}\s+-\s+/u);
  return (episodeSplit[0] || withoutExtension || raw).trim();
}

function stripReaderManuscriptNoise(text: unknown): string {
  return String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/^\s*\d+\s*$/gm, "")
    .replace(/^\s*\d{2}:\d{2}:\d{2},\d{3}\s+-->\s+\d{2}:\d{2}:\d{2},\d{3}.*$/gm, "")
    .replace(/^\s*\[[0-9:,\s.-]+(?:-->|-)[0-9:,\s.-]+\]\s*/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function readerManuscriptText(selectionText: string = ""): string {
  const selection = stripReaderManuscriptNoise(selectionText);
  if (selection) return selection;
  const transcript = currentReaderPage?.videoTranscript;
  if (transcript?.type === "video_transcript" && Array.isArray(transcript.paragraphs) && transcript.paragraphs.length) {
    return transcript.paragraphs
      .map((paragraph: ReaderTranscriptParagraph) => stripReaderManuscriptNoise(paragraph.text))
      .filter(Boolean)
      .join("\n\n")
      .trim();
  }
  return stripReaderManuscriptNoise(currentReaderPage?.text || "");
}

function readerTextNeedsPunctuationPolish(text: unknown): boolean {
  const value = String(text || "").replace(/\s+/g, "");
  if (value.length < 80) return false;
  const punctuationCount = (value.match(/[。！？!?；;：:，,、…]/gu) || []).length;
  const cjkCount = (value.match(/[\u3400-\u9fff]/gu) || []).length;
  if (cjkCount >= value.length * 0.45) return punctuationCount < Math.max(2, Math.floor(cjkCount / 120));
  const westernSentenceMarks = (value.match(/[.!?]/g) || []).length;
  return westernSentenceMarks < Math.max(2, Math.floor(value.length / 180));
}

function cleanReaderManuscriptModelOutput(text: unknown): string {
  return String(text || "")
    .replace(/^```(?:markdown|md|text)?\s*/i, "")
    .replace(/```$/i, "")
    .trim();
}

async function polishReaderTranscriptForManuscript(text: string, title: string = ""): Promise<string> {
  if (!readerTextNeedsPunctuationPolish(text)) return text;
  if (!beginLongTask("reader-manuscript-polish", currentLanguage === "zh" ? "正在润色转写稿..." : "Polishing transcript...")) return text;
  let result = text;
  try {
    const prompt = `${resolveWritingRoutePrompt("source-apps.reader-transcript-polish", currentLanguage)}

${currentLanguage === "zh" ? `标题线索：${title || "无"}` : `Title hint: ${title || "None"}`}

${currentLanguage === "zh" ? "转写稿：" : "TRANSCRIPT:"}
${text}`;
    const response = await fetchModelPayload({
      model: getLocalModelRequestName(),
      messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
      temperature: 0.25,
    }, getLongTaskSignal());
    const data = await readChatJson(response);
    const cleaned = cleanReaderManuscriptModelOutput(data?.choices?.[0]?.message?.content || "");
    if (cleaned) result = cleaned;
  } catch (error) {
    if (!isAbortError(error)) {
      console.error("Reader transcript polish failed", error);
      setStatus(tr("reader_error", friendlyErrorDetail(error)));
    }
  } finally {
    endLongTask("reader-manuscript-polish");
  }
  return result;
}

export async function sendReaderCopyToManuscript() {
  if (!currentReaderPage?.text?.trim()) {
    setStatus(tr("reader_no_page"));
    return;
  }
  const selection = getReaderSelection().text;
  let text = readerManuscriptText(selection);
  const title = readerTitleFromSource(currentReaderPage);
  text = await polishReaderTranscriptForManuscript(text, title);
  insertIntoTeachText(text, {
    title,
    plain: true,
  });
  setStatus(tr(selection ? "reader_selection_sent_manuscript" : "reader_copy_sent_manuscript"));
}

// The Reader window's chrome, rail, split, drop zone, mount, application
// commands and screen-wake lifecycle moved whole into TypeScript
// (apps/desktop/app/windows/windows/reader/, stack plan P3) and are installed
// by app/windows/reader.js, which the boot bundle runs right after this
// file. What stays here is the reading pipeline and its model -- fetching,
// rendering, the page viewers, the figures and the video transcript -- plus the
// cross-application commands (clip, translate, ask, send, find sources) the
// window's registry calls.

// Reader's coordination surface (P4 pre-B/B6): the reading pipeline names the
// other modules call. The window itself is installed by the islands bundle.
window.AISystem6Reader = Object.freeze({
  readerBodyMarkdown,
  renderReaderDocumentView,
  revealReaderVideoTranscriptRange,
  clipReaderSelection,
  clipReaderFigureReading,
});
export function assignReaderSelectionReceipt(value: typeof readerSelectionReceipt) {
  readerSelectionReceipt = value;
  return value;
}

exposeDeskGlobals({
  readerHasMarpFrontmatter,
  describeReaderAskScope,
  openCurrentReaderInClioStage,
  readerVideoTranscriptSource,
  readerPdfSources,
  readerIworkSources,
  get readerPendingJump() { return readerPendingJump; },
  set readerPendingJump(value: typeof readerPendingJump) { readerPendingJump = value; },
  releaseReaderPages,
  syncReaderPagesView,
  fetchReaderPage,
  readerRenderedArticle,
  promptReaderFileImport,
  createReaderFileDocumentTab,
  openReaderFileDocumentTab,
  openReaderDocumentTab,
  closeReaderFileDocumentTabs,
  readerCanAcceptDrop,
  readerDropEffect,
  handleReaderDrop,
  get readerSelectionReceipt() { return readerSelectionReceipt; },
  set readerSelectionReceipt(value: typeof readerSelectionReceipt) { readerSelectionReceipt = value; },
  clipReaderSelectionWithTranslation,
  askReaderQuestion,
  sendReaderCopyToManuscript,
});
