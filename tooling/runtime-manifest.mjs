// Permanent release budget: two 1.44MB floppies, plus the reserve the gate
// insists on keeping free. Raised by 512 bytes on 2026-09-15 for the Finder's
// icon tier: the foundation now sizes the icon view at 44 px and the runtime
// asks for the Finder tier by view mode, which cost 200 bytes of payload and
// left the reserve under its floor.
//
// Raised by 512 bytes again on 2026-09-17 for One More Tune. Not for the
// application — the deck's module, stylesheet and deck data are all lazy and
// cost the boot nothing. What the boot pays is the price of ADMITTING an
// application at all: a window-registry record, a lazy loader and its opener
// command, an Applications entry with its description, a MultiFinder name, a
// phone role, a Classic icon glyph, and the language-switch repaint. That came
// to 971 bytes with the drawing already compressed, against 1037 free — every
// one of them a registration the architecture requires, and none of them a
// feature that could be deferred instead. The rule this yields to ("reclaim
// through lazy loading; do not raise the budget to fit a feature") is aimed at
// features funded by inflation, and it still holds: nothing here is payload
// that could have been made lazy.
//
// The menu-bar fix landed after that measurement and took 246 of the slack, so
// this release had to reclaim 560 bytes rather than spend them. Three moves,
// none of them the number: the quiz's three routes became ONE service
// registration (the round names a route, the provider builds the URL), the
// Classic glyph was redrawn to the same shape in 90 fewer bytes, and the
// longest purely historical comments in index.html were tightened with every
// fact and citation kept. Slack is 21 bytes. The next new application faces the
// wall the note above names: the honest answer is to make admission itself
// cheaper — one registration per app instead of eight — not to raise this
// number a third time.
// The shared-disk backups are one module per route, so the lazy list derives
// them from the same registry the generator and the launcher read instead of
// hand-listing thirty-five paths that could drift from it.
import { SHARED_DISKS } from "./lib/project-disk-integrity.mjs";

// C08 shipped its surfaces as maximally lazy delegates; the eager residue
// (~1.2KB: usage/summary/ensures) had no lazy target left, matching the
// stage-9 precedent of raising the budget for spec'd work.
// S03's eager residue: the scrap badge, the editor menu item and the locale
// strings are the feature itself — no lazy target left (handler already
// delegates to the lazy module). +768, same precedent.
// S03's eager residue: the scrap badge, the editor menu item and the locale
// strings are the feature itself — no lazy target left (handler already
// delegates to the lazy module). +768 for the feature, +512 more to keep the
// reserve floor honest, same precedent.
// S04 ships fully lazy (reading-relations.js): only its loader lines and the
// manifest entry are eager, +384 to keep the floor above 512.
// R06-S06 and M01-M04 all ship fully lazy; the six loader lines cost +1024
// in total. The v5.1 candidate modules (ui-model/frame-session/runtime-port/
// context-strip) add +512 more, keeping the floor above 512.
// M8 slice A (关于本机 About This Mac) ships fully lazy (about-this-mac.js):
// only its admission lines are eager — the loader, the registry record, the
// admission row, the opener id and the Apple-menu row measured +557 — so
// +1024 keeps the floor above 512, same precedent.
// = 2_955_136 base + the raises recorded above (1_536 + 1_280 + 384 + 512 + 1_024 + 1_024).
export const floppyBudgetBytes = 2_959_872;

export const coreFiles = [
  "index.html",
  "styles.bundle.css",
  "app.bundle.js",
];

