// The web as the route cases see it: one local HTTP server that plays every upstream host the
// shared routes call (model providers, search engines, map APIs, archives). In test mode the
// native bridge (NativeCapabilityBridge, Debug only; the Node harness's fake bridge alike) sends
// https://<host>/<path> to http://127.0.0.1:<port>/__host/<host>/<path>.
//
// Upstream modules: platform/ios/AISystem6Shell/RouteTests/upstreams/*.mjs, each
//   export default { "<host>": async (request) => ({ status, headers, body | chunks, delayMs }) }
// where request = { method, path, query, headers, body (Buffer), json() }. A `chunks` answer is
// streamed one chunk at a time (server-sent events). Unknown hosts answer 599 so a case that
// reaches the real web by mistake fails loudly.
//
// Control host "fixtures.test": GET /log?host=h  -> requests seen (newest last)
//                               POST /reset      -> clears the log and per-host state
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "../..");
const upstreamDir = path.join(root, "platform/ios/AISystem6Shell/RouteTests/upstreams");

export async function loadUpstreams() {
  const hosts = {};
  for (const file of fs.readdirSync(upstreamDir).filter((f) => f.endsWith(".mjs")).sort()) {
    const mod = await import(pathToFileURL(path.join(upstreamDir, file)).href);
    for (const [host, handler] of Object.entries(mod.default)) {
      if (hosts[host]) throw new Error(`upstream ${host} defined twice (${file})`);
      hosts[host] = handler;
    }
  }
  return hosts;
}

export async function startUpstreams({ port = 0, quiet = true } = {}) {
  const hosts = await loadUpstreams();
  const log = [];
  const state = { values: new Map() };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const url = new URL(req.url, "http://127.0.0.1");
    const match = /^\/__host\/([^/]+)(\/.*)?$/.exec(url.pathname);
    if (!match) { res.writeHead(400).end("not a remapped request"); return; }
    const host = decodeURIComponent(match[1]);
    const upstreamPath = match[2] || "/";
    const request = {
      host, method: req.method, path: upstreamPath, query: Object.fromEntries(url.searchParams), search: url.search,
      headers: req.headers, body, text: () => body.toString("utf8"), json: () => JSON.parse(body.toString("utf8") || "null"), state,
    };
    if (host === "fixtures.test") {
      if (upstreamPath === "/log") {
        const want = url.searchParams.get("host");
        const seen = log.filter((r) => !want || r.host === want);
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(seen));
      } else if (upstreamPath === "/reset" && req.method === "POST") {
        log.length = 0; state.values.clear();
        res.writeHead(200, { "content-type": "application/json" }).end("{\"ok\":true}");
      } else res.writeHead(404).end();
      return;
    }
    log.push({ host, method: req.method, path: upstreamPath, search: url.search, headers: req.headers, body: body.toString("utf8").slice(0, 20000) });
    const handler = hosts[host];
    if (!handler) {
      if (!quiet) console.error(`[upstreams] no fixture for ${host}${upstreamPath}`);
      res.writeHead(599, { "content-type": "application/json" }).end(JSON.stringify({ error: `no fixture for ${host}` }));
      return;
    }
    try {
      const answer = (await handler(request)) || { status: 404, body: "" };
      if (answer.delayMs) await new Promise((r) => setTimeout(r, answer.delayMs));
      const headers = { ...(answer.headers || {}) };
      const payload = answer.json !== undefined ? JSON.stringify(answer.json) : answer.body;
      if (answer.json !== undefined && !Object.keys(headers).some((h) => h.toLowerCase() === "content-type")) headers["content-type"] = "application/json";
      res.writeHead(answer.status || 200, headers);
      if (answer.chunks) {
        for (const chunk of answer.chunks) {
          res.write(chunk);
          await new Promise((r) => setTimeout(r, answer.chunkDelayMs ?? 5));
        }
        res.end();
      } else res.end(payload == null ? "" : payload);
    } catch (error) {
      res.writeHead(598, { "content-type": "text/plain" }).end(String(error && error.stack || error));
    }
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return { port: server.address().port, log, close: () => new Promise((r) => server.close(r)), server };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2] || 0);
  const up = await startUpstreams({ port, quiet: false });
  console.log(JSON.stringify({ ready: true, port: up.port }));
}
