import "server-only";
import { buildPlan, draftReminder, overdueDays, type CoordinatorPlan } from "@/lib/domain/coordinator";
import { HttpError } from "@/lib/http";
import { readDb } from "@/lib/store/json-store";
import { failedVerificationCounts } from "./defects";

/** Read-only coordinator plan: ranked next actions, overdue work, pending approvals. */
export async function getCoordinatorPlan(opts: { projectId?: string } = {}): Promise<CoordinatorPlan> {
  const db = await readDb();
  const defects = opts.projectId ? db.defects.filter((d) => d.projectId === opts.projectId) : db.defects;
  return buildPlan(defects, db.contractors, {
    today: new Date().toISOString().slice(0, 10),
    threshold: db.settings.confidenceThreshold,
    failedVerifications: failedVerificationCounts(db),
  });
}

/** Reminder text for the inspector to copy. Nothing is sent [repair-coordination 5.1]. */
export async function getReminderDraft(defectId: string): Promise<{ to: string; subject: string; body: string }> {
  const db = await readDb();
  const d = db.defects.find((x) => x.id === defectId);
  if (!d) throw new HttpError(404, "Repair task not found.");
  const c = db.contractors.find((x) => x.id === d.contractorId);
  if (!c) throw new HttpError(409, "This task has no assigned contractor.");
  const late = overdueDays(d, new Date().toISOString().slice(0, 10));
  return { to: c.email, subject: `${late ? "Overdue: " : "Follow-up: "}${d.title}`, body: draftReminder(d, c, late) };
}
