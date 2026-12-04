// Static file handler. Serves index.html, the bundled app, raw
// stylesheets, the endfield-terminal page, and the small set of
// other asset extensions the client actually requests.
//
// The desktop product is the static root. Repository-level mounts are explicit
// exceptions for third-party reference assets and archived demo material.
//
// Behavior parity with `serveFile` from root server.js:
// - "/" maps to "/index.html".
// - path.normalize is applied before the traversal guard so
//   "/../etc/passwd" cannot escape the static root.
// - mimeTypes returns "application/octet-stream" for anything not
//   in the small allowlist.
// - .html / .js / .mjs / .css get an aggressive no-cache triple
//   (Cache-Control + Pragma + Expires).
// - Any read error -> 404 plain text "Not found".



import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import type { Stats } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";

import { send } from "./lib/http.ts";
import { desktopRoot, repoRoot, appBuild, appSourceCommit } from "./lib/build-info.ts";
import { shellOwned } from "./shell-session.ts";
import { BASE_POLICY, extractedAppFor, devOverrides } from "./lib/extracted-apps.ts";
import { isUserApp, pinnedAppPath, userAppsDir } from "./lib/user-apps.ts";
import { isPublicDeployment } from "./runtime-profile.ts";
import { shipShellHtml, injectNativeShellScript } from "./lib/shell-html.ts";

// Extracted apps are vendored under apps/desktop/apps/<id>/ and described by
// this lock; the lock is the only place their versions and policies live.
const appsLockPath = path.join(desktopRoot, "apps.lock.json");
const appDevOverrides = devOverrides(process.env, { shellOwned });

/**
 * Extension -> Content-Type. Same five entries as root. Anything
 * else falls back to application/octet-stream.
 */
const mimeTypes: Readonly<Record<string, string>> = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".dat": "application/octet-stream",
  ".gz": "application/gzip",
  ".usdz": "model/vnd.usdz+zip",
});

const exactPublicFiles = new Set([
  "index.html",
  // The application shell worker. Its scope is the path it is served from, so
  // it has to be a root file rather than live under app/.
  "sw.js",
  "app.bundle.js",
  "styles.bundle.css",
  "styles.theme-lab.css",
  "styles.draft-desk.css",
  "styles.control-strip.css",
  "styles.finder-spatial.css",
  "styles.extracted-apps.css",
  "styles.endfield-terminal.css",
  "styles.bureaucracy-meme.css",
  "styles.stickies.css",
  "styles.reader-pages.css",
  "styles.time-machine.css",
  "styles.docmap.css",
  "styles.searcher.css",
  "styles.clio-chart.css",
  "styles.clio-paint.css",
  "styles.one-more-tune.css", "styles.one-more-take.css", "styles.aaron-blog.css", "styles.wensi-quanyong.css",
  "styles.project-disks.css",
  "styles.clio-project.css", "styles.edit-kernel.css", "styles.about.css", "styles.about-this-mac.css", "styles.extensions.css", "styles.cliotalk-agent.css", "styles.cliotalk-shell.css", "styles.chooser-book.css", "styles.get-more.css",
  "styles.pocket-desk.css",
  "styles.big-sur.css",
  "styles.tiger.css",
  "styles.system-7.css",
  "styles.drawing-board.css",
  "styles.platinum.css",
  "styles.desk-dock.css",
  "styles.lion.css",
  "styles.aqua.css",
  "styles.liquid-glass.css",
  "styles.nextstep.css",
  "styles.liquid-cover.css",
  "styles.image-prompt-studio.css",
  "styles.clioworks-native.css",
  "styles.clio-stage-audit.css",
]);

