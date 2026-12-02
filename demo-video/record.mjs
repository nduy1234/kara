#!/usr/bin/env node
/**
 * Records the PhantomInspect demo video from the real, running app.
 *
 * Playwright drives the app in Chromium at 1920x1080 while the Chrome DevTools screencast saves every
 * rendered frame with its timestamp (JPEG quality 92). Narration timing comes from the TTS step: each
 * action starts when its line starts, so the editor can lay the voice on top without guessing.
 * Waiting that adds nothing (page loads, a long AI call, frame extraction) is cut with pause()/resume().
 * The pointer path, clicks and cursor visibility are logged so the editor can draw a smooth cursor.
 *
 * Output in OUT_DIR: frames/*.jpg, frames.jsonl, marks.json, report.pdf (and failure.png on error).
 * Usage: BASE_URL=http://127.0.0.1:3000 TTS_JSON=out/tts/tts.json node demo-video/record.mjs
 */
import { chromium } from "playwright";
import http from "node:http";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const BASE = (process.env.BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const OUT = path.resolve(process.env.OUT_DIR ?? path.join(here, "out/record"));
const TTS_JSON = path.resolve(process.env.TTS_JSON ?? path.join(here, "out/tts/tts.json"));
const UPLOAD_CLIP = path.resolve(process.env.UPLOAD_CLIP ?? path.join(root, "tests/fixtures/walkthrough.webm"));
const UPLOAD_TITLE = process.env.UPLOAD_TITLE ?? "Level 2 corridor walkthrough";
const INTRO_CLIP = path.resolve(process.env.INTRO_CLIP ?? UPLOAD_CLIP);
const PDFJS_DIR = process.env.PDFJS_DIR ? path.resolve(process.env.PDFJS_DIR) : null;
const CREDITS = process.env.CREDITS ?? "";
const STUDIO_PORT = Number(process.env.STUDIO_PORT ?? 4555);
const STUDIO = `http://127.0.0.1:${STUDIO_PORT}`;
const RIVERSIDE = "7c3f8a52-9d1e-4b6a-8f2c-5e1d0a9b3c47";
const W = 1920;
const H = 1080;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now() / 1000;
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 23)}]`, ...a);

// ---------------------------------------------------------------- studio file server
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".webm": "video/webm",
  ".pdf": "application/pdf",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".gif": "image/gif",
  ".wasm": "application/wasm",
  ".ftl": "text/plain; charset=utf-8",
  ".bcmap": "application/octet-stream",
  ".pfb": "application/octet-stream",
  ".ttf": "font/ttf",
  ".icc": "application/octet-stream",
};

function resolveStudio(urlPath) {
  const p = decodeURIComponent(urlPath.split("?")[0]);
  if (p === "/media/intro.webm") return INTRO_CLIP;
  if (p === "/report.pdf") return path.join(OUT, "report.pdf");
  const mounts = [
    ["/studio/", path.join(here, "studio")],
    ["/fonts/", path.join(root, "src/app/fonts")],
    ["/pdfjs/", PDFJS_DIR],
  ];
  for (const [prefix, dir] of mounts) {
    if (!dir || !p.startsWith(prefix)) continue;
    const file = path.resolve(dir, "." + p.slice(prefix.length - 1));
    if (file.startsWith(dir + path.sep)) return file;
  }
  return null;
}

const studioServer = http.createServer(async (req, res) => {
  const file = resolveStudio(req.url ?? "/");
  try {
    if (!file) throw new Error("not found");
    const st = await fs.stat(file);
    const type = MIME[path.extname(file)] ?? "application/octet-stream";
    const headers = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "no-store" };
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? "");
    if (m) {
      const start = m[1] ? Number(m[1]) : 0;
      const end = m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1;
      res.writeHead(206, {
        ...headers,
        "Content-Range": `bytes ${start}-${end}/${st.size}`,
        "Content-Length": end - start + 1,
      });
      createReadStream(file, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { ...headers, "Content-Length": st.size });
      createReadStream(file).pipe(res);
    }
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("not found");
  }
});

// ---------------------------------------------------------------- narration timing
const narration = JSON.parse(await fs.readFile(path.join(here, "narration.json"), "utf8"));
let tts;
try {
  tts = JSON.parse(await fs.readFile(TTS_JSON, "utf8"));
  log(`narration timing: ${TTS_JSON}`);
} catch {
  // Local dry runs without the TTS step: estimate 150 words per minute.
  const cues = {};
  for (const c of narration.cues) {
    const words = c.text.split(/\s+/);
    const per = 60 / 150;
    cues[c.variant ? `${c.id}.${c.variant}` : c.id] = {
      duration: words.length * per,
      words: words.map((w, i) => ({ w, s: i * per, e: (i + 1) * per })),
    };
  }
  tts = { cues, estimated: true };
  log("No TTS timing found: using estimated durations (dry run).");
}

// ---------------------------------------------------------------- screencast capture
class Screencast {
  constructor(dir) {
    this.dir = dir;
    this.frames = [];
    this.writes = new Set();
    this.n = 0;
  }
  async attach(page) {
    if (this.client) {
      await this.client.send("Page.stopScreencast").catch(() => {});
      await this.client.detach().catch(() => {});
    }
    const client = await page.context().newCDPSession(page);
    this.client = client;
    client.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
      const t = now();
      client.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
      if (this.client !== client) return;
      const i = this.n++;
      const file = path.join(this.dir, `${String(i).padStart(6, "0")}.jpg`);
      const p = fs.writeFile(file, Buffer.from(data, "base64")).finally(() => this.writes.delete(p));
      this.writes.add(p);
      this.frames.push({ i, t, ts: metadata?.timestamp ?? null });
    });
    await client.send("Page.startScreencast", {
      format: "jpeg",
      quality: 92,
      maxWidth: W,
      maxHeight: H,
      everyNthFrame: 1,
    });
  }
  async stop() {
    await this.client?.send("Page.stopScreencast").catch(() => {});
    await Promise.all([...this.writes]);
  }
}

// ---------------------------------------------------------------- clock, cues and marks
const marks = [];
const pointer = []; // [t, x, y] keyframes of the drawn cursor
let t0 = null;
let pausedAt = null;
let cueEnd = 0;
let aiMode = "demo";
const mark = (type, data = {}) => marks.push({ type, t: now(), ...data });
const sleepUntil = async (t) => {
  const ms = (t - now()) * 1000;
  if (ms > 0) await sleep(ms);
};
function pause(reason) {
  if (pausedAt) return;
  pausedAt = now();
  mark("pause", { reason });
}
function resume() {
  if (!pausedAt) return;
  const d = now() - pausedAt;
  if (cueEnd > pausedAt) cueEnd += d; // the line keeps playing across the cut
  pausedAt = null;
  mark("resume", { cut: Math.round(d * 100) / 100 });
}
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Start a narration line (after the previous one ends) and return helpers to time actions to its words. */
async function cue(id, { gap = 0.3 } = {}) {
  const key = tts.cues[`${id}.${aiMode}`] ? `${id}.${aiMode}` : id;
  const c = tts.cues[key];
  if (!c) throw new Error(`No narration audio for cue "${key}"`);
  if (pausedAt) throw new Error(`Cue ${key} started while the recording is paused`);
  await sleepUntil(cueEnd + gap);
  const start = now();
  cueEnd = start + c.duration;
  mark("cue", { id: key });
  log(`cue ${key} (${c.duration.toFixed(1)} s)`);
  const words = (c.words ?? []).filter((w) => norm(w.w));
  return {
    start,
    /** Absolute time when the nth occurrence of `word` is spoken (falls back to the line start). */
    at(word, nth = 1) {
      const target = norm(word);
      for (const match of [(w) => w === target, (w) => w.startsWith(target)]) {
        let k = 0;
        for (const w of words) if (match(norm(w.w)) && ++k === nth) return start + w.s;
      }
      log(`  (word "${word}" not found in ${key})`);
      return start;
    },
  };
}
const untilCueEnd = (extra = 0) => sleepUntil(cueEnd + extra);

// ---------------------------------------------------------------- pointer and page helpers
let mouse = { x: 1180, y: 640 };
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
function cursorOn(on) {
  mark("cursor", { on });
}

/** Glide the drawn cursor along a gentle curve, then move the real pointer there (hover states). */
async function moveTo(page, x, y, ms) {
  const dist = Math.hypot(x - mouse.x, y - mouse.y);
  ms ??= Math.min(950, Math.max(320, 260 + dist * 0.5));
  const { x: sx, y: sy } = mouse;
  const bend = Math.min(0.14, 90 / Math.max(dist, 1));
  const cx = sx + (x - sx) * 0.5 - (y - sy) * bend;
  const cy = sy + (y - sy) * 0.5 + (x - sx) * bend;
  const start = now();
  const n = Math.max(2, Math.round((ms / 1000) * 60));
  for (let i = 0; i <= n; i++) {
    const e = ease(i / n);
    pointer.push([
      start + (ms / 1000) * (i / n),
      (1 - e) ** 2 * sx + 2 * (1 - e) * e * cx + e * e * x,
      (1 - e) ** 2 * sy + 2 * (1 - e) * e * cy + e * e * y,
    ]);
  }
  await sleep(ms);
  await page.mouse.move(x, y);
  mouse = { x, y };
}

/** Drag with the real pointer (for sliders). Every step is logged for the drawn cursor. */
async function dragTo(page, x, y, ms) {
  const { x: sx, y: sy } = mouse;
  const steps = Math.max(4, Math.round(ms / 45));
  const begin = Date.now();
  for (let i = 1; i <= steps; i++) {
    const e = ease(i / steps);
    const px = sx + (x - sx) * e;
    const py = sy + (y - sy) * e;
    await page.mouse.move(px, py);
    pointer.push([now(), px, py]);
    const wait = begin + (ms * i) / steps - Date.now();
    if (wait > 0) await sleep(wait);
  }
  mouse = { x, y };
}

async function scrollTo(page, y, ms = 800, container = null) {
  await page.evaluate(
    ([y, ms, sel]) =>
      new Promise((done) => {
        const el = sel ? document.querySelector(sel) : document.scrollingElement;
        const html = document.documentElement;
        const prev = html.style.scrollBehavior;
        html.style.scrollBehavior = "auto";
        const y0 = el.scrollTop;
        const y1 = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, y));
        const t0 = performance.now();
        const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
        const step = (n) => {
          const t = Math.min(1, (n - t0) / ms);
          el.scrollTop = y0 + (y1 - y0) * ease(t);
          if (t < 1) requestAnimationFrame(step);
          else {
            html.style.scrollBehavior = prev;
            done();
          }
        };
        requestAnimationFrame(step);
      }),
    [y, ms, container],
  );
}

/** Smoothly scroll the window so the element sits at `block` (0 top … 1 bottom) of the viewport. */
async function reveal(page, locator, { block = 0.42, ms = 750, force = false } = {}) {
  await locator.waitFor({ state: "visible", timeout: 30000 });
  const b = await locator.boundingBox();
  if (!b) return;
  if (!force && b.y >= 90 && b.y + b.height <= H - 170) return;
  const y = await page.evaluate(() => document.scrollingElement.scrollTop);
  await scrollTo(page, y + b.y + b.height / 2 - H * block, ms);
}

async function hover(page, locator, opts = {}) {
  await reveal(page, locator, opts);
  const b = await locator.boundingBox();
  if (!b) throw new Error("Element is not visible");
  await moveTo(page, b.x + b.width * (opts.fx ?? 0.5), b.y + b.height * (opts.fy ?? 0.5), opts.ms);
}

async function click(page, locator, opts = {}) {
  await hover(page, locator, opts);
  await sleep(opts.pause ?? 120);
  mark("click", { x: mouse.x, y: mouse.y });
  await page.mouse.down();
  await sleep(70);
  await page.mouse.up();
  await sleep(opts.after ?? 60);
}

async function type(page, locator, text, delay = 30) {
  await click(page, locator);
  await locator.pressSequentially(text, { delay });
  const value = await locator.inputValue();
  if (value !== text) throw new Error(`Typing into the field failed: got "${value}"`);
}

const exists = async (locator) => (await locator.count()) > 0;
/** The first match that is currently on screen (badges repeat in several cards). */
async function firstVisible(locator) {
  const n = await locator.count();
  for (let i = 0; i < n; i++) {
    const b = await locator.nth(i).boundingBox();
    if (b && b.y > 60 && b.y + b.height < H - 60) return locator.nth(i);
  }
  return null;
}
const spot = (locator, ms = 2200, pad = 8) =>
  locator
    .first()
    .evaluate((el, [ms, pad]) => window.__demo?.spot(el, ms, pad), [ms, pad])
    .catch(() => {});
const veil = (page, o) => page.evaluate((o) => window.__demo?.veil(o), o).catch(() => {});

async function settle(page, extra = 250) {
  await page.waitForLoadState("load").catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.evaluate(() => window.__demo?.mount()).catch(() => {});
  await sleep(extra);
}

let screencast;
/** Fade to a chapter card, change page off-camera (the load is cut), then fade back in. */
async function chapter(page, { eyebrow = "", title = "", go, hold = 650, showCursor = true }) {
  cursorOn(false);
  await veil(page, { on: true, ms: 420, title, eyebrow });
  await sleep(title ? 560 : 440);
  if (go) {
    pause("page load");
    await go();
    await settle(page);
    await screencast.attach(page); // re-attach after a document change
    await veil(page, { on: true, ms: 0, title, eyebrow });
    await sleep(260);
    resume();
  }
  await sleep(hold);
  await veil(page, { on: false, ms: 520 });
  if (showCursor) cursorOn(true);
  await sleep(200);
}

async function api(method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(json).slice(0, 300)}`);
  return json.data;
}

