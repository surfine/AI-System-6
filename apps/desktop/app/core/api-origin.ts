// The apiOrigin port (P4 pre-B): one request shape for the three shells.
//
// Desktop talks to the local HTTP server, so the port fetches the same origin.
// iOS/iPadOS has no local server: the shell injects the in-process server (the
// same pure JS route handlers, platform/ios/AISystem6Shell/Routes) before the
// desk's scripts run, as window.AISystem6InProcessRoutes, and the port hands
// every request to it, without HTTP. Remote is only for routes that need the
// network (AI, archive).
//
// Two calls, one routing rule:
//   fetch(input, init)  -> Response, the drop-in for `fetch("/api/...")`. On
//                          "http" it IS window.fetch(input, init), unchanged.
//   request(path, opts) -> { ok, status, data }, decoded.
//
// The shell declares which kind through `window.AISystem6Shell.apiOriginKind`;
// the port never sniffs the platform. Without the injected server an
// in-process request fails as `no-in-process-route` (404) instead of quietly
// falling back to HTTP, so a missing route is a missing route. The injected
// server routes by METHOD + PATH, as apps/server/server/router.js does, and
// passes another origin's URL to window.fetch.
//
// Kept small on purpose: this file rides the floppy budget, the in-process
// server does not (only the iOS shell injects it).

window.AISystem6ApiOrigin = (() => {
  "use strict";

  // What the shells inject before the desk runs: read as unknown, narrowed here.
  type InjectedWindow = Window & {
    AISystem6Shell?: unknown;
    AISystem6ApiBaseUrl?: unknown;
    AISystem6InProcessRoutes?: { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>; };
  };
  const shell = (window as InjectedWindow).AISystem6Shell && typeof (window as InjectedWindow).AISystem6Shell === "object"
    ? ((window as InjectedWindow).AISystem6Shell as { apiOriginKind?: unknown; })
    : null;
  const kind = shell && typeof shell.apiOriginKind === "string" ? shell.apiOriginKind : "http";

  const remoteBase = () => (typeof (window as InjectedWindow).AISystem6ApiBaseUrl === "string" ? (window as InjectedWindow).AISystem6ApiBaseUrl as string : "");

  const decode = (response: Response): Promise<unknown> => {
    const type = response && response.headers && typeof response.headers.get === "function"
      ? String(response.headers.get("content-type") || "")
      : "";
    return /json/i.test(type) ? response.json() : response.text();
  };

  const fetchVia = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (kind !== "in-process") return window.fetch(input, init);
    const routes = (window as InjectedWindow).AISystem6InProcessRoutes;
    if (routes) return routes.fetch(input, init);
    return new Response('{"error":"no-in-process-route"}', { status: 404, headers: { "Content-Type": "application/json" } });
  };

  const request = async (path: string, options: RequestInit = {}) => {
    const url = `${kind === "remote" ? remoteBase() : ""}${path}`;
    const response = await fetchVia(url, kind === "in-process" ? options : {
      ...options,
      credentials: kind === "remote" ? "include" : "same-origin",
    });
    const data = await decode(response);
    return { ok: Boolean(response && response.ok), status: Number(response && response.status) || 0, data };
  };

  return Object.freeze({ kind, fetch: fetchVia, request });
})();
