import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { demoVerification } from "@/lib/ai/demo-verification";

describe("demo verification rules [repair-verification 6]", () => {
  const minor = { title: "Chipped floor tile", severity: "minor" as const };
  const major = { title: "Moisture stain on ceiling", severity: "major" as const };

  test("fewer than two follow-up images is inconclusive", () => {
    assert.equal(demoVerification({ defect: minor, afterCount: 1, attempt: 1, sample: false }).verdict, "inconclusive");
  });

  test("seeded sample evidence is not treated as insufficient", () => {
    assert.equal(demoVerification({ defect: minor, afterCount: 1, attempt: 1, sample: true }).verdict, "verified");
  });

  test("a major defect fails its first follow-up and passes the second", () => {
    assert.equal(demoVerification({ defect: major, afterCount: 3, attempt: 1, sample: false }).verdict, "not_fixed");
    assert.equal(demoVerification({ defect: major, afterCount: 3, attempt: 2, sample: false }).verdict, "verified");
  });

  test("results are labeled simulated and stay inside the follow-up frames", () => {
    for (const afterCount of [1, 2, 5]) {
      for (const attempt of [1, 2]) {
        const r = demoVerification({ defect: major, afterCount, attempt, sample: false });
        assert.match(r.reasoning, /^Demo mode \(simulated, not AI analysis\):/);
        assert.match(r.limitations.join(" "), /did not look at the images/);
        assert.ok(r.bestAfterFrameIndex < Math.max(1, afterCount));
        for (const o of r.observations) assert.ok(o.afterFrameIndex < Math.max(1, afterCount));
      }
    }
  });
});
