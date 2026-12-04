// Quick Draft's lazy bundle: app/windows/apps/quick-draft.js. Its lazy loader
// (app/core/config.js) brings it in first and app/features/quick-draft-*.js installs the
// window when it loads, at the slot the classic file ran in (template §2).
// Loading this bundle only offers the installer; it runs nothing else.
import { installLightroomWindow } from "../windows/lightroom/window.ts";
import { installQuickDraftHandoffModule } from "../windows/quick-draft/window.ts";
import { installQuickDraftAIModule } from "../windows/quick-draft-ai/window.ts";
import { installQuickDraftCompositionModule } from "../windows/quick-draft-composition/window.ts";
import { installQuickDraftEditorModule } from "../windows/quick-draft-editor/window.ts";
import { installQuickDraftIntakeModule } from "../windows/quick-draft-intake/window.ts";
import { installQuickDraftListenModule } from "../windows/quick-draft-listen/window.ts";
import { installQuickDraftTracksModule } from "../windows/quick-draft-tracks/window.ts";
import { offerDeskApps } from "./registry.ts";

offerDeskApps({
  installLightroomWindow,
  installQuickDraftHandoffModule,
  installQuickDraftEditorModule,
  installQuickDraftAIModule,
  installQuickDraftIntakeModule,
  installQuickDraftListenModule,
  installQuickDraftCompositionModule,
  installQuickDraftTracksModule,
});
