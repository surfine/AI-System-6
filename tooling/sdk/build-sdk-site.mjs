// The app SDK on the site: packages/app-kit/sdk/*.md → site/sdk/.
//
// Every page is published twice, as HTML for people and as the Markdown it
// was written in for agents (Cloudflare's "every page also as .md"), with
// /sdk/llms.txt as the index and /sdk/llms-full.txt holding every English
// page. The Chinese mirrors are published beside them. The Markdown in the
// package is the source; never edit site/sdk/ by hand.
//
//   node tooling/sdk/build-sdk-site.mjs           write site/sdk/
//   node tooling/sdk/build-sdk-site.mjs --check   fail if site/sdk/ is stale

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { catalogText } from "./build-catalog.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const sourceDir = join(root, "packages/app-kit/sdk");
const outDir = join(root, "site/sdk");
const SITE = "https://aisystem6.aaronlau.me";

// Reading order; README.md is the overview and becomes index.
const ORDER = ["README", "getting-started", "manifest", "bridge", "capabilities", "services", "state-and-files", "styling", "publishing"];

const escapeHtml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function pageFile(name, zh, ext) {
  const base = name === "README" ? "index" : name;
  return zh ? (base === "index" ? `zh-CN.${ext}` : `${base}.zh-CN.${ext}`) : `${base}.${ext}`;
}

