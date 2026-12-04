// ClioTalk's 代理 restore belongs to the agent module's load, not the islands
// bundle's. The classic cliotalk-agent.js restored the writer's stored mode
// when ensureClioTalkAgentModule reached it. The agent's code now arrives in a
// bundle (app/windows/apps/cliotalk-agent.js, and before the per-application
// split in the shared islands bundle Outline and the rest load); a restore when
// a bundle is evaluated asks for capabilities, finds no engine on a desk the
// writer has not opened ClioTalk on yet, rewrites the stored mode to 对话 and
// sets a status line before the agent's strings are merged.

import { createAppBoot } from "../helpers/app-boot.mjs";
import { createFeatureTest } from "../helpers/feature-test-harness.mjs";

const test = createFeatureTest("cliotalk-agent-restore-timing");
const MODE_KEY = "ai-system6-cliotalk-mode";
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const agentVm = await createAppBoot();
let asked = 0;
agentVm.context.AISystem6PublicAccess = { getCapabilities: () => { asked += 1; return Promise.resolve({ features: {} }); } };
agentVm.context.localStorage.setItem(MODE_KEY, "agent");
await agentVm.run('window.AISystem6LazyModules["app/windows/apps/cliotalk-agent.js"]()');
await tick();
await tick();
test.assert(
  agentVm.context.localStorage.getItem(MODE_KEY) === "agent" && !agentVm.context.AISystem6ClioTalkAgent,
  `loading the agent's bundle alone leaves the stored 代理 mode as it was (it reads ${agentVm.context.localStorage.getItem(MODE_KEY)})`,
);

const before = asked;
agentVm.context.AISystem6DeskApps.installClioTalkAgentModule();
await tick();
await tick();
test.assert(
  asked === before + 1 && !!agentVm.context.AISystem6ClioTalkAgent,
  `installing the agent module is what restores 代理: it asks for capabilities once (${asked - before})`,
);
test.assert(
  agentVm.context.localStorage.getItem(MODE_KEY) === "chat",
  "and with no engine on this desk the restore falls back to 对话, as the classic module did",
);

test.finish();
