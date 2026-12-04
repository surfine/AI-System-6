// Image Prompt Studio, whole: turn a one-line idea (or a reference image) into
// a ready-to-paste image-generation prompt in two styles. No image backend —
// the text model writes the prompt, and the user pastes it into GPT-Image or a
// compatible generator.
//
// The window builds its own frame (builtByModule) through the shared shell and
// draws what changes through slots: the aspect and style choices, the
// reference well, the plate, the action row, the universal list and the
// history (view.tsx). What stays the window's own markup is the typing
// surfaces (the idea and title fields and the two prompt boxes, IME ruling
// 2026-11-17) and the static chrome around them: headings, labels, the output
// heads with their Copy buttons, the status line (a translation cell the
// language sweep owns).
//
// Its lazy module is features/image-prompt-studio.js, which calls
// installImagePromptStudioModule() when it loads (template §2), so
// AISystem6ImagePromptStudio and the application registration appear exactly
// when they did before the move. The prompt runtime (image-prompt-runtime.js)
// stays a classic UMD file the shared loader brings in first.
//
// Contract: tests/features/image-prompt-studio.test.mjs

import { h } from "preact";
import { applyLanguage, currentLanguage, getLocalModelRequestName, openTransientFilePicker } from "../../../../app.ts";
import { markGrayAffordance } from "../../../core/balloon-help.ts";
import { fetchModelPayload, sendLocalModelTask } from "../../../core/chat-messages.ts";
import {
  CLIO_IMAGE_ACCEPT,
  CLIO_IMAGE_MAX_SOURCE_BYTES,
  clioVisionImageFilesFromList,
  currentModelSupportsImageInputs,
  prepareClioImageInline,
} from "../../../core/image-attachments.ts";
import { friendlyErrorDetail } from "../../../core/persistence-status.ts";
import { arrangeWindowAssistantSplit } from "../../../core/window-manager.ts";
import { drawInto } from "../../slot.ts";
import { IPS_ASPECTS, ipsHistoryTime, ipsUniversalRows } from "./model.ts";
import {
  IpsActionsView,
  IpsAspectOptionsView,
  IpsHistoryView,
  IpsPlateView,
  IpsStyleRadiosView,
  IpsUniversalView,
  IpsWellView,
} from "./view.tsx";

const HISTORY_KEY = "aiSystem6.imagePromptStudio.history";
const MAX_HISTORY = 20;
const COPIED_LABEL_MS = 1500;
const ASPECTS = IPS_ASPECTS;
type StudioHistoryEntry = {
  idea?: string;
  title?: string;
  aspect?: string;
  style?: string;
  gptImage?: unknown;
  universal?: unknown;
  at?: number;
};
type StudioPutBack = {
  state?: () => { disabled?: boolean; reasonKey?: string };
  choose?: (files: File[] | null) => unknown;
};
type StudioStoryboardShot = { sourceLabel?: string; putBack?: StudioPutBack | null };
type StudioCopyButton = HTMLButtonElement & { copiedTimer?: number };
type StudioGlobalHost = typeof globalThis & { t?: (key: string) => string };
let referenceDataUrl = "";
let referenceName = "";
let wiredWindow: HTMLElement | null = null;
let activeRequest: AbortController | null = null;
// Set when a storyboard shot opened the studio (「精修这一镜…」): where the
// idea came from, and the way back for the picture the writer generates.
let storyboardShot: StudioStoryboardShot | null = null;
// What the action row shows. It starts as the markup did: Cancel and the way
// back hidden, nothing greyed, until the window says otherwise.
let busyNow = false;
let putBackState = { hidden: true, disabled: false, reason: "" };

function $(id: string): HTMLElement | null {
  return document.getElementById(id);
}

function studioPart(selector: string): HTMLElement | null {
  return document.querySelector(`[data-window="imagePromptStudio"] ${selector}`);
}

function tr(key: string, fallback: string): string {
  return typeof window.AISystem6I18n?.t === "function" ? window.AISystem6I18n.t(key) : fallback;
}

function setStatus(key: string, fallback: string): void {
  const el = $("ips-status");
  if (el) el.textContent = tr(key, fallback);
}

