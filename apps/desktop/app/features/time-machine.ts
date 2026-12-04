// @ts-check
// Feature module: Time Machine.
//
// A restricted browser that can keep navigating the live web or resolve each
// clicked URL near one historical date. Remote scripts never enter the desktop:
// the server sanitizes HTML and this client renders it in an opaque sandbox.

import { currentLanguage, docMapMinDocumentChars, docMapMinSelectionChars } from "../../app.ts";
import { markAskBarSent, refreshAskBar } from "../core/ask-bar.ts";
import { submitUserText } from "../core/chat-messages.ts";
import { translateTextWithLocalModel } from "./translation.ts";
import { clipContextContent } from "../core/context-retrieval.ts";
import { docMapSourceWithRange } from "../core/docmap-entry.ts";
import { chooseDocMapSourceCandidate } from "../core/docmap-source-policy.ts";
import { showSystemModal } from "../core/modal.ts";
import { serviceErrorDetail } from "../core/strings.ts";
import { arrangeWindowAssistantSplit } from "../core/window-manager.ts";
import { TimeMachineEngines } from "./time-machine-engine.ts";
import type { TimeMachineLiveSelection, TimeMachineLiveState, TimeMachineLoadFailure } from "./time-machine-engine.ts";
import { exposeDeskGlobals } from "../core/desk-globals.ts";
import { createScrap } from "./scrapbook.ts";
import { withDocMap, tr } from "../core/config.ts";
import { friendlyErrorDetail, insertIntoTeachText } from "../core/persistence-status.ts";
import { renderScraps } from "../windows/windows/scrapbook/window.ts";
import { openTimeMachineWindow } from "../windows/windows/time-machine/window.ts";

/** An archive capture: as /api/time-machine/captures answers it, or as a saved clip source names it. */
type TimeMachineCapture = {
  provider?: string;
  originalUrl?: string;
  snapshotUrl?: string;
  browseUrl?: string;
  capturedAt?: string;
  [field: string]: unknown;
};
/** The page's readable text: the server's reader, or the live page's extract. */
type TimeMachineReader = {
  title?: string;
  text?: string;
  author?: string;
  date?: string;
  completeness?: string;
  [field: string]: unknown;
};
/** The page the window shows: /api/time-machine/browse's answer, or a live engine's page. */
export type TimeMachinePage = {
  url?: string;
  title?: string;
  fetchedUrl?: string;
  retrievedAt?: string;
  reader?: TimeMachineReader | null;
  archive?: TimeMachineCapture | null;
  kind?: string;
  engine?: string;
  [field: string]: unknown;
};
/** One provider's line in /api/time-machine/captures. */
type TimeMachineProviderState = { status?: string; count?: number; detail?: string; [field: string]: unknown };
/** /api/time-machine/captures. */
type TimeMachineCaptureResult = {
  closest?: TimeMachineCapture | null;
  captures?: TimeMachineCapture[];
  providers?: Record<string, TimeMachineProviderState>;
  [field: string]: unknown;
};
/** A tab's saved state, as the window module keeps it on the document tab. */
type TimeMachineRestoreState = { page?: TimeMachinePage | null; [field: string]: unknown };
/**
 * A Time Machine document tab. The window module mints every tab with an id,
 * a webNavigation backing and a state (createTimeMachineTab in
 * apps/desktop/app/windows/windows/time-machine/window.ts); the shared
 * declarations of activeTimeMachineTab / getTimeMachineTabs /
 * createTimeMachineTab still say only DeskRecord.
 */
type TimeMachineTab = {
  id: string;
  title?: string;
  backing: { type?: string; id?: string; url?: string; [field: string]: unknown };
  state: { address?: string; viewMode?: string; page?: TimeMachinePage | null; [field: string]: unknown };
  [field: string]: unknown;
};
type TimeMachineNavigateOptions = {
  capture?: TimeMachineCapture | null;
  providerPreference?: string;
  fromHistory?: boolean;
  snapshotOnly?: boolean;
  restoreState?: TimeMachineRestoreState | null;
};
/** The words around a clipped selection. */
type TimeMachineClipContext = { before: string; selected: string; after: string; text: string };
/** What is selected: in the live page (with its own surroundings) or in Reading View. */
type TimeMachineSelection = { selection: Selection | null; text: string; live?: TimeMachineLiveSelection | null };
/** A clip source that points at an archive snapshot (timeMachineSourceContract's fields). */
type TimeMachineSnapshotSource = {
  snapshotTimestamp?: string;
  targetDate?: string;
  originalUrl?: string;
  url?: string;
  snapshotUrl?: string;
  archiveProvider?: string;
};
/** A message from the sandboxed snapshot frame (/api/time-machine/render's page script). */
type TimeMachineFrameMessage = { channel?: unknown; type?: unknown; url?: unknown; [field: string]: unknown };

export var currentTimeMachinePage: TimeMachinePage | null = null;
export var currentTimeMachineRequest: AbortController | null = null;
export var currentTimeMachineView = "web";
export var currentTimeMachineClipCount = 0;

