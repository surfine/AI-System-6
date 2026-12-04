// ClioProject's lazy bundle: app/windows/apps/clio-project.js. Its lazy loader
// (app/core/config.js) brings it in first and app/features/clio-project-window.js installs the
// window when it loads, at the slot the classic file ran in (template §2).
// Loading this bundle only offers the installer; it runs nothing else.
import { installClioProjectWindowModule } from "../windows/clio-project/window.ts";
import { offerDeskApps } from "./registry.ts";

offerDeskApps({ installClioProjectWindowModule });
