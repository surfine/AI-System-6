// The Quick Draft tracks view's model (stack plan P3). The view moved from
// app/features/quick-draft-tracks.js into
// apps/desktop/app/windows/windows/quick-draft-tracks.
// This file is the 兴趣／内容／并排 view's pure half: the traffic standards, the
// source and memory keys and the text helpers. window.ts draws the three
// columns and keeps the mode.

// @ts-check
// 兴趣｜内容｜并排 — a view of one Quick Draft inside 文字亮室.
//
// Interest is the writer's own body. Content is a full rewrite of that same
// body under a closed worldly standard, kept as a try-see until Develop.
// The header on Side by Side receives the piece. It does not explain the
// device, and the model never sees anything but this draft.

export const TRAFFIC_STANDARDS = Object.freeze([
  "点赞",
  "评论",
  "转发",
  "收藏",
  "播放",
  "涨粉",
  "破圈",
  "三秒",
  "完播",
  "封标",
]);

export const TRAFFIC_EMBRACE_BANNED = /流量|平台|右边|右栏|吃饭|商单|十年|你是一个|说明你|被人看见|为了让人/;

export function trafficSourceKey(body = ""): string {
  const text = String(body || "").trim();
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) hash = (Math.imul(hash, 33) + text.charCodeAt(index)) >>> 0;
  return `${text.length}:${hash}`;
}
