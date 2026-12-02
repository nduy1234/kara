/**
 * Integration test harness. Each test file runs in its own Node process (node:test default), boots
 * the real services and JSON store against a throwaway DATA_DIR, and, when asked, points the
 * OpenAI-compatible provider at a local fake server so provider behavior (valid output, bad JSON,
 * HTTP errors, dropped connections, timeouts) can be scripted without network access or keys.
 *
 * App modules read the environment when they are first imported, so tests import them through
 * `bootApp()`, which sets the environment first.
 */
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";

export const FAKE_KEY = "sk-test-0123456789abcdefSECRET";
export const FIXTURES = path.resolve(__dirname, "../../../tests/fixtures");

/* ---------- Fake OpenAI-compatible server ---------- */

export interface FakeRequest {
  path: string;
  headers: IncomingHttpHeaders;
  body: {
    model?: string;
    messages?: Array<{ content: Array<{ type: string; text?: string; image_url?: { url: string } }> }>;
    /** Gemini generateContent body. */
    contents?: Array<{ parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> }>;
  };
}

export type FakeReply =
  | { status?: number; json?: unknown; text?: string; headers?: Record<string, string>; delayMs?: number }
  | "hang"
  | "drop";

export class FakeOpenAI {
  readonly requests: FakeRequest[] = [];
  private readonly replies: FakeReply[] = [];
  private readonly sockets = new Set<Socket>();
  private server!: Server;
  url = "";

  /** Forget recorded requests and queued replies. */
  clear(): void {
    this.requests.length = 0;
    this.replies.length = 0;
  }

  /** Queue replies; each request takes the next one. With none queued the server answers 500. */
  reply(...replies: FakeReply[]): this {
    this.replies.push(...replies);
    return this;
  }

