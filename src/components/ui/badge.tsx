import type { ReactNode } from "react";
import { DEFECT_STATUS_LABEL } from "@/lib/domain/status";
import type { DefectStatus, InspectionStatus, Priority, Severity, Verdict } from "@/lib/domain/types";
import { cn, humanize } from "@/lib/utils";

export type Tone = "slate" | "rose" | "amber" | "indigo" | "emerald" | "volt" | "violet" | "cyan" | "orange";

const tones: Record<Tone, string> = {
  slate: "bg-slate-400/10 text-slate-300 ring-slate-400/20",
  rose: "bg-rose-500/10 text-rose-300 ring-rose-400/30",
  amber: "bg-amber-400/10 text-amber-300 ring-amber-400/30",
  indigo: "bg-indigo-400/10 text-indigo-300 ring-indigo-400/30",
  emerald: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/30",
  volt: "bg-volt-500/10 text-volt-300 ring-volt-400/30",
  violet: "bg-violet-400/10 text-violet-300 ring-violet-400/30",
  cyan: "bg-cyan-400/10 text-cyan-300 ring-cyan-400/30",
  orange: "bg-orange-400/10 text-orange-300 ring-orange-400/30",
};

const dots: Record<Tone, string> = {
  slate: "bg-slate-400",
  rose: "bg-rose-400",
  amber: "bg-amber-400",
  indigo: "bg-indigo-400",
  emerald: "bg-emerald-400",
  volt: "bg-volt-400",
  violet: "bg-violet-400",
  cyan: "bg-cyan-400",
  orange: "bg-orange-400",
};

export function Badge({
  tone = "slate",
  dot = false,
  className,
  children,
}: {
  tone?: Tone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset",
        tones[tone],
        className,
      )}
    >
      {dot && <span className={cn("size-1.5 rounded-full", dots[tone])} aria-hidden />}
      {children}
    </span>
  );
}

export const SEVERITY_TONE: Record<Severity, Tone> = { critical: "rose", major: "amber", minor: "indigo" };
export const SEVERITY_PRIORITY: Record<Severity, string> = { critical: "P1", major: "P2", minor: "P3" };

export function SeverityBadge({ severity, withPriority = false }: { severity: Severity; withPriority?: boolean }) {
  return (
    <Badge tone={SEVERITY_TONE[severity]} dot>
      {withPriority ? `${SEVERITY_PRIORITY[severity]} · ` : ""}
      {humanize(severity)}
    </Badge>
  );
}

export const STATUS_TONE: Record<DefectStatus, Tone> = {
  detected: "slate",
  awaiting_review: "indigo",
  assigned: "volt",
  in_progress: "violet",
  repair_submitted: "cyan",
  verification_pending: "amber",
  visually_verified: "emerald",
  unresolved: "rose",
  requires_human_review: "orange",
  dismissed: "slate",
};

/** CSS colors matching STATUS_TONE, for charts. */
export const STATUS_COLOR: Record<DefectStatus, string> = {
  detected: "#64748b",
  awaiting_review: "#818cf8",
  assigned: "#168fff",
  in_progress: "#a78bfa",
  repair_submitted: "#22d3ee",
  verification_pending: "#fbbf24",
  visually_verified: "#34d399",
  unresolved: "#fb7185",
  requires_human_review: "#fb923c",
  dismissed: "#475569",
};

const PRIORITY_TONE: Record<Priority, Tone> = { 1: "rose", 2: "amber", 3: "volt", 4: "slate" };
const PRIORITY_TEXT: Record<Priority, string> = { 1: "P1 Urgent", 2: "P2 High", 3: "P3 Normal", 4: "P4 Low" };
export function PriorityBadge({ priority }: { priority: Priority }) {
  return <Badge tone={PRIORITY_TONE[priority]}>{PRIORITY_TEXT[priority]}</Badge>;
}
export function StatusBadge({ status }: { status: DefectStatus }) {
  return (
    <Badge
      tone={STATUS_TONE[status]}
      className={status === "dismissed" ? "line-through decoration-slate-500" : undefined}
    >
      {DEFECT_STATUS_LABEL[status]}
    </Badge>
  );
}

const inspectionTone: Record<InspectionStatus, Tone> = {
  uploaded: "slate",
  analyzing: "volt",
  completed: "emerald",
  failed: "rose",
};
export function InspectionStatusBadge({ status }: { status: InspectionStatus }) {
  return (
    <Badge tone={inspectionTone[status]} dot>
      {humanize(status)}
    </Badge>
  );
}

const verdictTone: Record<Verdict, Tone> = { verified: "emerald", not_fixed: "rose", inconclusive: "amber" };
export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  return (
    <Badge tone={verdictTone[verdict]} dot>
      {humanize(verdict)}
    </Badge>
  );
}
