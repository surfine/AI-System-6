// Names that a desk module keeps off the global scope but another file still reads by bare name.
// The module exports each one explicitly (window accessor at the top of its wrapper), and the
// declaration is copied from the module's own signature so the type system keeps checking calls.

// apps/desktop/app/features/mingming-lens.js
declare function buildMingmingReviewPrompt({ language, sectionText, fullContext, }?: {
    fullContext?: string | undefined;
    language?: string | undefined;
    sectionText?: string | undefined;
}): string;


// apps/desktop/app/features/project-cd-print.js
declare function projectCdPaperMetrics(): {
    paperCss: "A4" | "Letter";
    widthMm: 210 | 215.9;
    heightMm: 279.4 | 297;
    orientation: string;
    densityClass: string;
    marginMm: 14 | 20;
    fontPt: 10.5 | 11.5;
    lineHeight: 1.42 | 1.58;
    cellPadding: "0.22em 0.35em" | "0.35em 0.5em";
    headingScale: Readonly<{
        1: 1.75;
        2: 1.25;
        3: 1.1;
    }>;
    fontFamilyCss: string;
    wordFontName: string;
    language: string;
};
/**
 * The pages of one document.
 *
 * `documentModel` lets a caller hand in a parse it already has. The Word
 * export does that: the pages the writer looks at and the .docx the button
 * writes must come from the same token stream, and the only way to be sure of
 * that is to parse once and pass the result.
 */
/** @param {DeskRecord | Record<string, unknown>} item @param {{ wordExport?: boolean, documentModel?: ParsedMarkdownDocument | null }} [options] @returns {string} */
declare function buildProjectCdPrintHtml(item: DeskRecord | Record<string, unknown>, { wordExport, documentModel }?: {
    wordExport?: boolean;
    documentModel?: ParsedMarkdownDocument | null;
}): string;
declare function printSelectedProjectCdPdf(): boolean;

// apps/desktop/app/features/draft-desk.js
declare let bound: boolean;
/** @type {ReturnType<typeof setTimeout> | number | null} */
declare let saveTimer: ReturnType<typeof setTimeout> | number | null;
/** @type {{ projectId: string } | null} */
declare let pendingQuickDraftCommit: {
    projectId: string;
} | null;
declare function $(...args: unknown[]): HTMLElement | null; // no emitted declaration
declare function saveQuickDraft(patch?: Record<string, unknown>, { announce }?: {
    announce?: boolean | undefined;
}): Record<string, unknown> | null;
declare function lightroomSubjectFile(): DeskRecord | null;
declare function renderLightroomSubject({ force }?: {
    force?: boolean | undefined;
}): void;


// apps/desktop/app/features/writing-flow.js
declare function writingStudioExplanationLens(): {
    enabled?: boolean;
    [key: string]: unknown;
};
/**
 * @param {string} [language]
 * @returns {string}
 */
declare function writingStudioEli5Block(language?: string): string;
/**
 * @param {ProjectRecord | null} [project]
 * @param {Record<string, unknown>} [options]
 * @returns {{ genre: string; language: string; locks: never[]; [key: string]: unknown }}
 */
declare function resolveWritingEditorialContract(project?: ProjectRecord | null, options?: Record<string, unknown>): {
    genre: string;
    language: string;
    locks: never[];
    [key: string]: unknown;
};
/**
 * @param {Record<string, unknown> | null} [contract]
 * @returns {string}
 */
declare function writingEditorialContractBlock(contract?: Record<string, unknown> | null): string;
/**
 * @param {string} [markdown]
 * @param {Record<string, unknown> | null} [contract]
 * @returns {Record<string, unknown>}
 */
declare function validateWritingEditorialLocks(markdown?: string, contract?: Record<string, unknown> | null): Record<string, unknown>;
/**
 * @param {ProjectRecord | null} [project]
 * @returns {Record<string, unknown> | null}
 */
declare function captureWritingRouteTarget(project?: ProjectRecord | null): Record<string, unknown> | null;
/**
 * @param {Record<string, unknown> | null} [context]
 * @returns {Record<string, unknown> | null}
 */
