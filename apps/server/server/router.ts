// Route dispatch table. Entries are matched by exact `METHOD PATH` first,
// then by `METHOD prefix` for routes that accept query strings.
// A request that matches neither returns null; server.js answers that
// with a structured 404.



import { isPublicDeployment, publicAgentCloudEnabled, publicGuestBridgeEnabled } from "./runtime-profile.ts";
import { embeddingsRelayConfig } from "./embeddings-relay.ts";
import type { IncomingMessage, ServerResponse } from "node:http";

type RouteHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;

/**
 * @typedef {(
 *   req: import("node:http").IncomingMessage,
 *   res: import("node:http").ServerResponse,
 * ) => void | Promise<void>} RouteHandler
 */

/**
 * Create a stable route handler without loading its implementation until the
 * first matching request. The resolved function is cached for all later calls.
 *
 * @param {() => Record<string, unknown>} loadModule
 * @param {string} modulePath
 * @param {string} exportName
 * @returns {RouteHandler}
 */
function lazyHandler(loadModule: () => Promise<object>, modulePath: string, exportName: string): RouteHandler {
  /** @type {RouteHandler | null} */
  let loaded: RouteHandler | null = null;
  return async function handleLazyRoute(req, res) {
    if (!loaded) {
      const routeModule = await loadModule();
      const candidate = routeModule && (routeModule as Record<string, unknown>)[exportName];
      if (typeof candidate !== "function") {
        throw new TypeError(`${modulePath} does not export ${exportName}.`);
      }
      loaded = /** @type {RouteHandler} */ (candidate as RouteHandler);
    }
    return loaded(req, res);
  };
}

