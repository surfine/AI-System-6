// Disk Peek's view model: what a disk holds at each stop of the route, read
// from the backup a copy would be made from. Pure -- the backup arrives as an
// argument -- so a contract can run the same function it reads.

import { tr } from "../../../core/config.ts";
/** What the rail offers when the disk left something at that stop. */
export interface DiskPeekDocument {
  id: string;
  label: string;
  body: string;
}

/** The backup shape this window reads (app/content/shared-disks/<route>.js). */
export interface DiskPeekBackupSource {
  project?: {
    name?: string;
    questionSheet?: string;
    outline?: string;
  };
  files?: Array<{
    label?: string;
    name?: string;
    body?: string;
  }>;
}

// What the disk holds at each stop. A stop the writer left empty is not
// offered: an empty tab asks a question and never answers it. The manuscript is
// the file labelled "final", or the one named for the project; the review is
// the file named for review, in either language.
export function diskPeekDocuments(backup: DiskPeekBackupSource | null | undefined): DiskPeekDocument[] {
  const project = backup?.project || {};
  const files = Array.isArray(backup?.files) ? backup.files : [];
  const manuscript = files.find((file) => file.label === "final") || files.find((file) => file.name === project.name);
  const review = files.find((file) => /审校|review/i.test(String(file.name || "")));
  return [
    { id: "questionSheet", label: tr("question_sheet"), body: String(project.questionSheet || "") },
    { id: "outline", label: tr("outline"), body: String(project.outline || "") },
    { id: "manuscript", label: tr("manuscript"), body: String(manuscript?.body || "") },
    { id: "review", label: tr("review_desk"), body: String(review?.body || "") },
  ].filter((doc) => String(doc.body || "").trim());
}
