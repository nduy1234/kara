import Link from "next/link";
import { Download } from "lucide-react";
import { KIND_STYLE } from "@/components/audit/activity";
import { IntegrityBadge } from "@/components/journal/integrity-badge";
import { JournalFilters } from "@/components/journal/journal-filters";
import { JournalTimeline } from "@/components/journal/journal-timeline";
import { ReportButton } from "@/components/journal/report-button";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { JOURNAL_KIND_LABEL, JOURNAL_KINDS } from "@/lib/domain/types";
import { listProjectRecords } from "@/lib/services/projects";
import {
  journalFilterOptions,
  parseJournalFilter,
  queryJournal,
  timelineLookups,
  type JournalFilter,
} from "@/lib/services/journal";
import { first, type RawSearchParams } from "@/lib/search-params";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inspection Journal" };

function query(f: Partial<JournalFilter>, patch: Partial<JournalFilter> = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...patch })) {
    if (v === undefined || v === null || v === "" || (k === "order" && v === "desc") || (k === "limit" && v === 200))
      continue;
    p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

export default async function JournalPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const sp = await searchParams;
  const filter = parseJournalFilter((k) => first(sp[k]));
  const [page, lookups, options, projects] = await Promise.all([
    queryJournal(filter),
    timelineLookups(),
    journalFilterOptions(),
    listProjectRecords(),
  ]);
  const { kind: _k, limit: _l, ...withoutKind } = filter;
  const active = Object.entries(filter).filter(([k, v]) => v !== undefined && !["order", "limit"].includes(k)).length;

  return (
    <>
      <PageHeader
        eyebrow="Living inspection record"
        title="Inspection journal"
        description="Every upload, detection, recommendation, approval, assignment, contractor update, follow-up, verification, and final status, in order. Append-only and hash-chained."
        actions={
          <>
            <a
              href={`/api/journal/export${query({ ...filter, limit: undefined })}`}
              className={buttonClass("secondary")}
            >
              <Download className="size-4" aria-hidden /> Export CSV
            </a>
            {filter.projectId && (
              <ReportButton href={`/api/projects/${filter.projectId}/report`} label="Project PDF report" />
            )}
          </>
        }
      />
      <IntegrityBadge check={page.integrity} className="mb-5" />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-5 xl:col-span-8">
          <JournalFilters action="/audit" values={filter} options={options} />
          <nav aria-label="Event types" className="flex flex-wrap gap-1.5">
            <Link
              href={`/audit${query(withoutKind)}`}
              aria-current={!filter.kind ? "page" : undefined}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset",
                !filter.kind
                  ? "bg-volt-500 text-white ring-volt-400"
                  : "bg-white/[0.03] text-slate-300 ring-line hover:text-white",
              )}
            >
              All{" "}
              <span className="opacity-70 tabular-nums">{Object.values(page.counts).reduce((a, b) => a + b, 0)}</span>
            </Link>
            {JOURNAL_KINDS.filter((k) => page.counts[k] > 0).map((k) => (
              <Link
                key={k}
                href={`/audit${query(withoutKind, { kind: k })}`}
                aria-current={filter.kind === k ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset",
                  filter.kind === k
                    ? "bg-volt-500 text-white ring-volt-400"
                    : "bg-white/[0.03] text-slate-300 ring-line hover:text-white",
                )}
              >
                <span className="size-1.5 rounded-full" style={{ background: KIND_STYLE[k].dot }} aria-hidden />
                {JOURNAL_KIND_LABEL[k]} <span className="opacity-70 tabular-nums">{page.counts[k]}</span>
              </Link>
            ))}
          </nav>
          <p className="text-xs text-slate-400" aria-live="polite">
            Showing {page.events.length} of {page.matched} matching event{page.matched === 1 ? "" : "s"}
            {active ? ` (${page.total} in the journal)` : ""} ·{" "}
            {filter.order === "asc" ? "oldest first" : "newest first"}
          </p>
          {page.events.length === 0 ? (
            <Card>
              <EmptyState
                title="No events match these filters."
                description="Clear a filter or widen the date range."
                action={
                  <Link href="/audit" className={buttonClass("secondary")}>
                    Reset filters
                  </Link>
                }
              />
            </Card>
          ) : (
            <JournalTimeline events={page.events} lookups={lookups} />
          )}
          {page.matched > page.events.length && (
            <Link
              href={`/audit${query(filter, { limit: filter.limit + 200 })}`}
              className={buttonClass("secondary", "md", "w-full")}
            >
              Load {Math.min(200, page.matched - page.events.length)} more
            </Link>
          )}
        </div>

        <div className="space-y-6 xl:col-span-4">
          <Card>
            <CardHeader title="Project records" description="Final status and PDF reports" />
            <ul className="divide-y divide-line">
              {projects.map((p) => (
                <li key={p.project.id} className="space-y-2 px-5 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/projects/${p.project.id}`}
                      className="text-sm font-medium text-white hover:text-volt-200"
                    >
                      {p.project.name}
                    </Link>
                    <Badge
                      tone={p.record.state === "closed" ? "emerald" : p.record.state === "open" ? "amber" : "slate"}
                      dot
                    >
                      {p.record.state === "closed"
                        ? "Closed"
                        : p.record.state === "open"
                          ? "Open"
                          : p.record.state === "processing"
                            ? "Processing"
                            : "Not started"}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-400">{p.record.label}</p>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/audit?projectId=${p.project.id}&order=asc`}
                      className="text-xs font-medium text-volt-300 hover:text-volt-200"
                    >
                      Chronological record
                    </Link>
                    <ReportButton href={`/api/projects/${p.project.id}/report`} label="PDF" size="sm" variant="ghost" />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="How the record stays reliable" />
            <CardBody className="space-y-2 text-xs leading-5 text-slate-300">
              <p>
                Events are only ever appended. Each one stores the SHA-256 of the previous event, so editing or deleting
                any event breaks the chain from that point on.
              </p>
              <p>
                Verification results are never overwritten. A human decision is added as a new record next to the
                original result, and both stay visible.
              </p>
              <p>
                Re-running an analysis keeps the earlier findings and marks them superseded instead of deleting them.
              </p>
              <p>Uploaded videos, frames, and generated reports are fingerprinted with SHA-256 in the journal.</p>
              <p className="text-slate-400">
                Check a saved database independently with{" "}
                <code className="rounded bg-white/5 px-1 text-slate-200">
                  node scripts/verify-journal.mjs .data/db.json
                </code>
                .
              </p>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