// Browser dependencies use stable app-owned URLs. Development and packaged
// builds serve the installed source files through these aliases; web releases
// copy the same bytes into public/app/vendor so Nginx never exposes a general
// node_modules route.
const publicFileAliases = new Map<string, string>([
  ["app/vendor/paddle-ocr.js", "node_modules/@paddlejs-models/ocr/lib/index.js"],
  ["app/vendor/pdf.min.js", "node_modules/pdfjs-dist/legacy/build/pdf.min.mjs"],
  ["app/vendor/pdf.worker.min.js", "node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs"],
  ["app/vendor/pdfjs-wasm/jbig2.wasm", "node_modules/pdfjs-dist/wasm/jbig2.wasm"],
  ["app/vendor/pdfjs-wasm/jbig2_nowasm_fallback.js", "node_modules/pdfjs-dist/wasm/jbig2_nowasm_fallback.js"],
  ["app/vendor/pdfjs-wasm/openjpeg.wasm", "node_modules/pdfjs-dist/wasm/openjpeg.wasm"],
  ["app/vendor/pdfjs-wasm/openjpeg_nowasm_fallback.js", "node_modules/pdfjs-dist/wasm/openjpeg_nowasm_fallback.js"],
  ["app/vendor/pdfjs-wasm/qcms_bg.wasm", "node_modules/pdfjs-dist/wasm/qcms_bg.wasm"],
  // Endfield Terminal moved its background into its app tree; the old URL
  // still answers for one release (desk theme tokens and cached pages).
  ["assets/endfield-background.svg", "apps/endfield-terminal/assets/endfield-background.svg"],
]);

// pdf.js reads CJK character maps and the 14 standard fonts on demand, one
// file at a time, when a page needs them. They are never in the boot floppy.
// The novel moved from assets/mingwen/ to its pinned tree on 2026-11-11,
// DOOM and OpenTTD from assets/doom/ and assets/openttd/ on 2026-11-12, and
// Bonsai City art from assets/bonsai/ into apps/bonsai-city/assets/ with 4.5b.
// Installed service workers and cached pages still name the old URLs, so they
// answer from the new trees, framed by the trees' lock entries, for one release.
const publicDirectoryAliases: Array<readonly [string, string]> = [
  ["app/vendor/pdfjs-cmaps/", "node_modules/pdfjs-dist/cmaps/"],
  ["app/vendor/pdfjs-standard-fonts/", "node_modules/pdfjs-dist/standard_fonts/"],
  ["assets/mingwen/", "apps/plaintext/"],
  ["assets/doom/", "apps/doom/"],
  ["assets/openttd/", "apps/openttd/"],
  ["assets/bonsai/", "apps/bonsai-city/assets/"],
  ["assets/bureaucracy/", "apps/bureaucracy-meme/assets/"],
  // CMF Studio models and scenes moved into its app tree; the old URL answers for one release.
  ["assets/cmf/", "apps/cmf-studio/assets/"],
];

// `apps/` here resolves to apps/desktop/apps/, the vendored extracted apps.
// It must never be a repository prefix: under the repository root it would
// publish apps/server/.
const desktopPublicPrefixes = [
  "app/",
  // The desk's Vite chunks (app.bundle.js imports desk-<hash>.js from here;
  // lazy modules are chunks too). Built, git-ignored, content-hashed.
  "chunks/",
  "go/",
  "assets/",
  "data/",
  "apps/",
];

const repositoryPublicPrefixes = [
  "endfield-archive/public/",
];

// The browser URL stayed `/system.css-reference/` when the reference tree moved
// under `vendor/` on 2026-11-01. Installed service workers and already-cached
// pages still name that URL, so the request is mapped to the new location
// instead of rewriting every client.
const repositoryPublicAliases = new Map<string, string>([
  ["system.css-reference/", "vendor/system.css-reference/"],
]);

const repositoryPublicTargets = [...repositoryPublicAliases.values()];

