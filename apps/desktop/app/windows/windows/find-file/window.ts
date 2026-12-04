// @ts-check
// Find… — one search across the whole desk (lazy; the menu row says Find…).
//
// Find File used to look at the mounted project only, Search Conversations
// matched chat titles only, and Key Caps was a third place to look for a
// command. This is one window with one field. It ranks, in one list grouped by
// kind: projects (names), documents and their sections (text), scraps,
// Stickies, ClioTalk conversations (titles and message text) and commands.
// Every hit opens the thing in place: a project in its Finder window, a
// section in the writing window at that heading, a conversation in ClioTalk at
// that message, a command by running it.
//
// Matching is words-in-a-name first, then words-in-the-text, over what is
// already in memory. Nothing is indexed for this. If the embedding store
// already holds chunks for the mounted project and the route that made them is
// local, the hits are re-ranked by them a moment later; with no chunks, or a
// hosted route (the query would leave the machine), that step does not run.
//
// Searcher stays the web-sources tool (findpath.js). The window, its loader and
// the open-find-file command keep their ids: this module owns what they call.

import { h } from "preact";
import { activeAbortController, activeChatFileId, activeProjectId, chatFiles, cloudConfig, cloudCredentialReady, conversation, findFileResults, isProjectMounted, isSubscriptionCloudProvider, localModelState, projectDisplayName, projects, ragChunks, scraps, selectedScrapIds, assignSelectedChatFileId, assignSelectedDocumentFolderId, assignSelectedFindFileIndex, assignSelectedFolderId, assignSelectedProjectId, assignSelectedProjectRootItemId, assignSelectedScrapId, assignSelectedScrapStack, findFileCountEl, findFileQueryInput, findFileResultsEl, findFileScopeEl, selectedFindFileIndex, teachTextBodyInput } from "../../../../app.ts";
import { revealSelectOpenTapHint } from "../../../core/balloon-help.ts";
import { findInClioTalkConversation, assignClioTalkFindMatchIndex, assignClioTalkFindQuery, } from "../../../core/chat-messages.ts";
import { paintDeskIsland, tr } from "../../../core/config.ts";
import { currentHostedEmbeddingRoute, rankChunksForQuery } from "../../../core/context-retrieval.ts";
import { switchProject } from "../../../core/desktop-runtime.ts";
import { deskStickies } from "../../../core/held-place.ts";
import { stripMarkdownSectionId } from "../../../core/markdown.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { updateMenuState } from "../../../core/window-manager.ts";
import { openChatFile, openTextFile } from "../../../features/documents-chat.ts";
import { getFolderPath } from "../../../features/project-disk.ts";
import { scrapDocumentText } from "../../../features/scrapbook.ts";
import { finderCoarsePointer } from "../../../shared/finder-rows.ts";
import { drawInto } from "../../slot.ts";
import { FindFileResultView } from "./view.tsx";
import { renderProjectDisks } from "../project-disk/window.ts";
import { scrollTextareaToOffset } from "../review-desk/window.ts";
import { renderScraps } from "../scrapbook/window.ts";

const DESK_FIND_KINDS = ["project", "document", "section", "scrap", "sticky", "conversation", "command"] as const;
const DESK_FIND_GROUP_LIMIT = 8;
let deskFindToken = 0;
let deskFindTimer: ReturnType<typeof setTimeout> | 0 = 0;
let deskFindCommandsReady: Promise<unknown> | null = null;

interface DeskFindHit {
  kind: string;
  id: string;
  sourceId?: string | undefined;
  projectId?: string | undefined;
  name: string;
  path?: string | undefined;
  modifiedAt?: string | undefined;
  snippet?: string | undefined;
  open?: (() => Promise<unknown> | unknown) | undefined;
  reveal?: (() => Promise<unknown> | unknown) | null | undefined;
  score?: number | undefined;
  [field: string]: unknown;
}

