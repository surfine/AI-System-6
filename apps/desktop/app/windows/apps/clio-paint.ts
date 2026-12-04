// ClioPaint's lazy bundle: app/windows/apps/clio-paint.js. Its lazy loader
// (app/core/config.js) brings it in first and app/features/clio-paint.js installs the
// window when it loads, at the slot the classic file ran in (template §2).
// Loading this bundle only offers the installer; it runs nothing else.
import { installClioPaintModule } from "../windows/clio-paint/window.ts";
import { offerDeskApps } from "./registry.ts";

offerDeskApps({ installClioPaintModule });