function publicRelativePath(pathname: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return "";
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return "";
  const relative = decoded.replace(/^\/+/, "");
  const normalized = path.posix.normalize(relative);
  if (!normalized || normalized === "." || normalized === ".." || normalized.startsWith("../")) {
    return "";
  }
  if (normalized.split("/").some((part) => part.startsWith("."))) return "";
  if (exactPublicFiles.has(normalized)) return normalized;
  if (publicFileAliases.has(normalized)) return publicFileAliases.get(normalized)!;
  for (const [prefix, target] of publicDirectoryAliases) {
    if (normalized.startsWith(prefix) && normalized.length > prefix.length) return target + normalized.slice(prefix.length);
  }
  // A stable public URL backed by a directory that moved on disk.
  for (const [prefix, target] of repositoryPublicAliases) {
    if (normalized.startsWith(prefix) && normalized.length > prefix.length) return target + normalized.slice(prefix.length);
  }
  // /apps/<id>/ is public only for a pinned id, a host-owned tree, or an
  // installed user app; any other apps/ path (apps/server/…, an unpinned id)
  // is not a public path at all. User apps exist only on the local desk: the
  // public profile never serves the writer's folder.
  if (normalized.startsWith("apps/")) {
    if (extractedAppFor(normalized, appsLockPath)) return normalized;
    const userApp = /^apps\/([^/]+)\/./.exec(normalized);
    if (userApp && !isPublicDeployment && isUserApp(userApp[1]!)) return normalized;
    return "";
  }
  if (desktopPublicPrefixes.some((prefix) => normalized.startsWith(prefix))) return normalized;
  if (repositoryPublicPrefixes.some((prefix) => normalized.startsWith(prefix))) return normalized;
  return "";
}

function resolvePublicFile(relative: string): string {
  if (relative.startsWith("node_modules/")) return path.resolve(repoRoot, relative);
  if (relative.startsWith("endfield-archive/public/")) {
    return path.resolve(repoRoot, "internal", "archive", "endfield", "public", relative.slice("endfield-archive/public/".length));
  }
  if (repositoryPublicPrefixes.some((prefix) => relative.startsWith(prefix))) {
    return path.resolve(repoRoot, relative);
  }
  if (repositoryPublicTargets.some((prefix) => relative.startsWith(prefix))) {
    return path.resolve(repoRoot, relative);
  }
  const devApp = /^apps\/([^/]+)\/(.+)$/.exec(relative);
  // Both capture groups are required, so a match always carries them.
  const devAppId = devApp?.[1] as string;
  const devAppRest = devApp?.[2] as string;
  if (devApp && appDevOverrides.has(devAppId)) {
    const base: string = appDevOverrides.get(devAppId)!;
    const resolved = path.resolve(base, devAppRest);
    return resolved.startsWith(`${base}${path.sep}`) ? resolved : "";
  }
  // A user app is served from the writer's own folder, never the repository.
  if (devApp && !isPublicDeployment && isUserApp(devAppId)) {
    const base = path.join(userAppsDir(), devAppId);
    const resolved = path.resolve(base, devAppRest);
    return resolved.startsWith(`${base}${path.sep}`) ? resolved : "";
  }
  // An optional pinned app (ruling S17) the bundle leaves out is served from
  // the tree Get More downloaded and checked against the lock's hash. The
  // bundle's own copy wins when it is there.
  if (devApp && !isPublicDeployment && !fs.existsSync(path.join(desktopRoot, "apps", devAppId))) {
    const base = pinnedAppPath(userAppsDir(), devAppId);
    if (base && fs.existsSync(base)) {
      const resolved = path.resolve(base, devAppRest);
      return resolved.startsWith(`${base}${path.sep}`) ? resolved : "";
    }
  }
  return path.resolve(desktopRoot, relative);
}

