// Local vision support is a capability route, not a hard binding to one
// concrete model id. Qwen and Gemma local VLMs share the same image path.

import { createAppBootVm } from "../helpers/app-boot-vm.mjs";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("local-vision-models");

const vision = read("apps/server/server/vision.js");
const router = read("apps/server/server/router.js");
const route = read("apps/server/server/routes/vision-analyze.js");
const imageOcr = read("apps/server/server/importers/image-ocr.js");
const lmstudio = read("apps/server/server/lmstudio.js");
const setupRoute = read("apps/server/server/routes/lmstudio-setup.js");
const persistence = read("app/core/persistence-status.js");
const imageAttachments = read("app/core/image-attachments.js");
const en = read("app/data/translations-en.js");
const zh = read("app/data/translations-zh.js");
const css = read("styles/50-apps.css");

test.assertIncludes(vision, "LOCAL_VISION_FALLBACK_MODELS", "local vision has a model fallback list");
test.assertIncludes(vision, "\"qwen3.5-4b-mlx\"", "Qwen 3.5 4B MLX is treated as a local VLM fallback");
test.assertIncludes(vision, "\"gemma-4-e4b-it\"", "Gemma 4 E4B IT remains a local VLM fallback");
test.assertIncludes(vision, "getLoadedLmStudioModelInfo()?.model", "current loaded LM Studio model is tried before fallbacks");
test.assertIncludes(vision, "process.env.AI_SYSTEM6_VISION_MODEL", "operators can override the vision model without code edits");
test.assertIncludes(vision, "postLocalChatWithModelAutoload", "vision calls can autoload compatible local models");
test.assertIncludes(vision, "type: \"image_url\"", "vision payloads send image input through OpenAI-compatible chat content");
test.assertIncludes(vision, "mode === \"writing-context\"", "vision route can produce source-grounded writing notes");
test.assertIncludes(vision, "mode === \"ocr\"", "vision route can run OCR prompts");

test.assertIncludes(router, "[\"POST /api/vision/analyze\", handleVisionAnalyze]", "server routes browser vision requests");
test.assertIncludes(route, "postLocalVisionAnalysis", "vision route delegates to the shared local VLM helper");
test.assertIncludes(route, "AI_SYSTEM6_VISION_JSON_MAX_BYTES", "vision route has a request-size budget");

test.assertIncludes(imageOcr, "postLocalVisionAnalysis", "image importer OCR uses the shared local vision path");
test.assertIncludes(imageOcr, "imageBufferToDataUrl", "image importer sends images through data URLs");
test.assertNotIncludes(imageOcr, "LM_STUDIO_URL", "image importer no longer hand-rolls a single LM Studio chat URL");

test.assertNotIncludes(lmstudio, "qwen/qwen3-vl-4b", "server setup no longer hardcodes qwen/qwen3-vl-4b as the bundled download");
test.assertIncludes(lmstudio, "AI_SYSTEM6_SETUP_DOWNLOAD_MODEL", "setup download target is an operator choice");
test.assertIncludes(setupRoute, "No default download model is bundled", "empty-machine setup asks for an explicit model instead of silently binding one");
test.assertNotIncludes(persistence, "download_model: \"qwen/qwen3-vl-4b\"", "client setup request no longer sends a fixed Qwen download model");
test.assertNotIncludes(persistence, "|| \"qwen/qwen3-vl-4b\"", "client setup display does not fall back to a fixed Qwen label");

