import Link from "next/link";
import { ArrowUpRight, History } from "lucide-react";
import { RecordStatusBadge } from "@/components/journal/record-status";
import { ReportButton } from "@/components/journal/report-button";
import { STATUS_COLOR } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PIPELINE } from "@/lib/domain/status";
import { listProjectRecords } from "@/lib/services/projects";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Project Records" };

export default async function ProjectsPage() {
  const records = await listProjectRecords();
  return (
    <>
      <PageHeader
        eyebrow="Living inspection record"
        title="Project records"
        description="Each project's complete inspection history, current repair status, and a downloadable PDF report."
      />
      <ul className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {records.map((r) => {
          const total = Math.max(1, r.tasks.length);
          const last = r.inspections.at(-1);
          return (
            <li key={r.project.id}>
              <Card className="h-full">
                <div className="space-y-4 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/projects/${r.project.id}`}
                        className="font-display text-lg font-semibold text-white hover:text-volt-200"
                      >
                        {r.project.name}
                      </Link>
                      <p className="text-xs text-slate-400">{r.project.address}</p>
                    </div>
                    <Link
                      href={`/projects/${r.project.id}`}
                      aria-label={`Open ${r.project.name}`}
                      className="text-slate-500 hover:text-volt-300"
                    >
                      <ArrowUpRight className="size-5" aria-hidden />
                    </Link>
                  </div>
                  <RecordStatusBadge status={r.record} />
                  <dl className="grid grid-cols-4 gap-2 text-center">
                    {[
                      ["Inspections", r.inspections.length],
                      ["Tasks", r.record.total],
                      ["Outstanding", r.record.outstanding],
                      ["Verified", r.record.verified],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg bg-white/[0.03] p-2">
                        <dd className="font-display text-xl font-semibold text-white tabular-nums">{value}</dd>
                        <dt className="text-[10px] text-slate-400">{label}</dt>
                      </div>
                    ))}
                  </dl>
                  <div
                    className="flex h-2 overflow-hidden rounded-full bg-white/5"
                    role="img"
                    aria-label={`${r.record.verified} of ${r.record.total} verified`}
                  >
                    {[...PIPELINE, "unresolved", "requires_human_review", "dismissed"].map((s) => {
                      const n = r.tasks.filter((t) => t.status === s).length;
                      return n ? (
                        <span
                          key={s}
                          style={{
                            width: `${(n / total) * 100}%`,
                            background: STATUS_COLOR[s as keyof typeof STATUS_COLOR],
                          }}
                        />
                      ) : null;
                    })}
                  </div>
                  <p className="text-xs text-slate-500">
                    {last ? `Last inspection ${formatDate(last.createdAt)}` : "No inspections yet"}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/projects/${r.project.id}`} className={buttonClass("secondary", "sm")}>
                      <History className="size-3.5" aria-hidden /> Open record
                    </Link>
                    <ReportButton href={`/api/projects/${r.project.id}/report`} size="sm" />
                  </div>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}
