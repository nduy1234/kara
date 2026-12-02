import Link from "next/link";
import { Play } from "lucide-react";
import { FilterBar } from "@/components/defects/filter-bar";
import { Badge, PriorityBadge, SeverityBadge, StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfidenceMeter } from "@/components/ui/confidence";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { listProjects } from "@/lib/services/contractors";
import { listDefects } from "@/lib/services/defects";
import { getSettings } from "@/lib/services/settings";
import { parseDefectFilter, type RawSearchParams } from "@/lib/search-params";
import { cn, formatTimestamp, humanize } from "@/lib/utils";
import { evidencePath } from "@/lib/media";
import { CATEGORY_LABEL } from "@/lib/domain/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Defects & Evidence" };

const GLOW = { critical: "from-rose-500/25", major: "from-amber-400/20", minor: "from-indigo-400/20" } as const;

export default async function DefectsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const sp = await searchParams;
  const filter = parseDefectFilter(sp);
  const [defects, projects, { settings }] = await Promise.all([
    listDefects({ ...filter, includeDismissed: true }),
    listProjects(),
    getSettings(),
  ]);

  return (
    <>
      <PageHeader
        eyebrow="Defect detection & evidence"
        title="Evidence gallery"
        description="Every finding is tied to the exact moment in the walkthrough video where Phantom saw it."
      />
      <div className="mb-5">
        <FilterBar action="/defects" projects={projects} values={filter} />
      </div>

      {defects.length === 0 ? (
        <Card>
          <EmptyState
            title="Nothing matches these filters."
            description="Either the site is spotless or the filters are too strict."
            action={
              <ButtonLink href="/defects" variant="secondary">
                Clear filters
              </ButtonLink>
            }
          />
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {defects.map((d, i) => (
            <li key={d.id} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
              <Link
                href={`/defects/${d.id}`}
                className={cn(
                  "group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-ink-850/85 transition-all hover:-translate-y-0.5 hover:border-volt-400/40 hover:shadow-[0_20px_40px_-24px_rgb(22_143_255/0.6)]",
                  (d.belowThreshold || d.status === "dismissed") && "opacity-75",
                )}
              >
                <div className={cn("relative aspect-video bg-gradient-to-br to-ink-900", GLOW[d.severity])}>
                  {d.evidenceImage ? (
                    <img
                      src={evidencePath(d.evidenceImage)}
                      alt={`Evidence frame for ${d.title}`}
                      loading="lazy"
                      className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <span className="absolute inset-0 grid grid-cols-1 place-items-center text-xs text-slate-400">
                      {d.inspection?.video ? "Frame pending" : "No footage"}
                    </span>
                  )}
                  <span className="absolute top-2 left-2">
                    <SeverityBadge severity={d.severity} />
                  </span>
                  <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-ink-950/85 px-1.5 py-0.5 font-mono text-[11px] text-white backdrop-blur">
                    <Play className="size-3" aria-hidden />
                    {formatTimestamp(d.timestampSec)}
                  </span>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <p className="text-sm font-semibold text-white group-hover:text-volt-100">{d.title}</p>
                  <p className="mt-1 line-clamp-2 flex-1 text-xs leading-5 text-slate-400">{d.description}</p>
                  <p className="mt-3 truncate text-xs text-slate-500">
                    {d.project?.name} · {d.location || "No location"}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={d.status} />
                    <PriorityBadge priority={d.priority} />
                    <Badge>{CATEGORY_LABEL[d.category]}</Badge>
                  </div>
                  <ConfidenceMeter
                    value={d.confidence}
                    threshold={settings.confidenceThreshold}
                    compact
                    className="mt-3"
                  />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
