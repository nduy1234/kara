import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, MapPin, ShieldCheck, Tag, Wrench } from "lucide-react";
import { ActivityFeed } from "@/components/audit/activity";
import { DefectActions } from "@/components/defects/defect-actions";
import { DefectEvidence } from "@/components/defects/defect-evidence";
import { OverrideForm } from "@/components/defects/override-form";
import { VerifyForm } from "@/components/defects/verify-form";
import { DemoNotice } from "@/components/phantom/demo-notice";
import { PhantomCallout } from "@/components/phantom/phantom-callout";
import { Badge, SeverityBadge, StatusBadge, VerdictBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfidenceMeter } from "@/components/ui/confidence";
import { PageHeader } from "@/components/ui/page-header";
import { BeforeAfter } from "@/components/verification/before-after";
import { effectiveVerdict } from "@/lib/domain/types";
import { defectMessage } from "@/lib/phantom";
import { listAudit } from "@/lib/services/audit";
import { listContractors } from "@/lib/services/contractors";
import { getDefect } from "@/lib/services/defects";
import { getSettings } from "@/lib/services/settings";
import { formatDate, formatDateTime, formatTimestamp, humanize, isOverdue, percent } from "@/lib/utils";
import { evidencePath } from "@/lib/media";
import { CATEGORY_LABEL } from "@/lib/domain/types";

export const dynamic = "force-dynamic";

/** Split a recommendation into short action steps. */
function toSteps(text: string): string[] {
  const parts = text
    .split(/(?<=\.)\s+|,\s*then\s+|;\s*/i)
    .map((s) => s.trim().replace(/\.$/, ""))
    .filter(Boolean);
  return parts.length ? parts : [text];
}

