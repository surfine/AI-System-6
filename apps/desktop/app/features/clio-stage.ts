// @ts-check
// Lazy feature module: the ClioStage window's installer.
//
// The window and its deck model are TypeScript now:
// apps/desktop/app/windows/windows/clio-stage/ (model.ts: the Marp slides.md
// grammar — frontmatter, fence-aware slide splitting, per-slide directives, the
// renderable body and titles; window.ts: the stage, the page rail, in-place page
// editing, the show and presenter console, the page overview, print/export,
// embeds, one-line edits and the runtime commands), in its own lazy bundle
// (app/windows/apps/clio-stage.js).
// window.AISystem6LazyLoader.ensureClioStageModule() brings that bundle in before this module, and
// this module installs the window when it loads (template §2), so
// AISystem6ClioStage appears exactly when it did before the move.
//
// Contract: tests/features/clio-stage.test.mjs

{
  const deskApps = window.AISystem6DeskApps;
  if (deskApps && 'installClioStageWindow' in deskApps && typeof deskApps.installClioStageWindow === 'function') {
    deskApps.installClioStageWindow();
  }
}

// The functions other classic scripts and contracts call by name (the audit
// panel, Finder's deck preview and the feature contracts), published again at
// install; see installClioStageWindow.
