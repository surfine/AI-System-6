// The Control Strip's shared icon and gauge. Icons are the system-icon span
// renderSystemIcon writes (same class, data attribute, aria-hidden and inner
// SVG); the gauge is the progressbar the strip appends to a module button.

import { normalizeSystemIconId, systemIconSvg } from "../../../core/system-icons.ts";
export function ControlStripIcon({ id }: { id: string }) {
  const iconId = normalizeSystemIconId(id);
  return (
    <span
      class="sys-icon sys-icon-mini"
      data-system-icon={iconId}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: systemIconSvg(iconId, { size: "mini" }) }}
    />
  );
}

export function ControlStripGaugeView({ ratio }: { ratio: number }) {
  return (
    <span
      class="control-strip-gauge"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
    >
      <span class="control-strip-gauge-fill" style={`--gauge-fill: ${ratio * 100}%`} />
    </span>
  );
}
