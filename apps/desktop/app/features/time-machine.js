// @ts-check
// Feature module: Time Machine.
//
// A restricted browser that can keep navigating the live web or resolve each
// clicked URL near one historical date. Remote scripts never enter the desktop:
// the server sanitizes HTML and this client renders it in an opaque sandbox.

/** @type {any} */
var currentTimeMachinePage = null;
/** @type {any} */
var currentTimeMachineRequest = null;
var currentTimeMachineView = "web";
var currentTimeMachineClipCount = 0;
/** @type {any} */
/** @type {any} */
/** @type {any} */

/** @type {any} */const timeMachineWindowEl = document.querySelector('[data-window="timeMachine"]');
/** @type {any} */const timeMachineTitleEl = document.querySelector("#time-machine-title");
/** @type {any} */const timeMachineBackButton = document.querySelector("#time-machine-back");
/** @type {any} */const timeMachineForwardButton = document.querySelector("#time-machine-forward");
/** @type {any} */const timeMachineStopButton = document.querySelector("#time-machine-stop");
/** @type {any} */const timeMachineSourceSwitchButton = document.querySelector("#time-machine-source-switch");
/** @type {any} */const timeMachineSourceLabelEl = document.querySelector("#time-machine-source-label");
/** @type {any} */const timeMachineWebViewButton = document.querySelector("#time-machine-web-view");
/** @type {any} */const timeMachineReaderViewButton = document.querySelector("#time-machine-reader-view");
/** @type {any} */const timeMachineEnabledInput = document.querySelector("#time-machine-enabled");
/** @type {any} */const timeMachineDateInput = document.querySelector("#time-machine-date");
/** @type {any} */const timeMachineDateRangeEl = document.querySelector("#time-machine-date-range");
/** @type {any} */const timeMachineDateCountEl = document.querySelector("#time-machine-date-count");
/** @type {any} */const timeMachineDateControlEl = document.querySelector(".time-machine-date-control");
/** @type {any} */const timeMachineCalendarButton = document.querySelector("#time-machine-calendar-button");
const timeMachineDatePopover = document.querySelector("#time-machine-date-popover");
/** @type {any} */const timeMachineCalendarStatusEl = document.querySelector("#time-machine-calendar-status");
/** @type {any} */const timeMachineYearStripEl = document.querySelector("#time-machine-year-strip");
/** @type {any} */const timeMachineCalendarPreviousButton = document.querySelector("#time-machine-calendar-previous");
/** @type {any} */const timeMachineCalendarNextButton = document.querySelector("#time-machine-calendar-next");
/** @type {any} */const timeMachineCalendarMonthEl = document.querySelector("#time-machine-calendar-month");
/** @type {any} */const timeMachineCalendarWeekdaysEl = document.querySelector("#time-machine-calendar-weekdays");
/** @type {any} */const timeMachineCalendarGridEl = document.querySelector("#time-machine-calendar-grid");
/** @type {any} */const timeMachineProviderInput = document.querySelector("#time-machine-provider");
/** @type {any} */const timeMachineTimeBandEl = document.querySelector("#time-machine-address-form");
const timeMachineAddressForm = document.querySelector("#time-machine-address-form");
/** @type {any} */const timeMachineAddressInput = document.querySelector("#time-machine-address");
/** @type {any} */const timeMachineTabsEl = document.querySelector("#time-machine-tabs");
/** @type {any} */const timeMachineFrameEl = document.querySelector("#time-machine-frame");
// #time-machine-frame is sandboxed to an opaque origin, so the parent can't
// read its contentDocument to know when a navigation actually finished
// painting — /api/time-machine/render owns an independent document response
// (normally served from the server's short-lived /browse result cache).
// data-frame-ready is the only
// externally observable "is the page actually up yet" signal (used by the
// promo recording script).
timeMachineFrameEl?.addEventListener("load", () => {
  /** @type {any} */ (timeMachineFrameEl).dataset.frameReady = "true";
});
/** @type {any} */const timeMachineReaderEl = document.querySelector("#time-machine-reader");
/** @type {any} */const timeMachineHomeEl = document.querySelector("#time-machine-home");
/** @type {any} */const timeMachineLoadingEl = document.querySelector("#time-machine-loading");
/** @type {any} */const timeMachineDocMapButton = document.querySelector("#time-machine-docmap");
const timeMachineAskForm = document.querySelector("#time-machine-ask-form");
/** @type {any} */const timeMachineQuestionInput = document.querySelector("#time-machine-question");
/** @type {any} */const timeMachineProvenanceEl = document.querySelector("#time-machine-provenance");
const timeMachineSaveWaybackLink = document.querySelector("#time-machine-save-wayback");
const timeMachineSaveArchiveIsLink = document.querySelector("#time-machine-save-archive-is");

