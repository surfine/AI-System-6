import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("writing-studio-usability");
const vmw = await createAppBoot({ stubbableExports: true });
// Boot now survives a missing IndexedDB and keeps running its later steps;
// let it park before the test seeds the desk it will assert on.
await vmw.settleBoot();
vmw.run(`
  projects.length = 0;
  projects.push({id:"studio",name:"Paper",questionSheet:"作者：Aaron\\n接收者：落落\\n媒介：专栏文章",outline:"# Paper\\n\\n## First\\n\\nalpha\\n\\n## Second\\n\\nbeta\\n\\n## Third\\n\\ngamma",drafts:[],scraps:[],flowState:{}});
  activeProjectId = "studio"; isProjectMounted = true;
  saveDeskState = async () => true;
`);
await vmw.run("AISystem6LazyLoader.ensureWritingFlowModule()");
vmw.run("AISystem6WritingFlow.renderPipeline(); syncDraftsFromProjectOutline(getActiveProject()); selectedDraftIndex = 0; AISystem6WritingFlow.renderPipeline();");
// The picker's options are drawn by the draftSectionOptions Preact island
// (stack plan P3); the select, its value and its handlers stay classic.
{
  const picker = vmw.run("draftSectionSelectEl");
  const options = () => picker.children.filter((child) => child.tagName === "OPTION");
  test.assert(vmw.run("window.AISystem6DeskIslandsLoaded === true"), "Writing Flow's loader brought the island bundle in");
  test.assert(
    options().map((option) => option.value).join(",") === "0,1,2"
      && options().every((option, index) => option.textContent === vmw.run(`tr("draft_section_option", ${index + 1}, 3, ${JSON.stringify(["First", "Second", "Third"][index])})`)),
    "one option per outline section, valued by index and labelled with its place and title",
  );
  const before = options();
  vmw.run('getActiveProject().outline = getActiveProject().outline.replace("## Second", "## Middle"); AISystem6WritingFlow.renderPipeline();');
  test.assert(
    options().every((option, index) => option === before[index]) && options()[1].textContent.includes("Middle"),
    "renaming a section relabels its option in place",
  );
  vmw.run('getActiveProject().outline = getActiveProject().outline.replace("## Middle", "## Second"); AISystem6WritingFlow.renderPipeline();');
}
// Question Sheet's status cells (the first gap, the linked manuscript title)
// are drawn by the statusCell Preact island; Writing Flow decides the words.
{
  const countCell = vmw.run("questionCountEl");
  test.assert(
    countCell.textContent === vmw.run('questionSheetCellText(getActiveProject().questionSheet || "")')
      && vmw.run("questionManuscriptTitleEl.textContent") === vmw.run("linkedManuscriptTitle(getActiveProject())"),
    "the Question Sheet's cells say what Writing Flow decided",
  );
  const node = countCell.children[0];
  vmw.run('questionSheetBodyInput.value = "一次观察"; AISystem6WritingFlow.savePipelineData();');
  test.assert(
    countCell.children[0] === node && countCell.textContent === vmw.run('questionSheetCellText("一次观察")'),
    "typing on the sheet repaints the gap cell in place",
  );
  // Section Drafts' and the Outline's own status cells go through the island too.
  const label = vmw.run("draftSectionLabelEl");
  test.assert(
    label.children.length === 1 && label.children[0].nodeType === 3 && label.textContent.length > 0,
    "the section label cell is drawn by the island (one text node it owns)",
  );
  const labelNode = label.children[0];
  vmw.run("updateDraftSectionLabel(getActiveProject())");
  test.assert(label.children[0] === labelNode && label.textContent.length > 0, "the section label repaints in place");
  vmw.run("updateOutlineSectionStatus(getProjectOutlineSections(getActiveProject()))");
  test.assert(
    vmw.run("outlineStatusEl.textContent").startsWith(vmw.run("tr('outline_sections_count', getProjectOutlineSections(getActiveProject()).length)")),
    "the Outline's status cell names its section count",
  );
  vmw.run('questionSheetBodyInput.value = getActiveProject().questionSheet = "作者：Aaron\\n接收者：落落\\n媒介：专栏文章"; AISystem6WritingFlow.savePipelineData();');
}
// The draft list (#draft-list) shipped permanently hidden; owner ruling
// 2026-11-20 removed it. The section picker is how a draft is chosen.
test.assert(
  !read("index.html").includes('id="draft-list"') && vmw.run('typeof draftListEl') === "undefined" && vmw.run('document.querySelector("#draft-list")') === null,
  "the hidden draft list is gone: no element, no handle",
);
const draft = vmw.run("draftBodyInput");
vmw.typeInto(draft, "alpha AUTHOR EDITS");
vmw.typeInto(vmw.run("draftSectionSelectEl"), "2");
test.assert(draft.value === "gamma", "section picker jumps directly to the selected body");
test.assert(vmw.run("getActiveProject().outline").includes("alpha AUTHOR EDITS"), "changing the picker preserves the section just edited");
test.assert(!vmw.run("canNavigateSectionDraft(1)"), "last section has no next section");
test.assert(vmw.run("showAdjacentSectionDraft(1)") === false && draft.value === "gamma", "next at the end does not wrap to the first section");
vmw.run("showAdjacentSectionDraft(-1)");
test.assert(draft.value === "beta", "previous navigates by one section");
vmw.run("selectSectionDraft(0)");
test.assert(draft.value === "alpha AUTHOR EDITS" && !vmw.run("canNavigateSectionDraft(-1)"), "returning preserves the first section and disables its previous action");
test.assert(vmw.run("selectSectionDraft(-1)") === false && vmw.run("selectSectionDraft(99)") === false, "invalid picker indices cannot select or change a document");
vmw.run("updateDraftVoiceStats('一段文字')");
test.assert(vmw.run("draftCountEl.textContent") === vmw.run("tr('draft_word_stats', countTextWords('一段文字'))"), "an article shows word count without narration timing");
vmw.run("getActiveProject().questionSheet = '媒介：口播稿'; updateDraftVoiceStats('一段文字');");
test.assert(vmw.run("draftCountEl.textContent") !== vmw.run("tr('draft_word_stats', countTextWords('一段文字'))"), "an explicit spoken script includes narration timing");
vmw.run("getActiveProject().authorLocks = [{ target: 'title' }]; getActiveProject().questionSheet = '媒介：文章'; updateDraftVoiceStats('正文');");
test.assert(!!vmw.run("draftCountEl.textContent"), "displaying word count does not require resolvable generation locks");
test.assert(vmw.run("questionSheetFirstGap('这篇写给落落，我想说明接口与协议的差别。')") === "", "freeform intent is accepted without template headings");
test.assert(vmw.run("questionSheetCellText('一次观察')") === vmw.run("tr('question_sheet_notes')"), "notes are called notes rather than zero questions");

