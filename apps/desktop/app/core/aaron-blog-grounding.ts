// 潮汐信笺 → ClioTalk/SideAsk grounding adapter.
//
// The same shape as the Endfield adapter (app/core/endfield-grounding.js):
// while 潮汐信笺 is the SideAsk anchor, every question first searches the
// aaronlau.me corpus and the results become ClioTalk's existing grounding
// sources ([S1]…[Sn]). The corpus is the blog's own chunk index (ai6/rag.json,
// written by the blog generator), ranked by app/shared/blog-rag-runtime.js:
//   1. on the desk server  (/api/aaron-blog/retrieve, verified + cached pack);
//   2. offline, in the browser, over the pack the reader keeps in IndexedDB;
//   3. failing both, the last evidence this adapter retrieved (fallback).
//
// Nothing here calls a model, and nothing private enters the query: only the
// question text and the public post id the reader is showing.

import { tr } from "./config.ts";
import { arrangeWindowAssistantSplit, updateSideAskSourceChrome } from "./window-manager.ts";
window.AISystem6AaronBlogGrounding = (() => {
  const DEFAULT_LIMIT = 8;

  type AaronBlogScope = { type: string; id: string; title: string; date: string };
  type ErrorLike = { name?: string; message?: string } | null | undefined;
  type AaronBlogPrediction = { label?: string; status?: string };
  type AaronBlogSearchResult = {
    id?: string;
    para?: number;
    title?: string;
    date?: string;
    heading?: string;
    text?: string;
    url?: string;
    kind?: string;
    long?: boolean;
    appScope?: boolean;
    prediction?: AaronBlogPrediction | null;
  };
  type AaronBlogGroundingSource = {
    kind: string;
    label: string;
    key: string;
    index: number;
    citation: string;
    text: string;
    url: string;
    postId: string;
    para: number;
    quote: string;
    date: string;
    docKind: string;
    prediction: unknown;
    speaker: string;
    context: unknown[];
  };
  type AaronBlogGrounded = { sources: Array<AaronBlogGroundingSource>; sourceCount: number };
  type AaronBlogOutcome = {
    ok: boolean;
    error?: string;
    results: Array<AaronBlogSearchResult>;
    yearRelaxed?: boolean;
    order?: string;
    offline?: boolean;
  };
  type AaronBlogLatest = {
    query: string;
    results: Array<AaronBlogSearchResult>;
    grounding: AaronBlogGrounded | null;
    fallback: boolean;
    offline: boolean;
    yearRelaxed: boolean;
    order: string;
    error: string;
    scope: AaronBlogScope;
  };
  type AaronBlogRagRuntime = NonNullable<Window["AISystem6BlogRagRuntime"]>;
  type AppFramesSession = {
    session(windowName: string): {
      deliverIntent(message: { intent: string; options: Record<string, unknown> }): Promise<{ ok?: boolean }>;
    } | null | undefined;
  };

  let scope: AaronBlogScope = { type: "blog", id: "", title: "", date: "" };
  // Which corpus the retrieval asks for (「多语料检索」). "aaronlau" is the
  // desk's original corpus and the default: with it, requests carry no corpus
  // parameter at all, so the server's answers are byte-identical to before.
  // 文思泉涌's SideAsk anchor (its own lane) sets another id — say
  // "appscope" — before asking; an unconfigured one comes back as
  // corpus_not_configured and surfaces as a failed retrieval, not as silence.
  let corpusId = "";
  let latest: AaronBlogLatest = {
    query: "",
    results: [],
    grounding: null,
    fallback: false,
    offline: false,
    yearRelaxed: false,
    order: "relevance",
    error: "",
    scope,
  };
  let localIndex: { stamp: string; index: ReturnType<AaronBlogRagRuntime["buildIndex"]> } | null = null;

  function normalizeText(value: unknown): string {
    return String(value || "").trim();
  }

  // The answer rules, the evidence notes and the citation URL are the blog's
  // shared contract (app/shared/blog-rag-runtime.js); 「问这个博客」 on
  // aaronlau.me builds its prompt from the same functions.
  const runtime = () => window.AISystem6BlogRagRuntime;

  function kindNote(result: AaronBlogSearchResult, zh: boolean): string {
    if (result.prediction) {
      const state = result.prediction.label || result.prediction.status || "";
      return zh ? `预言账本·${state}` : `prediction · ${result.prediction.status || state}`;
    }
    if (result.long || result.kind === "long") {
      if (result.appScope) return zh ? "长文·原载 App-scope" : "long read · first published on App-scope";
      return zh ? "长文" : "long read";
    }
    if (result.kind === "note") return zh ? "笔记" : "note";
    if (result.appScope) return zh ? "App-scope 旧文" : "App-scope archive";
    return "";
  }

  /**
   * Map one retrieval result to a ClioTalk grounding source.
   * `index` is zero-based.
   */
  function resultToSource(result: AaronBlogSearchResult, index: number): AaronBlogGroundingSource {
    const id = normalizeText(result.id);
    const para = Number.isInteger(result.para) ? result.para as number : -1;
    const title = normalizeText(result.title) || id || "aaronlau.me";
    const date = normalizeText(result.date);
    const label = [date, title, normalizeText(result.heading)].filter(Boolean).join(" · ");
    const text = normalizeText(result.text);
    return {
      kind: "aaronBlog",
      label,
      key: `aaronBlog:${id}:${para}:${index + 1}`,
      index: index + 1,
      citation: `[S${index + 1}]`,
      text,
      url: normalizeText(runtime()?.citationUrl?.(result) || result.url),
      postId: id,
      para,
      quote: text.slice(0, 32),
      date,
      docKind: normalizeText(result.kind) || "post",
      prediction: result.prediction || null,
      speaker: "",
      context: [],
    };
  }

  function buildFromResults(results: Array<AaronBlogSearchResult>): AaronBlogGrounded {
    const list = Array.isArray(results) ? results.slice(0, 24) : [];
    const sources = list.map(resultToSource);
    return { sources, sourceCount: sources.length };
  }

  function toSideAskContext(
    query: string,
    results: Array<AaronBlogSearchResult>,
    options: { lang?: string; scope?: Partial<AaronBlogScope> | null; yearRelaxed?: boolean; order?: string; offline?: boolean } = {},
  ): string {
    const zh = options.lang !== "en";
    const activeScope = options.scope || scope;
    const grounded = buildFromResults(results);
    const rules = runtime()?.answerRules?.(zh ? "zh" : "en") || [];
    const heading = [zh
      ? "以下编号证据检索自 aaronlau.me（Aaron Lau／韩栖的博客：日更推送、长文、预言账本）。回答规则："
      : "The numbered evidence below was retrieved from aaronlau.me (Aaron Lau's blog: daily posts, long reads, the prediction ledger). Rules for the answer:",
    ...rules.map((rule, index) => `${index + 1}. ${rule}`)].join("\n");
    const notes = [];
    if (activeScope?.type === "post" && activeScope.title) {
      notes.push(zh
        ? `用户正在读《${activeScope.title}》（${activeScope.date || ""}），这篇的段落排在前面。`
        : `The user is reading “${activeScope.title}” (${activeScope.date || ""}); its paragraphs come first.`);
    }
    notes.push(...(runtime()?.evidenceNotes?.({ yearRelaxed: options.yearRelaxed, order: options.order, results: grounded.sources }, zh ? "zh" : "en") || []));
    if (options.offline) {
      notes.push(zh ? "（本次检索用的是已同步的离线内容包。）" : "(This search used the offline pack synced earlier.)");
    }
    const body = grounded.sources.map((source, index) => {
      const result: AaronBlogSearchResult = results[index] || {};
      const note = kindNote(result, zh);
      const head = `${source.citation} ${source.date} 《${normalizeText(result.title)}》${note ? `（${note}）` : ""}${result.heading ? ` / ${result.heading}` : ""}`;
      return `${head}\n${source.text}`;
    }).join("\n\n");
    if (!body) {
      return [
        heading,
        zh
          ? `这次检索在博客语料里没有找到相关原文${query ? `（问题：${query}）` : ""}。直接告诉用户：博客里没有写过这个话题（至少按这个说法检索不到），不要凭常识替作者作答；可以建议换个关键词或年份。`
          : `The search found nothing about this in the blog corpus${query ? ` (question: ${query})` : ""}. Tell the user plainly that the blog has not written about it (at least not in these words); do not answer for the author from general knowledge. Suggest another keyword or year.`,
      ].join("\n\n");
    }
    return [heading, ...notes, query ? (zh ? `用户问题：${query}` : `Question: ${query}`) : "", body].filter(Boolean).join("\n\n");
  }

  function requestOptions(options: { limit?: number; docId?: string } = {}) {
    return {
      limit: Math.min(Math.max(Number(options.limit || DEFAULT_LIMIT), 1), 24),
      docId: options.docId !== undefined ? options.docId : (scope.type === "post" ? scope.id : ""),
    };
  }

  /**
   * Ask the desk server's retrieval route (the same fixed, session-free
   * /api/aaron-blog door the reader syncs through, reached through the
   * service boundary) and shape the result.
   */
  async function searchForSideAsk(
    query: string,
    options: { signal?: AbortSignal; limit?: number; docId?: string } = {},
  ): Promise<AaronBlogOutcome> {
    const normalized = normalizeText(query);
    const { limit, docId } = requestOptions(options);
    const requestService = window.AISystem6Capabilities?.requestService;
    if (!requestService) {
      return { ok: false, error: "shared-request-service-unavailable", results: [] };
    }
    try {
      const response = await requestService("aaron-blog.search", {
        query: normalized,
        limit: String(limit),
        ...(docId ? { doc: docId } : {}),
        // The default corpus travels unnamed: the server's own default keeps
        // every existing request byte-identical.
        ...(corpusId && corpusId !== "aaronlau" ? { corpus: corpusId } : {}),
        signal: options.signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        return { ok: false, error: payload.detail || payload.error || `HTTP ${response.status}`, results: [] };
      }
      return {
        ok: true,
        results: Array.isArray(payload.results) ? payload.results : [],
        yearRelaxed: payload.yearRelaxed === true,
        order: payload.order || "relevance",
        offline: payload.pack?.offline === true,
      };
    } catch (error) {
      if ((error as ErrorLike)?.name === "AbortError") throw error;
      return { ok: false, error: String((error as ErrorLike)?.message || error || "search-failed"), results: [] };
    }
  }

  /**
   * Offline path: rank the pack 潮汐信笺 keeps in IndexedDB with the same
   * runtime the server uses.
   */
  async function searchLocally(query: string, options: { signal?: AbortSignal; limit?: number; docId?: string } = {}): Promise<AaronBlogOutcome> {
    const runtime = window.AISystem6BlogRagRuntime;
    // 潮汐信笺 is an extracted app: its cached pack is bridge state in the
    // desk's own apps database, read here by the desk (not through the frame).
    const readPack = window.AISystem6AppBridgeHost?.readState;
    if (!runtime || typeof readPack !== "function") return { ok: false, error: "offline-pack-unavailable", results: [] };
    try {
      const pack = await readPack("tidal-letters", "pack:rag");
      if (!pack || !runtime.validatePack(pack)) return { ok: false, error: "offline-pack-unavailable", results: [] };
      const stamp = `${pack.generatedAt || ""}:${pack.chunks.length}`;
      if (!localIndex || localIndex.stamp !== stamp) localIndex = { stamp, index: runtime.buildIndex(pack) };
      const found = runtime.search(localIndex.index, normalizeText(query), requestOptions(options));
      return { ok: true, results: found.results, yearRelaxed: found.yearRelaxed, order: found.order, offline: true };
    } catch (error) {
      return { ok: false, error: String((error as ErrorLike)?.message || error || "offline-search-failed"), results: [] };
    }
  }

  /**
   * Called right before a SideAsk message is sent while 潮汐信笺 is the
   * anchor: retrieve fresh evidence for the CURRENT question.
   */
  async function prepare(query: string, options: { signal?: AbortSignal } = {}): Promise<AaronBlogLatest> {
    const normalized = normalizeText(query);
    if (!normalized) return latest;
    let result = await searchForSideAsk(normalized, options);
    if (!result.ok) {
      // The offline pack in IndexedDB is 潮汐信笺's own corpus; another
      // corpus's question must not be answered from it.
      const local = corpusId && corpusId !== "aaronlau"
        ? { ok: false, error: "offline-pack-unavailable", results: [] }
        : await searchLocally(normalized, options);
      if (local.ok) result = local;
      else result = { ...result, error: [result.error, local.error].filter(Boolean).join("; ") };
    }
    if (result.ok) {
      latest = {
        query: normalized,
        results: result.results,
        grounding: buildFromResults(result.results),
        fallback: false,
        offline: result.offline === true,
        yearRelaxed: result.yearRelaxed === true,
        order: result.order || "relevance",
        error: "",
        scope: { ...scope },
      };
      return latest;
    }
    const previous = latest.results;
    latest = {
      query: normalized,
      results: previous,
      grounding: buildFromResults(previous),
      fallback: previous.length > 0,
      offline: false,
      yearRelaxed: false,
      order: latest.order,
      error: result.error || "",
      scope: { ...scope },
    };
    return latest;
  }

  /**
   * Set what the next questions are about: the whole blog, or one post.
   */
  function setScope(next: { type?: string; id?: string; title?: string; date?: string } = {}) {
    scope = next.type === "post" && next.id
      ? { type: "post", id: String(next.id), title: String(next.title || ""), date: String(next.date || "") }
      : { type: "blog", id: "", title: "", date: "" };
    return { ...scope };
  }

  /**
   * Point the retrieval at a corpus: "" (or "aaronlau") is the desk's own
   * blog corpus and sends no corpus parameter; any other id travels as
   * ?corpus= and the server decides whether it is configured. The corpus is
   * the asker's choice, not the document's — it survives scope changes.
   */
  function setCorpus(id: string) {
    corpusId = normalizeText(id);
    return corpusId;
  }

  function getCorpus() {
    return corpusId;
  }

  /**
   * The whole SideAsk anchor context for the evidence of the last question.
   */
  function anchorContext(language = "zh") {
    const zh = language === "zh";
    const body = toSideAskContext(latest.query, latest.results, {
      lang: zh ? "zh" : "en",
      scope: latest.scope,
      yearRelaxed: latest.yearRelaxed,
      order: latest.order,
      offline: latest.offline,
    });
    if (!latest.fallback) return body;
    return `${body}\n\n${zh
      ? "（本次检索没有成功，以上是上一个问题检索到的证据；不足以回答时请直说。）"
      : "(This search failed; the evidence above is from the previous question. Say so if it does not answer this one.)"}`;
  }

  /**
   * A chip or [Sn] was clicked: open the post in 潮汐信笺 (opening the window
   * when it is not on the desk) and mark the cited paragraph; fall back to the
   * aaronlau.me page.
   */
  async function reveal(source: { url?: string; postId?: string; para?: number; quote?: string } = {}) {
    const openSite = () => { if (source.url) window.open(source.url, "_blank", "noopener,noreferrer"); return false; };
    try {
      // The reader is an extracted app: open its window and deliver the
      // cited block to it (intent "reveal"); the app answers whether it showed.
      await window.AISystem6WindowManager.openWindow("aaronBlog");
      const session = (window.AISystem6AppFrames as AppFramesSession | undefined)?.session("aaronBlog");
      const delivered = session ? await session.deliverIntent({ intent: "reveal", options: { postId: source.postId, para: source.para, quote: source.quote } }) : { ok: false };
      const shown = delivered.ok === true;
      return shown ? true : openSite();
    } catch {
      return openSite();
    }
  }

  function getScope() {
    return { ...scope };
  }

  function snapshot() {
    return latest;
  }

  return Object.freeze({
    searchForSideAsk,
    searchLocally,
    buildFromResults,
    toSideAskContext,
    anchorContext,
    reveal,
    prepare,
    snapshot,
    setScope,
    getScope,
    setCorpus,
    getCorpus,
  });
})();
// SideAsk's anchor registry (anchorHook in chat-messages.js): while
// 潮汐信笺 is the anchor, each question is prepared here first, and a chip of
// kind "aaronBlog" reveals its paragraph here.
window.AISystem6SideAskAnchors = Object.assign(window.AISystem6SideAskAnchors || {}, {
  aaronBlog: Object.freeze({
    prepare: (query: string, signal?: AbortSignal) => window.AISystem6AaronBlogGrounding.prepare(query, { signal }).catch(() => null),
    grounding: () => window.AISystem6AaronBlogGrounding.snapshot().grounding,
    context: (language?: string) => window.AISystem6AaronBlogGrounding.anchorContext(language),
    label: () => {
      const g = window.AISystem6AaronBlogGrounding;
      const name = (typeof tr === "function" && tr("aaron_blog_label")) || "潮汐信笺";
      const scope = g.getScope?.();
      return scope?.type === "post" && scope.title ? `${name} / ${scope.title}` : `${name} / ${(typeof tr === "function" && tr("aaron_blog_whole")) || "Whole blog"}`;
    },
    reveal: (source: { url?: string; postId?: string; para?: number; quote?: string }) => window.AISystem6AaronBlogGrounding.reveal(source),
    // The reader's "ask in SideAsk" (intent.dispatch { appId: "sideAsk", source }):
    // the desk sets the scope, pairs the windows and prefills the question.
    ask: async (
      source: { scope?: string; postId?: string; title?: string; date?: string; quote?: string } = {},
      { windowName = "aaronBlog" }: { windowName?: string } = {},
    ) => {
      const g = window.AISystem6AaronBlogGrounding;
      g.setScope(source.scope === "post" && source.postId
        ? { type: "post", id: source.postId, title: source.title, date: source.date }
        : { type: "blog" });
      if (typeof arrangeWindowAssistantSplit !== "function") return false;
      const paired = await arrangeWindowAssistantSplit(windowName);
      if (typeof updateSideAskSourceChrome === "function") updateSideAskSourceChrome();
      const input = document.querySelector<HTMLTextAreaElement>("#prompt");
      if (input && source.quote) {
        input.value = `「${String(source.quote)}」\n`;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      input?.focus();
      return paired;
    },
  }),
});
window.AISystem6AaronBlogGroundingLoaded = true;