  /** A Gemini generateContent response whose text is `content` (an object is JSON-encoded). */
  static gemini(content: unknown): FakeReply {
    const text = typeof content === "string" ? content : JSON.stringify(content);
    return { json: { candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }] } };
  }

  /** Root URL without the OpenAI `/v1` suffix (for GOOGLE_GEMINI_BASE_URL). */
  get root(): string {
    return this.url.replace(/\/v1$/, "");
  }

  /** A chat completion whose message content is `content` (an object is JSON-encoded). */
  static completion(content: unknown): FakeReply {
    return {
      json: { choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }] },
    };
  }

  async start(): Promise<this> {
    this.server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        let body: FakeRequest["body"] = {};
        try {
          body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
          // keep {}
        }
        this.requests.push({ path: req.url ?? "", headers: req.headers, body });
        const reply = this.replies.shift() ?? { status: 500, json: { error: { message: "no reply queued" } } };
        if (reply === "hang") return;
        if (reply === "drop") {
          req.socket.destroy();
          return;
        }
        const send = () => {
          res.writeHead(reply.status ?? 200, { "Content-Type": "application/json", ...reply.headers });
          res.end(reply.text ?? JSON.stringify(reply.json ?? {}));
        };
        if (reply.delayMs) setTimeout(send, reply.delayMs);
        else send();
      });
    });
    this.server.on("connection", (s) => {
      this.sockets.add(s);
      s.on("close", () => this.sockets.delete(s));
    });
    await new Promise<void>((r) => this.server.listen(0, "127.0.0.1", r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v1`;
    return this;
  }

  /** Text parts of the most recent request (prompt and image labels). */
  lastText(): string[] {
    const req = this.requests.at(-1);
    return (req?.body.messages ?? []).flatMap((m) => m.content.filter((c) => c.type === "text").map((c) => c.text!));
  }

  /** Number of images in the most recent request. */
  lastImageCount(): number {
    const req = this.requests.at(-1);
    return (req?.body.messages ?? []).flatMap((m) => m.content.filter((c) => c.type === "image_url")).length;
  }

  async stop(): Promise<void> {
    for (const s of this.sockets) s.destroy();
    await new Promise<void>((r) => this.server.close(() => r()));
  }
}

/* ---------- App boot ---------- */

export interface BootOptions {
  /** Configure OPENAI_API_KEY and point OPENAI_BASE_URL at a fake server. */
  fakeOpenAI?: boolean;
  /** Configure GEMINI_API_KEY and point the Gemini SDK (GOOGLE_GEMINI_BASE_URL) at a fake server. */
  fakeGemini?: boolean;
  /** AI_TIMEOUT_SEC (the app enforces at least 5). */
  aiTimeoutSec?: number;
}

export async function bootApp(opts: BootOptions = {}) {
  const dataDir = mkdtempSync(path.join(tmpdir(), "phantom-it-"));
  for (const k of [
    "GEMINI_API_KEY",
    "OPENAI_API_KEY",
    "OPENAI_BASE_URL",
    "GOOGLE_GEMINI_BASE_URL",
    "AI_TIMEOUT_SEC",
    "GEMINI_MODEL",
    "OPENAI_MODEL",
  ])
    delete process.env[k];
  process.env.DATA_DIR = dataDir;
  let fake: FakeOpenAI | null = null;
  if (opts.fakeOpenAI) {
    fake = await new FakeOpenAI().start();
    process.env.OPENAI_API_KEY = FAKE_KEY;
    process.env.OPENAI_BASE_URL = fake.url;
  }
  if (opts.fakeGemini) {
    fake = await new FakeOpenAI().start();
    process.env.GEMINI_API_KEY = FAKE_KEY;
    process.env.GOOGLE_GEMINI_BASE_URL = fake.root;
  }
  if (opts.aiTimeoutSec) process.env.AI_TIMEOUT_SEC = String(opts.aiTimeoutSec);

  const [
    inspections,
    defects,
    verifications,
    settings,
    coordinator,
    contractors,
    audit,
    journal,
    reports,
    projects,
    store,
  ] = await Promise.all([
    import("@/lib/services/inspections"),
    import("@/lib/services/defects"),
    import("@/lib/services/verifications"),
    import("@/lib/services/settings"),
    import("@/lib/services/coordinator"),
    import("@/lib/services/contractors"),
    import("@/lib/services/audit"),
    import("@/lib/services/journal"),
    import("@/lib/services/reports"),
    import("@/lib/services/projects"),
    import("@/lib/store/json-store"),
  ]);

  /** Fresh seeded database: clear the in-memory store and the data directory. */
  async function reset(): Promise<void> {
    const state = (globalThis as unknown as Record<string, { db: unknown; queue: Promise<unknown> } | undefined>)
      .__phantominspect_store__;
    if (state) {
      await state.queue.catch(() => undefined);
      state.db = null;
      state.queue = Promise.resolve();
    }
    rmSync(dataDir, { recursive: true, force: true });
    fake?.clear();
  }

  async function shutdown(): Promise<void> {
    await fake?.stop();
    rmSync(dataDir, { recursive: true, force: true });
  }

  /** File names currently in DATA_DIR/uploads. */
  function uploads(): string[] {
    try {
      return readdirSync(path.join(dataDir, "uploads")).sort();
    } catch {
      return [];
    }
  }

  /** The database as saved on disk. */
  function savedDb(): { audit: Array<{ action: string; message: string; hash: string }> } & Record<string, unknown> {
    return JSON.parse(readFileSync(path.join(dataDir, "db.json"), "utf8"));
  }

  return {
    dataDir,
    fake,
    reset,
    shutdown,
    uploads,
    savedDb,
    inspections,
    defects,
    verifications,
    settings,
    coordinator,
    contractors,
    audit,
    journal,
    reports,
    projects,
    store,
  };
}

export type App = Awaited<ReturnType<typeof bootApp>>;

/* ---------- Upload builders ---------- */

/** A minimal complete JPEG: start-of-image marker, filler, end-of-image marker. */
export function jpegBytes(seed = 1, size = 256): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size + 6);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  bytes.fill(seed % 250, 4, size + 4);
  bytes.set([0xff, 0xd9], size + 4);
  return bytes;
}

export const jpegFile = (seed = 1, size = 256) =>
  new File([jpegBytes(seed, size)], `f${seed}.jpg`, { type: "image/jpeg" });

/** `count` frame uploads spread over `durationSec`. */
export function frameUploads(count: number, durationSec = 30) {
  return Array.from({ length: count }, (_, i) => ({
    timestampSec: Math.round(((i + 0.5) * durationSec * 100) / count) / 100,
    file: jpegFile(i + 1),
  }));
}

export function fixtureFile(name: string, type: string): File {
  return new File([readFileSync(path.join(FIXTURES, name))], name, { type });
}

/**
 * Bytes of a video-like file with the right container header (EBML for WebM, an `ftyp` box for
 * MP4/MOV). The server checks only the header; frames are extracted in the browser.
 */
export function videoBytes(webm: boolean, size = 4096): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size).fill(7);
  const head = webm ? [0x1a, 0x45, 0xdf, 0xa3] : [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]; // ....ftyp
  if (size >= head.length) bytes.set(head);
  return bytes;
}

export const videoFile = (type = "video/webm", name = "walk.webm", size = 4096) =>
  new File([videoBytes(/webm/i.test(type) || /\.webm$/i.test(name), size)], name, { type });

/** Multipart body as the browser sends it: `video`, metadata, and `frame:<ms>` JPEG fields. */
export function uploadForm(
  fields: Record<string, string | number>,
  video: File | null,
  frames: Array<{ timestampSec: number; file: File }>,
): FormData {
  const form = new FormData();
  if (video) form.set("video", video);
  for (const [k, v] of Object.entries(fields)) form.set(k, String(v));
  for (const f of frames) form.append(`frame:${Math.round(f.timestampSec * 1000)}`, f.file, f.file.name);
  return form;
}

/** A request as Next.js hands it to a route handler, sent by a script or same-origin page. */
export function request(
  url: string,
  init: { method?: string; body?: BodyInit; json?: unknown } = {},
  headers: Record<string, string> = {},
): NextRequest {
  const { json, method, body } = init;
  return new NextRequest(`http://localhost:3000${url}`, {
    method,
    headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
    body: json !== undefined ? JSON.stringify(json) : body,
  });
}

