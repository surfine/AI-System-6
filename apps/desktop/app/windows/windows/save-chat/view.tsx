// Save Chat's one list view: the folder names the Folder field offers. The
// <datalist> element and the two text fields stay in the page's markup; only
// the options are drawn here, so no field ever sits inside a drawn slot.

export interface FolderOptionsViewProps {
  folders: { id: string; name: string }[];
}

export function FolderOptionsView({ folders }: FolderOptionsViewProps) {
  return (
    <>
      {folders.map((folder) => (
        <option key={folder.id} value={folder.name} />
      ))}
    </>
  );
}