export const timeMachineWindowEl = document.querySelector<HTMLElement>('[data-window="timeMachine"]');
export const timeMachineTitleEl = document.querySelector<HTMLHeadingElement>("#time-machine-title");
export const timeMachineBackButton = document.querySelector<HTMLButtonElement>("#time-machine-back");
export const timeMachineForwardButton = document.querySelector<HTMLButtonElement>("#time-machine-forward");
export const timeMachineStopButton = document.querySelector<HTMLButtonElement>("#time-machine-stop");
export const timeMachineSourceSwitchButton = document.querySelector<HTMLButtonElement>("#time-machine-source-switch");
export const timeMachineSourceLabelEl = document.querySelector<HTMLSpanElement>("#time-machine-source-label");
export const timeMachineWebViewButton = document.querySelector<HTMLButtonElement>("#time-machine-web-view");
export const timeMachineReaderViewButton = document.querySelector<HTMLButtonElement>("#time-machine-reader-view");
export const timeMachineEnabledInput = document.querySelector("#time-machine-enabled") as HTMLInputElement;
export const timeMachineDateInput = document.querySelector("#time-machine-date") as HTMLInputElement;
export const timeMachineDateRangeEl = document.querySelector<HTMLSpanElement>("#time-machine-date-range");
export const timeMachineDateCountEl = document.querySelector<HTMLSpanElement>("#time-machine-date-count");
export const timeMachineDateControlEl = document.querySelector<HTMLDivElement>(".time-machine-date-control");
export const timeMachineCalendarButton = document.querySelector<HTMLButtonElement>("#time-machine-calendar-button");
export const timeMachineDatePopover = document.querySelector("#time-machine-date-popover");
export const timeMachineCalendarStatusEl = document.querySelector<HTMLDivElement>("#time-machine-calendar-status");
export const timeMachineYearStripEl = document.querySelector<HTMLDivElement>("#time-machine-year-strip");
export const timeMachineCalendarPreviousButton = document.querySelector<HTMLButtonElement>("#time-machine-calendar-previous");
export const timeMachineCalendarNextButton = document.querySelector<HTMLButtonElement>("#time-machine-calendar-next");
export const timeMachineCalendarMonthEl = document.querySelector<HTMLElement>("#time-machine-calendar-month");
export const timeMachineCalendarWeekdaysEl = document.querySelector<HTMLDivElement>("#time-machine-calendar-weekdays");
export const timeMachineCalendarGridEl = document.querySelector<HTMLDivElement>("#time-machine-calendar-grid");
export const timeMachineProviderInput = document.querySelector<HTMLSelectElement>("#time-machine-provider");
export const timeMachineTimeBandEl = document.querySelector("#time-machine-address-form") as HTMLFormElement;
export const timeMachineAddressForm = document.querySelector("#time-machine-address-form");
export const timeMachineAddressInput = document.querySelector("#time-machine-address") as HTMLInputElement;
export const timeMachineTabsEl = document.querySelector<HTMLDivElement>("#time-machine-tabs");
export const timeMachineFrameEl = document.querySelector("#time-machine-frame") as HTMLIFrameElement;
// #time-machine-frame is sandboxed to an opaque origin, so the parent can't
// read its contentDocument to know when a navigation actually finished
// painting — /api/time-machine/render owns an independent document response
// (normally served from the server's short-lived /browse result cache).
// data-frame-ready is the only
// externally observable "is the page actually up yet" signal (used by the
// promo recording script).
timeMachineFrameEl?.addEventListener("load", () => {
  timeMachineFrameEl.dataset.frameReady = "true";
});
export const timeMachineReaderEl = document.querySelector("#time-machine-reader") as HTMLElement;
export const timeMachineHomeEl = document.querySelector("#time-machine-home") as HTMLDivElement;
export const timeMachineLoadingEl = document.querySelector<HTMLDivElement>("#time-machine-loading");
export const timeMachineDocMapButton = document.querySelector<HTMLButtonElement>("#time-machine-docmap");
export const timeMachineAskForm = document.querySelector("#time-machine-ask-form");
export const timeMachineQuestionInput = document.querySelector<HTMLInputElement>("#time-machine-question");
export const timeMachineProvenanceEl = document.querySelector<HTMLSpanElement>("#time-machine-provenance");
export const timeMachineSaveWaybackLink = document.querySelector<HTMLAnchorElement>("#time-machine-save-wayback");
export const timeMachineSaveArchiveIsLink = document.querySelector<HTMLAnchorElement>("#time-machine-save-archive-is");

// The window (chrome, calendar, tabs, history, views, status, commands and
// wiring) moved whole into TypeScript: apps/desktop/app/windows/windows/
// time-machine/, installed by app/windows/index.js when this lazy module
// loads. What stays here is the navigation pipeline below, the live-engine
// layer, the preservation links and the cross-application commands.

export async function timeMachineFetchJson(route: string, params: URLSearchParams, signal: AbortSignal): Promise<Record<string, unknown>> {
  const response = await window.AISystem6Capabilities.requestService("timeMachine.remote", {
    route,
    params,
    signal,
  });
  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = null;
  }
  if (!response.ok) throw new Error(serviceErrorDetail(response.status, text));
  // A 200 carrying something other than JSON is a gateway page standing in for
  // this app's API, not an answer from it.
  if (!payload || typeof payload !== "object") throw new Error(serviceErrorDetail(response.status, text));
  return payload as Record<string, unknown>;
}

