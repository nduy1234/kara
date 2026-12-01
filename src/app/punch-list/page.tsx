import Link from "next/link";
import { ClipboardList, Download } from "lucide-react";
import { FilterBar } from "@/components/defects/filter-bar";
import { SeverityBadge, StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { listProjects } from "@/lib/services/contractors";
import { listDefects } from "@/lib/services/defects";
import { parseDefectFilter, type RawSearchParams } from "@/lib/search-params";
import { cn, formatDate, formatTimestamp, isOverdue } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Punch List" };

export default async function PunchListPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const filter = parseDefectFilter(await searchParams);
  const [defects, projects] = await Promise.all([listDefects(filter), listProjects()]);
  const qs = new URLSearchParams(Object.entries(filter).filter((e): e is [string, string] => Boolean(e[1]))).toString();

  return (
    <>
      <PageHeader
        eyebrow="Punch List Management"
        title="Punch list"
        description="Evidence-backed items above the AI confidence threshold. Dismissed findings are hidden."
        actions={
          <a href={`/api/punch-list/export${qs ? `?${qs}` : ""}`} className={buttonClass("secondary")}>
            <Download className="size-4" aria-hidden /> Export CSV
          </a>
        }
      />
      <div className="mb-5">
        <FilterBar action="/punch-list" projects={projects} values={filter} />
      </div>

      <Card>
        {defects.length === 0 ? (
          <EmptyState icon={ClipboardList} title="Punch list is clear" description="No items match the current filters." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Item</th>
                  <th scope="col" className="px-3 py-3 font-medium">Severity</th>
                  <th scope="col" className="px-3 py-3 font-medium">Status</th>
                  <th scope="col" className="px-3 py-3 font-medium">Contractor</th>
                  <th scope="col" className="px-3 py-3 font-medium">Due</th>
                  <th scope="col" className="px-5 py-3 font-medium">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {defects.map((d) => {
                  const overdue = d.status !== "verified" && isOverdue(d.dueDate);
                  return (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <Link href={`/defects/${d.id}`} className="font-medium text-slate-900 hover:text-brand-700">{d.title}</Link>
                        <p className="text-xs text-slate-500">{d.project?.name} · {d.location || "No location"}</p>
                      </td>
                      <td className="px-3 py-3"><SeverityBadge severity={d.severity} /></td>
                      <td className="px-3 py-3"><StatusBadge status={d.status} /></td>
                      <td className="px-3 py-3 text-slate-700">{d.contractor ? d.contractor.company : <span className="text-slate-400">Unassigned</span>}</td>
                      <td className={cn("px-3 py-3 tabular-nums", overdue ? "font-medium text-red-600" : "text-slate-600")}>
                        {formatDate(d.dueDate)}
                      </td>
                      <td className="px-5 py-3">
                        <Link href={`/defects/${d.id}`} className="font-mono text-xs text-brand-600 hover:text-brand-700">
                          ▶ {formatTimestamp(d.timestampSec)}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
