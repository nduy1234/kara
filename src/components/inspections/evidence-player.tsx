"use client";

import { useRef, useState } from "react";
import { Play } from "lucide-react";
import { SeverityBadge, StatusBadge } from "@/components/ui/badge";
import type { Defect } from "@/lib/domain/types";
import { cn, formatTimestamp, percent } from "@/lib/utils";
import Link from "next/link";

/** Video player with a clickable list of defects that seeks to each evidence timestamp [defect-detection-evidence 4.1]. */
export function EvidencePlayer({
  src,
  defects,
  threshold,
}: {
  src: string | null;
  defects: Defect[];
  threshold: number;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  function seek(d: Defect) {
    setActiveId(d.id);
    const v = ref.current;
    if (!v) return;
    v.currentTime = d.timestampSec;
    void v.play().catch(() => undefined);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="lg:col-span-3">
        {src ? (
          <video ref={ref} src={src} controls playsInline preload="metadata" className="aspect-video w-full rounded-xl bg-black" />
        ) : (
          <div className="grid aspect-video w-full place-items-center rounded-xl bg-slate-900 px-6 text-center text-sm text-slate-300">
            Sample inspection: no video attached. Upload a walkthrough to see video evidence.
          </div>
        )}
      </div>
      <ol className="space-y-2 lg:col-span-2 lg:max-h-[28rem] lg:overflow-y-auto">
        {defects.length === 0 && <li className="text-sm text-slate-500">No defects detected.</li>}
        {defects.map((d) => {
          const low = d.confidence < threshold;
          return (
            <li key={d.id}>
              <div
                className={cn(
                  "rounded-lg border bg-white p-3 transition-colors",
                  activeId === d.id ? "border-brand-400 ring-2 ring-brand-500/20" : "border-slate-200",
                  (low || d.status === "dismissed") && "opacity-70",
                )}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => seek(d)}
                    disabled={!src}
                    className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-900 px-2 py-1 font-mono text-xs text-white hover:bg-brand-700 disabled:bg-slate-400"
                    aria-label={`Play evidence at ${formatTimestamp(d.timestampSec)}`}
                  >
                    <Play className="size-3" aria-hidden />
                    {formatTimestamp(d.timestampSec)}
                  </button>
                  <div className="min-w-0 flex-1">
                    <Link href={`/defects/${d.id}`} className="text-sm font-medium text-slate-900 hover:text-brand-700">
                      {d.title}
                    </Link>
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{d.description}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <SeverityBadge severity={d.severity} />
                      <StatusBadge status={d.status} />
                      <span className={cn("text-xs", low ? "text-amber-700" : "text-slate-500")}>
                        {percent(d.confidence)} confidence{low ? " · below threshold" : ""}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
