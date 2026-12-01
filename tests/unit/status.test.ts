import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  canTransition,
  CONTRACTOR_STATUSES,
  nextStatuses,
  OPEN_STATUSES,
  requiresReason,
  statusAfterOverride,
  VERIFIABLE_STATUSES,
} from "@/lib/domain/status";
import { DEFECT_STATUSES } from "@/lib/domain/types";

describe("repair task status rules [repair-coordination 2]", () => {
  test("every status may stay where it is", () => {
    for (const s of DEFECT_STATUSES) assert.equal(canTransition(s, s), true, s);
  });

  test("the normal repair path is allowed step by step", () => {
    const path = [
      "detected",
      "awaiting_review",
      "assigned",
      "in_progress",
      "repair_submitted",
      "verification_pending",
      "visually_verified",
    ] as const;
    for (let i = 1; i < path.length; i++)
      assert.equal(canTransition(path[i - 1]!, path[i]!), true, `${path[i - 1]} → ${path[i]}`);
  });

  test("visually verified is terminal", () => {
    assert.deepEqual(nextStatuses("visually_verified"), []);
    for (const s of DEFECT_STATUSES)
      if (s !== "visually_verified") assert.equal(canTransition("visually_verified", s), false, s);
  });

  test("a task cannot skip verification", () => {
    assert.equal(canTransition("assigned", "visually_verified"), false);
    assert.equal(canTransition("in_progress", "visually_verified"), false);
    assert.equal(canTransition("repair_submitted", "visually_verified"), false);
  });

  test("dismissed tasks can only be reopened for review", () => {
    assert.deepEqual(nextStatuses("dismissed"), ["awaiting_review"]);
  });

  test("human judgments need a written reason", () => {
    assert.equal(requiresReason("requires_human_review", "visually_verified"), true);
    assert.equal(requiresReason("requires_human_review", "unresolved"), true);
    assert.equal(requiresReason("awaiting_review", "dismissed"), true);
    assert.equal(requiresReason("assigned", "in_progress"), false);
    assert.equal(requiresReason("requires_human_review", "assigned"), false);
  });

  test("overrides map verdicts to final statuses", () => {
    assert.equal(statusAfterOverride("verified"), "visually_verified");
    assert.equal(statusAfterOverride("not_fixed"), "unresolved");
    assert.equal(statusAfterOverride("inconclusive"), "requires_human_review");
  });

  test("status groups are consistent", () => {
    assert.equal(OPEN_STATUSES.includes("visually_verified"), false);
    assert.equal(OPEN_STATUSES.includes("dismissed"), false);
    for (const s of CONTRACTOR_STATUSES) assert.equal(OPEN_STATUSES.includes(s), true, s);
    for (const s of VERIFIABLE_STATUSES) assert.equal(OPEN_STATUSES.includes(s), true, s);
  });

  test("every transition target is a known status", () => {
    for (const s of DEFECT_STATUSES)
      for (const t of nextStatuses(s)) assert.ok(DEFECT_STATUSES.includes(t), `${s} → ${t}`);
  });
});
