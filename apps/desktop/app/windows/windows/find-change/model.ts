// What Find / Change decides without touching the page: which writing surfaces
// it can aim at, where the matches of a query sit in a text, whether a selected
// run is itself a match, and the text Change All writes back.

export const findChangeSurfaceSelectors: Readonly<Record<string, string>> = Object.freeze({
  teachText: "#teachtext-body",
  questionSheet: "#question-sheet-body",
  outline: "#outline-content",
  sectionDrafts: "#draft-body",
  reviewDesk: "#review-desk-body",
});

export const findChangeSurfaceLabelKeys: Record<string, string> = Object.freeze({
  teachText: "manuscript",
  questionSheet: "question_sheet",
  outline: "outline",
  sectionDrafts: "section_drafts",
  reviewDesk: "review_desk",
});

export const findChangeWriteControls = new Set(["find-change-all", "find-change-current", "find-change-replacement"]);

export function findChangeOccurrences(text: string, query: string, matchCase: boolean): number[] {
  const haystack = matchCase ? text : text.toLowerCase();
  const needle = matchCase ? query : query.toLowerCase();
  const found: number[] = [];
  if (!needle) return found;
  let index = haystack.indexOf(needle, 0);
  while (index >= 0) {
    found.push(index);
    index = haystack.indexOf(needle, index + needle.length);
  }
  return found;
}

/** True when the selected run is exactly the query (case folded unless matchCase). */
export function findChangeSelectionIsMatch(selected: string, query: string, matchCase: boolean): boolean {
  return selected.length === query.length && (matchCase ? selected === query : selected.toLowerCase() === query.toLowerCase());
}

/** The text with every match replaced: the one edit Change All applies. */
export function findChangeRebuild(text: string, matches: number[], query: string, replacement: string): string {
  let rebuilt = "";
  let cursor = 0;
  matches.forEach((index) => {
    rebuilt += text.slice(cursor, index) + replacement;
    cursor = index + query.length;
  });
  rebuilt += text.slice(cursor);
  return rebuilt;
}
