import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, promises as fs, type ReadStream } from "node:fs";
import path from "node:path";
import { uploadsDir } from "@/lib/env";
import { FRAME_LIMITS, type FrameRef, type VideoRef } from "@/lib/domain/types";
import { HttpError } from "@/lib/http";

const ALLOWED: Record<string, string> = {
  "video/mp4": "mp4",
  // M4V is an MPEG-4 container; it is stored and served as MP4 [video-inspection-workflow 1.2].
  "video/x-m4v": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};
const EXT_TO_MIME: Record<string, string> = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
const MEDIA_MIME: Record<string, string> = { ...EXT_TO_MIME, jpg: "image/jpeg" };
const MEDIA_NAME_RE = /^[0-9a-f-]{36}\.(mp4|mov|webm|jpg)$/;

function extFromName(name: string): string | null {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "m4v") return "mp4";
  return ext && ext in EXT_TO_MIME ? ext : null;
}

/** ISO base media (MP4, M4V) and QuickTime (MOV) files start with one of these boxes at byte 4. */
const MP4_BOXES = new Set(["ftyp", "moov", "mdat", "wide", "free", "skip", "pnot"]);

/**
 * True when the first bytes match the container the type or extension claims: the EBML header
 * `1A 45 DF A3` for WebM, or a top-level box for MP4/M4V/MOV [security-privacy-testing 2.5].
 */
export function hasVideoSignature(head: Uint8Array, ext: string): boolean {
  if (ext === "webm") return head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  if (head.length < 8) return false;
  return MP4_BOXES.has(String.fromCharCode(head[4]!, head[5]!, head[6]!, head[7]!));
}

/**
 * Check an uploaded video's type, size, and leading bytes without writing anything. Returns the
 * stored extension. Call it before saving frames so a rejected upload stores nothing
 * [video-inspection-workflow 1.13].
 */
export async function checkVideo(file: File, maxUploadMb: number): Promise<string> {
  const ext = ALLOWED[file.type] ?? extFromName(file.name);
  if (!ext) throw new HttpError(400, "Unsupported file type. Upload an MP4, M4V, MOV, or WebM video.");
  if (file.size === 0) throw new HttpError(400, "The uploaded file is empty.");
  if (file.size > maxUploadMb * 1024 * 1024) {
    throw new HttpError(413, `Video exceeds the ${maxUploadMb} MB upload limit.`);
  }
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!hasVideoSignature(head, ext)) {
    throw new HttpError(400, "The file does not look like an MP4, MOV, or WebM video. It may be damaged or renamed.");
  }
  return ext;
}

const MB = 1024 * 1024;

/**
 * Reject an upload from its declared Content-Length before the body is read into memory
 * [video-inspection-workflow 1.12]. The limit is the video limit plus room for the extracted frames
 * and multipart overhead. Requests without a length are still checked field by field afterwards.
 */
export function assertDeclaredSize(req: Request, maxUploadMb: number, maxFrames: number): void {
  const declared = Number(req.headers.get("content-length"));
  const limit = maxUploadMb * MB + maxFrames * FRAME_LIMITS.maxBytes + MB;
  if (Number.isFinite(declared) && declared > limit) {
    throw new HttpError(413, `The upload is larger than the ${maxUploadMb} MB video limit allows.`);
  }
}

