import Link from "next/link";
import { Play, TriangleAlert } from "lucide-react";
import { FilterBar } from "@/components/defects/filter-bar";
import { Badge, SeverityBadge, StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { listProjects } from "@/lib/services/contractors";
import { listDefects } from "@/lib/services/defects";
import { first, parseDefectFilter, type RawSearchParams } from "@/lib/search-params";
import { formatTimestamp, humanize, percent } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Defects & Evidence" };

export default async function DefectsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const sp = await searchParams;
  const filter = parseDefectFilter(sp);
  const all = first(sp.all);
  const [defects, projects] = await Promise.all([
    listDefects({ ...filter, includeLowConfidence: all === "1", includeDismissed: true }),
    listProjects(),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="Defect Detection & Evidence"
        title="AI-detected defects"
        description="Every finding is tied to the exact moment in the walkthrough video where it is visible."
      />
      <div className="mb-5">
        <FilterBar action="/defects" projects={projects} values={{ ...filter, all }} showAll />
      </div>

      {defects.length === 0 ? (
        <Card>
          <EmptyState icon={TriangleAlert} title="No defects match these filters" description="Try clearing the filters or run an inspection." />
        </Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {defects.map((d) => (
            <li key={d.id}>
              <Link
                href={`/defects/${d.id}`}
                className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <SeverityBadge severity={d.severity} />
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-white">
                    <Play className="size-3" aria-hidden />
                    {formatTimestamp(d.timestampSec)}
                  </span>
                </div>
                <p className="mt-3 text-sm font-semibold text-slate-900">{d.title}</p>
                <p className="mt-1 line-clamp-3 flex-1 text-sm text-slate-500">{d.description}</p>
                <p className="mt-3 truncate text-xs text-slate-500">{d.location || "No location"}</p>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <StatusBadge status={d.status} />
                  <Badge>{humanize(d.category)}</Badge>
                  <span className={d.belowThreshold ? "text-xs text-amber-700" : "text-xs text-slate-500"}>
                    {percent(d.confidence)}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