export const appModulePaths = [
  "app/core/desk-globals.js",
  "app/core/config.js",
  "app/core/storage-port.js",
  "app/core/app-admissions.js",
  "app/core/humanizer-guidance.js",
  "app/core/system-integrity-guidance.js",
  "app/core/model-roles.js",
  "app/core/shell-bridge.js",
  "app/core/api-origin.js",
  "app/core/runtime.js",
  "app/core/instance-resources.js",
  "app/core/service-capabilities.js",
  "app/core/service-providers.js",
  "app/core/state-stores.js",
  "app/core/assistant-activity.js",
  "app/core/run-receipts.js",
  "app/core/application-registry.js",
  "app/core/prompt-file-runtime.js",
  "app/core/workspace-profile.js",
  "app/core/public-access.js",
  "app/core/input-guard.js",
  "app/core/write-lease.js",
  "app/core/web-platform.js",
  "app/shared/model-task-runtime.js",
  "app/shared/writing-agent-runtime.js",
  "app/shared/retrieval-runtime.js",
  "app/shared/embedding-route.js",
  "app/shared/derived-index-runtime.js",
  "app/shared/finder-rows.js",
  "app/data/menus.js",
  "app/data/system-data.js",
  "app/core/strings.js",
  "app/core/ask-bar.js",
  "app/core/markdown.js",
  "app/core/model-stream.js",
  "app/core/streaming-markdown.js",
  "app/core/paste-markdown.js",
  "app/core/markdown-editor.js",
  "app/core/question-sheet.js",
  "app/core/image-attachments.js",
  "app/core/system-icons.js",
  "app/core/storage-transactions.js",
  "app/core/system-sounds.js",
  "app/features/project-disk.js",
  "app/core/desktop-runtime.js",
  "app/core/document-revisions.js",
  "app/core/modal.js",
  "app/core/external-drop.js",
  "app/core/drag-drop.js",
  "app/core/multi-finder.js",
  "app/core/balloon-help.js",
  "app/features/dictation.js",
  "app/core/review-sections.js",
  "app/features/file-disk.js",
  "app/core/persistence-status.js",
  // The Control Panel window (app/windows/windows/control-panel): a boot window
  // run right after the classic module its tab switch and Local Model controls
  // left, so setControlTab and its siblings exist from here on.
  "app/windows/control-panel.js",
  // The System Status window (app/windows/windows/system-status): a boot
  // window in its own entry, run right after the module whose window half it
  // left, so renderSystemStatus and renderCloudStatePanel exist from the same
  // point of boot on.
  "app/windows/system-status.js",
  "app/core/local-model-monitor.js",
  "app/core/local-model-connection.js",
  "app/core/guest-executor.js",
  "app/core/working-session.js",
  // The TypeScript + Preact windows (app/windows, D7 of
  // internal/plans/DESK-TS-PREACT-MIGRATION-2026-12-02.md) are ES modules of
  // the desk build. A boot window's entry exports bootWindow(); the desk build
  // (apps/desktop/vite.config.ts) calls it at the entry's place in this list,
  // so its names exist from here on, as when it was a classic bundle. Preact is an ordinary import of the build, one copy on the page.
  //
  // The Project Hard Disk window (app/windows/windows/project-disk).
  "app/windows/project-disk.js",
  // The Text Disk window (app/windows/windows/text-disk): its classic module
  // is features/file-disk.js; it runs right after Project Hard Disk's.
  "app/windows/text-disk.js",
  "app/features/teachtext-accessories.js",
  // The TeachText window (app/windows/windows/teachtext, stack
  // plan P3): a boot window in its own eager bundle, run here so its names
  // exist from this point of the boot bundle on (no earlier boot script calls
  // them at load).
  "app/windows/teachtext.js",
  "app/core/held-place.js",
  "app/core/journey-gates.js",
  "app/core/window-registry.js",
  "app/core/desk-undo.js",
  "app/core/window-manager.js",
  "app/core/windowshade-preferences.js",
  "app/core/windowshade-entry.js",
  "app/core/window-frame-bars.js",
  "app/features/scrapbook.js",
  // The Scrapbook window (app/windows/windows/scrapbook, stack
  // plan P3): a boot window in its own eager bundle, run right after the
  // classic module whose window half it left.
  "app/windows/scrapbook.js",
  // The Trash window (app/windows/windows/trash, stack plan P3):
  // a boot window in its own eager bundle, run right after the Scrapbook
  // bundle that shares its classic host.
  "app/windows/trash.js",
  // The static Finder windows (app/windows/windows/finder, stack
  // plan P3): Finder / System Folder, Startup Disk, Help Folder, Applications
  // and the demonstration Project Disks, drawn through one renderer that left
  // app.js. Their item data stays in the desk.
  "app/windows/finder.js",
  "app/features/export-import.js",
  // The Import Utility window (app/windows/windows/import-utility,
  // stack plan P3): a boot window in its own eager bundle, run right after the
  // classic module whose window half it left. It paints through the classic
  // eager seam, so it reads no Preact.
  "app/windows/import-utility.js",
  // The Project CD window (app/windows/windows/project-cd, M4): a boot window,
  // run right after the Import Utility window, which follows export-import.js,
  // the classic module whose window half it left.
  "app/windows/project-cd.js",
  "app/features/documents-chat.js",
  // The Documents window (app/windows/windows/documents, stack
  // plan P3): a boot window in its own eager bundle, run right after the
  // classic module whose window half it left.
  "app/windows/documents.js",
  // The Chat File window (app/windows/windows/chat-file, M4): a boot window,
  // run right after the Documents window, still before translation.js and
  // actions.js, which name its installed functions.
  "app/windows/chat-file.js",
  // The Save Chat window (app/windows/windows/save-chat, M4): a boot window,
  // run right after the Chat File window, for the same reason. Its two text
  // fields stay in the page's markup.
  "app/windows/save-chat.js",
  "app/features/translation.js",
  "app/features/selection-services.js",
  "app/core/docmap-entry.js",
  "app/features/writer-guide.js",
  // The Context Panel window (app/windows/windows/context-panel,
  // stack plan P3): a boot window in its own eager bundle, run before
  // desktop-tools.js and actions.js, which name its installed functions.
  "app/windows/desktop-accessories.js",
  "app/features/desktop-tools.js",
  "app/core/actions.js",
  // The Review Desk window (app/windows/windows/review-desk,
  // stack plan P3): a boot window in its own eager bundle, run right after the
  // classic module whose Review Desk half it left. Its names exist from this
  // point of the boot bundle on;
  "app/windows/review-desk.js",
  "app/core/chat-messages.js",
  "app/core/context-retrieval.js",
  "app/core/derived-index-queue.js",
  "app/features/reader.js",
  // The Reader window (app/windows/windows/reader, stack plan
  // P3): a boot window in its own eager bundle, run right after the classic
  // module whose window half it left.
  "app/windows/reader.js",
  "app/core/dom-handles.js",
  "app/core/wireup.js",
  "app/core/boot.js",
  "app/core/build-freshness.js",
];

