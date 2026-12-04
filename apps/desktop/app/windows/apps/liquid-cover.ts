// Cover Glass's lazy bundle: app/windows/apps/liquid-cover.js. Its lazy loader
// (app/core/config.js) brings it in first and app/features/liquid-cover.js installs the
// window when it loads, at the slot the classic file ran in (template §2).
// Loading this bundle only offers the installer; it runs nothing else.
import { installLiquidCoverModule } from "../windows/liquid-cover/window.ts";
import { offerDeskApps } from "./registry.ts";

offerDeskApps({ installLiquidCoverModule });
