// Real-browser smoke for Soundscape and ClioPaint: each window opens, does one
// real operation against the real browser engines (an audio element playing a
// generated file; a canvas receiving a stroke), and closes, with no page error.
//
//   npm run build:app && node tests/e2e/soundscape-clio-paint-smoke.spec.mjs

import { chromium } from "@playwright/test";
import { repositoryRoot } from "../../tooling/lib/paths.mjs";
import { startAppServer, stopProcess } from "../../tooling/lib/app-preview-server.mjs";
import { bootApp, createProject, dismissGuide, openWindow, runAction } from "./helpers.mjs";

const { child: server, url: baseURL } = await startAppServer(repositoryRoot);
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const problems = [];
const check = (ok, message) => {
  console.log(`${ok ? "OK " : "NO "} ${message}`);
  if (!ok) problems.push(message);
};
page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));

// A two-second 440 Hz tone as a real WAV, so the browser's own decoder plays it.
function wavBytes(seconds = 2, rate = 8000) {
  const samples = seconds * rate;
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write("RIFF", 0); buffer.writeUInt32LE(36 + samples * 2, 4); buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24); buffer.writeUInt32LE(rate * 2, 28); buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34); buffer.write("data", 36); buffer.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i += 1) buffer.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000), 44 + i * 2);
  return buffer;
}

// Remember every audio element the page creates, so the real one can be read.
await page.addInitScript(() => {
  window.__audios = [];
  const RealAudio = window.Audio;
  window.Audio = function Audio(...args) {
    const audio = new RealAudio(...args);
    window.__audios.push(audio);
    return audio;
  };
  window.Audio.prototype = RealAudio.prototype;
});

try {
  await bootApp(page);
  await dismissGuide(page);
  await createProject(page);

  // ---- Soundscape ----
  // Soundscape is an extracted app: its buttons live in the window's frame, and
  // the desk's player opens the file picker on the page.
  await openWindow(page, "soundscape");
  const app = page.frameLocator('[data-window="soundscape"] iframe');
  const chooser = page.waitForEvent("filechooser");
  await app.locator(".ss-sources .ss-btn", { hasText: /Choose Music|选择本地音乐/ }).click();
  await (await chooser).setFiles({ name: "tone.wav", mimeType: "audio/wav", buffer: wavBytes() });
  await page.waitForFunction(() => window.__audios.some((a) => a.src.startsWith("blob:") && !a.paused && a.currentTime > 0.05), undefined, { timeout: 15_000 });
  check(true, "soundscape: the browser's audio element plays the chosen file");
  check(await page.evaluate(() => navigator.mediaSession.playbackState) === "playing", "soundscape: the media session says playing");
  await app.locator(".ss-play").click();
  await page.waitForFunction(() => window.__audios.some((a) => a.src.startsWith("blob:") && a.paused), undefined, { timeout: 5_000 });
  const paused = await page.evaluate(() => ({ session: navigator.mediaSession.playbackState }));
  check(paused.session === "paused", "soundscape: pausing pauses the audio element and the media session");
  await page.evaluate(() => window.AISystem6WindowManager.closeWindow("soundscape", true));
  check(await page.locator('[data-window="soundscape"]').evaluate((el) => el.classList.contains("is-hidden")), "soundscape: the window closes");

  // ---- ClioPaint ----
  await openWindow(page, "clioPaint");
  await page.waitForFunction(() => window.AISystem6ClioPaint?.state?.().width > 0);
  const viewport = page.locator("#clio-paint-viewport");
  const box = await viewport.boundingBox();
  const origin = await page.evaluate(() => clioPaintPageOrigin());
  const x0 = box.x + origin.x + 20, y0 = box.y + origin.y + 20;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x0 + 60, y0, { steps: 6 });
  await page.mouse.up();
  const inked = () => page.evaluate(() => {
    const canvas = document.querySelector("#clio-paint-canvas");
    const data = canvas.getContext("2d").getImageData(40, 20, 1, 1).data;
    return { black: data[0] < 64 && data[3] > 0, api: window.AISystem6ClioPaint.pixel(40, 20), undo: window.AISystem6ClioPaint.state().undoDepth };
  });
  const drawn = await inked();
  check(drawn.api === 1 && drawn.undo === 1, "clio-paint: a real pointer stroke lands on the picture as one history step");
  check(drawn.black, "clio-paint: and the real canvas shows a black pixel there");
  await runAction(page, "clio-paint-undo");
  const undone = await inked();
  check(undone.api === 0 && !undone.black && undone.undo === 0, "clio-paint: undo clears the pixel on the picture and the canvas");
  await page.evaluate(() => window.AISystem6WindowManager.closeWindow("clioPaint", true));
  check(await page.locator('[data-window="clioPaint"]').evaluate((el) => el.classList.contains("is-hidden")), "clio-paint: the window closes");
} finally {
  await browser.close();
  stopProcess(server);
}
if (problems.length) {
  console.log(`\nsoundscape + clio-paint smoke failed: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log("\nsoundscape + clio-paint smoke passed.");
