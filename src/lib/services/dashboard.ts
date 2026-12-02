import "server-only";
import { OPEN_STATUSES } from "@/lib/domain/status";
import { DEFECT_STATUSES, effectiveOutcome, SEVERITIES, type DefectStatus, type Severity } from "@/lib/domain/types";
import { readDb } from "@/lib/store/json-store";
import { isOverdue } from "@/lib/utils";

const TREND_DAYS = 14;

export async function getDashboard() {
  const db = await readDb();
  // Demo runs archived by "Reset demo" stay in the journal but are not current work.
  const current = db.inspections.filter((i) => !i.archivedAt);
  // Every non-dismissed task counts; low-confidence ones sit in "Requires human review".
  const actionable = db.defects.filter((d) => d.status !== "dismissed");
  const active = actionable.filter((d) => OPEN_STATUSES.includes(d.status));

  const bySeverity = Object.fromEntries(
    SEVERITIES.map((s) => [s, active.filter((d) => d.severity === s).length]),
  ) as Record<Severity, number>;

  const byStatus = Object.fromEntries(
    DEFECT_STATUSES.map((s) => [s, actionable.filter((d) => d.status === s).length]),
  ) as Record<DefectStatus, number>;

  // Pass rate over decided outcomes; human-review results are not counted until someone decides.
  const decided = db.verifications.map(effectiveOutcome).filter((o) => o !== "human_review_required");
  const passRate = decided.length ? decided.filter((o) => o === "visually_verified").length / decided.length : null;
  const verified = byStatus.visually_verified;
  const repairProgress = actionable.length ? verified / actionable.length : null;

  // Daily found vs. resolved for the last TREND_DAYS days (UTC).
  const today = new Date();
  const trend = Array.from({ length: TREND_DAYS }, (_, i) => {
    const day = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (TREND_DAYS - 1 - i)),
    );
    const key = day.toISOString().slice(0, 10);
    return {
      date: key,
      found: actionable.filter((d) => d.createdAt.slice(0, 10) === key).length,
      resolved: actionable.filter((d) => d.status === "visually_verified" && d.updatedAt.slice(0, 10) === key).length,
    };
  });

  const projects = db.projects.map((p) => {
    const mine = actionable.filter((d) => d.projectId === p.id);
    const inspections = current.filter((i) => i.projectId === p.id);
    const last =
      inspections
        .map((i) => i.createdAt)
        .sort()
        .at(-1) ?? null;
    return {
      id: p.id,
      name: p.name,
      address: p.address,
      inspections: inspections.length,
      total: mine.length,
      open: mine.filter((d) => OPEN_STATUSES.includes(d.status)).length,
      critical: mine.filter((d) => OPEN_STATUSES.includes(d.status) && d.severity === "critical").length,
      verified: mine.filter((d) => d.status === "visually_verified").length,
      lastInspection: last,
    };
  });

  const contractorLoad = db.contractors
    .map((c) => {
      const open = active.filter((d) => d.contractorId === c.id);
      return {
        id: c.id,
        name: c.name,
        company: c.company,
        trade: c.trade,
        open: open.length,
        overdue: open.filter((d) => isOverdue(d.dueDate)).length,
      };
    })
    .sort((a, b) => b.open - a.open);

  const topCritical =
    active
      .filter((d) => d.severity === "critical")
      .sort((a, b) => b.confidence - a.confidence)
      .map((d) => ({ id: d.id, title: d.title, location: d.location }))[0] ?? null;

  return {
    totals: {
      inspections: current.length,
      openDefects: active.length,
      awaitingVerification: byStatus.repair_submitted + byStatus.verification_pending,
      verified,
      overdue: active.filter((d) => isOverdue(d.dueDate)).length,
      criticalOpen: bySeverity.critical,
      unassigned: byStatus.detected + byStatus.awaiting_review,
      needsReview: byStatus.requires_human_review,
      unresolved: byStatus.unresolved,
    },
    bySeverity,
    byStatus,
    passRate,
    repairProgress,
    verificationCount: db.verifications.length,
    trend,
    projects,
    contractorLoad,
    topCritical,
    recentAudit: [...db.audit].reverse().slice(0, 8),
    recentInspections: [...current].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5),
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;

/** Small counts for navigation badges. */
export async function getNavCounts() {
  const db = await readDb();
  return {
    openDefects: db.defects.filter((d) => OPEN_STATUSES.includes(d.status)).length,
    awaitingVerification: db.defects.filter((d) => d.status === "repair_submitted").length,
    coordinator: db.defects.filter(
      (d) =>
        ["detected", "awaiting_review", "requires_human_review", "unresolved"].includes(d.status) ||
        (OPEN_STATUSES.includes(d.status) && isOverdue(d.dueDate)),
    ).length,
  };
}