function radios(name: string): HTMLInputElement[] {
  return [
    ...document.querySelectorAll(`[data-window="imagePromptStudio"] input[name="${name}"]`),
  ] as HTMLInputElement[];
}

function selectedValue(name: string, fallback: string): string {
  return radios(name).find((input) => input.checked)?.value || fallback;
}

function selectValue(name: string, value: string): void {
  const input = radios(name).find((candidate) => candidate.value === value);
  if (input) input.checked = true;
  syncPlate();
}

function canUseReferenceImage() {
  // The cloud reads reference images now: fetchModelPayload sends any payload
  // that carries an image to the DeepSeek vision model, whatever the picker
  // shows. Only a local model with no vision blocks the path.
  return currentModelSupportsImageInputs();
}

function chooseReference(): void {
  openTransientFilePicker({
    accept: CLIO_IMAGE_ACCEPT,
    onSelect: attachReference,
  });
}

function removeReference(): void {
  clearReference();
  setStatus("ips_ref_removed", "Reference image removed.");
}

// The well is the only place the attachment exists on screen: before it, a
// picked image left one status line behind and no way to take it back, and a
// text-only model explained itself in a title tooltip that touch never shows.
function syncReferenceWell() {
  const well = $("ips-well");
  if (!well) return;
  const available = canUseReferenceImage();
  const attached = available && Boolean(referenceDataUrl);
  well.classList.toggle("is-unavailable", !available);
  well.classList.toggle("is-attached", attached);
  // The file name is not a translation, so the key comes off while it shows;
  // otherwise the next language sweep would write the hint back over it.
  const hintKey = available ? "ips_ref_drop" : "ips_ref_unavailable_cloud";
  drawInto(
    well,
    "ips-well",
    h(IpsWellView, {
      attached,
      dataUrl: referenceDataUrl,
      hintKey,
      text: attached
        ? referenceName
        : tr(hintKey, available ? "Drop an image here, or" : "Reference images need a vision model."),
      onChoose: chooseReference,
      onRemove: removeReference,
    }),
  );
  well.dataset.dropLabel = tr("ips_ref_drop_here", "Drop to attach");
  const choose = $("ips-ref") as HTMLButtonElement | null;
  if (choose) {
    // With no vision model the picker is greyed, so it carries the same one
    // reason the well's own copy states.
    if (typeof markGrayAffordance === "function") {
      markGrayAffordance(choose, !available, "ips_ref_unavailable_cloud");
    } else {
      choose.disabled = !available;
      if (!available) choose.dataset.balloonHelpDisabled = "ips_ref_unavailable_cloud";
      else delete choose.dataset.balloonHelpDisabled;
    }
  }
  syncPlate();
}

function updateReferenceImageAvailability() {
  if (!canUseReferenceImage() && referenceDataUrl) {
    clearReference();
    setStatus("ips_ref_unavailable_cloud", "Reference images need a vision model.");
  }
  syncReferenceWell();
}

function clearReference() {
  referenceDataUrl = "";
  referenceName = "";
  syncReferenceWell();
}

async function attachReference(files: unknown): Promise<void> {
  const entry = (clioVisionImageFilesFromList(files) as Array<{ file: File }>)[0];
  if (!entry || entry.file.size > CLIO_IMAGE_MAX_SOURCE_BYTES) {
    clearReference();
    setStatus("ips_ref_error", "Could not read that image.");
    return;
  }
  try {
    const prepared = await prepareClioImageInline(entry.file, { detail: "low" });
    referenceDataUrl = prepared.inlineDataUrl;
    referenceName = String(entry.file.name || "");
    syncReferenceWell();
    setStatus("ips_ref_ready", "Reference image attached.");
  } catch {
    clearReference();
    setStatus("ips_ref_error", "Could not read that image.");
  }
}

// The plate is the frame the prompt is headed for: the chosen shape, where
// the overlay title sits, whether a reference rides along. It holds a dot
// pattern and never a picture, because this window never makes one.
function syncPlate() {
  const wrap = studioPart(".ips-plate-wrap");
  if (!wrap) return;
  const aspect = selectedValue("ips-aspect", "16:9");
  const title = (($("ips-title") as HTMLInputElement | null)?.value || "").trim();
  const style = selectedValue("ips-style", "default");
  const parts = [aspect, tr(`ips_style_${style}`, style)];
  if (referenceDataUrl) parts.push(tr("ips_plate_with_ref", "with reference"));
  drawInto(
    wrap,
    "ips-plate",
    h(IpsPlateView, { aspect, title, hasReference: Boolean(referenceDataUrl), note: parts.join(" · ") }),
  );
}

function readHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY) : [];
  } catch {
    return [];
  }
}

function saveHistory(entry: StudioHistoryEntry): void {
  const next = [entry, ...readHistory()].slice(0, MAX_HISTORY);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    /* noop */
  }
}

function historyTime(at: number): string {
  const locale = typeof currentLanguage === "string" && currentLanguage === "zh" ? "zh-CN" : "en-US";
  return ipsHistoryTime(at, locale);
}

// An entry written before the prompts were kept carries only the idea and
// the aspect; bringing it back fills in what it has and leaves the prompts
// alone rather than blanking them.
function restoreHistory(item: StudioHistoryEntry): void {
  const idea = $("ips-idea") as HTMLTextAreaElement | null;
  if (idea) idea.value = String(item.idea || "");
  const title = $("ips-title") as HTMLInputElement | null;
  if (title && typeof item.title === "string") title.value = item.title;
  if (ASPECTS.includes(item.aspect as string)) selectValue("ips-aspect", item.aspect as string);
  if (item.style === "default" || item.style === "photographic") selectValue("ips-style", item.style as string);
  if (item.gptImage || item.universal) {
    setOutputs(item.gptImage, item.universal);
    setStatus("ips_history_restored", "Brought back that idea and its two prompts.");
  } else {
    setStatus(
      "ips_history_restored_idea",
      "Brought back that idea. It was saved before prompts were kept, so write it again.",
    );
  }
  syncPlate();
}

function renderHistory() {
  const list = $("ips-history");
  if (!list) return;
  const items = readHistory();
  const count = $("ips-history-count");
  if (count) drawInto(count, "ips-history-count", items.length ? `(${items.length})` : null);
  const rows = items.map((item) => ({
    idea: String(item.idea || "").slice(0, 120) || "…",
    title: String(item.idea || ""),
    ratio: ASPECTS.includes(item.aspect) ? item.aspect : "16:9",
    time: historyTime(item.at),
    onRestore: () => restoreHistory(item),
  }));
  drawInto(
    list,
    "ips-history",
    h(IpsHistoryView, { rows, emptyText: items.length ? "" : tr("ips_history_empty", "No saved prompts yet.") }),
  );
}

function renderUniversal(value: unknown): void {
  const view = $("ips-universal-view");
  if (!view) return;
  drawInto(view, "ips-universal", h(IpsUniversalView, { rows: ipsUniversalRows(value) }));
}

function setOutputs(gptImage: unknown, universal: unknown): void {
  const gpt = $("ips-gpt-out") as HTMLTextAreaElement | null;
  if (gpt) gpt.value = String(gptImage || "");
  const raw = $("ips-universal-out") as HTMLTextAreaElement | null;
  if (raw) raw.value = String(universal || "");
  renderUniversal(universal);
  syncOutputState();
}

// Until a prompt exists the group shows the plate and one line saying so.
// Two empty boxes that look exactly like the fields beside them do not read
// as "here is what you got back" - they read as more form.
function syncOutputState() {
  const group = document.querySelector('[data-window="imagePromptStudio"] .ips-outputs-group');
  if (!group) return;
  const values = {
    gpt: (($("ips-gpt-out") as HTMLTextAreaElement | null)?.value || "").trim(),
    universal: (($("ips-universal-out") as HTMLTextAreaElement | null)?.value || "").trim(),
  };
  group.classList.toggle("is-filled", Boolean(values.gpt || values.universal));
  const gptBlock = $("ips-gpt-block");
  if (gptBlock) gptBlock.hidden = !values.gpt;
  const universalBlock = $("ips-universal-block");
  if (universalBlock) universalBlock.hidden = !values.universal;
}

