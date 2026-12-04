// The Quick Draft editor module's model (stack plan P3). The view moved from
// app/features/quick-draft-tracks.js into
// apps/desktop/app/windows/windows/quick-draft-editor.
// This file is the 兴趣／内容／并排 view's pure half: the traffic standards, the
// source and memory keys and the text helpers. window.ts draws the three
// columns and keeps the mode.

// @ts-check
// 钟点稿 / Quick Draft — editor surface.
//
// The quiet writing view: format/length chrome, the markdown editor + preview
// modes (Preview / Compression Grain / Read), the document markdown for
// handoff, version restoration, and markdown copy/export. The editor never
// mutates the negative; composition and develop live in
// quick-draft-composition.js.

export function isLaunchDayFormat(format = window.refs.format?.value || "") {
  return format === FIRST_DAY_FORMAT || format === HANDS_ON_REVIEW_FORMAT;
}

export function isHandsOnReviewFormat(format = window.refs.format?.value || "") {
  return format === HANDS_ON_REVIEW_FORMAT;
}

export function effectiveRouteFormat(format = window.refs.format?.value || "") {
  return isLaunchDayFormat(format) ? FIRST_DAY_FORMAT : BILI_DYNAMIC_FORMAT;
}

export function launchDaySubtype(format = window.refs.format?.value || "") {
  return isHandsOnReviewFormat(format) ? HANDS_ON_REVIEW_FORMAT : FIRST_DAY_FORMAT;
}
