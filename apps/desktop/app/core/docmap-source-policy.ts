// @ts-check
// Shared DocMap source policy.
//
// This stays pure so every source app can use the same readiness decision and
// the feature contract can execute the selection/whole-source fallback without
// a DOM. Source discovery remains in docmap-entry.js.

/**
 * One DocMap source candidate: the text the map would read and the minimum
 * length at which this app counts it as usable. Producers may carry more
 * (label, scope, meta); this policy only reads these two fields.
 */
export type DocMapSourceCandidate={ text: string; threshold: number; };
import { exposeDeskGlobals } from "./desk-globals.ts";

export function chooseDocMapSourceCandidate(
  selectionSource: DocMapSourceCandidate | null | undefined,
  wholeSource: DocMapSourceCandidate | null | undefined,
  rangeMode: unknown = "auto",
) {
  const requestedRange = rangeMode === "selection" || rangeMode === "source" ? rangeMode : "auto";
  const isReady = (source: DocMapSourceCandidate|null|undefined) => !!source?.text && source.text.length >= source.threshold;
  const selectionReady = isReady(selectionSource);
  const wholeReady = isReady(wholeSource);
  let source: DocMapSourceCandidate | null | undefined = null;

  if (requestedRange === "selection") source = selectionSource;
  else if (requestedRange === "source") source = wholeSource;
  else if (selectionReady) source = selectionSource;
  else if (wholeReady) source = wholeSource;
  else source = selectionSource || wholeSource || null;

  return {
    state: source ? (isReady(source) ? "ready" : "too-short") : "empty",
    ready: isReady(source),
    source,
    selectionSource,
    wholeSource,
    selectionReady,
    wholeReady,
    requestedRange,
    fellBackToSource: requestedRange === "auto" && !!selectionSource && !selectionReady && wholeReady,
  };
}

globalThis.AISystem6DocMapSourcePolicy = Object.freeze({ chooseDocMapSourceCandidate: (chooseDocMapSourceCandidate as ((...args: unknown[]) => unknown)) });


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get chooseDocMapSourceCandidate() { return chooseDocMapSourceCandidate; },
});
