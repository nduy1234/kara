import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Clock, MapPin, ShieldCheck, Sparkles, Tag, Wrench } from "lucide-react";
import { ActivityFeed } from "@/components/audit/activity";
import { DefectEvidence } from "@/components/defects/defect-evidence";
import { VerifyForm } from "@/components/defects/verify-form";
import { DemoNotice } from "@/components/phantom/demo-notice";
import { PhantomCallout } from "@/components/phantom/phantom-callout";
import { NotesThread } from "@/components/tasks/notes-thread";
import { ReminderDraft } from "@/components/tasks/reminder-draft";
import { StatusStepper } from "@/components/tasks/status-stepper";
import { TaskControls } from "@/components/tasks/task-controls";
import { TaskReview } from "@/components/tasks/task-review";
import { Badge, PriorityBadge, SeverityBadge, StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfidenceMeter } from "@/components/ui/confidence";
import { PageHeader } from "@/components/ui/page-header";
import { ComparisonViewer } from "@/components/verification/comparison-viewer";
import { HumanDecision } from "@/components/verification/human-decision";
import { VerificationResult } from "@/components/verification/verification-result";
import { nextAction, overdueDays, PRIORITY_LABEL, recommendPriority } from "@/lib/domain/coordinator";
import { VERIFIABLE_STATUSES } from "@/lib/domain/status";
import { CATEGORY_LABEL, effectiveVerdict } from "@/lib/domain/types";
import { isSafetyCritical } from "@/lib/domain/verification";
import { defectMessage } from "@/lib/phantom";
import { listAudit } from "@/lib/services/audit";
import { listContractors } from "@/lib/services/contractors";
import { getDefect } from "@/lib/services/defects";
import { getSettings } from "@/lib/services/settings";
import { formatDate, formatDateTime, formatTimestamp } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Split a recommendation into short action steps. */
function toSteps(text: string): string[] {
  const parts = text
    .split(/(?<=\.)\s+|,\s*then\s+|;\s*/i)
    .map((s) => s.trim().replace(/\.$/, ""))
    .filter(Boolean);
  return parts.length ? parts : [text];
}

const REVIEW_STATUSES = ["detected", "awaiting_review", "requires_human_review"];

