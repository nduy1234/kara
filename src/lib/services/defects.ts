import "server-only";
import type { DefectFilter, UpdateDefectInput } from "@/lib/domain/schemas";
import { canTransition, DEFECT_STATUS_LABEL } from "@/lib/domain/status";
import type { Contractor, Database, Defect, Inspection, Project, Verification } from "@/lib/domain/types";
import { HttpError } from "@/lib/http";
import { evidencePath } from "@/lib/media";
import { mutateDb, readDb } from "@/lib/store/json-store";
import { recordAudit } from "./audit";

export interface DefectView extends Defect {
  contractor: Contractor | null;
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
    inspection: inspection
      ? { id: inspection.id, title: inspection.title, video: inspection.video, isSample: inspection.isSample, frames: inspection.frames, provider: inspection.provider }
      : null,
    project: project ? { id: project.id, name: project.name } : null,
    belowThreshold: d.confidence < db.settings.confidenceThreshold,
  };
}

const SEVERITY_ORDER = { critical: 0, major: 1, minor: 2 } as const;

export async function listDefects(
  filter: DefectFilter & { includeDismissed?: boolean; includeLowConfidence?: boolean } = {},
): Promise<DefectView[]> {
  const db = await readDb();
  return db.defects
    .filter((d) => (filter.status ? d.status === filter.status : filter.includeDismissed || d.status !== "dismissed"))
    .filter((d) => !filter.severity || d.severity === filter.severity)
    .filter((d) => !filter.category || d.category === filter.category)
    .filter((d) => !filter.projectId || d.projectId === filter.projectId)
    .filter((d) => filter.includeLowConfidence || d.confidence >= db.settings.confidenceThreshold)
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.createdAt.localeCompare(a.createdAt))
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

/** Apply status, severity, and assignment changes [defect-detection-evidence 5; punch-list-coordination 3, 5]. */
export async function updateDefect(id: string, input: UpdateDefectInput): Promise<Defect> {
  return mutateDb((db) => {
    const d = db.defects.find((x) => x.id === id);
    if (!d) throw new HttpError(404, "Defect not found.");
    const changes: string[] = [];

    if (input.contractorId !== undefined && input.contractorId !== d.contractorId) {
      if (input.contractorId === null) {
        d.contractorId = null;
        changes.push("unassigned contractor");
      } else {
        const c = db.contractors.find((x) => x.id === input.contractorId);
        if (!c) throw new HttpError(400, "Unknown contractor.");
        d.contractorId = c.id;
        changes.push(`assigned to ${c.name} (${c.company})`);
        // Assigning an open defect moves it to "assigned" unless an explicit status was sent.
        if (d.status === "open" && !input.status) input = { ...input, status: "assigned" };
      }
    }

    if (input.dueDate !== undefined && input.dueDate !== d.dueDate) {
      d.dueDate = input.dueDate;
      changes.push(input.dueDate ? `due ${input.dueDate}` : "cleared due date");
    }

    if (input.severity && input.severity !== d.severity) {
      changes.push(`severity ${d.severity} → ${input.severity}`);
      d.severity = input.severity;
    }

    if (input.status && input.status !== d.status) {
      if (!canTransition(d.status, input.status)) {
        throw new HttpError(
          409,
          `Cannot move from "${DEFECT_STATUS_LABEL[d.status]}" to "${DEFECT_STATUS_LABEL[input.status]}".`,
        );
      }
      if (input.status === "verified") {
        throw new HttpError(409, "Defects are verified through a repair verification, not set directly.");
      }
      if (input.status === "assigned" && !d.contractorId) {
        throw new HttpError(400, "Assign a contractor before moving to Assigned.");
      }
      changes.push(`status ${DEFECT_STATUS_LABEL[d.status]} → ${DEFECT_STATUS_LABEL[input.status]}`);
      d.status = input.status;
    }

    if (changes.length === 0) return d;
    d.updatedAt = new Date().toISOString();
    recordAudit(db, {
      action: "defect.updated",
      entityType: "defect",
      entityId: d.id,
      message: `"${d.title}": ${changes.join(", ")}.`,
    });
    return structuredClone(d);
  });
}

function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formula injection and escape quotes.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function defectsToCsv(defects: DefectView[]): string {
  const header = ["ID", "Project ID", "Project", "Inspection ID", "Title", "Category", "Description", "Severity", "Status", "Location", "Video time (s)", "Confidence", "Evidence image", "Contractor", "Company", "Due date", "Suggested corrective action", "Date detected"];
  const rows = defects.map((d) => [
    d.id, d.projectId, d.project?.name, d.inspectionId, d.title, d.category, d.description, d.severity, d.status, d.location,
    d.timestampSec, d.confidence, d.evidenceImage ? evidencePath(d.evidenceImage) : "", d.contractor?.name, d.contractor?.company, d.dueDate,
    d.recommendation, d.detectedAt,
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}