interface DeskFindSticky {
  id: string;
  text?: string;
  done?: boolean;
  kind?: string;
  inbox?: boolean;
  projectName?: string;
  projectId?: string;
  updatedAt?: string;
  createdAt?: string;
  [field: string]: unknown;
}

function deskFindNorm(value: unknown): string {
  return String(value || "").toLocaleLowerCase();
}

/**
 * Every word must be somewhere; a hit in the name outranks one in the text,
 * the start of a name outranks the middle, and the whole name outranks both.
 */
function deskFindScore(words: string[], name: unknown, body: unknown = ""): number {
  const title = deskFindNorm(name);
  const text = deskFindNorm(body);
  let score = 0;
  for (const word of words) {
    const at = title.indexOf(word);
    if (at >= 0) score += at === 0 ? 100 : /[\s\-_/·.:：—]/.test(title[at - 1] ?? "") ? 80 : 60;
    else if (text.includes(word)) score += 20;
    else return 0;
  }
  if (title && title === words.join(" ")) score += 50;
  return score;
}

function deskFindSnippet(words: string[], text: unknown): string {
  const source = String(text || "").replace(/\s+/g, " ");
  const lower = deskFindNorm(source);
  const at = Math.max(0, Math.min(...words.map((word) => (lower.indexOf(word) < 0 ? Infinity : lower.indexOf(word)))));
  if (!Number.isFinite(at)) return "";
  const start = Math.max(0, at - 24);
  return `${start ? "…" : ""}${source.slice(start, start + 90)}${source.length > start + 90 ? "…" : ""}`;
}

function deskFindProjectName(projectId: unknown): string {
  const project = projects.find((item) => item.id === projectId);
  return project ? projectDisplayName(project) : "";
}

function deskFindFilePath(file: Record<string, unknown>): string {
  const folder =
    file.folderId && typeof getFolderPath === "function"
      ? getFolderPath(String(file.folderId), String(file.projectId || "")).join(" / ")
      : "";
  return [deskFindProjectName(file.projectId), folder].filter(Boolean).join(" / ");
}

// Markdown headings with their offsets, the same shape the writing window
// reads (a trailing {#id} is not part of the title).
function deskFindSections(body: unknown): Array<{ title: string; offset: number; end: number }> {
  const sections: Array<{ title: string; offset: number; end: number }> = [];
  const pattern = /^(#{1,6})[ \t]+(.+?)[ \t]*$/gm;
  const text = String(body);
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const rawTitle = match[2] ?? "";
    const title = typeof stripMarkdownSectionId === "function" ? stripMarkdownSectionId(rawTitle) : rawTitle;
    const last = sections[sections.length - 1];
    if (last) last.end = match.index;
    sections.push({ title, offset: match.index, end: String(body).length });
  }
  return sections;
}

async function deskFindMount(projectId: unknown): Promise<boolean> {
  if (isProjectMounted && activeProjectId === projectId) return true;
  await switchProject(projectId as string | null | undefined);
  return isProjectMounted && activeProjectId === projectId;
}

function deskFindRevealIn(
  projectId: unknown,
  patch: { folderId?: string; fileId?: string | null; rootId?: string | null },
): () => Promise<void> {
  return async () => {
    if (!(await deskFindMount(projectId))) return;
    assignSelectedFolderId(patch.folderId ?? "all");
    assignSelectedChatFileId(patch.fileId ?? null);
    assignSelectedDocumentFolderId(null);
    assignSelectedProjectRootItemId(patch.rootId ?? null);
    renderProjectDisks();
    window.AISystem6WindowManager.openWindow("projects");
  };
}

function deskFindOpenSection(
  file: Record<string, unknown>,
  section: { title: string; offset: number } | null,
): () => Promise<void> {
  return async () => {
    if (!(await deskFindMount(file.projectId))) return;
    openTextFile(String(file.id || ""));
    const input = typeof teachTextBodyInput !== "undefined" ? teachTextBodyInput : null;
    if (!input || !section) return;
    // The window may still be settling its own focus; aim once it has.
    requestAnimationFrame(() => {
      const current = deskFindSections(input.value).find((item) => item.title === section.title) || section;
      const lineEnd = input.value.indexOf("\n", current.offset);
      const end = lineEnd < 0 ? input.value.length : lineEnd;
      input.focus({ preventScroll: true });
      input.setSelectionRange(current.offset, end);
      scrollTextareaToOffset(input, current.offset);
    });
  };
}