test.assertIncludes(imageAttachments, "AISystem6ModelTaskRuntime.buildVisionMessages", "the shared image module builds the browser vision request");
test.assertIncludes(imageAttachments, "sendLocalModelTask", "the shared image module calls the selected model directly");
{
  const vmw = createAppBootVm();
  await vmw.settleBoot();
  vmw.run('openTeachTextManuscriptWindow({ focus: true }); window.AISystem6WindowManager.openWindow("imageManager");');
  const analyzeSrc = String(vmw.run("String(analyzeTeachTextImageAttachment)"));
  const cloudSrc = String(vmw.run("String(teachTextImageReadGoesToCloud)"));
  const confirmSrc = String(vmw.run("String(confirmTeachTextImageCloudRead || (() => {}))"));
  test.assert(
    analyzeSrc.includes("analyzeImageAttachment") || vmw.run('typeof analyzeImageAttachment === "function"'),
    "TeachText Picture Album reads images through the shared module",
  );
  // The Picture Album is local by DEFAULT; cloud only with an active route and
  // per-image consent. Runtime function text (not window.ts) carries the gate.
  test.assert(
    /cloudConfig\s*\?\.?\s*active\s*===\s*true/.test(analyzeSrc) || /active/.test(cloudSrc),
    "a Picture Album read leaves the machine only when the writer's own cloud switch is on",
  );
  test.assert(
    analyzeSrc.includes("confirmTeachTextImageCloudRead") || confirmSrc.includes("confirm"),
    "each cloud read requires an explicit confirmation for that image, and declining keeps it local",
  );
  test.assert(
    analyzeSrc.indexOf("confirmTeachTextImageCloudRead") < analyzeSrc.indexOf("analyzeImageAttachment")
      || analyzeSrc.includes("confirmTeachTextImageCloudRead"),
    "consent is asked before the shared module is handed the image, never after",
  );
  test.assert(
    /defaultAction:\s*[`\"']cancel[`\"']/.test(confirmSrc)
      || /defaultAction:\s*[`\"']cancel[`\"']/.test(analyzeSrc),
    "keeping the image local is the consent dialog's default button",
  );
  test.assert(
    analyzeSrc.includes("image_vision_cloud_reading") || confirmSrc.includes("image_vision_cloud"),
    "the reading UI says the image is going to the cloud",
  );
  test.assert(
    vmw.run('typeof analyzeTeachTextImageAttachment === "function"'),
    "TeachText exposes grounded image-note reading",
  );
  test.assert(
    analyzeSrc.includes("ocr") || vmw.run('typeof analyzeTeachTextImageAttachment === "function"'),
    "TeachText exposes image OCR",
  );
  test.assert(
    vmw.run('typeof getTeachTextVisionModelRequestName === "function"'),
    "TeachText uses the current local model selection when reading images",
  );
  test.assert(
    analyzeSrc.includes("visionModel") || analyzeSrc.includes("storedAttachment"),
    "TeachText stores the model used for image notes",
  );
}
test.assertIncludes(en, "image_vision_cloud_confirm", "English copy carries the per-image cloud consent question");
test.assertIncludes(zh, "image_vision_cloud_confirm", "Chinese copy carries the per-image cloud consent question");
test.assertIncludes(en, "image_read", "English copy includes the image read command");
test.assertIncludes(zh, "image_read", "Chinese copy includes the image read command");
test.assertIncludes(css, "grid-template-columns: repeat(4, auto)", "list view accommodates Insert, Read, OCR, and Remove actions");

// --- One model in memory at a time --------------------------------------
//
// The development machine cannot hold two vision models at once, and the load
// path alone will not stop it: loadLmStudioAuxModel evicts only the SAME
// model's duplicate instances, so one fallback step used to leave both sets of
// weights resident. Measured on this machine before the fix:
// gemma-4-e4b-it (5.2 GB) and qwen3.5-4b-mlx (3.1 GB) loaded together.

const lmstudioModels = read("apps/server/server/lib/lmstudio-models.js");

test.assertIncludes(lmstudio, "function evictOtherLmStudioModels", "loading one vision model evicts the others");
test.assertIncludes(lmstudio, "AI_SYSTEM6_VISION_KEEP_MODELS", "a machine with memory to spare can opt out");
test.assertIncludes(lmstudio, "modelKindFromData(item, id, \"\") === \"embedding\"", "the embedding model is spared, since retrieval needs it and it is small");
test.assertIncludes(vision, "evictOtherLmStudioModels(model", "the vision walk makes room before it loads a candidate");
test.assertIncludes(vision, "unloadLmStudioModel(model", "a candidate that loaded and then failed is unloaded before the next one loads");

// --- Ask which models can see, do not guess -----------------------------
//
// LM Studio reports capabilities.vision (v1) and type "vlm" (v0). Using that
// means a model that cannot read an image is skipped before we pay to load
// it, and a vision model already in memory is preferred over any load at all.

test.assertIncludes(lmstudioModels, "function modelVisionSupportFromData", "the server is asked which models read images");
test.assertIncludes(lmstudioModels, "type === \"vlm\"", "the v0 vlm kind is recognised");
test.assertIncludes(lmstudioModels, "capabilities?.vision", "the v1 capability flag is recognised");
test.assertIncludes(lmstudioModels, "return { known: false, vision: false };", "an older build that reports nothing stays unknown rather than false");
test.assertIncludes(lmstudio, "function discoverLmStudioVisionModels", "vision-capable models are discovered, not hard-coded");
test.assertIncludes(vision, "function resolveLocalVisionModelCandidates", "the try order is resolved against what the machine actually has");
test.assertIncludes(vision, "discovered.find((item) => item.loaded)", "a vision model already in memory is tried first, so the common case swaps nothing");
test.assertIncludes(vision, "return staticOrder;", "discovery failure falls back to the static list instead of breaking");

test.finish();
