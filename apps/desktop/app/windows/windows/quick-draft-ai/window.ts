import { h } from "preact";
import { activeProjectId, cloudConfig, cloudCredentialReady, cloudCredentialTransportFields, currentLanguage, getLocalModelRequestName, endpointInput, modelInput } from "../../../../app.ts";
import { addMessage, fetchModelPayload, sendLocalModelTask } from "../../../core/chat-messages.ts";
import { tr, withMarkdownModelMessages } from "../../../core/config.ts";
import { attachImagesToModelMessages } from "../../../core/image-attachments.ts";
import { showSystemModal } from "../../../core/modal.ts";
import { isMultiFinderMode } from "../../../core/multi-finder.ts";
import { setStatus } from "../../../core/persistence-status.ts";
import { serviceErrorDetail } from "../../../core/strings.ts";
import { arrangeWindowAssistantSplit } from "../../../core/window-manager.ts";
import { contentHash } from "../../../features/documents-chat.ts";
import { drawAfresh } from "../quick-draft-editor/paper.ts";
import { ReadingView } from "../quick-draft-editor/view.tsx";
import {
  commandResultMarkdown,
  isVentOutlineTask,
  type QuickDraftCommandResultData,
  quickDraftTaskKind,
} from "./model.ts";
import { protectedSentinelBlock } from "../quick-draft-composition/window.ts";
import { syncQuickDraftTemplateUi } from "../quick-draft-editor/window.ts";

// Cross-realm errors — the boot VM's, a worker's — are not `instanceof Error`,
// so the abort contract is about the name, not the class.
const isAbortErrorName = (error: unknown): boolean =>
  !!error && typeof error === "object" && Reflect.get(error, "name") === "AbortError";
