import Link from "next/link";
import { History } from "lucide-react";
import { Badge, InspectionStatusBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import type { AuditEntityType } from "@/lib/domain/types";
import { listAudit } from "@/lib/services/audit";
import { listInspections } from "@/lib/services/inspections";
import { first, type RawSearchParams } from "@/lib/search-params";
import { cn, formatDate, formatDateTime, humanize } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "History & Audit" };

const TYPES: AuditEntityType[] = ["inspection", "defect", "verification", "contractor", "settings"];

function entityHref(type: AuditEntityType, id: string): string | null {
  if (type === "inspection") return `/inspections/${id}`;
  if (type === "defect") return `/defects/${id}`;
  return null;
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = first((await searchParams).type);
  const type = TYPES.find((t) => t === raw);
  const [events, inspections] = await Promise.all([listAudit({ entityType: type, limit: 500 }), listInspections()]);

  return (
    <>
      <PageHeader
        eyebrow="Inspection History & Audit Journal"
        title="Audit journal"
        description="Append-only record of every upload, AI decision, assignment, verification, and override."
      />

      <Card className="mb-6">
        <CardHeader title="Inspection history" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">Inspection</th>
                <th scope="col" className="px-3 py-3 font-medium">Project</th>
                <th scope="col" className="px-3 py-3 font-medium">Date</th>
                <th scope="col" className="px-3 py-3 font-medium">Defects</th>
                <th scope="col" className="px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inspections.map((i) => (
                <tr key={i.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3"><Link href={`/inspections/${i.id}`} className="font-medium text-slate-900 hover:text-brand-700">{i.title}</Link></td>
                  <td className="px-3 py-3 text-slate-600">{i.projectName}</td>
                  <td className="px-3 py-3 text-slate-600">{formatDate(i.createdAt)}</td>
                  <td className="px-3 py-3 tabular-nums text-slate-600">{i.defectCount}</td>
                  <td className="px-5 py-3"><InspectionStatusBadge status={i.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Event log"
          description={`${events.length} event${events.length === 1 ? "" : "s"}`}
          action={
            <nav aria-label="Filter events" className="flex flex-wrap gap-1">
              {[undefined, ...TYPES].map((t) => (
                <Link
                  key={t ?? "all"}
                  href={t ? `/audit?type=${t}` : "/audit"}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium",
                    t === type ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                  )}
                >
                  {t ? humanize(t) : "All"}
                </Link>
              ))}
            </nav>
          }
        />
        {events.length === 0 ? (
          <EmptyState icon={History} title="No events" />
        ) : (
          <ol className="divide-y divide-slate-100">
            {events.map((e) => {
              const href = entityHref(e.entityType, e.entityId);
              return (
                <li key={e.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-start sm:gap-4">
                  <time dateTime={e.at} className="w-36 shrink-0 text-xs tabular-nums text-slate-500">{formatDateTime(e.at)}</time>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-800">
                      {href ? <Link href={href} className="hover:text-brand-700">{e.message}</Link> : e.message}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">{e.actor}</p>
                  </div>
                  <Badge className="self-start">{e.action}</Badge>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </>
  );
}