export default async function DefectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [result, contractors, { settings, provider }] = await Promise.all([getDefect(id), listContractors(), getSettings()]);
  if (!result) notFound();
  const { defect, verifications } = result;
  const audit = await listAudit({ entityIds: [id, ...verifications.map((v) => v.id)] });
  const video = defect.inspection?.video;
  const src = video ? `/api/media/${video.fileName}` : null;
  const poster = defect.evidenceImage ? evidencePath(defect.evidenceImage) : null;
  const latest = verifications[0] ?? null;
  const isDemo = defect.inspection?.provider === "demo";
  const message = defectMessage({
    id: defect.id,
    status: defect.status,
    category: defect.category,
    severity: defect.severity,
    location: defect.location,
    contractorName: defect.contractor?.company ?? null,
    lastVerdict: latest ? effectiveVerdict(latest) : null,
    belowThreshold: defect.belowThreshold,
    isDemo: isDemo || latest?.provider === "demo",
  });
  const overdue = defect.status !== "verified" && defect.status !== "dismissed" && isOverdue(defect.dueDate);
  const steps = toSteps(defect.recommendation || "No corrective action specified.");

  return (
    <>
      <PageHeader
        eyebrow={`${defect.project?.name ?? "Defect"} · ${CATEGORY_LABEL[defect.category]}`}
        title={defect.title}
        description={
          defect.inspection ? (
            <>
              Found in{" "}
              <Link href={`/inspections/${defect.inspection.id}`} className="font-medium text-volt-300 hover:text-volt-200">
                {defect.inspection.title}
              </Link>{" "}
              at {formatTimestamp(defect.timestampSec)}
            </>
          ) : undefined
        }
        actions={
          <>
            <ButtonLink href="/punch-list" variant="secondary">Punch list</ButtonLink>
            {(defect.status === "ready_for_verification" || verifications.length > 0) && (
              <ButtonLink href={`/verification?defect=${defect.id}`}>
                <ShieldCheck className="size-4" aria-hidden /> Verification workspace
              </ButtonLink>
            )}
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <SeverityBadge severity={defect.severity} withPriority />
        <StatusBadge status={defect.status} />
        <Badge>{CATEGORY_LABEL[defect.category]}</Badge>
        {defect.belowThreshold && <Badge tone="amber">Below confidence threshold</Badge>}
        {overdue && <Badge tone="rose" dot>Overdue</Badge>}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {(isDemo || latest?.provider === "demo") && <DemoNotice what="results" sample={defect.inspection?.isSample} />}
          <PhantomCallout message={message} />

          <Card>
            <CardHeader title="Evidence" description={isDemo ? "A real frame from your video. The finding attached to it is simulated." : "The analyzed frame where the defect is visible, and the source video at that moment"} />
            <CardBody>
              <DefectEvidence
                src={src}
                timestampSec={defect.timestampSec}
                evidenceImage={defect.evidenceImage}
                frames={defect.inspection?.frames ?? []}
                title={defect.title}
              />
            </CardBody>
          </Card>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card>
              <CardHeader title="Finding" />
              <CardBody className="space-y-4 text-sm">
                <p className="leading-6 text-slate-300">{defect.description}</p>
                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-white/[0.03] p-3">
                    <dt className="flex items-center gap-1.5 text-slate-400"><MapPin className="size-3.5" aria-hidden />Location</dt>
                    <dd className="mt-1 text-sm text-white">{defect.location || "Not specified"}</dd>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] p-3">
                    <dt className="flex items-center gap-1.5 text-slate-400"><Clock className="size-3.5" aria-hidden />Timestamp</dt>
                    <dd className="mt-1 font-mono text-sm text-white">{formatTimestamp(defect.timestampSec)}</dd>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] p-3">
                    <dt className="flex items-center gap-1.5 text-slate-400"><Tag className="size-3.5" aria-hidden />Category</dt>
                    <dd className="mt-1 text-sm text-white">{CATEGORY_LABEL[defect.category]}</dd>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] p-3">
                    <dt className="text-slate-400">Severity · status</dt>
                    <dd className="mt-1 flex flex-wrap gap-1"><SeverityBadge severity={defect.severity} withPriority /><StatusBadge status={defect.status} /></dd>
                  </div>
                </dl>
                <ConfidenceMeter value={defect.confidence} threshold={settings.confidenceThreshold} />
                <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 border-t border-line pt-3 text-xs sm:grid-cols-2">
                  <div className="flex justify-between gap-2 sm:block"><dt className="text-slate-500">Defect ID</dt><dd className="truncate font-mono text-slate-300" title={defect.id}>{defect.id.slice(0, 8)}</dd></div>
                  <div className="flex justify-between gap-2 sm:block"><dt className="text-slate-500">Detected</dt><dd className="text-slate-300">{formatDateTime(defect.detectedAt)}</dd></div>
                  <div className="flex justify-between gap-2 sm:block"><dt className="text-slate-500">Inspection ID</dt><dd className="truncate font-mono text-slate-300" title={defect.inspectionId}>{defect.inspectionId.slice(0, 8)}</dd></div>
                  <div className="flex justify-between gap-2 sm:block"><dt className="text-slate-500">Project ID</dt><dd className="truncate font-mono text-slate-300" title={defect.projectId}>{defect.projectId.slice(0, 8)}</dd></div>
                </dl>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Suggested corrective action" icon={<Wrench className="size-4" aria-hidden />} />
              <CardBody>
                <ol className="space-y-3">
                  {steps.map((s, i) => (
                    <li key={i} className="flex gap-3 text-sm text-slate-200">
                      <span className="grid grid-cols-1 size-6 shrink-0 place-items-center rounded-full bg-volt-500/15 text-[11px] font-semibold text-volt-200 ring-1 ring-volt-400/30">{i + 1}</span>
                      <span className="pt-0.5 leading-5">{s}.</span>
                    </li>
                  ))}
                </ol>
              </CardBody>
            </Card>
          </div>

          {verifications.length > 0 && (
            <Card>
              <CardHeader title="Before and after" description="Original evidence next to the latest follow-up" />
              <CardBody>
                <BeforeAfter
                  before={{ src, timestampSec: defect.timestampSec, poster, capturedAt: defect.createdAt }}
                  after={latest ? { src: `/api/media/${latest.video.fileName}`, capturedAt: latest.createdAt, verdict: effectiveVerdict(latest) } : null}
                />
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="Repair verifications" description="Phantom's comparison of follow-up footage against this finding" />
            {verifications.length === 0 ? (
              <CardBody><p className="text-sm text-slate-400">No verifications yet.</p></CardBody>
            ) : (
              <ul className="divide-y divide-line">
                {verifications.map((v) => (
                  <li key={v.id} className="space-y-2 px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <VerdictBadge verdict={effectiveVerdict(v)} />
                      {v.override && <Badge tone="violet">Overridden</Badge>}
                      <span className="text-xs text-slate-400">
                        {formatDateTime(v.createdAt)} · {v.provider === "demo" ? "Demo mode (simulated)" : v.model} · {percent(v.confidence)} confidence
                      </span>
                    </div>
                    <p className="text-sm text-slate-300">{v.reasoning}</p>
                    {v.override && (
                      <p className="text-xs text-slate-400">Inspector override from {humanize(v.verdict)}: {v.override.reason}</p>
                    )}
                    <OverrideForm verificationId={v.id} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-4">
          <Card glow={defect.status === "open"}>
            <CardHeader
              title="Repair coordination"
              description={defect.contractor ? `${defect.contractor.company} · due ${formatDate(defect.dueDate)}` : "Not assigned yet"}
            />
            <CardBody>
              <DefectActions defect={defect} contractors={contractors} />
            </CardBody>
          </Card>
          {defect.status === "ready_for_verification" && (
            <Card glow>
              <CardHeader title="Verify repair" description="Upload a short follow-up clip of the repaired area" icon={<ShieldCheck className="size-4" aria-hidden />} />
              <CardBody>
                <VerifyForm defectId={defect.id} location={defect.location} isRealAI={provider.isRealAI} />
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader title="Defect history" />
            <CardBody>
              {audit.length === 0 ? <p className="text-sm text-slate-400">No changes yet.</p> : <ActivityFeed events={audit} />}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
