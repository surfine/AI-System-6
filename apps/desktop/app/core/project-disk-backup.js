// @ts-check
// Project Hard Disk backup validation, integrity, and identity remapping.

window.AISystem6ProjectDiskBackup = (() => {
  const format = "ai-system-6-project-disk";
  // v8 carries the bytes of the project's Office documents (ClioWorks N0).
  const currentFormatVersion = 8;
  // Version history:
  //   v1 — no SHA-256 integrity, no counts, no documentRevisions
  //   v2 — SHA-256 integrity + counts, no documentRevisions
  //   v3 — SHA-256 integrity + counts + documentRevisions
  //   v4 — + optional workingSession (that disk's windows, selection, cursors)
  //   v5 — + darkroomRecords: the negative, the adjustment stack, the writer's
  //        locks and the version chain. Before v5 those lived in keyval and a
  //        backup did not carry them, so export-then-restore lost the darkroom
  //        without saying so.
  //   v6 — + imageAttachments: every picture the project holds, original and
  //        preview. Before v6 a backup carried none of them, so a restored disk
  //        lost every Question Sheet photo, left each Scrapbook clip pointing at
  //        a picture that was not there, and turned every manuscript figure back
  //        into raw `![](aisystem6-image:...)` markdown. Same silence the
  //        darkroom had before v5.
  //   v7 — + recoverable ClioTalk imageInputs. Only a bounded inline copy and
  //        safe metadata travel; File objects, object URLs, credentials and
  //        signed provider tokens are never backup material.
  //   v8 — + nativeDocuments: the bytes of every Office document (docx, xlsx,
  //        pptx) the project's files and Trash name, base64 in the bundle,
  //        with byteLength and sha256. Additive: a v1-v7 backup has no Office
  //        documents and still restores exactly as before.
  const supportedFormatVersions = [1, 2, 3, 4, 5, 6, 7, currentFormatVersion];
  const maxBackupBytes = 100 * 1024 * 1024;
  const maxArrayItems = 100000;
  const maxDepth = 40;
  const maxStringChars = 32 * 1024 * 1024;
  const maxTotalStringChars = 80 * 1024 * 1024;
  const maxClioImageCharsPerChat = 12 * 1024 * 1024;
  const maxClioImageCharsPerProject = 48 * 1024 * 1024;
  const maxClioImageDecodedBytes = 512 * 1024;
  const forbiddenKeys = new Set(["__proto__", "prototype", "constructor"]);
  const arrayKeys = Object.freeze([
    "folders",
    "files",
    "scraps",
    "trash",
    "projectCdItems",
    "references",
    "documentRevisions",
    "darkroomRecords",
    "imageAttachments",
    "nativeDocuments",
  ]);
  // The first format version that carries each later collection.
  const arrayKeySince = Object.freeze({ documentRevisions: 3, darkroomRecords: 5, imageAttachments: 6, nativeDocuments: 8 });
  /** @param {string} key @param {number} formatVersion */
  const carries = (key, formatVersion) => formatVersion >= (/** @type {Record<string, number>} */ (arrayKeySince)[key] || 1);

  const relationFields = Object.freeze({
    projectId: "project",
    folderId: "folder",
    sourceFolderId: "folder",
    parentChatId: "file",
    sourceChatId: "file",
    sourceFileId: "file",
    sourceDocumentId: "file",
    claimCheckId: "file",
    referenceId: "reference",
    sourceReferenceId: "reference",
    scrapId: "scrap",
    sourceScrapId: "scrap",
    projectCdItemId: "projectCdItem",
    nativeDocumentId: "nativeDocument",
    officeFileId: "file",
  });

  // A desktop scene is windows and cursors. It must never become a side door
  // for credentials, and the validator is the fail-closed half of that promise.
  const sessionPath = "backup.workingSession";
  const workingSessionForbiddenKeyPattern = /(api[-_]?key|secret|password|passphrase|token|credential|bearer)/i;

  const relationArrayFields = Object.freeze({
    images: "imageAttachment",
    childChatIds: "file",
    sourceFileIds: "file",
    referenceIds: "reference",
    scrapIds: "scrap",
  });
  // Run Receipt arrays pointing into Project file identity space. Remapped
  // only under the clio-run-record structural contract, never by name alone.
  const runReceiptRelationArrayFields = Object.freeze([
    "inputObjectIds",
    "affectedObjectIds",
    "outputObjectIds",
  ]);

  /**
   * @param {unknown} value
   * @returns {value is Record<string, unknown>}
   */
  function isPlainObject(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === null || Object.getPrototypeOf(prototype) === null;
  }

  /**
   * @template T
   * @param {T} value
   * @returns {T}
   */
  function clone(value) {
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  /** @param {unknown} value */
  function recordId(value) {
    return typeof value === "string" ? value.trim() : "";
  }

  /** @param {unknown} base64 */
  function base64ToArrayBuffer(base64) {
    const binary = atob(String(base64 || ""));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes.buffer;
  }

  /** @param {unknown} value */
  function clioInlineImageInfo(value) {
    const match = String(value || "").match(/^data:(image\/(?:jpeg|png|gif|webp));base64,([a-z0-9+/=\s]+)$/i);
    if (!match) return null;
    // Both groups are required by the pattern, so a match carries them.
    const encoded = /** @type {string} */ (match[2]).replace(/\s+/g, "");
    if (!encoded || encoded.length % 4 !== 0
      || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
      return null;
    }
    const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
    const decodedBytes = Math.max(0, Math.floor((encoded.length * 3) / 4) - padding);
    let sample;
    try {
      const binary = atob(encoded.slice(0, 24));
      sample = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    } catch {
      return null;
    }
    const prefix = String.fromCharCode(...sample);
    const detected = sample.length >= 3 && sample[0] === 0xff && sample[1] === 0xd8 && sample[2] === 0xff
      ? "image/jpeg"
      : sample.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
          .every((byte, index) => sample[index] === byte)
        ? "image/png"
        : prefix.startsWith("GIF87a") || prefix.startsWith("GIF89a")
          ? "image/gif"
          : prefix.slice(0, 4) === "RIFF" && prefix.slice(8, 12) === "WEBP"
            ? "image/webp"
            : "";
    return detected === /** @type {string} */ (match[1]).toLowerCase()
      ? { mimeType: detected, decodedBytes }
      : null;
  }

  /**
   * @param {unknown} bundle
   * @returns {BackupValidation}
   */
  function validateBackup(bundle) {
    /** @type {string[]} */
    const errors = [];
    /** @type {string[]} */
    const warnings = [];
    let totalStringChars = 0;
    let totalNodes = 0;

    /**
     * @param {string} path
     * @param {string} message
     */
    function error(path, message) {
      if (errors.length < 100) errors.push(`${path}: ${message}`);
    }

    /**
     * @param {unknown} value
     * @param {string} path
     * @param {number} depth
     * @param {Set<unknown>} seen
     */
    function inspectValue(value, path, depth, seen) {
      totalNodes += 1;
      if (totalNodes > 500000) {
        error(path, "backup contains too many values");
        return;
      }
      if (depth > maxDepth) {
        error(path, `nesting exceeds ${maxDepth} levels`);
        return;
      }
      if (typeof value === "string") {
        totalStringChars += value.length;
        if (value.length > maxStringChars) {
          error(path, `string exceeds ${maxStringChars} characters`);
        }
        if (totalStringChars > maxTotalStringChars) {
          error(path, `total text exceeds ${maxTotalStringChars} characters`);
        }
        return;
      }
      if (value === null || ["boolean", "number"].includes(typeof value)) {
        if (typeof value === "number" && !Number.isFinite(value)) {
          error(path, "number must be finite");
        }
        return;
      }
      if (Array.isArray(value)) {
        if (value.length > maxArrayItems) {
          error(path, `array exceeds ${maxArrayItems} items`);
          return;
        }
        value.forEach((item, index) => inspectValue(item, `${path}[${index}]`, depth + 1, seen));
        return;
      }
      if (!isPlainObject(value)) {
        error(path, "value must be JSON-compatible");
        return;
      }
      if (seen.has(value)) {
        error(path, "cyclic values are not supported");
        return;
      }
      seen.add(value);
      const inScene = path.startsWith(sessionPath);
      Object.entries(value).forEach(([key, item]) => {
        if (forbiddenKeys.has(key)) {
          error(`${path}.${key}`, "unsafe object key");
          return;
        }
        if (inScene && workingSessionForbiddenKeyPattern.test(key)) {
          error(`${path}.${key}`, "desktop scene must not carry credentials");
          return;
        }
        inspectValue(item, `${path}.${key}`, depth + 1, seen);
      });
      seen.delete(value);
    }

    if (!isPlainObject(bundle)) {
      return {
        valid: false,
        errors: ["backup: top-level value must be an object"],
        warnings,
        formatVersion: 0,
      };
    }
    inspectValue(bundle, "backup", 0, new Set());

    if (bundle.format !== format) error("backup.format", `must equal ${format}`);
    const formatVersion = Number(bundle.formatVersion || 1);
    if (!Number.isInteger(formatVersion) || !supportedFormatVersions.includes(formatVersion)) {
      error("backup.formatVersion", `unsupported version ${String(bundle.formatVersion)}`);
    }
    if (formatVersion === 1 || formatVersion === 2) {
      warnings.push(
        `Legacy v${formatVersion} backup has no document revision history; an empty revision set is imported.`
      );
    }
    if (!isPlainObject(bundle.project)) {
      error("backup.project", "project must be an object");
    } else {
      if (!recordId(bundle.project.id)) error("backup.project.id", "project id is required");
      if (!recordId(bundle.project.name)) error("backup.project.name", "project name is required");
      validateReviewComments(bundle.project.reviewComments, error);
    }

    arrayKeys.forEach((key) => {
      if (!carries(key, formatVersion)) return;
      if (!Array.isArray(bundle[key])) {
        error(`backup.${key}`, "field must be an array");
      }
    });
    // workingSession is optional in every version: a v4 backup of a disk that
    // was never opened simply has no scene to carry. Its credential scan
    // already ran inside inspectValue, above.
    const scene = bundle.workingSession;
    if (scene !== undefined && scene !== null) {
      if (!isPlainObject(scene)) {
        error(sessionPath, "desktop scene must be an object");
      } else {
        const expectedSceneVersion = formatVersion >= 7 ? 3 : 2;
        if (Number(scene.version) !== expectedSceneVersion) {
          error(`${sessionPath}.version`, "unsupported desktop scene version");
        }
        if (!isPlainObject(scene.adapters)) {
          error(`${sessionPath}.adapters`, "desktop scene must carry an adapter map");
        }
      }
    }

    if (formatVersion >= 7 && Array.isArray(bundle.files)) {
      const allowedImageInputKeys = new Set([
        "clientId", "kind", "name", "type", "size", "width", "height",
        "inlineDataUrl", "transport", "expiresAt", "attachedAt", "removedAt",
      ]);
      const projectImages = new Map();
      /** @param {unknown} messages @param {string} messagesPath */
      const inspectChatImages = (messages, messagesPath) => {
        let chatImageChars = 0;
        const chatImages = new Set();
        /** @type {{ id: string, path: string }[]} */
        const chatReferences = [];
        (Array.isArray(messages) ? messages : []).forEach((message, messageIndex) => {
          // TS-1: a message that is not an object is reported, not dereferenced.
          if (!isPlainObject(message)) {
            error(`${messagesPath}[${messageIndex}]`, "message must be an object");
            return;
          }
          for (const transientKey of ["fileToken", "file_id", "providerFileId", "objectUrl", "credentialScope", "file"]) {
            if (Object.prototype.hasOwnProperty.call(message || {}, transientKey)) {
              error(`${messagesPath}[${messageIndex}].${transientKey}`, "transient image field is not backup material");
            }
          }
          if (message.imageInputIds !== undefined && (!Array.isArray(message.imageInputIds) || message.imageInputIds.length > 4)) {
            error(`${messagesPath}[${messageIndex}].imageInputIds`, "must be an array of at most four ids");
          }
          (Array.isArray(message.imageInputIds) ? message.imageInputIds : []).forEach((id, idIndex) => {
            const reference = recordId(id);
            if (!reference) error(`${messagesPath}[${messageIndex}].imageInputIds[${idIndex}]`, "image id is required");
            else chatReferences.push({ id: reference, path: `${messagesPath}[${messageIndex}].imageInputIds[${idIndex}]` });
          });
          if (message.imageInputs !== undefined && (!Array.isArray(message.imageInputs) || message.imageInputs.length > 4)) {
            error(`${messagesPath}[${messageIndex}].imageInputs`, "must be an array of at most four image descriptors");
          }
          (Array.isArray(message.imageInputs) ? message.imageInputs : []).forEach((input, inputIndex) => {
            const path = `${messagesPath}[${messageIndex}].imageInputs[${inputIndex}]`;
            if (!isPlainObject(input)) {
              error(path, "image input must be an object");
              return;
            }
            Object.keys(input).forEach((key) => {
              if (!allowedImageInputKeys.has(key)) error(`${path}.${key}`, "unsafe or transient image field");
            });
            const dataUrl = String(input.inlineDataUrl || "");
            const imageInfo = clioInlineImageInfo(dataUrl);
            if (!imageInfo) error(`${path}.inlineDataUrl`, "must contain matching JPEG, PNG, GIF, or WebP base64 bytes");
            // A missing imageInfo was reported on the line above; undefined > n is false.
            if (/** @type {number} */ (imageInfo?.decodedBytes) > maxClioImageDecodedBytes) error(`${path}.inlineDataUrl`, "decoded image exceeds 512 KiB");
            chatImageChars += dataUrl.length;
            const id = recordId(input.clientId);
            if (!id) error(`${path}.clientId`, "image id is required");
            else chatImages.add(id);
            if (id && projectImages.has(id) && projectImages.get(id) !== dataUrl) {
              error(`${path}.clientId`, "one image id cannot refer to different inline bytes");
            } else if (id && !projectImages.has(id)) {
              projectImages.set(id, dataUrl);
            }
          });
        });
        chatReferences.forEach((reference) => {
          if (!chatImages.has(reference.id)) error(reference.path, "must refer to an image descriptor in the same Chat");
        });
        if (chatImageChars > maxClioImageCharsPerChat) {
          error(messagesPath, "Chat image context exceeds 12 MiB characters");
        }
      };
      bundle.files.filter((file) => file?.type === "chat").forEach((file, fileIndex) => {
        inspectChatImages(file.messages, `backup.files[${fileIndex}].messages`);
      });
      // A scene that is not an object was reported above; optional chaining reads nothing from it.
      const sceneConversation = /** @type {{ adapters?: { assistant?: { conversation?: unknown } } } | null | undefined} */ (scene)?.adapters?.assistant?.conversation;
      if (Array.isArray(sceneConversation)) {
        inspectChatImages(sceneConversation, `${sessionPath}.adapters.assistant.conversation`);
      }
      const projectImageChars = [...projectImages.values()].reduce((sum, dataUrl) => sum + dataUrl.length, 0);
      if (projectImageChars > maxClioImageCharsPerProject) {
        error("backup.files", "project ClioTalk image context exceeds 48 MiB characters");
      }
    }
    if (errors.length) {
      return { valid: false, errors, warnings, formatVersion };
    }

    // From here the shape pass has run: every collection is an array of objects.
    /** @type {[string, BackupRecord[], boolean][]} */
    const typeDefinitions = [
      ["folder", /** @type {BackupBundle} */ (bundle).folders, true],
      ["file", /** @type {BackupBundle} */ (bundle).files, true],
      ["scrap", /** @type {BackupBundle} */ (bundle).scraps, true],
      ["trash", /** @type {BackupBundle} */ (bundle).trash, false],
      ["projectCdItem", /** @type {BackupBundle} */ (bundle).projectCdItems, true],
      ["reference", /** @type {BackupBundle} */ (bundle).references, true],
      ["nativeDocument", carries("nativeDocuments", formatVersion) ? /** @type {BackupBundle} */ (bundle).nativeDocuments : [], true],
    ];
    /** @type {Record<string, Set<string>>} */
    const ids = {};
    typeDefinitions.forEach(([type, items, requireId]) => {
      const typeIds = new Set();
      ids[type] = typeIds;
      items.forEach((item, index) => {
        const path = `backup.${type === "projectCdItem" ? "projectCdItems" : `${type}s`}[${index}]`;
        if (!isPlainObject(item)) {
          error(path, "record must be an object");
          return;
        }
        const id = recordId(item.id);
        if (requireId && !id) {
          error(`${path}.id`, "record id is required");
          return;
        }
        if (id && typeIds.has(id)) {
          error(`${path}.id`, `duplicate ${type} id ${id}`);
          return;
        }
        if (id) typeIds.add(id);
      });
    });
    // TS-1: a trashed folder's contents are walked as arrays by the remap.
    /** @type {BackupBundle} */ (bundle).trash.forEach((item, index) => {
      const original = item?.originalData;
      if (item?.originalType !== "folder" || !isPlainObject(original)) return;
      for (const field of ["folders", "files"]) {
        if (original[field] !== undefined && !Array.isArray(original[field])) {
          error(`backup.trash[${index}].originalData.${field}`, "must be an array");
        }
      }
    });
    // TS-1: the relation checks below read fields off every record, so a
    // record that is not an object has to stop the validation here.
    if (errors.length) {
      return { valid: false, errors, warnings, formatVersion };
    }

    /**
     * @param {unknown} value
     * @param {string} targetType
     * @param {string} path
     */
    function requireRelation(value, targetType, path) {
      const id = recordId(value);
      if (!id) return;
      if (!ids[targetType]?.has(id)) {
        error(path, `references missing ${targetType} ${id}`);
      }
    }

    /** @type {BackupBundle} */ (bundle).folders.forEach((folder, index) => {
      requireRelation(folder.parentId, "folder", `backup.folders[${index}].parentId`);
    });
    /** @type {BackupBundle} */ (bundle).files.forEach((file, index) => {
      requireRelation(file.folderId, "folder", `backup.files[${index}].folderId`);
      requireRelation(file.parentChatId, "file", `backup.files[${index}].parentChatId`);
      requireRelation(file.sourceChatId, "file", `backup.files[${index}].sourceChatId`);
      requireRelation(file.sourceDocumentId, "file", `backup.files[${index}].sourceDocumentId`);
      requireRelation(file.referenceId, "reference", `backup.files[${index}].referenceId`);
      if (file.type === "alias") {
        const alias = file.aliasTarget;
        if (!isPlainObject(alias) || !recordId(alias.id)) {
          error(`backup.files[${index}].aliasTarget`, "alias requires a target id");
        } else if (/** @type {readonly unknown[]} */ (["file", "scrap", "reference"]).includes(alias.kind)) {
          requireRelation(alias.id, /** @type {string} */ (alias.kind), `backup.files[${index}].aliasTarget.id`);
        }
      }
    });
    // v8: an Office document's item names its bytes, and the bytes are real.
    if (carries("nativeDocuments", formatVersion)) {
      /** @type {BackupBundle} */ (bundle).nativeDocuments.forEach((record, index) => {
        const path = `backup.nativeDocuments[${index}]`;
        if (!isPlainObject(record)) return;
        if (!/** @type {readonly unknown[]} */ (["docx", "xlsx", "pptx"]).includes(record.format)) error(`${path}.format`, "must be docx, xlsx or pptx");
        const encoded = String(record.base64 || "");
        if (encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
          error(`${path}.base64`, "must be base64 bytes");
          return;
        }
        const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
        if (Number(record.byteLength) !== (encoded.length / 4) * 3 - padding) error(`${path}.byteLength`, "does not match the bytes");
      });
      const officeFiles = [
        .../** @type {BackupBundle} */ (bundle).files.map((file, index) => [file, `backup.files[${index}]`]),
        .../** @type {BackupBundle} */ (bundle).trash.flatMap((item, index) => {
          const original = item?.originalData;
          if (!isPlainObject(original)) return [];
          return [[original, `backup.trash[${index}].originalData`],
            ...(Array.isArray(original.files) ? original.files : []).map((file, fileIndex) => [file, `backup.trash[${index}].originalData.files[${fileIndex}]`])];
        }),
      ].filter(([file]) => file?.type === "office");
      officeFiles.forEach(([file, path]) => {
        if (!recordId(file.nativeDocumentId)) error(`${path}.nativeDocumentId`, "an Office document names its bytes");
        else requireRelation(file.nativeDocumentId, "nativeDocument", `${path}.nativeDocumentId`);
      });
    }
    /** @type {BackupBundle} */ (bundle).scraps.forEach((scrap, index) => {
      requireRelation(scrap.sourceFileId, "file", `backup.scraps[${index}].sourceFileId`);
      requireRelation(scrap.sourceDocumentId, "file", `backup.scraps[${index}].sourceDocumentId`);
      requireRelation(scrap.sourceReferenceId, "reference", `backup.scraps[${index}].sourceReferenceId`);
      requireRelation(scrap.referenceId, "reference", `backup.scraps[${index}].referenceId`);
    });
    /** @type {BackupBundle} */ (bundle).projectCdItems.forEach((item, index) => {
      requireRelation(item.sourceDocumentId, "file", `backup.projectCdItems[${index}].sourceDocumentId`);
      requireRelation(item.claimCheckId, "file", `backup.projectCdItems[${index}].claimCheckId`);
    });
    /** @type {BackupBundle} */ (bundle).references.forEach((reference, referenceIndex) => {
      if (reference.chunks !== undefined && !Array.isArray(reference.chunks)) {
        error(`backup.references[${referenceIndex}].chunks`, "chunks must be an array");
        return;
      }
      // A chunks value that is not an array returned above.
      /** @type {unknown[]} */ (reference.chunks || []).forEach((chunk, chunkIndex) => {
        if (!isPlainObject(chunk)) {
          error(`backup.references[${referenceIndex}].chunks[${chunkIndex}]`, "chunk must be an object");
          return;
        }
        const chunkReferenceId = recordId(chunk.referenceId);
        if (chunkReferenceId && chunkReferenceId !== reference.id) {
          error(
            `backup.references[${referenceIndex}].chunks[${chunkIndex}].referenceId`,
            "chunk referenceId must match its parent reference"
          );
        }
      });
    });

    if (formatVersion >= 3) {
      const revisionIdsByDocument = new Map();
      /** @type {BackupBundle} */ (bundle).documentRevisions.forEach((revision, revisionIndex) => {
        const path = `backup.documentRevisions[${revisionIndex}]`;
        if (!isPlainObject(revision)) {
          error(path, "revision must be an object");
          return;
        }
        const revisionId = recordId(revision.id);
        const documentId = recordId(revision.documentId);
        if (!revisionId) error(`${path}.id`, "revision id is required");
        if (!documentId) {
          error(`${path}.documentId`, "revision documentId is required");
        } else if (!ids.file?.has(documentId)) {
          error(`${path}.documentId`, `revision references missing file ${documentId}`);
        }
        if (revisionId && documentId) {
          const documentRevisions = revisionIdsByDocument.get(documentId) || new Set();
          if (documentRevisions.has(revisionId)) {
            error(`${path}.id`, `duplicate revision id ${revisionId}`);
          }
          documentRevisions.add(revisionId);
          revisionIdsByDocument.set(documentId, documentRevisions);
        }
        for (const field of ["body", "contentHash", "operation", "origin"]) {
          if (typeof revision[field] !== "string") error(`${path}.${field}`, "must be a string");
        }
      });
      // Second pass: parents declared before their children are still valid.
      /** @type {BackupBundle} */ (bundle).documentRevisions.forEach((revision, revisionIndex) => {
        const parentId = recordId(revision?.parentRevisionId);
        if (!parentId) return;
        const documentRevisions = revisionIdsByDocument.get(recordId(revision?.documentId));
        if (documentRevisions && !documentRevisions.has(parentId)) {
          error(
            `backup.documentRevisions[${revisionIndex}].parentRevisionId`,
            `revision parent ${parentId} is not part of the same document tree`
          );
        }
      });
    }

    if (formatVersion >= 5) {
      // One record per document, keyed by the document rather than by an id of
      // its own — the same shape the keyval store uses. A record pointing at a
      // file this backup does not contain is a broken restore, not a warning:
      // it would come back as a darkroom belonging to nothing.
      const documentsSeen = new Set();
      /** @type {BackupBundle} */ (bundle).darkroomRecords.forEach((record, recordIndex) => {
        const path = `backup.darkroomRecords[${recordIndex}]`;
        if (!isPlainObject(record)) {
          error(path, "darkroom record must be an object");
          return;
        }
        const documentId = recordId(record.documentId);
        if (!documentId) {
          error(`${path}.documentId`, "darkroom record documentId is required");
        } else if (!ids.file?.has(documentId)) {
          error(`${path}.documentId`, `darkroom record references missing file ${documentId}`);
        } else if (documentsSeen.has(documentId)) {
          error(`${path}.documentId`, `duplicate darkroom record for document ${documentId}`);
        } else {
          documentsSeen.add(documentId);
        }
        for (const field of ["negative", "composite"]) {
          if (typeof record[field] !== "string") error(`${path}.${field}`, "must be a string");
        }
        // Schema 2 keeps the stack and the locks together in `settings`; a
        // schema-1 record, which any older backup still carries, keeps them as
        // two arrays. Either shape is a whole record; a mixture of nothing is not.
        if (isPlainObject(record.settings)) {
          for (const field of ["layers", "protected"]) {
            if (!Array.isArray(record.settings[field])) error(`${path}.settings.${field}`, "must be an array");
          }
          if (record.layerCache !== undefined && !Array.isArray(record.layerCache)) error(`${path}.layerCache`, "must be an array");
          if (!Array.isArray(record.versions)) error(`${path}.versions`, "must be an array");
        } else {
          for (const field of ["adjustmentLayers", "protectedRanges", "versions"]) {
            if (!Array.isArray(record[field])) error(`${path}.${field}`, "must be an array");
          }
        }
      });
    }

    const visiting = new Set();
    const visited = new Set();
    const foldersById = new Map(/** @type {BackupBundle} */ (bundle).folders.map((folder) => [folder.id, folder]));
    /** @param {unknown} id */
    function visitFolder(id) {
      if (!id || visited.has(id)) return;
      if (visiting.has(id)) {
        error("backup.folders", `folder cycle includes ${id}`);
        return;
      }
      visiting.add(id);
      visitFolder(foldersById.get(id)?.parentId);
      visiting.delete(id);
      visited.add(id);
    }
    /** @type {BackupBundle} */ (bundle).folders.forEach((folder) => visitFolder(folder.id));

    if (formatVersion >= 2) {
      if (!isPlainObject(bundle.integrity)) {
        error("backup.integrity", "v2+ backup requires an integrity record");
      } else {
        if (bundle.integrity.algorithm !== "SHA-256") {
          error("backup.integrity.algorithm", "must equal SHA-256");
        }
        if (!/^[a-f0-9]{64}$/i.test(String(bundle.integrity.contentHash || ""))) {
          error("backup.integrity.contentHash", "must be a SHA-256 hex digest");
        }
      }
      if (!isPlainObject(bundle.counts)) {
        error("backup.counts", "v2+ backup requires counts");
      } else {
        arrayKeys.forEach((key) => {
          // v2 ships counts without documentRevisions (revisions arrived in
          // v3); the darkroom arrived in v5, pictures in v6, Office bytes in v8.
          if (!carries(key, formatVersion)) return;
          // Inside the callback the isPlainObject(bundle.counts) narrowing above no longer applies.
          if (Number(/** @type {Record<string, unknown>} */ (bundle.counts)[key]) !== /** @type {unknown[]} */ (/** @type {BackupBundle} */ (bundle)[key]).length) {
            error(`backup.counts.${key}`, "count does not match the array");
          }
        });
      }
    } else {
      warnings.push("Legacy v1 backup has no cryptographic integrity record.");
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      formatVersion,
    };
  }

  /**
   * @param {unknown} value
   * @returns {string}
   */
  function stableStringify(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) {
      return `[${value.map((item) => stableStringify(item)).join(",")}]`;
    }
    return `{${Object.keys(value).sort().map((key) =>
      `${JSON.stringify(key)}:${stableStringify(/** @type {Record<string, unknown>} */ (value)[key])}`
    ).join(",")}}`;
  }

  /** @param {unknown} value */
  async function sha256Hex(value) {
    const bytes = new TextEncoder().encode(String(value));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }

  /**
   * @param {unknown} bundle
   * @returns {BackupBundle}
   */
  function bundleWithoutIntegrity(bundle) {
    const copy = JSON.parse(JSON.stringify(bundle));
    delete copy.integrity;
    return copy;
  }

  /** @param {unknown} bundle */
  async function attachIntegrity(bundle) {
    const copy = bundleWithoutIntegrity(bundle);
    copy.format = format;
    copy.formatVersion = currentFormatVersion;
    // v3 always carries the revision array; legacy sources migrate to an
    // explicit empty set rather than silently omitting the field.
    if (!Array.isArray(copy.documentRevisions)) copy.documentRevisions = [];
    // v5 the same way: a disk where nothing was ever developed exports an
    // explicit empty set, so "no darkroom" and "field forgotten" stay apart.
    if (!Array.isArray(copy.darkroomRecords)) copy.darkroomRecords = [];
    // v6 the same way: a disk with no pictures exports an explicit empty set, so
    // "no pictures" and "field forgotten" stay apart.
    if (!Array.isArray(copy.imageAttachments)) copy.imageAttachments = [];
    // v8 the same way: no Office documents is an explicit empty set.
    if (!Array.isArray(copy.nativeDocuments)) copy.nativeDocuments = [];
    if (isPlainObject(copy.workingSession) && Number(copy.workingSession.version) === 2) {
      copy.workingSession = { ...copy.workingSession, version: 3, migratedFrom: 2 };
    }
    // The desktop scene stays optional: an absent field means "no scene", not
    // "empty scene", so re-exported legacy backups keep their exact shape.
    if (!isPlainObject(copy.workingSession)) delete copy.workingSession;
    // Every collection key was made an array above.
    copy.counts = Object.fromEntries(arrayKeys.map((key) => [key, /** @type {unknown[]} */ (copy[key]).length]));
    const contentHash = await sha256Hex(stableStringify(copy));
    return {
      ...copy,
      integrity: {
        algorithm: "SHA-256",
        contentHash,
      },
    };
  }

  /** @param {unknown} bundle */
  async function verifyIntegrity(bundle) {
    const validation = validateBackup(bundle);
    if (!validation.valid) return { valid: false, errors: validation.errors };
    if (validation.formatVersion === 1) return { valid: true, legacy: true, errors: [] };
    const expected = await sha256Hex(stableStringify(bundleWithoutIntegrity(bundle)));
    // A valid v2+ bundle carries an integrity object (validateBackup checked it).
    const actual = String(/** @type {{ integrity: { contentHash?: unknown } }} */ (bundle).integrity.contentHash || "").toLowerCase();
    return {
      valid: expected === actual,
      legacy: false,
      errors: expected === actual ? [] : ["backup.integrity.contentHash: backup content has changed"],
    };
  }

  /**
   * @param {unknown} value
   * @param {BackupIdMaps} idMaps
   */
  function sourceKeyWithRemappedId(value, idMaps) {
    const text = String(value || "");
    const match = text.match(/^(file|reference|scrap|projectCdItem):(.+)$/);
    if (!match) return value;
    // Both groups are required by the pattern.
    const mapped = idMaps[/** @type {string} */ (match[1])]?.get(match[2]);
    return mapped ? `${match[1]}:${mapped}` : value;
  }

  // Review Desk's comment threads ride on the project record
  // (project.reviewComments), so they travel, restore and recover with it and
  // need no collection, no format bump and no id remap of their own: every id
  // in them names another comment of the same list. What the validator owns is
  // the shape, because a damaged list is read by the desk on the next open.
  // app/core/review-comments.js (validateList) states the same rules.
  /** @type {Set<unknown>} */
  const reviewCommentTypes = new Set(["comment", "reply", "state", "track", "tick"]);
  /** @type {Set<unknown>} */
  const reviewCommentStates = new Set(["accepted", "rejected", "completed", "open"]);
  /**
   * @param {unknown} list
   * @param {(path: string, message: string) => void} report
   */
  function validateReviewComments(list, report) {
    if (list === undefined) return;
    const path = "backup.project.reviewComments";
    if (!Array.isArray(list)) {
      report(path, "must be an array");
      return;
    }
    const roots = new Set(list.filter((item) => isPlainObject(item) && item.type === "comment").map((item) => recordId(item.id)));
    const ids = new Set();
    list.forEach((item, index) => {
      const at = `${path}[${index}]`;
      if (!isPlainObject(item)) return report(at, "must be an object");
      const id = recordId(item.id);
      if (!id) report(`${at}.id`, "id is required");
      else if (ids.has(id)) report(`${at}.id`, `duplicate id ${id}`);
      else ids.add(id);
      if (!reviewCommentTypes.has(item.type)) return report(`${at}.type`, "unknown type");
      if (item.type === "comment") {
        if (item.rootId !== item.id) report(`${at}.rootId`, "a comment is its own root");
        const anchor = item.anchor;
        if (!isPlainObject(anchor) || typeof anchor.quote !== "string" || !anchor.quote
          || typeof anchor.prefix !== "string" || typeof anchor.suffix !== "string" || !Number.isFinite(anchor.offset)) {
          report(`${at}.anchor`, "anchor must carry quote, prefix, suffix and offset");
        }
      } else if (!roots.has(recordId(item.rootId))) {
        report(`${at}.rootId`, `refers to missing comment ${recordId(item.rootId)}`);
      }
      if (/** @type {readonly unknown[]} */ (["comment", "reply", "state"]).includes(item.type)) {
        if (typeof item.text !== "string") report(`${at}.text`, "must be a string");
        if (!isPlainObject(item.author) || !/** @type {readonly unknown[]} */ (["writer", "reviewer"]).includes(item.author.role)) report(`${at}.author`, "author role is required");
      }
      if (item.type === "state" && !reviewCommentStates.has(item.state)) report(`${at}.state`, "unknown state");
      if (item.type === "track" && !Number.isFinite(item.offset)) report(`${at}.offset`, "offset must be a number");
      if (item.type === "tick" && (typeof item.by !== "string" || typeof item.checked !== "boolean")) report(`${at}.by`, "tick needs a name and a flag");
    });
  }

  /**
   * Same shape out as in: only relation ids change.
   * @template T
   * @param {T} value
   * @param {BackupIdMaps} idMaps
   * @param {string} [key]
   * @param {Readonly<Record<string, string>>} [fields]
   * @param {Readonly<Record<string, string>>} [arrayFields]
   * @returns {T}
   */
  function remapRelations(value, idMaps, key = "", fields = relationFields, arrayFields = relationArrayFields) {
    if (Array.isArray(value)) {
      const relationType = arrayFields[key];
      if (relationType) {
        return /** @type {T} */ (/** @type {unknown} */ (value.map((id) => idMaps[relationType]?.get(id) || "")));
      }
      return /** @type {T} */ (/** @type {unknown} */ (value.map((item) => remapRelations(item, idMaps, "", fields, arrayFields))));
    }
    if (!isPlainObject(value)) {
      return key === "sourceKey" ? /** @type {T} */ (/** @type {unknown} */ (sourceKeyWithRemappedId(value, idMaps))) : value;
    }
    if (key === "aliasTarget" && recordId(value.id)) {
      const relationType = String(value.kind || "");
      return /** @type {T} */ (/** @type {unknown} */ ({ ...value, id: idMaps[relationType]?.get(recordId(value.id)) || "" }));
    }
    // Each branch rebuilds the value it was given with only relation ids changed.
    return /** @type {T} */ (/** @type {unknown} */ (Object.fromEntries(Object.entries(value).map(([field, item]) => {
      const relationType = fields[field];
      if (relationType && typeof item === "string") {
        return [field, item ? idMaps[relationType]?.get(item) || "" : ""];
      }
      return [field, remapRelations(item, idMaps, field, fields, arrayFields)];
    }))));
  }

  // A backed-up desktop scene names project records with the same id space,
  // under its own selection field names. An id with no counterpart in the
  // imported project is cleared, never left pointing at the exporting machine.
  const sessionRelationFields = Object.freeze({
    ...relationFields,
    activeProjectId: "project",
    selectedProjectId: "project",
    activeChatFileId: "file",
    selectedChatFileId: "file",
    activeTextFileId: "file",
    selectedFolderId: "folder",
    selectedDocumentFolderId: "folder",
    selectedScrapId: "scrap",
    selectedProjectReferenceId: "reference",
    selectedProjectCdItemId: "projectCdItem",
  });
  const sessionRelationArrayFields = Object.freeze({
    ...relationArrayFields,
    selectedScrapIds: "scrap",
    selectedProjectCdItemIds: "projectCdItem",
  });

  // A document tab names project records that the generic project pass cannot
  // see. `relationFields` is keyed by field NAME, and a tab keeps its file
  // under `backing.id` and `state.activeTextFileId` -- neither of those is a
  // name in that table, so both crossed an import untouched and went on
  // pointing at the exporting machine. The tab then opened blank, and the
  // quiet half was worse: TeachText copies the dead id into the live
  // `activeTextFileId`, so the next save found no such file and minted a
  // second one. A writer editing an imported manuscript was splitting it in
  // two without being told.
  //
  // What `backing.id` MEANS depends on `backing.type`, so the mapping is
  // dispatched, never guessed. A backing type with no project-side referent
  // (webNavigation, docmapPending) mints its own uuid and is left alone.
  const documentTabBackingTypes = Object.freeze({
    manuscript: "file",
    projectText: "file",
    scratch: "file",
    projectReference: "reference",
    projectCd: "projectCdItem",
  });

  // An id with no counterpart is cleared, which is the rule the working
  // session already follows: an empty id is a tab that has to be re-pointed,
  // while a foreign id is a tab that looks healthy and resolves to nothing.
  // A figure is cited inside prose as `![alt](aisystem6-image:<id>)`. The
  // file body is rewritten below; a tab, a draft, a revision or a CD copy
  // that still names the old id renders the caption as a paragraph, because
  // the picture itself has already moved.
  /**
   * @param {unknown} text
   * @param {BackupIdMaps} idMaps
   */
  function remapImageCitations(text, idMaps) {
    return String(text || "").replace(
      /(\]\(aisystem6-image:)([^)]+)(\))/g,
      (match, open, oldImageId, close) => {
        const mapped = idMaps.imageAttachment.get(recordId(oldImageId));
        return mapped ? `${open}${mapped}${close}` : match;
      },
    );
  }

  /**
   * @param {unknown} value
   * @param {BackupIdMaps} idMaps
   */
  function remapProseImageCitations(value, idMaps) {
    if (typeof value !== "string" || !value.includes("aisystem6-image:")) return value;
    return remapImageCitations(value, idMaps);
  }

  // Everything else on the tab -- above all `state.body`, which is the
  // writer's own text and not a cache -- is carried through unchanged,
  // except a picture citation, which has to follow the picture.
  /**
   * @param {BackupRecord} project
   * @param {BackupIdMaps} idMaps
   */
  function remapDocumentTabs(project, idMaps) {
    if (!Array.isArray(project?.documentTabs)) return;
    /** @param {string} type @param {unknown} id */
    const mapId = (type, id) => (id ? idMaps[type]?.get(recordId(id)) || "" : "");
    project.documentTabs = project.documentTabs.map((tab) => {
      if (!isPlainObject(tab)) return tab;
      const copy = { ...tab };
      if (isPlainObject(copy.backing) && typeof copy.backing.id === "string") {
        const relationType = /** @type {Record<string, string>} */ (documentTabBackingTypes)[String(copy.backing.type || "")];
        copy.backing = relationType
          ? { ...copy.backing, id: mapId(relationType, copy.backing.id) }
          : { ...copy.backing };
      }
      if (isPlainObject(copy.state)) {
        const state = { ...copy.state };
        if (typeof state.activeTextFileId === "string") {
          state.activeTextFileId = mapId("file", state.activeTextFileId);
        }
        if (typeof state.body === "string") state.body = remapProseImageCitations(state.body, idMaps);
        if (isPlainObject(state.origin) && typeof state.origin.documentId === "string") {
          state.origin = { ...state.origin, documentId: mapId("file", state.origin.documentId) };
        }
        if (isPlainObject(state.map) && isPlainObject(state.map.sourceMeta)
          && typeof state.map.sourceMeta.fileId === "string") {
          state.map = {
            ...state.map,
            sourceMeta: { ...state.map.sourceMeta, fileId: mapId("file", state.map.sourceMeta.fileId) },
          };
        }
        copy.state = state;
      }
      return copy;
    });
  }

  /**
   * @param {unknown} session
   * @param {BackupIdMaps} idMaps
   * @param {string} newProjectId
   * @param {number} sourceFormatVersion
   */
  function remapWorkingSession(session, idMaps, newProjectId, sourceFormatVersion) {
    if (!isPlainObject(session)) return null;
    const remapped = remapRelations(
      clone(session),
      idMaps,
      "",
      sessionRelationFields,
      sessionRelationArrayFields
    );
    /** @typedef {{ adapters?: { assistant?: { conversation?: unknown } } }} SceneShape */
    const conversation = /** @type {SceneShape} */ (remapped)?.adapters?.assistant?.conversation;
    if (Array.isArray(conversation)) {
      // An array conversation means the adapters and assistant objects exist.
      /** @type {{ adapters: { assistant: { conversation: unknown } } }} */ (remapped).adapters.assistant.conversation = conversation.map((message) => {
        const copy = { ...message };
        if (sourceFormatVersion < 7) {
          delete copy.imageInputIds;
          delete copy.imageInputs;
          return copy;
        }
        copy.imageInputIds = (Array.isArray(copy.imageInputIds) ? copy.imageInputIds : [])
          .map((/** @type {unknown} */ id) => idMaps.clioImageInput.get(recordId(id)) || "")
          .filter(Boolean);
        copy.imageInputs = (Array.isArray(copy.imageInputs) ? copy.imageInputs : []).map((/** @type {BackupRecord | null} */ input) => ({
          ...input,
          clientId: idMaps.clioImageInput.get(recordId(input?.clientId)) || "",
        })).filter((/** @type {{ clientId: string }} */ input) => input.clientId);
        return copy;
      });
    }
    return { ...remapped, version: 3, migratedFrom: Number(session.version || 0) || undefined, projectId: newProjectId };
  }

  /**
   * @param {unknown} receipt
   * @param {BackupIdMaps} idMaps
   */
  function remapRunReceiptRelations(receipt, idMaps) {
    if (!isPlainObject(receipt)) return receipt;
    const copy = remapRelations(clone(receipt), idMaps);
    runReceiptRelationArrayFields.forEach((field) => {
      if (!Array.isArray(copy[field])) return;
      copy[field] = copy[field].map((id) => idMaps.file?.get(recordId(id)) || "");
    });
    const replay = copy.replayContract;
    if (isPlainObject(replay) && Array.isArray(replay.inputObjectIds)) {
      replay.inputObjectIds = replay.inputObjectIds.map((id) => idMaps.file?.get(recordId(id)) || "");
    }
    return copy;
  }

  /**
   * @param {unknown} bundle
   * @param {{ uuid?: () => string, now?: string, projectName?: (baseName: string) => string }} [options]
   */
  function remapBackup(bundle, options = {}) {
    const validation = validateBackup(bundle);
    if (!validation.valid) {
      throw new Error(validation.errors.join("\n"));
    }
    const suppliedUuid = typeof options.uuid === "function" ? options.uuid : null;
    const uuid = suppliedUuid || (() => crypto.randomUUID());
    const now = String(options.now || new Date().toISOString());
    const newProjectId = suppliedUuid ? suppliedUuid() : crypto.randomUUID();
    /** @type {BackupIdMaps} */
    const idMaps = {
      project: new Map([[/** @type {BackupBundle} */ (bundle).project.id, newProjectId]]),
      folder: new Map(),
      file: new Map(),
      scrap: new Map(),
      trash: new Map(),
      projectCdItem: new Map(),
      reference: new Map(),
      revision: new Map(),
      imageAttachment: new Map(),
      clioImageInput: new Map(),
      nativeDocument: new Map(),
    };
    /** @type {[string, BackupRecord[]][]} */
    const definitions = [
      ["folder", /** @type {BackupBundle} */ (bundle).folders],
      ["file", /** @type {BackupBundle} */ (bundle).files],
      ["scrap", /** @type {BackupBundle} */ (bundle).scraps],
      ["trash", /** @type {BackupBundle} */ (bundle).trash],
      ["projectCdItem", /** @type {BackupBundle} */ (bundle).projectCdItems],
      ["reference", /** @type {BackupBundle} */ (bundle).references],
      ["imageAttachment", /** @type {BackupBundle} */ (bundle).imageAttachments || []],
      ["nativeDocument", /** @type {BackupBundle} */ (bundle).nativeDocuments || []],
    ];
    definitions.forEach(([type, items]) => {
      items.forEach((item, index) => {
        const oldId = recordId(item.id) || `${type}:${index}`;
        // Every definition type has a map above.
        /** @type {Map<unknown, string>} */ (idMaps[type]).set(oldId, uuid());
      });
    });
    (/** @type {BackupBundle} */ (bundle).documentRevisions || []).forEach((revision, index) => {
      idMaps.revision.set(recordId(revision?.id) || `revision:${index}`, uuid());
    });
    (/** @type {BackupBundle} */ (bundle).files || []).forEach((file) => {
      (Array.isArray(file?.messages) ? file.messages : []).forEach((message) => {
        (Array.isArray(message?.imageInputs) ? message.imageInputs : []).forEach((/** @type {BackupRecord | null} */ input) => {
          const id = recordId(input?.clientId);
          if (id && !idMaps.clioImageInput.has(id)) idMaps.clioImageInput.set(id, uuid());
        });
      });
    });
    const sceneConversation = /** @type {{ adapters?: { assistant?: { conversation?: unknown } } } | undefined} */ (/** @type {BackupBundle} */ (bundle).workingSession)?.adapters?.assistant?.conversation;
    (Array.isArray(sceneConversation) ? sceneConversation : []).forEach((message) => {
      (Array.isArray(message?.imageInputs) ? message.imageInputs : []).forEach((/** @type {BackupRecord | null} */ input) => {
        const id = recordId(input?.clientId);
        if (id && !idMaps.clioImageInput.has(id)) idMaps.clioImageInput.set(id, uuid());
      });
    });

    /**
     * @param {string} type
     * @param {unknown} record
     */
    function registerNestedRecord(type, record) {
      const id = recordId(/** @type {BackupRecord | null | undefined} */ (record)?.id);
      // Callers name one of the record types that have a map.
      if (id && !/** @type {Map<unknown, string>} */ (idMaps[type]).has(id)) /** @type {Map<unknown, string>} */ (idMaps[type]).set(id, uuid());
    }

    /** @type {BackupBundle} */ (bundle).trash.forEach((trashItem) => {
      const original = trashItem?.originalData;
      if (!isPlainObject(original)) return;
      if (trashItem.originalType === "file") registerNestedRecord("file", original);
      if (trashItem.originalType === "scrap") registerNestedRecord("scrap", original);
      if (trashItem.originalType === "projectCd") registerNestedRecord("projectCdItem", original);
      if (trashItem.originalType === "projectReference") registerNestedRecord("reference", original);
      if (trashItem.originalType === "folder") {
        registerNestedRecord("folder", original.folder);
        // validateBackup refused a trashed folder whose folders or files are not arrays.
        /** @type {unknown[]} */ (original.folders || []).forEach((folder) => registerNestedRecord("folder", folder));
        /** @type {unknown[]} */ (original.files || []).forEach((file) => registerNestedRecord("file", file));
      }
    });

    const importedFolders = /** @type {BackupBundle} */ (bundle).folders.map((folder, index) => {
      const oldId = recordId(folder.id) || `folder:${index}`;
      const copy = remapRelations(clone(folder), idMaps);
      copy.id = idMaps.folder.get(oldId);
      copy.projectId = newProjectId;
      copy.parentId = folder.parentId ? idMaps.folder.get(folder.parentId) || null : null;
      return copy;
    });

    /** @type {string} */
    let defaultFolderId = /** @type {string | undefined} */ (importedFolders[0]?.id) || "";
    /** @returns {string} */
    function ensureDefaultFolder() {
      if (defaultFolderId) return defaultFolderId;
      defaultFolderId = uuid();
      importedFolders.push({
        id: defaultFolderId,
        projectId: newProjectId,
        name: "General",
        parentId: null,
        createdAt: now,
        updatedAt: now,
      });
      return defaultFolderId;
    }

    /**
     * @param {string} type
     * @param {BackupRecord[]} items
     */
    function remapRecords(type, items) {
      return items.map((item, index) => {
        const oldId = recordId(item.id) || `${type}:${index}`;
        const copy = remapRelations(clone(item), idMaps);
        // Callers name one of the record types that have a map.
        copy.id = /** @type {Map<unknown, string>} */ (idMaps[type]).get(oldId);
        copy.projectId = newProjectId;
        return copy;
      });
    }

    /**
     * @param {string} type
     * @param {unknown} record
     */
    function remapNestedRecord(type, record) {
      if (!isPlainObject(record)) return record;
      const copy = remapRelations(clone(record), idMaps);
      const id = recordId(record.id);
      if (idMaps[type]?.has(id)) copy.id = idMaps[type].get(id);
      copy.projectId = newProjectId;
      if (type === "folder") {
        copy.parentId = record.parentId ? idMaps.folder.get(record.parentId) || null : null;
      }
      if (type === "reference") {
        copy.chunks = (Array.isArray(record.chunks) ? record.chunks : []).map((chunk) => ({
          ...remapRelations(chunk, idMaps),
          projectId: newProjectId,
          referenceId: copy.id,
        }));
      }
      return copy;
    }

    /**
     * @param {BackupRecord} trashItem
     * @param {number} index
     */
    function remapTrashRecord(trashItem, index) {
      const oldId = recordId(trashItem.id) || `trash:${index}`;
      const copy = remapRelations(clone(trashItem), idMaps);
      copy.id = idMaps.trash.get(oldId);
      copy.projectId = newProjectId;
      const original = trashItem.originalData;
      if (!isPlainObject(original)) return copy;
      if (trashItem.originalType === "file") {
        copy.originalData = remapNestedRecord("file", original);
      } else if (trashItem.originalType === "scrap") {
        copy.originalData = remapNestedRecord("scrap", original);
      } else if (trashItem.originalType === "projectCd") {
        copy.originalData = remapNestedRecord("projectCdItem", original);
      } else if (trashItem.originalType === "projectReference") {
        copy.originalData = remapNestedRecord("reference", original);
      } else if (trashItem.originalType === "folder") {
        copy.originalData = {
          ...remapRelations(clone(original), idMaps),
          folder: remapNestedRecord("folder", original.folder),
          // validateBackup refused a trashed folder whose folders or files are not arrays.
          folders: /** @type {unknown[]} */ (original.folders || []).map((folder) => remapNestedRecord("folder", folder)),
          files: /** @type {unknown[]} */ (original.files || []).map((file) => remapNestedRecord("file", file)),
        };
      }
      return copy;
    }

    const importedFiles = remapRecords("file", /** @type {BackupBundle} */ (bundle).files).map((file, index) => {
      /** @type {BackupRecord} */
      const copy = { ...file, folderId: file.folderId || ensureDefaultFolder() };
      if (Array.isArray(copy.messages)) {
        copy.messages = copy.messages.map((/** @type {BackupRecord} */ message) => {
          const remappedMessage = { ...message };
          if (validation.formatVersion < 7) {
            delete remappedMessage.imageInputIds;
            delete remappedMessage.imageInputs;
            return remappedMessage;
          }
          remappedMessage.imageInputIds = (Array.isArray(message.imageInputIds) ? message.imageInputIds : [])
            .map((/** @type {unknown} */ id) => idMaps.clioImageInput.get(recordId(id)) || "")
            .filter(Boolean);
          remappedMessage.imageInputs = (Array.isArray(message.imageInputs) ? message.imageInputs : []).map((/** @type {BackupRecord | null} */ input) => ({
            ...input,
            clientId: idMaps.clioImageInput.get(recordId(input?.clientId)) || "",
          })).filter((/** @type {{ clientId: string }} */ input) => input.clientId);
          return remappedMessage;
        });
      }
      // Figures cited in the body follow their picture to its new id.
      copy.body = remapProseImageCitations(copy.body, idMaps);
      // Remap receipt relations from the original record (single pass). The
      // generic walker above already handled scalar relation fields; the
      // receipt-specific object-id arrays are handled here under the
      // clio-run-record structural contract only.
      const original = /** @type {BackupBundle} */ (bundle).files[index];
      const isRunReceiptFile = original?.artifactKind === "clio-run-record"
        || isPlainObject(original?.runReceipt)
        || isPlainObject(original?.runRecord);
      if (isRunReceiptFile) {
        if (isPlainObject(original.runReceipt)) copy.runReceipt = remapRunReceiptRelations(original.runReceipt, idMaps);
        if (isPlainObject(original.runRecord)) copy.runRecord = remapRunReceiptRelations(original.runRecord, idMaps);
      }
      return copy;
    });
    const importedReferences = remapRecords("reference", /** @type {BackupBundle} */ (bundle).references).map((reference) => ({
      ...reference,
      chunks: (Array.isArray(reference.chunks) ? reference.chunks : []).map((chunk) => ({
        ...remapRelations(chunk, idMaps),
        projectId: newProjectId,
        referenceId: reference.id,
      })),
    }));
    const originalProject = remapRelations(clone(/** @type {BackupBundle} */ (bundle).project), idMaps);
    const baseName = String(originalProject.name || "Untitled Project");
    // The desk's Restore path always supplies projectName(), where the suffix
    // comes from the translation table (translations-*.js
    // "project_name_restored_suffix") so a Chinese desk never shows an English
    // "Restored". This literal is only the language-agnostic default for a
    // direct API call that has no table.
    const projectName = typeof options.projectName === "function"
      ? options.projectName(baseName)
      : `${baseName} Restored`;
    /** @type {BackupRecord & { sourceRegistry?: { allocations?: unknown }, quickDraft?: { workspace?: { projectDocId?: unknown } }, drafts?: unknown }} */
    const importedProject = {
      ...originalProject,
      id: newProjectId,
      name: projectName,
      // The disk's own birthday survives the import; only "last changed" is now.
      createdAt: originalProject.createdAt || now,
      updatedAt: now,
      archived: false,
      importedFrom: {
        format: /** @type {BackupBundle} */ (bundle).format,
        formatVersion: validation.formatVersion,
        exportedAt: /** @type {BackupBundle} */ (bundle).exportedAt || "",
        originalProjectId: /** @type {BackupBundle} */ (bundle).project.id,
        importedAt: now,
      },
    };
    // Citation numbers belong to this disk's history. Remap the live object
    // keys, retaining deleted-source allocations so their S numbers are never
    // reassigned to unrelated material after an import.
    if (isPlainObject(importedProject.sourceRegistry?.allocations)) {
      importedProject.sourceRegistry.allocations = Object.fromEntries(
        Object.entries(importedProject.sourceRegistry.allocations).map(([key, citation]) => {
          const separator = key.indexOf(":");
          const type = key.slice(0, separator);
          const mapped = separator > 0 && ["file", "scrap", "reference"].includes(type)
            ? idMaps[type]?.get(key.slice(separator + 1)) : null;
          return [mapped ? `${type}:${mapped}` : key, citation];
        })
      );
    }
    // Quick Draft's durable linkage lives inside the project record; after
    // import it must point at the remapped Project document, or
    // "Continue in TeachText" would resolve a dead id.
    if (importedProject?.quickDraft?.workspace?.projectDocId) {
      const mappedDocumentId = idMaps.file.get(importedProject.quickDraft.workspace.projectDocId);
      if (mappedDocumentId) importedProject.quickDraft.workspace.projectDocId = mappedDocumentId;
    }
    if (Array.isArray(importedProject.drafts)) {
      importedProject.drafts = importedProject.drafts.map((/** @type {unknown} */ draft) => {
        if (!isPlainObject(draft)) return draft;
        const copy = { ...draft };
        if (typeof copy.body === "string") copy.body = remapProseImageCitations(copy.body, idMaps);
        if (typeof copy.sourceMarkdown === "string") copy.sourceMarkdown = remapProseImageCitations(copy.sourceMarkdown, idMaps);
        return copy;
      });
    }
    remapDocumentTabs(importedProject, idMaps);

    const importedDocumentRevisions = (/** @type {BackupBundle} */ (bundle).documentRevisions || []).map((revision, index) => {
      const oldId = recordId(revision?.id) || `revision:${index}`;
      const copy = remapRelations(clone(revision), idMaps);
      copy.id = idMaps.revision.get(oldId);
      copy.projectId = newProjectId;
      if (revision?.documentId) {
        copy.documentId = idMaps.file.get(revision.documentId) || "";
      }
      if (revision?.parentRevisionId) {
        copy.parentRevisionId = idMaps.revision.get(revision.parentRevisionId) || "";
      }
      copy.body = remapProseImageCitations(copy.body, idMaps);
      return copy;
    });

    // A darkroom record has no id of its own — the document it belongs to IS
    // its identity — so only the two pointers are remapped. Validation already
    // refuses a record whose document is not in the bundle; the drop below is
    // the belt for a caller that reached this without it, because a darkroom
    // restored with a dead documentId belongs to nothing.
    const importedDarkroomRecords = (/** @type {BackupBundle} */ (bundle).darkroomRecords || []).flatMap((record) => {
      const mappedDocumentId = idMaps.file.get(recordId(record?.documentId));
      if (!mappedDocumentId) return [];
      const copy = remapRelations(clone(record), idMaps);
      copy.projectId = newProjectId;
      copy.documentId = mappedDocumentId;
      return [copy];
    });

    return {
      project: importedProject,
      folders: importedFolders,
      files: importedFiles,
      scraps: remapRecords("scrap", /** @type {BackupBundle} */ (bundle).scraps),
      trash: /** @type {BackupBundle} */ (bundle).trash.map(remapTrashRecord),
      projectCdItems: remapRecords("projectCdItem", /** @type {BackupBundle} */ (bundle).projectCdItems).map((item) => (
        typeof item?.body === "string"
          ? { ...item, body: remapProseImageCitations(item.body, idMaps) }
          : item
      )),
      references: importedReferences,
      documentRevisions: importedDocumentRevisions,
      darkroomRecords: importedDarkroomRecords,
      imageAttachments: remapRecords("imageAttachment", /** @type {BackupBundle} */ (bundle).imageAttachments || []),
      // Ready for the nativeDocuments store: the bytes decoded, base64 gone.
      nativeDocuments: remapRecords("nativeDocument", /** @type {BackupBundle} */ (bundle).nativeDocuments || []).map(({ base64, ...row }) => ({
        ...row,
        bytes: base64ToArrayBuffer(base64),
        updatedAt: row.updatedAt || now,
      })),
      workingSession: remapWorkingSession(/** @type {BackupBundle} */ (bundle).workingSession, idMaps, newProjectId, validation.formatVersion),
    };
  }

  return Object.freeze({
    attachIntegrity,
    currentFormatVersion,
    format,
    maxBackupBytes,
    remapBackup,
    remapRunReceiptRelations,
    stableStringify,
    validateBackup,
    verifyIntegrity,
  });
})();

// The module's own "I am here" flag. The backup travels with an export or a
// restore rather than with every boot, so config.js loads this file on demand
// and waits for this flag before handing the call to it; without it the load
// counts as "ran without installing its API" and the export refuses.
window.AISystem6ProjectDiskBackupLoaded = true;