// The action row: SideAsk, the way back, Cancel and Write Prompt. What it
// shows is busyNow and putBackState; the window changes those and draws again.
function drawActions(): void {
  const row = studioPart(".ips-actions");
  if (!row) return;
  drawInto(
    row,
    "ips-actions",
    h(IpsActionsView, {
      busy: busyNow,
      putBackHidden: putBackState.hidden,
      putBackDisabled: putBackState.disabled,
      putBackReason: putBackState.reason,
      onSideAsk: openSideAsk,
      onPutBack: putBackPicture,
      onCancel: cancelGenerate,
      onGenerate: generate,
    }),
  );
}

function setBusy(busy: boolean): void {
  busyNow = busy;
  drawActions();
  const group = document.querySelector('[data-window="imagePromptStudio"] .ips-outputs-group');
  group?.classList.toggle("is-busy", busy);
}

function cancelGenerate() {
  activeRequest?.abort();
}

// --- from a storyboard shot ------------------------------------------------
// The idea arrives written by the storyboard (a pure function there owns
// it); the studio only shows where it came from and offers the way back.
// Writing the prompt, copying it and generating elsewhere work as always:
// this window never makes a picture.

function syncStoryboardShot() {
  const source = $("ips-source");
  if (source) {
    source.hidden = !storyboardShot;
    drawInto(source, "ips-source", storyboardShot?.sourceLabel || null);
  }
  if (!$("ips-put-back")) return;
  const state = storyboardShot?.putBack?.state?.() || { disabled: true, reasonKey: "" };
  putBackState = {
    hidden: !storyboardShot,
    disabled: Boolean(state.disabled),
    reason: state.disabled && state.reasonKey ? state.reasonKey : "",
  };
  drawActions();
  // The tooltip is written here, not drawn: Preact takes a title off by
  // setting it to "", which leaves an empty title attribute behind.
  const putBack = $("ips-put-back") as HTMLButtonElement;
  if (state.disabled && state.reasonKey) {
    putBack.title = tr(state.reasonKey, "");
  } else {
    putBack.removeAttribute("title");
  }
}

function prefill({ idea = "", aspect = "16:9", sourceLabel = "", putBack = null } = {}) {
  render();
  const ideaField = $("ips-idea") as HTMLTextAreaElement | null;
  if (ideaField) ideaField.value = String(idea || "");
  if (ASPECTS.includes(aspect)) selectValue("ips-aspect", aspect);
  storyboardShot = { sourceLabel: String(sourceLabel || ""), putBack };
  syncStoryboardShot();
  syncPlate();
}

function putBackPicture() {
  syncStoryboardShot();
  const state = storyboardShot?.putBack?.state?.();
  if (!storyboardShot || state?.disabled) {
    if (state?.reasonKey) setStatus(state.reasonKey, "");
    return;
  }
  openTransientFilePicker({
    accept: CLIO_IMAGE_ACCEPT,
    onSelect: (files) => storyboardShot?.putBack?.choose?.(files),
  });
}

function setStatusText(text: unknown): void {
  const el = $("ips-status");
  if (el) el.textContent = String(text || "");
}

