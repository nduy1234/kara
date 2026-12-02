import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { csvCell, csvRows } from "@/lib/csv";

describe("CSV export [security-privacy-testing]", () => {
  test("plain values pass through", () => {
    assert.equal(csvCell("Crack"), "Crack");
    assert.equal(csvCell(42), "42");
    assert.equal(csvCell(null), "");
    assert.equal(csvCell(undefined), "");
  });

  test("commas, quotes, and newlines are quoted", () => {
    assert.equal(csvCell("a,b"), '"a,b"');
    assert.equal(csvCell('say "hi"'), '"say ""hi"""');
    assert.equal(csvCell("line1\nline2"), '"line1\nline2"');
  });

  test("spreadsheet formulas are neutralized", () => {
    for (const s of ["=SUM(A1:A2)", "+1", "-1", "@cmd", "\tTab"])
      assert.ok(csvCell(s).replace(/^"/, "").startsWith("'"), s);
    assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  });

  test("rows use CRLF line endings", () => {
    assert.equal(
      csvRows([
        ["a", "b"],
        ["c", "d"],
      ]),
      "a,b\r\nc,d",
    );
  });
});
