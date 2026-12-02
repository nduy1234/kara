/**
 * Browser-side frame extraction [video-inspection-workflow 6]. Decodes the video locally,
 * samples evenly spaced candidate frames, drops near-duplicates (camera standing still),
 * and returns JPEG frames with their timestamps. Runs only in the browser.
 */
import { FRAME_LIMITS } from "@/lib/domain/types";

export interface ExtractedFrame {
  timestampSec: number;
  blob: Blob;
  url: string; // object URL for previews; revoke when done
}

export interface ExtractOptions {
  maxFrames: number;
  /** Seconds between candidate frames before de-duplication. */
  minSpacingSec?: number;
  maxWidth?: number;
  onFrame?: (frame: ExtractedFrame, done: number, total: number) => void;
  signal?: AbortSignal;
}

export class FrameExtractionError extends Error {}

function load(src: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "auto";
    v.playsInline = true;
    const timer = setTimeout(() => reject(new FrameExtractionError("Timed out reading the video.")), 15000);
    v.onloadeddata = () => {
      clearTimeout(timer);
      resolve(v);
    };
    v.onerror = () => {
      clearTimeout(timer);
      reject(
        new FrameExtractionError(
          "This browser cannot decode the video, so frames cannot be extracted. MOV files recorded in HEVC often only play in Safari. Export as H.264 MP4 or try Safari.",
        ),
      );
    };
    v.src = src;
  });
}

function seek(v: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      v.removeEventListener("seeked", done);
      reject(new FrameExtractionError("Timed out seeking in the video."));
    }, 6000);
    function done() {
      clearTimeout(timer);
      v.removeEventListener("seeked", done);
      resolve();
    }
    v.addEventListener("seeked", done);
    v.currentTime = t;
  });
}

/* ---------- Pure planning helpers (unit-tested in tests/unit/frames.test.ts) ---------- */

/** Mean absolute luma difference (0–255) below which two frames count as near-duplicates. */
export const NEAR_DUPLICATE_THRESHOLD = 6;

/**
 * Evenly spaced candidate timestamps, oversampled (up to 2× maxFrames) so de-duplication still
 * leaves enough frames. Every timestamp is inside the video: never negative, never past the end.
 */
export function candidateTimes(durationSec: number, maxFrames: number, spacingSec = 1.5): number[] {
  const count = Math.max(1, Math.min(maxFrames * 2, Math.floor(durationSec / spacingSec) || 1));
  const lastSafe = Math.max(0, durationSec - 0.05);
  return Array.from({ length: count }, (_, i) => Math.max(0, Math.min(lastSafe, ((i + 0.5) * durationSec) / count)));
}

/** Grayscale fingerprint from RGBA pixel data (ITU-R BT.601 luma). */
export function lumaFingerprint(rgba: ArrayLike<number>): Uint8ClampedArray {
  const out = new Uint8ClampedArray(Math.floor(rgba.length / 4));
  for (let i = 0; i < out.length; i++)
    out[i] = (rgba[i * 4]! * 0.299 + rgba[i * 4 + 1]! * 0.587 + rgba[i * 4 + 2]! * 0.114) | 0;
  return out;
}

/** Mean absolute difference between two fingerprints of the same size. */
export function frameDifference(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length || a.length === 0) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]!);
  return sum / a.length;
}

/**
 * Skip a frame that looks like the last kept one, but only while the gap since that frame is small,
 * so static or slow footage still yields frames across the whole video. Never skip when there are
 * no more candidates than frames wanted.
 */
export function isSkippableDuplicate(opts: {
  difference: number;
  gapSec: number;
  maxGapSec: number;
  candidates: number;
  maxFrames: number;
}): boolean {
  return opts.difference < NEAR_DUPLICATE_THRESHOLD && opts.gapSec < opts.maxGapSec && opts.candidates > opts.maxFrames;
}

/** Keep at most `max` items, spread evenly across the list (first item always kept). */
export function spreadEvenly<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  const step = items.length / max;
  return Array.from({ length: max }, (_, i) => items[Math.floor(i * step)]!);
}

/** 16×9 grayscale fingerprint for duplicate detection. */
function fingerprint(v: HTMLVideoElement, canvas: HTMLCanvasElement): Uint8ClampedArray {
  canvas.width = 16;
  canvas.height = 9;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(v, 0, 0, 16, 9);
  return lumaFingerprint(ctx.getImageData(0, 0, 16, 9).data);
}

