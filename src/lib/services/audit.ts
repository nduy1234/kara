import "server-only";
import { randomUUID } from "node:crypto";
import type { AuditEntityType, AuditEvent, Database } from "@/lib/domain/types";
import { readDb } from "@/lib/store/json-store";

/** Demo has no auth, so every user action is attributed to the inspector. */
export const DEMO_ACTOR = "Lead Inspector";

/** Append an audit event inside an existing mutation [audit-journal-history 1.2, 2.2: append-only]. */
export function recordAudit(
  db: Database,
  event: { action: string; entityType: AuditEntityType; entityId: string; message: string; actor?: string },
): AuditEvent {
  const entry: AuditEvent = {
    id: randomUUID(),
    at: new Date().toISOString(),
    actor: event.actor ?? DEMO_ACTOR,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    message: event.message,
  };
  db.audit.push(entry);
  return entry;
}

export async function listAudit(
  opts: { entityId?: string; entityIds?: string[]; entityType?: AuditEntityType; limit?: number } = {},
): Promise<AuditEvent[]> {
  const db = await readDb();
  let events = [...db.audit].reverse();
  const ids = opts.entityIds ?? (opts.entityId ? [opts.entityId] : null);
  if (ids) events = events.filter((e) => ids.includes(e.entityId));
  if (opts.entityType) events = events.filter((e) => e.entityType === opts.entityType);
  return opts.limit ? events.slice(0, opts.limit) : events;
}
