import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { canonicalEvent, GENESIS_HASH, kindFor, recordStatus, verifyChain } from "@/lib/domain/journal";
import type { Database } from "@/lib/domain/types";
import { appendEvent, checkChain, linksFor, rechain, sha256 } from "@/lib/store/journal-chain";
import { clone, makeDb, makeVerification } from "./helpers";

function journal(n = 3): Database {
  const db = makeDb({ verifications: [makeVerification()] });
  appendEvent(db, {
    action: "inspection.uploaded",
    entityType: "inspection",
    entityId: "i1",
    message: "Video uploaded",
    actor: "Inspector",
  });
  appendEvent(db, {
    action: "defect.detected",
    entityType: "defect",
    entityId: "d1",
    message: "Crack detected",
    actor: "Demo mode",
  });
  for (let i = 2; i < n; i++) {
    appendEvent(db, {
      action: "task.note_added",
      entityType: "defect",
      entityId: "d1",
      message: `Note ${i}`,
      actor: "Inspector",
    });
  }
  return db;
}

describe("journal categories", () => {
  test("actions map to journal kinds", () => {
    assert.equal(kindFor("inspection.uploaded"), "video_upload");
    assert.equal(kindFor("verification.completed"), "verification_result");
    assert.equal(kindFor("verification.overridden"), "human_approval");
    assert.equal(kindFor("report.generated"), "report");
    assert.equal(kindFor("something.unknown"), "admin");
  });

  test("legacy defect.updated events are refined from their message", () => {
    assert.equal(kindFor("defect.updated", "Assigned to Bayline Drywall & Paint"), "assignment");
    assert.equal(kindFor("defect.updated", "Status: Assigned → In progress"), "contractor_update");
    assert.equal(kindFor("defect.updated", "Status: Verification pending → Unresolved"), "unresolved");
    assert.equal(kindFor("defect.updated", "Status → Dismissed, reason: duplicate"), "human_approval");
    assert.equal(kindFor("defect.updated", "Priority changed"), "task_update");
  });
});

