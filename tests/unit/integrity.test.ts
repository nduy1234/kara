import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Database } from "@/lib/domain/types";
import { appendEvent } from "@/lib/store/journal-chain";
import { assertAppendOnly, IntegrityError } from "@/lib/store/integrity";
import { clone, makeDb, makeVerification } from "./helpers";

function base(): Database {
  const db = makeDb({ verifications: [makeVerification()] });
  appendEvent(db, {
    action: "defect.detected",
    entityType: "defect",
    entityId: "d1",
    message: "Crack detected",
    actor: "Demo mode",
  });
  db.defects[0]!.notes.push({ id: "n1", at: "2026-11-21T00:00:00.000Z", author: "Inspector", text: "Checked on site" });
  return db;
}

function rejects(change: (next: Database) => void, message: RegExp) {
  const prev = base();
  const next = clone(prev);
  change(next);
  assert.throws(
    () => assertAppendOnly(prev, next),
    (err: unknown) => err instanceof IntegrityError && message.test(err.message),
  );
}

describe("append-only storage guard [audit-journal-history 2–3]", () => {
  test("appending events, decisions, notes, and analysis runs is allowed", () => {
    const prev = base();
    const next = clone(prev);
    appendEvent(next, {
      action: "task.note_added",
      entityType: "defect",
      entityId: "d1",
      message: "Note",
      actor: "Inspector",
    });
    next.verifications[0]!.decisions.push({
      id: "dec1",
      at: "2026-11-26T00:00:00.000Z",
      actor: "Inspector",
      verdict: "not_fixed",
      outcome: "unresolved",
      reason: "Crack still visible on site",
      kind: "override",
      acknowledgedSafety: false,
    });
    next.defects[0]!.notes.push({ id: "n2", at: "2026-11-26T00:00:00.000Z", author: "Inspector", text: "Sent back" });
    next.defects[0]!.status = "unresolved";
    next.inspections[0]!.analyses.push({
      at: "2026-11-26T00:00:00.000Z",
      provider: "demo",
      model: "demo-v2",
      summary: "Re-run",
      findings: 2,
      frames: 1,
    });
    assert.doesNotThrow(() => assertAppendOnly(prev, next));
  });

  test("editing or removing journal events is rejected", () => {
    rejects((n) => (n.audit[0]!.message = "Edited"), /Journal events #1 was changed/);
    rejects((n) => n.audit.pop(), /Journal events were removed/);
  });

  test("a verification result can only gain decisions", () => {
    rejects((n) => (n.verifications[0]!.verdict = "not_fixed"), /verification v1 was changed/);
    rejects((n) => n.verifications.pop(), /verification v1 was removed/);
  });

  test("original evidence and notes of a repair task are protected", () => {
    rejects((n) => (n.defects[0]!.evidenceImage = "other.jpg"), /original evidence of repair task d1/);
    rejects((n) => (n.defects[0]!.timestampSec = 99), /original evidence of repair task d1/);
    rejects((n) => (n.defects[0]!.notes[0]!.text = "Edited"), /Notes on repair task d1 #1 was changed/);
    rejects((n) => n.defects.pop(), /repair task d1 was removed/);
  });

  test("uploaded inspection evidence and analysis runs are protected", () => {
    rejects((n) => (n.inspections[0]!.frames[0]!.timestampSec = 1), /uploaded evidence of inspection i1/);
    rejects((n) => (n.inspections[0]!.analyses = []), /Analysis runs of inspection i1 were removed/);
  });
});
