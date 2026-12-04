// Image Prompt Studio's lazy bundle: app/windows/apps/image-prompt-studio.js.
// Its lazy loader (app/core/config.js) brings it in first and
// app/features/image-prompt-studio.js installs the window when it loads, at the
// slot the classic file ran in (template §2). Loading this bundle only offers
// the installer; it runs nothing else.
import { installImagePromptStudioModule } from "../windows/image-prompt-studio/window.ts";
import { offerDeskApps } from "./registry.ts";

offerDeskApps({ installImagePromptStudioModule });
