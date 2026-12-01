import "server-only";
import { randomUUID } from "node:crypto";
import { OPEN_STATUSES } from "@/lib/domain/status";
import type { Contractor, Defect } from "@/lib/domain/types";
import { mutateDb, readDb } from "@/lib/store/json-store";
import { isOverdue } from "@/lib/utils";
import { recordAudit } from "./audit";

export interface ContractorWorkload extends Contractor {
  open: Defect[];
  overdue: number;
  verified: number;
}

export async function listContractors(): Promise<ContractorWorkload[]> {
  const db = await readDb();
  return db.contractors
    .map((c) => {
      const mine = db.defects.filter((d) => d.contractorId === c.id);
      const open = mine.filter((d) => OPEN_STATUSES.includes(d.status));
      return {
        ...c,
        open,
        overdue: open.filter((d) => isOverdue(d.dueDate)).length,
        verified: mine.filter((d) => d.status === "visually_verified").length,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createContractor(input: Omit<Contractor, "id" | "createdAt">): Promise<Contractor> {
  return mutateDb((db) => {
    const contractor: Contractor = { ...input, id: randomUUID(), createdAt: new Date().toISOString() };
    db.contractors.push(contractor);
    recordAudit(db, {
      action: "contractor.created",
      entityType: "contractor",
      entityId: contractor.id,
      message: `Added contractor ${contractor.name} (${contractor.company}, ${contractor.trade}).`,
    });
    return contractor;
  });
}

export async function listProjects() {
  const db = await readDb();
  return db.projects;
}
