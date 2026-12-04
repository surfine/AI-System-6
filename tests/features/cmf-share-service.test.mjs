// CMF Studio short links (functions/_lib/cmf-share.mjs): only outfits the
// studio's own decoder opens cleanly are stored; the id is the outfit's; a
// card is a 1080×1350 PNG under 2 MB; nothing is overwritten; the preview
// page carries the card and the outfit's names and sends people on.
//
// The bucket here is an in-memory R2 stand-in with R2's conditional put; the
// desk e2e (tests/e2e/probe-cmf-share-loop.spec.mjs --pages) runs the same
// code against Miniflare's R2 through `wrangler pages dev`.

import { deflateSync } from "node:zlib";
import {
  CARD_HEIGHT,
  CARD_MAX_BYTES,
  CARD_WIDTH,
  RATE_LIMIT,
  canonicalOutfit,
  createShare,
  isCardPng,
  outfitId,
  serveShare,
} from "../../functions/_lib/cmf-share.mjs";

const failures = [];
const assert = (condition, message) => {
  console.log(`${condition ? "OK " : "NO "} cmf-share-service: ${message}`);
  if (!condition) failures.push(message);
};

// The full iPhone 18 Pro outfit frozen in packages/cmf-studio/tests/unit/outfit.test.ts.
const FULL = "1BADCDEBCDEBCEBGa";
const ORIGIN = "https://system6.aaronlau.me";

function bucket() {
  const objects = new Map();
  let etag = 0;
  return {
    objects,
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      return {
        etag: object.etag,
        httpEtag: `"${object.etag}"`,
        body: object.bytes,
        json: async () => JSON.parse(new TextDecoder().decode(object.bytes)),
      };
    },
    async put(key, value, options = {}) {
      const current = objects.get(key);
      if (options.onlyIf?.etagDoesNotMatch === "*" && current) return null;
      if (options.onlyIf?.etagMatches && current?.etag !== options.onlyIf.etagMatches) return null;
      const bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
      etag += 1;
      objects.set(key, { bytes, etag: String(etag), type: options.httpMetadata?.contentType });
      return { etag: String(etag) };
    },
  };
}

function cache() {
  const entries = new Map();
  return {
    entries,
    async match(url) {
      return entries.has(url) ? new Response(entries.get(url)) : undefined;
    },
    async put(url, response) {
      entries.set(url, await response.text());
    },
  };
}

function png(width = CARD_WIDTH, height = CARD_HEIGHT, padTo = 0) {
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "ascii");
    data.copy(out, 8);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const parts = [
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.alloc(16))),
  ];
  if (padTo) parts.push(chunk("tEXt", Buffer.alloc(padTo)));
  parts.push(chunk("IEND", Buffer.alloc(0)));
  return new Uint8Array(Buffer.concat(parts));
}

const post = (env, code, body, { lang = "en", ip = "203.0.113.7", rate = cache(), style = null } = {}) =>
  createShare({
    request: new Request(`${ORIGIN}/api/cmf/share?outfit=${encodeURIComponent(code)}&lang=${lang}${style === null ? "" : `&style=${encodeURIComponent(style)}`}`, {
      method: "POST",
      headers: { "Content-Type": "image/png", "CF-Connecting-IP": ip },
      body,
    }),
    env,
    cache: rate,
  });
const open = (env, path) => serveShare({ request: new Request(`${ORIGIN}/s/${path}`), env, path });

// ---- validation -------------------------------------------------------------
assert(canonicalOutfit(FULL).ok && canonicalOutfit(FULL).code === FULL, "a clean outfit decodes and re-encodes to itself");
assert(!canonicalOutfit("2BADCDEBCDEBCEBGa").ok, "an unknown version is refused");
assert(!canonicalOutfit(`${FULL.slice(0, -1)}A`).ok, "a damaged code is refused");
assert(!canonicalOutfit("<script>").ok, "a code outside base64url is refused");
assert(isCardPng(png()), "a 1080×1350 PNG is a card");
assert(!isCardPng(png(1200, 630)), "a PNG of another size is not");
assert(!isCardPng(new TextEncoder().encode("GIF89a not a png at all, padded......")), "a non-PNG is not");
assert(!isCardPng(png(CARD_WIDTH, CARD_HEIGHT, CARD_MAX_BYTES)), "a card over 2 MB is not");

