// One booted desk for Time Machine's contracts: the desk boots, the window's
// module loads through its own lazy loader (which brings the islands bundle
// first), and the window is attached to its shell markup. Tests drive the
// installed names and the window's own DOM.
import { createAppBoot } from "./app-boot.mjs";

export async function createTimeMachineVm({ beforeLoad = "" } = {}) {
  const vmw = await createAppBoot({ stubbableExports: true });
  await vmw.settleBoot();
  if (beforeLoad) vmw.run(beforeLoad);
  await vmw.run("AISystem6LazyLoader.ensureTimeMachineModule()");
  await vmw.waitFor(() => vmw.run("typeof window.AISystem6TimeMachine === 'object'"));
  vmw.run("window.AISystem6TimeMachine.attach()");
  return vmw;
}
