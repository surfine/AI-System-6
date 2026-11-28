// node tooling/apps/tidal-letters-demo.mjs --out <dir>      write the demo folder
// node tooling/apps/tidal-letters-demo.mjs --check <dir>    fail (exit 1) if <dir> differs
//
// The public Tidal Letters repository ships without the desk's server and
// without any real post. This writes the small invented demo that makes the
// reader openable on its own page:
//
//   manifest.json   contentHash only (no rag — SideAsk retrieve is refused)
//   index.json      posts, notes, tags, series, best, longs
//   search.json     { entries } for the reader's client-side search
//   long.json       { posts } (empty when no kind:long samples)
//   posts/<YYYY>.json   year chunks of post HTML
//
// Source files live beside this script under tidal-letters-demo/posts/ and
// tidal-letters-demo/notes/ (front matter + body). Dates and ordering are
// fixed; the JSON is pretty-printed so a second build matches byte for byte.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const SOURCE = join(here, "tidal-letters-demo");
const pretty = (value) => `${JSON.stringify(value, null, 2)}\n`;

function listFiles(dir, base = dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path, base) : [relative(base, path).split("\\").join("/")];
  }).sort();
}

function parseFrontMatter(text) {
  const match = String(text).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) throw new Error("expected front matter");
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim()) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim();
    let value = line.slice(colon + 1).trim();
    if (key === "tags") value = value ? value.split(",").map((part) => part.trim()).filter(Boolean) : [];
    else if (key === "minutes") value = Number(value) || 1;
    meta[key] = value;
  }
  return { meta, body: match[2].replace(/^\r?\n/, "").replace(/\s+$/, "") + "\n" };
}

function readSources(subdir) {
  const dir = join(SOURCE, subdir);
  return readdirSync(dir).filter((name) => name.endsWith(".md")).sort().map((name) => {
    const { meta, body } = parseFrontMatter(readFileSync(join(dir, name), "utf8"));
    return { ...meta, body, file: `${subdir}/${name}` };
  });
}

function plainText(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function slugify(name) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tag";
}

export function buildDemo() {
  const posts = readSources("posts");
  const notes = readSources("notes").map((note) => ({
    id: note.id,
    kind: "note",
    date: note.date,
    text: note.text,
    ...(note.link ? { link: note.link, host: note.host || "example.org" } : {}),
  }));

  const indexPosts = posts.map((post) => {
    const row = {
      id: post.id,
      kind: post.kind || "post",
      date: post.date,
      title: post.title,
      minutes: post.minutes || 1,
      tags: Array.isArray(post.tags) ? post.tags : [],
    };
    if (post.series) row.series = post.series;
    return row;
  }).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));

  const tagCounts = new Map();
  for (const post of indexPosts) {
    for (const tag of post.tags) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
  }
  const tags = [...tagCounts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ slug: slugify(name), name, count }));

  const seriesCounts = new Map();
  for (const post of indexPosts) {
    if (!post.series) continue;
    seriesCounts.set(post.series, (seriesCounts.get(post.series) || 0) + 1);
  }
  const series = [...seriesCounts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, count }));

  const bestIds = ["demo-formats", "demo-scroll", "demo-list"].filter((id) => indexPosts.some((post) => post.id === id));
  const best = bestIds.length ? [{ name: "Sample picks", postIds: bestIds }] : [];

  const longs = indexPosts.filter((post) => post.kind === "long");
  const listPosts = indexPosts.filter((post) => post.kind !== "long");

  const index = {
    posts: listPosts,
    notes: notes.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)),
    tags,
    series,
    best,
    longs,
  };

  const searchEntries = [
    ...posts.map((post) => ({
      id: post.id,
      t: post.title,
      x: plainText(post.body).slice(0, 160),
      b: plainText(post.body),
      g: Array.isArray(post.tags) ? post.tags : [],
    })),
    ...notes.map((note) => ({
      id: note.id,
      t: note.text,
      x: note.text,
      b: note.text,
      g: [],
    })),
  ].sort((a, b) => a.id.localeCompare(b.id));

  const chunks = new Map();
  const longPosts = {};
  for (const post of posts) {
    const year = post.date.slice(0, 4);
    if (post.kind === "long") {
      longPosts[post.id] = { html: post.body };
      continue;
    }
    if (!chunks.has(year)) chunks.set(year, {});
    chunks.get(year)[post.id] = { html: post.body };
  }

  // Fixed digest of the index shape so contentHash never drifts with the clock.
  const contentHash = createHash("sha256").update(pretty(index)).digest("hex").slice(0, 16);
  const manifest = { contentHash };

  const files = new Map([
    ["manifest.json", pretty(manifest)],
    ["index.json", pretty(index)],
    ["search.json", pretty({ entries: searchEntries })],
    ["long.json", pretty({ posts: longPosts })],
  ]);
  for (const year of [...chunks.keys()].sort()) {
    files.set(`posts/${year}.json`, pretty({ posts: chunks.get(year) }));
  }
  return { files, index, manifest, posts, notes };
}

async function main(argv) {
  const mode = argv.includes("--check") ? "check" : "out";
  const dir = argv[argv.indexOf(mode === "check" ? "--check" : "--out") + 1];
  if (!dir || dir.startsWith("--")) {
    console.error("usage: tidal-letters-demo.mjs --out <dir> | --check <dir>");
    process.exit(2);
  }
  const target = resolve(dir);
  const { files } = buildDemo();
  if (mode === "out") {
    for (const [name, text] of files) {
      mkdirSync(dirname(join(target, name)), { recursive: true });
      writeFileSync(join(target, name), text);
      console.log(`${String(Buffer.byteLength(text)).padStart(8)}  ${name}`);
    }
    return;
  }
  const problems = [];
  for (const [name, text] of files) {
    const path = join(target, name);
    if (!existsSync(path)) problems.push(`missing ${name}`);
    else if (readFileSync(path, "utf8") !== text) problems.push(`differs ${name}`);
  }
  for (const extra of listFiles(target)) if (!files.has(extra)) problems.push(`unexpected ${extra}`);
  if (problems.length) {
    console.error(`NO  tidal-letters demo ${target} is not what the generator writes:\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`OK  tidal-letters demo ${target} matches (${files.size} files)`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
