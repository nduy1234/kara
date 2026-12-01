"use client";

import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { NoFootage } from "@/components/inspections/no-footage";
import { captureFrame, loadVideo, seekTo } from "@/lib/api-client";
import { cn, formatTimestamp } from "@/lib/utils";

const OFFSETS = [-3, -1.5, 0, 1.5, 3];

/** Source video starting at the evidence moment, plus a strip of nearby frames [defect-detection-evidence 4.2]. */
export function DefectEvidence({
  src,
  timestampSec,
  poster,
}: {
  src: string | null;
  timestampSec: number;
  poster: string | null;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [frames, setFrames] = useState<Array<{ t: number; url: string }>>([]);
  const [selected, setSelected] = useState(timestampSec);
  const [stripState, setStripState] = useState<"loading" | "ready" | "unavailable">("loading");

  useEffect(() => {
    if (!src) return;
    let cancelled = false;
    const urls: string[] = [];
    (async () => {
      try {
        const v = await loadVideo(src);
        const out: Array<{ t: number; url: string }> = [];
        for (const o of OFFSETS) {
          const t = Math.max(0, timestampSec + o);
          if (out.some((f) => Math.abs(f.t - t) < 0.5)) continue;
          try {
            await seekTo(v, t);
            const blob = await captureFrame(v, 320);
            if (blob) {
              const url = URL.createObjectURL(blob);
              urls.push(url);
              out.push({ t, url });
            }
          } catch {
            // skip
          }
        }
        if (!cancelled) {
          setFrames(out);
          setStripState(out.length ? "ready" : "unavailable");
        }
      } catch {
        if (!cancelled) setStripState("unavailable");
      }
    })();
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [src, timestampSec]);

  function jump(t: number) {
    setSelected(t);
    const v = video.current;
    if (!v) return;
    v.currentTime = t;
    v.pause();
  }

  if (!src) {
    return (
      <div className="overflow-hidden rounded-xl border border-line">
        <NoFootage label="Sample defect: no video attached." />
      </div>
    );
  }

  return (
    <div>
      <div className="relative overflow-hidden rounded-xl border border-line bg-black">
        <video
          ref={video}
          src={`${src}#t=${Math.max(0, timestampSec)}`}
          poster={poster ?? undefined}
          controls
          playsInline
          preload="metadata"
          className="aspect-video w-full"
        />
        <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-ink-950/85 px-2 py-1 font-mono text-xs text-white ring-1 ring-volt-400/40 backdrop-blur">
          Evidence @ {formatTimestamp(timestampSec)}
        </span>
      </div>
      <div className="mt-3">
        <p className="mb-2 flex items-center gap-1.5 text-xs text-slate-400">
          <Camera className="size-3.5" aria-hidden /> Frames around the evidence moment
        </p>
        {stripState === "loading" && (
          <div className="grid grid-cols-5 gap-2" aria-label="Loading frames">
            {OFFSETS.map((o) => <div key={o} className="skeleton aspect-video rounded-md" />)}
          </div>
        )}
        {stripState === "unavailable" && <p className="text-xs text-slate-500">Frames are not available for this video in your browser.</p>}
        {stripState === "ready" && (
          <ul className="grid grid-cols-5 gap-2">
            {frames.map((f) => (
              <li key={f.t}>
                <button
                  type="button"
                  onClick={() => jump(f.t)}
                  aria-label={`Show frame at ${formatTimestamp(f.t)}`}
                  aria-pressed={Math.abs(selected - f.t) < 0.25}
                  className={cn(
                    "relative block aspect-video w-full overflow-hidden rounded-md ring-1 transition",
                    Math.abs(selected - f.t) < 0.25 ? "ring-2 ring-volt-400" : "ring-line hover:ring-line-strong",
                  )}
                >
                  <img src={f.url} alt="" className="size-full object-cover" />
                  <span className="absolute right-1 bottom-1 rounded bg-ink-950/85 px-1 font-mono text-[10px] text-white">{formatTimestamp(f.t)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