export default async function RepairTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [result, contractors, { settings, provider }] = await Promise.all([
    getDefect(id),
    listContractors(),
    getSettings(),
  ]);
  if (!result) notFound();
  const { defect: task, verifications } = result;
  const audit = await listAudit({ defectId: id });
  const today = new Date().toISOString().slice(0, 10);
  const video = task.inspection?.video;
  const src = video ? `/api/media/${video.fileName}` : null;
  const latest = verifications[0] ?? null;
  const isDemo = task.inspection?.provider === "demo";
  const failed = verifications.filter((v) => effectiveVerdict(v) === "not_fixed").length;
  const recommended = recommendPriority(task, {
    today,
    threshold: settings.confidenceThreshold,
    failedVerifications: failed,
  });
  const action = nextAction(task, {
    today,
    contractorName: task.contractor?.company ?? null,
    suggestedName: task.suggestedContractor?.company ?? null,
  });
  const late = overdueDays(task, today);
  const message = defectMessage({
    id: task.id,
    status: task.status,
    category: task.category,
    severity: task.severity,
    location: task.location,
    contractorName: task.contractor?.company ?? null,
    lastVerdict: latest ? effectiveVerdict(latest) : null,
    belowThreshold: task.belowThreshold,
    isDemo: isDemo || latest?.provider === "demo",
  });
  const inReview = REVIEW_STATUSES.includes(task.status) && !(task.status === "requires_human_review" && latest);
  const safety = isSafetyCritical(task);
  const steps = toSteps(task.recommendation || "No corrective action specified.");
  // Low-confidence detections are reviewed, not verified; human-review tasks are verifiable only after a repair check.
  const canVerify =
    VERIFIABLE_STATUSES.includes(task.status) &&
    !(task.status === "requires_human_review" && verifications.length === 0);

  return (
    <>
      <PageHeader
        eyebrow={`Repair task · ${task.project?.name ?? ""} · ${CATEGORY_LABEL[task.category]}`}
        title={task.title}
        description={
          task.inspection ? (
            <>
              Detected in{" "}
              <Link
                href={`/inspections/${task.inspection.id}`}
                className="font-medium text-volt-300 hover:text-volt-200"
              >
                {task.inspection.title}
              </Link>{" "}
              at {formatTimestamp(task.timestampSec)} on {formatDate(task.detectedAt)}
            </>
          ) : undefined
        }
        actions={
          <>
            <ButtonLink href="/coordinator" variant="secondary">
              <Sparkles className="size-4" aria-hidden /> Coordinator
            </ButtonLink>
            {(canVerify || verifications.length > 0) && (
              <ButtonLink href={`/verification?defect=${task.id}`}>
                <ShieldCheck className="size-4" aria-hidden /> Verification workspace
              </ButtonLink>
            )}
          </>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <StatusBadge status={task.status} />
        <PriorityBadge priority={task.priority} />
        <SeverityBadge severity={task.severity} />
        <Badge>{CATEGORY_LABEL[task.category]}</Badge>
        {task.belowThreshold && <Badge tone="amber">Below confidence threshold</Badge>}
        {late && (
          <Badge tone="rose" dot>
            {late} day{late === 1 ? "" : "s"} overdue
          </Badge>
        )}
        {task.approvedAt && <Badge tone="emerald">Approved {formatDate(task.approvedAt)}</Badge>}
        {safety && (
          <Badge tone="rose" dot>
            Safety-critical: human sign-off required
          </Badge>
        )}
        {task.supersededAt && <Badge>Superseded by re-analysis {formatDate(task.supersededAt)}</Badge>}
      </div>

      <Card className="mb-6">
        <CardBody>
          <StatusStepper status={task.status} hadVerification={verifications.length > 0} />
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {(isDemo || latest?.provider === "demo") && <DemoNotice what="results" sample={task.inspection?.isSample} />}
          <PhantomCallout message={message} />

          <Card>
            <CardHeader
              title="Evidence"
              description={
                isDemo
                  ? "A real frame from your video. The finding attached to it is simulated."
                  : "The analyzed frame where the defect is visible, and the source video at that moment"
              }
            />
            <CardBody>
              <DefectEvidence
                src={src}
                timestampSec={task.timestampSec}
                evidenceImage={task.evidenceImage}
                frames={task.inspection?.frames ?? []}
                title={task.title}
              />
            </CardBody>
          </Card>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card>
              <CardHeader title="Defect" />
              <CardBody className="space-y-4 text-sm">
                <p className="leading-6 text-slate-300">{task.description}</p>
                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-white/[0.03] p-3">
                    <dt className="flex items-center gap-1.5 text-slate-400">
                      <MapPin className="size-3.5" aria-hidden />
                      Location
                    </dt>
                    <dd className="mt-1 text-sm text-white">{task.location || "Not specified"}</dd>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] p-3">
                    <dt className="flex items-center gap-1.5 text-slate-400">
                      <Clock className="size-3.5" aria-hidden />
                      Timestamp
                    </dt>
                    <dd className="mt-1 font-mono text-sm text-white">{formatTimestamp(task.timestampSec)}</dd>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] p-3">
                    <dt className="flex items-center gap-1.5 text-slate-400">
                      <Tag className="size-3.5" aria-hidden />
                      Category
                    </dt>
                    <dd className="mt-1 text-sm text-white">{CATEGORY_LABEL[task.category]}</dd>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] p-3">
                    <dt className="text-slate-400">Severity · priority</dt>
                    <dd className="mt-1 flex flex-wrap gap-1">
                      <SeverityBadge severity={task.severity} />
                      <PriorityBadge priority={task.priority} />
                    </dd>
                  </div>
                </dl>
                <ConfidenceMeter value={task.confidence} threshold={settings.confidenceThreshold} />
                <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 border-t border-line pt-3 text-xs sm:grid-cols-2">
                  <div className="flex justify-between gap-2 sm:block">
                    <dt className="text-slate-500">Task ID</dt>
                    <dd className="truncate font-mono text-slate-300" title={task.id}>
                      {task.id.slice(0, 8)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 sm:block">
                    <dt className="text-slate-500">Detected</dt>
                    <dd className="text-slate-300">{formatDateTime(task.detectedAt)}</dd>
                  </div>
                  <div className="flex justify-between gap-2 sm:block">
                    <dt className="text-slate-500">Inspection ID</dt>
                    <dd className="truncate font-mono text-slate-300" title={task.inspectionId}>
                      {task.inspectionId.slice(0, 8)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 sm:block">
                    <dt className="text-slate-500">Project ID</dt>
                    <dd className="truncate font-mono text-slate-300" title={task.projectId}>
                      {task.projectId.slice(0, 8)}
                    </dd>
                  </div>
                </dl>
              </CardBody>
            </Card>
            <Card>
              <CardHeader
                title="Corrective action"
                icon={<Wrench className="size-4" aria-hidden />}
                description={`Responsible trade: ${task.suggestedTrade}`}
              />
              <CardBody>
                <ol className="space-y-3">
                  {steps.map((s, i) => (
                    <li key={i} className="flex gap-3 text-sm text-slate-200">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-volt-500/15 text-[11px] font-semibold text-volt-200 ring-1 ring-volt-400/30">
                        {i + 1}
                      </span>
                      <span className="pt-0.5 leading-5">{s}.</span>
                    </li>
                  ))}
                </ol>
              </CardBody>
            </Card>
          </div>

          {latest && (
            <Card>
              <CardHeader
                title="Repair verification"
                description={`${verifications.length} attempt${verifications.length === 1 ? "" : "s"} · latest ${formatDateTime(latest.createdAt)}`}
                action={
                  <Link
                    href={`/verification?defect=${task.id}`}
                    className="text-xs font-medium text-volt-300 hover:text-volt-200"
                  >
                    Open workspace
                  </Link>
                }
              />
              <CardBody className="space-y-6">
                <ComparisonViewer
                  before={
                    latest.before ??
                    (task.evidenceImage ? { fileName: task.evidenceImage, timestampSec: task.timestampSec } : null)
                  }
                  after={latest.frames}
                  bestAfterIndex={latest.bestAfterIndex}
                  observations={latest.observations}
                />
                <VerificationResult v={latest} threshold={settings.confidenceThreshold} />
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader
              title="Activity history"
              description="From the inspection journal"
              action={
                <Link
                  href={`/audit?defectId=${task.id}&order=asc`}
                  className="text-xs font-medium text-volt-300 hover:text-volt-200"
                >
                  Open in journal
                </Link>
              }
            />
            <CardBody>
              {audit.length === 0 ? (
                <p className="text-sm text-slate-400">No activity yet.</p>
              ) : (
                <ActivityFeed events={audit} />
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-4">
          <Card glow>
            <CardHeader
              title="Next action"
              icon={<Sparkles className="size-4" aria-hidden />}
              description="Recommended by the repair coordinator"
            />
            <CardBody className="space-y-3">
              <p className="text-sm font-medium text-white">{action.label}</p>
              <p className="text-xs text-slate-400">{action.reason}</p>
              {recommended.priority !== task.priority && (
                <p className="rounded-lg bg-amber-400/10 px-3 py-2 text-xs text-amber-200 ring-1 ring-inset ring-amber-400/30">
                  Recommended priority is {PRIORITY_LABEL[recommended.priority]} ({recommended.reasons.join(", ")}).
                  Change it below if you agree.
                </p>
              )}
              {action.href !== `/defects/${task.id}` && (
                <Link
                  href={action.href}
                  className="inline-flex items-center gap-1 text-xs font-medium text-volt-300 hover:text-volt-200"
                >
                  Go <ArrowRight className="size-3" aria-hidden />
                </Link>
              )}
              {task.contractor && ["assigned", "in_progress", "unresolved"].includes(task.status) && (
                <ReminderDraft taskId={task.id} label={late ? "Draft overdue follow-up" : "Draft follow-up"} />
              )}
            </CardBody>
          </Card>

          {inReview ? (
            <Card glow>
              <CardHeader
                title="Review AI-generated task"
                description={task.approvedAt ? "Approved · needs a contractor" : "Approve, edit, or assign"}
              />
              <CardBody>
                <TaskReview task={task} contractors={contractors} recommended={recommended} />
              </CardBody>
            </Card>
          ) : null}

          <Card>
            <CardHeader
              title={inReview ? "Priority, severity, and status" : "Repair coordination"}
              description={
                task.contractor ? `${task.contractor.company} · due ${formatDate(task.dueDate)}` : "Not assigned"
              }
            />
            <CardBody>
              <TaskControls task={task} contractors={contractors} reviewMode={inReview} hasVerification={!!latest} />
            </CardBody>
          </Card>

          {latest && task.status === "requires_human_review" && (
            <Card glow>
              <CardHeader title="Human decision required" icon={<ShieldCheck className="size-4" aria-hidden />} />
              <CardBody>
                <HumanDecision
                  verificationId={latest.id}
                  aiVerdict={latest.verdict}
                  safetyCritical={latest.safetyCritical || safety}
                  pending
                />
              </CardBody>
            </Card>
          )}

          {canVerify && (
            <Card glow>
              <CardHeader
                title="Verify repair"
                description="Upload a follow-up video or photos of the repaired area"
                icon={<ShieldCheck className="size-4" aria-hidden />}
              />
              <CardBody>
                <VerifyForm
                  defectId={task.id}
                  isRealAI={provider.isRealAI}
                  sampleAvailable={Boolean(task.inspection?.isSample)}
                />
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="Notes" description={`${task.notes.length} note${task.notes.length === 1 ? "" : "s"}`} />
            <CardBody>
              <NotesThread taskId={task.id} notes={task.notes} />
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