// Every /apps/<id>/ tree runs in the desk's iframe. A pinned built-in keeps
// its lock policy; an app the writer installed through Get More is sandboxed
// on every response (so even opening /apps/<id>/ directly is an opaque
// origin) and gets CORS so its own scripts, styles, images and fetches can
// load from that opaque origin. Everything else keeps the global policy
// (frame-ancestors 'none'). Returns the framed CSP, or "" for a path that is
// not framed. publicRelativePath has already refused an unpinned or
// non-installed /apps/ id and mapped the legacy asset URLs. A user app's
// manifest can never widen the base policy.
const USER_APP_SANDBOX = "sandbox allow-scripts allow-downloads allow-forms";
const USER_APP_POLICY = `${BASE_POLICY}; ${USER_APP_SANDBOX}`;
function framedPolicy(relative: string): string {
  if (!relative.startsWith("apps/")) return "";
  const pinned = extractedAppFor(relative, appsLockPath);
  if (pinned) return pinned.csp || "";
  const userApp = /^apps\/([^/]+)\//.exec(relative);
  if (userApp && !isPublicDeployment && isUserApp(userApp[1]!)) return USER_APP_POLICY;
  return "";
}

// The Mac application replaces its payload in place while WebKit's HTTP cache
// survives the swap, and `?v=<build>` names the build stamp, not the bytes: two
// payloads can share a stamp. A shell-owned server is a loopback hop, so
// nothing is pinned there; every response revalidates against an ETag that
// carries the payload identity.
function cacheHeaders(
  relative: string,
  ext: string,
  url: URL | null | undefined,
  { pinned = true }: { pinned?: boolean } = {},
): Record<string, string> {
  const versioned = Boolean(url?.searchParams?.get("v"));
  const contentHashed = /(?:^|[.-])[a-f0-9]{8,}(?:[.-]|$)/i.test(path.basename(relative));
  if (!pinned) return { "Cache-Control": "no-cache" };
  if (versioned || contentHashed) {
    return { "Cache-Control": "public, max-age=31536000, immutable" };
  }
  if (relative === "index.html" || ext === ".html" || ext === ".js" || ext === ".mjs" || ext === ".css") {
    return { "Cache-Control": "no-cache" };
  }
  // Stable, unversioned asset/data/manifest URLs can change at the next build.
  // Revalidate them instead of keeping stale bytes for seven days.
  return { "Cache-Control": "no-cache" };
}

// The shell page goes out in its shipped form (lib/shell-html.js): the same
// bytes a release puts on disk, so a desk served from source and a released
// desk boot the same page. One transform per change of the file.
let shellPage = { key: "", body: Buffer.alloc(0) };
// The Mac shell opts into the native storage bridge by setting this env; the
// page then advertises it before app.bundle.js. Unset (browser/web) → the page
// is byte-identical to today's.
const nativeStorageBridge = Boolean(String(process.env.AISYSTEM6_NATIVE_STORAGE_ROOT || "").trim());
async function shippedShellPage(filePath: string, stat: Stats): Promise<Buffer> {
  const key = `${filePath}:${stat.size}:${stat.mtimeMs}:${nativeStorageBridge}`;
  if (shellPage.key !== key) {
    const shipped = shipShellHtml(await fsPromises.readFile(filePath, "utf8"));
    shellPage = {
      key,
      body: Buffer.from(injectNativeShellScript(shipped, nativeStorageBridge), "utf8"),
    };
  }
  return shellPage.body;
}