describe("hash-chained journal [audit-journal-history 2]", () => {
  test("appendEvent links events and fills in project, inspection, and task links", () => {
    const db = journal();
    assert.deepEqual(
      db.audit.map((e) => e.seq),
      [1, 2, 3],
    );
    assert.equal(db.audit[0]!.prevHash, GENESIS_HASH);
    assert.equal(db.audit[1]!.prevHash, db.audit[0]!.hash);
    assert.equal(db.audit[1]!.kind, "defect_detected");
    assert.equal(db.audit[1]!.projectId, "p1");
    assert.equal(db.audit[1]!.inspectionId, "i1");
    assert.equal(db.audit[1]!.contractorId, "c1");
    const { hash, prevHash, ...body } = db.audit[2]!;
    assert.equal(hash, sha256(prevHash + canonicalEvent(body)));
  });

  test("an intact chain verifies", () => {
    const check = checkChain(journal(5).audit);
    assert.equal(check.ok, true);
    assert.equal(check.count, 5);
  });

  test("an edited event is detected", () => {
    const db = journal(5);
    db.audit[3]!.message += " (edited)";
    const check = checkChain(db.audit);
    assert.equal(check.ok, false);
    assert.equal(check.brokenAt, 4);
    assert.match(check.reason ?? "", /changed after it was recorded/);
  });

  test("a removed event is detected", () => {
    const db = journal(5);
    db.audit.splice(1, 1);
    const check = checkChain(db.audit);
    assert.equal(check.ok, false);
    assert.match(check.reason ?? "", /sequence number/);
  });

  test("a re-hashed edit still breaks the link to the next event", () => {
    const db = journal(4);
    const e = db.audit[1]!;
    e.message = "Rewritten";
    const { hash: _h, prevHash, ...body } = e;
    e.hash = sha256(prevHash + canonicalEvent(body));
    assert.match(checkChain(db.audit).reason ?? "", /does not link/);
  });

  test("rechain repairs sequence numbers and hashes during migration", () => {
    const db = journal(4);
    db.audit.splice(1, 1);
    rechain(db.audit);
    assert.equal(checkChain(db.audit).ok, true);
  });

  test("verifyChain accepts any hash function", () => {
    const fake = (s: string) => String(s.length);
    assert.equal(verifyChain([], fake).ok, true);
    assert.equal(verifyChain([], fake).headHash, GENESIS_HASH);
  });

  test("scripts/verify-journal.mjs agrees with the app", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "phantom-journal-"));
    const script = path.resolve(__dirname, "../../../scripts/verify-journal.mjs");
    try {
      const db = journal(6);
      const ok = path.join(dir, "ok.json");
      writeFileSync(ok, JSON.stringify(db));
      assert.match(execFileSync(process.execPath, [script, ok], { encoding: "utf8" }), /OK {2}6 events verified/);

      const tampered = clone(db);
      tampered.audit[2]!.actor = "Someone else";
      const bad = path.join(dir, "bad.json");
      writeFileSync(bad, JSON.stringify(tampered));
      assert.throws(() => execFileSync(process.execPath, [script, bad], { stdio: "pipe" }));

      // Removing the newest events keeps the chain valid; a recorded head hash catches it.
      const head = db.audit[4]!.hash;
      const truncated = clone(db);
      truncated.audit.splice(4);
      const short = path.join(dir, "short.json");
      writeFileSync(short, JSON.stringify(truncated));
      assert.match(execFileSync(process.execPath, [script, short], { encoding: "utf8" }), /OK {2}4 events verified/);
      assert.throws(() => execFileSync(process.execPath, [script, short, "--head", head], { stdio: "pipe" }));
      assert.match(
        execFileSync(process.execPath, [script, ok, "--head", head], { encoding: "utf8" }),
        /recorded head is event #5; 1 event\(s\) were added after it/,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("linksFor", () => {
  const db = makeDb({ verifications: [makeVerification()] });

  test("resolves links from the entity", () => {
    assert.deepEqual(linksFor(db, "defect", "d1"), {
      projectId: "p1",
      inspectionId: "i1",
      defectId: "d1",
      contractorId: "c1",
    });
    assert.deepEqual(linksFor(db, "verification", "v1"), {
      projectId: "p1",
      inspectionId: "i1",
      defectId: "d1",
      contractorId: "c1",
    });
    assert.deepEqual(linksFor(db, "inspection", "i1"), {
      projectId: "p1",
      inspectionId: "i1",
      defectId: null,
      contractorId: null,
    });
    assert.deepEqual(linksFor(db, "settings", "settings"), {
      projectId: null,
      inspectionId: null,
      defectId: null,
      contractorId: null,
    });
  });

  test("keeps the task id for a task that no longer exists", () => {
    assert.equal(linksFor(db, "defect", "gone").defectId, "gone");
  });
});

describe("recordStatus [audit-journal-history 5]", () => {
  const status = (statuses: Array<Parameters<typeof recordStatus>[0][number]>, inspections = 1, analyzed = 1) =>
    recordStatus(statuses, { inspections, analyzed });

  test("not started, processing, and no-defect states", () => {
    assert.equal(status([], 0, 0).state, "not_started");
    assert.equal(status([], 1, 0).state, "processing");
    assert.equal(status([], 1, 1).label, "Closed: no defects found");
  });

  test("open records count outstanding work", () => {
    const r = status([{ status: "assigned" }, { status: "unresolved" }, { status: "visually_verified" }]);
    assert.equal(r.state, "open");
    assert.equal(r.label, "Open: 2 outstanding (1 unresolved)");
  });

  test("closed records summarize verified and dismissed work", () => {
    const r = status([{ status: "visually_verified" }, { status: "dismissed" }]);
    assert.equal(r.state, "closed");
    assert.equal(r.label, "Closed: 1 visually verified, 1 dismissed");
  });

  test("superseded tasks are ignored", () => {
    const r = status([
      { status: "visually_verified" },
      { status: "awaiting_review", supersededAt: "2026-11-21T00:00:00.000Z" },
    ]);
    assert.equal(r.state, "closed");
    assert.equal(r.total, 1);
  });
});
