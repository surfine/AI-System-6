// The apiOrigin port's contract: the shell picks one of three adapters, and
// each keeps its own rule — the desktop fetches the same origin (its `fetch` is
// window.fetch itself, so moving a caller onto the port changes nothing there),
// iOS dispatches to the in-process server the shell injected (never HTTP), and
// remote joins the base URL with credentials. A missing in-process route is a
// 404, not a silent fetch. Routing is METHOD + PATH.

import vm from "node:vm";
import { createFeatureTest, read } from "../helpers/feature-test-harness.mjs";
import { createAppBootVm } from "../helpers/app-boot-vm.mjs";

const test = createFeatureTest("api-origin");

const portWith = (shell, { base = "", fetchStub, routes } = {}) => {
  const runtime = createAppBootVm();
  const w = runtime.context.window;
  Object.assign(runtime.context, { Request, Response, Headers, URL, Blob, FormData, URLSearchParams });
  w.location.href = "ais6://desk/index.html";
  w.AISystem6Shell = shell;
  w.AISystem6ApiBaseUrl = base;
  if (fetchStub) w.fetch = fetchStub;
  if (routes) w.AISystem6InProcessRoutes = routes;
  delete w.AISystem6ApiOrigin;
  vm.runInContext(read("app/core/api-origin.js"), runtime.context);
  return w.AISystem6ApiOrigin;
};

// The boot vm's own timers may probe LM Studio on 127.0.0.1; only same-origin calls count here.
const ownCalls = (calls) => calls.filter((c) => !/^http:\/\/127\.0\.0\.1/.test(String(Array.isArray(c) ? c[0] : c)));

const jsonResponse = (payload, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => "application/json" },
  json: async () => payload,
  text: async () => JSON.stringify(payload),
});

{
  const calls = [];
  const port = portWith({ platform: "web", apiOriginKind: "http" }, {
    fetchStub: async (url, init) => { calls.push([url, init]); return jsonResponse({ ok: true }); },
  });
  const result = await port.request("/api/health");
  test.assert(port.kind === "http" && result.ok === true && result.status === 200
    && result.data && result.data.ok === true && calls.length === 1
    && calls[0][0] === "/api/health" && calls[0][1].credentials === "same-origin",
    "the desktop adapter fetches its own origin and decodes JSON");
}
{
  const calls = [];
  const answer = jsonResponse({ streamed: false });
  const port = portWith({ platform: "mac", apiOriginKind: "http" }, {
    fetchStub: async (url, init) => { calls.push([url, init]); return answer; },
  });
  const init = { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } };
  const response = await port.fetch("/api/cloud/chat", init);
  test.assert(response === answer && calls.length === 1 && calls[0][0] === "/api/cloud/chat" && calls[0][1] === init,
    "on the desktop the port's fetch is window.fetch with the caller's own arguments, untouched");
}
{
  const calls = [];
  const seen = [];
  const answer = new Response(JSON.stringify({ routed: true }), { status: 201, headers: { "Content-Type": "application/json" } });
  const port = portWith({ platform: "ios", apiOriginKind: "in-process" }, {
    fetchStub: async (url) => { calls.push(url); return jsonResponse({}); },
    routes: { async fetch(input, init) { seen.push([input, init]); return answer.clone(); } },
  });
  const init = { method: "POST", body: '{"op":"get"}', headers: { "Content-Type": "application/json" } };
  const response = await port.fetch("/api/storage/op?x=1", init);
  const decoded = await port.request("/api/search?q=a", { method: "GET" });
  test.assert(port.kind === "in-process" && response.status === 201 && (await response.json()).routed === true
    && ownCalls(calls).length === 0 && seen[0][0] === "/api/storage/op?x=1" && seen[0][1] === init,
    "on iOS the port hands the caller's own request to the injected in-process server and returns its Response, never HTTP");
  test.assert(decoded.ok === true && decoded.status === 201 && decoded.data.routed === true
    && seen[1][0] === "/api/search?q=a" && seen[1][1].method === "GET" && seen[1][1].credentials === undefined,
    "in-process request() decodes the injected server's answer");
}
{
  const calls = [];
  const port = portWith({ platform: "ios", apiOriginKind: "in-process" }, {
    fetchStub: async (url) => { calls.push(url); return jsonResponse({}); },
  });
  const response = await port.fetch("/api/cloud/chat", { method: "POST", body: "{}" });
  test.assert(response.status === 404 && (await response.json()).error === "no-in-process-route" && ownCalls(calls).length === 0,
    "without the injected server an in-process fetch is a 404, never HTTP");
}
{
  const calls = [];
  const port = portWith({ platform: "web", apiOriginKind: "remote" }, {
    base: "https://api.example",
    fetchStub: async (url, init) => { calls.push([url, init]); return jsonResponse({ ok: true }); },
  });
  await port.request("/api/health");
  test.assert(calls.length === 1 && calls[0][0] === "https://api.example/api/health"
    && calls[0][1].credentials === "include",
    "the remote adapter joins the base URL and sends credentials");
}

test.finish();