function deskFindOpenConversation(
  file: Record<string, unknown>,
  words: string[],
  messageId: string,
): () => Promise<void> {
  return async () => {
    if (!(await deskFindMount(file.projectId))) return;
    if (typeof activeAbortController !== "undefined" && activeAbortController) {
      setStatus(
        tr(
          "task_already_running",
          (typeof localModelState !== "undefined" && localModelState?.task) || tr("working_locally"),
        ),
      );
      return;
    }
    await window.AISystem6WindowManager.openWindow("assistant");
    if (activeChatFileId !== file.id) {
      assignSelectedChatFileId(typeof file.id === "string" ? file.id : null);
      await openChatFile();
    }
    window.AISystem6ClioTalkShell?.refresh?.();
    if (!messageId) return;
    // ClioTalk's own in-conversation find knows how to centre a message: aim it
    // at this one by choosing which match it is on.
    const matches = conversation.filter((message) => deskFindNorm(message?.content).includes(words[0] ?? ""));
    assignClioTalkFindQuery(words[0] ?? "");
    assignClioTalkFindMatchIndex(Math.max(
      0,
      matches.findIndex((message) => message.id === messageId),
    ));
    await findInClioTalkConversation(words[0] ?? "", { prompt: false, advance: false });
  };
}

function deskFindCandidates(words: string[]): DeskFindHit[] {
  const hits: DeskFindHit[] = [];
  const push = (hit: DeskFindHit, score: number, boost = 0) => {
    if (score > 0)
      hits.push({ ...hit, score: score + boost + (hit.projectId && hit.projectId === activeProjectId ? 5 : 0) });
  };

  (projects as ProjectRecord[]).forEach((project) => {
    const name = projectDisplayName(project);
    push(
      {
        kind: "project",
        id: project.id,
        projectId: project.id,
        name,
        path: tr("find_group_project"),
        modifiedAt: project.updatedAt || project.createdAt,
        open: async () => {
          assignSelectedProjectId(project.id);
          await switchProject(project.id);
          renderProjectDisks();
          window.AISystem6WindowManager.openWindow("projects");
        },
        reveal: null,
      },
      deskFindScore(words, name),
    );
  });

  (chatFiles as Array<ChatFileRecord & { type?: string; projectId?: string; folderId?: string }>).forEach((file) => {
    const fileId = String(file.id || "");
    const fileName = file.name || tr("untitled");
    if (file.type === "text") {
      const body = file.body || "";
      const path = deskFindFilePath(file);
      const base: DeskFindHit = {
        kind: "document",
        id: fileId,
        sourceId: fileId,
        projectId: file.projectId,
        name: fileName,
        modifiedAt: file.updatedAt || file.createdAt,
        reveal: deskFindRevealIn(file.projectId, { folderId: file.folderId || "all", fileId: fileId || null }),
      };
      const nameScore = deskFindScore(words, fileName);
      let documentListed = false;
      if (nameScore) {
        documentListed = true;
        push({ ...base, kind: "document", name: fileName, path, open: deskFindOpenSection(file, null) }, nameScore);
      }
      const sections = deskFindSections(body);
      const first = sections[0]?.offset ?? body.length;
      if (!documentListed) {
        const introScore = deskFindScore(words, "", body.slice(0, first));
        if (introScore) {
          documentListed = true;
          push(
            {
              ...base,
              kind: "document",
              name: fileName,
              path,
              snippet: deskFindSnippet(words, body.slice(0, first)),
              open: deskFindOpenSection(file, null),
            },
            introScore,
          );
        }
      }
      sections.slice(0, 200).forEach((section) => {
        const score = deskFindScore(words, section.title, body.slice(section.offset, section.end));
        if (!score) return;
        push(
          {
            ...base,
            kind: "section",
            id: `${fileId}#${section.offset}`,
            name: section.title || fileName,
            path: [path, fileName].filter(Boolean).join(" / "),
            snippet: deskFindNorm(section.title).includes(words[0] ?? "")
              ? ""
              : deskFindSnippet(words, body.slice(section.offset, section.end)),
            open: deskFindOpenSection(file, section),
          },
          score,
        );
      });
      return;
    }
    if (!Array.isArray(file.messages)) return;
    const all = file.messages.map((message) => String(message?.content || "")).join("\n");
    const score = deskFindScore(words, fileName, all);
    if (!score) return;
    const message = file.messages.find((item) => words.every((word) => deskFindNorm(item?.content).includes(word)));
    push(
      {
        kind: "conversation",
        id: fileId,
        sourceId: fileId,
        projectId: file.projectId,
        name: fileName,
        path: deskFindFilePath(file),
        modifiedAt: file.updatedAt || file.createdAt,
        snippet:
          message && !deskFindNorm(fileName).includes(words[0] ?? "") ? deskFindSnippet(words, message.content) : "",
        open: deskFindOpenConversation(file, words, message?.id || ""),
        reveal: deskFindRevealIn(file.projectId, { folderId: file.folderId || "all", fileId: fileId || null }),
      },
      score,
    );
  });

  (
    scraps as Array<
      DeskRecord & {
        projectId?: string;
        selectedText?: string;
        sourceName?: string;
        sourceUrl?: string;
        tags?: string[];
      }
    >
  ).forEach((scrap) => {
    const scrapId = String(scrap.id || "");
    const name = scrap.title || tr("untitled");
    const text = (typeof scrapDocumentText === "function" ? scrapDocumentText(scrap) : "") || scrap.selectedText || "";
    push(
      {
        kind: "scrap",
        id: scrapId,
        sourceId: scrapId,
        projectId: scrap.projectId,
        name,
        path: [deskFindProjectName(scrap.projectId), tr("scrapbook_label")].filter(Boolean).join(" / "),
        modifiedAt: scrap.updatedAt || scrap.createdAt,
        snippet: deskFindNorm(name).includes(words[0] ?? "") ? "" : deskFindSnippet(words, text),
        open: async () => {
          if (!(await deskFindMount(scrap.projectId))) return;
          assignSelectedScrapId(scrapId || null);
          selectedScrapIds.clear();
          if (scrapId) selectedScrapIds.add(scrapId);
          assignSelectedScrapStack("all");
          if (typeof renderScraps === "function") renderScraps();
          window.AISystem6WindowManager.openWindow("scrapbook");
        },
        reveal: deskFindRevealIn(scrap.projectId, { rootId: "scrapbook" }),
      },
      deskFindScore(words, name, text),
    );
  });

  (deskStickies as DeskFindSticky[]).forEach((sticky) => {
    const text = String(sticky.text || "");
    const name =
      text
        .split("\n")
        .find((line) => line.trim())
        ?.trim() || tr("untitled");
    const view = sticky.done
      ? "done"
      : sticky.kind === "action"
        ? "next"
        : sticky.kind === "held"
          ? "held"
          : sticky.inbox
            ? "inbox"
            : "notes";
    push(
      {
        kind: "sticky",
        id: sticky.id,
        name: name.slice(0, 120),
        path: sticky.projectName || deskFindProjectName(sticky.projectId) || tr("find_group_sticky"),
        modifiedAt: sticky.updatedAt || sticky.createdAt,
        snippet: text.trim() === name ? "" : deskFindSnippet(words, text),
        open: async () => {
          await window.AISystem6LazyLoader.ensureTodoDaModule();
          await (window.AISystem6Stickies as { open?(view: string, id: string): unknown } | undefined)?.open?.(
            view,
            sticky.id,
          );
        },
        reveal: null,
      },
      deskFindScore(words, name, text),
    );
  });

  const rows = window.AISystem6CommandSheet?.rows?.() || [];
  rows.forEach((row) => {
    if (!row.enabled || row.action === "open-find-file") return;
    push(
      {
        kind: "command",
        id: `cmd:${row.action}`,
        name: row.label,
        path: [row.menu, row.key].filter(Boolean).join(" · "),
        open: async () => {
          await window.AISystem6WindowManager.closeWindow("findFile");
          window.AISystem6Actions.handleAction(row.action);
        },
        reveal: null,
      },
      deskFindScore(words, row.label, row.menu),
    );
  });
  return hits;
}

