// @ts-check
// Browser adapter for the pure Writing Agent runtime.
// It coordinates one model run but never saves, inserts, exports, or commits output.

import { activeProjectId, attachedClipIds, currentLanguage, lastRetrievedContextItems, rememberInput, sideAskEnabled } from "../../app.ts";
import { assertClioTaskInvocationActive, buildPayload, createClioTaskInvocation, sendLocalModelTask, updateClioTaskInvocation, type ClioTaskInvocation, type ClioTalkRequestOptions, type ModelPayload } from "./chat-messages.ts";
import { rankChunksForQuery } from "./context-retrieval.ts";
import { isMultiFinderMode } from "./multi-finder.ts";
import { exposeDeskGlobals } from "./desk-globals.ts";
import { scrapDocumentText } from "../features/scrapbook.ts";
import { getActiveProject, getDocumentTabs, getProjectScraps, hasMountedFileDiskContext } from "../features/project-disk.ts";

export const writingAgentToolRegistry = window.AISystem6WritingAgentRuntime.createToolRegistry({ maxRounds: 3 });

// A signal handed in by the caller. Some callers pass a controller-like
// object, so its abort capability is probed rather than assumed.
type WritingAgentSignal = AbortSignal & { abort?: () => void };

// What a caller of runWritingTask may pass. Unknown fields ride along to
// buildPayload and sendLocalModelTask unchanged.
export interface WritingTaskOptions extends ClioTalkRequestOptions {
  invocation?: WritingTaskInvocation;
  callBudget?: Record<string, unknown> | null;
  projectId?: string;
  taskKind?: string;
  retryOf?: string;
  continueFromMessageId?: string;
  userInput?: string;
  userText?: string;
  selection?: unknown;
  signal?: WritingAgentSignal;
  requiresProject?: boolean;
  sourceScope?: unknown;
  sourceIds?: unknown;
  citationIds?: unknown;
  skipContext?: boolean;
  temporaryChat?: boolean;
  payload?: WritingAgentModelPayload;
  disableAgentTools?: boolean;
  onToken?: (snapshot: string) => void;
  onToolActivity?: (calls: unknown[]) => void;
  [option: string]: unknown;
}

// The ClioTalk task invocation (chat-messages createClioTaskInvocation).
type WritingTaskInvocation = ClioTaskInvocation;

// The run input this adapter hands the coordinator; the hooks get it back.
interface WritingAgentRunInput {
  projectId: string;
  taskKind: string;
  policyVersion: unknown;
  sourceScope: unknown;
  retryOf: string;
  userText: string;
  selection: unknown;
  signal?: WritingAgentSignal;
  requiresProject: boolean;
  options: WritingTaskOptions;
}

// A chat-completions payload (chat-messages buildPayload).
type WritingAgentModelPayload = Omit<ModelPayload, "messages"> & { messages?: ModelPayload["messages"] | WritingAgentMessage[] };

interface WritingAgentMessage {
  role?: string;
  content?: unknown;
  [field: string]: unknown;
}

// What sendLocalModelTask resolves to, as far as the tool loop reads it.
interface WritingAgentModelResult {
  text?: unknown;
  responseId?: unknown;
  responseApi?: unknown;
  message?: { content?: unknown; [field: string]: unknown } | null;
  toolCalls?: unknown;
  [field: string]: unknown;
}

// One item of the evidence packet (retrieval-runtime normalizeEvidence).
interface WritingAgentEvidence {
  text: string;
  score?: number;
  citation?: string;
  citationId?: string;
  [field: string]: unknown;
}

interface WritingAgentDocMapSnapshot {
  projectId: string;
  docMapId: string;
  title: string;
  sourceLabel: string;
  markdown: string;
}

interface WritingAgentScrapSnapshot {
  projectId: string;
  scrapId: string;
  title: string;
  body: string;
  sourceId: string;
  sourceTitle: string;
  tags: string[];
}

interface WritingAgentDraftSnapshot {
  projectId: string;
  draftId: string;
  title: string;
  headings: string[];
  bodyChars: number;
}

interface WritingAgentTermSnapshot {
  projectId: string;
  term: string;
  definition: string;
  kind: string;
}

interface WritingAgentProjectTools {
  docMaps: WritingAgentDocMapSnapshot[];
  scraps: WritingAgentScrapSnapshot[];
  drafts: WritingAgentDraftSnapshot[];
  terms: WritingAgentTermSnapshot[];
}

