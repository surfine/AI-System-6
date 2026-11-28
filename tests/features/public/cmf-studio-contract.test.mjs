// Public-safe CMF Studio contract: an extracted app with a supported-device
// palette and its export and view commands, without private USDZ fixtures.
// Its behaviour is held by packages/cmf-studio's own tests (CONTRACTS.md).

import { createFeatureTest, read } from "../../helpers/feature-test-harness.mjs";

const test = createFeatureTest("public-cmf-studio");
const admissions = read("app/core/app-admissions.js");
const manifest = JSON.parse(read("apps/desktop/apps/cmf-studio/app.manifest.json"));
const catalog = read("packages/cmf-studio/src/model/catalog.ts");
const items = manifest.windows.flatMap((entry) => entry.menus || []).flatMap((menu) => menu.items || []);

test.assertIncludes(admissions, 'extracted: "cmf-studio"', "CMF Studio loads lazily, as an extracted app's frame");
test.assertIncludes(catalog, "const IPHONE_17_COLORS", "CMF Studio owns a supported-device palette");
test.assertIncludes(catalog, "readonly colors: readonly Finish[]", "CMF Studio palette entries are declarative");
test.assertIncludes(catalog, 'labelKey: "cmf_color_', "CMF Studio palette labels come from translations");
test.assertIncludes(admissions, 'command: "open-cmf-studio"', "opening CMF Studio is a command");
test.assert(items.some((item) => item.action === "cmf-export-usdz"), "exporting USDZ is a registered command");
test.assert(items.some((item) => item.action === "cmf-view-front"), "changing device views is a registered command");

test.finish();
