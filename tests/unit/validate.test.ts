import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseModelJson } from "@/lib/ai/json";
import { validateAnalysis, validateVerification } from "@/lib/ai/validate";
import { normalizeCategory } from "@/lib/domain/schemas";

const finding = {
  title: "Open junction box",
  description: "Conductors visible",
  category: "exposed_wiring",
  severity: "critical",
  location: "ceiling",
  frameIndex: 1,
  confidence: 0.9,
  recommendation: "Install a cover",
};

const verification = {
  verdict: "verified",
  confidence: 0.8,
  reasoning: "The crack no longer appears in AFTER 1.",
  sameLocation: "yes",
  evidenceQuality: "good",
  bestAfterFrameIndex: 5,
  observations: [
    { afterFrameIndex: 0, finding: "Patched", kind: "resolved" },
    { afterFrameIndex: 7, finding: "Out of range", kind: "unclear" },
  ],
  remainingDamage: [],
  limitations: ["Lighting differs"],
};

describe("model output parsing", () => {
  test("strips code fences and surrounding prose", () => {
    assert.deepEqual(parseModelJson('```json\n{"a":1}\n```', "Test"), { a: 1 });
    assert.deepEqual(parseModelJson('Here you go: {"a":2} hope that helps', "Test"), { a: 2 });
  });

  test("rejects output that is not JSON", () => {
    assert.throws(() => parseModelJson("no json here", "Gemini"), /Gemini returned output that is not valid JSON/);
  });
});

describe("AI result validation [defect-detection-evidence, repair-verification]", () => {
  test("a valid analysis passes", () => {
    const r = validateAnalysis({ summary: "One defect.", findings: [finding] }, 2);
    assert.equal(r.findings.length, 1);
    assert.equal(r.findings[0]!.category, "exposed_wiring");
  });

  test("a finding that references a frame that was not sent rejects the whole result", () => {
    assert.throws(
      () => validateAnalysis({ summary: "x", findings: [finding] }, 1),
      /referenced frame 1, but only 1 frames were sent/,
    );
  });

  test("schema failures become one readable error", () => {
    assert.throws(
      () => validateAnalysis({ summary: "x", findings: [{ ...finding, confidence: 3 }] }, 2),
      /did not match the required format/,
    );
    assert.throws(
      () => validateAnalysis({ summary: "No findings key" }, 2),
      /did not match the required format \(findings: /,
    );
  });

  test("verification frame references are kept inside the follow-up evidence", () => {
    const r = validateVerification(verification, 2);
    assert.equal(r.bestAfterFrameIndex, 1);
    assert.deepEqual(
      r.observations.map((o) => o.afterFrameIndex),
      [0],
    );
  });

  test("an invalid verdict is rejected", () => {
    assert.throws(
      () => validateVerification({ ...verification, verdict: "approved" }, 2),
      /did not match the required format/,
    );
  });

  test("off-list category labels are normalized", () => {
    assert.equal(normalizeCategory("exposed_wiring"), "exposed_wiring");
    assert.equal(normalizeCategory("Electrical hazard"), "exposed_wiring");
    assert.equal(normalizeCategory("Moisture stain"), "water_damage");
    assert.equal(normalizeCategory("Fire penetration"), "installation_issue");
    assert.equal(normalizeCategory("something else"), "installation_issue");
  });
});
