// 文思泉涌's lazy bundle: app/windows/apps/wensi-quanyong.js. Its lazy loader
// (app/core/config.js) brings it in first and app/features/wensi-quanyong.js installs the
// window when it loads, at the slot the classic file ran in (template §2).
// Loading this bundle only offers the installer; it runs nothing else.
import { installWensiQuanyongModule } from "../windows/wensi-quanyong/window.ts";
import { offerDeskApps } from "./registry.ts";

offerDeskApps({ installWensiQuanyongModule });
