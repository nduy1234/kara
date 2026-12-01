import "server-only";
import { randomUUID } from "node:crypto";
import { PRIORITY_LABEL, recommendPriority, suggestDueDate } from "@/lib/domain/coordinator";
import type { ApproveTaskInput, DefectFilter, UpdateDefectInput } from "@/lib/domain/schemas";
import { effectiveVerdict } from "@/lib/domain/types";
import { canTransition, DEFECT_STATUS_LABEL, OPEN_STATUSES, requiresReason } from "@/lib/domain/status";
import { isSafetyCritical } from "@/lib/domain/verification";
import type {
  Contractor,
  Database,
  Defect,
  Inspection,
  JournalKind,
  Project,
  TaskNote,
  Verification,
} from "@/lib/domain/types";
import { HttpError } from "@/lib/http";
import { csvRows } from "@/lib/csv";
import { evidencePath } from "@/lib/media";
import { mutateDb, readDb } from "@/lib/store/json-store";
import { DEMO_ACTOR, recordAudit } from "./audit";
import { afterStatusChange } from "./record";

export interface DefectView extends Defect {
  contractor: Contractor | null;
  suggestedContractor: Contractor | null;
  inspection: Pick<Inspection, "id" | "title" | "video" | "isSample" | "frames" | "provider"> | null;
  project: Pick<Project, "id" | "name"> | null;
  belowThreshold: boolean;
}

function toView(db: Readonly<Database>, d: Defect): DefectView {
  const inspection = db.inspections.find((i) => i.id === d.inspectionId);
  const project = db.projects.find((p) => p.id === d.projectId);
  return {
    ...d,
    contractor: db.contractors.find((c) => c.id === d.contractorId) ?? null,
    suggestedContractor: db.contractors.find((c) => c.id === d.suggestedContractorId) ?? null,
    inspection: inspection
      ? {
          id: inspection.id,
          title: inspection.title,
          video: inspection.video,
          isSample: inspection.isSample,
          frames: inspection.frames,
          provider: inspection.provider,
        }
      : null,
    project: project ? { id: project.id, name: project.name } : null,
    belowThreshold: d.confidence < db.settings.confidenceThreshold,
  };
}

const SEVERITY_ORDER = { critical: 0, major: 1, minor: 2 } as const;

/**
 * Repair tasks. Low-confidence findings are not hidden; they are routed to
 * "Requires human review" when the task is created [repair-coordination 1.3].
 */
export async function listDefects(filter: DefectFilter & { includeDismissed?: boolean } = {}): Promise<DefectView[]> {
  const db = await readDb();
  return db.defects
    .filter((d) => (filter.status ? d.status === filter.status : filter.includeDismissed || d.status !== "dismissed"))
    .filter((d) => !filter.severity || d.severity === filter.severity)
    .filter((d) => !filter.category || d.category === filter.category)
    .filter((d) => !filter.projectId || d.projectId === filter.projectId)
    .sort(
      (a, b) =>
        a.priority - b.priority ||
        SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
        b.createdAt.localeCompare(a.createdAt),
    )
    .map((d) => toView(db, d));
}

