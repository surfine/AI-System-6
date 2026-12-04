// The Translation Pad window, whole: the writer's transient pad state, the
// host seam that lets the development preview run the same component, the
// controls and their bindings, the translation run with its stale-run guard,
// the metadata line, write-to-source and send-to-TeachText.
//
// The file it left (features/translation-pad.js) is now only this window's
// installer and its application registration. The module is lazy, so the
// window rides the lazy islands bundle and installs when that module loads
// (template §2).
//
// The pad's two textareas (#translation-pad-source / #translation-pad-result)
// are typing surfaces (IME ruling 2026-11-17): they are static index.html
// markup, and this window may read and set their values, selection and focus,
// but never renders, re-keys or replaces them.

import { currentLanguage, teachTextBodyInput, translationPadClearButton, translationPadResultInput, translationPadSendButton, translationPadSourceInput, translationPadStatusEl, translationPadTargetEl, translationPadTranslateButton } from "../../../../app.ts";
import { markGrayAffordance } from "../../../core/balloon-help.ts";
import { tr } from "../../../core/config.ts";
import {
  beginLongTask,
  endLongTask,
  friendlyErrorDetail,
  isAbortError,
  setStatus,
} from "../../../core/persistence-status.ts";
import { sendTextToDestination } from "../../../features/teachtext-accessories.ts";
import { translateTextWithLocalModel } from "../../../features/translation.ts";
import { markTeachTextModified } from "../teachtext/window.ts";

/**
 * The host this pad runs in.
 *
 * The pad owns its window root, its own transient state, and the behaviour of
 * its controls. Everything else it needs is a host capability: where the
 * markup it binds is, how a translation is asked for, where a status line
 * lives, and the long-task receipt and file output the desk already owns.
 *
 * The desk is the default host, resolved lazily so the module still loads in a
 * bare VM. The development preview supplies its own through `useHost` before
 * it mounts, which is what lets one component file run in both places instead
 * of a second implementation of the pad appearing beside it.
 */
let translationPadHostOverride: TranslationPadHost | null = null;

type TranslationPadElementName = "source" | "result" | "status" | "target" | "clear" | "translate" | "send";

interface TranslationPadElements {
  source: HTMLTextAreaElement | null;
  result: HTMLTextAreaElement | null;
  status: HTMLElement | null;
  target: HTMLElement | null;
  clear: HTMLButtonElement | null;
  translate: HTMLButtonElement | null;
  send: HTMLButtonElement | null;
}

interface TranslationPadSelectionRange {
  start: number;
  end: number;
}

interface TranslationPadOpenOptions {
  source?: string;
  sourceLabel?: string;
  inputTarget?: HTMLTextAreaElement | HTMLInputElement | null;
  selectionRange?: TranslationPadSelectionRange | null;
}

interface TranslationSelectionContext {
  text?: string;
  inputTarget?: HTMLInputElement | HTMLTextAreaElement | null;
  [field: string]: unknown;
}

interface TranslationPadHost {
  /** The markup's root in this host. Ids are unique in the desk, so that is the document. */
  root: () => ParentNode;
  element: <Name extends TranslationPadElementName>(name: Name) => TranslationPadElements[Name];
  currentLanguage: () => string;
  t: (key: string, ...args: unknown[]) => string;
  setStatus: (message: string) => void;
  openWindow: (name: string) => void;
  beginLongTask: (kind: string, label?: string) => boolean;
  endLongTask: (kind: string) => void;
  isAbortError: (error: unknown) => boolean;
  friendlyErrorDetail: (error: unknown) => string;
  getTranslationTargetForUi: (text: string) => string | null;
  translateText: (
    text: string,
    language: string,
    options: { preserveMarkdown?: boolean; title?: string; onProgress?: (partial: string) => void },
  ) => Promise<string>;
  currentTranslationModel: () => string;
  formatTranslationMeta: (language: string, createdAt: string, source: string, model: string) => string;
  getSelectionContext: () => TranslationSelectionContext | null;
  selectionLabel: (context: TranslationSelectionContext | null) => string;
  writeToSource: (options?: { replace?: boolean }) => boolean;
  sendToTeachText: () => void;
}

