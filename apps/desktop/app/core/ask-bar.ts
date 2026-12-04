// @ts-check
// Ask bar — the shared question footer under Reader, Scrapbook, DocMap,
// ClioStage, and Time Machine. Each window registers a describe() that reports
// what the next question would actually carry; this file gates the controls on
// there being something to ask. The answer always
// lands in ClioTalk, so nothing here ever renders a reply.
export type AskBarScope={ ready?: boolean; object?: string; range?: string; };

import { exposeDeskGlobals } from "./desk-globals.ts";
import { tr } from "./config.ts";

export const askBarSources = new Map();

export function askBarForm(appId: string): HTMLElement|null {
  return (document.querySelector(`[data-ask-source="${appId}"]`) as HTMLElement | null);
}

// describe() -> { ready, object, range }
// `range` must describe the context the request will really carry — whole
// source, current selection, N scraps, a focused branch. Never a guess.
export function registerAskBarSource(appId: string, describe: () => AskBarScope|null|undefined) {
  if (!appId || typeof describe !== "function") return;
  askBarSources.set(appId, describe);
  refreshAskBar(appId);
}

export function renderAskBar(appId: string, scope: AskBarScope|null) {
  const form = askBarForm(appId);
  if (!form) return;
  const ready = Boolean(scope && scope.ready);
  const input = (form.querySelector("input") as HTMLInputElement | null);
  const button = (form.querySelector('button[type="submit"]') as HTMLButtonElement | null);
  form.classList.toggle("is-empty", !ready);
  // A grey ask bar still has to say why. The sentence it greys to is the same
  // one the accessible description carries, so one tap on the field or Ask
  // speaks the reason instead of silently swallowing the question.
  const reasonKey = ready ? "" : "balloon_ask_bar_needs_source";
  [input, button].forEach((control) => {
    if (!control) return;
    control.disabled = !ready;
    if (reasonKey) control.dataset.balloonHelpDisabled = reasonKey;
    else delete control.dataset.balloonHelpDisabled;
  });
  // Say what the next question will actually carry. The same describe() answer
  // that decides whether the bar can be used already names the object and the
  // range ("Whole source" / "Selected passage" / "3 selected scraps"); a bar
  // that only greys out leaves the writer guessing which of those it picked.
  // It goes on the accessible description and the title - one string, both
  // readers - and never restates a range nobody resolved.
  const object = ready ? String(scope?.object || "").trim() : "";
  const range = ready ? String(scope?.range || "").trim() : "";
  const scopeText = !ready
    ? tr("ask_scope_unavailable")
    : object && range
      ? tr("ask_scope_announcement", object, range)
      : "";
  form.dataset.askScope = scopeText;
  if (scopeText) {
    form.setAttribute("aria-description", scopeText);
    form.title = scopeText;
  } else {
    form.removeAttribute("aria-description");
    form.removeAttribute("title");
  }
}

export function refreshAskBar(appId: string) {
  const describe = askBarSources.get((appId as string));
  if (!describe) return;
  let scope = null;
  try {
    scope = describe();
  } catch {
    scope = null;
  }
  renderAskBar(appId, scope);
}

export function refreshAskBars() {
  askBarSources.forEach((_describe, appId) => refreshAskBar(appId));
}

// Preserve the shared completion hook for callers; the compact bar has no
// secondary status row, so its owning window simply resumes its current state.
export function markAskBarSent(appId: string) {
  refreshAskBar(appId);
}


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get markAskBarSent() { return markAskBarSent; },
  get refreshAskBar() { return refreshAskBar; },
  get registerAskBarSource() { return registerAskBarSource; },
});
