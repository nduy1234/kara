import Link from "next/link";
import { Lock } from "lucide-react";
import { ActivityFeed } from "@/components/audit/activity";
import { InspectionStatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import type { AuditEntityType, AuditEvent } from "@/lib/domain/types";
import { listAudit } from "@/lib/services/audit";
import { listInspections } from "@/lib/services/inspections";
import { first, type RawSearchParams } from "@/lib/search-params";
import { cn, formatDate, humanize } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Audit Journal" };

const TYPES: AuditEntityType[] = ["inspection", "defect", "verification", "contractor", "settings"];
const TYPE_LABEL: Record<AuditEntityType, string> = {
  inspection: "Inspections",
  defect: "Repair tasks",
  verification: "Verifications",
  contractor: "Contractors",
  settings: "Settings",
  project: "Projects",
};

function groupByDay(events: AuditEvent[]) {
  const groups: Array<{ day: string; events: AuditEvent[] }> = [];
  for (const e of events) {
    const day = e.at.slice(0, 10);
    const g = groups.at(-1);
    if (g && g.day === day) g.events.push(e);
    else groups.push({ day, events: [e] });
  }
  return groups;
}

function dayLabel(day: string) {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  if (day === today) return "Today";
  if (day === yesterday) return "Yesterday";
  return new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = first((await searchParams).type);
  const type = TYPES.find((t) => t === raw);
  const [events, allEvents, inspections] = await Promise.all([listAudit({ entityType: type, limit: 500 }), listAudit({}), listInspections()]);
  const groups = groupByDay(events);
  const counts = Object.fromEntries(TYPES.map((t) => [t, allEvents.filter((e) => e.entityType === t).length])) as Record<AuditEntityType, number>;

  return (
    <>
      <PageHeader
        eyebrow="Inspection history & audit journal"
        title="Audit journal"
        description="Every upload, detection, task approval, assignment, deadline change, note, repair, verification, and override, in order. Append-only."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <CardHeader
            title="Chronological history"
            description={`${events.length} event${events.length === 1 ? "" : "s"}${type ? ` · ${TYPE_LABEL[type].toLowerCase()}` : ""}`}
            icon={<Lock className="size-4" aria-hidden />}
          />
          <nav aria-label="Filter events" className="flex flex-wrap gap-1.5 border-b border-line px-5 py-3">
            {[undefined, ...TYPES].map((t) => (
              <Link
                key={t ?? "all"}
                href={t ? `/audit?type=${t}` : "/audit"}
                aria-current={t === type ? "page" : undefined}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset transition-colors",
                  t === type ? "bg-volt-500 text-white ring-volt-400" : "bg-white/[0.03] text-slate-300 ring-line hover:text-white",
                )}
              >
                {t ? TYPE_LABEL[t] : "All"} <span className="opacity-70 tabular-nums">{t ? counts[t] : allEvents.length}</span>
              </Link>
            ))}
          </nav>
          {events.length === 0 ? (
            <EmptyState title="No events of this type yet." />
          ) : (
            <CardBody className="space-y-7">
              {groups.map((g) => (
                <section key={g.day} aria-labelledby={`day-${g.day}`}>
                  <h3 id={`day-${g.day}`} className="sticky top-14 z-10 mb-3 inline-block rounded-full bg-ink-800/95 px-3 py-1 text-[11px] font-semibold tracking-wide text-slate-300 uppercase ring-1 ring-line backdrop-blur lg:top-2">
                    {dayLabel(g.day)}
                  </h3>
                  <ActivityFeed events={g.events} showTime="time" />
                </section>
              ))}
            </CardBody>
          )}
        </Card>

        <Card className="h-fit xl:col-span-4">
          <CardHeader title="Inspection history" description={`${inspections.length} walkthroughs`} />
          <ul className="divide-y divide-line">
            {inspections.map((i) => (
              <li key={i.id}>
                <Link href={`/inspections/${i.id}`} className="block px-5 py-3 transition-colors hover:bg-white/[0.03]">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-white">{i.title}</p>
                    <InspectionStatusBadge status={i.status} />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {i.projectName} · {formatDate(i.createdAt)} · {i.defectCount} defect{i.defectCount === 1 ? "" : "s"}
                    {i.provider ? ` · ${humanize(i.provider)}` : ""}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