interface TranslationPadApi {
  open(options?: TranslationPadOpenOptions): boolean;
  mount(): boolean;
  dispose(): { disposed: boolean; reason: string; failures: Array<{ label: string; error: unknown }> };
  translate(): Promise<void>;
  useHost(host?: TranslationPadHost | null): TranslationPadHost;
  host(): TranslationPadHost;
  clear(): void;
  syncFromInputs(): void;
  canWriteToSource(): boolean;
  send(): void;
  resourceCount(): number;
}

// The pad's own transient state: what the writer has in the pad right now, and
// which field it came from. It belongs to this component, not to the desk's
// global scope, so the same component can run somewhere else with its own state.
let translationPadSourceText = "";
let translationPadTranslatedText = "";
let translationPadTargetLanguage = "";
let translationPadSourceLabel = "";
let translationPadInputTarget: HTMLTextAreaElement | HTMLInputElement | null = null;
let translationPadSelectionRange: TranslationPadSelectionRange | null = null;

function translationPadDeskHost(): TranslationPadHost {
  return {
    // Ids are unique in the desk, so the document is the root there.
    root: () => document,
    element: <Name extends TranslationPadElementName>(name: Name): TranslationPadElements[Name] => {
      const elements: TranslationPadElements = {
        source: translationPadSourceInput,
        result: translationPadResultInput,
        status: translationPadStatusEl,
        target: translationPadTargetEl,
        clear: translationPadClearButton,
        translate: translationPadTranslateButton,
        send: translationPadSendButton,
      };
      return elements[name];
    },
    currentLanguage: () => currentLanguage,
    t: (key, ...args) => tr(key, ...args),
    setStatus: (message) => setStatus(message),
    openWindow: (name) => window.AISystem6WindowManager.openWindow(name),
    beginLongTask: (kind, label) => beginLongTask(kind, label),
    endLongTask: (kind) => endLongTask(kind),
    isAbortError: (error) => isAbortError(error),
    friendlyErrorDetail: (error) => friendlyErrorDetail(error),
    getTranslationTargetForUi: (text) => window.AISystem6Translation.getTranslationTargetForUi(text),
    translateText: (text, language, options) => translateTextWithLocalModel(text, language, options),
    currentTranslationModel: () => window.AISystem6Translation.currentTranslationModel(),
    formatTranslationMeta: (...args) => window.AISystem6Translation.formatTranslationMeta(...args),
    getSelectionContext: () => window.AISystem6SelectionServices.getSelectionServiceContext(),
    selectionLabel: (context) => window.AISystem6SelectionServices.selectionLabelForContext(context),
    // The output half stays the desk's: the pad hands the writer's text back to
    // the surface it came from, and only the desk knows those surfaces.
    writeToSource: (options) => writeTranslationPadToSource(options),
    sendToTeachText: () => sendTranslationPadToTeachText(),
  };
}

function translationPadHost(): TranslationPadHost {
  return translationPadHostOverride || translationPadDeskHost();
}

/** The element the pad binds inside whichever root its host names. */
function padEl<Name extends TranslationPadElementName>(name: Name): TranslationPadElements[Name] {
  return translationPadHost().element(name);
}

/** Shorthand: the host in force right now. */
function host(): TranslationPadHost {
  return translationPadHost();
}

function translationPadUiTargetLanguage(): string {
  return translationPadHost().currentLanguage() === "zh" ? "zh" : "en";
}

/**
 * Which translation run the pad is currently waiting for. Clearing the pad or
 * starting another translation moves it on; an answer from an earlier run is
 * then stale and is not written into the pad.
 */
let translationPadRunId = 0;

function translationPadTargetLabel(language: string = translationPadUiTargetLanguage()): string {
  return language === "zh" ? host().t("to_chinese") : host().t("to_english");
}

function translationPadSetStatus(keyOrText: string, ...args: unknown[]): void {
  const status = padEl("status");
  if (!status) return;
  status.textContent = args.length ? host().t(keyOrText, ...args) : host().t(keyOrText);
}

function translationPadSourceNeedsTranslation(source: unknown): boolean {
  return !!host().getTranslationTargetForUi(String(source || ""));
}

function translationPadCanWriteToSource(): boolean {
  return (
    !!translationPadInputTarget &&
    !!translationPadSelectionRange &&
    typeof translationPadSelectionRange.start === "number" &&
    typeof translationPadSelectionRange.end === "number" &&
    (translationPadInputTarget instanceof HTMLTextAreaElement ||
      translationPadInputTarget instanceof HTMLInputElement) &&
    !translationPadInputTarget.readOnly &&
    !translationPadInputTarget.disabled
  );
}

