import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { dedupeFindings, findingKey } from "@/lib/domain/findings";

const f = (title: string, confidence = 0.8, category = "wall_crack" as const) => ({ title, confidence, category });

describe("duplicate findings [defect-detection-evidence 1.8]", () => {
  test("the key ignores case, punctuation, accents, and spacing but not the category", () => {
    assert.equal(findingKey(f("Hairline crack, at joint!")), findingKey(f("  hairline   CRACK at joint ")));
    assert.equal(findingKey(f("Façade crack")), findingKey(f("Facade crack")));
    assert.notEqual(findingKey(f("Crack")), findingKey({ title: "Crack", category: "damaged_surface" }));
  });

  test("keeps the most confident copy in the position of the first", () => {
    const { unique, duplicates } = dedupeFindings([f("A", 0.6), f("B"), f("a.", 0.9), f("A", 0.7)]);
    assert.deepEqual(
      unique.map((x) => [x.title, x.confidence]),
      [
        ["a.", 0.9],
        ["B", 0.8],
      ],
    );
    assert.equal(duplicates.length, 2);
    assert.ok(duplicates.every((d) => d.reason === "repeated"));
  });

  test("drops findings already tracked as live tasks", () => {
    const { unique, duplicates } = dedupeFindings(
      [f("Open box", 0.9, "exposed_wiring" as never), f("New crack")],
      [{ title: "Open box", category: "exposed_wiring" }],
    );
    assert.deepEqual(
      unique.map((x) => x.title),
      ["New crack"],
    );
    assert.equal(duplicates[0]!.reason, "already_tracked");
  });

  test("distinct findings pass through unchanged", () => {
    const input = [f("A"), f("B"), f("C")];
    assert.deepEqual(dedupeFindings(input).unique, input);
    assert.deepEqual(dedupeFindings([]).unique, []);
  });
});