declare function captureSectionDraftTarget(context?: Record<string, unknown> | null): Record<string, unknown> | null;
/**
 * @param {unknown} [surface]
 * @returns {{ input?: HTMLElement | null; preview?: HTMLElement | null; [key: string]: unknown } | null}
 */
declare function getTeachTextSurface(surface?: unknown): {
    input?: HTMLElement | null;
    preview?: HTMLElement | null;
    [key: string]: unknown;
} | null;
/**
 * @param {unknown} [surface]
 * @returns {void}
 */
declare function syncTeachTextSurfacePreviewToggle(surface?: unknown): void;
/**
 * @param {readonly (string | Record<string, unknown>)[]} [sections]
 * @returns {string[]}
 */
declare function getMeaningfulOutlineSections(sections?: readonly (string | Record<string, unknown>)[]): string[];
declare function applyManuscriptEditability(): void;
declare function getOutlineSelectionText(): string;
/**
 * @param {ProjectRecord | null} [project]
 * @returns {Record<string, unknown> | null}
 */
declare function selectedOutlineDraftBlock(project?: ProjectRecord | null): Record<string, unknown> | null;
/**
 * @param {Record<string, unknown> | null} [block]
 * @param {Record<string, unknown>} [options]
 * @returns {DraftRecord | null}
 */
declare function ensureDraftForOutlineBlock(block?: Record<string, unknown> | null, options?: Record<string, unknown>): DraftRecord | null;
/**
 * @param {ProjectRecord | null} [project]
 * @returns {boolean}
 */
declare function stampOutlineSectionIds(project?: ProjectRecord | null): boolean;
/**
 * @param {ProjectRecord | null} [project]
 * @returns {boolean}
 */
declare function shouldSyncProjectOutlineAsManuscript(project?: ProjectRecord | null): boolean;
/**
 * @param {HTMLElement | null} [element]
 * @param {unknown} [source]
 * @returns {void}
 */
declare function syncLinkedManuscriptScrollFrom(element?: HTMLElement | null, source?: unknown): void;
/**
 * @param {ProjectRecord | null} [project]
 * @returns {void}
 */
declare function syncDraftDomFromProject(project?: ProjectRecord | null): void;
declare function currentSectionDraftContext({ ensureDraft, seedBody }?: {
    ensureDraft?: boolean | undefined;
    seedBody?: boolean | undefined;
}): {
    project: ProjectRecord & {
        outline: string;
        drafts: (DraftRecord & {
            title?: string;
            sectionTitle?: string;
            body: string;
            sourceOutlineIndex?: number;
            sourceMarkdown?: string;
            sourceType?: string;
            updatedAt?: string;
        })[];
    };
    block: Record<string, unknown> | null;
    draft: (DraftRecord & {
        title?: string;
        sectionTitle?: string;
        body: string;
        sourceOutlineIndex?: number;
        sourceMarkdown?: string;
        sourceType?: string;
        updatedAt?: string;
    }) | null;
    title: string;
    outlineMarkdown: string;
    outlineBody: string;
    body: string;
} | null;
/** @param {string} markdown @param {{ append?: boolean, ai?: boolean, statusKey?: string, targetSnapshot?: Record<string, unknown> | null }} [options] @returns {Promise<boolean>} */
declare function applySectionDraftMarkdown(markdown: string, { append, ai, statusKey, targetSnapshot }?: {
    append?: boolean;
    ai?: boolean;
    statusKey?: string;
    targetSnapshot?: Record<string, unknown> | null;
}): Promise<boolean>;
/**
 * @param {string} [markdown]
 * @param {string} [confirmKey]
 * @param {string} [statusKey]
 * @param {Record<string, unknown> | null} [targetSnapshot]
 * @returns {Promise<boolean>}
 */
declare function confirmAndApplySectionDraft(markdown?: string, confirmKey?: string, statusKey?: string, targetSnapshot?: Record<string, unknown> | null): Promise<boolean>;
declare function markTeachTextAiAssisted(): void;
declare function openOutlineSurface(): void;
declare function advanceQuestionSheetToOutline(): Promise<void>;
declare function advanceOutlineToSectionDrafts(): Promise<void>;
declare function advanceDraftsToManuscript(): Promise<void>;
declare function advanceManuscriptToReview(): Promise<void>;
declare function returnDocumentToSectionDrafts(): Promise<void>;
declare function openWritingFlowWindows(): Promise<void>;
/**
 * @param {readonly (string | Record<string, unknown>)[]} [outlineSections]
 * @returns {void}
 */