function updateTranslationPadButtons(): void {
  const source = padEl("source")?.value.trim() || "";
  const hasSource = !!source;
  const hasTranslation = !!translationPadTranslatedText.trim();
  const needsTranslation = translationPadSourceNeedsTranslation(source);
  const translateBlocked = !hasSource || !needsTranslation;
  const clearBlocked = !hasSource && !hasTranslation;
  const sendBlocked = !hasTranslation;
  const translateReason = !hasSource
    ? "balloon_translation_pad_needs_source"
    : "balloon_translation_pad_already_language";
  const clearReason = "balloon_translation_pad_nothing_to_clear";
  const sendReason = "balloon_translation_pad_needs_result";
  const translateBtn = padEl("translate");
  const clearBtn = padEl("clear");
  const sendBtn = padEl("send");
  // Prefer shared grey affordance so one tap still explains (native disabled
  // swallows the click on many surfaces).
  if (typeof markGrayAffordance === "function") {
    // The callee already returns early on a null control.
    if (translateBtn) markGrayAffordance(translateBtn, translateBlocked, translateReason);
    if (clearBtn) markGrayAffordance(clearBtn, clearBlocked, clearReason);
    if (sendBtn) markGrayAffordance(sendBtn, sendBlocked, sendReason);
  } else {
    if (translateBtn) {
      translateBtn.disabled = translateBlocked;
      if (translateBlocked) translateBtn.dataset.balloonHelpDisabled = translateReason;
    }
    if (clearBtn) {
      clearBtn.disabled = clearBlocked;
      if (clearBlocked) clearBtn.dataset.balloonHelpDisabled = clearReason;
    }
    if (sendBtn) {
      sendBtn.disabled = sendBlocked;
      if (sendBlocked) sendBtn.dataset.balloonHelpDisabled = sendReason;
    }
  }
  // One default at a time, and it is whatever comes next: translate the
  // passage, then send it. A default button that cannot run is not a default.
  translateBtn?.classList.toggle("default", !hasTranslation);
  sendBtn?.classList.toggle("default", hasTranslation);
}

function syncTranslationPadStateFromInputs(): void {
  const nextSource = padEl("source")?.value || "";
  if (nextSource !== translationPadSourceText) {
    translationPadTranslatedText = "";
    const result = padEl("result");
    if (result) result.value = "";
  }
  translationPadSourceText = nextSource;
  translationPadTranslatedText = padEl("result")?.value || "";
  translationPadTargetLanguage = translationPadUiTargetLanguage();
  const target = padEl("target");
  if (target) target.textContent = translationPadTargetLabel(translationPadTargetLanguage);
  updateTranslationPadButtons();
}

function clearTranslationPad(): void {
  // Whatever is in flight belongs to the text that was just cleared, so its
  // answer may not refill the pad when it lands.
  translationPadRunId += 1;
  translationPadSourceText = "";
  translationPadTranslatedText = "";
  translationPadSourceLabel = "";
  translationPadInputTarget = null;
  translationPadSelectionRange = null;
  translationPadTargetLanguage = translationPadUiTargetLanguage();
  const source = padEl("source");
  const result = padEl("result");
  const target = padEl("target");
  if (source) source.value = "";
  if (result) result.value = "";
  if (target) target.textContent = translationPadTargetLabel(translationPadTargetLanguage);
  translationPadSetStatus("ready");
  updateTranslationPadButtons();
}

export function openTranslationPad(options: TranslationPadOpenOptions = {}): boolean {
  const source = String(options.source || "").trim();
  if (source && !translationPadSourceNeedsTranslation(source)) {
    host().setStatus(host().t("translation_already_interface_language"));
    return false;
  }

  translationPadSourceText = source;
  translationPadTranslatedText = "";
  translationPadTargetLanguage = translationPadUiTargetLanguage();
  translationPadSourceLabel = options.sourceLabel || "";
  translationPadInputTarget = options.inputTarget || null;
  translationPadSelectionRange = options.selectionRange || null;

  const sourceEl = padEl("source");
  const resultEl = padEl("result");
  const targetEl = padEl("target");
  if (sourceEl) sourceEl.value = translationPadSourceText;
  if (resultEl) resultEl.value = "";
  if (targetEl) targetEl.textContent = translationPadTargetLabel(translationPadTargetLanguage);
  translationPadSetStatus(source ? "ready" : "translation_pad_empty");
  updateTranslationPadButtons();
  host().openWindow("translationPad");
  if (source) {
    translateTranslationPadSource();
  } else {
    padEl("source")?.focus();
  }
  return true;
}