async function handleStatic(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url || "/", `http://${req.headers.host}`);
  // Only the root serves the shell. `/cmf-studio` served it too until
  // 2026-09-11, which opened the desk with no idea which app was asked for;
  // /go/cmf-studio is the entry, and it carries the launch in the query.
  const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
  const relative = publicRelativePath(pathname);
  if (!relative) {
    send(res, 404, "Not found", { "Content-Type": "text/plain" });
    return;
  }

  const framed = framedPolicy(relative);
  const filePath = resolvePublicFile(relative);
  // Read only after the apps/<id>/ test passed, so the segment exists.
  const appSegment = relative.split("/")[1] as string;
  const devServed = Boolean(filePath) && /^apps\/([^/]+)\//.test(relative) && appDevOverrides.has(appSegment);
  const userServed = Boolean(filePath) && /^apps\/([^/]+)\//.test(relative)
    && !isPublicDeployment && isUserApp(appSegment);
  // An optional pinned app the bundle leaves out: its checked tree is in the
  // writer's folder, under .pinned/<id>/ (resolvePublicFile chose it).
  const pinnedBase = /^apps\/([^/]+)\//.test(relative) && !isPublicDeployment ? pinnedAppPath(userAppsDir(), appSegment) : "";
  const pinnedServed = Boolean(filePath && pinnedBase) && filePath.startsWith(`${pinnedBase}${path.sep}`);
  if (!filePath || (!devServed && !userServed && !pinnedServed && filePath !== repoRoot && !filePath.startsWith(`${repoRoot}${path.sep}`))) {
    send(res, 404, "Not found", { "Content-Type": "text/plain" });
    return;
  }

  try {
    const stat = await fsPromises.stat(filePath);
    if (!stat.isFile()) throw new Error("Not a file");
    const ext = path.extname(filePath);
    const contentType = mimeTypes[ext] || "application/octet-stream";
    const payload = shellOwned ? `-${appBuild}-${String(appSourceCommit || "").slice(0, 12)}` : "";
    const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}${payload}"`;
    const shell = relative === "index.html" ? await shippedShellPage(filePath, stat) : null;
    const headers: Record<string, string | number> = {
      "Content-Type": contentType,
      "Content-Length": shell ? shell.length : stat.size,
      "ETag": etag,
      ...cacheHeaders(relative, ext, url, { pinned: !shellOwned }),
    };
    if (framed) {
      // Extracted apps (the wasm games among them) run inside the desktop's
      // iframe; the wasm ones also need 'wasm-unsafe-eval' to compile. The
      // global policy (frame-ancestors 'none', no wasm) stays in force
      // everywhere else; foreign origins still cannot embed them. A built-in's
      // extra sources come from apps.lock.json (lib/extracted-apps.js). A user
      // app's policy adds the sandbox flags and the CORS/CORP headers its
      // opaque origin needs (the server's global CORP is same-origin, which
      // would block even a classic script from that origin); its files are
      // not secret, so both say cross-origin for these files only.
      headers["X-Frame-Options"] = "SAMEORIGIN";
      headers["Content-Security-Policy"] = framed;
      if (userServed) {
        headers["Access-Control-Allow-Origin"] = "*";
        headers["Cross-Origin-Resource-Policy"] = "cross-origin";
      }
      // The appearance kit stylesheet is host-owned and public: a sandboxed
      // user app's opaque origin loads it, and the server's global
      // same-origin CORP would otherwise block it. No CORS header is needed
      // for a stylesheet. Built-ins are same-origin and unaffected.
      if (relative.startsWith("apps/_kit/")) headers["Cross-Origin-Resource-Policy"] = "cross-origin";
    }
    // The desk hands every app its @font-face rules (app-bridge-host.js
    // deskFontFaces) so the app wears the era's type. A sandboxed app loads
    // those fonts from an opaque origin: fonts are CORS-mode requests, so the
    // public font files need the header, and the global same-origin CORP
    // would block them too. Only font files, nothing else.
    if ([".woff", ".woff2", ".ttf", ".otf"].includes(ext)) {
      headers["Access-Control-Allow-Origin"] = "*";
      headers["Cross-Origin-Resource-Policy"] = "cross-origin";
    }
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    if (req.method === "HEAD") {
      res.writeHead(200, headers);
      res.end();
      return;
    }

    res.writeHead(200, headers);
    if (shell) {
      res.end(shell);
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on("error", () => {
      if (!res.headersSent) {
        send(res, 404, "Not found", { "Content-Type": "text/plain" });
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  } catch {
    send(res, 404, "Not found", { "Content-Type": "text/plain" });
  }
}

export {
  USER_APP_POLICY,
  cacheHeaders,
  handleStatic,
  mimeTypes,
  publicRelativePath,
  resolvePublicFile,
};
