import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";

const ignoredDirs = new Set([
  ".git",
  ".agents",
  ".antigravitycli",
  ".claude",
  ".venv",
  ".venv-markitdown",
  ".venv-markitdown-trim",
  "assets",
  "data",
  "drafts",
  "node_modules",
  "dist",
  "test-results",
  "playwright-report",
  "external",
  // The vendored system.css reference keeps its own upstream README pair. Its
  // canonical-source markers name the path the submodule uses internally, not
  // this repository's document tree, so the project's mirror gate stays out.
  "system.css-reference",
  "marked",
  "markitdown",
  "markmap",
  "readability",
  "liquid-glass-studio",
  "liquid-glass-text",
  "codex-snapshots",
  // Eval corpora (tests/evals/): task material in the writer's own language,
  // read by scorers byte for byte; not documents to mirror.
  "evals",
  // 文思泉涌 fixtures: real posts copied from the writer's two sites, read byte
  // for byte by the front-matter round-trip contracts. A translated mirror
  // would change the bytes under test, so they mirror nothing.
  "wensi-quanyong",
  // Tidal Letters' demo: invented sample posts the generator turns into the
  // standalone page's JSON pack; source data, not documents to mirror.
  "tidal-letters-demo",
  // CMF Studio's package is its public repository's source: its README pair
  // is the repository's own two-language README, not a mirror of an internal
  // canonical document.
  "cmf-studio",
  // Local scratch output and agent checkpoints, both already ignored by
  // .gitignore. When git cannot answer (a child process in this environment can
  // meet a broken shim), the walker falls back to reading the tree, and these
  // are the directories that are not repository documents.
  ".scratch",
  ".jspace",
  "shell",
]);

// Files .gitignore retires repo-wide: they are local hand-offs, not documents
// the locale gate owns. (The gate normally asks `git ls-files`; when a child
// process cannot run git, the tree walk needs the same answer.)
const ignoredFiles = new Set(["AGENTS.md", "HANDOFF.md", "HANDOFF.zh-CN.md"]);

// The app SDK's site copy (site/sdk) is generated from packages/app-kit/sdk,
// whose pages and mirrors this gate already owns; the copy mirrors nothing.
// The ais6-app template's README pair belongs to the app an author creates
// from it (placeholders, no mirror header), not to this repository.
const generatedPrefixes = ["site/sdk/", "packages/ais6-app/template/"];
// 北京浮生记's design documents were asked for in Chinese and exist only in
// Chinese (the audit, the spec, the art bible, the kernel contract): there is
// no English original for a mirror to follow. Its README and LICENSES keep
// the usual pair.
const singleLanguagePrefixes = ["packages/beijing-fusheng/docs/"];

function shouldIgnoreDirectory(absPath, entryName) {
  return ignoredDirs.has(entryName)
    || ["site/sdk", "ais6-app/template"].includes(absPath.split(/[\\/]/).slice(-2).join("/"))
    || absPath.split(/[\\/]/).slice(-3).join("/") === "packages/beijing-fusheng/docs"
    || entryName === "design-proposals"
    || entryName.startsWith(".venv")
    || existsSync(join(absPath, ".git"));
}

function shouldIgnoreTrackedPath(path) {
  const segments = path.split("/");
  return ignoredFiles.has(basename(path))
    || generatedPrefixes.some((prefix) => path.startsWith(prefix))
    || singleLanguagePrefixes.some((prefix) => path.startsWith(prefix))
    || path.endsWith(".verification.md")
    || segments.includes("design-proposals")
    || segments.some((segment) => ignoredDirs.has(segment) || segment.startsWith(".venv"));
}

function collectTrackedCanonicalMarkdown(root) {
  const topLevel = spawnSync("git", ["-C", root, "rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  });
  if (topLevel.status !== 0 || resolve(topLevel.stdout.trim()) !== resolve(root)) return null;

  const tracked = spawnSync("git", ["-C", root, "ls-files", "-z", "--", "*.md"], {
    encoding: "utf8",
  });
  if (tracked.status !== 0) return null;

  return tracked.stdout
    .split("\0")
    .filter(Boolean)
    .filter((path) => !path.endsWith(".zh-CN.md") && !path.endsWith(".zh-TW.md"))
    .filter((path) => !shouldIgnoreTrackedPath(path))
    .sort();
}

export function collectCanonicalMarkdown(root, dir = root, docs = []) {
  if (resolve(dir) === resolve(root) && docs.length === 0) {
    const tracked = collectTrackedCanonicalMarkdown(root);
    if (tracked) return tracked;
  }

  readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    if (entry.isDirectory()) {
      const nextDir = join(dir, entry.name);
      if (!shouldIgnoreDirectory(nextDir, entry.name)) {
        collectCanonicalMarkdown(root, nextDir, docs);
      }
      return;
    }

    if (!entry.name.endsWith(".md") || entry.name.endsWith(".zh-CN.md") || entry.name.endsWith(".zh-TW.md")) return; // a Chinese document needs no Chinese mirror
    if (ignoredFiles.has(entry.name)) return;
    docs.push(relative(root, join(dir, entry.name)));
  });

  return docs.sort();
}

export function localizedPath(path) {
  return path.replace(/\.md$/, ".zh-CN.md");
}

export function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}