async function generate() {
  if (activeRequest) return;
  const idea = (($("ips-idea") as HTMLTextAreaElement).value || "").trim();
  if (!idea) {
    setStatus("ips_empty", "Describe an idea first.");
    $("ips-idea")?.focus();
    return;
  }
  if (typeof fetchModelPayload !== "function" || !window.AISystem6ImagePromptRuntime) {
    setStatus("ips_unavailable", "No model available.");
    return;
  }

  const aspect = selectedValue("ips-aspect", "16:9");
  const style = selectedValue("ips-style", "default");
  const title = (($("ips-title") as HTMLInputElement).value || "").trim();
  const messages = window.AISystem6ImagePromptRuntime.buildImagePromptMessages({ idea, title, aspect, style });
  const user = messages.find((message) => message.role === "user");
  if (user && referenceDataUrl) {
    if (!canUseReferenceImage()) {
      clearReference();
      setStatus("ips_ref_unavailable_cloud", "Reference images need a vision model.");
    } else {
      user.content = [
        { type: "text", text: user.content },
        { type: "image_url", image_url: { url: referenceDataUrl, detail: "low" } },
      ];
    }
  }

  // A request of its own, not the shared long-task controller: nothing in
  // this window starts a long task, so getLongTaskSignal() had been handing
  // the model call an undefined signal and Cancel had nothing to stop.
  const request = new AbortController();
  activeRequest = request;
  setStatus("ips_generating", "Writing prompt…");
  setBusy(true);
  try {
    const modelResult = await sendLocalModelTask({
      payload: {
        model: typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : undefined,
        messages,
        temperature: 0.7,
        max_tokens: 1800,
        stream: false,
        ai_system6_task_kind: "image-prompt",
      },
      signal: request.signal,
      taskKind: "image-prompt",
      streamPreference: "json",
    });
    const content = String(modelResult?.text || "").trim();
    // "lmstudio_bad_response: ..." is the codebase's shared shape for "the
    // model answered but not usefully" - explainStatusError/friendlyErrorDetail
    // already turn that code into a localized, actionable note in the catch
    // below, in whichever language the UI is running.
    if (!content) throw new Error("lmstudio_bad_response: model returned an empty response");
    const parsedResult = window.AISystem6ImagePromptRuntime.parseImagePromptResult(content);
    if (!parsedResult.gptImage && !parsedResult.universal) {
      throw new Error("lmstudio_bad_response: could not parse the generated prompt");
    }
    setOutputs(parsedResult.gptImage, parsedResult.universal);
    saveHistory({
      idea,
      title,
      aspect,
      style,
      gptImage: parsedResult.gptImage,
      universal: parsedResult.universal,
      at: Date.now(),
    });
    renderHistory();
    setStatus("ips_done", "Prompt ready — copy it.");
  } catch (error) {
    // A failed or cancelled run leaves the previous prompts where they were:
    // they are only replaced by a run that succeeded.
    if (request.signal.aborted || (error as { name?: unknown })?.name === "AbortError") {
      setStatus("ips_cancelled", "Stopped. The previous prompts are unchanged.");
    } else {
      console.error("Image Prompt Studio: prompt writing failed", error);
      const detail = typeof friendlyErrorDetail === "function" ? friendlyErrorDetail(error) : "";
      const el = $("ips-status");
      if (el) el.textContent = [tr("ips_error", "Prompt writing failed."), detail].filter(Boolean).join(" ");
    }
  } finally {
    activeRequest = null;
    setBusy(false);
  }
}

// The confirmation lands on the button the eye is already on, and the status
// bar says it too for anyone listening rather than looking.
async function copy(button: StudioCopyButton, id: string): Promise<void> {
  const value = (($(id) as HTMLTextAreaElement | null)?.value || "").trim();
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    setStatus("ips_copied", "Copied.");
    clearTimeout(button.copiedTimer);
    button.textContent = tr("ips_copied_button", "Copied");
    button.copiedTimer = setTimeout(() => {
      button.textContent = tr("ips_copy", "Copy");
    }, COPIED_LABEL_MS);
  } catch {
    setStatus("ips_copy_failed", "Copy failed.");
  }
}

function wireReferenceImage() {
  const well = $("ips-well");
  if (!well) return;
  const hasFiles = (event: DragEvent) => [...(event.dataTransfer?.types || [])].includes("Files");
  well.addEventListener("dragover", (event: DragEvent) => {
    if (!hasFiles(event) || !canUseReferenceImage()) return;
    event.preventDefault();
    well.classList.add("is-dragging");
  });
  well.addEventListener("dragleave", () => well.classList.remove("is-dragging"));
  well.addEventListener("drop", (event: DragEvent) => {
    well.classList.remove("is-dragging");
    if (!hasFiles(event) || !canUseReferenceImage()) return;
    event.preventDefault();
    attachReference((event.dataTransfer as DataTransfer).files);
  });
}