const handleHealth = lazyHandler(() => import("./routes/health.ts"), "./routes/health.ts", "handleHealth");
const handleReady = lazyHandler(() => import("./routes/health.ts"), "./routes/health.ts", "handleReady");
const handleReaderExtract = lazyHandler(() => import("./routes/reader-extract.ts"), "./routes/reader-extract.ts", "handleReaderExtract");
const handleBrowseToken = lazyHandler(() => import("./browse/relay-node.ts"), "./browse/relay-node.ts", "handleBrowseToken");
const handleCapabilities = lazyHandler(() => import("./routes/capabilities.ts"), "./routes/capabilities.ts", "handleCapabilities");
const handleNativeStorageHealth = lazyHandler(() => import("./routes/native-storage.ts"), "./routes/native-storage.ts", "handleNativeStorageHealth");
const handleNativeStorageOp = lazyHandler(() => import("./routes/native-storage.ts"), "./routes/native-storage.ts", "handleNativeStorageOp");
const handleNativeShellStorageScript = lazyHandler(() => import("./routes/native-storage.ts"), "./routes/native-storage.ts", "handleNativeShellStorageScript");
const handleTurnstileSession = lazyHandler(() => import("./routes/public-session.ts"), "./routes/public-session.ts", "handleTurnstileSession");
const handleSessionStatus = lazyHandler(() => import("./routes/public-session.ts"), "./routes/public-session.ts", "handleSessionStatus");
const handleMacSharedToken = lazyHandler(() => import("./routes/public-session.ts"), "./routes/public-session.ts", "handleMacSharedToken");
const handleVersion = lazyHandler(() => import("./routes/version.ts"), "./routes/version.ts", "handleVersion");
const handleImporterStatus = lazyHandler(() => import("./routes/importer-status.ts"), "./routes/importer-status.ts", "handleImporterStatus");
const handleCloudModels = lazyHandler(() => import("./routes/cloud-models.ts"), "./routes/cloud-models.ts", "handleCloudModels");
const handleCloudStatus = lazyHandler(() => import("./routes/cloud-status.ts"), "./routes/cloud-status.ts", "handleCloudStatus");
const handleCloudQuota = lazyHandler(() => import("./routes/cloud-quota.ts"), "./routes/cloud-quota.ts", "handleCloudQuota");
const handleSubscriptionCliStatus = lazyHandler(() => import("./routes/subscription-cli-status.ts"), "./routes/subscription-cli-status.ts", "handleSubscriptionCliStatus");
const handleCloudCredentials = lazyHandler(() => import("./routes/cloud-credentials.ts"), "./routes/cloud-credentials.ts", "handleCloudCredentials");
const handleCloudEmbeddings = lazyHandler(() => import("./routes/cloud-embeddings.ts"), "./routes/cloud-embeddings.ts", "handleCloudEmbeddings");
const handleCloudChat = lazyHandler(() => import("./routes/cloud-chat.ts"), "./routes/cloud-chat.ts", "handleCloudChat");
const handleCloudFilesUpload = lazyHandler(() => import("./routes/cloud-files.ts"), "./routes/cloud-files.ts", "handleCloudFilesUpload");
const handleCloudFilesDelete = lazyHandler(() => import("./routes/cloud-files.ts"), "./routes/cloud-files.ts", "handleCloudFilesDelete");
const handleEmbeddings = lazyHandler(() => import("./routes/embeddings.ts"), "./routes/embeddings.ts", "handleEmbeddings");
const handleModelBudget = lazyHandler(() => import("./routes/model-budget.ts"), "./routes/model-budget.ts", "handleModelBudget");
const handleModels = lazyHandler(() => import("./routes/models.ts"), "./routes/models.ts", "handleModels");
const handleLocalModel = lazyHandler(() => import("./routes/local-model.ts"), "./routes/local-model.ts", "handleLocalModel");
const handleModelsLoadEmbedding = lazyHandler(() => import("./routes/models-load-embedding.ts"), "./routes/models-load-embedding.ts", "handleModelsLoadEmbedding");
const handleModelsLoad = lazyHandler(() => import("./routes/models-load.ts"), "./routes/models-load.ts", "handleModelsLoad");
const handleLmStudioSetup = lazyHandler(() => import("./routes/lmstudio-setup.ts"), "./routes/lmstudio-setup.ts", "handleLmStudioSetup");
const handleLmStudioStart = lazyHandler(() => import("./routes/lmstudio-start.ts"), "./routes/lmstudio-start.ts", "handleLmStudioStart");
const handleMacSharedSessionCreate = lazyHandler(() => import("./routes/mac-shared.ts"), "./routes/mac-shared.ts", "handleMacSharedSessionCreate");
const handleMacSharedSessionStatus = lazyHandler(() => import("./routes/mac-shared.ts"), "./routes/mac-shared.ts", "handleMacSharedSessionStatus");
const handleMacSharedSessionDelete = lazyHandler(() => import("./routes/mac-shared.ts"), "./routes/mac-shared.ts", "handleMacSharedSessionDelete");
const handleMacSharedChat = lazyHandler(() => import("./routes/mac-shared.ts"), "./routes/mac-shared.ts", "handleMacSharedChat");
const handleMacSharedQuota = lazyHandler(() => import("./routes/mac-shared.ts"), "./routes/mac-shared.ts", "handleMacSharedQuota");
const handleChat = lazyHandler(() => import("./routes/chat.ts"), "./routes/chat.ts", "handleChat");
const handleDeviceModelStatus = lazyHandler(() => import("./routes/device-model.ts"), "./routes/device-model.ts", "handleDeviceModelStatus");
const handleDeviceModelChat = lazyHandler(() => import("./routes/device-model.ts"), "./routes/device-model.ts", "handleDeviceModelChat");
const handleDeviceModelCatalog = lazyHandler(() => import("./routes/device-model.ts"), "./routes/device-model.ts", "handleDeviceModelCatalog");
const handleDeviceModelDownloadStart = lazyHandler(() => import("./routes/device-model.ts"), "./routes/device-model.ts", "handleDeviceModelDownloadStart");
const handleDeviceModelDownloadAttach = lazyHandler(() => import("./routes/device-model.ts"), "./routes/device-model.ts", "handleDeviceModelDownloadAttach");
const handleDeviceModelDownloadCancel = lazyHandler(() => import("./routes/device-model.ts"), "./routes/device-model.ts", "handleDeviceModelDownloadCancel");
const handleDraftThesis = lazyHandler(() => import("./routes/draft-thesis.ts"), "./routes/draft-thesis.ts", "handleDraftThesis");
const handleBureaucracyCaptions = lazyHandler(() => import("./routes/bureaucracy-captions.ts"), "./routes/bureaucracy-captions.ts", "handleBureaucracyCaptions");
const handleImageGenerate = lazyHandler(() => import("./routes/image-generate.ts"), "./routes/image-generate.ts", "handleImageGenerate");
const handleVisionAnalyze = lazyHandler(() => import("./routes/vision-analyze.ts"), "./routes/vision-analyze.ts", "handleVisionAnalyze");
const handleSearch = lazyHandler(() => import("./routes/search.ts"), "./routes/search.ts", "handleSearch");
const handleSearchAnswer = lazyHandler(() => import("./routes/search-answer.ts"), "./routes/search-answer.ts", "handleSearchAnswer");
const handleSearchTools = lazyHandler(() => import("./routes/search-tools.ts"), "./routes/search-tools.ts", "handleSearchTools");
const handleReader = lazyHandler(() => import("./routes/reader.ts"), "./routes/reader.ts", "handleReader");
const handleAaronBlog = lazyHandler(() => import("./routes/aaron-blog.ts"), "./routes/aaron-blog.ts", "handleAaronBlog");
const handleWensiQuanyong = lazyHandler(() => import("./routes/wensi-quanyong.ts"), "./routes/wensi-quanyong.ts", "handleWensiQuanyong");
const handleTimeMachine = lazyHandler(() => import("./routes/time-machine.ts"), "./routes/time-machine.ts", "handleTimeMachine");
const handleEndfieldSearch = lazyHandler(() => import("./routes/endfield-search.ts"), "./routes/endfield-search.ts", "handleEndfieldSearch");
const handleEndfieldAsk = lazyHandler(() => import("./routes/endfield-ask.ts"), "./routes/endfield-ask.ts", "handleEndfieldAsk");
const handleMcp = lazyHandler(() => import("./routes/mcp.ts"), "./routes/mcp.ts", "handleMcp");
const handleMcpClient = lazyHandler(() => import("./routes/mcp-client.ts"), "./routes/mcp-client.ts", "handleMcpClient");
const handleAgentExecutorStream = lazyHandler(() => import("./routes/agent-executor.ts"), "./routes/agent-executor.ts", "handleAgentExecutorStream");
const handleAgentExecutorReply = lazyHandler(() => import("./routes/agent-executor.ts"), "./routes/agent-executor.ts", "handleAgentExecutorReply");
const handleAgentExecutorToken = lazyHandler(() => import("./routes/agent-executor.ts"), "./routes/agent-executor.ts", "handleAgentExecutorToken");
const handleAgentFoldersChoose = lazyHandler(() => import("./routes/agent.ts"), "./routes/agent.ts", "handleAgentFoldersChoose");
const handleAgentFolderLevel = lazyHandler(() => import("./routes/agent.ts"), "./routes/agent.ts", "handleAgentFolderLevel");
const handleAgentFolders = lazyHandler(() => import("./routes/agent.ts"), "./routes/agent.ts", "handleAgentFolders");
const handleAgentRuns = lazyHandler(() => import("./routes/agent.ts"), "./routes/agent.ts", "handleAgentRuns");
const handleAgentRunAction = lazyHandler(() => import("./routes/agent.ts"), "./routes/agent.ts", "handleAgentRunAction");
const handleAgentSchedules = lazyHandler(() => import("./routes/agent.ts"), "./routes/agent.ts", "handleAgentSchedules");
const handleAgentTasks = lazyHandler(() => import("./routes/agent.ts"), "./routes/agent.ts", "handleAgentTasks");
const handleAgentTaskAction = lazyHandler(() => import("./routes/agent.ts"), "./routes/agent.ts", "handleAgentTaskAction");
const handleAgentStatus = lazyHandler(() => import("./routes/agent.ts"), "./routes/agent.ts", "handleAgentStatus");
const handleAgentCloudStatus = lazyHandler(() => import("./routes/agent-cloud.ts"), "./routes/agent-cloud.ts", "handleAgentCloudStatus");
const handleAgentCloudRuns = lazyHandler(() => import("./routes/agent-cloud.ts"), "./routes/agent-cloud.ts", "handleAgentCloudRuns");
const handleAgentCloudRunAction = lazyHandler(() => import("./routes/agent-cloud.ts"), "./routes/agent-cloud.ts", "handleAgentCloudRunAction");
const handleCliocodeRuns = lazyHandler(() => import("./routes/cliocode.ts"), "./routes/cliocode.ts", "handleCliocodeRuns");
const handleCliocodeRunAction = lazyHandler(() => import("./routes/cliocode.ts"), "./routes/cliocode.ts", "handleCliocodeRunAction");
const handleImportText = lazyHandler(() => import("./routes/import-text.ts"), "./routes/import-text.ts", "handleImportText");
const handleImportIworkConvert = lazyHandler(() => import("./routes/import-iwork-convert.ts"), "./routes/import-iwork-convert.ts", "handleImportIworkConvert");
const handleImportOcrPages = lazyHandler(() => import("./routes/import-ocr-pages.ts"), "./routes/import-ocr-pages.ts", "handleImportOcrPages");
const handleSubtitlesTranslate = lazyHandler(() => import("./routes/subtitles-translate.ts"), "./routes/subtitles-translate.ts", "handleSubtitlesTranslate");
const handleCmfCapabilities = lazyHandler(() => import("./routes/cmf-capabilities.ts"), "./routes/cmf-capabilities.ts", "handleCmfCapabilities");
const handleCmfExportUsdz = lazyHandler(() => import("./routes/cmf-export-usdz.ts"), "./routes/cmf-export-usdz.ts", "handleCmfExportUsdz");
const handleCmfRenderViews = lazyHandler(() => import("./routes/cmf-render-views.ts"), "./routes/cmf-render-views.ts", "handleCmfRenderViews");
const handleCmfRenderPreview = lazyHandler(() => import("./routes/cmf-render-preview.ts"), "./routes/cmf-render-preview.ts", "handleCmfRenderPreview");
const handleTypecycleAudio = lazyHandler(() => import("./routes/typecycle-youtube.ts"), "./routes/typecycle-youtube.ts", "handleTypecycleAudio");
const handleTypecycleYoutube = lazyHandler(() => import("./routes/typecycle-youtube.ts"), "./routes/typecycle-youtube.ts", "handleTypecycleYoutube");
const handleSystemMusic = lazyHandler(() => import("./routes/system-music.ts"), "./routes/system-music.ts", "handleSystemMusic");
const handleGamdlJobs = lazyHandler(() => import("./routes/gamdl.ts"), "./routes/gamdl.ts", "handleGamdlJobs");
const handleGamdlJob = lazyHandler(() => import("./routes/gamdl.ts"), "./routes/gamdl.ts", "handleGamdlJob");
const handleGamdlFile = lazyHandler(() => import("./routes/gamdl.ts"), "./routes/gamdl.ts", "handleGamdlFile");
const handleGamdlStatus = lazyHandler(() => import("./routes/gamdl.ts"), "./routes/gamdl.ts", "handleGamdlStatus");
const handleGamdlSign = lazyHandler(() => import("./routes/gamdl.ts"), "./routes/gamdl.ts", "handleGamdlSign");
const handleGamdlConsent = lazyHandler(() => import("./routes/gamdl.ts"), "./routes/gamdl.ts", "handleGamdlConsent");
const handleBridgePairPage = lazyHandler(() => import("./routes/music-bridge.ts"), "./routes/music-bridge.ts", "handleBridgePairPage");
const handleBridgePair = lazyHandler(() => import("./routes/music-bridge.ts"), "./routes/music-bridge.ts", "handleBridgePair");
const handleBridgePairings = lazyHandler(() => import("./routes/music-bridge.ts"), "./routes/music-bridge.ts", "handleBridgePairings");
const handleBridgeRevoke = lazyHandler(() => import("./routes/music-bridge.ts"), "./routes/music-bridge.ts", "handleBridgeRevoke");
const handleOneMoreTuneRound = lazyHandler(() => import("./routes/one-more-tune.ts"), "./routes/one-more-tune.ts", "handleOneMoreTuneRound");
const handleOneMoreTuneAnswer = lazyHandler(() => import("./routes/one-more-tune.ts"), "./routes/one-more-tune.ts", "handleOneMoreTuneAnswer");
const handleOneMoreTuneReport = lazyHandler(() => import("./routes/one-more-tune.ts"), "./routes/one-more-tune.ts", "handleOneMoreTuneReport");
const handleOneMoreTuneCredits = lazyHandler(() => import("./routes/one-more-tune.ts"), "./routes/one-more-tune.ts", "handleOneMoreTuneCredits");
const handleOneMoreTuneMedia = lazyHandler(() => import("./routes/one-more-tune.ts"), "./routes/one-more-tune.ts", "handleOneMoreTuneMedia");
const handleBonsaiOsm = lazyHandler(() => import("./routes/bonsai-osm.ts"), "./routes/bonsai-osm.ts", "handleBonsaiOsm");
const handleBonsaiElevation = lazyHandler(() => import("./routes/bonsai-osm.ts"), "./routes/bonsai-osm.ts", "handleBonsaiElevation");
const handleBonsaiPlace = lazyHandler(() => import("./routes/bonsai-osm.ts"), "./routes/bonsai-osm.ts", "handleBonsaiPlace");
const handleOneMoreTunePreview = lazyHandler(() => import("./routes/one-more-tune.ts"), "./routes/one-more-tune.ts", "handleOneMoreTunePreview");
const handleGoRedirect = lazyHandler(() => import("./routes/go.ts"), "./routes/go.ts", "handleGoRedirect");
// Get More: the user apps the writer installed, the public catalogue, staging
// and confirming an app. Local only except GET /api/apps/catalog, which is the
// same public catalogue /sdk/catalog.json already publishes.
const handleAppsInstalled = lazyHandler(() => import("./routes/apps.ts"), "./routes/apps.ts", "handleAppsInstalled");
const handleAppsCatalog = lazyHandler(() => import("./routes/apps.ts"), "./routes/apps.ts", "handleAppsCatalog");
const handleAppsInstall = lazyHandler(() => import("./routes/apps.ts"), "./routes/apps.ts", "handleAppsInstall");
const handleAppsInstallConfirm = lazyHandler(() => import("./routes/apps.ts"), "./routes/apps.ts", "handleAppsInstallConfirm");
const handleAppsRemove = lazyHandler(() => import("./routes/apps.ts"), "./routes/apps.ts", "handleAppsRemove");
const handleAppsOptional = lazyHandler(() => import("./routes/apps.ts"), "./routes/apps.ts", "handleAppsOptional");

