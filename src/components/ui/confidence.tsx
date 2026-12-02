import { cn } from "@/lib/utils";

export function confidenceBand(value: number, threshold: number): { label: string; tone: string; bar: string } {
  if (value < threshold) return { label: "Low", tone: "text-amber-300", bar: "bg-amber-400" };
  if (value >= 0.85) return { label: "High", tone: "text-emerald-300", bar: "bg-emerald-400" };
  return { label: "Medium", tone: "text-volt-300", bar: "bg-volt-400" };
}

/** Confidence as a meter with band label and a tick at the threshold. */
export function ConfidenceMeter({
  value,
  threshold,
  className,
  compact = false,
  label = "AI confidence",
}: {
  value: number;
  threshold: number;
  className?: string;
  compact?: boolean;
  label?: string;
}) {
  const band = confidenceBand(value, threshold);
  const pct = Math.round(value * 100);
  return (
    <div className={cn("min-w-0", className)}>
      {!compact && (
        <div className="mb-1.5 flex items-baseline justify-between text-xs">
          <span className="text-slate-400">{label}</span>
          <span className={cn("font-medium tabular-nums", band.tone)}>
            {pct}% · {band.label}
          </span>
        </div>
      )}
      <div
        className="relative h-1.5 rounded-full bg-white/5"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={`${label} ${pct}%, ${band.label.toLowerCase()}`}
      >
        <div className={cn("h-1.5 rounded-full", band.bar)} style={{ width: `${pct}%` }} />
        <span
          className="absolute -top-0.5 h-2.5 w-px bg-slate-300/70"
          style={{ left: `${threshold * 100}%` }}
          title={`Threshold ${Math.round(threshold * 100)}%`}
          aria-hidden
        />
      </div>
      {compact && (
        <p className={cn("mt-1 text-[11px] tabular-nums", band.tone)}>
          {pct}% {band.label.toLowerCase()}
        </p>
      )}
    </div>
  );
}
