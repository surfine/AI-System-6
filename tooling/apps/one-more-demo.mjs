// node tooling/apps/one-more-demo.mjs --out <dir>      write the demo folder
// node tooling/apps/one-more-demo.mjs --check <dir>    fail (exit 1) if <dir> differs
//
// The public One More repository ships without the desk's decks and without
// its server, and still has to play when a page is opened on its own. This
// writes the small demo that makes that true:
//
//   data/one-more-take-deck.json      the Take deck, set 1 only
//   data/one-more-tune-deck.json      the cards the demo round asks
//   data/one-more-tune-evidence.json  those cards' evidence rows
//   round.json                        one fixed music round, recorded
//   authority.js                      answers /api/one-more-tune/* from round.json
//
// round.json is not written by hand. It is what the server's own module and
// routes (apps/server/server/one-more-tune.js, routes/one-more-tune.js) send
// for a fixed challenge: the round, the answer to every one of the four
// choices and to a skip for every question, and the credits path, each taken
// by calling the real route handlers with a stand-in request. The refusals
// authority.js needs are recorded from the same handlers.
//
// Determinism. The server mints its round, question and choice tokens from
// crypto.randomBytes. While recording, that one function is replaced by a
// counter-driven hash, so the same deck gives the same tokens, byte for byte;
// it is restored afterwards. Before every recorded answer the entropy counter
// is reset and the same fixed challenge is opened again, which mints the same
// tokens over a fresh round, so no answer is recorded as a "repeated" one.
// The server stamps no time into any body it sends, so none is normalised.
// The tokens are opaque and the only thing they unlock is this fixture.

import { readSource, sourceExists } from "../lib/desk-source.mjs";
import { createHash } from "node:crypto";
import crypto from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = dirname(dirname(here));
const require = createRequire(import.meta.url);

// The set the demo plays. Any number names a fixed ten; this is the one the
// demo ships.
export const CHALLENGE_ID = "1";
// Take's credits line points at a Tune card, and the Take demo set has one.
const TAKE_SET_NUMBER = 1;

const readJson = (path) => JSON.parse(readSource(join(repo, path), "utf8"));
const pretty = (value) => `${JSON.stringify(value, null, 2)}\n`;

// ---- recording from the real routes ----------------------------------------

function withDeterministicEntropy(run) {
  const real = crypto.randomBytes;
  let counter = 0;
  crypto.randomBytes = (size) => createHash("sha256").update(`one-more-demo:${counter++}`).digest().subarray(0, size);
  const reset = () => { counter = 0; };
  return Promise.resolve(run(reset)).finally(() => { crypto.randomBytes = real; });
}

// Calls a route handler the way the router does, and returns what it sent.
async function call(handler, { method = "POST", url = "/", body } = {}) {
  const payload = body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body);
  const req = Readable.from(payload ? [Buffer.from(payload)] : []);
  req.method = method;
  req.url = url;
  req.headers = { host: "localhost", "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)) };
  const sent = { status: 0, text: "" };
  const res = {
    destroyed: false,
    writableEnded: false,
    headersSent: false,
    writeHead(status) { sent.status = status; this.headersSent = true; },
    end(text) { sent.text = String(text ?? ""); this.writableEnded = true; },
  };
  await handler(req, res);
  return { status: sent.status, body: JSON.parse(sent.text) };
}