/**
 * Full local route table. Keep the literal registration pairs intact: feature
 * verification checks this file as the source of truth for desktop support.
 * @type {Map<string, RouteHandler>}
 */
const localExactRoutes = new Map([
  ["GET /healthz", handleHealth],
  ["GET /readyz", handleReady],
  ["GET /api/capabilities", handleCapabilities],
  ["POST /api/browse/token", handleBrowseToken],
  ["POST /api/reader/extract", handleReaderExtract],
  ["POST /api/session/turnstile", handleTurnstileSession],
  ["GET /api/session/status", handleSessionStatus],
  ["POST /api/session/mac-token", handleMacSharedToken],
  ["GET /api/version", handleVersion],
  // P1b Mac native storage bridge (Option A): opt-in via
  // AISYSTEM6_NATIVE_STORAGE_ROOT; 503 otherwise. Local-only by omission from
  // the public route table.
  ["GET /api/storage/health", handleNativeStorageHealth],
  ["POST /api/storage/op", handleNativeStorageOp],
  ["GET /native-shell-storage.js", handleNativeShellStorageScript],
  // Get More (plan step 6): the writer's apps live in a folder outside the
  // repository, so these routes are local-only and never in the public table.
  // The catalogue read is public data, and the web desk's read-only Available
  // list uses it.
  ["GET /api/apps/installed", handleAppsInstalled],
  ["GET /api/apps/catalog", handleAppsCatalog],
  ["POST /api/apps/install", handleAppsInstall],
  ["POST /api/apps/install/confirm", handleAppsInstallConfirm],
  ["POST /api/apps/remove", handleAppsRemove],
  ["POST /api/apps/optional", handleAppsOptional],
  ["GET /api/importer-status", handleImporterStatus],
  ["GET /api/cloud/models", handleCloudModels],
  ["POST /api/cloud/status", handleCloudStatus],
  ["GET /api/cloud/quota", handleCloudQuota],
  ["GET /api/subscription-cli/status", handleSubscriptionCliStatus],
  ["POST /api/cloud/credentials", handleCloudCredentials],
  ["POST /api/cloud/embeddings", handleCloudEmbeddings],
  ["POST /api/cloud/chat", handleCloudChat],
  ["POST /api/cloud/files", handleCloudFilesUpload],
  ["DELETE /api/cloud/files", handleCloudFilesDelete],
  ["POST /api/embeddings", handleEmbeddings],
  ["POST /api/model-budget", handleModelBudget],
  ["GET /api/models", handleModels],
  // The desk page's own transport to its loopback model server. Local only:
  // a public visitor's LM Studio is never this host's (see the route header).
  ["GET /api/local-model", handleLocalModel],
  ["POST /api/local-model", handleLocalModel],
  ["POST /api/models/load-embedding", handleModelsLoadEmbedding],
  ["POST /api/models/load", handleModelsLoad],
  ["POST /api/lmstudio/setup", handleLmStudioSetup],
  ["POST /api/lmstudio/start", handleLmStudioStart],
  ["POST /api/mac-shared/session", handleMacSharedSessionCreate],
  ["GET /api/mac-shared/session", handleMacSharedSessionStatus],
  ["DELETE /api/mac-shared/session", handleMacSharedSessionDelete],
  ["POST /api/mac-shared/chat", handleMacSharedChat],
  ["GET /api/mac-shared/quota", handleMacSharedQuota],
  ["POST /api/chat", handleChat],
  ["GET /api/device-model/status", handleDeviceModelStatus],
  ["POST /api/device-model/chat", handleDeviceModelChat],
  ["GET /api/device-model/catalog", handleDeviceModelCatalog],
  ["POST /api/device-model/download", handleDeviceModelDownloadStart],
  ["GET /api/device-model/download", handleDeviceModelDownloadAttach],
  ["DELETE /api/device-model/download", handleDeviceModelDownloadCancel],
  ["POST /api/draft/thesis", handleDraftThesis],
  ["POST /api/bureaucracy/captions", handleBureaucracyCaptions],
  ["POST /api/image/generate", handleImageGenerate],
  ["POST /api/vision/analyze", handleVisionAnalyze],
  ["POST /api/import-text", handleImportText],
  ["POST /api/import-iwork-convert", handleImportIworkConvert],
  ["POST /api/import-ocr-pages", handleImportOcrPages],
  ["POST /api/subtitles/translate", handleSubtitlesTranslate],
  ["POST /api/search/answer", handleSearchAnswer],
  ["POST /api/search/tools", handleSearchTools],
  // The guest bridge is loopback-only by construction: none of these three
  // keys appear in publicExactRouteKeys, so the public profile never serves
  // them. /mcp admits itself (security/mcp-admission.js); the executor pair
  // sits under /api/ and takes the ordinary browser same-origin guard.
  ["POST /mcp", handleMcp],
  ["GET /mcp", handleMcp],
  ["DELETE /mcp", handleMcp],
  ["OPTIONS /mcp", handleMcp],
  // Outbound: the desk asks an external MCP server the writer configured.
  ["POST /api/mcp/client", handleMcpClient],
  ["GET /api/agent/executor", handleAgentExecutorStream],
  ["POST /api/agent/executor/reply", handleAgentExecutorReply],
  ["POST /api/agent/executor/token", handleAgentExecutorToken],
  // ClioTalk's engine host (docs/AGENT-HARNESS.md): shared folders, runs in
  // shadow copies, put-back. Local only — never in publicExactRouteKeys — and
  // loopback only even with LAN access on (routes/agent.js admits itself).
  // The per-boot token (D7) is never served over HTTP: the Mac shell hands it
  // to the page, and npm start prints a desk link carrying it in the URL
  // fragment (server.js), which is never sent to any server.
  ["POST /api/agent/folders/choose", handleAgentFoldersChoose],
  ["POST /api/agent/folders/level", handleAgentFolderLevel],
  ["GET /api/agent/status", handleAgentStatus],
  ["GET /api/agent/folders", handleAgentFolders],
  ["DELETE /api/agent/folders", handleAgentFolders],
  ["GET /api/agent/runs", handleAgentRuns],
  ["POST /api/agent/runs", handleAgentRuns],
  ["GET /api/agent/tasks", handleAgentTasks],
  ["POST /api/agent/tasks", handleAgentTasks],
  // ClioCode's engine host (docs/CLIOCODE-DESIGN.md, M9.3): in-place runs,
  // checkpoints, rewind. Same admission as /api/agent (routes/cliocode.js
  // admits itself) — local only, never in the public table.
  ["GET /api/cliocode/runs", handleCliocodeRuns],
  ["POST /api/cliocode/runs", handleCliocodeRuns],
  // ClioTalk's agent mode on the public web: a disposable container per run
  // (routes/agent-cloud.js). Public only with AI_SYSTEM6_PUBLIC_AGENT=1; local
  // only with AI_SYSTEM6_AGENT_CLOUD=1 on loopback (the handler refuses).
  ["GET /api/agent-cloud/status", handleAgentCloudStatus],
  ["POST /api/agent-cloud/runs", handleAgentCloudRuns],
  ["GET /api/cmf/capabilities", handleCmfCapabilities],
  ["POST /api/cmf/export-usdz", handleCmfExportUsdz],
  ["POST /api/cmf/render-views", handleCmfRenderViews],
  ["POST /api/cmf/render-preview", handleCmfRenderPreview],
  ["GET /api/typecycle/youtube", handleTypecycleYoutube],
  ["GET /api/typecycle/audio", handleTypecycleAudio],
  ["GET /api/music/system", handleSystemMusic],
  ["POST /api/music/system", handleSystemMusic],
  ["POST /api/music/gamdl/jobs", handleGamdlJobs],
  ["GET /api/music/gamdl/status", handleGamdlStatus],
  ["POST /api/music/gamdl/sign", handleGamdlSign],
  ["POST /api/music/gamdl/consent", handleGamdlConsent],
  // Pairing a public page with this Mac happens on a loopback page the public
  // page cannot script; its API calls are same-origin only.
  ["GET /bridge/pair", handleBridgePairPage],
  ["POST /api/music/bridge/pair", handleBridgePair],
  ["GET /api/music/bridge/pairings", handleBridgePairings],
  ["POST /api/music/bridge/revoke", handleBridgeRevoke],
  ["POST /api/one-more-tune/round", handleOneMoreTuneRound],
  ["POST /api/one-more-tune/answer", handleOneMoreTuneAnswer],
  ["GET /api/one-more-tune/report", handleOneMoreTuneReport],
  // Bonsai City's real-place import: OpenStreetMap features, terrain heights
  // and place search, fetched for the browser inside fixed limits.
  ["GET /api/bonsai/osm", handleBonsaiOsm],
  ["GET /api/bonsai/elevation", handleBonsaiElevation],
  ["GET /api/bonsai/place", handleBonsaiPlace],
]);