// What preflight and retrieve prepared, merged by the coordinator.
interface WritingAgentPrepared {
  payload?: WritingAgentModelPayload;
  allowedEffects?: string[];
  evidence?: unknown[];
  projectTools?: Partial<WritingAgentProjectTools>;
}

// The context every tool's run() receives from the tool loop.
interface WritingAgentToolContext {
  projectId?: string;
  sourceScope?: unknown;
  evidence?: WritingAgentEvidence[];
  projectTools?: Partial<WritingAgentProjectTools>;
  allowedEffects?: string[];
}

export function writingAgentSourceScope(options: WritingTaskOptions = {}): unknown {
  if (options.sourceScope) return options.sourceScope;
  return {
    sourceIds: Array.isArray(options.sourceIds) ? options.sourceIds : [],
    citationIds: Array.isArray(options.citationIds) ? options.citationIds : [],
  };
}

export function writingAgentEvidenceSnapshot(projectId: string, sourceScope: unknown): unknown[] {
  const runtime = window.AISystem6RetrievalRuntime;
  const retrievedAt = new Date().toISOString();
  return (lastRetrievedContextItems || [])
    .filter((item) => item?.included !== false && !item?.excluded)
    .map((item) => runtime.normalizeEvidence(item, { projectId, retrievedAt }))
    .filter((item) => runtime.evidenceBelongsToScope(item, {
      projectId,
      ...window.AISystem6WritingAgentRuntime.normalizeSourceScope(sourceScope),
    }));
}

export function writingAgentClip(value: unknown, maxChars: number = 12000): string {
  const text = String(value || "");
  return text.length > maxChars ? `${text.slice(0, Math.max(0, maxChars - 1))}…` : text;
}