// One list, grouped by kind: groups ordered by their best hit, rows by score
// then recency, each group capped so one kind cannot bury the rest.
function deskFindArrange(hits: DeskFindHit[]): DeskFindHit[] {
  const groups = new Map<string, DeskFindHit[]>();
  hits.forEach((hit) => {
    if (!groups.has(hit.kind)) groups.set(hit.kind, []);
    groups.get(hit.kind)?.push(hit);
  });
  const order = [...groups.entries()].map(([kind, rows]) => {
    rows.sort(
      (a, b) => (b.score ?? 0) - (a.score ?? 0) || String(b.modifiedAt || "").localeCompare(String(a.modifiedAt || "")),
    );
    return { kind, rows: rows.slice(0, DESK_FIND_GROUP_LIMIT), best: rows[0]?.score ?? 0 };
  });
  order.sort(
    (a, b) =>
      b.best - a.best ||
      DESK_FIND_KINDS.indexOf(a.kind as (typeof DESK_FIND_KINDS)[number]) -
        DESK_FIND_KINDS.indexOf(b.kind as (typeof DESK_FIND_KINDS)[number]),
  );
  return order.flatMap((group) => group.rows);
}

function deskFindRouteIsLocal(): boolean {
  if (typeof currentHostedEmbeddingRoute === "function" && currentHostedEmbeddingRoute()) return false;
  const cloud =
    typeof cloudConfig !== "undefined" &&
    cloudConfig?.active &&
    typeof cloudCredentialReady === "function" &&
    cloudCredentialReady();
  if (!cloud) return true;
  // `cloud` is only truthy when `cloudConfig?.active` was, so cloudConfig is set here.
  const provider = cloudConfig!.provider;
  return (
    provider === "deepseek" ||
    provider === "anthropic" ||
    (typeof isSubscriptionCloudProvider === "function" && isSubscriptionCloudProvider())
  );
}

