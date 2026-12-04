import { h } from "preact";
import { activeProjectId, cloudConfig, cloudCredentialReady, currentLanguage, getLocalModelRequestName, initSystemSelectControls, modelInput } from "../../../../app.ts";
import { fetchModelPayload, modelReadyForRequests } from "../../../core/chat-messages.ts";
import { tr, withMarkdownModelMessages } from "../../../core/config.ts";
import { serviceErrorDetail } from "../../../core/strings.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import { contentHash } from "../../../features/documents-chat.ts";
import { holdForComposition } from "../../composition.ts";
import { releaseSlot } from "../../slot.ts";
import { drawAfresh } from "../quick-draft-editor/paper.ts";
import { QUICK_DRAFT_LISTEN_RATES, quickDraftPartnerNoteRowMarkup } from "./model.ts";
import { type FindingAction, FindingsView, FixDiffView, ListenEmptyView, ListenView } from "./view.tsx";

// The desk declares window.AISystem6ListenBeats with an open member index;
// these are the members this window calls (app/core/listen-beats.ts).
interface ListenBeatsApi {
  segmentListenBeats(body?: string): QuickDraftListenBeat[];
  listenBeatForOffset(beats?: QuickDraftListenBeat[], offset?: number): QuickDraftListenBeat | null;
  buildListenSrt(beats?: QuickDraftListenBeat[], options?: { rate?: number }): string;
}
function listenBeatsApi(): (Window["AISystem6ListenBeats"] & ListenBeatsApi) | undefined {
  return window.AISystem6ListenBeats as Window["AISystem6ListenBeats"] & ListenBeatsApi;
}

// Cross-realm errors — the boot VM's, a worker's — are not `instanceof Error`,
// so the abort contract is about the name, not the class.
const isAbortErrorName = (error: unknown): boolean =>
  !!error && typeof error === "object" && Reflect.get(error, "name") === "AbortError";