const at = (t) => Math.round((t - now()) * 1000); // ms from now, for studio.run()

// ---------------------------------------------------------------- scenes
async function sceneIntro(page) {
  mark("scene", { id: "intro" });
  await page.evaluate(() => window.studio.start());
  await sleep(900);
  let c = await cue("intro-1", { gap: 0 });
  await page.evaluate(
    (s) => window.studio.run(s),
    [
      { at: at(c.start) + 60, fn: "kicker", args: ["Construction inspections today"] },
      { at: at(c.at("clipboards")) - 80, fn: "line", args: ["Clipboards."] },
      { at: at(c.at("blurry")) - 80, fn: "line", args: ["Blurry photos."] },
      { at: at(c.at("endless")) - 80, fn: "line", args: ["Endless spreadsheets."] },
    ],
  );
  await untilCueEnd();
  await page.evaluate(() => window.studio.clear());
  c = await cue("intro-2", { gap: 0.45 });
  await page.evaluate(
    (s) => window.studio.run(s),
    [
      { at: at(c.start) + 40, fn: "kicker", args: ["Repair follow-up"] },
      { at: at(c.at("says")) - 60, fn: "line", args: ["\u201cIt\u2019s fixed.\u201d"] },
      { at: at(c.at("who")) - 80, fn: "line", args: ["Who actually checks?", true] },
    ],
  );
  await untilCueEnd();
  c = await cue("intro-3", { gap: 0.5 });
  await page.evaluate(
    (s) => window.studio.run(s),
    [
      { at: at(c.at("phantom")) - 250, fn: "brand" },
      { at: at(c.at("from")) - 120, fn: "tagline" },
    ],
  );
  await untilCueEnd(0.5);
  mark("still", { name: "intro-logo" });
}

