// Chat File's views: the transcript (one article per message) and the
// genealogy row above it. Pure; the window owns which file is on screen and
// what each button opens.

import { ProjectDiskEmpty } from "../../islands/project-disk-empty.tsx";
import type { TranscriptArticle } from "./model.ts";

export function ChatTranscriptView({ articles }: { articles: TranscriptArticle[] }) {
  return (
    <div class="chat-transcript">
      {articles.map((article) => (
        <article>
          <b>{article.who}</b>
          <div dangerouslySetInnerHTML={{ __html: article.bodyHtml }} />
        </article>
      ))}
    </div>
  );
}

export interface ChatLineageViewProps {
  label: string;
  parent: { text: string; open: () => void } | null;
  /** Text of the note that stands in for a parent that is not in this project. */
  missingParentText: string | null;
  branches: { text: string; open: () => void }[];
}

export function ChatLineageView({ label, parent, missingParentText, branches }: ChatLineageViewProps) {
  return (
    <div class="button-row chat-lineage">
      <strong>{label}</strong>
      {parent ? (
        <button type="button" class="btn mini-btn" onClick={parent.open}>
          {parent.text}
        </button>
      ) : missingParentText !== null ? (
        <span>{missingParentText}</span>
      ) : null}
      {branches.map((child) => (
        <button type="button" class="btn mini-btn" onClick={child.open}>
          {child.text}
        </button>
      ))}
    </div>
  );
}

/** The body of a saved chat: the genealogy row (when it has one), then the transcript. */
export function ChatFileBodyView({
  lineage,
  articles,
}: {
  lineage: ChatLineageViewProps | null;
  articles: TranscriptArticle[];
}) {
  return (
    <>
      {lineage ? <ChatLineageView {...lineage} /> : null}
      <ChatTranscriptView articles={articles} />
    </>
  );
}

/** The body with no chat to show: one wrapper, the shared empty note inside it. */
export function ChatFileEmptyView({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div>
      <ProjectDiskEmpty
        message={message}
        actionLabel={actionLabel}
        action="open-assistant"
        className="empty-folder-note empty-next-note"
        onAction={onAction}
      />
    </div>
  );
}
