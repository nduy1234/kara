import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { pdfSafe } from "@/lib/reports/pdf";

describe("PDF text safety [audit-journal-history 6]", () => {
  test("plain ASCII and Latin-1 text is unchanged", () => {
    assert.equal(pdfSafe("Crack at window, Unit 4B (85%)"), "Crack at window, Unit 4B (85%)");
    assert.equal(pdfSafe("Café façade"), "Café façade");
    assert.equal(pdfSafe("line 1\nline 2"), "line 1\nline 2");
  });

  test("common symbols are mapped to WinAnsi-safe text", () => {
    assert.equal(pdfSafe("Assigned → In progress"), "Assigned -> In progress");
    assert.equal(pdfSafe("confidence ≥ 0.6"), "confidence >= 0.6");
    assert.equal(pdfSafe("a\tb\u00a0c"), "a b c");
    assert.equal(pdfSafe("“quoted” – dash"), "“quoted” – dash");
  });

  test("characters the standard fonts cannot encode become ?", () => {
    assert.equal(pdfSafe("ghost 👻"), "ghost ?");
    assert.equal(pdfSafe("检查"), "??");
  });
});