async function sceneWorkflow(page) {
  await chapter(page, {
    eyebrow: "The real app",
    title: "One workflow, end to end",
    go: () => page.goto(`${BASE}/`, { waitUntil: "load" }),
  });
  mark("scene", { id: "workflow" });
  const pipeline = page.getByRole("navigation", { name: "Workflow" }).getByRole("link");
  let c = await cue("wf-1", { gap: 0 });
  await moveTo(page, 1100, 330, 600);
  const words = ["upload", "detected", "punch", "coordinate", "verify"];
  for (let k = 0; k < words.length; k++) {
    await sleepUntil(c.at(words[k]) - 0.35);
    await hover(page, pipeline.nth(k), { ms: 380, fy: 0.62 });
  }
  mark("still", { name: "dashboard" });
  await untilCueEnd();

  c = await cue("wf-2");
  await click(page, page.getByRole("button", { name: /^Ask Phantom/ }));
  const dock = page.getByRole("dialog", { name: "Phantom assistant" });
  await dock.waitFor();
  await sleep(450);
  const nextMove = dock.getByText("My next move for you");
  if (await exists(nextMove)) {
    await spot(nextMove.locator(".."), 2200, 8);
    await hover(page, nextMove, { ms: 500 });
  }
  mark("still", { name: "phantom" });
  await untilCueEnd(0.2);
  await page.keyboard.press("Escape");

  c = await cue("wf-3");
  const mainNav = page.getByRole("navigation", { name: "Main" });
  await sleepUntil(c.at("guided") - 0.5);
  await click(page, mainNav.getByRole("link", { name: /^Guided demo/ }));
  await page.waitForURL(/\/demo$/);
  await page.getByRole("heading", { level: 1, name: /Project Riverside/ }).waitFor();
  await untilCueEnd();

  const stepButton = page.getByRole("button", { name: /^Step \d:/ });
  c = await cue("wf-4");
  await click(page, stepButton);
  await page.getByRole("button", { name: /^Step 2:/ }).waitFor();
  await sleepUntil(c.at("three") - 0.5);
  await click(page, stepButton, { ms: 300 });
  await page.getByRole("button", { name: /^Step 3:/ }).waitFor();
  await untilCueEnd();

  c = await cue("wf-5");
  await click(page, stepButton, { ms: 300 });
  await page.getByRole("button", { name: /^Step 4:/ }).waitFor();
  await sleepUntil(c.at("assign") - 0.4);
  await click(page, stepButton, { ms: 300 });
  await page.getByRole("button", { name: /^Step 5:/ }).waitFor();
  const assigned = page.getByText(/^Assigned to /);
  await reveal(page, assigned.first(), { block: 0.55, force: true, ms: 900 });
  await spot(assigned, 1800, 6);
  mark("still", { name: "guided-demo" });
  await untilCueEnd(0.2);
}

