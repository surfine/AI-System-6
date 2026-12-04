// The Import Utility's two row shapes, the content inside each `.import-row`:
// a chosen file (an icon by whether it can be written, its name, its status
// and size) and a backup-preview fact (label and value). Pure; the window makes
// the row element and draws these into it. The status line arrives as one
// string so its cell stays one text node, as the classic markup had it.

export function ImportFileRowView({ supported, name, line }: { supported: boolean; name: string; line: string }) {
  return (
    <>
      <span class={`mini-icon ${supported ? "doc-icon" : "trash-icon"}`} />
      <span>{name}</span>
      <small>{line}</small>
    </>
  );
}

export function BackupPreviewRowView({ label, value }: { label: string; value: string }) {
  return (
    <>
      <span class="mini-icon project-disk-icon" />
      <span>{label}</span>
      <small>{value}</small>
    </>
  );
}
