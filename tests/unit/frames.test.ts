import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  candidateTimes,
  frameDifference,
  isSkippableDuplicate,
  lumaFingerprint,
  NEAR_DUPLICATE_THRESHOLD,
  spreadEvenly,
} from "@/lib/frames";

describe("frame extraction planning [video-inspection-workflow 6]", () => {
  test("candidate times are evenly spaced, oversampled up to 2× the frames wanted", () => {
    const times = candidateTimes(120, 24);
    assert.equal(times.length, 48);
    assert.equal(times[0], 1.25);
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    assert.ok(gaps.every((g) => Math.abs(g - 2.5) < 1e-9));
  });

  test("short videos get one candidate per spacing interval, at least one", () => {
    assert.equal(candidateTimes(9, 24).length, 6);
    assert.equal(candidateTimes(1, 24).length, 1);
  });

  test("every candidate is inside the video, even for a clip shorter than 50 ms", () => {
    for (const duration of [0.04, 0.05, 0.2, 3, 59.9, 3600]) {
      for (const t of candidateTimes(duration, 24)) {
        assert.ok(t >= 0, `${duration}s → ${t} is negative`);
        assert.ok(t <= Math.max(0, duration - 0.05) + 1e-9, `${duration}s → ${t} is past the end`);
      }
    }
    assert.deepEqual(candidateTimes(0.04, 24), [0]);
  });

  test("luma fingerprint uses BT.601 weights on RGBA data", () => {
    const fp = lumaFingerprint([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
    assert.deepEqual([...fp], [76, 149, 29, 255]);
  });

  test("frame difference is the mean absolute luma difference", () => {
    assert.equal(frameDifference([10, 20, 30], [10, 20, 30]), 0);
    assert.equal(frameDifference([0, 0, 0, 0], [8, 0, 8, 0]), 4);
    assert.equal(frameDifference([1], [1, 2]), Infinity, "different sizes never count as duplicates");
  });

  test("near-duplicates are skipped only while the gap is small and there are spare candidates", () => {
    const base = { difference: NEAR_DUPLICATE_THRESHOLD - 1, gapSec: 2, maxGapSec: 5, candidates: 48, maxFrames: 24 };
    assert.equal(isSkippableDuplicate(base), true);
    assert.equal(isSkippableDuplicate({ ...base, difference: NEAR_DUPLICATE_THRESHOLD }), false, "different enough");
    assert.equal(
      isSkippableDuplicate({ ...base, gapSec: 5 }),
      false,
      "static footage still gets frames across the video",
    );
    assert.equal(isSkippableDuplicate({ ...base, candidates: 24 }), false, "no spare candidates");
  });

  test("an even spread keeps the first item and at most `max` items", () => {
    const items = Array.from({ length: 48 }, (_, i) => i);
    const kept = spreadEvenly(items, 24);
    assert.equal(kept.length, 24);
    assert.equal(kept[0], 0);
    assert.deepEqual(kept.slice(0, 3), [0, 2, 4]);
    assert.deepEqual(spreadEvenly([1, 2, 3], 24), [1, 2, 3]);
    assert.deepEqual(spreadEvenly([], 24), []);
  });
});
