"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ArrowUpRight, Play } from "lucide-react";
import { SeverityBadge, StatusBadge } from "@/components/ui/badge";
import { ConfidenceMeter } from "@/components/ui/confidence";
import { CATEGORY_LABEL, type DefectCategory, type DefectStatus, type Severity } from "@/lib/domain/types";
import { cn, formatTimestamp, humanize } from "@/lib/utils";
import { NoFootage } from "./no-footage";
import { evidencePath } from "@/lib/media";
import { onTabListKeyDown } from "@/lib/a11y";

export interface WorkspaceFinding {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  status: DefectStatus;
  category: DefectCategory;
  detectedAt: string;
  location: string;
  timestampSec: number;
  confidence: number;
  belowThreshold: boolean;
  evidenceImage: string | null;
}

const MARKER: Record<Severity, string> = { critical: "bg-rose-400", major: "bg-amber-400", minor: "bg-indigo-400" };
type Filter = "all" | Severity | "review";

/** Video + clickable timeline + findings list [defect-detection-evidence 4.1]. */
export function InspectionWorkspace({
  src,
  durationSec,
  findings,
  threshold,
  frames,
}: {
  src: string | null;
  durationSec: number | null;
  findings: WorkspaceFinding[];
  threshold: number;
  frames: Array<{ fileName: string; timestampSec: number }>;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [duration, setDuration] = useState<number>(durationSec ?? 0);
  const [current, setCurrent] = useState(0);

  const timelineLength = Math.max(duration, ...findings.map((f) => f.timestampSec + 1), 1);
  const counts = useMemo(
    () => ({
      all: findings.length,
      critical: findings.filter((f) => f.severity === "critical").length,
      major: findings.filter((f) => f.severity === "major").length,
      minor: findings.filter((f) => f.severity === "minor").length,
      review: findings.filter((f) => f.belowThreshold).length,
    }),
    [findings],
  );
  const shown = findings.filter((f) =>
    filter === "all" ? true : filter === "review" ? f.belowThreshold : f.severity === filter,
  );

  function seekTo(t: number, play = true) {
    const v = video.current;
    if (!v) return;
    v.currentTime = t;
    if (play) void v.play().catch(() => undefined);
    else v.pause();
  }

  function seek(f: WorkspaceFinding) {
    setActive(f.id);
    seekTo(f.timestampSec);
  }

  const evidenceFrames = new Set(findings.map((f) => f.evidenceImage));

  const tabs: Array<{ key: Filter; label: string }> = [
    { key: "all", label: "All" },
    { key: "critical", label: "Critical" },
    { key: "major", label: "Major" },
    { key: "minor", label: "Minor" },
    { key: "review", label: "Needs review" },
  ];

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <div className="xl:col-span-7">
        <div className="overflow-hidden rounded-xl border border-line bg-black">
          {src ? (
            <video
              ref={video}
              src={src}
              controls
              playsInline
              preload="metadata"
              className="aspect-video w-full"
              onLoadedMetadata={(e) =>
                Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)
              }
              onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
            />
          ) : (
            <NoFootage />
          )}
        </div>

        {/* Evidence timeline */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
            <span>Evidence timeline</span>
            <span className="font-mono tabular-nums">
              {formatTimestamp(current)} / {formatTimestamp(timelineLength)}
            </span>
          </div>
          <div className="relative h-9 rounded-lg border border-line bg-ink-900/70">
            <div
              className="absolute inset-y-0 left-0 rounded-l-lg bg-volt-500/10"
              style={{ width: `${Math.min(100, (current / timelineLength) * 100)}%` }}
              aria-hidden
            />
            {findings.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => seek(f)}
                disabled={!src}
                className={cn(
                  "group absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full p-1.5 disabled:cursor-default",
                  f.belowThreshold && "opacity-50",
                )}
                style={{ left: `${(f.timestampSec / timelineLength) * 100}%` }}
                aria-label={`${humanize(f.severity)} at ${formatTimestamp(f.timestampSec)}: ${f.title}`}
                title={`${formatTimestamp(f.timestampSec)} · ${f.title}`}
              >
                <span
                  className={cn(
                    "block h-5 w-1.5 rounded-full ring-2 ring-ink-900 transition-transform group-hover:scale-y-125",
                    MARKER[f.severity],
                    active === f.id && "scale-y-125 ring-white/80",
                  )}
                />
              </button>
            ))}
          </div>
        </div>

        {frames.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 flex items-center justify-between text-xs text-slate-400">
              <span>Analyzed frames</span>
              <span>{frames.length} frames · highlighted frames are evidence</span>
            </p>
            <ul className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 lg:grid-cols-8">
              {frames.map((fr) => {
                const isEvidence = evidenceFrames.has(fr.fileName);
                return (
                  <li key={fr.fileName}>
                    <button
                      type="button"
                      onClick={() => seekTo(fr.timestampSec, false)}
                      disabled={!src}
                      aria-label={`Show frame at ${formatTimestamp(fr.timestampSec)}${isEvidence ? ", evidence frame" : ""}`}
                      className={cn(
                        "relative block aspect-video w-full overflow-hidden rounded-md bg-ink-800 ring-1 transition disabled:cursor-default",
                        isEvidence ? "ring-2 ring-volt-400" : "opacity-70 ring-line hover:opacity-100",
                      )}
                    >
                      <img src={evidencePath(fr.fileName)} alt="" loading="lazy" className="size-full object-cover" />
                      <span className="absolute right-0.5 bottom-0.5 rounded bg-ink-950/85 px-1 font-mono text-[9px] text-white">
                        {formatTimestamp(fr.timestampSec)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <div className="xl:col-span-5">
        <div
          role="tablist"
          onKeyDown={onTabListKeyDown}
          aria-label="Filter findings"
          className="flex flex-wrap gap-1.5"
        >
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={filter === t.key}
              tabIndex={filter === t.key ? 0 : -1}
              onClick={() => setFilter(t.key)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                filter === t.key
                  ? "bg-volt-500 text-white"
                  : "bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] hover:text-white",
              )}
            >
              {t.label} <span className="tabular-nums opacity-70">{counts[t.key]}</span>
            </button>
          ))}
        </div>

        <ol className="mt-4 space-y-2.5 xl:max-h-[34rem] xl:overflow-y-auto xl:pr-1">
          {shown.length === 0 && (
            <li className="rounded-xl border border-dashed border-line-strong p-6 text-center text-sm text-slate-400">
              No findings in this view.
            </li>
          )}
          {shown.map((f) => (
            <li key={f.id}>
              <article
                className={cn(
                  "rounded-xl border bg-ink-900/60 p-3 transition-colors",
                  active === f.id ? "border-volt-400/60 bg-volt-500/5" : "border-line hover:border-line-strong",
                  (f.belowThreshold || f.status === "dismissed") && "opacity-70",
                )}
              >
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => seek(f)}
                    disabled={!src}
                    className="group relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-ink-800 ring-1 ring-line disabled:cursor-default"
                    aria-label={`Play evidence at ${formatTimestamp(f.timestampSec)}`}
                  >
                    {f.evidenceImage ? (
                      <img
                        src={evidencePath(f.evidenceImage)}
                        alt=""
                        loading="lazy"
                        className="absolute inset-0 size-full object-cover"
                      />
                    ) : (
                      <span className={cn("absolute inset-0 opacity-20", MARKER[f.severity])} aria-hidden />
                    )}
                    <span className="absolute inset-0 grid grid-cols-1 place-items-center bg-black/30 opacity-90 transition-opacity group-hover:opacity-100">
                      <span className="flex items-center gap-1 rounded-md bg-ink-950/85 px-1.5 py-0.5 font-mono text-[11px] text-white">
                        <Play className="size-3" aria-hidden />
                        {formatTimestamp(f.timestampSec)}
                      </span>
                    </span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/defects/${f.id}`} className="text-sm font-medium text-white hover:text-volt-200">
                        {f.title}
                      </Link>
                      <Link
                        href={`/defects/${f.id}`}
                        className="text-slate-500 hover:text-volt-300"
                        aria-label={`Open details for ${f.title}`}
                      >
                        <ArrowUpRight className="size-4" aria-hidden />
                      </Link>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">{f.description}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <SeverityBadge severity={f.severity} />
                      <StatusBadge status={f.status} />
                      <span className="text-[11px] text-slate-400">{CATEGORY_LABEL[f.category]}</span>
                      {f.belowThreshold && <span className="text-[11px] text-amber-300">Below threshold</span>}
                    </div>
                    <ConfidenceMeter value={f.confidence} threshold={threshold} compact className="mt-2 max-w-44" />
                  </div>
                </div>
              </article>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