async function record() {
  const routes = require(join(repo, "apps/server/server/routes/one-more-tune.js"));
  const server = require(join(repo, "apps/server/server/one-more-tune.js"));
  const open = (extra = {}) => call(routes.handleOneMoreTuneRound, { url: "/api/one-more-tune/round", body: { challengeId: CHALLENGE_ID, ...extra } });

  return withDeterministicEntropy(async (reset) => {
    reset();
    const round = await open();
    if (round.status !== 200 || round.body.questions.length !== server.ROUND_SIZE) {
      throw new Error(`the fixed round did not open as ${server.ROUND_SIZE} questions (status ${round.status})`);
    }
    const answers = {};
    const cardIds = [];
    for (const question of round.body.questions) {
      const entry = {};
      const ask = async (key, extra) => {
        reset();
        const fresh = await open();
        if (JSON.stringify(fresh) !== JSON.stringify(round)) throw new Error("the fixed round did not reopen identically");
        entry[key] = await call(routes.handleOneMoreTuneAnswer, {
          url: "/api/one-more-tune/answer",
          body: { roundToken: round.body.roundToken, questionToken: question.token, ...extra },
        });
        if (entry[key].status !== 200 || entry[key].body.ok !== true || entry[key].body.repeated !== false) {
          throw new Error(`answer ${key} to ${question.token} was not a first, accepted answer`);
        }
      };
      for (const choice of question.choices) await ask(choice.id, { choiceToken: choice.id });
      await ask("skip", { choiceToken: "", skipped: true });
      cardIds.push(entry.skip.body.cardId);
      answers[question.token] = entry;
    }

    // Credits and the other routes. The credits route answers any well-formed
    // id the same way, so one recording stands for the round's path.
    const creditsPath = round.body.questions[0].creditsUrl;
    const credits = await call(routes.handleOneMoreTuneCredits, { method: "GET", url: creditsPath });
    const refusals = {
      postOnly: await call(routes.handleOneMoreTuneRound, { method: "GET", url: "/api/one-more-tune/round" }),
      unknownDomain: await call(routes.handleOneMoreTuneRound, { url: "/api/one-more-tune/round", body: { domain: "not_a_domain" } }),
      setNotFound: await open({ challengeId: "not-a-set" }),
      roundQuestionNotFound: await open({ questionIndex: 99 }),
      badRequest: await call(routes.handleOneMoreTuneAnswer, { url: "/api/one-more-tune/answer", body: "not json" }),
      roundNotFound: await call(routes.handleOneMoreTuneAnswer, { url: "/api/one-more-tune/answer", body: { roundToken: "none", questionToken: "none" } }),
      creditsNotFound: await call(routes.handleOneMoreTuneCredits, { method: "GET", url: "/api/one-more-tune/credits/short" }),
      mediaNotLicensed: await call(routes.handleOneMoreTuneMedia, { method: "GET", url: `/api/one-more-tune/media/${"a".repeat(20)}` }),
      mediaNotFound: await call(routes.handleOneMoreTuneMedia, { method: "GET", url: "/api/one-more-tune/media/short" }),
      previewNotFound: await call(routes.handleOneMoreTunePreview, { method: "GET", url: "/api/one-more-tune/preview?url=https%3A%2F%2Fexample.invalid%2Fx" }),
      // The router's reply for a route this copy does not have (server.js);
      // it is not made by a handler, so it is written here as the router writes it.
      notFound: { status: 404, body: { error: "Not found", request_id: "one-more-demo" } },
    };
    // The answer route's refusals need a live round to be asked of.
    reset();
    const opened = await open();
    refusals.questionNotFound = await call(routes.handleOneMoreTuneAnswer, {
      url: "/api/one-more-tune/answer",
      body: { roundToken: opened.body.roundToken, questionToken: "none" },
    });
    refusals.invalidChoice = await call(routes.handleOneMoreTuneAnswer, {
      url: "/api/one-more-tune/answer",
      body: { roundToken: opened.body.roundToken, questionToken: opened.body.questions[0].token, choiceToken: "not-a-choice" },
    });
    return { round, answers, credits, refusals, cardIds, deckVersion: round.body.deckVersion };
  });
}

// ---- the reduced decks -----------------------------------------------------