/** Route context with params, as Next.js passes it. */
export const params = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) });

/** Read a JSON API response. */
export async function body<T = unknown>(
  res: Response,
): Promise<{ status: number; data: T; error?: { message: string } }> {
  const json = (await res.json()) as { data: T; error?: { message: string } };
  return { status: res.status, data: json.data, error: json.error };
}

/** A valid analysis result for `frameCount` frames. */
export function analysis(findings: Array<Partial<Record<string, unknown>>>) {
  return {
    summary: "Frames show a corridor with a few visible issues.",
    findings: findings.map((f, i) => ({
      title: `Finding ${i + 1}`,
      description: "Visible in the frame.",
      category: "wall_crack",
      severity: "minor",
      location: "corridor",
      frameIndex: 0,
      confidence: 0.9,
      recommendation: "Repair it.",
      ...f,
    })),
  };
}

/**
 * Upload an inspection and analyze it with scripted findings (needs `fakeOpenAI`). Returns the
 * inspection and its repair tasks in the order of `findings`.
 */
export async function seedTasks(app: App, findings: Array<Partial<Record<string, unknown>>>, frames = 3) {
  const projectId = (await app.store.readDb()).projects[0]!.id;
  const inspection = await app.inspections.createInspection({
    file: videoFile(),
    frames: frameUploads(frames, 30),
    title: "Scripted walkthrough",
    projectId,
    location: "Level 4",
    inspector: "QA",
    durationSec: 30,
  });
  app.fake!.reply(FakeOpenAI.completion(analysis(findings)));
  await app.inspections.analyzeInspection(inspection.id);
  const db = await app.store.readDb();
  const tasks = findings.map((_, i) => {
    const title = (findings[i]!.title as string | undefined) ?? `Finding ${i + 1}`;
    return db.defects.find((d) => d.inspectionId === inspection.id && d.title === title && !d.supersededAt)!;
  });
  return { inspection, tasks, projectId };
}

/** Assert that a promise rejects with an HttpError of `status` whose message matches. */
export async function rejectsWith(promise: Promise<unknown>, status: number, message?: RegExp): Promise<void> {
  await assert.rejects(promise, (err: { status?: number; message: string }) => {
    assert.equal(err.status, status, err.message);
    if (message) assert.match(err.message, message);
    return true;
  });
}
