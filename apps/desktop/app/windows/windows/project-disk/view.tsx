// Project Hard Disk's two row views. Pure: the window resolves the icon tier,
// the name (with the classic two-<bdi> split for a long file name), the kind,
// the date and the meta cell (the model's own markup, or plain text).

import { normalizeSystemIconId, systemIconSvg } from "../../../core/system-icons.ts";

function ProjectIcon({ id, size }: { id: string; size: string }) {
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

function NameText({ name, split }: { name: string; split: boolean }) {
  if (!split) return <>{name}</>;
  return (
    <>
      <bdi>{name.slice(0, -6)}</bdi>
      <bdi>{name.slice(-6)}</bdi>
    </>
  );
}

export interface ProjectListRowViewProps {
  iconId: string;
  name: string;
  splitName: boolean;
  kind: string;
  metaHtml: string;
  metaText: string;
  date: string;
}

export function ProjectListRowView({
  iconId,
  name,
  splitName,
  kind,
  metaHtml,
  metaText,
  date,
}: ProjectListRowViewProps) {
  return (
    <>
      <span class="finder-list-name-cell">
        <span class="finder-list-icon">
          <ProjectIcon id={iconId} size="list" />
        </span>
        <span>
          <NameText name={name} split={splitName} />
        </span>
      </span>
      <span>{kind}</span>
      {metaHtml ? <span dangerouslySetInnerHTML={{ __html: metaHtml }} /> : <span>{metaText}</span>}
      <span>{date}</span>
    </>
  );
}

export interface ProjectIconItemViewProps {
  iconId: string;
  name: string;
  splitName: boolean;
  metaHtml: string;
  metaText: string;
}

export function ProjectIconItemView({ iconId, name, splitName, metaHtml, metaText }: ProjectIconItemViewProps) {
  return (
    <>
      <ProjectIcon id={iconId} size="finder" />
      <span>
        <NameText name={name} split={splitName} />
      </span>
      {metaHtml ? <small dangerouslySetInnerHTML={{ __html: metaHtml }} /> : <small>{metaText}</small>}
    </>
  );
}
