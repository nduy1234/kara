/** Browser-side helper for calling PhantomInspect API routes. */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => null)) as
    | { data?: T; error?: { message: string; issues?: Array<{ path: string; message: string }> } }
    | null;
  if (!res.ok || !body || body.error) {
    const issue = body?.error?.issues?.[0];
    const detail = issue ? ` (${issue.path ? `${issue.path}: ` : ""}${issue.message})` : "";
    throw new Error((body?.error?.message ?? `Request failed with status ${res.status}`) + detail);
  }
  return body.data as T;
}

export function jsonInit(method: string, payload: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
}

/** Read a local video file's duration in seconds, or null if the browser cannot decode it. */
export function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement("video");
    el.preload = "metadata";
    const done = (v: number | null) => {
      URL.revokeObjectURL(url);
      resolve(v);
    };
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) ? el.duration : null);
    el.onerror = () => done(null);
    el.src = url;
  });
}

/** Multipart POST with upload progress (0–1). Resolves with `data` like `api()`. */
export function uploadWithProgress<T>(url: string, body: FormData, onProgress: (fraction: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      const res = xhr.response as { data?: T; error?: { message: string } } | null;
      if (xhr.status >= 200 && xhr.status < 300 && res && !res.error) {
        onProgress(1);
        resolve(res.data as T);
      } else {
        reject(new Error(res?.error?.message ?? `Upload failed with status ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload."));
    xhr.send(body);
  });
}

/** Seek a video element and wait until the frame is ready. Rejects after `timeoutMs`. */
export function seekTo(video: HTMLVideoElement, time: number, timeoutMs = 4000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      video.removeEventListener("seeked", done);
      reject(new Error("Seek timed out"));
    }, timeoutMs);
    function done() {
      clearTimeout(timer);
      video.removeEventListener("seeked", done);
      resolve();
    }
    video.addEventListener("seeked", done);
    video.currentTime = Math.max(0, Math.min(time, Number.isFinite(video.duration) ? video.duration - 0.05 : time));
  });
}

/** Draw the current video frame to a JPEG blob (max 640 px wide). */
export function captureFrame(video: HTMLVideoElement, maxWidth = 640): Promise<Blob | null> {
  const scale = Math.min(1, maxWidth / (video.videoWidth || maxWidth));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round((video.videoWidth || maxWidth) * scale);
  canvas.height = Math.round((video.videoHeight || maxWidth * 0.5625) * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx || !video.videoWidth) return Promise.resolve(null);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.82));
}

/** Load a video URL in a detached element and resolve once metadata is available. */
export function loadVideo(src: string, timeoutMs = 8000): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "auto";
    v.playsInline = true;
    v.crossOrigin = "anonymous";
    const timer = setTimeout(() => reject(new Error("Video load timed out")), timeoutMs);
    v.onloadeddata = () => {
      clearTimeout(timer);
      resolve(v);
    };
    v.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Video could not be decoded"));
    };
    v.src = src;
  });
}