export function writingAgentProjectToolContext(projectId: string): WritingAgentProjectTools {
  const project = typeof getActiveProject === "function" ? getActiveProject() : null;
  if (!project || String(project.id || "") !== String(projectId || "")) {
    return { docMaps: [], scraps: [], drafts: [], terms: [] };
  }
  const docMaps = (typeof getDocumentTabs === "function" ? getDocumentTabs("docMap", project) : [])
    .map((tab): WritingAgentDocMapSnapshot => {
      const storedMap = tab?.state?.map || tab?.map || null;
      const map = isWritingAgentDocMap(storedMap) ? storedMap : null;
      const markdown = map && typeof window.formatDocMapMarkdown === "function"
        ? window.formatDocMapMarkdown(map)
        : JSON.stringify(map || tab?.state || {});
      return {
        projectId,
        docMapId: String(tab?.id || ""),
        title: String(tab?.title || map?.title || ""),
        sourceLabel: String(map?.sourceLabel || ""),
        markdown: writingAgentClip(markdown, 16000),
      };
    });
  const projectScraps = typeof getProjectScraps === "function" ? getProjectScraps() : [];
  const scrapSnapshot = projectScraps.map((scrap): WritingAgentScrapSnapshot => ({
    projectId,
    scrapId: String(scrap?.id || ""),
    title: String(scrap?.title || ""),
    body: writingAgentClip((typeof scrapDocumentText === "function" ? scrapDocumentText(scrap) : scrap?.body) || scrap?.selectedText || "", 8000),
    sourceId: String(scrap?.sourceId || ""),
    sourceTitle: String(scrap?.sourceTitle || ""),
    tags: Array.isArray(scrap?.tags) ? scrap.tags.slice(0, 12).map(String) : [],
  }));
  const drafts = (Array.isArray(project.drafts) ? project.drafts : []).map((draft, index): WritingAgentDraftSnapshot => ({
    projectId,
    draftId: String(draft?.id || `draft-${index + 1}`),
    title: String(draft?.title || draft?.sectionTitle || ""),
    headings: String(draft?.body || "")
      .split("\n")
      .map((line) => line.match(/^#{1,6}\s+(.+)/)?.[1]?.trim() || "")
      .filter(Boolean)
      .slice(0, 24),
    bodyChars: String(draft?.body || "").length,
  }));
  const terms = (Array.isArray(project.dictionaryTerms) ? project.dictionaryTerms : []).map((term): WritingAgentTermSnapshot => ({
    projectId,
    term: String(term?.term || ""),
    definition: writingAgentClip(term?.definition || term?.chineseExplanation || "", 1200),
    kind: String(term?.kind || ""),
  }));
  return { docMaps, scraps: scrapSnapshot, drafts, terms };
}

// A stored DocMap snapshot is a plain object.
function isWritingAgentDocMap(value: unknown): value is { title?: unknown; sourceLabel?: unknown; [field: string]: unknown } {
  return !!value && typeof value === "object";
}

// An agent run record (writing-agent-runtime) is a plain object.
function isWritingAgentRunRecord(value: unknown): value is NonNullable<Window["lastWritingAgentRun"]> {
  return !!value && typeof value === "object";
}

export function writingAgentTextMatches(item: object, query: string | undefined): boolean {
  const needle = String(query || "").trim().toLocaleLowerCase();
  if (!needle) return true;
  return JSON.stringify(item).toLocaleLowerCase().includes(needle);
}

export function registerWritingAgentTools() {
  const evidenceArraySchema = {
    type: "array",
    items: {
      type: "object",
      required: ["projectId", "sourceId", "chunkId", "text"],
      properties: {
        projectId: { type: "string" },
        sourceId: { type: "string" },
        chunkId: { type: "string" },
        text: { type: "string" },
        citation: { type: "string" },
        score: { type: "number" },
      },
      additionalProperties: true,
    },
  };

  writingAgentToolRegistry.register({
    name: "searchProjectSources",
    description: "Search only the evidence packet assembled for the active project.",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: {
        query: { type: "string", minLength: 1, maxLength: 2000 },
        count: { type: "integer", minimum: 1, maximum: 12 },
      },
      additionalProperties: false,
    },
    outputSchema: evidenceArraySchema,
    scope: ["project", "source"],
    effect: "read",
    timeoutMs: 8000,
    maxResults: 12,
    run(context: WritingAgentToolContext, input: { query: string; count?: number }) {
      const runtime = window.AISystem6RetrievalRuntime;
      const words = runtime.getQueryWords(input.query);
      const count = input.count ?? 6;
      const data = (context.evidence || [])
        .map((item) => ({ ...item, score: Math.max(Number(item.score || 0), runtime.keywordScore(item.text, words)) }))
        .filter((item) => item.score > 0)
        .sort((left, right) => right.score - left.score)
        .slice(0, count);
      return { data, provenance: data, truncated: data.length >= count };
    },
  });

  writingAgentToolRegistry.register({
    name: "readSourceDocMap",
    description: "Read a saved DocMap snapshot from the active project without changing it.",
    inputSchema: {
      type: "object",
      properties: {
        docMapId: { type: "string", maxLength: 160 },
        query: { type: "string", maxLength: 1000 },
      },
      additionalProperties: false,
    },
    outputSchema: { type: "array", items: { type: "object", additionalProperties: true } },
    scope: ["project", "docmap"],
    effect: "read",
    timeoutMs: 2000,
    maxResults: 6,
    run(context: WritingAgentToolContext, input: { docMapId?: string; query?: string }) {
      const data = (context.projectTools?.docMaps || [])
        .filter((item) => !input.docMapId || item.docMapId === input.docMapId)
        .filter((item) => writingAgentTextMatches(item, input.query))
        .slice(0, 6);
      return { data, provenance: [], truncated: data.length >= 6 };
    },
  });

  writingAgentToolRegistry.register({
    name: "readProjectScrap",
    description: "Read matching Scrapbook clips from the active project snapshot.",
    inputSchema: {
      type: "object",
      properties: {
        scrapId: { type: "string", maxLength: 160 },
        query: { type: "string", maxLength: 1000 },
        count: { type: "integer", minimum: 1, maximum: 12 },
      },
      additionalProperties: false,
    },
    outputSchema: { type: "array", items: { type: "object", additionalProperties: true } },
    scope: ["project", "scrap"],
    effect: "read",
    timeoutMs: 2000,
    maxResults: 12,
    run(context: WritingAgentToolContext, input: { scrapId?: string; query?: string; count?: number }) {
      const count = input.count ?? 6;
      const data = (context.projectTools?.scraps || [])
        .filter((item) => !input.scrapId || item.scrapId === input.scrapId)
        .filter((item) => writingAgentTextMatches(item, input.query))
        .slice(0, count);
      return { data, provenance: [], truncated: data.length >= count };
    },
  });

  writingAgentToolRegistry.register({
    name: "readDraftStructure",
    description: "Read section titles, headings, and sizes for active-project drafts; never read or overwrite the manuscript body.",
    inputSchema: {
      type: "object",
      properties: { draftId: { type: "string", maxLength: 160 } },
      additionalProperties: false,
    },
    outputSchema: { type: "array", items: { type: "object", additionalProperties: true } },
    scope: ["project", "draft"],
    effect: "read",
    timeoutMs: 2000,
    maxResults: 24,
    run(context: WritingAgentToolContext, input: { draftId?: string }) {
      const data = (context.projectTools?.drafts || [])
        .filter((item) => !input.draftId || item.draftId === input.draftId)
        .slice(0, 24);
      return { data, provenance: [], truncated: data.length >= 24 };
    },
  });

  writingAgentToolRegistry.register({
    name: "checkExistingCitation",
    description: "Check whether a citation is present in the already-authorized evidence packet.",
    inputSchema: {
      type: "object",
      required: ["citationId"],
      properties: { citationId: { type: "string", minLength: 1, maxLength: 160 } },
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      required: ["exists", "citationId", "matches"],
      properties: {
        exists: { type: "boolean" },
        citationId: { type: "string" },
        matches: evidenceArraySchema,
      },
      additionalProperties: false,
    },
    scope: ["project", "source"],
    effect: "read",
    timeoutMs: 2000,
    maxResults: 12,
    run(context: WritingAgentToolContext, input: { citationId: string }) {
      const matches = (context.evidence || []).filter((item) =>
        item.citation === input.citationId || item.citationId === input.citationId
      );
      return {
        data: { exists: matches.length > 0, citationId: input.citationId, matches },
        provenance: matches,
        truncated: false,
      };
    },
  });

  writingAgentToolRegistry.register({
    name: "readProjectTerms",
    description: "Read terminology explicitly saved in the active project's dictionary.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", maxLength: 500 },
        count: { type: "integer", minimum: 1, maximum: 24 },
      },
      additionalProperties: false,
    },
    outputSchema: { type: "array", items: { type: "object", additionalProperties: true } },
    scope: ["project", "terms"],
    effect: "read",
    timeoutMs: 2000,
    maxResults: 24,
    run(context: WritingAgentToolContext, input: { query?: string; count?: number }) {
      const count = input.count ?? 12;
      const data = (context.projectTools?.terms || [])
        .filter((item) => writingAgentTextMatches(item, input.query))
        .slice(0, count);
      return { data, provenance: [], truncated: data.length >= count };
    },
  });

  writingAgentToolRegistry.register({
    name: "readCitation",
    description: "Read one citation from the already-authorized evidence packet.",
    inputSchema: {
      type: "object",
      required: ["citationId"],
      properties: { citationId: { type: "string", minLength: 1, maxLength: 160 } },
      additionalProperties: false,
    },
    outputSchema: evidenceArraySchema,
    scope: ["project", "source"],
    effect: "read",
    timeoutMs: 2000,
    maxResults: 12,
    run(context: WritingAgentToolContext, input: { citationId: string }) {
      const data = (context.evidence || []).filter((item) => item.citation === input.citationId);
      return { data, provenance: data, truncated: false };
    },
  });

  writingAgentToolRegistry.register({
    name: "proposeResearchNote",
    description: "Propose a temporary claim/source working note, keeping attribution, inference, personal experience, counterevidence and gaps distinct. Citation presence is not fact verification. Never saves a file.",
    inputSchema: {
      type: "object", required: ["claims"], additionalProperties: false,
      properties: {
        claims: {
          type: "array", minItems: 1, maxItems: 12,
          items: {
            type: "object", required: ["statement", "kind"], additionalProperties: false,
            properties: {
              statement: { type: "string", minLength: 1, maxLength: 2000 },
              kind: { enum: ["source-statement", "personal-experience", "inference", "unresolved"] },
              citationIds: { type: "array", maxItems: 12, items: { type: "string", minLength: 1, maxLength: 160 } },
              counterCitationIds: { type: "array", maxItems: 12, items: { type: "string", minLength: 1, maxLength: 160 } },
              limitation: { type: "string", maxLength: 2000 },
            },
          },
        },
      },
    },
    outputSchema: { type: "object", additionalProperties: true },
    scope: ["project", "source"], effect: "proposal", timeoutMs: 2000, maxResults: 12,
    run(context: WritingAgentToolContext, input: { claims: unknown[] }) {
      return window.AISystem6WritingAgentRuntime.proposeResearchNote(context, input.claims);
    },
  });

  writingAgentToolRegistry.register({
    name: "proposeManuscriptPatch",
    description: "Create a temporary manuscript patch proposal without applying it.",
    inputSchema: {
      type: "object",
      required: ["target", "replacement", "reason"],
      properties: {
        target: { type: "string", minLength: 1, maxLength: 12000 },
        replacement: { type: "string", maxLength: 24000 },
        reason: { type: "string", minLength: 1, maxLength: 2000 },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      required: ["kind", "status", "target", "replacement", "reason"],
      properties: {
        kind: { const: "manuscript-patch" },
        status: { const: "proposal" },
        target: { type: "string" },
        replacement: { type: "string" },
        reason: { type: "string" },
      },
      additionalProperties: false,
    },
    scope: ["project", "manuscript"],
    effect: "proposal",
    timeoutMs: 2000,
    maxResults: 1,
    run(context: WritingAgentToolContext, input: { target: string; replacement: string; reason: string }) {
      return {
        data: { kind: "manuscript-patch", status: "proposal", ...input },
        provenance: [],
        truncated: false,
      };
    },
  });
}