function openTranslationPadFromSelection(
  context: TranslationSelectionContext | null = host().getSelectionContext(),
): boolean {
  if (!context?.text) {
    host().setStatus(host().t("select_text_first"));
    return false;
  }
  const targetLanguage = host().getTranslationTargetForUi(context.text);
  if (!targetLanguage) {
    host().setStatus(host().t("translation_already_interface_language"));
    return false;
  }
  return openTranslationPad({
    source: context.text,
    sourceLabel: host().selectionLabel(context),
    inputTarget: context.inputTarget || null,
    selectionRange:
      typeof context.start === "number" && typeof context.end === "number"
        ? { start: context.start, end: context.end }
        : null,
  });
}

async function translateTranslationPadSource(): Promise<void> {
  const source = padEl("source")?.value.trim() || "";
  if (!source) {
    translationPadSetStatus("translation_pad_empty");
    updateTranslationPadButtons();
    return;
  }
  const targetLanguage = host().getTranslationTargetForUi(source);
  if (!targetLanguage) {
    translationPadSetStatus("translation_already_interface_language");
    host().setStatus(host().t("translation_already_interface_language"));
    updateTranslationPadButtons();
    return;
  }

  translationPadSourceText = source;
  translationPadTargetLanguage = targetLanguage;
  const targetEl = padEl("target");
  if (targetEl) targetEl.textContent = translationPadTargetLabel(targetLanguage);
  if (!host().beginLongTask("translate-selection", host().t("translating_selection"))) return;
  const translateBtn = padEl("translate");
  if (translateBtn) translateBtn.disabled = true;
  translationPadSetStatus("translating_selection");

  // A pad answer belongs to the text it was asked about. Clearing the pad or
  // starting a second translation makes this run's answer stale, and a stale
  // answer landing last would replace the newer one: only the run that is still
  // current may write into the pad.
  translationPadRunId += 1;
  const runId = translationPadRunId;
  const runIsStillCurrent = () => runId === translationPadRunId;

  try {
    const translated = await host().translateText(source, targetLanguage, {
      preserveMarkdown: true,
      title: translationPadSourceLabel || "",
      onProgress: (partial) => {
        if (!runIsStillCurrent()) return;
        translationPadTranslatedText = partial;
        const result = padEl("result");
        if (result) result.value = partial;
        translationPadSetStatus("translating_selection");
      },
    });
    if (!runIsStillCurrent()) {
      translationPadSetStatus("translation_pad_result_superseded");
      return;
    }
    translationPadTranslatedText = translated.trim();
    const result = padEl("result");
    if (result) result.value = translationPadTranslatedText;
    translationPadSetStatus("ready");
    host().setStatus(host().t("translation_pad_translated"));
  } catch (error) {
    if (!host().isAbortError(error)) {
      translationPadSetStatus("translation_failed", host().friendlyErrorDetail(error));
      host().setStatus(host().t("translation_failed", host().friendlyErrorDetail(error)));
    }
  } finally {
    host().endLongTask("translate-selection");
    updateTranslationPadButtons();
  }
}

function translationPadMetadataLine(): string {
  return `[${host().formatTranslationMeta(
    translationPadTargetLanguage || translationPadUiTargetLanguage(),
    new Date().toISOString(),
    translationPadSourceLabel || host().t("translation_pad"),
    host().currentTranslationModel(),
  )}]`;
}

function writeTranslationPadToSource({ replace = false }: { replace?: boolean } = {}): boolean {
  const translated = translationPadTranslatedText.trim();
  if (!translated || !translationPadCanWriteToSource()) return false;
  const target = translationPadInputTarget;
  const range = translationPadSelectionRange;
  // canWriteToSource already proved both; the guard keeps the types honest.
  if (!target || !range) return false;
  const insertText = replace ? translated : `\n\n${translationPadMetadataLine()}\n${translated}`;
  const start = replace ? range.start : range.end;
  const end = replace ? range.end : range.end;
  target.focus();
  target.setRangeText(insertText, start, end, "end");
  target.dispatchEvent(new Event("input", { bubbles: true }));
  target.dispatchEvent(new Event("change", { bubbles: true }));
  if (target === teachTextBodyInput) markTeachTextModified();
  host().setStatus(replace ? host().t("translation_pad_replaced") : host().t("translation_pad_inserted"));
  return true;
}

