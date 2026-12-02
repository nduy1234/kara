import { createHash, randomUUID } from "node:crypto";
import { canonicalEvent, GENESIS_HASH, kindFor, verifyChain, type ChainCheck } from "@/lib/domain/journal";
import type { AuditEntityType, AuditEvent, Database, JournalKind, JournalMedia } from "@/lib/domain/types";

export const sha256 = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");

export interface EventLinks {
  projectId: string | null;
  inspectionId: string | null;
  defectId: string | null;
  contractorId: string | null;
}

/** Resolve the project, inspection, task, and contractor an event belongs to. */
export function linksFor(db: Readonly<Database>, entityType: AuditEntityType, entityId: string): EventLinks {
  const none: EventLinks = { projectId: null, inspectionId: null, defectId: null, contractorId: null };
  const fromDefect = (defectId: string): EventLinks => {
    const d = db.defects.find((x) => x.id === defectId);
    return d
      ? { projectId: d.projectId, inspectionId: d.inspectionId, defectId: d.id, contractorId: d.contractorId }
      : { ...none, defectId };
  };
  switch (entityType) {
    case "project":
      return { ...none, projectId: entityId };
    case "inspection": {
      const i = db.inspections.find((x) => x.id === entityId);
      return { ...none, projectId: i?.projectId ?? null, inspectionId: entityId };
    }
    case "defect":
      return fromDefect(entityId);
    case "verification": {
      const v = db.verifications.find((x) => x.id === entityId);
      return v ? fromDefect(v.defectId) : none;
    }
    case "contractor":
      return { ...none, contractorId: entityId };
    case "settings":
      return none;
  }
}

export interface AppendInput {
  action: string;
  entityType: AuditEntityType;
  entityId: string;
  message: string;
  actor: string;
  kind?: JournalKind;
  media?: JournalMedia[];
  /** Overrides for links that cannot be derived after the change (e.g. a removed contractor). */
  links?: Partial<EventLinks>;
  at?: string;
}

/** Append one hash-chained event. The only way events enter the journal. */
export function appendEvent(db: Database, input: AppendInput): AuditEvent {
  const prev = db.audit.at(-1);
  const body: Omit<AuditEvent, "hash" | "prevHash"> = {
    seq: (prev?.seq ?? 0) + 1,
    id: randomUUID(),
    at: input.at ?? new Date().toISOString(),
    actor: input.actor,
    action: input.action,
    kind: input.kind ?? kindFor(input.action, input.message),
    entityType: input.entityType,
    entityId: input.entityId,
    ...linksFor(db, input.entityType, input.entityId),
    ...input.links,
    message: input.message,
    media: input.media ?? [],
  };
  const prevHash = prev?.hash ?? GENESIS_HASH;
  const event: AuditEvent = { ...body, prevHash, hash: sha256(prevHash + canonicalEvent(body)) };
  db.audit.push(event);
  return event;
}

/** Recompute sequence numbers and hashes from `fromIndex` on. Only used when migrating legacy data. */
export function rechain(events: AuditEvent[], fromIndex = 0): void {
  let prev = fromIndex > 0 ? events[fromIndex - 1]!.hash : GENESIS_HASH;
  for (let i = fromIndex; i < events.length; i++) {
    const e = events[i]!;
    e.seq = i + 1;
    const { hash: _h, prevHash: _p, ...body } = e;
    e.prevHash = prev;
    e.hash = sha256(prev + canonicalEvent(body));
    prev = e.hash;
  }
}

export function checkChain(events: AuditEvent[]): ChainCheck {
  return verifyChain(events, (s) => sha256(s));
}