async function sceneUpload(page) {
  await chapter(page, {
    eyebrow: "AI video inspection",
    title: "Real video in. Evidence out.",
    go: () => page.goto(`${BASE}/inspections`, { waitUntil: "load" }),
  });
  mark("scene", { id: "upload" });
  let c = await cue("up-1", { gap: 0 });
  await type(page, page.locator("#title"), UPLOAD_TITLE, 22);
  await hover(page, page.locator("#projectId"), { ms: 340 });
  await page.locator("#projectId").selectOption({ label: "Harbor View Residences" });
  await type(page, page.locator("#location"), "Interior, demolition stage", 22);
  await untilCueEnd();

  c = await cue("up-2");
  const chooser = page.waitForEvent("filechooser");
  await click(page, page.locator('label[for="video"]'), { fy: 0.45 });
  await (await chooser).setFiles(UPLOAD_CLIP);
  await page.getByLabel("Video preview").waitFor();
  const progress = page.getByText(/Extracting frames|representative frames ready/).first();
  await progress.waitFor({ timeout: 30000 }).catch(() => {});
  await reveal(page, progress, { block: 0.5, ms: 700 });
  await spot(progress, 2600, 6);
  const ready = page.getByText(/representative frames ready for analysis/);
  await untilCueEnd();
  if (!(await exists(ready))) {
    pause("frame extraction");
    await ready.waitFor({ timeout: 300000 });
    await sleep(200);
    resume();
  }
  await reveal(page, ready, { block: 0.5, ms: 700 });
  await spot(ready, 1600, 6);
  mark("still", { name: "upload-frames" });

  c = await cue("up-3");
  const submit = page.getByRole("button", { name: /^Upload and (run demo inspection|inspect)$/ });
  await click(page, submit);
  const done = page.waitForURL(/\/inspections\/[0-9a-f-]{36}$/, { timeout: aiMode === "real" ? 900000 : 90000 });
  await page
    .getByText(/^Uploading|Preparing demo findings|Phantom is inspecting/)
    .first()
    .waitFor({ timeout: 15000 })
    .catch(async () => {
      if (!/\/inspections\/[0-9a-f-]{36}$/.test(page.url()))
        throw new Error("The upload did not start after clicking submit");
    });
  if (aiMode === "real") {
    await sleep(2000);
    const began = now();
    pause("AI analysis");
    await done;
    await settle(page);
    await screencast.attach(page);
    resume();
    mark("label", { text: `Real AI analysis took ${Math.round(now() - began)} s. The wait is cut.`, dur: 3.4 });
  } else {
    await done;
  }
  await page.getByRole("heading", { level: 2, name: /^(Findings \(simulated\)|AI findings)/ }).waitFor();
  await sleep(350);
  const modeBadge =
    aiMode === "real"
      ? page.getByText(/^(Google Gemini|OpenAI-compatible) · /).first()
      : page.getByText("Demo mode · simulated", { exact: true }).first();
  await reveal(page, modeBadge, { block: 0.3, ms: 600 });
  await spot(modeBadge, 3000, 7);
  await hover(page, modeBadge, { ms: 520 });
  mark("still", { name: "upload-results" });
  await sleepUntil(c.at("findings") - 0.4);
  const heading = page.getByRole("heading", { level: 2, name: /^(Findings \(simulated\)|AI findings)/ });
  await reveal(page, heading, { block: 0.14, force: true, ms: 900 });
  await spot(heading, 2200, 6);
  await untilCueEnd();

  c = await cue("up-4");
  const card = page.locator("ol article").first();
  const thumb = card.getByRole("button", { name: /^Play evidence at/ });
  await sleepUntil(c.at("timestamp") - 0.35);
  await hover(page, thumb, { ms: 500, fy: 0.62 });
  await sleepUntil(c.at("evidence") - 0.3);
  await click(page, thumb, { ms: 200 });
  await sleepUntil(c.at("explanation") - 0.3);
  await hover(page, card.locator("p").first(), { ms: 450, fx: 0.25 });
  await sleepUntil(c.at("severity") - 0.3);
  await spot(card, 2600, 6);
  await sleepUntil(c.at("confidence") - 0.3);
  await hover(page, card.getByRole("meter").first(), { ms: 450 });
  mark("still", { name: "finding-card" });
  await untilCueEnd();

  c = await cue("up-5");
  const lowCard = page
    .locator("ol article")
    .filter({ has: page.getByText("Below threshold") })
    .first();
  if (await exists(lowCard)) {
    await lowCard.scrollIntoViewIfNeeded();
    await hover(page, lowCard.getByText("Below threshold"), { ms: 600 });
    await spot(lowCard, 2400, 6);
  } else {
    await hover(page, page.locator("ol article").nth(1).getByRole("meter").first(), { ms: 600 });
  }
  await untilCueEnd(0.2);
}