async function deskFindRerank(token: number): Promise<void> {
  if (!isProjectMounted || !activeProjectId || typeof rankChunksForQuery !== "function") return;
  const mine = ragChunks.filter((chunk) => chunk.projectId === activeProjectId && Array.isArray(chunk.embedding));
  if (!mine.length || !deskFindRouteIsLocal()) return;
  const query = findFileQueryInput?.value.trim() || "";
  await rankChunksForQuery(query);
  if (token !== deskFindToken) return;
  const best = new Map<string, number>();
  mine.forEach((chunk: RagChunk & { fileId?: string; chatFileId?: string; sourceId?: string }) => {
    const id = chunk.fileId || chunk.chatFileId || chunk.sourceId;
    // A chunk the ranking pass did not score has no lastQueryScore: 0, never > 0.
    const score = chunk.lastQueryScore ?? 0;
    if (id && score > 0) best.set(id, Math.max(best.get(id) || 0, score));
  });
  if (!best.size) return;
  const picked = getSelectedFindFileResult();
  const boosted = (findFileResults as DeskFindHit[]).map((hit) =>
    hit.sourceId && best.has(hit.sourceId)
      ? { ...hit, score: (hit.score ?? 0) + (best.get(hit.sourceId) ?? 0) * 60 }
      : hit,
  );
  findFileResults.splice(0, findFileResults.length, ...deskFindArrange(boosted as DeskFindHit[]));
  const at = picked ? findFileResults.findIndex((hit) => hit.id === picked.id) : -1;
  assignSelectedFindFileIndex(findFileResults.length ? Math.max(0, at) : null);
  renderFindFileResults();
}

