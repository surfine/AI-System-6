// the ClioTalk agent's lazy bundle: app/windows/apps/cliotalk-agent.js. Its lazy loader
// (app/core/config.js) brings it in first and app/features/cliotalk-agent.js installs the
// window when it loads, at the slot the classic file ran in (template §2).
// Loading this bundle only offers the installer; it runs nothing else.
import { installClioTalkAgentModule } from "../windows/cliotalk/window.ts";
import { offerDeskApps } from "./registry.ts";

offerDeskApps({ installClioTalkAgentModule });