// @ts-check
// 钟点稿 / Quick Draft — model requests and command dispatch.
//
// Draft generation and the named ClioTalk commands. Every AI write path is
// non-destructive: protected text travels as immutable sentinels and any
// sentinel violation fails the request without touching the body; a failed
// request leaves the negative, the current body, and any existing composite
// untouched, and Retry is always possible.
interface PendingEli5RewriteState {
  projectId: string;
  body: string;
  receiptId: string;
}
interface QuickDraftAiResponseData extends QuickDraftCommandResultData {
  detail?: unknown;
  error?: unknown;
  stage?: string;
  draft?: unknown;
  intake?: {
    stanceCandidates?: string[];
    outlineSeed?: string;
    [key: string]: unknown;
  } | null;
  sourceMap?: Array<{ id?: string; label?: string; [key: string]: unknown }>;
}
interface QuickDraftMingmingPromptInput {
  firstDay?: Record<string, string>;
  sources?: QuickDraftSourceRecord[];
  targetFormat?: string;
  targetDuration?: string;
  currentBody?: string;
  humanAnchor?: string;
  sentinels?: QuickDraftProtectedSentinel[];
  explanationLens?: QuickDraftExplanationLens | null;
}
let pendingEli5Rewrite: PendingEli5RewriteState | null = null;
function activeModelPayload() {
  if (
    typeof cloudConfig !== "undefined" &&
    cloudConfig &&
    cloudConfig.active &&
    cloudConfig.provider &&
    cloudCredentialReady()
  ) {
    return {
      provider: "cloud",
      ...cloudCredentialTransportFields(),
      _cloud_base_url: cloudConfig.baseUrl,
      _cloud_model: cloudConfig.model || "",
    };
  }
  return {
    model: modelInput?.value?.trim() || "",
    _local_provider: (document.getElementById("local-provider") as HTMLInputElement | null)?.value || "lm-studio",
    _local_endpoint: endpointInput?.value?.trim() || "",
  };
}
function nextActionNote(kind: string) {
  const zh = currentLanguage === "zh";
  const presetNote = window.AISystem6DraftDeskPresets?.lensNote?.(window.activeDraftDeskPreset(), kind, currentLanguage);
  if (presetNote) return presetNote;
  const notes: Record<string, string> = {
    spoken: zh
      ? "把当前正文改得更像当天录制的自然口播，减少书面总结感。"
      : "Make the current body more naturally spoken for same-day recording.",
    shorten: zh
      ? "在不改事实边界和个人判断的前提下缩短约 30%。"
      : "Shorten by about 30% without changing fact boundaries or personal judgment.",
    hook: zh
      ? "补一个现场感开头钩子，但不要制造无来源的事实。"
      : "Add a stronger opening hook without inventing unsourced facts.",
    closing: zh
      ? "补一个简短收束结尾，适合视频直接录完。"
      : "Add a brief closing that can end the recorded video cleanly.",
    boundary: zh
      ? "给正文补边界标注：哪些是亲测、哪些来自资料、哪些只是推测、哪些要后测。"
      : "Add boundary notes: first-hand, sourced, inferred, and needs follow-up testing.",
    counter: zh
      ? "加入一句反方观点或反例，并明确它和用户观点的关系。"
      : "Add one counterline or counter-example and clarify how it relates to the user's thesis.",
    hkrr: zh
      ? "用 HKRR 快速提亮首发稿，输出到 ClioTalk：Happiness=发现感/趣味/反直觉，Knowledge=信息增量/人话解释，Resonance=人的感受，Rhythm=节奏/呼吸/转场。给具体可采用建议，不直接改正文，不做长篇 HKRR 分析。"
      : "Use HKRR to lift this launch draft and output ClioTalk notes: Happiness=discovery/interest/counterintuition, Knowledge=plain information gain, Resonance=human feeling, Rhythm=breathing and transitions. Give concrete adoptable suggestions; do not rewrite the body or write a long HKRR analysis.",
    praise: zh
      ? "具体肯定作者已经做成的判断、心意和稿子里成立的地方，再给 3 个最轻量的下一步。不要重写正文，不要泛泛鸡汤，不要说教。"
      : "Specifically encourage the writer's judgment, care, and what already works, then give three light next steps without rewriting or lecturing.",
    "strategy-check": zh
      ? "只做内容 diff，不重写正文：检查当前稿是否接住出稿取舍、素材池、可拍画面和未测边界，并更新稿里怎么处理。"
      : "Content diff only; do not rewrite the body. Check whether the draft follows the editorial strategy, material pool, shootable moments, and untested boundaries, then update the strategy adoption table.",
  };
  return notes[kind] || "";
}
async function requestQuickDraft(stage = "brief", options: QuickDraftRequestOptions = {}) {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  const requestProjectId = slot.project.id;
  const requestRecord = normalizeQuickDraftRecord({
    ...slot.record,
    workspace: {
      ...slot.record.workspace,
      ...window.AISystem6DraftDesk.workspaceSnapshot(slot.record),
    },
  });
  const targetFormat = normalizeScenario(window.refs.format?.value || FIRST_DAY_FORMAT);
  const launchDayMode = isLaunchDayFormat(targetFormat);
  const ventOutlineTask = isVentOutlineTask(options);
  const firstDay = firstDaySnapshot();
  const thesis = launchDayMode
    ? firstDayThesisText(firstDay)
    : String(window.refs.thesis?.value || window.refs.say?.value || "").trim();
  const currentBody = String(window.refs.draft?.value || "").trim();
  const intake = intakeSnapshot();
  const hasIntakeMaterial = intake.ventLog.length || intake.chatMaterials.length || intake.outlineSeed.trim();
  const hasMaterialPaneInput = Boolean(String(window.refs.sources?.value || "").trim());
  const taskKind = quickDraftTaskKind(options);
  if (launchDayMode && ventOutlineTask && !hasIntakeMaterial && !hasMaterialPaneInput) {
    window.setQuickDraftStatus(tr("quick_draft_vent_missing"));
    return false;
  }
  const hasFirstDaySeed =
    currentBody ||
    firstDaySeedValues(firstDay).some((value) => String(value || "").trim()) ||
    hasIntakeMaterial ||
    hasMaterialPaneInput;
  if (launchDayMode && !ventOutlineTask && !hasFirstDaySeed) {
    window.setQuickDraftStatus(tr("quick_draft_missing_first_day"));
    window.refs.draft?.focus();
    return false;
  }
  if (!launchDayMode && !thesis && !currentBody) {
    window.setQuickDraftStatus(tr("quick_draft_missing_thesis"));
    if (window.refs.tools) window.refs.tools.open = true;
    window.refs.say?.focus();
    return false;
  }
  if (!window.quickDraftModelAvailable()) {
    window.setQuickDraftStatus(tr("quick_draft_connect_ai"));
    return false;
  }
  window.AISystem6ModelUserErrors?.registerRetryable?.({
    owner: "quickDraft",
    projectId: requestProjectId,
    callback: () => requestQuickDraft(stage, options),
  });
  const requestGuard = window.beginQuickDraftRequest();
  const initialCommit = await window.commitQuickDraftForProject(requestProjectId, {}, { captureForm: true });
  if (!initialCommit.ok) {
    window.settleQuickDraftRequest(requestGuard);
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  window.setBusy(true);
  window.setQuickDraftStatus(
    ventOutlineTask
      ? tr("quick_draft_collecting_vent")
      : stage === "draft"
        ? tr(launchDayMode ? "quick_draft_writing_first_day" : "quick_draft_writing")
        : taskKind === "praise"
          ? tr("quick_draft_praising")
          : tr("quick_draft_checking"),
  );
  try {
    const sourceRecords = window.sourceRecordsFromForm();
    const taskPrefix = taskKind ? `[taskKind:${taskKind}] ` : "";
    const routeFormat = effectiveRouteFormat(targetFormat);
    const targetDuration = normalizeDuration(window.refs.duration?.value, targetFormat);
    const existingHumanAnchor = humanAnchorSnapshot();
    const humanAnchor = existingHumanAnchor || currentBody;
    const protectedRanges = modelProtectedRanges();
    const protectedTools = window.AISystem6ProtectedRanges;
    if (!protectedTools) throw new Error("Protected range helper unavailable.");
    const sentinelized = protectedTools.protectTextWithSentinels(currentBody, protectedRanges);
    const setup = window.quickDraftSetupSnapshot();
    const payload = {
      ...activeModelPayload(),
      stage,
      language: currentLanguage,
      taskKind,
      thesis: launchDayMode ? currentBody || thesis : thesis || currentBody,
      currentBody: sentinelized.protectedText,
      authorDraft: sentinelized.protectedText,
      humanAnchor,
      protectedRanges,
      protectedSentinels: sentinelized.sentinels.map((entry) => entry.token),
      adjustmentLayers: adjustmentLayersSnapshot(),
      targetFormat: routeFormat,
      displayFormat: targetFormat,
      launchDaySubtype: launchDayMode ? launchDaySubtype(targetFormat) : "",
      targetDuration,
      targetWordCount: targetDuration.endsWith("w") ? Number(targetDuration.replace(/\D/g, "")) || 0 : 0,
      styleLens: launchDayMode ? "luoluo-spoken" : "",
      title: meaningfulFirstDayTitle(firstDay.title),
      subject: firstDay.subject,
      handsOnNotes: firstDay.handsOnNotes,
      officialMaterials: firstDay.officialMaterials,
      unavailableNotes: firstDay.unavailableNotes,
      audienceConcerns: firstDay.audienceConcerns,
      firstImpression: firstDay.firstImpression,
      tone: setup.tone || "",
      mustInclude: setup.mustInclude || "",
      mustAvoid: setup.mustAvoid || "",
      explanationLens: setup.explanationLens || window.AISystem6ExplanationLens?.blankExplanationLens?.(),
      pastedSources: String(window.refs.sources?.value || "").trim(),
      userNotes: `${taskPrefix}${options.userNotes || ""}`.trim(),
      intake,
      ventLog: intake.ventLog,
      // Pictures are materialized here, at the edge. The record keeps only an
      // id into the shared store; a model request has to carry the bytes.
      chatMaterials: quickDraftMaterialsForModel(intake.chatMaterials),
      outlineSeed: intake.outlineSeed,
      strategyReport: strategySnapshot(),
      sources: sourceRecords,
    };
    let data: QuickDraftAiResponseData;
    if (typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady()) {
      const response = await window.AISystem6Capabilities?.requestService?.<Response>("quickDraft.thesis", {
        init: {
          method: "POST",
          signal: requestGuard.signal ?? null,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      });
      if (!response) throw new Error("Quick Draft cloud service is unavailable.");
      const parsed = (await response.json().catch(() => ({}))) as QuickDraftAiResponseData;
      data = parsed;
      if (!response.ok) throw new Error(String(data.detail || data.error || response.statusText));
    } else {
      const taskRuntime = window.AISystem6ModelTaskRuntime;
      if (!taskRuntime) throw new Error("Model task runtime is unavailable.");
      const result = await sendLocalModelTask({
        payload: {
          model: payload.model || getLocalModelRequestName(),
          // Same pictures the cloud path sends, attached in the browser because
          // this prompt is built here.
          messages: attachImagesToModelMessages(
            (
              taskRuntime as typeof taskRuntime & {
                buildQuickDraftMessages(
                  payload: unknown,
                  options: { projectId?: string },
                ): Parameters<typeof attachImagesToModelMessages>[0];
              }
            ).buildQuickDraftMessages(payload, activeProjectId ? { projectId: activeProjectId } : {}),
            payload.chatMaterials,
          ),
          temperature: 0.35,
          max_tokens: 5200,
          stream: false,
          ai_system6_task_kind: taskKind || "quick-draft",
          ai_system6_output_kind: "json",
        },
        signal: requestGuard.signal ?? null,
        taskKind: taskKind || "quick-draft",
        streamPreference: "json",
      });
      const parsed = taskRuntime.parseJsonText(String(result.text || ""));
      if (!parsed || typeof parsed !== "object") throw new Error("Quick Draft model returned invalid JSON.");
      data = parsed as QuickDraftAiResponseData;
    }
    // The response belongs to the project that launched it. If the writer
    // switches projects while the model is running, discard the result before
    // touching the shared Draft Desk DOM or any durable project record.
    if (activeProjectId !== requestProjectId) return false;
    const annotations = {
      firsthand: String(data.brief?.support || ""),
      official: String(data.brief?.counter || ""),
      uncertainty: String(data.brief?.uncertainty || ""),
      followup: String(data.risks || ""),
    };
    const responseIntake = data.intake && typeof data.intake === "object" ? data.intake : {};
    const responseStrategyReport = normalizeStrategy(data.strategyReport);
    const strategyReport = hasStrategyReportValue(responseStrategyReport) ? responseStrategyReport : strategySnapshot();
    const nextIntake = ventOutlineTask
      ? normalizeIntake({
          ...intake,
          stanceCandidates: Array.isArray(responseIntake.stanceCandidates)
            ? responseIntake.stanceCandidates
            : intake.stanceCandidates,
          outlineSeed: String(responseIntake.outlineSeed || data.brief?.outline || intake.outlineSeed || ""),
        })
      : intake;
    const normalizedDraft = String(data.draft ?? data.raw ?? "").trim();
    // Charter rule: every model answer is durable the moment it arrives, before
    // any decision about whether it lands in the prose or the report is even
    // reached. A discard a few lines below (placeholder, sentinel violation, no
    // meaningful change, a failed commit) must not be the only trace this
    // answer ever existed. recordUserAction below marks it adopted only where
    // this same answer actually lands; every other exit leaves it recoverable
    // and honestly marked unadopted.
    const quickDraftAnswerText = stage === "draft" ? normalizedDraft : commandResultMarkdown(data, taskKind);
    let quickDraftReceiptId = "";
    if (quickDraftAnswerText) {
      const recorded = (await window.AISystem6RunReceipts?.recordModelAnswer?.({
        projectId: requestProjectId,
        sourceAppId: "quickDraft",
        intent: taskKind || stage,
        provider:
          typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady() ? "cloud" : "local",
        model: typeof window.quickDraftConnectedModelName === "function" ? window.quickDraftConnectedModelName() : "",
        answerText: quickDraftAnswerText,
      })) as { receiptId?: string } | null | undefined;
      quickDraftReceiptId = recorded?.receiptId || "";
    }
    const workspacePatch: Partial<QuickDraftWorkspace> = {
      intake: {
        ...nextIntake,
        annotations: normalizeAnnotations({}, { brief: data.brief, risks: data.risks }),
      },
      strategy: strategyReport,
      materials: Array.isArray(data.sourceMap) ? (data.sourceMap as QuickDraftSourceRecord[]) : [],
    };
    const patch: QuickDraftWorkspacePatch = {
      stage: data.stage || stage,
      brief: {
        ...emptyBrief,
        ...(data.brief && typeof data.brief === "object" ? data.brief : {}),
      },
      risks: String(data.risks || ""),
      sourceMap: Array.isArray(data.sourceMap) ? data.sourceMap : [],
      workspace: workspacePatch,
    };
    if (stage === "draft" && normalizedDraft) {
      if (looksLikePlaceholderDraft(normalizedDraft)) {
        window.setQuickDraftStatus(tr("quick_draft_placeholder_draft_rejected"));
        workspacePatch.intake = {
          ...nextIntake,
          annotations: {
            ...annotations,
            followup: annotations.followup || tr("quick_draft_placeholder_draft_rejected"),
          },
        };
        await window.commitQuickDraftForProject(requestProjectId, patch, { captureForm: false });
        window.AISystem6DraftDesk.renderQuickDraft(window.projectQuickDraft(requestProjectId, { create: false })?.record);
        return false;
      }
      const previousBody = String(requestRecord.workspace.body || currentBody).trim();
      const rawNext = normalizedDraft;
      const verification = protectedTools.verifyProtectedSentinels(rawNext, sentinelized.sentinels);
      if (!verification.valid) {
        await window.commitQuickDraftForProject(requestProjectId, {}, { captureForm: false });
        window.setQuickDraftStatus(tr("quick_draft_protect_failed", verification.errors[0] || ""));
        return false;
      }
      const finalBody = protectedTools.restoreProtectedSentinels(rawNext, sentinelized.sentinels);
      if (previousBody && !hasMeaningfulDraftChange(previousBody, finalBody)) {
        await window.commitQuickDraftForProject(requestProjectId, patch, { captureForm: false });
        window.setQuickDraftStatus(tr("quick_draft_no_revision"));
        return false;
      }
      if (previousBody) {
        const version = normalizeQuickDraftVersion({
          id: stableId("version"),
          body: previousBody,
          title: requestRecord.workspace.title,
          createdAt: new Date().toISOString(),
          reason: "before-ai",
          source: "quick-draft",
        });
        workspacePatch.versions = [
          ...window.AISystem6DraftDesk.darkroomOf(requestRecord, requestProjectId).versions,
          version,
        ].slice(-100);
      }
      // One composition patch: the negative is stamped once, and every pass
      // records the body it handed back so later writer edits are not charged
      // to it.
      const deliveredAt = new Date().toISOString();
      workspacePatch.composition = {
        ...window.AISystem6DraftDesk.darkroomOf(requestRecord, requestProjectId),
        ...(hasRecordedNegative() ? {} : { negative: previousBody, negativeUpdatedAt: deliveredAt }),
        modelDelivered: finalBody,
        modelDeliveredAt: deliveredAt,
      };
      if (window.refs.draft) window.refs.draft.value = finalBody;
      patch.draft = window.refs.draft?.value || finalBody;
      workspacePatch.body = window.refs.draft?.value || finalBody;
      if (requestRecord.workspace.titleMode !== "manual") {
        workspacePatch.title = window.titleFromBody(window.refs.draft?.value || finalBody);
      }
    }
    if (stage === "draft" && !workspacePatch.body) {
      await window.commitQuickDraftForProject(requestProjectId, patch, { captureForm: false });
      window.setQuickDraftStatus(tr("quick_draft_parse_failed"));
      return false;
    }
    if (stage !== "draft") {
      const appended = await appendCommandResultToClioTalk(data, taskKind);
      if (!appended) {
        await window.commitQuickDraftForProject(requestProjectId, patch, { captureForm: false });
        window.setQuickDraftStatus(tr("quick_draft_command_empty"));
        return false;
      }
    }
    const previousBody = requestRecord.workspace.body;
    const committed = await window.commitQuickDraftForProject(requestProjectId, patch, { captureForm: false });
    if (!committed.ok) {
      if (window.refs.draft) window.refs.draft.value = previousBody;
      window.setQuickDraftStatus(tr("quick_draft_save_failed"));
      return false;
    }
    window.AISystem6DraftDesk.renderQuickDraft(committed.record);
    window.setQuickDraftStatus(tr("quick_draft_done"));
    window.AISystem6ModelUserErrors?.clearRetryable?.("quickDraft");
    if (quickDraftReceiptId) {
      window.AISystem6RunReceipts?.recordUserAction?.(quickDraftReceiptId, {
        action: "accept",
        finalBodyHash: typeof contentHash === "function" ? contentHash(quickDraftAnswerText) : "",
      });
    }
    return true;
  } catch (error) {
    const timedOut = window.quickDraftRequestTimedOut(error, requestGuard);
    if (!isAbortErrorName(error) || timedOut) {
      presentQuickDraftModelFailure(error, timedOut ? { timeout: true } : {});
    }
    return false;
  } finally {
    window.settleQuickDraftRequest(requestGuard);
    window.setBusy(false);
  }
}
function buildQuickDraftMingmingPrompt({
  firstDay = firstDaySnapshot(),
  sources = [],
  targetFormat = FIRST_DAY_FORMAT,
  targetDuration = "7m",
  currentBody = "",
  humanAnchor = "",
  sentinels = [],
  explanationLens = null,
}: QuickDraftMingmingPromptInput = {}) {
  const sourceContext = formatQuickDraftSourcesForMingming(sources);
  const formatText = formatLabel(targetFormat);
  const lengthText = durationLabel(targetDuration, targetFormat);
  const strategy = strategySnapshot();
  const intake = intakeSnapshot();
  const setup = window.quickDraftSetupSnapshot();
  const eli5Enabled = explanationLens?.enabled === true;
  const eli5Body = eli5Enabled
    ? window.AISystem6PromptFilesRuntime?.resolvePromptFile?.("lenses.eli5-explainer", null, currentLanguage)?.body
    : "";
  const eli5Block =
    eli5Body && explanationLens
      ? [
          "ELI5 解释规则（styleLens: luoluo-spoken，两者叠加，不要覆盖口吻）：",
          eli5Body,
          `观众基础：${explanationLens.baselineKnowledge || "secondary-school"}`,
          explanationLens.mustKeepTerms?.length ? `必须保留的术语：${explanationLens.mustKeepTerms.join("、")}` : "",
        ]
          .filter(Boolean)
          .join("\n\n")
      : "";
  const preset = window.activeDraftDeskPreset(targetFormat);
  const presetConstraints = preset?.promptConstraints?.[currentLanguage === "zh" ? "zh" : "en"] || [];
  const targetConstraint = targetDuration.endsWith("w")
    ? `- 目标是 ${formatText}，约 ${targetDuration.replace(/\D/g, "")} 字；必须像 B 站动态，不要写成视频分镜或长口播。`
    : `- 目标是 ${formatText}，${lengthText}；必须能当天直接录，不要写成文章、报告或发布会流水账。`;
  const questionSheet = [
    `对象/标题：${meaningfulFirstDayTitle(firstDay.title) || firstDay.subject || window.titleFromBody(currentBody)}`,
    `稿件类型：${formatText}`,
    `目标长度：${lengthText}`,
    firstDay.firstImpression ? `作者第一判断：${firstDay.firstImpression}` : "",
    setup.tone ? `口气要求：${setup.tone}` : "",
    setup.mustInclude ? `必须保留：${setup.mustInclude}` : "",
    setup.mustAvoid ? `必须避开：${setup.mustAvoid}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const projectContext = [
    targetConstraint,
    "- 这是钟点稿主写作入口：目标是尽快得到一版可发布/可录的正文，不要输出研究流程、建议卡、交接清单或多版本。",
    "- 事实只来自素材区、聊天记录、树洞、当前正文和已挂载材料；不确定的技术机制、地区可用性、Beta 限制必须标成待核或干脆不写。",
    "- 发布会速记要做结构转换：发布会顺序 -> 可展示内容 -> 观众关心点 -> 还没法展示/没亲测的边界 -> 发布会快速过 -> 个人感受 -> 口播稿。",
    ...presetConstraints,
    "- 钟点稿正文区不分章节：第一行可以用一个 Markdown H1 标题，正文不要输出 ## 二级标题、表格、项目符号或后台标签，只写自然段口播。",
    currentBody
      ? "- 本次是基于当前正文的迭代打磨：至少改善开头钩子、视频顺序、口播节奏或素材取舍；不能只返回旧正文。"
      : "",
    humanAnchor
      ? "- 人的原稿锚点优先：保留用户原始判断、犹豫、吐槽和已经写出的口气；不能只沿着上一版 AI 稿自我复制。"
      : "",
    adjustmentLayerState("mingming")?.enabled
      ? adjustmentStrengthPromptLine(adjustmentLayerState("mingming").strength, currentLanguage === "zh")
      : "",
    strategy.editorial ? `出稿取舍：\n${strategy.editorial}` : "",
    strategy.materialLedger ? `素材处理：\n${strategy.materialLedger}` : "",
    strategy.adoptionTable ? `稿里怎么处理：\n${strategy.adoptionTable}` : "",
    intake.outlineSeed ? `已有可讲点/骨架：\n${intake.outlineSeed}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const outline = [
    currentBody ? `当前正文：\n${currentBody}` : "",
    humanAnchor && humanAnchor !== currentBody ? `人的原稿锚点：\n${humanAnchor}` : "",
    sentinels.length ? protectedSentinelBlock(sentinels, currentLanguage === "zh") : "",
    sourceContext ? `素材池：\n${sourceContext}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return `${window.AISystem6MingmingLens.buildMingmingRewritePrompt({
    questionSheet,
    readerClipContext: sourceContext || "No Quick Draft material pasted yet.",
    projectContext,
    outline: outline || "请根据上面的素材池直接生成一版钟点稿正文。",
  })}
${eli5Block ? `ELI5 追加规则：\n${eli5Block}` : ""}
钟点稿追加约束（优先级高于上面的通用大纲输出格式）：
${projectContext}`;
}
async function requestMingmingQuickDraft() {
  await window.AISystem6LazyLoader.ensureMingmingLensModule();
  window.collectRefs();
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  const task = window.AISystem6DraftDesk.createQuickDraftAsyncTask({ create: false });
  if (!task) {
    window.setQuickDraftStatus(tr("quick_draft_no_project"));
    return false;
  }
  window.AISystem6ModelUserErrors?.registerRetryable?.({
    owner: "quickDraft",
    projectId: task.projectId,
    callback: () => requestMingmingQuickDraft(),
  });
  const targetFormat = normalizeScenario(window.refs.format?.value || FIRST_DAY_FORMAT);
  const launchDayMode = isLaunchDayFormat(targetFormat);
  const firstDay = firstDaySnapshot();
  const currentBody = String(window.refs.draft?.value || "").trim();
  const intake = intakeSnapshot();
  const hasIntakeMaterial = intake.ventLog.length || intake.chatMaterials.length || intake.outlineSeed.trim();
  const hasMaterialPaneInput = String(window.refs.sources?.value || "").trim();
  const hasFirstDaySeed =
    currentBody ||
    firstDaySeedValues(firstDay).some((value) => String(value || "").trim()) ||
    hasIntakeMaterial ||
    hasMaterialPaneInput;
  if (!launchDayMode || !hasFirstDaySeed) {
    window.setQuickDraftStatus(tr("quick_draft_missing_first_day"));
    window.refs.sources?.focus();
    return false;
  }
  if (!window.quickDraftModelAvailable()) {
    window.setQuickDraftStatus(tr("quick_draft_connect_ai"));
    return false;
  }
  const requestGuard = window.beginQuickDraftRequest();
  const initialCommit = await task.commit({}, { captureForm: true });
  if (!initialCommit.ok) {
    window.settleQuickDraftRequest(requestGuard);
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  window.setBusy(true);
  window.setQuickDraftStatus(tr("quick_draft_writing_first_day"));
  try {
    const sourceRecords = window.sourceRecordsFromForm();
    const targetDuration = normalizeDuration(window.refs.duration?.value, targetFormat);
    const previousBody = currentBody;
    const humanAnchor = humanAnchorSnapshot() || previousBody;
    const explanationLens = window.quickDraftSetupSnapshot(slot.record).explanationLens;
    const protectedRanges = modelProtectedRanges(slot.record);
    const protectedTools = window.AISystem6ProtectedRanges;
    if (!protectedTools) throw new Error("Protected range helper unavailable.");
    const sentinelized = protectedTools.protectTextWithSentinels(previousBody, protectedRanges);
    const prompt = buildQuickDraftMingmingPrompt({
      firstDay,
      sources: sourceRecords,
      targetFormat,
      targetDuration,
      currentBody: sentinelized.protectedText,
      humanAnchor,
      sentinels: sentinelized.sentinels,
      explanationLens,
    });
    const response = await fetchModelPayload(
      {
        model:
          typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : modelInput?.value?.trim() || "",
        messages: withMarkdownModelMessages([{ role: "user", content: prompt }]),
        temperature: 0.45,
        max_tokens: 5200,
        ai_system6_task_kind: "mingming_rewrite",
        stream: false,
      },
      requestGuard.signal ?? null,
    );
    if (!response.ok) {
      throw new Error(serviceErrorDetail(response.status, await response.text()));
    }
    const result = (await response.json().catch(() => ({}))) as ChatJsonResponse;
    const raw = String(result?.choices?.[0]?.message?.content || "").trim();
    const cleaned = cleanMingmingQuickDraftBody(raw);
    // Durable the moment it arrives: a sentinel violation, a placeholder
    // draft, or "no real change" below all discard the answer from the
    // writer's body, but not from the version/receipt store.
    let quickDraftReceiptId = "";
    if (raw) {
      const recorded = (await window.AISystem6RunReceipts?.recordModelAnswer?.({
        projectId: task.projectId,
        sourceAppId: "quickDraft",
        intent: "draft",
        provider:
          typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady() ? "cloud" : "local",
        model: typeof window.quickDraftConnectedModelName === "function" ? window.quickDraftConnectedModelName() : "",
        answerText: raw,
      })) as { receiptId?: string } | null | undefined;
      quickDraftReceiptId = recorded?.receiptId || "";
    }
    const verification = protectedTools.verifyProtectedSentinels(cleaned, sentinelized.sentinels);
    if (!verification.valid) {
      window.setQuickDraftStatus(tr("quick_draft_protect_failed", verification.errors[0] || ""));
      return false;
    }
    const finalBody = protectedTools.restoreProtectedSentinels(cleaned, sentinelized.sentinels);
    if (!finalBody) {
      window.setQuickDraftStatus(tr("quick_draft_parse_failed"));
      return false;
    }
    if (looksLikePlaceholderDraft(finalBody)) {
      window.setQuickDraftStatus(tr("quick_draft_placeholder_draft_rejected"));
      return false;
    }
    if (previousBody && !hasMeaningfulDraftChange(previousBody, finalBody)) {
      window.setQuickDraftStatus(tr("quick_draft_no_revision"));
      return false;
    }
    if (!task.stillOwnsActiveProject()) {
      // The writer switched projects while the model ran. The result belongs
      // to the old project; discard it instead of writing through Project B.
      return false;
    }
    const currentRecord = task.currentRecord();
    if (!currentRecord) return false;
    const workspacePatch: Partial<QuickDraftWorkspace> = {
      body: finalBody,
      ...(currentRecord.workspace.titleMode === "manual" ? {} : { title: window.titleFromBody(finalBody) }),
      materials: sourceRecords.map((source) => ({ ...source, label: source.label || source.title || "" })),
    };
    const patch: QuickDraftWorkspacePatch = {
      stage: "draft",
      raw,
      sourceMap: sourceRecords.map((source) => ({ id: source.id, label: source.label || source.title })),
      workspace: workspacePatch,
    };
    if (previousBody) {
      const version = normalizeQuickDraftVersion({
        id: stableId("version"),
        body: previousBody,
        title: currentRecord.workspace.title,
        createdAt: new Date().toISOString(),
        reason: "before-ai",
        source: "quick-draft",
      });
      workspacePatch.versions = [...window.AISystem6DraftDesk.darkroomOf(currentRecord).versions, version].slice(-100);
    }
    if (!hasRecordedNegative()) {
      workspacePatch.composition = {
        ...window.AISystem6DraftDesk.darkroomOf(currentRecord),
        negative: previousBody,
        negativeUpdatedAt: new Date().toISOString(),
      };
    }
    if (window.refs.draft) window.refs.draft.value = finalBody;
    const committed = await task.commit(patch, { captureForm: false });
    if (!committed.ok) {
      if (window.refs.draft) window.refs.draft.value = previousBody;
      window.setQuickDraftStatus(tr("quick_draft_save_failed"));
      return false;
    }
    window.AISystem6DraftDesk.renderQuickDraft(committed.record);
    window.setQuickDraftStatus(tr("quick_draft_done"));
    window.AISystem6ModelUserErrors?.clearRetryable?.("quickDraft");
    if (quickDraftReceiptId) {
      window.AISystem6RunReceipts?.recordUserAction?.(quickDraftReceiptId, {
        action: "accept",
        finalBodyHash: typeof contentHash === "function" ? contentHash(finalBody) : "",
      });
    }
    return true;
  } catch (error) {
    const timedOut = window.quickDraftRequestTimedOut(error, requestGuard);
    if (!isAbortErrorName(error) || timedOut) {
      presentQuickDraftModelFailure(error, timedOut ? { timeout: true } : {});
    }
    return false;
  } finally {
    window.settleQuickDraftRequest(requestGuard);
    window.setBusy(false);
  }
}
function quickDraftCommandLabel(taskKind = "") {
  const zh = currentLanguage === "zh";
  const presetLabel = window.AISystem6DraftDeskPresets?.commandLabel?.(
    window.activeDraftDeskPreset(),
    taskKind,
    currentLanguage,
  );
  if (presetLabel) return presetLabel;
  const labels: Record<string, string> = {
    "collect-vent-outline": zh ? "提炼可讲点" : "Talk Points",
    "vent-on": zh ? "进入树洞" : "Start Vent Mode",
    "vent-off": zh ? "结束树洞" : "End Vent Mode",
    "vent-summary": zh ? "汇总树洞" : "Summarize Vents",
    draft: zh ? "出稿" : "Draft",
    "generate-first-body": zh ? "出稿" : "Draft",
    praise: zh ? "夸夸我" : "Encourage Me",
    mingming: zh ? "首发快审" : "Launch Pass",
    luoluo: zh ? "接收检查" : "Receive Check",
    hkrr: zh ? "HKRR 提亮" : "HKRR Lift",
    boundary: zh ? "补边界" : "Boundary Notes",
    "strategy-check": zh ? "出稿检查" : "Draft Check",
  };
  return labels[taskKind] || (zh ? "命令结果" : "Command Result");
}
async function ensureQuickDraftClioTalk() {
  if (typeof arrangeWindowAssistantSplit === "function" && !isMultiFinderMode()) {
    await arrangeWindowAssistantSplit("quickDraft");
    return true;
  }
  if (typeof window.AISystem6WindowManager?.openWindow === "function") {
    await window.AISystem6WindowManager.openWindow("assistant");
    return true;
  }
  return false;
}
async function appendCommandResultToClioTalk(data: QuickDraftAiResponseData = {}, taskKind = "") {
  const body = commandResultMarkdown(data, taskKind);
  if (!body) return false;
  const stamp = new Date().toLocaleTimeString(currentLanguage === "zh" ? "zh-CN" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const block = `## ${quickDraftCommandLabel(taskKind)} · ${stamp}\n\n${body}`;
  await ensureQuickDraftClioTalk();
  if (typeof addMessage === "function") {
    addMessage("assistant", block);
    return true;
  }
  return false;
}
export function collectVentOutline() {
  if (window.refs.format) window.refs.format.value = FIRST_DAY_FORMAT;
  syncQuickDraftTemplateUi();
  return requestQuickDraft("brief", {
    taskKind: "collect-vent-outline",
    userNotes:
      currentLanguage === "zh"
        ? "只整理树洞吐槽和聊天截图素材，产出 5 个可讲点和出稿骨架。不要写正文，不要替用户确定最终第一感受。"
        : "Organize only vent notes and chat screenshot material into 5 talk-point candidates and a draft path. Do not draft and do not decide the user's final first impression.",
  });
}
function runNextAction(kind = "") {
  const materialOnlyKinds = new Set(["strategy-check", "mingming", "luoluo", "hkrr", "boundary"]);
  return requestQuickDraft(materialOnlyKinds.has(kind) ? "brief" : "draft", {
    taskKind: kind,
    userNotes: nextActionNote(kind),
  });
}
export async function runClioTalkAction(kind = "", options: QuickDraftRequestOptions = {}) {
  const action = String(kind || "").trim();
  if (options.announceUser) {
    const announce = () => {
      if (typeof addMessage === "function") {
        addMessage(
          "user",
          `${currentLanguage === "zh" ? "钟点稿命令" : "Quick Draft command"}：${quickDraftCommandLabel(action === "organize" ? "collect-vent-outline" : action)}`,
        );
      }
    };
    if (action === "mingming" || action === "luoluo" || action === "hkrr") {
      announce();
    } else {
      ensureQuickDraftClioTalk()
        .then(announce)
        .catch(() => {});
    }
  }
  if (action === "vent-on" || action === "vent-off") {
    const result = await setVentMode(action === "vent-on");
    if (result && typeof addMessage === "function") {
      addMessage(
        "assistant",
        tr(result.active ? "quick_draft_vent_mode_on" : "quick_draft_vent_mode_off", result.count),
      );
    }
    return result;
  }
  if (action === "organize") return collectVentOutline();
  if (action === "vent-summary") return collectVentOutline();
  if (action === "draft") return requestMingmingQuickDraft();
  // In Quick Draft these three are one-shot advice cards in ClioTalk; the
  // route already holds their prompts (isQuickDraftAdviceOnlyTask) and never
  // returns body copy. They used to switch on the darkroom's adjustment layer
  // of the same name instead — Quick Draft reaching into the negative, which
  // rule A (Quick Draft writes, 文字亮室 looks) forbids. The layers stay the
  // darkroom's, driven from its own inspector.
  if (action === "mingming" || action === "luoluo" || action === "hkrr") return runNextAction(action);
  if (action === "praise")
    return requestQuickDraft("brief", {
      taskKind: "praise",
      userNotes: nextActionNote("praise"),
    });
  if (action === "shorten") return runNextAction("shorten");
  if (action === "hook") return runNextAction("hook");
  if (action === "boundary") return runNextAction("boundary");
  return false;
}
export async function askClioTalk() {
  const saved = await window.AISystem6DraftDesk.flushPendingQuickDraftCommit();
  if (!saved) return false;
  if (typeof arrangeWindowAssistantSplit === "function") {
    const paired = await arrangeWindowAssistantSplit("quickDraft");
    if (!paired) return false;
    window.setQuickDraftStatus(tr("quick_draft_sideask_done"));
  } else {
    await window.AISystem6WindowManager.openWindow("assistant");
  }
  return true;
}
export function startWritingNow() {
  if (!window.quickDraftModelAvailable()) {
    window.setQuickDraftStatus(tr("quick_draft_connect_ai"));
    return false;
  }
  return requestMingmingQuickDraft();
}
function quickDraftEli5PromptBody(id = "lenses.eli5-explainer") {
  return window.AISystem6PromptFilesRuntime?.resolvePromptFile?.(id, null, currentLanguage)?.body || "";
}
function showQuickDraftEli5Candidate(body = "") {
  const container = window.refs.draft?.closest(".teachtext-editor-container");
  if (!container || !window.refs.preview || !window.refs.draft) return;
  // A new drawing on the shared paper, as the innerHTML it replaces was; the
  // renderer's Markdown inside it stays a string.
  drawAfresh(
    window.refs.preview,
    "quickDraft:eli5Candidate",
    h(ReadingView, { markdownHtml: quickDraftMarkdownHtml(String(body || "")) }),
  );
  container.classList.add("is-previewing");
  window.refs.preview.classList.remove("is-hidden");
  window.refs.draft.classList.add("is-hidden");
  const candidateRow = document.querySelector<HTMLElement>("[data-quick-draft-eli5-candidate]");
  if (candidateRow) candidateRow.hidden = false;
}
function hideQuickDraftEli5Candidate() {
  const container = window.refs.draft?.closest(".teachtext-editor-container");
  if (container && window.refs.preview && window.refs.draft) {
    container.classList.remove("is-previewing", "is-graining");
    window.refs.preview.classList.add("is-hidden");
    window.refs.preview.classList.remove("quick-draft-grain-pane");
    window.refs.draft.classList.remove("is-hidden");
  }
  const candidateRow = document.querySelector<HTMLElement>("[data-quick-draft-eli5-candidate]");
  if (candidateRow) candidateRow.hidden = true;
  pendingEli5Rewrite = null;
}
/**
 * The two eli5 commands are offered from Section Drafts and nowhere else, and
 * Quick Draft's status bar is not on screen there. Every answer they gave --
 * no project, no body, no model, and the running and finished receipts as
 * well -- was written into a window the person was not looking at, so from
 * Section Drafts the commands were silent. Say it in Quick Draft's own bar,
 * as before, and say it again through the system status line whenever Quick
 * Draft is not the window in front; setStatus() renders into the active
 * window's status host, which is where the person actually is. The test is
 * which window is in front, not whether Quick Draft is open at all: an open
 * window behind three others is not somewhere anybody is reading.
 *
 * @param {string} message
 * @returns {void}
 */
function announceEli5Status(message: string) {
  window.setQuickDraftStatus(message);
  const front = document.querySelector(".window.is-active:not(.is-hidden)") as HTMLElement | null;
  const inFront = front?.dataset.window === "quickDraft";
  if (message && !inFront && typeof setStatus === "function") setStatus(message);
}
async function requestEli5Rewrite() {
  window.collectRefs();
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    announceEli5Status(tr("quick_draft_no_project"));
    return false;
  }
  const task = window.AISystem6DraftDesk.createQuickDraftAsyncTask({ create: false });
  if (!task) {
    announceEli5Status(tr("quick_draft_no_project"));
    return false;
  }
  const projectId = task.projectId;
  window.AISystem6ModelUserErrors?.registerRetryable?.({
    owner: "quickDraft-eli5-rewrite",
    projectId,
    callback: () => requestEli5Rewrite(),
  });
  const currentBody = String(window.refs.draft?.value || "").trim();
  if (!currentBody) {
    announceEli5Status(tr("quick_draft_needs_body"));
    window.refs.draft?.focus();
    return false;
  }
  if (!window.quickDraftModelAvailable()) {
    announceEli5Status(tr("quick_draft_connect_ai"));
    return false;
  }
  const explanationLens = window.quickDraftSetupSnapshot(slot.record).explanationLens;
  const eli5Body = quickDraftEli5PromptBody("lenses.eli5-explainer");
  if (!eli5Body) {
    announceEli5Status(tr("quick_draft_eli5_unavailable"));
    return false;
  }
  const requestGuard = window.beginQuickDraftRequest();
  window.setBusy(true);
  announceEli5Status(tr("quick_draft_eli5_rewriting"));
  try {
    const protectedRanges = modelProtectedRanges(slot.record);
    const protectedTools = window.AISystem6ProtectedRanges;
    if (!protectedTools) throw new Error("Protected range helper unavailable.");
    const sentinelized = protectedTools.protectTextWithSentinels(currentBody, protectedRanges);
    const baseline = explanationLens?.baselineKnowledge || "secondary-school";
    const terms = explanationLens?.mustKeepTerms?.length ? explanationLens.mustKeepTerms.join("、") : "";
    const userContent = [
      currentLanguage === "zh" ? "当前正文：" : "Current body:",
      sentinelized.protectedText,
      sentinelized.sentinels.length ? protectedSentinelBlock(sentinelized.sentinels, currentLanguage === "zh") : "",
      `${currentLanguage === "zh" ? "观众基础" : "Audience baseline"}：${baseline}`,
      terms ? `${currentLanguage === "zh" ? "必须保留的术语" : "Terms to keep"}：${terms}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const response = await fetchModelPayload(
      {
        model:
          typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : modelInput?.value?.trim() || "",
        messages: withMarkdownModelMessages([
          { role: "system", content: eli5Body },
          { role: "user", content: userContent },
        ]),
        temperature: 0.35,
        max_tokens: 5200,
        ai_system6_task_kind: "writing.eli5-rewrite",
        stream: false,
      },
      requestGuard.signal ?? null,
    );
    if (!response.ok) throw new Error(serviceErrorDetail(response.status, await response.text()));
    const result = (await response.json().catch(() => ({}))) as ChatJsonResponse;
    const raw = String(result?.choices?.[0]?.message?.content || "").trim();
    const cleaned = cleanMingmingQuickDraftBody(raw);
    // Durable the moment it arrives. This candidate only ever lands via an
    // explicit Apply (applyQuickDraftEli5Rewrite) or is walked away from
    // (cancelQuickDraftEli5Rewrite, or the writer just closing the candidate);
    // the receipt id rides along on pendingEli5Rewrite so either outcome can
    // mark it honestly instead of leaving it silently "running" forever.
    let quickDraftReceiptId = "";
    if (raw) {
      const recorded = (await window.AISystem6RunReceipts?.recordModelAnswer?.({
        projectId,
        sourceAppId: "quickDraft",
        intent: "eli5-rewrite",
        provider:
          typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady() ? "cloud" : "local",
        model: typeof window.quickDraftConnectedModelName === "function" ? window.quickDraftConnectedModelName() : "",
        answerText: raw,
      })) as { receiptId?: string } | null | undefined;
      quickDraftReceiptId = recorded?.receiptId || "";
    }
    const verification = protectedTools.verifyProtectedSentinels(cleaned, sentinelized.sentinels);
    if (!verification.valid) {
      announceEli5Status(tr("quick_draft_protect_failed", verification.errors[0] || ""));
      return false;
    }
    const finalBody = protectedTools.restoreProtectedSentinels(cleaned, sentinelized.sentinels);
    if (!finalBody) {
      announceEli5Status(tr("quick_draft_parse_failed"));
      return false;
    }
    if (looksLikePlaceholderDraft(finalBody)) {
      announceEli5Status(tr("quick_draft_placeholder_draft_rejected"));
      return false;
    }
    if (!task.stillOwnsActiveProject()) return false;
    pendingEli5Rewrite = { projectId, body: finalBody, receiptId: quickDraftReceiptId };
    showQuickDraftEli5Candidate(finalBody);
    announceEli5Status(tr("quick_draft_eli5_candidate_ready"));
    window.AISystem6ModelUserErrors?.clearRetryable?.("quickDraft-eli5-rewrite");
    return true;
  } catch (error) {
    const timedOut = window.quickDraftRequestTimedOut(error, requestGuard);
    if (!isAbortErrorName(error) || timedOut) {
      presentQuickDraftModelFailure(error, timedOut ? { timeout: true } : {});
    }
    return false;
  } finally {
    window.settleQuickDraftRequest(requestGuard);
    window.setBusy(false);
  }
}
async function applyQuickDraftEli5Rewrite() {
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  const candidate = pendingEli5Rewrite;
  if (!slot || !candidate || candidate.projectId !== activeProjectId) {
    pendingEli5Rewrite = null;
    hideQuickDraftEli5Candidate();
    window.setQuickDraftStatus(tr("quick_draft_eli5_candidate_gone"));
    return false;
  }
  const task = window.AISystem6DraftDesk.createQuickDraftAsyncTask({ create: false });
  if (!task?.stillOwnsActiveProject()) {
    pendingEli5Rewrite = null;
    return false;
  }
  const confirmed = await showSystemModal(tr("quick_draft_eli5_apply_confirm"), "confirm");
  if (confirmed !== "yes") {
    window.setQuickDraftStatus(tr("quick_draft_eli5_cancelled"));
    return false;
  }
  if (!task.stillOwnsActiveProject()) return false;
  const previousBody = String(window.refs.draft?.value || slot.record.workspace.body || "").trim();
  const currentRecord = task.currentRecord();
  if (!currentRecord) return false;
  const workspacePatch: Partial<QuickDraftWorkspace> = { body: candidate.body };
  const patch: QuickDraftWorkspacePatch = { stage: "draft", workspace: workspacePatch };
  if (previousBody) {
    const version = normalizeQuickDraftVersion({
      id: stableId("version"),
      body: previousBody,
      title: currentRecord.workspace.title,
      createdAt: new Date().toISOString(),
      reason: "before-eli5-rewrite",
      source: "quick-draft",
    });
    workspacePatch.versions = [...window.AISystem6DraftDesk.darkroomOf(currentRecord).versions, version].slice(-100);
  }
  if (!hasRecordedNegative()) {
    workspacePatch.composition = {
      ...window.AISystem6DraftDesk.darkroomOf(currentRecord),
      negative: previousBody,
      negativeUpdatedAt: new Date().toISOString(),
    };
  }
  if (currentRecord.workspace.titleMode !== "manual") {
    workspacePatch.title = window.titleFromBody(candidate.body);
  }
  if (window.refs.draft) window.refs.draft.value = candidate.body;
  pendingEli5Rewrite = null;
  const committed = await task.commit(patch, { captureForm: false });
  if (!committed.ok) {
    if (window.refs.draft) window.refs.draft.value = previousBody;
    window.setQuickDraftStatus(tr("quick_draft_save_failed"));
    return false;
  }
  hideQuickDraftEli5Candidate();
  window.AISystem6DraftDesk.renderQuickDraft(committed.record);
  window.setQuickDraftStatus(tr("quick_draft_eli5_applied"));
  if (candidate.receiptId) {
    window.AISystem6RunReceipts?.recordUserAction?.(candidate.receiptId, {
      action: "accept",
      finalBodyHash: typeof contentHash === "function" ? contentHash(candidate.body) : "",
    });
  }
  return true;
}
async function cancelQuickDraftEli5Rewrite() {
  if (pendingEli5Rewrite?.receiptId) {
    window.AISystem6RunReceipts?.recordUserAction?.(pendingEli5Rewrite.receiptId, { action: "reject" });
  }
  pendingEli5Rewrite = null;
  hideQuickDraftEli5Candidate();
  window.setQuickDraftStatus(tr("quick_draft_eli5_cancelled"));
  return true;
}
async function requestEli5Review() {
  window.collectRefs();
  const slot = window.AISystem6DraftDesk.activeProjectQuickDraft();
  if (!slot) {
    announceEli5Status(tr("quick_draft_no_project"));
    return false;
  }
  const projectId = slot.project.id;
  window.AISystem6ModelUserErrors?.registerRetryable?.({
    owner: "quickDraft-eli5-review",
    projectId,
    callback: () => requestEli5Review(),
  });
  const currentBody = String(window.refs.draft?.value || "").trim();
  if (!currentBody) {
    announceEli5Status(tr("quick_draft_needs_body"));
    window.refs.draft?.focus();
    return false;
  }
  if (!window.quickDraftModelAvailable()) {
    announceEli5Status(tr("quick_draft_connect_ai"));
    return false;
  }
  const reviewBody = quickDraftEli5PromptBody("lenses.eli5-review");
  if (!reviewBody) {
    announceEli5Status(tr("quick_draft_eli5_unavailable"));
    return false;
  }
  const requestGuard = window.beginQuickDraftRequest();
  window.setBusy(true);
  announceEli5Status(tr("quick_draft_eli5_reviewing"));
  try {
    const response = await fetchModelPayload(
      {
        model:
          typeof getLocalModelRequestName === "function" ? getLocalModelRequestName() : modelInput?.value?.trim() || "",
        messages: [
          { role: "system", content: reviewBody },
          { role: "user", content: currentBody },
        ],
        temperature: 0.2,
        max_tokens: 2600,
        ai_system6_task_kind: "writing.eli5-review",
        stream: false,
      },
      requestGuard.signal ?? null,
    );
    if (!response.ok) throw new Error(serviceErrorDetail(response.status, await response.text()));
    const result = (await response.json().catch(() => ({}))) as ChatJsonResponse;
    const raw = String(result?.choices?.[0]?.message?.content || "").trim();
    const data = window.AISystem6ModelTaskRuntime?.parseJsonText(raw);
    if (!data || typeof data !== "object") {
      throw new Error(tr("eli5_review_did_not_return_parseable"));
    }
    if (activeProjectId !== projectId) return false;
    // Findings return to the draft as anchored rows, not as a ClioTalk report.
    const findings = Array.isArray(data.findings)
      ? (data.findings as QuickDraftFinding[]).filter((finding) => finding && typeof finding === "object")
      : [];
    const keep = Array.isArray(data.keep) ? data.keep.map((entry) => String(entry || "")) : undefined;
    const shown = window.AISystem6QuickDraftListen?.setQuickDraftFindings?.(findings, keep);
    if (typeof shown !== "number") {
      announceEli5Status(tr("quick_draft_command_empty"));
      return false;
    }
    // The findings list itself is only visible while this session's memory
    // holds it (each fix-one below gets its own receipt when adopted, but the
    // review that found them is otherwise lost on reload). Record it as
    // delivered-and-shown: the list is durable and recoverable, not a draft
    // waiting for a landing decision.
    if (raw) {
      Promise.resolve(
        window.AISystem6RunReceipts?.recordModelAnswer?.({
          projectId,
          sourceAppId: "quickDraft",
          intent: "eli5-review",
          provider:
            typeof cloudConfig !== "undefined" && cloudConfig?.active && cloudCredentialReady() ? "cloud" : "local",
          model: typeof window.quickDraftConnectedModelName === "function" ? window.quickDraftConnectedModelName() : "",
          answerText: raw,
        }),
      ).then((recorded) => {
        const receiptId =
          recorded && typeof recorded === "object" && "receiptId" in recorded
            ? String((recorded as { receiptId?: unknown }).receiptId || "")
            : "";
        if (receiptId) {
          window.AISystem6RunReceipts?.recordUserAction?.(receiptId, { action: "accept" });
        }
      });
    }
    announceEli5Status(findings.length ? tr("quick_draft_done") : tr("quick_draft_eli5_review_none"));
    window.AISystem6ModelUserErrors?.clearRetryable?.("quickDraft-eli5-review");
    return true;
  } catch (error) {
    const timedOut = window.quickDraftRequestTimedOut(error, requestGuard);
    if (!isAbortErrorName(error) || timedOut) {
      presentQuickDraftModelFailure(error, timedOut ? { timeout: true } : {});
    }
    return false;
  } finally {
    window.settleQuickDraftRequest(requestGuard);
    window.setBusy(false);
  }
}
export function installQuickDraftAIModule(): void {
  // Every name the classic file put on window goes back on window (P3 step 10):
  // other desk scripts, adapters and the shell call them by name.
  Object.assign(window, {
    appendCommandResultToClioTalk,
    applyQuickDraftEli5Rewrite,
    askClioTalk,
    cancelQuickDraftEli5Rewrite,
    ensureQuickDraftClioTalk,
    requestEli5Review,
    requestEli5Rewrite,
    requestMingmingQuickDraft,
    requestQuickDraft,
    runClioTalkAction,
  });
  // Restore the classic globals: every top-level function in the old file was
  // a window property, and the still-classic siblings call some of them by name.
  Object.assign(window, {
    activeModelPayload,
    announceEli5Status,
    buildQuickDraftMingmingPrompt,
    collectVentOutline,
    commandResultMarkdown,
    hideQuickDraftEli5Candidate,
    isVentOutlineTask,
    nextActionNote,
    quickDraftCommandLabel,
    quickDraftEli5PromptBody,
    quickDraftTaskKind,
    runNextAction,
    showQuickDraftEli5Candidate,
    startWritingNow,
  });
  window.AISystem6QuickDraftAI = Object.freeze({
    askClioTalk,
    applyQuickDraftEli5Rewrite,
    cancelQuickDraftEli5Rewrite,
    collectVentOutline,
    requestEli5Review,
    requestEli5Rewrite,
    requestMingmingQuickDraft,
    requestQuickDraft,
    runClioTalkAction,
    runNextAction,
    startWritingNow,
  });
}