// Review's own empty-state action can start review, while an empty final
// document still has an actionable route back to writing.
vmw.run(`
  teachTextDocumentRole = "manuscript";
  teachTextWorkflowState = "draft";
  teachTextBodyInput.value = "# Paper\\n\\n正文";
  currentWritingRouteStop = () => "reviewDesk";
  updateMenuState();
`);
test.assert(vmw.run("getActionAvailability()['advance-manuscript-to-review']"), "the review route can advance a nonempty manuscript into review");
vmw.run("teachTextWorkflowState = 'final'; teachTextBodyInput.value = ''; syncReviewDeskAvailability();");
test.assert(!vmw.run("isReviewDeskLinkedToFinal()"), "an empty final manuscript does not unlock empty review tools");
// Direct entry into Section Drafts must also hand off correctly when TeachText
// still belongs to a separate scratch note, without erasing that note.
vmw.run(`
  currentWritingRouteStop = () => "sectionDrafts";
  teachTextWorkflowState = "draft"; teachTextFileLabel = "draft";
  getActiveProject().manuscriptOwnsDraft = false;
  getActiveProject().authorLocks = [];
  const scratch = upsertDocumentTab("teachText", "scratch_file", {title:"Notes", state:{body:"SCRATCH MUST SURVIVE", label:"draft",workflowState:"draft"},forceNew:true});
  loadTeachTextTabState(scratch);
  createDocumentRevision = async () => ({ id:"version" });
  openWindow = async () => {};
  AISystem6WritingFlow.renderPipeline();
`);
await vmw.run("advanceDraftsToManuscript()");
test.assert(vmw.run("AISystem6WritingFlow.manuscriptPhase()") === "manuscript", "direct section entry advances to the manuscript phase");
test.assert(vmw.run("teachTextBodyInput.value").includes("alpha AUTHOR EDITS"), "handing off from a scratch tab fills the manuscript with the drafted sections");
test.assert(vmw.run("getDocumentTabs('teachText').find(tab => tab.role === 'scratch_file').state.body") === "SCRATCH MUST SURVIVE", "handoff preserves the separate scratch note");
vmw.run(`
  getActiveProject().manuscriptOwnsDraft = false;
  teachTextWorkflowState = "draft";
  window.__historyHeld = false;
  createDocumentRevision = async () => { window.__historyHeld = true; await new Promise(resolve => { window.__releaseHistory = resolve; }); };
  window.__advancing = advanceDraftsToManuscript();
`);
await vmw.waitFor(() => vmw.run("window.__historyHeld"));
vmw.run(`
  projects.push({id:"other-studio", name:"Other", outline:"", drafts:[],flowState:{}});
  activeProjectId = "other-studio";
  teachTextBodyInput.value = "OTHER AUTHOR'S TEXT";
  window.__releaseHistory();
`);
await vmw.run("window.__advancing");
test.assert(vmw.run("projects.find(project => project.id === 'studio').manuscriptOwnsDraft") === false, "a project switch during version persistence cancels phase transfer");
test.assert(vmw.run("teachTextBodyInput.value") === "OTHER AUTHOR'S TEXT", "cancelled phase transfer leaves the new editor untouched");
test.finish();
