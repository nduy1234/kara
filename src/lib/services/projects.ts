import "server-only";
import { nextAction, overdueDays } from "@/lib/domain/coordinator";
import { recordStatus, type RecordStatus } from "@/lib/domain/journal";
import { OPEN_STATUSES } from "@/lib/domain/status";
import type { Contractor, Database, Defect, Inspection, Project, Verification } from "@/lib/domain/types";
import { readDb } from "@/lib/store/json-store";

export interface InspectionRecord extends Inspection {
  record: RecordStatus;
  taskCount: number;
}

export interface TaskRecord extends Defect {
  contractor: Contractor | null;
  suggestedContractor: Contractor | null;
  inspectionTitle: string;
  verifications: Verification[];
  overdueDays: number | null;
  nextAction: string;
}

export interface ProjectRecord {
  project: Project;
  record: RecordStatus;
  inspections: InspectionRecord[];
  tasks: TaskRecord[];
  outstanding: TaskRecord[];
  verificationCount: number;
  contractors: Contractor[];
  demo: boolean;
  sample: boolean;
}

function inspectionRecord(db: Readonly<Database>, i: Inspection): InspectionRecord {
  const tasks = db.defects.filter((d) => d.inspectionId === i.id);
  return {
    ...i,
    record: recordStatus(tasks, { inspections: 1, analyzed: i.status === "completed" ? 1 : 0 }),
    taskCount: tasks.filter((t) => !t.supersededAt).length,
  };
}

/** Everything known about a project, optionally narrowed to one inspection. */
export function buildProjectRecord(
  db: Readonly<Database>,
  projectId: string,
  inspectionId?: string,
): ProjectRecord | null {
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) return null;
  const today = new Date().toISOString().slice(0, 10);
  const inspections = db.inspections
    .filter((i) => i.projectId === projectId && (inspectionId ? i.id === inspectionId : !i.archivedAt))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const ids = new Set(inspections.map((i) => i.id));
  const byId = new Map(db.contractors.map((c) => [c.id, c]));
  const SEV = { critical: 0, major: 1, minor: 2 } as const;
  const tasks: TaskRecord[] = db.defects
    .filter((d) => ids.has(d.inspectionId) && !d.supersededAt)
    .sort((a, b) => a.priority - b.priority || SEV[a.severity] - SEV[b.severity] || a.timestampSec - b.timestampSec)
    .map((d) => {
      const contractor = d.contractorId ? (byId.get(d.contractorId) ?? null) : null;
      const suggested = d.suggestedContractorId ? (byId.get(d.suggestedContractorId) ?? null) : null;
      return {
        ...d,
        contractor,
        suggestedContractor: suggested,
        inspectionTitle: inspections.find((i) => i.id === d.inspectionId)?.title ?? "",
        verifications: db.verifications
          .filter((v) => v.defectId === d.id)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        overdueDays: overdueDays(d, today),
        nextAction: nextAction(d, {
          today,
          contractorName: contractor?.company ?? null,
          suggestedName: suggested?.company ?? null,
        }).label,
      };
    });
  return {
    project,
    record: recordStatus(tasks, {
      inspections: inspections.length,
      analyzed: inspections.filter((i) => i.status === "completed").length,
    }),
    inspections: inspections.map((i) => inspectionRecord(db, i)),
    tasks,
    outstanding: tasks.filter((t) => OPEN_STATUSES.includes(t.status)),
    verificationCount: tasks.reduce((n, t) => n + t.verifications.length, 0),
    contractors: [...new Set(tasks.map((t) => t.contractorId).filter((x): x is string => Boolean(x)))]
      .map((id) => byId.get(id)!)
      .filter(Boolean),
    demo:
      inspections.some((i) => i.provider === "demo") ||
      tasks.some((t) => t.verifications.some((v) => v.provider === "demo")),
    sample: inspections.some((i) => i.isSample),
  };
}

export async function getProjectRecord(projectId: string, inspectionId?: string) {
  return buildProjectRecord(await readDb(), projectId, inspectionId);
}

export async function listProjectRecords(): Promise<ProjectRecord[]> {
  const db = await readDb();
  return db.projects.map((p) => buildProjectRecord(db, p.id)!).filter(Boolean);
}
