import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardList, History } from "lucide-react";
import { IntegrityBadge } from "@/components/journal/integrity-badge";
import { JournalFilters } from "@/components/journal/journal-filters";
import { JournalTimeline } from "@/components/journal/journal-timeline";
import { RecordStatusBadge } from "@/components/journal/record-status";
import { ReportButton } from "@/components/journal/report-button";
import { DemoNotice } from "@/components/phantom/demo-notice";
import { Badge, PriorityBadge, SeverityBadge, StatusBadge, STATUS_COLOR } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SegmentBar } from "@/components/ui/charts";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { DEFECT_STATUS_LABEL } from "@/lib/domain/status";
import { effectiveOutcome, OUTCOME_LABEL, type DefectStatus } from "@/lib/domain/types";
import { evidencePath } from "@/lib/media";
import { getProjectRecord } from "@/lib/services/projects";
import { journalFilterOptions, parseJournalFilter, queryJournal, timelineLookups } from "@/lib/services/journal";
import { first, type RawSearchParams } from "@/lib/search-params";
import { cn, formatDate, formatDateTime, percent } from "@/lib/utils";

export const dynamic = "force-dynamic";

const ORDER: DefectStatus[] = [
  "awaiting_review",
  "requires_human_review",
  "assigned",
  "in_progress",
  "unresolved",
  "repair_submitted",
  "verification_pending",
  "visually_verified",
  "dismissed",
];