export async function timeMachineNavigate(value: string, options: TimeMachineNavigateOptions = {}): Promise<boolean> {
  let originalUrl;
  try {
    originalUrl = timeMachineNormalizeAddress(timeMachineUnwrapArchiveUrl(value));
  } catch {
    timeMachineSetStatus(tr("time_machine_invalid_url"), { error: true });
    return false;
  }
  let tab = activeTimeMachineTab() as TimeMachineTab | null;
  if (!tab) tab = createTimeMachineTab({ url: originalUrl }) as TimeMachineTab | null;
  if (!tab) {
    timeMachineSetStatus(tr("no_project_mounted"), { error: true });
    return false;
  }

  const archiveEnabled = options.capture ? true : !!timeMachineEnabledInput.checked;
  const targetDate = options.capture?.capturedAt?.slice?.(0, 10) || timeMachineDateInput.value || "";
  const providerPreference = options.capture?.provider
    || options.providerPreference
    || timeMachineProviderInput?.value
    || "auto";
  if (archiveEnabled && !targetDate && !options.capture) {
    timeMachineDateInput.value = timeMachineToday();
  }
  tab.state.address = originalUrl;
  tab.state.archiveEnabled = archiveEnabled;
  tab.state.targetDate = timeMachineDateInput.value || targetDate;
  tab.state.providerPreference = providerPreference;
  timeMachineAddressInput.value = originalUrl;
  timeMachineTimeBandEl.classList.toggle("is-active", archiveEnabled);
  timeMachineUpdateDateRange();
  timeMachineUpdateSourceSwitch(providerPreference);
  timeMachineUpdateWindowTitle(null, null, archiveEnabled ? String(tab.state.targetDate || "") : "", !archiveEnabled);
  if (!options.fromHistory) {
    timeMachinePushHistory({
      url: originalUrl,
      archiveEnabled,
      targetDate: tab.state.targetDate,
      providerPreference,
      capture: options.capture || null,
    });
  }
  timeMachineUpdateNavigationButtons();

  currentTimeMachineRequest?.abort();
  const controller = new AbortController();
  currentTimeMachineRequest = controller;
  timeMachineSetLoading(true, archiveEnabled ? tr("time_machine_finding_capture") : tr("time_machine_loading_live"));
  timeMachineSetStatus(archiveEnabled ? tr("time_machine_finding_capture") : tr("time_machine_loading_live"));
  try {
    let capture: TimeMachineCapture | null = options.capture || null;
    let captureCandidates: (TimeMachineCapture | null)[] = capture ? [capture] : [];
    let providerStatus = "";
    if (archiveEnabled && !capture) {
      const params = new URLSearchParams({
        url: originalUrl,
        date: String(tab.state.targetDate || ""),
        provider: providerPreference,
      });
      const captureResult = (await timeMachineFetchJson("captures", params, controller.signal)) as TimeMachineCaptureResult;
      timeMachineUpdateDateRange();
      capture = captureResult.closest || null;
      const seenProviders = new Set<string>();
      captureCandidates = [capture, ...(captureResult.captures || [])].filter((candidate: TimeMachineCapture | null) => {
        const provider = timeMachineCanonicalProvider(candidate?.provider);
        if (!candidate?.snapshotUrl || !provider || seenProviders.has(provider)) return false;
        seenProviders.add(provider);
        return true;
      });
      providerStatus = Object.entries(captureResult.providers || {})
        .map(([provider, state]) => `${timeMachineProviderLabel(provider)}: ${state.status === "ready" ? state.count : tr(`time_machine_provider_${state.status}`)}`)
        .join(" · ");
      if (!capture) {
        const details = Object.values(captureResult.providers || {}).map((state: TimeMachineProviderState) => state.detail).filter(Boolean);
        throw new Error(details[0] || tr("time_machine_no_capture"));
      }
    }
    // A live engine draws the page itself, scripts and all. The snapshot below
    // is what every deployment without one (and any page an engine refuses)
    // still gets.
    const liveTarget = archiveEnabled ? (capture?.browseUrl || capture?.snapshotUrl || "") : originalUrl;
    if (liveTarget && !options.snapshotOnly) {
      try {
        if (await timeMachineOpenLive(tab, { url: originalUrl, fetchedUrl: liveTarget }, archiveEnabled ? capture : null, options.restoreState || null)) {
          if (controller.signal.aborted) return false;
          timeMachineSetStatus(
            archiveEnabled ? tr("time_machine_browsing_past") : tr("time_machine_browsing_live"),
            providerStatus || (capture ? timeMachineProviderLabel(capture.provider) : "")
          );
          return true;
        }
      } catch (error) {
        if ((error as Error | null)?.name === "AbortError") throw error;
        TimeMachineEngines.demote("open-failed");
      }
    }
    let page: TimeMachinePage | null = null;
    let browseError: unknown = null;
    let partialFallback: { page: TimeMachinePage; capture: TimeMachineCapture | null } | null = null;
    let pageFallback: { page: TimeMachinePage; capture: TimeMachineCapture | null } | null = null;
    const browseCandidates = archiveEnabled ? captureCandidates : [null];
    for (const candidate of browseCandidates) {
      try {
        const browseTarget = candidate?.browseUrl || candidate?.snapshotUrl || originalUrl;
        const browseParams = new URLSearchParams({ url: browseTarget, original: originalUrl });
        page = (await timeMachineFetchJson("browse", browseParams, controller.signal)) as TimeMachinePage;
        let resolvedCapture = candidate;
        const replayCapturedAt = timeMachineCanonicalProvider(candidate?.provider) === "wayback"
          ? timeMachineWaybackCapturedAt(page?.fetchedUrl || "")
          : "";
        if (replayCapturedAt) resolvedCapture = { ...candidate, capturedAt: replayCapturedAt };
        if (archiveEnabled && page?.reader?.completeness !== "complete") {
          const fallback = { page, capture: resolvedCapture };
          if (page?.reader?.completeness === "partial") partialFallback ||= fallback;
          else pageFallback ||= fallback;
          page = null;
          continue;
        }
        capture = resolvedCapture;
        break;
      } catch (error) {
        if ((error as Error | null)?.name === "AbortError") throw error;
        browseError = error;
      }
    }
    const fallback = partialFallback || pageFallback;
    if (!page && fallback) {
      page = fallback.page;
      capture = fallback.capture;
    }
    if (!page) throw browseError || new Error(tr("time_machine_no_capture"));
    if (controller.signal.aborted) return false;
    await timeMachineApplyPage(page, capture, options.restoreState || null);
    timeMachineSetStatus(
      page.reader?.completeness === "partial"
        ? tr("time_machine_reader_partial_status")
        : archiveEnabled ? tr("time_machine_browsing_past") : tr("time_machine_browsing_live"),
      providerStatus || (capture ? timeMachineProviderLabel(capture.provider) : "")
    );
    return true;
  } catch (error) {
    if ((error as Error | null)?.name === "AbortError") return false;
    currentTimeMachinePage = null;
    TimeMachineEngines.hide();
    timeMachineFrameEl.removeAttribute("src");
    timeMachineFrameEl.srcdoc = "";
    delete timeMachineFrameEl.dataset.frameReady;
    timeMachineReaderEl.replaceChildren();
    timeMachineReaderEl.classList.add("is-hidden");
    timeMachineFrameEl.classList.remove("is-hidden");
    timeMachineSetReaderActions(false);
    timeMachineHomeEl.hidden = false;
    const copy = timeMachineHomeEl.querySelector(".time-machine-home-copy");
    if (copy) {
      const heading = copy.querySelector("h3");
      if (heading) heading.textContent = tr("time_machine_could_not_open");
      const body = copy.querySelector("p");
      if (body) body.textContent = friendlyErrorDetail(error);
    }
    timeMachineSetStatus(tr("time_machine_could_not_open"));
    timeMachineSetStatus(tr("time_machine_error", friendlyErrorDetail(error)), { error: true });
    return false;
  } finally {
    // A superseded request (address/date/checkbox changes each fire their
    // own navigate) must not clear the loading flag for the request that
    // replaced it — otherwise the UI reports "done loading" while the real,
    // still-in-flight navigation is the one actually filling the frame.
    if (currentTimeMachineRequest === controller) {
      currentTimeMachineRequest = null;
      timeMachineSetLoading(false);
    }
    timeMachineUpdateNavigationButtons();
  }
}

