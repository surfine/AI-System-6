#!/usr/bin/env node

import { deskScriptPath, readSource, sourceExists } from "./lib/desk-source.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SITE_ICON_NAMES } from "./site-assets-manifest.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const siteRoot = path.join(root, "site");
const failures = [];

function fail(message) {
  failures.push(message);
  console.error(`NO  ${message}`);
}

function ok(message) {
  console.log(`OK  ${message}`);
}

function walk(directory, predicate = () => true) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(absolute, predicate));
    else if (entry.isFile() && predicate(absolute)) files.push(absolute);
  }
  return files;
}

function localTarget(sourceFile, rawTarget) {
  const target = String(rawTarget).trim().replace(/^['"]|['"]$/g, "");
  if (!target || /^(?:[a-z]+:|\/\/|#|data:)/i.test(target)) return null;
  const clean = target.split(/[?#]/, 1)[0];
  return path.resolve(path.dirname(sourceFile), clean);
}

const required = [
  "index.html",
  "zh-CN.html",
  "build-zh-page.mjs",
  "history/index.html",
  "history/zh-CN.html",
  "build-history-page.mjs",
  "history.css",
  "discipline/index.html",
  "discipline/zh-CN.html",
  "build-discipline-page.mjs",
  "discipline.css",
  "js/history.js",
  "site.css",
  "desk.css",
  "js/main.js",
  "js/copy.js",
  "js/argument.js",
  "img/og-poster.png",
  "img/frames/manifest.json",
  "img/frames/classic.webp",
  "img/frames/nextstep.webp",
  "img/frames/platinum.webp",
  "img/frames/aqua.webp",
  "img/frames/snow-leopard.webp",
  "img/frames/yosemite.webp",
  "img/frames/liquid-glass.webp",
];
for (const relative of required) {
  if (sourceExists(path.join(siteRoot, relative))) ok(`site/${relative}`);
  else fail(`site/${relative} is missing`);
}

const jsFiles = walk(path.join(siteRoot, "js"), (file) => file.endsWith(".js"));
for (const file of jsFiles) {
  const syntax = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (syntax.status !== 0) fail(`${path.relative(root, file)} syntax: ${syntax.stderr || syntax.stdout}`);
}
if (!failures.length) ok(`${jsFiles.length} site modules parse`);

const siteTextFiles = walk(siteRoot, (candidate) => /\.(?:html|css|js)$/i.test(candidate));
const siteText = new Map(siteTextFiles.map((file) => [file, readSource(file, "utf8")]));
const allSiteText = [...siteText.values()].join("\n");
const references = [];
for (const file of siteTextFiles) {
  const source = siteText.get(file);
  const patterns = file.endsWith(".html")
    ? [/(?:src|href)\s*=\s*["']([^"']+)["']/gi, /url\(\s*([^)]+?)\s*\)/gi]
    : file.endsWith(".css")
      ? [/url\(\s*([^)]+?)\s*\)/gi]
      : [/(?:from\s*|import\s*\()["']([^"']+)["']/g];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const target = localTarget(file, match[1]);
      if (target) references.push({ file, target, raw: match[1] });
    }
  }
}
for (const reference of references) {
  // Cloudflare Pages answers an extensionless path from the .html file beside
  // it — /zh-CN serves zh-CN.html, which is why the Chinese page's own
  // canonical names /zh-CN rather than the file that happens to hold it. The
  // check follows the same rule the host does, or a correct link reads as
  // broken for a file that is right there.
  const cleanUrlTarget = `${reference.target}.html`;
  const resolves = sourceExists(reference.target) || sourceExists(cleanUrlTarget);
  // "../" from a page one folder down is the site root itself, which is a
  // page (index.html), not an escape from the site.
  const insideSite = reference.target === siteRoot || reference.target.startsWith(`${siteRoot}${path.sep}`);
  if (!insideSite || !resolves) {
    fail(`${path.relative(root, reference.file)} has broken local reference: ${reference.raw}`);
  }
}
if (!failures.length) ok(`${references.length} local site references resolve`);

const iconUses = new Set();
for (const source of siteText.values()) {
  for (const pattern of [
    /data-icon=["']([^"']+)["']/g,
    /\bicon:\s*["']([^"']+)["']/g,
    /\biconImg\(\s*["']([^"']+)["']/g,
  ]) {
    for (const match of source.matchAll(pattern)) iconUses.add(match[1]);
  }
}
const declaredIcons = new Set(SITE_ICON_NAMES);
const missingIcons = [...iconUses].filter((name) => !declaredIcons.has(name)).sort();
const unusedIcons = [...declaredIcons].filter((name) => !iconUses.has(name)).sort();
if (!missingIcons.length && !unusedIcons.length) {
  ok(`${declaredIcons.size} official-site icon ids have one canonical sync manifest`);
} else {
  if (missingIcons.length) fail(`site icon manifest is missing: ${missingIcons.join(", ")}`);
  if (unusedIcons.length) fail(`site icon manifest still carries unused ids: ${unusedIcons.join(", ")}`);
}

const imgRoot = path.join(siteRoot, "img");
const orphanImages = readdirSync(imgRoot, { withFileTypes: true })
  .filter((entry) => entry.isFile() && !allSiteText.includes(`img/${entry.name}`))
  .map((entry) => entry.name)
  .sort();
if (!orphanImages.length) ok("site/img has no unreferenced top-level legacy assets");
else fail(`site/img has unreferenced top-level assets: ${orphanImages.join(", ")}`);

const legacySurfaceTokens = [
  "mini-desktop", "mini-surface", "desk-apps", "desk-objects", "chat-stage",
  "chat-apps", "chat-app", "route-cell", "route-chip", "demo-wave",
  "demo-scanline", "demo-stagger", "mw-phone", "mw-caret",
];
const legacyResidue = legacySurfaceTokens.filter((token) => allSiteText.includes(token));
if (!legacyResidue.length) ok("retired replica-desktop selectors are absent");
else fail(`retired replica-desktop selectors remain: ${legacyResidue.join(", ")}`);

if (!/[—–]/.test(allSiteText)) ok("official-site copy avoids decorative long dashes");
else fail("official-site text still contains em/en dash characters");

if (process.env.AI_SYSTEM6_CLOUD_LANE === "1") {
  // The preview assets are re-encoded from the theme captures. A Linux runner
  // encodes different bytes from the committed ones, so --check calls a
  // current tree stale; the local gate still performs the comparison.
  ok("site asset previews are machine-encoded; the sync comparison runs locally");
} else {
  const sync = spawnSync(process.execPath, [path.join(root, "tooling", "sync-site-assets.mjs"), "--check"], {
    cwd: root,
    encoding: "utf8",
  });
  if (sync.status === 0) ok("official-site icons match canonical desktop assets");
  else fail((sync.stderr || sync.stdout || "site asset sync check failed").trim());
}

// Every share card, the home poster and the two Field Notes cards, is read
// by chat apps and social sites at 1200×630.
for (const card of ["og-poster.png", "og-history.png", "og-history-zh.png"]) {
  const file = path.join(siteRoot, "img", card);
  if (!sourceExists(file)) {
    fail(`site/img/${card} is missing; run npm run site:render-og`);
    continue;
  }
  const png = readSource(file);
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (width === 1200 && height === 630) ok(`share card ${card} is 1200×630`);
  else fail(`share card ${card} is ${width}×${height}; expected 1200×630`);
}

const index = readSource(path.join(siteRoot, "index.html"), "utf8");
const zhIndex = readSource(path.join(siteRoot, "zh-CN.html"), "utf8");
const argument = readSource(path.join(siteRoot, "js", "argument.js"), "utf8");
const quickTime = readSource(path.join(siteRoot, "js", "quicktime.js"), "utf8");
for (const needle of [
  // The public story leads with writer ownership. Historical appearances are
  // supporting evidence after the route, temporary-output rule, and chat
  // boundary have established the product.
  "Your words should",
  "never quietly takes the pen",
  'id="route"',
  'id="temporary"',
  'id="chat"',
  "https://system6.aaronlau.me",
  "https://www.bilibili.com/video/BV1gYph6hEE6/",
  "https://github.com/surfine/AI-System-6",
  'src="js/main.js',
]) {
  if (!index.includes(needle)) fail(`site/index.html is missing ${needle}`);
}
if (index.indexOf('id="route"') < index.indexOf('id="argument"')
  && index.indexOf('id="temporary"') < index.indexOf('id="argument"')
  && index.indexOf('id="chat"') < index.indexOf('id="argument"')) {
  ok("official-site narrative establishes writing ownership before appearance and feature proof");
} else {
  fail("official-site route, temporary-output rule, and chat boundary must precede appearance proof");
}

for (const needle of [
  '<html lang="zh-CN">',
  // The URL that answers 200. The file is still zh-CN.html; Pages redirects
  // that name to /zh-CN, so the canonical has to name the final address.
  '<link rel="canonical" href="https://aisystem6.aaronlau.me/zh-CN">',
  "写到最后",
  "模型可以帮忙，却不能悄悄接过笔",
  "审校台",
  'href="index.html" lang="en">English</a>',
]) {
  if (!zhIndex.includes(needle)) fail(`site/zh-CN.html is missing ${needle}`);
}
for (const needle of [
  'hreflang="en"',
  'hreflang="zh-CN"',
  'hreflang="x-default"',
]) {
  if (index.includes(needle) && zhIndex.includes(needle)) ok(`both official-site languages carry ${needle}`);
  else fail(`official-site language alternates are missing ${needle}`);
}

const localizedBuild = spawnSync(process.execPath, [path.join(siteRoot, "build-zh-page.mjs"), "--check"], {
  cwd: root,
  encoding: "utf8",
});
if (localizedBuild.status === 0) ok("Chinese official-site page matches the shared page structure and copy map");
else fail((localizedBuild.stderr || localizedBuild.stdout || "Chinese site page is stale").trim());

// The Field Notes essay is generated for both languages from one chapter
// list; a hand edit to either page, or a source edit without a rebuild, is a
// stale essay.
const historyBuild = spawnSync(process.execPath, [path.join(siteRoot, "build-history-page.mjs"), "--check"], {
  cwd: root,
  encoding: "utf8",
});
if (historyBuild.status === 0) ok("Field Notes pages match their one chapter source");
else fail((historyBuild.stderr || historyBuild.stdout || "Field Notes pages are stale").trim());

// The discipline page is generated for both languages from one section list,
// like the essay: a rule or a source cannot exist in one language only.
const disciplineBuild = spawnSync(process.execPath, [path.join(siteRoot, "build-discipline-page.mjs"), "--check"], {
  cwd: root,
  encoding: "utf8",
});
if (disciplineBuild.status === 0) ok("Discipline pages match their one section source");
else fail((disciplineBuild.stderr || disciplineBuild.stdout || "Discipline pages are stale").trim());

const publicNarrative = [index, zhIndex, ...jsFiles.map((file) => readSource(file, "utf8"))].join("\n");
for (const forbidden of [
  "THE AI HAS A DESKTOP NOW",
  "No account and no upload",
  "with no reformatting",
  "this stop refuses to be skipped",
  "It goes and reads the live web",
]) {
  if (!publicNarrative.includes(forbidden)) ok(`official-site copy retired: ${forbidden}`);
  else fail(`official-site copy still contains retired or inaccurate claim: ${forbidden}`);
}
for (const requiredClaim of [
  "Searcher finds titles, sites, and snippets to open and inspect in Reader.",
  "Source Markdown can be converted into a Marp deck",
  "cloud requests follow the policy of the provider you choose",
  "The server keeps no second project database",
]) {
  if (publicNarrative.includes(requiredClaim)) ok(`official-site fact boundary: ${requiredClaim}`);
  else fail(`official-site fact boundary is missing: ${requiredClaim}`);
}
// The route section must show real captures, not a diagram of itself.
{
  const routeModule = readSource(path.join(siteRoot, "js", "route.js"), "utf8");
  const routeShots = ["question-sheet", "outline", "section-drafts", "teachtext"];
  const missingShots = routeShots.filter((id) =>
    !routeModule.includes(`"${id}"`) || !sourceExists(path.join(siteRoot, "img", "route", `${id}.webp`)));
  if (!missingShots.length) ok(`${routeShots.length} writing-route stops carry a real capture`);
  else fail(`writing-route captures are missing: ${missingShots.join(", ")}`);
}
if (!index.includes("site.js")) ok("legacy monolithic site.js is absent");
else fail("site/index.html still references legacy site.js");
if (index.includes('class="menu-apple s6-mark"') && !index.includes("&#63743;")) {
  ok("the menu bar wears the project-owned 1-bit System mark");
} else {
  fail("the menu bar still depends on the Apple private-use glyph");
}
// The hero dissolve replaced era cycling: the six real captures are stacked
// on one continuous 1988-to-2026 axis, so the page has one timeline, not two.
if (index.includes('id="hero-dissolve"') && !index.includes('id="era-strip"')) {
  ok("the six eras live on one continuous dissolve, not a second timeline");
} else {
  fail("the page carries a second era timeline besides the hero dissolve");
}
// The appearance menu has to list exactly the appearances this build releases,
// and only those. It said seven in its own copy while offering six (Big Sur
// shipped as the seventh and was never added), and a hand-typed list here was
// how that went unnoticed; the released set is now read from the registry the
// app itself ships. A branch (NeXTSTEP, js/eras.js BRANCHES) is released too,
// but it is not a stop on the 1988-2026 line: it must stay out of ERAS, which
// the dissolve and the cycle walk, and it sits in its own menu group.
{
  const registry = readSource(path.join(root, "apps", "desktop", "app", "core", "theme-registry.js"), "utf8");
  const released = [];
  let pendingId = null;
  // [a-z0-9-]: an id with a digit ("system-7") must not be skipped, or its
  // releaseReady would be paired with the next id and the check would lie.
  for (const token of registry.matchAll(/\bid:\s*"([a-z0-9-]+)"|\breleaseReady:\s*(true|false)/g)) {
    if (token[1]) pendingId = token[1];
    else if (pendingId) { if (token[2] === "true") released.push(pendingId); pendingId = null; }
  }
  const listed = [...index.matchAll(/data-appearance="([a-z0-9-]+)"/g)].map((match) => match[1]);
  const missing = released.filter((id) => !listed.includes(id));
  const extra = listed.filter((id) => !released.includes(id));
  if (released.length && !missing.length && !extra.length) {
    ok(`the appearance menu lists exactly the ${released.length} appearances the registry releases`);
  } else {
    fail(`the appearance menu and the registry's released set disagree — missing ${missing.join(", ") || "nothing"}; unexpected ${extra.join(", ") || "nothing"}`);
  }
  const erasSource = readSource(path.join(siteRoot, "js", "eras.js"), "utf8");
  const lineSource = erasSource.slice(erasSource.indexOf("export const ERAS"), erasSource.indexOf("export const BRANCHES"));
  const branchSource = erasSource.slice(erasSource.indexOf("export const BRANCHES"));
  const branches = [...branchSource.matchAll(/\bid:\s*"([a-z0-9-]+)"/g)].map((match) => match[1]).filter((id) => released.includes(id));
  const onLine = branches.filter((id) => lineSource.includes(`id: "${id}"`));
  const menuTail = index.slice(index.lastIndexOf('data-appearance="liquid-glass"'));
  const grouped = branches.every((id) => /menu-sep[^]*?data-appearance="/.test(menuTail) && menuTail.includes(`data-appearance="${id}"`));
  const branchSceneHasDrawingBoard = index.includes('id="branch-drawing-board"')
    && index.includes("img/frames/drawing-board.webp");
  if (branches.includes("nextstep") && !onLine.length && grouped && index.includes('id="branch"')
    && (!branches.includes("drawing-board") || branchSceneHasDrawingBoard)) {
    ok(`the branch appearance (${branches.join(", ")}) stays off the 1988-2026 line, in its own menu group and scene`);
  } else {
    fail("branch appearances must stay in BRANCHES not ERAS, after a separator in the Special menu, with a #branch scene (Drawing Board needs #branch-drawing-board)");
  }
}
// The floppies scene states how many disks ship, and that sentence is the only
// place on the public page where the number appears. It read "thirty-four"
// while nothing counted anything, so a thirty-fifth disk would have made the
// page wrong in silence. The count is read from the generated index — the same
// module the app's own folder loads — rather than from the sources, so the
// number here is the published one.
{
  const diskIndex = readSource(path.join(root, "apps", "desktop", "app", "content", "shared-project-disks-index.js"), "utf8");
  // One `exportedAt` per disk: the module is a single object literal keyed by
  // route, so `route: "…"` never appears.
  const shipped = Number((diskIndex.match(/"exportedAt"/g) || []).length);
  const words = { 10: "ten", 20: "twenty", 30: "thirty", 40: "forty", 50: "fifty" };
  const tens = words[Math.floor(shipped / 10) * 10];
  const ones = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][shipped % 10];
  const spelled = shipped % 10 ? `${tens}-${ones}` : tens;
  if (shipped > 0 && index.includes(`${spelled} finished project disks`)) {
    ok(`the floppies scene names the ${shipped} disks that actually ship`);
  } else {
    fail(`the floppies scene does not name the ${shipped} disks that ship (expected "${spelled} finished project disks")`);
  }
  if (/\/go\/dtk/.test(index) && /every window follows/.test(index)) {
    ok("and says a disk travels by the same /go/<route> rule every window uses");
  } else {
    fail("the page never states the address rule a disk travels by");
  }
}
if (index.includes('id="argument"')
  && index.includes('id="claim-list"')
  && argument.includes("const OBJECT = \"teachText\"")
  && argument.includes("[...ERAS, ...BRANCHES].map")
  && argument.includes("setEra(era.id, true)")) {
  ok("the appearance argument (seven eras and the branch) uses canonical manuscript icons and changes the live era");
} else {
  fail("the appearance argument is incomplete or detached from the live era");
}
if (quickTime.includes("https://player.bilibili.com/player.html?bvid=BV1gYph6hEE6")
  && quickTime.includes('poster.addEventListener("click"')) {
  ok("Bilibili film embed loads only after the poster is clicked");
} else {
  fail("Bilibili film embed is missing or eagerly loaded");
}
if (!sourceExists(path.join(siteRoot, "img", "hero-desktop.mp4"))) {
  ok("the site does not duplicate the film in its public payload");
} else {
  fail("site/img/hero-desktop.mp4 duplicates the Bilibili film");
}

// Unlisted pages are live but deliberately unlinked: each must ask search
// engines to stay away, and no other page may point at it, or it stops being
// unlisted the moment a crawler follows the link.
// A retired unlisted address stays retired, and it is retired by a file, not
// by an absence: Pages refreshes edge caches only for paths the new deploy
// contains, so a path that simply disappears can keep serving the old page
// from a cache for hours (seen 2026-09-23 on the TPE edge). The path keeps a
// tiny redirect home that carries nothing of what used to be there.
for (const slug of ["safufuruarua"]) {
  const page = path.join(siteRoot, slug, "index.html");
  const html = sourceExists(page) ? readSource(page, "utf8") : "";
  if (html && /http-equiv="refresh"/.test(html) && !/crypto\.subtle|<script/i.test(html) && html.length < 1024) {
    ok(`retired unlisted page /${slug} is a bare redirect`);
  } else {
    fail(`site/${slug}/index.html must be a bare redirect with no script or content; the address was retired`);
  }
}
for (const slug of ["safufu"]) {
  const page = path.join(siteRoot, slug, "index.html");
  if (!sourceExists(page)) {
    fail(`site/${slug}/index.html is missing; the unlisted page is live and must ship with every deploy`);
    continue;
  }
  const html = readSource(page, "utf8");
  if (/<meta name="robots" content="[^"]*noindex/.test(html)) ok(`unlisted page /${slug} asks not to be indexed`);
  else fail(`unlisted page /${slug} lost its noindex`);
  const linkers = siteTextFiles.filter((file) => file !== page && siteText.get(file).includes(slug));
  if (!linkers.length) ok(`no page links to the unlisted /${slug}`);
  else fail(`the unlisted /${slug} is linked from ${linkers.map((f) => path.relative(root, f)).join(", ")}`);
}

// The payload budget is a statement about what a reader downloads, so it must
// count exactly the files the deploy step copies. Finder metadata is not part of
// the product: `tooling/build-pages-static.mjs` filters `.DS_Store` out of the
// Pages upload, and every other release walk in `tooling/`
// (release-preflight, release-receipt, verify-public-tree,
// verify-web-release-safety) already skips it and `._*` resource forks.
// Counting them here made the gate depend on whether Finder had ever opened
// `site/` in this checkout, and charged the release for bytes no reader fetches.
// Keep this predicate identical to the packaging filter.
// The build scripts at the root of site/ (build-zh-page, build-history-page,
// build-about-chapters) write files into the repository; no page loads them,
// and the site is deployed from a directory holding only the site's content
// (2026-10-16), so they are not part of what a reader downloads either.
const isShippedSiteFile = (file) => {
  const name = path.basename(file);
  if (path.dirname(file) === siteRoot && /^build-.*\.mjs$/.test(name)) return false;
  return name !== ".DS_Store" && !name.startsWith("._");
};

// The app SDK (/sdk/, generated from packages/app-kit/sdk by
// tooling/sdk/build-sdk-site.mjs) is reference documentation a reader of the
// official pages never downloads; it is held to its own budget instead of
// eating the site's, and must match its Markdown source.
const sdkRoot = path.join(siteRoot, "sdk");
const isSdkFile = (file) => file === sdkRoot || file.startsWith(`${sdkRoot}${path.sep}`);
const sdkFiles = sourceExists(sdkRoot) ? walk(sdkRoot, isShippedSiteFile) : [];
const sdkBytes = sdkFiles.reduce((sum, file) => sum + statSync(file).size, 0);
const sdkBudget = 400 * 1024;
if (sdkBytes <= sdkBudget) ok(`app SDK pages ${(sdkBytes / 1024).toFixed(0)} KiB within their own 400 KiB budget`);
else fail(`app SDK pages ${(sdkBytes / 1024).toFixed(0)} KiB exceed their 400 KiB budget`);
if (sdkFiles.length) {
  const sdkCheck = spawnSync(process.execPath, [path.join(root, "tooling/sdk/build-sdk-site.mjs"), "--check"], { encoding: "utf8" });
  if (sdkCheck.status === 0) ok("site/sdk matches its Markdown source");
  else fail(`site/sdk is stale: ${String(sdkCheck.stdout || sdkCheck.stderr).trim()}`);
}

const siteFiles = walk(siteRoot, (file) => isShippedSiteFile(file) && !isSdkFile(file));
const siteBytes = siteFiles.reduce((sum, file) => sum + statSync(file).size, 0);
const sitePayloadBudget = 4 * 1024 * 1024;
if (siteBytes <= sitePayloadBudget) {
  ok(`official site payload ${(siteBytes / 1024 / 1024).toFixed(2)} MiB (${siteBytes} bytes, shipped files only)`);
} else {
  fail(`official site payload ${(siteBytes / 1024 / 1024).toFixed(2)} MiB exceeds 4 MiB`);
}

// The site's Asap is a subset (tooling/subset-site-font.py). A character the
// full face draws but the subset dropped would fall back to another font
// without anyone noticing, so new site text that needs one fails here.
{
  const record = JSON.parse(readSource(path.join(root, "tooling/site-font-subset.json"), "utf8"));
  const drawable = new Set(record.sourceCodePoints);
  const kept = new Set(record.keptCodePoints);
  const dropped = new Set();
  for (const text of siteText.values()) {
    for (const character of text) {
      const codePoint = character.codePointAt(0);
      if (drawable.has(codePoint) && !kept.has(codePoint)) dropped.add(character);
    }
  }
  if (dropped.size) fail(`site text uses ${[...dropped].join(" ")}, which the Asap subset dropped; rerun tooling/subset-site-font.py`);
  else ok(`the Asap subset draws every Latin character in the site text (${kept.size} kept)`);
}

// The excluded metadata must genuinely be excluded, not merely ignored here:
// the Pages upload filters it, and a stray copy in the VPS staging directory
// would ship it. Name anything the packager would drop.
{
  const unshipped = walk(siteRoot).filter((file) => !isShippedSiteFile(file));
  if (!unshipped.length) {
    ok("site/ carries no macOS metadata for a packager to drop");
  } else {
    ok(`site/ carries ${unshipped.length} macOS metadata file(s); the push filters them (${unshipped.map((f) => path.relative(siteRoot, f)).slice(0, 3).join(", ")})`);
  }
}

// The README and the site state the System Floppy Budget, an invariant that
// moves only when the manifest's budget moves. The measured payload is the
// gate's own fact and lives in the receipt verify:floppy writes (the site reads
// it at runtime); a README that quoted it needed a sync commit on every build.
{
  const receiptPath = path.join(siteRoot, "data", "floppy-budget.json");
  if (!sourceExists(receiptPath)) {
    fail("site/data/floppy-budget.json is missing; run npm run verify:floppy");
  } else {
    const receipt = JSON.parse(readSource(receiptPath, "utf8"));
    const readme = readSource(path.join(root, "README.md"), "utf8");
    const budgetQuoted = receipt.budgetBytes.toLocaleString("en-US");
    if (readme.includes(budgetQuoted)) ok(`README states the System Floppy Budget (${budgetQuoted} bytes)`);
    else fail(`README must state the System Floppy Budget ${budgetQuoted} bytes (the measured payload is not quoted in prose)`);
  }
}

// D4 (2026-10-16): About's chapters are generated from this site. The desk's
// copy must be current, every "Open" must name a command the desk registers,
// and no chapter may be emptied by an edit that dropped its marks.
{
  const { renderAboutChapters, aboutChaptersOutput, aboutChapterIds } = await import("../site/build-about-chapters.mjs");
  const generated = renderAboutChapters();
  let current = "";
  try { current = readSource(aboutChaptersOutput, "utf8"); } catch {}
  if (current === generated) ok("About chapters match the official site (node site/build-about-chapters.mjs)");
  else fail("apps/desktop/app/content/about-chapters.js is stale; run node site/build-about-chapters.mjs");
  const sandbox = {};
  new Function("window", generated)(sandbox);
  const chapters = sandbox.AISystem6AboutChapters.chapters;
  const appRoot = path.join(root, "apps", "desktop", "app");
  // Desk modules are TypeScript; each is read through its `.js` name.
  const sources = walk(appRoot, (file) => Boolean(deskScriptPath(file)) && !/[\\/](vendor|generated|content)[\\/]/.test(file))
    .map((file) => deskScriptPath(file))
    .map((file) => ({ file, text: readSource(file, "utf8") }));
  const registers = (id) => sources.some(({ file, text }) => text.includes(`"${id}"`)
    && (/registerCommand|registerApplication/.test(text) || /app-admissions\.js$|actions\.js$/.test(file)));
  for (const id of aboutChapterIds) {
    for (const locale of ["en", "zh"]) {
      const blocks = chapters[id]?.[locale] || [];
      if (blocks.some((block) => block.kind === "head") && blocks.length >= 2) ok(`About chapter ${id} (${locale}) has ${blocks.length} blocks`);
      else fail(`About chapter ${id} (${locale}) is empty or headless; mark its paragraphs with data-desk-chapter="${id}"`);
    }
    const opens = [...new Set((chapters[id]?.en || []).map((block) => block.open).filter(Boolean))];
    const missing = opens.filter((open) => !registers(open));
    if (!missing.length) ok(`About chapter ${id}: ${opens.length} Open button(s) name registered commands`);
    else fail(`About chapter ${id}: data-desk-open names unregistered command(s) ${missing.join(", ")}`);
  }
}

if (failures.length) {
  console.error(`\nOfficial-site verification failed with ${failures.length} issue(s).`);
  process.exit(1);
}

console.log("\nOfficial-site verification passed.");
