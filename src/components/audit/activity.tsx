import Link from "next/link";
import {
  Camera,
  CircleAlert,
  ClipboardCheck,
  FileText,
  Flag,
  MessageSquare,
  ScanSearch,
  Settings,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Upload,
  UserCheck,
  Video,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { JOURNAL_KIND_LABEL, type AuditEvent, type JournalKind } from "@/lib/domain/types";
import { cn, formatDateTime } from "@/lib/utils";

export const KIND_STYLE: Record<JournalKind, { icon: LucideIcon; tone: string; dot: string }> = {
  video_upload: { icon: Video, tone: "text-volt-300 bg-volt-500/10 ring-volt-400/25", dot: "#3eabff" },
  processing: { icon: ScanSearch, tone: "text-volt-300 bg-volt-500/10 ring-volt-400/25", dot: "#168fff" },
  defect_detected: { icon: TriangleAlert, tone: "text-amber-300 bg-amber-400/10 ring-amber-400/25", dot: "#fbbf24" },
  evidence: { icon: Camera, tone: "text-sky-300 bg-sky-400/10 ring-sky-400/25", dot: "#38bdf8" },
  ai_recommendation: { icon: Sparkles, tone: "text-indigo-300 bg-indigo-400/10 ring-indigo-400/25", dot: "#818cf8" },
  human_approval: { icon: UserCheck, tone: "text-emerald-300 bg-emerald-400/10 ring-emerald-400/25", dot: "#34d399" },
  assignment: { icon: ClipboardCheck, tone: "text-violet-300 bg-violet-400/10 ring-violet-400/25", dot: "#a78bfa" },
  contractor_update: { icon: Wrench, tone: "text-cyan-300 bg-cyan-400/10 ring-cyan-400/25", dot: "#22d3ee" },
  task_update: { icon: Wrench, tone: "text-slate-300 bg-slate-400/10 ring-slate-400/20", dot: "#94a3b8" },
  note: { icon: MessageSquare, tone: "text-slate-300 bg-slate-400/10 ring-slate-400/20", dot: "#94a3b8" },
  follow_up_upload: { icon: Upload, tone: "text-amber-300 bg-amber-400/10 ring-amber-400/25", dot: "#f59e0b" },
  verification_result: {
    icon: ShieldCheck,
    tone: "text-emerald-300 bg-emerald-400/10 ring-emerald-400/25",
    dot: "#10b981",
  },
  unresolved: { icon: CircleAlert, tone: "text-rose-300 bg-rose-500/10 ring-rose-400/25", dot: "#fb7185" },
  final_status: { icon: Flag, tone: "text-emerald-200 bg-emerald-400/15 ring-emerald-300/40", dot: "#6ee7b7" },
  report: { icon: FileText, tone: "text-slate-200 bg-slate-400/10 ring-slate-400/25", dot: "#cbd5e1" },
  admin: { icon: Settings, tone: "text-slate-300 bg-slate-400/10 ring-slate-400/20", dot: "#64748b" },
};

export function eventHref(
  e: Pick<AuditEvent, "defectId" | "inspectionId" | "projectId" | "entityType">,
): string | null {
  if (e.defectId) return `/defects/${e.defectId}`;
  if (e.inspectionId) return `/inspections/${e.inspectionId}`;
  if (e.projectId) return `/projects/${e.projectId}`;
  if (e.entityType === "contractor") return "/contractors";
  if (e.entityType === "settings") return "/settings";
  return null;
}

/** Compact journal list for cards on detail pages and the dashboard. */
export function ActivityFeed({
  events,
  showTime = "datetime",
}: {
  events: AuditEvent[];
  showTime?: "datetime" | "time";
}) {
  return (
    <ol className="relative">
      {events.map((e, i) => {
        const style = KIND_STYLE[e.kind] ?? KIND_STYLE.admin;
        const Icon = style.icon;
        const href = eventHref(e);
        const time =
          showTime === "time"
            ? new Date(e.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
            : formatDateTime(e.at);
        return (
          <li key={e.id} className="relative flex gap-3 pb-5 last:pb-0">
            {i < events.length - 1 && <span className="absolute top-8 bottom-0 left-[15px] w-px bg-line" aria-hidden />}
            <span
              className={cn(
                "relative grid size-8 shrink-0 place-items-center rounded-full ring-1 ring-inset",
                style.tone,
              )}
            >
              <Icon className="size-3.5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-sm leading-5 text-slate-200 [overflow-wrap:anywhere]">
                {href ? (
                  <Link
                    href={href}
                    className="hover:text-white hover:underline hover:decoration-volt-400/60 hover:underline-offset-4"
                  >
                    {e.message}
                  </Link>
                ) : (
                  e.message
                )}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                <time dateTime={e.at}>{time}</time> · {e.actor} ·{" "}
                <span className="text-slate-500">{JOURNAL_KIND_LABEL[e.kind]}</span>
                <span className="ml-1 font-mono text-[10px] text-slate-600">#{e.seq}</span>
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
