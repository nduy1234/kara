/** Browser-side helper for calling PhantomInspect API routes. */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => null)) as {
    data?: T;
    error?: { message: string; issues?: Array<{ path: string; message: string }> };
  } | null;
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
export function uploadWithProgress<T>(
  url: string,
  body: FormData,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    if (signal) {
      if (signal.aborted) return reject(new DOMException("Upload cancelled", "AbortError"));
      signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }
    xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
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
        const fallback =
          xhr.status === 413
            ? "The upload is larger than the server accepts."
            : `Upload failed with status ${xhr.status}.`;
        reject(new Error(res?.error?.message ?? fallback));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload. Check your connection and try again."));
    xhr.send(body);
  });
}
