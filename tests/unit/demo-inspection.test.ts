import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CATALOG, demoAnalysis, hash, rng, type DemoFrame } from "@/lib/ai/demo-inspection";
import { DEFECT_CATEGORIES, SEVERITIES } from "@/lib/domain/types";

function frames(n: number, firstByte = 7): DemoFrame[] {
  return Array.from({ length: n }, (_, i) => ({ timestampSec: i * 2.5, data: Uint8Array.from([firstByte, i, 3, 4]) }));
}

describe("demo inspection rules [video-inspection-workflow 5]", () => {
  test("the PRNG and hash are deterministic", () => {
    assert.equal(hash("phantom"), hash("phantom"));
    assert.notEqual(hash("phantom"), hash("phantoM"));
    const a = rng(42);
    const b = rng(42);
    for (let i = 0; i < 5; i++) {
      const x = a();
      assert.equal(x, b());
      assert.ok(x >= 0 && x < 1);
    }
  });

  test("the same upload gives the same findings", () => {
    const input = { frames: frames(12), title: "Level 4", location: "Unit 4B" };
    assert.deepEqual(demoAnalysis(input), demoAnalysis(input));
  });

  test("different frame bytes give a different seed", () => {
    const one = demoAnalysis({ frames: frames(12, 1), title: "Level 4", location: "" });
    const two = demoAnalysis({ frames: frames(12, 2), title: "Level 4", location: "" });
    assert.notDeepEqual(one, two);
  });

  test("findings are valid, distinct, and point at real frames", () => {
    for (const n of [1, 3, 8, 24]) {
      const { findings } = demoAnalysis({ frames: frames(n), title: `T${n}`, location: "Unit 4B" });
      assert.ok(findings.length >= Math.min(n, 3) && findings.length <= Math.min(n, 6), `n=${n}: ${findings.length}`);
      assert.equal(new Set(findings.map((f) => f.title)).size, findings.length);
      for (const f of findings) {
        assert.ok(f.frameIndex >= 0 && f.frameIndex < n);
        assert.ok(f.confidence >= 0.55 && f.confidence <= 0.98);
        assert.ok(DEFECT_CATEGORIES.includes(f.category));
        assert.ok(SEVERITIES.includes(f.severity));
        assert.ok(f.location.startsWith("Unit 4B, "));
      }
    }
  });

  test("the summary says the results are simulated", () => {
    const { summary } = demoAnalysis({ frames: frames(4), title: "T", location: "" });
    assert.match(summary, /^Demo mode:/);
    assert.match(summary, /simulated/);
    assert.match(summary, /No AI analysis was performed/);
  });

  test("the catalog covers every defect category", () => {
    for (const c of DEFECT_CATEGORIES)
      assert.ok(
        CATALOG.some((i) => i.category === c),
        c,
      );
  });
});