/** Validate and persist an uploaded video. Throws HttpError(400/413) on bad input. */
export async function saveVideo(file: File, maxUploadMb: number, durationSec: number | null): Promise<VideoRef> {
  const ext = await checkVideo(file, maxUploadMb);

  await fs.mkdir(uploadsDir, { recursive: true });
  const fileName = `${randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(path.join(/* turbopackIgnore: true */ uploadsDir, fileName), buffer);

  return {
    fileName,
    mimeType: EXT_TO_MIME[ext]!,
    sizeBytes: file.size,
    durationSec,
    sha256: createHash("sha256").update(buffer).digest("hex"),
  };
}

/** A frame upload from the browser: JPEG bytes plus the video time it was taken at. */
export interface FrameUpload {
  timestampSec: number;
  file: File;
}

/**
 * Validate and persist extracted frames [video-inspection-workflow 6]. Checks count, the JPEG
 * signature, size, and timestamps. Returns frames sorted by time.
 */
export async function saveFrames(
  frames: FrameUpload[],
  limits: { min: number; max: number },
  durationSec: number | null,
): Promise<FrameRef[]> {
  if (frames.length < limits.min)
    throw new HttpError(
      400,
      "Attach the frames extracted from the video. Your browser may not be able to decode this file.",
    );
  if (frames.length > limits.max) throw new HttpError(400, `Attach at most ${limits.max} frames.`);
  const sorted = [...frames].sort((a, b) => a.timestampSec - b.timestampSec);
  const buffers: Buffer[] = [];
  for (const f of sorted) {
    if (!Number.isFinite(f.timestampSec) || f.timestampSec < 0)
      throw new HttpError(400, "Frame timestamps must be non-negative numbers.");
    if (durationSec !== null && f.timestampSec > durationSec + 1)
      throw new HttpError(400, "A frame timestamp is past the end of the video.");
    if (f.file.size === 0 || f.file.size > FRAME_LIMITS.maxBytes)
      throw new HttpError(400, "Each frame must be a JPEG under 1.5 MB.");
    const buf = Buffer.from(await f.file.arrayBuffer());
    if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) throw new HttpError(400, "Frames must be JPEG images.");
    if (!isCompleteJpeg(buf))
      throw new HttpError(400, "A frame is not a complete JPEG image. Extract the frames again.");
    buffers.push(buf);
  }
  await fs.mkdir(uploadsDir, { recursive: true });
  const out: FrameRef[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const fileName = `${randomUUID()}.jpg`;
    await fs.writeFile(path.join(/* turbopackIgnore: true */ uploadsDir, fileName), buffers[i]!);
    out.push({
      fileName,
      timestampSec: Math.round(sorted[i]!.timestampSec * 100) / 100,
      sha256: createHash("sha256").update(buffers[i]!).digest("hex"),
    });
  }
  return out;
}

/** A stored frame loaded for an AI provider. */
export interface FrameData {
  index: number;
  timestampSec: number;
  mimeType: "image/jpeg";
  data: Buffer;
}

/** True when a buffer starts with a JPEG start-of-image marker and ends with an end-of-image marker. */
export function isCompleteJpeg(buf: Uint8Array): boolean {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return false;
  // Allow trailing padding bytes after the end-of-image marker.
  for (let i = buf.length - 1; i > 2 && i >= buf.length - 64; i--) {
    if (buf[i] === 0xd9 && buf[i - 1] === 0xff) return true;
  }
  return false;
}

/**
 * Load stored frames for a provider. A missing, unreadable, or corrupted frame fails with a message
 * that names the frame, never a server path [video-inspection-workflow 6.9].
 */
export async function loadFrames(frames: FrameRef[]): Promise<FrameData[]> {
  return Promise.all(
    frames.map(async (f, index) => {
      if (!/^[0-9a-f-]{36}\.jpg$/.test(f.fileName)) throw new HttpError(400, "Invalid frame file name.");
      let data: Buffer;
      try {
        data = await fs.readFile(path.join(/* turbopackIgnore: true */ uploadsDir, f.fileName));
      } catch {
        throw new HttpError(500, `Stored frame ${index + 1} is missing or unreadable. Upload the video again.`);
      }
      if (!isCompleteJpeg(data)) {
        throw new HttpError(500, `Stored frame ${index + 1} is not a complete JPEG image. Upload the video again.`);
      }
      return { index, timestampSec: f.timestampSec, mimeType: "image/jpeg" as const, data };
    }),
  );
}

/** Parse `frame:<milliseconds>` multipart fields into frame uploads. */
export function framesFromForm(form: FormData): FrameUpload[] {
  const out: FrameUpload[] = [];
  for (const [key, value] of form.entries()) {
    if (!key.startsWith("frame:") || !(value instanceof File)) continue;
    const ms = Number(key.slice(6));
    if (!Number.isInteger(ms)) throw new HttpError(400, "Frame fields must be named frame:<milliseconds>.");
    out.push({ timestampSec: ms / 1000, file: value });
  }
  return out;
}

/**
 * Wrap a file stream as a web ReadableStream with backpressure. When the browser aborts
 * (common while seeking video), the file stream is destroyed instead of writing to a closed controller.
 */
function toWebStream(stream: ReadStream): ReadableStream<Uint8Array> {
  let closed = false;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      stream.on("data", (chunk) => {
        if (closed) return;
        controller.enqueue(typeof chunk === "string" ? new TextEncoder().encode(chunk) : new Uint8Array(chunk));
        if ((controller.desiredSize ?? 1) <= 0) stream.pause();
      });
      stream.on("end", () => {
        if (closed) return;
        closed = true;
        controller.close();
      });
      stream.on("error", (err) => {
        if (closed) return;
        closed = true;
        controller.error(err);
      });
    },
    pull() {
      stream.resume();
    },
    cancel() {
      closed = true;
      stream.destroy();
    },
  });
}

/** Build a streaming Response for stored media, honoring HTTP Range requests. */
export async function streamVideo(fileName: string, rangeHeader: string | null): Promise<Response> {
  if (!MEDIA_NAME_RE.test(fileName)) return new Response("Not found", { status: 404 });
  const filePath = path.join(uploadsDir, fileName);
  let size: number;
  try {
    size = (await fs.stat(filePath)).size;
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const mime = MEDIA_MIME[fileName.split(".").pop()!]!;
  const common = { "Content-Type": mime, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };

  const match = rangeHeader ? /^bytes=(\d*)-(\d*)$/.exec(rangeHeader) : null;
  if (!match) {
    const body = toWebStream(createReadStream(filePath));
    return new Response(body, { status: 200, headers: { ...common, "Content-Length": String(size) } });
  }

  let start = match[1] ? Number(match[1]) : NaN;
  let end = match[2] ? Number(match[2]) : NaN;
  if (Number.isNaN(start)) {
    // Suffix range: last N bytes.
    start = Math.max(0, size - (Number.isNaN(end) ? 0 : end));
    end = size - 1;
  } else if (Number.isNaN(end) || end >= size) {
    end = size - 1;
  }
  if (start > end || start >= size) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }

  const body = toWebStream(createReadStream(filePath, { start, end }));
  return new Response(body, {
    status: 206,
    headers: {
      ...common,
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${size}`,
    },
  });
}
