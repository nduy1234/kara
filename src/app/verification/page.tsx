import Link from "next/link";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { VerifyForm } from "@/components/defects/verify-form";
import { DemoNotice } from "@/components/phantom/demo-notice";
import { PhantomCallout } from "@/components/phantom/phantom-callout";
import { Badge, SeverityBadge, StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ComparisonViewer } from "@/components/verification/comparison-viewer";
import { DefectPicker } from "@/components/verification/defect-picker";
import { VerificationDisclaimer } from "@/components/verification/disclaimer";
import { HumanDecision } from "@/components/verification/human-decision";
import { VerificationResult } from "@/components/verification/verification-result";
import { DEFECT_STATUS_LABEL, VERIFIABLE_STATUSES } from "@/lib/domain/status";
import { awaitingApproval, effectiveOutcome, OUTCOME_LABEL, type VerificationOutcome } from "@/lib/domain/types";
import { isSafetyCritical } from "@/lib/domain/verification";
import { evidencePath } from "@/lib/media";
import { outcomeMessage } from "@/lib/phantom";
import { getDefect } from "@/lib/services/defects";
import { getSettings } from "@/lib/services/settings";
import { listRecentVerifications, listVerifiableChoices, listVerificationQueue } from "@/lib/services/verifications";
import { first, type RawSearchParams } from "@/lib/search-params";
import { cn, formatDateTime, formatTimestamp, percent } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Repair Verification" };

const OUTCOME_TONE: Record<VerificationOutcome, "emerald" | "rose" | "orange"> = {
  visually_verified: "emerald",
  unresolved: "rose",
  human_review_required: "orange",
};