function tuneDeck(recorded) {
  const deck = readJson("apps/desktop/data/one-more-tune-deck.json");
  const take = readJson("apps/desktop/data/one-more-take-deck.json");
  const wanted = new Set(recorded.cardIds);
  // Take set 1 credits a Tune card; keep that card so the credits line stays.
  const credited = take.sets.find((set) => set.number === TAKE_SET_NUMBER)?.credits;
  if (credited) wanted.add(credited);
  const cards = deck.cards.filter((card) => wanted.has(card.id));
  const units = deck.units.filter((unit) => cards.some((card) => card.unit === unit.id));
  return { ...deck, units, cards };
}

function tuneEvidence(cards) {
  const evidence = readJson("apps/desktop/data/one-more-tune-evidence.json");
  const kept = Object.fromEntries(Object.entries(evidence.cards).filter(([id]) => cards.some((card) => card.id === id)));
  const used = Object.values(kept);
  const reasons = new Set(used.flatMap((row) => row.blocked || []));
  const sources = new Set(used.flatMap((row) => (row.evidence || []).map((item) => item.source)));
  return {
    ...evidence,
    joined: Object.keys(kept).length,
    unjoined: 0,
    note: "Demo excerpt: only the evidence rows of the cards in the demo deck.",
    reasons: Object.fromEntries(Object.entries(evidence.reasons).filter(([code]) => reasons.has(code))),
    sources: Object.fromEntries(Object.entries(evidence.sources).filter(([id]) => sources.has(id))),
    cards: kept,
  };
}

// Take set 1, the looks it draws, and no top-level note (it names a person).
function takeDeck() {
  const deck = readJson("apps/desktop/data/one-more-take-deck.json");
  const sets = deck.sets.filter((set) => set.number === TAKE_SET_NUMBER);
  const lookIds = new Set();
  const walk = (node) => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") {
      for (const [key, value] of Object.entries(node)) {
        if (key === "look" && typeof value === "string") lookIds.add(value);
        else walk(value);
      }
    }
  };
  walk(sets);
  const { note: _note, ...rest } = deck;
  return {
    ...rest,
    looks: Object.fromEntries(Object.entries(deck.looks).filter(([id]) => lookIds.has(id))),
    sets,
    anniversaries: [],
  };
}

// ---- the folder ------------------------------------------------------------

export async function buildDemo() {
  const recorded = await record();
  const tune = tuneDeck(recorded);
  const fixture = {
    format: 1,
    challengeId: CHALLENGE_ID,
    deckVersion: recorded.deckVersion,
    round: recorded.round,
    answers: recorded.answers,
    credits: recorded.credits,
    refusals: recorded.refusals,
  };
  const files = new Map([
    ["data/one-more-take-deck.json", pretty(takeDeck())],
    ["data/one-more-tune-deck.json", pretty(tune)],
    ["data/one-more-tune-evidence.json", pretty(tuneEvidence(tune.cards))],
    ["round.json", pretty(fixture)],
    ["authority.js", readSource(join(here, "one-more-demo", "authority.js"), "utf8")],
  ]);
  return { files, tune, recorded };
}

function listFiles(dir, base = dir) {
  if (!sourceExists(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path, base) : [relative(base, path).split("\\").join("/")];
  }).sort();
}

async function main(argv) {
  const mode = argv.includes("--check") ? "check" : "out";
  const dir = argv[argv.indexOf(mode === "check" ? "--check" : "--out") + 1];
  if (!dir || dir.startsWith("--")) {
    console.error("usage: one-more-demo.mjs --out <dir> | --check <dir>");
    process.exit(2);
  }
  const target = resolve(dir);
  const { files } = await buildDemo();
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
    if (!sourceExists(path)) problems.push(`missing ${name}`);
    else if (readSource(path, "utf8") !== text) problems.push(`differs ${name}`);
  }
  for (const extra of listFiles(target)) if (!files.has(extra)) problems.push(`unexpected ${extra}`);
  if (problems.length) {
    console.error(`NO  one-more demo ${target} is not what the generator writes:\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`OK  one-more demo ${target} matches (${files.size} files)`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