export default async function ProjectRecordPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const record = await getProjectRecord(id);
  if (!record) notFound();
  const filter = parseJournalFilter((k) => (k === "projectId" ? id : first(sp[k])), { order: "asc", limit: 400 });
  const [page, lookups, options] = await Promise.all([queryJournal(filter), timelineLookups(), journalFilterOptions()]);
  const { project, record: st } = record;
  const withVerifications = record.tasks.filter((t) => t.verifications.length > 0);

  return (
    <>
      <PageHeader
        eyebrow="Project record"
        title={project.name}
        description={`${project.address} · created ${formatDate(project.createdAt)}`}
        actions={
          <>
            <ButtonLink href={`/punch-list?projectId=${project.id}`} variant="secondary">
              <ClipboardList className="size-4" aria-hidden /> Punch list
            </ButtonLink>
            <ReportButton href={`/api/projects/${project.id}/report`} label="Download project report (PDF)" />
          </>
        }
      />
      {(record.demo || record.sample) && (
        <DemoNotice what="findings and verification results" sample={record.sample} className="mb-5" />
      )}

      <Card className="mb-6" glow={st.state === "open"}>
        <CardBody className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-slate-400 uppercase">
                Final inspection status
              </p>
              <div className="mt-2">
                <RecordStatusBadge status={st} large />
              </div>
            </div>
            <dl className="grid grid-cols-3 gap-2 text-center sm:grid-cols-6">
              {[
                ["Inspections", record.inspections.length],
                ["Tasks", st.total],
                ["Outstanding", st.outstanding],
                ["Unresolved", st.unresolved],
                ["Verified", st.verified],
                ["Verifications", record.verificationCount],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-white/[0.03] px-3 py-2">
                  <dd className="font-display text-xl font-semibold text-white tabular-nums">{value}</dd>
                  <dt className="text-[10px] text-slate-400">{label}</dt>
                </div>
              ))}
            </dl>
          </div>
          <SegmentBar
            segments={ORDER.map((s) => ({
              label: DEFECT_STATUS_LABEL[s],
              value: record.tasks.filter((t) => t.status === s || (s === "awaiting_review" && t.status === "detected"))
                .length,
              color: STATUS_COLOR[s],
            }))}
          />
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <Card>
            <CardHeader
              title="Inspections"
              description={`${record.inspections.length} walkthrough${record.inspections.length === 1 ? "" : "s"}`}
            />
            {record.inspections.length === 0 ? (
              <EmptyState
                title="No inspections yet."
                action={<ButtonLink href="/inspections">Start an inspection</ButtonLink>}
              />
            ) : (
              <ul className="divide-y divide-line">
                {record.inspections.map((i) => (
                  <li
                    key={i.id}
                    className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/inspections/${i.id}`}
                        className="text-sm font-medium text-white hover:text-volt-200"
                      >
                        {i.title}
                      </Link>
                      <p className="text-xs text-slate-400">
                        {formatDateTime(i.createdAt)} · {i.taskCount} task{i.taskCount === 1 ? "" : "s"} ·{" "}
                        {i.provider === "demo"
                          ? i.isSample
                            ? "Sample data"
                            : "Demo mode"
                          : (i.model ?? "Not analyzed")}
                        {i.analyses.length > 1 ? ` · ${i.analyses.length} analysis runs` : ""}
                      </p>
                      <div className="mt-1">
                        <RecordStatusBadge status={i.record} />
                      </div>
                    </div>
                    <ReportButton
                      href={`/api/inspections/${i.id}/report`}
                      label="Inspection PDF"
                      size="sm"
                      variant="secondary"
                    />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Chronological record"
              description="Oldest first. Filter by defect, contractor, status, type, or date."
              action={
                <Link
                  href={`/audit?projectId=${project.id}`}
                  className="text-xs font-medium text-volt-300 hover:text-volt-200"
                >
                  Full journal
                </Link>
              }
            />
            <CardBody className="space-y-5">
              <IntegrityBadge check={page.integrity} />
              <JournalFilters action={`/projects/${project.id}`} values={filter} options={options} hideProject />
              <p className="text-xs text-slate-400">
                {page.matched} event{page.matched === 1 ? "" : "s"} for this project
                {page.matched > page.events.length ? `, showing the first ${page.events.length}` : ""}
              </p>
              {page.events.length ? (
                <JournalTimeline events={page.events} lookups={lookups} />
              ) : (
                <p className="text-sm text-slate-400">No events match these filters.</p>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6 xl:col-span-5">
          <Card>
            <CardHeader
              title="Outstanding issues"
              description={`${record.outstanding.length} open repair task${record.outstanding.length === 1 ? "" : "s"}`}
            />
            {record.outstanding.length === 0 ? (
              <EmptyState
                mood="happy"
                title="Nothing outstanding."
                description="Every repair task is visually verified or dismissed."
              />
            ) : (
              <ul className="divide-y divide-line">
                {record.outstanding.map((t) => (
                  <li key={t.id}>
                    <Link
                      href={`/defects/${t.id}`}
                      className="flex gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03]"
                    >
                      <span className="relative aspect-video w-20 shrink-0 overflow-hidden rounded-md bg-ink-800 ring-1 ring-line">
                        {t.evidenceImage && (
                          <img
                            src={evidencePath(t.evidenceImage)}
                            alt=""
                            loading="lazy"
                            className="size-full object-cover"
                          />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-white">{t.title}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-1">
                          <StatusBadge status={t.status} />
                          <PriorityBadge priority={t.priority} />
                          <SeverityBadge severity={t.severity} />
                        </span>
                        <span className={cn("mt-1 block text-xs", t.overdueDays ? "text-rose-300" : "text-slate-400")}>
                          {t.contractor?.company ?? "Unassigned"} ·{" "}
                          {t.dueDate ? `due ${formatDate(t.dueDate)}` : "no due date"}
                          {t.overdueDays ? ` · ${t.overdueDays} days overdue` : ""}
                        </span>
                        <span className="block text-xs text-slate-500">Next: {t.nextAction}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Verification results" description="Latest result per task. Earlier attempts are kept." />
            {withVerifications.length === 0 ? (
              <CardBody>
                <p className="text-sm text-slate-400">No verifications yet.</p>
              </CardBody>
            ) : (
              <ul className="divide-y divide-line">
                {withVerifications.map((t) => {
                  const v = t.verifications.at(-1)!;
                  const eff = effectiveOutcome(v);
                  return (
                    <li key={t.id}>
                      <Link
                        href={`/verification?defect=${t.id}`}
                        className="block px-5 py-3 transition-colors hover:bg-white/[0.03]"
                      >
                        <span className="block text-sm font-medium text-white">{t.title}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                          <Badge
                            tone={eff === "visually_verified" ? "emerald" : eff === "unresolved" ? "rose" : "orange"}
                            dot
                          >
                            {OUTCOME_LABEL[eff]}
                          </Badge>
                          {v.decisions.length > 0 && <Badge tone="violet">Human decision</Badge>}
                          {v.provider === "demo" && <Badge tone="amber">Demo</Badge>}
                          {percent(v.confidence)} · {t.verifications.length} attempt
                          {t.verifications.length === 1 ? "" : "s"} · {formatDate(v.createdAt)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Contractors on this project" />
            <CardBody>
              {record.contractors.length === 0 ? (
                <p className="text-sm text-slate-400">No contractors assigned yet.</p>
              ) : (
                <ul className="space-y-2">
                  {record.contractors.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-slate-200">
                        {c.company} <span className="text-xs text-slate-500">· {c.trade}</span>
                      </span>
                      <Link
                        href={`/projects/${project.id}?contractorId=${c.id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-volt-300 hover:text-volt-200"
                      >
                        <History className="size-3" aria-hidden /> History
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
