// Route dispatch table. Entries are matched by exact `METHOD PATH` first,
// then by `METHOD prefix` for routes that accept query strings.
// A request that matches neither returns null; server.js answers that
// with a structured 404.

"use strict";

const { isPublicDeployment, publicAgentCloudEnabled, publicGuestBridgeEnabled } = require("./runtime-profile.js");
const { embeddingsRelayConfig } = require("./embeddings-relay.js");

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
function lazyHandler(loadModule, modulePath, exportName) {
  /** @type {RouteHandler | null} */
  let loaded = null;
  return async function handleLazyRoute(req, res) {
    if (!loaded) {
      const routeModule = loadModule();
      const candidate = routeModule && routeModule[exportName];
      if (typeof candidate !== "function") {
        throw new TypeError(`${modulePath} does not export ${exportName}.`);
      }
      loaded = /** @type {RouteHandler} */ (candidate);
    }
    return loaded(req, res);
  };
}

const handleHealth = lazyHandler(() => require("./routes/health.js"), "./routes/health.js", "handleHealth");
const handleReady = lazyHandler(() => require("./routes/health.js"), "./routes/health.js", "handleReady");
const handleReaderExtract = lazyHandler(() => require("./routes/reader-extract.js"), "./routes/reader-extract.js", "handleReaderExtract");
const handleBrowseToken = lazyHandler(() => require("./browse/relay-node.js"), "./browse/relay-node.js", "handleBrowseToken");
const handleCapabilities = lazyHandler(() => require("./routes/capabilities.js"), "./routes/capabilities.js", "handleCapabilities");
const handleNativeStorageHealth = lazyHandler(() => require("./routes/native-storage.js"), "./routes/native-storage.js", "handleNativeStorageHealth");
const handleNativeStorageOp = lazyHandler(() => require("./routes/native-storage.js"), "./routes/native-storage.js", "handleNativeStorageOp");
const handleNativeShellStorageScript = lazyHandler(() => require("./routes/native-storage.js"), "./routes/native-storage.js", "handleNativeShellStorageScript");
const handleTurnstileSession = lazyHandler(() => require("./routes/public-session.js"), "./routes/public-session.js", "handleTurnstileSession");
const handleSessionStatus = lazyHandler(() => require("./routes/public-session.js"), "./routes/public-session.js", "handleSessionStatus");
const handleMacSharedToken = lazyHandler(() => require("./routes/public-session.js"), "./routes/public-session.js", "handleMacSharedToken");
const handleVersion = lazyHandler(() => require("./routes/version.js"), "./routes/version.js", "handleVersion");
const handleImporterStatus = lazyHandler(() => require("./routes/importer-status.js"), "./routes/importer-status.js", "handleImporterStatus");
const handleCloudModels = lazyHandler(() => require("./routes/cloud-models.js"), "./routes/cloud-models.js", "handleCloudModels");
const handleCloudStatus = lazyHandler(() => require("./routes/cloud-status.js"), "./routes/cloud-status.js", "handleCloudStatus");
const handleCloudQuota = lazyHandler(() => require("./routes/cloud-quota.js"), "./routes/cloud-quota.js", "handleCloudQuota");
const handleSubscriptionCliStatus = lazyHandler(() => require("./routes/subscription-cli-status.js"), "./routes/subscription-cli-status.js", "handleSubscriptionCliStatus");
const handleCloudCredentials = lazyHandler(() => require("./routes/cloud-credentials.js"), "./routes/cloud-credentials.js", "handleCloudCredentials");
const handleCloudEmbeddings = lazyHandler(() => require("./routes/cloud-embeddings.js"), "./routes/cloud-embeddings.js", "handleCloudEmbeddings");
const handleCloudChat = lazyHandler(() => require("./routes/cloud-chat.js"), "./routes/cloud-chat.js", "handleCloudChat");
const handleCloudFilesUpload = lazyHandler(() => require("./routes/cloud-files.js"), "./routes/cloud-files.js", "handleCloudFilesUpload");
const handleCloudFilesDelete = lazyHandler(() => require("./routes/cloud-files.js"), "./routes/cloud-files.js", "handleCloudFilesDelete");
const handleEmbeddings = lazyHandler(() => require("./routes/embeddings.js"), "./routes/embeddings.js", "handleEmbeddings");
const handleModelBudget = lazyHandler(() => require("./routes/model-budget.js"), "./routes/model-budget.js", "handleModelBudget");
const handleModels = lazyHandler(() => require("./routes/models.js"), "./routes/models.js", "handleModels");
const handleLocalModel = lazyHandler(() => require("./routes/local-model.js"), "./routes/local-model.js", "handleLocalModel");
const handleModelsLoadEmbedding = lazyHandler(() => require("./routes/models-load-embedding.js"), "./routes/models-load-embedding.js", "handleModelsLoadEmbedding");
const handleModelsLoad = lazyHandler(() => require("./routes/models-load.js"), "./routes/models-load.js", "handleModelsLoad");
const handleLmStudioSetup = lazyHandler(() => require("./routes/lmstudio-setup.js"), "./routes/lmstudio-setup.js", "handleLmStudioSetup");
const handleLmStudioStart = lazyHandler(() => require("./routes/lmstudio-start.js"), "./routes/lmstudio-start.js", "handleLmStudioStart");
const handleMacSharedSessionCreate = lazyHandler(() => require("./routes/mac-shared.js"), "./routes/mac-shared.js", "handleMacSharedSessionCreate");
const handleMacSharedSessionStatus = lazyHandler(() => require("./routes/mac-shared.js"), "./routes/mac-shared.js", "handleMacSharedSessionStatus");
const handleMacSharedSessionDelete = lazyHandler(() => require("./routes/mac-shared.js"), "./routes/mac-shared.js", "handleMacSharedSessionDelete");
const handleMacSharedChat = lazyHandler(() => require("./routes/mac-shared.js"), "./routes/mac-shared.js", "handleMacSharedChat");
const handleMacSharedQuota = lazyHandler(() => require("./routes/mac-shared.js"), "./routes/mac-shared.js", "handleMacSharedQuota");
const handleChat = lazyHandler(() => require("./routes/chat.js"), "./routes/chat.js", "handleChat");
const handleDeviceModelStatus = lazyHandler(() => require("./routes/device-model.js"), "./routes/device-model.js", "handleDeviceModelStatus");
const handleDeviceModelChat = lazyHandler(() => require("./routes/device-model.js"), "./routes/device-model.js", "handleDeviceModelChat");
const handleDeviceModelCatalog = lazyHandler(() => require("./routes/device-model.js"), "./routes/device-model.js", "handleDeviceModelCatalog");
const handleDeviceModelDownloadStart = lazyHandler(() => require("./routes/device-model.js"), "./routes/device-model.js", "handleDeviceModelDownloadStart");
const handleDeviceModelDownloadAttach = lazyHandler(() => require("./routes/device-model.js"), "./routes/device-model.js", "handleDeviceModelDownloadAttach");
const handleDeviceModelDownloadCancel = lazyHandler(() => require("./routes/device-model.js"), "./routes/device-model.js", "handleDeviceModelDownloadCancel");
const handleDraftThesis = lazyHandler(() => require("./routes/draft-thesis.js"), "./routes/draft-thesis.js", "handleDraftThesis");
const handleBureaucracyCaptions = lazyHandler(() => require("./routes/bureaucracy-captions.js"), "./routes/bureaucracy-captions.js", "handleBureaucracyCaptions");
const handleImageGenerate = lazyHandler(() => require("./routes/image-generate.js"), "./routes/image-generate.js", "handleImageGenerate");
const handleVisionAnalyze = lazyHandler(() => require("./routes/vision-analyze.js"), "./routes/vision-analyze.js", "handleVisionAnalyze");
const handleSearch = lazyHandler(() => require("./routes/search.js"), "./routes/search.js", "handleSearch");
const handleSearchAnswer = lazyHandler(() => require("./routes/search-answer.js"), "./routes/search-answer.js", "handleSearchAnswer");
const handleSearchTools = lazyHandler(() => require("./routes/search-tools.js"), "./routes/search-tools.js", "handleSearchTools");
const handleReader = lazyHandler(() => require("./routes/reader.js"), "./routes/reader.js", "handleReader");
const handleAaronBlog = lazyHandler(() => require("./routes/aaron-blog.js"), "./routes/aaron-blog.js", "handleAaronBlog");
const handleWensiQuanyong = lazyHandler(() => require("./routes/wensi-quanyong.js"), "./routes/wensi-quanyong.js", "handleWensiQuanyong");
const handleTimeMachine = lazyHandler(() => require("./routes/time-machine.js"), "./routes/time-machine.js", "handleTimeMachine");
const handleEndfieldSearch = lazyHandler(() => require("./routes/endfield-search.js"), "./routes/endfield-search.js", "handleEndfieldSearch");
const handleEndfieldAsk = lazyHandler(() => require("./routes/endfield-ask.js"), "./routes/endfield-ask.js", "handleEndfieldAsk");
const handleMcp = lazyHandler(() => require("./routes/mcp.js"), "./routes/mcp.js", "handleMcp");
const handleMcpClient = lazyHandler(() => require("./routes/mcp-client.js"), "./routes/mcp-client.js", "handleMcpClient");
const handleAgentExecutorStream = lazyHandler(() => require("./routes/agent-executor.js"), "./routes/agent-executor.js", "handleAgentExecutorStream");
const handleAgentExecutorReply = lazyHandler(() => require("./routes/agent-executor.js"), "./routes/agent-executor.js", "handleAgentExecutorReply");
const handleAgentExecutorToken = lazyHandler(() => require("./routes/agent-executor.js"), "./routes/agent-executor.js", "handleAgentExecutorToken");
const handleAgentFoldersChoose = lazyHandler(() => require("./routes/agent.js"), "./routes/agent.js", "handleAgentFoldersChoose");
const handleAgentFolderLevel = lazyHandler(() => require("./routes/agent.js"), "./routes/agent.js", "handleAgentFolderLevel");
const handleAgentFolders = lazyHandler(() => require("./routes/agent.js"), "./routes/agent.js", "handleAgentFolders");
const handleAgentRuns = lazyHandler(() => require("./routes/agent.js"), "./routes/agent.js", "handleAgentRuns");
const handleAgentRunAction = lazyHandler(() => require("./routes/agent.js"), "./routes/agent.js", "handleAgentRunAction");
const handleAgentSchedules = lazyHandler(() => require("./routes/agent.js"), "./routes/agent.js", "handleAgentSchedules");
const handleAgentTasks = lazyHandler(() => require("./routes/agent.js"), "./routes/agent.js", "handleAgentTasks");
const handleAgentTaskAction = lazyHandler(() => require("./routes/agent.js"), "./routes/agent.js", "handleAgentTaskAction");
const handleAgentStatus = lazyHandler(() => require("./routes/agent.js"), "./routes/agent.js", "handleAgentStatus");
const handleAgentCloudStatus = lazyHandler(() => require("./routes/agent-cloud.js"), "./routes/agent-cloud.js", "handleAgentCloudStatus");
const handleAgentCloudRuns = lazyHandler(() => require("./routes/agent-cloud.js"), "./routes/agent-cloud.js", "handleAgentCloudRuns");
const handleAgentCloudRunAction = lazyHandler(() => require("./routes/agent-cloud.js"), "./routes/agent-cloud.js", "handleAgentCloudRunAction");
const handleCliocodeRuns = lazyHandler(() => require("./routes/cliocode.js"), "./routes/cliocode.js", "handleCliocodeRuns");
const handleCliocodeRunAction = lazyHandler(() => require("./routes/cliocode.js"), "./routes/cliocode.js", "handleCliocodeRunAction");
const handleImportText = lazyHandler(() => require("./routes/import-text.js"), "./routes/import-text.js", "handleImportText");
const handleImportIworkConvert = lazyHandler(() => require("./routes/import-iwork-convert.js"), "./routes/import-iwork-convert.js", "handleImportIworkConvert");
const handleImportOcrPages = lazyHandler(() => require("./routes/import-ocr-pages.js"), "./routes/import-ocr-pages.js", "handleImportOcrPages");
const handleSubtitlesTranslate = lazyHandler(() => require("./routes/subtitles-translate.js"), "./routes/subtitles-translate.js", "handleSubtitlesTranslate");
const handleCmfCapabilities = lazyHandler(() => require("./routes/cmf-capabilities.js"), "./routes/cmf-capabilities.js", "handleCmfCapabilities");
const handleCmfExportUsdz = lazyHandler(() => require("./routes/cmf-export-usdz.js"), "./routes/cmf-export-usdz.js", "handleCmfExportUsdz");
const handleCmfRenderViews = lazyHandler(() => require("./routes/cmf-render-views.js"), "./routes/cmf-render-views.js", "handleCmfRenderViews");
const handleCmfRenderPreview = lazyHandler(() => require("./routes/cmf-render-preview.js"), "./routes/cmf-render-preview.js", "handleCmfRenderPreview");
const handleTypecycleAudio = lazyHandler(() => require("./routes/typecycle-youtube.js"), "./routes/typecycle-youtube.js", "handleTypecycleAudio");
const handleTypecycleYoutube = lazyHandler(() => require("./routes/typecycle-youtube.js"), "./routes/typecycle-youtube.js", "handleTypecycleYoutube");
const handleSystemMusic = lazyHandler(() => require("./routes/system-music.js"), "./routes/system-music.js", "handleSystemMusic");
const handleGamdlJobs = lazyHandler(() => require("./routes/gamdl.js"), "./routes/gamdl.js", "handleGamdlJobs");
const handleGamdlJob = lazyHandler(() => require("./routes/gamdl.js"), "./routes/gamdl.js", "handleGamdlJob");
const handleGamdlFile = lazyHandler(() => require("./routes/gamdl.js"), "./routes/gamdl.js", "handleGamdlFile");
const handleGamdlStatus = lazyHandler(() => require("./routes/gamdl.js"), "./routes/gamdl.js", "handleGamdlStatus");
const handleGamdlSign = lazyHandler(() => require("./routes/gamdl.js"), "./routes/gamdl.js", "handleGamdlSign");
const handleGamdlConsent = lazyHandler(() => require("./routes/gamdl.js"), "./routes/gamdl.js", "handleGamdlConsent");
const handleBridgePairPage = lazyHandler(() => require("./routes/music-bridge.js"), "./routes/music-bridge.js", "handleBridgePairPage");
const handleBridgePair = lazyHandler(() => require("./routes/music-bridge.js"), "./routes/music-bridge.js", "handleBridgePair");
const handleBridgePairings = lazyHandler(() => require("./routes/music-bridge.js"), "./routes/music-bridge.js", "handleBridgePairings");
const handleBridgeRevoke = lazyHandler(() => require("./routes/music-bridge.js"), "./routes/music-bridge.js", "handleBridgeRevoke");
const handleOneMoreTuneRound = lazyHandler(() => require("./routes/one-more-tune.js"), "./routes/one-more-tune.js", "handleOneMoreTuneRound");
const handleOneMoreTuneAnswer = lazyHandler(() => require("./routes/one-more-tune.js"), "./routes/one-more-tune.js", "handleOneMoreTuneAnswer");
const handleOneMoreTuneReport = lazyHandler(() => require("./routes/one-more-tune.js"), "./routes/one-more-tune.js", "handleOneMoreTuneReport");
const handleOneMoreTuneCredits = lazyHandler(() => require("./routes/one-more-tune.js"), "./routes/one-more-tune.js", "handleOneMoreTuneCredits");
const handleOneMoreTuneMedia = lazyHandler(() => require("./routes/one-more-tune.js"), "./routes/one-more-tune.js", "handleOneMoreTuneMedia");
const handleBonsaiOsm = lazyHandler(() => require("./routes/bonsai-osm.js"), "./routes/bonsai-osm.js", "handleBonsaiOsm");
const handleBonsaiElevation = lazyHandler(() => require("./routes/bonsai-osm.js"), "./routes/bonsai-osm.js", "handleBonsaiElevation");
const handleBonsaiPlace = lazyHandler(() => require("./routes/bonsai-osm.js"), "./routes/bonsai-osm.js", "handleBonsaiPlace");
const handleOneMoreTunePreview = lazyHandler(() => require("./routes/one-more-tune.js"), "./routes/one-more-tune.js", "handleOneMoreTunePreview");
const handleGoRedirect = lazyHandler(() => require("./routes/go.js"), "./routes/go.js", "handleGoRedirect");
// Get More: the user apps the writer installed, the public catalogue, staging
// and confirming an app. Local only except GET /api/apps/catalog, which is the
// same public catalogue /sdk/catalog.json already publishes.
const handleAppsInstalled = lazyHandler(() => require("./routes/apps.js"), "./routes/apps.js", "handleAppsInstalled");
const handleAppsCatalog = lazyHandler(() => require("./routes/apps.js"), "./routes/apps.js", "handleAppsCatalog");
const handleAppsInstall = lazyHandler(() => require("./routes/apps.js"), "./routes/apps.js", "handleAppsInstall");
const handleAppsInstallConfirm = lazyHandler(() => require("./routes/apps.js"), "./routes/apps.js", "handleAppsInstallConfirm");
const handleAppsRemove = lazyHandler(() => require("./routes/apps.js"), "./routes/apps.js", "handleAppsRemove");
const handleAppsOptional = lazyHandler(() => require("./routes/apps.js"), "./routes/apps.js", "handleAppsOptional");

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
function resolveRoute(req) {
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

module.exports = {
  resolveRoute,
  listMigratedRoutes,
};