function buildStudioWindow(): HTMLElement {
  const existing = document.querySelector('[data-window="imagePromptStudio"]') as HTMLElement | null;
  if (existing) return existing;
  const studio = window.AISystem6ApplicationShell?.createWindow?.({
    windowName: "imagePromptStudio",
    windowClass: "image-prompt-studio-window",
    labelledBy: "image-prompt-studio-title",
    titleKey: "image_prompt_studio_title",
    title: "Image Prompt Studio",
    statusClass: "ips-status-bar",
    statusHtml: '<span id="ips-status" role="status" aria-live="polite" data-i18n="ips_ready">Ready.</span>',
    paneClass: "ips-pane",
    // The empty containers are the window's slots (view.tsx): the ratios, the
    // styles, the reference well, the plate, the action row, the universal
    // list and the history. render() draws them before anything reads them.
    paneHtml: [
      // Two halves in the order the writer uses them: the brief on the left,
      // what comes back on the right, one rule between. Position says which
      // half is which, so neither needs a framed box to say it; the legends
      // stay for screen readers and the language sweep.
      '<div class="ips-body">',
      '<section class="ips-brief ips-group" aria-labelledby="ips-legend-input">',
      '<h2 class="ips-legend" id="ips-legend-input" data-i18n="ips_group_input">What you want</h2>',
      '<p class="hint ips-source" id="ips-source" hidden></p>',
      '<label class="ips-control"><span class="ips-label" data-i18n="ips_idea">Idea</span><textarea id="ips-idea" rows="5" data-i18n-placeholder="ips_idea_hint" data-balloon-help="balloon_ips_idea" placeholder="e.g. calm tech blue, cinematic..."></textarea></label>',
      '<label class="ips-control"><span class="ips-label" data-i18n="ips_title">Title / overlay text (optional)</span><input type="text" id="ips-title" data-balloon-help="balloon_ips_title"></label>',
      // The choice shows its shape: each ratio is drawn, and the native radio
      // group underneath gives arrow keys and one tab stop for free.
      '<fieldset class="ips-choice" data-balloon-help="balloon_ips_aspect"><legend class="ips-label" data-i18n="ips_aspect">Aspect ratio</legend>',
      '<div class="ips-aspects"></div>',
      "</fieldset>",
      '<fieldset class="ips-choice" data-balloon-help="balloon_ips_style"><legend class="ips-label" data-i18n="ips_style">Style</legend>',
      '<div class="ips-radios"></div>',
      "</fieldset>",
      '<div class="ips-control"><span class="ips-label" data-i18n="ips_ref_label">Reference image</span>',
      '<div class="ips-well drop-target" id="ips-well" data-balloon-help="balloon_ips_ref" data-drop-label="Drop to attach"></div>',
      "</div>",
      // The verb ends the half it acts on, right-aligned with the default
      // button last. SideAsk opens another window rather than producing a
      // prompt, so it sits at the far left of the same row.
      '<div class="button-row ips-actions"></div>',
      "</section>",
      '<section class="ips-proof ips-group ips-outputs-group" aria-labelledby="ips-legend-output">',
      '<h2 class="ips-legend" id="ips-legend-output" data-i18n="ips_group_output">The prompts</h2>',
      '<figure class="ips-plate-wrap"></figure>',
      '<p class="ips-empty" data-i18n="ips_output_empty">Write an idea and press Write Prompt; the two prompts appear here.</p>',
      '<p class="ips-busy-note" data-i18n="ips_generating">Writing prompt…</p>',
      '<div class="ips-outputs">',
      '<div class="ips-output" id="ips-gpt-block">',
      '<div class="ips-output-head"><span class="ips-label" id="ips-gpt-label" data-i18n="ips_gpt_label">GPT-Image</span><span class="ips-output-kind" data-i18n="ips_gpt_kind">one paragraph</span><button class="btn" type="button" id="ips-copy-gpt" data-i18n="ips_copy" data-balloon-help="balloon_ips_copy">Copy</button></div>',
      '<textarea id="ips-gpt-out" rows="6" readonly aria-labelledby="ips-gpt-label" data-balloon-help="balloon_ips_gpt_out"></textarea>',
      "</div>",
      '<div class="ips-output" id="ips-universal-block">',
      '<div class="ips-output-head"><span class="ips-label" id="ips-universal-label" data-i18n="ips_universal_label">Universal</span><span class="ips-output-kind" data-i18n="ips_universal_kind">by line</span><button class="btn" type="button" id="ips-copy-universal" data-i18n="ips_copy" data-balloon-help="balloon_ips_copy">Copy</button></div>',
      '<dl class="ips-universal-view" id="ips-universal-view" aria-labelledby="ips-universal-label" data-balloon-help="balloon_ips_universal_out"></dl>',
      // The raw text stays in a field: the copy button and SideAsk's context
      // both read it as a value, and the list above is only its display.
      '<textarea id="ips-universal-out" hidden readonly></textarea>',
      "</div>",
      "</div>",
      "</section>",
      "</div>",
      '<details class="ips-history-group" data-balloon-help="balloon_ips_history">',
      '<summary><span data-i18n="ips_history">Written before</span> <span id="ips-history-count"></span></summary>',
      '<ul id="ips-history" class="ips-history"></ul>',
      "</details>",
    ].join(""),
  });
  if (!studio) throw new TypeError("AISystem6ApplicationShell.createWindow is unavailable");
  return studio;
}