// ---- creating ----------------------------------------------------------------
{
  const env = { CMF_SHARES: bucket() };
  const first = await post(env, FULL, png());
  const answer = await first.json();
  const id = await outfitId(FULL);
  assert(first.status === 201 && answer.id === id, `a share answers 201 with the outfit's own id (${answer.id})`);
  assert(answer.url === `${ORIGIN}/s/${id}`, `the short link is the origin's /s/<id> (${answer.url.length} characters)`);
  const record = JSON.parse(new TextDecoder().decode(env.CMF_SHARES.objects.get(`s/${id}.json`).bytes));
  assert(record.code === FULL && record.card === true, "the record holds the outfit and says it has a card");
  assert(Object.keys(record).sort().join() === "card,code,created,description,lang,title,v", "the record holds nothing about the sharer");
  assert(/iPhone 18 Pro/.test(record.title) && /Silicone Case/.test(record.description), `the preview names come from the catalogue: ${record.title} | ${record.description}`);

  const otherCard = png();
  otherCard[otherCard.length - 20] ^= 0xff;
  const second = await post(env, FULL, otherCard, { lang: "zh" });
  assert(second.status === 201 && (await second.json()).id === id, "sharing the same outfit again answers the same id");
  const stored = env.CMF_SHARES.objects.get(`s/${id}.png`).bytes;
  assert(Buffer.compare(Buffer.from(stored), Buffer.from(png())) === 0, "the first card is never overwritten");
  const kept = JSON.parse(new TextDecoder().decode(env.CMF_SHARES.objects.get(`s/${id}.json`).bytes));
  assert(kept.lang === "en", "nor is the first sharer's record");
}
{
  const env = { CMF_SHARES: bucket() };
  assert((await post(env, `${FULL.slice(0, -1)}A`, png())).status === 400, "a damaged outfit stores nothing (400)");
  assert((await post(env, FULL, png(1200, 630))).status === 415, "a card of the wrong size is refused (415)");
  assert((await post(env, FULL, png(CARD_WIDTH, CARD_HEIGHT, CARD_MAX_BYTES))).status === 413, "a card over the limit is refused (413)");
  assert(env.CMF_SHARES.objects.size === 0, "and nothing was written by any of them");
  const bare = await post(env, FULL, new Uint8Array());
  const id = (await bare.json()).id;
  assert(bare.status === 201 && !env.CMF_SHARES.objects.has(`s/${id}.png`), "a share without a card still gets a link");
  await post(env, FULL, png());
  assert(env.CMF_SHARES.objects.has(`s/${id}.png`), "and the first card to arrive later becomes its card");
}
{
  // The card the sharer chose is the preview: each of the desk's appearances is its own link and card.
  const env = { CMF_SHARES: bucket() };
  const aqua = await (await post(env, FULL, png(), { style: "aqua" })).json();
  const dewCard = png();
  dewCard[dewCard.length - 20] ^= 0xff;
  const dew = await (await post(env, FULL, dewCard, { style: "liquid-glass" })).json();
  assert(aqua.id !== dew.id && aqua.id !== (await outfitId(FULL)), "the same outfit in two card styles gets two links, neither the unstyled one");
  assert(aqua.id === (await outfitId(FULL, 8, "aqua|en")), "a styled id hashes the outfit with its style and language");
  const stored = env.CMF_SHARES.objects.get(`s/${dew.id}.png`).bytes;
  assert(Buffer.compare(Buffer.from(stored), Buffer.from(dewCard)) === 0, "each style keeps the card that was drawn in it");
  const record = JSON.parse(new TextDecoder().decode(env.CMF_SHARES.objects.get(`s/${aqua.id}.json`).bytes));
  assert(record.style === "aqua" && Object.keys(record).sort().join() === "card,code,created,description,lang,style,title,v", "a styled record names its style and nothing about the sharer");
  const again = await (await post(env, FULL, dewCard, { style: "aqua" })).json();
  assert(again.id === aqua.id, "sharing the same outfit in the same style answers the same link");
  assert((await post(env, FULL, png(), { style: "windows-95" })).status === 400, "a style that is not one of the desk's twelve is refused (400)");
  assert((await post(env, FULL, png(), { style: "" })).status === 400, "so is an empty style");
}
{
  // A different outfit whose short id collides takes a longer id instead of the other's place.
  const env = { CMF_SHARES: bucket() };
  const id = await outfitId(FULL);
  await env.CMF_SHARES.put(`s/${id}.json`, JSON.stringify({ v: 1, code: "1DACBFCDEBFCDAAb", lang: "en", title: "", description: "", card: false }));
  const answer = await (await post(env, FULL, png())).json();
  assert(answer.id === (await outfitId(FULL, 11)) && answer.id.startsWith(id), `a colliding id grows instead of overwriting (${answer.id})`);
}
{
  const env = { CMF_SHARES: bucket() };
  const rate = cache();
  const statuses = [];
  for (let i = 0; i <= RATE_LIMIT; i += 1) statuses.push((await post(env, FULL, png(), { rate })).status);
  assert(statuses.slice(0, RATE_LIMIT).every((status) => status === 201) && statuses.at(-1) === 429, `one address gets ${RATE_LIMIT} shares a window, then 429`);
  assert((await post(env, FULL, png(), { rate, ip: "198.51.100.9" })).status === 201, "another address is not held back by it");
  const keys = [...rate.entries.keys()];
  assert(keys.length === 2 && !keys.some((key) => key.includes("203.0.113.7") || key.includes("198.51.100.9")), "the cache keeps one hashed counter per address, never the address");
}
assert((await post({}, FULL, png())).status === 503, "without the bucket binding the service says it is unavailable (the client keeps the long link)");

