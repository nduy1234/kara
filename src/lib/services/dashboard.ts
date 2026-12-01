import "server-only";
import { OPEN_STATUSES } from "@/lib/domain/status";
import { effectiveVerdict, SEVERITIES, type Severity } from "@/lib/domain/types";
import { readDb } from "@/lib/store/json-store";
import { isOverdue } from "@/lib/utils";

export async function getDashboard() {
  const db = await readDb();
  const active = db.defects.filter((d) => OPEN_STATUSES.includes(d.status));

  const bySeverity = Object.fromEntries(
    SEVERITIES.map((s) => [s, active.filter((d) => d.severity === s).length]),
  ) as Record<Severity, number>;

  const verdicts = db.verifications.map(effectiveVerdict);
  const decided = verdicts.filter((v) => v !== "inconclusive");
  const passRate = decided.length ? decided.filter((v) => v === "verified").length / decided.length : null;

  const contractorLoad = db.contractors
    .map((c) => {
      const open = active.filter((d) => d.contractorId === c.id);
      return {
        id: c.id,
        name: c.name,
        company: c.company,
        open: open.length,
        overdue: open.filter((d) => isOverdue(d.dueDate)).length,
      };
    })
    .sort((a, b) => b.open - a.open);

  return {
    totals: {
      inspections: db.inspections.length,
      openDefects: active.length,
      awaitingVerification: db.defects.filter((d) => d.status === "ready_for_verification").length,
      verified: db.defects.filter((d) => d.status === "verified").length,
      overdue: active.filter((d) => isOverdue(d.dueDate)).length,
    },
    bySeverity,
    passRate,
    verificationCount: db.verifications.length,
    contractorLoad,
    recentAudit: [...db.audit].reverse().slice(0, 8),
    recentInspections: [...db.inspections].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4),
  };
}
