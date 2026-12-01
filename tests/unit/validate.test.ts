import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseModelJson, redactSecrets } from "@/lib/ai/json";
import { validateAnalysis, validateVerification } from "@/lib/ai/validate";
import { normalizeCategory, UpdateSettingsSchema } from "@/lib/domain/schemas";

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

describe("provider error text [security-privacy-testing 1.5]", () => {
  test("redacts the configured key, key-shaped tokens, and bearer headers", () => {
    const key = "sk-live-abcdefghijklmnop";
    const text = `Invalid key ${key}; also sk-proj-ZYXWVUTSRQ12345 and Authorization: Bearer abc.def.ghi123456`;
    const out = redactSecrets(text, key);
    assert.ok(!out.includes(key) && !out.includes("sk-proj-ZYXWVUTSRQ12345") && !out.includes("abc.def.ghi123456"));
    assert.match(out, /Invalid key \[redacted\]/);
    assert.equal(redactSecrets("Model not found", null), "Model not found");
  });
});

describe("settings validation [security-privacy-testing 2.4]", () => {
  const base = {
    providerMode: "auto",
    model: "gemini-2.5-flash",
    openaiModel: "gpt-4o-mini",
    confidenceThreshold: 0.6,
    inspectionFocus: "",
    maxUploadMb: 100,
  };
  test("accepts model names with tags and vendor prefixes", () => {
    for (const name of ["gemini-2.5-flash", "models/gemini-2.5-pro", "llama3.2-vision:11b", "openai/gpt-4o-mini"]) {
      assert.equal(UpdateSettingsSchema.safeParse({ ...base, model: name, openaiModel: name }).success, true, name);
    }
  });
  test("rejects model names that are paths or contain other characters", () => {
    for (const name of ["../../etc", "a/../b", "/models/x", "x/", "a//b", "gpt 4o", "x?key=1", "", "a".repeat(81)]) {
      assert.equal(UpdateSettingsSchema.safeParse({ ...base, model: name }).success, false, name);
    }
  });
  test("thresholds and upload limits stay in range", () => {
    assert.equal(UpdateSettingsSchema.safeParse({ ...base, confidenceThreshold: 1.01 }).success, false);
    assert.equal(UpdateSettingsSchema.safeParse({ ...base, maxUploadMb: 0 }).success, false);
    assert.equal(UpdateSettingsSchema.safeParse({ ...base, maxUploadMb: 2048 }).success, false);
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