const publicExactRouteKeys = new Set([
  // Time Machine's web engine. Behind the public guard like every /api route,
  // so a token is only ever minted for a Turnstile-verified session.
  "POST /api/browse/token",
  // Reading View for a page the writer's browser already rendered: text in,
  // text out, no fetch.
  "POST /api/reader/extract",
  "GET /healthz",
  "GET /readyz",
  "GET /api/capabilities",
  "POST /api/session/turnstile",
  "GET /api/session/status",
  "POST /api/session/mac-token",
  "GET /api/version",
  // The public catalogue is the store's own listing (the same JSON under
  // /sdk/catalog.json). The web desk shows Available read-only from it; the
  // install routes above stay absent, so a presentation cannot install.
  "GET /api/apps/catalog",
  "GET /api/cloud/models",
  "POST /api/cloud/status",
  "GET /api/cloud/quota",
  "POST /api/cloud/chat",
  "POST /api/cloud/files",
  "DELETE /api/cloud/files",
  // Vision was local-only, so the public profile hid it. The cloud vision
  // model gives the public deployment a real image path, guarded by the same
  // Turnstile session and shared-cloud budget as /api/cloud/chat.
  "POST /api/vision/analyze",
  "POST /api/bureaucracy/captions",
  "POST /api/subtitles/translate",
  "POST /api/search/answer",
  "POST /api/draft/thesis",
  "GET /api/cmf/capabilities",
  "POST /api/cmf/export-usdz",
  "POST /api/cmf/render-views",
  "POST /api/cmf/render-preview",
  // One More Tune's own authority. Its three routes are the quiz: they hand
  // out a round, take one answer each, and report the bank's readiness. They
  // carry no credentials and read no writer's data, so the public deployment
  // serves them to a visitor the same way it serves search and the reader.
  "POST /api/one-more-tune/round",
  "POST /api/one-more-tune/answer",
  "GET /api/one-more-tune/report",
  // Bonsai City's real-place import. Public, but not session-free: each call
  // costs a third party's shared service, so it takes the Turnstile session,
  // the reader pool's concurrency and bonsai-osm.js's own daily ceiling.
  "GET /api/bonsai/osm",
  "GET /api/bonsai/elevation",
  "GET /api/bonsai/place",
]);