registerWritingAgentTools();

export const browserWritingAgentCoordinator = window.AISystem6WritingAgentRuntime.createWritingAgentCoordinator({
  preflight(input: WritingAgentRunInput) {
    const effect = "proposal";
    const projectId = String(input.projectId || "");
    if (input.requiresProject && !projectId) throw new Error("A mounted project is required for this writing task.");
    return {
      effect,
      allowedEffects: ["read", "proposal"],
      skipRetrieval: input.options?.skipContext === true || input.options?.temporaryChat === true,
    };
  },
  async retrieve(input: WritingAgentRunInput) {
    const { userText, signal, options = {} } = input;
    const sideAskChat = sideAskEnabled && !isMultiFinderMode();
    const shouldRank = !sideAskChat
      && (rememberInput.checked || attachedClipIds.size > 0 || hasMountedFileDiskContext());
    if (shouldRank) await rankChunksForQuery(userText, signal);
    assertClioTaskInvocationActive(options.invocation, signal, true);
    // buildPayload is async (compaction preparation runs before assembly). It
    // was awaited nowhere, so `prepared.payload` was a Promise: spreading it
    // in generate() produced an empty messages array and the tool loop asked
    // the model with only its own instructions — every ClioTalk send ended in
    // "The AI request failed" while the real payload resolved unseen.
    const payload = options.payload || await buildPayload(userText, { ...options, taskKind: input.taskKind });
    return {
      payload,
      evidence: writingAgentEvidenceSnapshot(input.projectId, input.sourceScope),
      projectTools: writingAgentProjectToolContext(input.projectId),
    };
  },
  async generate(input: WritingAgentRunInput, run: unknown, prepared: WritingAgentPrepared) {
    const payload: WritingAgentModelPayload = prepared.payload || await buildPayload(input.userText, {
      ...input.options,
      taskKind: input.taskKind,
    });
    const taskKind = String(input.taskKind || "").toLowerCase();
    const supportsInteractiveTools = !!input.projectId
      && input.options?.disableAgentTools !== true
      && !payload.response_format
      && /^(chat|sideask|reader|scrapbook|docmap-question)$/.test(taskKind);
    if (!supportsInteractiveTools) {
      const result = await sendLocalModelTask({
        ...input.options,
        userText: input.userText,
        signal: input.signal,
        taskKind: input.taskKind,
        payload,
      });
      return { output: result.text, modelResult: result };
    }

    const runtime = window.AISystem6WritingAgentRuntime;
    const providerTools = runtime.providerToolDefinitions(
      writingAgentToolRegistry.list(),
      prepared.allowedEffects
    );
    const { tools: _ignoredTools, tool_choice: _ignoredToolChoice, ...payloadWithoutTools } = payload;
    const messages: WritingAgentMessage[] = Array.isArray(payloadWithoutTools.messages)
      ? Array.from(payloadWithoutTools.messages, (message) => ({ ...message }))
      : [];
    messages.push({ role: "system", content: "Use project tools to resolve an important evidence gap, not to reach a call count. Search for counterevidence as well as support. An existing citation verifies presence only, not whether a claim follows. For research, use proposeResearchNote to link major claims to the passages you actually read; it is a temporary working note, not an extra final deliverable. Revise the claim when evidence changes. For edits, examine claim/evidence, then structure, then sentences; do not request more tools when the current evidence suffices." });
    let appendedToolResults = 0;
    let lastResult: WritingAgentModelResult | null = null;
    let activeResponseId = "";
    let activeResponseApi = "";
    // Text the earlier rounds already streamed. Each round reports cumulative
    // snapshots of its own turn, so without this prefix round two would erase
    // what round one wrote on screen, and stopping mid-loop would keep only
    // the last fragment instead of everything the writer had already read.
    let streamedPrefix = "";
    const listener = typeof input.options?.onToken === "function" ? input.options.onToken : null;
    const onToken = listener ? (snapshot: unknown) => listener(streamedPrefix + String(snapshot || "")) : undefined;
    const loopResult = await writingAgentToolRegistry.runToolLoop({
      maxRounds: 3,
      signal: input.signal,
      callBudget: input.options?.invocation?.callBudget || input.options?.callBudget,
      context: {
        projectId: input.projectId,
        sourceScope: input.sourceScope,
        evidence: prepared.evidence || [],
        projectTools: prepared.projectTools || {},
        allowedEffects: prepared.allowedEffects || ["read", "proposal"],
      },
      async next({ toolResults = [], toolsDisabled = false, stopReason = "" }: { toolResults?: Array<{ id?: unknown; name?: unknown; result?: unknown }>; toolsDisabled?: boolean; stopReason?: string } = {}) {
        toolResults.slice(appendedToolResults).forEach((entry) => {
          messages.push({
            role: "tool",
            tool_call_id: entry.id,
            name: entry.name,
            content: JSON.stringify(entry.result),
          });
        });
        appendedToolResults = toolResults.length;
        if (toolsDisabled) {
          messages.push({ role: "system", content: `Tool research stopped: ${stopReason}. Synthesize from the passages actually read. Repeated calls add no evidence. Distinguish attributed statements, inference and unresolved gaps; narrow or withdraw a claim contradicted by the material. If an important gap remains, state it concisely rather than claiming verification or completion. Do not add scores, self-praise, a second deliverable, independent-reader feedback or an aloud-reading claim.` });
        }
        const modelPayload = {
          ...payloadWithoutTools,
          messages,
          ...(activeResponseId && activeResponseApi ? {
            _lmstudio_previous_response_id: activeResponseId,
            _lmstudio_previous_response_api: activeResponseApi,
          } : {}),
          ...(toolsDisabled || !providerTools.length
            ? {}
            : { tools: providerTools, tool_choice: "auto" }),
        };
        let roundResult: WritingAgentModelResult;
        try {
          roundResult = await sendLocalModelTask({
            ...input.options,
            userText: input.userText,
            signal: input.signal,
            taskKind: input.taskKind,
            payload: modelPayload,
            onToken,
            // Every round of the loop streams when someone is watching the text
            // arrive. Waiting for a whole tool loop in silence is what made the
            // Stop button useless: there was nothing yet to keep.
            streamPreference: onToken ? "stream" : "json",
          });
        } catch (error) {
          // A stopped or broken round reports only its own partial text. The
          // writer already read the earlier rounds, so the kept reply has to
          // start where they started, not at the last round's first word.
          if (streamedPrefix && typeof error === "object" && error !== null) {
            const failure: { partialContent?: unknown } = error;
            const roundPartial = String(failure?.partialContent || "");
            failure.partialContent = (streamedPrefix + roundPartial).replace(/\s+$/, "");
          }
          throw error;
        }
        lastResult = roundResult;
        activeResponseId = String(roundResult.responseId || "");
        activeResponseApi = String(roundResult.responseApi || "");
        const roundText = String(roundResult.text || "");
        const combinedText = streamedPrefix + roundText;
        const calls = runtime.normalizeProviderToolCalls(roundResult.message);
        if (!calls.length) return { done: true, output: combinedText };
        // The caller owns the surface; the loop only says which tool is about to
        // run. Nothing here draws, so a task with no listener costs nothing.
        input.options?.onToolActivity?.(calls);
        messages.push({
          role: "assistant",
          content: roundResult.message?.content || null,
          tool_calls: roundResult.toolCalls,
        });
        if (roundText.trim()) streamedPrefix = `${combinedText.replace(/\s+$/, "")}\n\n`;
        return { calls, output: combinedText };
      },
    });
    const result: WritingAgentModelResult = lastResult || { text: String(loopResult.output || "") };
    return {
      output: String(loopResult.output ?? result.text ?? ""),
      modelResult: result,
      toolCalls: loopResult.toolCalls,
      toolLoopTruncated: loopResult.truncated === true,
      toolLoopStopReason: loopResult.stopReason || "complete",
    };
  },
  onTransition(run: NonNullable<Window["lastWritingAgentRun"]>, state: unknown, input: WritingAgentRunInput | undefined) {
    window.lastWritingAgentRun = run;
    // The pure run record has no abort handle; the real cancel path is the
    // caller's signal (owned by activeAbortController in the chat/long-task
    // runtimes). Hand the signal's abort capability through when it exists;
    // otherwise assistant-activity falls back to the live activeAbortController.
    const signal = input?.signal;
    window.AISystem6AssistantActivity?.reportRunTransition?.(run, state, {
      cancel: signal && typeof signal.abort === "function" ? () => signal.abort?.() : null,
    });
  },
});