// The window's commands (open / new tab / stop / refresh / back / forward /
// source switch / archive mode / date change / ask scope) live in the window
// module. timeMachineReaderSelection below is the shared selection helper.

export function timeMachineReaderSelection(): TimeMachineSelection {
  if (timeMachineEngineActive() && currentTimeMachineView === "web") {
    const live = TimeMachineEngines.selection(activeTimeMachineTab()?.id || "");
    const text = String(live?.text || "").trim();
    return { selection: null, text, live: text ? live : null };
  }
  const selection = window.getSelection();
  if (!selection?.rangeCount || currentTimeMachineView !== "reader") return { selection: null, text: "" };
  const anchor = selection.anchorNode?.nodeType === Node.ELEMENT_NODE ? selection.anchorNode : selection.anchorNode?.parentElement;
  const focus = selection.focusNode?.nodeType === Node.ELEMENT_NODE ? selection.focusNode : selection.focusNode?.parentElement;
  if (!anchor || !focus || !timeMachineReaderEl.contains(anchor) || !timeMachineReaderEl.contains(focus)) {
    return { selection: null, text: "" };
  }
  return { selection, text: selection.toString().trim() };
}

export function timeMachineSelectionContext(selection: Selection | null, text: string, radius = 220): TimeMachineClipContext {
  const fullText = (timeMachineReaderEl.querySelector<HTMLElement>(".reader-body-content")?.innerText || currentTimeMachinePage?.reader?.text || "")
    .replace(/\s+/g, " ").trim();
  const normalized = String(text || "").replace(/\s+/g, " ").trim();
  const index = fullText.indexOf(normalized);
  if (!selection || index < 0) return { before: "", selected: text, after: "", text };
  const before = fullText.slice(Math.max(0, index - radius), index).trim();
  const after = fullText.slice(index + normalized.length, index + normalized.length + radius).trim();
  return { before, selected: text, after, text: [before, text, after].filter(Boolean).join(" ") };
}

export function timeMachineSourceContract(context: TimeMachineClipContext, selectedText: string, capturedAt: string) {
  const page = currentTimeMachinePage;
  const archive = page?.archive;
  return {
    type: "reader-clip",
    readerKind: archive ? "archiveSnapshot" : "web",
    sourceKind: archive ? "archive_snapshot" : "web",
    title: page?.reader?.title || page?.title || tr("time_machine"),
    sourceTitle: page?.reader?.title || page?.title || tr("time_machine"),
    url: archive?.snapshotUrl || page?.url || "",
    originalUrl: page?.url || "",
    snapshotUrl: archive?.snapshotUrl || "",
    archiveProvider: archive?.provider || "",
    readerCompleteness: page?.reader?.completeness || "unavailable",
    targetDate: timeMachineDateInput.value || "",
    snapshotTimestamp: archive?.capturedAt || "",
    site: (() => {
      try {
        return new URL(page?.url || "").hostname.replace(/^www\./, "");
      } catch {
        return "";
      }
    })(),
    author: page?.reader?.author || "",
    date: page?.reader?.date || "",
    capturedAt,
    retrievedAt: page?.retrievedAt || capturedAt,
    nearbyContext: context,
    selectedText,
  };
}

export function timeMachinePreservationDestination(provider: string, url: string): string {
  if (provider === "wayback") return `https://web.archive.org/save/${url}`;
  if (provider === "archive-is") return `https://archive.is/?run=1&url=${encodeURIComponent(url)}`;
  return "";
}

export function preserveCurrentTimeMachinePage(provider: string): boolean {
  const page = currentTimeMachinePage;
  if (!page?.url) {
    timeMachineSetStatus(tr("time_machine_preserve_no_page"), { error: true });
    return false;
  }
  if (page.archive || timeMachineEnabledInput?.checked) {
    timeMachineSetStatus(tr("time_machine_preserve_live_only"), { error: true });
    return false;
  }
  const destination = timeMachinePreservationDestination(provider, page.url);
  const link = (provider === "wayback" ? timeMachineSaveWaybackLink : timeMachineSaveArchiveIsLink);
  if (!destination || !link) return false;

  const requestedAt = new Date().toISOString();
  const providerLabel = timeMachineProviderLabel(provider);
  const title = page.reader?.title || page.title || page.url;
  let site = "";
  try {
    site = new URL(page.url).hostname.replace(/^www\./, "");
  } catch {
    site = "";
  }
  const scrap = createScrap(
    tr("time_machine_preservation_record_title", title),
    [
      tr("time_machine_preservation_record_body"),
      "",
      `Source: ${title}`,
      site ? `Site: ${site}` : "",
      `URL: ${page.url}`,
      `Archive provider: ${providerLabel}`,
      `Requested at: ${requestedAt}`,
      `Save page: ${destination}`,
    ].filter(Boolean).join("\n"),
    {
      source: {
        type: "time-machine-preservation",
        readerKind: "web",
        sourceKind: "web_archive_request",
        title,
        sourceTitle: title,
        url: page.url,
        site,
        archiveProvider: provider,
        preservationUrl: destination,
        requestedAt,
      },
      sourceTitle: title,
      sourceKind: "web_archive_request",
      capturedAt: requestedAt,
      reveal: false,
    }
  );
  if (scrap) {
    scrap.tags = [...new Set(["time-machine", "preservation-request", provider, ...(scrap.tags || [])])];
    window.AISystem6DeskState.saveDeskState();
    renderScraps();
  }

  link.href = destination;
  link.click();
  timeMachineSetStatus(tr("time_machine_preserve_opened", providerLabel));
  return true;
}

