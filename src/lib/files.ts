import "server-only";
import { randomUUID } from "node:crypto";
import { createReadStream, promises as fs, type ReadStream } from "node:fs";
import path from "node:path";
import { uploadsDir } from "@/lib/env";
import type { VideoRef } from "@/lib/domain/types";
import { HttpError } from "@/lib/http";

const ALLOWED: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};
const EXT_TO_MIME: Record<string, string> = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
const MEDIA_MIME: Record<string, string> = { ...EXT_TO_MIME, jpg: "image/jpeg" };
const FILE_NAME_RE = /^[0-9a-f-]{36}\.(mp4|mov|webm)$/;
const MEDIA_NAME_RE = /^[0-9a-f-]{36}\.(mp4|mov|webm|jpg)$/;
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;

export interface StoredVideo extends VideoRef {
  absolutePath: string;
}

function extFromName(name: string): string | null {
  const ext = name.split(".").pop()?.toLowerCase();
  return ext && ext in EXT_TO_MIME ? ext : null;
}

/** Validate and persist an uploaded video. Throws HttpError(400/413) on bad input. */
export async function saveVideo(
  file: File,
  maxUploadMb: number,
  durationSec: number | null,
): Promise<VideoRef> {
  const ext = ALLOWED[file.type] ?? extFromName(file.name);
  if (!ext) throw new HttpError(400, "Unsupported file type. Upload an MP4, MOV, or WebM video.");
  if (file.size === 0) throw new HttpError(400, "The uploaded file is empty.");
  if (file.size > maxUploadMb * 1024 * 1024) {
    throw new HttpError(413, `Video exceeds the ${maxUploadMb} MB upload limit.`);
  }

  await fs.mkdir(uploadsDir, { recursive: true });
  const fileName = `${randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(path.join(/* turbopackIgnore: true */ uploadsDir, fileName), buffer);

  return { fileName, mimeType: EXT_TO_MIME[ext]!, sizeBytes: file.size, durationSec };
}

/** Validate and persist a JPEG evidence frame. Checks the JPEG signature, not just the MIME type. */
export async function saveEvidenceImage(file: File): Promise<string> {
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    throw new HttpError(400, "Evidence images must be JPEG files under 1.5 MB.");
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
    throw new HttpError(400, "Evidence images must be JPEG files.");
  }
  await fs.mkdir(uploadsDir, { recursive: true });
  const fileName = `${randomUUID()}.jpg`;
  await fs.writeFile(path.join(/* turbopackIgnore: true */ uploadsDir, fileName), buffer);
  return fileName;
}

export function resolveVideo(video: VideoRef): StoredVideo {
  if (!FILE_NAME_RE.test(video.fileName)) throw new HttpError(400, "Invalid media file name.");
  return { ...video, absolutePath: path.join(uploadsDir, video.fileName) };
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
