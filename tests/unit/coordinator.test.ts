import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  addDays,
  buildPlan,
  daysBetween,
  draftReminder,
  nextAction,
  openLoad,
  overdueDays,
  recommendPriority,
  suggestContractor,
  suggestDueDate,
  suggestTrade,
} from "@/lib/domain/coordinator";
import { makeContractor, makeDefect, TODAY } from "./helpers";

const opts = { today: TODAY, threshold: 0.6 };

const bayline = makeContractor();
const voltline = makeContractor({ id: "c2", name: "Sam Lee", company: "Voltline Electric", trade: "Electrical" });
const sealright = makeContractor({ id: "c3", name: "Ava Chen", company: "SealRight Firestop", trade: "Firestopping" });
const drywall2 = makeContractor({
  id: "c4",
  name: "Lee Park",
  company: "Second Drywall Co",
  trade: "Drywall and paint",
});

describe("dates", () => {
  test("daysBetween and addDays work on calendar days", () => {
    assert.equal(daysBetween("2026-11-28", "2026-12-01T15:00:00.000Z"), 3);
    assert.equal(addDays("2026-12-30", 5), "2027-01-04");
  });

  test("overdueDays only counts open work past its due date", () => {
    assert.equal(overdueDays({ dueDate: "2026-11-28", status: "assigned" }, TODAY), 3);
    assert.equal(overdueDays({ dueDate: TODAY, status: "assigned" }, TODAY), null);
    assert.equal(overdueDays({ dueDate: "2026-11-28", status: "visually_verified" }, TODAY), null);
    assert.equal(overdueDays({ dueDate: null, status: "assigned" }, TODAY), null);
  });

  test("due dates follow priority", () => {
    assert.equal(suggestDueDate(1, TODAY), "2026-12-03");
    assert.equal(suggestDueDate(2, TODAY), "2026-12-06");
    assert.equal(suggestDueDate(3, TODAY), "2026-12-11");
    assert.equal(suggestDueDate(4, TODAY), "2026-12-15");
  });
});

describe("recommendPriority [repair-coordination 4]", () => {
  test("severity sets the base priority", () => {
    assert.deepEqual(recommendPriority(makeDefect(), opts), { priority: 3, reasons: ["Minor severity"] });
    assert.equal(recommendPriority(makeDefect({ severity: "major" }), opts).priority, 2);
    assert.equal(recommendPriority(makeDefect({ severity: "critical" }), opts).priority, 1);
  });

  test("life-safety categories move up one level", () => {
    const r = recommendPriority(makeDefect({ severity: "major", category: "exposed_wiring" }), opts);
    assert.equal(r.priority, 1);
    assert.ok(r.reasons.includes("life-safety category"));
  });

  test("overdue work and failed verifications raise priority", () => {
    const late = recommendPriority(makeDefect({ severity: "major", status: "assigned", dueDate: "2026-11-28" }), opts);
    assert.equal(late.priority, 1);
    assert.ok(late.reasons.includes("3 days overdue"));
    const failed = recommendPriority(makeDefect(), { ...opts, failedVerifications: 1 });
    assert.equal(failed.priority, 2);
    assert.ok(failed.reasons.includes("failed a repair verification"));
  });

  test("low-confidence minor findings move down, and priority stays within 1–4", () => {
    assert.equal(recommendPriority(makeDefect({ confidence: 0.4 }), opts).priority, 4);
    const stacked = recommendPriority(makeDefect({ severity: "critical", status: "assigned", dueDate: "2026-11-20" }), {
      ...opts,
      failedVerifications: 2,
    });
    assert.equal(stacked.priority, 1);
  });
});

describe("trade and contractor suggestions", () => {
  test("title keywords refine the category trade", () => {
    assert.equal(
      suggestTrade({ category: "installation_issue", title: "Unsealed penetration in rated wall" }),
      "Firestopping",
    );
    assert.equal(
      suggestTrade({ category: "installation_issue", title: "Unsupported ductwork run" }),
      "Mechanical / HVAC",
    );
    assert.equal(suggestTrade({ category: "wall_crack", title: "Diagonal crack" }), "Drywall / Plaster");
  });

  test("the best trade match wins", () => {
    const all = [bayline, voltline, sealright];
    assert.equal(suggestContractor({ category: "wall_crack", title: "Crack" }, all, {})?.id, "c1");
    assert.equal(suggestContractor({ category: "exposed_wiring", title: "Open junction box" }, all, {})?.id, "c2");
    assert.equal(
      suggestContractor({ category: "installation_issue", title: "Unsealed penetration in rated wall" }, all, {})?.id,
      "c3",
    );
  });

  test("ties go to the contractor with the lighter open workload", () => {
    assert.equal(
      suggestContractor({ category: "wall_crack", title: "Crack" }, [bayline, drywall2], { c1: 3, c4: 0 })?.id,
      "c4",
    );
  });

  test("no matching trade gives no suggestion", () => {
    assert.equal(suggestContractor({ category: "exposed_wiring", title: "Open junction box" }, [bayline], {}), null);
  });

  test("openLoad counts only contractor-owned statuses", () => {
    const defects = [
      makeDefect({ id: "a", contractorId: "c1", status: "assigned" }),
      makeDefect({ id: "b", contractorId: "c1", status: "in_progress" }),
      makeDefect({ id: "c", contractorId: "c1", status: "repair_submitted" }),
      makeDefect({ id: "d", contractorId: "c1", status: "visually_verified" }),
      makeDefect({ id: "e", contractorId: "c2", status: "unresolved" }),
    ];
    assert.deepEqual(openLoad(defects), { c1: 2, c2: 1 });
  });
});