export async function runWritingTask(options: WritingTaskOptions = {}): Promise<unknown> {
  const invocation: WritingTaskInvocation = options.invocation || createClioTaskInvocation(options);
  invocation.callBudget = invocation.callBudget || options.callBudget || window.AISystem6WritingAgentRuntime.createWritingCallBudget();
  options = { ...options, invocation, callBudget: invocation.callBudget, projectId: invocation.projectId };
  const taskKind = String(options.taskKind || "chat");
  const projectId = String(options.projectId || activeProjectId || "");
  window.lastWritingAgentGenerated = null;
  try {
    const policyFile = window.AISystem6PromptFilesRuntime?.resolvePromptFile?.("system.model-boundaries", null, currentLanguage);
    const result = await browserWritingAgentCoordinator.run({
      projectId,
      taskKind,
      policyVersion: (policyFile && "hash" in policyFile ? policyFile.hash : undefined) || "",
      sourceScope: writingAgentSourceScope(options),
      retryOf: options.retryOf || options.continueFromMessageId || "",
      userText: String(options.userInput || options.userText || ""),
      selection: options.selection || null,
      signal: options.signal,
      requiresProject: options.requiresProject === true,
      options,
    });
    window.lastWritingAgentRun = result.run;
    // What the loop did, kept where the reply renderer can reach it: the tool
    // calls it made, and whether it stopped with more it wanted to read. The
    // second one used to be computed and dropped, which let a shortened answer
    // arrive looking complete.
    window.lastWritingAgentGenerated = result.generated || null;
    invocation.generated = result.generated || null;
    updateClioTaskInvocation(invocation, {
      agentRun: window.AISystem6WritingAgentRuntime.snapshotAgentRun(result.run),
      callBudget: window.AISystem6WritingAgentRuntime.snapshotWritingCallBudget(invocation.callBudget),
    });
    return result.output;
  } catch (error) {
    window.AISystem6WritingAgentRuntime.stopWritingCallBudget(invocation.callBudget, error);
    const agentRun = typeof error === "object" && error !== null && "agentRun" in error ? error.agentRun : undefined;
    if (isWritingAgentRunRecord(agentRun)) {
      window.lastWritingAgentRun = agentRun;
      updateClioTaskInvocation(invocation, {
        agentRun: window.AISystem6WritingAgentRuntime.snapshotAgentRun(agentRun),
        callBudget: window.AISystem6WritingAgentRuntime.snapshotWritingCallBudget(invocation.callBudget),
      });
    }
    throw error;
  }
}

window.AISystem6WritingAgent = Object.freeze({
  runWritingTask,
  toolRegistry: writingAgentToolRegistry,
});


// Read by code outside the module graph (islands bundles, vendor and head
// scripts, Swift shells, lazy presence checks).
exposeDeskGlobals({
  get runWritingTask() { return runWritingTask; },
});
