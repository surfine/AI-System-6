// Text Disk's one row view: the file's icon, its name, the size line and, when
// the diagnostic found something, the warning line. Pure; the button that
// carries it (drag, selection, tap grammar) stays the window's. The icon span
// is the one renderSystemIcon() writes, split so its SVG can enter a vnode.

import { normalizeSystemIconId, systemIconSvg } from "../../../core/system-icons.ts";
export interface MountedFileItemViewProps {
  name: string;
  meta: string;
  warning: string | null;
}

export function MountedFileItemView({ name, meta, warning }: MountedFileItemViewProps) {
  const iconId = normalizeSystemIconId("document");
  return (
    <>
      <span
        class="sys-icon sys-icon-finder"
        data-system-icon={iconId}
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: systemIconSvg(iconId, { size: "finder" }) }}
      />
      <span>{name}</span>
      <small>{meta}</small>
      {warning ? <small>{warning}</small> : null}
    </>
  );
}