let quickDraftListenBeatStartedAt = 0;
// @ts-check
// Quick Draft 听稿 (Listen) — the fourth display mode plus the inline
// listening-risk findings.
//
// The listen view is a teleprompter over the raw body: listen beats from
// app/core/listen-beats.js, one speechSynthesis utterance per beat. State and
// highlight change only from utterance onstart, and the queue advances only
// from onend, so the UI never claims sound that is not sounding. Pause is
// cancel-plus-remembered-beat and resume restarts the beat: Chrome's
// pause/resume is unreliable and zh boundary events never fire.
//
// Findings (from the ELI5 review or from "lost me here" marks) are temporary
// AI output: they live in module state with a body fingerprint, never in the
// workspace record. Jump and fix re-locate the quote at click time through
// findListenQuoteRange and refuse when it cannot be found — never guess a
// position.
interface QuickDraftListenFindingRow {
  kind: "review" | "lost" | "partner" | "partner-note" | "spoken";
  quote: string;
  type?: string;
  why?: string;
  change?: string;
  beatIndex?: number;
  spoken?: string;
}
interface QuickDraftVisualCue {
  quote: string;
  narration: boolean;
  visual: boolean;
}
interface QuickDraftPendingFix {
  findingIndex: number;
  projectId: string;
  start: number;
  end: number;
  original: string;
  candidate: string;
  reason?: string;
  receiptId?: string;
}
interface QuickDraftListenState {
  projectId: string;
  fingerprint: string;
  beats: QuickDraftListenBeat[];
  currentBeat: number;
  playing: boolean;
  rate: string;
  lostBeatIndexes: Set<number>;
  findings: QuickDraftListenFindingRow[];
  keep: string[];
  visualCues: QuickDraftVisualCue[];
  findingsFingerprint: string;
  pendingFix: QuickDraftPendingFix | null;
}
interface QuickDraftRehearseSession {
  recognition: DeskSpeechRecognition;
  buffer: string;
  active: boolean;
  beatsRead: number;
  rewordings: number;
}
interface QuickDraftPartnerListenSession {
  marks: number;
  note: string;
}
let quickDraftListenState: QuickDraftListenState | null = null;
let quickDraftListenSession = 0;
let quickDraftListenVoices: SpeechSynthesisVoice[] | null = null;
let quickDraftFindingsSection: HTMLElement | null = null;
function quickDraftListenSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function";
}
// The voice follows the DRAFT's script, not the UI language: a Chinese draft
// in an English UI still needs a zh voice, or synthesis skips the han
// characters near-instantly. Prefer on-device voices — a browser's "default"
// voice can be a remote endpoint that completes without producing any audio
// (observed on macOS Chrome), while localService voices really speak.
function quickDraftListenLang(sampleText = "") {
  if (/[㐀-鿿]/.test(sampleText)) return "zh";
  if (/[a-z]/i.test(sampleText)) return "en";
  return currentLanguage === "zh" ? "zh" : "en";
}
const QUICK_DRAFT_LISTEN_VOICE_KEY = "quickDraftListenVoice";
function quickDraftListenVoiceChoices(sampleText = ""): SpeechSynthesisVoice[] {
  const wanted = quickDraftListenLang(sampleText);
  // No speech engine (some browsers ship none): no voices, and the transport
  // renders disabled rather than the view throwing.
  if (!quickDraftListenSupported()) return [];
  const voices = quickDraftListenVoices || window.speechSynthesis.getVoices() || [];
  quickDraftListenVoices = voices;
  const inLanguage = voices.filter((voice) => voice.lang?.toLowerCase().startsWith(wanted));
  // On-device voices first; within each group keep the platform's order.
  return [...inLanguage.filter((voice) => voice.localService), ...inLanguage.filter((voice) => !voice.localService)];
}
function quickDraftListenVoice(sampleText = ""): SpeechSynthesisVoice | null {
  if (!quickDraftListenSupported()) return null;
  const choices = quickDraftListenVoiceChoices(sampleText);
  let saved = "";
  try {
    saved = localStorage.getItem(QUICK_DRAFT_LISTEN_VOICE_KEY) || "";
  } catch {
    /* storage off */
  }
  const chosen = saved && choices.find((voice) => voice.name === saved);
  if (chosen) return chosen;
  // The platform's mainline narrator voices read far better than the novelty
  // ones the list starts with (observed: Eddy vs Tingting on macOS).
  return (
    choices.find((voice) => /tingting|ting-ting|婷婷|siri/i.test(voice.name) && voice.localService) ||
    choices.find((voice) => voice.localService && voice.default) ||
    choices.find((voice) => voice.localService) ||
    choices[0] ||
    null
  );
}
function setQuickDraftListenVoice(name = ""): boolean {
  try {
    if (name) localStorage.setItem(QUICK_DRAFT_LISTEN_VOICE_KEY, name);
    else localStorage.removeItem(QUICK_DRAFT_LISTEN_VOICE_KEY);
    return true;
  } catch {
    /* storage off */
    return false;
  }
}
function quickDraftListenBody() {
  // The listen view reads the darkroom's subject: the developed document's
  // text when one is open, the draft's otherwise.
  return typeof window.AISystem6DraftDesk?.lightroomBodyText === "function"
    ? String(window.AISystem6DraftDesk.lightroomBodyText() || "")
    : String(window.refs.draft?.value || "");
}
function ensureQuickDraftListenState(): QuickDraftListenState {
  const body = quickDraftListenBody();
  const fingerprint = window.textComposeHash(body);
  if (
    quickDraftListenState &&
    quickDraftListenState.projectId === activeProjectId &&
    quickDraftListenState.fingerprint === fingerprint
  ) {
    return quickDraftListenState;
  }
  const beats = listenBeatsApi()?.segmentListenBeats(body) || [];
  const previous = quickDraftListenState;
  const nextState: QuickDraftListenState = {
    projectId: activeProjectId || "",
    fingerprint,
    beats,
    currentBeat: 0,
    playing: false,
    rate: previous?.rate || "1",
    lostBeatIndexes: new Set(),
    findings: previous && previous.projectId === activeProjectId ? previous.findings : [],
    keep: previous && previous.projectId === activeProjectId ? previous.keep || [] : [],
    // Visual-cue production notes anchor by quote, like findings, so they
    // survive a body edit and re-locate honestly at export time.
    visualCues: previous && previous.projectId === activeProjectId ? previous.visualCues || [] : [],
    findingsFingerprint: previous?.findingsFingerprint || "",
    pendingFix: null,
  };
  const caret = Number(window.refs.draft?.selectionStart) || 0;
  const startBeat = listenBeatsApi()?.listenBeatForOffset(beats, caret);
  if (startBeat) nextState.currentBeat = startBeat.index;
  quickDraftListenState = nextState;
  return nextState;
}
// --- rendering -------------------------------------------------------------
// refs is populated by collectRefs() long after this module loads, so the
// preview listeners attach lazily on first render, once, via a dataset flag.
function attachQuickDraftListenListeners() {
  const preview = window.refs.preview;
  if (!preview || preview.dataset.quickDraftListenWired === "true") return;
  preview.dataset.quickDraftListenWired = "true";
  preview.addEventListener("click", onQuickDraftListenClick);
  preview.addEventListener("keydown", onQuickDraftListenKeydown);
  preview.addEventListener("change", onQuickDraftListenChange);
}
function renderQuickDraftListenView() {
  if (!window.refs.preview) return;
  attachQuickDraftListenListeners();
  const state = ensureQuickDraftListenState();
  const supported = quickDraftListenSupported();
  if (!state.beats.length) {
    drawAfresh(window.refs.preview, "quickDraft:listen", h(ListenEmptyView, { message: tr("quick_draft_listen_empty") }));
    return;
  }
  const beats = state.beats.map((beat) => {
    const classes = ["draft-desk-listen-beat"];
    if (beat.index === state.currentBeat) classes.push("is-current");
    if (beat.index < state.currentBeat) classes.push("is-dim");
    if (state.lostBeatIndexes.has(beat.index)) classes.push("is-lost");
    return { index: beat.index, className: classes.join(" "), text: String(beat.text || "") };
  });
  const rates = QUICK_DRAFT_LISTEN_RATES.map((rate) => ({
    value: rate,
    label: `${rate}×`,
    selected: rate === state.rate,
  }));
  const sampleText = state.beats[0]?.text || "";
  const activeVoice = quickDraftListenVoice(sampleText);
  const voiceChoices = quickDraftListenVoiceChoices(sampleText);
  const shortCounts = new Map<string, number>();
  voiceChoices.forEach((voice) => {
    const short = voice.name.split(" (")[0] || voice.name;
    shortCounts.set(short, (shortCounts.get(short) || 0) + 1);
  });
  const voices = voiceChoices.map((voice) => {
    const short = voice.name.split(" (")[0] || voice.name;
    const label = (shortCounts.get(short) || 0) > 1 ? `${short} · ${voice.lang}` : short;
    return { value: String(voice.name), label: String(label || ""), selected: voice.name === activeVoice?.name };
  });
  drawAfresh(
    window.refs.preview,
    "quickDraft:listen",
    h(ListenView, {
      beats,
      supported: Boolean(supported),
      rehearseSupported: Boolean(quickDraftRehearseSupported()),
      backLabel: tr("quick_draft_listen_back"),
      toggleLabel: tr(state.playing ? "quick_draft_listen_pause" : "quick_draft_listen_play"),
      progressLabel: tr("quick_draft_listen_progress"),
      beatCount: state.beats.length,
      currentBeat: state.currentBeat,
      position: Math.round(((state.currentBeat + 1) / state.beats.length) * 100),
      rateLabel: tr("quick_draft_listen_rate"),
      rates,
      voiceLabel: tr("quick_draft_listen_voice"),
      voices,
      rehearseLabel: tr(quickDraftRehearse ? "quick_draft_listen_rehearse_stop" : "quick_draft_listen_rehearse"),
      lostLabel: tr("quick_draft_listen_mark_lost"),
    }),
  );
  if (!supported) window.setQuickDraftStatus(tr("quick_draft_listen_no_voice"));
  if (typeof initSystemSelectControls === "function") initSystemSelectControls();
}
function syncQuickDraftListenBeatUi() {
  const state = quickDraftListenState;
  if (!window.refs.preview || !state) return;
  window.refs.preview.querySelectorAll<HTMLElement>("[data-quick-draft-listen-beat]").forEach((element) => {
    const index = Number(element.getAttribute("data-quick-draft-listen-beat"));
    element.classList.toggle("is-current", index === state.currentBeat);
    element.classList.toggle("is-dim", index < state.currentBeat);
    element.classList.toggle("is-lost", state.lostBeatIndexes.has(index));
  });
  const toggle = window.refs.preview.querySelector("[data-quick-draft-listen-toggle]");
  if (toggle) toggle.textContent = tr(state.playing ? "quick_draft_listen_pause" : "quick_draft_listen_play");
  const rehearse = window.refs.preview.querySelector("[data-quick-draft-listen-rehearse]");
  if (rehearse) {
    rehearse.textContent = tr(quickDraftRehearse ? "quick_draft_listen_rehearse_stop" : "quick_draft_listen_rehearse");
    rehearse.classList.toggle("is-active", Boolean(quickDraftRehearse));
  }
  const progress = window.refs.preview.querySelector<HTMLElement>("[data-quick-draft-listen-progress]");
  if (progress) {
    progress.setAttribute("aria-valuenow", String(state.currentBeat + 1));
    progress.style.setProperty(
      "--system-track-position",
      `${Math.round(((state.currentBeat + 1) / state.beats.length) * 100)}%`,
    );
  }
  const current = window.refs.preview.querySelector(".draft-desk-listen-beat.is-current");
  current?.scrollIntoView({ block: "center", behavior: "auto" });
}
// --- playback --------------------------------------------------------------
function speakQuickDraftBeat(index: number) {
  const state = quickDraftListenState;
  if (!state || !quickDraftListenSupported()) return;
  const win =
    typeof window.AISystem6WindowManager?.getWindow === "function"
      ? window.AISystem6WindowManager.getWindow("quickDraft")
      : null;
  const windowGone = !win || win.classList.contains("is-hidden") || win.classList.contains("is-app-hidden");
  if (state.projectId !== activeProjectId || windowGone) {
    stopQuickDraftListen();
    return;
  }
  const beat = state.beats[index];
  if (!beat) {
    state.playing = false;
    syncQuickDraftListenBeatUi();
    window.setQuickDraftStatus(tr("quick_draft_listen_done"));
    return;
  }
  const session = quickDraftListenSession;
  const utterance = new SpeechSynthesisUtterance(beat.text);
  const voice = quickDraftListenVoice(beat.text);
  if (voice) utterance.voice = voice;
  utterance.lang = quickDraftListenLang(beat.text) === "zh" ? "zh-CN" : "en-US";
  utterance.rate = Number(state.rate) || 1;
  utterance.onstart = () => {
    if (session !== quickDraftListenSession) return;
    state.currentBeat = index;
    quickDraftListenBeatStartedAt = Date.now();
    syncQuickDraftListenBeatUi();
    window.setQuickDraftStatus(tr("quick_draft_listen_reading", index + 1, state.beats.length));
  };
  utterance.onend = () => {
    if (session !== quickDraftListenSession || !state.playing) return;
    speakQuickDraftBeat(index + 1);
  };
  utterance.onerror = () => {
    if (session !== quickDraftListenSession) return;
    state.playing = false;
    syncQuickDraftListenBeatUi();
    window.setQuickDraftStatus(tr("quick_draft_listen_no_voice"));
  };
  window.speechSynthesis.speak(utterance);
}
function playQuickDraftListen() {
  if (quickDraftRehearse) stopQuickDraftRehearse({ silent: true });
  if (!quickDraftListenSupported()) {
    window.setQuickDraftStatus(tr("quick_draft_listen_no_voice"));
    return false;
  }
  const state = ensureQuickDraftListenState();
  if (!state.beats.length) return false;
  quickDraftListenSession += 1;
  window.speechSynthesis.cancel();
  state.playing = true;
  syncQuickDraftListenBeatUi();
  speakQuickDraftBeat(Math.min(state.currentBeat, state.beats.length - 1));
  return true;
}
function pauseQuickDraftListen() {
  const state = quickDraftListenState;
  quickDraftListenSession += 1;
  if (quickDraftListenSupported()) window.speechSynthesis.cancel();
  if (!state) return;
  state.playing = false;
  syncQuickDraftListenBeatUi();
  window.setQuickDraftStatus(tr("quick_draft_listen_paused", state.currentBeat + 1));
}
function stopQuickDraftListen() {
  quickDraftListenSession += 1;
  if (quickDraftListenSupported()) window.speechSynthesis.cancel();
  if (quickDraftListenState) quickDraftListenState.playing = false;
  if (quickDraftRehearse) stopQuickDraftRehearse({ silent: true });
}
// While playing, back within the first two seconds means the previous beat;
// later it means "read this beat again". While paused it always steps back.
function stepQuickDraftListenBack() {
  const state = quickDraftListenState || ensureQuickDraftListenState();
  const withinBeat = Date.now() - quickDraftListenBeatStartedAt < 2000;
  if (!state.playing || withinBeat) state.currentBeat = Math.max(0, state.currentBeat - 1);
  if (state.playing) playQuickDraftListen();
  else syncQuickDraftListenBeatUi();
}
function seekQuickDraftListen(index: number) {
  const state = quickDraftListenState || ensureQuickDraftListenState();
  state.currentBeat = Math.max(0, Math.min(state.beats.length - 1, index));
  if (state.playing) playQuickDraftListen();
  else syncQuickDraftListenBeatUi();
}
function stepQuickDraftListenForward() {
  const state = quickDraftListenState || ensureQuickDraftListenState();
  seekQuickDraftListen(state.currentBeat + 1);
}
// 停止 is a full stop, not a bookmark: the audio ends and the prompter goes
// back to the top. Pause is the one that remembers its place.
function stopQuickDraftListenPlayback() {
  stopQuickDraftListen();
  const state = quickDraftListenState;
  if (state) state.currentBeat = 0;
  syncQuickDraftListenBeatUi();
  window.setQuickDraftStatus(tr("quick_draft_listen_stopped"));
  return true;
}
// --- rehearse (自己排练) ---------------------------------------------------
//
// The prompter follows the author's own voice: SpeechRecognition (the same
// surface Dictation already uses) transcribes while they read aloud, the
// current beat advances when its ending is heard, and a sentence they
// naturally said differently comes back as their OWN spoken version to adopt —
// never a grade, never a score, never a model rewrite.
let quickDraftRehearse: QuickDraftRehearseSession | null = null;
function quickDraftRehearseSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}
function normalizeSpokenText(text = "") {
  return String(text || "")
    .toLowerCase()
    .replace(/[\s，。、！？；：""''「」『』（）,.!?;:'"()\-—…·]/g, "");
}
function quickDraftBeatTail(beat: QuickDraftListenBeat) {
  const normalized = normalizeSpokenText(beat.text);
  const size = /[㐀-鿿]/.test(normalized) ? 4 : 8;
  return normalized.slice(-size);
}
function finishRehearsedBeat(state: QuickDraftListenState, beat: QuickDraftListenBeat, spokenRaw: string) {
  const spoken = String(spokenRaw || "").trim();
  const normalizedSpoken = normalizeSpokenText(spoken);
  const normalizedBeat = normalizeSpokenText(beat.text);
  const differs =
    normalizedSpoken &&
    normalizedSpoken !== normalizedBeat &&
    normalizedSpoken.length >= Math.floor(normalizedBeat.length / 2);
  if (quickDraftRehearse) quickDraftRehearse.beatsRead += 1;
  if (differs) {
    if (quickDraftRehearse) quickDraftRehearse.rewordings += 1;
    const wasEmpty = !state.findings.length;
    state.findings.push({ kind: "spoken", beatIndex: beat.index, quote: beat.text, spoken });
    if (wasEmpty) state.findingsFingerprint = state.fingerprint;
    renderQuickDraftFindings();
  }
}
function handleRehearseTranscript(finalChunk: string, interimChunk: string) {
  const state = quickDraftListenState;
  const session = quickDraftRehearse;
  if (!state || !session) return;
  const beat = state.beats[state.currentBeat];
  if (!beat) {
    stopQuickDraftRehearse();
    return;
  }
  if (finalChunk) session.buffer += finalChunk;
  const heard = normalizeSpokenText(session.buffer + (interimChunk || ""));
  const tail = quickDraftBeatTail(beat);
  if (!tail || !heard.includes(tail)) return;
  finishRehearsedBeat(state, beat, session.buffer);
  session.buffer = "";
  if (state.currentBeat >= state.beats.length - 1) {
    stopQuickDraftRehearse();
    return;
  }
  state.currentBeat += 1;
  syncQuickDraftListenBeatUi();
  window.setQuickDraftStatus(tr("quick_draft_listen_rehearsing", state.currentBeat + 1));
}
function startQuickDraftRehearse() {
  if (quickDraftRehearse) return stopQuickDraftRehearse();
  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognitionCtor) {
    window.setQuickDraftStatus(tr("quick_draft_listen_rehearse_no_mic"));
    return false;
  }
  pauseQuickDraftListen();
  const state = ensureQuickDraftListenState();
  if (!state.beats.length) return false;
  const recognition = new SpeechRecognitionCtor();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = quickDraftListenLang(state.beats[state.currentBeat]?.text || "") === "zh" ? "zh-CN" : "en-US";
  const session: QuickDraftRehearseSession = { recognition, buffer: "", active: true, beatsRead: 0, rewordings: 0 };
  quickDraftRehearse = session;
  recognition.onstart = () => {
    if (quickDraftRehearse !== session) return;
    syncQuickDraftListenBeatUi();
    window.setQuickDraftStatus(tr("quick_draft_listen_rehearsing", state.currentBeat + 1));
  };
  recognition.onresult = (event) => {
    if (quickDraftRehearse !== session) return;
    let finalChunk = "";
    let interimChunk = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const transcript = result?.[0]?.transcript || "";
      if (result?.isFinal) finalChunk += transcript;
      else interimChunk += transcript;
    }
    handleRehearseTranscript(finalChunk, interimChunk);
  };
  recognition.onerror = (event) => {
    if (quickDraftRehearse !== session) return;
    session.active = false;
    stopQuickDraftRehearse();
    window.setQuickDraftStatus(
      tr(
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "quick_draft_listen_rehearse_no_mic"
          : "quick_draft_listen_rehearse_stopped",
      ),
    );
  };
  recognition.onend = () => {
    if (quickDraftRehearse !== session || !session.active) return;
    // Chrome ends recognition after a silence; keep listening until the
    // author stops the rehearsal themselves.
    try {
      recognition.start();
    } catch {
      stopQuickDraftRehearse();
    }
  };
  try {
    recognition.start();
  } catch {
    quickDraftRehearse = null;
    window.setQuickDraftStatus(tr("quick_draft_listen_rehearse_no_mic"));
    return false;
  }
  syncQuickDraftListenBeatUi();
  return true;
}
// Ending a rehearsal reports what actually happened, in the author's favor:
// beats read, and how many of their own more natural phrasings were kept.
function stopQuickDraftRehearse({ silent = false }: { silent?: boolean } = {}) {
  const session = quickDraftRehearse;
  if (!session) return false;
  session.active = false;
  quickDraftRehearse = null;
  try {
    session.recognition.stop();
  } catch {
    /* already stopped */
  }
  syncQuickDraftListenBeatUi();
  if (!silent) {
    if (session.beatsRead > 0 && session.rewordings > 0) {
      window.setQuickDraftStatus(tr("quick_draft_listen_rehearse_summary", session.beatsRead, session.rewordings));
    } else if (session.beatsRead > 0) {
      window.setQuickDraftStatus(tr("quick_draft_listen_rehearse_summary_clean", session.beatsRead));
    } else {
      window.setQuickDraftStatus(tr("quick_draft_listen_rehearse_stopped"));
    }
  }
  return true;
}
function markQuickDraftListenLost() {
  const state = quickDraftListenState || ensureQuickDraftListenState();
  const beat = state.beats[state.currentBeat];
  if (!beat) return;
  // While a partner is listening, the mark is theirs — same button, same
  // beat, a different label on the row so the creator knows whose ear it was.
  const kind = quickDraftPartnerListen ? "partner" : "lost";
  state.lostBeatIndexes.add(beat.index);
  const already = state.findings.some((finding) => finding.kind === kind && finding.beatIndex === beat.index);
  if (!already) {
    const wasEmpty = !state.findings.length;
    state.findings.push({ kind, beatIndex: beat.index, quote: beat.text });
    if (wasEmpty) state.findingsFingerprint = state.fingerprint;
    if (quickDraftPartnerListen) quickDraftPartnerListen.marks += 1;
  }
  syncQuickDraftListenBeatUi();
  renderQuickDraftFindings();
  window.setQuickDraftStatus(tr("quick_draft_listen_marked", beat.index + 1));
}
// --- partner listen (伙伴听稿) ----------------------------------------------
//
// A partner listener is read-only, with exactly two inputs: the 「这里没跟上」
// mark and one short note. No names, no roles, no history of who said what
// about whom — the product never models the relationship. The session is a
// counter and a note field, nothing more, and it never touches the document.
let quickDraftPartnerListen: QuickDraftPartnerListenSession | null = null;
function togglePartnerListen() {
  if (quickDraftPartnerListen) return stopPartnerListen();
  if (quickDraftRehearse) stopQuickDraftRehearse({ silent: true });
  const state = ensureQuickDraftListenState();
  if (!state.beats.length) return false;
  quickDraftPartnerListen = { marks: 0, note: "" };
  renderQuickDraftFindings();
  window.setQuickDraftStatus(tr("quick_draft_listen_partner_on"));
  if (typeof updateMenuState === "function") updateMenuState();
  return true;
}
function stopPartnerListen() {
  const session = quickDraftPartnerListen;
  if (!session) return false;
  quickDraftPartnerListen = null;
  const note = String(session.note || "").trim();
  if (note) {
    const state = ensureQuickDraftListenState();
    const wasEmpty = !state.findings.length;
    state.findings.push({ kind: "partner-note", quote: note });
    if (wasEmpty) state.findingsFingerprint = state.fingerprint;
  }
  renderQuickDraftFindings();
  window.setQuickDraftStatus(tr("quick_draft_listen_partner_summary", session.marks));
  if (typeof updateMenuState === "function") updateMenuState();
  return true;
}
// --- findings --------------------------------------------------------------
function setQuickDraftFindings(findings: QuickDraftFinding[] = [], keep: string[] = []): number {
  const state = ensureQuickDraftListenState();
  const kept = state.findings.filter((finding) => finding.kind !== "review");
  state.findings = [
    ...findings.slice(0, 6).map((finding) => ({
      kind: "review" as const,
      type: String(finding.type || ""),
      quote: String(finding.quote || ""),
      why: String(finding.whyViewerGetsLost || ""),
      change: String(finding.minimumChange || ""),
    })),
    ...kept,
  ];
  state.keep = (Array.isArray(keep) ? keep : [])
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .slice(0, 3);
  state.findingsFingerprint = state.fingerprint;
  state.pendingFix = null;
  renderQuickDraftFindings();
  return state.findings.length;
}
function quickDraftFindingsHost() {
  if (quickDraftFindingsSection?.isConnected) return quickDraftFindingsSection;
  if (!window.refs.eli5Bar) return null;
  const section = document.createElement("section");
  section.className = "draft-desk-findings";
  section.setAttribute("data-quick-draft-findings", "");
  section.hidden = true;
  window.refs.eli5Bar.after(section);
  section.addEventListener("click", onQuickDraftFindingClick);
  section.addEventListener("change", onQuickDraftFindingChange);
  // Kept as typed: a redraw or a session ended without a change event would
  // otherwise drop the note. Composition is safe, the redraw is held meanwhile.
  section.addEventListener("input", onQuickDraftFindingChange);
  quickDraftFindingsSection = section;
  return section;
}
// The boot VM's element shims are plain objects, so `instanceof Element` is
// false there and such a guard switches a contract's path off. Ask for the
// behaviour the handlers use (closest) instead of the element's class.
function eventElement(target: EventTarget | null): Element | null {
  return target && typeof target === "object" && typeof Reflect.get(target, "closest") === "function"
    ? (target as Element)
    : null;
}
// The partner's one note is typed where the marks land; it becomes a row only
// when the session ends and the note is not empty.
function onQuickDraftFindingChange(event: Event) {
  const target = eventElement(event.target);
  const note = target?.closest<HTMLInputElement | HTMLTextAreaElement>("[data-quick-draft-partner-note]");
  if (note && quickDraftPartnerListen) quickDraftPartnerListen.note = String(note.value || "");
}
function quickDraftFindingTypeLabel(type = "") {
  const labels =
    (
      window.AISystem6ModelTaskRuntime as { eli5ReviewLabels?(language: string): Record<string, string> } | undefined
    )?.eli5ReviewLabels?.(currentLanguage) || {};
  return labels[type] || type;
}
function renderQuickDraftFindings() {
  const host = quickDraftFindingsHost();
  if (!host) return;
  // The partner note composing in the list keeps its field (template §4).
  if (holdForComposition(host, renderQuickDraftFindings)) return;
  const state = quickDraftListenState;
  const hasContent =
    state &&
    state.projectId === activeProjectId &&
    (state.findings.length || (state.keep || []).length || quickDraftPartnerListen);
  if (!hasContent) {
    host.hidden = true;
    // Emptied by the DOM first, outside any Preact render (paper.ts says why).
    host.replaceChildren();
    releaseSlot(host);
    return;
  }
  const stale = state.findingsFingerprint !== window.textComposeHash(quickDraftListenBody());
  const action = (attribute: string, index: number, key: string, primary = false): FindingAction => ({
    attribute,
    value: String(index),
    label: tr(key),
    primary,
  });
  const rows = state.findings.map((finding, index) => {
    const label =
      finding.kind === "lost"
        ? tr("quick_draft_finding_lost_label")
        : finding.kind === "partner"
          ? tr("quick_draft_finding_partner_label")
          : finding.kind === "partner-note"
            ? tr("quick_draft_finding_partner_note_label")
            : finding.kind === "spoken"
              ? tr("quick_draft_finding_spoken_label")
              : quickDraftFindingTypeLabel(finding.type || "");
    // When audio alone fails, a rewrite is sometimes the wrong instruction:
    // the honest exits are more narration, an on-screen visual cue, or both.
    // They record a production note for the storyboard and never touch the text.
    const visualExits: FindingAction[] =
      finding.kind === "review" && finding.type === "visual-dependence"
        ? (
            [
              ["narration", "quick_draft_finding_visual_narration"],
              ["visual", "quick_draft_finding_visual_cue"],
              ["both", "quick_draft_finding_visual_both"],
            ] as const
          ).map(([exit, key]) => ({
            attribute: "data-quick-draft-visual-exit",
            value: exit,
            label: tr(key),
            visualIndex: String(index),
          }))
        : [];
    const actions: FindingAction[] =
      finding.kind === "partner-note"
        ? [action("data-quick-draft-finding-keep", index, "quick_draft_finding_keep")]
        : finding.kind === "spoken"
          ? [
              action("data-quick-draft-spoken-adopt", index, "quick_draft_finding_use_spoken", true),
              action("data-quick-draft-finding-jump", index, "quick_draft_finding_jump"),
              action("data-quick-draft-finding-keep", index, "quick_draft_finding_keep"),
            ]
          : [
              ...visualExits,
              action("data-quick-draft-finding-jump", index, "quick_draft_finding_jump"),
              action("data-quick-draft-finding-fix", index, "quick_draft_finding_fix"),
              action("data-quick-draft-finding-keep", index, "quick_draft_finding_keep"),
            ];
    return {
      index,
      label: String(label || ""),
      quote: String(finding.quote || ""),
      spoken: finding.kind === "spoken" ? String(finding.spoken || "") : null,
      why: finding.kind === "review" && finding.why ? String(finding.why) : "",
      change: finding.kind === "review" && finding.change ? String(finding.change) : "",
      actions,
    };
  });
  // Grounded encouragement first: the review's own "worth keeping" moves.
  drawAfresh(
    host,
    "quickDraft:findings",
    h(FindingsView, {
      title: tr("quick_draft_findings_title"),
      praiseLabel: tr("quick_draft_chip_praise"),
      staleNote: stale ? tr("quick_draft_findings_stale") : "",
      keepLabel: tr("quick_draft_finding_keep_label"),
      keep: (state.keep || []).map((item) => String(item || "")),
      rows,
    }),
  );
  // While the partner listens, their one note is typed here; it becomes a row
  // only when the session ends and the note says something. The field is a
  // typing surface (template §4): string markup, never Preact's, put at the end
  // of the list this drawing made.
  if (quickDraftPartnerListen) {
    host.querySelector(".draft-desk-finding-list")?.insertAdjacentHTML(
      "beforeend",
      quickDraftPartnerNoteRowMarkup({
        label: tr("quick_draft_finding_partner_note_label"),
        hint: tr("quick_draft_listen_partner_note_hint"),
        note: String(quickDraftPartnerListen.note || ""),
      }),
    );
  }
  host.hidden = false;
}
function locateQuickDraftFinding(finding: QuickDraftListenFindingRow) {
  return listenBeatsApi()?.findListenQuoteRange(quickDraftListenBody(), finding.quote) || null;
}
function jumpToQuickDraftFinding(index: number) {
  const state = quickDraftListenState;
  const finding = state?.findings[index];
  if (!finding) return false;
  const range = locateQuickDraftFinding(finding);
  if (!range) {
    window.setQuickDraftStatus(tr("quick_draft_finding_jump_missing"));
    return false;
  }
  if (currentQuickDraftDisplayMode() === "listen") {
    const beats = ensureQuickDraftListenState().beats;
    const beat = listenBeatsApi()?.listenBeatForOffset(beats, range.start);
    if (beat) seekQuickDraftListen(beat.index);
    return true;
  }
  if (currentQuickDraftDisplayMode() !== "body") leaveQuickDraftPreview();
  if (!window.refs.draft) return false;
  window.refs.draft.focus();
  window.refs.draft.selectionStart = range.start;
  window.refs.draft.selectionEnd = range.end;
  return true;
}
// A visual-cue exit resolves the finding without a rewrite: the beat gets a
// production note (add narration, add an on-screen cue, or both) that the
// storyboard will carry. The note anchors by quote and re-locates at export —
// an unlocatable beat refuses here rather than guessing.
function noteVisualCueExit(index: number, exit: "narration" | "visual" | "both" = "visual") {
  const state = quickDraftListenState;
  const finding = state?.findings[index];
  if (!state || !finding) return false;
  const located = quickDraftFixBeat(finding);
  if (!located) {
    window.setQuickDraftStatus(tr("quick_draft_finding_jump_missing"));
    return false;
  }
  state.visualCues.push({
    quote: located.beat.text,
    narration: exit === "narration" || exit === "both",
    visual: exit === "visual" || exit === "both",
  });
  dismissQuickDraftFinding(index);
  window.setQuickDraftStatus(tr("quick_draft_visual_cue_noted", located.beat.index + 1));
  return true;
}
function dismissQuickDraftFinding(index: number) {
  const state = quickDraftListenState;
  if (!state) return;
  const [removed] = state.findings.splice(index, 1);
  if ((removed?.kind === "lost" || removed?.kind === "partner") && removed.beatIndex !== undefined) {
    state.lostBeatIndexes.delete(removed.beatIndex);
  }
  state.pendingFix = null;
  renderQuickDraftFindings();
  syncQuickDraftListenBeatUi();
}
// --- fix one spot ----------------------------------------------------------
function quickDraftBeatLineSpan(body: string, beat: QuickDraftListenBeat) {
  let line = 1;
  for (let i = 0; i < beat.start; i += 1) if (body[i] === "\n") line += 1;
  let end = line;
  for (const ch of beat.text) if (ch === "\n") end += 1;
  return { start: line, end };
}
function quickDraftFixBeat(finding: QuickDraftListenFindingRow) {
  const body = quickDraftListenBody();
  const range = locateQuickDraftFinding(finding);
  if (!range) return null;
  const beats = listenBeatsApi()?.segmentListenBeats(body) || [];
  const beat = listenBeatsApi()?.listenBeatForOffset(beats, range.start);
  return beat ? { body, beat } : null;
}
async function requestEli5FixOne(index: number) {
  // A fix writes the document; a read-only subject never accepts one. The
  // listen view can read a developed document, but the pen stays with the
  // application that owns it.
  if (typeof window.lightroomForeignSubject === "function" && window.lightroomForeignSubject()) {
    window.setQuickDraftStatus(tr("lightroom_read_only"));
    return false;
  }
  const state = quickDraftListenState;
  const finding = state?.findings[index];
  if (!state || !finding) return false;
  if (!window.quickDraftModelAvailable()) {
    window.setQuickDraftStatus(tr("quick_draft_connect_ai"));
    return false;
  }
  const located = quickDraftFixBeat(finding);
  if (!located) {
    window.setQuickDraftStatus(tr("quick_draft_finding_jump_missing"));
    return false;
  }
  const promptBody = quickDraftEli5PromptBody("lenses.eli5-fix-one");
  if (!promptBody) {
    window.setQuickDraftStatus(tr("quick_draft_eli5_unavailable"));
    return false;
  }
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false });
  const span = quickDraftBeatLineSpan(located.body, located.beat);
  const protectedRanges = protectedRangesSnapshot(slot?.record);
  const overlapsProtection = (protectedRanges || []).some(
    (range) => range.start <= span.end && range.end >= span.start,
  );
  if (overlapsProtection) {
    window.setQuickDraftStatus(tr("quick_draft_finding_fix_protected"));
    return false;
  }
  const problem =
    finding.kind === "review"
      ? `${quickDraftFindingTypeLabel(finding.type || "")}：${finding.why || finding.change || ""}`
      : tr("quick_draft_finding_lost_label");
  const requestGuard = window.beginQuickDraftRequest();
  window.setBusy(true);
  window.setQuickDraftStatus(tr("quick_draft_finding_fixing"));
  try {
    const userContent = [
      `${currentLanguage === "zh" ? "段落" : "Paragraph"}：`,
      located.beat.text,
      `${currentLanguage === "zh" ? "听丢问题" : "Comprehension problem"}：${problem}`,
      finding.kind === "review" && finding.change
        ? `${currentLanguage === "zh" ? "建议的最小修改" : "Suggested minimal change"}：${finding.change}`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const response = await fetchModelPayload(
      {
        model:
          typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : modelInput?.value?.trim() || "",
        messages: withMarkdownModelMessages([
          { role: "system", content: promptBody },
          { role: "user", content: userContent },
        ]),
        temperature: 0.3,
        max_tokens: 800,
        ai_system6_task_kind: "writing.eli5-rewrite",
        stream: false,
      },
      requestGuard.signal ?? null,
    );
    if (!response.ok) throw new Error(serviceErrorDetail(response.status, await response.text()));
    const result = (await response.json().catch(() => ({}))) as ChatJsonResponse;
    const candidate = cleanMingmingQuickDraftBody(String(result?.choices?.[0]?.message?.content || "").trim());
    if (!candidate) {
      window.setQuickDraftStatus(tr("quick_draft_parse_failed"));
      return false;
    }
    if (candidate.trim() === located.beat.text.trim()) {
      window.setQuickDraftStatus(tr("quick_draft_finding_fix_same"));
      return false;
    }
    // Durable the moment it arrives. The fix only lands via an explicit Adopt
    // (applyQuickDraftEli5Fix); Edit and Keep are an explicit walk-away, not a
    // discard, so both mark the receipt rejected instead of leaving it silent.
    let quickDraftFixReceiptId = "";
    const fixRecorded = (await window.AISystem6RunReceipts?.recordModelAnswer?.({
      projectId: activeProjectId,
      sourceAppId: "quickDraft",
      intent: "listen-fix-one",
      provider: typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady() ? "cloud" : "local",
      model: typeof window.quickDraftConnectedModelName === "function" ? window.quickDraftConnectedModelName() : "",
      answerText: candidate,
    })) as { receiptId?: string } | null | undefined;
    quickDraftFixReceiptId = fixRecorded?.receiptId || "";
    state.pendingFix = {
      findingIndex: index,
      projectId: activeProjectId || "",
      start: located.beat.start,
      end: located.beat.end,
      original: located.beat.text,
      candidate,
      reason: "before-eli5-fix",
      receiptId: quickDraftFixReceiptId,
    };
    renderQuickDraftFixDiff(index);
    window.setQuickDraftStatus(tr("quick_draft_finding_fix_ready"));
    return true;
  } catch (error) {
    const timedOut = window.quickDraftRequestTimedOut(error, requestGuard);
    if (!isAbortErrorName(error) || timedOut) {
      presentQuickDraftModelFailure(error, timedOut ? { timeout: true } : {});
    }
    return false;
  } finally {
    window.settleQuickDraftRequest(requestGuard);
    window.setBusy(false);
  }
}
function renderQuickDraftFixDiff(index: number) {
  const host = quickDraftFindingsHost();
  const state = quickDraftListenState;
  const fix = state?.pendingFix;
  if (!host || !fix || fix.findingIndex !== index) return;
  const row = host.querySelector<HTMLElement>(`[data-quick-draft-finding="${index}"] [data-quick-draft-fix-diff]`);
  if (!row) return;
  // Adjacent unchanged runs are one text, as the parsed markup made them.
  const candidate: { text: string; changed: boolean }[] = [];
  for (const run of quickDraftGrainRuns(fix.original, fix.candidate)) {
    const changed = Boolean(run.generation);
    const last = candidate[candidate.length - 1];
    if (!changed && last && !last.changed) last.text += String(run.text || "");
    else candidate.push({ text: String(run.text || ""), changed });
  }
  drawAfresh(
    row,
    "quickDraft:fixDiff",
    h(FixDiffView, {
      index,
      original: String(fix.original || ""),
      candidate,
      adoptLabel: tr("quick_draft_finding_adopt"),
      editLabel: tr("quick_draft_finding_edit"),
      keepLabel: tr("quick_draft_finding_keep"),
    }),
  );
  row.hidden = false;
}
async function applyQuickDraftEli5Fix(index: number) {
  if (typeof window.lightroomForeignSubject === "function" && window.lightroomForeignSubject()) {
    window.setQuickDraftStatus(tr("lightroom_read_only"));
    return false;
  }
  const state = quickDraftListenState;
  const fix = state?.pendingFix;
  if (!state || !fix || fix.findingIndex !== index || fix.projectId !== activeProjectId) return false;
  const task = window.AISystem6DraftDesk.createQuickDraftAsyncTask({ create: false });
  if (!task?.stillOwnsActiveProject()) return false;
  const body = quickDraftListenBody();
  if (body.slice(fix.start, fix.end) !== fix.original) {
    window.setQuickDraftStatus(tr("quick_draft_finding_jump_missing"));
    state.pendingFix = null;
    renderQuickDraftFindings();
    return false;
  }
  const nextBody = body.slice(0, fix.start) + fix.candidate + body.slice(fix.end);
  const currentRecord = task.currentRecord();
  if (!currentRecord) return false;
  const version = normalizeQuickDraftVersion({
    id: stableId("version"),
    body,
    title: currentRecord.workspace.title,
    createdAt: new Date().toISOString(),
    reason: fix.reason || "before-eli5-fix",
    source: "quick-draft",
  });
  const patch: QuickDraftWorkspacePatch = {
    workspace: {
      body: nextBody,
      versions: [...window.AISystem6DraftDesk.darkroomOf(currentRecord).versions, version].slice(-100),
    },
  };
  if (window.refs.draft) window.refs.draft.value = nextBody;
  const committed = await task.commit(patch, { captureForm: false });
  if (!committed.ok) {
    if (window.refs.draft) window.refs.draft.value = body;
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  state.pendingFix = null;
  dismissQuickDraftFinding(index);
  quickDraftListenState = null;
  ensureQuickDraftListenState();
  if (currentQuickDraftDisplayMode() === "listen") renderQuickDraftListenView();
  window.AISystem6DraftDesk.renderQuickDraft(committed.record);
  window.setQuickDraftStatus(
    tr(fix.reason === "before-spoken-adopt" ? "quick_draft_finding_spoken_applied" : "quick_draft_finding_fix_applied"),
  );
  if (fix.receiptId) {
    window.AISystem6RunReceipts?.recordUserAction?.(fix.receiptId, {
      action: "accept",
      finalBodyHash: typeof contentHash === "function" ? contentHash(fix.candidate) : "",
    });
  }
  return true;
}
// The spoken version came out of the author's own mouth during rehearsal:
// adopting it is a splice of their words, no model involved.
async function adoptSpokenRewording(index: number) {
  if (typeof window.lightroomForeignSubject === "function" && window.lightroomForeignSubject()) {
    window.setQuickDraftStatus(tr("lightroom_read_only"));
    return false;
  }
  const state = quickDraftListenState;
  const finding = state?.findings[index];
  if (!state || !finding || finding.kind !== "spoken" || !finding.spoken) return false;
  const located = quickDraftFixBeat(finding);
  if (!located) {
    window.setQuickDraftStatus(tr("quick_draft_finding_jump_missing"));
    return false;
  }
  state.pendingFix = {
    findingIndex: index,
    projectId: activeProjectId || "",
    start: located.beat.start,
    end: located.beat.end,
    original: located.beat.text,
    candidate: finding.spoken,
    reason: "before-spoken-adopt",
  };
  return applyQuickDraftEli5Fix(index);
}
// --- events ----------------------------------------------------------------
function onQuickDraftFindingClick(event: MouseEvent) {
  const target = eventElement(event.target);
  if (!target) return;
  const praise = target.closest("[data-quick-draft-finding-praise]");
  if (praise) return void window.AISystem6QuickDraftAI?.runClioTalkAction?.("praise", { announceUser: true });
  const spokenAdopt = target.closest<HTMLElement>("[data-quick-draft-spoken-adopt]");
  if (spokenAdopt) return void adoptSpokenRewording(Number(spokenAdopt.dataset.quickDraftSpokenAdopt));
  const visualExit = target.closest<HTMLElement>("[data-quick-draft-visual-exit]");
  if (visualExit) {
    const exitKind =
      visualExit.dataset.quickDraftVisualExit === "narration" || visualExit.dataset.quickDraftVisualExit === "both"
        ? visualExit.dataset.quickDraftVisualExit
        : "visual";
    return void noteVisualCueExit(Number(visualExit.dataset.quickDraftVisualIndex), exitKind);
  }
  const jump = target.closest<HTMLElement>("[data-quick-draft-finding-jump]");
  if (jump) return void jumpToQuickDraftFinding(Number(jump.dataset.quickDraftFindingJump));
  const fixButton = target.closest<HTMLElement>("[data-quick-draft-finding-fix]");
  if (fixButton) return void requestEli5FixOne(Number(fixButton.dataset.quickDraftFindingFix));
  const keep = target.closest<HTMLElement>("[data-quick-draft-finding-keep]");
  if (keep) return void dismissQuickDraftFinding(Number(keep.dataset.quickDraftFindingKeep));
  const adopt = target.closest<HTMLElement>("[data-quick-draft-fix-adopt]");
  if (adopt) return void applyQuickDraftEli5Fix(Number(adopt.dataset.quickDraftFixAdopt));
  const edit = target.closest<HTMLElement>("[data-quick-draft-fix-edit]");
  if (edit) {
    const state = quickDraftListenState;
    if (state?.pendingFix?.receiptId) {
      window.AISystem6RunReceipts?.recordUserAction?.(state.pendingFix.receiptId, { action: "reject" });
    }
    if (state) state.pendingFix = null;
    jumpToQuickDraftFinding(Number(edit.dataset.quickDraftFixEdit));
    renderQuickDraftFindings();
    return;
  }
  const keepOriginal = target.closest("[data-quick-draft-fix-keep]");
  if (keepOriginal) {
    const state = quickDraftListenState;
    if (state?.pendingFix?.receiptId) {
      window.AISystem6RunReceipts?.recordUserAction?.(state.pendingFix.receiptId, { action: "reject" });
    }
    if (state) state.pendingFix = null;
    renderQuickDraftFindings();
  }
}
function onQuickDraftListenClick(event: MouseEvent) {
  if (currentQuickDraftDisplayMode() !== "listen") return;
  const target = eventElement(event.target);
  if (!target) return;
  const toggle = target.closest("[data-quick-draft-listen-toggle]");
  if (toggle) {
    if (quickDraftListenState?.playing) pauseQuickDraftListen();
    else playQuickDraftListen();
    return;
  }
  if (target.closest("[data-quick-draft-listen-back]")) return void stepQuickDraftListenBack();
  if (target.closest("[data-quick-draft-listen-rehearse]")) return void startQuickDraftRehearse();
  if (target.closest("[data-quick-draft-listen-lost]")) return void markQuickDraftListenLost();
  const progress = target.closest("[data-quick-draft-listen-progress]");
  if (progress) {
    const state = quickDraftListenState || ensureQuickDraftListenState();
    const rect = progress.getBoundingClientRect();
    const ratio = rect.width ? (event.clientX - rect.left) / rect.width : 0;
    seekQuickDraftListen(Math.round(ratio * (state.beats.length - 1)));
    return;
  }
  const beatRow = target.closest("[data-quick-draft-listen-beat]");
  if (beatRow) seekQuickDraftListen(Number(beatRow.getAttribute("data-quick-draft-listen-beat")));
}
function onQuickDraftListenKeydown(event: KeyboardEvent) {
  if (currentQuickDraftDisplayMode() !== "listen") return;
  const target = eventElement(event.target);
  const progress = target?.closest("[data-quick-draft-listen-progress]");
  if (!progress) return;
  const state = quickDraftListenState || ensureQuickDraftListenState();
  if (event.key === "ArrowRight" || event.key === "ArrowUp") {
    event.preventDefault();
    seekQuickDraftListen(state.currentBeat + 1);
  } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
    event.preventDefault();
    seekQuickDraftListen(state.currentBeat - 1);
  }
}
function onQuickDraftListenChange(event: Event) {
  if (currentQuickDraftDisplayMode() !== "listen") return;
  const target = eventElement(event.target);
  const state = quickDraftListenState || ensureQuickDraftListenState();
  const voice = target?.closest<HTMLSelectElement>("[data-quick-draft-listen-voice]");
  if (voice) {
    setQuickDraftListenVoice(voice.value);
    if (state.playing) playQuickDraftListen();
    return;
  }
  const rate = target?.closest<HTMLSelectElement>("[data-quick-draft-listen-rate]");
  if (!rate) return;
  state.rate = QUICK_DRAFT_LISTEN_RATES.includes(rate.value) ? rate.value : "1";
  if (state.playing) playQuickDraftListen();
}
// The transport was reachable only by clicking its own buttons. The menu needs
// the same three moves by name, so they are named.
function toggleQuickDraftListen() {
  if (quickDraftListenState?.playing) return pauseQuickDraftListen();
  return playQuickDraftListen();
}
// --- Deliver-menu exports (P3) ----------------------------------------------
//
// Subtitles and the storyboard go out through the existing Deliver menu — no
// new panel. Both are built from the same listen beats the prompter reads
// (storyboard rows are paragraphs whose estimates sum those beats); timings
// are estimates from reading speed and each export's receipt says so.
function quickDraftListenExportName() {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false });
  const title = String(
    window.refs.titleInput?.value || slot?.record.workspace.title || window.titleFromBody(quickDraftListenBody()) || "quick-draft",
  ).trim();
  return title.replace(/[\\/:*?"<>|]/g, "-").slice(0, 80) || "quick-draft";
}
async function exportQuickDraftListenSrt() {
  const state = ensureQuickDraftListenState();
  if (!state.beats.length) {
    window.setQuickDraftStatus(tr("quick_draft_listen_empty"));
    return false;
  }
  const srt = listenBeatsApi()?.buildListenSrt(state.beats, { rate: Number(state.rate) || 1 }) || "";
  const saved = Boolean(
    window.AISystem6WebPlatform?.saveArtifact?.({
      text: srt,
      fileName: `${quickDraftListenExportName()}.srt`,
      mimeType: "text/plain;charset=utf-8",
    }),
  );
  window.setQuickDraftStatus(saved ? tr("quick_draft_export_srt_done") : tr("markdown_download_failed"));
  return saved;
}
// The storyboard (分镜) is one row per paragraph with a q: anchor and an
// estimate at the SRT's rate; the pure rows live in listen-beats.js. Visual,
// footage and cuttable judgments belong to the writer, so the skeleton fills
// only what the draft itself shows and leaves the rest empty.
// 「分镜图」 on the Deliver menu: the same storyboard TeachText's Commands menu
// makes, from the draft this desk is writing. The module is lazy and needs a
// model; the row is greyed with the reason when none is connected.
async function exportQuickDraftShotList() {
  const state = ensureQuickDraftListenState();
  if (!state.beats.length) {
    window.setQuickDraftStatus(tr("quick_draft_listen_empty"));
    return false;
  }
  if (typeof modelReadyForRequests === "function" && !modelReadyForRequests()) {
    window.setQuickDraftStatus(tr("storyboard_needs_model"));
    return false;
  }
  await window.AISystem6LazyLoader.ensureStoryboardAsciiModule();
  const result = await (
    window.AISystem6StoryboardAscii as
      | {
          generateStoryboard(options: {
            body?: string;
            title?: string;
            source?: string;
            keys?: string[];
            rate?: number;
            cues?: Array<{ quote?: string }>;
            report?: (message: string) => unknown;
          }): Promise<unknown>;
        }
      | undefined
  )?.generateStoryboard({
    body: quickDraftListenBody(),
    title: quickDraftListenExportName(),
    source: quickDraftListenExportName(),
    keys: [window.AISystem6DraftDesk.activeProjectQuickDraft({ create: false })?.record?.workspace?.title || ""],
    rate: Number(state.rate) || 1,
    // The sentences the writer marked 「加画面提示」 travel with their paragraph.
    cues: (state.visualCues || []).filter((cue) => cue?.visual === true),
    report: (message: string) => window.setQuickDraftStatus(message),
  });
  return Boolean(result);
}
export function installQuickDraftListenModule(): void {
  // Every name the classic file put on window goes back on window (P3 step 10):
  // other desk scripts, adapters and the shell call them by name.
  Object.assign(window, {
    adoptSpokenRewording,
    applyQuickDraftEli5Fix,
    exportQuickDraftListenSrt,
    exportQuickDraftShotList,
    requestEli5FixOne,
  });
  // Restore the classic globals: every top-level function in the old file was
  // a window property, and the still-classic siblings call some of them by name.
  Object.assign(window, {
    attachQuickDraftListenListeners,
    dismissQuickDraftFinding,
    ensureQuickDraftListenState,
    finishRehearsedBeat,
    handleRehearseTranscript,
    jumpToQuickDraftFinding,
    locateQuickDraftFinding,
    markQuickDraftListenLost,
    normalizeSpokenText,
    noteVisualCueExit,
    onQuickDraftFindingChange,
    onQuickDraftFindingClick,
    onQuickDraftListenChange,
    onQuickDraftListenClick,
    onQuickDraftListenKeydown,
    pauseQuickDraftListen,
    playQuickDraftListen,
    quickDraftBeatLineSpan,
    quickDraftBeatTail,
    quickDraftFindingTypeLabel,
    quickDraftFindingsHost,
    quickDraftFixBeat,
    quickDraftListenBody,
    quickDraftListenExportName,
    quickDraftListenLang,
    quickDraftListenSupported,
    quickDraftListenVoice,
    quickDraftListenVoiceChoices,
    quickDraftRehearseSupported,
    renderQuickDraftFindings,
    renderQuickDraftFixDiff,
    renderQuickDraftListenView,
    seekQuickDraftListen,
    setQuickDraftFindings,
    setQuickDraftListenVoice,
    speakQuickDraftBeat,
    startQuickDraftRehearse,
    stepQuickDraftListenBack,
    stepQuickDraftListenForward,
    stopPartnerListen,
    stopQuickDraftListen,
    stopQuickDraftListenPlayback,
    stopQuickDraftRehearse,
    syncQuickDraftListenBeatUi,
    togglePartnerListen,
    toggleQuickDraftListen,
  });
  if (quickDraftListenSupported()) {
    window.speechSynthesis.addEventListener?.("voiceschanged", () => {
      quickDraftListenVoices = window.speechSynthesis.getVoices() || [];
    });
  }
  window.addEventListener("pagehide", stopQuickDraftListen);
  window.AISystem6QuickDraftListen = Object.freeze({
    toggle: toggleQuickDraftListen,
    stopPlayback: stopQuickDraftListenPlayback,
    stepBack: stepQuickDraftListenBack,
    stepForward: stepQuickDraftListenForward,
    markLost: markQuickDraftListenLost,
    togglePartner: togglePartnerListen,
    isPartnerListening: () => Boolean(quickDraftPartnerListen),
    exportSrt: exportQuickDraftListenSrt,
    exportShotList: exportQuickDraftShotList,
    isPlaying: () => Boolean(quickDraftListenState?.playing),
    isRehearsing: () => Boolean(quickDraftRehearse),
    voiceRows: () => {
      const state = quickDraftListenState || ensureQuickDraftListenState();
      const sampleText = state?.beats?.[0]?.text || "";
      const active = quickDraftListenVoice(sampleText);
      // A menu is not a catalogue. This browser offers 40-odd system voices;
      // the menu names the first few plus whichever one is speaking, and the
      // full list stays in the transport's own select.
      const choices = quickDraftListenVoiceChoices(sampleText);
      const shown = choices.slice(0, 8);
      if (active && !shown.some((voice) => voice.name === active.name)) shown.push(active);
      // Two voices can share a short name across languages. The transport's own
      // select already disambiguates by language; the menu rows do the same, or
      // the list reads as "Eddy, Eddy, Flo, Flo".
      const shortCounts = new Map<string, number>();
      shown.forEach((voice) => {
        const short = voice.name.split(" (")[0] || voice.name;
        shortCounts.set(short, (shortCounts.get(short) || 0) + 1);
      });
      return shown.map((voice) => {
        const short = voice.name.split(" (")[0] || voice.name;
        return {
          label: (shortCounts.get(short) || 0) > 1 ? `${short} · ${voice.lang}` : short,
          action: `lightroom-listen-voice:${voice.name}`,
          checked: voice.name === active?.name,
        };
      });
    },
    renderQuickDraftListenView,
    renderQuickDraftFindings,
    setQuickDraftFindings,
    jumpToQuickDraftFinding,
    requestEli5FixOne,
    applyQuickDraftEli5Fix,
    adoptSpokenRewording,
    startQuickDraftRehearse,
    stopQuickDraftRehearse,
    setQuickDraftListenVoice,
    stop: stopQuickDraftListen,
  });
}
