import Link from "next/link";
import { notFound } from "next/navigation";
import { DefectActions } from "@/components/defects/defect-actions";
import { OverrideForm } from "@/components/defects/override-form";
import { VerifyForm } from "@/components/defects/verify-form";
import { Badge, SeverityBadge, StatusBadge, VerdictBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { effectiveVerdict } from "@/lib/domain/types";
import { listAudit } from "@/lib/services/audit";
import { listContractors } from "@/lib/services/contractors";
import { getDefect } from "@/lib/services/defects";
import { formatDate, formatDateTime, formatTimestamp, humanize, isOverdue, percent } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DefectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [result, contractors] = await Promise.all([getDefect(id), listContractors()]);
  if (!result) notFound();
  const { defect, verifications } = result;
  const audit = await listAudit({ entityIds: [id, ...verifications.map((v) => v.id)] });
  const video = defect.inspection?.video;
  // Media fragment starts playback at the evidence timestamp [defect-detection-evidence 4.2].
  const src = video ? `/api/media/${video.fileName}#t=${Math.max(0, defect.timestampSec)}` : null;

  return (
    <>
      <PageHeader
        eyebrow={defect.project?.name ?? "Defect"}
        title={defect.title}
        description={
          defect.inspection ? (
            <>
              Found in{" "}
              <Link href={`/inspections/${defect.inspection.id}`} className="font-medium text-brand-600 hover:text-brand-700">
                {defect.inspection.title}
              </Link>{" "}
              at {formatTimestamp(defect.timestampSec)}
            </>
          ) : undefined
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <SeverityBadge severity={defect.severity} />
        <StatusBadge status={defect.status} />
        <Badge>{humanize(defect.category)}</Badge>
        <Badge tone={defect.belowThreshold ? "amber" : "slate"}>{percent(defect.confidence)} AI confidence</Badge>
        {isOverdue(defect.dueDate) && defect.status !== "verified" && <Badge tone="red">Overdue</Badge>}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Card>
            <CardHeader title="Video evidence" description={`Starts at ${formatTimestamp(defect.timestampSec)}`} />
            <CardBody>
              {src ? (
                <video src={src} controls playsInline preload="metadata" className="aspect-video w-full rounded-lg bg-black" />
              ) : (
                <div className="grid aspect-video place-items-center rounded-lg bg-slate-900 text-sm text-slate-300">
                  Sample defect: no video attached.
                </div>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Finding" />
            <CardBody className="space-y-4 text-sm">
              <div>
                <p className="font-medium text-slate-700">Description</p>
                <p className="mt-1 text-slate-600">{defect.description}</p>
              </div>
              <div>
                <p className="font-medium text-slate-700">Location</p>
                <p className="mt-1 text-slate-600">{defect.location || "Not specified"}</p>
              </div>
              <div>
                <p className="font-medium text-slate-700">Recommended fix</p>
                <p className="mt-1 text-slate-600">{defect.recommendation || "Not specified"}</p>
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Repair verifications" description="AI comparison of follow-up footage against the original finding." />
            {verifications.length === 0 ? (
              <CardBody>
                <p className="text-sm text-slate-500">No verifications yet.</p>
              </CardBody>
            ) : (
              <ul className="divide-y divide-slate-100">
                {verifications.map((v) => (
                  <li key={v.id} className="space-y-2 px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <VerdictBadge verdict={effectiveVerdict(v)} />
                      <span className="text-xs text-slate-500">
                        {formatDateTime(v.createdAt)} · {v.provider === "demo" ? "Demo AI" : v.model} · {percent(v.confidence)}
                      </span>
                      {v.override && <Badge tone="violet">Overridden</Badge>}
                    </div>
                    <p className="text-sm text-slate-700">{v.reasoning}</p>
                    {v.override && (
                      <p className="text-xs text-slate-500">
                        Inspector override from {humanize(v.verdict)}: {v.override.reason}
                      </p>
                    )}
                    <video src={`/api/media/${v.video.fileName}`} controls playsInline preload="none" className="aspect-video w-full max-w-md rounded-lg bg-black" />
                    <OverrideForm verificationId={v.id} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader
              title="Repair coordination"
              description={defect.contractor ? `${defect.contractor.name}, ${defect.contractor.company} · due ${formatDate(defect.dueDate)}` : "Not assigned"}
            />
            <CardBody>
              <DefectActions defect={defect} contractors={contractors} />
            </CardBody>
          </Card>
          {defect.status === "ready_for_verification" && (
            <Card className="border-amber-200">
              <CardHeader title="Verify repair" description="Upload a short follow-up video of the repaired area." />
              <CardBody>
                <VerifyForm defectId={defect.id} />
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader title="Defect history" />
            <ul className="divide-y divide-slate-100">
              {audit.length === 0 && <li className="px-5 py-3 text-sm text-slate-500">No changes yet.</li>}
              {audit.map((e) => (
                <li key={e.id} className="px-5 py-3">
                  <p className="text-sm text-slate-800">{e.message}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{formatDateTime(e.at)} · {e.actor}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
