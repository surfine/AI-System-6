// The App Bridge host's lazy bundle: app/windows/apps/app-bridge-host.js. The
// extracted-app loader (ensureAppHost, app/core/config.js) brings it in first
// and app/features/app-bridge-host.js installs the host when it loads, at the
// slot the classic file ran in (template §2), so AISystem6AppBridgeHost
// appears exactly when it did before the move. Loading this bundle only
// offers the installer; it runs nothing else.
import { installAppBridgeHost } from "../windows/app-bridge-host/host.ts";
import { offerDeskApps } from "./registry.ts";

offerDeskApps({ installAppBridgeHost });
