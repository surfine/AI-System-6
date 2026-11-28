// The real desk, booted, with ClioTalk's agent module loaded through the shipped lazy loader
// (islands bundle, agent bundle, classic installer) and its 代理 mode switched on. Contracts drive
// the bar, the composer and the run stream and read what the writer sees (the DOM) and what the
// page sends to the engine route.
//
// What stands in is the engine side of two services and the capability answer: the page reaches
// the engine's local API through AISystem6Capabilities.requestService("agent.harness", {path, init})
// and the web's cloud sandbox through requestService("agent.cloud", {op, runId, body}) (the desk's
// own capability registry provides both; this file replaces that method with a recorder that
// answers the routes the windows call), and AISystem6PublicAccess.getCapabilities answers which
// engine the desk is served (the server's /api/public/capabilities). Nothing is added to the page
// world that it lacks.
import { createAppBootVm } from "./app-boot-vm.mjs";

export const json = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body, body: null });

export const sse = (events) => {
  const text = events.map((event) => (typeof event === "string" ? event : `id: ${event.seq}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)).join("");
  let sent = false;
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => ({}),
    body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { value: new TextEncoder().encode(text), done: false })), cancel() {} }) },
  };
};

/**
 * `features` is the capability answer (default: the Mac's engine host). `local` seeds the page's
 * localStorage before anything loads (the 代理 mode key is read when the module loads). `cloud`
 * answers requestService("agent.cloud", input): a function of the input returning a response, or
 * a plain body that is sent as JSON; without it the sandbox says it is unavailable.
 * `harness` (a function of the call) answers an agent.harness path the defaults do not cover;
 * returning undefined falls through to the defaults.
 */
export async function bootClioTalkAgentDesk({ events = [], project = { id: "p1", name: "Column" }, runPayload = {}, session = {}, start = true, overrides = {}, routes = {}, features = { agent_harness: true }, local = {}, cloud = null, harness = null } = {}) {
  // sessionStorage is the page's own per-tab store (a reload keeps it); the boot VM's is a no-op,
  // so this one is a Map with the same getItem/setItem/removeItem.
  const store = new Map(Object.entries(session));
  const sessionStorage = { getItem: (key) => (store.has(key) ? store.get(key) : null), setItem: (key, value) => store.set(key, String(value)), removeItem: (key) => store.delete(key) };
  const vm = createAppBootVm({ sessionStorage, ...overrides });
  for (const [key, value] of Object.entries(local)) vm.storageMap.set(key, String(value));
  await vm.settleBoot();
  // <dialog>.showModal()/close() are the browser's own; the shim's elements lack them, so each
  // dialog the window builds gets the same open/close contract (it only flips `open`).
  const createElement = vm.document.createElement;
  vm.document.createElement = (tag) => {
    const el = createElement(tag);
    if (String(tag).toLowerCase() === "dialog") {
      el.showModal = () => { el.open = true; };
      el.close = () => { el.open = false; };
    }
    return el;
  };
  const calls = [];
  const state = { events, runPayload, routes, cloud, harness, features };
  const handler = (name, input) => {
    if (name === "agent.cloud") {
      const call = { name, op: input.op, runId: input.runId, body: input.body ?? null };
      calls.push(call);
      if (typeof state.cloud === "function") {
        const answer = state.cloud(input);
        return answer && typeof answer === "object" && "ok" in answer ? answer : json(answer ?? {});
      }
      return json(input.op === "status" ? { available: false } : {});
    }
    const path = input.path;
    const init = input.init || {};
    const call = { name, path, method: init.method || "GET", body: init.body ? JSON.parse(init.body) : null, headers: init.headers || {} };
    calls.push(call);
    if (typeof state.harness === "function") {
      const answer = state.harness(call);
      if (answer !== undefined) return answer && typeof answer === "object" && "ok" in answer ? answer : json(answer);
    }
    if (path in state.routes) { const body = state.routes[path]; return json(typeof body === "function" ? body(call) : body); }
    if (path === "/api/agent/folders") return json({ folders: [{ id: "f1", name: "repo", available: true, level: "propose" }], engines: {}, engineAvailable: {}, engine: { installed: true } });
    if (path === "/api/agent/runs" && call.method === "GET") return json({ runs: [] });
    if (path === "/api/agent/runs" && call.method === "POST") return json({ runId: "run-1", state: "starting", ...state.runPayload }, 202);
    if (path.endsWith("/events")) return sse(typeof state.events === "function" ? state.events(path) : state.events);
    return json({ ok: true });
  };
  vm.window.AISystem6Capabilities = { ...vm.window.AISystem6Capabilities, requestService: async (name, input) => handler(name, input) };
  vm.window.AISystem6PublicAccess = { ...(vm.window.AISystem6PublicAccess || {}), getCapabilities: async () => ({ features: state.features }) };
  if (project) {
    vm.run(`
      projects.length = 0;
      projects.push(${JSON.stringify({ ...project, documentTabs: [], activeDocumentTabIds: {} })});
      activeProjectId = ${JSON.stringify(project.id)};
      isProjectMounted = true;
    `);
  }
  if (start) {
    await vm.run("window.AISystem6LazyLoader.ensureClioTalkAgentModule()");
    await vm.window.AISystem6ClioTalkAgent.setMode(true);
    await vm.settleBoot();
  }
  const agent = () => vm.window.AISystem6ClioTalkAgent;
  const bar = () => vm.document.querySelector(".clio-agent-bar");
  return {
    vm,
    calls,
    store,
    state,
    agent,
    bar,
    deskBox: () => [...(bar()?.querySelectorAll("input") || [])].find((input) => input.type === "checkbox"),
    runPosts: () => calls.filter((call) => call.path === "/api/agent/runs" && call.method === "POST"),
    settle: () => vm.settleBoot(),
    /** The shipped lazy loaders, as the page calls them (bundle, then classic installer). */
    loadAgent: () => vm.run("window.AISystem6LazyLoader.ensureClioTalkAgentModule()"),
    loadShell: () => vm.run("window.AISystem6LazyLoader.ensureClioTalkShellModule()"),
    loadCloud: () => vm.run("window.AISystem6LazyLoader.ensureAgentCloudModule()"),
    /** The desk's status line, as the writer reads it. */
    status: () => String(vm.run("statusEl.textContent")),
    /** The put-back window, once openPutBack built it. */
    putBack: () => vm.document.querySelector("dialog.agent-putback-modal"),
  };
}

/**
 * The agent module's view model, as the shipped bundle exposes it
 * (window.AISystem6ClioTalkAgent.model), on a booted desk with the module loaded and 代理 left off.
 */
export async function bootClioTalkAgentModel(options = {}) {
  const desk = await bootClioTalkAgentDesk({ start: false, ...options });
  await desk.loadAgent();
  await desk.settle();
  return { ...desk, model: desk.agent().model };
}
