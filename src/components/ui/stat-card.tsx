import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

const accents = {
  volt: "text-volt-300 bg-volt-500/10 ring-volt-400/20",
  amber: "text-amber-300 bg-amber-400/10 ring-amber-400/20",
  emerald: "text-emerald-300 bg-emerald-400/10 ring-emerald-400/20",
  rose: "text-rose-300 bg-rose-500/10 ring-rose-400/20",
  violet: "text-violet-300 bg-violet-400/10 ring-violet-400/20",
} as const;

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "volt",
  href,
  progress,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  accent?: keyof typeof accents;
  href?: string;
  /** 0–1, renders a thin bar under the value. */
  progress?: number | null;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium tracking-wide text-slate-400 uppercase">{label}</p>
        <span className={cn("rounded-lg p-2 ring-1 ring-inset", accents[accent])}>
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <p className="mt-3 font-display text-3xl font-semibold tracking-tight text-white tabular-nums">{value}</p>
      {progress !== undefined && progress !== null && (
        <div className="mt-3 h-1 rounded-full bg-white/5" aria-hidden>
          <div
            className="h-1 rounded-full bg-volt-400 transition-[width] duration-700"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      )}
      {hint && <p className="mt-2 text-xs text-slate-400">{hint}</p>}
    </>
  );
  const cls =
    "group block rounded-2xl border border-line bg-ink-850/85 p-5 shadow-[inset_0_1px_0_0_rgb(255_255_255/0.04)] transition-colors";
  return href ? (
    <Link href={href} className={cn(cls, "hover:border-volt-500/40 hover:bg-ink-800")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
