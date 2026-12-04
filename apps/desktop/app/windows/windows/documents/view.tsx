// The Documents window's row views: the four list columns and the icon tile.
// Pure: the window resolves the icon id, the words and the dates; selection,
// taps and labels stay with the window.
//
// The window passes strings built with String(x ?? ""), which is exactly the
// old html`` interpolation rule (null and undefined paint nothing; numbers and
// booleans paint themselves), so no value can reach the DOM as "undefined".

// The icon span renderSystemIcon writes, split so its SVG can enter a vnode:
// same class, same data attribute, same aria-hidden, same inner SVG.
import { normalizeSystemIconId, systemIconSvg } from "../../../core/system-icons.ts";

function DocsIcon({ id, size }: { id: string; size: string }) {
  const iconId = normalizeSystemIconId(id);
  return (
    <span
      class={`sys-icon sys-icon-${size}`}
      data-system-icon={iconId}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: systemIconSvg(iconId, { size }) }}
    />
  );
}

export interface DocumentListRowViewProps {
  iconId: string;
  name: string;
  kind: string;
  third: string;
  fourth: string;
}

export function DocumentListRowView({ iconId, name, kind, third, fourth }: DocumentListRowViewProps) {
  return (
    <>
      <span>
        <DocsIcon id={iconId} size="list" />
        {name}
      </span>
      <span>{kind}</span>
      <span>{third}</span>
      <span>{fourth}</span>
    </>
  );
}

export interface DocumentIconItemViewProps {
  iconId: string;
  name: string;
  label?: string | undefined;
}

export function DocumentIconItemView({ iconId, name, label = "" }: DocumentIconItemViewProps) {
  return (
    <>
      <DocsIcon id={iconId} size="finder" />
      <span>{name}</span>
      {label ? <small>{label}</small> : null}
    </>
  );
}
