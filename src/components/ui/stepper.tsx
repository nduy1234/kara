import { Check, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export interface Step {
  label: string;
  detail?: string;
}

/** Vertical progress steps. `current` is the active index; steps before it are done. */
export function Stepper({ steps, current, failed = false }: { steps: Step[]; current: number; failed?: boolean }) {
  return (
    <ol className="space-y-3" aria-label="Progress">
      {steps.map((s, i) => {
        const state = i < current ? "done" : i === current ? (failed ? "failed" : "active") : "todo";
        return (
          <li key={s.label} className="flex items-start gap-3" aria-current={state === "active" ? "step" : undefined}>
            <span
              className={cn(
                "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold ring-1 ring-inset",
                state === "done" && "bg-emerald-400/15 text-emerald-300 ring-emerald-400/40",
                state === "active" && "bg-volt-500/15 text-volt-200 ring-volt-400/50",
                state === "failed" && "bg-rose-500/15 text-rose-300 ring-rose-400/40",
                state === "todo" && "bg-white/5 text-slate-400 ring-line-strong",
              )}
            >
              {state === "done" ? (
                <Check className="size-3.5" aria-hidden />
              ) : state === "active" ? (
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
              ) : (
                i + 1
              )}
            </span>
            <div className="min-w-0">
              <p className={cn("text-sm font-medium", state === "todo" ? "text-slate-400" : "text-white")}>
                {s.label}
                <span className="sr-only"> ({state === "todo" ? "pending" : state})</span>
              </p>
              {s.detail && state !== "todo" && <p className="text-xs text-slate-400">{s.detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
