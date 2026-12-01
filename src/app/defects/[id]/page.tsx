import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, MapPin, ShieldCheck, Tag, Wrench } from "lucide-react";
import { ActivityFeed } from "@/components/audit/activity";
import { DefectActions } from "@/components/defects/defect-actions";
import { DefectEvidence } from "@/components/defects/defect-evidence";
import { OverrideForm } from "@/components/defects/override-form";
import { VerifyForm } from "@/components/defects/verify-form";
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
  const [result, contractors, { settings }] = await Promise.all([getDefect(id), listContractors(), getSettings()]);
  if (!result) notFound();
  const { defect, verifications } = result;
  const audit = await listAudit({ entityIds: [id, ...verifications.map((v) => v.id)] });
  const video = defect.inspection?.video;
  const src = video ? `/api/media/${video.fileName}` : null;
  const poster = defect.evidenceImage ? `/api/media/${defect.evidenceImage}` : null;
  const latest = verifications[0] ?? null;
  const message = defectMessage({
    id: defect.id,
    status: defect.status,
    category: defect.category,
    severity: defect.severity,
    location: defect.location,
    contractorName: defect.contractor?.company ?? null,
    lastVerdict: latest ? effectiveVerdict(latest) : null,
    belowThreshold: defect.belowThreshold,
  });
  const overdue = defect.status !== "verified" && defect.status !== "dismissed" && isOverdue(defect.dueDate);
  const steps = toSteps(defect.recommendation || "No corrective action specified.");

  return (
    <>
      <PageHeader
        eyebrow={`${defect.project?.name ?? "Defect"} · ${humanize(defect.category)}`}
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
        <Badge>{humanize(defect.category)}</Badge>
        {defect.belowThreshold && <Badge tone="amber">Below confidence threshold</Badge>}
        {overdue && <Badge tone="rose" dot>Overdue</Badge>}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <PhantomCallout message={message} />

          <Card>
            <CardHeader title="Evidence" description="Source video at the moment Phantom saw the defect" />
            <CardBody>
              <DefectEvidence src={src} timestampSec={defect.timestampSec} poster={poster} />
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
                    <dd className="mt-1 text-sm text-white">{humanize(defect.category)}</dd>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] p-3">
                    <dt className="text-slate-400">Severity</dt>
                    <dd className="mt-1"><SeverityBadge severity={defect.severity} withPriority /></dd>
                  </div>
                </dl>
                <ConfidenceMeter value={defect.confidence} threshold={settings.confidenceThreshold} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Recommended corrective action" icon={<Wrench className="size-4" aria-hidden />} />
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
                        {formatDateTime(v.createdAt)} · {v.provider === "demo" ? "Demo AI" : v.model} · {percent(v.confidence)} confidence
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
                <VerifyForm defectId={defect.id} location={defect.location} />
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