export async function getDefect(id: string): Promise<{ defect: DefectView; verifications: Verification[] } | null> {
  const db = await readDb();
  const d = db.defects.find((x) => x.id === id);
  if (!d) return null;
  const verifications = db.verifications
    .filter((v) => v.defectId === id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { defect: toView(db, d), verifications };
}

function addNote(d: Defect, text: string, author = DEMO_ACTOR): TaskNote {
  const note = { id: randomUUID(), at: new Date().toISOString(), author, text };
  d.notes.push(note);
  return note;
}

function findTask(db: Database, id: string): Defect {
  const d = db.defects.find((x) => x.id === id);
  if (!d) throw new HttpError(404, "Repair task not found.");
  return d;
}

/** Shared assignment logic. Assigning a contractor is an explicit inspector approval. */
function assignContractor(db: Database, d: Defect, contractorId: string | null, changes: string[]) {
  if (contractorId === d.contractorId) return;
  if (contractorId === null) {
    d.contractorId = null;
    changes.push("unassigned contractor");
    // Work without an owner goes back to review [punch-list-coordination 5.4].
    if (d.status === "assigned" || d.status === "in_progress") {
      changes.push(`status ${DEFECT_STATUS_LABEL[d.status]} → ${DEFECT_STATUS_LABEL.awaiting_review}`);
      d.status = "awaiting_review";
    }
    return;
  }
  const c = db.contractors.find((x) => x.id === contractorId);
  if (!c) throw new HttpError(400, "Unknown contractor.");
  d.contractorId = c.id;
  changes.push(`assigned to ${c.name} (${c.company})`);
}

/**
 * Inspector edits [repair-coordination 3]: status, severity, priority, recommendation,
 * contractor, due date. Every change is written to the audit journal.
 */
export async function updateDefect(id: string, input: UpdateDefectInput): Promise<Defect> {
  return mutateDb((db) => {
    const d = findTask(db, id);
    // Verified work is closed: only notes can be added [repair-coordination 3.3, QA-7].
    if (d.status === "visually_verified") {
      throw new HttpError(409, "This repair is visually verified and closed. Add a note instead of editing it.");
    }
    const changes: string[] = [];
    const before = d.status;
    const previousContractor = d.contractorId;
    const previousDue = d.dueDate;

    if (input.contractorId !== undefined) {
      assignContractor(db, d, input.contractorId, changes);
      // Assigning a task under review moves it to Assigned unless a status was sent.
      if (
        input.contractorId &&
        !input.status &&
        ["detected", "awaiting_review", "requires_human_review"].includes(d.status)
      ) {
        d.approvedAt ??= new Date().toISOString();
        changes.push(`status ${DEFECT_STATUS_LABEL[d.status]} → ${DEFECT_STATUS_LABEL.assigned}`);
        d.status = "assigned";
      }
    }
    if (input.dueDate !== undefined && input.dueDate !== d.dueDate) {
      changes.push(input.dueDate ? `due date ${d.dueDate ?? "none"} → ${input.dueDate}` : "cleared due date");
      d.dueDate = input.dueDate;
    }
    if (input.severity && input.severity !== d.severity) {
      changes.push(`severity ${d.severity} → ${input.severity}`);
      d.severity = input.severity;
    }
    if (input.priority && input.priority !== d.priority) {
      changes.push(`priority ${PRIORITY_LABEL[d.priority]} → ${PRIORITY_LABEL[input.priority]}`);
      d.priority = input.priority;
    }
    if (input.recommendation && input.recommendation !== d.recommendation) {
      changes.push("edited corrective action");
      d.recommendation = input.recommendation;
    }

    if (input.status && input.status !== d.status) {
      if (!canTransition(d.status, input.status)) {
        throw new HttpError(
          409,
          `Cannot move from "${DEFECT_STATUS_LABEL[d.status]}" to "${DEFECT_STATUS_LABEL[input.status]}".`,
        );
      }
      if (input.status === "verification_pending") {
        throw new HttpError(409, "Verification pending is set when a follow-up video is uploaded.");
      }
      if (input.status === "visually_verified" && d.status !== "requires_human_review") {
        throw new HttpError(
          409,
          "Repairs are verified through a follow-up video, or by an inspector decision on a task that requires human review.",
        );
      }
      if (input.status === "visually_verified" && isSafetyCritical(d) && !input.acknowledgeSafety) {
        throw new HttpError(
          400,
          "Marking a safety-critical repair visually verified needs your explicit acknowledgment that PhantomInspect does not certify safety or compliance.",
        );
      }
      if (input.status === "assigned" && !d.contractorId) {
        throw new HttpError(400, "Assign a contractor before moving to Assigned.");
      }
      if (requiresReason(d.status, input.status) && !input.reason) {
        throw new HttpError(400, `Give a reason for moving to "${DEFECT_STATUS_LABEL[input.status]}".`);
      }
      // After a verification, the human decision is recorded on that verification so the comparison,
      // the decision, and any safety acknowledgment stay together [repair-verification 4.5, QA-2].
      if (
        d.status === "requires_human_review" &&
        (input.status === "visually_verified" || input.status === "unresolved")
      ) {
        const latest = db.verifications
          .filter((v) => v.defectId === d.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
        if (latest) {
          throw new HttpError(
            409,
            `This task has a verification waiting for a decision. Record it with the Human decision panel (POST /api/verifications/${latest.id}/override) so it stays with the comparison.`,
          );
        }
      }
      if (input.status === "assigned") d.approvedAt ??= new Date().toISOString();
      changes.push(`status ${DEFECT_STATUS_LABEL[d.status]} → ${DEFECT_STATUS_LABEL[input.status]}`);
      d.status = input.status;
    }
    if (input.reason && changes.length)
      addNote(
        d,
        `${DEFECT_STATUS_LABEL[before] !== DEFECT_STATUS_LABEL[d.status] ? `${DEFECT_STATUS_LABEL[d.status]}: ` : ""}${input.reason}`,
      );

    if (changes.length === 0) return structuredClone(d);
    d.updatedAt = new Date().toISOString();
    // Journal category: the most significant kind of change in this edit.
    const kind: JournalKind =
      d.contractorId !== previousContractor || d.dueDate !== previousDue
        ? "assignment"
        : d.status !== before && (d.status === "in_progress" || d.status === "repair_submitted")
          ? "contractor_update"
          : d.status !== before &&
              (d.status === "visually_verified" || d.status === "unresolved" || d.status === "dismissed")
            ? "human_approval"
            : "task_update";
    recordAudit(db, {
      action: "defect.updated",
      entityType: "defect",
      entityId: d.id,
      kind,
      links: { contractorId: d.contractorId ?? previousContractor },
      message: `"${d.title}": ${changes.join(", ")}${input.reason ? ` (reason: ${input.reason})` : ""}.`,
    });
    afterStatusChange(
      db,
      d,
      before,
      input.reason ? `marked unresolved by the inspector (${input.reason})` : "marked unresolved by the inspector",
    );
    return structuredClone(d);
  });
}

/** Approve an AI-generated task, optionally with edits and an assignment [repair-coordination 3.1]. */
export async function approveTask(id: string, input: ApproveTaskInput): Promise<Defect> {
  return mutateDb((db) => {
    const d = findTask(db, id);
    if (!["detected", "awaiting_review", "requires_human_review"].includes(d.status)) {
      throw new HttpError(
        409,
        `Only tasks under review can be approved. This one is "${DEFECT_STATUS_LABEL[d.status]}".`,
      );
    }
    const changes: string[] = ["approved AI-generated task"];
    if (input.recommendation && input.recommendation !== d.recommendation) {
      d.recommendation = input.recommendation;
      changes.push("edited corrective action");
    }
    if (input.priority && input.priority !== d.priority) {
      changes.push(`priority ${PRIORITY_LABEL[d.priority]} → ${PRIORITY_LABEL[input.priority]}`);
      d.priority = input.priority;
    }
    if (input.dueDate !== undefined && input.dueDate !== d.dueDate) {
      d.dueDate = input.dueDate;
      changes.push(input.dueDate ? `due ${input.dueDate}` : "no due date");
    }
    if (input.contractorId) assignContractor(db, d, input.contractorId, changes);
    d.approvedAt = new Date().toISOString();
    const from = d.status;
    d.status = d.contractorId ? "assigned" : "awaiting_review";
    if (from !== d.status) changes.push(`status ${DEFECT_STATUS_LABEL[from]} → ${DEFECT_STATUS_LABEL[d.status]}`);
    d.updatedAt = d.approvedAt;
    recordAudit(db, {
      action: "task.approved",
      entityType: "defect",
      entityId: d.id,
      message: `"${d.title}": ${changes.join(", ")}.`,
    });
    afterStatusChange(db, d, from, "");
    return structuredClone(d);
  });
}

export async function addTaskNote(id: string, text: string): Promise<TaskNote> {
  return mutateDb((db) => {
    const d = findTask(db, id);
    const note = addNote(d, text);
    d.updatedAt = note.at;
    recordAudit(db, {
      action: "task.note_added",
      entityType: "defect",
      entityId: d.id,
      message: `Note on "${d.title}": ${text.length > 160 ? `${text.slice(0, 157)}…` : text}`,
    });
    return note;
  });
}

/**
 * Apply coordinator suggestions the inspector explicitly selected and confirmed.
 * `assign`: approve and assign the suggested contractor with the suggested due date.
 * `priority`: set the recommended priority.
 */
export async function applySuggestions(ids: string[], kind: "assign" | "priority") {
  return mutateDb((db) => {
    const today = new Date().toISOString().slice(0, 10);
    const failed = failedVerificationCounts(db);
    const applied: string[] = [];
    const skipped: Array<{ id: string; reason: string }> = [];
    for (const id of ids) {
      const d = db.defects.find((x) => x.id === id);
      if (!d) {
        skipped.push({ id, reason: "not found" });
        continue;
      }
      if (kind === "assign") {
        const c = db.contractors.find((x) => x.id === d.suggestedContractorId);
        if (!["detected", "awaiting_review"].includes(d.status) || !c) {
          skipped.push({ id, reason: !c ? "no suggested contractor" : `status is ${DEFECT_STATUS_LABEL[d.status]}` });
          continue;
        }
        d.contractorId = c.id;
        d.dueDate ??= d.suggestedDueDate ?? suggestDueDate(d.priority, today);
        d.approvedAt = new Date().toISOString();
        d.status = "assigned";
        d.updatedAt = d.approvedAt;
        recordAudit(db, {
          action: "coordinator.suggestion_applied",
          entityType: "defect",
          entityId: d.id,
          message: `Approved coordinator suggestion for "${d.title}": assigned to ${c.name} (${c.company}), due ${d.dueDate}.`,
        });
      } else {
        if (!OPEN_STATUSES.includes(d.status)) {
          skipped.push({ id, reason: `status is ${DEFECT_STATUS_LABEL[d.status]}` });
          continue;
        }
        const rec = recommendPriority(d, {
          today,
          threshold: db.settings.confidenceThreshold,
          failedVerifications: failed[d.id],
        });
        if (rec.priority === d.priority) {
          skipped.push({ id, reason: "already at recommended priority" });
          continue;
        }
        const from = d.priority;
        d.priority = rec.priority;
        d.updatedAt = new Date().toISOString();
        recordAudit(db, {
          action: "coordinator.suggestion_applied",
          entityType: "defect",
          entityId: d.id,
          message: `Approved coordinator priority for "${d.title}": ${PRIORITY_LABEL[from]} → ${PRIORITY_LABEL[rec.priority]} (${rec.reasons.join(", ")}).`,
        });
      }
      applied.push(id);
    }
    return { applied, skipped };
  });
}

export function failedVerificationCounts(db: Readonly<Database>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of db.verifications)
    if (effectiveVerdict(v) === "not_fixed") out[v.defectId] = (out[v.defectId] ?? 0) + 1;
  return out;
}

export function defectsToCsv(defects: DefectView[]): string {
  const header = [
    "ID",
    "Project ID",
    "Project",
    "Inspection ID",
    "Title",
    "Category",
    "Description",
    "Severity",
    "Priority",
    "Status",
    "Location",
    "Video time (s)",
    "Confidence",
    "Evidence image",
    "Suggested trade",
    "Suggested contractor",
    "Contractor",
    "Company",
    "Due date",
    "Suggested corrective action",
    "Date detected",
    "Notes",
  ];
  const rows = defects.map((d) => [
    d.id,
    d.projectId,
    d.project?.name,
    d.inspectionId,
    d.title,
    d.category,
    d.description,
    d.severity,
    `P${d.priority}`,
    d.status,
    d.location,
    d.timestampSec,
    d.confidence,
    d.evidenceImage ? evidencePath(d.evidenceImage) : "",
    d.suggestedTrade,
    d.suggestedContractor?.company,
    d.contractor?.name,
    d.contractor?.company,
    d.dueDate,
    d.recommendation,
    d.detectedAt,
    d.notes.map((n) => `${n.at.slice(0, 10)} ${n.author}: ${n.text}`).join(" | "),
  ]);
  return csvRows([header, ...rows]);
}
