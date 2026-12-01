import { notFound } from "next/navigation";
import { AnalyzeButton } from "@/components/inspections/analyze-button";
import { EvidencePlayer } from "@/components/inspections/evidence-player";
import { InspectionStatusBadge, SeverityBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { SEVERITIES } from "@/lib/domain/types";
import { listAudit } from "@/lib/services/audit";
import { getInspection } from "@/lib/services/inspections";
import { getSettings } from "@/lib/services/settings";
import { formatBytes, formatDateTime, formatTimestamp, humanize } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function InspectionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [result, { settings }, audit] = await Promise.all([getInspection(id), getSettings(), listAudit({ entityId: id })]);
  if (!result) notFound();
  const { inspection, defects, project } = result;
  const src = inspection.video ? `/api/media/${inspection.video.fileName}` : null;
  const counted = defects.filter((d) => d.status !== "dismissed" && d.confidence >= settings.confidenceThreshold);

  return (
    <>
      <PageHeader
        eyebrow={project?.name ?? "Inspection"}
        title={inspection.title}
        description={`${inspection.location || "No location"} · Uploaded ${formatDateTime(inspection.createdAt)} by ${inspection.inspector}`}
        actions={
          <>
            <ButtonLink href="/inspections" variant="secondary">All inspections</ButtonLink>
            <ButtonLink href="/punch-list">Open punch list</ButtonLink>
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-3 text-sm text-slate-600">
        <InspectionStatusBadge status={inspection.status} />
        {inspection.provider && <span>Analyzed by {inspection.provider === "demo" ? "Demo AI" : `Gemini (${inspection.model})`}</span>}
        {inspection.video && (
          <span>
            {formatBytes(inspection.video.sizeBytes)}
            {inspection.video.durationSec ? ` · ${formatTimestamp(inspection.video.durationSec)}` : ""}
          </span>
        )}
      </div>

      {inspection.status === "failed" && (
        <Card className="mb-6 border-red-200">
          <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-red-700">Analysis failed: {inspection.error}</p>
            <AnalyzeButton inspectionId={inspection.id} label="Retry analysis" />
          </CardBody>
        </Card>
      )}
      {inspection.status === "uploaded" && (
        <Card className="mb-6">
          <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">This video has not been analyzed yet.</p>
            <AnalyzeButton inspectionId={inspection.id} />
          </CardBody>
        </Card>
      )}
      {inspection.status === "analyzing" && (
        <Card className="mb-6">
          <CardBody>
            <p className="text-sm text-slate-600">AI analysis is running. Refresh in a moment to see results.</p>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title="Video evidence" description="Click a timestamp to jump to the frame where the defect is visible." />
        <CardBody>
          <EvidencePlayer src={src} defects={defects} threshold={settings.confidenceThreshold} />
        </CardBody>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="AI summary" />
          <CardBody>
            <p className="text-sm leading-6 text-slate-700">{inspection.summary ?? "No summary yet."}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              {SEVERITIES.map((s) => (
                <div key={s} className="flex items-center gap-2 text-sm text-slate-600">
                  <SeverityBadge severity={s} />
                  {counted.filter((d) => d.severity === s).length}
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Inspection journal" />
          <ul className="divide-y divide-slate-100">
            {audit.map((e) => (
              <li key={e.id} className="px-5 py-3">
                <p className="text-sm text-slate-800">{e.message}</p>
                <p className="mt-0.5 text-xs text-slate-500">{formatDateTime(e.at)} · {e.actor} · {humanize(e.action.split(".")[1] ?? e.action)}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