// The guest bridge on the public deployment is opt-in and off by default
// (AI_SYSTEM6_PUBLIC_MCP=1). Off, none of these paths exist in public mode at
// all, so the live site answers 404 rather than 401 and nothing about it
// changes. On, /mcp admits only a signed invitation to a named desk
// (security/mcp-admission.js), and the three executor paths stay under the
// ordinary Turnstile session guard because they belong to the writer's own
// page, not to the guest.
if (publicGuestBridgeEnabled) {
  [
    "POST /mcp",
    "GET /mcp",
    "DELETE /mcp",
    "OPTIONS /mcp",
    "GET /api/agent/executor",
    "POST /api/agent/executor/reply",
    "POST /api/agent/executor/token",
  ].forEach((key) => publicExactRouteKeys.add(key));
}

// ClioTalk's agent mode in a disposable container per run. Opt-in like the
// guest bridge (AI_SYSTEM6_PUBLIC_AGENT=1): off, the paths do not exist on the
// public deployment at all. On, they sit behind the ordinary Turnstile session
// guard, and every model call a run makes is booked by its proxy.
if (publicAgentCloudEnabled) {
  publicExactRouteKeys.add("GET /api/agent-cloud/status");
  publicExactRouteKeys.add("POST /api/agent-cloud/runs");
}

