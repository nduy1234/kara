import { notFound } from "next/navigation";
import { ClipboardList, Film } from "lucide-react";
import Link from "next/link";
import { ActivityFeed } from "@/components/audit/activity";
import { ReportButton } from "@/components/journal/report-button";
import { AnalysisWatcher } from "@/components/inspections/analysis-watcher";
import { AnalyzeButton } from "@/components/inspections/analyze-button";
import { InspectionWorkspace } from "@/components/inspections/inspection-workspace";
import { DemoNotice } from "@/components/phantom/demo-notice";
import { PhantomCallout } from "@/components/phantom/phantom-callout";
import { Badge, InspectionStatusBadge, SeverityBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PROVIDER_LABEL, SEVERITIES } from "@/lib/domain/types";
import { inspectionMessage } from "@/lib/phantom";
import { listAudit } from "@/lib/services/audit";
import { getInspection } from "@/lib/services/inspections";
import { getSettings } from "@/lib/services/settings";
import { formatBytes, formatDateTime, formatTimestamp } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function InspectionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [result, { settings, provider }, audit] = await Promise.all([
    getInspection(id),
    getSettings(),
    listAudit({ inspectionId: id, limit: 12 }),
  ]);
  if (!result) notFound();
  const { inspection, project } = result;
  // Superseded findings from earlier runs stay in the journal but are not shown as current work.
  const defects = result.defects.filter((d) => !d.supersededAt);
  const superseded = result.defects.length - defects.length;
  const threshold = settings.confidenceThreshold;
  const src = inspection.video ? `/api/media/${inspection.video.fileName}` : null;
  const findings = defects.map((d) => ({
    id: d.id,
    title: d.title,
    description: d.description,
    severity: d.severity,
    status: d.status,
    category: d.category,
    detectedAt: d.detectedAt,
    location: d.location,
    timestampSec: d.timestampSec,
    confidence: d.confidence,
    belowThreshold: d.confidence < threshold,
    evidenceImage: d.evidenceImage ?? null,
  }));
  const actionable = findings.filter((f) => f.status !== "dismissed" && !f.belowThreshold);
  const isDemo = inspection.provider === "demo";
  // The provider that a (re-)run would use now. Demo mode is never presented as AI analysis [video-inspection-workflow 5.5].
  const runsDemo = !provider.isRealAI;
  const message = inspectionMessage(
    inspection,
    findings.filter((f) => f.status !== "dismissed"),
    isDemo,
  );

  return (
    <>
      <PageHeader
        eyebrow={project?.name ?? "Inspection"}
        title={inspection.title}
        description={`${inspection.location || "No location"} · Uploaded ${formatDateTime(inspection.createdAt)} by ${inspection.inspector}`}
        actions={
          <>
            <ButtonLink href="/inspections" variant="secondary">
              <Film className="size-4" aria-hidden /> All inspections
            </ButtonLink>
            {inspection.status === "completed" && inspection.video && (
              <AnalyzeButton
                inspectionId={inspection.id}
                label={runsDemo ? "Re-run demo analysis" : "Re-run analysis"}
                variant="secondary"
                simulated={runsDemo}
              />
            )}
            <ReportButton
              href={`/api/inspections/${inspection.id}/report`}
              label="Inspection PDF"
              variant="secondary"
            />
            <ButtonLink href={project ? `/punch-list?projectId=${project.id}` : "/punch-list"}>
              <ClipboardList className="size-4" aria-hidden /> Punch list
            </ButtonLink>
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-2 text-xs text-slate-300">
        <InspectionStatusBadge status={inspection.status} />
        {inspection.provider && (
          <Badge tone={isDemo ? "amber" : "volt"}>
            {isDemo ? "Demo mode · simulated" : `${PROVIDER_LABEL[inspection.provider]} · ${inspection.model}`}
          </Badge>
        )}
        {inspection.frames.length > 0 && <Badge>{inspection.frames.length} frames analyzed</Badge>}
        {inspection.analyses.length > 1 && <Badge>{inspection.analyses.length} analysis runs</Badge>}
        {superseded > 0 && (
          <Badge tone="slate">
            {superseded} superseded finding{superseded === 1 ? "" : "s"} kept in the journal
          </Badge>
        )}
        {inspection.video && (
          <Badge>
            {formatBytes(inspection.video.sizeBytes)}
            {inspection.video.durationSec ? ` · ${formatTimestamp(inspection.video.durationSec)}` : ""}
          </Badge>
        )}
      </div>

      {((isDemo && inspection.status === "completed") || (runsDemo && inspection.status !== "completed")) && (
        <DemoNotice
          what={inspection.status === "completed" ? "findings" : "analysis results"}
          sample={inspection.isSample}
          className="mb-6"
        />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <PhantomCallout message={message} className="lg:col-span-2" />
        <Card>
          <CardBody>
            <p className="text-xs font-medium tracking-wide text-slate-400 uppercase">Punch list impact</p>
            <p className="mt-2 font-display text-3xl font-semibold text-white tabular-nums">{actionable.length}</p>
            <p className="text-xs text-slate-400">actionable findings at ≥ {Math.round(threshold * 100)}% confidence</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {SEVERITIES.map((s) => (
                <span key={s} className="flex items-center gap-1.5 text-sm text-slate-300">
                  <SeverityBadge severity={s} />
                  <span className="tabular-nums">{actionable.filter((d) => d.severity === s).length}</span>
                </span>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>

      {inspection.status === "analyzing" && (
        <Card className="mt-6" glow>
          <CardHeader title="Processing" description="Phantom is analyzing this walkthrough" />
          <CardBody>
            <AnalysisWatcher inspectionId={inspection.id} />
          </CardBody>
        </Card>
      )}
      {inspection.isSample && inspection.status !== "completed" && (
        <Card className="mt-6">
          <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-300">
              This is a sample walkthrough made of illustrations, not a video, so it cannot be analyzed. Its findings
              come from the guided demo.
            </p>
            <ButtonLink href="/demo" variant="secondary">
              Continue the guided demo
            </ButtonLink>
          </CardBody>
        </Card>
      )}
      {!inspection.isSample && (inspection.status === "uploaded" || inspection.status === "failed") && (
        <Card className="mt-6">
          <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-300">
              {inspection.status === "failed"
                ? `Analysis failed: ${inspection.error}`
                : "This video has not been analyzed yet."}
            </p>
            <AnalyzeButton
              inspectionId={inspection.id}
              label={
                runsDemo
                  ? inspection.status === "failed"
                    ? "Retry demo analysis"
                    : "Run demo analysis (simulated)"
                  : inspection.status === "failed"
                    ? "Retry analysis"
                    : "Run AI analysis"
              }
              simulated={runsDemo}
            />
          </CardBody>
        </Card>
      )}

      <Card className="mt-6">
        <CardHeader
          title={isDemo ? "Findings (simulated)" : "AI findings"}
          description="Every finding has an evidence frame and timestamp. Click a thumbnail, marker, or frame to jump there."
        />
        <CardBody>
          <InspectionWorkspace
            src={src}
            durationSec={inspection.video?.durationSec ?? null}
            findings={findings}
            threshold={threshold}
            frames={inspection.frames}
          />
        </CardBody>
      </Card>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title={isDemo ? "Summary (Demo mode)" : "AI summary"}
            description={
              inspection.provider
                ? isDemo
                  ? "Simulated, not AI analysis"
                  : `Generated by ${PROVIDER_LABEL[inspection.provider]} (${inspection.model})`
                : undefined
            }
          />
          <CardBody>
            <p className="text-sm leading-6 text-slate-300">{inspection.summary ?? "No summary yet."}</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Inspection journal"
            description="Latest events"
            action={
              <Link
                href={`/audit?projectId=${inspection.projectId}&order=asc`}
                className="text-xs font-medium text-volt-300 hover:text-volt-200"
              >
                Full record
              </Link>
            }
          />
          <CardBody>
            {audit.length ? <ActivityFeed events={audit} /> : <p className="text-sm text-slate-400">No events yet.</p>}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