declare function updateOutlineSectionStatus(outlineSections?: readonly (string | Record<string, unknown>)[]): void;
/**
 * @param {string} [text]
 * @returns {number}
 */
declare function estimateVoiceoverSeconds(text?: string): number;
/**
 * @param {string} [text]
 * @param {number} [max]
 * @returns {string}
 */
declare function shortRebuildText(text?: string, max?: number): string;
/**
 * @param {number} [limit]
 * @returns {string}
 */
declare function getReaderClipOutlineContext(limit?: number): string;
/**
 * @param {string} [sectionTitle]
 * @returns {Promise<boolean>}
 */
declare function draftOutlineSection(sectionTitle?: string): Promise<boolean>;
declare function eli5RewriteSection(): Promise<boolean>;
declare function eli5ReviewSection(): Promise<boolean>;
declare function oneSentenceRewriteSection(): Promise<boolean>;
declare function oneSentenceCheckSection(): Promise<boolean>;
declare function addOutlineSection(): Promise<void>;
declare function draftSelectedOutlineSection(): void;
declare function createManualSectionDraft(): void;
declare function toggleWritingExplanationLens(): Promise<void>;
declare function insertQuestionTemplate(): void;

// apps/desktop/app/features/docmap.js
/**
 * @param {string} [text]
 * @param {number} [limit]
 * @returns {string}
 */
declare function firstSentence(text?: string, limit?: number): string;
/**
 * @param {Record<string, unknown> | null} [map]
 * @returns {void}
 */
declare function renderDocMapMarkmap(map?: Record<string, unknown> | null): void;
/**
 * @param {HTMLElement | null} [container]
 * @returns {void}
 */
declare function renderDocMapReadOnly(container?: HTMLElement | null): void;
declare function syncDocMapHandoffActions(...args: unknown[]): void; // no emitted declaration
declare function syncDocMapEmptyMarker(...args: unknown[]): void; // no emitted declaration
/**
 * @param {unknown} [source]
 * @param {string} [status]
 * @param {string} [message]
 * @returns {void}
 */

// apps/desktop/app/features/selection-services.js
// apps/desktop/app/features/outline-claim.js

// apps/desktop/app/features/lightroom-develop.js
declare let lightroomSoloKind: string;

// apps/desktop/app/features/findpath.js

// apps/desktop/app/features/hkrr-review.js

// apps/desktop/app/data/menus.js
declare const editBasics: (Readonly<{
    type: "separator";
}> | {
    type: string;
    action: string;
    labelKey: string;
    shortcutId: string;
    conditionId: string;
})[];
declare const selectionTools: {
    type: string;
    action: string;
    labelKey: string;
    shortcutId: string;
    conditionId: string;
}[];
declare const writingTools: {
    type: string;
    action: string;
    labelKey: string;
    shortcutId: string;
    conditionId: string;
}[];
declare const systemSpecialItems: (Readonly<{
    type: "separator";
}> | {
    type: string;
    action: string;
    labelKey: string;
    shortcutId: string;
    conditionId: string;
} | {
    type: string;
    labelKey: string;
    items: Record<string, unknown>[];
})[];
declare const finderMenus: {
    id: string;
    labelKey: string;
    items: Record<string, unknown>[];
}[];
declare const clioStageMenus: {
    id: string;
    labelKey: string;
    items: Record<string, unknown>[];
}[];
declare const applicationMenuSets: Readonly<{
    finder: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
    lightroom: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
    quickDraft: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
    teachText: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
    clioTalk: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
    reader: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
    timeMachine: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
    docMap: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
    scrapbook: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
    searcher: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
    clioStage: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
    liquidCover: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
    soundscape: {
        id: string;
        labelKey: string;
        items: Record<string, unknown>[];
    }[];
}>;
declare const lazyApplicationMenuSets: Map<string, ({
    id: string;
    labelKey: string;
    items: Record<string, unknown>[];
} | undefined)[]>;

// apps/desktop/app/features/slides-export.js

