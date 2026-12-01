import "server-only";
import { OPEN_STATUSES } from "@/lib/domain/status";
import {
  DEFECT_STATUSES,
  effectiveVerdict,
  SEVERITIES,
  type DefectStatus,
  type Severity,
} from "@/lib/domain/types";
import { readDb } from "@/lib/store/json-store";
import { isOverdue } from "@/lib/utils";

const TREND_DAYS = 14;

export async function getDashboard() {
  const db = await readDb();
  const threshold = db.settings.confidenceThreshold;
  // Below-threshold findings are held for review and do not count as actionable work.
  const actionable = db.defects.filter((d) => d.status !== "dismissed" && d.confidence >= threshold);
  const active = actionable.filter((d) => OPEN_STATUSES.includes(d.status));

  const bySeverity = Object.fromEntries(
    SEVERITIES.map((s) => [s, active.filter((d) => d.severity === s).length]),
  ) as Record<Severity, number>;

  const byStatus = Object.fromEntries(
    DEFECT_STATUSES.map((s) => [s, actionable.filter((d) => d.status === s).length]),
  ) as Record<DefectStatus, number>;

  const verdicts = db.verifications.map(effectiveVerdict);
  const decided = verdicts.filter((v) => v !== "inconclusive");
  const passRate = decided.length ? decided.filter((v) => v === "verified").length / decided.length : null;
  const verified = byStatus.verified;
  const repairProgress = actionable.length ? verified / actionable.length : null;

  // Daily found vs. resolved for the last TREND_DAYS days (UTC).
  const today = new Date();
  const trend = Array.from({ length: TREND_DAYS }, (_, i) => {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (TREND_DAYS - 1 - i)));
    const key = day.toISOString().slice(0, 10);
    return {
      date: key,
      found: actionable.filter((d) => d.createdAt.slice(0, 10) === key).length,
      resolved: actionable.filter((d) => d.status === "verified" && d.updatedAt.slice(0, 10) === key).length,
    };
  });

  const projects = db.projects.map((p) => {
    const mine = actionable.filter((d) => d.projectId === p.id);
    const inspections = db.inspections.filter((i) => i.projectId === p.id);
    const last = inspections.map((i) => i.createdAt).sort().at(-1) ?? null;
    return {
      id: p.id,
      name: p.name,
      address: p.address,
      inspections: inspections.length,
      total: mine.length,
      open: mine.filter((d) => OPEN_STATUSES.includes(d.status)).length,
      critical: mine.filter((d) => OPEN_STATUSES.includes(d.status) && d.severity === "critical").length,
      verified: mine.filter((d) => d.status === "verified").length,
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

  const topCritical = active
    .filter((d) => d.severity === "critical")
    .sort((a, b) => b.confidence - a.confidence)
    .map((d) => ({ id: d.id, title: d.title, location: d.location }))[0] ?? null;

  return {
    totals: {
      inspections: db.inspections.length,
      openDefects: active.length,
      awaitingVerification: byStatus.ready_for_verification,
      verified,
      overdue: active.filter((d) => isOverdue(d.dueDate)).length,
      criticalOpen: bySeverity.critical,
      unassigned: byStatus.open,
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
    recentInspections: [...db.inspections].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5),
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;

/** Small counts for navigation badges. */
export async function getNavCounts() {
  const db = await readDb();
  const threshold = db.settings.confidenceThreshold;
  const actionable = db.defects.filter((d) => d.confidence >= threshold);
  return {
    openDefects: actionable.filter((d) => OPEN_STATUSES.includes(d.status)).length,
    awaitingVerification: actionable.filter((d) => d.status === "ready_for_verification").length,
  };
}
