// One drawing on a Quick Draft surface the classic code wrote with innerHTML:
// the lightroom paper (#quick-draft-preview, shared by every Quick Draft view),
// the listen findings section and a finding's fix diff.
//
// Each call is a new drawing, not an update, as the innerHTML it replaces was:
// between draws the views' own code toggles classes and rewrites labels by
// hand (syncQuickDraftListenBeatUi), FatBits' cells and the partner's note are
// string markup put into the drawing, and the Markdown views still write the
// paper as a string.
//
// And the outer draw wins, as innerHTML's did. Removing a focused FatBits cell
// fires focusout while the cell is still connected; its commit re-renders the
// grain (a nested draw) before the outer draw has finished. innerHTML simply
// replaced whatever the nested write left; a Preact render in the middle of
// that would diff against the nested tree and draw nothing. So the surface is
// emptied by the DOM first (where any focusout runs, nested draws and all,
// outside any Preact render), its drawing released, emptied again of what a
// nested draw left, and only then drawn.

import type { ComponentChild } from "preact";
import { drawInto, releaseSlot } from "../../slot.ts";

let quickDraftDrawSerial = 0;

export function drawAfresh(container: Element, name: string, view: ComponentChild): void {
  quickDraftDrawSerial += 1;
  const key = `${name}:${quickDraftDrawSerial}`;
  container.replaceChildren();
  releaseSlot(container);
  container.replaceChildren();
  drawInto(container, key, view);
}