export function createTimeMachineClip(text: string, translatedText = "", translationMeta: { language?: string; createdAt?: string; model?: string } = {}) {
  const { selection, live } = timeMachineReaderSelection();
  // A selection in the live page arrives with the words around it, read by
  // the page itself; Reading View works them out from its own text.
  const context: TimeMachineClipContext = live
    ? {
      before: String(live.before || "").replace(/\s+/g, " ").trim(),
      selected: text,
      after: String(live.after || "").replace(/\s+/g, " ").trim(),
      text: [live.before, text, live.after].map((part: string) => String(part || "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" "),
    }
    : timeMachineSelectionContext(selection, text);
  const capturedAt = new Date().toISOString();
  const source = timeMachineSourceContract(context, text, capturedAt);
  const archiveRows = source.archiveProvider ? [
    `Archive provider: ${source.archiveProvider}`,
    `Snapshot: ${source.snapshotUrl}`,
    `Snapshot time: ${source.snapshotTimestamp || "unknown"}`,
    `Target date: ${source.targetDate || "unknown"}`,
    source.readerCompleteness === "partial" ? "Readable text: preview only" : "",
  ] : [];
  const body = text;
  const scrap = createScrap(`Clip: ${text.slice(0, 20)}...`, body, {
    source,
    selectedText: text,
    sourceTitle: source.title,
    sourceKind: source.sourceKind,
    nearbyContext: context,
    capturedAt,
    translatedText,
    translationLanguage: translationMeta.language || "",
    translationCreatedAt: translationMeta.createdAt || "",
    translationSource: translatedText ? "Time Machine" : "",
    translationModel: translationMeta.model || "",
    context,
  });
  if (!scrap) return null;
  scrap.tags = [...new Set([
    "reader-clip",
    source.archiveProvider ? "archive-snapshot" : "web",
    source.archiveProvider || "",
    translatedText ? "translation" : "",
    ...(scrap.tags || []),
  ].filter(Boolean))];
  currentTimeMachineClipCount += 1;
  window.AISystem6DeskState.saveDeskState();
  renderScraps();
  window.AISystem6WritingFlow?.updateFlowGuideChecklist?.({ render: false });
  timeMachineSetStatus(tr("time_machine_clips_count", currentTimeMachineClipCount));
  return scrap;
}

export function clipTimeMachineSelection() {
  const { text } = timeMachineReaderSelection();
  if (!text) {
    timeMachineSetStatus(tr("select_text_first"));
    return;
  }
  // [lane-honesty] createTimeMachineClip's only failure mode is "no project
  // mounted" (via createScrap), which already shows that status and returns
  // null. Don't clobber it with a false "clipped" claim.
  if (createTimeMachineClip(text)) timeMachineSetStatus(tr("reader_clipped"));
}

export async function clipTimeMachineSelectionWithTranslation() {
  const { text } = timeMachineReaderSelection();
  if (!text) {
    timeMachineSetStatus(tr("select_text_first"));
    return;
  }
  const language = window.AISystem6Translation.getTranslationTargetForUi(text);
  if (!language) {
    timeMachineSetStatus(tr("reader_clip_no_translation_needed"));
    return;
  }
  try {
    document.body.classList.add("is-busy");
    const createdAt = new Date().toISOString();
    const model = window.AISystem6Translation.currentTranslationModel();
    const translatedText = await translateTextWithLocalModel(text, language, {
      preserveMarkdown: false,
      title: currentTimeMachinePage?.title || tr("time_machine"),
    });
    // [lane-honesty] Same guard as clipTimeMachineSelection above.
    if (createTimeMachineClip(text, translatedText, { language, createdAt, model })) {
      timeMachineSetStatus(tr("reader_bilingual_clipped"));
    }
  } catch (error) {
    timeMachineSetStatus(tr("translation_failed", (error as Error).message), { error: true });
  } finally {
    document.body.classList.remove("is-busy");
  }
}

// The loaded page as a DocMap source. DocMap's own entry points (the desktop
// icon, the Special menu, a keyboard shortcut) reach for this too, because by
// the time they run the Time Machine window is no longer the active one.
export function timeMachineDocMapCandidates() {
  const selection = timeMachineReaderSelection().text;
  const pageText = currentTimeMachinePage?.reader?.text || "";
  const base = {
    label: currentTimeMachinePage?.reader?.title || currentTimeMachinePage?.title || tr("time_machine"),
    scope: "timeMachine",
    meta: {
      url: currentTimeMachinePage?.url || "",
      snapshotUrl: currentTimeMachinePage?.archive?.snapshotUrl || "",
      archiveProvider: currentTimeMachinePage?.archive?.provider || "",
      readerCompleteness: currentTimeMachinePage?.reader?.completeness || "unavailable",
    },
  };
  const selectionSource = selection ? docMapSourceWithRange({
    ...base,
    text: selection,
    threshold: docMapMinSelectionChars,
  }, "selection", { sourceChars: pageText.trim().length || selection.length }) : null;
  const wholeSource = pageText.trim() ? docMapSourceWithRange({
    ...base,
    text: pageText,
    threshold: docMapMinDocumentChars,
  }) : null;
  return { selectionSource, wholeSource };
}

export function timeMachineDocMapReadiness(rangeMode = "auto") {
  const { selectionSource, wholeSource } = timeMachineDocMapCandidates();
  return chooseDocMapSourceCandidate(selectionSource, wholeSource, rangeMode);
}

export function timeMachineDocMapSource(rangeMode = "auto") {
  return timeMachineDocMapReadiness(rangeMode).source;
}

export function makeTimeMachineDocMap(rangeMode = "auto") {
  const readiness = timeMachineDocMapReadiness(rangeMode);
  const source = readiness.source || { text: "", scope: "timeMachine" };
  return withDocMap(() => window.makeDocMapFromCurrentSource(source, { rangeMode, readiness }));
}

export async function askTimeMachineSource() {
  const page = currentTimeMachinePage;
  if (!page?.reader?.text) return;
  const question = timeMachineQuestionInput?.value?.trim() || "";
  if (!question) {
    timeMachineQuestionInput?.focus();
    return;
  }
  const selection = timeMachineReaderSelection().text;
  const source = selection || page.reader.text;
  const archiveLine = page.archive
    ? `${timeMachineProviderLabel(page.archive.provider)} · ${timeMachineCapturedLabel(page.archive.capturedAt)} · ${page.archive.snapshotUrl}`
    : tr("time_machine_live");
  const completenessLine = page.reader.completeness === "partial"
    ? tr("time_machine_reader_partial_source")
    : "";
  const prompt = currentLanguage === "zh"
    ? [
      "你正在回答时光机中的网页来源。请区分网页原文、你的推断、以及仍需核对的事实。",
      `问题：${question.trim()}`,
      `网页：${page.reader.title || page.title}`,
      `来源：${archiveLine}`,
      ...(completenessLine ? [completenessLine] : []),
      "",
      clipContextContent(source, selection ? 6000 : 12000),
    ].join("\n")
    : [
      "Answer about the Time Machine web source. Separate source text, inference, and facts that still need checking.",
      `Question: ${question.trim()}`,
      `Page: ${page.reader.title || page.title}`,
      `Source: ${archiveLine}`,
      ...(completenessLine ? [completenessLine] : []),
      "",
      clipContextContent(source, selection ? 6000 : 12000),
    ].join("\n");
  // Pair the page with ClioTalk the way Reader, Scrapbook, DocMap, and
  // ClioStage do, so the answer arrives in a SideAsk session beside its source.
  const paired = typeof arrangeWindowAssistantSplit === "function"
    ? await arrangeWindowAssistantSplit("timeMachine")
    : (await window.AISystem6WindowManager.openWindow("assistant"), true);
  if (!paired) return;
  if (timeMachineQuestionInput) timeMachineQuestionInput.value = "";
  markAskBarSent("timeMachine");
  timeMachineSetStatus(tr("time_machine_question_sent"));
  await submitUserText(prompt, {
    displayText: `${tr("time_machine")}: ${question.trim()}`,
    skipContext: true,
    taskKind: "reader",
  });
}

export function sendTimeMachineCopyToManuscript() {
  const selection = timeMachineReaderSelection().text;
  const text = selection || currentTimeMachinePage?.reader?.text || "";
  if (!text.trim()) return;
  insertIntoTeachText(text, {
    title: currentTimeMachinePage?.reader?.title || currentTimeMachinePage?.title || tr("time_machine"),
    plain: true,
  });
  timeMachineSetStatus(tr(selection ? "reader_selection_sent_manuscript" : "reader_copy_sent_manuscript"));
}

export function openTimeMachineSnapshotSource(source: TimeMachineSnapshotSource = {}): Promise<boolean> {
  openTimeMachineWindow();
  timeMachineEnabledInput.checked = true;
  timeMachineTimeBandEl.classList.add("is-active");
  timeMachineDateInput.value = String(source.snapshotTimestamp || source.targetDate || "").slice(0, 10) || timeMachineToday();
  return timeMachineNavigate(source.originalUrl || source.url || "", {
    capture: source.snapshotUrl ? {
      provider: source.archiveProvider || "wayback",
      originalUrl: source.originalUrl || "",
      snapshotUrl: source.snapshotUrl,
      browseUrl: source.snapshotUrl,
      capturedAt: source.snapshotTimestamp || "",
    } : null,
  });
}

export function timeMachineHandleFrameMessage(event: MessageEvent): void {
  if (!timeMachineFrameEl || event.source !== timeMachineFrameEl.contentWindow) return;
  const message: TimeMachineFrameMessage | null | undefined = event.data;
  if (!message || message.channel !== "ai-system-6-time-machine") return;
  if (message.type === "navigate" && message.url) {
    timeMachineNavigate(String(message.url));
    return;
  }
  if (message.type === "blocked") {
    timeMachineSetStatus(tr("time_machine_blocked_form"), { error: true });
  }
}

// The window's own listeners are installed by wireTimeMachineWindow() when the
// islands bundle loads this window. The frame's message listener stays below:
// the live-engine layer owns what an engine reports.

window.addEventListener("message", timeMachineHandleFrameMessage);

// --- Live engines --------------------------------------------------------
//
// time-machine-engine.js draws a page with its scripts running (the Mac's
// WebKit or the browse origin). The functions here are what the window does
// with what an engine reports; nothing an engine reports is treated as more
// than the page's own data.

export function timeMachineEngineActive() {
  return !!currentTimeMachinePage?.engine && TimeMachineEngines.kind() !== "snapshot";
}

export function timeMachineDisplayAddress(url: string): string {
  try {
    return timeMachineUnwrapArchiveUrl(url);
  } catch {
    return url;
  }
}

export async function timeMachineOpenLive(tab: TimeMachineTab, page: { url: string; fetchedUrl: string }, archive: TimeMachineCapture | null = null, restoreState: TimeMachineRestoreState | null = null): Promise<boolean> {
  const engine = await TimeMachineEngines.detect();
  if (engine.kind === "snapshot") return false;
  currentTimeMachinePage = {
    url: page.url,
    title: restoreState?.page?.title || "",
    fetchedUrl: page.fetchedUrl || page.url,
    retrievedAt: new Date().toISOString(),
    reader: null,
    archive,
    kind: archive ? "archiveSnapshot" : "web",
    engine: engine.kind,
  };
  currentTimeMachineClipCount = 0;
  timeMachineHomeEl.hidden = true;
  timeMachineFrameEl.removeAttribute("srcdoc");
  timeMachineFrameEl.removeAttribute("src");
  delete timeMachineFrameEl.dataset.frameReady;
  timeMachineReaderEl.replaceChildren();
  currentTimeMachineView = "web";
  await TimeMachineEngines.open(tab.id, page.fetchedUrl || page.url);
  timeMachineSyncViewButtons();
  timeMachineSetReaderActions(false);
  timeMachineUpdateSourceSwitch(archive?.provider || "");
  timeMachineUpdateWindowTitle(currentTimeMachinePage, archive);
  tab.title = currentTimeMachinePage.title || page.url || tr("time_machine_new_tab");
  tab.backing.url = page.url || "";
  renderTimeMachineTabs();
  captureActiveTimeMachineTabState();
  window.AISystem6DeskState.saveDeskState();
  return true;
}

export function timeMachineRestoreLive(tab: { state: { page: TimeMachinePage; viewMode?: string; address?: string; [field: string]: unknown } }): void {
  const saved = tab.state.page;
  currentTimeMachinePage = { ...saved, engine: TimeMachineEngines.kind() };
  currentTimeMachineView = tab.state.viewMode === "reader" && saved.reader?.text ? "reader" : "web";
  timeMachineHomeEl.hidden = true;
  timeMachineAddressInput.value = saved.url || tab.state.address || "";
  timeMachineRenderReader();
  timeMachineSyncViewButtons();
  timeMachineSetReaderActions(!!saved.reader?.text);
  timeMachineUpdateWindowTitle(currentTimeMachinePage, saved.archive || null);
  timeMachineUpdateNavigationButtons();
  renderTimeMachineProvenance();
}

export let timeMachineLiveReaderTimer = 0;
export function scheduleTimeMachineLiveReader(tabId: string): void {
  window.clearTimeout(timeMachineLiveReaderTimer);
  timeMachineLiveReaderTimer = window.setTimeout(() => timeMachineExtractLiveReader(tabId), 700);
}

// The readable text of the page as it is on screen, scripts run. Reading
// View, DocMap, Ask and Send to Manuscript all read this.
export async function timeMachineExtractLiveReader(tabId: string): Promise<boolean> {
  if (!tabId || activeTimeMachineTab()?.id !== tabId || !timeMachineEngineActive() || !currentTimeMachinePage) return false;
  const page = currentTimeMachinePage;
  try {
    const dom = await TimeMachineEngines.readDocument(tabId);
    if (!dom?.html || currentTimeMachinePage !== page) return false;
    const response = await window.AISystem6Capabilities.requestService("reader.extract", {
      url: timeMachineDisplayAddress(String(dom.url || page.url)),
      html: String(dom.html),
    });
    const payload: { text?: unknown; title?: unknown; author?: unknown; date?: unknown; completeness?: unknown } | null = await response.json().catch(() => null);
    if (currentTimeMachinePage !== page) return false;
    if (!response.ok || !payload?.text) {
      page.reader = null;
      timeMachineSetReaderActions(false);
      return false;
    }
    page.reader = {
      title: String(payload.title || page.title || ""),
      text: String(payload.text || ""),
      author: String(payload.author || ""),
      date: String(payload.date || ""),
      completeness: page.archive ? "complete" : String(payload.completeness || "complete"),
    };
    timeMachineSetReaderActions(true);
    if (currentTimeMachineView === "reader") timeMachineRenderReader();
    captureActiveTimeMachineTabState();
    return true;
  } catch {
    return false;
  }
}

TimeMachineEngines.hooks.onState = (tabId: string, state: TimeMachineLiveState) => {
  const tabs = getTimeMachineTabs() as TimeMachineTab[];
  const owner = tabs.find((candidate: TimeMachineTab) => candidate.id === tabId);
  if (!owner) return;
  const address = timeMachineDisplayAddress(state.url || owner.state?.address || "");
  const active = activeTimeMachineTab()?.id === tabId;
  const changed = (owner.state?.address || "") !== address;
  owner.title = state.title || owner.title;
  owner.backing = { ...(owner.backing || {}), type: "webNavigation", url: address };
  owner.state = { ...(owner.state || {}), address };
  if (active && timeMachineEngineActive() && currentTimeMachinePage) {
    const page = currentTimeMachinePage;
    if (page.url !== address) {
      page.reader = null;
      timeMachineSetReaderActions(false);
    }
    page.url = address;
    page.fetchedUrl = state.url || page.fetchedUrl;
    page.title = state.title || page.title;
    if (page.archive) {
      const capturedAt = timeMachineWaybackCapturedAt(state.url);
      if (capturedAt) page.archive = { ...page.archive, capturedAt, snapshotUrl: state.url };
    }
    if (document.activeElement !== timeMachineAddressInput) timeMachineAddressInput.value = address;
    timeMachineUpdateWindowTitle(page, page.archive || null);
    timeMachineUpdateNavigationButtons();
    if (!state.loading && !page.reader) scheduleTimeMachineLiveReader(tabId);
  }
  renderTimeMachineTabs();
  if (changed && !state.loading) {
    if (active) captureActiveTimeMachineTabState();
    window.AISystem6DeskState.saveDeskState();
  }
};

TimeMachineEngines.hooks.onSelection = () => {
  refreshAskBar("timeMachine");
};

TimeMachineEngines.hooks.onLoadFailed = (tabId: string, detail: TimeMachineLoadFailure) => {
  if (activeTimeMachineTab()?.id !== tabId) return;
  timeMachineSetStatus(tr("time_machine_error", detail.message || tr("time_machine_could_not_open")), { error: true });
};

TimeMachineEngines.hooks.onOpen = (url: string) => {
  captureActiveTimeMachineTabState();
  const tab = createTimeMachineTab({ url });
  if (tab) openTimeMachineTab(tab.id);
};

TimeMachineEngines.hooks.onKey = (key: string, shift: boolean) => {
  if (key === "l") {
    timeMachineAddressInput?.focus();
    timeMachineAddressInput?.select();
  } else if (key === "t") newTimeMachineTab();
  else if (key === "w") runTimeMachineMenuCommand("close-tab");
  else if (key === "[") goBackTimeMachine();
  else if (key === "]") goForwardTimeMachine();
  else if (key === "r" && !shift) refreshTimeMachinePage();
};

TimeMachineEngines.hooks.onFocus = () => {
  if (timeMachineWindowEl && !timeMachineWindowEl.classList.contains("is-active") && typeof window.AISystem6WindowManager?.focusWindow === "function") {
    window.AISystem6WindowManager.focusWindow(timeMachineWindowEl);
  }
};

TimeMachineEngines.hooks.onUnavailable = (tabId: string) => {
  // The engine could not start (no service worker here); the same address
  // opens as a snapshot, and stays a snapshot for the rest of this visit.
  if (activeTimeMachineTab()?.id !== tabId) return;
  const address = timeMachineAddressInput?.value || "";
  currentTimeMachinePage = null;
  if (address) timeMachineNavigate(address, { fromHistory: true });
};

export function openTimeMachinePageInBrowser() {
  const page = currentTimeMachinePage;
  const url = page?.archive?.snapshotUrl || page?.url || "";
  if (!/^https?:\/\//i.test(url)) return false;
  // Only this command leaves Time Machine, and only because the writer chose
  // it from the menu: a link the page itself follows stays in the window.
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.click();
  return true;
}

export async function clearTimeMachineBrowsingData() {
  const answer = await showSystemModal(tr("time_machine_clear_confirm"), "confirm", {
    confirmKey: "time_machine_clear_browsing_data_button",
    defaultAction: "cancel",
    danger: true,
  });
  if (answer !== "yes") return false;
  const ok = await TimeMachineEngines.clearData().catch(() => false);
  timeMachineSetStatus(ok ? tr("time_machine_cleared") : tr("time_machine_clear_failed"), { error: !ok });
  const address = timeMachineAddressInput?.value || "";
  if (ok && address && timeMachineEngineActive()) timeMachineNavigate(address, { fromHistory: true });
  return ok;
}

export function setTimeMachineAdBlocking(enabled: boolean): boolean {
  TimeMachineEngines.setAdblock(enabled);
  timeMachineSetStatus(tr(enabled ? "time_machine_ads_blocked" : "time_machine_ads_allowed"));
  if (timeMachineEngineActive()) refreshTimeMachinePage();
  return true;
}



// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get askTimeMachineSource() { return askTimeMachineSource; },
  get clearTimeMachineBrowsingData() { return clearTimeMachineBrowsingData; },
  get clipTimeMachineSelection() { return clipTimeMachineSelection; },
  get clipTimeMachineSelectionWithTranslation() { return clipTimeMachineSelectionWithTranslation; },
  get currentTimeMachineClipCount() { return currentTimeMachineClipCount; },
  set currentTimeMachineClipCount(value) { currentTimeMachineClipCount = value; },
  get currentTimeMachinePage() { return currentTimeMachinePage; },
  set currentTimeMachinePage(value) { currentTimeMachinePage = value; },
  get currentTimeMachineRequest() { return currentTimeMachineRequest; },
  set currentTimeMachineRequest(value) { currentTimeMachineRequest = value; },
  get currentTimeMachineView() { return currentTimeMachineView; },
  set currentTimeMachineView(value) { currentTimeMachineView = value; },
  get makeTimeMachineDocMap() { return makeTimeMachineDocMap; },
  get openTimeMachinePageInBrowser() { return openTimeMachinePageInBrowser; },
  get openTimeMachineSnapshotSource() { return openTimeMachineSnapshotSource; },
  get preserveCurrentTimeMachinePage() { return preserveCurrentTimeMachinePage; },
  get sendTimeMachineCopyToManuscript() { return sendTimeMachineCopyToManuscript; },
  get setTimeMachineAdBlocking() { return setTimeMachineAdBlocking; },
  get timeMachineAddressForm() { return timeMachineAddressForm; },
  get timeMachineAddressInput() { return timeMachineAddressInput; },
  get timeMachineAskForm() { return timeMachineAskForm; },
  get timeMachineBackButton() { return timeMachineBackButton; },
  get timeMachineCalendarButton() { return timeMachineCalendarButton; },
  get timeMachineCalendarGridEl() { return timeMachineCalendarGridEl; },
  get timeMachineCalendarMonthEl() { return timeMachineCalendarMonthEl; },
  get timeMachineCalendarNextButton() { return timeMachineCalendarNextButton; },
  get timeMachineCalendarPreviousButton() { return timeMachineCalendarPreviousButton; },
  get timeMachineCalendarStatusEl() { return timeMachineCalendarStatusEl; },
  get timeMachineCalendarWeekdaysEl() { return timeMachineCalendarWeekdaysEl; },
  get timeMachineDateControlEl() { return timeMachineDateControlEl; },
  get timeMachineDateCountEl() { return timeMachineDateCountEl; },
  get timeMachineDateInput() { return timeMachineDateInput; },
  get timeMachineDatePopover() { return timeMachineDatePopover; },
  get timeMachineDateRangeEl() { return timeMachineDateRangeEl; },
  get timeMachineDocMapButton() { return timeMachineDocMapButton; },
  get timeMachineDocMapReadiness() { return timeMachineDocMapReadiness; },
  get timeMachineDocMapSource() { return timeMachineDocMapSource; },
  get timeMachineEnabledInput() { return timeMachineEnabledInput; },
  get timeMachineEngineActive() { return timeMachineEngineActive; },
  get timeMachineExtractLiveReader() { return timeMachineExtractLiveReader; },
  get timeMachineFetchJson() { return timeMachineFetchJson; },
  get timeMachineForwardButton() { return timeMachineForwardButton; },
  get timeMachineFrameEl() { return timeMachineFrameEl; },
  get timeMachineHomeEl() { return timeMachineHomeEl; },
  get timeMachineLoadingEl() { return timeMachineLoadingEl; },
  get timeMachineNavigate() { return timeMachineNavigate; },
  get timeMachineProvenanceEl() { return timeMachineProvenanceEl; },
  get timeMachineProviderInput() { return timeMachineProviderInput; },
  get timeMachineReaderEl() { return timeMachineReaderEl; },
  get timeMachineReaderSelection() { return timeMachineReaderSelection; },
  get timeMachineReaderViewButton() { return timeMachineReaderViewButton; },
  get timeMachineRestoreLive() { return timeMachineRestoreLive; },
  get timeMachineSourceLabelEl() { return timeMachineSourceLabelEl; },
  get timeMachineSourceSwitchButton() { return timeMachineSourceSwitchButton; },
  get timeMachineStopButton() { return timeMachineStopButton; },
  get timeMachineTabsEl() { return timeMachineTabsEl; },
  get timeMachineTimeBandEl() { return timeMachineTimeBandEl; },
  get timeMachineTitleEl() { return timeMachineTitleEl; },
  get timeMachineWebViewButton() { return timeMachineWebViewButton; },
  get timeMachineYearStripEl() { return timeMachineYearStripEl; },
});

// The window's mount, menu state, session, command table, public API and the
// runtime application registration moved into TypeScript with the rest of the
// window (apps/desktop/app/windows/windows/time-machine/window.ts). The
// installer runs here, after this module's own declarations exist AND after
// the surface above is on the global object: the window is a module of its
// own, it reads this module's names (timeMachineAddressForm first) as
// globals, and wireTimeMachineWindow() reads them at once. The desk still
// tests the flag below to mean "the Time Machine module is here".
if (window.AISystem6DeskIslands?.installTimeMachineWindow) {
  window.AISystem6DeskIslands.installTimeMachineWindow();
  wireTimeMachineWindow();
}
window.AISystem6TimeMachineLoaded = true;
