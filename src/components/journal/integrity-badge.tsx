import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { ChainCheck } from "@/lib/domain/journal";
import { cn } from "@/lib/utils";

/** Result of recomputing the journal's hash chain [audit-journal-history 2.4]. */
export function IntegrityBadge({ check, className }: { check: ChainCheck; className?: string }) {
  return check.ok ? (
    <p
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.06] px-3.5 py-2.5 text-xs text-emerald-100",
        className,
      )}
    >
      <ShieldCheck className="size-4 shrink-0 text-emerald-300" aria-hidden />
      <span className="font-semibold text-emerald-200">Journal verified.</span>
      {check.count} hash-chained events, none edited or removed.
      <span className="font-mono text-[11px] text-emerald-300/80" title={check.headHash}>
        head {check.headHash.slice(0, 16)}
      </span>
    </p>
  ) : (
    <p
      role="alert"
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-100",
        className,
      )}
    >
      <ShieldAlert className="size-4 shrink-0 text-rose-300" aria-hidden />
      <span className="font-semibold text-rose-200">Journal integrity check failed at event #{check.brokenAt}.</span>
      {check.reason}
    </p>
  );
}