// The public deployment has no provider that can embed, so this route was
// local-only and the web build fell back to a model in the visitor's browser.
// With the relay configured it answers from the Pages deployment's Workers AI
// model — the same rung the desktop reaches through LM Studio — and without the
// relay the path does not exist in public mode at all, so nothing changes for a
// deployment that has not opted in.
if (isPublicDeployment && embeddingsRelayConfig()) {
  publicExactRouteKeys.add("POST /api/cloud/embeddings");
}

const exactRoutes = isPublicDeployment
  ? new Map([...localExactRoutes].filter(([key]) => publicExactRouteKeys.has(key)))
  : localExactRoutes;

/**
 * Routes matched by `METHOD PATH_PREFIX`. The handler is responsible
 * for parsing any query string. Order matters: the first prefix to
 * match wins.
 * @type {Array<{ method: string, prefix: string, handler: RouteHandler }>}
 */
const localPrefixRoutes = [
  { method: "GET", prefix: "/go", handler: handleGoRedirect },
  { method: "GET", prefix: "/api/search", handler: handleSearch },
  { method: "GET", prefix: "/api/reader", handler: handleReader },
  { method: "GET", prefix: "/api/aaron-blog", handler: handleAaronBlog },
  // 文思泉涌's server door (P1): site descriptions, article lists, single
  // article read/write, taxonomy. Deliberately NOT in publicPrefixRouteKeys —
  // a public deployment answers 404 for the whole group (risk table: the
  // fixed command table and the site folders are this Mac's own).
  { method: "GET", prefix: "/api/wensi-quanyong", handler: handleWensiQuanyong },
  { method: "PUT", prefix: "/api/wensi-quanyong", handler: handleWensiQuanyong },
  // P2: preview renders an unsaved draft; check runs the site's rule packages.
  { method: "POST", prefix: "/api/wensi-quanyong", handler: handleWensiQuanyong },
  { method: "GET", prefix: "/api/time-machine", handler: handleTimeMachine },
  { method: "GET", prefix: "/api/endfield/search", handler: handleEndfieldSearch },
  { method: "POST", prefix: "/api/endfield/search", handler: handleEndfieldSearch },
  { method: "POST", prefix: "/api/endfield/ask", handler: handleEndfieldAsk },
  { method: "GET", prefix: "/api/music/gamdl/jobs", handler: handleGamdlJob },
  { method: "GET", prefix: "/api/music/gamdl/files", handler: handleGamdlFile },
  { method: "GET", prefix: "/api/typecycle/audio", handler: handleTypecycleAudio },
  { method: "GET", prefix: "/api/one-more-tune/credits", handler: handleOneMoreTuneCredits },
  { method: "GET", prefix: "/api/one-more-tune/media", handler: handleOneMoreTuneMedia },
  { method: "GET", prefix: "/api/one-more-tune/preview", handler: handleOneMoreTunePreview },
  // /api/agent/runs/:id/{events,changes}, /api/agent/runs/:id/{stop,putback,discard}
  // and /api/agent/runs/:id/desk/:requestId (a desk-tools answer).
  { method: "GET", prefix: "/api/agent/runs", handler: handleAgentRunAction },
  { method: "POST", prefix: "/api/agent/runs", handler: handleAgentRunAction },
  // /api/agent/tasks/:id, /api/agent/tasks/:id/{stop,settle,turns,rewind,queue}, /api/agent/tasks/:id/queue/:queueId/remove and /api/agent/tasks/:id/objects/:objectId/projection-after.
  { method: "GET", prefix: "/api/agent/tasks", handler: handleAgentTaskAction },
  { method: "POST", prefix: "/api/agent/tasks", handler: handleAgentTaskAction },
  // /api/agent/schedules, /:id (GET, POST edit, DELETE) and /:id/run (POST).
  { method: "GET", prefix: "/api/agent/schedules", handler: handleAgentSchedules },
  { method: "POST", prefix: "/api/agent/schedules", handler: handleAgentSchedules },
  { method: "DELETE", prefix: "/api/agent/schedules", handler: handleAgentSchedules },
  // /api/cliocode/runs/:id/{events,checkpoints} and /:id/{stop,rewind,permission,mode,discard}.
  { method: "GET", prefix: "/api/cliocode/runs", handler: handleCliocodeRunAction },
  { method: "POST", prefix: "/api/cliocode/runs", handler: handleCliocodeRunAction },
  // /api/agent-cloud/runs/:id/{events,changes} and /:id/{stop,discard}.
  { method: "GET", prefix: "/api/agent-cloud/runs", handler: handleAgentCloudRunAction },
  { method: "POST", prefix: "/api/agent-cloud/runs", handler: handleAgentCloudRunAction },
];

