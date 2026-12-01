import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { OverrideForm } from "@/components/defects/override-form";
import { VerifyForm } from "@/components/defects/verify-form";
import { DemoNotice } from "@/components/phantom/demo-notice";
import { PhantomCallout } from "@/components/phantom/phantom-callout";
import { Badge, SeverityBadge, StatusBadge, VerdictBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { BeforeAfter } from "@/components/verification/before-after";
import { DEFECT_STATUS_LABEL, VERIFIABLE_STATUSES } from "@/lib/domain/status";
import { effectiveVerdict } from "@/lib/domain/types";
import { verdictMessage } from "@/lib/phantom";
import { getDefect } from "@/lib/services/defects";
import { getSettings } from "@/lib/services/settings";
import { listRecentVerifications, listVerificationQueue } from "@/lib/services/verifications";
import { first, type RawSearchParams } from "@/lib/search-params";
import { cn, formatDateTime, formatTimestamp, humanize, percent } from "@/lib/utils";
import { evidencePath } from "@/lib/media";

export const dynamic = "force-dynamic";
export const metadata = { title: "Verification Workspace" };

export default async function VerificationPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const sp = await searchParams;
  const [queue, recent, { provider }] = await Promise.all([
    listVerificationQueue(),
    listRecentVerifications(10),
    getSettings(),
  ]);
  const selectedId = first(sp.defect) ?? queue[0]?.id ?? null;
  const selected = selectedId ? await getDefect(selectedId) : null;
  const d = selected?.defect ?? null;
  const latest = selected?.verifications[0] ?? null;
  const src = d?.inspection?.video ? `/api/media/${d.inspection.video.fileName}` : null;
  const poster = d?.evidenceImage ? evidencePath(d.evidenceImage) : null;

  return (
    <>
      <PageHeader
        eyebrow="AI repair verification"
        title="Verification workspace"
        description="Compare the original evidence with follow-up footage. Phantom decides whether the repair is complete, and you have the final word."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-4">
          <CardHeader title="Verification queue" description={`${queue.length} task${queue.length === 1 ? "" : "s"}: repair submitted, pending, or needing your decision`} />
          {queue.length === 0 ? (
            <EmptyState mood="happy" title="Nothing to verify." description="Items appear here when a contractor reports a repair complete." />
          ) : (
            <ul className="space-y-1 p-2">
              {queue.map((q) => {
                const active = q.id === selectedId;
                return (
                  <li key={q.id}>
                    <Link
                      href={`/verification?defect=${q.id}`}
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "flex gap-3 rounded-xl p-2.5 transition-colors",
                        active ? "bg-volt-500/10 ring-1 ring-volt-400/40" : "hover:bg-white/[0.04]",
                      )}
                    >
                      <span className="relative aspect-video w-20 shrink-0 overflow-hidden rounded-md bg-ink-800 ring-1 ring-line">
                        {q.evidenceImage && <img src={evidencePath(q.evidenceImage)} alt="" loading="lazy" className="size-full object-cover" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-white">{q.title}</span>
                        <span className="block truncate text-xs text-slate-400">{q.contractor?.company ?? "Unassigned"} · @ {formatTimestamp(q.timestampSec)}</span>
                        <span className="mt-1 flex flex-wrap gap-1"><StatusBadge status={q.status} /><SeverityBadge severity={q.severity} /></span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="space-y-6 xl:col-span-8">
          {!d ? (
            <Card>
              <EmptyState
                mood="happy"
                title="No repair selected."
                description="When a contractor reports a fix, pick it from the queue to compare before and after."
                action={<ButtonLink href="/coordinator" variant="secondary">Open the coordinator</ButtonLink>}
              />
            </Card>
          ) : (
            <>
              <Card glow={VERIFIABLE_STATUSES.includes(d.status)}>
                <CardHeader
                  title={d.title}
                  description={`${d.location || "No location"} · ${d.contractor ? `${d.contractor.company}` : "Unassigned"}`}
                  action={
                    <div className="flex items-center gap-2">
                      <StatusBadge status={d.status} />
                      <Link href={`/defects/${d.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-volt-300 hover:text-volt-200">
                        Details <ArrowUpRight className="size-3.5" aria-hidden />
                      </Link>
                    </div>
                  }
                />
                <CardBody className="space-y-5">
                  <BeforeAfter
                    before={{ src, timestampSec: d.timestampSec, poster, capturedAt: d.createdAt }}
                    after={latest ? { src: `/api/media/${latest.video.fileName}`, capturedAt: latest.createdAt, verdict: effectiveVerdict(latest) } : null}
                  />
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                    <PhantomCallout compact message={verdictMessage(latest ? effectiveVerdict(latest) : null, d.location, latest?.provider === "demo" && !latest.override)} />
                    {VERIFIABLE_STATUSES.includes(d.status) ? (
                      <div>
                        <p className="mb-2 text-xs font-medium tracking-wide text-slate-300">Upload follow-up evidence</p>
                        <VerifyForm defectId={d.id} location={d.location} isRealAI={provider.isRealAI} />
                      </div>
                    ) : (
                      <div className="rounded-xl border border-line bg-ink-900/50 p-4 text-sm text-slate-300">
                        This task is <span className="font-medium text-white">{DEFECT_STATUS_LABEL[d.status]}</span>. Follow-up uploads open when the contractor submits the repair.
                      </div>
                    )}
                  </div>
                  {latest?.provider === "demo" && <DemoNotice what="verdict" />}
                  {latest && (
                    <div className="rounded-xl border border-line bg-ink-900/50 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium tracking-wide text-slate-400 uppercase">Latest verdict</span>
                        <VerdictBadge verdict={effectiveVerdict(latest)} />
                        {latest.override && <Badge tone="violet">Overridden</Badge>}
                        <span className="text-xs text-slate-400">{percent(latest.confidence)} · {latest.provider === "demo" ? "Demo mode (simulated)" : latest.model}</span>
                      </div>
                      <p className="mt-2 text-sm text-slate-300">{latest.reasoning}</p>
                      {latest.override && <p className="mt-1 text-xs text-slate-400">Override reason: {latest.override.reason}</p>}
                      <div className="mt-3"><OverrideForm verificationId={latest.id} /></div>
                    </div>
                  )}
                </CardBody>
              </Card>
            </>
          )}
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader title="Recent verdicts" description="Latest AI repair checks across all projects" />
        {recent.length === 0 ? (
          <CardBody><p className="text-sm text-slate-400">No verifications yet.</p></CardBody>
        ) : (
          <ul className="divide-y divide-line">
            {recent.map(({ v, d: rd }) => (
              <li key={v.id}>
                <Link href={rd ? `/verification?defect=${rd.id}` : "/verification"} className="flex flex-col gap-1 px-5 py-3 transition-colors hover:bg-white/[0.03] sm:flex-row sm:items-center sm:gap-4">
                  <span className="flex shrink-0 items-center gap-2">
                    <VerdictBadge verdict={effectiveVerdict(v)} />
                    {v.override && <Badge tone="violet">Overridden</Badge>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-white">{rd?.title ?? "Deleted defect"}</span>
                    <span className="block truncate text-xs text-slate-400">{v.reasoning}</span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-400 tabular-nums">{percent(v.confidence)} · {formatDateTime(v.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
