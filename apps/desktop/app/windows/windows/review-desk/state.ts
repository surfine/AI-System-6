// The Review Desk window's own state: which lens is showing, whether its body
// is locked, and whether the comments lens has already taken more of the
// window for itself. All of it is about looking, not about the manuscript --
// the document is the TeachText page and the project record, owned by the
// writing route.
//
// The lens is a signal because the window's chrome (title, hint, empty note,
// panel visibility) is a rendering of it; the effect in window.ts repaints
// that chrome synchronously when it changes. The dirty bit and the section
// indices are NOT here: other modules read and write them (working session,
// wireup, the style/claim check engines), so they stay classic and this
// window reads and writes them by bare name.

import { signal } from "@preact/signals";

export type ReviewLens = "style" | "facts" | "hkrr" | "mingming" | "luoluo" | "guests" | "comments";

/** Which review lens is showing. The writer-facing lenses are style/facts/hkrr/mingming/luoluo; guests/comments are Commands destinations. */
export const reviewDeskLens = signal<ReviewLens>("style");

/** True until the manuscript is Final: the body has nothing to review and is read-only. */
export const reviewDeskBodyLocked = signal(true);

/** The comments lens widens its source pane once, the first time it is asked for; a split the writer drags themselves is kept. */
export const reviewCommentsSplitSet = signal(false);