const publicPrefixRouteKeys = new Set([
  "GET /go",
  "GET /api/search",
  "GET /api/reader",
  "GET /api/aaron-blog",
  "GET /api/time-machine",
  "GET /api/endfield/search",
  "POST /api/endfield/search",
  "POST /api/endfield/ask",
  // The credits path every question carries, and the reviewed-asset route a
  // question would use if this deck ever had one. Both are the question's own
  // material, served to whoever is looking at the question.
  "GET /api/one-more-tune/credits",
  "GET /api/one-more-tune/media",
  // The question's own sound, relayed by this host for a reader whose network
  // cannot reach the store's CDN. It is the same promotional preview the round
  // hands out, and a quiz played by ear has no other way to be played.
  "GET /api/one-more-tune/preview",
]);

if (publicAgentCloudEnabled) {
  publicPrefixRouteKeys.add("GET /api/agent-cloud/runs");
  publicPrefixRouteKeys.add("POST /api/agent-cloud/runs");
}

const prefixRoutes = isPublicDeployment
  ? localPrefixRoutes.filter((route) =>
      publicPrefixRouteKeys.has(`${route.method} ${route.prefix}`))
  : localPrefixRoutes;

/**
 * Resolve a request to a handler. Returns null if no route matches.
 *
 * @param {import("node:http").IncomingMessage} req
 * @returns {RouteHandler | null}
 */
function resolveRoute(req: IncomingMessage) {
  const method = req.method || "GET";
  const url = req.url || "/";
  let pathname = url;
  try {
    pathname = new URL(url, `http://${req.headers.host || "localhost"}`).pathname;
  } catch {
    pathname = url.split("?")[0] || "/";
  }

  // Exact routes match the URL pathname so handlers can opt into
  // query parameters without needing a prefix route.
  const exact = exactRoutes.get(`${method} ${pathname}`);
  if (exact) return exact;

  for (const route of prefixRoutes) {
    if (
      route.method === method
      && (pathname === route.prefix || pathname.startsWith(`${route.prefix}/`))
    ) {
      return route.handler;
    }
  }

  return null;
}

/**
 * @returns {string[]} Migrated routes in `METHOD PATH` form.
 */
function listMigratedRoutes() {
  const out = [...exactRoutes.keys()];
  for (const route of prefixRoutes) {
    out.push(`${route.method} ${route.prefix}*`);
  }
  return out.sort();
}

export { resolveRoute, listMigratedRoutes };
