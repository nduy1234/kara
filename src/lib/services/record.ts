import "server-only";
import { recordStatus } from "@/lib/domain/journal";
import type { Database, Defect, DefectStatus, FrameRef, JournalMedia } from "@/lib/domain/types";
import { formatTimestamp } from "@/lib/utils";
import { recordAudit } from "./audit";

export const shortHash = (h?: string) => (h ? h.slice(0, 12) : "not recorded");

export function frameMedia(f: FrameRef, label?: string): JournalMedia {
  return {
    fileName: f.fileName,
    label: label ?? `Frame @ ${formatTimestamp(f.timestampSec)}`,
    ...(f.sha256 ? { sha256: f.sha256 } : {}),
  };
}

/**
 * Keep an inspection's final status in step with its tasks and journal each change
 * [audit-journal-history 5]. Call inside the same mutation as the task change.
 */
export function syncInspectionClosure(db: Database, inspectionId: string): void {
  const inspection = db.inspections.find((i) => i.id === inspectionId);
  if (!inspection || inspection.status !== "completed") return;
  const status = recordStatus(
    db.defects.filter((d) => d.inspectionId === inspectionId),
    { inspections: 1, analyzed: 1 },
  );
  if (status.state === "closed" && !inspection.closedAt) {
    inspection.closedAt = new Date().toISOString();
    recordAudit(db, {
      action: "inspection.closed",
      entityType: "inspection",
      entityId: inspectionId,
      actor: "System",
      message: `Final inspection status for "${inspection.title}": ${status.label}.`,
    });
  } else if (status.state !== "closed" && inspection.closedAt) {
    inspection.closedAt = null;
    recordAudit(db, {
      action: "inspection.reopened",
      entityType: "inspection",
      entityId: inspectionId,
      actor: "System",
      message: `Inspection "${inspection.title}" reopened: ${status.label}.`,
    });
  }
}

/** Journal follow-ups to a task status change: unresolved defects and final status. */
export function afterStatusChange(db: Database, d: Defect, from: DefectStatus, cause: string): void {
  if (d.status === "unresolved" && from !== "unresolved") {
    const c = db.contractors.find((x) => x.id === d.contractorId);
    recordAudit(db, {
      action: "defect.unresolved",
      entityType: "defect",
      entityId: d.id,
      actor: "System",
      message: `"${d.title}" is unresolved: ${cause}. It goes back to ${c ? c.company : "the contractor"}.`,
    });
  }
  if (d.status !== from) syncInspectionClosure(db, d.inspectionId);
}