async function sceneVerify(page, fireId) {
  await chapter(page, {
    eyebrow: "Repair verification",
    title: "Prove the repair.",
    go: () => page.goto(`${BASE}/demo`, { waitUntil: "load" }),
  });
  mark("scene", { id: "verify" });
  const stepButton = page.getByRole("button", { name: /^Step \d:/ });
  let c = await cue("vf-1", { gap: 0 });
  await hover(page, stepButton, { ms: 700 });
  await untilCueEnd();

  c = await cue("vf-2");
  await sleepUntil(c.at("proving") - 0.4);
  await click(page, stepButton, { ms: 250 });
  await page.getByRole("button", { name: /^Step 6:/ }).waitFor();
  await untilCueEnd();

  c = await cue("vf-3");
  await click(page, stepButton, { ms: 250 });
  const followUp = page.getByText("Follow-up", { exact: true }).first();
  await followUp.waitFor({ timeout: 30000 });
  await reveal(page, followUp, { block: 0.4, force: true, ms: 950 });
  mark("still", { name: "before-after" });
  await untilCueEnd();

  c = await cue("vf-4");
  const verified = page.getByText("Visually verified", { exact: true });
  const unresolved = page.getByText("Unresolved", { exact: true });
  await sleepUntil(c.at("visually") - 0.25);
  const v1 = await firstVisible(verified);
  if (v1) await spot(v1, 1700, 6);
  await sleepUntil(c.at("unresolved") - 0.25);
  const u1 = await firstVisible(unresolved);
  if (u1) await spot(u1, 1700, 6);
  await untilCueEnd();

  c = await cue("vf-5");
  const final = page.getByRole("status").filter({ hasText: /of 3 defects visually verified/ });
  await reveal(page, final, { block: 0.3, force: true, ms: 900 });
  await spot(final, 3200, 10);
  mark("still", { name: "two-of-three" });
  await sleepUntil(c.at("exposed") - 0.3);
  const u2 = await firstVisible(unresolved);
  if (u2) {
    await spot(u2, 2400, 6);
    await hover(page, u2, { ms: 600 });
  }
  await untilCueEnd();

  c = await cue("vf-6");
  await click(page, page.getByRole("link", { name: "Open in Verification" }).first());
  await page.waitForURL(/\/verification\?defect=/);
  await page.getByRole("heading", { level: 1, name: "Before and after" }).waitFor();
  const sliderTab = page.getByRole("tab", { name: "Slider" });
  await hover(page, sliderTab, { ms: 600 });
  await sleepUntil(c.at("or") - 0.45);
  await click(page, sliderTab, { ms: 200 });
  const slider = page.getByRole("slider", { name: "Wipe between original and follow-up" });
  await slider.waitFor();
  await reveal(page, slider, { block: 0.62, ms: 300 });
  const sb = await slider.boundingBox();
  const val = Number(await slider.inputValue().catch(() => "50")) || 50;
  const yS = sb.y + sb.height / 2;
  await moveTo(page, sb.x + (sb.width * val) / 100, yS, 300);
  await page.mouse.down();
  await dragTo(page, sb.x + sb.width * 0.12, yS, 440);
  await dragTo(page, sb.x + sb.width * 0.88, yS, 640);
  await dragTo(page, sb.x + sb.width * 0.5, yS, 320);
  await page.mouse.up();
  mark("still", { name: "slider" });
  await untilCueEnd();

  c = await cue("vf-7");
  const queueItem = page.locator(`a[href="/verification?defect=${fireId}"]`).first();
  if (await exists(queueItem)) await click(page, queueItem);
  else await page.goto(`${BASE}/verification?defect=${fireId}`);
  await page.waitForURL(new RegExp(`defect=${fireId}`));
  const sample = page.getByRole("button", { name: "Use seeded sample evidence" });
  await sample.waitFor({ timeout: 20000 });
  await click(page, sample);
  const outcome = page.getByText("Human review required", { exact: true }).first();
  await outcome.waitFor({ timeout: 60000 });
  await sleep(250);
  await reveal(page, outcome, { block: 0.32, force: true, ms: 800 });
  await spot(outcome, 2600, 8);
  mark("still", { name: "human-review" });
  await sleepUntil(c.at("person") - 0.25);
  const reason = page.getByText(/safety-critical repair, so a person must approve it/).first();
  if (await exists(reason)) await spot(reason, 2600, 6);
  await untilCueEnd();

  c = await cue("vf-8");
  const note = page
    .getByRole("note")
    .filter({ hasText: /does not certify building-code compliance/ })
    .last();
  await reveal(page, note, { block: 0.5, force: true, ms: 900 });
  await spot(note, 3200, 8);
  mark("still", { name: "disclaimer" });
  await untilCueEnd(0.2);
}

