// Project Peek's view model: which rows a disk shows, which row is selected,
// what the overview counts, and the one preview rule for an imported
// reference. Pure -- the records arrive as arguments -- so a contract can run
// the same functions it reads.

/** The four durable collections the peek lists; window.ts reads them once per render. */
export interface PeekCollections {
  chatFiles: readonly Record<string, unknown>[];
  scraps: readonly Record<string, unknown>[];
  projectReferences: readonly Record<string, unknown>[];
  projectCdItems: readonly Record<string, unknown>[];
}

/** One row of a peeked disk: a durable thing filed in the project. */
export interface PeekItem {
  kind: "document" | "scrap" | "reference" | "cd";
  id: string;
  record: Record<string, unknown>;
  at: string;
}

// The disk holds four kinds of durable thing, and the question this window
// answers -- "which project did I file that in?" -- is the same for all of
// them. They share one list rather than four, because four lists would be the
// second Finder this window exists not to be. Each row already carries a kind,
// so the mixing costs nothing to read.
//
// Darkroom records are deliberately NOT a fifth kind. Their key is
// darkroom:<projectId>:<documentId> -- they are one document's editing history,
// not something filed beside it -- so listing them would show every developed
// document twice. They mark the document's own row instead.
export function peekedProjectFiles(projectId: string, collections: PeekCollections): PeekItem[] {
  if (!projectId) return [];
  const stamp = (value: unknown): string => String(value || "");
  const items: PeekItem[] = [];
  for (const file of collections.chatFiles) {
    if (file.projectId !== projectId) continue;
    items.push({ kind: "document", id: String(file.id || ""), record: file, at: stamp(file.updatedAt) });
  }
  for (const scrap of collections.scraps) {
    if (scrap.projectId !== projectId) continue;
    items.push({
      kind: "scrap",
      id: String(scrap.id || ""),
      record: scrap,
      at: stamp(scrap.updatedAt || scrap.createdAt),
    });
  }
  for (const reference of collections.projectReferences) {
    if (reference.projectId !== projectId) continue;
    items.push({
      kind: "reference",
      id: String(reference.id || ""),
      record: reference,
      at: stamp(reference.updatedAt || reference.createdAt),
    });
  }
  // Not getProjectCdItems(): its first line is `if (!isProjectMounted) return []`,
  // and this window looks at disks that are precisely NOT mounted, so it could
  // only ever answer empty here. Reading the array directly is safe because
  // peeking never writes; the mount guard protects writes, which this has none of.
  for (const item of collections.projectCdItems) {
    if (item.projectId !== projectId) continue;
    items.push({
      kind: "cd",
      id: String(item.id || ""),
      record: item,
      at: stamp(item.updatedAt || item.createdAt),
    });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

export function selectedPeekFile(files: readonly PeekItem[], fileId: string): PeekItem | null {
  return files.find((entry) => entry.id === fileId) || files[0] || null;
}

// The overview counts what is filed where, and it is the same four arrays the
// disk list reads, so the two can never disagree. Counted on every render rather
// than kept anywhere: a number stored beside the arrays would be a second copy
// of the statistics, and a second copy is one that can be wrong.
export function projectOverviewItemCount(projectId: string, collections: PeekCollections): number {
  let count = 0;
  for (const file of collections.chatFiles) {
    if (file.projectId === projectId) count += 1;
  }
  for (const scrap of collections.scraps) {
    if (scrap.projectId === projectId) count += 1;
  }
  for (const reference of collections.projectReferences) {
    if (reference.projectId === projectId) count += 1;
  }
  for (const item of collections.projectCdItems) {
    if (item.projectId === projectId) count += 1;
  }
  return count;
}

/**
 * What the pane shows for the selected row. A reference can be a whole
 * imported PDF, and this window answers "where did I file it", not "read it
 * here", so it shows the opening and the provenance line says it stopped.
 */
export function peekPreview(file: PeekItem | null, limit: number): { body: string; truncated: boolean } {
  const body = file ? String(file.record.body || file.record.text || "") : "";
  const truncated = file?.kind === "reference" && body.length > limit;
  return { body: truncated ? body.slice(0, limit) : body, truncated };
}