export default async function VerificationPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const sp = await searchParams;
  const [queue, recent, choices, { settings, provider }] = await Promise.all([
    listVerificationQueue(),
    listRecentVerifications(10),
    listVerifiableChoices(),
    getSettings(),
  ]);
  const selectedId = first(sp.defect) ?? queue[0]?.id ?? null;
  const selected = selectedId ? await getDefect(selectedId) : null;
  const d = selected?.defect ?? null;
  const history = selected?.verifications ?? [];
  const v = history.find((x) => x.id === first(sp.v)) ?? history[0] ?? null;
  const isLatest = v !== null && v.id === history[0]?.id;
  const canVerify = d
    ? VERIFIABLE_STATUSES.includes(d.status) && !(d.status === "requires_human_review" && history.length === 0)
    : false;
  const safety = d ? isSafetyCritical(d) : false;
  const before = v?.before ?? (d?.evidenceImage ? { fileName: d.evidenceImage, timestampSec: d.timestampSec } : null);

  return (
    <>
      <PageHeader
        eyebrow="AI repair verification"
        title="Before and after"
        description="Select a defect, upload a follow-up video or photos of the repair, and compare it with the original evidence. Every result is saved with its evidence and recorded in the inspection journal."
      />
      <VerificationDisclaimer className="mb-6" />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-4">
          <Card>
            <CardHeader title="Select a defect" />
            <CardBody>
              <DefectPicker choices={choices} selectedId={selectedId} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader
              title="Verification queue"
              description={`${queue.length} task${queue.length === 1 ? "" : "s"} submitted, pending, or awaiting a decision`}
            />
            {queue.length === 0 ? (
              <EmptyState
                mood="happy"
                title="Nothing to verify."
                description="Tasks appear here when a contractor submits a repair."
              />
            ) : (
              <ul className="space-y-1 p-2">
                {queue.map((q) => (
                  <li key={q.id}>
                    <Link
                      href={`/verification?defect=${q.id}`}
                      aria-current={q.id === selectedId ? "true" : undefined}
                      className={cn(
                        "flex gap-3 rounded-xl p-2.5 transition-colors",
                        q.id === selectedId ? "bg-volt-500/10 ring-1 ring-volt-400/40" : "hover:bg-white/[0.04]",
                      )}
                    >
                      <span className="relative aspect-video w-20 shrink-0 overflow-hidden rounded-md bg-ink-800 ring-1 ring-line">
                        {q.evidenceImage && (
                          <img
                            src={evidencePath(q.evidenceImage)}
                            alt=""
                            loading="lazy"
                            className="size-full object-cover"
                          />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-white">{q.title}</span>
                        <span className="block truncate text-xs text-slate-400">
                          {q.contractor?.company ?? "Unassigned"} · @ {formatTimestamp(q.timestampSec)}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          <StatusBadge status={q.status} />
                          {isSafetyCritical(q) && <Badge tone="rose">Safety-critical</Badge>}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6 xl:col-span-8">
          {!d ? (
            <Card>
              <EmptyState
                mood="happy"
                title="No defect selected."
                description="Choose a defect above, or open one from the queue."
                action={
                  <ButtonLink href="/coordinator" variant="secondary">
                    Open the coordinator
                  </ButtonLink>
                }
              />
            </Card>
          ) : (
            <>
              {(provider.active === "demo" || v?.provider === "demo") && (
                <DemoNotice what="verification results" sample={d.inspection?.isSample} />
              )}
              <Card glow={canVerify}>
                <CardHeader
                  title={d.title}
                  description={`${d.location || "No location"} · ${d.contractor?.company ?? "Unassigned"} · ${d.description}`}
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={d.status} />
                      <SeverityBadge severity={d.severity} />
                      {safety && (
                        <Badge tone="rose" dot>
                          Safety-critical
                        </Badge>
                      )}
                      <Link
                        href={`/defects/${d.id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-volt-300 hover:text-volt-200"
                      >
                        Task <ArrowUpRight className="size-3.5" aria-hidden />
                      </Link>
                    </div>
                  }
                />
                <CardBody>
                  <ComparisonViewer
                    before={before}
                    after={v?.frames ?? []}
                    bestAfterIndex={v?.bestAfterIndex ?? 0}
                    observations={v?.observations ?? []}
                    beforeLabel={`Detected ${formatDateTime(d.detectedAt)} · @ ${formatTimestamp(d.timestampSec)}`}
                    afterLabel={
                      v
                        ? `${v.sourceType === "video" ? "Video" : v.sourceType === "images" ? "Photos" : "Sample"} · ${formatDateTime(v.createdAt)}`
                        : undefined
                    }
                  />
                </CardBody>
              </Card>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader
                    title={v ? "Verification result" : "No verification yet"}
                    description={v && !isLatest ? "Earlier attempt" : undefined}
                  />
                  <CardBody>
                    {v ? (
                      <VerificationResult v={v} threshold={settings.confidenceThreshold} />
                    ) : (
                      <p className="text-sm text-slate-400">
                        Upload follow-up evidence to compare it with the original.
                      </p>
                    )}
                  </CardBody>
                </Card>
                <div className="space-y-6">
                  <PhantomCallout
                    compact
                    message={outcomeMessage(v ? effectiveOutcome(v) : null, {
                      isDemo: v?.provider === "demo" && v.decisions.length === 0,
                      safetyCritical: v?.safetyCritical,
                      pendingApproval: v ? awaitingApproval(v) : false,
                      location: d.location,
                    })}
                  />
                  {v &&
                    isLatest &&
                    (d.status === "requires_human_review" ||
                      d.status === "visually_verified" ||
                      d.status === "unresolved") && (
                      <Card glow={d.status === "requires_human_review"}>
                        <CardHeader
                          title={
                            d.status === "requires_human_review" ? "Human decision required" : "Change the outcome"
                          }
                          icon={<ShieldCheck className="size-4" aria-hidden />}
                        />
                        <CardBody>
                          <HumanDecision
                            verificationId={v.id}
                            aiVerdict={v.verdict}
                            safetyCritical={v.safetyCritical || safety}
                            pending={d.status === "requires_human_review"}
                            current={d.status === "visually_verified" || d.status === "unresolved" ? d.status : null}
                          />
                        </CardBody>
                      </Card>
                    )}
                  {canVerify ? (
                    <Card>
                      <CardHeader
                        title={history.length ? "Upload new follow-up evidence" : "Upload follow-up evidence"}
                        description="Video or up to 8 photos of the repaired area"
                      />
                      <CardBody>
                        <VerifyForm
                          defectId={d.id}
                          isRealAI={provider.isRealAI}
                          sampleAvailable={Boolean(d.inspection?.isSample)}
                        />
                      </CardBody>
                    </Card>
                  ) : (
                    <p className="rounded-xl border border-line bg-ink-900/50 p-4 text-sm text-slate-300">
                      This task is <span className="font-medium text-white">{DEFECT_STATUS_LABEL[d.status]}</span>.
                      Follow-up uploads open when the contractor submits the repair.{" "}
                      <Link href={`/defects/${d.id}`} className="font-medium text-volt-300 hover:text-volt-200">
                        Open the task
                      </Link>
                    </p>
                  )}
                </div>
              </div>

              {history.length > 0 && (
                <Card>
                  <CardHeader title="Verification history" description="Every attempt is kept with its evidence" />
                  <ul className="divide-y divide-line">
                    {history.map((h, i) => (
                      <li key={h.id}>
                        <Link
                          href={`/verification?defect=${d.id}&v=${h.id}`}
                          aria-current={h.id === v?.id ? "true" : undefined}
                          className={cn(
                            "flex flex-wrap items-center gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03]",
                            h.id === v?.id && "bg-white/[0.03]",
                          )}
                        >
                          <span className="font-mono text-xs text-slate-500">#{history.length - i}</span>
                          <Badge tone={OUTCOME_TONE[effectiveOutcome(h)]} dot>
                            {OUTCOME_LABEL[effectiveOutcome(h)]}
                          </Badge>
                          {h.decisions.length > 0 && (
                            <Badge tone="violet">
                              {h.decisions.length} human decision{h.decisions.length === 1 ? "" : "s"} · original{" "}
                              {OUTCOME_LABEL[h.outcome].toLowerCase()}
                            </Badge>
                          )}
                          <span className="text-xs text-slate-400">
                            {percent(h.confidence)} · {h.frames.length} image{h.frames.length === 1 ? "" : "s"} ·{" "}
                            {h.provider === "demo" ? "Demo mode" : h.model}
                          </span>
                          <span className="ml-auto text-xs text-slate-400">{formatDateTime(h.createdAt)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader title="Recent results" description="Latest repair verifications across all projects" />
        {recent.length === 0 ? (
          <CardBody>
            <p className="text-sm text-slate-400">No verifications yet.</p>
          </CardBody>
        ) : (
          <ul className="divide-y divide-line">
            {recent.map(({ v: r, d: rd }) => (
              <li key={r.id}>
                <Link
                  href={rd ? `/verification?defect=${rd.id}&v=${r.id}` : "/verification"}
                  className="flex flex-col gap-1 px-5 py-3 transition-colors hover:bg-white/[0.03] sm:flex-row sm:items-center sm:gap-4"
                >
                  <span className="flex shrink-0 items-center gap-2">
                    <Badge tone={OUTCOME_TONE[effectiveOutcome(r)]} dot>
                      {OUTCOME_LABEL[effectiveOutcome(r)]}
                    </Badge>
                    {r.provider === "demo" && <Badge tone="amber">Demo</Badge>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-white">{rd?.title ?? "Deleted task"}</span>
                    <span className="block truncate text-xs text-slate-400">{r.outcomeReasons[0]}</span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-400 tabular-nums">
                    {percent(r.confidence)} · {formatDateTime(r.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
