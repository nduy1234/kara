import Link from "next/link";
import {
  Camera,
  CircleAlert,
  ClipboardCheck,
  Database,
  Gavel,
  ScanSearch,
  Settings,
  ShieldCheck,
  Upload,
  UserPlus,
  Wrench,
  Sparkles,
  UserCheck,
  MessageSquare,
  type LucideIcon,
} from "lucide-react";
import type { AuditEntityType, AuditEvent } from "@/lib/domain/types";
import { cn, formatDateTime } from "@/lib/utils";

const ACTION_STYLE: Record<string, { icon: LucideIcon; tone: string; label: string }> = {
  "seed.created": { icon: Database, tone: "text-slate-300 bg-slate-400/10 ring-slate-400/20", label: "Sample data" },
  "inspection.uploaded": { icon: Upload, tone: "text-volt-300 bg-volt-500/10 ring-volt-400/25", label: "Upload" },
  "inspection.analyzed": { icon: ScanSearch, tone: "text-volt-300 bg-volt-500/10 ring-volt-400/25", label: "AI inspection" },
  "inspection.analysis_failed": { icon: CircleAlert, tone: "text-rose-300 bg-rose-500/10 ring-rose-400/25", label: "AI failure" },
  "inspection.evidence_captured": { icon: Camera, tone: "text-volt-300 bg-volt-500/10 ring-volt-400/25", label: "Evidence" },
  "defect.detected": { icon: ScanSearch, tone: "text-volt-300 bg-volt-500/10 ring-volt-400/25", label: "Detection" },
  "task.created": { icon: Sparkles, tone: "text-indigo-300 bg-indigo-400/10 ring-indigo-400/25", label: "Task created" },
  "task.approved": { icon: UserCheck, tone: "text-emerald-300 bg-emerald-400/10 ring-emerald-400/25", label: "Approval" },
  "task.note_added": { icon: MessageSquare, tone: "text-slate-300 bg-slate-400/10 ring-slate-400/20", label: "Note" },
  "coordinator.suggestion_applied": { icon: Sparkles, tone: "text-emerald-300 bg-emerald-400/10 ring-emerald-400/25", label: "Suggestion approved" },
  "verification.started": { icon: Upload, tone: "text-amber-300 bg-amber-400/10 ring-amber-400/25", label: "Follow-up evidence" },
  "defect.updated": { icon: Wrench, tone: "text-violet-300 bg-violet-400/10 ring-violet-400/25", label: "Task update" },
  "verification.completed": { icon: ShieldCheck, tone: "text-emerald-300 bg-emerald-400/10 ring-emerald-400/25", label: "Verification" },
  "verification.failed": { icon: CircleAlert, tone: "text-rose-300 bg-rose-500/10 ring-rose-400/25", label: "Verification failure" },
  "verification.approved": { icon: UserCheck, tone: "text-emerald-300 bg-emerald-400/10 ring-emerald-400/25", label: "Human approval" },
  "verification.overridden": { icon: Gavel, tone: "text-amber-300 bg-amber-400/10 ring-amber-400/25", label: "Override" },
  "contractor.created": { icon: UserPlus, tone: "text-slate-300 bg-slate-400/10 ring-slate-400/20", label: "Contractor" },
  "settings.updated": { icon: Settings, tone: "text-slate-300 bg-slate-400/10 ring-slate-400/20", label: "Settings" },
};
const FALLBACK = { icon: ClipboardCheck, tone: "text-slate-300 bg-slate-400/10 ring-slate-400/20", label: "Event" };

export function actionStyle(action: string) {
  return ACTION_STYLE[action] ?? FALLBACK;
}

export function entityHref(type: AuditEntityType, id: string): string | null {
  if (type === "inspection") return `/inspections/${id}`;
  if (type === "defect") return `/defects/${id}`;
  if (type === "contractor") return "/contractors";
  if (type === "settings") return "/settings";
  return null;
}

/** Vertical timeline of audit events. */
export function ActivityFeed({ events, showTime = "datetime" }: { events: AuditEvent[]; showTime?: "datetime" | "time" }) {
  return (
    <ol className="relative">
      {events.map((e, i) => {
        const style = actionStyle(e.action);
        const Icon = style.icon;
        const href = entityHref(e.entityType, e.entityId);
        const time = showTime === "time"
          ? new Date(e.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
          : formatDateTime(e.at);
        return (
          <li key={e.id} className="relative flex gap-3 pb-5 last:pb-0">
            {i < events.length - 1 && <span className="absolute top-8 bottom-0 left-[15px] w-px bg-line" aria-hidden />}
            <span className={cn("relative grid size-8 shrink-0 place-items-center rounded-full ring-1 ring-inset", style.tone)}>
              <Icon className="size-3.5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-sm leading-5 text-slate-200">
                {href ? (
                  <Link href={href} className="hover:text-white hover:underline hover:decoration-volt-400/60 hover:underline-offset-4">
                    {e.message}
                  </Link>
                ) : (
                  e.message
                )}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                <time dateTime={e.at}>{time}</time> · {e.actor} · <span className="text-slate-500">{style.label}</span>
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