export async function extractFrames(
  file: File,
  opts: ExtractOptions,
): Promise<{ frames: ExtractedFrame[]; durationSec: number; width: number; height: number }> {
  const src = URL.createObjectURL(file);
  try {
    const v = await load(src);
    const duration = v.duration;
    if (!Number.isFinite(duration) || duration <= 0) throw new FrameExtractionError("Could not read the video length.");
    if (!v.videoWidth) throw new FrameExtractionError("The video has no visible picture track.");

    const times = candidateTimes(duration, opts.maxFrames, opts.minSpacingSec ?? 1.5);
    const candidates = times.length;

    const maxWidth = opts.maxWidth ?? FRAME_LIMITS.maxWidth;
    const scale = Math.min(1, maxWidth / v.videoWidth);
    const canvas = document.createElement("canvas");
    const small = document.createElement("canvas");
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    const ctx = canvas.getContext("2d")!;

    // A near-duplicate is only skipped while the gap since the last kept frame is small, so
    // static or slow footage still yields frames across the whole video.
    const maxGap = (duration / opts.maxFrames) * 1.5;
    const kept: Array<{ t: number; fp: Uint8ClampedArray; blob: Blob }> = [];
    for (let i = 0; i < times.length; i++) {
      if (opts.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      await seek(v, times[i]!);
      const fp = fingerprint(v, small);
      const prev = kept.at(-1);
      // Skip frames nearly identical to the last kept one (threshold on 0–255 luma).
      if (
        prev &&
        isSkippableDuplicate({
          difference: frameDifference(prev.fp, fp),
          gapSec: times[i]! - prev.t,
          maxGapSec: maxGap,
          candidates,
          maxFrames: opts.maxFrames,
        })
      )
        continue;
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.8));
      if (!blob) continue;
      kept.push({ t: times[i]!, fp, blob });
      opts.onFrame?.({ timestampSec: times[i]!, blob, url: URL.createObjectURL(blob) }, i + 1, times.length);
    }

    // Too many distinct frames: keep an even spread across the video.
    const chosen = spreadEvenly(kept, opts.maxFrames);
    if (chosen.length === 0) throw new FrameExtractionError("No frames could be extracted from this video.");
    return {
      frames: chosen.map((k) => ({
        timestampSec: Math.round(k.t * 100) / 100,
        blob: k.blob,
        url: URL.createObjectURL(k.blob),
      })),
      durationSec: duration,
      width: v.videoWidth,
      height: v.videoHeight,
    };
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** Append frames to a FormData as `frame:<milliseconds>` JPEG fields. */
export function appendFrames(form: FormData, frames: ExtractedFrame[]): void {
  for (const f of frames)
    form.append(`frame:${Math.round(f.timestampSec * 1000)}`, f.blob, `frame-${Math.round(f.timestampSec * 1000)}.jpg`);
}

const IMAGE_TYPES = /^image\/(jpeg|png|webp|heic|heif)$/;

/**
 * Convert uploaded photos into JPEG frames (≤ 960 px) so they go through the same validation and
 * provider path as video frames [repair-verification 1.2]. Timestamps are the photo's position (0, 1, 2…).
 */
export async function imagesToFrames(files: File[], maxFrames: number): Promise<ExtractedFrame[]> {
  if (files.length === 0) throw new FrameExtractionError("Choose at least one photo.");
  if (files.length > maxFrames) throw new FrameExtractionError(`Choose at most ${maxFrames} photos.`);
  const out: ExtractedFrame[] = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i]!;
    if (!IMAGE_TYPES.test(f.type) && !/\.(jpe?g|png|webp)$/i.test(f.name))
      throw new FrameExtractionError(`"${f.name}" is not a supported photo. Use JPEG, PNG, or WebP.`);
    if (f.size > 25 * 1024 * 1024) throw new FrameExtractionError(`"${f.name}" is larger than 25 MB.`);
    const url = URL.createObjectURL(f);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new FrameExtractionError(`"${f.name}" could not be decoded by this browser.`));
        el.src = url;
      });
      const scale = Math.min(1, FRAME_LIMITS.maxWidth / img.naturalWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
      if (!blob) throw new FrameExtractionError(`"${f.name}" could not be converted.`);
      out.push({ timestampSec: i, blob, url: URL.createObjectURL(blob) });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return out;
}
