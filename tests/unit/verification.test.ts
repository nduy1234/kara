import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  complianceLanguageWarning,
  conflictingResult,
  decideOutcome,
  DISCLAIMER,
  isSafetyCritical,
  outcomeForVerdict,
  STANDARD_LIMITATIONS,
  type OutcomeInput,
} from "@/lib/domain/verification";

const good: OutcomeInput = { verdict: "verified", confidence: 0.9, sameLocation: "yes", evidenceQuality: "good" };
const ctx = { threshold: 0.6, safetyCritical: false };

describe("decideOutcome [repair-verification 3]", () => {
  test("clear, confident, same-location evidence of a fix is visually verified", () => {
    const d = decideOutcome(good, ctx);
    assert.equal(d.outcome, "visually_verified");
    assert.equal(d.status, "visually_verified");
    assert.equal(d.requiresHumanApproval, false);
  });

  test("a confident not-fixed verdict is unresolved", () => {
    const d = decideOutcome({ ...good, verdict: "not_fixed", confidence: 0.8 }, ctx);
    assert.equal(d.outcome, "unresolved");
    assert.equal(d.status, "unresolved");
  });

  test("insufficient or inconsistent evidence goes to human review", () => {
    const cases: Array<[Partial<OutcomeInput>, RegExp]> = [
      [{ sameLocation: "no" }, /same location/],
      [{ evidenceQuality: "poor" }, /too unclear/],
      [{ verdict: "inconclusive" }, /inconclusive/],
      [{ sameLocation: "unclear" }, /could not be confirmed/],
      [{ confidence: 0.5 }, /Confidence 50% is below the 60% threshold/],
    ];
    for (const [change, reason] of cases) {
      const d = decideOutcome({ ...good, ...change }, ctx);
      assert.equal(d.outcome, "human_review_required", JSON.stringify(change));
      assert.equal(d.status, "requires_human_review");
      assert.match(d.reasons.join(" "), reason);
    }
  });

  test("low confidence wins over a not-fixed verdict", () => {
    assert.equal(
      decideOutcome({ ...good, verdict: "not_fixed", confidence: 0.3 }, ctx).outcome,
      "human_review_required",
    );
  });

  test("safety-critical repairs are never verified without a person's approval", () => {
    const d = decideOutcome(good, { ...ctx, safetyCritical: true });
    assert.equal(d.outcome, "human_review_required");
    assert.equal(d.requiresHumanApproval, true);
    assert.equal(
      decideOutcome({ ...good, confidence: 0.99 }, { threshold: 0, safetyCritical: true }).status,
      "requires_human_review",
    );
  });

  test("human decisions map verdicts to outcomes", () => {
    assert.equal(outcomeForVerdict("verified"), "visually_verified");
    assert.equal(outcomeForVerdict("not_fixed"), "unresolved");
    assert.equal(outcomeForVerdict("inconclusive"), "human_review_required");
  });
});

describe("conflicting results [repair-verification 3.6]", () => {
  test("verified while listing remaining damage or a new issue is a conflict", () => {
    assert.match(conflictingResult({ ...good, remainingDamage: ["gap at top"] }) ?? "", /remaining damage/);
    assert.ok(conflictingResult({ ...good, observations: [{ kind: "new_issue" }] }));
    assert.ok(conflictingResult({ ...good, observations: [{ kind: "resolved" }, { kind: "remaining_damage" }] }));
  });

  test("not fixed while every observation is resolved is a conflict", () => {
    assert.match(
      conflictingResult({ ...good, verdict: "not_fixed", observations: [{ kind: "resolved" }] }) ?? "",
      /every observation/,
    );
    assert.equal(
      conflictingResult({ ...good, verdict: "not_fixed", observations: [] }),
      null,
      "no observations: no contradiction",
    );
    assert.equal(
      conflictingResult({
        ...good,
        verdict: "not_fixed",
        remainingDamage: ["crack"],
        observations: [{ kind: "resolved" }],
      }),
      null,
    );
  });

  test("consistent results are not conflicts", () => {
    assert.equal(conflictingResult({ ...good, observations: [{ kind: "resolved" }, { kind: "unclear" }] }), null);
    assert.equal(conflictingResult({ ...good, verdict: "inconclusive", remainingDamage: ["?"] }), null);
  });

  test("decideOutcome sends conflicts to human review even at high confidence", () => {
    const d = decideOutcome({ ...good, confidence: 0.99, remainingDamage: ["gap"] }, ctx);
    assert.equal(d.outcome, "human_review_required");
    assert.equal(d.requiresHumanApproval, false);
  });
});

describe("isSafetyCritical", () => {
  test("critical severity and life-safety categories are safety-critical", () => {
    assert.equal(isSafetyCritical({ severity: "critical", category: "wall_crack", title: "Crack" }), true);
    assert.equal(isSafetyCritical({ severity: "minor", category: "exposed_wiring", title: "Cover plate" }), true);
    assert.equal(isSafetyCritical({ severity: "minor", category: "missing_materials", title: "Insulation" }), true);
  });

  test("safety keywords in the title count", () => {
    assert.equal(
      isSafetyCritical({
        severity: "major",
        category: "installation_issue",
        title: "Unsealed penetration in rated wall",
      }),
      true,
    );
    assert.equal(
      isSafetyCritical({ severity: "minor", category: "damaged_surface", title: "Damaged handrail bracket" }),
      true,
    );
  });

  test("cosmetic defects are not", () => {
    assert.equal(
      isSafetyCritical({ severity: "minor", category: "wall_crack", title: "Hairline crack at drywall tape joint" }),
      false,
    );
    assert.equal(
      isSafetyCritical({
        severity: "minor",
        category: "incomplete_finishing",
        title: "Paint overspray on window frame",
      }),
      false,
    );
  });
});

describe("honest verification language", () => {
  test("compliance and certification wording is flagged", () => {
    for (const text of [
      "The repair is code compliant.",
      "This complies with the fire code.",
      "The wall now passes inspection.",
      "The circuit is safe to energize.",
      "The beam is structurally sound.",
    ]) {
      assert.notEqual(complianceLanguageWarning(text), null, text);
    }
  });

  test("plain visual observations are not flagged", () => {
    assert.equal(complianceLanguageWarning("The crack is no longer visible in AFTER 1."), null);
    assert.equal(complianceLanguageWarning("A cover plate is now installed on the receptacle."), null);
  });

  test("standard limitations and the disclaimer deny certification", () => {
    assert.ok(STANDARD_LIMITATIONS.some((l) => /not a certification/.test(l)));
    assert.match(DISCLAIMER, /does not certify/);
  });
});
