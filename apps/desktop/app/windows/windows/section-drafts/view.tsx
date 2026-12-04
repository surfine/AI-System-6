// The Section Drafts window's views: the options of the section picker
// (#draft-section-source). Pure: props in, the classic markup out. The <select>
// itself, its value and the closed-set picker built over it are the window's
// (window.ts); the draft body beside it is a typing surface and never drawn
// here. The status cells use the shared StatusCell island component.

export interface DraftSectionOption {
  value: string;
  label: string;
}

export interface DraftSectionOptionsProps {
  options: readonly DraftSectionOption[];
}

export function DraftSectionOptions({ options }: DraftSectionOptionsProps) {
  return (
    <>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </>
  );
}
