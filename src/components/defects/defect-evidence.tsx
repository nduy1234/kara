"use client";

import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { NoFootage } from "@/components/inspections/no-footage";
import type { FrameRef } from "@/lib/domain/types";
import { evidencePath, isSampleImage } from "@/lib/media";
import { cn, formatTimestamp } from "@/lib/utils";
import { onTabListKeyDown } from "@/lib/a11y";

/**
 * Evidence image (the analyzed frame), the source video starting at that moment, and the
 * neighbouring analyzed frames [defect-detection-evidence 4.2].
 */
export function DefectEvidence({
  src,
  timestampSec,
  evidenceImage,
  frames,
  title,
}: {
  src: string | null;
  timestampSec: number;
  evidenceImage: string | null;
  frames: FrameRef[];
  title: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [view, setView] = useState<"image" | "video">(evidenceImage ? "image" : "video");
  const [selected, setSelected] = useState<string | null>(evidenceImage);

  const idx = frames.findIndex((f) => f.fileName === evidenceImage);
  const nearby = idx >= 0 ? frames.slice(Math.max(0, idx - 2), idx + 3) : [];
  const shown = selected ?? evidenceImage;
  const shownFrame = frames.find((f) => f.fileName === shown);

  function pick(f: FrameRef) {
    setSelected(f.fileName);
    setView("image");
    if (video.current) video.current.currentTime = f.timestampSec;
  }

  if (!src && !evidenceImage) {
    return (
      <div className="overflow-hidden rounded-xl border border-line">
        <NoFootage label="No evidence attached." />
      </div>
    );
  }

  return (
    <div>
      <div role="tablist" onKeyDown={onTabListKeyDown} aria-label="Evidence view" className="mb-3 flex gap-1.5">
        {evidenceImage && (
          <button
            type="button"
            role="tab"
            aria-selected={view === "image"}
            tabIndex={view === "image" ? 0 : -1}
            onClick={() => setView("image")}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium transition-colors",
              view === "image" ? "bg-volt-500 text-white" : "bg-white/[0.04] text-slate-300 hover:text-white",
            )}
          >
            Evidence image
          </button>
        )}
        {src && (
          <button
            type="button"
            role="tab"
            aria-selected={view === "video"}
            tabIndex={view === "video" ? 0 : -1}
            onClick={() => setView("video")}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium transition-colors",
              view === "video" ? "bg-volt-500 text-white" : "bg-white/[0.04] text-slate-300 hover:text-white",
            )}
          >
            Source video
          </button>
        )}
      </div>

      <div className="relative overflow-hidden rounded-xl border border-line bg-black">
        {view === "image" && shown ? (
          <img
            loading="lazy"
            decoding="async"
            src={evidencePath(shown)}
            alt={`Evidence for ${title} at ${formatTimestamp(shownFrame?.timestampSec ?? timestampSec)}`}
            className="aspect-video w-full object-contain"
          />
        ) : src ? (
          <video
            ref={video}
            src={`${src}#t=${Math.max(0, timestampSec)}`}
            poster={evidenceImage ? evidencePath(evidenceImage) : undefined}
            controls
            playsInline
            preload="metadata"
            className="aspect-video w-full"
          />
        ) : null}
        <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-ink-950/85 px-2 py-1 font-mono text-xs text-white ring-1 ring-volt-400/40 backdrop-blur">
          {isSampleImage(shown)
            ? "Sample illustration"
            : `Evidence @ ${formatTimestamp(view === "image" ? (shownFrame?.timestampSec ?? timestampSec) : timestampSec)}`}
        </span>
      </div>

      {nearby.length > 1 && (
        <div className="mt-3">
          <p className="mb-2 flex items-center gap-1.5 text-xs text-slate-400">
            <Camera className="size-3.5" aria-hidden /> Analyzed frames around the evidence moment
          </p>
          <ul className="grid grid-cols-5 gap-2">
            {nearby.map((f) => (
              <li key={f.fileName}>
                <button
                  type="button"
                  onClick={() => pick(f)}
                  aria-label={`Show frame at ${formatTimestamp(f.timestampSec)}${f.fileName === evidenceImage ? " (evidence)" : ""}`}
                  aria-pressed={shown === f.fileName}
                  className={cn(
                    "relative block aspect-video w-full overflow-hidden rounded-md ring-1 transition",
                    shown === f.fileName ? "ring-2 ring-volt-400" : "ring-line hover:ring-line-strong",
                  )}
                >
                  <img
                    loading="lazy"
                    decoding="async"
                    src={evidencePath(f.fileName)}
                    alt=""
                    className="size-full object-cover"
                  />
                  <span className="absolute right-1 bottom-1 rounded bg-ink-950/85 px-1 font-mono text-[10px] text-white">
                    {formatTimestamp(f.timestampSec)}
                  </span>
                  {f.fileName === evidenceImage && (
                    <span className="absolute top-1 left-1 rounded bg-volt-500 px-1 text-[9px] font-semibold text-white">
                      Evidence
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