// ---- opening -----------------------------------------------------------------
{
  const env = { CMF_SHARES: bucket() };
  const { id } = await (await post(env, FULL, png())).json();
  const page = await open(env, id);
  const html = await page.text();
  const target = `${ORIGIN}/?launch=cmf-studio&amp;outfit=${FULL}`;
  assert(page.status === 200 && page.headers.get("Content-Type").startsWith("text/html"), "a short link answers a page");
  assert(html.includes(`<meta property="og:image" content="${ORIGIN}/s/${id}.png">`), "its og:image is that outfit's card");
  assert(html.includes('<meta name="twitter:card" content="summary_large_image">'), "Twitter/X shows the large card");
  assert(html.includes('<meta property="og:image:width" content="1080">') && html.includes('content="1350"'), "the card's size is declared");
  assert(/<meta property="og:title" content="iPhone 18 Pro[^"]*">/.test(html) && /<title>iPhone 18 Pro/.test(html), "og:title and <title> name the device and colour (WeChat reads <title>)");
  assert(html.includes(`<meta http-equiv="refresh" content="0; url=${target}">`), "people are sent on to the desk with the full outfit");
  assert(!/<script/i.test(html), "with no script: the page's own CSP allows none");
  const card = await open(env, `${id}.png`);
  assert(card.status === 200 && card.headers.get("Content-Type") === "image/png" && /immutable/.test(card.headers.get("Cache-Control")), "the card is served as an immutable PNG");
  const gone = await open(env, "AAAAAAAA");
  assert(gone.status === 302 && gone.headers.get("Location") === `${ORIGIN}/?launch=cmf-studio`, "an unknown id still lands in the studio");
  const junk = await open(env, "../etc/passwd");
  assert(junk.status === 302, "a path that is not an id goes to the studio too");
  const bareEnv = { CMF_SHARES: bucket() };
  const bare = await (await post(bareEnv, FULL, new Uint8Array())).json();
  const bareHtml = await (await open(bareEnv, bare.id)).text();
  assert(bareHtml.includes("/assets/app-icon/app-icon-512.png") && bareHtml.includes('content="summary"'), "a share without a card previews with the desk's icon");
}

if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log("OK  cmf-share-service");