export async function runFindFileSearch(): Promise<void> {
  const token = ++deskFindToken;
  const words = deskFindNorm(findFileQueryInput?.value.trim()).split(/\s+/).filter(Boolean);
  findFileResults.splice(0, findFileResults.length);
  assignSelectedFindFileIndex(null);
  if (words.length) {
    // Commands are Key Caps' rows, read from the live menus.
    deskFindCommandsReady ||= window.AISystem6LazyLoader.ensureCommandSheetModule().catch(() => {});
    await deskFindCommandsReady;
    if (token !== deskFindToken) return;
    findFileResults.push(...deskFindArrange(deskFindCandidates(words)));
    assignSelectedFindFileIndex(findFileResults.length ? 0 : null);
  }
  renderFindFileResults();
  if (words.length && findFileResults.length) deskFindRerank(token).catch(() => {});
}

const DESK_FIND_GROUP_KEYS: Record<string, string> = {
  project: "find_group_project",
  document: "find_group_document",
  section: "find_group_section",
  scrap: "find_group_scrap",
  sticky: "find_group_sticky",
  conversation: "find_group_conversation",
  command: "find_group_command",
};

// Open / Reveal grey and say why, like Searcher's, instead of scolding after a click.
export function syncFindFileActions(): void {
  const hit = getSelectedFindFileResult();
  const pane = findFileResultsEl?.closest(".find-file-pane");
  if (!pane) return;
  const query = findFileQueryInput?.value.trim() || "";
  const why = !query || !findFileResults.length ? "balloon_find_file_needs_search" : "balloon_find_file_needs_result";
  pane
    .querySelectorAll('[data-action="open-selected-find-file"], [data-action="reveal-selected-find-file"]')
    .forEach((button) => {
      const element = button as HTMLButtonElement;
      const enabled = !!hit && (element.dataset.action === "open-selected-find-file" || !!hit.reveal);
      element.disabled = !enabled;
      element.classList.toggle("is-disabled", !enabled);
      element.dataset.balloonHelpDisabled = why;
      element.dataset.grayAffordance = enabled ? "0" : "1";
    });
}