function render() {
  const win = buildStudioWindow();
  if (wiredWindow === win) {
    updateReferenceImageAvailability();
    syncStoryboardShot();
    return;
  }
  wiredWindow = win;
  const aspects = studioPart(".ips-aspects");
  if (aspects) drawInto(aspects, "ips-aspects", h(IpsAspectOptionsView, null));
  const styles = studioPart(".ips-radios");
  if (styles) drawInto(styles, "ips-styles", h(IpsStyleRadiosView, null));
  drawActions();
  // The storyboard may be saved while the studio is open.
  win.addEventListener("focusin", syncStoryboardShot);
  const copyGpt = $("ips-copy-gpt") as StudioCopyButton | null;
  copyGpt?.addEventListener("click", () => copy(copyGpt, "ips-gpt-out"));
  const copyUniversal = $("ips-copy-universal") as StudioCopyButton | null;
  copyUniversal?.addEventListener("click", () => copy(copyUniversal, "ips-universal-out"));
  $("ips-title")?.addEventListener("input", syncPlate);
  win.querySelectorAll('input[name="ips-aspect"], input[name="ips-style"]').forEach((input) => {
    input.addEventListener("change", syncPlate);
  });
  // Command-Return writes from either field, the way a default button answers
  // Return in a dialog; a plain Return in the idea still starts a new line.
  win.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && win.contains(event.target as Node)) {
      event.preventDefault();
      generate();
    } else if (event.key === "." && event.metaKey && activeRequest) {
      event.preventDefault();
      cancelGenerate();
    }
  });
  wireReferenceImage();
  renderHistory();
  syncOutputState();
  updateReferenceImageAvailability();
  // The window is built here, after boot's applyLanguage() has already run,
  // so its data-i18n attributes were never resolved and a Chinese session got
  // fourteen English labels whose Chinese values existed the whole time.
  // sideask-pad.js does the same thing at the end of its own render.
  if (typeof applyLanguage === "function") applyLanguage();
  syncPlate();
}

async function openSideAsk() {
  if (typeof arrangeWindowAssistantSplit !== "function") {
    setStatus("ips_unavailable", "SideAsk is unavailable.");
    return;
  }
  setStatus("ips_sideask_opening", "Opening SideAsk…");
  try {
    const paired = await arrangeWindowAssistantSplit("imagePromptStudio");
    if (!paired) {
      // lane-errors: this used to say "No model available." (ips_unavailable)
      // regardless of the real reason arrangeWindowAssistantSplit declined -
      // a claim that was often false. ips_sideask_failed names what actually
      // happened (SideAsk did not open) instead of guessing why.
      setStatus("ips_sideask_failed", "SideAsk could not open. Try again, or open ClioTalk from Applications instead.");
    }
  } catch (error) {
    console.error("Image Prompt Studio: SideAsk open failed", error);
    setStatus("ips_sideask_failed", "SideAsk could not open. Try again, or open ClioTalk from Applications instead.");
  }
}

export function installImagePromptStudioModule(): void {
  window.AISystem6ImagePromptStudio = Object.freeze({ render, prefill, setStatusText });

  window.AISystem6Runtime?.registerApplication({
    id: "imagePromptStudio",
    windowName: "imagePromptStudio",
    mount: render,
    restore: render,
    commands: {
      "open-image-prompt-studio": {
        handler: () => window.AISystem6WindowManager.openWindow("imagePromptStudio"),
        isAvailable: () => true,
      },
    },
  });
  window.AISystem6ImagePromptStudioLoaded = true;
}
