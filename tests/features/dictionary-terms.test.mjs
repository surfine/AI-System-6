// The writer's own words. A project has always carried `dictionaryTerms`,
// ClioTalk has always read up to twelve of them into the context of every
// request, and the writing agent has always exposed them as evidence — while no
// screen in the product could add one. The list was created empty and never
// written, so the one feature that makes a model keep the writer's own sense of
// a word was switched off by a missing button.
//
// This contract holds the whole path open: the door in the Dictionary window,
// the record it writes, and the line the model actually reads. The window moved
// whole into TypeScript (stack plan P3), so the behaviour runs through the real
// lazy loader and the installed names, not a bare source read.

import vm from "node:vm";
import { installTrBridge } from "../helpers/i18n-bridge.mjs";

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("dictionary-terms");
const indexHtml = read("index.html");
const actions = read("app/core/actions.js");
const windowRegistrySource = read("app/core/window-registry.js");
const chatMessages = read("app/core/chat-messages.js");
const projectDisk = read("app/features/project-disk.js");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");

// ---- The door ---------------------------------------------------------------

test.assertIncludes(indexHtml, 'id="dictionary-word-list"', "the Dictionary shows the writer's own word list");
test.assertIncludes(indexHtml, 'id="dictionary-entry-definition"', "the writer says how they use the word");
test.assertIncludes(indexHtml, 'id="dictionary-entry-avoid"', "the writer keeps a personal ban list beside the word");
test.assertIncludes(indexHtml, 'data-action="dictionary-keep-word"', "Keep as my word is a declared action");
test.assertIncludes(indexHtml, 'data-action="dictionary-delete-word"', "a kept word can be deleted");
test.assertIncludes(indexHtml, '<button class="btn default" type="button" id="dictionary-keep-word"', "keeping the word is the window's one default button");
test.assertIncludes(indexHtml, '<button class="btn" type="submit" id="dictionary-lookup"', "Look Up steps down so the window has a single default");
test.assertMatches(indexHtml, /id="dictionary-keep-word"[^>]*data-requires-write/, "keeping a word is gated by the write lease");
test.assertMatches(indexHtml, /id="dictionary-delete-word"[^>]*data-requires-write/, "deleting a word is gated by the write lease");

test.assertIncludes(actions, '"dictionary-keep-word": () => keepDictionaryWord(),', "the keep action reaches a handler, wrapped for the lazy module");
test.assertIncludes(actions, '"dictionary-delete-word": () => deleteDictionaryWord(),', "the delete action reaches a handler, wrapped for the lazy module");
test.assertIncludes(actions, '  "dictionary-keep-word",\n  "dictionary-delete-word",', "both actions declare that they write durable project state");
test.assertIncludes(windowRegistrySource, 'if (typeof renderDictionaryWords === "function") renderDictionaryWords();', "the word list is drawn when the window opens, without a bare lazy reference");

["dictionary_my_words", "dictionary_how_i_use_it", "dictionary_never_say", "dictionary_keep_word", "dictionary_words_need_project", "dictionary_keep_needs_definition"].forEach((key) => {
  test.assertIncludes(en, `${key}:`, `English names ${key}`);
  test.assertIncludes(zh, `${key}:`, `Chinese names ${key}`);
});
test.assertIncludes(en, 'dictionary_project_source: "My Word"', "the source chip says the word is the writer's own");
test.assertIncludes(zh, 'dictionary_project_source: "我的词"', "the Chinese source chip says the word is the writer's own");
test.assertIncludes(projectDisk, "dictionaryTerms: []", "a new project still starts with an empty word list");

// ---- The record -------------------------------------------------------------

const vmw = createAppBootVm();
await vmw.settleBoot();
await vmw.run("AISystem6LazyLoader.ensureDictionaryHelpModule()");
await vmw.waitFor(() => vmw.run("!!window.AISystem6DictionaryHelpLoaded"));
test.assert(vmw.run("!!window.AISystem6DictionaryHelpLoaded"), "the real lazy loader brings the Dictionary module into the running app");
test.assert(
  vmw.run("typeof renderDictionaryWords === 'function' && typeof keepDictionaryWord === 'function' && typeof deleteDictionaryWord === 'function'"),
  "the loaded module installs the names the window's actions call",
);

// A project the writer owns, and spies for the two side effects the record
// contract names: one desk save per keep, and the status line's last message.
vmw.run(`(() => {
  window.__dictStatuses = [];
  window.__dictSaves = 0;
  const realSetStatus = setStatus;
  setStatus = (message) => { window.__dictStatuses.push(String(message)); realSetStatus(message); };
  saveDeskState = () => { window.__dictSaves += 1; return Promise.resolve(true); };
  const project = {
    id: "p1",
    name: "Dictionary Terms",
    createdAt: "2026-11-20T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
    dictionaryTerms: [],
  };
  projects.length = 0;
  projects.push(project);
  activeProjectId = "p1";
  selectedProjectId = "p1";
})()`);

