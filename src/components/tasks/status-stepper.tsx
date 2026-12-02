import { Check } from "lucide-react";
import { DEFECT_STATUS_LABEL, PIPELINE } from "@/lib/domain/status";
import type { DefectStatus } from "@/lib/domain/types";
import { cn } from "@/lib/utils";

const BRANCH: Partial<Record<DefectStatus, { at: DefectStatus; tone: string }>> = {
  unresolved: { at: "verification_pending", tone: "bg-rose-500/15 text-rose-200 ring-rose-400/40" },
  requires_human_review: { at: "awaiting_review", tone: "bg-orange-400/15 text-orange-200 ring-orange-400/40" },
  dismissed: { at: "awaiting_review", tone: "bg-slate-400/15 text-slate-300 ring-slate-400/30" },
};

/** Horizontal repair pipeline with the current step highlighted and side branches called out. */
export function StatusStepper({ status, hadVerification }: { status: DefectStatus; hadVerification: boolean }) {
  const branch = BRANCH[status];
  const anchor = branch
    ? status === "requires_human_review" && hadVerification
      ? "verification_pending"
      : branch.at
    : status;
  const current = PIPELINE.indexOf(anchor);
  return (
    <div className="overflow-x-auto">
      <ol className="flex min-w-[640px] items-center" aria-label="Repair progress">
        {PIPELINE.map((s, i) => {
          const done = i < current || (i === current && !branch && s === "visually_verified");
          const active = i === current && !branch;
          return (
            <li key={s} className="flex flex-1 items-center last:flex-none" aria-current={active ? "step" : undefined}>
              <div className="flex flex-col items-center gap-1.5">
                <span
                  className={cn(
                    "grid size-6 place-items-center rounded-full text-[10px] font-semibold ring-1 ring-inset",
                    done && "bg-emerald-400/15 text-emerald-300 ring-emerald-400/40",
                    active && "bg-volt-500/20 text-volt-100 ring-volt-400/60 shadow-[0_0_12px_rgb(62_171_255/0.5)]",
                    !done && !active && "bg-white/5 text-slate-500 ring-line-strong",
                  )}
                >
                  {done ? <Check className="size-3" aria-hidden /> : i + 1}
                </span>
                <span
                  className={cn(
                    "w-20 text-center text-[10px] leading-tight",
                    active ? "font-semibold text-white" : done ? "text-slate-300" : "text-slate-500",
                  )}
                >
                  {DEFECT_STATUS_LABEL[s]}
                </span>
              </div>
              {i < PIPELINE.length - 1 && (
                <span
                  className={cn("mx-1 mb-5 h-px flex-1", i < current ? "bg-emerald-400/40" : "bg-line-strong")}
                  aria-hidden
                />
              )}
            </li>
          );
        })}
      </ol>
      {branch && (
        <p className={cn("mt-3 inline-flex rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset", branch.tone)}>
          Current: {DEFECT_STATUS_LABEL[status]}
        </p>
      )}
    </div>
  );
}
