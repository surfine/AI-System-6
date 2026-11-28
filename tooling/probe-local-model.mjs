// End-to-end proof that this Mac's desk can use its own LM Studio model.
//
//   node tooling/probe-local-model.mjs
//
// What it does, on a fresh Chromium profile against the real desk:
//   1. serves the desk from its own server on a free loopback port;
//   2. shows that the page itself cannot read LM Studio (CORS is off — the
//      state this Mac is in, not a condition the probe creates);
//   3. connects the local model through Control Panel's own code;
//   4. gets a real answer from the model for a ClioTalk message, for
//      Bureaucracy Meme's six captions (through `service.request` from its
//      frame) and for an Endfield Terminal question.
//
// There is no stub model server and no header-adding relay: every answer below
// came from the model LM Studio holds. Nothing is loaded or unloaded here; the
// probe asks the desk, and the desk asks LM Studio.
//
// Exit code 0 only when all three answered.

import { chromium } from "playwright";
import { startAppServer, stopProcess } from "./lib/app-preview-server.mjs";
import { root } from "./apps/lib.mjs";

const CLIO_QUESTION = "In one short sentence, what is a Project Hard Disk for?";
const MEME_TOPIC = "The office printer has been broken since March";
const ENDFIELD_QUESTION = "What is the Endfield archive?";
const STEP_TIMEOUT_MS = 240000;

const failures = [];
const line = (label, value) => console.log(`${label} ${value}`);
const fail = (message) => {
  failures.push(message);
  console.error(`FAIL ${message}`);
};
const firstLine = (text, limit = 220) => {
  const one = String(text || "").replace(/\s+/g, " ").trim();
  return one.length > limit ? `${one.slice(0, limit)}…` : one || "(empty)";
};
const pageRequests = [];
const isLoopbackModelRequest = (url) => /^http:\/\/(?:127\.0\.0\.1|localhost):1234\//.test(String(url || ""));

