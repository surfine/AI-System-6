// The Dictation Pad's types, the three small preference constants and the one
// pure table in it: which words each destination wants the organizing pass to
// keep. Nothing here touches the desk or the DOM.

/** The pad's controls as dictationEl returns them; value/checked are read on the ones that have them. */
export type DictationControl = HTMLElement & { value?: string; checked?: boolean; disabled?: boolean };
/** The storage record of the three preferences. */
export type DictationPreferences = {
  version: number;
  autoCleanOnStop: boolean;
  recognitionLanguage: string;
  terms: string[];
};
/** The clean request the session hands out. */
export type DictationCleanRequest = { requestId: string; raw: string; terms: string[]; maxTokens: number };
/** What buildDictationCleanMessages may be told. */
export type DictationCleanMessageOptions = { dest?: string; targetLabel?: string; terms?: string[] };
export type DictationCleanOptions = { skipConfirm?: boolean; quiet?: boolean };
/** The state the renderer mirrors. */
export type DictationState = {
  capture: string;
  cleanBusy: boolean;
  cleanIncomplete: boolean;
  cleanNeedsCheck: boolean;
  cleaned: string;
  cleanedEdited: boolean;
  inserting: boolean;
  interim: string;
  pendingTail: string;
  prefs: DictationPreferences;
  raw: string;
  selectedSource: string;
  status: string;
};
/** The session core (core/dictation-session.js) as this renderer calls it. */
export type DictationSession = {
  state: DictationState;
  start: () => unknown;
  stop: (origin?: string) => unknown;
  setRaw: (text: string) => unknown;
  editCleaned: (text: string) => unknown;
  clearRaw: () => unknown;
  acceptPendingTail: () => unknown;
  ignorePendingTail: () => unknown;
  applyShaped: (text: string) => boolean;
  cleanedIsStale: () => boolean;
  insertText: () => { source: string; text: string };
  beginInsert: () => boolean;
  endInsert: (result: { ok: boolean }) => unknown;
  beginClean: (options: { controller: AbortController }) => DictationCleanRequest | null;
  completeClean: (requestId: string, result?: Record<string, unknown>) => unknown;
  cancelClean: () => unknown;
  selectSource: (source: string) => boolean;
  setPreferences: (prefs: DictationPreferences) => unknown;
  setContext: (context: { preferences: boolean }) => unknown;
  takeAutoClean: () => DictationCleanRequest | null;
  subscribe: (listener: () => void) => unknown;
};

export const DICTATION_PREFS_KEY = "dictation.preferences.v1";
export const DICTATION_PREFS_VERSION = 1;

export function dictationCleanProfile(dest: string): { zh: string; en: string } {
  const profiles = {
    assistant: {
      zh: "整理成可以发给 ClioTalk 的清楚问题或请求。保留说话者自己的判断、犹豫和限制；不要替说话者扩写成完整方案。",
      en: "Shape it into a clear question or request for ClioTalk. Keep the speaker's judgment, hesitations, and limits; do not expand it into a full answer.",
    },
    questionSheet: {
      zh: "整理成 Question Sheet 上游意图。可用普通短行保留：真实问题、收件人、反对意见、必须记住的点、术语区分、交付摩擦、输出规则。它们只是可保留的线索，不是必须输出的栏目。不要加 # Question Sheet、粗体标签、表格或空栏目。",
      en: "Shape it into upstream Question Sheet intent. Use plain short lines to preserve real questions, recipient, objections, must-remember points, term distinctions, handoff friction, and output rules. These are possible clues, not required headings. Do not add a # Question Sheet heading, bold labels, tables, or empty sections.",
    },
    teachtext: {
      zh: "整理成可以插入 TeachText 的正文草稿。保持第一人称、具体细节和不确定处；只修转写错误、标点和段落，不新增事实或论点。",
      en: "Shape it into manuscript text suitable for TeachText. Keep first person, concrete details, and uncertainty; only fix STT errors, punctuation, and paragraphing, without adding facts or claims.",
    },
    scrapbook: {
      zh: "整理成 Scrapbook 笔记。保留可追溯的观察、引用感强的原话和来源线索；不要把它扩写成文章或总结。",
      en: "Shape it into a Scrapbook note. Preserve traceable observations, quote-like phrasing, and source leads; do not expand it into an article or summary.",
    },
    notepad: {
      zh: "轻度整理成个人便签。保留跳跃、未完成想法和粗糙表达，只让它更容易回看。",
      en: "Lightly clean it as a private note. Keep jumps, unfinished thoughts, and rough phrasing; only make it easier to revisit.",
    },
  };
  return (profiles as Record<string, { zh: string; en: string }>)[dest] || profiles.assistant;
}
