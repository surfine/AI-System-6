// 文字亮室's content tracks on the paper: the 内容 column alone, or 并排 (the
// embrace line over the 兴趣 and 内容 columns side by side).
//
// Pure: props in, the classic markup out. The renderer's Markdown stays a
// string: the 兴趣 column is one Markdown drawing (its wrapper carries it), and
// the 内容 column's body sits between its title lines and its ledger, where no
// element of its own holds it, so window.ts puts it there after the draw
// (before the ledger, or at the end of the column).

import { EmptyFolderNote } from "../quick-draft-editor/view.tsx";

export type TrackContent = { empty: string } | { title: string; cover: string; ledger: string[] };

function ContentColumn({ content }: { content: TrackContent }) {
  if ("empty" in content) return <EmptyFolderNote message={content.empty} />;
  return (
    <>
      {content.title ? <p class="quick-draft-track-title">{content.title}</p> : null}
      {content.cover ? <p class="quick-draft-track-cover">{content.cover}</p> : null}
      {content.ledger.length ? (
        <ul class="quick-draft-track-ledger">
          {content.ledger.map((line, position) => (
            <li key={position}>{line || null}</li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

export interface TrackSplit {
  /** The embrace sentence, one entry per line (the classic markup broke lines with <br>). */
  embraceLines: string[];
  interest: { empty: string } | { markdownHtml: string };
}

export function TrackPaperView({ split, content }: { split: TrackSplit | null; content: TrackContent }) {
  if (!split) return <ContentColumn content={content} />;
  return (
    <>
      <p class="quick-draft-track-embrace">
        {split.embraceLines.flatMap((line, position) =>
          position ? [<br key={position} />, line || null] : [line || null],
        )}
      </p>
      <div class="quick-draft-track-split">
        {"empty" in split.interest ? (
          <div>
            <EmptyFolderNote message={split.interest.empty} />
          </div>
        ) : (
          <div dangerouslySetInnerHTML={{ __html: split.interest.markdownHtml }} />
        )}
        <div>
          <ContentColumn content={content} />
        </div>
      </div>
    </>
  );
}