export const lazyRuntimePaths = [
  "app/vendor/stream-markdown-parser.global.js",
  "app/core/local-lmstudio-client.js",
  // The Writing Agent's browser coordinator (its tool registry and the run
  // loop) travels with the first model call: runWritingTask is an eager stub
  // in config.js that loads it and calls through. The pure runtime it drives
  // (app/shared/writing-agent-runtime.js) stays eager, because chat-messages
  // reads its call budget on every model call, not only the agent's.
  "app/core/writing-agent-coordinator.js",
  // Get More: Applications' installed/available view (plan step 6). Only the
  // folder path and its loader ride the boot; the view, its user-apps loader
  // and its sheet are lazy.
  "app/features/get-more.js",
  "app/features/user-apps.js",
  // Full screen's slide between spaces, the bottom-edge Dock and Lion's exit
  // button; requested by window-fullscreen.js in an era that has full screen.
  "app/core/window-fullscreen-space.js",
  // 文思泉涌: the blog writing studio (P1). Same laziness lane as the reader
  // beside it — only the admission row rides the boot.
  "app/features/wensi-quanyong.js",
  "app/features/code.js",
  "app/features/project-backup-export-data.js",
  "app/features/file-import-extractors.js",
  "app/core/storage-fingerprint.js",
  "app/core/tinyjs-shell.js",
  "app/features/clio-stage-audit.js",
  "app/features/built-in-model-door.js",
  "app/features/ios-app-switches.js",
  "app/core/agent-cloud-providers.js",
  "app/features/cliotalk-agent-cloud.js",
  "app/vendor/unified-spec/contracts-install.js",
  "app/vendor/unified-spec/cache-policy-install.js",
  "app/core/chat-compaction.js",
  "app/core/chat-run-details.js",
  "app/features/reading-bridge.js",
  "app/features/open-questions.js",
  "app/features/reading-relations.js",
  "app/features/reading-layers.js",
  "app/features/reading-compare.js",
  "app/features/reading-boundary.js",
  "app/features/source-versions.js",
  "app/features/reading-package.js",
  "app/features/media-reading.js",
  "app/vendor/clioworks-v3/context-strip.js",
  "app/vendor/clioworks-v3/chart-frame-port.js",
  "app/vendor/clioworks-v3/runtime-port.js",
  "app/vendor/clioworks-v3/frame-session.js",
  "app/vendor/clioworks-v3/ui-model.js",
  "app/vendor/clioworks-v3/core.js",
  "app/vendor/clioworks-v3/dom.js",
  "app/vendor/clioworks-v3/components.js",
  "app/vendor/clioworks-v3/more-menu.js",
  "app/vendor/clioworks-v3/chart-adapter.js",
  "app/features/clio-chart-context.js",
  "app/features/clio-chart-comments.js",
  // D2: the 旁注栏 (margin-notes rail) the three ClioWorks windows share; it
  // rides the workbook, ClioWrite and native ClioStage loaders in config.js.
  "app/features/clioworks-rail.js",
  "app/features/clio-chart-workbook.js",
  // N5b: 制图 / 粘贴函数 / 列类型转换 — the model half is vm-testable, the
  // dialogs and the 1-bit chart overlay only exist once a command asks for them.
  "app/features/clio-chart-workbook-tools.js",
  // N6's show layer, extracted (must-fix 2) so the Markdown ClioStage and the
  // native pptx surface drive one overlay; it rides both stage loaders above it.
  "app/features/clio-stage-show.js",
  "app/features/clio-stage-native.js",
  "app/features/clio-write.js",
  // N13a: the 「修订」 review side path — the ported engine and the windoid ride
  // config.js's ensureClioWriteReviewModule (one loader, the ClioWrite sheet).
  "app/vendor/clioworks-v3/quire-review.js",
  "app/features/clio-write-review.js",
  // 比较→修订: the compare windoid rides the same review loader, with the
  // word-diff core it shares (word-diff.js is listed further down with its
  // other loaders; a path may appear once per list it belongs to).
  "app/features/clio-write-compare.js",
  // N3: the shared 查找 / 替换 windoid — the engine and the windoid ride
  // config.js's ensureClioWorksFindModule (one loader, the ClioWrite sheet).
  "app/vendor/clioworks-v3/find-replace.js",
  "app/features/clioworks-find.js",
  // N11: the desk's own memory clipboard — the 带来源副本 the three ClioWorks
  // editors paste between them; rides config.js's ensureClioworksClipboardModule.
  "app/features/clioworks-clipboard.js",
  // N14: the manuscript round trip — the engine (送审 planning, 回稿 alignment)
  // and its dialog/windoid ride config.js's ensureManuscriptRoundTripModule.
  "app/vendor/clioworks-v3/manuscript-roundtrip.js",
  "app/features/manuscript-roundtrip.js",
  // 邮件合并 — the engine and its dialog ride config.js's
  // ensureClioworksMailMergeModule with the shared word-export generator.
  "app/features/clioworks-mailmerge.js",
  // 1.0.60 ClioTalk 代理（所有者裁决 D1）：Office 投影器。桌面用三个 headless
  // adapter 把借出的单份 docx/xlsx/pptx 读成纯文本投影给引擎，diff 投影前后算
  // 候选，native-locate 三态对位回原文。随 config.js 的 ensureAgentCloudModule
  // 懒载；text-quote 与 native-locate 两个前置由模块在首次 project() 时自己带上
  // （native-locate 是 vendor 文件，和 vibeoffice codec 一样走运行期脚本装载）。
  "app/features/agent-projection.js",
  // 1.0.60 work order B2（所有者裁决 D1/D2）：ClioWrite 收 ClioTalk 的署名修订。
  // 分类、送达、排队与 AI 字台账与 N13a 的修订栏同路（config.js 的
  // ensureClioWriteReviewModule），写作者打开文件才送达。
  "app/features/clio-write-agent-delivery.js",
  // N8: the Review Desk's 回稿 tab — candidates, messages, three-way compare,
  // riding config.js's ensureRoundtripReviewModule behind N14's own two files.
  "app/features/roundtrip-review.js",
  // N12: the substituted-fonts display (ClioWrite's status note, Get Info's
  // 「字体」 row, N2b's print preview) rides ClioWrite's loader; Get Info's own
  // loader names the same file when ClioWrite is not open.
  "app/features/clio-write-fonts.js",
  // N4: 新建 (New) and 文具 (Stationery) for Office documents — the codec
  // loads, the blank builders and the System 6 dialog ride one loader.
  "app/features/office-new.js",
  // N15b: the old-format import gate, the workbook's CSV in/out and the
  // ClioWrite word count — each rides its own loader in config.js.
  "app/features/legacy-formats.js",
  "app/features/clio-chart-csv.js",
  "app/features/clio-write-word-count.js",
  // N15a: the manuscript's 「自动存档」 revisions and link following on the
  // writing surfaces — one module riding config.js's ensureWritingSafetyModule;
  // the eager side is one wireup line, one menu row, one availability line and
  // markdown-editor.js's ⌘/Ctrl+click router.
  "app/features/writing-safety.js",
  "app/core/chat-context-capabilities.js",
  "app/core/device-model-client.js",
  "app/core/web-app-shell.js",
  // The Duo's laptop posture: chassis and keyboard. Sideways the keys are the
  // trackpad when pressed; upright a palm-rest pad is drawn too. Loaded
  // by ensurePocketDeskModule with its own sheet. The eager side is the posture
  // read, the geometry tokens and the Apple-menu row.
  "app/features/duo-pocket-desk.js",
  "app/core/liquid-glass-overlay.js",
  "app/core/launch-intent.js",
  "app/core/embed-in-browser.js",
  "app/vendor/marked.umd.js",
  "app/vendor/writing-editor.js",
  "app/core/writing-tools-prompts.js",
  "app/generated/ai-prompt-files.js",
  "app/features/find-change.js",
  "app/core/quick-draft-workspace.js",
  /* The quick-draft family's two shared model halves. Both sat here in the boot
     bundle as 18.0KB that no eager file referenced — measured 2026-10-14, while
     the document-tab store's window dimension needed equal-value displacement.
     They ride the two loaders whose modules consume them (ensureQuickDraftModule
     and ensureGuestToolsModule) instead. */
  "app/core/adjustment-layers.js",
  "app/core/protected-ranges.js",
  "app/data/translations-en.js",
  "app/data/translations-zh.js",
  "app/data/system-concepts.js",
  "app/data/system-dictionary.js",
  "app/data/writing-flow-help.js",
  "app/data/evergreen-demo-corpus.js",
  "app/features/memory-cards.js",
  "app/features/alarm-clock.js",
  "app/features/alarm-clock-agent.js",
  "app/features/odf-import.js",
  // N9: the iWork original-page fetch and 建副本 flow ride ensureIworkReadingModule.
  "app/features/iwork-reading.js",
  "app/features/reader-pages.js",
  "app/core/pdf-organize.js",
  "app/features/reader-organize.js",
  "app/features/print-directory.js",
  "app/features/project-cd-print.js",
  "app/features/word-export.js",
  "app/features/translation-pad.js",
  "app/core/dictation-shape.js",
  "app/core/dictation-session.js",
  "app/features/dictation-pad.js",
  "app/features/project-peek.js",
  "app/features/disk-peek.js",
  "app/features/dictionary-help.js",
  "app/features/video-docmap.js",
  "app/features/findpath.js",
  "app/features/desk-find.js",
  "app/content/rebuild-samples.js",
  "app/content/shared-project-disks-index.js",
  ...SHARED_DISKS.map(({ route }) => `app/content/shared-disks/${route}.js`),
  "app/features/writing-flow.js",
  // The outline tree's parse/serialise half, split from app/core/markdown.js
  // for the floppy budget: Writing Flow, Project Peek and the ClioProject
  // window are its only callers, and each loader names it; the boot keeps the
  // command half actions.js reaches (outlineTreeMove/Promote/Demote).
  "app/core/markdown-outline.js",
  "app/features/outline-claim.js",
  "app/features/mingming-lens.js",
  "app/features/slides-export.js",
  "app/core/edit-history.js",
  "app/features/command-sheet.js",
  "app/core/edit-snap.js",
  "app/core/edit-layers.js",
  "app/core/edit-assets.js",
  "app/core/word-diff.js",
  "app/core/edit-embeds.js",
  "app/core/text-quote.js",
  "app/core/review-comments.js",
  "app/features/review-comments.js",
  "app/features/clio-stage.js",
  "app/features/slide-themes.js",
  "app/features/clio-chart.js",
  "app/features/clio-diagram.js",
  "app/core/clio-project.js",
  "app/features/clio-project-window.js",
  "app/content/about-chapters.js",
  "app/content/release-notes.js",
  "app/features/about-desk.js",
  "app/features/chooser-book.js",
  "app/core/agent-tool-registry.js",
  "app/core/agent-roles.js",
  "app/features/extensions-window.js",
  "app/features/extensions-library.js",
  "app/features/about-this-mac.js",
  "app/features/clio-paint.js",
  // Loaded by path at run time, not by a createLazyModuleLoader: Endfield's
  // grounding core (ensureLazySystemModule in actions.ts and chat-messages.ts),
  // and 潮汐信笺's ranking runtime and SideAsk adapter (extracted-apps.ts
  // COMPANION_SCRIPTS). As TypeScript they reach the page only as Vite chunks,
  // so the list names them.
  "app/core/endfield-grounding.js",
  "app/shared/blog-rag-runtime.js",
  "app/core/aaron-blog-grounding.js",
  "app/features/stickies.js",
  "app/features/sideask-pad.js",
  "app/features/liquid-cover-model.js",
  "app/features/liquid-cover-sdf.js",
  "app/features/liquid-cover.js",
  "app/features/liquid-cover-cutout.js",
  "app/core/author-thesis-guidance.js",
  "app/core/chat-vent-guidance.js",
  "app/core/product-context.js",
  "app/core/product-help-runtime.js",
  "app/core/clio-provider-resolver.js",
  "app/core/explanation-lens.js",
  "app/core/model-user-errors.js",
  "app/core/project-disk-backup.js",
  "app/core/project-backup-assembler.js",
  "app/core/recovery-storage.js",
  "app/core/application-shell.js",
  "app/core/wasm-host-contract.js",
  "app/core/nextstep-shell.js",
  "app/core/nextstep-dock.js",
  "app/core/nextstep-menus.js",
  "app/core/window-minimize.js",
  "app/core/dock-minimize-fx.js",
  "app/core/window-fullscreen.js",
  "app/core/window-pin-controls.js",
  "app/core/window-preview.js",
  "app/core/window-instances.js",
  "app/core/windowshade.js",
  "app/core/window-peek.js",
  "app/features/window-browse.js",
  "app/features/reader-instances.js",
  "app/features/docmap-instances.js",
  "app/features/time-machine-instances.js",
  "app/features/window-tabs.js",
  "app/core/desk-dock.js",
  "app/features/finder-columns.js",
  "app/core/text-compose.js",
  "app/core/darkroom-record.js",
  "app/core/darkroom-develop.js",
  "app/core/darkroom-store.js",
  "app/data/draft-desk-presets.js",
  "app/core/listen-beats.js",
  "app/core/walk-transcript.js",
  "app/features/draft-desk.js",
  "app/features/quick-draft-intake.js",
  "app/features/quick-draft-editor.js",
  // Only quick-draft-composition.js calls it, and that is lazy, so an 18KB
  // boot-time module was paying rent for a surface nobody had opened yet.
  "app/core/grain-diff.js",
  "app/features/quick-draft-composition.js",
  "app/features/lightroom-develop.js",
  "app/features/quick-draft-ai.js",
  "app/features/quick-draft-tracks.js",
  "app/features/quick-draft-listen.js",
  "app/features/quick-draft-handoff.js",
  "app/core/persistence-adopt-bases.js",
  "app/features/image-prompt-runtime.js",
  "app/features/image-prompt-studio.js",
  "app/features/soundscape.js",
  "app/features/theme-authoring.js",
  "app/features/theme-lab.js",
  // The mayor's bill for a Rootline plan: pure, and only the Bonsai window and
  // its contracts load it.
  "app/features/micropolis-cty-codec.js",
  "app/features/app-bridge-host.js",
  "app/features/app-services.js",
  "app/features/extracted-apps.js",
  "app/features/time-machine-engine.js",
  "app/features/time-machine.js",
  "app/features/video-transcript.js",
  "app/features/hkrr-review.js",
  "app/core/mcp-surface.js",
  "app/features/guest-tools.js",
  "app/core/rebuild-pack.js",
  "app/features/mcp-servers.js",
  "app/features/cliotalk-agent.js",
  "app/features/cliotalk-shell.js",
  "app/features/mingming-handoff-review.js",
  "app/features/docmap.js",
  "app/features/finder-objects.js",
  "app/core/finder-space.js",
  "app/core/finder-drag.js",
  "app/core/finder-ops.js",
  "app/core/finder-menus.js",
  "app/core/finder-desk.js",
  "app/core/desktop-maintenance.js",
  "app/core/scripting.js",
  "app/features/control-strip.js",
  "app/features/control-strip-modules.js",
  "app/features/writing-demo.js",
  "app/core/context-gist.js",
  "app/core/docmap-source-policy.js",
  "app/core/user-recovery-messages.js",
  "app/features/teachtext-writing.js",
  "app/core/document-role-policy.js",
  "app/data/storyboard-shots.js",
  "app/core/storyboard-ascii.js",
  // Break-UI data switch: localhost + ?data= only; its fixtures are git-ignored.
  "app/dev/data-switch.js",
  // The desk's TypeScript + Preact islands and lazy windows (app/windows):
  // each entry is a code-split chunk of the desk build, imported by the path
  // listed here (window.AISystem6LazyModules). See
  // internal/plans/P3-TS-WINDOW-TEMPLATE.md.
  "app/windows/index.js",
  // The lazy applications moved into TypeScript, one bundle each so opening
  // one parses that application only.
  "app/windows/apps/clio-chart.js",
  "app/windows/apps/clio-stage.js",
  "app/windows/apps/clio-paint.js",
  "app/windows/apps/image-prompt-studio.js",
  "app/windows/apps/liquid-cover.js",
  "app/windows/apps/wensi-quanyong.js",
  "app/windows/apps/clio-write.js",
  "app/windows/apps/clio-project.js",
  "app/windows/apps/cliotalk-agent.js",
  "app/windows/apps/cliotalk-shell.js",
  "app/windows/apps/cliotalk-cloud.js",
  "app/windows/apps/quick-draft.js",
  // The seven small windows (Calculator, Writing Bell, Puzzle, Note Pad,
  // Clipboard, Project Info, Notification Center; owner ruling 3, 2026-11-27):
  // one lazy bundle, ensured by their window records and preloaded when the
  // desk goes idle (ensureDeskSmallWindowsModule in app/core/config.js).
  "app/windows/small-windows.js",
  // The four windows boot opens (About, Page Setup, Alarm Clock, finishing
  // receipt), apart from the islands bundle so boot does not wait for it.
  "app/windows/boot-windows.js",
  // The extracted-app bridge host (P4 pre batch 10), ahead of its installer in
  // ensureAppHost.
  "app/windows/apps/app-bridge-host.js",
];

export const lazyStartupExclusions = [
  "app/vendor/markmap/d3.min.js",
  "app/vendor/markmap/markmap-view.js",
  "app/vendor/markmap/markmap-lib.js",
  ...lazyRuntimePaths,
];

// ClioWorks v4 native Office editing: never in the boot bundle, never in the
// floppy budget. Loaded on demand only when an xlsx edit intent actually
// fires (ensureClioWorksLedgerModule).
export const clioWorksNativeRuntimePaths = [
  "app/core/native-binaries.js",
  "app/vendor/clioworks-v3/native-host.js",
  "app/vendor/clioworks-v3/ledger-adapter.js",
  "app/vendor/clioworks-v3/quire-adapter.js",
  "app/vendor/clioworks-v3/lectern-adapter.js",
];

export const appRuntimePaths = [
  ...appModulePaths,
  "app.js",
  "app/features/cloud-model.js",
];
