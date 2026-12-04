// The TeachText window's Preact view: the Picture Album's rows in
// #teachtext-attachments-list (the image manager beside the page). Pure: the
// empty Choose, the list header and each item in the classic markup, so the
// Finder-style styles stay put; every action is handed back to the window
// (window.ts), which keeps the album, the view mode, the count chrome and the
// Add Images affordance. The status cells' words are the shared StatusCell
// (../../islands/status-cell.tsx). The page (#teachtext-body) and its
// preview's Markdown render are never drawn here (IME ruling 2026-11-17).

export interface PictureAlbumItem {
  id: string;
  name: string;
  src: string;
  alt: string;
  details: string;
  kind: string;
  sizeLabel: string;
  modified: string;
  title: string;
  modelReady: boolean;
}

export interface PictureAlbumHost {
  insert(id: string): void;
  read(id: string): void;
  ocr(id: string): void;
  remove(id: string): void;
  emptyChoose(): void;
  dragStart(id: string, name: string, event: DragEvent): void;
  markModelGate(button: HTMLButtonElement, unavailable: boolean): void;
  revealModelGate(button: HTMLButtonElement): void;
}

export interface PictureAlbumProps {
  items: readonly PictureAlbumItem[];
  listMode: boolean;
  emptyLabel: string;
  insertLabel: string;
  readLabel: string;
  ocrLabel: string;
  removeLabel: string;
  fileNameLabel: string;
  kindLabel: string;
  sizeLabel: string;
  modifiedLabel: string;
  host: PictureAlbumHost;
}

export function PictureAlbum({
  items,
  listMode,
  emptyLabel,
  insertLabel,
  readLabel,
  ocrLabel,
  removeLabel,
  fileNameLabel,
  kindLabel,
  sizeLabel,
  modifiedLabel,
  host,
}: PictureAlbumProps) {
  if (!items.length) {
    return (
      <button type="button" class="teachtext-attachments-empty" onClick={() => host.emptyChoose()}>
        {emptyLabel}
      </button>
    );
  }

  return (
    <>
      {listMode ? (
        <div class="image-manager-list-header">
          <span>{fileNameLabel}</span>
          <span>{kindLabel}</span>
          <span>{sizeLabel}</span>
          <span>{modifiedLabel}</span>
        </div>
      ) : null}
      {items.map((item) => (
        <article key={item.id} class="image-manager-item" title={item.title}>
          <img
            src={item.src}
            alt={item.alt}
            loading="lazy"
            decoding="async"
            draggable
            onDragStart={(event) => host.dragStart(item.id, item.name, event)}
          />
          <div class="image-manager-meta">
            <b>{item.name}</b>
            <small>{item.details}</small>
            <div class="image-manager-actions">
              <button type="button" class="btn mini-btn" onClick={() => host.insert(item.id)}>
                {insertLabel}
              </button>
              <button
                type="button"
                class="btn mini-btn"
                ref={(button) => {
                  if (button) host.markModelGate(button, !item.modelReady);
                }}
                onClick={(event) => {
                  if (!item.modelReady) {
                    host.revealModelGate(event.currentTarget as HTMLButtonElement);
                    return;
                  }
                  host.read(item.id);
                }}
              >
                {readLabel}
              </button>
              <button
                type="button"
                class="btn mini-btn"
                ref={(button) => {
                  if (button) host.markModelGate(button, !item.modelReady);
                }}
                onClick={(event) => {
                  if (!item.modelReady) {
                    host.revealModelGate(event.currentTarget as HTMLButtonElement);
                    return;
                  }
                  host.ocr(item.id);
                }}
              >
                {ocrLabel}
              </button>
              <button type="button" class="btn mini-btn danger" onClick={() => host.remove(item.id)}>
                {removeLabel}
              </button>
            </div>
          </div>
          <span class="image-manager-list-kind">{item.kind}</span>
          <span class="image-manager-list-size">{item.sizeLabel}</span>
          <span class="image-manager-list-modified">{item.modified}</span>
        </article>
      ))}
    </>
  );
}
