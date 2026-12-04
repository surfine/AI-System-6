// GET /go/:route — short standalone-launch links (1.0.52).
//
// Keep this route table in sync with:
// - apps/desktop/app/core/launch-intent.js  (client ?launch= allowlist)
// - functions/go/[route].js                 (Cloudflare Pages short links)



import type { IncomingMessage, ServerResponse } from "node:http";
import * as userAppsModule from "../lib/user-apps.ts";
import * as appsModule from "./apps.ts";
const LAUNCH_ROUTES = new Map([
  ["endfield-terminal", "open-endfield-terminal"],
  ["bonsai-city", "open-bonsai-city"],
  ["micropolis", "open-micropolis"],
  ["openttd", "open-openttd"],
  ["doom", "open-doom"],
  ["time-machine", "open-time-machine"],
  ["liquid-cover", "open-liquid-cover"],
  ["cmf-studio", "open-cmf-studio"],
  ["one-more-tune", "open-one-more-tune"],
  ["disks", "open-demo-disks-latest"],
  ["dtk", "open-shared-disk-dtk"],
  ["ipad1", "open-shared-disk-ipad1"],
  ["m5ipad", "open-shared-disk-m5ipad"],
  ["iphone17e", "open-shared-disk-iphone17e"],
  ["bongo", "open-shared-disk-bongo"],
  ["glass", "open-shared-disk-glass"],
  ["ipad97", "open-shared-disk-ipad97"],
  ["airbattery", "open-shared-disk-airbattery"],
  ["pm17", "open-shared-disk-pm17"],
  ["sympathy", "open-shared-disk-sympathy"],
  ["ceramic", "open-shared-disk-ceramic"],
  ["macpro19", "open-shared-disk-macpro19"],
  ["pocket", "open-shared-disk-pocket"],
  ["iphone6sp", "open-shared-disk-iphone6sp"],
  ["sleeve", "open-shared-disk-sleeve"],
  ["pm12", "open-shared-disk-pm12"],
  ["pm11", "open-shared-disk-pm11"],
  ["m5mba", "open-shared-disk-m5mba"],
  ["mbneo", "open-shared-disk-mbneo"],
  ["mini7", "open-shared-disk-mini7"],
  ["mkb", "open-shared-disk-mkb"],
  ["sd", "open-shared-disk-sd"],
  ["ios19", "open-shared-disk-ios19"],
  ["ipada4", "open-shared-disk-ipada4"],
  ["ip16p", "open-shared-disk-ip16p"],
  ["mgscrap", "open-shared-disk-mgscrap"],
  ["t2nic", "open-shared-disk-t2nic"],
  ["airtrans", "open-shared-disk-airtrans"],
  ["ip4sdemo", "open-shared-disk-ip4sdemo"],
  ["airact", "open-shared-disk-airact"],
  ["touch2", "open-shared-disk-touch2"],
  ["noport", "open-shared-disk-noport"],
  ["cdma4", "open-shared-disk-cdma4"],
  ["iphone17", "open-shared-disk-iphone17"],
  ["windowshade", "open-shared-disk-windowshade"],
  ["ipadpro18", "open-shared-disk-ipadpro18"],
  ["aaron-blog", "open-aaron-blog"],
]);

// 潮汐信笺 links from aaronlau.me name a post, a block and whether to ask
// about it; those three (and only those, in their own shapes) ride along.
function blogParams(route: string, searchParams: URLSearchParams) {
  if (route !== "aaron-blog") return "";
  const post = String(searchParams.get("post") || "").toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,119}$/.test(post)) return "";
  const para = String(searchParams.get("p") || "");
  return `&post=${post}${/^\d{1,4}$/.test(para) ? `&p=${para}` : ""}${searchParams.get("ask") === "1" ? "&ask=1" : ""}`;
}

// An id with no row above may be one of the writer's installed apps or one
// the catalogue offers: the desk then opens Get More on it (it gets the app,
// asks for the writer's approval and opens it). The catalogue is read at most
// once every five minutes; an id in neither place is still a 404.
const APP_ID = /^[a-z][a-z0-9-]{1,40}$/;
const CATALOG_TTL_MS = 5 * 60 * 1000;
let catalogIds = { at: 0, ids: new Set<string>() };

async function knownApp(route: string) {
  if (!APP_ID.test(route)) return false;
  const { isUserApp } = userAppsModule;
  if (isUserApp(route)) return true;
  if (Date.now() - catalogIds.at > CATALOG_TTL_MS) {
    try {
      const catalog = await appsModule.fetchCatalog();
      catalogIds = { at: Date.now(), ids: new Set(catalog.apps.filter((app) => app?.builtIn === false).map((app) => String(app?.id))) };
    } catch {
      catalogIds = { at: Date.now(), ids: new Set<string>() };
    }
  }
  return catalogIds.ids.has(route);
}

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {import("node:http").ServerResponse} res
 */
async function handleGoRedirect(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(String(req.url), "http://localhost");
  const match = url.pathname.match(/^\/go\/([a-z0-9-]+)\/?$/i);
  const route = match ? (match[1] ?? "").toLowerCase() : "";
  if (!LAUNCH_ROUTES.has(route) && !(await knownApp(route))) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const mode = url.searchParams.get("mode") === "fullscreen" ? "&mode=fullscreen" : "";
  res.writeHead(302, { Location: `/?launch=${encodeURIComponent(route)}${mode}${blogParams(route, url.searchParams)}` });
  res.end();
}

export { handleGoRedirect, LAUNCH_ROUTES };
