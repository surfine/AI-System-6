// Searcher's DeepSeek provider: one server-side Responses API web_search call
// returns a cited answer plus the search results. The answer is model output
// and stays temporary; sources keep flowing through Reader, so snippets are
// never treated as evidence.

import "../helpers/desk-source.mjs"; // first: it and the harness import each other
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("web-search-answer");
const wireup = read("app/core/wireup.js");
const index = read("index.html");
const router = read("apps/server/server/router.ts");
const webSearch = read("apps/server/server/web-search.ts");
const searchAnswerRoute = read("apps/server/server/routes/search-answer.ts");
const persistence = read("app/core/persistence-status.js");
const outlineClaim = read("app/features/outline-claim.js");
const selectionServices = read("app/features/selection-services.js");
const actions = read("app/core/actions.js");
const menus = read("app/data/menus.js");
const chatMessages = read("app/core/chat-messages.js");
const modelStream = read("app/core/model-stream.js");
const cloudChat = read("apps/server/server/routes/cloud-chat.ts");
const windowsCss = read("styles/10-windows.css");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

test.assertIncludes(
  index,
  '<option value="deepseek" data-i18n="search_deepseek">DeepSeek</option>',
  "Chooser offers the DeepSeek search provider"
);
// The DeepSeek provider, run through the booted desk: the service call, the
// transport fields, the stream reader, the citations and the answer's honesty
// labels. The page's own services are replaced with same-shaped fakes.
{
  const { createFindPathVm, stubSearchServices } = await import("../helpers/find-path-vm.mjs");
  const vmw = await createFindPathVm();
  stubSearchServices(vmw);
  await vmw.run('searchFindPath("needle", 0)');
  const first = vmw.run("window.__searchCalls[0]");
  test.assert(
    first[0] === "search.remote" && first[1].query === "needle" && first[1].limit === 5,
    "Searcher calls the online-answer route through the service capability",
  );
  test.assert(
    vmw.run('findPathProviderEl.textContent') === vmw.run('tr("search_deepseek")'),
    "Searcher labels the DeepSeek provider",
  );
  vmw.run(`
    readWebSearchStream = async () => {
      window.__streamCalled = true;
      return { answer: "Model answer", citations: [{ title: "Cite A", url: "https://a.test/x" }, { url: "https://b.test/y" }] };
    };
    cloudCredentialTransportFields = () => ({ cloud_marker: "yes" });
    searchProviderInput.value = "deepseek";
    findPathResults.length = 0;
    findPathHasSearched = true;
  `);
  const results = await vmw.run('runWebAnswerSearch("query")');
  const answerCall = vmw.run("window.__searchCalls.at(-1)");
  const body = JSON.parse(answerCall[1].init.body);
  test.assert(
    answerCall[0] === "search.remote" && answerCall[1].path === "/api/search/answer",
    "Searcher calls the online-answer route through the service capability",
  );
  test.assert(
    body.mode === "answer" && body.stream === true && body.q === "query",
    "Searcher requests the plain answer mode explicitly and streams it",
  );
  test.assert(body.cloud_marker === "yes", "Searcher forwards BYOK or shared-cloud transport fields");
  test.assert(!("effort" in body), "Searcher does not choose reasoning effort");
  test.assert(vmw.run("window.__streamCalled") === true, "Searcher reads the server-side web-search stream");
  test.assert(
    results.length === 2 && results[0].title === "Cite A" && results[0].url === "https://a.test/x"
      && results[0].site === "a.test" && results[0].snippet === "" && results[1].site === "b.test",
    "DeepSeek citations become the actionable results list",
  );
  test.assert(
    vmw.run("findPathSummaryEl.textContent")
      === `${vmw.run('tr("search_answer_label")')}Model answer${vmw.run('tr("search_answer_note")')}`
      && vmw.run('findPathSummaryEl.querySelector("[data-evidence]")?.getAttribute("data-evidence")') === "0",
    "Searcher warns that online answers are model output, not evidence",
  );
  vmw.run(`
    readWebSearchStream = async () => ({ answer: "Model answer", citations: [] });
    findPathResults.length = 0;
    searchProviderInput.value = "deepseek";
  `);
  await vmw.run('runWebAnswerSearch("query")');
  vmw.run("renderFindPathResults()");
  test.assert(
    vmw.run('findPathResultsEl.querySelector(".find-path-notice")?.textContent') === vmw.run('tr("search_answer_no_sources")'),
    "a citation-free answer gets a tailored notice instead of an empty list",
  );
  vmw.run(`
    findPathResults.length = 0;
    findPathResults.push({ title: "a", url: "https://a.test", site: "a.test", snippet: "" }, { title: "b", url: "https://b.test", site: "b.test", snippet: "" });
    searchProviderInput.value = "deepseek";
    updateFindPathStatusBar();
  `);
  test.assert(
    vmw.run('document.getElementById("find-path-count").textContent') === vmw.run('tr("search_source_count", 2)'),
    "DeepSeek mode counts sources instead of results",
  );
}
test.assertIncludes(wireup, 'searchProviderInput?.value === "deepseek"', "the Searcher submit flow branches into the DeepSeek provider");
test.assertIncludes(webSearch, 'tool_choice: { type: "web_search" }', "the Responses payload forces a server-side web search");
test.assertIncludes(webSearch, '"url_citation"', "cited sources are parsed from output_text annotations");
test.assertIncludes(webSearch, '"web_search_call"', "search results are parsed from web_search_call items");
test.assertIncludes(webSearch, '"deepseek-flash"', "the Responses client pins the currently supported model");
test.assertIncludes(webSearch, "function extractInlineCitations", "citations are extracted from inline markdown links");
test.assertIncludes(webSearch, "function callWebSearchAnswerStream", "the Responses client can stream web-search answers");
test.assertIncludes(webSearch, "streamResponse: true", "the streaming call asks the transport for an unbuffered body");
test.assertIncludes(webSearch, "searchCalls = []", "the payload builder accepts replayed web_search_call items");
test.assertIncludes(webSearch, "stream", "the payload builder can enable streaming");
test.assertIncludes(webSearch, 'WEB_SEARCH_MODES = new Set(["answer", "claim", "clio"])', "the web-search client whitelists answer, claim, and clio modes");
test.assertIncludes(webSearch, "事实核验助手", "claim mode carries a verification instruction");
test.assertIncludes(webSearch, "ClioTalk 的联网回答助手", "clio mode carries a calm writing-companion instruction");
test.assertIncludes(webSearch, 'type: "json_schema"', "claim mode requests schema-enforced structured output");
test.assertIncludes(webSearch, 'name: "claim_verdict"', "the claim verdict schema is named");
test.assertIncludes(webSearch, "evidence_insufficient", "the verdict schema enumerates the conclusion values");
test.assertIncludes(searchAnswerRoute, "preparePublicCloudCall", "the route goes through the BYOK/shared-cloud preflight");
test.assertIncludes(searchAnswerRoute, "Unsupported search mode", "the route rejects unknown search modes");
test.assertIncludes(searchAnswerRoute, "verdict: result.verdict || null", "the route returns the structured verdict envelope");
test.assertIncludes(searchAnswerRoute, "body.stream === true", "the route offers a streaming response");
test.assertIncludes(searchAnswerRoute, "X-Accel-Buffering", "the stream disables Nginx buffering for the VPS");
test.assertIncludes(searchAnswerRoute, "search_calls", "the route forwards replayed web_search_call items");
test.assertIncludes(router, '["POST /api/search/answer", handleSearchAnswer]', "the online-answer route is registered locally");
test.assertIncludes(router, '"POST /api/search/answer",\n', "the online-answer route is registered for the public deployment");
test.assertIncludes(persistence, '"auto", "duckduckgo", "bing", "deepseek"', "the persisted Searcher provider allowlist includes DeepSeek");
test.assertIncludes(outlineClaim, 'requestService("search.remote"', "Review Desk online claim check calls the same server capability");
test.assertIncludes(outlineClaim, 'mode: "claim"', "Review Desk requests the claim verification mode");
test.assertNotIncludes(outlineClaim, 'effort: "low"', "Review Desk does not choose reasoning effort");
test.assertIncludes(outlineClaim, "onlineClaimVerdictFromEnum", "the browser maps the schema verdict enum to localized labels");
test.assertIncludes(outlineClaim, "data?.verdict?.conclusion", "the browser prefers the structured verdict over free-text parsing");
test.assertIncludes(outlineClaim, 'tr("claim_check_online_note")', "online claim cards carry the verify-in-Reader disclaimer");
test.assertIncludes(outlineClaim, "openOnlineCitationInReader", "online claim citations open the source in Reader");
test.assertIncludes(selectionServices, "function runReaderFindSources", "Reader hands its source query to Searcher");
test.assertIncludes(chatMessages, "mode: \"clio\"", "ClioTalk requests the companion web-search mode");
test.assertIncludes(chatMessages, "search_calls: lastClioWebSearchCall", "ClioTalk replays the previous search for follow-ups");
test.assertIncludes(chatMessages, "lastClioWebSearchCall = null", "ClioTalk clears the replay state on a new conversation");
test.assertIncludes(chatMessages, "onDelta", "ClioTalk streams the web-search answer into the pending message");
test.assertIncludes(modelStream, "function readWebSearchStream", "the browser has a shared web-search stream reader");
test.assertNotIncludes(chatMessages, 'effort: "low"', "ClioTalk does not choose reasoning effort");
test.assertIncludes(cloudChat, "resolveTaskPolicy(taskKind)", "cloud chat takes thinking and effort from the one task policy");
test.assertIncludes(cloudChat, "payload.reasoning_effort", "cloud chat sets reasoning effort from the task policy");
test.assertIncludes(chatMessages, "usage_cache_hit", "the cloud usage meter shows cache hits");
test.assertIncludes(chatMessages, "usage_reasoning_tokens", "the cloud usage meter shows reasoning tokens");
test.assertIncludes(chatMessages, "function refreshClioTalkWebSearchToggle", "the Control Panel setting shows or hides the composer switch");
test.assertIncludes(index, 'id="clio-web-search"', "Control Panel Advanced offers the ClioTalk web-search setting");
test.assertIncludes(index, 'id="clio-web-search-toggle"', "the composer offers a per-message web-search switch");
test.assertIncludes(index, 'class="composer-web-search-glyph"', "the ClioTalk web-search switch uses a compact icon glyph");
test.assertIncludes(windowsCss, ".composer-web-search-glyph", "the web-search glyph has an owned sizing rule");
test.assertIncludes(index, 'clio-web-search-toggle is-hidden"', "the ClioTalk web-search switch starts hidden");
test.assertIncludes(chatMessages, 'toggle.classList.toggle("is-hidden", !enabled)', "the Control Panel setting gates the switch's visibility");
test.assertIncludes(persistence, "clioWebSearch:", "the ClioTalk web-search setting persists");
// Reader find-sources command: behaviour in reader.test.mjs.
test.assertIncludes(actions, '"review-facts-section-online"', "the section online claim check action is wired");
test.assertIncludes(actions, '"review-facts-online"', "the manuscript online claim check action is wired");
test.assertIncludes(menus, 'menuItem("review-facts-online"', "the Review Desk menu exposes the online claim check");
test.assertIncludes(index, 'id="reader-find-sources" data-action="reader-find-sources"', "Reader offers Find Related Sources");
test.assertIncludes(index, 'data-action="review-facts-section-online"', "Review Desk offers a section online check");
test.assertIncludes(index, 'data-action="review-facts-online"', "Review Desk offers a manuscript online check");
for (const key of ["search_deepseek", "search_answer_label", "search_answer_note", "search_answer_no_sources", "search_source_count", "review_facts_online", "review_facts_section_online", "find_related_sources", "claim_check_online_note", "claim_verdict_manual", "clio_web_search_setting", "clio_web_search_switch", "clio_web_search_note", "clio_web_search_citations", "usage_cache_hit", "usage_reasoning_tokens"]) {
  test.assertIncludes(en, `${key}:`, `English includes ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese includes ${key}`);
}

// A search that runs out of time has to say so. The route's abort signal is the
// client's disconnect OR its own 120-second timeout, and treating both as "the
// listener left" answered a waiting browser with nothing at all: an SSE stream
// with no error and no done, or a request with no status. The browser has no
// timeout of its own, so that hung until the socket died.
test.assertIncludes(searchAnswerRoute, "signal.aborted && !timeoutHandle.timedOut()", "silence is kept only for a client that actually left");
test.assertNotIncludes(searchAnswerRoute, "if (signal.aborted) return;", "no abort path answers nothing while the writer is still waiting");
test.assertIncludes(searchAnswerRoute, 'code: "web_search_timeout"', "a timed-out run names itself");
test.assertIncludes(searchAnswerRoute, "send(res, 504", "and a timed-out request answers 504 rather than the generic cloud-settings sentence");
test.assertIncludes(searchAnswerRoute, 'message: "The web search timed out."', "the streamed error carries the same sentence the JSON one does");

test.finish();