async function sceneReport(page) {
  await chapter(page, {
    eyebrow: "Inspection report",
    title: "One report. Every result.",
    go: () => page.goto(`${BASE}/projects/${RIVERSIDE}`, { waitUntil: "load" }),
  });
  mark("scene", { id: "report" });
  let c = await cue("rp-1", { gap: 0 });
  const button = page.getByRole("button", { name: "Download project report (PDF)" });
  const download = page.waitForEvent("download", { timeout: 60000 });
  await sleepUntil(c.at("click") - 0.3);
  await click(page, button);
  const file = await download;
  await file.saveAs(path.join(OUT, "report.pdf"));
  mark("still", { name: "report-button" });
  await sleepUntil(c.at("pdf") - 0.2);

  if (!PDFJS_DIR) {
    log("PDFJS_DIR is not set: skipping the PDF viewer (local dry run only).");
    await untilCueEnd(0.3);
    return;
  }
  // Open the generated file in Mozilla's pdf.js viewer. The page load is cut.
  cursorOn(false);
  await veil(page, { on: true, ms: 300 });
  await sleep(320);
  pause("open PDF");
  await page.goto(`${STUDIO}/pdfjs/web/viewer.html?file=/report.pdf#pagemode=none`, { waitUntil: "load" });
  await page.waitForFunction(() => window.PDFViewerApplication?.pdfDocument?.numPages > 0, null, {
    timeout: 30000,
  });
  await page.evaluate(() => {
    window.PDFViewerApplication.pdfViewer.currentScaleValue = "page-width";
  });
  await settle(page, 1200);
  await screencast.attach(page);
  await veil(page, { on: true, ms: 0 });
  await sleep(260);
  resume();
  await veil(page, { on: false, ms: 380 });
  mark("still", { name: "pdf-cover" });
  await untilCueEnd();

  // Scroll targets: find text in the PDF and scroll it to a position in the viewer.
  /** Position of the first occurrence of `text` at or below `after` (so the viewer only scrolls forward). */
  const find = (text, after) =>
    page.evaluate(
      async ({ text, after }) => {
        const app = window.PDFViewerApplication;
        for (let i = 1; i <= app.pdfDocument.numPages; i++) {
          const content = await (await app.pdfDocument.getPage(i)).getTextContent();
          const view = app.pdfViewer.getPageView(i - 1);
          for (const item of content.items) {
            if (!item.str || !item.str.includes(text)) continue;
            const [, y] = view.viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
            if (view.div.offsetTop + y >= after) return view.div.offsetTop + y;
          }
        }
        return null;
      },
      { text, after },
    );
  const scrollPdf = async (text, block, ms) => {
    const top = await page.$eval("#viewerContainer", (el) => el.scrollTop);
    const y = await find(text, top);
    if (y == null) return log(`  (PDF text "${text}" not found)`);
    await scrollTo(page, y - H * block, ms, "#viewerContainer");
  };

  c = await cue("rp-2");
  await scrollPdf("Detected defects and repairs", 0.1, 1700);
  mark("still", { name: "pdf-defects" });
  await sleepUntil(c.at("verification") - 0.7);
  await scrollPdf("Repair verification", 0.25, 1500);
  mark("still", { name: "pdf-verification" });
  await untilCueEnd();

  c = await cue("rp-3");
  await scrollPdf("Visual record only", 0.72, 1300);
  mark("still", { name: "pdf-footer" });
  await untilCueEnd();

  c = await cue("rp-4");
  await scrollPdf("Inspection journal", 0.18, 1500);
  mark("still", { name: "pdf-journal" });
  await untilCueEnd(0.3);
}