// The window (chrome, calendar, tabs, history, views, status, commands and
// wiring) moved whole into TypeScript: packages/desk-islands/src/windows/
// time-machine/, installed by app/islands/desk-islands.js when this lazy module
// loads. What stays here is the navigation pipeline below, the live-engine
// layer, the preservation links and the cross-application commands.

/**
 * @param {any} route
 * @param {any} params
 * @param {any} signal
 * @returns {Promise<any>}
 */
async function timeMachineFetchJson(route, params, signal) {
  const response = await window.AISystem6Capabilities.requestService("timeMachine.remote", {
    route,
    params,
    signal,
  });
  const text = await response.text();
  /** @type {any} */
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = null;
  }
  if (!response.ok) throw new Error(serviceErrorDetail(response.status, text));
  // A 200 carrying something other than JSON is a gateway page standing in for
  // this app's API, not an answer from it.
  if (!payload) throw new Error(serviceErrorDetail(response.status, text));
  return payload;
}

/**
 * @param {any} [value]
 * @param {any} [options]
 * @returns {Promise<any>}
 */
async function timeMachineNavigate(value, options = {}) {
  let originalUrl;
  try {
    originalUrl = timeMachineNormalizeAddress(timeMachineUnwrapArchiveUrl(value));
  } catch {
    timeMachineSetStatus(tr("time_machine_invalid_url"), { error: true });
    return false;
  }
  let tab = activeTimeMachineTab();
  if (!tab) tab = createTimeMachineTab({ url: originalUrl });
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
  tab.state.targetDate = /** @type {any} */ (timeMachineDateInput).value || targetDate;
  tab.state.providerPreference = providerPreference;
  timeMachineAddressInput.value = originalUrl;
  timeMachineTimeBandEl.classList.toggle("is-active", archiveEnabled);
  timeMachineUpdateDateRange();
  timeMachineUpdateSourceSwitch(providerPreference);
  timeMachineUpdateWindowTitle(null, null, archiveEnabled ? tab.state.targetDate : "", !archiveEnabled);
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
    let capture = options.capture || null;
    let captureCandidates = capture ? [capture] : [];
    let providerStatus = "";
    if (archiveEnabled && !capture) {
      const params = new URLSearchParams({
        url: originalUrl,
        date: tab.state.targetDate,
        provider: providerPreference,
      });
      const captureResult = await timeMachineFetchJson("captures", params, controller.signal);
      timeMachineUpdateDateRange();
      capture = captureResult.closest || null;
      const seenProviders = new Set();
      captureCandidates = [capture, ...(captureResult.captures || [])].filter((/** @type {any} */ candidate) => {
        const provider = timeMachineCanonicalProvider(candidate?.provider);
        if (!candidate?.snapshotUrl || !provider || seenProviders.has(provider)) return false;
        seenProviders.add(provider);
        return true;
      });
      providerStatus = Object.entries(captureResult.providers || {})
        .map(([provider, state]) => `${timeMachineProviderLabel(provider)}: ${state.status === "ready" ? state.count : tr(`time_machine_provider_${state.status}`)}`)
        .join(" · ");
      if (!capture) {
        const details = Object.values(captureResult.providers || {}).map((/** @type {any} */ state) => state.detail).filter(Boolean);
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
        if (/** @type {any} */ (error)?.name === "AbortError") throw error;
        TimeMachineEngines.demote("open-failed");
      }
    }
    /** @type {any} */
    /** @type {any} */
    let page = null;
    /** @type {any} */
    /** @type {any} */
    let browseError = null;
    /** @type {any} */
    /** @type {any} */
    let partialFallback = null;
    /** @type {any} */
    /** @type {any} */
    let pageFallback = null;
    const browseCandidates = archiveEnabled ? captureCandidates : [null];
    for (const candidate of browseCandidates) {
      try {
        const browseTarget = candidate?.browseUrl || candidate?.snapshotUrl || originalUrl;
        const browseParams = new URLSearchParams({ url: browseTarget, original: originalUrl });
        page = await timeMachineFetchJson("browse", browseParams, controller.signal);
        let resolvedCapture = candidate;
        const replayCapturedAt = timeMachineCanonicalProvider(candidate?.provider) === "wayback"
          ? timeMachineWaybackCapturedAt(page?.fetchedUrl)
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
        if (/** @type {any} */ (error)?.name === "AbortError") throw error;
        browseError = error;
      }
    }
    if (!page && (partialFallback || pageFallback)) {
      const fallback = partialFallback || pageFallback;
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
    if (/** @type {any} */ (error)?.name === "AbortError") return false;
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
      copy.querySelector("h3").textContent = tr("time_machine_could_not_open");
      copy.querySelector("p").textContent = friendlyErrorDetail(error);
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

function timeMachineReaderSelection() {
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

/**
 * @param {any} [selection]
 * @param {any} [text]
 * @param {any} [radius]
 * @returns {any}
 */
function timeMachineSelectionContext(selection, text, radius = 220) {
  const fullText = (timeMachineReaderEl.querySelector(".reader-body-content")?.innerText || currentTimeMachinePage?.reader?.text || "")
    .replace(/\s+/g, " ").trim();
  const normalized = String(text || "").replace(/\s+/g, " ").trim();
  const index = fullText.indexOf(normalized);
  if (!selection || index < 0) return { before: "", selected: text, after: "", text };
  const before = fullText.slice(Math.max(0, index - radius), index).trim();
  const after = fullText.slice(index + normalized.length, index + normalized.length + radius).trim();
  return { before, selected: text, after, text: [before, text, after].filter(Boolean).join(" ") };
}

/**
 * @param {any} [context]
 * @param {any} [selectedText]
 * @param {any} [capturedAt]
 * @returns {any}
 */
function timeMachineSourceContract(context, selectedText, capturedAt) {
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

/**
 * @param {any} [provider]
 * @param {any} [url]
 * @returns {any}
 */
function timeMachinePreservationDestination(provider, url) {
  if (provider === "wayback") return `https://web.archive.org/save/${url}`;
  if (provider === "archive-is") return `https://archive.is/?run=1&url=${encodeURIComponent(url)}`;
  return "";
}

/**
 * @param {any} [provider]
 * @returns {any}
 */
function preserveCurrentTimeMachinePage(provider) {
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
  const link = /** @type {any} */ (provider === "wayback" ? timeMachineSaveWaybackLink : timeMachineSaveArchiveIsLink);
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

/**
 * @param {any} [text]
 * @param {any} [translatedText]
 * @param {any} [translationMeta]
 * @returns {any}
 */
function createTimeMachineClip(text, translatedText = "", translationMeta = {}) {
  const { selection, live } = timeMachineReaderSelection();
  // A selection in the live page arrives with the words around it, read by
  // the page itself; Reading View works them out from its own text.
  const context = live
    ? {
      before: String(live.before || "").replace(/\s+/g, " ").trim(),
      selected: text,
      after: String(live.after || "").replace(/\s+/g, " ").trim(),
      text: [live.before, text, live.after].map((/** @type {any} */ part) => String(part || "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" "),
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

function clipTimeMachineSelection() {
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

async function clipTimeMachineSelectionWithTranslation() {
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
    timeMachineSetStatus(tr("translation_failed", /** @type {any} */ (error).message), { error: true });
  } finally {
    document.body.classList.remove("is-busy");
  }
}

// The loaded page as a DocMap source. DocMap's own entry points (the desktop
// icon, the Special menu, a keyboard shortcut) reach for this too, because by
// the time they run the Time Machine window is no longer the active one.
function timeMachineDocMapCandidates() {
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

/**
 * @param {any} [rangeMode]
 * @returns {any}
 */
function timeMachineDocMapReadiness(rangeMode = "auto") {
  const { selectionSource, wholeSource } = timeMachineDocMapCandidates();
  return chooseDocMapSourceCandidate(selectionSource, wholeSource, rangeMode);
}

/**
 * @param {any} [rangeMode]
 * @returns {any}
 */
function timeMachineDocMapSource(rangeMode = "auto") {
  return timeMachineDocMapReadiness(rangeMode).source;
}

/**
 * @param {any} [rangeMode]
 * @returns {any}
 */
function makeTimeMachineDocMap(rangeMode = "auto") {
  const readiness = timeMachineDocMapReadiness(rangeMode);
  const source = readiness.source || { text: "", scope: "timeMachine" };
  return withDocMap(() => makeDocMapFromCurrentSource(source, { rangeMode, readiness }));
}

async function askTimeMachineSource() {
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

function sendTimeMachineCopyToManuscript() {
  const selection = timeMachineReaderSelection().text;
  const text = selection || currentTimeMachinePage?.reader?.text || "";
  if (!text.trim()) return;
  insertIntoTeachText(text, {
    title: currentTimeMachinePage?.reader?.title || currentTimeMachinePage?.title || tr("time_machine"),
    plain: true,
  });
  timeMachineSetStatus(tr(selection ? "reader_selection_sent_manuscript" : "reader_copy_sent_manuscript"));
}

/**
 * @param {any} [source]
 * @returns {any}
 */
function openTimeMachineSnapshotSource(source = {}) {
  openTimeMachineWindow();
  timeMachineEnabledInput.checked = true;
  timeMachineTimeBandEl.classList.add("is-active");
  timeMachineDateInput.value = String(source.snapshotTimestamp || source.targetDate || "").slice(0, 10) || timeMachineToday();
  return timeMachineNavigate(source.originalUrl || source.url, {
    capture: source.snapshotUrl ? {
      provider: source.archiveProvider || "wayback",
      originalUrl: source.originalUrl || "",
      snapshotUrl: source.snapshotUrl,
      browseUrl: source.snapshotUrl,
      capturedAt: source.snapshotTimestamp || "",
    } : null,
  });
}

/**
 * @param {any} [event]
 * @returns {any}
 */
function timeMachineHandleFrameMessage(event) {
  if (!timeMachineFrameEl || event.source !== timeMachineFrameEl.contentWindow) return;
  const message = event.data;
  if (!message || message.channel !== "ai-system-6-time-machine") return;
  if (message.type === "navigate" && message.url) {
    timeMachineNavigate(message.url);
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

function timeMachineEngineActive() {
  return !!currentTimeMachinePage?.engine && TimeMachineEngines.kind() !== "snapshot";
}

/**
 * @param {any} [url]
 * @returns {any}
 */
function timeMachineDisplayAddress(url) {
  try {
    return timeMachineUnwrapArchiveUrl(url);
  } catch {
    return url;
  }
}

/**
 * @param {any} [tab]
 * @param {any} [page]
 * @param {any} [archive]
 * @param {any} [restoreState]
 * @returns {Promise<any>}
 */
async function timeMachineOpenLive(tab, page, archive = null, restoreState = null) {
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

/**
 * @param {any} [tab]
 * @returns {any}
 */
function timeMachineRestoreLive(tab) {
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

let timeMachineLiveReaderTimer = 0;
/**
 * @param {any} [tabId]
 * @returns {any}
 */
function scheduleTimeMachineLiveReader(tabId) {
  window.clearTimeout(timeMachineLiveReaderTimer);
  timeMachineLiveReaderTimer = window.setTimeout(() => timeMachineExtractLiveReader(tabId), 700);
}

// The readable text of the page as it is on screen, scripts run. Reading
// View, DocMap, Ask and Send to Manuscript all read this.
/**
 * @param {any} [tabId]
 * @returns {Promise<any>}
 */
async function timeMachineExtractLiveReader(tabId) {
  if (!tabId || activeTimeMachineTab()?.id !== tabId || !timeMachineEngineActive()) return false;
  const page = currentTimeMachinePage;
  try {
    const dom = await TimeMachineEngines.readDocument(tabId);
    if (!dom?.html || currentTimeMachinePage !== page) return false;
    const response = await window.AISystem6Capabilities.requestService("reader.extract", {
      url: timeMachineDisplayAddress(String(dom.url || page.url)),
      html: String(dom.html),
    });
    const payload = await response.json().catch(() => null);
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

TimeMachineEngines.hooks.onState = (/** @type {any} */ tabId, /** @type {any} */ state) => {
  const tabs = getTimeMachineTabs();
  const owner = tabs.find((/** @type {any} */ candidate) => candidate.id === tabId);
  if (!owner) return;
  const address = timeMachineDisplayAddress(state.url || owner.state?.address || "");
  const active = activeTimeMachineTab()?.id === tabId;
  const changed = (owner.state?.address || "") !== address;
  owner.title = state.title || owner.title;
  owner.backing = { ...(owner.backing || {}), type: "webNavigation", url: address };
  owner.state = { ...(owner.state || {}), address };
  if (active && timeMachineEngineActive()) {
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

TimeMachineEngines.hooks.onLoadFailed = (/** @type {any} */ tabId, /** @type {any} */ detail) => {
  if (activeTimeMachineTab()?.id !== tabId) return;
  timeMachineSetStatus(tr("time_machine_error", detail.message || tr("time_machine_could_not_open")), { error: true });
};

TimeMachineEngines.hooks.onOpen = (/** @type {any} */ url) => {
  captureActiveTimeMachineTabState();
  const tab = createTimeMachineTab({ url });
  if (tab) openTimeMachineTab(tab.id);
};

TimeMachineEngines.hooks.onKey = (/** @type {any} */ key, /** @type {any} */ shift) => {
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

TimeMachineEngines.hooks.onUnavailable = (/** @type {any} */ tabId) => {
  // The engine could not start (no service worker here); the same address
  // opens as a snapshot, and stays a snapshot for the rest of this visit.
  if (activeTimeMachineTab()?.id !== tabId) return;
  const address = timeMachineAddressInput?.value || "";
  currentTimeMachinePage = null;
  if (address) timeMachineNavigate(address, { fromHistory: true });
};

function openTimeMachinePageInBrowser() {
  const page = currentTimeMachinePage;
  const url = page?.archive?.snapshotUrl || page?.url || "";
  if (!/^https?:\/\//i.test(url)) return false;
  // Only this command leaves Time Machine, and only because the writer chose
  // it from the menu: a link the page itself follows stays in the window.
  const link = /** @type {any} */ (document.createElement("a"));
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.click();
  return true;
}

async function clearTimeMachineBrowsingData() {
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

/**
 * @param {any} [enabled]
 * @returns {any}
 */
function setTimeMachineAdBlocking(enabled) {
  TimeMachineEngines.setAdblock(enabled);
  timeMachineSetStatus(tr(enabled ? "time_machine_ads_blocked" : "time_machine_ads_allowed"));
  if (timeMachineEngineActive()) refreshTimeMachinePage();
  return true;
}

// The window's mount, menu state, session, command table, public API and the
// runtime application registration moved into TypeScript with the rest of the
// window (packages/desk-islands/src/windows/time-machine/window.ts). The
// installer runs here, after this module's own declarations exist, and the
// desk still tests the flag below to mean "the Time Machine module is here".
if (window.AISystem6DeskIslands?.installTimeMachineWindow) {
  window.AISystem6DeskIslands.installTimeMachineWindow();
  wireTimeMachineWindow();
}
window.AISystem6TimeMachineLoaded = true;
