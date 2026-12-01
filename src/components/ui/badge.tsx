import type { ReactNode } from "react";
import { DEFECT_STATUS_LABEL } from "@/lib/domain/status";
import type { DefectStatus, InspectionStatus, Severity, Verdict } from "@/lib/domain/types";
import { cn, humanize } from "@/lib/utils";

type Tone = "slate" | "red" | "amber" | "sky" | "green" | "brand" | "violet";

const tones: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  sky: "bg-sky-50 text-sky-700 ring-sky-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  brand: "bg-brand-50 text-brand-700 ring-brand-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
};

export function Badge({ tone = "slate", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const severityTone: Record<Severity, Tone> = { critical: "red", major: "amber", minor: "sky" };
export function SeverityBadge({ severity }: { severity: Severity }) {
  return <Badge tone={severityTone[severity]}>{humanize(severity)}</Badge>;
}

const statusTone: Record<DefectStatus, Tone> = {
  open: "slate",
  assigned: "brand",
  in_progress: "violet",
  ready_for_verification: "amber",
  verified: "green",
  dismissed: "slate",
};
export function StatusBadge({ status }: { status: DefectStatus }) {
  return <Badge tone={statusTone[status]}>{DEFECT_STATUS_LABEL[status]}</Badge>;
}

const inspectionTone: Record<InspectionStatus, Tone> = {
  uploaded: "slate",
  analyzing: "brand",
  completed: "green",
  failed: "red",
};
export function InspectionStatusBadge({ status }: { status: InspectionStatus }) {
  return <Badge tone={inspectionTone[status]}>{humanize(status)}</Badge>;
}

const verdictTone: Record<Verdict, Tone> = { verified: "green", not_fixed: "red", inconclusive: "amber" };
export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  return <Badge tone={verdictTone[verdict]}>{humanize(verdict)}</Badge>;
}
