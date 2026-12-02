import "server-only";
import type { AuditEntityType, AuditEvent, Database, JournalKind, JournalMedia } from "@/lib/domain/types";
import { appendEvent, type EventLinks } from "@/lib/store/journal-chain";
import { readDb } from "@/lib/store/json-store";

/** Demo has no auth, so every user action is attributed to the inspector. */
export const DEMO_ACTOR = "Lead Inspector";

/**
 * Append a journal event inside an existing mutation, so a change is never stored without its
 * event [audit-journal-history 1.2]. Events are hash-chained and the store rejects edits [2].
 */
export function recordAudit(
  db: Database,
  event: {
    action: string;
    entityType: AuditEntityType;
    entityId: string;
    message: string;
    actor?: string;
    kind?: JournalKind;
    media?: JournalMedia[];
    links?: Partial<EventLinks>;
  },
): AuditEvent {
  return appendEvent(db, { ...event, actor: event.actor ?? DEMO_ACTOR });
}

/** Newest-first events for one or more records (used by detail pages). */
export async function listAudit(
  opts: {
    entityId?: string;
    entityIds?: string[];
    entityType?: AuditEntityType;
    defectId?: string;
    inspectionId?: string;
    limit?: number;
  } = {},
): Promise<AuditEvent[]> {
  const db = await readDb();
  let events = [...db.audit].reverse();
  const ids = opts.entityIds ?? (opts.entityId ? [opts.entityId] : null);
  if (ids) events = events.filter((e) => ids.includes(e.entityId));
  if (opts.defectId) events = events.filter((e) => e.defectId === opts.defectId);
  if (opts.inspectionId) events = events.filter((e) => e.inspectionId === opts.inspectionId);
  if (opts.entityType) events = events.filter((e) => e.entityType === opts.entityType);
  return opts.limit ? events.slice(0, opts.limit) : events;
}
