// One booted desk for the Searcher window's contracts: the desk really boots,
// the window arrives through its own lazy loader (app/windows/index.js
// first, then features/findpath.js), and the tests drive the installed names.
import { createAppBoot } from "./app-boot.mjs";

export async function createFindPathVm() {
  const vmw = await createAppBoot({ stubbableExports: true });
  await vmw.settleBoot();
  await vmw.run("AISystem6LazyLoader.ensureFindPathModule()");
  await vmw.waitFor(() => vmw.run("typeof renderFindPathResults === 'function'"));
  return vmw;
}

/** Seed the desk's own result list, selection and provider, then render. */
export function seedResults(vmw, results, { searched = true, selected = null, provider = "auto" } = {}) {
  vmw.run(`
    searchProviderInput.value = ${JSON.stringify(provider)};
    findPathResults.length = 0;
    findPathResults.push(...${JSON.stringify(results)});
    findPathHasSearched = ${searched ? "true" : "false"};
    selectedFindPathIndex = ${selected === null ? "null" : String(selected)};
  `);
  vmw.run("renderFindPathResults()");
}

/** Install the fake page services the online-answer tests need. */
export function stubSearchServices(vmw) {
  vmw.run(`
    window.__searchCalls = [];
    window.AISystem6Capabilities = {
      ...window.AISystem6Capabilities,
      requestService: async (path, init) => {
        window.__searchCalls.push([path, init]);
        return {
          ok: true,
          text: async () => "",
          json: async () => ({ actualProvider: "deepseek", results: [{ title: "S1", url: "https://s.test/1", snippet: "sn", site: "s.test" }] }),
        };
      },
    };
    window.__realStream = readWebSearchStream;
    window.__realFields = cloudCredentialTransportFields;
    window.__realShowBalloon = showBalloonHelp;
  `);
}