const server = await startAppServer(root, { marker: "--probe-local-model" });
let browser;
try {
  line("desk", server.url);
  browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on("request", (request) => pageRequests.push(request.url()));
  page.on("pageerror", (error) => console.error("PAGE-ERROR", String(error?.message || error).slice(0, 200)));

  await page.goto(server.url, { waitUntil: "load" });
  await page.waitForFunction(() => ["ready", "error"].includes(document.body.dataset.appReady), null, { timeout: 30000 });
  await page.waitForFunction(() => document.documentElement.dataset.deploymentProfile === "local", null, { timeout: 15000 });
  line("desk profile", await page.evaluate(() => document.documentElement.dataset.deploymentProfile));

  // 1. The premise: this page cannot read LM Studio by itself.
  const premise = await page.evaluate(async () => {
    try {
      const response = await fetch("http://127.0.0.1:1234/api/v1/models", { mode: "cors", credentials: "omit" });
      return { ok: true, status: response.status };
    } catch (error) {
      return { ok: false, error: `${error?.name || "Error"}: ${error?.message || error}` };
    }
  });
  if (premise.ok) {
    fail(`the page could read LM Studio directly (HTTP ${premise.status}); this probe is meant to run with CORS off`);
  } else {
    line("premise", `page → http://127.0.0.1:1234/api/v1/models fails: ${premise.error} (LM Studio CORS is off)`);
  }
  pageRequests.length = 0;

  // 2. Connect through Control Panel's own code (not a page-level shortcut).
  const connected = await page.evaluate(async () => {
    const data = await connectLocalLmStudio({ toggle: false });
    return data
      ? {
        transport: data.transport,
        chat: data.chatModels?.length || 0,
        embedding: data.embeddingModels?.length || 0,
        loaded: data.loaded_model || "",
        models: data.chatModels?.map((model) => model.id) || [],
        status: document.getElementById("local-connection-status")?.textContent || "",
        corsDetail: document.getElementById("local-cors-status")?.textContent || "",
        browserDetail: document.getElementById("local-browser-permission-status")?.textContent || "",
      }
      : { failed: true, status: document.getElementById("local-connection-status")?.textContent || "" };
  });
  if (connected.failed) {
    fail(`Control Panel could not connect: ${connected.status}`);
  } else {
    line("connect", `${connected.status} | transport=${connected.transport} | chat=${connected.chat} | embedding=${connected.embedding} | loaded=${connected.loaded || "(none)"}`);
    line("connect detail", `${connected.corsDetail} / ${connected.browserDetail}`);
    if (connected.transport !== "server") {
      fail(`the desk did not use its own server (transport=${connected.transport}); a CORS-off LM Studio cannot answer a page request`);
    }
    if (!connected.chat) fail("LM Studio lists no chat model, so there is nothing to ask");
  }
  const deskProxyRequests = pageRequests.filter((url) => /\/api\/local-model\?/.test(url)).length;
  const directFromPage = pageRequests.filter(isLoopbackModelRequest).length;
  line("transport", `page requests to /api/local-model: ${deskProxyRequests}; page requests to 127.0.0.1:1234: ${directFromPage}`);

  // 3. ClioTalk: one message, answered by the local model.
  const clio = { question: CLIO_QUESTION, answer: "", error: "" };
  try {
    await page.evaluate(() => window.AISystem6WindowManager?.openWindow?.("assistant"));
    await page.waitForSelector('section.window[data-window="assistant"]:not(.is-hidden) #prompt', { state: "visible", timeout: 30000 });
    await page.fill("#prompt", CLIO_QUESTION);
    await page.waitForFunction(() => {
      const send = document.querySelector("#send");
      return !!send && send.disabled === false;
    }, null, { timeout: 30000 });
    await page.click("#send");
    await page.waitForSelector("#messages .message.assistant:not(.clio-welcome):not(.pending)", { timeout: STEP_TIMEOUT_MS });
    const reply = page.locator("#messages .message.assistant:not(.clio-welcome):not(.pending)").last();
    // A failed turn is still an assistant article; its body carries
    // `.message-error`. Counting that as an answer was the first version's
    // false pass.
    if (await reply.locator(".message-error").count()) {
      clio.error = (await reply.innerText()).replace(/\s+/g, " ").trim() || "the desk showed the AI-request error card";
    }
    clio.answer = await reply.locator(".message-content").innerText();
  } catch (error) {
    clio.error = String(error?.message || error).slice(0, 300);
  }
  line("cliotalk sent", clio.question);
  if (clio.error || !String(clio.answer || "").trim()) {
    fail(`ClioTalk did not answer: ${clio.error || "empty reply"}`);
  } else {
    line("cliotalk answer", firstLine(clio.answer));
  }

  // 4. Bureaucracy Meme: the frame asks the desk service for six captions.
  const meme = { topic: MEME_TOPIC, captions: [], error: "" };
  try {
    await page.evaluate(() => window.AISystem6WindowManager?.openWindow?.("bureaucracyMeme"));
    const selector = 'section.window[data-window="bureaucracyMeme"]';
    await page.waitForSelector(`${selector}:not(.is-hidden) iframe`, { timeout: 30000 });
    const handle = await page.locator(`${selector} iframe`).elementHandle();
    const frame = await handle.contentFrame();
    await frame.waitForFunction(() => !!window.BureaucracyRuntime, null, { timeout: 30000 });
    const reply = await frame.evaluate(async (topic) => {
      try {
        const data = await window.BureaucracyRuntime.service("bureaucracyMeme.captions", {
          topic,
          tone: "senior_civil_servant",
          templateId: "cabinet-office-standoff",
          mood: "serious complaint, bureaucratic sarcasm, dry British political humour",
          imageDataUrl: "",
        });
        return data || {};
      } catch (error) {
        return { ok: false, reason: String(error?.message || error) };
      }
    }, MEME_TOPIC);
    meme.error = reply?.ok === false ? String(reply?.reason || "unavailable") : "";
    meme.captions = Array.isArray(reply?.captions) ? reply.captions : [];
    meme.provider = String(reply?.provider || "");
  } catch (error) {
    meme.error = String(error?.message || error).slice(0, 300);
  }
  line("meme sent", `${MEME_TOPIC} (bureaucracyMeme.captions through its frame)`);
  if (meme.error || meme.captions.length !== 6) {
    fail(`Bureaucracy Meme did not return six captions: ${meme.error || `${meme.captions.length} captions`}`);
  } else {
    const first = meme.captions[0] || {};
    line("meme answer", `6 captions (${meme.provider || "llm"}); first: ${firstLine(first.zh || "")} / ${firstLine(first.en || "")}`);
  }

  // 5. Endfield Terminal: one question answered by the local model.
  const endfield = { question: ENDFIELD_QUESTION, answer: "", error: "" };
  try {
    await page.evaluate(() => window.AISystem6WindowManager?.openWindow?.("endfieldTerminal"));
    const selector = 'section.window[data-window="endfieldTerminal"]';
    await page.waitForSelector(`${selector}:not(.is-hidden) iframe`, { timeout: 30000 });
    const handle = await page.locator(`${selector} iframe`).elementHandle();
    const frame = await handle.contentFrame();
    await frame.waitForSelector("#endfield-query", { timeout: 30000 });
    await frame.fill("#endfield-query", ENDFIELD_QUESTION);
    await frame.press("#endfield-query", "Enter");
    await frame.waitForSelector(".endfield-answer:not(.endfield-loading):not(.endfield-welcome), .endfield-error", { timeout: STEP_TIMEOUT_MS });
    const errorCard = await frame.$(".endfield-error");
    if (errorCard) {
      endfield.error = (await errorCard.innerText()).replace(/\s+/g, " ").trim();
    } else {
      endfield.answer = await frame.evaluate(() => {
        const answer = document.querySelector(".endfield-answer");
        if (!answer) return "";
        const bodies = [...answer.querySelectorAll(".endfield-verdict-body, .markdown-body")].map((node) => node.innerText);
        return (bodies.length ? bodies.join("\n") : answer.innerText).trim();
      });
    }
  } catch (error) {
    endfield.error = String(error?.message || error).slice(0, 300);
  }
  line("endfield sent", ENDFIELD_QUESTION);
  if (endfield.error || !String(endfield.answer || "").trim()) {
    fail(`Endfield Terminal did not answer locally: ${endfield.error || "empty reply"}`);
  } else {
    line("endfield answer", firstLine(endfield.answer));
  }

  const loopbackRequests = pageRequests.filter(isLoopbackModelRequest).length;
  if (loopbackRequests) {
    fail(`the page sent ${loopbackRequests} request(s) to 127.0.0.1:1234; with CORS off every one of them is blocked`);
  }
  line("loopback", `page requests to 127.0.0.1:1234 during the three tasks: ${loopbackRequests}`);

  if (failures.length) {
    console.error(`\nlocal model probe failed: ${failures.length} issue(s).`);
    process.exitCode = 1;
  } else {
    console.log("\nlocal model probe passed: ClioTalk, Bureaucracy Meme and Endfield Terminal all answered locally.");
  }
} finally {
  await browser?.close().catch(() => {});
  await stopProcess(server.child);
}