async function sceneOutro(page, logoSvg) {
  await chapter(page, {
    hold: 100,
    showCursor: false,
    go: async () => {
      await page.goto(`${STUDIO}/studio/outro.html`, { waitUntil: "load" });
      await settle(page, 200);
      await page.evaluate((svg) => window.studio.setLogo(svg), logoSvg);
    },
  });
  mark("scene", { id: "outro" });
  await page.evaluate(() => window.studio.start());
  await sleep(450);
  let c = await cue("out-1", { gap: 0 });
  await page.evaluate(
    (s) => window.studio.run(s),
    [
      { at: at(c.at("defect")) - 150, fn: "claim", args: [1] },
      { at: at(c.at("repair")) - 150, fn: "claim", args: [2] },
      { at: at(c.at("result")) - 150, fn: "claim", args: [3] },
    ],
  );
  await untilCueEnd();
  c = await cue("out-2", { gap: 0.4 });
  await page.evaluate(() => window.studio.links());
  await untilCueEnd(0.3);
  if (CREDITS) await page.evaluate((t) => window.studio.credits(t), CREDITS);
  mark("still", { name: "end-card" });
  await sleep(2400);
  await veil(page, { on: true, ms: 900 });
  await sleep(1000);
}

// ---------------------------------------------------------------- main
async function main() {
  if (process.env.CI && !PDFJS_DIR) throw new Error("PDFJS_DIR is required in CI");
  await fs.rm(OUT, { recursive: true, force: true });
  await fs.mkdir(path.join(OUT, "frames"), { recursive: true });
  await new Promise((r) => studioServer.listen(STUDIO_PORT, "127.0.0.1", r));

  // Off-camera setup: confirm the AI mode, create Project Riverside, put one safety-critical repair in
  // "Repair submitted" (as its contractor would), and warm up the routes.
  const { provider } = await api("GET", "/api/settings");
  aiMode = provider?.isRealAI ? "real" : "demo";
  log(`AI mode: ${aiMode} (provider ${provider?.active ?? "?"}, model ${provider?.model ?? "?"})`);
  const demo = await api("GET", "/api/demo");
  if (demo.step !== 0) await api("POST", "/api/demo", { action: "reset" });
  const defects = await api("GET", "/api/defects");
  const fire = defects.find((d) => /fire-rated/i.test(d.title));
  if (!fire) throw new Error("Seeded fire-rated defect not found");
  if (fire.status === "assigned") await api("PATCH", `/api/defects/${fire.id}`, { status: "repair_submitted" });
  for (const p of ["/", "/demo", "/inspections", "/verification", `/projects/${RIVERSIDE}`])
    await fetch(BASE + p).then((r) => r.text());

  const browser = await chromium.launch({ args: ["--force-color-profile=srgb", "--hide-scrollbars"] });
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 1,
    colorScheme: "dark",
    reducedMotion: "no-preference",
    locale: "en-US",
    timezoneId: "America/Los_Angeles",
    acceptDownloads: true,
  });
  await context.addInitScript({ path: path.join(here, "studio/overlay.js") });
  const page = await context.newPage();
  page.on("pageerror", (e) => log("page error:", e.message));
  page.on("console", (m) => m.type() === "error" && log("console error:", m.text().slice(0, 200)));
  page.setDefaultTimeout(30000);

  // The logo comes from the running app, so the title cards use the exact same artwork.
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  const logoSvg = await page
    .locator("svg[viewBox='0 0 64 64']")
    .first()
    .evaluate((el) => el.outerHTML);
  await page.goto(`${STUDIO}/studio/intro.html`, { waitUntil: "load" });
  await settle(page, 400);
  await page.evaluate((svg) => window.studio.setLogo(svg), logoSvg);
  const clipReady = await page.evaluate(
    () =>
      new Promise((r) => {
        const v = document.getElementById("bg");
        if (v.readyState >= 3) return r(true);
        v.oncanplaythrough = () => r(true);
        v.onerror = () => r(false);
        setTimeout(() => r(v.readyState >= 2), 15000);
      }),
  );
  if (!clipReady) throw new Error(`Intro clip did not load in the browser: ${INTRO_CLIP}`);
  await page.mouse.move(mouse.x, mouse.y);

  screencast = new Screencast(path.join(OUT, "frames"));
  await screencast.attach(page);
  await sleep(300);
  t0 = now();
  mark("start");
  cursorOn(false);
  pointer.push([t0, mouse.x, mouse.y]);
  let failure = null;
  try {
    await sceneIntro(page);
    await sceneWorkflow(page);
    await sceneUpload(page);
    if (aiMode === "real") {
      // Seeded sample evidence exists only in Demo mode, so the scripted verification examples run there.
      const s = await api("GET", "/api/settings");
      await api("PUT", "/api/settings", { ...s.settings, providerMode: "mock" });
      mark("label", { text: "Switched to Demo mode for the seeded verification examples", dur: 3.5 });
    }
    await sceneVerify(page, fire.id);
    await sceneReport(page);
    await sceneOutro(page, logoSvg);
  } catch (e) {
    failure = e;
    log("FAILED:", e.message);
    await page.screenshot({ path: path.join(OUT, "failure.png") }).catch(() => {});
  }
  mark("end");
  await screencast.stop();
  const frames = screencast.frames;
  await fs.writeFile(path.join(OUT, "frames.jsonl"), frames.map((f) => JSON.stringify(f)).join("\n") + "\n");
  await fs.writeFile(
    path.join(OUT, "marks.json"),
    JSON.stringify(
      {
        t0,
        aiMode,
        provider: { active: provider?.active, model: provider?.model, isRealAI: !!provider?.isRealAI },
        estimatedTiming: !!tts.estimated,
        uploadClip: path.basename(UPLOAD_CLIP),
        frames: frames.length,
        marks,
        pointer: pointer.map(([t, x, y]) => [
          Math.round(t * 1000) / 1000,
          Math.round(x * 10) / 10,
          Math.round(y * 10) / 10,
        ]),
      },
      null,
      1,
    ),
  );
  await browser.close();
  studioServer.close();
  const cut = marks.filter((m) => m.type === "resume").reduce((s, m) => s + m.cut, 0);
  log(`frames: ${frames.length}, recorded ${(now() - t0).toFixed(1)} s, cut ${cut.toFixed(1)} s`);
  if (failure) throw failure;
}

await main();
