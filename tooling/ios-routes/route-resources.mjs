// Files the shared routes read from disk at run time (their own data, not require()d), copied into
// the app bundle's RouteResources/ folder at their repository paths. /bundle mirrors the
// repository: a route reads /bundle/<repo path> (resource.read), and /bundle/apps/desktop/... is
// the desk payload itself (DeskWeb/), which ships anyway. Listed by hand, each with the route that
// needs it; the route cases fail when one is missing (the Node harness serves only this list).
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
export const ROUTE_RESOURCES = [
  // [repository path, why]
  ["platform/ios/AISystem6Shell/app-store-exclusions.json", "Routes/ios-apps.js: which apps the binary leaves out, and each app's licence"],
];

export function writeRouteResources(outDir) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  let bytes = 0;
  for (const [from] of ROUTE_RESOURCES) {
    const target = path.join(outDir, from);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, from), target);
    bytes += fs.statSync(target).size;
  }
  // An empty folder still ships, so the bundle layout never depends on the list's length.
  fs.writeFileSync(path.join(outDir, "README.txt"), "Read-only files the in-process server's routes read (tooling/ios-routes/route-resources.mjs).\n");
  return { files: ROUTE_RESOURCES.length, bytes };
}