function renderFindFileResults(): void {
  if (!findFileResultsEl) return;
  if (findFileScopeEl) findFileScopeEl.textContent = tr("find_scope_desk");
  if (findFileCountEl) findFileCountEl.textContent = tr("items_count", findFileResults.length);
  findFileResultsEl.replaceChildren();

  if (!findFileQueryInput?.value.trim() || !findFileResults.length) {
    const asked = !!findFileQueryInput?.value.trim();
    // A tappable next step, so the eye does not stop on a dead note.
    paintDeskIsland(
      "projectDiskEmpty",
      findFileResultsEl,
      asked
        ? {
            message: String(tr("find_file_no_results")),
            actionLabel: String(tr("open_project_disks")),
            action: "open-project-disks",
            className: "empty-folder-note empty-next-note",
          }
        : {
            message: String(tr("find_file_empty")),
            actionLabel: String(tr("type_a_query")),
            buttonClassName: "btn",
            className: "empty-folder-note empty-next-note",
            onAction: () => {
              findFileQueryInput?.focus?.();
              findFileQueryInput?.select?.();
            },
          },
    );
    syncFindFileActions();
    return;
  }

  let lastKind = "";
  (findFileResults as DeskFindHit[]).forEach((result, index) => {
    if (result.kind !== lastKind) {
      lastKind = result.kind;
      const heading = document.createElement("div");
      heading.className = "find-file-group";
      heading.setAttribute("role", "presentation");
      heading.textContent = tr(DESK_FIND_GROUP_KEYS[result.kind] || "");
      findFileResultsEl?.append(heading);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = `find-file-result${index === selectedFindFileIndex ? " is-selected" : ""}`;
    button.dataset.kind = result.kind;
    const modified = result.modifiedAt ? new Date(result.modifiedAt).toLocaleString() : "";
    drawInto(
      button,
      "findFile:result",
      h(FindFileResultView, {
        name: String(result.name ?? ""),
        path: String(result.path ?? ""),
        snippet: String(result.snippet ?? ""),
        modified,
      }),
    );
    button.addEventListener("click", (event) => {
      if (selectedFindFileIndex === index && finderCoarsePointer()) {
        openFindFileResult(result as DeskFindHit);
        return;
      }
      assignSelectedFindFileIndex(index);
      const hintDetail = event.detail;
      renderFindFileResults();
      updateMenuState();
      const next = findFileResultsEl?.querySelector<HTMLElement>(".find-file-result.is-selected");
      revealSelectOpenTapHint(next, { detail: hintDetail });
    });
    button.addEventListener("dblclick", () => openFindFileResult(result as DeskFindHit));
    findFileResultsEl?.append(button);
  });
  syncFindFileActions();
}

export function getSelectedFindFileResult(): DeskFindHit | null {
  if (selectedFindFileIndex === null) return null;
  return (findFileResults[selectedFindFileIndex] as DeskFindHit | undefined) ?? null;
}

function openFindFileResult(result: DeskFindHit | null): void {
  if (!result) {
    setStatus(tr("select_find_file_first"));
    return;
  }
  Promise.resolve(result.open?.()).catch((error) => console.warn("Find: could not open the hit.", error));
}

export function openSelectedFindFileResult(): void {
  openFindFileResult(getSelectedFindFileResult());
}

export function revealSelectedFindFileResult(): void {
  const result = getSelectedFindFileResult();
  if (!result) {
    setStatus(tr("select_find_file_first"));
    return;
  }
  result.reveal?.();
}

// Type, arrows, Return opens, Escape closes. The field keeps focus the whole
// time, so the list is driven from it.
export function wireDeskFind(): void {
  if (!findFileQueryInput || findFileQueryInput.dataset.deskFind) return;
  findFileQueryInput.dataset.deskFind = "1";
  findFileQueryInput.addEventListener("input", () => {
    clearTimeout(deskFindTimer as ReturnType<typeof setTimeout>);
    deskFindTimer = setTimeout(runFindFileSearch, 90);
  });
  // On the window, not the field: the window can hold focus for a moment after
  // it opens, and Escape has to close it from there too.
  (findFileQueryInput.closest(".find-file-window") || findFileQueryInput).addEventListener("keydown", (event) => {
    const keyboardEvent = event as KeyboardEvent;
    if (keyboardEvent.isComposing) return;
    if (keyboardEvent.key === "ArrowDown" || keyboardEvent.key === "ArrowUp") {
      if (
        keyboardEvent.target !== findFileQueryInput &&
        !(keyboardEvent.target as Element).closest?.(".find-file-results")
      )
        return;
      if (!findFileResults.length) return;
      keyboardEvent.preventDefault();
      const step = keyboardEvent.key === "ArrowDown" ? 1 : -1;
      assignSelectedFindFileIndex(((selectedFindFileIndex ?? (step > 0 ? -1 : 0)) + step + findFileResults.length) % findFileResults.length);
      renderFindFileResults();
      findFileResultsEl?.querySelector(".find-file-result.is-selected")?.scrollIntoView({ block: "nearest" });
    } else if (keyboardEvent.key === "Escape") {
      keyboardEvent.preventDefault();
      window.AISystem6WindowManager.closeWindow("findFile");
    }
  });
}

const findFileWindow = {
  runFindFileSearch,
  syncFindFileActions,
  getSelectedFindFileResult,
  openSelectedFindFileResult,
  revealSelectedFindFileResult,
  wireDeskFind,
} as const;

export function installFindFileWindow(): void {
  Object.assign(window, findFileWindow);
  // The classic module wired the field and the window's keys when it loaded;
  // this window loads with that module, so it wires then too.
  wireDeskFind();
}