function inline(text, zh) {
  const parts = String(text).split(/(`[^`]*`)/g);
  return parts.map((part) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 1) return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
    let html = escapeHtml(part);
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, href) => {
      let target = href;
      const local = /^([a-z0-9-]+|README)\.md(#.*)?$/i.exec(href);
      if (local) target = `${pageFile(local[1].replace(/^README$/, "README"), zh, "html")}${local[2] || ""}`;
      return `<a href="${target}">${label}</a>`;
    });
    return html;
  }).join("");
}

function splitRow(line) {
  const cells = [];
  let current = "";
  const body = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  for (let i = 0; i < body.length; i += 1) {
    if (body[i] === "\\" && body[i + 1] === "|") { current += "|"; i += 1; continue; }
    if (body[i] === "|") { cells.push(current.trim()); current = ""; continue; }
    current += body[i];
  }
  cells.push(current.trim());
  return cells;
}

// The Markdown these pages use: headings, paragraphs, lists, tables, fenced
// code, quotes, comments, and inline code, bold and links.
export function renderMarkdown(source, { zh = false } = {}) {
  const lines = source.replace(/<!--[\s\S]*?-->\n?/g, "").split("\n");
  const out = [];
  let i = 0;
  let title = "";
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    const fence = /^```(\w*)/.exec(line);
    if (fence) {
      const code = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith("```")) { code.push(lines[i]); i += 1; }
      i += 1;
      out.push(`<pre><code${fence[1] ? ` class="language-${fence[1]}"` : ""}>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
      if (level === 1 && !title) title = text;
      const id = text.toLowerCase().replace(/[^a-z0-9一-鿿]+/g, "-").replace(/^-|-$/g, "");
      out.push(`<h${level} id="${escapeHtml(id)}">${inline(text, zh)}</h${level}>`);
      i += 1;
      continue;
    }
    if (line.startsWith("|")) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) { rows.push(lines[i]); i += 1; }
      const head = splitRow(rows[0]);
      const body = rows.slice(2).map(splitRow);
      out.push(`<div class="table"><table><thead><tr>${head.map((cell) => `<th>${inline(cell, zh)}</th>`).join("")}</tr></thead><tbody>${body.map((row) => `<tr>${row.map((cell) => `<td>${inline(cell, zh)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if (line.startsWith("> ")) {
      const quote = [];
      while (i < lines.length && lines[i].startsWith("> ")) { quote.push(lines[i].slice(2)); i += 1; }
      out.push(`<blockquote><p>${inline(quote.join(" "), zh)}</p></blockquote>`);
      continue;
    }
    const listItem = /^(\s*)(- |\d+\. )(.*)$/;
    if (listItem.test(line)) {
      const ordered = /^\s*\d+\. /.test(line);
      const items = [];
      while (i < lines.length && lines[i].trim()) {
        const match = listItem.exec(lines[i]);
        if (match && match[1].length === 0) items.push(match[3]);
        else if (items.length) items[items.length - 1] += ` ${lines[i].trim()}`;
        else break;
        i += 1;
      }
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((item) => `<li>${inline(item, zh)}</li>`).join("")}</${tag}>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#|```|\||> |- |\d+\. )/.test(lines[i])) { para.push(lines[i].trim()); i += 1; }
    out.push(`<p>${inline(para.join(zh ? "" : " "), zh)}</p>`);
  }
  return { title, html: out.join("\n") };
}

function pageHtml({ name, zh, title, body }) {
  const lang = zh ? "zh-CN" : "en";
  const other = pageFile(name, !zh, "html");
  const md = pageFile(name, zh, "md");
  const nav = ORDER.map((entry) => {
    const label = entry === "README" ? (zh ? "总览" : "Overview") : titles[zh ? "zh" : "en"][entry];
    const current = entry === name ? ' aria-current="page"' : "";
    return `<li><a href="${pageFile(entry, zh, "html")}"${current}>${escapeHtml(label)}</a></li>`;
  }).join("");
  const pageTitle = name === "README" ? title : `${title} · AI System 6 App SDK`;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(pageTitle)}</title>
<link rel="canonical" href="${SITE}/sdk/${pageFile(name, zh, "html").replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, "")}">
<link rel="alternate" type="text/markdown" href="${md}">
<link rel="alternate" hreflang="${zh ? "en" : "zh-CN"}" href="${other}">
<link rel="icon" href="../img/app-icon-192.png">
<link rel="stylesheet" href="sdk.css">
</head>
<body>
<header class="sdk-bar"><a class="sdk-home" href="${pageFile("README", zh, "html")}">AI System 6 App SDK</a><span class="sdk-links"><a href="${md}">${zh ? "Markdown 原文" : "Markdown"}</a> · <a href="llms.txt">llms.txt</a> · <a href="${other}">${zh ? "English" : "中文"}</a></span></header>
<div class="sdk-layout">
<nav class="sdk-nav" aria-label="${zh ? "SDK 页面" : "SDK pages"}"><ul>${nav}</ul></nav>
<main class="sdk-page">
${body}
</main>
</div>
</body>
</html>
`;
}

const titles = { en: {}, zh: {} };
const sources = { en: {}, zh: {} };
for (const name of ORDER) {
  for (const zh of [false, true]) {
    const file = join(sourceDir, zh ? `${name}.zh-CN.md` : `${name}.md`);
    if (!existsSync(file)) throw new Error(`missing ${file}`);
    const text = readFileSync(file, "utf8");
    sources[zh ? "zh" : "en"][name] = text;
    titles[zh ? "zh" : "en"][name] = renderMarkdown(text, { zh }).title;
  }
}
const extra = readdirSync(sourceDir).filter((file) => file.endsWith(".md") && !file.endsWith(".zh-CN.md") && !ORDER.includes(file.replace(/\.md$/, "")));
if (extra.length) throw new Error(`pages not in the reading order: ${extra.join(", ")}`);

const files = new Map();
// The first paragraph's first sentence, for the llms.txt index.
const summary = (text) => {
  const lines = text.replace(/<!--[\s\S]*?-->/g, "").split("\n");
  let start = lines.findIndex((line) => line.trim() && !/^(#|>|\||```|- |\d+\. )/.test(line));
  if (start < 0) return "";
  const para = [];
  while (start < lines.length && lines[start].trim()) { para.push(lines[start].trim()); start += 1; }
  const flat = para.join(" ").replace(/`/g, "").replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  const sentence = /^(.+?[.。])(\s|$)/.exec(flat);
  return (sentence ? sentence[1] : flat).trim();
};
for (const name of ORDER) {
  for (const zh of [false, true]) {
    const text = sources[zh ? "zh" : "en"][name];
    const { title, html } = renderMarkdown(text, { zh });
    files.set(pageFile(name, zh, "html"), pageHtml({ name, zh, title, body: html }));
    files.set(pageFile(name, zh, "md"), text);
  }
}
const llms = [
  "# AI System 6 App SDK",
  "",
  `> ${summary(sources.en.README)}`,
  "",
  "Every page is plain Markdown. llms-full.txt holds all English pages in one file; each page has a Simplified Chinese twin at the same name with .zh-CN.md.",
  "",
  "## Docs",
  "",
  ...ORDER.map((name) => `- [${name === "README" ? "Overview" : titles.en[name]}](${SITE}/sdk/${pageFile(name, false, "md")}): ${summary(sources.en[name])}`),
  "",
].join("\n");
// The agent skill for making an app, served as the file an agent installs.
const skill = readFileSync(join(root, "packages/ais6-app/skill/SKILL.md"), "utf8");
files.set("SKILL.md", skill);
files.set("llms.txt", `${llms}\n## Agent skill\n\n- [create-ais6-app](${SITE}/sdk/SKILL.md): ${/^description: (.+)$/m.exec(skill)?.[1] || ""}\n`);
files.set("llms-full.txt", ORDER.map((name) => sources.en[name].trim()).join("\n\n---\n\n") + "\n");
// The catalogue the desk's Get More view reads, generated by build-catalog.mjs
// from packages/app-kit/catalog-sources.json and each pinned tag's manifest.
// It rides the same --check, so a stale catalogue fails the SDK site check.
files.set("catalog.json", catalogText());
files.set("sdk.css", readFileSync(join(dirname(fileURLToPath(import.meta.url)), "sdk.css"), "utf8"));

if (process.argv.includes("--check")) {
  const stale = [...files].filter(([file, text]) => !existsSync(join(outDir, file)) || readFileSync(join(outDir, file), "utf8") !== text).map(([file]) => file);
  const present = existsSync(outDir) ? readdirSync(outDir) : [];
  const leftover = present.filter((file) => !files.has(file));
  if (stale.length || leftover.length) {
    console.log(`NO  site/sdk is stale: ${[...stale, ...leftover.map((file) => `${file} (not generated)`)].join(", ")}. Run node tooling/sdk/build-sdk-site.mjs`);
    process.exitCode = 1;
  } else {
    console.log(`OK  site/sdk matches packages/app-kit/sdk (${files.size} files)`);
  }
} else {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const [file, text] of files) writeFileSync(join(outDir, file), text);
  console.log(`OK  wrote site/sdk (${files.size} files)`);
}
