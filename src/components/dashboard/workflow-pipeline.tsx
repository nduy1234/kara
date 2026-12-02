import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { WORKFLOW } from "@/components/layout/nav-items";
import { cn } from "@/lib/utils";

export interface PipelineCounts {
  inspections: number;
  /** Findings waiting for an inspector to approve or review them. */
  toReview: number;
  /** Open repair tasks on the punch list. */
  open: number;
  /** Assigned, in progress, or unresolved: with a contractor. */
  inRepair: number;
  /** Repair submitted or verification pending. */
  toVerify: number;
  verified: number;
}

/**
 * The product in one row: upload video → detect defects → punch list → coordinate → verify, with the
 * live count at each stage and a link to act on it. The busiest stage is highlighted.
 */
export function WorkflowPipeline({ c }: { c: PipelineCounts }) {
  const stages = [
    { value: c.inspections, unit: c.inspections === 1 ? "walkthrough" : "walkthroughs" },
    { value: c.toReview, unit: "to review" },
    { value: c.open, unit: "open tasks" },
    { value: c.inRepair, unit: "with contractors" },
    { value: c.toVerify, unit: "to verify", extra: `${c.verified} verified` },
  ];
  // Where the inspector's attention is needed most: review, then verify, then everything else.
  const focus = c.toReview > 0 ? 1 : c.toVerify > 0 ? 4 : c.inspections === 0 ? 0 : -1;
  return (
    <nav aria-label="Workflow" className="mb-6">
      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-5">
        {WORKFLOW.map((w, i) => {
          const s = stages[i]!;
          const Icon = w.icon;
          return (
            <li key={w.href} className="relative">
              <Link
                href={w.href}
                className={cn(
                  "group flex h-full items-center gap-3 rounded-xl border px-3 py-3 transition-colors sm:flex-col sm:items-start sm:gap-2",
                  i === focus
                    ? "border-volt-400/60 bg-volt-500/10"
                    : "border-line bg-ink-900/60 hover:border-volt-400/40",
                )}
                aria-current={i === focus ? "step" : undefined}
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <span className="grid size-5 place-items-center rounded-full bg-white/[0.06] font-mono text-[10px]">
                    {w.step}
                  </span>
                  <Icon className="size-3.5 text-volt-300" aria-hidden />
                  {w.label}
                </span>
                <span className="ml-auto text-right sm:ml-0 sm:text-left">
                  <span className="font-display text-2xl font-semibold text-white tabular-nums">{s.value}</span>
                  <span className="ml-1.5 text-xs text-slate-400">{s.unit}</span>
                  {s.extra && <span className="block text-[11px] text-emerald-300">{s.extra}</span>}
                </span>
              </Link>
              {i < WORKFLOW.length - 1 && (
                <ArrowRight
                  className="absolute top-1/2 -right-2 z-10 hidden size-3.5 -translate-y-1/2 text-slate-500 sm:block"
                  aria-hidden
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
