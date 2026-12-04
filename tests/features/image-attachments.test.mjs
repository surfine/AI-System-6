// Image attachments are one object shared by every surface, not a copy per
// window. The rules this pins:
//   - a picture lives in its own store, so project and scrap records stay small
//   - the model integration point is one function, so a new surface cannot
//     invent its own way to send an image
//   - reading a picture returns text and stores nothing; AI output is
//     temporary until the writer acts on it
//   - the budget compressor must never flatten an image block back into text

import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("image-attachments");

const module_ = read("app/core/image-attachments.js");
const config = read("app/core/config.js");
const projectDisk = read("app/features/project-disk.js");
const persistence = read("app/core/persistence-status.js");
const stateStores = read("app/core/state-stores.js");
const chatMessages = read("app/core/chat-messages.js");
const appEntry = read("app.js");
const manifest = read("tooling/runtime-manifest.mjs");
const serviceProviders = read("app/core/service-providers.js");

test.assertIncludes(manifest, "\"app/core/image-attachments.js\"", "the shared module is in the boot bundle");
test.assertNotIncludes(manifest, "lazyRuntimePaths.push(\"app/core/image-attachments.js\")", "the shared module is not lazy");

test.assertIncludes(config, "imageAttachmentsStoreName: \"imageAttachments\"", "the store has a name");
test.assertIncludes(read("app/core/storage-port.js"), 'imageAttachments: { keyPath: "id", indexes: { projectId: "projectId" } }', "the storage port creates the store and its projectId index");
test.assertNotIncludes(projectDisk, "createObjectStore", "project-disk no longer carries a schema upgrade");
test.assertIncludes(projectDisk, "migrateLegacyProjectImageAttachments(project)", "an older inline album is migrated into the store");
test.assertIncludes(appEntry, "imageAttachmentsStoreName,", "app.js destructures the store name, or boot breaks");
test.assertMatches(appEntry, /const imageAttachments\s*=\s*\[\];/, "app.js declares the in-memory collection");
test.assertIncludes(stateStores, "[\"imageAttachments\", imageAttachments]", "rollback snapshots include attachments");
test.assertIncludes(persistence, "storeName: imageAttachmentsStoreName", "attachments are saved with the other collections");
test.assertIncludes(persistence, "storedImageAttachments", "attachments are loaded at startup");

test.assertIncludes(module_, "function attachImagesToModelMessages", "one function attaches images to a model payload");
test.assertIncludes(module_, "message.role !== \"user\"", "images ride only in a user message, which the provider requires");
test.assertIncludes(module_, "IMAGE_ATTACHMENT_MODEL_LIMIT = 4", "a payload carries a bounded number of images");
test.assertIncludes(module_, "function migrateLegacyProjectImageAttachments", "the legacy album has a migration path");
test.assertIncludes(module_, "const IMAGE_ATTACHMENT_ACCEPT", "one accept list, not one per surface");
test.assertNotIncludes(module_, "saveDeskState()", "the shared module never persists on the caller's behalf");

test.assertIncludes(chatMessages, "IMAGE_BLOCK_TOKEN_ESTIMATE", "an image block has its own token estimate");

{
  const { createAppBoot } = await import("../helpers/app-boot.mjs");
  const vmw = await createAppBoot();
  await vmw.settleBoot();
  vmw.run(`
    projects.length = 0;
    projects.push({ id: "img-p", name: "Album", documentTabs: [], activeDocumentTabIds: {} });
    activeProjectId = "img-p";
    isProjectMounted = true;
  `);
  vmw.run('openTeachTextManuscriptWindow({ focus: true }); window.AISystem6WindowManager.openWindow("imageManager");');
  vmw.run(`
    saveImageAttachments([{
      id: "img-shared", projectId: activeProjectId, surface: "teachtext",
      name: "shared.png", type: "image/png",
      dataUrl: "data:image/png;base64,aa", previewDataUrl: "data:image/png;base64,aa",
      createdAt: new Date().toISOString(), size: 8, previewSize: 8,
    }]);
  `);
  test.assert(
    vmw.run("getTeachTextImageAttachments().some((a) => a.id === \"img-shared\")") === true,
    "Picture Album reads the shared store",
  );
  test.assert(
    vmw.run('typeof analyzeImageAttachment === "function" && typeof analyzeTeachTextImageAttachment === "function"'),
    "Picture Album reads images through the shared helper",
  );
  test.assert(
    vmw.run("!Array.isArray(getActiveProject()?.imageAttachments)"),
    "Picture Album no longer writes the album onto the project record",
  );
  // The budget compressor, run on a message that carries a picture: the
  // text block is compressed, the image block comes back whole.
  const compressed = JSON.parse(vmw.run(`JSON.stringify(compressMarkdownForContinuity([
    { type: "image", source: { type: "base64", media_type: "image/png", data: "aa" } },
    { type: "text", text: ${JSON.stringify("A long line of prose. ".repeat(80))} },
  ], 120, "chat"))`));
  test.assert(
    Array.isArray(compressed) && compressed.length === 2
      && JSON.stringify(compressed[0]) === JSON.stringify({ type: "image", source: { type: "base64", media_type: "image/png", data: "aa" } })
      && compressed[1].type === "text" && compressed[1].text.length < "A long line of prose. ".repeat(80).length,
    `the continuity compressor keeps image blocks whole (${JSON.stringify(compressed).slice(0, 200)})`,
  );
  test.assert(
    !String(vmw.run("String(analyzeTeachTextImageAttachment)")).includes("/api/vision/analyze"),
    "Picture Album still never sends its images through the VPS",
  );
}

test.assertIncludes(serviceProviders, "\"vision.analyze\"", "the browser has a caller for the vision route");

test.finish();