vmw.run('document.querySelector("#dictionary-query").value = "aunt-voice";');
vmw.run(`
  document.querySelector("#dictionary-entry-definition").value = "the flat way she talks about money. Not warmth.";
  document.querySelector("#dictionary-entry-avoid").value = "heartfelt, journey , tapestry";
`);
vmw.run("keepDictionaryWord()");

test.assert(vmw.run("getActiveProject().dictionaryTerms.length") === 1, "keeping a word writes it into the project the model already reads");
const kept = vmw.run("getActiveProject().dictionaryTerms[0]");
test.assert(kept.term === "aunt-voice", "the record keeps the writer's term");
test.assert(kept.definition === "the flat way she talks about money. Not warmth.", "the record keeps the writer's own sense of it");
test.assert(
  Array.isArray(kept.avoid) && kept.avoid.join("|") === "heartfelt|journey|tapestry",
  "the ban list is stored as separate words, whatever spacing the writer used",
);
test.assert(vmw.run("window.__dictSaves") === 1, "keeping a word saves the desk once");
test.assert(
  vmw.run('Array.from(document.querySelectorAll("#dictionary-word-list .dictionary-word-row")).map((row) => row.querySelector("b")?.textContent).join("|")') === "aunt-voice"
    && vmw.run('document.querySelector("#dictionary-words-count").textContent') === "1",
  "keeping a word redraws the writer's own list with that word in it",
);

// Keeping the same word again corrects the entry instead of growing a second one.
vmw.run('document.querySelector("#dictionary-entry-definition").value = "the flat way she talks about money.";');
vmw.run("keepDictionaryWord()");
test.assert(vmw.run("getActiveProject().dictionaryTerms.length") === 1, "keeping a term twice corrects the entry instead of duplicating it");
test.assert(vmw.run("getActiveProject().dictionaryTerms[0].definition") === "the flat way she talks about money.", "the correction wins");

// A verb that cannot work says so instead of doing nothing.
vmw.run('document.querySelector("#dictionary-query").value = "the handover"; document.querySelector("#dictionary-entry-definition").value = "";');
vmw.run("keepDictionaryWord()");
test.assert(vmw.run("getActiveProject().dictionaryTerms.length") === 1, "a word with no definition is not kept");
// The entry on screen is still the kept one (aunt-voice), so the length alone
// cannot tell a refusal from an overwrite: the kept definition must survive it,
// and the refused word must not be anywhere in the list.
test.assert(vmw.run("getActiveProject().dictionaryTerms[0].definition") === "the flat way she talks about money."
  && !vmw.run("getActiveProject().dictionaryTerms.some((term) => /handover/.test(JSON.stringify(term)))"),
  "a refused keep leaves the kept entry as it was and adds nothing");
test.assert(
  vmw.run("window.__dictStatuses[window.__dictStatuses.length - 1] === tr(\"dictionary_keep_needs_definition\")"),
  "the window says what is missing rather than failing in silence",
);

vmw.run("deleteDictionaryWord()");
test.assert(vmw.run("getActiveProject().dictionaryTerms.length") === 0, "deleting the selected word removes it from the project");

// A lookup draws the empty shell first, the writer fills in the ban list while
// the model works, then the answer arrives for the same word: the answer drafts
// the definition and leaves the writer's ban list alone.
vmw.run('renderDictionaryResult({ term: "ledger-voice" }, "loading")');
vmw.run('document.querySelector("#dictionary-entry-avoid").value = "heartfelt, journey";');
vmw.run('renderDictionaryResult({ term: "ledger-voice", definition: "the voice of a bookkeeper." })');
test.assert(
  vmw.run('document.querySelector("#dictionary-entry-definition").value') === "the voice of a bookkeeper."
    && vmw.run('document.querySelector("#dictionary-entry-avoid").value').split(/[,、]\s*/).join("|") === "heartfelt|journey",
  "an answer for the word on screen drafts the definition and keeps the ban list the writer typed",
);

// ---- The line the model reads ----------------------------------------------

const formatterSource = chatMessages.slice(
  chatMessages.indexOf("function formatProjectDictionaryTermsForContext"),
  chatMessages.indexOf("function sideAskAnswerStyleInstruction"),
);
const formatterContext = vm.createContext({
  currentLanguage: "en",
  clipContextContent: (text) => text,
  getActiveProject: () => null,
})
installTrBridge(formatterContext);;
vm.runInContext(formatterSource, formatterContext);

const line = formatterContext.formatProjectDictionaryTermsForContext({
  dictionaryTerms: [{ term: "aunt-voice", kind: "phrase", definition: "the flat way she talks about money.", avoid: ["heartfelt", "journey"] }],
});
test.assertIncludes(line, "[T1] aunt-voice (phrase): the flat way she talks about money.", "the writer's word and sense reach the model context");
test.assertIncludes(line, "never use: heartfelt, journey", "the writer's ban list travels with the word that owns it");
test.assertIncludes(
  chatMessages,
  'never use a word listed after \\"never use\\" — use the writer\'s term instead',
  "the request tells the model the ban list is an instruction, not a note",
);
test.assertIncludes(chatMessages, "遇到「不要用」列出的词就换成写作者的说法", "the Chinese request carries the same rule");

test.finish();