describe("nextAction and buildPlan", () => {
  const ctx = { today: TODAY, contractorName: "Bayline Drywall & Paint", suggestedName: "Bayline Drywall & Paint" };

  test("each status has one clear next step", () => {
    assert.equal(nextAction(makeDefect(), ctx).kind, "approve_assign");
    assert.equal(nextAction(makeDefect(), { ...ctx, suggestedName: null }).kind, "review");
    assert.equal(nextAction(makeDefect({ status: "requires_human_review" }), ctx).kind, "decide");
    assert.equal(nextAction(makeDefect({ status: "unresolved" }), ctx).kind, "send_back");
    const verify = nextAction(makeDefect({ status: "repair_submitted" }), ctx);
    assert.equal(verify.kind, "verify");
    assert.equal(verify.href, "/verification?defect=d1");
    const done = nextAction(makeDefect({ status: "visually_verified" }), ctx);
    assert.equal(done.kind, "none");
    assert.equal(done.urgency, 999);
  });

  test("overdue assigned work asks for a follow-up; work due today waits", () => {
    const late = nextAction(makeDefect({ status: "assigned", dueDate: "2026-11-28" }), ctx);
    assert.equal(late.kind, "follow_up");
    assert.equal(late.reason, "3 days overdue.");
    const dueToday = nextAction(makeDefect({ status: "assigned", dueDate: TODAY }), ctx);
    assert.equal(dueToday.kind, "wait");
    assert.equal(dueToday.reason, "Due today.");
  });

  test("the plan ranks open tasks by urgency and collects the lists", () => {
    const defects = [
      makeDefect({ id: "d1", status: "awaiting_review", priority: 3, suggestedContractorId: "c1" }),
      makeDefect({
        id: "d2",
        status: "assigned",
        priority: 2,
        severity: "major",
        contractorId: "c1",
        dueDate: "2026-11-28",
      }),
      makeDefect({ id: "d3", status: "visually_verified" }),
      makeDefect({
        id: "d4",
        status: "requires_human_review",
        priority: 1,
        severity: "critical",
        category: "exposed_wiring",
      }),
      makeDefect({ id: "d5", status: "repair_submitted", priority: 2, severity: "major" }),
    ];
    const plan = buildPlan(defects, [bayline], { today: TODAY, threshold: 0.6, failedVerifications: {} });
    assert.deepEqual(
      plan.queue.map((i) => i.defectId),
      ["d4", "d2", "d5", "d1"],
    );
    assert.deepEqual(plan.counts, { open: 4, overdue: 1, awaitingApproval: 1, needsDecision: 1, toVerify: 1 });
    assert.deepEqual(
      plan.priorityChanges.map((i) => i.defectId),
      ["d2"],
    );
    assert.equal(plan.queue.find((i) => i.defectId === "d1")?.suggestedContractor?.name, "Bayline Drywall & Paint");
  });

  test("buildPlan does not modify its input", () => {
    const defects = [makeDefect({ status: "assigned", dueDate: "2026-11-28", contractorId: "c1" })];
    const before = JSON.stringify(defects);
    buildPlan(defects, [bayline], { today: TODAY, threshold: 0.6, failedVerifications: {} });
    assert.equal(JSON.stringify(defects), before);
  });
});

describe("draftReminder", () => {
  test("drafts a copyable reminder and never claims to send it", () => {
    const text = draftReminder(makeDefect({ dueDate: "2026-11-28" }), bayline, 3);
    assert.ok(text.startsWith("Hi Dana,"));
    assert.ok(text.includes("It was due 2026-11-28 and is now 3 days overdue."));
    assert.ok(!/\n\n\n/.test(text));
    assert.ok(!/\bsent\b/i.test(text));
  });

  test("collapses blank lines when optional parts are missing", () => {
    const text = draftReminder(makeDefect({ dueDate: null, recommendation: "", location: "" }), bayline, null);
    assert.ok(!/\n\n\n/.test(text));
    assert.ok(text.endsWith("Thanks"));
  });
});
