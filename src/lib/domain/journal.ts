/**
 * Inspection journal rules [audit-journal-history]. Pure: event categories, the canonical form
 * that is hashed, chain verification over precomputed hashes, and final record status.
 * `scripts/verify-journal.mjs` re-implements `canonicalEvent` to check a journal independently.
 */
import { OPEN_STATUSES } from "./status";
import type { AuditEvent, Defect, JournalKind } from "./types";

export const GENESIS_HASH = "0".repeat(64);

const ACTION_KIND: Record<string, JournalKind> = {
  "seed.created": "processing",
  "inspection.uploaded": "video_upload",
  "inspection.analyzed": "processing",
  "inspection.analysis_failed": "processing",
  "inspection.evidence_captured": "evidence",
  "evidence.recorded": "evidence",
  "defect.detected": "defect_detected",
  "task.created": "ai_recommendation",
  "task.superseded": "processing",
  "task.approved": "human_approval",
  "coordinator.suggestion_applied": "human_approval",
  "task.note_added": "note",
  "defect.updated": "task_update",
  "verification.started": "follow_up_upload",
  "verification.completed": "verification_result",
  "verification.failed": "verification_result",
  "verification.approved": "human_approval",
  "verification.overridden": "human_approval",
  "defect.unresolved": "unresolved",
  "inspection.closed": "final_status",
  "inspection.reopened": "final_status",
  "report.generated": "report",
  "contractor.created": "admin",
  "settings.updated": "admin",
  "system.migrated": "admin",
};

/** Default category for an action. `defect.updated` is refined from its message for legacy events. */
export function kindFor(action: string, message = ""): JournalKind {
  if (action === "defect.updated") {
    if (/assigned to|unassigned contractor|due date|due \d|cleared due/i.test(message)) return "assignment";
    if (/→ (In progress|Repair submitted)/.test(message)) return "contractor_update";
    if (/→ Unresolved/.test(message)) return "unresolved";
    if (/→ (Visually verified|Dismissed)|reason:/i.test(message)) return "human_approval";
  }
  return ACTION_KIND[action] ?? "admin";
}

/** Exactly the fields covered by an event's hash, in a fixed order. */
export function canonicalEvent(e: Omit<AuditEvent, "hash" | "prevHash">): string {
  return JSON.stringify([
    e.seq,
    e.id,
    e.at,
    e.actor,
    e.action,
    e.kind,
    e.entityType,
    e.entityId,
    e.projectId,
    e.inspectionId,
    e.defectId,
    e.contractorId,
    e.message,
    e.media.map((m) => [m.fileName, m.label, m.sha256 ?? null]),
  ]);
}

export interface ChainCheck {
  ok: boolean;
  count: number;
  headHash: string;
  brokenAt: number | null;
  reason: string | null;
}

/** Check sequence numbers, links, and hashes. `hash` computes SHA-256 hex of a string. */
export function verifyChain(events: AuditEvent[], hash: (s: string) => string): ChainCheck {
  let prev = GENESIS_HASH;
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    const fail = (reason: string): ChainCheck => ({
      ok: false,
      count: events.length,
      headHash: prev,
      brokenAt: e.seq ?? i + 1,
      reason,
    });
    if (e.seq !== i + 1) return fail(`Event ${i + 1} has sequence number ${e.seq}.`);
    if (e.prevHash !== prev) return fail(`Event #${e.seq} does not link to the previous event.`);
    const { hash: h, prevHash: _p, ...rest } = e;
    if (hash(prev + canonicalEvent(rest)) !== h) return fail(`Event #${e.seq} was changed after it was recorded.`);
    prev = h;
  }
  return { ok: true, count: events.length, headHash: prev, brokenAt: null, reason: null };
}

/* ---------- Final record status ---------- */

export type RecordState = "not_started" | "processing" | "open" | "closed";

export interface RecordStatus {
  state: RecordState;
  label: string;
  total: number;
  outstanding: number;
  unresolved: number;
  needsReview: number;
  verified: number;
  dismissed: number;
}

/** Final status of an inspection or project from its repair tasks [audit-journal-history 5]. */
export function recordStatus(
  tasks: Array<Pick<Defect, "status" | "supersededAt">>,
  opts: { inspections: number; analyzed: number },
): RecordStatus {
  const live = tasks.filter((t) => !t.supersededAt);
  const count = (pred: (t: (typeof live)[number]) => boolean) => live.filter(pred).length;
  const s = {
    total: live.length,
    outstanding: count((t) => OPEN_STATUSES.includes(t.status)),
    unresolved: count((t) => t.status === "unresolved"),
    needsReview: count((t) => t.status === "requires_human_review"),
    verified: count((t) => t.status === "visually_verified"),
    dismissed: count((t) => t.status === "dismissed"),
  };
  if (opts.inspections === 0) return { ...s, state: "not_started", label: "Not inspected yet" };
  if (opts.analyzed === 0) return { ...s, state: "processing", label: "Awaiting analysis" };
  if (s.total === 0) return { ...s, state: "closed", label: "Closed: no defects found" };
  if (s.outstanding > 0) {
    const extra = [s.unresolved && `${s.unresolved} unresolved`, s.needsReview && `${s.needsReview} need review`]
      .filter(Boolean)
      .join(", ");
    return { ...s, state: "open", label: `Open: ${s.outstanding} outstanding${extra ? ` (${extra})` : ""}` };
  }
  return {
    ...s,
    state: "closed",
    label: `Closed: ${s.verified} visually verified${s.dismissed ? `, ${s.dismissed} dismissed` : ""}`,
  };
}