function sendTranslationPadToTeachText(): void {
  const translated = translationPadTranslatedText.trim();
  if (!translated) return;
  sendTextToDestination(translated, "teachtext");
  host().setStatus(host().t("translation_pad_sent_teachtext"));
}

function sendTranslationPad(): void {
  const translated = translationPadTranslatedText.trim();
  if (!translated) return;
  if (translationPadCanWriteToSource()) {
    host().writeToSource({ replace: true });
    return;
  }
  host().sendToTeachText();
}

// The pad's controls, bound once per mount cycle and released together. Like
// ClioPaint, it uses the shared instance registry rather than its own boolean
// and its own addEventListener calls, so a real destroy gives the listeners
// back and the next mount binds again.
// Built when the window installs, where the classic file built it at load:
// the shared islands bundle is evaluated for every window and must not need
// the instance registry then.
let translationPadResources: DeskInstanceResources | null = null;

function translationPadInstanceResources(): DeskInstanceResources {
  if (!translationPadResources || translationPadResources.disposed) {
    translationPadResources = window.AISystem6InstanceResources.create("translationPad");
  }
  return translationPadResources;
}

let translationPadMounted = false;

function mountTranslationPadRuntime(): boolean {
  if (translationPadMounted) return true;
  translationPadMounted = true;
  const resources = translationPadInstanceResources();
  resources.listen(padEl("source"), "input", syncTranslationPadStateFromInputs);
  resources.listen(padEl("result"), "input", syncTranslationPadStateFromInputs);
  resources.listen(padEl("clear"), "click", clearTranslationPad);
  resources.listen(padEl("translate"), "click", translateTranslationPadSource);
  resources.listen(padEl("send"), "click", sendTranslationPad);
  return true;
}

function translationPadInputTargetElement(): HTMLTextAreaElement | HTMLInputElement | null {
  return translationPadInputTarget;
}

/** Release the pad's bindings. Hiding the window is not destroying it. */
function disposeTranslationPad(): {
  disposed: boolean;
  reason: string;
  failures: Array<{ label: string; error: unknown }>;
} {
  translationPadMounted = false;
  if (!translationPadResources) return { disposed: false, reason: "translation-pad-disposed", failures: [] };
  return translationPadResources.dispose("translation-pad-disposed");
}

const translationPadWindow = {
  openTranslationPad,
  openTranslationPadFromSelection,
  mountTranslationPadRuntime,
  translationPadInputTargetElement,
  updateTranslationPadButtons,
  translationPadSetStatus,
  syncTranslationPadStateFromInputs,
  clearTranslationPad,
  translateTranslationPadSource,
  sendTranslationPad,
} as const;

export function installTranslationPadWindow(): void {
  translationPadResources = window.AISystem6InstanceResources.create("translationPad");
  Object.assign(window, translationPadWindow, {
    AISystem6TranslationPad: Object.freeze({
      open: openTranslationPad,
      mount: mountTranslationPadRuntime,
      dispose: disposeTranslationPad,
      translate: () => translateTranslationPadSource(),
      /**
       * Run this same component under another host — the development preview does.
       * The host names the root the markup lives in, the elements inside it, and the
       * services the pad does not own. `null` puts the desk back.
       */
      useHost: (host: TranslationPadHost | null = null) => {
        translationPadHostOverride = host;
        return translationPadHost();
      },
      host: () => translationPadHost(),
      clear: clearTranslationPad,
      syncFromInputs: syncTranslationPadStateFromInputs,
      canWriteToSource: () => translationPadCanWriteToSource(),
      send: sendTranslationPad,
      /** Diagnostics: how many bindings this instance still holds. */
      resourceCount: () =>
        !translationPadResources || translationPadResources.disposed ? 0 : translationPadResources.size,
    } satisfies TranslationPadApi),
  });
}

// Names other desk modules read through window (they publish here, and a
// reader that must not import this module reads them as window properties).
declare global {
  interface Window {
    openTranslationPad: typeof openTranslationPad;
  }
}
